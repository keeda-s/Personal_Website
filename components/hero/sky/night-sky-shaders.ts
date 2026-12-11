// GLSL for the night sky. WebGL 1 on purpose: it runs on every phone.
//
// Three small programs:
//   BAKE      paints the Milky Way once into a texture: its light in rgb, its dust in alpha.
//   COMPOSITE draws that texture every frame. The dust sits nearer than the light, so
//             it slides and drifts across the star clouds behind it.
//   STARS     draws every star as a soft point that twinkles on its own, including the
//             project stars, which get a glint and a wider glow.
//
// Depth: everything has a depth from 0 (far) to 1 (near). Near things shift further
// when the view moves, which is what makes the sky read as deep instead of flat.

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

// Output: rgb = the galaxy's light before any dust, a = how thick the dust is there.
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

  // Colour: cool blue edges, lavender clouds, a warm core, a little rose.
  vec3 cool = vec3(0.34, 0.50, 1.00);
  vec3 lavender = vec3(0.64, 0.60, 1.00);
  vec3 warm = vec3(1.00, 0.84, 0.76);
  vec3 rose = vec3(1.00, 0.46, 0.66);
  float coreGlow = exp(-(u * u / 0.085 + a * a / 0.016));
  float warmth = clamp(coreGlow * 1.15 + 0.30 * band * exp(-max(t, 0.0) * 2.2), 0.0, 1.0);
  vec3 tint = mix(mix(cool, lavender, starCloud), warm, warmth);

  float light = density * alongFade + 0.42 * coreGlow * (0.6 + 0.4 * fine);
  vec3 colour = tint * light;

  float knots = smoothstep(0.66, 0.84, fbm(sp * 5.5 + 71.0)) * band * (1.0 - coreGlow);
  colour += rose * knots * 0.20;

  // Unresolved stars: a fine grain that follows the clouds.
  vec2 cell = floor(gl_FragCoord.xy);
  float chance = clamp(light * 0.42, 0.0, 0.34);
  float grain = step(1.0 - chance, hash12(cell + 3.3)) * pow(hash12(cell + 9.1), 3.0);
  colour += vec3(0.86, 0.90, 1.0) * grain * 0.85;

  colour = 1.0 - exp(-colour * 0.78);
  colour += (hash12(cell + 0.71) - 0.5) / 255.0;

  gl_FragColor = vec4(max(colour, 0.0), clamp(dust / 2.5, 0.0, 1.0));
}
`

// Shared by the composite and star shaders: where a point of sky lands on screen.
const VIEW_UNIFORMS = /* glsl */ `
uniform vec2 uFrame;   // frame size, CSS pixels
uniform vec2 uPole;    // point the sky turns about, CSS pixels
uniform vec2 uTurn;    // cos, sin of the current turn
uniform vec2 uShift;   // how far the nearest things are shifted right now, CSS pixels
uniform vec2 uFocus;   // point the view leans in towards, CSS pixels
uniform float uZoom;   // how far it is leaning in (nearest things grow by this fraction)
`

export const COMPOSITE_FRAGMENT = /* glsl */ `
${PRECISION}
uniform sampler2D uGalaxy;
uniform vec2 uCanvas;    // canvas size, device pixels
uniform float uPx;       // device pixels per CSS pixel
uniform float uMin;      // shorter side of the frame, CSS pixels
uniform float uMargin;
uniform vec2 uTexSize;   // galaxy texture size, CSS pixels
uniform float uLight;    // galaxy brightness, including the fade-in
uniform float uTime;
uniform float uFlow;     // how much the dust drifts and the light shimmers
uniform vec2 uHorizon;   // where the sky fades into the land (fractions of the frame)
${VIEW_UNIFORMS}
${NOISE}

const float LIGHT_DEPTH = 0.10;
const float DUST_DEPTH = 0.46;

