import { api } from './api.js';
import { initializeIntro } from './intro.js';
import { initializeCaseStory } from './story.js';
import { renderResults } from './results.js';
import { maskScreenshot, redactText } from './privacy.js';
import { $, badge, h, list, paintIcons } from './ui.js';
import { samples } from '../fixtures/examples.js';

const form = $('investigation-form');
const fileInput = $('files');
const files = [];
const uploadLimitMiB = Number(document.querySelector('meta[name="upload-limit-mib"]')?.content) || 14;
const fileLimitMiB = Math.min(10, uploadLimitMiB);
const fileLimit = fileLimitMiB * 1024 ** 2;
const uploadLimit = uploadLimitMiB * 1024 ** 2;
const acceptedExtension = /\.(png|jpe?g|webp|pdf|txt|mp3|wav|m4a)$/i;
const preview = $('preview-dialog');
const views = { home: $('home-view'), investigate: $('investigate-view'), results: $('results-view'), protection: $('protection-view') };
let previewUrl;
let result;
let operation = 0;
let urlOperation = 0;

function route() {
  const hash = location.hash.slice(1);
  if (hash === 'main') return;
  const name = Object.hasOwn(views, hash) ? hash : 'home';
  for (const [key, element] of Object.entries(views)) element.hidden = key !== name;
  if (name === 'results' && !result) {
    $('results-content').replaceChildren(h('div', { class: 'panel empty-results' }, h('h2', {}, 'No investigation to show'),
      h('p', {}, 'Run an investigation or open a fictional sample to see results.'), h('a', { class: 'button primary', href: '#investigate', 'data-start-investigation': '' }, 'Start investigation')));
  }
  if (name === 'home' && ['samples', 'how-it-works', 'case-story', 'privacy'].includes(hash)) {
    $(hash).focus({ preventScroll: true });
    $(hash).scrollIntoView({ block: 'start' });
  } else {
    window.scrollTo(0, 0);
    if (hash) views[name].querySelector('h1')?.focus({ preventScroll: true });
  }
}

function showResult(data) {
  renderResults($('results-content'), data);
  result = data;
  if (location.hash === '#results') route();
  else location.hash = 'results';
}

let startingInvestigation = false;
document.addEventListener('click', async event => {
  const link = event.target.closest('[data-start-investigation]');
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (location.hash === link.hash || !Element.prototype.animate
    || matchMedia('(prefers-reduced-motion: reduce)').matches
    || document.documentElement.classList.contains('accessible-mode')) return;

  event.preventDefault();
  if (startingInvestigation) return;
  startingInvestigation = true;
  const origin = location.href;
  const wipe = h('div', { class: 'investigation-wipe', 'aria-hidden': 'true' });
  document.body.append(wipe);

  try {
    await wipe.animate(
      [{ transform: 'translateX(-100%)' }, { transform: 'translateX(0)' }],
      { duration: 215, easing: 'cubic-bezier(.7, 0, .25, 1)', fill: 'forwards' },
    ).finished;
    if (location.href !== origin) return;

    history.pushState(history.state, '', link.hash);
    route();
    await wipe.animate(
      [{ transform: 'translateX(0)' }, { transform: 'translateX(100%)' }],
      { duration: 330, easing: 'cubic-bezier(.55, .05, .2, 1)', fill: 'forwards' },
    ).finished;
  } finally {
    wipe.remove();
    startingInvestigation = false;
  }
});

window.addEventListener('hashchange', route);
$('footer-top').addEventListener('click', () => {
  document.querySelector('.topbar .brand').focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
});
document.querySelector('.skip').addEventListener('click', event => {
  event.preventDefault();
  $('main').focus();
  $('main').scrollIntoView();
});
$('urgent-open').addEventListener('click', () => $('urgent-dialog').showModal());

const accessibility = $('accessibility-mode');
accessibility.addEventListener('click', () => {
  const enabled = document.documentElement.classList.toggle('accessible-mode');
  accessibility.setAttribute('aria-pressed', String(enabled));
  window.dispatchEvent(new Event('accessibilitychange'));
});

if ('speechSynthesis' in window && 'SpeechSynthesisUtterance' in window) {
  const urgent = $('urgent-dialog');
  const listen = h('button', { type: 'button', class: 'button small secondary' }, 'Read safety steps aloud');
  let utterance;
  function stopReading() {
    utterance = undefined;
    window.speechSynthesis.cancel();
    listen.textContent = 'Read safety steps aloud';
  }
  listen.addEventListener('click', () => {
    if (utterance) { stopReading(); return; }
    utterance = new SpeechSynthesisUtterance([...urgent.querySelectorAll('li')].map((item) => item.textContent).join(' '));
    utterance.lang = 'en-IN';
    utterance.onend = utterance.onerror = () => { utterance = undefined; listen.textContent = 'Read safety steps aloud'; };
    listen.textContent = 'Stop reading';
    window.speechSynthesis.speak(utterance);
  });
  urgent.querySelector('.cooling-off').before(listen);
  urgent.addEventListener('close', () => { if (utterance) stopReading(); });
}

