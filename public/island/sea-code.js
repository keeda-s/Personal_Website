// The sea, drawn in code: the one every visitor sees. The painted sea (plate5*.webp) stays as the fallback, fetched only when
// this one can't be built. ?sea=paint opens with the painting; ?sea=code or paint also shows a small Painted / Coded button.
// index.html loads this file and calls SEACODE.uniforms(), frame() and mirror().
//
// How it works, in the scene's own units (the eye is 1 above the water, the sand .7 below it):
//   waves     a tile of real waves (each length travels at its own speed), drawn every frame into a texture
//   caustics  a fine mesh of sunlight, bent by those waves and landing on the sand; it is brightest where the light folds
//   mirror    the island seen from under the sea, copied from the 3D scene now and then, for its reflection
//   the sea   per pixel: the sand and its light seen through the water, the sky and island reflected, mixed by angle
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

  const FRAG = ({ HZ, F, A, NOISE, MAX_DROPS }) => `
precision highp float;
varying vec2 v;
uniform sampler2D SEA, SPARK, WAVE, LIGHT, MIR;
uniform float T, COV, NIGHT, EXT, PX, MIRON;
uniform vec4 W;                 // night, dawn, day, dusk
uniform vec4 D[${MAX_DROPS}], C, C2, SUN, WX, RAIN, RP;   // as in the painted sea's shader
uniform vec3 GR[${GROUND.length}];
uniform vec3 HAZE, MOON, STRIKE, SKT, SKM, SUNC, AMBC;
uniform float RFAT, DAWNX;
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
vec3 sky(float y){                                  // the live sky behind the scene, by height in the frame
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
// low far islands on the horizon: a few soft humps each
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
  float up = HZ - v.y;
  if (up > 0.) {                                    // above the horizon only the far islands are drawn
    float isl = islesAt(v.x), a = smoothstep(-PX, PX, isl - up) * step(PX * .5, isl);
    vec3 far = mix(HAZE * vec3(.42, .52, .70), HAZE * .85, .25 + .3 * WX.x) * (1. - .55 * W.x - .25 * W.w);
    gl_FragColor = vec4(far * a, a); return;
  }
  float q = max(-up, .0004) * F;                    // how steeply we look down here; 1 / q is how far away it is
  float away0 = EYE.z / q;                          // how far off this bit of sea is
  vec2 P = EYE.xy + toWorld(vec2((v.x - .5) * A * F, 1.) * away0);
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
  float ub = clamp(q + bend.y * F * .6, .02, 4.);
  vec2 B = EYE.xy + toWorld(vec2((v.x + bend.x - .5) * A * F, 1.) * (EYE.z + BED) / ub);              // where that is on the sand
  float deep = BED + .06 * max(B.y - 3., 0.) + 1.5 * smoothstep(5., 17., B.y + B.x * .55 + 2.5 * n2(B * .22)) + 3. * smoothstep(12., 40., B.y);
  float path = deep * 1.0 * (1. + min(1.27, .9 / (.35 + q)) * .5);
  float fine = smoothstep(.12, .6, q);
  float duneN = n2(B * 1.1 + 4.) * .6 + n2(B * 2.7) * .4;
  float ribs = sin(B.y * 15. + 5. * n2(B * 1.3) + B.x * 2.5) * .5 + .5;
  vec3 sand = vec3(.86, .88, .85) * (.86 + .16 * duneN) * (1. - .055 * ribs * fine) * (.97 + .06 * n2(B * 38.) * fine);
  float weed = 0., edge = 1.1 * (n2(B * 3.3) - .5) + .6 * (n2(B * 9.) - .5);
  for (int i = 0; i < ${GROUND.length}; i++) {
    vec2 d = (B - GR[i].xy) * vec2(1., .8); float k = length(d) / GR[i].z;
    weed = max(weed, 1. - smoothstep(.6, 1.35, k + edge));
  }
  weed = max(weed, smoothstep(.60, .78, n2(B * vec2(.42, .55) + 11.) * .7 + n2(B * 1.7 + 2.) * .3) * smoothstep(2.2, 4., B.y) * .75);
  float tuft = .62 + .55 * n2(B * 11.) * n2(B * 23. + 5.) * 2.;
  sand = mix(sand, vec3(.25, .33, .37) * tuft, weed * .55);
  // light on the sand: the soft light of the sky, and the sun's, drawn into a net by the waves
  float near = smoothstep(.75, 1.5, q), net = sunNet(B + sl * .4, near), net2 = sunNet(B + sl * .4 + vec2(.008, .006), near);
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
  vec3 keep = exp(-dim * path);
  vec3 under = sand * lightDown * keep + body * (1. - exp(-dim * path * 1.6 - .10 * path));

  // ---- fish, coral and the rest, in the water between us and the sand
  vec2 ua = v + bend * .55;
  vec4 f = texture2D(SEA, vec2(ua.x, 1. - ua.y));
  float fa = f.a * smoothstep(.02, .10, q) * step(ua.y, 1.);
  vec3 lum = lightDown * .9 + .02, animal = f.rgb / max(f.a, .001) * mix(vec3(dot(lum, vec3(.333))), lum, .6) * 1.35;
  animal *= mix(vec3(1.), focus, .18 * day);
  vec3 seen = mix(animal, under * vec3(.60, .84, .90), .26 + .42 * storm);
  under = mix(under, seen, fa * (1. - .5 * storm));

  // ---- phosphorescence, stirred sand, loose scales
  vec4 sk = texture2D(SPARK, vec2(v.x + bend.x, 1. - v.y - bend.y)) * step(v.y + bend.y, 1.);
  under = mix(under, mix(under, vec3(.90, .91, .84) * (day * .92 + .05), .85), smoothstep(0., .9, sk.a) * .8);

  // ---- what it reflects: sky, island, sun and moon
  vec3 dir = normalize(vec3((v.x - .5) * A * F, -q, 1.)), n = normalize(vec3(-se.x, 1., -se.y));
  float facing = dot(-dir, n), away = 1. - sqrt(facing * facing * step(0., facing) + rough * rough * .9 + .0004);
  float fres = .03 + .97 * pow(clamp(away, 0., 1.), 3.9);   // a little more mirror than real water: it is what makes a calm sea read as calm
  vec3 r = reflect(dir, n); r.y = abs(r.y) + rough * .55;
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
    float mc = exp(-pow((v.x - MOON.x + se.x * .05) / (.008 + .10 * (min(v.y, 1.) - HZ)), 2.));
    c += vec3(.72, .80, .95) * smoothstep(.12, .5, gl) * mc * MOON.z * 1.25 * (1. - storm) * (1. - .4 * smoothstep(.98, 1.4, v.y)); }
  // the sun and moon break into sparks on every facing wave
  { vec2 g = vec2(A * F, F); float s2 = rough * rough * 3.2 + .0040;
    vec2 ds = (at - SUN.xy) * g; float a0 = .0009, vs = a0 + s2;
    c += vec3(1., .74, .42) * SUN.z * fres * min(26. * a0 / sqrt(a0 * vs), 26.) * exp(-ds.x * ds.x / (2. * (a0 * 3. + s2 * q * q)) - ds.y * ds.y / (2. * vs)) * .22;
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
    c += vec3(.80, .85, 1.) * STRIKE.z * exp(-length((v - STRIKE.xy) * vec2(A, 4.)) * 70.) * 1.4;
    c += vec3(.75, .80, 1.) * STRIKE.z * exp(-pow((v.x - STRIKE.x + se.x * .02) / .0035, 2.)) * step(STRIKE.y, v.y) * exp(-(v.y - STRIKE.y) * 18.) * (.5 + .5 * n2(vec2(v.y * 700., T * 9.))) * .8;
  }
  // ---- night: living light where the water is disturbed
  c += vec3(.9, .96, 1.) * sk.b * (1.6 * day + .4);
  c += (under * 1.5 * sk.g * vec3(.30, .85, 1.) * 2.4 + vec3(.62, .98, 1.) * sk.r * 1.7) * NIGHT * C2.y;
  // ---- haze over the last of the sea
  c = mix(c, HAZE, (1. - smoothstep(.0, .035, -up)) * .30 * (1. - W.x * .6));
  gl_FragColor = vec4(c, 1.);
}`;

  const SC = (window.SEACODE = { on: true, asked: false });
  { const q = new URLSearchParams(location.search).get("sea"); SC.asked = q === "code" || q === "paint"; SC.on = q !== "paint"; }

  let gl = null, prog = null, uni = null, failed = null, small = false, waveP, lightP, waveT, lightT, mirT, grid, gridN = 0, mirReady = 0, mirKey = "", mirEye = "", mirAt = -1e9, born = 0;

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
    gl = glIn; small = o.small; born = performance.now();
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
    gl.uniform3fv(uni.GR, GROUND.flatMap(([u, v, r]) => { const z = 1.7 / (o.F * (v - o.HZ)); return [(u - .5) * o.A * o.F * z, z, r]; }));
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
    const rgb = (c) => c.map((x) => x / 255);
    gl.uniform3fv(uni.SKT, rgb(o.top)); gl.uniform3fv(uni.SKM, rgb(o.mid)); gl.uniform3fv(uni.SUNC, o.sun); gl.uniform3fv(uni.AMBC, o.amb);
    gl.uniform1f(uni.PX, 1 / o.height); gl.uniform1f(uni.MIRON, mirReady);
  };

  // the island's reflection is a second picture of it, so it is only taken again when something changed:
  // the light, the weather, the window, the tree fading in; often in the first seconds, while its textures arrive; every 15 s for the tree's growth;
  // and every frame while the visitor moves, or it would trail behind the stones
  SC.mirror = function (w, storm) {
    const now = performance.now(), key = [...w.map((x) => Math.round(x * 25)), Math.round(storm * 12), Math.round((window.TREE ? TREE.shown : 1) * 4), innerWidth, innerHeight].join(), eye = [EXPLORE.turn, EXPLORE.h].join();
    if (eye === mirEye && now - mirAt < (key !== mirKey ? 300 : now - born < 20000 ? 1500 : 15000)) return null;
    mirKey = key; mirAt = now; mirEye = eye;
    return { ...MIRROR, take(canvas) {
      gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, mirT);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); mirReady = 1; } };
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
