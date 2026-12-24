// Moving around the island: where the visitor's eyes are, and the hands that move them.
//   drag           walks around the stones (sideways) and lifts or lowers the view (up and down), down through the surface
//   wheel, pinch   zooms towards the pointer or the fingers; two fingers also slide the zoomed view
//   double tap     goes in where you tapped, or back to where you started
//   arrows, + - 0  the same from the keyboard
// Under water zooming swims closer instead: there the water itself hides what is far away.
// The scene is one level view: the horizon never tilts, so the page's own layout (index.html, applyView) stays the lens.
// Everything here is in the scene's units: x across, z away from where the page opens, the sea at height 0.
// Until someone moves, the eye is at x 0, z 0, one unit up, facing +z, and every formula below gives back the old picture.
// The coded sea (sea-code.js) can be seen from all round. The painted one is a picture from the front, so with it the
// eye only leans a little to each side.
(function () {
  "use strict";
  const HZ = .5911, F = 2.2, A = 1928 / 1072, AF = A * F;     // the page's camera, as in index.html
  const PIVOT = { x: -.6, z: 9.8 };                            // between the two stones: what you walk around
  const LIMITS = { coded: { low: .4, high: 3.2 },   // low: until the water below can be drawn, see lowest()
     painted: { turn: .065, low: .9, high: 1.2 } };
  const LENS = .16;                                            // how far either side of the surface it still crosses the picture
  const ZOOM_MAX = 3.5, FULL = Math.PI * 2;
  const params = new URLSearchParams(location.search);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  const now = { turn: 0, h: 1, z: 1, x: 0, y: 0 };             // what is on screen; x, y: how far the zoomed picture is slid, in px
  const goal = { turn: (+params.get("turn") || 0) * Math.PI / 180, h: +params.get("rise") || 1, z: +params.get("uz") || 1, x: 0, y: 0 };
  if (goal.z > 1) { goal.x = innerWidth / 2 * (1 - goal.z); goal.y = innerHeight / 2 * (1 - goal.z); }
  Object.assign(now, goal);
  let c = 1, s = 0, span = [1, 0];
  const coded = () => EX.sea === "code", painted = () => EX.sea === "paint";
  const lowest = (x, z) => (window.SEACODE && SEACODE.deep && SEACODE.deep() ? Math.max(-6, SEACODE.floor(x, z) + .15) : LIMITS.coded.low);
  const nearest = () => 1.4 + Math.hypot(8 * s, 2.8 * c);      // how close we can swim to the pivot without entering a stone

  const EX = (window.EXPLORE = {
    x: 0, z: 0, h: 1, turn: 0, moved: false,
    sea: "",   // which sea is being drawn, "code" or "paint": index.html says so before every frame. Empty until the first one
    // for the shaders: EYE is where the eyes are (x, z, height), TURN which way they face
    GLSL: `uniform vec3 EYE; uniform vec2 TURN;
vec2 toWorld(vec2 d){ return vec2(TURN.x * d.x - TURN.y * d.y, TURN.y * d.x + TURN.x * d.y); }
vec2 toEye(vec2 d){ return vec2(TURN.x * d.x + TURN.y * d.y, TURN.x * d.y - TURN.y * d.x); }
uniform vec2 SPAN;   // fits a height in the frame onto a picture that covers more or less than the frame
vec4 framed(vec4 p){ return vec4(p.x, p.y * SPAN.x + p.w * SPAN.y, p.zw); }
`,
    set(gl, u) { gl.uniform3f(u.EYE, EX.x, EX.z, EX.h); gl.uniform2f(u.TURN, c, s); if (u.SPAN) gl.uniform2f(u.SPAN, span[0], span[1]); },
    // which heights of the frame the picture being drawn covers (0 to 1 is the frame itself)
    cover(lo, hi) { span = [1 / (hi - lo), 1 - (1 - 2 * lo) / (hi - lo)]; },
    // the water: wet while any of it is over the lens, under when all of it is. line: where it crosses the frame at u, given
    // the frame's first and last heights on screen; everything below the line is under water
    get wet() { return EX.h < LENS && coded(); }, get under() { return EX.h < -LENS && coded(); }, LENS,
    line: (u, lo, hi, T) => HZ + (EX.h > 0 ? (hi - HZ + .06) : (HZ - lo + .06)) * EX.h / LENS + .012 * Math.sin(u * 9 + T * 1.3) + .006 * Math.sin(u * 23 - T * 2.1),
    toWorld: (x, z) => [EX.x + c * x - s * z, EX.z + s * x + c * z],       // from the eye's own right and ahead
    toEye: (x, z) => { x -= EX.x; z -= EX.z; return [c * x + s * z, c * z - s * x]; },
    // a point of the sea, from where it is in the frame, and back (null: it is behind us)
    seaAt(u, v) { const q = (v - HZ) * F / EX.h; return EX.toWorld((u - .5) * AF / q, 1 / q); },
    frameAt(x, z) { const [a, b] = EX.toEye(x, z); return b < .2 ? null : [.5 + a / (AF * b), HZ + EX.h / (F * b)]; },
    // something in the sky, endlessly far: where it stands in the frame now, given where it stood when we faced ahead
    skyAt(u, v) { const a = (u - .5) * AF, x = c * a + s, z = c - s * a; return z < .1 ? null : [.5 + x / (AF * z), HZ - (HZ - v) / z]; },
    home() { goal.turn = Math.round(goal.turn / FULL) * FULL; goal.h = 1; goal.z = 1; goal.x = goal.y = 0; },
    goal, step, stars,
  });

  // The painting is only ever leaned, never walked around: what is wanted and what is shown both stay beside its front. Which
  // front (each full turn has one) goes by what is shown, never by what a flick asks for, so nothing can carry it round.
  // Coming from the coded sea, facing any way, this turns it to the front at once.
  function lean() {
    const L = LIMITS.painted, front = Math.round(now.turn / FULL) * FULL;
    for (const v of [goal, now]) { v.turn = front + clamp(v.turn - front, -L.turn, L.turn); v.h = clamp(v.h, L.low, L.high); }
  }
  function step(dt) {
    if (painted()) lean();
    else if (coded()) goal.h = clamp(goal.h, goal.h < LIMITS.coded.low ? lowest(EX.x, EX.z) : LIMITS.coded.low, LIMITS.coded.high);
    const k = 1 - Math.exp(-dt * 7);
    for (const f in now) now[f] = Math.abs(goal[f] - now[f]) < (f === "x" || f === "y" ? .05 : 1e-4) ? goal[f] : now[f] + (goal[f] - now[f]) * k;
    EX.turn = now.turn; EX.h = now.h; c = Math.cos(now.turn); s = Math.sin(now.turn);
    if (now.turn % FULL === 0) { c = 1; s = 0; }
    // under water the zoom becomes a swim towards the stones; on the way down one turns into the other
    let swim = coded() ? clamp((.1 - now.h) / .3, 0, 1) : 0; swim *= swim * (3 - 2 * swim);
    const far = swim && now.z > 1 ? Math.max(Math.min(1, nearest() / PIVOT.z), Math.pow(now.z, -swim)) : 1, px = PIVOT.x * far, pz = PIVOT.z * far;
    EX.x = PIVOT.x - (c * px - s * pz); EX.z = PIVOT.z - (s * px + c * pz);   // the pivot stays where it is in the frame
    if (now.h < 0 && coded()) EX.h = now.h = Math.max(now.h, lowest(EX.x, EX.z));        // the floor rises and falls under us
    EX.moved = s !== 0 || c !== 1 || now.h !== 1 || far !== 1;
    // the lens: index.html (applyView) scales the whole scene by it, so nothing slides against anything else
    const Z = window.ISLAND_ZOOM;
    const lens = Math.pow(now.z, 1 - swim), slid = now.z > 1.0005 ? (lens - 1) / (now.z - 1) : 0;
    if (lens > 1.0005) window.ISLAND_ZOOM = { z: lens, x: now.x * slid, y: now.y * slid, blur: coded() ? 0 : 3 * clamp((now.z - 1.3) / 2, 0, 1), user: true };
    else if (Z && Z.user) window.ISLAND_ZOOM = null;
  }

  // ---------- hands ----------
  const keep = () => { goal.x = clamp(goal.x, innerWidth * (1 - goal.z), 0); goal.y = clamp(goal.y, innerHeight * (1 - goal.z), 0); };   // never past the edge of the scene
  function zoomAt(z, x, y) {
    z = clamp(z, 1, ZOOM_MAX); const k = z / goal.z;
    goal.x = x - (x - goal.x) * k; goal.y = y - (y - goal.y) * k; goal.z = z; keep();
  }
  function turnBy(dx, dy) {
    const near = 1 / Math.sqrt(goal.z);
    goal.turn -= dx * near * 4.2 / clamp(innerWidth, 640, 1500);
    goal.h += dy * near * .0042 * clamp(goal.h, .4, 3);
    if (painted()) lean();
  }
  const busy = () => !!(window.TREE && TREE.intro);
  const UI = "button, a, input, .pstar, .moon-card, .skyev-card, .sheet, .trainer, .controls";
  const onUI = (e) => !!(e.target.closest && e.target.closest(UI));
  if (!params.has("nozoom")) {
    const on = new Map(); let drag = null, pinch = null;
    const two = () => { const [p, q] = [...on.values()]; return { d: Math.hypot(p.x - q.x, p.y - q.y) || 1, x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; };
    const scene = document.getElementById("scene");
    addEventListener("pointerdown", (e) => {
      if (onUI(e) || busy() || (e.pointerType === "mouse" && e.button)) return;
      on.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (on.size === 2) { pinch = two(); drag = null; }
      else if (on.size === 1) drag = { x: e.clientX, y: e.clientY, going: false, vx: 0, vy: 0, t: e.timeStamp };
    });
    addEventListener("pointermove", (e) => {
      const p = on.get(e.pointerId); if (!p) return;
      p.x = e.clientX; p.y = e.clientY;
      if (on.size === 2 && pinch) { const q = two(); goal.x += q.x - pinch.x; goal.y += q.y - pinch.y; zoomAt(goal.z * q.d / pinch.d, q.x, q.y); pinch = q; return; }
      if (!drag) return;
      const dx = p.x - drag.x, dy = p.y - drag.y;
      if (!drag.going) { if (Math.hypot(dx, dy) < 6) return; drag.going = true; scene.classList.add("moving"); }   // a tap is not a drag
      const dt = Math.max(4, e.timeStamp - drag.t);
      drag.vx += (dx / dt - drag.vx) * .4; drag.vy += (dy / dt - drag.vy) * .4;
      turnBy(dx, dy); drag.x = p.x; drag.y = p.y; drag.t = e.timeStamp;
    });
    const up = (e) => {
      if (!on.delete(e.pointerId)) return;
      if (drag && drag.going && !calm && e.type === "pointerup" && e.timeStamp - drag.t < 80) turnBy(drag.vx * 160, drag.vy * 70);   // it glides on a little
      drag = pinch = null; scene.classList.remove("moving");
      if (on.size === 1) { const p = [...on.values()][0]; drag = { x: p.x, y: p.y, going: true, vx: 0, vy: 0, t: e.timeStamp }; }   // one finger left: it goes on turning
    };
    addEventListener("pointerup", up); addEventListener("pointercancel", up);
    addEventListener("wheel", (e) => {
      if (busy() || (e.target.closest && e.target.closest(".sheet, .trainer"))) return;
      e.preventDefault(); zoomAt(goal.z * Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0015)), e.clientX, e.clientY);
    }, { passive: false });
    addEventListener("dblclick", (e) => { if (onUI(e) || busy()) return; if (goal.z > 1.5) EX.home(); else zoomAt(3, e.clientX, e.clientY); });
    addEventListener("keydown", (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || busy() || (e.target.closest && e.target.closest("input, textarea, .sheet, .trainer"))) return;
      const mid = [innerWidth / 2, innerHeight / 2];
      const act = { ArrowLeft: () => turnBy(60, 0), ArrowRight: () => turnBy(-60, 0), ArrowUp: () => turnBy(0, 40), ArrowDown: () => turnBy(0, -40),
        "+": () => zoomAt(goal.z * 1.25, ...mid), "=": () => zoomAt(goal.z * 1.25, ...mid), "-": () => zoomAt(goal.z / 1.25, ...mid), 0: EX.home }[e.key];
      if (act) { act(); e.preventDefault(); }
    });
    addEventListener("resize", keep);
    const css = document.createElement("style");
    css.textContent = ".scene{touch-action:none;cursor:grab;-webkit-user-select:none;user-select:none}.scene.moving{cursor:grabbing!important}";
    document.head.appendChild(css);
  }

  // ---------- the night sky, turned ----------
  // Its canvas (night-sky.js) is one screen wide. While we face another way it is copied beside itself, every other copy
  // mirrored so no edge shows, and slid along: two screens to a full turn. (Its canvas must keep its picture between frames
  // for this: preserveDrawingBuffer in night-sky.js.)
  let wrap = null, src = null, shown = false;
  function stars(night) {
    const show = s !== 0 && night > .02;
    if (!show) { if (shown) { shown = false; wrap.style.display = "none"; src.style.opacity = ""; } return; }
    src = src && src.isConnected ? src : document.querySelector("#stars .hero-night-sky-canvas"); if (!src || !src.width) return;
    if (!wrap) { wrap = document.createElement("canvas"); wrap.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none"; document.getElementById("stars").appendChild(wrap); }
    if (!shown) { shown = true; wrap.style.display = ""; src.style.opacity = "0"; }
    const W = src.width, H = src.height, g = wrap.getContext("2d");
    if (wrap.width !== W || wrap.height !== H) { wrap.width = W; wrap.height = H; }
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
    const off = now.turn / Math.PI * W, first = Math.floor(-off / W);
    for (let i = first; i <= first + 1; i++) { const x = i * W + off; if (i % 2) g.setTransform(-1, 0, 0, 1, x + W, 0); else g.setTransform(1, 0, 0, 1, x, 0); g.drawImage(src, 0, 0); }
  }
  step(0);
})();
