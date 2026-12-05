# FINAL ROUND — Google Cloud Run Deployment

## Live Deployment
- **Live URL:** https://final-round-978251696100.asia-southeast1.run.app
- **Project:** `gdp-event-qfjrnj`
- **Region:** `asia-southeast1` (Singapore)
- **Service Name:** `final-round`
- **Revision:** `final-round-00001-6dr`
- **Health Endpoint:** https://final-round-978251696100.asia-southeast1.run.app/healthz
- **Capabilities Endpoint (redacted):** https://final-round-978251696100.asia-southeast1.run.app/api/capabilities

## Security & Runtime Configuration
- **Secret Injection:** `GEMINI_API_KEY` is stored in Google Cloud Secret Manager (`final-round-gemini-key:latest`) and mounted at runtime via least-privilege `roles/secretmanager.secretAccessor`. Zero secrets are committed to Git or bundled into `apps/web/dist`.
- **WebSockets:** `--session-affinity` enabled with `--timeout 300` seconds for bidirectional Gemini Live audio sessions over same-origin `wss://`.
- **Resource Limits:** `--memory 1Gi`, `--cpu 1`, `--min-instances 0`, `--max-instances 3` (cost-bounded for hackathon demo).
- **Models Configured:**
  - `GEMINI_LIVE_MODEL=gemini-3.8-live`
  - `GEMINI_REASONING_MODEL=gemini-4-hydrogen`
  - `GEMINI_DECISION_MODEL=gemini-decision-1`
  - `GEMINI_MANAGED_AGENT_ID=antigravity-preview-09-2026`

## Redeploy Command
```bash
gcloud run deploy final-round \
  --source . \
  --project gdp-event-qfjrnj \
  --region asia-southeast1 \
  --allow-unauthenticated \
  --session-affinity \
  --timeout 300 \
  --min-instances 0 \
  --max-instances 3 \
  --memory 1Gi \
  --cpu 1 \
  --set-secrets "GEMINI_API_KEY=final-round-gemini-key:latest" \
  --set-env-vars "GEMINI_LIVE_MODEL=gemini-3.8-live,GEMINI_REASONING_MODEL=gemini-4-hydrogen,GEMINI_DECISION_MODEL=gemini-decision-1,GEMINI_MANAGED_AGENT_ID=antigravity-preview-09-2026,FEATURE_LIVE_API=true,FEATURE_DECISIONS_API=true,FEATURE_MANAGED_AGENTS=true,NODE_ENV=production"
```
