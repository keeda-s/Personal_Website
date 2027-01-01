// Reads the Department of Transport's own wave pictures, saved on 28 and 29 December 2026 and 1 January 2027 (© Government of Western Australia,
// Department of Transport). Between them the heights hold every digit. Its tide chart for Wyndham, saved on 1 January 2027, stopped on
// 22 November 2026 and has the same typeface: "Wed 18 Nov" stands on it.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { decode, fresh, LETTERS, MONTHS, name, nearest, read, WEEKDAYS } from "../lib/buoy.ts"

const saved = (name) => new Uint8Array(readFileSync(new URL(`./buoy/${name}.gif`, import.meta.url)))
const morning = saved("cape-naturaliste-29-dec-0725"), posted = Date.parse("2026-12-28T23:26:11Z")
const MIN = 60000, DAY = 1440 * MIN

test("the swell, the sea and the time are read as printed", () => {
  assert.deepEqual(read(morning, posted), { swell: 2.94, sea: 1.37, at: "2026-12-28T23:25:00.000Z" })
  assert.deepEqual(read(saved("cape-naturaliste-28-dec-1555"), Date.parse("2026-12-28T07:56:00Z")), { swell: 2.59, sea: 1.68, at: "2026-12-28T07:55:00.000Z" })
  assert.deepEqual(read(saved("cape-naturaliste-29-dec-0755"), Date.parse("2026-12-28T23:56:11Z")), { swell: 2.85, sea: 1.26, at: "2026-12-28T23:55:00.000Z" })
  assert.deepEqual(read(saved("rottnest-29-dec-0725"), posted), { swell: 2, sea: 1.35, at: "2026-12-28T23:25:00.000Z" })
  assert.deepEqual(read(saved("cape-naturaliste-1-jan-0825"), Date.parse("2027-01-01T00:26:12Z")), { swell: 1, sea: 0.84, at: "2027-01-01T00:25:00.000Z" })
})

test("a picture whose time does not fit when it was put up gives nothing", () => {
  assert.equal(read(morning, posted + 170 * MIN).swell, 2.94)
  // 29 September 2026 was a Tuesday too
  for (const off of [Date.parse("2026-09-28T23:26:00Z") - posted, -5 * MIN, 190 * MIN, DAY, 7 * DAY, 31 * DAY, 365 * DAY, -DAY, NaN]) assert.equal(read(morning, posted + off), null, `${off / DAY} days`)
})

test("a damaged file gives nothing", () => {
  for (const file of [new Uint8Array(), morning.slice(0, 9), morning.slice(0, 20000), morning.slice(0, -3), new TextEncoder().encode("<html>Not found</html>")]) assert.equal(read(file, posted), null)
  // a dot anywhere in the packed data turned to something else: the right figures or none
  for (let i = 900; i < morning.length; i += 211) {
    const hurt = morning.slice()
    hurt[i] ^= 0x55
    const got = read(hurt, posted)
    if (got) assert.deepEqual(got, { swell: 2.94, sea: 1.37, at: "2026-12-28T23:25:00.000Z" }, `byte ${i}`)
  }
})

// The same picture written again with some of its dots changed.
function redrawn(change, from = morning) {
  const { width, height, at } = decode(from), table = [], known = new Map(), dots = []
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const c = change(x, y, at), key = c.join()
      if (!known.has(key)) known.set(key, table.push(c) - 1)
      dots.push(known.get(key))
    }
  assert.ok(table.length <= 256)
  // 9-bit codes throughout: the table is cleared before it would need ten
  const bytes = [], data = []
  let held = 0, bits = 0
  const code = (c) => { held |= c << bits; bits += 9; while (bits >= 8) { data.push(held & 255); held >>>= 8; bits -= 8 } }
  dots.forEach((c, i) => { if (i % 250 === 0) code(256); code(c) })
  code(257)
  if (bits) data.push(held & 255)
  for (let i = 0; i < data.length; i += 255) { const part = data.slice(i, i + 255); bytes.push(part.length, ...part) }
  const colours = Array.from({ length: 256 }, (_, i) => table[i] ?? [0, 0, 0]).flat(), two = (n) => [n & 255, n >> 8]
  return new Uint8Array([...Buffer.from("GIF89a"), ...two(width), ...two(height), 0xf7, 0, 0, ...colours, 0x2c, 0, 0, 0, 0, ...two(width), ...two(height), 0, 8, ...bytes, 0, 0x3b])
}

test("a figure that is not clearly one digit gives nothing", () => {
  assert.equal(read(redrawn((x, y, at) => at(x, y)), posted).swell, 2.94)
  const white = [255, 255, 255], box = (x, y, l, t, w, h) => x >= l && x < l + w && y >= t && y < t + h
  const spoiled = {
    "the first digit is gone": (x, y, at) => (box(x, y, 73, 45, 9, 9) ? white : at(x, y)),
    "a digit is half gone": (x, y, at) => (box(x, y, 96, 45, 9, 5) ? white : at(x, y)),
    "the point is gone": (x, y, at) => (box(x, y, 82, 51, 4, 3) ? white : at(x, y)),
    "the text is three dots further on": (x, y, at) => (box(x, y, 73, 45, 60, 9) ? at(x - 3, y) : at(x, y)),
    "the two heights have changed places": (x, y, at) => (box(x, y, 14, 45, 100, 9) ? at(x, y - 18) : box(x, y, 14, 27, 100, 9) ? at(x, y + 18) : at(x, y)),
    "the time is gone": (x, y, at) => (box(x, y, 14, 403, 40, 12) ? white : at(x, y)),
    "the date is gone": (x, y, at) => (box(x, y, 100, 403, 110, 12) ? white : at(x, y)),
    "the weekday is another": (x, y, at) => (box(x, y, 104, 403, 24, 12) ? (x < 118 ? at(x - 32, y) : white) : at(x, y)),
    "the weekday is inked over": (x, y, at) => (box(x, y, 106, 405, 20, 10) ? at(106, 406) : at(x, y)),
    "the month is inked over": (x, y, at) => (box(x, y, 149, 405, 21, 10) ? at(106, 406) : at(x, y)),
    "the month is gone": (x, y, at) => (box(x, y, 147, 403, 25, 12) ? white : at(x, y)),
    "the month's last letter is gone": (x, y, at) => (box(x, y, 165, 403, 7, 12) ? white : at(x, y)),
    "the month is a weekday": (x, y, at) => (box(x, y, 147, 403, 25, 12) ? at(x - 43, y) : at(x, y)),
    "the year is another": (x, y, at) => (box(x, y, 195, 403, 8, 12) ? at(x - 64, y) : at(x, y)),
  }
  for (const [what, change] of Object.entries(spoiled)) assert.equal(read(redrawn(change), posted), null, what)
})

