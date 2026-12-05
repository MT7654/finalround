# FINAL ROUND — Verified Capabilities & Model Access

**Verification Date:** 5 December 2026 (Singapore Time)  
**SDK:** `@google/genai` `^3.5.0` (Node.js v24.19.0)  
**GCP Project:** `gdp-event-qfjrnj`  
**Cloud Run Region:** `asia-southeast1`

## 1. Verified Gemini API Surfaces (Real Smoke Tests)

All four Google Gemini surfaces were verified with live API calls using the event key in `.env` (no mocked responses):

| Surface | Model / Agent ID | API Version | Status | Measured Latency | Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Gemini Live API** | `gemini-3.8-live` | `v1beta` | **PASS** | `121 ms` WS open · `1,625 ms` first audio byte | Returned `117,600` bytes of 24kHz PCM audio + `outputTranscription` (`"Time is ticking, what's next?"`) |
| **Gemini Decisions API** | `gemini-decision-1` | `v1beta` | **PASS** | `164 ms` end-to-end | Evaluated `noul` (`0.86`, conf `0.86`), `choice` (`direct_answer`, conf `0.96`), and `score` (`3.84/4`, conf `0.85`) in a single batch |
| **Gemini 4 Interactions API** | `gemini-4-hydrogen` | `v1` | **PASS** | `4,526 ms` | Returned schema-validated structured JSON via `response_format: { type: "text", mime_type: "application/json", schema }` |
| **Gemini Managed Agents** | `antigravity-preview-09-2026` | `v1beta` | **PASS** | `21,455 ms` (async background job) | Provisioned remote sandbox (`environment: "remote"`, `background: true`), polled to `status: "completed"` |

## 2. Verified Google Cloud Services

Enabled services verified via `gcloud services list --enabled --project=gdp-event-qfjrnj`:
- `run.googleapis.com` (Cloud Run — mandatory live deployment)
- `artifactregistry.googleapis.com` (Container images)
- `cloudbuild.googleapis.com` (Source builds)
- `secretmanager.googleapis.com` (Secure `GEMINI_API_KEY` & `SESSION_SECRET` injection)
- `logging.googleapis.com` (Structured redacted server logs)

Services **not enabled** in the event project (not enabled without explicit approval):
- Firestore (`firestore.googleapis.com` not enabled) — server uses bounded in-memory + local disk snapshot persistence (`ephemeral_memory_disk` mode) with 24-hour TTL and explicit deletion support (`DELETE /api/runs/:id`).

## 3. Verified 3D Tooling
- **Blender 5.2.3 LTS** connected via Blender MCP (`execute_blender_code`).
- Exported 4 bespoke modular GLB hero assets (`apex_lobby_desk.glb`, `elevator_panel.glb`, `courtroom_bench.glb`, `hydra_war_table.glb`) totalling **91.5 KB** (< 0.1 MB).
