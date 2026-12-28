// What a preview address asks of the view (explore.js), read without a browser: the script runs on a page of nothing.
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const code = readFileSync(new URL("../public/island/explore.js", import.meta.url), "utf8")
let seaToDive
const page = (search) => {
  const window = {}, on = {}, scene = { classList: { add() {}, remove() {} } }
  const document = { getElementById: () => scene, createElement: () => ({}), head: { appendChild() {} } }
  new Function("window", "document", "location", "addEventListener", "innerWidth", "innerHeight", code)(window, document, { search }, (type, f) => { (on[type] ||= []).push(f) }, 1280, 720)
  const X = window.EXPLORE
  seaToDive = () => { window.SEACODE = globalThis.SEACODE = { deep: () => true, floor: () => -30 } }     // the water can be drawn from below here, and is deep
  X.sea = "code"; X.UP = null
  const send = (type, e) => on[type].forEach((f) => f({ target: {}, preventDefault() {}, timeStamp: 0, ...e }))
  return { X, window, send, settle: () => { for (let i = 0; i < 80; i++) X.step(0.1) } }
}
const opens = (search) => ({ ...page(search).X.goal })

test("?rise= is the height the view opens at, 0 too; without a number it is the normal height", () => {
  for (const [search, h] of [["?rise=0", 0], ["?rise=0.5", 0.5], ["?rise=-0.3", -0.3], ["", 1], ["?turn=20", 1], ["?rise=", 1], ["?rise=%20", 1], ["?rise=abc", 1]]) assert.equal(opens(search).h, h, search || "no address")
})

test("an address without rise opens as it always did", () => {
  assert.deepEqual(opens(""), { turn: 0, h: 1, z: 1, look: 0, over: 0 })
})

const TREE = { x: -3.9, z: 9.7, y: 4.8 }
// where a point stands in the frame, the way every shader works it out: sideways and ahead from the eye, then the tilt
const inFrame = (X, { x, y, z }) => {
  const c = Math.cos(X.turn), s = Math.sin(X.turn), dx = x - X.x, dz = z - X.z, right = c * dx + s * dz, ahead = c * dz - s * dx, up = y - X.h
  const depth = ahead * Math.cos(X.tilt) - up * Math.sin(X.tilt), high = up * Math.cos(X.tilt) + ahead * Math.sin(X.tilt)
  return [0.5 + right / ((1928 / 1072) * 2.2 * depth), 0.5911 - high / (2.2 * depth)]
}

test("dragging up climbs over the island until we look down on it, and the tree stays where it is on the screen", () => {
  for (const turn of [0, 70, 200]) {
    const { X, send, settle } = page(`?turn=${turn}`)
    settle()
    const [u, v] = inFrame(X, TREE)
    for (let y = 700; y >= 100; y -= 20) {
      if (y === 700) send("pointerdown", { pointerId: 1, clientX: 600, clientY: y })
      else send("pointermove", { pointerId: 1, clientX: 600, clientY: y, timeStamp: 700 - y })
      settle()
      const at = inFrame(X, TREE)
      assert.ok(Math.hypot(at[0] - u, at[1] - v) < 1e-6, `at ${X.tilt} the tree moved from ${[u, v]} to ${at}`)
    }
    const away = Math.hypot(X.x - TREE.x, X.z - TREE.z), down = Math.atan2(X.h - TREE.y, away)
    assert.ok(X.goal.h === 1 && down > 1.1, `the eye is ${X.h} up and ${away} to the side`)
    send("pointermove", { pointerId: 1, clientX: 600, clientY: 720, timeStamp: 2000 }); settle()
    assert.ok(X.tilt < 0.1 && X.goal.look >= 0, "the same way back")
  }
})

test("a touch on the water lands where it is seen, looking down too", () => {
  for (const over of [0, 30, 80, 98]) {
    const { X, settle } = page(`?over=${over}&turn=40`)
    settle()
    assert.ok(Math.abs(X.tilt - over * Math.PI / 180) < 1e-6, `asked to look ${over} degrees down, it looks ${X.tilt * 180 / Math.PI}`)
    const seen = inFrame(X, { x: TREE.x, z: TREE.z, y: 0 }), found = X.frameAt(TREE.x, TREE.z)   // the water at the foot of the tree
    assert.ok(Math.hypot(found[0] - seen[0], found[1] - seen[1]) < 1e-9, `${over}: the water under the tree is at ${seen}, not ${found}`)
    for (const at of [[0.5, 0.95], [0.3, 0.8]]) { const back = X.frameAt(...X.seaAt(...at)); assert.ok(Math.hypot(back[0] - at[0], back[1] - at[1]) < 1e-9, `${over}: ${at} came back as ${back}`) }
  }
})

