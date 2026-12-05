# First Contact Check frontend

The frontend uses plain HTML, CSS and JavaScript. Its views are linked by URL fragments, so a static host can serve them from `index.html` without route rewrites.

## Local preview

From the repository root, run:

```text
python -m http.server 8080 --bind 127.0.0.1 --directory frontend
```

Open `http://127.0.0.1:8080/` and choose **Try a sample**. The five fictional cases work with no backend, Gemini key or runtime dependencies. Their results and exports carry a fictional-sample label. Submitting the investigation form always calls the configured API.

## Live API

Serve the `frontend` directory and `/api` on the same origin when possible. If the API is on a separate origin, set the `api-base` meta tag in `index.html` to that origin and allow the frontend origin in the backend CORS configuration. Leave the value empty for same-origin requests. Use HTTPS in production.

Set `SERVE_FRONTEND=true` when starting the backend to serve both on its configured port. Investigation uploads use the `channel`, `text`, `url` and repeated `files` multipart fields and request streamed stage updates. The frontend also accepts a regular JSON response.

The workspace can mask labeled sensitive values in pasted text and TXT attachments. Image previews offer manual, opaque masks and replace the selected attachment with a new PNG. These actions run in the browser before upload. Review the redacted copy before approving it. PDFs and recordings need a redacted copy prepared separately.

The results show recruitment stages, evidence reliability, verification questions, published contact comparisons, QR/UPI findings and an evidence-based assistant. Reports include editable complaint, family, trusted-review and reply drafts. The browser keeps case state in memory. It offers copy, download and print, with device sharing where available. The accessible view increases text size and contrast and disables decorative motion.

## Interaction tests

Run `node frontend/tests/browser.mjs` from the repository root after installing backend dependencies. The suite launches the real Express service and Chrome, then checks fictional samples and the actual multipart, link, analysis, assistant and report routes. Only Gemini's network transport is replaced during the test. Set `CHROME_PATH` if Chrome or Chromium lives outside the default path. The suite does not need a Gemini key.
