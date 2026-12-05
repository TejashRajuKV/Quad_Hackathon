import { randomUUID } from 'node:crypto';
import { inspectUrl, matchesOfficialDomain, officialDomainFor, parseWebUrl, siteDomain } from './url.js';
import { inspectImageCodes, inspectUpi } from './qr.js';
import { inspectReputation } from './dataset-signals.js';
import { buildCaseInsights } from './case-insights.js';

const weights = { low: 12, medium: 32, high: 64 };
const riskAreas = ['identity', 'channel', 'link', 'financial', 'dataExposure', 'inconsistency'];
const rules = {
  payment_request: ['Payment requested', 'financial', 'medium', 'Verify fees and payment instructions through an official channel.'],
  otp_request: ['One-time code requested', 'dataExposure', 'high', 'A one-time code can let someone sign in or approve a transaction.'],
  password_request: ['Password requested', 'dataExposure', 'high', 'A password can let someone take over your account.'],
  bank_data_request: ['Bank details requested', 'dataExposure', 'high', 'Sharing banking or card details can lead to financial misuse.'],
  identity_document_request: ['Identity documents requested', 'dataExposure', 'medium', 'Identity documents can be misused to impersonate you.'],
  app_install_request: ['App installation requested', 'dataExposure', 'medium', 'An unknown app can access your device or data.'],
  urgency: ['Pressure to act quickly', 'channel', 'low', 'Pressure can reduce the time you have to verify the request.'],
  off_platform: ['Move to another channel requested', 'channel', 'low', 'A different channel may remove safeguards provided by the original service.'],
  channel_mismatch: ['Sender or channel discrepancy', 'channel', 'medium', 'Confirm that the organization uses this channel for the stated purpose.']
};
const publicMail = new Set(['gmail.com', 'outlook.com', 'hotmail.com', 'yahoo.com', 'proton.me', 'icloud.com', 'rediffmail.com']);
const normalized = (text) => text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
const kindForField = {
  organization: 'organization', recruiter: 'person', email: 'email', phone: 'phone',
  website: 'website', payment_identifier: 'payment_identifier'
};

function canonical(field, value) {
  const text = normalized(value);
  if (field === 'phone') {
    const digits = text.replace(/\D/g, '');
    const indian = digits.match(/^(?:0091|91|0)?([6-9]\d{9})$/);
    return indian?.[1] || digits || text;
  }
  if (field === 'email') return text.replace(/^mailto:/, '');
  if (field === 'website') {
    try { return parseWebUrl(text).hostname.replace(/^www\.|\.$/g, ''); } catch { return text; }
  }
  if (field === 'registration_fee') {
    const inr = text.replace(/,/g, '').match(/^(?:₹|inr\s*|rs\.?\s*)?(\d+(?:\.\d+)?)\s*(lpa|lakhs?|lacs?|k)?(?:\s*(?:per annum|per year|annually|\/year|per month|\/month))?$/);
    if (inr) {
      const [, number, unit = ''] = inr;
      return String(Number(number) * (unit.startsWith('l') ? 100000 : unit === 'k' ? 1000 : 1));
    }
  }
  return text.replace(/[.!]+$/, '');
}

function annualSalary({ value, excerpt }) {
  const text = normalized(value);
  const amountText = text.replace(/^(?:(?:annual|monthly|yearly)\s+)?(?:salary|compensation|pay|ctc)\s*(?:[:=]\s*|is\s+)?/, '')
    .replace(/,/g, '').replace(/[.!]+$/, '').trim();
  const amount = amountText.match(/^(?:₹\s*|inr\s*|rs\.?\s*)?(\d+(?:\.\d+)?)\s*(lpa|lakhs?|lacs?|k)?\s*(per annum|per year|annual(?:ly)?|yearly|\/year|per month|monthly|\/month)?$/);
  if (!amount) return null;
  const [, number, unit = '', statedPeriod] = amount;
  const rupees = Number(number) * (unit.startsWith('l') ? 100000 : unit === 'k' ? 1000 : 1);
  if (!Number.isFinite(rupees)) return null;
  if (unit === 'lpa') return rupees;
  if (statedPeriod) return /month/.test(statedPeriod) ? rupees * 12 : rupees;

  // Use the line that contains this amount and avoid inferring a period from other offer terms.
  const lines = excerpt.split(/[\r\n;!?]+/).map(normalized);
  const at = lines.findIndex(line => line.includes(text));
  const heading = /^(?:annual|monthly|yearly)\s+(?:salary|compensation|pay|ctc)\s*[:=-]?$/;
  const context = (heading.test(lines[at - 1] ?? '') ? lines[at - 1] + ' ' : '') + (lines[at] ?? text);
  const annual = /\b(?:annual(?:ly)?|yearly|per year|per annum|lpa)\b|\/year\b/.test(context);
  const monthly = /\b(?:monthly|per month)\b|\/month\b/.test(context);
  if (annual === monthly) return null;
  return monthly ? rupees * 12 : rupees;
}

