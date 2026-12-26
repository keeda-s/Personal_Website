# Sky events and the daily scout

The island's sky shows a few things worth knowing about, live: tonight's meteor shower streaks across it,
and hovering it shows a short blurb. A scout agent picks those things once a day and writes them to one file.

```
scout agent (daily)  ──writes──▶  public/island/sky-events.json  ──read by──▶  public/island/sky-events.js  ──▶  the scene
     reads BRIEF.md                    (the contract)                         (coded effects + hover blurb)
```

The JSON file is the contract. Any agent (this repo's scheduled one, or one in a separate agent fleet) can write it,
and either version of the island (painted or 3D) can read it.

## The file: `public/island/sky-events.json`

```json
{
  "version": 1,
  "updated": "2026-12-14T12:30:00Z",
  "by": "scout",
  "location": { "name": "Perth", "lat": -31.95, "lon": 115.86, "tz": "Australia/Perth" },
  "events": [
    {
      "id": "geminids-2026",              // unique, stable across runs
      "kind": "meteor-shower",            // decides the look (see below)
      "title": "Geminids peak tonight",   // 2 to 5 words
      "blurb": "One or two short sentences.",
      "when": "Tonight, 11 pm to dawn",   // short, Perth time
      "start": "2026-12-13T10:00:00Z",    // shown from (UTC)
      "end":   "2026-12-15T22:00:00Z",    // shown until (UTC)
      "peak":  "2026-12-14T14:00:00Z",    // optional: strongest moment
      "strength": 0.8,                    // optional 0..1: how big a deal it is
      "scene": { "radiant": [0.84, 0.1] },// optional, kind-specific placement in the sky (0..1, top-left origin)
      "source": "https://..."             // where the facts came from
    }
  ]
}
```

A `conjunction` also carries `bodies`, the two that meet, and `planets` the one to three planets it is about. It is required on both and refused on any other kind:

```json
{ "id": "moon-jupiter-2026-12-27", "kind": "conjunction", "bodies": ["moon", "jupiter"], "title": "Moon brushes Jupiter", ... }
{ "id": "mars-jupiter-2027-02", "kind": "planets", "bodies": ["mars", "jupiter"], "title": "Mars and Jupiter shine", ... }
```

Rules the scene follows: only events whose `start`..`end` includes now are shown; one per kind; three at most, in file order (best first).
Every kind shows at night only, except `advance`, which shows by day too. All of them hide behind a storm. Unknown kinds still show, as a faint glint you can hover at night.

`advance` is for a step that matters to people beyond its own field and has nothing to do with the night sky: a landmark result, a disease ended, a great
machine opening. Anything you would look up for keeps its own kind, or a plain one (`eclipse`, `iss-pass`), so it never shows by day; so does
anything smaller or seasonal (`notable`). A rocket is a `launch` or a `rollout`, however big the step.

### Kinds
| kind | look | scene options |
| --- | --- | --- |
| `meteor-shower` | coded meteors running out of the radiant, a few a minute, strongest near `peak` | `radiant: [x, y]` |
| `launch` | a rocket on a floodlit pad at the horizon, beside the island; about once a minute one lifts off, drops a stage and arcs away. Hover or tap the pad (any time) or the rocket. A still long exposure with reduced motion | `at: [x, y]`, where the climb ends (default `[0.74, 0.2]`); the pad finds its own place |
| `rollout` | for a rocket at its pad, or on its way there, that has not flown: it stands on a floodlit pad at the horizon, beside the island, and never lifts off. Hover or tap the pad | `at: [x, y]`, which side of the island the pad stands on (default `[0.26, 0.2]`, the left; a `launch` is on the right by default); the pad finds its own place, in plain sight beside the island and apart from a live launch's pad |
| `supermoon` | the scene's own moon: about twice the size, full, with a warm glow and a brighter path on the water; its card opens with the event | none (it is wherever the moon is) |
| `conjunction` | with `"moon"` in `bodies`: the planet, bright and in its own colour, right beside the scene's own moon; the moon's card opens with the event. Two planets: the look of `planets` | Moon and planet: none (it is wherever the moon is). Two planets: `at: [x, y]` |
| `planets` | for a planet at its brightest or nearest, or a line-up you can go out and see: the planets in `bodies` shining steadily among the stars, each in its own colour, near each other as one group. A meeting with the moon stays a `conjunction`. The place in the scene is not a sky map, so the blurb must say where and when to look from Perth. Hover or tap the group. A still picture always | `at: [x, y]`, where they would like to be (default `[0.64, 0.4]`); they settle in the nearest place clear of the names, the buttons, the moon, the pads and the other events |
| `advance` | for a big advance in technology, civilisation or society: a striped hot-air balloon riding quietly in the open sky, by day and by night, when it glows from inside. Hover or tap it. Still with reduced motion | `at: [x, y]`, where it would like to be (default `[0.72, 0.56]`); it settles in the nearest place clear of the names, the buttons, the pads and the island |
| `spacecraft` | for news from a craft already out in space, a probe, telescope, station or lander that has done something: a small craft with a dish and panels drifting among the stars, now and then sending a faint signal. It is one general craft, never a portrait of the one in the news, so the title must name it. Hover or tap it. Still with reduced motion. A rocket going up is a `launch` or `rollout`; something to go outside and see pass over is an `iss-pass`; a machine on the ground is an `advance` or a plain kind | `at: [x, y]`, where it would like to be (default `[0.36, 0.42]`); it settles in the nearest place clear of the names, the buttons, the moon, the pads and the other events |
| `fireworks` | only for the turn of the year: distant fireworks low over the sea beside the island, a few at a time. Now and then before `peak`, fullest for the few minutes around it, then fading out; without a `peak`, quiet all along. Never more than two bursts open in any second. They are general, far-off fireworks and show no real display. Hover or tap where they open. Two still bursts with reduced motion | `at: [x, y]`, where they would like to be (default `[0.15, 0.68]`); they settle in the nearest places low over the sea, clear of the island, the names, the buttons, the moon, the pads and the other events |
| anything else (`notable`, `planet-lineup`, `eclipse`, `iss-pass`...) | a faint glint, hover or tap for the blurb (own looks to come) | `at: [x, y]`, where it would like to be; it settles in the nearest place clear of the names, the buttons, the pads, the moon and the other events |

For a `conjunction`, `bodies` is exactly two of `moon`, `mercury`, `venus`, `mars`, `jupiter`, `saturn`, in lower case. Every `conjunction` must carry it: it alone
decides whether the event is drawn at the moon, and the validator refuses one without it. For a meeting with anything else (a star, a cluster, a third planet)
name the closest two of these, or use another kind.

For `planets`, `bodies` is one to three different ones of `mercury`, `venus`, `mars`, `jupiter`, `saturn`, never the moon. It alone decides which planets are
drawn, never the title or the blurb, so it must name the same ones as the words do; they stand in that order from left to right. The validator refuses the event without it.

Check a file before committing it: `node scout/validate.mjs`. A pull request from a `scout/` branch that changes only this file merges
itself once the `check` workflow is green (`.github/workflows/sky-picks.yml`), so the validator also refuses markup, links that aren't https,
unknown fields, a missing `source`, and events that are over or stay up more than 14 days.

## The module: `public/island/sky-events.js`
Self-contained. The host page calls one function per frame:

```js
SKYEVENTS.frame({ dt, night /*0..1*/, storm /*0..1*/, sky: { x, y, w, h, isle: [x0, x1] } /* open sky and, optionally, the island's sides, CSS px */ });
```

Three more optional fields: `moon: [x, y, r]`, so the moon and an event beside it never both answer one tap, and `above: (x, y) => boolean`,
whether that point of the screen shows sky. Where `above` says no (the island passes its waterline), nothing answers and an open card closes. And `ahead`, false while the visitor has walked around or zoomed: the fireworks
keep the places they found from the front until it is true again.

Whether a kind shows by day is set where its look is defined (`day: true` in `KINDS`), never by the event. Drawing, hover, taps and open cards all follow it.

A look that belongs to something the host already draws (the moon) asks `SKYEVENTS.event("supermoon")` or
`SKYEVENTS.event("conjunction", "moon")` each frame: the event that is on now, or null.

Preview: `?skyevent=<kind>` (`meteor-shower`, `launch`, `rollout`, `advance`, `spacecraft`, `planets` (Mars and Jupiter), `fireworks`, `supermoon`, `conjunction`) forces a demo, `?noskyevents` turns it off, and the island's preview controls have a "Meteor shower" button.

## The scout
- `BRIEF.md` holds the taste, in keeda's words. Edit it to tune what gets picked.
- `PROMPT.md` is what the daily agent runs.
