"use client"

import { useEffect, useRef } from "react"
import { motion } from "framer-motion"
import { ArrowUpRight, X } from "lucide-react"
import { projects, type Project, type ProjectStatus } from "@/lib/projects"
import { ProjectStats } from "./project-stats"

interface ProjectSheetProps {
  project: Project
  onClose: () => void
  onOpenProject: (project: Project) => void
}

const statusDot: Record<ProjectStatus, string> = {
  Live: "bg-emerald-300 shadow-[0_0_10px_#6ee7b7]",
  "In development": "bg-amber-200 shadow-[0_0_10px_#fde68a]",
  "Coming soon": "bg-white/60",
}

/**
 * One pane of glass for a project. It slides in from the side on desktop and
 * up from the bottom on phones, so the scene stays visible behind it.
 * Every scene uses this same sheet.
 */
export function ProjectSheet({ project, onClose, onOpenProject }: ProjectSheetProps) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  // Move keyboard focus into the sheet when it opens or changes project.
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true })
  }, [project.slug])

  const next = projects.length > 1 ? projects[(projects.indexOf(project) + 1) % projects.length] : null

  return (
    <motion.div
      className="fixed inset-0 z-[70]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.4 }}
      onClick={onClose}
    >
      <motion.aside
        key={project.slug}
        role="dialog"
        aria-modal="true"
        aria-label={project.name}
        onClick={(event) => event.stopPropagation()}
        className="glass-sheet absolute inset-x-2.5 bottom-2.5 flex max-h-[82dvh] flex-col overflow-y-auto rounded-[30px] px-7 pb-7 pt-12 text-white md:inset-x-auto md:bottom-5 md:right-5 md:top-5 md:max-h-none md:w-[460px] md:rounded-[28px] md:px-10 md:pb-8 md:pt-10"
        initial={{ opacity: 0, x: 0, y: 28 }}
        animate={{ opacity: 1, x: 0, y: 0 }}
        exit={{ opacity: 0, y: 28 }}
        transition={{ duration: 0.7, ease: [0.2, 0.7, 0.2, 1] }}
      >
        <button
          ref={closeRef}
          onClick={onClose}
          aria-label="Close"
          className="absolute right-4 top-4 grid size-11 place-items-center text-white/80 transition-colors hover:text-white"
        >
          <X size={18} strokeWidth={1.25} />
        </button>

        <p className="flex items-center gap-2.5 text-[11.5px] uppercase tracking-[0.2em] text-white/80">
          <span className={`size-1.5 rounded-full ${statusDot[project.status]}`} aria-hidden="true" />
          {project.status}
        </p>
        <h2
          className="mt-5 text-5xl leading-none tracking-[0.02em] md:text-6xl"
          style={{ fontFamily: "var(--font-playfair)" }}
        >
          {project.name}
        </h2>
        <p className="mt-4 text-lg font-light leading-normal text-white/90">{project.tagline}</p>

        <div className="my-7 h-px shrink-0 bg-gradient-to-r from-white/30 to-transparent" aria-hidden="true" />

        <p className="text-[14.5px] font-light leading-[1.75] text-white/80">{project.about}</p>

        {project.stats ? <ProjectStats source={project.stats} /> : null}

        <p className="mt-7 text-[12.5px] leading-relaxed tracking-[0.04em] text-white/70">
          {project.technologies.join(" · ")}
        </p>

        <div className="mt-auto flex flex-wrap items-center justify-between gap-4 pt-8">
          {project.links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className="glass-label flex min-h-[46px] items-center gap-3 px-[22px] glass-label-plain text-[13.5px] tracking-[0.04em] text-white"
            >
              {link.label}
              <ArrowUpRight size={14} strokeWidth={1.25} />
            </a>
          ))}
          {next ? (
            <button
              onClick={() => onOpenProject(next)}
              className="ml-auto min-h-11 text-[12.5px] tracking-[0.08em] text-white/75 transition-colors hover:text-white"
            >
              Next · {next.name}
            </button>
          ) : null}
        </div>
      </motion.aside>
    </motion.div>
  )
}
