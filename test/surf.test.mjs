import test from "node:test"
import assert from "node:assert/strict"
import "../public/island/sky-bodies.js"
import "../public/island/surf.js"

const { spotFor, read, now: at, stale, feel, dayFeel, nextClean, windSays, told } = globalThis.SURF, HOUR = 3600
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

const yallingup = spotFor(globalThis.SKYBODIES.placeOf("Australia/Perth")), off = [15, 90], breeze = [30, 225], some = [14, 225], gone = [null, 90]
const from6 = (winds) => winds.map(([wind, windDir], i) => ({ t: ms(6 + i), wind, windDir }))
const day = (winds, now) => { const d = dayFeel(from6(winds), yallingup, ms(12), now == null ? undefined : ms(now)); return d && `${d.feel} ${d.when}` }

test("a day is as good as its best two hours, wherever they fall", () => {
  assert.equal(day([off, off, off, off, breeze, breeze, breeze, breeze, breeze]), "clean morning")
  assert.equal(day([breeze, breeze, breeze, breeze, breeze, off, off, breeze, breeze, breeze]), "clean midday")      // across noon
  assert.equal(day([breeze, breeze, breeze, breeze, breeze, breeze, breeze, off, off]), "clean afternoon")
  assert.equal(day([breeze, breeze, off, off, breeze, breeze, breeze, breeze, breeze, off, off, breeze]), "clean in spells")
  assert.equal(day([off, off, off, off, off, off, off, breeze, off]), "clean mostly")
  assert.equal(day([off, off, off]), "clean all day")
  assert.equal(day([off, some, off, some, off, some]), "fair mostly")                                             // no choppy hour, no choppy day
  assert.equal(day([off, breeze, off, breeze, breeze, breeze, breeze]), "choppy mostly")
  assert.equal(day([breeze, breeze]), "choppy all day")
  assert.deepEqual(dayFeel(from6([breeze, off, off, breeze, breeze, off, off]), yallingup, ms(12)).windows, [{ from: ms(7), to: ms(8) }, { from: ms(11), to: ms(12) }])
})

test("today counts what is left of it, and an hour that is not known leaves the day without a word", () => {
  assert.equal(day([off, off, off, breeze, breeze, breeze], 8.6), "choppy later")
  assert.equal(day([off, off, off, breeze, breeze, breeze], 5), "clean morning")
  assert.equal(day([off, gone, off, off, off, off]), null)
  assert.equal(day([off, gone, off, off, off, off], 9), null)                                                      // also when it is over
  assert.equal(day([off, off], 20), null)
})

test("the next clean spell lasts two hours, or is on; nothing is claimed about hours that are not known", () => {
  const next = (winds, h) => { const n = nextClean(from6(winds), yallingup, ms(h)); return [n.spell && (n.spell.from - ms(0)) / 3600000, n.spell && (n.spell.to - ms(0)) / 3600000, !!n.now, n.sure, n.ends] }
  const week = [off, off, breeze, off, breeze, off, off, breeze]
  assert.deepEqual(next(week, 7.4), [7, 7, true, true, true])
  assert.deepEqual(next(week, 7.6), [11, 12, false, true, true])
  assert.deepEqual(next(week, 12.6), [null, null, false, true, undefined])
  assert.deepEqual(next([breeze, off, off], 6.5), [7, 8, false, true, true])                                       // on the half hour the reading is still the earlier hour's
  assert.deepEqual(next([breeze, gone, off, off, gone], 6), [8, 9, false, false, false])
  assert.deepEqual(next([breeze, breeze, gone], 6), [null, null, false, false, undefined])
})

test("the buoy's own height is the swell now for three hours, and never a forecast's", () => {
  const seen = (h, at = ms(10)) => read(marine(), wind, ms(10.4), { buoy: { swell: h, sea: 1, at: new Date(at).toISOString() } })
  assert.deepEqual(at(seen(2.94), ms(10.4)).swell, { h: 2.94, p: 13, dir: 230, measured: ms(10) })
  assert.equal(at(seen(2.94), ms(12.9)).swell.h, 2.94)
  assert.deepEqual(at(seen(2.94), ms(13)).swell, { h: 3.3, p: 13, dir: 230 })
  const MIN = 60000
  for (const [age, live] of [[-4 * MIN, false], [-1, false], [0, true], [180 * MIN - 1, true], [180 * MIN, false]]) assert.equal(at(seen(2.94), ms(10) + age).swell.measured, live ? ms(10) : undefined, `${age} ms old`)      // as on the server (buoy.test.mjs)
  for (const answer of [null, {}, { buoy: null }, { buoy: { swell: "2.9", at: "2026-12-28T02:00:00Z" } }, { buoy: { swell: 2.9, at: "soon" } }]) assert.deepEqual(at(read(marine(), wind, ms(10.4), answer), ms(10.4)).swell, { h: 3, p: 13, dir: 230 })
  assert.equal(spotFor(globalThis.SKYBODIES.placeOf("Australia/Sydney")).buoy, undefined)
})

