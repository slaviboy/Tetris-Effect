"""
Ink and Water's mountains: the fluted cliffs of the Na Pali coast (Kauai), read from public elevation
data and painted with a brush.

No mountain here is invented. The heights are those of the USGS 3D Elevation Program (public domain,
a third of an arc second), carried by the "terrarium" tiles of the AWS open terrain set. A card is a
view of that land from a place on the water, drawn steeper than it is, as painters of mountains do.
The brush then works the way the old books describe it: a line along every crest, strokes that run
down the slope as the rain does, crowded in the gullies and on the side away from the light, broad
pale washes under them, and dots along the crests at the end.

A card gives four numbers to every point of its picture:

  ink     the brush by day: black strokes
  silver  the brush by night: the ribs that face the moon
  light   the form, softly: what the washes are laid by
  mist    how readily mist hides the place (low ground and far ground first)

and says where there is no mountain at all. All cards go into one picture, textures/mountains.avif
(R ink, G silver, B 0 for nothing or 0.2..1 for the light, A 0.25..1 for how far mist spares the place). mountains.json holds where each card is in it, the
places along the crests where the living dots sit, and the ways the water takes down the flutes.

usage (work: any folder for what is made on the way):
  python -I scripts/ink_and_water_mountains.py fetch assets/external/usgs/na-pali
  python -I scripts/ink_and_water_mountains.py land  assets/external/usgs/na-pali <work>
  python -I scripts/ink_and_water_mountains.py paint <work> <card> [card ...]     (a minute or so each)
  python -I scripts/ink_and_water_mountains.py pack  <work> content/stages/ink-and-water
  python -I scripts/ink_and_water_mountains.py look  <work> <card> <out.png>      (day over night)
"""
import base64
import glob
import hashlib
import json
import os
import re
import site
import sys
import urllib.request

sys.path.append(site.getusersitepackages())
import numpy as np  # noqa: E402
from PIL import Image, ImageDraw, ImageFilter  # noqa: E402

BASE = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium'
ZOOM, COLS, ROWS = 14, range(920, 932), range(7153, 7161)
CELL = 8.85  # metres between two heights, at this zoom and latitude
# What source.json says of them.
SOURCE = {
    'id': 'na-pali',
    'kind': 'elevation tiles',
    'name': 'The Na Pali coast of Kauai: heights of the USGS 3D Elevation Program, 1/3 arc second',
    'page': 'https://registry.opendata.aws/terrain-tiles/',
    'credit': 'United States 3DEP (formerly NED) and SRTM terrain data courtesy of the U.S. Geological Survey; ETOPO1 sea floor courtesy of NOAA; tiles made by Mapzen (Tilezen Joerd)',
    'licence': 'Public domain (works of the United States Government)',
    'licenceUrl': 'https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits',
    'encoding': 'terrarium: metres = red * 256 + green + blue / 256 - 32768',
    'note': 'The tiles are not committed (git-ignored); scripts/ink_and_water_mountains.py fetch downloads them again from these URLs.',
}


def tower(col, row, radius, **more):
    """A single summit cut free of the land around it, standing alone in the water."""
    return dict(summit=(col, row, radius), **more)


# Where each card is painted from (column, row, metres above the water), which way it looks and how wide,
# the elevations it covers, its size, how much steeper the land is drawn, where the light comes from
# (right, towards the eye, up).
CARDS = {
    'host': dict(eye=(1500, 400, 60), heading=152.3, fov=47.4, el=(-3.5, 27), size=(1600, 1030), lift=2.1, light=(0.75, 0.45, 0.55), seed=3, runs=150, moss=2300),
    'guest': dict(eye=(1100, 700, 60), heading=132.5, fov=45.1, el=(-3.5, 27), size=(1472, 996), lift=2.1, light=(-0.6, 0.5, 0.6), seed=7, runs=140, moss=2000),
    'coast': dict(eye=(300, 100, 60), heading=128, fov=64, el=(-1.2, 5), size=(2048, 200), lift=0.8, near=4000, far=26000, light=(0.75, 0.45, 0.55), seed=11, runs=0, moss=500),
    'peak-1': tower(1447, 1078, 430, heading=110, off=2200, fov=24, el=(-2, 42), size=(448, 832), lift=3.8, near=1200, far=3200, light=(0.6, 0.5, 0.6), seed=23, air=0.6, runs=22, moss=420),
    'peak-2': tower(1787, 905, 430, heading=290, off=2200, fov=24, el=(-2, 42), size=(448, 832), lift=3.4, near=1200, far=3200, light=(0.6, 0.5, 0.6), seed=27, air=0.6, runs=22, moss=420),
    'peak-3': tower(1538, 1040, 430, heading=290, off=2200, fov=24, el=(-2, 42), size=(448, 832), lift=3.6, near=1200, far=3200, light=(-0.6, 0.5, 0.6), seed=21, air=0.6, runs=22, moss=420),
    'peak-4': tower(1538, 1040, 430, heading=110, off=2200, fov=24, el=(-2, 42), size=(448, 832), lift=3.8, near=1200, far=3200, light=(0.6, 0.5, 0.6), seed=29, air=0.6, runs=22, moss=420),
    'islet-l': tower(1538, 1040, 560, heading=200, off=2600, fov=30, el=(-3, 27), size=(400, 400), lift=1.9, near=1500, far=3600, light=(0.75, 0.45, 0.55), seed=31, unit=1.3, air=0.3, runs=14, moss=260),
    'islet-r': tower(1447, 1078, 560, heading=200, off=2600, fov=30, el=(-3, 27), size=(448, 448), lift=1.9, near=1500, far=3600, light=(0.6, 0.5, 0.6), seed=37, unit=1.3, air=0.3, runs=14, moss=300),
}
# Where the cards lie in the picture.
SHEET = (2048, 3060)
PLACES = {'host': (0, 0), 'peak-1': (1600, 0), 'guest': (0, 1030), 'peak-2': (1600, 832), 'coast': (0, 2026), 'peak-3': (0, 2226), 'peak-4': (448, 2226), 'islet-l': (896, 2226), 'islet-r': (1296, 2226)}
SKYLINE = 73


