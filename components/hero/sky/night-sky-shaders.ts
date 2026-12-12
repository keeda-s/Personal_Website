// GLSL for the night sky. WebGL 1 on purpose: it runs on every phone.
//
// Four small programs:
//   BAKE      paints the Milky Way's texture once, as a long strip that joins up with
//             itself end to end: star clouds, dust, star grain.
//   COMPOSITE draws the galaxy's soft light every frame, into a picture a little
//             coarser than the screen (clouds do not need every pixel). Its shape stays
//             put while the strip slides up through it, so the galaxy flows upward
//             without ever ending. The dust is nearer than the light and flows faster.
//   FINISH    lays that picture onto the screen at full sharpness and adds the galaxy's
//             finest detail, its grain of unresolved stars, pixel for pixel.
//   STARS     draws every star as a soft point that twinkles on its own and rises
//             along the galaxy, wrapping round out of sight. It also draws the project
//             stars, which hold their place while the sky streams past them.
//
// Depth: everything has a depth from 0 (far) to 1 (near). Near things move faster and
// shift further when the view moves. On top of that the star field is a true volume
// that the viewer travels through, towards the galaxy's core. Each star appears small
// and faint far ahead, moves outward from the core with real perspective (slowly while
// it is far, faster as it nears), grows and brightens, and leaves past the edge of the
// view. That is what makes the sky read as a place you are inside of.
//
// Time: the night keeps deepening for minutes (uDeep), and slow swells change how
// clear the air is, how bright the galaxy is and how warm its light is.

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
  // A handful of small bright knots, where the star clouds bunch up.
  float knots = pow(smoothstep(0.64, 0.90, cloud(s, a, 8.6, 11.0, seed + 2.0 * swirl + 71.0)), 1.5);
  float density = (0.34 + 0.80 * starCloud) * (0.76 + 0.48 * fine) * (1.0 + 0.85 * knots);

  // Dust: a rift that wanders down the middle and breaks up in places, a second lane
  // that peels away from it and rejoins, and loose filaments.
  float riftCentre = 0.014 + 0.20 * (cloud(s, 0.0, 1.9, 0.0, vec2(3.0, 7.7 + uSeed)) - 0.5);
  float riftGate = mix(0.38, 1.0, smoothstep(0.36, 0.62, cloud(s, 0.0, 1.2, 0.0, vec2(8.0, 4.4 + uSeed))));
  float riftWidth = 0.022 + 0.036 * cloud(s, 0.0, 2.7, 0.0, vec2(0.0, 2.2 + uSeed));
  float rift = exp(-pow((a - riftCentre) / riftWidth, 2.0));
  float forkOffset = 0.26 * (cloud(s, 0.0, 1.1, 0.0, vec2(5.0, 9.9 + uSeed)) - 0.5);
  float forkWidth = 0.011 + 0.020 * cloud(s, 0.0, 3.1, 0.0, vec2(6.0, 1.3 + uSeed));
  float fork = exp(-pow((a - riftCentre - forkOffset) / forkWidth, 2.0)) * smoothstep(0.025, 0.07, abs(forkOffset));
  float threads = cloud(s, a, 5.2, 23.0, 3.0 * swirl + 31.0);
  float patches = smoothstep(0.54, 0.84, cloud(s, a, 6.8, 9.5, seed + 2.0 * swirl + 47.0));
  float dust = (rift * riftGate + 0.62 * fork) * (0.40 + 0.95 * threads) + exp(-a * a / 0.022) * patches * 0.34;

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

// Shared by the two galaxy shaders: where a pixel falls in the band, and reading the strip there.
const STRIP_LOOKUP = /* glsl */ `
// The galaxy is a stack of slices at different depths. Each shifts and flows by its own
// amount, so they slide over one another and the band reads as a volume, not a ribbon.
const float LIGHT_DEPTH = 0.10;
const float CLOUD_DEPTH = 0.26;
const float DUST_DEPTH = 0.46;
const float WISP_DEPTH = 0.80;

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

// The strip only reaches so far across; past its edge there is no texture, only glow.
float insideStrip(float across) {
  return 1.0 - smoothstep(0.80, 1.0, abs(across) / ${STRIP_HALF});
}
`

