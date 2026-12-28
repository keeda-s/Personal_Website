// Moving around the far islands and the near one: first the map of the far ones, then the camera.

// ---------- the far islands ----------
// The one map of them: where each lies, its shoreline and the sea floor round it, for the page and, as GLSL, for the sea's shaders.
// What stands on them is made later, by far-isles.js.
(function () {
  "use strict";
  // r: how far its shore is from its middle; long, turn: it is that many times longer one way, and which way that lies; ph: the shape
  // of its bays; top: how high its ground rises. rocks: [x, z, how wide, how high, how deep, turned, which stone, sunk by].
  // palms and trees: how many; reach: the palms keep to this part of the way out to the shore
  const LIST = [
    { name: "cay", x: -60, z: 76, r: 4.3, long: 1.3, turn: .3, ph: 1.7, top: .55, y: 1.5, palms: 13, trees: 4, reach: .62, seed: 11,
      rocks: [[3.6, -1.6, .9, .6, .7, .4, 0, .1], [4.5, -1, .55, .42, .6, 1.2, 2, .06], [-4.6, .9, .7, .5, .55, 2, 1, .1]] },
    { name: "green", x: 84, z: 60, r: 5, long: 1.2, turn: -.4, ph: 4.1, top: 2.3, y: 2.2, palms: 9, trees: 34, reach: .84, seed: 23,
      rocks: [[-3.4, -2.6, 1.5, 1.5, 1.2, .3, 0, .3], [-4.6, -1.9, 1, .9, .9, 1.4, 1, .2], [-2.1, -3.6, .9, .7, .8, 2.2, 2, .15], [1.1, .6, 1.5, 2.1, 1.3, .9, 3, -1.5], [2.3, 0, 1, 1.3, 1, 2, 1, -1.3], [4.9, 1.6, 1.1, .9, .9, .1, 0, .2], [3.6, -3, .6, .5, .7, 3, 2, .1]] },
    { name: "tors", x: -97, z: 26, r: 4.2, long: 1.35, turn: .2, ph: 2.6, top: .8, y: 2.6, palms: 3, trees: 6, reach: .7, seed: 31,
      rocks: [[-1.9, .5, 2.3, 2, 1.7, .2, 3, .35], [1.3, .3, 2.5, 2.7, 1.9, 1.3, 0, .5], [3.6, .7, 1.5, 1.4, 1.5, 2.4, 2, .3], [-4, -.5, 1.3, .9, 1.1, .8, 1, .25], [-.3, -1.5, 1.7, 1.1, 1.2, 1.9, 2, .25], [2.6, -1.4, 1.2, .7, 1, .4, 3, .15], [-2.2, -2, 1, .5, .8, 2.7, 0, .1], [4.9, -.5, .9, .6, .8, 1.6, 1, .1], [-1.2, .5, 1.1, .8, .9, .9, 1, -2.6]] },
    { name: "needles", x: 62, z: -58, r: 3.3, long: 1.25, turn: .9, ph: .4, top: .7, y: 3, palms: 2, trees: 9, reach: .6, seed: 43,
      rocks: [[.4, .3, 1.5, 4.7, 1.3, .3, 1, .4], [-1.3, .1, 1.1, 3.3, 1.1, 1.5, 3, .3], [2, -.3, 1, 2.4, 1, 2.3, 1, .3], [-2.6, .5, .9, 1.8, .8, .7, 0, .2], [.3, -1.5, 1.1, 1, .9, 2.9, 2, .2], [2.9, .7, .8, 1.1, .8, .2, 3, .2], [-1.4, -1.6, .7, .6, .7, 1, 0, .1]] },
    { name: "bank", x: -36, z: -90, r: 3.8, long: 1.7, turn: -.25, ph: 5.2, top: .34, y: 1.2, palms: 3, trees: 0, reach: .3, seed: 57,
      rocks: [[4.9, .4, .6, .35, .5, .7, 2, .08], [5.7, .1, .4, .26, .36, 1.9, 0, .05]] },
    { name: "crown", x: 104, z: -10, r: 4.8, long: 1.15, turn: 1.1, ph: 3.3, top: 1.5, y: 2.6, palms: 10, trees: 20, reach: .8, seed: 71,
      rocks: [[0, .6, 2.2, 2.6, 1.8, .5, 0, -1.1], [-1.7, 0, 1.4, 1.9, 1.2, 1.6, 3, -.9], [1.9, .3, 1.3, 1.5, 1.3, 2.6, 2, -.9], [.6, .7, 1.1, 1, 1, .1, 1, -3.4], [-3.6, -2.2, 1.2, 1, 1, .9, 1, .2], [3.4, -2.6, 1.3, 1.1, 1.1, 2.1, 0, .2], [2.2, -3.6, .7, .5, .6, 1.4, 2, .1], [-4.8, .8, .9, .8, .9, 0, 3, .1]] },
  ];
  LIST.forEach((o) => { o.c = Math.cos(o.turn); o.s = Math.sin(o.turn); o.tall = Math.max(o.top + (o.palms ? 2.2 : 0), ...o.rocks.map((q) => 1.2 * q[3] - q[7])); o.wide = o.r * o.long; });

  const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  // how far a point is outside an island's shore (less than nothing: inland), and the sea floor there: a wide shelf of pale sand, then the drop
  const bays = (an, ph) => .13 * Math.sin(an * 3 + ph) + .08 * Math.sin(an * 5 + 2.1 * ph) + .04 * Math.sin(an * 11 + 3.3 * ph);
  function shore(o, x, z) {
    x -= o.x; z -= o.z; const a = (o.c * x + o.s * z) / o.long, b = o.c * z - o.s * x;
    return Math.hypot(a, b) - o.r * (1 + bays(Math.atan2(b, a + 1e-4), o.ph));
  }
  const under = (d) => -(.3 * Math.max(d, 0) + .5 * ss(1, 4, d) + 7 * ss(4.4, 7, d) + 60 * ss(6.4, 16, d)) + .3 * Math.max(-d, 0);
  const nearest = (x, z) => LIST.reduce((a, b) => (Math.hypot(a.x - x, a.z - z) < Math.hypot(b.x - x, b.z - z) ? a : b));
  const ISLES = window.ISLES = {
    list: LIST, shore, nearest, ready: false,            // ready: they stand on the horizon (world.js says so)
    here: LIST[0],                                       // the one whose shallows the sea draws: explore.js says which
    floor: (x, z) => under(shore(nearest(x, z), x, z)),
    GLSL: `uniform vec4 ISLE, ISLEB;   // x, z, r, ph; long, cos and sin of how it is turned
float isleOut(vec2 P){ P -= ISLE.xy; vec2 q = vec2((ISLEB.y * P.x + ISLEB.z * P.y) / ISLEB.x, ISLEB.y * P.y - ISLEB.z * P.x); float an = atan(q.y, q.x + .0001);
  return length(q) - ISLE.z * (1. + .13 * sin(an * 3. + ISLE.w) + .08 * sin(an * 5. + 2.1 * ISLE.w) + .04 * sin(an * 11. + 3.3 * ISLE.w)); }
float isleFloor(vec2 P){ vec2 e = P - ISLE.xy; if (dot(e, e) > 900.) return -99.; float d = isleOut(P);
  return -(.3 * d + .5 * smoothstep(1., 4., d) + 7. * smoothstep(4.4, 7., d) + 60. * smoothstep(6.4, 16., d)); }
`,
    set(gl, u) { const o = ISLES.here; if (!u.ISLE) return; gl.uniform4f(u.ISLE, o.x, o.z, o.r, o.ph); gl.uniform4f(u.ISLEB, o.long, o.c, o.s, 0); },
    bays,
  };
})();

