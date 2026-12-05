import { create } from 'zustand';
import {
  BOSSES,
  type ClientWsMessage,
  type DifficultyMode,
  type EncounterId,
  type GameEvent,
  type LiveConnectionStatus,
  type ReviewJob,
  type RunState,
  type ServerWsMessage,
} from '@final-round/shared';
import { audioEngine } from '../audio/audioEngine';

const STORAGE_RUN_ID = 'final_round_run_id';
const STORAGE_TOKEN = 'final_round_session_token';

export interface CaptionEntry {
  id: string;
  speaker: string;
  text: string;
  isUser: boolean;
  isPartial?: boolean;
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

  // Actions
  fetchCapabilities: () => Promise<void>;
  hasSavedRun: () => boolean;
  setError: (err: string | null) => void;
  setMicConsent: (consent: MicConsentState) => void;
  setMuted: (muted: boolean) => void;
  toggleMuted: () => void;
  setCaptionsEnabled: (enabled: boolean) => void;
  setReducedMotion: (reduced: boolean) => void;
  setVolume: (v: number) => void;

  setJournalOpen: (open: boolean) => void;
  setFloorDirectoryOpen: (open: boolean) => void;
  setDebugDrawerOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setInspectedArtifactId: (id: string | null) => void;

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

  fetchCapabilities: async () => {
    try {
      const res = await fetch('/api/capabilities');
      if (!res.ok) return;
      const data = (await res.json()) as CapabilitiesInfo;
      set({ capabilities: data });
    } catch {
      // Server may not be up yet; stay resilient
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

  initNewRun: async (mode) => {
    set({ loading: true, error: null });
    get().disconnectLive();
    stopReviewPolling();
    try {
      const res = await fetch('/api/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode }),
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
    get().disconnectLive();
    stopReviewPolling();
    if (runId) {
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
    });
  },

  dispatchEvent: async (kind, payload = {}, encounterId) => {
    const { runState, sessionToken } = get();
    if (!runState) return null;

    const event: GameEvent = {
      id: makeId('evt'),
      runId: runState.id,
      encounterId: encounterId ?? runState.currentEncounter ?? undefined,
      seq: eventSeq++,
      kind,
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
        if (res.status === 409 && txt.includes('already_resolved')) {
          const syncRes = await fetch(`/api/runs/${encodeURIComponent(runState.id)}`, {
            headers: buildHeaders(sessionToken),
          });
          if (syncRes.ok) {
            const syncData = (await syncRes.json()) as { run?: RunState; runState?: RunState };
            const synced = syncData.run ?? syncData.runState;
            if (synced && synced.id) {
              set({ runState: synced, error: null });
              return synced;
            }
          }
          return runState;
        }
        throw new Error(txt || `Event ${kind} rejected (${res.status})`);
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
    audioEngine.playUiSfx('elevator');
    set({ floorDirectoryOpen: false, inspectedArtifactId: null, reviewJob: null, captions: [] });
    const updated = await get().dispatchEvent('ENTER_ENCOUNTER', { encounterId }, encounterId);
    if (!updated) return;

    await get().dispatchEvent('START_DIALOGUE', {}, encounterId);

    const boss = BOSSES[encounterId];
    set({
      deadlineElapsedMs: 0,
      speakingMs: 0,
      captions: [
        {
          id: makeId('cap'),
          speaker: boss.name,
          text: boss.openingLine,
          isUser: false,
          at: Date.now(),
        },
      ],
    });

    // Start local elapsed timer for HUD countdown & elevator floor progress
    stopEncounterClock();
    const startTs = Date.now();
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
      set({ deadlineElapsedMs: Date.now() - startTs });
    }, 500);

    get().connectLive(encounterId);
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
            (speaking) => {
              isCurrentlySpeaking = speaking;
              // Local barge-in: if user starts speaking while NPC is speaking, flush playback immediately
              if (speaking && get().liveStatus === 'speaking') {
                currentGenerationId += 1;
                audioEngine.flushPlayback(currentGenerationId);
              }
            }
          );

          if (started) {
            set({ liveStatus: get().muted ? 'muted' : 'listening' });
            // Start continuous speech timer for Mr. Deadline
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
                  if (nextMs >= 38_000 && !sent38sInterrupt) {
                    sent38sInterrupt = true;
                    audioEngine.playUiSfx('interrupt');
                    get().sendInterruptNpc();
                  }
                }
              } else {
                // Reset once silence resumes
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
              set({ liveStatus: 'speaking' });
              audioEngine.playPcm24Chunk(msg.data, genId);
            }
            break;

          case 'audio.flush':
            currentGenerationId += 1;
            audioEngine.flushPlayback(currentGenerationId);
            break;

          case 'transcript.partial':
          case 'transcript.final': {
            if (!msg.text) break;
            const speaker = msg.isUser
              ? 'Alex Morgan'
              : msg.speakerName ?? BOSSES[encounterId].name;
            const isPartial = msg.type === 'transcript.partial';
            const entry: CaptionEntry = {
              id: makeId('cap'),
              speaker,
              text: msg.text,
              isUser: Boolean(msg.isUser),
              isPartial,
              at: Date.now(),
            };
            set((prev) => {
              const list = [...prev.captions];
              const last = list[list.length - 1];
              // Replace trailing partial entry from the same side (user or boss)
              if (last && last.isPartial && last.isUser === entry.isUser) {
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
              set({ runState: msg.runState });
            }
            break;

          case 'npc.state':
            if (msg.npcStates) {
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
            }
            break;

          case 'interruption':
            audioEngine.playUiSfx('interrupt');
            if (msg.text) {
              set((prev) => ({
                captions: [
                  ...prev.captions.slice(-11),
                  {
                    id: makeId('cap'),
                    speaker: msg.speakerName ?? BOSSES[encounterId].name,
                    text: msg.text!,
                    isUser: false,
                    at: Date.now(),
                  },
                ],
              }));
            }
            break;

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
    stopEncounterClock();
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
    const text = rawText.trim();
    const { runState } = get();
    if (!text || !runState || !runState.currentEncounter) return;
    const encounterId = runState.currentEncounter;

    // Barge-in flush if NPC is currently speaking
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

    // Prefer live WS channel so server runs Decisions + Live/Text reply in one flow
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

    // Fallback: reconnect WS and send once open, or surface error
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
    const st = get().runState;
    const encounterId = st?.currentEncounter;
    if (!st || !encounterId) return;
    const currentEnc = st.encounters[encounterId];
    if (!currentEnc || currentEnc.stage === 'passed' || currentEnc.stage === 'retry') return;
    if (get().loading) return;
    set({ loading: true });
    try {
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
    } finally {
      set({ loading: false });
    }
  },

  retryEncounter: async () => {
    const encounterId = get().runState?.currentEncounter;
    if (!encounterId) return;
    stopReviewPolling();
    get().disconnectLive();
    set({ reviewJob: null, captions: [], deadlineElapsedMs: 0, speakingMs: 0 });
    const updated = await get().dispatchEvent('RETRY_ENCOUNTER', {}, encounterId);
    if (updated) {
      await get().dispatchEvent('START_DIALOGUE', {}, encounterId);
      const boss = BOSSES[encounterId];
      set({
        captions: [
          {
            id: makeId('cap'),
            speaker: boss.name,
            text: boss.openingLine,
            isUser: false,
            at: Date.now(),
          },
        ],
      });
      get().connectLive(encounterId);
    }
  },

  returnToLobby: async () => {
    stopReviewPolling();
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