export const COMPOSITE_FRAGMENT = /* glsl */ `
${PRECISION}
uniform sampler2D uGalaxy;
uniform vec2 uCanvas;    // size of the picture being drawn, in its own pixels
uniform float uPx;       // those pixels per CSS pixel
uniform float uPeriod;   // strip length, in units of uMin
uniform vec4 uFlow;      // how far each slice has flowed up the band, units of uMin: far clouds, dust, nearer clouds, wisps
uniform float uLight;    // galaxy brightness, including the fade-in
uniform float uUnroll;   // 0..1 as the galaxy lights up from its core outward
uniform float uDeep;     // 0..1 as the night deepens over minutes
uniform float uMood;     // -1 cool .. 1 warm, a very slow swell
uniform float uTime;
uniform float uLife;     // how much the dust drifts and the light shimmers
uniform vec2 uHorizon;   // where the sky fades into the land (fractions of the frame)
${GALAXY_UNIFORMS}
${VIEW_UNIFORMS}
${NOISE}
${BAND}

${STRIP_LOOKUP}

void main() {
  vec2 screen = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y) / uPx;
  float lowSky = 1.0 - smoothstep(uHorizon.x, uHorizon.y, screen.y / uFrame.y);
  vec2 band = bandBehind(screen, LIGHT_DEPTH);
  float u = band.x;
  float sigma = bandSigma(u);
  float reachSq = band.y * band.y / (sigma * sigma);
  // Most of the sky is outside the galaxy; stop early there.
  if (lowSky <= 0.0 || reachSq > 49.0) {
    gl_FragColor = vec4(0.0);
    return;
  }

  // The band's shape stays where it is. What it is made of slides up through it.
  vec4 clouds = strip(u - uFlow.x, band.y);
  float inStrip = insideStrip(band.y);
  float t = u / uLen; // 0 at the core, 1 where the band leaves the top
  float a = band.y + 0.09 * (clouds.a - 0.5);
  // The band's edges swell and thin along its length. Two slow waves that each fit the
  // strip a whole number of times, so they flow with the clouds and never jump.
  float swell = 6.2832 * (u - uFlow.x) / uPeriod;
  sigma *= 1.0 + 0.13 * sin(swell * floor(uPeriod * 1.2 + 0.5) + 1.3) + 0.09 * sin(swell * floor(uPeriod * 2.7 + 0.5) + 4.1);
  float inBand = exp(-a * a / (2.0 * sigma * sigma));
  // The outer glow widens as eyes adjust to the dark.
  float halo = exp(-reachSq / mix(14.0, 21.0, uDeep)) * (1.0 - smoothstep(30.0, 49.0, reachSq));
  float density = mix(0.62, clouds.r * 1.4, inStrip);

  // The moving parts only matter inside the band itself, not out in its faint halo.
  float seen = 1.0;
  float dust = 0.0;
  float shimmer = 1.0;
  float blush = 0.0;
  if (inBand > 0.02) {
    float within = smoothstep(0.02, 0.10, inBand);
    // Slow smoke: everything nearer than the far clouds is pushed about a little.
    vec2 q = band * vec2(3.4, 3.4 * uWidth);
    vec2 drift = vec2(
      vnoise(q + vec2(uTime * 0.021, 3.7)),
      vnoise(q + vec2(9.1, -uTime * 0.017))
    ) - 0.5;
    vec2 push = drift * uLife * vec2(0.034, 0.034 / uWidth);

    // Nearer star clouds, a different stretch of the strip at its own depth and pace.
    // Where they cross the far clouds the light knots up, and the knots keep changing.
    vec2 nearBand = bandBehind(screen, CLOUD_DEPTH) + push * 0.7;
    vec4 nearClouds = strip(nearBand.x * 0.83 - uFlow.z + uPeriod * 0.41, -nearBand.y * 0.92);
    density *= mix(1.0, 0.56 + 0.63 * nearClouds.r * 1.4, within);
    blush = smoothstep(0.52, 0.80, nearClouds.a) * within;

    // The dust sits nearer still: it flows faster and drifts like smoke.
    vec2 dustBand = bandBehind(screen, DUST_DEPTH) + push;
    float reach = smoothstep(-0.30, 0.02, t) * (1.0 - 0.45 * smoothstep(0.55, 1.2, t));
    dust = strip(dustBand.x - uFlow.y, dustBand.y).g * 2.5 * mix(0.5, 1.0, reach);
    // Foreground wisps: big, soft and quicker, the nearest thing in the sky.
    vec2 wispBand = bandBehind(screen, WISP_DEPTH) + push * 1.6;
    dust += 0.42 * strip(wispBand.x * 0.58 - uFlow.w + uPeriod * 0.19, wispBand.y * 0.55 + 0.06).g * 2.5;
    dust *= within;
    seen = exp(-1.9 * dust);

    // Slow waves of brightness roll through the star clouds (the same slow field
    // that pushes the smoke about, read again so it costs nothing more).
    shimmer = 1.0 + uLife * 0.16 * (drift.x - drift.y) * 1.4 * within;
  }
  float starCloud = smoothstep(0.42, 1.05, density);

  // Colour: cool blue edges, lavender clouds, a warm core, a little rose.
  vec3 cool = vec3(0.34, 0.50, 1.00);
  vec3 lavender = vec3(0.64, 0.60, 1.00);
  vec3 warm = vec3(1.00, 0.84, 0.76);
  vec3 rose = vec3(1.00, 0.46, 0.66);
  float coreGlow = exp(-(u * u / 0.085 + a * a / 0.016));
  float warmth = clamp(coreGlow * 1.15 + 0.30 * inBand * exp(-max(t, 0.0) * 2.2) + 0.16 * blush * starCloud, 0.0, 1.0);
  vec3 tint = mix(mix(cool, lavender, starCloud), warm, warmth);

  float light = (inBand * density + (0.13 + 0.07 * uDeep) * halo) * bandAlongFade(t) + 0.42 * coreGlow * (0.55 + 0.35 * density);
  vec3 colour = tint * light;
  colour += rose * smoothstep(0.60, 0.78, clouds.a) * inBand * (1.0 - coreGlow) * 0.20;
  colour = 1.0 - exp(-colour * 0.78);

  // The galaxy lights up from its core outward as the page opens.
  float unrolled = smoothstep(0.0, 0.5, uUnroll * 1.9 - max(t, 0.0));
  colour *= seen * shimmer * uLight * unrolled * lowSky;
  colour *= mix(vec3(1.0), vec3(1.0, 0.80, 0.68), clamp(dust * 0.9, 0.0, 1.0));
  colour *= mix(vec3(0.955, 0.985, 1.045), vec3(1.045, 1.0, 0.95), 0.5 + 0.5 * uMood);
  colour += (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
  colour = max(colour, 0.0);

  // Premultiplied output: light adds to the page behind, dust dims it.
  float shade = (1.0 - seen) * inBand * 0.26 * lowSky * min(uLight, 1.0) * unrolled;
  float alpha = clamp(max(colour.r, max(colour.g, colour.b)) + shade, 0.0, 1.0);
  gl_FragColor = vec4(colour, alpha);
}
`

