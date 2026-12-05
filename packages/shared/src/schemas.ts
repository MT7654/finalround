import { z } from 'zod';
import { CareerPlanSchema, JobProfileSchema } from './career.js';

export const StageSchema = z.enum([
  'locked',
  'available',
  'prep',
  'intro',
  'active',
  'resolving',
  'passed',
  'retry',
  'walkaway',
]);
export type Stage = z.infer<typeof StageSchema>;

export const DifficultyModeSchema = z.enum(['story', 'standard', 'nightmare', 'relaxed']);
export type DifficultyMode = z.infer<typeof DifficultyModeSchema>;

export const EncounterIdSchema = z.enum([
  'gatekeeper',
  'deadline',
  'knowitall',
  'doubtfire',
  'hydra',
  'nobody',
]);
export type EncounterId = z.infer<typeof EncounterIdSchema>;

export const NpcMoodSchema = z.enum([
  'neutral',
  'engaged',
  'skeptical',
  'bored',
  'irritated',
  'impressed',
]);
export type NpcMood = z.infer<typeof NpcMoodSchema>;

export const NpcAnimationSchema = z.enum([
  'idle',
  'listen',
  'speak',
  'nod',
  'lean_forward',
  'cross_arms',
  'glance_watch',
  'tap_fingers',
  'frown',
  'smile',
  'head_tilt',
  'point_to_evidence',
  'gavel',
]);
export type NpcAnimation = z.infer<typeof NpcAnimationSchema>;

export const NpcStateSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: z.string(),
  trust: z.number().min(0).max(100),
  interest: z.number().min(0).max(100),
  impatience: z.number().min(0).max(100),
  skepticism: z.number().min(0).max(100),
  approval: z.number().min(0).max(100),
  clarity: z.number().min(0).max(100),
  mood: NpcMoodSchema,
  animation: NpcAnimationSchema,
  lastMoodChangeAt: z.number().default(0),
  concernId: z.string().optional(),
  concernAddressed: z.boolean().default(false),
});
export type NpcState = z.infer<typeof NpcStateSchema>;

export const ArtifactTypeSchema = z.enum(['intel', 'portfolio']);
export type ArtifactType = z.infer<typeof ArtifactTypeSchema>;

export const ArtifactSchema = z.object({
  id: z.string(),
  title: z.string(),
  type: ArtifactTypeSchema,
  publicSource: z.string(),
  location: z.string(),
  scene: z.enum(['lobby', 'deadline_vestibule', 'doubtfire_vestibule', 'hydra_vestibule']),
  position: z.tuple([z.number(), z.number(), z.number()]),
  readableText: z.string(),
  evidenceFacts: z.array(z.string()),
  relatedBosses: z.array(EncounterIdSchema),
  strategicHint: z.string(),
  canonicalFactKey: z.string().optional(),
});
export type Artifact = z.infer<typeof ArtifactSchema>;

export const DecisionResultSchema = z.object({
  questionId: z.string(),
  questionType: z.enum(['noul', 'choice', 'score']),
  value: z.union([z.boolean(), z.string(), z.number()]),
  confidence: z.number().min(0).max(1),
  noulProbability: z.number().min(0).max(1).optional(),
  probabilities: z.record(z.number()).optional(),
  source: z.enum(['decisions', 'fallback', 'fixture']),
});
export type DecisionResult = z.infer<typeof DecisionResultSchema>;

export const DecisionBatchSchema = z.object({
  turnId: z.string(),
  source: z.enum(['decisions', 'fallback', 'fixture']),
  model: z.string(),
  latencyMs: z.number(),
  results: z.array(DecisionResultSchema),
  appliedRules: z.array(z.string()),
});
export type DecisionBatch = z.infer<typeof DecisionBatchSchema>;

