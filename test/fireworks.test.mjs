// The fireworks look, run without a browser on a stepped clock. Light that flashes more than three times a second can
// bring on a seizure, so whatever the strength, the peak or a stalled frame, that may never happen.
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const code = readFileSync(new URL("../public/island/sky-events.js", import.meta.url), "utf8")
const MIDNIGHT = Date.parse("2026-12-31T16:00:00Z"), MINUTE = 60_000

// The sky layer on a page of nothing, with one fireworks event on. step(ms) moves both clocks and draws a frame.
async function sky({ from = MIDNIGHT, reduced = false, ...over } = {}) {
  let ms = 0
  const noop = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : noop), set: () => true, apply: () => noop })
  const el = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, parentNode: { insertBefore() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280 }), offsetWidth: 1280 },
    getContext: () => noop, getBoundingClientRect: () => ({ left: 0, top: 0 }), setAttribute() {}, appendChild() {}, insertBefore() {}, clientWidth: 1280, clientHeight: 720 })
  const document = { readyState: "complete", head: el(), body: el(), currentScript: null, getElementById: (id) => (id === "world" ? el() : null), createElement: el, querySelectorAll: () => [], addEventListener() {} }
  const event = { id: "new-year", kind: "fireworks", title: "New year", start: "2026-12-31T11:00:00Z", end: "2026-12-31T20:00:00Z", peak: "2026-12-31T16:00:00Z", strength: 1, ...over }
  class Clock extends Date { static now() { return from + ms } }
  const window = {}
  const host = { window, document, location: { search: "", href: "https://example.org/" }, matchMedia: () => ({ matches: reduced }), performance: { now: () => ms }, Date: Clock, innerWidth: 1280, innerHeight: 720,
    devicePixelRatio: 1, addEventListener() {}, setInterval() {}, fetch: async () => ({ ok: true, json: async () => ({ events: [event] }) }) }
  new Function(...Object.keys(host), code)(...Object.values(host))
  const SKY = window.SKYEVENTS
  await SKY.load("sky-events.json")
  const opened = new Map()      // each burst once, with when it was first drawn open
  return {
    SKY, opened: () => [...opened.values()],
    step(by, night = 1, storm = 0) {
      ms += by
      SKY.frame({ dt: by / 1000, night, storm, sky: { x: 0, y: 0, w: 1280, h: 426, isle: [349, 891] } })
      for (const b of SKY.state.live[0]?.shells || []) if (b.t != null && !opened.has(b)) opened.set(b, ms)
    },
  }
}
const mostInASecond = (times) => Math.max(0, ...times.map((t) => times.filter((u) => u >= t && u <= t + 1000).length))

for (const [name, frame, stalls] of [["60 frames a second", 16.7, []], ["4 frames a second", 250, []], ["one frame a second", 1000, []],
  ["a frame that stalls for ten seconds, then others", 16.7, [20_000, 21_000, 60_000]], ["a phone asleep for an hour", 33, [40_000]]]) {
  test(`never more than three bursts in a second at full strength: ${name}`, async () => {
    const s = await sky()
    for (let t = 0, i = 0; t < 4 * MINUTE; t += frame) {
      const stall = t >= stalls[i] ? (i++, name.includes("hour") ? 60 * MINUTE : 10_000) : 0
      s.step(frame + stall)
    }
    const times = s.opened()
    assert.ok(times.length > 60, `only ${times.length} bursts in four minutes: this proves nothing`)
    assert.ok(mostInASecond(times) <= 3, `${mostInASecond(times)} bursts in one second`)
  })
}

test("ten shells ready at the same moment still open apart", async () => {
  const s = await sky()
  while (!s.SKY.state.live[0]?.shells.length) s.step(50)
  const l = s.SKY.state.live[0], [one] = l.shells
  l.shells = Array.from({ length: 10 }, () => ({ ...one, t: null }))
  for (let t = 0; t < 15_000; t += 16.7) s.step(16.7)
  assert.ok(s.opened().length >= 10, `only ${s.opened().length} opened`)
  assert.ok(mostInASecond(s.opened()) <= 3, `${mostInASecond(s.opened())} bursts in one second`)
})

test("the display is fullest around its peak, and fades after it", async () => {
  const bursts = async (minutes, over) => {
    const s = await sky({ from: MIDNIGHT + minutes * MINUTE, ...over })
    for (let t = 0; t < 3 * MINUTE; t += 50) s.step(50)
    return s.opened().length
  }
  const [early, peak, later, late, plain] = [await bursts(-120), await bursts(0), await bursts(25), await bursts(120), await bursts(0, { peak: undefined })]
  assert.ok(early > 5 && early < peak / 3, `${early} two hours before, ${peak} at midnight`)
  assert.ok(later < peak * .7 && later > late, `${peak} at midnight, ${later} at 0:25, ${late} at 2:00`)
  assert.ok(late > 5, `${late} at 2:00`)
  assert.ok(plain > 5 && plain < peak / 2, `${plain} without a peak`)
})

test("no burst by day, in a full storm, outside its hours or with reduced motion", async () => {
  for (const [why, over, night, storm] of [["by day", {}, 0, 0], ["in a storm", {}, 1, 1], ["before its start", { from: MIDNIGHT - 6 * 60 * MINUTE }, 1, 0], ["after its end", { from: MIDNIGHT + 5 * 60 * MINUTE }, 1, 0], ["with reduced motion", { reduced: true }, 1, 0]]) {
    const s = await sky(over)
    for (let t = 0; t < MINUTE; t += 50) s.step(50, night, storm)
    assert.equal(s.opened().length, 0, why)
  }
})
