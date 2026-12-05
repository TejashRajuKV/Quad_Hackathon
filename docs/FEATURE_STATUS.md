# Feature status

Integration QA and deployment preparation on December 5, 2026. Feature IDs follow the master specification. **Integrated** means implementation is present in the local application. **Provider** means the feature depends on Gemini. The verified live runs are listed under release readiness. **Limited** describes supported scope or optional configuration. **Deferred** means the feature is outside the current release.

## Investigation, identity, and analysis

| ID | Priority | Feature | Status |
| --- | --- | --- | --- |
| F01 | P0 | Channel picker | Integrated. Seven channels are accepted by the form and API. |
| F02 | P0 | Multimodal scanner | Provider. Live runs processed pasted text, TXT, PNG, PDF and WAV. |
| F03 | P0 | Screenshot-first investigation | Provider. Chrome covered preview and upload. Live Gemini read the intended marker in a generated PNG. |
| F04 | P0 | Fact extraction | Provider. Server validates the schema and anchors excerpts to the referenced evidence. |
| F05 | P0 | Scam category | Provider. Unknown and insufficient-evidence outcomes are supported. |
| F06 | P0 | Explainable risk | Integrated. The UI exposes factors and the heuristic risk index. |
| F07 | P0 | Suspicious phrase highlighting | Integrated. Evidence excerpts render as text with highlights. |
| F08 | P0 | Sender identity | Integrated with provider extraction. Affiliation remains unverified without independent evidence. |
| F09 | P0 | URL scanner | Integrated. Checks are passive. Destinations are never visited. |
| F10 | P0 | Payment demand detection | Provider. Anchored findings and INR amount extraction were exercised. |
| F11 | P0 | Sensitive information requests | Provider. Findings distinguish codes, passwords, banking details and identity documents. |
| F12 | P0 | Requested actions | Provider. Classified actions appear with case evidence. |
| F13 | P0 | Evidence-based explanations | Integrated. Flags and contradictions retain evidence references. |
| F14 | P0 | Verification limitations | Integrated. Unavailable modules and uncertainty are displayed. |
| F15 | P1 | Audio conversation analysis | Provider. Live Gemini transcribed a generated WAV recording. Other supported formats were checked at the API boundary. |
| F16 | P0 | Sender-channel mismatch | Integrated with provider extraction and email/domain rules. |
| F17 | P0 | Claim vs Reality | Integrated. Shows what is supported, contradicted, suspicious or unverified. |
| F18 | P0 | Reverse verification | Integrated. Offers independent-contact steps and questions. |
| F19 | P0 | Domain Doppelgänger | Integrated. Covers selected lookalike characters, Punycode and a curated brand list. |
| F20 | P1 | Brand impersonation radar | Integrated. Reports supported URL and organization-domain indicators. |
| F21 | P1 | Official website finder | Limited. Curated brands have reference sites. Unknown cases can use optional live Gemini search. |
| F22 | P0 | Email domain comparison | Integrated. Checks known domains, alternate official domains and public providers. |
| F23 | P0 | Before You Tap | Integrated. Standalone inspection works without a provider call. TLS, redirects and page contents are outside passive checks. |
| F24 | P1 | QR investigator | Limited. The optional Python decoder passed a generated-image smoke test. Enable it separately in deployment. |
| F25 | P1 | UPI identifier inspection | Integrated. Validates syntax and highlights extracted identifiers. Ownership remains unverified. |
| F26 | P1 | Official contact comparison | Limited. Known domains and a small directory of cited contacts are available. |
| F27 | P0 | Missing evidence | Integrated. Shows context needed for stronger verification. |
| F28 | P1 | Recruitment process validation | Integrated. Reviews vacancy, fees and offer consistency. |
| F29 | P0 | Cross-document contradictions | Provider. Chrome-to-Express testing covers conflicting salaries. Backend regression coverage checks lakh amounts with pay periods in surrounding text, equivalent annual and monthly amounts, and ambiguous periods. |
| F30 | P1 | Fraud evidence graph | Integrated. Rendered evidence and entities link to the supporting items. |
| F31 | P1 | AI Fraud Court | Provider. Investigator, Defender and Judge output is advisory. |
| F32 | P0 | Risk breakdown | Integrated. The six dimension scores and the overall index are heuristics. |
| F33 | P2 | ScamDNA fingerprinting | Deferred. No historical campaign matches are simulated. |
| F34 | P1 | Counterfactual risk | Integrated. Explains what evidence could change the assessment. |
| F35 | P1 | Personal data exposure | Integrated with provider extraction. Flags map to likely exposure consequences. |
| F36 | P1 | Recruitment journey | Integrated. Shows evidence mentions in typical stage order with dates only when supported. |
| F37 | P1 | Financial exposure | Limited. Extracts supported INR requests. Ambiguous totals stay unknown. |
| F38 | P1 | Evidence reliability | Integrated. Describes submitted, transcribed, URL-only or unreadable evidence. |
| F39 | P1 | Investigation assistant | Provider. Live response verified. Chrome-to-Express testing checks bounded case excerpts and masks labeled private values in the question. |
| F40 | P1 | Verification questions | Integrated. Uses payment, vacancy, link and contradiction context. |
| F41 | P1 | Safe reply | Integrated. Generates an editable draft for review. |
| F42 | P2 | Campaign clustering | Deferred. |
| F43 | P2 | Fraud pattern memory | Deferred. |
| F44 | P2 | Family safety simulator | Deferred. |
| F45 | P2 | Scam quiz | Deferred. |
| F46 | P3 | Community radar | Deferred. |
| F47 | P3 | Consented live conversation analysis | Deferred. The released audio path uses explicit file uploads. |
| F48 | P1 | Verification Passport | Integrated. Shows claim-level status and limits. |

