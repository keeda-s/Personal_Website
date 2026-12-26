/* Sky events: things worth knowing about, shown live in the scene's sky.
 *
 * Reads sky-events.json (written daily by the scout; the file is the contract, see scout/README.md)
 * and turns each event that is on right now into a coded effect, with a short glass blurb on hover.
 *
 * Self-contained, so either island (painted 2D or the 3D rebuild) can use it:
 *   SKYEVENTS.mount(parent, before)   // optional; by default its canvas goes right after #stars
 *   SKYEVENTS.frame({ dt, night, storm, sky: { x, y, w, h } })   // once per frame; sky is the open sky in CSS px
 *   SKYEVENTS.load(url)               // optional; loads sky-events.json next to this file by default
 *   SKYEVENTS.demo("meteor-shower")   // preview: show a kind now, whatever the file says
 *
 *   SKYEVENTS.event("supermoon")      // the event of that kind that is on right now, or null, for looks the host draws itself
 *   SKYEVENTS.event("conjunction", "moon")   // the same, only if the Moon is one of the event's `bodies`
 *   SKYEVENTS.paintPlanet(canvas, "mars")    // a planet's light, for the host's own moon to wear: the same picture as here
 *
 * sky.isle is optional: [x0, x1] of the island at the horizon in CSS px, so a launch pad can stand beside it.
 *
 * moon is optional too: [x, y, r], so the moon and an event beside it never both answer one tap (see at).
 * above is optional too: (x, y) => whether that point of the screen shows sky at all. Where it says no (under water), nothing
 * answers, and an open card closes. Without it every point does.
 * ahead is optional too: false while the visitor has walked around or zoomed, so a look that found its place from the front keeps it.
 * Kinds drawn so far: "meteor-shower", "launch", "rollout" (a rocket on its pad that has not flown), "advance" (a big step for people: a hot-air balloon, by day too), "spacecraft" (news from a craft already in space), "planets" (one to three planets at their best, named in the event's `bodies`; a "conjunction" of two planets wears it too), "fireworks" (far off over the sea, for the turn of the year), and "supermoon" and a "conjunction" with the Moon, which the host draws on its own moon. Any other kind shows as a faint glint you can hover, in the clear place nearest to where the scout put it, so the
 * scout can add new kinds before they get their own look.
 * URL switches: ?skyevent=meteor-shower (or launch, rollout, advance, spacecraft, planets, fireworks) forces a demo, ?noskyevents turns it off.
 */
