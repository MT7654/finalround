import { z } from 'zod';

const CareerEncounterIdSchema = z.enum([
  'gatekeeper',
  'deadline',
  'knowitall',
  'doubtfire',
  'hydra',
  'nobody',
]);

export const SourceFactSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
  sourceExcerpt: z.string().optional(),
  origin: z.enum(['posting', 'user', 'simulation']),
  confirmed: z.boolean(),
});
export type SourceFact = z.infer<typeof SourceFactSchema>;

export const JobCompetencySchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  category: z.enum(['technical', 'behavioral', 'leadership', 'domain', 'communication']),
  importance: z.enum(['required', 'preferred', 'inferred']),
  sourceExcerpt: z.string().optional(),
  confirmed: z.boolean(),
});
export type JobCompetency = z.infer<typeof JobCompetencySchema>;

export const JobProfileSchema = z.object({
  id: z.string().min(1),
  version: z.number().int().positive(),
  roleTitle: z.string().min(1),
  companyName: z.string().optional(),
  seniority: z.enum(['entry', 'mid', 'senior', 'lead', 'unknown']),
  domain: z.string().min(1),
  summary: z.string().min(1),
  responsibilities: z.array(SourceFactSchema),
  competencies: z.array(JobCompetencySchema),
  unknowns: z.array(z.string()),
  userConfirmed: z.boolean(),
  truncated: z.boolean().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type JobProfile = z.infer<typeof JobProfileSchema>;

export const CareerArtifactSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  subtitle: z.string().min(1),
  text: z.string().min(1),
  origin: z.enum(['posting', 'user', 'simulation']),
  sourceFactId: z.string().optional(),
  targetEncounter: CareerEncounterIdSchema,
  clueHint: z.string().min(1),
});
export type CareerArtifact = z.infer<typeof CareerArtifactSchema>;

export const CareerHydraPillarSchema = z.object({
  key: z.enum(['efficiency', 'growth', 'resilience']),
  label: z.string().min(1),
  panelistName: z.string().min(1),
  concernText: z.string().min(1),
  minAllocation: z.number().int().min(15).max(35),
});
export type CareerHydraPillar = z.infer<typeof CareerHydraPillarSchema>;

export const CareerPitchOptionSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  detail: z.string().min(1),
});
export type CareerPitchOption = z.infer<typeof CareerPitchOptionSchema>;

export const CareerEncounterPackSchema = z.object({
  encounterId: CareerEncounterIdSchema,
  competencyIds: z.array(z.string()),
  openingQuestion: z.string().min(1),
  questionBank: z.array(z.string().min(1)),
  artifacts: z.array(CareerArtifactSchema),
  challenge: z.object({
    templateId: z.enum(['deadline_pitch', 'doubtfire_evidence', 'hydra_tradeoff']),
    title: z.string().min(1),
    instructions: z.string().min(1),
    pitchOptions: z.array(CareerPitchOptionSchema).optional(),
    hydraPillars: z.array(CareerHydraPillarSchema).optional(),
    validationVersion: z.string().min(1),
  }),
  rubricId: z.string().min(1),
  rubricVersion: z.string().min(1),
});
export type CareerEncounterPack = z.infer<typeof CareerEncounterPackSchema>;

export const CareerPlanSchema = z.object({
  id: z.string().min(1),
  profileId: z.string().min(1),
  profileVersion: z.number().int().positive(),
  seed: z.string().min(1),
  source: z.enum(['gemini', 'fallback']),
  encounters: z.array(CareerEncounterPackSchema),
  createdAt: z.number(),
});
export type CareerPlan = z.infer<typeof CareerPlanSchema>;

export function validateHydraPillarsFeasibility(pillars: CareerHydraPillar[]): {
  valid: boolean;
  reason?: string;
} {
  if (!Array.isArray(pillars) || pillars.length !== 3) {
    return { valid: false, reason: 'hydra_pillars_must_have_3_entries' };
  }
  const keys = new Set(pillars.map((p) => p.key));
  if (!keys.has('efficiency') || !keys.has('growth') || !keys.has('resilience')) {
    return { valid: false, reason: 'hydra_pillars_missing_required_keys' };
  }
  let sum = 0;
  for (const p of pillars) {
    if (!Number.isInteger(p.minAllocation) || p.minAllocation < 15 || p.minAllocation > 35) {
      return { valid: false, reason: `hydra_pillar_${p.key}_min_out_of_bounds` };
    }
    sum += p.minAllocation;
  }
  if (sum > 85) {
    return { valid: false, reason: `hydra_pillars_sum_exceeds_85(${sum})` };
  }
  return { valid: true };
}

export function findCareerArtifact(
  plan: CareerPlan | undefined,
  artifactId: string
): CareerArtifact | undefined {
  if (!plan) return undefined;
  for (const enc of plan.encounters) {
    const found = enc.artifacts.find((a) => a.id === artifactId);
    if (found) return found;
  }
  return undefined;
}
