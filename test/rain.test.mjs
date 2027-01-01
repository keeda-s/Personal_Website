// Rain falls. Where a drop is in its fall is worked out from the clock in the rain's vertex shader (world.js), so a speed that
// changes on the way winds the drop back up. The page's own storm (index.html) and the shader's own lines are run here as they stand.
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const read = (name) => readFileSync(new URL(`../public/island/${name}`, import.meta.url), "utf8")
const html = read("index.html"), world = read("world.js")
const cut = (source, from, to) => { const a = source.indexOf(from), b = source.indexOf(to, a); assert.ok(a >= 0 && b > a, `the page still has "${from}"`); return source.slice(a, b) }

const seeded = (s) => () => (s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296
const STEP = 1 / 20, DROPS = 300

// The page's storm: what it is made of, and the rain band at a moment of it.
const stormOf = (random) => new Function("Math", "rand", "rnd", "dayNumber", `let clock = 0;
  ${cut(html, "const storm = {", "const stormRoll")}${cut(html, "function beginStorm", "// Would a storm")}${cut(html, "const rainBand =", "// how hard it rains")}
  return { storm, KIND_NAMES, beginStorm, band: (t, now) => { clock = now; return rainBand(t) } }`)(
  Object.create(Math, { random: { value: random } }), (a, b) => a + random() * (b - a), (n) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v) }, 1)

// The shader's lines, as JavaScript: the rain's small functions, then the drop's own from its distance to whether it shows.
const js = (glsl) => glsl.replace(/\/\/.*$/gm, "")
  .replaceAll("uR.xy - uRv * age", "{ x: uR.x - uRv.x * age, y: uR.y - uRv.y * age }").replaceAll("uR.xy", "uR")
  .replace(/float (\w+)\(([^)]*)\)\s*\{/g, (_, name, args) => `function ${name}(${args.replace(/\b(float|vec2) /g, "")}) {`)
  .replace(/\bfloat (?=\w+ =)/g, "let ")
const functions = cut(world, "float rUB(", "float hh("), fall = cut(world, "float z = .45", "if (aT.x"), shows = world.match(/if \((aT\.x [^)]*)\) \{ gl_Position/)[1]
const streak = world.match(/vec3 vel = vec3\(wind \* v, -v, 0\.\)(?: \* ([^;]+))?;/)[1] || "1."
const camera = world.match(/const HZ = [\d.]+, F = [\d.]+/)[0]
const feed = cut(world, "{ const R0 = UR.uR.value", "UG.uWet.value = rn.wet")
const rain = new Function(`const { min, max, pow, sqrt, exp, floor, abs } = Math, fract = (x) => x - floor(x), mix = (a, b, k) => a + (b - a) * k;
  const clamp = (x, a, b) => min(b, max(a, x)), smoothstep = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k) };
  class V { constructor(x = 0, y = 0) { this.set(x, y) } set(x, y, z, w) { Object.assign(this, { x, y, z, w }) } lerp(o, k) { this.x = mix(this.x, o.x, k); this.y = mix(this.y, o.y, k) } }
  const THREE = { Vector2: V }, UR = { uR: { value: new V(-1, -1) }, uRv: { value: new V() }, uP: { value: new V() }, uFat: {} };
  ${camera}; let uT, uFat; const uR = UR.uR.value, uRv = UR.uRv.value, uP = UR.uP.value; uR.z = 0;
  ${js(functions)}
  return { next(rn, o) { ${feed} uFat = UR.uFat.value; uT = o.clock },
    drop(aS, aT) { ${js(fall)} return { c, sz, u: rU(z), shown: !(${js(shows)}), streak: v * ${js(streak)} } } }`)

function watch(kind, opened) {
  const random = seeded(opened * 31 + kind.length), page = stormOf(random), sky = rain()
  const drops = Array.from({ length: DROPS }, () => ({ aS: { x: random(), y: random(), z: random(), w: random() }, aT: { x: random() }, c: -Infinity }))
  page.beginStorm(opened, 0, 0, kind)
  const seen = { all: 0, front: 0, tail: 0, up: 0 }, streaks = { front: [], tail: [] }
  for (let t = 0, clock = opened; t < 1; t += STEP / page.storm.dur, clock += STEP) {
    sky.next(page.band(t, clock), { dt: STEP, clock })
    for (const d of drops) {
      const now = sky.drop(d.aS, d.aT), part = now.u < .1 ? "front" : now.u > .8 ? "tail" : null
      if (now.shown) {
        seen.all++; if (part) { seen[part]++; streaks[part].push(now.streak) }
        if (now.c < d.c) seen.up++      // c counts whole falls and the part of this one: landing and starting again adds to it too
      }
      d.c = now.c
    }
  }
  const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length
  return { ...seen, frontStreak: mean(streaks.front), tailStreak: mean(streaks.tail) }
}

for (const kind of stormOf(seeded(1)).KIND_NAMES) for (const minutes of [1, 20]) test(`${kind}, ${minutes} min after the page opened: no drop moves up, and the front's streaks are the longest`, () => {
  const s = watch(kind, minutes * 60)
  assert.ok(s.front > 300 && s.tail > 300, `drops seen at the front ${s.front}, at the tail ${s.tail}`)
  assert.equal(s.up, 0, `${(100 * s.up / s.all).toFixed(0)}% of the drops seen moved up`)
  assert.ok(s.frontStreak > s.tailStreak * 1.15, `front ${s.frontStreak}, tail ${s.tailStreak}`)
})