# ------------------------------------------------------------------------------------ small tools


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def over(a, b):
    """One layer of ink laid over another."""
    return 1 - (1 - a) * (1 - b)


def blur(a, r):
    """Nearly a Gaussian: three box filters each way."""
    if r <= 0:
        return a
    k, out = max(1, int(round(r))), a.astype(np.float32)
    n = 2 * k + 1
    for _ in range(3):
        for ax in (0, 1):
            c = np.cumsum(np.pad(out, [(k + 1, k) if i == ax else (0, 0) for i in (0, 1)], 'edge'), ax, dtype=np.float64)
            out = ((np.take(c, range(n, c.shape[ax]), ax) - np.take(c, range(0, c.shape[ax] - n), ax)) / n).astype(np.float32)
    return out


def noise(shape, scale, seed, octaves=4):
    rng, (h, w), out, amp, total = np.random.default_rng(seed), shape, np.zeros(shape, np.float32), 1.0, 0
    for o in range(octaves):
        gw, gh = max(2, int(w / scale * 2**o) + 2), max(2, int(h / scale * 2**o) + 2)
        out += np.asarray(Image.fromarray(rng.random((gh, gw)).astype(np.float32), 'F').resize((w, h), Image.BICUBIC)) * amp
        total, amp = total + amp, amp * 0.5
    return out / total


def hollow(H, k):
    """How far the land around a place lies above it, at a scale of k cells."""
    B = blur(H, k)
    return (np.roll(B, k, 0) + np.roll(B, -k, 0) + np.roll(B, k, 1) + np.roll(B, -k, 1) - 4 * B) / (k * CELL)


def pick(a, x, y):
    return a[np.clip(y.astype(int), 0, a.shape[0] - 1), np.clip(x.astype(int), 0, a.shape[1] - 1)]


# --------------------------------------------------------------------------------------- the land


def fetch(tiles):
    """The tiles, and source.json beside them: where each came from. Tiles that are there already are only checked."""
    os.makedirs(tiles, exist_ok=True)
    files = []
    for x in COLS:
        for y in ROWS:
            url, name = f'{BASE}/{ZOOM}/{x}/{y}.png', f'{ZOOM}_{x}_{y}.png'
            path = os.path.join(tiles, name)
            if not os.path.exists(path):
                with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'asset-browser/1.0'}), timeout=60) as r:
                    data = r.read()
                with open(path, 'wb') as f:
                    f.write(data)
            with open(path, 'rb') as f:
                data = f.read()
            files.append({'path': name, 'url': url, 'md5': hashlib.md5(data).hexdigest(), 'size': len(data)})
    record = os.path.join(tiles, 'source.json')
    if os.path.exists(record):
        with open(record, encoding='utf-8') as f:
            known = {o['path']: o['md5'] for o in json.load(f)['files']}
        print('changed at the source since:', [o['path'] for o in files if known.get(o['path']) != o['md5']] or 'nothing')
    else:
        with open(record, 'w', encoding='utf-8', newline='') as f:
            f.write(json.dumps(dict(SOURCE, files=files), indent=2, ensure_ascii=False) + '\n')
    print(len(files), 'tiles,', sum(f['size'] for f in files), 'bytes')


def heights(tiles):
    parts = {}
    for p in glob.glob(tiles + f'/{ZOOM}_*_*.png'):
        x, y = map(int, re.match(r'\d+_(\d+)_(\d+)', os.path.basename(p)).groups())
        a = np.asarray(Image.open(p).convert('RGB')).astype(np.float64)
        parts[(x, y)] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    return np.maximum(np.block([[parts[(x, y)] for x in COLS] for y in ROWS]), -40).astype(np.float32)


