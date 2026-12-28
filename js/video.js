/* video.js — project pages with a gallery video. Plays each video while it is
 * on screen and lets a click, a tap, Space or Enter pause and resume it. No
 * controls are shown. Without this script the poster stays.
 *
 * "On screen" is the scroll reveal's threshold (PAGE FADE-IN in styles.css):
 * a quarter of the video, or a quarter of a window of it, is inside the
 * window. The reveal has no exit, so the same quarter pauses the video, at
 * the top edge and at the bottom one.
 */

const SHARE = 0.25; // must match the scroll reveal
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const states = new Map(); // video → { onScreen, held }: held = paused by hand

// The browser may refuse to play (data or battery saver): the poster stays.
const play = (video) => video.play().catch(() => {});

const observer = new IntersectionObserver((entries) => {
  for (const { target: video, isIntersecting, intersectionRatio, intersectionRect } of entries) {
    const state = states.get(video);
    const onScreen = intersectionRatio >= SHARE || intersectionRect.height >= innerHeight * SHARE;
    if (onScreen && !state.onScreen && !state.held && !reducedMotion.matches) play(video);
    // The second case: started by hand while less than a quarter was showing.
    if (!onScreen && (state.onScreen || !isIntersecting)) video.pause();
    state.onScreen = onScreen;
  }
}, { threshold: Array.from({ length: 26 }, (_, i) => i / 100) });

for (const video of document.querySelectorAll('.ak-project-images video')) {
  const state = { onScreen: false, held: false };
  states.set(video, state);

  const toggle = () => {
    state.held = !video.paused;
    if (video.paused) play(video);
    else video.pause();
  };
  video.addEventListener('click', toggle);
  video.addEventListener('keydown', (e) => {
    if ((e.key !== ' ' && e.key !== 'Enter') || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault(); // Space would also scroll the page
    if (!e.repeat) toggle();
  });

  // Screen readers hear what a press will do, then what the video shows.
  const about = video.getAttribute('aria-label');
  const label = () => video.setAttribute('aria-label', `${video.paused ? 'Play' : 'Pause'} video: ${about}`);
  video.addEventListener('play', label);
  video.addEventListener('pause', label);
  label();

  video.tabIndex = 0;
  observer.observe(video);
}
