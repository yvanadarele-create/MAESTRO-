"""Sculpts the brain on the website and writes public/brain.bin.gz.

Needs numpy, scipy, scikit-image and fast-simplification. Layout of the file, after gunzip (little endian):
uint32 vertex count, uint32 triangle count, int16 positions (x 1/20000), uint8 fold height
and uint8 distance from the stem per vertex, uint16 triangle corners. Positions and corners
are stored as differences, see split(). The cut crystal follows in the same way: counts,
positions and corners.
"""
import gzip, pathlib, sys
import fast_simplification
import numpy as np
from scipy import sparse
from skimage.measure import marching_cubes

step = 0.0162
rng = np.random.default_rng(7)

def ellipsoid(p, c, r):
    q = (p - np.array(c)) / np.array(r)
    k0 = np.linalg.norm(q, axis=-1); k1 = np.linalg.norm(q / np.array(r), axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)

def join(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)

lo, hi = np.array([-.86, -.98, -1.02]), np.array([.86, .78, 1.02])
axes = [np.arange(a, b, step) for a, b in zip(lo, hi)]
g = np.stack(np.meshgrid(*axes, indexing="ij"), -1).astype(np.float32)
m = g.copy(); m[..., 0] = np.abs(m[..., 0])          # model one half, mirror it

half = join(ellipsoid(m, (.33, .06, .40), (.34, .43, .47)), ellipsoid(m, (.35, .20, -.06), (.36, .46, .54)), .16)
half = join(half, ellipsoid(m, (.29, .04, -.48), (.31, .37, .39)), .14)
half = join(half, ellipsoid(m, (.47, -.25, .13), (.22, .20, .45)), .035)
half = -join(-half, m[..., 0] - .012, .07)            # the long fissure between the halves
small = -join(-ellipsoid(m, (.21, -.41, -.50), (.31, .20, .27)), m[..., 0] + .012, .05)
t = np.clip((-.28 - g[..., 1]) / .58, 0, 1)
stem = np.linalg.norm(np.stack([g[..., 0], np.maximum(-.86 - g[..., 1], 0) + np.maximum(g[..., 1] + .2, 0), g[..., 2] + .16 + .16 * t], -1), axis=-1) - (.135 - .05 * t)
d = np.minimum(np.minimum(half, small), stem)
v, f, _, _ = marching_cubes(d, 0, spacing=(step,) * 3); v = v + lo
print(len(v), len(f))

pick = lambda a: np.array([np.interp(v[:, i], axes[i], np.arange(len(axes[i]))) for i in range(3)]).round().astype(int)
i = pick(None); parts = np.stack([half[tuple(i)], small[tuple(i)], stem[tuple(i)]], 1).argmin(1)

e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]])
A = sparse.csr_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(v),) * 2); A.data[:] = 1
W = sparse.diags(1 / np.asarray(A.sum(1)).ravel()) @ A
S = 0.5 * sparse.eye(len(v)) + 0.5 * W
def blur(x, n):
    for _ in range(n): x = S @ x
    return x
v = blur(v, 3)

# Folds: near cells excite, far cells inhibit, until the surface settles into a labyrinth.
u = blur(rng.standard_normal(len(v)), 6); u /= u.std()
near, far = 20, 62
for _ in range(60):
    a = blur(u, near); b = blur(a, far - near)
    u = a - b; u -= u.mean(); u = np.tanh(1.1 * u / u.std())
u = blur(u, 5); u /= np.abs(u).max()
ridge = np.sqrt(np.clip(np.abs(u) / .8, 0, 1)); ridge = 1 - (1 - ridge) ** 1.5
fine = np.abs(np.sin((v[:, 1] + .25 * v[:, 2] ** 2) * 78)) ** .6
height = np.where(parts == 0, ridge, np.where(parts == 1, fine, 1.0))
height = blur(height, 2)

n = np.zeros_like(v); t = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
for c in range(3): np.add.at(n, f[:, c], t)
n /= np.linalg.norm(n, axis=1, keepdims=True)
if (n * (v - v.mean(0))).sum() < 0: n = -n; f = f[:, ::-1]
depth = np.where(parts == 0, .062, np.where(parts == 1, .02, 0))
v = v + n * ((height - .75) * depth)[:, None]
far_ = np.linalg.norm(v - np.array([0, -.35, -.15]), axis=1)
assert len(v) < 65536
def split(a, kind):
    """Differences between neighbours, low bytes then high bytes: gzip halves the size that way."""
    d = np.diff(a.astype(np.int64), axis=0, prepend=0).astype(kind).ravel()
    return d.view("u1").reshape(-1, 2).T.tobytes()
out = b"".join([np.array([len(v), len(f)], "<u4").tobytes(), split((v * 20000).round(), "<i2"),
    (np.clip(height, 0, 1) * 255).round().astype("u1").tobytes(), (np.clip(far_ / 1.4, 0, 1) * 255).round().astype("u1").tobytes(), split(f, "<u2")])
# The crystal is the same brain cut down to large flat facets.
cv, cf = fast_simplification.simplify(v.astype("f4"), f.astype("i4"), target_count=2600, agg=8)
print(len(cv), len(cf))
out += b"".join([np.array([len(cv), len(cf)], "<u4").tobytes(), split((cv * 20000).round(), "<i2"), split(cf, "<u2")])
path = pathlib.Path(__file__).parent.parent / "public" / "brain.bin.gz"
path.write_bytes(gzip.compress(out, 9, mtime=0)); print(path.stat().st_size)
