// The island's sea life, run without a browser: nothing may swim through coral or under the sand.
// The same sea every run: the page's own random numbers are replaced by a fixed sequence.
import { test } from "./sea-part.mjs";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

// The stones as the page has them: world.js's own distance to their surface, cut out of it and run here (it needs no
// browser up to the point where the model's triangles are made).
function stoneDist() {
  const src = readFileSync(new URL("../public/island/world.js", import.meta.url), "utf8");
  const from = src.indexOf("const FORM = {"), to = src.indexOf("const S = .08, X0");
  assert.ok(from > 0 && to > from, "world.js still builds the stones the way this test cuts them out");
  const body = src.slice(from, to).replace(/^.*window\.SEALIFE && FORM\.channel.*$/m, "");
  return new Function(`const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, mix = (a, b, k) => a + (b - a) * k;
    const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
    function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
    ${body} return FORM.dist; }`)();
}
let DIST = null;

function sea(seed, query = "deep", real = false, card = (g) => g) {
  let s = seed >>> 0;
  const random = Math.random;
  Math.random = () => (s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296;
  const noop = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : noop), apply: () => noop });
  const gl = new Proxy({}, { get: (t, k) => (k === "getShaderParameter" || k === "getProgramParameter" ? () => true : typeof k === "string" && k === k.toUpperCase() ? 1 : () => noop) });
  const window = { addEventListener() {}, EXPLORE: { GLSL: "", h: 1, x: 0, z: 0 }, location: { search: "?" + query } };
  new Function("window", "document", "EXPLORE", "setTimeout", readFileSync(new URL("../public/island/sea-life.js", import.meta.url), "utf8"))(window, { readyState: "loading" }, window.EXPLORE, () => 0);
  const SL = window.SEALIFE;
  if (real) SL.map.wall(DIST || (DIST = stoneDist()));          // the true stones, before anything is grown on them
  SL.init(card(gl), { HZ: 0.5911, F: 2.2, A: 1928 / 1072, small: false, params: new URLSearchParams(query), fear: () => [0, 0], ring() {} });
  SL.rush();
  return { SL, window, done: () => (Math.random = random) };
}
// the coral heads an animal's middle is over, other than the one it has come to
const under = (SL, a, but) => SL.debug().heads.filter((h) => h !== but && Math.hypot(h.x - a.x, h.z - a.z) < h.r);

for (const [name, query, who, belly] of [["the turtle, coming to graze on the reef flat", "turtle", "turtle", 0.06], ["the turtle, on its way to the meadow", "turtle=grass", "turtle", 0.06], ["the turtle, in from the open sea across the garden", "", "turtle", 0.06], ["the manta ray, coming to be cleaned", "manta", "manta", 0.07]]) {
  test(`${name}, passes over coral and never through it`, () => {
    const { SL, done } = sea(query ? 3 : 7, "deep&" + query);      // 7: a day on which the turtle, unasked, comes for the coral and not the meadow
    let seen = 0, over = 0;
    for (let now = 0.05; now < 400; now += 0.05) {
      SL.step(0.05, now, { night: 0, storm: 0, busy: false, whale: null, threats: [] });
      const a = SL.debug()[who]; if (!a) continue;
      seen++;
      const mine = who === "turtle" && (a.state === "in" || a.state === "graze") ? a.h : null;
      for (const h of under(SL, a, mine)) { over++; assert.ok(a.y - belly * a.len >= h.peak - 0.02, `${who} at ${now.toFixed(1)} s, y ${a.y.toFixed(3)}, is in the coral head at ${h.x.toFixed(2)}, ${h.z.toFixed(2)} (top ${h.peak.toFixed(3)})`); }
      assert.ok(a.y >= SL.map.floor(a.x, a.z), `${who} under the sand at ${now.toFixed(1)} s`);
    }
    done();
    assert.ok(seen > 200, "it came");
    if (query !== "turtle=grass") assert.ok(over > 0, "and its way led over coral");
  });
}

// A fish is a body, not a point: its belly, the fin under it and its tail's lower tip hang below its middle
// (fishMesh in sea-life.js), and the sand may rise under its nose. Its whole footprint is checked, nose to tail.
test("no part of a fish goes into the sand, on the flat or swimming up the drop-off's slope", () => {
  const { SL, done } = sea(3);
  const hangs = (m) => Math.max(1.1 * m.h, m.h + 0.7 * m.dorsal, m.tail);
  let uphill = 0;
  for (let now = 0.05; now < 200; now += 0.05) {
    SL.step(0.05, now, { night: 0, storm: 0, busy: false, whale: null, threats: [] });
    const d = SL.debug();
    for (const f of [...d.locals, ...d.stream, ...d.wheel]) {
      const len = f.len * (f.vis === undefined ? 1 : f.vis); if (len < 0.01) continue;
      let ground = -9;
      for (let k = -4; k <= 4; k++) ground = Math.max(ground, SL.map.floor(f.x + f.hx * len * k / 8, f.z + f.hz * len * k / 8));
      if (ground - SL.map.floor(f.x, f.z) > 0.01) uphill++;
      const lowest = f.y - hangs(d.kinds[f.kind].mesh) * len;
      assert.ok(lowest >= ground - 1e-9, `${f.kind} at ${f.x.toFixed(2)}, ${f.z.toFixed(2)}: its underside is ${(ground - lowest).toFixed(3)} in the sand at ${now.toFixed(2)} s`);
    }
  }
  done();
  assert.ok(uphill > 500, "fish did swim over rising ground");
});

test("the manta ray finishes being cleaned and leaves, in calm water", () => {
  const { SL, done } = sea(3, "deep&manta");
  const states = [];
  for (let now = 0.05; now < 400; now += 0.05) {
    SL.step(0.05, now, { night: 0, storm: 0, busy: false, whale: null, threats: [] });
    const m = SL.debug().manta, st = m ? m.state : "gone";
    if (states[states.length - 1] !== st) states.push(st);
  }
  done();
  assert.deepEqual(states.slice(states.indexOf("in")), ["in", "clean", "out", "gone"]);
});

test("the sea floor is the same in JavaScript and in the shader's formula", () => {
  const { SL, done } = sea(1); done();
  const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // SEALIFE.map.GLSL, by hand
  const edge = (x, z) => { const a = z - 9.8, b = -0.89 * (x + 0.6) + 0.45 * a - 2; return 0.5 * (a + b + Math.sqrt((a - b) * (a - b) + 1)); };
  const hump = (x, z, cx, cz, rx, rz) => Math.exp(-(((x - cx) / rx) ** 2) - ((z - cz) / rz) ** 2);
  const floor = (x, z) => -(5 + 2.5 * sm(2.2, 6.5, edge(x, z)) - 0.6 * hump(x, z, 2.6, 3.6, 2.2, 2) - 1.3 * hump(x, z, -4.3, 4.5, 2.6, 1.8) - 2 * hump(x, z, 1.2, 15.4, 3.2, 2.6));
  for (const k of ["2.2, 6.5", "-.89 * (P.x + .6) + .45 * a - 2.", "seaHump(P, vec2(2.6, 3.6), vec2(2.2, 2.))", "-(5. + 2.5 *", "- .6 * seaBar(P)", "- 1.3 * seaHump(P, vec2(-4.3, 4.5), vec2(2.6, 1.8))", "- 2. * seaHump(P, vec2(1.2, 15.4), vec2(3.2, 2.6))"])
    assert.ok(SL.map.GLSL.includes(k), `the shader still says ${k}`);
  for (let x = -16; x <= 16; x += 1.7) for (let z = -2; z <= 24; z += 1.3) assert.ok(Math.abs(SL.map.floor(x, z) - floor(x, z)) < 1e-9);
});

// ---------- the deep water round the stones ----------
// is this point inside one of the stones' walls, by more than `by`?
const inStone = (SL, p, by = 0) => SL.map.wall().stones.some((S, s) => Math.hypot(p.x - S.cx, p.z - S.cz) < SL.map.wall().radius(s, Math.atan2(p.z - S.cz, p.x - S.cx), p.y) - by);

test("the sand is about 5 down or more all round the stones' feet, and the two stones stand apart on it", () => {
  const { SL, done } = sea(1); done();
  const W = SL.map.wall(), gap = SL.map.gap;
  for (const S of W.stones) for (let i = 0; i < W.N; i += 5) { const [x, , z] = S.at(i, W.M - 1), deep = -SL.map.floor(x, z); assert.ok(deep >= 4.5 && deep <= 10, `sand ${deep.toFixed(2)} down at ${x.toFixed(1)}, ${z.toFixed(1)}`); }
  // the way between them: open from the tide to the sand, never under 1.1 wide, and each stone wider at its foot than at the tide
  for (let j = 0; j < W.M; j++) {
    let left = -99, right = 99;
    for (let i = 0; i < W.N; i++) { left = Math.max(left, W.stones[0].at(i, j)[0]); right = Math.min(right, W.stones[1].at(i, j)[0]); }
    assert.ok(left < gap.x - 0.55 && right > gap.x + 0.55, `the way between the stones is ${(right - left).toFixed(2)} wide at ${W.stones[0].at(0, j)[1].toFixed(2)}`);
  }
  for (let s = 0; s < 2; s++) for (const an of [1.57, 4.71, s ? 0 : 3.14]) assert.ok(W.radius(s, an, -4.9) > W.radius(s, an, -0.4) + 0.4, "a stone spreads towards its foot");
});

test("coral grows on the stones' walls, clear of the way between them, with fish of its own", () => {
  const { SL, done } = sea(1); done();
  const W = SL.map.wall(), d = SL.debug(), shelves = d.heads.filter((h) => h.ledge);
  assert.ok(shelves.length >= 12, "shelves of coral on the walls");
  for (const h of shelves) {
    const s = W.stones.findIndex((S) => Math.abs(Math.hypot(h.x - S.cx, h.z - S.cz) - W.radius(W.stones.indexOf(S), Math.atan2(h.z - S.cz, h.x - S.cx), h.fy)) < h.r);
    assert.ok(s >= 0, `the shelf at ${h.x.toFixed(2)}, ${h.z.toFixed(2)} stands on a wall`);
    assert.ok(h.fy < -0.8 && h.fy > SL.map.floor(h.x, h.z) + 1 && h.peak < -0.2, "between the tide and the sand");
    assert.ok(Math.abs(h.x - SL.map.gap.x) > 1.4 || Math.abs(h.z - 10) > 1.6, "not in the way between the stones");
    assert.ok(d.locals.some((f) => f.h === h), "fish live on it");
  }
});

// A swimmer is a body, not a point: the shader draws its nose half a length ahead of its middle and its tail half a
// length behind (VERT in sea-life.js), so those are checked too, against the stones' true shape (world.js) and, in
// a second sea, against the plain ovals that stand in for them where there is no model.
const ends = (a) => { const len = a.len * (a.vis === undefined ? 1 : a.vis); return [-0.5, -0.25, 0, 0.25, 0.5].map((k) => ({ x: a.x + a.hx * len * k, y: a.y, z: a.z + a.hz * len * k })); };
for (const [real, seed, queries] of [[true, 5, ["", "turtle", "manta"]], [false, 5, ["turtle=grass", "manta"]]]) {
  for (const query of queries) {
    test(`nothing swims through the stones, nose to tail (${real ? "the stones' true shape" : "plain ovals"}, ${query || "no visitor asked for"}): reef fish, parrotfish, fusiliers, barracuda, rays, the turtle and the manta ray`, () => {
      const { SL, done } = sea(seed, "deep&" + query, real);
      assert.equal(!!SL.map.wall().real, real);
      let seen = 0, near = 0;
      for (let now = 0.05; now < 300; now += 0.05) {
        SL.step(0.05, now, { night: 0, storm: 0, busy: false, whale: null, threats: [] });
        const d = SL.debug();
        for (const a of [...d.locals, ...d.stream, ...d.wheel, ...d.rays, d.turtle, d.manta]) {
          if (!a) continue;
          if (a === d.turtle || a === d.manta) seen++;
          for (const p of ends(a)) {
            if (inStone(SL, p, -0.1)) near++;
            if (inStone(SL, p, 0.005)) assert.fail(`${a.kind || (a === d.turtle ? "turtle" : a === d.manta ? "manta" : "ray")} (middle ${a.x.toFixed(3)}, ${a.y.toFixed(3)}, ${a.z.toFixed(3)}) has a part of it inside a stone at ${p.x.toFixed(3)}, ${p.z.toFixed(3)}, ${now.toFixed(2)} s (${query || "no visitor asked for"})`);
          }
        }
      }
      done();
      if (query) assert.ok(seen > 200, "the visitor came");
      assert.ok(near > 1000, "and fish did swim right up against the walls");
    });
  }
}

test("dolphins go through between the stones, one behind the other; the whale shark goes right round the island", () => {
  const { SL, done } = sea(2, "deep&dolphins=gap");
  const pod = [0, 1, 2].map(() => ({ vx: 1, vz: 0 }));
  SL.spawn("dolphins", pod, false);
  const through = new Set();
  for (let t = 0; t < 200 && pod.length; t += 0.05) for (const d of [...pod]) {
    if (!SL.drive(d, 0.05)) { pod.splice(pod.indexOf(d), 1); continue; }
    assert.ok(!inStone(SL, { x: d.x, y: -0.3, z: d.z }, -0.25), `a dolphin touches a stone at ${d.x.toFixed(2)}, ${d.z.toFixed(2)}`);
    if (Math.abs(d.z - 10) < 0.5 && Math.abs(d.x - SL.map.gap.x) < 0.3) through.add(d);
    for (const o of pod) if (o !== d && Math.abs(d.z - 10) < 3) assert.ok(Math.hypot(o.x - d.x, o.z - d.z) > 1.2, "single file in the narrows");
  }
  assert.equal(through.size, 3, "every one of the pod went through");
  assert.equal(pod.length, 0, "and they went on their way");
  // the pod's other way, round the outside, keeps off the stones too
  const { SL: S2, done: done2 } = sea(4, "deep&dolphins=round");
  for (let run = 0; run < 6; run++) {
    const round = [0, 1, 2, 3].map(() => ({ vx: 1, vz: 0 })); S2.spawn("dolphins", round, false);
    for (let t = 0; t < 120; t += 0.05) for (const d of round) if (S2.drive(d, 0.05)) assert.ok(!inStone(S2, { x: d.x, y: -0.3, z: d.z }, -0.2), `a dolphin going round touches a stone at ${d.x.toFixed(2)}, ${d.z.toFixed(2)}`);
  }
  done2();
  const whale = { len: 4.6 }, been = new Set();
  SL.spawn("whale", whale, false);
  for (let t = 0; t < 900 && SL.drive(whale, 0.05); t += 0.05) {
    for (const k of [-0.5, 0, 0.5]) assert.ok(!inStone(SL, { x: whale.x + whale.hx * whale.len * k, y: -0.45, z: whale.z + whale.hz * whale.len * k }, -0.3), `the whale shark touches a stone at ${whale.x.toFixed(2)}, ${whale.z.toFixed(2)}`);
    been.add((Math.round(Math.atan2(whale.z - 10, whale.x + 0.4) / (Math.PI / 4)) + 8) % 8);
  }
  done();
  assert.equal(been.size, 8, "it was seen from every side of the island");
});