let pauseTimer;
function stopPause() {
  clearInterval(pauseTimer);
  pauseTimer = undefined;
  $('pause-time').textContent = '';
  $('pause-button').textContent = 'Start 1-minute pause';
  $('pause-status').textContent = '';
}
$('urgent-dialog').addEventListener('close', stopPause);
$('pause-button').addEventListener('click', () => {
  if (pauseTimer !== undefined) { stopPause(); return; }
  const end = Date.now() + 60000;
  const tick = () => {
    const seconds = Math.max(0, Math.ceil((end - Date.now()) / 1000));
    if (seconds) $('pause-time').textContent = seconds === 60 ? '1:00' : `0:${String(seconds).padStart(2, '0')}`;
    else {
      stopPause();
      $('pause-status').textContent = 'Pause complete. Verify through an official contact before responding.';
    }
  };
  $('pause-status').textContent = '';
  $('pause-button').textContent = 'Cancel pause';
  pauseTimer = setInterval(tick, 250);
  tick();
});

function formatSize(size) {
  return size >= 1024 * 1024 ? `${(size / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.ceil(size / 1024))} KB`;
}

function closePreview() {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = undefined;
  $('preview-content').replaceChildren();
}

preview.addEventListener('close', closePreview);
function openPreview(file) {
  closePreview();
  const content = $('preview-content');
  content.append(h('p', { class: 'muted file-meta' }, `${file.name} · ${formatSize(file.size)}`));
  // Preview only native media. Open other files as downloads to avoid rendering active document content.
  const supportedImage = /^(image\/(png|jpeg|webp|gif))$/i.test(file.type);
  const supportedAudio = /^audio\/(mpeg|wav|x-wav|mp4|aac|ogg|flac|webm|x-m4a)$/i.test(file.type);
  const supportedText = /\.txt$/i.test(file.name);
  previewUrl = URL.createObjectURL(file);
  if (supportedImage) content.append(maskScreenshot(h('img', { src: previewUrl, alt: `Selected evidence: ${file.name}` }),
    (blob) => replaceAttachment(file, blob, 'png')));
  if (supportedAudio) content.append(h('audio', { src: previewUrl, controls: '', preload: 'metadata', 'aria-label': file.name }));
  if (!supportedImage && !supportedAudio) content.append(h('a', { class: 'button secondary', href: previewUrl, download: file.name }, 'Download original to view'));
  if (supportedText) {
    const editor = h('textarea', { rows: 8, maxlength: '60000', 'aria-label': 'Text evidence for redaction', disabled: '' });
    const redact = h('button', { type: 'button', class: 'button small secondary', disabled: '' }, 'Mask detected values');
    const replace = h('button', { type: 'button', class: 'button small primary', disabled: '' }, 'Save redacted text');
    const status = h('p', { role: 'status', class: 'muted' });
    content.append(h('div', { class: 'stack privacy-tools' }, h('p', {}, 'Review the text and remove anything you want to keep private.'),
      editor, h('div', { class: 'actions' }, redact, replace), status));
    file.arrayBuffer().then((buffer) => {
      if (buffer.byteLength > 240000) throw new Error('Open the original in a text editor to redact it.');
      const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
      if (text.length > 60000 || text.includes('\0')) throw new Error('Only plain UTF-8 text up to 60,000 characters can be edited here.');
      editor.value = text;
      editor.disabled = redact.disabled = replace.disabled = false;
    }).catch(() => { status.textContent = 'This file cannot be edited here. Redact a copy before uploading.'; });
    redact.addEventListener('click', () => redactEditor(editor, status));
    replace.addEventListener('click', () => {
      status.textContent = editor.value.trim() ? '' : 'Keep some text in the redacted file.';
      if (!editor.value.trim()) return;
      try { replaceAttachment(file, new Blob([editor.value], { type: 'text/plain' }), 'txt'); }
      catch (error) { status.textContent = error.message; }
    });
  } else if (!supportedImage) {
    content.append(h('p', { class: 'muted' }, 'Edit private information in the original and upload a redacted copy for this file type.'));
  }
  preview.showModal();
}

