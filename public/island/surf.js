// The sea where you are: what it does now, for the card on the clock, and a week of it in charts.
//   SURF.spotFor(place)  -> { name, lat, lon } the water to report on for a place from sky-bodies.js, or null
//   SURF.load(spot)      -> the sea there: { now: { swell, tide, wind }, hours: [...] }; throws when the wave service is silent
//   SURF.open(sea, spot, back), SURF.close()   the forecast; `back` gets the keyboard again when it closes
// Every number here is a model's. The swell and not the whole sea is what is shown: it is what a surfer rides, and the red line of
// the Department of Transport's chart. Off Cape Naturaliste the model kept within .24 m of that line on average (25 to 28 Dec 2026).
(function (root) {
  const HOUR = 3600000, DAYS = 7;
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
    const off = (m.utc_offset_seconds || 0) * 1000, at = nearest(hours, now), out = {};
    if (at && at.swell != null) out.swell = { h: at.swell, p: at.period, dir: at.dir };
    if (at && at.wind != null) out.wind = { s: at.wind, dir: at.windDir, g: at.gust };
    const turn = nextTurn(hours, now); if (turn) out.tide = turn;
    return { state: "ok", at: now, off, now: out, hours };
  }
  const nearest = (hours, t) => hours.reduce((best, x) => (!best || Math.abs(x.t - t) < Math.abs(best.t - t) ? x : best), null);
  // the next high or low water: a parabola through the turning hour gives its time to within minutes
  function nextTurn(hours, now) {
    const i = hours.findIndex((x) => x.t > now) - 1, lv = hours.map((x) => x.tide);
    if (i < 0 || lv[i] == null || lv[i + 1] == null) return null;
    const rising = lv[i + 1] > lv[i]; let j = i + 1;
    while (j < lv.length - 1 && lv[j + 1] != null && (rising ? lv[j + 1] > lv[j] : lv[j + 1] < lv[j])) j++;
    const a = lv[j - 1], b = lv[j], c = lv[j + 1] ?? b, den = a - 2 * b + c, shift = den ? .5 * (a - c) / den : 0;
    return { rising, next: hours[j].t + Math.max(-.5, Math.min(.5, shift)) * HOUR };
  }
  async function load(spot) {
    const key = `island-surf:${spot.lat.toFixed(2)},${spot.lon.toFixed(2)}`, now = Date.now();
    try { const c = JSON.parse(localStorage.getItem(key) || "null"); if (c && now - c.at < HOUR / 4) return c; } catch (e) {}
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
    if (!sea.now.swell) throw new Error("no waves");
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
      if (far && drawn && e.target.id === "surfPlot") { e.preventDefault(); e.stopPropagation(); drawn.show(drawn.i + far); }
      if (e.key === "Tab") { const f = [...el.querySelectorAll("button, a[href], [tabindex='0']")], a = f[0], z = f[f.length - 1], on = document.activeElement; if (e.shiftKey ? on === a : on === z) { e.preventDefault(); (e.shiftKey ? z : a).focus(); } }
    });
    addEventListener("resize", () => { if (el.classList.contains("open") && drawn) draw(drawn.sea, drawn.spot, drawn.i); });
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
  function close() {
    if (!el || !el.classList.contains("open")) return;
    el.classList.remove("open"); el.inert = true; drawn = null; if (back) back.focus({ preventScroll: true });
  }

  function draw(sea, spot, keep) {
    const now = Date.now(), t0 = dayStart(sea, now), hours = sea.hours.filter((x) => x.t >= t0 && x.t <= t0 + DAYS * 24 * HOUR && x.swell != null);
    const plot = el.querySelector("#surfPlot"), first = nearest(hours, now);
    el.querySelector(".surf-now").innerHTML = first ? `<b>${first.swell.toFixed(1)} m</b> of swell now${first.period == null ? "" : `, ${Math.round(first.period)} s`}${first.dir == null ? "" : ` from the ${compass(first.dir)}`}` : "";
    if (!first) { plot.innerHTML = ""; drawn = null; return; }
    const w = plot.clientWidth, x = (t) => W.l + (t - t0) / (DAYS * 24 * HOUR) * (w - W.l - W.r);
    // the day strip stands over the charts, a column to a day: the biggest swell of its daylight hours
    const days = [];
    for (let d = 0; d < DAYS; d++) {
      const a = t0 + d * 24 * HOUR, own = hours.filter((q) => q.t >= a + 6 * HOUR && q.t <= a + 18 * HOUR);
      const top = own.reduce((best, q) => (!best || q.swell > best.swell ? q : best), null), p = top && top.period, dir = top && top.dir;
      days.push(`<div><span>${d ? esc(local(sea, a, { weekday: "short" })) : "Today"}</span>${top ? `<b>${top.swell.toFixed(1)}<i> m</i></b><small>${dir == null ? "" : arrow(dir)}${p == null ? "" : `${Math.round(p)} s`}</small>` : ""}</div>`);
    }
    el.querySelector(".surf-days").innerHTML = days.join("");
    let y0 = 0; const parts = [], marks = [];
    for (const p of PLOTS) {
      const vals = hours.map((q) => q[p.key]).filter((v) => v != null); if (!vals.length) continue;
      const top = y0 + 24, bottom = top + p.h, hi0 = Math.max(p.floor, ...vals), lo = p.key === "tide" ? Math.min(...vals) : 0;
      const step = p.step.find((s) => (hi0 - lo) / s <= 4) || p.step[p.step.length - 1], hi = p.key === "tide" ? hi0 : Math.ceil(hi0 / step) * step;
      const y = (v) => bottom - (v - lo) / (hi - lo || 1) * p.h, line = (key) => { let up = true; return hours.map((q) => { if (q[key] == null) { up = true; return ""; } const s = `${up ? "M" : "L"}${x(q.t).toFixed(1)} ${y(q[key]).toFixed(1)}`; up = false; return s; }).join(""); };
      const area = (key) => { const own = hours.filter((q) => q[key] != null); return own.length ? `M${x(own[0].t).toFixed(1)} ${bottom}${own.map((q) => `L${x(q.t).toFixed(1)} ${y(q[key]).toFixed(1)}`).join("")}L${x(own[own.length - 1].t).toFixed(1)} ${bottom}Z` : ""; };
      parts.push(`<text class="t" x="${W.l}" y="${y0 + 13}">${p.title}<tspan class="u" dx="5">${p.unit}</tspan></text>`);
      if (p.key !== "tide") for (let v = 0; v <= hi; v += step) parts.push(`<line class="g" x1="${W.l}" x2="${w - W.r}" y1="${y(v)}" y2="${y(v)}"/><text class="u" x="${W.l - 7}" y="${y(v) + 4}" text-anchor="end">${v}</text>`);
      for (let d = 1; d < DAYS; d++) parts.push(`<line class="g" x1="${x(t0 + d * 24 * HOUR)}" x2="${x(t0 + d * 24 * HOUR)}" y1="${top}" y2="${bottom}"/>`);
      parts.push(`<path d="${area(p.key)}" fill="${p.ink}" fill-opacity=".14"/><path d="${line(p.key)}" fill="none" stroke="${p.ink}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`);
      if (p.key === "wind") for (let t = t0 + 6 * HOUR; t < t0 + DAYS * 24 * HOUR; t += 12 * HOUR) {      // morning and evening: which way it blows
        const q = nearest(hours, t); if (q.windDir != null && Math.abs(q.t - t) < HOUR) parts.push(`<g transform="translate(${x(t).toFixed(1)} ${bottom + 11}) rotate(${Math.round(q.windDir + 180)})"><path class="a" d="M0 4.5v-9M-3 -1.5 0-4.5 3-1.5"/></g>`);
      }
      marks.push({ key: p.key, y, ink: p.ink });
      y0 = bottom + (p.key === "wind" ? 24 : 12);
    }
    parts.push(`<line class="n" x1="${x(now)}" x2="${x(now)}" y1="20" y2="${y0 - 8}"/>`);
    plot.innerHTML = `<p class="surf-read" aria-hidden="true"></p><svg width="${w}" height="${y0}" viewBox="0 0 ${w} ${y0}" aria-hidden="true">${parts.join("")}<g class="surf-at"><line class="c" y1="20" y2="${y0 - 8}"/>${marks.map((k) => `<circle r="4" fill="${k.ink}"/>`).join("")}</g></svg>`;
    const at = plot.querySelector(".surf-at"), said = plot.querySelector(".surf-read");
    drawn = { sea, spot, i: 0, show(i) {
      i = Math.max(0, Math.min(hours.length - 1, i)); this.i = i; const q = hours[i], X = x(q.t);
      at.querySelector("line").setAttribute("x1", X); at.querySelector("line").setAttribute("x2", X);
      at.querySelectorAll("circle").forEach((c, n) => { const v = q[marks[n].key]; c.style.display = v == null ? "none" : ""; if (v != null) { c.setAttribute("cx", X); c.setAttribute("cy", marks[n].y(v)); } });
      const when = local(sea, q.t, { weekday: "short", hour: "numeric" }), p = q.period, dir = q.dir;
      const say = [`${q.swell.toFixed(1)} m${p == null ? "" : `, ${Math.round(p)} s`}${dir == null ? "" : ` ${compass(dir)}`}`];
      if (q.wind != null) say.push(`wind ${Math.round(q.wind)} km/h ${compass(q.windDir)}${spot.off != null && Math.cos((q.windDir - spot.off) * Math.PI / 180) > .5 ? ", offshore" : ""}`);
      { const a = hours[i + 1] ? q : hours[i - 1], b = hours[i + 1] || q; if (a && a.tide != null && b.tide != null) say.push(`tide ${b.tide > a.tide ? "rising" : "falling"}`); }   // no height: the model counts from mean sea level, tide tables don't
      said.innerHTML = `<b>${esc(when)}</b> ${say.map((s) => `<span>${esc(s)}</span>`).join(" ")}`;
      plot.setAttribute("aria-valuemin", 0); plot.setAttribute("aria-valuemax", hours.length - 1); plot.setAttribute("aria-valuenow", i); plot.setAttribute("aria-valuetext", `${when}: ${say.join(", ")}`);
    } };
    const point = (e) => { const t = t0 + (e.clientX - plot.getBoundingClientRect().left - W.l) / (w - W.l - W.r) * DAYS * 24 * HOUR; drawn.show(hours.indexOf(nearest(hours, t))); };
    plot.onpointermove = plot.onpointerdown = point;
    drawn.show(keep ?? hours.indexOf(first));
    el.querySelector(".surf-from").innerHTML = `Forecast: <a href="https://open-meteo.com/en/docs/marine-weather-api" target="_blank" rel="noopener">Open-Meteo</a>, Météo-France waves.${spot.shore ? ` Measured: <a href="https://www.transport.wa.gov.au/marine/charts-warnings-current-conditions/coastal-data-charts/wave-data/cape-naturaliste" target="_blank" rel="noopener">Cape Naturaliste buoy</a>` : ""}`;
  }

  root.SURF = { spotFor, load, open, close, read };
})(typeof window === "undefined" ? globalThis : window);
