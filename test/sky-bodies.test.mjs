// The sun and the moon stand where they really do. Checked against moments whose sky is known.
import test from "node:test"
import assert from "node:assert/strict"
import "../public/island/sky-bodies.js"

const { at, next, ahead, placeOf } = globalThis.SKYBODIES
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

test("where the moon stays up for days, its next set is still found", () => {
  const set = next(new Date("2026-01-01T12:00:00Z"), 64.15, -21.94)
  assert.equal(set.rises, false)
  near(set.at.getTime() / 60000, Date.parse("2026-01-04T12:53:00Z") / 60000, 5, "moonset, in minutes")
})

test("the sky is the city's own, not that of the water its swell comes from", () => {
  const { sky, lat, lon } = placeOf("Europe/Berlin")
  assert.notDeepEqual(sky, { lat, lon })
  const now = new Date("2026-12-26T07:25:00Z")
  near(deg(at(now, sky.lat, sky.lon).sun.alt), 0.1, 0.2, "sun over Berlin")
  near(next(now, sky.lat, sky.lon).at.getTime() / 60000, Date.parse("2026-12-26T09:17:00Z") / 60000, 2, "moonset in Berlin, in minutes")
  assert.deepEqual(placeOf("Asia/Calcutta"), placeOf("Asia/Kolkata"))
  assert.equal(placeOf("Antarctica/Troll").sky, null)
})

test("the page opens towards what can be seen", () => {
  const facing = (when) => { const sky = at(new Date(when), ...PERTH); return ahead(sky) === sky.sun ? "sun" : "moon" }
  assert.equal(facing("2026-12-22T12:00:00Z"), "moon")    // 8 pm: the sun 7.6 degrees down, the moon up on the other side
  assert.equal(facing("2026-12-26T00:08:00Z"), "sun")
  assert.equal(facing("2026-12-26T12:00:00Z"), "sun")     // 8 pm, the moon not up yet: the afterglow
  assert.equal(facing("2026-12-26T15:30:00Z"), "moon")
})