// Moving around the island: where the visitor's eyes are, and the hands that move them.
//   drag           sideways walks around the tree; down goes down through the surface into the sea; up climbs over the island, to look down on it
//   trackpad       two fingers move the view just as a drag does; a pinch zooms
//   wheel, pinch   goes in to the tree, wherever the pointer is: the tree is the middle of everything here;
//                  or out, which steps back from it and up, until the island is a small thing in a wide sea
//   double tap     goes in to the tree, or back to where you started
//   a far island   touched, or zoomed in on where it stands on the horizon: the view flies there, and that island is the middle
//                  of everything, with all of the above around it. Touch or zoom in on home from there, double tap, press 0 or
//                  zoom all the way out, and it flies back
//   arrows, + - 0  the same from the keyboard
// Under water zooming swims closer instead: there the water itself hides what is far away.
// The scene opens as a level view, and the page's own layout (index.html, applyView) is the lens. Looking up into the sky slides
// that view down the screen, the way a view camera does, so nothing bends or leans. Climbing over the island is a real tilt: the
// eye swings up and over the tree, and the tree stays where it was on the screen. The sky, which is flat pictures, slides up out of it.
// Everything here is in the scene's units: x across, z away from where the page opens, the sea at height 0.
// Until someone moves, the eye is at x 0, z 0, one unit up, facing +z, and every formula below gives back the old picture.
// The coded sea (sea-code.js) can be seen from all round. The painted one is a picture from the front, so with it the
// eye only leans a little to each side.
(function () {
  "use strict";
  const HZ = .5911, F = 2.2, A = 1928 / 1072, AF = A * F;     // the page's camera, as in index.html
  const PIVOT = { x: -3.9, z: 9.7, y: 4.8 };                   // the tree (FORM.tree in world.js) and how high its middle stands
  const LIMITS = { coded: { low: .4, high: 1 },   // low: until the water below can be drawn, see lowest()
     painted: { turn: .065, low: .9, high: 1.2, up: .06 } };
  const OVER = 1.72, ABOVE = 1.05;                             // how far over the tree the eye can swing at most (radians; 0 is where the page opens, the most looks straight down), and how much further off it is at the top
  const CLIMB = 1.7, DEEPEST = -30;                            // how much the eye rises for each time further back it stands, and how deep it can go
  const LENS = .16;                                            // how far either side of the surface it still crosses the picture
  const STONE = { x: 2.9, z: 10 };                              // the tall stone
  const BEHIND = 70 * Math.PI / 180;                           // facing this way, the tall stone stands in front of the tree
  const ZOOM_MAX = 3.5, ZOOM_OUT = .3, FULL = Math.PI * 2;
  const params = new URLSearchParams(location.search);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  const rise = (params.get("rise") || "").trim();              // a number, and 0 is one: the eye at the water
  const now = { turn: 0, h: 1, z: 1, look: 0, over: 0 };       // what is on screen; look: up into the sky, in frame heights; over: how far up over the island we have swung
  const goal = { turn: (+params.get("turn") || 0) * Math.PI / 180, h: rise && isFinite(rise) ? +rise : 1, z: +params.get("uz") || 1, look: +params.get("look") || 0, over: (+params.get("over") || 0) * Math.PI / 180 };
  Object.assign(now, goal);
  // off: how far the middle of everything has moved from the tree; at: which island that is, null
  // at home; trip: the flight between two of them
  const FAR = window.ISLES, off = { x: 0, z: 0 };
  const HOME = { name: "home", x: PIVOT.x, z: PIVOT.z, y: PIVOT.y, tall: 9, wide: 8 };
  let at = null, trip = null, middle = PIVOT.y, lens = 1, summit = OVER;      // summit: how far over it can swing from where it stands now, see step()
  let c = 1, s = 0, span = [1, 0], tilt = 0, tc = 1, ts = 0;
  const coded = () => EX.sea === "code", painted = () => EX.sea === "paint";
  const lowest = (x, z) => (window.SEACODE && SEACODE.deep && SEACODE.deep() ? Math.max(DEEPEST, SEACODE.floor(x, z) + .15) : LIMITS.coded.low);
  // would the eye, or the near water around it, be inside a stone here? Under the tide the stones are the sea's own (sea-life.js)
  function blocked(x, z, y) {
    if (off.x || off.z) return FAR.floor(x, z) > y - .5;
    const S = window.TREE && TREE.stones, M = window.SEALIFE && SEALIFE.map; if (!S) return false;
    return M && M.wall ? M.wall(S.dist).clear({ x, y, z }, 1.2) : S.dist(x, Math.max(y, -.8), -z) < 1.2;
  }

  const EX = (window.EXPLORE = {
    x: 0, z: 0, h: 1, turn: 0, moved: false,
    back: 0,   // how much further from the tree we stand than where the page opens
    sea: "",   // which sea is being drawn, "code" or "paint": index.html says so before every frame. Empty until the first one
    // for the shaders: EYE is where the eyes are (x, z, height), TURN which way they face, TILT how far down they look
    GLSL: `uniform vec3 EYE; uniform vec2 TURN, TILT;
const float FARTHEST = 80.;   // how far off the stones, the reef and the animals are still drawn under water
float toDepth(float Z){ return (Z / FARTHEST * 2. - 1.) * Z; }                // gl_Position.z for something Z ahead of us: everything that draws there uses it,
float fromDepth(float d){ return d < .9995 ? d * FARTHEST : 1e3; }            // and everything that reads the depth picture gets Z back with this (1e3: nothing there)
vec2 toWorld(vec2 d){ return vec2(TURN.x * d.x - TURN.y * d.y, TURN.y * d.x + TURN.x * d.y); }
vec2 toEye(vec2 d){ return vec2(TURN.x * d.x + TURN.y * d.y, TURN.x * d.y - TURN.y * d.x); }
// a line of sight (right, up, ahead) through the picture, as if we looked level; and a point seen level, as it is with our eyes tilted
vec3 sight(vec2 d){ return vec3(d.x, d.y * TILT.x - TILT.y, d.y * TILT.y + TILT.x); }
vec3 tipped(vec3 p){ return vec3(p.x, p.y * TILT.x + p.z * TILT.y, p.z * TILT.x - p.y * TILT.y); }
uniform vec2 SPAN;   // fits a height in the frame onto a picture that covers more or less than the frame
vec4 framed(vec4 p){ return vec4(p.x, p.y * SPAN.x + p.w * SPAN.y, p.zw); }
`,
    set(gl, u) { gl.uniform3f(u.EYE, EX.x, EX.z, EX.h); gl.uniform2f(u.TURN, c, s); if (u.TILT) gl.uniform2f(u.TILT, tc, ts); if (u.SPAN) gl.uniform2f(u.SPAN, span[0], span[1]); FAR.set(gl, u); },
    // which heights of the frame the picture being drawn covers (0 to 1 is the frame itself)
    cover(lo, hi) { span = [1 / (hi - lo), 1 - (1 - 2 * lo) / (hi - lo)]; },
    // the water: wet while any of it is over the lens, under when all of it is. line: where it crosses the frame at u, given
    // the frame's first and last heights on screen; everything below the line is under water
    get wet() { return EX.h < LENS && coded(); }, get under() { return EX.h < -LENS && coded(); }, LENS,
    line: (u, lo, hi, T) => HZ + (EX.h > 0 ? (hi - HZ + .06) : (HZ - lo + .06)) * EX.h / LENS + .012 * Math.sin(u * 9 + T * 1.3) + .006 * Math.sin(u * 23 - T * 2.1),
    toWorld: (x, z) => [EX.x + c * x - s * z, EX.z + s * x + c * z],       // from the eye's own right and ahead
    toEye: (x, z, y = 0) => { x -= EX.x; z -= EX.z; const b = c * z - s * x; return [c * x + s * z, tilt ? b * tc - (y - EX.h) * ts : b]; },   // y: its height, which counts once we look down
    // a point of the sea, from where it is in the frame, and back (null: it is behind us)
    seaAt(u, v) { const b = (HZ - v) * F, q = (ts - b * tc) / EX.h; return EX.toWorld((u - .5) * AF / q, (b * ts + tc) / q); },
    frameAt(x, z) { const [a, b] = EX.toEye(x, z); if (b < .2) return null; const lvl = c * (z - EX.z) - s * (x - EX.x); return [.5 + a / (AF * b), HZ - (lvl * ts - EX.h * tc) / (F * b)]; },
    // any point of the scene (x, its height y, z): where it stands in the frame now, and how far ahead of us it is; null behind us.
    // The same sum as the shaders do (toEye, tipped), so what the page finds under a pointer is what is drawn there
    pointAt(x, y, z) { const dx = x - EX.x, dz = z - EX.z, a = c * dx + s * dz, lvl = c * dz - s * dx, up = y - EX.h, b = lvl * tc - up * ts; return b < .2 ? null : [.5 + a / (AF * b), HZ - (up * tc + lvl * ts) / (F * b), b]; },
    get tilted() { return tilt > 0; }, get tilt() { return tilt; },
    get lift() { return tilt ? (tc > .1 ? Math.min(3, ts / tc / F) : 3) : 0; },   // how far the horizon, and the sky with it, has gone up the frame, in its heights
    get horizon() { return HZ - EX.lift; },
    // something in the sky, endlessly far: where it stands in the frame now, given where it stood when we faced ahead
    skyAt(u, v) { const a = (u - .5) * AF, x = c * a + s, z = c - s * a; return z < .1 ? null : [.5 + x / (AF * z), EX.horizon - (HZ - v) / z]; },
    // a direction in the sky (radians: az to the right of the way the page opens, el up from the horizon), in the frame now. Heights
    // are laid out evenly, as in a panorama: a flat picture never reaches overhead, and would stretch the sun and the moon on the way
    skyDir(az, el) { const k = Math.cos(az + now.turn); return k < .1 ? null : [.5 + Math.tan(az + now.turn) / AF, EX.horizon - el / F]; },
    // turn and look there, the short way round, from above the water and with the whole island in view; it comes to stand in open
    // sky, in the middle of the screen or, where the tree or the tall stone would hide it there, beside them
    lookAt(az, el) {
      goal.h = goal.z = 1; goal.over = 0; if (!EX.base) return;
      let at = framing(1, 0); goal.look = clamp((innerHeight * .4 - at.y) / at.H - HZ + el / F, 0, up(1)); at = framing(1, goal.look);
      const facing = (across) => Math.atan(((innerWidth * across - at.x) / at.W - .5) * AF) - az;
      const hidden = (turn) => {
        const u = .5 + Math.tan(az + turn) / AF, [x, z, c, s] = standing(turn, orbit(turn)), dx = STONE.x - x, dz = STONE.z - z, b = c * dz - s * dx;
        return (el < .95 && Math.abs(u - .5 - PIVOT.x / (AF * PIVOT.z)) < .1) || (b > 1 && el < 8.5 / b && Math.abs(u - .5 - (c * dx + s * dz) / (AF * b)) < 1.1 / b);
      };
      const to = facing([.5, .6, .4, .7, .3, .8, .2, .88, .12].find((x) => !hidden(facing(x))) || .5) - now.turn;
      goal.turn = now.turn + Math.atan2(Math.sin(to), Math.cos(to));
    },
    get look() { return seen; },   // how far the view is slid down the screen now, in frame heights
    get up() { return Math.max(goal.look, now.look) > 0; }, UP: () => reach(1),
    base: null,                    // the page's layout as it opens: { scale, OX, OY, EXT, W, H }, from index.html
    get far() { return Math.min(1, Math.hypot(off.x, off.z) / 50); },   // 0 at home, 1 well away from it: what lives round the home island is then too far off to be seen
    get offX() { return off.x; }, get offZ() { return off.z; },
    get isle() { return at; }, get flying() { return !!trip; }, travel, isleAt,
    home() { if (at) return travel(null); goal.turn = Math.round(goal.turn / FULL) * FULL; goal.h = 1; goal.z = 1; goal.look = goal.over = 0; },
    goal, step, stars,
  });
  let seen = 0;

  // where the frame lies on the screen, zoomed and looking up or down: the one place that decides it. The tree moves to the middle
  // of the screen as we come closer; only as we look right up past it, the sky straight above does; and the frame's edges stay off screen
  function framing(z, look) {
    const B = EX.base, w = innerWidth, h = innerHeight, W = B.W * B.scale, H = B.H * B.scale;
    const u = .5 + PIVOT.x / (AF * PIVOT.z), v = HZ - (middle - 1) / (F * PIVOT.z), mid = (from, to, k) => from + (to - from) * k * k * (3 - 2 * k);
    const near = clamp((z - 1) / 1.2, 0, 1), y = clamp(mid(B.OY + v * H, h * .52, near) - v * H * z, h - H * (1 + B.EXT) * z, Math.max(0, B.OY * z));
    const tree = mid(B.OX + u * W, w / 2, near) - u * W * z, top = look > 0 ? clamp(look / (highest(y, H * z) || 1) * 2 - 1, 0, 1) : 0;
    return { x: clamp(mid(tree, w / 2 - .5 * W * z, top), w - W * z, 0), y: y + look * H * z, W: W * z, H: H * z };
  }
  // how far back we stand, 1 as the page opens: on the side where the tall stone comes between us and the tree further, so it is
  // never a wall in our face; and where that is, with the way we face
  function orbit(turn) { const k = clamp((Math.cos(turn - BEHIND) - .4) / .6, 0, 1); return 1 + .45 * k * k * (3 - 2 * k); }
  function standing(turn, far, out = 1) {
    const c = Math.cos(turn), s = Math.sin(turn), px = PIVOT.x * far, pz = PIVOT.z * far * out;
    return [PIVOT.x - (c * px - s * pz), PIVOT.z - (s * px + c * pz), c, s];     // the tree stays where it is in the frame; zoomed out, it comes to the middle
  }
  // how far up we can look: until the sky straight overhead is well on screen, or the sea has all but left it
  const highest = (y, H) => Math.max(0, innerHeight * .3 - y - (HZ - Math.PI / 2 / F) * H, innerHeight * .94 - y - HZ * H) / H;
  function up(z) {
    if (painted()) return LIMITS.painted.up;
    return EX.base ? reach(Math.max(1, z)) : .6;
  }
  const reach = (z) => { const at = framing(z, 0); return highest(at.y, at.H); };

  // The painting is only ever leaned, never walked around: what is wanted and what is shown both stay beside its front. Which
  // front (each full turn has one) goes by what is shown, never by what a flick asks for, so nothing can carry it round.
  // Coming from the coded sea, facing any way, this turns it to the front at once.
  function lean() {
    const L = LIMITS.painted, front = Math.round(now.turn / FULL) * FULL;
    for (const v of [goal, now]) { v.turn = front + clamp(v.turn - front, -L.turn, L.turn); v.h = clamp(v.h, L.low, L.high); v.look = clamp(v.look, 0, L.up); v.over = 0; }
  }
  function step(dt) {
    if (painted()) lean();
    else if (coded()) goal.h = clamp(goal.h, goal.h < LIMITS.coded.low ? lowest(EX.x, EX.z) : LIMITS.coded.low, LIMITS.coded.high);
    goal.look = clamp(goal.look, 0, up(goal.z));
    if (painted()) goal.z = Math.max(1, goal.z);
    const k = 1 - Math.exp(-dt * 7);
    for (const f in now) now[f] = Math.abs(goal[f] - now[f]) < 1e-4 ? goal[f] : now[f] + (goal[f] - now[f]) * k;
    EX.turn = now.turn; c = Math.cos(now.turn); s = Math.sin(now.turn);
    if (now.turn % FULL === 0) { c = 1; s = 0; }
    // under water the zoom becomes a swim towards the stones; on the way down one turns into the other
    let swim = coded() ? clamp((.1 - now.h) / .3, 0, 1) : 0; swim *= swim * (3 - 2 * swim);
    const out = 1 / Math.min(1, now.z);                 // how many times further back than the page opens we have zoomed out to
    fly(dt);
    const stand = (far) => { [EX.x, EX.z] = now.turn % FULL ? standing(now.turn, far, out) : [PIVOT.x * (1 - far), PIVOT.z * (1 - far * out)]; EX.x += off.x; EX.z += off.z; };
    const back = at ? 1 : orbit(now.turn); let far = back; stand(far);
    if (swim && now.z > 1) for (const near = back * Math.pow(now.z, -swim); far > near;) {     // as close as we ask, or as the stones let us
      const next = Math.max(near, far - .03); stand(next); if (!blocked(EX.x, EX.z, now.h)) { far = next; continue; }
      let shut = next; for (let i = 0; i < 6; i++) { const m = (far + shut) / 2; stand(m); if (blocked(EX.x, EX.z, now.h)) shut = m; else far = m; }
      stand(far); break;
    }
    if (now.h < 0 && coded()) now.h = Math.max(now.h, lowest(EX.x, EX.z));        // the floor rises and falls under us
    // over the island: the eye swings up around the middle of the tree, and tilts down by as much. On the way under water it comes back to level
    let level = clamp((now.h - LENS) / (1 - LENS), 0, 1); level *= level * (3 - 2 * level);
    EX.h = now.h + level * CLIMB * (out - 1) + (trip ? trip.high : 0);
    const mx = PIVOT.x + off.x, mz = PIVOT.z + off.z;     // the middle of everything
    const dx = mx - EX.x, dz = mz - EX.z, x = c * dx + s * dz, z = c * dz - s * dx, y = EX.h - middle;       // the tree from here: to the side, ahead; and how far under or over its middle we are
    // the swing ends straight above the middle, if it gets there before OVER: past that the eye would go down the far side, and
    // the way back would start with a rise. The higher it starts (zoomed out, or over a low island), the sooner it is there
    summit = Math.min(OVER, Math.atan2(z, y)); goal.over = clamp(goal.over, 0, summit); now.over = Math.min(now.over, summit);
    seen = now.look; tilt = coded() ? now.over * level : 0; tc = Math.cos(tilt); ts = Math.sin(tilt);
    if (tilt) {
      const k = 1 + (ABOVE - 1) * ts;
      const side = x * k, ahead = (z * tc - y * ts) * k;
      EX.h = middle + (y * tc + z * ts) * k;
      EX.x = mx - (c * side - s * ahead); EX.z = mz - (s * side + c * ahead);
    }
    EX.back = Math.max(0, Math.hypot(EX.x - mx, EX.z - mz, tilt ? EX.h - middle : 0) - Math.hypot(PIVOT.x, PIVOT.z));
    EX.moved = off.x !== 0 || off.z !== 0 || s !== 0 || c !== 1 || EX.h !== 1 || far !== 1 || out !== 1;
    // the lens: index.html (applyView) scales the whole scene by it, so nothing slides against anything else
    const Z = window.ISLAND_ZOOM;
    lens = Math.pow(Math.max(1, now.z), 1 - swim); const B = EX.base;
    if (B && (lens > 1.0005 || Math.abs(seen) > 1e-4)) { const to = framing(lens, seen); window.ISLAND_ZOOM = { z: lens, x: to.x - B.OX * lens, y: to.y - B.OY * lens, blur: coded() ? 0 : 3 * clamp((now.z - 1.3) / 2, 0, 1), user: true }; }
    else if (Z && Z.user) window.ISLAND_ZOOM = null;
  }

  // ---------- the far islands ----------
  // to one of the far islands, or null for home: up over what we leave, across, and down to the shore, facing the way we go
  function travel(isle) {
    if (!FAR.ready || !coded() || trip || isle === at) return false;
    const to = isle || HOME, dx = to.x - PIVOT.x - off.x, dz = to.z - PIVOT.z - off.z, d = Math.hypot(dx, dz);
    trip = { t: 0, long: calm ? .01 : 2.6 + d / 60, from: { ...off }, dx, dz, y0: middle, y1: to.y, isle, high: 0 };
    let way = Math.atan2(-dx, dz) - now.turn; way = isle ? Math.atan2(Math.sin(way), Math.cos(way)) : Math.round(now.turn / FULL) * FULL - now.turn;      // home is come back to as the page opens it
    goal.turn = now.turn + way; goal.h = goal.z = 1; goal.look = goal.over = 0;
    if (isle && window.TREE && TREE.isle) TREE.isle(isle);     // the full island is made on the way there
    return true;
  }
  function fly(dt) {
    if (!trip) return;
    const f = trip; f.t = Math.min(1, f.t + Math.min(dt, .1) / f.long);
    const k = f.t * f.t * f.t * (f.t * (f.t * 6 - 15) + 10), e = (a, b) => { const x = clamp((f.t - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
    off.x = f.from.x + f.dx * k; off.z = f.from.z + f.dz * k; f.high = 12 * e(0, .3) * (1 - e(.55, 1)); middle = f.y0 + (f.y1 - f.y0) * k;
    const near = k > .5 ? f.isle : at || f.isle; if (near) FAR.here = near;
    if (f.t < 1) return;
    at = f.isle; trip = null; if (!at) off.x = off.z = 0;
  }
  // the island (or, from another one, home) under a point of the screen, or null
  function isleAt(x, y, reach = 14) {
    const B = EX.base; if (!FAR.ready || !B || !coded() || trip || EX.under) return null;
    const to = lens > 1.0005 || Math.abs(seen) > 1e-4 ? framing(lens, seen) : { x: B.OX, y: B.OY, W: B.W * B.scale, H: B.H * B.scale };
    let best = null, nearest = 1e9;
    for (const o of at ? [HOME, ...FAR.list] : FAR.list) {
      if (o === at) continue;
      const p = EX.pointAt(o.x, o.tall / 2, o.z); if (!p) continue;
      const px = to.H / (F * p[2]), dx = Math.abs(x - to.x - p[0] * to.W), dy = Math.abs(y - to.y - p[1] * to.H);
      if (dx < o.wide * px + reach && dy < o.tall / 2 * px + reach && p[2] < nearest) { best = o; nearest = p[2]; }
    }
    // what stands nearer there, on the island we are at, is what is really touched
    return best && window.TREE && TREE.covers && TREE.covers(x, y, nearest - best.wide) ? null : best;
  }
  const go = (o) => travel(o === HOME ? null : o);

  // ---------- hands ----------
  // Zooming in with the pointer on a far island goes to it, and zooming out past the end goes home. pull: how far that has been asked for
  let pull = 1, pulled = null, pullAt = -1e9;
  function zoomAt(z, x, y, t) {
    if (trip) return;
    const k = z / goal.z, o = k > 1 ? isleAt(x, y, 22) : at && k < 1 && goal.z <= ZOOM_OUT ? HOME : null;
    if (!o) { pull = 1; pulled = null; return zoomTo(z); }
    if (o !== pulled || t - pullAt > 1500) pull = 1;
    pulled = o; pullAt = t; pull *= Math.max(k, 1 / k);
    if (pull > (k > 1 ? 1.1 : 1.6)) { pull = 1; pulled = null; go(o); }
  }
  const zoomTo = (z) => { goal.z = clamp(z, painted() ? 1 : ZOOM_OUT, ZOOM_MAX); };
  const lensGoal = () => Math.max(1, goal.z);                                  // zoomed out, nothing on screen moves slower under the finger
  function turnBy(dx, dy) {
    if (trip) return;
    goal.turn -= dx / Math.sqrt(lensGoal()) * 4.2 / clamp(innerWidth, 640, 1500);
    nod(dy);
    if (painted()) lean();
  }
  // One line from straight above the island to the deep, dy px of a drag along it: down, and the eye comes down over the tree to
  // where the page opens, on through the surface and into the sea; up is the way back. The sky is looked up at only from the
  // moon's card (lookAt); from there a drag either way first comes back out of it, and then goes on its own way.
  function nod(dy) {
    const px = innerHeight && EX.base ? EX.base.H * EX.base.scale * lensGoal() : 900, slow = Math.sqrt(lensGoal());
    if (painted()) return lower(dy, px, slow);
    if (goal.look > 0) {
      const rest = Math.abs(dy) - goal.look * px; goal.look = Math.max(0, -rest / px);
      if (rest <= 0) return; dy = Math.sign(dy) * rest;
    }
    if (goal.h < 1 || (dy > 0 && !goal.over)) {                // near the surface and in the water: slowly by the surface, faster in the deep
      const rate = .0042 * clamp(Math.abs(goal.h), .6, 6) / slow, h = goal.h - dy * rate;
      goal.h = Math.min(1, h); if (h <= 1) return; dy = (1 - h) / rate;
    }
    const rate = 2.2 / clamp(innerHeight, 480, 1100) / slow, over = goal.over - dy * rate;     // radians a pixel: from the opening view to the top in a little over half a screen
    goal.over = clamp(over, 0, summit);
    if (over < 0) nod(-over / rate);
  }
  // the painting has no view from above and none from below: it leans, up into its sky or a little down
  function lower(dy, px, slow) {
    const top = LIMITS.painted.high;
    if (dy > 0 && goal.h < top) { const rate = .0042 / slow, h = goal.h + dy * rate; goal.h = Math.min(top, h); dy = Math.max(0, h - top) / rate; }
    const look = goal.look + dy / px; goal.look = clamp(look, 0, up(goal.z));
    if (look < 0) goal.h += look * px * .0042 / slow;
  }
  const busy = () => !!(window.TREE && TREE.intro);
  const UI = "button, a, input, .pstar, .moon-card, .skyev-card, .sheet, .trainer, .controls";
  const onUI = (e) => !!(e.target.closest && e.target.closest(UI));
  if (!params.has("nozoom")) {
    const on = new Map(); let drag = null, pinch = null;
    const two = () => { const [p, q] = [...on.values()]; return { d: Math.hypot(p.x - q.x, p.y - q.y) || 1, x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; };
    const scene = document.getElementById("scene");
    // a tap on a far island, with no card open and nothing of the sky's there: what a tap means anywhere else comes first
    let went = -1e9;
    const carded = () => { const s = document.getElementById("sheet"); return !!(s && s.dataset && s.dataset.open); };
    const tapped = (e) => { const o = isleAt(e.clientX, e.clientY, e.pointerType === "touch" ? 20 : 8); return o && !(window.SKYEVENTS && SKYEVENTS.at(e.clientX, e.clientY)) ? o : null; };
    addEventListener("pointerdown", (e) => {
      if (onUI(e) || busy() || (e.pointerType === "mouse" && e.button)) return;
      on.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (on.size === 2) { pinch = two(); drag = null; }
      else if (on.size === 1) drag = { x: e.clientX, y: e.clientY, going: false, vx: 0, vy: 0, t: e.timeStamp, t0: e.timeStamp, tap: !!e.isPrimary && !carded() };
    });
    addEventListener("pointermove", (e) => {
      if (!on.size && e.pointerType === "mouse") scene.classList.toggle("on-isle", !onUI(e) && !busy() && !carded() && !!tapped(e));
      const p = on.get(e.pointerId); if (!p) return;
      p.x = e.clientX; p.y = e.clientY;
      if (on.size === 2 && pinch) { const q = two(); zoomAt(goal.z * q.d / pinch.d, q.x, q.y, e.timeStamp); pinch = q; return; }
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
      if (drag && drag.tap && !drag.going && e.type === "pointerup" && e.timeStamp - drag.t0 < 500) { const o = tapped(e); if (o) { went = e.timeStamp; go(o); } }
      drag = pinch = null; scene.classList.remove("moving");
      if (on.size === 1) { const p = [...on.values()][0]; drag = { x: p.x, y: p.y, going: true, vx: 0, vy: 0, t: e.timeStamp }; }   // one finger left: it goes on turning
    };
    addEventListener("pointerup", up); addEventListener("pointercancel", up);
    addEventListener("wheel", (e) => {
      if (busy() || (e.target.closest && e.target.closest(".sheet, .trainer"))) return;
      e.preventDefault();
      if (!e.ctrlKey && fingers(e)) turnBy(-e.deltaX, -e.deltaY);
      else if (e.deltaY) zoomAt(goal.z * Math.exp(-e.deltaY * (e.deltaMode ? 33 : 1) * (e.ctrlKey ? .01 : .0015)), e.clientX, e.clientY, e.timeStamp);
    }, { passive: false });
    // two fingers on a trackpad, or a wheel? The browser calls both a wheel. A trackpad moves sideways too, and counts in whole
    // pixels, of which the old wheelDelta is always three times as many; a wheel turns in steps of its own. Asked once for each movement
    let swipe = false, last = -1e9;
    function fingers(e) {
      const three = (d, old) => !d || (Number.isInteger(d) && old === -3 * d);
      if (e.timeStamp - last > 250) swipe = false;
      last = e.timeStamp;
      return (swipe = swipe || (!e.deltaMode && !e.shiftKey && (e.deltaX !== 0 || (e.deltaY !== 0 && three(e.deltaY, e.wheelDeltaY)))));
    }
    // Safari tells of a trackpad pinch in its own way, and would zoom the whole page. (On a phone the fingers above have done it)
    let pinched = 1;
    const gesture = (e) => { if (busy() || onUI(e)) return; e.preventDefault(); if (on.size) return; if (e.type === "gesturechange") zoomAt(goal.z * e.scale / pinched, e.clientX, e.clientY, e.timeStamp); pinched = e.scale; };
    addEventListener("gesturestart", gesture, { passive: false }); addEventListener("gesturechange", gesture, { passive: false });
    addEventListener("dblclick", (e) => { if (onUI(e) || busy() || trip || e.timeStamp - went < 600) return; if (at || goal.z > 1.5 || goal.z < 1 || goal.over > .02) EX.home(); else zoomTo(3); });
    addEventListener("keydown", (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || busy() || (e.target.closest && e.target.closest("input, textarea, .sheet, .trainer"))) return;
      const act = { ArrowLeft: () => turnBy(60, 0), ArrowRight: () => turnBy(-60, 0), ArrowUp: () => turnBy(0, -40), ArrowDown: () => turnBy(0, 40),
        "+": () => zoomTo(goal.z * 1.25), "=": () => zoomTo(goal.z * 1.25), "-": () => zoomAt(goal.z / 1.25, 0, 0, e.timeStamp), 0: EX.home }[e.key];
      if (act) { act(); e.preventDefault(); }
    });
    const css = document.createElement("style");
    css.textContent = ".scene{touch-action:none;cursor:grab;-webkit-user-select:none;user-select:none}.scene.on-isle{cursor:pointer}.scene.moving{cursor:grabbing!important}";
    document.head.appendChild(css);
  }

  // ---------- the night sky, turned ----------
  // Its canvas (night-sky.js) is one screen wide. While we face another way it is copied beside itself, every other copy
  // mirrored so no edge shows, and slid along: two screens to a full turn. (Its canvas must keep its picture between frames
  // for this: preserveDrawingBuffer in night-sky.js.) Looking up slides it down the same way, with a mirrored copy above it.
  let wrap = null, src = null, shown = false;
  function stars(night) {
    const down = EX.base ? (seen - EX.lift) * EX.base.H * EX.base.scale : 0, show = (s !== 0 || down) && night > .02;
    if (!show) { if (shown) { shown = false; wrap.style.display = "none"; src.style.opacity = ""; } return; }
    src = src && src.isConnected ? src : document.querySelector("#stars .hero-night-sky-canvas"); if (!src || !src.width) return;
    if (!wrap) { wrap = document.createElement("canvas"); wrap.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none"; document.getElementById("stars").appendChild(wrap); }
    if (!shown) { shown = true; wrap.style.display = ""; src.style.opacity = "0"; }
    const W = src.width, H = src.height, g = wrap.getContext("2d");
    if (wrap.width !== W || wrap.height !== H) { wrap.width = W; wrap.height = H; }
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
    const off = now.turn / Math.PI * W, first = Math.floor(-off / W), y = Math.min(H, down * H / innerHeight);
    for (let i = first; i <= first + 1; i++) for (const up of y > 0 ? [0, 1] : [0]) {
      const x = i * W + off, odd = i % 2;
      g.setTransform(odd ? -1 : 1, 0, 0, up ? -1 : 1, odd ? x + W : x, y); g.drawImage(src, 0, 0);
    }
  }
  step(0);
})();