function extractUrlCandidates(item) {
  if (item.type === 'url') return [{ url: item.extractedText }];
  const links = [];
  const pattern = /\[([^\]\r\n]{1,200})\]\((https?:\/\/[^\s<>)]{1,4096})\)|(?:https?:\/\/|www\.)[^\s<>"'\])]{1,4096}/gi;
  for (const match of item.extractedText.matchAll(pattern)) {
    const displayed = match[1]?.trim();
    links.push({
      url: (match[2] || match[0]).replace(/[.,;!?]+$/, ''),
      displayed: /^(?:https?:\/\/|www\.)/i.test(displayed || '') ? displayed : undefined
    });
    if (links.length >= 20) break;
  }
  return links;
}

function compare(findings, isGrounded) {
  const seen = new Set();
  const results = [];
  for (const { a, b, explanation, verificationStep } of findings) {
    if (a.evidenceId === b.evidenceId || a.field !== b.field || !isGrounded(a) || !isGrounded(b)) continue;
    const x = a.field === 'salary' ? annualSalary(a) : canonical(a.field, a.value);
    const y = b.field === 'salary' ? annualSalary(b) : canonical(b.field, b.value);
    if (x == null || y == null || x === y) continue;
    const key = JSON.stringify([a.field, ...[a.evidenceId + ':' + x, b.evidenceId + ':' + y].sort()]);
    if (seen.has(key)) continue;
    seen.add(key);
    results.push({
      id: 'contradiction_' + (results.length + 1), field: a.field, valueA: a.value, valueB: b.value,
      evidenceA: a.evidenceId, evidenceB: b.evidenceId, excerptA: a.excerpt, excerptB: b.excerpt,
      severity: ['organization', 'registration_fee', 'payment_identifier', 'website'].includes(a.field) ? 'high' : 'medium',
      explanation, verificationStep
    });
  }
  return results;
}

function amountDetails(excerpt) {
  const matches = [...excerpt.matchAll(/(?:₹|\bINR\s*|\bRs\.?\s*)(\d[\d,]*(?:\.\d{1,2})?)(?:\s*(lakh|lac|k)\b)?/gi)];
  if (matches.length !== 1) return null;
  const [, digits, scale = ''] = matches[0];
  const amount = Number(digits.replaceAll(',', '')) * (/^l/i.test(scale) ? 100000 : /^k/i.test(scale) ? 1000 : 1);
  return Number.isFinite(amount) && amount > 0 && amount <= 1e9 ? amount : null;
}

function buildGraph(evidence, entities, redFlags) {
  const nodes = evidence.map(({ id, name }) => ({ id, label: name, type: 'evidence', status: 'unverified', evidenceIds: [id] }));
  const edges = [];
  for (const entity of entities) {
    nodes.push({ ...entity, label: entity.value });
    for (const id of entity.evidenceIds) {
      edges.push({ id: 'edge_' + (edges.length + 1), source: id, target: entity.id, label: 'mentions' });
    }
  }
  for (const flag of redFlags) {
    nodes.push({ id: flag.id, label: flag.title, type: 'red_flag',
      status: flag.advisory ? 'unverified' : 'suspicious', evidenceIds: [flag.evidenceId] });
    edges.push({ id: 'edge_' + (edges.length + 1), source: flag.evidenceId, target: flag.id, label: 'contains indicator' });
  }
  return { nodes, edges };
}

