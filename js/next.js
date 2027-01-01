/* next.js — blog posts and project pages. Scroll past the end of the page and
 * it goes on into the next item (the last leads back to the first, so there is
 * never a dead end). Four steps:
 *   1. the preview sits a fixed distance below the page, with room below it;
 *   2. once the reader has scrolled down into the pull zone (within PULL of a
 *      screen of the place), the page takes the preview out of native scrolling
 *      and pulls its title the rest of the way to the place the title has on the
 *      real page, on one curve that starts at the reader's scroll speed and
 *      brakes to a soft stop — whether they are still scrolling or have stopped;
 *   3. when it has arrived, it opens the next page, which draws in that place;
 *   4. the rest of the next page then appears (layout.html's head, styles.css).
 *
 * The hand-over only runs after a downward gesture that began on this page —
 * that alone keeps the gesture that arrived here from carrying on, and keeps a
 * Back restore from firing. The preview is built into an inert <template>, so
 * search engines and screen readers never see it; keyboard and no-JavaScript
 * visitors use the hidden "Next: …" link. Reduced motion goes without the glide. */

// The pull zone: once the reader has scrolled down to within this fraction of a
// screen of the title's place, the preview is pulled the rest of the way in,
// whether they are still scrolling or have stopped there. One constant to tune.
const PULL = 0.15;

const box = document.querySelector('.ak-next');
const tpl = document.querySelector('.ak-next-tpl');
const curHero = document.querySelector('main .ak-hero');
const DOWN_KEYS = ['PageDown', 'End', 'ArrowDown', ' ', 'Spacebar'];
const isDown = (e) => (e.type === 'wheel' && e.deltaY > 0) || (e.type === 'keydown' && DOWN_KEYS.indexOf(e.key) > -1);

if (box && tpl && curHero && box.dataset.nextHref) {
  // Remember where the reader leaves from, so a rebuilt load (reload or
  // Back/Forward) can put them back there even if the browser restored the
  // scroll while the page was still short (SCROLL RESTORE in init).
  addEventListener('pagehide', () => {
    try { sessionStorage.setItem('ak-scroll:' + location.pathname, String(Math.round(window.scrollY))); } catch (e) { /* no storage */ }
  });
  const nav = performance.getEntriesByType('navigation')[0];
  const rebuilt = !!nav && (nav.type === 'back_forward' || nav.type === 'reload');
  if (rebuilt) {
    // Reloaded or returned to by Back/Forward: build now so the document is its
    // full height before we restore the scroll position — but do not arm (the
    // restore is not a gesture).
    init(false, true);
  } else {
    const EV = ['scroll', 'wheel', 'touchstart', 'keydown', 'pointerdown'];
    // The first interaction builds the preview; it arms the pull only if it is
    // itself a downward gesture (a resting finger or an upward scroll does not).
    const start = (e) => { EV.forEach((t) => removeEventListener(t, start)); init(isDown(e), false); };
    EV.forEach((t) => addEventListener(t, start, { passive: true }));
  }
}

