// The shark's hunt: how a reef shark really takes a fish out of a school. window.SEAHUNT, used by index.html,
// which keeps the school, draws everything and makes the splashes; here is only what the shark does and when.
//
// It does not swim into the school and come out with a fish in its mouth. It comes in and goes round the school
// (stalk), and the school draws together into a ball in front of it. Then it picks one fish on the near side and
// charges, three or four times its cruising speed. The fish it is after breaks away at the last moment: sometimes
// it gets clear and the jaws shut on water, and the shark runs on through the opened school. Sometimes it does
// not: the fish goes head first into the mouth and is gone in under half a second, swallowed whole, with a shake
// of the head and a few scales left in the water. Then the shark comes round again, two or three passes in all,
// and leaves. Every hunt has at least one real strike.
//
// The hunt also holds the school: while the shark is hunting, the school does not leave (SEAHUNT.keep), so a hunt
// that starts as the school was about to go still gets its passes. A hunt that was asked to catch (must) ends on
// a fish swallowed, never on a miss.
//
// The page calls SEAHUNT.start to get a shark and SEAHUNT.step once a frame. What happens on the way is told
// through `on`: on.miss(shark, fish), on.catch(shark, fish), on.swallow(shark, fish), so the page can splash,
// scatter scales and burst the school. Everything is in the sea's own units and uses Math.random only.
(function () {
  "use strict";
  const rand = (a, b) => a + Math.random() * (b - a), clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const CRUISE = 1.3, CHARGE = 4.4, REACH = 0.2, GULP = 0.42;
  const H = (window.SEAHUNT = { CRUISE, CHARGE, GULP });

  // a shark, off the side of the picture the school is not on. must: this hunt ends with a catch (the page's "catch" button)
  H.start = function (now, school, halfWidth, must) {
    const side = -school.side, z = school.cz + rand(-0.6, 0.6);
    const s = { x: side * (halfWidth(z) + 2), z, vx: -side * 1.2, vz: 0, ph: 0, len: 1.35, mode: "stalk", until: now + (must ? 90 : 45), must: !!must,
      turn: Math.random() < 0.5 ? 1 : -1, an: 0, near: 0, passes: 0, caught: 0, most: 2 + (Math.random() < 0.4 ? 1 : 0), prey: null, meal: null, jaw: 0, last: "" };
    H.keep(s, school, now, halfWidth);
    return s;
  };
  // The school stays for the hunt. Called by the page every frame before it decides whether the school leaves:
  // while the shark hunts, a school on its way out turns back into view and its time to go is put off.
  H.keep = function (s, school, now, halfWidth) {
    if (!s || s.mode === "leave") return false;
    if (school.leaving) {
      const w = halfWidth(3) * 0.6;
      school.leaving = false; school.tx = clamp(school.cx, -w, w); school.tz = clamp(school.cz, 1.7, 3.8);
    }
    school.until = Math.max(school.until || 0, now + 8);
    return true;
  };
  // where its snout is
  const head = (s) => { const v = Math.hypot(s.vx, s.vz) || 1; return [s.x + (s.vx / v) * s.len * 0.5, s.z + (s.vz / v) * s.len * 0.5, s.vx / v, s.vz / v]; };
  H.head = head;
  const steer = (s, tx, tz, speed, quick, dt) => {
    const dx = tx - s.x, dz = tz - s.z, d = Math.hypot(dx, dz) + 1e-4, k = Math.min(1, dt * quick);
    s.vx += ((dx / d) * speed - s.vx) * k; s.vz += ((dz / d) * speed - s.vz) * k;
  };

  // one frame. fish: the school (objects with x, z, vx, vz); mid: its middle [x, z]. Returns nothing; the shark's
  // mode says where it is: stalk, charge, through (running on after a strike), leave.
  H.step = function (s, fish, mid, dt, now, on) {
    on = on || {};
    s.jaw = Math.max(0, s.jaw - dt * 3);
    if (s.meal) gulp(s, dt, now, on);
    if (s.mode !== "leave" && (!fish.length || now > s.until)) s.mode = "leave";
    if (s.mode === "stalk") {
      const d = Math.hypot(mid[0] - s.x, mid[1] - s.z);
      if (d > 3.2 && !s.near) steer(s, mid[0], mid[1], CRUISE * 1.25, 1.6, dt);         // still coming in
      else {
        if (!s.near) { s.near = now; s.an = Math.atan2(s.z - mid[1], s.x - mid[0]); s.go = now + (s.passes ? rand(1.8, 3.4) : rand(3, 5.5)); }
        s.an += s.turn * dt * 0.62;                                                      // round the school, a body length and a half off
        steer(s, mid[0] + Math.cos(s.an) * 2.3, mid[1] + Math.sin(s.an) * 1.3, CRUISE, 2.2, dt);
        if (now > s.go && d > 1.5) {                                                    // from far enough off that the rush is seen
          // the one it goes for: a fish in the heart of the ball, so the rush goes right through the school and opens it
          let best = 1e9; s.prey = null;
          for (const f of fish) { const e = Math.hypot(f.x - mid[0], f.z - mid[1]); if (e < best) { best = e; s.prey = f; } }
          if (s.prey) { s.mode = "charge"; s.since = now; s.passes++; s.will = s.must ? s.passes >= s.most || Math.random() < 0.5 : Math.random() < 0.55; }      // asked for a catch: the last pass is one
        }
      }
    } else if (s.mode === "charge") {
      const f = s.prey, [hx, hz, ux, uz] = head(s);
      if (!f || fish.indexOf(f) < 0) { s.mode = "through"; s.since = now; }
      else {
        const lead = 0.12, tx = f.x + f.vx * lead, tz = f.z + f.vz * lead, d = Math.hypot(f.x - hx, f.z - hz);
        steer(s, tx - ux * s.len * 0.5, tz - uz * s.len * 0.5, CHARGE, 6.5, dt);
        if (d < 0.75) s.jaw = 1;                                                        // the mouth opens as it closes on the fish
        if (d < 0.45 && !s.will && !f.dodged) {                                           // this one gets away: a hard break to one side, at the last moment
          const side = Math.random() < 0.5 ? 1 : -1; f.vx += -uz * side * 3.4 + ux * 1.2; f.vz += ux * side * 3.4 + uz * 1.2; f.dodged = now;
        }
        const reach = REACH + (s.will ? Math.min(0.2, Math.max(0, now - s.since - 1.2) * 0.4) : 0);     // a fish it will take: it lunges the last of the way
        if (d < reach && s.will) {
          const i = fish.indexOf(f); fish.splice(i, 1);
          // how the fish lies as it is taken, as an angle from the way into the mouth (straight back along the shark)
          const fv = Math.hypot(f.vx, f.vz) || 1, turn = Math.atan2((f.vz / fv) * -ux - (f.vx / fv) * -uz, (f.vx / fv) * -ux + (f.vz / fv) * -uz);
          f.scale = 1; s.meal = { f, t0: now, from: [f.x - hx, f.z - hz], turn }; s.caught++; s.shake = 0.9; s.mode = "through"; s.since = now; s.last = "catch";
          if (on.catch) on.catch(s, f);
        } else if ((d < REACH * 1.6 && !s.will) || (f.dodged && now - f.dodged > 0.35) || now - s.since > (s.will ? 6 : 2.4)) {
          s.mode = "through"; s.since = now; s.shake = 0.35; f.dodged = 0; s.last = "miss";
          if (on.miss) on.miss(s, f);
        }
      }
    } else if (s.mode === "through") {
      // on through the school on its own way, slowing; then round again, or off
      const v = Math.hypot(s.vx, s.vz) || 1, want = Math.max(CRUISE, CHARGE - (now - s.since) * 3.2);
      s.vx *= want / v > 1 ? 1 : 1 - Math.min(1, dt * 2.2) * (1 - want / v); s.vz *= want / v > 1 ? 1 : 1 - Math.min(1, dt * 2.2) * (1 - want / v);
      if (now - s.since > 1.3 && !s.meal) {
        const done = s.passes >= s.most || s.caught >= 2 || fish.length < 5;
        if (done && !(s.must && s.last !== "catch" && fish.length)) s.mode = "leave";      // asked for a catch, it does not go on a miss
        else { s.mode = "stalk"; s.near = 0; s.turn = -s.turn; }
      }
    } else {
      const dir = Math.sign(s.vx) || 1, cruise = s.caught ? 0.9 : 1.4;                    // fed, it goes off slowly
      s.vx += (dir * cruise - s.vx) * Math.min(1, dt * 0.8); s.vz *= 1 - Math.min(1, dt);
    }
  };

  // The fish in its mouth. Taken by the middle or the tail as it came, it is turned head first and goes down:
  // from the snout back into the head in GULP seconds, struggling, smaller as the jaws close over it, and gone.
  // Where it is and which way it faces both come from one line: the way in, from the snout straight back along
  // the shark. The page draws a fish with its head toward its velocity, so head first means velocity along the way in.
  H.mouth = (s) => { const [hx, hz, ux, uz] = head(s); return [hx, hz, -ux, -uz]; };
  function gulp(s, dt, now, on) {
    const m = s.meal, f = m.f, [hx, hz, ix, iz] = H.mouth(s), u = clamp((now - m.t0) / GULP, 0, 1), e = u * u * (3 - 2 * u);
    const back = s.len * (0.02 + 0.2 * e);                                               // how far in from the snout: into the head
    f.x = hx + ix * back + m.from[0] * (1 - e) * 0.6; f.z = hz + iz * back + m.from[1] * (1 - e) * 0.6;
    const q = clamp(u / 0.3, 0, 1), over = m.turn * (1 - q * q * (3 - 2 * q));            // turned head first in the first third
    const wr = over + Math.sin(now * 31) * 0.35 * (1 - e);                                // and it fights
    f.vx = ix * Math.cos(wr) - iz * Math.sin(wr); f.vz = iz * Math.cos(wr) + ix * Math.sin(wr);
    f.ph = (f.ph || 0) + dt * 24; f.depth = (s.depth === undefined ? -0.2 : s.depth) - 0.02;
    f.scale = 1 - 0.85 * e; s.jaw = Math.max(s.jaw, 1 - e);
    if (u >= 1) { s.meal = null; s.shake = Math.max(s.shake || 0, 0.7); if (on.swallow) on.swallow(s, f); }
  }
})();