test("two fingers on a trackpad move the view, a pinch and a wheel zoom", () => {
  const after = (e) => { const { X, send } = page(""); send("wheel", { deltaX: 0, deltaY: 0, deltaMode: 0, timeStamp: 1000, ...e }); return X.goal }
  const across = after({ deltaX: 30, wheelDeltaX: -90 }), up = after({ deltaY: 30, wheelDeltaY: -90 })
  assert.ok(across.turn > 0 && across.z === 1, "sideways turns")
  assert.ok(up.over > 0 && up.z === 1, "fingers up, over the island")
  assert.ok(after({ deltaY: -30, wheelDeltaY: 90, ctrlKey: true }).z > 1, "a pinch")
  for (const wheel of [{ deltaY: -100, wheelDeltaY: 120 }, { deltaY: -4.000244140625, wheelDeltaY: 120 }, { deltaY: -3, deltaMode: 1, wheelDeltaY: 9 }]) assert.ok(after(wheel).z > 1, JSON.stringify(wheel))
})

// The far islands are shapes in the distance (#182): nothing out there can be gone to.
test("a tap or a zoom at the horizon, wherever we are turned, stays at the tree", () => {
  for (const turn of [0, 60, 120, 180, 240, 300]) for (let x = 40; x < 1280; x += 60) for (const y of [414, 426]) {
    const where = `turned ${turn}, at ${x}, ${y}`, p = { clientX: x, clientY: y, isPrimary: true, pointerId: 1, pointerType: "mouse", button: 0 }
    const { X, window, send, settle } = page(`?turn=${turn}`)
    X.base = { scale: 720 / 1072, OX: -7, OY: 0, EXT: 0, W: 1928, H: 1072 }
    if (window.ISLES) window.ISLES.ready = true   // were they ever places again, they would be there to be gone to
    const stand = () => [X.x, X.h, X.z, X.turn, X.goal.z], away = () => Math.hypot(X.x - TREE.x, X.z - TREE.z)
    settle(); const before = stand(), far = away(), [u, v] = inFrame(X, TREE)
    send("pointerdown", { ...p, timeStamp: 1000 }); send("pointerup", { ...p, timeStamp: 1040 }); settle()
    assert.deepEqual(stand(), before, `${where}: a tap moves the view`)
    send("wheel", { ...p, deltaX: 0, deltaY: -120, wheelDeltaY: 120, timeStamp: 2000 }); settle()
    const [a, b] = inFrame(X, TREE)
    assert.ok(X.goal.z > 1 && away() <= far + 1e-9 && Math.hypot(a - u, b - v) < 1e-6, `${where}: a zoom does not go in on the tree (${away()} from it, seen at ${[a, b]}, not ${[u, v]})`)
  }
})

test("the page opens without a file for the far islands", () => {
  for (const name of ["index.html", "world.js", "explore.js"]) assert.ok(!readFileSync(new URL(`../public/island/${name}`, import.meta.url), "utf8").includes("far-isles.js"), `${name} asks for it`)
})

// straight above the island: from each side of it, and however far zoomed out
const TOPS = [1, .5, .3].flatMap((zoom) => [0, 70, 200].map((turn) => ({ turn, zoom, name: `turned ${turn}, zoom ${zoom}` })))
// zooms, and climbs as far as it goes
const above = ({ turn, zoom }) => {
  const P = page(`?turn=${turn}`), { X, send, settle } = P
  seaToDive(); X.goal.z = zoom; settle()
  for (let i = 0; i < 40; i++) send("keydown", { key: "ArrowUp" })
  settle()
  return P
}

test("one drag down goes from above the island through the surface into the sea, never up into the sky, and one drag up comes all the way back, however far zoomed out", () => {
  for (const place of TOPS) {
    const { X, send, settle } = above(place), top = { h: X.h, over: X.goal.over }
    let t = 0, y = 0, was = X.h
    const drag = (dy) => { y += dy; send("pointermove", { pointerId: 1, clientX: 600, clientY: y, timeStamp: (t += 1000) }); settle() }
    send("pointerdown", { pointerId: 1, clientX: 600, clientY: y })
    for (let i = 0; i < 80; i++) { drag(20); assert.ok(X.h < was, `${place.name}: the eye goes up from ${was} to ${X.h}`); assert.equal(X.look, 0); was = X.h }
    assert.ok(X.under && X.goal.over === 0, `${place.name}: it ends ${X.h} up`)
    for (let i = 0; i < 80; i++) drag(-20)
    assert.ok(X.goal.h === 1 && X.look === 0 && Math.abs(X.goal.over - top.over) < 1e-3 && Math.abs(X.h - top.h) < 1e-3, `${place.name}: ${JSON.stringify(X.goal)}, ${X.h} up, not ${JSON.stringify(top)}`)
  }
  const { X } = above(TOPS[0]); assert.ok(Math.abs(X.goal.over - 1.72) < 1e-9, "as the page opens, the top is where it always was")
})

test("from the very top the first press, drag or swipe down already moves the view, and lowers it", () => {
  const ways = {
    key: (send) => send("keydown", { key: "ArrowDown" }),
    drag: (send) => { send("pointerdown", { pointerId: 1, clientX: 600, clientY: 300 }); send("pointermove", { pointerId: 1, clientX: 600, clientY: 312, timeStamp: 1000 }) },
    swipe: (send) => send("wheel", { deltaX: 0, deltaY: -12, wheelDeltaY: 36, timeStamp: 1000 }),
  }
  for (const place of TOPS) for (const [way, down] of Object.entries(ways)) {
    const { X, send, settle } = above(place), h = X.h, tilt = X.tilt
    down(send); settle()
    assert.ok(X.h < h && X.tilt < tilt - .01, `${place.name}, ${way}: from ${h} up, tilted ${tilt}, to ${X.h}, ${X.tilt}`)
  }
})

