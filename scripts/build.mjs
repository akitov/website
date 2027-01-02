/* scripts/build.mjs — build the whole site into _site/.
 *
 *   node scripts/build.mjs
 *
 * Node 22+, standard library only. Markdown is converted with the copy of
 * `marked` in scripts/vendor/, so there's nothing to install. The deploy
 * workflow and the local preview (scripts/serve.mjs) both run this script.
 *
 * Every page comes out as finished HTML (text, links, meta tags), so search
 * engines and link previews see the full content without running any JS.
 *
 *   blog/<slug>/<any>.md       →  /blog/<slug>/   (+ the folder's other files)
 *   category: UX               →  /blog/ux/       (list of posts in that category)
 *   projects/<slug>/<any>.md   →  /work/<slug>/   (+ the folder's other files)
 *   pages/about.html       →  /about/
 *   pages/404.html         →  /404.html
 *   redirects.txt          →  old URL → new URL
 *   + home = work (/), notes = all posts (/blog/), feed.xml, sitemap.xml
 *   + for AI assistants: llms.txt, llms-full.txt, robots.txt
 */

import { createHash } from 'node:crypto';
import { promises as fs, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { marked } from './vendor/marked.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const OUT = path.join(ROOT, '_site');
const SITE_URL = (process.env.SITE_URL || 'https://alexkitov.com').replace(/\/+$/, '');
const SITE_NAME = 'Alexander Kitov';
// The short form people also search for, given to search engines as the other
// name of the site and the person (structured data).
const ALT_NAME = 'Alex Kitov';
// The current role: About's Experience list, the page descriptions of Home and
// About, the text files and the structured data read it from here.
// In pages/*.html write {{job_title}}, {{company}} and {{company_url}}.
const ROLE = { title: 'VP of Product', company: 'Telerik Academy', url: 'https://www.telerikacademy.com/' };
const PLACE = { city: 'Sofia', country: 'Bulgaria' };
// About's Experience list has to name each of these, or the build stops.
const EMPLOYERS = [ROLE.company, 'ZenGo', 'Paysafe', 'Perpetto', 'betahaus', 'artundweise'];
const HOME_DESCRIPTION = `Alexander (Alex) Kitov is a product leader and founder from ${PLACE.city}, ${PLACE.country}. He validates and ships new 0→1 products and revenue lines for established companies.`;
const ABOUT_DESCRIPTION = `${SITE_NAME} is a 0→1 product leader and founder from ${PLACE.city}, ${PLACE.country}. His work: Telerik Academy, ZenGo, Paysafe, Perpetto and betahaus Sofia.`;

// Copied into _site/ as they are.
const STATIC = ['styles.css', 'js', 'assets', 'favicon.ico'];

// Asset fingerprints (cache-busting). styles.css and the JS modules have fixed
// addresses that Cloudflare and browsers keep for 600 s, so right after a
// publish a page could run with the previous styles.css (the title then stopped
// 40px too low until it expired). Give each a ?v=<hash of its content>: changed
// content gets a new address and a fresh fetch, unchanged content keeps its
// address and stays cached. A static host ignores the query and serves the file
// by name, so the files on disk, the publish step and the text/agent files are
// unaffected. A JS file that imports or loads another JS carries that file's
// version in the address too, so a page and its whole module graph always move
// together. Built in dependency order, so a change in a leaf ripples up.
const assetVer = {};  // '/styles.css' -> '1a2b3c4d5e', …
const assetOut = {};  // 'js/masonry.js' -> rewritten text to write into _site/
(() => {
  const h = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 10);
  const src = (rel) => readFileSync(path.join(ROOT, rel));
  const ver = '/js/vendor/masonry.pkgd.min.js';
  assetVer[ver] = h(src('js/vendor/masonry.pkgd.min.js'));
  // masonry.js loads the vendor library by URL at runtime; home.js and work.js
  // import masonry.js. Carry each imported file's version in the address.
  const masonry = src('js/masonry.js').toString().replace(ver, `${ver}?v=${assetVer[ver]}`);
  assetVer['/js/masonry.js'] = h(masonry);
  assetOut['js/masonry.js'] = masonry;
  for (const n of ['home', 'work']) {
    const js = src(`js/${n}.js`).toString().replace('./masonry.js', `./masonry.js?v=${assetVer['/js/masonry.js']}`);
    assetVer[`/js/${n}.js`] = h(js);
    assetOut[`js/${n}.js`] = js;
  }
  for (const rel of ['js/main.js', 'js/next.js', 'js/video.js', 'styles.css']) assetVer['/' + rel] = h(src(rel));
})();

// Add the version query to every fingerprinted css/js address in a built page.
function fingerprint(html) {
  return html.replace(/\b(href|src)="(\/[^"?#]+\.(?:css|js))"/g, (m, attr, url) => (assetVer[url] ? `${attr}="${url}?v=${assetVer[url]}"` : m));
}

const TYPE_LABELS = { quote: 'A Quote', lesson: 'A Lesson', event: 'An Event' };

// ================================================================ helpers

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const slugify = (s) =>
  String(s)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

function dateMs(s) {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(s || '');
  return m ? Date.UTC(+m[3], +m[2] - 1, +m[1]) : NaN;
}
const isoDate = (s) => (Number.isFinite(dateMs(s)) ? new Date(dateMs(s)).toISOString().slice(0, 10) : '');

/* Frontmatter: the block between the two `---` lines at the top of a .md
 * file. One `key: value` per line; lists as `[a, b]` or `- item` lines;
 * values may be wrapped in quotes. */
function parseFrontmatter(raw) {
  raw = raw.replace(/\r\n/g, '\n');
  if (!raw.startsWith('---')) return { fm: {}, body: raw };
  const end = raw.indexOf('\n---', 3);
  if (end === -1) return { fm: {}, body: raw };
  const fm = {};
  const unquote = (s) => {
    s = s.trim();
    return /^(".*"|'.*')$/.test(s) ? s.slice(1, -1) : s;
  };
  let key = null;
  let buf = [];
  const flush = () => {
    if (key === null) return;
    let v = buf.join('\n').trim();
    const lines = v.split('\n').map((l) => l.trim()).filter(Boolean);
    if (v.startsWith('[') && v.endsWith(']')) v = v.slice(1, -1).split(',').map(unquote).filter(Boolean);
    else if (lines.length && lines.every((l) => l.startsWith('- '))) v = lines.map((l) => unquote(l.slice(2)));
    else v = unquote(v);
    fm[key] = v;
  };
  for (const line of raw.slice(3, end).split('\n')) {
    const m = /^([A-Za-z][A-Za-z0-9_]*):\s?(.*)$/.exec(line);
    if (m) {
      flush();
      key = m[1];
      buf = [m[2]];
    } else buf.push(line);
  }
  flush();
  return { fm, body: raw.slice(end + 4).replace(/^\n/, '') };
}

/* Each post / project is a folder, <dir>/<slug>/, holding one .md file (any
 * name) plus its images and any other files (CSS, scenes, diagrams…).
 * The folder name is the URL. Anything starting with _ is skipped, so
 * _draft-folder/ and _notes.md stay private. */
const skipName = (n) => n.startsWith('.') || n.startsWith('_');
const isRelative = (src) => !/^(\/|[a-z][a-z0-9+.-]*:)/i.test(src);

/* Intrinsic pixel size of a PNG or JPEG, read from the file header, so the
 * build can write each content image's width/height and the browser reserves
 * its box before the image loads. Without it the page's layout jumps as each
 * image arrives. The browser's own style is `aspect-ratio: auto w/h`, so the
 * natural ratio still wins once the image loads: the attributes change
 * nothing at rest, they only reserve the box early. No dependency: a few
 * bytes of header parsing. Any other format, or an unreadable file, yields
 * null and no attributes (so, no change). */
const imgDims = new Map(); // image URL -> { w, h }

function jpegSize(buf) {
  let p = 2; // past the SOI marker (FF D8)
  while (p + 1 < buf.length) {
    if (buf[p] !== 0xff) { p++; continue; }
    const marker = buf[p + 1];
    if (marker === 0xff) { p++; continue; } // fill byte
    // Markers with no length: SOI, EOI, TEM, and the restart markers.
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { p += 2; continue; }
    if (p + 4 > buf.length) return undefined; // need more bytes
    // SOF0..SOF15 carry the frame's height/width; skip DHT (C4), JPG (C8), DAC (CC).
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (p + 9 > buf.length) return undefined;
      return { h: buf.readUInt16BE(p + 5), w: buf.readUInt16BE(p + 7) };
    }
    p += 2 + buf.readUInt16BE(p + 2); // skip this segment and continue
  }
  return undefined;
}

function sizeFromBuffer(buf) {
  if (buf.length >= 24 && buf.readUInt32BE(0) === 0x89504e47) {
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) }; // PNG IHDR
  }
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) return jpegSize(buf) || null;
  return null;
}

async function readImageSize(file) {
  let fh;
  try {
    fh = await fs.open(file, 'r');
    const head = Buffer.alloc(65536);
    const { bytesRead } = await fh.read(head, 0, head.length, 0);
    const buf = head.subarray(0, bytesRead);
    const d = sizeFromBuffer(buf);
    if (d === null && buf[0] === 0xff && buf[1] === 0xd8) return jpegSize(await fs.readFile(file)) || null; // SOF past the 64 KB header
    return d;
  } catch {
    return null;
  } finally {
    await fh?.close();
  }
}

