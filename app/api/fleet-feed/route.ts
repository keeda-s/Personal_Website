import { cookies } from "next/headers"
import { NextResponse } from "next/server"
import { teaser } from "@/lib/fleet/feed"
import { configured, COOKIE, liveFeed, unlocked } from "@/lib/fleet/server"

// The feed the kitchen page (public/kitchen) draws. Anyone gets the teaser: the same moves with
// no title, ask, link or real number. The full feed needs the unlock cookie (api/fleet-unlock).
export const dynamic = "force-dynamic"

export async function GET() {
  if (!configured()) return NextResponse.json({ error: "The fleet feed is not configured." }, { status: 501 })
  try {
    const feed = await liveFeed()
    const open = unlocked((await cookies()).get(COOKIE)?.value)
    return NextResponse.json(open ? feed : teaser(feed), { headers: { "Cache-Control": "private, no-store" } })
  } catch {
    return NextResponse.json({ error: "The fleet feed could not be built." }, { status: 502 })
  }
}