test("zooming out at the top never leaves the eye past straight above the island, and the view never jumps", () => {
  for (const place of TOPS.filter((p) => p.zoom === 1)) {
    const { X } = above(place)
    X.goal.z = .3
    for (let i = 0, was = X.tilt; i < 300; i++) {
      X.step(1 / 60)
      const ahead = Math.cos(X.turn) * (TREE.z - X.z) - Math.sin(X.turn) * (TREE.x - X.x)
      assert.ok(X.tilt >= 1.72 - 1e-9 || ahead > -1e-6, `${place.name}: ${-ahead} past it`)
      assert.ok(Math.abs(X.tilt - was) < .03, `${place.name}: the tilt jumps from ${was} to ${X.tilt}`)
      was = X.tilt
    }
    assert.ok(X.tilt < 1.72 && X.goal.over - X.tilt < 1e-3, `${place.name}: ${X.tilt}, asked for ${X.goal.over}`)
  }
})

test("looking at the sky, a drag up comes back down out of it before it climbs", () => {
  const { X, send, settle } = page("?look=.3")
  send("pointerdown", { pointerId: 1, clientX: 600, clientY: 700 })
  send("pointermove", { pointerId: 1, clientX: 600, clientY: 600, timeStamp: 1000 }); settle()
  assert.ok(X.goal.look > 0 && X.goal.look < 0.3 && X.goal.over === 0 && X.goal.h === 1, JSON.stringify(X.goal))
  send("pointermove", { pointerId: 1, clientX: 600, clientY: 100, timeStamp: 2000 }); settle()
  assert.ok(X.goal.look === 0 && X.goal.over > 0, JSON.stringify(X.goal))
})

test("looking at the sky, down alone leaves it and goes on into the sea, by a drag, a swipe or the key", () => {
  const ways = {
    drag: (send, i) => { send("pointerdown", { pointerId: 1, clientX: 600, clientY: 100 }); send("pointermove", { pointerId: 1, clientX: 600, clientY: 160, timeStamp: i * 500 }); send("pointercancel", { pointerId: 1 }) },
    swipe: (send, i) => send("wheel", { deltaX: 0, deltaY: -60, wheelDeltaY: 180, timeStamp: i * 500 }),
    key: (send) => send("keydown", { key: "ArrowDown" }),
  }
  for (const [name, down] of Object.entries(ways)) {
    const { X, send, settle } = page("?look=.3"); seaToDive()
    let last = X.goal.look, h = 1
    for (let i = 1; i <= 80 && X.goal.h > -1; i++) {
      down(send, i); settle()
      assert.ok(X.goal.look <= last && X.goal.over === 0 && X.h <= h, `${name} ${i}: ${JSON.stringify(X.goal)}`)
      last = X.goal.look; h = X.h
    }
    assert.ok(X.goal.look === 0 && X.goal.h <= -1, `${name} never reaches the water: ${JSON.stringify(X.goal)}`)
  }
})

test("pointAt finds any point of the scene in the frame as the shaders draw it: level, turned, tilted over the island, under water; null behind us", () => {
  for (const search of ["", "?turn=120", "?over=60", "?turn=-75&over=35", "?rise=-1.2", "?rise=-2&turn=200"]) {
    const { X, settle } = page(search); settle()
    let seen = 0
    for (const p of [TREE, { x: -3.9, y: 0, z: 9.7 }, { x: 1.2, y: -2.4, z: 6.1 }, { x: -8.7, y: -3.1, z: 14.6 }, { x: 2.6, y: -4.9, z: 3.6 }]) {
      const c = Math.cos(X.turn), s = Math.sin(X.turn), ahead = (c * (p.z - X.z) - s * (p.x - X.x)) * Math.cos(X.tilt) - (p.y - X.h) * Math.sin(X.tilt)
      const at = X.pointAt(p.x, p.y, p.z)
      if (ahead < 0.2) { assert.equal(at, null, `${search}: a point behind us has no place in the frame`); continue }
      const want = inFrame(X, p); seen++
      assert.ok(Math.abs(at[0] - want[0]) < 1e-9 && Math.abs(at[1] - want[1]) < 1e-9, `${search}: (${p.x}, ${p.y}, ${p.z}) is at ${at}, the shaders put it at ${want}`)
      assert.ok(Math.abs(at[2] - ahead) < 1e-9, "and it says how far ahead the point is")
      if (p.y === 0) { const f = X.frameAt(p.x, p.z); assert.ok(Math.abs(f[0] - at[0]) < 1e-9 && Math.abs(f[1] - at[1]) < 1e-9, "on the water it agrees with frameAt") }
    }
    assert.ok(seen >= 2, `${search}: points were in view`)
  }
  const { X, settle } = page(""); settle()
  assert.equal(X.pointAt(X.x, 0, X.z - 5), null, "behind us: null")
})
