// Pictures of the island alone, seen from one eye height under the sea: flipped about the horizon, that is its
// reflection. clean-plates.py paints it into the sea.
// Run: serve public/ (python3 -m http.server 8770 -d public), then node reflection.mjs OUT_DIR [http://localhost:8770]
// (needs the playwright package and its Chromium)
import { createRequire } from "node:module"

const { chromium } = createRequire(import.meta.url)("playwright")
const [out, base = "http://localhost:8770"] = process.argv.slice(2)
const lights = ["day", "dusk", "night", "dawn", "storm"]
const browser = await chromium.launch()
const shoot = async () => {
  for (let light; (light = lights.shift()); ) {
    const page = await browser.newPage({ viewport: { width: 1928, height: 1072 } })
    await page.route("**/api/**", (r) => r.fulfill({ status: 404, body: "" }))
    await page.addInitScript(() => { window.__CAMDBG = { p: [0, -1, 0], t: [0, -1, -10] } })
    const when = light === "storm" ? "day&storm=0.5" : light
    await page.goto(`${base}/island/index.html?noreef&spare=0&work=0,0,0&use=0,0,0&time=${when}`)
    await page.waitForTimeout(24_000)
    await page.addStyleTag({ content: "html,body,.stage{background:transparent!important} body *{visibility:hidden!important} #tree{visibility:visible!important;opacity:1!important}" })
    await page.waitForTimeout(500)
    await page.screenshot({ path: `${out}/rf-${light}.png`, omitBackground: true })
    await page.close()
  }
}
await Promise.all([shoot(), shoot()])
await browser.close()
