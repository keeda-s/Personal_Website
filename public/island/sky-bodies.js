// Where the sun and the moon really are, for a place and a moment. No drawing here: index.html asks, and puts them in the scene.
//   SKYBODIES.at(date, lat, lon) -> { sun: { az, alt }, moon: { az, alt, tilt, limb, elong, age, lit } }
//   SKYBODIES.next(date, lat, lon) -> { rises: true or false, at: date } the moon's next rise or set (null if none in a month)
//   SKYBODIES.ahead(sky) -> the one of sky.sun and sky.moon that the page opens towards
//   SKYBODIES.placeOf(zone) -> { name, lat, lon, sky, exact } from a time zone: lat, lon are open water, for the sea; sky is the
//                              city's own { lat, lon }, for everything up there. Both null for a zone we have no city for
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
    for (let t = from + step; t < from + 30 * 86400000; t += step) {
      if (up(t) === was) continue;
      let a = t - step, b = t;
      while (b - a > 15000) { const c = (a + b) / 2; if (up(c) === was) a = c; else b = c; }
      return { rises: !was, at: new Date(b) };
    }
    return null;
  }
  // the height at which the last of the sun's disc is gone from the picture
  const SUN_GONE = -.06, TWILIGHT = -.21;
  // what can be seen comes first; with neither up, the last or first light, and in the dark the place where the moon is
  const ahead = ({ sun, moon }) => (sun.alt > SUN_GONE ? sun : moon.alt > 0 ? moon : sun.alt > TWILIGHT ? sun : moon);

  // zone: name, the city, and the nearest open water to it
  const ZONES = {
    "Australia/Perth": ["Perth", -31.95, 115.86, -31.95, 115.70], "Australia/Sydney": ["Sydney", -33.87, 151.21, -33.87, 151.30], "Australia/Melbourne": ["Melbourne", -37.81, 144.96, -38.40, 144.80],
    "Australia/Brisbane": ["Brisbane", -27.47, 153.03, -27.45, 153.50], "Australia/Adelaide": ["Adelaide", -34.93, 138.6, -34.93, 138.45], "Australia/Darwin": ["Darwin", -12.46, 130.84, -12.40, 130.78],
    "Australia/Hobart": ["Hobart", -42.88, 147.33, -43.00, 147.45], "Pacific/Auckland": ["Auckland", -36.85, 174.76, -36.85, 174.85], "Asia/Manila": ["Manila", 14.6, 120.98, 14.55, 120.90],
    "Asia/Singapore": ["Singapore", 1.35, 103.82, 1.22, 103.85], "Asia/Jakarta": ["Jakarta", -6.21, 106.85, -6.05, 106.85], "Asia/Makassar": ["Bali", -8.65, 115.22, -8.75, 115.15],
    "Asia/Tokyo": ["Tokyo", 35.68, 139.69, 35.30, 139.80], "Asia/Seoul": ["Seoul", 37.57, 126.98, 37.45, 126.45], "Asia/Shanghai": ["Shanghai", 31.23, 121.47, 31.20, 122.00],
    "Asia/Hong_Kong": ["Hong Kong", 22.32, 114.17, 22.22, 114.20], "Asia/Taipei": ["Taipei", 25.03, 121.57, 25.20, 121.40], "Asia/Bangkok": ["Bangkok", 13.76, 100.5, 13.30, 100.85],
    "Asia/Ho_Chi_Minh": ["Ho Chi Minh City", 10.82, 106.63, 10.30, 107.10], "Asia/Kuala_Lumpur": ["Kuala Lumpur", 3.14, 101.69, 3.00, 101.25], "Asia/Kolkata": ["Mumbai", 19.08, 72.88, 18.95, 72.75],
    "Asia/Colombo": ["Colombo", 6.93, 79.86, 6.90, 79.80], "Asia/Dubai": ["Dubai", 25.2, 55.27, 25.25, 55.20], "Asia/Karachi": ["Karachi", 24.86, 67.01, 24.78, 66.95],
    "Asia/Jerusalem": ["Tel Aviv", 32.09, 34.78, 32.08, 34.74], "Indian/Maldives": ["Malé", 4.18, 73.51, 4.17, 73.50], "Pacific/Fiji": ["Fiji", -18.14, 178.44, -18.15, 178.40],
    "Pacific/Honolulu": ["Honolulu", 21.31, -157.86, 21.25, -157.85], "Europe/London": ["London", 51.51, -0.13, 50.80, -0.15], "Europe/Dublin": ["Dublin", 53.35, -6.26, 53.33, -6.10],
    "Europe/Lisbon": ["Lisbon", 38.72, -9.14, 38.68, -9.45], "Europe/Madrid": ["Madrid", 40.42, -3.7, 41.35, 2.25], "Europe/Paris": ["Paris", 48.86, 2.35, 49.50, 0.00],
    "Europe/Berlin": ["Berlin", 52.52, 13.405, 54.10, 8.40], "Europe/Amsterdam": ["Amsterdam", 52.37, 4.9, 52.40, 4.50], "Europe/Brussels": ["Brussels", 50.85, 4.35, 51.25, 2.90],
    "Europe/Rome": ["Rome", 41.9, 12.5, 41.70, 12.20], "Europe/Athens": ["Athens", 37.98, 23.73, 37.90, 23.60], "Europe/Oslo": ["Oslo", 59.91, 10.75, 59.85, 10.60],
    "Europe/Stockholm": ["Stockholm", 59.33, 18.07, 59.30, 18.40], "Europe/Copenhagen": ["Copenhagen", 55.68, 12.57, 55.70, 12.65], "Europe/Istanbul": ["Istanbul", 41.01, 28.98, 41.00, 28.95],
    "Africa/Johannesburg": ["Durban", -29.86, 31.03, -29.90, 31.10], "Africa/Cairo": ["Cairo", 30.04, 31.24, 31.25, 29.90], "Africa/Lagos": ["Lagos", 6.52, 3.38, 6.35, 3.40],
    "Africa/Nairobi": ["Nairobi", -1.29, 36.82, -4.07, 39.75], "Africa/Casablanca": ["Casablanca", 33.57, -7.59, 33.62, -7.65], "America/New_York": ["New York", 40.71, -74.01, 40.55, -73.90],
    "America/Chicago": ["Chicago", 41.88, -87.63, 41.90, -87.55], "America/Denver": ["Denver", 39.74, -104.99, 39.74, -104.99], "America/Phoenix": ["Phoenix", 33.45, -112.07, 33.45, -112.07],
    "America/Los_Angeles": ["Los Angeles", 34.05, -118.24, 33.95, -118.50], "America/Vancouver": ["Vancouver", 49.28, -123.12, 49.30, -123.25], "America/Anchorage": ["Anchorage", 61.22, -149.9, 61.15, -150.00],
    "America/Halifax": ["Halifax", 44.65, -63.57, 44.60, -63.50], "America/Toronto": ["Toronto", 43.65, -79.38, 43.62, -79.38], "America/Mexico_City": ["Mexico City", 19.43, -99.13, 19.43, -99.13],
    "America/Sao_Paulo": ["São Paulo", -23.55, -46.63, -24.00, -46.30], "America/Argentina/Buenos_Aires": ["Buenos Aires", -34.6, -58.38, -34.60, -58.30], "America/Lima": ["Lima", -12.05, -77.04, -12.10, -77.10],
    "America/Santiago": ["Santiago", -33.45, -70.67, -33.00, -71.65], "America/Costa_Rica": ["Costa Rica", 9.93, -84.08, 9.60, -84.65], "America/Puerto_Rico": ["Puerto Rico", 18.47, -66.11, 18.48, -66.10],
  };
  const OLD = { "Asia/Calcutta": "Asia/Kolkata", "Asia/Saigon": "Asia/Ho_Chi_Minh", "America/Buenos_Aires": "America/Argentina/Buenos_Aires" };   // names some browsers still give
  function placeOf(zone) {
    const z = ZONES[OLD[zone] || zone];
    return z ? { name: z[0], lat: z[3], lon: z[4], sky: { lat: z[1], lon: z[2] }, exact: false }
      : { name: (zone.split("/").pop() || "").replace(/_/g, " "), lat: null, lon: null, sky: null, exact: false };
  }
  root.SKYBODIES = { at, next, ahead, placeOf, SUN_GONE };
})(typeof window === "undefined" ? globalThis : window);