// The rays of the sea as it is live lie ON the sand: the shoal's rule (lifted by the highest sand under nose, wings
// and tail) must not reach them, or a resting ray hovers (review of PR 130). Their height follows the old rule
// exactly: towards the sand under their middle before the step, 0.012 over it at rest and 0.082 gliding, at most 0.06 a second.
test("without ?shoal a ray rests on the sand and glides just over it, by the rule it always had", () => {
  const { SL, done } = sea(3, "deep", true);
  const rays = SL.debug().rays, was = rays.map((r) => ({ y: r.y }));
  assert.ok(rays.length > 0, "there are rays on the sandbar");
  let rest = 0, glide = 0;
  for (let now = 0.05; now < 200; now += 0.05) {
    const before = rays.map((r) => SL.map.floor(r.x, r.z));
    SL.step(0.05, now, { night: 0, storm: 0, busy: false, whale: null, threats: [] });
    rays.forEach((r, k) => {
      const go = r.state === "glide" ? 1 : 0, want = was[k].y + Math.max(-0.003, Math.min(0.003, before[k] + 0.012 + go * 0.07 - was[k].y));
      assert.ok(Math.abs(r.y - want) < 1e-9, `ray ${k} at ${now.toFixed(2)} s is at ${r.y.toFixed(4)}, the rule says ${want.toFixed(4)}`);
      was[k].y = r.y;
      if (now > 20 && !go && r.speed < 0.01) { rest++; assert.ok(Math.abs(r.y - SL.map.floor(r.x, r.z) - 0.012) < 0.02, `ray ${k}, at rest at ${now.toFixed(2)} s, hangs ${(r.y - SL.map.floor(r.x, r.z)).toFixed(3)} over the sand`); }
      if (go) glide++;
    });
  }
  done();
  assert.ok(rest > 500 && glide > 100, `rays were seen resting (${rest}) and gliding (${glide})`);
});

// ---------- the shoal: the sea a visitor gets since issue 164; the sea above is behind ?deep ----------
test("with no word in the address the stones stand on a shoal whose edge falls into water with no bottom; ?deep gives the sea above", () => {
  { const { SL, done } = sea(1, "deep"); done(); assert.equal(SL.map.shoal, false, "?deep is the deep sand sea"); assert.ok(SL.map.floor(0, 0) < -4.5 && SL.map.floor(0, 0) > -8); }
  { const { SL, done } = sea(1, "shoal"); done(); assert.equal(SL.map.shoal, true, "?shoal, the experiment's old link, is still the shoal"); }
  { const { SL, done } = sea(1, "deep&shoal"); done(); assert.equal(SL.map.shoal, true, "asked for both, it is the shoal"); }
  const { SL, done } = sea(1, ""); done();
  assert.ok(SL.map.floor(-0.2, 6) > -1.9, `with ?shoal the sand in front of the stones is under 2 down, not ${SL.map.floor(-0.2, 6).toFixed(2)}`);
  assert.ok(SL.map.floor(0, -12) < -55, `and far out there is no bottom, not sand at ${SL.map.floor(0, -12).toFixed(2)}`);
  assert.equal(SL.map.shoal, true, "the map says it is the shoal");
  assert.ok(SL.map.rim && typeof SL.map.rim.out === "function", "and tells where its edge is (map.rim)");
  const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // SEALIFE.map.GLSL, by hand
  const rim = (x, z) => { const ex = (x + 0.2) / 9.8, ez = (z - 10.2) / 7.8, an = Math.atan2(ez, ex + 0.0001); return (Math.hypot(ex, ez) - 1) * 8.5 + 0.5 * Math.sin(an * 3 + 1) + 0.3 * Math.sin(an * 7 + 2) + 0.22 * Math.sin(an * 13 + 4) + 0.14 * Math.sin(an * 23 + 0.5); };
  const drops = (an, d, sp) => { const a = 0.5 * Math.sin(an * 5 + 0.3) * Math.sin(an * 2 + 1) + 2.6 * sp, b = 0.7 * Math.sin(an * 3 + 2.1) + 0.3 * Math.sin(an * 8 + 0.5) + 2.2 * sp, c = 0.8 * Math.sin(an * 2 + 4) + 0.4 * Math.sin(an * 7 + 1.7) + 0.8 * sp, e = 0.6 * Math.sin(an * 4 + 0.9) + 0.25 * Math.sin(an * 11 + 3); return 9 * sm(1.6 + a, 2.8 + a, d) + 11 * sm(2.9 + b, 4.3 + b, d) + 12 * sm(4 + c, 5.5 + c, d) + 13.2 * sm(5.1 + e, 6.6 + e, d); };
  const floor = (x, z) => { const d = rim(x, z), an = Math.atan2((z - 10.2) / 7.8, (x + 0.2) / 9.8 + 0.0001), w = 1.6 + 0.8 * Math.sin(an * 9 + 0.7) * Math.sin(an * 4 + 2), sp = sm(-0.1, 0.8, Math.sin(an * 2 + 0.6) * Math.sin(an * 5 + 2.4) + 0.25 * Math.sin(an * 11)) * (1 - sm(0.7, 0.83, Math.cos(an - 3.75))), dn = d + (0.42 * Math.sin(x * 1.7 + z * 0.9) * Math.sin(z * 2.3 - x * 0.6) + 0.2 * Math.sin(x * 4.1 + 1) * Math.sin(z * 3.7)) * sm(1, 2, d), from = (0.4 + 0.35 * sm(-0.2, 0.4, Math.sin(an * 6 + 1.3))) * w + 3 * sp, lip = 0.45 * (0.5 + 0.5 * Math.sin(an * 17 + 1) * Math.sin(an * 5 + 2)) * sm(-1.6, -0.3, d) * (1 - sm(0, 0.5, d)); return -(1.3 + 0.5 * sm(-4, 0, d) - lip + 4.5 * sm(0, 0.4 * w, d) + 8.5 * sm(from, from + 0.6 * w * (1 + 0.8 * sp), dn) + drops(an, dn, sp) - 0.3 * Math.exp(-(((x - 2.6) / 2.2) ** 2) - ((z - 3.6) / 2) ** 2)); };
  for (const k of ["(P - vec2(-.2, 10.2)) / vec2(9.8, 7.8)", "atan(e.y, e.x + .0001)", "(length(e) - 1.) * 8.5 + .5 * sin(an * 3. + 1.) + .3 * sin(an * 7. + 2.) + .22 * sin(an * 13. + 4.) + .14 * sin(an * 23. + .5)", "w = 1.6 + .8 * sin(an * 9. + .7) * sin(an * 4. + 2.)", "smoothstep(-.1, .8, sin(an * 2. + .6) * sin(an * 5. + 2.4) + .25 * sin(an * 11.)) * (1. - smoothstep(.7, .83, cos(an - 3.75)))", "9. * smoothstep(1.6 + a, 2.8 + a, d) + 11. * smoothstep(2.9 + b, 4.3 + b, d) + 12. * smoothstep(4. + c, 5.5 + c, d) + 13.2 * smoothstep(5.1 + e, 6.6 + e, d)", "a = .5 * sin(an * 5. + .3) * sin(an * 2. + 1.) + 2.6 * sp, b = .7 * sin(an * 3. + 2.1) + .3 * sin(an * 8. + .5) + 2.2 * sp, c = .8 * sin(an * 2. + 4.) + .4 * sin(an * 7. + 1.7) + .8 * sp, e = .6 * sin(an * 4. + .9) + .25 * sin(an * 11. + 3.)", "from = (.4 + .35 * smoothstep(-.2, .4, sin(an * 6. + 1.3))) * w + 3. * sp", "dn = d + (.42 * sin(P.x * 1.7 + P.y * .9) * sin(P.y * 2.3 - P.x * .6) + .2 * sin(P.x * 4.1 + 1.) * sin(P.y * 3.7)) * smoothstep(1., 2., d)", "lip = .45 * (.5 + .5 * sin(an * 17. + 1.) * sin(an * 5. + 2.)) * smoothstep(-1.6, -.3, d) * (1. - smoothstep(0., .5, d))", "-(1.3 + .5 * smoothstep(-4., 0., d) - lip + 4.5 * smoothstep(0., .4 * w, d) + 8.5 * smoothstep(from, from + .6 * w * (1. + .8 * sp), dn) + seaRimDeep(an, dn, sp) - .3 * seaBar(P))"])
    assert.ok(SL.map.GLSL.includes(k), `the shader still says ${k}`);
  let top = 0, deep = 0;
  for (let x = -40; x <= 40; x += 1.3) for (let z = -30; z <= 50; z += 1.1) {
    const y = SL.map.floor(x, z), d = SL.map.rim.out(x, z);
    assert.ok(Math.abs(y - floor(x, z)) < 1e-9 && Math.abs(d - rim(x, z)) < 1e-9, `floor at ${x}, ${z}`);
    if (d < -0.3) { top++; assert.ok(y <= -0.85 && y >= -1.85, `on the shoal the sand is 1 to 1.8 down, not ${y.toFixed(2)} at ${x.toFixed(1)}, ${z.toFixed(1)}`); }
    if (d > 7.5) { deep++; assert.ok(y < -55, "beyond the wall there is no bottom to reach"); }
  }
  assert.ok(top > 100 && deep > 1000);
  assert.ok(SL.map.floor(0, 0) < -12, "where the page opens the eye is over the wall, not the shoal");
  for (const S of SL.map.wall().stones) for (let i = 0; i < 120; i += 5) { const p = S.at(i, 39); assert.ok(SL.map.rim.out(p[0], p[2]) < -0.8 && p[1] > -2, "the stones stand on the shoal, and end at its sand"); }
});

// keeda, 28 Dec: zoomed out under water the shoal "is very square", it "should be a little bit more natural looking".
// It was a drum: the same sheer wall on every bearing, so from the open water its two sides were straight lines.
test("the shoal's wall is not the same on every bearing: sheer in places, a spur running out as a slope in others, and no two levels alike", () => {
  const { SL, done } = sea(1, "shoal"); done();
  const out = (an, y) => { let a = 0, b = 14; for (let i = 0; i < 30; i++) { const m = (a + b) / 2, q = SL.map.rim.at(an, m); if (SL.map.floor(q[0], q[1]) > y) a = m; else b = m; } return a; };      // how far off the edge the rock is at that depth
  for (const y of [-9, -11.5, -20, -35]) {
    const far = []; for (let k = 0; k < 120; k++) far.push(out(k / 120 * 6.2832, y));
    const lo = Math.min(...far), hi = Math.max(...far);
    assert.ok(hi - lo > (y > -12 ? 3 : 1.8), `${-y} down the wall stands ${lo.toFixed(2)} to ${hi.toFixed(2)} off the edge: it must differ by bearing`);
    if (y > -12) assert.ok(lo < 1.6 && hi > 4, `${-y} down there is both sheer wall (${lo.toFixed(2)}) and a spur (${hi.toFixed(2)})`);
  }
  // a level's outline is not the one above it moved out: the spurs of one are not the spurs of the next
  const A = [], B = []; for (let k = 0; k < 120; k++) { A.push(out(k / 120 * 6.2832, -8)); B.push(out(k / 120 * 6.2832, -30) - out(k / 120 * 6.2832, -16)); }
  const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length, ma = mean(A), mb = mean(B);
  const corr = A.reduce((s, x, k) => s + (x - ma) * (B[k] - mb), 0) / Math.sqrt(A.reduce((s, x) => s + (x - ma) ** 2, 0) * B.reduce((s, x) => s + (x - mb) ** 2, 0));
  assert.ok(Math.abs(corr) < 0.6, `the deep ledges go their own way (likeness to the upper wall ${corr.toFixed(2)})`);
});

// keeda, 28 Dec: "Perhaps we can add more coral with the sand under the water."
test("on the shoal's sand, between the coral heads, small corals stand in loose patches; none on the rays' sandbar, in a head or at a stone; the deep sand sea has none", () => {
  const { SL, done } = sea(5, "shoal", true); done();
  const d = SL.debug(), lawns = d.lawns.filter((l) => l.kind === "scatter"), at = lawns.flatMap((l) => l.at);
  assert.equal(lawns.length, 6, "six sectors of it");
  assert.ok(at.length >= 75, `some eighty patches, not ${at.length}`);
  for (const l of lawns) assert.ok(l.at.length >= 8, `every side of the shoal has them (${l.at.length} in one sector)`);
  for (const l of lawns) assert.ok(l.buf.verts > 500 && l.buf.verts < 65536, `a sector's coral fits one draw (${l.buf.verts} points)`);
  for (const [x, z] of at) {
    assert.ok(SL.map.rim.out(x, z) < -0.85, `a patch at ${x.toFixed(1)}, ${z.toFixed(1)} is on the shoal's top`);
    assert.ok(Math.hypot((x - 2.6) / 2.2, (z - 3.6) / 2) > 1.4, "and off the sandbar, where the rays lie and the eels stand");
    for (const h of d.heads) assert.ok(Math.hypot(h.x - x, h.z - z) > h.r * 1.25 + 0.45, "and not in a coral head");
    assert.ok(!SL.map.wall().clear({ x, y: SL.map.floor(x, z) + 0.05, z }, 0.3), "and not in a stone");
  }
  const other = sea(5, "deep", true); other.done();
  assert.equal(other.SL.debug().lawns.filter((l) => l.kind === "scatter").length, 0, "the deep sand sea is as it was");
});

// keeda, 28 Dec: the striped fish that come up to the camera are "not super real looking".
test("the batfish has a shape of its own: taller than it is long with its fins, flat from side to side, long fins above and below", () => {
  const { SL, done } = sea(1, "shoal"); done();
  const m = SL.debug().meshes;
  assert.ok(m.bat.verts > 700, `finely made (${m.bat.verts} points), since it comes right up to the mask`);
  assert.ok(m.bat.verts > 3 * m.banner.verts, "and not the reef fish's common shape");
});

