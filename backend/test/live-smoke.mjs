import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const base = new URL(process.argv[2] ?? 'http://localhost:3000/');
const origin = base.origin;
const request = (path, options) => fetch(new URL(path, origin), {
  signal: AbortSignal.timeout(150000), ...options
});
const page = await request('/');
assert.equal(page.ok, true);
assert.match(await page.text(), /First Contact Check/);
assert.equal((await request('/api/health').then(response => response.json())).status, 'ok');

const marker = 'Synthetic integration check ' + randomUUID();
const text = marker + '. Example Vacancy offers 12 LPA for a junior role and requests a registration fee before an interview.';
const attachment = 'Fictional offer for the same junior role at Example Vacancy. Salary: 8 LPA.';
const form = new FormData();
form.set('channel', 'email');
form.set('text', text);
form.append('files', new Blob([attachment], { type: 'text/plain' }), 'synthetic-offer.txt');
const response = await request('/api/analyze', { method: 'POST', body: form });
const payload = await response.json();
if (!response.ok || !payload.success) {
  throw new Error('Live analysis failed (HTTP ' + response.status + ', ' + (payload.error?.code ?? 'unknown') + ').');
}
const { data } = payload;
assert.equal(data.meta.demo, false);
assert.equal(data.evidence.find(item => item.name === 'Pasted message')?.extractedText, text);
assert.equal(data.evidence.find(item => item.name === 'synthetic-offer.txt')?.extractedText, attachment);
assert.ok(['low_observed_risk', 'suspicious', 'high_risk', 'insufficient_evidence'].includes(data.verdict));
const ids = new Set(data.evidence.map(item => item.id));
assert.ok(data.redFlags.every(flag => ids.has(flag.evidenceId)));
assert.ok(data.contradictions.every(item => ids.has(item.evidenceA) && ids.has(item.evidenceB)));
console.log('Live provider analysis passed using generated text and a synthetic attachment.');
