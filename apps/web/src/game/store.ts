import { create } from 'zustand';
import {
  BOSSES,
  type CareerEncounterPack,
  type CareerPlan,
  type ClientWsMessage,
  type DifficultyMode,
  type EncounterId,
  type GameEvent,
  type JobProfile,
  type LiveConnectionStatus,
  type NpcState,
  type ReviewJob,
  type RunState,
  type ServerWsMessage,
} from '@final-round/shared';
import { audioEngine } from '../audio/audioEngine';

const STORAGE_RUN_ID = 'final_round_run_id';
const STORAGE_TOKEN = 'final_round_session_token';

export function getCareerEncounterPack(
  plan: CareerPlan | null | undefined,
  encounterId: EncounterId
): CareerEncounterPack | undefined {
  return plan?.encounters.find((e) => e.encounterId === encounterId);
}

export interface CutInBanner {
  id: string;
  speakerId: string;
  speakerName: string;
  tagline: string;
  tone: 'positive' | 'warning' | 'danger';
}

export interface CaptionEntry {
  id: string;
  speaker: string;
  text: string;
  isUser: boolean;
  at: number;
}

export type MicConsentState = 'unknown' | 'granted' | 'denied' | 'text_only';

export interface CapabilitiesInfo {
  liveVoice?: boolean;
  decisions?: boolean;
  interactions?: boolean;
  managedAgent?: boolean;
  models?: Record<string, string>;
  [key: string]: unknown;
}

interface GameStoreState {
  runState: RunState | null;
  sessionToken: string | null;
  screen: 'title' | 'playing';
  loading: boolean;
  error: string | null;
  capabilities: CapabilitiesInfo | null;

  liveStatus: LiveConnectionStatus;
  micConsent: MicConsentState;
  muted: boolean;
  captionsEnabled: boolean;
  bgmEnabled: boolean;
  reducedMotion: boolean;
  volume: number;
  captions: CaptionEntry[];

  speakingMs: number;
  deadlineElapsedMs: number;

  journalOpen: boolean;
  floorDirectoryOpen: boolean;
  debugDrawerOpen: boolean;
  settingsOpen: boolean;
  inspectedArtifactId: string | null;

  reviewJob: ReviewJob | null;
  reviewLoading: boolean;

  // Career Mode & Persona 5 Cut-In + Nervous-User UX
  careerSetupOpen: boolean;
  careerProfile: JobProfile | null;
  careerProfileSource: 'gemini' | 'fallback' | null;
  careerPlan: CareerPlan | null;
  careerLoading: boolean;
  careerError: string | null;
  preNervousness: number | null;
  postNervousness: number | null;
  groundingSecondsLeft: number;
  cutInBanner: CutInBanner | null;

  // Actions
  fetchCapabilities: () => Promise<void>;
  hasSavedRun: () => boolean;
  setError: (err: string | null) => void;
  setMicConsent: (consent: MicConsentState) => void;
  setMuted: (muted: boolean) => void;
  toggleMuted: () => void;
  setCaptionsEnabled: (enabled: boolean) => void;
  setBgmEnabled: (enabled: boolean) => void;
  setReducedMotion: (reduced: boolean) => void;
  setVolume: (v: number) => void;

  setJournalOpen: (open: boolean) => void;
  setFloorDirectoryOpen: (open: boolean) => void;
  setDebugDrawerOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setInspectedArtifactId: (id: string | null) => void;

  setCareerSetupOpen: (open: boolean) => void;
  setPreNervousness: (n: number | null) => void;
  startGrounding: (sec?: number) => void;
  skipGrounding: () => void;
  triggerCutIn: (banner: Omit<CutInBanner, 'id'>) => void;

  extractJobProfile: (input: {
    jobText: string;
    roleTitle?: string;
    companyName?: string;
    seniority?: string;
    practiceFocus?: string;
    consent: boolean;
  }) => Promise<JobProfile | null>;
  confirmJobProfile: (
    edits: Partial<JobProfile> & { userConfirmed: boolean }
  ) => Promise<JobProfile | null>;
  generateCareerPlan: (difficulty?: DifficultyMode) => Promise<CareerPlan | null>;
  startCareerRun: (difficulty: DifficultyMode, withGrounding?: boolean) => Promise<void>;
  deleteCareerProfile: () => Promise<void>;
  recordPostNervousness: (score: number) => Promise<void>;

  initNewRun: (mode: DifficultyMode) => Promise<void>;
  resumeRun: () => Promise<void>;
  clearRunData: () => Promise<void>;
  dispatchEvent: (
    kind: GameEvent['kind'],
    payload?: Record<string, unknown>,
    encounterId?: EncounterId
  ) => Promise<RunState | null>;

  enterEncounter: (encounterId: EncounterId) => Promise<void>;
  connectLive: (encounterId: EncounterId) => void;
  disconnectLive: () => void;
  sendTextTurn: (text: string, selectedArtifactIds?: string[]) => Promise<void>;
  sendInterruptNpc: () => void;
  finishEncounter: () => Promise<void>;
  retryEncounter: () => Promise<void>;
  returnToLobby: () => Promise<void>;
  triggerManagedAgentReview: () => Promise<void>;
}

