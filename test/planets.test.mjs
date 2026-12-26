// The planets look, run without a browser: what is drawn comes from `bodies` alone, steady, in order of brightness, and
// only while the event is on. How it looks and where it settles in the real scene is the smoke test's part.
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const code = readFileSync(new URL("../public/island/sky-events.js", import.meta.url), "utf8")
const NOW = Date.parse("2027-02-15T14:00:00Z"), HOUR = 3600_000
const ALL = ["venus", "jupiter", "mars", "saturn", "mercury"]      // brightest first
const box = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height, width, height })
const NAMES = [box(330, 80, 70, 70), box(780, 50, 110, 70), box(1030, 190, 110, 60)]

// The sky layer on a page that has only the projects' names. draw() gives the pictures put on the canvas behind the island.
async function sky(events, { reduced = false, search = "", w = 1280, h = 426, names = NAMES } = {}) {
  let ms = 1000, drawn = []
  const noop = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : noop), set: () => true, apply: () => noop })
  const ctx = (canvas) => new Proxy({ globalAlpha: 1 }, { set: (t, k, v) => ((t[k] = v), true), get: (t, k) => ({
    globalAlpha: t.globalAlpha,
    createImageData: (cw, ch) => ({ data: new Uint8ClampedArray(cw * ch * 4) }),
    putImageData: (img) => { canvas.light = img.data },
    drawImage: (pic, x, y, size) => { if (canvas.className === "skyev-back") drawn.push({ pic, x: x + size / 2, y: y + size / 2, size, alpha: +t.globalAlpha.toFixed(4) }) },
  })[k] ?? noop })
  const el = () => { const e = { style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, parentNode: { insertBefore() {}, getBoundingClientRect: () => box(0, 0, w, 720), offsetWidth: w },
    getBoundingClientRect: () => box(0, 0, w, 720), setAttribute() {}, appendChild() {}, insertBefore() {}, clientWidth: w, clientHeight: 720 }; const c = ctx(e); e.getContext = () => c; return e }
  const document = { readyState: "complete", head: el(), body: el(), currentScript: null, getElementById: (id) => (id === "world" ? el() : null), createElement: el,
    querySelectorAll: (q) => (q.includes(".pstar") ? names.map((b) => ({ getBoundingClientRect: () => b })) : []), addEventListener() {} }
  class Clock extends Date { static now() { return NOW } }
  const window = {}
  const host = { window, document, location: { search, href: "https://example.org/" }, matchMedia: () => ({ matches: reduced }), performance: { now: () => ms }, Date: Clock, innerWidth: w, innerHeight: 720,
    devicePixelRatio: 1, addEventListener() {}, setInterval() {}, fetch: async () => ({ ok: true, json: async () => ({ events }) }) }
  new Function(...Object.keys(host), code)(...Object.values(host))
  const SKY = window.SKYEVENTS
  await SKY.load("sky-events.json")
  // each planet's own picture, to tell which one was drawn
  const hue = (light) => { const s = [0, 0, 0]; for (let i = 0; i < light.length; i += 4) for (let j = 0; j < 3; j++) s[j] += light[i + j] * light[i + 3]; return s.map((v) => v / s[0]) }
  const known = ALL.map((name) => { const c = { width: 256, height: 256 }; const g = ctx(c); c.getContext = () => g; SKY.paintPlanet(c, name, true); return [name, hue(c.light)] })
  const nameOf = (pic) => { const [, g, b] = hue(pic.light); return known.map(([n, k]) => [Math.hypot(k[1] - g, k[2] - b), n]).sort((p, q) => p[0] - q[0])[0][1] }
  const frame = (state) => SKY.frame({ dt: .1, night: 1, storm: 0, sky: { x: 0, y: 0, w, h, isle: [w * .27, w * .7] }, ...state })
  return {
    SKY,
    draw(state = {}, frames = 90) {
      for (let i = 0; i < frames; i++) { ms += 100; drawn = []; frame(state) }
      return drawn.filter(({ pic }) => pic.light).map(({ pic, ...at }) => ({ ...at, name: nameOf(pic), light: at.alpha * at.size ** 2 * pic.light.reduce((s, v, i) => s + (i % 4 === 3 ? v : 0), 0) }))
    },
    answers() {
      const at = {}
      for (let y = 0; y < h; y += 6) for (let x = 0; x < w; x += 6) { const hit = SKY.at(x, y); if (hit) (at[hit.ev.kind] ||= []).push([x, y]) }
      return at
    },
  }
}
const pick = (bodies, over = {}) => ({ id: over.kind || "planets", kind: "planets", bodies, title: "Venus, Saturn and Mercury", blurb: "Jupiter", start: new Date(NOW - HOUR).toISOString(), end: new Date(NOW + HOUR).toISOString(), ...over })

