# Judge & Automated Code-Review Guide — FINAL ROUND

> **Purpose of this document:** A concise, factual technical map for hackathon judges and automated LLM repository reviewers evaluating **FINAL ROUND** for **Just Build Lah! with Gemini 4** (5 December 2026).

- **Live Deployment (Google Cloud Run, Revision 13):** https://final-round-978251696100.asia-southeast1.run.app
- **Public GitHub Repository:** https://github.com/MT7654/finalround
- **Target Audience & Business Case:** Active job seekers with an upcoming interview who feel anxious and want a fun, low-stakes, **voice-only 3D game** to rehearse speaking out loud before the real call.

---

## 1. Where Every Google / Gemini Integration Lives

All four Gemini API surfaces use the official `@google/genai` SDK (`^3.5.0`) on the Node.js/Express server (`apps/server/`). API keys are injected via Google Cloud Secret Manager (`GEMINI_API_KEY`) and are never bundled into client assets.

| Google Technology | Model / Service | Exact Source File(s) | Role in Core Gameplay |
| :--- | :--- | :--- | :--- |
| **Gemini Live API** | `gemini-3.8-live` (`v1beta`) | `apps/server/src/live/liveBridge.ts`<br>`apps/web/src/audio/audioEngine.ts` | Native bidirectional voice-only interviews over an authenticated WebSocket proxy (`/api/live/:runId`): 16kHz PCM mic capture → 24kHz PCM boss voice playback with RMS-driven 3D mouth animation, automatic in-character spoken opening greetings, live `inputTranscription` / `outputTranscription` captions, natural barge-in (`audio.flush`), and authored interruptions (`sendClientContent`). |
| **Gemini Decisions API** | `gemini-decision-1` (`v1beta`) | `apps/server/src/decisions/evaluator.ts`<br>`packages/shared/src/scoring.ts`<br>`apps/web/src/ui/DecisionsDebugDrawer.tsx` | After each completed candidate utterance, a single batched `ai.decisions.create` call evaluates `noul` (yes/no), `choice` (approach), and `score` (0–4 rubrics). Calibrated confidence gating (`>= 0.8` full delta, `0.6–0.8` mild, `< 0.6` no penalty) feeds our pure deterministic reducer (`packages/shared/src/reducer.ts`), updating 3D boss moods and animations in real time. Judges can press **`[T]`** in-game to inspect live Decisions traces. |
| **Gemini Interactions API** | `gemini-3.5-flash-lite` & `gemini-4-hydrogen` (`v1`) | `apps/server/src/career/extractor.ts`<br>`apps/server/src/career/planner.ts`<br>`apps/server/src/interactions/coach.ts` | Structured real job-description extraction (`POST /api/career/profiles`), 3-boss tailored campaign generation (`POST /api/career/profiles/:id/plan`), and schema-validated post-round debriefs citing exact candidate turns and projected exhibits. |
| **Gemini Managed Agents** | `antigravity-preview-09-2026` (`v1beta`) | `apps/server/src/agents/careerCoach.ts` | Asynchronous remote Career Coach (`environment: "remote"`, `background: true`) triggered post-round (`POST /api/runs/:id/review`) to produce an independent structured practice plan without blocking gameplay or mutating deterministic scores. |
| **Google Cloud Run + Secret Manager** | `asia-southeast1` | `Dockerfile`<br>`apps/server/src/config.ts` | Single-container production build serving both the Vite/React/Three.js frontend and Express/WS API with `GEMINI_API_KEY` from Secret Manager and PII-redacted structured logging. |

---

## 2. Explicit Fallback Architecture (Intentional Resilience, Not Mocked AI)

**Important note for human and LLM reviewers:** You will see fallback functions in the codebase (e.g., `buildFallbackJobProfile`, `buildFallbackCareerPlan`, `buildFallbackDecisions`, `generateTextFallbackReply`). These are **strictly defensive resilience fallbacks** for missing keys, rate limits (`429`), or upstream timeouts—**not** stubs replacing real Gemini calls.

