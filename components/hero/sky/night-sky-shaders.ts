// GLSL for the night sky. WebGL 1 on purpose: it runs on every phone.
//
// Three small programs:
//   BAKE      paints the Milky Way's texture once, as a long strip that joins up with
//             itself end to end: star clouds, dust, star grain.
//   COMPOSITE draws the galaxy every frame. Its shape stays put while the strip slides
//             up through it, so the galaxy flows upward without ever ending. The dust
//             is nearer than the light and flows a little faster.
//   STARS     draws every star as a soft point that twinkles on its own and rises
//             along the galaxy, wrapping round out of sight. It also draws the project
//             stars, which hold their place while the sky streams past them.
//
// Depth: everything has a depth from 0 (far) to 1 (near). Near things rise faster and
// shift further when the view moves, which is what makes the sky read as deep.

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

// Band shape, shared by the composite shader and the stars that follow the band.
const BAND = /* glsl */ `
float bandSigma(float u) {
  return mix(0.082, 0.150, exp(-pow(u / 0.46, 2.0)));
}
float bandAlongFade(float t) {
  return mix(0.30, 1.0, exp(-pow(max(t, 0.0) / 0.75, 1.5)));
}
`

// How far either side of the band's centre line the strip reaches, in band widths.
const STRIP_HALF = "0.55"

export const FULLSCREEN_VERTEX = /* glsl */ `
attribute vec2 aCorner;
void main() {
  gl_Position = vec4(aCorner, 0.0, 1.0);
}
`

// The strip. x runs along the band and repeats every uPeriod; y runs across it.
// Output: r = star-cloud density, g = dust thickness, b = star grain, a = edge wobble.
export const BAKE_FRAGMENT = /* glsl */ `
${PRECISION}
uniform vec2 uStrip;    // strip size, texture pixels
uniform float uPeriod;  // strip length along the band, in units of the frame's shorter side
uniform float uSeed;
${NOISE}

// Value noise that repeats every period cells along x, so the strip has no seam.
float pnoise(vec2 p, float period) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float x0 = mod(i.x, period);
  float x1 = mod(i.x + 1.0, period);
  float a = hash12(vec2(x0, i.y));
  float b = hash12(vec2(x1, i.y));
  float c = hash12(vec2(x0, i.y + 1.0));
  float d = hash12(vec2(x1, i.y + 1.0));
  return mix(mix(a, b, w.x), mix(c, d, w.x), w.y);
}

float pfbm(vec2 p, float period) {
  float amplitude = 0.5;
  float total = 0.0;
  for (int octave = 0; octave < 5; octave++) {
    total += amplitude * pnoise(p, period);
    p = p * 2.0 + vec2(5.3, 11.7);
    period *= 2.0;
    amplitude *= 0.5;
  }
  return total / 0.96875;
}

// Noise at roughly fx waves per unit along the band and fy across, nudged so a
// whole number of cells fits the strip.
float cloud(float s, float a, float fx, float fy, vec2 offset) {
  float cells = max(1.0, floor(fx * uPeriod + 0.5));
  return pfbm(vec2(s / uPeriod * cells, a * fy) + offset, cells);
}

void main() {
  float s = gl_FragCoord.x / uStrip.x * uPeriod;
  float a = (gl_FragCoord.y / uStrip.y - 0.5) * 2.0 * ${STRIP_HALF};
  vec2 seed = vec2(uSeed * 3.17, uSeed);

  float wobble = cloud(s, a, 1.3, 1.3, seed + 9.2);

  // Star clouds: billowing noise, stretched along the band.
  vec2 swirl = vec2(cloud(s, a, 2.34, 4.68, seed + 1.7), cloud(s, a, 2.34, 4.68, seed + 5.3)) - 0.5;
  float clouds = cloud(s, a, 3.4, 5.4, seed + 3.0 * swirl);
  float fine = cloud(s, a, 10.9, 14.0, seed + 4.0 * swirl + 13.0);
  float starCloud = smoothstep(0.28, 0.78, clouds);
  float density = (0.34 + 0.80 * starCloud) * (0.76 + 0.48 * fine);

  // Dust: one wandering rift down the middle, plus loose filaments.
  float riftCentre = 0.014 + 0.17 * (cloud(s, 0.0, 1.9, 0.0, vec2(3.0, 7.7 + uSeed)) - 0.5);
  float riftGate = mix(0.55, 1.0, smoothstep(0.36, 0.62, cloud(s, 0.0, 1.2, 0.0, vec2(8.0, 4.4 + uSeed))));
  float riftWidth = 0.022 + 0.036 * cloud(s, 0.0, 2.7, 0.0, vec2(0.0, 2.2 + uSeed));
  float rift = exp(-pow((a - riftCentre) / riftWidth, 2.0));
  float threads = cloud(s, a, 5.2, 23.0, 3.0 * swirl + 31.0);
  float patches = smoothstep(0.54, 0.84, cloud(s, a, 6.8, 9.5, seed + 2.0 * swirl + 47.0));
  float dust = rift * riftGate * (0.40 + 0.95 * threads) + exp(-a * a / 0.022) * patches * 0.5;

  // Unresolved stars: a fine grain that is denser where the clouds are.
  vec2 cell = floor(gl_FragCoord.xy);
  float grain = step(1.0 - 0.22 * density, hash12(cell + 3.3)) * pow(hash12(cell + 9.1), 3.0);

  float dither = (hash12(cell + 0.71) - 0.5) / 255.0;
  gl_FragColor = vec4(density / 1.4 + dither, dust / 2.5 + dither, grain, wobble + dither);
}
`

