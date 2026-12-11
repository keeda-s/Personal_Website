// GLSL for the night sky. WebGL 1 on purpose: it runs on every phone.
//
// Three small programs:
//   BAKE      paints the Milky Way once into a texture (clouds, dust lanes, star grain).
//   COMPOSITE draws that texture every frame, turned slightly about the sky's pole.
//   STARS     draws every star as a soft point that twinkles on its own.

const PRECISION = /* glsl */ `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`

const NOISE = /* glsl */ `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, w.x), mix(c, d, w.x), w.y);
}

const mat2 OCTAVE_TURN = mat2(0.8, 0.6, -0.6, 0.8);

float fbm(vec2 p) {
  float amplitude = 0.5;
  float total = 0.0;
  for (int octave = 0; octave < 5; octave++) {
    total += amplitude * vnoise(p);
    p = OCTAVE_TURN * p * 2.03 + 11.7;
    amplitude *= 0.5;
  }
  return total / 0.96875;
}
`

export const FULLSCREEN_VERTEX = /* glsl */ `
attribute vec2 aCorner;
void main() {
  gl_Position = vec4(aCorner, 0.0, 1.0);
}
`

// Output: rgb = light the galaxy adds, a = how much its dust darkens the sky behind.
export const BAKE_FRAGMENT = /* glsl */ `
${PRECISION}
uniform float uScale;   // texture pixels per CSS pixel
uniform float uMargin;  // CSS pixels of sky kept beyond the frame, for the slow turn
uniform vec2 uCore;     // brightest point of the galaxy, CSS pixels
uniform vec2 uDir;      // unit vector along the band, pointing up the sky
uniform float uMin;     // shorter side of the frame, CSS pixels
uniform float uLen;     // core-to-top distance, in units of uMin
uniform float uWidth;
uniform float uBend;
uniform float uSeed;
${NOISE}

void main() {
  vec2 sky = gl_FragCoord.xy / uScale - uMargin;
  vec2 p = (sky - uCore) / uMin;
  vec2 across = vec2(uDir.y, -uDir.x);
  float u = dot(p, uDir);
  float v = dot(p, across) - uBend * u * u / uLen;
  float t = u / uLen; // 0 at the core, 1 where the band leaves the top

  vec2 sp = vec2(u, v / uWidth) + uSeed * 3.17;
  vec2 warp = vec2(fbm(sp * 1.3 + 4.1), fbm(sp * 1.3 + 9.2)) - 0.5;
  float a = v / uWidth + 0.09 * warp.y;

  // Band profile: a wide bulge around the core, narrowing up the sky.
  float bulge = exp(-pow(u / 0.46, 2.0));
  float sigma = mix(0.082, 0.150, bulge) * (1.0 + 0.55 * warp.x);
  float band = exp(-a * a / (2.0 * sigma * sigma));
  float halo = exp(-a * a / (14.0 * sigma * sigma));
  float alongFade = mix(0.30, 1.0, exp(-pow(max(t, 0.0) / 0.75, 1.5)));

  // Star clouds: billowing noise, stretched along the band.
  vec2 cp = vec2(u * 2.6, a * 5.2) + uSeed;
  vec2 swirl = vec2(fbm(cp * 0.9 + 1.7), fbm(cp * 0.9 + 5.3)) - 0.5;
  float clouds = fbm(cp * 1.5 + 1.7 * swirl);
  float fine = fbm(cp * 4.2 + 2.6 * swirl + 13.0);
  float starCloud = smoothstep(0.28, 0.78, clouds);
  float density = band * (0.34 + 0.80 * starCloud) * (0.76 + 0.48 * fine) + 0.13 * halo;

  // Dust: one wandering rift down the middle, plus loose filaments.
  float riftCentre = 0.014 + 0.11 * (fbm(vec2(u * 1.9 + 3.0, 7.7 + uSeed)) - 0.5);
  float riftWidth = 0.020 + 0.030 * fbm(vec2(u * 2.7, 2.2 + uSeed));
  float rift = exp(-pow((a - riftCentre) / riftWidth, 2.0));
  float riftReach = smoothstep(-0.30, 0.02, t) * (1.0 - 0.45 * smoothstep(0.55, 1.2, t));
  float threads = fbm(vec2(u * 5.2, a * 23.0) + 3.0 * swirl + 31.0);
  float patches = smoothstep(0.54, 0.84, fbm(cp * 2.6 + 2.0 * swirl + 47.0));
  float dust = rift * riftReach * (0.40 + 0.95 * threads) + band * patches * 0.45;
  float seen = exp(-2.0 * dust);

  // Colour: cool blue edges, lavender clouds, a warm core, a little rose.
  vec3 cool = vec3(0.34, 0.50, 1.00);
  vec3 lavender = vec3(0.64, 0.60, 1.00);
  vec3 warm = vec3(1.00, 0.84, 0.76);
  vec3 rose = vec3(1.00, 0.46, 0.66);
  float coreGlow = exp(-(u * u / 0.085 + a * a / 0.016));
  float warmth = clamp(coreGlow * 1.15 + 0.30 * band * exp(-max(t, 0.0) * 2.2), 0.0, 1.0);
  vec3 tint = mix(mix(cool, lavender, starCloud), warm, warmth);

  float light = (density * alongFade + 0.42 * coreGlow * (0.6 + 0.4 * fine)) * seen;
  vec3 colour = tint * light;
  colour *= mix(vec3(1.0), vec3(1.0, 0.80, 0.68), clamp(dust * 0.9, 0.0, 1.0));

  float knots = smoothstep(0.66, 0.84, fbm(sp * 5.5 + 71.0)) * band * (1.0 - coreGlow);
  colour += rose * knots * 0.20 * seen;

  // Unresolved stars: a fine grain that follows the clouds and thins out in the dust.
  vec2 cell = floor(gl_FragCoord.xy);
  float chance = clamp(light * 0.42, 0.0, 0.34);
  float grain = step(1.0 - chance, hash12(cell + 3.3)) * pow(hash12(cell + 9.1), 3.0);
  colour += vec3(0.86, 0.90, 1.0) * grain * 0.85;

  colour = 1.0 - exp(-colour * 0.78);
  colour += (hash12(cell + 0.71) - 0.5) / 255.0;

  float shade = clamp(band * (1.0 - seen) * 0.30, 0.0, 0.4);
  gl_FragColor = vec4(max(colour, 0.0), shade);
}
`