// Module-level non-serializable transport handles
let ws: WebSocket | null = null;
let eventSeq = 1;
let currentGenerationId = 1;
let reviewPollTimer: number | null = null;
let speakingInterval: number | null = null;
let isCurrentlySpeaking = false;
let sent20sTick = false;
let sent30sTick = false;
let sent38sInterrupt = false;
let encounterClockInterval: number | null = null;
let groundingInterval: number | null = null;
let cutInTimer: number | null = null;

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function buildHeaders(token: string | null): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
    headers['x-session-token'] = token;
  }
  return headers;
}

function stopReviewPolling(): void {
  if (reviewPollTimer !== null) {
    window.clearTimeout(reviewPollTimer);
    reviewPollTimer = null;
  }
}

function stopSpeakingTimers(): void {
  if (speakingInterval !== null) {
    window.clearInterval(speakingInterval);
    speakingInterval = null;
  }
  isCurrentlySpeaking = false;
  sent20sTick = false;
  sent30sTick = false;
  sent38sInterrupt = false;
}

function stopEncounterClock(): void {
  if (encounterClockInterval !== null) {
    window.clearInterval(encounterClockInterval);
    encounterClockInterval = null;
  }
}

function stopGroundingTimer(): void {
  if (groundingInterval !== null) {
    window.clearInterval(groundingInterval);
    groundingInterval = null;
  }
}

function moodToCutIn(
  npc: NpcState
): { tagline: string; tone: 'positive' | 'warning' | 'danger' } | null {
  if (npc.mood === 'impressed' || npc.mood === 'engaged') {
    return { tagline: 'SHARP ANSWER!', tone: 'positive' };
  }
  if (npc.mood === 'skeptical') {
    return { tagline: 'PROVE IT!', tone: 'warning' };
  }
  if (npc.mood === 'irritated' || npc.mood === 'bored') {
    return { tagline: "TIME'S UP!", tone: 'danger' };
  }
  return null;
}