def spread(a, ok, n=1):
    for _ in range(n):
        b = a.copy()
        b[1:] |= a[:-1]
        b[:-1] |= a[1:]
        b[:, 1:] |= a[:, :-1]
        b[:, :-1] |= a[:, 1:]
        a = b & ok
    return a


def flood(a, ok):
    while True:
        n = spread(a, ok, 16)
        if (n == a).all():
            return a
        a = n


def clean_coast(H):
    """
    Offshore the tiles change to the ocean's own coarse data, which stands up to 100 m above the water
    in a band along the cliffs. It is a thousand times smoother than eroded rock and is known by that:
    it is taken away, and what stands at the water after that gets a shore.
    """
    rough = blur(np.abs(H - blur(H, 1)), 1)
    even, everywhere = (rough < 0.16) & (H < 220), np.ones(H.shape, bool)
    sea = flood((H <= 0) & even, even | (H <= 0))
    sea = spread(sea, everywhere, 4) | (H <= 0.3)
    sea |= (H < 14) & spread(sea, everywhere, 3)
    core = ~spread(sea, everywhere, 3)
    land = spread(flood(H > 300, core), ~sea, 4)
    near, left = np.full(H.shape, 99, np.float32), land.copy()
    for k in range(40):
        near = np.where(left, near, np.minimum(near, k))
        left &= ~spread(~left, everywhere, 1)
    near = np.where(land, near, 0)
    H = np.where(near < 40, np.minimum(H, 3 + near * 11.0), H)
    return np.where(land, np.maximum(H, 1), -30).astype(np.float32)


def gullies_of(H):
    """-1 a rib .. 1 a gully, over three scales of the land."""
    B, g = np.where(H > 0, H, 0), np.zeros_like(H)
    for k, share in ((2, 0.5), (5, 1.0), (11, 0.9)):
        g += share * np.clip(hollow(B, k) * k**0.35 * 1.1, -1.2, 1.2)
    return np.clip(g * 0.8, -1, 1).astype(np.float32)


class Land:
    def __init__(self, H, gullies):
        gy, gx = np.gradient(H, CELL)
        self.H, self.gullies, self.gx, self.gy = H, gullies, gx.astype(np.float32), gy.astype(np.float32)

    @staticmethod
    def at(a, c, r):
        c, r = np.clip(c, 0, a.shape[1] - 1.001), np.clip(r, 0, a.shape[0] - 1.001)
        i, j = c.astype(np.int32), r.astype(np.int32)
        u, v = c - i, r - j
        return (a[j, i] * (1 - u) + a[j, i + 1] * u) * (1 - v) + (a[j + 1, i] * (1 - u) + a[j + 1, i + 1] * u) * v


def stand(H, gullies, s):
    """The land of a card and the place it is painted from."""
    if 'summit' not in s:
        return Land(H, gullies), s['eye']
    c, r, radius = s['summit']
    B, k = np.maximum(H, 0), int(radius / CELL * 1.25) + 4
    floor = float(np.percentile(B[r - 55 : r + 55, c - 55 : c + 55], 12))
    y0, y1, x0, x1 = max(0, r - k), min(H.shape[0], r + k), max(0, c - k), min(H.shape[1], c + k)
    y, x = np.mgrid[y0:y1, x0:x1]
    away, turn = np.hypot(x - c, y - r) * CELL / radius, np.arctan2(y - r, x - c)
    edge = 1 + 0.10 * np.sin(turn * 3 + c) + 0.07 * np.sin(turn * 7 + r) + 0.04 * np.sin(turn * 13 + c * 0.3)
    a = (B[y0:y1, x0:x1] - floor) * smooth(0, 0.62, edge - away)
    pad = int(4000 / CELL)
    out = np.full((a.shape[0] + 2 * pad, a.shape[1] + 2 * pad), -30, np.float32)
    out[pad : pad + a.shape[0], pad : pad + a.shape[1]] = np.where(a > 1, a, -30)
    cc, rr, h = c - x0 + pad, r - y0 + pad, np.radians(s['heading'])
    return Land(out, gullies_of(out)), (cc - np.sin(h) * s['off'] / CELL, rr + np.cos(h) * s['off'] / CELL, s.get('high', 60))


