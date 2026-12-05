import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { inspectUrl } from './url.js';

const script = fileURLToPath(new URL('../python-engine/qr_analyzer.py', import.meta.url));

export function inspectUpi(value) {
  let identifier = value;
  if (/^upi:/i.test(value)) {
    try {
      const uri = new URL(value);
      if (uri.protocol !== 'upi:' || uri.hostname !== 'pay' || uri.username || uri.password ||
          uri.port || !['', '/'].includes(uri.pathname)) return null;
      const addresses = uri.searchParams.getAll('pa');
      if (addresses.length !== 1) return null;
      identifier = addresses[0];
    } catch { return null; }
  }
  if (!/^[a-z0-9._-]{2,100}@[a-z0-9]{2,32}$/i.test(identifier)) return null;
  return { identifier, status: 'unverified',
    explanation: 'This resembles a UPI handle. The account owner and payment request remain unverified.' };
}

function decodeImage(executable, media) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, [script], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    let output = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('QR decoding exceeded the time limit.'));
    }, 4000);
    child.stdout.setEncoding('utf8').on('data', (chunk) => {
      output += chunk;
      if (output.length > 28000) child.kill();
    });
    child.stdin.on('error', () => {});
    child.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      try {
        if (code !== 0) throw new Error('QR decoding was unavailable for this image.');
        const { payload } = JSON.parse(output);
        resolve(typeof payload === 'string' ? payload : null);
      } catch (error) {
        reject(error);
      }
    });
    child.stdin.end(Buffer.from(media.data, 'base64'));
  });
}

export async function inspectImageCodes(items, executable = process.env.PYTHON_EXECUTABLE) {
  const images = items.filter(({ type }) => type === 'image');
  if (!images.length) return { state: 'not_applicable', codes: [] };
  if (!executable) return { state: 'unavailable', codes: [] };
  let failed = false;
  const codes = [];
  for (const { id, media } of images) {
    let payload;
    try { payload = await decodeImage(executable, media); }
    catch { failed = true; continue; }
    if (!payload) continue;
    if (/^https?:\/\//i.test(payload)) {
      try {
        codes.push({ evidenceId: id, type: 'url', payload, inspection: inspectUrl(payload) });
        continue;
      } catch { /* Keep unusual payloads as inert text. */ }
    }
    const upi = /^upi:/i.test(payload) ? inspectUpi(payload) : null;
    codes.push({ evidenceId: id, type: upi ? 'upi' : 'text', payload, inspection: upi });
  }
  return { state: failed ? 'partial' : 'completed', codes };
}
