#!/usr/bin/env python3
"""Packs the sakura for the web: one small file per part, so the wood can be on screen before the leaves and flowers arrive.

    python3 scripts/island-tree/pack-sakura.py <sakura.json> [out dir, default public/island/sakura]

The source is the old base64 file (git show eb02cef:public/island/sakura/sakura.json). Each <part>.bin is a gzip of:
uint32 header length, JSON header, then the streams. Every stream is stored as zigzagged differences from the vertex
before, low bytes first and high bytes after, which gzip packs far better than the raw numbers. Vertices are renumbered
in the order the triangles use them, so an index is stored as its distance from the newest vertex so far.
Positions keep 14 bits (a quarter of a millimetre on a tree one metre tall); everything else is unchanged.
world.js (unpack) reads it back.
Then run grow-sakura.py on the result: without it the tree fades in instead of growing.
"""
import base64, gzip, json, sys
from pathlib import Path
import numpy as np

src = json.load(open(sys.argv[1])); out = Path(sys.argv[2] if len(sys.argv) > 2 else "public/island/sakura")
B = base64.b64decode(src["b64"]); BITS = 14


def planes(d, wide):
    z = np.where(d >= 0, 2 * d, -2 * d - 1).astype(np.uint32).T.reshape(-1)     # component after component
    return b"".join(((z >> (8 * k)) & 255).astype(np.uint8).tobytes() for k in range(wide))


def stream(a, bits):
    a = a.astype(np.int64); m = 1 << bits; d = np.diff(a, axis=0, prepend=np.zeros((1, a.shape[1]), np.int64))
    return planes((d + m // 2) % m - m // 2, (bits + 7) // 8)                     # the shorter way round


for h in src["parts"]:
    n, ni = h["n"], h["ni"]
    get = lambda k, t, c: np.frombuffer(B, t, n * c, h[k]).reshape(n, c)
    idx = np.frombuffer(B, np.uint32 if h["i32"] else np.uint16, ni, h["idx"]).astype(np.int64)
    used, first = np.unique(idx, return_index=True); order = used[np.argsort(first)]
    new = np.empty(n, np.int64); new[order] = np.arange(len(order)); idx = new[idx]
    top = np.concatenate([[0], np.maximum.accumulate(idx)[:-1] + 1])
    pos = np.minimum(np.round(get("pos", np.uint16, 3) / 65535 * ((1 << BITS) - 1)), (1 << BITS) - 1).astype(np.int64)
    S = [("pos", pos[order], BITS), ("nor", get("nor", np.uint8, 3)[order], 8), ("uv", get("uv", np.uint16, 2)[order], 16), ("lab", get("lab", np.uint8, 1)[order], 8)]
    if "cen" in h: S.append(("cen", get("cen", np.uint16, 3)[order], 16))
    head = {k: h[k] for k in ("name", "lo", "hi", "cenlo", "cenhi") if k in h}
    head.update(n=len(order), ni=ni, bits=BITS, streams=[[k, a.shape[1], b] for k, a, b in S])
    if h["name"] == "bark": head["C"] = src["C"]
    body = b"".join(stream(a, b) for _, a, b in S) + planes((top - idx)[:, None], 3)
    hb = json.dumps(head).encode(); f = out / (h["name"] + ".bin")
    f.write_bytes(gzip.compress(len(hb).to_bytes(4, "little") + hb + body, 9, mtime=0)); print(f, f.stat().st_size)
