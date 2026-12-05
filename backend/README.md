# First Contact Check backend

The Express API processes a single investigation in memory, asks Gemini for structured evidence extraction and evaluates the result with deterministic URL and scoring rules. Python is optional.

## Run

Requires Node.js 22 or later.

```powershell
cd backend
npm ci
Copy-Item .env.example .env
# Put a valid GEMINI_API_KEY in .env. Keep the file local.
npm start
```

Verify with `curl.exe http://localhost:3000/api/health`. Run `npm test` to exercise the API with a mocked Gemini provider and real HTTP requests.
On local startup, a nonempty `GEMINI_API_KEY` in `backend/.env` takes precedence over an old shell key. Production uses the host environment first. Other pre-set environment variables take precedence over the file.

| Setting | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Required for analysis and assistant calls. Health, URL inspection and report drafts are independent. |
| `GEMINI_MODEL` | Defaults to `gemini-3.6-flash`. Choose a model that the configured key can access and that accepts text, image, PDF and audio with structured output. |
| `GEMINI_TIMEOUT_MS` | 55,000 ms per analysis or assistant call by default, capped at 65,000 ms. Invalid JSON can be retried once. Optional search is capped separately at 15,000 ms. |
| `GEMINI_SEARCH` | Set to `true` to enable optional Google Search grounding for a single eligible organization name. The backend sends that name in a separate request. |
| `PORT` | Defaults to 3000. |
| `SERVE_FRONTEND` | Set to `true` to serve the sibling `frontend` directory at the same origin as the API. |
| `CORS_ORIGINS` | Comma-separated frontend origins with scheme and port where applicable, such as `http://localhost:5500`. |
| `TRUST_PROXY_HOPS` | Defaults to 0. Set the exact trusted reverse proxy hop count only when your topology guarantees it. |
| `PYTHON_EXECUTABLE` | Optional Python interpreter for QR decoding. See below. |

The Windows copy command can be replaced with `cp .env.example .env` on Unix.

### Deploy

Deploy the `backend` directory as a Node web service. Run `npm ci` at build time and `npm start` at runtime. Set the environment variables on the service and configure the frontend origin. Keep the repository root as the deploy context when serving the sibling `frontend` or running the optional `python-engine`. Set `SERVE_FRONTEND=true` to use the same-origin setup with a single process. Configure the proxy request-body limit and timeout for the routes you expose. Although the API accepts up to 14 MiB of files combined, hosting plans and gateways may impose lower limits.

Optional QR support requires Python 3.10+, `python -m pip install -r python-engine/requirements.txt` and `PYTHON_EXECUTABLE` pointing to that interpreter. The decoder reads PNG, JPEG and WebP from stdin with bounded input, dimensions and execution time. It handles one QR payload per image. URLs and UPI identifiers inside QR codes are inspected as text. Payment instructions are held for independent verification.

## API for frontend integration

Use a configured API base URL or relative `/api` paths behind a same-origin proxy. For every endpoint except health, expect `{ success: true, data: ... }` or `{ success: false, error: { code, message, retryable } }`. Handle HTTP 400, 403, 404, 413, 429, 500 and 503. Rate-limited responses include `Retry-After`. Treat all user and AI strings as plain text in the UI.

### GET /api/health

Returns `{ "status": "ok", "service": "first-contact-check", "version": "1.0.0" }`. This checks the server and does not make a Gemini request.

### POST /api/analyze

Use browser `FormData` and let the browser set the multipart boundary.

```js
const evidence = new FormData();
evidence.append('channel', selectedChannel);
if (message.trim()) evidence.append('text', message.trim());
if (url.trim()) evidence.append('url', url.trim());
for (const file of files) evidence.append('files', file);
const response = await fetch(apiBase + '/api/analyze', { method: 'POST', body: evidence });
const result = await response.json();
if (!result.success) throw new Error(result.error.message);
renderInvestigation(result.data);
```

Accepted channels are `phone_call`, `sms`, `whatsapp`, `email`, `website`, `advertisement` and `video_call`. Human-readable channel names are accepted. Send at least one of `text`, `url` or `files`. Limits are 60,000 text characters, a 4,096-character URL, five files, 10 MiB per file and 14 MiB of uploads combined. Supported files are UTF-8 TXT, PNG, JPEG, WebP, PDF, WAV, MP3 and M4A. Files are classified by extension and file signature, where applicable.