// Shared by the composite and star shaders: how the view is shifted right now.
const VIEW_UNIFORMS = /* glsl */ `
uniform vec2 uFrame;   // frame size, CSS pixels
uniform vec2 uShift;   // how far the nearest things are shifted right now, CSS pixels
uniform vec2 uFocus;   // point the view leans in towards, CSS pixels
uniform float uZoom;   // how far it is leaning in (nearest things grow by this fraction)
`

const GALAXY_UNIFORMS = /* glsl */ `
uniform vec2 uCore;     // brightest point of the galaxy, CSS pixels
uniform vec2 uDir;      // unit vector along the band, pointing up the sky
uniform float uMin;     // shorter side of the frame, CSS pixels
uniform float uLen;     // core-to-top distance, in units of uMin
uniform float uWidth;
uniform float uBend;
`

export const COMPOSITE_FRAGMENT = /* glsl */ `
${PRECISION}
uniform sampler2D uGalaxy;
uniform vec2 uCanvas;    // canvas size, device pixels
uniform float uPx;       // device pixels per CSS pixel
uniform float uPeriod;   // strip length, in units of uMin
uniform vec2 uFlow;      // how far the light and the dust have flowed up the band, units of uMin
uniform float uLight;    // galaxy brightness, including the fade-in
uniform float uTime;
uniform float uLife;     // how much the dust drifts and the light shimmers
uniform vec2 uHorizon;   // where the sky fades into the land (fractions of the frame)
${GALAXY_UNIFORMS}
${VIEW_UNIFORMS}
${NOISE}
${BAND}

const float LIGHT_DEPTH = 0.10;
const float DUST_DEPTH = 0.46;

// Which bit of sky is behind this pixel, in band coordinates: x along the band from
// the core (units of uMin), y across it (band widths).
vec2 bandBehind(vec2 screen, float depth) {
  vec2 sky = uFocus + (screen - uFocus) / (1.0 + uZoom * depth) - uShift * depth;
  vec2 p = (sky - uCore) / uMin;
  float u = dot(p, uDir);
  float v = dot(p, vec2(uDir.y, -uDir.x)) - uBend * u * u / uLen;
  return vec2(u, v / uWidth);
}

vec4 strip(float along, float across) {
  return texture2D(uGalaxy, vec2(fract(along / uPeriod), clamp(across / (2.0 * ${STRIP_HALF}) + 0.5, 0.0, 1.0)));
}

void main() {
  vec2 screen = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y) / uPx;
  float lowSky = 1.0 - smoothstep(uHorizon.x, uHorizon.y, screen.y / uFrame.y);
  vec2 band = bandBehind(screen, LIGHT_DEPTH);
  float u = band.x;
  float sigma = bandSigma(u);
  // Most of the sky is outside the galaxy; stop early there.
  if (lowSky <= 0.0 || band.y * band.y > 49.0 * sigma * sigma) {
    gl_FragColor = vec4(0.0);
    return;
  }

  // The band's shape stays where it is. What it is made of slides up through it.
  vec4 clouds = strip(u - uFlow.x, band.y);
  float t = u / uLen; // 0 at the core, 1 where the band leaves the top
  float a = band.y + 0.09 * (clouds.a - 0.5);
  // A second, unrelated reading of the wobble makes the band's edges swell and thin.
  sigma *= 1.0 + 0.55 * (strip(u - uFlow.x + uPeriod * 0.37, band.y * 0.5).a - 0.5);
  float inBand = exp(-a * a / (2.0 * sigma * sigma));
  float halo = exp(-band.y * band.y / (14.0 * sigma * sigma));
  float density = clouds.r * 1.4;
  float starCloud = smoothstep(0.42, 1.05, density);

  // Colour: cool blue edges, lavender clouds, a warm core, a little rose.
  vec3 cool = vec3(0.34, 0.50, 1.00);
  vec3 lavender = vec3(0.64, 0.60, 1.00);
  vec3 warm = vec3(1.00, 0.84, 0.76);
  vec3 rose = vec3(1.00, 0.46, 0.66);
  float coreGlow = exp(-(u * u / 0.085 + a * a / 0.016));
  float warmth = clamp(coreGlow * 1.15 + 0.30 * inBand * exp(-max(t, 0.0) * 2.2), 0.0, 1.0);
  vec3 tint = mix(mix(cool, lavender, starCloud), warm, warmth);

  float light = (inBand * density + 0.13 * halo) * bandAlongFade(t) + 0.42 * coreGlow * (0.55 + 0.35 * density);
  vec3 colour = tint * light;
  colour += rose * smoothstep(0.60, 0.78, clouds.a) * inBand * (1.0 - coreGlow) * 0.20;
  colour += vec3(0.86, 0.90, 1.0) * clouds.b * 0.85 * clamp(light * 1.6, 0.0, 1.0);
  colour = 1.0 - exp(-colour * 0.78);

  // The moving parts only matter inside the band itself, not out in its faint halo.
  float seen = 1.0;
  float dust = 0.0;
  float shimmer = 1.0;
  if (inBand > 0.02) {
    // The dust sits nearer than the light: it flows faster and drifts like slow smoke.
    vec2 dustBand = bandBehind(screen, DUST_DEPTH);
    vec2 q = dustBand * vec2(3.4, 3.4 * uWidth);
    vec2 drift = vec2(
      vnoise(q + vec2(uTime * 0.021, 3.7)),
      vnoise(q + vec2(9.1, -uTime * 0.017))
    ) - 0.5;
    dustBand += drift * uLife * vec2(0.034, 0.034 / uWidth);
    float reach = smoothstep(-0.30, 0.02, t) * (1.0 - 0.45 * smoothstep(0.55, 1.2, t));
    dust = strip(dustBand.x - uFlow.y, dustBand.y).g * 2.5 * mix(0.5, 1.0, reach) * smoothstep(0.02, 0.10, inBand);
    seen = exp(-1.9 * dust);

    // Slow waves of brightness roll through the star clouds.
    float wave = vnoise(band * vec2(3.0, 3.0 * uWidth) + vec2(uTime * 0.034, -uTime * 0.022));
    shimmer = 1.0 + uLife * 0.16 * (wave - 0.5) * 2.0 * smoothstep(0.02, 0.10, inBand);
  }

  colour *= seen * shimmer * uLight * lowSky;
  colour *= mix(vec3(1.0), vec3(1.0, 0.80, 0.68), clamp(dust * 0.9, 0.0, 1.0));
  colour += (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
  colour = max(colour, 0.0);

  // Premultiplied output: light adds to the page behind, dust dims it.
  float shade = (1.0 - seen) * inBand * 0.26 * lowSky * min(uLight, 1.0);
  float alpha = clamp(max(colour.r, max(colour.g, colour.b)) + shade, 0.0, 1.0);
  gl_FragColor = vec4(colour, alpha);
}
`

