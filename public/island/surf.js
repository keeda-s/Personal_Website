// The sea where you are: what it does now, for the card on the clock, and a week of it in charts.
//   SURF.spotFor(place)  -> { name, lat, lon } the water to report on for a place from sky-bodies.js, or null
//   SURF.load(spot)      -> the sea there: { at: when it was asked, hours: [...] }; throws when the wave service is silent
//   SURF.now(sea, t)     -> { swell, tide, wind } now, at t, each only if the hours cover it. Never kept: a page stays open for days.
//                          swell.measured is there when the height is the buoy's own: the moment it was measured
//   SURF.stale(sea, t)   -> whether it is time to ask again
//   SURF.feel(hour, spot) -> "clean", "fair" or "choppy", or null when the wind or the way the shore faces is not known
//   SURF.windSays(kmh), SURF.windIn(kmh)   a wind in the visitor's unit, with and without its name: knots until they press the unit
//   SURF.open(sea, spot, back), SURF.renew(sea), SURF.close()   the forecast; `back` gets the keyboard again when it closes
// Every other number here is a model's. The swell and not the whole sea is what is shown: it is what a surfer rides, and the red line of
// the Department of Transport's chart. Off Cape Naturaliste the model kept within .24 m of that line on average (25 to 28 Dec 2026).
(function (root) {
  const HOUR = 3600000, KEEP = HOUR / 4, LIVE = 3 * HOUR, DAYS = 7;      // LIVE: how old a measured height may be
  // Perth's own beaches lie behind Rottnest; keeda surfs Yallingup, on the open coast. The point is where the Department's buoy lies, off Cape
  // Naturaliste: a cell nearer the beach reads low, being half in the shelter of the land.
  const YALLINGUP = { name: "Yallingup", lat: -33.53, lon: 114.76, shore: true, off: 90, buoy: "/api/buoy", utc: 8 * HOUR };   // off: the wind that blows off the land; utc: its clock
  const km = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos(a.lat * Math.PI / 180)) * 111;
  function spotFor(place) {
    if (!place || place.lat == null) return null;
    if (place.exact ? km(place, YALLINGUP) < 60 : place.name === "Perth") return YALLINGUP;
    return { name: place.exact ? place.name : "near " + place.name, lat: place.lat, lon: place.lon };
  }
  // The wind is kept in km/h and told in knots, or in km/h for who asks for that.
  const WIND = { knots: { per: 1 / 1.852, step: [10, 20, 30], floor: 20 }, "km/h": { per: 1, step: [20, 40, 60], floor: 40 } };
  let unit = "knots"; try { if (localStorage.getItem("island-wind") === "km/h") unit = "km/h"; } catch (e) {}
  const windIn = (v) => Math.round(v * WIND[unit].per), windSays = (v) => `${windIn(v)} ${unit}`;
  const num = (v) => (typeof v === "number" && isFinite(v) ? v : null);

  // ---------- the data ----------
  // m: the waves, w: the wind, b: the buoy, each null when it didn't answer; utc: the spot's clock, for when neither forecast tells
  function read(m, w, now, b, utc = 0) {
    const h = (m && m.hourly) || {}, wh = (w && w.hourly) || {}, windAt = new Map((wh.time || []).map((t, i) => [t, i])), told = [m, w].find((s) => s && num(s.utc_offset_seconds) != null);
    const hours = (h.time || wh.time || []).map((t, i) => {
      const k = windAt.get(t), of = (key) => num((h[key] || [])[i]), wind = (key) => (k == null ? null : num((wh[key] || [])[k]));
      return { t: t * 1000, swell: of("swell_wave_height"), period: of("swell_wave_period"), dir: of("swell_wave_direction"),
        tide: of("sea_level_height_msl"), wind: wind("wind_speed_10m"), windDir: wind("wind_direction_10m"), gust: wind("wind_gusts_10m") };
    });
    const seen = b && b.buoy, buoy = seen && num(seen.swell) && Date.parse(seen.at) ? { h: seen.swell, t: Date.parse(seen.at) } : null;
    return { state: "ok", at: now, off: told ? told.utc_offset_seconds * 1000 : utc, hours, buoy, part: !m };
  }
  const stale = (sea, t) => !!sea.part || !(Math.abs(t - sea.at) < KEEP);      // part: without the waves, so ask again soon
  const measured = (sea, t) => (sea.buoy && t >= sea.buoy.t && t - sea.buoy.t < LIVE ? sea.buoy : null);
  // The sea with its hours as they are told at a moment; the ones it came with stay the model's own. While the buoy's reading is fresh, what
  // the model was off by there and then is added, less and less over the next day or two, and the same way back. A height too far from the
  // model's to be the same sea changes nothing. Tried on the buoy's whole sea, not on its swell alone (212 readings, September to
  // December 2026): the average miss went from .22 m to .16 over the next three to nine hours, and no later stretch got worse.
  const FADE = 18 * HOUR;
  // 40% under to 60% over, both included: what rounding does to the last digits doesn't decide it
  const near = (h, model) => h >= .6 * model * (1 - 1e-12) && h <= 1.6 * model * (1 + 1e-12);
  function told(sea, t) {
    const buoy = measured(sea, t), a = buoy && sea.hours.find((q) => q.t <= buoy.t && buoy.t - q.t < HOUR), b = a && sea.hours.find((q) => q.t === a.t + HOUR);
    if (!b || a.swell == null || b.swell == null) return sea;
    const model = a.swell + (b.swell - a.swell) * (buoy.t - a.t) / HOUR, off = buoy.h - model;
    if (!near(buoy.h, model)) return sea;
    return { ...sea, hours: sea.hours.map((q) => (q.swell == null ? q : { ...q, swell: Math.max(0, q.swell + off * Math.exp(-Math.abs(q.t - buoy.t) / FADE)) })) };
  }
  // the sea now: as forecast, with the height that the buoy measured when it is fresh
  function nowOf(sea, t) {
    const out = hourOf(told(sea, t), t), b = measured(sea, t);
    if (b) out.swell = { ...(out.swell || { p: null, dir: null }), h: b.h, measured: b.t };
    return out;
  }
  // the forecast for a moment: the nearest hour's figures, if there is an hour within half of one
  function hourOf(sea, t) {
    const q = nearest(sea.hours, t), out = {}, turn = nextTurn(sea.hours, t);
    if (q && Math.abs(q.t - t) <= HOUR / 2) {
      if (q.swell != null) out.swell = { h: q.swell, p: q.period, dir: q.dir };
      if (q.wind != null) out.wind = { s: q.wind, dir: q.windDir, g: q.gust };
    }
    if (turn) out.tide = turn;
    return out;
  }
  const nearest = (hours, t) => hours.reduce((best, x) => (!best || Math.abs(x.t - t) < Math.abs(best.t - t) ? x : best), null);
  // The next high or low water: where the level really reverses, between the nearest different readings on either side. One turning
  // hour gives its time by a parabola, to within minutes; two or three equal ones, by their middle; more say too little. The hours now
  // running count too, as their turn may be still to come. Without every hour from here to past the turn there is no answer.
  function nextTurn(hours, now) {
    const level = (k) => (hours[k] ? hours[k].tide ?? null : null), joined = (k) => level(k) != null && level(k + 1) != null && hours[k + 1].t - hours[k].t === HOUR;
    let i = -1; hours.forEach((x, k) => { if (x.t <= now) i = k; });
    if (i < 0) return null;
    while (joined(i - 1) && level(i - 1) === level(i)) i--;
    for (let end; ; i = end + 1) {
      end = i; while (joined(end) && level(end + 1) === level(i)) end++;
      if (!joined(i - 1) || !joined(end)) return null;
      const a = level(i - 1), b = level(i), c = level(end + 1); if ((b > a) !== (b > c)) continue;
      const next = end > i ? (hours[i].t + hours[end].t) / 2 : hours[i].t + .5 * (a - c) / (a - 2 * b + c) * HOUR;
      if (next > now) return end - i > 2 ? null : { rising: b > a, next };
    }
  }
  // had: the sea on the page, if any. When the waves don't answer, their older figures stay, and the buoy's are new all the same
  async function load(spot, had) {
    const key = `island-surf:${spot.lat.toFixed(2)},${spot.lon.toFixed(2)}`, now = Date.now();
    let kept = had && had.state === "ok" && !had.part ? had : null;
    try { const c = JSON.parse(localStorage.getItem(key) || "null"); if (c && c.state === "ok") { if (!stale(c, now)) return c; if (!kept || c.at > kept.at) kept = c; } } catch (e) {}
    const get = async (url) => {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 9000);
      try { const r = await fetch(url, { signal: ctl.signal }); if (!r.ok) throw new Error(`${r.status}`); return await r.json(); } finally { clearTimeout(timer); }
    };
    const ll = `latitude=${spot.lat}&longitude=${spot.lon}&timezone=auto&timeformat=unixtime&past_days=1&forecast_days=${DAYS + 1}`;
    const [m, w, b] = await Promise.all([
      get(`https://marine-api.open-meteo.com/v1/marine?${ll}&hourly=swell_wave_height,swell_wave_direction,swell_wave_period,sea_level_height_msl`).catch(() => null),
      get(`https://api.open-meteo.com/v1/forecast?${ll}&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m`).catch(() => null),
      spot.buoy ? get(spot.buoy).catch(() => null) : null,
    ]);
    let sea = read(m, w, now, b, spot.utc);
    const seen = sea.buoy || (had && had.buoy) || (kept && kept.buoy) || null;
    sea = { ...(!m && kept && hourOf(kept, now).swell ? kept : sea), buoy: seen };
    if (!nowOf(sea, now).swell) throw new Error("no waves");
    if (m) try { localStorage.setItem(key, JSON.stringify(sea)); } catch (e) {}
    return sea;
  }

  // What the wind does to the waves. Off the land it holds them up, from the sea it breaks them; hardly any wind harms neither.
  const offshore = (q, spot) => Math.cos((q.windDir - spot.off) * Math.PI / 180);      // 1 straight off the land, -1 straight in from the sea
  function feel(q, spot) {
    if (q.wind == null || q.windDir == null || spot.off == null) return null;
    const out = offshore(q, spot);
    if (q.wind <= 8 || (out > .5 && q.wind <= 32)) return "clean";
    return q.wind <= 16 || (out > .5 && q.wind <= 45) ? "fair" : "choppy";
  }
  // stretches of hours that feel the same
  function spells(hours, spot) {
    const out = [];
    for (const q of hours) { const f = feel(q, spot), last = out[out.length - 1]; if (last && last.feel === f && q.t - last.to === HOUR) last.to = q.t; else out.push({ feel: f, from: q.t, to: q.t }); }
    return out;
  }
  // What is left of a day's light, in one word: { feel, when, windows }. The best that lasts two hours at least, an hour of clean counting
  // towards fair; else it is choppy. Null when any hour of its light is not known, also one that is over, or when no light is left.
  const MIN = HOUR;                                                       // from the first to the last hour of a spell that counts
  function dayFeel(light, spot, noon, now = -Infinity) {
    const left = light.filter((q) => q.t >= now - HOUR / 2), kinds = new Set(left.map((q) => feel(q, spot))), of = (q) => feel(q, spot);
    if (!left.length || light.some((q) => !of(q))) return null;
    if (kinds.size === 1) { const [f] = kinds; return { feel: f, when: light.every((q) => of(q) === f) ? "all day" : "later", windows: [] }; }
    for (const f of ["clean", "fair"]) {
      const runs = []; let run = null;
      for (const q of left) if (of(q) === "clean" || of(q) === f) { if (run && q.t - run.to === HOUR) run.to = q.t; else runs.push(run = { from: q.t, to: q.t }); }
      const windows = runs.filter((w) => w.to - w.from >= MIN); if (!windows.length) continue;
      const [w] = windows, middle = (w.from + w.to + HOUR) / 2 - noon;
      const when = windows.length > 1 ? "in spells" : (w.to - w.from + HOUR) / HOUR >= left.length * .7 ? "mostly" : middle < -HOUR ? "morning" : middle > HOUR ? "afternoon" : "midday";
      return { feel: f, when, windows };
    }
    return { feel: "choppy", when: "mostly", windows: [] };
  }
  // The clean spell that is on, however little is left of it, or the next one of two hours at least, among a week's hours of light. An hour
  // stands for the half on either side. `ends`: whether the hour after it is known; `sure`: whether all before it are, or all there are when there is none
  function nextClean(light, spot, now) {
    const left = light.filter((q) => q.t >= now - HOUR / 2), known = (part) => part.every((q) => feel(q, spot));
    const s = spells(left, spot).find((s) => s.feel === "clean" && (s.to - s.from >= MIN || s.from < now + HOUR / 2));
    if (!s) return { spell: null, sure: left.length > 0 && known(left) };
    return { spell: s, now: s.from < now + HOUR / 2, sure: known(left.filter((q) => q.t < s.from)), ends: known(left.filter((q) => q.t === s.to + HOUR)) };
  }

  // ---------- the charts ----------
  const FEEL = { clean: "#0ca30c", fair: "#fab219", choppy: "#d03b3b" }, PLOTS = [
    { key: "swell", title: "Swell", unit: "m", h: 112, ink: "#3987e5", step: [1, 2, 3, 5], floor: 2 },
    { key: "wind", title: "Wind", h: 72, ink: "#c98500" },
    { key: "tide", title: "Tide", unit: "", h: 44, ink: "#199e70", step: [1], floor: -99 },
  ];
  const compass = (d) => ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"][Math.round(((d % 360) + 360) % 360 / 22.5) % 16];
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  // an arrow the way the wind or the swell travels; both are given by where they come from
  const arrow = (d) => `<svg class="surf-arrow" viewBox="0 0 12 12" aria-hidden="true" style="transform:rotate(${Math.round(d + 180)}deg)"><path d="M6 1.5v9M2.8 4.7 6 1.5l3.2 3.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const local = (sea, t, o) => new Date(t + sea.off).toLocaleString([], { ...o, timeZone: "UTC" });      // times are the spot's own
  const dayStart = (sea, t) => Math.floor((t + sea.off) / (24 * HOUR)) * 24 * HOUR - sea.off;
  const clock = (sea, t) => local(sea, t, new Date(t + sea.off).getUTCMinutes() ? { hour: "numeric", minute: "2-digit" } : { hour: "numeric" });
  const minute = (sea, t, now) => local(sea, t, { ...(dayStart(sea, t) === dayStart(sea, now) ? {} : { weekday: "short" }), hour: "numeric", minute: "2-digit" });
  const daylight = (t, spot) => root.SKYBODIES.at(new Date(t), spot.lat, spot.lon).sun.alt > -.015;
  let el = null, back = null, drawn = null;

  function build() {
    el = document.createElement("div"); el.className = "trainer surf"; el.id = "surf"; el.inert = true;
    el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-labelledby", "surfTitle");
    document.body.append(el);
    el.addEventListener("click", (e) => { if (e.target === el || e.target.closest(".surf-x")) return close();
      if (e.target.closest(".surf-unit") && drawn) {
        unit = unit === "knots" ? "km/h" : "knots"; try { localStorage.setItem("island-wind", unit); } catch (err) {}
        draw(drawn.sea, drawn.spot, drawn.chosen, drawn.day); el.querySelector(".surf-unit").focus({ preventScroll: true }); return;
      }
      const day = e.target.closest("[data-day]"), all = e.target.closest(".surf-all"); if (!drawn || (!day && !all)) return;
      const d = all ? null : +day.dataset.day; draw(drawn.sea, drawn.spot, null, d === drawn.day ? null : d, true);
      (el.querySelector(all ? ".surf-days button" : `[data-day="${d}"]`) || el).focus({ preventScroll: true });
    });
    el.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.stopPropagation(); return close(); }
      const far = { ArrowLeft: -1, ArrowRight: 1, PageUp: -24, PageDown: 24 }[e.key];
      if (far && drawn && e.target.id === "surfPlot") { e.preventDefault(); e.stopPropagation(); drawn.pick(drawn.i + far); }
      if (e.key === "Tab") { const f = [...el.querySelectorAll("button, a[href], [tabindex='0']")], a = f[0], z = f[f.length - 1], on = document.activeElement; if (e.shiftKey ? on === a : on === z) { e.preventDefault(); (e.shiftKey ? z : a).focus(); } }
    });
    addEventListener("resize", () => { if (drawn) draw(drawn.sea, drawn.spot, drawn.chosen, drawn.day); });
  }
  function open(sea, spot, from) {
    if (!el) build();
    back = from || null;
    el.innerHTML = `<div class="surf-box"><button class="sheet-x surf-x" type="button" aria-label="Close"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <div class="surf-top"><h2 class="surf-title" id="surfTitle">${esc(spot.name.replace(/^near /, "Near "))}</h2><p class="surf-say"></p></div>
      <div class="surf-now"></div>
      <div class="surf-days"></div><div class="surf-head"><button class="surf-all" type="button">Whole week</button></div>
      <div class="surf-plot" id="surfPlot" tabindex="0" role="slider" aria-label="Hour of the forecast"></div>
      <p class="surf-from"></p></div>`;
    draw(sea, spot);
    el.inert = false; el.classList.add("open"); el.querySelector(".surf-x").focus({ preventScroll: true });
  }
  // the page's minute, or newer figures: the same charts for the time it is now, and the hour the visitor chose stays chosen
  function renew(sea) { if (drawn && !drawn.held) draw(sea, drawn.spot, drawn.chosen, drawn.day); }      // not under a finger
  function close() {
    if (!el || !el.classList.contains("open")) return;
    el.classList.remove("open"); el.inert = true; drawn = null; if (back) back.focus({ preventScroll: true });
  }

  // every hour from one moment to another, also those the service left out, which are empty
  function every(sea, from, to) {
    const known = new Map(sea.hours.map((q) => [q.t, q])), one = sea.hours.length ? sea.hours[0].t : from, out = [];
    for (let t = from + (((one - from) % HOUR) + HOUR) % HOUR; t <= to; t += HOUR) out.push(known.get(t) || { t });
    return out;
  }
  // the stretches in which a series has figures: nothing is drawn across what is missing
  function runs(hours, key) {
    const out = []; let run = null;
    for (const q of hours) { if (q[key] == null) run = null; else { if (!run) out.push(run = []); run.push(q); } }
    return out;
  }
  // day: the one that is open, by its first moment, or null for the whole week
  function draw(sea, spot, chosen, day = null, moved) {
    const now = Date.now(), real = measured(sea, now), t0 = dayStart(sea, now), DAY = 24 * HOUR,
      first = real && real.t < t0 ? t0 - Math.ceil((t0 - real.t) / HOUR) * HOUR : t0,      // just after midnight the charts begin with the hour that was measured
      shown = told(sea, now), hours = every(shown, first, t0 + DAYS * DAY), light = new Set(hours.filter((q) => daylight(q.t, spot)).map((q) => q.t));
    if (day != null && (day < t0 || day >= t0 + DAYS * DAY)) day = null;                     // it is over
    const from = day == null || day === t0 ? first : day, span = (day == null ? t0 + DAYS * DAY : day + DAY) - from, plot = el.querySelector("#surfPlot"), w = plot.clientWidth, x = (t) => (t - from) / span * w;
    const lit = (a) => hours.filter((q) => q.t >= a && q.t < a + DAY && light.has(q.t)), name = (a, long) => (a === t0 ? "Today" : local(sea, a, { weekday: long ? "long" : "short" }));
    const best = (a) => dayFeel(lit(a), spot, a + 12 * HOUR, now), dot = (f) => `<i class="surf-dot" style="background:${FEEL[f]}"></i>`, word = (f) => f[0].toUpperCase() + f.slice(1);

    const held = el.contains(document.activeElement) && document.activeElement.dataset.day;      // the days are written anew: the one in use keeps the keyboard
    // a column to a day, over the charts: its biggest swell by daylight, and the best the wind leaves of it
    el.querySelector(".surf-days").innerHTML = Array.from({ length: DAYS }, (_, d) => t0 + d * DAY).map((a) => {
      const own = lit(a), top = own.length && own.every((q) => q.swell != null) ? Math.max(...own.map((q) => q.swell)) : null, f = best(a);
      return `<button type="button" data-day="${a}" aria-pressed="${a === day}"><span>${esc(name(a))}</span><b>${top == null ? "–" : `${top.toFixed(1)}<em> m</em>`}</b>${f ? `<small>${dot(f.feel)}${word(f.feel)}</small><small>${f.when}</small>` : ""}</button>`;
    }).join("");
    el.querySelector(".surf-days").classList.toggle("picked", day != null);
    if (held) (el.querySelector(`[data-day="${held}"]`) || el.querySelector(".surf-x")).focus({ preventScroll: true });

    // one line of plain words: the next clean spell by daylight, or what the open day brings. Nothing is claimed about hours that are not known
    const say = el.querySelector(".surf-say"), known = spot.off != null && hours.some((q) => feel(q, spot)), next = nextClean(hours.filter((q) => light.has(q.t)), spot, now), c = next.spell;
    if (day != null) {
      const own = lit(day).map((q) => q.swell).filter((v) => v != null), lo = own.length && Math.min(...own).toFixed(1), hi = own.length && Math.max(...own).toFixed(1), f = best(day);
      const times = f && f.windows.length && f.windows.length < 3 ? f.windows.map((w) => `${clock(sea, w.from)} to ${clock(sea, w.to + HOUR)}`).join(" and ") : f && f.when;
      say.textContent = `${name(day, true)}: ${own.length ? `${lo === hi ? hi : `${lo} to ${hi}`} m` : "no swell forecast"}${f ? `, ${times === "mostly" ? `mostly ${f.feel}` : `${f.feel} ${times}`}` : ""}.`;
    } else if (!known || (!c && !next.sure)) say.textContent = "";
    else if (!c) say.textContent = "No clean spell by daylight this week.";
    else {
      const size = hourOf(shown, Math.max(now, c.from)).swell, end = clock(sea, c.to + HOUR), at = dayStart(sea, c.from);
      say.textContent = next.now ? `Clean now${next.ends ? `, until about ${end}` : ""}.` : `${next.sure ? "Next clean" : "Next clean we know of"}: ${at === t0 ? "today" : at === t0 + DAY ? "tomorrow" : name(at, true)}, ${next.ends ? `${clock(sea, c.from)} to ${end}` : `from ${clock(sea, c.from)}`}${size ? `, ${size.h.toFixed(1)} m` : ""}.`;
    }
    el.querySelector(".surf-all").hidden = day == null;

    let y0 = 0; const parts = [], marks = [], mine = hours.filter((q) => q.t >= from && q.t <= from + span), ticks = [];
    if (day == null) for (let d = first < t0 ? 0 : 1; d < DAYS; d++) ticks.push(t0 + d * DAY); else for (let h = 3; h < 24; h += 3) ticks.push(day + h * HOUR);
    const dark = []; for (const q of mine) if (!light.has(q.t)) { const last = dark[dark.length - 1]; if (last && q.t - last[1] === HOUR) last[1] = q.t; else dark.push([q.t, q.t]); }
    for (const plan of PLOTS) {
      const p = plan.key === "wind" ? { ...plan, unit, ...WIND[unit] } : plan, k = p.per || 1;
      const vals = hours.map((q) => q[p.key]).filter((v) => v != null).map((v) => v * k); if (!vals.length && !(p.key === "swell" && real)) continue;      // the week's scale in every view: a small day looks small
      const top = y0 + 22, bottom = top + p.h, hi0 = Math.max(p.floor, ...vals, p.key === "swell" && real ? real.h : 0), lo = p.key === "tide" ? Math.min(...vals) : 0;
      const step = p.step.find((s) => (hi0 - lo) / s <= 4) || p.step[p.step.length - 1], hi = p.key === "tide" ? hi0 : Math.ceil(hi0 / step) * step;
      const y = (v) => bottom - (v - lo) / (hi - lo || 1) * p.h, xy = (q) => `${x(q.t).toFixed(1)} ${y(q[p.key] * k).toFixed(1)}`, own = runs(mine, p.key);
      const line = own.map((run) => `M${run.map(xy).join("L")}${run.length > 1 ? "" : "h0"}`).join(""), area = own.map((run) => `M${x(run[0].t).toFixed(1)} ${bottom}L${run.map(xy).join("L")}L${x(run[run.length - 1].t).toFixed(1)} ${bottom}Z`).join("");
      for (const [a, b] of dark) { const l = Math.max(0, x(a - HOUR / 2)); parts.push(`<rect class="d" x="${l.toFixed(1)}" y="${top}" width="${(Math.min(w, x(b + HOUR / 2)) - l).toFixed(1)}" height="${p.h}"/>`); }
      parts.push(`<text class="t" x="0" y="${y0 + 13}">${p.title}<tspan class="u" dx="5">${p.unit}</tspan></text>`);
      if (p.key !== "tide") for (let v = 0; v <= hi; v += step) parts.push(`<line class="g" x1="0" x2="${w}" y1="${y(v)}" y2="${y(v)}"/>`);
      for (const t of ticks) parts.push(`<line class="g" x1="${x(t).toFixed(1)}" x2="${x(t).toFixed(1)}" y1="${top}" y2="${bottom}"/>`);
      parts.push(`<path d="${area}" fill="${p.ink}" fill-opacity=".14"/><path d="${line}" fill="none" stroke="${p.ink}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`);
      if (p.key !== "tide") for (let v = step; v <= hi; v += step) parts.push(`<text class="u y" x="3" y="${y(v) + 12}">${v}</text>`);
      y0 = bottom + 8;
      if (p.key === "wind") {
        for (let t = (day ?? t0) + (day == null ? 6 : 3) * HOUR; t < from + span; t += (day == null ? 12 : 3) * HOUR) {      // which way it blows
          const q = nearest(mine, t); if (q.windDir != null && Math.abs(q.t - t) < HOUR) parts.push(`<g transform="translate(${x(t).toFixed(1)} ${bottom + 11}) rotate(${Math.round(q.windDir + 180)})"><path class="a" d="M0 4.5v-9M-3 -1.5 0-4.5 3-1.5"/></g>`);
        }
        y0 += 14;
        if (known) {                                                      // and what that makes of the waves
          for (const s of spells(mine, spot)) if (s.feel) {
            const l = Math.max(0, x(s.from - HOUR / 2)) + 1, r = Math.min(w, x(s.to + HOUR / 2)) - 1;
            parts.push(`<rect x="${l.toFixed(1)}" y="${y0}" width="${Math.max(1, r - l).toFixed(1)}" height="5" rx="2.5" fill="${FEEL[s.feel]}"/>`);
          }
          y0 += 13;
          let kx = w; for (const [f, wide] of [["choppy", 40], ["fair", 21], ["clean", 31]]) if (mine.some((q) => feel(q, spot) === f)) {      // the colours by name, over the chart
            parts.push(`<text class="u k" x="${kx}" y="${top - 9}" text-anchor="end">${word(f)}</text><circle cx="${kx - wide - 5}" cy="${top - 13}" r="3.5" fill="${FEEL[f]}"/>`); kx -= wide + 20;
          }
        }
      }
      if (p.key === "swell" && real && real.t >= from && real.t <= from + span) parts.push(`<circle class="m" cx="${x(real.t).toFixed(1)}" cy="${y(real.h).toFixed(1)}" r="4" stroke="${p.ink}"/>`);
      marks.push({ key: p.key, y: (v) => y(v * k), ink: p.ink });
    }
    const foot = y0 - 8;
    if (now >= from && now <= from + span) parts.push(`<line class="n" x1="${x(now)}" x2="${x(now)}" y1="20" y2="${foot}"/>`);
    if (day != null) { for (const h of [6, 12, 18]) parts.push(`<text class="u" x="${x(day + h * HOUR)}" y="${y0 + 8}" text-anchor="middle">${h === 12 ? "noon" : esc(clock(sea, day + h * HOUR))}</text>`); y0 += 14; }
    plot.innerHTML = `<svg class="${moved ? "moved" : ""}" width="${w}" height="${y0}" viewBox="0 0 ${w} ${y0}" aria-hidden="true">${parts.join("")}<g class="surf-at"><line class="c" y1="20" y2="${foot}"/>${marks.map((k) => `<circle r="4" fill="${k.ink}"/>`).join("")}</g></svg>`;

    const at = plot.querySelector(".surf-at"), tiles = el.querySelector(".surf-now");
    drawn = { sea, spot, day, chosen, i: 0, held: false,
      // the three readings, for the chosen hour or for now
      show() {
        const t = this.chosen ?? now, q = nearest(hours, t), is = this.chosen == null ? nowOf(sea, t) : hourOf(shown, t), f = feel(q, spot), inside = q.t >= from && q.t <= from + span, X = x(q.t); this.i = hours.indexOf(q);
        at.style.display = this.chosen != null && inside ? "" : "none";
        at.querySelector("line").setAttribute("x1", X); at.querySelector("line").setAttribute("x2", X);
        at.querySelectorAll("circle").forEach((c, n) => { const v = q[marks[n].key]; c.style.display = v == null ? "none" : ""; if (v != null) { c.setAttribute("cx", X); c.setAttribute("cy", marks[n].y(v)); } });
        const when = this.chosen == null ? "Now" : local(sea, q.t, { weekday: "short", hour: "numeric" }), blows = is.wind && is.wind.dir != null && spot.off != null ? offshore(q, spot) : null;
        const side = blows == null ? "" : blows > .5 ? "offshore" : blows < -.5 ? "onshore" : "cross-shore";
        const tile = (p, big, small) => `<div><span><i style="background:${p.ink}"></i>${p.title}</span><b>${big}</b><small>${small}</small></div>`;
        const unitHeld = tiles.contains(document.activeElement);      // the readings are written anew: the unit in use keeps the keyboard
        tiles.innerHTML = `<p>${esc(when)}${f ? ` <em>${dot(f)}${word(f)}</em>` : ""}${is.swell && is.swell.measured ? ` <small>Swell measured ${esc(minute(sea, is.swell.measured, now))}</small>` : ""}</p>` +
          tile(PLOTS[0], is.swell ? `${is.swell.h.toFixed(1)}<em> m</em>` : "–", is.swell ? `${is.swell.dir == null ? "" : arrow(is.swell.dir)}${[is.swell.p == null ? "" : `${Math.round(is.swell.p)} s`, is.swell.dir == null ? "" : compass(is.swell.dir)].filter(Boolean).join(" ")}` : "no forecast") +
          tile(PLOTS[1], is.wind ? `${windIn(is.wind.s)}<button class="surf-unit" type="button" aria-label="Wind in ${unit}. Change to ${unit === "knots" ? "km/h" : "knots"}">${unit}</button>` : "–", is.wind ? `${is.wind.dir == null ? "" : `${arrow(is.wind.dir)}${compass(is.wind.dir)}`}${side ? ` ${side}` : ""}` : "no forecast") +
          tile(PLOTS[2], is.tide ? (is.tide.rising ? "Rising" : "Falling") : "–", is.tide ? `${is.tide.rising ? "high" : "low"} ${esc(clock(sea, Math.round(is.tide.next / 600000) * 600000))}` : "no forecast");
        if (unitHeld) { const b = tiles.querySelector(".surf-unit"); if (b) b.focus({ preventScroll: true }); }
        const said = [];
        if (is.swell) said.push(`swell ${is.swell.h.toFixed(1)} m${is.swell.p == null ? "" : `, ${Math.round(is.swell.p)} s`}${is.swell.dir == null ? "" : ` ${compass(is.swell.dir)}`}${is.swell.measured ? `, measured ${minute(sea, is.swell.measured, now)}` : ""}`);
        if (is.wind) said.push(`wind ${windSays(is.wind.s)}${is.wind.dir == null ? "" : ` ${compass(is.wind.dir)}`}${side ? `, ${side}` : ""}${f ? `, ${f}` : ""}`);
        if (is.tide) said.push(`tide ${is.tide.rising ? "rising" : "falling"}`);
        plot.setAttribute("aria-valuemin", 0); plot.setAttribute("aria-valuemax", hours.length - 1); plot.setAttribute("aria-valuenow", this.i); plot.setAttribute("aria-valuetext", `${when}: ${said.join(", ") || "no forecast"}`);
      },
      pick(i) { const a = hours.indexOf(mine[0]), z = hours.indexOf(mine[mine.length - 1]); this.chosen = hours[Math.max(a, Math.min(z, i))].t; this.show(); },
      free() { this.held = false; if (this.chosen != null) { this.chosen = null; this.show(); } },      // back to now
    };
    const point = (e) => drawn.pick(hours.indexOf(nearest(mine, from + (e.clientX - plot.getBoundingClientRect().left) / w * span)));
    // a press reads the hour under it until it ends, however it ends; a finger may stray off the charts, a mouse reads only over them, also by
    // hovering, but not from the spot where it let go
    let left = null;
    const end = (e) => { if (!drawn) return; left = e.type === "pointerup" && e.pointerType === "mouse" ? e : null; drawn.free(); };
    plot.onpointerdown = (e) => { left = null; drawn.held = true; if (e.pointerType !== "mouse") plot.setPointerCapture(e.pointerId); point(e); };
    plot.onpointermove = (e) => { if (left && Math.hypot(e.clientX - left.clientX, e.clientY - left.clientY) > 8) left = null; if (drawn.held || (e.pointerType === "mouse" && !left)) point(e); };
    plot.onpointerup = plot.onpointercancel = plot.onpointerleave = plot.onblur = end;
    plot.onlostpointercapture = () => { if (drawn && drawn.held) drawn.free(); };
    drawn.show();
    el.querySelector(".surf-from").innerHTML = `Forecast: <a href="https://open-meteo.com/en/docs/marine-weather-api" target="_blank" rel="noopener">Open-Meteo</a>, Météo-France waves${now - sea.at > HOUR ? `, from ${esc(local(sea, sea.at, { weekday: "short", hour: "numeric", minute: "2-digit" }))}` : ""}.${real ? ` <i class="surf-ring"></i>Measured: <a href="https://www.transport.wa.gov.au/marine/charts-warnings-current-conditions/coastal-data-charts/wave-data/cape-naturaliste" target="_blank" rel="noopener">Cape Naturaliste buoy</a>` : ""}`;
  }

  root.SURF = { spotFor, load, now: nowOf, stale, feel, dayFeel, nextClean, windSays, windIn, told, open, renew, close, read };
})(typeof window === "undefined" ? globalThis : window);
