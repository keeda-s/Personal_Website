// The live fleet feed, built on this server from GitHub and kept in the host's data cache.
// Server-only: everything here needs secrets from the environment and none of it is sent to a
// browser except through app/api/fleet-feed.
//
//   FLEET_GITHUB_TOKEN   read-only token for the repos below (issues, pull requests, contents)
//   FLEET_HOME           the factory's own repo (registry, seats, run log); default below
//   FLEET_WATCH          extra repos to show, comma-separated (read-only); default keeda-s/Personal_Website
//   FLEET_HOOK_SECRET    optional: the secret GitHub signs webhook deliveries with. Unset, deliveries are
//                        refused and the feed refreshes by polling (within HEAL seconds)
//   KITCHEN_PASSPHRASE + KITCHEN_COOKIE_SECRET  optional: set both and titles, asks and links need the
//                        passphrase again. Unset, the kitchen is public with its real details.
import { createHmac, timingSafeEqual } from "node:crypto"
import { revalidateTag, unstable_cache } from "next/cache"
import { assemble, authorsFor, buildProject, runs, targets, zulu, type Target } from "./feed"

/* eslint-disable @typescript-eslint/no-explicit-any */
const HOME = () => process.env.FLEET_HOME || "keeda-s/Software-Factory"
const WATCH = () => (process.env.FLEET_WATCH || "keeda-s/Personal_Website").split(",").map((s) => s.trim()).filter(Boolean)
const DAY = 24 * 3600_000
const HEAL = 120 // seconds: a repo's part is rebuilt at least this often, so a missed delivery heals
const SLOW = 600 // seconds: the registry, and one issue's own comments or events

export const configured = () => Boolean(process.env.FLEET_GITHUB_TOKEN)
export const tagFor = (repo: string) => `fleet:${repo.toLowerCase()}`
export const issueTag = (repo: string, n: number | string) => `fleet-issue:${repo.toLowerCase()}#${n}`

// GET only: nothing here writes to GitHub.
async function github(path: string): Promise<any> {
  const r = await fetch(`https://api.github.com/${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${process.env.FLEET_GITHUB_TOKEN}`,
      "X-GitHub-Api-Version": "2022-11-28",
    },
    cache: "no-store",
  })
  if (!r.ok) throw new Error(`GitHub ${r.status} for ${path.split("?")[0]}`)
  return r.json()
}

const file = async (repo: string, path: string) =>
  JSON.parse(Buffer.from((await github(`repos/${repo}/contents/${path}`)).content, "base64").toString("utf8"))

// The registry (which repos, whose word counts) and the seats (which agent is which provider's).
const config = unstable_cache(
  async (home: string) => ({ reg: await file(home, "config/projects.json"), seats: await file(home, "config/fleet.json") }),
  ["fleet-config"],
  { revalidate: SLOW, tags: ["fleet-config"] },
)

// One issue's own comments or events: most of a rebuild's calls, and they change only when that
// issue does. This server instance remembers them for SLOW seconds, and a webhook delivery for the
// issue forgets them at once (stale(), below). Another instance that missed the delivery is at most
// SLOW seconds behind on an ask's wording. In memory only, never written anywhere.
const remembered = new Map<string, { at: number; answer: Promise<any> }>()
const lookup = (repo: string) => (path: string) => {
  const key = `${issueTag(repo, /\/issues\/(\d+)\//.exec(path)?.[1] ?? "0")} ${path}`
  const now = Date.now()
  const had = remembered.get(key)
  if (had && now - had.at < SLOW * 1000) return had.answer
  if (remembered.size > 2000) for (const [k, v] of remembered) if (now - v.at >= SLOW * 1000) remembered.delete(k)
  const answer = github(path)
  remembered.set(key, { at: now, answer })
  answer.catch(() => remembered.delete(key)) // a failed read is asked again next time
  return answer
}

