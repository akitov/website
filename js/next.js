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
  const main = document.querySelector('main');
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

  function go(s0) {
    const href = box.dataset.nextHref;
    window.scrollTo({ top: s0, behavior: 'instant' }); // leave at the take-over position, so Back restores it (never the blank room)
    try {
      sessionStorage.setItem('ak-next', JSON.stringify({ path: new URL(href, location.href).pathname, blocks: shownBlocks }));
    } catch (e) { /* no storage: the next page just arrives like any other */ }
    location.href = href;
  }

  // Step 2/3: freeze the page at the take-over point (momentum stops; this is
  // what Back restores) and move the end of the old page and the preview up
  // together as one unit, the old page fading out as it goes, so it is gone
  // before the next page's header shows; then, once the title is in its real
  // place, open the next page. The speed sets the braking time, so a fast swipe
  // eases in; the title never passes its place.
  let raf = 0;
  function takeOver() {
    fired = true;
    const sTarget = titleDocY - realTitle;            // scroll where the title is in its place
    const s0 = Math.min(window.scrollY, sTarget);     // never past it (an instant key jump snaps here)
    if (s0 < window.scrollY) window.scrollTo({ top: s0, behavior: 'instant' });
    const by = (titleDocY - s0) - realTitle;          // how far the title still has to rise (>= 0)
    const v0 = Math.max(0, vY);                        // the downward scroll speed (px/s)
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Freeze the scroll here. Reserve the scrollbar's width so nothing shifts.
    const sbw = window.innerWidth - document.documentElement.clientWidth;
    document.documentElement.style.overflow = 'hidden';
    if (sbw > 0) document.documentElement.style.paddingRight = sbw + 'px';
    document.documentElement.classList.add('ak-handing-over');
    box.classList.add('ak-handover'); // the preview sits above the fading page
    main.style.willChange = box.style.willChange = 'transform';
    // Cubic ease-out, whose start speed is 3*by/T; set T from the scroll speed
    // so the start matches it. The 130ms floor lets a fast swipe keep most of
    // its speed; slow scrolling lands over the long Fluid-Glass-like time.
    const T = reduce ? 1 : Math.min(800, Math.max(130, v0 > 0 ? by * 3 / v0 * 1000 : 800));
    const startT = performance.now();
    const frame = (now) => {
      const p = Math.min(1, (now - startT) / T);
      // Move up by the eased distance; also undo any scroll that still slips
      // past the freeze, so the two stay put and only this move shows.
      const off = (window.scrollY - s0) - by * (1 - Math.pow(1 - p, 3));
      box.style.transform = main.style.transform = `translateY(${off}px)`; // the two move together
      main.style.opacity = String(Math.max(0, 1 - p * 1.4)); // the old page fades, gone before the end
      if (p >= 1) return go(s0);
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
    document.documentElement.classList.remove('ak-handing-over');
    document.documentElement.style.overflow = '';
    document.documentElement.style.paddingRight = '';
    box.style.transform = box.style.willChange = '';
    main.style.transform = main.style.opacity = main.style.willChange = '';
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

  // Never leave the reader in the blank room below the preview: if a scroll
  // settles, or the page is shown again, past the trigger without a hand-over,
  // put it just before the trigger (instantly, downward is away from it so this
  // never fires it). This also catches scroll that slips past the freeze after
  // go() has already set the leaving position.
  function clampIfPast() {
    if (fired) return;
    const sTrigger = titleDocY - realTitle - MIN_GLIDE * vh();
    if (window.scrollY > sTrigger) { window.scrollTo({ top: sTrigger, behavior: 'instant' }); lastSeen = window.scrollY; }
  }

  measure();
  lastSeen = window.scrollY;
  // Smooth keyboard scrolling, so a key rolls the preview up a little instead of
  // jumping and the hand-over catches it in motion. Deferred so it does not
  // animate a Back/Forward scroll restore. (Off under reduced motion, where the
  // hand-over goes without a glide anyway.)
  requestAnimationFrame(() => { document.documentElement.style.scrollBehavior = 'smooth'; });
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('scrollend', clampIfPast);
  addEventListener('resize', remeasure, { passive: true });
  if (window.visualViewport) visualViewport.addEventListener('resize', remeasure, { passive: true });
  box.querySelectorAll('img').forEach((im) => { if (!im.complete) im.addEventListener('load', remeasure, { once: true }); });
  // After a Back/Forward restore (cache and reload), put the scroll back in
  // front of the trigger if it landed in the blank room.
  addEventListener('pageshow', (e) => { if (e.persisted) { reset(); measure(); clampIfPast(); } });
  addEventListener('pagehide', reset);
  // A reload (back_forward) restores the scroll around the load event; clamp
  // then, and again a little later in case the restore is slightly delayed.
  addEventListener('load', () => { clampIfPast(); setTimeout(clampIfPast, 80); });
}