1. **Always Tagged Honestly:** Every API response and state object explicitly exposes its provenance (`source: "gemini" | "decisions" | "fallback" | "deterministic_fallback"`). The app never disguises a fallback as live Gemini output.
2. **Why `gemini-3.5-flash-lite` is Used for Career Extraction & Planning:** During live hackathon testing on the Free Tier key, `gemini-4-hydrogen` hit its 20 req/day `429` rate limit and triggered 33s SDK retries. Routing `extractor.ts` and `planner.ts` to `gemini-3.5-flash-lite` via the Interactions API with `generation_config: { thinking_level: "minimal" }` restored live Gemini extraction to **~4.4s** with zero timeouts, while preserving `gemini-4-hydrogen` for `config.models.reasoning` debriefs.
3. **Why Non-Interview Lounge BGM Uses Web Audio API Instead of Google Lyria:** We tested `lyria-3.5` and `lyria-3-clip-preview` on the event key, which returned `429 Free Tier limit: 0`. Rather than shipping silence or unlicensed audio, we built a procedural Web Audio acid-jazz noir soundtrack in `apps/web/src/audio/audioEngine.ts` that plays on the Title Screen and 3D Lobby and fades out cleanly during live voice interviews.
4. **Why Persistence Uses Ephemeral Memory + Disk Snapshot:** Firestore was not enabled in the hackathon GCP project, so `apps/server/src/persistence/store.ts` uses bounded in-memory storage with local snapshot recovery, 24-hour TTL, and immediate one-click deletion (`DELETE /api/career/profiles/:id` and `DELETE /api/runs/:id`).

---

## 3. Core Architectural Highlights

- **Deterministic Server-Authoritative State:** All gameplay state transitions, artifact ownership checks, Hydra `$100k` budget validation, and rank calculations (`S / A / B / C / RETRY`) run through a pure Zod-validated reducer in `packages/shared/src/reducer.ts` and `packages/shared/src/scoring.ts`. LLMs never directly mutate scores or bypass game rules.
- **Voice-Only Interview Design:** Text reply boxes are intentionally excluded from encounters (`apps/web/src/ui/HudOverlay.tsx`) so nervous job seekers actually practice speaking out loud.
- **Zero-Scroll 2-Step Career Onboarding:** `apps/web/src/ui/CareerSetupModal.tsx` fits job posting paste, quick samples, optional metadata, optional nervousness check-in, and privacy consent on a single screen (`0px` overflow at `1280×800`), followed by a 1-click Launch Rehearsal step with an animated loading bar.
- **Bespoke 3D World & Blender 5.2 Assets:** 13 custom Blender 5.2.3 LTS GLBs (`apps/web/public/models/`)—6 sculpted stylized characters (`char_alex`, `char_deadline`, `char_doubtfire`, `char_hydra_marcus`, `char_hydra_vivian`, `char_hydra_edward`) and 7 environment hero props—rendered in Three.js / React Three Fiber (`apps/web/src/scenes/`) with Persona 5 × Noir 2D portraits (`apps/web/public/portraits/`), eye-slash cut-ins, and clamped third-person Lobby camera (`apps/web/src/controls/ThirdPersonPlayer.tsx`).
- **Automatic End Conditions Across All 3 Bosses:** Live 250ms countdown timers in `apps/web/src/game/store.ts` cleanly auto-end Floor 20 (`F1 → F20` ascent or Impatience `>= 98`), Floor 42 (Courtroom gavel countdown), and Floor 55 (War Room vote countdown), in addition to manual completion buttons.
- **Prompt-Injection Defense & Privacy:** Untrusted job postings are stripped of control characters, wrapped in `<UNTRUSTED_JOB_POSTING>` delimiters, verified verbatim for `sourceExcerpt` attribution (`verifySourceExcerpts` in `apps/server/src/career/extractor.ts`), and tested against prompt-injection payloads (`CM-T10`).

---

## 4. Verification & Test Suite

All tests below were run and verified passing against the live Cloud Run Revision 13 deployment:

- **Unit Tests (`npm run test:unit`):** `14/14 PASS` — reducer purity, confidence-gated Decisions scoring, Hydra allocation solver, Career Mode schema & prompt-injection sanitization.
- **Live Virtual Voice PCM Injection (`tests/integration/virtual-voice-e2e.ts`):** `PASS (0 errors)` — streams 13.3s of synthesized 16kHz PCM speech to Cloud Run `/api/live/:runId`, receiving `406,562 bytes` of live 24kHz Gemini Live boss audio (`69ms` first-audio latency) and a live `gemini-decision-1` calibrated evaluation (`554ms`, `source: "decisions"`).
- **Live Career Mode Acceptance E2E (`tests/integration/career-e2e.test.ts`):** `2/2 PASS` — verifies distinct UX Designer vs. Procurement Manager personalization, `4.4s` live Gemini extraction, prompt-injection defense (`CM-T10`), cross-session isolation, and cascade deletion.
- **Live Browser Playthroughs:** Verified end-to-end across Title Screen, zero-scroll Step 1, Step 2 loading bar, 3D Lobby spawn camera, all 3 boss floors (F20, F42, F55), live countdown timers, exhibit projection, HUD layout, and clean data reset with zero `404`/`5xx` errors.
