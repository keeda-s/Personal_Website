// The far islands and the way to them (explore.js), read without a browser: the script runs on a page of nothing.
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const read = (name) => readFileSync(new URL(`../public/island/${name}`, import.meta.url), "utf8")
const page = (sea = "code") => {
  const window = {}, on = {}, scene = { classList: { add() {}, remove() {}, toggle() {} } }
  const document = { getElementById: (id) => (id === "scene" ? scene : null), createElement: () => ({}), head: { appendChild() {} } }
  new Function("window", "document", "location", "addEventListener", "innerWidth", "innerHeight", "SEACODE", read("explore.js"))(window, document, { search: "" }, (type, f) => { (on[type] ||= []).push(f) }, 1280, 720)
  const X = window.EXPLORE, I = window.ISLES
  X.sea = sea; X.base = { scale: 720 / 1072, OX: -7, OY: 0, EXT: 0, W: 1928, H: 1072 }; I.ready = true
  let t = 0
  const send = (type, e) => on[type].forEach((f) => f({ type, target: {}, preventDefault() {}, isPrimary: true, pointerId: 1, pointerType: "mouse", button: 0, timeStamp: (t += 20), ...e }))
  const settle = (n = 120) => { for (let i = 0; i < n; i++) X.step(0.1) }
  const at = (o, y = 1) => { const B = X.base, p = X.pointAt(o.x, y, o.z); return p && { clientX: B.OX + p[0] * B.W * B.scale, clientY: B.OY + p[1] * B.H * B.scale } }
  const tap = (p) => { send("pointerdown", p); send("pointerup", p) }
  settle(1)
  return { X, I, window, send, settle, at, tap, home: { x: -3.9, z: 9.7 } }
}
const isle = (I, name) => I.list.find((o) => o.name === name)

test("zooming in on a far island flies there, facing it, and every hand works around it as at home", () => {
  const { X, I, send, settle, at } = page(), green = isle(I, "green")
  send("wheel", { deltaX: 0, deltaY: -120, wheelDeltaY: 120, ...at(green) })
  assert.ok(X.flying, "the wheel over the island did not set off")
  let high = 0; for (let i = 0; i < 90; i++) { X.step(0.1); high = Math.max(high, X.h) }
  assert.equal(X.isle, green); assert.ok(high > 10, `it flies over what is in the way, ${high} up`)
  const away = () => Math.hypot(X.x - green.x, X.z - green.z)
  assert.ok(Math.abs(away() - 10.45) < 0.1 && X.h === 1, `it stands ${away()} from the island, ${X.h} up`)
  const [u, v] = X.pointAt(green.x, green.y, green.z)
  for (const turn of [1, 2.6, 4]) for (const over of [0, 1]) {
    X.goal.turn = turn; X.goal.over = over; settle()
    const p = X.pointAt(green.x, green.y, green.z)
    assert.ok(Math.hypot(p[0] - u, p[1] - v) < 1e-6, `turned ${turn}, tilted ${over}, the island moved on the screen`)
  }
  send("wheel", { deltaX: 0, deltaY: -300, wheelDeltaY: 300, clientX: 640, clientY: 640 })
  assert.ok(X.goal.z > 1.4 && !X.flying, "the wheel there zooms in on it")
})

