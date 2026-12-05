# FINAL ROUND — Verification & Test Report

**Test Date:** 5 December 2026 (Singapore Time)  
**Environment:** Windows 11, Node.js v24.19.0, `@google/genai` `^3.5.0`, Blender 5.2.3 LTS

## 1. Unit Tests (`npm run test:unit`)
- **Command:** `vitest run tests/unit`
- **Result:** **PASS — 2 files, 9/9 tests passed (712 ms)**
- **Covered:**
  - Server-authoritative reducer event deduplication by ID
  - Locked floor rejection (`gatekeeper`, `knowitall`, `nobody`)
  - Server-side artifact ownership enforcement (undiscovered artifacts rejected)
  - Mr. Deadline complete pitch flow, rank calculation, duplicate resolution rejection, and clean retry preserving `bestRank`
  - Deterministic duration differentiation (concise <=22s vs rambling >38s with identical facts)
  - Ms. Doubtfire exhibit corroboration & credibility/skepticism update
  - Hydra `$100,000` exact allocation ($5k increments) & diminishing returns curve
  - Stat clamping `[0, 100]` and low-confidence (`<0.6`) non-penalty policy

## 2. Live Gemini API Capability Smoke Tests
- **Command:** `npm run smoke:gemini` + `v1beta` Live check
- **Result:** **PASS — 4/4 Google Gemini surfaces verified live**
  - `gemini-3.8-live` (`v1beta`): WS open `121 ms`, first 24kHz PCM audio byte `1,625 ms`, `117,600` bytes audio + `outputTranscription`
  - `gemini-decision-1` (`v1beta`): `164 ms` end-to-end (`noul` + `choice` + `score`)
  - `gemini-4-hydrogen` (`v1`): `4,526 ms` schema-validated JSON output
  - `antigravity-preview-09-2026` (`v1beta`): `21,455 ms` remote sandbox job to `status: "completed"`

## 3. Live Server Integration & Security E2E (`tests/integration/api-e2e.test.ts`)
- **Command:** `npx vitest run tests/integration/api-e2e.test.ts`
- **Result:** **PASS — 3/3 tests passed (13.23 s)**
- **Verified:**
  - `/healthz` returns `{ ok: true }`; `/api/capabilities` exposes zero API keys (`!includes('AIza')`)
  - Unauthorized `GET /api/runs/:id` returns `401`; locked floor `POST /api/runs/:id/events` returns `409`
  - Full Mr. Deadline WebSocket flow: `client.ready` -> `text.turn` -> real `gemini-decision-1` `decision.applied` -> `RESOLVE_ENCOUNTER` -> real `gemini-4-hydrogen` structured feedback -> `POST /api/runs/:id/review` Managed Agent job creation
  - Prompt injection defense: adversarial prompt injection inside candidate turn cannot unlock Floor 99 (`nobody` stays `locked`) or override server reducer

## 4. Browser E2E Visual & Interactive Verification (Localhost)
- **Target:** `http://localhost:8080`
- **Host-Verified Origin:** `http://localhost:8080` (zero blocked origins, zero console errors on load)
- **Result:** **PASS — 9/9 steps verified**
  1. Title screen rendered cleanly; Text Mode entered without mic block
  2. 3D APEX Lobby WebGL canvas rendered (desk, pillars, artifacts, elevator portal)
  3. WASD movement + `[E]` interacted with *Project Atlas Team Charter*; Journal updated (`1/6`)
  4. Floor Directory verified Floors 20/42/55 playable and 1/35/99 locked
  5. Floor 20 Mr. Deadline Glass Elevator rendered with Mr. Deadline, floor counter, and meters
  6. Pitch facts locked + turn submitted -> Interest `40 -> 64`, Impatience `25 -> 14`; Decisions Trace Drawer verified real telemetry
  7. Result Screen rendered Rank B (`72/100`), rubric breakdown, Gemini 4 feedback, and completed Managed Agent Career Coach review
  8. Returned to Lobby -> entered Floor 42 Ms. Doubtfire Surreal Courtroom with Exhibit Projector preloaded
- **Defects Found & Fixed Prior to Cloud Run Deployment:**
  - Added in-flight `loading` + resolved-stage guard to `finishEncounter` to prevent double-click `409 Conflict` toasts.
  - Tightened `.challenge-dock` max-height (`calc(100vh - 300px)`) to prevent overlap with bottom subtitles on shorter viewports.

## 5. Deployed Cloud Run Verification
*(Updated after live Cloud Run deployment completes — see `docs/DEPLOYMENT.md`.)*


---

## Revision 5 — Career Mode (`CM-T01`–`CM-T14`), Blender 5.2 Character Overhaul & Persona 5 HUD Verification

- **Deployed Cloud Run Revision:** `final-round-00005-knh` (`https://final-round-978251696100.asia-southeast1.run.app`)
- **Timestamp:** 2026-12-05 ~13:11 SGT

| Suite | Scope | Result | Measured Highlights |
| :--- | :--- | :---: | :--- |
| `npm run test:unit` | Scoring, Reducer, Career Zod/Sanitizer/Feasibility (`14` tests) | **14/14 PASS** | 100% deterministic pass in 2.69s |
| `tests/integration/api-e2e.test.ts` | Baseline Quick Play (`CM-T01`), `/readyz`, session security, WS + Decisions + Interactions debrief | **3/3 PASS** | 20.5s against Cloud Run Revision 5 |
| `tests/integration/career-e2e.test.ts` | `CM-T02`, `CM-T03` (UX Designer vs. Procurement Manager differentiation), `CM-T04`, `CM-T06`, `CM-T07`, `CM-T08`, `CM-T10` (prompt injection), `CM-T12` (session isolation & deletion), `CM-T14` (no APEX leakage) | **2/2 PASS** | Distinct opening questions & Hydra pillars verified; cross-session PATCH/DELETE rejected; injection blocked |
| `tests/integration/virtual-voice-e2e.ts` | Live 16kHz PCM voice injection over `wss://` -> `gemini-3.8-live` + `gemini-decision-1` | **PASS (0 errors)** | `336,002 bytes` 24kHz PCM (`46ms` first chunk), `gemini-decision-1` (`538ms`, `source: "decisions"`), clean deduplicated transcripts, `liveStatusHistory: ["connecting", "listening", "speaking"]` |
| Live Browser Visual Playthrough | Title, 3-step Career Setup, 3D Lobby (Blender `char_alex.glb`), Journal, Floor 20 (`char_deadline.glb`), Persona 5 HUD & portraits, Result Screen + Nervousness check-in | **PASS** | All 13 Blender GLBs & 6 portrait PNGs returned `200 OK`; 0 uncaught errors |
