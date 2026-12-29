/* home.js — the notes page (/blog/) and category pages. Lays out the post cards as a masonry
 * grid on wide screens. Without it (or if Masonry fails to load) the CSS
 * two-column grid is used, so the page always works.
 */

import { startMasonry } from './masonry.js';

const grid = document.querySelector('[data-post-grid]');

if (grid) {
  startMasonry(grid, {
    itemSelector: '.ak-post-grid-item',
    columnWidth: '.ak-post-grid-item',
    gutter: '.ak-post-grid-gutter', // 3.06% of the grid, from styles.css
  });
}
