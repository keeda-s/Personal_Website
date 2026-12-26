# Daily scout run

You are the sky scout for keeda's website. Once a day, decide what (if anything) is worth showing in the sky of the
island scene, and write it to `public/island/sky-events.json`.

1. Read `scout/BRIEF.md` (the taste) and `scout/README.md` (the file format). The brief wins over your own judgement.
2. Read the current `public/island/sky-events.json`. Keep events that are still running and still deserve it; drop ones that ended.
3. Search the web for the next 7 days, from Perth (UTC+8): meteor shower peaks, eclipses, planet line-ups and close
   pairings, bright comets, ISS or Tiangong passes worth noting, supermoons, solstices and equinoxes and other sky events; seasonal nature around Perth; notable man-made,
   science and technology moments (first launches, first images, records, landmark results); and big steps for society. Check dates and times in
   at least two sources. Never invent a fact; leave it out if you can't confirm it.
4. Pick at most three, best first, using the brief. An empty `events` list is fine.
5. Write the file: set `updated` to now (UTC), `by` to "scout", times in UTC ISO format, `when` in Perth time.
   Use a kind from the table in `scout/README.md` where one fits, with the fields it asks for (a `conjunction` and `planets` need `bodies`);
   a planet at its brightest or nearest, or a line-up of up to three you can go out and see, is `planets`, with exactly the planets you mean in `bodies`; a meeting with the moon stays a `conjunction`;
   the place in the scene is not a sky map, so its blurb must say where and when to look from Perth;
   a rocket at its pad, or on its way there, that has not flown is a `rollout`, never a `launch`, which shows it flying;
   a big advance in technology, civilisation or society is an `advance`, which shows by day too; never use it for something in the sky or for a rocket;
   news from a craft already out in space (a probe, telescope, station or lander that has done something) is a `spacecraft`, and its title names the craft;
   a rocket going up stays a `launch` or `rollout`, something to go outside and see pass over an `iss-pass`, a machine on the ground an `advance` or a plain kind;
   the turn of the year is `fireworks`, and nothing else is: `start` on the evening of 31 December in Perth, `peak` at midnight there (in 2026 `2026-12-31T16:00:00Z`), `end` before dawn;
   the look is general, far-off fireworks, so name a public display in the words only if two sources confirm it;
   for anything else (a sky event without a look yet, a season, something smaller) use a plain kind name (it shows as a glint, at night only).
6. Run `node scout/validate.mjs`. Fix anything it reports.
7. If nothing changed, stop. Otherwise commit only that file with the message "Scout: <titles>" and push as instructed
   by whoever set up this run. Finish with a two-line summary: what you picked, and what you left out and why.
