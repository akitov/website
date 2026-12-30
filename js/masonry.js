/* masonry.js — starts Masonry on a grid of tiles, for home.js and work.js.
 * The library is our own copy in js/vendor/, so nothing waits for another
 * server. Phones have one column: there it isn't loaded at all.
 *
 * On wide windows the scroll reveal (templates/layout.html) leaves the tiles
 * hidden until akReveal(grid) says they are in place, so they never appear in
 * one spot and jump to another. If the library fails, the CSS grid stays. */

// Must match the `max-width: 760px` media query in styles.css.
const MOBILE_QUERY = '(max-width: 760px)';

const load = (src) => new Promise((resolve, reject) => {
  document.head.append(Object.assign(document.createElement('script'), { src, onload: resolve, onerror: reject }));
});

/* Resolves to the Masonry instance, or null without one. */
export async function startMasonry(grid, options) {
  try {
    if (window.matchMedia(MOBILE_QUERY).matches) return null;
    await load('/js/vendor/masonry.pkgd.min.js');
    // Masonry takes the tiles out of the flow before it sets the grid's height.
    // Hold the height meanwhile, or the page is short for a moment and Firefox
    // loses the scroll position it has just restored (Back).
    grid.style.minHeight = `${grid.offsetHeight}px`;
    grid.classList.add('is-masonry');
    const masonry = new window.Masonry(grid, { percentPosition: true, transitionDuration: 0, ...options });
    grid.style.minHeight = '';
    // The HTML reserves each picture's height; this covers one without a size.
    grid.addEventListener('load', () => masonry.layout(), true);
    // Text reflows when the web font swaps in; re-measure the tiles then.
    document.fonts?.ready.then(() => masonry.layout());
    return masonry;
  } catch {
    grid.classList.remove('is-masonry');
    grid.style.minHeight = '';
    return null;
  } finally {
    window.akReveal?.(grid);
  }
}
