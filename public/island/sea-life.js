// The reef and what lives on it. Everything here is made in code: no pictures, no models to download.
//
//   coral    a handful of coral heads on the dark patches the painting already has on its sea floor: boulder coral,
//            staghorn thickets, table coral, sea fans, sponges and a little seagrass, all moving with the surge
//   locals   small reef fish that hover over their own coral and dive into it when something big comes by,
//            when your cursor ripples the water near them, at night and in a storm; a parrotfish or two going
//            from head to head
//   visitors a green turtle that grazes and comes up for a breath; a manta ray; moon jellies drifting at night
//
// The sea is not the same all round the island (SEALIFE.map, further down): a shallow reef flat in front, a dense coral
// garden on its left edge, a drop-off into deep blue water round the left and the back, a bare sandbar on the right and
// a seagrass meadow behind that. Each has its own life, and each animal keeps to the water it would keep to.
//
// It draws into the island page's own under-water layer, with the same camera as the water (one unit above the
// surface; x across, y up, z away from us), so the page's refraction, caustics, night and storm light fall on it
// like on everything else down there. The page calls init once, then step and draw each frame.
(function () {
  "use strict";
  const SL = (window.SEALIFE = { ready: false });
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
  const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  // ---------- the lie of the sea floor ----------
  // One map for everybody: the coral and the animals here, the water's colour (sea-code.js) and the camera that goes
  // under (explore.js). floor(x, z) is the height of the sand (negative: below the surface); growth(x, z) says how
  // much coral grows there, 0 bare sand to 1 dense reef. The same two formulas again in GLSL, and they must stay the
  // same. Seen from where the page opens: the island is at x -0.6, z 9.8.
  //   round the stones  deep water: the two stones stand on sand 5 down, apart all the way, and the reef grows on them
  //   front left      a coral garden on a low knoll, 3.7 deep
  //   left and back   the drop-off, down to 7.5: open blue water
  //   front right     a low rise of bare sand, nothing growing on it
  //   behind          a seagrass meadow on a bank that rises out of the drop-off
  // The visitor walks a circle of about 10.5 round the tree (x -3.9, z 9.7; explore.js) looking in, so whatever is meant
  // to be seen lies inside that: nothing of note beyond the tall stone on the right, where the circle all but touches it.
  // The sea since 28 Dec (with ?deep the sea is as above): the stones stand on a shoal, a table of
  // reef whose top lies just under the surface, crowded with coral, its sand plain to see through the water. All round,
  // its edge falls away as a wall into blue water with no bottom to be seen, and out of that the thresher sharks come up.
  // ?shoal, from when it was an experiment, still says the shoal.
  const ASKED = new URLSearchParams((window.location || {}).search || ""), SHOAL = ASKED.has("shoal") || !ASKED.has("deep");
  const ISLE = { x: -0.6, z: 9.8 }, BAR = { x: 2.6, z: 3.6 }, GARDEN = { x: -4.3, z: 4.5 }, BLUE = SHOAL ? { x: -12.6, z: 15.8 } : { x: -8.7, z: 14.6 }, MEADOW = { x: 1.2, z: 15.4 }, OUT = { x: -13.5, z: 9.5 };
  // how far out over the drop-off: it runs behind the island and down its left side, swinging away from the front
  const edge = (x, z) => { const a = z - ISLE.z, b = -0.89 * (x - ISLE.x) + 0.45 * a - 2; return 0.5 * (a + b + Math.sqrt((a - b) * (a - b) + 1)); };
  const hump = (c, rx, rz) => (x, z) => { const ex = (x - c.x) / rx, ez = (z - c.z) / rz; return Math.exp(-ex * ex - ez * ez); };
  const bar = hump(BAR, 2.2, 2.0), knoll = hump(GARDEN, 2.6, 1.8), lawn = hump(MEADOW, 3.2, 2.6);
  // the stones' feet, roughly: 1 at their edge on the sand, less inside. For what grows in their shelter
  const FEET = [[-4.3, 10, 4.5, 3.3], [3.6, 10, 4.2, 3.1]];
  const feet = (x, z) => Math.min(...FEET.map(([cx, cz, rx, rz]) => Math.hypot((x - cx) / rx, (z - cz) / rz)));
  // the shoal: an oval round the island, its edge wandering in and out a little. rimOut: how far outside that edge a
  // place is (negative on the shoal); rimAt: the place at bearing an round it, d outside the edge
  const RIM = { x: -0.2, z: 10.2, rx: 9.8, rz: 7.8 };
  const rimWob = (an) => 0.5 * Math.sin(an * 3 + 1) + 0.3 * Math.sin(an * 7 + 2) + 0.22 * Math.sin(an * 13 + 4) + 0.14 * Math.sin(an * 23 + 0.5);      // bays and points, big and small
  const rimWide = (an) => 1.6 + 0.8 * Math.sin(an * 9 + 0.7) * Math.sin(an * 4 + 2);      // how far out the wall's upper part reaches: sheer here, a buttress there
  // The wall is not the same all the way round (it was, and from out in the blue the shoal then stood there as a drum
  // with two straight sides). rimSpur: 0 where it falls sheer from the lip, 1 where a spur of old reef runs out from it:
  // there the first drop ends on a shelf some 6 down, and each drop below it stands further out as well. The threshers'
  // stretch of the edge (bearing 3.75) is kept sheer: they come up close along it from far below.
  const rimSpur = (an) => ss(-0.1, 0.8, Math.sin(an * 2 + 0.6) * Math.sin(an * 5 + 2.4) + 0.25 * Math.sin(an * 11)) * (1 - ss(0.7, 0.83, Math.cos(an - 3.75)));
  // Nor does a ledge run true: from a metre out (past the first drop, so the lip and that drop keep their own line) the
  // rock is measured from an edge that wanders by half a metre and more.
  const rimRough = (x, z) => 0.42 * Math.sin(x * 1.7 + z * 0.9) * Math.sin(z * 2.3 - x * 0.6) + 0.2 * Math.sin(x * 4.1 + 1) * Math.sin(z * 3.7);
  // Below the first 13 or so the rock goes on down in four more drops, to 60 in all. Each stands further out on some
  // bearings than on others, and no two alike: gullies and ledges. All of it is done within 7.5 of the edge.
  const rimDeep = (an, d, sp) => { const a = 0.5 * Math.sin(an * 5 + 0.3) * Math.sin(an * 2 + 1) + 2.6 * sp, b = 0.7 * Math.sin(an * 3 + 2.1) + 0.3 * Math.sin(an * 8 + 0.5) + 2.2 * sp, c = 0.8 * Math.sin(an * 2 + 4) + 0.4 * Math.sin(an * 7 + 1.7) + 0.8 * sp, e = 0.6 * Math.sin(an * 4 + 0.9) + 0.25 * Math.sin(an * 11 + 3);
    return 9 * ss(1.6 + a, 2.8 + a, d) + 11 * ss(2.9 + b, 4.3 + b, d) + 12 * ss(4 + c, 5.5 + c, d) + 13.2 * ss(5.1 + e, 6.6 + e, d); };
  const rimAn = (x, z) => Math.atan2((z - RIM.z) / RIM.rz, (x - RIM.x) / RIM.rx + 1e-4);
  const rimOut = (x, z) => { const ex = (x - RIM.x) / RIM.rx, ez = (z - RIM.z) / RIM.rz; return (Math.hypot(ex, ez) - 1) * 8.5 + rimWob(Math.atan2(ez, ex + 1e-4)); };
  const rimAt = (an, d) => { const n = 1 + (d - rimWob(an)) / 8.5; return [RIM.x + Math.cos(an) * RIM.rx * n, RIM.z + Math.sin(an) * RIM.rz * n]; };
  const MAP = (SL.map = {
    shoal: SHOAL,
    isle: ISLE, bar: BAR, garden: GARDEN, blue: BLUE, meadow: MEADOW, out: OUT,
    floor: (x, z) => -(5 + 2.5 * ss(2.2, 6.5, edge(x, z)) - 0.6 * bar(x, z) - 1.3 * knoll(x, z) - 2 * lawn(x, z)),
    growth(x, z) {
      const m = edge(x, z), wall = 0.8 * ss(2.0, 3.0, m) * (1 - ss(3.8, 5.2, m)), foot = 0.7 * (1 - ss(1.0, 1.3, feet(x, z)));
      return clamp(Math.max(knoll(x, z), wall, foot) * (1 - bar(x, z)), 0, 1);
    },
    GLSL: `float seaEdge(vec2 P){ float a = P.y - 9.8, b = -.89 * (P.x + .6) + .45 * a - 2.; return .5 * (a + b + sqrt((a - b) * (a - b) + 1.)); }
float seaHump(vec2 P, vec2 c, vec2 r){ vec2 e = (P - c) / r; return exp(-dot(e, e)); }
float seaBar(vec2 P){ return seaHump(P, vec2(2.6, 3.6), vec2(2.2, 2.)); }
float seaFeet(vec2 P){ return min(length((P - vec2(-4.3, 10.)) / vec2(4.5, 3.3)), length((P - vec2(3.6, 10.)) / vec2(4.2, 3.1))); }
float floorAt(vec2 P){ return -(5. + 2.5 * smoothstep(2.2, 6.5, seaEdge(P)) - .6 * seaBar(P) - 1.3 * seaHump(P, vec2(-4.3, 4.5), vec2(2.6, 1.8)) - 2. * seaHump(P, vec2(1.2, 15.4), vec2(3.2, 2.6))); }
float growthAt(vec2 P){ float m = seaEdge(P);
  float wall = .8 * smoothstep(2., 3., m) * (1. - smoothstep(3.8, 5.2, m)), foot = .7 * (1. - smoothstep(1., 1.3, seaFeet(P)));
  return clamp(max(seaHump(P, vec2(-4.3, 4.5), vec2(2.6, 1.8)), max(wall, foot)) * (1. - seaBar(P)), 0., 1.); }
`,
  });

  if (SHOAL) Object.assign(MAP, {
    // 1.3 down at the stones, 1.8 at the edge; then the wall, all but sheer for the first 13, and on down to 60:
    // further than anyone can see or swim
    // (the wall in two drops with a ledge between, about 6 down)
    // The lip stands up in knolls here and there; the ledge is there on some stretches and not on others.
    floor: (x, z) => { const d = rimOut(x, z), an = rimAn(x, z), w = rimWide(an), sp = rimSpur(an), dn = d + rimRough(x, z) * ss(1, 2, d), from = (0.4 + 0.35 * ss(-0.2, 0.4, Math.sin(an * 6 + 1.3))) * w + 3 * sp, lip = 0.45 * (0.5 + 0.5 * Math.sin(an * 17 + 1) * Math.sin(an * 5 + 2)) * ss(-1.6, -0.3, d) * (1 - ss(0, 0.5, d));
      return -(1.3 + 0.5 * ss(-4, 0, d) - lip + 4.5 * ss(0, 0.4 * w, d) + 8.5 * ss(from, from + 0.6 * w * (1 + 0.8 * sp), dn) + rimDeep(an, dn, sp) - 0.3 * bar(x, z)); },
    growth(x, z) {
      const d = rimOut(x, z), foot = 0.7 * (1 - ss(1.0, 1.3, feet(x, z)));
      return clamp(Math.max(0.3, 0.9 * ss(-2.5, -0.5, d), foot) * (1 - bar(x, z)) * (1 - ss(0, 1.2, d)), 0, 1);
    },
    rim: { out: rimOut, at: rimAt },
    GLSL: `float seaHump(vec2 P, vec2 c, vec2 r){ vec2 e = (P - c) / r; return exp(-dot(e, e)); }
float seaBar(vec2 P){ return seaHump(P, vec2(2.6, 3.6), vec2(2.2, 2.)); }
float seaFeet(vec2 P){ return min(length((P - vec2(-4.3, 10.)) / vec2(4.5, 3.3)), length((P - vec2(3.6, 10.)) / vec2(4.2, 3.1))); }
float seaRimAn(vec2 P){ vec2 e = (P - vec2(-.2, 10.2)) / vec2(9.8, 7.8); return atan(e.y, e.x + .0001); }
float seaRim(vec2 P){ vec2 e = (P - vec2(-.2, 10.2)) / vec2(9.8, 7.8); float an = atan(e.y, e.x + .0001); return (length(e) - 1.) * 8.5 + .5 * sin(an * 3. + 1.) + .3 * sin(an * 7. + 2.) + .22 * sin(an * 13. + 4.) + .14 * sin(an * 23. + .5); }
float seaRimSpur(float an){ return smoothstep(-.1, .8, sin(an * 2. + .6) * sin(an * 5. + 2.4) + .25 * sin(an * 11.)) * (1. - smoothstep(.7, .83, cos(an - 3.75))); }
float seaRimDeep(float an, float d, float sp){ float a = .5 * sin(an * 5. + .3) * sin(an * 2. + 1.) + 2.6 * sp, b = .7 * sin(an * 3. + 2.1) + .3 * sin(an * 8. + .5) + 2.2 * sp, c = .8 * sin(an * 2. + 4.) + .4 * sin(an * 7. + 1.7) + .8 * sp, e = .6 * sin(an * 4. + .9) + .25 * sin(an * 11. + 3.);
  return 9. * smoothstep(1.6 + a, 2.8 + a, d) + 11. * smoothstep(2.9 + b, 4.3 + b, d) + 12. * smoothstep(4. + c, 5.5 + c, d) + 13.2 * smoothstep(5.1 + e, 6.6 + e, d); }
float floorAt(vec2 P){ float d = seaRim(P), an = seaRimAn(P), w = 1.6 + .8 * sin(an * 9. + .7) * sin(an * 4. + 2.), sp = seaRimSpur(an), dn = d + (.42 * sin(P.x * 1.7 + P.y * .9) * sin(P.y * 2.3 - P.x * .6) + .2 * sin(P.x * 4.1 + 1.) * sin(P.y * 3.7)) * smoothstep(1., 2., d), from = (.4 + .35 * smoothstep(-.2, .4, sin(an * 6. + 1.3))) * w + 3. * sp;
  float lip = .45 * (.5 + .5 * sin(an * 17. + 1.) * sin(an * 5. + 2.)) * smoothstep(-1.6, -.3, d) * (1. - smoothstep(0., .5, d));
  return -(1.3 + .5 * smoothstep(-4., 0., d) - lip + 4.5 * smoothstep(0., .4 * w, d) + 8.5 * smoothstep(from, from + .6 * w * (1. + .8 * sp), dn) + seaRimDeep(an, dn, sp) - .3 * seaBar(P)); }
float growthAt(vec2 P){ float d = seaRim(P);
  return clamp(max(max(.3, .9 * smoothstep(-2.5, -.5, d)), .7 * (1. - smoothstep(1., 1.3, seaFeet(P)))) * (1. - seaBar(P)) * (1. - smoothstep(0., 1.2, d)), 0., 1.); }
`,
  });

  // ---------- the stones under water ----------
  // The island's model ends a little under the tide. From there each stone goes on down to the sand as a wall of its own:
  // the same outline, a little wider and more broken the deeper it is, spreading where it meets the sand. The two never
  // join: the way between them stays open from the surface to the bottom, wide enough for a big animal.
  // MAP.wall(dist) makes that shape once (dist: world.js's distance to the stones; without it, two plain ovals) and
  // answers for it: sea-code.js draws it, the coral here grows on it and nothing swims through it.
  //   stones[s].at(i, j)  a point of the wall, i round it (of N), j down it (of M)
  //   radius(s, an, y)    how far the wall is from the stone's middle, looking along an, at depth y
  //   clear(p, room)      moves p (x, y, z) out of the stones sideways, keeping `room` from them; true if it had to
  const GAP = { x: -0.36, half: 0.6 }, WN = 120, WM = 40;
  const STONES = [{ cx: -4.1, cz: 10, rx: 3.0, rz: 2.0, side: -1 }, { cx: 3.4, cz: 10, rx: 3.0, rz: 1.8, side: 1 }];
  const wallY = (k) => -0.34 - 7.7 * Math.pow(k, 1.6), wallK = (y) => Math.pow(clamp((-0.34 - y) / 7.7, 0, 1), 1 / 1.6);
  const h2 = (x, y) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
  const n2 = (x, y) => { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    return mix(mix(h2(ix, iy), h2(ix + 1, iy), u), mix(h2(ix, iy + 1), h2(ix + 1, iy + 1), u), v); };
  let wall = null;
  MAP.gap = GAP;
  MAP.wall = function (dist) {
    dist = dist || (window.TREE && window.TREE.stones && window.TREE.stones.dist);
    if (wall && (wall.real || !dist)) return wall;          // made from the ovals before the stones had come: make it again
    const stones = STONES.map((S) => {
      const ring = [], V = new Float32Array(WN * WM * 3), rad = new Float32Array(WN * WM);
      for (let i = 0; i < WN; i++) {
        const a = i / WN * 6.28319, c = Math.cos(a), s = Math.sin(a);
        let d = 0.2;
        if (dist) while (d < 6 && dist(S.cx + c * d, -0.42, -S.cz - s * d) < 0) d += 0.03;       // world.js looks the other way along z
        else d = 1 / Math.hypot(c / S.rx, s / S.rz);
        ring.push(d);
      }
      for (let j = 0; j < WM; j++) for (let i = 0; i < WN; i++) {
        const a = i / WN * 6.28319, X = Math.cos(a) * ring[i], Z = Math.sin(a) * ring[i], ground = MAP.floor(S.cx + X, S.cz + Z);
        const y = SHOAL ? Math.max(wallY(j / (WM - 1)), ground - 0.15) : wallY(j / (WM - 1)),      // on the shoal the wall ends at the sand
        d = -0.34 - y, on = Math.min(1, d / 0.5), rise = y - ground, spread = 1 - ss(0, 1.7, rise);
        const lump = (n2(X * 0.9 + y * 0.7 + 40, Z * 0.9 - y * 0.8 + 40) - 0.5) * 0.9 + (n2(X * 2.3 - y * 2.1 + 70, Z * 2.3 + y * 1.7 + 70) - 0.5) * 0.36;
        const e = 1 + (on * lump + d * 0.09 - 0.03 + 0.75 * spread * spread) / ring[i];
        let x = S.cx + X * e;
        const z = S.cz + Z * e, t = (GAP.x + S.side * GAP.half - x) * -S.side, soft = 0.3;      // t: how far clear of the way between them
        if (t < soft) x = GAP.x + S.side * (GAP.half + soft * Math.exp((t - soft) / soft));
        const n = 3 * (i + WN * j); V[n] = x; V[n + 1] = y; V[n + 2] = z; rad[i + WN * j] = Math.hypot(x - S.cx, z - S.cz);
      }
      return { ...S, V, rad, at: (i, j) => { const n = 3 * ((i % WN + WN) % WN + WN * clamp(j, 0, WM - 1)); return [V[n], V[n + 1], V[n + 2]]; } };
    });
    const radius = (s, an, y) => {
      const R = stones[s].rad, u = ((an / 6.28319) % 1 + 1) % 1 * WN, v = wallK(y) * (WM - 1), i = Math.floor(u), j = Math.min(WM - 2, Math.floor(v)), fu = u - i, fv = v - j;
      const at = (i, j) => R[i % WN + WN * j];
      return mix(mix(at(i, j), at(i + 1, j), fu), mix(at(i, j + 1), at(i + 1, j + 1), fu), fv);
    };
    const clear = (p, room) => {
      let moved = false;
      for (let s = 0; s < stones.length; s++) {
        const dx = p.x - stones[s].cx, dz = p.z - stones[s].cz, d = Math.hypot(dx, dz) || 1e-6, R = radius(s, Math.atan2(dz, dx), p.y) + (room || 0);
        if (d < R) { p.x = stones[s].cx + dx / d * R; p.z = stones[s].cz + dz / d * R; moved = true; }
      }
      return moved;
    };
    return (wall = { N: WN, M: WM, stones, radius, clear, real: !!dist });
  };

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
      i: mk(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(this.i)), n: this.i.length, verts: this.n };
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

  // a sea whip: one long thin rod, bowing with the surge; they stand in rows down the drop-off
  function whip(g, R, c, h, col) {
    const lx = (R() - 0.5) * 0.3, lz = (R() - 0.5) * 0.3, pts = [], rr = [];
    for (let k = 0; k <= 5; k++) { const u = k / 5; pts.push([c[0] + lx * h * u * u, c[1] + h * u, c[2] + lz * h * u * u]); rr.push(h * 0.018 * (1 - 0.6 * u)); }
    g.tube(pts, rr, 4, (u) => mix3([col[0] * 0.5, col[1] * 0.5, col[2] * 0.5], col, u), { w: (i) => [Math.pow(i / 5, 1.6) * 1.4, i * 0.5] });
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
  // kind: "reef" all of it; "lite" a small one of the garden, quick to build; "deep" one on the drop-off, where it
  // is fans, whips and sponges that reach out into the current
  function buildHead(h, seed) {
    const lite = h.kind === "lite", deep = h.kind === "deep";
    // it stands on the sand under it; on a slope, dug in on the uphill side
    // one that grows on a stone's wall (h.ledge: which way is out) is a shelf of reef rock standing out of it at h.fy
    // (on the shoal, one at the lip is not dug in deeper than 0.3: the wall beside it is no slope to stand on)
    const FLOOR = h.fy = h.ledge ? h.fy : Math.max(SHOAL ? MAP.floor(h.x, h.z) - 0.3 : -99, Math.min(MAP.floor(h.x, h.z), MAP.floor(h.x - h.r, h.z), MAP.floor(h.x + h.r, h.z), MAP.floor(h.x, h.z - h.r), MAP.floor(h.x, h.z + h.r)));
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
    if (!h.ledge) g.grid(3, 20, (u, v) => { const th = v * 6.2832, rr = r * 1.5 * u; return { p: [c[0] + Math.cos(th) * rr, FLOOR + 0.004, c[2] + Math.sin(th) * rr * 0.8], col: [0.04, 0.12, 0.14], a: [0.6, 0.5, 0.26, 0][Math.round(u * 3)] }; }, { n: [0, 1, 0] });
    const a0 = R() * 6.28;
    // table coral: tiers of plates, highest at the back, the lower ones reaching out over the sand
    const nt = deep ? 2 : lite ? (h.rich > 0.5 ? 1 : 0) : h.rich > 0.8 ? 4 : h.rich > 0.5 ? 3 : h.rich > 0.3 ? 1 : 0;
    for (let k = 0; k < nt; k++) {
      const p = on(0.25 + 0.2 * k + R() * 0.1, a0 + 3.2 + k * 1.9 + R() * 0.6, 0.03), tr = r * (0.42 - 0.07 * k + R() * 0.08);
      table(g, R, p, tr, r * (0.2 + R() * 0.1), pick(TABLE));
    }
    // boulder coral, big and small
    const nb = deep ? 1 : lite ? 1 + Math.round(h.rich * 2) : 2 + Math.round(h.rich * 3);
    for (let k = 0; k < nb; k++) {
      const p = on(k ? 0.35 + R() * 0.5 : 0.25, a0 + 0.4 + k * 2.4 + R(), 0.02), br = r * (k ? 0.1 + R() * 0.12 : 0.26 + R() * 0.08);
      boulder(g, R, p, br, br * 0.85, pick(DOME));
    }
    // staghorn thickets
    const ns = deep ? 0 : lite ? 1 : small ? 2 : 2 + Math.round(h.rich * 3);   // the costly part, so fewer on a phone
    for (let k = 0; k < ns; k++) {
      const p = on(0.3 + R() * 0.45, a0 + 1.7 + k * 2.05 + R() * 0.5, 0.03), sh = r * (0.34 + R() * 0.22), [col, tip] = pick(STAG);
      staghorn(g, R, p, sh, col, tip);
      if (k === 0) h.stag = [p[0], p[1] + sh, p[2]];
    }
    for (let k = 0; k < (lite || deep ? 1 : 1 + Math.round(h.rich * 3)); k++) fingers(g, R, on(0.3 + R() * 0.55, R() * 6.28, 0.02), r * (0.14 + R() * 0.08), pick(R() < 0.5 ? DOME : SPONGE));
    // sea fans standing off the flanks, where the surge runs past
    if (h.rich > 0.3) for (let k = 0; k < (deep ? (small ? 3 : 4) : lite ? 1 : h.rich > 0.8 ? 3 : 2); k++) fan(g, R, on(0.55 + R() * 0.3, a0 + 4.3 + k * (deep ? 1.6 : 2.3), 0.02), r * (deep ? 0.8 + R() * 0.5 : 0.55 + R() * 0.3), pick(FAN), (R() - 0.5) * 0.8);
    if (deep) for (let k = 0; k < (small ? 4 : 7); k++) whip(g, R, on(0.3 + R() * 0.7, R() * 6.28, 0.02), r * (0.9 + R() * 0.9), pick(R() < 0.5 ? FAN : STAG[1]));
    if (h.rich > 0.5 && !lite) for (let k = 0; k < (deep ? 3 : 2); k++) { const p = on(0.6 + R() * 0.25, a0 + 5.6 + k * 2.9, 0.02), col = pick(SPONGE); sponge(g, R, p, r * 0.085, r * 0.3, col); sponge(g, R, [p[0] + r * 0.12, p[1] - 0.01, p[2] + 0.02], r * 0.065, r * 0.2, col); }
    for (let k = 0; k < (deep || h.ledge ? 0 : lite ? 1 : 2); k++) { const an = a0 + k * 3 + R(); grass(g, R, [c[0] + Math.cos(an) * r * 1.15, FLOOR, c[2] + Math.sin(an) * r * 0.9], r * (0.2 + R() * 0.1), small ? 5 : 9); }
    const body = g.n;
    g.grid(lite ? 8 : 11, lite ? 28 : 40, (u, v) => {
      const th = v * 6.2832, d = u * 1.12 * r, dx = Math.cos(th) * d, dz = Math.sin(th) * d * 0.8, [y, lump] = hill(dx, dz);
      const k = Math.sin(dx * 11 / r + a2) + Math.sin(dz * 14 / r + a1) + Math.sin((dx + dz) * 23 / r);
      let col = CRUST[((k + 3) * 0.83) | 0] || CRUST[0];
      if (deep) col = mix3(col, [0.24, 0.27, 0.36], 0.45);
      col = mix3(col, [0.14, 0.14, 0.13], clamp(0.25 - lump * 0.8, 0, 0.7));
      return { p: [c[0] + dx, FLOOR + y + (u > 0.99 ? 0.006 : 0), c[2] + dz], col, a: h.ledge ? 1 : clamp((1 - u) * 3.2, 0, 1) };   // its foot fades into the sand
    }, { wrap: true, out: [c[0], FLOOR - r, c[2]] });
    // a shelf's underside: old rock, in its own shade, running back down into the wall
    if (h.ledge) g.grid(4, lite ? 28 : 40, (u, v) => {
      const th = v * 6.2832, k = 1.12 * r * (1 - 0.55 * u * u), back = 0.95 * r * u, lump = 1 + 0.14 * Math.sin(5 * th + a1) * u;
      return { p: [c[0] + Math.cos(th) * k * lump - h.ledge[0] * back, FLOOR - 1.3 * r * Math.pow(u, 0.9), c[2] + Math.sin(th) * k * 0.8 * lump - h.ledge[1] * back], col: mix3(CRUST[(v * 9 + a1) % 5 | 0], [0.5, 0.48, 0.42], 0.3 + 0.5 * u) };
    }, { wrap: true, out: [c[0], FLOOR, c[2]] });
    // down in among it everything is in shade
    let top = 0; for (let k = 1; k < g.f.length; k += 8) top = Math.max(top, g.f[k] - FLOOR);
    // nothing grows to the surface: there is always water over it for a turtle to pass in
    const most = Math.min(deep ? 1.2 : h.ledge ? 0.75 : 0.46, -FLOOR - 0.24);
    if (top > most) { const q = most / top; for (let k = 1; k < g.f.length; k += 8) g.f[k] = FLOOR + (g.f[k] - FLOOR) * q; if (h.stag) h.stag[1] = FLOOR + (h.stag[1] - FLOOR) * q; top = most; }
    for (let k = 0; k < g.n; k++) { if (k < body && g.c[k * 4 + 3] < 255) continue; const t = clamp((g.f[k * 8 + 1] - FLOOR) / (top * 0.7), 0, 1), s = 0.62 + 0.44 * t; for (let q = 0; q < 3; q++) g.c[k * 4 + q] = Math.min(255, g.c[k * 4 + q] * s); }
    h.top = FLOOR + Math.min(top, H + r * 0.25); h.peak = FLOOR + top;
    return g;
  }

  // What grows straight on a stone's wall between the shelves, on the part of it from bearing lo to hi: plate coral
  // standing out like brackets, lumps of boulder coral, fans and whips reaching into the current, sponges.
  function buildCrust(s, seed, lo, hi) {
    const W = MAP.wall(), S = W.stones[s], R = rng(seed), g = new Geo(), pick = (a) => a[(R() * a.length) | 0];
    for (let k = 0, n = small ? 24 : 40; k < n; k++) {
      const deg = lo + R() * (hi - lo), an = deg * Math.PI / 180, y = -0.55 - Math.pow(R(), 0.8) * 4.3, kind = R();
      if (Math.abs((deg - (s ? 180 : 0) + 540) % 360 - 180) < 30) continue;                        // the way between the stones stays bare
      const rr = W.radius(s, an, y), ox = Math.cos(an), oz = Math.sin(an), p = (off, dy) => [S.cx + ox * (rr + off), y + (dy || 0), S.cz + oz * (rr + off)];
      if (y < MAP.floor(p(0)[0], p(0)[2]) + 0.35) continue;
      if (kind < 0.3) { const r = 0.22 + R() * 0.3; table(g, R, p(r * 0.4, -0.07), r, 0.07, pick(TABLE)); }
      else if (kind < 0.52) { const r = 0.1 + R() * 0.16; boulder(g, R, p(-0.03), r, r * 0.75, pick(DOME)); }
      else if (kind < 0.7) fan(g, R, p(0.05), 0.5 + R() * 0.55, pick(FAN), an + 1.5708 + (R() - 0.5) * 0.5);
      else if (kind < 0.86) for (let q = 0; q < 3; q++) whip(g, R, p(0.06 + R() * 0.05, R() * 0.1), 0.6 + R() * 0.7, pick(R() < 0.5 ? FAN : STAG[1]));
      else { const col = pick(SPONGE); sponge(g, R, p(0.08), 0.05 + R() * 0.03, 0.16 + R() * 0.14, col); sponge(g, R, p(0.06, -0.04), 0.04, 0.11, col); }
    }
    for (let k = 0; k < g.n; k++) { const t = 0.72 + 0.3 * clamp(1 + g.f[k * 8 + 1] / 4.5, 0, 1); for (let q = 0; q < 3; q++) g.c[k * 4 + q] = Math.min(255, g.c[k * 4 + q] * t); }   // less light, the deeper
    const mid = (lo + hi) * Math.PI / 360;
    return { x: S.cx + Math.cos(mid) * 2.5, z: S.cz + Math.sin(mid) * 2, r: 3.2, buf: g.upload(gl), t0: 0, skin: true };
  }

  // The reef at a stone's foot, on the part of it from bearing lo to hi: where the wall meets the sand coral crowds
  // round it in a skirt, thickest against the stone and thinning out over the sand. All of it low, so whatever swims
  // past has only the sand's own height to mind; nothing in the way between the stones.
  function buildFoot(s, seed, lo, hi) {
    const W = MAP.wall(), S = W.stones[s], R = rng(seed), g = new Geo(), pick = (a) => a[(R() * a.length) | 0];
    for (let k = 0, n = small ? 10 : 16; k < n; k++) {
      const deg = lo + (k + R()) / n * (hi - lo), an = deg * Math.PI / 180, ox = Math.cos(an), oz = Math.sin(an), kind = R(), size = R();
      if (Math.abs((deg - (s ? 180 : 0) + 540) % 360 - 180) < 34) continue;
      let rr = W.radius(s, an, -5);
      rr = W.radius(s, an, MAP.floor(S.cx + ox * rr, S.cz + oz * rr) + 0.05);
      const out = 0.05 + R() * R() * 1.5, near = 1 - out / 1.55, x = S.cx + ox * (rr + out), z = S.cz + oz * (rr + out), c = [x, MAP.floor(x, z) - 0.015, z];
      if (kind < 0.3) { const r = (0.13 + size * 0.2) * (0.6 + 0.4 * near); boulder(g, R, c, r, r * (0.55 + R() * 0.3), pick(DOME)); }
      else if (kind < 0.52) { const r = (0.2 + size * 0.24) * (0.6 + 0.4 * near); table(g, R, c, r, 0.12 + R() * 0.2 * near, pick(TABLE)); }
      else if (kind < 0.72) fingers(g, R, c, 0.16 + size * 0.16, pick(R() < 0.6 ? DOME : SPONGE));
      else if (kind < 0.8 && near > 0.6) fan(g, R, c, 0.4 + size * 0.3, pick(FAN), an + 1.5708 + (R() - 0.5) * 0.5);
      else if (kind < 0.92) { const col = pick(SPONGE); sponge(g, R, c, 0.05 + R() * 0.04, 0.16 + R() * 0.16, col); sponge(g, R, [c[0] + 0.1, c[1], c[2] + 0.05], 0.04, 0.12, col); }
      else for (let q = 0; q < 3; q++) whip(g, R, [c[0] + (R() - 0.5) * 0.15, c[1], c[2] + (R() - 0.5) * 0.15], 0.45 + R() * 0.5, pick(R() < 0.5 ? FAN : STAG[1]));
    }
    const mid = (lo + hi) * Math.PI / 360;
    return { x: S.cx + Math.cos(mid) * 3.4, z: S.cz + Math.sin(mid) * 2.6, r: 3.4, buf: g.upload(gl), t0: 0, skin: true };
  }

  // The shoal's sand between the coral heads: small corals standing on it by themselves, in loose patches of two to four
  // the way they settle (a brain coral with a table beside it and whips behind). None on the rays' and eels' sandbar,
  // none where a head or a stone's skirt already is. One sector of the shoal a call, so each is one draw.
  function buildScatter(seed, lo, hi) {
    const W = MAP.wall(), R = rng(seed), g = new Geo(), pick = (a) => a[(R() * a.length) | 0], taken = heads.map((h) => [h.x, h.z, h.r * 1.25]);
    const at = [];
    for (let k = 0, tries = 0, n = small ? 7 : 14; k < n && tries < 500; tries++) {
      const an = (lo + R() * (hi - lo)) * Math.PI / 180, [cx, cz] = rimAt(an, -0.9 - 7.6 * (1 - Math.sqrt(R())));
      if (W.clear({ x: cx, y: MAP.floor(cx, cz) + 0.05, z: cz }, 1.1) || bar(cx, cz) > 0.12 || Math.hypot(cx - MEADOW.x, cz - MEADOW.z) < 2.6 || taken.some(([x, z, r]) => Math.hypot(x - cx, z - cz) < r + 0.5)) continue;
      k++; at.push([cx, cz]);
      for (let i = 0, m = 2 + ((R() * 3) | 0); i < m; i++) {
        const a = R() * 6.28, d = i ? 0.18 + R() * 0.42 : 0, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, c = [x, MAP.floor(x, z) - 0.015, z], kind = R(), size = R(), n0 = g.n;
        if (kind < 0.3) { const r = 0.09 + size * 0.15; boulder(g, R, c, r, r * (0.55 + R() * 0.3), pick(DOME)); }
        else if (kind < 0.5) { const r = 0.14 + size * 0.2; table(g, R, c, r, 0.1 + R() * 0.12, pick(TABLE)); }
        else if (kind < 0.68) fingers(g, R, c, 0.12 + size * 0.14, pick(R() < 0.6 ? DOME : SPONGE));
        else if (kind < 0.8) { const col = pick(STAG); staghorn(g, R, c, 0.16 + size * 0.14, col[0], col[1]); }
        else if (kind < 0.9) { const col = pick(SPONGE); sponge(g, R, c, 0.045 + R() * 0.035, 0.14 + R() * 0.14, col); sponge(g, R, [c[0] + 0.09, c[1], c[2] + 0.05], 0.035, 0.1, col); }
        else for (let q = 0; q < 3; q++) whip(g, R, [c[0] + (R() - 0.5) * 0.14, c[1], c[2] + (R() - 0.5) * 0.14], 0.3 + R() * 0.35, pick(R() < 0.5 ? FAN : STAG[1]));
        let r = 0, up = c[1], sway = 0;      // what was just made, measured: its reach, its top, and how far its tips swing
        for (let q = n0; q < g.n; q++) { r = Math.max(r, Math.hypot(g.f[q * 8] - x, g.f[q * 8 + 2] - z)); up = Math.max(up, g.f[q * 8 + 1]); sway = Math.max(sway, g.f[q * 8 + 6]); }
        addBit(x, z, r + 0.06 * sway, up + 0.02);
      }
    }
    const mid = rimAt((lo + hi) * Math.PI / 360, -4.5);
    return { x: mid[0], z: mid[1], r: 7.5, buf: g.upload(gl), t0: 0, skin: true, kind: "scatter", at };
  }

  // ---------- things to come upon ----------
  // a sea star lying on the sand: five arms, plump at the middle
  function star(g, R, c, r, col) {
    const turn = R() * 6.28;
    for (let k = 0; k < 5; k++) {
      const an = turn + k * 1.2566 + (R() - 0.5) * 0.25, bend = (R() - 0.5) * 0.5, pts = [], rad = [];
      for (let i = 0; i <= 3; i++) { const u = i / 3, a = an + bend * u * u; pts.push([c[0] + Math.cos(a) * r * u, c[1] + r * 0.05 * (1 - u) + 0.006, c[2] + Math.sin(a) * r * u]); rad.push(r * (0.2 - 0.15 * u)); }
      g.tube(pts, rad, 5, (u, v) => mix3(col, [col[0] * 0.6, col[1] * 0.6, col[2] * 0.6], 0.5 * (Math.sin(v * 31) > 0.6 ? 1 : 0) + 0.2 * u));
    }
  }
  // a giant clam, set in the reef with its shell a little open: the fluted lips, and between them the mantle, bright
  // as enamel
  function clam(g, R, c, r, col) {
    const face = R() * 3.14, cx = Math.cos(face), sx = Math.sin(face);
    const at = (a, b, up) => [c[0] + cx * a - sx * b, c[1] + up, c[2] + sx * a + cx * b];        // a: along the hinge, b: across the gape
    for (const side of [-1, 1]) g.grid(8, 5, (u, v) => {
      const t = u * 2 - 1, flute = 0.5 + 0.5 * Math.cos(t * 12.6), w = Math.sqrt(1 - t * t * 0.92);
      const b = side * r * (0.62 - 0.36 * v) * w * (v > 0.9 ? 0.55 : 1), up = r * (0.08 + 0.72 * Math.sin(v * 1.5708) * w * (0.86 + 0.14 * flute));
      return { p: at(t * r, b, up), col: mix3([0.72, 0.7, 0.62], [0.42, 0.4, 0.36], 0.6 * (1 - flute) + 0.3 * (1 - v)) };
    }, { out: [c[0], c[1] - r, c[2]] });
    g.grid(10, 2, (u, v) => {                                                   // the mantle, lying in the gape
      const t = u * 2 - 1, w = Math.sqrt(1 - t * t * 0.92), wave = Math.cos(t * 12.6 + 3.14);
      return { p: at(t * r * 0.96, (v - 0.5) * r * (0.5 + 0.1 * wave) * w, r * (0.08 + 0.7 * w * (0.9 + 0.05 * wave)) - (v === 0.5 ? r * 0.06 : 0)),
        col: mix3(col, [0.04, 0.05, 0.1], v === 0.5 ? 0.75 : 0.35 * (Math.sin(t * 40) > 0.3 ? 1 : 0)) };
    }, { n: [0, 1, 0] });
  }
  // an anemone: a mat of soft arms that stream with the surge, pale at their tips
  function anemone(g, R, c, r, col) {
    boulder(g, R, [c[0], c[1] - r * 0.1, c[2]], r * 0.8, r * 0.42, [col[0] * 0.5, col[1] * 0.42, col[2] * 0.45]);
    for (let k = 0, n = small ? 34 : 56; k < n; k++) {
      const an = R() * 6.28, d = Math.sqrt(R()) * r * 0.78, len = r * (0.5 + R() * 0.35), lag = R() * 3;
      const p0 = [c[0] + Math.cos(an) * d, c[1] + r * 0.3 * (1 - d / r), c[2] + Math.sin(an) * d], lean = d / r * 0.6;
      const p2 = [p0[0] + Math.cos(an) * len * lean, p0[1] + len, p0[2] + Math.sin(an) * len * lean];
      g.tube([p0, [(p0[0] + p2[0]) / 2, p0[1] + len * 0.55, (p0[2] + p2[2]) / 2], p2], [r * 0.045, r * 0.04, r * 0.05], 4,
        (u) => mix3(col, [1, 0.94, 0.86], u > 0.85 ? 0.7 : 0.15 * u), { w: (i) => [i * i * 0.3, lag + i * 0.6] });
    }
  }
  // Where they lie (x, z, and for a star how big). The stars are all over the sand inside the visitor's circle; the clams
  // and anemones against the stones' feet, to be found by going down and round.
  const STARS = [[-1.6, 6.2, 0], [1.1, 7.3, 1], [-6.9, 6.6, 2], [5.9, 6.4, 0], [-0.5, 4.3, 1], [3.6, 5.6, 2], [-9.3, 9.3, 0], [8.2, 10.6, 1], [-3.4, 14.4, 2], [2.9, 14.2, 0], [-0.3, 12.3, 1], [-7.2, 12.1, 2], [0.6, 2.4, 0], [-2.4, 3.1, 2]];
  const STARCOL = [[0.12, 0.3, 0.9], [0.95, 0.42, 0.12], [0.8, 0.16, 0.2]];
  const CLAMS = [[0, 262, 0.3, [0.1, 0.45, 0.95]], [1, 292, 0.26, [0.2, 0.8, 0.55]], [0, 120, 0.26, [0.55, 0.25, 0.85]], [1, 62, 0.28, [0.1, 0.6, 0.9]]];      // which stone, bearing, size, mantle
  const NEMS = [[0, 300, 0.26, [0.72, 0.5, 0.62]], [1, 236, 0.24, [0.5, 0.62, 0.4]], [1, 100, 0.24, [0.78, 0.6, 0.5]]];
  const atFoot = (s, deg, out) => {
    const W = MAP.wall(), S = W.stones[s], an = deg * Math.PI / 180, ox = Math.cos(an), oz = Math.sin(an);
    let rr = W.radius(s, an, -5); rr = W.radius(s, an, MAP.floor(S.cx + ox * rr, S.cz + oz * rr) + 0.05);
    const x = S.cx + ox * (rr + out), z = S.cz + oz * (rr + out); return [x, MAP.floor(x, z), z];
  };
  function buildFinds() {
    const g = new Geo(), R = rng(2027);
    STARS.forEach(([x, z, k]) => { const p = { x, y: 0, z }; MAP.wall().clear(p, 0.5); star(g, R, [p.x, MAP.floor(p.x, p.z), p.z], 0.11 + R() * 0.06, STARCOL[k]); });
    CLAMS.forEach(([s, deg, r, col]) => { const c = atFoot(s, deg, 0.55); clam(g, R, [c[0], c[1] - r * 0.12, c[2]], r, col); });
    NEMS.forEach(([s, deg, r, col]) => {
      const c = atFoot(s, deg, 0.7); anemone(g, R, c, r, col);
      const spot = { x: c[0], z: c[2], r: r * 0.9, top: c[1] + r * 0.95, cur: s ? 1 : -1, scareAt: 20 + rnd() * 40, kind: "spot", R: rnd };
      spots.push(spot); for (let k = 0; k < 2; k++) locals.push(resident(spot, "clown", rnd));
    });
    return { x: ISLE.x, z: ISLE.z, r: 9, buf: g.upload(gl), t0: 0 };
  }

  // What grows down the shoal's outer wall, on the part of it from bearing lo to hi (degrees): fans and whips standing
  // out into the current, plate coral like brackets, barrel sponges, thinning out and darkening with depth.
  function buildRim(seed, lo, hi, many) {
    const R = rng(seed), g = new Geo(), pick = (a) => a[(R() * a.length) | 0];
    for (let k = 0, n = (small ? 20 : 34) * (many || 1); k < n; k++) {
      const an = (lo + R() * (hi - lo)) * Math.PI / 180, y = -1.95 - Math.pow(R(), 2.2) * 6.5, kind = R(), ox = Math.cos(an), oz = Math.sin(an);
      let a = 0, b = 12; for (let i = 0; i < 16; i++) { const m = (a + b) / 2, q = rimAt(an, m); if (MAP.floor(q[0], q[1]) > y) a = m; else b = m; }   // out along this bearing to where the wall is that deep
      const q = rimAt(an, a + 0.2), p = (off, dy) => [q[0] + ox * off, y + (dy || 0), q[1] + oz * off];
      if (kind < 0.26) { const r = 0.2 + R() * 0.2, col = pick(TABLE); table(g, R, p(r * 0.75, -0.45), r, 0.45, col); table(g, R, p(r * 1.1, -0.75), r * 0.7, 0.4, col); }   // small thick brackets in twos: a wide thin plate seen from below is a lily pad
      else if (kind < 0.42) { const r = 0.14 + R() * 0.2; boulder(g, R, p(0), r, r * 0.75, pick(DOME)); }
      else if (kind < 0.64) fan(g, R, p(0.05), 0.5 + R() * 0.5, pick(FAN), an + 1.5708 + (R() - 0.5) * 0.5);
      else if (kind < 0.84) for (let i = 0; i < 3; i++) whip(g, R, p(0.05 + R() * 0.1, R() * 0.1), 0.6 + R() * 0.6, pick(R() < 0.5 ? FAN : STAG[1]));
      else { const col = pick(SPONGE); sponge(g, R, p(0.1), 0.1 + R() * 0.06, 0.3 + R() * 0.25, col); sponge(g, R, p(0.05, -0.05), 0.06, 0.18, col); }
    }
    for (let k = 0; k < g.n; k++) { const t = 0.75 + 0.6 * clamp(1 + g.f[k * 8 + 1] / 9, 0, 1); for (let q = 0; q < 3; q++) g.c[k * 4 + q] = Math.min(255, g.c[k * 4 + q] * t + 14); }   // lifted a little: against dark rock, seen from below, coral in its true colours is only a shadow
    const mid = rimAt((lo + hi) * Math.PI / 360, 1);
    return { x: mid[0], z: mid[1], r: 6.5, buf: g.upload(gl), t0: 0, skin: true };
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
  // A longfin batfish (Platax teira), drawn from the animal and not from the reef fish's common shape: a disc of a body
  // as tall as it is long with a steep forehead and a small mouth, pressed flat from side to side; a dorsal and an anal
  // fin that sweep back like the blades of a sickle and make it taller still; two long yellow ventral fins hanging under
  // the breast; a short square tail. Silver, greyer along the back, with a dark bar down through the eye, a second
  // from the front of the dorsal fin to the belly, and a faint third at the root of the tail; the fins dusky at their edges.
  // The same fish from a photograph (public/island/sea-batfish.webp: a picture of a longfin batfish from the side,
  // nose to the left, made for the page with an image model and cut out of its background). Two shallow shells, one
  // for each flank, swelling over the body and flat where the fins are; each point carries where in the picture it
  // is (red, green) in place of a colour, and the picture's own outline cuts the fish out (PHOTO in the shader).
  const BAT_PHOTO = { src: "sea-batfish.webp", long: 0.97, high: 0.97 * 882 / 1024, mid: 0.53 };
  function batPhotoMesh() {
    const g = new Geo(), B = BAT_PHOTO;
    const swell = (u, v) => 0.075 * Math.pow(Math.max(0, 1 - Math.pow((u - 0.4) / 0.38, 2) - Math.pow((v - 0.5) / 0.36, 2)), 0.55) + 0.002;
    for (const side of [-1, 1]) g.grid(22, 18, (u, v) => ({ p: [u * B.long, side * swell(u, v), (B.mid - v) * B.high], col: [u, v, 0], w: 0, lag: u * 3 }), { out: [0.4 * B.long, 0, 0] });
    return g;
  }
  // The other fish of the shoal from photographs, made and cut out the same way (keeda, 29 Dec: "They look great").
  // For each: its picture, the picture's size, and where down the picture the middle of the body lies and how far the
  // body reaches above and below that (as shares of the picture's height), for the swell of the two shells.
  const PHOTOS = {
    chromis: { src: "sea-chromis.webp", w: 512, h: 238, mid: 0.422, half: 0.376 },
    anthias: { src: "sea-anthias.webp", w: 512, h: 237, mid: 0.428, half: 0.378 },
    tang: { src: "sea-tang.webp", w: 512, h: 352, mid: 0.479, half: 0.453 },
    butterfly: { src: "sea-butterfly.webp", w: 512, h: 315, mid: 0.484, half: 0.462 },
    damsel: { src: "sea-damsel.webp", w: 512, h: 297, mid: 0.399, half: 0.355 },
    banner: { src: "sea-banner.webp", w: 512, h: 410, mid: 0.468, half: 0.407 },
    clown: { src: "sea-clown.webp", w: 512, h: 278, mid: 0.451, half: 0.372 },
    fusilier: { src: "sea-fusilier.webp", w: 512, h: 185, mid: 0.419, half: 0.349 },
    barracuda: { src: "sea-barracuda.webp", w: 768, h: 182, mid: 0.527, half: 0.297 },
    pilot: { src: "sea-pilot.webp", w: 512, h: 205, mid: 0.459, half: 0.327 },
    parrot: { src: "sea-parrot.webp", w: 768, h: 363, mid: 0.42, half: 0.379 },
  };
  function photoMesh(kind) {
    const g = new Geo(), P = PHOTOS[kind], M = KINDS[kind].mesh, high = P.h / P.w, thick = M.h * M.thick;
    const swell = (u, v) => thick * Math.pow(Math.max(0, 1 - Math.pow((u - 0.4) / 0.4, 2) - Math.pow((v - P.mid) / (P.half * 1.05), 2)), 0.55) + 0.002;
    for (const side of [-1, 1]) g.grid(16, 10, (u, v) => ({ p: [u, side * swell(u, v), (P.mid - v) * high], col: [u, v, 0], w: 0, lag: u * 3 }), { out: [0.4, 0, 0] });
    return g;
  }
  // The bigger animals from photographs too (keeda, 29 Dec: "I want all those other animals ... to be photorealistic as
  // much as possible"). A turtle, a manta and a ray are flat from above, so each wears a picture taken from straight
  // above on a shell over its back and one from below on a shell under its belly: the two stand one over the other in
  // one file (views: 2). The thresher is a fish in outline and wears a side view as the reef fish do.
  //   long: the picture's length in the animal's own lengths; x0: where the picture's left edge (the nose) lies.
  //   up(u, v): how far the back stands above the animal's middle plane there, down(u, v): how far the belly hangs.
  //   beat(u, v): [how much that spot takes part in the flap, how late], as the drawn animal's flippers and wings do.
  const bell = (u, v, cu, cv, ru, rv, pw) => Math.pow(Math.max(0, 1 - ((u - cu) / ru) * ((u - cu) / ru) - ((v - cv) / rv) * ((v - cv) / rv)), pw);
  const FLAT = {
    turtle: { src: "sea-turtle.webp", w: 512, h: 504, views: 2, long: 0.98, x0: 0, grid: [20, 20],
      up: (u, v) => 0.13 * bell(u, v, 0.5, 0.5, 0.31, 0.27, 0.6) + 0.035 * bell(u, v, 0.09, 0.51, 0.11, 0.07, 0.5),
      down: (u, v) => 0.045 * bell(u, v, 0.5, 0.5, 0.31, 0.27, 0.5) + 0.02 * bell(u, v, 0.09, 0.51, 0.11, 0.07, 0.5),
      beat: (u, v) => { const a = Math.abs(v - 0.5), off = bell(u, v, 0.5, 0.5, 0.33, 0.29, 1) > 0 || a < 0.1 ? 0 : 1;      // the shell, the head and the tail do not flap
        return u < 0.52 ? [off * Math.pow(clamp((a - 0.2) / 0.28, 0, 1), 1.3), clamp((a - 0.2) / 0.28, 0, 1) * 1.3] : [off * 0.3 * clamp((a - 0.12) / 0.15, 0, 1), 2 + clamp((a - 0.12) / 0.15, 0, 1)]; } },
    manta: { src: "sea-manta.webp", w: 640, h: 773, views: 2, long: 1.74, x0: -0.05, grid: [22, 26],
      up: (u, v) => { const a = Math.abs(v - 0.5) * 2; return 0.085 * Math.pow(1 - a, 1.6) * Math.pow(Math.sin(Math.PI * clamp((u - 0.03) / 0.55, 0.02, 0.98)), 0.6) + 0.055 * a * a; },
      down: (u, v) => { const a = Math.abs(v - 0.5) * 2; return 0.05 * Math.pow(1 - a, 1.6) * Math.pow(Math.sin(Math.PI * clamp((u - 0.03) / 0.55, 0.02, 0.98)), 0.6) - 0.055 * a * a; },
      beat: (u, v) => { const a = Math.abs(v - 0.5) * 2; return [Math.pow(a, 1.6), a * 1.7 + u * 0.4]; } },
    ray: { src: "sea-ray.webp", w: 512, h: 293, views: 2, long: 1, x0: 0, grid: [22, 16],
      up: (u, v) => 0.05 * bell(u, v, 0.28, 0.5, 0.29, 0.49, 0.6) + 0.03 * bell(u, v, 0.3, 0.5, 0.3, 0.12, 0.6),
      down: (u, v) => 0.012 * bell(u, v, 0.28, 0.5, 0.29, 0.49, 0.6),
      beat: (u, v) => { const du = (u - 0.28) / 0.28, dv = (v - 0.5) / 0.47, r = Math.hypot(du, dv); return [r < 1.15 ? Math.pow(Math.min(r, 1), 2.5) * Math.abs(dv) / Math.max(r, 0.01) : 0, u * 9]; } },
    thresher: { src: "sea-thresher.webp", w: 1024, h: 439, views: 1, long: 1.62, x0: 0, mid: 0.583, grid: [30, 14],
      swell: (u, v) => 0.065 * bell(u, v, 0.3, 0.583, 0.34, 0.17, 0.55) },
  };
  function flatMesh(name) {
    const g = new Geo(), P = FLAT[name], wide = P.long * P.h / P.w, [nu, nv] = P.grid;
    if (P.views === 1) {      // a side view: two flanks, as photoMesh makes them
      for (const side of [-1, 1]) g.grid(nu, nv, (u, v) => ({ p: [P.x0 + u * P.long, side * (P.swell(u, v) + 0.003), (P.mid - v) * wide], col: [u, v, 0], w: 0, lag: u * 3 }), { out: [0.4 * P.long, 0, 0] });
      return g;
    }
    // the back from above (the upper half of the file), the belly from below (the lower half)
    for (const top of [true, false]) g.grid(nu, nv, (u, v) => { const [w, lag] = P.beat(u, v);
      return { p: [P.x0 + u * P.long, (v - 0.5) * wide, top ? P.up(u, v) + 0.003 : -P.down(u, v) - 0.003], col: [u, top ? v * 0.5 : 0.5 + v * 0.5, 0], w, lag }; }, { out: [0.5 * P.long, 0, top ? -1 : 1] });
    return g;
  }
  function batMesh() {
    const g = new Geo(), L = 0.78, silver = [0.9, 0.9, 0.84], dark = [0.13, 0.13, 0.12], dusk = [0.3, 0.29, 0.24], gold = [0.86, 0.7, 0.2];
    const top = (s) => 0.4 * Math.pow(Math.sin(Math.PI * Math.pow(clamp(s / L, 0, 1), 0.52)), 0.72) + 0.03, bot = (s) => -0.38 * Math.pow(Math.sin(Math.PI * Math.pow(clamp(s / L, 0, 1), 0.6)), 0.7) - 0.03;
    const bar = (s, at, wd) => 1 - ss(wd * 0.55, wd, Math.abs(s - at));                    // soft at its edges, as on the fish
    const skin = (s, up) => {
      let c = mix3(silver, [0.58, 0.6, 0.55], ss(0.2, 1, up) * 0.75);                       // greyer along the back
      c = mix3(c, [0.95, 0.95, 0.9], ss(0.1, 1, -up) * 0.6);                                 // pale at the belly
      c = mix3(c, [0.9, 0.86, 0.6], 0.25 * ss(0.3, 0.6, s) * ss(-0.2, -0.9, up));            // a yellow wash low on the flank
      return mix3(c, dark, Math.max(0.92 * bar(s, 0.105, 0.045), 0.88 * bar(s, 0.29 + 0.03 * up, 0.06), 0.45 * bar(s, 0.72, 0.04)));
    };
    const wide = (s) => 0.085 * Math.pow(Math.sin(Math.PI * Math.pow(clamp(s / L, 0, 1), 0.6)), 0.6) + 0.006;      // thickest behind the head, a blade at back and edges
    const flank = (s, z) => { const up = clamp((z - (top(s) + bot(s)) / 2) / ((top(s) - bot(s)) / 2), -1, 1); return Math.pow(Math.sqrt(1 - up * up), 1.25) * wide(s); };      // how far out the skin is there
    g.grid(30, 16, (u, v) => {
      const s = Math.pow(u, 0.9) * L, an = v * 6.2832, up = Math.sin(an), mid = (top(s) + bot(s)) / 2, half = (top(s) - bot(s)) / 2 * (u < 0.02 ? 0.3 : 1);
      return { p: [s, Math.sign(Math.cos(an)) * Math.pow(Math.abs(Math.cos(an)), 1.25) * wide(s), mid + up * half], col: skin(s, up) };
    }, { wrap: true, animal: true, out: [0.4, 0, 0] });
    const fin = { n: [0, 0.55, 0.83] };
    // the eye, on each side: a dark pupil in a pale gold ring, inside the first bar; it lies on the skin, just proud of it
    g.body = g.n; g.eyes = [g.n, 0];
    for (const side of [-1, 1]) for (const [r0, r1, c0, c1] of [[0, 0.013, [0.02, 0.02, 0.03], [0.02, 0.02, 0.03]], [0.013, 0.024, [0.85, 0.75, 0.38], [0.7, 0.62, 0.34]]])
      g.grid(1, 10, (u, v) => { const a = v * 6.2832, r = mix(r0, r1, u), x = 0.112 + Math.cos(a) * r, z = 0.085 + Math.sin(a) * r; return { p: [x, side * (flank(x, z) + 0.007), z], col: u ? c1 : c0 }; }, { n: [0, side, 0.2] });
    g.eyes[1] = g.n;
    // tail: short, square-ended, pale with a dusky edge
    g.grid(4, 6, (u, v) => { const t = v * 2 - 1; return { p: [L - 0.03 + u * 0.2, 0, t * mix(0.07, 0.17, Math.pow(u, 0.7)) * (1 - 0.06 * u * t * t)], col: mix3([0.62, 0.6, 0.44], dark, ss(0.55, 1, u) * 0.8) }; }, fin);
    // dorsal and anal fins: tall at the front, swept back, trailing off toward the tail
    for (const way of [1, -1]) g.grid(10, 4, (u, v) => {
      const s = mix(0.17, 0.74, u), edge = way > 0 ? top(s) : bot(s), tall = (way > 0 ? 0.36 : 0.33) * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.5)), 1.5) * (1 - 0.35 * u) + 0.015;
      return { p: [s + v * (0.1 + 0.16 * (1 - u)), 0, edge * 0.93 + way * v * tall], col: mix3(mix3([0.6, 0.6, 0.54], [0.44, 0.42, 0.3], v), dark, Math.max(0.9 * bar(s, 0.29, 0.075), ss(0.4, 1, v) * 0.85, 0.5 * (1 - u))), lag: 1 + v * 0.6 };
    }, fin);
    // ventral fins: two long yellow streamers under the breast
    for (const side of [-1, 1]) g.grid(5, 1, (u, v) => ({ p: [0.27 + u * 0.2 + v * 0.035 * (1 - u), side * (0.02 + 0.015 * u), bot(0.27) * 0.9 - u * 0.3 + v * 0.02], col: mix3(gold, dusk, ss(0.5, 1, u) * 0.7), lag: 1 + u }), fin);
    // pectoral fins: small and clear, fanning at its sides
    for (const side of [-1, 1]) g.grid(3, 2, (u, v) => ({ p: [0.27 + u * 0.11, side * (0.075 + u * 0.05), -0.07 + (v - 0.5) * 0.1 * (0.4 + u)], col: [0.82, 0.8, 0.66], a: 0.75, w: u * 0.5, lag: 1 + u }), { n: [0, side, 0.3] });
    return g;
  }
  // A thresher shark: a slim shark whose tail's upper blade is as long as the rest of it, long sickle fins at its sides.
  // Built like the fish, with the blade and the side fins added; one body length here is nose to the root of the tail.
  function thresherMesh() {
    const top = [0.23, 0.26, 0.37], g = fishMesh({ h: 0.105, thick: 0.62, fork: 0, tail: 0.05, dorsal: 0.1, blunt: 0.5,
      col: (s, up, part) => part ? [0.25, 0.28, 0.4] : up > 0.12 ? mix3(top, [0.34, 0.36, 0.5], 0.5 + 0.5 * Math.sin(s * 9)) : [0.9, 0.92, 0.94] });
    g.grid(9, 1, (u, v) => { const s = 0.76 + u * 0.9, up = 0.03 + 0.3 * Math.sin(u * 1.75) + 0.05 * u * u, wd = mix(0.08, 0.012, Math.pow(u, 0.8)); return { p: [s + (v - 0.5) * wd * 0.5, 0, up + (v - 0.5) * wd], col: mix3(top, [0.2, 0.22, 0.32], u) }; }, { n: [0, 0.55, 0.83] });
    for (const side of [-1, 1]) g.grid(4, 1, (u, v) => ({ p: [0.24 + u * 0.27 + v * 0.06 * (1 - u * 0.85), side * (0.05 + u * 0.21), -0.03 - u * 0.1], col: mix3(top, [0.2, 0.22, 0.32], u), w: u * 0.4, lag: 1 + u }), { n: [0, 0, 1] });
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
    // the garden's own: blue damsels in the branches, a pair of bannerfish with their long pennants
    damsel: { len: 0.07, bend: 0.2, speed: 0.1, h: [0.02, 0.2], range: 0.7, mesh: { h: 0.22, thick: 0.4, fork: 0.08, tail: 0.17, dorsal: 0.08, col: (s, up, part) => part === 1 || s > 0.62 ? [1, 0.82, 0.12] : shade([0.1, 0.3, 0.95], up * 0.6) } },
    banner: { len: 0.15, bend: 0.12, speed: 0.07, h: [0.05, 0.3], range: 1.1, mesh: { h: 0.34, thick: 0.2, fork: 0.0, tail: 0.13, dorsal: 0.5, blunt: 0.55,
      col: (s, up, part) => part === 1 || s > 0.6 ? [1, 0.84, 0.15] : (s > 0.1 && s < 0.24) || (s > 0.38 && s < 0.54) ? [0.07, 0.07, 0.09] : [0.97, 0.97, 0.94] } },
    // in the anemones: a pair of clownfish each, orange with three white bars, never more than a dart from its arms
    clown: { len: 0.075, bend: 0.22, speed: 0.07, h: [-0.02, 0.1], range: 0.9, mesh: { h: 0.2, thick: 0.45, fork: 0.03, tail: 0.16, dorsal: 0.07, blunt: 0.62,
      col: (s, up, part) => part ? [0.95, 0.4, 0.06] : (s > 0.13 && s < 0.2) || (s > 0.36 && s < 0.46) || (s > 0.64 && s < 0.7) ? [0.97, 0.97, 0.95] : shade([1, 0.42, 0.05], up * 0.5) } },
    // along the drop-off: fusiliers, slim and fast, blue above a yellow stripe, streaming past in a ribbon
    fusilier: { len: 0.17, bend: 0.16, speed: 0.36, mesh: { h: 0.12, thick: 0.5, fork: 0.14, tail: 0.14, dorsal: 0.04, col: (s, up, part) => part ? [0.95, 0.8, 0.2] : up > 0.45 ? [0.1, 0.42, 0.85] : up > 0.1 ? [1, 0.85, 0.2] : [0.82, 0.9, 0.96] } },
    // out in the blue: barracuda, long and silver with dark bars, turning together in a slow wheel
    barracuda: { len: 0.5, bend: 0.1, speed: 0.2, mesh: { h: 0.07, thick: 0.6, fork: 0.12, tail: 0.09, dorsal: 0.03, blunt: 0.5,
      col: (s, up, part) => part ? [0.2, 0.24, 0.26] : mix3(shade([0.6, 0.68, 0.72], up), [0.16, 0.2, 0.24], up > -0.2 && Math.sin(s * 46) > 0.55 ? 0.6 : 0) } },
    // batfish: tall silver discs with two dark bars, long fins above and below. The friendliest fish on a reef: they
    // come up to a diver, hang in front of the mask and follow wherever the diver goes
    bat: { len: 0.34, bend: 0.1, speed: 0.3, mesh: { h: 0.4, thick: 0.2, fork: 0, tail: 0.2, dorsal: 0.3, blunt: 0.62,
      col: (s, up, part) => part === 2 ? [0.24, 0.22, 0.16] : part ? mix3([0.8, 0.8, 0.7], [0.2, 0.19, 0.15], Math.abs(up) > 0.75 ? 0.8 : 0) : (s > 0.09 && s < 0.16) || (s > 0.27 && s < 0.36) ? [0.15, 0.14, 0.14] : shade([0.95, 0.95, 0.88], up * 0.6) } },
    // pilot fish: banded, and never far from the whale shark's chin
    pilot: { len: 0.24, bend: 0.14, speed: 0.4, mesh: { h: 0.12, thick: 0.5, fork: 0.12, tail: 0.13, dorsal: 0.04, col: (s, up, part) => Math.sin(s * 30 + 0.6) > 0.1 ? [0.08, 0.1, 0.16] : [0.78, 0.84, 0.9] } },
    parrot: { len: 0.34, bend: 0.12, speed: 0.13, mesh: { h: 0.2, thick: 0.5, fork: 0.02, tail: 0.15, dorsal: 0.05, blunt: 0.6,
      col: (s, up, part) => part ? [0.2, 0.5, 0.86] : mix3(shade([0.16, 0.66, 0.62], up), [0.95, 0.5, 0.6], (s < 0.2 ? 0.5 : 0) + (up < -0.3 ? 0.4 : 0) + 0.25 * (Math.sin(s * 40) * Math.sin(up * 9) > 0.3 ? 1 : 0)) } },
  };
  // how far below its middle a fish reaches, in body lengths: belly, the fin under it, the tail's lower tip
  for (const k in KINDS) { const m = KINDS[k].mesh; KINDS[k].below = Math.max(1.1 * m.h, m.h + 0.7 * m.dorsal, m.tail); }
  if (SHOAL) KINDS.bat.below = 0.7;      // the shoal's batfish (batMesh) hangs lower: its anal fin and its ventral streamers
  // and so may any of the shoal's fish in its photograph: room for the lowest fin tip of whichever of its two shapes hangs lower
  if (SHOAL) for (const k in PHOTOS) KINDS[k].below = Math.max(KINDS[k].below, Math.ceil((1 - PHOTOS[k].mid) * PHOTOS[k].h / PHOTOS[k].w * 100) / 100);
  // the lowest a fish may be so that all of it, nose to tail, is clear of the sand, whichever way the ground slopes
  // The small corals that stand on the sand by themselves (buildScatter): where each is, how wide and how tall, kept
  // beside what is drawn, so that whoever swims low asks one thing for sand, heads and these alike. In squares of one
  // metre; a coral is entered in every square it could be met from.
  const bits = [], bitGrid = new Map(), BIT_REACH = 1.5;
  function addBit(x, z, r, top) {
    const b = { x, z, r, top }; bits.push(b);
    for (let i = Math.floor(x - r - BIT_REACH); i <= Math.floor(x + r + BIT_REACH); i++) for (let j = Math.floor(z - r - BIT_REACH); j <= Math.floor(z + r + BIT_REACH); j++) { const k = i * 4096 + j; if (!bitGrid.has(k)) bitGrid.set(k, []); bitGrid.get(k).push(b); }
  }
  // the top of the tallest of them within `reach` of this spot (reach: half the swimmer's width), or far below if none
  function bitTop(x, z, reach) {
    const near = bitGrid.get(Math.floor(x) * 4096 + Math.floor(z)); let y = -99;
    if (near) for (const b of near) if (b.top > y && Math.hypot(b.x - x, b.z - z) < b.r + Math.min(reach, BIT_REACH)) y = b.top;
    return y;
  }
  function aboveSand(f, K) {
    const half = 0.5 * f.len, lo = Math.max(MAP.floor(f.x, f.z), MAP.floor(f.x + f.hx * half, f.z + f.hz * half), MAP.floor(f.x - f.hx * half, f.z - f.hz * half),
      bitTop(f.x, f.z, 0.06), bitTop(f.x + f.hx * half, f.z + f.hz * half, 0.06), bitTop(f.x - f.hx * half, f.z - f.hz * half, 0.06));
    return lo + K.below * f.len + 0.012 + 0.3 * K.bend * f.len;     // and a little for the sway of its body
  }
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
  // a blue-spotted ray: a round disc that ripples along its edge, and a thin tail
  function rayMesh() {
    const g = new Geo();
    const disc = (top) => (u, v) => {
      const an = v * 6.2832, c = Math.cos(an), sn = Math.sin(an), k = Math.pow(1 - u * u, 0.6);
      const x = 0.31 - c * 0.31 * u * (c > 0 ? 1.05 : 0.9), y = sn * 0.34 * u;
      const spot = Math.sin(x * 47 + 1) * Math.sin(y * 43 + 2) > 0.55 && u < 0.92 ? 1 : 0;
      const col = top ? mix3(mix3([0.56, 0.47, 0.27], [0.42, 0.36, 0.22], u), [0.12, 0.42, 0.95], spot) : [0.9, 0.88, 0.8];
      return { p: [x, y, (top ? 0.05 * k + 0.035 * Math.exp(-(sn * u) * (sn * u) * 18) * k : -0.012 * k)], col, w: Math.pow(u, 2.5) * Math.abs(sn), lag: x * 9 };
    };
    g.grid(7, 20, disc(true), { wrap: true, animal: true, out: [0.3, 0, -1] });
    g.grid(4, 20, disc(false), { wrap: true, animal: true, out: [0.3, 0, 1] });
    const pts = [], rr = []; for (let k = 0; k <= 5; k++) { pts.push([0.56 + k * 0.088, 0, 0.012]); rr.push(0.016 * (1 - k / 5.6)); }
    g.tube(pts, rr, 4, (u) => mix3([0.42, 0.36, 0.22], [0.2, 0.4, 0.8], u > 0.5 ? 0.6 : 0), { animal: true });
    return g;
  }
  // a garden eel: it stands in its hole in the sand like a question mark, facing the current. Built standing up
  // (its height is its "length"), so sinking it into the sand is just lowering it.
  function eelMesh() {
    const g = new Geo(), pts = [], rr = [];
    for (let k = 0; k <= 8; k++) { const u = k / 8, hook = Math.pow(u, 3); pts.push([0.5 + 0.2 * hook - 0.05 * Math.sin(u * 3.1), 0, u * (1 - 0.1 * hook)]); rr.push(0.028 * (u > 0.86 ? 1.25 - (u - 0.86) * 4 : 1)); }
    g.tube(pts, rr, 5, (u, v) => (Math.sin(u * 60) * Math.sin(v * 12.6) > 0.6 ? [0.3, 0.26, 0.2] : mix3([0.8, 0.76, 0.62], [0.96, 0.94, 0.84], u)), { animal: true });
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
${EXPLORE.GLSL}attribute vec3 aP, aN; attribute vec4 aC; attribute vec2 aW;
uniform float MODE, T;  // 0: coral, fixed in the world; 1: an animal
uniform vec4 POS;       // x, z, heading x, heading z
uniform vec4 BODY;      // length, swim phase, bend, depth below the surface
uniform vec4 ANIM;      // flap height, its phase, squeeze (a jelly's bell), pitch (nose down or up)
uniform vec4 SHAD;      // shadow on the sand: offset x, z, 1 = shadow pass, how high the sand is there
uniform vec3 LIGHT;
varying vec4 c; varying float lit, wy, seen, hard; varying vec3 wp;
const float HZ = ${HZ.toFixed(4)}, F = ${F.toFixed(2)}, A = ${A.toFixed(5)};
${SHOAL ? MAP.GLSL.split("\n").filter((l) => l.startsWith("float seaRim(")).join("\n") : ""}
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
    if (SHAD.z > .5) { p += SHAD.xy * (y - SHAD.w); y = SHAD.w + .01; }
    w = vec3(p.x, y, p.y);
    N = normalize(vec3(fwd * aN.x + side * aN.y, aN.z).xzy);
  }
  wy = w.y; wp = aP;      // coral's own place, for the grain of its skin
  hard = MODE < .5 ? 1. - clamp(aW.x * 6., 0., 1.) : 0.;      // and only what is stone takes it: whatever sways in the surge (fans, whips, arms, grass) is soft
  seen = mix(1., ${SHOAL ? "exp(.2 * min(w.y, 0.)) * smoothstep(-13., -5., w.y) * (MODE < .5 && EYE.z > .05 ? 1. - smoothstep(-.1, .45, seaRim(w.xz)) : 1.)" : "exp(.38 * min(w.y, 0.)) * smoothstep(-5.4, -3., w.y)"}, smoothstep(.05, .4, EYE.z));    // looked at from the air, the deeper a thing is the more of it the water takes
  vec2 e = toEye(w.xz - EYE.xy);        // from where we are looking (explore.js)
  vec3 k = tipped(vec3(e.x, w.y - EYE.z, e.y)); float Z = k.z;
  gl_Position = framed(vec4(2. * k.x / (A * F), (1. - 2. * HZ) * Z + 2. * k.y / F, toDepth(Z), Z));
  lit = clamp(dot(N, LIGHT), 0., 1.) * .8 + .2 * clamp(N.y, 0., 1.);
  c = aC;
}`;
  const FRAG = `precision mediump float; varying vec4 c; varying float lit, wy, seen, hard; varying vec3 wp;