function replaceAttachment(original, blob, extension) {
  const index = files.indexOf(original);
  if (index === -1) return;
  const total = files.reduce((sum, file) => sum + file.size, blob.size - original.size);
  if (blob.size > fileLimit || total > uploadLimit) throw new Error('The redacted copy would exceed the upload limit.');
  files[index] = new File([blob], `redacted-evidence-${index + 1}.${extension}`, { type: blob.type });
  $('privacy-check').checked = false;
  $('redact-status').textContent = 'The upload now contains the redacted copy. Review it before submitting.';
  preview.close();
  renderFiles(index);
}

function redactEditor(editor, status) {
  const { text, count } = redactText(editor.value);
  if (count) editor.value = text;
  status.textContent = count ? `Masked ${count} value(s). Review the text for anything else to remove.`
    : 'No labeled sensitive values detected. Review the text before submitting.';
  return count;
}

$('redact-text').addEventListener('click', () => {
  if (redactEditor($('message'), $('redact-status'))) $('privacy-check').checked = false;
});

function renderFiles(focusIndex) {
  const rows = files.map((file, index) => {
    const previewButton = h('button', { class: 'button small secondary', type: 'button', 'aria-label': `Preview ${file.name}` }, 'Preview');
    previewButton.addEventListener('click', () => openPreview(file));
    const remove = h('button', { class: 'button small secondary remove-file', type: 'button', 'aria-label': `Remove ${file.name}` }, 'Remove');
    remove.addEventListener('click', () => {
      files.splice(index, 1);
      $('privacy-check').checked = false;
      $('file-error').textContent = '';
      renderFiles(Math.min(index, files.length - 1));
    });
    return h('li', {}, h('span', {}, h('strong', {}, file.name), h('small', {}, ` · ${formatSize(file.size)}`)), previewButton, remove);
  });
  $('file-list').replaceChildren(...rows);
  if (focusIndex !== undefined) (rows[focusIndex]?.querySelector('.remove-file') ?? fileInput).focus();
}

function addFiles(selected) {
  const messages = [];
  const previousCount = files.length;
  let total = files.reduce((sum, file) => sum + file.size, 0);
  for (const file of selected) {
    if (!acceptedExtension.test(file.name) || file.size === 0) messages.push(`${file.name}: unsupported or empty file.`);
    else if (file.size > fileLimit) messages.push(`${file.name}: file exceeds ${fileLimitMiB} MB.`);
    else if (files.some(item => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified)) messages.push(`${file.name}: already added.`);
    else if (files.length >= 5) messages.push(`${file.name}: five-file limit reached.`);
    else if (total + file.size > uploadLimit) messages.push(`${file.name}: total upload exceeds ${uploadLimitMiB} MB.`);
    else { files.push(file); total += file.size; }
  }
  if (files.length !== previousCount) $('privacy-check').checked = false;
  $('file-error').textContent = messages.join(' ');
  renderFiles();
}

fileInput.addEventListener('change', () => {
  addFiles(fileInput.files);
  fileInput.value = '';
});
const dropZone = $('drop-zone');
dropZone.addEventListener('dragover', event => {
  event.preventDefault();
  dropZone.classList.add('dragging');
});
dropZone.addEventListener('dragleave', event => {
  if (!dropZone.contains(event.relatedTarget)) dropZone.classList.remove('dragging');
});
dropZone.addEventListener('drop', event => {
  event.preventDefault();
  dropZone.classList.remove('dragging');
  addFiles(event.dataTransfer.files);
});

