// A small bridge between the project stars on the page (components/constellation.tsx)
// and the sky that draws them (night-sky.tsx).
//
// The constellation says where its stars rest. The sky draws a real star at each spot,
// moves it with everything else, and reports back how far each one has moved so the
// labels and lines can follow. Neither side imports the other.

export type GuideStar = {
  /** Resting position in the viewport, CSS pixels. */
  x: number
  y: number
  /** A faint star without a glint (the "coming soon" one). */
  dim?: boolean
}

type Listener = () => void

const listeners = new Set<Listener>()

export const skyLink = {
  stars: [] as GuideStar[],
  /** Bumped whenever `stars` changes, so the sky knows to re-read them. */
  version: 0,
  /** Index of the star under the pointer or keyboard focus, or -1. */
  hovered: -1,
  /** True while the WebGL sky is drawing the stars itself. */
  live: false,
  /** Each star's current x, y shift from its resting place, CSS pixels. */
  offsets: [] as number[],

  setStars(stars: GuideStar[]) {
    skyLink.stars = stars
    skyLink.version += 1
  },

  /** Called by the sky after each frame it draws. */
  publish() {
    listeners.forEach((listener) => listener())
  },

  subscribe(listener: Listener) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
}
