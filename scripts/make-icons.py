"""Generate the PWA / iOS home-screen icons (a thermometer on a green tile)."""
from pathlib import Path
from PIL import Image, ImageDraw

BACKGROUND = (31, 58, 50)
FOREGROUND = (246, 244, 239)
ACCENT = (224, 122, 95)
OUT = Path(__file__).resolve().parent.parent / "public"


def draw_icon(size: int) -> Image.Image:
    img = Image.new("RGB", (size, size), BACKGROUND)
    d = ImageDraw.Draw(img)
    u = size / 100
    # thermometer tube + bulb
    d.rounded_rectangle([42 * u, 16 * u, 58 * u, 66 * u], radius=8 * u, fill=FOREGROUND)
    d.ellipse([33 * u, 56 * u, 67 * u, 90 * u], fill=FOREGROUND)
    # mercury
    d.rounded_rectangle([47 * u, 36 * u, 53 * u, 66 * u], radius=3 * u, fill=ACCENT)
    d.ellipse([39 * u, 62 * u, 61 * u, 84 * u], fill=ACCENT)
    return img


for name, size in [("icon-192.png", 192), ("icon-512.png", 512), ("apple-touch-icon.png", 180)]:
    draw_icon(size).save(OUT / name)
    print("wrote", name)