export const FINISH_FRAGMENT = /* glsl */ `
${PRECISION}
uniform sampler2D uSky;     // the galaxy's soft light, drawn a little coarser than the screen
uniform sampler2D uGalaxy;  // the strip, for its grain
uniform vec2 uCanvas;       // canvas size, device pixels
uniform float uPx;          // device pixels per CSS pixel
uniform float uPeriod;
uniform vec4 uFlow;
uniform float uDeep;
${GALAXY_UNIFORMS}
${VIEW_UNIFORMS}
${NOISE}
${STRIP_LOOKUP}

void main() {
  vec4 sky = texture2D(uSky, gl_FragCoord.xy / uCanvas);
  // Most of the sky is outside the galaxy; stop early there.
  if (sky.a <= 0.0) {
    gl_FragColor = vec4(0.0);
    return;
  }

  // The grain of unresolved stars is the finest thing in the galaxy, so it is read here,
  // one screen pixel at a time: once from the far clouds and once from the nearer ones.
  vec2 screen = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y) / uPx;
  vec2 far = bandBehind(screen, LIGHT_DEPTH);
  vec2 near = bandBehind(screen, CLOUD_DEPTH);
  float grain = strip(far.x - uFlow.x, far.y).b * insideStrip(far.y);
  float nearGrain = strip(near.x * 0.83 - uFlow.z + uPeriod * 0.41, -near.y * 0.92).b * insideStrip(near.y * 0.92);
  grain = max(grain, 0.6 * nearGrain);

  // It shows where the galaxy is lit and sinks where dust covers it.
  float lit = max(sky.r, max(sky.g, sky.b));
  vec3 colour = sky.rgb + vec3(0.86, 0.90, 1.0) * grain * (0.56 + 0.20 * uDeep) * clamp(lit * 2.6, 0.0, 1.0);
  colour += (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
  colour = max(colour, 0.0);
  gl_FragColor = vec4(colour, clamp(max(sky.a, max(colour.r, max(colour.g, colour.b))), 0.0, 1.0));
}
`