uniform vec4 K, WCOL; uniform float GLOW, FADE, CLIP, PHOTO, SKIN; uniform sampler2D TEX, GRAIN;
void main(){
  if (wy > 0. || wy < CLIP || seen < .004) discard;      // nothing above the water; nothing of an eel that is down its hole; nothing faded right out (it would still hide what is behind it)
  vec4 cc = c;
  float shade = .34 + .72 * lit;
  if (PHOTO > .5) {      // an animal drawn from a photograph: its colour and its outline are the picture's
    vec4 t = texture2D(TEX, c.rg); if (t.a < .12) discard;
    cc = vec4(t.rgb, smoothstep(.12, .6, t.a)); shade = .52 + .56 * lit;      // the photograph has its own light and shade in it already
  }
  if (SKIN > .5) {       // coral: a photograph of living coral skin (its cups and ridges) laid over the colour, across and down the shape
    vec3 g = texture2D(GRAIN, wp.xz * 3. + wp.y * vec2(1.3, 1.9)).rgb;
    cc.rgb *= mix(vec3(1.), g * 2., .8 * hard);
  }
  if (K.a > 0.) { float a = K.a * cc.a * FADE * seen; gl_FragColor = vec4(K.rgb * a, a); return; }
  vec3 col = cc.rgb * shade;
  col = max(mix(vec3(dot(col, vec3(.3, .5, .2))), col, 1.3), 0.);   // the page lays water over all this; keep the colour from washing out
  float d = 1. - exp(-max(0., -wy) * WCOL.a - .08);      // the water between it and the air takes its colour
  col = mix(col * .95, WCOL.rgb, d * .34) + cc.rgb * GLOW;
  gl_FragColor = vec4(col * cc.a, cc.a) * FADE * seen; }`;

  // ---------- who is here ----------
  // What grows on the stones, where the page opens first. LEDGE: shelves of coral standing out of their walls
  // (which stone, the bearing from its middle in degrees with 270 towards the opening view, how deep, r, rich);
  // FOOT: heads on the sand against their feet (x, z, r, rich). Nothing on the walls that face each other: that way is kept clear.
  const LEDGE = [[0, 285, 1.6, 0.62, 1], [1, 250, 1.8, 0.62, 1], [0, 238, 1.0, 0.46, 0.9], [1, 300, 1.05, 0.46, 0.9], [0, 255, 3.2, 0.66, 0.9], [1, 282, 3.4, 0.66, 0.9],
    [0, 208, 2.4, 0.56, 0.7], [1, 328, 2.5, 0.56, 0.7], [0, 318, 2.8, 0.46, 0.6], [1, 222, 2.9, 0.46, 0.6], [0, 180, 1.5, 0.5, 0.6], [1, 0, 1.6, 0.5, 0.6]];
  const BACK = [[0, 92, 1.4, 0.54], [0, 132, 2.7, 0.6], [0, 52, 3.3, 0.54], [1, 88, 1.5, 0.54], [1, 48, 2.8, 0.6], [1, 128, 3.4, 0.54]];
  const FOOT = [[-5.15, 7.12, 0.5, 1], [4.42, 7.18, 0.5, 1], [-2.95, 7.15, 0.42, 0.8], [2.34, 7.38, 0.4, 0.8], [-8.48, 8.41, 0.46, 0.7], [6.82, 8.76, 0.44, 0.6],
    [-5.32, 13.34, 0.46, 0.7], [-2.31, 13.37, 0.4, 0.6], [4.41, 12.76, 0.46, 0.7], [1.36, 13.26, 0.42, 0.6]];
  // on the shoal: the heads the page opens on, in front of the stones
  const FRONT = [[-2.1, 5.3, 0.5, 1], [1.2, 5.9, 0.46, 0.9], [-6.4, 6.1, 0.5, 1], [5.9, 5.6, 0.44, 0.8], [-0.3, 3.9, 0.42, 0.8], [-3.6, 4.4, 0.4, 0.7], [-8.2, 10.6, 0.44, 0.7], [7.4, 11.4, 0.42, 0.7]];
  MAP.ground = (SHOAL ? FOOT.concat(FRONT) : FOOT).map(([x, z, r]) => [x, z, r * 1.25]);         // the dark ground under them, for the water's picture of the sand (sea-code.js)
  // a place on a stone's wall: its middle a little inside the wall, so the shelf stands out of it
  const ledge = ([s, deg, down, r, rich], kind) => {
    const W = MAP.wall(), S = W.stones[s], an = deg * Math.PI / 180, R = W.radius(s, an, -down) - 0.3 * r;
    return { x: S.cx + Math.cos(an) * R, z: S.cz + Math.sin(an) * R, fy: -down, r, rich: rich || 0.8, kind: kind || (rich >= 1 ? "reef" : "lite"), ledge: [Math.cos(an), Math.sin(an)] };
  };
  // the drop-off's own coral heads, on the slope behind the island and down its left side: x, z, r
  const WALL = [[-2.6, 13.3, 0.46], [-0.4, 13.6, 0.52], [1.8, 13.4, 0.42], [3.8, 13.2, 0.4], [-6.6, 14.2, 0.5], [-9.6, 10.6, 0.48], [-9.9, 7.6, 0.44], [-8.6, 5.6, 0.4]];
  // where the fusiliers run: round and round along the drop-off, out along its lip and back a little deeper
  const STREAM = SHOAL ? Array.from({ length: 16 }, (q, k) => rimAt(-k / 16 * 6.28, 1.1 + 0.5 * Math.sin(k * 2.4))) : [[4.4, 14.1], [1, 14.3], [-2, 14.2], [-5.4, 14.1], [-8.6, 12.4], [-9.6, 9.6], [-9.8, 7], [-10.8, 6.2], [-11.2, 9.6], [-9.8, 13.6], [-4.6, 16], [1, 16.1], [5, 15.4]];
  const heads = [], spots = [], threshers = [], locals = [], jellies = [], meshes = {}, lawns = [], tufts = [], eels = [], rays = [], stream = [], wheel = [], pilots = [], pals = [];
  let turtle = null, manta = null, nextTurtle = 0, nextManta = 0, nextThresher = 0, station = null, gl = null, U = null, born = 0, fade = 0;

  // where the threshers go round: off the shoal's edge, front left. c: the middle of their round; out: straight away
  // from the shoal there
  const THRESH = (() => {
    if (!SHOAL) { const out = norm([BLUE.x - ISLE.x, 0, BLUE.z - ISLE.z]); return { an: 0, c: [BLUE.x, BLUE.z], out: [out[0], out[2]] }; }   // the sea as it is live: in from the open sea, round the blue water off the drop-off
    const an = 3.75, c = rimAt(an, 1.9), o = rimAt(an, 2.9), out = norm([o[0] - c[0], 0, o[1] - c[1]]); return { an, c, out: [out[0], out[2]] };
  })();
  // What came to the live sea later (threshers, batfish, the anemones and their clownfish) throws its own dice, so
  // that everything older than it still does exactly what it did: the older animals are seeded on Math.random.
  // A group of residents is made with those dice (the R given to resident); once the sea runs, every animal rolls
  // its own (see `dice` below).
  const R2 = rng(4177), rnd = SHOAL ? Math.random : R2;
  const TREE_AT = { x: -3.9, z: 9.7 }, PALHOME = SHOAL ? { x: -7.0, z: 7.0, y: -0.75 } : { x: -7.2, z: 8.2, y: -2.2 };
  let palSince = 0, palLeft = -99, clockNow = 0;
  // Dice while the sea runs. Every animal, every coral head and every visitor's timetable has its own, numbered in
  // the order they were made, so what one of them does, or when (a touch, a fright, a visitor diving), never moves
  // another's rolls. Only the making of the sea (SL.init, the reef's jobs, the first step) rolls Math.random; the
  // last of those rolls is the number all these dice start from, so every visit to the page is still a different day.
  let diceN = 0, diceSeed = 0;
  const dice = () => { if (!diceSeed) diceSeed = 1 + Math.floor(Math.random() * 2147483646); return rng((diceSeed + Math.imul(7919, ++diceN)) >>> 0); };
  const SCHED = { get turtle() { return this.t || (this.t = dice()); }, get manta() { return this.m || (this.m = dice()); }, get thresher() { return this.s || (this.s = dice()); }, get jelly() { return this.j || (this.j = dice()); } };
  const rollOf = (R) => (a, b) => a + R() * (b - a);
  function giveDice() { for (const list of [heads, spots, locals, eels, rays]) for (const o of list) if (!o.D) o.D = dice(); }
  // are the stones between a swimmer and where it wants to be, at its own depth?
  function stonesBetween(f, tx, tz) {
    const W = MAP.wall();
    for (let k = 1; k < 10; k++) {
      const x = f.x + (tx - f.x) * k / 10, z = f.z + (tz - f.z) * k / 10;
      for (let s = 0; s < W.stones.length; s++) { const S = W.stones[s]; if (Math.hypot(x - S.cx, z - S.cz) < W.radius(s, Math.atan2(z - S.cz, x - S.cx), f.y) + 0.5) return true; }
    }
    return false;
  }
  function resident(h, kind, R) {
    R = R || Math.random;
    const rand = (a, b) => a + R() * (b - a);
    const K = KINDS[kind], an = R() * 6.28, d = R() * h.r * 0.5;
    const off = h.ledge ? 0.35 * h.r : 0;                                    // a shelf's fish keep to the part that stands out of the wall
    const home = h.stag && kind === "chromis" ? h.stag : [h.x + (off && h.ledge[0] * off), h.top, h.z + (off && h.ledge[1] * off)];
    return { kind, h, home, R, len: K.len * rand(0.8, 1.15), x: home[0], y: home[1], z: home[2], vx: 0, vy: 0, vz: 0, hx: h.cur, hz: 0,
      tx: home[0], ty: home[1] + 0.1, tz: home[2], next: 0, ph: rand(0, 6.28), fearAt: 1e9, fearUntil: 0, vis: 0,
      hide: [home[0] + Math.cos(an) * d * 0.5, home[1] - 0.1, home[2] + Math.sin(an) * d * 0.4] };
  }

  SL.init = function (glIn, o) {
    gl = glIn; HZ = o.HZ; F = o.F; A = o.A; small = o.small; ctx = o;
    const sh = (ty, src) => { const s = gl.createShader(ty); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT())); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    photos = {};
    U = {}; ["aP", "aN", "aC", "aW"].forEach((k) => (U[k] = gl.getAttribLocation(prog, k)));
    ["MODE", "T", "POS", "BODY", "ANIM", "SHAD", "LIGHT", "K", "WCOL", "GLOW", "FADE", "CLIP", "PHOTO", "TEX", "SKIN", "GRAIN", "EYE", "TURN", "TILT", "SPAN"].forEach((k) => (U[k] = gl.getUniformLocation(prog, k)));

    // Growing the reef takes a moment of work, so it is done a piece at a time once the page is up and drawing,
    // never in the way of the first paint; when all of it is there it fades in.
    // What you see when the page opens comes first (the reef flat, then the garden beside it); the sides you only
    // see by walking round the island are grown after that.
    // Each is placed only when its turn comes to be grown: by then the stones are there to grow on.
    const plan = [];
    for (let k = 0; k < Math.max(LEDGE.length, FOOT.length); k++) {
      if (LEDGE[k] && !SHOAL) plan.push(() => ledge(LEDGE[k]));
      if (SHOAL && FRONT[k]) { const [x, z, r, rich] = FRONT[k]; plan.push({ x, z, r, rich, kind: rich >= 1 ? "reef" : "lite" }); }
      if (FOOT[k]) plan.push(() => { const [x, z, r, rich] = FOOT[k], h = { x, z, r, rich, kind: rich >= 1 ? "reef" : "lite", y: MAP.floor(x, z) }; MAP.wall().clear(h, 0.4 * r); return h; });
    }
    const more = [], R = rng(4242);
    for (let tries = 0, n = SHOAL ? 0 : small ? 6 : 11; more.length < n && tries < 500; tries++) {      // the garden (the shoal has its own, below)
      const an = R() * 6.28, d = Math.sqrt(R()), x = GARDEN.x + Math.cos(an) * d * 2.5, z = GARDEN.z + Math.sin(an) * d * 1.8, r = 0.2 + R() * 0.2, big = more.length < 3;
      if (FOOT.some(([fx, fz, fr]) => Math.hypot(fx - x, fz - z) < (fr + r) * 1.3) || more.some((q) => Math.hypot(q.x - x, q.z - z) < (q.r + r) * 1.05)) continue;
      more.push({ x, z, r: big ? r + 0.14 : r, rich: big ? 0.9 : 0.3 + R() * 0.4, kind: big ? "reef" : "lite" });
    }
    if (SHOAL) {
      // the rest of the shoal's top, wherever there is room; then the lip of its wall, all the way round
      for (let tries = 0, n = small ? 11 : 20; more.length < n && tries < 1500; tries++) {
        const an = R() * 6.28, q = rimAt(an, -8.5 * (1 - Math.sqrt(R())) - 1.2), [x, z] = q, r = 0.24 + R() * 0.2;
        if (feet(x, z) < 1.12 || bar(x, z) > 0.35 || FOOT.concat(FRONT).some(([fx, fz, fr]) => Math.hypot(fx - x, fz - z) < (fr + r) * 1.6) || more.some((m) => Math.hypot(m.x - x, m.z - z) < (m.r + r) * 1.6)) continue;
        more.push({ x, z, r: more.length < 3 ? r + 0.12 : r, rich: more.length < 3 ? 0.9 : 0.4 + R() * 0.4, kind: more.length < 3 ? "reef" : "lite" });
      }
      [-1.95, -1.6, -1.25, -0.9, -2.3].slice(0, small ? 3 : 5).forEach((an, k) => { const q = rimAt(an, -0.65); more.push({ x: q[0], z: q[1], r: 0.44 + 0.08 * R(), rich: k < 3 ? 0.95 : 0.8, kind: k === 1 ? "reef" : "lite" }); });     // the front lip, the first thing a diver sees: the richest of it
      for (let k = 0, n = small ? 6 : 10; k < n; k++) { const q = rimAt((k + 0.5 * R()) / n * 6.28 + 0.3, -0.55); more.push({ x: q[0], z: q[1], r: 0.4 + R() * 0.12, rich: 0.8, kind: "deep" }); }
    } else {
      WALL.forEach(([x, z, r]) => more.push({ x, z, r, rich: 0.8, kind: "deep" }));
      BACK.forEach((q) => more.push(() => ledge([...q, 0.8], "deep")));
    }
    const grow = (h, i) => () => {
      if (typeof h === "function") h = h();
      Object.assign(h, { cur: i % 2 ? 1 : -1, scareAt: rand(30, 90), t0: 0 });
      h.buf = buildHead(h, 7919 * (i + 3)).upload(gl); h.skin = true;
      heads.push(h);
      if (SL.ready) settle(h, i);
    };
    const jobs = plan.map(grow);
    Object.keys(KINDS).forEach((k) => jobs.push(() => (meshes[k] = (k === "bat" && SHOAL ? batMesh() : fishMesh(KINDS[k].mesh)).upload(gl))));
    // the shoal's batfish from its photograph, once that has come; until then, and if it never does, the drawn one
    if (SHOAL && typeof Image !== "undefined" && !ctx.params.has("drawn")) jobs.push(() => { meshes.batPhoto = batPhotoMesh().upload(gl); photo("bat", BAT_PHOTO.src); for (const k in PHOTOS) { meshes[k + "Photo"] = photoMesh(k).upload(gl); photo(k, PHOTOS[k].src); }
      for (const k in FLAT) { meshes[k + "Photo"] = flatMesh(k).upload(gl); photo(k, FLAT[k].src); }
      photo("coralSkin", "sea-coral-skin.webp", Image, true); });
    jobs.push(() => { meshes.thresher = thresherMesh().upload(gl); meshes.turtle = turtleMesh().upload(gl); meshes.manta = mantaMesh().upload(gl); meshes.jelly = jellyMesh().upload(gl); meshes.ray = rayMesh().upload(gl); meshes.eel = eelMesh().upload(gl); });
    jobs.push(() => populate(o));
    if (SHOAL) {
      for (let s = 0; s < 2; s++) jobs.push(() => lawns.push(buildFoot(s, 1511 + s, 180, 360)));      // the stones' feet, the side you see first
      jobs.push(() => lawns.push(buildFinds()));
    } else for (let s = 0; s < 2; s++) jobs.push(() => lawns.push(buildCrust(s, 311 + s, 190, 350)));      // the walls you see first
    more.forEach((h, i) => jobs.push(grow(h, plan.length + i)));
    jobs.push(() => { station = heads[plan.length] || heads[0]; });
    // the meadow: a few hundred blades of seagrass, in three lawns so each is one draw
    for (let k = 0; k < (small ? 2 : 3); k++) jobs.push(() => {
      const g = new Geo(), Rm = rng(911 + k);
      for (let i = 0; i < (small ? 16 : 24); i++) {
        const an = Rm() * 6.28, d = Math.sqrt(Rm()), x = MEADOW.x + Math.cos(an) * d * 2.7, z = MEADOW.z + Math.sin(an) * d * 1.9, y = MAP.floor(x, z);
        grass(g, Rm, [x, y, z], 0.16 + Rm() * 0.12, small ? 7 : 10);
        if (i < 5) tufts.push({ x, z, r: 0.3, top: y + 0.06, fy: y });
      }
      lawns.push({ x: MEADOW.x, z: MEADOW.z, r: 3, buf: g.upload(gl), t0: 0 });
    });
    if (SHOAL) {
      for (let s = 0; s < 2; s++) jobs.push(() => lawns.push(buildFoot(s, 1777 + s, 0, 180)));
      for (let k = 0; k < 6; k++) jobs.push(() => lawns.push(buildRim(2311 + k, [210, 270, 150, 330, 90, 30][k], [210, 270, 150, 330, 90, 30][k] + 60)));
      jobs.push(() => lawns.push(buildRim(2399, 235, 305, 1.2)));                  // and the front of the wall once more    // front left first: where the page opens
    } else for (let s = 0; s < 2; s++) jobs.push(() => lawns.push(buildCrust(s, 733 + s, 10, 170), buildCrust(s, 977 + s, s ? -50 : 130, s ? 50 : 230)));
    jobs.push(() => wider());
    if (SHOAL) for (let k = 0; k < 6; k++) jobs.push(() => lawns.push(buildScatter(3301 + k, [210, 270, 150, 330, 90, 30][k], [210, 270, 150, 330, 90, 30][k] + 60)));      // the sand between the heads; front first
    if (!SHOAL) jobs.push(() => lawns.push(buildFinds()));      // sea stars, giant clams and anemones with their clownfish, in the sea as it is live too; last, so nothing before it is shuffled
    const idle = (f) => setTimeout(f, 50);
    const next = () => { const j = jobs.shift(); if (!j) return; try { j(); } catch (e) { console.warn("reef", e); return; } idle(next); };
    SL.rush = () => { while (jobs.length) jobs.shift()(); };          // all of it at once: for tests
    // the reef grows on the stones, so it waits for them (world.js comes in after the page): a minute at most
    const begin = () => { let tries = 0; const go = () => ((window.TREE && window.TREE.stones) || tries++ > 240 ? next() : setTimeout(go, 250)); setTimeout(go, 900); };
    if (document.readyState === "complete") begin(); else window.addEventListener("load", begin, { once: true });
  };
  function populate(o) {
    // who lives where: chromis over the richest heads, anthias and a few yellow tangs on the others, one pair of butterflyfish
    const cast = [["chromis", 7], ["anthias", 5], ["chromis", 6], ["anthias", 3], ["tang", 2], [null, 0], ["anthias", 2], ["tang", 2], ["chromis", 4]];
    cast.forEach(([kind, n], i) => { if (!kind || !heads[i]) return; for (let k = 0; k < (small ? Math.ceil(n * 0.6) : n); k++) locals.push(resident(heads[i], kind)); });
    for (let k = 0; k < 2; k++) locals.push(resident(heads[1], "butterfly"));
    for (let k = 0; k < (small ? 1 : 2); k++) {
      const h = heads[k * 2];
      locals.push({ kind: "parrot", roam: true, len: KINDS.parrot.len * rand(0.85, 1.1), x: h.x + (k ? 6 : -6), y: h.top + 0.5, z: h.z - 2, vx: 0, vy: 0, vz: 0, hx: 1, hz: 0, h, ph: 0, until: 0, vis: 1, pitch: 0 });
    }
    for (let i = cast.length; i < heads.length; i++) settle(heads[i], i);
    SL.ready = true;
  }
  // who moves in when a head of the garden or the drop-off has grown
  function settle(h, i) {
    const n = (k) => (small ? Math.ceil(k * 0.6) : k);
    if (h.kind === "deep") { if (i % 3 === 0) for (let k = 0; k < 2; k++) locals.push(resident(h, "banner")); for (let k = 0; k < n(3); k++) locals.push(resident(h, "anthias")); return; }
    const kind = ["damsel", "chromis", "anthias"][i % 3];
    for (let k = 0; k < n(h.kind === "reef" ? 7 : 3); k++) locals.push(resident(h, kind));
    if (h.kind === "reef") for (let k = 0; k < n(4); k++) locals.push(resident(h, "damsel"));
  }
  // the life of the other sides: eels and rays on the sandbar, fusiliers along the drop-off, barracuda out in the blue,
  // pilot fish waiting for their whale shark
  function wider() {
    for (let k = 0; k < (small ? 12 : 22); k++) {
      const an = rand(0, 6.28), d = Math.sqrt(Math.random()), x = BAR.x + 0.3 + Math.cos(an) * d * 1.5, z = BAR.z - 0.2 + Math.sin(an) * d * 1.1;
      eels.push({ x, z, fy: MAP.floor(x, z), len: rand(0.17, 0.26), up: 1, wait: 0, ph: rand(0, 6.28), y: 0, hx: 1, hz: 0 });
    }
    for (let k = 0; k < (small ? 1 : 2); k++) {
      const x = BAR.x + (k ? 1.4 : -1.3), z = BAR.z + (k ? 0.9 : -0.6);
      rays.push({ x, z, tx: x, tz: z, y: MAP.floor(x, z) + 0.012, hx: k ? -1 : 1, hz: 0.3, len: rand(0.5, 0.62), ph: 0, flap: 0, speed: 0, state: "rest", until: T + rand(8, 25) });
    }
    for (let k = 0, n = small ? 10 : 18; k < n; k++) stream.push({ kind: "fusilier", len: KINDS.fusilier.len * rand(0.85, 1.15), lag: (k / n) * 0.5 + rand(0, 0.03), side: rand(-1, 1), dy: rand(-0.3, 0.1), ph: rand(0, 6.28), x: STREAM[0][0], z: STREAM[0][1], y: -0.6, hx: -1, hz: 0, vis: 0 });
    for (let k = 0, n = small ? 12 : 22; k < n; k++) wheel.push({ kind: "barracuda", len: KINDS.barracuda.len * rand(0.8, 1.2), a: rand(0, 6.28), r: rand(0.8, 1.7), y0: rand(-1.8, -0.45), y: -1, rate: rand(0.9, 1.1), ph: rand(0, 6.28), x: BLUE.x, z: BLUE.z, hx: 1, hz: 0, vis: 1 });
    for (let k = 0; k < 5; k++) pilots.push({ kind: "pilot", len: KINDS.pilot.len * rand(0.8, 1.1), f: rand(0.36, 0.5), s: (k - 2) * 0.05 + rand(-0.01, 0.01), d: rand(0.1, 0.2), ph: rand(0, 6.28), x: 0, z: 0, y: -1, hx: 1, hz: 0, vis: 0 });
  }
  // the highest thing growing near a point: what a swimmer there has to clear (`but`: the head it has come to, if any)
  SL.over = function (x, z, but, reach) {
    let y = Math.max(MAP.floor(x, z), bitTop(x, z, reach === undefined ? 0.2 : reach));
    for (const h of heads) if (h !== but && Math.hypot(h.x - x, h.z - z) < h.r * 1.15 + (reach === undefined ? 0.5 : reach)) y = Math.max(y, h.peak);
    return y;
  };
  // the lowest an animal may swim here and for the next stretch of its way, so that it rises in time to pass over
  // coral and up a slope instead of through them. `half`: half its width; `under`: how far its belly hangs below it.
  function clearOf(a, half, under, lead, but) {
    let y = -9;
    for (let k = 0; k <= 3; k++) y = Math.max(y, SL.over(a.x + a.hx * lead * k / 3, a.z + a.hz * lead * k / 3, but, half));
    return Math.min(y + under, -0.09);
  }

  // A fish of a school on its way along (hx, hz), whose place (x, y, z) will pass the visitor within `room`: how far
  // aside it keeps. It goes round on the side it was already on, starts before it is there and comes back after, eased
  // (f.away), so the school opens round the visitor and closes behind them instead of jumping or swimming through.
  function part(f, x, y, z, hx, hz, diver, room, dt) {
    const rx = diver.x - x, rz = diver.z - z, along = rx * hx + rz * hz, lat = rz * hx - rx * hz;      // lat: how far to its left the visitor is
    if (!(f.away > 0.02)) f.aside = lat > 0 ? -1 : 1;
    const want = Math.max(0, room + f.aside * lat) * (1 - ss(room * 1.2, room * 2.6, Math.abs(along))) * (1 - ss(0.8, 1.6, Math.abs(y - diver.y)));
    f.away = (f.away || 0) + (want - (f.away || 0)) * Math.min(1, dt * 5);
    return f.away > 0.005 ? [-hz * f.aside * f.away, 0, hx * f.aside * f.away] : null;
  }
  // A big swimmer and a visitor who is in its way. It does not speed up into them: from a few lengths off it slides to
  // the side it is already on, so as to pass `room` clear, nose turning the way it goes; anything nearer than that
  // is pushed out. Its own steering takes it back to its route once it is by. True while it is giving way.
  function giveWay(a, diver, room, speed, dt) {
    if (!diver || Math.abs(a.y - diver.y) > room) return false;
    const rx = diver.x - a.x, rz = diver.z - a.z, along = rx * a.hx + rz * a.hz, lat = rz * a.hx - rx * a.hz, d = Math.hypot(rx, rz) || 1e-3;      // lat: how far to its left the visitor is
    const close = d < room * 1.25 && along > -0.3 * room;
    if (!close && (along < 0 || along > room * 4 || Math.abs(lat) >= room)) return false;
    if (!a.gave) a.aside = lat > 0 ? -1 : 1;                                            // which side: chosen as it starts, kept until it is past
    a.gave = true;
    const nx = -a.hz * a.aside, nz = a.hx * a.aside; let gx, gz;
    if (close) {
      // beside them: along the circle round the visitor, the way that is most its own way
      let tx = -rz / d, tz = rx / d; if (tx * a.hx + tz * a.hz + 0.3 * (tx * nx + tz * nz) < 0) { tx = -tx; tz = -tz; }
      gx = tx; gz = tz;
      if (d < room) { const push = Math.min(room - d, (speed + 0.5) * dt); a.x -= rx / d * push; a.z -= rz / d * push; }
    } else {
      // still coming: far enough aside, soon enough, to pass clear
      const slide = Math.min(1.4 * speed + 0.2, Math.max(0, room + a.aside * lat) * speed / Math.max(along - room, 0.4));
      a.x += nx * slide * dt; a.z += nz * slide * dt; gx = a.hx * speed + nx * slide; gz = a.hz * speed + nz * slide;
    }
    const k = Math.min(1, dt * (close ? 7 : 3)), l = Math.hypot(gx, gz) || 1;
    a.hx += (gx / l - a.hx) * k; a.hz += (gz / l - a.hz) * k; { const n = Math.hypot(a.hx, a.hz) || 1; a.hx /= n; a.hz /= n; }
    return true;
  }
  // turning towards a point, no faster than the animal can
  function steer(a, tx, tz, turn, dt) {
    const want = Math.atan2(tz - a.z, tx - a.x), at = Math.atan2(a.hz, a.hx);
    let d = want - at; d -= Math.round(d / 6.2832) * 6.2832;
    const an = at + clamp(d, -turn * dt, turn * dt); a.hx = Math.cos(an); a.hz = Math.sin(an);
  }
  // A green turtle eats seagrass and the weed on coral: it comes in from deep water, grazes at the meadow or on a
  // head of the reef flat, goes up for a breath, and leaves the way it came.
  function startTurtle(now, inView) {
    const R = SCHED.turtle, rand = rollOf(R);
    const grassy = tufts.length && (ctx.params.get("turtle") === "grass" || (!ctx.params.has("turtle") && R() < 0.5));
    const h = grassy ? tufts[(R() * tufts.length) | 0] : heads[(R() * 3) | 0], from = grassy ? [13, 20] : [OUT.x, OUT.z - 3.5], side = Math.sign(from[0] - h.x) || 1;
    turtle = { x: inView ? h.x + side * 2.2 : from[0], z: inView ? h.z + rand(-0.3, 0.5) : from[1], y: inView ? -0.38 : -0.7, hx: -side, hz: 0, vx: 0, vz: 0, len: rand(0.8, 0.95), ph: 0, side, h, from,
      state: "in", t: 0, pitch: 0, flap: 0.2, speed: 0 };
    turtle.y = Math.max(turtle.y, clearOf(turtle, 0.3 * turtle.len, 0.1, 1.4, null));
  }
  // A manta ray comes up out of the blue to be cleaned: it circles low and slow over one coral head of the garden
  // while the small fish there see to it, then slides back down the drop-off.
  function startManta(now, inView) {
    const R = SCHED.manta, rand = rollOf(R);
    const st = station || heads[0];
    manta = { x: inView ? st.x - 3.2 : OUT.x, z: inView ? st.z + 1.6 : OUT.z + rand(-2, 2), y: inView ? -0.6 : -1.3, hx: 1, hz: 0, vx: 0, vz: 0, len: rand(1.0, 1.2), ph: rand(0, 6), t: 0,
      st, state: "in", dir: R() < 0.5 ? -1 : 1, a: 0, left: 0, speed: 0.4 };
    manta.y = Math.max(manta.y, clearOf(manta, 0.8 * manta.len, 0.12, 1.8, null));
  }

  // ---------- the big animals' ways (the page owns the whale shark and the dolphins; here is where they go) ----------
  // A whale shark is a slow filter feeder of open water, just under the surface: it comes along the drop-off, swims
  // wide circles where the plankton is thick, then goes once round the island, wide of the stones, and on.
  // a smooth line through points, in short steps, with how far along each is
  const spline = (P) => {
    const out = [];
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)];
      for (let k = 0; k < 12; k++) { const t = k / 12, t2 = t * t, t3 = t2 * t; out.push([0, 1].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - 3 * c[q] + d[q] - a[q]) * t3))); }
    }
    out.push(P[P.length - 1]);
    let s = 0; out.forEach((q, i) => { if (i) s += Math.hypot(q[0] - out[i - 1][0], q[1] - out[i - 1][1]); q[2] = s; });
    return out;
  };
  SL.spawn = function (kind, a, inView) {
    if (kind === "whale") {
      const pts = SHOAL ? [[15, 27], [6, 22.5], [-3, 21.5]] : [[15, 25], [7, 19.5], [-1, 17.6]];
      for (let k = 0; k <= 13; k++) { const an = 0.6 + k * 0.785; pts.push([BLUE.x + Math.cos(an) * 2.3, BLUE.z + Math.sin(an) * 2.3]); }
      if (SHOAL) { for (let k = 0; k <= 9; k++) pts.push(rimAt(2.9 + k * 0.42, 3.4 + 3.2 * rimSpur(2.9 + k * 0.42))); pts.push([15, 22], [22, 32]); }      // round the shoal, over deep water all the way
      else pts.push([-10.2, 8.6], [-7.4, 4.6], [-2.5, 3.4], [3, 3.7], [8.4, 5], [10.8, 9.5], [9.6, 14], [13, 20], [21, 31]);
      if (Math.random() < 0.5) pts.reverse();
      let wi = 1;
      if (inView) { wi = pts.findIndex((q) => Math.hypot(q[0] - BLUE.x, q[1] - BLUE.z) < 3); }
      a.route = pts; a.wi = wi; a.x = pts[wi - 1][0]; a.z = pts[wi - 1][1]; a.speed = 0.42; a.turn = 0.3;
      const dx = pts[wi][0] - a.x, dz = pts[wi][1] - a.z, d = Math.hypot(dx, dz); a.hx = dx / d; a.hz = dz / d; a.vx = a.hx * a.speed; a.vz = a.hz * a.speed;
    }
    // Dolphins travel as a pod: in from the open sea, a turn round the island outside the stones, wide of the sandbar,
    // and away again.
    // Or, as often as not, straight through between the stones, one behind the other.
    if (kind === "dolphins") {
      const way = ctx.params.get("dolphins");
      if (way === "gap" || (way !== "round" && Math.random() < 0.45)) {
        const side = Math.random() < 0.5 ? -1 : 1, P = [[side * 16, -4], [side * 6.5, 2.2], [GAP.x + side * 1.3, 5.4], [GAP.x, 7.6], [GAP.x, 10], [GAP.x, 12.4], [GAP.x - side * 1.6, 14.8], [-side * 7, 18.6], [-side * 17, 26]];
        if (Math.random() < 0.5) P.reverse();
        const path = spline(P);
        a.forEach((d, i) => { d.orbit = { path, at: 0, s: (inView ? path[14][2] : 0) - i * 1.7 }; orbitAt(d, 0); orbitAt(d, 1e-3); });
        return;
      }
      const dir = Math.random() < 0.5 ? -1 : 1, from = inView ? -dir * 0.9 : rand(0, 6.28), span = rand(3.2, 5.6);
      a.forEach((d, i) => { d.orbit = { dir, from, span, u: (inView ? 0 : -1.3) - i * 0.3, lane: 6.5 + (i === 0 ? 0 : (i % 2 ? 1 : -1) * (0.45 + 0.2 * Math.ceil(i / 2))) }; orbitAt(d, 0); orbitAt(d, 1e-3); });
    }
  };
  function orbitAt(d, dt) {
    const o = d.orbit, sp = Math.hypot(d.vx, d.vz) || 1;
    if (o.path) {
      const P = o.path, end = P[P.length - 1][2];
      o.s += sp * dt;
      while (o.at < P.length - 2 && P[o.at + 1][2] < o.s) o.at++;
      const p = P[o.at], q = P[o.at + 1], l = q[2] - p[2], t = (o.s - p[2]) / l, hx = (q[0] - p[0]) / l, hz = (q[1] - p[1]) / l;      // before the start and past the end: straight on
      d.x = p[0] + (q[0] - p[0]) * t; d.z = p[1] + (q[1] - p[1]) * t; d.vx = hx * sp; d.vz = hz * sp;
      return o.s < end;
    }
    // an oval, wide of the stones' long feet to left and right
    const R = (u) => { const an = o.from + o.dir * u, e0 = Math.max(0, -u), e1 = Math.max(0, u - o.span), sn = Math.sin(an); return o.lane + 2.2 * sn * sn + 8.5 * (e0 * e0 + e1 * e1); };
    o.u += sp * dt / R(o.u);
    const an = o.from + o.dir * o.u, r = R(o.u), x = ISLE.x + Math.sin(an) * r, z = ISLE.z - Math.cos(an) * r;
    if (dt > 0 && d.x !== undefined) { const l = Math.hypot(x - d.x, z - d.z) || 1; d.vx = (x - d.x) / l * sp; d.vz = (z - d.z) / l * sp; }
    d.x = x; d.z = z;
    return o.u < o.span + 1.3;
  }
  // moves it on; false when it has gone
  SL.drive = function (a, dt) {
    if (a.orbit) return orbitAt(a, dt);
    const p = a.route[a.wi]; if (!p) return false;
    steer(a, p[0], p[1], a.turn, dt);
    a.vx = a.hx * a.speed; a.vz = a.hz * a.speed; a.x += a.vx * dt; a.z += a.vz * dt;
    { const q = { x: a.x, y: -0.45, z: a.z }; if (MAP.wall().clear(q, 1)) { a.x = q.x; a.z = q.z; } }
    if (Math.hypot(p[0] - a.x, p[1] - a.z) < 1.3) a.wi++;
    return a.wi < a.route.length;
  };

  SL.step = function (dt, now, env) {
    clockNow = now;
    T = now;
    if (!born) { born = now; nextTurtle = now + (ctx.params.has("turtle") ? 0.5 : rand(25, 60)); nextManta = now + (ctx.params.has("manta") ? 0.5 : rand(140, 300)); nextThresher = now + (ctx.params.has("thresher") ? 0.5 : SHOAL ? rand(35, 80) : 60 + R2() * 90); }
    giveDice();
    fade = Math.min(1, (now - born) / 2.5);
    const quiet = Math.max(env.night > 0.62 ? 1 : 0, env.storm > 0.35 ? 1 : 0);   // night and storms send the small fish into the coral
    const eye = window.EXPLORE ? { x: EXPLORE.x, y: EXPLORE.h, z: EXPLORE.z } : { x: 0, y: 1, z: 0 };
    const diver = window.EXPLORE && EXPLORE.h < -0.25 && !quiet ? eye : null;      // the visitor, when under water (explore.js)
    // how fast the visitor is moving, evened out over a quarter second
    { const v = eyeWas && dt > 0 ? Math.hypot(eye.x - eyeWas.x, eye.y - eyeWas.y, eye.z - eyeWas.z) / dt : 0; eyeSpeed += (Math.min(v, 6) - eyeSpeed) * Math.min(1, dt * 4); eyeWas = eye; }
    // coral heads notice trouble: a ripple from the cursor, or something big swimming close
    const big = env.threats.slice(); if (turtle) big.push(turtle); if (manta) big.push(manta);
    for (const h of heads.concat(spots)) {
      if (!h.t0) h.t0 = now;
      let scare = 0;
      const f = ctx.fear(h.x, h.z, now); if (Math.hypot(f[0], f[1]) > 0.12) scare = 1;
      for (const t of env.threats) if (Math.hypot(t.x - h.x, (t.z - h.z) * 1.4) < (t.reach || 1.3)) scare = 1;
      if (now > h.scareAt) { scare = 1; h.scareAt = now + 50 + h.D() * 70; }        // and now and then they all drop for no reason anyone can see
      // The visitor under water is something big too, and the fish of a head watch them come. The nearer the visitor,
      // the closer the cloud keeps to its coral (shy); come at them fast, or right up to them, and they are gone into
      // it. Hold still beside them and after a few seconds they take the visitor for part of the reef (trust): out they
      // come again, and a little way towards whoever is watching (bold). Nothing here rolls dice.
      h.shy = h.bold = 0;
      if (diver) {
        const d = Math.hypot(diver.x - h.x, diver.y - (h.top === undefined ? h.peak : h.top), diver.z - h.z), closing = h.seen === undefined || dt <= 0 ? 0 : (h.seen - d) / dt;
        h.seen = d;
        h.calm = d < 3.6 && eyeSpeed < 0.3 ? (h.calm || 0) + dt : 0;
        const trust = ss(3, 7, h.calm);
        h.shy = (1 - ss(1.1, 3.4, d)) * (1 - 0.85 * trust); h.bold = trust * (1 - ss(2.4, 3.6, d));
        if ((d < 3.2 && closing > 0.9) || (d < 0.9 && trust < 0.5)) scare = 1;
        h.dir = [(diver.x - h.x) / (d || 1), (diver.y - h.peak) / (d || 1), (diver.z - h.z) / (d || 1)];
      } else { h.seen = undefined; h.calm = 0; }
      h.scare = scare;
    }
    for (const f of locals) {
      const K = KINDS[f.kind];
      if (f.roam) {
        // the parrotfish: from head to head, stopping at each to graze
        const h = f.h, tx = h.x + (f.ox || 0) + (h.ledge ? h.ledge[0] * h.r * 0.5 : 0), tz = h.z + (h.ledge ? h.ledge[1] : -1) * h.r * 0.5, dx = tx - f.x, dz = tz - f.z, d = Math.hypot(dx, dz);
        let sp = K.speed * (quiet ? 0.5 : 1);
        if (d < 0.25) {
          if (!f.until) f.until = now + rollOf(f.D)(6, 14);
          sp = 0.015; f.pitch += (0.35 * (0.6 + 0.4 * Math.sin(now * 5)) - f.pitch) * Math.min(1, dt * 3);
          if (diver && f.until && Math.hypot(diver.x - f.x, diver.y - f.y, diver.z - f.z) < 1.3 && eyeSpeed > 0.3) f.until = Math.min(f.until, now);      // the visitor comes up to it: it stops grazing and is off to another head
          if (now > f.until) { f.until = 0; let n; do { n = heads[(f.D() * heads.length) | 0]; } while (n === h || n.kind === "deep"); f.h = n; f.ox = rollOf(f.D)(-0.2, 0.2); }
        } else f.pitch += (0 - f.pitch) * Math.min(1, dt * 2);
        const ty = h.top + (d < 0.5 ? 0.1 : 0.4);
        f.vx += (dx / (d || 1) * sp - f.vx) * Math.min(1, dt * 1.5); f.vz += (dz / (d || 1) * sp - f.vz) * Math.min(1, dt * 1.5);
        f.x += f.vx * dt; f.z += f.vz * dt; f.y += (ty - f.y) * Math.min(1, dt * 0.6);
        f.y = Math.max(f.y, clearOf(f, 0.06, 0.07, 0.3, d < 0.6 ? h : null), aboveSand(f, K));
        MAP.wall().clear(f, 0.12);                                              // round the stones, not through them
        const v = Math.hypot(f.vx, f.vz); if (v > 0.02) { f.hx += (f.vx / v - f.hx) * Math.min(1, dt * 3); f.hz += (f.vz / v - f.hz) * Math.min(1, dt * 3); }
        f.ph += dt * (2.5 + v * 30);
        continue;
      }
      const h = f.h, R = f.D, roll = rollOf(R);      // its own dice
      if (h.scare && now > f.fearUntil) { f.fearAt = now + roll(0, 0.3); f.fearUntil = f.fearAt + roll(3, 7); }
      const hiding = quiet || (now > f.fearAt && now < f.fearUntil);
      let sp = K.speed;
      if (hiding) { f.tx = f.hide[0]; f.ty = f.hide[1]; f.tz = f.hide[2]; sp = quiet ? 0.12 : 0.55; f.next = 0; }
      else if (f.kind === "clown" && (diver || now < (f.tease || 0)) && Math.hypot(eye.x - f.home[0], eye.y - f.home[1], eye.z - f.home[2]) < (now < (f.tease || 0) ? 40 : 8)) {
        // a clownfish does not hide from a diver, it sees them off: out from the anemone straight at the stranger, back, and out again.
        // Touched, it does the same at whoever touched it, from wherever they are watching
        const diver = eye, dx = diver.x - f.home[0], dy = diver.y - f.home[1], dz = diver.z - f.home[2], d = Math.hypot(dx, dy, dz);
        const out = Math.sin(now * 2.1 + f.home[0] * 5 + f.len * 200) > 0.2 ? Math.min(0.7, Math.max(0.12, d - 0.5)) : 0.1;
        f.tx = f.home[0] + dx / d * out; f.ty = f.home[1] + 0.06 + dy / d * out * 0.6; f.tz = f.home[2] + dz / d * out; sp = 0.45; f.next = 0; f.bold = out;
      }
      else if (now > f.next) {
        const an = R() * 6.28, d = Math.sqrt(R()) * h.r * K.range;
        f.tx = f.home[0] + Math.cos(an) * d; f.tz = f.home[2] + Math.sin(an) * d * 0.7; f.ty = f.home[1] + roll(K.h[0], K.h[1]);
        f.next = now + roll(1.5, 5);
      }
      // watched by the visitor: closer in to its hiding place; trusting them: out a little way towards them
      const shy = hiding || f.kind === "clown" ? 0 : 0.75 * (h.shy || 0), bold = hiding || f.kind === "clown" ? 0 : 0.3 * (h.bold || 0) * (0.5 + 0.5 * Math.sin(f.ph0 === undefined ? (f.ph0 = f.home[0] * 37 + f.home[2] * 91 + f.len * 900) : f.ph0));
      const gx = f.tx + (f.hide[0] - f.tx) * shy + (bold ? h.dir[0] * bold : 0), gy = f.ty + (f.hide[1] - f.ty) * shy + (bold ? h.dir[1] * bold : 0), gz = f.tz + (f.hide[2] - f.tz) * shy + (bold ? h.dir[2] * bold : 0);
      const dx = gx - f.x, dy = gy - f.y, dz = gz - f.z, d = Math.hypot(dx, dy, dz) || 1e-3, want = Math.min(sp * (1 + shy), d * 1.5), k = Math.min(1, dt * (hiding ? 8 : 2.5 + 3 * shy));
      f.vx += (dx / d * want - f.vx) * k; f.vy += (dy / d * want - f.vy) * k; f.vz += (dz / d * want - f.vz) * k;
      f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt;
      MAP.wall().clear(f, 0.03);
      { const low = aboveSand(f, K); if (f.y < low) { f.y = low; f.vy = Math.max(f.vy, 0); } }      // the sand rises under them on a slope
      const v = Math.hypot(f.vx, f.vz);
      // moving: nose first. hanging in the water: nose into the current, like the rest of the cloud
      const nx = v > 0.045 ? f.vx / v : h.cur, nz = v > 0.045 ? f.vz / v : 0, t = Math.min(1, dt * (v > 0.045 ? 6 : 1.5));
      f.hx += (nx - f.hx) * t; f.hz += (nz - f.hz) * t;
      f.ph += dt * (5 + v * 60);
      f.vis += ((hiding && d < 0.07 ? 0 : 1) - f.vis) * Math.min(1, dt * 5);
    }

    const calm = env.storm < 0.25;
    const swim = calm && !quiet;
    if (!turtle && now > nextTurtle && calm) { startTurtle(now, ctx.params.has("turtle")); nextTurtle = 1e9; }
    if (turtle) {
      const t = turtle, h = t.h; t.t += dt;
      let tx, tz, ty = -0.38, sp = 0.3, pitch = 0, flap = 0.2;
      if (t.state === "in") {
        // beside the head it has come for; a head on a shelf of the stone it comes at from the open water, not from inside the stone
        tx = h.ledge ? h.x + h.ledge[0] * (h.r + 0.3) : h.x + t.side * (h.r + 0.25); tz = h.ledge ? h.z + h.ledge[1] * (h.r + 0.3) : h.z - 0.15;
        { const dd = Math.hypot(tx - t.x, tz - t.z); if (t.best === undefined || dd < t.best - 0.05) { t.best = dd; t.since = t.t; } else if (t.t - t.since > 10) { t.state = "out"; } }      // it cannot get there: it gives up and goes
      }
      if (t.state === "in") { if (Math.hypot(tx - t.x, tz - t.z) < 0.5) ty = h.top + 0.16; if (Math.hypot(tx - t.x, tz - t.z) < 0.12) { t.state = "graze"; t.t = 0; t.len0 = rollOf(SCHED.turtle)(8, 14); } }
      if (t.state === "graze") { tx = t.x; tz = t.z; ty = h.top + 0.12; sp = 0; pitch = 0.3 + 0.06 * Math.sin(now * 2.2); flap = 0.05; if (t.t > t.len0 || !calm) { t.state = "up"; t.t = 0; } }
      if (t.state === "up") { tx = t.x - t.side * 1.6; tz = t.z - 0.3; ty = -0.06; sp = 0.2; pitch = -0.4; if (t.y > -0.085) { t.state = "breath"; t.t = 0; ctx.ring(t.x + t.hx * t.len * 0.45, t.z + t.hz * t.len * 0.45, 0.5); } }
      if (t.state === "breath") { tx = t.x - t.side; tz = t.z; ty = -0.06; sp = 0.08; pitch = -0.25; flap = 0.06; if (t.t > 2.4) { t.state = "out"; ctx.ring(t.x + t.hx * t.len * 0.45, t.z + t.hz * t.len * 0.45, 0.3); } }
      if (t.state === "out") { tx = t.from[0]; tz = t.from[1]; ty = -0.7; sp = 0.32; pitch = t.y > -0.3 ? 0.25 : 0; }
      if (now < (t.spur || 0)) { sp *= 1.8; flap = Math.max(flap, 0.3); }            // touched: a few hard strokes
      const dx = tx - t.x, dz = tz - t.z, d = Math.hypot(dx, dz) || 1e-3;
      t.speed += (sp - t.speed) * Math.min(1, dt * 0.8);
      if (d > 0.05) { const k = Math.min(1, dt * 0.9); t.hx += (dx / d - t.hx) * k; t.hz += (dz / d - t.hz) * k; const l = Math.hypot(t.hx, t.hz) || 1; t.hx /= l; t.hz /= l; }
      t.vx = t.hx * t.speed; t.vz = t.hz * t.speed; t.x += t.vx * dt; t.z += t.vz * dt;
      if (t.state !== "graze") { if (!giveWay(t, diver, 1.3, t.speed, dt)) t.gave = false; }      // a visitor in its way: round them, unhurried, and on (one who stays right where it meant to graze, it gives up on: the ten seconds above)
      MAP.wall().clear(t, 0.34 * t.len);
      // over whatever grows in its way, in good time; down onto the one head it has come to graze
      const mine = (t.state === "in" && d < 0.6) || t.state === "graze" ? h : null, low = clearOf(t, 0.3 * t.len, 0.1, 1.4, mine);
      t.y += clamp(Math.max(ty, low) - t.y, -0.11 * dt, (t.y < low ? 0.3 : 0.11) * dt);
      t.pitch += (pitch - t.pitch) * Math.min(1, dt * 1.2); t.flap += (flap - t.flap) * Math.min(1, dt * 1.5);
      t.ph += dt * (1.1 + t.speed * 4.2);
      if (t.state === "out" && Math.hypot(t.from[0] - t.x, t.from[1] - t.z) < 1.2) { turtle = null; nextTurtle = now + rollOf(SCHED.turtle)(200, 420); }
    }
    if (!manta && now > nextManta && calm && !env.busy) { startManta(now, ctx.params.has("manta")); nextManta = 1e9; }
    if (manta) {
      const m = manta, st = m.st, R = st.r + 0.8; m.t += dt;
      let tx = st.x, tz = st.z, ty = -0.6, sp = 0.4;
      if (m.state === "in") { if (Math.hypot(st.x - m.x, st.z - m.z) < R + 0.5) { m.state = "clean"; m.a = Math.atan2(m.z - st.z, m.x - st.x); m.left = rollOf(SCHED.manta)(9, 15); } }
      if (m.state === "clean") {
        // as low over the coral as it can go (see lowM below)
        sp = 0.2; ty = -0.5; m.a += m.dir * (sp / R) * dt; m.left -= (sp / R) * dt;
        tx = st.x + Math.cos(m.a + m.dir * 0.6) * R; tz = st.z + Math.sin(m.a + m.dir * 0.6) * R;
        if (m.left < 0 || !calm) m.state = "out";
      }
      if (m.state === "out") { tx = OUT.x - 1; tz = OUT.z; ty = -1.4; }
      if (now < (m.spur || 0)) sp *= 1.8;                                            // touched: it beats its wings and glides on faster
      steer(m, tx, tz, m.state === "clean" ? 1.2 : 0.6, dt);
      m.speed += (sp - m.speed) * Math.min(1, dt * 0.6);
      m.vx = m.hx * m.speed; m.vz = m.hz * m.speed; m.x += m.vx * dt; m.z += m.vz * dt; MAP.wall().clear(m, 0.8 * m.len);
      const lowM = clearOf(m, 0.8 * m.len, 0.12, 1.8, null);
      m.y += clamp(Math.max(ty, lowM) - m.y, -0.1 * dt, (m.y < lowM ? 0.3 : 0.1) * dt); m.y = Math.max(m.y, MAP.floor(m.x, m.z) + 0.25);
      m.ph += dt * (0.7 + m.speed * 1.4);
      if (m.state === "out" && m.x < OUT.x) { manta = null; nextManta = now + rollOf(SCHED.manta)(480, 900); }
    }
    // Thresher sharks live far down in the dark and come up the wall to the edge of a shoal to be cleaned by its small
    // fish: one or two rise out of the blue, go slowly round and round off the edge a few times, and sink away again.
    // In the sea as it is live there is no wall to come up: there one or two come in from the open sea, deep, go
    // round the blue water off the drop-off where the barracuda turn, and go out the way they came.
    if (!threshers.length && now > nextThresher && calm) {
      const inView = ctx.params.has("thresher"), dir = SCHED.thresher() < 0.5 ? -1 : 1, left = (2.2 + SCHED.thresher() * 1.4) * 6.28;
      for (let k = 0, n = SCHED.thresher() < 0.4 ? 2 : 1; k < n; k++) {
        const t = { hx: 0, hz: 1, len: 1.15 + SCHED.thresher() * 0.25, ph: SCHED.thresher() * 6, a: 0, dir, left, state: "rise", pitch: 0, speed: 0.36 };
        if (SHOAL) Object.assign(t, { x: THRESH.c[0] + THRESH.out[0] * (5 + k * 2), z: THRESH.c[1] + THRESH.out[1] * (5 + k * 2) - 3 - k * 2, y: (inView ? -6 : -15) - k * 3 });
        else Object.assign(t, { x: THRESH.c[0] + THRESH.out[0] * ((inView ? 7 : 17) + k * 2.5), z: THRESH.c[1] + THRESH.out[1] * ((inView ? 7 : 17) + k * 2.5), y: -4.6 - k * 0.5, hx: -THRESH.out[0], hz: -THRESH.out[1], vis: 0 });
        threshers.push(t);
      }
      nextThresher = 1e9;
    }
    for (const t of threshers) {
      const at = (a) => SHOAL ? rimAt(THRESH.an + 0.36 * Math.cos(a), 1.9 + 0.7 * Math.sin(a)) : [THRESH.c[0] + 2.7 * Math.cos(a), THRESH.c[1] + 2.1 * Math.sin(a)];        // a long round that keeps to the line of the edge
      const level = SHOAL ? -2.5 : -3.1;
      let p = at(t.a + t.dir * 0.5), ty = level + 0.25 * Math.sin(now * 0.31 + t.ph);
      if (t.state === "rise") { if (t.y > level - 0.7 && Math.hypot(p[0] - t.x, p[1] - t.z) < 1.2) t.state = "round"; else if (SHOAL && t.y < -6) p = [t.x + t.hx, t.z + t.hz]; }     // up first, then in
      // a thresher is shy of divers. One in its way it goes round, wide; one that it has beside or behind it within a
      // few metres, and it is off with a flick (never a flick towards them)
      const wide = giveWay(t, diver, 2.6, t.speed * (t.go || 1), dt); if (!wide) t.gave = false;
      if (diver && now > (t.wary || 0) && Math.hypot(diver.x - t.x, diver.y - t.y, diver.z - t.z) < 4.5 && (diver.x - t.x) * t.hx + (diver.z - t.z) * t.hz < 1) { t.spur = now + 2; t.wary = now + 10; }
      const fast = now < (t.spur || 0) ? 2.2 : 1; t.go = (t.go || 1) + (fast - (t.go || 1)) * Math.min(1, dt * 2.5);      // touched: a flick of the long tail and it surges
      if (t.state === "round") { const w = t.speed * t.go / 2 * dt; t.a += t.dir * w; t.left -= w; if (t.left < 0 || !calm) t.state = "sink"; }
      if (t.state === "sink") { if (SHOAL) { p = [THRESH.c[0] + THRESH.out[0] * 12, THRESH.c[1] + THRESH.out[1] * 12 + 5]; ty = -20; } else { p = [THRESH.c[0] + THRESH.out[0] * 30, THRESH.c[1] + THRESH.out[1] * 30]; ty = -4.6; } }
      steer(t, p[0], p[1], 0.6, dt);
      const y0 = t.y; t.x += t.hx * t.speed * t.go * dt; t.z += t.hz * t.speed * t.go * dt;
      if (SHOAL) { const d = rimOut(t.x, t.z); if (d < 1.15) { const ox = t.x - RIM.x, oz = t.z - RIM.z, l = Math.hypot(ox, oz); t.x += ox / l * (1.15 - d); t.z += oz / l * (1.15 - d); }     // never in over the wall: its tail needs the room
        // and the tip of that tail, more than a body length behind and swinging in as it turns, is kept off the wall too
        const td = rimOut(t.x - t.hx * t.len * 1.2, t.z - t.hz * t.len * 1.2); if (td < 0.6) { const ox = t.x - RIM.x, oz = t.z - RIM.z, l = Math.hypot(ox, oz); t.x += ox / l * (0.6 - td); t.z += oz / l * (0.6 - td); } }
      else t.vis = clamp((19 - Math.hypot(t.x - THRESH.c[0], t.z - THRESH.c[1])) / 4, 0, 1);                     // out of the far blue and back into it
      t.y += clamp(ty - t.y, -0.3 * dt, 0.4 * dt); t.y = Math.max(t.y, MAP.floor(t.x, t.z) + 0.7);
      t.pitch += (clamp((y0 - t.y) / dt * 1.6, -0.5, 0.5) - t.pitch) * Math.min(1, dt); t.ph += dt * 2.3 * t.go;
    }
    if (threshers.length && threshers.every((t) => t.state === "sink" && (SHOAL ? t.y < -14 : t.vis <= 0))) { threshers.length = 0; nextThresher = now + 200 + SCHED.thresher() * 200; }
    // Batfish. Left alone, three of them hang together in mid water. A diver they cannot leave alone: once the
    // visitor has been under for a few seconds they come over, hang in front of the mask, a little to each side,
    // looking, and go wherever the visitor goes. A ring on the water (a tap, a click) sends them off for a moment;
    // then they are back. When the visitor leaves the water they go home.
    if (!pals.length) for (let k = 0; k < 3; k++) pals.push({ kind: "bat", k, x: PALHOME.x + (k - 1) * 0.5, z: PALHOME.z + (k % 2) * 0.4, y: PALHOME.y, hx: 1, hz: 0, len: KINDS.bat.len * (0.85 + R2() * 0.3), ph: R2() * 6, a: R2() * 6.28, speed: 0, flee: 0, fx: 0, fz: 0 });
    if (diver) { if (!palSince) palSince = now; palLeft = now; } else if (now - palLeft > 4) palSince = 0;
    // They notice after a second and a half, and are with the visitor six seconds after the dive wherever round the
    // island that was: how fast they travel comes from how far they still have to go and the time left (`left`),
    // and is a different thing from the slow drift they hover with once they are there.
    const keen = !!(diver && palSince && now - palSince > 1.5), left = Math.max(0.6, palSince + 6 - now);
    for (const f of pals) {
      const K = KINDS.bat, turn = now * 0.35 + f.a; let tx, ty, tz;
      if (keen) {
        let dx = TREE_AT.x - diver.x, dz = TREE_AT.z - diver.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;      // in front of the visitor is towards the tree
        // touched, it plays: right up to the mask, weaving from side to side in front of it, for a few seconds
        const play = now < (f.play || 0), ahead = play ? 0.9 + 0.22 * f.k : 1.55 + 0.3 * f.k + 0.25 * Math.sin(turn * 0.7), side = play ? 0.55 * Math.sin(now * 2.4 + f.k * 2.1) : (f.k - 1) * 0.5 + 0.3 * Math.sin(turn);
        tx = diver.x + dx * ahead - dz * side; tz = diver.z + dz * ahead + dx * side; ty = diver.y - 0.05 + (play ? 0.12 * Math.sin(now * 3.1 + f.k) : 0.18 * Math.sin(turn * 1.3 + f.k));
        // the visitor's hand (their pointer, or where they last tapped open water): the three of them go to it and
        // stay about it, as they would nose at a diver's fingers
        const to = handAt(diver, dx, dz, 1.15 + 0.12 * f.k, now);
        if (to) { const a = now * 1.7 + f.k * 2.1; const r = f.k ? 0.26 : 0.06; tx = to[0] - dz * r * Math.sin(a); tz = to[2] + dx * r * Math.sin(a); ty = to[1] + 0.4 * r * Math.cos(a * 1.3); f.hand = true; } else f.hand = false;      // one at the fingers, two weaving about them
      } else {
        if (now < (f.play || 0)) f.spun = (f.spun || 0) + dt * 2.2;                    // touched from above the water: a quick turn about its friends
        const at = now * 0.12 + f.a + (f.spun || 0); tx = PALHOME.x + 0.9 * Math.cos(at); tz = PALHOME.z + 0.6 * Math.sin(at); ty = PALHOME.y + 0.15 * Math.sin(turn);
      }
      const fear = scared ? (Math.hypot(f.x - scared[0], f.z - scared[1]) < 0.6 ? [f.x - scared[0], f.z - scared[1]] : [0, 0]) : ctx.fear(f.x, f.z, now), fl = Math.hypot(fear[0], fear[1]);
      if (fl > 0.1) { f.flee = now + 1.2; f.fx = fear[0] / fl; f.fz = fear[1] / fl; }
      const off = now < f.flee; if (off) { tx = f.x + f.fx * 2; tz = f.z + f.fz * 2; }
      const d = Math.hypot(tx - f.x, tz - f.z);
      // The way there. Straight, if the stones are not in the way; if they are, round the island on the visitor's own
      // ring about the tree, the shorter way, and `way` is how far that is.
      let gx = tx, gz = tz, way = d;
      if (!off && d > 1.5 && stonesBetween(f, tx, tz)) {
        const RING = 10, af = Math.atan2(f.z - TREE_AT.z, f.x - TREE_AT.x), rf = Math.hypot(f.x - TREE_AT.x, f.z - TREE_AT.z);
        let da = Math.atan2(tz - TREE_AT.z, tx - TREE_AT.x) - af; da -= Math.round(da / 6.2832) * 6.2832;
        const on = af + Math.sign(da || 1) * Math.min(Math.abs(da), 0.55);
        gx = TREE_AT.x + RING * Math.cos(on); gz = TREE_AT.z + RING * Math.sin(on);
        way = Math.abs(RING - rf) + Math.abs(da) * RING + Math.abs(RING - Math.hypot(tx - TREE_AT.x, tz - TREE_AT.z));
      }
      const hover = Math.min(keen ? 0.85 : now < (f.play || 0) ? 0.7 : 0.22, d * 0.9), want = off ? 1.1 : keen && d > 1 ? Math.min(7, 0.4 + d * 2.2, Math.max(hover, way / left)) : hover;      // fast while far, slow as it comes up to the mask
      f.speed += (want - f.speed) * Math.min(1, dt * (want < f.speed ? 6 : 3));      // quick to slow as it comes up to the mask
      if (d > 0.12) steer(f, gx, gz, off ? 5 : 2.2 + f.speed * 1.5, dt); else if (keen) steer(f, diver.x, diver.z, 1.5, dt);      // there: it turns to look at you
      const under = K.below * f.len + 0.03, cap = -0.2 - 0.45 * f.len, tall = (h) => h.peak + under > cap;
      // the lowest it may swim here and a little ahead: over the sand and over the coral it can pass over (the rest it goes round)
      const need = () => { let y = -9; for (let k = SHOAL ? -2 : 0; k <= 3; k++) { const px = f.x + f.hx * 0.4 * k / 3, pz = f.z + f.hz * 0.4 * k / 3; y = Math.max(y, MAP.floor(px, pz), bitTop(px, pz, 0.12)); for (const h of heads) if (!tall(h) && Math.hypot(h.x - px, h.z - pz) < h.r * 1.15 + 0.1) y = Math.max(y, h.peak); } return Math.max(Math.min(y + under, -0.09), aboveSand(f, K)); };
      f.x += f.hx * f.speed * dt; f.z += f.hz * f.speed * dt;
      // coral that stands too near the surface for a fish this tall to pass over: it goes round it, as it does a stone
      for (const h of heads) { if (!tall(h)) continue; const hx = f.x - h.x, hz = f.z - h.z, hd = Math.hypot(hx, hz) || 1e-3, keep = h.r * 1.15 + 0.3; if (hd < keep) { f.x = h.x + hx / hd * keep; f.z = h.z + hz / hd * keep; } }
      // off the stones: its middle, and its nose and tail too, for a stone's side is not smooth
      const offStones = () => { const W = MAP.wall(); W.clear(f, 0.45); for (const k of [0.5, -0.5]) { const q = { x: f.x + f.hx * f.len * k, y: f.y, z: f.z + f.hz * f.len * k }, qx = q.x, qz = q.z; W.clear(q, 0.15); f.x += q.x - qx; f.z += q.z - qz; } };
      offStones();
      { const rise = keen ? Math.max(0.5, Math.abs(ty - f.y) / left) : 0.5; f.y += clamp(ty - f.y, -rise * dt, rise * dt); }
      f.y = Math.min(cap, Math.max(need(), f.y));                                // never out of the water: what it cannot pass over it has turned from, above
      offStones();                                                               // the stones are wider lower down: clear of them at the depth it has come to
      f.near = keen && d < 0.5; f.ph += dt * (2 + f.speed * 9);
    }
    // garden eels: up out of the sand, all facing the current and swaying; anything big coming near and they are
    // gone down their holes, the nearest first, and they take their time coming back up
    if (window.EXPLORE && EXPLORE.h < 0) big.push({ x: EXPLORE.x, z: EXPLORE.z, reach: diver ? 2.2 + Math.min(1.6, eyeSpeed) : 2.2 });      // a visitor on the move is seen from further off
    for (const r of rays) if (r.state !== "rest") big.push({ x: r.x, z: r.z, reach: 0.8 });
    for (const e of eels) {
      let near = 9; for (const b of big) near = Math.min(near, Math.hypot(b.x - e.x, b.z - e.z) / (b.reach || 1.3));
      const f = ctx.fear(e.x, e.z, now); if (Math.hypot(f[0], f[1]) > 0.1) near = 0;
      if (near < 1 || quiet) e.wait = now + 2 + near * 2 + rollOf(e.D)(2, 6);
      if (e.poked) { e.wait = Math.max(e.wait || 0, now + e.poked); e.poked = 0; }       // touched: down its hole, and its neighbours after it
      e.up = clamp(e.up + (now < e.wait ? -3.5 : 0.12) * dt, 0, 1);
      const sway = 0.35 * Math.sin(now * 0.9 + e.ph) + 0.15 * Math.sin(now * 2.3 + e.ph * 2);
      e.hx = Math.cos(sway); e.hz = Math.sin(sway); e.y = e.fy - e.len * (1 - e.up);
    }
    // the rays: flat on the sand most of the time; now and then one lifts, ripples a little way over the bottom
    // and settles again
    // A ray is a disc with a tail, not a point: the sand under all of it counts (nose, wings, middle, tail), and on
    // the shoal it keeps to the level sand, well inside the lip, where the bottom never rises faster than it can.
    const under = (r, x, z) => { let m = -99; for (const [f, s] of [[0, 0], [0.5, 0], [-0.5, 0], [-1.1, 0], [0, 0.5], [0, -0.5]]) m = Math.max(m, MAP.floor(x + (r.hx * f - r.hz * s) * r.len, z + (r.hz * f + r.hx * s) * r.len)); return m; };
    const level = (x, z) => !SHOAL || rimOut(x, z) < -1.2;
    for (const r of rays) {
      const fy0 = MAP.floor(r.x, r.z);
      if (diver && r.state === "rest" && now > (r.shyAt || 0) && Math.hypot(diver.x - r.x, diver.y - r.y, diver.z - r.z) < 1.5) { r.poked = 1; r.shyAt = now + 9; }      // the visitor right over it: off it goes, as if touched
      if (r.poked && r.state === "rest") r.until = 0;                               // touched: it lifts off the sand in a puff and glides away
      r.poked = 0;
      if (r.state === "rest" && now > r.until && swim) {
        const an = rollOf(r.D)(0, 6.28), d = rollOf(r.D)(0.6, 1.8); r.tx = BAR.x + Math.cos(an) * d; r.tz = BAR.z + Math.sin(an) * d * 0.8; r.state = "glide";
        for (let k = 0; k < 8 && !level(r.tx, r.tz); k++) { r.tx += (RIM.x - r.tx) * 0.2; r.tz += (RIM.z - r.tz) * 0.2; }      // a place off the lip: come in towards the shoal's middle until it is not
      }
      if (r.state === "glide") {
        steer(r, r.tx, r.tz, 1.1, dt);
        if (Math.hypot(r.tx - r.x, r.tz - r.z) < 0.25) { r.state = "rest"; r.until = now + rollOf(r.D)(25, 70); }
      }
      const go = r.state === "glide" ? 1 : 0;
      r.speed += (go * 0.2 - r.speed) * Math.min(1, dt * 0.9); r.flap += (go * 0.05 - r.flap) * Math.min(1, dt * 1.2);
      const nx = r.x + r.hx * r.speed * dt, nz = r.z + r.hz * r.speed * dt;
      if (level(nx, nz) || !level(r.x, r.z)) { r.x = nx; r.z = nz; } else if (r.state === "glide" && !level(r.tx, r.tz)) { r.state = "rest"; r.until = now + rollOf(r.D)(25, 70); }   // never out over the lip; a way there ends here
      r.ph += dt * (1 + r.speed * 22);
      if (SHOAL) { const fy = under(r, r.x, r.z); r.y = Math.max(r.y + clamp(fy + 0.012 + go * 0.07 - r.y, -0.06 * dt, 0.06 * dt), fy + 0.012); }      // on the shoal it can sink only slowly, but the sand rising under any part of it lifts it at once
      else r.y += clamp(fy0 + 0.012 + go * 0.07 - r.y, -0.06 * dt, 0.06 * dt);        // the sea as it is live: on its flat sandbar, by the sand under its middle before it moved, as it always was
    }
    // fusiliers: the ribbon runs the drop-off all day; each fish keeps its own place in it, more or less
    if (stream.length) {
      const N = STREAM.length, at = (q) => { q = ((q % N) + N) % N; const i = q | 0, u = q - i, P = (k) => STREAM[(i + k + N) % N], cr = (j) => 0.5 * (2 * P(0)[j] + (P(1)[j] - P(-1)[j]) * u + (2 * P(-1)[j] - 5 * P(0)[j] + 4 * P(1)[j] - P(2)[j]) * u * u + (3 * P(0)[j] - P(-1)[j] - 3 * P(1)[j] + P(2)[j]) * u * u * u); return [cr(0), cr(1)]; };
      SL.streamAt = (SL.streamAt || 0);
      const a0 = at(SL.streamAt), a1 = at(SL.streamAt + 0.02), per = Math.hypot(a1[0] - a0[0], a1[1] - a0[1]) / 0.02 || 1;
      SL.streamAt += KINDS.fusilier.speed * dt / per;                                    // the same pace on long legs and short
      for (const f of stream) {
        const q = SL.streamAt - f.lag + 0.03 * Math.sin(now * 0.23 + f.ph), a = at(q), b = at(q + 0.03), dx = b[0] - a[0], dz = b[1] - a[1], d = Math.hypot(dx, dz) || 1e-3;
        const off = f.side * 0.3 + 0.08 * Math.sin(now * 0.6 + f.ph * 3), tx = a[0] - dz / d * off, tz = a[1] + dx / d * off;
        const ty = Math.max(Math.min(SL.over(tx, tz, null, 0.1) + 0.12, -0.1), MAP.floor(tx, tz) + 0.3, -0.75 + f.dy + 0.06 * Math.sin(now * 0.4 + f.ph)), k = Math.min(1, dt * 2.2);
        const way = diver ? part(f, tx, ty, tz, dx / d, dz / d, diver, 1.5, dt) : (f.away = 0, null);     // the ribbon opens round the visitor and closes behind them
        const ox = f.x, oz = f.z; f.x += (tx + (way ? way[0] : 0) - f.x) * k; f.z += (tz + (way ? way[2] : 0) - f.z) * k; f.y = Math.max(f.y + (ty + (way ? way[1] : 0) - f.y) * k, aboveSand(f, KINDS.fusilier));
        const v = Math.hypot(f.x - ox, f.z - oz) || 1e-4; if (v > 1e-4) { f.hx += ((f.x - ox) / v - f.hx) * Math.min(1, dt * 5); f.hz += ((f.z - oz) / v - f.hz) * Math.min(1, dt * 5); }
        f.ph += dt * 11; f.vis += ((quiet ? 0 : 1) - f.vis) * Math.min(1, dt * 0.7);
      }
    }
    // barracuda: one slow wheel in the blue, every fish the same way round. Something big coming through opens it.
    let open = 0; for (const b of env.threats) open = Math.max(open, 1 - Math.hypot(b.x - BLUE.x, b.z - BLUE.z) / 4.5);
    SL.wheelOpen = (SL.wheelOpen || 0) + (clamp(open, 0, 1) - (SL.wheelOpen || 0)) * Math.min(1, dt * 0.5);
    for (const f of wheel) {
      const r = f.r * (1 + 0.9 * SL.wheelOpen) + 0.12 * Math.sin(now * 0.2 + f.ph);
      f.a += (KINDS.barracuda.speed * f.rate / r) * dt;
      // A visitor at the wheel: there is no room inside so small a ring, so each fish swings out round the outside of
      // them as it comes by (its circle grows to pass `room` beyond the visitor) and eases back in after. Its nose goes
      // where it is going, not where the plain circle would have had it.
      let out = 0;
      if (diver && Math.abs(f.y - diver.y) < 1.6) {
        const room = 1.2, ex = diver.x - BLUE.x, ez = (diver.z - BLUE.z) / 0.85, rd = Math.hypot(ex, ez), da = f.a - Math.atan2(ez, ex), sin = Math.sin(da), cos = Math.cos(da), under = room * room - rd * rd * sin * sin;
        if (under > 0) { const far = rd * cos + Math.sqrt(under), near = rd * cos - Math.sqrt(under); if (r > near && r < far) out = far - r; }
      }
      f.away = (f.away || 0) + (out - (f.away || 0)) * Math.min(1, dt * (out > (f.away || 0) ? 6 : 1.5));
      const R = r + f.away, wx = f.x, wz = f.z;
      f.x = BLUE.x + Math.cos(f.a) * R; f.z = BLUE.z + Math.sin(f.a) * R * 0.85;
      if (f.away > 0.01 && f.was) { const mx = f.x - wx, mz = f.z - wz, m = Math.hypot(mx, mz); if (m > 1e-5) { f.hx += (mx / m - f.hx) * Math.min(1, dt * 6); f.hz += (mz / m - f.hz) * Math.min(1, dt * 6); } }
      else { f.hx = -Math.sin(f.a); f.hz = Math.cos(f.a) * 0.85; }
      f.was = true;
      const l = Math.hypot(f.hx, f.hz); f.hx /= l; f.hz /= l; f.ph += dt * 3.2; f.y = Math.max(f.y0, aboveSand(f, KINDS.barracuda), MAP.floor(f.x, f.z) + 0.3, Math.min(SL.over(f.x, f.z, null, 0.25) + 0.1, -0.1));
    }
    // pilot fish keep station under the whale shark's head for as long as it is here
    const w = env.whale;
    for (const f of pilots) {
      if (w) {
        const sp = Math.hypot(w.vx, w.vz) || 1, hx = w.vx / sp, hz = w.vz / sp, fw = f.f + 0.012 * Math.sin(now * 0.7 + f.ph), sd = f.s + 0.01 * Math.sin(now * 1.1 + f.ph * 2);
        f.x = w.x + (hx * fw - hz * sd) * w.len; f.z = w.z + (hz * fw + hx * sd) * w.len; f.y = (w.depth || -0.445) - f.d * w.len * 0.55 - 0.1;
        f.hx = hx; f.hz = hz; f.ph += dt * 8;
      }
      f.vis += ((w ? 1 : 0) - f.vis) * Math.min(1, dt * 1.5);
    }
    // moon jellies: only at night, a loose drift of them just under the surface
    const wantJ = env.night > 0.55 && calm ? (small ? 4 : 6) : 0;
    const wantJ2 = wantJ * 2;                                                         // as many again out over the deep water
    while (jellies.length < wantJ2) { const rand = rollOf(SCHED.jelly), out = jellies.length >= wantJ, z = out ? BLUE.z + rand(-4, 4) : rand(2.3, 5), a = rand(0, 6.28), lo = out ? -1.3 : -0.5;
      jellies.push({ x: out ? BLUE.x + rand(-3.5, 2.5) : rand(-1, 1) * 0.5 * A * F * z * 0.85, z, lo, y: rand(lo + 0.08, -0.2), len: rand(0.28, 0.44), ph: rand(0, 6.28), rate: rand(1.5, 2.1), hx: Math.cos(a), hz: Math.sin(a), vis: 0, dx: rand(-0.02, 0.02) }); }
    for (let i = jellies.length - 1; i >= 0; i--) {
      const j = jellies[i]; j.ph += dt * j.rate; MAP.wall().clear(j, 0.5 * j.len);
      const push = Math.pow(0.5 + 0.5 * Math.sin(j.ph - 0.6), 3);                   // each squeeze lifts it a little; then it sinks back
      j.y = clamp(j.y + (push * 0.03 - 0.0095) * dt, j.lo, -0.16); j.x += j.dx * dt;
      j.vis += ((wantJ2 ? 1 : 0) - j.vis) * Math.min(1, dt * 0.4);
      if (!wantJ2 && j.vis < 0.02) jellies.splice(i, 1);
    }
    // Last of all, with everyone where they have got to and facing the way they now face: no part of a body in a stone.
    // A swimmer is as long as it is drawn (nose and tail half a length from its middle), so its ends are kept out too.
    { const W = MAP.wall(), p = { x: 0, y: 0, z: 0 };
      const out = (a, half, room) => { for (let pass = 0; pass < 2; pass++) for (const k of [0, 1, -1, 0.5, -0.5]) {
        p.x = a.x + a.hx * half * k; p.z = a.z + a.hz * half * k; p.y = a.y;
        const x = p.x, z = p.z; if (W.clear(p, room)) { a.x += p.x - x; a.z += p.z - z; } } };
      for (const f of locals) out(f, 0.5 * f.len, f.roam ? 0.08 : 0.03);
      for (const f of stream) out(f, 0.5 * f.len, 0.03);
      for (const f of wheel) out(f, 0.5 * f.len, 0.04);
      for (const r of rays) out(r, 0.5 * r.len, 0.3 * r.len);
      for (const j of jellies) out(j, 0, 0.5 * j.len);
      if (turtle) out(turtle, 0.5 * turtle.len, 0.34 * turtle.len);
      if (manta) out(manta, 0.5 * manta.len, 0.8 * manta.len);
    }
    SL.night = env.night;
  };

  // ---------- drawing ----------
  // A photograph for an animal's skin: fetched, and handed to the graphics card when it has come. The page shares
  // this context with other layers, so how pictures are unpacked is put back as it was found.
  let photos = {};
  function photo(name, src, Img = Image, tiled = false) {
    const img = new Img(), mine = gl;
    img.onload = () => {
      if (gl !== mine || (gl.isContextLost && gl.isContextLost())) return;
      const flip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL), pre = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL), was = gl.getParameter(gl.ACTIVE_TEXTURE);
      let t = null, ok = false, held;
      try {
        for (let i = 0; i < 8 && gl.getError() !== gl.NO_ERROR; i++) { /* older errors are not this upload's */ }
        gl.activeTexture(gl.TEXTURE7); held = gl.getParameter(gl.TEXTURE_BINDING_2D); t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        if (tiled) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }      // a square, power-of-two picture that repeats
        else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, tiled ? gl.REPEAT : gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, tiled ? gl.REPEAT : gl.CLAMP_TO_EDGE);
        ok = gl.getError() === gl.NO_ERROR;          // the card may refuse a picture without throwing (out of memory)
      } catch (err) { ok = false; }
      finally {
        // whatever happened, the page's other layers find the unpacking and the active unit as they left them
        try { if (held !== undefined) { gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, held); } gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pre); gl.activeTexture(was); } catch (err) { /* a lost context: nothing to put back */ }
      }
      if (ok) photos[name] = t;                      // only a picture that is really there is drawn; without it the drawn fish stays
      else if (t) try { gl.deleteTexture(t); } catch (err) { /* lost */ }
    };
    img.src = src;
  }
  function bind(m) {
    gl.bindBuffer(gl.ARRAY_BUFFER, m.f);
    gl.vertexAttribPointer(U.aP, 3, gl.FLOAT, false, 32, 0); gl.vertexAttribPointer(U.aN, 3, gl.FLOAT, false, 32, 12); gl.vertexAttribPointer(U.aW, 2, gl.FLOAT, false, 32, 24);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.c); gl.vertexAttribPointer(U.aC, 4, gl.UNSIGNED_BYTE, true, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.i);
  }
  function begin(light) {
    gl.useProgram(prog);
    [U.aP, U.aN, U.aC, U.aW].forEach((a) => gl.enableVertexAttribArray(a));
    EXPLORE.set(gl, U); gl.uniform1f(U.T, T); gl.uniform3fv(U.LIGHT, light); gl.uniform4f(U.WCOL, 0.13, 0.33, 0.37, 1.25);
    gl.uniform4f(U.K, 0, 0, 0, 0); gl.uniform4f(U.SHAD, 0, 0, 0, 0); gl.uniform1f(U.GLOW, 0); gl.uniform1f(U.FADE, fade); gl.uniform1f(U.CLIP, -99); gl.uniform1f(U.PHOTO, 0); wasPhoto = false; gl.uniform1f(U.SKIN, 0);
  }
  function end() { [U.aP, U.aN, U.aC, U.aW].forEach((a) => gl.disableVertexAttribArray(a)); gl.depthMask(true); gl.disable(gl.DEPTH_TEST); }
  // how far ahead of the eye something is, or -1 when it is out of the picture (behind us, off to a side, too far to see)
  function ahead(a, r, far) {
    const e = EXPLORE.toEye(a.x, a.z, a.y || 0);
    return e[1] < -r || e[1] > far || Math.abs(e[0]) > (Math.max(e[1], 0) + r) * 0.5 * A * F + r ? -1 : Math.max(e[1], 0);
  }
  // Every swimming animal there is to draw: itself, its model, how it bends and moves, its shadow, and how far off it is
  // still drawn. Drawing and touching both go by this list, so nothing can be touched that is not drawn.
  const FAR_EEL = 16;
  let posed = [];
  function cast() {
    const all = [], add = (a, name, bend, anim, sh, far) => all.push([a, name, bend, anim, sh, far]);
    for (const f of locals) add(f, f.kind, KINDS[f.kind].bend, [0, 0, 0, f.pitch || 0], f.roam ? 0.7 : 0, f.roam ? 22 : 14);   // a small fish far off is less than a dot
    for (const f of stream) add(f, f.kind, KINDS.fusilier.bend, [0, 0, 0, 0], 0, 18);
    for (const f of wheel) add(f, f.kind, KINDS.barracuda.bend, [0, 0, 0, 0], 0, 26);
    for (const f of pilots) add(f, f.kind, KINDS.pilot.bend, [0, 0, 0, 0], 0, 22);
    for (const r of rays) add(r, "ray", 0, [r.flap, r.ph, 0, 0], 1, 26);
    if (turtle) add(turtle, "turtle", 0, [turtle.flap, turtle.ph, 0, turtle.pitch], 1, 30);
    if (manta) add(manta, "manta", 0, [0.17, manta.ph, 0, 0], 1, 30);
    for (const t of threshers) add(t, "thresher", 0.05, [0, 0, 0, t.pitch], 0, 45);
    for (const f of pals) add(f, "bat", KINDS.bat.bend, [0, 0, 0, 0], 0.7, 30);
    for (const e of posed) add(e, e.name, e.bend || 0, e.anim || [0, 0, 0, 0], 0, 60);      // set out to be looked at (debug().pose)
    return all;
  }
  // How much of something at height y shows when looked at from eye height h: all of it under water; from the air it
  // fades with its depth. The shader's own sum for `seen` (VERT above), for the animals.
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const shows = (y, h) => { const deep = SHOAL ? Math.exp(0.2 * Math.min(y, 0)) * sstep(-13, -5, y) : Math.exp(0.38 * Math.min(y, 0)) * sstep(-5.4, -3, y), air = sstep(0.05, 0.4, h); return 1 + (deep - 1) * air; };
  // Is the way from the eye to a point clear of the stones, all of it, right up to the point?
  function clearSight(E, o) {
    const W = MAP.wall(), n = Math.max(8, Math.ceil(Math.hypot(o.x - E.x, o.y - E.h, o.z - E.z) / 0.12));
    for (let k = 1; k <= n; k++) {
      const t = k / n, x = E.x + (o.x - E.x) * t, hy = E.h + (o.y - E.h) * t, z = E.z + (o.z - E.z) * t;
      if (hy > 1) continue;                                                         // well above the water: over the stones' feet, and the page's own picture decides
      const y = Math.min(-0.05, hy);
      for (let i = 0; i < W.stones.length; i++) { const S = W.stones[i]; if (Math.hypot(x - S.cx, z - S.cz) < W.radius(i, Math.atan2(z - S.cz, x - S.cx), y)) return false; }
    }
    return true;
  }
  let wasPhoto = false;
  function body(a, name, bend, anim, shadow, look) {
    const tex = meshes[name + "Photo"] ? photos[name] : null, m = tex ? meshes[name + "Photo"] : meshes[name], len = a.len * (a.vis === undefined ? 1 : a.vis);
    if (len < 0.01) return;
    bind(m);
    if (tex) { gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, tex); gl.activeTexture(gl.TEXTURE0); gl.uniform1i(U.TEX, 7); gl.uniform1f(U.PHOTO, 1); wasPhoto = true; }
    else if (wasPhoto) { gl.uniform1f(U.PHOTO, 0); wasPhoto = false; }
    gl.uniform4f(U.POS, a.x, a.z, a.hx, a.hz); gl.uniform4f(U.BODY, len, a.ph, bend, a.y); gl.uniform4f(U.ANIM, anim[0], anim[1], anim[2], anim[3]);
    if (shadow) {
      // a shadow only from something near the bottom; from higher up it is lost in the water
      const fy = MAP.floor(a.x, a.z), k = shadow * clamp(1.6 - (a.y - fy) * 1.6, 0, 1); if (k < 0.02) return;
      gl.uniform4f(U.SHAD, look[0] * 0.35, look[1] * 0.35, 1, fy); gl.uniform4f(U.K, 0.02, 0.07, 0.09, look[2] * k);
    } else { gl.uniform4f(U.SHAD, 0, 0, 0, 0); gl.uniform4f(U.K, 0, 0, 0, 0); }
    gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0);
  }
  // the coral: first, so everything that swims is in front of it or behind it as it should be. Furthest first, since
  // each head's foot fades into the sand; and only what is in the picture.
  SL.drawReef = function (light) {
    if (!SL.ready) return;
    begin(light); gl.uniform1f(U.MODE, 0);
    if (photos.coralSkin) { gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, photos.coralSkin); gl.activeTexture(gl.TEXTURE0); gl.uniform1i(U.GRAIN, 6); }
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    const seen = [];
    for (const h of heads.concat(lawns)) { h.ez = ahead(h, h.r * 2, SHOAL ? 70 : 30); if (h.ez >= 0) seen.push(h); }
    seen.sort((p, q) => q.ez - p.ez);
    // The skin is coral's alone. Each batch says what it is made of when it is built (skin: true for the coral heads,
    // the crust, the stones' feet, the wall and the coral on the sand); anything that does not say so (sea stars, clams
    // and anemones, the seagrass, whatever comes later) is drawn plain.
    let skin = 0;
    for (const h of seen) { const want = photos.coralSkin && h.skin ? 1 : 0; if (want !== skin) gl.uniform1f(U.SKIN, (skin = want));
      if (!h.t0) h.t0 = T; gl.uniform1f(U.FADE, fade * clamp((T - h.t0) / 2.5, 0, 1)); bind(h.buf); gl.drawElements(gl.TRIANGLES, h.buf.n, gl.UNSIGNED_SHORT, 0); }
    end();
  };
  SL.drawLife = function (light, look) {
    if (!SL.ready) return;
    begin(light); gl.uniform1f(U.MODE, 1);
    const all = cast().filter(([a, , , , , far]) => ahead(a, a.len, far) >= 0);
    if (look[2] > 0.01) for (const [a, name, bend, anim, sh] of all) if (sh) body(a, name, bend, anim, sh, look);
    gl.enable(gl.DEPTH_TEST);
    for (const [a, name, bend, anim] of all) body(a, name, bend, anim, 0, look);
    for (const e of eels) if (e.up > 0.01 && ahead(e, 0.3, FAR_EEL) >= 0) { gl.uniform1f(U.CLIP, e.fy); body(e, "eel", 0, [0, 0, 0, 0], 0, look); }
    gl.uniform1f(U.CLIP, -99);
    // jellies last: you can see through them
    if (jellies.length) {
      gl.depthMask(false); gl.uniform1f(U.GLOW, 1.1);
      for (const j of jellies) j.ez = ahead(j, j.len, 26);
      for (const j of jellies.filter((q) => q.ez >= 0).sort((p, q) => q.ez - p.ez)) body({ x: j.x, z: j.z, y: j.y, hx: j.hx, hz: j.hz, len: j.len, vis: j.vis, ph: 0 }, "jelly", 0, [0, j.ph, 0.34, 0], 0, look);
    }
    end();
  };
  // the soft light each jelly gives off, for the page's phosphorescence layer: [x, z, size, brightness]
  SL.lights = function () { return jellies.map((j) => [j.x, j.z, j.len, j.vis * (0.55 + 0.25 * Math.sin(j.ph))]); };
  SL.show = function (what, now) { if (what === "turtle" && !turtle) startTurtle(now, true); if (what === "manta" && !manta) startManta(now, true); };
  // The visitor touches an animal: a tap or a click that is not a drag (index.html decides that, and that it is not
  // the tree, a star or the moon). px, py: where on the screen; toScreen(u, v): the frame to the screen, as the page
  // lays it out; reach: how near in pixels counts for a small animal (a finger is wide). The animal nearest the eye
  // under the pointer answers, each as its kind does; one behind a stone cannot be touched. Returns what was touched
  // ({ kind, x, y, z }) or null. Nothing here rolls dice, so a touch changes no one else's day.
  // The visitor's hand. index.html tells of a mouse that moves over the sea (px, py on the screen, toScreen as for
  // touch), and of one that has left, is dragging the view or is over a button or a card (no arguments): a mouse
  // that lies still over the sea is still a hand held out, for as long as it lies there. A tap on open water under
  // the sea counts as a hand held out there for five seconds (SL.touch). Only the batfish answer, and only under
  // water once they have come over.
  SL.hand = function (px, py, toScreen) { hover = px === undefined || px === null ? null : { px, py, toScreen }; };
  // The two are kept apart, the mouse that lies over the sea and the tap with its five seconds, and which of them is
  // the hand is asked at each step: a tap takes over while it lasts and then the mouse, if it is still there, is the
  // hand again. Neither can take the other's lifetime.
  const handNow = (now) => (tapped && now <= tapped.until ? tapped : hover);
  // where in the water the hand is, `ahead` in front of the visitor (who looks along dx, dz): the place whose picture
  // on the screen is under the pointer, no further aside than the batfish would swim; null if there is no hand
  function handAt(diver, dx, dz, ahead, now) {
    const E = window.EXPLORE, hand = handNow(now); if (!hand || !E || !E.pointAt) return null;
    const B = [diver.x + dx * ahead, diver.y, diver.z + dz * ahead], S = (x, y, z) => { const p = E.pointAt(x, y, z); return p && hand.toScreen(p[0], p[1]); };
    // the picture is not quite even across the screen, so: three steps, each from where the last one came to
    let a = 0, b = 0;
    for (let k = 0; k < 3; k++) {
      const P = [B[0] - dz * a, B[1] + b, B[2] + dx * a], s0 = S(P[0], P[1], P[2]), sr = S(P[0] - dz * 0.2, P[1], P[2] + dx * 0.2), su = S(P[0], P[1] + 0.2, P[2]); if (!s0 || !sr || !su) return k ? [P[0], Math.min(P[1], -0.35), P[2]] : null;
      const ax = sr[0] - s0[0], ay = sr[1] - s0[1], bx = su[0] - s0[0], by = su[1] - s0[1], det = ax * by - ay * bx; if (Math.abs(det) < 1e-6) break;
      const hx = hand.px - s0[0], hy = hand.py - s0[1];
      a = clamp(a + (hx * by - hy * bx) / det * 0.2, -1.5, 1.5); b = clamp(b + (ax * hy - ay * hx) / det * 0.2, -0.8, 0.6);
    }
    return [B[0] - dz * a, Math.min(B[1] + b, -0.35), B[2] + dx * a];
  }
  SL.touch = function (px, py, toScreen, reach) {
    const E = window.EXPLORE; if (!E || !E.pointAt || !E.toEye) return null;
    reach = reach || 22;
    const now = clockNow, TOUCHY = { ray: "ray", turtle: "turtle", manta: "manta", thresher: "thresher", bat: "bat" }, hits = [];
    const size = { ray: 1, turtle: 1, manta: 1.6, thresher: 2, bat: 1 };
    // what is drawn, and is of a kind that answers (the far schools of open water do not)
    const list = cast().filter(([a, name, , , , far]) => (TOUCHY[name] || locals.includes(a)) && a.len * (a.vis === undefined ? 1 : a.vis) >= 0.01 && ahead(a, a.len, far) >= 0)
      .map(([a, name]) => [a, TOUCHY[name] || (name === "clown" ? "clown" : "reef"), a.len * (size[name] || 1) * (a.vis === undefined ? 1 : a.vis)]);
    for (const e of eels) if (e.up > 0.3 && ahead(e, 0.3, FAR_EEL) >= 0) list.push([e, "eel", e.len * e.up]);
    for (const [o, kind, len] of list) {
      if ((kind === "reef" || kind === "clown") && o.vis < 0.4) continue;           // gone into its coral
      if (shows(o.y, E.h) < 0.15) continue;                                         // from the air, too deep to be seen
      const p = E.pointAt(o.x, o.y, o.z); if (!p) continue;
      const q = E.pointAt(o.x, o.y + len * 0.5, o.z), s = toScreen(p[0], p[1]), t = q && toScreen(q[0], q[1]), big = t ? Math.hypot(t[0] - s[0], t[1] - s[1]) : 0;
      if (Math.hypot(px - s[0], py - s[1]) <= Math.max(reach, big)) hits.push({ o, kind, b: p[2] });
    }
    hits.sort((a, b) => a.b - b.b);
    const best = hits.find((h) => clearSight(E, h.o));                              // the nearest one that no stone hides
    if (!best) { if (E.h < -0.25) tapped = { px, py, toScreen, until: now + 5 }; return null; }      // open water, under the sea: a hand held out there
    const o = best.o, kind = best.kind;
    if (kind === "reef") { for (const f of locals) if (f.h === o.h && !f.roam) { f.fearAt = now + (f === o ? 0 : 0.15); f.fearUntil = now + 3.5; } if (o.roam && o.until) o.until = now; }      // the whole head's fish are gone into the coral; a parrotfish moves on
    else if (kind === "clown") { for (const f of locals) if (f.h === o.h) { f.fearAt = now; f.fearUntil = now + 1.1; f.tease = now + 9; } }      // into the anemone, and then out at you
    else if (kind === "bat") { for (const f of pals) f.play = now + 6; }
    else if (kind === "eel") { for (const e of eels) { const d = Math.hypot(e.x - o.x, e.z - o.z); if (d < 1.2) e.poked = 5 + d * 3; } }
    else if (kind === "ray") o.poked = 1;
    else if (kind === "turtle") { if (o.state === "graze") { o.state = "up"; o.t = 0; } else o.spur = now + 2.5; }      // grazing, it looks up and goes for a breath
    else o.spur = now + (kind === "manta" ? 3 : 2);
    return { kind, x: o.x, y: o.y, z: o.z };
  };
  let eyeWas = null, eyeSpeed = 0, hover = null, tapped = null;      // the visitor: where their eye was a step ago, how fast it moves; where their pointer is (SL.hand)
  let scared = null;                                  // tests: a ring on the water here, as the page's ctx.fear would tell of one
  SL.debug = () => ({ pose(list) { posed = list || []; }, scare(x, z) { scared = x === undefined ? null : [x, z]; }, get shader() { return VERT(); }, frag: FRAG, lawns, kinds: KINDS, meshes, batPhotoMesh, photoMesh, PHOTOS, flatMesh, FLAT, photo, get photos() { return Object.keys(photos); }, bits, get eyeSpeed() { return eyeSpeed; }, get hand() { return handNow(clockNow); }, get hover() { return hover; }, batMesh, heads, lawns, spots, threshers, pals, locals, jellies, eels, rays, stream, wheel, pilots, get turtle() { return turtle; }, get manta() { return manta; } });
})();
