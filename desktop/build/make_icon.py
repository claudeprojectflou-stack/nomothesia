# App icon in the page's look: a white italic section sign (§, Noto Serif Display) on a black rounded square with the
# soft light of the top of the page in the corner. Each size is drawn on its own at 4x and reduced; the small ones get
# a heavier sign so they stay readable. Run from desktop/: python3 build/make_icon.py
from PIL import Image, ImageDraw, ImageFilter, ImageFont
FONT = '../pipeline/fonts/noto-serif-display-latin-400i.woff2'
def draw(size):
    S = size * 4
    pad = round(S * (0.04 if size <= 32 else 0.07))
    r = round((S - 2 * pad) * 0.22)
    sq = Image.new('RGBA', (S, S), (0, 0, 0, 255))
    glow = Image.new('L', (S, S), 0)
    ImageDraw.Draw(glow).ellipse((-S * 0.55, -S * 0.65, S * 0.75, S * 0.55), fill=70)
    glow = glow.filter(ImageFilter.GaussianBlur(S * 0.16))
    sq.paste(Image.new('RGBA', (S, S), (190, 205, 230, 255)), (0, 0), glow)
    d = ImageDraw.Draw(sq)
    d.rounded_rectangle((pad, pad, S - pad, S - pad), radius=r, outline=(255, 255, 255, 46), width=max(2, S // 160))
    fs = round(S * (0.8 if size <= 24 else 0.66))
    stroke = round(S * (0.035 if size <= 24 else 0.02 if size <= 48 else 0.012))
    f = ImageFont.truetype(FONT, fs)
    x0, y0, x1, y1 = d.textbbox((0, 0), '§', font=f, stroke_width=stroke)
    d.text(((S - (x1 - x0)) / 2 - x0, (S - (y1 - y0)) / 2 - y0), '§', font=f, fill=(255, 255, 255, 255), stroke_width=stroke, stroke_fill=(255, 255, 255, 255))
    mask = Image.new('L', (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle((pad, pad, S - pad, S - pad), radius=r, fill=255)
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    im.paste(sq, (0, 0), mask)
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
