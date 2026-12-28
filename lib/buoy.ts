// Reads the figures off the Department of Transport's picture for its Cape Naturaliste wave buoy. They are published in no other
// current form. The picture is drawn by a program: the same typeface in the same places every time, so each figure is compared with
// the known shapes of the ten digits. Whatever is not clearly one digit, or does not fit the time the picture was put up, makes the
// whole answer null: a wrong measurement is worse than none.

export type Reading = { swell: number; sea: number; at: string }

type Picture = { width: number; height: number; at: (x: number, y: number) => readonly [number, number, number] }

// ---------- the picture ----------
/** One plain GIF frame, or null when the file is anything else or is damaged. */
export function decode(file: Uint8Array): Picture | null {
  let p = 0
  const byte = () => {
    if (p >= file.length) throw new RangeError("the file ends early")
    return file[p++]
  }
  const word = () => byte() | (byte() << 8)
  const palette = (flags: number) => {
    const from = p
    p += 3 * (2 << (flags & 7))
    return file.subarray(from, p)
  }
  const blocks = () => {
    const out: number[] = []
    for (let n = byte(); n; n = byte()) for (let i = 0; i < n; i++) out.push(byte())
    return out
  }
  try {
    if (!/^GIF8[79]a$/.test(String.fromCharCode(...file.subarray(0, 6)))) return null
    p = 6
    const width = word(), height = word(), flags = byte()
    p += 2
    if (!width || !height || width * height > 1e6) return null
    let colours = flags & 128 ? palette(flags) : null
    for (;;) {
      const kind = byte()
      if (kind === 0x21) {
        byte()
        blocks()
        continue
      }
      if (kind !== 0x2c) return null
      const left = word(), top = word(), w = word(), h = word(), own = byte()
      if (left || top || w !== width || h !== height) return null
      if (own & 128) colours = palette(own)
      const least = byte(), dots = unpack(blocks(), least, width * height)
      if (!colours || !dots || byte() !== 0x3b) return null
      const table = colours
      // an interlaced frame has every 8th row first, then those halfway between, and so on
      const line = new Uint32Array(height)
      let row = 0
      for (const [first, step] of own & 64 ? [[0, 8], [4, 8], [2, 4], [1, 2]] : [[0, 1]]) for (let y = first; y < height; y += step) line[y] = row++
      if (dots.some((c) => c * 3 + 2 >= table.length)) return null
      return {
        width,
        height,
        at: (x, y) => {
          const c = dots[line[y] * width + x] * 3
          return [table[c], table[c + 1], table[c + 2]]
        },
      }
    }
  } catch (error) {
    if (error instanceof RangeError) return null
    throw error
  }
}

/** GIF's own packing (LZW). Null unless it gives exactly the dots that were promised. */
function unpack(data: number[], least: number, size: number) {
  if (least < 2 || least > 8) return null
  const clear = 1 << least, end = clear + 1, out = new Uint8Array(size)
  const before = new Uint16Array(4096), last = new Uint8Array(4096), length = new Uint16Array(4096)
  for (let i = 0; i < clear; i++) {
    last[i] = i
    length[i] = 1
  }
  let bits = 0, held = 0, wide = least + 1, next = end + 1, old = -1, at = 0
  for (const b of data) {
    held |= b << bits
    bits += 8
    while (bits >= wide) {
      const code = held & ((1 << wide) - 1)
      held >>>= wide
      bits -= wide
      if (code === clear) {
        wide = least + 1
        next = end + 1
        old = -1
        continue
      }
      if (code === end) return at === size ? out : null
      if (old < 0 ? code >= clear : code > next || (code === next && next > 4095)) return null
      const known = code < next ? code : old, n = length[known] + (code < next ? 0 : 1)
      if (at + n > size) return null
      let c = known
      for (let i = at + length[known] - 1; i >= at; i--) {
        out[i] = last[c]
        c = before[c]
      }
      if (code === next) out[at + n - 1] = out[at]
      if (old >= 0 && next < 4096) {
        before[next] = old
        last[next] = out[at]
        length[next] = length[old] + 1
        next++
        if (next === 1 << wide && wide < 12) wide++
      }
      at += n
      old = code
    }
  }
  return null
}

