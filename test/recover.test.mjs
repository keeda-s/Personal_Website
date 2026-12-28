// When the island's page starts over after a loss of graphics, and when it must not (public/island/recover.js). The browser is
// a stand-in here; what a visitor sees afterwards is judged in test/smoke.mjs.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

const code = readFileSync(new URL("../public/island/recover.js", import.meta.url), "utf8")
const canvas = (id) => ({ id, matches: (list) => list.split(", ").includes(`#${id}`) })
const [world, clouds, tree, stars] = ["world", "clouds", "tree", "stars"].map(canvas)

// one load of the page; `tab` is what outlives it
function load(tab) {
  const on = {}, page = { reloads: 0, now: 0, timers: [], hidden: false, open: null }
  const window = {}
  const host = {
    window,
    document: { get hidden() { return page.hidden }, querySelector: () => page.open },
    history: { get state() { return tab.state }, replaceState(state) { tab.state = state } },
    location: { reload() { page.reloads++ } },
    performance: { now: () => page.now },
    addEventListener: (type, f, capture) => { assert.equal(capture, true); on[type] = f },
    setTimeout: (f) => page.timers.push(f),
    clearTimeout: () => { page.timers = [] },
    console: { warn() {} },
  }
  new Function(...Object.keys(host), code)(...Object.values(host))
  page.whole = () => window.RECOVER.whole()
  page.lose = (target) => { const e = { target, kept: false, preventDefault() { e.kept = true } }; on.webglcontextlost(e); return e.kept }
  page.back = (target) => on.webglcontextrestored({ target })
  page.wait = () => { const due = page.timers; page.timers = []; due.forEach((f) => f()) }
  return page
}
const lostAtOnce = (tab) => { const page = load(tab); page.lose(tree); page.back(tree); return page.reloads }

test("starts over once, when every lost canvas has its graphics back", () => {
  const page = load({ state: null })
  for (const c of [world, clouds, tree]) assert.equal(page.lose(c), true)
  page.back(tree); page.back(world)
  assert.equal(page.reloads, 0)
  page.back(clouds); page.back(tree)
  assert.equal(page.reloads, 1)
})

test("graphics that never return, and the night sky's own canvas, start nothing", () => {
  const page = load({ state: null })
  page.lose(tree); page.wait()
  assert.equal(page.reloads, 0)
  const night = load({ state: null })
  assert.equal(night.lose(stars), false)
  night.back(stars)
  assert.equal(night.reloads, 0)
})

test("waits for what is open, and for the page to be looked at", () => {
  const page = load({ state: null })
  page.open = {}
  page.lose(tree); page.back(tree); page.wait()
  assert.equal(page.reloads, 0)
  page.open = null; page.hidden = true
  page.wait()
  assert.equal(page.reloads, 0)
  page.hidden = false
  page.wait()
  assert.equal(page.reloads, 1)
})

test("lost on every load, it gives up after three and stays quiet", () => {
  const tab = { state: { other: 1 } }
  assert.deepEqual([1, 2, 3, 4, 5].map(() => lostAtOnce(tab)), [1, 1, 1, 0, 0])
  assert.equal(tab.state.other, 1)
})

test("an island that stood whole for a while has its tries back; one that did not, has not", () => {
  for (const [stood, reloads] of [[6 * 60_000, 1], [60_000, 0]]) {
    const tab = { state: { islandTries: 3 } }, page = load(tab)
    page.now = 10_000; page.whole()
    page.now += stood; page.whole()
    page.lose(world); page.back(world)
    assert.equal(page.reloads, reloads)
  }
  const never = load({ state: { islandTries: 3 } })
  never.now = 60 * 60_000
  never.lose(world); never.back(world)
  assert.equal(never.reloads, 0)
})

test("after a first loss, no time on the same page gives the tries back", () => {
  const page = load({ state: { islandTries: 3 } })
  page.now = 10_000
  page.lose(world); page.whole()
  page.now += 305_000; page.whole()
  page.lose(tree); page.back(world); page.back(tree)
  assert.equal(page.reloads, 0)
})
