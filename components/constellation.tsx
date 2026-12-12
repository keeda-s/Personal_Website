"use client"

import { useEffect, useRef, type CSSProperties } from "react"
import { motion } from "framer-motion"
import { projects, upcomingStar, type Project } from "@/lib/projects"
import { skyLink } from "@/components/hero/sky/sky-link"

interface ConstellationProps {
  onStarClick: (project: Project) => void
}

function starStyle(star: Project["star"]): CSSProperties {
  return {
    "--x": `${star.x}%`,
    "--y": `${star.y}%`,
    "--mx": `${star.mobileX}%`,
    "--my": `${star.mobileY}%`,
  } as CSSProperties
}

// The star's core sits exactly on the point; the label hangs below it.
const starPosition =
  "absolute left-[var(--mx)] top-[var(--my)] -translate-x-1/2 -translate-y-[22px] md:left-[var(--x)] md:top-[var(--y)]"

// Every star in the constellation, in order: the projects, then the one still forming.
const constellationStars = [...projects.map((project) => project.star), upcomingStar.star]
const upcomingIndex = projects.length

/** Keeps a label this far inside the screen edge when its star drifts, in pixels. */
const EDGE_GAP = 30

const hoverHandlers = (index: number) => {
  const enter = () => {
    skyLink.hovered = index
  }
  const leave = () => {
    if (skyLink.hovered === index) skyLink.hovered = -1
  }
  return { onPointerEnter: enter, onPointerLeave: leave, onFocus: enter, onBlur: leave }
}

export const Constellation = ({ onStarClick }: ConstellationProps) => {
  const rootRef = useRef<HTMLDivElement>(null)

  // The sky draws each star's light and moves it with the rest of the stars. This
  // tells the sky where the stars rest, then keeps the labels, hit areas and joining
  // lines on top of wherever the sky has carried them. Without the WebGL sky the
  // stars simply stay at rest and draw their own light.
  useEffect(() => {
    const root = rootRef.current
    if (!root) return

    const anchors = Array.from(root.querySelectorAll<HTMLElement>("[data-sky-anchor]"))
    const solidLine = root.querySelector<SVGPathElement>('[data-sky-line="solid"]')
    const dashedLine = root.querySelector<SVGPathElement>('[data-sky-line="dashed"]')
    const wide = window.matchMedia("(min-width: 768px)")
    let rest: Array<{ x: number; y: number }> = []
    let limits: Array<{ min: number; max: number }> = []

    const follow = () => {
      const snap = window.devicePixelRatio || 1
      const points = rest.map((point, index) => ({
        x: point.x + (skyLink.offsets[index * 2] ?? 0),
        y: point.y + (skyLink.offsets[index * 2 + 1] ?? 0),
      }))

      anchors.forEach((anchor, index) => {
        const point = points[index]
        if (!point) return
        const dx = Math.min(limits[index].max, Math.max(limits[index].min, point.x - rest[index].x))
        const dy = point.y - rest[index].y
        // Whole device pixels keep the label text crisp while it drifts.
        anchor.style.transform = `translate3d(${Math.round(dx * snap) / snap}px, ${Math.round(dy * snap) / snap}px, 0)`
      })

      const at = (index: number) => `${points[index].x.toFixed(1)} ${points[index].y.toFixed(1)}`
      solidLine?.setAttribute("d", projects.map((_, index) => `${index === 0 ? "M" : "L"}${at(index)}`).join(" "))
      dashedLine?.setAttribute("d", `M${at(0)} L${at(upcomingIndex)} L${at(projects.length - 1)}`)
    }

    const measure = () => {
      const area = root.getBoundingClientRect()
      rest = constellationStars.map((star) => ({
        x: (area.width * (wide.matches ? star.x : star.mobileX)) / 100,
        y: (area.height * (wide.matches ? star.y : star.mobileY)) / 100,
      }))
      limits = anchors.map((anchor, index) => {
        const label = anchor.querySelector<HTMLElement>(".glass-text")
        const half = (label?.offsetWidth ?? 0) / 2
        const centre = area.left + rest[index].x
        return {
          min: Math.min(0, EDGE_GAP + half - centre),
          max: Math.max(0, window.innerWidth - EDGE_GAP - half - centre),
        }
      })
      skyLink.setStars(
        rest.map((point, index) => ({
          x: area.left + point.x,
          y: area.top + point.y,
          dim: index === upcomingIndex,
        })),
      )
      follow()
    }

    measure()
    const resizeObserver = new ResizeObserver(measure)
    resizeObserver.observe(root)
    wide.addEventListener("change", measure)
    const stopFollowing = skyLink.subscribe(follow)

    return () => {
      resizeObserver.disconnect()
      wide.removeEventListener("change", measure)
      stopFollowing()
      skyLink.hovered = -1
      skyLink.setStars([])
    }
  }, [])

  return (
    <div ref={rootRef} data-constellation className="relative h-full w-full">
      {/* Faint lines joining the stars. Solid between projects, dashed to the one still forming. */}
      <motion.svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 2.4, duration: 2 }}
      >
        <path data-sky-line="solid" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="1" />
        <path data-sky-line="dashed" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="1" strokeDasharray="2 7" />
      </motion.svg>

      {projects.map((project, index) => (
        <div key={project.slug} data-sky-anchor style={starStyle(project.star)} className={starPosition}>
          <motion.button
            data-skeleton-interest={project.name}
            onClick={() => onStarClick(project)}
            aria-label={`${project.name}: ${project.tagline}`}
            className="project-star group flex w-40 cursor-pointer flex-col items-center gap-2 md:w-64 md:gap-2.5"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 1.5 + index * 0.45, duration: 1.4, ease: "easeOut" }}
            {...hoverHandlers(index)}
          >
            {/* The star's own light. Hidden while the sky draws it (html[data-sky-live]). */}
            <span className="relative grid size-11 place-items-center" aria-hidden="true">
              <span className="project-star-halo" style={{ animationDelay: `${-2.5 * index}s` }} />
              <span className="project-star-glint project-star-glint-h" />
              <span className="project-star-glint project-star-glint-v" />
              <span className="project-star-core size-1.5 rounded-full bg-white shadow-[0_0_12px_3px_rgba(225,232,255,0.95)]" />
            </span>
            <span className="glass-text whitespace-nowrap pb-1 text-[21px] leading-tight md:text-[25px]">
              {project.name}
            </span>
            <span className="project-star-tagline hidden max-w-[230px] text-center text-[13px] leading-normal md:block">
              {project.tagline}
            </span>
          </motion.button>
        </div>
      ))}

      {/* The next project: a dim star that only names itself on hover or focus */}
      <div data-sky-anchor style={starStyle(upcomingStar.star)} className={starPosition}>
        <motion.div
          tabIndex={0}
          className="project-star group flex w-64 flex-col items-center gap-1.5 focus-visible:outline-none"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.5 + projects.length * 0.45, duration: 1.6 }}
          {...hoverHandlers(upcomingIndex)}
        >
          <span className="relative grid size-11 place-items-center" aria-hidden="true">
            <span className="project-star-halo project-star-halo-dim" style={{ animationDelay: "-4s" }} />
            <span className="project-star-core size-1 rounded-full bg-white/80" />
          </span>
          <span className="project-star-tagline text-base tracking-[0.08em]" style={{ fontFamily: "var(--font-playfair)" }}>
            {upcomingStar.tagline}
          </span>
        </motion.div>
      </div>
    </div>
  )
}
