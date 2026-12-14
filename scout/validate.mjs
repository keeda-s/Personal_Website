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
const ids = new Set();
(d.events || []).forEach((e, i) => {
  const at = `events[${i}]${e && e.id ? ` (${e.id})` : ""}`;
  if (!e || typeof e !== "object") return errs.push(`${at}: not an object`);
  for (const k of ["id", "kind", "title", "blurb"]) if (typeof e[k] !== "string" || !e[k].trim()) errs.push(`${at}: ${k} is required`);
  if (ids.has(e.id)) errs.push(`${at}: duplicate id`); ids.add(e.id);
  if (!iso(e.start) || !iso(e.end)) errs.push(`${at}: start and end must be UTC ISO times`);
  else if (Date.parse(e.end) <= Date.parse(e.start)) errs.push(`${at}: end is before start`);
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