function init(armNow, rebuilt) {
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
    fade();
  }

  // Scroll-driven fade (from the fluid.glass version): over the last screen
  // before the title reaches its place, the old page fades out as the preview
  // comes in, and scrolling back up brings it back. Tied to scroll position, so
  // it is continuous; the glide (takeOver) carries on from wherever it is here.
  // Off under reduced motion. The preview (a sibling of main) never fades.
  function fade() {
    if (fired) return; // the glide owns main's opacity once it has started
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { main.style.opacity = ''; return; }
    const p = Math.min(1, Math.max(0, 1 - (titleDocY - realTitle - window.scrollY) / vh()));
    main.style.opacity = p > 0 ? String(1 - p) : '';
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

  // The pull needs a downward gesture that began on this page: a fresh down key,
  // a downward wheel, or a finger dragged upward (scrolling the page down). A
  // resting finger, an upward scroll, momentum that arrived here, or a Back
  // restore is not a downward gesture, so none of them arm.
  let armed = !!armNow;
  let fired = false;
  addEventListener('keydown', (e) => { if (isDown(e)) armed = true; });
  addEventListener('wheel', (e) => { if (e.deltaY > 0) armed = true; }, { passive: true });
  let touchY = null;
  addEventListener('touchstart', (e) => { touchY = e.touches[0].clientY; }, { passive: true });
  addEventListener('touchmove', (e) => { if (touchY != null && touchY - e.touches[0].clientY > 4) armed = true; }, { passive: true });

  function go(s0) {
    const href = box.dataset.nextHref;
    window.scrollTo({ top: s0, behavior: 'instant' }); // leave at the take-over position, so Back restores it (never the blank room)
    try {
      sessionStorage.setItem('ak-next', JSON.stringify({ path: new URL(href, location.href).pathname, blocks: shownBlocks }));
    } catch (e) { /* no storage: the next page just arrives like any other */ }
    location.href = href;
  }

  // Step 2/3: freeze the page at the take-over point (momentum stops; this is
  // what Back restores) and pull the end of the old page and the preview up
  // together as one unit, the old page fading out as it goes, so it is gone
  // before the next page's header shows; then, once the title is in its real
  // place, open the next page. One cubic-Hermite pull starts at the reader's
  // scroll speed and brakes to a soft stop on the place; the title never
  // passes it and never moves backwards.
  let raf = 0;
  let phMain = null;
  let phBox = null;
  // Fix an element at a given screen rect, out of the flow, leaving a
  // placeholder that keeps the document height. Then scrolling behind it (iOS
  // momentum) and setting the scroll back have no visible effect.
  function place(el, r) {
    const ph = document.createElement('div');
    ph.style.marginTop = getComputedStyle(el).marginTop;
    ph.style.height = el.offsetHeight + 'px';
    el.before(ph);
    Object.assign(el.style, { position: 'fixed', top: r.top + 'px', left: r.left + 'px', width: r.width + 'px', margin: '0' });
    return ph;
  }
  function takeOver(rest) {
    fired = true;
    // The scroll-driven fade has already taken the old page part-way down; carry
    // on from exactly that opacity to 0, so there is no jump or restart.
    let o0 = parseFloat(getComputedStyle(main).opacity);
    if (isNaN(o0)) o0 = 1;
    // Where the title lands: the place its title has on the real page. The next
    // item is the same kind of page, so this is also where the next page draws
    // its title at the top (scroll 0) — read fresh, before main is fixed (a
    // fixed element no longer tracks the scroll).
    const realNow = curHero.getBoundingClientRect().top + window.scrollY;
    const s0 = window.scrollY;
    const v0 = rest ? 0 : Math.max(0, vY);             // start speed: 0 once the reader is at rest, else the scroll speed
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // The preview reveals itself as it scrolls in (PAGE FADE-IN), so a fast swipe
    // can reach the trigger while its title is still settling. Finish that reveal
    // now, so the preview's own layout can't drift under the glide and overshoot;
    // keep the title where the reader sees it (no jerk) by pinning the preview's
    // top to make up for the settle.
    const hero = box.querySelector('.ak-hero');
    const heroBefore = hero.getBoundingClientRect().top;
    box.getAnimations({ subtree: true }).forEach((a) => { try { a.finish(); } catch (e) { /* unfinishable (e.g. infinite): leave it */ } });
    const drift = heroBefore - hero.getBoundingClientRect().top; // how far the settle moved the title up
    // Take the old page's end AND the preview out of scrolling together; capture
    // both rects first, so fixing main does not move the preview.
    const rMain = main.getBoundingClientRect();
    const rBox = box.getBoundingClientRect();
    phMain = place(main, rMain);
    phBox = place(box, rBox);
    box.style.top = (rBox.top + drift) + 'px'; // hold the title at heroBefore despite the settle
    document.documentElement.classList.add('ak-handing-over');
    box.classList.add('ak-handover'); // the preview sits above the fading page
    // How far the title still has to rise (>= 0). If the reader slipped past its
    // place (title already above it), start the unit at the place, nothing to rise.
    let heroScreen = heroBefore;
    let by = heroScreen - realNow;
    if (by < 0) {
      box.style.top = (rBox.top + drift - by) + 'px';
      main.style.top = (rMain.top - by) + 'px';
      by = 0;
    }
    main.style.willChange = box.style.willChange = 'transform';
    // One cubic-Hermite pull: the unit rises by `by`, the curve starting at the
    // reader's scroll speed v0 and braking to zero exactly on the place. From
    // rest (v0=0) it is a smoothstep — it starts from zero and gathers pace. The
    // time is the shorter of: a distance-based rest time (~1s for a full zone,
    // scaling down for a shorter rise, so the feel is constant) and the time
    // that lets the curve start at v0 without overshooting (3*by/v0). `a` is the
    // start tangent, capped at 3*by so the curve never overshoots or reverses
    // for any v0 (only a very fast swipe over a tiny rise is clamped).
    const full = PULL * vh();                                  // the longest possible rise (a full zone)
    const Trest = full > 0 ? 1000 * (by / full) : 0;           // ~1000ms at a full zone, scales with the rise
    const Tspeed = v0 > 0 ? 3 * by / v0 * 1000 : Infinity;     // short enough to begin at v0 with no overshoot
    const T = reduce ? 1 : Math.max(130, Math.min(Trest, Tspeed));
    const a = Math.min(v0 * T / 1000, 3 * by);                 // Hermite start tangent, no-overshoot cap
    const startT = performance.now();
    const frame = (now) => {
      // Clamp to [0, 1]: the first frame's timestamp can be a touch before startT.
      const s = Math.max(0, Math.min(1, (now - startT) / T));
      const d = (s * s * s - 2 * s * s + s) * a + (3 * s * s - 2 * s * s * s) * by; // Hermite: start speed a/T, end 0
      box.style.transform = main.style.transform = `translateY(${-d}px)`;
      main.style.opacity = String(o0 * (1 - s)); // continue the scroll fade from o0 to 0, no restart
      if (s >= 1) return go(s0);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  }

  // In the pull zone: within PULL of a screen before the title reaches its place.
  function inZone() { return window.scrollY >= titleDocY - realTitle - PULL * vh(); }

  let lastSeen = window.scrollY;
  let lastDir = 0; // sign of the last scroll movement: +down, -up
  function onScroll() {
    sample();
    fade();
    const dir = window.scrollY - lastSeen;
    if (dir !== 0) lastDir = dir;
    // Pull in only on a downward movement into the zone, never while scrolling up.
    if (!fired && armed && dir > 0 && inZone()) takeOver(false);
    lastSeen = window.scrollY;
  }

  // Undo the hand-over and disarm (for Back, in both cache and reload).
  function reset() {
    cancelAnimationFrame(raf);
    fired = armed = false;
    box.classList.remove('ak-handover');
    document.documentElement.classList.remove('ak-handing-over');
    ['position', 'top', 'left', 'width', 'margin', 'transform', 'opacity', 'willChange'].forEach((p) => { box.style[p] = ''; main.style[p] = ''; });
    if (phMain) { phMain.remove(); phMain = null; }
    if (phBox) { phBox.remove(); phBox = null; }
    lastSeen = lastY = window.scrollY;
    lastDir = 0;
    lastT = performance.now();
    vY = 0;
  }

  let pending = false;
  function remeasure() {
    if (pending || fired) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; measure(); });
  }

  // Never leave the reader in the blank room past the title's place: if a scroll
  // settles, or the page is shown again, beyond the place without a hand-over
  // (e.g. a fast overshoot, or a Back that restored past it), put it back on the
  // place. Within the zone it leaves the reader where they are (Back stays put).
  function clampIfPast() {
    if (fired) return;
    const place = titleDocY - realTitle;
    if (window.scrollY > place) { window.scrollTo({ top: place, behavior: 'instant' }); lastSeen = window.scrollY; }
  }

  // Stopped moving: if the reader came to rest in the zone after scrolling down,
  // pull them in (the rocket's gentle landing); otherwise keep them out of the
  // blank room. A stop after scrolling up, or after Back (not armed), stays put.
  function onScrollEnd() {
    if (!fired && armed && lastDir > 0 && inZone()) takeOver(true); // stopped in the zone: start from rest
    else clampIfPast();
  }

  measure();
  lastSeen = window.scrollY;
  // Smooth keyboard scrolling, so a key rolls the preview up a little instead of
  // jumping and the hand-over catches it in motion. Deferred so it does not
  // animate a Back/Forward scroll restore. (Off under reduced motion, where the
  // hand-over goes without a glide anyway.)
  requestAnimationFrame(() => { document.documentElement.style.scrollBehavior = 'smooth'; });
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('scrollend', onScrollEnd);
  addEventListener('resize', remeasure, { passive: true });
  if (window.visualViewport) visualViewport.addEventListener('resize', remeasure, { passive: true });
  box.querySelectorAll('img').forEach((im) => { if (!im.complete) im.addEventListener('load', remeasure, { once: true }); });
  // Undo the hand-over only when the page is shown again (never on pagehide,
  // which would drop the still-visible preview while the old page is on screen);
  // then put the scroll back in front of the trigger if it landed in the blank
  // room. The back/forward cache keeps the live scroll, so the reader is already
  // where they left; here we only clean up the hand-over and the blank room.
  addEventListener('pageshow', (e) => { if (e.persisted) { reset(); measure(); clampIfPast(); } });

  // SCROLL RESTORE. On a rebuilt load (reload or Back/Forward) the browser
  // restores the scroll around the load event, but often while the page is still
  // short — styles.css or the images are not in yet — so a deep position is
  // clamped and the reader is left too high. Take the restore over: put them
  // back where they left (saved on pagehide) once the page can reach it, then
  // keep them out of the blank room. Leave instantly if they start scrolling, if
  // there is a #target, or if there is nothing saved (then the page opens at the
  // top as a fresh visit does). The back/forward cache path above is untouched.
  if (rebuilt) {
    let target = NaN;
    try { target = Number(sessionStorage.getItem('ak-scroll:' + location.pathname)); } catch (e) { /* no storage */ }
    if (location.hash || !(target > 0)) {
      // A #target or nothing saved: leave the browser's own behaviour (it scrolls
      // to the anchor, or opens at the top), only keeping out of the blank room.
      addEventListener('load', () => { clampIfPast(); setTimeout(clampIfPast, 80); });
    } else {
      history.scrollRestoration = 'manual'; // we restore, so the browser's early clamped restore can't fight us or drift
      let moved = false;
      let loaded = document.readyState === 'complete';
      let stable = 0;
      let n = 0;
      // Stop for good the moment the reader takes over: a wheel, a scrolling
      // touch, a key, or a pointer down (a scrollbar drag).
      const MOVE = ['wheel', 'touchmove', 'keydown', 'pointerdown'];
      const end = () => MOVE.forEach((t) => removeEventListener(t, onMove));
      const onMove = () => { moved = true; end(); };
      MOVE.forEach((t) => addEventListener(t, onMove, { passive: true }));
      addEventListener('load', () => { loaded = true; });
      // One loop: each frame put the reader back where they left, but never past
      // the title's place (the blank-room guard), re-measuring as styles.css and
      // the images arrive and reflow the page. It ends only once the load event
      // has run AND the spot has then held for a few frames — so a late image
      // can't reflow and re-clamp it, and a page still too short to reach the
      // spot keeps correcting until it grows — or when the reader moves, the
      // glide takes over, or a stalled load trips the cap. No overlapping timers.
      (function spin() {
        if (moved || fired) return end();
        measure();
        const max = document.documentElement.scrollHeight - vh();
        const want = Math.max(0, Math.min(target, titleDocY - realTitle, max));
        if (Math.round(window.scrollY) !== Math.round(want)) { window.scrollTo({ top: want, behavior: 'instant' }); lastSeen = window.scrollY; stable = 0; } else stable++;
        if ((loaded && stable >= 5) || n++ > 600) return end();
        requestAnimationFrame(spin);
      })();
    }
  }
}