// The reverse of the star shader's placement: which bit of sky is behind this pixel.
vec2 skyBehind(vec2 screen, float depth) {
  vec2 s = uFocus + (screen - uFocus) / (1.0 + uZoom * depth) - uShift * depth;
  vec2 d = s - uPole;
  return uPole + vec2(d.x * uTurn.x + d.y * uTurn.y, -d.x * uTurn.y + d.y * uTurn.x);
}

void main() {
  vec2 screen = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y) / uPx;
  float lowSky = 1.0 - smoothstep(uHorizon.x, uHorizon.y, screen.y / uFrame.y);
  if (lowSky <= 0.0) {
    gl_FragColor = vec4(0.0);
    return;
  }

  vec2 lightSky = skyBehind(screen, LIGHT_DEPTH);
  vec3 light = texture2D(uGalaxy, (lightSky + uMargin) / uTexSize).rgb;

  // Most of the sky is outside the galaxy, so the moving parts are only worked out
  // where there is light for them to act on. The inside value fades them in with no seam.
  float inside = smoothstep(0.012, 0.045, max(light.r, max(light.g, light.b)));
  float seen = 1.0;
  float dust = 0.0;
  float shimmer = 1.0;
  if (inside > 0.0) {
    // The dust sits nearer than the light and drifts like very slow smoke in front of it.
    vec2 dustSky = skyBehind(screen, DUST_DEPTH);
    vec2 q = dustSky / uMin * 3.4;
    vec2 drift = vec2(
      vnoise(q + vec2(uTime * 0.021, 3.7)),
      vnoise(q + vec2(9.1, -uTime * 0.017))
    ) - 0.5;
    dustSky += drift * uFlow * uMin * 0.034;
    dust = texture2D(uGalaxy, (dustSky + uMargin) / uTexSize).a * 2.5 * inside;
    seen = exp(-1.9 * dust);

    // Slow waves of brightness roll through the star clouds.
    float wave = vnoise(lightSky / uMin * 3.0 + vec2(uTime * 0.034, -uTime * 0.022));
    shimmer = 1.0 + inside * uFlow * 0.16 * (wave - 0.5) * 2.0;
  }

  vec3 colour = light * seen * shimmer * uLight * lowSky;
  colour *= mix(vec3(1.0), vec3(1.0, 0.80, 0.68), clamp(dust * 0.9, 0.0, 1.0));
  colour += (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
  colour = max(colour, 0.0);

  // Premultiplied output: light adds to the page behind, dust dims it.
  float shade = (1.0 - seen) * 0.24 * lowSky * min(uLight, 1.0);
  float alpha = clamp(max(colour.r, max(colour.g, colour.b)) + shade, 0.0, 1.0);
  gl_FragColor = vec4(colour, alpha);
}
`

export const STAR_VERTEX = /* glsl */ `
attribute vec2 aPos;    // resting position in the sky, CSS pixels
attribute vec4 aLook;   // radius (CSS px), magnitude 0..1, twinkle phase, twinkle speed
attribute vec3 aColour;
attribute vec2 aDepth;  // depth 0 far .. 1 near; project-star strength (0 for ordinary stars)
uniform float uPx;      // device pixels per CSS pixel
uniform float uStarSize;
uniform float uMaxPoint;
uniform float uTime;
uniform float uTwinkle;
uniform float uReveal;
uniform float uBrightness;
uniform vec2 uHorizon;
${VIEW_UNIFORMS}
${NOISE}
varying vec3 vColour;
varying float vSharpness;
varying float vHalo;
varying float vProject;  // 0 for ordinary stars; above 0 draws a project star
varying float vHalf;     // half the sprite's width, CSS pixels

