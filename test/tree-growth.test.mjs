// How the island's tree grows (world.js, stepGrow) is written in its files by scripts/island-tree/grow-sakura.py. Read here with the
// page's own unpacking: packing the tree anew without that step, or changing the clock on one side only, would leave a tree that pops up whole.
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { gunzipSync } from "node:zlib"

const island = new URL("../public/island/", import.meta.url), world = readFileSync(new URL("world.js", island), "utf8")
const from = world.indexOf("  const unpack = "), to = world.indexOf("  const sakGet = ")
assert.ok(from > 0 && to > from, "the piece of world.js this reads has moved")
const unpack = new Function(`${world.slice(from, to)}; return unpack`)()
const part = (name) => { const b = gunzipSync(readFileSync(new URL(`sakura/${name}.bin`, island))); return unpack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }
const clock = (name) => Number(world.match(new RegExp(`\\b${name}: ([\\d.]+)`))[1]), WOOD = clock("wood"), END = clock("end")
const born = (h, i) => h.born[i] / 255 * 1.4

test("the wood grows from its foot, and is whole before the clock says so", () => {
  const h = part("bark"); let foot = 0, tips = 0, low = 0, high = 0
  for (let i = 0; i < h.n; i++) {
    const b = born(h, i), y = h.pos[i * 3 + 1]
    assert.ok(b < WOOD, "born after the wood is done")
    if (y < .02) { foot += b; low++ }
    if (y > .25) { tips += b; high++ }
  }
  assert.ok(foot / low < .05, `the foot comes first (${foot / low})`); assert.ok(tips / high > .5, `the top comes late (${tips / high})`)
})

test("every bit of wood swells out from the middle of its own branch", () => {
  const h = part("bark"); let worst = 0
  for (let i = 0; i < h.n * 3; i += 3) worst = Math.max(worst, Math.hypot(h.pos[i] - h.mid[i], h.pos[i + 1] - h.mid[i + 1], h.pos[i + 2] - h.mid[i + 2]))
  assert.ok(worst < .05, `${worst} m off, more than the trunk is thick`)
})

for (const [name, opens] of [["leaves", .1], ["petals", .1]]) test(`${name} open whole, one by one, and all of them in time`, () => {
  const h = part(name), at = new Map(), times = new Set()
  for (let i = 0; i < h.n; i++) {
    const piece = `${h.cen[i * 3]},${h.cen[i * 3 + 1]},${h.cen[i * 3 + 2]}`
    assert.equal(at.get(piece) ?? h.born[i], h.born[i], "one piece, one time"); at.set(piece, h.born[i]); times.add(h.born[i])
    assert.ok(born(h, i) + opens <= END, "still closed when the clock stops")
  }
  assert.ok(times.size > 50, "they come one after another")
})
