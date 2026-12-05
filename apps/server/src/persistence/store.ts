import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { CareerPlan, JobProfile, ReviewJob, RunState } from '@final-round/shared';

const TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const SNAPSHOT_DIR = path.join(os.tmpdir(), 'final-round-state');
const SNAPSHOT_FILE = path.join(SNAPSHOT_DIR, 'state-snapshot.json');

export interface StoredCareerProfile {
  profile: JobProfile;
  ownerSessionId: string;
  updatedAt: number;
}

export interface StoredCareerPlan {
  plan: CareerPlan;
  ownerSessionId: string;
  updatedAt: number;
}

interface PersistedSnapshot {
  version: number;
  savedAt: number;
  runs: RunState[];
  reviewJobs: ReviewJob[];
  careerProfiles?: StoredCareerProfile[];
  careerPlans?: StoredCareerPlan[];
}

export class StateStore {
  private readonly runs = new Map<string, RunState>();
  private readonly reviewJobs = new Map<string, ReviewJob>();
  private readonly careerProfiles = new Map<string, StoredCareerProfile>();
  private readonly careerPlans = new Map<string, StoredCareerPlan>();
  private readonly persistenceMode = 'ephemeral_memory_disk' as const;
  private persistTimer: NodeJS.Timeout | null = null;
  private cleanupTimer: NodeJS.Timeout;

  constructor() {
    this.loadSnapshot();
    this.cleanupExpired();
    this.cleanupTimer = setInterval(() => {
      this.cleanupExpired();
    }, 15 * 60 * 1000);
    this.cleanupTimer.unref();
  }

  getPersistenceMode(): 'ephemeral_memory_disk' {
    return this.persistenceMode;
  }

  getRun(runId: string): RunState | undefined {
    const run = this.runs.get(runId);
    if (!run) return undefined;
    if (Date.now() - run.updatedAt > TTL_MS) {
      this.deleteRun(runId);
      return undefined;
    }
    return run;
  }

  setRun(run: RunState): void {
    this.runs.set(run.id, run);
    this.schedulePersist();
  }

  deleteRun(runId: string): boolean {
    const existed = this.runs.delete(runId);
    for (const [jobId, job] of this.reviewJobs.entries()) {
      if (job.runId === runId) {
        this.reviewJobs.delete(jobId);
      }
    }
    if (existed) {
      this.schedulePersist();
    }
    return existed;
  }

  getReviewJob(jobId: string): ReviewJob | undefined {
    const job = this.reviewJobs.get(jobId);
    if (!job) return undefined;
    if (Date.now() - job.updatedAt > TTL_MS) {
      this.reviewJobs.delete(jobId);
      return undefined;
    }
    return job;
  }

  setReviewJob(job: ReviewJob): void {
    this.reviewJobs.set(job.id, job);
    this.schedulePersist();
  }

  listReviewJobsForRun(runId: string): ReviewJob[] {
    const out: ReviewJob[] = [];
    for (const job of this.reviewJobs.values()) {
      if (job.runId === runId) {
        out.push(job);
      }
    }
    return out.sort((a, b) => b.createdAt - a.createdAt);
  }

  // Career Mode profiles & plans (bound to ownerSessionId)
  getCareerProfile(profileId: string): StoredCareerProfile | undefined {
    const entry = this.careerProfiles.get(profileId);
    if (!entry) return undefined;
    if (Date.now() - entry.updatedAt > TTL_MS) {
      this.deleteCareerProfile(profileId);
      return undefined;
    }
    return entry;
  }

  setCareerProfile(profile: JobProfile, ownerSessionId: string): void {
    this.careerProfiles.set(profile.id, {
      profile,
      ownerSessionId,
      updatedAt: Date.now(),
    });
    this.schedulePersist();
  }

  invalidateCareerPlansForProfile(profileId: string): void {
    let changed = false;
    for (const [planId, entry] of this.careerPlans.entries()) {
      if (entry.plan.profileId === profileId) {
        this.careerPlans.delete(planId);
        changed = true;
      }
    }
    if (changed) {
      this.schedulePersist();
    }
  }

  deleteCareerProfile(profileId: string): boolean {
    const existed = this.careerProfiles.delete(profileId);
    for (const [planId, entry] of this.careerPlans.entries()) {
      if (entry.plan.profileId === profileId) {
        this.careerPlans.delete(planId);
      }
    }
    // Also delete any runs bound to this profile
    for (const [runId, run] of this.runs.entries()) {
      if (run.careerProfile?.id === profileId) {
        this.deleteRun(runId);
      }
    }
    if (existed) {
      this.schedulePersist();
    }
    return existed;
  }

