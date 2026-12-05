import { h, paintIcons } from './ui.js';

const seenKey = 'first-contact-check:intro-seen';

export function initializeIntro() {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  if ((location.hash && location.hash !== '#home') || reduceMotion.matches
    || document.documentElement.classList.contains('accessible-mode')) return;

  const replay = new URLSearchParams(location.search).get('intro') === 'replay';
  try {
    if (!replay && sessionStorage.getItem(seenKey)) return;
    sessionStorage.setItem(seenKey, '1');
  } catch {
    // The intro still works with storage disabled.
  }

  const skip = h('button', { class: 'site-intro-skip', type: 'button' }, 'Skip intro');
  const wordmark = h('div', { class: 'site-intro-wordmark', 'aria-hidden': 'true' },
    h('span', { class: 'site-intro-mark', 'data-icon': 'scan' }),
    h('span', { class: 'site-intro-name' }, h('span', {}, 'First Contact'), h('span', {}, 'Check')));
  const intro = h('div', { class: 'site-intro' }, wordmark, skip);
  paintIcons(intro);
  document.body.append(intro);

  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  const timeout = window.setTimeout(dismiss, 1900);
  function dismiss() {
    window.clearTimeout(timeout);
    listeners.abort();
    intro.remove();
  }

  skip.addEventListener('click', () => {
    dismiss();
    document.querySelector('.hero h1')?.focus({ preventScroll: true });
  }, options);
  intro.addEventListener('animationend', event => {
    if (event.target === intro) dismiss();
  }, options);
  window.addEventListener('hashchange', dismiss, options);
  window.addEventListener('accessibilitychange', dismiss, options);
  reduceMotion.addEventListener('change', dismiss, options);
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' || event.key === 'Tab') dismiss();
  }, options);
  window.addEventListener('pointerdown', event => {
    if (!intro.contains(event.target)) dismiss();
  }, options);
}
