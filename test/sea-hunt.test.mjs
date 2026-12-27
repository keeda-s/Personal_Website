// The shark's hunt (public/island/sea-hunt.js), run without a browser on a seeded school: it goes round the school,
// charges one fish, misses or swallows it whole, comes round again and leaves. keeda: "when the sharks actually eat
// the fish, they're not really eating it."
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

function hunt(seed, must) {
  let s = seed >>> 0;
  const random = Math.random;
  Math.random = () => (s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296;
  const window = {};
  new Function("window", readFileSync(new URL("../public/island/sea-hunt.js", import.meta.url), "utf8"))(window);
  const H = window.SEAHUNT, rand = (a, b) => a + Math.random() * (b - a);
  const school = { side: 1, cx: 0.5, cz: 3 }, fish = [];
  for (let i = 0; i < 40; i++) fish.push({ id: i, x: school.cx + rand(-0.5, 0.5), z: school.cz + rand(-0.3, 0.3), vx: 0.3, vz: 0, ph: 0, kind: "fish" });
  const shark = H.start(0, school, () => 5, must), log = [], frames = [];
  const on = { catch: (sh, f) => log.push(["catch", now, f.id]), miss: (sh, f) => log.push(["miss", now, f.id]), swallow: (sh, f) => log.push(["swallow", now, f.id]) };
  let now = 0;
  for (; now < 70 && !(shark.mode === "leave" && Math.abs(shark.x) > 8); now += 0.02) {
    // the school as the page moves it, in small: together, away from the shark, never faster than a frightened fish
    let mx = 0, mz = 0; for (const f of fish) { mx += f.x; mz += f.z; } mx /= fish.length || 1; mz /= fish.length || 1;
    for (const f of fish) {
      let fx = (mx - f.x) * 1.2 + (school.cx - f.x) * 0.3, fz = (mz - f.z) * 1.2 + (school.cz - f.z) * 0.3;
      const dx = f.x - shark.x, dz = f.z - shark.z, d = Math.hypot(dx, dz), fear = Math.max(0, (1.6 - d) / 1.6);
      fx += (dx / (d + 0.05)) * 14 * fear; fz += (dz / (d + 0.05)) * 14 * fear;
      f.vx += fx * 0.02; f.vz += fz * 0.02;
      const sp = Math.hypot(f.vx, f.vz), max = 0.55 + fear * 2.6; if (sp > max) { f.vx *= max / sp; f.vz *= max / sp; }
      f.x += f.vx * 0.02; f.z += f.vz * 0.02;
    }
    const before = fish.length;
    H.step(shark, fish, [mx, mz], 0.02, now, on);
    shark.x += shark.vx * 0.02; shark.z = Math.max(1.6, Math.min(4.4, shark.z + shark.vz * 0.02));
    const [hx, hz, ux, uz] = H.head(shark), m = shark.meal;
    frames.push({ now, mode: shark.mode, speed: Math.hypot(shark.vx, shark.vz), n: fish.length, took: before - fish.length, jaw: shark.jaw,
      meal: m ? { id: m.f.id, ahead: (m.f.x - hx) * ux + (m.f.z - hz) * uz, off: Math.hypot(m.f.x - hx, m.f.z - hz), scale: m.f.scale } : null });
  }
  Math.random = random;
  return { H, shark, fish, log, frames, now };
}

test("a hunt: the shark goes round the school, then charges at well over twice its cruising speed, and every hunt has a strike", () => {
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const { H, shark, log, frames } = hunt(seed);
    const modes = frames.map((f) => f.mode).filter((m, i, a) => m !== a[i - 1]);
    assert.equal(modes[0], "stalk", "it comes in and goes round first");
    assert.ok(modes.includes("charge") && modes[modes.length - 1] === "leave", `seed ${seed}: it charges, and in the end it leaves (${modes.join(" ")})`);
    const first = frames.findIndex((f) => f.mode === "charge"), round = frames.slice(0, first).filter((f) => f.speed < H.CRUISE * 1.4).length * 0.02;
    assert.ok(round > 2.5, `seed ${seed}: it is round the school ${round.toFixed(1)} s before the first charge, not straight in`);
    const top = Math.max(...frames.filter((f) => f.mode === "charge").map((f) => f.speed));
    assert.ok(top > H.CRUISE * 2.5, `seed ${seed}: the charge reaches only ${top.toFixed(2)}, against a cruise of ${H.CRUISE}`);
    assert.ok(shark.passes >= 1 && shark.passes <= 3, `seed ${seed}: one to three passes, not ${shark.passes}`);
    assert.equal(log.filter((l) => l[0] !== "swallow").length, shark.passes, `seed ${seed}: every pass ends in a catch or a miss the page hears of`);
    assert.ok(frames.some((f) => f.jaw > 0.9), "its mouth opens as it closes on the fish");
  }
});

test("a catch takes one fish out of the school and it goes down head first into the mouth, gone in under half a second; a miss takes none", () => {
  let catches = 0, misses = 0;
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
    const { H, shark, fish, log, frames } = hunt(seed);
    const took = frames.reduce((a, f) => a + f.took, 0), caught = log.filter((l) => l[0] === "catch");
    catches += caught.length; misses += log.filter((l) => l[0] === "miss").length;
    assert.equal(took, caught.length, `seed ${seed}: only a catch takes a fish`);
    assert.equal(fish.length, 40 - caught.length, `seed ${seed}: and each takes exactly one`);
    assert.equal(shark.caught, caught.length);
    for (const [, t, id] of caught) {
      const sw = log.find((l) => l[0] === "swallow" && l[2] === id);
      assert.ok(sw && sw[1] - t <= H.GULP + 0.05 && sw[1] - t > 0.25, `seed ${seed}: fish ${id} is swallowed ${sw ? (sw[1] - t).toFixed(2) : "never"} s after it is taken`);
      const held = frames.filter((f) => f.meal && f.meal.id === id);
      assert.ok(held.length > 10, "it is seen in the mouth on the way down");
      for (const f of held) assert.ok(f.meal.off < 0.45, `seed ${seed}: in the mouth the fish is at the snout, not ${f.meal.off.toFixed(2)} from it`);
      for (let i = 1; i < held.length; i++) assert.ok(held[i].meal.scale <= held[i - 1].meal.scale + 1e-9, "the jaws close over it: it never grows back");
      const last = held[held.length - 1].meal;
      assert.ok(last.ahead < -0.15 && last.scale < 0.3, `seed ${seed}: at the end it is behind the snout, inside the head (${last.ahead.toFixed(2)}), and all but gone (${last.scale.toFixed(2)})`);
      assert.ok(!fish.some((f) => f.id === id), "and it does not come back to the school");
    }
  }
  assert.ok(catches >= 5 && misses >= 5, `over twelve hunts there are catches (${catches}) and misses (${misses}) both`);
});

test("asked for a catch (the page's Catch button, ?catch), the hunt always ends with one", () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) { const { shark, log } = hunt(seed, true); assert.ok(shark.caught >= 1 && log.some((l) => l[0] === "swallow"), `seed ${seed}: it caught and swallowed a fish`); }
});
