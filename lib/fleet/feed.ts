// The fleet feed: what moved in the software factory in the last day, as one object the
// kitchen page (public/kitchen) can replay. Read-only: every GitHub call here is a GET.
//
// This is the same logic as feed.py in the factory's own repo, written again here because the
// site builds the feed itself, live. The two are held together by test/fleet: the same recorded
// day goes through both and the output must match.
//
// A ticket's place is read from its labels (station); its past is found by undoing the label
// events backwards from today's labels (history), so the feed needs no memory between runs.
//
// No imports from the rest of the site, so the tests can load this file on its own.

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any
export type Get = (path: string) => Promise<Json>

const OWNER_LABELS = ["needs-owner", "needs-keeda"]
// Later stages win while a label swap is half done (in-progress added before ready is removed).
const STATUS: [string, string][] = [
  ["status:review", "review"],
  ["status:in-progress", "build"],
  ["status:blocked", "blocked"],
  ["status:ready", "ready"],
]
const QUIET = ["status:", "agent:", "tier:", "review:pair", ...OWNER_LABELS] // not shown as plain labels
const SIGN_RE = /^— [Aa]gent:\s*(.+?)\s*$/
const ROLE_RE = /^(.+?)\s*\(([a-z][a-z -]*)\)$/ // "Fable 5.2 High (planner)"; "(Opus 5.5)" is no role
const ASK_RE = () => new RegExp("^[^\\p{L}\\p{N}_]*(?:Owner|Keeda) ask:[^\\S\\n]*(.+?)[^\\S\\n]*$", "gmu")
const MERGE_GAP = 10_000 // label swaps this close together are one move
const MAX_EVENT_PAGES = 30
const MAX_PULLS = 60 // merged pull requests read for their size, a project a build
const MAX_LOOKUPS = 40 // per-issue calls a project a build (when a standing ticket arrived; its owner ask)
const CLOSES_RE = () =>
  /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s+(?:([\w.-]+\/[\w.-]+)?#|https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/)(\d+)\b/gi
const VERDICT_RE = /^Verdict for head ([0-9a-f]{40}): (APPROVE-WITH-NITS|APPROVE|VERIFY|BLOCK)(?=\s|$)/
const TICKET_RE = /^fleet-ticket id=(\S+) repo=(\S+) role=([a-z_]+) seat=([a-z0-9-]+) slot=(\d+) target=(\S+)(?: covering=([a-z0-9-]+))?/
const DONE_RE = /^fleet-done id=(\S+)/
const LEASE = 2 * 3600_000 // an open run ticket older than this is lost
const LOG_TITLE = "Fleet log"
const PLACEHOLDER = "SELECT_AND_VERIFY"

const labelsOf = (item: Json): string[] => (item.labels || []).map((l: Json) => l.name)
const when = (t: string) => Date.parse(t)
export const zulu = (ms: number) => new Date(ms).toISOString().slice(0, 19) + "Z"

type Place = [string | null, string | null] // where a ticket stands, and who holds it

export function station(labels: Iterable<string>, isOpen = true, reason: string | null = null): string {
  const names = new Set([...labels].map((l) => l.toLowerCase()))
  if (!isOpen) return reason === "not_planned" || reason === "duplicate" ? "drop" : "ship"
  if (OWNER_LABELS.some((l) => names.has(l))) return "owner"
  const hit = STATUS.find(([label]) => names.has(label))
  return hit ? hit[1] : "backlog"
}

const holder = (labels: Iterable<string>): string | null =>
  [...labels].sort().find((l) => l.toLowerCase().startsWith("agent:")) ?? null

const same = (a: Place, b: Place) => a[0] === b[0] && a[1] === b[1]

// (start, moves) for one issue. `start` is where it stood at `since`, who held it and since when
// (null if it did not exist yet); `moves` are its changes of place or holder from `since` on,
// oldest first. `until`: the story's last moment; later events are still undone to get back to
// it, and are then left out before changes seconds apart are read as one move. `whole`: the
// events are the issue's whole past, so its first place dates from the day it was opened.
export function history(issue: Json, events: Json[], since: string, whole = false, until: string | null = null) {
  const labels = new Set(labelsOf(issue))
  let isOpen = issue.state === "open"
  const reason = issue.state_reason ?? null
  const evs = events
    .map((e, i) => ({ e, i }))
    .sort((a, b) =>
      a.e.created_at < b.e.created_at ? -1 : a.e.created_at > b.e.created_at ? 1 : (a.e.id || 0) - (b.e.id || 0) || a.i - b.i,
    )
    .map((x) => x.e)
  const after: [Set<string>, boolean][] = []
  for (let k = evs.length - 1; k >= 0; k--) {
    const e = evs[k]
    after.push([new Set(labels), isOpen])
    const name = (e.label || {}).name
    if (e.event === "labeled" && name) labels.delete(name)
    else if (e.event === "unlabeled" && name) labels.add(name)
    else if (e.event === "closed") isOpen = true
    else if (e.event === "reopened") isOpen = false
  }
  after.reverse()
  const created: string = issue.created_at || ""
  let raw: [string, Place, Place][] = []
  let at: Place
  if (whole || created >= since) {
    at = [station(labels), holder(labels)]
    raw.push([created, [null, null], at])
  } else {
    at = [station(labels, isOpen, reason), holder(labels)]
  }
  const first = at
  evs.forEach((e, k) => {
    const [labs, op] = after[k]
    const now: Place = [station(labs, op, reason), holder(labs)]
    if (!same(now, at)) {
      raw.push([e.created_at, at, now])
      at = now
    }
  })
  if (until) raw = raw.filter((r) => r[0] <= until)
  let changes: [string, Place, Place][] = []
  for (const [t, was, now] of raw) {
    const last = changes[changes.length - 1]
    if (last && when(t) - when(last[0]) <= MERGE_GAP) changes[changes.length - 1] = [t, last[1], now]
    else changes.push([t, was, now])
  }
  changes = changes.filter((c) => !same(c[1], c[2]))
  const before = changes.filter((c) => c[0] < since)
  const moves = changes
    .filter((c) => c[0] >= since)
    .map(([t, was, now]) => ({ t, from: was[0], to: now[0], who: now[1] }))
  if (before.length) {
    const [place, who] = before[before.length - 1][2]
    const arrived = [...before].reverse().find(([, was, now]) => was[0] !== now[0])
    return { start: { at: place, who, since: arrived ? arrived[0] : null }, moves }
  }
  if (created < since) return { start: { at: first[0], who: first[1], since: null }, moves }
  return { start: null, moves }
}

// Whether a comment or an issue was written by an account whose word counts here. A signature
// or a verdict line is only text: anyone who can comment can type one.
const saidBy = (item: Json, authors: Set<string>) => authors.has(((item.user || {}).login || "").toLowerCase())

function tickets(raw: Json) {
  const items = new Map<number, Json>()
  for (const i of raw.issues) items.set(i.number, i)
  for (const e of raw.events) if (e.issue && !items.has(e.issue.number)) items.set(e.issue.number, e.issue)
  const issues = new Map<number, Json>()
  for (const [n, i] of items) if (!("pull_request" in i)) issues.set(n, i)
  const byIssue = new Map<number, Json[]>()
  for (const e of raw.events)
    if (e.issue && issues.has(e.issue.number)) byIssue.set(e.issue.number, [...(byIssue.get(e.issue.number) || []), e])
  return { items, issues, byIssue }
}

// (agent label, role or null) from a comment's signature line; [null, null] if unsigned.
export function signer(body: string | null): [string | null, string | null] {
  const lines = (body || "")
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
  for (const line of lines.slice(-4).reverse()) {
    const m = SIGN_RE.exec(line)
    if (m) {
      const r = ROLE_RE.exec(m[1])
      return r ? [`Agent: ${r[1]}`, r[2]] : [`Agent: ${m[1]}`, null]
    }
  }
  return [null, null]
}

// The verdict word from the line a comment opens with, or null (the merge gate's own format).
export function verdict(body: string | null): string | null {
  const first = (body || "").split(/\r?\n/).find((l) => l.trim())
  const m = VERDICT_RE.exec((first || "").replace(/\*/g, "").trim())
  return m ? m[2] : null
}

const numberOf = (comment: Json) => Number(comment.issue_url.split("/").pop())

// PR number -> the issues of THIS repo it says it closes. A ticket is a repo and a number: a
// link to another repo's issue is that repo's ticket, never ours with the same number.
function closing(items: Map<number, Json>, issues: Map<number, Json>, repo: string) {
  const links = new Map<number, number[]>()
  for (const [n, pr] of items) {
    if (!("pull_request" in pr)) continue
    const own = new Set<number>()
    for (const m of (pr.body || "").matchAll(CLOSES_RE()))
      if ((m[1] || m[2] || repo).toLowerCase() === repo.toLowerCase()) own.add(Number(m[3]))
    links.set(n, [...own].sort((a, b) => a - b).filter((x) => issues.has(x)))
  }
  return links
}

// One project's part of the feed from what collect() read. Pure. `authors`: the accounts whose
// signatures and verdicts count.
export function projectFeed(repo: string, state: string, raw: Json, since: string, until: string, authors: Set<string>) {
  const { items, issues, byIssue } = tickets(raw)
  const links = closing(items, issues, repo)
  const start: Json[] = []
  let events: Json[] = []
  const shown = new Set<number>()
  let backlog = 0
  for (const n of [...issues.keys()].sort((a, b) => a - b)) {
    const full = raw.full[n]
    const { start: was, moves } = full
      ? history(issues.get(n), full, since, true, until)
      : history(issues.get(n), byIssue.get(n) || [], since, false, until)
    if (was && was.at === "backlog" && !moves.length) {
      backlog++
      continue
    }
    if (was && was.at !== "ship" && was.at !== "drop") {
      start.push({ n, ...was })
      shown.add(n)
    }
    for (const m of moves) {
      events.push({ ...m, n })
      shown.add(n)
    }
  }

  const agents = new Map<string, Json>()
  const seen = (label: string, role: string | null, t: string, n: number, did: string) => {
    const key = `${label.toLowerCase()}|${role ?? ""}`
    const a = agents.get(key) || { label, role, last_seen: t, last: [] }
    agents.set(key, a)
    if (t > a.last_seen) a.last_seen = t
    a.last = [...a.last, { t, repo, n, did }].sort(byTime).slice(-5)
  }
  for (const m of events) if (m.to === "build" && m.who) seen(m.who, "builder", m.t, m.n, "claimed")
  // A bounce is a verdict: a VERIFY or BLOCK line on a PR, from an account whose word counts,
  // shown on the issue of this repo that PR closes. The `bounced` label is not read.
  for (const c of raw.comments) {
    if (!(since <= c.created_at && c.created_at <= until) || !saidBy(c, authors)) continue
    const [label, role] = signer(c.body)
    const word = verdict(c.body)
    const n = numberOf(c)
    if (word)
      for (const issue of links.get(n) || []) {
        events.push({ t: c.created_at, n: issue, mark: word.startsWith("APPROVE") ? "approve" : "bounce", verdict: word, pr: n, by: label })
        shown.add(issue)
      }
    if (label) {
      const target = (links.get(n) || [])[0] ?? n
      seen(label, word ? "reviewer" : role, c.created_at, target, word ? `verdict ${word} on PR #${n}` : "note")
    }
  }

  const prs = new Map<number, number>()
  for (const [n, issueNumbers] of links)
    for (const issue of issueNumbers) if (items.get(n).state === "open" || !prs.has(issue)) prs.set(issue, n)
  const detail: Record<string, Json> = {}
  for (const n of [...shown].sort((a, b) => a - b)) {
    const i = issues.get(n)
    const names = labelsOf(i)
    const low = names.map((l) => l.toLowerCase())
    const tier = low.find((l) => l.startsWith("tier:"))
    detail[String(n)] = {
      title: i.title || "",
      url: i.html_url || `https://github.com/${repo}/issues/${n}`,
      tier: tier ? tier.slice(tier.indexOf(":") + 1) : null,
      pair: low.includes("review:pair"),
      labels: names.filter((l) => !QUIET.some((q) => l.toLowerCase().startsWith(q))),
      created: i.created_at ?? null,
      pr: prs.get(n) ?? null,
      ask: raw.asks[n] ?? null,
    }
  }
  events = events
    .map((e, i) => ({ e, i }))
    .sort((a, b) => (a.e.t < b.e.t ? -1 : a.e.t > b.e.t ? 1 : a.e.n - b.e.n || Number("mark" in a.e) - Number("mark" in b.e) || a.i - b.i))
    .map((x) => x.e)
  return {
    project: { repo, name: raw.meta.name || repo.split("/")[1], state, backlog, start, events, issues: detail, code: code(raw, since, until), progress: progress(raw) },
    agents: [...agents.values()],
  }
}

const byTime = (a: Json, b: Json) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0)