## Protection and user experience

| ID | Priority | Feature | Status |
| --- | --- | --- | --- |
| F49 | P0 | Personalized protection steps | Integrated. Uses payment, data and link indicators. |
| F50 | P1 | Emergency protection | Integrated. Includes focused instructions, a voluntary pause and voice where supported. |
| F51 | P1 | Family alert | Integrated. Preset protective actions omit uploaded excerpts. |
| F52 | P1 | Trusted-person review | Integrated. Draft can be copied or shared by the user. |
| F53 | P1 | Cybercrime complaint draft | Integrated. Editable with evidence excerpts and the official reporting route. Submission is manual. |
| F54 | P0 | Cybercrime reporting centre | Integrated. Links to official reporting, helpline and copyable incident summary. |
| F55 | P1 | Investigation export | Integrated. Download text or print to PDF through the browser. |
| F56 | P0 | Privacy guard | Integrated. Requires review again after evidence changes. |
| F57 | P1 | Sensitive-information redaction | Limited. Pasted/TXT text and opaque image masks run locally. PDF and audio editing is external. |
| F58 | P0 | Evidence management | Integrated. Add, preview and remove evidence with matching browser and server limits. |
| F59 | P2 | Consented investigation history | Deferred. Cases are held in application memory rather than a history store. |
| F60 | P0 | Plain-English explanations | Integrated. Verdicts and protection steps use plain language. |
| F61 | P0 | Landing page | Integrated. |
| F62 | P0 | Investigation workspace | Integrated. |
| F63 | P0 | Drag and drop | Integrated. File picker is also available. |
| F64 | P0 | Mobile layout | Integrated. Chrome checks cover desktop and mobile viewport widths. |
| F65 | P1 | Accessibility mode | Integrated. Keyboard navigation, larger type, stronger contrast and reduced decorative motion. |
| F66 | P0 | Guided workflow | Integrated. Landing, evidence entry, results and protection views are linked. |
| F67 | P0 | Real analysis progress | Integrated. Express streams actual stage changes to the UI. |
| F68 | P1 | Interactive graph | Integrated. |
| F69 | P1 | Side-by-side comparison | Integrated. Renders original values and supporting excerpts. |
| F70 | P0 | Fictional example library | Integrated. Five explicitly labeled scenarios. Only sample buttons load fixtures. |
| F71 | P0 | Error and retry | Integrated. Uses real HTTP and streamed error envelopes; evidence remains available on retry. |
| F72 | P0 | Empty states | Integrated. Missing evidence or optional sections have meaningful states. |
| F73 | P1 | Evidence filters | Integrated. Filter by evidence type. |
| F74 | P1 | Shareable results | Integrated. Device sharing when available, with copy and download fallbacks. |
| F75 | P0 | Verification citations | Integrated with limited official contacts and optional provider grounding. Live grounding still needs verification. |

## Release readiness

- Browser integration covers the actual Express routes with only the Gemini network transport substituted in tests. It exercises multipart delivery, screenshots, pasted text, retries, verification limitations, assistant, drafts, and privacy controls.
- Live Gemini processed generated text, TXT, PNG, PDF, and WAV inputs and answered a follow-up question. The image, PDF and audio checks verified the intended content markers. A separate live Chrome run went through Express and Gemini and rendered an evidence-linked payment finding without a sample label. Normal local startup picked up the ignored local key despite a stale inherited key.
- A single provider call containing a screenshot, PDF and WAV exceeded its deadline. After splitting transcription by attachment, one live investigation read the intended markers in all three files and produced a combined analysis. Google Search returned HTTP 429 during that run. The case completed with limited verification and the sender remained unverified.
- EMSCAD and UCI SMS are optional local signals when their trained artifacts are provided. PhishTank matching is tested with a synthetic index. Live coverage requires a fresh feed snapshot.
- The [public GitHub repository](https://github.com/TejashRajuKV/Quad_Hackathon) and the [Vercel production app](https://first-contact-check.vercel.app) were verified. Production passed the homepage, API health, same-origin URL inspection and live Gemini smoke checks. The Vercel deployment accepts 4 MiB of files per investigation and leaves the Python decoder and optional dataset artifacts unprovisioned.
