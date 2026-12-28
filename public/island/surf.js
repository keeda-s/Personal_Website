// The sea where you are: what it does now, for the card on the clock, and a week of it in charts.
//   SURF.spotFor(place)  -> { name, lat, lon } the water to report on for a place from sky-bodies.js, or null
//   SURF.load(spot)      -> the sea there: { at: when it was asked, hours: [...] }; throws when the wave service is silent
//   SURF.now(sea, t)     -> { swell, tide, wind } at that moment, each only if the hours cover it. Never kept: a page stays open for days
//   SURF.stale(sea, t)   -> whether it is time to ask again
//   SURF.open(sea, spot, back), SURF.renew(sea), SURF.close()   the forecast; `back` gets the keyboard again when it closes
// Every number here is a model's. The swell and not the whole sea is what is shown: it is what a surfer rides, and the red line of
// the Department of Transport's chart. Off Cape Naturaliste the model kept within .24 m of that line on average (25 to 28 Dec 2026).
(function (root) {
  const HOUR = 3600000, KEEP = HOUR / 4, DAYS = 7;
  // Perth's own beaches lie behind Rottnest; keeda surfs Yallingup, on the open coast. The point is where the Department's buoy lies, off Cape
  // Naturaliste: a cell nearer the beach reads low, being half in the shelter of the land.
  const YALLINGUP = { name: "Yallingup", lat: -33.53, lon: 114.76, shore: true, off: 90 };   // off: the wind that blows off the land
  const km = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos(a.lat * Math.PI / 180)) * 111;
  function spotFor(place) {
    if (!place || place.lat == null) return null;
    if (place.exact ? km(place, YALLINGUP) < 60 : place.name === "Perth") return YALLINGUP;
    return { name: place.exact ? place.name : "near " + place.name, lat: place.lat, lon: place.lon };
  }
  const num = (v) => (typeof v === "number" && isFinite(v) ? v : null);

  // ---------- the data ----------
  function read(m, w, now) {
    const h = m.hourly || {}, wh = (w && w.hourly) || {}, windAt = new Map((wh.time || []).map((t, i) => [t, i]));
    const hours = (h.time || []).map((t, i) => {
      const k = windAt.get(t), of = (key) => num((h[key] || [])[i]), wind = (key) => (k == null ? null : num((wh[key] || [])[k]));
      return { t: t * 1000, swell: of("swell_wave_height"), period: of("swell_wave_period"), dir: of("swell_wave_direction"),
        tide: of("sea_level_height_msl"), wind: wind("wind_speed_10m"), windDir: wind("wind_direction_10m"), gust: wind("wind_gusts_10m") };
    });
    return { state: "ok", at: now, off: (m.utc_offset_seconds || 0) * 1000, hours };
  }
  const stale = (sea, t) => !(Math.abs(t - sea.at) < KEEP);
  // the sea at a moment: the nearest hour's figures, if there is an hour within half of one
  function nowOf(sea, t) {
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
  async function load(spot) {
    const key = `island-surf:${spot.lat.toFixed(2)},${spot.lon.toFixed(2)}`, now = Date.now();
    try { const c = JSON.parse(localStorage.getItem(key) || "null"); if (c && c.state === "ok" && !stale(c, now)) return c; } catch (e) {}
    const get = async (url) => {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 9000);
      try { const r = await fetch(url, { signal: ctl.signal }); if (!r.ok) throw new Error(`${r.status}`); return await r.json(); } finally { clearTimeout(timer); }
    };
    const ll = `latitude=${spot.lat}&longitude=${spot.lon}&timezone=auto&timeformat=unixtime&past_days=1&forecast_days=${DAYS + 1}`;
    const [m, w] = await Promise.all([
      get(`https://marine-api.open-meteo.com/v1/marine?${ll}&hourly=swell_wave_height,swell_wave_direction,swell_wave_period,sea_level_height_msl`),
      get(`https://api.open-meteo.com/v1/forecast?${ll}&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m`).catch(() => null),
    ]);
    const sea = read(m, w, now);
    if (!nowOf(sea, now).swell) throw new Error("no waves");
    try { localStorage.setItem(key, JSON.stringify(sea)); } catch (e) {}
    return sea;
  }

  // ---------- the charts ----------
  const W = { l: 30, r: 8 }, PLOTS = [
    { key: "swell", title: "Swell", unit: "m", h: 128, ink: "#3987e5", step: [1, 2, 3, 5], floor: 2 },
    { key: "wind", title: "Wind", unit: "km/h", h: 82, ink: "#c98500", step: [20, 40, 60], floor: 40 },
    { key: "tide", title: "Tide", unit: "", h: 58, ink: "#199e70", step: [1], floor: -99 },
  ];
  const compass = (d) => ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"][Math.round(((d % 360) + 360) % 360 / 22.5) % 16];
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  // an arrow the way the wind or the swell travels; both are given by where they come from
  const arrow = (d) => `<svg class="surf-arrow" viewBox="0 0 12 12" aria-hidden="true" style="transform:rotate(${Math.round(d + 180)}deg)"><path d="M6 1.5v9M2.8 4.7 6 1.5l3.2 3.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const local = (sea, t, o) => new Date(t + sea.off).toLocaleString([], { ...o, timeZone: "UTC" });      // times are the spot's own
  const dayStart = (sea, t) => Math.floor((t + sea.off) / (24 * HOUR)) * 24 * HOUR - sea.off;
  let el = null, back = null, drawn = null;

  function build() {
    el = document.createElement("div"); el.className = "trainer surf"; el.id = "surf"; el.inert = true;
    el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-labelledby", "surfTitle");
    document.body.append(el);
    el.addEventListener("click", (e) => { if (e.target === el || e.target.closest(".surf-x")) close(); });
    el.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.stopPropagation(); return close(); }
      const far = { ArrowLeft: -1, ArrowRight: 1, PageUp: -24, PageDown: 24 }[e.key];
      if (far && drawn && e.target.id === "surfPlot") { e.preventDefault(); e.stopPropagation(); drawn.pick(drawn.i + far); }
      if (e.key === "Tab") { const f = [...el.querySelectorAll("button, a[href], [tabindex='0']")], a = f[0], z = f[f.length - 1], on = document.activeElement; if (e.shiftKey ? on === a : on === z) { e.preventDefault(); (e.shiftKey ? z : a).focus(); } }
    });
    addEventListener("resize", () => { if (drawn) draw(drawn.sea, drawn.spot, drawn.chosen); });
  }
  function open(sea, spot, from) {
    if (!el) build();
    back = from || null;
    el.innerHTML = `<div class="surf-box"><button class="sheet-x surf-x" type="button" aria-label="Close"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <h2 class="surf-title" id="surfTitle">${esc(spot.name.replace(/^near /, "Near "))}</h2><p class="surf-now"></p>
      <div class="surf-days"></div><div class="surf-plot" id="surfPlot" tabindex="0" role="slider" aria-label="Hour of the forecast"></div>
      <p class="surf-from"></p></div>`;
    draw(sea, spot);
    el.inert = false; el.classList.add("open"); el.querySelector(".surf-x").focus({ preventScroll: true });
  }
  // the page's minute, or newer figures: the same charts for the time it is now, and the hour the visitor chose stays chosen
  function renew(sea) { if (drawn) draw(sea, drawn.spot, drawn.chosen); }
  function close() {
    if (!el || !el.classList.contains("open")) return;
    el.classList.remove("open"); el.inert = true; drawn = null; if (back) back.focus({ preventScroll: true });
  }

  // every hour of the week, also those the service left out, which are empty
  function week(sea, t0) {
    const known = new Map(sea.hours.map((q) => [q.t, q])), one = sea.hours.length ? sea.hours[0].t : t0, out = [];
    for (let t = t0 + (((one - t0) % HOUR) + HOUR) % HOUR; t <= t0 + DAYS * 24 * HOUR; t += HOUR) out.push(known.get(t) || { t });
    return out;
  }
  // the stretches in which a series has figures: nothing is drawn across what is missing
  function runs(hours, key) {
    const out = []; let run = null;
    for (const q of hours) { if (q[key] == null) run = null; else { if (!run) out.push(run = []); run.push(q); } }
    return out;
  }
  function draw(sea, spot, chosen) {
    const now = Date.now(), t0 = dayStart(sea, now), hours = week(sea, t0);
    const plot = el.querySelector("#surfPlot"), { swell } = nowOf(sea, now);
    el.querySelector(".surf-now").innerHTML = swell ? `<b>${swell.h.toFixed(1)} m</b> of swell forecast for now${swell.p == null ? "" : `, ${Math.round(swell.p)} s`}${swell.dir == null ? "" : ` from the ${compass(swell.dir)}`}` : "No swell forecast for this hour";
    const w = plot.clientWidth, x = (t) => W.l + (t - t0) / (DAYS * 24 * HOUR) * (w - W.l - W.r);
    // the day strip stands over the charts, a column to a day: the biggest swell of its daylight hours
    const days = [];
    for (let d = 0; d < DAYS; d++) {
      const a = t0 + d * 24 * HOUR, own = hours.filter((q) => q.t >= a + 6 * HOUR && q.t <= a + 18 * HOUR);
      const top = own.every((q) => q.swell != null) && own.reduce((best, q) => (!best || q.swell > best.swell ? q : best), null), p = top && top.period, dir = top && top.dir;
      days.push(`<div><span>${d ? esc(local(sea, a, { weekday: "short" })) : "Today"}</span>${top ? `<b>${top.swell.toFixed(1)}<i> m</i></b><small>${dir == null ? "" : arrow(dir)}${p == null ? "" : `${Math.round(p)} s`}</small>` : ""}</div>`);
    }
    el.querySelector(".surf-days").innerHTML = days.join("");
    let y0 = 0; const parts = [], marks = [];
    for (const p of PLOTS) {
      const vals = hours.map((q) => q[p.key]).filter((v) => v != null); if (!vals.length) continue;
      const top = y0 + 24, bottom = top + p.h, hi0 = Math.max(p.floor, ...vals), lo = p.key === "tide" ? Math.min(...vals) : 0;
      const step = p.step.find((s) => (hi0 - lo) / s <= 4) || p.step[p.step.length - 1], hi = p.key === "tide" ? hi0 : Math.ceil(hi0 / step) * step;
      const y = (v) => bottom - (v - lo) / (hi - lo || 1) * p.h, xy = (q) => `${x(q.t).toFixed(1)} ${y(q[p.key]).toFixed(1)}`, own = runs(hours, p.key);
      const line = own.map((run) => `M${run.map(xy).join("L")}${run.length > 1 ? "" : "h0"}`).join(""), area = own.map((run) => `M${x(run[0].t).toFixed(1)} ${bottom}L${run.map(xy).join("L")}L${x(run[run.length - 1].t).toFixed(1)} ${bottom}Z`).join("");
      parts.push(`<text class="t" x="${W.l}" y="${y0 + 13}">${p.title}<tspan class="u" dx="5">${p.unit}</tspan></text>`);
      if (p.key !== "tide") for (let v = 0; v <= hi; v += step) parts.push(`<line class="g" x1="${W.l}" x2="${w - W.r}" y1="${y(v)}" y2="${y(v)}"/><text class="u" x="${W.l - 7}" y="${y(v) + 4}" text-anchor="end">${v}</text>`);
      for (let d = 1; d < DAYS; d++) parts.push(`<line class="g" x1="${x(t0 + d * 24 * HOUR)}" x2="${x(t0 + d * 24 * HOUR)}" y1="${top}" y2="${bottom}"/>`);
      parts.push(`<path d="${area}" fill="${p.ink}" fill-opacity=".14"/><path d="${line}" fill="none" stroke="${p.ink}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`);
      if (p.key === "wind") for (let t = t0 + 6 * HOUR; t < t0 + DAYS * 24 * HOUR; t += 12 * HOUR) {      // morning and evening: which way it blows
        const q = nearest(hours, t); if (q.windDir != null && Math.abs(q.t - t) < HOUR) parts.push(`<g transform="translate(${x(t).toFixed(1)} ${bottom + 11}) rotate(${Math.round(q.windDir + 180)})"><path class="a" d="M0 4.5v-9M-3 -1.5 0-4.5 3-1.5"/></g>`);
      }
      marks.push({ key: p.key, y, ink: p.ink });
      y0 = bottom + (p.key === "wind" ? 24 : 12);
    }
    parts.push(`<line class="n" x1="${x(now)}" x2="${x(now)}" y1="20" y2="${y0 - 8}"/>`);
    plot.innerHTML = `<p class="surf-read" aria-hidden="true"></p><svg width="${w}" height="${y0}" viewBox="0 0 ${w} ${y0}" aria-hidden="true">${parts.join("")}<g class="surf-at"><line class="c" y1="20" y2="${y0 - 8}"/>${marks.map((k) => `<circle r="4" fill="${k.ink}"/>`).join("")}</g></svg>`;
    const at = plot.querySelector(".surf-at"), said = plot.querySelector(".surf-read");
    drawn = { sea, spot, i: 0, chosen, pick(i) { this.show(i); this.chosen = hours[this.i].t; }, show(i) {
      i = Math.max(0, Math.min(hours.length - 1, i)); this.i = i; const q = hours[i], X = x(q.t);
      at.querySelector("line").setAttribute("x1", X); at.querySelector("line").setAttribute("x2", X);
      at.querySelectorAll("circle").forEach((c, n) => { const v = q[marks[n].key]; c.style.display = v == null ? "none" : ""; if (v != null) { c.setAttribute("cx", X); c.setAttribute("cy", marks[n].y(v)); } });
      const when = local(sea, q.t, { weekday: "short", hour: "numeric" }), p = q.period, dir = q.dir, next = sea.hours[sea.hours.indexOf(q) + 1], say = [];
      if (q.swell != null) say.push(`${q.swell.toFixed(1)} m${p == null ? "" : `, ${Math.round(p)} s`}${dir == null ? "" : ` ${compass(dir)}`}`);
      if (q.wind != null) say.push(`wind ${Math.round(q.wind)} km/h${q.windDir == null ? "" : ` ${compass(q.windDir)}`}${q.windDir != null && spot.off != null && Math.cos((q.windDir - spot.off) * Math.PI / 180) > .5 ? ", offshore" : ""}`);
      if (q.tide != null && next && next.t - q.t === HOUR && next.tide != null && next.tide !== q.tide) say.push(`tide ${next.tide > q.tide ? "rising" : "falling"}`);   // no height: the model counts from mean sea level, tide tables don't
      if (!say.length) say.push("no forecast");
      said.innerHTML = `<b>${esc(when)}</b> ${say.map((s) => `<span>${esc(s)}</span>`).join(" ")}`;
      plot.setAttribute("aria-valuemin", 0); plot.setAttribute("aria-valuemax", hours.length - 1); plot.setAttribute("aria-valuenow", i); plot.setAttribute("aria-valuetext", `${when}: ${say.join(", ")}`);
    } };
    const point = (e) => { const t = t0 + (e.clientX - plot.getBoundingClientRect().left - W.l) / (w - W.l - W.r) * DAYS * 24 * HOUR; drawn.pick(hours.indexOf(nearest(hours, t))); };
    plot.onpointermove = plot.onpointerdown = point;
    drawn.show(hours.indexOf(nearest(hours, chosen ?? now)));
    el.querySelector(".surf-from").innerHTML = `Forecast: <a href="https://open-meteo.com/en/docs/marine-weather-api" target="_blank" rel="noopener">Open-Meteo</a>, Météo-France waves${now - sea.at > HOUR ? `, from ${esc(local(sea, sea.at, { weekday: "short", hour: "numeric", minute: "2-digit" }))}` : ""}.${spot.shore ? ` Measured: <a href="https://www.transport.wa.gov.au/marine/charts-warnings-current-conditions/coastal-data-charts/wave-data/cape-naturaliste" target="_blank" rel="noopener">Cape Naturaliste buoy</a>` : ""}`;
  }

  root.SURF = { spotFor, load, now: nowOf, stale, open, renew, close, read };
})(typeof window === "undefined" ? globalThis : window);
