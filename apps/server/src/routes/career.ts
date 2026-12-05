import { Router } from 'express';
import {
  DifficultyModeSchema,
  EncounterIdSchema,
  JobCompetencySchema,
  JobProfileSchema,
  SourceFactSchema,
} from '@final-round/shared';
import { z } from 'zod';
import { extractJobProfile } from '../career/extractor.js';
import { generateCareerPlan } from '../career/planner.js';
import { store } from '../persistence/store.js';
import {
  createSessionToken,
  extractTokenFromRequest,
  rateLimitMiddleware,
  sanitizeText,
  verifySessionToken,
} from '../security/session.js';

const NormalizedSenioritySchema = z.preprocess((val) => {
  if (typeof val !== 'string') return undefined;
  const s = val.trim().toLowerCase();
  if (!s) return undefined;
  if (['entry', 'junior', 'intern', 'grad', 'graduate', 'associate'].some((k) => s.includes(k))) return 'entry';
  if (['mid', 'intermediate', 'level 2', 'ii'].some((k) => s.includes(k))) return 'mid';
  if (['lead', 'principal', 'staff', 'manager', 'director', 'head', 'vp'].some((k) => s.includes(k))) return 'lead';
  if (['senior', 'sr'].some((k) => s.includes(k))) return 'senior';
  return 'unknown';
}, z.enum(['entry', 'mid', 'senior', 'lead', 'unknown']).optional());

const CreateProfileBodySchema = z.object({
  consent: z.literal(true),
  jobText: z.string().optional(),
  roleTitle: z.string().max(160).optional(),
  companyName: z.string().max(160).optional(),
  seniority: NormalizedSenioritySchema,
  practiceFocus: z.string().max(500).optional(),
});

const PatchProfileBodySchema = z.object({
  expectedVersion: z.number().int().positive(),
  roleTitle: z.string().min(1).max(160).optional(),
  companyName: z.string().max(160).optional(),
  seniority: z.enum(['entry', 'mid', 'senior', 'lead', 'unknown']).optional(),
  domain: z.string().min(1).max(120).optional(),
  summary: z.string().min(1).max(1200).optional(),
  responsibilities: z.array(SourceFactSchema).max(12).optional(),
  competencies: z.array(JobCompetencySchema).max(12).optional(),
  unknowns: z.array(z.string().max(300)).max(10).optional(),
  userConfirmed: z.boolean().optional(),
});

const GeneratePlanBodySchema = z
  .object({
    availableEncounterIds: z.array(EncounterIdSchema).optional(),
    difficulty: DifficultyModeSchema.optional(),
    seed: z.string().max(64).optional(),
    forceRegenerate: z.boolean().optional(),
  })
  .optional();

function paramString(val: string | string[] | undefined): string {
  return Array.isArray(val) ? (val[0] ?? '') : (val ?? '');
}

