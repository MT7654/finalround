# FINAL ROUND

> **Six interviews. One job. Every conversation is a boss battle.**

**FINAL ROUND** is a browser-based 3D psychological interview strategy game built from scratch for **Just Build Lah! with Gemini 4** (5 December 2026). Designed especially for job seekers who feel nervous before interviews and want a fun, low-stakes 3D world to practise in, FINAL ROUND supports both:

- **Career Mode (Real Job Description Personalization):** Paste any real job posting (50–20,000 chars), review & edit the Gemini-extracted requirements and source excerpts, and launch a personalized 3D interview campaign with tailored lobby intelligence artifacts, adapted interactive challenges, Warm-up mode defaults, skippable nervousness check-ins, and evidence-linked feedback.
- **Quick Play (APEX Story Campaign):** Explore the surreal skyscraper of **APEX Dynamics** in third person, uncover interviewer intelligence and portfolio exhibits, and face expressive 3D executive bosses using real-time bidirectional voice.

**Live Deployment (Google Cloud Run):** https://final-round-978251696100.asia-southeast1.run.app

---

## Playable Encounters (Hackathon Build)

| Floor | Boss | Arena | Mechanic | Status |
| :---: | :--- | :--- | :--- | :---: |
| **20** | **Mr. Deadline** *(The Interrupter)* | Moving Glass Elevator (Floors 1 → 20) | 90s timed ascent, 3-slot Elevator Pitch Panel, watch-glance/finger-tap escalation, authored interruption at 38s, concise vs. rambling consequence | **Playable** |
| **42** | **Ms. Doubtfire** *(The Prosecutor)* | The Surreal Courtroom | Cross-examination, 3D Evidence Projector screen, server-verified Portfolio Exhibits (*Atlas Metrics Sheet*, *Team Charter*), contradiction recovery & gavel climax | **Playable** |
| **55** | **Three-Headed Hydra** *(Finance · Product · Ops)* | Circular Executive War Room | Three independent executive states, interactive `$100,000` budget table (`$5k` steps) with live 3D holographic pillars & speaker focus | **Playable** |
| **1, 35, 99** | Ms. Redflag, Dr. Knowitall, Mr. Nobody | Full Campaign Floors | Clearly locked and labelled *"Unavailable in this hackathon build"* | **Locked** |

---

## Google Technology Stack

All four Gemini API surfaces are integrated via `@google/genai` (`^3.5.0`) and verified with live smoke & E2E tests (see [docs/CAPABILITIES.md](docs/CAPABILITIES.md)):

1. **Gemini Live API (`gemini-3.8-live`, `v1beta`)** — Native bidirectional audio over a same-origin authenticated WebSocket proxy (`/api/live/:runId`). Streams 16kHz PCM mic input, plays 24kHz PCM NPC audio with live RMS-driven 3D mouth animation, renders `inputTranscription` / `outputTranscription` captions, supports instant user barge-in (`audio.flush`), and executes game-triggered NPC interruptions (`sendClientContent`).
2. **Gemini Decisions API (`gemini-decision-1`, `v1beta`)** — Behavioural evaluation engine. After every completed candidate utterance, a single batched `ai.decisions.create` call evaluates `noul` (yes/no), `choice` (communicative approach), and `score` (0–4 rubrics for specificity, reasoning, clarity, adaptability) with calibrated confidence gating feeding our deterministic server reducer. Inspect live traces in-game via the **Decisions Trace Drawer (`T`)**.
3. **Gemini 4 Interactions API (`gemini-4-hydrogen`, `v1`)** — Powers Career Mode structured job-profile extraction & validated campaign planning (`POST /api/career/profiles`, `/plan`), produces schema-validated post-round debriefs citing exact candidate turns and exhibits, and powers accessible text-mode boss replies when microphone access is declined or unavailable.
4. **Gemini Managed Agents (`antigravity-preview-09-2026`, `v1beta`)** — Asynchronous post-round **Career Coach** agent running in Google's remote sandbox (`environment: "remote"`, `background: true`). Produces an independent practice plan without blocking gameplay or mutating scores.
5. **Google Cloud Run + Secret Manager + Cloud Logging** — Single-container deployment in `asia-southeast1` with `GEMINI_API_KEY` injected from Secret Manager (never exposed to browser assets) and structured redacted logging.
6. **Blender 5.2.3 LTS (via Blender MCP) + Persona 5 × Noir Visuals** — 13 bespoke Blender 5.2 GLB assets: 6 articulated Catmull-Clark subdivision-surface 3D characters (`char_alex.glb`, `char_deadline.glb`, `char_doubtfire.glb`, `char_hydra_marcus.glb`, `char_hydra_vivian.glb`, `char_hydra_edward.glb`) and 7 sculpted environment hero props (`apex_lobby_desk.glb`, `elevator_panel.glb`, `courtroom_bench.glb`, `hydra_war_table.glb`, `lobby_lounge_chair.glb`, `exec_chair.glb`, `witness_podium.glb`), paired with stylized Persona 5 × Noir 2D character portrait busts, jagged comic dialogue HUD, diagonal eye-slash cut-ins, and a Rank-Up result splash.

