"use client"

import { LakeScene } from "./lake/lake-scene"
import { LandscapeLayers } from "./landscape-layers"
import { MoonSystem } from "./moon/moon-system"
import { NightSky } from "./sky/night-sky"

type HeroSceneProps = {
  /** True while a panel or project sheet covers the scene; the sky holds still. */
  eventsPaused?: boolean
  /** Show the private moon and coast panel (used on the hidden /tides page). */
  coastPanel?: boolean
  /** "lake" is the living lake that follows the time of day; "night" is the original night scene. */
  scene?: "night" | "lake"
}

// Kept deliberately calm: one sky layer (stars, the Milky Way, a rare shooting
// star) and the horizon glow. The earlier layers (the cloud Milky Way, sky-event
// facts, flow fields, the dark-universe object, the seasonal constellation,
// sparkles) still live in ./events and ./sky and can be added back here one at a time.
export function HeroScene({ eventsPaused = false, coastPanel = false, scene = "night" }: HeroSceneProps) {
  return (
    <>
      {scene === "lake" ? (
        // The lake owns its own backdrop and places the night sky behind its mountains.
        <div className="hero-frame hero-frame-lake fixed overflow-hidden">
          <LakeScene paused={eventsPaused} sky={<NightSky paused={eventsPaused} />} />
        </div>
      ) : (
        <div className="hero-frame fixed overflow-hidden">
          <div className="hero-sky-background" />
          <NightSky paused={eventsPaused} />
          <div className="hero-horizon-glow" />
          <LandscapeLayers />
        </div>
      )}

      <div className="hero-moon-layer fixed overflow-visible">
        <MoonSystem coastPanel={coastPanel} />
      </div>

      <div className="hero-border-frame fixed inset-0 pointer-events-none" aria-hidden="true" />
    </>
  )
}