export const ClaimRecordSchema = z.object({
  id: z.string(),
  turnId: z.string(),
  encounterId: EncounterIdSchema,
  factKey: z.string(),
  excerpt: z.string(),
  confirmed: z.boolean(),
  contradictionDetected: z.boolean().default(false),
  corrected: z.boolean().default(false),
  supportingArtifactId: z.string().optional(),
  at: z.number(),
});
export type ClaimRecord = z.infer<typeof ClaimRecordSchema>;

export const TurnRecordSchema = z.object({
  turnId: z.string(),
  encounterId: EncounterIdSchema,
  speakerId: z.string(),
  transcript: z.string(),
  npcReply: z.string().optional(),
  selectedArtifactIds: z.array(z.string()),
  durationMs: z.number(),
  interrupted: z.boolean().default(false),
  decisionBatch: DecisionBatchSchema.optional(),
  appliedDeltas: z.record(z.number()).default({}),
  at: z.number(),
});
export type TurnRecord = z.infer<typeof TurnRecordSchema>;

export const RankSchema = z.enum(['S', 'A', 'B', 'C', 'RETRY']);
export type Rank = z.infer<typeof RankSchema>;

export const ScoreBreakdownSchema = z.object({
  relevance: z.number().min(0).max(100),
  specificity: z.number().min(0).max(100),
  reasoning: z.number().min(0).max(100),
  adaptability: z.number().min(0).max(100),
  clarity: z.number().min(0).max(100),
  weightedTotal: z.number().min(0).max(100),
  rank: RankSchema,
  rubricVersion: z.string(),
  gatesPassed: z.boolean(),
  gateReasons: z.array(z.string()),
});
export type ScoreBreakdown = z.infer<typeof ScoreBreakdownSchema>;

export const FeedbackReportSchema = z.object({
  summary: z.string(),
  strengths: z.array(z.object({ quoteOrAction: z.string(), reason: z.string() })),
  improvements: z.array(z.object({ quoteOrAction: z.string(), practice: z.string() })),
  nextChallengeId: z.string(),
  uncertainty: z.string().optional(),
  source: z.enum(['interactions', 'managed_agent', 'deterministic_fallback']),
  model: z.string(),
});
export type FeedbackReport = z.infer<typeof FeedbackReportSchema>;

export const HydraAllocationSchema = z.object({
  efficiency: z.number().int().min(0).max(100),
  growth: z.number().int().min(0).max(100),
  resilience: z.number().int().min(0).max(100),
});
export type HydraAllocation = z.infer<typeof HydraAllocationSchema>;

export const EncounterStateSchema = z.object({
  id: EncounterIdSchema,
  stage: StageSchema,
  implemented: z.boolean(),
  elapsedMs: z.number().default(0),
  timeBudgetMs: z.number(),
  turnCount: z.number().default(0),
  maxTurns: z.number().default(8),
  npcs: z.record(NpcStateSchema),
  activeSpeakerId: z.string(),
  selectedPitchFacts: z.array(z.string()).default([]),
  pitchSubmitted: z.boolean().default(false),
  corroboratedFacts: z.array(z.string()).default([]),
  presentedArtifacts: z.array(z.string()).default([]),
  doubtfirePhase: z.enum(['claim', 'cross_exam']).default('claim'),
  hydraAllocation: HydraAllocationSchema.default({ efficiency: 35, growth: 35, resilience: 30 }),
  hydraSubmitted: z.boolean().default(false),
  interruptCount: z.number().default(0),
  recoveredFromInterrupt: z.boolean().default(false),
  scoreBreakdown: ScoreBreakdownSchema.optional(),
  feedback: FeedbackReportSchema.optional(),
  bestRank: RankSchema.optional(),
  outcomeReason: z.string().optional(),
});
export type EncounterState = z.infer<typeof EncounterStateSchema>;

