import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

// Load .env from cwd or workspace root without ever logging secret values
const envCandidates = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), '../../.env'),
];
for (const envPath of envCandidates) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
  }
}

function parseBool(val: string | undefined, defaultValue: boolean): boolean {
  if (val === undefined || val === '') return defaultValue;
  const normalized = val.trim().toLowerCase();
  if (normalized === 'false' || normalized === '0' || normalized === 'no' || normalized === 'off') {
    return false;
  }
  if (normalized === 'true' || normalized === '1' || normalized === 'yes' || normalized === 'on') {
    return true;
  }
  return defaultValue;
}

function parsePort(val: string | undefined, fallback: number): number {
  const n = Number(val);
  return Number.isInteger(n) && n > 0 && n < 65536 ? n : fallback;
}

const rawApiKey = (process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY ?? '').trim();
const rawSessionSecret = (process.env.SESSION_SECRET ?? '').trim();

export const config = {
  port: parsePort(process.env.PORT, 8080),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  geminiApiKey: rawApiKey || undefined,
  hasGeminiApiKey: rawApiKey.length > 0,
  sessionSecret: rawSessionSecret || crypto.randomBytes(32).toString('hex'),
  models: {
    live: (process.env.GEMINI_LIVE_MODEL ?? 'gemini-3.8-live').trim(),
    reasoning: (process.env.GEMINI_REASONING_MODEL ?? 'gemini-4-hydrogen').trim(),
    fast: (process.env.GEMINI_FAST_MODEL ?? 'gemini-3.5-flash-lite').trim(),
    decision: (process.env.GEMINI_DECISION_MODEL ?? 'gemini-decision-1').trim(),
    managedAgent: (process.env.GEMINI_MANAGED_AGENT_ID ?? 'antigravity-preview-09-2026').trim(),
  },
  features: {
    liveApi: parseBool(process.env.FEATURE_LIVE_API, true),
    decisionsApi: parseBool(process.env.FEATURE_DECISIONS_API, true),
    managedAgents: parseBool(process.env.FEATURE_MANAGED_AGENTS, true),
  },
  corsOrigin: process.env.CORS_ORIGIN ?? '*',
} as const;

export function getRedactedCapabilities(persistenceMode: string) {
  const apiReady = config.hasGeminiApiKey;
  return {
    apiConfigured: apiReady,
    persistenceMode,
    models: {
      live: config.models.live,
      reasoning: config.models.reasoning,
      decision: config.models.decision,
      managedAgent: config.models.managedAgent,
    },
    features: {
      liveApi: config.features.liveApi && apiReady,
      decisionsApi: config.features.decisionsApi && apiReady,
      managedAgents: config.features.managedAgents && apiReady,
      textFallback: true,
    },
  };
}
