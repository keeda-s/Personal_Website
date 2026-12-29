// A storm never covers the moment a sky event is about. The page's own weather (index.html, from the day's number to stepStorm)
// is cut out of the page and run with the real sky-events.js, both on one stepped clock, in Perth.
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const read = (name) => readFileSync(new URL(`../public/island/${name}`, import.meta.url), "utf8")
const html = read("index.html"), layer = read("sky-events.js")
const cut = (from, to) => { const a = html.indexOf(from), b = html.indexOf(to, a); assert.ok(a >= 0 && b > a, `the page still has "${from}"`); return html.slice(a, b) }
const weather = cut("const dayNumber =", "// ") + cut("const storm = {", "// ---------- the moon: its real phase")
const MINUTE = 60_000, MIDNIGHT = Date.parse("2026-12-31T16:00:00Z")
const NEW_YEAR = { id: "new-year", kind: "fireworks", title: "New year", start: "2026-12-31T11:30:00Z", end: "2026-12-31T20:00:00Z", peak: "2026-12-31T16:00:00Z", strength: .8 }

// The page, opened `minutes` from midnight. run(n) lets n minutes pass; `events` null is a list that never loads.
async function open(minutes, { events = [NEW_YEAR], search = "", seed = 7 } = {}) {
  let ms = 0, s = seed
  const from = MIDNIGHT + minutes * MINUTE, minute = () => minutes + ms / MINUTE
  const chance = Object.create(Math, { random: { value: () => (s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296 } })
  const noop = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : noop), set: () => true, apply: () => noop })
  const el = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, parentNode: { insertBefore() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280 }), offsetWidth: 1280 },
    getContext: () => noop, getBoundingClientRect: () => ({ left: 0, top: 0 }), setAttribute() {}, appendChild() {}, insertBefore() {}, clientWidth: 1280, clientHeight: 720, width: 1280, height: 720 })
  const document = { readyState: "complete", head: el(), body: el(), currentScript: null, getElementById: (id) => (id === "stars" || id === "scene" ? null : el()), createElement: el, querySelectorAll: () => [], addEventListener() {} }
  class Clock extends Date { constructor(...a) { super(...(a.length ? a : [from + ms])) } static now() { return from + ms } getTimezoneOffset() { return -480 } }
  const window = {}, timers = [], list = { events }
  const host = { window, document, location: { search, href: "https://example.org/" }, matchMedia: () => ({ matches: false }), performance: { now: () => ms }, Date: Clock, Math: chance, innerWidth: 1280, innerHeight: 720,
    devicePixelRatio: 1, addEventListener() {}, setInterval: (f) => timers.push(f), fetch: async () => { if (!list.events) throw new Error("no network"); return { ok: true, json: async () => list } } }
  // As in the page, the storm is booked first: the events are not known yet.
  const page = { ...host, params: new URLSearchParams(search), rand: (a, b) => a + chance.random() * (b - a), A: 1.8, F: 1, HZ: .6, small: false, WORLD3D: true, cloudCanvas: el(), worldCanvas: el() }
  Object.defineProperty(page, "SKYEVENTS", { enumerable: true, get: () => new Proxy({}, { get: (t, k) => window.SKYEVENTS[k] }) })
  const P = new Function(...Object.keys(page), `let clock = 0;\n${weather}\nreturn { storm, stormyDay, toggleStorm, stepStorm, tick: (dt) => { clock += dt; } }`)(...Object.values(page))
  new Function(...Object.keys(host), layer)(...Object.values(host))
  const SKY = window.SKYEVENTS
  await SKY.load("sky-events.json")
  const wet = [], bursts = [], known = new Set()      // the minutes, counted from midnight, with a storm in the sky, and those a burst opened in
  return {
    P, SKY, list, wet, bursts,
    run(n) {
      for (const until = ms + n * MINUTE; ms < until;) {
        ms += 100; P.tick(.1); P.stepStorm(.1)
        if (ms % MINUTE === 0) timers.forEach((f) => f())
        const level = Math.max(P.storm.level, P.storm.build * .6)
        if (level > .01) wet.push(minute())
        SKY.frame({ dt: .1, night: 1, storm: level, sky: { x: 0, y: 0, w: 1280, h: 426, isle: [349, 891] } })
        for (const b of SKY.state.live.flatMap((l) => l.shells || [])) if (b.t != null && !known.has(b)) { known.add(b); bursts.push(minute()) }
      }
      return this
    },
  }
}
const between = (list, a, b) => list.filter((m) => m >= a && m <= b).length

