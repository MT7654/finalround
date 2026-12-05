# FINAL ROUND — Technical Architecture

## System Overview
FINAL ROUND is a single-container TypeScript monorepo deployed on Google Cloud Run (`apps/server` serves both the static Vite/Three.js client and the Express + WebSocket game/AI backend over the same origin).

```mermaid
flowchart LR
    Browser["Browser (React + R3F/Three.js + Web Audio)"]
    WS["Same-Origin WSS /api/live/:runId"]
    REST["REST API /api/runs/*"]
    Reducer["Server-Authoritative Reducer (@final-round/shared)"]
    Live["Gemini Live API (gemini-3.8-live, v1beta)"]
    Decisions["Gemini Decisions API (gemini-decision-1, v1beta)"]
    Interactions["Gemini 4 Interactions API (gemini-4-hydrogen, v1)"]
    Agent["Gemini Managed Agent (antigravity-preview-09-2026, v1beta)"]

    Browser <-->|"16kHz PCM in / 24kHz PCM out + captions"| WS
    Browser <-->|"Signed session events & state"| REST
    WS <--> Live
    WS -->|"Completed utterance + dossier + exhibits"| Decisions
    Decisions -->|"Calibrated noul/choice/score + confidence"| Reducer
    REST --> Reducer
    Reducer -->|"NPC state deltas, animations & rank"| WS
    REST -->|"Post-round structured feedback"| Interactions
    REST -->|"Async Career Coach job (non-blocking)"| Agent
```

## Key Technical Component: Audio ↔ Decisions ↔ Deterministic Reducer ↔ 3D Animation Bridge
1. **Browser Audio Capture (`apps/web/src/audio/audioEngine.ts`)**: Captures microphone audio via `getUserMedia` (echo cancellation + noise suppression), resamples to 16kHz 16-bit mono PCM, and streams bounded base64 frames over WSS to `/api/live/:runId`.
2. **Gemini Live Proxy (`apps/server/src/live/liveBridge.ts`)**: Maintains an authenticated server-side WebSocket to `gemini-3.8-live` (`v1beta`), streaming back 24kHz PCM audio chunks, `inputTranscription`, `outputTranscription`, and `interrupted` barge-in flushes (`audio.flush`). Never exposes `GEMINI_API_KEY` to the browser.
3. **Real-Time RMS Lip Movement**: Browser playback decodes 24kHz PCM through a jitter-buffered `AudioContext`, calculates live output RMS amplitude, and feeds `npcMouthOpenRef.current` directly to the Three.js `StylizedHumanoid` jaw mesh at 60fps.
4. **Calibrated Behavioural Evaluation (`apps/server/src/decisions/evaluator.ts`)**: On each completed candidate utterance, a single batched `ai.decisions.create` call to `gemini-decision-1` evaluates 10 bounded questions (`noul` yes/no, `choice` communicative approach, and 0–4 `score` rubrics for specificity, reasoning, clarity, and adaptability) in ~160–250ms with zero output tokens.
5. **Server-Authoritative Reducer (`packages/shared/src/reducer.ts`)**: Applies confidence-gated deltas (`>=0.8` full delta, `0.6–0.8` soft delta, `<0.6` no penalty), enforces artifact ownership, deduplicates events by ID, clamps stats to `[0, 100]`, and computes hysteresis-guarded NPC mood/animation states (`glance_watch`, `tap_fingers`, `lean_forward`, `cross_arms`, `point_to_evidence`, `gavel`, `nod`).
6. **Gemini 4 & Managed Agents (`apps/server/src/interactions/coach.ts`, `apps/server/src/agents/managedCoach.ts`)**:
   - `gemini-4-hydrogen` via Interactions API produces schema-validated post-round feedback citing actual turns and exhibits.
   - `antigravity-preview-09-2026` runs asynchronously in a remote sandbox (`environment: "remote"`, `background: true`) after an encounter completes to generate an independent Career Coach practice plan without blocking gameplay or scoring.

## Security & Operational Guardrails
- HMAC-SHA256 signed session tokens (`X-Session-Token` / `?token=`) enforce strict run ownership.
- Per-session rate limits (120 req/min) and concurrent WebSocket limits (max 2).
- `GEMINI_API_KEY` injected via Cloud Run environment/Secret Manager; never bundled into client assets or logged.
- Prompt injection defense: candidate speech and model output cannot mutate game state directly; only the deterministic server reducer advances stages or awards ranks.
- Ethical boundary: NPC moods are purely fictional game state; no real emotion, accent, demographic, or lie detection is ever inferred or scored.