/**
 * The star shader. With `readsGalaxy` the Milky Way's own stars look up the clouds and
 * dust where they sit, so they bunch where the clouds are and sink behind the dust lanes.
 * That needs texture reads in the vertex shader, which a few old phones cannot do.
 */
export const starVertex = (readsGalaxy: boolean) => /* glsl */ `
${readsGalaxy ? "#define READS_GALAXY" : ""}
// Ordinary stars: aPos = where they start, as a distance along the galaxy (CSS px, wraps
// at uTrack.x) and across it. Project stars and the far galaxy: aPos = where they are on
// screen right now.
attribute vec2 aPos;
attribute vec4 aLook;   // width of its core (CSS px), magnitude 0..1, twinkle phase, twinkle speed
attribute vec3 aColour;
// depth 0 far .. 1 near; kind (0 field star, -1 band star, -2 far galaxy, above 0 project
// star); when it emerges as the night deepens (0 = there from the start); where it is in
// its journey towards the viewer at the start (0..1)
attribute vec4 aDepth;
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
uniform vec3 uDrift;     // journeys made towards the viewer so far; 1 - 1/R and 1/(R - 1), where a star ends R times nearer than it began
uniform vec2 uVanish;    // the point deep in the galaxy that the stars come out of, CSS pixels
uniform float uDeep;     // 0..1 as the night deepens
uniform float uClarity;  // how clear the air is right now; faint stars come and go with it
uniform float uHush;     // the sky dims a little while a project star is hovered
uniform vec3 uGuides[4]; // the project stars: x, y on screen, strength
uniform float uPull;
uniform vec3 uMoon;      // the moon: x, y on screen and radius, CSS pixels. Stars pass behind it
#ifdef READS_GALAXY
uniform sampler2D uGalaxy;
uniform float uPeriod;
uniform vec4 uFlow;
#endif
${GALAXY_UNIFORMS}
${VIEW_UNIFORMS}
${NOISE}
${BAND}
varying vec3 vColour;
// An ordinary star's shape: its core's width as a share of the sprite, how strong its
// halo is, how strong its glint is, and how white-hot its core burns. The far galaxy
// keeps its tilt in the first of these.
varying vec4 vShape;
varying float vProject;  // 0 for ordinary stars; above 0 draws a project star; below 0 the far galaxy
varying float vHalf;     // half the sprite's width, CSS pixels

void main() {
  float shimmer = sin(uTime * aLook.w + aLook.z) * sin(uTime * aLook.w * 0.37 + aLook.z * 2.3);
  vec2 screen;
  float size;
  vShape = vec4(0.0);

  if (aDepth.y > 0.0) {
    // A project star: the same light as its neighbours, only brighter. It holds its
    // place while the sky streams past.
    screen = aPos;
    size = min(uMaxPoint, 128.0 * uPx);
    vProject = aDepth.y;
    vHalf = size / (2.0 * uPx);
    vColour = vec3(aLook.y * (1.0 + uTwinkle * (0.09 * shimmer + 0.07 * sin(uTime * 1.05 + aLook.z))));
  } else if (aDepth.y < -1.5) {
    // The far galaxy: one faint smudge, another island of stars a long way behind ours.
    screen = aPos;
    size = min(uMaxPoint, aLook.x * 2.0 * uPx);
    vProject = -1.0;
    vHalf = size / (2.0 * uPx);
    vShape.x = aLook.z; // its tilt
    vColour = aColour * aLook.y * uHush;
  } else {
    // Each star is on a journey towards the viewer: 0 as it appears far ahead, 1 as it
    // passes. Its distance shrinks steadily, so by perspective it spreads from the
    // vanishing point slowly at first and quickly at the end, as things do when you
    // move through them. Every star travels at the one speed, the viewer's, so nothing
    // wanders by itself: the whole field moves as one flight.
    float journey = fract(aDepth.w + uDrift.x);
    float travelling = step(0.0001, uDrift.y);
    float spread = 1.0 / (1.0 - uDrift.y * journey);
    float nearness = pow(clamp((spread - 1.0) * uDrift.z, 0.0, 1.0), 0.7); // 0 far ahead .. 1 passing
    float near = mix(aDepth.x, 0.12 + 0.88 * nearness, travelling);

    // An optional rise along the galaxy, the same for every star, wrapping round out of sight.
    float along = mod(aPos.x + uRise, uTrack.x);
    float across = aPos.y;
    float flow = 1.0;
    if (aDepth.y < 0.0) {
      // The Milky Way's own stars keep to the galaxy: they stream out of its core along
      // the band as one body (a gentler perspective than the stars around us), spread
      // through its bulge and follow its arch.
      along = uTrack.y + (along - uTrack.y) * sqrt(spread);
      float u = (along - uTrack.y) / uMin;
      float wide = across * bandSigma(u) / 0.082;
      across = wide + uBend * u * u / uLen * uMin;
      flow = mix(0.5, 1.0, bandAlongFade(u / uLen));
      // They sit at fixed depths through the galaxy, so the layers slide over one
      // another when the view shifts.
      near = mix(0.05, 0.66, aDepth.x);
#ifdef READS_GALAXY
      // They bunch where the star clouds are, and those lying behind the dust sink
      // into it as the dust drifts across them.
      float bandY = clamp(wide / (uMin * uWidth) / (2.0 * ${STRIP_HALF}) + 0.5, 0.0, 1.0);
      float cloudHere = texture2D(uGalaxy, vec2(fract((u - uFlow.x) / uPeriod), bandY)).r * 1.4;
      float dustHere = texture2D(uGalaxy, vec2(fract((u - uFlow.y) / uPeriod), bandY)).g * 2.5;
      float behind = 1.0 - smoothstep(0.40, 0.62, aDepth.x);
      flow *= mix(0.45, 1.3, smoothstep(0.35, 1.0, cloudHere)) * mix(1.0, exp(-2.4 * dustHere), behind);
#endif
      screen = uOrigin + uDir * along + vec2(uDir.y, -uDir.x) * across;
    } else {
      // Field stars ease outward from the vanishing point, as they would if we were
      // slowly moving into the sky.
      screen = uOrigin + uDir * along + vec2(uDir.y, -uDir.x) * across;
      screen = uVanish + (screen - uVanish) * spread;
    }
    screen += uShift * near;
    screen = uFocus + (screen - uFocus) * (1.0 + uZoom * near);

    // Passing a project star, a star swings a little wide of it and catches its light.
    float lit = 0.0;
    for (int index = 0; index < 4; index++) {
      vec2 away = screen - uGuides[index].xy;
      float closeness = uGuides[index].z * exp(-dot(away, away) / 4200.0);
      screen += away * 0.30 * uPull * closeness;
      lit += closeness;
    }
    // The moon is nearer than any star.
    float pastMoon = smoothstep(uMoon.z, uMoon.z + 2.0, distance(screen, uMoon.xy));

    // Stars low in the sky shimmer more and sink into the haze, as real ones do. Unsteady
    // air also drifts across in slow patches, so the twinkling comes and goes in waves.
    float height = screen.y / uFrame.y;
    float low = smoothstep(0.25, 0.80, height);
    float air = vnoise(screen / min(uFrame.x, uFrame.y) * 2.6 + vec2(uTime * 0.045, uTime * 0.018));
    float unsteady = mix(0.16, 0.58, low) * mix(0.55, 1.0, aLook.y) * (0.45 + 1.1 * air);
    float twinkle = 1.0 + uTwinkle * min(unsteady, 0.85) * shimmer;
    float haze = mix(1.0, 0.5, smoothstep(0.38, 0.80, height));
    float horizon = 1.0 - smoothstep(uHorizon.x, uHorizon.y, height);

    // Eyes adjusting to the dark: bright stars first, faint ones follow, and the
    // faintest of all only come out as the night deepens.
    float appear = clamp((uReveal * 1.7 - (1.0 - aLook.y)) / 0.7, 0.0, 1.0);
    appear *= aDepth.z > 0.0 ? smoothstep(aDepth.z - 0.14, aDepth.z, uDeep) : 1.0;
    // A star arrives out of the deep, small and faint, and brightens as it nears. Nearly
    // all of them leave past the edge of the view; the few still in sight at the end fade.
    float passage = mix(1.0, smoothstep(0.0, 0.12, journey) * (1.0 - smoothstep(0.93, 1.0, journey)) * (0.85 + 0.9 * nearness), travelling);
    float clarity = mix(uClarity, 1.0, aLook.y);

    // A star in a sharp photograph is a tight, hot core with a faint halo round it, and
    // the brighter the star the further the halo reaches. The core is drawn as fine as
    // the screen allows; when the screen cannot draw it that fine it dims instead of blurring.
    float grown = mix(1.0, 0.92 + 0.5 * nearness, travelling);
    float wanted = aLook.x * uStarSize * grown * uPx;
    float core = max(wanted, 0.55);
    float magnitude = aLook.y * mix(1.0, 0.86 + 0.6 * nearness, travelling);
    float wings = smoothstep(0.28, 0.95, magnitude);
    // The few brightest also get a fine glint, so the sky has stars between a dot and a project star.
    float standout = smoothstep(0.84, 1.0, magnitude);
    size = max(3.0, 2.0 * core * mix(3.2, 7.5, wings) * (1.0 + 1.0 * standout));
    vShape = vec4(2.0 * core / size, 0.30 * wings + 0.10 * standout, standout, 0.5 * smoothstep(0.70, 1.0, magnitude));
    vProject = 0.0;
    vHalf = 0.0;
    // Low, twinkling stars also flicker in colour, as starlight does through unsteady air.
    float hue = uTime * aLook.w * 1.7 + aLook.z * 3.0;
    vec3 flicker = 1.0 + uTwinkle * min(unsteady, 0.85) * 0.30 * vec3(sin(hue), sin(hue + 2.1), sin(hue + 4.2));
    float bright = uBrightness * twinkle * haze * horizon * appear * passage * clarity * uHush * flow * pastMoon * (1.0 + 0.9 * uPull * lit);
    // Brighter stars are pushed past white, so their cores hold a crisp disc and their colour shows round it.
    vColour = aColour * flicker * (bright * (wanted / core) * (1.0 + 2.2 * magnitude * sqrt(magnitude)));
  }

  gl_Position = vec4(screen.x / uFrame.x * 2.0 - 1.0, 1.0 - screen.y / uFrame.y * 2.0, 0.0, 1.0);
  gl_PointSize = size;
}
`

