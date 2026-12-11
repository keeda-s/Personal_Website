// Shaders for the live lake (lake-engine.ts).
//
// The four paintings (night, dawn, day, dusk) are blended by weight. Inside the water
// mask the painting is bent by slow waves and by rings that start under the pointer.
// Both live on a flat plane seen in perspective, so they flatten towards the far shore.

/** Height of the far shoreline, as a fraction of the painting's height. */
export const LAKE_HORIZON = 0.657
/** How wide the view is. Larger = rings flatten sooner with distance. */
export const LAKE_FOV = 2.2
/** How many rings can be on the water at once. */
export const LAKE_MAX_DROPS = 12

export const LAKE_VERTEX_SHADER = `
attribute vec2 p;
varying vec2 v;
void main() {
  v = vec2(p.x * .5 + .5, .5 - p.y * .5);
  gl_Position = vec4(p, 0., 1.);
}`

export const LAKE_FRAGMENT_SHADER = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v;
uniform sampler2D P0, P1, P2, P3, M;
uniform vec4 W;                       // night, dawn, day, dusk
uniform float T, A;                   // seconds, stage width / height
uniform vec4 D[${LAKE_MAX_DROPS}];    // rings: plane x, plane z, start time, strength
uniform vec4 S;                       // sun: x, y, how much shows, warmth
uniform vec3 C;                       // controls: waves, ripples, glitter
const float HZ = ${LAKE_HORIZON.toFixed(4)}, F = ${LAKE_FOV.toFixed(2)};

vec3 plate(vec2 u) {
  vec3 c = vec3(0.);
  if (W.x > .001) c += texture2D(P0, u).rgb * W.x;
  if (W.y > .001) c += texture2D(P1, u).rgb * W.y;
  if (W.z > .001) c += texture2D(P2, u).rgb * W.z;
  if (W.w > .001) c += texture2D(P3, u).rgb * W.w;
  return c;
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
}
vec2 wave(vec2 P, float q, vec2 dir, float lam, float spd, float amp, float off) {
  float fade = smoothstep(.0025, .012, lam * q * q / F);      // drop detail too fine for the screen
  return dir * cos(dot(P, dir) * 6.2832 / lam + T * spd + off) * amp * fade;
}
void main() {
  float m = texture2D(M, v).r;
  if (m < .004) { gl_FragColor = vec4(plate(v), 1.); return; }
  float d = max(v.y - HZ, .0005), q = d * F;
  vec2 P = vec2((v.x - .5) * A * F / q, 1. / q);               // the point on the water plane
  vec2 g = vec2(0.);
  g += wave(P, q, vec2( .10, .995), 1.90, .55, .55, 0.0);
  g += wave(P, q, vec2(-.24, .971), 1.10, .80, .45, 1.7);
  g += wave(P, q, vec2( .42, .908),  .62, 1.15, .38, 4.1);
  g += wave(P, q, vec2(-.57, .822),  .36, 1.60, .30, 2.6);
  g += wave(P, q, vec2( .16, .987),  .21, 2.20, .24, 5.3);
  vec2 r2 = vec2(0.);
  for (int i = 0; i < ${LAKE_MAX_DROPS}; i++) {
    float a = T - D[i].z;
    if (D[i].w > 0. && a > 0. && a < 6.5) {
      vec2 w = P - D[i].xy; float r = length(w) + 1e-4;
      float lam = .19, k = 6.2832 / lam, x = r - .40 * a, s = .11 + .045 * a;
      float env = exp(-x * x / (s * s)), life = 1. - a / 6.5;
      float amp = D[i].w * life * life / (1. + 1.8 * r) * smoothstep(.002, .008, lam * q * q / F) * smoothstep(0., .25, a);
      r2 += (w / r) * amp * env * (-sin(k * x) - 2. * x / (s * s * k) * cos(k * x));
    }
  }
  vec2 slope = g * C.x + r2 * C.y * 2.4;
  vec2 off = vec2(slope.x * .4, slope.y) * (.0035 + .011 * q) * m;
  vec2 u = v + off; u.y = max(u.y, HZ + .003);
  u = mix(v, u, smoothstep(.15, .7, texture2D(M, u).r));        // never pull rocks or shore into the water
  vec3 c = plate(u);
  float light = W.z + .8 * W.y + .55 * W.w + .3 * W.x;
  c *= 1. + m * (clamp(r2.y * C.y, -1., 1.) * .30 + clamp(g.y * C.x, -1., 1.) * .035) * light;
  // sparkle on the water under the sun
  float col = exp(-pow((v.x - S.x) / (.014 + .2 * d), 2.));
  float yr = 2. * HZ - S.y;
  float vert = (.22 + .78 * exp(-pow((v.y - yr) / .17, 2.))) * smoothstep(0., .02, d);
  vec2 G = P + slope * .05;
  float n = noise(vec2(G.x * 4.2, G.y * 13.) + vec2(T * .30, -T * .95)) * noise(vec2(G.x * 2.6, G.y * 8.) + vec2(-T * .22, T * .55) + 7.3);
  float glint = mix(.26, smoothstep(.22, .5, n) * (1.3 - .45 * smoothstep(.3, .75, q)), smoothstep(.06, .22, q));
  vec3 sunc = mix(vec3(1., .98, .92), vec3(1., .80, .46), S.w);
  c += sunc * glint * col * vert * S.z * C.z * (.26 + .3 * S.w) * m;
  gl_FragColor = vec4(c, 1.);
}`
