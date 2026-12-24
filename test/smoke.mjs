// Opens the built site in a real browser and fails on what a visitor would see broken: a page that
// errors, a missing file, a blank screen, or a home page without its sky layer (PR 35 dropped that
// one without an error, and the daily picks went undrawn for days).
// Run: npm run build && npm run test:smoke (needs the playwright package and its Chromium)
import { spawn } from "node:child_process"
import { createRequire } from "node:module"

const { chromium } = createRequire(import.meta.url)("playwright")
const port = Number(process.env.PORT || 3123)
const base = `http://localhost:${port}`
const NIGHT = "/island/index.html?time=night"
const ADVANCE = "/?time=day&skyevent=advance"
const CODED_SEA = "/?time=day&sea=code"
const scenes = ["/", NIGHT, ADVANCE, CODED_SEA]
// Opening the island is what takes the time, so the night looks take turns on the one night page. Some looks are worn by the
// moon: `lit` is the part of the scene that must light up, and `dark` what is wrong when it doesn't.
const nightLooks = {
  launch: {},
  rollout: {},
  supermoon: { lit: "moonGlow", dark: "the supermoon never lit up" },
  conjunction: { lit: "moonPlanet", dark: "the planet never showed beside the moon" },
}
const pages = ["/kitchen", "/tides", "/villa", "/villa/onboarding"]
// A seat that moved to a newer model signed its work with two labels. It is one worker: working while the seat is
// heard under either label, and in the alerts only when the whole seat went quiet with a ticket waiting.
const hours = (h) => new Date(Date.now() - h * 3600_000).toISOString()
const signed = (label, model, ago) => ({ label, role: "builder", last_seen: hours(ago), last: [{ t: hours(ago), repo: "acme/shop", n: 1, did: "note" }], seat: "builder-seat", vendor: "claude", family: "claude", model })
const old = signed("Agent: Opus 5.5 Medium", null, 15)
const crews = {
  "a seat heard under both its labels": { agents: [old, signed("Agent: Opus 5.6 Medium", "Opus 5.6", 0.05)], name: "Opus 5.6", state: "s-working", alert: /^$/ },
  "a seat heard only under its old label": { agents: [old], name: "Opus 5.5", state: "s-down", alert: /^Opus 5\.5: Quiet for 15 h, 1 ticket waits on the rail$/ },
}
const fleetDay = (agents) => ({
  version: 1, generated: hours(0), since: hours(24), until: hours(0), agents, vendors: { claude: "on" }, runs: [], unreachable: [],
  projects: [{ repo: "acme/shop", name: "shop", state: "on", backlog: 0, start: [{ n: 1, at: "ready", who: null, since: hours(20) }], events: [], issues: { 1: { title: "A ticket", tier: null, labels: [] } } }],
})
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

// A look runs in stages (a rocket waits, climbs, drops a stage), and only the stage being drawn can throw. The
// runner is too slow to watch one through, so step the page's clock over 80 seconds and draw every quarter second.
async function drawThrough(page, kind) {
  await page.waitForFunction((k) => window.SKYEVENTS?.live.some((e) => e.kind === k), kind, { timeout: 45_000 })
  await page.evaluate(() => {
    const from = performance.now()
    try {
      for (let t = 0; t < 80; t += 0.25) { performance.now = () => from + t * 1000; window.SKYEVENTS.frame({ dt: 0.1, night: 1, storm: 0 }) }
    } finally { delete performance.now }
  })
}
// Takes every event out of the sky. The events file is read again first, so that a slow first read can't put its events back later.
const clearSky = (page) => page.evaluate(async () => {
  await window.SKYEVENTS.load()
  Object.assign(window.SKYEVENTS.state, { events: [], live: [] })
})
const firstLine = (e) => String(e.message || e).split("\n")[0]