export const STAR_FRAGMENT = /* glsl */ `
${PRECISION}
varying vec3 vColour;
varying vec4 vShape;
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
  } else if (vProject < 0.0) {
    // The far galaxy: a tilted disc that falls off gently, with a slightly brighter heart.
    vec2 p = c * vHalf;
    float tilt = vShape.x;
    vec2 q = vec2(p.x * cos(tilt) + p.y * sin(tilt), (p.y * cos(tilt) - p.x * sin(tilt)) * 2.9);
    float disc = exp(-length(q) / (0.21 * vHalf));
    float heart = exp(-dot(q, q) / (0.012 * vHalf * vHalf));
    float edge = 1.0 - smoothstep(0.5, 1.0, r2);
    colour = vColour * (0.55 * disc + 0.45 * heart) * edge;
  } else {
    // Distances in core widths.
    float x2 = r2 / (vShape.x * vShape.x);
    float core = exp(-0.5 * x2);
    float fall = 1.0 + x2 / 3.0;
    float halo = vShape.y / (fall * sqrt(fall));
    vec2 a = abs(c) / vShape.x;
    float glint = exp(-a.y * a.y * 2.4) * exp(-a.x / 4.0) + exp(-a.x * a.x * 2.4) * exp(-a.y / 4.0);
    float edge = 1.0 - smoothstep(0.55, 1.0, r2);
    // The core of a bright star burns white; its colour lives in the halo round it.
    vec3 hot = vec3(max(vColour.r, max(vColour.g, vColour.b)));
    colour = (mix(vColour, hot, vShape.w) * core + vColour * (halo + 0.15 * vShape.z * glint)) * edge;
  }

  gl_FragColor = vec4(colour, max(colour.r, max(colour.g, colour.b)));
}
`
