'use strict';
/* The fleet kitchen: draws the fleet feed (feed/events.json, docs/FEED.md) as a working kitchen.
   No build step, no framework. Everything that moves is one line of the feed.
   Sections: rules · data · cast · tickets · health · choreography · step · scene · panels · cards · boot */
(() => {
const $ = id => document.getElementById(id), cv = $('cv'), g = cv.getContext('2d');

/* ---------- rules you may want to tune ---------- */
const RULES = {
  quietH: {builder: 3, reviewer: 1.5, planner: 4, any: 3},   // amber: silent this long while its work waits
  downH: {builder: 8, reviewer: 6, planner: 12, any: 8},     // red: still silent
  boilH: 3,        // a ticket cooking this long boils over
  coldH: 1.5,      // a plate at the pass this long with no verdict goes cold
  cobwebD: 7,      // a ticket waiting on the owner this many days grows a cobweb
  readyTarget: 3,  // the planner has work while fewer ready tickets than this wait
  walk: 215, stride: 58,   // world px a second at 1x, and ground covered per walk frame: a step is two frames, about 0.4 of a body height, so just under two steps a second
  breakMin: 10, cardsMin: 60, sleepH: 5, maxBottles: 6,       // the back-door ladder (first bottle after 2 h)
  replayH: 8, pollS: 60, freshMin: 15,
};
const VENDOR = {claude: 'Claude', codex: 'ChatGPT', openrouter: 'OpenRouter', other: 'Other'};
const PAL = ['#ff8fb1', '#6fd3ff', '#ffd166', '#9be28a', '#c9a6ff', '#ff9f6b'];
const PLACE = {backlog: 'on the cork board', ready: 'on the rail', build: 'cooking', review: 'at the pass', blocked: 'on the re-think tray', owner: 'waiting on you', ship: 'served', drop: 'binned'};
const SHOUT = {build: 'Mine!', review: 'Plate up!', ship: 'Service!', blocked: 'Re-think', ready: 'Order up!', backlog: 'New order', drop: 'Bin it', owner: 'For Keeda'};

/* ---------- world ---------- */
const AX = 560, WW = 2608, WH = 760, FEET = 728, K = x => x + AX;   // the alley is the first 560 px
const POTS = [490, 607, 712].map(K), STOVE = [POTS[0] - 110, POTS[1], POTS[2] + 110], SLOT = {opus: 0, sol: 1, sonnet: 2}, STOVE_Y = 78, PASSX = [925, 980, 1105, 1170, 1232].map(K);
const DOOR_IN = AX + 26, DOOR_OUT = 476;
const SPOTS = [{x: 150, seat: 1, dir: 1, lift: 9}, {x: 300, seat: 1, dir: -1, lift: 9}, {x: 64, seat: 1, dir: 1, lift: -13}, {x: 404, seat: 1, dir: -1, lift: -13}, {x: 508, dir: -1, lift: -6}];   // out the back, in two rows: 0 and 1 share the card table in front, the rest sit or lean nearer the wall
const liftOf = a => { const sp = SPOTS[a.spot]; return sp && sp.lift && a.x < AX ? sp.lift * clamp(1 - Math.abs(a.x - sp.x) / 90, 0, 1) : 0; };
const META = {"opus":{"H":437,"f":[{"w":165,"h":435,"ax":83.7,"x":0},{"w":102,"h":436,"ax":53.7,"x":171},{"w":198,"h":437,"ax":98.7,"x":279},{"w":238,"h":435,"ax":50.6,"hx":163.4,"hy":290,"x":483},{"w":314,"h":435,"ax":84.1,"hx":164.9,"hy":304,"x":727},{"w":265,"h":437,"ax":78.8,"hx":136.2,"hy":381,"x":1047},{"w":222,"h":331,"ax":111.0,"x":1318,"d":-1},{"w":235,"h":298,"ax":117.5,"x":1546,"d":1},{"w":201,"h":433,"ax":111.0,"x":1787},{"w":163,"h":435,"ax":63.0,"x":1994},{"w":168,"h":436,"ax":86.0,"x":2163}],"sit":6,"zz":7,"walk":[8,9,10]},"sol":{"H":436,"f":[{"w":154,"h":435,"ax":78.2,"x":0},{"w":121,"h":434,"ax":75.2,"x":160},{"w":194,"h":434,"ax":97.0,"x":287},{"w":227,"h":435,"ax":56.4,"hx":147.6,"hy":292,"x":487},{"w":148,"h":435,"ax":74.2,"hx":0.0,"hy":0,"x":720},{"w":203,"h":436,"ax":98.5,"hx":0.0,"hy":0,"x":874},{"w":229,"h":331,"ax":114.5,"x":1083,"d":1},{"w":253,"h":315,"ax":126.5,"x":1318,"d":1},{"w":203,"h":434,"ax":103.0,"x":1577},{"w":120,"h":435,"ax":68.0,"x":1786},{"w":172,"h":434,"ax":80.5,"x":1912}],"sit":6,"zz":7,"walk":[8,9,10]},"sonnet":{"H":427,"f":[{"w":157,"h":426,"ax":78.4,"x":0},{"w":109,"h":423,"ax":51.0,"x":163},{"w":179,"h":423,"ax":89.1,"x":278},{"w":220,"h":423,"ax":52.9,"hx":145.1,"hy":285,"x":463},{"w":320,"h":426,"ax":79.8,"hx":170.2,"hy":300,"x":689},{"w":286,"h":427,"ax":79.8,"hx":146.2,"hy":360,"x":1015},{"w":225,"h":324,"ax":112.5,"x":1307,"d":1},{"w":230,"h":283,"ax":115.0,"x":1538,"d":1},{"w":178,"h":419,"ax":98.0,"x":1774},{"w":173,"h":426,"ax":69.0,"x":1958},{"w":170,"h":426,"ax":95.5,"x":2137}],"sit":6,"zz":7,"walk":[8,9,10]},"planner":{"H":384,"f":[{"w":140,"h":382,"ax":70.9,"x":0},{"w":104,"h":384,"ax":62.7,"x":146},{"w":178,"h":384,"ax":88.9,"x":256},{"w":218,"h":383,"ax":54.4,"hx":141.6,"hy":261,"x":440},{"w":172,"h":290,"ax":86.0,"x":664,"d":-1},{"w":181,"h":253,"ax":90.5,"x":842,"d":-1},{"w":178,"h":382,"ax":97.5,"x":1029},{"w":124,"h":382,"ax":58.0,"x":1213},{"w":149,"h":382,"ax":74.0,"x":1343}],"sit":4,"zz":5,"walk":[6,7,8]},"reviewer":{"H":459,"f":[{"w":188,"h":459,"ax":94.6,"x":0},{"w":111,"h":457,"ax":55.7,"x":194},{"w":204,"h":456,"ax":103.6,"x":311},{"w":226,"h":457,"ax":53.7,"hx":149.3,"hy":305,"x":521},{"w":236,"h":349,"ax":118.0,"x":753,"d":1},{"w":257,"h":334,"ax":128.5,"x":995,"d":1},{"w":211,"h":459,"ax":115.0,"x":1258},{"w":197,"h":459,"ax":63.0,"x":1475},{"w":186,"h":457,"ax":93.5,"x":1678}],"sit":4,"zz":5,"walk":[6,7,8]},"waiter":{"H":405,"f":[{"w":153,"h":405,"ax":76.7,"x":0},{"w":81,"h":400,"ax":41.5,"x":159},{"w":196,"h":400,"ax":97.7,"x":246},{"w":197,"h":399,"ax":43.0,"hx":134.0,"hy":277,"x":448},{"w":192,"h":404,"ax":109.0,"x":651},{"w":104,"h":405,"ax":41.5,"x":849},{"w":170,"h":405,"ax":81.5,"x":959}],"walk":[4,5,6]}};

const VT = (n, w = 600) => `${w} ${n}px Inter,system-ui,sans-serif`, NUM = n => `600 ${n}px "Barlow Condensed",Inter,system-ui,sans-serif`, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), rnd = (a, b) => a + Math.random() * (b - a), lerp = (a, b, k) => a + (b - a) * k;
const ago = ms => { const m = Math.max(0, Math.round(ms / 6e4)); if (m < 60) return `${m} min`; const h = Math.floor(m / 60); return h < 48 ? `${h} h${h < 10 && m % 60 ? ` ${m % 60} m` : ''}` : `${Math.floor(h / 24)} d`; };
const short = label => label.replace(/^agent:\s*/i, '').replace(/\s+(low|medium|high|xhigh|max)$/i, '');
const hhmm = t => new Date(t).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'});

/* ---------- data: the feed, flattened ---------- */
let P = [], INFO = {}, START = [], EV = [], SINCE = 0, UNTIL = 0, GEN = 0, MEM = {}, SEAT = {}, VEND = {}, PLAN_ACTS = [], RUNS = [], UNREACH = [];
// A worker is a seat of the registry, whatever label it signed with: a seat that moved to a newer model
// is still one worker, judged on everything it did. A label with no seat is a worker of its own (a guest).
const who = label => SEAT[label.toLowerCase()] || label.toLowerCase();
// A ticket is "<repo>#<number>" and a move is that plus its time: neither depends on where a project
// sits in the feed, so a project that drops out of one poll or joins late disturbs nobody else.
// Every record in the feed is its own move: two that read alike (the same reviewer blocking two PRs
// for one ticket in the same second) are told apart by the PR, and past that by their order.
const eid = e => e.id, HUE = {};
const repoOf = key => key.slice(0, key.lastIndexOf('#')), nOf = key => +key.slice(key.lastIndexOf('#') + 1), pOf = key => P.findIndex(p => p.repo === repoOf(key));
function ingest(feed) {
  SINCE = Date.parse(feed.since); UNTIL = Date.parse(feed.until); GEN = Date.parse(feed.generated);
  VEND = feed.vendors || {}; RUNS = feed.runs || []; UNREACH = feed.unreachable || [];
  P = (feed.projects || []).map((p, i) => ({i, repo: p.repo, name: p.name, state: p.state, color: PAL[(p.repo in HUE ? HUE[p.repo] : (HUE[p.repo] = Object.keys(HUE).length)) % PAL.length], backlog: p.backlog || 0, code: p.code || null, progress: p.progress || null}));
  INFO = {}; START = []; EV = []; MEM = {}; PLAN_ACTS = [];
  (feed.projects || []).forEach((p, i) => {
    for (const [n, d] of Object.entries(p.issues || {})) INFO[`${p.repo}#${n}`] = {...d, n: +n, p: i};
    for (const s of p.start || []) START.push({key: `${p.repo}#${s.n}`, at: s.at, who: s.who, since: s.since ? Date.parse(s.since) : null});
    for (const e of p.events || []) EV.push({...e, t: Date.parse(e.t), key: `${p.repo}#${e.n}`, p: i});
  });
  EV.sort((a, b) => a.t - b.t || (a.mark ? 1 : 0) - (b.mark ? 1 : 0));
  { const nth = {}; for (const e of EV) { const k = `${e.key}|${e.t}|${e.to || e.mark}|${e.by || ''}|${e.pr || ''}`; nth[k] = (nth[k] || 0) + 1; e.id = nth[k] > 1 ? `${k}|${nth[k]}` : k; } }
  SEAT = {}; for (const a of feed.agents || []) if (a.seat) SEAT[a.label.toLowerCase()] = a.seat;
  const mem = label => MEM[who(label)] || (MEM[who(label)] = {key: who(label), label, short: short(label), named: -1, seat: null, vendor: null, roles: new Set(), feedLast: null, acts: []});
  for (const a of feed.agents || []) {
    const m = mem(a.label);
    if (a.seat) { m.seat = a.seat; m.vendor = a.vendor; }
    // called by the label it signs with now (the one the feed gives a model), else by the last one it used
    const named = a.model ? Infinity : Date.parse(a.last_seen) || 0; if (named > m.named) { m.named = named; m.label = a.label; m.short = short(a.label); }
    if (a.role) m.roles.add(a.role);
    if (a.last_seen) m.feedLast = Math.max(m.feedLast || 0, Date.parse(a.last_seen));
    for (const l of a.last || []) m.acts.push({t: Date.parse(l.t), role: a.role, did: l.did, key: `${l.repo}#${l.n}`});
  }
  for (const e of EV) {
    if (e.mark) { if (e.by) { mem(e.by).acts.push({t: e.t, role: 'reviewer', did: `verdict ${e.verdict} on PR #${e.pr}`, key: e.key}); mem(e.by).roles.add('reviewer'); } continue; }
    if (e.to === 'build' && e.who) { mem(e.who).acts.push({t: e.t, role: 'builder', did: 'claimed', key: e.key}); mem(e.who).roles.add('builder'); }
    if (e.from === null || e.to === 'drop' || (e.to === 'ready' && e.from !== 'build')) PLAN_ACTS.push({t: e.t, key: e.key});   // the planner's moves carry no name, but they have a project
  }
  for (const s of START) if (s.at === 'build' && s.who) { mem(s.who).roles.add('builder'); mem(s.who).acts.push({t: SINCE - 1, role: 'builder', did: 'held from before', key: s.key, soft: true}); }
  for (const m of Object.values(MEM)) {
    const seen = new Set(); m.acts = m.acts.sort((a, b) => a.t - b.t).filter(a => { const k = a.t + a.did + a.key; return seen.has(k) ? false : (seen.add(k), true); });
    // What counts as this agent's waiting work: the projects it has touched, and for a cook the tiers it has taken.
    m.projects = new Set(m.acts.map(a => pOf(a.key)).filter(i => i >= 0));
    m.tiers = new Set(m.acts.filter(a => a.role === 'builder').map(a => (INFO[a.key] || {}).tier).filter(Boolean));
    m.acts = m.acts.filter(a => !a.soft);
  }
}
const lastSeen = (m, t) => { for (let i = m.acts.length - 1; i >= 0; i--) if (m.acts[i].t <= t) return m.acts[i].t; return m.feedLast && m.feedLast <= t ? m.feedLast : null; };

/* ---------- cast: who stands where ---------- */
const IMG = {}; for (const k of Object.keys(META)) { IMG[k] = new Image(); IMG[k].src = k + '.png'; }
let CH = [], BY = {};
const want = m => /sonnet/i.test(m.label) ? 'sonnet' : /sol|gpt|codex|astra/i.test(m.label) ? 'sol' : 'opus';   // whose whites a seat wears
function cast() {
  const old = BY; CH = []; BY = {};
  // someone already here keeps where they are and how idle they were: a new feed moves nobody by itself
  const add = (id, k, home, c, tag, extra) => { const o = old[id], a = {id, k, station: home, home, x: o ? o.x : home, moving: false, carry: null, m: META[k], c, tag, z: CH.length, fade: 1, lamp: home, depth: o && o.home === home ? o.depth : 0, members: [], lastUse: -99, lastClk: 0, st: o ? o.st : {s: 'resting'}, idleMin: o ? o.idleMin : 0, dir: o ? o.dir : 1, ...extra}; CH.push(a); BY[id] = a; return a; };
  const all = Object.values(MEM), seats = all.filter(m => m.seat), last = m => m.acts.length ? m.acts[m.acts.length - 1].t : 0;
  add('planner', 'planner', K(132), '#c9a6ff', 'Planner', {role: 'planner', spot: 3}).members = all.filter(m => m.roles.has('planner'));
  const cooks = seats.filter(m => m.roles.has('builder')).sort((a, b) => last(b) - last(a));
  for (const m of seats) if (!m.roles.size && cooks.length < 3) cooks.push(m);   // a seat nobody heard from still gets its stove
  // Whoever is already here keeps their place in the line, so their stove, whites and break crate stay
  // theirs whoever was heard from last; someone new joins after them.
  const cid = m => 'cook:' + m.key, ord = m => old[cid(m)] ? old[cid(m)].ord : 1e9;
  cooks.sort((a, b) => ord(a) - ord(b));
  const kept = new Set(cooks.map(m => old[cid(m)]).filter(Boolean).map(o => o.spot)), spare = function* () { for (let i = 0; ; i++) { const sp = i < 3 ? i : i + 2; if (!kept.has(sp)) yield sp; } }();
  const cols = {opus: '#ffb84d', sonnet: '#ff9aa8', sol: '#7cc4ff'}, more = ['#9be7c4', '#d7b5ff', '#ffe08a', '#8fe0e8'];
  for (const m of all) m.cook = null;
  // Every builder seat gets a cook, however many the registry holds. Up to three: a burner each, in their
  // own whites; the left and right cooks hold a pan out over their burner, the middle one works a pot.
  // More than three: a pan cook at each end of the range and the rest shoulder to shoulder at pots between
  // them. The artwork is then shared out by place, not by name.
  const row = [];   // [member, sprite sheet, pot (0 left pan, 1 pot, 2 right pan), where it stands, where its fire is]
  if (cooks.length <= 3) {
    const free = ['opus', 'sonnet', 'sol'];
    cooks.forEach(m => { m.sprite = free.includes(want(m)) ? free.splice(free.indexOf(want(m)), 1)[0] : null; });
    cooks.forEach(m => { const k = m.sprite || free.shift(), pot = SLOT[k]; row.push([m, k, pot, STOVE[pot], POTS[pot]]); });
  } else {
    const rest = cooks.slice().sort((a, b) => a.seat < b.seat ? -1 : 1), pick = k => rest.splice(Math.max(0, rest.findIndex(m => want(m) === k)), 1)[0];
    const left = pick('opus'), right = pick('sonnet'), span = Math.min(140, (rest.length - 1) * 94);
    row.push([left, want(left) === 'sonnet' ? 'sonnet' : 'opus', 0, STOVE[0], POTS[0]]);
    rest.forEach((m, i) => { const x = POTS[1] + (rest.length > 1 ? (i / (rest.length - 1) - .5) * span : 0); row.push([m, 'sol', 1, x, x, rest.length > 2 && i % 2]); });
    row.push([right, want(right) === 'opus' ? 'opus' : 'sonnet', 2, STOVE[2], POTS[2]]);
  }
  const worn = {};
  for (const [m, k, pot, x, lamp, low] of row) {
    const i = cooks.indexOf(m), o = old[cid(m)], spot = o ? o.spot : spare.next().value, c = worn[k] ? more[i % more.length] : cols[k]; worn[k] = true;
    if (!SPOTS[spot]) SPOTS[spot] = {x: [326, 442, 100, 214][(spot - 5) % 4] + Math.floor((spot - 5) / 4) * 18, dir: spot % 2 ? 1 : -1};   // more room out the back
    const a = add(cid(m), k, x, c, m.short, {role: 'builder', pot, spot, lamp, low: low ? 1 : 0, ord: i}); a.members = [m]; m.cook = a;
  }
  const revs = seats.filter(m => m.roles.has('reviewer')), own = revs.filter(m => !m.roles.has('builder'));
  add('chef', 'reviewer', K(1318), '#7fd28a', 'Head chef', {role: 'reviewer', spot: 4}).members = own.length ? own : revs;
  add('waiter', 'waiter', K(1452), '#e8d9b8', 'Waiter', {role: 'merge'});
}
const COOKS = () => CH.filter(a => a.pot !== undefined);
// A holder with no stove here (a one-off session, another project's label) is a guest: no character
// pretends to be it, and its ticket hangs at the end of the range.
const cookFor = label => { const m = label && MEM[who(label)]; return m && m.cook || null; };

/* ---------- tickets ---------- */
let T = {}, ORDER = [], seq = 0, stats = {}, queue = [], evi = 0, clk = 0, applied = new Set(), todo = [], told = new Set();
let bub = null, toast = null, parts = [], floats = [], bell = 0;
function ticket(key) {
  let t = T[key];
  if (!t) { const p = pOf(key), n = nOf(key); t = T[key] = {key, n, p, d: INFO[key] || {title: '', n, p}, state: null, x: K(224), y: 200, tx: K(224), ty: 200, a: 0, pop: 0, ph: Math.random() * 6, mx: 0, my: 0, fresh: true}; ORDER.push(key); }
  return t;
}
function apply(e, instant) {
  const t = ticket(e.key); applied.add(eid(e));
  const count = k => { stats[k]++; const by = stats.by[t.p] || (stats.by[t.p] = {}); by[k] = (by[k] || 0) + 1; };
  if (e.mark) {
    if (e.mark === 'bounce') { t.bounces = (t.bounces || 0) + 1; count('sent'); if (t.state === 'review') t.red = true; } else { t.ok = (t.ok || 0) + 1; count('ok'); }
    t.judged = e.t; if (e.by) (t.by = t.by || new Set()).add(who(e.by)); return t;
  }
  const was = t.state;
  t.state = e.to; t.holder = e.who || null; t.carrier = null;
  if (was !== e.to) { t.since = e.t; t.old = false; t.seq = ++seq; }
  if (e.to === 'review' && was !== 'review') { t.red = false; t.ok = 0; t.judged = null; t.by = null; }
  if (e.to === 'build' && !t.firstBuild) t.firstBuild = e.t;
  if (e.to === 'ship' && was !== 'ship') { t.slot = stats.served % 3; t.dish = stats.served % 3; count('served'); t.rev = instant ? 1 : 0; if (t.firstBuild) stats.leads.push(e.t - t.firstBuild); }
  if (e.to === 'drop' && was !== 'drop') count('binned');
  if (instant) t.snap = true;
  return t;
}
// EV is the history: every line of the feed in time order, never reordered. What has happened is a set
// of lines (`applied`); what is still to be acted out (`todo`) is the rest, in time order. Scrubbing to k
// is "the first k lines in time"; a poll may instead say exactly which lines have happened (`had`).
function reset(upto, had) {
  T = {}; ORDER = []; seq = 0; stats = {served: 0, sent: 0, ok: 0, binned: 0, leads: [], by: {}}; queue = []; applied = new Set();
  bub = null; toast = null; parts = []; floats = []; cur = null;
  for (const s of START) { const t = ticket(s.key); t.state = s.at; t.holder = s.who; t.since = s.since; t.old = s.since === null; t.seq = ++seq; t.snap = true; }
  let at0 = null; EV.forEach((e, i) => { if (had ? had.has(eid(e)) : i < upto) { apply(e, true); at0 = e.t; } });
  todo = EV.filter(e => !applied.has(eid(e))); told = new Set(applied);
  evi = EV.length - todo.length; clk = at0 !== null ? at0 : EV.length ? EV[0].t - 3e5 : UNTIL; gapT = 0;
  for (const a of CH) { a.carry = null; a.moving = false; a.lastClk = 0; }
  ticker(); $('scrub').max = EV.length; $('scrub').value = evi;
}
const at = st => ORDER.map(k => T[k]).filter(t => t.state === st);
// One project picked is one view, and the pick is the user's: it is kept by repo (focusRepo) until they
// change it, also while that project is missing from a poll (its kitchen is then empty, and its chip
// stays). Everything a ticket drives goes through these: the scene, who walks and cooks, what can be
// pointed at, the counts and the list. Who is healthy and who is not stays about the whole fleet.
const focusP = () => focusRepo === null ? null : P.findIndex(p => p.repo === focusRepo);
const inView = p => focusRepo === null || p === focusP(), shown = st => at(st).filter(t => inView(t.p)), tally = k => focusRepo === null ? stats[k] : (stats.by[focusP()] || {})[k] || 0;
// When this seat last did something in the view. With no project picked that is lastSeen.
const seenHere = (m, t) => { if (focusRepo === null) return lastSeen(m, t); for (let i = m.acts.length - 1; i >= 0; i--) if (m.acts[i].t <= t && inView(pOf(m.acts[i].key))) return m.acts[i].t; return null; };
const age = t => clk - (t.since === null || t.since === undefined ? SINCE : t.since);
function place() {   // every station lays its tickets out again each frame, so a crowd reflows by itself
  const by = {}; for (const k of ORDER) { const t = T[k]; if (t.state && !t.carrier && inView(t.p)) (by[t.state] = by[t.state] || []).push(t); }
  const set = (t, x, y, hide) => { t.tx = x; t.ty = y; t.hide = !!hide; };
  for (const st in by) {
    const L = by[st].sort((a, b) => a.seq - b.seq), n = L.length;
    L.forEach((t, i) => {
      if (st === 'backlog') { const j = i - Math.max(0, n - 6); set(t, K(196) + (Math.max(j, 0) % 3) * 55, 246 + Math.floor(Math.max(j, 0) / 3) * 56, j < 0); }
      else if (st === 'ready') set(t, K(100) + i * Math.min(48, 300 / Math.max(1, n - 1)), 420);
      else if (st === 'blocked') set(t, K(192) + i * Math.min(44, 120 / Math.max(1, n - 1)), 452);
      else if (st === 'build') { const c = cookFor(t.holder), mine = L.filter(o => cookFor(o.holder) === c), j = mine.indexOf(t); set(t, c ? c.lamp + (j - (mine.length - 1) / 2) * 30 : K(772) + j * 34, c ? 306 : 318); }
      else if (st === 'review') set(t, n <= 5 ? PASSX[i] : K(915) + i * 325 / (n - 1), 429);
      else if (st === 'owner') { const per = n > 7 ? Math.ceil(n / 2) : n, row = i >= per ? 1 : 0, col = i - row * per; set(t, K(1650) + col * Math.min(44, 300 / Math.max(1, per - 1)), row ? 376 : 432); }
      else if (st === 'ship') set(t, K(1460) + t.slot * 52, 456, i < n - 3);
      else set(t, K(364), 600, true);
    });
  }
}
function anchor(st) { const n = shown(st).length; return st === 'backlog' ? K(224) : st === 'ready' ? K(100) + Math.min(300, n * 48) : st === 'blocked' ? K(192) + Math.min(120, n * 44) : st === 'review' ? (n < 5 ? PASSX[n] : K(1240)) : st === 'owner' ? K(1650) + Math.min(300, n * 30) : st === 'ship' ? K(1460) + (stats.served % 3) * 52 : K(364); }

/* ---------- health: who is working, resting, quiet or down ---------- */
const RANK = {closed: 0, resting: 1, working: 2, quiet: 3, down: 4};
function memberStatus(m, only) {
  if (m.vendor && VEND[m.vendor] === 'off') return {s: 'closed', why: `${VENDOR[m.vendor] || m.vendor} is switched off in the registry`};
  const seen = lastSeen(m, clk), idle = clk - (seen === null ? SINCE : seen), idleH = idle / 36e5, never = seen === null;
  const sign = never ? `No sign in the last ${ago(clk - SINCE)}` : `Quiet for ${ago(idle)}`;
  const mine = t => !m.projects.size || m.projects.has(t.p);
  // A paused project is sent no work, so what waits there is nobody's to answer for: it never turns a seat amber or red.
  const sent = t => P[t.p].state !== 'paused';
  const ready = at('ready').filter(t => !t.holder && sent(t)), plates = at('review').filter(t => mine(t) && sent(t)), held = at('build').filter(t => t.holder && who(t.holder) === m.key);
  const oldest = L => L.reduce((a, t) => Math.max(a, age(t)), 0) / 36e5;
  let best = {s: 'resting', why: never ? 'Not seen in this window' : `Last seen ${ago(idle)} ago`, idle};
  // A cook that also reviews or tops up the plan is judged as a cook: its side jobs are not its to answer for.
  const roles = only ? [only] : m.roles.has('builder') ? ['builder'] : m.roles.size ? [...m.roles] : ['any'];
  for (const role of roles) {
    let work = 0, what = '', waitH = 0;
    if (role === 'builder' || role === 'any') { if (held.length) { work = held.length; what = `holding #${held[0].n}`; waitH = oldest(held); } else { const r = ready.filter(t => mine(t) && (!m.tiers.size || m.tiers.has(t.d.tier))); if (r.length) { work = r.length; what = `${r.length} ticket${r.length > 1 ? 's wait' : ' waits'} on the rail`; waitH = oldest(r); } } }
    if (role === 'reviewer' || (role === 'any' && !work)) { const cold = plates.filter(t => !(t.by && t.by.has(m.key))); if (cold.length) { work = cold.length; what = `${cold.length} plate${cold.length > 1 ? 's wait' : ' waits'} at the pass`; waitH = oldest(cold); } }
    if (role === 'planner' && ready.length < RULES.readyTarget && P.some(p => p.state === 'on')) { work = 1; what = `only ${ready.length} ready on the rail`; waitH = idleH; }
    const q = RULES.quietH[role] || 3, d = RULES.downH[role] || 8;
    let s = 'resting', why = best.why;
    if (work && waitH >= q && idleH >= d) { s = 'down'; why = `${sign}, ${what}`; }
    else if (work && waitH >= q && idleH >= q) { s = 'quiet'; why = `${sign}, ${what}`; }
    else if (held.length && role !== 'reviewer' && role !== 'planner') { s = 'working'; why = `Cooking ${P[held[0].p].name} #${held[0].n}`; }
    else if (idle < 6e5) { s = 'working'; why = `Active ${ago(idle)} ago`; }
    if (RANK[s] > RANK[best.s]) best = {s, why, idle, role};
  }
  return best;
}
function charStatus(a) {
  if (a.role === 'merge' || !a.members.length) return {s: 'resting', why: ''};
  const L = a.members.map(m => ({...memberStatus(m, a.role), m}));
  // The planner is fine while any planner is; a cook is its one seat; the pass needs every reviewer.
  return a.role === 'planner' ? L.reduce((x, y) => RANK[y.s] < RANK[x.s] ? y : x) : L.reduce((x, y) => RANK[y.s] > RANK[x.s] ? y : x);
}
function alerts() {
  const out = [], seats = Object.values(MEM).filter(m => m.seat).map(m => ({m, st: memberStatus(m)}));
  for (const v of Object.keys(VENDOR)) {
    const mine = seats.filter(x => x.m.vendor === v && x.st.s !== 'closed');
    if (mine.length > 1 && mine.every(x => RANK[x.st.s] >= RANK.quiet)) out.push({bad: mine.every(x => x.st.s === 'down'), txt: `Every ${VENDOR[v]} agent is quiet while work waits`, v});
  }
  for (const x of seats) if (x.st.s === 'down' && !out.some(o => o.v === x.m.vendor)) out.push({bad: true, txt: `${x.m.short}: ${x.st.why}`});
  for (const x of seats) if (x.st.s === 'quiet' && !out.some(o => o.v === x.m.vendor)) out.push({txt: `${x.m.short}: ${x.st.why}`});
  for (const r of RUNS) if ((r.state === 'failed' || r.state === 'lost') && Date.parse(r.at) <= clk && clk - Date.parse(r.at) < 6 * 36e5) out.push({bad: true, txt: `A ${r.role} run on ${r.repo.split('/')[1]} ${r.state === 'failed' ? 'failed' : 'never reported back'}`});
  if (live && polled && Date.now() - GEN > 30 * 6e4) out.push({bad: true, txt: `The feed itself is ${ago(Date.now() - GEN)} old`});
  for (const u of UNREACH) out.push({txt: `Could not read ${u.split(':')[0]}`});
  return out;
}

/* ---------- choreography: one feed line becomes a few steps ---------- */
const near = (a, x) => { const d = x - a.x; return Math.abs(d) < 64 ? a.x : x - 62 * Math.sign(d); };
function line(e) {
  const d = INFO[e.key] || {}, n = `#${nOf(e.key)}`, ttl = d.title ? `: ${d.title}` : '', who = e.who ? short(e.who) : 'A cook';
  if (e.mark) return e.mark === 'bounce' ? `${short(e.by || 'The head chef')} sends ${n} back` : `${short(e.by || 'The head chef')} approves ${n}`;
  if (e.from === e.to) return '';
  switch (e.to) {
    case 'build': return `${who} takes ${n}${ttl}`;
    case 'review': return `${who} plates ${n} for review`;
    case 'blocked': return `${n} goes to the re-think tray`;
    case 'ready': return e.from === 'blocked' ? `The planner re-plans ${n}, back on the rail` : e.from === 'build' ? `${n} goes back on the rail` : `Ready to cook: ${n}${ttl}`;
    case 'backlog': return e.from === null ? `New order ${n}${ttl}` : `${n} goes back to the board`;
    case 'ship': return `Service! ${n} is served${ttl}`;
    case 'drop': return `${n} is binned`;
    case 'owner': return `${n} needs you${ttl}`;
  }
  return '';
}
// A move in a project that is filtered out of view changes what is true and nothing you can see or
// hear: no walk, no speech, no toast, no sparks, no sound. One rule (inView) for the scene, the
// counts, the list and this.
let cur = null;
const hush = e => [{k: 'do', f: () => { apply(e, true); ticker(); }}];
function refocus(repo, name) {
  focusRepo = repo; focusName = name || '';
  if (cur && !inView(cur.p) && queue.length) {   // the move being played has just been filtered out: finish it quietly
    queue = []; if (!applied.has(eid(cur))) apply(cur, true); const t = T[cur.key]; if (t) t.carrier = null;
    for (const a of CH) { a.carry = null; a.called = false; } bub = null; parts = parts.filter(q => q.type === 'steam' || q.type === 'smoke' || q.type === 'flame'); floats = [];
  }
  ticker(); recard();
}
function plan(e) {
  const t = ticket(e.key), txt = line(e), kind = e.mark === 'bounce' || e.to === 'blocked' ? 'bad' : e.to === 'ship' || e.mark === 'approve' ? 'good' : '';
  const lead = [{k: 'do', f: () => { if (txt) toast = {txt, t: 0, kind, p: e.p}; ticker(); }}];
  const say = (a, s) => ({k: 'say', a, txt: s}), wait = s => ({k: 'wait', t: s}), to = (a, fx) => ({k: 'walk', a, x: () => near(a, fx()), face: fx});
  if (e.mark) {
    const a = BY.chef, bad = e.mark === 'bounce';
    if (t.state !== 'review' || t.carrier) return [...lead, {k: 'do', f: () => apply(e)}, wait(.5)];
    return [...lead, to(a, () => t.x), wait(.3), say(a, bad ? `Send it back! ${t.n}` : `Good. ${t.n}`), {k: 'do', f: () => { apply(e); if (bad) { sfx('bounce'); burst(t.x, t.y - 18, 'puff', 16); } else { sfx('ding'); burst(t.x, t.y - 22, 'star', 10); } }}, wait(.9)];
  }
  if (e.from === e.to) return [{k: 'do', f: () => apply(e)}];   // only the holder changed
  const dst = e.to, a = dst === 'build' || dst === 'review' ? cookFor(e.who || t.holder) : dst === 'ship' || dst === 'owner' || t.state === 'owner' ? BY.waiter : BY.planner;
  if (!a) return [...lead, {k: 'do', f: () => { apply(e); sfx('pin'); }}, wait(.9)];   // a guest's move: the ticket goes by itself
  const look = dst === 'review' || dst === 'ship' ? 'plate' : t.state === 'review' ? (t.red ? 'red' : 'plate') : 'ticket', out = [...lead];
  if (dst === 'ship' && t.state === 'review') out.push(to(BY.chef, () => t.x), say(BY.chef, `Service! ${t.n}`), {k: 'do', f: () => { bell = 1; sfx('ding'); }}, wait(.45));
  if (t.state !== null && !t.hide) out.push(to(a, () => t.x), {k: 'do', f: () => { t.look = look; t.carrier = a; a.carry = t.key; sfx('pin'); }});
  out.push({k: 'walk', a, x: () => dst === 'build' ? a.station : near(a, anchor(dst)), face: () => dst === 'build' ? a.lamp : anchor(dst)},
    {k: 'do', f: () => { const born = t.state === null || t.hide; a.carry = null; apply(e); if (born) { t.x = a.x + a.dir * 40; t.y = FEET - 190; t.pop = 0; }
      if (dst === 'build') sfx('fire'); else if (dst === 'ship') { sfx('serve'); burst(anchor('ship') - 52, 440, 'star', 22); floats.push({x: t.tx || a.x, y: 410, t: 0, txt: '+1 served'}); } else sfx(born ? 'print' : dst === 'review' ? 'orderup' : dst === 'drop' ? 'bin' : dst === 'blocked' ? 'tray' : 'pin'); }},
    say(a, `${SHOUT[dst]} ${t.n}`), wait(dst === 'build' ? 1 : .6));
  return out;
}

/* ---------- particles and sound ---------- */
function burst(x, y, type, n) { for (let i = 0; i < n; i++) { const an = rnd(0, 6.28), sp = type === 'star' ? rnd(40, 170) : rnd(15, 60); parts.push({type, x, y, vx: Math.cos(an) * sp, vy: Math.sin(an) * sp - (type === 'star' ? 60 : 30), life: 0, max: type === 'star' ? rnd(.5, 1) : rnd(.6, 1.2), s: type === 'star' ? rnd(3, 6) : rnd(8, 16)}); } }
const motes = []; for (const lx of [K(896), K(1124)]) for (let i = 0; i < 16; i++) motes.push({lx, u: Math.random(), v: Math.random(), ph: Math.random() * 6});
const twinkle = []; for (let i = 0; i < 26; i++) twinkle.push({x: rnd(K(1462), K(1812)), y: rnd(262, 366), ph: rnd(0, 6), sp: rnd(.3, 1.3)});
let AC = null, sizz = null, hum = null, lastStep = 0, lastToss = 0;
function audio(on) {
  if (on && !AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); const len = AC.sampleRate * 2, b = AC.createBuffer(1, len, AC.sampleRate), d = b.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; AC.noise = b;
    const s = AC.createBufferSource(); s.buffer = b; s.loop = true; const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 5200; f.Q.value = .7; sizz = AC.createGain(); sizz.gain.value = 0; s.connect(f).connect(sizz).connect(AC.destination); s.start();
    const h = AC.createBufferSource(); h.buffer = b; h.loop = true; const lf = AC.createBiquadFilter(); lf.type = 'lowpass'; lf.frequency.value = 170; hum = AC.createGain(); hum.gain.value = .05; h.connect(lf).connect(hum).connect(AC.destination); h.start(); } catch (err) { AC = null; } }
  if (AC) on ? AC.resume() : AC.suspend();
}
function tone(f, t0, d, type = 'sine', v = .12, f2) { const o = AC.createOscillator(), ga = AC.createGain(); o.type = type; o.frequency.setValueAtTime(f, AC.currentTime + t0); if (f2) o.frequency.exponentialRampToValueAtTime(f2, AC.currentTime + t0 + d); ga.gain.setValueAtTime(v, AC.currentTime + t0); ga.gain.exponentialRampToValueAtTime(.0008, AC.currentTime + t0 + d); o.connect(ga).connect(AC.destination); o.start(AC.currentTime + t0); o.stop(AC.currentTime + t0 + d + .02); }
function noise(d, freq, v) { const s = AC.createBufferSource(); s.buffer = AC.noise; const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; const ga = AC.createGain(); ga.gain.setValueAtTime(v, AC.currentTime); ga.gain.exponentialRampToValueAtTime(.0008, AC.currentTime + d); s.connect(f).connect(ga).connect(AC.destination); s.start(); s.stop(AC.currentTime + d + .02); }
function sfx(k) { if (!AC || AC.state !== 'running') return; try { if (k === 'ding') { tone(1568, 0, 1.1, 'sine', .16); tone(2349, 0, .8, 'sine', .07); } else if (k === 'pin') noise(.06, 3200, .12); else if (k === 'fire') noise(.5, 700, .16); else if (k === 'bounce') { tone(196, 0, .28, 'square', .08, 92); tone(147, .12, .3, 'square', .07, 70); } else if (k === 'serve') [1047, 1319, 1568, 2093].forEach((f, i) => tone(f, i * .07, .35, 'triangle', .09));
    else if (k === 'step' || k === 'gravel') { const t = performance.now(); if (t - lastStep < 70) return; lastStep = t; k === 'step' ? noise(.05, 240 + Math.random() * 90, .09) : noise(.07, 1500 + Math.random() * 600, .045); }   // a shoe on tile; grit in the alley
    else if (k === 'orderup') { tone(2093, 0, .5, 'sine', .13); tone(2093, .16, .7, 'sine', .15); tone(3136, .16, .4, 'sine', .05); }   // two taps on the pass bell
    else if (k === 'print') for (let i = 0; i < 5; i++) tone(1250 + (i % 2) * 180, i * .045, .035, 'square', .035);   // the ticket printer
    else if (k === 'toss') { const t = performance.now(); if (t - lastToss < 260) return; lastToss = t; noise(.16, 6200, .05); tone(880, .1, .05, 'triangle', .02); }   // food leaves the pan and lands
    else if (k === 'door') { tone(300, 0, .16, 'sawtooth', .025, 240); noise(.09, 160, .16); }   // the back door creaks and shuts
    else if (k === 'bin') { noise(.12, 320, .16); tone(110, .02, .18, 'sine', .08, 70); }
    else if (k === 'tray') { tone(660, 0, .08, 'triangle', .05); noise(.05, 2400, .07); } } catch (err) { /* sound is optional */ } }

