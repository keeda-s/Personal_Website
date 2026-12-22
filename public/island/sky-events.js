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
 *
 * Kinds drawn so far: "meteor-shower", and "supermoon", which the host draws on its own moon. Any other kind shows as a faint glint you can hover, so the
 * scout can add new kinds before they get their own look.
 * URL switches: ?skyevent=meteor-shower forces a demo, ?noskyevents turns it off.
 */
(() => {
  "use strict";
  const params = new URLSearchParams(location.search);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const here = (document.currentScript && document.currentScript.src) || location.href;
  const DPR = () => Math.min(2, devicePixelRatio || 1);
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  const S = { events: [], live: [], canvas: null, ctx: null, card: null, ring: null, sky: { x: 0, y: 0, w: innerWidth, h: innerHeight * .6 },
    vis: 0, hover: null, pinned: null, pointer: null, off: params.has("noskyevents") };

  // ---------- styles: the same glass as the island's moon card ----------
  const css = `
  .skyev-canvas { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 4; pointer-events: none; mix-blend-mode: screen; }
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
  function pickLive() {
    const now = Date.now(), keep = new Map(S.live.map((l) => [l.ev.id, l]));
    const kinds = new Set();      // one of each kind at a time (the scout lists the best first), three at most
    S.live = S.events.filter((e) => now >= Date.parse(e.start) && now <= Date.parse(e.end) && !kinds.has(e.kind) && kinds.add(e.kind)).slice(0, 3)
      .map((ev, i) => keep.get(ev.id) || make(ev, i));
  }
  setInterval(pickLive, 60000);
  function event(kind) {      // checked against the clock on every call, so a look never outlives its event
    const now = Date.now(), l = S.live.find((x) => x.ev.kind === kind);
    return l && now >= Date.parse(l.ev.start) && now <= Date.parse(l.ev.end) ? l.ev : null;
  }

  // ---------- kinds ----------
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
        if (reduced) drawGlint(ctx, l, vis, sky);    // no streaks with reduced motion; a still point to hover instead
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
    // the scene's own moon is the event: the host asks event("supermoon") each frame, and wears the look and the words itself
    supermoon: { init(l) { l.anchor = [0, 0]; }, step() {}, draw() {}, near: () => false },
  };
  const GLINT = {       // any kind without a look of its own yet
    init(l) { const a = (l.ev.scene && l.ev.scene.at) || [0.2 + 0.25 * l.slot, 0.16 + 0.05 * l.slot]; l.anchor = [clamp(+a[0], .04, .96), clamp(+a[1], .02, .9)]; },
    step() {},
    draw(l, ctx, vis, sky) { drawGlint(ctx, l, vis, sky); },
    near(l, x, y, sky) { const [ax, ay] = toPx(l.a, sky); return Math.hypot(x - ax, y - ay) < 34; },
  };
  function make(ev, slot) { const l = { ev, slot, k: KINDS[ev.kind] || GLINT, t0: performance.now() }; l.k.init(l); l.a = l.anchor; return l; }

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
  function drawGlint(ctx, l, vis, sky) {
    const [x, y] = toPx(l.a, sky), t = (performance.now() - l.t0) / 1000;
    const a = vis * (.55 + .25 * Math.sin(t * 1.3 + l.slot)) * (S.hover === l || S.pinned === l ? 1.4 : 1);
    const g = ctx.createRadialGradient(x, y, 0, x, y, 9); g.addColorStop(0, `rgba(255,250,236,${(a * .9).toFixed(3)})`); g.addColorStop(.3, `rgba(220,232,255,${(a * .3).toFixed(3)})`); g.addColorStop(1, "rgba(220,232,255,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(240,246,255,${(a * .35).toFixed(3)})`; ctx.lineWidth = .7; ctx.beginPath();   // a faint four-point sparkle
    ctx.moveTo(x - 7, y); ctx.lineTo(x + 7, y); ctx.moveTo(x, y - 7); ctx.lineTo(x, y + 7); ctx.stroke();
  }

  // ---------- helpers ----------
  const toPx = (uv, sky) => [sky.x + uv[0] * sky.w, sky.y + uv[1] * sky.h];
  function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1, k = clamp(((px - ax) * dx + (py - ay) * dy) / L, 0, 1);
    return Math.hypot(px - ax - dx * k, py - ay - dy * k);
  }
  function hitTest(x, y) {
    if (S.vis < .15 || y > S.sky.y + S.sky.h) return null;
    return S.live.find((l) => l.k.near(l, x, y, S.sky)) || null;
  }
  function showCard(l) {
    if (!l) { S.card.classList.remove("open"); S.ring.classList.remove("on"); return; }
    if (S.card.dataset.id !== l.ev.id) {
      S.card.dataset.id = l.ev.id; S.card.innerHTML = "";
      const h = document.createElement("h3"); h.textContent = l.ev.title; S.card.appendChild(h);
      if (l.ev.blurb) { const p = document.createElement("p"); p.textContent = l.ev.blurb; S.card.appendChild(p); }
      if (l.ev.when) { const w = document.createElement("div"); w.className = "when"; w.textContent = l.ev.when; S.card.appendChild(w); }
    }
    const [ax, ay] = toPx(l.a, S.sky);
    S.ring.style.left = ax + "px"; S.ring.style.top = ay + "px"; S.ring.classList.add("on");
    const cw = S.card.offsetWidth || 252, ch = S.card.offsetHeight || 110;
    let cx = ax - cw - 24, cy = ay + 24;                 // beside the radiant, kept on screen
    if (cx < 16) cx = ax + 30;
    cx = clamp(cx, 16, innerWidth - cw - 16); cy = clamp(cy, 16, innerHeight - ch - 16);
    S.card.style.left = cx + "px"; S.card.style.top = cy + "px"; S.card.classList.add("open");
  }

  // ---------- each frame ----------
  function frame(st) {
    if (S.off || !S.canvas) return;
    st = st || {};
    const dt = Math.min(.1, st.dt || 1 / 60);
    if (st.sky) S.sky = st.sky;
    // events show at night and hide behind a storm, as the real thing would
    const want = clamp((st.night == null ? 1 : st.night) * 1.25 - .25, 0, 1) * (1 - clamp(st.storm || 0, 0, 1));
    S.vis += (want - S.vis) * Math.min(1, dt * 1.5);
    const c = S.canvas, d = DPR(), W = Math.round(c.clientWidth * d), H = Math.round(c.clientHeight * d);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const ctx = S.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
    if (!S.live.length) { showCard(null); return; }
    const r = c.getBoundingClientRect();
    ctx.setTransform(d, 0, 0, d, -r.left * d, -r.top * d);
    ctx.save(); ctx.beginPath(); ctx.rect(S.sky.x, S.sky.y, S.sky.w, S.sky.h); ctx.clip();   // never below the horizon
    ctx.globalCompositeOperation = "lighter";
    for (const l of S.live) {
      // keep the anchor clear of the corner labels ("My work", the wordmark) on any screen
      const sw = Math.max(1, S.sky.w), sh = Math.max(1, S.sky.h);
      l.a = [clamp(l.anchor[0], 80 / sw, 1 - 80 / sw), clamp(l.anchor[1], Math.min(.5, 100 / sh), 1)];
      l.k.step(l, dt, S.vis, S.sky); l.k.draw(l, ctx, S.vis, S.sky);
    }
    ctx.restore();
    const p = S.pointer;
    S.hover = p && !p.touch ? hitTest(p.x, p.y) : null;
    if (S.pinned && S.vis < .15) S.pinned = null;
    showCard(S.hover || S.pinned);
    const sc = document.getElementById("scene") || document.body;
    if (S.hover) { sc.style.cursor = "pointer"; S.cursor = true; } else if (S.cursor) { sc.style.cursor = ""; S.cursor = false; }
  }

  function demo(kind) {
    kind = kind || "meteor-shower";
    const now = Date.now();
    const ev = { id: "demo-" + kind, kind, preview: true, title: kind === "meteor-shower" ? "Meteor shower tonight" : kind === "supermoon" ? "Supermoon tonight" : "Something worth knowing", start: new Date(now - 3.6e6).toISOString(), end: new Date(now + 864e5).toISOString(),
      peak: new Date(now).toISOString(), strength: 1, blurb: "A preview of how this looks in the scene.", when: "Preview" };
    if (S.events.some((e) => e.id === ev.id)) { S.events = S.events.filter((e) => e.id !== ev.id); }
    else S.events.unshift(ev);
    pickLive();
    return S.events.some((e) => e.id === ev.id);
  }

  window.SKYEVENTS = { mount, load, frame, demo, event, burst(n) { const l = S.live.find((x) => x.meteors); for (let i = 0; l && i < (n || 5); i++) spawnMeteor(l, S.sky, 1); }, get live() { return S.live.map((l) => l.ev); }, get state() { return S; } };
  if (!S.off) {
    const start = () => { mount(); load().then(() => { if (params.get("skyevent")) demo(params.get("skyevent")); }); };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  }
})();
