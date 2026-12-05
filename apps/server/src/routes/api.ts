import crypto from 'node:crypto';
import { Router } from 'express';
import {
  DifficultyModeSchema,
  EncounterIdSchema,
  GameEventSchema,
  createInitialRun,
  reduceRunState,
} from '@final-round/shared';
import { z } from 'zod';
import { startManagedReviewJob } from '../agents/managedCoach.js';
import { getRedactedCapabilities } from '../config.js';
import { generatePostRoundFeedback } from '../interactions/coach.js';
import { store } from '../persistence/store.js';
import {
  createSessionToken,
  extractTokenFromRequest,
  rateLimitMiddleware,
  requireRunSession,
  sanitizeText,
  verifySessionToken,
  type AuthenticatedRequest,
} from '../security/session.js';

const CreateRunBodySchema = z
  .object({
    seed: z.string().max(64).optional(),
    mode: DifficultyModeSchema.optional(),
    campaignType: z.enum(['story', 'career']).optional(),
    profileId: z.string().max(128).optional(),
    planId: z.string().max(128).optional(),
    preNervousness: z.number().min(0).max(10).nullable().optional(),
  })
  .optional();

const StartReviewBodySchema = z.object({
  encounterId: EncounterIdSchema,
});

function paramString(val: string | string[] | undefined): string {
  return Array.isArray(val) ? (val[0] ?? '') : (val ?? '');
}

