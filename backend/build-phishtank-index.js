import { readFileSync, writeFileSync, renameSync, statSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { urlHash } from './dataset-signals.js';

const [input, output, retrievedAt] = process.argv.slice(2);
if (!input || !output || !Number.isFinite(Date.parse(retrievedAt))) {
  throw new Error('Usage: node build-phishtank-index.js <official JSON or JSON.gz> <index.json> <snapshot retrieval time in ISO format>');
}
const maxBytes = 128 * 1024 ** 2;
if (statSync(input).size > maxBytes) throw new Error('Feed is too large.');
const raw = readFileSync(input);
const feed = JSON.parse(input.endsWith('.gz') ? gunzipSync(raw, { maxOutputLength: maxBytes }) : raw);
if (!Array.isArray(feed)) throw new Error('Expected a PhishTank JSON feed.');
const entries = Object.create(null);
for (const row of feed) {
  if (row?.verified !== 'yes' || row.online !== 'yes' || !/^[1-9]\d{0,15}$/.test(String(row.phish_id)) ||
      typeof row.url !== 'string' || !/^https?:\/\//i.test(row.url)) continue;
  const key = urlHash(row.url);
  if (key) entries[key] = String(row.phish_id);
}
if (!Object.keys(entries).length) throw new Error('No verified and online URLs found.');
writeFileSync(output + '.tmp', JSON.stringify({ version: 1, retrievedAt: new Date(retrievedAt).toISOString(), entries }));
renameSync(output + '.tmp', output);
console.log('Indexed ' + Object.keys(entries).length + ' verified URLs.');