// Review of PR 177: the new shape had been given to the deep sand sea's batfish as well (183 points there before, 764
// after). The two seas' batfish are looked at side by side.
test("the long-finned batfish is the shoal's: in the deep sand sea the batfish keeps the shape it had", () => {
  const shoal = sea(1, "shoal"); shoal.done();
  const deep = sea(1, "deep"); deep.done();
  const a = shoal.SL.debug(), b = deep.SL.debug();
  assert.ok(a.meshes.bat.verts > 700, `on the shoal: the new shape (${a.meshes.bat.verts} points)`);
  assert.equal(b.meshes.bat.verts, 183, "in the deep sand sea: the reef fish's shape with a batfish's measures, 183 points as before");
  const hangs = (m) => Math.max(1.1 * m.h, m.h + 0.7 * m.dorsal, m.tail);
  assert.equal(b.kinds.bat.below, hangs(b.kinds.bat.mesh), "and there it hangs as far below its middle as before");
  const g = a.batMesh(); let low = 0; for (let q = 0; q < g.n; q++) low = Math.min(low, g.f[q * 8 + 2]);
  assert.ok(a.kinds.bat.below >= -low, `on the shoal its room below is its true lowest fin tip (${(-low).toFixed(3)} of its length, kept ${a.kinds.bat.below})`);
});

// Review of PR 177: both eyes lay inside the head, every point of them at least 0.021 body lengths under the skin, so
// the fish at the mask had no eye. Seen from the side (straight along the line through both eyes), no triangle of
// the body may lie between an eye's point and whoever looks.
test("the batfish's eyes lie on its skin and can be seen from the side: pupil and ring, both sides", () => {
  const { SL, done } = sea(1, "shoal"); done();
  const g = SL.debug().batMesh(), P = (q) => [g.f[q * 8], g.f[q * 8 + 1], g.f[q * 8 + 2]];
  assert.ok(g.eyes && g.eyes[1] - g.eyes[0] >= 40 && g.body === g.eyes[0], "the mesh says which of its points are the body and which the eyes");
  const sides = { "-1": 0, 1: 0 }; let dark = 0, gold = 0;
  for (let q = g.eyes[0]; q < g.eyes[1]; q++) {
    const e = P(q), side = Math.sign(e[1]); let skin = null;
    for (let t = 0; t < g.i.length; t += 3) {
      if (g.i[t] >= g.body) continue;                                             // the body's skin only: not the eyes, not the fins made after them
      const a = P(g.i[t]), b = P(g.i[t + 1]), c = P(g.i[t + 2]);
      const d = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]); if (Math.abs(d) < 1e-12) continue;
      const u = ((e[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (e[2] - a[2])) / d, v = ((b[0] - a[0]) * (e[2] - a[2]) - (e[0] - a[0]) * (b[2] - a[2])) / d;
      if (u < -1e-9 || v < -1e-9 || u + v > 1 + 1e-9) continue;
      const y = a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]); if (y * side > 0) skin = Math.max(skin === null ? 0 : skin, y * side);
    }
    assert.ok(skin !== null, `eye point ${q} is over the body, not off its outline`);
    const proud = e[1] * side - skin;
    assert.ok(proud > 0.003 && proud < 0.02, `eye point ${q} stands ${proud.toFixed(4)} of a body length proud of the skin: seen, and not on a stalk`);
    sides[side]++;
    const c = [g.c[q * 4], g.c[q * 4 + 1], g.c[q * 4 + 2]]; if (c[0] + c[1] + c[2] < 40) dark++; else if (c[0] > c[2] * 1.5) gold++;
  }
  assert.ok(sides[1] > 20 && sides[1] === sides[-1], "one on each side");
  assert.ok(dark >= 20 && gold >= 20, `a dark pupil (${dark} points) in a gold ring (${gold})`);
});

// Review of PR 177: the small coral on the sand (buildScatter) was drawn but no swimmer knew of it, and a batfish on
// its way to the visitor went through a piece (seed 9, the true stones, eye at 3.44, 0.60, 1.2 under). Each piece now
// has its place, reach and top kept beside what is drawn (debug().bits), and the low swimmers ask for them.
test("a batfish on its way to the visitor passes over or beside the small coral on the sand, never through a piece", () => {
  const { SL, window, done } = sea(9, "shoal", true), D = SL.debug(), bits = D.bits;
  assert.ok(Array.isArray(bits) && bits.length > 150, `every piece of the scattered coral is known as something in the way (${bits && bits.length})`);
  // the bounds are those of what is drawn: every point of a scatter lawn lies within some piece's reach and under its top
  for (const l of D.lawns.filter((l) => l.kind === "scatter")) assert.ok(l.at.every(([x, z]) => bits.some((b) => Math.hypot(b.x - x, b.z - z) < 0.75)), "each patch has its pieces among them");
  for (const b of bits) assert.ok(b.r > 0.02 && b.r < 0.8 && b.top > SL.map.floor(b.x, b.z) + 0.03 && b.top < SL.map.floor(b.x, b.z) + 1.2, `a piece's bounds are a small coral's (reach ${b.r.toFixed(2)}, ${(b.top - SL.map.floor(b.x, b.z)).toFixed(2)} tall)`);
  let near = 0, now = 0;
  const run = (to) => { for (now += 0.05; now < to; now += 0.05) { SL.step(0.05, now, STILL); for (const f of D.pals) for (const q of ends(f)) for (const b of bits) {
    if (Math.hypot(q.x - b.x, q.z - b.z) > b.r + 0.1 * f.len) continue;            // 0.1: half its width, fins and all, is 0.125 of its length at most, and b.r is the piece's furthest tip
    near++;
    assert.ok(f.y - D.kinds.bat.below * f.len > b.top - 0.03, `at ${now.toFixed(2)} s a batfish (${f.x.toFixed(2)}, ${f.y.toFixed(2)}, ${f.z.toFixed(2)}) is in the coral piece at ${b.x.toFixed(2)}, ${b.z.toFixed(2)} (top ${b.top.toFixed(2)})`);
  } } };
  // the reviewer's eye, then the opening view and three more places round the island
  for (const [x, z, h] of [[3.443524, 0.600104, -1.2], [0, 0, -1.2], [-13.9, 6.6, -1.2], [-6.5, 19.8, -1.2], [5.6, 14.4, -1.5]]) {
    Object.assign(window.EXPLORE, { x, z, h: 1 }); run(now + 30);
    window.EXPLORE.h = h; run(now + 12);
  }
  done();
  assert.ok(near > 50, `and their ways did lead past the coral (${near} moments beside or over a piece)`);
});

// Review of PR 177: the wandering ledges reached in to the lip. At bearing 267 degrees the floor at the edge itself had
// gone from 1.58 down to 4.11, a trench in the shallow shelf. The top, the lip and the first drop are as they were
// before the wall was made uneven: held here to numbers taken from that sea (main at 5af9e8d, without PR 177), at the
// edge and to both sides of it, not to the shader's copy of the sums.
test("the shoal's top, its lip and its first drop are as they were before the wall was made uneven, on every bearing", () => {
  const { SL, done } = sea(1, "shoal"); done();
  const M = SL.map, at = (deg, d) => { const q = M.rim.at(deg * Math.PI / 180, d); return M.floor(q[0], q[1]); };
  const was = [[0, -1.395, -1.402, -1.403, -1.625, -2.204, -3.006], [33, -1.350, -1.357, -1.358, -1.619, -2.293, -3.212], [45, -1.644, -1.651, -1.652, -2.557, -4.429, -5.997],
    [90, -1.618, -1.625, -1.626, -1.809, -2.297, -2.988], [135, -1.612, -1.619, -1.620, -1.958, -2.803, -3.906], [180, -1.395, -1.402, -1.403, -2.006, -3.403, -4.971],
    [215, -1.371, -1.378, -1.379, -1.741, -2.648, -3.825], [267, -1.572, -1.581, -1.583, -2.559, -4.533, -6.063], [300, -1.409, -1.428, -1.436, -1.657, -2.224, -3.013], [340, -1.512, -1.519, -1.520, -1.982, -3.093, -4.448]];
  for (const [deg, ...row] of was) [-0.3, -0.1, 0, 0.1, 0.2, 0.3].forEach((d, k) => assert.ok(Math.abs(at(deg, d) - row[k]) < 0.002, `bearing ${deg}, ${d} from the edge: the floor is ${at(deg, d).toFixed(3)}, was ${row[k]}`));
  // and all the way round: the sand up to the edge is no deeper than 1.85, the first drop goes down and nowhere under its foot
  const wide = (an) => 1.6 + 0.8 * Math.sin(an * 9 + 0.7) * Math.sin(an * 4 + 2);
  for (let deg = 0; deg < 360; deg += 0.5) {
    for (const d of [-0.5, -0.2, -0.1, -0.05, 0]) assert.ok(at(deg, d) > -1.85 && at(deg, d) < -1.2, `bearing ${deg}, ${-d} inside the edge: sand at ${at(deg, d).toFixed(2)}, no trench`);
    let last = at(deg, 0);
    for (let k = 1; k <= 10; k++) { const y = at(deg, k / 10 * 0.4 * wide(deg * Math.PI / 180)); assert.ok(y <= last + 1e-6 && y > -6.35, `bearing ${deg}: the first drop falls evenly to its foot (${y.toFixed(2)} after ${last.toFixed(2)})`); last = y; }
  }
});

test("on the shoal: coral only on its top and its lip, nothing swims through the stones or the sand, the whale shark keeps to deep water", () => {
  const { SL, done } = sea(5, "shoal", true);
  const d0 = SL.debug();
  assert.ok(Array.isArray(d0.spots) && Array.isArray(d0.rays) && SL.map.rim, "the shoal's own populations are there to look at (debug().spots, .rays, map.rim)");
  assert.ok(d0.heads.length > 40 && d0.spots.length === 3 && d0.locals.some((f) => f.kind === "clown"), "the shoal is grown and lived on");
  for (const h of d0.heads) { assert.ok(SL.map.rim.out(h.x, h.z) < -0.2, `a coral head off the shoal at ${h.x.toFixed(1)}, ${h.z.toFixed(1)}`); assert.ok(h.peak < -0.2, "water over every head"); assert.ok(h.fy >= SL.map.floor(h.x, h.z) - 0.31 && h.peak > SL.map.floor(h.x, h.z) + 0.1, `the head at ${h.x.toFixed(1)}, ${h.z.toFixed(1)} is buried in the shoal`); assert.ok(!inStone(SL, { x: h.x, y: h.fy + 0.1, z: h.z }, 0.05), "no head inside a stone"); }
  for (let now = 0.05; now < 150; now += 0.05) {
    SL.step(0.05, now, { night: 0, storm: 0, busy: false, whale: null, threats: [] });
    const d = SL.debug();
    for (const a of [...d.locals, ...d.stream, ...d.wheel, ...d.rays]) {
      if ((a.vis === undefined ? 1 : a.vis) < 0.5) continue;
      for (const p of ends(a)) assert.ok(!inStone(SL, p, 0.01), `${a.kind || "ray"} in a stone at ${now.toFixed(2)} s`);
      assert.ok(a.y >= SL.map.floor(a.x, a.z), `${a.kind || "ray"} under the sand at ${now.toFixed(2)} s`);
    }
    for (const f of d.stream) assert.ok(SL.map.rim.out(f.x, f.z) > -0.6, "the fusiliers run the edge");
  }
  // a ray sent out to the lip and back (the reviewer's case on PR 130): it stops short of the edge, and no part
  // of it, nose, wings or tail, is ever under the sand
  { const r = SL.debug().rays[0], foot = (r) => Math.max(...[[0, 0], [0.5, 0], [-0.5, 0], [-1.1, 0], [0, 0.5], [0, -0.5]].map(([f, s]) => SL.map.floor(r.x + (r.hx * f - r.hz * s) * r.len, r.z + (r.hz * f + r.hx * s) * r.len)));
    assert.ok(r, "there are rays on the shoal");
    let moved = 0; const x0 = r.x, z0 = r.z;
    for (const [tx, tz, t0] of [[2.56, 2.9, 150], [2.6, 6.2, 200]]) for (let now = t0 + 0.05; now < t0 + 50; now += 0.05) {
      Object.assign(r, { state: "glide", tx, tz });
      SL.step(0.05, now, { night: 0, storm: 0, busy: false, whale: null, threats: [] });
      moved = Math.max(moved, Math.hypot(r.x - x0, r.z - z0));
      assert.ok(SL.map.rim.out(r.x, r.z) < -1.15, `the ray is out on the lip at ${now.toFixed(2)} s (${r.x.toFixed(2)}, ${r.z.toFixed(2)})`);
      assert.ok(r.y >= foot(r) + 0.005, `part of the ray is under the sand at ${now.toFixed(2)} s: y ${r.y.toFixed(3)}, sand ${foot(r).toFixed(3)} at ${r.x.toFixed(2)}, ${r.z.toFixed(2)}`);
    }
    assert.ok(moved > 0.3, "and it did swim"); }
  const whale = {}; SL.spawn("whale", whale, false);
  for (const [x, z] of whale.route) assert.ok(SL.map.rim.out(x, z) > 1.5, `the whale shark's way lies over the shoal at ${x.toFixed(1)}, ${z.toFixed(1)}`);
  done();
});

// From the air the shoal's wall has no width (it is all but sheer) and the water past its edge is drawn deep blue,
// so coral standing out from the wall showed with nothing under it: floating (keeda, issue 145). Seen from above
// the water, coral past the edge fades out; under water, and for every animal, nothing changes; nor without ?shoal.
test("on the shoal, seen from the air, coral out past the edge fades with the water; not the animals, not under water, not without ?shoal", () => {
  { const { SL, done } = sea(1); done(); assert.equal(typeof SL.debug().shader, "string", "the coral's shader can be read (debug().shader)"); assert.ok(!SL.debug().shader.includes("seaRim"), "the sea as it is live knows no edge"); }
  const { SL, done } = sea(1, "shoal"); done();
  const v = SL.debug().shader, rim = SL.map.GLSL.split("\n").find((l) => l.startsWith("float seaRim("));
  assert.ok(rim && v.includes(rim), "the coral's shader has the map's own edge, word for word");
  assert.ok(v.includes("(MODE < .5 && EYE.z > .05 ? 1. - smoothstep(-.1, .45, seaRim(w.xz)) : 1.)"), "coral (MODE 0) fades from the edge outwards, only for an eye above the water");
  // the same fade by hand: whole on the shoal and on its lip, gone over the drop where the wall coral stands
  const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, fade = (x, z) => sm(0.45, -0.1, SL.map.rim.out(x, z));
  for (const h of SL.debug().heads) assert.ok(fade(h.x, h.z) > 0.99, `the head at ${h.x.toFixed(1)}, ${h.z.toFixed(1)} on the shoal stays whole`);
  for (let k = 0; k < 40; k++) { const p = SL.map.rim.at(k / 40 * 6.283, 0.5); assert.ok(fade(p[0], p[1]) < 0.01 && SL.map.floor(p[0], p[1]) < -4, "half a metre out past the edge, over the drop, nothing shows"); }
});