export function createApiRouter(): Router {
  const router = Router();

  // Health & readiness probes
  router.get('/healthz', (_req, res) => {
    res.json({
      ok: true,
      status: 'healthy',
      persistenceMode: store.getPersistenceMode(),
      timestamp: Date.now(),
    });
  });

  router.get('/readyz', (_req, res) => {
    res.json({
      ok: true,
      status: 'ready',
      persistenceMode: store.getPersistenceMode(),
      timestamp: Date.now(),
    });
  });

  // Redacted capabilities & models
  router.get('/api/capabilities', (_req, res) => {
    res.json(getRedactedCapabilities(store.getPersistenceMode()));
  });

  // Apply per-session / per-IP rate limiting to all /api/runs endpoints
  router.use('/api/runs', rateLimitMiddleware);

  // POST /api/runs — Create a new server-authoritative run + signed session token
  router.post('/api/runs', (req, res) => {
    const parsed = CreateRunBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'invalid_request', details: parsed.error.flatten() });
      return;
    }

    const campaignType = parsed.data?.campaignType ?? 'story';
    const runId = `run_${crypto.randomUUID()}`;
    const seed = sanitizeText(parsed.data?.seed ?? 'apex-2026', 64) || 'apex-2026';
    const mode = parsed.data?.mode ?? 'story';

    if (campaignType === 'career') {
      const claims = verifySessionToken(extractTokenFromRequest(req));
      if (!claims) {
        res.status(401).json({ error: 'unauthorized', message: 'Career mode run requires a valid session token.' });
        return;
      }

      const profileId = parsed.data?.profileId;
      const planId = parsed.data?.planId;
      if (!profileId || !planId) {
        res.status(400).json({ error: 'missing_career_ids', message: 'profileId and planId are required for career runs.' });
        return;
      }

      const storedProfile = store.getCareerProfile(profileId);
      const storedPlan = store.getCareerPlan(planId);
      if (!storedProfile || !storedPlan) {
        res.status(404).json({ error: 'career_resource_not_found' });
        return;
      }
      if (
        storedProfile.ownerSessionId !== claims.sessionId ||
        storedPlan.ownerSessionId !== claims.sessionId
      ) {
        res.status(403).json({ error: 'forbidden', message: 'Session token does not own this career profile or plan.' });
        return;
      }
      if (storedPlan.plan.profileId !== storedProfile.profile.id) {
        res.status(400).json({ error: 'plan_profile_mismatch' });
        return;
      }

      const run = createInitialRun(runId, storedPlan.plan.seed || seed, mode);
      run.campaignType = 'career';
      run.careerProfile = structuredClone(storedProfile.profile);
      run.careerPlan = structuredClone(storedPlan.plan);
      if (typeof parsed.data?.preNervousness === 'number') {
        run.preNervousness = Math.round(parsed.data.preNervousness * 10) / 10;
      }

      // Apply Career Mode Hydra pillar names/concerns to run.encounters.hydra.npcs
      const hydraPack = run.careerPlan.encounters.find((e) => e.encounterId === 'hydra');
      const pillars = hydraPack?.challenge.hydraPillars;
      if (pillars && run.encounters.hydra) {
        const pillarToNpcId: Record<'efficiency' | 'growth' | 'resilience', string> = {
          efficiency: 'marcus_margin',
          growth: 'vivian_vision',
          resilience: 'edward_stability',
        };
        for (const p of pillars) {
          const npcId = pillarToNpcId[p.key];
          const npc = run.encounters.hydra.npcs[npcId];
          if (npc) {
            npc.name = p.panelistName;
            npc.role = p.label;
            npc.concernId = `career_${p.key}`;
          }
        }
      }

      store.setRun(run);
      // Preserve caller's sessionId so the new run token continues to own the career profile/plan
      const { token } = createSessionToken(runId, claims.sessionId);

      res.status(201).json({
        run,
        sessionToken: token,
      });
      return;
    }

    const run = createInitialRun(runId, seed, mode);
    run.campaignType = 'story';
    if (typeof parsed.data?.preNervousness === 'number') {
      run.preNervousness = Math.round(parsed.data.preNervousness * 10) / 10;
    }
    store.setRun(run);

    const { token } = createSessionToken(runId);

    res.status(201).json({
      run,
      sessionToken: token,
    });
  });

  // GET /api/runs/:id — Fetch run state (auth + ownership required)
  router.get('/api/runs/:id', requireRunSession, (req: AuthenticatedRequest, res) => {
    const run = store.getRun(paramString(req.params.id));
    if (!run) {
      res.status(404).json({ error: 'run_not_found' });
      return;
    }
    res.json({
      run,
      reviewJobs: store.listReviewJobsForRun(run.id),
    });
  });

  // POST /api/runs/:id/events — Validate & reduce game event; auto-generate feedback on RESOLVE_ENCOUNTER
  router.post('/api/runs/:id/events', requireRunSession, async (req: AuthenticatedRequest, res) => {
    const run = store.getRun(paramString(req.params.id));
    if (!run) {
      res.status(404).json({ error: 'run_not_found' });
      return;
    }

    const body = req.body && typeof req.body === 'object' ? { ...req.body, runId: run.id } : req.body;
    const parsed = GameEventSchema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: 'invalid_event', details: parsed.error.flatten() });
      return;
    }

    const event = parsed.data;
    const reduced = reduceRunState(run, event);
    if (!reduced.accepted) {
      // Idempotent duplicate event returns 200 with current state and accepted: false
      const statusCode = reduced.reason === 'duplicate_event' ? 200 : 409;
      res.status(statusCode).json({
        accepted: false,
        reason: reduced.reason,
        run: reduced.state,
      });
      return;
    }

    let finalState = reduced.state;
    store.setRun(finalState);

    // Automatically generate post-round coaching feedback via Gemini 4 Interactions API on RESOLVE_ENCOUNTER
    if (event.kind === 'RESOLVE_ENCOUNTER') {
      const encounterId = event.encounterId ?? run.currentEncounter;
      if (encounterId && finalState.encounters[encounterId]) {
        try {
          const feedback = await generatePostRoundFeedback(finalState, encounterId);
          finalState = structuredClone(finalState);
          finalState.encounters[encounterId].feedback = feedback;
          finalState.updatedAt = Date.now();
          store.setRun(finalState);
        } catch (err) {
          console.warn('[api] Post-round feedback generation error:', (err as Error)?.message);
        }
      }
    }

    res.json({
      accepted: true,
      run: finalState,
    });
  });

  // POST /api/runs/:id/review — Start async Managed Agent coaching review job
  router.post('/api/runs/:id/review', requireRunSession, (req: AuthenticatedRequest, res) => {
    const run = store.getRun(paramString(req.params.id));
    if (!run) {
      res.status(404).json({ error: 'run_not_found' });
      return;
    }

    const parsed = StartReviewBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'invalid_request', details: parsed.error.flatten() });
      return;
    }

    const job = startManagedReviewJob(run, parsed.data.encounterId);
    res.status(202).json({ job });
  });

  // GET /api/runs/:id/review/:jobId — Poll latest ReviewJob status
  router.get('/api/runs/:id/review/:jobId', requireRunSession, (req: AuthenticatedRequest, res) => {
    const runId = paramString(req.params.id);
    const job = store.getReviewJob(paramString(req.params.jobId));
    if (!job || job.runId !== runId) {
      res.status(404).json({ error: 'review_job_not_found' });
      return;
    }
    res.json({ job });
  });

  // DELETE /api/runs/:id — Delete run & associated review jobs
  router.delete('/api/runs/:id', requireRunSession, (req: AuthenticatedRequest, res) => {
    const runId = paramString(req.params.id);
    const deleted = store.deleteRun(runId);
    if (!deleted) {
      res.status(404).json({ error: 'run_not_found' });
      return;
    }
    res.json({ deleted: true, runId });
  });

  return router;
}