// ---------- the typeface ----------
// How much ink each dot holds, 0 to f, row by row. Taken from the Department's own pictures of 28 and 29 December 2026.
type Shape = { w: number; h: number; ink: number[] }
type Shapes = Record<string, Shape>
const shapes = (drawn: Record<string, string>): Shapes =>
  Object.fromEntries(
    Object.entries(drawn).map(([name, rows]) => {
      const lines = rows.split("/")
      return [name, { w: lines[0].length, h: lines.length, ink: [...lines.join("")].map((c) => parseInt(c, 16) * 17) }]
    }),
  )

// The bold figures of the two heights. Most come in a few slightly different shapes, by where they fall between the dots.
const BOLD = shapes({
  "0a": "4ffffc002/ff009f701/fc004fc03/f9004ff04/f9004ff04/f9004ff04/fc004fc03/ff009f704/4ffffc004",
  "0b": "3fffff100/ff106f500/ff103ff15/ff003ff15/ff003ff15/ff003ff15/ff103ff15/ff106f505/3fffff105",
  "0c": "04ffffc00/0ff009f70/4fc004fc0/7f9004ff0/7f9004ff0/7f9004ff0/4fc004fc0/0ff009f70/04ffffc00",
  "1a": "0005f7000/05fff7000/0005f7000/0005f7000/0005f7000/0005f7000/0005f7000/0005f7000/05fffff50",
  "1b": "009f90000/7fff90000/009f90000/009f90000/009f90000/009f90000/009f90000/009f90004/7fffff704",
  "1c": "0009f9000/07fff9000/0009f9000/0009f9000/0009f9000/0009f9000/0009f9000/0009f9000/07fffff70",
  "2a": "0fffff500/0f100ff50/000007f60/000009f60/00006ff30/0004ffc00/004ffc000/04ff60000/4fffffff1",
  "2b": "fffff5000/f000ff501/00008f604/0000af605/0006ff303/004ffb000/04ffb0000/4ff600001/fffffff01",
  "2c": "8ffff5000/80008f500/00005f500/00007f503/0005ff103/003bf7003/03bf70002/3bf500000/bffffff00",
  "3a": "bffff5003/a0008f500/00005f500/00008f100/03bff0000/00005f700/00005ff00/50007f500/fffff5000",
  "3b": "fffff7000/c000ff401/00009f704/0000ff203/04fff0003/00009f904/00007fc05/7000cf704/fffff4003",
  "4a": "0007ff200/005fff200/03f7ff205/0ff3ff205/7f23ff205/f303ff205/fffffff35/0003ff205/0003ff205",
  "5a": "fffffff00/ff4000001/ff4000004/ffffff005/0000fff04/00005ff13/00005ff13/f100ff602/fffff4002",
  "5b": "ffffff900/ff2000000/ff2000007/fffff9007/0000ff907/00007fc07/00007fc07/c000ff407/fffff2007",
  "5c": "9fffff702/9f1000001/9f1000002/9ffff7002/00009f702/00005ff00/00005ff00/a0009f500/bffff1000",
  "6a": "008fff100/3bf000001/8f1000004/bfffff002/bf005f702/bf003bf04/bf003bf05/7f505f505/07fff5002",
  "6b": "00ffff200/4fc000002/ff2000007/fcfffc009/ff009f904/fc004ff00/ff004fc00/cf409f700/0cfff7000",
  "7a": "bffffff00/00007f700/0003bf105/0007f7005/005ff0005/009f50005/05ff00005/2bf500005/7ff000005",
  "7b": "fffffff00/0000cf901/0004ff205/000cf9003/007ff0003/00ff70005/09ff00008/2ff400007/cfc000003",
  "8a": "2bfff7000/bf105f700/bf003bf05/8f105f105/08ffff005/bf005ff05/f5002bf05/ff005f705/3bfff7005",
  "8b": "2fffff000/ff306ff00/ff203ff20/ff306f300/0fffff200/ff205ff20/f5002ff20/ff205ff03/3fffff003",
  "8c": "2ffff9000/ff209f900/fc004fc07/ff209f207/0fffff007/fc007fc07/f7002ff07/ff007f907/4ffff9007",
  "9a": "0ffff6000/ff20ff600/ff005ff03/ff003ff13/ff203ff13/5ffffff05/00006f606/0005ff103/7fff50003",
  "9b": "09fff5000/bf009f500/f7005f705/f7003bf05/bf003bf05/5fffff705/00005f505/0005ff005/7fff50005",
  "9c": "0ffff4000/ff00ff401/f9007f907/f9004fc07/ff004fc06/7fffff905/00009f405/0007fc005/cfff70005",
})

