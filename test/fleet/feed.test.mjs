// Holds lib/fleet/feed.ts to the factory's own feed.py: the same recorded day of GitHub answers
// goes through both, and what comes out must be the same. Run: npm run test:fleet
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { assemble, authorsFor, buildProject, runs, targets, teaser, zulu } from "../../lib/fleet/feed.ts"

const day = JSON.parse(readFileSync(new URL("./recorded-day.json", import.meta.url), "utf8"))

// GitHub, answered from the recording the way the factory's own tests answer it.
const github = (routes, calls = []) => async (url) => {
  calls.push(url)
  const path = url.split("?")[0]
  const key = path === "search/issues" ? `search/issues?${url.includes("is:merged") ? "merged" : "closed"}` : path.endsWith("/issues") && url.includes("state=") ? `${path}?state=${/state=(\w+)/.exec(url)[1]}` : path
  if (!(key in routes)) throw new Error(`HTTP 404: ${key}`)
  const out = routes[key]
  const page = /[?&]page=(\d+)/.exec(url)
  return Array.isArray(out) && page && page[1] !== "1" ? [] : structuredClone(out)
}

async function build(routes, calls) {
  const get = github(routes, calls)
  const until = day.until
  const since = zulu(Date.parse(until) - day.hours * 3600_000)
  const parts = []
  for (const target of targets(day.registry, [])) {
    try {
      parts.push({ target, built: await buildProject(target, day.registry, day.home, since, until, get) })
    } catch (e) {
      parts.push({ target, error: String(e.message) })
    }
  }
  const tickets = await runs(day.home, authorsFor(day.registry, day.home, day.home), since, until, get)
  return assemble(parts, day.seats, { tickets }, day.home, since, until, day.expected.generated)
}

test("the recorded day comes out as feed.py tells it", async () => {
  // Protects: the page moves a ticket only on these lines, so a port that drops, adds or
  // reorders one shows work that did not happen. Fails on any difference from feed.py's output
  // for the same GitHub answers: starts, moves, verdicts, agents, runs.
  const feed = await build(day.routes)
  assert.deepEqual(JSON.parse(JSON.stringify(feed)), day.expected)
})

test("the feed only reads", async () => {
  // Protects: the site's token is read-only by rule; the code must not need more. Every call
  // is a path handed to a GET.
  const calls = []
  await build(day.routes, calls)
  assert.ok(calls.length > 5)
  for (const c of calls) assert.match(c, /^(repos\/acme\/(shop|factory)(\/|$|\?)|search\/issues\?per_page=1&q=repo:acme\/shop\+is:issue\+is:closed$)/)
})

test("the teaser moves like the private feed and names nothing", async () => {
  // Protects: what anyone may see. The teaser has the same number of starts, moves and verdicts
  // at the same times, and none of the private feed's words: no title, ask, link, label, real
  // ticket or PR number. A field added to the private feed later stays out (allow-list).
  const feed = await build(day.routes)
  feed.projects[0].events[0].secret_note = "SECRET-FIELD"
  feed.projects[0].issues[Object.keys(feed.projects[0].issues)[0]].secret_note = "SECRET-FIELD"
  const open = teaser(feed)
  const text = JSON.stringify(open)
  for (const word of ["TITLE-", "private", "ASK-", "github.com", "acme", "shop", "SECRET-FIELD"]) assert.ok(!text.includes(word), `teaser contains ${word}`)
  const p = feed.projects[0], t = open.projects[0]
  const real = new Set([...Object.keys(p.issues), ...p.events.map((e) => String(e.pr)).filter((x) => x !== "undefined")])
  for (const n of real) if (Number(n) > 50) assert.ok(!new RegExp(`\\b${n}\\b`).test(text), `teaser contains real number ${n}`)
  assert.deepEqual(t.events.map((e) => [e.t, e.to ?? e.mark]), p.events.map((e) => [e.t, e.to ?? e.mark]))
  assert.deepEqual(t.start.map((s) => s.at), p.start.map((s) => s.at))
  assert.equal(new Set(t.events.map((e) => e.n)).size, new Set(p.events.map((e) => e.n)).size)
})