// One repo's part of the feed, rebuilt when its tag is marked stale (a webhook delivery) or HEAL
// seconds have passed. `at` is when; the page reads it as the feed's freshness. A repo that
// cannot be read is remembered as that for the same time, so it is not asked on every request.
const part = (target: Target, reg: any, home: string) =>
  unstable_cache(
    async (): Promise<{ built?: any; error?: string; at: number }> => {
      const now = Date.now()
      try {
        return { built: await buildProject(target, reg, home, zulu(now - DAY), zulu(now), github, lookup(target.repo)), at: now }
      } catch (e) {
        return { error: e instanceof Error ? e.message : "could not be read", at: 0 }
      }
    },
    ["fleet-part", target.repo.toLowerCase(), target.state, home.toLowerCase()],
    { revalidate: HEAL, tags: [tagFor(target.repo)] },
  )()

const runLog = (reg: any, home: string) =>
  unstable_cache(
    async (): Promise<{ tickets?: any[]; error?: string }> => {
      const now = Date.now()
      try {
        return { tickets: await runs(home, authorsFor(reg, home, home), zulu(now - DAY), zulu(now), github) }
      } catch (e) {
        return { error: e instanceof Error ? e.message : "could not be read" }
      }
    },
    ["fleet-runs", home.toLowerCase()],
    { revalidate: HEAL, tags: [tagFor(home)] },
  )()

export async function repos(): Promise<string[]> {
  const { reg } = await config(HOME())
  return targets(reg, WATCH()).map((t) => t.repo.toLowerCase())
}

// The whole private feed. A repo that cannot be read is named in `unreachable`; the rest still show.
export async function liveFeed() {
  const home = HOME()
  const { reg, seats } = await config(home)
  const list = targets(reg, WATCH())
  const [log, ...built] = await Promise.all([runLog(reg, home), ...list.map((target) => part(target, reg, home))])
  const parts = list.map((target, i) => ({ target, ...built[i] }))
  // The feed is as new as its newest part: `generated` moves only when something was rebuilt, so
  // a page that asks every few seconds is told "nothing new" by an unchanged stamp.
  const newest = Math.max(...parts.map((p) => p.at), 0) || Date.now()
  const oldest = Math.min(...parts.filter((p) => p.at).map((p) => p.at), newest)
  return assemble(parts, seats, log, home, zulu(oldest - DAY), zulu(newest), zulu(newest))
}

// A webhook delivery: mark that repo's part stale, and the one issue it is about. Nothing from
// the delivery is kept.
export function stale(repo: string, issue?: number) {
  revalidateTag(tagFor(repo))
  if (issue) for (const key of remembered.keys()) if (key.startsWith(`${issueTag(repo, issue)} `)) remembered.delete(key)
}

const sign = (text: string, secret: string) => createHmac("sha256", secret).update(text).digest("hex")
const equal = (a: string, b: string) => {
  const x = Buffer.from(sign(a, "compare")), y = Buffer.from(sign(b, "compare")) // same length, so the compare leaks nothing
  return timingSafeEqual(x, y)
}

// GitHub's signature over the exact bytes it sent (X-Hub-Signature-256).
export function signedByGitHub(body: string, header: string | null) {
  const secret = process.env.FLEET_HOOK_SECRET
  return Boolean(secret && header && equal(header, `sha256=${sign(body, secret)}`))
}

export const COOKIE = "kitchen"
const MONTH = 30 * 24 * 3600

// The lock is on only when both a passphrase and the cookie secret are set.
export const isProtected = () => Boolean(process.env.KITCHEN_PASSPHRASE && process.env.KITCHEN_COOKIE_SECRET)

export function passes(passphrase: unknown) {
  const real = process.env.KITCHEN_PASSPHRASE
  return Boolean(real && process.env.KITCHEN_COOKIE_SECRET && typeof passphrase === "string" && equal(passphrase, real))
}

// The unlock cookie: an expiry time and its signature. Nothing about the person is in it.
export function pass() {
  const until = String(Math.floor(Date.now() / 1000) + MONTH)
  return { value: `${until}.${sign(until, process.env.KITCHEN_COOKIE_SECRET!)}`, maxAge: MONTH }
}

export function unlocked(cookie: string | undefined) {
  if (!isProtected()) return true // no passphrase set: the kitchen is public
  const secret = process.env.KITCHEN_COOKIE_SECRET
  if (!secret || !cookie) return false
  const [until, mac] = cookie.split(".")
  return Boolean(until && mac && /^\d+$/.test(until) && Number(until) > Date.now() / 1000 && equal(mac, sign(until, secret)))
}