test("31 December 2026 is a stormy day in Perth", async () => assert.ok((await open(-180)).P.stormyDay))

for (const minutes of [-12, -10, -8, -3]) test(`opened ${-minutes} minutes before midnight on New Year's Eve: no storm, and the fireworks are drawn`, async () => {
  for (const seed of [1, 2, 3]) {      // the storm's start and length are chance
    const s = (await open(minutes, { seed: seed * 7919 })).run(25)
    assert.equal(s.wet.length, 0, `a storm from ${s.wet[0]} minutes (seed ${seed})`)
    assert.ok(between(s.bursts, 0, 5) > 20, `${between(s.bursts, 0, 5)} bursts in five minutes (seed ${seed})`)
  }
})

// 1 January is no stormy day, so this peak stands earlier on the 31st.
test("opened 10 minutes after a peak there is no storm, and 40 minutes after it there is", async () => {
  const after = async (minutes) => (await open(-60, { events: [{ ...NEW_YEAR, peak: new Date(MIDNIGHT - (60 + minutes) * MINUTE).toISOString() }] })).run(15)
  assert.equal((await after(10)).wet.length, 0)
  assert.ok((await after(40)).wet.length > 1000)
})

test("opened at 9 pm it still storms, and is over long before midnight", async () => {
  const s = (await open(-180)).run(40)
  assert.ok(s.wet.length > 1000)
  assert.ok(s.wet.at(-1) < -150)
})

const planet = { ...NEW_YEAR, id: "venus", kind: "planets", bodies: ["venus"], peak: undefined }
for (const [why, events] of [["no event is on", []], ["the event has no peak", [planet]], ["the events never load", null], ["the peak is days away", [{ ...NEW_YEAR, peak: "2027-01-03T19:00:00Z" }]]]) {
  test(`the storm comes as it always did when ${why}`, async () => {
    const s = (await open(-10, { events })).run(20)
    assert.ok(between(s.wet, -10, 5) > 1000)
  })
}

test("the Thunderstorm button and ?storm= bring a storm at midnight all the same", async () => {
  const pressed = (await open(-10)).run(9)
  assert.equal(pressed.wet.length, 0)
  pressed.P.toggleStorm(); pressed.run(1.5)
  assert.ok(between(pressed.wet, -1, .5) > 300, "the button, after the date's storm was called off")
  const early = (await open(-10)).run(.1)
  early.P.toggleStorm(); early.run(.2)
  assert.ok(early.wet.length > 100, "the button, before the date's storm was due")
  const held = (await open(-1, { search: "?storm=0.6" })).run(2)
  assert.ok(between(held.wet, 0, 1) > 590, "?storm=0.6")
})

test("a storm under way is never cut off when the list of events is read again", async () => {
  const s = await open(-10, { events: [] })
  s.run(6)
  assert.ok(s.P.storm.t > 0 && s.P.storm.t < 1)
  s.list.events = [NEW_YEAR]
  await s.SKY.load("sky-events.json")
  assert.equal(s.SKY.live.length, 1)
  let last = s.P.storm.t
  while (s.P.storm.t < 1) { s.run(.1); assert.ok(s.P.storm.t > last, "it goes on to its end"); last = s.P.storm.t }
})
