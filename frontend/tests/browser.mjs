import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { access, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createApp } from '../../backend/server.js';
import { createGemini } from '../../backend/gemini.js';

const chrome = process.env.CHROME_PATH ?? (process.platform === 'win32'
  ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/usr/bin/chromium');
await access(chrome);
const temporaryRoot = await realpath(tmpdir());
const profile = await mkdtemp(join(temporaryRoot, 'fcc-browser-'));
let attempts = 0;
let submitted;
let asked;
const testMessage = 'Browser test <img src=x onerror=alert(1)> Example Company. Salary: 12 LPA. Pay the registration fee of ₹2,999.';
const lowerSalary = 'Salary: 8 LPA.';
const paymentQuote = 'Pay the registration fee of ₹2,999.';
const makeCandidate = (output) => Response.json({ candidates: [{ finishReason: 'STOP',
  content: { parts: [{ text: JSON.stringify(output) }] } }] });
const gemini = createGemini({ apiKey: 'integration-only', search: false, fetcher: async (_url, options) => {
  const request = JSON.parse(options.body);
  const parts = request.contents[0].parts;
  if (request.generationConfig.responseJsonSchema.properties.answer) {
    asked = JSON.parse(parts[0].text);
    return makeCandidate({ answer: 'Ask the published hiring team to confirm the vacancy.' });
  }
  submitted = {
    channel: JSON.parse(parts[0].text).selectedChannel,
    items: parts.slice(1).filter(part => part.text).map(part => JSON.parse(part.text)),
    media: parts.filter(part => part.inlineData).map(part => part.inlineData)
  };
  await delay(350);
  if (++attempts === 1) return new Response(null, { status: 429 });
  return makeCandidate({
    scamType: 'recruitment_fraud',
    transcripts: [{ evidenceId: 'e4', text: 'Interview details from the uploaded screenshot.' }],
    facts: [{ evidenceId: 'e1', field: 'organization', value: 'Example Company', excerpt: 'Example Company' }],
    flags: [{ evidenceId: 'e1', kind: 'payment_request', excerpt: paymentQuote }],
    comparisons: [{ a: { evidenceId: 'e1', field: 'salary', value: '12 LPA', excerpt: 'Salary: 12 LPA.' },
      b: { evidenceId: 'e3', field: 'salary', value: '8 LPA', excerpt: lowerSalary },
      explanation: 'Two records list different salaries.', verificationStep: 'Confirm the salary through official HR.' }],
    defense: [], judge: { balance: [] }
  });
} });
const server = createApp({ gemini, frontendDirectory: fileURLToPath(new URL('../', import.meta.url)) })
  .listen(0, '127.0.0.1');
const listening = once(server, 'listening');
await listening;
const browser = spawn(chrome, ['--headless=new', '--no-first-run', '--disable-background-networking', '--disable-extensions', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
const browserEnded = once(browser, 'exit');
let browserLog = '';
browser.stderr.on('data', chunk => { browserLog = (browserLog + chunk).slice(-2000); });
let socket;

async function until(get, description) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const result = await get();
    if (result) return result;
    await delay(60);
  }
  throw new Error(`Timed out waiting for ${description}`);
}

try {
  const base = `http://127.0.0.1:${server.address().port}`;
  const home = await fetch(base);
  assert.match(home.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal((await fetch(base + '/api/health').then(response => response.json())).status, 'ok');
  for (const path of ['/tests/browser.mjs', '/README.md', '/.env', '/backend/.env', '/api/unknown']) {
    assert.equal((await fetch(base + path)).status, 404);
  }
  const debugPort = await until(async () => {
    if (browser.exitCode != null) throw new Error(`Chrome exited with ${browser.exitCode}. ${browserLog}`);
    return (await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '')).split('\n')[0].trim();
  }, 'Chrome debugging port');
  const targets = await fetch(`http://127.0.0.1:${debugPort}/json/list`).then(response => response.json());
  socket = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl);
  await once(socket, 'open');
  const pending = new Map();
  const exceptions = [];
  let nextId = 0;
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails);
    if (message.id) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    }
  });
  function cdp(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const { result, exceptionDetails } = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    assert.equal(exceptionDetails, undefined, JSON.stringify(exceptionDetails));
    return result.value;
  }
  const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const waitFor = expression => until(() => evaluate(expression), expression);
  await cdp('Runtime.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1380, height: 920, deviceScaleFactor: 1, mobile: false });
  await cdp('Page.navigate', { url: base + '/' });
  await waitFor('document.querySelectorAll("#sample-library button").length === 5');
  await waitFor('Boolean(document.querySelector(".site-intro"))');
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".site-intro")).animationName'), 'site-intro-exit');
  if (process.env.FCC_SCREENSHOT_DIR) {
    await evaluate('document.querySelector(".site-intro").getAnimations({ subtree: true }).forEach(animation => { animation.pause(); animation.currentTime = 680; })');
    const shot = await cdp('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(process.env.FCC_SCREENSHOT_DIR, 'fcc-intro.png'), Buffer.from(shot.data, 'base64'));
  }
  await click('.site-intro-skip');
  assert.equal(await evaluate('document.querySelector(".site-intro") === null && document.activeElement.matches(".hero h1")'), true);

  // Reloading the page in the same tab keeps the intro dismissed.
  const homeUrl = await evaluate('location.origin + "/"');
  async function navigateHome(suffix) {
    await cdp('Page.navigate', { url: homeUrl + suffix });
    await waitFor(`location.href === ${JSON.stringify(homeUrl + suffix)} && document.querySelectorAll("#sample-library button").length === 5`);
  }
  await navigateHome('?preview=normal');
  assert.equal(await evaluate('document.querySelector(".site-intro") === null'), true);
  await navigateHome('?intro=replay');
  await waitFor('Boolean(document.querySelector(".site-intro"))');
  await waitFor('document.querySelector(".site-intro") === null');

  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await navigateHome('?intro=replay&motion=reduce');
  assert.equal(await evaluate('document.querySelector(".site-intro") === null'), true);
  await cdp('Emulation.setEmulatedMedia', { features: [] });
  await navigateHome('?intro=replay#investigate');
  assert.equal(await evaluate('document.querySelector(".site-intro") === null && !document.getElementById("investigate-view").hidden'), true);
  await navigateHome('');

  await waitFor('document.querySelector(".hero-illustration").naturalWidth > 0');
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".hero h1 span")).display'), 'block');
  assert.equal(await evaluate('document.documentElement.scrollWidth === document.documentElement.clientWidth'), true);
  await cdp('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
  assert.equal(await evaluate('document.documentElement.scrollWidth === document.documentElement.clientWidth'), true);
  if (process.env.FCC_SCREENSHOT_DIR) {
    const shot = await cdp('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(process.env.FCC_SCREENSHOT_DIR, 'fcc-landing-mobile.png'), Buffer.from(shot.data, 'base64'));
  }
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1380, height: 920, deviceScaleFactor: 1, mobile: false });

  const trackX = () => evaluate('new DOMMatrix(getComputedStyle(document.querySelector(".channel-track")).transform).m41');
  const startX = await trackX();
  await until(async () => await trackX() > startX, 'channel texts moving right');
  await click('#channel-motion');
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".channel-track")).animationPlayState'), 'paused');
  assert.equal(await evaluate('document.querySelector("#channel-motion").getAttribute("aria-label")'), 'Play channel animation');
  await click('#channel-motion');
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".channel-track")).animationPlayState'), 'running');
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  assert.equal(await evaluate('document.querySelector(".channel-track").getAnimations().length'), 0);
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".channel-list[aria-hidden]")).display'), 'none');
  assert.equal(await evaluate('getComputedStyle(document.querySelector("#channel-motion")).display'), 'none');
  await cdp('Emulation.setEmulatedMedia', { features: [] });

  if (process.env.FCC_SCREENSHOT_DIR) {
    const shot = await cdp('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(process.env.FCC_SCREENSHOT_DIR, 'fcc-desktop.png'), Buffer.from(shot.data, 'base64'));
  }

  assert.equal(await evaluate(`(() => {
    document.querySelector('.hero [data-start-investigation]').click();
    return Boolean(document.querySelector('.investigation-wipe')) && location.hash !== '#investigate';
  })()`), true);
  await waitFor('location.hash === "#investigate" && !document.querySelector("#investigate-view").hidden');
  await waitFor('!document.querySelector(".investigation-wipe")');
  assert.equal(await evaluate('document.activeElement.closest("#investigate-view") !== null'), true);
  await evaluate('history.back()');
  await waitFor('!document.querySelector("#home-view").hidden');

  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  assert.equal(await evaluate(`(() => {
    document.querySelector('.topbar [data-start-investigation]').click();
    return location.hash === '#investigate' && !document.querySelector('.investigation-wipe');
  })()`), true);
  await waitFor('!document.querySelector("#investigate-view").hidden');
  await evaluate('history.back()');
  await waitFor('!document.querySelector("#home-view").hidden');
  await cdp('Emulation.setEmulatedMedia', { features: [] });

  for (const [width, height, mobile] of [[1535, 958, false], [1280, 1024, false], [375, 812, true]]) {
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    assert.equal(await evaluate('document.getElementById("case-story").getBoundingClientRect().top >= innerHeight - 1'), true);
  }
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1380, height: 920, deviceScaleFactor: 1, mobile: false });
  await click('.story-cue');
  await waitFor('location.hash === "#case-story" && document.activeElement.id === "case-story"');
  await waitFor('document.querySelector("#case-story").dataset.chapter === "1"');
  await waitFor('document.querySelector(".story-scene-message img").naturalWidth > 0');
  const chapter = index => evaluate(`(() => {
    const story = document.getElementById('case-story');
    const total = story.offsetHeight - story.querySelector('.story-stage').offsetHeight;
    window.scrollTo(0, scrollY + story.getBoundingClientRect().top + total * ${index} / 3);
  })()`);
  await chapter(.46);
  await waitFor('getComputedStyle(document.querySelector(".story-scene-compare")).visibility === "visible"');
  assert.equal(await evaluate(`(() => {
    const entering = document.querySelector('.story-scene-compare');
    const travel = selector => new DOMMatrix(getComputedStyle(entering.querySelector(selector)).transform).m42;
    return travel('.story-copy') > travel('.story-foreground') && travel('.story-foreground') > travel('.story-backdrop');
  })()`), true);

  await chapter(2);
  await waitFor('document.getElementById("case-story").dataset.chapter === "3"');
  assert.equal(await evaluate('document.querySelector("#story-count").textContent'), '03 / 04');
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".story-scene-fee")).visibility'), 'visible');
  assert(Math.abs(await evaluate('document.querySelector(".story-stage").getBoundingClientRect().top')) < 2);
  assert.equal(await evaluate('document.querySelectorAll(".story-scene[inert]").length'), 3);
  await click('#story-prev');
  await waitFor('document.getElementById("case-story").dataset.chapter === "2" && Number(document.querySelector(".story-scene-compare").style.getPropertyValue("--scene-offset")) < .02');
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".story-scene-compare")).visibility'), 'visible');
  if (process.env.FCC_SCREENSHOT_DIR) {
    const shot = await cdp('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(process.env.FCC_SCREENSHOT_DIR, 'fcc-parallax-desktop.png'), Buffer.from(shot.data, 'base64'));
  }
  await evaluate('document.getElementById("story-next").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }))');
  await waitFor('document.getElementById("case-story").dataset.chapter === "3"');

  await cdp('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
  await chapter(3);
  await waitFor('document.getElementById("case-story").dataset.chapter === "4"');
  assert.equal(await evaluate('document.documentElement.scrollWidth === document.documentElement.clientWidth'), true);
  assert.equal(await evaluate('document.getElementById("story-next").getAttribute("aria-disabled")'), 'true');
  assert.equal(await evaluate('document.querySelector(".story-sample").closest("[inert]") === null'), true);
  if (process.env.FCC_SCREENSHOT_DIR) {
    const shot = await cdp('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(process.env.FCC_SCREENSHOT_DIR, 'fcc-parallax-mobile.png'), Buffer.from(shot.data, 'base64'));
  }
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await waitFor('getComputedStyle(document.querySelector(".story-navigation")).display === "none"');
  assert.equal(await evaluate('[...document.querySelectorAll("[data-story-scene]")].every(scene => !scene.inert && getComputedStyle(scene).position === "relative")'), true);
  await cdp('Emulation.setEmulatedMedia', { features: [] });
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1380, height: 920, deviceScaleFactor: 1, mobile: false });

  await evaluate('window.scrollTo(0, document.documentElement.scrollHeight)');
  await waitFor('document.querySelector(".footer-landscape").naturalWidth > 0');
  assert.equal(await evaluate('document.querySelectorAll(".footer-nav a").length'), 6);
  if (process.env.FCC_SCREENSHOT_DIR) {
    const shot = await cdp('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(process.env.FCC_SCREENSHOT_DIR, 'fcc-footer-desktop.png'), Buffer.from(shot.data, 'base64'));
  }
  await cdp('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
  await evaluate('window.scrollTo(0, document.documentElement.scrollHeight)');
  assert.equal(await evaluate('document.documentElement.scrollWidth === document.documentElement.clientWidth'), true);
  if (process.env.FCC_SCREENSHOT_DIR) {
    const shot = await cdp('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(process.env.FCC_SCREENSHOT_DIR, 'fcc-footer-mobile.png'), Buffer.from(shot.data, 'base64'));
  }
  await click('.footer-nav a[href="#privacy"]');
  await waitFor('location.hash === "#privacy" && document.activeElement.id === "privacy"');
  await click('#footer-top');
  await waitFor('window.scrollY <= 1 && Boolean(document.activeElement.closest(".topbar"))');
  assert.equal(await evaluate('location.hash'), '#privacy');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1380, height: 920, deviceScaleFactor: 1, mobile: false });

  await click('#sample-library button');
  await waitFor('location.hash === "#results" && document.querySelector(".verdict-index").textContent.includes("84")');
  assert.match(await evaluate('document.querySelector(".demo-notice").textContent'), /Fictional sample/);
  await click('#tab-contradictions');
  assert.match(await evaluate('document.querySelector("#panel-contradictions").innerText'), /₹12 lakh[\s\S]*₹8 lakh/);
  await click('#tab-graph');
  await click('.graph-node:last-child');
  assert.match(await evaluate('document.querySelector(".graph-detail").innerText'), /requests payment/);
  assert.equal(await evaluate('document.querySelectorAll(".graph-sheet svg path").length'), 3);
  await evaluate('document.querySelector("#tab-graph").dispatchEvent(new KeyboardEvent("keydown", {key:"ArrowRight", bubbles:true}))');
  assert.equal(await evaluate('document.activeElement.id'), 'tab-court');
  await click('#tab-evidence');
  assert.equal(await evaluate('document.querySelector("#panel-evidence mark").textContent'), 'Send ₹2,999 as a registration fee');
  await evaluate('document.querySelector("#evidence-filter").value="pdf"; document.querySelector("#evidence-filter").dispatchEvent(new Event("change"))');
  assert.equal(await evaluate('document.querySelectorAll("#panel-evidence .excerpt").length'), 1);
  await click('#tab-identity');
  assert.match(await evaluate('document.querySelector("#panel-identity").innerText'), /Contact Verification Passport/);
  await click('#tab-journey');
  assert.match(await evaluate('document.querySelector("#panel-journey").innerText'), /Fee or payment request/);
  await click('#tab-reports');
  assert.match(await evaluate('document.querySelector("#report-summary").value'), /FICTIONAL SAMPLE/);
  assert.equal(await evaluate('document.querySelector("#panel-reports").innerText.includes("Start complaint draft")'), false);
  await cdp('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: profile });
  await click('.report-actions button:nth-child(2)');
  assert.match(await until(() => readFile(join(profile, 'fictional-case-summary.txt'), 'utf8').catch(() => ''), 'report download'), /FICTIONAL SAMPLE/);

  await cdp('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
  await click('#tab-graph');
  assert.equal(await evaluate('document.documentElement.scrollWidth === document.documentElement.clientWidth'), true);
  await click('#new-investigation');
  await waitFor('location.hash === "#investigate" && !document.querySelector("#investigate-view").hidden');
  if (process.env.FCC_SCREENSHOT_DIR) {
    const shot = await cdp('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(process.env.FCC_SCREENSHOT_DIR, 'fcc-mobile.png'), Buffer.from(shot.data, 'base64'));
  }
  await click('#analyse');
  assert.match(await evaluate('document.querySelector("#form-error").textContent'), /Choose the channel/);
  await evaluate(`
    const filesForTest = new DataTransfer();
    filesForTest.items.add(new File(['first'], 'one.txt', { type: 'text/plain' }));
    filesForTest.items.add(new File([${JSON.stringify(lowerSalary)}], 'two.txt', { type: 'text/plain' }));
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jrbkAAAAASUVORK5CYII='), value => value.charCodeAt(0));
    filesForTest.items.add(new File([png], 'interview.png', { type: 'image/png' }));
    filesForTest.items.add(new File(['rejected'], 'invalid.exe'));
    document.querySelector('#drop-zone').dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: filesForTest }));
  `);
  assert.equal(await evaluate('document.querySelectorAll("#file-list li").length'), 3);
  assert.match(await evaluate('document.querySelector("#file-error").textContent'), /invalid.exe/);
  await click('#file-list li button');
  assert.equal(await evaluate('document.querySelector("#preview-dialog").open'), true);
  await click('#preview-dialog button');
  await click('#file-list li .remove-file');
  await evaluate(`document.querySelector("#channel").value="email"; document.querySelector("#url").value="https://check.example"; document.querySelector("#message").value=${JSON.stringify(testMessage)}`);
  await click('#analyse');
  assert.match(await evaluate('document.querySelector("#form-error").textContent'), /privacy/);
  assert.equal(attempts, 0);
  await click('#privacy-check');
  await evaluate('document.querySelector("#message").dispatchEvent(new Event("input", { bubbles: true }))');
  assert.equal(await evaluate('document.querySelector("#privacy-check").checked'), false);
  await click('#privacy-check');
  await click('#inspect-url');
  await waitFor('document.querySelector("#url-result").textContent.includes("No link indicators")');
  assert.match(await evaluate('document.querySelector("#url-result").textContent'), /check\.example/);
  assert.equal(await evaluate('document.querySelector("#url-result").textContent.includes("null")'), false);
  await click('#analyse');
  await waitFor('!document.querySelector("#analysis-progress").hidden');
  await waitFor('document.querySelector("#form-error").textContent.includes("You can retry")');
  assert.equal(submitted.channel, 'email');
  assert.equal(submitted.items[0].extractedText, testMessage);
  assert.equal(submitted.items[1].extractedText, 'https://check.example');
  assert.equal(submitted.items[2].name, 'two.txt');
  assert.equal(submitted.items[2].extractedText, lowerSalary);
  assert.equal(submitted.items[3].name, 'interview.png');
  assert.equal(submitted.media[0].mimeType, 'image/png');
  assert.ok(submitted.media[0].data.length > 0);
  await click('#analyse');
  await waitFor('document.querySelector("#progress-label").textContent.includes("Evidence received")');
  await waitFor('location.hash === "#results" && document.querySelector("#panel-evidence").textContent.includes("Browser test")');
  assert.equal(await evaluate('document.querySelector(".demo-notice") === null'), true);
  await click('#tab-contradictions');
  assert.match(await evaluate('document.querySelector("#panel-contradictions").innerText'), /12 LPA[\s\S]*8 LPA/);
  await click('#tab-evidence');
  assert.equal(await evaluate('document.querySelectorAll("#panel-evidence img").length'), 0);
  assert.match(await evaluate('document.querySelector("#panel-evidence").innerText'), /Interview details from the uploaded screenshot/);
  await click('#tab-identity');
  assert.equal(await evaluate('document.querySelectorAll("#panel-identity a[href^=javascript]").length'), 0);
  assert.match(await evaluate('document.querySelector("#panel-identity").innerText'), /sender represents[\s\S]*Unverified/i);
  await click('#tab-assistant');
  await evaluate('document.querySelector("#assistant-question").value="Could you check this? OTP is 847291"');
  await click('#panel-assistant button');
  await waitFor('document.querySelector("#panel-assistant [role=status]").textContent.includes("published hiring team")');
  assert.equal(asked.question.includes('847291'), false);
  await click('#tab-reports');
  await evaluate('[...document.querySelectorAll("#panel-reports button")].find(button => button.textContent === "Ask a trusted person").click()');
  await waitFor('document.querySelector("#report-summary").value.includes("help me check a suspicious contact")');
  assert.equal(await evaluate('document.querySelector("#report-summary").value.includes("Browser test")'), false);
  await click('#new-investigation');
  await waitFor('location.hash === "#investigate" && !document.querySelector("#investigate-view").hidden');
  await evaluate('document.querySelector("#message").value="OTP is 428515. Pay a fee of 2500."');
  await click('#redact-text');
  assert.equal(await evaluate('document.querySelector("#message").value'), 'OTP is [redacted]. Pay a fee of 2500.');
  await evaluate(`
    (async () => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 50;
      const context = canvas.getContext('2d');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, 50, 50);
      const blob = await new Promise(resolve => canvas.toBlob(resolve));
      const imageFiles = new DataTransfer();
      imageFiles.items.add(new File([blob], 'original.png', { type: 'image/png' }));
      document.querySelector('#drop-zone').dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: imageFiles }));
    })()
  `);
  await click('#file-list li button');
  await evaluate('[...document.querySelectorAll("#preview-content button")].find(button => button.textContent === "Add mask").click()');
  await evaluate('[...document.querySelectorAll("#preview-content button")].find(button => button.textContent === "Save masked copy").click()');
  await waitFor('document.querySelector("#file-list").textContent.includes("redacted-evidence-1.png")');
  await click('#file-list li button');
  const pixels = await evaluate(`(async () => {
    const image = document.querySelector('#preview-content img');
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    return [ctx.getImageData(2, 2, 1, 1).data[0], ctx.getImageData(30, 30, 1, 1).data[0]];
  })()`);
  assert.deepEqual(pixels, [0, 255]);
  await click('#preview-dialog button');
  await click('#accessibility-mode');
  assert.equal(await evaluate('document.documentElement.classList.contains("accessible-mode")'), true);
  await click('#accessibility-mode');
  await evaluate('location.hash = "protection"');
  await waitFor('!document.querySelector("#protection-view").hidden');
  await click('#urgent-open');
  assert.equal(await evaluate('document.querySelector("#urgent-dialog").open'), true);
  await click('#pause-button');
  assert.equal(await evaluate('document.querySelector("#pause-time").textContent'), '1:00');
  await click('#pause-button');
  assert.equal(await evaluate('document.querySelector("#pause-time").textContent'), '');
  assert.deepEqual(exceptions, []);
  console.log('Browser checks passed: startup intro, story, footer, samples, keyboard navigation, graph, attachments, consent, link check, retry, streamed progress, journey, assistant, private drafts, redaction, accessible view, and urgent protection.');
} finally {
  socket?.close();
  server.close();
  browser.kill();
  await browserEnded.catch(() => {});
  if (dirname(await realpath(profile)) === temporaryRoot) {
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }).catch(() => {});
  }
}
