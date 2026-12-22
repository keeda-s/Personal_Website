"""Paint the island's rocks into the still sea: run again whenever the rocks in world.js change shape.

The sea is a painting, so the rocks' reflection is in it. This takes the first rock pile's reflection out, lays the
current island's in, and rebuilds plate5-ratio.png, the blurred table the page uses to tint the sea at each time of day.

usage: python3 clean-plates.py SRC_DIR REFLECTION_DIR OUT_DIR   (needs numpy, pillow, scipy)
SRC_DIR         plate5*.webp as they were with the pile (git show d0ad4f5:public/island/<name>)
REFLECTION_DIR  rf-{day,dusk,night,dawn,storm}.png from reflection.mjs
OUT_DIR         copy what lands here into public/island/
"""
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, gaussian_filter1d, zoom

SRC, REF, OUT = sys.argv[1:4]
W, H = 2752, 1536
HZ = int(round(.5911 * H))
L, R = 430, 2330                 # the pile's reflection sat between these columns
rng = np.random.default_rng(5)


def ss(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def ripple(patch, n):
    """A strip n wide of the patch's fine texture: random pieces, some mirrored, cross-faded."""
    h, w, _ = patch.shape
    hi = patch - gaussian_filter1d(patch, 45, axis=1, mode="reflect")
    piece, fade = int(w * .7), 90
    out, wt = np.zeros((h, n + piece * 2, 3)), np.zeros((1, n + piece * 2, 1))
    ramp = np.minimum(1, np.minimum(np.arange(piece) + 1, piece - np.arange(piece)) / fade)[None, :, None]
    x = 0
    while x < n + piece:
        s = rng.integers(0, w - piece)
        p = hi[:, s:s + piece]
        out[:, x:x + piece] += (p[:, ::-1] if rng.random() < .5 else p) * ramp
        wt[:, x:x + piece] += ramp ** 2
        x += piece - fade
    return (out / np.sqrt(np.maximum(wt, 1e-3)))[:, 100:100 + n]


def clean(a, storm):
    y0, y1, y2 = HZ + 1, 1105, 1250           # rebuilt down to y1, only its colour corrected from there to y2
    b = a.copy()
    band = a[y0:y2]
    left, right = band[:, 40:L - 20], band[:, R + 20:W - 20]
    # the open sea's own colour either side, carried across
    cl = gaussian_filter1d(np.median(left[:, -260:], 1), 5, axis=0)
    cr = gaussian_filter1d(np.median(right[:, :260], 1), 5, axis=0)
    x = np.arange(W)
    k = ss(x, L - 60, R + 60)[None, :, None]
    base = cl[:, None] * (1 - k) + cr[:, None] * k
    tex = ripple(left, W) * (1 - k) + ripple(right, W) * k
    new = base + tex
    low = np.stack([gaussian_filter(band[..., c], (14, 70)) for c in range(3)], -1)
    fixed = band + (base - low) * .8            # keeps the sea floor's own marks
    v = np.arange(y0, y2)[:, None, None]
    down = 1 - ss(v, y1 - 50, y1 + 40)
    mixed = new * down + fixed * (1 - down)
    m = ss(x, L - 150, L + 10) * (1 - ss(x, R - 10, R + 150))
    m = m[None, :, None] * (1 - ss(v, y2 - 130, y2))
    b[y0:y2] = band * (1 - m) + mixed * m
    return b


def reflect(a, name):
    r = np.asarray(Image.open(f"{REF}/rf-{name}.png").convert("RGBA").resize((W, H), Image.LANCZOS)).astype(float)
    r[..., :3] *= r[..., 3:] / 255
    f = np.zeros_like(r)
    n = min(HZ, H - HZ)
    f[HZ:HZ + n] = r[HZ - n:HZ][::-1]
    # wavelets smear it down and break it into streaks, more so towards us
    f = np.stack([gaussian_filter(f[..., c], (9, 3)) for c in range(4)], -1)
    ys = np.arange(H)
    noise = gaussian_filter(rng.standard_normal((H, W)), (2.2, 34)); noise /= noise.std()
    shift = (noise * np.clip((ys[:, None] - HZ) / 26, 0, 11)).astype(int)
    f = f[ys[:, None], np.clip(np.arange(W)[None] + shift, 0, W - 1)]
    streak = gaussian_filter(rng.standard_normal((H, W)), (1.8, 26)); streak = np.clip(.8 + .3 * streak / streak.std(), .15, 1.1)
    strength = {"storm": .22}.get(name, .62) * (1 - .8 * ss(ys, HZ + 80, HZ + 430))[:, None] * streak
    al = f[..., 3:] / 255 * strength[..., None]
    return a * (1 - al) + f[..., :3] * strength[..., None]


for name, stem in [("day", "plate5"), ("dusk", "plate5-dusk"), ("night", "plate5-night"), ("dawn", "plate5-dawn"), ("storm", "plate5-storm")]:
    a = np.asarray(Image.open(f"{SRC}/{stem}.webp").convert("RGB")).astype(float)
    b = np.clip(reflect(clean(a, name == "storm"), name), 0, 255).round().astype(np.uint8)
    im = Image.fromarray(b)
    im.save(f"{OUT}/{stem}.webp", quality=91, method=6)
    im.resize((W // 2, H // 2), Image.LANCZOS).save(f"{OUT}/{stem}-s.webp", quality=88, method=6)


# the sea takes only the blurred colour of each painted light, as a ratio to the day painting (RATIO in index.html:
# four tiles, night, dawn, dusk, storm; stored / 2.5). Sea and sky are blurred apart, so no sunset bleeds into the water.
TW, TH = 128, 72


def small(stem):
    return np.asarray(Image.open(f"{OUT}/{stem}.webp").convert("RGB").resize((TW, TH), Image.BOX)).astype(float)


def blur(c, w):
    s = (3, 9)
    return np.stack([gaussian_filter(c[..., i] * w, s) for i in range(3)], -1) / (gaussian_filter(w, s)[..., None] + 1e-6)


rows = np.arange(TH)
sea = (rows >= np.ceil(.5911 * TH)).astype(float)[:, None] * np.ones((1, TW))
day, tiles = small("plate5"), []
for light in ("night", "dawn", "dusk", "storm"):
    a = small(f"plate5-{light}")
    r = [blur(a, w) / np.maximum(blur(day, w), 1) for w in (sea, 1 - sea)]
    tiles.append(np.clip(np.where((rows > .5911 * TH - 3)[:, None, None], *r) / 2.5 * 255, 0, 255))
Image.fromarray(np.concatenate(tiles).round().astype(np.uint8)).save(f"{OUT}/plate5-ratio.png")