void main() {
  vec2 d = aPos - uPole;
  vec2 screen = uPole + vec2(d.x * uTurn.x - d.y * uTurn.y, d.x * uTurn.y + d.y * uTurn.x);
  screen += uShift * aDepth.x;
  screen = uFocus + (screen - uFocus) * (1.0 + uZoom * aDepth.x);
  float height = screen.y / uFrame.y;

  float shimmer = sin(uTime * aLook.w + aLook.z) * sin(uTime * aLook.w * 0.37 + aLook.z * 2.3);
  float size;

  if (aDepth.y > 0.0) {
    // A project star: the same light as its neighbours, only nearer and brighter.
    size = min(uMaxPoint, 128.0 * uPx);
    vProject = aDepth.y;
    vHalf = size / (2.0 * uPx);
    vSharpness = 0.0;
    vHalo = 0.0;
    vColour = vec3(aLook.y * (1.0 + uTwinkle * (0.09 * shimmer + 0.07 * sin(uTime * 1.05 + aLook.z))));
  } else {
    // Stars low in the sky shimmer more and sink into the haze, as real ones do. Unsteady
    // air also drifts across in slow patches, so the twinkling comes and goes in waves.
    float low = smoothstep(0.25, 0.80, height);
    float air = vnoise(screen / min(uFrame.x, uFrame.y) * 2.6 + vec2(uTime * 0.045, uTime * 0.018));
    float unsteady = mix(0.16, 0.58, low) * mix(0.55, 1.0, aLook.y) * (0.45 + 1.1 * air);
    float twinkle = 1.0 + uTwinkle * min(unsteady, 0.85) * shimmer;
    float haze = mix(1.0, 0.5, smoothstep(0.38, 0.80, height));
    float horizon = 1.0 - smoothstep(uHorizon.x, uHorizon.y, height);

    // Eyes adjusting to the dark: bright stars first, faint ones follow.
    float appear = clamp((uReveal * 1.7 - (1.0 - aLook.y)) / 0.7, 0.0, 1.0);

    float radius = aLook.x * uPx * uStarSize;
    size = max(3.0, radius * 7.0);
    vSharpness = (size * size) / (8.0 * radius * radius);
    vHalo = smoothstep(0.55, 1.0, aLook.y) * 0.16;
    vProject = 0.0;
    vHalf = 0.0;
    vColour = aColour * (uBrightness * twinkle * haze * horizon * appear);
  }

  gl_Position = vec4(screen.x / uFrame.x * 2.0 - 1.0, 1.0 - screen.y / uFrame.y * 2.0, 0.0, 1.0);
  gl_PointSize = size;
}
`

export const STAR_FRAGMENT = /* glsl */ `
${PRECISION}
varying vec3 vColour;
varying float vSharpness;
varying float vHalo;
varying float vProject;
varying float vHalf;

void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  vec3 colour;

  if (vProject > 0.0) {
    vec2 p = c * vHalf; // CSS pixels from the star's centre
    vec2 a = abs(p);
    float d2 = dot(p, p);
    float bright = smoothstep(0.45, 0.95, vProject); // 0 for the faint "coming soon" star
    float core = exp(-d2 / mix(1.6, 3.6, bright));
    float halo = mix(0.16, 0.36, bright) * exp(-d2 / mix(40.0, 100.0, bright));
    float bloom = 0.075 * bright * exp(-d2 / 1100.0);
    // A fine four-point glint that lengthens when the star is hovered.
    float reach = 10.5 + 15.0 * max(vProject - 1.0, 0.0);
    float glint = exp(-a.y * a.y / 0.42) * exp(-a.x / reach) + exp(-a.x * a.x / 0.42) * exp(-a.y / reach);
    float edge = 1.0 - smoothstep(0.45, 1.0, r2);
    colour = (vec3(1.0) * (core + 0.70 * bright * glint) + vec3(0.74, 0.83, 1.0) * (halo + bloom)) * vColour * edge;
  } else {
    float edge = 1.0 - smoothstep(0.55, 1.0, r2);
    colour = vColour * (exp(-r2 * vSharpness) + vHalo * exp(-r2 * 5.0)) * edge;
  }

  gl_FragColor = vec4(colour, max(colour.r, max(colour.g, colour.b)));
}
`
