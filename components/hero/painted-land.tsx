"use client"

import { useEffect, useRef } from "react"

// One seamless painted landscape (mountains, mist, lake, shore) with a
// transparent sky, so the live NightSky shows through above the skyline.
// Replaces the stacked PNG layers in ./landscape-layers (kept, unmounted).
//
// A small WebGL canvas draws the same painting on top of the <img> and adds
// the motion: the lake (public/land/land-a-water.png) sways gently, and a soft
// band of mist drifts along the far shore. Without WebGL, or with reduced
// motion, the still <img> stays. Controls: --land-* in app/styles/hero-land.css.

const IMAGE_ASPECT = 5504 / 3072
const MIST_Y = 0.565 // the far waterline, as a fraction of the painting's height

const VERTEX = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`

const FRAGMENT = `
precision mediump float;
uniform sampler2D uLand;
uniform sampler2D uWater;
uniform vec2 uCanvas;     // canvas size in px
uniform vec4 uFit;        // painting offset (xy) and size (zw) in canvas px
uniform float uTime;
uniform float uWaves;
uniform float uMist;
uniform float uMistY;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}

void main() {
  vec2 px = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y);
  vec2 uv = (px - uFit.xy) / uFit.zw;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) { gl_FragColor = vec4(0.0); return; }

  float water = texture2D(uWater, uv).r;
  // Nearer water (lower on screen) moves more, like a perspective plane.
  float depth = clamp((uv.y - uMistY) / (1.0 - uMistY), 0.0, 1.0);
  float near = 0.15 + depth * depth;
  float sway = sin(uv.y * 220.0 / (0.25 + depth) - uTime * 0.9) * 0.6
             + sin(uv.y * 90.0 / (0.25 + depth) + uv.x * 6.0 - uTime * 0.55) * 0.4
             + (fbm(vec2(uv.x * 3.0, uv.y * 40.0 / (0.3 + depth)) + uTime * 0.05) - 0.5);
  vec2 offset = vec2(sway * 0.0016, sway * 0.0007) * near * uWaves * water;
  vec4 color = texture2D(uLand, uv + offset);
  // Keep the shore crisp: only take the swayed sample where it is also water.
  if (texture2D(uWater, uv + offset).r < 0.5) color = mix(texture2D(uLand, uv), color, water);

  // Drifting mist: a soft band along the far waterline, lit by the valley glow.
  float band = exp(-pow((uv.y - uMistY) / 0.045, 2.0));
  float wisps = fbm(vec2(uv.x * 4.0 - uTime * 0.012, uv.y * 18.0 + uTime * 0.004))
              * fbm(vec2(uv.x * 9.0 + uTime * 0.02, uv.y * 30.0));
  float glow = exp(-pow((uv.x - 0.5) / 0.28, 2.0));
  vec3 mistColor = mix(vec3(0.62, 0.62, 0.82), vec3(0.86, 0.72, 0.92), glow);
  float mist = band * smoothstep(0.08, 0.45, wisps) * uMist * color.a;
  color.rgb = mix(color.rgb, mistColor, mist * 0.55);

  gl_FragColor = vec4(color.rgb * color.a, color.a);
}
`

function readNumber(styles: CSSStyleDeclaration, name: string, fallback: number) {
  const value = parseFloat(styles.getPropertyValue(name))
  return Number.isFinite(value) ? value : fallback
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = reject
    image.src = src
  })
}

export function PaintedLand() {
  const boxRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const imageRef = useRef<HTMLImageElement>(null)

  useEffect(() => {
    const box = boxRef.current
    const canvas = canvasRef.current
    const still = imageRef.current
    if (!box || !canvas || !still) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return

    const gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false })
    if (!gl) return

    let disposed = false
    let frame = 0
    let scale = 1
    let draw: ((now: number) => void) | null = null

    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      return shader
    }
    const program = gl.createProgram()!
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX))
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT))
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return
    gl.useProgram(program)

    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    const aPos = gl.getAttribLocation(program, "aPos")
    gl.enableVertexAttribArray(aPos)
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)

    const uniform = (name: string) => gl.getUniformLocation(program, name)
    const u = {
      canvas: uniform("uCanvas"), fit: uniform("uFit"), time: uniform("uTime"),
      waves: uniform("uWaves"), mist: uniform("uMist"), mistY: uniform("uMistY"),
    }

    const texture = (unit: number, image: HTMLImageElement) => {
      const tex = gl.createTexture()
      gl.activeTexture(gl.TEXTURE0 + unit)
      gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    }

    const resize = () => {
      const rect = box.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2) * scale
      canvas.width = Math.max(1, Math.round(rect.width * dpr))
      canvas.height = Math.max(1, Math.round(rect.height * dpr))
      const styles = getComputedStyle(box)
      const focusX = readNumber(styles, "--land-focus-x", 50) / 100
      // object-fit: cover, anchored to the bottom, same as the still <img>.
      const fit = Math.max(canvas.width / IMAGE_ASPECT, canvas.height)
      const w = fit * IMAGE_ASPECT
      const h = fit
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.uniform2f(u.canvas, canvas.width, canvas.height)
      gl.uniform4f(u.fit, (canvas.width - w) * focusX, canvas.height - h, w, h)
    }

    const start = async () => {
      try {
        const [land, water] = await Promise.all([
          loadImage(still.currentSrc || still.src),
          loadImage("/land/land-a-water.png"),
        ])
        if (disposed) return
        texture(0, land)
        texture(1, water)
        gl.uniform1i(uniform("uLand"), 0)
        gl.uniform1i(uniform("uWater"), 1)
        resize()
        box.classList.add("is-live")

        let last = performance.now()
        let slow = 0
        draw = (now: number) => {
          frame = requestAnimationFrame(draw!)
          const dt = now - last
          last = now
          // Drop the resolution once if frames keep running slow.
          slow = dt > 40 && dt < 500 ? slow + 1 : Math.max(0, slow - 1)
          if (slow > 45 && scale > 0.6) { scale = 0.6; slow = 0; resize() }
          const styles = getComputedStyle(box)
          const speed = readNumber(styles, "--land-motion-speed", 1)
          gl.uniform1f(u.time, (now / 1000) * speed)
          gl.uniform1f(u.waves, readNumber(styles, "--land-water-waves", 1))
          gl.uniform1f(u.mist, readNumber(styles, "--land-mist", 1))
          gl.uniform1f(u.mistY, MIST_Y)
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
        }
        frame = requestAnimationFrame(draw)
      } catch {
        // Keep the still image.
      }
    }

    const onVisibility = () => {
      cancelAnimationFrame(frame)
      if (!document.hidden && draw) frame = requestAnimationFrame(draw)
    }

    const observer = new ResizeObserver(resize)
    observer.observe(box)
    document.addEventListener("visibilitychange", onVisibility)
    start()

    return () => {
      disposed = true
      cancelAnimationFrame(frame)
      observer.disconnect()
      document.removeEventListener("visibilitychange", onVisibility)
      box.classList.remove("is-live")
    }
  }, [])

  return (
    <div className="hero-camera painted-land" aria-hidden="true">
      <div ref={boxRef} className="painted-land-box">
        <picture>
          <source media="(max-width: 760px)" srcSet="/land/land-a-m.webp" />
          <img ref={imageRef} className="painted-land-image" src="/land/land-a.webp" alt="" draggable={false} />
        </picture>
        <canvas ref={canvasRef} className="painted-land-canvas" />
      </div>
    </div>
  )
}