export async function investigate(channel, items, gemini, datasets, onProgress = () => {}) {
  const response = await gemini.analyze(channel, items);
  onProgress('checking_evidence');
  const qr = await inspectImageCodes(items);
  const transcripts = new Map(response.transcripts.map(({ evidenceId, text }) => [evidenceId, text]));
  const evidence = items.map(({ media, ...item }) => ({
    ...item, extractedText: media ? transcripts.get(item.id) || '' : item.extractedText
  }));
  const byId = new Map(evidence.map((item) => [item.id, item]));
  const isGrounded = ({ evidenceId, value, excerpt }) =>
    byId.get(evidenceId)?.extractedText.includes(excerpt) && (value === undefined || excerpt.includes(value));

  const redFlags = [];
  const addedFlags = new Set();
  const hits = Object.fromEntries(riskAreas.map((area) => [area, new Map()]));
  function hit(area, kind, severity) {
    hits[area].set(kind, Math.max(hits[area].get(kind) || 0, weights[severity]));
  }
  function flag(kind, area, severity, title, explanation, evidenceId, excerpt) {
    const key = JSON.stringify([kind, evidenceId, excerpt]);
    if (addedFlags.has(key)) return;
    addedFlags.add(key);
    hit(area, kind, severity);
    redFlags.push({ id: 'flag_' + (redFlags.length + 1), kind, title, severity, excerpt, explanation, evidenceId });
  }

  const entityIndex = new Map();
  function entity(type, value, evidenceId) {
    const key = type + ':' + normalized(value);
    if (!entityIndex.has(key)) entityIndex.set(key, { id: 'entity_' + (entityIndex.size + 1), type, value,
      status: 'unverified', evidenceIds: [] });
    const record = entityIndex.get(key);
    if (!record.evidenceIds.includes(evidenceId)) record.evidenceIds.push(evidenceId);
  }
  const facts = response.facts.filter(isGrounded);
  for (const fact of facts) {
    const type = kindForField[fact.field];
    if (type) entity(type, fact.value, fact.evidenceId);
  }
  const urlChecks = [];
  const limitations = ['Risk scores are rule-based indicators. Sender control and affiliation require independent verification.'];
  if (evidence.some(({ type }) => ['image', 'pdf', 'audio'].includes(type))) {
    limitations.push('Gemini transcribed uploaded media. Check extracted excerpts against the originals.');
  }
  if (evidence.some(({ extractedText }) => !extractedText.trim())) {
    limitations.push('Some uploaded media could not be read. Add a clearer copy or paste the relevant text.');
  }
  if (response.mediaTranscriptionUnavailable) {
    limitations.push('The multi-attachment analysis used only the evidence the provider could transcribe in time.');
  }

  for (const item of evidence) {
    for (const { url, displayed } of extractUrlCandidates(item)) {
      let result;
      try { result = inspectUrl(url); } catch { continue; }
      if (displayed) {
        try { result = inspectUrl(url, displayed); } catch { /* Keep destination indicators. */ }
      }
      if (urlChecks.some((entry) => entry.url === url && entry.evidenceId === item.id &&
          entry.displayedUrl === (displayed || null))) continue;
      result = inspectReputation(result, url, datasets);
      urlChecks.push({ evidenceId: item.id, url, displayedUrl: displayed || null, ...result });
      entity('website', result.hostname, item.id);
      for (const indicator of result.indicators) {
        flag(indicator.code, 'link', indicator.severity, 'Suspicious link indicator', indicator.explanation,
          item.id, url);
      }
    }
  }
  const upiChecks = facts.filter(({ field }) => field === 'payment_identifier')
    .flatMap(({ value, evidenceId }) => {
      const match = inspectUpi(value);
      return match ? [{ evidenceId, ...match }] : [];
    });
  for (const code of qr.codes) {
    const { evidenceId, type, payload, inspection } = code;
    if (type === 'upi') {
      upiChecks.push({ evidenceId, ...inspection });
      entity('payment_identifier', inspection.identifier, evidenceId);
    }
    if (type !== 'url') continue;
    const checked = inspectReputation(inspection, payload, datasets);
    code.inspection = checked;
    urlChecks.push({ evidenceId, url: payload, displayedUrl: null, origin: 'qr', ...checked });
    entity('website', inspection.hostname, evidenceId);
    for (const indicator of checked.indicators) {
      flag(indicator.code, 'link', indicator.severity, 'Suspicious QR link indicator',
        indicator.explanation, evidenceId, payload);
    }
  }
  if (urlChecks.length) limitations.push(...urlChecks[0].limitations);
  const checkedReputation = urlChecks.some(({ reputation }) => reputation.status !== 'unavailable');
  if (urlChecks.length) limitations.push(checkedReputation
    ? 'PhishTank matches cover only URLs in the local snapshot. A missing match leaves the URL unverified.'
    : 'A fresh local PhishTank snapshot was unavailable.');
  if (['unavailable', 'partial'].includes(qr.state)) limitations.push('QR decoding could not run on all uploaded images.');
  for (const entry of response.flags.filter(isGrounded)) {
    const [title, area, defaultSeverity, explanation] = rules[entry.kind];
    const severity = entry.kind === 'payment_request' && response.scamType === 'recruitment_fraud' &&
      /\b(?:registration|processing|onboarding|training|deposit|upfront|fee)\b/i.test(entry.excerpt) ? 'high' : defaultSeverity;
    flag(entry.kind, area, severity, title, explanation, entry.evidenceId, entry.excerpt);
  }

  const organizations = [...entityIndex.values()].filter(({ type }) => type === 'organization');
  const claims = [];
  const passport = [];
  function claim(label, statement, status, explanation, sources = []) {
    claims.push({ claim: statement, status, explanation, sources });
    passport.push({ label, status, explanation });
  }

  const emailDomains = [];
  for (const fact of facts.filter(({ field }) => field === 'email')) {
    const hostname = fact.value.match(/@([\p{L}\p{N}.-]+)$/u)?.[1]?.toLowerCase();
    if (!hostname) continue;
    const registeredDomain = siteDomain(hostname);
    emailDomains.push({ evidenceId: fact.evidenceId, email: fact.value, hostname, registeredDomain,
      publicProvider: publicMail.has(registeredDomain) });
  }
  const officialCandidate = facts.find(({ field }) => field === 'website');
  let claimedSite = null;
  if (officialCandidate) {
    try { claimedSite = siteDomain(parseWebUrl(officialCandidate.value).hostname); } catch { /* Unparseable claim. */ }
  }
  let emailMismatch = false;
  for (const entry of emailDomains) {
    // Only compare addresses present in the model's grounded sender facts.
    const knownDomain = organizations.length === 1 ? officialDomainFor(organizations[0].value) : null;
    const expectedDomain = knownDomain || claimedSite;
    const domainMismatch = expectedDomain && entry.registeredDomain && !matchesOfficialDomain(entry.registeredDomain, expectedDomain);
    if (!organizations.length || !(entry.publicProvider || domainMismatch)) continue;
    emailMismatch = true;
    flag('email_domain_mismatch', 'identity', 'medium', 'Email domain needs verification', entry.publicProvider
      ? 'The contact address uses a public email provider despite a claimed organization.'
      : knownDomain ? 'The contact address uses a different registered domain from the known organization domain.'
        : 'The contact address and the website stated in the evidence use different registered domains.',
    entry.evidenceId, entry.email);
  }
  if (emailDomains.length) claim('Email domain', 'The listed email belongs to the claimed organization',
    emailMismatch ? 'suspicious' : 'unverified', emailMismatch
      ? 'The email domain and the claimed affiliation need independent confirmation.'
      : 'Compare the listed address with an independently located official contact.');

  const contradictions = compare(response.comparisons, isGrounded);
  for (const { field, severity } of contradictions) hit('inconsistency', field, severity);

  let verification = null;
  let groundingFailed = false;
  onProgress('checking_identity');
  if (organizations.length === 1 && typeof gemini.verifyOrganization === 'function') {
    try { verification = await gemini.verifyOrganization(organizations[0].value); }
    catch { groundingFailed = true; }
  }
  if (organizations.length) {
    claim('Organization existence', 'The named organization exists',
      verification?.authoritative ? 'independently_supported' : 'unverified', verification?.explanation ||
      'Find the organization independently and confirm its official website.', verification?.sources);
    claim('Sender affiliation', 'The sender represents the named organization', 'unverified',
      'Contact the organization using a number or email published independently of the evidence.');
  }
  const channelFlag = redFlags.some(({ kind }) => kind === 'channel_mismatch');
  claim('Communication channel', 'The sender used an official communication channel',
    channelFlag ? 'suspicious' : 'unverified',
    'Ask the organization whether it uses this channel for the stated purpose.');
  if (response.scamType === 'recruitment_fraud') claim('Vacancy', 'The vacancy and hiring terms are authentic',
    'unverified',
    'Compare the vacancy and terms with the organization’s official careers page and HR contact.');
  if (contradictions.length) claim('Evidence consistency', 'The compared claims agree across the evidence',
    'contradicted', 'Review the excerpts and confirm which details are current through an official source.');

  const paymentFlags = redFlags.filter(({ kind }) => kind === 'payment_request');
  if (paymentFlags.length) claim('Payment request', 'The organization requires this payment', 'suspicious',
    'Ask an independently located official contact about the fee and approved payment process.');
  const requests = paymentFlags.map(({ evidenceId, excerpt }) => ({ evidenceId, excerpt, amount: amountDetails(excerpt) }));
  const requestAmounts = [...new Set(requests.map(({ amount }) => amount))];
  const amount = requestAmounts.length === 1 ? requestAmounts[0] : null;
  if (requestAmounts.length > 1) limitations.push('The total financial exposure is unclear. Compare individual payment requests.');

  const dataExposure = redFlags.filter(({ kind }) => rules[kind]?.[1] === 'dataExposure')
    .map(({ kind, evidenceId, excerpt, explanation }) => ({ type: kind, evidenceId, excerpt, risk: explanation }));
  const missingEvidence = [];
  if (!organizations.length) missingEvidence.push('The name of the organization the sender claims to represent.');
  if (!emailDomains.length) missingEvidence.push('An independently verifiable official contact or sender address.');
  if (evidence.length === 1) missingEvidence.push('A second relevant item to compare, such as a message or document.');
  const hasContext = facts.length > 0 || redFlags.length > 0 || contradictions.length > 0 ||
    response.scamType !== 'unknown' && evidence.some(({ extractedText }) => extractedText.trim().length >= 40);
  const riskBreakdown = Object.fromEntries(riskAreas.map((area) => [area,
    hasContext ? Math.min(100, [...hits[area].values()].reduce((sum, value) => sum + value, 0)) : null]));
  const sorted = Object.values(riskBreakdown).filter(Number.isFinite).sort((a, b) => b - a);
  const riskIndex = sorted.length ? Math.min(100, Math.round(sorted[0] + sorted[1] / 3 + sorted[2] / 6)) : null;
  const verdict = riskIndex === null ? 'insufficient_evidence' : riskIndex >= 64 ? 'high_risk' :
    riskIndex >= 30 ? 'suspicious' : 'low_observed_risk';
  let summary = 'The available evidence is too limited to assess the contact.';
  if (riskIndex !== null) {
    summary = redFlags.length || contradictions.length
      ? 'The investigation found ' + redFlags.length + ' warning sign(s) and ' + contradictions.length +
        ' cross-evidence discrepancy(ies). Confirm the sender independently.'
      : 'The submitted evidence shows few warning signs. The sender’s identity still needs independent confirmation.';
  }
  const textSignals = datasets.assessText(channel, evidence);
  for (const finding of textSignals.findings) {
    redFlags.push({
      id: 'flag_' + (redFlags.length + 1), kind: finding.kind + '_text_signal', title: finding.label,
      severity: 'low', advisory: true, evidenceId: finding.evidenceId,
      excerpt: byId.get(finding.evidenceId).extractedText.slice(0, 180),
      explanation: finding.explanation, source: finding.source
    });
  }
  if (textSignals.findings.length) limitations.push('Text matches from historical training data are advisory and do not change the risk index.');

  const verificationSteps = [
    'Find the organization’s official website independently. Use its published contact details.',
    ...(response.scamType === 'recruitment_fraud' ? ['Ask official HR to confirm the vacancy, recruiter and offer terms.'] : []),
    ...new Set(contradictions.map(({ verificationStep }) => verificationStep).filter(Boolean))
  ];
  const safetyActions = [
    ...(paymentFlags.length ? ['Pause before paying. Verify the request using an official contact.'] : []),
    ...(dataExposure.length ? ['Keep verification codes, passwords, banking information and identity documents private.'] : []),
    ...(urlChecks.length ? ['Avoid opening links from an unverified sender. Find the official website independently.'] : []),
    'Verify the sender through contact details you find independently.'
  ];
  const entities = [...entityIndex.values()];
  const groundingSources = verification?.sources || [];
  if (!groundingSources.length) limitations.push(groundingFailed
    ? 'Independent organization search was unavailable.' : 'No independent organization search citation was available.');
  const insights = buildCaseInsights({ evidence, facts, organizations, emails: emailDomains, urlChecks,
    flags: redFlags, contradictions, scamType: response.scamType });
  const sources = [...new Map([...groundingSources,
    ...insights.officialWebsites.map(({ source }) => source),
    ...urlChecks.flatMap(({ reputation }) => reputation.source ? [reputation.source] : []),
    ...textSignals.findings.map(({ source }) => source)
  ].map((source) => [source.url, source])).values()];
  return {
    caseId: 'case_' + randomUUID(), summary, scamType: response.scamType, verdict, riskIndex, riskBreakdown,
    evidence, entities, redFlags, contradictions, claims, verificationPassport: passport,
    graph: buildGraph(evidence, entities, redFlags),
    fraudCourt: {
      investigator: { findings: [...redFlags.map(({ title, evidenceId }) => title + ' (' + evidenceId + ')'),
        ...contradictions.map(({ field, evidenceA, evidenceB }) => field + ' differs (' + evidenceA + ', ' + evidenceB + ')')] },
      defender: { findings: response.defense.filter(({ evidenceId }) => byId.get(evidenceId)?.extractedText)
        .map(({ evidenceId, explanation }) => evidenceId + ': ' + explanation) },
      judge: { verdict, reasoning: summary, unresolvedClaims: claims.filter(({ status }) => status === 'unverified').map(({ claim }) => claim),
        considerations: response.judge.balance.filter(({ evidenceIds }) =>
          evidenceIds.every((id) => byId.get(id)?.extractedText)),
        recommendedActions: verificationSteps }
    },
    financialExposure: { currency: 'INR', amount, requests }, dataExposure, missingEvidence,
    counterfactuals: [
      'Official confirmation of the sender’s role would reduce identity uncertainty.',
      ...(paymentFlags.length ? ['An official, independently confirmed fee policy would clarify the payment request.'] : []),
      ...(contradictions.length ? ['Matching terms received through an official contact would help resolve the discrepancies.'] : [])
    ],
    verificationSteps, safetyActions, limitations, sources, urlChecks, emailDomains, upiChecks, qrCodes: qr.codes,
    datasetSignals: { text: textSignals }, insights,
    requestedActions: [...new Set(redFlags.map(({ kind }) => kind).filter((kind) => rules[kind]))],
    meta: { demo: false, verificationMode: groundingSources.length ? 'grounded' : 'limited',
      completedModules: ['evidence_extraction', 'deterministic_url_checks', 'contradictions', 'risk_assessment',
        'verification_passport', 'evidence_graph', 'fraud_court', 'exposure_analysis', 'upi_syntax',
        'evidence_reliability', 'verification_questions',
        ...(insights.recruitmentChecks.length ? ['recruitment_journey', 'recruitment_process'] : []),
        ...(insights.officialWebsites.length ? ['official_website_finder'] : []),
        ...(insights.officialContacts.length ? ['official_contact_comparison'] : []),
        ...(['completed', 'partial'].includes(qr.state) ? ['qr_decoding'] : []),
        ...(groundingSources.length ? ['independent_search'] : []),
        ...(checkedReputation ? ['phishtank_reputation'] : []),
        ...(textSignals.status === 'checked' ? [textSignals.kind + '_text_signal'] : [])],
      unavailableModules: [...(groundingSources.length ? [] : ['independent_search']),
        ...(response.mediaTranscriptionUnavailable ? ['media_transcription'] : []),
        ...(urlChecks.length && !checkedReputation ? ['phishtank_reputation'] : []),
        ...(textSignals.status === 'unavailable' ? [textSignals.kind + '_text_signal'] : []),
        ...(['unavailable', 'partial'].includes(qr.state) ? ['qr_decoding'] : []), 'campaign_matching'] }
  };
}