test("thresher sharks come up out of the deep to the shoal's edge, go round off it and sink away", () => {
  { const { SL, done } = sea(7, "shoal"); done(); assert.ok(Array.isArray(SL.debug().threshers), "the sea keeps a list of its threshers (debug().threshers)"); }
  const { SL, done } = sea(7, "shoal&thresher");
  let seen = 0, round = 0, top = -99, gone = 0;
  for (let now = 0.05; now < 400 && !gone; now += 0.05) {
    SL.step(0.05, now, { night: 0, storm: 0, busy: false, whale: null, threats: [] });
    const T = SL.debug().threshers; if (seen && !T.length) gone = now;
    for (const t of T) {
      seen++; if (t.state === "round") round++; top = Math.max(top, t.y);
      for (const k of [-0.5, 0, 0.5, 1.2]) { const x = t.x - t.hx * t.len * k, z = t.z - t.hz * t.len * k;      // nose, middle, tail root, tail tip
        assert.ok(SL.map.rim.out(x, z) > 0.25, `a thresher over the shoal at ${now.toFixed(1)} s`); assert.ok(t.y - 0.3 * t.len > SL.map.floor(x, z), `a thresher in the wall at ${now.toFixed(1)} s`); }
      assert.ok(t.y < -1.9, "it keeps below the shoal's top");
    }
  }
  done();
  assert.ok(seen > 500 && round > 500, "they came and went round");
  assert.ok(top > -3.2, "up to the edge");
  assert.ok(gone > 0, "and sank away again");
});

// ---------- more animals, and animals that mind the visitor (issue 154) ----------
const STILL = { night: 0, storm: 0, busy: false, whale: null, threats: [] };

test("in the deep sand sea (?deep), thresher sharks come in from the open sea, go round the blue water off the drop-off and leave again", () => {
  const { SL, done } = sea(7, "deep&thresher", true);
  const BLUE = [-8.7, 14.6];
  let seen = 0, round = 0, gone = 0, far = 0;
  for (let now = 0.05; now < 700 && !gone; now += 0.05) {
    SL.step(0.05, now, STILL);
    const T = SL.debug().threshers; if (seen && !T.length) gone = now;
    for (const t of T) {
      seen++; if (t.state === "round") { round++; far = Math.max(far, Math.hypot(t.x - BLUE[0], t.z - BLUE[1])); }
      if (t.vis < 0.5) continue;
      for (const k of [-0.5, 0, 0.5, 1.2]) { const q = { x: t.x - t.hx * t.len * k, y: t.y, z: t.z - t.hz * t.len * k };      // nose, middle, tail root, tail tip
        assert.ok(t.y - 0.3 * t.len > SL.map.floor(q.x, q.z), `a thresher in the sand at ${now.toFixed(1)} s`); assert.ok(!inStone(SL, q, 0.01), `a thresher in a stone at ${now.toFixed(1)} s`); }
      assert.ok(t.y < -2.4 && t.y > -5.6, `a shark of deep water keeps deep, not at ${t.y.toFixed(2)}`);
    }
  }
  done();
  assert.ok(seen > 500 && round > 500, `they came (${seen}) and went round (${round})`);
  assert.ok(far < 4.5, `round the blue water, never further than ${far.toFixed(1)} from its middle`);
  assert.ok(gone > 0, "and went back out to sea");
});

test("batfish keep to themselves until the visitor dives; then they come over, hang in front of the mask and follow; they go home when the visitor leaves", () => {
  for (const query of ["deep", "shoal"]) {
    const { SL, window, done } = sea(9, query, true);
    const tree = [-3.9, 9.7], foot = (f) => Math.max(SL.map.floor(f.x, f.z), SL.map.floor(f.x + f.hx * f.len * 0.5, f.z + f.hz * f.len * 0.5), SL.map.floor(f.x - f.hx * f.len * 0.5, f.z - f.hz * f.len * 0.5));
    const eyeAt = (x, z, h) => Object.assign(window.EXPLORE, { x, z, h });
    const run = (from, to, each) => { for (let now = from + 0.05; now < to; now += 0.05) { SL.step(0.05, now, STILL); for (const f of SL.debug().pals) {
      assert.ok(f.y - 0.6 * f.len * 0.4 > foot(f) - 0.02, `${query || "live"}: a batfish in the sand at ${now.toFixed(1)} s`);
      for (const q of ends(f)) assert.ok(!inStone(SL, q, 0.01), `${query || "live"}: a batfish in a stone at ${now.toFixed(1)} s`);
      assert.ok(f.y < -0.2, "and under the water");
      if (each) each(f, now); } } };
    const from = (f) => Math.hypot(f.x - window.EXPLORE.x, f.z - window.EXPLORE.z);
    run(0, 30);
    const pals = SL.debug().pals, home = pals.map((f) => [f.x, f.z]);
    assert.equal(pals.length, 3, "three batfish");
    eyeAt(0, 0, 1); assert.ok(pals.every((f) => from(f) > 5), `${query || "live"}: left alone they are off by themselves`);
    // the visitor dives where the page opens
    eyeAt(0, 0, -1.2); run(30, 60);
    for (const f of pals) {
      const d = from(f), ahead = ((f.x - 0) * (tree[0] - 0) + (f.z - 0) * (tree[1] - 0)) / Math.hypot(tree[0], tree[1]);
      assert.ok(d < 3 && d > 0.8, `${query || "live"}: half a minute after the dive a batfish is ${d.toFixed(2)} from the visitor`);
      assert.ok(ahead > 0.5, "in front, where it can be seen: on the tree's side of the eye");
      assert.ok(Math.abs(f.y + 1.2) < 0.6, `at the mask's height, not at ${f.y.toFixed(2)}`);
    }
    // the visitor swims a quarter of the way round the island: they follow
    for (let k = 1; k <= 60; k++) { const an = -1.19 - k / 60 * 1.2; eyeAt(tree[0] + 10.45 * Math.cos(an), tree[1] + 10.45 * Math.sin(an), -1.2); run(60 + (k - 1) * 0.5, 60 + k * 0.5); }
    run(90, 110);
    for (const f of pals) assert.ok(from(f) < 3.2, `${query || "live"}: they followed the visitor round (${from(f).toFixed(2)} away)`);
    // a ring on the water sends one off for a moment, and it comes back
    const shy = pals[0], was = [shy.x + 0.2, shy.z];
    SL.debug().scare(was[0], was[1]); run(110, 111.2); assert.ok(Math.hypot(shy.x - was[0], shy.z - was[1]) > 0.8, `frightened, it darts off, away from the ring (${Math.hypot(shy.x - was[0], shy.z - was[1]).toFixed(2)})`);
    SL.debug().scare(); run(111.2, 130); assert.ok(from(shy) < 3.2, "and is soon back");
    // out of the water: home again
    eyeAt(window.EXPLORE.x, window.EXPLORE.z, 1); run(130, 200);
    pals.forEach((f, k) => assert.ok(Math.hypot(f.x - home[k][0], f.z - home[k][1]) < 2.5, `${query || "live"}: left alone again, a batfish is back where it lives`));
    done();
  }
});

test("wherever round the island the visitor dives, the batfish are at the mask within seven seconds, round the stones and over the sand", () => {
  for (const query of ["deep", "shoal"]) {
    const { SL, window, done } = sea(9, query, true), who = query || "live";
    const tree = [-3.9, 9.7], foot = (f) => Math.max(SL.map.floor(f.x, f.z), SL.map.floor(f.x + f.hx * f.len * 0.5, f.z + f.hz * f.len * 0.5), SL.map.floor(f.x - f.hx * f.len * 0.5, f.z - f.hz * f.len * 0.5));
    const run = (from, to) => { for (let now = from + 0.05; now < to; now += 0.05) { SL.step(0.05, now, STILL); for (const f of SL.debug().pals) {
      assert.ok(f.y - 0.6 * f.len * 0.4 > foot(f) - 0.02, `${who}: a batfish in the sand at ${now.toFixed(1)} s`);
      for (const q of ends(f)) assert.ok(!inStone(SL, q, 0.01), `${who}: a batfish in a stone at ${now.toFixed(1)} s`);
      assert.ok(f.y < -0.2, `${who}: a batfish out of the water at ${now.toFixed(1)} s (y ${f.y}, at ${f.x.toFixed(2)}, ${f.z.toFixed(2)}, floor ${SL.map.floor(f.x, f.z).toFixed(2)}, speed ${f.speed})`); } } };
    let now = 0;
    // the opening view, a quarter turn each way, and right behind the island; a shallow dive, and a deeper one where the water is deep
    for (const [turn, deep] of [[0, -1.2], [1.57, -1.2], [3.14, -1.2], [-1.57, -1.2], [-1.57, -2.4]]) {
      const an = -1.19 + turn, eye = [tree[0] + 10.45 * Math.cos(an), tree[1] + 10.45 * Math.sin(an)];
      Object.assign(window.EXPLORE, { x: eye[0], z: eye[1], h: 1 }); run(now, now + 45); now += 45;      // above water: they are left alone, at home
      window.EXPLORE.h = deep; run(now, now + 7); now += 7;
      const pals = SL.debug().pals, l = Math.hypot(tree[0] - eye[0], tree[1] - eye[1]);
      for (const f of pals) {
        const d = Math.hypot(f.x - eye[0], f.z - eye[1]), ahead = ((f.x - eye[0]) * (tree[0] - eye[0]) + (f.z - eye[1]) * (tree[1] - eye[1])) / l;
        assert.ok(d < 3 && d > 0.8, `${who}, turned ${turn}: seven seconds after the dive a batfish is ${d.toFixed(2)} from the visitor`);
        assert.ok(ahead > 0.5, `${who}, turned ${turn}: in front, on the tree's side of the eye (${ahead.toFixed(2)})`);
        assert.ok(Math.abs(f.y - deep) < 0.6, `${who}, turned ${turn}: at the mask's height ${deep}, not at ${f.y.toFixed(2)}`);
      }
      run(now, now + 3); now += 3;
      for (const f of pals) assert.ok(Math.hypot(f.hx * f.speed, f.hz * f.speed) < 0.9, `${who}, turned ${turn}: once there it hovers, it does not race about (${f.speed.toFixed(2)})`);
    }
    done();
  }
});

// The anemones and clownfish came to the live sea after the turtle and the manta ray, and must not change when
// those come or where they go. On main, before them (commit 38fb159), this seed's turtle first appeared 55.4 s in
// and the manta ray 250.35 s in: those moments still hold. Where each then goes is rolled on its own dice since
// issue 160 (so that a touched animal changes nobody else's day), and is pinned here as it is from then on.
test("the live sea's newer animals leave the older ones' dice alone: the same turtle and manta ray come at the same moments as before", () => {
  const { SL, window, done } = sea(9, "deep");
  let turtle = null, manta = null;
  for (let now = 0.05; now < 300 && !manta; now += 0.05) {
    if (now > 20) Object.assign(window.EXPLORE, { h: now % 40 < 20 ? -1.2 : 1 });      // the visitor dives now and then: batfish and clownfish react
    SL.step(0.05, now, STILL);
    const t = SL.debug().turtle, m = SL.debug().manta;
    if (t && !turtle) turtle = [now.toFixed(2), t.h.x.toFixed(2), t.h.z.toFixed(2)];
    if (m && !manta) manta = [now.toFixed(2), m.x.toFixed(2), m.z.toFixed(2)];
  }
  done();
  assert.deepEqual(turtle, ["55.40", "2.76", "8.24"], "the turtle");
  assert.deepEqual(manta, ["250.35", "-13.48", "10.07"], "the manta ray");
});

test("a clownfish does not hide from the visitor: it dashes out from its anemone at them and back; left alone it stays home", () => {
  for (const query of ["deep", "shoal"]) {
    const { SL, window, done } = sea(4, query, true);
    const clowns = SL.debug().locals.filter((f) => f.kind === "clown");
    assert.ok(SL.debug().spots.length === 3 && clowns.length === 6, `${query || "live"}: three anemones, two clownfish each`);
    const out = (f) => Math.hypot(f.x - f.home[0], f.y - f.home[1], f.z - f.home[2]);
    let alone = 0; for (let now = 0.05; now < 40; now += 0.05) { SL.step(0.05, now, STILL); for (const f of clowns) alone = Math.max(alone, out(f)); }
    // the visitor comes down close to one anemone
    const a = clowns[0], h = a.home; Object.assign(window.EXPLORE, { x: h[0] - 2.2, z: h[2] - 2.2, h: h[1] + 0.4 });
    let far = 0, near = 9, toward = 0;
    for (let now = 40.05; now < 70; now += 0.05) {
      SL.step(0.05, now, STILL);
      for (const f of clowns) { assert.ok(f.y >= SL.map.floor(f.x, f.z), "never into the sand"); assert.ok(!inStone(SL, f, 0.01), "nor into the stone it lives by"); }
      const o = out(a); far = Math.max(far, o); near = Math.min(near, o);
      if (o > 0.4) toward = Math.max(toward, ((a.x - h[0]) * -2.2 + (a.z - h[2]) * -2.2) / (o * Math.hypot(2.2, 2.2)));
    }
    done();
    assert.ok(alone < 0.45, `${query || "live"}: left alone it keeps within its anemone (${alone.toFixed(2)})`);
    assert.ok(far > 0.5 && far < 0.95, `${query || "live"}: with the visitor near it dashes ${far.toFixed(2)} out, further than it ever goes alone, but not away`);
    assert.ok(near < 0.25, "and back to the anemone between dashes");
    assert.ok(toward > 0.8, `straight at the visitor (${toward.toFixed(2)})`);
  }
});