async function pages(get: Get, path: string): Promise<Json[]> {
  const out: Json[] = []
  const sep = path.includes("?") ? "&" : "?"
  for (let page = 1; ; page++) {
    const batch = await get(`${path}${sep}per_page=100&page=${page}`)
    out.push(...batch)
    if (batch.length < 100) return out
  }
}

// Everything projectFeed() needs for one repo, over GET calls. `lookup` is the same GET, kept
// apart so a caller can cache the per-issue reads (an issue's own comments and events).
export async function collect(repo: string, since: string, until: string, authors: Set<string>, get: Get, lookup: Get = get) {
  const events: Json[] = []
  const gather = async () => {
    for (let page = 1; page <= MAX_EVENT_PAGES; page++) {
      // newest first: stop at the first page that reaches `since`
      const batch = await get(`repos/${repo}/issues/events?per_page=100&page=${page}`)
      events.push(...batch)
      if (batch.length < 100 || batch[batch.length - 1].created_at < since) break
    }
  }
  const [meta, , open, closed, comments] = await Promise.all([
    get(`repos/${repo}`),
    gather(),
    pages(get, `repos/${repo}/issues?state=open`),
    pages(get, `repos/${repo}/issues?state=closed&since=${since}`),
    pages(get, `repos/${repo}/issues/comments?since=${since}&sort=created&direction=asc`),
  ])
  const issues = [...open, ...closed]
  const raw: Json = { meta, events, issues, comments, full: {}, asks: {}, unknown: 0 }
  let lookups = 0
  const jobs: Promise<void>[] = []
  for (const i of issues) {
    // the ask in force, for each ticket at the owner's table
    if ("pull_request" in i || i.state !== "open" || station(labelsOf(i)) !== "owner") continue
    if (lookups >= MAX_LOOKUPS) continue
    lookups++
    jobs.push(
      pages(lookup, `repos/${repo}/issues/${i.number}/comments`).then((said) => {
        const found: string[] = []
        for (const c of [i, ...said]) if (saidBy(c, authors)) for (const m of (c.body || "").matchAll(ASK_RE())) found.push(m[1])
        raw.asks[i.number] = found.length ? Array.from(found[found.length - 1]).slice(0, 300).join("") : null // newest wins
      }),
    )
  }
  // A ticket standing somewhere at `since` whose arrival is older than the bulk events: its own
  // event list says when it got there. Open tickets first, while the budget lasts.
  const { issues: mine, byIssue } = tickets(raw)
  const order = [...mine.keys()].sort((a, b) => Number(mine.get(a).state !== "open") - Number(mine.get(b).state !== "open") || a - b)
  for (const n of order) {
    const { start: was, moves } = history(mine.get(n), byIssue.get(n) || [], since)
    const shown = was && was.at !== "ship" && was.at !== "drop" && (moves.length || was.at !== "backlog")
    if (!shown || was.since !== null) continue
    if (lookups >= MAX_LOOKUPS) {
      raw.unknown++
      continue
    }
    lookups++
    jobs.push(
      pages(lookup, `repos/${repo}/issues/${n}/events`).then((full) => {
        raw.full[n] = full
      }),
    )
  }
  // How much code landed: GitHub gives a pull request's line counts only on its own page. A merged
  // pull request no longer changes, so these go through `lookup` and are read once. Only merges
  // inside the window are read. A page that will not open leaves the merge counted and its size
  // unknown: the project needs nothing from it.
  const merged = issues.filter((i: Json) => {
    const at = i.pull_request?.merged_at || ""
    return since <= at && at <= until
  })
  raw.pulls = {}
  for (const i of merged.slice(0, MAX_PULLS))
    jobs.push(
      lookup(`repos/${repo}/pulls/${i.number}`).then(
        (pull) => {
          raw.pulls[i.number] = pull
        },
        () => {},
      ),
    )
  // GitHub's own count of closed issues, for how far along the project is. It moves slowly, so it
  // goes through `lookup` and is remembered like a pull request's page.
  jobs.push(
    lookup(`search/issues?per_page=1&q=repo:${meta.full_name || repo}+is:issue+is:closed`).then(
      (found) => {
        raw.closed_count = found.total_count
      },
      () => {}, // GitHub limits searches: without the count the page shows no progress line, the rest stands
    ),
  )
  await Promise.all(jobs)
  raw.pulls_unread = merged.length - Object.keys(raw.pulls).length
  return raw
}

