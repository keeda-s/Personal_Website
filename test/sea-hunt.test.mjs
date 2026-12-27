// The shark's hunt (public/island/sea-hunt.js), run without a browser on a seeded school: it goes round the school,
// charges one fish, misses or swallows it whole, comes round again and leaves. keeda: "when the sharks actually eat
// the fish, they're not really eating it."
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// How a held fish lies, by the page's own rule for drawing one (index.html, the fish's vertex shader:
// p = POS.xy + h * (.5 - s) * len, h its velocity made unit, s = 0 at the nose): its head is half a length
// along its velocity from its middle, its tail half a length the other way. `into`: how far each is down
// the shark's throat, measured from the snout straight back along the shark.
function lie(f, hx, hz, ux, uz) {
  const v = Math.hypot(f.vx, f.vz) || 1, h = [f.vx / v, f.vz / v], half = f.len * (f.scale || 1) * 0.5;
  const into = (x, z) => -((x - hx) * ux + (z - hz) * uz);
  return { facing: -(h[0] * ux + h[1] * uz), headIn: into(f.x + h[0] * half, f.z + h[1] * half), tailIn: into(f.x - h[0] * half, f.z - h[1] * half) };
}

function hunt(seed, must) {
  let s = seed >>> 0;
  const random = Math.random;
  Math.random = () => (s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296;
  const window = {};
  new Function("window", readFileSync(new URL("../public/island/sea-hunt.js", import.meta.url), "utf8"))(window);
  const H = window.SEAHUNT, rand = (a, b) => a + Math.random() * (b - a);
  const school = { side: 1, cx: 0.5, cz: 3 }, fish = [];
  for (let i = 0; i < 40; i++) fish.push({ id: i, x: school.cx + rand(-0.5, 0.5), z: school.cz + rand(-0.3, 0.3), vx: 0.3, vz: 0, ph: 0, len: 0.24, kind: "fish" });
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
      meal: m ? { id: m.f.id, ahead: (m.f.x - hx) * ux + (m.f.z - hz) * uz, off: Math.hypot(m.f.x - hx, m.f.z - hz), scale: m.f.scale, u: (now - m.t0) / H.GULP, ...lie(m.f, hx, hz, ux, uz) } : null });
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


test("the caught fish goes down head first: its head, as the page draws it, leads its tail into the shark", () => {
  let seen = 0;
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) for (const must of [false, true]) {
    const { frames } = hunt(seed, must);
    for (const f of frames) {
      if (!f.meal || f.meal.u < 0.4) continue;                       // the first third of the gulp is the turn
      seen++;
      assert.ok(f.meal.facing > 0.9, `seed ${seed}: ${(f.meal.u * 100).toFixed(0)}% down, the fish faces ${f.meal.facing.toFixed(2)} along the way in (1 = head first, -1 = tail first)`);
      assert.ok(f.meal.headIn > f.meal.tailIn, `seed ${seed}: its head (${f.meal.headIn.toFixed(3)} in) is ahead of its tail (${f.meal.tailIn.toFixed(3)} in)`);
    }
  }
  assert.ok(seen > 100, "fish were seen going down");
});

test("asked for a catch, the last thing the hunt does is swallow a fish, never miss one", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const { log, shark } = hunt(seed, true);
    assert.equal(log[log.length - 1][0], "swallow", `seed ${seed}: it ended on a ${log.length ? log[log.length - 1][0] : "nothing"} (${log.map((l) => l[0]).join(" ")})`);
    assert.equal(log.filter((l) => l[0] !== "swallow").pop()[0], "catch", `seed ${seed}: its last pass was a catch`);
    assert.ok(shark.passes <= 4, `seed ${seed}: in at most four passes, not ${shark.passes}`);
  }
});

