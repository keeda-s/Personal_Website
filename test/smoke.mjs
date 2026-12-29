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
const CODED_SEA = "/"
const PAINTED_SEA = "/?time=day&sea=paint"
const scenes = [CODED_SEA, NIGHT, ADVANCE, PAINTED_SEA]
// Opening the island is what takes the time, so the night looks take turns on the one night page. Some looks are worn by the
// moon: `lit` is the part of the scene that must light up, and `dark` what is wrong when it doesn't. `drawn` looks at what
// the look has painted, and says what is wrong with it.
const nightLooks = {
  launch: { drawn: sunkenPad },
  rollout: { drawn: rocketWaits },
  spacecraft: { drawn: (page) => hangsClear(page, "craft", "News from a spacecraft", 800) },
  planets: { drawn: planetsShow },
  fireworks: { drawn: burstsShow },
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
// Drawing the island without a graphics card is what takes the time, so its pages are drawn at half sharpness: a quarter of the
// pixels, in a window of the same size. What a check counts on a canvas is in window pixels, and means the same at any sharpness.
const SHARPNESS = 0.5

// Runs in every scene page: what a sky canvas has painted, in window pixels (one canvas pixel covers kx by ky of them). `any` counts
// every pixel with something on it; the rest is about the solid ones, so that a faint glow doesn't count. Those inside
// `but` (a box this gave before) are left out.
function paintedOn(selector, but) {
  const c = document.querySelector(selector), box = { n: 0, any: 0, left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
  if (!c || getComputedStyle(c).display === "none") return box
  const { data } = c.getContext("2d").getImageData(0, 0, c.width, c.height), kx = innerWidth / c.width, ky = innerHeight / c.height
  let sx = 0, sy = 0, solid = 0
  for (let i = 3; i < data.length; i += 4) {
    if (!data[i]) continue
    box.any += kx * ky
    if (data[i] <= 200) continue
    const x = ((i >> 2) % c.width) * kx, y = Math.floor((i >> 2) / c.width) * ky
    if (but && x > but.left - 12 && x < but.right + 12 && y > but.top - 12 && y < but.bottom + 12) continue
    solid++; box.n += kx * ky; sx += x + (kx - 1) / 2; sy += y + (ky - 1) / 2
    box.left = Math.min(box.left, x); box.right = Math.max(box.right, x + kx - 1); box.top = Math.min(box.top, y); box.bottom = Math.max(box.bottom, y + ky - 1)
  }
  return { ...box, x: sx / solid, y: sy / solid }
}

// By day a big advance is really painted, in solid colour (the canvas in front only adds light, which a day sky swallows),
// and pointing at it opens its card. A launch live at the same time paints nothing and answers nowhere until night; then
// each of the two opens its own card. Both are put there by the test, so today's picks change nothing.
async function dayLook(page) {
  const titles = { advance: "A big step for people", launch: "Rocket launch tonight" }
  await clearSky(page)
  const both = await page.evaluate(() => {
    const SKY = window.SKYEVENTS
    SKY.demo("launch"); SKY.demo("advance")
    const draw = (night) => { for (let i = 0; i < 80; i++) SKY.frame({ dt: 0.1, night, storm: 0 }) }
    const answers = () => {
      const kinds = new Set()
      for (let y = 0; y < innerHeight; y += 12) for (let x = 0; x < innerWidth; x += 12) { const hit = SKY.at(x, y); if (hit) kinds.add(hit.ev.kind) }
      return [...kinds].sort().join(" and ")
    }
    // the page's own frames bring the day back between two calls, so the night is drawn, pointed at and read in this one
    const cardAt = ({ x, y }) => {
      const target = document.elementFromPoint(x, y)
      if (!target) return "nothing to point at"
      target.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse", clientX: x, clientY: y }))
      SKY.frame({ dt: 0.1, night: 1, storm: 0 })
      return document.querySelector(".skyev-card.open h3")?.textContent || "no card"
    }
    draw(0)
    const day = { ...window.paintedOn(".skyev-back"), answers: answers() }
    draw(1)
    const balloon = window.paintedOn(".skyev-back"), rocket = window.paintedOn(".skyev-back", day)
    const night = { answers: answers(), rocket: rocket.n, advance: balloon.n - rocket.n > 800 ? cardAt(day) : "nothing drawn", launch: rocket.n > 100 ? cardAt(rocket) : "nothing drawn" }
    draw(0)
    return { day, night }
  })
  const { day, night } = both
  if (day.n < 800) return `the advance look is not drawn by day (${day.n} solid pixels)`
  if (day.answers !== "advance") return `by day, with an advance and a launch live, what answers is: ${day.answers || "nothing"}`
  await page.mouse.move(day.x, day.y)
  const opened = await page.waitForSelector(".skyev-card.open", { timeout: 20_000 }).catch(() => null)
  if (!opened) return "pointing at the advance by day opens no card"
  const title = await page.textContent(".skyev-card h3")
  if (title !== titles.advance) return `pointing at the advance by day opens "${title}"`
  if (night.answers !== "advance and launch") return `by night, with an advance and a launch live, what answers is: ${night.answers || "nothing"}`
  for (const kind of ["advance", "launch"]) if (night[kind] !== titles[kind]) return `pointing at the ${kind} by night, with both live, opens: ${night[kind]} (${JSON.stringify(night)})`
  const alone = await page.evaluate(() => {
    window.SKYEVENTS.state.events = []; window.SKYEVENTS.demo("launch")
    for (let i = 0; i < 80; i++) window.SKYEVENTS.frame({ dt: 0.1, night: 0, storm: 0 })
    let answers = 0
    for (let y = 0; y < innerHeight; y += 12) for (let x = 0; x < innerWidth; x += 12) if (window.SKYEVENTS.at(x, y)) answers++
    return { any: window.paintedOn(".skyev-back").any, front: window.paintedOn(".skyev-canvas").any, answers }
  })
  if (alone.any || alone.front || alone.answers) return `a launch shows by day (${JSON.stringify(alone)})`
}

// The rocket that has not flown stands in solid colour behind the island's canvas, and no part of it is behind the rock. On a
// phone it is looked at on a 360 px wide one too, where the gap beside the island is too narrow for a launch's pad.
async function rocketWaits(page) {
  const size = page.viewportSize()
  for (const viewport of size.width < 500 ? [size, { width: 360, height: 800 }] : [size]) {
    const at = `at ${viewport.width}x${viewport.height}`
    await page.setViewportSize(viewport)
    try {
      // the page tells the sky layer where the island is on its next frame
      await page.waitForFunction((w) => window.SKYEVENTS.state.sky.w === w, viewport.width, { timeout: 30_000 })
      const rocket = await page.evaluate(() => {
        for (let i = 0; i < 40; i++) window.SKYEVENTS.frame({ dt: 0.1, night: 1, storm: 0 })
        return { ...window.paintedOn(".skyev-back"), isle: window.SKYEVENTS.state.sky.isle }
      })
      if (rocket.n < 100) return `no rocket is drawn ${at} (${rocket.n} solid pixels)`
      if (!(rocket.right < rocket.isle[0] || rocket.left > rocket.isle[1])) return `the rocket is behind the island ${at} (${JSON.stringify(rocket)})`
    } finally { await page.setViewportSize(size) }
  }
}

// A look that hangs in open sky (a craft, planets) is painted in solid colour on the canvas behind the island (a kind without a look of its own is a glint, which
// paints nothing there), clear of the projects' names, and opens its own card. By day and in a full storm nothing is painted and
// nothing answers. All in one go: between two calls the page's own frames bring its own night back.
async function hangsClear(page, what, title, least) {
  const seen = await page.evaluate(() => {
    const SKY = window.SKYEVENTS
    const look = (night, storm) => {
      for (let i = 0; i < 80; i++) SKY.frame({ dt: 0.1, night, storm })
      let answers = 0
      for (let y = 0; y < innerHeight; y += 12) for (let x = 0; x < innerWidth; x += 12) if (SKY.at(x, y)) answers++
      return { ...window.paintedOn(".skyev-back"), answers }
    }
    const night = look(1, 0)
    if (!night.n) return { night }
    const over = [...document.querySelectorAll(".pstar .hit, .pstar .pname, .wordmark")].filter((e) => {
      const r = e.getBoundingClientRect()
      return r.width && r.left < night.right && r.right > night.left && r.top < night.bottom && r.bottom > night.top
    }).map((e) => e.closest(".pstar")?.dataset.name || "the wordmark")
    const x = (night.left + night.right) / 2, y = (night.top + night.bottom) / 2
    document.elementFromPoint(x, y).dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse", clientX: x, clientY: y }))
    SKY.frame({ dt: 0.1, night: 1, storm: 0 })
    const card = document.querySelector(".skyev-card.open h3")?.textContent || "no card"
    return { night, over, card, hidden: { "by day": look(0, 0), "in a full storm": look(1, 1) } }
  })
  if (seen.night.n < least) return `no ${what} drawn (${seen.night.n} solid pixels)`
  if (seen.over.length) return `the ${what} drawn over ${seen.over.join(" and ")}`
  if (seen.card !== title) return `pointing at the ${what} opens: ${seen.card}`
  for (const [when, { any, answers }] of Object.entries(seen.hidden)) if (any || answers) return `the ${what} still shown ${when} (${any} pixels, answers at ${answers} places)`
}

// The preview's two planets, side by side: Mars on the left is plainly redder than Jupiter on the right. Their light is judged
// around the white middles, in the halves of the box that holds them.
async function planetsShow(page) {
  const wrong = await hangsClear(page, "planets", "Mars and Jupiter tonight", 60)
  if (wrong) return wrong
  const [mars, jupiter] = await page.evaluate(() => {
    for (let i = 0; i < 80; i++) window.SKYEVENTS.frame({ dt: 0.1, night: 1, storm: 0 })
    const box = window.paintedOn(".skyev-back"), c = document.querySelector(".skyev-back"), k = c.width / innerWidth
    const { data } = c.getContext("2d").getImageData(0, 0, c.width, c.height), sum = [[0, 0], [0, 0]]
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 60) continue
      const side = sum[((i >> 2) % c.width) / k < (box.left + box.right) / 2 ? 0 : 1]
      side[0] += data[i] * data[i + 3]; side[1] += data[i + 2] * data[i + 3]
    }
    return sum.map(([red, blue]) => blue / red)
  })
  if (!(mars < jupiter - 0.12)) return `Mars is not redder than Jupiter (blue to red: ${mars} and ${jupiter})`
}