// How far along the whole project is: its issues closed and still open, as GitHub has them at the read.
function progress(raw: Json) {
  if (typeof raw.closed_count !== "number") return null
  return { done: raw.closed_count as number, open: raw.issues.filter((i: Json) => !("pull_request" in i) && i.state === "open").length }
}

// Pull requests merged inside the window and the lines they changed, as GitHub counts them.
// `unread`: merged in the window but not read (over the budget, or the page would not open);
// they count as merged, their lines are not in the sums.
function code(raw: Json, since: string, until: string) {
  const landed = Object.values<Json>(raw.pulls || {}).filter((p) => since <= (p.merged_at || "") && (p.merged_at || "") <= until)
  const total = (key: string) => landed.reduce((sum, p) => sum + (p[key] || 0), 0)
  return { pulls: landed.length, added: total("additions"), removed: total("deletions"), files: total("changed_files"), unread: raw.pulls_unread || 0 }
}

// Fleet log tickets from `since` to `until`: each run started, and how it had ended by `until`.
export async function runs(home: string, authors: Set<string>, since: string, until: string, get: Get) {
  const log = (await pages(get, `repos/${home}/issues?state=open&sort=created&direction=asc`)).find(
    (i) => i.title === LOG_TITLE && !("pull_request" in i),
  )
  if (!log) return []
  const out: Json[] = []
  const ended: Record<string, string> = {}
  for (const c of await pages(get, `repos/${home}/issues/${log.number}/comments?since=${since}`)) {
    if (!authors.has(((c.user || {}).login || "").toLowerCase()) || !(since <= c.created_at && c.created_at <= until)) continue
    const t = TICKET_RE.exec(c.body)
    const d = t ? null : DONE_RE.exec(c.body)
    if (t) out.push({ id: t[1], repo: t[2], role: t[3], seat: t[4], target: t[6], at: c.created_at })
    else if (d) ended[d[1]] = c.body.split("\n")[0].trimEnd().endsWith(" failed") ? "failed" : "done"
  }
  for (const r of out) r.state = ended[r.id] || (when(until) - when(r.at) > LEASE ? "lost" : "open")
  return out
}

