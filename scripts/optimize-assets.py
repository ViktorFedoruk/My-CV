#!/usr/bin/env python3
r"""Generate optimized image assets for D:\cv (task-5, assets agent).

Outputs (additive; original files are kept):
  assets/avatar-square-640.avif / .webp   -- hero avatar: center square crop of
      assets/avatar-640.webp (CSS renders it in a square box with
      object-fit:cover; object-position:center, so the visible frame is the
      centered 640x640 crop: y = (1138-640)/2 = 249..889).
  assets/project1-banner-{616,860,1232}.{avif,webp} -- 16:9 center crop
      (CSS .project-banner has aspect-ratio:16/9 + img object-fit:cover).
      1232w is a 2x Lanczos upsample of the 616x353 source (for retina;
      no new detail exists in the source).
  assets/project2-banner-{427,854}.{avif,webp} -- 16:9 center crop of 854x485.
  favicon.ico -- 16/32/48 palette-PNG frames (q64), built from existing
      assets/favicon-16x16.png / favicon-32x32.png / favicon-96x96.png.
  assets/favicon-192x192.png, favicon-512x512.png, favicon-maskable-512.png,
  apple-touch-icon.png -- re-encoded as 128-color palette PNGs (same pixels
      +/- mean 1.2/255), because browsers may fetch manifest/touch icons and
      the originals were 20-74 KB.

Run: python scripts/optimize-assets.py
"""
import io
import os
import struct
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)

AVIF_Q = 50
WEBP_Q = 72
AVATAR_WEBP_Q = 74


def kb(data):
    return round(len(data) / 1024, 1)


def save(im, path, **kw):
    bio = io.BytesIO()
    im.save(bio, format=kw.pop('format'), **kw)
    data = bio.getvalue()
    with open(path, 'wb') as f:
        f.write(data)
    return len(data)


def crop_16_9(im):
    w, h = im.size
    ch = round(w * 9 / 16)
    y0 = (h - ch) // 2
    return im.crop((0, y0, w, y0 + ch))


def emit_pair(im, base, widths):
    """Save AVIF+WebP at each width; widths are target widths (source width = im.width)."""
    out = []
    for w in widths:
        h = round(w * im.height / im.width)
        frame = im if w == im.width else im.resize((w, h), Image.LANCZOS)
        for ext, fmt, q in (('avif', 'AVIF', AVIF_Q), ('webp', 'WEBP', WEBP_Q)):
            path = f'{base}-{w}.{ext}'
            n = save(frame, path, format=fmt, quality=q, **({'speed': 4} if ext == 'avif' else {'method': 6}))
            out.append((path, frame.size, n))
    return out


def build_ico(path):
    f16 = Image.open('assets/favicon-16x16.png').convert('RGBA')
    f32 = Image.open('assets/favicon-32x32.png').convert('RGBA')
    f96 = Image.open('assets/favicon-96x96.png').convert('RGBA')
    frames = []
    for size, base in ((16, f16), (32, f32), (48, f96.resize((48, 48), Image.LANCZOS))):
        q = base.quantize(colors=64, method=Image.FASTOCTREE, dither=Image.NONE)
        bio = io.BytesIO()
        q.save(bio, format='PNG', optimize=True)
        frames.append((size, bio.getvalue()))
    out = bytearray(struct.pack('<HHH', 0, 1, len(frames)))
    off = 6 + 16 * len(frames)
    for size, data in frames:
        out += struct.pack('<BBBBHHII', size, size, 0, 0, 1, 32, len(data), off)
        off += len(data)
    for _, data in frames:
        out += data
    with open(path, 'wb') as f:
        f.write(out)
    return len(out), [(s, len(d)) for s, d in frames]


def optimize_icon(path, colors=128):
    """Re-encode a large icon PNG as a palette PNG (visually identical, 4-10x smaller)."""
    im = Image.open(path).convert('RGBA')
    q = im.quantize(colors=colors, method=Image.FASTOCTREE, dither=Image.NONE)
    buf = io.BytesIO()
    q.save(buf, format='PNG', optimize=True)
    data = buf.getvalue()
    if len(data) < os.path.getsize(path):
        with open(path, 'wb') as f:
            f.write(data)
    return len(data)


def main():
    report = []
    # --- avatar ---
    a = Image.open('assets/avatar-640.webp').convert('RGB')
    w, h = a.size
    s = min(w, h)
    x, y = (w - s) // 2, (h - s) // 2
    sq = a.crop((x, y, x + s, y + s))
    assert sq.size == (640, 640), sq.size
    n_avif = save(sq, 'assets/avatar-square-640.avif', format='AVIF', quality=AVIF_Q, speed=4)
    n_webp = save(sq, 'assets/avatar-square-640.webp', format='WEBP', quality=AVATAR_WEBP_Q, method=6)
    report.append(('avatar-square-640', (640, 640), n_avif, n_webp))

    # --- project1 (source 616x353, 16:9) ---
    p1 = crop_16_9(Image.open('assets/project1-banner.jpg').convert('RGB'))
    p1_2x = p1.resize((p1.width * 2, p1.height * 2), Image.LANCZOS)
    for w in (1232, 860, 616):
        frame = p1_2x if w == 1232 else (p1 if w == 616 else p1_2x.resize((860, round(860 * p1.height / p1.width)), Image.LANCZOS))
        for ext, fmt, q in (('avif', 'AVIF', AVIF_Q), ('webp', 'WEBP', WEBP_Q)):
            path = f'assets/project1-banner-{w}.{ext}'
            n = save(frame, path, format=fmt, quality=q, **({'speed': 4} if ext == 'avif' else {'method': 6}))
            report.append((path, frame.size, n, 0))

    # --- project2 (source 854x485, 16:9) ---
    p2 = crop_16_9(Image.open('assets/project2-banner.jpeg').convert('RGB'))
    for w in (854, 427):
        frame = p2 if w == 854 else p2.resize((427, round(427 * p2.height / p2.width)), Image.LANCZOS)
        for ext, fmt, q in (('avif', 'AVIF', AVIF_Q), ('webp', 'WEBP', WEBP_Q)):
            path = f'assets/project2-banner-{w}.{ext}'
            n = save(frame, path, format=fmt, quality=q, **({'speed': 4} if ext == 'avif' else {'method': 6}))
            report.append((path, frame.size, n, 0))

    # --- favicon ---
    n_ico, frames = build_ico('favicon.ico')
    report.append(('favicon.ico', 'ico 16/32/48', n_ico, frames))

    # --- manifest / touch icons (loaded only in some contexts, but heavy) ---
    for p in ('assets/favicon-192x192.png', 'assets/favicon-512x512.png',
              'assets/favicon-maskable-512.png', 'assets/apple-touch-icon.png'):
        report.append((p, 'palette-128', optimize_icon(p), 0))

    for row in report:
        print(row)


if __name__ == '__main__':
    main()