// Far-off fireworks are painted in solid colour on the canvas behind the island (a glint paints nothing there), beside it and clear of
// the names and the moon. The places they open in answer, also while they are dark, and nowhere else does; one opens their card.
// By day and in a full storm nothing is painted and nothing answers. The clock is stepped here, so a slow runner sees every burst whole.
async function burstsShow(page) {
  const seen = await page.evaluate(() => {
    const SKY = window.SKYEVENTS, now = { t: performance.now() }
    const run = (frames, night, storm) => { for (let i = 0; i < frames; i++) { now.t += 100; SKY.frame({ dt: 0.1, night, storm }) } }
    const answers = () => {
      const at = []
      for (let y = 0; y < innerHeight; y += 6) for (let x = 0; x < innerWidth; x += 6) if (SKY.at(x, y)) at.push([x, y])
      return at
    }
    performance.now = () => now.t
    try {
      run(80, 0, 0)      // by day first: the night then begins with a dark sky
      const day = { ...window.paintedOn(".skyev-back"), answers: answers().length }
      for (let i = 0; i < 40 && !answers().length; i++) run(1, 1, 0)
      const dark = answers()
      const all = { n: 0, left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
      run(40, 1, 0)
      for (let i = 0; i < 20; i++) {
        run(4, 1, 0)
        const p = window.paintedOn(".skyev-back")
        all.n = Math.max(all.n, p.n)
        for (const side of ["left", "top"]) all[side] = Math.min(all[side], p[side])
        for (const side of ["right", "bottom"]) all[side] = Math.max(all[side], p[side])
      }
      if (!all.n || !dark.length) return { all, dark: dark.length }
      const { isle, y, h } = SKY.state.sky, moon = SKY.state.moon
      const over = [...document.querySelectorAll(".pstar .hit, .pstar .pname, .wordmark")].filter((e) => {
        const r = e.getBoundingClientRect()
        return r.width && dark.some(([x, y]) => x > r.left && x < r.right && y > r.top && y < r.bottom)
      }).map((e) => e.closest(".pstar")?.dataset.name || "the wordmark")
      if (dark.some(([x]) => x > isle[0] && x < isle[1]) || (all.left < isle[1] && all.right > isle[0])) over.push("the island")
      if (moon && dark.some(([x, y]) => Math.hypot(x - moon[0], y - moon[1]) < moon[2])) over.push("the moon")
      if (all.bottom > y + h) over.push("the water")
      const reach = [Math.min(...dark.map((p) => p[0])), Math.min(...dark.map((p) => p[1])), Math.max(...dark.map((p) => p[0])), Math.max(...dark.map((p) => p[1]))]
      const outside = all.left < reach[0] - 6 || all.top < reach[1] - 6 || all.right > reach[2] + 6 || all.bottom > reach[3] + 6
      const [px, py] = dark[dark.length >> 1]
      document.elementFromPoint(px, py).dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse", clientX: px, clientY: py }))
      run(1, 1, 0)
      const card = document.querySelector(".skyev-card.open h3")?.textContent || "no card"
      run(80, 1, 1)
      const storm = { ...window.paintedOn(".skyev-back"), answers: answers().length }
      return { all, dark: dark.length, over, outside: outside && { all, reach }, card, hidden: { "by day": day, "in a full storm": storm } }
    } finally { delete performance.now }
  })
  if (!(seen.all.n > 150)) return `no fireworks are drawn (${seen.all.n} solid pixels at most)`
  if (!seen.dark) return "the fireworks answer nowhere while their sky is dark"
  if (seen.over.length) return `the fireworks are over ${seen.over.join(" and ")}`
  if (seen.outside) return `the fireworks are drawn outside of where they answer (${JSON.stringify(seen.outside)})`
  if (seen.card !== "The turn of the year") return `pointing at the fireworks opens: ${seen.card}`
  for (const [when, { any, answers }] of Object.entries(seen.hidden)) if (any || answers) return `the fireworks still show ${when} (${any} pixels, answers at ${answers} places)`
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
// A tapped rocket keeps its card while any of it shows above the water, though its pad is under; once its trail has faded
// nothing of it does, and the card closes and stays closed. Judged on the page's clock, within one of its frames.
function sunkenPad(page) {
  return page.evaluate(() => {
    const S = window.SKYEVENTS.state, card = document.querySelector(".skyev-card"), open = () => Boolean(S.pinned) && card.classList.contains("open")
    let now = performance.now(), above
    const draw = (night) => window.SKYEVENTS.frame({ dt: 0.1, night, storm: 0, above })
    performance.now = () => now
    try {
      for (let i = 0; i < 80; i++) draw(0)
      for (let i = 0; i < 80; i++) draw(1)
      const l = S.live.find((l) => l.ev.kind === "launch"), pad = l.k.spot(l, S.sky, true)
      const until = (t) => { for (let i = 0; i < 1000 && l.t < t; i++) { now += 100; draw(1) } }
      until(12)
      for (let y = 0; y < pad[1] - 80 && !S.pinned; y += 8) for (let x = 0; x < innerWidth && !S.pinned; x += 8) {
        if (window.SKYEVENTS.at(x, y) === l) document.elementFromPoint(x, y).dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 79, pointerType: "touch", clientX: x, clientY: y }))
        if (S.pinned) document.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 79, pointerType: "touch" }))
      }
      draw(1)
      if (!open()) return "a tap on the rocket in flight opens no card"
      above = (x, y) => y < pad[1] - 60
      draw(1)
      if (!open()) return "the rocket's card closes though it still flies above the water"
      until(45)
      if (open()) return "the rocket's card stays open with its pad under water and its trail gone"
      above = undefined
      draw(1)
      if (open()) return "the rocket's card came back by itself"
    } finally { delete performance.now }
  })
}
// Takes every event out of the sky. The events file is read again first, so that a slow first read can't put its events back later.
const clearSky = (page) => page.evaluate(async () => {
  await window.SKYEVENTS.load()
  Object.assign(window.SKYEVENTS.state, { events: [], live: [] })
})
// Two picks without a look of their own, both wished right beside a project's star: each settles where its whole tap circle
// is clear of the names, and pointing at its middle opens its own card.
async function plainPicks(page) {
  await clearSky(page)
  const picks = await page.evaluate(async () => {
    const at = (h) => new Date(Date.now() + h * 3600_000).toISOString()
    const pick = (id, kind) => ({ id, kind, title: `Pick ${id}`, start: at(-1), end: at(9), scene: { at: [0.3, 0.2] } })
    await window.SKYEVENTS.load(`data:application/json,${JSON.stringify({ events: [pick("one", "notable"), pick("two", "eclipse")] })}`)
    window.SKYEVENTS.frame({ dt: 0.1, night: 1, storm: 0 })
    const found = { one: [], two: [] }
    for (let y = 0; y < innerHeight; y += 4) for (let x = 0; x < innerWidth; x += 4) {
      const hit = window.SKYEVENTS.at(x, y)
      if (hit) found[hit.ev.id].push([x, y])
    }
    const names = [...document.querySelectorAll(".pstar .hit, .pstar .pname")].map((e) => [e.closest(".pstar").dataset.name, e.getBoundingClientRect()])
    return Object.entries(found).map(([id, points]) => {
      const [x, y] = [0, 1].map((i) => points.reduce((sum, p) => sum + p[i], 0) / points.length)
      const taken = names.find(([, b]) => Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom)) < 32)      // its circle is 34; the middle is measured on a grid
      return { id, x, y, answers: points.length, on: taken && taken[0] }
    })
  })
  for (const { id, x, y, answers, on } of picks) {
    if (!answers) return `pick ${id} answers nowhere`
    if (on) return `pick ${id} sits on ${on} (${Math.round(x)}, ${Math.round(y)})`
    await page.mouse.move(x, y)
    const opened = await page.waitForFunction((t) => document.querySelector(".skyev-card.open h3")?.textContent === t, `Pick ${id}`, { timeout: 20_000 }).catch(() => null)
    if (!opened) return `pointing at pick ${id} does not open its card`
  }
}
const firstLine = (e) => String(e.message || e).split("\n")[0]

// Where the advance answers on the screen now, or null.
const skyAnswers = () => {
  for (let y = 0; y < innerHeight; y += 8) for (let x = 0; x < innerWidth; x += 8) if (window.SKYEVENTS.at(x, y)?.ev.kind === "advance") return { x, y }
  return null
}

