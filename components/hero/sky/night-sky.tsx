"use client"

import { useEffect, useRef, useState } from "react"
import { cssNumber, mulberry32, watchCanvasControls } from "../canvas-utils"
import {
  BAKE_FRAGMENT,
  COMPOSITE_FRAGMENT,
  FULLSCREEN_VERTEX,
  STAR_FRAGMENT,
  STAR_VERTEX,
} from "./night-sky-shaders"
import { buildStarCatalogue, STAR_STRIDE, type GalaxyShape } from "./night-sky-stars"
import { StarFieldCanvas } from "./star-field-canvas"

// Every control lives in app/styles/hero-sky-controls.css under "Night sky".
const skyControls = [
  "--sky-seed",
  "--sky-star-density",
  "--sky-star-size",
  "--sky-star-brightness",
  "--sky-star-twinkle",
  "--sky-galaxy-brightness",
  "--sky-galaxy-core-x",
  "--sky-galaxy-core-y",
  "--sky-galaxy-top-x",
  "--sky-galaxy-width",
  "--sky-galaxy-bend",
  "--sky-pole-x",
  "--sky-pole-y",
  "--sky-drift-degrees",
  "--sky-drift-minutes",
  "--sky-reveal-seconds",
  "--sky-horizon-fade-start",
  "--sky-horizon-fade-end",
  "--sky-meteor-min-gap",
  "--sky-meteor-max-gap",
]

const FRAME_INTERVAL = 1000 / 31 // the sky moves slowly; 30fps is plenty and kind to phones
const MAX_CANVAS_PIXELS = 4_600_000
const MAX_GALAXY_PIXELS = 4_000_000

type Uniforms = Record<string, WebGLUniformLocation | null>

function createProgram(gl: WebGLRenderingContext, vertexSource: string, fragmentSource: string) {
  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type)
    if (!shader) throw new Error("Could not create shader")
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader) || "Shader failed to compile")
    }
    return shader
  }

  const program = gl.createProgram()
  if (!program) throw new Error("Could not create program")
  gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSource))
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource))
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) || "Program failed to link")
  }

  const uniforms: Uniforms = {}
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number
  for (let index = 0; index < count; index += 1) {
    const info = gl.getActiveUniform(program, index)
    if (info) uniforms[info.name] = gl.getUniformLocation(program, info.name)
  }
  return { program, uniforms }
}

/**
 * Starts the WebGL sky on a canvas. Returns a cleanup function, or null when
 * WebGL is not available so the caller can fall back to the plain star canvas.
 */
