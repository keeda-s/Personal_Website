// The sea, drawn in code: the one every visitor sees. The painted sea (plate5*.webp) stays as the fallback, fetched only when
// this one can't be built. ?sea=paint opens with the painting; ?sea=code or paint also shows a small Painted / Coded button.
// index.html loads this file and calls SEACODE.uniforms(), frame() and mirror().
//
// How it works, in the scene's own units (the eye is 1 above the water, the sand .7 below it):
//   waves     a tile of real waves (each length travels at its own speed), drawn every frame into a texture
//   caustics  a fine mesh of sunlight, bent by those waves and landing on the sand; it is brightest where the light folds
//   mirror    the island seen from under the sea, copied from the 3D scene now and then, for its reflection
//   the sea   per pixel: the sand and its light seen through the water, the sky and island reflected, mixed by angle
//   below     when the visitor goes under (explore.js): a second shader, per pixel along the line of sight: the surface from
//             beneath, the floor, the stones and whatever swims, each lit from above and lost in the water with distance
(function () {
  "use strict";
  const WAVE_TILE = 7, LIGHT_TILE = 3.4;      // how wide the two tiles are before they repeat
  const MIRROR = { u0: .16, u1: .80, v0: .10, v1: .64 };   // the part of the frame the mirror picture covers
  // coral stands on darker ground: where (frame u, v), how wide. The same places as SPOTS in sea-life.js
  const GROUND = [[.259, .876, .44], [.512, .866, .38], [.745, .838, .46], [.419, .875, .3], [.2, .806, .4], [.125, .815, .3],
    [.385, .8, .24], [.906, .868, .36], [.835, .8, .34], [.18, .757, .36], [.39, .765, .22], [.38, .955, .3]];

  function rng(s) { return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
  // waves that fit the tile exactly, so it repeats without a seam: [kx, kz, height, speed], and a phase
  function waveSet(n, tile, kMin, kMax, heading, spread, power, seed) {
    const r = rng(seed), out = [], ph = [];
    for (let i = 0; i < n; i++) {
      const k = kMin * Math.pow(kMax / kMin, (i + r() * .6) / n), a = heading + (r() + r() - 1) * spread;
      let x = Math.round(Math.sin(a) * k), z = Math.round(Math.cos(a) * k); if (!x && !z) z = 1;
      const w = 2 * Math.PI * Math.hypot(x, z) / tile;
      out.push([2 * Math.PI * x / tile, 2 * Math.PI * z / tile, Math.pow(w, -power), Math.sqrt(2.2 * w)]); ph.push(r() * 6.2832);
    }
    return { out, ph };
  }
  const scaleTo = (s, order, rms) => {        // heights scaled so slope (order 1) or curvature (order 2) has this strength
    let e = 0; for (const w of s.out) e += .5 * Math.pow(w[2] * Math.pow(Math.hypot(w[0], w[1]), order), 2);
    const k = rms / Math.sqrt(e); for (const w of s.out) w[2] *= k; return s;
  };
  const f = (x) => { const t = x.toFixed(5); return t.includes(".") ? t : t + "."; };
  const SURF = scaleTo(waveSet(26, WAVE_TILE, 2, 34, .25, 1.15, 1.75, 77), 1, 1);
  const LENS = scaleTo(waveSet(18, LIGHT_TILE, 2, 13, .5, 3.14, 1.7, 4242), 2, 1);
  const unroll = (s, body) => s.out.map((w, i) => body(`vec2(${f(w[0])}, ${f(w[1])})`, f(w[2]), f(w[3]), f(s.ph[i]))).join("\n");

  const QUAD = `attribute vec2 p; varying vec2 v; void main(){ v = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;
  // slope of the surface (r, g), its height (b), and slope squared (a): what the far waves average away still roughens the sea
  const WAVES = `precision highp float; varying vec2 v; uniform float T;
// WAVE_SLOPES: test/smoke.mjs breaks this shader by this name to check the fallback
void main(){ vec2 P = v * ${f(WAVE_TILE)}, s = vec2(0.); float h = 0., a;
${unroll(SURF, (k, a, w, p) => `a = dot(P, ${k}) - T * ${w} + ${p}; s -= ${k} * ${a} * sin(a); h += ${a} * cos(a);`)}
  gl_FragColor = vec4(s * .14 + .5, h * .8 + .5, dot(s, s) * .09); }`;
  // sunlight landing on the sand: each point of the mesh moves to where the bent light goes, and is as bright as the light is squeezed
  const LIGHTV = `precision highp float; attribute vec2 p; varying float I; uniform float T;
void main(){ vec2 P = (p * 1.4 - .2) * ${f(LIGHT_TILE)}, s = vec2(0.); vec3 H = vec3(0.); float a, c;
${unroll(LENS, (k, a, w, p) => `a = dot(P, ${k}) - T * ${w} * .6 + ${p}; s -= ${k} * ${a} * sin(a); c = ${a} * cos(a); H -= c * vec3(${k} * ${k}, ${k}.x * ${k}.y);`)}
  const float D = .66;
  I = 1. / max(abs((1. + D * H.x) * (1. + D * H.y) - D * D * H.z * H.z), .09);
  gl_Position = vec4((P + s * D) / ${f(LIGHT_TILE)} * 2. - 1., 0., 1.); }`;
  const LIGHTF = `precision mediump float; varying float I; void main(){ gl_FragColor = vec4(vec3(I * .16), 1.); }`;

  // how deep the floor lies (y, less than nothing) at a point. sea-life.js may bring its own map of it; this is the one until then
  const STEEP = !!(window.SEALIFE && SEALIFE.map && SEALIFE.map.shoal);      // the shoal (sea-life.js, ?shoal): its edge is a wall, and the floor is found with more care
  const FLOOR = (window.SEALIFE && SEALIFE.map && SEALIFE.map.GLSL) || `
float floorAt(vec2 P){ return -(.7 + .06 * max(P.y - 3., 0.) + 1.5 * smoothstep(5., 17., P.y + P.x * .55 + 2.5 * n2(P * .22)) + 3. * smoothstep(12., 40., P.y)); }
`;
  const fr = (x) => x - Math.floor(x), ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const h21 = (x, y) => { x = fr(x * 123.34); y = fr(y * 456.21); const d = x * (x + 45.32) + y * (y + 45.32); return fr((x + d) * (y + d)); };
  const n2 = (x, y) => { const i = Math.floor(x), j = Math.floor(y), a = ss(0, 1, x - i), b = ss(0, 1, y - j), m = (p, q, k) => p + (q - p) * k;
    return m(m(h21(i, j), h21(i + 1, j), a), m(h21(i, j + 1), h21(i + 1, j + 1), a), b); };
  // where the dark ground under the coral lies (x, z, how wide): sea-life.js says where its reef is; without it, the old places
  const groundOf = (o) => { const own = window.SEALIFE && SEALIFE.map && SEALIFE.map.ground;
    return GROUND.flatMap(([u, v, r], i) => { if (own) return own[i] || [0, -99, .01]; const z = 1.7 / (o.F * (v - o.HZ)); return [(u - .5) * o.A * o.F * z, z, r]; }); };
  const floorOf = (x, z) => (window.SEALIFE && SEALIFE.map && SEALIFE.map.floor ? SEALIFE.map.floor(x, z)
    : -(.7 + .06 * Math.max(z - 3, 0) + 1.5 * ss(5, 17, z + x * .55 + 2.5 * n2(x * .22, z * .22)) + 3 * ss(12, 40, z)));

  // what the sea's two shaders share
  const WATER = `${FLOOR}vec3 sky(float y){                                  // the live sky behind the scene, by height in the frame
  float k = clamp(y / HZ, 0., 1.);
  return k > .62 ? mix(SKM, HAZE, (k - .62) / .38) : mix(SKT, SKM, k / .62);
}
vec4 waves(vec2 P){ return texture2D(WAVE, P / ${f(WAVE_TILE)}); }
float sunNet(vec2 p, float near){                               // the net of light on the sand; two sheets, so the repeat never shows
  float a = texture2D(LIGHT, p / ${f(LIGHT_TILE)}).r, b = texture2D(LIGHT, mat2(.80, .60, -.60, .80) * p / ${f(LIGHT_TILE * 1.27)} + .37).r;
  a = mix(a, b, smoothstep(.35, .65, n2(p * .45 + 3.)));
  // looking almost straight down (upright phones) the net is drawn finer, or its cells would fill the screen
  if (near > .01) a = mix(a, texture2D(LIGHT, p / ${f(LIGHT_TILE * .52)} + .19).r, near);
  return a / .16;
}
// the sea floor: ribbed sand, darker where coral and weed grow. fine: how much of the small detail can be made out
vec3 ground(vec2 B, float fine){
  float duneN = n2(B * 1.1 + 4.) * .6 + n2(B * 2.7) * .4;
  float ribs = sin(B.y * 15. + 5. * n2(B * 1.3) + B.x * 2.5) * .5 + .5;
  vec3 sand = vec3(.86, .88, .85) * (.86 + .16 * duneN) * (1. - .055 * ribs * fine) * (.97 + .06 * n2(B * 38.) * fine);
  float weed = 0., edge = 1.1 * (n2(B * 3.3) - .5) + .6 * (n2(B * 9.) - .5);
  for (int i = 0; i < ${GROUND.length}; i++) {
    vec2 d = (B - GR[i].xy) * vec2(1., .8); float k = length(d) / GR[i].z;
    weed = max(weed, 1. - smoothstep(.6, 1.35, k + edge));
  }
  weed = max(weed, smoothstep(.60, .78, n2(B * vec2(.42, .55) + 11.) * .7 + n2(B * 1.7 + 2.) * .3) * smoothstep(2.2, 4., B.y) * .75);
  ${/growthAt/.test(FLOOR) ? "weed = max(weed, growthAt(B) * .8);" : ""}                 // where sea-life.js says things grow
  float tuft = .62 + .55 * n2(B * 11.) * n2(B * 23. + 5.) * 2.;
  return mix(sand, vec3(.25, .33, .37) * tuft, weed * .55);
}
`;

  const FRAG = ({ HZ, F, A, NOISE, MAX_DROPS }) => `
precision highp float;
varying vec2 v;
uniform sampler2D SEA, SPARK, WAVE, LIGHT, MIR;
uniform float T, COV, NIGHT, EXT, PX, MIRON;
uniform vec4 W;                 // night, dawn, day, dusk
uniform vec4 D[${MAX_DROPS}], C, C2, SUN, WX, RAIN, RP;   // as in the painted sea's shader
uniform vec3 GR[${GROUND.length}];
uniform vec3 HAZE, MOON, STRIKE, SKT, SKM, SUNC, AMBC;
uniform float RFAT, DAWNX; uniform vec2 SEAV;   // SEAV: which heights the animals' picture covers
const float HZ = ${f(HZ)}, F = ${f(F)}, A = ${f(A)}, BED = .7;
${window.EXPLORE.GLSL}${NOISE}
// the rain band and its rings, as in the painted sea's shader
float rDens(float z){ float u = (z - RAIN.x) / max(RAIN.y - RAIN.x, .001); if (u < 0. || u > 1.) return 0.;
  float e = smoothstep(0., .03, u) * (1. - smoothstep(.78, 1., u));
  float k = (u - RP.z) / RP.w; return e * ((RP.x + RP.y * exp(-k * k)) * smoothstep(.04, .11, u) + RFAT * .35 * (1. - smoothstep(.03, .1, u))) * RAIN.z; }
vec2 rainRings(vec2 P){
  vec2 s = vec2(0.);
  for (int L = 0; L < 2; L++) {
    vec2 Q = P * (6. + float(L) * 3.5) + float(L) * 13.7, id = floor(Q), f = fract(Q) - .5;
    float h = h21(id + float(L) * 3.1), t = fract(T * (.9 + .3 * float(L)) + h);
    vec2 dv = f - (vec2(h21(id + .37), h21(id + .71)) - .5) * .5;
    float r = length(dv) + 1e-4, x = r - t * .42;
    s += dv / r * sin(x * 60.) * exp(-x * x * 500.) * (1. - t) * (1. - t);
  }
  return s;
}
${WATER}// low far islands on the horizon: a few soft humps each
float hump(float x, float c, float w, float h){ float k = (x - c) / w; return h * max(0., 1. - k * k); }
float isles(float x){
  float h = max(max(hump(x, .067, .014, .0060), hump(x, .136, .012, .0124)), max(hump(x, .150, .016, .0050), hump(x, .256, .007, .0014)));
  h = max(h, max(max(hump(x, .832, .020, .0044), hump(x, .866, .017, .0138)), max(hump(x, .878, .022, .0070), hump(x, .926, .017, .0066))));
  h = max(h, max(hump(x, .953, .022, .0164), max(hump(x, .986, .022, .0152), hump(x, .968, .05, .0100))));
  return h * (.86 + .28 * n2(vec2(x * 170., 3.)));
}
// the same islands, by direction: they stand ahead of where the page opens, and a few more behind it
float islesAt(float x){
  vec2 d = toWorld(vec2((x - .5) * A * F, 1.));
  if (d.y > .3 * abs(d.x)) return isles(.5 + d.x / d.y / (A * F)) * d.y;
  if (d.y < -.3 * abs(d.x)) return isles(.5 + d.x / d.y / (A * F)) * -d.y * .8;
  return 0.;
}
void main(){
  // the line of sight, and V: where it would be in the frame if we looked level. Everything below goes by V; only the animals' picture goes by v
  vec3 R = sight(vec2((v.x - .5) * A * F, (HZ - v.y) * F)); float ahead = max(R.z, .05);
  vec2 V = TILT.y == 0. ? v : vec2(.5 + R.x / ahead / (A * F), HZ - R.y / ahead / F);
  float up = HZ - V.y;
  if (up > 0.) {                                    // above the horizon only the far islands are drawn
    float isl = islesAt(V.x), a = smoothstep(-PX, PX, isl - up) * step(PX * .5, isl);
    vec3 far = mix(HAZE * vec3(.42, .52, .70), HAZE * .85, .25 + .3 * WX.x) * (1. - .55 * W.x - .25 * W.w);
    gl_FragColor = vec4(far * a, a); return;
  }
  float q = max(-up, .0004) * F;                    // how steeply we look down here; 1 / q is how far away it is
  float away0 = max(EYE.z, .03) / q;                          // how far off this bit of sea is
  vec2 P = EYE.xy + toWorld(TILT.y == 0. ? vec2((v.x - .5) * A * F, 1.) * away0 : R.xz * EYE.z / max(-R.y, .0009));
  float storm = WX.x, day = W.z + .8 * W.y + .6 * W.w + .05 * W.x;

  // ---- the surface
  float cs = .809, sn = .588;
  vec4 w0 = waves(P), w1 = waves(mat2(cs, sn, -sn, cs) * P * 3.1 + .31), w2 = waves(mat2(cs, -sn, sn, cs) * P * .27 + .7);
  vec2 s0 = (w0.xy - .5) / .14, s1 = (w1.xy - .5) / .14, s2 = (w2.xy - .5) / .14;
  s1 = vec2(cs * s1.x + sn * s1.y, -sn * s1.x + cs * s1.y); s2 = vec2(cs * s2.x - sn * s2.y, sn * s2.x + cs * s2.y);
  float gust = .6 + .8 * n2(P * vec2(.10, .16) + vec2(T * .02, -T * .03));      // patches of breeze and calm
  vec3 amp = vec3(.042, .026 * gust, .034) * C.x * (1. + storm * vec3(1.6, 1.5, 2.6));
  vec2 sl = s0 * amp.x + s1 * amp.y + s2 * amp.z;
  float lost = max(w0.a / .09 - dot(s0, s0), 0.) * amp.x * amp.x + max(w1.a / .09 - dot(s1, s1), 0.) * amp.y * amp.y + max(w2.a / .09 - dot(s2, s2), 0.) * amp.z * amp.z;
  vec2 rp = vec2(0.);                               // rings from a touch or a splash
  for (int i = 0; i < ${MAX_DROPS}; i++) {
    float a = T - D[i].z;
    if (D[i].w > 0. && a > 0. && a < 6.5) {
      vec2 w = P - D[i].xy; float r = length(w) + 1e-4, lam = .19, k = 6.2832 / lam, x = r - .40 * a, s = .11 + .045 * a, life = 1. - a / 6.5;
      float am = D[i].w * life * life / (1. + 1.8 * r) * smoothstep(.002, .008, lam * q * q / F) * smoothstep(0., .25, a);
      rp += (w / r) * am * exp(-x * x / (s * s)) * (-sin(k * x) - 2. * x / (s * s * k) * cos(k * x));
    }
  }
  float rd = rDens(away0);
  if (rd > .01) { rp += rainRings(P) * min(rd, 1.3) * smoothstep(.18, .6, q) * .7; lost += .004 * min(rd, 1.5); }
  sl += rp * C.y * .20;
  vec2 se = toEye(sl);                              // the same slope, as we face it
  float rough = sqrt(lost * .5 + .00004);

  // ---- what we see through it: the sand, bent by the surface
  vec2 bend = vec2(se.x * .5, se.y) * (.05 + .13 * min(q, 1.));
  vec3 Rb = sight(vec2((v.x + bend.x - .5) * A * F, (HZ - v.y - bend.y * .6) * F));
  vec2 B = EYE.xy + toWorld(Rb.xz * (EYE.z + BED) / clamp(-Rb.y, .02, 4.));              // where that is on the sand
  float deep = -floorAt(B);
  float path = deep * 1.0 * (1. + min(1.27, .9 / (.35 + q)) * .5);
  float fine = smoothstep(.12, .6, q);
  vec3 sand = ground(B, fine);
  // light on the sand: the soft light of the sky, and the sun's, drawn into a net by the waves
  float near = smoothstep(.75, 1.5, q) * (1. - smoothstep(2., 4., EYE.z)), net = sunNet(B + sl * .4, near), net2 = sunNet(B + sl * .4 + vec2(.008, .006), near);
  float soft = clamp((deep - BED) * .7, 0., 1.);
  vec3 focus = mix(vec3(net, mix(net, net2, .5), net2), vec3(1.), .8 * soft);
  focus = mix(vec3(1.), focus, C.z * (1. - .92 * storm));
  float sunUp = W.z * .44 + W.y * .34 + W.w * .30 + W.x * .035;
  float cl = smoothstep(.48, .72, n2(P * .23 + vec2(T * .0045, T * .0012) * 2.1) * .65 + n2(P * .47 + 3.1 + vec2(T * .0045, T * .0012) * 4.3) * .35 + COV * .25 - .12) * C.w * COV;
  sunUp *= (1. - .75 * storm) * (1. - .5 * cl);
  vec3 lightDown = AMBC * (W.z * .60 + W.y * .62 + W.w * .66 + W.x * 1.15) * (1. - .45 * storm) + SUNC * sunUp * (.38 + .62 * focus);
  vec3 dim = vec3(.40, .135, .115) + storm * vec3(.7, .42, .36) + W.x * vec3(.9, .28, .12);   // how fast each colour is lost in the water
  vec3 body = vec3(.010, .165, .320) * W.x + vec3(.44, .47, .60) * W.y + vec3(.30, .49, .59) * W.z + vec3(.27, .24, .37) * W.w;
  body = mix(body, vec3(.055, .220, .305) * (W.z + .75 * (W.y + W.w) + .28 * W.x), storm * .92);
  ${STEEP ? "body *= mix(vec3(1.), vec3(.22, .42, .74), smoothstep(5., 26., deep));   // off the shoal: the dark blue of water with no bottom" : ""}
  vec3 keep = exp(-dim * path);
  vec3 under = sand * lightDown * keep + body * (1. - exp(-dim * path * 1.6 - .10 * path));

  // ---- fish, coral and the rest, in the water between us and the sand
  vec2 ua = v + bend * .55;
  ua.y = (ua.y - SEAV.x) * SEAV.y;
  vec4 f = texture2D(SEA, vec2(ua.x, 1. - ua.y));
  float fa = f.a * smoothstep(.02, .10, q) * step(ua.y, 1.);
  vec3 lum = lightDown * .9 + .02, animal = f.rgb / max(f.a, .001) * mix(vec3(dot(lum, vec3(.333))), lum, .6) * 1.35;
  animal *= mix(vec3(1.), focus, .18 * day);
  vec3 seen = mix(animal, under * vec3(.60, .84, .90), .26 + .42 * storm);
  under = mix(under, seen, fa * (1. - .5 * storm));

  // ---- phosphorescence, stirred sand, loose scales
  float sv = (v.y + bend.y - SEAV.x) * SEAV.y;
  vec4 sk = texture2D(SPARK, vec2(v.x + bend.x, 1. - sv)) * step(sv, 1.);
  under = mix(under, mix(under, vec3(.90, .91, .84) * (day * .92 + .05), .85), smoothstep(0., .9, sk.a) * .8);

  // ---- what it reflects: sky, island, sun and moon
  vec3 dir = normalize(TILT.y == 0. ? vec3((v.x - .5) * A * F, -q, 1.) : vec3(R.x, min(R.y, -.0009), R.z)), n = normalize(vec3(-se.x, 1., -se.y));
  float facing = dot(-dir, n), away = 1. - sqrt(facing * facing * step(0., facing) + rough * rough * .9 + .0004);
  float fres = .03 + .97 * pow(clamp(away, 0., 1.), 3.9);   // a little more mirror than real water: it is what makes a calm sea read as calm
  vec3 r = reflect(dir, n); r.y = abs(r.y) + rough * .55; if (TILT.y > 0.) r.z = max(r.z, .05);
  vec2 at = vec2(.5 + r.x / r.z / (A * F), HZ - r.y / r.z / F);
  vec3 refl = sky(at.y);
  refl = mix(refl, HAZE * vec3(1., .98, .97), .12);
  refl += vec3(1., .52, .26) * W.w * .30 * (1. - storm) * exp(-pow(length((at - vec2(SUN.x, HZ)) * vec2(1., 1.6)) / .22, 2.));
  refl += vec3(1., .72, .62) * W.y * .10 * exp(-pow(length((at - vec2(DAWNX, HZ)) * vec2(1., 1.6)) / .3, 2.));
  refl += vec3(.030, .075, .125) * W.x * (1. - storm);        // starlight: the far sea stays blue, not black
  float shade = 0.; vec3 stone = vec3(0.);
  if (MIRON > .5) {                                  // the island, drawn out downwards by the waves we cannot make out
    vec4 isl = vec4(0.); float spread = (rough * 1.1 + .004) / F;
    for (int i = 0; i < 6; i++) {
      float k = (float(i) - 2.5) / 2.5;
      vec2 m = (vec2(at.x, at.y + k * spread) - vec2(${f(MIRROR.u0)}, ${f(MIRROR.v0)})) / vec2(${f(MIRROR.u1 - MIRROR.u0)}, ${f(MIRROR.v1 - MIRROR.v0)});
      vec2 e = step(vec2(0.), m) * step(m, vec2(1.));
      isl += texture2D(MIR, m) * e.x * e.y / 6.;
    }
    refl = refl * (1. - isl.a) + isl.rgb; shade = isl.a; stone = isl.rgb;
  }
  vec3 c = mix(under, refl, fres);
  c = mix(c, stone / max(shade, .01), shade * .30 * (1. - smoothstep(.22, .55, q)) * (1. - .6 * storm));   // the island's reflection, a little stronger than life
  // the moon's path: broken bars of light all the way to us, wider as they come
  { vec2 G = toEye(P); float gl = n2(vec2(G.x * 4.2, G.y * 13.) + sl * 3. + vec2(T * .30, -T * .95)) * n2(vec2(G.x * 2.6, G.y * 8.) + sl * 3. + vec2(-T * .22, T * .55) + 7.3);
    float mc = exp(-pow((V.x - MOON.x + se.x * .05) / (.008 + .10 * (min(V.y, 1.) - HZ)), 2.));
    c += vec3(.72, .80, .95) * smoothstep(.12, .5, gl) * mc * MOON.z * 1.25 * (1. - storm) * (1. - .4 * smoothstep(.98, 1.4, V.y)); }
  // the sun and moon break into sparks on every facing wave
  { vec2 g = vec2(A * F, F); float s2 = rough * rough * 3.2 + .0040;
    vec2 ds = (at - SUN.xy) * g; float a0 = .0009, vs = a0 + s2;
    c += mix(vec3(1., .95, .86), vec3(1., .74, .42), SUN.w) * SUN.z * fres * min(26. * a0 / sqrt(a0 * vs), 26.) * exp(-ds.x * ds.x / (2. * (a0 * 3. + s2 * q * q)) - ds.y * ds.y / (2. * vs)) * .22;
    vec2 dm = (at - MOON.xy) * g; float b0 = .0011, vm = b0 + s2;
    c += vec3(.72, .80, .95) * MOON.z * (fres + .03) * 12. * sqrt(b0 / vm) * exp(-dm.x * dm.x / (2. * (b0 * 3. + s2 * q * q)) - dm.y * dm.y / (2. * vm)) * .26; }
  // light catching the rings
  c *= 1. + clamp(rp.y * C.y, -1., 1.) * .30 * day;

  // ---- weather
  float crest = (w0.b - .5) * .7 + (w2.b - .5) * .9;
  float cap = smoothstep(.16, .30, crest + .16 * n2(P * vec2(5., 9.) + T * .4)) * smoothstep(.45, .85, n2(P * vec2(4., 13.) - vec2(T * .2, 0.)) * .6 + n2(P * vec2(17., 40.)) * .4) * smoothstep(.55, .95, storm);
  c = mix(c, vec3(.78, .85, .90) * (W.z + .6 * (W.y + W.w) + .2 * W.x) * .8, cap * .75 * (1. - smoothstep(.16, .42, q)));
  c += (c * .85 + vec3(.04, .05, .08)) * WX.y * .6;
  if (RAIN.z > .001) {
    float Z = EYE.z / max(q, .002), len = 0.;
    c = mix(c, c * .62 + HAZE * vec3(.82, .88, .96) * .14, min(rDens(Z), 1.) * .75);
    for (int k = 0; k < 10; k++) { float dz = .1 * (min(Z, 60.) - .5); len += rDens(.5 + float(k) * dz) * dz; }
    float streak = .85 + .3 * n2(vec2((v.x * A + (v.y - HZ) * RAIN.w * 2.) * 60., T * 2.));
    c = mix(c, HAZE * vec3(.80, .86, .94) * streak, 1. - exp(-len * .07));
  }
  if (STRIKE.z > .001) {
    c += vec3(.80, .85, 1.) * STRIKE.z * exp(-length((V - STRIKE.xy) * vec2(A, 4.)) * 70.) * 1.4;
    c += vec3(.75, .80, 1.) * STRIKE.z * exp(-pow((V.x - STRIKE.x + se.x * .02) / .0035, 2.)) * step(STRIKE.y, V.y) * exp(-(V.y - STRIKE.y) * 18.) * (.5 + .5 * n2(vec2(V.y * 700., T * 9.))) * .8;
  }
  // ---- night: living light where the water is disturbed
  c += vec3(.9, .96, 1.) * sk.b * (1.6 * day + .4);
  c += (under * 1.5 * sk.g * vec3(.30, .85, 1.) * 2.4 + vec3(.62, .98, 1.) * sk.r * 1.7) * NIGHT * C2.y;
  // ---- haze over the last of the sea
  c = mix(c, HAZE, (1. - smoothstep(.0, .035, -up)) * .30 * (1. - W.x * .6));
  gl_FragColor = vec4(c, 1.);
}`;


  // ---------- under water ----------
  const BELOW = ({ HZ, F, A, NOISE, MAX_DROPS }) => `
precision highp float;
varying vec2 v;
uniform sampler2D SEA, SPARK, WAVE, LIGHT, MIR, FAR;
uniform float T, COV, NIGHT, PX, MIRON;
uniform vec4 W, WX, C, LINE, MB, D[${MAX_DROPS}];   // LINE: where the water crosses the lens (see EXPLORE.line)
uniform vec3 GR[${GROUND.length}];
uniform vec3 HAZE, SKT, SKM, SUNC, AMBC, SUNW, SUN, MOON; uniform vec2 SEAV;
const float HZ = ${f(HZ)}, F = ${f(F)}, A = ${f(A)}, BED = .7;
${window.EXPLORE.GLSL}${NOISE}${WATER}
float day, storm;
vec3 LOST;                                         // how fast each colour is lost, per unit of water
// the sun and sky, by the time they have come down to a point: broken into a net by the waves, bluer and softer with depth
vec3 lightAt(vec3 p){
  float down = max(-p.y, 0.), soft = clamp((down - .5) * .35, 0., .75);
  vec2 q = p.xz + SUNW.xz / SUNW.y * down * .75;
  float net = mix(sunNet(q, 0.), 1., soft);
  net = mix(1., net, C.z * (1. - .92 * storm));
  float sunUp = (W.z * .44 + W.y * .34 + W.w * .30 + W.x * .035) * (1. - .75 * storm);
  vec3 l = AMBC * (W.z * .60 + W.y * .62 + W.w * .66 + W.x * 1.15) * (1. - .45 * storm) + SUNC * sunUp * (.30 + .85 * net);
  l += vec3(.10, .17, .26) * W.x * (1. - .6 * storm) * (.72 + .32 * net);      // by night the moon's
  return l * exp(-LOST * down * .9);
}
// the colour of the open water, looking this way: bright towards the surface and the sun, dark towards the deep
vec3 water(vec3 d, float y){
  vec3 c = vec3(.012, .080, .150) * W.x + vec3(.20, .36, .46) * W.y + vec3(.055, .40, .54) * W.z + vec3(.19, .22, .34) * W.w;
  c = mix(c, vec3(.045, .150, .190) * (W.z + .7 * (W.y + W.w) + .25 * W.x), storm * .9);
  float toSun = max(dot(d, SUNW), 0.);
  c *= mix(.50, 1.30, smoothstep(-.7, .6, d.y)) * ${STEEP ? "mix(vec3(.05, .15, .40), vec3(1.), exp(y * .12))" : "exp(y * .16)"};      // over the abyss: never black, a deeper and deeper blue
  return c + SUNC * c * (.5 * toSun * toSun + .5 * pow(toSun, 8.)) * (1. - storm) * day;
}
void main(){
  float line = HZ + LINE.x + .012 * sin(v.x * 9. + T * 1.3) + .006 * sin(v.x * 23. - T * 2.1), over = v.y - line;
  if (over < 0.) discard;
  storm = WX.x; day = W.z + .8 * W.y + .6 * W.w + .05 * W.x;
  LOST = vec3(.21, .072, .058) * (1. + 1.2 * storm) + W.x * vec3(.12, .03, .0);
  vec3 E = vec3(EYE.x, min(EYE.z, -.03), EYE.y);
  vec2 s = vec2((v.x - .5) * A * F, 1.), w = toWorld(s);
  vec3 dir = vec3(w.x, (HZ - v.y) * F, w.y); float len = length(dir), t = .04; dir /= len;
  float top = dir.y > .0002 ? -E.y / dir.y : 1e3, end = min(top, 60.);
  // the floor: walk along the line of sight, further where there is more room below
  float hit = 1e3, back = t;
  for (int i = 0; i < ${STEEP ? 56 : 32}; i++) {
    vec3 p = E + dir * t; float room = p.y - floorAt(p.xz);
    if (room < .004 + t * .002) { hit = t; break; }
    ${STEEP ? "back = t; t += clamp(room / (.42 - min(dir.y, 0.)), .02 + t * .015, .5 + t * .06);" : "t += max(room / (.42 - min(dir.y, 0.)), .02 + t * .015);"}
    if (t > end) break;
  }
  if (hit > 999. && dir.y < -.02 && t < end) hit = t;
  ${STEEP ? "if (hit < 999.) { float lo = back, hi = hit; for (int i = 0; i < 7; i++) { float m = .5 * (lo + hi); vec3 p = E + dir * m; if (p.y > floorAt(p.xz)) lo = m; else hi = m; } hit = hi; }   // a wall: close in on its face from both sides"
    : "if (hit < 999.) for (int i = 0; i < 4; i++) { vec3 p = E + dir * hit; hit += clamp((p.y - floorAt(p.xz)) / (.42 - min(dir.y, 0.)), -.4, .4); }   // settle onto it"}
  // what swims or stands there, and how far off it is
  vec2 at = vec2(v.x, 1. - (v.y - SEAV.x) * SEAV.y);
  vec4 f = texture2D(SEA, at); float body = fromDepth(texture2D(FAR, at).r) * len;
  vec3 c = vec3(0.), P; float dist;
  bool on = body < min(hit, top) && f.a > .004;             // something is there, in front of the floor and the surface
  vec3 bed = vec3(0.);
  if (hit < top && !(on && f.a > .97)) {
    P = E + dir * hit; float fine = smoothstep(9., 1.5, hit), e = .12;
    bed = ground(P.xz, fine);
    bed *= .93 + .14 * n2(P.xz * 210.) * smoothstep(3., .8, hit) + .10 * n2(P.xz * 31.) * fine;   // grains and shell grit, close by
    vec3 n = normalize(vec3(floorAt(P.xz - vec2(e, 0.)) - floorAt(P.xz + vec2(e, 0.)), 2. * e, floorAt(P.xz - vec2(0., e)) - floorAt(P.xz + vec2(0., e))));
    ${STEEP ? `{ // the shoal's wall: old reef rock in ledges, crusted pink and green, dark in its cracks
      float steep = smoothstep(.85, .5, n.y); vec2 q = vec2(atan(P.z - 10.2, P.x + .2) * 8.8, P.y);
      float big = n2(q * vec2(.9, 1.6)), mid = n2(q * vec2(3.1, 4.3) + 7.), fine2 = n2(q * vec2(13., 9.) + 3.), ledge = sin(P.y * 3.1 + big * 9. + mid * 5.) * .5 + .5;
      vec3 rock = mix(vec3(.50, .46, .40), vec3(.30, .28, .27), smoothstep(.3, .75, mid));
      rock = mix(rock, vec3(.62, .40, .50), smoothstep(.62, .8, big) * .7);                       // coralline crust
      rock = mix(rock, vec3(.40, .44, .30), smoothstep(.5, .85, n2(q * vec2(4.3, 5.9) + 19.)) * .3);   // weed and soft coral
      rock *= (.74 + .22 * fine2 + .2 * (n2(q * vec2(43., 37.) + 11.) - .5)) * (.84 + .24 * smoothstep(.25, .6, ledge)) * 1.25;
      bed = mix(bed, rock, max(steep, .85 * smoothstep(2.3, 3.6, -P.y))); }   // below the lip there is no clean sand: rubble on the ledges
      ` : ""}
    bed *= (.55 + .5 * max(dot(n, SUNW), 0.)) * lightAt(P) * 1.12;
  }
  if (on) {
    dist = body; P = E + dir * dist;
    c = f.rgb / f.a;
    { float rise = P.y - floorAt(P.xz); if (rise < .16) c = mix(ground(P.xz, .4) * .68, c, smoothstep(.0, .05 + .11 * n2(P.xz * 7.), rise)); }   // sand drifted against its foot
    c *= lightAt(P) * 1.6;
    if (f.a <= .97) { c = mix(hit < top ? bed : water(dir, E.y), c, f.a); dist = mix(min(min(hit, top), 60.), dist, f.a); }   // jellies and soft edges
  } else if (hit < top) {
    dist = hit; c = bed;
    if (body < 999.) c *= body < hit ? 1. : mix(.62, 1., smoothstep(.0, .6, body - hit));   // the dark where something stands on the sand
    else c = c * (1. - f.a) + f.rgb * c;                                 // the shadows of what swims above
  } else {
    // the surface, from beneath
    dist = min(top, 60.); P = E + dir * dist;
    float cs = .809, sn = .588, lod = 1. / (1. + dist * .05);
    vec4 w0 = waves(P.xz), w1 = waves(mat2(cs, sn, -sn, cs) * P.xz * 3.1 + .31), w2 = waves(mat2(cs, -sn, sn, cs) * P.xz * .27 + .7);
    vec2 s0 = (w0.xy - .5) / .14, s1 = (w1.xy - .5) / .14, s2 = (w2.xy - .5) / .14;
    s1 = vec2(cs * s1.x + sn * s1.y, -sn * s1.x + cs * s1.y); s2 = vec2(cs * s2.x - sn * s2.y, sn * s2.x + cs * s2.y);
    vec2 sl = (s0 * .055 + s1 * .022 * lod + s2 * .05) * C.x * (1. + 1.8 * storm);
    for (int i = 0; i < ${MAX_DROPS}; i++) {                             // rings from a touch or a splash
      float a = T - D[i].z;
      if (D[i].w > 0. && a > 0. && a < 6.5) {
        vec2 o = P.xz - D[i].xy; float r = length(o) + 1e-4, x = r - .40 * a, b = .11 + .045 * a, life = 1. - a / 6.5;
        sl -= o / r * D[i].w * life * life / (1. + 1.8 * r) * exp(-x * x / (b * b)) * sin(33. * x) * .22 * C.y;
      }
    }
    vec3 n = normalize(vec3(-sl.x, 1., -sl.y)); float ci = max(dot(dir, n), .0), k = 1. - 1.777 * (1. - ci * ci), ct = sqrt(max(k, 0.));
    // looking up steeply we see out, the whole sky squeezed into a round window; anywhere else the surface is a mirror
    float mirror = k > 0. ? .02 + .98 * pow(1. - ct, 4.) : 1.;
    vec3 r = reflect(dir, -n); r.y = -max(abs(r.y), .03); r = normalize(r);
    float drop = min((P.y - floorAt(P.xz)) / -r.y, 14.); vec3 Q = P + r * drop;
    vec3 deep = water(r, P.y - .3), below = ground(Q.xz, .3) * lightAt(vec3(Q.x, floorAt(Q.xz), Q.z));
    vec3 seen = mix(deep, below, exp(-LOST * drop * 1.3)) * vec3(.86, .97, 1.);
    // the stones and coral mirrored in it, as far as they are in the picture: walk down the mirrored ray until it is behind one,
    // then close in on where it went in
    { float from = 0., to = 0.; vec4 got = vec4(0.); vec3 p;
      for (int i = 0; i < 18; i++) {
        float along = to > 0. ? (from + to) * .5 : drop * float(i + 1) / 13.; if (along > drop * 1.01) break;
        p = P + r * along; vec2 e = toEye(p.xz - E.xz); if (e.y < .2) continue;
        vec2 m = vec2(.5 + e.x / e.y / (A * F), 1. - (HZ + (E.y - p.y) / e.y / F - SEAV.x) * SEAV.y);
        float zz = fromDepth(texture2D(FAR, m).r);
        if (e.y > zz && e.y < zz + .3 + drop * .09) {
          vec4 o = texture2D(SEA, m); vec2 in_ = smoothstep(vec2(.0), vec2(.06), m) * smoothstep(vec2(1.), vec2(.94), m);
          to = along; got = vec4(o.rgb / max(o.a, .01), in_.x * in_.y * o.a);
        } else from = along;
      }
      if (to > 0.) { vec3 k = exp(-LOST * to); seen = mix(seen, got.rgb * lightAt(P + r * to) * 1.45 * k + deep * (1. - k), got.a * .85); } }
    if (k > 0.) {
      vec3 o = 1.333 * dir + (ct - 1.333 * ci) * n; vec2 e = toEye(o.xz);
      float up = HZ - o.y / max(length(o.xz), .02) / F;
      vec3 out_ = up < 0. ? SKT : sky(up);
      out_ = mix(out_, HAZE, .15) * 1.06;
      float open = 1.;
      if (e.y > .05 && MIRON > .5) {                               // the island above, seen through the moving surface
        vec2 m = (vec2(.5 + e.x / e.y / (A * F), HZ - o.y / e.y / F) - MB.xy) / MB.zw, in_ = step(vec2(0.), m) * step(m, vec2(1.));
        vec4 isl = texture2D(MIR, m, 1.) * in_.x * in_.y; out_ = out_ * (1. - isl.a) + isl.rgb; open = 1. - isl.a;
      }
      float sun = max(dot(normalize(o), SUNW), 0.);
      out_ += SUNC * (pow(sun, 900.) * 9. + pow(sun, 60.) * .55) * day * (1. - storm) * open;
      out_ += vec3(.72, .80, .95) * MOON.z * pow(max(dot(normalize(o), normalize(vec3(toWorld(vec2((MOON.x - .5) * A * F, 1.)), (HZ - MOON.y) * F).xzy)), 0.), 220.) * 2.2 * open;
      seen = mix(out_, seen, mirror);
    }
    seen += SUNC * day * (1. - storm) * smoothstep(1.7, 4.5, sunNet(P.xz * 1.3 + sl, 0.)) * .10 * lod;   // folds of light in the waves themselves
    seen += WX.y * vec3(.5, .56, .7) * (k > 0. ? 1. : .25);
    c = seen;
  }
  // ---- the water between
  vec3 fog = water(dir, E.y), keep = exp(-LOST * dist);
  c = c * keep + fog * (1. - keep);
  // shafts of sun: the same net of light, seen edge on as it comes down through the water
  if (day > .1 && storm < .9) {
    float beam = 0., reach = min(dist, 9.);
    for (int i = 0; i < 7; i++) {
      vec3 p = E + dir * reach * (float(i) + .5) / 7.; vec2 q = p.xz - SUNW.xz / SUNW.y * p.y * .75;
      beam += texture2D(LIGHT, q * .11 + vec2(T * .004, 0.), 4.5).r / .16 * exp(p.y * .5);
    }
    c += SUNC * (fog + .04) * max(beam / 7. - .62, 0.) * smoothstep(0., 5., reach) * .75 * day * (1. - storm);
  }
  // living light at night, and scales or sand stirred up
  vec4 sk = texture2D(SPARK, at);
  c += (vec3(.30, .85, 1.) * sk.g * .5 + vec3(.62, .98, 1.) * sk.r * 1.5) * NIGHT + vec3(.9, .96, 1.) * sk.b * day;
  c = mix(c, c * .6 + vec3(.9, .91, .84) * day * .3, sk.a * .7);
  // the water's edge on the lens: a dark bend with a bright rim
  c = mix(c, c * .55, smoothstep(.022, .0, over)); c += (HAZE * .5 + .1) * smoothstep(PX * 2.5, 0., abs(over - .004)) * day;
  c += (h21(gl_FragCoord.xy + fract(T) * 61.) - .5) / 200.;       // hides the steps in a slow gradient
  gl_FragColor = vec4(c, 1.);
}`;
  // the part of the stones that stands in the water, and on down to the floor: pale at the tide, then weed and coralline crust
  const STONEV = () => `
${window.EXPLORE.GLSL}attribute vec3 aP, aN; attribute float aS; uniform vec3 LIGHT; varying vec3 P; varying float lit, seen;
const float HZ = ${f(shape.HZ)}, F = ${f(shape.F)}, A = ${f(shape.A)};
void main(){ P = aP; vec2 e = toEye(aP.xz - EYE.xy); vec3 k = tipped(vec3(e.x, aP.y - EYE.z, e.y)); float Z = k.z;
  seen = mix(1., exp(.38 * min(aP.y, 0.)) * smoothstep(-5.4, -3., aP.y), smoothstep(.05, .4, EYE.z));    // from the air, the deeper the stone the more of it the water takes (as for the reef, sea-life.js)
  lit = (.42 + .5 * clamp(dot(normalize(aN), LIGHT), 0., 1.) + .12 * aN.y) * aS;
  gl_Position = framed(vec4(2. * k.x / (A * F), (1. - 2. * HZ) * Z + 2. * k.y / F, toDepth(Z), Z)); }`;
  const STONEF = () => `
precision highp float; varying vec3 P; varying float lit, seen;
${shape.NOISE}
void main(){
  if (P.y > 0.) discard;
  float a = n3(P * 1.3), b = n3(P * 3.7 + 7.), d = n3(P.zxy * 9. + 3.) * .6 + n3(P * 19.) * .4, g = n3(P.yzx * 43.) * .5 + n3(P * 71.) * .5;
  vec3 c = vec3(.70, .62, .57) * (.7 + .5 * b);
  c = mix(c, vec3(.42, .43, .30) * (.7 + .6 * d), smoothstep(.34, .74, a * .6 + b * .2 + d * .2) * .62);
  c = mix(c, vec3(.66, .42, .47), smoothstep(.56, .70, b * .7 + d * .3) * smoothstep(-.12, -.4, P.y) * .7);
  c = mix(c, vec3(.76, .60, .36), smoothstep(.64, .76, n3(P * 2.7 + 21.) * .8 + d * .2) * smoothstep(-.2, -.6, P.y) * .6);
  c = mix(c, vec3(.80, .78, .72), smoothstep(-.10, .0, P.y) * .5);
  c *= (.76 + .46 * g) * lit * (.82 + .28 * smoothstep(.25, .6, d));
  gl_FragColor = vec4(c, 1.) * seen; }`;

  const SC = (window.SEACODE = { on: true, asked: false });
  { const q = new URLSearchParams(location.search).get("sea"); SC.asked = q === "code" || q === "paint"; SC.on = q !== "paint"; }

  let gl = null, prog = null, uni = null, failed = null, small = false, waveP, lightP, waveT, lightT, mirT, grid, gridN = 0, mirReady = 0, mirKey = "", mirEye = "", mirAt = -1e9, born = 0;
  let shape = null, below = null, under = null, stoneP = null, stoneB = null, noStone = false, noDeep = false, light = null, mirBox = MIRROR;

  function link(vert, frag) {
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vert)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, frag)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return { p, a: gl.getAttribLocation(p, "p"), T: gl.getUniformLocation(p, "T") };
  }
  function tile(size) {                       // a repeating texture to draw into, sharp when seen at a slant
    const tex = gl.createTexture(), fb = gl.createFramebuffer(), an = gl.getExtension("EXT_texture_filter_anisotropic");
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(small ? 4 : 8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fb, size };
  }

  // build it (once, the first time it is wanted) and hand back its uniforms, in the shape index.html's program() returns
  SC.uniforms = function (glIn, o) {
    if (uni) return uni;
    if (failed) throw failed;
    try { return (uni = build(glIn, o)); } catch (e) { failed = e; throw e; }   // all of it or none: a half-built sea is never used
  };
  SC.usable = () => !failed;
  function build(glIn, o) {
    gl = glIn; small = o.small; born = performance.now(); shape = o;
    noDeep = !gl.getExtension("WEBGL_depth_texture"); setTimeout(() => SC.deep(), 4000);   // ready before anyone thinks of diving, out of the way of the first paint
    const uni = o.program(gl, FRAG(o), o.vert); prog = uni.__prog;
    waveP = link(QUAD, WAVES); lightP = link(LIGHTV, LIGHTF);
    waveT = tile(256); lightT = tile(512);
    const N = small ? 110 : 180, xy = [], idx = [];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) xy.push(i / N, j / N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; idx.push(a, a + 1, a + N + 1, a + 1, a + N + 2, a + N + 1); }
    grid = { v: gl.createBuffer(), i: gl.createBuffer() }; gridN = idx.length;
    gl.bindBuffer(gl.ARRAY_BUFFER, grid.v); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(xy), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, grid.i); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    mirT = gl.createTexture(); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, mirT);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.useProgram(prog);
    gl.uniform1i(uni.SEA, 2); gl.uniform1i(uni.SPARK, 3); gl.uniform1i(uni.WAVE, 5); gl.uniform1i(uni.LIGHT, 6); gl.uniform1i(uni.MIR, 7);
    gl.uniform3fv(uni.GR, groundOf(o));
    return uni;
  }

  // before the sea is drawn: this moment's waves and the light under them. Leaves the sea's own program in use.
  // Units 5, 6 and 7 are free here: whatever else uses them binds its own texture first, every frame.
  SC.frame = function (o) {
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, waveT.fb); gl.viewport(0, 0, waveT.size, waveT.size);
    gl.useProgram(waveP.p); gl.uniform1f(waveP.T, o.clock % 3600);
    gl.bindBuffer(gl.ARRAY_BUFFER, o.quad); gl.enableVertexAttribArray(waveP.a); gl.vertexAttribPointer(waveP.a, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, lightT.fb); gl.viewport(0, 0, lightT.size, lightT.size);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(lightP.p); gl.uniform1f(lightP.T, o.clock % 3600);
    gl.bindBuffer(gl.ARRAY_BUFFER, grid.v); gl.enableVertexAttribArray(lightP.a); gl.vertexAttribPointer(lightP.a, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, grid.i);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawElements(gl.TRIANGLES, gridN, gl.UNSIGNED_SHORT, 0);
    gl.disable(gl.BLEND); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, waveT.tex); gl.generateMipmap(gl.TEXTURE_2D);
    gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, lightT.tex); gl.generateMipmap(gl.TEXTURE_2D);
    gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, mirT);
    gl.useProgram(prog);
    const rgb = (c) => c.map((x) => x / 255); light = { ...o, top: rgb(o.top), mid: rgb(o.mid) };
    gl.uniform3fv(uni.SKT, rgb(o.top)); gl.uniform3fv(uni.SKM, rgb(o.mid)); gl.uniform3fv(uni.SUNC, o.sun); gl.uniform3fv(uni.AMBC, o.amb);
    gl.uniform1f(uni.PX, 1 / o.height); gl.uniform1f(uni.MIRON, mirReady);
  };

  // the island's reflection is a second picture of it, so it is only taken again when something changed:
  // the light, the weather, the window, the tree fading in; often in the first seconds, while its textures arrive; every 15 s for the tree's growth;
  // and every frame while the visitor moves, or it would trail behind the stones
  SC.mirror = function (w, storm) {
    const now = performance.now(), key = [...w.map((x) => Math.round(x * 25)), Math.round(storm * 12), Math.round((window.TREE ? TREE.shown : 1) * 4), innerWidth, innerHeight].join(), eye = [EXPLORE.turn, EXPLORE.h, EXPLORE.x, EXPLORE.z].join();
    if (eye === mirEye && now - mirAt < (key !== mirKey ? 300 : now - born < 20000 ? 1500 : 15000)) return null;
    mirKey = key; mirAt = now; mirEye = eye;
    // from under water we look up at the island more steeply, so more of the frame is taken
    mirBox = EXPLORE.under ? { u0: 0, u1: 1, v0: -.35, v1: shape.HZ + .01 } : MIRROR;
    return { ...mirBox, take(canvas) {
      gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, mirT);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); mirReady = 1; } };
  };


  SC.floor = floorOf;
  // can the water be seen from below? Built once; if this graphics card can't, the visitor stays above it
  SC.deep = function () {
    if (noDeep || noStone || !uni) return false;
    if (below) return true;
    const was = gl.getParameter(gl.CURRENT_PROGRAM);
    try {
      under = shape.program(gl, BELOW(shape), shape.vert);
      gl.uniform1i(under.SEA, 2); gl.uniform1i(under.SPARK, 3); gl.uniform1i(under.WAVE, 5); gl.uniform1i(under.LIGHT, 6); gl.uniform1i(under.MIR, 7); gl.uniform1i(under.FAR, 4);
      gl.uniform3fv(under.GR, groundOf(shape));
      below = true;
    } catch (e) { console.warn("under water", e); noDeep = true; }
    gl.useProgram(was);
    return !!below;
  };
  // the stones below the tide, drawn among the animals so that each hides the other as it should
  // Seen from the first picture on, so they need neither the view from below nor the reef. SC.footed: they have been drawn, or can't be;
  // the opening (index.html) waits for it, so that the stones never stand there without their feet.
  SC.footed = false;
  SC.stones = function (stones, sun) {
    if (!uni || noStone) return;
    try { drawStones(stones, sun); } catch (e) { console.warn("the stones under water", e); noStone = true; }
    SC.footed = true;
  };
  function drawStones({ g, dist }, sun) {
    if (!g) return;
    if (!stoneP) {
      const P = link(STONEV(), STONEF());
      for (const k of ["EYE", "TURN", "TILT", "SPAN", "LIGHT"]) P[k] = gl.getUniformLocation(P.p, k);
      stoneP = P;
    }
    if (!stoneB) {
      const p = g.attributes.position.array, n = g.attributes.normal.array, c = g.attributes.color.array, out = [];
      for (let i = 0; i < p.length; i += 9) {
        const lo = Math.min(p[i + 1], p[i + 4], p[i + 7]); if (lo > .15 || lo < -.5) continue;
        for (let k = i; k < i + 9; k += 3) out.push(p[k], p[k + 1], -p[k + 2], n[k], n[k + 1], -n[k + 2], .85 + (.45 * c[k] - .3) * Math.min(1, Math.max(0, (p[k + 1] + .34) / .34)));
      }
      // the model ends a little under the sea. From there each stone goes on down to the floor, wider and more broken.
      // sea-life.js knows that shape (its coral grows on it); without it, this one
      const made = window.SEALIFE && SEALIFE.map && SEALIFE.map.wall && SEALIFE.map.wall(dist), skirts = [];
      if (made) for (const s of made.stones) { const V = []; for (let j = 0; j < made.M; j++) for (let i = 0; i < made.N; i++) V.push(s.at(i, j)); skirts.push({ N: made.N, M: made.M, V }); }
      else for (const cx of [-4.1, 3.4]) {
        const N = 120, M = 34, ring = [], V = [];
        for (let i = 0; i < N; i++) { const a = i / N * 6.28319; let d = .2; while (d < 6 && dist(cx + Math.cos(a) * d, -.42, -10 - Math.sin(a) * d) < 0) d += .03; ring.push(d); }
        for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
          const a = i / N * 6.28319, k = j / (M - 1), y = -.34 - 6.2 * Math.pow(k, 1.6), d = -.34 - y, on = Math.min(1, d / .5);
          const X = Math.cos(a) * ring[i], Z = Math.sin(a) * ring[i], lump = (n2(X * .9 + y * .7 + 40, Z * .9 - y * .8 + 40) - .5) * .9 + (n2(X * 2.3 - y * 2.1 + 70, Z * 2.3 + y * 1.7 + 70) - .5) * .36;
          const e = 1 + (on * lump + d * .16 - .03) / ring[i]; V.push([cx + X * e, y, 10 + Z * e]);
        }
        skirts.push({ N, M, V });
      }
      for (const { N, M, V } of skirts) {
        const at = (i, j) => V[(i + N) % N + N * j], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], sub = (a, b) => a.map((x, q) => x - b[q]);
        const put = (i, j) => { const m = cross(sub(at(i, Math.min(M - 1, j + 1)), at(i, Math.max(0, j - 1))), sub(at(i + 1, j), at(i - 1, j))), l = Math.hypot(...m) || 1; out.push(...at(i, j), -m[0] / l, -m[1] / l, -m[2] / l, .85); };
        for (let j = 0; j < M - 1; j++) for (let i = 0; i < N; i++) { put(i, j); put(i + 1, j); put(i, j + 1); put(i + 1, j); put(i + 1, j + 1); put(i, j + 1); }
      }
      stoneB = { b: gl.createBuffer(), n: out.length / 7 };
      gl.bindBuffer(gl.ARRAY_BUFFER, stoneB.b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.STATIC_DRAW);
      stoneP.at = ["aP", "aN", "aS"].map((k) => gl.getAttribLocation(stoneP.p, k));
    }
    gl.useProgram(stoneP.p); EXPLORE.set(gl, stoneP); gl.uniform3fv(stoneP.LIGHT, sun);
    gl.bindBuffer(gl.ARRAY_BUFFER, stoneB.b);
    stoneP.at.forEach((a, i) => { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, [3, 3, 1][i], gl.FLOAT, false, 28, i * 12); });
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.drawArrays(gl.TRIANGLES, 0, stoneB.n); gl.enable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    stoneP.at.forEach((a) => a > 0 && gl.disableVertexAttribArray(a));
  }
  // the picture below the water line, over whatever of the sea above it is already drawn
  SC.dive = function (o) {
    if (!SC.deep() || !light || !o.far) return;
    const u = under, w = o.w, h = EXPLORE.h, hi = 1 + o.ext, HZ = shape.HZ, s = o.sunDir, up = Math.max(.55, Math.min(4, o.sunUp)), l = Math.hypot(s[0], up, s[1]);
    gl.useProgram(u.__prog); EXPLORE.set(gl, u); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    gl.bindBuffer(gl.ARRAY_BUFFER, light.quad); gl.enableVertexAttribArray(u.__loc); gl.vertexAttribPointer(u.__loc, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE4); const was = gl.getParameter(gl.TEXTURE_BINDING_2D); gl.bindTexture(gl.TEXTURE_2D, o.far);
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, waveT.tex);
    gl.uniform1f(u.TOP, o.top); gl.uniform1f(u.EXT, o.ext); gl.uniform2f(u.SEAV, -o.top, 1 / (1 + o.ext + o.top));
    gl.uniform4f(u.LINE, (h > 0 ? hi - HZ + .06 : HZ + o.top + .06) * h / EXPLORE.LENS, 0, 0, 0);
    gl.uniform1f(u.T, o.clock); gl.uniform1f(u.NIGHT, o.night); gl.uniform1f(u.PX, 1 / light.height); gl.uniform1f(u.MIRON, mirReady);
    gl.uniform4f(u.W, w[0], w[1], w[2], w[3]); gl.uniform4f(u.WX, o.storm, o.flash, 0, 0); gl.uniform4f(u.C, o.waves, o.ripples, o.caustics, 0);
    gl.uniform4f(u.MB, mirBox.u0, mirBox.v0, mirBox.u1 - mirBox.u0, mirBox.v1 - mirBox.v0); gl.uniform4fv(u.D, o.drops);
    gl.uniform3fv(u.HAZE, o.haze); gl.uniform3fv(u.SKT, light.top); gl.uniform3fv(u.SKM, light.mid); gl.uniform3fv(u.SUNC, light.sun); gl.uniform3fv(u.AMBC, light.amb);
    gl.uniform3f(u.SUNW, s[0] / l, up / l, s[1] / l); gl.uniform3f(u.MOON, ...o.moon);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, was);
  };

  // the switch, shown only when the address asks for it
  SC.button = function (set) {
    const box = document.createElement("div"); box.className = "sea-switch"; box.setAttribute("role", "group"); box.setAttribute("aria-label", "Sea");
    const draw = () => box.querySelectorAll("button").forEach((b) => { b.setAttribute("aria-pressed", String((b.dataset.sea === "code") === SC.on)); if (b.dataset.sea === "code") b.disabled = !SC.usable(); });
    for (const [k, name] of [["paint", "Painted"], ["code", "Coded"]]) {
      const b = document.createElement("button"); b.type = "button"; b.dataset.sea = k; b.textContent = name;
      b.addEventListener("click", () => { SC.on = k === "code"; set(); draw(); }); box.appendChild(b);
    }
    for (const e of ["pointerdown", "dblclick"]) box.addEventListener(e, (ev) => ev.stopPropagation());
    const css = document.createElement("style");
    css.textContent = `.sea-switch{position:fixed;z-index:30;left:50%;bottom:calc(18px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);display:flex;padding:3px;border-radius:99px;background:rgba(20,30,50,.28);border:1px solid rgba(255,255,255,.25);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px)}
.sea-switch button{font:500 13px/1 inherit;font-family:inherit;color:#fff;background:none;border:0;border-radius:99px;padding:9px 14px;cursor:pointer}.sea-switch button:disabled{opacity:.45;cursor:default}.sea-switch button[aria-pressed=true]{background:rgba(255,255,255,.26)}
@media (max-width:600px){.sea-switch{bottom:calc(74px + env(safe-area-inset-bottom,0px))}}`;
    document.head.appendChild(css); document.body.appendChild(box); draw();
  };
})();
