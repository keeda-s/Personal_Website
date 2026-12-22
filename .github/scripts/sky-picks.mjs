// Merges the daily scout's pull request once `check` is green, with nobody in between (sky-picks.yml).
// Only a pull request that changes the picks file and nothing else; the exact commit that was checked.
import { spawnSync } from "node:child_process"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

export const PICKS = "public/island/sky-events.json"

/** Why this pull request is not the scout's to merge, or null when it is. */
export function refusal(pr, files, sha, repo) {
  if (pr.state !== "open" || pr.draft) return "not open, or a draft"
  if (pr.base.ref !== "main") return "not into main"
  if (pr.head.repo?.full_name !== repo) return "from a fork"
  if (!pr.head.ref.startsWith("scout/")) return "not a scout branch"
  if (pr.head.sha !== sha) return "pushed to since the check"
  if (pr.changed_files !== 1 || files.length !== 1) return "changes more than the picks"
  if (files[0].filename !== PICKS || files[0].status !== "modified") return "does not just edit the picks"
  return null
}

function gh(...args) {
  const r = spawnSync("gh", ["api", ...args], { encoding: "utf8" })
  if (r.status !== 0) throw new Error(`gh api ${args.join(" ")}: ${r.stderr || r.stdout}`)
  return r.stdout
}

function main() {
  const { REPO: repo, SHA: sha } = process.env
  for (const { number } of JSON.parse(gh(`repos/${repo}/commits/${sha}/pulls`))) {
    const pr = JSON.parse(gh(`repos/${repo}/pulls/${number}`))
    const files = JSON.parse(gh(`repos/${repo}/pulls/${number}/files`))
    const why = refusal(pr, files, sha, repo)
    if (why) { console.log(`#${number}: left alone (${why})`); continue }
    // Main's own validator, never the pull request's.
    const file = join(mkdtempSync(join(tmpdir(), "picks-")), "picks.json")
    writeFileSync(file, gh(`repos/${repo}/contents/${PICKS}?ref=${sha}`, "-H", "Accept: application/vnd.github.raw"))
    const checked = spawnSync("node", ["scout/validate.mjs", file], { encoding: "utf8" })
    if (checked.status !== 0) throw new Error(`#${number}: ${checked.stderr}`)
    gh("-X", "PUT", `repos/${repo}/pulls/${number}/merge`, "-f", `sha=${sha}`, "-f", "merge_method=squash")
    console.log(`#${number}: merged ${sha}`)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