For cases with multiple media attachments, Gemini transcribes attachments in separate, bounded requests before analyzing the combined evidence. The server retains the original evidence IDs and reports unreadable or timed-out material in the limitations.

The response uses the master contract fields.

| Field | Rendering guidance |
| --- | --- |
| `verdict` | `low_observed_risk`, `suspicious`, `high_risk` or `insufficient_evidence`. |
| `riskIndex`, `riskBreakdown` | Indices from 0 to 100, or `null` when evidence is insufficient. |
| `evidence` | `id`, `type`, `name`, `extractedText`. Types are `text`, `url`, `image`, `pdf`, `audio`. Excerpts transcribed from media should be checked against the original. |
| `redFlags`, `entities`, `contradictions` | Use evidence IDs for navigation. Contradictions include `excerptA`, `excerptB` and `verificationStep` alongside the contract values. |
| `claims`, `verificationPassport` | Status enum uses `independently_supported`, `contradicted`, `suspicious`, `unverified` and `not_applicable`. Citations use `{ title, url }`. Organization search citations and sender affiliation are separate. |
| `graph` | Nodes include `id`, `label`, `type`, `status`, `evidenceIds`. Edges include `id`, `source`, `target`, `label`. |
| `fraudCourt` | Investigator and Defender expose string arrays under `findings`. Judge provides `verdict`, `reasoning`, `considerations`, `unresolvedClaims` and `recommendedActions`. This is an advisory assessment. |
| `financialExposure`, `dataExposure` | `amount` may be null. Individual requests include their evidence IDs and excerpts. |
| `urlChecks`, `emailDomains`, `requestedActions`, `upiChecks`, `qrCodes` | Additive fields. Render submitted URLs and QR payloads as inert text. |
| `meta`, `limitations` | `demo` is false for production analysis. Use `completedModules` and `unavailableModules` to decide which UI details are available. `grounded` means the response includes Google Search citations. |
| `insights` | Includes evidence reliability notes, cited official contact comparisons, brand indicators, verification questions, and recruitment checks and stages when applicable. |

Use `caseId` as a response label. The API does not store investigations or look them up by ID. For live progress, send `Accept: application/x-ndjson`. The API then emits newline-delimited progress records with `type: "progress"` and a `stage`, followed by one `type: "result"` record with the standard success or error envelope. A streamed error includes its intended HTTP status as `status`. Proxies should allow response streaming. Clients that leave the header unset receive the standard single JSON response.

