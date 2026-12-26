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
- `landscape-layers.tsx`: PNG layer order, mist placement, and foreground composition.
- `canvas-utils.ts`: deterministic canvas and CSS-control helpers shared by renderers.

## The Sky Layer

`NightSky` draws everything above the horizon on one transparent canvas:

- `night-sky-shaders.ts` paints the Milky Way's clouds, dust and star grain once into a
  texture. Each frame it draws the galaxy's soft light into a picture a little coarser than
  the screen, lays that onto the screen with the grain added pixel for pixel, and then draws
  every star at the screen's full sharpness (up to 3x on phones): a tight core, a faint halo
  that reaches further the brighter the star, colour by temperature, and a fine glint on the
  few brightest.
- `night-sky-stars.ts` builds the star catalogue: mostly faint stars, a few bright ones, and
  the many faint, distant stars the Milky Way itself is made of. Those sit at fixed depths
  through the galaxy, bunch where its star clouds are, and sink behind its dust lanes, so the
  band reads as stars in depth instead of a picture. Stars pass behind the moon.
- Movement: the star field is a true volume and you are travelling through it, towards the
  galaxy's core. Every star moves at the one speed, the viewer's, so nothing wanders by itself:
  each appears small and faint far ahead, spreads from the core with real perspective (slowly
  while far, faster as it nears), and leaves past the edge of the view. The galaxy's shape
  stays put while it flows up through itself as four slices at different depths (far clouds,
  nearer clouds, dust, foreground wisps), each at its own pace.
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

## Styles And Manual Controls

- `app/styles/hero-sky-controls.css`: stars, Milky Way, flow, and sky-event controls.
- `app/styles/hero-moon-controls.css`: moon rendering and coast-panel controls.
- `app/styles/hero-landscape-controls.css`: mist, character, horizon, and parallax controls.
- `app/styles/hero-controls.css`: shared frame geometry only.
- `app/styles/hero-sky.css`: sky, Milky Way, event, and flow presentation.
- `app/styles/hero-moon.css`: moon and coast-panel presentation.
- `app/styles/hero-effects.css`: atmosphere, landscape, keyframes, and reduced motion.

The style files are imported in cascade order by `app/layout.tsx`. Keep that order stable.

## Parallel Worktrees

Assign one domain directory and its matching control/style file to each worktree. Avoid
editing `hero-scene.tsx`, `hero-controls.css`, or `app/layout.tsx` inside specialist
branches unless the task explicitly changes composition. The integration branch owns
layer order, shared controls, and final visual QA.

Every specialist branch should run TypeScript, lint, a production build, and desktop/
mobile visual checks before handoff.