/* ---------- step ---------- */
let playing = true, speed = 1, looking = false, live = false, polled = false, gapT = 0, follow = false, peek = 0, peekX = 0, kz = 0, focusRepo = null, focusName = '', statT = 0, ALERTS = [], real = 0;
const cam = {x: K(700), z: 1}, camT = {x: K(700), z: 1};
function walkStep(a, tx, d) {   // the back door joins the alley to the kitchen
  const out = a.x < AX, goal = out === (tx < AX) ? tx : out ? DOOR_OUT : DOOR_IN, dx = goal - a.x;
  if (Math.abs(dx) <= d) { if (goal !== tx) { a.x = out ? DOOR_IN : DOOR_OUT; a.fade = 0; sfx('door'); return false; } a.x = tx; return true; }
  a.dir = Math.sign(dx); a.x += a.dir * d; a.moving = true;
  const foot = Math.floor(Math.abs(a.x) / (RULES.stride * 2)); if (foot !== a.foot) { a.foot = foot; sfx(out ? 'gravel' : 'step'); }   // one sound each time a foot lands
  return false;
}
function step(dt, now) {
  real += dt;
  const v = RULES.walk * Math.min(speed, 4);
  if (playing) {
    let budget = dt, guard = 0;
    while (budget > 0 && guard++ < 40) {
      if (!queue.length) {
        if (!todo.length) { if (!live || looking) { live = true; looking = false; modeUI(); } clk = polled && Date.now() - GEN < RULES.freshMin * 6e4 ? Date.now() : Math.max(clk, UNTIL); break; }
        const e = todo[0], gap = e.t - clk;
        if (gap > 0) { if (!gapT) gapT = clamp(gap / 27e5, .7, 3.4); clk = Math.min(e.t, clk + gap * Math.min(1, budget * speed / Math.max(.05, gapT))); gapT = Math.max(.0001, gapT - budget * speed); if (clk < e.t - 1) break; clk = e.t; }
        gapT = 0; cur = e; todo.shift(); told.add(eid(e)); queue = inView(e.p) ? plan(e) : hush(e); evi++; $('scrub').value = evi;
      }
      const q = queue[0];
      if (q.a) { q.a.lastUse = real; q.a.lastClk = clk; }
      if (q.k === 'do') { q.f(); queue.shift(); continue; }
      if (q.k === 'say') { bub = {a: q.a, txt: q.txt, t: 0}; queue.shift(); continue; }
      if (q.k === 'wait') { q.t -= budget * speed; if (q.t <= 0) queue.shift(); break; }
      if (q.k === 'walk') { const a = q.a; if (q.tx === undefined) { q.tx = clamp(q.x(), AX + 40, WW - 60); if (a.x < AX && !a.called) { a.called = true; bub = {door: true, txt: 'Order up!', t: 0}; } }
        if (walkStep(a, q.tx, v * (a.x < AX ? 1.25 : 1) * budget)) { a.moving = false; a.called = false; a.tipsy = false; if (q.face) { const fx = q.face(); if (Math.abs(fx - a.x) > 4) a.dir = Math.sign(fx - a.x); } queue.shift(); } break; }
    }
    const busy = new Set(queue.filter(q => q.a).map(q => q.a));
    for (const a of CH) {
      if (a.carry) busy.add(a);
      if (busy.has(a)) continue;
      const rest = a.spot !== undefined && (a.st.s === 'resting' || focusRepo !== null && a.st.s === 'working') && a.idleMin >= RULES.breakMin && real - a.lastUse > 2.5 && !shown('build').some(t => cookFor(t.holder) === a);
      a.home = rest ? SPOTS[a.spot].x : a.station;
      if (Math.abs(a.home - a.x) < 2) { a.x = a.home; a.moving = false; if (a.x < AX) a.dir = SPOTS[a.spot].dir; else a.tipsy = false; }
      else if (walkStep(a, a.home, v * dt)) a.moving = false;
    }
  } else for (const a of CH) a.moving = false;
  if ((statT -= dt) <= 0) {
    statT = .4;
    for (const a of CH) {
      a.st = charStatus(a);
      const seen = Math.max(SINCE, a.lastClk, ...a.members.map(m => seenHere(m, clk) || 0), a.role === 'planner' ? (PLAN_ACTS.filter(x => x.t <= clk && inView(pOf(x.key))).pop() || {t: 0}).t : 0);
      a.idleMin = (clk - seen) / 6e4;
      const b = Math.floor(a.idleMin / 60 - 1); if (a.x < AX && b >= 3) a.tipsy = true;
    }
    ALERTS = alerts(); lede();
  }
  let cooking = 0;
  for (const a of CH) {
    a.fade = Math.min(1, a.fade + dt * 4);
    const home = !a.moving && Math.abs(a.x - a.station) < 2 && !a.carry, held = a.pot !== undefined ? shown('build').filter(t => cookFor(t.holder) === a && !t.carrier) : [];
    a.cook = home && held.length > 0 && a.st.s !== 'down' && a.st.s !== 'closed'; a.boil = held.some(t => age(t) >= RULES.boilH * 36e5);
    a.insp = a.id === 'chef' && home && shown('review').length > 0; if (a.cook) cooking++;
    a.depth = clamp(a.depth + (a.cook ? dt : -dt) * 3.2, 0, 1);
  }
  if (sizz) sizz.gain.value += ((cooking && playing ? .035 : 0) - sizz.gain.value) * Math.min(1, dt * 4);
  place();
  for (const k of ORDER) {
    const t = T[k];
    if (t.carrier) { const a = t.carrier, f = a.m.f[3]; t.tx = a.x + a.dir * f.hx / 1.5; t.ty = FEET - f.hy / 1.5 - (a.moving ? Math.abs(Math.sin(now / 90)) * 3 : 0) - 16; t.hide = false; }
    if (t.snap) { t.x = t.tx; t.y = t.ty; t.a = t.hide || !t.state || !inView(t.p) ? 0 : 1; t.pop = 1; t.snap = false; }
    const k2 = Math.min(1, dt * (t.carrier ? 26 : 8)); t.x += (t.tx - t.x) * k2; t.y += (t.ty - t.y) * k2;
    const vis = t.state && !t.hide && inView(t.p) ? 1 : 0; t.a += (vis - t.a) * Math.min(1, dt * (vis ? 9 : 3)); t.pop = Math.min(1, t.pop + dt * 3.2);
    if (t.state === 'ship' && vis && Math.abs(t.x - t.tx) < 3) t.rev = Math.min(1, (t.rev || 0) + dt * 1.3);
  }
  for (const a of CH) {
    if (a.cook) { const px = a.lamp;
      for (let i = 0; i < 3; i++) if (a.pot !== 1 && Math.random() < dt * 30) parts.push({type: 'flame', x: px + rnd(-30, 30), y: 452, vx: rnd(-10, 10), vy: rnd(-70, -30), life: 0, max: rnd(.3, .6), s: rnd(6, 11)});
      if (Math.random() < dt * (a.boil ? 60 : 16)) parts.push({type: 'steam', x: px + rnd(-16, 16), y: a.pot === 1 ? 352 : 402, vx: rnd(-6, 10), vy: rnd(-46, -26), life: 0, max: rnd(1.6, 2.8), s: rnd(4, 7)});
      if (a.boil && Math.random() < dt * 26) parts.push({type: 'foam', x: px + rnd(-26, 26), y: 404, vx: rnd(-34, 34), vy: rnd(-30, 0), life: 0, max: rnd(.7, 1.2), s: rnd(5, 9)});
      if (Math.random() < dt * 2.2) parts.push({type: 'spark', x: px + rnd(-20, 20), y: a.pot === 1 ? 356 : 440, vx: rnd(-40, 40), vy: rnd(-150, -80), life: 0, max: rnd(.4, .8), s: 3}); }
    if (a.x < AX && !a.moving && a.idleMin < RULES.sleepH * 60 && Math.random() < dt * .9) { const h = a.m.f[1].h / 1.5, d = a.sit ? a.face : a.dir; parts.push({type: 'smoke', x: a.x + d * (a.sit ? 50 : 24), y: a.sit ? a.fy - 108 : (a.fy || FEET) - h * .8, vx: d * rnd(4, 14), vy: rnd(-30, -16), life: 0, max: rnd(1.8, 3), s: rnd(3, 6)}); }
  }
  parts = parts.filter(p => { p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.type === 'spark' || p.type === 'star' || p.type === 'foam') p.vy += 260 * dt; if (p.type === 'steam' || p.type === 'puff' || p.type === 'smoke') { p.s += dt * (p.type === 'puff' ? 9 : 3.5); p.vx *= .99; } return p.life < p.max; });
  floats = floats.filter(f => (f.t += dt) < 1.6);
  if (bub && (bub.t += dt) > 1.9) bub = null; if (toast && (toast.t += dt) > 5) toast = null;
  bell = Math.max(0, bell - dt * 1.3); peek = Math.max(0, peek - dt);
  // camera: 0 = the whole kitchen with the line and the crew below, 1 = close on the action
  const act = queue.find(q => q.a); let fx = null;
  if (act) { const a = act.a; fx = a.x + (a.moving ? a.dir * 110 : 0); if (act.k === 'walk' && act.tx !== undefined && (a.x < AX) === (act.tx < AX)) fx = (a.x * 2 + act.tx) / 3 + a.dir * 40; }
  if (peek > 0) { camT.x = peekX; camT.z = 1.12; } else if (fx !== null) { camT.x = fx; camT.z = narrow ? 1.1 : 1.25; } else { camT.z = 1; const ck = CH.filter(a => a.cook); if (ck.length) camT.x = ck.reduce((t, a) => t + a.lamp, 0) / ck.length; }   // between moves, watch whoever is cooking
  cam.x += (camT.x - cam.x) * (1 - Math.exp(-dt * 1.9)); cam.z += (camT.z - cam.z) * (1 - Math.exp(-dt * 1.5));
  kz += ((follow || peek > 0 ? 1 : 0) - kz) * (1 - Math.exp(-dt * 3.2)); if (kz < .002) kz = 0; if (kz > .998) kz = 1;
}

