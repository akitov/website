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
description: Who and what                  # optional; for Google and link previews, not on the page (without it: the subtitle)
search_title: Project name                 # optional; title for Google and link previews, if it differs from the page's
client: Client or company name             # sidebar
position: Co-Founder                       # sidebar; " | " starts a new line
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

That's all: when you push, the publish step makes the smaller copies that
phones and laptops get, also after you replace a cover. If that ever fails,
the site is published with the full JPEG and the run on GitHub's Actions page
shows a warning.

The publish step can't commit the copies, so it makes them again on every
push until they are in the repo. To save that time, make and commit them
yourself:

```
python3 -m venv /tmp/im && /tmp/im/bin/pip install -r scripts/image-sizes.requirements.txt
/tmp/im/bin/python scripts/image-sizes.py
```

## Disclaimer

A line like this in the text, in its own paragraph or at the end of one:

```
<em><strong>Disclaimer:</strong> The text, which can have [links](https://example.com).</em>
```

It looks like the sidebar's details (Position, Date): under the text on wide
screens, after the date on phones. One per project.

## Text further down in a gallery section

Under `<!-- gallery -->`, a `<!-- row -->` line on its own starts a second row
in the same section, without a heading or a divider line. The text after it
stands level with the next picture instead of under the section's first text;
on phones it comes between the two pictures. Put the pictures of each row
after its text.

## Video in the gallery

Under `<!-- gallery -->`, an `.mp4` works like a picture:

```
![What the video shows](demo.mp4)
```

It plays muted, in a loop, while at least a quarter of it is on screen, and
pauses when less is. There are no controls: a click, a tap, Space or Enter
pauses it, and it then stays paused until the next one. Put its poster next to
it, a JPEG with the same name (`demo.jpg`) and the same proportions as the
video; the build stops if the poster is missing. Visitors who ask for reduced
motion see the poster until they click it. The text in the brackets is read
out by screen readers. Keep the file small (1-2 MB): it starts loading when it
comes on screen.

## Numbered markers in the gallery

A numbered list (`1.` `2.` `3.`) in a gallery caption gets blue circles, like
the markers drawn in the screenshots. Use it to explain those markers.
