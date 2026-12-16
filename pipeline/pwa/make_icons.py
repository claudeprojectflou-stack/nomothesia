#!/usr/bin/env python3
"""PWA icons in the page's look: a white italic section sign (§, Noto Serif Display) on black, with the soft light of
the top of the page in the corner. Writes icons/*.png next to this file. Run once by hand; the PNGs are kept in the
repository so the build needs no image library."""
import os
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
FONT = os.path.join(HERE, "..", "fonts", "noto-serif-display-latin-400i.woff2")
OUT = os.path.join(HERE, "icons")


def tile(S):
    """black square with a soft light at the top left"""
    im = Image.new("RGBA", (S, S), (0, 0, 0, 255))
    glow = Image.new("L", (S, S), 0)
    ImageDraw.Draw(glow).ellipse((-S * 0.55, -S * 0.65, S * 0.75, S * 0.55), fill=70)
    glow = glow.filter(ImageFilter.GaussianBlur(S * 0.16))
    light = Image.new("RGBA", (S, S), (190, 205, 230, 255))
    im.paste(light, (0, 0), glow)
    return im


def sign(im, S, glyph, stroke):
    d = ImageDraw.Draw(im)
    f = ImageFont.truetype(FONT, round(S * glyph))
    x0, y0, x1, y1 = d.textbbox((0, 0), "§", font=f, stroke_width=stroke)
    d.text(((S - (x1 - x0)) / 2 - x0, (S - (y1 - y0)) / 2 - y0), "§", font=f, fill=(255, 255, 255, 255),
           stroke_width=stroke, stroke_fill=(255, 255, 255, 255))


def draw(size, rounded, glyph):
    """rounded: transparent rounded corners ('any' icons); otherwise full bleed (maskable, Apple).
    glyph: height of the § as a share of the icon."""
    S = size * 4
    im = tile(S)
    sign(im, S, glyph, round(S * 0.012))
    if rounded:
        pad = round(S * 0.06)
        mask = Image.new("L", (S, S), 0)
        ImageDraw.Draw(mask).rounded_rectangle((pad, pad, S - pad, S - pad), radius=round((S - 2 * pad) * 0.22), fill=255)
        edge = Image.new("L", (S, S), 0)
        ImageDraw.Draw(edge).rounded_rectangle((pad, pad, S - pad, S - pad), radius=round((S - 2 * pad) * 0.22), outline=40, width=max(2, S // 160))
        im = Image.composite(Image.new("RGBA", (S, S), (255, 255, 255, 255)), im, edge)
        out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        out.paste(im, (0, 0), mask)
        im = out
    return im.resize((size, size), Image.LANCZOS)


os.makedirs(OUT, exist_ok=True)
draw(192, True, 0.62).save(os.path.join(OUT, "icon-192.png"))
draw(512, True, 0.62).save(os.path.join(OUT, "icon-512.png"))
draw(512, False, 0.46).save(os.path.join(OUT, "maskable-512.png"))      # inside the 80% safe circle
draw(180, False, 0.56).convert("RGB").save(os.path.join(OUT, "apple-touch-icon.png"))
print("icons written to", OUT)
