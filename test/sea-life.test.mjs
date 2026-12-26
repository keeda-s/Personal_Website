// The island's sea life, run without a browser: nothing may swim through coral or under the sand.
// The same sea every run: the page's own random numbers are replaced by a fixed sequence.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

function sea(seed, query = "") {
  let s = seed >>> 0;
  const random = Math.random;
  Math.random = () => (s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296;
  const noop = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : noop), apply: () => noop });
  const gl = new Proxy({}, { get: (t, k) => (k === "getShaderParameter" || k === "getProgramParameter" ? () => true : typeof k === "string" && k === k.toUpperCase() ? 1 : () => noop) });
  const window = { addEventListener() {}, EXPLORE: { GLSL: "", h: 1, x: 0, z: 0 } };
  new Function("window", "document", "EXPLORE", "setTimeout", readFileSync(new URL("../public/island/sea-life.js", import.meta.url), "utf8"))(window, { readyState: "loading" }, window.EXPLORE, () => 0);
  const SL = window.SEALIFE;
  SL.init(gl, { HZ: 0.5911, F: 2.2, A: 1928 / 1072, small: false, params: new URLSearchParams(query), fear: () => [0, 0], ring() {} });
  SL.rush();
  return { SL, done: () => (Math.random = random) };
}
// the coral heads an animal's middle is over, other than the one it has come to
const under = (SL, a, but) => SL.debug().heads.filter((h) => h !== but && Math.hypot(h.x - a.x, h.z - a.z) < h.r);

for (const [name, query, who, belly] of [["the turtle, coming to graze on the reef flat", "turtle", "turtle", 0.06], ["the turtle, on its way to the meadow", "turtle=grass", "turtle", 0.06], ["the turtle, in from the open sea across the garden", "", "turtle", 0.06], ["the manta ray, coming to be cleaned", "manta", "manta", 0.07]]) {
  test(`${name}, passes over coral and never through it`, () => {
    const { SL, done } = sea(query ? 3 : 4, query);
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
  const { SL, done } = sea(3, "manta");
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

test("nothing swims through the stones: reef fish, parrotfish, fusiliers, barracuda, the turtle and the manta ray", () => {
  for (const query of ["turtle", "turtle=grass", "manta"]) {
    const { SL, done } = sea(5, query);
    let seen = 0;
    for (let now = 0.05; now < 300; now += 0.05) {
      SL.step(0.05, now, { night: 0, storm: 0, busy: false, whale: null, threats: [] });
      const d = SL.debug();
      for (const a of [...d.locals, ...d.stream, ...d.wheel, ...d.rays, d.turtle, d.manta]) {
        if (!a) continue;
        if (a === d.turtle || a === d.manta) seen++;
        assert.ok(!inStone(SL, a, 0.02), `${a.kind || (a === d.turtle ? "turtle" : a === d.manta ? "manta" : "ray")} is inside a stone at ${a.x.toFixed(2)}, ${a.y.toFixed(2)}, ${a.z.toFixed(2)}, ${now.toFixed(1)} s (${query})`);
      }
    }
    done();
    assert.ok(seen > 200, "the visitor came");
  }
});

test("dolphins go through between the stones, one behind the other; the whale shark goes right round the island", () => {
  const { SL, done } = sea(2, "dolphins=gap");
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
  const { SL: S2, done: done2 } = sea(4, "dolphins=round");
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