// The same, read synchronously for the Markdown image renderer (one-shot build).
function sizeSync(file) {
  try { return sizeFromBuffer(readFileSync(file)); } catch { return null; }
}

// The folder and URL of the item whose body Markdown is being rendered now, so
// the image renderer can size a relative image from the file and reserve its
// box. Set around each body render, restored after (previews nest). noSize
// collects images that got no size (external, or an unreadable/other format).
let imgCtx = null;
const noSize = new Set();
function sizeMarkdownImage(href) {
  if (!isRelative(href)) { noSize.add(href); return null; }
  if (!imgCtx) return null;
  const name = href.replace(/^\.\//, '');
  const d = sizeSync(path.join(imgCtx.folder, name));
  if (!d) noSize.add(imgCtx.url + name);
  return d;
}

/* The smaller AVIF copies of a JPEG, written next to it by
 * scripts/image-sizes.py as <name>.<fingerprint>-<width>.avif. The fingerprint
 * covers the JPEG and that script's recipe, so copies of an earlier version of
 * the picture, or made with earlier settings, are ignored. */
const imgCopies = new Map(); // image URL -> [{ url, w }], narrowest first
const COPY_RECIPE = readFileSync(path.join(ROOT, 'scripts', 'image-sizes.py'), 'utf8').match(/^# >>> recipe[\s\S]*?^# <<< recipe/m)[0];

// On GitHub the message also shows on the summary page of the workflow run.
const warn = (text) => console.log(process.env.GITHUB_ACTIONS ? `::warning::${text}` : `Warning: ${text}`);

async function readImageCopies(file, url) {
  const { dir, name } = path.parse(file);
  const hash = createHash('sha256').update(COPY_RECIPE).update(await fs.readFile(file)).digest('hex').slice(0, 8);
  const copies = (await fs.readdir(dir))
    .filter((n) => n.startsWith(`${name}.${hash}-`) && n.endsWith('.avif'))
    .map((n) => ({ url: url.replace(/[^/]*$/, n), w: Number(n.match(/-(\d+)\.avif$/)[1]) }))
    .sort((a, b) => a.w - b.w);
  imgCopies.set(url, copies);
  if (!copies.length) warn(`${path.relative(ROOT, file)} has no smaller copies, so pages use the full picture. Run scripts/image-sizes.py to make them.`);
}

async function readContent(dir, urlBase) {
  const items = [];
  for (const entry of await fs.readdir(path.join(ROOT, dir), { withFileTypes: true })) {
    const name = entry.name;
    if (skipName(name) || name === 'README.md') continue;
    if (!entry.isDirectory()) {
      if (name.endsWith('.md')) {
        throw new Error(`${dir}/${name}: each one needs its own folder, e.g. ${dir}/${name.replace(/\.md$/, '')}/${name}`);
      }
      continue;
    }
    const slug = name;
    if (slug !== slugify(slug)) {
      throw new Error(`${dir}/${slug}/: folder names use lowercase letters, numbers and dashes only (e.g. "${slugify(slug)}")`);
    }
    const folder = path.join(ROOT, dir, slug);
    const files = (await fs.readdir(folder)).filter((n) => !skipName(n));
    const mds = files.filter((n) => n.endsWith('.md'));
    if (mds.length === 0) continue; // nothing to publish yet (e.g. only _draft.md)
    if (mds.length > 1) {
      throw new Error(`${dir}/${slug}/ has more than one .md file (${mds.join(', ')}). Keep one, or start the others with _ (e.g. _notes.md).`);
    }
    if (files.includes('index.html')) {
      throw new Error(`${dir}/${slug}/index.html: that name is used by the generated page. Rename it (e.g. scene.html).`);
    }
    const { fm, body } = parseFrontmatter(await fs.readFile(path.join(folder, mds[0]), 'utf8'));
    const url = `${urlBase}${slug}/`;
    // `images: [hero.jpg]` means the file in this folder.
    const raw = Array.isArray(fm.images) ? fm.images : fm.images || fm.image ? [fm.images || fm.image] : [];
    const images = raw.map((src) => (isRelative(src) ? url + src.replace(/^\.\//, '') : src));
    // Record the pixel size of every listed image (card/sidebar and gallery),
    // the project cover and the sidebar logo, so each <img> reserves its box
    // before it loads. Relative files with no readable size are reported.
    for (const rel of [...raw, fm.cover, fm.logo]) {
      if (!rel) continue;
      if (!isRelative(rel)) { noSize.add(rel); continue; }
      const name = rel.replace(/^\.\//, '');
      const dims = await readImageSize(path.join(folder, name));
      if (dims) imgDims.set(url + name, dims);
      else noSize.add(url + name);
    }
    // The home page's covers.
    const first = dir === 'projects' && raw[0] && isRelative(raw[0]) && raw[0].replace(/^\.\//, '');
    if (first && files.includes(first)) await readImageCopies(path.join(folder, first), url + first);
    items.push({
      slug,
      folder,
      source: `${dir}/${slug}/${mds[0]}`,
      stylesheet: files.includes('style.css') ? `${url}style.css` : '',
      fm,
      body,
      title: fm.title || '',
      subtitle: fm.subtitle || fm.excerpt || '',
      date: fm.updated || fm.date || '',
      category: fm.category || 'Notes',
      images,
    });
  }
  return items;
}

const postUrl = (p) => `/blog/${p.slug}/`;
const categoryUrl = (cat) => `/blog/${slugify(cat)}/`;
const projectUrl = (p) => `/work/${p.slug}/`;
const absUrl = (p) => (/^https?:/.test(p) ? p : SITE_URL + p);
const typeLabel = (p) => `${TYPE_LABELS[p.fm.type] || 'A Note'} in ${esc(p.category)}`;

function postTitle(p) {
  if (p.title) return p.title;
  if (p.fm.type === 'quote') return p.fm.author ? `A quote by ${p.fm.author}` : 'A quote';
  return p.slug;
}
function postDescription(p) {
  if (p.fm.type === 'quote' && p.fm.quote) return `"${quotePlain(p.fm.quote)}"${p.fm.author ? ` — ${p.fm.author}` : ''}`;
  return p.subtitle;
}
/* What search results and link previews say about a post or project:
 * `description:`, or else the fallback (the quote or the subtitle). It isn't
 * shown on the page. */
const metaDescription = (p, fallback) => p.fm.description || fallback;

/* `author:` is the person a post quotes, so the page says "Quote from ..."
 * or "Lesson from ...", from the post's type, and the name doesn't read as
 * the post's byline. */
const authorLabel = (p) => `${(TYPE_LABELS[p.fm.type] || 'A Note').replace(/^An? /, '')} from ${p.fm.author}`;

/* `quote:` may mark its emphasised part with *stars*: shown semibold on the
 * post page, stripped in plain-text places (meta description, feed). */
const quoteHtml = (q) => esc(q).replace(/\*([^*]+)\*/g, '<em>$1</em>');
const quotePlain = (q) => String(q ?? '').replace(/\*([^*]+)\*/g, '$1');

const dimsAttr = (src) => {
  const d = imgDims.get(src);
  return d ? ` width="${d.w}" height="${d.h}"` : '';
};
const img = (src, alt, attrs = '') => `<img src="${esc(src)}" alt="${esc(alt)}"${dimsAttr(src)}${attrs} />`;

/* An <img> with its AVIF copies, so the browser picks the width its screen
 * needs; the JPEG in the <img> is for browsers without AVIF. `sizes` is the
 * width the picture is drawn at. Without copies it stays a plain <img>. */
function picture(src, sizes, imgTag) {
  const copies = imgCopies.get(src);
  if (!copies?.length) return imgTag;
  const srcset = copies.map((c) => `${esc(c.url)} ${c.w}w`).join(', ');
  return `<picture><source type="image/avif" srcset="${srcset}" sizes="${sizes}" />${imgTag}</picture>`;
}

/* Markdown images with a title, ![alt](x.png "Caption"), become a captioned
 * frame. Images without a title stay plain <img>. */
marked.use({
  renderer: {
    image(href, title, text) {
      let tag = marked.Renderer.prototype.image.call(this, href, null, text);
      // Reserve the box: write the file's real width/height, so the page does
      // not grow as each body image loads. CSS keeps the displayed size.
      const d = sizeMarkdownImage(href);
      if (d && !/\swidth=/.test(tag)) tag = tag.replace('<img ', `<img width="${d.w}" height="${d.h}" `);
      return title ? `<figure class="ak-figure">${tag}<figcaption>${title}</figcaption></figure>` : tag;
    },
  },
});
// marked wraps a lone image in <p>; a <figure> can't sit inside a <p>.
const markdown = (src) => marked.parse(src).replace(/<p>\s*(<figure class="ak-figure">[\s\S]*?<\/figure>)\s*<\/p>/g, '$1');

/* Left edge (styles.css, TYPE REFINEMENTS): a heading's and a drop cap's
 * first glyph is pulled left by its own left side bearing, the heading's
 * ink onto the text column's edge, the drop cap's to where the paragraph's
 * capital stems start. The build sets the bearing inline (--lsb on headings,
 * --dc-lsb on the drop cap's paragraph) from About Beige's bearings at the
 * weight the element is set in, read from the weight tokens in styles.css.
 * scripts/font-metrics.py writes the table. */
const SIDE_BEARINGS = JSON.parse(readFileSync(path.join(ROOT, 'scripts', 'vendor', 'about-beige', 'side-bearings.json'), 'utf8'));
// The "ak" logo as it leaves the header (see `avatar`): inline, so it is there at once.
const LEAVING_LOGO = readFileSync(path.join(ROOT, 'assets', 'favicon', 'icon.svg'), 'utf8').trim()
  .replace('<svg ', '<svg class="ak-avatar-out ak-logo" aria-hidden="true" ');
const STYLES = readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
function bearingsAt(token) {
  const m = STYLES.match(new RegExp(`--w-${token}:\\s*([^;]+);`));
  if (!m) throw new Error(`styles.css has no --w-${token}`);
  const ref = m[1].trim().match(/^var\(--w-([\w-]+)\)$/);
  if (ref) return bearingsAt(ref[1]);
  const table = SIDE_BEARINGS[m[1].trim()];
  if (!table) throw new Error(`No side bearings at weight ${m[1].trim()} (--w-${token}); run scripts/font-metrics.py`);
  return table;
}
const BEARINGS = { bold: bearingsAt('bold'), heavy: bearingsAt('heavy'), normal: bearingsAt('normal') };
// The drop cap lines up with the capitals' stem bearing in body text
// (--lsb-text in styles.css), which has to match the font at --w-normal.
{
  const css = Number((STYLES.match(/--lsb-text:\s*([\d.]+)/) || [])[1]);
  const font = bearingsAt('normal').H / 1000;
  if (css !== font) throw new Error(`styles.css --lsb-text is ${css}; About Beige's H at --w-normal is ${font}. Update --lsb-text.`);
}
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) =>
  e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITIES[e.toLowerCase()] ?? m);
// The first visible character of an HTML fragment.
function firstGlyph(html) {
  for (const m of html.matchAll(/<[^>]*>|([^<]+)/g)) {
    const ch = m[1] !== undefined && [...decode(m[1]).trimStart()][0];
    if (ch) return ch;
  }
  return undefined;
}
// A character's bearing in em (0 if the font has no glyph for it).
const bearing = (table, ch) => (ch && table[ch] != null ? table[ch] / 1000 : 0);
const VOID = new Set(['img', 'br', 'hr', 'input', 'source', 'wbr']);
/* A post's text in parts: the text up to the first heading, then each
 * heading with what follows it up to the next heading of any level. Each
 * part is a <section class="ak-post-part">, so it can appear by itself as it
 * scrolls into the window (PAGE FADE-IN in styles.css). Only headings that
 * are direct children of the text start a part. */
function postParts(html) {
  const cuts = [0];
  let depth = 0;
  for (const m of html.matchAll(/<(\/?)([a-z][a-z0-9]*)\b[^>]*>/gi)) {
    const tag = m[2].toLowerCase();
    if (VOID.has(tag) || m[0].endsWith('/>')) continue;
    if (m[1]) depth--;
    else if (depth++ === 0 && /^h[1-6]$/.test(tag)) cuts.push(m.index);
  }
  return cuts
    .map((at, i) => html.slice(at, cuts[i + 1]))
    .filter((part) => part.trim())
    .map((part) => `<section class="ak-post-part">${part}</section>`)
    .join('\n');
}
// Offsets of the <p>s that are direct children of the fragment.
function topLevelPs(html) {
  const at = [];
  let depth = 0;
  for (const m of html.matchAll(/<(\/?)([a-z][a-z0-9]*)\b[^>]*>/gi)) {
    const tag = m[2].toLowerCase();
    if (VOID.has(tag) || m[0].endsWith('/>')) continue;
    if (m[1]) depth--;
    else if (depth++ === 0 && tag === 'p') at.push(m.index);
  }
  return at;
}
/* Headings get --lsb at --w-bold, their weight. The drop cap's paragraph (a
 * post's first child, a project's first <p>, as the CSS selects them) gets
 * --dc-lsb at the drop cap weight. */
function opticalEdges(html, dropcap) {
  html = html.replace(/<(h[2-6])((?:\s[^>]*)?)>([\s\S]*?)<\/\1>/g, (_, tag, attrs, inner) =>
    `<${tag}${attrs} style="--lsb:${bearing(BEARINGS.bold, firstGlyph(inner))}">${inner}</${tag}>`);
  if (!dropcap) return html;
  const [at] = topLevelPs(html);
  if (at === undefined || (dropcap === 'first-child' && html.slice(0, at).trim())) return html;
  const gt = html.indexOf('>', at);
  const ch = firstGlyph(html.slice(gt + 1, html.indexOf('</p>', gt)));
  return ch ? `${html.slice(0, gt)} style="--dc-lsb:${bearing(BEARINGS.heavy, ch)}"${html.slice(gt)}` : html;
}

// ================================================================ layout

let LAYOUT = '';

// Phosphor icons (MIT), as glyphs of Phosphor's own web fonts, trimmed to the
// icons used (assets/fonts/phosphor-<style>.woff2, see scripts/subset-icons.py).
// {{icon:name}} uses Phosphor's class names: "users" is Regular,
// "feather-fill" / "caret-left-light" the Fill / Light styles. The build
// emits <span class="ak-icon ak-icon-<name> ak-ph-<style>">&#x…;</span>.
// Glyphs, not inline SVG: Chrome on macOS draws SVG with 4x MSAA (stepped
// edges); glyphs get the text's antialiasing.
const ICONS = JSON.parse(readFileSync(path.join(ROOT, 'scripts', 'vendor', 'phosphor', 'icons.json'), 'utf8'));
function icon(name) {
  const ic = ICONS[name];
  if (!ic || name.startsWith('_')) throw new Error(`Unknown icon: ${name} (add it to scripts/vendor/phosphor/icons.json and run scripts/subset-icons.py)`);
  return `<span class="ak-icon ak-icon-${name} ak-ph-${ic.style}" aria-hidden="true">&#x${ic.codepoint};</span>`;
}
const withIcons = (html) => html.replace(/\{\{icon:([\w-]+)\}\}/g, (_, name) => icon(name));

/* Wrap a page's <main> in templates/layout.html. */
function page({ url, title, description, image, nav, main, scripts = '', stylesheet = '', extraMeta = [], noindex = false }) {
  const meta = [
    description && `<meta name="description" content="${esc(description)}" />`,
    noindex ? `<meta name="robots" content="noindex" />` : `<link rel="canonical" href="${esc(absUrl(url))}" />`,
    `<meta property="og:site_name" content="${esc(SITE_NAME)}" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    description && `<meta property="og:description" content="${esc(description)}" />`,
    !noindex && `<meta property="og:url" content="${esc(absUrl(url))}" />`,
    image && `<meta property="og:image" content="${esc(absUrl(image))}" />`,
    `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}" />`,
    ...extraMeta,
  ]
    .filter(Boolean)
    .map((l) => `    ${l}`)
    .join('\n');
  const values = {
    title: esc(title.includes(SITE_NAME) ? title : `${title} — ${SITE_NAME}`),
    meta,
    // A post's own style.css loads after styles.css, so it can override anything.
    styles: stylesheet ? `    <link rel="stylesheet" href="${esc(stylesheet)}" />` : '',
    main,
    scripts,
    active_work: nav === 'work' ? ' is-active' : '',
    active_notes: nav === 'notes' ? ' is-active' : '',
    active_about: nav === 'about' ? ' is-active' : '',
    current_work: nav === 'work' ? ' aria-current="page"' : '',
    current_notes: nav === 'notes' ? ' aria-current="page"' : '',
    current_about: nav === 'about' ? ' aria-current="page"' : '',
    // Header title: the name, and on the home page also "Welcome 👋", shown
    // instead of it on the visit's first page (layout.html's inline script).
    page_title: url === '/'
      ? `<span class="ak-title-greet"><span class="ak-word">Welcome</span> <span class="ak-wave">👋</span></span><span class="ak-title-name">${esc(SITE_NAME)}</span>`
      : esc(SITE_NAME),
    // Header right, linking to /about/: the profile photo, or on /about/
    // (which shows the photo itself) the "ak" logo. Each comes with the other
    // one, which leaves first when the page before had it (PAGE ARRIVAL
    // in styles.css).
    avatar: nav === 'about'
      ? `<a href="/about/" class="ak-avatar is-logo" aria-label="About" aria-current="page"><img class="ak-logo" src="/assets/favicon/icon.svg" width="44" height="44" alt="Alexander Kitov" />${picture('/assets/profile.jpg', '44px', '<img class="ak-avatar-out" src="/assets/profile.jpg" alt="" aria-hidden="true" decoding="sync" />')}</a>`
      : `<a href="/about/" class="ak-avatar" aria-label="About">${picture('/assets/profile.jpg', '44px', '<img src="/assets/profile.jpg" width="378" height="378" alt="Alexander Kitov" />')}${LEAVING_LOGO}</a>`,
    // Footer ©: the build year; js/main.js updates it in the browser.
    year: String(new Date().getFullYear()),
  };
  return LAYOUT.replace(/\{\{(\w+)\}\}/g, (_, k) => values[k] ?? '');
}

/* Structured data for search engines. PERSON is who the site is about: the
 * subject of About and the author of every project and note. build() fills it
 * in, because its sameAs links are read from pages/about.html. */
let PERSON = null;
function structuredData(data, where) {
  const json = JSON.stringify({ '@context': 'https://schema.org', ...data });
  assertNoContact(json, `the structured data of ${where}`);
  return `<script type="application/ld+json">${json.replace(/</g, '\\u003c')}</script>`;
}

// ================================================================ blog

function postCard(p) {
  const meta = `
        <div class="ak-post-meta">
          <span class="ak-date">${esc(p.date)}</span>
          <span class="ak-type">${esc((TYPE_LABELS[p.fm.type] || 'A Note').replace(/^A/, 'a').replace(/^An/, 'an'))} in</span>
          <a class="ak-pill" href="${categoryUrl(p.category)}">${esc(p.category)}</a>
        </div>`;
  if (p.fm.type === 'quote') {
    return `
      <article class="ak-post-grid-item">${meta}
        <div class="ak-quote">
          <div class="ak-quote-text"><a href="${postUrl(p)}" style="color:inherit;text-decoration:none">${quoteHtml(p.fm.quote)}</a></div>
          <div class="ak-quote-author">
            <span class="ak-feather">${icon('feather-fill')}</span>
            <span>${p.fm.author ? esc(authorLabel(p)) : ''}${p.fm.source ? `, <a href="${esc(p.fm.source)}">Source</a>` : ''}</span>
          </div>
        </div>
      </article>`;
  }
  const title = postTitle(p);
  return `
      <article class="ak-post-grid-item">${meta}
        ${p.images[0] ? `<a href="${postUrl(p)}"><img class="ak-post-image" src="${esc(p.images[0])}" alt="${esc(title)}"${dimsAttr(p.images[0])} /></a>` : ''}
        <h2 class="ak-post-title"><a href="${postUrl(p)}">${esc(title)}</a></h2>
        <p class="ak-post-excerpt">${esc(p.subtitle)}</p>
        <a class="ak-arrow-link" href="${postUrl(p)}">Read More...</a>
      </article>`;
}

const listingDescription = (category) =>
  category ? `Posts about ${category} by ${SITE_NAME}.` : `Notes on product, UX, trust and decisions by ${SITE_NAME}: a lesson from Slack's onboarding, first principles, and the story behind a TEDxBG talk.`;

/* The scripts of a page with a Masonry grid: js/<name>.js, plus preloads for
 * the two files it goes on to load. Phones don't use Masonry (js/masonry.js),
 * so they skip the library. */
const masonryScripts = (name) => [
  '<link rel="modulepreload" href="/js/masonry.js" />',
  '<link rel="preload" href="/js/vendor/masonry.pkgd.min.js" as="script" media="(min-width: 761px)" />',
  `<script type="module" src="/js/${name}.js"></script>`,
].map((l) => `    ${l}`).join('\n');

/* Notes (all posts, /blog/) and each category page share this listing. A
 * category repeats a few cards from Notes, so it stays out of search results
 * (noindex) and the sitemap. */
function listingPage({ posts, allPosts, categories, activeCategory }) {
  const pill = (href, label, active) =>
    `<a class="ak-pill${active ? ' is-active' : ''}" href="${href}">${esc(label)}</a>`;
  const pills = [
    pill('/blog/', `All (${allPosts.length})`, !activeCategory),
    ...categories.map((c) => pill(categoryUrl(c.name), `${c.name} (${c.posts.length})`, c.name === activeCategory)),
  ].join('\n        ');
  const main = `    <main class="ak-content">
      <h1 class="ak-listing-h1">${activeCategory ? `📓 / ${esc(activeCategory)}` : 'Notes 📓'}</h1>
      <nav class="ak-pills" aria-label="Categories">
        ${pills}
      </nav>
      <div class="ak-post-grid" data-post-grid>
        <div class="ak-post-grid-gutter" aria-hidden="true"></div>${posts.map(postCard).join('')}
      </div>
    </main>`;
  return page({
    url: activeCategory ? categoryUrl(activeCategory) : '/blog/',
    title: activeCategory || 'Notes',
    description: listingDescription(activeCategory),
    noindex: Boolean(activeCategory),
    nav: 'notes',
    main,
    scripts: masonryScripts('home'),
  });
}

/* Prev / next, the one component blog posts and project pages share
 * (.ak-prevnext in styles.css). It goes between the header and <main>.
 * href(item) is the neighbour's URL, label(item) its link text as HTML.
 * Carets: Phosphor Light. */
function prevNext(prev, next, href, label) {
  const link = (item, dir) => {
    if (!item) return '';
    return dir === 'prev'
      ? `<a class="ak-prevnext-link is-prev" href="${href(item)}" rel="prev">${icon('caret-left-light')}${label(item)}</a>`
      : `<a class="ak-prevnext-link is-next" href="${href(item)}" rel="next">${label(item)}${icon('caret-right-light')}</a>`;
  };
  return `    <nav class="ak-prevnext" aria-label="Previous and next">
      ${[link(prev, 'prev'), link(next, 'next')].filter(Boolean).join('\n      ')}
    </nav>
`;
}

/* Post and project pages tell the browser to fetch the HTML of their
 * previous and next page ahead of the click (speculation rules: plain JSON
 * the browser reads, no script of ours; browsers without them ignore it).
 * Returns a `<script type="speculationrules">` for the end of the body
 * (empty if there is no neighbour). */
function prefetchList(urls) {
  const list = urls.filter(Boolean);
  if (!list.length) return '';
  const rules = { prefetch: [{ source: 'list', urls: list, eagerness: 'immediate' }] };
  return `    <script type="speculationrules">\n    ${JSON.stringify(rules)}\n    </script>`;
}

/* Hero: the title and the line under it, the one component blog posts and
 * project pages share (.ak-hero in styles.css), so both have the same sizes
 * and spacing. titleHtml and subHtml are HTML; subHtml may be empty. Quote
 * posts pass quote: true (the quote is the title, the author the line). */
function hero(titleHtml, subHtml, { quote = false } = {}) {
  return `<div class="ak-hero${quote ? ' is-quote' : ''}">
        <h1>${titleHtml}</h1>${subHtml ? `\n        <p>${subHtml}</p>` : ''}
      </div>`;
}

/* The hero of a post: the title and the line under it. Quote posts put the
 * quote in the title and the author in the line. Shared by the post page and
 * by the scroll-to-next preview, so both are identical. */
function postHero(p) {
  const title = postTitle(p);
  return p.fm.type === 'quote'
    ? hero(
      `<span class="ak-qm ak-qm-open">“</span>${quoteHtml(p.fm.quote)}<span class="ak-qm ak-qm-close">”</span>`,
      p.fm.author ? `<span class="ak-feather">${icon('feather-fill')}</span> ${esc(authorLabel(p))}` : '',
      { quote: true })
    : hero(esc(title), p.subtitle ? esc(p.subtitle) : '');
}

/* A post's sidebar (the bordered box: image and metadata, in the original's
 * order for each post type). Shared by the post page and the preview. */
function postSide(p) {
  const type = p.fm.type;
  const isQuote = type === 'quote';
  const title = postTitle(p);
  const typeWord = (TYPE_LABELS[type] || 'A Note').replace(/^An?/, (m) => m.toLowerCase());
  const side = {
    author: !isQuote && p.fm.author
      ? `<div class="ak-side-author"><span class="ak-feather">${icon('feather-fill')}</span> ${esc(authorLabel(p))}</div>` : '',
    link: p.fm.source
      ? `<div class="ak-side-link"><a href="${esc(p.fm.source)}" target="_blank" rel="noopener">Read more here</a></div>` : '',
    type: `<div class="ak-side-type">${esc(typeWord)} in <a class="ak-side-chip" href="${categoryUrl(p.category)}">${esc(p.category)}</a></div>`,
    date: p.date ? `<time class="ak-side-date" datetime="${isoDate(p.date)}">${esc(p.date)}</time>` : '',
    loc: p.fm.location
      ? `<div class="ak-side-loc"><a href="${esc(p.fm.location)}" target="_blank" rel="noopener">${icon('map-pin-fill')} Location</a></div>` : '',
  };
  const order = { quote: ['link', 'type', 'date'], event: ['date', 'type', 'link', 'loc'] }[type] || ['author', 'link', 'type', 'date', 'loc'];
  const sideMeta = order.map((k) => side[k]).filter(Boolean).join('\n              ');
  return `<aside class="ak-post-side">
          <div class="ak-side-box">
            ${p.images[0] ? img(p.images[0], title, ' decoding="sync" fetchpriority="high"') : ''}
            <div class="ak-side-meta">
              ${sideMeta}
            </div>
          </div>
        </aside>`;
}

/* The body blocks from the start up to (not including) the first heading of
 * any level: what the scroll-to-next preview shows of the next item's text.
 * The runtime trims it further to about half the sidebar's height. Mirrors
 * postParts()/opticalEdges()'s tag walk so a heading inside a block doesn't
 * count. */
function bodyLeadIn(html) {
  let depth = 0;
  let cut = html.length;
  for (const m of html.matchAll(/<(\/?)([a-z][a-z0-9]*)\b[^>]*>/gi)) {
    const tag = m[2].toLowerCase();
    if (VOID.has(tag) || m[0].endsWith('/>')) continue;
    if (m[1]) { depth--; continue; }
    if (depth === 0 && /^h[1-6]$/.test(tag)) { cut = m.index; break; }
    depth++;
  }
  return html.slice(0, cut).trim();
}

/* The preview sits on the previous item's page, so relative asset URLs from a
 * post's Markdown body (e.g. "photo.jpg") would resolve against that page and
 * 404. Root them at the previewed post's own folder. The hero and sidebar
 * images already carry absolute URLs, so they pass through unchanged. */
function rootPreviewAssets(html, base) {
  const abs = (u) => (isRelative(u) ? base + u.replace(/^\.\//, '') : u);
  return html
    .replace(/\b(src|poster)="([^"]*)"/gi, (_, a, u) => `${a}="${abs(u)}"`)
    .replace(/\bsrcset="([^"]*)"/gi, (_, list) => `srcset="${list.split(',').map((s) => {
      const parts = s.trim().split(/\s+/);
      if (parts[0]) parts[0] = abs(parts[0]);
      return parts.join(' ');
    }).join(', ')}"`);
}

/* The scroll-to-next preview of a post: the top of its real page (hero,
 * sidebar, the start of the body), built from the same source so it matches
 * exactly. No gallery, no "Read more …", no tags. */
function postPreview(p) {
  const save = imgCtx;
  imgCtx = { folder: p.folder, url: postUrl(p) };
  const lead = bodyLeadIn(opticalEdges(markdown(p.body), 'first-child'));
  imgCtx = save;
  const bodyHtml = lead ? `
          <article class="ak-post-body">
            ${rootPreviewAssets(postParts(lead), postUrl(p))}
          </article>` : '';
  return `${postHero(p)}
      <div class="ak-post-body-wrap">
        ${postSide(p)}
        <div class="ak-post-main">${bodyHtml}
        </div>
      </div>`;
}

/* The scroll-to-next block for a post or project page: a visually hidden link
 * for keyboard and no-JavaScript visitors, the empty live container (inert, so
 * it is out of the tab order and the accessibility tree and has no click
 * area), and the preview itself inside an inert <template> so its text never
 * renders — search engines don't see it, and js/next.js clones it in. The
 * container carries the page's own class, so its parts reveal and are spaced
 * exactly as on the real page. */
function nextBlock(url, title, kind, previewHtml) {
  return `    <a class="ak-next-skip ak-sr-only" href="${url}">Next: ${esc(title)}</a>
    <div class="ak-next ak-${kind}-page" aria-hidden="true" inert data-next-href="${url}"></div>
    <script>/* Back/Forward and reload restore the scroll before js/next.js has built the
      preview, which would clamp it to the short page. Only for those, give the empty
      box about three screens so the page is tall enough; js/next.js replaces this with
      the final height the moment it measures the preview (one min-height step, no dip or
      jump), and, if that never happens (script off or nothing to build), it clears on
      load, so no one is left with blank space. */
    (function(){var b=document.currentScript.previousElementSibling,n=performance.getEntriesByType('navigation')[0];
    if(b&&n&&(n.type==='back_forward'||n.type==='reload')){b.style.minHeight='300vh';
    addEventListener('load',function(){if(!b.children.length)b.style.minHeight='';});}})();</script>
    <template class="ak-next-tpl">
      ${previewHtml}
    </template>`;
}

function postPage(p, prev, next, categories, scrollNext) {
  imgCtx = { folder: p.folder, url: postUrl(p) };
  const type = p.fm.type;
  const isQuote = type === 'quote';
  const title = postTitle(p);
  const head = postHero(p);
  const body = isQuote
    ? (p.body.trim() ? postParts(opticalEdges(markdown(p.body), 'first-child')) : '')
    : postParts(opticalEdges(markdown(p.body), 'first-child')) +
      (p.images.length > 1 ? `<div class="ak-post-gallery">${p.images.slice(1).map((s) => img(s, title)).join('')}</div>` : '');

  // "Read more ..." pills: All first (the Notes page), then each category.
  const allCount = categories.reduce((n, c) => n + c.posts.length, 0);
  const cats = [
    `<a class="ak-pill" href="/blog/">${esc(`All (${allCount})`)}</a>`,
    ...categories.map((c) => `<a class="ak-pill" href="${categoryUrl(c.name)}">${esc(`${c.name} (${c.posts.length})`)}</a>`),
  ].join('\n              ');

  const main = `${prevNext(prev, next, postUrl, typeLabel)}    <main class="ak-post-page">
      ${head}
      <div class="ak-post-body-wrap">
        ${postSide(p)}
        <div class="ak-post-main">${body ? `
          <article class="ak-post-body">
            ${body}
          </article>` : ''}
          <section class="ak-post-cats">
            <p class="ak-post-cats-label" style="--lsb:${bearing(BEARINGS.normal, 'R')}">Read more …</p>
            <nav class="ak-pills" aria-label="Categories">
              ${cats}
            </nav>
          </section>
        </div>
      </div>
    </main>
${scrollNext ? nextBlock(postUrl(scrollNext), postTitle(scrollNext), 'post', postPreview(scrollNext)) : ''}`;

  // A quoted person is not the author of the note.
  const ld = {
    '@type': 'BlogPosting',
    headline: title,
    description: metaDescription(p, postDescription(p)) || undefined,
    datePublished: isoDate(p.date) || undefined,
    image: p.images[0] ? absUrl(p.images[0]) : undefined,
    author: PERSON,
    mainEntityOfPage: absUrl(postUrl(p)),
  };
  return page({
    url: postUrl(p),
    title,
    description: metaDescription(p, postDescription(p)),
    image: p.images[0],
    nav: 'notes', // NOTES is a post's section, as WORK is a project's
    main,
    stylesheet: p.stylesheet,
    scripts: [
      scrollNext && '    <script type="module" src="/js/next.js"></script>',
      prefetchList([prev && postUrl(prev), next && postUrl(next), scrollNext && postUrl(scrollNext)]),
    ].filter(Boolean).join('\n'),
    extraMeta: [
      `<meta property="og:type" content="article" />`,
      p.date && `<meta property="article:published_time" content="${isoDate(p.date)}" />`,
      // Preload the sidebar image (the one the scroll-to-next hand-over lands
      // on) so it is ready for the first paint and never flashes in empty.
      p.images[0] && `<link rel="preload" as="image" href="${esc(p.images[0])}" fetchpriority="high" />`,
      structuredData(ld, postUrl(p)),
    ].filter(Boolean),
  });
}

// ================================================================ work

/* The width of a home page cover: the window less --gutter-page on both
 * sides, and from 761px two columns with --work-gap between them (styles.css).
 * Straight lines through those rules, within 3px of the real width. */
const COVER_SIZES = '(max-width: 390px) calc(100vw - 28px), (max-width: 760px) calc(87.1vw + 22px), (max-width: 1455px) calc(37.5vw + 50px), 41vw';
/* The first cover is the largest thing on the first screen, so it loads ahead
 * of everything else. The second is on the first screen too (beside it, or
 * just under it on phones). The rest load as they come near the window. */
const coverLoading = (i) => [' fetchpriority="high"', ''][i] ?? ' loading="lazy"';

function workPage(projects) {
  const pills = [
    `<button type="button" class="ak-pill is-active" data-slug-pill="">All (${projects.length})</button>`,
    ...projects.map((p) => `<button type="button" class="ak-pill" data-slug-pill="${p.slug}">${esc(p.title || p.slug)}</button>`),
  ].join('\n        ');
  const tiles = projects
    .map(
      (p, i) => `
        <div class="ak-work-tile" data-slug="${p.slug}">
          <a href="${projectUrl(p)}">
            ${p.images[0] ? picture(p.images[0], COVER_SIZES, img(p.images[0], p.title, coverLoading(i))) : ''}
            <div class="ak-work-tile-title">${esc(p.title || p.slug)}</div>
          </a>
        </div>`
    )
    .join('');
  const main = `    <main class="ak-work-page">
      <h1 class="ak-listing-h1">Building products people love</h1>
      <div class="ak-pills" data-pills>
        ${pills}
      </div>
      <div class="ak-work-grid" data-work-grid>
        <div class="ak-work-grid-sizer" aria-hidden="true"></div>
        <div class="ak-work-grid-gutter" aria-hidden="true"></div>${tiles}
      </div>
    </main>`;
  return page({
    url: '/',
    title: SITE_NAME,
    description: HOME_DESCRIPTION,
    nav: 'work',
    main,
    scripts: masonryScripts('work'),
    // The site's name in Google results:
    // https://developers.google.com/search/docs/appearance/site-names
    extraMeta: [structuredData({
      '@type': 'WebSite',
      name: SITE_NAME,
      alternateName: [ALT_NAME, new URL(SITE_URL).host],
      url: absUrl('/'),
    }, '/')],
  });
}

/* `![alt](name.mp4)` in a gallery: a muted, looping video without
 * controls, with name.jpg beside it as its poster. js/video.js plays it while
 * it is on screen and pauses it on a click; until then the video isn't
 * loaded and the poster shows. The poster's pixel size reserves the box, so
 * it has to have the video's proportions. Any other line returns ''. */
function galleryVideo(line, p) {
  const [, alt, src] = line.match(/^\s*!\[([^\]]*)\]\(([^)\s]+\.mp4)\)\s*$/) || [];
  if (!src) return '';
  const poster = src.replace(/\.mp4$/, '.jpg');
  let size;
  try { size = jpegSize(readFileSync(path.join(p.folder, poster))); } catch { /* no such file: reported below */ }
  if (!size) throw new Error(`${p.source}: the video ${src} needs a poster picture. Put a JPEG named ${poster} next to it.`);
  return `<video muted loop playsinline preload="none" disablepictureinpicture disableremoteplayback poster="${esc(poster)}" width="${size.w}" height="${size.h}" aria-label="${esc(alt)}"><source src="${esc(src)}" type="video/mp4" /></video>`;
}

/* Captioned gallery under a project's body and sidebar, as on the original
 * project pages: everything after a `<!-- gallery -->` line in the .md file.
 * Each `## Caption` starts a row: the heading and its text on the left, the
 * images (`![alt](file.jpg)` lines) after it on the right, one under the
 * other. A line with an .mp4 becomes a video. A `<!-- row -->` line starts
 * another row of the same section, without a heading or a rule above it. */
const GALLERY_ROW = /^<!--\s*row\s*-->\s*/;
function projectGallery(md, p) {
  return `
      <section class="ak-project-rows">${md
    .split(/^(?=## |<!--\s*row\s*-->\s*$)/m)
    .filter((chunk) => chunk.replace(GALLERY_ROW, '').trim())
    .map((chunk) => {
      const lines = chunk.replace(GALLERY_ROW, '').split('\n');
      const isImg = (l) => /^\s*!\[[^\]]*\]\([^)]+\)\s*$/.test(l);
      const caption = opticalEdges(marked.parse(lines.filter((l) => !isImg(l)).join('\n')), null);
      const images = lines.filter(isImg).map((l) => galleryVideo(l, p) || marked.parseInline(l.trim())).join('');
      return `
        <div class="ak-project-row${GALLERY_ROW.test(chunk) ? ' is-continued' : ''}">
          <div class="ak-project-caption">${caption}</div>
          <div class="ak-project-images">${images}</div>
        </div>`;
    })
    .join('')}
      </section>`;
}

/* Gives a project's section headings ids, made from their text, so a section
 * can be linked to. A second heading with the same text gets "-2". */
function headingIds() {
  const used = new Map();
  return (html) => html.replace(/<(h[2-6])((?:\s[^>]*)?)>([\s\S]*?)<\/\1>/g, (_, tag, attrs, inner) => {
    const id = slugify(decode(inner.replace(/<[^>]*>/g, ''))) || 'section';
    const n = (used.get(id) || 0) + 1;
    used.set(id, n);
    return `<${tag} id="${id}${n > 1 ? `-${n}` : ''}"${attrs}>${inner}</${tag}>`;
  });
}

// "01.2022 - 02.2023": each month in a <time>, the rest as it is.
const dateHtml = (s) => esc(s).replace(/(?<![\d.])(\d{2})\.(\d{4})(?!\d)/g, '<time datetime="$2-$1">$&</time>');

/* The Disclaimer in a project's text, `<em><strong>Disclaimer:</strong>
 * …</em>` in its own paragraph or at the end of one, becomes an item like
 * the sidebar's details. Returns the text without it, and the item. */
const DISCLAIMER = /\s*<em><strong>(Disclaimer:)<\/strong>\s*([\s\S]*?)<\/em>/;
function splitDisclaimer(html) {
  let item = '';
  const text = html.replace(DISCLAIMER, (_, label, inner) => {
    item = `<dl class="ak-project-details ak-project-disclaimer"><dt>${label}</dt><dd>${inner}</dd></dl>`;
    return '';
  });
  return [item ? text.replace(/<p>\s*<\/p>\s*/, '') : html, item];
}

/* A project's sidebar (logo or title, the details list, the link). Shared by
 * the project page and the scroll-to-next preview. */
function projectSide(p) {
  const fm = p.fm;
  const title = p.title || p.slug;
  const own = (src) => (isRelative(src) ? projectUrl(p) + src.replace(/^\.\//, '') : src);
  const dl = [
    fm.client && `<dt>Client:</dt><dd>${esc(fm.client)}</dd>`,
    fm.position && `<dt>Position:</dt><dd>${String(fm.position).split(' | ').map(esc).join('<br>')}</dd>`,
    fm.achievements && `<dt>Achievements:</dt><dd>${esc(fm.achievements)}</dd>`,
    p.date && `<dt>Date:</dt><dd>${dateHtml(p.date)}</dd>`,
  ].filter(Boolean).join('');
  return `<aside class="ak-project-side">
          ${fm.logo ? `<img class="ak-project-logo" src="${esc(own(fm.logo))}" alt="${esc(title)}"${dimsAttr(own(fm.logo))} />` : `<h3>${esc(title.toLowerCase())}</h3>`}
          <dl class="ak-project-details">${dl}</dl>
          ${fm.link ? `<a class="ak-project-link" href="${esc(fm.link)}" target="_blank" rel="noopener">View Project</a>` : ''}
        </aside>`;
}

/* The scroll-to-next preview of a project: the top of its real page (hero, the
 * cover where it has one, the sidebar and the start of the body), from the same
 * source. No gallery, no disclaimer. */
function projectPreview(p) {
  const fm = p.fm;
  const title = p.title || p.slug;
  const own = (src) => (isRelative(src) ? projectUrl(p) + src.replace(/^\.\//, '') : src);
  const cover = fm.cover ? own(fm.cover) : '';
  const heroHtml = hero(esc(title), p.subtitle ? esc(p.subtitle) : '');
  // The next project's title, subtitle and cover only (no body, no sidebar):
  // the reader notices the handover, then the rest comes on the real page.
  if (cover) {
    return `<div class="ak-project-inner is-head">
      ${heroHtml}
      </div>
      <div class="ak-project-cover">${img(cover, title)}</div>`;
  }
  return `<article class="ak-project-inner">
      ${heroHtml}${p.images[0] ? `
      <div class="ak-project-body-wrap"><div class="ak-project-main">${img(p.images[0], title)}</div></div>` : ''}
      </article>`;
}

function projectPage(p, prev, next, scrollNext) {
  imgCtx = { folder: p.folder, url: projectUrl(p) };
  const fm = p.fm;
  const title = p.title || p.slug;
  const own = (src) => (isRelative(src) ? projectUrl(p) + src.replace(/^\.\//, '') : src);
  // `cover:` is the full-width image between the hero and the body (the main
  // column then has no image of its own); `logo:` takes the place of the
  // sidebar's italic title.
  const cover = fm.cover ? own(fm.cover) : '';
  const [bodyMd, galleryMd] = p.body.split(/^<!--\s*gallery\s*-->\s*$/m);
  const [bodyHtml, disclaimer] = splitDisclaimer(marked.parse(bodyMd));
  const heroHtml = hero(esc(title), p.subtitle ? esc(p.subtitle) : '');
  const withIds = headingIds();
  const textHtml = withIds(opticalEdges(bodyHtml, 'first-of-type'));
  const galleryHtml = galleryMd ? withIds(projectGallery(galleryMd, p)) : '';
  const main = `${prevNext(prev, next, projectUrl, (item) => esc(item.title || item.slug))}    <main class="ak-project-page">
      <${cover ? 'div' : 'article'} class="ak-project-inner${cover ? ' is-head' : ''}">
      ${heroHtml}${cover ? `
      </div>
      <div class="ak-project-cover">${img(cover, title, ' decoding="sync" fetchpriority="high"')}</div>
      <article class="ak-project-inner">` : ''}
      <div class="ak-project-body-wrap">
        <div class="ak-project-main">
          ${p.images[0] && !cover ? img(p.images[0], title) : ''}
          <div class="ak-project-body">${textHtml}</div>${disclaimer && `
          ${disclaimer}`}
          ${p.images.length > 1 ? `<div class="ak-project-gallery">${p.images.slice(1).map((s) => img(s, title)).join('')}</div>` : ''}
        </div>
        ${projectSide(p)}
      </div>${galleryHtml}
      </article>
    </main>
${scrollNext ? nextBlock(projectUrl(scrollNext), scrollNext.title || scrollNext.slug, 'project', projectPreview(scrollNext)) : ''}`;
  const ld = {
    '@type': 'Article',
    headline: title,
    description: metaDescription(p, p.subtitle) || undefined,
    image: p.images[0] ? absUrl(p.images[0]) : undefined,
    author: PERSON,
    mainEntityOfPage: absUrl(projectUrl(p)),
  };
  return page({
    url: projectUrl(p),
    title: fm.search_title || title,
    description: metaDescription(p, p.subtitle),
    image: p.images[0],
    nav: 'work',
    main,
    stylesheet: p.stylesheet,
    scripts: [
      galleryHtml.includes('<video') && '    <script type="module" src="/js/video.js"></script>',
      scrollNext && '    <script type="module" src="/js/next.js"></script>',
      prefetchList([prev && projectUrl(prev), next && projectUrl(next), scrollNext && projectUrl(scrollNext)]),
    ].filter(Boolean).join('\n'),
    extraMeta: [
      // Preload the cover (the page's largest image, and the one the
      // scroll-to-next hand-over lands on): fetched early and at high priority
      // so it is ready for the first paint and never flashes in empty.
      cover && `<link rel="preload" as="image" href="${esc(cover)}" fetchpriority="high" />`,
      structuredData(ld, projectUrl(p)),
    ].filter(Boolean),
  });
}

// ================================================================ other

async function readFragment(name) {
  const html = await fs.readFile(path.join(ROOT, 'pages', name), 'utf8');
  return withIcons(html.replace(/^\s*<!--[\s\S]*?-->\s*\n/, '').replace(/\s+$/, ''))
    .replaceAll('{{job_title}}', esc(ROLE.title))
    .replaceAll('{{company}}', esc(ROLE.company))
    .replaceAll('{{company_url}}', esc(ROLE.url));
}

function redirectPage(to) {
  const target = esc(to);
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Moved</title>
    <link rel="canonical" href="${esc(absUrl(to))}" />
    <meta http-equiv="refresh" content="0; url=${target}" />
  </head>
  <body>
    <p>This page has moved to <a href="${target}">${esc(absUrl(to))}</a>.</p>
  </body>
</html>
`;
}

async function readRedirects() {
  let text = '';
  try {
    text = await fs.readFile(path.join(ROOT, 'redirects.txt'), 'utf8');
  } catch {
    return [];
  }
  return text
    .split('\n')
    .map((l) => l.replace(/#.*/, '').trim())
    .filter(Boolean)
    .map((l, i) => {
      const [from, to, extra] = l.split(/\s+/);
      if (!to || extra || !from.startsWith('/')) throw new Error(`redirects.txt: can't read "${l}". Use: /old-path /new-path/`);
      return { from: from.replace(/\/+$/, '') || '/', to };
    });
}

function feedXml(posts) {
  const items = posts
    .map((p) => {
      const url = absUrl(postUrl(p));
      const ms = dateMs(p.date);
      return [
        '    <item>',
        `      <title>${esc(postTitle(p))}</title>`,
        `      <link>${url}</link>`,
        `      <guid isPermaLink="true">${url}</guid>`,
        Number.isFinite(ms) && `      <pubDate>${new Date(ms).toUTCString()}</pubDate>`,
        `      <category>${esc(p.category)}</category>`,
        `      <description>${esc(postDescription(p))}</description>`,
        '    </item>',
      ].filter(Boolean).join('\n');
    })
    .join('\n');
  const latest = Math.max(0, ...posts.map((p) => dateMs(p.date)).filter(Number.isFinite));
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${SITE_NAME}</title>
    <link>${SITE_URL}/blog/</link>
    <atom:link href="${SITE_URL}/feed.xml" rel="self" type="application/rss+xml" />
    <description>Notes on product, life, and people.</description>
    <language>en</language>
    <lastBuildDate>${new Date(latest).toUTCString()}</lastBuildDate>
${items}
  </channel>
</rss>
`;
}

/* No <lastmod>: a post's date is when it was written, not when its page last
 * changed, and Google ignores dates that don't match the page. */
function sitemapXml(urls) {
  const body = urls
    .map((u) => `  <url>\n    <loc>${absUrl(u)}</loc>\n  </url>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${body}
</urlset>
`;
}

// ================================================================ text version for AI assistants

/* /llms-full.txt (the whole site as one Markdown file) and /llms.txt (its
 * index, in the llmstxt.org format), written from the same Markdown,
 * pages/about.html and ROLE as the pages. */

// pages/about.html, taken apart: the LinkedIn and X links (rel="me"), the
// Experience list, and the rest as Markdown.
function readAbout(html) {
  const links = [...html.matchAll(/<a\b[^>]*\bhref="(https?:[^"]+)"[^>]*\brel="me\b[^>]*>([\s\S]*?)<\/a>/g)]
    .map(([, url, label]) => ({ url: decode(url), name: htmlToMd(label) }));
  const [experience = ''] = html.match(/<section class="[^"]*\bak-exp\b[\s\S]*?<\/section>/) || [];
  const jobs = [...experience.matchAll(/<h3>([\s\S]*?)<\/h3>\s*<p class="when">([\s\S]*?)<\/p>\s*<p>([\s\S]*?)<\/p>/g)]
    .map(([, title, when, result]) => ({ title: htmlToMd(title), when: htmlToMd(when), result: htmlToMd(result) }));
  const rest = html
    .replace(experience, '')
    .replace(/<h1\b[\s\S]*?<\/h1>/, '')
    .replace(/<div class="ak-about-social">[\s\S]*?<\/div>/, '')
    // An endorsement: its count goes behind the skill's name.
    .replace(/<div class="ak-endorse-circle"[\s\S]*?class="num">(\d+)<[\s\S]*?<\/div>\s*<div>\s*<h3>([\s\S]*?)<\/h3>/g, '<div><h3>$2 ($1 endorsements)</h3>')
    .replace(/<div class="lbl">([\s\S]*?)<\/div>/g, '<li>$1</li>');
  return { links, jobs, text: htmlToMd(rest) };
}

// The HTML of pages/about.html as Markdown. Its <h2>s become ###, under the
// text file's own "## About".
function htmlToMd(html) {
  return decode(html
    .replace(/<span class="ak-icon ak-icon-linkedin-logo[^>]*>[^<]*<\/span>(?=\s*:)/g, '(LinkedIn)')
    .replace(/<span class="ak-icon[^>]*>[^<]*<\/span>/g, '')
    .replace(/\s+/g, ' ')
    .replace(/<a\b[^>]*\bhref="([^"]*)"[^>]*>(.*?)<\/a>/g, (_, href, text) => `[${text.trim()}](${absUrl(href)})`)
    .replace(/<strong>(.*?)<\/strong>/g, '**$1**')
    .replace(/<em>(.*?)<\/em>/g, '*$1*')
    .replace(/<h([2-5])[^>]*>\s*(.*?)\s*<\/h\1>/g, (_, n, text) => `\n\n${'#'.repeat(Number(n) + 1)} ${text}\n\n`)
    .replace(/<li>\s*(.*?)\s*<\/li>/g, '\n- $1\n')
    .replace(/<br\s*\/?>\s*/g, '\n')
    .replace(/<\/p>/g, '\n\n')
    .replace(/<[^>]*>/g, ''))
    .split('\n').map((l) => l.trim()).join('\n')
    .replace(/\n{2,}(?=- )/g, '\n').replace(/(^#.*)\n(?=- )/gm, '$1\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/* A post's or project's Markdown for the text file: its headings start at
 * `level`, links and pictures carry their full address, a video is a link. */
function textMd(md, url, level) {
  const full = (src) => (isRelative(src) && !src.startsWith('#') ? SITE_URL + url + src.replace(/^\.\//, '') : absUrl(src));
  const parts = md.replace(/<!--[\s\S]*?-->/g, '').split(/(^```[\s\S]*?^```)/m); // odd entries: code blocks
  const depths = parts.filter((_, i) => i % 2 === 0).flatMap((t) => [...t.matchAll(/^(#{1,6}) /gm)].map((m) => m[1].length));
  const shift = level - Math.min(...depths);
  return parts
    .map((t, i) => (i % 2 ? t : t
      .replace(/^(#{1,6}) /gm, (_, h) => `${'#'.repeat(Math.min(6, h.length + shift))} `)
      .replace(/!\[([^\]]*)\]\(([^)\s]+\.mp4)\)/g, '[Video: $1]($2)')
      .replace(/\]\(([^)\s]+)/g, (_, src) => `](${full(src)}`)))
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const fields = (list) => list.filter(([, value]) => value).map(([name, value]) => `- ${name}: ${value}`).join('\n');
const blocks = (...list) => list.filter(Boolean).join('\n\n');

function projectText(p) {
  const [, , disclaimer] = p.body.match(DISCLAIMER) || [];
  const url = projectUrl(p);
  return blocks(
    `### ${p.title || p.slug}`,
    p.subtitle,
    fields([
      ['Page', absUrl(url)],
      ['Client', p.fm.client],
      ['Position', p.fm.position && String(p.fm.position).split(' | ').join('; ')],
      ['Achievements', p.fm.achievements],
      ['Date', p.date],
      ['Project link', p.fm.link],
      ['Disclaimer', disclaimer && textMd(disclaimer, url, 4)],
    ]),
    textMd(p.body.replace(DISCLAIMER, ''), url, 4)
  );
}

function noteText(p) {
  const isQuote = p.fm.type === 'quote';
  return blocks(
    `### ${postTitle(p)}`,
    isQuote ? `> “${quotePlain(p.fm.quote)}”` : p.subtitle,
    p.fm.author && authorLabel(p),
    fields([
      ['Page', absUrl(postUrl(p))],
      ['Type', `${TYPE_LABELS[p.fm.type] || 'A Note'} in [${p.category}](${absUrl(categoryUrl(p.category))})`],
      ['Date', isoDate(p.date) || p.date],
      ['Source', p.fm.source],
      ['Location', p.fm.location],
    ]),
    textMd(p.body, postUrl(p), 4)
  );
}

function llmsFullTxt({ about, projects, posts }) {
  return `${blocks(
    `# ${SITE_NAME}`,
    `> ${HOME_DESCRIPTION}`,
    fields([
      ['Name', SITE_NAME],
      ['Current role', `${ROLE.title} at [${ROLE.company}](${ROLE.url})`],
      ['City', `${PLACE.city}, ${PLACE.country}`],
      ...about.links.map((l) => [l.name, l.url]),
    ]),
    '## Experience',
    about.jobs.map((j) => `- **${j.title}** (${j.when}): ${j.result}`).join('\n'),
    '## About',
    fields([['Page', absUrl('/about/')]]),
    about.text,
    '## Projects',
    fields([['Page', absUrl('/')]]),
    ...projects.map(projectText),
    '## Notes',
    fields([['Page', absUrl('/blog/')]]),
    ...posts.map(noteText)
  )}\n`;
}

function llmsTxt({ projects, posts, categories }) {
  const list = (items) => items.map(([name, url, about]) => `- [${name}](${absUrl(url)})${about ? `: ${about}` : ''}`).join('\n');
  const noteAbout = (p) => [
    p.fm.type === 'quote' ? `“${quotePlain(p.fm.quote)}”` : p.subtitle,
    p.fm.author && `(${authorLabel(p)})`,
  ].filter(Boolean).join(' ');
  return `${blocks(
    `# ${SITE_NAME}`,
    `> ${HOME_DESCRIPTION}`,
    '## Full text',
    list([['The whole site as one Markdown file', '/llms-full.txt']]),
    '## Pages',
    list([
      ['Projects', '/', 'The home page, with all projects.'],
      ['About', '/about/', ABOUT_DESCRIPTION],
      ['Notes', '/blog/', listingDescription()],
      ...categories.map((c) => [`Notes: ${c.name}`, categoryUrl(c.name), listingDescription(c.name)]),
    ]),
    '## Projects',
    list(projects.map((p) => [p.title || p.slug, projectUrl(p), p.subtitle])),
    '## Notes',
    list(posts.map((p) => [postTitle(p), postUrl(p), noteAbout(p)]))
  )}\n`;
}

const robotsTxt = () => `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`;

// No email address and no phone number in the text files and structured data.
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
const PHONE = /(?<![\w./-])(?:\+|00|\(0|0)[1-9](?:[\s()/.-]{0,2}\d){7,13}(?![\w])/;
function assertNoContact(text, where) {
  const [found] = text.match(EMAIL) || text.match(PHONE) || [];
  if (found) throw new Error(`There is ${EMAIL.test(found) ? 'an email address' : 'a phone number'} in ${where}: "${found}". Remove it from the text it comes from.`);
}

/* Stops the build when an assistant would miss something: About without the
 * name, role, city or an employer, or a published page that isn't in a text
 * file. aboutHtml is the finished page, `urls` every published page. */
function checkAgentVersion({ aboutHtml, urls, categoryUrls, files }) {
  const [main = ''] = aboutHtml.match(/<main[\s\S]*<\/main>/) || [];
  const { jobs } = readAbout(main);
  const current = jobs[0] || { title: '', when: '' };
  const missing = [
    !htmlToMd(main.replace(/h1\b/g, 'h2')).includes(SITE_NAME) && `the name "${SITE_NAME}"`,
    !current.title.includes(ROLE.title) && `the current role "${ROLE.title}" as the first entry under Experience`,
    !current.when.includes(`${PLACE.city}, ${PLACE.country}`) && `the city "${PLACE.city}, ${PLACE.country}" in the first entry under Experience`,
    ...EMPLOYERS.map((name) => !jobs.some((j) => j.title.includes(name)) && `the employer "${name}" under Experience`),
  ].filter(Boolean);
  if (missing.length) throw new Error(`The About page (pages/about.html) is missing ${missing.join(', ')}.`);
  // llms.txt links every page. In llms-full.txt each page has its own entry
  // with a "Page:" line (a link elsewhere in the text doesn't count), except
  // the categories, which the notes link to.
  const entry = {
    'llms.txt': (u) => `](${absUrl(u)})`,
    'llms-full.txt': (u) => (categoryUrls.includes(u) ? `](${absUrl(u)})` : `- Page: ${absUrl(u)}\n`),
  };
  for (const [name, text] of Object.entries(files)) {
    const lost = urls.filter((u) => !text.includes(entry[name](u)));
    if (lost.length) throw new Error(`${name} doesn't list these published pages: ${lost.join(', ')}.`);
    assertNoContact(text, name);
  }
}

