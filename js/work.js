/* work.js — the work page (the home page, /). Lays out the project tiles as a
 * masonry grid on wide screens (the covers keep their own aspect ratios), and
 * the pills above the grid show one project (or all) without leaving the page.
 * Without Masonry (or if it fails to load) the CSS two-column grid is
 * used, so the page always works.
 */

import { startMasonry } from './masonry.js';

const pills = document.querySelector('[data-pills]');
const grid = document.querySelector('[data-work-grid]');

// Until Masonry is ready (and on phones) the pills work on the CSS grid.
let masonry = null;
if (grid) {
  startMasonry(grid, {
    // Hidden (filtered-out) tiles are left out of the layout.
    itemSelector: '.ak-work-tile:not([hidden])',
    columnWidth: '.ak-work-grid-sizer',
    gutter: '.ak-work-grid-gutter', // --work-gap, from styles.css
  }).then((started) => { masonry = started; });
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