const allowed = (reg: Json, repo: string) => [repo.split("/")[0], reg.machine_account || ""].filter(Boolean).map((a) => a.toLowerCase())

export type Target = { repo: string; state: string }

// The repos to show: the registry's projects that are not off, then the watched ones.
export function targets(reg: Json, watch: string[]): Target[] {
  const out: Target[] = reg.projects.filter((p: Json) => p.state !== "off").map((p: Json) => ({ repo: p.repo, state: p.state }))
  const known = new Set(reg.projects.map((p: Json) => p.repo.toLowerCase()))
  for (const w of [...new Set(watch)]) if (!known.has(w.toLowerCase())) out.push({ repo: w, state: "watch" })
  return out
}

// One rule for whose text counts, on a project and on the Fleet log: the owner's account and
// the machine account, for this repo and for the factory's own.
export const authorsFor = (reg: Json, repo: string, home: string) => new Set([...allowed(reg, repo), ...allowed(reg, home)])

// One repo's part, ready to be put together by assemble(). Throws if the repo cannot be read.
export async function buildProject(target: Target, reg: Json, home: string, since: string, until: string, get: Get, lookup: Get = get) {
  const authors = authorsFor(reg, target.repo, home)
  const raw = await collect(target.repo, since, until, authors, get, lookup)
  return { ...projectFeed(target.repo, target.state, raw, since, until, authors), unknown: raw.unknown as number }
}