// ---------- touching the animals ----------
// keeda: "interacting with marine life would be really cool ... maybe fish play with you". A tap that is not a drag goes
// to SEALIFE.touch with where it was on the screen. Here the eye looks at the tree, level, as the page's camera does
// (explore.js pointAt, tested against the shaders in explore.test.mjs), on a screen of 1280 by 720.
const TOUCH = { tree: [-3.9, 9.7], screen: (u, v) => [u * 1280, v * 720] };
function eyes(window, x, z, h, to = TOUCH.tree) {
  const E = Object.assign(window.EXPLORE, { x, z, h }), l = Math.hypot(to[0] - x, to[1] - z), ax = (to[0] - x) / l, az = (to[1] - z) / l;
  E.toEye = (px, pz) => [az * (px - E.x) - ax * (pz - E.z), az * (pz - E.z) + ax * (px - E.x)];      // right of us, ahead of us: what the sea's drawing asks
  E.pointAt = (px, py, pz) => { const [a, b] = E.toEye(px, pz); return b < 0.2 ? null : [0.5 + a / (1928 / 1072 * 2.2 * b), 0.5911 - (py - E.h) / (2.2 * b), b]; };
  return (o, dx = 0, dy = 0) => { const p = E.pointAt(o.x, o.y, o.z); return p && [p[0] * 1280 + dx, p[1] * 720 + dy]; };
}
const steps = (SL, from, to) => { for (let now = from + 0.05; now < to + 1e-6; now += 0.05) SL.step(0.05, now, STILL); };

test("a touch finds the animal under the pointer, a finger's width counts, open water answers nothing, and no dice are rolled", () => {
  const { SL, window, done } = sea(9, "deep", true);
  steps(SL, 0, 20);
  const at = eyes(window, 0, 0, -1.2); steps(SL, 20, 32);
  const pal = SL.debug().pals[1], p = at(pal);
  assert.ok(p && p[0] > 100 && p[0] < 1180, "a batfish hangs in front of the mask, in the picture");
  let rolls = 0; const random = Math.random; Math.random = () => { rolls++; return random(); };
  assert.equal(SL.touch(p[0] + 400, 40, TOUCH.screen, 22), null, "a touch on open water finds nothing");
  assert.equal(SL.touch(...at(pal, 0, 300), TOUCH.screen, 22), null, "nor does one well under the fish");
  const hit = SL.touch(...at(pal, 12, -9), TOUCH.screen, 22);
  Math.random = random;
  assert.ok(hit && hit.kind === "bat", `15 px off its middle is still the batfish (${hit && hit.kind})`);
  assert.ok(Math.hypot(hit.x - pal.x, hit.z - pal.z) < 1.5, "and it says where the animal is");
  assert.equal(rolls, 0, "finding and touching rolled none of the sea's dice");
  const P = window.EXPLORE.pointAt; window.EXPLORE.pointAt = null; assert.equal(SL.touch(p[0], p[1], TOUCH.screen, 22), null, "without the camera's pointAt a touch does nothing"); window.EXPLORE.pointAt = P;
  done();
});

test("a touched batfish plays: all three come right up to the mask and weave in front of it, then hang back again", () => {
  for (const query of ["deep", "shoal"]) {
    const { SL, window, done } = sea(9, query, true);
    steps(SL, 0, 20);
    const at = eyes(window, 0, 0, -1.2); steps(SL, 20, 34);
    const pals = SL.debug().pals, from = (f) => Math.hypot(f.x - 0, f.z - 0), before = pals.map(from);
    assert.ok(before.every((d) => d > 1.2), `${query || "live"}: left alone they keep a little way off (${before.map((d) => d.toFixed(2))})`);
    assert.equal(SL.touch(...at(pals[0]), TOUCH.screen, 22).kind, "bat");
    let near = [9, 9, 9], swing = [[9, -9], [9, -9], [9, -9]];
    for (let now = 34.05; now < 39.5; now += 0.05) { SL.step(0.05, now, STILL); pals.forEach((f, k) => { near[k] = Math.min(near[k], from(f)); const p = at(f); if (p) swing[k] = [Math.min(swing[k][0], p[0]), Math.max(swing[k][1], p[0])];
      for (const q of ends(f)) assert.ok(!inStone(SL, q, 0.01), "playing, it stays out of the stones"); assert.ok(f.y < -0.2 && f.y > SL.map.floor(f.x, f.z), "and in the water"); }); }
    pals.forEach((f, k) => assert.ok(near[k] < before[k] - 0.25 && near[k] > 0.45, `${query || "live"}: touched, a batfish comes closer, to ${near[k].toFixed(2)} from ${before[k].toFixed(2)}, but not into the mask`));
    assert.ok(swing.some(([a, b]) => b - a > 120), `${query || "live"}: and weaves across in front of it (${swing.map(([a, b]) => (b - a).toFixed(0))} px)`);
    steps(SL, 39.5, 52);
    pals.forEach((f) => assert.ok(from(f) > 1.2, `${query || "live"}: the game over, it hangs back again (${from(f).toFixed(2)})`));
    done();
  }
});

test("a touched clownfish darts into its anemone and then comes out at whoever touched it, even one too far off for it to mind; reef fish dive into their coral", () => {
  const { SL, window, done } = sea(4, "deep", true);
  steps(SL, 0, 30);
  const clowns = SL.debug().locals.filter((f) => f.kind === "clown"), a = clowns[0], mate = clowns.find((f) => f !== a && f.h === a.h), h = a.home;
  const out = (f) => Math.hypot(f.x - f.home[0], f.y - f.home[1], f.z - f.home[2]);
  // under water, but from 11 away: further than a clownfish minds a diver (8), so only the touch can bring it out
  const l = Math.hypot(TOUCH.tree[0] - h[0], TOUCH.tree[1] - h[2]), at = eyes(window, h[0] - (TOUCH.tree[0] - h[0]) / l * 11, h[2] - (TOUCH.tree[1] - h[2]) / l * 11, 1);
  steps(SL, 30, 40);
  let alone = 0; for (let now = 40.05; now < 50; now += 0.05) { SL.step(0.05, now, STILL); alone = Math.max(alone, out(a)); }
  window.EXPLORE.h = h[1] + 0.9;                                                 // down, and touch it before the batfish have come over
  const hit = SL.touch(...at(a), TOUCH.screen, 22);
  assert.ok(hit && hit.kind === "clown", `the clownfish is touched (${hit && hit.kind})`);
  steps(SL, 50, 50.9);
  assert.ok(Math.hypot(a.x - a.hide[0], a.z - a.hide[2]) < 0.12 && Math.hypot(mate.x - mate.hide[0], mate.z - mate.hide[2]) < 0.12, "at once both of the pair are down in the anemone's arms");
  let far = 0, toward = 0; const E = window.EXPLORE;
  for (let now = 50.95; now < 59; now += 0.05) { SL.step(0.05, now, STILL); const o = out(a); if (o > far) { far = o; toward = ((a.x - h[0]) * (E.x - h[0]) + (a.y - h[1]) * (E.h - h[1]) + (a.z - h[2]) * (E.z - h[2])) / (o * Math.hypot(E.x - h[0], E.h - h[1], E.z - h[2])); }
    assert.ok(a.y > SL.map.floor(a.x, a.z) && a.y < -0.05, "in the water all the while"); }
  assert.ok(far > Math.max(0.3, alone + 0.1) && far < 0.9, `then it comes out further than it ever does alone: ${far.toFixed(2)} against ${alone.toFixed(2)}`);
  assert.ok(toward > 0.6, `straight at whoever touched it (${toward.toFixed(2)})`);
  steps(SL, 59, 75); assert.ok(out(a) < Math.max(0.3, alone + 0.05), "and after a while it is home again");
  // a reef fish on a coral head
  const fish = SL.debug().locals.find((f) => f.kind !== "clown" && !f.roam && f.vis > 0.9 && f.h.x > -8 && f.h.x < 2 && f.h.z < 8), lh = Math.hypot(TOUCH.tree[0] - fish.x, TOUCH.tree[1] - fish.z);
  const at2 = eyes(window, fish.x - (TOUCH.tree[0] - fish.x) / lh * 2, fish.z - (TOUCH.tree[1] - fish.z) / lh * 2, fish.y + 0.3);
  const got = SL.touch(...at2(fish), TOUCH.screen, 22);
  assert.ok(got && got.kind === "reef", `a reef fish is touched (${got && got.kind})`);
  const same = SL.debug().locals.filter((f) => f.h === fish.h && !f.roam);
  steps(SL, 75, 77);
  assert.ok(same.every((f) => Math.hypot(f.x - f.hide[0], f.y - f.hide[1], f.z - f.hide[2]) < 0.15), "the fish of that coral head are all gone into it");
  steps(SL, 77, 90); assert.ok(same.some((f) => Math.hypot(f.x - f.hide[0], f.y - f.hide[1], f.z - f.hide[2]) > 0.15), "and come out again");
  done();
});

test("an animal behind a stone cannot be touched through it; the turtle, touched while grazing, goes up for its breath", () => {
  const { SL, window, done } = sea(3, "deep&turtle", true);
  let now = 0.05; for (; now < 400 && !(SL.debug().turtle && SL.debug().turtle.state === "graze"); now += 0.05) SL.step(0.05, now, STILL);

  const t = SL.debug().turtle; assert.ok(t && t.state === "graze", "the turtle has come and is grazing");
  const W = SL.map.wall(), S = W.stones[0];
  // the eye on the far side of a stone from the turtle, under water, looking through the stone at it
  const dx = S.cx - t.x, dz = S.cz - t.z, l = Math.hypot(dx, dz), far = eyes(window, S.cx + dx / l * 6, S.cz + dz / l * 6, -1, [t.x, t.z]);
  const hid = SL.touch(...far(t), TOUCH.screen, 22);
  assert.ok(!hid || hid.kind !== "turtle", "through the stone the turtle is not touched");
  assert.equal(t.state, "graze", "and grazes on");
  // from the open side
  const at = eyes(window, t.x - 1.5, t.z - 3, -0.5), hit = SL.touch(...at(t), TOUCH.screen, 22);
  assert.ok(hit && hit.kind === "turtle", `in the open it is (${hit && hit.kind})`);
  assert.equal(t.state, "up", "it stops grazing and starts up for a breath");
  done();
});

// The page's side (index.html, "the projects as limbs of the tree"): which presses are a touch on the sea. Cut out of the
// page and run with what it needs stood in.
function taps(opts = {}) {
  const html = readFileSync(new URL("../public/island/index.html", import.meta.url), "utf8");
  const a = html.indexOf("const TAP = {"), b = html.indexOf('addEventListener("dblclick"', a);
  assert.ok(a > 0 && b > a, "the page still has its tap code where this test cuts it out");
  const on = {}, calls = [], opened = [], state = { limb: null, sky: false, moon: false, above: true, open: opts.open, prevented: 0 };
  new Function("addEventListener", "document", "PSTARS", "SETTLE", "TREE_MODE", "EXPLORE", "aboveWater", "overMoon", "sheet", "REEF", "controls", "OX", "OY", "scale", "STAGE_W", "STAGE_H", "openProject", "setTimeout", "clearTimeout", "window", "SKYEVENTS", "limbAtStub",
    "let starTimer = 0;\n" + html.slice(a, b).replace(/function limbAt\(e\) \{[\s\S]*?\n\}/, "function limbAt(e) { return limbAtStub(e); }"))(
    (type, f) => { (on[type] ||= []).push(f); }, { addEventListener() {} }, [], { star: {} }, true, { under: false }, () => state.above, () => state.moon, { dataset: state.open ? { open: "1" } : {} },
    opts.noreef ? null : { touch: (...args) => { calls.push(args); return null; } }, { fish: opts.fish === undefined ? 1 : opts.fish }, 10, 20, 0.5, 1928, 1072, (ps) => opened.push(ps), (f) => { f(); return 1; }, () => {}, { SKYEVENTS: { at: () => state.sky } }, { at: () => state.sky }, () => state.limb);
  const send = (type, e) => on[type].forEach((f) => f({ isPrimary: true, button: 0, pointerId: 1, pointerType: "touch", clientX: 300, clientY: 400, timeStamp: 0, target: { closest: () => (e.on ? {} : null) }, preventDefault() { state.prevented++; }, stopPropagation() { state.prevented++; }, ...e }));
  return { send, calls, state, opened };
}

test("in the page: one finger that stays put and lets go soon touches the sea at once; a drag, a hold, a pinch, a double tap's second tap, the tree, a button, the moon and an open card do not", () => {
  { const { send, calls, state } = taps();
    send("pointerdown", { timeStamp: 1000 }); assert.equal(calls.length, 0, "nothing on the press");
    send("pointerup", { timeStamp: 1120, clientX: 302, clientY: 401 });
    assert.equal(calls.length, 1, "the touch goes to the sea as the finger lifts, with no wait");
    assert.deepEqual(calls[0].slice(0, 2), [302, 401]); assert.deepEqual(calls[0][2](0.5, 0.5), [10 + 0.5 * 1928 * 0.5, 20 + 0.5 * 1072 * 0.5], "with the frame laid on the screen as the page has it");
    assert.ok(calls[0][3] >= 22, "a finger reaches at least 22 px");
    // the second tap of a double tap belongs to the view
    send("pointerdown", { timeStamp: 1300, clientX: 305 }); send("pointerup", { timeStamp: 1380, clientX: 305 });
    assert.equal(calls.length, 1, "the second of a double tap is not a second touch");
    assert.equal(state.prevented, 0, "and no event is stopped or prevented: the view gets them all"); }
  const not = (name, run, opts) => { const t = taps(opts); run(t); assert.equal(t.calls.length, 0, name); assert.equal(t.state.prevented, 0); };
  not("a drag", ({ send }) => { send("pointerdown", { timeStamp: 0 }); send("pointermove", { timeStamp: 50, clientX: 310 }); send("pointerup", { timeStamp: 100, clientX: 310 }); });
  not("a short swipe whose only movement comes with the lift", ({ send }) => { send("pointerdown", { timeStamp: 0 }); send("pointerup", { timeStamp: 90, clientX: 322 }); });
  { const t = taps(); t.state.limb = { name: "looksy", el: { classList: { toggle() {} } } };
    t.send("pointerdown", { timeStamp: 0 }); t.send("pointerup", { timeStamp: 90, clientX: 322 }); assert.equal(t.opened.length, 0, "nor does such a swipe open the project of the limb it began on");
    t.send("pointerdown", { timeStamp: 2000 }); t.send("pointerup", { timeStamp: 2090, clientX: 303 }); assert.equal(t.opened.length, 1, "a tap on the limb still does"); assert.equal(t.calls.length, 0); }
  not("a long hold", ({ send }) => { send("pointerdown", { timeStamp: 0 }); send("pointerup", { timeStamp: 700 }); });
  not("a pinch", ({ send }) => { send("pointerdown", { timeStamp: 0 }); send("pointerdown", { timeStamp: 30, isPrimary: false, pointerId: 2, clientX: 500 }); send("pointerup", { timeStamp: 90 }); });
  not("a press that is cancelled", ({ send }) => { send("pointerdown", { timeStamp: 0 }); send("pointercancel", {}); send("pointerup", { timeStamp: 90 }); });
  not("a tap on a limb of the tree", ({ send, state }) => { state.limb = { name: "looksy", el: { classList: { toggle() {} } } }; send("pointerdown", { timeStamp: 0 }); send("pointerup", { timeStamp: 90 }); });
  not("a tap on a button or a card", ({ send }) => { send("pointerdown", { timeStamp: 0, on: true }); send("pointerup", { timeStamp: 90, on: true }); });
  not("a tap on the moon", ({ send, state }) => { state.moon = true; send("pointerdown", { timeStamp: 0 }); send("pointerup", { timeStamp: 90 }); });
  not("a tap on something in the sky", ({ send, state }) => { state.sky = true; send("pointerdown", { timeStamp: 0 }); send("pointerup", { timeStamp: 90 }); });
  not("a tap with a card open", ({ send }) => { send("pointerdown", { timeStamp: 0 }); send("pointerup", { timeStamp: 90 }); }, { open: true });
  not("a right click", ({ send }) => { send("pointerdown", { timeStamp: 0, button: 2, pointerType: "mouse" }); send("pointerup", { timeStamp: 90, button: 2, pointerType: "mouse" }); });
  not("with the fish turned off", ({ send }) => { send("pointerdown", { timeStamp: 0 }); send("pointerup", { timeStamp: 90 }); }, { fish: 0 });
  { const t = taps({ noreef: true }); t.send("pointerdown", { timeStamp: 0 }); t.send("pointerup", { timeStamp: 90 }); assert.equal(t.calls.length, 0, "without the reef nothing breaks"); }
  // under the water line the moon and the sky are not there to be in the way
  { const t = taps(); t.state.moon = t.state.sky = true; t.state.above = false; t.send("pointerdown", { timeStamp: 0 }); t.send("pointerup", { timeStamp: 90 }); assert.equal(t.calls.length, 1, "below the water line a tap is the sea's whatever is in the sky behind it"); }
});

