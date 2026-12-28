// How the island asks for its tree's files (`insist` in world.js), read without a browser: that piece of the script runs on a
// page of nothing, with a clock and a line made here. A test says what the line does; nothing waits for real time.
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const world = readFileSync(new URL("../public/island/world.js", import.meta.url), "utf8")
const from = world.indexOf("  const lull = "), to = world.indexOf("  const sakTex = ")
assert.ok(from > 0 && to > from, "the piece of world.js this reads has moved")
const settled = () => new Promise((ok) => setImmediate(ok))
const SECOND = 1000, MINUTE = 60 * SECOND

function page() {
  let now = 0, last = 0, observer = () => {}
  const timers = new Map(), listeners = [], asked = []
  const setTimeout = (f, ms = 0) => { timers.set(++last, { at: now + Math.max(1, ms), f }); return last }
  const clearTimeout = (id) => timers.delete(id)
  const on = (type, f) => listeners.push({ type, f }), off = (type, f) => { const i = listeners.findIndex((l) => l.type === type && l.f === f); if (i >= 0) listeners.splice(i, 1) }
  const document = { hidden: false, baseURI: "https://island.test/island/index.html", addEventListener: on, removeEventListener: off }
  class PerformanceObserver { constructor(f) { observer = f } observe() {} }
  // every request is written down, with the means to answer it
  const fetch = (url, { signal }) => new Promise((ok, no) => {
    let body
    const stream = new ReadableStream({ start(c) { body = c } })
    const ask = { url, at: now, ended: null }
    const lose = (e) => { ask.ended ??= now; no(e); try { body.error(e) } catch {} }
    signal.addEventListener("abort", () => { if (ask.ended === null) lose(new Error("given up")) })
    asked.push(Object.assign(ask, {
      bytes: (text) => { ok({ ok: true, status: 200, headers: new Headers(), body: stream }); body.enqueue(new TextEncoder().encode(text)) },
      whole: (text) => { ask.bytes(text); ask.ended = now; body.close() },
      lose: () => lose(new Error("lost")),
    }))
  })
  const insist = new Function("fetch", "setTimeout", "clearTimeout", "performance", "document", "addEventListener", "removeEventListener", "PerformanceObserver", "console",
    `${world.slice(from, to)}; return insist`)(fetch, setTimeout, clearTimeout, { now: () => now }, document, on, off, PerformanceObserver, { warn() {} })
  const make = async (blob) => { const text = await blob.text(); if (text !== "good") throw new Error("spoiled"); return text }
  return {
    asked,
    want: (...urls) => { const got = { file: null }; insist(urls, make).then((file) => { got.file = file }); return got },
    // `each` runs after every step of the clock, to answer what was asked
    async pass(ms, each = () => {}) {
      const end = now + ms
      for (;;) {
        for (let i = 0; i < 4; i++) await settled()
        await each(); for (let i = 0; i < 4; i++) await settled()
        const next = [...timers].sort((a, b) => a[1].at - b[1].at)[0]
        if (!next || next[1].at > end) break
        now = next[1].at; timers.delete(next[0]); next[1].f()
      }
      now = end
    },
    otherFile: (name = "https://island.test/island/plate5-s.webp") => observer({ getEntries: () => [{ name }] }),
    back: () => { for (const l of [...listeners]) l.f() },
    get now() { return now },
  }
}

test("a file that waits its turn behind another of the tree's is not silent", async () => {
  const p = page(), first = p.want("a.webp", "a-big.webp"), second = p.want("b.webp", "b-big.webp")
  for (let t = 0; t < 80; t += 5) { await p.pass(5 * SECOND); p.asked[0].bytes("") }
  p.asked[0].whole("good"); p.asked[1].whole("good"); await p.pass(SECOND)
  assert.deepEqual(p.asked.map((a) => a.url), ["a.webp", "b.webp"], "once each")
  assert.ok(first.file && second.file)
})

test("a file that waits while the page's other files come is not silent either", async () => {
  const p = page(), got = p.want("a.webp", "a-big.webp")
  for (let t = 0; t < 80; t += 10) { await p.pass(10 * SECOND); p.otherFile() }
  p.asked[0].whole("good"); await p.pass(SECOND)
  assert.equal(p.asked.length, 1); assert.ok(got.file)
})

