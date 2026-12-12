import { mulberry32 } from "../canvas-utils"

export type GalaxyShape = {
  /** Brightest point of the band, CSS pixels. */
  core: { x: number; y: number }
  /** Unit vector along the band, pointing up the sky. */
  dir: { x: number; y: number }
  /** Shorter side of the frame, CSS pixels. */
  min: number
  /** Core-to-top distance in units of `min`. */
  len: number
  width: number
  bend: number
}

type CatalogueOptions = {
  /** How far a star rises along the galaxy before it wraps round, CSS pixels. */
  trackLength: number
  /** The sky's reach either side of the galaxy's centre line, CSS pixels. */
  acrossMin: number
  acrossMax: number
  seed: number
  density: number
  galaxy: GalaxyShape
  /**
   * How many times nearer a star is at the end of its journey towards the viewer than
   * at the start (1 = the stars do not travel). A deep field has most of its stars out
   * of view at any moment, so more are made to keep the sky as full as before.
   */
  spread: number
  /** Extra faint stars that only come out as the night deepens, as a share of the rest. */
  deepShare: number
  /** How many resolved faint stars the Milky Way itself is made of, as a multiple of its brighter band stars. */
  galaxyShare: number
}

/**
 * Floats per star: along, across, radius, magnitude, twinkle phase, twinkle speed, r, g, b,
 * depth, kind, when it emerges as the night deepens (0 = from the start), journey phase.
 */
export const STAR_STRIDE = 13

// Star colours by temperature, hottest first: blue giants, blue-white, white, sun-like
// yellow-white, orange, and the odd deep amber one. Colours fall anywhere along this run.
const TEMPERATURES: Array<[number, number, number]> = [
  [0.62, 0.73, 1],
  [0.78, 0.85, 1],
  [0.95, 0.96, 1],
  [1, 0.94, 0.85],
  [1, 0.82, 0.62],
  [1, 0.67, 0.44],
]

function gaussian(random: () => number) {
  const a = Math.max(random(), 1e-6)
  return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * random())
}

/**
 * Builds the star catalogue: a field spread over the whole sky plus a denser
 * stream along the Milky Way. Each star is placed by how far along the rise it
 * starts and how far across; the shader moves it from there. Brightness follows
 * the real sky's rule of thumb, where each step fainter has a few times more
 * stars, so most are barely there and only a handful stand out.
 */
export function buildStarCatalogue({
  trackLength,
  acrossMin,
  acrossMax,
  seed,
  density,
  galaxy,
  spread,
  deepShare,
  galaxyShare,
}: CatalogueOptions) {
  const random = mulberry32(seed)
  const megapixels = (trackLength * (acrossMax - acrossMin)) / 1_000_000
  // A travelling star spends a little of its journey fading in, and the field thins
  // as it spreads towards the viewer. These factors put back what that takes away.
  const q = 1 / Math.max(spread, 1)
  const fading = 0.9
  const fieldFill = spread > 1.001 ? Math.min(3.2, 3 / (1 + q + q * q) / fading) : 1
  const bandFill = spread > 1.001 ? Math.min(2.2, 2 / (1 + q) / fading) : 1
  const fieldCount = Math.round(megapixels * 1500 * density * fieldFill)
  const bandCount = Math.round(((trackLength * galaxy.min) / 1_000_000) * 3000 * density * bandFill)
  const deepFieldCount = Math.round(fieldCount * deepShare)
  const deepBandCount = Math.round(bandCount * deepShare * 0.6)
  const galaxyCount = Math.round(bandCount * galaxyShare)
  const data = new Float32Array((fieldCount + bandCount + deepFieldCount + deepBandCount + galaxyCount) * STAR_STRIDE)
  let cursor = 0

  const push = (x: number, y: number, floor: number, dim: number, kind: number, emerges: boolean) => {
    // Flux falls off as 1/rank: few bright stars, many faint ones.
    const flux = 1 / (random() + floor)
    const magnitude = Math.min(1, Math.log10(flux) / 2.45) * dim
    // The width of the star's core: fine for all of them, a touch wider for the bright
    // ones, with a little variety. Brightness shows in the halo, not in a bigger blob.
    const radius = (0.38 + 0.55 * magnitude ** 1.5) * (0.92 + 0.16 * random())
    const alpha = 0.2 + 0.8 * magnitude ** 0.72

    // Most stars are on the hot, blue-white side; about one in ten is orange or amber.
    const heat = random() ** 1.5 * (TEMPERATURES.length - 1)
    const cooler = Math.min(TEMPERATURES.length - 1, Math.floor(heat) + 1)
    const blend = heat - Math.floor(heat)
    const tint = TEMPERATURES[Math.floor(heat)].map(
      (channel, index) => channel + (TEMPERATURES[cooler][index] - channel) * blend,
    )
    // Colour is strongest in the brighter stars, but even faint ones keep some.
    const saturation = 0.5 + 0.5 * magnitude

    data[cursor++] = x
    data[cursor++] = y
    data[cursor++] = radius
    data[cursor++] = magnitude
    data[cursor++] = random() * Math.PI * 2
    data[cursor++] = 0.5 + random() * 1.9
    data[cursor++] = (1 + (tint[0] - 1) * saturation) * alpha
    data[cursor++] = (1 + (tint[1] - 1) * saturation) * alpha
    data[cursor++] = (1 + (tint[2] - 1) * saturation) * alpha
    // Depth, 0 far to 1 near. Brighter stars tend to be nearer, with plenty of exceptions,
    // so the field separates into layers when the view shifts.
    data[cursor++] = Math.min(1, 0.1 + 0.5 * magnitude + 0.45 * random() ** 2)
    data[cursor++] = kind
    data[cursor++] = emerges ? 0.2 + 0.72 * random() : 0
    data[cursor++] = random()
  }

  for (let index = 0; index < fieldCount; index += 1) {
    push(random() * trackLength, acrossMin + random() * (acrossMax - acrossMin), 0.0035, 1, 0, false)
  }

  // Band stars hug the galaxy's centre line. The shader widens them through the bulge.
  const bandSpread = 0.082 * 1.25 * galaxy.width * galaxy.min
  for (let index = 0; index < bandCount; index += 1) {
    push(random() * trackLength, gaussian(random) * bandSpread, 0.03, 0.9, -1, false)
  }

  // What the Milky Way is made of: a great many faint, distant stars through its depth.
  for (let index = 0; index < galaxyCount; index += 1) {
    push(random() * trackLength, gaussian(random) * bandSpread * 1.12, 0.075, 0.78, -1, false)
  }

  // The faintest tier: only seen once eyes have had minutes to adjust.
  for (let index = 0; index < deepFieldCount; index += 1) {
    push(random() * trackLength, acrossMin + random() * (acrossMax - acrossMin), 0.07, 0.8, 0, true)
  }
  for (let index = 0; index < deepBandCount; index += 1) {
    push(random() * trackLength, gaussian(random) * bandSpread * 1.25, 0.07, 0.8, -1, true)
  }

  return { data, count: cursor / STAR_STRIDE }
}