  getCareerPlan(planId: string): StoredCareerPlan | undefined {
    const entry = this.careerPlans.get(planId);
    if (!entry) return undefined;
    if (Date.now() - entry.updatedAt > TTL_MS) {
      this.careerPlans.delete(planId);
      return undefined;
    }
    return entry;
  }

  findCachedCareerPlan(profileId: string, profileVersion: number): StoredCareerPlan | undefined {
    for (const entry of this.careerPlans.values()) {
      if (
        entry.plan.profileId === profileId &&
        entry.plan.profileVersion === profileVersion &&
        Date.now() - entry.updatedAt <= TTL_MS
      ) {
        return entry;
      }
    }
    return undefined;
  }

  setCareerPlan(plan: CareerPlan, ownerSessionId: string): void {
    this.careerPlans.set(plan.id, {
      plan,
      ownerSessionId,
      updatedAt: Date.now(),
    });
    this.schedulePersist();
  }

  private cleanupExpired(): void {
    const now = Date.now();
    let changed = false;
    for (const [id, run] of this.runs.entries()) {
      if (now - run.updatedAt > TTL_MS) {
        this.runs.delete(id);
        changed = true;
      }
    }
    for (const [id, job] of this.reviewJobs.entries()) {
      if (now - job.updatedAt > TTL_MS) {
        this.reviewJobs.delete(id);
        changed = true;
      }
    }
    for (const [id, entry] of this.careerProfiles.entries()) {
      if (now - entry.updatedAt > TTL_MS) {
        this.careerProfiles.delete(id);
        changed = true;
      }
    }
    for (const [id, entry] of this.careerPlans.entries()) {
      if (now - entry.updatedAt > TTL_MS) {
        this.careerPlans.delete(id);
        changed = true;
      }
    }
    if (changed) {
      this.schedulePersist();
    }
  }

  private loadSnapshot(): void {
    try {
      if (!fs.existsSync(SNAPSHOT_FILE)) return;
      const raw = fs.readFileSync(SNAPSHOT_FILE, 'utf8');
      const parsed = JSON.parse(raw) as PersistedSnapshot;
      const now = Date.now();
      if (Array.isArray(parsed.runs)) {
        for (const run of parsed.runs) {
          if (run?.id && now - (run.updatedAt ?? 0) <= TTL_MS) {
            this.runs.set(run.id, run);
          }
        }
      }
      if (Array.isArray(parsed.reviewJobs)) {
        for (const job of parsed.reviewJobs) {
          if (job?.id && now - (job.updatedAt ?? 0) <= TTL_MS) {
            this.reviewJobs.set(job.id, job);
          }
        }
      }
      if (Array.isArray(parsed.careerProfiles)) {
        for (const entry of parsed.careerProfiles) {
          if (entry?.profile?.id && now - (entry.updatedAt ?? 0) <= TTL_MS) {
            this.careerProfiles.set(entry.profile.id, entry);
          }
        }
      }
      if (Array.isArray(parsed.careerPlans)) {
        for (const entry of parsed.careerPlans) {
          if (entry?.plan?.id && now - (entry.updatedAt ?? 0) <= TTL_MS) {
            this.careerPlans.set(entry.plan.id, entry);
          }
        }
      }
    } catch {
      // Non-fatal: start with empty in-memory store if snapshot is corrupted/unreadable
    }
  }

  private schedulePersist(): void {
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.flushToDisk();
    }, 250);
    this.persistTimer.unref();
  }

  flushToDisk(): void {
    try {
      fs.mkdirSync(SNAPSHOT_DIR, { recursive: true });
      const payload: PersistedSnapshot = {
        version: 2,
        savedAt: Date.now(),
        runs: Array.from(this.runs.values()),
        reviewJobs: Array.from(this.reviewJobs.values()),
        careerProfiles: Array.from(this.careerProfiles.values()),
        careerPlans: Array.from(this.careerPlans.values()),
      };
      const tmpFile = `${SNAPSHOT_FILE}.tmp`;
      fs.writeFileSync(tmpFile, JSON.stringify(payload), 'utf8');
      fs.renameSync(tmpFile, SNAPSHOT_FILE);
    } catch {
      // Best-effort local disk snapshot
    }
  }

  close(): void {
    clearInterval(this.cleanupTimer);
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    this.flushToDisk();
  }
}

export const store = new StateStore();
