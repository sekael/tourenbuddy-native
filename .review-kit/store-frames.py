# App Store assets from the reviewer simulator's 1206x2622 shots (`sim shot name=store/final-<key>
# hires=true`, data from demo-store.sh):
#   NN-<key>.png        framed screenshots with a caption, 1206x2622 (iPhone 6.1"/6.3" slot)
#   plain/NN-<key>.png  the shots as taken
#   search-results.png  5244x2950, the "Header and Search Results" asset
# Needs Pillow (python3 -m venv v && v/bin/pip install pillow):
#   v/bin/python -I .review-kit/store-frames.py .review/store assets/fonts/inter-latin-variable.woff2 .review/store/appstore
import shutil
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

src, font_path, out = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3])
W, H = 1206, 2622
TOP, BOTTOM = (251, 230, 168), (236, 140, 146)  # the dawn icon's gradient
INK, SUB = (15, 23, 42), (30, 58, 138)
PHOTO = Path(__file__).parent.parent / "assets/images/sign-in-landscape.webp"  # the welcome screen's

# Map captions name no data source (swisstopo, SAC): the in-app attribution covers it.
SHOTS = [
    ("00-welcome", "Gemeinsam in die Berge", "Skitouren, Wanderungen und mehr planen"),
    ("01-map", "Deine Touren auf der Karte", "Topografische Karten der ganzen Schweiz"),
    ("03-calendar", "Wer hat wann Zeit?", "Freie Tage deiner Freunde im Kalender"),
    ("02-tour", "Alles zur Tour", "Route, Höhenprofil und Gehzeit"),
    ("04-partners", "Alle wissen Bescheid", "Partner, Material und Treffpunkt"),
    ("06-skiroute", "Über 3000 Routen", "Skitouren mit Schwierigkeit und Zeit"),
    ("07-offline", "Auch ohne Netz", "Offline-Karten für unterwegs"),
]


def font(size, weight):
    f = ImageFont.truetype(font_path, size)
    f.set_variation_by_name(weight)
    return f


def fit(texts, size, weight, max_w):
    """Largest size up to `size` at which every text fits: one size for the whole set."""
    d = ImageDraw.Draw(Image.new("L", (1, 1)))
    while any(d.textlength(t, font=font(size, weight)) > max_w for t in texts):
        size -= 2
    return size


def shot(name):
    im = Image.open(src / f"final-{name}-hires.png").convert("RGB")
    assert im.size == (1206, 2622), im.size
    return im


def phone(canvas, screen, x0, y0, sw, shadow_rgb=(60, 20, 30)):
    """The screen at x0,y0, sw wide, in a thin bezel with a soft shadow."""
    sh = round(screen.height * sw / screen.width)
    bezel, r = round(sw * 0.022), round(sw * 0.139)
    box = (x0 - bezel, y0 - bezel, x0 + sw + bezel, y0 + sh + bezel)
    shadow = Image.new("L", canvas.size, 0)
    ImageDraw.Draw(shadow).rounded_rectangle(
        (box[0], box[1] + sw * 0.03, box[2], box[3] + sw * 0.03), r + bezel, fill=110)
    canvas.paste(shadow_rgb, (0, 0), shadow.filter(ImageFilter.GaussianBlur(sw * 0.045)))
    ImageDraw.Draw(canvas).rounded_rectangle(box, r + bezel, fill=(17, 17, 20))
    mask = Image.new("L", (sw, sh), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, sw - 1, sh - 1), r, fill=255)
    canvas.paste(screen.resize((sw, sh), Image.LANCZOS), (x0, y0), mask)


def screenshots():
    g = Image.new("RGB", (1, H))
    for y in range(H):
        t = y / (H - 1)
        g.putpixel((0, y), tuple(round(a + (b - a) * t) for a, b in zip(TOP, BOTTOM)))
    bg = g.resize((W, H))
    k = W / 1320  # layout drawn for 1320 wide
    title_size = fit([s[1] for s in SHOTS], round(112 * k), b"Bold", W - 200 * k)
    sub_size = fit([s[2] for s in SHOTS], round(58 * k), b"Medium", W - 200 * k)
    for i, (name, title, subtitle) in enumerate(SHOTS, 1):
        key = name[3:]
        shutil.copyfile(src / f"final-{name}-hires.png", out / "plain" / f"{i:02d}-{key}.png")
        canvas = bg.copy()
        d = ImageDraw.Draw(canvas)
        for y, text, size, weight, fill in ((170, title, title_size, b"Bold", INK),
                                            (318, subtitle, sub_size, b"Medium", SUB)):
            f = font(size, weight)
            d.text(((W - d.textlength(text, font=f)) / 2, y * k), text, font=f, fill=fill)
        sw = round(1010 * k)
        phone(canvas, shot(name), (W - sw) // 2, round(500 * k), sw)
        assert canvas.size == (W, H)
        canvas.save(out / f"{i:02d}-{key}.png", optimize=True)
        print(out / f"{i:02d}-{key}.png")


def search_results():
    SW, SH = 5244, 2950
    photo = Image.open(PHOTO).convert("RGB")
    scale = max(SW / photo.width, SH / photo.height)
    photo = photo.resize((round(photo.width * scale), round(photo.height * scale)), Image.LANCZOS)
    left, top = (photo.width - SW) // 2, (photo.height - SH) // 2
    canvas = photo.crop((left, top, left + SW, top + SH)).filter(ImageFilter.GaussianBlur(3))
    # Night-blue veil, darkest behind the text on the left.
    veil = Image.new("L", (SW, 1))
    for x in range(SW):
        veil.putpixel((x, 0), round(255 * (0.78 - 0.38 * min(1, x / (SW * 0.6)))))
    canvas.paste((10, 22, 48), (0, 0), veil.resize((SW, SH)))

    # Everything inside 8 %..92 % of the width: a 3:2 crop keeps it.
    safe_l, safe_r = round(SW * 0.09), round(SW * 0.92)
    sw, gap = 980, 90
    outer = sw + 2 * round(sw * 0.022)
    x = safe_r - 3 * outer - 2 * gap
    sh = round(2622 * sw / 1206)
    for name in ("01-map", "02-tour", "03-calendar"):
        phone(canvas, shot(name), x + round(sw * 0.022), (SH - sh) // 2, sw, (0, 0, 0))
        x += outer + gap

    d = ImageDraw.Draw(canvas)
    text_w = safe_r - 3 * outer - 2 * gap - safe_l - 140
    lines = [("TourenBuddy", 270, b"Bold", (255, 255, 255)),
             ("Touren planen mit Freunden", 140, b"SemiBold", (255, 255, 255)),
             ("Topokarte · Kalender · Offline-Karten · GPX-Tracks", 84, b"Medium", (203, 213, 225))]
    lines = [(t, fit([t], s, w, text_w), w, c) for t, s, w, c in lines]
    gaps = (0, 70, 80)
    block = sum(s for _, s, _, _ in lines) + sum(gaps)
    y = (SH - block) // 2
    for (text, size, weight, fill), g in zip(lines, gaps):
        y += g
        d.text((safe_l, y), text, font=font(size, weight), fill=fill)
        y += size
    canvas.save(out / "search-results.png", optimize=True)
    print(out / "search-results.png")


if out.exists():
    shutil.rmtree(out)
(out / "plain").mkdir(parents=True)
screenshots()
search_results()