/* ---------- small sprites, drawn in code ---------- */
function mk(w, h, fn, ol = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); fn((X, Y, W, H, col) => { x.fillStyle = col; x.fillRect(X, Y, W, H); }); if (!ol) return c;
  const d = x.getImageData(0, 0, w, h), o = x.createImageData(w, h); o.data.set(d.data);
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) { const p = (y * w + i) * 4; if (d.data[p + 3]) continue; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = i + a, Y = y + b; if (X >= 0 && Y >= 0 && X < w && Y < h && d.data[(Y * w + X) * 4 + 3]) { o.data[p] = 24; o.data[p + 1] = 18; o.data[p + 2] = 16; o.data[p + 3] = 255; break; } } }
  x.putImageData(o, 0, 0); return c;
}
const SP = {};
const sprite = (key, make) => SP[key] || (SP[key] = make());
const ticketSp = (body, sh, band) => mk(13, 15, R => { R(1, 1, 11, 12, body); R(9, 1, 3, 12, sh); R(1, 1, 11, 3, band); for (let i = 1; i < 12; i += 2) R(i, 13, 1, 1, body); R(5, 0, 3, 2, '#59656b'); R(3, 10, 6, 1, sh); });
const tk = (kind, p) => sprite(`t${kind}${p}`, () => { const b = kind === 'owner' ? ['#ffc9d6', '#f2a8ba'] : kind === 'blocked' ? ['#cfd3e6', '#b3b8d0'] : ['#fff8e6', '#eadfc6']; return ticketSp(b[0], b[1], P[p] ? P[p].color : '#999'); });
const domeSp = (c, s, hi, knob) => mk(19, 13, R => { R(1, 10, 17, 2, '#f6efe2'); R(12, 10, 6, 2, '#d9d0bf'); const rows = [[7, 5], [5, 9], [4, 11], [3, 13], [3, 13], [2, 15], [2, 15], [2, 15]]; rows.forEach(([x, w], i) => R(x, 2 + i, w, 1, c)); rows.forEach(([x, w], i) => R(x + w - 4, 2 + i, 4, 1, s)); R(7, 0, 5, 2, knob); R(5, 4, 2, 1, hi); R(4, 5, 1, 2, hi); });
const dome = (kind, p) => sprite(`d${kind}${p}`, () => { const c = kind === 'red' ? ['#f08a7a', '#c9604f', '#ffd0c7'] : kind === 'cold' ? ['#a9c8ea', '#7d9fc7', '#e6f2ff'] : ['#d5dde1', '#a3aeb4', '#fff']; return domeSp(c[0], c[1], c[2], P[p] ? P[p].color : '#999'); });
const dishSp = (a, b, c) => mk(19, 9, R => { R(1, 6, 17, 2, '#f6efe2'); R(12, 6, 6, 2, '#d9d0bf'); R(4, 8, 11, 1, '#cfc6b4'); R(5, 3, 9, 3, a); R(7, 1, 5, 2, a); R(8, 2, 4, 2, b); R(12, 3, 2, 2, c); R(5, 4, 2, 1, c); });
const DISH = [dishSp('#c9743a', '#f2c14e', '#5fae6b'), dishSp('#b33f2f', '#f6efe2', '#5fae6b'), dishSp('#e3b35a', '#c9743a', '#b33f2f')];
const FLAME = mk(9, 11, R => { R(3, 0, 3, 3, '#ffd23f'); R(2, 3, 5, 3, '#ff9a2a'); R(1, 5, 7, 4, '#ff6a2a'); R(3, 6, 3, 3, '#ffd23f'); });
const CRATE = mk(26, 20, R => { R(0, 0, 26, 20, '#6f7f8c'); R(1, 1, 24, 2, '#93a3ae'); for (let y = 5; y < 18; y += 4) for (let x = 2; x < 24; x += 4) R(x, y, 2, 2, '#2c3640'); R(0, 18, 26, 2, '#4a5661'); });
const TABLE = mk(24, 18, R => { R(0, 0, 24, 18, '#8a5a34'); R(0, 0, 24, 3, '#b07a48'); R(0, 8, 24, 1, '#5e3b20'); R(0, 13, 24, 1, '#5e3b20'); R(3, 3, 2, 15, '#5e3b20'); R(19, 3, 2, 15, '#5e3b20'); });
const BOTTLE = mk(5, 13, R => { R(2, 0, 1, 3, '#3d6b3a'); R(1, 3, 3, 1, '#3d6b3a'); R(0, 4, 5, 9, '#4f8a4a'); R(0, 7, 5, 3, '#e8d9b8'); R(3, 4, 1, 9, '#6fb069'); });
const CARD = mk(5, 7, R => { R(0, 0, 5, 7, '#fff8e6'); R(2, 2, 1, 3, '#d1483a'); R(1, 3, 3, 1, '#d1483a'); });
const CAT = [0, 1].map(f => mk(16, 13, R => { const c = '#d98a3d', d = '#a8622a'; R(3, 5, 8, 8, c); R(3, 2, 2, 3, c); R(8, 2, 2, 3, c); R(3, 4, 7, 4, c); R(4, 6, 1, 1, '#1c1a22'); R(8, 6, 1, 1, '#1c1a22'); R(5, 9, 5, 1, d); R(5, 11, 5, 1, d); R(6, 8, 1, 1, '#f6efe2'); f ? R(11, 7, 4, 2, c) : (R(11, 10, 3, 2, c), R(13, 8, 1, 2, c)); }));
const BOOK = mk(16, 15, R => { R(1, 1, 14, 11, '#7a2f2a'); R(1, 1, 2, 11, '#55201d'); R(4, 3, 9, 1, '#e8c56a'); R(5, 6, 7, 1, '#c79a45'); R(2, 12, 13, 2, '#efe6d0'); R(1, 14, 14, 1, '#55201d'); R(11, 12, 2, 3, '#e2543e'); });   // the head chef's recipe book: closed until the self-improvement loop runs
const BOOK_AT = [K(982), 304, 56, 52];   // on its shelf between the pass lamps, above everyone's head
const BEACON = mk(9, 9, R => { R(1, 2, 7, 5, '#e2543e'); R(2, 1, 5, 1, '#e2543e'); R(0, 7, 9, 2, '#3a2f28'); R(2, 3, 2, 2, '#ffb3a6'); });
const DIM = {};   // a darkened copy of each character, for one that has gone quiet or down
function dimmed(k) { if (DIM[k]) return DIM[k]; const im = IMG[k]; if (!im.complete || !im.naturalWidth) return im; const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const x = c.getContext('2d'); x.drawImage(im, 0, 0); x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(16,20,40,.62)'; x.fillRect(0, 0, c.width, c.height); return DIM[k] = c; }

/* ---------- scene ---------- */
const bg = new Image(); bg.src = 'world.jpg';
const lc = document.createElement('canvas'), lg = lc.getContext('2d');
let CW = 1600, CH2 = 466, narrow = false, hs = 1, ps = 1, V = null, hits = [], hover = null, pinned = null;
// The canvas holds the scene only; the clock, counts and crew are ordinary page elements around it.
// It is drawn at the screen's own pixel density (ps), so labels are sharp while the art stays pixel art.
const sceneH = () => { const w = narrow ? 1000 : 1600, whole = w * WH / WW, close = narrow ? 880 : 760; return 2 * Math.round(lerp(whole, close, kz) / 2); };
const tf = (z, x, y) => g.setTransform(z * ps, 0, 0, z * ps, x * ps, y * ps);
function layout() {
  const cw = cv.clientWidth || 1200; narrow = cw < 620; const w = narrow ? 1000 : 1600, h = sceneH(); hs = w / cw;
  ps = clamp(cw * (window.devicePixelRatio || 1) / w, 1, 3200 / w);
  const pw = Math.round(w * ps), ph = Math.round(h * ps);
  if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; } if (lc.width !== w / 2 || lc.height !== h / 2) { lc.width = w / 2; lc.height = h / 2; } CW = w; CH2 = h;
}
addEventListener('resize', layout);
function view() {
  const rh0 = CW * WH / WW, rh1 = narrow ? 880 : 760, rh = CH2, Z = lerp(CW / WW, rh1 / WH * cam.z, kz);
  const vw = CW / Z, left = clamp(cam.x - vw / 2, 0, Math.max(0, WW - vw)), topW = WH - rh / Z;
  return {Z, left, topW, ry: 0, rh, vw, ox: -left * Z, oy: -topW * Z};
}
const scr = (x, y) => [x * V.Z + V.ox, y * V.Z + V.oy];
const pill = (x, y, w, h, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); g.fill(); };
function wlabel(x, y, s, col = '#f6efe2', size = 20, bgc = 'rgba(14,11,10,.8)') {   // world place, screen-sized type
  const [sx, sy] = scr(x, y), px = Math.max(size * V.Z * .72, 11 * hs); g.font = VT(px); const w = Math.ceil(g.measureText(s).width) + px * 1.1, h = px * 1.55;
  g.fillStyle = bgc; pill(sx - w / 2, sy - h / 2, w, h, h / 2); g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, sx, sy + px * .04); return [sx - w / 2, sy - h / 2, w, h];
}
function drawTok(t, now) {
  if (t.a <= .02) return; const st = t.state, cl = t.carrier ? t.look : null, plate = cl ? cl !== 'ticket' : st === 'review', red = cl ? cl === 'red' : t.red && st === 'review', x = t.x, y = t.y, al = t.a;
  g.globalAlpha = al; const pop = t.pop < 1 ? 1 + Math.sin(t.pop * Math.PI) * .35 : 1; let box;
  if (st === 'ship' && !t.carrier) {
    const r = t.rev || 0; g.drawImage(DISH[t.dish || 0], Math.round(x - 28), Math.round(y - 6), 57, 27); if (r < 1) { g.globalAlpha = al * (1 - r); g.drawImage(dome('steel', t.p), Math.round(x - 28), Math.round(y - 20 - r * 46), 57, 39); g.globalAlpha = al; }
    if (r > .5) { g.font = NUM(17); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(18,13,11,.8)'; g.fillRect(x - 19, y - 27, 38, 16); g.fillStyle = '#a9e5b0'; g.fillText(t.n, x, y - 19); } box = [x - 28, y - 28, 57, 50];
  } else if (plate) {
    const cold = !red && st === 'review' && !t.carrier && !t.judged && age(t) >= RULES.coldH * 36e5;
    g.drawImage(dome(red ? 'red' : cold ? 'cold' : 'steel', t.p), Math.round(x - 28), Math.round(y - 20), 57, 39); g.fillStyle = '#1d2a33'; g.font = NUM(20); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t.n, x, y + 2);
    if (t.ok && st === 'review') { g.fillStyle = '#5fbf74'; for (let i = 0; i < Math.min(t.ok, 2); i++) g.fillRect(x + 12 - i * 9, y - 26, 7, 7); }
    box = [x - 28, y - 20, 57, 39];
  } else {
    const hang = (st === 'ready' || st === 'build' || st === 'backlog') && !t.carrier, rot = hang ? Math.sin(now / 620 + t.ph) * .045 : 0;
    g.save(); g.translate(x, y - 22); g.rotate(rot); g.scale(pop, pop); g.drawImage(tk(st === 'owner' ? 'owner' : st === 'blocked' || cl === 'pink' ? 'blocked' : 'plain', t.p), -20, 0, 39, 45);
    if (t.d.pair) { g.strokeStyle = '#ffd166'; g.lineWidth = 2; g.strokeRect(-18, 3, 35, 37); }
    g.fillStyle = '#3a2a1a'; g.font = NUM(20); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t.n, 0, 22);
    if (st === 'owner' && age(t) >= RULES.cobwebD * 864e5) { g.strokeStyle = 'rgba(240,240,255,.7)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-18, 3); g.lineTo(-4, 16); g.moveTo(-18, 12); g.quadraticCurveTo(-10, 12, -9, 3); g.moveTo(-18, 18); g.quadraticCurveTo(-5, 17, -3, 3); g.stroke(); }
    g.restore(); box = [x - 20, y - 22, 39, 45];
  }
  if (hover && hover.key === t.key || pinned && pinned.key === t.key) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(box[0] - 2, box[1] - 2, box[2] + 4, box[3] + 4); }
  g.globalAlpha = 1;
  if (!t.carrier && t.a > .5) { const [sx, sy] = scr(box[0], box[1]); hits.push({x: sx, y: sy, w: box[2] * V.Z, h: box[3] * V.Z, kind: 'ticket', key: t.key}); }
}
function drawAg(a, now) {
  const m = a.m, out = a.x < AX, sp = out && SPOTS[a.spot] || {}, settled = out && !a.moving && Math.abs(a.x - sp.x) < 2, asleep = settled && a.idleMin >= RULES.sleepH * 60;
  const sit = settled && m.sit !== undefined && (sp.seat || asleep), sick = a.st.s === 'quiet' || a.st.s === 'down' || a.st.s === 'closed';
  let fi = 0, bob = 0, flip = 1, rot = 0, lean = 0; const fy = FEET - a.depth * STOVE_Y + liftOf(a);
  if (a.moving) {   // the stride follows the ground covered, so feet do not slide: contact, passing, contact, passing
    const ph = Math.floor(Math.abs(a.x) / RULES.stride) % 4; flip = a.dir;
    if (a.carry) { fi = 3; bob = ph % 2 ? 3 : 0; } else if (m.walk) { fi = m.walk[[0, 1, 2, 1][ph]]; bob = ph % 2 ? 2 : 0; lean = .018 * a.dir; } else { fi = ph % 2 ? 2 : 1; bob = ph % 2 ? 3 : 0; }
    if (a.tipsy) rot = Math.sin(now / 160) * .11; else rot = lean;
  } else if (a.carry) { fi = 3; flip = a.dir; }
  else if (sit) { fi = asleep ? m.zz : m.sit; flip = sp.dir * (m.f[fi].d || 1); bob = asleep ? 0 : (Math.sin(now / 2300 + a.z) > .86 ? 1 : 0); }   // on a crate; asleep: head down, eyes shut
  else if (asleep) { fi = 0; bob = -Math.abs(Math.sin(now / 1400)) * 3; }
  else if (settled) { fi = 1; flip = sp.dir; } else if (a.depth > 0) {   // at the range, back to us: the pan cooks toss every second or so, the pot cook tastes now and then
    const mid = a.pot === 1, ph = (now / 1000 + a.z * .41) % (mid ? 5.2 : 1.5), up = a.cook && a.depth > .9 && ph < (mid ? 1.1 : .34); fi = up ? 5 : 4; if (up && !a.up && !mid) sfx('toss'); a.up = up; flip = a.pot === 2 ? -1 : 1; bob = a.cook && !up && Math.floor(now / 260) % 2 ? 2 : 0; }
  else if (sick) fi = 0; else if (a.insp) fi = 1;
  else if (queue.find(q => q.a === a)) { fi = 1; flip = a.dir; } else { const gl = Math.sin(now / 1000 * .37 + a.z * 2.3); if (gl > .93) fi = 1; else if (gl < -.95) { fi = 1; flip = -1; } }
  // breathing: a standing figure a little, a sleeper slowly and deeper
  const f = m.f[fi], dw = f.w / 1.5, dh = f.h / 1.5, br = sit && asleep ? 1 + Math.sin(now / 1500 + a.z) * .014 : fi === 0 || sit ? 1 + Math.sin(now / 900 + a.z) * .008 : 1, im = sick ? dimmed(a.k) : IMG[a.k];
  g.globalAlpha = a.fade; g.fillStyle = 'rgba(0,0,0,.38)'; g.beginPath(); g.ellipse(a.x, fy + 2, sit ? 62 : 38, 8, 0, 0, 6.3); g.fill();
  g.save(); g.translate(Math.round(a.x), fy - bob); g.rotate(rot); g.scale(flip, br); if (im.complete !== false) g.drawImage(im, f.x, m.H - f.h, f.w, f.h, -f.ax / 1.5, -dh, dw, dh); g.restore(); g.globalAlpha = 1;
  a.top = fy - (sit ? dh : m.f[0].h / 1.5); a.fy = fy; a.settled = settled; a.asleep = asleep; a.sit = sit; a.face = flip;
  const bw = (sit ? f.w : m.f[0].w) / 1.5, [sx, sy] = scr(a.x - bw / 2, a.top); hits.push({x: sx, y: sy, w: bw * V.Z, h: (fy - a.top) * V.Z, kind: 'agent', id: a.id});
}
function alleyProps(now, front) {
  const outs = CH.filter(a => a.settled);
  if (!front) return;
  if (outs.some(a => a.idleMin >= RULES.cardsMin)) g.drawImage(CAT[Math.floor(now / 700) % 5 ? 0 : 1], 306, FEET - 36, 48, 39);
  const s0 = outs.find(a => a.spot === 0), s1 = outs.find(a => a.spot === 1);
  const fr = FEET + SPOTS[0].lift; if (!(s0 && s0.sit)) g.drawImage(CRATE, SPOTS[0].x - 39, fr - 56, 78, 60); if (!(s1 && s1.sit)) g.drawImage(CRATE, SPOTS[1].x - 39, fr - 56, 78, 60);   // whoever sits brings the crate in their own picture
  g.drawImage(TABLE, 189, fr - 50, 72, 54);
  if (s0 && s1 && Math.min(s0.idleMin, s1.idleMin) >= RULES.cardsMin && !s0.asleep && !s1.asleep) { for (let i = 0; i < 4; i++) g.drawImage(CARD, 198 + i * 14, fr - 58 - (Math.floor(now / 900) % 4 === i ? 6 : 0), 15, 21); }
  for (const a of outs) { const n = clamp(Math.floor(a.idleMin / 60 - 1), 0, RULES.maxBottles), sp = SPOTS[a.spot]; for (let i = 0; i < n; i++) g.drawImage(BOTTLE, a.x - sp.dir * ((a.sit ? 78 : 52) + i * 13), a.fy - 36 + (i % 2) * 3, 15, 39); }
}
function lights(now) {
  const L = [[896, 400, 270, 1], [896, 690, 210, .6], [1124, 400, 270, 1], [1124, 690, 210, .6], [585, 345, 250, .85], [585, 650, 230, .5], [224, 330, 340, .72], [260, 640, 280, .5], [1660, 300, 440, .95], [1660, 650, 400, .62], [1640, 270, 200, .4]].map(l => [K(l[0]), l[1], l[2], l[3]]);
  L.push([336, 430, 320, .9], [476, 560, 280, .95], [170, 600, 340, .75], [40, 560, 260, .6], [200, 260, 400, .5]);
  const fl = .92 + Math.sin(now / 130) * .04 + Math.sin(now / 47) * .04; for (const a of CH) { if (a.cook) L.push([a.lamp, 420, 190 * fl, 1], [a.lamp, 620, 170 * fl, .55]); L.push([a.x, FEET - 150, 120, .22]); }
  for (const [x, y] of signs()) L.push([x, y, 110 / Math.max(.5, V.Z), .8]);   // a sign is lit, so it reads from across the room
  return L;
}
// The section titles are signs on the walls and furniture: they are drawn before anyone walks, so a
// worker passing the re-think table passes in front of its sign, and each has a little light of its own.
function signs() {
  const hidden = shown('backlog').filter(t => t.hide).length + P.reduce((s, p) => s + (inView(p.i) ? p.backlog : 0), 0);
  return [[K(224), 180, hidden ? `NEW ORDERS  +${hidden}` : 'NEW ORDERS'], [K(206), 524, 'RE-THINK', '#cfd3e6'], [K(338), 704, `BIN ${tally('binned')}`], [K(1065), 502, 'THE PASS'],
    [K(1512), 414, `SERVED ${tally('served')}`, '#a9e5b0'], [K(1790), 322, `FOR KEEDA ${shown('owner').length}`, '#ffc9d6'], [250, 196, 'OUT THE BACK', '#aab5b3', 18]];
}
function drawScene(now) {
  const {Z, ox, oy, ry, rh, left, vw} = V;
  g.save(); g.beginPath(); g.rect(0, ry, CW, rh); g.clip();
  tf(Z, ox, oy); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(bg, 0, 0, WW, WH);
  twinkle.forEach(w => { const al = .5 + .5 * Math.sin(now / 1000 * w.sp + w.ph); if (al > .75) { g.fillStyle = `rgba(255,226,140,${(al - .75) * 2.4})`; g.fillRect(Math.round(w.x), Math.round(w.y), 3, 3); } });
  g.imageSmoothingEnabled = false;
  if (bell > 0) { g.strokeStyle = `rgba(255,226,140,${bell})`; g.lineWidth = 3; for (let i = 1; i <= 3; i++) { g.beginPath(); g.arc(K(1030), 412, 18 + i * 12 * (1.2 - bell), -2.3, -.85); g.stroke(); } }
  alleyProps(now, false);
  tf(1, 0, 0); g.imageSmoothingEnabled = true; for (const sg of signs()) wlabel(...sg); tf(Z, ox, oy); g.imageSmoothingEnabled = false;
  { const [bx, by, bw, bh] = BOOK_AT; g.fillStyle = '#181210'; g.fillRect(bx - 14, by + bh - 2, bw + 28, 9); g.fillStyle = '#8a5a34'; g.fillRect(bx - 12, by + bh, bw + 24, 5); g.fillStyle = '#5e3b20'; g.fillRect(bx - 6, by + bh + 5, 5, 8); g.fillRect(bx + bw + 1, by + bh + 5, 5, 8); g.drawImage(BOOK, bx, by, bw, bh); if (hover && hover.kind === 'book' || pinned && pinned.kind === 'book') { g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(bx - 2, by - 2, bw + 4, bh + 4); } const [sx, sy] = scr(bx, by); hits.push({x: sx, y: sy, w: bw * V.Z, h: bh * V.Z, kind: 'book'}); }
  const car = []; for (const k of ORDER) { const t = T[k]; t.carrier ? car.push(t) : drawTok(t, now); }
  g.imageSmoothingEnabled = true; const act = new Set(queue.filter(q => q.a).map(q => q.a));
  const back = a => (liftOf(a) - a.depth * STOVE_Y) * 4 + (act.has(a) || a.carry ? 10 : 0) + a.z;   // whoever stands further back is drawn first
  [...CH].sort((a, b) => back(a) - back(b)).forEach(a => drawAg(a, now));
  g.imageSmoothingEnabled = false; alleyProps(now, true); car.forEach(t => drawTok(t, now));
  // darkness with light holes; a station whose agent is down loses its light
  lg.setTransform(1, 0, 0, 1, 0, 0); lg.globalCompositeOperation = 'source-over'; lg.clearRect(0, 0, CW / 2, CH2 / 2); lg.fillStyle = 'rgba(6,8,26,.56)'; lg.fillRect(0, ry / 2, CW / 2, rh / 2);
  lg.globalCompositeOperation = 'destination-out'; lg.setTransform(Z / 2, 0, 0, Z / 2, ox / 2, oy / 2);
  for (const [x, y, r, s] of lights(now)) { const gr = lg.createRadialGradient(x, y, r * .08, x, y, r); gr.addColorStop(0, `rgba(0,0,0,${s})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); lg.fillStyle = gr; lg.fillRect(x - r, y - r, r * 2, r * 2); }
  lg.globalCompositeOperation = 'source-over';
  for (const a of CH) if (a.st.s === 'down' || a.st.s === 'closed') { const x = a.lamp, gr = lg.createRadialGradient(x, 470, 20, x, 470, 230); gr.addColorStop(0, 'rgba(4,6,18,.62)'); gr.addColorStop(1, 'rgba(4,6,18,0)'); lg.fillStyle = gr; lg.fillRect(x - 230, 240, 460, 500); }
  tf(1, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(lc, 0, 0, CW, CH2);
  // additive light
  tf(Z, ox, oy); g.globalCompositeOperation = 'lighter';
  for (const lx of [K(896), K(1124)]) { const gr = g.createLinearGradient(0, 262, 0, 640); gr.addColorStop(0, 'rgba(255,196,110,.20)'); gr.addColorStop(.45, 'rgba(255,196,110,.07)'); gr.addColorStop(1, 'rgba(255,196,110,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(lx - 30, 262); g.lineTo(lx + 30, 262); g.lineTo(lx + 190, 640); g.lineTo(lx - 190, 640); g.fill();
    const b = g.createRadialGradient(lx, 262, 2, lx, 262, 70); b.addColorStop(0, 'rgba(255,220,150,.5)'); b.addColorStop(1, 'rgba(255,200,120,0)'); g.fillStyle = b; g.fillRect(lx - 70, 192, 140, 140); }
  motes.forEach(m => { const v = (m.v + now / 26000) % 1, w = 30 + v * 160, x = m.lx + (m.u - .5) * 2 * w + Math.sin(now / 1700 + m.ph) * 8, y = 270 + v * 360; g.fillStyle = `rgba(255,226,170,${.35 * Math.sin(v * 3.14)})`; g.fillRect(Math.round(x), Math.round(y), 2, 2); });
  { const f = .2 + Math.sin(now / 170) * .03 + Math.sin(now / 61) * .02, b = g.createRadialGradient(K(1660), 228, 4, K(1660), 228, 150); b.addColorStop(0, `rgba(255,214,140,${f + .16})`); b.addColorStop(1, 'rgba(255,190,110,0)'); g.fillStyle = b; g.fillRect(K(1510), 78, 300, 300); }
  for (const a of CH) {
    if (a.cook) { const px = a.lamp, fl = .85 + Math.sin(now / 90 + a.z) * .1 + Math.sin(now / 37) * .06, b = g.createRadialGradient(px, 440, 4, px, 440, 150 * fl); b.addColorStop(0, `rgba(255,150,50,${.42 * Math.min(1, 3 / CH.filter(c => c.cook).length)})`); b.addColorStop(1, 'rgba(255,110,30,0)'); g.fillStyle = b; g.fillRect(px - 170, 270, 340, 340);
      if (a.pot !== 1) for (let i = 0; i < 7; i++) { const fx = px - 33 + i * 11, h = 7 + Math.abs(Math.sin(now / 70 + i * 1.9 + a.z)) * 11 + (i % 2) * 3; g.fillStyle = 'rgba(255,120,30,.75)'; g.fillRect(fx - 5, 462 - h, 10, h); g.fillStyle = 'rgba(255,220,120,.8)'; g.fillRect(fx - 3, 462 - h * .6, 6, h * .6); } }
    if (a.st.s === 'down') { const pulse = .5 + .5 * Math.sin(now / 260), b = g.createRadialGradient(a.lamp, 236, 4, a.lamp, 236, 150); b.addColorStop(0, `rgba(255,60,40,${.25 + pulse * .45})`); b.addColorStop(1, 'rgba(255,60,40,0)'); g.fillStyle = b; g.fillRect(a.lamp - 150, 86, 300, 300); }
    if (a.settled && !a.asleep && Math.floor(now / 2600 + a.z) % 2) { g.fillStyle = 'rgba(255,140,50,.95)'; const h = a.m.f[1].h / 1.5, sp = SPOTS[a.spot]; g.fillRect(a.x + (a.sit ? a.face * 50 : sp.dir * 22), a.sit ? a.fy - 104 : a.fy - h * .8, 3, 3); }
  }
  for (const p of parts) { const k = p.life / p.max; if (p.type === 'flame') { g.fillStyle = k < .35 ? `rgba(255,236,150,${.9 * (1 - k)})` : k < .7 ? `rgba(255,150,40,${.85 * (1 - k)})` : `rgba(220,60,20,${.7 * (1 - k)})`; const s = p.s * (1 - k * .5); g.fillRect(Math.round(p.x - s / 2), Math.round(p.y - s / 2), s, s); }
    else if (p.type === 'spark') { g.fillStyle = `rgba(255,210,110,${1 - k})`; g.fillRect(Math.round(p.x), Math.round(p.y), 3, 3); }
    else if (p.type === 'star') { g.fillStyle = `rgba(255,240,170,${1 - k})`; const s = p.s; g.fillRect(Math.round(p.x - s / 2), Math.round(p.y - 1), s, 2); g.fillRect(Math.round(p.x - 1), Math.round(p.y - s / 2), 2, s); } }
  g.globalCompositeOperation = 'source-over';
  for (const p of parts) { const k = p.life / p.max, sq = al => { g.fillStyle = al; g.fillRect(Math.round(p.x - p.s / 2), Math.round(p.y - p.s / 2), Math.round(p.s), Math.round(p.s)); };
    if (p.type === 'steam') sq(`rgba(236,240,244,${.2 * Math.sin(Math.min(1, k * 1.1) * 3.14)})`); else if (p.type === 'smoke') sq(`rgba(200,205,215,${.3 * Math.sin(Math.min(1, k * 1.1) * 3.14)})`); else if (p.type === 'puff') sq(`rgba(226,84,62,${.5 * (1 - k)})`); else if (p.type === 'foam') sq(`rgba(250,250,245,${.85 * (1 - k)})`); }
  for (const a of CH) if (a.st.s === 'down') g.drawImage(BEACON, a.lamp - 14, 222, 27, 27);
  // labels: placed in the world, sized for the screen
  tf(1, 0, 0);
  for (const t of shown('build')) if (!cookFor(t.holder) && !t.carrier) wlabel(t.x, t.y - 40, t.holder ? short(t.holder) : 'guest', P[t.p] ? P[t.p].color : '#aab5b3', 15);
  for (const a of CH) {
    const s = a.st.s, held = a.pot !== undefined && shown('build').find(t => cookFor(t.holder) === a && !t.carrier), b = clamp(Math.floor(a.idleMin / 60 - 1), 0, 99);
    const sub = s === 'down' ? `NO SIGNAL ${ago(a.st.idle || 0)}` : s === 'quiet' ? `quiet ${ago(a.st.idle || 0)}` : s === 'closed' ? 'CLOSED' : a.settled ? (a.asleep ? 'asleep' : b ? `${b} bottle${b > 1 ? 's' : ''} in` : `on a break ${ago(a.idleMin * 6e4)}`) : '';
    wlabel(a.x, (a.fy || FEET) + 15 + (a.low || 0) * a.depth * 26 / Math.max(.6, V.Z), a.tag, s === 'down' ? '#ff8a7a' : s === 'quiet' ? '#ffcf6b' : s === 'closed' ? '#8a9698' : a.c, 19);
    const up = a.top - 16 - (a.z % 2) * 22 / Math.max(.6, V.Z);
    if (sub && !a.moving) { const col = s === 'down' ? '#ff8a7a' : s === 'quiet' ? '#ffcf6b' : held ? P[held.p].color : '#aab5b3'; wlabel(a.x, up, sub, col, 16, s === 'down' ? 'rgba(70,14,10,.9)' : 'rgba(18,13,11,.82)'); }
    const [hx, hy] = scr(a.x, up - 30 / Math.max(.6, V.Z)), px = Math.max(22 * V.Z, 13 * hs);
    if (s === 'quiet' || s === 'down') { g.font = VT(px * 1.5, 800); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = s === 'down' ? '#ff5a44' : '#ffcf6b'; if (Math.floor(now / 500) % 2 || s === 'quiet') g.fillText('!', hx, hy); }
    else if (a.asleep) { g.font = VT(px); g.fillStyle = '#cfd8ff'; g.textAlign = 'left'; for (let i = 0; i < 3; i++) { const k = (now / 1600 + i / 3) % 1; g.globalAlpha = 1 - k; g.fillText('z', hx + 10 * hs + k * 22 * hs, hy + 20 * hs - k * 40 * hs); } g.globalAlpha = 1; }
  }
  for (const f of floats) { const [fx, fy] = scr(f.x, f.y - f.t * 46), px = Math.max(24 * V.Z, 14 * hs); g.globalAlpha = Math.min(1, (1.6 - f.t) * 1.5); g.font = VT(px); g.textAlign = 'center'; g.fillStyle = '#120d0b'; g.fillText(f.txt, fx + 2, fy + 2); g.fillStyle = '#a9e5b0'; g.fillText(f.txt, fx, fy); g.globalAlpha = 1; }
  if (bub) { const a = bub.a, wx = bub.door ? DOOR_OUT : a.x, wy = bub.door ? FEET - 330 : FEET - a.m.f[0].h / 1.5 - 34, al = Math.min(1, bub.t * 8, (1.9 - bub.t) * 5), px = Math.max(22 * V.Z, 13 * hs);
    let [x, y] = scr(wx, wy); g.font = VT(px); const w = Math.ceil(g.measureText(bub.txt).width) + px, h = px * 1.5; x = clamp(x, w / 2 + 6, CW - w / 2 - 6); y = Math.max(y, ry + h); g.globalAlpha = al;
    g.fillStyle = '#120d0b'; g.fillRect(x - w / 2 - 3, y - h / 2, w + 6, h); g.fillRect(x - w / 2, y - h / 2 - 3, w, h + 6); g.fillStyle = '#fff8e6'; g.fillRect(x - w / 2, y - h / 2, w, h); g.fillRect(x - 5, y + h / 2, 10, 6); g.fillStyle = '#2a1d14'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(bub.txt, x, y + 1); g.globalAlpha = 1; }
  const vg = g.createRadialGradient(CW / 2, ry + rh / 2, rh * .5, CW / 2, ry + rh / 2, Math.max(rh, CW * .6)); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.5)'); g.fillStyle = vg; g.fillRect(0, ry, CW, rh);
  g.restore();
}

/* ---------- around the scene: clock, counts, the one thing that needs you, the crew (page elements) ---------- */
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
const put = (id, v, cls) => { const e = $(id); v = String(v); if (e.textContent !== v) e.textContent = v; if (cls !== undefined && e.className !== cls) e.className = cls; };
function seats() { const order = {planner: 0, builder: 1, reviewer: 2}, rank = m => Math.min(...[...m.roles].map(k => order[k] ?? 3), 3); return Object.values(MEM).filter(m => m.seat).sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label)); }
const face = m => m.cook ? m.cook.k : m.roles.has('planner') ? 'planner' : m.roles.has('reviewer') ? 'reviewer' : m.seat ? want(m) : null;   // a seat with no stove and no job yet still has a face
function word(m, st, held) {   // two or three words; the sentence is one tap away on the card
  const c = m.cook, away = c && c.settled, t = st.idle ? ago(st.idle) : '';
  const here = seenHere(m, clk), elsewhere = focusRepo !== null && st.s === 'working' && !(here !== null && clk - here < 6e5);   // busy, but not in the project picked
  return st.s === 'closed' ? 'Switched off' : st.s === 'down' ? `No signal ${t}` : st.s === 'quiet' ? `Quiet ${t}` : held ? 'Cooking' : elsewhere ? 'On another project' : st.s === 'working' ? 'Working' : away ? (c.asleep ? 'Asleep out back' : 'On a break') : 'Idle';
}
let hudSig = '', crewSig = '', projSig = '', youSig = '', bookSig = '';
// The last day of one project in numbers, straight from the feed's own lines: nothing here is estimated.
function ledger(p) {
  // An arrival counts once: a line that repeats where its ticket already stands (GitHub can report a
  // close twice) is not a second merge. The kitchen's own counters follow the same rule.
  const stood = {}; for (const st of START) stood[st.key] = st.at;
  const ev = EV.filter(e => e.p === p.i && (e.mark || (stood[e.key] !== e.to && (stood[e.key] = e.to, true))));
  const n = f => ev.filter(f).length, first = {}, lead = [], who = {}, span = Math.max(1, Math.round((UNTIL - SINCE) / 36e5)), hours = Array(span).fill(0), done = Array(span).fill(0);
  for (const e of ev) {
    if (e.to === 'build' && !first[e.key]) first[e.key] = e.t;
    if (e.to === 'ship' && first[e.key]) lead.push(e.t - first[e.key]);
    const w = e.mark ? e.by : e.to === 'build' ? e.who : null; if (w) who[short(w)] = (who[short(w)] || 0) + 1;
    if (e.t >= SINCE && e.t <= UNTIL) { const h = clamp(span - 1 - Math.floor((UNTIL - e.t) / 36e5), 0, span - 1); hours[h]++; if (e.to === 'ship') done[h]++; }   // both ends of the window are inside it: the first and the last cell
  }
  lead.sort((a, b) => a - b);
  return {span, moves: ev.length, last: ev.length ? ev[ev.length - 1].t : null, fresh: n(e => e.from === null), taken: n(e => e.to === 'build'), plated: n(e => e.to === 'review'), ok: n(e => e.mark && e.mark !== 'bounce'), back: n(e => e.mark === 'bounce'), served: n(e => e.to === 'ship'),
    lead: lead.length ? lead[lead.length >> 1] : null, who: Object.entries(who).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])), hours, done};
}
const bookOpen = new Set();
// Below the kitchen: one line a project; a click opens it. Pictures first, few numbers: how far along
// the whole project is, where its work stands now, then the last day as a chart and three figures.
function books() {
  const box = $('books'), STAGES = [['Not started', 'backlog'], ['On the rail', 'ready'], ['Cooking', 'build'], ['At the pass', 'review']], FLAGS = [['waiting on you', 'owner', 'you'], ['in re-think', 'blocked', 'bad']];
  const count = (p, st) => at(st).filter(t => t.p === p.i).length + (st === 'backlog' ? p.backlog : 0);
  const sig = GEN + '|' + P.map(p => p.repo + p.name + p.state + p.color + JSON.stringify([p.code, p.progress]) + [...STAGES, ...FLAGS].map(c => count(p, c[1]))).join() + [...bookOpen] + focusRepo + (looking ? 'at' + Math.floor(clk / 6e4) : Math.floor(Date.now() / 6e4));
  if (sig === bookSig) return; bookSig = sig; box.textContent = '';
  const big = v => v.toLocaleString('en-US'), fig = (v, lab, cls) => { const d = el('div', 'bt' + (cls ? ' ' + cls : '')); d.append(el('b', '', v), el('span', '', lab)); return d; };
  for (const p of P) {
    const L = ledger(p), d = el('details', 'book'), sum = el('summary'), dot = el('i', 'dot'), top = Math.max(1, ...L.hours); dot.style.background = p.color; d.open = bookOpen.has(p.repo);
    d.ontoggle = () => { if (d.open) bookOpen.add(p.repo); else bookOpen.delete(p.repo); };
    sum.append(dot, el('b', '', p.name)); if (p.state !== 'on') sum.append(el('small', '', p.state));
    sum.append(el('span', 'bs', L.moves ? `${L.moves} move${L.moves > 1 ? 's' : ''} in the last ${L.span} h, the latest ${ago(Math.max(0, (polled && !looking && Date.now() - GEN < RULES.freshMin * 6e4 ? Date.now() : UNTIL) - L.last))} ago` : `Quiet for the last ${L.span} h`));
    // the closed line carries the day as a small picture, so a busy project shows without a click
    const spark = el('span', 'spark'); spark.setAttribute('aria-hidden', 'true'); for (const c of L.hours) { const b = el('i'); b.style.height = (c ? 20 + 80 * c / top : 8).toFixed(0) + '%'; b.style.background = c ? p.color : ''; spark.append(b); } sum.append(spark);
    d.append(sum);
    // how far along the whole project is: its issues done, of all it has
    const G = p.progress, all = G ? G.done + G.open : 0;
    if (all) { const pct = Math.round(100 * G.done / all), row = el('div', 'pg'), bar = el('div', 'pgb'), fill = el('i'); fill.style.width = pct + '%'; fill.style.background = p.color; bar.append(fill); bar.setAttribute('role', 'img'); bar.setAttribute('aria-label', `${pct}% of this project's issues are done`);
      const say = el('p'); say.append(el('b', '', pct + '%'), el('span', '', `of its issues are done, ${big(G.done)} of ${big(all)}`)); row.append(say, bar); d.append(row); }
    // where the work stands: the four stations in order, each as wide as its share
    const flow = el('div', 'flow'), counts = STAGES.map(c => count(p, c[1])), most = Math.max(1, ...counts);
    STAGES.forEach(([lab], i) => { const seg = el('div', 'fs' + (counts[i] ? '' : ' none')), bar = el('i'); seg.style.flexGrow = (1 + 2.5 * counts[i] / most).toFixed(2); if (counts[i]) { bar.style.background = p.color; bar.style.opacity = (.4 + .2 * i).toFixed(1); } seg.append(bar, el('b', '', big(counts[i])), el('span', '', lab)); flow.append(seg); });
    d.append(el('h3', '', looking ? `Where the work stood at ${hhmm(clk)}` : 'Where the work stands'), flow);
    const flags = el('div', 'flags'); for (const [lab, st, cls] of FLAGS) { const v = count(p, st); if (v) { const f = el('span', 'flag ' + cls); f.append(el('b', '', v), el('span', '', lab)); flags.append(f); } }
    if (flags.children.length) d.append(flags);
    // the last day: a bar an hour, as tall as its moves, green where work was completed
    const chart = el('div', 'chart'); chart.setAttribute('role', 'img'); chart.setAttribute('aria-label', `Moves in each of the last ${L.span} hours, oldest first: ${L.hours.join(', ')}`);
    L.hours.forEach((c, i) => { const col = el('i'), bar = el('b'); bar.style.height = (c ? 12 + 88 * c / top : 0).toFixed(0) + '%'; bar.style.background = p.color; col.title = `${c} move${c === 1 ? '' : 's'}${L.done[i] ? `, ${L.done[i]} completed` : ''}, ${L.span - i} h ago`;
      if (L.done[i]) { const g = el('em'); g.style.height = (100 * L.done[i] / c).toFixed(0) + '%'; bar.append(g); } col.append(bar); chart.append(col); });
    const ends = el('div', 'hrl'); for (let q = 4; q >= 0; q--) ends.append(el('span', '', q ? `${Math.round(L.span * q / 4)} h ago` : looking ? hhmm(UNTIL) : 'now'));
    const head = el('h3', 'hk', `The last ${L.span} hours`), key = el('span', 'key'); key.append(el('i'), el('span', '', 'moves'));
    if (L.served) { const g = el('i', 'g'); key.append(g, el('span', '', 'completed')); } head.append(key);
    const figs = el('div', 'bts'); figs.append(fig(L.served, 'Completed', L.served ? 'good' : '')); key.children[0].style.background = p.color;
    // code that landed: pull requests merged in the window and the lines GitHub counts for them
    const C = p.code, merged = C ? C.pulls + C.unread : 0;
    if (C) { const t = el('div', 'bt code'), pm = el('div', 'pm'), split = el('div', 'split'), add = el('i'), sum2 = C.added + C.removed;
      figs.append(fig(big(merged), 'Pull requests merged', merged ? 'good' : ''));
      pm.append(el('b', 'add', '+' + big(C.added)), el('b', 'rem', '\u2212' + big(C.removed))); add.style.width = (sum2 ? 100 * C.added / sum2 : 0).toFixed(0) + '%'; split.append(add); if (!sum2) split.className = 'split none';
      t.append(pm, split, el('span', '', `${C.unread ? 'At least. ' : ''}Lines added and removed, in ${big(C.files)} file${C.files === 1 ? '' : 's'}`)); figs.append(t); }
    // a day in which nothing moved and nothing merged is one quiet line, not an empty chart and three zeros
    if (L.moves || merged) d.append(head, chart, ends, figs); else d.append(el('h3', '', `The last ${L.span} hours`), el('p', 'bw', 'Nothing moved and nothing merged.'));
    const notes = []; if (L.lead !== null) notes.push(`Pick-up to done typically takes ${ago(L.lead)}.`); if (L.back) notes.push(`Review sent ${L.back} back.`);
    if (notes.length) d.append(el('p', 'bw', notes.join(' ')));
    if (L.who.length) d.append(el('p', 'bw', 'Who: ' + L.who.map(([w, c]) => `${w} ${c}`).join(', ')));
    const only = el('button', 'chip'); only.type = 'button'; only.textContent = focusRepo === p.repo ? 'Show every project in the kitchen' : 'Show only this project in the kitchen'; only.onclick = () => refocus(focusRepo === p.repo ? null : p.repo, p.name);
    d.append(only); box.append(d);
  }
}
function hud(now) {
  const n = k => shown(k).length, fresh = live && polled && Date.now() - GEN < RULES.freshMin * 6e4;
  put('hClock', hhmm(clk)); put('hDay', new Date(clk).toLocaleDateString([], {weekday: 'short', day: 'numeric', month: 'short'}));
  put('hMode', fresh ? 'Live' : live ? 'Snapshot' : !playing ? 'Paused' : `Replay ${speed}×`, 'pill ' + (fresh ? 'live' : live ? 'snap' : 'replay'));
  put('nCook', n('build')); put('nPass', n('review')); put('nBack', tally('sent')); put('nServed', tally('served')); put('nYou', n('owner'));
  if (pinned && pinned.kind === 'you') { const sig = asks().map(t => t.key).join(); if (sig !== youSig) { youSig = sig; fill(pinned); } }
  // one strip for what needs attention; a new move takes it over for a few seconds
  const say = toast && inView(toast.p) ? toast : null, al = ALERTS.length ? ALERTS[Math.floor(now / 4200) % ALERTS.length] : null, kind = say ? say.kind || 'move' : al ? (al.bad ? 'bad' : 'warn') : 'calm';
  put('hAlert', say ? say.txt : al ? al.txt + (ALERTS.length > 1 ? `  (+${ALERTS.length - 1} more)` : '') : EV.length ? 'All calm. Nothing needs you in the kitchen.' : '', 'alert ' + kind);
  // the projects, each with its own few numbers: the same signs and colours as the counters above
  const mineOf = p => [['c1', 'nCook', at('build').filter(t => t.p === p.i).length, 'cooking'], ['c2', 'nPass', at('review').filter(t => t.p === p.i).length, 'at the pass'], ['c4', 'nServed', (stats.by[p.i] || {}).served || 0, 'served'], ['c5', 'nYou', at('owner').filter(t => t.p === p.i).length, 'for you']];
  const ps2 = P.map(p => p.name + p.color + p.state + mineOf(p).map(c => c[2])).join() + focusRepo;
  if (ps2 !== projSig) { projSig = ps2; const box = $('proj'); box.textContent = '';
    if (P.length) box.append(el('span', 'plead', `${P.length} project${P.length > 1 ? 's' : ''}`));
    for (const p of P) { const b = el('button', 'chip' + (focusRepo === p.repo ? ' on' : focusRepo !== null ? ' off' : '')), dot = el('i'), nums = mineOf(p).filter(c => c[2]); dot.style.background = p.color; b.type = 'button'; b.append(dot, el('span', '', p.name));
      if (p.state === 'paused') b.append(el('small', '', 'paused'));
      for (const [cls, id, v] of nums) { const n = el('span', 'n ' + cls), host = $(id) && $(id).parentNode, ic = host && host.querySelector('svg'); if (ic) n.append(ic.cloneNode(true)); n.append(el('b', '', v)); b.append(n); }
      if (!nums.length) b.append(el('small', '', 'nothing on'));
      b.setAttribute('aria-pressed', focusRepo === p.repo); b.title = `${p.name}: ${nums.map(c => `${c[2]} ${c[3]}`).join(', ') || 'nothing on'}. Click to show it alone.`; b.onclick = () => refocus(focusRepo === p.repo ? null : p.repo, p.name); box.append(b); }
    if (focusRepo !== null && focusP() < 0) { const b = el('button', 'chip on'); b.type = 'button'; b.append(el('span', '', focusName || focusRepo), el('small', '', 'not in this feed')); b.setAttribute('aria-pressed', true); b.title = `${focusName || focusRepo} is missing from the latest feed. Its kitchen is empty until it is back. Click to show every project.`; b.onclick = () => refocus(null); box.append(b); } }
  books();
  const rows = seats().map(m => { const st = memberStatus(m), held = shown('build').find(t => t.holder && who(t.holder) === m.key); return {m, st, held, w: word(m, st, held)}; });
  const sig = rows.map(r => r.m.label + r.st.s + r.w + (r.held ? r.held.key : '') + r.m.acts.filter(a => a.t <= clk).length).join('|') + Math.floor(clk / 9e5);
  if (sig === crewSig) return; crewSig = sig; const box = $('crew'); box.textContent = '';
  for (const {m, st, held, w} of rows) {
    const b = el('button', 'seat s-' + st.s), av = el('span', 'av'), k = face(m); b.type = 'button'; b.title = st.why;
    if (k) { const f = META[k].f[0], last = META[k].f[META[k].f.length - 1], z = 46 / f.w; av.style.backgroundImage = `url(${k}.png)`; av.style.backgroundSize = `${(last.x + last.w) * z}px auto`; av.style.backgroundPosition = `${-f.x * z}px ${-(META[k].H - f.h) * z - 3}px`; }
    const who = el('span', 'who'); who.append(el('b', '', m.short), el('small', '', VENDOR[m.vendor] || ''));
    const state = el('span', 'state'); state.append(el('i'), el('span', '', w));
    if (held) { const tk = el('span', 'tk'), dot = el('i'); dot.style.background = P[held.p].color; tk.append(dot, el('span', '', `#${held.n}`)); tk.title = `${P[held.p].name} #${held.n}: ${held.d.title || ''}`; state.append(tk); }
    // the last day as a strip: one tick per thing this seat did, so a long silence is a visible gap
    const strip = el('span', 'day'); strip.title = 'The last 24 hours, now at the right. Each tick is something this seat did.';
    for (const a of m.acts) { const x = 1 - (clk - a.t) / 864e5; if (a.t <= clk && x >= 0) { const tick = el('i'); tick.style.left = (x * 100).toFixed(1) + '%'; strip.append(tick); } }
    const seen = lastSeen(m, clk); if (st.s === 'quiet' || st.s === 'down') { const gap = el('em'); gap.style.left = (Math.max(0, 1 - (clk - (seen || SINCE)) / 864e5) * 100).toFixed(1) + '%'; strip.append(gap); }
    b.append(av, who, state, strip);
    b.onclick = () => { const h = {kind: 'member', who: m.key}, r = b.getBoundingClientRect(); if (pinned && pinned.who === h.who) { pinned = null; card.style.display = 'none'; return; } pinned = h; hover = null; showCard(h, r.left + 20, r.top - 8, true, true); };
    box.append(b);
  }
  if (!rows.length) box.append(el('p', 'mute', 'No agents in the feed yet.'));
}
function draw(now, dt) {
  hits = []; V = view();
  tf(1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.fillStyle = '#0b0f12'; g.fillRect(0, 0, CW, CH2);
  drawScene(now);
  if (((draw.n = (draw.n || 0) + 1) % 12) === 1) hud(now);
}

/* ---------- cards: what a ticket or an agent is ---------- */
const card = $('card');
const link = d => { if (!d.url || !/^https:\/\/github\.com\//.test(d.url)) return []; const a = el('a', '', d.pr ? `Open the issue (PR #${d.pr})` : 'Open the issue'); a.href = d.url; a.target = '_blank'; a.rel = 'noopener'; return [a]; };
const asks = () => shown('owner').slice().sort((a, b) => age(b) - age(a) || a.seq - b.seq);   // what waits on the owner, the longest wait first
function fill(h) {
  card.textContent = '';
  if (h.kind === 'book') { card.append(el('div', 'top', 'The recipe book'), el('span', 'tag gold', 'coming'), el('div', 'st', 'How the kitchen gets better at its own work. Each trial will be one recipe card: the change being tried and the one number it should move. A trial that works stays in the book, one that fails is torn out.'), el('div', 'st', 'The book is closed because that loop is not running yet.')); return; }
  if (h.kind === 'you') { const list = asks(), head = el('div', 'top'), x = el('button', 'x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Close the list'); x.onclick = shut;
    head.append(el('span', '', list.length ? `Waiting on you: ${list.length}` : 'Nothing is waiting on you.'), x); card.append(head);
    for (const t of list) { const d = t.d, p = P[t.p] || {name: '', color: '#999'}, box = el('div', 'you'), top = el('div', 'top'), chip = el('span', 'chip'); chip.style.background = p.color;
      top.append(chip, el('span', '', `${p.name} #${t.n}`), el('span', 'tag', t.old ? `since before ${hhmm(SINCE)}` : `waiting ${ago(age(t))}`));
      box.append(top, el('h3', '', d.title || UNTITLED())); if (d.ask) box.append(el('div', 'ask', d.ask)); box.append(...link(d)); card.append(box); }
    return; }
  if (h.kind === 'ticket') { const t = T[h.key], d = t.d, p = P[t.p] || {name: '', color: '#999'}, top = el('div', 'top');
    const chip = el('span', 'chip'); chip.style.background = p.color; top.append(chip, el('span', '', `${p.name} #${t.n}`));
    if (d.tier) top.append(el('span', 'tag', d.tier)); if (d.pair) top.append(el('span', 'tag gold', 'needs two reviews')); if (t.bounces) top.append(el('span', 'tag red', `sent back ${t.bounces}×`));
    for (const l of (d.labels || []).slice(0, 3)) top.append(el('span', 'tag', l));
    const holder = t.holder ? ` with ${short(t.holder)}` : '', since = t.old ? `since before ${hhmm(SINCE)}` : `for ${ago(age(t))}`;
    card.append(top, el('h3', '', d.title || UNTITLED()), el('div', 'st', `${PLACE[t.state] ? PLACE[t.state][0].toUpperCase() + PLACE[t.state].slice(1) : ''}${t.state === 'build' || t.state === 'review' ? holder : ''} ${since}${t.state === 'review' && t.ok ? `, ${t.ok} approval${t.ok > 1 ? 's' : ''}` : ''}`));
    if (d.ask && t.state === 'owner') card.append(el('div', 'ask', d.ask));
    card.append(...link(d));
  } else { const a = h.kind === 'agent' ? BY[h.id] : null, mems = a ? a.members : [MEM[h.who]].filter(Boolean), top = el('div', 'top');
    top.append(el('span', '', a ? a.tag : mems[0] ? mems[0].short : '')); card.append(top);
    if (a && a.role === 'merge') card.append(el('div', 'st', 'The merge. Carries approved plates out to the dining room.'));
    if (a && !mems.length && a.role !== 'merge') card.append(el('div', 'st', 'Nobody in this role has signed anything in this window.'));
    for (const m of mems) { const st = memberStatus(m, a ? a.role : undefined), box = el('div'); box.append(el('h3', '', `${m.label.replace(/^agent:\s*/i, '')}${m.vendor ? ` · ${VENDOR[m.vendor] || m.vendor}` : ''}`), el('div', 'st', st.why));
      const ul = el('ul'); for (const x of m.acts.filter(x => x.t <= clk).slice(-4).reverse()) { const pi = pOf(x.key), n = nOf(x.key); ul.append(el('li', '', `${hhmm(x.t)}  ${x.did}${P[pi] ? `, ${P[pi].name} #${n}` : ''}`)); } if (ul.children.length) box.append(ul); card.append(box); }
    if (a && a.settled) card.append(el('div', 'st', `Out the back for ${ago(a.idleMin * 6e4)}: nothing of theirs is waiting.`));
  }
}
function showCard(h, px, py, pin, above) {   // px, py: a point in the window; the card is placed inside the stage
  fill(h); card.style.display = 'block'; card.classList.toggle('pin', !!pin);
  const sr = $('stage').getBoundingClientRect(), cx = px - sr.left, cy = py - sr.top, cw = card.offsetWidth, chh = card.offsetHeight; let x = cx + 14, y = above ? cy - chh : cy + 14;
  if (x + cw > sr.width - 8) x = Math.max(8, cx - cw - 14); if (!above && y + chh > sr.height - 8) y = Math.max(8, cy - chh - 14);
  card.style.left = x + 'px'; card.style.top = Math.max(8, y) + 'px';
}
function probe(ev) { const r = cv.getBoundingClientRect(), x = (ev.clientX - r.left) * CW / r.width, y = (ev.clientY - r.top) * CH2 / r.height; for (let i = hits.length - 1; i >= 0; i--) { const h = hits[i]; if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return {h, cx: ev.clientX, cy: ev.clientY, x, y}; } return {h: null, x, y}; }
cv.addEventListener('pointermove', ev => { if (ev.pointerType === 'touch' || pinned) return; const p = probe(ev); hover = p.h; cv.style.cursor = p.h ? 'pointer' : 'default'; if (hover) showCard(hover, p.cx, p.cy); else card.style.display = 'none'; });
cv.addEventListener('pointerleave', () => { if (!pinned) { hover = null; card.style.display = 'none'; } });
cv.addEventListener('click', ev => {
  const p = probe(ev);
  if (p.h) { shut(); pinned = p.h; hover = null; showCard(p.h, p.cx, p.cy, true); return; }
  if (pinned) { shut(); return; }
  if (kz < .5) { peekX = (p.x - V.ox) / V.Z; cam.x = peekX; peek = 9; }   // tap the room to lean in; it drifts back out
});
// An open card is a view of the feed and of the project picked. After a new feed or a new pick it is
// written again from what is true now, or shut if what it showed is no longer in view.
function recard() { if (!pinned) return; const t = pinned.kind === 'ticket' ? T[pinned.key] : null; if (pinned.kind === 'ticket' && (!t || !inView(t.p)) || pinned.kind === 'agent' && !BY[pinned.id]) return shut(); fill(pinned); }
const shut = () => { pinned = null; card.style.display = 'none'; $('you').setAttribute('aria-expanded', false); };
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') shut(); });
// the "for you" counter opens the list behind the number: each ask, the longest wait first, with the reply it needs
$('you').onclick = () => { if (pinned && pinned.kind === 'you') return shut(); const r = $('you').getBoundingClientRect(); pinned = {kind: 'you'}; hover = null; showCard(pinned, r.right, r.bottom - 6, true); $('you').setAttribute('aria-expanded', true); };

/* ---------- the list in words ---------- */
function ticker() {
  const ul = $('tick'); ul.textContent = '';
  const rows = EV.filter(e => told.has(eid(e)) && inView(e.p) && line(e)).slice(-60).reverse();   // in time order, whenever each was read
  for (const e of rows) { const li = el('li', e.mark === 'bounce' || e.to === 'blocked' ? 'bad' : e.to === 'ship' ? 'good' : ''), dot = el('i'); dot.style.background = P[e.p] ? P[e.p].color : '#999'; dot.title = P[e.p] ? P[e.p].name : ''; li.append(el('time', '', hhmm(e.t)), dot, el('span', '', line(e))); ul.append(li); }
  if (!rows.length) ul.append(el('li', '', 'Nothing has moved yet in this window.'));
}
function lede() {
  const s = polled && Date.now() - GEN < RULES.freshMin * 6e4 ? `Live from GitHub, updated ${ago(Date.now() - GEN)} ago.` : `A snapshot of ${new Date(UNTIL).toLocaleString([], {weekday: 'long', hour: 'numeric', minute: '2-digit'})}, replayed from GitHub.`;
  const t = `${s} Every walk, ticket and plate is a real claim, review or merge across ${P.map(p => p.name).join(', ') || 'your projects'}.`; if ($('lede').textContent !== t) $('lede').textContent = t;
}
// The kitchen is live: it only needs "Look back". Looking back (or a feed that is not fresh) brings out
// the replay controls, and catching up puts them away again. Pause shows whenever the page is paused.
function modeUI() {
  $('play').textContent = playing ? 'Pause' : 'Play'; $('spd').textContent = `Speed ${speed}×`;
  for (const id of ['spd', 'scrub', 'live']) $(id).hidden = !looking;
  $('play').hidden = !looking && playing; $('look').hidden = looking || !EV.length;
}
// Where a replay starts: the first line inside the last hours (?hours= or replayH). Nothing inside
// them means the end of the list: it has all happened already, and nothing older is replayed.
const replayHours = () => +new URLSearchParams(location.search).get('hours') || RULES.replayH;
function replayFrom() { const from = UNTIL - replayHours() * 36e5, k = EV.findIndex(e => e.t >= from); return k < 0 ? EV.length : k; }
function lookBack() { const k = replayFrom();
  if (k >= EV.length) { toast = {txt: `Nothing moved in the last ${replayHours()} hours.`, t: 0, kind: ''}; return; }
  reset(k); live = false; looking = true; playing = true; speed = 4; modeUI(); }

/* ---------- boot ---------- */
let ready = false, last = performance.now();
function frame(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now; if (!((frame.n = (frame.n || 0) + 1) & 15) || sceneH() !== CH2) layout();
  if (ready) { step(dt, now); draw(now, dt); } else { tf(1, 0, 0); g.fillStyle = '#0b0f12'; g.fillRect(0, 0, CW, CH2); g.fillStyle = '#f6efe2'; g.font = VT(22 * hs, 500); g.textAlign = 'center'; g.fillText(bootMsg, CW / 2, CH2 / 2); }
  requestAnimationFrame(frame);
}
let bootMsg = 'Firing up the kitchen…';
$('play').onclick = () => { playing = !playing; modeUI(); };
$('spd').onclick = () => { speed = speed >= 8 ? 1 : speed * 2; modeUI(); };
$('look').onclick = lookBack;
$('view').onclick = () => { follow = !follow; peek = 0; $('view').setAttribute('aria-pressed', follow); $('view').textContent = follow ? 'Close up' : 'Whole kitchen'; };
$('live').onclick = () => { reset(EV.length); live = true; looking = false; playing = true; clk = Math.max(clk, UNTIL); modeUI(); };
$('snd').onclick = () => { const on = $('snd').getAttribute('aria-pressed') !== 'true'; audio(on); $('snd').setAttribute('aria-pressed', on && !!AC); $('snd').textContent = on && AC ? 'Sound on' : 'Sound off'; };
$('scrub').oninput = e => { live = false; looking = true; reset(+e.target.value); modeUI(); };
const params = new URLSearchParams(location.search), asked = params.get('feed');
// ?feed= may point at another file on this site only: a link must not be able to put someone else's data in the kitchen
// A site that hosts the page can say where its feed is and how often to ask: window.KITCHEN = {feed, poll} before this script
const HOST = window.KITCHEN || {}; if (HOST.poll > 0) RULES.pollS = HOST.poll;
const FEED_URL = asked && new URL(asked, location.href).origin === location.origin ? asked : HOST.feed || 'feed/events.json';
let LOCKED = false; const UNTITLED = () => LOCKED ? 'Locked. The title shows once the kitchen is unlocked.' : '(no title in the feed)';
function take(feed, first) {
  LOCKED = !!feed.teaser;
  const done = applied; ingest(feed); cast();
  if (first) { const fresh = polled && Date.now() - GEN < RULES.freshMin * 6e4 && params.get('mode') !== 'replay';
    if (fresh) { reset(EV.length); live = true; looking = false; } else { looking = true; reset(replayFrom()); live = false; }   // nothing inside the replay hours: it has all happened already
  } else {
    // What a ticket IS comes from its lines in time order: every line that has played, and any late
    // line older than one of that ticket's played lines (a project back from a missed poll, a move
    // GitHub reported late), have happened. What is still to be SHOWN is the rest. A late line can so
    // never rewind a ticket, nothing plays twice, and the history itself stays in time order for the
    // scrubber and the list.
    const newest = {}; for (const e of EV) if (done.has(eid(e))) newest[e.key] = Math.max(newest[e.key] || 0, e.t);
    const had = new Set(EV.filter(e => done.has(eid(e)) || e.t < (newest[e.key] || 0)).map(eid)), here = new Set(P.map(p => p.repo)), wasLive = live;
    reset(0, had);
    for (const id of done) if (!here.has(id.slice(0, id.indexOf('#')))) applied.add(id);   // a project missing from this poll keeps its played lines for when it returns
    live = wasLive && !todo.length; if (wasLive) clk = Math.max(clk, Math.min(Date.now(), UNTIL));
  }
  modeUI(); lede(); recard();
}
async function load(first) {
  try {
    let feed = window.FLEET_FEED;
    if (!feed) { const r = await fetch(FEED_URL, {cache: 'no-store'}); if (!r.ok) throw new Error(r.status); feed = await r.json(); polled = true; }
    if (first || Date.parse(feed.generated) !== GEN) take(feed, first);
  } catch (err) { if (first) { ingest({since: new Date(Date.now() - 864e5).toISOString(), until: new Date().toISOString(), generated: new Date(0).toISOString(), projects: [], agents: []}); cast(); reset(0); live = true; bootMsg = ''; toast = {txt: 'No feed yet. The kitchen is open, nothing is on.', t: 0, kind: ''}; } }
  if (!window.FLEET_FEED) setTimeout(function again() { if (document.hidden) setTimeout(again, 1000); else load(false); }, RULES.pollS * 1000);   // nobody watching, nobody asking
}
layout();
if (narrow) { follow = true; kz = 1; $('view').setAttribute('aria-pressed', true); $('view').textContent = 'Close up'; }   // a phone starts close up; the whole kitchen is one tap away
if (matchMedia('(prefers-reduced-motion: reduce)').matches) { playing = false; }
const imgs = [bg, ...Object.values(IMG)];
// A page that opens in a hidden tab asks for nothing until someone looks at it
const seen = () => new Promise(r => { if (!document.hidden) return r(); const f = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', f); r(); } }; document.addEventListener('visibilitychange', f); });
Promise.all([seen().then(() => load(true)), ...imgs.map(i => new Promise(r => { if (i.complete && i.naturalWidth) r(); else { i.onload = r; i.onerror = r; } })), document.fonts && document.fonts.load ? document.fonts.load('20px Inter').catch(() => {}) : 0]).then(() => { ready = true; modeUI(); });
requestAnimationFrame(frame);
window.__k = {get evi() { return evi; }, get n() { return EV.length; }, get live() { return live; }, set speed(v) { speed = v; modeUI(); }, set follow(v) { follow = v; }, reset, get clk() { return clk; }, set clk(v) { clk = v; }, get chars() { return CH.map(a => ({id: a.id, x: Math.round(a.x), s: a.st.s, idle: Math.round(a.idleMin), why: a.st.why})); }, get alerts() { return ALERTS; }, get tickets() { return ORDER.map(k => ({key: k, state: T[k].state, holder: T[k].holder})); }, get stats() { return stats; }, get hits() { return hits; }};
})();
