#!/usr/bin/env python3
"""PWA icons in the app's style: white section sign (§) on the page's blue. Writes icons/*.png next to this file.
Run once by hand; the PNGs are kept in the repository so the build needs no image library."""
import os
from PIL import Image, ImageDraw, ImageFont

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "icons")
TOP, BOT = (26, 115, 209), (11, 78, 150)


def gradient(S):
    g = Image.new("RGBA", (S, S))
    d = ImageDraw.Draw(g)
    for y in range(S):
        t = y / (S - 1)
        d.line([(0, y), (S, y)], fill=tuple(round(a + (b - a) * t) for a, b in zip(TOP, BOT)) + (255,))
    return g


def draw(size, rounded, glyph):
    """rounded: transparent rounded corners ('any' icons); otherwise full bleed (maskable, Apple).
    glyph: height of the § as a share of the icon."""
    S = size * 4
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    if rounded:
        pad = round(S * 0.06)
        mask = Image.new("L", (S, S), 0)
        ImageDraw.Draw(mask).rounded_rectangle((pad, pad, S - pad, S - pad), radius=round((S - 2 * pad) * 0.22), fill=255)
        im.paste(gradient(S), (0, 0), mask)
    else:
        im = gradient(S)
    d = ImageDraw.Draw(im)
    f = ImageFont.truetype(FONT, round(S * glyph))
    x0, y0, x1, y1 = d.textbbox((0, 0), "§", font=f)
    d.text(((S - (x1 - x0)) / 2 - x0, (S - (y1 - y0)) / 2 - y0), "§", font=f, fill=(255, 255, 255, 255))
    return im.resize((size, size), Image.LANCZOS)


os.makedirs(OUT, exist_ok=True)
draw(192, True, 0.66).save(os.path.join(OUT, "icon-192.png"))
draw(512, True, 0.66).save(os.path.join(OUT, "icon-512.png"))
draw(512, False, 0.50).save(os.path.join(OUT, "maskable-512.png"))      # inside the 80% safe circle
draw(180, False, 0.60).convert("RGB").save(os.path.join(OUT, "apple-touch-icon.png"))
print("icons written to", OUT)
