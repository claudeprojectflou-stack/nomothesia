# App icon: white section sign (§) on the page's blue, rounded square. Each size is drawn on its own at 4x and
# reduced, so the 16 and 24 px versions stay sharp.
import sys
from PIL import Image, ImageDraw, ImageFont
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'
def draw(size):
    S = size * 4
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    pad = round(S * (0.04 if size <= 32 else 0.07))
    r = round((S - 2 * pad) * 0.22)
    # vertical blue gradient inside the rounded square
    grad = Image.new('RGBA', (S, S))
    gd = ImageDraw.Draw(grad)
    top, bot = (26, 115, 209), (11, 78, 150)
    for y in range(S):
        t = y / (S - 1)
        gd.line([(0, y), (S, y)], fill=tuple(round(a + (b - a) * t) for a, b in zip(top, bot)) + (255,))
    mask = Image.new('L', (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle((pad, pad, S - pad, S - pad), radius=r, fill=255)
    im.paste(grad, (0, 0), mask)
    # the sign, a bit larger at small sizes so it stays readable
    fs = round(S * (0.78 if size <= 24 else 0.70))
    f = ImageFont.truetype(FONT, fs)
    x0, y0, x1, y1 = d.textbbox((0, 0), '§', font=f)
    d.text(((S - (x1 - x0)) / 2 - x0, (S - (y1 - y0)) / 2 - y0), '§', font=f, fill=(255, 255, 255, 255))
    return im.resize((size, size), Image.LANCZOS)
sizes = [16, 24, 32, 48, 64, 128, 256]
imgs = {s: draw(s) for s in sizes}
imgs[256].save('build/icon.ico', format='ICO', sizes=[(s, s) for s in sizes], append_images=[imgs[s] for s in sizes[:-1]])
big = draw(512)
big.save('build/icon.png')
big.save('icon.png')
# preview strip
strip = Image.new('RGBA', (sum(sizes) + 10 * len(sizes) + 512, 512), (245, 246, 248, 255))
x = 0
for s in sizes:
    strip.paste(imgs[s], (x, 512 - s), imgs[s]); x += s + 10
strip.paste(big, (x, 0), big)
strip.convert('RGB').save('/tmp/icon_preview.png')
print('ok')
