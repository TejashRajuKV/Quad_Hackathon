import express from 'express';
import multer from 'multer';
import { z } from 'zod';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { ApiError, invalid, tooLarge } from './errors.js';
import { MAX_BYTES, MAX_FILES, MB, prepareEvidence } from './evidence.js';
import { createGemini } from './gemini.js';
import { investigate } from './investigation.js';
import { inspectUrl, parseWebUrl } from './url.js';
import { makeReport, reportRequest } from './reports.js';
import { createDatasetSignals, inspectReputation } from './dataset-signals.js';

const channels = new Map([
  ['phone call', 'phone_call'], ['phone', 'phone_call'], ['call', 'phone_call'],
  ['sms', 'sms'], ['whatsapp', 'whatsapp'], ['email', 'email'], ['website', 'website'],
  ['advertisement', 'advertisement'], ['ad', 'advertisement'], ['video call', 'video_call']
]);
const uploadInput = z.strictObject({
  channel: z.string().trim().min(1).max(40),
  text: z.string().trim().max(60000).optional(),
  url: z.string().trim().max(4096).optional()
});
const urlInput = z.strictObject({
  url: z.string().trim().min(1).max(4096),
  displayedUrl: z.string().trim().min(1).max(4096).optional()
});
const assistantInput = z.strictObject({
  question: z.string().trim().min(1).max(1200),
  caseContext: z.record(z.string(), z.unknown())
});

const publicFrontendPath = /^(?:\/|\/index\.html|\/[a-z-]+\.css|\/assets\/[a-z0-9-]+\.(?:webp|png|jpg|jpeg|svg)|\/js\/[a-z-]+\.js|\/fixtures\/examples\.js)$/;
const frontendPolicy = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:", "media-src 'self' blob:", "connect-src 'self'",
  "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'self'"
].join('; ');

function validated(schema, value) {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw invalid('Check the request fields and size limits.');
  return parsed.data;
}

function errorResponse(error, limitError = tooLarge) {
  let failure = error;
  if (error instanceof multer.MulterError) {
    failure = error.code === 'LIMIT_UNEXPECTED_FILE' && error.field !== 'files'
      ? invalid('Use the files field for uploads.') : limitError();
  } else if (error.status === 413 && !(error instanceof ApiError)) {
    failure = limitError();
  } else if (!(error instanceof ApiError) && (error.status === 400 || error.status === 415 ||
      /^(?:Multipart:|Malformed part header|Unexpected end of (?:form|file))/.test(error.message))) {
    failure = invalid('The request could not be read. Check the content type and body.');
  } else if (!(error instanceof ApiError)) {
    failure = new ApiError(500, 'ANALYSIS_FAILED', 'The request could not be completed.', true);
  }
  return { status: failure.status, body: { success: false,
    error: { code: failure.code, message: failure.message, retryable: failure.retryable } } };
}

function uploadMiddleware(maxUploadBytes, limitError) {
  const byteCount = Symbol('uploadBytes');
  const storage = {
    _handleFile(req, file, callback) {
      let completed = false;
      const chunks = [];
      function finish(error, fileInfo) {
        if (completed) return;
        completed = true;
        callback(error, fileInfo);
      }
      file.stream.on('data', (chunk) => {
        if (completed) return;
        req[byteCount] = (req[byteCount] || 0) + chunk.length;
        if (req[byteCount] > maxUploadBytes) {
          chunks.length = 0;
          finish(limitError());
          return;
        }
        chunks.push(chunk);
      });
      file.stream.once('error', finish);
      file.stream.once('end', () => {
        if (completed) return;
        const buffer = Buffer.concat(chunks);
        finish(null, { buffer, size: buffer.length });
      });
    },
    _removeFile(_req, file, done) {
      delete file.buffer;
      done();
    }
  };
  return multer({
    storage,
    limits: { files: MAX_FILES, fileSize: Math.min(10 * MB, maxUploadBytes), fields: 3, fieldNameSize: 20,
      fieldSize: 240000, parts: 9, headerPairs: 100 }
  }).array('files', MAX_FILES);
}

function limiter({ budget, windowMs }) {
  const clients = new Map();
  let nextCleanup = 0;
  return (req, res, next) => {
    const now = Date.now();
    if (now >= nextCleanup) {
      for (const [key, entry] of clients) if (entry.reset <= now) clients.delete(key);
      nextCleanup = now + windowMs;
    }
    const key = req.ip;
    let entry = clients.get(key);
    if (!entry || entry.reset <= now) {
      if (!clients.has(key) && clients.size >= 10000) {
        return next(new ApiError(503, 'SERVICE_BUSY', 'The service is busy. Try again shortly.', true));
      }
      entry = { count: 0, reset: now + windowMs };
      clients.set(key, entry);
    }
    if (++entry.count > budget) {
      res.set('Retry-After', String(Math.ceil((entry.reset - now) / 1000)));
      return next(new ApiError(429, 'RATE_LIMITED', 'Too many requests. Try again shortly.', true));
    }
    next();
  };
}

