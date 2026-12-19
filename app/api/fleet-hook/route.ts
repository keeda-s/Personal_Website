import { NextResponse } from "next/server"
import { configured, repos, signedByGitHub, stale } from "@/lib/fleet/server"

// GitHub tells us something moved in a repo. The delivery must carry GitHub's signature; all we
// take from it is which repo and which issue, to mark that part of the feed stale. Nothing is kept.
export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  const body = await request.text()
  if (!configured() || !signedByGitHub(body, request.headers.get("x-hub-signature-256"))) {
    return NextResponse.json({ error: "Not accepted." }, { status: 401 })
  }
  let repo = ""
  let issue: number | undefined
  try {
    const delivery = JSON.parse(body)
    repo = String(delivery.repository?.full_name || "")
    const n = delivery.issue?.number ?? delivery.pull_request?.number
    issue = Number.isInteger(n) ? n : undefined
  } catch {
    return NextResponse.json({ error: "Not JSON." }, { status: 400 })
  }
  if (!(await repos()).includes(repo.toLowerCase())) return NextResponse.json({ ok: true, shown: false }) // not a repo the kitchen shows
  stale(repo, issue)
  return NextResponse.json({ ok: true, shown: true })
}
