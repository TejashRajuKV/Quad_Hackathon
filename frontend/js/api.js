const base = (document.querySelector('meta[name="api-base"]')?.content ?? '').trim().replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(message, { code = 'REQUEST_FAILED', retryable = false, status = 0 } = {}) {
    super(message);
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

async function readInvestigationStream(response, onProgress) {
  if (!response.body) return null;
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  let result = null;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return result;
      buffer += value;
      let newline;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (!line) continue;
        const event = JSON.parse(line);
        if (event.type === 'progress' && !result) onProgress(event.stage);
        if (event.type === 'result') result = event;
      }
    }
  } finally {
    reader.releaseLock();
  }
}

async function request(path, { body, method = 'POST', timeout = 90000, onProgress } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const json = body !== undefined && !(body instanceof FormData);
  const headers = {};
  if (json) headers['Content-Type'] = 'application/json';
  if (onProgress) headers.Accept = 'application/x-ndjson';

  try {
    const response = await fetch(`${base}/api/${path}`, {
      method, body: json ? JSON.stringify(body) : body, signal: controller.signal,
      cache: 'no-store', headers,
    });
    const streaming = onProgress && response.headers.get('Content-Type')?.startsWith('application/x-ndjson');
    const payload = await (streaming ? readInvestigationStream(response, onProgress) : response.json()).catch(() => null);
    if (!response.ok || payload?.success === false) {
      throw new ApiError(payload?.error?.message || `The service could not complete this request (HTTP ${response.status}).`, {
        code: payload?.error?.code, status: payload?.status ?? response.status,
        retryable: payload?.error?.retryable ?? (response.status >= 500 || response.status === 429),
      });
    }
    if (path === 'health' && payload?.status === 'ok') return payload;
    if (payload?.success !== true || !payload.data || typeof payload.data !== 'object' || Array.isArray(payload.data)) {
      throw new ApiError('The service returned an unexpected response. Please try again.', { retryable: true });
    }
    return payload.data;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    const message = controller.signal.aborted
      ? 'The service took too long to respond. Please try again.'
      : 'Could not reach the investigation service. Check your connection and try again.';
    throw new ApiError(message, { retryable: true });
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  health: () => request('health', { method: 'GET', timeout: 10000 }),
  analyze({ channel, text, url, files }, onProgress) {
    const body = new FormData();
    body.append('channel', channel);
    if (text) body.append('text', text);
    if (url) body.append('url', url);
    for (const file of files) body.append('files', file);
    return request('analyze', { body, onProgress, timeout: 180000 });
  },
  checkUrl: url => request('check-url', { body: { url }, timeout: 15000 }),
  assistant: (question, caseContext) => request('assistant', { body: { question, caseContext } }),
  report: (reportType, caseContext) => request('report', { body: { reportType, caseContext } }),
  async sample(id) {
    const { sampleResult } = await import('../fixtures/examples.js');
    return sampleResult(id);
  },
};