// ================================================================ build

export async function build() {
  await readImageCopies(path.join(ROOT, 'assets', 'profile.jpg'), '/assets/profile.jpg');
  LAYOUT = withIcons(await fs.readFile(path.join(ROOT, 'templates', 'layout.html'), 'utf8'));

  const posts = (await readContent('blog', '/blog/')).sort((a, b) => (dateMs(b.date) || 0) - (dateMs(a.date) || 0));
  const projects = (await readContent('projects', '/work/')).sort(
    (a, b) => Number(a.fm.order ?? 999) - Number(b.fm.order ?? 999) || (a.title || a.slug).localeCompare(b.title || b.slug)
  );

  const categories = [];
  for (const p of posts) {
    let c = categories.find((c) => slugify(c.name) === slugify(p.category));
    if (!c) categories.push((c = { name: p.category, posts: [] }));
    c.posts.push(p);
  }
  categories.sort((a, b) => a.name.localeCompare(b.name));

  const aboutMain = await readFragment('about.html');
  const about = readAbout(aboutMain);
  PERSON = {
    '@type': 'Person',
    '@id': `${SITE_URL}/about/#person`,
    name: SITE_NAME,
    alternateName: ALT_NAME,
    url: absUrl('/about/'),
    image: absUrl('/assets/profile.jpg'),
    jobTitle: ROLE.title,
    worksFor: { '@type': 'Organization', name: ROLE.company, url: ROLE.url },
    address: { '@type': 'PostalAddress', addressLocality: PLACE.city, addressCountry: PLACE.country },
    sameAs: about.links.map((l) => l.url),
  };

  // Every page, keyed by its URL. Clashes are errors, not silent overwrites.
  const pages = new Map();
  const add = (url, html, source) => {
    if (pages.has(url)) throw new Error(`Two things want the URL ${url}: ${pages.get(url).source} and ${source}. Rename one of them.`);
    pages.set(url, { html, source });
  };

  add('/', workPage(projects), 'the home page (work)');
  add('/blog/', listingPage({ posts, allPosts: posts, categories }), 'the notes page');
  for (const c of categories) {
    add(categoryUrl(c.name), listingPage({ posts: c.posts, allPosts: posts, categories, activeCategory: c.name }), `category "${c.name}"`);
  }
  // Scroll-to-next goes on past the end of the page into the next item, and
  // from the last item back to the first, so there is never a dead end.
  posts.forEach((p, i) => {
    const scrollNext = posts.length > 1 ? posts[(i + 1) % posts.length] : null;
    add(postUrl(p), postPage(p, posts[i - 1], posts[i + 1], categories, scrollNext), p.source);
  });

  projects.forEach((p, i) => {
    // Prev / next wrap around.
    const n = projects.length;
    const prev = n > 1 ? projects[(i - 1 + n) % n] : null;
    const next = n > 1 ? projects[(i + 1) % n] : null;
    add(projectUrl(p), projectPage(p, prev, next, next), p.source);
  });

  add('/about/', page({
    url: '/about/',
    title: `About ${SITE_NAME}`,
    description: ABOUT_DESCRIPTION,
    image: '/assets/profile.jpg',
    nav: 'about',
    main: aboutMain,
    // https://developers.google.com/search/docs/appearance/structured-data/profile-page
    extraMeta: [structuredData({
      '@type': 'ProfilePage',
      url: absUrl('/about/'),
      mainEntity: { ...PERSON, description: HOME_DESCRIPTION },
    }, '/about/')],
  }), 'pages/about.html');

  for (const r of await readRedirects()) {
    add(r.from === '/' ? '/' : `${r.from}/`, redirectPage(r.to), `redirects.txt (${r.from})`);
  }

  // What the text files have to list. The sitemap leaves out the categories.
  const categoryUrls = categories.map((c) => categoryUrl(c.name));
  const published = ['/', '/blog/', '/about/', ...categoryUrls, ...posts.map(postUrl), ...projects.map(projectUrl)];
  const textFiles = {
    'llms.txt': llmsTxt({ projects, posts, categories }),
    'llms-full.txt': llmsFullTxt({ about, projects, posts }),
  };
  checkAgentVersion({
    aboutHtml: pages.get('/about/').html,
    urls: published,
    categoryUrls,
    files: textFiles,
  });

  // ---- write _site/
  await fs.rm(OUT, { recursive: true, force: true });
  for (const item of STATIC) {
    await fs.cp(path.join(ROOT, item), path.join(OUT, item), {
      recursive: true,
      filter: (src) => !path.basename(src).startsWith('.'),
    }).catch((err) => { if (err.code !== 'ENOENT') throw err; });
  }
  // Overwrite the JS that imports or loads another JS with the rewritten copy
  // that carries the imported file's ?v= (assetVer/assetOut above).
  for (const [rel, text] of Object.entries(assetOut)) await fs.writeFile(path.join(OUT, rel), text);
  // Each post's / project's own files (images, style.css, scene.html, …) go
  // next to its page. The .md source and anything starting with _ stay out.
  for (const [p, url] of [...posts.map((p) => [p, postUrl(p)]), ...projects.map((p) => [p, projectUrl(p)])]) {
    await fs.cp(p.folder, path.join(OUT, url), {
      recursive: true,
      filter: (src) => src === p.folder || !(skipName(path.basename(src)) || src.endsWith('.md')),
    });
  }
  for (const [url, { html }] of pages) {
    const file = path.join(OUT, url, 'index.html');
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, fingerprint(html));
  }
  await fs.writeFile(path.join(OUT, '404.html'), fingerprint(page({
    url: '/404.html',
    title: 'Page not found',
    main: await readFragment('404.html'),
    noindex: true,
  })));
  await fs.writeFile(path.join(OUT, 'feed.xml'), feedXml(posts));
  await fs.writeFile(path.join(OUT, 'sitemap.xml'), sitemapXml(published.filter((u) => !categoryUrls.includes(u))));
  await fs.writeFile(path.join(OUT, 'robots.txt'), robotsTxt());
  for (const [name, text] of Object.entries(textFiles)) await fs.writeFile(path.join(OUT, name), text);

  if (noSize.size) warn(`no intrinsic size written for these images (external, or not a PNG/JPEG the build can read): ${[...noSize].sort().join(', ')}`);
  return { posts: posts.length, categories: categories.length, projects: projects.length };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  build()
    .then((n) => console.log(`Built _site/: ${n.posts} posts, ${n.categories} categories, ${n.projects} projects (${SITE_URL}).`))
    .catch((err) => {
      console.error(err.message || err);
      process.exit(1);
    });
}
