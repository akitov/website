# Architecture

A static site: plain HTML pages, one CSS file, a little JS, and Markdown for
content. A small Node script (standard library only, nothing to install)
turns the Markdown into finished HTML pages in `_site/`.

```
  WRITE                      PREVIEW                          PUBLISH
  blog/my-post/        ──▶   node scripts/serve.mjs     ──▶   git push (main)
    my-post.md + images      localhost:8000/blog/my-post/          │
                             (rebuilds _site/ on every             ▼
                              page load)                    GitHub Actions:
                                                            build.mjs → _site/ → host
```

The preview and the deploy run the same script and serve the same `_site/`
folder. What you see locally is what goes live.

## URLs

| URL                      | Comes from                              |
|--------------------------|-----------------------------------------|
| `/`                      | the home page: all projects (work)      |
| `/blog/`                 | notes: all posts, newest first          |
| `/blog/<category>/`      | the posts with that `category:`         |
| `/blog/<slug>/`          | the folder `blog/<slug>/`               |
| `/work/`                 | redirects to `/`                        |
| `/work/<slug>/`          | the folder `projects/<slug>/`           |
| `/about/`                | `pages/about.html`                      |
| `/feed.xml`, `/sitemap.xml` | generated                            |
| `/llms.txt`, `/llms-full.txt`, `/robots.txt` | generated (section 3) |
| old URLs (`/resume`, `/ux/slack-ux`, …) | `redirects.txt`          |

Each page is a folder holding an `index.html`, so URLs have no `.html`
ending and work on any static host without extra setup.

The `<category>` part of the URL is the category name in lowercase with
dashes (`Product Management` → `/blog/product-management/`). A post's URL
doesn't include its category, so you can recategorize a post without
breaking its link.

## 1. Write

Each post is a folder. The folder name is the URL. The `.md` file inside can
have any name, but there can be only one:

```
blog/my-post/
  my-post.md        the post
  hero.jpg          images, referenced by filename
  style.css         optional: this post's own look
  scene.html        optional: interactive piece, embedded with an <iframe>
  _notes.md         starts with _ → never published
```

```markdown
---
title: My post title
subtitle: One-line summary (home card)
description: Who and what, for Google and link previews (optional; else the subtitle)
updated: 18.11.2026          # DD.MM.YYYY
type: lesson                 # lesson | event | quote
category: UX
images: [hero.jpg]
---

Regular **Markdown**. An inline image from the same folder:

![Alt text](diagram.png)
```

Projects work the same way in `projects/<slug>/` and are served at
`/work/<slug>/`. Full field lists are in `blog/README.md` and
`projects/README.md`. A folder starting with `_` is a draft. The frontmatter
parser is small, not full YAML. Use one `key: value` per line and put any
value that contains a colon in quotes.

## 2. Files in a post folder

Everything in the folder except the `.md` file and `_` files is published
next to the page. `blog/slack-ux/featured.jpg` becomes
`/blog/slack-ux/featured.jpg`.

| File | What happens |
|------|--------------|
| Images | `images[0]` is the main image (home card, sidebar, link previews). Further entries form a gallery under the post. Inline `![](file.png)` can go anywhere in the text; `![alt](file.png "Caption")` adds a captioned frame. The build reads the pixel size of `images[0]` and of the project `cover` from the file header and writes `width`/`height` on the `<img>`, so the browser reserves the box before the image loads and the layout doesn't jump. The natural ratio still wins once loaded, so nothing changes at rest. The home page covers and the header photo also have smaller AVIF copies, see "Picture sizes" in section 3 |
| `style.css` | Loaded on that page only, after `styles.css`, so it can restyle the post without changing its HTML |
| `*.html`, `*.js`, models… | Copied as they are. Embed with `<iframe src="scene.html" loading="lazy" …>`. Put `<meta name="robots" content="noindex, indexifembedded">` in the embedded file so Google doesn't list it on its own |
| `index.html` | Not allowed. That's the generated page |

Site-wide assets live in `assets/`: the avatar, the favicon and the site font
(see "Fonts" below). `assets/` is published as it is, so put only files there
that visitors should be able to download. Design references live in
`_materials/`, which is gitignored: they stay on your computer only.