export const ReviewJobSchema = z.object({
  id: z.string(),
  runId: z.string(),
  encounterId: EncounterIdSchema,
  interactionId: z.string().optional(),
  status: z.enum(['pending', 'running', 'completed', 'failed']),
  source: z.enum(['managed_agent', 'interactions_fallback']),
  model: z.string(),
  report: FeedbackReportSchema.optional(),
  rawText: z.string().optional(),
  error: z.string().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type ReviewJob = z.infer<typeof ReviewJobSchema>;

export const RunStateSchema = z.object({
  id: z.string(),
  seed: z.string(),
  mode: DifficultyModeSchema,
  candidateVersion: z.string(),
  campaignType: z.enum(['story', 'career']).optional(),
  careerProfile: JobProfileSchema.optional(),
  careerPlan: CareerPlanSchema.optional(),
  preNervousness: z.number().min(0).max(10).optional(),
  postNervousness: z.number().min(0).max(10).optional(),
  currentScene: z.enum(['lobby', 'deadline', 'doubtfire', 'hydra']),
  currentEncounter: EncounterIdSchema.nullable(),
  unlockedIds: z.array(EncounterIdSchema),
  discoveredArtifacts: z.array(z.string()),
  encounters: z.record(EncounterStateSchema),
  claims: z.array(ClaimRecordSchema),
  turns: z.array(TurnRecordSchema),
  appliedEventIds: z.array(z.string()),
  revision: z.number(),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type RunState = z.infer<typeof RunStateSchema>;

export const GameEventSchema = z.object({
  id: z.string().min(1),
  runId: z.string().min(1),
  encounterId: EncounterIdSchema.optional(),
  seq: z.number().int().nonnegative(),
  turnId: z.string().optional(),
  kind: z.enum([
    'DISCOVER_ARTIFACT',
    'ENTER_ENCOUNTER',
    'START_DIALOGUE',
    'SELECT_PITCH_FACTS',
    'PRESENT_ARTIFACT',
    'UPDATE_HYDRA_ALLOCATION',
    'SUBMIT_HYDRA_ALLOCATION',
    'SPEAKING_DURATION_TICK',
    'TRIGGER_INTERRUPTION',
    'APPLY_TURN_EVALUATION',
    'RESOLVE_ENCOUNTER',
    'RETRY_ENCOUNTER',
    'RETURN_TO_LOBBY',
    'SET_ACTIVE_SPEAKER',
    'SET_MODE',
    'RECORD_POST_NERVOUSNESS',
  ]),
  at: z.number(),
  payload: z.record(z.unknown()).default({}),
});
export type GameEvent = z.infer<typeof GameEventSchema>;

// WebSocket protocol types (client <-> server)
export type LiveConnectionStatus =
  | 'idle'
  | 'permission'
  | 'connecting'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'reconnecting'
  | 'muted'
  | 'ended'
  | 'error'
  | 'text_fallback';

export interface ClientWsMessage {
  type:
    | 'client.ready'
    | 'audio.chunk'
    | 'audio.end'
    | 'text.turn'
    | 'player.action'
    | 'interrupt.npc'
    | 'mute'
    | 'stop';
  encounterId?: EncounterId;
  data?: string; // base64 PCM 16kHz mono
  text?: string;
  durationMs?: number;
  selectedArtifactIds?: string[];
  muted?: boolean;
  action?: { kind: string; payload?: Record<string, unknown> };
}

export interface ServerWsMessage {
  type:
    | 'server.status'
    | 'audio.chunk'
    | 'audio.flush'
    | 'transcript.partial'
    | 'transcript.final'
    | 'npc.state'
    | 'decision.applied'
    | 'interruption'
    | 'encounter.result'
    | 'run.state'
    | 'error';
  status?: LiveConnectionStatus;
  speakerId?: string;
  speakerName?: string;
  data?: string; // base64 PCM 24kHz mono
  generationId?: number;
  text?: string;
  isUser?: boolean;
  npcStates?: Record<string, NpcState>;
  decisionBatch?: DecisionBatch;
  runState?: RunState;
  reason?: string;
  message?: string;
  code?: string;
}
