import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { parseWebUrl } from './url.js';

const day = 24 * 60 * 60 * 1000;
const models = {
  emscad: { label: 'Job-ad wording resembles patterns in fraudulent postings',
    source: { title: 'EMSCAD research dataset', url: 'https://doi.org/10.3390/fi9010006' },
    explanation: 'The job-ad text matched patterns learned from historical postings. Confirm the vacancy and employer independently.' },
  sms: { label: 'Text resembles previously labeled SMS spam',
    source: { title: 'UCI SMS Spam Collection', url: 'https://doi.org/10.24432/C5CC84' },
    explanation: 'The wording resembles messages labeled spam. Verify the sender and any requested action independently.' }
};

function looksLikeJobAd(text) {
  return text.length >= 180 && /\b(?:vacancy|job\s+title|hiring|internship)\b/i.test(text) &&
    /\b(?:responsibilities|requirements|qualifications|benefits)\s*:/i.test(text);
}

function readArtifact(path, limit) {
  if (!path || !existsSync(path)) return null;
  try {
    if (statSync(path).size > limit) throw new Error();
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    console.warn('A dataset artifact could not be loaded. Investigations will continue without it.');
    return null;
  }
}

export function urlHash(value) {
  try {
    // The feed stores full URLs. Scheme-less user input defaults to HTTPS in the URL inspector.
    const url = parseWebUrl(value);
    if (url.username || url.password) return null;
    url.hash = '';
    return createHash('sha256').update(url.href).digest('hex');
  } catch {
    return null;
  }
}

export function createDatasetSignals({
  reputation = readArtifact(process.env.PHISHTANK_INDEX || new URL('./.datasets/phishtank.json', import.meta.url), 48 * 1024 ** 2),
  emscad = readArtifact(process.env.EMSCAD_MODEL || new URL('./.datasets/emscad-model.json', import.meta.url), 2 * 1024 ** 2),
  sms = readArtifact(process.env.SMS_SPAM_MODEL || new URL('./.datasets/sms-model.json', import.meta.url), 2 * 1024 ** 2),
  now = Date.now
} = {}) {
  const snapshotAt = Date.parse(reputation?.retrievedAt);
  const index = reputation?.version === 1 && Number.isFinite(snapshotAt) &&
    reputation.entries && typeof reputation.entries === 'object' && !Array.isArray(reputation.entries)
    ? new Map(Object.entries(reputation.entries)) : null;
  const textModels = {};
  for (const [kind, model] of Object.entries({ emscad, sms })) {
    if (model?.version !== 1 || model.kind !== kind || !Number.isFinite(model.threshold) ||
        !Number.isSafeInteger(model.minimum) || model.minimum < 1 || !model.weights ||
        typeof model.weights !== 'object' || Array.isArray(model.weights)) continue;
    textModels[kind] = { ...model, weights: new Map(Object.entries(model.weights)
      .filter(([word, value]) => /^[a-z]{3,24}$/.test(word) && Number.isFinite(value))) };
  }

  return {
    checkUrl(value) {
      if (!index || snapshotAt > now() || now() - snapshotAt > day * 2) return { status: 'unavailable' };
      const id = index.get(urlHash(value));
      if (!/^[1-9]\d{0,15}$/.test(String(id))) {
        return { status: 'no_match', snapshotAt: reputation.retrievedAt };
      }
      return { status: 'confirmed_match', snapshotAt: reputation.retrievedAt,
        source: { title: 'PhishTank verified report #' + id, url: 'https://phishtank.org/phish_detail.php?phish_id=' + id } };
    },
    assessText(channel, evidence) {
      const text = evidence.filter(({ type, extractedText }) => ['text', 'image'].includes(type) && extractedText);
      const jobAds = channel === 'advertisement' ? text : text.filter(({ extractedText }) => looksLikeJobAd(extractedText));
      const kind = channel === 'sms' ? 'sms' : channel === 'advertisement' || jobAds.length ? 'emscad' : null;
      if (!kind) return { status: 'not_applicable', findings: [] };
      const model = textModels[kind];
      if (!model) return { status: 'unavailable', kind, findings: [] };
      let assessed = 0;
      const findings = [];
      for (const { id, extractedText } of kind === 'sms' ? text : jobAds) {
        if (kind === 'sms' && extractedText.length > 500) continue;
        const cleaned = extractedText.slice(0, 30000).replace(/https?:\/\/\S+|www\.\S+|[\w.+-]+@[\w.-]+\.\w+/gi, ' ');
        const words = [...new Set(cleaned.toLowerCase().match(/\b[a-z]{3,24}\b/g) || [])].sort();
        const values = words.flatMap((word) => model.weights.has(word) ? [model.weights.get(word)] : []);
        if (values.length < model.minimum) continue;
        assessed++;
        const score = values.reduce((sum, value) => sum + value, 0) / values.length;
        if (score >= model.threshold) findings.push({ kind, evidenceId: id, ...models[kind] });
      }
      return { status: assessed ? 'checked' : 'insufficient_text', kind, findings };
    }
  };
}

export function inspectReputation(result, url, datasets) {
  const reputation = datasets.checkUrl(url);
  if (reputation.status !== 'confirmed_match') return { ...result, reputation };
  return {
    ...result, verdict: 'suspicious', reputation,
    indicators: [...result.indicators, { code: 'phishtank_confirmed_match', severity: 'high',
      explanation: 'This exact URL appears in the downloaded PhishTank verified phishing feed.' }]
  };
}
