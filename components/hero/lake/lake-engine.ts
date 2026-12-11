// The living lake: time of day, the sun, and the live water.
//
// One clock drives everything. The visitor's local time maps onto a wheel of four
// paintings (night, dawn, day, dusk). The page opens on the scene it showed last
// time and lets time pass until it reaches now. The sun follows one straight path
// down the sky and sets into the gap between the mountains. The water is drawn by
// WebGL and falls back to the still paintings when WebGL is missing.
//
// This file owns no markup. lake-scene.tsx renders the elements and hands over the root.

import { LAKE_FOV, LAKE_FRAGMENT_SHADER, LAKE_HORIZON, LAKE_MAX_DROPS, LAKE_VERTEX_SHADER } from "./lake-shaders"

export const LAKE_TIMES = ["night", "dawn", "day", "dusk"] as const
export type LakeTime = (typeof LAKE_TIMES)[number]

/** The paintings' shared size. Every layer is laid out in this box, scaled to cover the frame. */
const STAGE_WIDTH = 1928
const STAGE_HEIGHT = 1072
const ASPECT = STAGE_WIDTH / STAGE_HEIGHT

/** Local hour to place on the wheel: 0 night, 1 dawn, 2 day, 3 dusk, 4 night again. */
const HOURS: Array<[number, number]> = [
  [0, 0], [4.5, 0], [5.5, 1], [6.5, 1], [8.5, 2], [16.5, 2], [17.75, 3], [18.75, 3], [20, 4], [24, 4],
]

/** The sun's path, one straight line, as fractions of the stage. The view faces the sunset. */
const SUN_TOP = { x: 0.719, y: -0.16 } // out of sight above the frame
const SUN_DAY = { x: 0.64, y: 0.13 } // late afternoon
const SUN_SET = { x: 0.516, y: 0.586 } // resting in the gap at dusk
const SUN_GONE = { x: 0.476, y: 0.735 } // behind the ridge

const STORAGE_KEY = "lake:last-phase"

const smooth = (x: number) => x * x * (3 - 2 * x)
const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

function phaseAt(date: Date) {
  const hour = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600
  for (let i = 1; i < HOURS.length; i++) {
    if (hour <= HOURS[i][0]) {
      const [h0, p0] = HOURS[i - 1]
      const [h1, p1] = HOURS[i]
      return (p0 + (p1 - p0) * (h1 === h0 ? 0 : (hour - h0) / (h1 - h0))) % 4
    }
  }
  return 0
}

/** `?time=dawn|day|dusk|night` holds the scene at one time of day, for reviewing it. */
function pinnedPhase(): number | null {
  const wanted = new URLSearchParams(window.location.search).get("time")
  const index = LAKE_TIMES.indexOf(wanted as LakeTime)
  return index === -1 ? null : index
}

