// The sun and the moon stand where they really do. Checked against moments whose sky is known.
import test from "node:test"
import assert from "node:assert/strict"
import "../public/island/sky-bodies.js"

const { at, next } = globalThis.SKYBODIES
const deg = (x) => (x * 180) / Math.PI
const PERTH = [-31.95, 115.86]
const near = (got, want, by, what) => assert.ok(Math.abs(got - want) <= by, `${what}: ${got}, not ${want}`)

test("in a total eclipse the moon covers the sun", () => {
  for (const [when, lat, lon] of [["2024-04-08T18:17:20Z", 25.3, -104.1], ["2028-07-22T02:55:40Z", -15.6, 126.7]]) {
    const { sun, moon } = at(new Date(when), lat, lon)
    near(deg(moon.alt), deg(sun.alt), 0.2, `${when}, height`)
    near(deg(moon.az - sun.az) * Math.cos(sun.alt), 0, 0.2, `${when}, direction`)
    assert.ok(moon.lit < 0.001)
  }
})

test("a summer day in Perth: the sun is in the east at 8 am, nearly overhead at noon, going down in the south-west at 7:20 pm", () => {
  const sky = (when) => at(new Date(when), ...PERTH).sun
  const morning = sky("2026-12-26T00:08:00Z"), noon = sky("2026-12-26T04:18:00Z"), evening = sky("2026-12-26T11:20:00Z")
  near(deg(morning.az), 97.7, 0.5, "morning direction"); near(deg(morning.alt), 35, 0.5, "morning height")
  near(deg(noon.alt), 81.4, 0.5, "noon height")
  near((deg(evening.az) + 360) % 360, 242.1, 0.5, "evening direction"); near(deg(evening.alt), 0, 0.5, "evening height")
})

test("the next rise and set of the moon follow each other, and it crosses the horizon then", () => {
  const down = new Date("2026-12-26T00:08:00Z")
  assert.ok(at(down, ...PERTH).moon.alt < 0)
  const rise = next(down, ...PERTH), set = next(rise.at, ...PERTH)
  assert.equal(rise.rises, true); assert.equal(set.rises, false)
  near(rise.at.getTime() / 60000, Date.parse("2026-12-26T13:37:41Z") / 60000, 2, "moonrise, in minutes")
  for (const { at: t } of [rise, set]) near(deg(at(t, ...PERTH).moon.alt), -0.83, 0.1, "height as it crosses")
})