// A drag walks around the stones, the wheel zooms towards the pointer (the point under it stays under it),
// a drag up climbs over the island, a drag down goes on through the surface, and 0 goes home. Under water nothing in the sky answers; back above it does.
async function walkAround(page, { width, height }) {
  await page.evaluate(() => window.SKYEVENTS.demo("advance"))
  if (!(await page.waitForFunction(skyAnswers, null, { timeout: 30_000 }).catch(() => null))) return "the advance answers nowhere above water"
  const goal = () => page.evaluate(() => ({ ...window.EXPLORE.goal }))
  const x = width * 0.7, y = height * 0.62
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 120, y, { steps: 3 })
  await page.mouse.up()
  const turned = await goal()
  if (!(turned.turn > 0.1)) return `a drag does not walk around the tree (turned ${turned.turn})`
  // The wheel the other way steps back from the tree and up, with the tree still on screen, and 0 comes back.
  await page.mouse.wheel(0, 3000)
  const out = await page.evaluate(() => {
    const X = window.EXPLORE, base = X.base; for (let i = 0; i < 60; i++) X.step(0.1)
    const from = { off: Math.hypot(X.x + 3.9, X.z - 9.7), h: X.h, tree: base.OX + X.frameAt(-3.9, 9.7)[0] * base.W * base.scale }
    X.home(); for (let i = 0; i < 60; i++) X.step(0.1)
    return { ...from, home: Math.hypot(X.x, X.z) }
  })
  if (!(out.off > 30 && out.h > 3 && Math.abs(out.tree - width / 2) < width * 0.15 && out.home < 0.01)) return `the wheel does not step back from the tree and home again (${JSON.stringify(out)})`
  for (const back of ["a double tap", "the 0 key"]) {
    await page.keyboard.press("-")
    const small = (await goal()).z
    if (back === "the 0 key") await page.keyboard.press("0"); else await page.mouse.dblclick(x, y)
    if (!(small < 1 && (await goal()).z === 1)) return `${back} after one step out does not go back to the start (${small}, then ${(await goal()).z})`
  }
  await page.evaluate((turn) => { window.EXPLORE.goal.turn = turn }, turned.turn)
  // Wherever the pointer is, the zoom goes to the tree and stays on it from every side; dragging down finds the sky overhead.
  await page.mouse.wheel(0, -500)
  if (!((await goal()).z > 1.5)) return `the wheel does not zoom (${JSON.stringify(await goal())})`
  const off = await page.evaluate(() => {
    const X = window.EXPLORE, base = X.base, was = X.goal.turn, tree = { x: -3.9, z: 9.7 }
    const settle = () => { for (let i = 0; i < 60; i++) X.step(0.1) }
    const across = () => { const Z = window.ISLAND_ZOOM; return base.OX * Z.z + Z.x + X.frameAt(tree.x, tree.z)[0] * base.W * base.scale * Z.z }
    const seen = [], wrong = []
    X.goal.z = 3
    for (const turn of [0, 1.2, 2.5, 4]) { X.goal.turn = turn; settle(); seen.push(across()) }
    if (seen.some((x) => Math.abs(x - innerWidth / 2) > innerWidth * 0.12)) wrong.push(`the tree is not in the middle when zoomed in: ${seen.map(Math.round)} of ${innerWidth}`)
    const onScreen = (az, el) => { const Z = window.ISLAND_ZOOM || { z: 1, x: 0, y: 0 }, [u, v] = X.skyDir(az, el) || [-9, -9]; return [base.OX * Z.z + Z.x + u * base.W * base.scale * Z.z, base.OY * Z.z + Z.y + v * base.H * base.scale * Z.z] }
    const outside = ([x, y]) => !(x > 0 && x < innerWidth && y > 0 && y < innerHeight)
    for (const z of [1, 3, 3.5]) {
      X.goal.z = z; X.goal.look = 9; settle()
      const zenith = onScreen(-X.turn, Math.PI / 2)
      if (outside(zenith)) wrong.push(`looking up at zoom ${z}, the sky overhead is at ${zenith.map(Math.round)} on a screen of ${innerWidth} by ${innerHeight}`)
      for (const [az, el] of [[2, 0.1], [-1, 0.8], [0.3, 1.5]]) {
        X.lookAt(az, el); settle()
        const at = onScreen(az, el), Z = window.ISLAND_ZOOM || { z: 1, x: 0 }, trunk = base.OX * Z.z + Z.x + X.frameAt(tree.x, tree.z)[0] * base.W * base.scale * Z.z
        if (outside(at) || (el < 0.9 && Math.abs(at[0] - trunk) < 0.09 * base.W * base.scale)) wrong.push(`lookAt(${az}, ${el}) at zoom ${z} puts it at ${at.map(Math.round)}`)
      }
    }
    X.goal.z = 1.8; X.goal.look = 0; X.goal.turn = was; settle()
    return wrong.join("; ")
  })
  if (off) return off
  // A drag up climbs over the island until we look down on it, still above the water.
  // Sent from inside the page: through the browser every move waits for a frame, and without a graphics card this took half a minute.
  const above = await page.evaluate(([x, from, to]) => {
    const X = window.EXPLORE, send = (type, y) => document.elementFromPoint(x, y).dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 77, pointerType: "touch", clientX: x, clientY: y }))
    for (let i = 0; i < 4; i++) { send("pointerdown", from); send("pointermove", (from + to) / 2); send("pointermove", to); send("pointerup", to) }
    for (let i = 0; i < 60; i++) X.step(0.1)
    return { h: X.h, tilt: X.tilt, under: X.goal.h < 1 }
  }, [x, height * 0.75, height * 0.25])
  if (!(above.h > 10 && above.tilt > 1.4 && !above.under)) return `dragging up does not climb over the island (${JSON.stringify(above)})`
  // The same drag the other way comes down again and on through the surface: the water has to be drawn from below (a graphics card
  // that can't stops the visitor above it), and the eye stays between the floor and the surface.
  await page.waitForFunction(() => window.SEACODE.deep(), null, { timeout: 30_000 })
  await page.evaluate(([x, from, to]) => {
    const send = (type, y) => document.elementFromPoint(x, y).dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 77, pointerType: "touch", clientX: x, clientY: y }))
    for (let i = 0; i < 12 && window.EXPLORE.goal.h > -0.6; i++) { send("pointerdown", from); send("pointermove", (from + to) / 2); send("pointermove", to); send("pointerup", to) }
  }, [x, height * 0.25, height * 0.75])
  const under = await page.waitForFunction(() => window.EXPLORE.under, null, { timeout: 30_000 }).catch(() => null)
  if (!under) return `dragging down does not go under water (${JSON.stringify(await goal())})`
  const depth = await page.evaluate(() => ({ h: window.EXPLORE.h, floor: window.SEACODE.floor(window.EXPLORE.x, window.EXPLORE.z) }))
  if (!(depth.h > depth.floor + 0.1)) return `the view sinks into the sea floor (${JSON.stringify(depth)})`
  // Swimming closer goes smoothly from where we are, on the side where the tall stone keeps us further back too.
  const swim = await page.evaluate(() => {
    const X = window.EXPLORE, was = { ...X.goal }, off = () => Math.hypot(X.x + 3.9, X.z - 9.7)
    const at = (z) => { X.goal.z = z; for (let i = 0; i < 40; i++) X.step(0.1); return off() }
    const wrong = []
    for (const turn of [0, 1.22, 3]) {
      X.goal.turn = turn
      const start = at(1), way = []
      for (let z = 1; z <= 3.5; z *= 1.02) way.push(at(z))
      const jump = Math.max(...way.map((d, i) => Math.abs(d - (i ? way[i - 1] : start))))
      if (jump > 0.5 || !(way[way.length - 1] < start - 1) || Math.abs(at(1) - start) > 0.05) wrong.push(`swimming closer at ${turn} goes from ${start} to ${way[way.length - 1]} in steps of up to ${jump}`)
    }
    Object.assign(X.goal, was)
    return wrong.join("; ")
  })
  if (swim) return swim
  if (await page.evaluate(() => {
    const middle = [innerWidth / 2, innerHeight / 2], fake = window.TREE.at
    window.TREE.at = () => 1      // wherever the tree is from down here, a tap must not ask for it
    const e = (type) => new PointerEvent(type, { bubbles: true, isPrimary: true, pointerId: 83, pointerType: "touch", clientX: middle[0], clientY: middle[1] })
    document.getElementById("scene").dispatchEvent(e("pointerdown")); document.getElementById("scene").dispatchEvent(e("pointerup"))
    window.TREE.at = fake
    return document.querySelector(".pstar.on") !== null
  })) return "the tree answers a tap under water"
  const answers = await page.evaluate(skyAnswers)
  if (answers) return `the advance answers under water (${JSON.stringify(answers)})`
  await page.keyboard.press("0")
  const home = await goal()
  if (home.z !== 1 || home.h !== 1 || home.look !== 0 || home.over !== 0 || Math.abs(home.turn % (2 * Math.PI)) > 1e-9) return `0 does not go back to the start (${JSON.stringify(home)})`
  // Down once more with its card open. Found and tapped in one go, as the view is still moving and a wave can hide it again between
  // two calls; by keyboard, as a drag would close the card.
  const back = await page.waitForFunction(`(() => {
    const spot = (${skyAnswers})()
    if (!spot) return null
    for (const type of ["pointerdown", "pointerup"]) document.elementFromPoint(spot.x, spot.y).dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 78, pointerType: "touch", clientX: spot.x, clientY: spot.y }))
    return { tapped: window.SKYEVENTS.state.pinned?.ev.kind === "advance", spot, on: document.elementFromPoint(spot.x, spot.y).className }
  })()`, null, { timeout: 30_000 }).then((h) => h.jsonValue(), () => null)
  if (!back) return "the advance does not answer again back above water"
  if (!back.tapped) return `a tap on the advance does not open its card (${JSON.stringify(back)})`
  await page.keyboard.press("ArrowDown")
  const pressed = await page.evaluate(() => {
    const goal = window.EXPLORE.goal, first = { ...goal }
    for (let i = 1; i < 40 && goal.h > -0.6; i++) document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }))
    return first
  })
  if (!(pressed.h < 1)) return `the down arrow does not go down (${JSON.stringify(pressed)})`
  await page.waitForFunction(() => window.EXPLORE.under, null, { timeout: 30_000 })
  const closed = await page.waitForFunction(() => !window.SKYEVENTS.state.pinned && !document.querySelector(".skyev-card").classList.contains("open"), null, { timeout: 10_000 }).catch(() => null)
  if (!closed) return "the advance's card stays open under water"
}

// A project without a commit for two weeks: its own limb sheds, not just any.
async function dries(page) {
  await page.evaluate(() => window.TREE.metrics({ rig2rescue: { leaves: 0.4, quietDays: 14 } }))
  const own = () => window.TREE.fallen.filter((f) => f.of === 2 && f.kind === "leaves").length >= 3
  if (!(await page.waitForFunction(own, null, { timeout: 60_000 }).catch(() => null))) return `a quiet project's limb keeps its leaves (${JSON.stringify(await page.evaluate(() => window.TREE.fallen))})`
}

