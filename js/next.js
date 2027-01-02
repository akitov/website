/* next.js — blog posts and project pages. Scroll past the end of the page and
 * it goes on into the next item (the last leads back to the first, so there is
 * never a dead end). Four steps:
 *   1. the preview sits a fixed distance below the page, with room below it;
 *   2. once the reader has scrolled down into the pull zone (within pull() of a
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
// whether they are still scrolling or have stopped there. The fraction grows as
// the window narrows — 0.15 at 1280 and wider up to 0.30 at 390 and narrower
// (the same 390..1280 range as the gap) — so a phone starts the pull from twice
// as far. Every use reads pull(), so it follows a resize or a rotation.
const PULL_WIDE = 0.15;   // at 1280 and wider
const PULL_NARROW = 0.30; // at 390 and narrower
function pull() {
  return PULL_NARROW - (PULL_NARROW - PULL_WIDE) * Math.min(1, Math.max(0, (window.innerWidth - 390) / 890));
}

// A darker backing fades in behind the preview as it comes into view and back
// out to the page colour by the time the pull begins. Its strongest tint is a
// translucent black of this alpha over the page: 0.035 takes #ededed to ~#e5e5e5,
// a touch darker than the page while keeping all preview text readable. At zero
// it is exactly the page colour (fully transparent), so there is never a seam or
// any change to the pull / hand-over.
const SHADE = 0.035;

const box = document.querySelector('.ak-next');
const tpl = document.querySelector('.ak-next-tpl');
const curHero = document.querySelector('main .ak-hero');
const DOWN_KEYS = ['PageDown', 'End', 'ArrowDown', ' ', 'Spacebar'];
const isDown = (e) => (e.type === 'wheel' && e.deltaY > 0) || (e.type === 'keydown' && DOWN_KEYS.indexOf(e.key) > -1);

if (box && tpl && curHero && box.dataset.nextHref) {
  const nav = performance.getEntriesByType('navigation')[0];
  if (nav && (nav.type === 'back_forward' || nav.type === 'reload')) {
    // Returned to by Back/Forward, or reloaded: build now and measure, which
    // drops the inline script's temporary box height (see nextBlock) in the same
    // step — so the page is full height for the browser's scroll restore, with no
    // jump. Do not arm (the restore is not a gesture).
    init(false);
  } else {
    const EV = ['scroll', 'wheel', 'touchstart', 'keydown', 'pointerdown'];
    // The first interaction builds the preview; it arms the pull only if it is
    // itself a downward gesture (a resting finger or an upward scroll does not).
    const start = (e) => { EV.forEach((t) => removeEventListener(t, start)); init(isDown(e)); };
    EV.forEach((t) => addEventListener(t, start, { passive: true }));
  }
}

function init(armNow) {
  box.appendChild(tpl.content.cloneNode(true));
  if (window.akReveal) akReveal(box);

  // The darker backing is its own layer (see .ak-next-shade in styles.css),
  // absolutely positioned behind the preview content, so painting it never moves
  // anything: the title place, the gap above it and the page height are all
  // unchanged. Its top edge sits at the middle of the gap (half the .ak-next
  // margin), clear of the title; nextBg() sets its colour from the scroll.
  const shade = document.createElement('div');
  shade.className = 'ak-next-shade';
  box.insertBefore(shade, box.firstChild);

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
  let gapY = 0; // the gap above the title (px), for the shade panel's top edge
  function measure() {
    // Keep the temporary restore height in place while we remeasure (the inline
    // script's min-height on a Back/Forward or reload, or the one a previous
    // measure left), and set the final height in ONE min-height assignment at the
    // end. The page is never shrunk in between, so a scroll restore that lands
    // during the measure — WebKit restores around load, a few ms after this runs —
    // is never clamped to a briefly shorter page. min-height (not padding) is the
    // single room mechanism, so temp -> final is one reassignment, no short moment.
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
    gapY = gap;
    titleDocY = docY(t);
    // Self-correcting from the current margin (whatever it is), so it need never be
    // cleared first: after this the gap above the preview is exactly `gap`.
    box.style.marginTop = (parseFloat(getComputedStyle(box).marginTop) + gap - (titleDocY - lastBottom)) + 'px';
    titleDocY = docY(t);
    // Fill down to two screens past the title's place via min-height. The preview,
    // its title and the gap are all anchored at the box top, so min-height changes
    // nothing the reader sees; it only sets the room below and the full page height
    // for a restore. One grow-or-set assignment (never cleared to a shorter value
    // first), so the page does not dip; if the box's own content is already taller,
    // min-height is ignored and the natural height stands.
    const want = (titleDocY - realTitle) + 2 * vh(); // total document height wanted
    const boxTop = box.getBoundingClientRect().top + window.scrollY;
    box.style.minHeight = Math.max(0, Math.ceil(want - boxTop)) + 'px';
    fade();
    nextBg();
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

  // The preview's darker backing, driven by the same scroll position as fade()
  // (no animation, no extra listener, so it eases both ways). It holds full
  // strength while the panel rises into view and only begins to fade once its top
  // edge is a quarter-screen up from the bottom — so the strongest shade is the
  // one the reader actually sees — then fades with the scroll to reach exactly the
  // page colour where the pull begins (pull() of a screen above the place, so the
  // zero point moves out with the window), and stays transparent through the pull.
  // The linear value runs 1 at the quarter-screen hold to 0 at the pull; the alpha
  // eases it so most of the drop happens late.
  function shadeSpan() {
    const zero = (titleDocY - realTitle) - pull() * vh(); // the pull begins here: the tint must be gone
    const holdEnd = (titleDocY - gapY / 2) - 0.75 * vh(); // top edge a quarter-screen up: full strength held to here
    return { zero, span: Math.max(1, zero - holdEnd) };
  }
  function paintShade(g) {
    g = Math.min(1, Math.max(0, g));
    const a = SHADE * (1 - (1 - g) * (1 - g)); // ease-out: dark through the middle, drop late, 0 at g=0
    shade.style.backgroundColor = a > 0 ? `rgba(0,0,0,${a.toFixed(4)})` : '';
  }
  function nextBg() {
    if (fired) return; // already transparent by the time the pull begins, and transparent throughout it
    const s = shadeSpan();
    paintShade((s.zero - window.scrollY) / s.span);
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
    // time is the shorter of: a distance-based rest time (~1s for a full 0.15
    // zone, scaling down for a shorter rise, so the feel is constant) and the
    // time that lets the curve start at v0 without overshooting (3*by/v0). `a` is
    // the start tangent, capped at 3*by so the curve never overshoots or reverses
    // for any v0 (only a very fast swipe over a tiny rise is clamped).
    const full = pull() * vh();                                // the longest possible rise (this width's full zone)
    // A wider zone (a narrower window) takes proportionally longer from a
    // standstill, scaled by the square root of the zone relative to the 0.15 one,
    // like gravity: a doubled distance is ~1.4x the time, not 2x (so it is not
    // twice as fast). Desktop (0.15) keeps its exact timing. Only the rest time
    // widens; a reader who is scrolling is still caught at their own speed (Tspeed).
    const widen = Math.sqrt(pull() / PULL_WIDE);               // 1 at 1280+, ~1.41 at 390
    const Trest = full > 0 ? 1000 * (by / full) * widen : 0;   // ~1000ms*widen at a full zone, scales with the rise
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
      if (s >= 1) return go(s0); // the backing is already transparent by the pull, so the glide leaves it alone
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  }

  // In the pull zone: within pull() of a screen before the title reaches its place.
  function inZone() { return window.scrollY >= titleDocY - realTitle - pull() * vh(); }

  let lastSeen = window.scrollY;
  let lastDir = 0; // sign of the last scroll movement: +down, -up
  function onScroll() {
    sample();
    fade();
    nextBg();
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
    shade.style.backgroundColor = ''; // measure()/nextBg() below repaints it for the restored scroll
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
  // room (cache; reload is handled on load below).
  addEventListener('pageshow', (e) => { if (e.persisted) { reset(); measure(); clampIfPast(); } });
  // A reload (back_forward) restores the scroll around the load event; clamp
  // then, and again a little later in case the restore is slightly delayed.
  addEventListener('load', () => { clampIfPast(); setTimeout(clampIfPast, 80); });
}