// The whole private feed from each repo's part (or the error that stopped it) and the run log.
export function assemble(
  parts: { target: Target; built?: Awaited<ReturnType<typeof buildProject>>; error?: string }[],
  seats: Json,
  log: { tickets?: Json[]; error?: string },
  home: string,
  since: string,
  until: string,
  generated: string,
) {
  const byLabel = new Map<string, [string, Json]>() // a seat's earlier labels (`was`) too
  for (const [sid, s] of Object.entries<Json>(seats.seats || {}))
    if (s.label && s.model !== PLACEHOLDER) for (const name of [...(s.was || []), s.label]) byLabel.set(name.toLowerCase(), [sid, s])
  const projects: Json[] = []
  const unreachable: string[] = []
  const agents = new Map<string, Json>()
  for (const { target, built, error } of parts) {
    if (!built) {
      unreachable.push(`${target.repo}: ${error}`)
      continue
    }
    projects.push(built.project)
    for (const a of built.agents) {
      const key = `${a.label.toLowerCase()}|${a.role ?? ""}`
      const mine = agents.get(key) || { ...a, last: [] }
      agents.set(key, mine)
      if (a.last_seen > mine.last_seen) mine.last_seen = a.last_seen
      mine.last = [...mine.last, ...a.last].sort(byTime).slice(-5)
    }
  }
  const cut = (key: string) => [key.slice(0, key.lastIndexOf("|")), key.slice(key.lastIndexOf("|") + 1)]
  const heard = new Set([...agents.keys()].map((key) => byLabel.get(cut(key)[0])?.[0]))
  for (const [label, [sid, seat]] of byLabel) {
    // a seat nobody heard from, under any of its labels, still shows, as silent
    if (!heard.has(sid) && label === seat.label.toLowerCase()) agents.set(`${label}|`, { label: seat.label, role: null, last_seen: null, last: [] })
  }
  const listed = [...agents.entries()]
    .sort(([a], [b]) => {
      const [la, ra] = cut(a)
      const [lb, rb] = cut(b)
      return la < lb ? -1 : la > lb ? 1 : ra < rb ? -1 : ra > rb ? 1 : 0
    })
    .map(([key, a]) => {
      const [label] = cut(key)
      const [sid, seat] = byLabel.get(label) || [null, {}]
      // the seat's model is what runs now: work signed with an earlier label ran on another
      const model = seat.label?.toLowerCase() === label ? seat.model : null
      return { ...a, seat: sid, vendor: seat.vendor ?? null, family: seat.family ?? null, model: model ?? null }
    })
  if (log.error) unreachable.push(`${home} Fleet log: ${log.error}`)
  return { version: 1, generated, since, until, projects, agents: listed, vendors: seats.vendors || {}, runs: log.tickets || [], unreachable }
}

