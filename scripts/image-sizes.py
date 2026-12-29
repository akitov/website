"""Smaller AVIF copies of the home page covers and the header photo.

    python3 -m venv /tmp/im && /tmp/im/bin/pip install -r scripts/image-sizes.requirements.txt
    /tmp/im/bin/python scripts/image-sizes.py

For every project's first `images:` entry it writes, next to the picture,
<name>.<fingerprint>-<width>.avif in each of COVER_WIDTHS, and for
assets/profile.jpg the header's size. The JPEGs stay as they are: older
browsers, link previews and the rest of the site use them.

The fingerprint comes from the JPEG and from the recipe below, so a new
picture or new settings give new names; scripts/build.mjs works it out the
same way and ignores all other copies. Pictures whose copies are up to date
are skipped, and copies of an earlier version are deleted.

The publish step (.github/workflows/deploy.yml) runs this too. A picture that
can't be converted is reported, the others are still done, and the exit code
is 1. `--check` converts nothing and needs no Pillow: exit code 0 when every
picture has its copies, 1 when some are missing.
"""

import hashlib
import io
import os
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# >>> recipe: any edit between these two marks renames, so renews, all copies
# Picked for the widths a tile is drawn at, in device pixels: 1x desktop
# windows, 360-412 and 430-440 px phones at 3x, laptops at 2x, 5K screens.
COVER_WIDTHS = [800, 1100, 1240, 1440, 1600, 2096]
PROFILE_WIDTHS = [132]  # the header's 44px at 3x
AVIF = {
    "quality": 80,
    "subsampling": "4:2:0",  # the one every AVIF decoder supports
    "speed": 4,
    # Two smoothing filters off: they wipe out film grain.
    "advanced": {"enable-cdef": "0", "enable-restoration": "0"},
}


def exact_colours(image):
    """The RGB picture, adjusted so that its colours survive the encoder.

    AVIF stores brightness and two colour values (Cb, Cr). Pillow's encoder
    rounds those two down instead of to the nearest whole number, which turns
    warm greys slightly green. So: work out the right values here, then hand
    over the RGB colour half a step above them, which rounds down to them.
    Pure greys are exact as they are.
    """
    from PIL import Image, ImageChops

    y, cb, cr = image.convert("RGB", (
        0.299, 0.587, 0.114, 0,
        -0.168736, -0.331264, 0.5, 128,
        0.5, -0.418688, -0.081312, 128,
    )).split()
    raised = Image.merge("RGB", (y, cb, cr)).convert("RGB", (
        1, 0, 1.402, -1.402 * 127.5,
        1, -0.344136, -0.714136, (0.344136 + 0.714136) * 127.5,
        1, 1.772, 0, -1.772 * 127.5,
    ))
    grey = ImageChops.multiply(*(c.point(lambda v: 255 * (v == 128)) for c in (cb, cr)))
    return Image.composite(Image.merge("RGB", (y, y, y)), raised, grey)
# <<< recipe

RECIPE = re.search(r"^# >>> recipe.*?^# <<< recipe", Path(__file__).read_text("utf8"), re.M | re.S)[0]


def pictures():
    """(JPEG, widths) of every picture that gets copies."""
    yield ROOT / "assets" / "profile.jpg", PROFILE_WIDTHS
    for md in sorted(ROOT.glob("projects/[!_.]*/[!_.]*.md")):
        first = re.search(r"^images?:\s*(?:\[\s*|-\s+)?[\"']?([^\],\"'\n]+)", md.read_text("utf8"), re.M)
        if first and (md.parent / first[1].strip()).is_file():
            yield md.parent / first[1].strip(), COVER_WIDTHS


def fingerprint(src):
    return hashlib.sha256(RECIPE.encode() + src.read_bytes()).hexdigest()[:8]


def up_to_date(src):
    return any(src.parent.glob(f"{src.stem}.{fingerprint(src)}-*.avif"))


def encode(image, **options):
    out = io.BytesIO()
    exact_colours(image).save(out, "AVIF", **AVIF, **options)
    return out.getvalue()


def check_colours():
    """Stops everything if this Pillow no longer rounds the way exact_colours expects."""
    from PIL import Image

    for colour in [(230, 229, 227), (241, 240, 236), (210, 25, 39), (232, 232, 232)]:
        copy = Image.open(io.BytesIO(encode(Image.new("RGB", (64, 64), colour)))).convert("RGB")
        if max(abs(a - b) for a, b in zip(copy.getpixel((32, 32)), colour)) > 1:
            raise RuntimeError(f"this Pillow changes the colour {colour} to {copy.getpixel((32, 32))}; use the version in scripts/image-sizes.requirements.txt")


def convert(src, widths):
    from PIL import Image, ImageOps

    with Image.open(src) as opened:
        if opened.has_transparency_data:
            raise ValueError("it has transparency; use a JPEG")
        profile = {"icc_profile": opened.info["icc_profile"]} if opened.mode == "RGB" and opened.info.get("icc_profile") else {}
        image = ImageOps.exif_transpose(opened).convert("RGB")
    # Never wider than the picture itself.
    sizes = sorted({min(w, image.width) for w in widths})
    done = {}
    for w in sizes:
        copy = image if w == image.width else image.resize((w, round(image.height * w / image.width)), Image.LANCZOS)
        done[src.with_name(f"{src.stem}.{fingerprint(src)}-{w}.avif")] = encode(copy, **profile)
    # Only once all widths have worked: the build never sees half a set.
    old = set(src.parent.glob(f"{src.stem}.*-*.avif")) - set(done)
    for out, data in done.items():
        out.write_bytes(data)
    for out in old:
        out.unlink()
    print(f"{src.relative_to(ROOT)}: {', '.join(f'{w}px {len(d) // 1024} KB' for w, d in zip(sizes, done.values()))}", flush=True)


def main():
    todo = [job for job in pictures() if not up_to_date(job[0])]
    if not todo:
        print("All pictures have their smaller copies.")
        return 0
    if "--check" in sys.argv:
        print("Without smaller copies: " + ", ".join(str(src.relative_to(ROOT)) for src, _ in todo))
        return 1
    check_colours()

    def attempt(job):
        try:
            convert(*job)
            return True
        except Exception as err:
            text = f"No smaller copies made of {job[0].relative_to(ROOT)}: {err}"
            print(f"::warning::{text}" if os.environ.get("GITHUB_ACTIONS") else text, flush=True)
            return False

    with ThreadPoolExecutor(4) as pool:
        return 0 if all(list(pool.map(attempt, todo))) else 1


if __name__ == "__main__":
    sys.exit(main())