## 3. Build: `scripts/build.mjs`

1. Reads every post and project folder and converts the Markdown with
   `marked` (a copy is saved in `scripts/vendor/marked.js`, so nothing is
   downloaded or installed).
2. Wraps each page in **`templates/layout.html`**, which holds the shared
   `<head>`, header, menu and footer. To change the header or footer, edit
   this one file.
3. Writes complete HTML for every page in the URL table above. Each page
   gets its title, description, canonical URL and link-preview tags. Posts
   also get structured data (`BlogPosting`) for Google, projects `Article`,
   About `ProfilePage` and the home page `WebSite` (the site's name).
   Category pages are `noindex` and not in the sitemap: they repeat Notes.
4. Replaces `{{icon:name}}` (in the layout and `pages/*.html`) with an inline
   SVG. See "Icons" below.
5. Writes `feed.xml`, `sitemap.xml`, `404.html`, and a redirect page for each
   line in `redirects.txt`.
6. Copies `styles.css`, `js/`, `assets/` and each folder's own files as they
   are.

**Picture sizes.** Phones and desktops draw the home page covers at very
different widths, so `scripts/image-sizes.py` writes AVIF copies of each cover
in six widths, and one of the header photo:
`<name>.<fingerprint>-<width>.avif`, next to the JPEG. The build lists them in
a `<picture>` and the browser picks one; the JPEG stays for older browsers and
link previews. The first cover loads with high priority, the third and later
ones only as they come near the window.

The fingerprint comes from the JPEG's content and the script's settings (its
"recipe" block, which the build reads too). A replaced cover or changed
settings give new names, so nobody is served an old copy, and the build
ignores copies that don't match. It warns about every cover without copies and
uses the full JPEG for it.

The publish step makes missing copies (section 7). They can also be made by
hand and committed, which saves it the time; the commands are in
`projects/README.md`. Pillow's version is pinned in
`scripts/image-sizes.requirements.txt`, because the script corrects a rounding
error in its AVIF colours. The script tests that first and stops if the colours
come out wrong.

For AI assistants the build also writes `/llms-full.txt` (the whole site as
one Markdown file; the footer links to it), `/llms.txt` (a short index in the
llmstxt.org format) and `/robots.txt`. Nothing in them is written by hand:
they come from the same Markdown, `pages/about.html` and the `ROLE` and
`PLACE` constants in `build.mjs` as the pages, and so does the person in the
structured data. `EMPLOYERS`, next to `ROLE`, holds the names About's
Experience list has to contain.

The build stops with a plain-English message if:

- two things would share a URL (e.g. a post folder `blog/ux/` and the
  category UX)
- a folder name has capitals or spaces
- a folder has two `.md` files or an `index.html`
- a `.md` file sits directly in `blog/` instead of in its own folder
- the About page lacks the name, the current role, the city or an employer
- a published page is missing from `llms.txt` or `llms-full.txt`
- the text files or the structured data contain an email address or a phone
  number

The preview shows that message in the browser.

## 4. In the browser

The pages are complete without JavaScript. A few small scripts add
behaviour:

- `js/main.js`: opens and closes the mobile menu (every page). See "Mobile menu" below
- `js/home.js`: masonry layout of the post cards (notes and category pages).
  Column and gutter widths come from CSS: Masonry measures the first card
  and the empty `.ak-post-grid-gutter` sizer that the build puts in the grid
- `js/work.js`: the home page. Masonry layout of the project tiles, so each
  cover keeps its own aspect ratio (column and gutter widths come from the
  empty `.ak-work-grid-sizer` and `.ak-work-grid-gutter` in the grid), and the
  project pills, which filter without leaving the page (hidden tiles drop out
  of the layout)
- `js/masonry.js`: loads and starts Masonry for the two scripts above, from
  our own copy in `js/vendor/` (4.2.2, MIT). Phones never load it
- `js/video.js`: project pages with a gallery video. Plays it while a quarter
  of it is on screen (the scroll reveal's threshold; change both together) and pauses it on a click, tap, Space or Enter

Content appears through the scroll reveal (PAGE FADE-IN in `styles.css`, the
inline script in the layout's `<head>`). It starts right after the footer's
HTML, before any other script, so a slow or missing script can't keep a page
hidden. Only the tiles of a Masonry grid on wide windows wait a little longer,
until Masonry has placed them, and never more than 3 seconds. The visit
tracker loads `async` for the same reason.

Every page arrives the same way (PAGE ARRIVAL in `styles.css`): it fades in from
the page's own background colour while the title, then the subtitle, slide up
and the main image settles. On the visit's first page this takes 1.9s, and
alongside it the header unrolls from its red line: its title slides up, the
menu and the small photo fade in, and last the hand of "Welcome 👋" appears, waving, as
"Welcome" slides left to make room for it. After that it takes 1.1s and the header
stands still, except for About's "ak" logo, which comes out of a red drop every
time (`assets/ak-drop.svg`, a film strip of 42 drawings made from the logo; a
new logo needs a new strip). Between About and another page (`.ak-swap`; the tab remembers the last
page's address) the header's small photo first fades out, or the logo runs
back into the drop, before the other comes in: every header carries both. It is plain CSS; the script in the
`<head>` only switches it on (`.ak-enter`), also when Back or Forward shows a page the browser
had kept, and off when it is over. Clicks work meanwhile. Without JavaScript, or
with reduced motion, there is none.

All styling is in `styles.css`.

Pages are prefetched with speculation rules (JSON in a
`<script type="speculationrules">`, read by the browser; no script of ours).
Every page has a rule in `templates/layout.html` that fetches the HTML of a
same-site link when the pointer rests on it or presses it. Post and project
pages add a second rule, written by `prefetchList()` in `build.mjs`, that
fetches their previous and next page as soon as the page loads. Chrome and
Edge use the rules; other browsers ignore them.

## 5. Redirects: `redirects.txt`

```
/resume        /about/
/ux/slack-ux   /blog/slack-ux/
```

For each line the build writes a small page at the old address. It sends
visitors to the new one and tells Google the new one is the real page
(canonical link plus an instant meta refresh, which Google treats as a
permanent redirect). Add a line for every old URL that might still be linked
from somewhere.

## 6. Preview: `scripts/serve.mjs`

`node scripts/serve.mjs` (port 8000, or `PORT=…`), from any folder. On
macOS it opens the browser (`NO_OPEN=1` skips that). Every page load reruns
the build. Edit, refresh, and you see the result. It behaves like a static
host: `/blog/ux` redirects to `/blog/ux/`, and unknown URLs show the 404 page.

## 7. Publish: `.github/workflows/deploy.yml`

On every push to `main`: make missing picture copies → build → upload `_site/`
→ deploy to GitHub Pages. The first step only installs Pillow when a cover has
no up-to-date copies in the repo. If it fails or takes over 5 minutes, the site
is published anyway, with the full JPEG for those covers and a warning on the
workflow run.
Any other static host (Netlify, Cloudflare Pages, …) works the same way:
build command `node scripts/build.mjs`, output folder `_site`.

The site must be served from the root of its domain (`alexkitov.com/`),
because all links start with `/`.

## 8. Look: fonts, icons, fluid sizes, mobile menu

### Fonts

All text uses one font, About Beige, a variable font. The file is
`assets/fonts/AboutBeige.woff2` and `styles.css` declares it with `@font-face`
(`font-weight: 100 1000`, because the font's default weight is hairline and a
narrower range would render it that way). `--serif`, `--sans` and
`--title-font` all resolve to the same stack, so changing the font means
changing those three variables. One exception: the quote posts' headline is
set in Georgia Italic (`--quote-font`, a system font, so nothing is
downloaded; Android substitutes its default serif).

**License:** About Beige is a commercial font by Krista Radoeva
(abouttype.com). It is used under the site owner's license and is not covered
by the repo's other licenses.

**Left edge.** In a post or project text column, images start on the
column's edge. A glyph's ink starts its left side bearing to the right of
its box, so paragraph text, set as is, starts a little in: capital stems
`--lsb-text` (.095em, 1.4–1.7px). The blockquote bar sits 1px in to meet it,
and the drop cap is pulled by its own glyph's bearing so its ink starts where
the capital stems do. Headings are pulled by their first glyph's bearing, so
their ink starts on the edge.

`scripts/build.mjs` writes each element's bearing inline (`--lsb`,
`--dc-lsb`), from `scripts/vendor/about-beige/side-bearings.json` at the
element's weight. `scripts/font-metrics.py` generates that file from the font
at every `--w-*` weight in `styles.css`. Re-run it after changing a weight
token or the font; the build stops with a message if a weight is missing or
`--lsb-text` no longer matches. It needs the same fonttools virtualenv as the
icon script below.

### Icons

Icons are Phosphor (MIT, `@phosphor-icons/web` 2.1.2), the official web fonts
in three styles: Fill, Regular and Light. `scripts/subset-icons.py` trims each
font to the icons listed in `scripts/vendor/phosphor/icons.json` and writes
`assets/fonts/phosphor-{fill,regular,light}.woff2`, about 3 KB in all; the
full fonts are 130-155 KB each. The glyphs are Phosphor's, unchanged.

The icons are font glyphs rather than inline SVG. Chrome on macOS draws SVG
with 4x multisampling, which leaves stepped edges; glyphs get the text's
antialiasing.

Write `{{icon:<name>}}` in `templates/layout.html` or `pages/*.html`, or call
`icon('<name>')` in `build.mjs`. Names follow Phosphor's classes: `users` is
Regular, `feather-fill` and `caret-left-light` are the other styles. The build
emits `<span class="ak-icon ak-icon-<name> ak-ph-<style>" aria-hidden="true">`.

Next to text every icon is 16px. At that size Phosphor's grid lands on whole
device pixels on 2x screens. `--yb` (`inkBottom` in `icons.json`) lowers each
glyph so its ink sits on the text's baseline.

To add an icon:

1. Find it on phosphoricons.com. Its codepoint is in the package's
   `src/<style>/style.css`, and its ink bottom is the glyph's yMin / 1024.
2. Add it to `icons.json`.
3. Trim the fonts again. This needs fonttools and brotli:
   `npm pack @phosphor-icons/web@2.1.2 && tar xzf phosphor-icons-web-2.1.2.tgz`, then
   `python3 -m venv /tmp/iv && /tmp/iv/bin/pip install fonttools brotli && /tmp/iv/bin/python scripts/subset-icons.py package/src`.
   Commit the new `.woff2` files.
4. If its `inkBottom` isn't 0, set `.ak-icon-<name> { --yb: <inkBottom> }`.

### Favicon

The favicon is the red "ak" (`#e10000`, the same as `--accent`).
`assets/favicon/icon.svg` is the master: a redraw of the original 54x42 PNG
as one path, in that PNG's pixel grid, so its coordinates read as pixels of
the original. The viewBox is a square around the letters.

`scripts/favicons.py` renders the other sizes from it: `/favicon.ico` (16, 32
and 48 px, at the site root because browsers ask for it there),
`apple-touch-icon.png` (180 px) and `icon-192.png` / `icon-512.png` for
`site.webmanifest`. The last three sit on white with padding, because iOS and
Android fill a transparent background with black or their own colour.
`templates/layout.html` links all of them. After editing `icon.svg`, run:
`python3 -m venv /tmp/fv && /tmp/fv/bin/pip install skia-python pillow numpy && /tmp/fv/bin/python scripts/favicons.py`
and commit the regenerated files.

### Fluid sizes

There is one layout for all widths, not a set of breakpoints. `:root` in
`styles.css` defines `--t: calc((100vw - 390px) / 890)`, which is 0 at a 390px
viewport and 1px at 1280px. A value that is A at 390px and B at 1280px is:

```css
clamp(A, calc(A + (B - A) * var(--t)), B)
```

`--t` is itself a length (1px of `--t` is the whole 390 to 1280 range), so
write `(B - A)` as a plain number, not with a unit: for 14px to 24px that is
`clamp(14px, calc(14px + 10 * var(--t)), 24px)`. Writing `10px * var(--t)` is
length times length, which is invalid, and the declaration is silently dropped.

It stays A below 390px, grows evenly between, and stays B above 1280px. Where
the value is in `rem`, keep `rem` for A and B but use `px` inside the `calc()`
(the root font size is itself fluid). Shared values (`--gutter`,
`--gutter-frame`, `--space-*` and so on) are tokens at the top of
`styles.css`.

Values matched to the original site's screenshots use two more helpers,
anchored at the widths those were taken at (768 tablet, 1456 desktop):

- `--tp: calc((100vw - 390px) / 378)`: 0 at 390px, 1px at 768px.
- `--t2: calc((100vw - 768px) / 688)`: 0 at 768px, 1px at 1456px.

A value that is T at 768 and D at 1456 is
`clamp(T, calc(T + (D - T) * var(--t2)), D)`. One that is also P on phones
(390) adds the two ranges:

```css
calc(clamp(P, calc(P + (T - P) * var(--tp)), T) + clamp(0px, calc((D - T) * var(--t2)), D - T))
```

When a value shrinks over a range, swap that clamp's bounds so the smaller
one comes first (`clamp()` with min > max always returns min). Example: the
pill height is `calc(clamp(18px, calc(18px + 12.4 * var(--tp)), 30.4px) +
clamp(0px, calc(2 * var(--t2)), 2px))`, so 18 / 30.4 / 32.4px.

Other shared tokens:

- `--gutter-frame`: the header and footer card inset (14px on phones, 4vw at
  768–789, 8vw from 1456 up).
- `--gutter-page`: the page content inset (14px, 5vw, 9.5vw).
- `--footer-gap`: the space above the footer card (45px, the original's 60
  less 25%).
- `--fs-listing-h1`, `--listing-title-cap`: the listing pages' title (the
  home page (work), notes, categories and 404 share `.ak-listing-h1`: 24px on
  phones, 46 on desktop) and header → title capitals (45.9px on phones, 73
  on desktop). Below the pills both have the notes page's gap (30px +
  `--space-4`).
- `--fs-site-name`: "Alexander Kitov" in the header and the footer (17px on
  phones, 23.5 on desktop).
- `--fs-tile-meta`, `--fs-tile-copy`, `--lh-tile-copy`: the notes tiles'
  details line, and the excerpt and its Read More (12 and 14px on phones).
- `--avatar`: the header photo (44px on phones, 42px from 768); on About, which
  shows the photo itself, the "ak" logo (`assets/favicon/icon.svg`). The phone
  hamburger button takes its height, so the two always line up.
- `--fs-prevnext`, `--prevnext-chevron`, `--prevnext-top`: the prev / next
  links' label size (never below 12px), chevron size and distance below the
  header. See "Prev / next" below.
- `--fs-hero-title`, `--fs-hero-sub`, `--hero-top`, `--hero-bottom`: the
  hero's title and subtitle sizes (24 / 43.2 / 46 and 18 / 20 / 22) and the
  space above it (from prev / next) and below it. See "Hero" below.
- Weights: the scale is `--w-light: 250`, `--w-normal: 350`, `--w-bold: 450`,
  `--w-heavy: 550` and `--w-black: 650`, the heaviest weight on the site.
  Headlines (h1s), drop caps, `<strong>` and the about section headings use
  `--w-heavy`; section headings use `--w-bold`; body text and light text
  (nav, titles, lede, quotes, pills) use `--w-normal`; only the active nav
  link and the quote marks use `--w-black`. These five are the only weight
  tokens: no aliases or in-between weights.

Widths keep scaling above 1456px; font sizes and vertical spacing stop at
their 1456px values. Tablet-only grid percentages go in the one
`@media (min-width: 761px) and (max-width: 979px)` block. One exception: on
post pages the sidebar and text column share out half the empty right-hand
space up to 1023px (a quarter from 1024), so a `(min-width: 980px) and (max-width: 1023px)` block
carries that on past 979.

To change a size, change the token's 390px value (and its 1280px value if the
desktop size changes too). Don't add breakpoints. The one `@media
(max-width: 760px)` query is for things that switch (the menu, one-column
grids); `MOBILE_QUERY` in `js/masonry.js`, `masonryScripts()` in `build.mjs` and
`akReveal()` in the layout repeat it and must stay the same.

### Mobile menu

At 760px and below the inline nav is replaced by a hamburger button.
`templates/layout.html` holds both the button (`data-menu-toggle`) and a
`<nav data-menu hidden>` with WORK, NOTES and ABOUT tiles inside the header
card, so opening it grows the card and pushes the page down. `js/main.js`
toggles the nav's `hidden` attribute and `aria-expanded` on the button, and
slides the card's edge and the page (350ms; closing plays it back). It
closes on Escape (focus returns to the button) and when the viewport grows past
760px. A tapped tile stays pressed and the menu open until the next page. Without JavaScript the menu stays closed.
The tiles are always 170:100, and their labels scale with them (the menu is a
size container; 18px on the 160px tile at 393px wide). The hamburger's left
edge sits on the tiles' left edge (`--menu-pad`) at every width.

On wide windows a hovered link's label rolls up. A page change in the middle of
that is finished on the next page: the script after the links in the layout
hands over each label's position (`ak-roll` in `sessionStorage`).

### Header title

The middle of the header shows "Alexander Kitov", except on the home page
(`/`) when it's the first page of the visit: then it says "Welcome 👋". An
inline script in `templates/layout.html`'s `<head>` keeps a flag in
`sessionStorage` (one per browser tab) and sets `.ak-greeted` on `<html>`
before the page draws, so every later page, a reload and Back show the name.
`page()` in `scripts/build.mjs` writes both texts on `/`; `styles.css` shows
one. Without JavaScript `/` always says "Welcome 👋".

### Prev / next

Blog posts and project pages share one prev / next component: `prevNext()`
in `scripts/build.mjs` writes it between the header and `<main>`, and the
`.ak-prevnext` rules in `styles.css` style it. Neither page has rules of its
own for it. The space between it and the page title belongs to the hero
(below). Titles stay on one line; on phones, where a pair doesn't fit, the
longer one wraps.

### Hero

The title and the line under it are one component too: `hero()` in
`scripts/build.mjs` writes it at the top of `<main>` on blog posts and
project pages, and `.ak-hero` in `styles.css` styles it. Both pages get the
same subtitle size and the same space between; a project's title is 10% larger
than a post's, and the visible gap above it (from prev / next) 10% smaller. Below it (to the content) project pages get 5px more: their
short heroes made the same gap look tighter. On quote posts the quote is the title
(italic, with About Beige's quote marks) and the author, after a feather, is
the subtitle.

## File map

```
templates/layout.html          shared <head>, header, menu, footer
pages/about.html  404.html     hand-written pages (just the <main> part)
blog/<slug>/                   one folder per post (.md + its files)
projects/<slug>/               one folder per project
redirects.txt                  old URL → new URL
styles.css                     all styles
js/main.js home.js work.js masonry.js video.js  small browser scripts
js/vendor/                     Masonry (saved copy, MIT)
assets/                        profile.jpg (header + about photo) / favicon/ / fonts/
favicon.ico                    16/32/48 px icon at the site root (generated, see "Favicon")
scripts/favicons.py            renders the favicon PNGs and favicon.ico from icon.svg
scripts/image-sizes.py         smaller AVIF copies of the covers and the header photo
scripts/image-sizes.requirements.txt  the Pillow version it needs
scripts/build.mjs              builds _site/
scripts/serve.mjs              local preview
scripts/vendor/marked.js       Markdown converter (saved copy, MIT)
scripts/subset-icons.py        trims the Phosphor fonts to the icons used
scripts/vendor/phosphor/       icons.json (name, style, codepoint) + LICENSE (MIT)
scripts/font-metrics.py        About Beige's side bearings at the site's weights
scripts/vendor/about-beige/    side-bearings.json (generated; read by the build)
.github/workflows/deploy.yml   build + deploy on push
_materials/                    design references (gitignored, local only)
_site/                         build output (not committed)
```
