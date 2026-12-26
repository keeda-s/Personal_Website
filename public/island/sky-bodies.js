// Where the sun and the moon really are, for a place and a moment. No drawing here: index.html asks, and puts them in the scene.
//   SKYBODIES.at(date, lat, lon) -> { sun: { az, alt }, moon: { az, alt, tilt, limb, elong, age, lit } }
//   SKYBODIES.next(date, lat, lon) -> { rises: true or false, at: date } the moon's next rise or set within a day or so, or null
// Angles are in radians. az runs clockwise from north; alt is how high it stands, seen from the ground (the moon is near enough for
// that to matter by a degree). tilt turns a north-up moon the way it hangs in this sky, clockwise; limb is the side the sun lights,
// from north through east; elong how far it stands from the sun. age and lit: how far through its month, 0 to 1, and how much is lit.
// Good to about a tenth of a degree for the sun and a third for the moon (Meeus, Astronomical Algorithms, the largest terms).
(function (root) {
  "use strict";
  const R = Math.PI / 180, { sin, cos, tan, atan2, asin, acos } = Math;
  const TILT = 23.4375 * R;
  const equatorial = (lon, lat) => ({
    ra: atan2(sin(lon) * cos(TILT) - tan(lat) * sin(TILT), cos(lon)),
    dec: asin(sin(lat) * cos(TILT) + cos(lat) * sin(TILT) * sin(lon)),
  });
  function sunAt(d) {
    const g = (357.529 + .98560028 * d) * R;
    const lon = (280.459 + .98564736 * d + 1.915 * sin(g) + .020 * sin(2 * g)) * R;
    return { lon, ...equatorial(lon, 0) };
  }
  function moonAt(d) {
    const L = 218.316 + 13.17639648 * d, M = (134.963 + 13.06499295 * d) * R, S = (357.529 + .98560028 * d) * R;
    const D = (297.850 + 12.19074912 * d) * R, F = (93.272 + 13.22935024 * d) * R;
    const lon = (L + 6.289 * sin(M) + 1.274 * sin(2 * D - M) + .658 * sin(2 * D) + .214 * sin(2 * M) - .185 * sin(S) - .114 * sin(2 * F)
      + .059 * sin(2 * D - 2 * M) + .057 * sin(2 * D - S - M) + .053 * sin(2 * D + M) + .046 * sin(2 * D - S) - .041 * sin(S - M) - .035 * sin(D) - .030 * sin(S + M)) * R;
    const lat = (5.128 * sin(F) + .281 * sin(M + F) + .278 * sin(M - F) + .173 * sin(2 * D - F) + .055 * sin(2 * D - M + F) + .046 * sin(2 * D - M - F) + .033 * sin(2 * D + F)) * R;
    const parallax = (.9508 + .0518 * cos(M) + .0095 * cos(2 * D - M) + .0078 * cos(2 * D) + .0028 * cos(2 * M)) * R;
    return { lon, parallax, ...equatorial(lon, lat) };
  }
  const days = (date) => date.getTime() / 86400000 + 2440587.5 - 2451545;
  function inSky(b, d, lat, lon) {
    const H = (280.46061837 + 360.98564736629 * d + lon) * R - b.ra, sinAlt = sin(lat * R) * sin(b.dec) + cos(lat * R) * cos(b.dec) * cos(H);
    return { H, alt: asin(sinAlt), az: atan2(-sin(H) * cos(b.dec), sin(b.dec) * cos(lat * R) - cos(b.dec) * cos(H) * sin(lat * R)) };
  }
  const onGround = (m, p) => p.alt - m.parallax * cos(p.alt);
  function at(date, lat, lon) {
    const d = days(date), s = sunAt(d), m = moonAt(d), sun = inSky(s, d, lat, lon), moon = inSky(m, d, lat, lon), dra = s.ra - m.ra;
    const elong = acos(Math.max(-1, Math.min(1, sin(s.dec) * sin(m.dec) + cos(s.dec) * cos(m.dec) * cos(dra)))), full = 2 * Math.PI;
    return {
      sun: { az: sun.az, alt: sun.alt },
      moon: {
        az: moon.az, alt: onGround(m, moon), elong, lit: (1 - cos(elong)) / 2,
        tilt: atan2(sin(moon.H) * cos(lat * R), sin(lat * R) * cos(m.dec) - cos(lat * R) * sin(m.dec) * cos(moon.H)),
        limb: atan2(cos(s.dec) * sin(dra), sin(s.dec) * cos(m.dec) - cos(s.dec) * sin(m.dec) * cos(dra)),
        age: ((((m.lon - s.lon) / full) % 1) + 1) % 1,
      },
    };
  }
  // the moon counts as risen when its upper edge shows, lifted a little by the air
  function next(date, lat, lon) {
    const up = (t) => { const d = days(new Date(t)), m = moonAt(d); return onGround(m, inSky(m, d, lat, lon)) > -.83 * R; };
    const from = date.getTime(), was = up(from), step = 600000;
    for (let t = from + step; t < from + 25.5 * 3600000; t += step) {
      if (up(t) === was) continue;
      let a = t - step, b = t;
      while (b - a > 15000) { const c = (a + b) / 2; if (up(c) === was) a = c; else b = c; }
      return { rises: !was, at: new Date(b) };
    }
    return null;
  }
  root.SKYBODIES = { at, next };
})(typeof window === "undefined" ? globalThis : window);