export const COMPOSITE_FRAGMENT = /* glsl */ `
${PRECISION}
uniform sampler2D uGalaxy;
uniform vec2 uCanvas;    // canvas size, device pixels
uniform float uPx;       // device pixels per CSS pixel
uniform vec2 uFrame;     // frame size, CSS pixels
uniform vec2 uPole;      // point the sky turns about, CSS pixels
uniform vec2 uTurn;      // cos, sin of the current turn
uniform float uMargin;
uniform vec2 uTexSize;   // galaxy texture size, CSS pixels
uniform float uLight;    // galaxy brightness, including the fade-in
uniform vec2 uHorizon;   // where the sky fades into the land (fractions of the frame)
${NOISE}

void main() {
  vec2 screen = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y) / uPx;
  vec2 d = screen - uPole;
  vec2 sky = uPole + vec2(d.x * uTurn.x + d.y * uTurn.y, -d.x * uTurn.y + d.y * uTurn.x);
  vec4 galaxy = texture2D(uGalaxy, (sky + uMargin) / uTexSize);

  float lowSky = 1.0 - smoothstep(uHorizon.x, uHorizon.y, screen.y / uFrame.y);
  vec3 colour = galaxy.rgb * uLight * lowSky;
  colour += (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
  colour = max(colour, 0.0);

  // Premultiplied output: light adds to the page behind, dust dims it.
  float shade = galaxy.a * lowSky * min(uLight, 1.0);
  float alpha = clamp(max(colour.r, max(colour.g, colour.b)) + shade, 0.0, 1.0);
  gl_FragColor = vec4(colour, alpha);
}
`

export const STAR_VERTEX = /* glsl */ `
attribute vec2 aPos;    // position in the sky, CSS pixels
attribute vec4 aLook;   // radius (CSS px), magnitude 0..1, twinkle phase, twinkle speed
attribute vec3 aColour;
uniform vec2 uFrame;
uniform vec2 uPole;
uniform vec2 uTurn;
uniform float uPx;      // device pixels per CSS pixel, times the star-size control
uniform float uTime;
uniform float uTwinkle;
uniform float uReveal;
uniform float uBrightness;
uniform vec2 uHorizon;
varying vec3 vColour;
varying float vSharpness;
varying float vHalo;

void main() {
  vec2 d = aPos - uPole;
  vec2 screen = uPole + vec2(d.x * uTurn.x - d.y * uTurn.y, d.x * uTurn.y + d.y * uTurn.x);
  float height = screen.y / uFrame.y;

  // Stars low in the sky shimmer more and sink into the haze, as real ones do.
  float low = smoothstep(0.25, 0.80, height);
  float shimmer = sin(uTime * aLook.w + aLook.z) * sin(uTime * aLook.w * 0.37 + aLook.z * 2.3);
  float twinkle = 1.0 + uTwinkle * mix(0.10, 0.46, low) * mix(0.55, 1.0, aLook.y) * shimmer;
  float haze = mix(1.0, 0.5, smoothstep(0.38, 0.80, height));
  float horizon = 1.0 - smoothstep(uHorizon.x, uHorizon.y, height);

  // Eyes adjusting to the dark: bright stars first, faint ones follow.
  float appear = clamp((uReveal * 1.7 - (1.0 - aLook.y)) / 0.7, 0.0, 1.0);

  float radius = aLook.x * uPx;
  float size = max(3.0, radius * 7.0);
  vSharpness = (size * size) / (8.0 * radius * radius);
  vHalo = smoothstep(0.55, 1.0, aLook.y) * 0.16;
  vColour = aColour * (uBrightness * twinkle * haze * horizon * appear);

  gl_Position = vec4(screen.x / uFrame.x * 2.0 - 1.0, 1.0 - screen.y / uFrame.y * 2.0, 0.0, 1.0);
  gl_PointSize = size;
}
`

export const STAR_FRAGMENT = /* glsl */ `
${PRECISION}
varying vec3 vColour;
varying float vSharpness;
varying float vHalo;

void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  float edge = 1.0 - smoothstep(0.55, 1.0, r2);
  float glow = (exp(-r2 * vSharpness) + vHalo * exp(-r2 * 5.0)) * edge;
  vec3 colour = vColour * glow;
  gl_FragColor = vec4(colour, max(colour.r, max(colour.g, colour.b)));
}
`
