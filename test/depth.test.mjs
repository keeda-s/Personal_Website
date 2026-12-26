// Under water the stones, the reef and the animals are sorted by one depth picture. Whoever draws into it or reads from it has to
// count the same way, or a fish shows through the rock in front of it.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

const read = (name) => readFileSync(new URL(`../public/island/${name}`, import.meta.url), "utf8")
const explore = read("explore.js"), others = ["index.html", "sea-code.js", "sea-life.js"].map((name) => [name, read(name)])

test("everything drawn under water writes its depth with toDepth, and every read uses fromDepth", () => {
  let writers = 0, readers = 0
  for (const [name, source] of others) {
    for (const [line] of source.matchAll(/^.*gl_Position = framed\(vec4\(.*\bZ\b.*$/gm)) { writers++; assert.match(line, /toDepth\(Z\), Z\)\)/, name) }
    for (const [line] of source.matchAll(/^.*texture2D\(FAR,.*$/gm)) { readers++; assert.match(line, /fromDepth\(texture2D\(FAR,/, name) }
  }
  assert.ok(writers >= 3 && readers >= 2, `${writers} writers, ${readers} readers`)
})

test("a depth comes back as the distance it was, nearer things in front, past 40 too", () => {
  const farthest = +explore.match(/const float FARTHEST = ([\d.]+);/)[1]
  const body = (name) => explore.match(new RegExp(`float ${name}\\(float \\w+\\)\\{ return (.*?); \\}`))[1].replaceAll("FARTHEST", farthest)
  const toDepth = new Function("Z", `return ${body("toDepth")}`), fromDepth = new Function("d", `return ${body("fromDepth")}`)
  const stored = (Z) => Math.min(1, Math.max(0, (toDepth(Z) / Z) * 0.5 + 0.5))   // what the graphics card keeps
  assert.ok(stored(6) < stored(9), "a wall 6 away hides a fish 9 away")
  for (const Z of [0.5, 6, 9, 41, 47, 60]) assert.ok(Math.abs(fromDepth(stored(Z)) - Z) < 1e-6, `${Z} comes back as ${fromDepth(stored(Z))}`)
  assert.ok(fromDepth(1) > 500, "nothing there is far away")
})