export function createCareerRouter(): Router {
  const router = Router();

  router.use(rateLimitMiddleware);

  // POST /api/career/profiles — Extract job profile & bind to signed session
  router.post('/profiles', async (req, res) => {
    const parsed = CreateProfileBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'invalid_request',
        message: 'Explicit consent (consent: true) and valid profile input are required.',
        details: parsed.error.flatten(),
      });
      return;
    }

    const { jobText, roleTitle, companyName, seniority, practiceFocus } = parsed.data;
    const hasManualRole = Boolean(roleTitle && roleTitle.trim().length > 0);
    if (!hasManualRole && (!jobText || jobText.trim().length < 50)) {
      res.status(400).json({
        error: 'job_text_too_short',
        message: 'Provide at least 50 characters of job posting text or enter a Role Title manually.',
      });
      return;
    }

    try {
      const { profile, source } = await extractJobProfile({
        jobText,
        roleTitle: roleTitle ? sanitizeText(roleTitle, 160) : undefined,
        companyName: companyName ? sanitizeText(companyName, 160) : undefined,
        seniority,
        practiceFocus: practiceFocus ? sanitizeText(practiceFocus, 500) : undefined,
      });

      const existingToken = extractTokenFromRequest(req);
      const existingClaims = verifySessionToken(existingToken);

      let sessionToken: string;
      let ownerSessionId: string;
      if (existingClaims && existingToken) {
        sessionToken = existingToken;
        ownerSessionId = existingClaims.sessionId;
      } else {
        const created = createSessionToken('career');
        sessionToken = created.token;
        ownerSessionId = created.sessionId;
      }

      store.setCareerProfile(profile, ownerSessionId);

      res.status(201).json({
        profile,
        sessionToken,
        source,
      });
    } catch (err) {
      res.status(400).json({
        error: 'extraction_failed',
        message: (err as Error)?.message ?? 'Unable to extract job profile.',
      });
    }
  });

  // PATCH /api/career/profiles/:id — Edit/confirm profile, bump version, invalidate cached plans
  router.patch('/profiles/:id', (req, res) => {
    const claims = verifySessionToken(extractTokenFromRequest(req));
    if (!claims) {
      res.status(401).json({ error: 'unauthorized', message: 'Missing or invalid session token.' });
      return;
    }

    const profileId = paramString(req.params.id);
    const stored = store.getCareerProfile(profileId);
    if (!stored) {
      res.status(404).json({ error: 'profile_not_found' });
      return;
    }
    if (stored.ownerSessionId !== claims.sessionId) {
      res.status(403).json({ error: 'forbidden', message: 'Session token does not own this profile.' });
      return;
    }

    const parsed = PatchProfileBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'invalid_request', details: parsed.error.flatten() });
      return;
    }

    const patch = parsed.data;
    if (patch.expectedVersion !== stored.profile.version) {
      res.status(409).json({
        error: 'version_conflict',
        expectedVersion: patch.expectedVersion,
        currentVersion: stored.profile.version,
      });
      return;
    }

    const updatedProfile = JobProfileSchema.parse({
      ...stored.profile,
      roleTitle: patch.roleTitle !== undefined ? sanitizeText(patch.roleTitle, 160) : stored.profile.roleTitle,
      companyName:
        patch.companyName !== undefined
          ? sanitizeText(patch.companyName, 160) || undefined
          : stored.profile.companyName,
      seniority: patch.seniority ?? stored.profile.seniority,
      domain: patch.domain !== undefined ? sanitizeText(patch.domain, 120) : stored.profile.domain,
      summary: patch.summary !== undefined ? sanitizeText(patch.summary, 1200) : stored.profile.summary,
      responsibilities: patch.responsibilities ?? stored.profile.responsibilities,
      competencies: patch.competencies ?? stored.profile.competencies,
      unknowns: patch.unknowns ?? stored.profile.unknowns,
      userConfirmed: patch.userConfirmed ?? stored.profile.userConfirmed,
      version: stored.profile.version + 1,
      updatedAt: Date.now(),
    });

    store.setCareerProfile(updatedProfile, stored.ownerSessionId);
    store.invalidateCareerPlansForProfile(profileId);

    res.json({ profile: updatedProfile });
  });

  // POST /api/career/profiles/:id/plan — Generate or return cached CareerPlan
  router.post('/profiles/:id/plan', async (req, res) => {
    const claims = verifySessionToken(extractTokenFromRequest(req));
    if (!claims) {
      res.status(401).json({ error: 'unauthorized', message: 'Missing or invalid session token.' });
      return;
    }

    const profileId = paramString(req.params.id);
    const stored = store.getCareerProfile(profileId);
    if (!stored) {
      res.status(404).json({ error: 'profile_not_found' });
      return;
    }
    if (stored.ownerSessionId !== claims.sessionId) {
      res.status(403).json({ error: 'forbidden', message: 'Session token does not own this profile.' });
      return;
    }

    const parsed = GeneratePlanBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'invalid_request', details: parsed.error.flatten() });
      return;
    }

    const opts = parsed.data ?? {};
    if (!opts.forceRegenerate) {
      const cached = store.findCachedCareerPlan(profileId, stored.profile.version);
      if (cached && cached.ownerSessionId === claims.sessionId) {
        res.json({ plan: cached.plan, cached: true });
        return;
      }
    }

    const plan = await generateCareerPlan(stored.profile, {
      availableEncounterIds: opts.availableEncounterIds,
      difficulty: opts.difficulty,
      seed: opts.seed,
    });
    store.setCareerPlan(plan, claims.sessionId);

    res.status(201).json({ plan, cached: false });
  });

  // DELETE /api/career/profiles/:id — Delete profile, cached plans, and bound runs
  router.delete('/profiles/:id', (req, res) => {
    const claims = verifySessionToken(extractTokenFromRequest(req));
    if (!claims) {
      res.status(401).json({ error: 'unauthorized', message: 'Missing or invalid session token.' });
      return;
    }

    const profileId = paramString(req.params.id);
    const stored = store.getCareerProfile(profileId);
    if (!stored) {
      res.status(404).json({ error: 'profile_not_found' });
      return;
    }
    if (stored.ownerSessionId !== claims.sessionId) {
      res.status(403).json({ error: 'forbidden', message: 'Session token does not own this profile.' });
      return;
    }

    store.deleteCareerProfile(profileId);
    res.json({ deleted: true, profileId });
  });

  return router;
}