function startNightSky(
  canvas: HTMLCanvasElement,
  frame: HTMLElement,
  isPaused: () => boolean,
  onLost: () => void,
) {
  const gl = canvas.getContext("webgl", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "low-power",
  })
  if (!gl) return null

  let bake: ReturnType<typeof createProgram>
  let composite: ReturnType<typeof createProgram>
  let stars: ReturnType<typeof createProgram>
  try {
    bake = createProgram(gl, FULLSCREEN_VERTEX, BAKE_FRAGMENT)
    composite = createProgram(gl, FULLSCREEN_VERTEX, COMPOSITE_FRAGMENT)
    stars = createProgram(gl, STAR_VERTEX, STAR_FRAGMENT)
  } catch (error) {
    console.warn("Night sky: falling back to the simple star canvas.", error)
    return null
  }

  const aCorner = {
    bake: gl.getAttribLocation(bake.program, "aCorner"),
    composite: gl.getAttribLocation(composite.program, "aCorner"),
  }
  const aPos = gl.getAttribLocation(stars.program, "aPos")
  const aLook = gl.getAttribLocation(stars.program, "aLook")
  const aColour = gl.getAttribLocation(stars.program, "aColour")

  const triangle = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, triangle)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const starBuffer = gl.createBuffer()
  const galaxyTexture = gl.createTexture()
  const framebuffer = gl.createFramebuffer()

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)")
  // The sky keeps its own clock, which only runs while it is being drawn. Closing
  // a panel or coming back to the tab picks up exactly where the sky left off.
  let skySeconds = 0
  let lastTick = performance.now()
  let scene = {
    width: 1,
    height: 1,
    px: 1,
    margin: 0,
    textureWidth: 1,
    textureHeight: 1,
    starCount: 0,
    pole: { x: 0, y: 0 },
    driftRadians: 0,
    driftSeconds: 1,
    revealSeconds: 1,
    twinkle: 1,
    starBrightness: 1,
    starSize: 1,
    galaxyBrightness: 1,
    horizonStart: 0.72,
    horizonEnd: 0.88,
  }
  let animationFrame = 0
  let lost = false

  const drawFullscreen = (corner: number) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, triangle)
    gl.enableVertexAttribArray(corner)
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.disableVertexAttribArray(corner)
  }

  // Rebuilds everything that depends on the frame size or the CSS controls:
  // the baked galaxy texture and the star catalogue. Runs once, then only on change.
  const rebuild = () => {
    if (lost) return
    const rect = frame.getBoundingClientRect()
    const styles = getComputedStyle(frame)
    const width = Math.max(1, Math.round(rect.width))
    const height = Math.max(1, Math.round(rect.height))
    const min = Math.min(width, height)
    const px = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MAX_CANVAS_PIXELS / (width * height)))

    canvas.width = Math.round(width * px)
    canvas.height = Math.round(height * px)

    const seed = cssNumber(styles, "--sky-seed", 7)
    const driftDegrees = Math.max(0, cssNumber(styles, "--sky-drift-degrees", 4))
    const pole = {
      x: cssNumber(styles, "--sky-pole-x", 0.8) * width,
      y: cssNumber(styles, "--sky-pole-y", -0.3) * height,
    }
    const reach = Math.max(
      Math.hypot(pole.x, pole.y),
      Math.hypot(width - pole.x, pole.y),
      Math.hypot(pole.x, height - pole.y),
      Math.hypot(width - pole.x, height - pole.y),
    )
    const driftRadians = (driftDegrees * Math.PI) / 180
    const margin = Math.ceil(reach * driftRadians + 6)

    const core = {
      x: cssNumber(styles, "--sky-galaxy-core-x", 0.44) * width,
      y: cssNumber(styles, "--sky-galaxy-core-y", 0.66) * height,
    }
    const top = { x: cssNumber(styles, "--sky-galaxy-top-x", 0.24) * width, y: 0 }
    const length = Math.max(1, Math.hypot(top.x - core.x, top.y - core.y))
    const galaxy: GalaxyShape = {
      core,
      dir: { x: (top.x - core.x) / length, y: (top.y - core.y) / length },
      min,
      len: length / min,
      width: Math.max(0.2, cssNumber(styles, "--sky-galaxy-width", 1)),
      bend: cssNumber(styles, "--sky-galaxy-bend", 0.06),
    }

    // 1. Bake the galaxy into a texture.
    const skyWidth = width + margin * 2
    const skyHeight = height + margin * 2
    const scale = Math.min(px, Math.sqrt(MAX_GALAXY_PIXELS / (skyWidth * skyHeight)))
    const textureWidth = Math.round(skyWidth * scale)
    const textureHeight = Math.round(skyHeight * scale)

    gl.bindTexture(gl.TEXTURE_2D, galaxyTexture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, textureWidth, textureHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, galaxyTexture, 0)
    gl.viewport(0, 0, textureWidth, textureHeight)
    gl.disable(gl.BLEND)
    gl.useProgram(bake.program)
    gl.uniform1f(bake.uniforms.uScale, textureWidth / skyWidth)
    gl.uniform1f(bake.uniforms.uMargin, margin)
    gl.uniform2f(bake.uniforms.uCore, galaxy.core.x, galaxy.core.y)
    gl.uniform2f(bake.uniforms.uDir, galaxy.dir.x, galaxy.dir.y)
    gl.uniform1f(bake.uniforms.uMin, galaxy.min)
    gl.uniform1f(bake.uniforms.uLen, galaxy.len)
    gl.uniform1f(bake.uniforms.uWidth, galaxy.width)
    gl.uniform1f(bake.uniforms.uBend, galaxy.bend)
    gl.uniform1f(bake.uniforms.uSeed, seed % 97)
    drawFullscreen(aCorner.bake)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)

    // 2. Build the stars.
    const catalogue = buildStarCatalogue({
      width,
      height,
      margin,
      seed,
      density: Math.max(0, cssNumber(styles, "--sky-star-density", 1)),
      galaxy,
    })
    gl.bindBuffer(gl.ARRAY_BUFFER, starBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, catalogue.data, gl.STATIC_DRAW)

    scene = {
      width,
      height,
      px,
      margin,
      textureWidth: skyWidth,
      textureHeight: skyHeight,
      starCount: catalogue.count,
      pole,
      driftRadians,
      driftSeconds: Math.max(1, cssNumber(styles, "--sky-drift-minutes", 16) * 60),
      revealSeconds: Math.max(0.01, cssNumber(styles, "--sky-reveal-seconds", 7)),
      twinkle: cssNumber(styles, "--sky-star-twinkle", 1),
      starBrightness: cssNumber(styles, "--sky-star-brightness", 1),
      starSize: Math.max(0.2, cssNumber(styles, "--sky-star-size", 1)),
      galaxyBrightness: cssNumber(styles, "--sky-galaxy-brightness", 1),
      horizonStart: cssNumber(styles, "--sky-horizon-fade-start", 0.72),
      horizonEnd: cssNumber(styles, "--sky-horizon-fade-end", 0.88),
    }

    paint()
  }

  const paint = () => {
    if (lost) return
    const still = reducedMotion.matches
    const seconds = still ? 40 : skySeconds
    const reveal = still ? 1 : Math.min(1, seconds / scene.revealSeconds)
    const eased = 1 - (1 - reveal) ** 2
    // The sky swings very slowly about its pole, like a long time-lapse.
    const turn = still ? 0 : scene.driftRadians * Math.sin((seconds / scene.driftSeconds) * Math.PI * 2)
    const cos = Math.cos(turn)
    const sin = Math.sin(turn)

    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)

    gl.disable(gl.BLEND)
    gl.useProgram(composite.program)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, galaxyTexture)
    gl.uniform1i(composite.uniforms.uGalaxy, 0)
    gl.uniform2f(composite.uniforms.uCanvas, canvas.width, canvas.height)
    gl.uniform1f(composite.uniforms.uPx, canvas.width / scene.width)
    gl.uniform2f(composite.uniforms.uFrame, scene.width, scene.height)
    gl.uniform2f(composite.uniforms.uPole, scene.pole.x, scene.pole.y)
    gl.uniform2f(composite.uniforms.uTurn, cos, sin)
    gl.uniform1f(composite.uniforms.uMargin, scene.margin)
    gl.uniform2f(composite.uniforms.uTexSize, scene.textureWidth, scene.textureHeight)
    const galaxyReveal = Math.min(1, Math.max(0, (eased - 0.12) / 0.88))
    gl.uniform1f(composite.uniforms.uLight, scene.galaxyBrightness * galaxyReveal * galaxyReveal * (3 - 2 * galaxyReveal))
    gl.uniform2f(composite.uniforms.uHorizon, scene.horizonStart, scene.horizonEnd)
    drawFullscreen(aCorner.composite)

    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    gl.useProgram(stars.program)
    gl.bindBuffer(gl.ARRAY_BUFFER, starBuffer)
    const bytes = STAR_STRIDE * 4
    gl.enableVertexAttribArray(aPos)
    gl.enableVertexAttribArray(aLook)
    gl.enableVertexAttribArray(aColour)
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, bytes, 0)
    gl.vertexAttribPointer(aLook, 4, gl.FLOAT, false, bytes, 8)
    gl.vertexAttribPointer(aColour, 3, gl.FLOAT, false, bytes, 24)
    gl.uniform2f(stars.uniforms.uFrame, scene.width, scene.height)
    gl.uniform2f(stars.uniforms.uPole, scene.pole.x, scene.pole.y)
    gl.uniform2f(stars.uniforms.uTurn, cos, sin)
    gl.uniform1f(stars.uniforms.uPx, (canvas.width / scene.width) * scene.starSize)
    gl.uniform1f(stars.uniforms.uTime, seconds)
    gl.uniform1f(stars.uniforms.uTwinkle, scene.twinkle)
    gl.uniform1f(stars.uniforms.uReveal, eased)
    gl.uniform1f(stars.uniforms.uBrightness, scene.starBrightness)
    gl.uniform2f(stars.uniforms.uHorizon, scene.horizonStart, scene.horizonEnd)
    gl.drawArrays(gl.POINTS, 0, scene.starCount)
    gl.disableVertexAttribArray(aPos)
    gl.disableVertexAttribArray(aLook)
    gl.disableVertexAttribArray(aColour)
  }

  const loop = (now: number) => {
    animationFrame = requestAnimationFrame(loop)
    const elapsed = now - lastTick
    if (reducedMotion.matches || isPaused()) {
      lastTick = now
      return
    }
    if (elapsed < FRAME_INTERVAL) return
    lastTick = now
    skySeconds += Math.min(elapsed, 100) / 1000
    paint()
  }

  const handleLost = (event: Event) => {
    event.preventDefault()
    lost = true
    onLost()
  }
  const handleMotionChange = () => paint()

  canvas.addEventListener("webglcontextlost", handleLost)
  reducedMotion.addEventListener("change", handleMotionChange)
  const stopWatching = watchCanvasControls(frame, rebuild, skyControls)
  animationFrame = requestAnimationFrame(loop)

  return () => {
    cancelAnimationFrame(animationFrame)
    stopWatching()
    canvas.removeEventListener("webglcontextlost", handleLost)
    reducedMotion.removeEventListener("change", handleMotionChange)
    if (!lost) {
      gl.deleteBuffer(triangle)
      gl.deleteBuffer(starBuffer)
      gl.deleteTexture(galaxyTexture)
      gl.deleteFramebuffer(framebuffer)
      gl.deleteProgram(bake.program)
      gl.deleteProgram(composite.program)
      gl.deleteProgram(stars.program)
    }
  }
}

