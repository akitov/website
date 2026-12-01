# Projects

One folder per project. The folder name is the URL:
`projects/betahaus-sofia/` → `/work/betahaus-sofia/`. Folders work exactly
like blog posts (one `.md` file with any name, images next to it, optional
`style.css`, embeddable `.html` files, `_` = private). See
`../blog/README.md`.

## Frontmatter

```yaml
---
title: Project name
subtitle: One-line description shown under the title
client: Client or company name             # sidebar
position: Co-Founder                       # sidebar
achievements: Free-form text               # sidebar
updated: 03.2011 - present                 # sidebar, any text
images: [cover-grid.jpg, extra-1.png]      # first = home page tile and link previews, rest = gallery
cover: cover.jpg                           # the wide picture on the project page
link: https://example.com                  # "View Project" button
order: 10                                  # lower = earlier on /work/
---

Markdown text goes here.
```

The home page tile gets its own copy of the cover, at most 2096px wide: the
widest a tile is drawn (a full-width window on a 5K retina screen). To make
one:

```
sips --resampleWidth 2096 -s format jpeg -s formatOptions 80 cover.jpg --out cover-grid.jpg
```
