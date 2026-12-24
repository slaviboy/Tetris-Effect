"""Makes the pictures of Painted Springs from Poly Haven's CC0 originals (numpy + Pillow, development only).

  python -I scripts/painted_springs_textures.py ground
      The crust of the basin and the meadow at its edge, from the 2k diffuse maps of rock_boulder_dry
      and aerial_grass_rock (node scripts/fetch-polyhaven-textures.ts <id> --res 2k --maps Diffuse,nor_gl
      brings them back). Large patches are evened out, so that no repeat shows from the camera. The
      crust becomes neutral with a mean of 0.5 (linear): the world gives it its tone. The meadow keeps
      its own green, at a mean brightness of 0.3.

  python -I scripts/painted_springs_textures.py firs <cards dir> <name> [<name> ...]
      Puts the tree cards of assets/blender/scripts/tree_cards.py side by side into two pictures: colour
      with outline, and light. Red is sunlight, green light from the sky, blue light from below and in
      front (the springs). The world's cards in their order: ta0 ta1 tb0 tc0 ma0 ma1 mb0 mc0.
"""
import os
import site
import sys

sys.path.append(site.getusersitepackages())
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'content/stages/painted-springs/textures')


def to_linear(a):
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def to_srgb(a):
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * np.maximum(a, 1e-6) ** (1 / 2.4) - 0.055)


def picture(a):
    return Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype('uint8'))


# ------------------------------------------------------------------ the ground


def blurred(a, sigma):
    """A Gaussian blur that runs on over the edges, as the picture does when it repeats."""
    fy = np.fft.fftfreq(a.shape[0])[:, None]
    fx = np.fft.rfftfreq(a.shape[1])[None, :]
    g = np.exp(-2 * (np.pi * sigma) ** 2 * (fx * fx + fy * fy))
    return np.stack([np.fft.irfft2(np.fft.rfft2(a[..., c]) * g, s=a.shape[:2]) for c in range(a.shape[2])], -1)


def ground(name, out, even, contrast, mean, neutral, size=1024):
    """`even`: how much of the large patches goes (1 = all of them). `mean`: how bright it comes out."""
    src = os.path.join(ROOT, 'assets/external/polyhaven', name, f'{name}_diffuse_2k.jpg')
    a = to_linear(np.asarray(Image.open(src).convert('RGB'), dtype=np.float32) / 255)
    k = a.shape[0] // size
    a = a.reshape(size, k, size, k, 3).mean((1, 3))
    wide = blurred(a, size / 11)
    own = a.mean((0, 1))
    a = (a / np.maximum(wide, 1e-3) ** even / own ** (1 - even)) ** contrast
    a = a / a.mean((0, 1)) * mean
    if not neutral:
        a *= own / own.mean()
    path = os.path.join(OUT, out)
    picture(to_srgb(a)).save(path, quality=86, method=6)
    print(out, a.shape, 'spread', [round(float(v), 3) for v in np.percentile(a, (2, 25, 50, 75, 98))], os.path.getsize(path) // 1024, 'KB')


# ------------------------------------------------------------------ the woods

CELL = (256, 512)
# The two sets were photographed in different light. Times these (linear) both are the green of a pine
# wood; bark, which is redder than needles, keeps its own colour where the two can be told apart.
GRADE = {'t': ((0.52, 0.86, 0.95), (0.78, 0.9)), 'm': ((1.75, 3.2, 2.6), None)}


def small(a):
    """Half the size (or as much smaller as a cell is)."""
    k = a.shape[1] // CELL[0]
    return a[: CELL[1] * k, : CELL[0] * k].reshape(CELL[1], k, CELL[0], k, -1).mean((1, 3))


def filled(rgb, alpha):
    """The colour of what is there carried on around it, so that no dark fringe shows at a distance."""
    c, w = rgb * alpha, alpha.copy()
    done, seen = c.copy(), alpha.copy()
    around = [(y, x) for y in (-1, 0, 1) for x in (-1, 0, 1)]
    for _ in range(9):
        c = sum(np.roll(done, at, (0, 1)) for at in around) / 9
        w = sum(np.roll(seen, at, (0, 1)) for at in around) / 9
        keep = alpha > 1 / 255
        done, seen = np.where(keep, rgb * alpha, c), np.where(keep, alpha, w)
    mean = (rgb * alpha).sum((0, 1)) / alpha.sum()
    return np.where(seen > 1e-4, done / np.maximum(seen, 1e-4), mean)


def firs(cards, names):
    def read(name, part):
        return np.asarray(Image.open(os.path.join(cards, f'{name}-{part}.png')).convert('RGBA'), dtype=np.float32) / 255

    colours, lights = [], []
    for n in names:
        a = read(n, 'colour')
        alpha = a[..., 3:]
        linear = to_linear(a[..., :3])
        times, needles = GRADE[n[0]]
        green = linear * np.array(times)
        if needles:
            t = np.clip((linear[..., 1:2] / np.maximum(linear[..., :1], 1e-4) - needles[0]) / (needles[1] - needles[0]), 0, 1)
            green = linear + (green - linear) * t
        light = np.stack([read(n, p)[..., :3].mean(-1) for p in ('sun', 'sky', 'below')], -1)
        A = small(alpha)
        c, l = (np.where(A > 1e-4, small(x * alpha) / np.maximum(A, 1e-4), 0) for x in (green, light))
        c, l = filled(c, A), filled(l, A)
        colours.append(np.concatenate([to_srgb(c), A], -1))
        lights.append(l)
        rows, cols = np.where(A[..., 0] > 0.3)
        mean = [[round(float(v), 3) for v in (x * A).sum((0, 1)) / A.sum()] for x in (c, l)]
        print(n, 'fills', round(1 - rows.min() / CELL[1], 3), 'from', round(cols.min() / CELL[0] - 0.5, 3), 'to', round(cols.max() / CELL[0] - 0.5, 3), 'colour', mean[0], 'light', mean[1])
    picture(np.concatenate(colours, 1)).save(os.path.join(OUT, 'firs_colour.webp'), quality=90, alpha_quality=95, method=6, exact=True)
    picture(np.concatenate(lights, 1)).save(os.path.join(OUT, 'firs_light.webp'), quality=90, method=6)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    if sys.argv[1:2] == ['ground']:
        ground('rock_boulder_dry', 'crust.webp', 0.62, 1.25, 0.5, True)
        ground('aerial_grass_rock', 'meadow.webp', 0.5, 1.1, 0.3, False)
    elif sys.argv[1:2] == ['firs'] and len(sys.argv) > 3:
        firs(sys.argv[2], sys.argv[3:])
    else:
        sys.exit(__doc__)
