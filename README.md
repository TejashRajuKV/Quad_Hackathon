# First Contact Check

First Contact Check helps people investigate suspicious first contact before sharing personal information or sending money. It combines multimodal evidence review, passive link inspection, recruitment checks, and a source-linked report of what to verify next. Recruiting fraud is the primary demonstration.

## Run locally

Requires Node.js 24 and npm. From the repository root in PowerShell:

```powershell
npm --prefix backend ci
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
$env:SERVE_FRONTEND = 'true'
npm --prefix backend start
```

Put a valid `GEMINI_API_KEY` in `backend/.env` before starting the server. Local startup prefers that key. A production deployment uses its host environment. Open [the app](http://localhost:3000/) or check [server health](http://localhost:3000/api/health). The fictional cases, URL inspection, and protection pages work without the key. Submitting evidence always uses the live API. The required provider credentials belong on the server.

Choose **Try a sample** to see the workflow without submitting evidence. The UI labels prepared demonstrations as fictional. The investigation workspace sends multipart evidence to the same-origin API. It can accept text, URLs, screenshots, PDF files, and supported audio uploads. The backend returns risk indicators, evidence citations, contradictions, verification questions, and editable protective drafts.

## Verify

```powershell
npm --prefix backend test
node frontend/tests/browser.mjs
```

The browser suite runs Chrome against the real Express routes and the actual frontend. A test-only transport substitutes Gemini responses at the provider boundary. Set `CHROME_PATH` if Chrome is installed in a nondefault location. For a credentialed check of a running app, run `node backend/test/live-smoke.mjs`. That check sends generated fictitious evidence through the actual API.

## Deploy

The repository includes a [Render Blueprint](render.yaml) for a same-origin Node web service. Keep the repository root as the build context. Set `GEMINI_API_KEY` in the Render dashboard, then verify the deployed client, API health, and credentialed smoke test. Separate API and frontend hosting is supported through the frontend API-base setting and an exact CORS origin allowlist. [Render Blueprint reference](https://render.com/docs/blueprint-spec)

[Deployment and public repository handoff](docs/DEPLOYMENT.md) · [Feature status against the project specification](docs/FEATURE_STATUS.md) · [Backend API and options](backend/README.md)

## Evidence handling

Only submit evidence you have permission to share. Text and screenshots can be redacted in the browser before uploading. The backend validates file types and sizes, keeps evidence in memory for the request, and sends it to Gemini for analysis. Optional search grounding uses a candidate organization name. URL inspection is passive. The app shows uncertainty and never treats a domain, contact, or model finding as proof of a sender’s identity.