const server = spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", String(port)], { stdio: "ignore" })
const problems = []
// Said when it is found as well as at the end: a run that is stopped halfway has then told what it knew.
const problem = (text) => {
  if (problems.includes(text)) return
  problems.push(text)
  console.error(`PROBLEM ${text}`)
}
let browser
try {
  for (let i = 0; ; i++) {
    try { await fetch(`${base}/tides`); break } catch (e) { if (i > 60) throw e; await new Promise((r) => setTimeout(r, 500)) }
  }
  browser = await chromium.launch()
  const each = (paths) => Object.entries(sizes).flatMap(([size, viewport]) => paths.map((path) => ({ size, viewport, path })))
  // Opens a page and reports what goes wrong on it under `at.where`, which the caller may change.
  const open = async ({ size, viewport, path }) => {
    const at = { where: `${path} (${size})` }
    const page = await browser.newPage({ viewport })
    page.on("pageerror", (e) => problem(`${at.where}: script error: ${e.message}`))
    page.on("response", (r) => {
      const url = new URL(r.url())
      // The API needs keys that a test run must not hold; pages have to stand without it.
      // Vercel serves /_vercel/ itself.
      const ours = url.origin === base && !/^\/(api|_vercel)\//.test(url.pathname)
      if (ours && r.status() >= 400) problem(`${at.where}: ${r.status()} for ${url.pathname}`)
    })
    await page.goto(base + path, { waitUntil: "load", timeout: 45_000 })
    await page.waitForTimeout(2500)
    return { page, at }
  }
  const notBlank = async (shot, where) => {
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
    if (colours < 8) problem(`${where}: the screen is blank (${colours} colours)`)
    console.log(`${where}: ${colours} colours`)
  }
  const picture = async (page) => (await page.screenshot({ timeout: 45_000 })).toString("base64")
  const skyLayer = async (page, where) => {
    if (!(await page.evaluate(() => Boolean(window.SKYEVENTS)))) problem(`${where}: the sky events layer is not loaded`)
    else await page.waitForSelector(".skyev-canvas", { state: "attached", timeout: 15_000 }).catch(() => problem(`${where}: the sky events layer never drew`))
  }
  // Shows the night looks one after another on the night page `visit` has open, and closes it. An error stops the island's
  // own drawing for good, so after a look that failed the next one gets a fresh page, and is judged on its own.
  const takeTurns = async (visit, { page, at }) => {
    const night = at.where
    for (const [kind, { lit, dark }] of Object.entries(nightLooks)) {
      const where = `${night}, the ${kind} look`
      try {
        const cleared = await clearSky(page).then(() => true, () => false)
        if (!cleared || problems.some((p) => p.startsWith(`${at.where}: `))) {
          await page.close()
          const fresh = await open(visit)
          page = fresh.page
          at = fresh.at
          await clearSky(page)
        }
        at.where = where
        // the light may still be on from the real sky, and would pass for the look's own
        const light = (on) => page.waitForFunction(([id, on]) => { const o = Number(document.getElementById(id)?.style.opacity); return on ? o > 0.2 : o < 0.1 }, [lit, on], { timeout: 30_000 })
        if (lit) await light(false).catch(() => problem(`${where}: ${lit} is lit before the look begins`))
        await page.evaluate((k) => window.SKYEVENTS.demo(k), kind)
        await drawThrough(page, kind).catch((e) => problem(`${where}: ${firstLine(e)}`))
        const shot = await picture(page)
        await skyLayer(page, where)
        if (lit) await light(true).catch(() => problem(`${where}: ${dark}`))
        await notBlank(shot, where)
      } catch (e) {
        problem(`${where}: ${firstLine(e)}`)
      }
    }
    await page.close()
  }
  const visitor = async (visits) => {
    for (let next; (next = visits.shift()); ) {
      const { path } = next
      const { page, at } = await open(next)
      const { where } = at
      const kind = new URL(path, base).searchParams.get("skyevent")
      if (kind) await drawThrough(page, kind).catch((e) => problem(`${where}: the ${kind} look failed: ${firstLine(e)}`))
      const shot = await picture(page)
      if (path.startsWith("/?") || path === "/" || path.startsWith("/island")) await skyLayer(page, where)
      // the coded sea falls back to the painting when it can't be built, which would look fine and hide the fault
      if (path === CODED_SEA && !(await page.evaluate(() => window.SEACODE?.on))) problem(`${where}: the coded sea fell back to the painting`)
      if (path === ADVANCE) await dayLook(page).catch(firstLine).then((wrong) => wrong && problem(`${where}: ${wrong}`))
      if (path !== NIGHT) await page.close()
      await notBlank(shot, where)
      if (path === NIGHT) await takeTurns(next, { page, at })
    }
  }
  // When any part of the coded sea can't be built, the painting takes over and keeps moving, and Coded can't be chosen again.
  const seaFallback = async () => {
    const where = "/island/index.html?sea=code, its wave shader broken"
    const page = await browser.newPage({ viewport: sizes.phone })
    page.on("pageerror", (e) => problem(`${where}: script error: ${e.message}`))
    await page.addInitScript(() => {
      const gl = WebGLRenderingContext.prototype, source = gl.shaderSource
      gl.shaderSource = function (shader, text) { source.call(this, shader, /WAVE_SLOPES/.test(text) ? "broken" : text) }
    })
    await page.goto(`${base}/island/index.html?time=day&sea=code&debug`, { waitUntil: "load", timeout: 45_000 })
    const code = page.locator('[data-sea="code"]')
    await code.waitFor({ timeout: 30_000 }).catch(() => {})
    await code.evaluate((b) => b.click()).catch(() => {})
    const state = await page.evaluate(() => ({ on: window.SEACODE?.on, off: document.querySelector('[data-sea="code"]')?.disabled, painted: document.querySelector('[data-sea="paint"]')?.getAttribute("aria-pressed") }))
    if (state.on !== false || !state.off || state.painted !== "true") problem(`${where}: ${JSON.stringify(state)}`)
    const from = await page.evaluate(() => window.__island.frames)
    await page.waitForFunction((n) => window.__island.frames > n + 3, from, { timeout: 45_000 }).catch(() => problem(`${where}: the scene froze`))
    console.log(`${where}: ${JSON.stringify(state)}`)
    await page.close()
  }
  const crew = async () => {
    for (const [size, viewport] of Object.entries(sizes))
      for (const [name, want] of Object.entries(crews)) {
        const where = `/kitchen (${size}), ${name}`
        const page = await browser.newPage({ viewport })
        page.on("pageerror", (e) => problem(`${where}: script error: ${e.message}`))
        await page.route("**/api/fleet-feed", (r) => r.fulfill({ json: fleetDay(want.agents) }))
        await page.goto(`${base}/kitchen`, { waitUntil: "load", timeout: 45_000 })
        await page.waitForSelector("#crew .seat", { timeout: 30_000 }).catch(() => {})
        await page.waitForTimeout(1500)
        const seen = await page.evaluate(() => ({ seats: [...document.querySelectorAll("#crew .seat")].map((s) => `${s.querySelector("b").textContent} ${s.className}`), cooks: window.__k.chars.filter((c) => c.id.startsWith("cook:")).length, alert: document.getElementById("hAlert").textContent }))
        if (seen.seats.join() !== `${want.name} seat ${want.state}` || seen.cooks !== 1 || !want.alert.test(seen.alert)) problem(`${where}: ${JSON.stringify(seen)}`)
        else console.log(`${where}: one worker, "${seen.alert}"`)
        await page.close()
      }
  }
  // The words of a page must not wait for scripts. With every script file blocked, /villa still shows its first screen: its
  // words, its buttons and, where it fits beside them, the phone picture. A slow phone sees this until the scripts have run.
  // With JavaScript off, so that lines inside the HTML don't run either, /villa shows the same and /tides its labels.
  const villaUnscripted = async () => {
    const hero = { heading: ["header h1", 1], text: ["header h1 + p", 1], buttons: ["header a", 2] }
    const picture = { "phone picture": ["header ul", 1], "phone messages": ["header ul > *", 6] }
    const labels = { tabs: [".hero-moon-bento-header button", 2], "card labels": [".hero-moon-bento-panel:first-child .hero-card-title", 4] }
    for (const [size, viewport] of Object.entries(sizes)) {
      const villa = size === "desktop" ? { ...hero, ...picture } : hero
      for (const [path, off, parts] of [["/villa", false, villa], ["/villa", true, villa], ["/tides", true, labels]]) {
        const where = `${path} (${size}), ${off ? "JavaScript off" : "its scripts blocked"}`
        const page = await browser.newPage({ viewport, javaScriptEnabled: !off })
        let blocked = 0
        if (!off) await page.route("**/*", (r) => (r.request().resourceType() === "script" ? (blocked++, r.abort()) : r.continue()))
        await page.goto(base + path, { waitUntil: "load", timeout: 45_000 })
        const wrong = await page.evaluate((parts) => {
          // the panel on /tides fades in by CSS alone: jump to the end of it
          for (const a of document.getAnimations()) if (Number.isFinite(a.effect.getComputedTiming().endTime)) a.finish()
          const visible = (el) => {
            const box = el.getBoundingClientRect()
            if (!box.width || !box.height || box.top >= innerHeight || box.bottom <= 0) return false
            for (let e = el; e; e = e.parentElement) if (Number(getComputedStyle(e).opacity) < 1) return false
            return getComputedStyle(el).visibility === "visible"
          }
          return Object.entries(parts).flatMap(([name, [selector, least]]) => {
            const found = [...document.querySelectorAll(selector)]
            return found.length >= least && found.every(visible) ? [] : [name]
          })
        }, parts)
        if (!off && !blocked) problem(`${where}: no script file was blocked, so this proves nothing`)
        if (wrong.length) problem(`${where}: the first screen does not show its ${wrong.join(", ")}`)
        else console.log(`${where}: the first screen is there`)
        await page.close()
      }
    }
  }
  // One island scene at a time: a runner has no graphics card, and two scenes drawn at once starve each other and every page beside them.
  await Promise.all([visitor(each(scenes)).then(seaFallback), visitor(each(pages)).then(crew).then(villaUnscripted)])
} catch (e) {
  problem(String(e.message || e))
} finally {
  await browser?.close()
  server.kill()
}
if (problems.length) { console.error([...new Set(problems)].map((p) => `- ${p}`).join("\n")); process.exit(1) }
console.log("OK")
