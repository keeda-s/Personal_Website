// Opens the built site in a real browser and fails on what a visitor would see broken: a page that
// errors, a missing file, a blank screen, or a home page without its sky layer (PR 35 dropped that
// one without an error, and the daily picks went undrawn for days).
// Run: npm run build && npm run test:smoke (needs the playwright package and its Chromium)
import { spawn } from "node:child_process"
import { createRequire } from "node:module"

const { chromium } = createRequire(import.meta.url)("playwright")
const port = Number(process.env.PORT || 3123)
const base = `http://localhost:${port}`
const SUPERMOON = "/?time=night&skyevent=supermoon"
const pages = ["/", "/island/index.html?time=night", "/kitchen", "/tides", "/villa", "/villa/onboarding"]
const sizes = { desktop: { width: 1280, height: 800 }, phone: { width: 390, height: 844 } }

const server = spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", String(port)], { stdio: "ignore" })
const problems = []
let browser
try {
  for (let i = 0; ; i++) {
    try { await fetch(`${base}/tides`); break } catch (e) { if (i > 60) throw e; await new Promise((r) => setTimeout(r, 500)) }
  }
  browser = await chromium.launch()
  const visits = Object.entries(sizes).flatMap(([size, viewport]) => pages.map((path) => ({ size, viewport, path })))
  const visitor = async () => {
    for (let next; (next = visits.shift()); ) {
      const { size, viewport, path } = next
      const where = `${path} (${size})`
      const page = await browser.newPage({ viewport })
      page.on("pageerror", (e) => problems.push(`${where}: script error: ${e.message}`))
      page.on("response", (r) => {
        const url = new URL(r.url())
        // The API needs keys that a test run must not hold; pages have to stand without it.
        // Vercel serves /_vercel/ itself.
        const ours = url.origin === base && !/^\/(api|_vercel)\//.test(url.pathname)
        if (ours && r.status() >= 400) problems.push(`${where}: ${r.status()} for ${url.pathname}`)
      })
      await page.goto(base + path, { waitUntil: "load", timeout: 45_000 })
      await page.waitForTimeout(2500)
      const shot = (await page.screenshot({ timeout: 45_000 })).toString("base64")
      if (path.startsWith("/?") || path === "/" || path.startsWith("/island")) {
        if (!(await page.evaluate(() => Boolean(window.SKYEVENTS)))) problems.push(`${where}: the sky events layer is not loaded`)
        else await page.waitForSelector(".skyev-canvas", { state: "attached", timeout: 15_000 }).catch(() => problems.push(`${where}: the sky events layer never drew`))
      }
      if (path === SUPERMOON) await page.waitForFunction(() => Number(document.getElementById("moonGlow")?.style.opacity) > 0.2, null, { timeout: 30_000 }).catch(() => problems.push(`${where}: the supermoon never lit up`))
      await page.close()
      const probe = await browser.newPage()
      const colours = await probe.evaluate(async (data) => {
        const img = new Image()
        img.src = `data:image/png;base64,${data}`
        await img.decode()
        const c = document.createElement("canvas")
        c.width = c.height = 64
        const g = c.getContext("2d")
        g.drawImage(img, 0, 0, 64, 64)
        const px = g.getImageData(0, 0, 64, 64).data
        const seen = new Set()
        for (let i = 0; i < px.length; i += 4) seen.add(`${px[i] >> 3},${px[i + 1] >> 3},${px[i + 2] >> 3}`)
        return seen.size
      }, shot)
      await probe.close()
      if (colours < 8) problems.push(`${where}: the screen is blank (${colours} colours)`)
      console.log(`${where}: ${colours} colours`)
    }
  }
  await Promise.all([visitor(), visitor(), visitor()])
  // on its own, afterwards: it draws a lot, and beside the others it can leave a page still blank when its picture is taken
  visits.push(...Object.entries(sizes).map(([size, viewport]) => ({ size, viewport, path: SUPERMOON })))
  await visitor()
} catch (e) {
  problems.push(String(e.message || e))
} finally {
  await browser?.close()
  server.kill()
}
if (problems.length) { console.error([...new Set(problems)].map((p) => `- ${p}`).join("\n")); process.exit(1) }
console.log("OK")