export function startLake(root: HTMLElement, isPaused: () => boolean): () => void {
  const host = document.documentElement
  const stages = Array.from(root.querySelectorAll<HTMLElement>("[data-lake-stage]"))
  const plates = LAKE_TIMES.map((time) => root.querySelector<HTMLElement>(`[data-lake-plate="${time}"]`))
  const canvas = root.querySelector<HTMLCanvasElement>("canvas[data-lake-water]")
  const sunEl = root.querySelector<HTMLElement>("[data-lake-sun]")
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)")
  const pinned = pinnedPhase()
  const cleanups: Array<() => void> = []
  let stopped = false

  // ---- Layout: one stage box, scaled to cover the frame, so every layer lines up. ----
  let stageWidth = STAGE_WIDTH
  let stageHeight = STAGE_HEIGHT
  let stageLeft = 0
  let stageTop = 0
  const fit = () => {
    const box = root.getBoundingClientRect()
    const scale = Math.max(box.width / STAGE_WIDTH, box.height / STAGE_HEIGHT)
    stageWidth = Math.ceil(STAGE_WIDTH * scale)
    stageHeight = Math.ceil(STAGE_HEIGHT * scale)
    stageLeft = box.left + (box.width - stageWidth) / 2
    stageTop = box.top + (box.height - stageHeight) / 2
    stages.forEach((stage) => {
      stage.style.width = `${stageWidth}px`
      stage.style.height = `${stageHeight}px`
    })
  }
  fit()
  const resizeObserver = new ResizeObserver(fit)
  resizeObserver.observe(root)
  cleanups.push(() => resizeObserver.disconnect())

  // ---- Controls, read from CSS so they can be tuned live (app/styles/hero-lake.css). ----
  const controls = { waves: 1, ripples: 1, glitter: 1, speed: 1, sunSize: 1 }
  const readControls = () => {
    const styles = getComputedStyle(root)
    const number = (name: string, fallback: number) => {
      const value = parseFloat(styles.getPropertyValue(name))
      return Number.isFinite(value) ? value : fallback
    }
    controls.waves = number("--lake-waves", 1)
    controls.ripples = number("--lake-ripples", 1)
    controls.glitter = number("--lake-glitter", 1)
    controls.speed = number("--lake-speed", 1)
    controls.sunSize = number("--lake-sun-size", 1)
  }
  readControls()

  // ---- Time of day ----
  let phase = 0
  let weights = [1, 0, 0, 0]
  let hold = 1
  const sun = { x: 0.5, y: 0.9, shows: 0, warm: 0 }

  /** While the day painting holds (morning to late afternoon), the sun creeps down its path. */
  const holdTarget = () => {
    if (pinned !== null) return 1
    const now = new Date()
    const hour = now.getHours() + now.getMinutes() / 60
    return hour >= 16.5 || hour < 8.5 ? 1 : clamp01((hour - 12.5) / 4)
  }

  const placeSun = () => {
    const held = { x: lerp(SUN_TOP.x, SUN_DAY.x, hold), y: lerp(SUN_TOP.y, SUN_DAY.y, hold) }
    let x = 0.5
    let y = 0.9
    let warm = 0
    let up = false
    if (phase >= 1.5 && phase < 2) {
      const t = smooth((phase - 1.5) / 0.5)
      x = lerp(SUN_TOP.x, held.x, t)
      y = lerp(SUN_TOP.y, held.y, t)
      up = true
    } else if (phase >= 2 && phase <= 3) {
      const t = phase - 2
      x = lerp(held.x, SUN_SET.x, t)
      y = lerp(held.y, SUN_SET.y, t)
      warm = smooth(clamp01((t - 0.3) / 0.7))
      up = true
    } else if (phase > 3 && phase < 3.75) {
      const t = (phase - 3) / 0.75
      x = lerp(SUN_SET.x, SUN_GONE.x, t)
      y = lerp(SUN_SET.y, SUN_GONE.y, t)
      warm = 1
      up = true
    }
    sun.x = x
    sun.y = y
    sun.warm = warm
    // How much of it still stands above the ridge, for the sparkle on the water.
    sun.shows = up ? 1 - smooth(clamp01((y - 0.585) / 0.09)) : 0
    if (!sunEl) return
    sunEl.style.display = up ? "" : "none"
    sunEl.style.transform = `translate3d(${(x * stageWidth).toFixed(1)}px, ${(y * stageHeight).toFixed(1)}px, 0)`
    // One size all the way down. Only its colour warms as it nears the ridge.
    sunEl.style.setProperty("--lake-sun-radius", `${(stageWidth * 0.03 * controls.sunSize).toFixed(1)}px`)
    const mix = (a: number, b: number) => Math.round(lerp(a, b, warm))
    sunEl.style.setProperty("--lake-sun-core", `255, ${mix(253, 246)}, ${mix(240, 196)}`)
    sunEl.style.setProperty("--lake-sun-glow", `255, ${mix(250, 208)}, ${mix(225, 120)}`)
  }

  const render = (next: number) => {
    phase = ((next % 4) + 4) % 4
    const from = Math.floor(phase) % 4
    const to = (from + 1) % 4
    const blend = smooth(phase - Math.floor(phase))
    const w = [0, 0, 0, 0]
    w[from] = 1 - blend
    w[to] += blend
    weights = w

    // The still paintings, stacked night, dawn, day, dusk. Of the two blending, the lower stays solid.
    const lower = Math.min(from, to)
    const upper = Math.max(from, to)
    plates.forEach((plate, index) => {
      if (!plate) return
      const solid = (index === lower && w[upper] > 0.0005) || w[index] >= 0.9995
      plate.style.opacity = String(w[index] <= 0.0005 ? 0 : solid ? 1 : w[index])
    })
    LAKE_TIMES.forEach((time, index) => root.style.setProperty(`--lake-${time}`, w[index].toFixed(4)))

    // How strongly the night sky shows, and how bright the sky behind the lettering is.
    const night = Math.min(1, w[0] + 0.14 * w[3] + 0.06 * w[1])
    const light = w[2] + 0.82 * w[1] + 0.3 * w[3]
    // A steep switch, so lettering never sits at a muddy mid grey.
    const ink = smooth(clamp01((light - 0.42) / 0.22))
    const mix = (a: number, b: number) => Math.round(lerp(a, b, ink))
    host.style.setProperty("--lake-sky-night", night.toFixed(4))
    host.style.setProperty("--lake-sky-day", (1 - night).toFixed(4))
    host.style.setProperty("--lake-ink", `${mix(255, 22)}, ${mix(255, 30)}, ${mix(255, 66)}`)
    host.style.setProperty("--lake-halo", `${mix(10, 255)}, ${mix(14, 255)}, ${mix(40, 255)}`)
    host.style.setProperty("--lake-halo-strength", (0.5 + 0.35 * ink).toFixed(3))
    host.style.setProperty("--lake-star-shade", (0.2 * ink).toFixed(3))
    placeSun()
  }

  let animation = 0
  let travelling = false
  let arriving = 0
  const remember = () => {
    if (pinned !== null) return
    try {
      window.localStorage.setItem(STORAGE_KEY, String(Math.round(phase) % 4))
    } catch {
      // Private browsing: the scene simply opens from the opposite time of day next visit.
    }
  }
  const travel = (to: number, done?: () => void) => {
    cancelAnimationFrame(animation)
    const distance = (((to - phase) % 4) + 4) % 4 // always forwards, the way time runs
    const finish = () => {
      travelling = false
      done?.()
    }
    if (distance < 0.002 || reducedMotion.matches) {
      render(to)
      finish()
      return
    }
    travelling = true
    const from = phase
    const duration = Math.min(13000, Math.max(2600, distance * 5200))
    const start = performance.now()
    const step = (now: number) => {
      if (stopped) return
      const x = Math.min(1, (now - start) / duration)
      const eased = x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2
      render(from + distance * eased)
      if (x < 1) animation = requestAnimationFrame(step)
      else finish()
    }
    animation = requestAnimationFrame(step)
  }

  // Arrival: open on the scene last seen, then let time pass until it reaches now.
  const target = () => (pinned !== null ? pinned : phaseAt(new Date()))
  {
    const now = target()
    let last: number | null = null
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY)
      if (saved !== null && pinned === null) last = Number(saved)
    } catch {
      last = null
    }
    if (pinned !== null) last = (pinned + 3) % 4 // reviewing: watch the time before turn into this one
    else if (last === null || !Number.isFinite(last) || Math.abs(last - now) < 0.5 || Math.abs(last - now) > 3.5) {
      last = (Math.round(now) + 2) % 4 // first visit, or the same scene: come from the opposite time of day
    }
    hold = holdTarget()
    travelling = true
    render(last)
    arriving = window.setTimeout(() => travel(now, remember), reducedMotion.matches ? 0 : 1400)
  }
  const keepTime = window.setInterval(() => {
    if (!travelling) render(target())
  }, 30000)
  window.addEventListener("pagehide", remember)
  cleanups.push(() => {
    cancelAnimationFrame(animation)
    window.clearTimeout(arriving)
    window.clearInterval(keepTime)
    window.removeEventListener("pagehide", remember)
  })

  // ---- Live water ----
  const drops = new Float32Array(LAKE_MAX_DROPS * 4)
  let nextDrop = 0
  let clock = 0
  let waterReady = false
  let waterMask: Uint8ClampedArray | null = null
  const MASK_W = 344
  const MASK_H = 192

  /** Start a ring at a point on the screen, if that point is open water. */
  const drop = (clientX: number, clientY: number, strength: number) => {
    if (!waterReady || !waterMask || reducedMotion.matches || isPaused()) return false
    const u = (clientX - stageLeft) / stageWidth
    const v = (clientY - stageTop) / stageHeight
    if (u <= 0 || u >= 1 || v <= LAKE_HORIZON + 0.018 || v >= 1) return false
    if (waterMask[(Math.floor(v * MASK_H) * MASK_W + Math.floor(u * MASK_W)) * 4] <= 128) return false
    const q = (v - LAKE_HORIZON) * LAKE_FOV
    const i = nextDrop * 4
    nextDrop = (nextDrop + 1) % LAKE_MAX_DROPS
    drops[i] = ((u - 0.5) * ASPECT * LAKE_FOV) / q
    drops[i + 1] = 1 / q
    drops[i + 2] = clock
    drops[i + 3] = strength
    return true
  }

  const gl2 = canvas?.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false }) ?? null
  const gl: WebGLRenderingContext | WebGL2RenderingContext | null =
    gl2 ?? canvas?.getContext("webgl", { alpha: false, antialias: false, depth: false, stencil: false }) ?? null
  let draw: (() => void) | null = null
  let resizeWater: (() => void) | null = null
  let quality = 1

  if (canvas && gl) {
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type)
      if (!shader) throw new Error("no shader")
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "shader failed")
      return shader
    }
    try {
      const program = gl.createProgram()
      if (!program) throw new Error("no program")
      gl.attachShader(program, compile(gl.VERTEX_SHADER, LAKE_VERTEX_SHADER))
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, LAKE_FRAGMENT_SHADER))
      gl.linkProgram(program)
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "link failed")
      gl.useProgram(program)

      const quad = gl.createBuffer()
      gl.bindBuffer(gl.ARRAY_BUFFER, quad)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
      const position = gl.getAttribLocation(program, "p")
      gl.enableVertexAttribArray(position)
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)

      const uniform = (name: string) => gl.getUniformLocation(program, name)
      const uWeights = uniform("W")
      const uTime = uniform("T")
      const uAspect = uniform("A")
      const uDrops = uniform("D")
      const uSun = uniform("S")
      const uControls = uniform("C")
      ;["P0", "P1", "P2", "P3", "M"].forEach((name, unit) => gl.uniform1i(uniform(name), unit))

      // The full-size paintings on a large screen, the lighter set on a small one.
      const large =
        Math.max(window.screen.width, window.screen.height) * Math.min(2, window.devicePixelRatio || 1) > 1700 &&
        (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) >= 4096
      const sources = [...LAKE_TIMES.map((time) => `/lake/plate-${time}${large ? "" : "-s"}.webp`), "/lake/water-mask.png"]
      const textures: WebGLTexture[] = []

      resizeWater = () => {
        const dpr = Math.min(2, window.devicePixelRatio || 1)
        const width = Math.max(2, Math.round(Math.min(large ? 2752 : STAGE_WIDTH, stageWidth * dpr) * quality))
        const height = Math.max(2, Math.round((width * stageHeight) / Math.max(1, stageWidth)))
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width
          canvas.height = height
          gl.viewport(0, 0, width, height)
        }
      }
      resizeWater()

      Promise.all(
        sources.map(
          (source, unit) =>
            new Promise<void>((resolve, reject) => {
              const image = new Image()
              image.onload = () => {
                if (stopped) return resolve()
                const texture = gl.createTexture()
                if (texture) textures.push(texture)
                gl.activeTexture(gl.TEXTURE0 + unit)
                gl.bindTexture(gl.TEXTURE_2D, texture)
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
                if (gl2 && unit < 4) {
                  gl.generateMipmap(gl.TEXTURE_2D)
                  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
                } else {
                  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
                }
                if (unit === 4) {
                  // A small copy of the water mask, to tell whether the pointer is over open water.
                  const probe = document.createElement("canvas")
                  probe.width = MASK_W
                  probe.height = MASK_H
                  const context = probe.getContext("2d", { willReadFrequently: true })
                  if (context) {
                    context.drawImage(image, 0, 0, MASK_W, MASK_H)
                    waterMask = context.getImageData(0, 0, MASK_W, MASK_H).data
                  }
                }
                resolve()
              }
              image.onerror = () => reject(new Error(`could not load ${source}`))
              image.src = source
            }),
        ),
      )
        .then(() => {
          if (stopped) return
          waterReady = true
          root.dataset.lakeWater = "live"
        })
        .catch(() => {
          // A painting did not load: the still paintings underneath keep showing.
        })

      const onLost = (event: Event) => {
        event.preventDefault()
        waterReady = false
        delete root.dataset.lakeWater
      }
      canvas.addEventListener("webglcontextlost", onLost)

      draw = () => {
        gl.uniform4f(uWeights, weights[0], weights[1], weights[2], weights[3])
        gl.uniform1f(uTime, clock)
        gl.uniform1f(uAspect, ASPECT)
        gl.uniform4fv(uDrops, drops)
        gl.uniform4f(uSun, sun.x, sun.y, sun.shows, sun.warm)
        gl.uniform3f(uControls, controls.waves, controls.ripples, controls.glitter)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      }

      cleanups.push(() => {
        canvas.removeEventListener("webglcontextlost", onLost)
        textures.forEach((texture) => gl.deleteTexture(texture))
        gl.deleteBuffer(quad)
        gl.deleteProgram(program)
        delete root.dataset.lakeWater
      })
    } catch {
      draw = null // the still paintings keep showing
    }
  }

  // ---- The frame loop: the sun's slow creep, the water, and a check that the device keeps up. ----
  let frame = 0
  let last = performance.now()
  let controlsReadAt = 0
  let slowTime = 0
  let slowFrames = 0
  const tick = (now: number) => {
    if (stopped) return
    frame = requestAnimationFrame(tick)
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    if (now - controlsReadAt > 1000) {
      controlsReadAt = now
      readControls()
      resizeWater?.()
    }
    const still = reducedMotion.matches
    hold += (holdTarget() - hold) * (still ? 1 : Math.min(1, dt * 1.6))
    placeSun()
    if (!draw || !waterReady || document.hidden || isPaused()) return
    if (!still) clock += dt * controls.speed
    draw()
    // If the device cannot keep up, draw the water at a lower resolution rather than stutter.
    slowTime += dt
    if (++slowFrames >= 90) {
      if (slowTime / slowFrames > 0.03 && quality > 0.5) {
        quality *= 0.8
        resizeWater?.()
      }
      slowTime = 0
      slowFrames = 0
    }
  }
  frame = requestAnimationFrame(tick)
  cleanups.push(() => cancelAnimationFrame(frame))

  // ---- The pointer leaves a trail of rings; a press leaves a stronger one. ----
  let lastX = -1
  let lastY = -1
  let lastAt = 0
  const onMove = (event: PointerEvent) => {
    const now = performance.now()
    const moved = Math.hypot(event.clientX - lastX, event.clientY - lastY)
    if (moved < 26 && now - lastAt < 420) return
    if (drop(event.clientX, event.clientY, Math.min(0.9, 0.35 + moved / 220))) {
      lastX = event.clientX
      lastY = event.clientY
      lastAt = now
    }
  }
  const onDown = (event: PointerEvent) => {
    drop(event.clientX, event.clientY, 1.5)
  }
  window.addEventListener("pointermove", onMove, { passive: true })
  window.addEventListener("pointerdown", onDown, { passive: true })
  cleanups.push(() => {
    window.removeEventListener("pointermove", onMove)
    window.removeEventListener("pointerdown", onDown)
  })

  // Now and then something small touches the surface by itself.
  let idle = 0
  const scheduleIdle = () => {
    idle = window.setTimeout(() => {
      if (!document.hidden) {
        drop(stageLeft + stageWidth * (0.08 + Math.random() * 0.84), stageTop + stageHeight * (LAKE_HORIZON + 0.05 + Math.random() * 0.3), 0.45)
      }
      scheduleIdle()
    }, 5000 + Math.random() * 7000)
  }
  scheduleIdle()
  cleanups.push(() => window.clearTimeout(idle))

  host.dataset.lake = "true"

  return () => {
    stopped = true
    cleanups.forEach((cleanup) => cleanup())
    delete host.dataset.lake
    ;["--lake-sky-night", "--lake-sky-day", "--lake-ink", "--lake-halo", "--lake-halo-strength", "--lake-star-shade"].forEach((name) =>
      host.style.removeProperty(name),
    )
  }
}
