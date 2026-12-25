#!/usr/bin/env python3
"""Small copies of pictures for the `stream` part: the game starts with these and swaps in the big ones later.
usage: python3 tools/small.py <folder with pictures> <folder for the copies> [size=256] [name=size ...]
Normal maps (*_n) get a higher quality: strong compression makes them look like fabric. Needs Pillow."""
import sys, pathlib
from PIL import Image
src, out = map(pathlib.Path, sys.argv[1:3]); size = 256; own = {}
for a in sys.argv[3:]:
    k, _, v = a.partition('=')
    if v: own[k] = int(v)
    else: size = int(k)
out.mkdir(parents=True, exist_ok=True); total = 0
for f in sorted(p for p in src.iterdir() if p.suffix.lower() in ('.webp', '.jpg', '.jpeg', '.png')):
    im = Image.open(f); im = im.convert('RGBA' if im.mode in ('RGBA', 'LA', 'P') else 'RGB'); s = own.get(f.stem, size)
    if max(im.size) > s: im = im.resize([max(1, round(v * s / max(im.size))) for v in im.size], Image.LANCZOS)
    t = out / (f.stem + '.webp'); im.save(t, quality=70 if f.stem.endswith('_n') else 55, method=6); total += t.stat().st_size; print(f'{t.stat().st_size / 1024:6.1f} KB  {t.name}  {im.size}')
print(f'{total / 1024:.0f} KB in all')
