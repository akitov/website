#!/usr/bin/env python3
"""Favicon PNGs and favicon.ico from assets/favicon/icon.svg.

icon.svg is the master: one path, drawn in the pixel grid of the original
54x42 "ak" PNG, with a square viewBox around the letters. This script renders
it with exact pixel coverage (16x16 supersampling, averaged down), so small
sizes keep the original's antialiasing instead of a renderer's approximation.

Writes:
    favicon.ico                         16, 32 and 48 px, transparent, cropped like icon.svg
    assets/favicon/apple-touch-icon.png 180 px on white, with padding (iOS home screen)
    assets/favicon/icon-192.png         192 px on white, with padding (site.webmanifest)
    assets/favicon/icon-512.png         512 px on white, with padding (site.webmanifest)

Run after editing icon.svg (needs skia-python, Pillow and numpy):
    python3 -m venv /tmp/fv && /tmp/fv/bin/pip install skia-python pillow numpy
    /tmp/fv/bin/python scripts/favicons.py
"""
import os
import re

import numpy as np
import skia
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIR = os.path.join(ROOT, 'assets', 'favicon')
SS = 16          # supersampling factor
PADDED = 60 / 44  # padded icons show the letters inside a 60-unit square instead of 44


def read_svg():
    svg = open(os.path.join(DIR, 'icon.svg'), encoding='utf-8').read()
    x, y, w, h = map(float, re.search(r'viewBox="([^"]+)"', svg).group(1).split())
    fill = re.search(r'fill="#([0-9a-fA-F]{6})"', svg).group(1)
    d = re.search(r' d="([^"]+)"', svg).group(1)
    path = skia.Path()
    for cmd, args in re.findall(r'([MLCZ])([^MLCZ]*)', d):
        n = [float(v) for v in re.findall(r'-?[\d.]+', args)]
        if cmd == 'M': path.moveTo(*n)
        elif cmd == 'L': path.lineTo(*n)
        elif cmd == 'C': path.cubicTo(*n)
        else: path.close()
    return path, (x + w / 2, y + h / 2, w), tuple(int(fill[i:i + 2], 16) for i in (0, 2, 4))


def render(path, box, color, size, bg=None):
    cx, cy, side = box
    n = size * SS
    surf = skia.Surface.MakeRaster(skia.ImageInfo.Make(n, n, skia.kAlpha_8_ColorType, skia.kPremul_AlphaType))
    cv = surf.getCanvas()
    cv.clear(0)
    cv.scale(n / side, n / side)
    cv.translate(side / 2 - cx, side / 2 - cy)
    cv.drawPath(path, skia.Paint(AntiAlias=True))
    a = np.array(surf.makeImageSnapshot().toarray(), float).reshape(size, SS, size, SS).mean(axis=(1, 3)) / 255
    rgba = np.zeros((size, size, 4))
    rgba[..., :3] = color
    rgba[..., 3] = a * 255
    if bg is not None:
        rgba[..., :3] = np.array(color) * a[..., None] + np.array(bg) * (1 - a[..., None])
        rgba[..., 3] = 255
    return Image.fromarray(np.round(rgba).astype(np.uint8), 'RGBA')


def main():
    path, box, color = read_svg()
    padded = (box[0], box[1], box[2] * PADDED)
    white = (255, 255, 255)
    ico = [render(path, box, color, s) for s in (16, 32, 48)]
    ico[-1].save(os.path.join(ROOT, 'favicon.ico'), format='ICO', sizes=[(16, 16), (32, 32), (48, 48)], append_images=ico[:-1])
    for name, size in (('apple-touch-icon.png', 180), ('icon-192.png', 192), ('icon-512.png', 512)):
        render(path, padded, color, size, white).convert('RGB').save(os.path.join(DIR, name), optimize=True)
    print('wrote favicon.ico, apple-touch-icon.png, icon-192.png, icon-512.png')


if __name__ == '__main__':
    main()
