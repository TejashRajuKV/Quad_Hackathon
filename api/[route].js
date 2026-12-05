import { createApp } from '../backend/server.js';

export default createApp({
  frontendDirectory: null,
  proxyHops: 1,
  maxUploadBytes: 4 * 1024 ** 2,
  maxRequestBytes: 4_480_000
});
