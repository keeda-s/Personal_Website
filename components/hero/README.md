# Hero Architecture

`HeroScene` is the composition boundary for the first-screen experience. The public
`StarryBackground` export remains as a compatibility wrapper for `app/page.tsx`.

## Ownership

- `hero-scene.tsx`: layer order and cross-system composition only.
- `sky/`: the live sky (`night-sky.tsx`, one WebGL canvas for stars and the Milky Way), plus
  the earlier star canvas, cloud Milky Way, flow fields, and monthly constellation (not mounted).
- `events/`: dynamic facts, dark-universe object, satellite, and launch events.
- `moon/`: lunar model, coast-data cards, moon rendering, and panel orchestration.
- `character/`: reserved for the new character (the Rive version was removed).
- `lake/`: the living lake scene used on the home page (see "The Lake Scene" below).
- `landscape-layers.tsx`: PNG layer order, mist placement, and foreground composition. Used by the
  original night scene, which `/tides` still shows.
- `canvas-utils.ts`: deterministic canvas and CSS-control helpers shared by renderers.

## The Sky Layer

`NightSky` draws everything above the horizon on one transparent canvas:

- `night-sky-shaders.ts` paints the Milky Way's clouds, dust and star grain once into a
  texture. Each frame it draws the galaxy's soft light into a picture a little coarser than
  the screen, lays that onto the screen with the grain added pixel for pixel, and then draws
  every star at the screen's full sharpness (up to 3x on phones): a tight core, a faint halo
  that reaches further the brighter the star, colour by temperature, and a fine glint on the
  few brightest.
- `night-sky-stars.ts` builds the star catalogue: mostly faint stars, a few bright ones, and a
  denser stream along the galaxy. Every star has a depth from far to near.
- Movement: the star field is a true volume and you are travelling through it, towards the
  galaxy's core. Each star appears small and faint far ahead, spreads from the core with real
  perspective (slowly while far, faster as it nears), grows and brightens, and leaves past the
  edge of the view. A gentle rise up the galaxy is kept on top. The galaxy's shape stays put
  while it flows up through itself as four slices at different depths (far clouds, nearer
  clouds, dust, foreground wisps), each at its own pace, so they slide over one another and
  the knots of light keep changing.
  The view also follows the pointer or a dragging finger, shifting near things further.
- Time: the night keeps deepening for about three minutes. A fainter tier of stars comes out,
  the galaxy's glow widens, and one faint far galaxy shows itself. Slow swells, minutes long
  and never in step, change how clear the air is and how bright and warm the galaxy is.
- Hovering a project star hushes the rest of the sky slightly.
- `sky-link.ts` joins the sky to the project stars in `components/constellation.tsx`. The
  constellation says where its stars rest; the sky draws them as real stars that hold their
  place in the deep sky while the rest streams past, bending round them and catching their
  light. It reports each one's small float back, so labels, hit areas and lines follow.
- The sky only adds light to what is behind it, so the backdrop (`.hero-sky-background` today,
  a video loop later) can change without touching it.
- If a device keeps dropping frames, the sky lowers its own sharpness a step at a time
  (`--sky-adaptive-sharpness`), never below one pixel per CSS pixel.
- It runs at about 30fps, holds still while a panel is open or reduced motion is on, and falls
  back to `StarFieldCanvas` (with the page drawing its own project stars) if WebGL is missing.

Tune it with the `--sky-*` controls at the top of `app/styles/hero-sky-controls.css`. Edits
show up live; phones have their own overrides at the bottom of that file.

## The Lake Scene

`HeroScene` takes `scene="lake"` (the home page) or `scene="night"` (the original, on `/tides`).
The lake follows the visitor's local time through four paintings: night, dawn, day and dusk.

- `lake/lake-scene.tsx` is the markup, back to front: the painting with live water drawn over
  the lake, the night sky (`NightSky`, passed in), the sun, then two strips of drifting cloud.
  One skyline mask (`public/lake/sky-mask.png`) keeps the sky, sun and clouds behind the mountains.
- `lake/lake-engine.ts` runs the clock, the sun's path and the WebGL water. The page opens on the
  time of day it showed last visit and lets time pass until it reaches now. The pointer leaves
  rings on the water. Without WebGL the still paintings show instead.
- `lake/lake-shaders.ts` is the water: slow waves and rings on a flat plane seen in perspective.
- While mounted it sets `html[data-lake]` and a few colour variables, so lettering turns from
  white on a dark sky to deep ink on a bright one, and the project stars show their own light
  by day when the night sky has faded out. Those rules are at the end of `hero-lake.css`.
- Add `?time=dawn`, `?time=day`, `?time=dusk` or `?time=night` to the address to hold one time of day.
- The paintings live in `public/lake/`. To swap the art, replace the `plate-*` files (and the two
  masks if the skyline or shoreline moves). The dusk painting must have no sun in it.

Tune it with the `--lake-*` controls at the top of `app/styles/hero-lake.css`.

## Styles And Manual Controls

- `app/styles/hero-sky-controls.css`: stars, Milky Way, flow, and sky-event controls.
- `app/styles/hero-moon-controls.css`: moon rendering and coast-panel controls.
- `app/styles/hero-landscape-controls.css`: mist, character, horizon, and parallax controls.
- `app/styles/hero-controls.css`: shared frame geometry only.
- `app/styles/hero-sky.css`: sky, Milky Way, event, and flow presentation.
- `app/styles/hero-moon.css`: moon and coast-panel presentation.
- `app/styles/hero-effects.css`: atmosphere, landscape, keyframes, and reduced motion.
- `app/styles/hero-lake.css`: the lake scene's controls, layers, and the page colours over it.

The style files are imported in cascade order by `app/layout.tsx`. Keep that order stable.

## Parallel Worktrees

Assign one domain directory and its matching control/style file to each worktree. Avoid
editing `hero-scene.tsx`, `hero-controls.css`, or `app/layout.tsx` inside specialist
branches unless the task explicitly changes composition. The integration branch owns
layer order, shared controls, and final visual QA.

Every specialist branch should run TypeScript, lint, a production build, and desktop/
mobile visual checks before handoff.