/** A rare, quick shooting star. One element, animated only when it fires. */
function startMeteors(meteor: HTMLElement, frame: HTMLElement) {
  const random = mulberry32(Math.floor(performance.now()) + 17)
  let timer = 0

  const schedule = (first: boolean) => {
    const styles = getComputedStyle(frame)
    const minGap = cssNumber(styles, "--sky-meteor-min-gap", 30)
    const maxGap = Math.max(minGap, cssNumber(styles, "--sky-meteor-max-gap", 70))
    if (maxGap <= 0) return
    const wait = first ? 9 + random() * 6 : minGap + random() * (maxGap - minGap)
    timer = window.setTimeout(fire, wait * 1000)
  }

  const fire = () => {
    const quiet = document.hidden || window.matchMedia("(prefers-reduced-motion: reduce)").matches
    if (!quiet && typeof meteor.animate === "function") {
      const leftward = random() < 0.5
      const slope = 16 + random() * 22
      const angle = leftward ? 180 - slope : slope
      const travel = 160 + random() * 190
      meteor.style.left = `${14 + random() * 72}%`
      meteor.style.top = `${6 + random() * 34}%`
      meteor.style.width = `${80 + random() * 90}px`
      meteor.animate(
        [
          { opacity: 0, transform: `rotate(${angle}deg) translateX(0px) scaleX(0.2)` },
          { opacity: 1, offset: 0.3 },
          { opacity: 0, transform: `rotate(${angle}deg) translateX(${travel}px) scaleX(1)` },
        ],
        { duration: 650 + random() * 450, easing: "cubic-bezier(0.25, 0.1, 0.3, 1)" },
      )
    }
    schedule(false)
  }

  schedule(true)
  return () => window.clearTimeout(timer)
}