def view(land, eye, s, size, steps=2600):
    """The ground each pixel of a card shows: how far off, how high, how it slopes."""
    (w, h), (low, high), lift, near, far = size, s['el'], s['lift'], s.get('near', 250), s.get('far', 9000)
    az = np.radians(s['heading'] + np.linspace(-s['fov'] / 2, s['fov'] / 2, w))
    dx, dy = np.sin(az), -np.cos(az)
    d = (near + (far - near) * np.linspace(0, 1, steps) ** 1.35)[:, None]
    z = np.maximum(Land.at(land.H, eye[0] + dx[None] * d / CELL, eye[1] + dy[None] * d / CELL), 0) * lift
    run = np.maximum.accumulate((z - eye[2]) / d, 0)
    rows = np.tan(np.radians(np.linspace(high, low, h)))
    D = np.full((h, w), np.nan, np.float32)
    for i in range(w):
        k = np.searchsorted(run[:, i], rows, 'left')
        k0 = np.clip(k, 1, steps - 1)
        a, b = run[k0 - 1, i], run[k0, i]
        f = np.where(b > a, (rows - a) / np.maximum(b - a, 1e-9), 1.0)
        D[:, i] = np.where(k < steps, d[k0 - 1, 0] + (d[k0, 0] - d[k0 - 1, 0]) * np.clip(f, 0, 1), np.nan)
    m = np.isfinite(D)
    c, r = np.where(m, eye[0] + dx[None] * D / CELL, 0), np.where(m, eye[1] + dy[None] * D / CELL, 0)
    Z = np.where(m, Land.at(land.H, c, r) * lift, -1)
    m = m & (Z > 0.8 * lift)
    slope = [np.where(m, Land.at(g, c, r) * lift, 0) for g in (land.gx, land.gy)]
    return dict(D=np.where(m, D, 1e6).astype(np.float32), Z=Z, gx=slope[0], gy=slope[1], m=m, dx=dx, dy=dy, tan=np.where(m, np.broadcast_to(rows[:, None], (h, w)), 0), gully=np.where(m, Land.at(land.gullies, c, r), 0))