// The tree grows, it does not fade in: from its foot again, the wood first and the leaves behind it, and nothing answers for a limb that
// is not there yet. Grown, it sheds a leaf when it is time for one.
async function growsAgain(page) {
  const seen = await page.evaluate(() => new Promise((ok) => {
    const all = []; window.TREE.replay()
    const look = () => {
      const { wood, leaves } = window.TREE.growth, b = window.TREE.box()
      all.push({ wood, leaves, answers: wood < 1 && window.TREE.at((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, 40) })
      if (window.TREE.here || all.length > 5000) ok(all); else requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  }))
  if (!(seen[0].wood < 0.3)) return `the tree does not start small (${JSON.stringify(seen[0])})`
  if (!(seen.at(-1).wood >= 1)) return `the tree never finishes growing (${JSON.stringify(seen.at(-1))})`
  if (seen.some((s, i) => i && s.wood < seen[i - 1].wood)) return "the tree shrinks while it grows"
  if (seen.some((s) => s.answers)) return "a limb answers before it has grown"
  await page.evaluate(() => window.TREE.shed())
  if (!(await page.waitForFunction(() => window.TREE.fallen.length > 0, null, { timeout: 30_000 }).catch(() => null))) return "no leaf ever comes off the tree"
}

// Each project's part of the tree opens it: pointed at, its star lights; tapped, its card opens. The same touch as a drag or a double
// tap moves the view and opens nothing, the trunk, the stones and the sky beside the tree are nobody's, close up the star comes to its limb, and under water nothing answers.
async function touchTree(page) {
  await page.waitForFunction(() => window.TREE.here, null, { timeout: 60_000 })
  // Nothing here looks at a picture, only at places, names and cards: the drawing itself, slow without a graphics card, is left out meanwhile.
  await page.evaluate(() => {
    const was = []
    for (const gl of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) for (const draw of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"])
      if (Object.hasOwn(gl, draw)) { was.push([gl, draw, gl[draw]]); gl[draw] = () => {} }
    window.__drawAgain = () => { for (const [gl, draw, f] of was) gl[draw] = f }
  })
  try { return (await touches(page)) || (await dries(page)) } finally { await page.evaluate(() => window.__drawAgain()) }
}
async function touches(page) {
  const { wrong, at } = await page.evaluate(async () => {
    const X = window.EXPLORE, scene = document.getElementById("scene"), sheet = document.getElementById("sheet"), names = ["", "Looksy", "Rig2Rescue", "Next project"], wrong = []
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms))
    const frames = async (n) => { for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame) }
    const send = (type, [x, y], more) => scene.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, pointerId: 81, pointerType: "touch", clientX: x, clientY: y, ...more }))
    const tap = (at) => { send("pointerdown", at); send("pointerup", at) }
    const settle = async (goal) => { Object.assign(X.goal, goal); for (let i = 0; i < 60; i++) X.step(0.1); await frames(2) }
    const parts = () => {      // the middle of each project's part, as far from the others' as it gets on a grid
      const found = [[], [], [], []], b = window.TREE.box(), step = (b[2] - b[0]) / 24
      for (let y = Math.max(0, b[1]); y < Math.min(innerHeight, b[3]); y += step) for (let x = Math.max(0, b[0]); x < Math.min(innerWidth, b[2]); x += step) found[window.TREE.at(x, y, 10)].push([x, y])
      return found.map((spots, i) => i && spots.length ? spots.map((p) => [Math.hypot(...[0, 1].map((k) => p[k] - spots.reduce((s, q) => s + q[k], 0) / spots.length)), p]).sort((a, b) => a[0] - b[0])[0][1] : null)
    }
    window.SKYEVENTS.state.events = []; window.SKYEVENTS.state.live = []
    for (const [turn, z] of [[0, 1], [2.6, 3]]) {
      await settle({ turn, z, h: 1, look: 0 })
      const at = parts(), from = `at turn ${turn}, zoom ${z}`
      for (const i of [1, 2, 3]) {
        if (!at[i]) { wrong.push(`${names[i]} has no part of the tree ${from}`); continue }
        const star = document.querySelector(`.pstar[data-name="${names[i]}"]`)
        send("pointermove", at[i], { pointerType: "mouse" }); await frames(1)
        if (!star.classList.contains("on")) wrong.push(`pointing at ${names[i]}'s part of the tree does not light its star ${from}`)
        const b = star.getBoundingClientRect(); if (b.x < 0 || b.x > innerWidth || b.y < 0 || b.y > innerHeight) wrong.push(`${names[i]}'s star is off the screen while its limb is pointed at ${from}`)
        if (turn || z > 1) continue      // what a tap opens is looked at once: every frame is slow without a graphics card
        send("pointermove", [2, innerHeight / 2], { pointerType: "mouse" })
        tap([5, innerHeight / 2]); tap(at[i]); await wait(450)      // straight after a tap elsewhere, as when that one closed a card: no double tap
        if (sheet.dataset.open !== names[i]) wrong.push(`a tap on ${names[i]}'s part of the tree opens ${sheet.dataset.open || "nothing"} ${from}`)
        document.getElementById("sheetX").click(); await wait(310)
      }
    }
    // The trunk and the stones, the tall one in front of the tree and the one it stands on, open nothing even where a limb is within a finger's reach (22 px) of them.
    const nobodys = async (what, from) => {
      const b = window.TREE.box(), found = [], answers = []
      for (let y = Math.max(0, b[1] - 20); y < Math.min(innerHeight, b[3] + 20); y += 4) for (let x = Math.max(0, b[0] - 20); x < Math.min(innerWidth, b[2] + 20); x += 4) {
        if (window.TREE.first(x, y) !== what) continue
        if (window.TREE.at(x, y, 22)) answers.push([x, y])
        if ([[-8, 0], [8, 0], [0, -8], [0, 8]].some(([i, j]) => window.TREE.at(x + i, y + j, 10))) found.push([x, y])
      }
      if (answers.length) wrong.push(`the ${what} answers for a project at ${answers.length} spots, as at ${answers[0].map(Math.round)}, ${from}`)
      if (!found.length) { wrong.push(`no ${what} is seen beside a limb ${from}`); return }
      const at = found[found.length >> 1]
      for (const pointerType of ["mouse", "touch"]) {
        send("pointermove", at, { pointerType }); if (pointerType === "mouse") await frames(1)
        const lit = document.querySelector(".pstar.on") && scene.classList.contains("on-limb")
        send("pointerdown", at, { pointerType }); send("pointerup", at, { pointerType }); await wait(320)
        if (lit || document.querySelector(".pstar.on") || sheet.dataset.open) wrong.push(`the ${what} at ${at.map(Math.round)} answers a ${pointerType} for ${sheet.dataset.open || "a project"} ${from}`)
        if (sheet.dataset.open) document.getElementById("sheetX").click()
      }
      send("pointermove", [2, innerHeight / 2], { pointerType: "mouse" })
    }
    await settle({ turn: 0.96, z: 1 }); await wait(500)
    await nobodys("stone", "at turn 0.96")
    await settle({ turn: 0, z: 1 })
    await nobodys("trunk", "at the start")
    const [x, y] = parts()[2]
    tap([x, y]); tap([x, y]); await wait(320)
    if (sheet.dataset.open) wrong.push("two quick taps on the tree open a card")
    const turn = X.goal.turn, z = X.goal.z
    send("pointerdown", [x, y]); send("pointermove", [x + 40, y]); send("pointermove", [x, y]); send("pointermove", [x + 40, y]); send("pointerup", [x + 40, y]); await wait(320)
    if (sheet.dataset.open || X.goal.turn === turn) wrong.push(`a drag that starts on the tree ${sheet.dataset.open ? "opens a card" : "does not turn the view"}`)
    const second = { pointerId: 82, isPrimary: false }
    send("pointerdown", [x, y]); send("pointerdown", [x + 60, y], second); send("pointermove", [x + 120, y], second); send("pointerup", [x + 120, y], second); send("pointerup", [x, y]); await wait(320)
    if (sheet.dataset.open || !(X.goal.z > z * 1.5)) wrong.push(`a pinch that starts on the tree ${sheet.dataset.open ? "opens a card" : "does not zoom"}`)
    await settle({ turn: 0, z: 1 })
    const box = window.TREE.box()
    if (window.TREE.at(box[0] - 40, (box[1] + box[3]) / 2, 10)) wrong.push("the sky beside the tree answers for a project")
    return { wrong, at: [x, y] }
  })
  await page.mouse.dblclick(...at)
  await page.waitForTimeout(450)
  const after = await page.evaluate(() => ({ open: document.getElementById("sheet").dataset.open, z: window.EXPLORE.goal.z }))
  if (after.open || !(after.z > 1.5)) wrong.push(`a double click on the tree ${after.open ? "opens a card" : "does not zoom"}`)
  await page.mouse.move(2, 300)
  await page.evaluate(() => { window.EXPLORE.home(); for (let i = 0; i < 60; i++) window.EXPLORE.step(0.1) })
  return wrong.join("; ")
}

// The swell, the tide and the wind are on the moon's card, and the real moon is down for half of the day: the clock opens the card
// whatever the hour, wearing tonight's moon, and says when the moon next rises or sets.
async function clockCard(page) {
  const card = () => page.evaluate(() => { const c = document.getElementById("moonCard"), b = c.getBoundingClientRect(); return { open: c.classList.contains("open"), words: c.innerText, seen: b.top >= 0 && b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight } })
  // by keyboard: Enter opens it, Tab reaches its button while it shows, Escape closes it and goes back; closed, nothing in it can be reached
  await page.focus("#localTime")
  await page.keyboard.press("Enter")
  await page.keyboard.press("Tab")
  await page.waitForTimeout(500)
  const inside = await page.evaluate(() => ({ button: document.activeElement.id, open: document.querySelector("#moonCard.open") !== null }))
  if (!inside.open || !["surfOpen", "exactLoc", "seeMoon", "seeSun"].includes(inside.button)) return `Tab does not reach the moon card's button while it is open (${JSON.stringify(inside)})`
  await page.keyboard.press("Escape")
  const left = await page.waitForFunction(() => document.activeElement.id === "localTime" && document.getElementById("moonCard").inert && !document.querySelector("#moonCard.open"), null, { timeout: 10_000 }).catch(() => null)
  if (!left) return "Escape does not close the moon's card and go back to the clock"
  await page.evaluate(() => document.getElementById("localTime").click())
  const { open, words, seen } = await card()
  if (!open || !seen) return `the clock does not open the moon's card on screen (${JSON.stringify({ open, seen })})`
  const known = await page.evaluate(() => window.SKYBODIES.placeOf(Intl.DateTimeFormat().resolvedOptions().timeZone).sky !== null)
  if (/Moon(rise|set)/.test(words) !== known) return `the moon's card ${known ? "does not say when it rises or sets" : "gives a time for a place we only guess at"}: ${words}`
  const drawn = await page.evaluate(() => { const c = document.getElementById("moonBadge"); return c.getContext("2d").getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 200) })
  if (!drawn) return "the clock wears no moon"
  await page.evaluate(() => document.getElementById("scene").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 76, pointerType: "touch", clientX: 5, clientY: innerHeight / 2 })))
  await page.evaluate(() => document.getElementById("scene").dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 76, pointerType: "touch", clientX: 5, clientY: innerHeight / 2 })))
  if (!(await page.waitForFunction(() => !document.getElementById("moonCard").classList.contains("open"), null, { timeout: 10_000 }).catch(() => null))) return "the moon's card stays open after a tap elsewhere"
}

