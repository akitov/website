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

// How much of the viewport the handover always moves, at least, so the reader
// notices it. One tunable value (a fraction of the screen height).
const MIN_GLIDE = 0.15;

const box = document.querySelector('.ak-next');
const tpl = document.querySelector('.ak-next-tpl');
const curHero = document.querySelector('main .ak-hero');

if (box && tpl && curHero && box.dataset.nextHref) {
  const nav = performance.getEntriesByType('navigation')[0];
  if (nav && nav.type === 'back_forward') {
    // Reloaded by Back/Forward: build now (not on interaction) so the document
    // is its full height before the browser restores the scroll position.
    init(true);
  } else {
    const EVENTS = ['scroll', 'wheel', 'touchstart', 'keydown', 'pointerdown'];
    // Otherwise build only once the reader starts moving the page. Until then
    // the next item's text lives solely in the inert <template>, so a search
    // engine that renders the page but never scrolls never sees it, and nothing
    // happens on load.
    const start = () => { EVENTS.forEach((t) => removeEventListener(t, start)); init(false); };
    EVENTS.forEach((t) => addEventListener(t, start, { passive: true }));
  }
}

function init(restored) {
  box.appendChild(tpl.content.cloneNode(true));
  // Reveal its parts as they scroll in, like the rest of the page.
  if (window.akReveal) akReveal(box);

  const phone = () => matchMedia('(max-width: 760px)').matches; // the site's own breakpoint
  const sideSel = '.ak-side-box, .ak-project-side';
  const blockSel = '.ak-post-body > .ak-post-part > :not(ol, ul), .ak-post-body > .ak-post-part > :is(ol, ul)';

  // What the preview shows below the subtitle, by the layout actually in use
  // (re-run on resize/rotate): on the phone layout a post shows nothing past
  // the sidebar box; on desktop, whole body blocks until they cover about half
  // the sidebar's height, stopping before the next heading. Projects carry no
  // body here at all (built that way), so this only trims posts. shownBlocks is
  // how many body blocks are left visible, so the next page carries the same.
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
      if (el.getBoundingClientRect().bottom - top >= limit) covered = true; // keep this one, drop the rest
    }
  }

  // The scroll position at which we hand over: whichever comes first while
  // scrolling down —
  //   (a) the end of the preview (its sidebar bottom border) has come into
  //       view, so the reader has seen it all; or
  //   (b) the preview's title has reached the exact place the title sits on the
  //       real page (header + previous/next row + hero margin, measured from
  //       this page, whose layout is the same).
  // Never later than (b): for a tall preview the title would otherwise climb
  // above its real place and the glide would pull the whole page back down.
  // We end the scrollable height exactly here, so a fast swipe stops with the
  // title in place and can't go past it; the part of a tall preview below the
  // screen is simply seen on the next page.
  let target = 0;
  let prime = 0;
  let fired = false;
  let primed = false;
  let lastY = window.scrollY;

  function measure() {
    box.style.height = '';
    box.style.overflow = '';
    box.style.paddingBottom = '0px';
    box.style.marginTop = '';
    trim();
    const vh = window.innerHeight;
    const margin = Math.min(0.1 * vh, 80);
    const title = box.querySelector('.ak-hero');
    if (!title) return;
    const docY = (el) => el.getBoundingClientRect().top + window.scrollY;
    const realTitle = docY(curHero);                             // the title's place on the real page
    let titleY = docY(title);
    let bottomY = box.getBoundingClientRect().bottom + window.scrollY;
    // (a) the end of the preview is in view, or (b) the title has climbed to
    // MIN_GLIDE above its real place — whichever first. Stopping at (b), not at
    // the real place itself, leaves a visible glide (never a pull-down).
    target = Math.round(Math.min(bottomY - vh + margin, titleY - realTitle - MIN_GLIDE * vh));
    // On a very short current item the preview is near the top already; require
    // at least this much scroll, so one wheel notch or PageDown can't skip on
    // by accident. Shifting the preview down keeps the title/real-place match.
    const min = Math.round(1.15 * vh);
    if (target < min) {
      const m = min - target;
      box.style.marginTop = (parseFloat(getComputedStyle(box).marginTop) + m) + 'px';
      target = min;
    }
    target = Math.max(1, target);
    // Cap the scrollable height exactly at the trigger. Grow with padding, or
    // (tall preview, case b) clip the part below with a fixed height.
    const desired = target + vh;
    const natural = document.documentElement.scrollHeight;
    if (desired > natural + 1) {
      box.style.paddingBottom = (desired - natural) + 'px';
    } else if (desired < natural - 1) {
      box.style.overflow = 'hidden';
      box.style.height = (box.getBoundingClientRect().height - (natural - desired)) + 'px';
    }
    // The end is now the page's own bottom, so it is always reachable whatever
    // the rounding; trigger there.
    target = Math.max(1, document.documentElement.scrollHeight - vh);
    prime = Math.min(240, target * 0.4);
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
        blocks: shownBlocks, // body blocks the preview showed; the next page carries the same
      }));
    } catch (e) { /* no storage: the next page just arrives like any other */ }
    location.href = href;
  }

  // While the browser restores the scroll position after Back/Forward it jumps
  // the page to its end; that jump, and any leftover momentum, must not be read
  // as the reader scrolling down. Suppress firing until it has settled.
  let settling = false;
  let settleTimer;
  function settle() {
    settling = true;
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => { settling = false; arm(); }, 500);
  }

  function onScroll() {
    const y = window.scrollY;
    if (y < target - prime) primed = true;                                       // moved up, away from the end: arm it
    else if (!settling && primed && !fired && y > lastY && y >= target - 2) go(); // their own downward scroll reached the end
    lastY = y;
  }

  // At the very end the page can't scroll further, so no scroll events arrive
  // (this is the case after browser Back, when the page is restored at its
  // end). A fresh, deliberate downward gesture there — a key, a wheel notch, a
  // touch drag — still hands over. It never fires on its own, and leftover
  // wheel momentum right after a restore is ignored.
  function edge() { if (!fired && !settling && window.scrollY >= target - 4) go(); }
  const KEYS = ['PageDown', 'End', 'ArrowDown', ' ', 'Spacebar'];
  addEventListener('keydown', (e) => { if (KEYS.indexOf(e.key) > -1) edge(); });
  let wheelReady = performance.now() + 350;
  addEventListener('wheel', (e) => { if (e.deltaY > 0 && performance.now() > wheelReady) edge(); }, { passive: true });
  let touchY = null;
  addEventListener('touchstart', (e) => { touchY = e.touches.length === 1 ? e.touches[0].clientY : null; }, { passive: true });
  addEventListener('touchmove', (e) => {
    if (touchY == null) return;
    const y = e.touches[0].clientY;
    if (touchY - y > 6) edge(); // finger up = pull the page up = go down
    touchY = y;
  }, { passive: true });

  // Re-measure when the layout can change; keep it cheap with rAF.
  let pending = false;
  function remeasure() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; measure(); arm(); });
  }

  measure();
  arm();
  // Reloaded by Back/Forward: the scroll is about to be restored to the end, so
  // wait for it to settle before arming, or it reads as a downward scroll.
  if (restored) settle();
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', remeasure, { passive: true });
  // Phone browsers change height as the address bar hides/shows; re-measure so
  // the cap and the trigger stay right in both states.
  if (window.visualViewport) visualViewport.addEventListener('resize', remeasure, { passive: true });
  // Sidebar/cover images change the heights once they load.
  box.querySelectorAll('img').forEach((im) => { if (!im.complete) im.addEventListener('load', remeasure, { once: true }); });
  // Back / Forward to this page as the browser kept it (bfcache): it is at the
  // end again, with the old armed state; re-measure and let it settle first.
  addEventListener('pageshow', (e) => { if (e.persisted) { wheelReady = performance.now() + 350; remeasure(); settle(); } });
}