// What may be touched is what is drawn and not hidden: checked here by a rule of this test's own, for every reef fish
// from eyes all round the island. The line of sight is walked in steps of 0.05 right up to the fish.
test("from all round the island: no fish is touched through a stone, however close behind it the fish is, nor one too far off to be drawn", () => {
  const { SL, window, done } = sea(9, "deep", true);
  steps(SL, 0, 20);
  const tree = TOUCH.tree;
  const hidden = (E, o) => { const n = Math.ceil(Math.hypot(o.x - E.x, o.y - E.h, o.z - E.z) / 0.05); for (let k = 1; k <= n; k++) { const t = k / n, p = { x: E.x + (o.x - E.x) * t, y: Math.min(-0.05, E.h + (o.y - E.h) * t), z: E.z + (o.z - E.z) * t }; if (inStone(SL, p, 0.02)) return true; } return false; };
  let through = 0, open = 0, far = 0;
  for (const turn of [0, 0.56, 1.57, 3.18, 4.4, 5.3]) {
    const an = -1.19 + turn, at = eyes(window, tree[0] + 10.45 * Math.cos(an), tree[1] + 10.45 * Math.sin(an), -1.2), E = window.EXPLORE;
    for (const f of SL.debug().locals) {
      const p = at(f); if (!p || p[0] < 0 || p[0] > 1280 || p[1] < 0 || p[1] > 720) continue;
      const depth = E.pointAt(f.x, f.y, f.z)[2], hit = SL.touch(p[0], p[1], TOUCH.screen, 16);
      if (hit) {
        const got = { x: hit.x, y: hit.y, z: hit.z };
        assert.ok(!hidden(E, got), `turned ${turn}: touched a ${hit.kind} at ${hit.x.toFixed(2)}, ${hit.z.toFixed(2)} that a stone hides`);
        assert.ok(E.pointAt(hit.x, hit.y, hit.z)[2] <= (hit.kind === "reef" || hit.kind === "clown" ? 22 : 45), `turned ${turn}: touched a ${hit.kind} further off than it is drawn`);
        if ((hit.kind === "reef" || hit.kind === "clown") && !SL.debug().locals.find((o) => o.x === hit.x && o.z === hit.z && o.roam)) assert.ok(E.pointAt(hit.x, hit.y, hit.z)[2] <= 14, `turned ${turn}: a small fish ${E.pointAt(hit.x, hit.y, hit.z)[2].toFixed(2)} off is not drawn (14) and cannot be touched`);
      }
      const itself = hit && hit.x === f.x && hit.z === f.z;
      if (hidden(E, f)) { through++; assert.ok(!itself, `turned ${turn}: the fish at ${f.x.toFixed(2)}, ${f.z.toFixed(2)} is behind a stone and was touched`); }
      else if (depth > 14 && !f.roam) { far++; assert.ok(!itself, `turned ${turn}: the fish ${depth.toFixed(2)} off was touched`); }
      else if (itself) open++;
    }
  }
  done();
  assert.ok(through > 40 && far > 5 && open > 40, `fish behind stones (${through}), too far (${far}) and in the open (${open}) were all tried`);
});

// One animal's touch is nobody else's business: two seas alike to the last roll, an animal touched in one of them.
// Half a minute on, every other animal is where it would have been, and the visitors come when they would have.
function twice(seed, query, touchAt, pick, eye) {
  const run = (touch) => {
    const { SL, window, done } = sea(seed, query, true); let rolls = 0, hit = null;
    const at = eyes(window, eye[0], eye[1], eye[2], eye[3]);
    steps(SL, 0, 1); const random = Math.random; Math.random = () => { rolls++; return random(); };
    for (let now = 1.05; now < touchAt + 30; now += 0.05) {
      if (touch && !hit && now >= touchAt) { const o = pick(SL); hit = SL.touch(...at(o), TOUCH.screen, 22); hit.o = o; }
      SL.step(0.05, now, STILL);
    }
    Math.random = random; done();
    const D = SL.debug(), key = (o) => [o.x, o.y, o.z].map((v) => v.toFixed(6)).join(",");
    return { SL, hit, rolls, locals: D.locals.map(key), rays: D.rays.map(key), eels: D.eels.map((e) => e.up.toFixed(6)), turtle: D.turtle ? key(D.turtle) : "none", manta: D.manta ? key(D.manta) : "none", pals: D.pals.map(key) };
  };
  return [run(false), run(true)];
}

test("a touched ray lifts off the sand and glides away, and no other animal's day changes: not one roll of the shared dice while the sea runs", () => {
  const [calm, poked] = twice(9, "deep", 6, (SL) => SL.debug().rays[0], [0, 0, -3.5, [2.6, 3.6]]);
  assert.ok(poked.hit && poked.hit.kind === "ray", `the ray is touched (${poked.hit && poked.hit.kind})`);
  assert.equal(calm.rolls, 0, "left alone, the running sea rolls no shared dice"); assert.equal(poked.rolls, 0, "nor when an animal is touched");
  const R = poked.SL.debug().rays, i = R.indexOf(poked.hit.o);
  assert.notEqual(poked.rays[i], calm.rays[i], "the touched ray has moved off");
  poked.rays.forEach((r, k) => { if (k !== i) assert.equal(r, calm.rays[k], `ray ${k}, not touched, is where it would have been`); });
  assert.deepEqual(poked.locals, calm.locals, "every reef fish is where it would have been");
  assert.equal(poked.turtle, calm.turtle); assert.equal(poked.manta, calm.manta); assert.deepEqual(poked.pals, calm.pals);
});

test("a touched reef fish sends its own coral head's fish into hiding and changes nothing for the fish of any other head, the rays or the eels", () => {
  const eye = [-5.21 - 1.2, 6.96 - 2.4, -3.6];
  const [calm, poked] = twice(9, "deep", 8, (SL) => SL.debug().locals.find((f) => !f.roam && f.kind !== "clown" && f.vis > 0.9 && Math.hypot(f.h.x + 5.21, f.h.z - 6.96) < 0.1), eye);
  assert.ok(poked.hit && poked.hit.kind === "reef", `a fish of the head at (-5.21, 6.96) is touched (${poked.hit && poked.hit.kind})`);
  const L = poked.SL.debug().locals, head = poked.hit.o.h; let same = 0, moved = 0;
  L.forEach((f, k) => { if (f.h === head && !f.roam) { if (poked.locals[k] !== calm.locals[k]) moved++; } else if (!f.roam) { same++; assert.equal(poked.locals[k], calm.locals[k], `fish ${k} of another head is where it would have been`); } });
  assert.ok(moved > 0 && same > 100, `its own head's fish were disturbed (${moved}), ${same} others were not`);
  assert.deepEqual(poked.rays, calm.rays); assert.deepEqual(poked.eels, calm.eels); assert.equal(poked.rolls, 0);
});

// keeda, 28 Dec: "Still don't think the fishies are like super reactive." Until now only the batfish and the clownfish
// took any notice of a visitor under water. The next tests are about everyone else. A visitor above the water is not
// a diver: the sea runs as before (the older tests, which mostly watch from above, are the proof of that).
const cloud = (SL, h) => SL.debug().locals.filter((f) => f.h === h && !f.roam && f.kind !== "clown");
const spread = (fish) => fish.reduce((s, f) => s + Math.hypot(f.x - f.hide[0], f.y - f.hide[1], f.z - f.hide[2]), 0) / fish.length;
test("reef fish watch the visitor: they draw in to their coral as someone comes near, come out towards them once they hold still, and are gone into it when rushed", () => {
  const { SL, window, done } = sea(4, "shoal");
  const h = SL.debug().heads.filter((q) => q.kind !== "deep" && !q.ledge && cloud(SL, q).length >= 6).sort((a, b) => cloud(SL, b).length - cloud(SL, a).length)[0], fish = cloud(SL, h);
  assert.ok(h && fish.length >= 6, "a head with a cloud of fish over it");
  const mean = (from, to, what) => { let s = 0, n = 0; for (let now = from + 0.05; now < to + 1e-6; now += 0.05) { SL.step(0.05, now, STILL); s += what(); n++; } return s / n; };
  const towards = () => fish.reduce((s, f) => s + (f.x - f.home[0]), 0) / fish.length;      // the visitor will be on the +x side
  Object.assign(window.EXPLORE, { x: h.x + 2, z: h.z, h: 1 });
  const alone = mean(0, 30, () => spread(fish)), aloneAt = mean(30, 40, towards);
  window.EXPLORE.h = h.peak + 0.3;                                                   // the visitor is there, 2 away, and does not move
  steps(SL, 40, 41);
  const watched = mean(41, 43, () => spread(fish));
  assert.ok(watched < alone * 0.75, `watched from 2 m, the cloud keeps closer to its coral (${watched.toFixed(3)} from their hiding places, ${alone.toFixed(3)} left alone)`);
  assert.ok(fish.every((f) => f.vis > 0.9), "but nobody has hidden: the visitor is only there");
  const trusted = mean(55, 65, () => spread(fish)), at = mean(65, 75, towards);
  assert.ok(trusted > watched * 1.2, `after a quarter of a minute of stillness they are out again (${trusted.toFixed(3)})`);
  assert.ok(at > aloneAt + 0.04, `and a little way towards the visitor (${(at - aloneAt).toFixed(3)} nearer than when alone)`);
  // the visitor backs off, then comes straight at the head at a metre and a half a second
  let now = 75; window.EXPLORE.x = h.x + 3.4; steps(SL, now, now += 6);
  for (; window.EXPLORE.x > h.x + 1.3; now += 0.05) { window.EXPLORE.x -= 0.075; SL.step(0.05, now, STILL); }
  steps(SL, now, now + 1.2);
  const gone = fish.filter((f) => f.vis < 0.3).length;
  assert.ok(gone >= fish.length * 0.7, `rushed, they dive into the coral (${gone} of ${fish.length} out of sight)`);
  // and a head far from the visitor all this while never noticed
  const far = SL.debug().heads.find((q) => Math.hypot(q.x - h.x, q.z - h.z) > 7 && cloud(SL, q).length);
  assert.ok(far && !far.shy && !far.bold, "a head seven metres off is not watching anyone");
  done();
});

test("a school opens round the visitor and closes behind them; a ray lifts off the sand from under them; a thresher keeps its distance", () => {
  const { SL, window, done } = sea(6, "deep"), D = SL.debug();
  assert.ok(D.stream.length > 8, "the fusiliers' ribbon is there");
  Object.assign(window.EXPLORE, { x: 40, z: 40, h: 1 }); steps(SL, 0, 20);
  // where the ribbon will be: its middle fish, a little later. The visitor waits there, at the fish's own depth.
  const lead = D.stream.slice().sort((a, b) => a.lag - b.lag)[0], spot = { x: lead.x, y: lead.y, z: lead.z };
  // (counted from four seconds in: at first the visitor has only just dropped in among them)
  const pass = (from, to, diver) => { let least = 9, apart = 0; Object.assign(window.EXPLORE, { x: spot.x, z: spot.z, h: diver ? spot.y : 1 });
    for (let now = from + 0.05; now < to; now += 0.05) { SL.step(0.05, now, STILL); if (now > from + 4) for (const f of D.stream) { least = Math.min(least, Math.hypot(f.x - spot.x, f.y - spot.y, f.z - spot.z)); apart = Math.max(apart, f.away || 0); } } return [least, apart]; };
  const lap = (() => { let now = 20; const x0 = lead.x, z0 = lead.z; let out = false; for (; now < 400; now += 0.05) { SL.step(0.05, now, STILL); const d = Math.hypot(lead.x - x0, lead.z - z0); if (d > 2) out = true; else if (out && d < 0.3) break; } return now; })();
  assert.ok(lap < 399, "the ribbon comes round again");
  const [through] = pass(lap, lap + (lap - 20), false), t2 = lap + (lap - 20);
  assert.ok(through < 0.45, `nobody there: the ribbon runs through the spot (a fish ${through.toFixed(2)} from it)`);
  const [least, apart] = pass(t2, t2 + (lap - 20), true), t3 = t2 + (lap - 20);
  assert.ok(least > 0.8, `the visitor there: no fusilier comes nearer than ${least.toFixed(2)} m`);
  assert.ok(apart > 0.4, `because they went round (${apart.toFixed(2)} aside)`);
  Object.assign(window.EXPLORE, { x: 40, z: 40, h: 1 }); steps(SL, t3, t3 + 4);
  assert.ok(D.stream.every((f) => (f.away || 0) < 0.02), "and they are back in line once the visitor has gone");
  // the ray
  let now = t3 + 4; const ray = D.rays.find((r) => r.state === "rest"); assert.ok(ray, "a ray lies on the sand");
  Object.assign(window.EXPLORE, { x: ray.x + 3, z: ray.z, h: ray.y + 0.8 }); steps(SL, now, now += 2);
  assert.equal(ray.state, "rest", "three metres off, it lies still");
  window.EXPLORE.x = ray.x + 0.6; steps(SL, now, now += 1);
  assert.equal(ray.state, "glide", "the visitor right over it: it lifts off and glides away");
  done();
  // the thresher (the shoal's, called in at once)
  const B = sea(6, "shoal&thresher"), T = B.SL.debug().threshers;
  Object.assign(B.window.EXPLORE, { x: 40, z: 40, h: 1 }); now = 0;
  for (; now < 200 && !(T.length && T[0].y > -4); now += 0.05) B.SL.step(0.05, now, STILL);
  assert.ok(T.length && T[0].y > -4, "a thresher has come up");
  const t = T[0]; assert.ok(!(now < (t.spur || 0)), "left alone it cruises");
  Object.assign(B.window.EXPLORE, { x: t.x - t.hz * 6, z: t.z + t.hx * 6, h: t.y }); steps(B.SL, now, now += 1);      // off to its side
  assert.ok(!(now < (t.spur || 0)), "six metres off to its side it does not mind");
  Object.assign(B.window.EXPLORE, { x: t.x - t.hz * 3, z: t.z + t.hx * 3, h: t.y }); steps(B.SL, now, now += 0.5);
  assert.ok(now < t.spur, "three metres off beside it: a flick of the tail and it surges away");
  B.done();
});

