// The scout's file goes live with no reviewer, so its validator is the only thing in the way.
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"

const good = () => ({
  version: 1, updated: "2026-12-21T22:46:00Z", by: "scout",
  events: [{ id: "supermoon", kind: "supermoon", title: "Christmas Eve supermoon", blurb: "The nearest full Moon since 2018.",
    when: "24 Dec, from sunset", start: "2026-12-23T08:00:00Z", end: "2026-12-25T00:00:00Z", scene: { at: [0.3, 0.2] }, source: "https://example.org/moon" }],
})
const run = (file) => {
  const path = join(mkdtempSync(join(tmpdir(), "sky-")), "picks.json")
  writeFileSync(path, JSON.stringify(file))
  return spawnSync("node", ["scout/validate.mjs", path], { encoding: "utf8" })
}

test("good picks and an empty sky pass", () => {
  assert.equal(run(good()).status, 0)
  assert.equal(run({ ...good(), events: [] }).status, 0)
})

for (const [name, change] of Object.entries({
  "markup in a blurb": (e) => { e.blurb = "<img src=x onerror=alert(1)>" },
  "a script link": (e) => { e.source = "javascript:alert(1)" },
  "no source": (e) => { delete e.source },
  "an unknown field": (e) => { e.html = "hello" },
  "an event that never leaves": (e) => { e.end = "2027-12-25T00:00:00Z" },
  "an event already over": (e) => { e.start = "2026-12-01T00:00:00Z"; e.end = "2026-12-02T00:00:00Z" },
})) {
  test(`${name} is refused`, () => {
    const file = good()
    change(file.events[0])
    const out = run(file)
    assert.equal(out.status, 1, out.stdout)
  })
}

test("a conjunction says who meets, from the bodies the scene knows", () => {
  const meet = (bodies, kind = "conjunction") => { const f = good(); Object.assign(f.events[0], { kind, bodies }); return run(f).status }
  assert.equal(meet(["moon", "jupiter"]), 0)
  assert.equal(meet(["venus", "saturn"]), 0)
  for (const bad of [undefined, [], "moon", ["moon"], ["moon", "moon"], ["Moon", "Jupiter"], ["moon", "spica"], ["moon", "venus", "mars"]]) assert.equal(meet(bad), 1, JSON.stringify(bad))
  assert.equal(meet(["moon", "jupiter"], "supermoon"), 1)
})

test("planets name one to three different planets, and no other kind but a conjunction has bodies", () => {
  const pick = (bodies, kind = "planets") => { const f = good(); Object.assign(f.events[0], { kind, bodies }); return run(f).status }
  for (const ok of [["mars"], ["mars", "jupiter"], ["mercury", "venus", "saturn"]]) assert.equal(pick(ok), 0, JSON.stringify(ok))
  for (const bad of [undefined, null, [], "mars", { 0: "mars", length: 1 }, ["mars", "mars"], ["mars", "venus", "mars"], ["mercury", "venus", "mars", "jupiter"], ["moon"], ["moon", "mars"], ["Mars"], ["uranus"], ["mars", null], ["toString"]]) assert.equal(pick(bad), 1, JSON.stringify(bad))
  for (const kind of ["notable", "planet-lineup", "spacecraft"]) assert.equal(pick(["mars"], kind), 1, kind)
})

const { refusal, PICKS } = await import("../.github/scripts/sky-picks.mjs")
const sha = "a".repeat(40)
const repo = "o/site"
const pr = (over = {}) => ({ state: "open", draft: false, changed_files: 1, base: { ref: "main" }, head: { ref: "scout/2026-12-22", sha, repo: { full_name: repo } }, ...over })
const picks = [{ filename: PICKS, status: "modified" }]

test("only the scout's own picks merge without a reviewer", () => {
  assert.equal(refusal(pr(), picks, sha, repo), null)
  const head = (over) => pr({ head: { ...pr().head, ...over } })
  for (const [why, p, files] of [
    ["code beside the picks", pr({ changed_files: 2 }), [...picks, { filename: "public/island/world.js", status: "modified" }]],
    ["another file", pr(), [{ filename: ".github/workflows/check.yml", status: "modified" }]],
    ["the picks deleted", pr(), [{ filename: PICKS, status: "removed" }]],
    ["a fork", head({ repo: { full_name: "x/site" } }), picks],
    ["another branch", head({ ref: "claude/x" }), picks],
    ["a push after the check", head({ sha: "b".repeat(40) }), picks],
    ["a draft", pr({ draft: true }), picks],
  ]) assert.notEqual(refusal(p, files, sha, repo), null, why)
})
