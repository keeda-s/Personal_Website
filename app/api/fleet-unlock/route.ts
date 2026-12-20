import { cookies } from "next/headers"
import { NextResponse } from "next/server"
import { COOKIE, isProtected, pass, passes, unlocked } from "@/lib/fleet/server"

// The passphrase unlocks the full kitchen (titles, asks, links) in this browser for a month.
export const dynamic = "force-dynamic"

const cookie = { httpOnly: true, secure: true, sameSite: "strict" as const, path: "/" }

// Whether this browser is unlocked, so the page can offer the right button.
export async function GET() {
  const open = unlocked((await cookies()).get(COOKIE)?.value)
  return NextResponse.json({ unlocked: open, protected: isProtected() }, { headers: { "Cache-Control": "private, no-store" } })
}

export async function POST(request: Request) {
  let passphrase: unknown
  try {
    passphrase = (await request.json()).passphrase
  } catch {
    passphrase = undefined
  }
  await new Promise((r) => setTimeout(r, 400)) // every guess costs the same wait, right or wrong
  if (!passes(passphrase)) return NextResponse.json({ ok: false }, { status: 401 })
  const { value, maxAge } = pass()
  const res = NextResponse.json({ ok: true })
  res.cookies.set(COOKIE, value, { ...cookie, maxAge })
  return res
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true })
  res.cookies.set(COOKIE, "", { ...cookie, maxAge: 0 })
  return res
}
