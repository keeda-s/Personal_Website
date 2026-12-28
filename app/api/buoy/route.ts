import { NextResponse } from "next/server"
import { FRESH, read } from "@/lib/buoy"

// The swell the Department of Transport's buoy off Cape Naturaliste measured last, for the island's surf card. It is printed on a
// picture whose address changes with every reading, so the page that shows it is asked for the address first. Takes no input.
export const dynamic = "force-dynamic"

const site = "https://www.transport.wa.gov.au"
const page = `${site}/marine/charts-warnings-current-conditions/coastal-data-charts/wave-data/cape-naturaliste`

const get = async (url: string) => {
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(4000) })
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  return response
}

export async function GET() {
  let buoy = null
  try {
    const address = (await (await get(page)).text()).match(/\/getmedia\/[\w-]+\/DWN_POLD\.GIF/i)?.[0]
    if (address) {
      const picture = await get(site + address)
      const posted = Date.parse(picture.headers.get("last-modified") ?? "")
      const reading = read(new Uint8Array(await picture.arrayBuffer()), posted)
      if (reading && Date.now() - Date.parse(reading.at) < FRESH) buoy = reading
    }
  } catch {
    // the Department's site is not answering: no measured swell, the forecast is shown
  }
  // Vercel keeps the answer for everyone: ten minutes, a missing one for two
  return NextResponse.json({ buoy }, { headers: { "cache-control": `public, max-age=0, s-maxage=${buoy ? 600 : 120}` } })
}
