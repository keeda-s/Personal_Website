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
const CONJUNCTION = "/?time=night&skyevent=conjunction"
const ADVANCE = "/?time=day&skyevent=advance"
const scenes = ["/", "/island/index.html?time=night", "/?time=night&skyevent=launch", "/?time=night&skyevent=rollout", SUPERMOON, CONJUNCTION, ADVANCE]
const pages = ["/kitchen", "/tides", "/villa", "/villa/onboarding"]
const sizes = { desktop: { width: 1280, height: 800 }, phone: { width: 390, height: 844 } }

// By day a big advance is really painted, in solid colour (the canvas in front only adds light, which a day sky swallows),
// and pointing at it opens its card; a night event live at the same time paints nothing and answers nowhere.
async function dayLook(page) {
  const painted = () => page.evaluate(() => {
    for (let i = 0; i < 80; i++) window.SKYEVENTS.frame({ dt: 0.1, night: 0, storm: 0 })
    const solid = (c) => {
      if (!c || getComputedStyle(c).display === "none") return { n: 0 }
      const { data } = c.getContext("2d").getImageData(0, 0, c.width, c.height)
      let n = 0, any = 0, x = 0, y = 0
      for (let i = 3; i < data.length; i += 4) {
        if (data[i]) any++
        if (data[i] > 200) { n++; x += ((i >> 2) % c.width); y += Math.floor((i >> 2) / c.width) }
      }
      return { n, any, x: (x / n) * (innerWidth / c.width), y: (y / n) * (innerHeight / c.height) }
    }
    let answers = 0
    for (let y = 0; y < innerHeight; y += 12) for (let x = 0; x < innerWidth; x += 12) if (window.SKYEVENTS.at(x, y)) answers++
    return { ...solid(document.querySelector(".skyev-back")), front: solid(document.querySelector(".skyev-canvas")).any, answers }
  })
  const look = await painted()
  if (look.n < 800) return `the advance look is not drawn by day (${look.n} solid pixels)`
  await page.mouse.move(look.x, look.y)
  const opened = await page.waitForSelector(".skyev-card.open", { timeout: 20_000 }).catch(() => null)
  if (!opened) return "pointing at the advance by day opens no card"
  await page.evaluate(() => { window.SKYEVENTS.state.events = []; window.SKYEVENTS.demo("launch") })
  const night = await painted()
  if (night.any || night.front || night.answers) return `a launch shows by day (${JSON.stringify(night)})`
}

const server = spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", String(port)], { stdio: "ignore" })
const problems = []
let browser
try {
  for (let i = 0; ; i++) {
    try { await fetch(`${base}/tides`); break } catch (e) { if (i > 60) throw e; await new Promise((r) => setTimeout(r, 500)) }
  }
  browser = await chromium.launch()
  const each = (paths) => Object.entries(sizes).flatMap(([size, viewport]) => paths.map((path) => ({ size, viewport, path })))
  const visitor = async (visits) => {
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
      const kind = new URL(path, base).searchParams.get("skyevent")
      if (kind) {
        // A look runs in stages (a rocket waits, climbs, drops a stage), and only the stage being drawn can throw. The
        // runner is too slow to watch one through, so step the page's clock over 80 seconds and draw every quarter second.
        await page.waitForFunction((k) => window.SKYEVENTS?.live.some((e) => e.kind === k), kind, { timeout: 45_000 })
          .then(() => page.evaluate(() => {
            const from = performance.now()
            try {
              for (let t = 0; t < 80; t += 0.25) { performance.now = () => from + t * 1000; window.SKYEVENTS.frame({ dt: 0.1, night: 1, storm: 0 }) }
            } finally { delete performance.now }
          }))
          .catch((e) => problems.push(`${where}: the ${kind} look failed: ${e.message.split("\n")[0]}`))
      }
      const shot = (await page.screenshot({ timeout: 45_000 })).toString("base64")
      if (path.startsWith("/?") || path === "/" || path.startsWith("/island")) {
        if (!(await page.evaluate(() => Boolean(window.SKYEVENTS)))) problems.push(`${where}: the sky events layer is not loaded`)
        else await page.waitForSelector(".skyev-canvas", { state: "attached", timeout: 15_000 }).catch(() => problems.push(`${where}: the sky events layer never drew`))
      }
      if (path === SUPERMOON) await page.waitForFunction(() => Number(document.getElementById("moonGlow")?.style.opacity) > 0.2, null, { timeout: 30_000 }).catch(() => problems.push(`${where}: the supermoon never lit up`))
      if (path === CONJUNCTION) await page.waitForFunction(() => Number(document.getElementById("moonPlanet")?.style.opacity) > 0.2, null, { timeout: 30_000 }).catch(() => problems.push(`${where}: the planet never showed beside the moon`))
      if (path === ADVANCE) await dayLook(page).catch((e) => e.message.split("\n")[0]).then((wrong) => wrong && problems.push(`${where}: ${wrong}`))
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
  // One island scene at a time: a runner has no graphics card, and two scenes drawn at once starve each other and every page beside them.
  await Promise.all([visitor(each(scenes)), visitor(each(pages))])
} catch (e) {
  problems.push(String(e.message || e))
} finally {
  await browser?.close()
  server.kill()
}
if (problems.length) { console.error([...new Set(problems)].map((p) => `- ${p}`).join("\n")); process.exit(1) }
console.log("OK")