// The page's own school and shark (index.html: startSchool, startShark, schedule, stepSea as far as the whale),
// cut out of the page and run on a seeded generator with the real sea-hunt.js.
function page(seed, small) {
  let s = seed >>> 0;
  const random = Math.random;
  Math.random = () => (s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296;
  const html = readFileSync(new URL("../public/island/index.html", import.meta.url), "utf8");
  const cut = (from, to) => { const a = html.indexOf(from), b = html.indexOf(to, a); assert.ok(a >= 0 && b > a, `the page still has "${from}"`); return html.slice(a, b); };
  const code = cut("const fish = [];\nconst school", "let whale = null;") + "let whale = null; const dolphins = [], startWhale = () => {}, startDolphins = () => {};\n" +
    cut("let nextSchool = 4", "function stepSea") + cut("function stepSea(dt, now) {", "  if (whale) {") + "}\n" +
    "return { fish, school, startSchool, startShark, stepSea, shark: () => shark, tick: (t) => { clock = t; } };";
  const window = {};
  new Function("window", readFileSync(new URL("../public/island/sea-hunt.js", import.meta.url), "utf8"))(window);
  const log = [], H = window.SEAHUNT, step = H.step;
  H.step = (sh, fish, mid, dt, now, on) => step(sh, fish, mid, dt, now, {
    catch: (a, f) => { log.push("catch"); on.catch(a, f); }, miss: (a, f) => { log.push("miss"); on.miss(a, f); }, swallow: (a, f) => { log.push("swallow"); on.swallow(a, f); } });
  const P = new Function("SEAHUNT", "rand", "halfWidth", "small", "drops", "MAX_DROPS", "spawn", "REEF", "let clock = 0, nightNow = 0;\n" + code)(
    H, (a, b) => a + Math.random() * (b - a), () => 5, small, [], 40, () => {}, null);
  return { P, log, done: () => { Math.random = random; } };
}

test("in the page, Catch pressed as the school is about to leave: the school stays, the shark makes its passes and ends on a fish swallowed", () => {
  for (const small of [false, true]) for (const seed of [1, 2, 3, 4, 5, 6]) {
    const { P, log, done } = page(seed, small), dt = 1 / 60, who = `${small ? "small screen" : "desktop"}, seed ${seed}`;
    let now = 0;
    P.startSchool(0, true);
    for (; now < P.school.until - 2; now += dt) { P.tick(now); P.stepSea(dt, now); }
    P.startShark(now, true);
    const from = now; let sh = P.shark(), passes = 0, gone = 0;
    for (; P.shark() && now < from + 120; now += dt) {
      P.tick(now); P.stepSea(dt, now); sh = P.shark() || sh; passes = sh.passes;
      if (sh.mode !== "leave" && !gone && (!P.school.active || P.school.leaving)) gone = now - from;
    }
    done();
    assert.ok(!gone, `${who}: the school left ${gone.toFixed(1)} s into the hunt`);
    assert.ok(!P.shark(), `${who}: the shark has gone within two minutes`);
    assert.ok(passes >= 1 && sh.caught >= 1, `${who}: ${passes} passes, ${sh.caught} caught`);
    assert.equal(log[log.length - 1], "swallow", `${who}: it ended on a ${log[log.length - 1] || "nothing"} (${log.join(" ")})`);
    assert.equal(log.filter((l) => l !== "swallow").pop(), "catch", `${who}: its last pass was a catch`);
  }
});

test("in the page, a school already on its way out when the shark is called turns back for the hunt, and leaves after it", () => {
  for (const seed of [1, 2, 3]) {
    const { P, done } = page(seed, false), dt = 1 / 60;
    let now = 0;
    P.startSchool(0, true);
    for (; !P.school.leaving; now += dt) { P.tick(now); P.stepSea(dt, now); }
    for (let i = 0; i < 120; i++, now += dt) { P.tick(now); P.stepSea(dt, now); }
    P.startShark(now, false);
    assert.ok(P.school.active && !P.school.leaving && Math.abs(P.school.tx) <= 3, `seed ${seed}: the school is called back into view`);
    for (; P.shark() && P.shark().mode !== "leave"; now += dt) { P.tick(now); P.stepSea(dt, now); assert.ok(P.school.active && !P.school.leaving, `seed ${seed}: it stays while the shark hunts`); }
    assert.ok(P.shark().passes >= 1, `seed ${seed}: the shark made a pass`);
    const end = now + 200; for (; P.school.active && now < end; now += dt) { P.tick(now); P.stepSea(dt, now); }
    done();
    assert.ok(!P.school.active, `seed ${seed}: once the hunt is over the school does leave`);
  }
});
