# FINAL ROUND

> **Three bosses. Your real role. Zero fluff. Turn pre-interview nerves into vocal confidence.**

**FINAL ROUND** is a browser-based 3D voice-first interview strategy game built from scratch for **Just Build Lah! with Gemini 4** (5 December 2026). Paste any real job description in 2 fast steps to transform a stylized Persona 5 × Neo-Noir 3D skyscraper into a private, low-stakes rehearsal tailored to the exact role you are interviewing for.

- **Live Deployment (Google Cloud Run):** https://final-round-978251696100.asia-southeast1.run.app
- **Public Repository:** https://github.com/MT7654/finalround
- **Judge & Automated Code-Review Guide:** [JUDGES.md](JUDGES.md) *(exact Gemini API map, fallback architecture, and verification results)*

---

## Business Case: Why FINAL ROUND Exists

### The Problem
Job seekers with an upcoming interview rarely fail because they lack capability—they struggle because **interview anxiety makes them freeze, ramble, or blank out when put on the spot**.
- **Static prep (bullet lists, flashcards, text chatbots)** doesn't train the hardest part of an interview: *thinking and speaking clearly out loud under time pressure*.
- **1-on-1 human mock coaching** is expensive (\$80–\$200/session), intimidating for nervous candidates, and hard to schedule the night before an interview.
- **Generic AI mock interviewers** feel like sterile webcam exams—raising anxiety instead of lowering it.

### Our Solution: Fun, Low-Stakes Stress Inoculation
**FINAL ROUND** reframes interview prep from a stressful test into a **stylish, replayable 3D game**:
1. **Tailored to Your Real Upcoming Interview (2 Fast Steps):** Paste any job posting (50–20,000 chars) on a single zero-scroll screen. Gemini extracts the role's responsibilities, competencies, and unknowns, then dynamically generates role-specific lobby intel files, boss questions, pitch cards, courtroom exhibits, and trade-off pillars.
2. **Voice-Only Spoken Practice:** Text input is intentionally removed during interviews so candidates practice actually **speaking out loud**—hearing their own phrasing, pacing, and stories before the real call.
3. **Built Specifically to Calm Pre-Interview Nerves:**
   - **Warm-Up Mode by Default:** Generous timers, live question previews, and zero-shame retries so players can ease in before trying *Standard* or *Nightmare* difficulty.
   - **Optional 15-Second Grounding Check-In:** A skippable breathing countdown before entering the lobby plus a private 0–10 nervousness check-in (before & after) to track real confidence gains—never factored into scores.
   - **Ambient Noir Lounge BGM:** Procedural acid-jazz lounge music plays in the Title Screen and 3D Lobby to keep the atmosphere playful and relaxing, fading cleanly out when an interview begins.
4. **Evidence-Backed, Constructive Coaching:** Every spoken turn is evaluated by Gemini's calibrated Decisions API and followed by an asynchronous Managed Agent Career Coach debrief that cites exact moments from your rehearsal and gives concrete next-practice drills.

### Target Audience & Commercial Potential
- **Primary Audience:** Active job seekers, career switchers, and fresh graduates with an upcoming interview who feel anxious and want an engaging, judgment-free place to rehearse out loud.
- **Go-To-Market & Monetization:**
  - **B2C Freemium:** Free Warm-Up rehearsals for 1 active role; Pro tier (\$9–\$15/month during a job search) for unlimited tailored job campaigns, multi-round history, and deeper Career Coach study plans.
  - **B2B2C Institutional Licensing:** University career centers, bootcamps, and workforce reskilling programs offering students a fun, high-engagement voice rehearsal simulator at scale.

---

## Gameplay Loop & Playable Encounters

1. **Step 1 — Paste Job Description:** Paste any real job posting (or click a built-in sample like *Senior Product & UX Designer* or *Regional Procurement Manager*) on a single zero-scroll screen.
2. **Step 2 — Launch Tailored Rehearsal:** Review your tailored 3-boss campaign (with optional inline role-profile editing), pick *Warm-Up*, *Standard*, or *Nightmare*, and enter the 3D lobby.
3. **Explore the 3D APEX Lobby:** Walk around in third person (`WASD`) to inspect role-tailored dossier files (`E`), review your Casebook (`J`), and board the **APEX Express Elevator** to face all 3 executive bosses:

| Floor | Boss | 3D Arena | Signature Mechanic & End Conditions |
| :---: | :--- | :--- | :--- |
| **F20** | **Mr. Deadline** *(The Interrupter)* | Moving Glass Elevator (`F1 → F20`) | Timed ascent with 3-slot **Role Pitch Selector**, live conciseness meter, watch-glance/impatience reactions, and authored interruption if you ramble. Auto-ends when the elevator reaches Floor 20 (`00:00`), if Impatience hits `98+`, or when you click **Conclude Pitch**. |
| **F42** | **Ms. Doubtfire** *(The Prosecutor)* | The Surreal Courtroom | High-precision cross-examination with a 3D **Evidence Projector**—project your tailored dossier exhibits (`Projected ✓`) to substantiate claims and recover from scope challenges. Auto-ends on gavel countdown (`00:00`) or **Request Verdict**. |
| **F55** | **Three-Headed Hydra** *(Finance · Product · Ops)* | Circular Executive War Room | Balance 3 independent executives (*Marcus*, *Vivian*, *Edward*) while tuning an interactive **`$100,000` budget allocation** (`$5k` steps) with live 3D holographic table pillars and dynamic speaker spotlighting. Auto-ends on countdown (`00:00`) or **Call Final Vote**. |

---

## Google Technology Stack

