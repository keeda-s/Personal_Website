"use client"

import { useEffect, useRef, useState } from "react"
import { cssNumber, mulberry32, watchCanvasControls } from "../canvas-utils"
import {
  BAKE_FRAGMENT,
  COMPOSITE_FRAGMENT,
  FINISH_FRAGMENT,
  FULLSCREEN_VERTEX,
  STAR_FRAGMENT,
  starVertex,
} from "./night-sky-shaders"
import { buildStarCatalogue, STAR_STRIDE, type GalaxyShape } from "./night-sky-stars"
import { skyLink } from "./sky-link"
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
  "--sky-galaxy-flow",
  "--sky-rise-speed",
  "--sky-drift-in",
  "--sky-drift-seconds",
  "--sky-deepen-seconds",
  "--sky-breathing",
  "--sky-far-galaxy",
  "--sky-far-galaxy-x",
  "--sky-far-galaxy-y",
  "--sky-adaptive-sharpness",
  "--sky-galaxy-stars",
  "--sky-star-pull",
  "--sky-depth",
  "--sky-sway",
  "--sky-lean-in",
  "--sky-reveal-seconds",
  "--sky-horizon-fade-start",
  "--sky-horizon-fade-end",
  "--sky-meteor-min-gap",
  "--sky-meteor-max-gap",
]