def lit_by(v, s):
    """Light on the slopes, 0..1."""
    a, l = np.radians(s['heading']), s['light']
    right, ahead = np.array([np.cos(a), np.sin(a)]), np.array([np.sin(a), -np.cos(a)])
    L = np.array([*(right * l[0] - ahead * l[1]), l[2]])
    n = np.stack([-v['gx'], -v['gy'], np.ones_like(v['gx'])], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return np.where(v['m'], np.clip(n @ (L / np.linalg.norm(L)), 0, 1), 1)


# -------------------------------------------------------------------------------------- the brush


def crests_of(v):
    """Where something nearer ends against something farther, 0..1; then rows below that crest, and how strong it is."""
    D, m = v['D'], v['m']
    up = np.vstack([np.full((1, D.shape[1]), 1e6, np.float32), D[:-1]])
    crest = np.where(up > 9e5, np.where(m, 1, 0), smooth(0.05, 0.30, np.where(m, (up - D) / np.maximum(D, 1), 0)))
    h, w = crest.shape
    below, strength = np.full((h, w), 400, np.float32), np.zeros((h, w), np.float32)
    cur, st = np.full(w, 400, np.float32), np.zeros(w, np.float32)
    for y in range(h):
        new = crest[y] > 0.12
        cur = np.where(new, 0, np.minimum(cur + 1, 400))
        st = np.where(new, np.maximum(crest[y], np.where(cur < 3, st, 0)), st)
        below[y], strength[y] = cur, st
    return below, strength


def flow_of(v, s):
    """The way water runs in the picture: pixels right and down for a step downhill."""
    gx, gy, dx, dy = v['gx'], v['gy'], v['dx'], v['dy']
    r, t = gx * dy - gy * dx, -(gx * dx + gy * dy)
    down = gx**2 + gy**2 + v['tan'] * t
    n = np.hypot(r, down) + 1e-6
    return (r / n).astype(np.float32), (down / n).astype(np.float32)


def trace(fx, fy, D, x, y, length, step):
    """Follows the water from many places at once, until it is hidden behind something nearer. Paths (steps, n, 2) and how many steps each lived."""
    n, k = len(x), int(np.max(length) / step) + 1
    P, live, steps = np.zeros((k, n, 2), np.float32), np.ones(n, bool), np.zeros(n, int)
    px, py, d0 = x.astype(np.float32), y.astype(np.float32), pick(D, x, y)
    vx, vy = pick(fx, px, py), pick(fy, px, py)
    for i in range(k):
        P[i, :, 0], P[i, :, 1] = px, py
        steps += live
        vx, vy = vx * 0.6 + pick(fx, px, py) * 0.4, vy * 0.6 + pick(fy, px, py) * 0.4
        q = np.hypot(vx, vy) + 1e-6
        nx, ny = px + vx / q * step, py + vy / q * step
        d = pick(D, nx, ny)
        live &= (np.abs(d - d0) / d0 < 0.06) & (i * step < length) & (nx > 0) & (nx < D.shape[1] - 1) & (ny > 0) & (ny < D.shape[0] - 1)
        d0, px, py = np.where(live, d, d0), np.where(live, nx, px), np.where(live, ny, py)
    return P, steps


def strokes(size, P, steps, width, dark, tail=True, batches=20):
    """Tapered strokes along the paths. Those of one darkness are drawn together, the darker over the paler."""
    w, h = size
    ink = np.zeros((h, w), np.float32)
    for g in np.array_split(np.argsort(dark), batches):
        if not len(g):
            continue
        im = Image.new('L', (w, h), 0)
        dr = ImageDraw.Draw(im)
        for i in g:
            n = steps[i]
            if n < 3:
                continue
            p, t = P[:n, i], np.linspace(0, 1, n)
            d = np.gradient(p, axis=0)
            q = np.hypot(d[:, 0], d[:, 1]) + 1e-6
            r = np.maximum(width[i] * np.sin(np.pi * t ** (0.45 if tail else 0.8)) ** 0.75 * (1 - 0.35 * t) * 0.5, 0.28)
            side = np.stack([-d[:, 1] / q * r, d[:, 0] / q * r], 1)
            dr.polygon([tuple(z) for z in np.concatenate([p + side, (p - side)[::-1]])], fill=255)
        ink = over(ink, np.asarray(im, np.float32) / 255 * float(np.mean(dark[g])))
    return ink


def paint(H, gullies, s):
    """One card. The sizes of the brush are those of a card 1536 wide; `unit` makes them broader."""
    (w, h), ss, lift = s['size'], 2, s['lift']
    W, HH = w * ss, h * ss
    rng, seed = np.random.default_rng(s['seed']), s['seed']
    land, eye = stand(H, gullies, s)
    v = view(land, eye, s, (W, HH))
    m, D, gully, lit = v['m'], v['D'], np.clip(v['gully'], -1, 1), lit_by(v, s)
    if 'summit' in s:
        # Where a tower meets the water it curves outwards all round: that is no gully.
        gully = gully * smooth(10, 150, v['Z'] / lift)
    n0, n9 = np.percentile(D[m], [3, 97])
    # How far off a place is, 0..1; `air` is less where a card is a single rock and all of it is near.
    deep = np.where(m, np.clip((D - n0) / (n9 - n0), 0, 1) * s.get('air', 1.0), 1)
    b, k = crests_of(v)
    fx, fy = flow_of(v, s)
    unit, dark, crest = ss * s.get('unit', 1.0), 1 - lit, smooth(0.1, 0.5, k)
    steep, rib = np.hypot(v['gx'], v['gy']) / lift, np.clip(-gully, 0, 1)
    dens = w * h / (1536 * 717) * s.get('density', 1.0)
    n1, n2 = noise((HH, W), 46 * unit, seed + 1), noise((HH, W), 9 * unit, seed + 2, 3)
    grain, tooth = noise((HH, W), 1.7 * ss, seed + 3, 2), noise((HH, W), 5 * ss, seed + 4, 3)
    # The flat ground along the water is not the mountain: hardly a stroke goes there, and the mist has it first.
    foot = smooth(4, 60, v['Z'] / lift) if 'summit' not in s else smooth(0, 18, v['Z'] / lift)

    def many(n, p):
        c = np.cumsum(p.ravel()[::7].astype(np.float64))
        i = np.minimum(np.searchsorted(c, rng.random(n) * c[-1]) * 7, W * HH - 1)
        return (i % W).astype(np.float32) + rng.random(n), (i // W).astype(np.float32) + rng.random(n)

    def sweep(n, p, length, width, tone, by, tail=True, hairs=0):
        """n strokes placed as p asks, down the slope. hairs: each is a brush run dry, a bundle of them."""
        n = max(1, int(n * dens))
        x, y = many(n, p)
        each = max(1, hairs)
        if hairs:
            x, y = np.repeat(x, hairs), np.repeat(y, hairs)
            ux, uy = pick(fx, x, y), pick(fy, x, y)
            across = (rng.random(len(x)) - 0.5) * np.repeat((2.5 + 6 * rng.random(n)) * unit, hairs)
            along = (rng.random(len(x)) - 0.5) * 9 * unit
            x, y = x - uy * across + ux * along, y + ux * across + uy * along
        c, d, g = len(x), pick(deep, x, y), np.clip(pick(gully, x, y), 0, 1)
        long = np.repeat(length[0] + (length[1] - length[0]) * rng.random(n) ** 1.7, each) * (0.8 + 0.4 * rng.random(c)) * unit * (1 - 0.62 * d)
        P, st = trace(fx, fy, D, x, y, long, 1.0 * ss)
        wide = np.repeat(width[0] + (width[1] - width[0]) * rng.random(n) ** 1.5, each) * unit * (1 - 0.55 * d)
        if by == 'ink':
            wide, q = wide * (0.75 + 0.5 * g), 0.5 * g + 0.6 * pick(dark, x, y) + 0.35 * rng.random(c) - 0.12
        else:
            q = pick(lit, x, y) * 0.8 + 0.4 * rng.random(c) - 0.1
        return strokes((W, HH), P, st, wide, np.clip((tone[0] + (tone[1] - tone[0]) * np.clip(q, 0, 1)) * (1 - 0.55 * d), 0.02, 1), tail)

    # The crests: a wet line, sharp above and dry below, thick and thin as the hand presses.
    wide = (1.0 + 9 * np.clip(n1 - 0.36, 0, 1) ** 1.2) * unit * (1 - 0.6 * deep) * (0.75 + 0.7 * dark)
    line = np.exp(-((b / np.maximum(wide, 0.5)) ** 1.5)) * crest
    line *= smooth(0.18, 0.44, n2 + line * 0.35 + 0.10) * (1 - 0.45 * deep) * foot
    # The slopes: washes, then a brush run dry, then fine wet strokes.
    want = np.where(m, 0.03 + 1.15 * np.clip(gully, 0, 1) ** 0.8 + 0.62 * dark**1.5 + 0.30 * np.exp(-b / (15 * unit)) * crest, 0)
    want = want * (1 - 0.35 * deep) * (1 - 0.65 * smooth(0.8, 0.22, steep)) * foot
    broad = blur(sweep(1500, want**1.6, (70, 190), (6, 15), (0.10, 0.26), 'ink', tail=False), 1.3 * ss)
    dry = sweep(1700, want**1.2, (40, 120), (0.9, 1.7), (0.30, 0.66), 'ink', hairs=6)
    fine = over(sweep(8500, want, (28, 110), (1.0, 2.6), (0.34, 0.74), 'ink'), sweep(9000, want, (12, 46), (0.7, 1.6), (0.55, 0.98), 'ink'))
    # Dots along the crests and on ledges.
    ledge = np.where(m, np.exp(-b / (6 * unit)) * crest * (n1 > 0.45) * (1 - 0.5 * deep) + 0.05 * smooth(0.7, 0.25, steep) * smooth(0.48, 0.56, n1), 0) * foot
    im = Image.new('L', (W, HH), 0)
    dr = ImageDraw.Draw(im)
    x, y = many(int(4200 * dens), ledge)
    far = pick(deep, x, y)
    for i in range(len(x)):
        r = (0.8 + 1.9 * rng.random() ** 2) * unit * (1 - 0.6 * far[i])
        a, y0 = r * (1.2 + rng.random() * 0.9), y[i] - r * (1.1 * rng.random())
        dr.ellipse([x[i] - a, y0 - r, x[i] + a, y0 + r], fill=int(255 * (0.5 + 0.45 * rng.random()) * (1 - 0.55 * far[i])))
    dots = np.asarray(im.filter(ImageFilter.GaussianBlur(0.45 * ss)), np.float32) / 255
    thin = over(dry, fine)
    thin = thin * smooth(0.10, 0.50, grain + thin * 0.8 - 0.12)
    ink = over(over(over(broad * (0.6 + 0.8 * tooth), thin), np.clip(line, 0, 1) * 0.97), dots * 0.9)

    # By night the moon draws: silver on what faces it, on the ribs and along the crests.
    moon = np.where(m, (0.04 + 1.5 * rib**0.9 + 0.8 * np.exp(-b / (9 * unit)) * crest) * lit**2.0, 0) * (1 - 0.3 * deep) * foot
    silver = over(sweep(1300, moon**1.2, (36, 120), (0.8, 1.6), (0.25, 0.7), 'silver', hairs=5), sweep(11000, moon, (18, 92), (0.8, 2.1), (0.3, 0.95), 'silver'))
    silver *= smooth(0.10, 0.48, grain + silver * 0.8 - 0.08)
    rim = np.exp(-((b / (1.15 * unit * (1 - 0.4 * deep))) ** 2)) * crest * (0.35 + 0.65 * lit) * smooth(0.2, 0.5, n2 + 0.18) * foot
    silver = over(over(silver, rim * 0.95 * (1 - 0.35 * deep)), dots * 0.8 * (0.35 + 0.65 * lit))

    # The form, softly, with a wash gathered in the gullies and under the crests.
    wash = np.clip(0.70 * dark + 0.60 * np.clip(gully, 0, 1) - 0.25 * rib + 0.30 * np.exp(-b / (24 * unit)) * crest, 0, 1)
    light = np.clip(1 - blur(np.where(m, wash, 0), 1.8 * unit) * (0.70 + 0.60 * n1), 0, 1)
    # Mist: low ground, and more of it the farther off.
    high = np.where(m, np.maximum(v['Z'], 0) / (170 * lift), 0)
    mist = np.clip(np.exp(-high * (1.5 - 1.05 * deep)) * (0.42 + 0.62 * deep) + 0.46 * deep**1.6, 0, 1)
    mist = np.maximum(mist, 1 - foot)

    def down(a):
        return np.asarray(a, np.float32).reshape(h, ss, w, ss).mean((1, 3))

    out = dict(ink=down(np.where(m, ink, 0)), silver=down(np.where(m, silver, 0)), light=down(np.where(m, light, 1)), mist=down(np.where(m, mist, 1)), cover=down(blur(m.astype(np.float32), 0.5 * ss)))
    rows = np.linspace(s['el'][1], s['el'][0], HH)[:, None]
    lowest = np.where(m, rows, 99).min(0)
    out['foot'] = np.float32(np.median(lowest[lowest < 90]))
    out['top'] = np.float32(np.where(m, rows, -99).max())
    # The skyline, as elevations at even steps from edge to edge (its foot where there is no land).
    line = np.where(m, rows, -99).max(0)
    line = np.where(line < -90, out['foot'], line)
    out['skyline'] = np.interp(np.linspace(0, W - 1, SKYLINE), np.arange(W), blur(np.repeat(line[None], 3, 0), 2 * ss)[1]).astype(np.float32)
    # The living dots: places along the crests, as 0..1 of the card (right, down).
    x, y = many(max(1, s['moss']), ledge * smooth(0.95, 0.4, deep))
    out['moss'] = np.stack([x / W, y / HH], 1).astype(np.float32)
    out['runs'], out['strength'] = runs_of(s, fx, fy, D, b, gully * foot * (1 - deep), many, (W, HH), rng)
    return out


def runs_of(s, fx, fy, D, b, gully, many, size, rng):
    """The ways water takes down the flutes: from under a crest as far as it can be seen, well apart from each other, each as the four points of a cubic curve."""
    if not s['runs']:
        return np.zeros((0, 4, 2), np.float32), np.zeros(0, np.float32)
    W, H = size
    x, y = many(6000, np.where((b > 4) & (b < 0.12 * H) & (D < 9e5), 0.03 + np.clip(gully, 0, 1) ** 1.5, 0))
    P, st = trace(fx, fy, D, x, y, np.full(len(x), 0.62 * H), 2.0)
    keep, gap = [], (0.03 if 'summit' in s else 0.012) * W
    strength = np.array([float(np.mean(np.clip(pick(gully, P[: st[i], i, 0], P[: st[i], i, 1]), 0, 1))) for i in range(len(x))])
    worth = st * (0.3 + strength)
    for i in np.argsort(-worth):
        if st[i] * 2.0 < 0.09 * H or len(keep) >= s['runs']:
            continue
        p = P[: st[i], i]
        probe = p[[0, len(p) // 3, len(p) * 2 // 3, len(p) - 1]]
        if any(np.min(np.hypot(*(P[: st[j], j][:, None] - probe[None]).transpose(2, 0, 1)), 0).mean() < gap for j in keep):
            continue
        keep.append(i)
    curves = []
    for i in keep:
        p, t = P[: st[i], i], np.linspace(0, 1, st[i])
        a, d = p[0], p[-1]
        # The two middle points by least squares, the ends as they are.
        B1, B2 = 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t)
        rest = p - np.outer((1 - t) ** 3, a) - np.outer(t**3, d)
        mid = np.linalg.lstsq(np.stack([B1, B2], 1), rest, rcond=None)[0]
        curves.append([a, mid[0], mid[1], d])
    return np.asarray(curves, np.float32).reshape(-1, 4, 2) / np.array([W, H], np.float32), strength[keep].astype(np.float32)


# --------------------------------------------------------------------------------- what is written


def pack(work, stage):
    sheet = np.zeros((SHEET[1], SHEET[0], 4), np.float32)
    cards, moss, runs = {}, [], []
    names = list(CARDS)
    for i, name in enumerate(names):
        s, c, (x, y), (w, h) = CARDS[name], np.load(f'{work}/{name}.npz'), PLACES[name], CARDS[name]['size']
        cover, spare = np.clip(c['cover'], 0, 1), 1 - np.clip(c['mist'], 0, 1)
        # Alpha goes on beyond the edge of the mountain, so that a crest is as clear as the rock below it. It is never
        # under a quarter: a picture's colours are lost where it is nothing.
        inside, reach, known = np.where(cover > 0.6, spare, 0), np.where(cover > 0.6, 1.0, 0), cover > 0.6
        for r in (2, 6, 18, 54):
            n, d = blur(inside, r), blur(reach, r)
            new = ~known & (d > 1e-3)
            spare, known = np.where(new, n / np.maximum(d, 1e-3), spare), known | new
        spare = np.where(known, spare, 1)
        sheet[y : y + h, x : x + w] = np.dstack([c['ink'], c['silver'], cover * (0.2 + 0.8 * np.clip(c['light'], 0, 1)), 0.25 + 0.75 * spare])
        cards[name] = {'rect': [x, y, w, h], 'fov': s['fov'], 'el': list(s['el']), 'foot': round(float(c['foot']), 2), 'top': round(float(c['top']), 2), 'skyline': [round(float(q), 1) for q in c['skyline']]}
        moss += [[i, *np.round(np.clip(p, 0, 1) * 65535)] for p in c['moss']]
        # A middle point of a curve may lie a little outside the card: -1..2 is written as 0..65535.
        runs += [[i, round(float(k) * 65535), *np.round(np.clip((q.ravel() + 1) / 3, 0, 1) * 65535)] for q, k in zip(c['runs'], c['strength'])]
    os.makedirs(f'{stage}/textures', exist_ok=True)
    out = f'{stage}/textures/mountains.avif'
    Image.fromarray((np.clip(sheet, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA').save(out, quality=84, subsampling='4:4:4', speed=3)

    def words(a):
        return base64.b64encode(np.asarray(a, '<u2').tobytes()).decode()

    table = {'about': 'Made by scripts/ink_and_water_mountains.py: do not edit. moss: card, right, down (0..65535 of the card). runs: card, strength, four points of a curve (right, down; -1..2 as 0..65535).', 'size': list(SHEET), 'cards': cards, 'moss': words(moss), 'runs': words(runs)}
    # One card a line: short enough to read, small enough to load.
    lines = [f'    {json.dumps(k)}: {json.dumps(v)}' for k, v in cards.items()]
    head = {k: v for k, v in table.items() if k != 'cards'}
    text = ',\n'.join([f'  {json.dumps(k)}: {json.dumps(v)}' for k, v in head.items()] + ['  "cards": {\n' + ',\n'.join(lines) + '\n  }'])
    with open(f'{stage}/mountains.json', 'w', encoding='utf-8', newline='') as f:
        f.write('{\n' + text + '\n}\n')
    print(len(moss), 'dots,', len(runs), 'runs,', os.path.getsize(out) // 1024, 'KB,', os.path.getsize(f'{stage}/mountains.json') // 1024, 'KB')


def look(work, name, out):
    """A card by day over the same by night, roughly in the colours of the world."""
    s, c = CARDS[name], np.load(f'{work}/{name}.npz')

    def lin(h):
        q = np.array([int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)])
        return np.where(q <= 0.04045, q / 12.92, ((q + 0.055) / 1.055) ** 2.4)

    ink, silver, light, mist, cover = [c[k][..., None] for k in ('ink', 'silver', 'light', 'mist', 'cover')]
    el = np.linspace(s['el'][1], s['el'][0], ink.shape[0])[:, None, None]
    rise = np.clip((el - c['foot']) / (c['top'] - c['foot']), 0, 1) + 0.12 * (light - 0.5)
    silk, body = lin('#cfa662'), lin('#2f9b78') * (1 - smooth(0.42, 0.8, rise)) + lin('#1f5cae') * smooth(0.42, 0.8, rise)
    body = lin('#b57f3e') * (1 - smooth(0.03, 0.26, rise)) + body * smooth(0.03, 0.26, rise)
    fog = smooth(0.35, 1.0, mist)
    day = body * (0.16 + 0.9 * light**1.3) * np.exp(-ink * np.array([3.4, 3.2, 2.8]))
    day = (day * (1 - fog) + silk * fog) * cover + silk * (1 - cover)
    night = lin('#101c44') * (0.25 + 1.1 * light**1.6) + lin('#dfe8ff') * silver * (0.25 + 0.75 * light) * 0.75
    night = (night * (1 - fog) + lin('#6d8fd8') * 0.12 * fog) * cover + lin('#0b1536') * (1 - cover)
    both = np.clip(np.concatenate([day, night], 0), 0, 1)
    im = Image.fromarray((np.where(both <= 0.0031308, both * 12.92, 1.055 * both ** (1 / 2.4) - 0.055) * 255).astype(np.uint8))
    dr = ImageDraw.Draw(im)
    for i, q in enumerate(c['runs']):
        p = q * np.array(s['size'])
        t = np.linspace(0, 1, 24)[:, None]
        z = (1 - t) ** 3 * p[0] + 3 * t * (1 - t) ** 2 * p[1] + 3 * t * t * (1 - t) * p[2] + t**3 * p[3]
        dr.line([tuple(a) for a in z + np.array([0, s['size'][1]])], fill=(255, 190, 60))
        dr.text(tuple(p[3] + np.array([2, s['size'][1]])), str(i), fill=(255, 220, 120))
    im.save(out)


def main():
    what, *rest = sys.argv[1:]
    if what == 'fetch':
        return fetch(rest[0])
    if what == 'land':
        H = clean_coast(heights(rest[0]))
        os.makedirs(rest[1], exist_ok=True)
        np.save(rest[1] + '/land.npy', H)
        return np.save(rest[1] + '/gullies.npy', gullies_of(H))
    if what == 'paint':
        H, g = np.load(rest[0] + '/land.npy'), np.load(rest[0] + '/gullies.npy')
        for name in rest[1:]:
            np.savez(f'{rest[0]}/{name}.npz', **paint(H, g, CARDS[name]))
            print('painted', name, flush=True)
        return None
    if what == 'pack':
        return pack(*rest)
    if what == 'look':
        return look(*rest)
    raise SystemExit(__doc__)


if __name__ == '__main__':
    main()
