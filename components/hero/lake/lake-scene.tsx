"use client"

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react"
import { LAKE_TIMES, startLake } from "./lake-engine"

type LakeSceneProps = {
  /** The night sky layer. It sits behind the mountains and shows as the scene turns to night. */
  sky: ReactNode
  /** True while a panel or project sheet covers the scene; the water holds still. */
  paused?: boolean
}

const image = (file: string): CSSProperties => ({ backgroundImage: `url("/lake/${file}")` })

// The living lake, back to front: the painting (with live water drawn over the lake),
// the night sky, the sun, then two strips of drifting cloud. A skyline mask keeps the
// sky, sun and clouds behind the mountains. lake-engine.ts runs the clock and the water.
export function LakeScene({ sky, paused = false }: LakeSceneProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const pausedRef = useRef(paused)

  useEffect(() => {
    pausedRef.current = paused
  }, [paused])

  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    return startLake(root, () => pausedRef.current)
  }, [])

  return (
    <div ref={rootRef} className="lake-scene" aria-hidden="true">
      <div className="lake-stage" data-lake-stage>
        {LAKE_TIMES.map((time) => (
          <div key={time} className="lake-plate" data-lake-plate={time} style={image(`plate-${time}-s.webp`)} />
        ))}
        <canvas className="lake-water" data-lake-water />
      </div>

      <div className="lake-stars lake-behind-skyline">{sky}</div>

      <div className="lake-behind-skyline">
        <div className="lake-stage" data-lake-stage>
          <div className="lake-sun" data-lake-sun>
            <i className="lake-sun-halo" />
            <i className="lake-sun-disc" />
          </div>
          {(["far", "near"] as const).map((strip) => (
            <div key={strip} className={`lake-strip lake-strip-${strip}`}>
              {/* Two copies side by side, sliding one strip-width for ever, so there is no seam. */}
              <div className="lake-track">
                {[0, 1].map((copy) => (
                  <div key={copy} className="lake-copy">
                    {LAKE_TIMES.map((time) => (
                      <div key={time} className={`lake-cloud lake-cloud-${time}`} style={image(`clouds-${strip}-${time}.webp`)} />
                    ))}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