function validUrl(value) {
  try { return ['http:', 'https:'].includes(new URL(value).protocol) && /^https?:\/\//i.test(value); }
  catch { return false; }
}

function resetUrlInspection() {
  urlOperation++;
  $('url-result').hidden = true;
  $('inspect-url').disabled = false;
}
$('url').addEventListener('input', resetUrlInspection);
$('inspect-url').addEventListener('click', async () => {
  const url = $('url').value.trim();
  const container = $('url-result');
  container.hidden = false;
  if (!validUrl(url)) {
    container.textContent = 'Enter a full URL starting with https:// or http://.';
    $('url').focus();
    return;
  }
  if (!$('privacy-check').checked) {
    container.textContent = 'Review the privacy notice before sending this link for inspection.';
    $('privacy-check').focus();
    return;
  }
  const requestId = ++urlOperation;
  $('inspect-url').disabled = true;
  container.textContent = 'Waiting for the link check…';
  try {
    const data = await api.checkUrl(url);
    if (requestId !== urlOperation) return;
    const parts = [h('p', {}, data.hostname ? h('strong', {}, `${data.hostname} `) : null, badge(data.verdict ?? 'insufficient_evidence')),
      data.registeredDomain ? h('p', {}, `Registered domain: ${data.registeredDomain}`) : null,
      list(data.indicators, 'No link indicators were returned.'), list(data.limitations)];
    container.replaceChildren(...parts.filter(Boolean));
  } catch (error) {
    if (requestId === urlOperation) container.textContent = error.message;
  } finally {
    if (requestId === urlOperation) $('inspect-url').disabled = false;
  }
});

function formError(message, field) {
  $('form-error').textContent = message;
  if (field) {
    field.setAttribute('aria-invalid', 'true');
    field.focus();
  }
}

form.addEventListener('input', event => {
  event.target.removeAttribute('aria-invalid');
  if (event.target === $('message') || event.target === $('url')) $('privacy-check').checked = false;
});
form.addEventListener('submit', async event => {
  event.preventDefault();
  if ($('analyse').disabled) return;
  formError('');
  const channel = $('channel').value;
  const text = $('message').value.trim();
  const url = $('url').value.trim();
  if (!channel) return formError('Choose the channel where you were contacted.', $('channel'));
  if (!text && !url && !files.length) return formError('Add a message, link, or file to investigate.', $('message'));
  if (url && !validUrl(url)) return formError('Enter a full URL starting with https:// or http://.', $('url'));
  if (!$('privacy-check').checked) return formError('Review your evidence and confirm the privacy check before submitting.', $('privacy-check'));

  const requestId = ++operation;
  const submittedFiles = [...files];
  $('analyse').disabled = true;
  $('analysis-progress').hidden = false;
  $('progress-label').textContent = 'Sending evidence and waiting for findings…';
  try {
    const stages = { reviewing_submissions: 'Evidence received. Reading the submitted material…',
      checking_evidence: 'Comparing evidence and checking links…', checking_identity: 'Checking identity and preparing findings…' };
    const data = await api.analyze({ channel, text, url, files: submittedFiles }, (stage) => {
      if (requestId === operation && stages[stage]) $('progress-label').textContent = stages[stage];
    });
    if (requestId !== operation || location.hash !== '#investigate') return;
    showResult(data);
    const draftUnchanged = $('channel').value === channel && $('message').value.trim() === text && $('url').value.trim() === url
      && files.length === submittedFiles.length && files.every((file, index) => file === submittedFiles[index]);
    if (draftUnchanged) clearForm();
  } catch (error) {
    if (requestId === operation) formError(`${error.message}${error.retryable ? ' Your evidence is still here. You can retry.' : ''}`);
  } finally {
    $('analyse').disabled = false;
    $('analysis-progress').hidden = true;
  }
});

function clearForm() {
  form.reset();
  form.querySelectorAll('[aria-invalid]').forEach(field => field.removeAttribute('aria-invalid'));
  files.length = 0;
  $('file-error').textContent = '';
  $('redact-status').textContent = '';
  formError('');
  resetUrlInspection();
  renderFiles();
}

$('new-investigation').addEventListener('click', () => {
  operation++;
  result = undefined;
  $('results-content').replaceChildren();
  clearForm();
});

const sampleStatus = h('p', { class: 'error', role: 'status' });
for (const sample of samples) {
  const button = h('button', { class: 'button secondary small', type: 'button', 'aria-label': `Open fictional sample: ${sample.title}` }, 'Open sample', h('span', { 'data-icon': 'arrow' }));
  button.addEventListener('click', async () => {
    const requestId = ++operation;
    const origin = location.hash;
    sampleStatus.textContent = '';
    button.disabled = true;
    try {
      const data = await api.sample(sample.id);
      if (requestId === operation && location.hash === origin) showResult(data);
    } catch {
      sampleStatus.textContent = 'Could not load this fictional sample. Please try again.';
    } finally {
      button.disabled = false;
    }
  });
  $('sample-library').append(h('article', { class: 'sample-card' }, h('span', { class: 'tag' }, sample.channel), h('h3', {}, sample.title), h('p', {}, sample.description), button));
}
$('sample-library').after(sampleStatus);

const channelWindow = $('channel-window');
const channelTrack = channelWindow.querySelector('.channel-track');
const channelCopy = channelTrack.firstElementChild.cloneNode(true);
channelCopy.setAttribute('aria-hidden', 'true');
channelTrack.append(channelCopy);
channelWindow.classList.add('is-animated');
const motionButton = $('channel-motion');
motionButton.hidden = false;
motionButton.addEventListener('click', () => {
  const paused = channelTrack.classList.toggle('is-paused');
  motionButton.setAttribute('aria-label', paused ? 'Play channel animation' : 'Pause channel animation');
  motionButton.replaceChildren(h('span', { 'data-icon': paused ? 'play' : 'pause' }));
  paintIcons(motionButton);
});

paintIcons();
route();
initializeCaseStory();
initializeIntro();
