/* next.js — blog posts and project pages. Scroll past the end of the page and
 * it goes on into the next item (the last leads back to the first, so there is
 * never a dead end).
 *
 * The next item's real top — header image, title, subtitle, the sidebar and
 * the start of the text — is built into an inert <template>, so search engines
 * and screen readers never see it. Here it is cloned into a container that is
 * `inert` and aria-hidden (no click area, out of the tab order), the body is
 * trimmed to about half the sidebar's height, and when the reader's own
 * downward scroll reaches the END of the preview (its last element, the
 * sidebar's bottom border, has come into view), we note where the preview's
 * top is on screen and go to the next page. That page starts with its whole
 * top at the same place and glides it in (the Fluid Glass handover; see
 * sessionStorage 'ak-next', read in layout.html's head, and SCROLL TO NEXT in
 * styles.css). Keyboard and no-JavaScript visitors use the visually hidden
 * "Next: …" link instead (it shows on focus); the preview needs none of this. */

const box = document.querySelector('.ak-next');
const tpl = document.querySelector('.ak-next-tpl');
const curHero = document.querySelector('main .ak-hero');

if (box && tpl && curHero && box.dataset.nextHref) {
  const EVENTS = ['scroll', 'wheel', 'touchstart', 'keydown', 'pointerdown'];
  // Build the preview only once the reader actually starts moving the page.
  // Until then the next item's text lives solely in the inert <template>, so a
  // search engine that renders the page but never scrolls never sees it, and
  // nothing happens on load.
  const start = () => { EVENTS.forEach((t) => removeEventListener(t, start)); init(); };
  EVENTS.forEach((t) => addEventListener(t, start, { passive: true }));
}

function init() {
  box.appendChild(tpl.content.cloneNode(true));
  // Reveal its parts as they scroll in, like the rest of the page.
  if (window.akReveal) akReveal(box);

  const sideSel = '.ak-side-box, .ak-project-side';
  const blockSel = '.ak-post-body > .ak-post-part > :not(ol, ul), .ak-post-body > .ak-post-part > :is(ol, ul), .ak-project-body > *';

  // Whole blocks from the start until they cover about half the sidebar's
  // height; all of it if there is less. Measured live, so it is right at every
  // width and once the images have set their height.
  function trim() {
    const side = box.querySelector(sideSel);
    const blocks = box.querySelectorAll(blockSel);
    if (!side || !blocks.length) return;
    blocks.forEach((el) => { el.style.display = ''; });
    const limit = side.getBoundingClientRect().height / 2;
    const top = blocks[0].getBoundingClientRect().top;
    let covered = false;
    for (const el of blocks) {
      if (covered) { el.style.display = 'none'; continue; }
      if (el.getBoundingClientRect().bottom - top >= limit) covered = true; // keep this one, drop the rest
    }
  }

  // The scroll position at which the end of the preview (its last element, the
  // sidebar's bottom border) has come into view. A little margin keeps it clear
  // of the very edge, and a little bottom padding lets the reader reach it.
  let target = 0;
  let prime = 0;
  let fired = false;
  let primed = false;
  let lastY = window.scrollY;

  function measure() {
    box.style.paddingBottom = '0px';
    box.style.marginTop = '';
    trim();
    const margin = Math.min(0.1 * window.innerHeight, 80);
    const previewBottom = box.getBoundingClientRect().bottom + window.scrollY;
    target = Math.max(1, Math.round(previewBottom - window.innerHeight + margin));
    // On a very short current item the preview is near the top already; require
    // at least this much scroll to the end, so one wheel notch or PageDown
    // can't skip on by accident. The extra height is the page's own background.
    const min = Math.round(1.15 * window.innerHeight);
    if (target < min) {
      box.style.marginTop = parseFloat(getComputedStyle(box).marginTop) + (min - target) + 'px';
      target = min;
    }
    prime = Math.min(240, target * 0.4);
    box.style.paddingBottom = (margin + 8) + 'px'; // room to reach the end
  }

  // Disarmed until the reader is clearly away from the end, so a page restored
  // at the end (Back / Forward) never sends them straight on again.
  function arm() {
    fired = false;
    lastY = window.scrollY;
    primed = window.scrollY < target - prime;
  }

  function go() {
    fired = true;
    const href = box.dataset.nextHref;
    const preHero = box.querySelector('.ak-hero');
    const header = document.querySelector('.ak-header');
    // Where the preview's top is on screen now, so the next page can carry it
    // on from there (the glide, in layout.html's head and styles.css).
    try {
      sessionStorage.setItem('ak-next', JSON.stringify({
        path: new URL(href, location.href).pathname,
        top: preHero ? Math.round(preHero.getBoundingClientRect().top) : 0,
        header: header ? header.getBoundingClientRect().bottom > 0 : false,
      }));
    } catch (e) { /* no storage: the next page just arrives like any other */ }
    location.href = href;
  }

  function onScroll() {
    const y = window.scrollY;
    if (y < target - prime) primed = true;                          // moved up, away from the end: arm it
    else if (primed && !fired && y > lastY && y >= target - 2) go(); // their own downward scroll reached the end
    lastY = y;
  }

  // Re-measure when the layout can change; keep it cheap with rAF.
  let pending = false;
  function remeasure() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; measure(); arm(); });
  }

  measure();
  arm();
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', remeasure, { passive: true });
  // Sidebar/cover images change the heights once they load.
  box.querySelectorAll('img').forEach((im) => { if (!im.complete) im.addEventListener('load', remeasure, { once: true }); });
  // Back / Forward to this page as the browser kept it: it is at the end again.
  addEventListener('pageshow', (e) => { if (e.persisted) remeasure(); });
}
