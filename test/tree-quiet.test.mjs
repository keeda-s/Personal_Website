// A project's limb sheds more leaves the longer its last commit is ago. Only that rule, read out of world.js.
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const world = readFileSync(new URL("../public/island/world.js", import.meta.url), "utf8")
const from = world.indexOf("  const dryness = "), to = world.indexOf("  const TM = { looksy:")
assert.ok(from > 0 && to > from, "the piece of world.js this reads has moved")
const { dryness, daysSince, restOf } = new Function("smooth", `${world.slice(from, to)}; return { dryness, daysSince, restOf }`)((x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x) })
const every = (days) => restOf(dryness(days), .5)

test("a project at work, or away for a long weekend, loses no more than the odd leaf", () => {
  for (const days of [0, 1, 3]) assert.equal(every(days), Infinity)
})
test("the longer it is quiet the more leaves fall, but never a shower", () => {
  const rests = [5, 7, 10, 14].map(every)
  for (let i = 1; i < rests.length; i++) assert.ok(rests[i] < rests[i - 1], String(rests))
  assert.equal(every(14), every(300)); assert.ok(restOf(1, 0) >= 2)
})
test("days are counted from the last commit; without a date nothing dries", () => {
  const now = Date.parse("2026-12-28T00:00:00Z")
  assert.equal(daysSince("2026-12-18T00:00:00Z", now), 10); assert.equal(daysSince("2026-12-29T00:00:00Z", now), 0)
  for (const none of [null, undefined, "", "soon"]) assert.equal(daysSince(none, now), 0)
})