// The week's surf, on a sea put there by the test: three charts on the screen, an hour chosen by keyboard, Escape back to the clock.
async function surfWeek(page) {
  await page.evaluate(() => {
    window.__renew = window.SURF.renew; window.SURF.renew = () => {}      // the page's own forecast may come in meanwhile, and would replace this one
    const time = Array.from({ length: 216 }, (_, i) => Math.floor(Date.now() / 3600000) * 3600 + (i - 47) * 3600), of = (f) => time.map((_, i) => f(i))
    const waves = { time, swell_wave_height: of((i) => 2 + Math.sin(i / 20)), swell_wave_period: of(() => 13), swell_wave_direction: of(() => 230), sea_level_height_msl: of((i) => Math.sin(i / 4)) }
    const wind = { time, wind_speed_10m: of((i) => 20 + 9 * Math.sin(i / 9)), wind_direction_10m: of(() => 95), wind_gusts_10m: of(() => 40) }
    window.SURF.open(window.__surf = window.SURF.read({ utc_offset_seconds: 28800, hourly: waves }, { hourly: wind }, Date.now()), window.SURF.spotFor({ name: "Perth", lat: 0, lon: 0 }), document.getElementById("localTime"))
  })
  await page.waitForTimeout(700)
  const look = () => page.evaluate(() => {
    const box = document.querySelector("#surf.open .surf-box")?.getBoundingClientRect(), plot = document.getElementById("surfPlot")
    return { seen: !!box && box.top >= 0 && box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight, charts: [...plot.querySelectorAll(".t")].map((t) => t.textContent).join(), days: document.querySelectorAll(".surf-days b").length, broken: /NaN|undefined/.test(document.getElementById("surf").innerHTML), says: plot.getAttribute("aria-valuetext") }
  })
  const first = await look()
  if (!first.seen || first.broken || first.days !== 7 || !/^Swell.*Wind.*Tide/.test(first.charts) || !/offshore/.test(first.says)) return `the surf forecast is not whole on screen (${JSON.stringify(first)})`
  await page.focus("#surfPlot")
  await page.keyboard.press("PageDown")
  if ((await look()).says === first.says) return "the surf forecast's hour does not follow the keyboard"
  // a finger on the charts reads its hour, and letting go is now again
  const read = () => page.evaluate(() => document.querySelector(".surf-now").innerText)
  await page.evaluate(() => document.getElementById("surfPlot").blur())
  const rest = await read()
  const touch = (type, part) => page.evaluate(([type, part]) => {
    const plot = document.getElementById("surfPlot"), b = plot.getBoundingClientRect(); plot.setPointerCapture = () => {}      // an event made here has no pointer to hold
    plot.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 81, pointerType: "touch", clientX: b.left + b.width * part, clientY: b.top + 60 }))
    delete plot.setPointerCapture
  }, [type, part])
  await touch("pointerdown", 0.5); await touch("pointermove", 0.8)
  const held = await read()
  await touch("pointerup", 0.8)
  if (!/^Now/.test(rest) || /^Now/.test(held) || (await read()) !== rest) return `the surf readings do not go back to now when the finger lets go (${JSON.stringify([rest, held, await read()])})`
  // the same by mouse, let go inside the charts; and the colours have their names beside them
  const plot = await page.locator("#surfPlot").boundingBox()
  await page.mouse.move(plot.x + plot.width * 0.3, plot.y + 60); await page.mouse.down(); await page.mouse.move(plot.x + plot.width * 0.7, plot.y + 60)
  const pressed = await read()
  await page.mouse.up(); await page.mouse.move(plot.x + plot.width * 0.7 + 2, plot.y + 60)
  if (/^Now/.test(pressed) || (await read()) !== rest) return `the surf readings do not go back to now when the mouse lets go (${JSON.stringify([rest, pressed, await read()])})`
  // and dragged off them with the button still down
  await page.mouse.down(); await page.mouse.move(plot.x + plot.width * 0.6, plot.y + 60)
  const dragged = await read()
  await page.mouse.move(plot.x + plot.width * 0.6, plot.y - 15)
  const outside = await read()
  await page.mouse.up(); await page.mouse.move(1, 1)
  if (/^Now/.test(dragged) || outside !== rest) return `the surf readings do not go back to now when the mouse leaves the charts (${JSON.stringify([rest, dragged, outside])})`
  // clean at 11 and noon tomorrow: it ends at 1 PM when that hour is choppy, and nobody knows when that hour is missing
  const lines = await page.evaluate(() => [40, null].map((one) => {
    const day = Math.floor((Date.now() / 1000 + 28800) / 86400) * 86400 - 28800, time = Array.from({ length: 192 }, (_, i) => day + i * 3600), clean = (i) => i === 35 || i === 36
    const wind = { time, wind_speed_10m: time.map((_, i) => (i === 37 ? one : clean(i) ? 15 : 40)), wind_direction_10m: time.map((_, i) => (clean(i) ? 90 : 225)) }
    const waves = { time, swell_wave_height: time.map(() => 2), swell_wave_period: time.map(() => 13), swell_wave_direction: time.map(() => 230), sea_level_height_msl: time.map((_, i) => Math.sin(i / 4)) }
    window.__renew(window.SURF.read({ utc_offset_seconds: 28800, hourly: waves }, { hourly: wind }, Date.now()))
    return document.querySelector(".surf-say").textContent
  }))
  // the measured height has its ring where it belongs: at ten past midnight on the evening before, and also without any forecast
  const rings = await page.evaluate(() => {
    const real = Date.now, midnight = Math.floor((real() + 28800000) / 86400000) * 86400000 - 28800000, time = Array.from({ length: 216 }, (_, i) => midnight / 1000 + (i - 24) * 3600)
    const waves = (h) => ({ utc_offset_seconds: 28800, hourly: { time, swell_wave_height: time.map(() => h) } })
    try {
      return [[10, -5, waves(2)], [720, 700, waves(2)], [720, 700, waves(null)], [720, 700, null], [10, -5, null]].map(([now, seen, m]) => {
        Date.now = () => midnight + now * 60000
        window.__renew(window.SURF.read(m, null, Date.now(), { buoy: { swell: 2.94, sea: 1, at: new Date(midnight + seen * 60000).toISOString() } }, 28800000))
        const all = [...document.querySelectorAll("#surfPlot .m")], wide = document.getElementById("surfPlot").clientWidth, from = Math.min(0, Math.floor(seen / 60) * 60)
        return { count: all.length, off: all.length && Math.abs(all[0].getAttribute("cx") - (seen - from) / (7 * 1440 - from) * wide), says: document.querySelector(".surf-now p").innerText }
      })
    } finally { Date.now = real }
  })
  await page.evaluate(() => window.__renew(window.__surf))
  if (rings.some((r, i) => r.count !== 1 || r.off > 0.2 || !(i % 4 ? /measured 11.40.AM/ : /measured \w{3},? 11.55.PM/).test(r.says))) return `the measured swell is not marked at its own time (${JSON.stringify(rings)})`
  if (!/^Next clean: tomorrow, 11.AM to 1.PM, 2\.0 m\.$/.test(lines[0]) || !/^Next clean: tomorrow, from 11.AM, 2\.0 m\.$/.test(lines[1])) return `the next clean spell is not told as the forecast has it (${JSON.stringify(lines)})`
  if (!(await page.evaluate(() => [...document.querySelectorAll("#surfPlot .k")].some((t) => t.textContent === "Clean")))) return "the colours of the surf forecast have no names beside them"
  // a press on a day opens it, hours marked, and "Whole week" closes it again
  await page.evaluate(() => document.querySelectorAll(".surf-days button")[2].click())
  const opened = await page.evaluate(() => ({ marks: /noon/.test(document.getElementById("surfPlot").textContent), day: document.querySelector('.surf-days [aria-pressed="true"]')?.dataset.day, says: document.querySelector(".surf-say").textContent }))
  if (!opened.marks || !opened.day || !(await look()).seen || !/^\w+day: .* m/.test(opened.says)) return `a day of the surf forecast does not open (${JSON.stringify(opened)})`
  await touch("pointerdown", 0.5)
  if (!/^\w+ 12.PM/.test(await read())) return `the middle of an open day is not its noon: ${await read()}`
  await touch("pointerup", 0.5)
  await page.evaluate(() => document.querySelector(".surf-all").click())
  if (await page.evaluate(() => document.querySelector('.surf-days [aria-pressed="true"]') !== null || /noon/.test(document.getElementById("surfPlot").textContent))) return "the whole week does not come back"
  const unit = () => page.evaluate(() => { const b = document.querySelector(".surf-unit"), was = document.querySelector(".surf-now").innerText + document.getElementById("surfPlot").textContent; b.click(); return [/knots/.test(was), /km\/h/.test(was), document.activeElement.className] })
  const units = [await unit(), await unit()].flat().join()
  // and by keyboard, where the page's minute leaves the unit in use
  await page.keyboard.press("Enter")
  const kmh = await page.evaluate(() => { window.__renew(window.__surf); const b = document.querySelector(".surf-unit"); return b.textContent === "km/h" && document.activeElement === b && localStorage.getItem("island-wind") === "km/h" })
  await page.keyboard.press("Enter")
  if (!kmh || (await page.evaluate(() => document.querySelector(".surf-unit").textContent)) !== "knots") return "the wind's unit can't be changed with the keyboard, or is not remembered"
  if (units !== "true,false,surf-unit,false,true,surf-unit") return `a press on the wind's unit does not change it, everywhere and back (${units})`
  // the page's minute draws it all anew under a visitor on the keyboard, who stays where they were
  const kept = await page.evaluate(() => { const on = document.querySelectorAll(".surf-days button")[3]; on.focus(); window.__renew(window.__surf); return !on.isConnected && document.activeElement.dataset.day === on.dataset.day })
  if (!kept) return "the surf forecast loses the keyboard when it is drawn anew"
  await page.keyboard.press("Escape")
  if (await page.evaluate(() => document.querySelector("#surf.open") !== null || document.activeElement.id !== "localTime")) return "Escape does not close the surf forecast and go back to the clock"
  await page.evaluate(() => { window.SURF.renew = window.__renew })
}