test("after a silence the same address is asked again; after a loss or a spoiled copy, the other size", async () => {
  const p = page(), got = p.want("a.webp", "a-big.webp")
  await p.pass(14 * SECOND); assert.equal(p.asked.length, 1, "not before 15 s")
  await p.pass(2 * SECOND); assert.equal(p.asked.length, 2, "a silent line is given up on after 15 s")
  p.asked[1].lose(); await p.pass(SECOND)
  p.asked[2].whole("bad"); await p.pass(2 * SECOND)
  p.asked[3].whole("good"); await p.pass(SECOND)
  assert.deepEqual(p.asked.map((a) => a.url), ["a.webp", "a.webp", "a-big.webp", "a.webp"]); assert.ok(got.file)
})

test("a download that stops halfway is asked for again, at the same address", async () => {
  const p = page(); p.want("a.webp", "a-big.webp")
  await p.pass(10 * SECOND); p.asked[0].bytes("go")
  await p.pass(14 * SECOND); assert.equal(p.asked.length, 1)
  await p.pass(2 * SECOND); assert.deepEqual(p.asked.map((a) => a.url), ["a.webp", "a.webp"])
})

test("a file never answered gets its second try after 90 s, however busy the rest of the page is", async () => {
  const p = page(); p.want("a.webp")
  for (let t = 0; t < 88; t += 4) { await p.pass(4 * SECOND); p.otherFile() }
  assert.equal(p.asked.length, 1)
  await p.pass(3 * SECOND); assert.equal(p.asked.length, 2)
})

test("giving up on one of the tree's files is not a sign of life for the others", async () => {
  const p = page(); p.want("a.webp"); await p.pass(10 * SECOND); p.want("b.webp")
  await p.pass(6 * SECOND); assert.equal(p.asked.length, 3, "the first is given up on, and asked for again")
  p.otherFile("https://island.test/island/a.webp")   // the browser reports the end of that try too
  await p.pass(10 * SECOND)
  assert.equal(p.asked.filter((a) => a.url === "b.webp").length, 2)
})

test("a file that always comes spoiled is downloaded 4 times in 10 minutes at most, then ever more rarely, however often the visitor comes back", async () => {
  for (const urls of [["a.bin"], ["a.webp", "a-big.webp"]]) {
    const p = page(); p.want(...urls)
    const spoil = () => { for (const a of p.asked) if (a.ended === null) a.whole("bad") }
    for (let t = 0; t < 600; t += 20) { await p.pass(20 * SECOND, spoil); p.back() }
    assert.ok(p.asked.length > 2 && p.asked.length <= 4, `${p.asked.length} times in 10 minutes`)
    for (let t = 0; t < 40; t++) { await p.pass(MINUTE, spoil); p.back() }
    const gaps = p.asked.slice(3).map((a, i) => Math.round((a.at - p.asked[i + 2].at) / MINUTE))
    assert.deepEqual(gaps, [5, 10, 20])
  }
})

test("a file that comes spoiled for weeks is asked for again after 5 minutes at the soonest and a day at the latest", async () => {
  const p = page(), copies = []; p.want("a.bin")
  const spoil = () => { for (const a of p.asked) if (a.ended === null) { a.whole("bad"); copies.push(a) } }
  for (let day = 0; day < 40 && copies.length < 21; day++) await p.pass(24 * 60 * MINUTE, spoil)
  assert.ok(copies.length >= 21, `only ${copies.length} spoiled copies came`)
  copies.slice(2, -1).forEach((copy, i) => {
    const pause = p.asked[p.asked.indexOf(copy) + 1].at - copy.ended
    assert.ok(pause >= 5 * MINUTE && pause <= 24 * 60 * MINUTE, `asked again ${pause / MINUTE} minutes after spoiled copy ${i + 3}`)
  })
})

test("a file that is only lost is still asked for as soon as the line is back", async () => {
  const p = page(), got = p.want("a.webp")
  const lose = () => { for (const a of p.asked) if (a.ended === null) a.lose() }
  await p.pass(5 * MINUTE, lose)
  const before = p.asked.length
  p.back(); await p.pass(1); assert.equal(p.asked.length, before + 1)
  p.asked.at(-1).whole("good"); await p.pass(1); assert.ok(got.file)
})
