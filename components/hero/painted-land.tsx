"use client"

import { useEffect, useState } from "react"

// One seamless painted landscape (mountains, mist, lake, shore) with a
// transparent sky, so the live NightSky shows through above the skyline.
// Replaces the stacked PNG layers in ./landscape-layers (kept, unmounted).
// While keeda picks a style, ?land=a|b|c switches between the candidates.
const OPTIONS = ["a", "b", "c"] as const
type LandOption = (typeof OPTIONS)[number]
const DEFAULT_OPTION: LandOption = "b"

export function PaintedLand() {
  const [option, setOption] = useState<LandOption>(DEFAULT_OPTION)

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("land")
    if (requested && (OPTIONS as readonly string[]).includes(requested)) {
      setOption(requested as LandOption)
    }
  }, [])

  return (
    <div className="hero-camera painted-land" aria-hidden="true">
      <picture>
        <source media="(max-width: 760px)" srcSet={`/land/land-${option}-s.webp`} />
        <img className="painted-land-image hero-layer" src={`/land/land-${option}.webp`} alt="" draggable={false} />
      </picture>
    </div>
  )
}