for (const [bodies, over] of [[["mars"]], [["mars", "jupiter"]], [["jupiter", "mars", "saturn"]], [["venus", "saturn"], { kind: "conjunction" }]]) for (const scene of [undefined, { at: [.3, .2] }]) {
  test(`draws ${bodies.join(" and ")}${over ? " meeting" : ""}${scene ? " where asked" : ""}, whatever the words say, in one group clear of the names`, async () => {
    for (const screen of [{}, { w: 360, h: 496, names: [box(40, 210, 70, 80), box(130, 90, 110, 70), box(230, 210, 110, 80)] }]) {
      const s = await sky([pick(bodies, { ...over, scene })], screen), all = s.draw()
      assert.deepEqual(all.map((p) => p.name), bodies)
      for (const { x, y } of all) {
        for (const b of screen.names || NAMES) assert.ok(Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom)) > 10, `at ${x}, ${y}`)
        assert.equal(s.SKY.at(x, y)?.ev.title, "Venus, Saturn and Mercury")
      }
    }
  })
}

test("in one event Venus is the brightest, then Jupiter, Mars, Saturn and Mercury", async () => {
  for (const [i, bright] of ALL.entries()) for (const dim of ALL.slice(i + 1)) {
    const [a, b] = (await sky([pick([dim, bright])])).draw()
    assert.ok(b.light > a.light * 1.1 && b.size > a.size, `${bright} beside ${dim}`)
  }
})

test("they shine steadily, and stand still", async () => {
  for (const reduced of [false, true]) {
    const s = await sky([pick(["mars", "jupiter"])], { reduced }), first = s.draw({}, 200)
    for (let i = 0; i < 60; i++) assert.deepEqual(s.draw({}, 3), first)
  }
})

test("nothing shows and nothing answers by day, in a storm, outside its hours, under water or turned off", async () => {
  const at = (h) => new Date(NOW + h * HOUR).toISOString()
  for (const [why, over, state, options] of [["by day", {}, { night: 0 }], ["in a full storm", {}, { storm: 1 }], ["before its start", { start: at(1), end: at(2) }], ["after its end", { start: at(-2), end: at(-1) }], ["turned off", {}, {}, { search: "?noskyevents" }]]) {
    const s = await sky([pick(["mars", "jupiter"], over)], options)
    assert.deepEqual([s.draw(state), s.answers()], [[], {}], why)
  }
  const s = await sky([pick(["mars"])])
  s.draw({ above: () => false })
  assert.deepEqual(s.answers(), {}, "under water")
})

test("bodies that are not one to three different planets draw no planet at all, and neither do plain kinds", async () => {
  for (const ev of [...[undefined, [], "mars", ["mars", "mars"], ["moon", "mars"], ["uranus"], ["toString"], ["mars", "venus", "saturn", "jupiter"]].map((b) => pick(b)), pick(undefined, { kind: "notable" }), pick(["mars"], { kind: "planet-lineup" }), pick(["moon", "mars"], { kind: "conjunction" })])
    assert.deepEqual((await sky([ev])).draw(), [], JSON.stringify([ev.kind, ev.bodies]))
})

test("beside a meeting at the moon and a spacecraft, each stands apart and opens its own card", async () => {
  const moon = [900, 180, 60]
  for (const order of [[0, 1, 2], [2, 1, 0]]) {
    const events = [pick(["mars", "jupiter"], { scene: { at: [.7, .4] } }), pick(["moon", "venus"], { kind: "conjunction" }), pick(undefined, { kind: "spacecraft", scene: { at: [.7, .4] } })]
    const s = await sky(order.map((i) => events[i]))
    s.draw({ moon })
    const found = s.answers()
    assert.deepEqual(Object.keys(found).sort(), ["planets", "spacecraft"])
    assert.ok(Object.values(found).flat().every(([x, y]) => Math.hypot(x - moon[0], y - moon[1]) > moon[2] - 6), "over the moon")
    for (const l of s.SKY.state.live.filter((l) => l.at)) assert.equal(s.SKY.at(l.at.x, l.at.y), l)
    const [a, b] = s.SKY.state.live.filter((l) => l.at).map((l) => l.at)
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > (a.h + b.h) * .45, JSON.stringify([a, b]))
  }
})
