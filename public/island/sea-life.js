// The reef and what lives on it. Everything here is made in code: no pictures, no models to download.
//
//   coral    a handful of coral heads on the dark patches the painting already has on its sea floor: boulder coral,
//            staghorn thickets, table coral, sea fans, sponges and a little seagrass, all moving with the surge
//   locals   small reef fish that hover over their own coral and dive into it when something big comes by,
//            when your cursor ripples the water near them, at night and in a storm; a parrotfish or two going
//            from head to head
//   visitors a green turtle that grazes and comes up for a breath; a manta ray; moon jellies drifting at night
//   the map  where the water is shallow and where it is deep: the coral stands on a shallow flat in front of us; beyond it a
//            deeper channel runs across in front of the island and out to the right, with an arm through the gap between
//            the island's stones. The page asks the map where each animal may go, so the big ones keep to deep water.
//
// It draws into the island page's own under-water layer, with the same camera as the water (one unit above the
// surface; x across, y up, z away from us), so the page's refraction, caustics, night and storm light fall on it
// like on everything else down there. The page calls init once, then step and draw each frame.
(function () {
  "use strict";
  const SL = (window.SEALIFE = { ready: false });
  const FLOOR = -0.7;                       // the sand, below the surface
  let HZ, F, A, small, ctx, prog, T = 0;

  // the same reef on every visit
  function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const rand = (a, b) => a + Math.random() * (b - a);
  const mix = (a, b, t) => a + (b - a) * t;
  const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

  // ---------- the lie of the sea floor ----------
  // Shallow sand and coral in front of us (the flat). Past it the channel: deep water running across in front of the
  // island, swinging towards us as it leaves on the right, and an arm of it going back through the gap between the stones.
  // deep() is 0 on the flat and 1 in the channel. The water shader darkens the same shape (DEEP_GLSL, kept beside it).
  const GAP = { x: -0.3, hw: 0.62 }, CHW = 0.95;
  const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const zc = (x) => 6.2 - 1.6 * ss(0, 8, x);                                   // the middle of the channel, at x
  const deep = (x, z) => Math.max(1 - ss(CHW - 0.6, CHW + 0.6, Math.abs(z - zc(x))), (1 - ss(GAP.hw - 0.2, GAP.hw + 0.25, Math.abs(x - GAP.x))) * ss(5.6, 6.4, z));
  SL.DEEP_GLSL = `float deepAt(vec2 P){
  float zc = 6.2 - 1.6 * smoothstep(0., 8., P.x);
  return max(1. - smoothstep(${(CHW - 0.6).toFixed(2)}, ${(CHW + 0.6).toFixed(2)}, abs(P.y - zc)),
    (1. - smoothstep(${(GAP.hw - 0.2).toFixed(2)}, ${(GAP.hw + 0.25).toFixed(2)}, abs(P.x - ${GAP.x.toFixed(2)}))) * smoothstep(5.6, 6.4, P.y)); }`;
  // A way through deep water, as points to swim to. "cross": in one side of the frame and out the other, along the channel.
  // "in": along the channel from a side, then away through the gap. "out": towards us through the gap, then off to a side.
  // side: -1 the left, 1 the right. edge is how far outside the frame it starts and ends.
  function route(kind, side, edge) {
    const A0 = 1.7985, F0 = 2.2, X = (s) => s * (0.5 * A0 * F0 * zc(s * 8) + (edge || 3)), along = (x0, x1) => { const out = [], n = Math.max(1, Math.round(Math.abs(x1 - x0) / 2.2)); for (let k = 0; k <= n; k++) { const x = x0 + (x1 - x0) * k / n; out.push([x, zc(x)]); } return out; };
    const far = [[GAP.x, 8], [GAP.x, 10], [GAP.x, 12.5], [GAP.x, 17], [GAP.x + side * 0.8, 26]];   // straight out behind the gap, so it is never seen crossing behind a stone
    if (kind === "cross") return along(X(side), X(-side));
    if (kind === "in") return along(X(side), GAP.x + side * 1.6).concat([[GAP.x + side * 0.35, zc(GAP.x) + 0.55]], far);
    return far.slice().reverse().concat([[GAP.x + side * 0.4, zc(GAP.x) + 0.5]], along(GAP.x + side * 1.8, X(side)));
  }
  SL.map = { zc, deep, route, gap: GAP, heads: () => heads };

  // ---------- geometry ----------
  // A vertex: where it is, which way it faces, its colour and how see-through, how much it moves (sway for coral,
  // flap or squeeze for animals) and how late (so a wave runs along a fan, a wing or a tentacle).
  function Geo() { this.f = []; this.c = []; this.i = []; this.n = 0; }
  Geo.prototype.v = function (p, n, col, a, w, lag) {
    this.f.push(p[0], p[1], p[2], n[0], n[1], n[2], w || 0, lag || 0);
    this.c.push(clamp(col[0], 0, 1) * 255, clamp(col[1], 0, 1) * 255, clamp(col[2], 0, 1) * 255, (a === undefined ? 1 : a) * 255);
    return this.n++;
  };
  // a sheet of nu by nv points, each from fn(u, v) = { p, col, a, w, lag }; facing away from `o.out` (a point inside),
  // or o.n for something flat. o.wrap closes it around v.
  Geo.prototype.grid = function (nu, nv, fn, o) {
    o = o || {};
    const P = [], base = this.n;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) P.push(fn(i / nu, j / nv));
    const at = (i, j) => P[clamp(i, 0, nu) * (nv + 1) + (o.wrap ? (j + nv) % nv : clamp(j, 0, nv))];
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const q = P[i * (nv + 1) + j];
      let n = o.n;
      if (!n) {
        n = norm(cross(sub(at(i + 1, j).p, at(i - 1, j).p), sub(at(i, j + 1).p, at(i, j - 1).p)));
        if (!(n[0] || n[1] || n[2])) n = [0, 0, 1];
        const out = o.out ? sub(q.p, o.out) : null;
        if (out && n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) n = [-n[0], -n[1], -n[2]];
      }
      if (o.animal) n = [-n[0], n[1], n[2]];          // along the body runs head to tail; the light wants nose-first
      this.v(q.p, n, q.col, q.a, q.w, q.lag);
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = base + i * (nv + 1) + j, b = a + nv + 1;
      this.i.push(a, b, a + 1, a + 1, b, b + 1);
    }
  };
  // a round branch along a line of points
  Geo.prototype.tube = function (pts, radii, sides, col, o) {
    o = o || {};
    const frames = pts.map((p, i) => {
      const t = norm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]));
      const ref = Math.abs(t[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
      const a = norm(cross(t, ref)); return [a, cross(t, a)];
    });
    const last = pts.length - 1;
    this.grid(last, sides, (u, v) => {
      const i = Math.round(u * last), [a, b] = frames[i], r = radii[i], an = v * 6.2832, ca = Math.cos(an) * r, sa = Math.sin(an) * r;
      const w = o.w ? o.w(i, pts[i]) : [0, 0];
      return { p: [pts[i][0] + a[0] * ca + b[0] * sa, pts[i][1] + a[1] * ca + b[1] * sa, pts[i][2] + a[2] * ca + b[2] * sa],
        col: typeof col === "function" ? col(u, v, i) : col, a: o.a, w: w[0], lag: w[1], c: pts[i] };
    }, { animal: o.animal });
    // face out from the branch's own middle, not from one point
    const per = sides + 1, start = this.n - (last + 1) * per;
    for (let i = 0; i <= last; i++) for (let j = 0; j <= sides; j++) {
      const k = (start + i * per + j) * 8, an = (j / sides) * 6.2832, [a, b] = frames[i];
      let n = [a[0] * Math.cos(an) + b[0] * Math.sin(an), a[1] * Math.cos(an) + b[1] * Math.sin(an), a[2] * Math.cos(an) + b[2] * Math.sin(an)];
      if (o.animal) n = [-n[0], n[1], n[2]];
      this.f[k + 3] = n[0]; this.f[k + 4] = n[1]; this.f[k + 5] = n[2];
    }
  };
  Geo.prototype.upload = function (gl) {
    const mk = (target, data) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); return b; };
    return { f: mk(gl.ARRAY_BUFFER, new Float32Array(this.f)), c: mk(gl.ARRAY_BUFFER, new Uint8Array(this.c)),
      i: mk(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(this.i)), n: this.i.length };
  };

  // ---------- coral ----------
  const ROCK = [0.33, 0.31, 0.29];
  // boulder coral: a lumpy dome, its valleys darker
  function boulder(g, R, c, r, h, col, seed) {
    const a1 = R() * 6.28, a2 = R() * 6.28, k1 = 3 + ((R() * 3) | 0), k2 = 4 + ((R() * 3) | 0);
    g.grid(22, 9, (u, v) => {
      const th = u * 6.2832, ph = v * 1.75;                          // a little past the widest point, so it tucks under
      const lump = Math.sin(k1 * th + a1) * Math.sin(k2 * ph + a2) * 0.5 + Math.sin(7 * th + 5 * ph + a2) * 0.25;
      const rr = r * (1 + 0.1 * lump) * Math.sin(ph), y = h * Math.cos(ph) * (1 + 0.06 * lump);
      const fine = Math.sin(19 * th + 6 * Math.sin(9 * ph)) * 0.5 + 0.5;
      return { p: [c[0] + Math.cos(th) * rr, c[1] + Math.max(y, -0.02), c[2] + Math.sin(th) * rr * 0.9],
        col: mix3(col, [col[0] * 0.55, col[1] * 0.55, col[2] * 0.5], 0.35 * fine + 0.3 * (0.5 - 0.5 * lump) + 0.35 * v * v) };
    }, { wrap: true, out: [c[0], c[1] - r, c[2]] });
  }
  // the rubble a coral head stands on, patched with pink coralline crust
  function rubble(g, R, c, r, h) {
    const a = R() * 6.28, b = R() * 6.28;
    g.grid(14, 6, (u, v) => {
      const th = u * 6.2832, ph = v * 1.6, lump = Math.sin(3 * th + a) * Math.cos(2 * ph + b) + 0.5 * Math.sin(5 * th + b);
      const rr = r * (1 + 0.22 * lump) * Math.sin(ph), crust = Math.sin(4 * th + a) * Math.sin(5 * ph + b) > 0.45 ? 1 : 0;
      return { p: [c[0] + Math.cos(th) * rr, c[1] + h * Math.cos(ph) * (1 + 0.2 * lump), c[2] + Math.sin(th) * rr],
        col: mix3(mix3(ROCK, [0.22, 0.21, 0.2], v), [0.56, 0.36, 0.42], crust * 0.6) };
    }, { wrap: true, out: [c[0], c[1] - r, c[2]] });
  }
  // staghorn: a thicket of forking branches reaching up, pale at their growing tips
  function staghorn(g, R, c, h, col, tip) {
    const grow = (p, d, len, r, depth) => {
      const mid = [p[0] + d[0] * len * 0.5, p[1] + d[1] * len * 0.5 + len * 0.04, p[2] + d[2] * len * 0.5];
      const end = [p[0] + d[0] * len, p[1] + d[1] * len, p[2] + d[2] * len];
      const t0 = (p[1] - c[1]) / h, t1 = (end[1] - c[1]) / h, last = depth >= 3;
      g.tube([p, mid, end], [r, r * 0.86, last ? r * 0.35 : r * 0.72], 5, (u) => mix3(col, tip, clamp(mix(t0, t1, u) * 1.15 - 0.25 + (last ? u * 0.45 : 0), 0, 1)));
      if (last) return;
      const n = depth === 0 ? 3 : 2 + (R() < 0.35 ? 1 : 0);
      for (let k = 0; k < n; k++) {
        const nd = norm([d[0] + (R() - 0.5) * 1.3, d[1] * 0.8 + 0.55 + R() * 0.3, d[2] + (R() - 0.5) * 1.3]);
        grow(end, nd, len * (0.66 + R() * 0.16), r * 0.7, depth + 1);
      }
    };
    const trunks = 4 + ((R() * 3) | 0);
    for (let k = 0; k < trunks; k++) {
      const an = (k / trunks) * 6.28 + R(), out = 0.45 + R() * 0.4;
      grow([c[0] + Math.cos(an) * h * 0.08, c[1], c[2] + Math.sin(an) * h * 0.08], norm([Math.cos(an) * out, 1, Math.sin(an) * out]), h * (0.34 + R() * 0.1), h * 0.05, 0);
    }
  }
  // table coral: a thin plate on a stalk, ridged from the middle out, its rim pale where it is growing
  function table(g, R, c, r, h, col) {
    const a = R() * 6.28, k = 5 + ((R() * 3) | 0), tilt = [(R() - 0.5) * 0.25, (R() - 0.5) * 0.25];
    const prof = [[0.001, 0.01], [0.5, 0.0], [0.86, -0.004], [1.0, -0.02], [0.96, -0.045], [0.6, -0.07], [0.16, -0.13], [0.09, -0.4], [0.13, -1]];
    g.grid(prof.length - 1, 26, (u, v) => {
      const i = Math.round(u * (prof.length - 1)), [pr, py] = prof[i], th = v * 6.2832;
      const wob = 1 + (0.1 * Math.sin(k * th + a) + 0.05 * Math.sin(11 * th + a * 2)) * (i < 6 ? 1 : 0);
      const rr = r * pr * wob, x = Math.cos(th) * rr, z = Math.sin(th) * rr;
      const ridge = 0.5 + 0.5 * Math.sin(30 * th + 8 * pr);
      let cc = mix3(col, [col[0] * 0.6, col[1] * 0.62, col[2] * 0.6], 0.4 * ridge);
      if (i <= 3) cc = mix3(cc, [0.9, 0.86, 0.7], Math.pow(pr, 9) * 0.6); else cc = mix3(cc, [0.2, 0.19, 0.17], 0.55);
      return { p: [c[0] + x, c[1] + h + py * h + (i < 6 ? x * tilt[0] + z * tilt[1] : 0), c[2] + z], col: cc };
    }, { wrap: true, out: [c[0], c[1] + h * 0.9, c[2]] });
  }
  // a sea fan: flat, fine, facing the surge and bowing to it
  function fan(g, R, c, h, col, face) {
    const wx = Math.cos(face), wz = Math.sin(face);
    const grow = (p, an, len, r, depth) => {
      const end = [p[0] + Math.sin(an) * len * wx, p[1] + Math.cos(an) * len, p[2] + Math.sin(an) * len * wz];
      const w = (q) => { const t = clamp((q[1] - c[1]) / h, 0, 1.3); return [t * t, t * 1.6]; };
      g.tube([p, end], [r, r * 0.7], 4, (u) => mix3([col[0] * 0.55, col[1] * 0.55, col[2] * 0.55], col, clamp((mix(p[1], end[1], u) - c[1]) / h + 0.2, 0, 1)), { w: (i, q) => w(q) });
      if (depth >= 5) return;
      const n = depth < 2 ? 3 : 2;
      for (let k = 0; k < n; k++) grow(end, an * 0.75 + (k - (n - 1) / 2) * (0.75 - depth * 0.05) + (R() - 0.5) * 0.3, len * (0.7 + R() * 0.12), r * 0.72, depth + 1);
    };
    grow(c, (R() - 0.5) * 0.2, h * 0.3, h * 0.022, 0);
  }
  // a vase sponge
  function sponge(g, R, c, r, h, col) {
    const prof = [[0.45, 0], [0.8, 0.45], [1, 0.95], [0.9, 1], [0.72, 0.9], [0.5, 0.45]], lean = [(R() - 0.5) * 0.3, (R() - 0.5) * 0.3];
    g.grid(prof.length - 1, 12, (u, v) => {
      const i = Math.round(u * (prof.length - 1)), [pr, py] = prof[i], th = v * 6.2832, rr = r * pr * (1 + 0.06 * Math.sin(5 * th));
      return { p: [c[0] + Math.cos(th) * rr + lean[0] * py * h, c[1] + py * h, c[2] + Math.sin(th) * rr + lean[1] * py * h],
        col: i >= 4 ? [col[0] * 0.3, col[1] * 0.3, col[2] * 0.3] : mix3([col[0] * 0.6, col[1] * 0.6, col[2] * 0.6], col, py) };
    }, { wrap: true, out: [c[0] + lean[0] * h * 0.5, c[1] + h * 0.5, c[2] + lean[1] * h * 0.5] });
  }
  // seagrass: a tuft of ribbons that lean and stream together
  function grass(g, R, c, h, n) {
    for (let k = 0; k < n; k++) {
      const an = R() * 6.28, d = R() * h * 0.5, bx = c[0] + Math.cos(an) * d, bz = c[2] + Math.sin(an) * d * 0.6;
      const hh = h * (0.55 + R() * 0.6), wd = 0.008 + R() * 0.005, lx = (R() - 0.5) * 0.5, lag = R() * 2, tone = R();
      g.grid(5, 1, (u, v) => ({ p: [bx + (v - 0.5) * wd * (1 - u * 0.6) + lx * hh * u * u, c[1] + hh * u, bz + 0.1 * hh * u * u],
        col: mix3([0.08, 0.16, 0.1], mix3([0.2, 0.36, 0.18], [0.34, 0.42, 0.2], tone), u), w: Math.pow(u, 1.4) * 1.6, lag: lag + u * 1.2 }), { n: [0, 0.8, -0.6] });
    }
  }
  // finger coral: a clump of short blunt fingers
  function fingers(g, R, c, h, col) {
    const n = 7 + ((R() * 5) | 0);
    for (let k = 0; k < n; k++) {
      const an = R() * 6.28, d = Math.sqrt(R()) * h * 0.55, hh = h * (0.5 + R() * 0.6) * (1 - d / h * 0.5), lean = [Math.cos(an) * d * 0.5, Math.sin(an) * d * 0.5];
      const p0 = [c[0] + Math.cos(an) * d, c[1], c[2] + Math.sin(an) * d];
      g.tube([p0, [p0[0] + lean[0] * 0.5, p0[1] + hh * 0.55, p0[2] + lean[1] * 0.5], [p0[0] + lean[0], p0[1] + hh, p0[2] + lean[1]]], [h * 0.085, h * 0.075, h * 0.03], 5,
        (u) => mix3([col[0] * 0.5, col[1] * 0.5, col[2] * 0.5], mix3(col, [1, 0.97, 0.9], u > 0.8 ? 0.35 : 0), u));
    }
  }

  const STAG = [[[0.6, 0.42, 0.22], [0.95, 0.88, 0.7]], [[0.3, 0.33, 0.7], [0.75, 0.8, 1]], [[0.72, 0.32, 0.4], [1, 0.82, 0.84]], [[0.36, 0.5, 0.28], [0.85, 0.92, 0.6]]];
  const DOME = [[0.62, 0.45, 0.14], [0.36, 0.46, 0.2], [0.66, 0.36, 0.3], [0.48, 0.38, 0.56], [0.7, 0.56, 0.3]];
  const TABLE = [[0.4, 0.3, 0.16], [0.34, 0.3, 0.2], [0.42, 0.26, 0.26], [0.36, 0.34, 0.16]];
  const FAN = [[0.86, 0.24, 0.18], [0.58, 0.26, 0.7], [0.96, 0.52, 0.12]];
  const SPONGE = [[0.5, 0.28, 0.72], [0.92, 0.52, 0.16], [0.8, 0.22, 0.3]];
  const CRUST = [[0.4, 0.36, 0.31], [0.46, 0.4, 0.22], [0.5, 0.32, 0.36], [0.3, 0.36, 0.29], [0.54, 0.45, 0.27]];
  const SAND = [0.8, 0.8, 0.72];

  // one coral head (a "bommie"): a mound of old reef rock, crusted over, with living coral crowding every part of it.
  // `rich` 0..1 says how much grows there.
  function buildHead(h, seed) {
    const R = rng(seed), g = new Geo(), r = h.r, c = [h.x, FLOOR, h.z], pick = (a) => a[(R() * a.length) | 0];
    const a1 = R() * 6.28, a2 = R() * 6.28, H = r * (0.34 + 0.2 * h.rich);
    // the mound's height at a point on it
    const hill = (dx, dz) => {
      const th = Math.atan2(dz, dx), t = Math.hypot(dx, dz / 0.8) / (r * (1 + 0.16 * Math.sin(3 * th + a1) + 0.1 * Math.sin(5 * th + a2)));
      const lump = Math.sin(dx * 7.5 / r + a1) * Math.sin(dz * 9 / r + a2) * 0.5 + Math.sin(dx * 15 / r + a2) * Math.sin(dz * 13 / r) * 0.25;
      return [H * Math.pow(Math.max(0, 1 - t * t), 0.65) * (1 + 0.32 * lump), lump, t];
    };
    const on = (d, an, sink) => { const dx = Math.cos(an) * d * r, dz = Math.sin(an) * d * r * 0.8; return [c[0] + dx, FLOOR + hill(dx, dz)[0] - (sink || 0) * r, c[2] + dz]; };
    // its shadow, soft, on the sand
    g.grid(3, 20, (u, v) => { const th = v * 6.2832, rr = r * 1.5 * u; return { p: [c[0] + Math.cos(th) * rr, FLOOR + 0.004, c[2] + Math.sin(th) * rr * 0.8], col: [0.04, 0.12, 0.14], a: [0.6, 0.5, 0.26, 0][Math.round(u * 3)] }; }, { n: [0, 1, 0] });
    const a0 = R() * 6.28;
    // table coral: tiers of plates, highest at the back, the lower ones reaching out over the sand
    const nt = h.lite ? (h.rich > 0.45 ? 1 : 0) : h.rich > 0.8 ? 4 : h.rich > 0.5 ? 3 : h.rich > 0.3 ? 1 : 0;
    for (let k = 0; k < nt; k++) {
      const p = on(0.25 + 0.2 * k + R() * 0.1, a0 + 3.2 + k * 1.9 + R() * 0.6, 0.03), tr = r * (0.42 - 0.07 * k + R() * 0.08);
      table(g, R, p, tr, r * (0.2 + R() * 0.1), pick(TABLE));
    }
    // boulder coral, big and small
    const nb = h.lite ? 2 : 2 + Math.round(h.rich * 3);
    for (let k = 0; k < nb; k++) {
      const p = on(k ? 0.35 + R() * 0.5 : 0.25, a0 + 0.4 + k * 2.4 + R(), 0.02), br = r * (k ? 0.1 + R() * 0.12 : 0.26 + R() * 0.08);
      boulder(g, R, p, br, br * 0.85, pick(DOME));
    }
    // staghorn thickets
    const ns = h.lite ? 1 : small ? 2 : 2 + Math.round(h.rich * 3);   // the costly part, so fewer on a phone
    for (let k = 0; k < ns; k++) {
      const p = on(0.3 + R() * 0.45, a0 + 1.7 + k * 2.05 + R() * 0.5, 0.03), sh = r * (0.34 + R() * 0.22), [col, tip] = pick(STAG);
      staghorn(g, R, p, sh, col, tip);
      if (k === 0) h.stag = [p[0], p[1] + sh, p[2]];
    }
    for (let k = 0; k < 1 + Math.round(h.rich * 3); k++) fingers(g, R, on(0.3 + R() * 0.55, R() * 6.28, 0.02), r * (0.14 + R() * 0.08), pick(R() < 0.5 ? DOME : SPONGE));
    // sea fans standing off the flanks, where the surge runs past
    if (h.rich > 0.3) for (let k = 0; k < (h.rich > 0.8 ? 3 : 2); k++) fan(g, R, on(0.55 + R() * 0.3, a0 + 4.3 + k * 2.3, 0.02), r * (0.55 + R() * 0.3), pick(FAN), (R() - 0.5) * 0.8);
    if (h.rich > 0.5) for (let k = 0; k < 2; k++) { const p = on(0.6 + R() * 0.25, a0 + 5.6 + k * 2.9, 0.02), col = pick(SPONGE); sponge(g, R, p, r * 0.085, r * 0.3, col); sponge(g, R, [p[0] + r * 0.12, p[1] - 0.01, p[2] + 0.02], r * 0.065, r * 0.2, col); }
    for (let k = 0; k < 2; k++) { const an = a0 + k * 3 + R(); grass(g, R, [c[0] + Math.cos(an) * r * 1.15, FLOOR, c[2] + Math.sin(an) * r * 0.9], r * (0.2 + R() * 0.1), small ? 5 : 9); }
    const body = g.n;
    g.grid(11, 40, (u, v) => {
      const th = v * 6.2832, d = u * 1.12 * r, dx = Math.cos(th) * d, dz = Math.sin(th) * d * 0.8, [y, lump] = hill(dx, dz);
      const k = Math.sin(dx * 11 / r + a2) + Math.sin(dz * 14 / r + a1) + Math.sin((dx + dz) * 23 / r);
      let col = CRUST[((k + 3) * 0.83) | 0] || CRUST[0];
      col = mix3(col, [0.14, 0.14, 0.13], clamp(0.25 - lump * 0.8, 0, 0.7));
            return { p: [c[0] + dx, FLOOR + y + (u > 0.99 ? 0.006 : 0), c[2] + dz], col, a: clamp((1 - u) * 3.2, 0, 1) };   // its foot fades into the sand
    }, { wrap: true, out: [c[0], FLOOR - r, c[2]] });
    // down in among it everything is in shade
    let top = 0; for (let k = 1; k < g.f.length; k += 8) top = Math.max(top, g.f[k] - FLOOR);
    for (let k = 0; k < g.n; k++) { if (k < body && g.c[k * 4 + 3] < 255) continue; const t = clamp((g.f[k * 8 + 1] - FLOOR) / (top * 0.7), 0, 1), s = 0.62 + 0.44 * t; for (let q = 0; q < 3; q++) g.c[k * 4 + q] = Math.min(255, g.c[k * 4 + q] * s); }
    // nothing grows closer to the surface than this: the shark and the silver school pass over the reef, and must clear it
    const CAP = 0.3;
    if (top > CAP) { const k = CAP / top; for (let q = 1; q < g.f.length; q += 8) g.f[q] = FLOOR + (g.f[q] - FLOOR) * k; top = CAP; }
    h.top = FLOOR + Math.min(top, H + r * 0.25);
    return g;
  }

  // ---------- animals ----------
  // Bodies are built nose (s = 0) to tail (s = 1) in body lengths: [s, side, up].
  function fishMesh(o) {
    const g = new Geo(), N = 12, tailS = 0.8;
    const H = (s) => o.h * Math.max(0.1, Math.pow(Math.sin(Math.PI * Math.pow(clamp(s / tailS, 0, 1), o.blunt || 0.72)), 0.8) + 0.1 * (s / tailS));
    g.grid(N, 10, (u, v) => {
      const s = u * tailS, an = v * 6.2832, hh = H(s) * (u < 0.02 ? 0.3 : 1), up = Math.sin(an);
      return { p: [s, Math.cos(an) * hh * o.thick, up * hh], col: o.col(s, up, 0) };
    }, { wrap: true, animal: true, out: [0.4, 0, 0] });
    const fin = { n: [0, 0.55, 0.83] };
    g.grid(3, 4, (u, v) => { const t = v * 2 - 1, fork = o.fork * (1 - Math.abs(t)); return { p: [tailS - 0.03 + u * (0.23 - fork * u), 0, t * mix(H(tailS) * 0.8, o.tail, u)], col: o.col(1, t, 1) }; }, fin);
    g.grid(5, 1, (u, v) => { const s = mix(0.24, 0.7, u); return { p: [s + v * 0.05, 0, H(s) * 0.9 + v * o.dorsal * Math.sin(Math.PI * Math.pow(u, 0.7))], col: o.col(s, 1.2, 2) }; }, fin);
    g.grid(3, 1, (u, v) => { const s = mix(0.48, 0.72, u); return { p: [s + v * 0.05, 0, -H(s) * 0.9 - v * o.dorsal * 0.7 * Math.sin(Math.PI * u)], col: o.col(s, -1.2, 2) }; }, fin);
    return g;
  }
  const shade = (c, up) => mix3(c, up > 0 ? [c[0] * 0.62, c[1] * 0.62, c[2] * 0.66] : [mix(c[0], 1, 0.45), mix(c[1], 1, 0.45), mix(c[2], 1, 0.45)], Math.abs(up) * 0.55);
  const KINDS = {
    // a cloud of blue-green chromis over the staghorn, all facing the current
    chromis: { len: 0.085, bend: 0.2, speed: 0.1, h: [0.1, 0.38], range: 0.75, mesh: { h: 0.19, thick: 0.42, fork: 0.1, tail: 0.17, dorsal: 0.08, col: (s, up) => shade([0.2, 0.74, 0.84], up) } },
    anthias: { len: 0.09, bend: 0.2, speed: 0.1, h: [0.05, 0.25], range: 0.8, mesh: { h: 0.17, thick: 0.42, fork: 0.12, tail: 0.18, dorsal: 0.09, col: (s, up, part) => part ? [0.95, 0.4, 0.55] : shade([1, 0.5, 0.26], up) } },
    tang: { len: 0.14, bend: 0.14, speed: 0.08, h: [0.02, 0.18], range: 1.0, mesh: { h: 0.3, thick: 0.24, fork: 0.03, tail: 0.15, dorsal: 0.07, blunt: 0.6, col: (s, up) => shade([1, 0.84, 0.16], up * 0.5) } },
    butterfly: { len: 0.12, bend: 0.14, speed: 0.07, h: [0.0, 0.14], range: 0.9, mesh: { h: 0.32, thick: 0.22, fork: 0.0, tail: 0.13, dorsal: 0.06, blunt: 0.55,
      col: (s, up, part) => (s > 0.09 && s < 0.17 && !part) ? [0.08, 0.08, 0.1] : s > 0.55 ? [1, 0.8, 0.18] : shade([0.97, 0.96, 0.9], up * 0.3) } },
    parrot: { len: 0.34, bend: 0.12, speed: 0.13, mesh: { h: 0.2, thick: 0.5, fork: 0.02, tail: 0.15, dorsal: 0.05, blunt: 0.6,
      col: (s, up, part) => part ? [0.2, 0.5, 0.86] : mix3(shade([0.16, 0.66, 0.62], up), [0.95, 0.5, 0.6], (s < 0.2 ? 0.5 : 0) + (up < -0.3 ? 0.4 : 0) + 0.25 * (Math.sin(s * 40) * Math.sin(up * 9) > 0.3 ? 1 : 0)) } },
  };
  function turtleMesh() {
    const g = new Geo(), A0 = { animal: true };
    const W = (u) => 0.3 * Math.pow(Math.sin(Math.PI * clamp(u * 0.94 + 0.04, 0, 1)), 0.55) * (1 - 0.25 * u);
    const shell = (u, v, top) => {
      const t = v * 2 - 1, e = Math.pow(Math.max(0, 1 - t * t), top ? 0.6 : 0.5), k = Math.pow(Math.sin(Math.PI * clamp(u, 0.02, 0.98)), 0.5);
      // scutes: a row down the middle and one each side, with dark seams between them
      const seam = Math.min(Math.abs(Math.sin(u * Math.PI * 5)), Math.abs(Math.abs(t) - 0.38) * 4, 1);
      const streak = 0.5 + 0.5 * Math.sin(t * 17 + u * 9) * Math.sin(u * 31);
      const col = top ? mix3([0.08, 0.06, 0.03], mix3([0.24, 0.17, 0.07], [0.5, 0.36, 0.14], streak), clamp(seam * 3, 0, 1)) : [0.82, 0.76, 0.56];
      return { p: [0.17 + 0.68 * u, t * W(u), top ? 0.13 * e * k : -0.045 * e * k], col };
    };
    g.grid(14, 10, (u, v) => shell(u, v, true), Object.assign({ out: [0.5, 0, -0.5] }, A0));
    g.grid(10, 8, (u, v) => shell(u, v, false), Object.assign({ out: [0.5, 0, 0.5] }, A0));
    const skin = (k) => mix3([0.1, 0.1, 0.07], [0.5, 0.46, 0.3], k);
    g.grid(8, 8, (u, v) => { const ph = u * Math.PI, th = v * 6.2832, r = Math.sin(ph);
      return { p: [0.105 - Math.cos(ph) * 0.105, Math.cos(th) * r * 0.055, 0.015 + Math.sin(th) * r * 0.048], col: skin(0.45 + 0.4 * Math.sin(th * 3) * Math.sin(ph * 5)) }; }, Object.assign({ wrap: true, out: [0.1, 0, 0.015] }, A0));
    for (const sg of [-1, 1]) {
      // the long front flippers, which do the swimming: the stroke runs out to the tip
      g.grid(8, 3, (u, v) => { const ch = 0.1 * Math.pow(Math.sin(Math.PI * (0.12 + 0.86 * u)), 0.7);
        return { p: [0.27 + 0.34 * Math.pow(u, 1.5) + (v - 0.35) * ch, sg * (0.2 + 0.58 * Math.sin(u * 1.45)), 0.01],
          col: skin(v < 0.2 || v > 0.9 ? 0.95 : 0.3 + 0.35 * Math.sin(u * 30) * Math.sin(v * 11)), w: Math.pow(u, 1.3), lag: u * 1.3 }; }, { n: [0, 0, 1] });
      g.grid(4, 2, (u, v) => ({ p: [0.78 + 0.17 * u + (v - 0.5) * 0.07 * Math.sin(Math.PI * (0.2 + 0.8 * u)), sg * (0.14 + 0.16 * u), -0.01], col: skin(0.4), w: 0.3 * u, lag: 2 + u }), { n: [0, 0, 1] });
    }
    return g;
  }
  function mantaMesh() {
    const g = new Geo(), SP = 1.05;
    const le = (t) => 0.1 + 0.4 * Math.pow(Math.abs(t), 1.35), te = (t) => 0.93 - 0.38 * Math.pow(Math.abs(t), 0.85);
    const wing = (top) => (u, v) => {
      const t = u * 2 - 1, a = Math.abs(t), s = mix(le(t), te(t), v);
      const th = (0.085 * Math.pow(1 - a, 1.6) + 0.004) * Math.pow(Math.sin(Math.PI * clamp(v, 0.02, 0.98)), 0.6);
      let col;
      if (top) { const patch = clamp(1 - Math.abs(a - 0.3) / 0.2, 0, 1) * clamp(1 - Math.abs(v - 0.16) / 0.16, 0, 1); col = mix3([0.03, 0.04, 0.06], [0.5, 0.56, 0.62], patch * 0.8); }
      else col = mix3([0.93, 0.95, 0.97], [0.45, 0.5, 0.56], clamp(a * 1.4 - 0.75, 0, 1) + (v > 0.85 ? 0.4 : 0));
      return { p: [s, t * SP, (top ? th : -th * 0.6) + 0.05 * a * a], col, w: Math.pow(a, 1.6), lag: a * 1.7 + v * 0.4 };
    };
    g.grid(24, 8, wing(true), { animal: true, out: [0.5, 0, -1] });
    g.grid(24, 6, wing(false), { animal: true, out: [0.5, 0, 1] });
    for (const sg of [-1, 1]) g.grid(3, 2, (u, v) => ({ p: [0.12 - 0.17 * u, sg * (0.09 + 0.03 * u + (v - 0.5) * 0.05 * (1 - u * 0.5)), 0.0 - 0.03 * u], col: [0.12, 0.14, 0.18] }), { n: [0, 0, 1] });
    const pts = [], rr = []; for (let k = 0; k <= 6; k++) { pts.push([0.9 + k * 0.13, 0, 0.005]); rr.push(0.014 * (1 - k / 6.5)); }
    g.tube(pts, rr, 4, [0.1, 0.12, 0.15], { animal: true });
    return g;
  }
  function jellyMesh() {
    const g = new Geo(), milk = [0.8, 0.9, 1];
    g.grid(16, 7, (u, v) => { const th = u * 6.2832, ph = v * 1.72, r = 0.5 * Math.sin(ph);
      return { p: [0.5 + Math.cos(th) * r, Math.sin(th) * r, 0.3 * Math.cos(ph)], col: milk, a: 0.16 + 0.34 * v * v * v, w: v * v, lag: v * 1.3 }; }, { wrap: true, animal: true, out: [0.5, 0, -0.2] });
    // the four rings a moon jelly carries under its bell
    for (let k = 0; k < 4; k++) { const an = k * 1.5708 + 0.785, cx = 0.5 + Math.cos(an) * 0.17, cy = Math.sin(an) * 0.17;
      g.grid(1, 10, (u, v) => { const th = v * 6.2832, r = 0.05 + u * 0.06; return { p: [cx + Math.cos(th) * r, cy + Math.sin(th) * r, 0.2], col: [0.96, 0.8, 0.98], a: 0.55, w: 0.12, lag: 0.3 }; }, { n: [0, 0, 1] }); }
    // a fringe of fine tentacles, and four frilled arms trailing from the middle
    for (let k = 0; k < 14; k++) { const an = (k / 14) * 6.2832, c = Math.cos(an), s = Math.sin(an);
      g.grid(3, 1, (u, v) => ({ p: [0.5 + c * 0.49 + (v - 0.5) * 0.02 * s, s * 0.49 - (v - 0.5) * 0.02 * c, -0.02 - u * 0.24], col: milk, a: 0.3 * (1 - u), w: 1 + u * 0.5, lag: 1.3 + u * 1.6 }), { n: [0, 0, 1] }); }
    for (let k = 0; k < 4; k++) { const an = k * 1.5708, c = Math.cos(an), s = Math.sin(an);
      g.grid(5, 1, (u, v) => ({ p: [0.5 + c * (0.06 + 0.05 * Math.sin(u * 7)) + (v - 0.5) * 0.07 * s, s * (0.06 + 0.05 * Math.sin(u * 7)) - (v - 0.5) * 0.07 * c, 0.12 - u * 0.5], col: [0.9, 0.86, 1], a: 0.4 * (1 - u * 0.7), w: 1.5 * u, lag: 1 + u * 2.4 }), { n: [0, 0, 1] }); }
    return g;
  }

  // ---------- one shader for all of it ----------
  const VERT = () => `
attribute vec3 aP, aN; attribute vec4 aC; attribute vec2 aW;
uniform float MODE, T;  // 0: coral, fixed in the world; 1: an animal
uniform vec4 POS;       // x, z, heading x, heading z
uniform vec4 BODY;      // length, swim phase, bend, depth below the surface
uniform vec4 ANIM;      // flap height, its phase, squeeze (a jelly's bell), pitch (nose down or up)
uniform vec4 SHAD;      // shadow on the sand: offset x, z, 1 = shadow pass
uniform vec3 LIGHT;
varying vec4 c; varying float lit, wy;
const float HZ = ${HZ.toFixed(4)}, F = ${F.toFixed(2)}, A = ${A.toFixed(5)};
void main(){
  vec3 w, N;
  if (MODE < .5) {
    // the surge: everything soft leans one way and back, a wave passing over the reef
    float s = sin(T * 1.25 + aP.x * 1.9 + aP.z * 1.3 - aW.y) * .65 + sin(T * .47 + aP.x * .6 + aW.y * .3) * .35;
    w = aP + vec3(.055, -.012 * abs(s), .02) * s * aW.x;
    N = aN;
  } else {
    float len = BODY.x;
    float k = .5 + .5 * sin(ANIM.y - aW.y);
    vec2 b = vec2(aP.x - .5, aP.y) * (1. - ANIM.z * aW.x * k * k) + vec2(.5, 0.);
    float s = b.x;
    vec2 h = POS.zw, n = vec2(-h.y, h.x);
    float bend = sin(BODY.y - s * 3.6) * BODY.z * s * s * len;
    float slope = (cos(BODY.y - s * 3.6) * -3.6 * s * s + sin(BODY.y - s * 3.6) * 2. * s) * BODY.z;
    vec2 fwd = normalize(h - n * slope), side = vec2(-fwd.y, fwd.x);
    vec2 p = POS.xy + h * (.5 - s) * len + n * bend + side * b.y * len;
    float y = (aP.z + aW.x * sin(ANIM.y - aW.y) * ANIM.x + (.5 - s) * ANIM.w) * len + BODY.w;
    if (SHAD.z > .5) { p += SHAD.xy * (y + ${(-FLOOR).toFixed(2)}); y = ${(FLOOR + 0.01).toFixed(2)}; }
    w = vec3(p.x, y, p.y);
    N = normalize(vec3(fwd * aN.x + side * aN.y, aN.z).xzy);
  }
  wy = w.y;
  float Z = max(w.z, .3);
  float u = .5 + w.x / (A * F * Z), v = HZ + (1. - w.y) / (F * Z);
  gl_Position = vec4((u * 2. - 1.) * Z, (1. - v * 2.) * Z, (Z / 20. - 1.) * Z, Z);
  lit = clamp(dot(N, LIGHT), 0., 1.) * .8 + .2 * clamp(N.y, 0., 1.);
  c = aC;
}`;
  const FRAG = `precision mediump float; varying vec4 c; varying float lit, wy;
uniform vec4 K, WCOL; uniform float GLOW, FADE;
void main(){
  if (wy > 0.) discard;
  if (K.a > 0.) { float a = K.a * c.a * FADE; gl_FragColor = vec4(K.rgb * a, a); return; }
  vec3 col = c.rgb * (.34 + .72 * lit);
  col = max(mix(vec3(dot(col, vec3(.3, .5, .2))), col, 1.3), 0.);   // the page lays water over all this; keep the colour from washing out
  float d = 1. - exp(-max(0., -wy) * WCOL.a - .08);      // the water between it and the air takes its colour
  col = mix(col * .95, WCOL.rgb, d * .34) + c.rgb * GLOW;
  gl_FragColor = vec4(col * c.a, c.a) * FADE; }`;

  // ---------- who is here ----------
  // the dark patches on the painted sea floor, in the frame (u across, v down); r in world units; rich: how much grows there
  const SPOTS = [[0.259, 0.876, 0.44, 1], [0.512, 0.866, 0.38, 0.9], [0.745, 0.838, 0.46, 1], [0.419, 0.875, 0.3, 0.55], [0.2, 0.806, 0.4, 0.7],
    [0.125, 0.815, 0.3, 0.45], [0.385, 0.8, 0.24, 0.35], [0.906, 0.868, 0.36, 0.7], [0.835, 0.8, 0.34, 0.45], [0.18, 0.757, 0.36, 0.35], [0.39, 0.765, 0.22, 0.2], [0.38, 0.955, 0.3, 0.5]];
  // the coral garden: on the left of the flat the heads crowd together, smaller ones filling in between the big ones
  // and running back to the edge of the channel. x across, z away, in the world.
  const GARDEN = [[-3.4, 3.1, 0.26, 0.5], [-3.3, 4.2, 0.3, 0.6], [-4.6, 4.5, 0.24, 0.4], [-2.6, 3.75, 0.22, 0.4], [-5.4, 4.05, 0.2, 0.3],
    [-3.9, 2.6, 0.2, 0.3], [-2.9, 4.8, 0.22, 0.4], [-6.6, 3.3, 0.24, 0.4], [-4.9, 2.85, 0.18, 0.3], [-4.1, 5.0, 0.2, 0.35], [-1.6, 4.9, 0.18, 0.3]];
  const heads = [], locals = [], jellies = [], meshes = {}; let far = [];
  let turtle = null, manta = null, nextTurtle = 0, nextManta = 0, gl = null, U = null, born = 0, fade = 0;

  function resident(h, kind) {
    const K = KINDS[kind], an = Math.random() * 6.28, d = Math.random() * h.r * 0.5;
    const home = h.stag && kind === "chromis" ? h.stag : [h.x, h.top, h.z];
    return { kind, h, home, len: K.len * rand(0.8, 1.15), x: home[0], y: home[1], z: home[2], vx: 0, vy: 0, vz: 0, hx: h.cur, hz: 0,
      tx: home[0], ty: home[1] + 0.1, tz: home[2], next: 0, ph: rand(0, 6.28), fearAt: 1e9, fearUntil: 0, vis: 0,
      hide: [home[0] + Math.cos(an) * d * 0.5, home[1] - 0.1, home[2] + Math.sin(an) * d * 0.4] };
  }

  SL.init = function (glIn, o) {
    gl = glIn; HZ = o.HZ; F = o.F; A = o.A; small = o.small; ctx = o;
    const sh = (ty, src) => { const s = gl.createShader(ty); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT())); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    U = {}; ["aP", "aN", "aC", "aW"].forEach((k) => (U[k] = gl.getAttribLocation(prog, k)));
    ["MODE", "T", "POS", "BODY", "ANIM", "SHAD", "LIGHT", "K", "WCOL", "GLOW", "FADE"].forEach((k) => (U[k] = gl.getUniformLocation(prog, k)));

    // Growing the reef takes a moment of work, so it is done a piece at a time once the page is up and drawing,
    // never in the way of the first paint; when all of it is there it fades in.
    const jobs = SPOTS.map(([u, v, r, rich], i) => () => {
      const z = (1 - FLOOR) / (F * (v - HZ)), h = { x: (u - 0.5) * A * F * z, z, r, rich, cur: i % 2 ? 1 : -1, scareAt: rand(30, 90) };
      h.buf = buildHead(h, 7919 * (i + 3)).upload(gl);
      heads.push(h);
    });
    (small ? GARDEN.filter((_, i) => i % 2 === 0) : GARDEN).forEach(([x, z, r, rich], i) => jobs.push(() => {
      const h = { x, z, r, rich, lite: true, cur: i % 2 ? 1 : -1, scareAt: rand(30, 90) };
      h.buf = buildHead(h, 104729 * (i + 5)).upload(gl);
      heads.push(h);
    }));
    jobs.push(() => { far = heads.slice().sort((p, q) => q.z - p.z); });
    Object.keys(KINDS).forEach((k) => jobs.push(() => (meshes[k] = fishMesh(KINDS[k].mesh).upload(gl))));
    jobs.push(() => { meshes.turtle = turtleMesh().upload(gl); meshes.manta = mantaMesh().upload(gl); meshes.jelly = jellyMesh().upload(gl); });
    jobs.push(() => populate(o));
    const idle = (f) => setTimeout(f, 50);
    const next = () => { const j = jobs.shift(); if (!j) return; try { j(); } catch (e) { console.warn("reef", e); return; } idle(next); };
    const begin = () => setTimeout(next, 900);
    if (document.readyState === "complete") begin(); else window.addEventListener("load", begin, { once: true });
  };
  function populate(o) {
    // who lives where: chromis over the richest heads, anthias and a few yellow tangs on the others, one pair of butterflyfish
    const cast = [["chromis", 7], ["anthias", 5], ["chromis", 6], ["anthias", 3], ["tang", 2], [null, 0], ["anthias", 2], ["tang", 2], ["chromis", 4]];
    for (let i = SPOTS.length; i < heads.length; i += 2) cast[i] = [["anthias", 3], ["chromis", 3], ["tang", 1]][(i >> 1) % 3];
    cast.forEach(([kind, n], i) => { if (!kind || !heads[i]) return; for (let k = 0; k < (small ? Math.ceil(n * 0.6) : n); k++) locals.push(resident(heads[i], kind)); });
    for (let k = 0; k < 2; k++) locals.push(resident(heads[1], "butterfly"));
    for (let k = 0; k < (small ? 1 : 2); k++) {
      const h = heads[k * 2];
      locals.push({ kind: "parrot", roam: true, len: KINDS.parrot.len * rand(0.85, 1.1), x: h.x + (k ? 6 : -6), y: FLOOR + 0.35, z: h.z, vx: 0, vy: 0, vz: 0, hx: 1, hz: 0, h, ph: 0, until: 0, vis: 1, pitch: 0 });
    }
    SL.ready = true;
  }

  const halfWidth = (Z) => 0.5 * A * F * Z;
  function startTurtle(now, inView) {
    const side = Math.random() < 0.5 ? -1 : 1, h = heads[(Math.random() * 3) | 0];
    turtle = { x: inView ? h.x + side * 2.2 : side * (halfWidth(h.z) + 1.2), z: h.z + rand(-0.3, 0.5), y: -0.38, hx: -side, hz: 0, vx: 0, vz: 0, len: rand(0.8, 0.95), ph: 0, side, h,
      state: "in", t: 0, pitch: 0, flap: 0.2, speed: 0 };
  }
  function startManta(now, inView) {
    const side = Math.random() < 0.5 ? -1 : 1, z = zc(side * 8);
    manta = { x: inView ? side * halfWidth(z) * 0.55 : side * (halfWidth(z) + 2.6), z, z0: z, y: -0.42, hx: -side, hz: 0, vx: -side * 0.42, vz: 0, len: rand(1.0, 1.2), ph: rand(0, 6), t: rand(0, 6), side };
  }

  SL.step = function (dt, now, env) {
    T = now;
    if (!born) { born = now; nextTurtle = now + (ctx.params.has("turtle") ? 0.5 : rand(25, 60)); nextManta = now + (ctx.params.has("manta") ? 0.5 : rand(140, 300)); }
    fade = Math.min(1, (now - born) / 2.5);
    const quiet = Math.max(env.night > 0.62 ? 1 : 0, env.storm > 0.35 ? 1 : 0);   // night and storms send the small fish into the coral
    // coral heads notice trouble: a ripple from the cursor, or something big swimming close
    for (const h of heads) {
      let scare = 0;
      const f = ctx.fear(h.x, h.z, now); if (Math.hypot(f[0], f[1]) > 0.12) scare = 1;
      for (const t of env.threats) if (Math.hypot(t.x - h.x, (t.z - h.z) * 1.4) < (t.reach || 1.3)) scare = 1;
      if (now > h.scareAt) { scare = 1; h.scareAt = now + rand(50, 120); }        // and now and then they all drop for no reason anyone can see
      h.scare = scare;
    }
    for (const f of locals) {
      const K = KINDS[f.kind];
      if (f.roam) {
        // the parrotfish: from head to head, stopping at each to graze
        const h = f.h, tx = h.x + (f.ox || 0), tz = h.z - h.r * 0.5, dx = tx - f.x, dz = tz - f.z, d = Math.hypot(dx, dz);
        let sp = K.speed * (quiet ? 0.5 : 1);
        if (d < 0.25) {
          if (!f.until) f.until = now + rand(6, 14);
          sp = 0.015; f.pitch += (0.35 * (0.6 + 0.4 * Math.sin(now * 5)) - f.pitch) * Math.min(1, dt * 3);
          if (now > f.until) { f.until = 0; let n; do { n = heads[(Math.random() * Math.min(heads.length, 9)) | 0]; } while (n === h); f.h = n; f.ox = rand(-0.2, 0.2); }
        } else f.pitch += (0 - f.pitch) * Math.min(1, dt * 2);
        const ty = d < 0.5 ? h.top + 0.1 : FLOOR + 0.36;
        f.vx += (dx / (d || 1) * sp - f.vx) * Math.min(1, dt * 1.5); f.vz += (dz / (d || 1) * sp - f.vz) * Math.min(1, dt * 1.5);
        f.x += f.vx * dt; f.z += f.vz * dt; f.y += (ty - f.y) * Math.min(1, dt * 0.6);
        const v = Math.hypot(f.vx, f.vz); if (v > 0.02) { f.hx += (f.vx / v - f.hx) * Math.min(1, dt * 3); f.hz += (f.vz / v - f.hz) * Math.min(1, dt * 3); }
        f.ph += dt * (2.5 + v * 30);
        continue;
      }
      const h = f.h;
      if (h.scare && now > f.fearUntil) { f.fearAt = now + rand(0, 0.3); f.fearUntil = f.fearAt + rand(3, 7); }
      const hiding = quiet || (now > f.fearAt && now < f.fearUntil);
      let sp = K.speed;
      if (hiding) { f.tx = f.hide[0]; f.ty = f.hide[1]; f.tz = f.hide[2]; sp = quiet ? 0.12 : 0.55; f.next = 0; }
      else if (now > f.next) {
        const an = Math.random() * 6.28, d = Math.sqrt(Math.random()) * h.r * K.range;
        f.tx = f.home[0] + Math.cos(an) * d; f.tz = f.home[2] + Math.sin(an) * d * 0.7; f.ty = f.home[1] + rand(K.h[0], K.h[1]);
        f.next = now + rand(1.5, 5);
      }
      const dx = f.tx - f.x, dy = f.ty - f.y, dz = f.tz - f.z, d = Math.hypot(dx, dy, dz) || 1e-3, want = Math.min(sp, d * 1.5), k = Math.min(1, dt * (hiding ? 8 : 2.5));
      f.vx += (dx / d * want - f.vx) * k; f.vy += (dy / d * want - f.vy) * k; f.vz += (dz / d * want - f.vz) * k;
      f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt;
      const v = Math.hypot(f.vx, f.vz);
      // moving: nose first. hanging in the water: nose into the current, like the rest of the cloud
      const gx = v > 0.045 ? f.vx / v : h.cur, gz = v > 0.045 ? f.vz / v : 0, t = Math.min(1, dt * (v > 0.045 ? 6 : 1.5));
      f.hx += (gx - f.hx) * t; f.hz += (gz - f.hz) * t;
      f.ph += dt * (5 + v * 60);
      f.vis += ((hiding && d < 0.07 ? 0 : 1) - f.vis) * Math.min(1, dt * 5);
    }

    const calm = env.storm < 0.25;
    if (!turtle && now > nextTurtle && calm) { startTurtle(now, ctx.params.has("turtle")); nextTurtle = 1e9; }
    if (turtle) {
      const t = turtle, h = t.h; t.t += dt;
      let tx, tz, ty = -0.38, sp = 0.3, pitch = 0, flap = 0.2;
      if (t.state === "in") { tx = h.x + t.side * (h.r + 0.25); tz = h.z - 0.15; if (Math.hypot(tx - t.x, tz - t.z) < 0.5) ty = h.top + 0.16; if (Math.hypot(tx - t.x, tz - t.z) < 0.12) { t.state = "graze"; t.t = 0; t.len0 = rand(8, 14); } }
      if (t.state === "graze") { tx = t.x; tz = t.z; ty = h.top + 0.12; sp = 0; pitch = 0.3 + 0.06 * Math.sin(now * 2.2); flap = 0.05; if (t.t > t.len0 || !calm) { t.state = "up"; t.t = 0; } }
      if (t.state === "up") { tx = t.x - t.side * 1.6; tz = t.z - 0.3; ty = -0.06; sp = 0.2; pitch = -0.4; if (t.y > -0.085) { t.state = "breath"; t.t = 0; ctx.ring(t.x + t.hx * t.len * 0.45, t.z + t.hz * t.len * 0.45, 0.5); } }
      if (t.state === "breath") { tx = t.x - t.side; tz = t.z; ty = -0.06; sp = 0.08; pitch = -0.25; flap = 0.06; if (t.t > 2.4) { t.state = "out"; ctx.ring(t.x + t.hx * t.len * 0.45, t.z + t.hz * t.len * 0.45, 0.3); } }
      if (t.state === "out") { tx = -t.side * (halfWidth(t.z) + 3); tz = t.z + 0.4; ty = -0.4; sp = 0.32; pitch = t.y > -0.3 ? 0.25 : 0; }
      const dx = tx - t.x, dz = tz - t.z, d = Math.hypot(dx, dz) || 1e-3;
      t.speed += (sp - t.speed) * Math.min(1, dt * 0.8);
      if (d > 0.05) { const k = Math.min(1, dt * 0.9); t.hx += (dx / d - t.hx) * k; t.hz += (dz / d - t.hz) * k; const l = Math.hypot(t.hx, t.hz) || 1; t.hx /= l; t.hz /= l; }
      t.vx = t.hx * t.speed; t.vz = t.hz * t.speed; t.x += t.vx * dt; t.z += t.vz * dt;
      t.y += clamp(ty - t.y, -0.11 * dt, 0.11 * dt);
      t.pitch += (pitch - t.pitch) * Math.min(1, dt * 1.2); t.flap += (flap - t.flap) * Math.min(1, dt * 1.5);
      t.ph += dt * (1.1 + t.speed * 4.2);
      if (t.state === "out" && Math.abs(t.x) > halfWidth(t.z) + 1.5) { turtle = null; nextTurtle = now + rand(200, 420); }
    }
    if (!manta && now > nextManta && calm && !env.busy) { startManta(now, ctx.params.has("manta")); nextManta = 1e9; }
    if (manta) {
      const m = manta; m.t += dt;
      // it keeps to the deep channel, swinging a little from side to side of it as it goes
      const want = zc(m.x) + 0.35 * Math.sin(m.t * 0.21); m.vx = -m.side * 0.4; m.vz = clamp((want - m.z) * 0.6, -0.2, 0.2);
      m.x += m.vx * dt; m.z += m.vz * dt;
      const l = Math.hypot(m.vx, m.vz); m.hx = m.vx / l; m.hz = m.vz / l;
      m.ph += dt * 1.25; m.y = -0.44 + 0.05 * Math.sin(m.t * 0.3);
      if (Math.abs(m.x) > halfWidth(m.z) + 3.2) { manta = null; nextManta = now + rand(480, 900); }
    }
    // moon jellies: only at night, a loose drift of them just under the surface
    const wantJ = env.night > 0.55 && calm ? (small ? 4 : 6) : 0;
    while (jellies.length < wantJ) { const z = rand(2.3, 5), a = rand(0, 6.28);
      jellies.push({ x: rand(-1, 1) * halfWidth(z) * 0.85, z, y: rand(-0.42, -0.2), len: rand(0.28, 0.44), ph: rand(0, 6.28), rate: rand(1.5, 2.1), hx: Math.cos(a), hz: Math.sin(a), vis: 0, dx: rand(-0.02, 0.02) }); }
    for (let i = jellies.length - 1; i >= 0; i--) {
      const j = jellies[i]; j.ph += dt * j.rate;
      const push = Math.pow(0.5 + 0.5 * Math.sin(j.ph - 0.6), 3);                   // each squeeze lifts it a little; then it sinks back
      j.y = clamp(j.y + (push * 0.03 - 0.0095) * dt, -0.5, -0.16); j.x += j.dx * dt;
      j.vis += ((wantJ ? 1 : 0) - j.vis) * Math.min(1, dt * 0.4);
      if (!wantJ && j.vis < 0.02) jellies.splice(i, 1);
    }
    SL.night = env.night;
  };

  // ---------- drawing ----------
  function bind(m) {
    gl.bindBuffer(gl.ARRAY_BUFFER, m.f);
    gl.vertexAttribPointer(U.aP, 3, gl.FLOAT, false, 32, 0); gl.vertexAttribPointer(U.aN, 3, gl.FLOAT, false, 32, 12); gl.vertexAttribPointer(U.aW, 2, gl.FLOAT, false, 32, 24);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.c); gl.vertexAttribPointer(U.aC, 4, gl.UNSIGNED_BYTE, true, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.i);
  }
  function begin(light) {
    gl.useProgram(prog);
    [U.aP, U.aN, U.aC, U.aW].forEach((a) => gl.enableVertexAttribArray(a));
    gl.uniform1f(U.T, T); gl.uniform3fv(U.LIGHT, light); gl.uniform4f(U.WCOL, 0.13, 0.33, 0.37, 1.25);
    gl.uniform4f(U.K, 0, 0, 0, 0); gl.uniform4f(U.SHAD, 0, 0, 0, 0); gl.uniform1f(U.GLOW, 0); gl.uniform1f(U.FADE, fade);
  }
  function end() { [U.aP, U.aN, U.aC, U.aW].forEach((a) => gl.disableVertexAttribArray(a)); gl.depthMask(true); gl.disable(gl.DEPTH_TEST); }
  function body(a, name, bend, anim, shadow, look) {
    const m = meshes[name], len = a.len * (a.vis === undefined ? 1 : a.vis);
    if (len < 0.01) return;
    bind(m);
    gl.uniform4f(U.POS, a.x, a.z, a.hx, a.hz); gl.uniform4f(U.BODY, len, a.ph, bend, a.y); gl.uniform4f(U.ANIM, anim[0], anim[1], anim[2], anim[3]);
    if (shadow) { gl.uniform4f(U.SHAD, look[0] * 0.35, look[1] * 0.35, 1, 0); gl.uniform4f(U.K, 0.02, 0.07, 0.09, look[2] * shadow); }
    else { gl.uniform4f(U.SHAD, 0, 0, 0, 0); gl.uniform4f(U.K, 0, 0, 0, 0); }
    gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0);
  }
  // the coral: first, so everything that swims is in front of it or behind it as it should be
  SL.drawReef = function (light) {
    if (!SL.ready) return;
    begin(light); gl.uniform1f(U.MODE, 0);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    for (const h of far) { bind(h.buf); gl.drawElements(gl.TRIANGLES, h.buf.n, gl.UNSIGNED_SHORT, 0); }
    end();
  };
  SL.drawLife = function (light, look) {
    if (!SL.ready) return;
    begin(light); gl.uniform1f(U.MODE, 1);
    const all = [];
    for (const f of locals) all.push([f, f.kind, KINDS[f.kind].bend, [0, 0, 0, f.pitch || 0], f.roam ? 0.7 : 0]);
    if (turtle) all.push([turtle, "turtle", 0, [turtle.flap, turtle.ph, 0, turtle.pitch], 1]);
    if (manta) all.push([manta, "manta", 0, [0.17, manta.ph, 0, 0], 1]);
    if (look[2] > 0.01) for (const [a, name, bend, anim, sh] of all) if (sh) body(a, name, bend, anim, sh, look);
    gl.enable(gl.DEPTH_TEST);
    for (const [a, name, bend, anim] of all) body(a, name, bend, anim, 0, look);
    // jellies last: you can see through them
    if (jellies.length) {
      gl.depthMask(false); gl.uniform1f(U.GLOW, 1.1);
      for (const j of jellies.slice().sort((p, q) => q.z - p.z)) body({ x: j.x, z: j.z, y: j.y, hx: j.hx, hz: j.hz, len: j.len, vis: j.vis, ph: 0 }, "jelly", 0, [0, j.ph, 0.34, 0], 0, look);
    }
    end();
  };
  // the soft light each jelly gives off, for the page's phosphorescence layer: [x, z, size, brightness]
  SL.lights = function () { return jellies.map((j) => [j.x, j.z, j.len, j.vis * (0.55 + 0.25 * Math.sin(j.ph))]); };
  SL.show = function (what, now) { if (what === "turtle" && !turtle) startTurtle(now, true); if (what === "manta" && !manta) startManta(now, true); };
  SL.debug = () => ({ heads, locals, jellies, turtle, manta });
})();
