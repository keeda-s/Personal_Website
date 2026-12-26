// Checks public/island/sky-events.json against the contract in scout/README.md. Exit code 1 on problems.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const path = process.argv[2] || fileURLToPath(new URL("../public/island/sky-events.json", import.meta.url));
const errs = [];
let d;
try { d = JSON.parse(readFileSync(path, "utf8")); } catch (e) { console.error(`Can't read ${path}: ${e.message}`); process.exit(1); }
const iso = (v) => typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(\.\d+)?Z$/.test(v) && !isNaN(Date.parse(v));
if (d.version !== 1) errs.push("version must be 1");
if (!iso(d.updated)) errs.push("updated must be a UTC ISO time");
if (!Array.isArray(d.events)) errs.push("events must be a list");
// A file that passes here goes live with no one reading it (.github/workflows/sky-picks.yml), so this
// also refuses what a reviewer would: markup, links that aren't https, fields the scene doesn't know,
// an event with no source, and one that is over or would stay up for weeks.
const only = (o, keys, at) => { for (const k of Object.keys(o || {})) if (!keys.includes(k)) errs.push(`${at}: unknown field ${k}`); };
const texts = (v) => typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(texts) : [];
if (texts(d).some((v) => /[<>\u0000-\u001f]/.test(v))) errs.push("no markup or control characters in any text");
only(d, ["version", "updated", "by", "location", "events"], "file");
const BODIES = ["moon", "mercury", "venus", "mars", "jupiter", "saturn"];
const ids = new Set();
(d.events || []).forEach((e, i) => {
  const at = `events[${i}]${e && e.id ? ` (${e.id})` : ""}`;
  if (!e || typeof e !== "object") return errs.push(`${at}: not an object`);
  for (const k of ["id", "kind", "title", "blurb"]) if (typeof e[k] !== "string" || !e[k].trim()) errs.push(`${at}: ${k} is required`);
  only(e, ["id", "kind", "title", "blurb", "when", "start", "end", "peak", "strength", "scene", "source", "bodies"], at);
  only(e.scene, ["radiant", "at"], `${at} scene`);
  if (!/^https:\/\/[^\s"'<>]+$/.test(e.source || "")) errs.push(`${at}: source must be an https link`);
  if (typeof e.kind === "string" && !/^[a-z][a-z-]{1,30}$/.test(e.kind)) errs.push(`${at}: kind must be lower-case words with dashes`);
  // who is meeting decides where it is drawn (at the scene's moon or not), so it can't be left to the title
  if (e.kind === "conjunction") {
    if (!(Array.isArray(e.bodies) && e.bodies.length === 2 && e.bodies[0] !== e.bodies[1] && e.bodies.every((b) => BODIES.includes(b)))) errs.push(`${at}: a conjunction needs bodies: the two that meet, from ${BODIES.join(", ")}`);
  } else if (e.kind === "planets") {      // what is drawn comes from here alone, so a wrong or missing name would put a wrong planet in the sky
    const known = BODIES.filter((b) => b !== "moon");
    if (!(Array.isArray(e.bodies) && e.bodies.length >= 1 && e.bodies.length <= 3 && new Set(e.bodies).size === e.bodies.length && e.bodies.every((b) => known.includes(b)))) errs.push(`${at}: planets needs bodies: one to three different ones, from ${known.join(", ")}`);
  } else if (e.bodies != null) errs.push(`${at}: bodies is only for a conjunction or planets`);
  if (e.when != null && (typeof e.when !== "string" || e.when.length > 60)) errs.push(`${at}: when must be a short phrase`);
  if (ids.has(e.id)) errs.push(`${at}: duplicate id`); ids.add(e.id);
  if (!iso(e.start) || !iso(e.end)) errs.push(`${at}: start and end must be UTC ISO times`);
  else if (Date.parse(e.end) <= Date.parse(e.start)) errs.push(`${at}: end is before start`);
  else if (Date.parse(e.end) - Date.parse(e.start) > 14 * 864e5) errs.push(`${at}: shown for more than 14 days`);
  else if (iso(d.updated) && Date.parse(e.end) <= Date.parse(d.updated)) errs.push(`${at}: already over when the file was written`);
  if (e.peak != null && !iso(e.peak)) errs.push(`${at}: peak must be a UTC ISO time`);
  if (e.strength != null && !(e.strength >= 0 && e.strength <= 1)) errs.push(`${at}: strength must be 0..1`);
  if (typeof e.title === "string" && e.title.split(/\s+/).length > 6) errs.push(`${at}: title is too long (2 to 5 words)`);
  if (typeof e.blurb === "string" && e.blurb.length > 240) errs.push(`${at}: blurb is ${e.blurb.length} characters (keep it under about 220)`);
  const pt = e.scene && (e.scene.radiant || e.scene.at);
  if (pt && !(Array.isArray(pt) && pt.length === 2 && pt.every((v) => typeof v === "number" && v >= 0 && v <= 1))) errs.push(`${at}: scene position must be [x, y] in 0..1`);
});
if ((d.events || []).length > 3) errs.push(`${d.events.length} events: three at most`);
if (errs.length) { console.error(errs.map((x) => "- " + x).join("\n")); process.exit(1); }
console.log(`OK: ${d.events.length} event(s), updated ${d.updated}`);
