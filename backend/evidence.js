import { extname, basename } from 'node:path';
import { invalid, tooLarge } from './errors.js';

export const MB = 1024 ** 2;
export const MAX_BYTES = 14 * MB;
export const MAX_FILES = 5;
const dec = new TextDecoder('utf-8', { fatal: true });
const matches = (buffer, hex, start = 0) =>
  buffer.subarray(start, start + hex.length / 2).toString('hex') === hex;
const ascii = (buffer, start, end) => buffer.toString('ascii', start, end);

function mediaType(buffer, extension) {
  if (extension === '.pdf' && ascii(buffer, 0, 5) === '%PDF-') return 'application/pdf';
  if (extension === '.png' && matches(buffer, '89504e470d0a1a0a')) return 'image/png';
  if (['.jpg', '.jpeg'].includes(extension) && matches(buffer, 'ffd8ff')) return 'image/jpeg';
  if (extension === '.webp' && ascii(buffer, 0, 4) === 'RIFF' &&
      ascii(buffer, 8, 12) === 'WEBP') return 'image/webp';
  if (extension === '.wav' && ascii(buffer, 0, 4) === 'RIFF' &&
      ascii(buffer, 8, 12) === 'WAVE') return 'audio/wav';
  if (extension === '.mp3' && (ascii(buffer, 0, 3) === 'ID3' ||
      (buffer[0] === 255 && (buffer[1] & 224) === 224))) return 'audio/mpeg';
  if (['.m4a', '.mp4'].includes(extension) && ascii(buffer, 4, 8) === 'ftyp' &&
      ['M4A ', 'M4B '].includes(ascii(buffer, 8, 12))) return 'audio/mp4';
  return null;
}

export function prepareEvidence(input, files) {
  if (files.reduce((size, file) => size + file.size, 0) > MAX_BYTES) throw tooLarge();
  const items = [];
  const add = (type, name, extractedText, media) =>
    items.push({ id: 'e' + (items.length + 1), type, name, extractedText, media });

  if (input.text) add('text', 'Pasted message', input.text);
  if (input.url) add('url', 'Submitted URL', input.url);
  for (const file of files) {
    const name = basename(file.originalname.replaceAll('\\', '/'))
      .replace(/[\p{Cc}\p{Cf}]/gu, '').slice(0, 160) || 'Evidence';
    const extension = extname(name).toLowerCase();
    if (extension === '.txt') {
      let text;
      try {
        text = dec.decode(file.buffer).trim();
      } catch {
        throw invalid('Text uploads must use UTF-8.');
      }
      if (!text || text.includes('\0') || text.length > 60000) {
        throw invalid('Text uploads must contain 1 to 60,000 characters of plain text.');
      }
      add('text', name, text);
      continue;
    }
    const mimeType = mediaType(file.buffer, extension);
    if (!mimeType) throw invalid('Upload a supported PNG, JPEG, WebP, PDF, TXT, WAV, MP3 or M4A file.');
    add(mimeType === 'application/pdf' ? 'pdf' : mimeType.split('/')[0], name, '',
      { mimeType, data: file.buffer.toString('base64') });
  }
  if (!items.length) throw invalid('Provide a message, a URL or an evidence file.');
  return items;
}