test("home again: by a tap on it, a double tap, 0, or zooming out past the end, and it is as the page opened", () => {
  const ways = {
    "a tap on home": ({ X, tap, at, home, settle }) => { X.goal.turn += Math.PI; settle(); tap(at(home, 3)) },
    "a double tap": ({ send }) => send("dblclick", { clientX: 900, clientY: 650, timeStamp: 1e6 }),
    "the 0 key": ({ send }) => send("keydown", { key: "0" }),
    "the - key": ({ X, send }) => { for (let i = 0; i < 12 && !X.flying; i++) send("keydown", { key: "-" }) },
    "the wheel": ({ X, send }) => { for (let i = 0; i < 9 && !X.flying; i++) send("wheel", { deltaX: 0, deltaY: 240, wheelDeltaY: -240, clientX: 700, clientY: 600 }) },
  }
  for (const [way, back] of Object.entries(ways)) {
    const P = page(), { X, I, tap, at, settle } = P
    tap(at(isle(I, "cay"))); settle(); assert.equal(X.isle?.name, "cay", "a tap on the island goes there")
    back(P); assert.ok(X.flying, `${way} does not set off for home`); settle()
    assert.ok(!X.isle && X.far === 0 && Math.abs(X.x) < 1e-6 && Math.abs(X.z) < 1e-6 && X.h === 1 && X.goal.z === 1, `${way} ends at ${[X.x, X.z, X.h]}`)
  }
})

test("a drag that starts on an island, and the painted sea go nowhere", () => {
  const P = page(), p = P.at(isle(P.I, "green"))
  P.send("pointerdown", p); P.send("pointermove", { ...p, clientX: p.clientX - 60 }); P.send("pointerup", { ...p, clientX: p.clientX - 60 })
  assert.ok(!P.X.flying && P.X.goal.turn !== 0, "a drag turns the view")
  const Q = page(), q = Q.at(isle(Q.I, "cay")), far = Q.X.isleAt(q.clientX, q.clientY)
  assert.equal(far?.name, "cay")
  const painted = page("paint"); painted.tap(painted.at(isle(painted.I, "green"))); assert.ok(!painted.X.flying, "the painting has no islands to go to")
})

test("all round every island the eye stands over water, on a shelf that falls away into the deep", () => {
  const { X, I, settle } = page()
  for (const o of I.list) {
    X.travel(o); settle(); I.here = o
    for (let k = 0; k < 24; k++) {
      X.goal.turn = k / 24 * 6.2832; settle(30)
      assert.ok(I.floor(X.x, X.z) < -0.5, `${o.name}, from ${k * 15} degrees: the floor is at ${I.floor(X.x, X.z)}`)
      assert.ok(I.floor(o.x + 28 * Math.cos(k), o.z + 28 * Math.sin(k)) < -40, `${o.name} has no deep round it`)
    }
    assert.ok(I.floor(o.x, o.z) > 0, `${o.name} is not above water`)
    for (const b of I.list) if (b !== o) assert.ok(Math.hypot(o.x - b.x, o.z - b.z) > 60, `${o.name} and ${b.name} are too close for one set of shallows`)
  }
})

test("what stands nearer than a far island is what a tap or a zoom there means", () => {
  for (const covered of [true, false]) {
    const { X, I, window, send, settle, at, tap } = page(), tors = isle(I, "tors"), asked = []
    tap(at(isle(I, "green"))); settle(); X.goal.turn = -4.2; settle()
    window.TREE = globalThis.TREE = { covers: (x, y, dist) => { asked.push(dist); return covered } }
    const p = at(tors); assert.ok(p, "tors is ahead of us")
    send("wheel", { deltaX: 0, deltaY: -120, wheelDeltaY: 120, ...p }); assert.equal(X.flying, !covered, "a zoom")
    if (covered) { X.goal.z = 1; settle(); tap(p); assert.ok(!X.flying, "a tap") }
    assert.ok(asked.length && asked.every((d) => d > 60), `only what is nearer than the island counts: ${asked}`)
    delete globalThis.TREE
  }
})

test("the page opens without the islands' own file: nothing asks for it before the opening is over", () => {
  assert.ok(!read("index.html").includes("far-isles.js"), "index.html waits for it")
  const world = read("world.js"), step = world.slice(world.indexOf("function stepIsles("))
  assert.equal(world.match(/el\.src = "far-isles\.js"/g).length, 1)
  assert.ok(step.indexOf('opening !== "tree"') > 0 && step.indexOf('opening !== "tree"') < step.indexOf("fetchIsles("), "it is asked for before the page is open")
  assert.equal(page().I.build, undefined)
})