export const useGameStore = create<GameStoreState>((set, get) => ({
  runState: null,
  sessionToken: localStorage.getItem(STORAGE_TOKEN),
  screen: 'title',
  loading: false,
  error: null,
  capabilities: null,

  liveStatus: 'idle',
  micConsent: 'unknown',
  muted: false,
  captionsEnabled: true,
  bgmEnabled: true,
  reducedMotion:
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  volume: 0.85,
  captions: [],

  speakingMs: 0,
  deadlineElapsedMs: 0,

  journalOpen: false,
  floorDirectoryOpen: false,
  debugDrawerOpen: false,
  settingsOpen: false,
  inspectedArtifactId: null,

  reviewJob: null,
  reviewLoading: false,

  careerSetupOpen: false,
  careerProfile: null,
  careerProfileSource: null,
  careerPlan: null,
  careerLoading: false,
  careerError: null,
  preNervousness: null,
  postNervousness: null,
  groundingSecondsLeft: 0,
  cutInBanner: null,

  fetchCapabilities: async () => {
    try {
      const res = await fetch('/api/capabilities');
      if (!res.ok) return;
      const data = (await res.json()) as CapabilitiesInfo;
      set({ capabilities: data });
    } catch {
      // Server may not be up yet
    }
  },

  hasSavedRun: () => Boolean(localStorage.getItem(STORAGE_RUN_ID)),

  setError: (error) => set({ error }),

  setMicConsent: (micConsent) => {
    set({
      micConsent,
      liveStatus: micConsent === 'text_only' ? 'text_fallback' : get().liveStatus,
    });
  },

  setMuted: (muted) => {
    audioEngine.setMuted(muted);
    set({ muted });
    if (ws && ws.readyState === WebSocket.OPEN) {
      const msg: ClientWsMessage = { type: 'mute', muted };
      ws.send(JSON.stringify(msg));
    }
  },

  toggleMuted: () => {
    const next = !get().muted;
    get().setMuted(next);
  },

  setCaptionsEnabled: (captionsEnabled) => set({ captionsEnabled }),
  setBgmEnabled: (bgmEnabled) => {
    audioEngine.setBgmEnabled(bgmEnabled);
    set({ bgmEnabled });
  },
  setReducedMotion: (reducedMotion) => set({ reducedMotion }),
  setVolume: (volume) => {
    const clamped = Math.max(0, Math.min(1, volume));
    audioEngine.setVolume(clamped);
    set({ volume: clamped });
  },

  setJournalOpen: (journalOpen) => set({ journalOpen }),
  setFloorDirectoryOpen: (floorDirectoryOpen) => set({ floorDirectoryOpen }),
  setDebugDrawerOpen: (debugDrawerOpen) => set({ debugDrawerOpen }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setInspectedArtifactId: (inspectedArtifactId) => set({ inspectedArtifactId }),

  setCareerSetupOpen: (careerSetupOpen) => set({ careerSetupOpen, careerError: null }),
  setPreNervousness: (preNervousness) => set({ preNervousness }),

  startGrounding: (sec = 15) => {
    stopGroundingTimer();
    set({ groundingSecondsLeft: sec });
    groundingInterval = window.setInterval(() => {
      const left = get().groundingSecondsLeft;
      if (left <= 1) {
        stopGroundingTimer();
        set({ groundingSecondsLeft: 0 });
      } else {
        set({ groundingSecondsLeft: left - 1 });
      }
    }, 1000);
  },

  skipGrounding: () => {
    stopGroundingTimer();
    set({ groundingSecondsLeft: 0 });
  },

  triggerCutIn: (banner) => {
    if (get().reducedMotion) return;
    if (cutInTimer !== null) {
      window.clearTimeout(cutInTimer);
      cutInTimer = null;
    }
    const id = makeId('cutin');
    set({ cutInBanner: { ...banner, id } });
    cutInTimer = window.setTimeout(() => {
      if (get().cutInBanner?.id === id) {
        set({ cutInBanner: null });
      }
    }, 2200);
  },

  extractJobProfile: async (input) => {
    set({ careerLoading: true, careerError: null });
    try {
      const res = await fetch('/api/career/profiles', {
        method: 'POST',
        headers: buildHeaders(get().sessionToken),
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `Failed to extract profile (${res.status})`);
      }
      const data = (await res.json()) as {
        profile?: JobProfile;
        source?: 'gemini' | 'fallback';
        sessionToken?: string;
        token?: string;
      };
      const profile = data.profile ?? (data as unknown as JobProfile);
      const token = data.sessionToken ?? data.token ?? get().sessionToken;
      if (token) {
        localStorage.setItem(STORAGE_TOKEN, token);
      }
      set({
        careerProfile: profile,
        careerProfileSource: data.source ?? 'gemini',
        sessionToken: token,
        careerLoading: false,
      });
      return profile;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to extract role requirements.';
      set({ careerLoading: false, careerError: msg });
      return null;
    }
  },

  confirmJobProfile: async (edits) => {
    const { careerProfile, sessionToken } = get();
    if (!careerProfile) return null;
    set({ careerLoading: true, careerError: null });
    try {
      const res = await fetch(`/api/career/profiles/${encodeURIComponent(careerProfile.id)}`, {
        method: 'PATCH',
        headers: buildHeaders(sessionToken),
        body: JSON.stringify({
          ...edits,
          expectedVersion: careerProfile.version ?? 1,
        }),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `Failed to confirm profile (${res.status})`);
      }
      const data = (await res.json()) as { profile?: JobProfile };
      const updated = data.profile ?? (data as unknown as JobProfile);
      set({ careerProfile: updated, careerLoading: false });
      return updated;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to confirm job profile.';
      set({ careerLoading: false, careerError: msg });
      return null;
    }
  },

  generateCareerPlan: async (difficulty = 'relaxed') => {
    const { careerProfile, sessionToken } = get();
    if (!careerProfile) return null;
    set({ careerLoading: true, careerError: null });
    try {
      const res = await fetch(`/api/career/profiles/${encodeURIComponent(careerProfile.id)}/plan`, {
        method: 'POST',
        headers: buildHeaders(sessionToken),
        body: JSON.stringify({ difficulty }),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `Failed to generate career plan (${res.status})`);
      }
      const data = (await res.json()) as { plan?: CareerPlan };
      const plan = data.plan ?? (data as unknown as CareerPlan);
      set({ careerPlan: plan, careerLoading: false });
      return plan;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to build tailored campaign.';
      set({ careerLoading: false, careerError: msg });
      return null;
    }
  },

  startCareerRun: async (difficulty, withGrounding = false) => {
    const { careerProfile, careerPlan, preNervousness, sessionToken } = get();
    if (!careerProfile || !careerPlan) {
      set({ careerError: 'Confirm your profile and campaign plan before launching.' });
      return;
    }
    set({ careerLoading: true, careerError: null, error: null });
    get().disconnectLive();
    stopReviewPolling();
    try {
      const res = await fetch('/api/runs', {
        method: 'POST',
        headers: buildHeaders(sessionToken),
        body: JSON.stringify({
          mode: difficulty,
          campaignType: 'career',
          profileId: careerProfile.id,
          planId: careerPlan.id,
          ...(typeof preNervousness === 'number' ? { preNervousness } : {}),
        }),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `Failed to start Career Mode run (${res.status})`);
      }
      const data = (await res.json()) as {
        runState?: RunState;
        run?: RunState;
        sessionToken?: string;
        token?: string;
      };
      const runState = data.runState ?? data.run ?? (data as unknown as RunState);
      const token = data.sessionToken ?? data.token ?? sessionToken;
      localStorage.setItem(STORAGE_RUN_ID, runState.id);
      if (token) {
        localStorage.setItem(STORAGE_TOKEN, token);
      }
      eventSeq = (runState.revision ?? 0) + 1;
      set({
        runState: {
          ...runState,
          campaignType: 'career',
          careerProfile: runState.careerProfile ?? careerProfile,
          careerPlan: runState.careerPlan ?? careerPlan,
          preNervousness: runState.preNervousness ?? preNervousness ?? undefined,
        },
        sessionToken: token,
        screen: 'playing',
        careerSetupOpen: false,
        careerLoading: false,
        captions: [],
        reviewJob: null,
        postNervousness: null,
        deadlineElapsedMs: 0,
        speakingMs: 0,
      });
      if (withGrounding) {
        get().startGrounding(15);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to launch Career Mode.';
      set({ careerLoading: false, careerError: msg });
    }
  },

  deleteCareerProfile: async () => {
    const profileId = get().careerProfile?.id ?? get().runState?.careerProfile?.id;
    const token = get().sessionToken ?? localStorage.getItem(STORAGE_TOKEN);
    if (profileId) {
      try {
        await fetch(`/api/career/profiles/${encodeURIComponent(profileId)}`, {
          method: 'DELETE',
          headers: buildHeaders(token),
        });
      } catch {
        // Ignore network errors during privacy purge
      }
    }
    set({
      careerProfile: null,
      careerProfileSource: null,
      careerPlan: null,
      careerError: null,
      preNervousness: null,
      postNervousness: null,
    });
  },

  recordPostNervousness: async (score) => {
    set({ postNervousness: score });
    await get().dispatchEvent('RECORD_POST_NERVOUSNESS', { score });
  },

  initNewRun: async (mode) => {
    set({ loading: true, error: null });
    get().disconnectLive();
    stopReviewPolling();
    stopGroundingTimer();
    try {
      const res = await fetch('/api/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, campaignType: 'story' }),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `Failed to create run (${res.status})`);
      }
      const data = (await res.json()) as {
        runState?: RunState;
        run?: RunState;
        sessionToken?: string;
        token?: string;
      };
      const runState = data.runState ?? data.run ?? (data as unknown as RunState);
      const token = data.sessionToken ?? data.token ?? null;
      localStorage.setItem(STORAGE_RUN_ID, runState.id);
      if (token) {
        localStorage.setItem(STORAGE_TOKEN, token);
      }
      eventSeq = (runState.revision ?? 0) + 1;
      set({
        runState,
        sessionToken: token,
        screen: 'playing',
        loading: false,
        captions: [],
        reviewJob: null,
        postNervousness: null,
        groundingSecondsLeft: 0,
        deadlineElapsedMs: 0,
        speakingMs: 0,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start new run.';
      set({ loading: false, error: msg });
    }
  },

  resumeRun: async () => {
    const runId = localStorage.getItem(STORAGE_RUN_ID);
    const token = localStorage.getItem(STORAGE_TOKEN);
    if (!runId) {
      set({ error: 'No saved run found.' });
      return;
    }
    set({ loading: true, error: null });
    try {
      const res = await fetch(`/api/runs/${encodeURIComponent(runId)}`, {
        headers: buildHeaders(token),
      });
      if (!res.ok) {
        throw new Error(`Saved run could not be loaded (${res.status}). Start a new run.`);
      }
      const data = (await res.json()) as { runState?: RunState; run?: RunState };
      const runState = data.runState ?? data.run ?? (data as unknown as RunState);
      eventSeq = (runState.revision ?? 0) + 1;
      set({
        runState,
        sessionToken: token,
        screen: 'playing',
        loading: false,
        reviewJob: null,
        careerProfile: runState.careerProfile ?? get().careerProfile,
        careerPlan: runState.careerPlan ?? get().careerPlan,
        preNervousness: runState.preNervousness ?? get().preNervousness,
        postNervousness: runState.postNervousness ?? null,
      });
      if (runState.currentEncounter) {
        const enc = runState.encounters[runState.currentEncounter];
        if (enc && (enc.stage === 'intro' || enc.stage === 'active')) {
          get().connectLive(runState.currentEncounter);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to resume run.';
      set({ loading: false, error: msg });
    }
  },

  clearRunData: async () => {
    const runId = get().runState?.id ?? localStorage.getItem(STORAGE_RUN_ID);
    const token = get().sessionToken ?? localStorage.getItem(STORAGE_TOKEN);
    const isCareerRun =
      get().runState?.campaignType === 'career' || Boolean(get().careerProfile);
    get().disconnectLive();
    stopReviewPolling();
    stopGroundingTimer();
    await get().deleteCareerProfile();
    if (runId && !isCareerRun) {
      try {
        await fetch(`/api/runs/${encodeURIComponent(runId)}`, {
          method: 'DELETE',
          headers: buildHeaders(token),
        });
      } catch {
        // Ignore network failure on cleanup
      }
    }
    localStorage.removeItem(STORAGE_RUN_ID);
    localStorage.removeItem(STORAGE_TOKEN);
    set({
      runState: null,
      sessionToken: null,
      screen: 'title',
      captions: [],
      reviewJob: null,
      settingsOpen: false,
      journalOpen: false,
      floorDirectoryOpen: false,
      debugDrawerOpen: false,
      inspectedArtifactId: null,
      careerSetupOpen: false,
      groundingSecondsLeft: 0,
      cutInBanner: null,
    });
  },

  dispatchEvent: async (kind, payload = {}, encounterId) => {
    const { runState, sessionToken } = get();
    if (!runState) return null;

    const event = {
      id: makeId('evt'),
      runId: runState.id,
      encounterId: encounterId ?? runState.currentEncounter ?? undefined,
      seq: eventSeq++,
      kind: kind as GameEvent['kind'],
      at: Date.now(),
      payload,
    };

    try {
      const res = await fetch(`/api/runs/${encodeURIComponent(runState.id)}/events`, {
        method: 'POST',
        headers: buildHeaders(sessionToken),
        body: JSON.stringify(event),
      });
      if (!res.ok) {
        const txt = await res.text();
        let parsed: { reason?: string; error?: string; run?: RunState; runState?: RunState } | null = null;
        try {
          parsed = JSON.parse(txt) as {
            reason?: string;
            error?: string;
            run?: RunState;
            runState?: RunState;
          };
        } catch {
          parsed = null;
        }
        // Gracefully sync if the encounter was already resolved (e.g. double-click or race)
        const syncedRun = parsed?.run ?? parsed?.runState;
        if (res.status === 409 && parsed?.reason === 'already_resolved' && syncedRun?.id) {
          set({ runState: syncedRun, error: null });
          return syncedRun;
        }
        const readable =
          parsed?.reason?.replace(/_/g, ' ') ||
          parsed?.error?.replace(/_/g, ' ') ||
          `Action ${kind.toLowerCase().replace(/_/g, ' ')} could not be completed (${res.status}).`;
        throw new Error(readable);
      }
      const data = (await res.json()) as {
        run?: RunState;
        runState?: RunState;
        state?: RunState;
        accepted?: boolean;
        reason?: string;
      };
      const updated = data.run ?? data.runState ?? data.state ?? (data as unknown as RunState);
      if (updated && updated.id) {
        set({ runState: updated, error: null });
        if (kind === 'DISCOVER_ARTIFACT') {
          audioEngine.playUiSfx('discover');
        }
        return updated;
      }
      return runState;
    } catch (err) {
      const msg = err instanceof Error ? err.message : `Failed to dispatch ${kind}`;
      set({ error: msg });
      return null;
    }
  },

  enterEncounter: async (encounterId) => {
    audioEngine.unlockPlayback();
    audioEngine.playUiSfx('elevator');
    if (get().micConsent !== 'granted') {
      await get().requestMicPermission();
    }
    set({ floorDirectoryOpen: false, inspectedArtifactId: null, reviewJob: null, captions: [] });
    const updated = await get().dispatchEvent('ENTER_ENCOUNTER', { encounterId }, encounterId);
    if (!updated) return;

    await get().dispatchEvent('START_DIALOGUE', {}, encounterId);

    const boss = BOSSES[encounterId];
    const careerPack = getCareerEncounterPack(
      updated.careerPlan ?? get().careerPlan,
      encounterId
    );
    const openingLine = careerPack?.openingQuestion ?? boss.openingLine;

    set({
      deadlineElapsedMs: 0,
      speakingMs: 0,
      captions: [
        {
          id: makeId('cap'),
          speaker: boss.name,
          text: openingLine,
          isUser: false,
          at: Date.now(),
        },
      ],
    });

    stopEncounterClock();
    get().connectLive(encounterId);

    const startTs = Date.now();
    let autoEnding = false;
    encounterClockInterval = window.setInterval(() => {
      const st = get().runState;
      const encId = st?.currentEncounter;
      if (!st || !encId) {
        stopEncounterClock();
        return;
      }
      const enc = st.encounters[encId];
      if (!enc || enc.stage === 'passed' || enc.stage === 'retry') {
        stopEncounterClock();
        return;
      }

      const elapsed = Date.now() - startTs;
      const budget = enc.timeBudgetMs ?? BOSSES[encId].timeBudgetMs;
      set({ deadlineElapsedMs: Math.min(elapsed, budget) });

      // Check boss-specific early termination (Mr. Deadline completely loses patience)
      const deadlineOutOfPatience =
        encId === 'deadline' && (enc.npcs.deadline?.impatience ?? 0) >= 98;

      // Auto-end ALL 3 interviews cleanly when countdown reaches 00:00 (or impatience hits 98+)
      if (!autoEnding && (elapsed >= budget || deadlineOutOfPatience)) {
        autoEnding = true;
        stopEncounterClock();
        const activeBoss = BOSSES[encId];
        const tagline = deadlineOutOfPatience
          ? 'OUT OF PATIENCE!'
          : encId === 'deadline'
          ? 'FLOOR 20 — DOORS OPEN!'
          : encId === 'doubtfire'
          ? "TIME'S UP — VERDICT!"
          : "TIME'S UP — FINAL VOTE!";
        get().triggerCutIn({
          speakerId: enc.activeSpeakerId ?? encId,
          speakerName: activeBoss.name,
          tagline,
          tone: deadlineOutOfPatience ? 'danger' : 'warning',
        });
        void get().finishEncounter();
      }
    }, 250);
  },

  connectLive: (encounterId) => {
    const { runState, sessionToken, micConsent } = get();
    if (!runState) return;

    get().disconnectLive();

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const params = new URLSearchParams({ encounterId });
    if (sessionToken) params.set('token', sessionToken);
    const url = `${proto}//${window.location.host}/api/live/${encodeURIComponent(runState.id)}?${params.toString()}`;

    set({ liveStatus: 'connecting', error: null });

    try {
      const socket = new WebSocket(url);
      ws = socket;

      socket.onopen = async () => {
        if (ws !== socket) return;
        const readyMsg: ClientWsMessage = { type: 'client.ready', encounterId };
        socket.send(JSON.stringify(readyMsg));

        if (micConsent === 'granted') {
          let bargeInFrames = 0;
          const started = await audioEngine.startCapture(
            (base64) => {
              if (ws && ws.readyState === WebSocket.OPEN && !get().muted) {
                const msg: ClientWsMessage = {
                  type: 'audio.chunk',
                  encounterId,
                  data: base64,
                };
                ws.send(JSON.stringify(msg));
              }
            },
            (speaking, rms) => {
              isCurrentlySpeaking = speaking;
              if (speaking && rms > 0.06 && get().liveStatus === 'speaking') {
                bargeInFrames += 1;
                // Require ~250ms of sustained loud speech before locally flushing boss voice
                if (bargeInFrames >= 3) {
                  bargeInFrames = 0;
                  audioEngine.flushPlayback(currentGenerationId);
                }
              } else {
                bargeInFrames = 0;
              }
            }
          );

          if (started) {
            set({ liveStatus: get().muted ? 'muted' : 'listening' });
            stopSpeakingTimers();
            speakingInterval = window.setInterval(() => {
              const state = get();
              const curEnc = state.runState?.currentEncounter;
              if (!curEnc || state.muted) {
                if (state.speakingMs !== 0) set({ speakingMs: 0 });
                return;
              }
              if (isCurrentlySpeaking && state.liveStatus === 'listening') {
                const nextMs = state.speakingMs + 500;
                set({ speakingMs: nextMs });

                if (curEnc === 'deadline') {
                  if (nextMs >= 20_000 && !sent20sTick) {
                    sent20sTick = true;
                    void get().dispatchEvent('SPEAKING_DURATION_TICK', { speakingMs: 20_000 }, 'deadline');
                  }
                  if (nextMs >= 30_000 && !sent30sTick) {
                    sent30sTick = true;
                    void get().dispatchEvent('SPEAKING_DURATION_TICK', { speakingMs: 30_000 }, 'deadline');
                  }
                  // In Warm-up (relaxed) mode, give extra breathing room before interruption
                  const interruptThreshold = state.runState?.mode === 'relaxed' ? 52_000 : 38_000;
                  if (nextMs >= interruptThreshold && !sent38sInterrupt) {
                    sent38sInterrupt = true;
                    audioEngine.playUiSfx('interrupt');
                    get().sendInterruptNpc();
                  }
                }
              } else {
                if (state.speakingMs > 0) {
                  set({ speakingMs: 0 });
                  sent20sTick = false;
                  sent30sTick = false;
                  sent38sInterrupt = false;
                }
              }
            }, 500);
          } else {
            set({ liveStatus: 'text_fallback' });
          }
        } else {
          set({ liveStatus: 'text_fallback' });
        }
      };

      socket.onmessage = (evt) => {
        if (ws !== socket) return;
        let msg: ServerWsMessage;
        try {
          msg = JSON.parse(String(evt.data)) as ServerWsMessage;
        } catch {
          return;
        }

        switch (msg.type) {
          case 'server.status':
            if (msg.status) {
              set({ liveStatus: msg.status });
            }
            break;

          case 'audio.chunk':
            if (msg.data) {
              const genId = msg.generationId ?? currentGenerationId;
              currentGenerationId = genId;
              set({ liveStatus: 'speaking' });
              audioEngine.playPcm24Chunk(msg.data, genId);
            }
            break;

          case 'audio.flush':
            audioEngine.flushPlayback(currentGenerationId);
            break;

          case 'transcript.partial':
          case 'transcript.final': {
            if (!msg.text) break;
            const speaker = msg.isUser
              ? 'Alex Morgan'
              : msg.speakerName ?? BOSSES[encounterId].name;
            const entry: CaptionEntry = {
              id: makeId('cap'),
              speaker,
              text: msg.text,
              isUser: Boolean(msg.isUser),
              at: Date.now(),
            };
            set((prev) => {
              const list = [...prev.captions];
              const last = list.length > 0 ? list[list.length - 1] : null;
              const normalizedNew = entry.text.trim();
              if (
                last &&
                last.speaker === speaker &&
                (last.text.trim() === normalizedNew ||
                  (Date.now() - last.at < 3500 &&
                    (msg.type === 'transcript.partial' ||
                      normalizedNew.startsWith(last.text.trim().slice(0, 24)))))
              ) {
                list[list.length - 1] = entry;
              } else {
                list.push(entry);
              }
              return { captions: list.slice(-12) };
            });
            break;
          }

          case 'run.state':
            if (msg.runState) {
              eventSeq = Math.max(eventSeq, (msg.runState.revision ?? 0) + 1);
              const prevEnc = get().runState?.encounters[encounterId];
              const nextRun = msg.runState;
              const nextEnc = nextRun.encounters[encounterId];
              set({ runState: nextRun });

              // Fire Persona 5 eye-slash cut-in if active speaker mood shifted
              if (prevEnc && nextEnc) {
                const spId = nextEnc.activeSpeakerId;
                const oldMood = prevEnc.npcs[spId]?.mood;
                const nextNpc = nextEnc.npcs[spId];
                if (nextNpc && nextNpc.mood !== oldMood) {
                  const cut = moodToCutIn(nextNpc);
                  if (cut) {
                    get().triggerCutIn({
                      speakerId: nextNpc.id,
                      speakerName: nextNpc.name,
                      tagline: cut.tagline,
                      tone: cut.tone,
                    });
                  }
                }
              }
            }
            break;

          case 'decision.applied': {
            const curRun = get().runState;
            const enc = curRun?.encounters[encounterId];
            if (enc) {
              const npc = enc.npcs[enc.activeSpeakerId] ?? Object.values(enc.npcs)[0];
              if (npc) {
                const cut = moodToCutIn(npc);
                if (cut) {
                  get().triggerCutIn({
                    speakerId: npc.id,
                    speakerName: npc.name,
                    tagline: cut.tagline,
                    tone: cut.tone,
                  });
                }
              }
            }
            break;
          }

          case 'npc.state':
            if (msg.npcStates) {
              const prevRun = get().runState;
              const prevEnc = prevRun?.currentEncounter
                ? prevRun.encounters[prevRun.currentEncounter]
                : null;

              set((prev) => {
                if (!prev.runState || !prev.runState.currentEncounter) return prev;
                const encId = prev.runState.currentEncounter;
                const enc = prev.runState.encounters[encId];
                if (!enc) return prev;
                return {
                  runState: {
                    ...prev.runState,
                    encounters: {
                      ...prev.runState.encounters,
                      [encId]: {
                        ...enc,
                        npcs: { ...enc.npcs, ...msg.npcStates },
                      },
                    },
                  },
                };
              });

              if (prevEnc) {
                for (const nextNpc of Object.values(msg.npcStates)) {
                  const oldMood = prevEnc.npcs[nextNpc.id]?.mood;
                  if (nextNpc.mood !== oldMood) {
                    const cut = moodToCutIn(nextNpc);
                    if (cut) {
                      get().triggerCutIn({
                        speakerId: nextNpc.id,
                        speakerName: nextNpc.name,
                        tagline: cut.tagline,
                        tone: cut.tone,
                      });
                      break;
                    }
                  }
                }
              }
            }
            break;

          case 'interruption': {
            audioEngine.playUiSfx('interrupt');
            const spId = msg.speakerId ?? encounterId;
            const spName = msg.speakerName ?? BOSSES[encounterId].name;
            get().triggerCutIn({
              speakerId: spId,
              speakerName: spName,
              tagline: "TIME'S UP!",
              tone: 'danger',
            });
            if (msg.text) {
              set((prev) => ({
                captions: [
                  ...prev.captions.slice(-11),
                  {
                    id: makeId('cap'),
                    speaker: spName,
                    text: msg.text!,
                    isUser: false,
                    at: Date.now(),
                  },
                ],
              }));
            }
            break;
          }

          case 'encounter.result':
            if (msg.runState) {
              set({ runState: msg.runState });
              const enc = msg.runState.encounters[encounterId];
              if (enc?.stage === 'passed') {
                audioEngine.playUiSfx(encounterId === 'doubtfire' ? 'gavel' : 'pass');
              }
              void get().triggerManagedAgentReview();
            }
            break;

          case 'error':
            if (msg.message) {
              set({ error: msg.message });
            }
            break;

          default:
            break;
        }
      };

      socket.onerror = () => {
        if (ws !== socket) return;
        set({ liveStatus: 'text_fallback' });
      };

      socket.onclose = () => {
        if (ws !== socket) return;
        ws = null;
        audioEngine.stopCapture(false);
        stopSpeakingTimers();
        if (get().liveStatus !== 'ended') {
          set({ liveStatus: 'text_fallback' });
        }
      };
    } catch {
      set({ liveStatus: 'text_fallback' });
    }
  },

  disconnectLive: () => {
    stopSpeakingTimers();
    audioEngine.stopCapture(false);
    audioEngine.flushPlayback();
    if (ws) {
      try {
        if (ws.readyState === WebSocket.OPEN) {
          const stopMsg: ClientWsMessage = { type: 'stop' };
          ws.send(JSON.stringify(stopMsg));
        }
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        ws.close();
      } catch {
        // ignore
      }
      ws = null;
    }
    set({ liveStatus: 'idle', speakingMs: 0 });
  },

  sendTextTurn: async (rawText, selectedArtifactIds = []) => {
    audioEngine.unlockPlayback();
    const text = rawText.trim();
    const { runState } = get();
    if (!text || !runState || !runState.currentEncounter) return;
    const encounterId = runState.currentEncounter;

    currentGenerationId += 1;
    audioEngine.flushPlayback(currentGenerationId);

    set((prev) => ({
      liveStatus: 'thinking',
      captions: [
        ...prev.captions.slice(-11),
        {
          id: makeId('cap'),
          speaker: 'Alex Morgan',
          text,
          isUser: true,
          at: Date.now(),
        },
      ],
    }));

    if (ws && ws.readyState === WebSocket.OPEN) {
      const msg: ClientWsMessage = {
        type: 'text.turn',
        encounterId,
        text,
        durationMs: Math.max(4000, Math.min(35000, text.length * 65)),
        selectedArtifactIds,
      };
      ws.send(JSON.stringify(msg));
      return;
    }

    set({ error: 'Live channel offline — reconnecting...' });
    get().connectLive(encounterId);
  },

  sendInterruptNpc: () => {
    const encounterId = get().runState?.currentEncounter;
    if (!encounterId) return;
    currentGenerationId += 1;
    audioEngine.flushPlayback(currentGenerationId);
    if (ws && ws.readyState === WebSocket.OPEN) {
      const msg: ClientWsMessage = { type: 'interrupt.npc', encounterId };
      ws.send(JSON.stringify(msg));
    }
    void get().dispatchEvent('TRIGGER_INTERRUPTION', {}, encounterId);
  },

  finishEncounter: async () => {
    stopEncounterClock();
    const runState = get().runState;
    const encounterId = runState?.currentEncounter;
    if (!encounterId) return;
    const currentStage = runState.encounters[encounterId]?.stage;
    if (currentStage === 'passed' || currentStage === 'retry') {
      get().disconnectLive();
      return;
    }
    get().disconnectLive();
    const updated = await get().dispatchEvent('RESOLVE_ENCOUNTER', {}, encounterId);
    if (updated) {
      const enc = updated.encounters[encounterId];
      if (enc?.stage === 'passed') {
        audioEngine.playUiSfx(encounterId === 'doubtfire' ? 'gavel' : 'pass');
      } else if (encounterId === 'doubtfire') {
        audioEngine.playUiSfx('gavel');
      }
      void get().triggerManagedAgentReview();
    }
  },

  retryEncounter: async () => {
    const encounterId = get().runState?.currentEncounter;
    if (!encounterId) return;
    stopReviewPolling();
    stopEncounterClock();
    get().disconnectLive();
    set({ reviewJob: null, captions: [], deadlineElapsedMs: 0, speakingMs: 0, postNervousness: null });
    const updated = await get().dispatchEvent('RETRY_ENCOUNTER', {}, encounterId);
    if (updated) {
      await get().dispatchEvent('START_DIALOGUE', {}, encounterId);
      const boss = BOSSES[encounterId];
      const careerPack = getCareerEncounterPack(
        updated.careerPlan ?? get().careerPlan,
        encounterId
      );
      set({
        captions: [
          {
            id: makeId('cap'),
            speaker: boss.name,
            text: careerPack?.openingQuestion ?? boss.openingLine,
            isUser: false,
            at: Date.now(),
          },
        ],
      });
      get().connectLive(encounterId);
      const retryStartTs = Date.now();
      let retryAutoEnding = false;
      encounterClockInterval = window.setInterval(() => {
        const st = get().runState;
        const encId = st?.currentEncounter;
        if (!st || !encId) {
          stopEncounterClock();
          return;
        }
        const enc = st.encounters[encId];
        if (!enc || enc.stage === 'passed' || enc.stage === 'retry') {
          stopEncounterClock();
          return;
        }
        const elapsed = Date.now() - retryStartTs;
        const budget = enc.timeBudgetMs ?? BOSSES[encId].timeBudgetMs;
        set({ deadlineElapsedMs: Math.min(elapsed, budget) });

        const deadlineOutOfPatience =
          encId === 'deadline' && (enc.npcs.deadline?.impatience ?? 0) >= 98;
        if (!retryAutoEnding && (elapsed >= budget || deadlineOutOfPatience)) {
          retryAutoEnding = true;
          stopEncounterClock();
          const activeBoss = BOSSES[encId];
          get().triggerCutIn({
            speakerId: enc.activeSpeakerId ?? encId,
            speakerName: activeBoss.name,
            tagline: deadlineOutOfPatience
              ? 'OUT OF PATIENCE!'
              : encId === 'deadline'
              ? 'FLOOR 20 — DOORS OPEN!'
              : encId === 'doubtfire'
              ? "TIME'S UP — VERDICT!"
              : "TIME'S UP — FINAL VOTE!",
            tone: deadlineOutOfPatience ? 'danger' : 'warning',
          });
          void get().finishEncounter();
        }
      }, 250);
    }
  },

  returnToLobby: async () => {
    stopReviewPolling();
    stopEncounterClock();
    get().disconnectLive();
    set({ reviewJob: null, captions: [], deadlineElapsedMs: 0, speakingMs: 0 });
    await get().dispatchEvent('RETURN_TO_LOBBY', {});
  },

  triggerManagedAgentReview: async () => {
    const { runState, sessionToken } = get();
    const encounterId = runState?.currentEncounter;
    if (!runState || !encounterId) return;

    stopReviewPolling();
    set({ reviewLoading: true });

    try {
      const res = await fetch(`/api/runs/${encodeURIComponent(runState.id)}/review`, {
        method: 'POST',
        headers: buildHeaders(sessionToken),
        body: JSON.stringify({ encounterId }),
      });
      if (!res.ok) {
        set({ reviewLoading: false });
        return;
      }
      const data = (await res.json()) as { job?: ReviewJob };
      const job = data.job ?? (data as unknown as ReviewJob);
      set({ reviewJob: job, reviewLoading: job.status === 'pending' || job.status === 'running' });

      if (job.status === 'pending' || job.status === 'running') {
        const poll = async () => {
          const cur = get();
          if (!cur.runState) return;
          try {
            const pRes = await fetch(
              `/api/runs/${encodeURIComponent(cur.runState.id)}/review/${encodeURIComponent(job.id)}`,
              { headers: buildHeaders(cur.sessionToken) }
            );
            if (!pRes.ok) {
              set({ reviewLoading: false });
              return;
            }
            const pData = (await pRes.json()) as { job?: ReviewJob };
            const nextJob = pData.job ?? (pData as unknown as ReviewJob);
            set({
              reviewJob: nextJob,
              reviewLoading: nextJob.status === 'pending' || nextJob.status === 'running',
            });
            if (nextJob.status === 'pending' || nextJob.status === 'running') {
              reviewPollTimer = window.setTimeout(() => void poll(), 2000);
            }
          } catch {
            set({ reviewLoading: false });
          }
        };
        reviewPollTimer = window.setTimeout(() => void poll(), 1800);
      }
    } catch {
      set({ reviewLoading: false });
    }
  },
}));