export const STAR_VERTEX = /* glsl */ `
// Ordinary stars: aPos = distance along the rise (CSS px, wraps at uTrack.x) and
// across it. Project stars: aPos = where they are on screen right now.
attribute vec2 aPos;
attribute vec4 aLook;   // radius (CSS px), magnitude 0..1, twinkle phase, twinkle speed
attribute vec3 aColour;
attribute vec2 aDepth;  // depth 0 far .. 1 near; kind: 0 field star, -1 band star, above 0 project star
uniform float uPx;      // device pixels per CSS pixel
uniform float uStarSize;
uniform float uMaxPoint;
uniform float uTime;
uniform float uTwinkle;
uniform float uReveal;
uniform float uBrightness;
uniform vec2 uHorizon;
uniform vec2 uOrigin;    // where the rise starts, CSS pixels
uniform vec2 uTrack;     // length of the rise before it wraps; how far along it the core is
uniform float uRise;     // how far the nearest stars have risen, CSS pixels
uniform vec3 uGuides[4]; // the project stars: x, y on screen, strength
uniform float uPull;
${GALAXY_UNIFORMS}
${VIEW_UNIFORMS}
${NOISE}
${BAND}
varying vec3 vColour;
varying float vSharpness;
varying float vHalo;
varying float vProject;  // 0 for ordinary stars; above 0 draws a project star
varying float vHalf;     // half the sprite's width, CSS pixels

void main() {
  float shimmer = sin(uTime * aLook.w + aLook.z) * sin(uTime * aLook.w * 0.37 + aLook.z * 2.3);
  vec2 screen;
  float size;

  if (aDepth.y > 0.0) {
    // A project star: the same light as its neighbours, only brighter. It holds its
    // place while the sky streams past.
    screen = aPos;
    size = min(uMaxPoint, 128.0 * uPx);
    vProject = aDepth.y;
    vHalf = size / (2.0 * uPx);
    vSharpness = 0.0;
    vHalo = 0.0;
    vColour = vec3(aLook.y * (1.0 + uTwinkle * (0.09 * shimmer + 0.07 * sin(uTime * 1.05 + aLook.z))));
  } else {
    // Every star rises along the galaxy and wraps round out of sight. Near ones rise faster.
    float along = mod(aPos.x + uRise * mix(0.25, 1.0, aDepth.x), uTrack.x);
    float across = aPos.y;
    float flow = 1.0;
    if (aDepth.y < 0.0) {
      // Band stars keep to the galaxy: they spread through its bulge and follow its arch.
      float u = (along - uTrack.y) / uMin;
      across = across * bandSigma(u) / 0.082 + uBend * u * u / uLen * uMin;
      flow = mix(0.5, 1.0, bandAlongFade(u / uLen));
    }
    screen = uOrigin + uDir * along + vec2(uDir.y, -uDir.x) * across;
    screen += uShift * aDepth.x;
    screen = uFocus + (screen - uFocus) * (1.0 + uZoom * aDepth.x);

    // Passing a project star, a star swings a little wide of it and catches its light.
    float lit = 0.0;
    for (int index = 0; index < 4; index++) {
      vec2 away = screen - uGuides[index].xy;
      float closeness = uGuides[index].z * exp(-dot(away, away) / 4200.0);
      screen += away * 0.30 * uPull * closeness;
      lit += closeness;
    }

    // Stars low in the sky shimmer more and sink into the haze, as real ones do. Unsteady
    // air also drifts across in slow patches, so the twinkling comes and goes in waves.
    float height = screen.y / uFrame.y;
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
    vColour = aColour * (uBrightness * twinkle * haze * horizon * appear * flow * (1.0 + 0.9 * uPull * lit));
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