(() => {
  "use strict";
  const params = new URLSearchParams(location.search);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const here = (document.currentScript && document.currentScript.src) || location.href;
  const DPR = () => Math.min(2, devicePixelRatio || 1);
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  const S = { events: [], live: [], canvas: null, ctx: null, back: null, backCtx: null, card: null, ring: null, sky: { x: 0, y: 0, w: innerWidth, h: innerHeight * .6 },
    vis: 0, open: 0, hover: null, pinned: null, pointer: null, above: null, ahead: true, off: params.has("noskyevents") };

  // ---------- styles: the same glass as the island's moon card ----------
  const css = `
  .skyev-canvas { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 4; pointer-events: none; mix-blend-mode: screen; }
  .stage canvas.skyev-back { position: absolute; right: auto; bottom: auto; transform-origin: 0 0; pointer-events: none; }
  .skyev-ring { position: absolute; z-index: 4; width: 84px; height: 84px; margin: -42px 0 0 -42px; border-radius: 50%; pointer-events: none;
    opacity: 0; transform: scale(.82); transition: opacity .3s ease, transform .3s ease;
    background: radial-gradient(circle, rgba(220,234,255,.16), transparent 64%); box-shadow: 0 0 0 1px rgba(224,238,255,.22) inset; }
  .skyev-ring.on { opacity: 1; transform: none; }
  .skyev-card { position: absolute; z-index: 7; width: 252px; box-sizing: border-box; padding: 13px 16px 12px; border-radius: 16px;
    color: #fff; font-size: 13px; line-height: 1.45; pointer-events: none;
    background: rgba(12,18,32,.36); backdrop-filter: blur(16px) saturate(1.2); -webkit-backdrop-filter: blur(16px) saturate(1.2);
    border: 1px solid rgba(255,255,255,.16); box-shadow: 0 12px 40px rgba(0,0,0,.25);
    opacity: 0; transform: scale(1.04); filter: blur(6px); transition: opacity .7s ease, transform .7s ease, filter .7s ease; }
  .skyev-card.open { opacity: 1; transform: none; filter: none; transition: opacity .25s, transform .25s, filter .25s; }
  .skyev-card h3 { margin: 0 0 4px; font-size: 15px; font-weight: 600; }
  .skyev-card p { margin: 0; opacity: .88; }
  .skyev-card .when { margin-top: 7px; font-size: 12px; opacity: .6; }
  @media (max-width: 640px) { .skyev-card { width: min(252px, calc(100vw - 32px)); } }`;

  function mount(parent, before) {
    if (S.canvas) return;
    const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
    const stars = document.getElementById("stars");
    parent = parent || (stars && stars.parentNode) || document.body;
    before = before !== undefined ? before : (stars ? stars.nextSibling : null);
    S.canvas = document.createElement("canvas"); S.canvas.className = "skyev-canvas"; S.canvas.setAttribute("aria-hidden", "true");
    parent.insertBefore(S.canvas, before);
    S.ctx = S.canvas.getContext("2d");
    const world = document.getElementById("world");      // things far away go behind the island: under the canvas that paints it and the sea
    if (world) {
      S.back = document.createElement("canvas"); S.back.className = "skyev-back"; S.back.setAttribute("aria-hidden", "true"); S.back.style.display = "none";
      world.parentNode.insertBefore(S.back, world); S.backCtx = S.back.getContext("2d");
    }
    S.ring = document.createElement("div"); S.ring.className = "skyev-ring"; parent.appendChild(S.ring);
    S.card = document.createElement("div"); S.card.className = "skyev-card"; S.card.setAttribute("role", "status"); parent.appendChild(S.card);
    const blocked = (e) => e.target.closest && e.target.closest(".pstar, .moon-card, .sheet, .controls, .trainer, button, a");
    addEventListener("pointermove", (e) => { S.pointer = blocked(e) ? null : { x: e.clientX, y: e.clientY, touch: e.pointerType === "touch" }; });
    document.addEventListener("pointerout", (e) => { if (!e.relatedTarget) S.pointer = null; });
    addEventListener("pointerdown", (e) => {     // a tap opens the blurb on phones; a tap anywhere else closes it
      if (blocked(e)) return;
      const hit = hitTest(e.clientX, e.clientY);
      S.pinned = hit && hit !== S.pinned ? hit : null;
    });
  }

  // ---------- the file ----------
  function load(url) {
    if (S.off) return Promise.resolve();
    url = url || new URL("sky-events.json", here).href;
    return fetch(url, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (d && Array.isArray(d.events)) { S.events = d.events.filter(valid); pickLive(); }
    }).catch(() => {});
  }
  const valid = (e) => e && typeof e.id === "string" && typeof e.kind === "string" && typeof e.title === "string" && Date.parse(e.start) && Date.parse(e.end);
  const isOn = (e, now) => now >= Date.parse(e.start) && now <= Date.parse(e.end);
  function pickLive() {
    const now = Date.now(), keep = new Map(S.live.map((l) => [l.ev.id, l]));
    const kinds = new Set();      // one of each kind at a time (the scout lists the best first), three at most
    S.live = S.events.filter((e) => isOn(e, now) && !kinds.has(e.kind) && kinds.add(e.kind)).slice(0, 3)
      .map((ev, i) => keep.get(ev.id) || make(ev, i));
    if (S.pinned && !S.live.includes(S.pinned)) S.pinned = null;      // its card goes with it
  }
  setInterval(pickLive, 60000);
  const has = (ev, body) => Array.isArray(ev.bodies) && ev.bodies.includes(body);
  function event(kind, body) {      // checked against the clock on every call, so a look never outlives its event
    const now = Date.now(), l = S.live.find((x) => x.ev.kind === kind);
    return l && isOn(l.ev, now) && (!body || has(l.ev, body)) ? l.ev : null;
  }

  // ---------- kinds ----------
  // A look belongs to the night unless it says `day: true` here. Drawing, hover, taps and open cards all ask seen(),
  // so a kind can't show by day without answering, or answer without showing.
  const seen = (l) => (l.k.day ? S.open : S.vis);
  // A look that hangs in open sky finds its own clear place there (findBerth) and drifts about it. It says how much room it needs:
  // `box`, its half width and height as parts of its size, `full`, its size where there is room, `sway`, how far it drifts,
  // `moon`, how much it minds being over the moon, and `stone`, the same for being behind the tall stone.
  const SETTLES = {
    behind: true,
    settle(l, at) { l.anchor = [clamp(+at[0], .04, .96), clamp(+at[1], .02, .9)]; l.at = null; l.show = 1; l.look = 0; },
    step(l, dt, vis, sky) {
      const key = skyKey(sky), now = performance.now();
      if (!l.at || l.key !== key) { l.at = findBerth(l, sky); l.key = key; l.next = null; }      // a new screen: no old place to leave from
      else if (!l.next && now - l.look > 1000) {      // something came to where it is (a launch went live, the moon rose): fade over to a clear spot
        l.look = now;
        if (berthCost(this, l.at, keepouts(l, sky), 2)) { const to = findBerth(l, sky); if (Math.hypot(to.x - l.at.x, to.y - l.at.y) > 12) l.next = to; }
      }
      l.show = clamp(l.show + (l.next ? -dt : dt) / 1.2, 0, 1);
      if (l.next && !l.show) { l.at = l.next; l.next = null; }
    },
    near(l, x, y) { return !!l.at && l.show > .3 && Math.hypot(x - this.spot(l)[0], y - this.spot(l)[1]) < Math.max(30, l.at.h * .55); },
    spot(l, sky, still) {      // it drifts a few pixels either way (`sway`); its card belongs to the middle of that
      if (!l.at) return toPx(l.a, sky);
      const t = reduced || still ? 0 : performance.now() / 1000;
      return [l.at.x + this.sway[0] * Math.sin(t * .23), l.at.y + this.sway[1] * Math.sin(t * .31)];
    },
  };
  const KINDS = {
    "meteor-shower": {
      init(l) {
        const r = (l.ev.scene && l.ev.scene.radiant) || [0.84, 0.1];
        l.anchor = [clamp(+r[0], 0.04, 0.96), clamp(+r[1], 0.02, 0.9)];
        l.meteors = []; l.next = 1.2; l.trail = 0;
      },
      // how strong the shower is now: the scout's strength, falling off away from the peak (a day either side)
      level(l) {
        const s = clamp(l.ev.strength == null ? .6 : +l.ev.strength, 0, 1), pk = Date.parse(l.ev.peak);
        if (!pk) return s;
        const h = (Date.now() - pk) / 3.6e6;
        return s * (0.35 + 0.65 * Math.exp(-(h * h) / (2 * 20 * 20)));
      },
      step(l, dt, vis, sky) {
        const lv = this.level(l);
        l.next -= dt;
        if (l.next <= 0 && vis > .05 && !reduced) {
          spawnMeteor(l, sky, lv);
          if (Math.random() < .12 * lv) setTimeout(() => spawnMeteor(l, S.sky, lv), rand(150, 600));   // now and then a pair
          l.next = rand(2.2, 7.5) / (0.45 + lv);     // a few a minute at the peak: enough to notice, never busy
        }
        for (const m of l.meteors) m.t += dt;
        l.meteors = l.meteors.filter((m) => m.t < m.life + 0.6);
        l.trail = Math.max(0, l.trail - dt);
      },
      draw(l, ctx, vis, sky) {
        for (const m of l.meteors) drawMeteor(ctx, m, vis, sky);
        if (reduced) drawGlint(ctx, l, vis, toPx(l.a, sky));    // no streaks with reduced motion; a still point to hover instead
      },
      near(l, x, y, sky) {      // the radiant, or a streak still in the air
        const [ax, ay] = toPx(l.a, sky);
        if (Math.hypot(x - ax, y - ay) < 70) return true;
        for (const m of l.meteors) {
          if (m.t > m.life + .3) continue;
          const [hx, hy] = meteorHead(m, sky), [tx, ty] = toPx(m.from, sky);
          if (segDist(x, y, tx, ty, hx, hy) < 26) return true;
        }
        return false;
      },
    },
    // a rocket stands floodlit on a far pad at the horizon, and now and then one lifts off and arcs away
    launch: {
      behind: true,
      init(l) {
        const a = (l.ev.scene && l.ev.scene.at) || [0.74, 0.2];      // where the climb ends
        l.anchor = [clamp(+a[0], .04, .96), clamp(+a[1], .02, .7)];
        l.since = null; l.t = 0;
      },
      step(l, dt, vis) {
        // timed by the clock, not by frames, so a slow phone sees the same launch; each clear night starts with one
        const now = performance.now() / 1000;
        if (vis < .05) l.since = null; else if (l.since == null) l.since = now;
        l.t = l.since == null ? 0 : (now - l.since) % LAUNCH.every - LAUNCH.wait;      // seconds since liftoff
      },
      draw(l, ctx, vis, sky) { drawLaunch(ctx, l, vis, sky); },
      near(l, x, y, sky) {      // the pad at any time; the rocket and its trail while they are there
        const f = flight(l, sky), [px, py] = this.spot(l, sky, true);
        if (Math.hypot(x - px, y - py) < 46) return true;
        const end = reduced ? 1 : l.t > 0 && l.t < LAUNCH.fly + 5 ? Math.min(1, l.t / LAUNCH.fly) : 0;
        for (let i = 0, a = f.at(0); i < 12 && end; i++) {
          const b = f.at(end * (i + 1) / 12);
          if (segDist(x, y, a[0], a[1], b[0], b[1]) < 26) return true;
          a = b;
        }
        return false;
      },
      spot(l, sky, pad) {      // where the ring goes: on the rocket in flight, otherwise on the pad (just clear of the horizon)
        const f = flight(l, sky), [x, y] = f.at(!pad && !reduced && l.t > 0 && l.t < LAUNCH.fly ? l.t / LAUNCH.fly : 0);
        return [x, Math.min(y, sky.y + sky.h - 43)];
      },
    },
    // a rocket at its pad that has not flown: the launch's pad with the rocket always on it, and no flight anywhere in it
    rollout: {
      behind: true,
      init(l) {
        const a = (l.ev.scene && l.ev.scene.at) || [0.26, 0.2];      // left of the island; a launch stands on the right
        l.anchor = [clamp(+a[0], .04, .96), clamp(+a[1], .02, .7)];
      },
      step() {},
      draw(l, ctx, vis, sky) { drawPad(ctx, this.pad(l, sky), vis, true, performance.now() / 1000); },
      near(l, x, y, sky) { const [px, py] = this.spot(l, sky); return Math.hypot(x - px, y - py) < 46; },
      spot(l, sky) { const f = this.pad(l, sky); return [f.px, f.hz - Math.max(43, f.size * .5)]; },
      // it never flies out from behind the island, so it needs a place in plain sight: where a launch's pad would go, or else
      // the screen's edge on that side, or the other edge. With none clear of both the island and a live launch's pad, the edge farther from the launch
      pad(l, sky) {
        const { px, hz, size } = flight(l, sky), up = S.live.find((o) => o.k === KINDS.launch), taken = up ? flight(up, sky).px : null;
        const isle = sky.isle || [0, 0], edges = [sky.x + 44, sky.x + sky.w - 44];
        if (toPx(l.a, sky)[0] > sky.x + sky.w / 2) edges.reverse();
        const free = (x) => !(x > isle[0] - size / 2 && x < isle[1] + size / 2) && !(up && Math.abs(x - taken) < size * 2.4);
        const last = up && Math.abs(edges[1] - taken) > Math.abs(edges[0] - taken) ? edges[1] : edges[0];
        const x = [px, ...edges].find(free);
        return { px: x === undefined ? last : x, hz, size };
      },
    },
    // a big advance for people is nothing to do with the night: a hot-air balloon hangs in the open sky, and glows after dark
    advance: {
      ...SETTLES, day: true, box: [.37, .5], sway: [5, 4], moon: 10, stone: 0,
      full: (sky) => clamp(Math.min(sky.h * .21, sky.w * .18), 48, 120),
      init(l) { this.settle(l, (l.ev.scene && l.ev.scene.at) || [0.72, 0.56]); },      // where it would like to be; it settles in the nearest clear sky
      draw(l, ctx, vis, sky) { drawBalloon(ctx, l, this.spot(l, sky), vis * l.show); },
    },
    // news from a craft already out in space: one general craft among the stars, a picture of none in particular
    spacecraft: {
      ...SETTLES, box: [.5, .46], sway: [9, 6], moon: 1000, stone: 1,
      full: (sky) => clamp(Math.min(sky.h * .27, sky.w * .25), 72, 132),
      init(l) { this.settle(l, (l.ev.scene && l.ev.scene.at) || [0.36, 0.42]); },
      draw(l, ctx, vis, sky) { drawCraft(ctx, l, this.spot(l, sky), vis * l.show); },
    },
    // planets at their best: one to three steady points, each in its own colour, near each other as one group. Which ones they are
    // comes from `bodies` alone (planetsOf). They stand still: what drifts or flickers would read as a craft or a star
    planets: {
      ...SETTLES, box: [.55, .45], sway: [0, 0], moon: 1000, stone: 1,
      full: (sky, l) => clamp(Math.min(sky.h * .3, sky.w * .28), 84, 130) * (l.bodies.length > 1 ? 1 : .7),
      init(l) { l.bodies = planetsOf(l.ev); this.settle(l, (l.ev.scene && l.ev.scene.at) || [0.64, 0.4]); },
      draw(l, ctx, vis, sky) { drawPlanets(ctx, l, this.spot(l, sky), vis * l.show, sky); },
    },
    // the turn of the year: far-off fireworks low over the sea beside the island. They open in a few places of their own (`sites`),
    // and all that is drawn of one stays in its place, so what answers is those places, also while the sky there is dark
    fireworks: {
      behind: true,
      init(l) {
        const a = (l.ev.scene && l.ev.scene.at) || [0.15, 0.68];      // where they would like to be; they settle in the nearest clear places
        l.anchor = [clamp(+a[0], .04, .96), clamp(+a[1], .02, .9)];
        l.sites = null; l.shells = []; l.next = 0; l.left = 0; l.last = -1; l.look = 0;
      },
      // how full the display is now: now and then before the peak, fullest from a minute or two before it until five after, then fading out
      level(l) {
        const s = clamp(l.ev.strength == null ? .8 : +l.ev.strength, 0, 1), pk = Date.parse(l.ev.peak);
        if (!pk) return s * .45;
        const m = (Date.now() - pk) / 6e4, full = Math.exp(-Math.pow((m < 0 ? m : Math.max(0, m - 5)) / (m < 0 ? 4 : 14), 2));
        return s * (m < 0 ? .22 + .78 * full : .08 + .92 * full);
      },
      step(l, dt, vis, sky) {
        const now = performance.now() / 1000, key = innerWidth + "," + innerHeight;
        if (!l.sites || l.key !== key || (S.ahead && (l.rough || (now - l.look > 1 && !sitesClear(l, sky))))) {
          l.sites = findSites(l, sky); l.key = key; l.rough = !S.ahead;      // found from elsewhere: found again once back in front
        }
        if (now - l.look > 1 || now < l.look) l.look = now;
        l.shells = l.shells.filter((b) => now >= b.up && (b.t == null || (now >= b.t && now - b.t < b.life)));
        if (vis < .05 || reduced) { l.shells = []; l.next = now + .4; l.left = 0; return; }
        if (l.next > now + 60) l.next = now;
        // one shell a frame at most, and the next is timed from now: a frame that took ten seconds sends up one, not all it missed
        if (now >= l.next && l.shells.filter((b) => b.t == null).length < 3) {
          const lv = this.level(l);
          if (!l.left) l.left = 1 + Math.floor(rand(0, 1.2 + 2.4 * lv));      // a few at a time
          l.left--; l.next = now + (l.left ? rand(.65, 1.3) : rand(.75, 1.25) * (1 + 11 * (1 - lv) * (1 - lv)));
          l.last = (l.last + 1 + Math.floor(rand(0, Math.max(1, l.sites.length - 1)))) % l.sites.length;
          l.shells.push(shell(l.sites[l.last], now));
        }
        const due = l.shells.find((b) => b.t == null && now - b.up >= b.rise);
        if (due && mayFlash(now)) due.t = now;
      },
      draw(l, ctx, vis, sky) {
        if (vis < .004) return;
        const now = performance.now() / 1000;
        if (reduced) STILLS.slice(0, l.sites.length).forEach((b, i) => drawBurst(ctx, { ...b, ...l.sites[i] }, b.at, vis, sky));
        else for (const b of l.shells) if (b.t == null) drawShell(ctx, b, now - b.up, vis, sky); else drawBurst(ctx, b, now - b.t, vis, sky);
      },
      near(l, x, y, sky) {
        const on = (p) => { const [sx, sy, r] = sitePx(p, sky); return Math.hypot(x - sx, y - sy) < r; };
        return !!l.sites && (l.sites.slice(0, reduced ? STILLS.length : l.sites.length).some(on) || l.shells.some(on));
      },
      spot(l, sky) {      // the middle of them all; its card goes below
        if (!l.sites) return toPx(l.a, sky);
        const at = l.sites.slice(0, reduced ? STILLS.length : l.sites.length).map((p) => sitePx(p, sky));
        const [x0, x1, y0, y1] = [Math.min(...at.map((p) => p[0] - p[2])), Math.max(...at.map((p) => p[0] + p[2])), Math.min(...at.map((p) => p[1] - p[2])), Math.max(...at.map((p) => p[1] + p[2]))];
        l.at = { h: y1 - y0 };
        return [(x0 + x1) / 2, (y0 + y1) / 2];
      },
    },
  };
  // the scene's own moon is the event: the host asks event("supermoon") or event("conjunction", "moon") each frame, and wears the look and the words itself
  const ON_MOON = { init(l) { l.anchor = [0, 0]; }, step() {}, draw() {}, near: () => false };
  function lookOf(ev) {
    if (ev.kind === "supermoon" || (ev.kind === "conjunction" && has(ev, "moon"))) return ON_MOON;
    if (ev.kind === "planets" || ev.kind === "conjunction") return planetsOf(ev) ? KINDS.planets : GLINT;
    return KINDS[ev.kind] || GLINT;
  }
  const TAP = 34;       // how far from a glint a tap still counts, px
  const GLINT = {       // any kind without a look of its own yet
    init(l) {
      const a = (l.ev.scene && l.ev.scene.at) || [0.2 + 0.25 * l.slot, 0.16 + 0.05 * l.slot];      // where it would like to be; it settles in the nearest clear place
      l.anchor = [clamp(+a[0], .04, .96), clamp(+a[1], .02, .9)];
      l.at = null; l.show = 1; l.look = 0;
    },
    // its place is a share of the sky, like the wish, so it moves with the sky as you walk around or zoom
    step(l, dt, vis, sky) {
      const key = innerWidth + "," + innerHeight, now = performance.now();
      if (!l.at || l.key !== key) { l.at = findClear(l, sky); l.key = key; l.next = null; l.look = now; }
      else if (!l.next && now - l.look > 1000) {      // something came to where it is, or left the place it wanted: fade over
        l.look = now;
        const keep = keepouts(l, sky), home = l.at[0] === l.a[0] && l.at[1] === l.a[1];
        if (!isClear(toPx(l.at, sky), keep) || (!home && isClear(toPx(l.a, sky), keep))) {
          const to = findClear(l, sky), [x0, y0] = toPx(l.at, sky), [x1, y1] = toPx(to, sky);
          if (Math.hypot(x1 - x0, y1 - y0) > 12) l.next = to; else l.at = to;
        }
      }
      l.show = clamp(l.show + (l.next ? -dt : dt) / 1.2, 0, 1);
      if (l.next && !l.show) { l.at = l.next; l.next = null; }
    },
    draw(l, ctx, vis, sky) { drawGlint(ctx, l, vis * l.show, this.spot(l, sky)); },
    near(l, x, y, sky) { const [ax, ay] = this.spot(l, sky); return l.show > .3 && Math.hypot(x - ax, y - ay) < TAP; },
    spot(l, sky) { return toPx(l.at || l.a, sky); },
  };
  function make(ev, slot) { const l = { ev, slot, k: lookOf(ev), t0: performance.now() }; l.k.init(l); l.a = l.anchor; return l; }

  // ---------- meteors ----------
  function spawnMeteor(l, sky, lv) {
    // meteors appear some way from the radiant and run straight away from it
    const ang = rand(0, Math.PI * 2), aspect = sky.w / Math.max(1, sky.h);
    const d0 = rand(0.05, 0.38), dir = [Math.cos(ang) / aspect, Math.sin(ang)];
    const from = [l.a[0] + dir[0] * d0, l.a[1] + dir[1] * d0 * 1.0];
    if (from[0] < -.05 || from[0] > 1.05 || from[1] < -.05 || from[1] > .92) return;
    const big = Math.random() < 0.08 + 0.1 * lv;                 // Geminids throw the odd bright, slow one
    const len = (big ? rand(.16, .28) : rand(.06, .16));         // track length, in sky heights
    l.meteors.push({ from, dir: [Math.cos(ang), Math.sin(ang)], len, t: 0, life: big ? rand(.9, 1.3) : rand(.35, .75),
      w: big ? rand(1.8, 2.6) : rand(1.1, 1.7), b: big ? 1 : rand(.6, .95), warm: Math.random() < .5 });
  }
  const ease = (k) => 1 - Math.pow(1 - k, 1.6);
  function meteorHead(m, sky) {
    const k = ease(Math.min(1, m.t / m.life)), [fx, fy] = toPx(m.from, sky), L = m.len * sky.h;
    return [fx + m.dir[0] * L * k, fy + m.dir[1] * L * k];
  }
  function drawMeteor(ctx, m, vis, sky) {
    const k = Math.min(1, m.t / m.life), [hx, hy] = meteorHead(m, sky), L = m.len * sky.h;
    const tail = L * (0.25 + 0.55 * Math.min(1, k * 2.2)) * (k >= 1 ? Math.max(0, 1 - (m.t - m.life) / 0.25) : 1);
    const fade = (k < .12 ? k / .12 : 1) * (k > .7 ? Math.max(0, 1 - (k - .7) / .3) : 1);
    const a = fade * m.b * Math.sqrt(vis);
    if (a <= 0.003) {
      // the ghost of the trail lingers a moment after the head burns out
      const g = Math.max(0, 1 - (m.t - m.life) / .6) * .18 * m.b * vis;
      if (g > .003) line(ctx, hx - m.dir[0] * L * .5, hy - m.dir[1] * L * .5, hx, hy, m.w * 1.6, `rgba(190,210,255,${g.toFixed(3)})`, "rgba(190,210,255,0)");
      return;
    }
    const tx = hx - m.dir[0] * tail, ty = hy - m.dir[1] * tail;
    const head = m.warm ? "255,246,226" : "236,244,255";
    line(ctx, tx, ty, hx, hy, m.w * 3.2, `rgba(${head},0)`, `rgba(170,200,255,${(a * .18).toFixed(3)})`);   // soft glow
    line(ctx, tx, ty, hx, hy, m.w, `rgba(${head},0)`, `rgba(${head},${a.toFixed(3)})`);                    // the streak
    const r = m.w * 2.6, g = ctx.createRadialGradient(hx, hy, 0, hx, hy, r);
    g.addColorStop(0, `rgba(255,255,255,${a.toFixed(3)})`); g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(hx, hy, r, 0, Math.PI * 2); ctx.fill();
  }
  function line(ctx, x0, y0, x1, y1, w, c0, c1) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, c0); g.addColorStop(1, c1);
    ctx.strokeStyle = g; ctx.lineWidth = w; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  }
  function drawGlint(ctx, l, vis, [x, y]) {
    const t = (performance.now() - l.t0) / 1000;
    const a = vis * (.55 + .25 * Math.sin(t * 1.3 + l.slot)) * (S.hover === l || S.pinned === l ? 1.4 : 1);
    const g = ctx.createRadialGradient(x, y, 0, x, y, 9); g.addColorStop(0, `rgba(255,250,236,${(a * .9).toFixed(3)})`); g.addColorStop(.3, `rgba(220,232,255,${(a * .3).toFixed(3)})`); g.addColorStop(1, "rgba(220,232,255,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(240,246,255,${(a * .35).toFixed(3)})`; ctx.lineWidth = .7; ctx.beginPath();   // a faint four-point sparkle
    ctx.moveTo(x - 7, y); ctx.lineTo(x + 7, y); ctx.moveTo(x, y - 7); ctx.lineTo(x, y + 7); ctx.stroke();
  }

  // ---------- a rocket launch ----------
  const LAUNCH = { wait: 4, fly: 15, every: 75 };      // seconds: on the pad, climbing, from one liftoff to the next
  // the way up: straight off the pad, then leaning over towards the end of the climb. k is time, 0..1
  function flight(l, sky) {
    const [tx, ty] = toPx(l.a, sky), hz = sky.y + sky.h, size = clamp(sky.h / 425, .75, 1.5) * 40;
    const lean = clamp(sky.w * .08, 50, 110), isle = sky.isle || [0, 0], L = sky.x, R = sky.x + sky.w;
    // the pad stands in open sky beside the island, on whichever side is nearer; with no room on either, the rocket comes up from behind it
    const gaps = isle[1] > isle[0] ? [[L + 44, isle[0] - 36], [isle[1] + 36, R - 44]].filter((g) => g[1] >= g[0]) : [[L + 44, R - 44]];
    let px = tx < (L + R) / 2 ? tx + lean : tx - lean, best = Infinity;
    for (const g of gaps) for (const want of [tx - lean, tx + lean]) {
      const x = clamp(want, g[0], g[1]), d = Math.abs(x - want) + (Math.abs(x - tx) < lean / 2 ? lean / 2 : 0);
      if (d < best) { best = d; px = x; }
    }
    const y0 = hz - size * .5, up = (k) => Math.pow(clamp(k, 0, 1), 1.55);
    return { px, hz, size, at: (k) => { const q = up(k); return [px + (tx - px) * Math.pow(q, 1.8), y0 + (ty - y0) * q]; } };
  }
  const puffs = {};
  function puff(col) {      // a soft round of smoke, drawn once per colour
    if (puffs[col]) return puffs[col];
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d"), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, `rgba(${col},.85)`); r.addColorStop(.45, `rgba(${col},.38)`); r.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    return (puffs[col] = c);
  }
  function blob(ctx, col, x, y, r, a) {
    if (a < .004 || r <= 0) return;
    ctx.globalAlpha = Math.min(1, a); ctx.drawImage(puff(col), x - r, y - r, r * 2, r * 2); ctx.globalAlpha = 1;
  }
  const SMOKE = "150,160,186", LIT = "255,176,104", FIRE = "255,136,48", HOT = "255,244,220", THIN = "150,190,255";
  const wob = (i, n) => Math.sin(i * 12.9898 + n * 78.233);      // steady per-puff variety: smoke must not reshuffle each frame
  function drawRocket(ctx, x, y, ang, h, a, lit) {      // centred on x, y; ang 0 points up
    const w = h * .15;
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.globalAlpha = a;
    const g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
    g.addColorStop(0, "#8d97ab"); g.addColorStop(.35, "#f6f8ff"); g.addColorStop(1, "#6d778e");
    ctx.fillStyle = g; ctx.beginPath();
    ctx.moveTo(0, -h / 2); ctx.quadraticCurveTo(w / 2, -h * .38, w / 2, -h * .27); ctx.lineTo(w / 2, h / 2); ctx.lineTo(-w / 2, h / 2); ctx.lineTo(-w / 2, -h * .27);
    ctx.quadraticCurveTo(-w / 2, -h * .38, 0, -h / 2); ctx.fill();
    ctx.beginPath();                                                                       // fins
    ctx.moveTo(-w / 2, h * .28); ctx.lineTo(-w * 1.15, h / 2); ctx.lineTo(w * 1.15, h / 2); ctx.lineTo(w / 2, h * .28); ctx.fill();
    ctx.fillStyle = "rgba(24,32,52,.8)"; ctx.fillRect(-w / 2, -h * .12, w, Math.max(.8, h * .04));      // the join between the stages
    if (lit) { const f = ctx.createLinearGradient(0, h / 2, 0, -h * .2); f.addColorStop(0, `rgba(255,150,60,${.75 * lit})`); f.addColorStop(1, "rgba(255,150,60,0)"); ctx.fillStyle = f; ctx.fillRect(-w / 2, -h * .2, w, h * .7); }
    ctx.restore();
  }
  function drawFlame(ctx, x, y, ang, len, w, a) {      // from the engines at x, y, pointing back along the way it came
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.globalCompositeOperation = "lighter";
    for (const [k, col] of [[1, "255,120,36"], [.62, "255,206,120"], [.34, "255,255,244"]]) {
      const L = len * k, W = w * (.5 + .5 * k), g = ctx.createLinearGradient(0, 0, 0, L);
      g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(.35, `rgba(${col},${a * .7})`); g.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-W * .5, 0); ctx.quadraticCurveTo(-W, L * .35, 0, L); ctx.quadraticCurveTo(W, L * .35, W * .5, 0); ctx.fill();
    }
    ctx.restore();
  }
  function drawPad(ctx, f, vis, rocket, now) {
    const { px, hz, size } = f, tx = px - size * .36, th = size * 1.12;
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    blob(ctx, "190,212,255", px, hz - size * .4, size * 1.5, .34 * vis);                    // floodlight in the haze
    for (const d of [-1, 1]) for (const w of [.1, .2, .3]) {       // two soft beams: a few widths over each other
      const g = ctx.createLinearGradient(px + d * size * .9, hz, px, hz - size * 1.5);
      g.addColorStop(0, `rgba(206,222,255,${.1 * vis})`); g.addColorStop(.9, "rgba(206,222,255,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(px + d * size * .9, hz); ctx.lineTo(px + size * w, hz - size * 1.7); ctx.lineTo(px - size * w, hz - size * 1.7); ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = `rgba(168,182,210,${.75 * vis})`; ctx.lineWidth = Math.max(.7, size / 40); ctx.beginPath();       // the tower
    const tw = size * .1, n = 7;
    ctx.moveTo(tx - tw / 2, hz); ctx.lineTo(tx - tw / 2, hz - th); ctx.lineTo(tx + tw / 2, hz - th); ctx.lineTo(tx + tw / 2, hz);
    for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1; ctx.moveTo(tx + s * tw / 2, hz - th * i / n); ctx.lineTo(tx - s * tw / 2, hz - th * (i + 1) / n); }
    if (rocket) { ctx.moveTo(tx, hz - th * .72); ctx.lineTo(px, hz - th * .72); }
    ctx.stroke();
    blob(ctx, "255,70,56", tx, hz - th - 2, 6, vis * (reduced ? .8 : .35 + .6 * Math.pow(.5 + .5 * Math.sin(now * 2.4), 3)));
    if (!rocket) return;
    drawRocket(ctx, px, hz - size * .5, 0, size, vis, 0);
    for (let i = 0; i < 5; i++) {       // cold vapour drifting off the tanks
      const q = reduced ? (i + .5) / 5 : (now * .16 + i / 5) % 1;
      blob(ctx, "214,226,248", px + size * (.1 + q * .55), hz - size * (.42 - q * .3 + .05 * wob(i, 1)), size * (.08 + q * .2), .4 * vis * Math.sin(q * Math.PI));
    }
  }
  function drawTrail(ctx, f, k, t, vis) {      // t: seconds since liftoff; smoke spreads and thins as it ages
    const fl = LAUNCH.fly, n = 160;
    for (let i = 0; i < n; i++) {
      const u = (i + .5) / n; if (u > k) break;
      const age = Math.max(0, t - u * fl), high = clamp((u - .55) / .45, 0, 1), [x, y] = f.at(u);
      const s = f.size / 40, r = (4.6 + 1.9 * Math.pow(age, .8)) * s * (1 - .4 * high), a = .42 * Math.exp(-age / 6.5) * (1 - .55 * high) * Math.min(1, age * 3) * vis;
      blob(ctx, SMOKE, x + (wob(i, 1) * .16 + .2) * age * s, y + wob(i, 2) * r * .3, r, a);
      blob(ctx, LIT, x, y, r * .8, .6 * Math.exp(-age / 1.1) * vis * (1 - .5 * high));       // still lit by the engines
    }
    for (let i = 0; i < 16; i++) {             // the cloud the engines throw out over the ground
      const q = 1 - Math.exp(-t / 2.6), d = (i / 15 - .5) * 2, r = f.size * (.2 + .42 * q * (1 - .5 * Math.abs(d)));
      const x = f.px + d * f.size * 2.1 * q, y = f.hz - r * .5, fade = Math.exp(-Math.max(0, t - 2) / 5);
      blob(ctx, SMOKE, x, y, r, .55 * q * fade * vis); blob(ctx, FIRE, x, y, r, .6 * Math.exp(-t / 1.8) * (1 - Math.abs(d) * .6) * vis);
    }
  }
  function drawLaunch(ctx, l, vis, sky) {
    const f = flight(l, sky), t = l.t, fl = LAUNCH.fly, now = performance.now() / 1000;
    if (reduced) {             // a still: one long exposure of the climb, over the rocket waiting on its pad
      let a = f.at(0);
      for (let i = 1; i <= 48; i++) {
        const u = i / 48, b = f.at(u), q = vis * (1 - .75 * u);
        for (const [w, c] of [[9, `rgba(255,140,60,${.12 * q})`], [2.2 - u, `rgba(255,226,180,${.85 * q})`]]) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); }
        a = b;
      }
      drawPad(ctx, f, vis, true, 0);
      return;
    }
    const s = f.size / 40, flying = t > 0 && t < fl, k = clamp(t / fl, 0, 1);
    const back = clamp((t - fl - 25) / 4, 0, 1);      // the next rocket is on the pad well after the smoke has gone
    drawPad(ctx, f, vis, t <= 0, now);
    if (back) drawRocket(ctx, f.px, f.hz - f.size * .5, 0, f.size, vis * back, 0);
    const lightUp = clamp((t + 1.2) / 1.2, 0, 1);     // engines light just before it moves
    if (t <= 0 && lightUp) {
      blob(ctx, FIRE, f.px, f.hz, f.size * 2.2 * lightUp, .7 * lightUp * vis); blob(ctx, HOT, f.px, f.hz, f.size * .6 * lightUp, lightUp * vis);
    }
    if (t > 0 && t < fl + 24) drawTrail(ctx, f, k, t, vis);
    if (!flying) return;
    const [x, y] = f.at(k), [bx, by] = f.at(k - .012), [nx, ny] = f.at(k + .012), ang = Math.atan2(nx - bx, by - ny);
    const h = f.size * (1 - .62 * k), end = 1 - clamp((k - .88) / .12, 0, 1), flick = .92 + .08 * Math.sin(now * 31) * Math.sin(now * 19);
    const ex = x - Math.sin(ang) * h * .5, ey = y + Math.cos(ang) * h * .5, thin = clamp((k - .62) / .2, 0, 1);
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    blob(ctx, FIRE, f.px, f.hz, sky.h * .5, .5 * Math.exp(-t / 3) * vis);                                      // the horizon lights up
    blob(ctx, FIRE, ex, ey, 62 * s * (1 - .45 * k), .5 * vis * end * flick);
    // up where the air is thin the exhaust opens into a pale fan
    for (let i = 1; i <= 6 && thin; i++) blob(ctx, THIN, ex - Math.sin(ang) * i * 7 * s, ey + Math.cos(ang) * i * 7 * s, (5 + i * 4.2 * thin) * s, .2 * thin * end * (1 - i / 8) * vis);
    ctx.restore();
    const sep = (k - .66) * fl;                       // the first stage drops away
    if (sep > 0 && sep < 3.2) {
      const [sx, sy] = f.at(.66), g = clamp(1 - sep / 3.2, 0, 1), rise = sep * 5 * s;
      blob(ctx, HOT, sx, sy, (5 + sep * 9) * s, .55 * Math.exp(-sep * 2.4) * vis);
      drawRocket(ctx, sx + Math.sin(ang) * rise, sy - rise * .8 + sep * sep * 4 * s, ang + sep * .5, h * .55, g * vis, .3);
    }
    drawFlame(ctx, ex, ey, ang, h * (1.5 - .4 * thin) * flick, h * .2, vis * end);
    drawRocket(ctx, x, y, ang, h * (sep > 0 ? .62 : 1), vis * end, 1);
    blob(ctx, HOT, ex, ey, 7 * s, vis * Math.max(end, .8 * clamp((1 - k) / .04, 0, 1)));                       // last seen as a star
  }

  // ---------- fireworks ----------
  // Flashing light can bring on a seizure from more than three flashes a second. Every burst has to ask here before it opens, so
  // whatever the strength, the peak or a stalled frame, two never open closer than this: two in any second. A burst flashes once
  // and only fades from there (no crackle, no twinkle), and it lights no more of the sky than its own small place.
  const APART = .6;      // seconds
  let flashed = -Infinity;
  function mayFlash(now) {
    if (now >= flashed && now - flashed < APART) return false;
    flashed = now; return true;
  }
  // A place is measured from the island: [x, y] from its middle at the horizon and `r`, all in island widths. So it moves and grows with the scene.
  const frameOf = (sky) => { const [a, b] = sky.isle || [sky.x + sky.w * .29, sky.x + sky.w * .71]; return [(a + b) / 2, sky.y + sky.h, Math.max(1, b - a)]; };
  const sitePx = (p, sky) => { const [mx, hz, w] = frameOf(sky); return [mx + p.x * w, hz + p.y * w, p.r * w]; };
  // What a burst keeps clear of: all that a look that settles does, and the island with all the sky above it.
  const offLimits = (l, sky) => { const k = keepouts(l, sky).filter((b) => b[4] > 1), i = sky.isle; return i && i[1] > i[0] ? [...k, [i[0], sky.y, i[1], sky.y + sky.h, 1000]] : k; };
  const sitesClear = (l, sky) => { const keep = offLimits(l, sky); return l.sites.every((p) => { const [x, y, r] = sitePx(p, sky); return keep.every((k) => !inCircle(x, y, r, k)); }); };
  // Up to four places low over the sea, all on one side of the island: the nearest clear ones to where the event would like to be, as large as leaves room for three.
  // On a narrow phone that is one above the other. With no room at all, the least bad place: a launch's way up gives way first.
  function findSites(l, sky) {
    const [mx, hz, w] = frameOf(sky), [wx, wy] = toPx(l.a, sky), full = clamp(sky.h * .135, 42, 80), keep = offLimits(l, sky);
    let best = [], score = 0, bad = null, least = Infinity;
    for (const k of [1, .85, .72, .62, .52, .44]) {
      const r = full * k, spots = [], at = [];
      for (let y = hz - Math.min(sky.h * .44, 260); y <= hz - r - 6; y += 6) for (let x = sky.x + r + 2; x <= sky.x + sky.w - r - 2; x += 6) {
        const taken = keep.reduce((sum, b) => sum + inCircle(x, y, r + 1, b) * b[4], 0), far = Math.hypot(x - wx, y - wy);
        if (!taken) spots.push([far, x, y]); else if (taken * 10 + far < least) { least = taken * 10 + far; bad = [x, y, r]; }
      }
      spots.sort((a, b) => a[0] - b[0]);
      for (const [, x, y] of spots) if (at.length < 4 && (!at.length || x < mx === at[0][0] < mx) && at.every((p) => Math.hypot(p[0] - x, p[1] - y) > r * 1.3)) at.push([x, y, r]);
      if (Math.min(3, at.length) * r > score) { score = Math.min(3, at.length) * r; best = at; }
      if (at.length > 2) break;
    }
    if (!best.length) best = [bad || [wx, wy, full * .44]];
    return best.map(([x, y, r]) => ({ x: (x - mx) / w, y: (y - hz) / w, r: r / w }));
  }
  const GOLD = ["255,206,120", "255,150,60"], COLOURS = [["255,112,92", "214,60,60"], ["132,236,170", "52,168,120"], ["150,190,255", "78,116,240"], ["226,160,255", "160,84,226"]];      // as it opens, as it fades
  function sparks(n) {      // evenly over a ball, seen from the side, each a little off
    return Array.from({ length: n }, (_, i) => {
      const z = 1 - 2 * (i + .5) / n, a = i * 2.39996 + rand(-.12, .12), q = Math.sqrt(1 - z * z), k = rand(.88, 1);
      return [Math.cos(a) * q * k, z * k];
    });
  }
  function shell(site, now) {
    const willow = Math.random() < .35;      // long golden tails that hang; the others are rounder, in colour, some with a gold heart
    return { ...site, up: now, rise: rand(.8, 1.1), t: null, life: willow ? rand(3, 3.6) : rand(2.1, 2.7), size: rand(.8, 1), willow,
      col: willow ? GOLD : COLOURS[Math.floor(rand(0, COLOURS.length))], rays: sparks(willow ? 46 : 58), heart: !willow && Math.random() < .5 ? sparks(20) : null };
  }
  function drawShell(ctx, b, age, vis, sky) {      // a faint spark climbs into its place
    const [x, y, r] = sitePx(b, sky), k = clamp(age / b.rise, 0, 1), up = 1 - Math.pow(1 - k, 1.8), y1 = y + r * .95 * (1 - up);
    line(ctx, x, Math.min(y + r * .95, y1 + r * .3), x, y1, Math.max(.8, r / 48), "rgba(255,196,120,0)", `rgba(255,214,150,${(.5 * Math.min(1, k * 4) * (1 - .6 * k) * vis).toFixed(3)})`);
  }
  // Age in seconds since it opened. All of it, its droop too, stays within the place's circle.
  function drawBurst(ctx, b, age, vis, sky) {
    const [x, y, R] = sitePx(b, sky), r = R * .84 * b.size, on = Math.min(1, age / .1), q = clamp(age / b.life, 0, 1), px = Math.max(.8, R / 48);
    const out = (t) => (1 - Math.exp(-(b.willow ? 2.3 : 3.4) * Math.max(0, t))), fall = (t) => R * .15 * Math.pow(clamp(t / b.life, 0, 1), 1.7);
    const a = on * vis * Math.pow(1 - q, 1.25);
    ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.lineCap = "round";
    blob(ctx, b.col[1], x, y, R, .36 * a);                                                 // the haze around it takes its colour
    blob(ctx, HOT, x, y, R * .42, .8 * on * Math.exp(-age * 5) * vis);
    const rays = (dirs, k, from, col, w, alpha) => {
      if (alpha < .004) return;
      const t0 = Math.max(0, age - from), r0 = r * k * out(t0), r1 = r * k * out(age), y0 = y + fall(t0), y1 = y + fall(age);
      ctx.strokeStyle = `rgba(${col},${alpha.toFixed(3)})`; ctx.lineWidth = w * px; ctx.beginPath();
      for (const [dx, dy] of dirs) { ctx.moveTo(x + dx * r0, y0 + dy * r0); ctx.lineTo(x + dx * r1, y1 + dy * r1); }
      ctx.stroke();
    };
    const tail = Math.max(b.willow ? 1 : .42, age * (b.willow ? .6 : .4));
    rays(b.rays, 1, tail, b.col[1], 1, .34 * a); rays(b.rays, 1, tail * .5, b.col[1], 1.1, .5 * a); rays(b.rays, 1, tail * .16, b.col[0], 1.5, a);      // brighter towards the tip
    if (b.heart) { rays(b.heart, .42, .3, GOLD[1], 1, .5 * a); rays(b.heart, .42, .08, GOLD[0], 1.4, a); }
    rays(b.rays, 1, .03, "255,250,236", 1.3, a * Math.exp(-age * 1.6));                            // white-hot at first
    ctx.restore();
  }
  const STILLS = reduced ? [{ ...shell({}, 0), willow: false, col: COLOURS[0], heart: sparks(20), life: 2.6, size: 1, at: .75 }, { ...shell({}, 0), willow: true, col: GOLD, heart: null, life: 3.4, size: 1, at: 1.1 }] : [];      // with reduced motion: two open bursts, standing still

  // ---------- a clear place in the sky ----------
  const skyKey = (sky) => [sky.x, sky.y, sky.w, sky.h].map(Math.round).join();
  // What a look that settles keeps clear of, as [x0, y0, x1, y1, weight]: names, buttons and pads weigh most, then other things to tap, then the island.
  function keepouts(l, sky) {
    const out = [], hz = sky.y + sky.h, add = (x0, y0, x1, y1, w) => out.push([x0, y0, x1, y1, w]);
    for (const e of document.querySelectorAll(".pstar .hit, .pstar .pname, .pstar .pline, .wordmark, .mywork, .local-time, .sound, .fleet-pill, .controls")) {
      const b = e.getBoundingClientRect(); if (b.width) add(b.left, b.top, b.right, b.bottom, 1000);
    }
    for (const o of S.live) {
      if (o === l || o.k === ON_MOON) continue;
      if (o.k === KINDS.launch || o.k === KINDS.rollout) {
        const f = o.k.pad ? o.k.pad(o, sky) : flight(o, sky); add(f.px - Math.max(46, f.size), hz - Math.max(90, f.size * 1.8), f.px + Math.max(46, f.size), hz, 1000);
        for (let i = 1; f.at && i <= 12; i++) { const [x, y] = f.at(i / 12); add(x - 22, y - 22, x + 22, y + 22, 10); }
      } else if (o.k === GLINT || o.k.box) {      // where it settled, or is on its way to; one that has yet to settle on this screen will keep clear by itself
        const glint = o.k === GLINT, to = o.next || o.at;
        if (!to || o.key !== (glint ? innerWidth + "," + innerHeight : skyKey(sky))) continue;
        const [x, y] = glint ? toPx(to, sky) : [to.x, to.y], q = glint ? TAP + 6 : Math.max(30, to.h * .55) + o.k.sway[0]; add(x - q, y - q, x + q, y + q, 1000);
      } else if (o.sites !== undefined) {
        if (o.sites && o.key === innerWidth + "," + innerHeight) for (const p of o.sites) { const [x, y, r] = sitePx(p, sky); add(x - r, y - r, x + r, y + r, 1000); }
      } else { const [x, y] = toPx(o.a, sky); add(x - 74, y - 74, x + 74, y + 74, 1000); }
    }
    if (S.moon) { const [x, y, r] = S.moon, q = l.k === GLINT ? Math.max(r, 22) : r; add(x - q, y - q, x + q, y + q, l.k.moon || 10); }
    const [i0, i1] = sky.isle || [0, 0], iw = i1 - i0;
    if (iw > 0) { add(i0, hz - iw * .24, i1, hz, 1); add(i0 + iw * .15, hz - iw * .62, i0 + iw * .55, hz, 1); }      // the rock, and the tree on it
    if (iw > 0 && l.k.stone) add(i0 + iw * .5, hz - iw * .44, i0 + iw * .8, hz, l.k.stone);
    return out;
  }
  // For a glint, everything but the island is out of bounds for its whole tap circle; the island only makes a place less wanted.
  const inCircle = (x, y, r, [x0, y0, x1, y1]) => Math.max(0, r - Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1)));
  const isClear = ([x, y], keep) => keep.every((k) => k[4] === 1 || !inCircle(x, y, TAP, k));
  function findClear(l, sky) {      // where it would like to be if that is clear, else the nearest clear place; with none, the least bad
    const keep = keepouts(l, sky), [wx, wy] = toPx(l.a, sky), m = 42;
    if (isClear([wx, wy], keep)) return l.a;
    let best = l.a, least = Infinity;
    for (let y = sky.y + m; y <= sky.y + sky.h - m; y += 6) for (let x = sky.x + m; x <= sky.x + sky.w - m; x += 6) {
      const c = keep.reduce((sum, k) => sum + inCircle(x, y, TAP + 4, k) * (k[4] === 1 ? 10 : 1e5), Math.hypot(x - wx, y - wy));
      if (c < least) { least = c; best = [(x - sky.x) / sky.w, (y - sky.y) / sky.h]; }
    }
    return best;
  }
  // For a look with a size: how much of the box it needs is taken, by weight.
  const room = (k, h) => [h * k.box[0] + k.sway[0], h * k.box[1] + k.sway[1]];      // half the width and height it takes up, drift included
  const berthCost = (k, at, keep, gap) => {
    const [w, h] = room(k, at.h), hw = w + gap, hh = h + gap;
    return keep.reduce((sum, [x0, y0, x1, y1, w]) => sum + w * Math.max(0, Math.min(at.x + hw, x1) - Math.max(at.x - hw, x0)) * Math.max(0, Math.min(at.y + hh, y1) - Math.max(at.y - hh, y0)), 0);
  };
  function findBerth(l, sky) {      // the clear place nearest to where it would like to be; on a crowded screen a smaller size, then the least bad place
    const keep = keepouts(l, sky), [wx, wy] = toPx(l.a, sky), full = l.k.full(sky, l);
    let best = null, least = Infinity;
    for (const k of [1, .85, .7]) {
      const h = full * k, [hw, hh] = room(l.k, h), mx = hw + 7, my = hh + 4;
      for (let y = sky.y + my; y <= sky.y + sky.h - my; y += 8) for (let x = sky.x + mx; x <= sky.x + sky.w - mx; x += 8) {
        const at = { x, y, h }, c = berthCost(l.k, at, keep, 10) * 1e3 + Math.hypot(x - wx, y - wy);
        if (c < least) { least = c; best = at; }
      }
      if (best && least < 1e3 + sky.w) break;
    }
    return best || { x: wx, y: wy, h: full };
  }

  // ---------- a hot-air balloon ----------
  // The picture, by day and lit from inside; drawn once per size and then only copied. 1 unit is its height, 0,0 the top.
  const balloons = {};
  function balloonPic(px, lit) {
    const key = px + (lit ? "n" : "d"); if (balloons[key]) return balloons[key];
    const c = document.createElement("canvas"); c.width = c.height = px;
    const g = c.getContext("2d"), R = .36, end = .75; g.scale(px, px); g.translate(.5, 0);
    const wide = (y) => (y < R ? Math.sqrt(R * R - (R - y) * (R - y)) : R * Math.cos((y - R) / (end - R) * 1.36));
    const edge = (q, back) => { for (let i = 0; i <= 40; i++) { const y = end * (back ? 40 - i : i) / 40; g.lineTo(wide(y) * q, y); } };
    const n = 9, rib = (i) => Math.sin((i / n - .5) * Math.PI);
    g.strokeStyle = lit ? "#1a1412" : "#5b4a3c"; g.lineWidth = .006; g.beginPath();                          // ropes
    for (const d of [-1, -.35, .35, 1]) { g.moveTo(d * .07, end); g.lineTo(d * .046, .9); } g.stroke();
    g.fillStyle = lit ? "#2a1b12" : "#7a5434"; g.beginPath(); g.moveTo(-.052, .89); g.lineTo(.052, .89); g.lineTo(.043, .985); g.lineTo(-.043, .985); g.fill();
    g.fillStyle = lit ? "#6b4222" : "#a87a4e"; g.fillRect(-.056, .885, .112, .016);
    g.save(); g.beginPath(); edge(-1); edge(1, true); g.clip();
    for (let i = 0; i < n; i++) {      // the panels, narrowing towards the sides as they turn away
      g.fillStyle = i % 2 ? "#f6ead2" : "#d5503a"; g.beginPath(); edge(rib(i) - .004); edge(rib(i + 1) + .004, true); g.fill();
    }
    g.fillStyle = "#23406b"; g.fillRect(-.5, end - .055, 1, .06);
    const shade = (x0, y0, r0, x1, y1, r1, stops) => { const q = g.createRadialGradient(x0, y0, r0, x1, y1, r1); for (const [o, col] of stops) q.addColorStop(o, col); g.fillStyle = q; g.fillRect(-.5, 0, 1, 1); };
    if (lit) {
      g.globalCompositeOperation = "multiply"; shade(0, .62, .02, 0, .46, .56, [[0, "#ffe2a8"], [.35, "#f0a75e"], [.7, "#8a4a35"], [1, "#2c1f33"]]);
      g.globalCompositeOperation = "lighter"; shade(0, .66, 0, 0, .58, .34, [[0, "rgba(255,196,104,.75)"], [.5, "rgba(255,150,60,.25)"], [1, "rgba(255,140,50,0)"]]);
    } else {
      g.globalCompositeOperation = "multiply"; shade(-.13, .2, .05, 0, .36, .47, [[0, "#ffffff"], [.45, "#f1eef0"], [.8, "#a9a5b8"], [1, "#77768f"]]);
      g.globalCompositeOperation = "source-over"; shade(-.14, .16, 0, -.14, .16, .2, [[0, "rgba(255,255,255,.42)"], [1, "rgba(255,255,255,0)"]]);
    }
    g.restore();
    const all = Object.keys(balloons); if (all.length > 5) delete balloons[all[0]];
    return (balloons[key] = c);
  }
  function drawBalloon(ctx, l, [x, y], a) {
    if (a < .004) return;
    const h = l.at.h, px = Math.round(h * DPR()), t = reduced ? 0 : performance.now() / 1000, n = clamp(S.night * 1.3 - .1, 0, 1);
    const burn = reduced ? .5 : Math.pow(.5 + .5 * Math.sin(t * .7), 6);      // now and then the burner breathes
    const hot = S.hover === l || S.pinned === l ? 1.25 : 1;
    ctx.save();
    if (n) { ctx.globalCompositeOperation = "lighter"; blob(ctx, "255,160,84", x, y - h * .05, h * 1.05, (.2 + .1 * burn) * n * a * hot); ctx.globalCompositeOperation = "source-over"; }
    ctx.translate(x, y); ctx.rotate(reduced ? 0 : .025 * Math.sin(t * .23 + 1.2));
    ctx.globalAlpha = a; ctx.drawImage(balloonPic(px, false), -h / 2, -h / 2, h, h);
    if (n) { ctx.globalAlpha = a * n; ctx.drawImage(balloonPic(px, true), -h / 2, -h / 2, h, h); }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = "lighter";
    blob(ctx, "255,190,96", 0, h * .27, h * .17, (.25 + .75 * burn) * (.25 + .75 * n) * a);
    ctx.restore();
  }

  // ---------- a spacecraft ----------
  // The picture, sunlit from the upper left; drawn once per size and then only copied. 1 unit is its size, 0,0 its middle: a dish on
  // top, a foil-wrapped body, a panel on either side and an instrument boom below.
  const DISH = [0, -.17], FEED = [0, -.345], TILT = .4;
  let craft = null;
  function craftPic(px) {
    if (craft && craft.width === px) return craft;
    const c = document.createElement("canvas"); c.width = c.height = px;
    const g = c.getContext("2d"); g.scale(px, px); g.translate(.5, .5); g.lineCap = g.lineJoin = "round";
    const fade = (x0, y0, x1, y1, stops) => { const q = g.createLinearGradient(x0, y0, x1, y1); stops.forEach((col, i) => q.addColorStop(i / (stops.length - 1), col)); return q; };
    const shape = (pts, fill) => { g.beginPath(); pts.forEach(([x, y]) => g.lineTo(x, y)); g.closePath(); g.fillStyle = fill; g.fill(); };
    const rod = (pts, w, col) => { g.beginPath(); pts.forEach(([x, y]) => g.lineTo(x, y)); g.strokeStyle = col; g.lineWidth = w; g.stroke(); };
    rod([[.02, .1], [.05, .4]], .014, "#c3cbdb"); shape([[.026, .385], [.076, .377], [.084, .43], [.034, .438]], "#e9edf6");      // the boom
    for (const d of [-1, 1]) {
      const at = (u, v) => [d * (.15 + .33 * u), (v - .5) * .19 - .025 * u * d];      // u along the panel, v across it
      rod([[d * .07, 0], at(0, .5)], .018, "#aab4c8");
      shape([at(0, 0), at(1, 0), at(1, 1), at(0, 1)], d < 0 ? fade(-.48, -.1, -.15, .1, ["#7fb0f2", "#3867b4", "#27488c"]) : fade(.15, -.1, .48, .1, ["#4b80d0", "#2c539c", "#1d3873"]));
      for (let i = 1; i < 4; i++) rod([at(i / 4, 0), at(i / 4, 1)], .006, "rgba(208,226,255,.75)");
      rod([at(0, .5), at(1, .5)], .006, "rgba(208,226,255,.75)");
      rod([at(0, 0), at(1, 0), at(1, 1), at(0, 1), at(0, 0)], .01, "#d5dff0");
    }
    shape([[-.085, -.1], [.04, -.1], [.04, .12], [-.085, .12]], fade(-.085, -.1, .04, .12, ["#ffe9ae", "#eab755", "#b97a2a"]));      // the body, its lit side and its shaded one
    shape([[.04, -.1], [.09, -.075], [.09, .1], [.04, .12]], fade(.04, 0, .09, 0, ["#8a5a22", "#5a3a1a"]));
    for (const [x0, y0, x1, y1] of [[-.085, -.03, -.02, -.055], [-.02, -.055, .04, -.02], [-.085, .06, -.03, .03], [-.03, .03, .04, .065], [-.03, .03, -.02, -.055]]) rod([[x0, y0], [x1, y1]], .006, "rgba(255,246,214,.6)");      // creases in the foil
    const [dx, dy] = DISH;
    g.beginPath(); g.moveTo(dx - .175, dy); g.bezierCurveTo(dx - .12, dy + .115, dx + .12, dy + .115, dx + .175, dy); g.fillStyle = fade(dx - .17, 0, dx + .17, 0, ["#f4f6fb", "#b9c2d3", "#68738c"]); g.fill();
    g.beginPath(); g.ellipse(dx, dy, .175, .058, 0, 0, Math.PI * 2); g.fillStyle = fade(dx - .17, 0, dx + .17, 0, ["#a4aec2", "#e3e8f2", "#ffffff"]); g.fill();
    g.strokeStyle = "#ffffff"; g.lineWidth = .01; g.stroke();
    for (const x of [-.12, .12, .02]) rod([[dx + x, dy + (x === .02 ? .045 : -.01)], FEED], .008, "#dfe5f0");      // the feed, held over the dish
    g.beginPath(); g.arc(FEED[0], FEED[1], .02, 0, Math.PI * 2); g.fillStyle = "#ffffff"; g.fill();
    return (craft = c);
  }
  function drawCraft(ctx, l, [x, y], a) {
    if (a < .004) return;
    const h = l.at.h, t = reduced ? 0 : performance.now() / 1000, hot = S.hover === l || S.pinned === l ? 1.4 : 1;
    ctx.save();
    ctx.globalCompositeOperation = "lighter"; blob(ctx, "150,186,255", x, y, h * .85, .2 * a * hot); ctx.globalCompositeOperation = "source-over";      // a little light around it, so it stands off the stars
    ctx.translate(x, y); ctx.rotate(TILT + .07 * Math.sin(t * .17));
    ctx.globalAlpha = a; ctx.drawImage(craftPic(Math.round(h * DPR())), -h / 2, -h / 2, h, h);
    // now and then a faint signal leaves the dish; with reduced motion one stands still
    const since = t % 9;
    ctx.lineWidth = Math.max(1, h * .013); ctx.lineCap = "round";
    for (let i = 0; i < 3; i++) {
      const q = reduced ? .25 + i * .22 : (since - i * .55) / 3.2; if (q <= 0 || q >= 1) continue;
      ctx.globalAlpha = a * .6 * Math.sin(Math.PI * Math.sqrt(q)); ctx.strokeStyle = "#cfe2ff";
      ctx.beginPath(); ctx.arc(FEED[0] * h, FEED[1] * h, h * (.05 + .27 * q), -Math.PI / 2 - .6, -Math.PI / 2 + .6); ctx.stroke();
    }
    ctx.restore();
  }

  // ---------- planets ----------
  // The one table of them: the colour each shines in, and how much light it has beside the others.
  const PLANETS = {
    venus: { tint: [.94, .97, 1], light: 1 }, jupiter: { tint: [1, .90, .72], light: .9 }, mars: { tint: [1, .60, .36], light: .81 },
    saturn: { tint: [1, .84, .56], light: .72 }, mercury: { tint: [1, .90, .80], light: .63 },
  };
  // the planets an event names, or null when its `bodies` is anything but one to three different ones we know: never a guess
  function planetsOf(ev) {
    const b = ev.bodies;
    return Array.isArray(b) && b.length > 0 && b.length < 4 && new Set(b).size === b.length && b.every((n) => Object.keys(PLANETS).includes(n)) ? b : null;
  }
  // A planet's light, filling a square canvas: a steady bright point in its own colour, a soft bloom and four fine rays. On black, for
  // a canvas that is screened over the sky; `clear` gives the same light on nothing, to be drawn among other things.
  function paintPlanet(cv, name, clear) {
    const W = cv.width, c = W / 2, { tint } = PLANETS[name] || PLANETS.jupiter, g = cv.getContext("2d"), img = g.createImageData(W, W), d = img.data;
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const dx = Math.abs(x + .5 - c) / c, dy = Math.abs(y + .5 - c) / c, u = Math.hypot(dx, dy), i = (y * W + x) * 4; if (u >= 1) continue;
      const core = Math.min(1, Math.max(0, (.068 - u) / .016)), out = (1 - u) ** 2, n = Math.random();      // the noise keeps the fade from banding
      const glow = .95 * Math.exp(-u * 14) + .30 * Math.exp(-u * 4.2), ray = .75 * (Math.exp(-dy * 95 - dx * 5.5) + Math.exp(-dx * 95 - dy * 5.5));
      const rgb = tint.map((t) => Math.min(255, (core * (.35 + .65 * t) + (glow + ray) * t * out) * 255 + n)), a = clear ? Math.max(...rgb) : 255;
      for (let j = 0; j < 3; j++) d[i + j] = rgb[j] * 255 / a;
      d[i + 3] = a;
    }
    g.putImageData(img, 0, 0);
  }
  const planetPics = {};
  function planetPic(name) {
    if (planetPics[name]) return planetPics[name];
    const c = document.createElement("canvas"); c.width = c.height = 256; paintPlanet(c, name, true);
    return (planetPics[name] = c);
  }
  const GROUP = [[[0, 0]], [[-.25, .1], [.25, -.1]], [[-.3, .1], [.02, -.2], [.3, .14]]];      // where one, two or three stand, in parts of the group's size
  function drawPlanets(ctx, l, [x, y], a, sky) {
    if (a < .004) return;
    const reach = clamp(sky.h * .22, 76, 104);      // how far the brightest one's light goes, px. It doesn't shrink with the group: a planet is never as small as a star
    ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = a;
    l.bodies.forEach((name, i) => {
      const [dx, dy] = GROUP[l.bodies.length - 1][i], r = reach * PLANETS[name].light;
      ctx.drawImage(planetPic(name), x + dx * l.at.h - r, y + dy * l.at.h - r, r * 2, r * 2);
    });
    ctx.restore();
  }

  // ---------- helpers ----------
  const toPx = (uv, sky) => [sky.x + uv[0] * sky.w, sky.y + uv[1] * sky.h];
  function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1, k = clamp(((px - ax) * dx + (py - ay) * dy) / L, 0, 1);
    return Math.hypot(px - ax - dx * k, py - ay - dy * k);
  }
  const cardSpot = (l) => (l.k.spot ? l.k.spot(l, S.sky, true) : toPx(l.a, S.sky));      // the still point its card belongs to
  const above = (x, y) => !S.above || S.above(x, y);
  function sunk(l) {      // under water once nothing of it, as it stands now, answers above: its own place first, then the rest of it (a rocket and its trail)
    if (above(...cardSpot(l))) return false;
    for (let y = 0; y < Math.min(innerHeight, S.sky.y + S.sky.h); y += 16) for (let x = 0; x < innerWidth; x += 16) if (above(x, y) && l.k.near(l, x, y, S.sky)) return false;
    return true;
  }
  function hitTest(x, y) {
    if (y > S.sky.y + S.sky.h || !above(x, y)) return null;
    const l = S.live.find((l) => seen(l) >= .15 && l.k.near(l, x, y, S.sky));
    if (!l) return null;
    if (S.moon) {      // over the moon too: the nearer of the two answers
      const [mx, my, mr] = S.moon, [ax, ay] = cardSpot(l), dm = Math.hypot(x - mx, y - my);
      if (dm < Math.max(mr, 22) && dm < Math.hypot(x - ax, y - ay)) return null;
    }
    return l;
  }
  // Beside its event, on screen, and never over a project star or its name: the nearest free spot to the one it would like.
  function placeCard(ax, ay, cw, ch, drop) {
    const x1 = Math.max(16, innerWidth - cw - 16), y1 = Math.max(16, innerHeight - ch - 16);
    const wantX = clamp(ax - cw - 24 < 16 ? ax + 30 : ax - cw - 24, 16, x1), wantY = clamp(ay + drop, 16, y1);
    const keep = [...document.querySelectorAll(".pstar .hit, .pstar .pname, .pstar .pline, .wordmark")].map((e) => e.getBoundingClientRect()).filter((r) => r.width);
    const covered = (x, y) => keep.reduce((sum, r) => sum + Math.max(0, Math.min(x + cw, r.right) + 6 - Math.max(x, r.left - 6)) * Math.max(0, Math.min(y + ch, r.bottom) + 6 - Math.max(y, r.top - 6)), 0);
    let best = [wantX, wantY], cost = covered(wantX, wantY) * 1e4;
    if (!cost) return best;
    const step = 10;
    for (let y = 16; y <= y1; y += step) for (let x = 16; x <= x1; x += step) {
      const onIt = ax > x - 20 && ax < x + cw + 20 && ay > y - 20 && ay < y + ch + 20;       // try not to hide the event itself either
      const c = Math.hypot(x - wantX, y - wantY) + (onIt ? 5000 : 0);
      if (c >= cost) continue;
      const all = c + covered(x, y) * 1e4;
      if (all < cost) { cost = all; best = [x, y]; }
    }
    return best;
  }
  function showCard(l) {
    if (!l) { S.card.classList.remove("open"); S.ring.classList.remove("on"); return; }
    if (S.card.dataset.id !== l.ev.id) {
      S.card.dataset.id = l.ev.id; S.card.innerHTML = "";
      const h = document.createElement("h3"); h.textContent = l.ev.title; S.card.appendChild(h);
      if (l.ev.blurb) { const p = document.createElement("p"); p.textContent = l.ev.blurb; S.card.appendChild(p); }
      if (l.ev.when) { const w = document.createElement("div"); w.className = "when"; w.textContent = l.ev.when; S.card.appendChild(w); }
    }
    const [ax, ay] = cardSpot(l), [rx, ry] = l.k.spot ? l.k.spot(l, S.sky, false) : [ax, ay];
    S.ring.style.left = rx + "px"; S.ring.style.top = ry + "px"; S.ring.classList.toggle("on", above(rx, ry));
    const [cx, cy] = placeCard(ax, ay, S.card.offsetWidth || 252, S.card.offsetHeight || 110, l.at && l.at.h ? l.at.h / 2 + 10 : 24);
    S.card.style.left = cx + "px"; S.card.style.top = cy + "px"; S.card.classList.add("open");
  }

  // ---------- each frame ----------
  // The canvas behind the island lives inside the scene's stage, which is moved and scaled; undo that so it covers the
  // window in CSS px like the one in front. Hidden, and never touched, while nothing needs it.
  function fitBack(d) {
    const c = S.back; if (!c) return null;
    const on = S.live.some((l) => l.k.behind && seen(l) > .003);
    if (!on) { if (c.style.display !== "none") c.style.display = "none"; return null; }
    c.style.display = "block";
    const W = Math.round(innerWidth * d), H = Math.round(innerHeight * d);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; c.style.width = innerWidth + "px"; c.style.height = innerHeight + "px"; }
    const p = c.parentNode, r = p.getBoundingClientRect(), k = r.width / (p.offsetWidth || 1) || 1;
    const t = `scale(${1 / k}) translate(${-r.left}px, ${-r.top}px)`;
    if (c.style.transform !== t) c.style.transform = t;
    const g = S.backCtx; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.setTransform(d, 0, 0, d, 0, 0);
    return g;
  }
  function frame(st) {
    if (S.off || !S.canvas) return;
    st = st || {};
    const dt = Math.min(.1, st.dt || 1 / 60);
    if (st.sky) S.sky = st.sky;
    S.moon = st.moon || null; S.above = st.above || null; S.ahead = st.ahead !== false;
    // events hide behind a storm, and unless their kind is a day one they show at night only, as the real thing would
    const clear = 1 - clamp(st.storm || 0, 0, 1), ease = Math.min(1, dt * 1.5); S.night = st.night == null ? 1 : st.night;
    S.vis += (clamp(S.night * 1.25 - .25, 0, 1) * clear - S.vis) * ease;
    S.open += (clear - S.open) * ease;
    const c = S.canvas, d = DPR(), W = Math.round(c.clientWidth * d), H = Math.round(c.clientHeight * d);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const ctx = S.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
    const now = Date.now();
    if (S.live.some((l) => !isOn(l.ev, now))) pickLive();       // gone the moment it is over
    const far = fitBack(d);
    if (!S.live.length) { showCard(null); return; }
    const r = c.getBoundingClientRect();
    ctx.setTransform(d, 0, 0, d, -r.left * d, -r.top * d);
    for (const g of far ? [ctx, far] : [ctx]) { g.save(); g.beginPath(); g.rect(S.sky.x, Math.min(0, S.sky.y), S.sky.w, S.sky.y + S.sky.h); g.clip(); }   // never below the horizon
    ctx.globalCompositeOperation = "lighter";
    for (const l of S.live) {
      // keep the anchor clear of the corner labels ("My work", the wordmark) on any screen
      const sw = Math.max(1, S.sky.w), sh = Math.max(1, S.sky.h);
      l.a = [clamp(l.anchor[0], 80 / sw, 1 - 80 / sw), clamp(l.anchor[1], Math.min(.5, 100 / sh), 1)];
      l.k.step(l, dt, seen(l), S.sky); l.k.draw(l, l.k.behind && far ? far : ctx, seen(l), S.sky);
    }
    ctx.restore(); if (far) far.restore();
    if (S.pointer && !above(S.pointer.x, S.pointer.y)) S.pointer = null;      // a mouse left lying there opens nothing when the water goes down again
    const p = S.pointer;
    S.hover = p && !p.touch ? hitTest(p.x, p.y) : null;
    if (S.pinned && (seen(S.pinned) < .15 || sunk(S.pinned))) S.pinned = null;
    showCard(S.hover || S.pinned);
    const sc = document.getElementById("scene") || document.body;
    if (S.hover) { sc.style.cursor = "pointer"; S.cursor = true; } else if (S.cursor) { sc.style.cursor = ""; S.cursor = false; }
  }

  function demo(kind) {
    kind = kind || "meteor-shower";
    const now = Date.now();
    const ev = { id: "demo-" + kind, kind, preview: true, title: { "meteor-shower": "Meteor shower tonight", launch: "Rocket launch tonight", rollout: "Rocket on its pad", advance: "A big step for people", spacecraft: "News from a spacecraft", planets: "Mars and Jupiter tonight", fireworks: "The turn of the year", supermoon: "Supermoon tonight", conjunction: "The Moon meets Jupiter" }[kind] || "Something worth knowing", start: new Date(now - 3.6e6).toISOString(), end: new Date(now + 864e5).toISOString(),
      peak: new Date(now).toISOString(), strength: 1, blurb: "A preview of how this looks in the scene.", when: "Preview" };
    if (kind === "conjunction") ev.bodies = ["moon", "jupiter"];
    if (kind === "planets") ev.bodies = ["mars", "jupiter"];
    if (S.events.some((e) => e.id === ev.id)) { S.events = S.events.filter((e) => e.id !== ev.id); }
    else S.events.unshift(ev);
    pickLive();
    return S.events.some((e) => e.id === ev.id);
  }

  window.SKYEVENTS = { mount, load, frame, demo, event, paintPlanet, at: hitTest, burst(n) { const l = S.live.find((x) => x.meteors); for (let i = 0; l && i < (n || 5); i++) spawnMeteor(l, S.sky, 1); }, get live() { return S.live.map((l) => l.ev); }, get state() { return S; } };
  if (!S.off) {
    const start = () => { mount(); load().then(() => { if (params.get("skyevent")) demo(params.get("skyevent")); }); };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  }
})();