export function createApp({
  gemini = createGemini(),
  datasets = createDatasetSignals(),
  frontendDirectory = process.env.SERVE_FRONTEND === 'true'
    ? fileURLToPath(new URL('../frontend/', import.meta.url)) : null,
  maxUploadBytes = MAX_BYTES,
  maxRequestBytes = maxUploadBytes + MB,
  corsOrigins = (process.env.CORS_ORIGINS || '').split(',').map((origin) => origin.trim()).filter(Boolean),
  proxyHops = Number(process.env.TRUST_PROXY_HOPS || 0)
} = {}) {
  const app = express();
  const limitError = maxUploadBytes === MAX_BYTES ? tooLarge : () => new ApiError(413, 'UPLOAD_TOO_LARGE',
    `Use up to five files, with a combined size of ${maxUploadBytes / MB} MB on this deployment.`);
  const upload = uploadMiddleware(maxUploadBytes, limitError);
  const json = express.json({ limit: '384kb', inflate: false });
  const generalRateLimit = limiter({ budget: 60, windowMs: 60000 });
  const aiRateLimit = limiter({ budget: 6, windowMs: 60000 });
  let activeAi = 0;
  let activeUploads = 0;
  function reserveUpload(_req, res, next) {
    if (activeUploads >= 4) return next(new ApiError(503, 'SERVICE_BUSY', 'Too many investigations are in progress.', true));
    activeUploads++;
    function release() {
      res.off('close', release);
      res.off('finish', release);
      activeUploads--;
    }
    res.once('close', release);
    res.once('finish', release);
    next();
  }
  async function useAi(fn) {
    if (activeAi >= 4) throw new ApiError(503, 'SERVICE_BUSY', 'Too many investigations are in progress.', true);
    activeAi++;
    try { return await fn(); } finally { activeAi--; }
  }

  app.disable('x-powered-by');
  if (Number.isInteger(proxyHops) && proxyHops > 0) app.set('trust proxy', proxyHops);
  app.use('/api', (req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    const origin = req.get('Origin');
    if (origin) {
      res.vary('Origin');
      const sameOrigin = origin === req.protocol + '://' + req.get('host');
      if (!sameOrigin && !corsOrigins.includes(origin)) {
        return next(new ApiError(403, 'ORIGIN_NOT_ALLOWED', 'This frontend origin is not allowed.'));
      }
      res.set({
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Accept, Content-Type',
        'Access-Control-Expose-Headers': 'Retry-After',
        'Access-Control-Max-Age': '600'
      });
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'first-contact-check', version: '1.0.0' }));
  app.use('/api', generalRateLimit);

  app.post('/api/analyze', aiRateLimit, (req, _res, next) => {
    if (!req.is('multipart/form-data')) return next(invalid('Send the investigation as multipart/form-data.'));
    if (Number(req.get('Content-Length')) > maxRequestBytes) return next(limitError());
    next();
  }, reserveUpload, upload, async (req, res) => {
    const input = validated(uploadInput, req.body);
    const channel = channels.get(input.channel.toLowerCase().replace(/[_-]/g, ' '));
    if (!channel) throw invalid('Select a supported communication channel.');
    if (input.url) parseWebUrl(input.url);
    const evidence = prepareEvidence(input, req.files);
    for (const file of req.files) delete file.buffer;
    const streaming = req.get('Accept')?.split(',').some((value) => value.trim() === 'application/x-ndjson');
    await useAi(async () => {
      if (!streaming) {
        const data = await investigate(channel, evidence, gemini, datasets);
        res.json({ success: true, data });
        return;
      }
      res.set({ 'Content-Type': 'application/x-ndjson; charset=utf-8', 'X-Accel-Buffering': 'no' });
      const write = (value) => { if (!res.destroyed) res.write(JSON.stringify(value) + '\n'); };
      write({ type: 'progress', stage: 'reviewing_submissions' });
      try {
        const data = await investigate(channel, evidence, gemini, datasets,
          (stage) => write({ type: 'progress', stage }));
        write({ type: 'result', success: true, data });
      } catch (error) {
        const { status, body } = errorResponse(error);
        write({ type: 'result', status, ...body });
      } finally {
        if (!res.destroyed) res.end();
      }
    });
  });

  app.post('/api/check-url', json, (req, res) => {
    const { url, displayedUrl } = validated(urlInput, req.body);
    res.json({ success: true, data: inspectReputation(inspectUrl(url, displayedUrl), url, datasets) });
  });
  app.post('/api/assistant', aiRateLimit, json, async (req, res) => {
    const { question, caseContext } = validated(assistantInput, req.body);
    const evidence = Array.isArray(caseContext.evidence) ? caseContext.evidence.slice(0, 7) : [];
    const context = evidence.filter((item) => typeof item?.extractedText === 'string')
      .map(({ id, extractedText }) => ({
        id: typeof id === 'string' && /^e[1-7]$/.test(id) ? id : null,
        text: extractedText.slice(0, 3600)
      }));
    res.json({ success: true, data: await useAi(() => gemini.answer(question, context)) });
  });
  app.post('/api/report', json, (req, res) => {
    res.json({ success: true, data: makeReport(validated(reportRequest, req.body)) });
  });
  app.use('/api', (_req, _res, next) => next(new ApiError(404, 'NOT_FOUND', 'API endpoint not found.')));
  if (frontendDirectory) {
    const frontend = express.static(frontendDirectory, {
      setHeaders(res) {
        res.setHeader('Content-Security-Policy', frontendPolicy);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Referrer-Policy', 'no-referrer');
      }
    });
    app.use((req, res, next) => {
      if (!publicFrontendPath.test(req.path)) return next();
      frontend(req, res, next);
    });
  }

  app.use((error, _req, res, _next) => {
    const failure = errorResponse(error, limitError);
    res.status(failure.status).json(failure.body);
  });
  return app;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const envPath = fileURLToPath(new URL('./.env', import.meta.url));
  if (existsSync(envPath)) {
    const localKey = process.env.NODE_ENV === 'production'
      ? null : parseEnv(readFileSync(envPath, 'utf8')).GEMINI_API_KEY;
    process.loadEnvFile(envPath);
    if (localKey?.trim() && process.env.NODE_ENV !== 'production') process.env.GEMINI_API_KEY = localKey;
  }
  const port = Number(process.env.PORT || 3000);
  const server = createApp().listen(port, () => console.log('First Contact Check API listening on port ' + server.address().port));
  server.requestTimeout = 30000;
  server.headersTimeout = 15000;
}
