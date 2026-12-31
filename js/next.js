/* next.js — blog posts and project pages. Scroll past the end of the page and
 * it goes on into the next item (the last leads back to the first, so there is
 * never a dead end). Four steps:
 *   1. the preview sits a fixed distance below the page, with room below it;
 *   2. at one trigger point the page takes the preview out of native scrolling
 *      and eases its title to the place the title has on the real page, with a
 *      curve that starts at the reader's scroll speed;
 *   3. when it has arrived, it opens the next page, which draws in that place;
 *   4. the rest of the next page then appears (layout.html's head, styles.css).
 *
 * The hand-over only runs after a downward gesture that began on this page —
 * that alone keeps the gesture that arrived here from carrying on, and keeps a
 * Back restore from firing. The preview is built into an inert <template>, so
 * search engines and screen readers never see it; keyboard and no-JavaScript
 * visitors use the hidden "Next: …" link. Reduced motion goes without the glide. */

const MIN_GLIDE = 0.15; // the title is this far below its place at the trigger (fraction of the viewport), so there is always a visible move

const box = document.querySelector('.ak-next');
const tpl = document.querySelector('.ak-next-tpl');
const curHero = document.querySelector('main .ak-hero');

if (box && tpl && curHero && box.dataset.nextHref) {
  const nav = performance.getEntriesByType('navigation')[0];
  if (nav && nav.type === 'back_forward') {
    // Reloaded by Back/Forward: build now so the document is its full height
    // before the browser restores the scroll position — but do not arm (the
    // restore is not a gesture).
    init(false);
  } else {
    const EV = ['scroll', 'wheel', 'touchstart', 'keydown', 'pointerdown'];
    // The first interaction builds the preview and, being the reader's own
    // gesture on this page, arms the hand-over.
    const start = () => { EV.forEach((t) => removeEventListener(t, start)); init(true); };
    EV.forEach((t) => addEventListener(t, start, { passive: true }));
  }
}