test("each service can fail on its own: what the others say is still shown", async () => {
  const spot = spotFor(globalThis.SKYBODIES.placeOf("Australia/Perth")), now = ms(10.4), kept = {}, real = { now: Date.now, fetch: globalThis.fetch, storage: Object.getOwnPropertyDescriptor(globalThis, "localStorage") }
  const buoy = { buoy: { swell: 2.94, sea: 1, at: new Date(ms(10)).toISOString() } }
  const ask = async ({ waves = marine(), blows = wind, seen = buoy, t = now }, had) => {
    Date.now = () => t
    globalThis.fetch = async (url) => { const json = url.includes("marine-api") ? waves : url.includes("open-meteo") ? blows : seen; return { ok: !!json, status: 503, json: async () => json } }
    return globalThis.SURF.load(spot, had)
  }
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v } } })
  const empty = () => Object.keys(kept).forEach((k) => delete kept[k])
  try {
    // no waves, nothing kept: the measured height, the wind, and no invented period or tide
    const some = await ask({ waves: null })
    assert.deepEqual(at(some, now).swell, { h: 2.94, p: null, dir: null, measured: ms(10) })
    assert.equal(at(some, now).tide, undefined)
    assert.ok(at(some, now).wind)
    assert.equal(some.off, 8 * 3600000)
    assert.ok(stale(some, now))                                                    // asked again soon
    assert.equal(Object.keys(kept).length, 0)
    // nor the wind
    const only = await ask({ waves: null, blows: null })
    assert.deepEqual(Object.keys(at(only, now)), ["swell"])
    assert.equal(only.off, 8 * 3600000)
    await assert.rejects(ask({ waves: null, seen: null }))
    // no buoy: the forecast. No wind: the rest
    assert.equal(at(await ask({ seen: null }), now).swell.measured, undefined); empty()
    const calm = at(await ask({ blows: null }), now); empty()
    assert.equal(calm.wind, undefined); assert.equal(calm.swell.h, 2.94); assert.equal(calm.swell.p, 13)
    // the waves stop answering later: their older figures stay, under a new measurement
    const full = await ask({}), next = { buoy: { swell: 2.5, sea: 1, at: new Date(ms(11)).toISOString() } }
    for (const had of [undefined, full]) {
      const later = await ask({ waves: null, seen: next, t: ms(11.2) }, had)
      assert.deepEqual(at(later, ms(11.2)).swell, { h: 2.5, p: 13, dir: 230, measured: ms(11) })
      assert.equal(later.at, now)
      if (!had) kept.none = 1; else empty()
    }
  } finally {
    Date.now = real.now; globalThis.fetch = real.fetch
    if (real.storage) Object.defineProperty(globalThis, "localStorage", real.storage); else delete globalThis.localStorage
  }
})

test("the forecast goes through the buoy's height and back to the model's own", () => {
  const flat = (more) => marine({ swell_wave_height: times.map(() => 3.2), ...more })
  const sea = (h, more, t = ms(10)) => read(flat(more), wind, ms(10.4), { buoy: { swell: h, at: new Date(t).toISOString() } })
  const of = (s, now = ms(10.4)) => told(s, now).hours.map((q) => q.swell), near = (a, b, by = .006) => assert.ok(Math.abs(a - b) <= by, `${a}, not ${b}`)
  const low = sea(2.8)
  near(of(low)[10], 2.8); near(of(low)[28], 3.2 - .147); near(of(low)[47], 3.2, .06); near(of(low)[4], of(low)[16], 1e-9)      // earlier hours as later ones
  assert.deepEqual(low.hours.map((q) => q.swell), times.map(() => 3.2))                 // the model's own are kept
  assert.equal(at(low, ms(10.4)).swell.measured, ms(10))
  near(of(sea(2.8, {}, ms(10.5)), ms(10.6))[10], 2.8, .02)                                        // between two hours
  const own = times.map(() => 3.2)
  assert.deepEqual(of(low, ms(13)), own)                                                // three hours old
  assert.deepEqual(of(low, ms(9.9)), own)
  assert.deepEqual(of(read(flat(), wind, ms(10.4))), own)                               // none
  for (const h of [3.2 * .59, 3.2 * 1.61]) { assert.deepEqual(of(sea(h)), own); assert.equal(at(sea(h), ms(10.4)).swell.h, h) }      // too far off to be the same sea, still the swell now
  near(of(sea(3.2 * .61))[10], 3.2 * .61)
  // exactly at the limits, between two hours, where the sum is a last digit off; and a centimetre past them
  for (const [a, b, edge, past] of [[1.2, 1.08, 1.84, 1.85], [2.1, 1.98, 1.23, 1.22]]) {
    const model = { swell_wave_height: times.map((_, i) => (i <= 10 ? a : b)) }, line = (h) => of(sea(h, model, ms(10 + 25 / 60)), ms(10 + 40 / 60))
    const [l, r] = line(edge).slice(10, 12)
    near(l + (r - l) * 25 / 60, edge, .03)
    assert.deepEqual(line(past), model.swell_wave_height)
  }
  const holes = (...gone) => ({ swell_wave_height: times.map((_, i) => (gone.includes(i) ? null : 3.2)) })
  for (const i of [10, 11]) assert.deepEqual(of(sea(2.8, holes(i), ms(10.5)), ms(10.6)), holes(i).swell_wave_height)
  const gap = of(sea(2.8, holes(20)))
  assert.equal(gap[20], null); assert.ok(gap[19] < 3.2)
  assert.ok(of(sea(1, { swell_wave_height: times.map((_, i) => (i === 10 || i === 11 ? 1.6 : .1)) })).every((v) => v >= 0))
})

test("the wind is told in knots", () => assert.equal(windSays(37.04), "20 knots"))
