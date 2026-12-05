const motionQuery = '(prefers-reduced-motion: no-preference) and (min-height: 500px)';
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function initializeCaseStory() {
  const story = document.getElementById('case-story');
  const stage = story.querySelector('.story-stage');
  const scenes = [...story.querySelectorAll('[data-story-scene]')];
  const count = story.querySelector('#story-count');
  const progress = story.querySelector('.story-progress-fill');
  const previous = story.querySelector('#story-prev');
  const next = story.querySelector('#story-next');
  const navigation = story.querySelector('.story-navigation');
  const mode = window.matchMedia(motionQuery);
  const last = scenes.length - 1;
  let frame = 0;
  let activeIndex = -1;

  const animated = () => mode.matches && !document.documentElement.classList.contains('accessible-mode');
  const track = () => Math.max(1, story.offsetHeight - stage.offsetHeight);
  const format = value => String(value).padStart(2, '0');
  story.style.setProperty('--chapter-count', scenes.length);

  function update() {
    frame = 0;
    if (!animated() || !story.getClientRects().length) return;

    const raw = clamp(-story.getBoundingClientRect().top / track() * last, 0, last);
    const base = Math.floor(raw);
    // Hold each scene briefly before easing into the vertical reveal.
    const fraction = clamp((raw - base - 0.13) / 0.74, 0, 1);
    const position = base + fraction * fraction * (3 - 2 * fraction);
    const current = Math.round(position);

    if (activeIndex !== current) {
      activeIndex = current;
      count.textContent = `${format(current + 1)} / ${format(scenes.length)}`;
      story.dataset.chapter = String(current + 1);
      previous.setAttribute('aria-disabled', String(current === 0));
      next.setAttribute('aria-disabled', String(current === last));
      scenes.forEach((scene, index) => { scene.inert = index !== current; });
    }

    progress.style.scale = `${(raw + 1) / scenes.length} 1`;
    scenes.forEach((scene, index) => {
      const distance = index - position;
      scene.style.visibility = Math.abs(distance) >= 1 ? 'hidden' : 'visible';
      scene.style.setProperty('--scene-entry', clamp(distance, 0, 1));
      scene.style.setProperty('--scene-offset', clamp(distance, -1, 1));
    });
  }

  function schedule() {
    if (animated() && !frame) frame = window.requestAnimationFrame(update);
  }

  function move(delta) {
    const target = clamp(activeIndex + delta, 0, last);
    if (target === activeIndex || !animated()) return;
    const start = window.scrollY + story.getBoundingClientRect().top;
    window.scrollTo({ top: start + target * track() / last, behavior: 'smooth' });
  }

  function syncMode() {
    const enabled = animated();
    story.classList.toggle('has-scroll-story', enabled);
    activeIndex = -1;
    if (enabled) {
      window.addEventListener('scroll', schedule, { passive: true });
      window.addEventListener('resize', schedule);
      window.addEventListener('hashchange', schedule);
      schedule();
    } else {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('hashchange', schedule);
      window.cancelAnimationFrame(frame);
      frame = 0;
      delete story.dataset.chapter;
      scenes.forEach(scene => {
        scene.inert = false;
        scene.removeAttribute('style');
      });
    }
  }

  previous.addEventListener('click', () => move(-1));
  next.addEventListener('click', () => move(1));
  navigation.addEventListener('keydown', event => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    move(event.key === 'ArrowUp' ? -1 : 1);
  });
  mode.addEventListener('change', syncMode);
  window.addEventListener('accessibilitychange', syncMode);
  syncMode();
}
