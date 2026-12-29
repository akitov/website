"""Smaller AVIF copies of the home page covers and the header photo.

    python3 -m venv /tmp/im && /tmp/im/bin/pip install pillow && /tmp/im/bin/python scripts/image-sizes.py

For every project's first `images:` entry it writes, next to the picture,
<name>.<fingerprint>-<width>.avif in each of COVER_WIDTHS, and for
assets/profile.jpg the header's size. The JPEGs stay as they are: older
browsers, link previews and the rest of the site use them.

The fingerprint is the start of the JPEG's SHA-256. scripts/build.mjs only
uses copies whose fingerprint matches, so after replacing a picture the site
shows the new JPEG until this script has run again. Pictures whose copies are
up to date are skipped; copies of an earlier version are deleted.
"""

import hashlib
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
# Picked for the widths a tile is drawn at, in device pixels: 1x desktop
# windows, 360-412 and 430-440 px phones at 3x, laptops at 2x, 5K screens.
COVER_WIDTHS = [800, 1100, 1240, 1440, 1600, 2096]
PROFILE_WIDTHS = [132]  # the header's 44px at 3x
QUALITY = 68


def copies(src, widths):
    digest = hashlib.sha256(src.read_bytes()).hexdigest()[:8]
    image = Image.open(src).convert("RGB")
    wanted = {src.with_name(f"{src.stem}.{digest}-{w}.avif"): w for w in widths if w <= image.width}
    for old in src.parent.glob(f"{src.stem}.*-*.avif"):
        if old not in wanted:
            old.unlink()
    for out, w in wanted.items():
        if out.exists():
            continue
        size = (w, round(image.height * w / image.width))
        copy = image if size == image.size else image.resize(size, Image.LANCZOS)
        copy.save(out, "AVIF", quality=QUALITY, subsampling="4:2:0", speed=4)
        print(f"{out.relative_to(ROOT)}  {out.stat().st_size // 1024} KB")


def main():
    jobs = [(ROOT / "assets" / "profile.jpg", PROFILE_WIDTHS)]
    for md in sorted(ROOT.glob("projects/[!_]*/[!_]*.md")):
        first = re.search(r"^images:\s*\[?\s*[\"']?([^\],\"'\n]+)", md.read_text("utf8"), re.M)
        if first and (md.parent / first[1].strip()).is_file():
            jobs.append((md.parent / first[1].strip(), COVER_WIDTHS))
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(lambda job: copies(*job), jobs))


if __name__ == "__main__":
    main()
