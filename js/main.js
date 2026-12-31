/* main.js — every page. Opens and closes the mobile menu, keeps the footer
 * year current (the build writes its own year; this covers later years
 * without a redeploy) and puts the email links together. */

for (const el of document.querySelectorAll('[data-year]')) el.textContent = String(new Date().getFullYear());

// Email links: the address is never whole in the HTML (spam bots read the
// HTML without running scripts). The link carries its two halves and gets
// its mailto: when someone points at, focuses, right-clicks or clicks it.
for (const a of document.querySelectorAll('[data-mail-user]')) {
  const set = () => { a.href = `mailto:${a.dataset.mailUser}@${a.dataset.mailDomain}`; };
  for (const type of ['pointerenter', 'focus', 'contextmenu', 'click']) a.addEventListener(type, set);
}

const menu = document.querySelector('[data-menu]');
const toggle = document.querySelector('[data-menu-toggle]');

if (menu && toggle) {
  const header = menu.parentElement;
  const isOpen = () => toggle.getAttribute('aria-expanded') === 'true';
  let moves = [];
  // The header card opens like a blind and the page glides down with its edge.
  // Closing plays the same moves back; the menu is hidden once they are done.
  const setOpen = (open) => {
    if (open === isOpen()) return;
    toggle.setAttribute('aria-expanded', String(open));
    if (!header.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      menu.hidden = !open;
      return;
    }
    if (!open || moves[0]?.playState === 'running') return moves.forEach((m) => m.reverse());
    menu.hidden = false;
    const h = menu.offsetHeight;
    const timing = { duration: 350, easing: 'cubic-bezier(.4, 0, .2, 1)' };
    moves = Array.from(document.querySelectorAll('.ak-header ~ *'), (el) =>
      el.animate({ transform: [`translateY(${-h}px)`, 'none'] }, timing));
    moves.unshift(header.animate({ clipPath: [`inset(-8px -8px ${h}px)`, 'inset(-8px)'] }, timing));
    moves[0].onfinish = () => { menu.hidden = !isOpen(); };
  };
  toggle.addEventListener('click', () => setOpen(!isOpen()));
  // A tile is pressed from the first touch and stays so until the next page
  // (:active would end on release, before the click: a flash). The menu stays
  // open too: closing it here would be cut off half way. The tile lets go when
  // the finger leaves it or scrolls, or when no click follows the release.
  let pressed, noClick;
  const press = (tile) => {
    clearTimeout(noClick);
    if (tile === pressed) return;
    pressed?.classList.remove('is-pressed');
    pressed = tile;
    pressed?.classList.add('is-pressed');
  };
  menu.addEventListener('pointerdown', (e) => e.button === 0 && press(e.target.closest('a')));
  menu.addEventListener('pointermove', (e) => {
    if (e.buttons && !pressed?.contains(document.elementFromPoint(e.clientX, e.clientY))) press(null);
  });
  addEventListener('pointercancel', () => press(null));
  addEventListener('pointerup', () => { noClick = setTimeout(press, 500, null); });
  menu.addEventListener('click', (e) => press(e.metaKey || e.ctrlKey || e.shiftKey ? null : e.target.closest('a')));
  // Back to a page the browser kept as it was: closed too.
  addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    moves.forEach((m) => m.cancel());
    menu.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    press(null);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || menu.hidden) return;
    const focusInMenu = menu.contains(document.activeElement) || document.activeElement === toggle;
    setOpen(false);
    // Return focus to the toggle only if it was inside the menu; never steal it from the page.
    if (focusInMenu) toggle.focus();
  });
  // The menu only exists on mobile; close it when the inline nav returns.
  matchMedia('(min-width: 761px)').addEventListener('change', (e) => e.matches && setOpen(false));
}