All four Gemini API surfaces are integrated via `@google/genai` (`^3.5.0`) and verified with automated unit, integration, and live virtual-voice PCM injection tests (see [docs/CAPABILITIES.md](docs/CAPABILITIES.md)):

1. **Gemini Live API (`gemini-3.8-live`, `v1beta`)** — Native bidirectional audio over an authenticated same-origin WebSocket proxy (`/api/live/:runId`). Streams 16kHz PCM microphone input, plays 24kHz PCM boss voices (including automatic in-character spoken opening greetings) with live RMS-driven 3D mouth animation, renders live captions (`inputTranscription` / `outputTranscription`), supports natural barge-in, and triggers authored interruptions (`sendClientContent`).
2. **Gemini Decisions API (`gemini-decision-1`, `v1beta`)** — Calibrated behavioural evaluation engine. After every completed spoken utterance, a single batched `ai.decisions.create` call evaluates `noul` (yes/no), `choice` (communicative approach), and `score` (0–4 rubrics for specificity, reasoning, clarity, adaptability) with confidence gating feeding our deterministic server reducer. Inspect live traces anytime via the **Decisions Trace Drawer (`T`)**.
3. **Gemini 4 Interactions API (`gemini-4-hydrogen`, `v1`)** — Powers structured Career Mode job-profile extraction & validated 3-boss campaign planning (`POST /api/career/profiles`, `/plan`) and generates schema-validated post-round debriefs citing exact candidate turns and projected exhibits.
4. **Gemini Managed Agents (`antigravity-preview-09-2026`, `v1beta`)** — Asynchronous post-round **Career Coach** agent running in Google's remote sandbox (`environment: "remote"`, `background: true`). Produces an independent practice plan without blocking gameplay or mutating scores.
5. **Google Cloud Run + Secret Manager + Cloud Logging** — Single-container production deployment in `asia-southeast1` with `GEMINI_API_KEY` injected via Secret Manager (never exposed to browser assets) and PII-redacted structured logging.
6. **Blender 5.2.3 LTS + Persona 5 × Noir Visuals & Web Audio** — 13 bespoke Blender 5.2 GLB assets: 6 sculpted stylized 3D characters (`char_alex.glb`, `char_deadline.glb`, `char_doubtfire.glb`, `char_hydra_marcus.glb`, `char_hydra_vivian.glb`, `char_hydra_edward.glb`) and 7 environment hero props (`apex_lobby_desk.glb`, `elevator_panel.glb`, `courtroom_bench.glb`, `hydra_war_table.glb`, `lobby_lounge_chair.glb`, `exec_chair.glb`, `witness_podium.glb`), paired with 6 Persona 5 × Noir 2D character portraits, jagged comic dialogue boxes, diagonal eye-slash cut-ins, Rank-Up result screens, and procedural Web Audio acid-jazz lounge BGM.

---

## Architecture & Repository Layout

```text
packages/shared/          Zod schemas, Career Mode types, deterministic reducer, scoring & Hydra solver
apps/server/              Express + ws server, Gemini Live bridge, Decisions evaluator, Career extractor/planner, Managed Agent runner
apps/web/                 React + Vite + Three.js / React Three Fiber 3D scenes, Blender GLB character rig, Web Audio PCM/BGM engine, Persona 5 × Noir HUD
apps/web/public/models/   13 Blender 5.2.3 LTS exported GLBs
apps/web/public/portraits/ 6 Persona 5 × Noir 2D character portraits
tests/                    Unit tests (Vitest), live Gemini smoke tests, Career & API E2E, and virtual 16kHz PCM voice E2E
docs/                     CAPABILITIES.md, ARCHITECTURE.md, TEST_REPORT.md, DEMO.md, ASSET_LICENSES.md, DEPLOYMENT.md
Dockerfile                Multi-stage production build for Google Cloud Run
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
npm run test:unit                                      # Deterministic reducer, scoring, confidence & Career Mode unit tests (14/14)
npm run smoke:gemini                                   # Live 4-surface Gemini API capability smoke test
npx vitest run tests/integration/api-e2e.test.ts       # Live server + WS + Decisions + security E2E
npx vitest run tests/integration/career-e2e.test.ts    # Live Career Mode differentiation, prompt-injection & privacy E2E
npx tsx tests/integration/virtual-voice-e2e.ts         # Live 16kHz PCM virtual voice injection + 24kHz audio + Decisions E2E
```

---

## Privacy, Ethics & Known Limitations

- **Private by Design:** Pasted job descriptions are used strictly to generate your ephemeral practice session, never logged in plaintext, never used to claim insider knowledge of real employers, and can be wiped instantly via **Settings → Clear Run Data** (`DELETE /api/career/profiles/:id`).
- **Ethical Boundaries:** FINAL ROUND is a fictional, low-stakes practice simulator—not an employer screening or hiring tool. NPC mood meters represent fictional game state; the app never scores or judges nervousness, voice pitch, stutter, accent, demographics, or employability.
- **Explicit Fallbacks:** If a Gemini provider times out or rate-limits, responses degrade gracefully and are explicitly tagged (`fallback` / `deterministic_fallback`) rather than masking failures.
- **Audio / BGM Note:** Google Lyria (`lyria-3.5` / `lyria-3-clip-preview`) returned free-tier quota `0` on the event key, so non-interview lounge BGM is synthesized in real time via the Web Audio API (toggleable in Settings).
- **Persistence:** Runs use bounded in-memory + local snapshot storage with 24-hour TTL and explicit deletion.

---

## Licence
Released under the [MIT License](LICENSE). All 3D models, 2D portraits, and Web Audio sound effects were created for this hackathon; see [docs/ASSET_LICENSES.md](docs/ASSET_LICENSES.md).