// The feed anyone may see: the same day, moves and people, with everything that says what the
// work is left out. Written as "copy these fields", so a field added to the private feed later
// stays private until someone adds it here. Tickets and projects get stand-in numbers and names.
export function teaser(feed: Json) {
  const stand = new Map<string, Map<number, number>>() // real repo -> real number -> stand-in number
  const alias = new Map<string, string>() // real repo -> stand-in repo
  const projects = feed.projects.map((p: Json, k: number) => {
    const letter = String.fromCharCode(65 + (k % 26)) + (k >= 26 ? Math.floor(k / 26) : "")
    const num = new Map<number, number>()
    Object.keys(p.issues)
      .map(Number)
      .sort((a, b) => a - b)
      .forEach((n, i) => num.set(n, i + 1))
    stand.set(p.repo, num)
    alias.set(p.repo, `project/${letter.toLowerCase()}`)
    const issues: Record<string, Json> = {}
    for (const [n, d] of Object.entries<Json>(p.issues))
      issues[String(num.get(Number(n)))] = { title: "", url: "", tier: d.tier, pair: d.pair, labels: [], created: d.created, pr: null, ask: null }
    return {
      repo: alias.get(p.repo),
      name: `Project ${letter}`,
      state: p.state,
      backlog: p.backlog,
      start: p.start.filter((s: Json) => num.has(s.n)).map((s: Json) => ({ n: num.get(s.n), at: s.at, who: s.who, since: s.since })),
      events: p.events
        .filter((e: Json) => num.has(e.n))
        .map((e: Json) =>
          "mark" in e
            ? { t: e.t, n: num.get(e.n), mark: e.mark, verdict: e.verdict, pr: 0, by: e.by }
            : { t: e.t, n: num.get(e.n), from: e.from, to: e.to, who: e.who },
        ),
      issues,
      code: p.code ? { pulls: p.code.pulls, added: p.code.added, removed: p.code.removed, files: p.code.files, unread: p.code.unread } : undefined,
      progress: p.progress ? { done: p.progress.done, open: p.progress.open } : undefined,
    }
  })
  const agents = feed.agents.map((a: Json) => ({
    label: a.label,
    role: a.role,
    last_seen: a.last_seen,
    seat: a.seat,
    vendor: a.vendor,
    family: a.family,
    model: a.model,
    last: a.last
      .filter((l: Json) => stand.get(l.repo)?.has(l.n))
      .map((l: Json) => ({ t: l.t, repo: alias.get(l.repo), n: stand.get(l.repo)!.get(l.n), did: l.did.startsWith("verdict ") ? l.did.replace(/ on PR #\d+$/, "") : l.did === "claimed" ? "claimed" : "note" })),
  }))
  return {
    version: 1,
    teaser: true,
    generated: feed.generated,
    since: feed.since,
    until: feed.until,
    projects,
    agents,
    vendors: feed.vendors,
    runs: feed.runs.map((r: Json) => ({ role: r.role, seat: r.seat, at: r.at, state: r.state })),
    unreachable: feed.unreachable.map(() => "a project"), // the page says "Could not read …"
  }
}
