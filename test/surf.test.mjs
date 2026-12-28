import test from "node:test"
import assert from "node:assert/strict"
import "../public/island/sky-bodies.js"
import "../public/island/surf.js"

const { spotFor, read } = globalThis.SURF, HOUR = 3600
const t0 = Date.UTC(2026, 11, 27, 16) / 1000, times = Array.from({ length: 48 }, (_, i) => t0 + i * HOUR)
const marine = (more) => ({ utc_offset_seconds: 8 * HOUR, hourly: { time: times, swell_wave_height: times.map((_, i) => 2 + i / 10), swell_wave_period: times.map(() => 13), swell_wave_direction: times.map(() => 230), sea_level_height_msl: times.map((_, i) => Math.cos((i - 20.25) / 24 * 2 * Math.PI)), ...more } })
const wind = { hourly: { time: times, wind_speed_10m: times.map((_, i) => i), wind_direction_10m: times.map(() => 90), wind_gusts_10m: times.map(() => 40) } }

test("Perth's sea is Yallingup's open coast, not the water behind Rottnest", () => {
  const spot = spotFor(globalThis.SKYBODIES.placeOf("Australia/Perth"))
  assert.equal(spot.name, "Yallingup")
  assert.deepEqual([spot.lat, spot.lon], [-33.53, 114.76])
})

test("everyone else keeps the water near them, and a place without one has none", () => {
  const sydney = globalThis.SKYBODIES.placeOf("Australia/Sydney"), spot = spotFor(sydney)
  assert.deepEqual([spot.name, spot.lat, spot.lon, spot.shore], ["near Sydney", sydney.lat, sydney.lon, undefined])
  assert.equal(spotFor(globalThis.SKYBODIES.placeOf("Mars/Olympus")), null)
})

test("an exact place is Yallingup only when it is close by", () => {
  const at = (lat, lon) => spotFor({ name: "your spot", lat, lon, exact: true }).name
  assert.equal(at(-33.64, 115.03), "Yallingup")
  assert.equal(at(-31.95, 115.75), "your spot")
})

test("now is the nearest hour, and high water is found between the hours", () => {
  const now = (t0 + 10.4 * HOUR) * 1000, sea = read(marine(), wind, now)
  assert.deepEqual(sea.now.swell, { h: 3, p: 13, dir: 230 })
  assert.deepEqual(sea.now.wind, { s: 10, dir: 90, g: 40 })
  assert.equal(sea.now.tide.rising, true)
  assert.ok(Math.abs(sea.now.tide.next / 1000 - (t0 + 20.25 * HOUR)) < 300)
})

test("what a service leaves out stays out: no wind, no swell, no made-up zero", () => {
  const now = (t0 + 10 * HOUR) * 1000, sea = read(marine({ swell_wave_height: times.map(() => null) }), null, now)
  assert.equal(sea.now.swell, undefined)
  assert.equal(sea.now.wind, undefined)
  assert.equal(sea.hours[10].swell, null)
})