const FRAME_INTERVAL = 1000 / 31 // the sky moves slowly; 30fps is plenty and kind to phones
// The stars are drawn at the screen's own sharpness, so a pinpoint stays a pinpoint.
const MAX_PIXEL_RATIO = 3
const MAX_CANVAS_PIXELS = 12_000_000
// The galaxy's soft light is drawn into a coarser picture first: clouds do not need
// every pixel, and this is what lets the stars have them all, phones included.
const MAX_SKY_PIXEL_RATIO = 1.5
const MAX_SKY_PIXELS = 2_000_000
const MAX_GALAXY_PIXELS = 4_000_000
const MAX_TEXTURE_SIDE = 4096
const POINTER_EASE_SECONDS = 0.9 // the view floats after the pointer instead of snapping to it
const PROJECT_STAR_DEPTH = 0.35 // deep in the sky, so the view's shift barely moves them
// How fast each slice of the galaxy flows up the band, as a share of its flow speed:
// far clouds, dust, nearer clouds, foreground wisps. Nearer slices move faster.
const GALAXY_FLOWS = [0.22, 0.36, 0.29, 0.6]
const DEEP_STAR_SHARE = 0.55 // extra faint stars that come out as the night deepens
const FAR_GALAXY_DEPTH = 0.04 // so far away that the view's shift barely moves it
const GALAXY_STAR_SHARE = 3 // faint resolved stars in the Milky Way, per brighter band star
const MOON_CHECK_SECONDS = 1 // how often the sky looks up where the moon is
const MAX_GUIDES = 4 // project stars that passing stars can bend around (matches the shader)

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
  let finish: ReturnType<typeof createProgram>
  let stars: ReturnType<typeof createProgram>
  try {
    bake = createProgram(gl, FULLSCREEN_VERTEX, BAKE_FRAGMENT)
    composite = createProgram(gl, FULLSCREEN_VERTEX, COMPOSITE_FRAGMENT)
    finish = createProgram(gl, FULLSCREEN_VERTEX, FINISH_FRAGMENT)
    // Old phones that cannot read a texture while placing a star get the same stars without that lookup.
    const readsGalaxy = (gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) as number) > 0
    stars = createProgram(gl, starVertex(readsGalaxy), STAR_FRAGMENT)
  } catch (error) {
    console.warn("Night sky: falling back to the simple star canvas.", error)
    return null
  }

  const aCorner = {
    bake: gl.getAttribLocation(bake.program, "aCorner"),
    composite: gl.getAttribLocation(composite.program, "aCorner"),
    finish: gl.getAttribLocation(finish.program, "aCorner"),
  }
  const starAttributes = [
    { location: gl.getAttribLocation(stars.program, "aPos"), size: 2, offset: 0 },
    { location: gl.getAttribLocation(stars.program, "aLook"), size: 4, offset: 8 },
    { location: gl.getAttribLocation(stars.program, "aColour"), size: 3, offset: 24 },
    { location: gl.getAttribLocation(stars.program, "aDepth"), size: 4, offset: 36 },
  ]
  const maxPointSize = (gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as Float32Array)[1] || 64

  const triangle = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, triangle)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const starBuffer = gl.createBuffer()
  const projectStarBuffer = gl.createBuffer()
  const galaxyTexture = gl.createTexture()
  const framebuffer = gl.createFramebuffer()
  const skyTexture = gl.createTexture()
  const skyFramebuffer = gl.createFramebuffer()

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)")
  // The sky keeps its own clock, which only runs while it is being drawn. Closing
  // a panel or coming back to the tab picks up exactly where the sky left off.
  let skySeconds = 0
  let lastTick = performance.now()
  let scene = {
    width: 1,
    height: 1,
    left: 0,
    top: 0,
    skyWidth: 1,
    skyHeight: 1,
    galaxy: null as GalaxyShape | null,
    stripPeriod: 3,
    starCount: 0,
    origin: { x: 0, y: 0 },
    trackLength: 1,
    coreAlong: 0,
    focus: { x: 0, y: 0 },
    vanish: { x: 0, y: 0 },
    riseSpeed: 0,
    flowSpeed: 0,
    spread: 1,
    driftSeconds: 150,
    adaptive: true,
    deepenSeconds: 180,
    breathing: 1,
    farGalaxy: { light: 0, x: 0, y: 0, radius: 40 },
    pull: 1,
    depth: 0,
    sway: 0,
    leanIn: 0,
    flow: 1,
    revealSeconds: 1,
    twinkle: 1,
    starBrightness: 1,
    starSize: 1,
    galaxyBrightness: 1,
    horizonStart: 0.72,
    horizonEnd: 0.88,
  }
  // Where the pointer is, from -1 to 1 across the window, and the eased value that follows it.
  const pointer = { targetX: 0, targetY: 0, x: 0, y: 0 }
  const hoverGlow: number[] = []
  const guidePulls = new Float32Array(MAX_GUIDES * 3)
  let projectStars = new Float32Array(0)
  let seenLinkVersion = -1
  let animationFrame = 0
  let lost = false
  // Adaptive sharpness: 1 = the screen's own pixels. Lowered a step at a time if frames keep arriving late.
  let sharpness = 1
  // Where the moon is, in frame pixels, so stars can pass behind it. No moon: a radius that never bites.
  const moon = { x: 0, y: 0, radius: -10, checkedAt: -Infinity }
  const findMoon = (now: number) => {
    moon.checkedAt = now
    const disc = document.querySelector(".hero-moon-cluster")?.getBoundingClientRect()
    if (!disc || disc.width === 0) {
      moon.radius = -10
      return
    }
    moon.x = disc.left + disc.width / 2 - scene.left
    moon.y = disc.top + disc.height / 2 - scene.top
    moon.radius = disc.width / 2
  }
  let watchedFrames = 0
  let lateFrames = 0

  const drawFullscreen = (corner: number) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, triangle)
    gl.enableVertexAttribArray(corner)
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.disableVertexAttribArray(corner)
  }

  const drawStars = (buffer: WebGLBuffer | null, count: number) => {
    if (count === 0) return
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    for (const attribute of starAttributes) {
      gl.enableVertexAttribArray(attribute.location)
      gl.vertexAttribPointer(attribute.location, attribute.size, gl.FLOAT, false, STAR_STRIDE * 4, attribute.offset)
    }
    gl.drawArrays(gl.POINTS, 0, count)
    for (const attribute of starAttributes) gl.disableVertexAttribArray(attribute.location)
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
    const sharpest = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO, Math.sqrt(MAX_CANVAS_PIXELS / (width * height)))
    // On a device that cannot keep up, the sky gives up some sharpness (never below one
    // pixel per CSS pixel) rather than drop frames.
    const px = Math.max(Math.min(1, sharpest), sharpest * sharpness)

    canvas.width = Math.round(width * px)
    canvas.height = Math.round(height * px)

    // The coarser picture the galaxy's soft light is drawn into each frame.
    const skyPx = Math.min(px, MAX_SKY_PIXEL_RATIO, Math.sqrt(MAX_SKY_PIXELS / (width * height)))
    const skyWidth = Math.max(1, Math.round(width * skyPx))
    const skyHeight = Math.max(1, Math.round(height * skyPx))
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, skyTexture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, skyWidth, skyHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.bindFramebuffer(gl.FRAMEBUFFER, skyFramebuffer)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, skyTexture, 0)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)

    const seed = cssNumber(styles, "--sky-seed", 7)
    // How deep the star field is: at 1 a star ends its journey six times nearer than it began; 0 = no travel.
    const spread = 1 + 5 * Math.min(2, Math.max(0, cssNumber(styles, "--sky-drift-in", 1)))
    const depth = Math.max(0, cssNumber(styles, "--sky-depth", 46))
    const leanIn = Math.max(0, cssNumber(styles, "--sky-lean-in", 0.07))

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

    // The stars rise along the galaxy. Measure the frame along and across that
    // direction so the rise covers it, with room to wrap round out of sight.
    const corners = [
      [0, 0],
      [width, 0],
      [0, height],
      [width, height],
    ]
    const alongs = corners.map(([x, y]) => (x - core.x) * galaxy.dir.x + (y - core.y) * galaxy.dir.y)
    const acrosses = corners.map(([x, y]) => (x - core.x) * galaxy.dir.y - (y - core.y) * galaxy.dir.x)
    const room = depth * 1.5 + leanIn * Math.max(width, height) + 48
    const coreAlong = room - Math.min(...alongs)
    const trackLength = Math.max(...alongs) - Math.min(...alongs) + room * 2

    // 1. Bake the galaxy's strip: long enough that the same cloud is never on screen twice.
    const stripPeriod = Math.max(3, (trackLength / min) * 1.25)
    const stripLength = stripPeriod * min
    const stripBreadth = 1.1 * galaxy.width * min
    const scale = Math.min(px, Math.sqrt(MAX_GALAXY_PIXELS / (stripLength * stripBreadth)), MAX_TEXTURE_SIDE / stripLength)
    const textureWidth = Math.round(stripLength * scale)
    const textureHeight = Math.round(stripBreadth * scale)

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
    gl.uniform2f(bake.uniforms.uStrip, textureWidth, textureHeight)
    gl.uniform1f(bake.uniforms.uPeriod, stripPeriod)
    gl.uniform1f(bake.uniforms.uSeed, seed % 97)
    drawFullscreen(aCorner.bake)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)

    // 2. Build the stars.
    const catalogue = buildStarCatalogue({
      trackLength,
      acrossMin: Math.min(...acrosses) - room,
      acrossMax: Math.max(...acrosses) + room,
      seed,
      density: Math.max(0, cssNumber(styles, "--sky-star-density", 1)),
      galaxy,
      spread,
      deepShare: DEEP_STAR_SHARE,
      galaxyShare: GALAXY_STAR_SHARE * Math.max(0, cssNumber(styles, "--sky-galaxy-stars", 1)),
    })
    gl.bindBuffer(gl.ARRAY_BUFFER, starBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, catalogue.data, gl.STATIC_DRAW)

    scene = {
      width,
      height,
      left: rect.left,
      top: rect.top,
      skyWidth,
      skyHeight,
      galaxy,
      stripPeriod,
      starCount: catalogue.count,
      origin: { x: core.x - galaxy.dir.x * coreAlong, y: core.y - galaxy.dir.y * coreAlong },
      trackLength,
      coreAlong,
      // The view leans in towards the horizon, where the figure stands.
      focus: { x: width * 0.5, y: height * 0.74 },
      // The stars come out of the galaxy's heart.
      vanish: { x: core.x, y: core.y },
      riseSpeed: Math.max(0, cssNumber(styles, "--sky-rise-speed", 0)),
      flowSpeed: 4 + 0.003 * min,
      spread,
      driftSeconds: Math.max(5, cssNumber(styles, "--sky-drift-seconds", 200)),
      adaptive: cssNumber(styles, "--sky-adaptive-sharpness", 1) > 0,
      deepenSeconds: Math.max(0, cssNumber(styles, "--sky-deepen-seconds", 180)),
      breathing: Math.max(0, cssNumber(styles, "--sky-breathing", 1)),
      farGalaxy: {
        light: Math.max(0, cssNumber(styles, "--sky-far-galaxy", 1)),
        x: cssNumber(styles, "--sky-far-galaxy-x", 0.16) * width,
        y: cssNumber(styles, "--sky-far-galaxy-y", 0.26) * height,
        radius: Math.min(64, Math.max(30, 0.055 * min)),
      },
      pull: Math.max(0, cssNumber(styles, "--sky-star-pull", 1)),
      depth,
      sway: Math.max(0, cssNumber(styles, "--sky-sway", 0.08)),
      leanIn,
      flow: Math.max(0, cssNumber(styles, "--sky-galaxy-flow", 1)),
      revealSeconds: Math.max(0.01, cssNumber(styles, "--sky-reveal-seconds", 7)),
      twinkle: cssNumber(styles, "--sky-star-twinkle", 1),
      starBrightness: cssNumber(styles, "--sky-star-brightness", 1),
      starSize: Math.max(0.2, cssNumber(styles, "--sky-star-size", 1)),
      galaxyBrightness: cssNumber(styles, "--sky-galaxy-brightness", 1),
      horizonStart: cssNumber(styles, "--sky-horizon-fade-start", 0.72),
      horizonEnd: cssNumber(styles, "--sky-horizon-fade-end", 0.88),
    }

    paint(0)
  }

  type View = { shiftX: number; shiftY: number; zoom: number }

  const setView = (uniforms: Uniforms, view: View) => {
    gl.uniform2f(uniforms.uFrame, scene.width, scene.height)
    gl.uniform2f(uniforms.uShift, view.shiftX, view.shiftY)
    gl.uniform2f(uniforms.uFocus, scene.focus.x, scene.focus.y)
    gl.uniform1f(uniforms.uZoom, view.zoom)
  }

  const setGalaxy = (uniforms: Uniforms, galaxy: GalaxyShape) => {
    gl.uniform2f(uniforms.uCore, galaxy.core.x, galaxy.core.y)
    gl.uniform2f(uniforms.uDir, galaxy.dir.x, galaxy.dir.y)
    gl.uniform1f(uniforms.uMin, galaxy.min)
    gl.uniform1f(uniforms.uLen, galaxy.len)
    gl.uniform1f(uniforms.uWidth, galaxy.width)
    gl.uniform1f(uniforms.uBend, galaxy.bend)
  }

  const paint = (elapsedSeconds: number) => {
    const galaxy = scene.galaxy
    if (lost || !galaxy) return
    const still = reducedMotion.matches
    const seconds = still ? 40 : skySeconds
    const reveal = still ? 1 : Math.min(1, seconds / scene.revealSeconds)
    const eased = 1 - (1 - reveal) ** 2

    // The sky rises without end: stars drift up along the galaxy, near ones faster
    // than far ones, and the galaxy's own clouds and dust flow up through its shape.
    const rise = still ? 0 : scene.riseSpeed * seconds
    // The night keeps deepening for minutes: fainter stars come out, the galaxy's glow
    // widens and another galaxy shows itself. Slow swells, none in step with another,
    // change how clear the air is, how bright the galaxy is and how warm its light is.
    const deep = scene.deepenSeconds > 0 ? 1 - Math.exp((-2.5 * (still ? scene.deepenSeconds * 0.4 : seconds)) / scene.deepenSeconds) : 1
    const swell = (period: number, phase = 0) => (still ? 0 : scene.breathing * Math.sin((seconds / period) * Math.PI * 2 + phase))
    const clarity = 1 - 0.11 * swell(173) + 0.05 * swell(97, 2)
    const exposure = 1 + 0.13 * swell(211) + 0.14 * deep
    const mood = swell(241, 0.4)
    // The view also wanders a little by itself and follows the pointer or a dragging finger...
    const ease = 1 - Math.exp(-elapsedSeconds / POINTER_EASE_SECONDS)
    pointer.x += (pointer.targetX - pointer.x) * ease
    pointer.y += (pointer.targetY - pointer.y) * ease
    const wanderX = 0.6 * Math.sin(seconds * 0.13) + 0.4 * Math.sin(seconds * 0.071 + 1.7)
    const wanderY = 0.6 * Math.cos(seconds * 0.097 + 0.5) + 0.4 * Math.sin(seconds * 0.053 + 4.1)
    // ...and it leans in on arrival, then settles back.
    const view: View = {
      shiftX: still ? 0 : scene.depth * (scene.sway * wanderX - pointer.x),
      shiftY: still ? 0 : scene.depth * (scene.sway * wanderY * 0.7 - pointer.y * 0.7),
      zoom: still ? 0 : scene.leanIn * (1 - eased),
    }
    const px = canvas.width / scene.width

    // The project stars hold their place in the deep sky, beside the galaxy, with only
    // a slow float and a little of the view's shift. Passing stars bend around them.
    const guides = skyLink.stars
    seenLinkVersion = skyLink.version
    // One extra sprite rides along with the project stars: the far galaxy.
    if (projectStars.length !== (guides.length + 1) * STAR_STRIDE) {
      projectStars = new Float32Array((guides.length + 1) * STAR_STRIDE)
      skyLink.offsets = new Array(guides.length * 2).fill(0)
    }
    guidePulls.fill(0)
    let hovering = 0
    guides.forEach((guide, index) => {
      const restX = guide.x - scene.left
      const restY = guide.y - scene.top
      const floatX = still ? 0 : 3 * Math.sin(seconds * 0.19 + index * 2.4)
      const floatY = still ? 0 : 4 * Math.sin(seconds * 0.14 + index * 1.3)
      const movedX = restX + floatX + view.shiftX * PROJECT_STAR_DEPTH
      const movedY = restY + floatY + view.shiftY * PROJECT_STAR_DEPTH
      const x = scene.focus.x + (movedX - scene.focus.x) * (1 + view.zoom * PROJECT_STAR_DEPTH)
      const y = scene.focus.y + (movedY - scene.focus.y) * (1 + view.zoom * PROJECT_STAR_DEPTH)
      skyLink.offsets[index * 2] = x - restX
      skyLink.offsets[index * 2 + 1] = y - restY

      const target = skyLink.hovered === index ? 1 : 0
      const glow = (hoverGlow[index] ?? 0) + (target - (hoverGlow[index] ?? 0)) * (still ? 1 : 1 - Math.exp(-elapsedSeconds / 0.25))
      hoverGlow[index] = glow
      if (!guide.dim) hovering = Math.max(hovering, glow)
      // Each one arrives in turn, in step with its label on the page.
      const arrive = still ? 1 : Math.min(1, Math.max(0, (seconds - 0.9 - index * 0.45) / 1.6))
      const presence = arrive * arrive * (3 - 2 * arrive)
      const at = index * STAR_STRIDE
      projectStars[at] = x
      projectStars[at + 1] = y
      projectStars[at + 3] = presence * (guide.dim ? 0.8 + 0.2 * glow : 1)
      projectStars[at + 4] = 1.3 + index * 2.1
      projectStars[at + 5] = 0.85 + index * 0.23
      projectStars[at + 9] = PROJECT_STAR_DEPTH
      projectStars[at + 10] = guide.dim ? 0.4 : 1 + 0.5 * glow
      if (index < MAX_GUIDES) {
        guidePulls[index * 3] = x
        guidePulls[index * 3 + 1] = y
        guidePulls[index * 3 + 2] = presence * (guide.dim ? 0.45 : 1 + 0.8 * glow)
      }
    })
    // Hovering a project star hushes the rest of the sky a little, like a pull of focus.
    const hush = 1 - 0.14 * hovering

    const far = guides.length * STAR_STRIDE
    const farShown = Math.min(1, Math.max(0, (deep - 0.3) / 0.45))
    projectStars[far] = scene.farGalaxy.x + view.shiftX * FAR_GALAXY_DEPTH
    projectStars[far + 1] = scene.farGalaxy.y + view.shiftY * FAR_GALAXY_DEPTH
    projectStars[far + 2] = scene.farGalaxy.radius
    projectStars[far + 3] = 0.3 * scene.farGalaxy.light * farShown * farShown * (3 - 2 * farShown) * clarity
    projectStars[far + 4] = -0.55
    projectStars[far + 6] = 0.8
    projectStars[far + 7] = 0.82
    projectStars[far + 8] = 1
    projectStars[far + 9] = FAR_GALAXY_DEPTH
    projectStars[far + 10] = -2

    // 1. The galaxy's soft light, into its coarser picture.
    gl.bindFramebuffer(gl.FRAMEBUFFER, skyFramebuffer)
    gl.viewport(0, 0, scene.skyWidth, scene.skyHeight)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.disable(gl.BLEND)
    gl.useProgram(composite.program)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, galaxyTexture)
    gl.uniform1i(composite.uniforms.uGalaxy, 0)
    gl.uniform2f(composite.uniforms.uCanvas, scene.skyWidth, scene.skyHeight)
    gl.uniform1f(composite.uniforms.uPx, scene.skyWidth / scene.width)
    gl.uniform1f(composite.uniforms.uPeriod, scene.stripPeriod)
    // The galaxy is far away, so it flows more slowly than the stars; its dust is a little nearer.
    const flowed = still ? 0 : (scene.flowSpeed * seconds * scene.flow) / galaxy.min
    const flows = GALAXY_FLOWS.map((share) => (flowed * share) % scene.stripPeriod)
    gl.uniform4f(composite.uniforms.uFlow, flows[0], flows[1], flows[2], flows[3])
    const galaxyReveal = Math.min(1, Math.max(0, (eased - 0.12) / 0.88))
    const galaxyFade = Math.min(1, galaxyReveal * 1.5)
    gl.uniform1f(composite.uniforms.uLight, scene.galaxyBrightness * galaxyFade * galaxyFade * (3 - 2 * galaxyFade) * exposure * hush)
    gl.uniform1f(composite.uniforms.uUnroll, galaxyReveal * galaxyReveal * (3 - 2 * galaxyReveal))
    gl.uniform1f(composite.uniforms.uDeep, deep)
    gl.uniform1f(composite.uniforms.uMood, mood)
    gl.uniform1f(composite.uniforms.uTime, seconds)
    gl.uniform1f(composite.uniforms.uLife, still ? 0 : scene.flow)
    gl.uniform2f(composite.uniforms.uHorizon, scene.horizonStart, scene.horizonEnd)
    setGalaxy(composite.uniforms, galaxy)
    setView(composite.uniforms, view)
    drawFullscreen(aCorner.composite)

    // 2. That picture onto the screen, with the galaxy's grain added pixel for pixel.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.useProgram(finish.program)
    gl.bindTexture(gl.TEXTURE_2D, skyTexture)
    gl.uniform1i(finish.uniforms.uSky, 0)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, galaxyTexture)
    gl.uniform1i(finish.uniforms.uGalaxy, 1)
    gl.activeTexture(gl.TEXTURE0)
    gl.uniform2f(finish.uniforms.uCanvas, canvas.width, canvas.height)
    gl.uniform1f(finish.uniforms.uPx, px)
    gl.uniform1f(finish.uniforms.uPeriod, scene.stripPeriod)
    gl.uniform4f(finish.uniforms.uFlow, flows[0], flows[1], flows[2], flows[3])
    gl.uniform1f(finish.uniforms.uDeep, deep)
    setGalaxy(finish.uniforms, galaxy)
    setView(finish.uniforms, view)
    drawFullscreen(aCorner.finish)

    // 3. The stars, at the screen's full sharpness.

    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    gl.useProgram(stars.program)
    gl.uniform1f(stars.uniforms.uPx, px)
    gl.uniform1f(stars.uniforms.uStarSize, scene.starSize)
    gl.uniform1f(stars.uniforms.uMaxPoint, maxPointSize)
    gl.uniform1f(stars.uniforms.uTime, seconds)
    gl.uniform1f(stars.uniforms.uTwinkle, scene.twinkle)
    gl.uniform1f(stars.uniforms.uReveal, eased)
    gl.uniform1f(stars.uniforms.uBrightness, scene.starBrightness)
    gl.uniform2f(stars.uniforms.uHorizon, scene.horizonStart, scene.horizonEnd)
    gl.uniform2f(stars.uniforms.uOrigin, scene.origin.x, scene.origin.y)
    gl.uniform2f(stars.uniforms.uTrack, scene.trackLength, scene.coreAlong)
    gl.uniform1f(stars.uniforms.uRise, rise)
    gl.uniform3f(stars.uniforms.uDrift, seconds / scene.driftSeconds, 1 - 1 / scene.spread, scene.spread > 1 ? 1 / (scene.spread - 1) : 0)
    gl.uniform2f(stars.uniforms.uVanish, scene.vanish.x, scene.vanish.y)
    gl.uniform1f(stars.uniforms.uDeep, deep)
    gl.uniform1f(stars.uniforms.uClarity, clarity)
    gl.uniform1f(stars.uniforms.uHush, hush)
    if (performance.now() - moon.checkedAt > MOON_CHECK_SECONDS * 1000) findMoon(performance.now())
    gl.uniform3f(stars.uniforms.uMoon, moon.x, moon.y, moon.radius)
    // The Milky Way's stars read the clouds and dust they sit in (the strip is still on unit 1).
    gl.uniform1i(stars.uniforms.uGalaxy, 1)
    gl.uniform1f(stars.uniforms.uPeriod, scene.stripPeriod)
    gl.uniform4f(stars.uniforms.uFlow, flows[0], flows[1], flows[2], flows[3])
    gl.uniform3fv(stars.uniforms["uGuides[0]"], guidePulls)
    gl.uniform1f(stars.uniforms.uPull, still ? 0 : scene.pull)
    setGalaxy(stars.uniforms, galaxy)
    setView(stars.uniforms, view)
    drawStars(starBuffer, scene.starCount)

    gl.bindBuffer(gl.ARRAY_BUFFER, projectStarBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, projectStars, gl.DYNAMIC_DRAW)
    drawStars(projectStarBuffer, guides.length + 1)
    skyLink.publish()
  }

  const loop = (now: number) => {
    animationFrame = requestAnimationFrame(loop)
    const elapsed = now - lastTick
    if (reducedMotion.matches || isPaused()) {
      lastTick = now
      // Still repaint once if the project stars moved (a resize, say).
      if (skyLink.version !== seenLinkVersion) paint(0)
      return
    }
    if (elapsed < FRAME_INTERVAL) return
    lastTick = now
    const step = Math.min(elapsed, 100) / 1000
    skySeconds += step
    paint(step)

    // Watch how the device is coping once the sky has settled in. A frame is late if it
    // took well over its slot; a long gap is a hidden tab, not a slow device.
    if (scene.adaptive && sharpness > 0.5 && skySeconds > 3 && elapsed < 400) {
      watchedFrames += 1
      if (elapsed > 50) lateFrames += 1
      if (watchedFrames >= 60) {
        if (lateFrames > 36) {
          sharpness = Math.max(0.5, sharpness * 0.75)
          rebuild()
        }
        watchedFrames = 0
        lateFrames = 0
      }
    }
  }

  const handlePointerMove = (event: PointerEvent) => {
    if (event.pointerType === "touch") return
    pointer.targetX = (event.clientX / window.innerWidth) * 2 - 1
    pointer.targetY = (event.clientY / window.innerHeight) * 2 - 1
  }
  const handleTouchMove = (event: TouchEvent) => {
    const touch = event.touches[0]
    if (!touch) return
    pointer.targetX = (touch.clientX / window.innerWidth) * 2 - 1
    pointer.targetY = (touch.clientY / window.innerHeight) * 2 - 1
  }
  const handlePointerGone = () => {
    pointer.targetX = 0
    pointer.targetY = 0
  }
  const handleLost = (event: Event) => {
    event.preventDefault()
    lost = true
    onLost()
  }
  const handleMotionChange = () => paint(0)

  window.addEventListener("pointermove", handlePointerMove, { passive: true })
  window.addEventListener("touchmove", handleTouchMove, { passive: true })
  window.addEventListener("touchend", handlePointerGone, { passive: true })
  document.documentElement.addEventListener("pointerleave", handlePointerGone)
  canvas.addEventListener("webglcontextlost", handleLost)
  reducedMotion.addEventListener("change", handleMotionChange)
  const stopWatching = watchCanvasControls(frame, rebuild, skyControls)
  animationFrame = requestAnimationFrame(loop)
  skyLink.live = true
  document.documentElement.dataset.skyLive = "true"

  return () => {
    cancelAnimationFrame(animationFrame)
    stopWatching()
    window.removeEventListener("pointermove", handlePointerMove)
    window.removeEventListener("touchmove", handleTouchMove)
    window.removeEventListener("touchend", handlePointerGone)
    document.documentElement.removeEventListener("pointerleave", handlePointerGone)
    canvas.removeEventListener("webglcontextlost", handleLost)
    reducedMotion.removeEventListener("change", handleMotionChange)
    // Hand the project stars back to the page, at rest.
    skyLink.live = false
    delete document.documentElement.dataset.skyLive
    skyLink.offsets = skyLink.offsets.map(() => 0)
    skyLink.publish()
    if (!lost) {
      gl.deleteBuffer(triangle)
      gl.deleteBuffer(starBuffer)
      gl.deleteBuffer(projectStarBuffer)
      gl.deleteTexture(galaxyTexture)
      gl.deleteFramebuffer(framebuffer)
      gl.deleteTexture(skyTexture)
      gl.deleteFramebuffer(skyFramebuffer)
      gl.deleteProgram(bake.program)
      gl.deleteProgram(composite.program)
      gl.deleteProgram(finish.program)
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
 * It also draws the project stars that the page registers through `skyLink`,
 * so they sit in the sky instead of on top of it.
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
