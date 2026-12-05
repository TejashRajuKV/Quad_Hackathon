# First Contact Check

First Contact Check is a web app for investigating suspicious messages, calls, job offers, and links before sharing personal information or sending money. Gather what a sender gave you, compare their claims across evidence, and get specific questions and next steps for independent verification.

Recruitment fraud is the main demonstration. The guided case follows an unexpected job offer through conflicting salaries and an upfront fee, then shows how to verify the vacancy and compensation through official channels.

[Open the production app](https://first-contact-check.vercel.app)

## Features

| Area | What you can do |
| --- | --- |
| Evidence workspace | Choose from phone call, SMS, WhatsApp, email, website, advertisement, or video call. Paste a message, transcript, or URL, or drag in screenshots, PDFs, text files, and audio. Preview, remove, and review evidence before uploading. |
| Privacy controls | Mask labeled sensitive values in pasted text and TXT files, and apply opaque masks to screenshots in the browser. The workspace requires a fresh privacy review after evidence changes. |
| Multimodal analysis | Extract claims, names, payment demands, sensitive-data requests, and requested actions from evidence. See real processing progress and retry a failed submission with your evidence still in the workspace. |
| Explainable results | Review the risk breakdown, highlighted excerpts, and evidence reliability notes. Compare conflicting details side by side and trace findings to source items in the interactive evidence graph. The report shows missing evidence and what could change the assessment. |
| Sender and recruitment checks | Compare sender email domains, known organization domains, and available published contacts. Review vacancy, fees, and offer consistency along a recruitment timeline. The Verification Passport tracks which claims are supported, contradicted, suspicious, or unverified. |
| Before You Tap | Inspect URLs for lookalike domains, suspected brand impersonation, and mismatches between the displayed link and its destination. Inspect extracted UPI identifiers and, with optional Python setup, QR payloads. |
| Guided follow-up | Ask a case-specific question, review the advisory Investigator, Defender, and Judge perspectives in AI Fraud Court, and use verification questions or an editable safe reply. |
| Protection and reporting | Get protection steps based on the case, open urgent guidance with a one-minute pause, and prepare drafts for a trusted person, family, or a cybercrime complaint. The Protection Centre links to India's official cybercrime reporting resources. Complaint submission is manual. |
| Export and accessibility | Copy or download a text summary, print to PDF, or share through the device when supported. The responsive interface includes an accessible view with larger text, stronger contrast, and reduced decorative motion. |

**Try a sample** opens one of five labeled fictional cases without a Gemini key. The library covers an unexpected job offer, an urgent KYC request, an unexpected delivery fee, a routine recruitment follow-up, and a message with too little context. With the app server running, standalone URL inspection and report draft generation also work without Gemini. Live investigation and assistant questions require a server-side Gemini key.

### Two-minute demo

1. Open **Unexpected job offer** under **Try a sample**.
2. In **Contradictions**, compare the recruiter message and offer letter, then follow both evidence references. Annual and monthly amounts are normalized when the pay period is stated. The comparison keeps the original excerpts visible.
3. Open **Identity verification** to see what is still unverified, then show the questions to ask official HR.
4. Open **Protection** for immediate steps or **Reports** to export an editable summary.

Keyboard users can move between result tabs with the arrow keys. **Accessible view** in the footer increases contrast and text size and reduces decorative motion.

## Quick start

Use Node.js 24 and npm to match the deployment configuration. From the repository root in PowerShell:

```powershell
npm --prefix backend ci
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
$env:SERVE_FRONTEND = 'true'
npm --prefix backend start
```

Open the [app](http://localhost:3000/) and choose **Try a sample** or **Start an investigation**. To enable live analysis, add a valid `GEMINI_API_KEY` to `backend/.env` and restart the server. [API health](http://localhost:3000/api/health) checks that the server is running.

| Configuration | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Server-side credential for live analysis and assistant calls. |
| `GEMINI_MODEL` | Override the default model with one your key can access that supports structured output and the evidence formats you use. |
| `GEMINI_SEARCH` | Set to `true` to enable optional Google Search grounding for an eligible organization name. |
| `PYTHON_EXECUTABLE` | Point to a Python 3.10+ interpreter with the dependencies in [requirements.txt](python-engine/requirements.txt) installed to enable QR decoding. |
| `PHISHTANK_INDEX`, `EMSCAD_MODEL`, `SMS_SPAM_MODEL` | Supply local artifacts for PhishTank URL reputation and advisory job-ad or SMS text signals. See the [backend setup guide](backend/README.md#dataset-backed-investigation-features). |

The workspace accepts UTF-8 TXT, PNG, JPEG, WebP, PDF, WAV, MP3, and M4A. The standalone server accepts up to five files, with a 10 MiB per-file limit and a 14 MiB combined limit. The Vercel build limits combined uploads to 4 MiB.

## Architecture

The frontend uses plain HTML, CSS, and JavaScript modules. It sends multipart evidence to the Node.js and Express API. Multer handles uploads, Zod validates inputs and model output, and `tldts` parses registered domains. The backend uses Gemini to read submitted evidence and applies scoring and verification rules to build the investigation report. During live analysis, the API streams progress as newline-delimited JSON. Python is optional for QR decoding and preparing local text-signal artifacts.

### Project structure

```text
.
├── frontend/
│   ├── index.html           # Landing page, workspace, results, and protection views
│   ├── js/                  # Navigation, API client, redaction, results, and graph
│   ├── assets/              # Landing page and guided case illustrations
│   ├── fixtures/            # Five fictional investigations
│   └── tests/               # Chrome integration suite
├── backend/
│   ├── server.js            # Express routes, uploads, and optional frontend serving
│   ├── investigation.js    # Analysis orchestration and risk scoring
│   ├── gemini.js            # Gemini transport and response validation
│   ├── evidence.js         # Evidence preparation and file validation
│   ├── case-insights.js     # Recruitment, evidence, and verification insights
│   ├── url.js, qr.js        # Passive link, QR, and UPI checks
│   ├── dataset-signals.js   # Optional reputation and text signals
│   ├── reports.js          # Editable replies, reports, and alerts
│   └── test/               # Backend integration and live provider smoke tests
├── python-engine/           # QR decoder and text-signal training script
├── api/                     # Vercel entry point for the Express API
├── scripts/                 # Vercel frontend build script
├── docs/                    # Deployment guide and detailed feature status
├── render.yaml              # Render Blueprint
└── vercel.json              # Vercel build and function configuration
```

### API at a glance

| Method and route | Purpose |
| --- | --- |
| `GET /api/health` | Check that Express is serving. |
| `POST /api/analyze` | Submit multipart evidence and receive a structured investigation with optional streamed progress. |
| `POST /api/check-url` | Inspect a URL and optionally compare it with its displayed URL. |
| `POST /api/assistant` | Ask a follow-up question using bounded case excerpts. |
| `POST /api/report` | Generate an editable summary, complaint, family alert, safe reply, or trusted-review draft. |

See the [backend API reference](backend/README.md#api-for-frontend-integration) for request formats, limits, and response fields.

## Evidence handling and assessment limits

Submit evidence you have permission to share. Pasted text, TXT files, and screenshots can be redacted locally. Prepare redacted PDFs and recordings before adding them. The server processes uploads in memory and sends submitted evidence to Gemini for analysis. Optional search grounding sends a candidate organization name in a separate request. The app has no saved case history.

URL inspection does not visit submitted destinations or resolve redirects. Domain and published contact matches can guide verification while sender affiliation remains unverified. Risk scores are heuristics, and transcribed excerpts should be checked against the original evidence.

## Testing

Run the backend and browser suites from the repository root after installing backend dependencies:

```powershell
npm --prefix backend test
node frontend/tests/browser.mjs
```

The browser suite launches Chrome against the actual frontend and Express routes with Gemini's network transport replaced. Set `CHROME_PATH` if Chrome or Chromium is installed in a nondefault location. These suites run without a Gemini key.

With a credentialed app running, use `node backend/test/live-smoke.mjs` to send generated fictional evidence through the live provider path. Pass the deployed app URL as an argument to check a hosted instance.

## Deployment

Use the repository root for either hosting configuration and set `GEMINI_API_KEY` in the host environment.

- **Vercel** builds static frontend assets into `dist` and serves the Express API through a same-origin Node function. See [vercel.json](vercel.json).
- **Render** runs a single Node service for both the frontend and API. See [render.yaml](render.yaml).

For hosting settings and release checks, see the [deployment guide](docs/DEPLOYMENT.md). For the full implementation checklist and current limitations, see [feature status](docs/FEATURE_STATUS.md). The [frontend guide](frontend/README.md) covers static preview and separate frontend hosting.