The recruitment journey orders evidence mentions by typical hiring stage. It shows a date only when the evidence supplies one. Evidence reliability notes explain the difference between submitted text, model transcription and passive URL checks. Official contacts are compared with a limited directory and known organization domains, so an unknown number remains unverified. A matching published address or phone number still leaves sender identity unverified. The directory entries cite the [India Post contact directory](https://www.indiapost.gov.in/help%26Support/contactus) and [State Bank of India support directory](https://bank.sbi/documents/53471/53742/210224-English%2B-%2Bmodified%2Binteractive%2Bbooklet%2Bof%2Bproducts%2B%26%2BServices.pdf/382b2ce6-8668-fb6f-c5f7-b462bce0e3d1#page=53).

### POST /api/check-url

Send JSON `{ "url": "https://example.com", "displayedUrl": "https://example.org" }`. `displayedUrl` is optional. Returns `hostname`, `registeredDomain`, `indicators` (`code`, `severity`, `explanation`), `verdict` and `limitations`. Inspection performs no destination lookup or visit. It cannot resolve short links, check TLS availability or identify page content.

## Dataset-backed investigation features

- **PhishTank reputation** adds a cited, high-severity link finding for an exact URL match in a fresh local snapshot. The API compares the normalized URL without its fragment, preserving scheme, path and query. A result of `no_match` leaves the link unverified. Empty, missing or older-than-48-hour snapshots return `unavailable`. URLs from messages, QR codes and `POST /api/check-url` all use the same local lookup. The API never sends submitted URLs to PhishTank. [Official feed documentation](https://phishtank.org/developer_info.php)
- **EMSCAD job-ad text signal** highlights wording similar to historic fraudulent listings in advertisements or structured job ads forwarded through another channel. Ordinary recruiter messages and offer letters continue through the main investigation. [Original EMSCAD paper](https://doi.org/10.3390/fi9010006) · [Download mirror](https://huggingface.co/datasets/victor/real-or-fake-fake-jobposting-prediction)
- **SMS Spam Collection signal** highlights wording similar to labeled SMS spam in short SMS evidence. Text signals appear in `datasetSignals.text` and in `redFlags` with `advisory: true`. They never increase the risk index. [UCI dataset](https://archive.ics.uci.edu/dataset/228/sms%2Bspam%2Bcollection)

From the repository root, save the official downloads to `backend/.datasets/` with the input filenames below, then generate the artifacts:

```powershell
python python-engine/train_text_signals.py emscad backend/.datasets/emscad.csv backend/.datasets/emscad-model.json
python python-engine/train_text_signals.py sms backend/.datasets/sms.zip backend/.datasets/sms-model.json
node backend/build-phishtank-index.js backend/.datasets/online-valid.json.gz backend/.datasets/phishtank.json <retrieved-at-iso>
```

Pass the actual feed retrieval timestamp in ISO 8601 format in place of `<retrieved-at-iso>`. Refresh the PhishTank snapshot using an application key and the provider's download instructions. Deployment can set `PHISHTANK_INDEX`, `EMSCAD_MODEL` and `SMS_SPAM_MODEL` to absolute artifact paths. The API loads the artifacts at process startup, so restart it after an update. Without an artifact the relevant feature reports unavailable and the regular investigation continues. The artifact directory is excluded from Git. The index contains URL hashes and report IDs.

The trainers deduplicate based on normalized description/message tokens and use a deterministic train, threshold-selection and held-out split. They print counts, precision and recall for the last two splits. These results measure historical text classification. The app uses the checks as secondary evidence because duplicate campaigns, dataset age and local wording can affect performance. The internship dataset is derived from EMSCAD and includes rule-generated suspicious examples. It should only be used as a labeled exercise, with source job IDs kept out of any competing split. [Internship dataset provenance](https://huggingface.co/datasets/agnialf/Internship-Job-Scam-Dataset/raw/main/README.md)

### POST /api/assistant

Send JSON `{ "question": "How can I verify the recruiter?", "caseContext": { "evidence": [...] } }`. Returns `data.answer`. The backend forwards a bounded excerpt from each supplied evidence item and excludes other context fields.

### POST /api/report

Send JSON `{ "reportType": "cybercrime_complaint", "caseContext": { "evidence": [...] } }`. Other types are `investigation_summary`, `family_warning`, `safe_reply` and `trusted_review`. Returns an editable draft with `title`, `text`, `excerpts`, `draft: true` and `submitted: false`. Family alerts, safe replies and trusted-review drafts use recognized `requestedActions` and omit case excerpts. The complaint response includes the Indian reporting portal and helpline published by the Ministry of Home Affairs. [Official reporting information](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2287674&lang=1&reg=1)

## Assessment limits

Risk uses the strongest finding in each rule category to avoid scoring repeated evidence multiple times. Per-area sums use 12, 32 and 64 for low, medium and high severity, capped at 100. Overall risk adds the highest area, one third of the second and one sixth of the third, then rounds and caps the result at 100. Thresholds are 30 for suspicious and 64 for high risk. These numbers are heuristics.

The server checks that model quotes and comparison values appear in their referenced evidence. For media, the model supplies the transcription, so review it against the original. Compare only claims describing the same underlying event. Domain similarity uses a limited brand list and character map. No signal guarantees authenticity or proves fraud.

The server keeps uploads in memory, does not write case files and sends submitted evidence to Gemini for analysis. Provider-side handling follows the configured provider account. Optional grounding uses only a constrained organization name and ties returned sources to provider citation metadata. An opaque citation or a retrieved mention alone leaves the claim unverified. Campaign matching, longitudinal case history and official HR affiliation checks are unavailable.

[Gemini structured output documentation](https://ai.google.dev/gemini-api/docs/structured-output) · [Google Search grounding documentation](https://ai.google.dev/gemini-api/docs/google-search)
