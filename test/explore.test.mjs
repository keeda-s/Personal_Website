// What a preview address asks of the view (explore.js), read without a browser: the script runs on a page of nothing.
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const code = readFileSync(new URL("../public/island/explore.js", import.meta.url), "utf8")
const opens = (search) => {
  const window = {}, document = { getElementById: () => null, createElement: () => ({}), head: { appendChild() {} } }
  new Function("window", "document", "location", "addEventListener", code)(window, document, { search }, () => {})
  return { ...window.EXPLORE.goal }
}

test("?rise= is the height the view opens at, 0 too; without a number it is the normal height", () => {
  for (const [search, h] of [["?rise=0", 0], ["?rise=0.5", 0.5], ["?rise=-0.3", -0.3], ["", 1], ["?turn=20", 1], ["?rise=", 1], ["?rise=%20", 1], ["?rise=abc", 1]]) assert.equal(opens(search).h, h, search || "no address")
})

test("an address without rise opens as it always did", () => {
  assert.deepEqual(opens(""), { turn: 0, h: 1, z: 1, look: 0 })
})