// The tab stays open: the card and the charts tell the same hour of one answer, hours later too, with the service gone by then.
// Holes in the answer stay holes: every hour can be chosen, a missing direction is not north, and no line runs over what is missing.
async function surfLater(page) {
  const start = Math.floor(Date.now() / 86400000) * 86400 - 28800 - 86400, time = Array.from({ length: 216 }, (_, i) => start + i * 3600), hole = [60, 66]
  const of = (f) => time.map((_, i) => f(i)), at = Math.floor(Date.now() / 3600000) * 3600 - start, gone = (i) => i >= hole[0] && i <= hole[1]
  const waves = { time, swell_wave_height: of((i) => (gone(i) ? null : i / 20)), swell_wave_period: of(() => 13), swell_wave_direction: of(() => 230), sea_level_height_msl: of((i) => Math.sin(i / 4)) }
  const wind = { time, wind_speed_10m: of(() => 16), wind_direction_10m: of((i) => (gone(i) ? null : 0)), wind_gusts_10m: of(() => 40) }
  await page.addInitScript((t) => { const real = Date.now.bind(Date), base = real(); window.__later = 0; Date.now = () => t * 1000 + 600000 + window.__later * 3600000 + real() - base }, start + at)
  const cors = { "access-control-allow-origin": "*" }, one = "https://marine-api.open-meteo.com/**", two = "https://api.open-meteo.com/**"
  await page.route(one, (r) => r.fulfill({ headers: cors, json: { utc_offset_seconds: 28800, hourly: waves } }))
  await page.route(two, (r) => r.fulfill({ headers: cors, json: { hourly: wind } }))
  await page.route("**/api/buoy", (r) => r.fulfill({ json: { buoy: { swell: 9.94, sea: 1, at: new Date((start + at) * 1000 - 600000).toISOString() } } }))      // twenty minutes old
  await page.goto(`${base}/?time=day`, { waitUntil: "commit", timeout: 45_000 })
  await page.waitForFunction(() => document.body && document.getElementById("localTime")?.textContent && !document.body.classList.contains("veiled"), null, { timeout: 60_000 })
  const open = (hours) => page.evaluate(async (hours) => {
    window.__later = hours
    const clock = document.getElementById("localTime")
    clock.click()
    for (let i = 0; i < 60 && !/Swell|answering/.test(document.getElementById("moonCard").innerText); i++) await new Promise((r) => setTimeout(r, 100))
    await new Promise((r) => setTimeout(r, 400))
    const card = document.getElementById("moonCard").innerText, button = document.getElementById("surfOpen")
    if (button) button.click()
    const panel = button && document.querySelector("#surf.open .surf-now").textContent, says = []
    if (button && !hours) { const plot = document.getElementById("surfPlot"); for (let i = 0; i < 100; i++) { says.push(plot.getAttribute("aria-valuetext")); plot.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })) } }
    const strokes = button && [...document.querySelectorAll("#surfPlot path[stroke-width='2']")].map((p) => p.getAttribute("d").split("M").length - 1)
    if (button) window.SURF.close(); else document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
    const dot = !!button && !!document.querySelector("#surfPlot .m"), source = button && /Measured/.test(document.querySelector(".surf-from").textContent)
    return { dot, source, card: (card.match(/([\d.]+) m/) || [])[1], panel: panel && (panel.match(/([\d.]+) m/) || [])[1], words: card, says, strokes }
  }, hours)
  const swell = (h) => ((at / 3600 + h) / 20).toFixed(1)
  const first = await open(0)
  if (first.card !== "9.9" || first.panel !== "9.9" || !/swell measured \d/.test(first.words) || !first.dot || !first.source) return `the card and the charts do not show the swell the buoy measured, 9.9 (${JSON.stringify([first.card, first.panel, first.dot, first.words])})`
  if (!/measured/.test(first.says[0]) || /measured/.test(first.says.slice(1).join())) return `a forecast hour is given as measured, or the measured one is not: ${first.says.slice(0, 2)}`
  if (!/from the N\b/.test(first.words)) return `a wind from 0 degrees is not from the north: ${first.words}`
  if (new Set(first.says).size !== 100) return "an hour of the forecast can't be chosen"
  const empty = first.says.filter((t) => !/ m,/.test(t))
  if (empty.length !== 7 || empty.some((t) => !/wind 9 knots(,|$)/.test(t))) return `the hours without swell or wind direction read wrong: ${JSON.stringify(empty)}`
  if (first.strokes.join() !== "2,1,1") return `a line runs across missing hours (${first.strokes})`
  await page.unroute(one); await page.route(one, (r) => r.abort())
  const later = await open(4)
  if (later.card !== swell(4) || later.panel !== swell(4) || later.dot || later.source) return `four hours later the card and the charts do not show that hour's swell, ${swell(4)} (${JSON.stringify([later.card, later.panel])})`
  if (!/forecast for Yallingup, from/.test(later.words)) return `an old forecast does not say when it is from: ${later.words}`
  const over = await open(24 * 20)
  if (over.card || over.panel || !/isn't answering/.test(over.words)) return `a forecast that ended is still shown: ${over.words}`
}