test("a January picture needs its own month, and a time it was put up that fits", () => {
  const january = saved("cape-naturaliste-1-jan-0825"), up = Date.parse("2027-01-01T00:26:12Z")
  const inked = (left, wide) => redrawn((x, y, at) => (x >= left && x < left + wide && y >= 405 && y < 415 ? at(107, 407) : at(x, y)), january)
  assert.equal(read(redrawn((x, y, at) => at(x, y), january), up).swell, 1)
  assert.equal(read(inked(134, 21), up), null, "the month is inked over")
  assert.equal(read(inked(106, 15), up), null, "the weekday is inked over")
  // 1 October 2027 is a Friday too
  for (const other of ["2026-12-01T00:26:12Z", "2027-02-01T00:26:12Z", "2027-10-01T00:26:12Z"]) assert.equal(read(january, Date.parse(other)), null, other)
})

const tide = decode(saved("wyndham-tide-22-nov"))
/** The ink of the tide chart, black on light grey. */
const written = (x, y) => Math.max(0, ((244 - tide.at(x, y)[0]) * 255) / 244)

test("Wed and Nov are read off the Department's own chart, close to their shapes", () => {
  for (const [names, columns, expected] of [[WEEKDAYS, [51, 73], "Wed"], [WEEKDAYS, [140, 160], "Thu"], [WEEKDAYS, [233, 245], "Fri"], [WEEKDAYS, [319, 336], "Sat"], [MONTHS, [97, 117], "Nov"]]) {
    const [best, next] = nearest(written, columns, 190, names)
    assert.equal(names[best.i], expected)
    assert.ok(best.worst <= 12, `${expected}: a letter is ${best.worst.toFixed(1)} from its shape`)
    assert.ok(next.off - best.off >= 5, `${expected} is not clear of ${names[next.i]}`)
    assert.equal(names[name(written, columns, 190, names)], expected)
    assert.equal(name((x, y) => (x >= columns[0] && x <= columns[1] ? 255 : written(x, y)), columns, 190, names), -1, `${expected} inked over`)
  }
})

test("a buoy picture of Wednesday 18 November is read, and only in its own month", () => {
  // the chart's "Wed 18 Nov" in the date's place, in the colours the date has there: the picture has no room for more
  const { at: dot } = decode(morning), colours = Array.from({ length: 110 * 9 }, (_, i) => dot(100 + (i % 110), 405 + Math.floor(i / 110)))
  const dated = (spoil = () => false) =>
    redrawn((x, y, at) => {
      if (x < 102 || x > 172 || y < 404 || y > 414) return at(x, y)
      const red = 255 - ((spoil(x) ? 255 : written(x - 53, y - 216)) * 210) / 255
      return colours.reduce((a, b) => (Math.abs(b[0] - red) < Math.abs(a[0] - red) ? b : a))
    })
  const up = Date.parse("2026-11-17T23:26:11Z")
  assert.deepEqual(read(dated(), up), { swell: 2.94, sea: 1.37, at: "2026-11-17T23:25:00.000Z" })
  assert.equal(read(dated((x) => x >= 104 && x <= 126), up), null, "the weekday is inked over")
  assert.equal(read(dated((x) => x >= 150 && x <= 170), up), null, "the month is inked over")
  // 18 February and 18 March 2026 were Wednesdays too
  for (const other of ["2026-02-17T23:26:11Z", "2026-03-17T23:26:11Z", "2026-12-17T23:26:11Z"]) assert.equal(read(dated(), Date.parse(other)), null, other)
})

test("every weekday and month is told from the others, also when it falls between the dots", () => {
  for (const names of [WEEKDAYS, MONTHS])
    names.forEach((letters, i) => {
      const rows = Array.from({ length: 11 }, () => [])
      for (const c of letters) for (let r = 0; r < 11; r++) for (let x = 0; x < LETTERS[c].w; x++) rows[r].push(LETTERS[c].ink[r * LETTERS[c].w + x] ?? 0)
      for (const part of [0, 0.5]) {
        const ink = (x, y) => (1 - part) * (rows[y]?.[x - 9] ?? 0) + part * (rows[y]?.[x - 10] ?? 0)
        const dark = Array.from({ length: 60 }, (_, x) => x).filter((x) => rows.some((_, y) => ink(x, y) > 70))
        assert.equal(name(ink, [dark[0], dark.at(-1)], 0, names), i, `${letters}, ${part} of a dot on`)
      }
    })
})

test("a reading is live from its own moment until three hours later", () => {
  for (const [age, live] of [[-4 * MIN, false], [-1, false], [0, true], [180 * MIN - 1, true], [180 * MIN, false]]) assert.equal(fresh(posted, posted + age), live, `${age} ms old`)
})