/**
 * The whole sky in one layer: stars and the Milky Way on a single transparent
 * WebGL canvas, plus an occasional shooting star. It only adds light (and a
 * little dust shadow) to whatever sits behind it, so the backdrop can be the
 * CSS gradient today and a video loop later without touching this component.
 * `paused` freezes it while a panel covers the scene.
 */
export function NightSky({ paused = false }: { paused?: boolean }) {
  const pausedRef = useRef(paused)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const meteorRef = useRef<HTMLSpanElement>(null)
  const [attempt, setAttempt] = useState(0)
  const [unsupported, setUnsupported] = useState(false)

  useEffect(() => {
    pausedRef.current = paused
  }, [paused])

  useEffect(() => {
    const canvas = canvasRef.current
    const frame = canvas?.closest(".hero-frame")
    if (!canvas || !(frame instanceof HTMLElement)) return

    let restoreTimer = 0
    const isPaused = () => pausedRef.current
    const stop = startNightSky(canvas, frame, isPaused, () => {
      // The browser took the GPU context away (common on phones after a long
      // background). Start again on a fresh canvas.
      restoreTimer = window.setTimeout(() => setAttempt((value) => value + 1), 600)
    })
    if (!stop) {
      setUnsupported(true)
      return
    }
    return () => {
      window.clearTimeout(restoreTimer)
      stop()
    }
  }, [attempt])

  useEffect(() => {
    const meteor = meteorRef.current
    const frame = meteor?.closest(".hero-frame")
    if (!meteor || !(frame instanceof HTMLElement)) return
    return startMeteors(meteor, frame)
  }, [])

  return (
    <div className="hero-night-sky" aria-hidden="true">
      {unsupported ? <StarFieldCanvas /> : <canvas key={attempt} ref={canvasRef} className="hero-night-sky-canvas" />}
      <span ref={meteorRef} className="hero-meteor" />
    </div>
  )
}
