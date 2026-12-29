import test from "node:test"
import assert from "node:assert/strict"
import "../public/island/sky-bodies.js"
import "../public/island/surf.js"

const { spotFor, read, now: at, stale, feel, dayFeel, nextClean } = globalThis.SURF, HOUR = 3600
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

const ms = (h) => (t0 + h * HOUR) * 1000
const tideOf = (f) => marine({ sea_level_height_msl: times.map((_, i) => f(i)) })

test("the same answer gives each moment its own hour, and nothing once its hours are over", () => {
  const sea = read(marine(), wind, ms(10.4))
  assert.deepEqual(at(sea, ms(10.4)).swell, { h: 3, p: 13, dir: 230 })
  assert.deepEqual(at(sea, ms(10.4)).wind, { s: 10, dir: 90, g: 40 })
  assert.equal(at(sea, ms(14.4)).swell.h, 3.4)
  assert.deepEqual(at(sea, ms(47 + 24)), {})
  assert.deepEqual(at(sea, ms(-3)), {})
  assert.equal(stale(sea, ms(10.5)), false)
  assert.equal(stale(sea, ms(10.4) + 16 * 60000), true)
})

test("high water is found between the hours, from either side of the crest", () => {
  // twelve hours from high to high, the first at 9.7: between two hours, and in the half hour that rounds up
  const sea = read(tideOf((i) => Math.cos((i - 9.7) / 12 * 2 * Math.PI)), null, 0), next = (h) => at(sea, ms(h)).tide
  for (const [h, rising, turn] of [[8.2, true, 9.7], [9.5, true, 9.7], [9.9, false, 15.7], [10.2, false, 15.7], [15.9, true, 21.7]]) {
    assert.equal(next(h).rising, rising, `at ${h}`)
    assert.ok(Math.abs(next(h).next - ms(turn)) < 5 * 60000, `at ${h}: ${next(h).next - ms(turn)}`)
  }
})

test("a tide that stops, or has a gap before its turn, gives no turn", () => {
  assert.equal(at(read(tideOf((i) => (i <= 18 ? i : null)), null, 0), ms(10)).tide, undefined)
  assert.equal(at(read(tideOf((i) => (i === 12 ? null : Math.cos((i - 14.7) / 12 * 2 * Math.PI))), null, 0), ms(10)).tide, undefined)
})

test("equal readings are a turn only when the level comes back from them", () => {
  const tide = (levels, h) => at(read(tideOf((i) => levels[i - 9] ?? null), null, 0), ms(h)).tide
  // levels from 9:00 on, asked at 10:05
  for (const slope of [[.21, .2, .2, .19], [.19, .2, .2, .21], [.22, .21, .2, .2, .2, .19], [.2, .2, .2, .2]]) assert.equal(tide(slope, 10.08), undefined, slope.join())
  assert.deepEqual(tide([.18, .19, .2, .2, .19], 10.08), { rising: true, next: ms(11.5) })
  assert.deepEqual(tide([.22, .21, .2, .2, .21], 10.08), { rising: false, next: ms(11.5) })
  assert.deepEqual(tide([.19, .2, .2, .2, .19], 10.08), { rising: true, next: ms(11) })
  assert.equal(tide([.19, .2, .2, .2, .2, .19], 10.08), undefined)
  // the flat top's middle is past: the next turn is the low after it
  assert.deepEqual(tide([.19, .2, .2, .18, .17, .17, .18], 10.6), { rising: false, next: ms(13.5) })
})

test("what a service leaves out stays out: no wind, no swell, no direction, no made-up zero", () => {
  const sea = read(marine({ swell_wave_height: times.map(() => null) }), null, ms(10))
  assert.equal(at(sea, ms(10)).swell, undefined)
  assert.equal(at(sea, ms(10)).wind, undefined)
  const blind = { hourly: { ...wind.hourly, wind_direction_10m: times.map((_, i) => (i === 10 ? null : 0)) } }
  assert.equal(at(read(marine(), blind, 0), ms(10)).wind.dir, null)
  assert.equal(at(read(marine(), blind, 0), ms(11)).wind.dir, 0)
})

test("clean, fair or choppy: by how hard it blows, and whether it comes off the land", () => {
  const yallingup = spotFor(globalThis.SKYBODIES.placeOf("Australia/Perth")), of = (w, windDir, spot = yallingup) => feel({ wind: w, windDir }, spot)
  assert.deepEqual([of(20, 90), of(32, 45), of(40, 90), of(60, 90)], ["clean", "clean", "fair", "choppy"])      // off the land
  assert.deepEqual([of(5, 270), of(14, 225), of(25, 225)], ["clean", "fair", "choppy"])                           // off the sea
  assert.deepEqual([of(14, 180), of(20, 0)], ["fair", "choppy"])                                                   // along the shore, north being 0
  assert.deepEqual([of(null, 90), of(20, null), of(20, 90, spotFor(globalThis.SKYBODIES.placeOf("Australia/Sydney")))], [null, null, null])
})

test("a day is as good as its best two hours, and has no word when an hour is not known", () => {
  const yallingup = spotFor(globalThis.SKYBODIES.placeOf("Australia/Perth")), day = (winds) => dayFeel(winds.map(([wind, windDir], i) => ({ t: ms(6 + i), wind, windDir })), yallingup, ms(12))
  const off = [15, 90], breeze = [30, 225], light = [14, 225]
  assert.deepEqual(day([off, off, off, off, off, off, breeze, breeze, breeze]), { feel: "clean", when: "morning" })
  assert.deepEqual(day([breeze, breeze, breeze, breeze, breeze, breeze, breeze, off, off]), { feel: "clean", when: "afternoon" })
  assert.deepEqual(day([off, breeze, breeze, breeze, light, light, light, light, breeze]), { feel: "fair", when: "" })
  assert.deepEqual(day([off, breeze, off, breeze, breeze, breeze, breeze]), { feel: "choppy", when: "" })
  assert.equal(day([off, off, off, [null, 90], off, off]), null)
})

test("clean now is said to its last half hour; the next spell has to last two hours", () => {
  const yallingup = spotFor(globalThis.SKYBODIES.placeOf("Australia/Perth")), off = [15, 90], breeze = [30, 225]
  const hours = [off, off, breeze, off, breeze, off, off, breeze].map(([wind, windDir], i) => ({ t: ms(6 + i), wind, windDir })), next = (h) => nextClean(hours, yallingup, ms(h))
  assert.deepEqual(next(7.4), { feel: "clean", from: ms(7), to: ms(7) })
  assert.deepEqual(next(7.6), { feel: "clean", from: ms(11), to: ms(12) })
  assert.equal(next(12.6), undefined)
})
