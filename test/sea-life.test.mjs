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
    const { SL, done } = sea(3, query);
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
  const bar = (x, z) => Math.exp(-(((x - 6.4) / 2.6) ** 2) - ((z - 8.6) / 2.2) ** 2);
  for (const k of ["2.2, 6.5", "-.89 * (P.x + .6) + .45 * a - 2.", "vec2(6.4, 8.6)) / vec2(2.6, 2.2)", ".7 + 2.3 *", "- .32 * seaBar"]) assert.ok(SL.map.GLSL.includes(k), `the shader still says ${k}`);
  for (let x = -16; x <= 16; x += 1.7) for (let z = -2; z <= 24; z += 1.3) assert.ok(Math.abs(SL.map.floor(x, z) + (0.7 + 2.3 * sm(2.2, 6.5, edge(x, z)) - 0.32 * bar(x, z))) < 1e-9);
});