---

## Architecture & Repository Layout

```text
packages/shared/     Zod schemas, fictional dossier & artifacts, deterministic reducer, scoring & Hydra solver
apps/server/         Express + ws server, Gemini Live bridge, Decisions evaluator, Interactions coach, Managed Agent runner
apps/web/            React + Vite + Three.js / React Three Fiber 3D scenes, stylized humanoid rig, Web Audio PCM engine, HUD
apps/web/public/models/   Blender 5.2.3 LTS exported GLBs
tests/               Unit tests (Vitest), live Gemini smoke tests, and API + security integration E2E tests
docs/                CAPABILITIES.md, ARCHITECTURE.md, TEST_REPORT.md, DEMO.md, ASSET_LICENSES.md, DEPLOYMENT.md
Dockerfile           Multi-stage production build for Google Cloud Run
```

---

## Local Development

### Prerequisites
- Node.js 22+ (tested on v24.19.0)
- A Google AI Studio `GEMINI_API_KEY`

### Setup
```bash
cp .env.example .env
# Add your GEMINI_API_KEY to .env (never commit .env)

npm install
npm run build
npm run dev
```
- Frontend dev server: `http://localhost:5173` (proxies `/api` and `/api/live` to `:8080`)
- Production single-server mode: `node apps/server/dist/index.js` on `http://localhost:8080`

### Running Tests
```bash
npm run test:unit          # Deterministic reducer, scoring, confidence & Hydra budget tests
npm run smoke:gemini       # Live 4-surface Gemini API capability smoke test
npx vitest run tests/integration/api-e2e.test.ts  # Live server + WS + Decisions + security E2E
```

---

## Fallbacks, Ethics & Known Limitations
- **Explicit Fallbacks:** If `GEMINI_API_KEY` is missing or a provider times out/rate-limits, the server degrades cleanly and explicitly labels responses as `fallback` / `deterministic_fallback` / `text_fallback` — never pretending a live API succeeded.
- **Persistence Mode:** Firestore is not enabled in the event project; the server uses bounded in-memory + local disk snapshot persistence (`ephemeral_memory_disk`) with 24-hour TTL and explicit session deletion (`DELETE /api/runs/:id`).
- **Ethical Boundaries:** All characters and dossier facts are 100% fictional (*Alex Morgan*). NPC mood meters are fictional game state; the game never infers real human emotions, honesty, accents, demographics, or employability, and is not a hiring selection tool.
- **Unimplemented Campaign Floors:** Floors 1 (*Ms. Redflag*), 35 (*Dr. Knowitall*), and 99 (*Mr. Nobody*) are locked and marked unavailable in this hackathon build.

---

## Licence
Released under the [MIT License](LICENSE). All 3D models and Web Audio sound effects were created from scratch for this event; see [docs/ASSET_LICENSES.md](docs/ASSET_LICENSES.md).