test("the batfish go to the visitor's hand: a pointer over the sea, or a tap on open water, and they leave it when it is gone", () => {
  const { SL, window, done } = sea(9, "shoal", true), D = SL.debug();
  steps(SL, 0, 20);
  const at = eyes(window, 0, 0, -1.2); steps(SL, 20, 34);
  const off = (px, py) => D.pals.map((f) => { const p = at(f); return p ? Math.hypot(p[0] - px, p[1] - py) : 9999; });
  const hand = [940, 300];                                                        // right of the middle and a little up
  const before = off(...hand);
  assert.ok(before.every((d) => d > 150), `before: they hang in front of the mask, not there (${before.map((d) => d.toFixed(0))} px off)`);
  SL.hand(hand[0], hand[1], TOUCH.screen); steps(SL, 34, 44);                       // the mouse moves there once and then lies still: no more is heard of it
  const after = off(...hand);
  assert.ok(after.every((d) => d < 110), `a pointer that came there once and stayed: all three are at it ten seconds on (${after.map((d) => d.toFixed(0))} px off)`);
  assert.ok(D.pals.every((f) => f.y < -0.3 && f.hand), "and still under water");
  SL.hand(); steps(SL, 44, 46);
  assert.ok(off(...hand).some((d) => d > 150) && D.pals.every((f) => !f.hand), "the pointer gone: back to where they hang");
  // a tap on open water, lower left
  assert.equal(SL.touch(330, 420, TOUCH.screen, 16), null, "a tap on open water touches nobody");
  steps(SL, 46, 50.5);
  const tapped = off(330, 420);
  assert.ok(tapped.every((d) => d < 120), `but the batfish come to where it was (${tapped.map((d) => d.toFixed(0))} px off)`);
  steps(SL, 50.5, 58);
  assert.ok(D.pals.every((f) => !f.hand), "for a few seconds");
  done();
});

// Review of PR 188: a visitor waiting in a turtle's or a thresher's path was swum into, and faster than before (the
// animal sped up and still steered at its old waypoint): the turtle's middle came within 5 mm, the thresher's
// within 10 cm. The reviewer's two places and moments.
test("a turtle and a thresher go round a visitor who waits in their way, and carry on", () => {
  for (const [query, who, eye, from, room] of [["shoal&turtle", "turtle", [-6.73, -0.38, 6.72], 1, 1.0], ["shoal&thresher", "thresher", [-10.33, -2.32, 1.32], 10, 2.0]]) {
    const { SL, window, done } = sea(6, query, true), D = SL.debug(), get = () => (who === "turtle" ? D.turtle : D.threshers[0]);
    Object.assign(window.EXPLORE, { x: 40, z: 40, h: 1 }); steps(SL, 0, from);
    Object.assign(window.EXPLORE, { x: eye[0], h: eye[1], z: eye[2] });
    let least = 9, gave = false, last = null, back = 0, first = null;
    for (let now = from + 0.05; now < from + 60; now += 0.05) {
      SL.step(0.05, now, STILL); const a = get(); if (!a) continue;
      const d = Math.hypot(a.x - eye[0], a.y - eye[1], a.z - eye[2]); least = Math.min(least, d); if (a.gave) gave = true; if (first === null) first = d;
      if (last && d < room * 2 && now > from + 1.5) { const mx = a.x - last[0], mz = a.z - last[1]; if (mx * a.hx + mz * a.hz < -1e-6) back++; }      // near the visitor it still swims nose first (after the moment the visitor drops in on top of it, when it backs off)
      last = [a.x, a.z];
      for (const q of ends(a)) assert.ok(!inStone(SL, q, 0.01), `the ${who}, going round, is in a stone at ${now.toFixed(1)} s`);
    }
    done();
    assert.ok(gave, `the ${who} met the visitor on its way`);
    // (a visitor who drops in nearer than that is not come any nearer to)
    assert.ok(least > Math.min(room, first - 0.05), `the ${who} passes the waiting visitor no nearer than ${least.toFixed(2)} m (its middle; ${room} asked; ${first.toFixed(2)} off when the visitor dropped in)`);
    assert.ok(last && Math.hypot(last[0] - eye[0], last[1] - eye[2]) > room * 1.3 || !get(), `and it is on its way again, not held up beside them`);
    assert.equal(back, 0, `and never tail first`);
  }
});

// Review of PR 188: with the visitor stopped beside the barracuda's wheel, fish were carried across its middle, 4.5 m
// off a 0.9 m circle, with their noses still on the old circle: swimming tail first. The reviewer's place.
test("barracuda swing out round a visitor who stops beside their wheel: nose first all the way round, never far off their circle, and back on it after", () => {
  const { SL, window, done } = sea(6, "shoal"), W = SL.debug().wheel;
  assert.ok(W.length > 10, "the wheel is there");
  Object.assign(window.EXPLORE, { x: 40, z: 40, h: 1 }); steps(SL, 0, 3);
  const mid = [W.reduce((s, f) => s + f.x, 0) / W.length, W.reduce((s, f) => s + f.z, 0) / W.length], wide = Math.max(...W.map((f) => Math.hypot(f.x - mid[0], f.z - mid[1])));
  const eye = [-11.1, -1.1, 15.8]; Object.assign(window.EXPLORE, { x: eye[0], h: eye[1], z: eye[2] });
  let least = 9, far = 0, back = 0, moved = 0, swung = 0; const was = W.map((f) => [f.x, f.z]);
  for (let now = 3.05; now < 120; now += 0.05) {
    SL.step(0.05, now, STILL);
    W.forEach((f, k) => {
      const mx = f.x - was[k][0], mz = f.z - was[k][1]; was[k] = [f.x, f.z]; moved++;
      if (mx * f.hx + mz * f.hz < 0) back++;
      if (now > 6 && Math.abs(f.y - eye[1]) < 1.6) least = Math.min(least, Math.hypot(f.x - eye[0], f.z - eye[2]));
      far = Math.max(far, Math.hypot(f.x - mid[0], f.z - mid[1])); swung = Math.max(swung, f.away || 0);
    });
  }
  assert.equal(back, 0, `no barracuda moves against its own nose (${back} of ${moved} steps)`);
  assert.ok(swung > 0.2, `some swung out (${swung.toFixed(2)} m)`);
  assert.ok(least > 0.9, `and passed the visitor no nearer than ${least.toFixed(2)} m`);
  assert.ok(far < wide + 3.2, `none is carried off across the sea (${far.toFixed(2)} from the wheel's middle at most; the wheel is ${wide.toFixed(2)} wide)`);
  Object.assign(window.EXPLORE, { x: 40, z: 40, h: 1 }); steps(SL, 120, 132);
  assert.ok(W.every((f) => (f.away || 0) < 0.03), "the visitor gone, they are back on their circle");
  done();
});

// keeda, 28 Dec: the fish are not "super photo realistic"; chose "Generate with AI, a few dollars" (decision card,
// 3:58 PM Perth). The shoal's batfish wears a photograph once the page has fetched it. Here there is no page and no
// picture, so only the parts that do not need one are checked: the shells that carry it, and that without it the
// drawn fish stays.
test("the batfish's photograph: two shells that map the whole picture once each, and the drawn fish until the picture has come", () => {
  const { SL, done } = sea(1, "shoal"); done();
  const D = SL.debug(), g = D.batPhotoMesh(), half = g.n / 2;
  assert.ok(g.n > 600 && g.n < 2000, `a light mesh (${g.n} points)`);
  let lo = [9, 9], hi = [-9, -9], thick = 0, low = 0, long = 0;
  for (let q = 0; q < g.n; q++) {
    const u = g.c[q * 4] / 255, v = g.c[q * 4 + 1] / 255; lo = [Math.min(lo[0], u), Math.min(lo[1], v)]; hi = [Math.max(hi[0], u), Math.max(hi[1], v)];
    assert.ok(Math.abs(g.f[q * 8] / 0.97 - u) < 0.003, "along the fish is across the picture, nose at its left edge");
    assert.equal(Math.sign(g.f[q * 8 + 1]), q < half ? -1 : 1, "one shell for each flank");
    thick = Math.max(thick, Math.abs(g.f[q * 8 + 1])); low = Math.min(low, g.f[q * 8 + 2]); long = Math.max(long, g.f[q * 8]);
  }
  assert.deepEqual([lo, hi], [[0, 0], [1, 1]], "each shell shows the whole picture");
  assert.ok(thick > 0.05 && thick < 0.1, `flat from side to side, as the fish is (${thick.toFixed(3)} of its length each way)`);
  assert.ok(-low <= D.kinds.bat.below && long <= 1, `and inside the room the batfish is given when it swims (${(-low).toFixed(2)} below its middle, ${D.kinds.bat.below} kept)`);
  assert.deepEqual(D.photos, [], "no picture here, so none in use");
  assert.ok(D.meshes.bat.verts > 700 && !D.meshes.batPhoto, "and the drawn batfish is the one that swims");
});

// Review of PR 188 (verify pass): with a mouse lying over the sea, a finger tap on open water elsewhere took over the
// mouse's endless lifetime, and the batfish stayed at the lifted finger for good. Mouse and tap are kept apart now.
test("a tap elsewhere while the mouse lies over the sea draws the batfish for five seconds; then they are back at the mouse, with no word from it", () => {
  const { SL, window, done } = sea(9, "shoal", true), D = SL.debug();
  steps(SL, 0, 15);
  const at = eyes(window, 0, 0, -1.2); steps(SL, 15, 25);
  const off = (px, py) => D.pals.map((f) => { const p = at(f); return p ? Math.hypot(p[0] - px, p[1] - py) : 9999; }), txt = (a) => a.map((d) => d.toFixed(0));
  SL.hand(940, 300, TOUCH.screen); steps(SL, 25, 35);                               // the mouse: one move, then still
  assert.ok(off(940, 300).every((d) => d < 110), `the batfish are at the mouse (${txt(off(940, 300))} px off)`);
  assert.equal(SL.touch(240, 250, TOUCH.screen, 26), null, "a finger taps open water on the other side");
  steps(SL, 35, 39.5);
  assert.deepEqual([D.hand.px, D.hand.py], [240, 250], "for now the tap is the hand");
  assert.ok(off(240, 250).every((d) => d < 130), `and the batfish have come to it (${txt(off(240, 250))} px off)`);
  steps(SL, 39.5, 45);                                                               // ten seconds after the finger lifted
  assert.deepEqual([D.hand.px, D.hand.py], [940, 300], "ten seconds on, the hand is the mouse again, which never moved");
  steps(SL, 45, 55);                                                                 // twenty
  assert.ok(off(940, 300).every((d) => d < 110) && off(240, 250).every((d) => d > 300), `and the batfish are back with it (${txt(off(940, 300))} px off)`);
  // the same tap after the mouse has left: five seconds, and then no hand at all
  SL.hand(); SL.touch(240, 250, TOUCH.screen, 26); steps(SL, 55, 59);
  assert.ok(D.hand && D.pals.every((f) => f.hand), "the mouse gone, a tap still draws them");
  steps(SL, 59, 66);
  assert.ok(!D.hand && D.pals.every((f) => !f.hand), "and when its five seconds are over there is no hand");
  done();
});

// keeda, 29 Dec (7:13 AM Perth), on the photo batfish: "They look great". So the shoal's other fish get photographs the
// same way. As with the batfish there is no picture here: the shells, the room each fish is given, and the loader
// against a stand-in graphics card are what is checked.
test("each of the shoal's fish has a photograph: shells that map the whole picture, inside the room that fish is given, and a picture file that is there", () => {
  const { SL, done } = sea(1, "shoal"); done();
  const D = SL.debug(), names = Object.keys(D.PHOTOS);
  assert.deepEqual(names.sort(), ["anthias", "banner", "barracuda", "butterfly", "chromis", "clown", "damsel", "fusilier", "parrot", "pilot", "tang"], "every drawn kind of fish but the batfish, which has its own");
  for (const k of names) {
    const P = D.PHOTOS[k], g = D.photoMesh(k), half = g.n / 2;
    assert.ok(existsSync(new URL("../public/island/" + P.src, import.meta.url)), `${k}: ${P.src} is in the site`);
    assert.ok(g.n > 200 && g.n < 800, `${k}: a light mesh (${g.n} points)`);
    let lo = [9, 9], hi = [-9, -9], thick = 0, low = 0, high = 0, long = 0;
    for (let q = 0; q < g.n; q++) {
      const u = g.c[q * 4] / 255, v = g.c[q * 4 + 1] / 255; lo = [Math.min(lo[0], u), Math.min(lo[1], v)]; hi = [Math.max(hi[0], u), Math.max(hi[1], v)];
      assert.ok(Math.abs(g.f[q * 8] - u) < 0.003, `${k}: along the fish is across the picture, nose at its left edge`);
      assert.equal(Math.sign(g.f[q * 8 + 1]), q < half ? -1 : 1, `${k}: one shell for each flank`);
      thick = Math.max(thick, Math.abs(g.f[q * 8 + 1])); low = Math.min(low, g.f[q * 8 + 2]); high = Math.max(high, g.f[q * 8 + 2]); long = Math.max(long, g.f[q * 8]);
    }
    assert.deepEqual([lo, hi], [[0, 0], [1, 1]], `${k}: each shell shows the whole picture`);
    assert.ok(Math.abs((high - low) - P.h / P.w) < 0.003, `${k}: the picture is not stretched`);
    assert.ok(thick > 0.01 && thick < 0.12, `${k}: flat from side to side, as the fish is (${thick.toFixed(3)})`);
    assert.ok(-low <= D.kinds[k].below && long <= 1, `${k}: inside the room it is given when it swims (${(-low).toFixed(3)} below its middle, ${D.kinds[k].below} kept)`);
    assert.ok(!D.meshes[k + "Photo"] && D.meshes[k].verts > 100, `${k}: with no picture, the drawn fish swims`);
  }
  assert.deepEqual(D.photos, [], "no picture here, so none in use");
  // the deep sea keeps its drawn fish and the room they had
  const deep = sea(1, "deep"); deep.done();
  for (const k of names) { const m = deep.SL.debug().kinds[k].mesh; assert.equal(deep.SL.debug().kinds[k].below, Math.max(1.1 * m.h, m.h + 0.7 * m.dorsal, m.tail), `${k}: the deep sea's room is as it was`); }
});

