#!/usr/bin/env python3
"""Works out how the sakura grows, and writes it into the files pack-sakura.py made.

    python3 scripts/island-tree/grow-sakura.py [dir, default public/island/sakura]      (needs numpy and scipy)

Run it after pack-sakura.py; running it again gives the same files. It adds two things to each vertex:
  born  when it is there, on a clock that runs from 0 (the foot of the trunk) to 1.4: the wood by its distance from the foot along
        the wood, a twig a little after the branch it stands on, a leaf after its twig, a flower after that
  mid   (the wood only) the middle of the branch it is on, which it swells out from as the branch thickens
The model is one mesh for the trunk and limbs, and some 3000 loose twigs and flower stalks that only touch it.
"""
import gzip, json, sys
from collections import Counter
from pathlib import Path
import numpy as np
import scipy.sparse as sp
import scipy.sparse.csgraph as cg
from scipy.spatial import cKDTree

out = Path(sys.argv[1] if len(sys.argv) > 1 else "public/island/sakura")
CLOCK, BORN_BITS, MID_BITS, BAND = 1.4, 8, 11, .006      # BAND: how long a slice of a limb is averaged into one middle point, in the model's metres


def read(name):
    b = np.frombuffer(gzip.decompress((out / f"{name}.bin").read_bytes()), np.uint8)
    hl = int.from_bytes(b[:4].tobytes(), "little"); h = json.loads(b[4:4 + hl].tobytes()); p, n, raw, val = 4 + hl, h["n"], {}, {}
    for k, c, bits in h["streams"]:
        size = n * c * ((bits + 7) // 8); raw[k] = b[p:p + size].tobytes(); z = b[p:p + size].reshape(-1, n * c).astype(np.int64); p += size
        z = sum(z[i] << (8 * i) for i in range(len(z)))
        val[k] = (np.cumsum(((z >> 1) ^ -(z & 1)).reshape(c, n), axis=1) & ((1 << bits) - 1)).T
    ni = h["ni"]; tail = b[p:].tobytes(); z = b[p:].reshape(3, ni).astype(np.int64); back = (z[0] | z[1] << 8 | z[2] << 16) >> 1
    idx, top = np.empty(ni, np.int64), 0
    for i, v in enumerate(back.tolist()):
        idx[i] = top - v; top = max(top, top - v + 1)
    lo, hi = np.array(h["lo"]), np.array(h["hi"]); pos = lo + val["pos"] / ((1 << h["bits"]) - 1) * (hi - lo)
    cen = np.array(h["cenlo"]) + val["cen"] / 65535 * (np.array(h["cenhi"]) - np.array(h["cenlo"])) if "cen" in val else None
    return h, raw, tail, pos, cen, idx.reshape(-1, 3)


def stream(a, bits):                                      # as in pack-sakura.py
    m = 1 << bits; d = np.diff(a.astype(np.int64), axis=0, prepend=np.zeros((1, a.shape[1]), np.int64)); d = (d + m // 2) % m - m // 2
    z = np.where(d >= 0, 2 * d, -2 * d - 1).T.reshape(-1)
    return b"".join(((z >> (8 * k)) & 255).astype(np.uint8).tobytes() for k in range((bits + 7) // 8))


def write(name, h, raw, tail, new):
    streams = [s for s in h["streams"] if s[0] not in new]
    for k, (a, bits) in new.items(): raw[k] = stream(a, bits); streams.append([k, a.shape[1], bits])
    h = {**h, "streams": streams}; hb = json.dumps(h).encode(); f = out / f"{name}.bin"
    f.write_bytes(gzip.compress(len(hb).to_bytes(4, "little") + hb + b"".join(raw[s[0]] for s in streams) + tail, 9, mtime=0)); print(f, f.stat().st_size)


clock = lambda b: np.round(np.clip(b, 0, CLOCK) / CLOCK * ((1 << BORN_BITS) - 1)).astype(np.int64)[:, None]
h, raw, tail, pos, _, tri = read("bark")

# the wood as a net of points, seams closed, and how far each is from the foot
u, inv = np.unique(np.round(pos, 5), axis=0, return_inverse=True); inv = inv.ravel(); tri = inv[tri]
E = np.vstack([tri[:, :2], tri[:, 1:], tri[:, [0, 2]]]); shape = (len(u),) * 2
net = sp.coo_matrix((np.maximum(np.linalg.norm(u[E[:, 0]] - u[E[:, 1]], axis=1), 1e-7), (E[:, 0], E[:, 1])), shape=shape).tocsr()
nc, piece = cg.connected_components(net, False); size = np.bincount(piece); big = piece == np.argmax(size)
d = cg.dijkstra(net, False, indices=np.where(big & (u[:, 1] < .001))[0], min_only=True)

# trunk and limbs: slices at equal distance from the foot, one per limb it cuts; the middle runs from slice to slice
band = np.where(big, np.floor(np.where(big, d, 0) / BAND), -1); on = big[E[:, 0]]; same = on & (band[E[:, 0]] == band[E[:, 1]])
_, node = cg.connected_components(sp.coo_matrix((np.ones(same.sum()), (E[same, 0], E[same, 1])), shape=shape), False)
count = np.bincount(node); at = np.stack([np.bincount(node, u[:, j]) / count for j in range(3)], 1); far = np.bincount(node, np.where(big, d, 0)) / count
a, b = node[E[on & ~same]].T; a, b = np.where(far[a] > far[b], b, a), np.where(far[a] > far[b], a, b)
below, above = {}, {}
for (x, y), n in Counter(zip(a.tolist(), b.tolist())).items():
    if y not in below or n > below[y][1]: below[y] = (x, n)
for y, (x, _) in below.items(): above.setdefault(x, []).append(y)
mid = u.copy()
for i in np.where(big)[0]:
    n = node[i]; to = None
    if d[i] < far[n]: to = below.get(n, (None,))[0]
    elif n in above: to = min(above[n], key=lambda q: np.linalg.norm(at[q] - u[i]))
    k = 0 if to is None or count[to] < 4 else min(1, abs(d[i] - far[n]) / max(abs(far[to] - far[n]), 1e-6))
    mid[i] = at[n] if to is None else at[n] * (1 - k) + at[to] * k
near = ((net + net.T) > 0).astype(float); near = sp.diags(1 / np.maximum(np.asarray(near.sum(1)).ravel(), 1)) @ near
for _ in range(4): mid = np.where(big[:, None], (mid + near @ mid) / 2, mid)
born = np.where(big, .68 * np.where(big, d, 0) / d[big].max(), 0)

# the loose pieces: each starts where it comes nearest to the wood under it. Twigs first, then the stalks that may stand on them
rng = np.random.default_rng(4); parts = [np.where(piece == i)[0] for i in range(nc)]; there = big
for stalks, wait, spread, slow in ((False, .02, .07, 2.5), (True, .03, .06, 3)):
    src = np.where(there)[0]; tree = cKDTree(u[src]); there = there.copy()
    for i, q in enumerate(parts):
        if size[i] == size.max() or (size[i] <= 16) != stalks: continue
        gap, j = tree.query(u[q]); r = int(np.argmin(gap)); along = cg.dijkstra(net[q][:, q], False, indices=[r], min_only=True)
        x = u[q] - u[q].mean(0); x = x @ np.linalg.svd(x, full_matrices=False)[2][0]
        ring = x > np.median(x) if stalks else np.round(along / along.max() * (len(q) / 8 - 1))
        for z in np.unique(ring): mid[q[ring == z]] = u[q[ring == z]].mean(0)
        born[q] = born[src[j[r]]] + wait + rng.random() * spread + along * slow; there[q] = True
born = np.minimum(born, 1.04)
lo, hi = np.array(h["lo"]), np.array(h["hi"])
write("bark", h, raw, tail, {"mid": (np.round(np.clip((mid[inv] - lo) / (hi - lo), 0, 1) * ((1 << MID_BITS) - 1)).astype(np.int64), MID_BITS), "born": (clock(born[inv]), BORN_BITS)})

wood = cKDTree(u)
for name, wait, spread in (("leaves", 0, .09), ("petals", .12, .14)):
    h, raw, tail, _, cen, _ = read(name); each, inv = np.unique(cen, axis=0, return_inverse=True)
    b = born[wood.query(each)[1]] + wait + rng.random(len(each)) * spread
    write(name, h, raw, tail, {"born": (clock(np.minimum(b, 1.3))[inv.ravel()], BORN_BITS)})
