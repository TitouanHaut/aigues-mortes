"""Prépare les icônes de marchandises (extension marchands et bâtisseurs) pour le jeu.

Lit design/marchandises/png/{vin,ble,tissu}.* (intouchés), rend transparent le fond blanc
autour du jeton, recadre au plus juste et écrit des WebP 256 px dans design/marchandises/jeu/.
Usage : python3 scripts/marchandises-png.py
"""
from collections import deque
from pathlib import Path
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent / "design" / "marchandises"
SIZE = 256


def cut(im: Image.Image) -> Image.Image:
    im = im.convert("RGBA")
    w, h = im.size
    px = im.load()
    white = lambda p: p[3] < 128 or min(p[:3]) > 228
    # Fond : le transparent et le blanc reliés aux bords (le parchemin du jeton est crème, pas blanc).
    bg = bytearray(w * h)
    todo = deque((x, y) for x in range(w) for y in (0, h - 1)) + deque((x, y) for y in range(h) for x in (0, w - 1))
    while todo:
        x, y = todo.popleft()
        if bg[y * w + x] or not white(px[x, y]):
            continue
        bg[y * w + x] = 1
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < h and not bg[ny * w + nx]:
                todo.append((nx, ny))
    alpha = Image.frombytes("L", (w, h), bytes(0 if b else 255 for b in bg))
    alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.2))  # bord net, sans liseré blanc
    im.putalpha(alpha)
    im = im.crop(alpha.point(lambda a: 255 if a > 8 else 0).getbbox())
    side = max(im.size)
    out = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    out.paste(im, ((side - im.width) // 2, (side - im.height) // 2))
    return out.resize((SIZE, SIZE), Image.LANCZOS)


def main() -> None:
    out = ROOT / "jeu"
    out.mkdir(exist_ok=True)
    for good in ("vin", "ble", "tissu"):
        src = next((ROOT / "png").glob(f"{good}.*"))
        cut(Image.open(src)).save(out / f"{good}.webp", "WEBP", quality=90, method=6)
    print(f"3 icônes écrites dans {out}")


if __name__ == "__main__":
    main()