// The painting is a picture from the front, so a flick of any speed, any way, may only lean it: what is asked for and what
// is shown both stay within its limits, during the drag and while it glides on.
async function flickPainting(page, { width, height }) {
  await page.waitForFunction(() => window.EXPLORE.sea === "paint", null, { timeout: 45_000 })
  const most = await page.evaluate(([w, h]) => {
    const X = window.EXPLORE, scene = document.getElementById("scene"), full = 2 * Math.PI
    const most = { turn: 0, low: 1, high: 1, look: 0 }
    const look = () => { for (const v of [X, X.goal]) { most.turn = Math.max(most.turn, Math.abs(v.turn)); most.low = Math.min(most.low, v.h); most.high = Math.max(most.high, v.h); most.look = Math.max(most.look, Math.abs(v.look)) } }
    const send = (type, x, y) => { scene.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 77, pointerType: "touch", clientX: x, clientY: y })); look() }
    const step = () => { X.step(1 / 60); look() }
    const wait = (ms) => { for (const t = performance.now(); performance.now() - t < ms; ); }
    X.goal.turn = Math.round(X.goal.turn / full) * full
    for (const [dx, dy] of [[-1, 0], [1, 0], [1, 0], [0, 1], [0, 1], [0, -1], [0, -1], [-1, 1]]) {
      const x = w / 2 - dx * w * 0.4, y = h * 0.6 - dy * h * 0.18
      send("pointerdown", x, y)
      for (let i = 1; i <= 6; i++) { wait(8); send("pointermove", x + dx * w * 0.8 * i / 6, y + dy * h * 0.36 * i / 6); step() }
      send("pointerup", x + dx * w * 0.8, y + dy * h * 0.36)
      for (let i = 0; i < 60; i++) step()
    }
    return most
  }, [width, height])
  if (!(most.turn > 0.01 && most.high > 1.01 && most.low < 0.99)) return `a flick does not lean the painting (${JSON.stringify(most)})`
  if (most.turn > 0.0651 || most.high > 1.2001 || most.low < 0.8999 || most.look > 0.0601) return `a flick carries the painting past its limits (${JSON.stringify(most)})`
}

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
  const isScene = (path) => path.startsWith("/?") || path === "/" || path.startsWith("/island")
  const newScene = (viewport) => browser.newPage({ viewport, deviceScaleFactor: SHARPNESS, timezoneId: "Australia/Perth" })   // a zone the island has a city for
  // Opens a page and reports what goes wrong on it under `at.where`, which the caller may change.
  const open = async ({ size, viewport, path }) => {
    const at = { where: `${path} (${size})`, paintings: 0 }
    const page = await (isScene(path) ? newScene(viewport) : browser.newPage({ viewport }))
    page.on("pageerror", (e) => problem(`${at.where}: script error: ${e.message}`))
    page.on("response", (r) => {
      const url = new URL(r.url())
      // The API needs keys that a test run must not hold; pages have to stand without it.
      // Vercel serves /_vercel/ itself.
      const ours = url.origin === base && !/^\/(api|_vercel)\//.test(url.pathname)
      if (ours && r.status() >= 400) problem(`${at.where}: ${r.status()} for ${url.pathname}`)
    })
    page.on("request", (r) => { if (/\/plate5/.test(r.url())) at.paintings++ })
    // drawing the tree without a graphics card is slow, and "/" already checks it: the other scenes open without it
    if (isScene(path) && path !== "/") await page.route("**/island/sakura/**", (r) => r.abort())
    if (isScene(path)) await page.addInitScript(`window.paintedOn = ${paintedOn}`)
    // a page that can't be opened must not go on drawing beside the next one
    await page.goto(base + path, { waitUntil: "load", timeout: 45_000 }).catch(async (e) => { await page.close(); throw e })
    await page.waitForTimeout(2500)
    return { page, at }
  }
  const sceneOpen = (page, where) => page.waitForFunction(() => { const v = document.querySelector(".veil"); return !v || getComputedStyle(v).opacity === "0" }, null, { timeout: 60_000 }).catch(() => problem(`${where}: the opening never gave way to the scene`))
  const notBlank = async (shot, where, when) => {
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
    if (colours < 8) problem(`${where}: the screen is blank ${when} (${colours} colours)`)
    console.log(`${where}: ${colours} colours ${when}`)
  }
  // Chromium now and then refuses a picture on a page that is fine, why is not known: it is asked once more.
  const picture = async (page) => {
    const take = () => page.screenshot({ timeout: 45_000 })
    const shot = await take().catch((e) => { if (!/Unable to capture screenshot/.test(e.message)) throw e; return take() })
    return shot.toString("base64")
  }
  const skyLayer = async (page, where) => {
    if (!(await page.evaluate(() => Boolean(window.SKYEVENTS)))) problem(`${where}: the sky events layer is not loaded`)
    else await page.waitForSelector(".skyev-canvas", { state: "attached", timeout: 15_000 }).catch(() => problem(`${where}: the sky events layer never drew`))
  }
  // Shows the night looks one after another on the night page `visit` has open, and closes it. An error cuts every
  // frame it is in short, so after a look that failed the next one gets a fresh page, and is judged on its own.
  const takeTurns = async (visit, { page, at }) => {
    const night = at.where
    for (const [kind, { lit, dark, drawn }] of Object.entries(nightLooks)) {
      const where = `${night}, the ${kind} look`
      try {
        const cleared = await clearSky(page).then(() => true, () => false)
        if (!cleared || problems.some((p) => p.startsWith(`${at.where}: `))) {
          await page.close()
          const fresh = await open(visit)
          page = fresh.page
          at = fresh.at
          await sceneOpen(page, at.where)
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
        const wrong = drawn && (await drawn(page))
        if (wrong) problem(`${where}: ${wrong}`)
        await notBlank(shot, where, "with the look drawn")
      } catch (e) {
        problem(`${where}: ${firstLine(e)}`)
      }
    }
    at.where = `${night}, picks without a look`
    await plainPicks(page).catch(firstLine).then((wrong) => wrong && problem(`${at.where}: ${wrong}`))
    await page.close()
  }
  const visitor = async (visits) => {
    for (let next; (next = visits.shift()); ) {
      const { path, viewport } = next
      const { page, at } = await open(next)
      const { where } = at
      // something to see this early on every page; the island's scene, once its opening has given way, is judged as well
      const shots = { "after 2.5 s": await picture(page) }
      if (isScene(path)) await sceneOpen(page, where)
      const kind = new URL(path, base).searchParams.get("skyevent")
      if (kind) await drawThrough(page, kind).catch((e) => problem(`${where}: the ${kind} look failed: ${firstLine(e)}`))
      if (isScene(path)) {
        shots["with its scene open"] = await picture(page)
        await skyLayer(page, where)
      }
      // The tree comes in its own files; a broken one leaves bare stone without an error. And no other tree may load, or show, before it.
      if (path === "/") {
        await page.waitForFunction(() => window.TREE?.here, null, { timeout: 60_000 }).catch(() => problem(`${where}: the island's tree never arrived`))
        const grows = await growsAgain(page).catch(firstLine)
        if (grows) problem(`${where}: ${grows}`)
        const others = await page.evaluate(() => performance.getEntriesByType("resource").map((r) => r.name).filter((n) => /\/island\/(tex\/(bark|leaves)|juniper\/)/.test(n)))
        if (others.length) problem(`${where}: loads another tree's files: ${others.join(", ")}`)
      }
      // the coded sea falls back to the painting when it can't be built, which would look fine and hide the fault
      if (path === CODED_SEA && !(await page.evaluate(() => window.SEACODE?.on))) problem(`${where}: the coded sea fell back to the painting`)
      if (path === CODED_SEA && at.paintings) problem(`${where}: the painted sea is downloaded though it is not shown`)
      if (path === PAINTED_SEA && (!at.paintings || (await page.evaluate(() => window.SEACODE?.on)))) problem(`${where}: the painted sea is not the one shown`)
      if (path === CODED_SEA) await clockCard(page).catch(firstLine).then((wrong) => wrong && problem(`${where}: ${wrong}`))
      if (path === CODED_SEA) await surfWeek(page).catch(firstLine).then((wrong) => wrong && problem(`${where}: ${wrong}`))
      if (path === CODED_SEA) await touchTree(page).catch(firstLine).then((wrong) => wrong && problem(`${where}: ${wrong}`))
      if (path === CODED_SEA) await walkAround(page, viewport).catch(firstLine).then((wrong) => wrong && problem(`${where}: ${wrong}`))
      if (path === PAINTED_SEA) await flickPainting(page, viewport).catch(firstLine).then((wrong) => wrong && problem(`${where}: ${wrong}`))
      if (path === ADVANCE) await dayLook(page).catch(firstLine).then((wrong) => wrong && problem(`${where}: ${wrong}`))
      // a link that opens an email to a stand-in address: whoever writes there reaches nobody and isn't told
      if (path.startsWith("/villa")) {
        const dead = await page.evaluate(() => [...document.querySelectorAll('a[href^="mailto:" i]')].map((a) => a.href)
          .filter((href) => href.slice("mailto:".length).split("?")[0].split(",").some((to) => /@([^@]+\.)?example\.com$/i.test(decodeURIComponent(to).trim()))))
        if (dead.length) problem(`${where}: a link opens an email that reaches nobody: ${dead.join(", ")}`)
      }
      if (path !== NIGHT) await page.close()
      for (const [when, shot] of Object.entries(shots)) await notBlank(shot, where, when)
      if (path === NIGHT) await takeTurns(next, { page, at })
    }
  }
  // When any part of the coded sea can't be built, the painting takes over and keeps moving, and Coded can't be chosen again.
  const seaFallback = async () => {
    const where = "/island/index.html?sea=code, its wave shader broken"
    const page = await newScene(sizes.phone)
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
    await flickPainting(page, sizes.phone).catch(firstLine).then((wrong) => wrong && problem(`${where}: ${wrong}`))
    const from = await page.evaluate(() => window.__island.frames)
    await page.waitForFunction((n) => window.__island.frames > n + 3, from, { timeout: 45_000 }).catch(() => problem(`${where}: the scene froze`))
    console.log(`${where}: ${JSON.stringify(state)}`)
    await page.close()
  }
  // The opening on a bad line, judged on the pictures a visitor gets: names only ever in their places, no sea without its
  // textured stones, no black stones. A phone by day: the sea is then bright, granite is warmer than the sky behind it.
  const openings = {
    "the coded sea lost, the sea picture 16 s late": { lost: "**/sea-code.js", then: (page) => flickPainting(page, sizes.phone), file: "**/plate5-s.webp", late: 16_000 },
    "the stone picture 16 s late": { file: "**/granite_diff-s.webp", late: 16_000 },
    "the stone picture lost": { file: "**/granite_diff-s.webp" },
  }
  const averages = async (probe, page, areas = [[0.05, 0.72, 0.95, 0.9], [0.62, 0.58, 0.69, 0.62], [0.35, 0.605, 0.48, 0.625]]) => probe.evaluate(async ([data, areas]) => {
    const img = new Image()
    img.src = `data:image/png;base64,${data}`
    await img.decode()
    const c = document.createElement("canvas")
    c.width = img.width
    c.height = img.height
    const g = c.getContext("2d")
    g.drawImage(img, 0, 0)
    return areas.map(([x0, y0, x1, y1]) => {
      const px = g.getImageData(x0 * c.width, y0 * c.height, (x1 - x0) * c.width, (y1 - y0) * c.height).data
      const sum = [0, 0, 0]
      for (let i = 0; i < px.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += px[i + k]
      return sum.map((v) => Math.round(v / (px.length / 4)))
    })
  }, [(await page.screenshot({ timeout: 45_000 })).toString("base64"), areas])
  const badLine = async () => {
    const probe = await browser.newPage()
    for (const [name, { file, late, lost, then }] of Object.entries(openings)) {
      const where = `/?time=day (phone), ${name}`
      const page = await newScene(sizes.phone)
      page.on("pageerror", (e) => problem(`${where}: script error: ${e.message}`))
      // every place a project's name was ever visible at
      await page.addInitScript(() => {
        window.__seen = {}
        const look = () => {
          for (const el of document.querySelectorAll(".pstar")) {
            let o = 1
            for (let e = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity)
            const { x, y } = el.getBoundingClientRect()
            if (o > 0.03) (window.__seen[el.dataset.name] ||= new Set()).add(`${Math.round(x)},${Math.round(y)}`)
          }
          requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      })
      await page.route("**/island/sakura/**", (r) => r.abort())   // the sea and the stones are what is judged here
      if (lost) await page.route(lost, (r) => r.abort())
      // a late file stays away until a picture begun after its time has been looked at
      let asked = 0, release, held = Boolean(late)
      const released = new Promise((ok) => (release = ok))
      await page.route(file, async (route) => {
        if (!late) return route.abort()
        asked ||= Date.now()
        await released
        await route.continue().catch(() => {})
      })
      await page.goto(`${base}/?time=day`, { waitUntil: "domcontentloaded", timeout: 45_000 })
      const from = Date.now()
      let up = false
      while (!up && Date.now() - from < 75_000) {
        const due = asked && Date.now() - asked >= late
        const shown = await averages(probe, page).catch(() => null)   // a page that has painted nothing yet has no picture; never getting one ends in "never came up"
        if (!shown) { await page.waitForTimeout(400); continue }
        const [sea, ...stones] = shown
        const bright = (c) => c[0] + c[1] + c[2] > 120
        if (held && bright(sea)) { problem(`${where}: the sea shows without it (${sea})`); up = true; break }
        if (bright(sea) && !stones.every((c) => bright(c) && c[0] > c[2] * 1.05)) { problem(`${where}: the sea shows without textured stones (sea ${sea}, stones ${stones.join(" and ")})`); up = true; break }
        if (held && due) { held = false; release() }
        // Fully up: the painted sea is bright sand all down the screen. The coded sea is the shoal since issue 164,
        // and on a phone its lower part is the deep water off the shoal's edge: 360 to 384 once it is up, stone picture or none, so its bar sits as close under that as the old one did.
        up = sea[0] + sea[1] + sea[2] > (lost ? 450 : 340)
        await page.waitForTimeout(400)
      }
      if (!up) problem(`${where}: the sea never came up`)
      else await sceneOpen(page, where)   // bright enough is not open: a veil left up at a few percent dims the shoal little, and the tree never starts under it
      const wrong = then && (await then(page).catch(firstLine))
      if (wrong) problem(`${where}: ${wrong}`)
      const seen = await page.evaluate(() => Object.fromEntries(Object.entries(window.__seen).map(([k, v]) => [k, [...v]])))
      if (Object.keys(seen).length !== 3 || Object.values(seen).some((at) => at.length !== 1 || at[0] === "0,0")) problem(`${where}: names showed out of place: ${JSON.stringify(seen)}`)
      console.log(`${where}: up after ${Math.round((Date.now() - from) / 1000)} s, names at ${JSON.stringify(seen)}`)
      await page.close()
    }
    await probe.close()
    // while a file never comes, the projects can still be opened; and a typeface that turns up after all changes no name
    for (const [name, file] of Object.entries({ "the sea lost, code and picture": /\/(sea-code\.js|plate5[^/]*\.webp)$/, "the typefaces' stylesheet stalled": "https://fonts.googleapis.com/**" })) {
      const where = `/?time=day (phone), ${name}`
      const page = await newScene(sizes.phone)
      let release
      const released = new Promise((ok) => (release = ok))
      const stalls = name.includes("stalled")
      const face = "@font-face{font-family:Outfit;font-weight:300 500;src:local('DejaVu Sans Mono'),local('Liberation Mono')}"
      await page.route("**/island/sakura/**", (r) => r.abort())
      await page.route(file, async (r) => { if (!stalls) return r.abort(); await released; await r.fulfill({ contentType: "text/css", body: face }).catch(() => {}) })
      await page.goto(`${base}/?time=day`, { waitUntil: "commit", timeout: 45_000 })
      const star = page.locator('.pstar[data-name="Looksy"] .hit')
      await star.waitFor({ timeout: 10_000 }).catch(() => {})
      await page.waitForTimeout(3000)
      const names = () => page.evaluate(() => [...document.querySelectorAll(".pstar")].map((el) => { const { x, y } = el.getBoundingClientRect(); return [x, y, el.querySelector(".pname").getBoundingClientRect().width].map(Math.round).join() }).join(" "))
      const before = await names()
      await star.click({ timeout: 10_000 }).catch(() => {})
      if (!(await page.locator(".sheet.open").waitFor({ timeout: 10_000 }).then(() => true, () => false))) problem(`${where}: a project can't be opened`)
      release()
      await page.waitForTimeout(1500)
      const after = await names()
      if (!before || before !== after) problem(`${where}: the names changed from ${before} to ${after}`)
      console.log(`${where}: names at ${after}`)
      await page.close()
    }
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
  // The tree always arrives, whatever goes wrong with it at first: any one of these once left bare stones until a reload.
  const treeLate = async () => {
    const where = "/?time=day (phone), the tree's files lost at first and its shaders never reported ready"
    const page = await newScene(sizes.phone)
    page.on("pageerror", (e) => problem(`${where}: script error: ${e.message}`))
    // the wood: a request without an answer, a lost one, a spoiled file, and then the file itself
    const wood = [() => {}, (r) => r.abort(), (r) => r.fulfill({ body: "not the tree" })]
    await page.route("**/sakura/bark.bin", (r) => (wood.shift() || ((r) => r.continue()))(r))
    const asked = {}   // its colour: both sizes lost twice
    await page.route("**/sakura/bark_diff*", (r) => { const u = r.request().url(); asked[u] = (asked[u] || 0) + 1; return asked[u] > 2 ? r.continue() : r.abort() })
    await page.route("**/sakura/leaves.bin", (r) => r.abort())   // the leaves for good: the flowers don't wait for them
    let letFlowers   // the flowers come once the wood is grown
    const flowersMay = new Promise((ok) => { letFlowers = ok })
    await page.route("**/sakura/petals.bin", async (r) => { await flowersMay; await r.continue().catch(() => {}) })   // a request the page gave up on meanwhile can't go on
    await page.addInitScript(() => {
      const gl = WebGL2RenderingContext.prototype, ext = gl.getExtension, param = gl.getProgramParameter, DONE = 0x91b1
      gl.getExtension = function (name) { return name === "KHR_parallel_shader_compile" ? { COMPLETION_STATUS_KHR: DONE } : ext.call(this, name) }
      gl.getProgramParameter = function (program, what) { return what === DONE ? false : param.call(this, program, what) }
    })
    const from = Date.now()
    await page.goto(`${base}/?time=day`, { waitUntil: "domcontentloaded", timeout: 45_000 })
    const grown = await page.waitForFunction(() => window.TREE?.here, null, { timeout: 120_000 }).then(() => true, () => false)
    if (grown) await page.evaluate(() => {   // how far the flowers have grown when the first piece is off the tree
      const look = () => { if (TREE.fallen.length) window.__firstFall = TREE.growth.flowers; else requestAnimationFrame(look) }
      look()
    })
    letFlowers()
    const came = grown && await page.waitForFunction(() => TREE.parts.includes("petals"), null, { timeout: 120_000 }).then(() => true, () => false)
    if (!came) problem(`${where}: never arrived (there: ${(await page.evaluate(() => window.TREE?.parts?.join(", ")).catch(firstLine)) || "nothing"})`)
    else if (wood.length || Object.keys(asked).length !== 2) problem(`${where}: the files were not lost as planned, so this proves nothing`)
    else console.log(`${where}: there after ${Math.round((Date.now() - from) / 1000)} s`)
    // A flower that falls is seen leaving the tree: none does before the flowers are out.
    if (came) {
      await page.evaluate(() => TREE.shed())
      const first = await page.waitForFunction(() => window.__firstFall, null, { timeout: 60_000 }).then((h) => h.jsonValue(), () => null)
      if (first === null) problem(`${where}: no flower ever falls`)
      else if (first < 1.45) problem(`${where}: a flower falls that nobody saw on the tree (grown to ${first.toFixed(2)} of 1.45)`)
      else console.log(`${where}: the first flower falls once they are all out`)
    }
    await page.close()
  }
  // The browser may take a canvas's graphics away at any moment. Whenever it does, the island is whole again by itself: judged on the
  // picture, area by area, against the one from before, so that a sea, a stone, a reflection or a tree left out is seen.
  const graphicsLost = async () => {
    const probe = await browser.newPage()
    const areas = Array.from({ length: 13 * 28 }, (_, i) => [(i % 13) / 13, Math.floor(i / 13) / 28, ((i % 13) + 1) / 13, (Math.floor(i / 13) + 1) / 28])
    const visit = async (where, errors, early = 0) => {
      const page = await newScene(sizes.phone)
      page.on("pageerror", (e) => errors.push(e.message))
      await page.route("**/sky-events.json*", (r) => r.fulfill({ json: { events: [] } }))
      // nothing that moves by itself may tell two pictures apart: no fish, and still clouds and water. `early`: on that many loads the tree's canvas is lost while its second shader program is made
      await page.addInitScript((early) => {
        new MutationObserver((_, o) => { for (const what of ["fish", "cloud-speed", "waves"]) document.documentElement.style.setProperty(`--island-${what}`, 0); o.disconnect() }).observe(document, { childList: true })
        const drawn = new Set(), get = HTMLCanvasElement.prototype.getContext, link = WebGL2RenderingContext.prototype.linkProgram
        HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { const g = get.call(this, kind, ...rest); if (g && /webgl/.test(kind)) drawn.add(g); return g }
        const lose = (gl, back) => { const x = (gl.__lose ||= gl.getExtension("WEBGL_lose_context")); x.loseContext(); if (back) setTimeout(() => x.restoreContext(), back) }
        window.__loseAll = (back) => { for (const gl of drawn) lose(gl, back) }
        const loads = Number(sessionStorage.loads || 0)
        sessionStorage.loads = loads + 1
        let programs = 0
        WebGL2RenderingContext.prototype.linkProgram = function (p) { link.call(this, p); if (loads < early && this.canvas.id === "tree" && ++programs === 2) { sessionStorage.lost = loads + 1; lose(this, 700) } }
      }, early)
      await page.goto(`${base}/?time=day&debug`, { waitUntil: "load", timeout: 45_000 })
      return page
    }
    const here = () => window.TREE?.here && !document.getElementById("veil") && ["bark", "leaves", "petals"].every((k) => TREE.parts.includes(k))
    const loads = (page) => page.evaluate(() => Number(sessionStorage.loads))
    const moves = async (page) => { const from = await page.evaluate(() => window.__island.frames); return page.waitForFunction((n) => window.__island.frames > n + 3, from, { timeout: 45_000 }).then(() => true, () => false) }
    // Waits until the page looks as it did, and says so if it never does.
    const wholeAgain = async (page, where, before) => {
      const from = Date.now()
      let off
      do {
        await page.waitForTimeout(1000)
        const now = await averages(probe, page, areas).catch(() => null)   // it may just be starting over
        off = now ? now.filter((c, i) => (Math.abs(c[0] - before[i][0]) + Math.abs(c[1] - before[i][1]) + Math.abs(c[2] - before[i][2])) / 3 > 20).length : areas.length
      } while (off > 2 && Date.now() - from < 75_000)
      if (off > 2) problem(`${where}: the island never came back whole (${off} of ${areas.length} areas look different)`)
      else if (!(await moves(page))) problem(`${where}: the scene froze`)
      else console.log(`${where}: whole again after ${Math.round((Date.now() - from) / 1000)} s`)
    }

    const errors = []
    let where = "/?time=day (phone), every canvas lost"
    let page = await visit(where, errors)
    if (!(await page.waitForFunction(here, null, { timeout: 90_000 }).then(() => true, () => false))) problem(`${where}: the island never arrived, so this proves nothing`)
    await page.waitForTimeout(1500)
    const before = await averages(probe, page, areas)
    // One frame that fails is told of once, and the next ones come.
    await page.evaluate(() => { const S = window.SKYEVENTS, f = S.frame; S.frame = () => { S.frame = f; throw new Error("one bad frame") } })
    if (!(await moves(page))) problem(`${where}: an error in one frame stops the page`)
    if (errors.join() !== "one bad frame") problem(`${where}: an error in one frame is reported as: ${errors.join() || "nothing"}`)
    // With a project open the page waits for it to be closed. A slow runner without a graphics card can take over 10 s to answer one click, so these wait as long as `moves` does.
    await page.locator('.pstar[data-name="Looksy"] .hit').click({ timeout: 45_000 })
    await page.locator(".sheet.open").waitFor({ timeout: 45_000 })
    await page.evaluate(() => window.__loseAll(700))
    await page.waitForTimeout(5000)
    if ((await loads(page)) !== 1 || !(await page.locator(".sheet.open").count())) problem(`${where}: it closes the project someone has open`)
    await page.locator("#sheetX").click({ timeout: 45_000 }).catch((e) => problem(`${where}: ${firstLine(e)}`))
    await wholeAgain(page, where, before)
    // Graphics that never return: no loop.
    const had = await loads(page)
    await page.evaluate(() => window.__loseAll(0))
    await page.waitForTimeout(5000)
    if ((await loads(page)) !== had) problem(`${where}, for good: the page starts over without its graphics`)
    await page.close()

    where = "/?time=day (phone), the tree's canvas lost while its shaders are made, twice in a row"
    page = await visit(where, [], 2)
    await wholeAgain(page, where, before)
    const lost = await page.evaluate(() => sessionStorage.lost)
    if (lost !== "2") problem(`${where}: it was lost ${lost || 0} times, so this proves nothing`)
    await page.close()
    await probe.close()
  }
  const surfHours = async () => {
    const where = "/?time=day (phone), the surf hours later", page = await newScene(sizes.phone)
    page.on("pageerror", (e) => problem(`${where}: script error: ${e.message}`))
    const wrong = await surfLater(page).catch(firstLine)
    if (wrong) problem(`${where}: ${wrong}`); else console.log(`${where}: the card and the charts tell the same hour`)
    await page.close()
  }
  // The stones come with their feet: what stands in the water is drawn by the time the scene opens, and doesn't wait for the reef.
  // Counted in the layer it is drawn in (the picture itself is all moving water and reflections there).
  const feetFirst = async () => {
    const where = "/?time=day (desktop), the scene open before the reef"
    const page = await newScene(sizes.desktop)
    page.on("pageerror", (e) => problem(`${where}: script error: ${e.message}`))
    await page.route("**/island/sakura/**", (r) => r.abort())
    // the reef is grown once the page has loaded, and a picture that never answers keeps it loading
    await page.route("**/never.png", () => {})
    await page.addInitScript(() => {
      const feet = (window.__feet = { now: 0, atOpening: null, reef: null })
      document.addEventListener("DOMContentLoaded", () => {
        const i = new Image(); i.src = "/never.png"; i.hidden = true; document.body.append(i)
      })
      const watch = () => {
        const draw = SEACODE.stones
        SEACODE.stones = function (...what) {
          draw.apply(this, what)
          if (feet.now) return
          const gl = document.querySelector("#world").getContext("webgl")
          const [, , w, h] = gl.getParameter(gl.VIEWPORT), px = new Uint8Array(w * h * 4)
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px)
          let n = 0
          for (let k = 3; k < px.length; k += 4) if (px[k] > 25) n++
          feet.now = n / (w * h)
        }
      }
      // from the first script on: the scene can open before the page has been read to its end
      let watched = false
      new MutationObserver(() => {
        if (!watched && window.SEACODE?.stones) { watched = true; watch() }
        if (watched && feet.atOpening === null && !document.body.classList.contains("veiled")) { feet.atOpening = feet.now; feet.reef = SEALIFE.ready }
      }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] })
    })
    await page.goto(`${base}/?time=day`, { waitUntil: "commit", timeout: 45_000 })
    await page.waitForFunction(() => window.__feet && window.__feet.atOpening !== null, null, { timeout: 60_000 }).catch(() => {})
    const { atOpening, reef } = await page.evaluate(() => window.__feet)
    if (atOpening === null) problem(`${where}: the scene never opened`)
    if (reef) problem(`${where}: the reef was there already, so this proves nothing`)
    if (!(atOpening > 0.01)) problem(`${where}: the stones stand there without their feet (${atOpening} of the layer)`)
    else console.log(`${where}: the stones have their feet (${(atOpening * 100).toFixed(1)}% of the layer)`)
    await page.close()
  }
  // One island scene at a time: a runner has no graphics card, and two scenes drawn at once starve each other and every page beside them.
  await Promise.all([visitor(each(scenes)).then(seaFallback).then(badLine).then(treeLate).then(surfHours).then(feetFirst).then(graphicsLost), visitor(each(pages)).then(crew).then(villaUnscripted)])
} catch (e) {
  problem(String(e.message || e))
} finally {
  await browser?.close()
  server.kill()
}
if (problems.length) { console.error([...new Set(problems)].map((p) => `- ${p}`).join("\n")); process.exit(1) }
console.log("OK")
