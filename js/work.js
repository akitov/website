/* work.js — the work page (the home page, /). Lays out the project tiles as a
 * masonry grid on wide screens (the covers keep their own aspect ratios), and
 * the pills above the grid show one project (or all) without leaving the page.
 * Without Masonry (or if the CDN script fails) the CSS two-column grid is
 * used, so the page always works.
 */

// Must match the `max-width: 760px` media query in styles.css.
const MOBILE_QUERY = '(max-width: 760px)';
const pills = document.querySelector('[data-pills]');
const grid = document.querySelector('[data-work-grid]');

let masonry = null;
if (grid && window.Masonry && !window.matchMedia(MOBILE_QUERY).matches) {
  grid.classList.add('is-masonry');
  masonry = new window.Masonry(grid, {
    // Hidden (filtered-out) tiles are left out of the layout.
    itemSelector: '.ak-work-tile:not([hidden])',
    columnWidth: '.ak-work-grid-sizer',
    gutter: '.ak-work-grid-gutter', // --work-gap, from styles.css
    percentPosition: true,
    transitionDuration: 0,
  });
  // Covers have no width/height in the HTML: re-measure as each one loads.
  if (window.imagesLoaded) window.imagesLoaded(grid).on('progress', () => masonry.layout());
  // Captions reflow when the web font swaps in; re-measure the tiles then.
  document.fonts?.ready.then(() => masonry.layout());
}

pills?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-slug-pill]');
  if (!btn) return;
  const active = btn.dataset.slugPill;
  pills.querySelectorAll('[data-slug-pill]').forEach((p) => {
    p.classList.toggle('is-active', p.dataset.slugPill === active);
  });
  grid.querySelectorAll('[data-slug]').forEach((tile) => {
    tile.hidden = !!active && tile.dataset.slug !== active;
  });
  if (masonry) {
    masonry.reloadItems();
    masonry.layout();
  }
});