// the figures of the time and the date
const PLAIN = shapes({
  0: "00cff70/07900f2/0c20077/0c20077/0c20077/0c20077/07900f2/00cff70",
  1: "0007700/02ff700/0007700/0007700/0007700/0007700/0007700/02ffff2",
  2: "05fff70/09200f2/0000092/00002f0/0000f20/002f200/05f0000/0cffff9",
  3: "05fffa0/08200c5/00000f2/000ff20/00000c5/0000077/0c000c5/07fff70",
  4: "0000aa0/0007ca0/005a5a0/02c05a0/0f005a0/2fffffc/00005a0/00005a0",
  5: "05ffff7/0590000/0590000/05fff90/00000c5/0000077/09000c5/07fff70",
  6: "002fff0/02f2000/0940000/0cfffc0/0c20097/0c20049/0790097/009ff90",
  7: "0cffff9/0000095/00002c0/0000950/0005c00/000c500/005c000/00f5000",
  8: "00cff90/09700c4/0940094/00cff70/07400c2/0f00049/0c70097/00fff90",
  9: "00fff40/0c400f2/0f00077/0c40077/02ffff7/0000094/00007c0/02ffc00",
})

// The first letters of the weekday. The other two have not been seen yet: those days only must not be one of these.
const DAYS = shapes({
  Mo: "000000000000000/09f0004f4000000/09c700cc4000000/094f0299400fff9/0949492940c7009/0942cc0940f0004/0940940940f0004/0940000940c700c/09400009400cff9",
  Tu: "00000000000000/09ffffff200000/00009400000000/00009400940094/00009400940094/00009400940094/00009400940094/000094009700f4/000094002fff94",
  We: "00000000000/0f000c70049/0c400fc0077/077047c00c2/02c074942c0/00f0c047490/0094c02c940/007f700cc20/002f4009c00",
  Th: "00000000940000/09fffff0940000/00009400940000/0000940099ffc0/000094009900c4/00009400940077/00009400940077/00009400940077/00009400940077",
  Su: "00000000000000/00cfffff200000/09700090000000/0c200000940094/04ffc000940094/00004ff0940094/00000040940094/0f0000909700f4/07ffff702fff94",
})

const CLOSE = 24 // out of 255 a dot, on average: a digit has been up to 20 from its shape in a picture it was not taken from, another one never under 28
const CLEAR = 12 // and the next best shape has to be this much further off

type Ink = (x: number, y: number) => number

/** How far the picture at x, y is from a shape. Letters sit up to a dot off their place, so the nearest third of a dot counts. */
function distance(ink: Ink, x: number, y: number, shape: Shape) {
  const { w, h } = shape
  const soft = (f: (i: number) => number, i: number) => (f(i - 1) + 2 * f(i) + f(i + 1)) / 4
  let best = Infinity
  for (let third = -3; third <= 3; third++) {
    const whole = Math.floor(third / 3), part = third / 3 - whole
    let sum = 0
    for (let r = 0; r < h; r++) {
      const here = (i: number) => ink(x + i, y + r)
      const drawn = (i: number) => (i < 0 || i >= w ? 0 : shape.ink[r * w + i])
      for (let i = 1; i < w - 1; i++) {
        const seen = soft(here, i + whole) * (1 - part) + soft(here, i + whole + 1) * part
        sum += Math.abs(seen - soft(drawn, i))
      }
    }
    best = Math.min(best, sum / (h * (w - 2)))
  }
  return best
}