// Review of PR 190 (nit): a picture the card refuses must not be drawn, and the page's other layers must find the
// unpacking flags and the active texture unit as they left them, whether the upload throws or fails quietly.
test("a fish's picture the graphics card refuses is not used, and the card is left as it was found", () => {
  for (const [how, fails] of [["goes well", false], ["throws", true], ["fails without throwing", true]]) {
    const state = { flip: 11, pre: 22, unit: 33 }, made = [], gone = [], bound = { 7: "the sea's own", 33: "another layer's" };
    let err = 0;
    const card = (g) => new Proxy(g, { get: (t, k) => ({
      NO_ERROR: 0, UNPACK_FLIP_Y_WEBGL: "flip", UNPACK_PREMULTIPLY_ALPHA_WEBGL: "pre", ACTIVE_TEXTURE: "unit", TEXTURE7: 7, TEXTURE_2D: "2d", TEXTURE_BINDING_2D: "binding", bindTexture: (where, tx) => { bound[state.unit] = tx; },
      getParameter: (name) => (name === "binding" ? bound[state.unit] : state[name]), pixelStorei: (name, v) => { state[name] = v; }, activeTexture: (u) => { state.unit = u; },
      createTexture: () => { const tx = { n: made.length }; made.push(tx); return tx; }, deleteTexture: (tx) => gone.push(tx),
      texImage2D: () => { if (how === "throws") throw new Error("not a picture"); if (fails) err = 1285; },
      getError: () => { const e = err; err = 0; return e; }, isContextLost: () => false,
    }[k] ?? t[k]) });
    const { SL, done } = sea(1, "shoal", false, card); done();
    const asked = [];
    SL.debug().photo("tang", "sea-tang.webp", function Picture() { asked.push(this); });
    const img = asked[0];
    assert.equal(img.src, "sea-tang.webp", "the picture is asked for");
    err = 1281;      // an older error, not this upload's
    img.onload();
    assert.deepEqual(state, { flip: 11, pre: 22, unit: 33 }, `upload ${how}: flags and active unit are as they were`);
    assert.deepEqual(bound, { 7: "the sea's own", 33: "another layer's" }, `upload ${how}: each unit holds the texture it held (review of PR 198)`);
    assert.deepEqual(SL.debug().photos, fails ? [] : ["tang"], `upload ${how}: the picture is ${fails ? "not " : ""}in use`);
    assert.equal(gone.length, fails ? 1 : 0, `upload ${how}: ${fails ? "the refused texture is given back" : "the texture is kept"}`);
  }
});

// keeda, 29 Dec (8:40 AM Perth): "I want all those other animals ... to be photorealistic as much as possible." The
// turtle, the manta and the ray wear a picture from above on their backs and one from below on their bellies (one
// over the other in one file); the thresher a side view. Checked here: the shells, not the pictures.
test("the turtle, manta, ray and thresher have photographs: a back and a belly each from its own half of the file, flapping where the drawn animal flaps", () => {
  const { SL, done } = sea(1, "shoal"); done();
  const D = SL.debug();
  assert.deepEqual(Object.keys(D.FLAT).sort(), ["manta", "ray", "thresher", "turtle"]);
  for (const k of Object.keys(D.FLAT)) {
    const P = D.FLAT[k], g = D.flatMesh(k), half = g.n / 2, wide = P.long * P.h / P.w;
    assert.ok(existsSync(new URL("../public/island/" + P.src, import.meta.url)), `${k}: ${P.src} is in the site`);
    assert.ok(g.n > 500 && g.n < 1400, `${k}: a light mesh (${g.n} points)`);
    const span = [[9, -9], [9, -9]]; let flap = 0, still = 0;
    for (let q = 0; q < g.n; q++) {
      const first = q < half, u = g.c[q * 4] / 255, v = g.c[q * 4 + 1] / 255, x = g.f[q * 8], y = g.f[q * 8 + 1], z = g.f[q * 8 + 2], w = g.f[q * 8 + 6];
      assert.ok(Math.abs((x - P.x0) / P.long - u) < 0.003, `${k}: along the animal is across the picture, nose at its left edge`);
      const sp = span[first ? 0 : 1]; sp[0] = Math.min(sp[0], v); sp[1] = Math.max(sp[1], v);
      if (P.views === 2) {
        if (first) assert.ok(z > g.f[(q + half) * 8 + 2], `${k}: the back lies above the belly everywhere`);
        assert.ok(Math.abs(y) <= wide / 2 + 1e-6, `${k}: no wider than its picture`);
        if (w > 0.5) flap++; if (w === 0) still++;
        if (Math.abs(y) < 0.03 * wide && x > P.x0 + 0.3 * P.long && x < P.x0 + 0.5 * P.long) assert.ok(w < 0.05, `${k}: its middle does not flap`);
      } else assert.equal(Math.sign(y), first ? -1 : 1, `${k}: one shell for each flank`);
    }
    if (P.views === 2) {
      assert.deepEqual(span.map((sp) => sp.map((v) => Math.round(v * 100) / 100)), [[0, 0.5], [0.5, 1]], `${k}: the back shows the upper picture, the belly the lower`);
      assert.ok(flap > 8 && still > 8, `${k}: flippers or wing tips flap (${flap} points) and the body does not (${still})`);
    } else assert.deepEqual(span, [[0, 1], [0, 1]], `${k}: each flank shows the whole picture`);
    assert.ok(!D.meshes[k + "Photo"] && D.meshes[k].verts > 100, `${k}: with no picture, the drawn animal swims`);
  }
  // an animal set out to be looked at is drawn where it was put, and may be touched like any other
  D.pose([{ name: "turtle", x: 0.2, y: -1, z: 6, hx: 1, hz: 0, len: 0.8, vis: 1 }]);
  D.pose();
});

// keeda, 29 Dec: "Even the coral would be cool if it was photorealistic". The coral keeps its coded shapes and wears a
// photograph of living coral skin, repeated over it. Checked here: that only coral takes it, and how the card is told
// to hold a picture that repeats.
test("the coral's skin: a picture that repeats, laid on coral only and only once it has come", () => {
  const calls = [], set = {};
  const card = (g) => new Proxy(g, { get: (t, k) => ({
    NO_ERROR: 0, REPEAT: "repeat", CLAMP_TO_EDGE: "clamp", TEXTURE_WRAP_S: "s", TEXTURE_WRAP_T: "t", TEXTURE_MIN_FILTER: "min", LINEAR_MIPMAP_LINEAR: "mips", LINEAR: "linear",
    texParameteri: (where, name, v) => { set[name] = v; }, generateMipmap: () => calls.push("mips"), getError: () => 0, isContextLost: () => false,
  }[k] ?? t[k]) });
  const { SL, done } = sea(1, "shoal", false, card); done();
  const D = SL.debug(), asked = [];
  assert.ok(existsSync(new URL("../public/island/sea-coral-skin.webp", import.meta.url)), "the picture is in the site");
  assert.match(D.frag, /if \(SKIN > \.5\) \{[^}]*texture2D\(GRAIN, wp\.xz/, "the grain is read only where SKIN is set, by the coral's own place");
  assert.match(D.shader, /wp = aP;/, "which the coral hands on from where it stands");
  D.photo("coralSkin", "sea-coral-skin.webp", function Picture() { asked.push(this); }, true); asked[0].onload();
  assert.deepEqual([set.s, set.t, set.min, calls], ["repeat", "repeat", "mips", ["mips"]], "a repeating picture repeats both ways and has its smaller copies made");
  D.photo("tang", "sea-tang.webp", function Picture() { asked.push(this); }); asked[1].onload();
  assert.deepEqual([set.s, set.t, set.min, calls], ["clamp", "clamp", "linear", ["mips"]], "an animal's picture does not repeat");
});

// Review of PR 201 (nit): the tests above build the photo meshes by hand, so they would pass with nothing asking for
// the pictures at all. Here the page's own path runs against a stand-in Image and a stand-in card: every kind's
// picture is asked for, and in the draw a kind changes to its photo mesh when its own picture has come, not before
// and not because another's has.
test("every photographed kind asks for its picture, and in the draw only a kind whose picture has come wears it", () => {
  const asked = [], draws = [];
  let elements = null, flag = 0;
  globalThis.Image = function Picture() { asked.push(this); };
  const card = (g) => new Proxy(g, { get: (t, k) => ({
    NO_ERROR: 0, ELEMENT_ARRAY_BUFFER: "elements", createBuffer: () => ({}), createTexture: () => ({}), getError: () => 0, isContextLost: () => false,
    getUniformLocation: (prog, name) => name, uniform1f: (where, v) => { if (where === "PHOTO") flag = v; },
    bindBuffer: (target, b) => { if (target === "elements") elements = b; }, drawElements: () => draws.push([elements, flag]),
  }[k] ?? t[k]) });
  let made;
  try { made = sea(1, "shoal", false, card); } finally { delete globalThis.Image; }
  const { SL, window, done } = made; done();
  const D = SL.debug(), kinds = ["bat", ...Object.keys(D.PHOTOS), ...Object.keys(D.FLAT)];
  assert.deepEqual(asked.map((i) => i.src).sort(), [...kinds.map((k) => (k === "bat" ? "sea-batfish.webp" : `sea-${k}.webp`)), "sea-coral-skin.webp"].sort(), "one request for each kind's picture and one for the coral's skin");
  eyes(window, 0, 0, -1); window.EXPLORE.set = () => {};
  D.pose(kinds.map((name, k) => ({ name, x: -1.5 + 0.2 * k, y: -1, z: 3, hx: 1, hz: 0, len: 0.3, vis: 1, ph: 0 })));
  const worn = () => { draws.length = 0; SL.drawLife([0, 1, 0], [0, 0, 0]);
    return kinds.filter((k) => {
      const photo = draws.filter(([b]) => b === D.meshes[k + "Photo"].i), drawn = draws.filter(([b]) => b === D.meshes[k].i);
      assert.ok(photo.length + drawn.length > 0 && !(photo.length && drawn.length), `${k} is drawn, in one mesh or the other`);
      assert.ok(photo.every(([, f]) => f === 1) && drawn.every(([, f]) => f === 0), `${k}: the picture is switched on for the photo mesh and off for the drawn one`);
      return photo.length > 0; }); };
  assert.deepEqual(worn(), [], "before any picture has come, every kind is drawn");
  const come = [];
  for (const k of kinds) {
    asked.find((i) => i.src === (k === "bat" ? "sea-batfish.webp" : `sea-${k}.webp`)).onload(); come.push(k);
    assert.deepEqual(worn().sort(), [...come].sort(), `after ${k}'s picture has come, it and those before it wear theirs, and no other`);
  }
});

// Review of PR 203: the skin was switched on once for the whole reef pass, so the sea stars, clams and anemones and
// the seagrass, which are drawn in that pass too, wore coral's cups. Each batch now says whether it is coral, and
// the draw switches the skin batch by batch. Checked in the draw itself, before and after the picture has come.
test("in the reef's draw the skin is on for coral batches only, and for none until the picture has come", () => {
  const asked = [], draws = [];
  let elements = null, skin = 0;
  globalThis.Image = function Picture() { asked.push(this); };
  const card = (g) => new Proxy(g, { get: (t, k) => ({
    NO_ERROR: 0, ELEMENT_ARRAY_BUFFER: "elements", createBuffer: () => ({}), createTexture: () => ({}), getError: () => 0, isContextLost: () => false,
    getUniformLocation: (prog, name) => name, uniform1f: (where, v) => { if (where === "SKIN") skin = v; },
    bindBuffer: (target, b) => { if (target === "elements") elements = b; }, drawElements: () => draws.push([elements, skin]),
  }[k] ?? t[k]) });
  let made;
  try { made = sea(1, "shoal", false, card); } finally { delete globalThis.Image; }
  const { SL, window, done } = made; done();
  const D = SL.debug(), all = D.heads.concat(D.lawns), plain = D.lawns.filter((l) => !l.skin);
  eyes(window, -0.2, 10.2 - 30, -1, [-0.2, 10.2]); window.EXPLORE.set = () => {};      // well back from the shoal, facing its middle: all of it is ahead
  assert.ok(D.heads.length > 40 && D.heads.every((h) => h.skin), "every coral head is coral");
  assert.equal(D.lawns.filter((l) => l.kind === "scatter" && l.skin).length, 6, "and the coral on the sand");
  assert.ok(plain.length >= 3 && plain.length <= 4, `the sea stars, clams and anemones and the seagrass lawns are not (${plain.length} batches)`);
  const pass = () => { draws.length = 0; SL.drawReef([0, 1, 0]);
    assert.equal(draws.length, all.length, "every batch is drawn");
    return draws.map(([b, on]) => [all.find((h) => h.buf.i === b), on]); };
  for (const [h, on] of pass()) assert.equal(on, 0, "no picture yet: nothing wears the skin");
  asked.find((i) => i.src === "sea-coral-skin.webp").onload();
  for (const [h, on] of pass()) assert.equal(on, h.skin ? 1 : 0, `a ${h.skin ? "coral" : "plain"} batch at ${h.x.toFixed(1)}, ${h.z.toFixed(1)} ${h.skin ? "wears" : "does not wear"} the skin`);
  // and within a coral batch, whatever sways (fans, whips) is left plain: the shader takes the skin off by the sway
  assert.match(D.shader, /hard = MODE < \.5 \? 1\. - clamp\(aW\.x \* 6\., 0\., 1\.\) : 0\.;/);
  assert.match(D.frag, /mix\(vec3\(1\.\), g \* 2\., \.8 \* hard\)/);
});