function init(armNow) {
  box.appendChild(tpl.content.cloneNode(true));
  if (window.akReveal) akReveal(box);

  const phone = () => matchMedia('(max-width: 760px)').matches; // the site's own breakpoint
  const vh = () => window.innerHeight;
  const sideSel = '.ak-side-box, .ak-project-side';
  const blockSel = '.ak-post-body > .ak-post-part > :not(ol, ul), .ak-post-body > .ak-post-part > :is(ol, ul)';

  // What the preview shows below the subtitle, by the layout in use (re-run on
  // resize/rotate): the phone layout shows nothing past the sidebar box; desktop
  // shows body blocks until they cover about half the sidebar's height. Projects
  // carry no body here. shownBlocks: how many the next page carries unmoved.
  let shownBlocks = 0;
  function trim() {
    shownBlocks = 0;
    const bodyEl = box.querySelector('.ak-post-body');
    if (bodyEl) bodyEl.style.display = phone() ? 'none' : '';
    if (!bodyEl || phone()) return;
    const side = box.querySelector(sideSel);
    const blocks = box.querySelectorAll(blockSel);
    if (!side || !blocks.length) return;
    blocks.forEach((el) => { el.style.display = ''; });
    const limit = side.getBoundingClientRect().height / 2;
    const top = blocks[0].getBoundingClientRect().top;
    let covered = false;
    for (const el of blocks) {
      if (covered) { el.style.display = 'none'; continue; }
      shownBlocks++;
      if (el.getBoundingClientRect().bottom - top >= limit) covered = true;
    }
  }

  // titleDocY: where the preview's title sits in the document. realTitle: where
  // the title sits on the real page (same layout). The gap before the preview is
  // one value per layout, and there is always a screen of room below it.
  let titleDocY = 0;
  let realTitle = 0;
  function measure() {
    box.style.paddingBottom = '0px';
    box.style.marginTop = '';
    trim();
    const t = box.querySelector('.ak-hero');
    if (!t) return;
    const docY = (el) => el.getBoundingClientRect().top + window.scrollY;
    realTitle = docY(curHero);
    const main = document.querySelector('main');
    let lastBottom = 0;
    main.querySelectorAll('*').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width > 2 && r.height > 2) lastBottom = Math.max(lastBottom, r.bottom + window.scrollY);
    });
    const gap = 135 + 65 * Math.min(1, Math.max(0, (window.innerWidth - 390) / 890)); // 135 at 390, 200 at 1280
    titleDocY = docY(t);
    box.style.marginTop = (parseFloat(getComputedStyle(box).marginTop) + gap - (titleDocY - lastBottom)) + 'px';
    titleDocY = docY(t);
    const want = (titleDocY - realTitle) + 2 * vh(); // room to scroll on past the trigger
    const have = document.documentElement.scrollHeight;
    if (want > have) box.style.paddingBottom = Math.ceil(want - have) + 'px';
  }

  // Scroll velocity (px/s), smoothed and capped, for the braking curve's start.
  let vY = 0;
  let lastY = window.scrollY;
  let lastT = performance.now();
  function sample() {
    const now = performance.now();
    const dt = now - lastT;
    if (dt > 0) vY = Math.max(-3600, Math.min(3600, vY * 0.4 + (window.scrollY - lastY) / dt * 1000 * 0.6));
    lastY = window.scrollY;
    lastT = now;
  }

  // The hand-over needs a downward gesture that began on this page: a fresh key,
  // wheel, touch or pointer arms it. The scrolling that arrived here (momentum,
  // a Back restore) is not a gesture, so it never arms.
  let armed = !!armNow;
  let fired = false;
  addEventListener('keydown', (e) => { if (['PageDown', 'End', 'ArrowDown', ' ', 'Spacebar'].indexOf(e.key) > -1) armed = true; });
  addEventListener('wheel', (e) => { if (e.deltaY > 0) armed = true; }, { passive: true });
  addEventListener('touchstart', () => { armed = true; }, { passive: true });
  addEventListener('pointerdown', () => { armed = true; }, { passive: true });

  function go() {
    const href = box.dataset.nextHref;
    try {
      sessionStorage.setItem('ak-next', JSON.stringify({ path: new URL(href, location.href).pathname, blocks: shownBlocks }));
    } catch (e) { /* no storage: the next page just arrives like any other */ }
    location.href = href;
  }

  // Step 2/3: fix the preview (so scroll and iOS momentum no longer move it) and
  // ease its title to its real place with a cubic that starts at the current
  // speed — a fast swipe brakes smoothly, the title never passes its place —
  // then go. A placeholder keeps the document height so the page can scroll on.
  let raf = 0;
  let placeholder = null;
  function takeOver() {
    fired = true;
    const rect = box.getBoundingClientRect();
    // How far the title still is below its real place. A scroll that jumped past
    // the trigger (an instant key press) pins at the place (by 0) rather than
    // starting off-screen.
    const by = Math.max(0, Math.min(rect.top - realTitle, 0.6 * vh()));
    const v0 = Math.max(0, -vY);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    placeholder = document.createElement('div');
    placeholder.style.marginTop = getComputedStyle(box).marginTop;
    placeholder.style.height = box.offsetHeight + 'px';
    box.before(placeholder);
    Object.assign(box.style, { position: 'fixed', top: (realTitle + by) + 'px', left: rect.left + 'px', width: rect.width + 'px', margin: '0' });
    box.classList.add('ak-handover');
    const back = document.createElement('div');
    back.className = 'ak-handover-back';
    document.body.appendChild(back);
    document.documentElement.classList.add('ak-handing-over');
    // Cubic ease-out (initial slope 3); duration from the speed so the start
    // matches it. Slow scrolling lands over the long Fluid-Glass-like time.
    const T = reduce ? 1 : Math.min(800, Math.max(280, v0 > 0 ? by * 3 / v0 * 1000 : 800));
    const startT = performance.now();
    const frame = (now) => {
      const p = Math.min(1, (now - startT) / T);
      box.style.transform = `translateY(${-by * (1 - Math.pow(1 - p, 3))}px)`;
      if (p >= 1) return go();
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  }

  let lastSeen = window.scrollY;
  function onScroll() {
    sample();
    if (!fired && armed && window.scrollY > lastSeen && window.scrollY >= titleDocY - realTitle - MIN_GLIDE * vh()) takeOver();
    lastSeen = window.scrollY;
  }

  // Undo the hand-over and disarm (for Back, in both cache and reload).
  function reset() {
    cancelAnimationFrame(raf);
    fired = armed = false;
    box.classList.remove('ak-handover');
    ['position', 'top', 'left', 'width', 'margin', 'transform'].forEach((p) => { box.style[p] = ''; });
    document.documentElement.classList.remove('ak-handing-over');
    const back = document.querySelector('.ak-handover-back');
    if (back) back.remove();
    if (placeholder) { placeholder.remove(); placeholder = null; }
    lastSeen = lastY = window.scrollY;
    lastT = performance.now();
    vY = 0;
  }

  let pending = false;
  function remeasure() {
    if (pending || fired) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; measure(); });
  }

  measure();
  lastSeen = window.scrollY;
  // Smooth keyboard scrolling, so a key rolls the preview up a little instead of
  // jumping and the hand-over catches it in motion. Deferred so it does not
  // animate a Back/Forward scroll restore. (Off under reduced motion, where the
  // hand-over goes without a glide anyway.)
  requestAnimationFrame(() => { document.documentElement.style.scrollBehavior = 'smooth'; });
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', remeasure, { passive: true });
  if (window.visualViewport) visualViewport.addEventListener('resize', remeasure, { passive: true });
  box.querySelectorAll('img').forEach((im) => { if (!im.complete) im.addEventListener('load', remeasure, { once: true }); });
  addEventListener('pageshow', (e) => { if (e.persisted) { reset(); remeasure(); } });
  addEventListener('pagehide', reset);
}