function digit(ink: Ink, x: number, y: number, set: Shapes) {
  const found = Object.entries(set)
    .map(([name, shape]) => ({ name: name[0], off: distance(ink, x, y, shape) }))
    .sort((a, b) => a.off - b.off)
  const other = found.find((f) => f.name !== found[0].name)
  return found[0].off <= CLOSE && other && other.off - found[0].off >= CLEAR ? found[0].name : null
}

const digits = (ink: Ink, places: number[], y: number, set: Shapes) => {
  const read = places.map((x) => digit(ink, x, y, set))
  return read.includes(null) ? null : read.join("")
}

// ---------- the figures ----------
const HOUR = 3600000, PERTH = 8 * HOUR
/** How old a reading may be and still be called live. */
export const FRESH = 3 * HOUR

/** The heights and their time, or null. `posted`: when the Department put the picture up. */
export function read(file: Uint8Array, posted: number): Reading | null {
  const picture = decode(file)
  if (!picture || picture.width !== 521 || picture.height !== 435 || !Number.isFinite(posted)) return null
  const channel = (c: 0 | 2, most: number): Ink => (x, y) =>
    x < 0 || y < 0 || x >= 521 || y >= 435 ? 0 : Math.min(255, ((255 - picture.at(x, y)[c]) * 255) / most)
  const heights = channel(2, 255), small = channel(0, 210) // the heights are green and red, both without blue; the date is a dark blue

  // "SEA 1.37m" in green over "SWELL 2.94m" in red
  const height = (y: number, first: 0 | 1) => {
    const read = digits(heights, [73, 87, 96], y, BOLD)
    const point = [83, 84, 85].some((x) => heights(x, y + 7) > 200 && heights(x, y + 8) > 200) && [83, 84].every((x) => heights(x, y + 4) < 60)
    let own = 0, other = 0
    for (let r = 0; r < 9; r++)
      for (let x = 74; x < 105; x++) {
        const dot = picture.at(x, y + r)
        if (dot[2] < 80) if (dot[first] > dot[1 - first] + 60) own++; else other++
      }
    return read && point && own > 2 * other ? Number(`${read[0]}.${read.slice(1)}`) : null
  }
  const sea = height(27, 1), swell = height(45, 0)
  if (sea == null || !swell) return null

  // "07:25hrs WST  Tue 29 Dec 2026"
  const clock = digits(small, [17, 24, 36, 43], 406, PLAIN)
  if (!clock || +clock.slice(0, 2) > 23 || +clock.slice(2) > 59) return null
  // the one moment with that time that a picture put up then can show, and whether the date on it says the same
  const sinceMidnight = (+clock.slice(0, 2) * 60 + +clock.slice(2)) * 60000, midnight = Math.floor((posted + PERTH) / (24 * HOUR)) * 24 * HOUR
  const local = [midnight, midnight - 24 * HOUR].map((d) => d + sinceMidnight).find((t) => t <= posted + PERTH + 60000)
  if (local == null || posted + PERTH - local > FRESH) return null
  const words: number[][] = []
  for (let x = 100; x < 210; x++) {
    let any = false
    for (let y = 405; y < 414; y++) any ||= small(x, y) > 130
    const word = words[words.length - 1]
    if (any && word && x - word[1] < 5) word[1] = x
    else if (any) words.push([x, x])
  }
  if (words.length !== 4) return null
  const day = new Date(local), name = ["Su", "Mo", "Tu", "We", "Th", "", ""][day.getUTCDay()]
  const looks = Object.entries(DAYS).map(([k, shape]) => ({ k, off: distance(small, words[0][0] - 1, 405, shape) })).sort((a, b) => a.off - b.off)
  if (name ? looks[0].k !== name || looks[0].off > CLOSE : looks[0].off < 8) return null
  const start = words[1][0] - 1, two = words[1][1] - start > 8
  const date = digits(small, two ? [start, start + 7] : [start], 406, PLAIN), year = digits(small, [0, 7, 14, 21].map((x) => words[3][0] - 1 + x), 406, PLAIN)
  if (date == null || +date !== day.getUTCDate() || year == null || +year !== day.getUTCFullYear()) return null
  return { swell, sea, at: new Date(local - PERTH).toISOString() }
}
