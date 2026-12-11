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
  width: number
  height: number
  /** Extra sky generated beyond each edge so the slow turn never runs out of stars. */
  margin: number
  seed: number
  density: number
  galaxy: GalaxyShape
}

/** Floats per star: x, y, radius, magnitude, twinkle phase, twinkle speed, r, g, b, depth, project strength. */
export const STAR_STRIDE = 11

// Star colours by temperature, from blue-white giants to the odd amber one.
const TEMPERATURES: Array<{ share: number; rgb: [number, number, number] }> = [
  { share: 0.56, rgb: [0.8, 0.87, 1] },
  { share: 0.25, rgb: [1, 0.97, 0.94] },
  { share: 0.14, rgb: [1, 0.9, 0.74] },
  { share: 0.05, rgb: [1, 0.78, 0.6] },
]

function gaussian(random: () => number) {
  const a = Math.max(random(), 1e-6)
  return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * random())
}

/**
 * Builds the star catalogue: a field spread over the whole sky plus a denser
 * stream along the Milky Way. Brightness follows the real sky's rule of thumb,
 * where each step fainter has a few times more stars, so most are barely there
 * and only a handful stand out.
 */
export function buildStarCatalogue({ width, height, margin, seed, density, galaxy }: CatalogueOptions) {
  const random = mulberry32(seed)
  const skyWidth = width + margin * 2
  const skyHeight = height + margin * 2
  const megapixels = (skyWidth * skyHeight) / 1_000_000
  const fieldCount = Math.round(megapixels * 1500 * density)
  const bandCount = Math.round(((galaxy.min * galaxy.min) / 1_000_000) * 5200 * density * (0.6 + 0.4 * galaxy.len))
  const data = new Float32Array((fieldCount + bandCount) * STAR_STRIDE)
  let cursor = 0

  const push = (x: number, y: number, floor: number, dim: number) => {
    // Flux falls off as 1/rank: few bright stars, many faint ones.
    const flux = 1 / (random() + floor)
    const magnitude = Math.min(1, Math.log10(flux) / 2.45) * dim
    const radius = 0.46 + 1.22 * magnitude ** 1.5
    const alpha = 0.2 + 0.8 * magnitude ** 0.72

    let pick = random()
    let tint = TEMPERATURES[0].rgb
    for (const temperature of TEMPERATURES) {
      if (pick < temperature.share) {
        tint = temperature.rgb
        break
      }
      pick -= temperature.share
    }
    // Faint stars read as near-white; colour only shows in the brighter ones.
    const saturation = 0.35 + 0.65 * magnitude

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
    data[cursor++] = 0
  }

  for (let index = 0; index < fieldCount; index += 1) {
    push(random() * skyWidth - margin, random() * skyHeight - margin, 0.0035, 1)
  }

  // Band stars follow the same centre line and width as the baked galaxy.
  const across = { x: galaxy.dir.y, y: -galaxy.dir.x }
  let placed = 0
  let attempts = 0
  while (placed < bandCount && attempts < bandCount * 12) {
    attempts += 1
    const t = -0.5 + random() * 2.1
    if (random() > 0.4 + 0.6 * Math.exp(-((t / 0.65) ** 2))) continue
    const u = t * galaxy.len
    const bulge = Math.exp(-((u / 0.46) ** 2))
    const sigma = (0.082 + (0.15 - 0.082) * bulge) * 1.25
    const v = (gaussian(random) * sigma * galaxy.width) + (galaxy.bend * u * u) / galaxy.len
    const x = galaxy.core.x + (galaxy.dir.x * u + across.x * v) * galaxy.min
    const y = galaxy.core.y + (galaxy.dir.y * u + across.y * v) * galaxy.min
    if (x < -margin || x > width + margin || y < -margin || y > height + margin) continue
    push(x, y, 0.03, 0.9)
    placed += 1
  }

  return { data: data.subarray(0, cursor), count: cursor / STAR_STRIDE }
}
