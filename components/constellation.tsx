"use client"

import type { CSSProperties } from "react"
import { motion } from "framer-motion"
import { projects, upcomingStar, type Project } from "@/lib/projects"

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

/** Faint lines joining the stars. Solid between projects, dashed to the one still forming. */
function ConstellationLines({ mobile }: { mobile: boolean }) {
  const point = (star: Project["star"]) => (mobile ? `${star.mobileX} ${star.mobileY}` : `${star.x} ${star.y}`)
  const solid = projects.map((project, index) => `${index === 0 ? "M" : "L"}${point(project.star)}`).join(" ")
  const first = projects[0]
  const last = projects[projects.length - 1]
  const dashed = `M${point(first.star)} L${point(upcomingStar.star)} L${point(last.star)}`

  return (
    <motion.svg
      aria-hidden="true"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className={`pointer-events-none absolute inset-0 h-full w-full ${mobile ? "md:hidden" : "hidden md:block"}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ delay: 2.4, duration: 2 }}
    >
      <path d={solid} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      <path
        d={dashed}
        fill="none"
        stroke="rgba(255,255,255,0.1)"
        strokeWidth="1"
        strokeDasharray="2 7"
        vectorEffect="non-scaling-stroke"
      />
    </motion.svg>
  )
}

export const Constellation = ({ onStarClick }: ConstellationProps) => {
  return (
    <div className="relative h-full w-full">
      <ConstellationLines mobile={false} />
      <ConstellationLines mobile />

      {projects.map((project, index) => (
        <motion.button
          key={project.slug}
          data-skeleton-interest={project.name}
          onClick={() => onStarClick(project)}
          aria-label={`${project.name}: ${project.tagline}`}
          style={starStyle(project.star)}
          className={`project-star group ${starPosition} flex w-40 cursor-pointer flex-col items-center gap-2 md:w-64 md:gap-2.5`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1 + index * 0.45, duration: 1.4, ease: "easeOut" }}
        >
          <span className="relative grid size-11 place-items-center" aria-hidden="true">
            <span className="project-star-halo" style={{ animationDelay: `${-2.5 * index}s` }} />
            <span className="project-star-glint project-star-glint-h" />
            <span className="project-star-glint project-star-glint-v" />
            <span className="size-1.5 rounded-full bg-white shadow-[0_0_12px_3px_rgba(225,232,255,0.95)]" />
          </span>
          <span className="glass-label whitespace-nowrap px-[18px] pb-1.5 pt-[7px] text-lg md:px-5 md:text-xl">
            {project.name}
          </span>
          <span className="project-star-tagline hidden max-w-[230px] text-center text-[13px] leading-normal md:block">
            {project.tagline}
          </span>
        </motion.button>
      ))}

      {/* The next project: a dim star that only names itself on hover or focus */}
      <motion.div
        tabIndex={0}
        style={starStyle(upcomingStar.star)}
        className={`project-star group ${starPosition} flex w-64 flex-col items-center gap-1.5 focus-visible:outline-none`}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1 + projects.length * 0.45, duration: 1.6 }}
      >
        <span className="relative grid size-11 place-items-center" aria-hidden="true">
          <span className="project-star-halo project-star-halo-dim" style={{ animationDelay: "-4s" }} />
          <span className="size-1 rounded-full bg-white/80" />
        </span>
        <span className="project-star-tagline text-base tracking-[0.08em]" style={{ fontFamily: "var(--font-playfair)" }}>
          {upcomingStar.tagline}
        </span>
      </motion.div>
    </div>
  )
}
