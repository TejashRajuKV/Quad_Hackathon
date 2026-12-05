# Deployment and release

## Vercel

Import the repository root as a Vercel project. The [Vercel config](../vercel.json) builds the frontend to `dist` and uses the same Express API through a Node function. Set `GEMINI_API_KEY` as a sensitive production environment variable. Deploy with `vercel deploy --prod` and then run the live smoke command against the production URL.

The Vercel build accepts up to 4 MiB of files per investigation to stay within the host request limit. The standalone server retains its 14 MiB limit. Python QR decoding and optional model or reputation artifacts are not provisioned by this deployment. [Vercel Functions limits](https://vercel.com/docs/functions/limitations)

## One Node service

Use the repository-root `render.yaml` Blueprint, or create a Node web service with these settings. [Render web service settings](https://render.com/docs/web-services)

| Setting | Value |
| --- | --- |
| Working directory | Repository root |
| Build | `npm --prefix backend ci` |
| Start | `npm --prefix backend start` |
| Health probe | `/api/health` |
| Node | 24.16.0 |
| Same-origin UI | `SERVE_FRONTEND=true` |
| Gemini | Set `GEMINI_API_KEY` as a dashboard secret |
| Search grounding | Disabled by default. `GEMINI_SEARCH=true` enables a separate organization-name lookup. |
| Proxy | `TRUST_PROXY_HOPS=1` for a service behind the platform entry proxy. Direct local startup uses 0. |
| Port | Use the platform-provided `PORT` |

The Blueprint selects a free web service and requires an explicit redeploy after a source update. The served frontend includes the fictional library alongside the actual API integration. QA code and repository metadata are outside the public asset list. The default deploy skips Python and dataset preparation. To enable QR decoding or dataset-based analysis, provision the interpreter or artifacts documented in the [backend guide](../backend/README.md).

## Public GitHub handoff

Use the `main` branch of the [public Quad Hackathon repository](https://github.com/TejashRajuKV/Quad_Hackathon) when configuring the Blueprint. Keep local `.env` files, model weights, downloaded datasets, private evidence and service secrets outside Git. The root README and feature status report belong in the release.

## Release checks

1. Install dependencies from the lockfile and run the backend and browser suites.
2. Deploy the Blueprint and confirm that the HTTPS homepage and `/api/health` respond.
3. Run `node backend/test/live-smoke.mjs https://YOUR-PUBLIC-APP` with the project’s production URL.
4. In the deployed browser UI, try a fictional sample, submit generated text plus a redacted screenshot, check progress and evidence-linked results, and exercise download and reporting.
5. Test mixed media and optional search grounding with a valid model and a safe synthetic case. If Google Search is rate-limited, the case should complete with limited verification. Verify source provenance before counting a claim as independently supported.
6. Record the GitHub and application URLs in the submission. The owner can post the LinkedIn summary and submit through Hack2Skill after the live checks.

The process health endpoint checks that Express is serving. The credentialed smoke test checks the provider path separately. Keep a valid provider key and cover the worst-case analysis timeout in any proxy. The first response can be delayed by a cold start. If you host the UI separately, configure `api-base` and allow the exact frontend origin through `CORS_ORIGINS`.
