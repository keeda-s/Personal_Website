// The island in real 3D: its granite boulders, shaped after the painting, and one tree, grown in code, that gets bigger as the work does.
// Each project is a main limb (1 Looksy, 2 Rig2Rescue, 3 the next one). The tree as a whole ages a little every day.
// Drawn with three.js on its own canvas over the painted sea and sky, through the same camera as the painting
// (one unit above the water, the horizon at HZ, F wide), so it sits in the scene and stays sharp at any zoom.
(function () {
  const THREE = window.THREE;
  if (!THREE) return;
  const HZ = .5911, F = 2.2, A = 1928 / 1072, PW = 2752, PH = 1536;   // the painting's camera and size
  const BIRTHDAY = Date.UTC(2026, 11, 14);                            // the day the tree was planted
  const DAILY = .004, G_MAX = 1.8;                                    // how much it ages a day, and where it stops
  const UNIT = .045;                                                   // world units per unit of the tree's plan
  const LEAF = 1.55 / 2.9;
  const params = new URLSearchParams(location.search);
  // the sakura is the island's tree; ?tree=juniper and ?gentree bring back the others. Nothing of the generated tree (its wood,
  // its roots, its textures) is made or loaded under the sakura, so no other tree is ever on screen before it.
  const SAK = (params.get("tree") || "sakura") === "sakura" && !params.has("gentree") && !params.has("realtree");

  // ---------- small helpers ----------
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const mix = (a, b, k) => a + (b - a) * k;
  function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const bez = (a, c, b, t) => { const u = 1 - t; return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1], u * u * a[2] + 2 * u * t * c[2] + t * t * b[2]]; };
  const bezD = (a, c, b, t) => { const u = 1 - t; return [2 * u * (c[0] - a[0]) + 2 * t * (b[0] - c[0]), 2 * u * (c[1] - a[1]) + 2 * t * (b[1] - c[1]), 2 * u * (c[2] - a[2]) + 2 * t * (b[2] - c[2])]; };
  const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // a point of the painting (pixels) at distance Z, in the world (three.js looks down -z)
  const fromPlate = (px, py, Z) => new THREE.Vector3((px / PW - .5) * A * F * Z, 1 - (py / PH - HZ) * F * Z, -Z);
  const sizeAt = (rx, ry, Z) => [rx / PW * A * F * Z, ry / PH * F * Z];

  // ---------- renderer, scene, camera ----------
  const canvas = document.createElement("canvas");
  canvas.id = "tree"; canvas.className = "tree";
  const host = document.getElementById("stage");
  host.parentNode.insertBefore(canvas, host.nextSibling);
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.localClippingEnabled = true;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xb8c0d8, 0, 110);
  const camera = new THREE.PerspectiveCamera(30, 1, .002, 400);
  if (params.has("noshadow")) renderer.shadowMap.enabled = false;
  const CAM0 = new THREE.Vector3(0, 1, 0);
  camera.position.copy(CAM0);
  const water = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)];     // nothing below the sea is drawn: the painted water is there

  // light: a soft sun from the upper left and in front, like the painting's, and the sky's own light
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  const hemi = new THREE.HemisphereLight(0xbfcbe6, 0x8a7268, 1);
  scene.add(sun, sun.target, hemi);
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.radius = 4; sun.shadow.blurSamples = 12;
  sun.shadow.camera.left = -12; sun.shadow.camera.right = 12; sun.shadow.camera.top = 9; sun.shadow.camera.bottom = -5;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 80; sun.shadow.bias = -.0005; sun.shadow.normalBias = .03;
  const ISLAND = new THREE.Vector3(0, 1.5, -9.8);
  sun.target.position.copy(ISLAND);
  // per time of day: sun colour and strength, sky light, ground bounce, haze. Tuned against the painted island in each light.
  const C = (r, g, b) => [r / 255, g / 255, b / 255];
  const LIGHT = {
    night: { sun: C(110, 135, 200), si: .55, sky: C(70, 90, 140), gnd: C(20, 22, 34), hi: .75, haze: C(28, 38, 66), dir: [-.5, .7, .5] },
    dawn: { sun: C(255, 192, 165), si: 5.2, sky: C(150, 140, 210), gnd: C(190, 130, 130), hi: .95, haze: C(226, 204, 218), dir: [-.65, .5, .6] },
    day: { sun: C(255, 210, 186), si: 6, sky: C(120, 128, 205), gnd: C(170, 110, 120), hi: 1.0, haze: C(196, 206, 232), dir: [-.85, .5, .35] },
    dusk: { sun: C(255, 165, 135), si: 4.2, sky: C(150, 120, 190), gnd: C(150, 95, 105), hi: 1.1, haze: C(190, 130, 150), dir: [.8, .3, -.25] },
    storm: { sun: C(150, 170, 185), si: .7, sky: C(110, 128, 140), gnd: C(50, 56, 60), hi: .8, haze: C(80, 96, 106), dir: [-.3, .9, .3] },
  };
  const lightNow = (w, st, dir) => {   // dir: where the real sun or moon stands, when the page says so
    const keys = ["night", "dawn", "day", "dusk"], out = {};
    for (const f of ["sun", "sky", "gnd", "haze", "dir"]) {
      const v = [0, 0, 0];
      if (f === "dir" && dir) for (let j = 0; j < 3; j++) v[j] = dir[j]; else keys.forEach((k, i) => { for (let j = 0; j < 3; j++) v[j] += LIGHT[k][f][j] * w[i]; });
      // a storm by night is dark: its light is scaled by how much daylight there is
      const dl = f === "dir" ? 1 : .22 + .78 * (w[2] + .7 * (w[1] + w[3]));
      for (let j = 0; j < 3; j++) v[j] = mix(v[j], LIGHT.storm[f][j] * dl, st);
      out[f] = v;
    }
    out.si = mix(keys.reduce((s, k, i) => s + LIGHT[k].si * w[i], 0), LIGHT.storm.si, st);
    out.hi = mix(keys.reduce((s, k, i) => s + LIGHT[k].hi * w[i], 0), LIGHT.storm.hi, st);
    return out;
  };

  // ---------- textures (real scans: granite from a boulder, pine bark, a tree's own leaves) ----------
  const texL = new THREE.TextureLoader();
  const tx = (p, srgb) => { const t = texL.load(p); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  // A picture the opening depends on: the first address that answers wins. Says "loaded", or "fallback" for a later address; rejects when none does.
  const blank = (srgb) => { const t = new THREE.Texture(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const pic = (srgb, ...urls) => { const t = blank(srgb);
    const ask = (i) => new Promise((ok, no) => new THREE.ImageLoader().load(urls[i], ok, undefined, no)).then((im) => { t.image = im; t.needsUpdate = true; return i ? "fallback" : "loaded"; }, (e) => { if (i + 1 < urls.length) return ask(i + 1); throw e; });
    return { t, got: ask(0) }; };
  const gtx = SAK ? () => new THREE.Texture() : tx;   // the generated tree's own textures: not fetched when it isn't the tree
  const small = innerWidth < 820;   // a phone gets half-size textures: at its size they look the same
  const stoneT = (n, srgb) => pic(srgb, ...(small ? [`tex/${n}-s.webp`, `tex/${n}.jpg`] : [`tex/${n}.jpg`, `tex/${n}-s.webp`]));
  const gd = stoneT("granite_diff", true), gn = stoneT("granite_nor"), granite = { diff: gd.t, nor: gn.t };
  // neither size to be had: granite drawn here, in the scan's own colours (its relief left flat), so the stones are never bare
  const drawnStone = (t, flat) => { const N = flat ? 1 : 256, c = document.createElement("canvas"), g = c.getContext("2d"), R = rng(77); c.width = c.height = N;
    g.fillStyle = flat ? "rgb(128,128,255)" : "rgb(168,155,140)"; g.fillRect(0, 0, N, N);
    for (let i = 0; i < (flat ? 0 : 9000); i++) { const k = (R() - .5) * 90, s = 1 + R() * R() * 5; g.fillStyle = `rgba(${168 + k | 0},${155 + k | 0},${140 + k | 0},.5)`; g.fillRect(R() * N, R() * N, s, s); }
    t.image = c; t.needsUpdate = true; return "fallback"; };
  let stoneIn = "", stoneDrawn = "";   // "loaded" or "fallback", as in index.html's ARRIVED: the texture is here, and a frame has been drawn with it
  Promise.all([gd.got.catch(() => drawnStone(gd.t)), gn.got.catch(() => drawnStone(gn.t, true))]).then((g) => { stoneIn = g.includes("fallback") ? "fallback" : "loaded"; });
  const NOISE = `
    float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
      return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
                 mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
    float grain(vec3 p){ return n3(p) * .5 + n3(p * 2.7) * .3 + n3(p * 7.3) * .2; }`;
  const UG = { uShal: { value: new THREE.Color(1, 1, 1) }, uDay: { value: 1 }, uWet: { value: 0 }, uFlash: { value: 0 }, uT: { value: 0 }, uWind: { value: 1 }, uGlow: { value: new THREE.Vector3() } };

  // ---------- the rocks ----------
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .86, metalness: 0, clippingPlanes: water, shadowSide: THREE.FrontSide });
  if (!params.has("plainrock")) rockMat.onBeforeCompile = (sh) => {
    sh.uniforms.gDiff = { value: granite.diff }; sh.uniforms.gNor = { value: granite.nor }; sh.uniforms.uFlash = UG.uFlash; sh.uniforms.uWet = UG.uWet; sh.uniforms.uT = UG.uT;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWP, vWN;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWP, vWN; uniform sampler2D gDiff, gNor; uniform float uFlash, uWet, uT;" + NOISE)
      .replace("#include <map_fragment>", `
        vec3 bw = pow(abs(normalize(vWN)), vec3(4.)); bw /= dot(bw, vec3(1.));
        vec3 P = vWP * .55;
        vec3 tc = texture2D(gDiff, P.zy).rgb * bw.x + texture2D(gDiff, P.xz).rgb * bw.y + texture2D(gDiff, P.xy).rgb * bw.z;
                // the painting's granite is paler and pinker than the scan
        tc = mix(tc, vec3(dot(tc, vec3(.3, .5, .2))), .45) * vec3(1.31, 1.16, 1.08);
        // rain stains: dark streaks running down the steep faces from the tops
        { vec3 wn0 = normalize(vWN); float st = n3(vec3(vWP.x * 7. + vWP.z * 3., vWP.y * .9, vWP.z * 7. - vWP.x * 2.));
          tc *= 1. - .2 * smoothstep(.5, .8, st) * (1. - abs(wn0.y)) * smoothstep(.1, .6, vWP.y); }
        { float sp2 = n3(vWP * 26.), sp3 = n3(vWP * 61. + 9.); tc *= .9 + .2 * grain(vWP * 13.); tc *= 1. - .15 * smoothstep(.68, .8, sp2) + .12 * smoothstep(.72, .84, sp3); }   // feldspar and mica, to be seen from the shore
        float wet = 1. - smoothstep(.1 + .4 * n3(vWP * 1.7), .55 + .3 * n3(vWP * 1.7 + 4.), vWP.y);
        tc *= mix(vec3(1.), vec3(.42, .43, .37), wet);   // the tide's band: dark, a little green, uneven along its top
        float near = 1. - smoothstep(.15, 1.2, length(vWP - cameraPosition));
        float gr = grain(vWP * 160.), sp = step(.9, n3(vWP * 420.));
        tc *= mix(1., (.86 + .26 * gr) * (1. + sp * .2), near);
        tc *= 1. - uWet * (.30 + .14 * smoothstep(.2, .8, normalize(vWN).y));      // rain darkens the stone, the tops most
        diffuseColor.rgb *= tc;
        // the sea washing at its foot: a lacy line of foam that comes and goes
        { float h = vWP.y - .012 * sin(uT * 1.3 + vWP.x * 2.1) - .008 * sin(uT * .7 + vWP.z * 3.);
          float lace = grain(vec3(vWP.xz * 18., uT * .35)) ; float band = (1. - smoothstep(.0, .035, h)) * smoothstep(-.01, .004, h);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.93, .96, .98), band * smoothstep(.42, .62, lace) * .85); }`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .3, 1. - smoothstep(.02, .3, vWP.y));\nroughnessFactor = mix(roughnessFactor, .26, uWet * .9);")
      .replace("#include <normal_fragment_maps>", `
        { vec3 nW = normalize(vWN);
          vec3 tx = texture2D(gNor, P.zy).xyz * 2. - 1., ty = texture2D(gNor, P.xz).xyz * 2. - 1., tz = texture2D(gNor, P.xy).xyz * 2. - 1.;
          vec3 ax = vec3(tx.xy + nW.zy, abs(tx.z) * nW.x), ay = vec3(ty.xy + nW.xz, abs(ty.z) * nW.y), az = vec3(tz.xy + nW.xy, abs(tz.z) * nW.z);
          vec3 wn = normalize(ax.zyx * bw.x + ay.xzy * bw.y + az * bw.z);
          float e = .002, c0 = grain(vWP * 160.);
          vec3 gx = vec3(grain((vWP + vec3(e,0,0)) * 160.) - c0, grain((vWP + vec3(0,e,0)) * 160.) - c0, grain((vWP + vec3(0,0,e)) * 160.) - c0);
          wn = normalize(wn - gx * 3. * (1. - smoothstep(.15, 1.2, length(vWP - cameraPosition))));
          normal = normalize((viewMatrix * vec4(wn, 0.)).xyz); }`)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uFlash * .6;");
  };
  // a rounded block: a sphere pushed toward a box, then weathered (the two shards the coded tree's seed splits, ?gentree)
  const RV2 = params.get("rockv") !== "1";   // ?rockv=1: the earlier, rounder boulders
  function boulder(rx, ry, rz, seed, sq, detail, ter) {
    const g = new THREE.IcosahedronGeometry(1, detail), P = g.getAttribute("position"), src = P.clone(), R = rng(seed);
    const o = [R() * 50, R() * 50, R() * 50], e = 2 + (RV2 && !ter ? 1.25 : .9) * sq, lean = ((L) => [(L() - .5) * .14, (L() - .5) * .1])(rng(seed + 999));
    const cuts = []; for (let k = 0, nk = 3 + (R() * 4 | 0); k < nk; k++) { const v = norm([R() * 2 - 1, R() * 1.6 - .5, R() * 2 - 1]); cuts.push([...v, .74 + R() * .2]); }
    if (RV2 && !ter) { const R4 = rng(seed + 4242);   // granite breaks along joints: a flat top and a couple of clean faces down the sides
      cuts.push([...norm([(R4() - .5) * .3, 1, (R4() - .5) * .3]), .62 + R4() * .14]);
      for (let k = 0; k < 2; k++) { const a = R4() * 6.283; cuts.push([...norm([Math.cos(a), (R4() - .5) * .4, Math.sin(a)]), .7 + R4() * .12]); } }
    const hash = (x, y, z) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return v - Math.floor(v); };
    const vn = (x, y, z) => { const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
      const s = (t) => t * t * (3 - 2 * t), a = s(fx), b = s(fy), c = s(fz);
      const l = (dx, dy, dz) => hash(ix + dx, iy + dy, iz + dz);
      return mix(mix(mix(l(0, 0, 0), l(1, 0, 0), a), mix(l(0, 1, 0), l(1, 1, 0), a), b), mix(mix(l(0, 0, 1), l(1, 0, 1), a), mix(l(0, 1, 1), l(1, 1, 1), a), b), c); };
    for (let i = 0; i < P.count; i++) {
      let x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      // superellipsoid: squarer sides and flatter tops, rounded edges
      const k = Math.pow(Math.pow(Math.abs(x), e) + Math.pow(Math.abs(y), e) + Math.pow(Math.abs(z), e), -1 / e);
      x *= k; y *= k; z *= k;
      for (const [fx, fy, fz, fd] of cuts) { const ex = x * fx + y * fy + z * fz - fd, W = RV2 ? .05 : .1;   // a worn joint face: flat, its edges eased
        const k2 = ex <= -W ? 0 : ex >= W ? ex : (ex + W) * (ex + W) / (4 * W), kk = RV2 ? .92 : .75; x -= fx * k2 * kk; y -= fy * k2 * kk; z -= fz * k2 * kk; }
      if (RV2 && !ter) {   // weathered granite: broad at the foot, the top drawn in and leaning a little, the mass uneven
        const lift = (y + 1) / 2, sh = 1 - .16 * lift * lift; x = x * sh + lean[0] * lift * lift; z = z * sh + lean[1] * lift * lift;
        const big = vn(x * .8 + o[1], y * .8 + o[0], z * .8 + o[2]) - .5; x *= 1 + big * .22; z *= 1 + big * .22; y *= 1 + big * .1; }
      if (ter) {   // sheets: flat ledges stepping down, each a little undercut, the way granite splits along its grain
        const Lr = 5, t = (y + 1) * Lr / 2 + vn(x * 2 + o[0], 0, z * 2 + o[2]) * .5, f = t - Math.floor(t);
        const yn = (Math.floor(t) + smooth((f - .55) / .45)) * 2 / Lr - 1;
        y = mix(y, yn, ter * .75); const ins = 1 - ter * .09 * (1 - smooth(f / .55)); x *= ins; z *= ins; }
      const n = vn(x * 1.6 + o[0], y * 1.6 + o[1], z * 1.6 + o[2]) * .6 + vn(x * 3.7 + o[1], y * 3.7 + o[2], z * 3.7 + o[0]) * .3 + vn(x * 9 + o[2], y * 9, z * 9) * .1;
      const flute = y > 0 ? .025 * Math.sin(Math.atan2(z, x) * 9 + n * 6) * smooth(y) : 0;   // rain grooves down the tops
      const pit = RV2 ? -.03 * Math.pow(Math.max(0, vn(x * 6 + o[0], y * 6 + o[1], z * 6 + o[2]) - .62) / .38, 2) * smooth(y + .3) : 0;   // weathering pits on the tops
      const d = 1 + (n - .5) * (RV2 ? .2 : .16) + flute + pit;
      P.setXYZ(i, x * rx * d, y * ry * d, z * rz * d);
    }
    // smooth shading: the sphere's corners are separate copies per face, so average the face normals of each shared point
    const keys = new Array(P.count), acc = new Map(), A = new THREE.Vector3(), B = new THREE.Vector3(), Cc = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) keys[i] = Math.round(src.getX(i) * 1e4) + "," + Math.round(src.getY(i) * 1e4) + "," + Math.round(src.getZ(i) * 1e4);
    for (let i = 0; i < P.count; i += 3) {
      A.fromBufferAttribute(P, i); B.fromBufferAttribute(P, i + 1); Cc.fromBufferAttribute(P, i + 2);
      const n = B.clone().sub(A).cross(Cc.clone().sub(A));
      for (let j = 0; j < 3; j++) { const k = keys[i + j], v = acc.get(k); if (v) v.add(n); else acc.set(k, n.clone()); }
    }
    const nrm = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) { const v = acc.get(keys[i]).clone().normalize(); nrm[i * 3] = v.x; nrm[i * 3 + 1] = v.y; nrm[i * 3 + 2] = v.z; }
    g.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
    return g;
  }
  // ---------- the stones: two of them standing apart, one low with the tree on it, one tall, and a channel of open sea between ----------
  // Each stone is an outline as you see it from the shore (x across, y up from the sea), with a depth: z is how far out its
  // middle lies, deep half its thickness along the way. planes are broad faces it broke along: a direction, a point the face
  // passes through, and how worn its edge is. cracks are planes too, opened a little. worn is how much of each corner has gone,
  // crisp how square its edges are (2 is round), rough how uneven it is, tint its own shade. In a stone's own space the
  // viewer is on the minus z side. channel is the way the fish take between them (sea-life.js): x across, z0 to z1 away from us.
  // Change a shape here and the sea has to be repainted: scripts/island-sea.
  const FORM = { tree: [-3.9, -9.7], sink: -.25, channel: { x: -.3, z0: 8, z1: 12 }, stones: [
    { z: 10, seed: 27, deep: 2, worn: .09, crisp: 4, rough: .8, tint: .97, outline: [[-7, -.9], [-6.7, .8], [-5.8, 2.1], [-4.4, 2.85], [-2.9, 2.9], [-2.1, 2.4], [-1.6, 1.1], [-1.2, -.9]],
      planes: [[-.6, .45, -.66, -5.8, 1.4, -1.2, .04], [.25, .1, -.96, -3, 1.2, -1.6, .03]], cracks: [[.8, .5, .1, -4.6, 1.2, -1.6]] },
    { z: 10, seed: 14, deep: 1.7, worn: .08, crisp: 5, rough: .8, tint: 1.03, outline: [[6.6, -.9], [6.1, .9], [5, 2], [3.9, 4.1], [2.2, 6.2], [1, 7.4], [.15, 7.6], [-.35, 6.8], [-.2, 5], [.1, 2.7], [.45, .8], [.65, -.9]],
      planes: [[.6, .42, -.68, 3, 3.6, -.9, .04], [-.25, .05, -.96, 1.4, 2.8, -1.4, .03]], cracks: [[.5, .8, .1, 2.4, 2.4, -1.4]] },
  ] };
  if (window.SEALIFE && FORM.channel) window.SEALIFE.channel = FORM.channel;   // the way between the stones, for the fish that swim it
  // The stones as a field: how far any point is from their surface, less than nothing inside. FORM.dist answers that for
  // the beach and the roots too; FORM.g is the surface itself, found on a grid of cells and then weathered.
  {
    const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483629); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
    const f = (t) => t * t * (3 - 2 * t);
    const vn = (x, y, z) => { const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), a = f(x - ix), b = f(y - iy), c = f(z - iz), l = (i, j, k) => hash(ix + i, iy + j, iz + k);
      return mix(mix(mix(l(0, 0, 0), l(1, 0, 0), a), mix(l(0, 1, 0), l(1, 1, 0), a), b), mix(mix(l(0, 0, 1), l(1, 0, 1), a), mix(l(0, 1, 1), l(1, 1, 1), a), b), c); };
    // broken faces: every patch of the stone leans its own way, with a worn edge where two meet
    const facet = (x, y, z) => { x /= 3; y /= 3; z /= 3; const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z); let W = 0, S = 0;
      for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) {
        const a = ix + i, b = iy + j, c = iz + k, h1 = hash(a, b, c), h2 = hash(a + 57, b, c), h3 = hash(a, b + 57, c), dx = x - a - h1, dy = y - b - h2, dz = z - c - h3, d = dx * dx + dy * dy + dz * dz; if (d > 1.6) continue;
        const w = Math.exp(-13 * d); W += w; S += w * (((h1 * 7.3) % 1 - .5) * dx + ((h2 * 7.3) % 1 - .5) * dy + ((h3 * 7.3) % 1 - .5) * dz); }
      return W ? S / W * 3 : 0; };
    const smax = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * .25; };
    // how far a point is from an outline (inside is negative)
    const flat = (P, x, y) => { let d = 1e9, s = 1; for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const ex = P[j][0] - P[i][0], ey = P[j][1] - P[i][1], wx = x - P[i][0], wy = y - P[i][1], t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1), bx = wx - ex * t, by = wy - ey * t; d = Math.min(d, bx * bx + by * by);
      const c1 = y >= P[i][1], c2 = y < P[j][1], c3 = ex * wy > ey * wx; if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s; } return s * Math.sqrt(d); };
    // the same, looked up in a table: an outline is asked for hundreds of thousands of times
    const table = (P) => { const T = new Float32Array(200 * 100), at = (x, y) => T[x + 200 * y]; for (let j = 0; j < 100; j++) for (let i = 0; i < 200; i++) T[i + 200 * j] = flat(P, i * .1 - 9, j * .1 - 2);
      return (x, y) => { x = clamp((x + 9) * 10, 0, 198.99); y = clamp((y + 2) * 10, 0, 98.99); const i = x | 0, j = y | 0; return mix(mix(at(i, j), at(i + 1, j), x - i), mix(at(i, j + 1), at(i + 1, j + 1), x - i), y - j); }; };
    // corners cut twice, so the outline is worn rather than ruled
    const ease = (P, c) => { for (let k = 0; k < 2; k++) P = P.flatMap((a, i) => { const b = P[(i + 1) % P.length]; return [[mix(a[0], b[0], c), mix(a[1], b[1], c)], [mix(b[0], a[0], c), mix(b[1], a[1], c)]]; }); return P; };
    const stones = FORM.stones.map((o) => { const r = rng(o.seed); return { ...o, cracks: o.cracks.map(([a, b, c, x, y, z]) => { const n = norm([a, b, c]); return [...n, n[0] * x + n[1] * y + n[2] * z]; }), outline: table(ease(o.outline, o.worn)), off: [r() * 40, r() * 40, r() * 40], planes: o.planes.map(([a, b, c, x, y, z, w]) => { const n = norm([a, b, c]); return [...n, n[0] * x + n[1] * y + n[2] * z, w]; }) }; });
    const ROUND = 1.2;
    // what is uneven about each stone changes slowly, so it is worked out on a coarse grid and read between: slow swells,
    // smaller ones, and how far the surface stands out
    const G = .36, GX = 50, GY = 26, GZ = 20;
    for (const o of stones) { const T = o.uneven = new Float32Array(GX * GY * GZ * 3), [a, b, c] = o.off;
      for (let k = 0, n = 0; k < GZ; k++) for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++, n += 3) {
        const x = i * G - 8.2, y = j * G - 1.2, z = k * G - 13.4, w1 = vn(x * .45 + a, y * .5 + b, z * .45 + c) - .5, w2 = vn(x * 1.1 + b, y * 1.2 + c, z * 1.1 + a) - .5, r = Math.abs(vn(x * .8 + c, y * .8 + a, z * .8 + b) - .5);
        T[n] = w1; T[n + 1] = w2; T[n + 2] = (w1 * 1.3 + w2 * .3 + (r - .12) * .3) * .18 + facet(x + a, y + b, z + c) * .35; } }
    const W = [0, 0, 0], uneven = (T, x, y, z) => {
      x = clamp((x + 8.2) / G, 0, GX - 1.01); y = clamp((y + 1.2) / G, 0, GY - 1.01); z = clamp((z + 13.4) / G, 0, GZ - 1.01);
      const i = x | 0, j = y | 0, k = z | 0, n = 3 * (i + GX * (j + GY * k)), X = 3, Y = 3 * GX, Z = 3 * GX * GY; x -= i; y -= j; z -= k;
      for (let q = 0; q < 3; q++) { const m = n + q; W[q] = mix(mix(mix(T[m], T[m + X], x), mix(T[m + Y], T[m + X + Y], x), y), mix(mix(T[m + Z], T[m + X + Z], x), mix(T[m + Y + Z], T[m + X + Y + Z], x), y), z); } };
    const one = (o, x, y, z) => {
      uneven(o.uneven, x, y, z);
      const q = -z - o.z, w1 = W[0], w2 = W[1], u = Math.max(0, 1 + o.outline(x, y) / ROUND), v = Math.abs(q) / o.deep;
      let d = (Math.pow(Math.pow(u, o.crisp) + Math.pow(v, o.crisp), 1 / o.crisp) - 1) * ROUND - W[2] * o.rough;
      for (const [i, j, k, s, w] of o.planes) d = smax(d, x * i + y * j + q * k - s + w1 * .12, w);
      return d;
    };
    const dist = FORM.dist = (x, y, z) => { let a = 1e9, b = 1e9; for (const s of stones) { const d = one(s, x, y, z); if (d < a) { b = a; a = d; } else if (d < b) b = d; } const k = (a - b) / .2; return a + .17 * Math.exp(-k * k); };   // a seam where they meet
    const S = .08, X0 = -7.6, Y0 = -.7, Z0 = -13, NX = Math.ceil(16.8 / S), NY = Math.ceil(8.8 / S), NZ = Math.ceil(5.9 / S), V = new Float32Array(NX * NY * NZ), id = (i, j, k) => i + NX * (j + NY * k);
    for (let k = 0, B = 4; k < NZ; k += B) for (let j = 0; j < NY; j += B) for (let i = 0; i < NX; i += B) {   // a block at a time: most of the box is nowhere near the stone
      const c = dist(X0 + (i + 1.5) * S, Y0 + (j + 1.5) * S, Z0 + (k + 1.5) * S), near = Math.abs(c) < S * B * 1.9;
      for (let q = k; q < Math.min(NZ, k + B); q++) for (let p = j; p < Math.min(NY, j + B); p++) for (let o = i; o < Math.min(NX, i + B); o++) V[id(o, p, q)] = near ? dist(X0 + o * S, Y0 + p * S, Z0 + q * S) : c; }
    // one point in the middle of every cell the surface crosses, and a square joining the four round each crossed edge
    const pos = [], cell = new Int32Array(V.length).fill(-1), idx = [], EDGE = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]], v = new Float32Array(8);
    for (let k = 0; k < NZ - 1; k++) for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) {
      let m = 0; for (let q = 0; q < 8; q++) { v[q] = V[id(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))]; if (v[q] < 0) m |= 1 << q; } if (!m || m === 255) continue;
      let x = 0, y = 0, z = 0, n = 0; for (const [a, b] of EDGE) if ((v[a] < 0) !== (v[b] < 0)) { const t = v[a] / (v[a] - v[b]); x += mix(a & 1, b & 1, t); y += mix(a >> 1 & 1, b >> 1 & 1, t); z += mix(a >> 2, b >> 2, t); n++; }
      cell[id(i, j, k)] = pos.length / 3; pos.push(X0 + (i + x / n) * S, Y0 + (j + y / n) * S, Z0 + (k + z / n) * S);
    }
    const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d); };
    for (let k = 1; k < NZ - 1; k++) for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) { const a = V[id(i, j, k)] < 0;
      if (a !== V[id(i + 1, j, k)] < 0) quad(cell[id(i, j - 1, k - 1)], cell[id(i, j, k - 1)], cell[id(i, j, k)], cell[id(i, j - 1, k)], !a);
      if (a !== V[id(i, j + 1, k)] < 0) quad(cell[id(i - 1, j, k - 1)], cell[id(i - 1, j, k)], cell[id(i, j, k)], cell[id(i, j, k - 1)], !a);
      if (a !== V[id(i, j, k + 1)] < 0) quad(cell[id(i - 1, j - 1, k)], cell[id(i, j - 1, k)], cell[id(i, j, k)], cell[id(i - 1, j, k)], !a); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    // weathering, pushed along the surface: sheets of harder and softer stone, a fine tooth, the sea's notch over the waterline;
    // and the shade that gathers in hollows, under the arch and where the stones press together (baked once, per point)
    const N = g.getAttribute("normal"), P = g.getAttribute("position"), col = new Float32Array(P.count * 3), out = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i);
      const s = (y * .987 + x * .159) * 1.5 + vn(x * .5, 3, z * .5) * 1.1, gr = Math.pow(Math.abs(s - Math.floor(s) - .5) * 2, 9) * (.35 + .65 * vn(x * .8 + 9, y, z * .8)), hard = hash(Math.floor(s), 7, 1) - .5;
      const f1 = vn(x * 2.6, y * 2.6, z * 2.6) - .5, f2 = vn(x * 6.5, y * 6.5, z * 6.5) - .5;
      let own = stones[0], od = 1e9; for (const o of stones) { const d = one(o, x, y, z); if (d < od) { od = d; own = o; } }
      // a joint the stone has started to open along: a plane, wandering a little, fading in and out
      let ck = 0; for (const [a, b, c, e] of own.cracks) { const t = (x * a + y * b + (-z - own.z) * c - e + (vn(x * 1.3, y * 1.3, z * 1.3) - .5) * .35 + (vn(x * 5, y * 5, z * 5) - .5) * .07) / .06; ck = Math.max(ck, Math.exp(-t * t) * smooth(vn(x * .7 + 5, y * .7, z * .7) * 2.4 - .5)); }
      const q = -.09 * ck - .35 * (gr * .2 + hard * .1) * (1 - .8 * smooth((ny - .55) / .3)) + f1 * .018 + f2 * .01 - Math.exp(-Math.pow((y - .2) / .24, 2)) * .11;
      out[i * 3] = x + nx * q; out[i * 3 + 1] = y + ny * q; out[i * 3 + 2] = z + nz * q;
      let occ = 0; for (const [h, w] of [[.3, .5], [.8, .6], [1.6, .5]]) occ += w * clamp(1 - dist(x + nx * h, y + ny * h, z + nz * h) / h, 0, 1);
      occ = occ * .8 + (1 - smooth(y / .5)) * .45 * (.5 + .5 * Math.max(0, -ny)) + Math.max(0, -ny) * .2 + clamp(gr * .16 - f1 * .25, 0, 1) * .75;
      const ao = (1 - Math.min(.82, occ * .75)) * (1 - .6 * ck) * own.tint * (.84 + .36 * smooth(vn(x * .55 + own.off[0], y * .8, z * .55) * 1.6 - .3)); col[i * 3] = ao; col[i * 3 + 1] = ao * .98; col[i * 3 + 2] = ao * 1.02;
    }
    g.setAttribute("position", new THREE.BufferAttribute(out, 3)); g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
    FORM.g = g.toNonIndexed();   // the rest of the island expects loose triangles
  }
  const rocks = new THREE.Group(); scene.add(rocks);
  { const m = new THREE.Mesh(FORM.g, rockMat); m.castShadow = m.receiveShadow = true; rocks.add(m); rockMat.vertexColors = true; }
  const shells = rocks.children.map((m) => ({ m }));
  rocks.updateMatrixWorld(true);
  let sandMat = null;
  // the beach: sand heaped against the foot of the rocks, sloping into the sea, so the shoreline is where it meets the water
  {
    const cx = .5, cz = -9.9;
    const g = new THREE.PlaneGeometry(30, 9, 300, 90); g.rotateX(-Math.PI / 2);
    const P = g.getAttribute("position"), col = new Float32Array(P.count * 3), q = new THREE.Vector3(), w = new THREE.Vector3();
    const sandY = new Float32Array(P.count);
    const hash = (x, z) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); };
    const vn = (x, z) => { const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
      return mix(mix(hash(ix, iz), hash(ix + 1, iz), sx), mix(hash(ix, iz + 1), hash(ix + 1, iz + 1), sx), sz); };
    for (let i = 0; i < P.count; i++) {
      w.set(P.getX(i) + cx, 0, P.getZ(i) + cz);
      const d = FORM.dist(w.x, .12, w.z);
      const n = vn(w.x * 1.3, w.z * 2.1) * .7 + vn(w.x * 4, w.z * 5) * .3;
      const y = .0 - Math.max(0, d) * (.48 + .12 * n) + (n - .5) * .16 - .6 * smooth((-9 - w.z) / .6) - Math.max(0, d - 1.0) * .5;
      P.setXYZ(i, w.x, y, w.z);
      sandY[i] = y;
      const wet = 1 - smooth((y - .0) / .07), k = (.92 + .12 * n) * mix(1, .62, wet);
      col[i * 3] = k; col[i * 3 + 1] = k * .97; col[i * 3 + 2] = k * .93;
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
    sandMat = new THREE.MeshStandardMaterial({ color: 0xe6ccb8, roughness: .95, vertexColors: true, clippingPlanes: water });
    sandMat.onBeforeCompile = (sh) => { sh.uniforms.uT = UG.uT;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWP;").replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.)).xyz;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWP; uniform float uT;" + NOISE).replace("#include <map_fragment>", `#include <map_fragment>
        { float sw = .02 + .018 * sin(uT * .9 + vWP.x * 1.7);                       // the swash runs up the sand and back
          float h = vWP.y - sw * .5, lace = grain(vec3(vWP.xz * 14., uT * .4));
          diffuseColor.rgb *= mix(1., .58, 1. - smoothstep(.0, sw + .06, vWP.y)); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.82, .95, .97), 1. - smoothstep(.0, .045, vWP.y));      // dark where the last wave wet it
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.95, .97, .99), (1. - smoothstep(.0, .02, abs(h - .005))) * smoothstep(.35, .6, lace) * .9); }`); };
    const sand = new THREE.Mesh(g, sandMat);
    sand.receiveShadow = true; scene.add(sand);
    // the shallows: a clear turquoise film over the sand where it slopes under the sea, with a lace of foam at the edge, so the island sits in the water
    { const g2 = g.clone(), P2 = g2.getAttribute("position"), dep = new Float32Array(P2.count);
      for (let i = 0; i < P2.count; i++) { dep[i] = -sandY[i]; P2.setY(i, .003); }
      g2.setAttribute("aD", new THREE.BufferAttribute(dep, 1)); g2.deleteAttribute("color"); g2.deleteAttribute("normal");
      const sm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false,
        uniforms: { uT: UG.uT, uL: UG.uShal, uWet: UG.uWet },
        vertexShader: `attribute float aD; varying float vD; varying vec3 vWP;
          void main() { vD = aD; vec4 wp = modelMatrix * vec4(position, 1.); vWP = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
        fragmentShader: `varying float vD; varying vec3 vWP; uniform float uT; uniform vec3 uL; uniform float uWet;` + NOISE + `
          void main() {
            float d = vD, sw = .02 + .016 * sin(uT * .9 + vWP.x * 1.7);
            if (d < -.004) discard;
            vec3 c = mix(vec3(.72, .93, .88), vec3(.46, .76, .78), smoothstep(.0, .3, d));
            float a = (1. - smoothstep(.02, .42, d)) * .22 * smoothstep(-.004, .01, d);
            float lace = grain(vec3(vWP.xz * 9., uT * .35)), band = 1. - smoothstep(.0, .05 + sw, abs(d - sw * .6));
            float foam = band * smoothstep(.3, .62, lace) * (1. - .5 * uWet);
            float lace2 = grain(vec3(vWP.xz * 4. + 7., uT * .2)) * (1. - smoothstep(.05, .22, d)) * .35;
            c = mix(c, vec3(.96, .98, 1.), clamp(foam + lace2 * .5, 0., 1.));
            gl_FragColor = vec4(c * uL, clamp(a + foam * .8 + lace2 * .4, 0., .9));
          }` });
      const sh = new THREE.Mesh(g2, sm); sh.renderOrder = 2; scene.add(sh); }
  }

  // ---------- rain: real drops in the scene, so it pours around the tree and behind it, and lands on the sea and the stone ----------
  // The storm's rain is a band that sweeps in from the horizon: its front at distance R.x, its back at R.y, R.z how hard
  // it rains, R.w the wind. Inside the band the rain changes: a few fat drops at the front, then the squall, then it
  // settles and fades to a drizzle at the back (RP: steady level, squall strength, where, how long; fat: the first drops).
  const UR = { uT: UG.uT, uDay: UG.uDay, uR: { value: new THREE.Vector4(-1, -1, 0, 0) }, uRv: { value: new THREE.Vector2() }, uTilt: { value: new THREE.Vector2(1, 0) }, uP: { value: new THREE.Vector4(.4, .6, .2, .15) }, uFat: { value: .6 },
    uCol: { value: new THREE.Color(.8, .84, .9) }, uFlash: UG.uFlash, uRes: { value: new THREE.Vector2(1, 1) }, uPx: { value: 1 } };
  const RAIN_GL = `
    uniform vec4 uR, uP; uniform vec2 uRv, uTilt; uniform float uFat, uT;
    vec3 tipped(vec3 p){ return vec3(p.x, p.y * uTilt.x - p.z * uTilt.y, p.z * uTilt.x + p.y * uTilt.y); }   // looking down on it (explore.js)
    float rUB(float z, vec2 b){ return (z - b.x) / max(b.y - b.x, .001); }
    float rU(float z){ return rUB(z, uR.xy); }
    // the density where a drop was when it left the cloud, age seconds ago: the band has moved on since, but a drop once
    // fallen keeps falling, all the way to the sea (judging it by the band now made the tail of the storm read as rain rising)
    float rDensB(float z, vec2 b){ float u = rUB(z, b); if (u < 0. || u > 1.) return 0.;
      float e = smoothstep(0., .03, u) * (1. - smoothstep(.78, 1., u));
      float k = (u - uP.z) / uP.w; float sq = uP.x + uP.y * exp(-k * k);
      float fat = uFat * .35 * (1. - smoothstep(.03, .1, u));
      return e * (sq * smoothstep(.04, .11, u) + fat) * uR.z; }
    float rDens(float z){ return rDensB(z, uR.xy); }
    float rDensAt(float z, float age){ return rDensB(z, uR.xy - uRv * age); }
    float rSize(float z){ float u = rU(z); return 1. + uFat * 1.1 * (1. - smoothstep(.03, .12, u)) - .35 * smoothstep(.55, .95, u); }
    float hh(float n){ return fract(sin(n) * 43758.5453); }`;
  let rainOn = false;
  {
    const N = 26000, quad = new THREE.InstancedBufferGeometry();
    quad.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3));
    quad.setIndex([0, 1, 2, 2, 1, 3]);
    const sd = new Float32Array(N * 4), sd2 = new Float32Array(N * 4); const R = rng(77);
    for (let i = 0; i < N * 4; i++) { sd[i] = R(); sd2[i] = R(); }
    quad.setAttribute("aS", new THREE.InstancedBufferAttribute(sd, 4)); quad.setAttribute("aT", new THREE.InstancedBufferAttribute(sd2, 4));
    quad.instanceCount = N;
    const mat = new THREE.ShaderMaterial({ uniforms: UR, transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
      vertexShader: RAIN_GL + `
        attribute vec4 aS, aT; uniform vec2 uRes; uniform float uPx; varying float vA; varying vec2 vQ;
        const float HZ = ${HZ}, F = ${F}, A = ${A.toFixed(5)};
        void main(){
          float z = .45 + 36. * pow(aS.x, 1.35);                       // more of them further off, as in a volume
          float sz = rSize(z), v = 4.2 * (.85 + .3 * aS.y) * sqrt(sz);
          float H = min(1. + HZ * F * z + .4, 7.5);                   // from the cloud base (or the top of the frame) down to the sea
          float c = uT * v / H + aS.z, n = floor(c), ph = fract(c);
          float d = rDensAt(z, ph * H / v);
          if (aT.x * 1.25 > d) { gl_Position = vec4(2., 2., 2., 1.); return; }
          float wind = uR.w * (1. + .35 * sin(uT * .7 + aS.y * 6.));  // gusting
          float xs = hh(aS.w * 91.7 + n * 7.31);
          float y = H * (1. - ph);
          float x = (xs - .5) * (A * F * z * 1.5 + abs(wind) * H) - wind * H * .5 + wind * (H - y);
          vec3 vel = vec3(wind * v, -v, 0.);
          vec3 p1 = vec3(x, y, -z), p0 = p1 - vel * (.07 + .06 * aT.y);
          vec4 c0 = projectionMatrix * vec4(tipped(vec3(p0.x, p0.y - cameraPosition.y, p0.z)), 1.), c1 = projectionMatrix * vec4(tipped(vec3(p1.x, p1.y - cameraPosition.y, p1.z)), 1.);   // the rain is laid out around us, whichever way we face
          vec2 s0 = c0.xy / c0.w * uRes, s1 = c1.xy / c1.w * uRes, dir = normalize(s1 - s0 + vec2(0., 1e-4)), nrm = vec2(-dir.y, dir.x);
          float hw = max(.6, 2.2 * sz / pow(z, .75)) * uPx;           // half width in pixels: near drops are big and soft
          vec4 cc = position.y > .5 ? c1 : c0;
          cc.xy += nrm * position.x * hw / uRes * cc.w;
          gl_Position = cc;
          vA = (.32 + .38 * aT.z) * min(1., 1.3 / hw * uPx) * exp(-z / 28.) * (1. - .55 * smoothstep(1.5, .4, z)) * min(1., d * 2.);
          vQ = position.xy;
        }`,
      fragmentShader: `
        uniform vec3 uCol; uniform float uFlash; varying float vA; varying vec2 vQ;
        void main(){ float a = vA * (1. - vQ.x * vQ.x) * smoothstep(0., .6, vQ.y); gl_FragColor = vec4(uCol * (1. + uFlash * 1.5), a); }` });
    const drops = new THREE.Mesh(quad, mat); drops.frustumCulled = false; drops.renderOrder = 5; scene.add(drops);

    // splashes: on the sea all through the rain, and on the tops of the boulders once the rain reaches the island
    const tops = [];
    { const p = new THREE.Vector3(), nm = new THREE.Vector3(), R2 = rng(5);
      for (const s of shells) { const P = s.m.geometry.getAttribute("position"), Nn = s.m.geometry.getAttribute("normal"), nm3 = new THREE.Matrix3().getNormalMatrix(s.m.matrixWorld);
        for (let i = 0; i < P.count; i += 3) { nm.fromBufferAttribute(Nn, i).applyMatrix3(nm3).normalize(); if (nm.y < .6) continue;
          p.fromBufferAttribute(P, i).applyMatrix4(s.m.matrixWorld); if (p.y < .04 || p.z > -8.6) continue; if (R2() < .5) tops.push(p.x, p.y, p.z); } } }
    const NS = 12000, NR = Math.min(1800, tops.length / 3 | 0), NT = NS + NR;
    const sg = new THREE.InstancedBufferGeometry(); sg.setAttribute("position", quad.getAttribute("position")); sg.setIndex([0, 1, 2, 2, 1, 3]);
    const ss = new Float32Array(NT * 4), sp = new Float32Array(NT * 3); const R3 = rng(91);
    for (let i = 0; i < NT; i++) { for (let k = 0; k < 4; k++) ss[i * 4 + k] = R3(); if (i >= NS) { const j = (R3() * tops.length / 3 | 0) * 3; sp.set([tops[j], tops[j + 1], tops[j + 2]], i * 3); } else sp.set([0, -9, 0], i * 3); }
    sg.setAttribute("aS", new THREE.InstancedBufferAttribute(ss, 4)); sg.setAttribute("aP", new THREE.InstancedBufferAttribute(sp, 3)); sg.instanceCount = NT;
    const smat = new THREE.ShaderMaterial({ uniforms: UR, transparent: true, depthWrite: false,
      vertexShader: RAIN_GL + `
        attribute vec4 aS; attribute vec3 aP; uniform vec2 uRes; uniform float uPx; varying float vA, vAge, vSeed; varying vec2 vQ;
        const float LIFE = .34;
        const float A = ${A.toFixed(5)}, F = ${F};
        void main(){
          float per = .5 + .5 * aS.y, c = uT / per + aS.z, n = floor(c), age = fract(c) * per;
          vec3 p = aP; float onRock = step(-1., aP.y);
          if (onRock < .5) { float z = mix(.7, 32., pow(hh(aS.x * 31.3 + n * 3.7), 1.5)); p = vec3((hh(aS.w * 17.9 + n * 5.1) - .5) * A * F * z * 1.3, .004, -z); }
          vec4 mv = onRock > .5 ? viewMatrix * vec4(p, 1.) : vec4(tipped(vec3(p.x, p.y - cameraPosition.y, p.z)), 1.);
          float z = -mv.z, d = rDens(z);
          if (age > LIFE || hh(aS.x * 7.7 + n * 1.3) * 1.1 > d) { gl_Position = vec4(2., 2., 2., 1.); return; }
          float s = (onRock > .5 ? .025 : .06) * rSize(z) * (.7 + .6 * aS.w);
          vec4 cp = projectionMatrix * mv;
          float px = max(s * uRes.y / F / max(-mv.z, .01) * 1.05, 2. * uPx);   // never thinner than a pixel and a half
          cp.xy += vec2(position.x, position.y * 1.6 - .2) * px / uRes * cp.w;
          gl_Position = cp;
          vA = min(1., .35 + s * uRes.y / F / max(-mv.z, .01) / (2. * uPx)) * exp(-z / 30.) * (1. - age / LIFE) * .95; vAge = age / LIFE; vQ = position.xy; vSeed = aS.w;
        }`,
      fragmentShader: `
        uniform vec3 uCol; uniform float uFlash, uDay, uT; varying float vA, vAge, vSeed; varying vec2 vQ;
        void main(){
          vec2 q = vec2(vQ.x, vQ.y * 1.6 - .2);
          float ring = exp(-pow((length(q * vec2(1., 3.2)) - .2 - .75 * sqrt(vAge)) * 8., 2.)) * step(q.y, .25) * (1. - vAge);   // the ring opening on the water
          float cr = clamp(vAge / .45, 0., 1.);                                                              // the jet thrown up, then falling back
          float jh = 1.1 * sin(3.1416 * cr) ;
          float crown = exp(-q.x * q.x * 40.) * smoothstep(jh + .05, jh - .25, q.y) * smoothstep(-.1, .05, q.y) * (1. - cr);
          // a few droplets flung out sideways from the crown
          float drops = 0.;
          for (int k = 0; k < 3; k++) { float fk = float(k), dx = (fract(vSeed * 13.7 + fk * .37) - .5) * 1.4 * cr, dy = .25 + (.9 - .3 * fk) * sin(3.1416 * cr) - .1;
            drops += exp(-dot(q - vec2(dx, dy), q - vec2(dx, dy)) * 260.) * (1. - cr); }
          float a = max(max(ring * .75, crown), drops) * vA;
          // at night the disturbed water glows: blue-green sparks of plankton where the drop broke the surface
          float night = 1. - smoothstep(.1, .3, uDay);
          float spark = night * (ring * 1.4 + crown * .6) * (.6 + .4 * sin(uT * 23. + vSeed * 40.));
          vec3 col = uCol * 1.15 * (1. + uFlash) + vec3(.25, .85, 1.) * spark * 1.6;
          gl_FragColor = vec4(col, min(1., a + spark * vA * .8)); }` });
    const splashes = new THREE.Mesh(sg, smat); splashes.frustumCulled = false; splashes.renderOrder = 4; scene.add(splashes);
    rainOn = true;
    window.__rainMeshes = [drops, splashes];
  }

  // ---------- the tree's shape: a deterministic plan for given project growth ----------
  // a branch: quadratic curve a-c-b, radius r0..r1, appears at G = birth and takes dur to reach full length
  function plan(gp) {
    const R = rng(7), B = [], P = [];
    const br = (a, c, b, r0, r1, birth, dur, limb) => { const o = { a, c, b, r0, r1, birth, dur, limb }; B.push(o); return o; };
    const pad = (on, rx, ry, rz, birth, limb, n) => { P.push({ on, rx, ry, rz, birth, limb, n: n || Math.round(rx * ry / 3.6 / (LEAF * LEAF) * 1.15), seed: R() * 1e9 | 0 }); };
    const at = (o, t) => bez(o.a, o.c, o.b, t);
    const follow = (prev, o, k) => { const d = norm([prev.b[0] - prev.c[0], prev.b[1] - prev.c[1], prev.b[2] - prev.c[2]]), L = Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]) * (k || .45);
      o.c = [o.a[0] + d[0] * L, o.a[1] + d[1] * L, o.a[2] + d[2] * L];
      o.v0 = (prev.v0 || 0) + Math.hypot(prev.b[0] - prev.a[0], prev.b[1] - prev.a[1]) / 22; o.parent = prev; };
    // trunk: a gnarled informal upright that leans left, like the old pine on the rock
    const T = [];
    T.push(br([0, 0, 0], [-11, 12, 2], [-4, 27, 0], 15, 11.5, 0, .16, 0));
    T.push(br([-4, 27, 0], [5, 38, -2], [11, 47, 0], 11.5, 9.5, .14, .13, 0));
    T.push(br([11, 47, 0], [15, 59, 2], [2, 69, 0], 9.5, 8, .25, .13, 0));
    T.push(br([2, 69, 0], [-8, 79, -2], [-21, 87, 0], 8, 6.4, .36, .13, 0));
    T.push(br([-21, 87, 0], [-31, 95, 2], [-30, 108, 0], 6.4, 4.2, .47, .14, 0));
    for (let i = 1; i < T.length; i++) follow(T[i - 1], T[i]);
    pad(T[4], 36, 14, 22, .6, 0);
    const limb = (id, base, segs, r0, birth, g) => {
      const f = .42 + .58 * clamp(g, 0, 1.4);
      let a = base, prev = null; const out = [];
      segs.forEach(([c, b], k) => {
        const sc = (p) => [base[0] + (p[0] - base[0]) * f, base[1] + (p[1] - base[1]) * f, p[2]];
        const o = br(a, sc(c), sc(b), k ? prev.r1 : r0, k ? r0 * .32 : r0 * .62, birth + k * .16, .2, id);
        if (k) follow(prev, o, .5);
        out.push(o); prev = o; a = o.b;
      });
      const n = Math.round(2 + 3.5 * clamp(g, 0, 1.4));
      for (let k = 0; k < n; k++) {
        const s = out[k % out.length], t = .35 + .55 * R(), p = at(s, t), d = norm(bezD(s.a, s.c, s.b, t));
        const side = (k % 2 ? 1 : -1), ang = (.5 + .5 * R()) * side;
        const dir = norm([d[0] * Math.cos(ang) - d[1] * Math.sin(ang), Math.abs(d[0] * Math.sin(ang) + d[1] * Math.cos(ang)) * .8 + .35, (R() - .5) * 1.2]);
        const len = (14 + 22 * R()) * (.7 + .3 * f);
        const b = [p[0] + dir[0] * len, p[1] + dir[1] * len, p[2] + dir[2] * len];
        const c = [p[0] + dir[0] * len * .5 + (R() - .5) * 6, p[1] + dir[1] * len * .3, p[2] + dir[2] * len * .5];
        const bb = s.birth + s.dur * t + .05 + (k / n) * .35 * (1 + .6 * g);
        const o = br(p, c, b, Math.max(1.4, s.r0 * .5), 1, bb, .16, id);
        pad(o, 15 + 11 * R() * f, 9 + 5 * R(), 12 + 8 * R(), bb + .15, id);   // the shoot first, its leaves after
      }
      const end = out[out.length - 1];
      pad(end, 22 * (.6 + .4 * f), 12, 16, end.birth + end.dur * .9, id);
      return out;
    };
    limb(1, [1, 68, 0], [[[-46, 60, 4], [-92, 71, 6]], [[-122, 77, 8], [-152, 67, 4]]], 6.4, .38, gp[0]);   // Looksy reaches far to the left
    limb(2, [10, 46, 0], [[[44, 46, -4], [70, 59, -6]], [[92, 67, -6], [114, 58, -8]]], 6, .36, gp[1]);      // Rig2Rescue to the right
    limb(3, [-21, 87, 0], [[[-8, 100, 6], [5, 117, 8]]], 3.4, .5, gp[2]);                                     // the next one, a young shoot
    { const p = at(T[2], .5), o = br(p, [p[0] + 14, p[1] + 2, 6], [p[0] + 30, p[1] + 8, 8], 3, 1, .3, .14, 0); pad(o, 20, 8, 14, .43, 0); }
    // every pad is twigs off the branch, each carrying its leaves on short stalks: the twig grows out, its leaves open
    // in turn from its base to its tip, inner twigs first. Fixed for good, so the tree is the same tree every visit.
    for (const p of P) {
      const r = rng(p.seed), TW = [], nt = Math.max(3, Math.round(p.n * 6 / 9));
      for (let i = 0; i < nt; i++) {
        let x, y, z; do { x = r() * 2 - 1; y = r() * 2 - 1; z = r() * 2 - 1; } while (x * x + y * y + z * z > 1);
        const rr = Math.hypot(x, y, z) || 1, ps = Math.pow(rr, .45) / rr; x *= ps; y *= ps; z *= ps;   // twig ends lie towards the pad's skin
        y = y > 0 ? y * .75 : y * .4;
        const d = Math.hypot(x, y * 1.5, z), nl = 7 + (r() * 6 | 0), Ls = [];
        for (let j = 0; j < nl; j++) { const u = .22 + .78 * (j + r() * .5) / nl;
          Ls.push({ u, side: j % 2 ? 1 : -1, tw: (r() - .5) * 1.2, up: .2 + r() * .5, s: 3.4 + r() * 2.1, kind: (r() * 8) | 0, hue: .9 + r() * .2 }); }
        TW.push({ x, y, z, t: .55 + .45 * r(), arch: .1 + r() * .25, r: .32 + r() * .18, birth: p.birth + d * .12 + r() * .04,
          ao: .45 + .55 * smooth(Math.hypot(x, z) * .7 + (y + .6) * .5), L: Ls });
      }
      p.twigs = TW;
    }
    return { B, P, T };
  }

  // ---------- the tree: real bark, real leaves ----------
  const tree = new THREE.Group(); scene.add(tree);
  const barkMat = new THREE.MeshStandardMaterial({ map: gtx("tex/bark_diff.jpg", true), normalMap: gtx("tex/bark_nor.jpg"), roughnessMap: gtx("tex/bark_arm.jpg"),
    roughness: 1, normalScale: new THREE.Vector2(1.3, 1.3) });
  barkMat.color.setRGB(1.7, 1.5, 1.38);   // the painting's old pine is pale, sun-bleached wood
  const leafTex = gtx("tex/leaves.png", true); leafTex.wrapS = leafTex.wrapT = THREE.ClampToEdgeWrapping;
  const leafMat = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: .5, side: THREE.DoubleSide, roughness: .7 });
  const leafDepth = new THREE.MeshDepthMaterial({ map: leafTex, alphaTest: .5, depthPacking: THREE.RGBADepthPacking });   // leaves cast leaf-shaped shadows, not squares
  leafMat.color.setRGB(1.08, 1.14, .8);   // the painting's sage-olive, not a fresh green
  const WIND = `vec3 windAt(vec3 p, float leafy){ float h = max(0., p.y) / 120.; return vec3((sin(uT * .8 + p.y * .02) * 1.4 * h * h + leafy * sin(uT * 1.7 + p.x * .07 + p.z * .05) * .6 * h) * uWind, leafy * sin(uT * 1.3 + p.x * .05) * .35 * h * uWind, 0.); }
    float glowOf(float l){ return l < .5 ? 0. : l < 1.5 ? uGlow.x : l < 2.5 ? uGlow.y : uGlow.z; }`;
  const treeShader = (leafy) => (sh) => {
    Object.assign(sh.uniforms, UG);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>\nuniform float uT, uWind; uniform vec3 uGlow; attribute float aLimb; varying float vGlow;${leafy ? "" : " attribute float aGreen; varying float vGreen;"}\n${WIND}`)
      .replace("#include <begin_vertex>", leafy
        ? "#include <begin_vertex>\nvGlow = glowOf(aLimb); { vec3 ip = instanceMatrix[3].xyz; transformed += (inverse(mat3(instanceMatrix)) * windAt(ip, 1.)); }"
        : "#include <begin_vertex>\nvGlow = glowOf(aLimb); vGreen = aGreen; transformed += windAt(position, 0.);");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uFlash, uDay; varying float vGlow;" + (leafy ? "" : " varying float vGreen;"))
      .replace("#include <map_fragment>", leafy ? "#include <map_fragment>" : "#include <map_fragment>\n// new growth: a soft green shoot, browning into bark behind\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(.36, .44, .17) * (.8 + .4 * dot(diffuseColor.rgb, vec3(.3))), vGreen * .85);")
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1., .86, .62) * vGlow * ${leafy ? ".32" : ".22"} + diffuseColor.rgb * uFlash * .5;`
        + (leafy ? "\n// light through the leaves\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(.14, .18, .05) * uDay;" : ""));
  };
  barkMat.onBeforeCompile = treeShader(false);
  leafMat.onBeforeCompile = treeShader(true);
  let RECTS = [[0, 0, .5, .5]];
  const leafGeo = () => RECTS.map(([u, v, w, h]) => { const g = new THREE.PlaneGeometry(w / h, 1); g.translate(0, .5, 0);
    const uv = g.getAttribute("uv"); for (let i = 0; i < uv.count; i++) uv.setXY(i, u + uv.getX(i) * w, 1 - (v + (1 - uv.getY(i)) * h)); return g; });
  let LG = leafGeo();
  if (!SAK) fetch("tex/leaves.json").then((r) => r.json()).then((j) => { RECTS = j; LG = leafGeo(); built = ""; }).catch(() => {});

  let shape = null, shapeKey = "", barkMesh = null, leafMeshes = [];
  const tips = [null, null, null, null], tipLocal = new THREE.Vector3();
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), SC = new THREE.Vector3(), PV = new THREE.Vector3();
  function build(G, gp) {
    const key = gp.map((x) => x.toFixed(3)).join(",");
    if (key !== shapeKey) { shape = plan(gp); shapeKey = key; }
    // a young tree is a small tree: everything starts small and fills out over the years
    const S = mix(.32, 1, smooth(G / 1.1));
    const girth = mix(.04, 1.15, Math.pow(smooth(G / 1.5), .9));
    const pos = [], nor = [], uvs = [], lim = [], grn = [], idx = [], RAD = 14, grown = new Map();
    for (const o of shape.B) {
      const s = smooth((G - o.birth) / o.dur); grown.set(o, s); if (s <= .001) continue;
      const len = Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1], o.root ? o.b[2] - o.a[2] : 0) + 1, nseg = Math.max(4, Math.ceil(len * s / (o.root ? 1.1 : 1.6))), base = pos.length / 3, v0 = o.v0 || 0;
      const C = [], Rr = []; let lastOn = false;
      for (let i = 0; i <= nseg; i++) {
        const t = s * i / nseg, d = norm(bezD(o.a, o.c, o.b, t)), p0 = bez(o.a, o.c, o.b, t), back = i === 0 ? Math.min(3, o.r0 * .4) : 0;
        const p = [(p0[0] - d[0] * back) * S, (p0[1] - d[1] * back) * S, (p0[2] - d[2] * back) * S];
        // wood laid down long ago is thick, the new shoot at the tip is thin: girth goes with the age of each part
        const formed = o.birth + o.dur * t, age = Math.max(0, G - formed);
        // the growing tip is a soft green shoot that narrows to a point, not the cut end of a pipe; it thickens and browns behind
        const toTip = (s - t) * len, tz = 3 + 3 * Math.min(1, o.r0 / 12), grow = s < .999;
        const taper = grow ? mix(.2, 1, Math.sqrt(smooth(toTip / tz))) : 1;
        const r = Math.max(.04, mix(o.r0, o.r1, t) * girth * S * mix(.18, 1, Math.pow(smooth(age / .5), .8)) * taper);
        const green = o.root ? 0 : Math.max(grow ? 1 - smooth(toTip / (tz * 2.2)) : 0, 1 - smooth(age / .1));
        // roots lie on the rock: they follow its surface down, half sunk into the cracks
        if (o.root) {
          const wv = new THREE.Vector3(p[0], p[1], p[2]).multiplyScalar(UNIT).add(tree.position), on = ontoRock(wv, r * UNIT * .12);
          if (on) { const k = smooth(t / .05); wv.lerp(on, k); p[0] = (wv.x - tree.position.x) / UNIT; p[1] = (wv.y - tree.position.y) / UNIT; p[2] = (wv.z - tree.position.z) / UNIT; lastOn = true; }
        }
        C.push(p); Rr.push([r, t, green]);
      }
      for (let i = 0; i <= nseg; i++) {
        const p = C[i], [r, t, gr] = Rr[i], q0 = C[Math.max(0, i - 1)], q1 = C[Math.min(nseg, i + 1)];
        const d = norm([q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]]);
        const side = norm(o.root ? cross(d, [0, 1, 0]) : Math.abs(d[2]) > .85 ? cross(d, [1, 0, 0]) : cross(d, [0, 0, 1])), up = cross(side, d);
        const flat = o.root ? .6 : 1;   // roots spread flat where they press on the stone
        for (let k = 0; k <= RAD; k++) {
          const a = k / RAD * 6.283, ca = Math.cos(a), sa = Math.sin(a) * flat;
          const n = [side[0] * Math.cos(a) + up[0] * Math.sin(a), side[1] * Math.cos(a) + up[1] * Math.sin(a), side[2] * Math.cos(a) + up[2] * Math.sin(a)];
          const ridge = 1 + .08 * Math.sin(a * 5 + t * 9 + o.a[0]) * Math.min(1, r / 3);
          const off = [side[0] * ca + up[0] * sa, side[1] * ca + up[1] * sa, side[2] * ca + up[2] * sa];
          pos.push(p[0] + off[0] * r * ridge, p[1] + off[1] * r * ridge, p[2] + off[2] * r * ridge); nor.push(...n); lim.push(o.limb || 0); grn.push(gr);
          uvs.push(k / RAD * Math.max(1, Math.round(r * .45)), v0 + t * len / 22);
        }
        if (i) for (let k = 0; k < RAD; k++) { const a0 = base + (i - 1) * (RAD + 1) + k, b0 = a0 + RAD + 1; idx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1); }
      }
    }
    // the roots, laid on the stone along their walks
    for (const rt of ROOTS) {
      const s = smooth((G - rt.birth) / rt.dur); if (s <= .001) continue;
      const n = Math.max(2, Math.floor((rt.pts.length - 1) * s)), base = pos.length / 3, C = [], Rr = [];
      for (let i = 0; i <= n; i++) {
        const t = i / (rt.pts.length - 1), age = Math.max(0, G - (rt.birth + rt.dur * t));
        const r = Math.max(.05, rt.r0 * mix(1, .5, t) * (1 - .55 * smooth((t - .8) / .2)) * girth * mix(.3, 1, smooth(age / .5)) * (i === n && s < .999 ? .3 : 1));
        // here and there it sinks into the stone and comes up again further down, as if it grew out of the rock
        const dip = t < .12 ? 0 : smooth((Math.sin(t * 23 + rt.ph) + Math.sin(t * 9.7 + rt.ph * 2.3) * .7 - .9) / .5);
        const q = rt.pts[i], w = q.dir.clone().multiplyScalar(q.D - r * UNIT * (.3 - .75 * dip - 1.6 * smooth((t - .6) / .4))).add(CAM0).sub(tree.position).divideScalar(UNIT);
        C.push([w.x, w.y, w.z]); Rr.push([r, t]);
      }
      for (let i = 0; i <= n; i++) {
        const p = C[i], [r, t] = Rr[i], q0 = C[Math.max(0, i - 1)], q1 = C[Math.min(n, i + 1)];
        const d = norm([q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]]), toEye = norm([-tree.position.x / UNIT - p[0], (CAM0.y - tree.position.y) / UNIT - p[1], -tree.position.z / UNIT - p[2]]);
        const up = norm(cross(cross(d, toEye), d)), side = cross(d, up);   // flattened against the stone, facing the viewer
        for (let k = 0; k <= RAD; k++) {
          const a = k / RAD * 6.283, ca = Math.cos(a), sa = Math.sin(a);
          const off = [side[0] * ca * 1.15 + up[0] * sa * .3, side[1] * ca * 1.15 + up[1] * sa * .3, side[2] * ca * 1.15 + up[2] * sa * .3];   // pressed flat against the stone
          const nn = norm([side[0] * ca + up[0] * sa, side[1] * ca + up[1] * sa, side[2] * ca + up[2] * sa]);
          const knob = 1 + .06 * Math.sin(t * 17 + rt.ph) + .05 * Math.sin(k * .9 + t * 7);
          pos.push(p[0] + off[0] * r * knob, p[1] + off[1] * r * knob, p[2] + off[2] * r * knob); nor.push(...nn); lim.push(0); grn.push(0);
          uvs.push(k / RAD * Math.max(1, Math.round(r * .45)), t * 6);
        }
        if (i) for (let k = 0; k < RAD; k++) { const a0 = base + (i - 1) * (RAD + 1) + k, b0 = a0 + RAD + 1; idx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1); }
      }
    }
    // the pads' twigs: thin stems off the branch, out to the pad's skin, growing from the branch outward
    const twNow = [];
    for (const p of shape.P) {
      const s = grown.get(p.on) || 0; if (s <= .001) continue;
      const c = bez(p.on.a, p.on.c, p.on.b, s * .9);
      for (const tw of p.twigs) {
        const k = smooth((G - tw.birth) / .1); if (k <= .002) continue;
        const b0 = bez(p.on.a, p.on.c, p.on.b, s * tw.t), e = [c[0] + tw.x * p.rx, c[1] + 2 + tw.y * p.ry, c[2] + tw.z * p.rz];
        const len = Math.hypot(e[0] - b0[0], e[1] - b0[1], e[2] - b0[2]), m = [(b0[0] + e[0]) / 2, (b0[1] + e[1]) / 2 + len * tw.arch, (b0[2] + e[2]) / 2];
        twNow.push({ p, tw, b0, m, e, k });
        const NR = 5, RT = 5, base = pos.length / 3, age = G - tw.birth, gr = .3 + .7 * (1 - smooth(age / .35));
        for (let i = 0; i <= NR; i++) {
          const u = i / NR * k, q = bez(b0, m, e, u), d = norm(bezD(b0, m, e, Math.max(u, .001)));
          const side = norm(Math.abs(d[1]) > .9 ? cross(d, [1, 0, 0]) : cross(d, [0, 1, 0])), up = cross(side, d);
          const r = Math.max(.03, tw.r * (1 - .7 * i / NR) * mix(.5, 1, k)) * S;
          for (let j = 0; j <= RT; j++) { const a2 = j / RT * 6.283, ca = Math.cos(a2), sa = Math.sin(a2);
            const n = [side[0] * ca + up[0] * sa, side[1] * ca + up[1] * sa, side[2] * ca + up[2] * sa];
            pos.push(q[0] * S + n[0] * r, q[1] * S + n[1] * r, q[2] * S + n[2] * r); nor.push(...n); lim.push(p.limb || 0); grn.push(gr); uvs.push(j / RT, u * 2); }
          if (i) for (let j = 0; j < RT; j++) { const a0 = base + (i - 1) * (RT + 1) + j, b1 = a0 + RT + 1; idx.push(a0, b1, a0 + 1, a0 + 1, b1, b1 + 1); }
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2)); g.setAttribute("aLimb", new THREE.Float32BufferAttribute(lim, 1)); g.setAttribute("aGreen", new THREE.Float32BufferAttribute(grn, 1)); g.setIndex(idx);
    if (barkMesh) { tree.remove(barkMesh); barkMesh.geometry.dispose(); }
    barkMesh = new THREE.Mesh(g, barkMat); barkMesh.castShadow = barkMesh.receiveShadow = true; tree.add(barkMesh);

    // leaves: each opens small and pale, then grows to full size and darkens; pads fill from the twig outward
    const out = LG.map(() => []);
    const put = (x, y, z, rx, ry, rz, L, kind, col, limb) => { E.set(rx, ry, rz); Q.setFromEuler(E); SC.set(L, L, L); M4.compose(PV.set(x, y, z), Q, SC); out[kind % out.length].push([M4.clone(), col, limb]); };
    // each leaf on its stalk off a twig: alternate sides, pointing out and a little forward, its face to the sky and to us
    { const VX = new THREE.Vector3(), VY = new THREE.Vector3(), VZ = new THREE.Vector3();
      for (const { p, tw, b0, m, e, k } of twNow) for (const lf of tw.L) {
        if (lf.u > k) continue;
        const op = smooth((G - tw.birth - lf.u * .1 - .015) / .07); if (op <= .002) continue;
        const young = 1 - smooth((G - tw.birth - lf.u * .1) / .25);
        const q = bez(b0, m, e, lf.u), d = norm(bezD(b0, m, e, lf.u)), side = norm(Math.abs(d[1]) > .9 ? cross(d, [1, 0, 0]) : cross(d, [0, 1, 0]));
        VY.set(d[0] * .65 + side[0] * lf.side * .75, (d[1] * .65 + side[1] * lf.side * .75) * .5 + lf.up * .35 - .04, d[2] * .65 + side[2] * lf.side * .75).normalize();
        VZ.set(lf.tw * .5, .8, .6).normalize(); VZ.addScaledVector(VY, -VZ.dot(VY)).normalize(); VX.crossVectors(VY, VZ);
        const L = lf.s * op * S * (.6 + .4 * S) * mix(.55, 1, op);
        M4.makeBasis(VX, VY, VZ).scale(SC.set(L, L, L)).setPosition(q[0] * S, q[1] * S, q[2] * S);
        const ao = tw.ao * (.85 + .15 * lf.u);
        out[lf.kind % out.length].push([M4.clone(), new THREE.Color(ao * lf.hue * mix(1, 1.25, young), ao * mix(1, 1.35, young), ao * (2 - lf.hue) * .95 * mix(1, .8, young)), p.limb]);
      } }
    // the sapling: leaves along its young stems, which drop as the bark ages; two seed leaves first
    for (const o of shape.B.filter((b) => !b.root)) {
      const s = grown.get(o) || 0; if (s <= .001) continue;
      const R = rng((o.a[0] * 13 + o.a[1] * 7) | 0), n = o.limb ? 34 : 26, big = o.limb ? 1.7 : 1;
      for (let i = 0; i < n; i++) {
        const t = (i + .5) / n * s, formed = o.birth + o.dur * t, age = G - formed;
        const life = smooth(age / .03) * (1 - smooth((age - .3) / .2)) * smooth((G - .04) / .03);   // the seed leaves come first, alone
        if (life <= .01) continue;
        const p0 = bez(o.a, o.c, o.b, t);
        for (let j = 0; j < 2; j++) {
          const L = (1.5 + R() * 1.1) * big * life * mix(.25, 1, smooth(G / .35)) / Math.max(S, .6);
          put(p0[0] * S, p0[1] * S, p0[2] * S, -.9 + R() * .5, i * 2.4 + j * 3.14 + R(), (j ? 1 : -1) * (.6 + R() * .4), L, (R() * 8) | 0, new THREE.Color(.95, 1.1, .75), o.limb || 0);
        }
      }
      // the growing tip always carries a little tuft of new leaves
      if (s < .999 && G > .07) {   // every growing shoot, trunk or limb, ends in its own soft tuft
        const tp = bez(o.a, o.c, o.b, s), Rt = rng(o.birth * 1e4 | 0);
        for (let j = 0; j < 7; j++) put(tp[0] * S + (Rt() - .5) * .6, tp[1] * S + Rt() * .4, tp[2] * S + (Rt() - .5) * .6, -.6 + Rt() * .5, Rt() * 6.283, (Rt() - .5) * .8, (.6 + Rt() * .6) * mix(.3, 1, smooth(G / .3)), (Rt() * 8) | 0, new THREE.Color(.95, 1.15, .7), 0);
      }
    }
    { const o = shape.T[0], co = 1 - smooth((G - .09) / .06), open = smooth((G - .004) / .04);
      if (co > .01) { const tp = bez(o.a, o.c, o.b, Math.max(grown.get(o) || 0, .002));
        for (let j = 0; j < 2; j++) put(tp[0] * S, tp[1] * S, tp[2] * S, 0, j ? .4 : -.4, (j ? -1 : 1) * (.2 + 1.15 * open), (.35 + .45 * open) * co, 2, new THREE.Color(.95, 1.1, .7), 0); } }
    // where the young top is, for the camera
    { let tb = null, ts = 0; for (const o of shape.T) { const s = grown.get(o) || 0; if (s > .001) { tb = o; ts = s; } }
      if (tb) { const c = bez(tb.a, tb.c, tb.b, ts); tipLocal.set(c[0] * S, c[1] * S, c[2] * S); } }
    // each limb's outer pad, for the thread from its star
    for (let i = 1; i <= 3; i++) {
      const ps = shape.P.filter((p) => p.limb === i && (grown.get(p.on) || 0) > .05);
      const p = ps.reduce((m, q) => { const c = bez(q.on.a, q.on.c, q.on.b, grown.get(q.on)); return !m || Math.abs(c[0]) > Math.abs(m[0]) ? c : m; }, null);
      tips[i] = p ? [p[0] * S, (p[1] + 2) * S, p[2] * S] : null;
    }
    for (const m of leafMeshes) { tree.remove(m); m.dispose(); }
    leafMeshes = LG.map((geo, gi) => {
      const mine = out[gi], im = new THREE.InstancedMesh(geo, leafMat, Math.max(1, mine.length));
      const lb = new Float32Array(Math.max(1, mine.length));
      mine.forEach((m, i) => { im.setMatrixAt(i, m[0]); im.setColorAt(i, m[1]); lb[i] = m[2]; });
      geo.setAttribute("aLimb", new THREE.InstancedBufferAttribute(lb, 1));
      im.count = mine.length; im.customDepthMaterial = leafDepth; im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
      im.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafTex, alphaTest: .5 });
      tree.add(im); return im;
    });
  }

  // root the tree in its rock: drop a ray into the split
  const BASE = (() => {
    const a = new THREE.Vector3(FORM.tree[0], 8, FORM.tree[1]);
    const hit = new THREE.Raycaster(a, new THREE.Vector3(0, -1, 0)).intersectObject(rocks, true)[0];
    return hit ? hit.point : a.setY(1);
  })();
  tree.position.copy(BASE);
  // how far the rock's face is from the viewer, around the tree, rendered once: roots are laid onto the face you see
  const FM = { N: 384, cam: new THREE.PerspectiveCamera(34, 1, .5, 60), data: null };
  if (!SAK) try {
    FM.cam.position.copy(CAM0); FM.cam.lookAt(BASE.x, BASE.y - 1.7, BASE.z); FM.cam.updateMatrixWorld(); FM.cam.updateProjectionMatrix();
    const rt = new THREE.WebGLRenderTarget(FM.N, FM.N, { type: THREE.FloatType });
    const fm = new THREE.Scene(); fm.overrideMaterial = new THREE.ShaderMaterial({ uniforms: { E: { value: CAM0 } },
      vertexShader: "varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
      fragmentShader: "uniform vec3 E; varying vec3 vW; void main(){ gl_FragColor = vec4(length(vW - E), 0., 0., 1.); }" });
    const parent = rocks.parent; fm.add(rocks);
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(fm, FM.cam); renderer.setRenderTarget(null);
    parent.add(rocks);
    const buf = new Float32Array(FM.N * FM.N * 4); renderer.readRenderTargetPixels(rt, 0, 0, FM.N, FM.N, buf); FM.data = buf; rt.dispose();
  } catch (e) { FM.data = null; }
  // a point near the tree, moved along the line of sight onto the rock's face (lifted by `lift`); null where there is no rock
  const PJ = new THREE.Vector3();
  function ontoRock(w, lift) {
    if (!FM.data) return null;
    PJ.copy(w).project(FM.cam);
    const N = FM.N, c = (PJ.x * .5 + .5) * N - .5, r = (PJ.y * .5 + .5) * N - .5;
    if (c < 0 || r < 0 || c > N - 2 || r > N - 2) return null;
    const c0 = c | 0, r0 = r | 0, fc = c - c0, fr = r - r0, at = (cc, rr) => FM.data[(rr * N + cc) * 4];
    const v = [at(c0, r0), at(c0 + 1, r0), at(c0, r0 + 1), at(c0 + 1, r0 + 1)];
    if (Math.min(...v) < .1) return null;
    const D = mix(mix(v[0], v[1], fc), mix(v[2], v[3], fc), fr);
    return w.clone().sub(CAM0).normalize().multiplyScalar(D - lift).add(CAM0);
  }
  if (!SAK) { const f = ontoRock(BASE.clone().add(new THREE.Vector3(0, -.12, 0)), 0); if (f) { BASE.copy(f); tree.position.copy(BASE); } }
  // Roots find their own way down the stone: each one walks over the rock's face, downhill, and settles into the cracks
  // between boulders, the way roots of a tree on a rock do. Worked out once, on the face map; they grow along it over the years.
  const ROOTS = [];
  if (FM.data) {
    const N = FM.N, Dat = (c, r) => { if (c < 0 || r < 0 || c > N - 2 || r > N - 2) return 0; const c0 = c | 0, r0 = r | 0, fc = c - c0, fr = r - r0, at = (cc, rr) => FM.data[(rr * N + cc) * 4];
      const v = [at(c0, r0), at(c0 + 1, r0), at(c0, r0 + 1), at(c0 + 1, r0 + 1)]; if (Math.min(...v) < .1) return 0; return mix(mix(v[0], v[1], fc), mix(v[2], v[3], fc), fr); };
    const V = new THREE.Vector3();
    const rayOf = (c, r) => V.set((c + .5) / N * 2 - 1, (r + .5) / N * 2 - 1, .5).unproject(FM.cam).sub(CAM0).normalize().clone();
    const yOf = (c, r) => { const D = Dat(c, r); return D ? CAM0.y + rayOf(c, r).y * D : null; };
    const walk = (c, r, ang, steps, seed) => {
      const R = rng(seed), pts = []; let dc = Math.sin(ang), dr = -Math.cos(ang);
      const pd = [Math.sin(ang) * 1.15, -Math.cos(ang)]; { const l = Math.hypot(pd[0], pd[1]); pd[0] /= l; pd[1] /= l; }
      for (let i = 0; i < steps; i++) {
        const D = Dat(c, r); if (!D) break;
        pts.push({ dir: rayOf(c, r), D });
        const y0 = yOf(c, r); if (y0 < .12) break;            // reached the sea
        let best = null, bs = -1e9;
        for (let k = -4; k <= 4; k++) {
          const a = k * .16, nc = c + (dc * Math.cos(a) - dr * Math.sin(a)) * 1.6, nr = r + (dc * Math.sin(a) + dr * Math.cos(a)) * 1.6, D1 = Dat(nc, nr);
          if (!D1 || Math.abs(D1 - D) > .2) continue;
          // downhill, but each keeping to its own way round the stone, into the cracks, not too twisty
          const cl = Math.hypot(nc - c, nr - r), hd = ((nc - c) * pd[0] + (nr - r) * pd[1]) / cl;
          const sc = (y0 - yOf(nc, nr)) * 14 + hd * 1.1 + clamp(D1 - D, -.04, .04) * 12 - Math.abs(a) * .35 + (R() - .5) * .35;
          if (sc > bs) { bs = sc; best = [nc, nr]; }
        }
        if (!best) break;
        let ndc = best[0] - c, ndr = best[1] - r; const l = Math.hypot(ndc, ndr); ndc /= l; ndr /= l;
        dc = mix(dc, ndc, .45); dr = mix(dr, ndr, .45); const l2 = Math.hypot(dc, dr); dc /= l2; dr /= l2;
        c += dc * 1.6; r += dr * 1.6;
      }
      // where it reaches the edge of a boulder it doesn't stop: it goes on down into the crack, out of sight
      if (pts.length > 3 && yOf(c, r) !== null && yOf(c, r) >= .12) {
        const D0 = pts[pts.length - 1].D;
        for (let k = 1; k <= 10; k++) { c += dc * 1.2; r += dr * 1.2; if (c < 1 || r < 1 || c > N - 3 || r > N - 3 || !Dat(c, r)) break; pts.push({ dir: rayOf(c, r), D: D0 + k * .035, into: true }); }
      }
      for (let it = 0; it < 2; it++) for (let i = 1; i < pts.length - 1; i++) if (!pts[i].into) pts[i].D = (pts[i - 1].D + pts[i].D * 2 + pts[i + 1].D) / 4;
      return pts;
    };
    PJ.copy(BASE).project(FM.cam);
    const c0 = (PJ.x * .5 + .5) * N - .5, r0 = (PJ.y * .5 + .5) * N - .5;
    // they leave the trunk all round its foot and fan out over the rock, the outer ones running round its shoulders
    const tw = 13;   // the trunk's half width on the face map, in its pixels
    [[-1.15, 6, .36], [-.8, 7, .3], [-.45, 7.5, .33], [-.12, 6, .42], [.2, 7.5, .3], [.5, 7, .36], [.85, 7, .32], [1.15, 6, .44]].forEach(([ang, r, birth], i) => {
      const pts = walk(c0 + Math.sin(ang) * tw, r0 + 10 - Math.cos(ang) * 8, ang, 220, 11 + i);
      if (pts.length < 4) return;
      ROOTS.push({ pts, r0: r, birth, dur: .55, ph: i * 1.7 });
      for (let k = 0; k < 0; k++) {   // rootlets (off for now: thin ones read as needles at this distance)
        const j = Math.floor(pts.length * (.3 + .3 * k)); if (j < 2 || j > pts.length - 3) continue;
        const P = pts[j].dir.clone().multiplyScalar(pts[j].D).add(CAM0); PJ.copy(P).project(FM.cam);
        const sub = walk((PJ.x * .5 + .5) * N - .5, (PJ.y * .5 + .5) * N - .5, ang + (k ? .9 : -.9), 50, 40 + i * 3 + k);
        if (sub.length > 4) ROOTS.push({ pts: sub, r0: r * mix(.85, .5, j / pts.length) * .75, birth: birth + .55 * j / pts.length, dur: .35, ph: i * 2.9 + k });
      }
    });
  }
  window.__ROOTS = ROOTS;
  const seat = (G) => { tree.position.y = BASE.y - .004 - .07 * smooth(G / .8); };
  tree.scale.setScalar(UNIT);

  // the seed, half in the grit of the crack: its husk splits and falls away as the sprout comes up
  const seed = new THREE.Group(); tree.add(seed);
  { // a real husk: ridged, glossy dark brown, its texture from the bark scan at a tiny scale
    const sd = gtx("tex/bark_diff.jpg", true), sn = gtx("tex/bark_nor.jpg"); sd.repeat.set(.6, 1.6); sn.repeat.set(.6, 1.6);
    const m = new THREE.MeshStandardMaterial({ map: sd, normalMap: sn, normalScale: new THREE.Vector2(1.3, 1.3), color: new THREE.Color(.46, .34, .25), roughness: .68 });
    for (let i = 0; i < 2; i++) {
      const g = new THREE.SphereGeometry(1, 32, 20, 0, Math.PI), P = g.getAttribute("position");
      for (let k = 0; k < P.count; k++) { const y = P.getY(k), w = 1 - .45 * Math.max(0, y) * Math.max(0, y); P.setX(k, P.getX(k) * w); P.setZ(k, P.getZ(k) * w); }   // a teardrop, pointed at the top
      g.computeVertexNormals();
      const h = new THREE.Mesh(g, m); h.scale.set(.36, .7, .33); h.rotation.y = i * Math.PI; h.castShadow = true; seed.add(h); } }
  // the crack it lies in: the top of its rock, split in two by the growing trunk, with grit spilled out of the crack
  const split = new THREE.Group(); scene.add(split);
  const shards = [];
  { const cols = (g) => { const P = g.getAttribute("position"), c = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i++) { const k = .78 + .22 * smooth((P.getY(i) / .2 + 1) / 2); c[i * 3] = k; c[i * 3 + 1] = k * .98; c[i * 3 + 2] = k * 1.01; } g.setAttribute("color", new THREE.BufferAttribute(c, 3)); return g; };
    for (let i = 0; i < 2; i++) {
      const g = boulder(.5, .24, .42, 60 + i, .7, 4), P = g.getAttribute("position");
      for (let k = 0; k < P.count; k++) if (P.getX(k) > .02) P.setX(k, .02 + (P.getX(k) - .02) * .12);   // the broken face, flat where it split
      g.computeVertexNormals(); cols(g);
      const m = new THREE.Mesh(g, rockMat); m.castShadow = m.receiveShadow = true; if (i) m.rotation.y = Math.PI; split.add(m); shards.push(m);
    }
    const crumbG = new THREE.IcosahedronGeometry(1, 1); cols(crumbG);
    const R = rng(404);
    for (let i = 0; i < 9; i++) { const c = new THREE.Mesh(crumbG, rockMat); c.userData = { a: (R() - .5) * 2.6, d: .12 + R() * .35, s: .012 + R() * .022, sp: R() }; c.castShadow = true; split.add(c); }
  }
  if (SAK) seed.visible = split.visible = false;
  const stepSplit = (G, S, girth) => {
    // the trunk's foot, in the world, and how wide it has wedged the crack
    const tr = 15 * girth * S * mix(.25, 1, Math.pow(smooth(G / .45), .8)) * UNIT, opened = smooth((G - .012) / .05);
    const gap = .022 + opened * Math.min(.9, Math.max(.02, tr * 1.05));
    split.position.set(BASE.x, BASE.y - .19 - .1 * smooth((G - .25) / .5), BASE.z + .05);   // the broken halves stay where the trunk pushed them, settling a little into the grit
    split.visible = true;
    shards.forEach((m, i) => { const sd = i ? 1 : -1; m.position.set(sd * (gap + .02), -.02 * opened, 0); m.rotation.z = -sd * .22 * opened * smooth(tr / .4); });
    split.children.forEach((c) => { if (!c.userData.d) return; const u = c.userData, k = smooth((G - .02 - u.sp * .03) / .05);
      c.visible = k > .01; c.position.set(Math.sin(u.a) * (gap + u.d * k), .2 - .05 * k - u.d * .25 * k, Math.cos(u.a) * u.d * k * .6 + .1); c.scale.setScalar(u.s * (.5 + .5 * k)); });
  };
  // ---------- ?realtree: a scanned tree (Poly Haven, CC0) instead of the generated one, grown by a number ----------
  // Every vertex carries how far it is from the foot of the trunk along the wood (worked out offline), the point at the
  // middle of its branch, and which main stem it belongs to. A uniform says how grown the tree is: wood past that is not
  // there yet, wood near the front is thin, leaves open once the wood under them has grown. Live stats drive the number.
  const REAL = params.has("realtree"); let real = null;
  const RU = { uGrow: { value: 0 }, uGL: { value: new THREE.Vector3(1, 1, 1) }, uFoot: { value: new THREE.Vector3() } };
  if (REAL) Promise.all(["realtree/realtree.json", "realtree/realtree-leaves.json"].map((u) => fetch(u).then((r) => r.json()))).then(([jw, jl]) => {
    real = new THREE.Group(); real.position.copy(BASE).add(new THREE.Vector3(0, -.06, 0)); real.rotation.y = .4; scene.add(real);
    addParts(jw, 0); addParts(jl, 2); }).catch((e) => console.warn("realtree", e));
  function addParts(j, first) {
    if (j.foot) RU.uFoot.value.fromArray(j.foot);
    const raw = atob(j.b64), buf = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) buf[i] = raw.charCodeAt(i);
    const B = buf.buffer, lo = j.lo, hi = j.hi, deq = (o, n) => { const q = new Uint16Array(B, o, n * 3), f = new Float32Array(n * 3);
      for (let i = 0; i < n * 3; i++) { const k = i % 3; f[i] = lo[k] + q[i] / 65535 * (hi[k] - lo[k]); } return f; };
    const names = ["island_tree_02", "island_tree_02_branches", "island_tree_02_leaves"];
    j.parts.forEach((h, pj) => {
      const pi = first + pj, g = new THREE.BufferGeometry(), n = h.n, leafy = pi === 2;
      g.setAttribute("position", new THREE.BufferAttribute(deq(h.pos, n), 3));
      g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(B, h.nor, n * 3), 3, true));
      const uh = new Uint16Array(B, h.uv, n * 2), uf = new Float32Array(n * 2); for (let i = 0; i < n * 2; i++) uf[i] = THREE.DataUtils.fromHalfFloat(uh[i]);
      g.setAttribute("uv", new THREE.BufferAttribute(uf, 2));
      g.setAttribute("aOrd", new THREE.BufferAttribute(new Uint16Array(B, h.ordr, n), 1, true));
      g.setAttribute("aCen", new THREE.BufferAttribute(deq(h.cen, n), 3));
      for (const k of ["a1", "a2", "a3"]) if (h[k] !== undefined) g.setAttribute("aA" + k[1], new THREE.BufferAttribute(deq(h[k], n), 3));
      g.setAttribute("aLab", new THREE.BufferAttribute(Float32Array.from(new Uint8Array(B, h.lab, n), (v) => [0, 3, 2, 1][v]), 1));   // the biggest stem is Looksy's, the smallest the next project's
      g.setIndex(new THREE.BufferAttribute(new Uint32Array(B, h.idx, h.ni), 1));
      const nm = names[pi], arm = tx(`realtree/${nm}_arm_1k.jpg`);
      const m = new THREE.MeshStandardMaterial({ map: tx(`realtree/${nm}_diff_1k.jpg`, true), normalMap: tx(`realtree/${nm}_nor_gl_1k.jpg`), roughnessMap: arm, aoMap: arm, metalness: 0, side: leafy ? THREE.DoubleSide : THREE.FrontSide });
      [m.map, m.normalMap, arm].forEach((t) => { t.flipY = false; });
      const grow = (sh, depth) => {
        Object.assign(sh.uniforms, RU, { uT: UG.uT, uWind: UG.uWind });
        sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aOrd, aLab; attribute vec3 aCen" + (leafy ? "" : ", aA1, aA2, aA3") + "; uniform float uGrow, uT, uWind; uniform vec3 uGL, uFoot; varying float vCut;")
          .replace("#include <begin_vertex>", `#include <begin_vertex>
            float gw = uGrow * (aLab < .5 ? 1. : aLab < 1.5 ? uGL.x : aLab < 2.5 ? uGL.y : uGL.z);
            ${leafy ? "float k = smoothstep(.0, .08, gw - aOrd); transformed = aCen + (transformed - aCen) * k; vCut = k - .002;"
                    : `vCut = gw - aOrd + .08;   // a little past the growing tip, nothing: no webs stretched to wood not yet grown
            if (gw >= aOrd) { float k = clamp((gw - aOrd) / .14, 0., 1.); transformed = aCen + (transformed - aCen) * mix(.1, 1., k * k * (3. - 2. * k)); }
            else {   // not grown yet: it sits on its own branch's path at the growing tip, so the branch pushes out rather than being cut
              float f = clamp(gw / max(aOrd, 1e-4), 0., 1.) * 4.;
              transformed = f < 1. ? mix(uFoot, aA1, f) : f < 2. ? mix(aA1, aA2, f - 1.) : f < 3. ? mix(aA2, aA3, f - 2.) : mix(aA3, aCen, f - 3.); }`}
            // a breath of wind: the crown sways a few millimetres, the leaves flutter a little more
            float hw = max(aCen.y - .5, 0.);
            transformed.x += sin(uT * .6 + aCen.x * .7) * .0035 * uWind * hw;
            transformed.z += sin(uT * .45 + aCen.z * .9 + 1.3) * .0025 * uWind * hw;
            ${leafy ? "transformed.y += sin(uT * 2.7 + aCen.x * 13. + aCen.z * 7.) * .004 * uWind * hw;" : ""}`);
        sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vCut;").replace("void main() {", "void main() {\n  if (vCut < 0.) discard;");
        if (leafy && !depth) { sh.uniforms.uDay = UG.uDay; sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uDay;").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(.22, .28, .1) * uDay;   // light through the leaves"); }
      };
      m.onBeforeCompile = (sh) => grow(sh, false);
      const mesh = new THREE.Mesh(g, m); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
      const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); dm.onBeforeCompile = (sh) => grow(sh, true); mesh.customDepthMaterial = dm;
      real.add(mesh);
    });
  }

  // ---------- ?juniper: a modelled juniper (6 limbs, each with its own foliage) in place of the generated tree ----------
  // Packed offline from the GLB (juniper-prep.py): quantized meshes and resized textures. The trunk stays still; each limb
  // swings a little about where it meets the trunk, and the sprays on it flutter on their own.
  const JUN = params.get("tree") === "juniper"; let jun = null; const jLimbs = [];   // the juniper is the island's tree; ?gentree brings back the generated one
  const JS = +(params.get("jscale") || 19);
  if (JUN) fetch("juniper/juniper.json").then((r) => r.json()).then((j) => {
    const raw = atob(j.b64), buf = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) buf[i] = raw.charCodeAt(i);
    const B = buf.buffer, T = {}, tex = (n, srgb) => T[n + srgb] || (T[n + srgb] = (() => { const t = tx("juniper/" + n, srgb); t.flipY = false; return t; })());
    jun = new THREE.Group(); jun.position.copy(BASE).add(new THREE.Vector3(+(params.get("jx") || 0), +(params.get("jy") || -1.05), +(params.get("jz") || -.5)));
    jun.rotation.y = +(params.get("jry") || 0); jun.scale.setScalar(JS); scene.add(jun);
    const nodes = {};
    for (const h of j.parts) {
      const g = new THREE.BufferGeometry(), n = h.n, lo = h.lo, hi = h.hi, q = new Uint16Array(B, h.pos, n * 3), p = new Float32Array(n * 3);
      for (let i = 0; i < n * 3; i++) { const k = i % 3; p[i] = lo[k] + q[i] / 65535 * (hi[k] - lo[k]); }
      g.setAttribute("position", new THREE.BufferAttribute(p, 3));
      g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(B, h.nor, n * 3), 3, true));
      const uh = new Uint16Array(B, h.uv, n * 2), uf = new Float32Array(n * 2); for (let i = 0; i < n * 2; i++) uf[i] = THREE.DataUtils.fromHalfFloat(uh[i]);
      g.setAttribute("uv", new THREE.BufferAttribute(uf, 2));
      if (h.col !== undefined) g.setAttribute("color", new THREE.BufferAttribute(new Uint8Array(B, h.col, n * 3), 3, true));
      g.setIndex(new THREE.BufferAttribute(h.i16 ? new Uint16Array(B, h.idx, h.ni) : new Uint32Array(B, h.idx, h.ni), 1));
      const M = h.mat, leafy = M.alpha;
      const m = new THREE.MeshStandardMaterial({ map: tex(M.map, true), normalMap: tex(M.normal), normalScale: new THREE.Vector2(M.nscale, M.nscale), roughnessMap: tex(M.rough),
        metalness: 0, vertexColors: h.col !== undefined, side: THREE.DoubleSide, alphaTest: leafy ? M.cut : 0, clippingPlanes: h.name === "rock" ? rockMat.clippingPlanes : null });
      if (h.name === "rock") m.color.setRGB(1.75, 1.45, 1.35);   // the granite of the island, not grey
      const patch = (sh, depth) => {
        if (!leafy) return;
        sh.uniforms.uT = UG.uT; sh.uniforms.uWind = UG.uWind;
        sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uT, uWind; varying float vVar;")
          .replace("#include <begin_vertex>", `#include <begin_vertex>
            // each spray flutters on its own; the far end of the limb's pad moves more than the part near the trunk
            vec3 cell = floor(position * 90.);
            float ph = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453) * 6.283;
            float reach = clamp(length(position.xz) / .12, 0., 1.);
            float gst = .6 + .4 * sin(uT * .9 + position.x * 20.);
            vVar = fract(sin(dot(floor(position * 38.), vec3(41.3, 289.1, 97.7))) * 15731.743);
            transformed += vec3(sin(uT * 3.1 + ph), .6 * sin(uT * 2.3 + ph * 1.7), .7 * cos(uT * 2.7 + ph)) * .0009 * uWind * (.4 + .6 * reach) * gst;`);
        if (!depth) { sh.uniforms.uDay = UG.uDay; sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uDay; varying float vVar;")
          .replace("#include <map_fragment>", `#include <map_fragment>
            // calmer, bluer juniper green, and no two sprays quite the same shade
            { vec3 c = diffuseColor.rgb; float l = dot(c, vec3(.3, .55, .15));
              c = mix(vec3(l), c, .5) * vec3(.84, .97, 1.);
              c *= .7 + .55 * vVar; c = mix(c, c * vec3(1.12, 1.06, .78), smoothstep(.75, 1., vVar) * .5);
              diffuseColor.rgb = c; }`)
          .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(.10, .14, .05) * uDay;   // light through the sprays"); }
      };
      m.onBeforeCompile = (sh) => patch(sh, false); m.customProgramCacheKey = () => "jun-" + leafy;
      if (h.name === "rock" && !params.has("jownrock")) { const c = g.getAttribute("color"); if (c) { const a = new Float32Array(c.count * 3); for (let i = 0; i < c.count * 3; i++) a[i] = .35 + .55 * Math.min(1, (c.array[i] / 255 - .13) / .6); g.setAttribute("color", new THREE.BufferAttribute(a, 3)); } }
      const mesh = new THREE.Mesh(g, h.name === "rock" && !params.has("jownrock") ? rockMat : m); mesh.name = h.name; mesh.castShadow = mesh.receiveShadow = true;
      if (leafy) { const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: m.map, alphaTest: M.cut }); dm.onBeforeCompile = (sh) => patch(sh, true); mesh.customDepthMaterial = dm; }
      mesh.position.fromArray(h.t); nodes[h.name] = mesh; mesh.userData.kids = h.children;
      if (/^limb_/.test(h.name)) { mesh.userData.ph = jLimbs.length * 1.7; jLimbs.push(mesh); }
    }
    for (const k in nodes) for (const c of nodes[k].userData.kids) nodes[k].add(nodes[c]);
    for (const k of ["rock", "roots", "trunk"]) if (nodes[k]) jun.add(nodes[k]);
    if (params.has("jnorock") && nodes.rock) nodes.rock.visible = false;
  }).catch((e) => console.warn("juniper", e));
  const stepJuniper = (t) => {
    // limbs: pushed by passing gusts, springing back; a fraction of a degree, the trunk itself stays put
    const w = UG.uWind.value;
    for (const l of jLimbs) { const g = .55 + .45 * Math.sin(t * .35 + l.userData.ph * .6) * Math.sin(t * .23 + 1.1);
      l.rotation.z = (.006 * g + .004 * Math.sin(t * 1.9 + l.userData.ph)) * w;
      l.rotation.x = .003 * Math.sin(t * 1.4 + l.userData.ph * 1.3) * w * g; }
    for (const c of tree.children) c.visible = false; split.visible = false;
  };

  // ---------- ?tree=sakura: the bought cherry bonsai (CGTrader, pazurenko), blossom + generated leaves, 5 limbs ----------
  // Packed by scripts/island-tree/pack-sakura.py: bark, blossom pieces and leaf cards (each piece with its centre), every vertex
  // labelled with its limb (0 = trunk), one file each. uBloom and uLeaf say how much blossom and leaf each limb carries.
  let sak = null; const SKU = { uBloom: { value: new THREE.Vector4(1, 1, 1, 1) }, uBloom5: { value: 1 }, uLeaf: { value: new THREE.Vector4(1, 1, 1, 1) }, uLeaf5: { value: 1 },
    uSway: { value: new THREE.Vector4() }, uSway5: { value: 0 }, uGust: { value: 0 }, uFork: { value: .06 }, uLabOf: { value: new THREE.Vector3(1, 2, 5) } };
  let sakC = null, sakDt = .016;   // each limb's middle, in the model
  const SKT = {};
  // The wood comes first and whole: bark and roots are loaded, built and compiled out of sight, then the tree grows on the bare stone.
  // Every vertex says when it is born (grow-sakura.py), on a clock that runs from 0 to 1.4: trunk and limbs push out from the foot, slender
  // and pointed at the tip, and thicken behind it; twigs follow, then leaves, then flowers. Leaves and flowers, the bigger part of the
  // download, may come late: each has a clock of its own, which starts when it is here and never runs ahead of the wood's.
  // For who asked for less motion (or with ?nogrow) the grown tree fades in instead (uShow, a fine dissolve, 0 to 1).
  const GROW = { on: !params.has("nogrow") && !matchMedia("(prefers-reduced-motion: reduce)").matches, t: 0, last: 0, secs: 12, wood: 1.12, end: 1.45,
    bark: { value: 0 }, leaves: { value: 0 }, petals: { value: 0 }, foot: { value: new THREE.Vector3() }, young: { value: new THREE.Vector2(1, 1) } };
  const grown = () => SHOW.value === 1 && GROW.bark.value >= GROW.wood;   // the wood is all there: it can be pointed at
  const SHOW = { value: 0 }, SHOWF = "if (uShow < .999 && fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715)))) >= uShow) discard;";
  const sakIn = { bark: false, leaves: false, petals: false }; let sakParts = [];
  // Nothing can stand in for the tree's files, so each is asked for until it is here, by itself: what has arrived is kept. A try ends when
  // the file is lost or spoiled, or when the line is silent too long (longer each time, for slow lines): nothing came for any of the tree's files,
  // and no other file of the page finished. A file that only waits behind others is not silent; still, 90 s without a byte of its own end any
  // try. The second try comes at once, later ones after growing pauses, cut short when the line comes back or the page is looked at again.
  // Several addresses (sizes of a picture) take turns, but after a silence the same one is asked again. A file that keeps arriving whole and
  // can't be used costs its full size each time: from the third such copy on, the pauses are 5 minutes, then 10, 20 and so on up to a day (a browser timer holds no more than 24 of them), and nothing cuts them short.
  const lull = (ms) => new Promise((ok) => {
    const on = () => { if (document.hidden) return; clearTimeout(t); removeEventListener("online", on); document.removeEventListener("visibilitychange", on); ok(); }, t = setTimeout(on, ms);
    addEventListener("online", on); document.addEventListener("visibilitychange", on); });
  let lineHeard = 0; const treeFiles = new Set();   // when anything last came down the line; the tree's own files report byte by byte, and one given up on must not count as heard
  new PerformanceObserver((l) => { if (l.getEntries().some((e) => !treeFiles.has(e.name))) lineHeard = performance.now(); }).observe({ type: "resource" });
  const insist = async (urls, make, how) => {
    for (const u of urls) treeFiles.add(new URL(u, document.baseURI).href);
    for (let n = 0, turn = 0, spoiled = 0; ; n++) {
      const url = urls[turn % urls.length], stop = new AbortController(), limit = Math.min(60, 15 * (n + 1)) * 1000; let own = performance.now(), quiet, whole = false;
      const heard = () => { own = lineHeard = performance.now(); };
      const watch = () => { const left = Math.min(Math.max(own, lineHeard) + limit, own + 90_000) - performance.now(); if (left > 0) quiet = setTimeout(watch, left); else stop.abort(); };
      try {
        watch();
        const r = await fetch(url, { ...how, signal: stop.signal, cache: n ? "reload" : "default" }), bits = [];   // again: past a copy that was kept spoiled
        heard();
        if (!r.ok) throw new Error(r.status);
        for (const from = r.body.getReader(); ; ) { const { done, value } = await from.read(); if (done) break; bits.push(value); heard(); }
        clearTimeout(quiet); whole = true;
        return await make(new Blob(bits, { type: r.headers.get("content-type") || "" }));
      } catch (e) { clearTimeout(quiet); if (!stop.signal.aborted) turn++; stop.abort(); console.warn("sakura: asking again for", url, e); }
      if (whole && ++spoiled > 2) await new Promise((ok) => setTimeout(ok, Math.min(24 * 60 * 60_000, 5 * 60_000 * 2 ** (spoiled - 3))));
      else if (n) await lull(Math.min(60_000, 500 * 2 ** (n - 1)));
    }
  };
  const sakTex = (o) => Promise.all(Object.keys(o).map((k) => { const f = "sakura/" + o[k], t = SKT[k] = blank(/_diff$/.test(f)); t.flipY = false;
    return insist(small ? [f + "-s.webp", f + ".webp"] : [f + ".webp", f + "-s.webp"], async (blob) => { const at = URL.createObjectURL(blob); try { t.image = await new THREE.ImageLoader().loadAsync(at); t.needsUpdate = true; } finally { URL.revokeObjectURL(at); } }, { priority: "low" }); }));
  const unpack = (buf) => {   // the other half of pack-sakura.py: byte planes of zigzagged differences, back to vertex attributes
    const b = new Uint8Array(buf), hl = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + hl))), n = h.n, A = {}; let p = 4 + hl;
    for (const [k, c, bits] of h.streams) {
      const wide = bits > 8, N = n * c, m = (1 << bits) - 1, a = A[k] = wide ? new Uint16Array(N) : new Uint8Array(N);
      for (let j = 0; j < c; j++) for (let i = 0, v = 0, q = p + j * n, o = j; i < n; i++, q++, o += c) { const z = wide ? b[q] | b[q + N] << 8 : b[q]; v = (v + (z >>> 1 ^ -(z & 1))) & m; a[o] = v; }
      p += N * (wide ? 2 : 1);
    }
    const ni = h.ni, idx = A.idx = new Uint32Array(ni);
    for (let i = 0, top = 0; i < ni; i++) { const z = b[p + i] | b[p + i + ni] << 8 | b[p + i + 2 * ni] << 16, v = idx[i] = top - (z >>> 1); if (v >= top) top = v + 1; }
    const real = (a, lo, hi, m) => { const f = new Float32Array(a.length); for (let i = 0; i < f.length; i++) { const k = i % 3; f[i] = lo[k] + a[i] / m * (hi[k] - lo[k]); } return f; };
    A.pos = real(A.pos, h.lo, h.hi, (1 << h.bits) - 1); if (A.mid) A.mid = real(A.mid, h.lo, h.hi, (1 << h.streams.find((s) => s[0] === "mid")[2]) - 1); if (A.cen) A.cen = real(A.cen, h.cenlo, h.cenhi, 65535);
    return Object.assign(h, A);
  };
  const sakGet = (name) => insist([`sakura/${name}.bin`], async (blob) => unpack(await new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()));
  if (SAK) (async () => {
    if (!window.DecompressionStream) throw new Error("this browser can't unpack the tree");   // asking again would not help
    const [bark] = await Promise.all([sakGet("bark"), sakTex({ bd: "bark_diff", bn: "bark_nor", ba: "bark_ao", br: "bark_rough" })]);
    sakTree(bark); await sakShow("bark");
    const pt = sakTex({ pd: "petals_diff", pa: "petals_alpha", pn: "petals_nor" });
    for (const k of ["leaves", "petals"]) Promise.all([sakGet(k), pt]).then(([h]) => { sakPart(h); return sakShow(k); }).catch((e) => console.warn("sakura", k, e));   // neither waits for the other
  })().catch((e) => console.warn("sakura", e));
  // What was just built, compiled out of sight, then let into the picture. Only its own shaders are waited for: the rest of the scene's (the
  // sea's take long on a first visit) come and go meanwhile, and one that never reports ready would hold the tree back for good. A driver
  // that doesn't report these either has 8 s; then they are drawn all the same, at worst with a hitch.
  const sakShow = async (name) => {
    const parts = sakParts; sakParts = [];
    for (const p of parts) p.visible = false;
    for (const k in SKT) if (SKT[k].isTexture && SKT[k].image) renderer.initTexture(SKT[k]);
    await Promise.race([Promise.all(parts.map((p) => renderer.compileAsync(p, camera, scene))).catch(() => {}), new Promise((ok) => setTimeout(ok, 8000))]);
    for (const p of parts) p.visible = true;
    sakIn[name] = true;
  };
  function sakTree(bark) {
    // every limb starts bare and fills in toward its project's numbers (stepSakura eases them), so a visit opens on the tree coming into leaf
    SKU.uBloom.value.setScalar(0); SKU.uBloom5.value = 0; SKU.uLeaf.value.setScalar(0); SKU.uLeaf5.value = 0;
    sak = new THREE.Group(); sak.position.copy(BASE).add(new THREE.Vector3(+(params.get("jx") || 0), +(params.get("jy") || FORM.sink), +(params.get("jz") || .05)));
    sak.rotation.y = +(params.get("jry") ?? 1); sak.scale.setScalar(+(params.get("jscale") || 18)); scene.add(sak);   // the angle where Looksy's and Rig2Rescue's limbs hide each other least
    if (bark.C) { sakC = bark.C.map((c) => new THREE.Vector3(c[0], c[1] / .6, c[2]));
      // which limb is whose, chosen with the angle above so the two owned ones stand clear of the rest: Looksy's on the left under its star,
      // Rig2Rescue's the one reaching right, the next project's the crown between them (?limbs=3,2,1&jry=1)
      const lb = (params.get("limbs") || "3,2,1").split(",").map(Number); SKU.uLabOf.value.set(lb[0], lb[1], lb[2]); }
    if (!bark.born) GROW.on = false;   // an older copy of the file, from the browser's cache
    if (!GROW.on) GROW.t = GROW.secs;
    sak.updateMatrixWorld(true); if (sakC) sakCrown(bark);
    sakPart(bark); try { sakRoots(); } catch (e) { console.warn("sakura roots", e); }
  }
  // The crown as something to point at: about 1500 spots spread over the limbs' wood, each with the project (1, 2 or 3) it answers for.
  // The limbs no project owns answer for the nearest one that is, so no part of the crown is dead to the touch; the trunk answers for none.
  let crown = null, wood = null, stonework = null;
  // A surface cut into blocks, for a ray from the eye: it then only looks at the few it passes, not at every triangle.
  function blocks(pos, idx, matrix) {
    const at = new THREE.BufferAttribute(pos, 3), all = new THREE.Box3().setFromBufferAttribute(at), size = all.getSize(new THREE.Vector3()), v = new THREE.Vector3(), cells = new Map(), out = new THREE.Group(), n = 12;
    const cell = (c, lo, len) => Math.min(n - 1, Math.floor((c - lo) / len * n));
    for (let t = 0, end = idx ? idx.length : at.count; t < end; t += 3) {
      const tri = idx ? [idx[t], idx[t + 1], idx[t + 2]] : [t, t + 1, t + 2]; v.fromBufferAttribute(at, tri[0]);
      const key = (cell(v.x, all.min.x, size.x) * n + cell(v.y, all.min.y, size.y)) * n + cell(v.z, all.min.z, size.z);
      let c = cells.get(key); if (!c) cells.set(key, c = []); c.push(...tri);
    }
    const m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    for (const c of cells.values()) {
      const g = new THREE.BufferGeometry(), box = new THREE.Box3(); g.setAttribute("position", at); g.setIndex(c);
      for (const i of c) box.expandByPoint(v.fromBufferAttribute(at, i));
      g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const mesh = new THREE.Mesh(g, m); mesh.matrixWorld.copy(matrix); out.add(mesh);
    }
    return out;
  }
  function sakCrown(bark) {
    wood = blocks(bark.pos, bark.idx, sak.matrixWorld);
    wood.lab = bark.lab; rocks.updateMatrixWorld(true); stonework = blocks(FORM.g.attributes.position.array, null, rocks.children[0].matrixWorld);
    const L = SKU.uLabOf.value.toArray(), all = [], owned = [];
    for (let i = 0; i < bark.n; i++) if (bark.lab[i] > .5) all.push(i);
    crown = [];
    for (let k = 0, every = Math.max(1, Math.floor(all.length / 1500)); k < all.length; k += every) {
      const i = all[k], at = sak.localToWorld(new THREE.Vector3().fromArray(bark.pos, i * 3)), p = { at, of: L.indexOf(Math.round(bark.lab[i])) + 1, own: true, x: 0, y: 0, d: 0 };
      crown.push(p); if (p.of) owned.push(p);
    }
    for (const p of crown) if (!p.of) { let near = Infinity; p.own = false; for (const q of owned) { const d = q.at.distanceToSquared(p.at); if (d < near) { near = d; p.of = q.of; } } }
  }
  const crownRay = new THREE.Raycaster(), crownV = new THREE.Vector3(), crownN = new THREE.Vector2();
  // where the crown's spots are on the screen now, and the box around them (or around one project's own limb)
  function crownOnScreen(of) {
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of crown) {
      p.d = crownV.copy(p.at).applyMatrix4(camera.matrixWorldInverse).z * -1; if (p.d < camera.near) continue;
      crownV.applyMatrix4(camera.projectionMatrix); p.x = (crownV.x * .5 + .5) * lastW; p.y = (-crownV.y * .5 + .5) * lastH;
      if (of && !(p.own && p.of === of)) continue;
      b[0] = Math.min(b[0], p.x); b[1] = Math.min(b[1], p.y); b[2] = Math.max(b[2], p.x); b[3] = Math.max(b[3], p.y);
    }
    return b[0] < b[2] ? b : null;
  }
  // what the eye meets first at this point of the screen: a piece of wood with its limb (0: the trunk), a stone, or nothing solid
  function firstAt(x, y) {
    crownRay.setFromCamera(crownN.set(x / lastW * 2 - 1, 1 - y / lastH * 2), camera); crownRay.near = 0; crownRay.far = Infinity;
    const bark = crownRay.intersectObject(wood, true)[0], stone = crownRay.intersectObject(stonework, true)[0];
    if (!bark && !stone) return { is: "", d: Infinity };
    if (!bark || (stone && stone.distance < bark.distance)) return { is: "stone", d: stone.distance };
    const f = bark.face, lab = Math.max(wood.lab[f.a], wood.lab[f.b], wood.lab[f.c]);
    return { is: lab ? "limb" : "trunk", d: bark.distance, lab, at: bark.point };
  }
  // the project whose part of the crown is at this point of the screen (0: none). reach: how far off it may be, in px
  function crownAt(x, y, reach) {
    if (!crown || !grown() || intro.on) return 0;
    const b = crownOnScreen(); if (!b) return 0;
    reach = Math.max(reach, (b[2] - b[0]) * .05);              // close up the spots lie further apart
    if (x < b[0] - reach || x > b[2] + reach || y < b[1] - reach || y > b[3] + reach) return 0;
    // what is really there comes first: wood answers for its limb, the trunk for none
    const first = firstAt(x, y);
    if (first.is === "trunk" || first.is === "stone") return 0;      // seen there itself: nobody's, however near a limb is
    if (first.is === "limb") {
      const own = SKU.uLabOf.value.toArray().indexOf(first.lab) + 1; if (own) return own;
      let near = Infinity, of = 0; for (const p of crown) { const d = p.at.distanceToSquared(first.at); if (d < near) { near = d; of = p.of; } }
      return of;
    }
    let best = null, least = Infinity;
    for (const p of crown) {
      if (p.d < camera.near) continue;
      const off = Math.hypot(p.x - x, p.y - y); if (off > reach) continue;
      const cost = off / reach + p.d * .12 + (p.own ? 0 : .6);   // the nearest under the pointer, of those the one in front, and a project's own limb before a spare one
      if (cost < least) { least = cost; best = p; }
    }
    if (!best) return 0;
    crownRay.set(camera.position, crownV.copy(best.at).sub(camera.position).normalize()); crownRay.near = 0; crownRay.far = camera.position.distanceTo(best.at);
    return crownRay.intersectObject(stonework, true).length ? 0 : best.of;   // not through a stone
  }
  function sakPart(h) {
    const g = new THREE.BufferGeometry(), n = h.n, kind = h.name;
    g.setAttribute("position", new THREE.BufferAttribute(h.pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(h.nor.buffer), 3, true));
    const uf = new Float32Array(n * 2); for (let i = 0; i < n * 2; i++) uf[i] = THREE.DataUtils.fromHalfFloat(h.uv[i]);
    g.setAttribute("uv", new THREE.BufferAttribute(uf, 2));
    g.setAttribute("aLab", new THREE.BufferAttribute(Float32Array.from(h.lab), 1));
    if (h.cen) g.setAttribute("aCen", new THREE.BufferAttribute(h.cen, 3));
    if (h.mid) g.setAttribute("aMid", new THREE.BufferAttribute(h.mid, 3));
    if (h.born) g.setAttribute("aBorn", new THREE.BufferAttribute(h.born, 1, true));
    g.setIndex(new THREE.BufferAttribute(h.idx, 1));
    const m = kind === "bark" ? new THREE.MeshStandardMaterial({ map: SKT.bd, normalMap: SKT.bn, aoMap: SKT.ba, roughnessMap: SKT.br, metalness: 0 })
      : new THREE.MeshStandardMaterial({ map: SKT.pd, alphaMap: SKT.pa, normalMap: SKT.pn, alphaTest: .5, side: THREE.DoubleSide, roughness: .6, metalness: 0 });
    const patch = (sh, depth) => {
      Object.assign(sh.uniforms, SKU, { uShow: SHOW, uGrow: GROW[kind], uT: UG.uT, uWind: UG.uWind, uDay: UG.uDay, uGlow: UG.uGlow });
      const has = (a) => g.getAttribute(a) ? 1 : 0;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>
        attribute float aLab; ${has("aCen") ? "attribute vec3 aCen;" : ""} ${has("aLoc") ? "attribute vec2 aLoc; varying vec2 vLoc;" : ""} ${has("aBorn") ? "attribute float aBorn;" : ""} ${has("aMid") ? "attribute vec3 aMid;" : ""}
        uniform float uGrow, uT, uWind, uGust, uFork, uSway5, uBloom5, uLeaf5; uniform vec4 uSway, uBloom, uLeaf; uniform vec3 uGlow, uLabOf; varying float vNew, vVar, vHide, vGlow, vFl, vSk, vY;
        float pick(vec4 v, float v5, float l) { return l < 1.5 ? v.x : l < 2.5 ? v.y : l < 3.5 ? v.z : l < 4.5 ? v.w : v5; }`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>
          vec3 c0 = ${has("aCen") ? "aCen" : "position"}; vY = position.y;
          vVar = fract(sin(dot(floor(c0 * 300.), vec3(41.3, 289.1, 97.7))) * 15731.743);
          ${kind === "petals" ? "float amt = aLab > 8. ? 1. : pick(uBloom, uBloom5, aLab);" : kind === "leaves" ? "float amt = aLab > 8. ? 1. : pick(uLeaf, uLeaf5, aLab);" : "float amt = 1.;"}   // 9: one that has come off (stepFall)
          // a piece shows when its limb carries enough of it: each flower or leaf has its own threshold, so they come and go one by one
          vHide = ${kind === "bark" ? "0." : "step(amt, vVar * .98 + .01)"};
          vGlow = dot(uGlow, vec3(step(abs(aLab - uLabOf.x), .5), step(abs(aLab - uLabOf.y), .5), step(abs(aLab - uLabOf.z), .5)));
          ${kind === "bark" ? "" : "transformed = aCen + (transformed - aCen) * clamp((amt - vVar * .98) * 6., 0., 1.);"}
          ${has("aLoc") ? "vLoc = aLoc;" : ""}
          vNew = 0.;
          ${!has("aBorn") ? "" : kind === "bark" ? `{ float born = aBorn * 1.4, k = clamp((uGrow - born) / (${GROW.wood} - born), 0., 1.);   // a point at the growing tip, thickening for as long as the tree grows
          if (k < 1.) transformed = aMid + (transformed - aMid) * pow(k, .7); if (uGrow < born) vHide = 1.; vNew = 1. - smoothstep(.0, .16, uGrow - born); }`
          : `{ float age = uGrow - aBorn * 1.4, k = smoothstep(0., .1, age); transformed = aCen + (transformed - aCen) * k; if (age <= 0.) vHide = 1.; vNew = 1. - smoothstep(.04, .26, age); }   // opens from a bud`}
          // Wind, in three layers that all key on where a piece sits, so neighbours move together:
          // a gust front that crosses the crown (not every flower at once), the limb bending from its fork with the tips
          // lagging behind, the twigs swaying in small coherent patches (bark and blossom alike, so nothing comes adrift),
          // and each flower or leaf tipping on its stalk inside that patch, hardest where the gust is.
          ${kind === "bark" ? `// the pot's flat-cut foot: the bottom of the flare is drawn on down and out, so the trunk sinks into the stone
          // in a skirt of buttress wood that the rocks swallow, instead of standing on it like a post
          { float sk = max(0., ${(+(params.get("sink") || 0)).toFixed(4)} - transformed.y); transformed.y -= sk * ${(+(params.get("sinkk") || 1.6)).toFixed(3)}; transformed.xz *= 1. + sk * ${(+(params.get("spread") || 8)).toFixed(3)}; vSk = sk; }` : "vSk = 0.;"}
          float above = max(0., c0.y - uFork);
          float front = .5 + .5 * sin(uT * .8 - dot(c0.xz, vec2(16., 7.)) - c0.y * 6.);
          float gust = uGust * (.55 + .45 * front * front) * uWind;   // uGust: mostly calm, now and then a gust passes through
          float lag = 1. + .35 * sin(uT * 1.2 - length(c0.xz) * 22.);
          vec2 bend = (aLab > .5 && aLab < 8. ? pick(uSway, uSway5, aLab) : 0.) * above * above * vec2(1., .45) * 4.5 * lag;
          transformed.xz += bend; transformed.y -= dot(bend, bend) * 40.;
          float twig = smoothstep(.02, .14, above) * gust;
          transformed += vec3(sin(uT * 1.7 + c0.x * 140. + c0.y * 61.), .45 * sin(uT * 2.1 + c0.z * 133. + c0.x * 47.), sin(uT * 1.9 + c0.z * 151. - c0.y * 73.)) * .0011 * twig;
          ${kind === "bark" ? "vFl = 0.;" : `float ph = vVar * 6.283;
          vec3 ax = normalize(vec3(sin(ph * 7.), .5, cos(ph * 5.)));
          float ang = (${kind === "leaves" ? ".45" : ".28"}) * sin(uT * (3.2 + 1.6 * vVar) + ph) * (.04 + twig * 1.2);
          vec3 lp = transformed - aCen; float ca = cos(ang), sa = sin(ang);
          transformed = aCen + lp * ca + cross(ax, lp) * sa + ax * dot(ax, lp) * (1. - ca);
          vFl = sin(ang * 2.2);`}`);
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
        varying float vNew, vVar, vHide, vGlow, vFl, vSk, vY; ${has("aLoc") ? "varying vec2 vLoc;" : ""} uniform float uDay, uShow;`)
        .replace("void main() {", "void main() {\n  if (vHide > .5) discard; " + SHOWF + (kind === "bark" ? ` if (vY < ${(+(params.get("cut") || .009)).toFixed(4)}) discard;   // the pot-cut foot: the roots make the flare from here down` : ""));
      if (kind === "bark") sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
          // the drawn-out foot stretches the bark, and the moss on it with it: keep it plain, darker wood going into the stone
          { vec3 c = diffuseColor.rgb; float l = dot(c, vec3(.3, .5, .2)); diffuseColor.rgb = mix(c, vec3(l) * vec3(1., .9, .84) * .62, smoothstep(0., .01, vSk) * .9);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.3, .36, .13) * (.6 + l), vNew * .75); }   // a new shoot is green, and browns behind its tip`);
      if (kind === "petals") sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
          // paler, softer pink than the texture alone reads in sunlight, each flower a little different
          { vec3 c = diffuseColor.rgb; c = mix(c, vec3(1., .58, .74), .38) * (.92 + .2 * vVar) * (1. + .12 * vFl); diffuseColor.rgb = c; }   // a richer cherry pink`);
      if (kind === "leaves") sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
          { vec3 c = diffuseColor.rgb; float l = dot(c, vec3(.3, .55, .15)); c = mix(c, vec3(l) * vec3(.55, 1.05, .42), .45) * vec3(.82, 1.08, .68) * (.82 + .32 * vVar) * (1. + .18 * vFl); diffuseColor.rgb = mix(c, vec3(l) * vec3(1.05, 1.3, .42), vNew * .7); }   // deeper, fresher green   // a leaf tipping on its stalk catches the light`);
      if (!depth) sh.fragmentShader = sh.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n" + (kind !== "bark" ? (kind === "leaves" ? "totalEmissiveRadiance += diffuseColor.rgb * vec3(.16, .26, .1) * uDay;   // sun through the leaves, green\n" : "totalEmissiveRadiance += diffuseColor.rgb * vec3(.3, .22, .24) * uDay;   // light through the petals\n") : "") + "totalEmissiveRadiance += (diffuseColor.rgb * .5 + vec3(.14, .1, .04)) * vGlow * .6;   // its star is hovered: the limb lights up");
    };
    m.onBeforeCompile = (sh) => patch(sh, false); m.customProgramCacheKey = () => "sak-" + kind;   // the same patch text for every part: without a key three would share one program
    const mesh = new THREE.Mesh(g, m); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
    const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, alphaMap: kind === "bark" ? null : SKT.pa, alphaTest: kind === "bark" ? 0 : .5 });
    dm.onBeforeCompile = (sh) => patch(sh, true); dm.customProgramCacheKey = () => "sakd-" + kind;
    mesh.customDepthMaterial = dm; sak.add(mesh); sakParts.push(mesh); if (kind !== "bark") crownOf[kind] = { g, m };
  }
  // The roots grow with the trunk, outward from the foot: each vertex has the middle of its root, when it is born, how far it is from
  // the trunk to the stone (0 to 1), and where the leaning trunk's own middle is at that height. The part on the trunk stands as close in, and as low, as the young trunk is slender and short.
  const rootGrow = (sh) => {
    Object.assign(sh.uniforms, { uGrow: GROW.bark, uFoot: GROW.foot, uYoung: GROW.young });
    sh.vertexShader = "attribute vec3 aMid; attribute vec4 aBorn; uniform float uGrow; uniform vec3 uFoot; uniform vec2 uYoung;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      { float k = pow(clamp((uGrow - aBorn.x) / (${GROW.wood} - aBorn.x), 0., 1.), .7); vec3 lean = vec3(aBorn.z, 0., aBorn.w), m = uFoot + lean * mix(uYoung.y, 1., aBorn.y) + (aMid - uFoot - lean) * mix(uYoung.xyx, vec3(1.), aBorn.y);
        if (uGrow < ${GROW.wood}) transformed = m + (transformed - aMid) * k; }`);
  };
  const rootMat = () => {
    if (!SKT.root) { const rr = +(params.get("rootuv") || .5), rp = (t) => { const c = t.clone(); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(rr, rr * 1.6); c.flipY = false; c.needsUpdate = true; return c; };
      const k = +(params.get("rootc") || .75); SKT.root = new THREE.MeshStandardMaterial({ map: rp(SKT.bd), normalMap: rp(SKT.bn), roughnessMap: rp(SKT.br), metalness: 0, color: new THREE.Color(k * 1.05, k * .97, k * .9) });
      SKT.root.onBeforeCompile = (sh) => { rootGrow(sh); sh.uniforms.uShow = SHOW; sh.fragmentShader = "uniform float uShow;\n" + sh.fragmentShader.replace("void main() {", "void main() {\n  " + SHOWF); }; }
    return SKT.root;
  };
  // Roots for the sakura, walked over the real stone in 3D. Each leaves the flare of the trunk, finds the rock under it, and
  // creeps downhill over the surface: across the top, round the shoulder of the boulder and down its side, pressed flat and
  // half sunk into the stone, thinning as it goes, with a side root now and then. Where it meets a crack it slips into it.
  function sakRoots() {
    const S = sak.scale.x, foot = sak.localToWorld(new THREE.Vector3(0, 0, 0)), rc = new THREE.Raycaster(), UP = new THREE.Vector3(0, 1, 0);
    const SEA = +(params.get("rsea") || .1), STEP = +(params.get("rstep") || .05);
    const hit = (o, d, far) => { rc.set(o, d.clone().normalize()); rc.near = 0; rc.far = far; const h = rc.intersectObject(rocks, true)[0];
      return h ? { p: h.point.clone(), n: h.face.normal.clone().transformDirection(h.object.matrixWorld), o: h.object } : null; };
    const tang = (v, n) => v.clone().addScaledVector(n, -v.dot(n));
    const R = rng(+(params.get("rseed") || 4)), paths = [];
    const walk = (p, n, d, steps, r0, out, depth) => {
      // a side root starts as a bud inside its parent and swells to its size over the first few steps (no open tube end)
      const pts = depth ? [{ p: p.clone().addScaledVector(n, -r0 * .8).addScaledVector(d, -STEP), n: n.clone(), r: r0 * .3, bud: 1 }, { p: p.clone(), n: n.clone(), r: r0 * .7 }] : [{ p: p.clone(), n: n.clone(), r: r0 }]; let wob = R() * 6.283;
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        // downhill along the stone, still spreading away from the trunk, wandering a little
        wob += (R() - .5) * .9;
        const side = new THREE.Vector3().crossVectors(n, d).normalize();
        const want = tang(new THREE.Vector3(0, -1, 0), n).multiplyScalar(+(params.get("rgrav") || 1) + .5 * t).addScaledVector(tang(out, n), 1.1 * (1 - .5 * t)).addScaledVector(side, Math.sin(wob) * .6);   // round the stone more than down it
        if (want.lengthSq() < 1e-6) want.copy(d);
        d.lerp(tang(want, n).normalize(), .22).normalize();
        const q = p.clone().addScaledVector(d, STEP);
        let h = hit(q.clone().addScaledVector(n, .2), n.clone().negate(), .45);
        if (!h || h.p.distanceTo(p) > STEP * 2.5) {   // over the shoulder: look back at the stone from past the edge
          const h2 = hit(q.clone().addScaledVector(n, -.06), d.clone().negate(), .4);
          if (h2 && h2.p.distanceTo(p) < STEP * 2.5) h = h2;
          else if (h && h.p.distanceTo(p) > STEP * 2.5) {   // a gap to another boulder: the root goes down into the crack
            { const rl = pts[pts.length - 1].r; for (let k = 1; k <= 4; k++) pts.push({ p: p.clone().addScaledVector(d, STEP * k * .8).addScaledVector(n, -rl * k * .3), n: n.clone(), r: rl * (1 - k * .18), into: 1 }); }
            break;
          } else break;
        }
        if (h.n.dot(n) < .15 || h.p.y > p.y + STEP * (i < 24 ? 1.5 : 1.1)) break;   // a lip it can't follow, or uphill: it stops there
        if (h.n.y < -.6) break;   // the underside of the arch: it would only curl up there
        n.lerp(h.n, .45).normalize(); d.copy(tang(d, n).normalize()); p.copy(h.p);
        const r = r0 * (.5 * Math.exp(-t * 4) + .5 * (1 - t)) * (.92 + .08 * Math.sin(i * .7 + wob)) + .004;
        pts.push({ p: p.clone(), n: n.clone(), r });
        if (p.y < SEA) break;
        // side roots: thinner, off to one side, shorter
        if (depth < (params.has("noside") ? 0 : 1) && i > 6 && i % 14 === 7 && r > .07 && R() < .6) {
          const sd = d.clone().applyAxisAngle(n, (R() < .5 ? -1 : 1) * (.7 + R() * .5));
          const at = pts[pts.length - 1], side = walk(p.clone(), n.clone(), sd, Math.floor((steps - i) * (.3 + R() * .25)), r * .4, sd.clone(), depth + 1); if (side) side.from = at;
        }
      }
      const last = pts.length - 1; pts.forEach((q, i) => { if (last - i < 16 && i > 2) q.r *= .25 + .75 * smooth((last - i) / 16); });   // however early it stops, it thins to a point
      if (pts.length > 3) { const e = pts[pts.length - 1]; if (!e.into) for (let k = 1; k <= 2; k++) pts.push({ p: e.p.clone().addScaledVector(d, STEP * k).addScaledVector(e.n, -e.r * .6 * k), n: e.n.clone(), r: e.r * (1 - .35 * k), into: 1 }); paths.push(pts); return pts; }
      return null;
    };
    // The roots grow out of the trunk's own flare: a ring of them, each starting inside the wood a little above the foot,
    // thick enough that neighbours overlap and close the collar, leaving it outward and down until they meet the stone,
    // then walking it. The ring is spread round the side we see; the far side would be hidden anyway.
    const NR = +(params.get("rn") || 9), toCam = CAM0.clone().sub(foot).setY(0).normalize(), a0 = Math.atan2(toCam.z, toCam.x);
    const FY = +(params.get("fy") || .017), FRAD = +(params.get("frad") || .022);   // in the model: the flare's height and radius where the roots leave it
    const fc = sak.localToWorld(new THREE.Vector3(0, FY, -.001)), fr = FRAD * S;
    for (let i = 0; i < NR; i++) {
      const a = a0 + (i / (NR - 1) - .5) * 4.6 + (R() - .5) * .2, out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const big = Math.abs(i / (NR - 1) - .5) < .3, r0 = fr * (big ? .42 : .3) * (.45 + .95 * R()) * +(params.get("rr") || 1.15);
      const p0 = fc.clone().addScaledVector(out, fr * .45); const d0 = out.clone().multiplyScalar(.75).add(new THREE.Vector3(0, -.65, 0)).normalize();
      // where it reaches the stone: a ray straight down just outside the foot (nearer in if that misses the top of the stone)
      let h = null;
      for (const k of [1.5, 1.15]) { const q = foot.clone().addScaledVector(out, fr * k); q.y += 1.6; const hh = hit(q, new THREE.Vector3(0, -1, 0), 2.6);
        if (hh && hh.n.y > .12) { h = hh; d0.copy(out).multiplyScalar(.9).add(new THREE.Vector3(0, -.35, 0)).normalize(); break; } }
      if (!h || h.p.distanceTo(p0) > fr * +(params.get("rmax") || 6)) continue;   // no stone close by on this side: no root here rather than one hanging in the air
      const first = paths.length, len = Math.floor((+(params.get("rlen") || 34)) * (big ? .8 + .5 * R() : .35 + .5 * R()));
      const pts = walk(h.p, h.n, tang(out, h.n).normalize(), len, r0 * .8, out, 0); if (!pts) continue;   // (its side roots are pushed first)
      // the free part, from the wood to the stone: a smooth curve leaving along the flare and landing along the walk
      const P1 = pts[0].p, T0 = d0.clone().multiplyScalar(p0.distanceTo(P1) * 1.2), T1 = (pts[2] ? pts[2].p.clone().sub(P1) : out.clone()).normalize().multiplyScalar(p0.distanceTo(P1) * 1.2);
      const lead = [];
      for (let k = 0; k < 5; k++) {
        const t = k / 5, t2 = t * t, t3 = t2 * t;
        const q = p0.clone().multiplyScalar(2 * t3 - 3 * t2 + 1).addScaledVector(T0, t3 - 2 * t2 + t).addScaledVector(P1, -2 * t3 + 3 * t2).addScaledVector(T1, t3 - t2);
        lead.push({ p: q, n: out.clone().lerp(pts[0].n, t).normalize(), r: mix(r0, pts[0].r, t), f: Math.sqrt(t), free: 1 });
      }
      // above the collar it is a ridge on the trunk itself, swelling as it comes down, so the wood flows into it
      const TR = [[.065, .016, -.006, .0138], [.05, .0115, -.012, .0135], [.04, .0084, -.0113, .0132], [.03, .0049, -.0077, .0151], [.022, .003, -.005, .0185], [FY, .002, -.0035, FRAD]], ridge = [];
      for (let k = 0; k < 5; k++) {
        const [y, cx, cz, rt] = TR[k], u = k / 5, q = sak.localToWorld(new THREE.Vector3(cx, y, cz)).addScaledVector(out, rt * S * mix(.82, .6, u));
        ridge.push({ p: q, n: out.clone(), r: r0 * mix(.12, .95, u * u), f: 0, free: 1, up: 1 - u, lean: sak.localToWorld(new THREE.Vector3(cx, y, cz)).sub(foot) });   // fluting high on the trunk, swelling into the buttress
      }
      pts.unshift(...ridge, ...lead);
    }
    // tubes: round where they leave the trunk, flattened against the stone and pressed into it once they lie on it
    const pos = [], nor = [], uv = [], idx = [], mids = [], born = [], RAD = 14;
    const longest = Math.max(...paths.map((p) => p.length));
    for (const pts of [...paths].sort((a, b) => !!a.from - !!b.from)) {   // the way along the trunk and down to the stone takes a fifth of the clock, the longest root on the stone the rest; the ridges on the trunk swell up from its foot once it is a trunk; a side root starts when its parent has passed it
      const free = pts.findIndex((q) => !q.free), from = pts.from ? pts.from.b + .04 : .02 + .16 * Math.min(1, free / 10);
      pts.forEach((q, i) => { q.w = q.up ? 0 : i < free ? i / free : 1; q.b = Math.min(1, q.up ? .1 + .5 * q.up : i < free ? .02 + .16 * q.w : from + (i - Math.max(0, free)) / longest * .8); });
    }
    const T = new THREE.Vector3(), Nn = new THREE.Vector3(), B = new THREE.Vector3(), o = new THREE.Vector3(), nn = new THREE.Vector3();
    for (const pts of paths) {
      for (let it = 0; it < 3; it++) for (let i = 1; i < pts.length - 1; i++) if (!pts[i].into && !pts[i].free && !pts[i].bud && !pts[i - 1].bud) pts[i].p = pts[i - 1].p.clone().add(pts[i].p.clone().multiplyScalar(2)).add(pts[i + 1].p).multiplyScalar(.25);
      for (const q of pts) if (!q.into && !q.free && !q.bud) { const hh = hit(q.p.clone().addScaledVector(q.n, .15), q.n.clone().negate(), .3); if (hh && hh.p.distanceTo(q.p) < .08) q.p.copy(hh.p); }   // back onto the stone after smoothing
      const base = pos.length / 3; let L = 0, nPrev = null;
      for (let i = 0; i < pts.length; i++) {
        const q = pts[i], a = pts[Math.max(0, i - 1)].p, b = pts[Math.min(pts.length - 1, i + 1)].p, f = q.f ?? 1;
        if (i) L += q.p.distanceTo(pts[i - 1].p);
        T.copy(b).sub(a).normalize(); if (nPrev && Math.abs(q.n.dot(T)) > .7) Nn.copy(nPrev).addScaledVector(T, -nPrev.dot(T)).normalize(); else Nn.copy(q.n).addScaledVector(T, -q.n.dot(T)).normalize();
        if (nPrev && Nn.dot(nPrev) < 0) Nn.negate(); nPrev = Nn.clone(); B.crossVectors(T, Nn);
        const r = i === pts.length - 1 ? q.r * .15 : q.r, wide = mix(1, 1.35, f), thin = mix(1, .7, f), sink = q.into || q.bud ? 0 : r * +(params.get("rsink") || .55) * f * (1 + .7 * smooth((i / pts.length - .55) / .45));   // the ends go into the stone
        for (let k = 0; k <= RAD; k++) {
          const ang = k / RAD * 6.283, ca = Math.cos(ang), sa = Math.sin(ang);
          const knob = 1 + .06 * Math.sin(L * 7 + ang * 3 + i * .3) * Math.min(1, r * 10) + .04 * Math.sin(L * 23 + ang * 5);
          o.copy(B).multiplyScalar(ca * r * wide * knob).addScaledVector(Nn, sa * r * thin * knob - sink).add(q.p);
          nn.copy(B).multiplyScalar(ca / wide).addScaledVector(Nn, sa / thin).normalize();
          pos.push(o.x, o.y, o.z); mids.push(q.p.x, q.p.y, q.p.z); born.push(q.b, q.w, q.lean ? q.lean.x : 0, q.lean ? q.lean.z : 0); nor.push(nn.x, nn.y, nn.z); uv.push(k / RAD * Math.max(1, Math.round(r * 24)), L * 1.8);
        }
        if (i) for (let k = 0; k < RAD; k++) { const a0 = base + (i - 1) * (RAD + 1) + k, b0 = a0 + RAD + 1; idx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1); }
      }
    }
    // a soft dark band on the stone under each root where it lies on it: the contact shadow that grounds it
    { const sp = [], sa = [], sb = [], si = [], W = 7;
      for (const pts of paths) {
        const base = sp.length / 3; let rows = 0;
        for (let i = 0; i < pts.length; i++) {
          const q = pts[i], f = q.f ?? 1; if (q.free) continue;
          const a = pts[Math.max(0, i - 1)].p, b = pts[Math.min(pts.length - 1, i + 1)].p;
          T.copy(b).sub(a).normalize(); B.crossVectors(T, q.n).normalize();
          for (let k = 0; k < W; k++) { const u = k / (W - 1) * 2 - 1; o.copy(q.p).addScaledVector(B, u * q.r * 3.8).addScaledVector(q.n, .006); sp.push(o.x, o.y, o.z); sb.push(q.b); sa.push(FORM.dist(o.x, o.y, o.z) > .1 ? 0 : (1 - u * u) * (i === pts.length - 1 ? .3 : 1)); }
          if (rows) for (let k = 0; k < W - 1; k++) { const a0 = base + (rows - 1) * W + k, b0 = a0 + W; si.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1); }
          rows++;
        }
      }
      const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute("aA", new THREE.Float32BufferAttribute(sa, 1)); sg.setAttribute("aBorn", new THREE.Float32BufferAttribute(sb, 1)); sg.setIndex(si);
      const sm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, uniforms: { uShow: SHOW, uGrow: GROW.bark, uO: { value: +(params.get("rao") || .55) } },
        vertexShader: "attribute float aA, aBorn; uniform float uGrow; varying float vA; void main(){ vA = aA * smoothstep(0., .3, uGrow - aBorn); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
        fragmentShader: "uniform float uO, uShow; varying float vA; void main(){ gl_FragColor = vec4(.06, .04, .035, vA * vA * uO * uShow); }" });
      const am = new THREE.Mesh(sg, sm); sakParts.push(am); scene.add(am); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    g.setAttribute("aMid", new THREE.Float32BufferAttribute(mids, 3)); g.setAttribute("aBorn", new THREE.Float32BufferAttribute(born, 4)); GROW.foot.value.copy(foot);
    const rm = new THREE.Mesh(g, rootMat()); rm.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); rm.customDepthMaterial.onBeforeCompile = rootGrow; rm.castShadow = rm.receiveShadow = true; sakParts.push(rm); scene.add(rm);
    window.__SR = { paths: paths.length, verts: pos.length / 3, foot: foot.toArray(), cam: CAM0.toArray() };
  }
  // ---------- what the tree shows: leaves = work going into a project, flowers = people really using it ----------
  // Each project's limb carries its own leaves and flowers, 0 (bare) to 1 (full). The site asks /api/tree-metrics first:
  //   { "projects": { "looksy": { "leaves": 0..1, "flowers": 0..1, "quietDays": days since the last commit }, "rig2rescue": {...}, "next": {...} } }
  // and, until that exists, works them out from the two stats routes it already has. ?work=a,b,c&use=a,b,c (Looksy, Rig2Rescue,
  // next) overrides both, for previews; TREE.metrics({ looksy: { leaves, flowers }, ... }) sets them live.
  // quietDays: a limb whose project has gone quiet sheds its leaves (stepFall). ?quiet=a,b,c sets them for previews.
  const PROJECTS = ["looksy", "rig2rescue", "next"], QUIET = { looksy: 0, rig2rescue: 0, next: 0 };
  const dryness = (days) => smooth((days - 3) / 11);   // a long weekend is nothing; two weeks without a commit is as dry as it gets
  const daysSince = (date, now) => { const t = Date.parse(date); return t > 0 ? Math.max(0, (now - t) / 864e5) : 0; };   // no date: nothing is known, so nothing dries
  const restOf = (dry, chance) => dry > 0 ? (.6 + .8 * chance) * 4 / dry : Infinity;   // seconds from one leaf to the next off a limb that dries: about 4 at its driest
  const TM = { looksy: { leaves: .55, flowers: .25 }, rig2rescue: { leaves: .45, flowers: 0 }, next: { leaves: .12, flowers: 0 } };
  const lg = (x, full) => clamp(Math.log10(1 + Math.max(0, x || 0)) / Math.log10(1 + full), 0, 1);
  let TMlive = null;   // while a preview shows a look, the real numbers wait here
  const preview = (o) => {
    if (o) { if (!TMlive) TMlive = JSON.parse(JSON.stringify(TM)); for (const k in TM) { TM[k].leaves = o.leaves; TM[k].flowers = o.flowers; } }
    else if (TMlive) { for (const k in TM) Object.assign(TM[k], TMlive[k]); TMlive = null; }
  };
  const setTM = (o) => { for (const k of PROJECTS) if (o && o[k] && o[k].quietDays >= 0 && !params.has("quiet")) QUIET[k] = o[k].quietDays;
    if (TMlive) { const t = TM; for (const k of ["looksy", "rig2rescue", "next"]) if (o && o[k]) Object.assign(TMlive[k], o[k]); return; } for (const k of ["looksy", "rig2rescue", "next"]) if (o && o[k]) for (const f of ["leaves", "flowers"]) if (typeof o[k][f] === "number") TM[k][f] = clamp(o[k][f], 0, 1); };
  if (params.has("quiet")) params.get("quiet").split(",").forEach((d, i) => { if (PROJECTS[i] && +d >= 0) QUIET[PROJECTS[i]] = +d; });
  if (params.has("work") || params.has("use")) {
    const w = (params.get("work") || "").split(",").map(Number), u = (params.get("use") || "").split(",").map(Number);
    ["looksy", "rig2rescue", "next"].forEach((k, i) => { if (!isNaN(w[i]) && params.get("work")) TM[k].leaves = clamp(w[i], 0, 1); if (!isNaN(u[i]) && params.get("use")) TM[k].flowers = clamp(u[i], 0, 1); });
  } else if (SAK) {
    fetch("/api/tree-metrics", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((d) => {
      if (d && d.projects) { setTM(d.projects); return; }
      // stand-in until the metrics API is linked. Leaves follow the same rule for every project: commits in the last 30 days.
      // Flowers are real use: Looksy's from the people using it (Rig2Rescue has no users yet, so no flowers).
      const commits = (k, url) => fetch(url, { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((d) => { if (d && typeof d.commitsLast30Days === "number") setTM({ [k]: { leaves: lg(d.commitsLast30Days, 80), quietDays: daysSince(d.lastUpdate, Date.now()) } }); }).catch(() => {});
      commits("looksy", "/api/looksy-progress");
      commits("rig2rescue", "/api/rig2rescue-progress");
      fetch("/api/looksy-stats", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((d) => { if (d && typeof d.people === "number") setTM({ looksy: { flowers: lg(d.people, 2000) } }); }).catch(() => {});
    }).catch(() => {});
  }
  const stepGrow = () => {
    // by the real clock, not the frames': on a slow machine it takes as long, in fewer steps. A page that was away goes on where it was
    const now = performance.now(), dt = Math.min(.5, (now - (GROW.last || now)) / 1000); GROW.last = now;
    if (GROW.on) SHOW.value = 1; else SHOW.value = Math.min(1, SHOW.value + dt / 1.4);
    if (!GROW.hold) GROW.t = Math.min(GROW.secs, GROW.t + dt); const x = GROW.t / GROW.secs, g = GROW.bark.value = GROW.end * mix(x, smooth(x), .5);
    for (const k of ["leaves", "petals"]) if (sakIn[k]) GROW[k].value = GROW.on && !GROW.hold ? Math.min(g, GROW[k].value + dt * .2) : g;
    const k = clamp(g / GROW.wood, 0, 1), size = mix(.4, 1, smooth(k)); GROW.young.value.set(size * Math.pow(k, .7), size); sak.scale.setScalar(+(params.get("jscale") || 18) * size);
  };
  const stepSakura = (t) => {
    { // ease each limb toward its project's leaves and flowers; the limbs no project owns carry only a little, so the owned ones stand out
      const L = SKU.uLabOf.value, lim = [0, 0, 0, 0, 0, 0], blo = [0, 0, 0, 0, 0, 0], ks = ["looksy", "rig2rescue", "next"];
      const av = (f) => (TM.looksy[f] + TM.rig2rescue[f]) / 2 * (TMlive ? .8 : +(params.get("spare") || .3));
      for (let l = 1; l <= 5; l++) { lim[l] = av("leaves"); blo[l] = av("flowers"); }
      [L.x, L.y, L.z].forEach((l, i) => { lim[l] = TM[ks[i]].leaves; blo[l] = TM[ks[i]].flowers; });
      const e0 = Math.min(1, (sakDt || .016) * (TMlive ? 1.5 : .35)), U = SKU.uLeaf.value, Bv = SKU.uBloom.value, ease = (a, b) => a + (b - a) * e; const first = (k) => GROW.on && GROW[k].value < .2 ? 1 : e0; let e = sakIn.leaves ? first("leaves") : 0;   // each waits, closed, for its own download; while the tree is too young to show any, there is nothing to ease
      U.set(ease(U.x, lim[1]), ease(U.y, lim[2]), ease(U.z, lim[3]), ease(U.w, lim[4])); SKU.uLeaf5.value = ease(SKU.uLeaf5.value, lim[5]);
      e = sakIn.petals ? first("petals") : 0;
      // flowers don't wait for leaves: a finished project with many users is a bare limb in full bloom
      Bv.set(ease(Bv.x, blo[1]), ease(Bv.y, blo[2]), ease(Bv.z, blo[3]), ease(Bv.w, blo[4])); SKU.uBloom5.value = ease(SKU.uBloom5.value, blo[5]);
    }
    // the air is mostly still; every so often (10-20 s apart) a gust comes through: it builds over a second and dies away over a few
    const GP = +(params.get("gustp") || 15); let gu = 0;
    for (let k = Math.floor(t / GP) - 1; k <= Math.floor(t / GP); k++) {
      const hsh = (x) => { const v = Math.sin(x) * 43758.5453; return v - Math.floor(v); }, e = t - (k * GP + hsh(k * 12.9898) * GP * .6);
      if (e > 0 && e < 6) gu = Math.max(gu, (.55 + .45 * hsh(k * 78.233)) * smooth(e / 1.2) * (1 - smooth((e - 1.5) / 4.5)));
    }
    gu = Math.max(gu, UG.uWind.value > 1.2 ? .6 : 0) + .05; SKU.uGust.value = gu;
    const w = UG.uWind.value, s = SKU.uSway.value, f = (k) => { const g = .55 + .45 * Math.sin(t * .35 + k * 1.1) * Math.sin(t * .23 + 1.1 + k); return (.006 * g + .004 * Math.sin(t * 1.9 + k * 1.7)) * w * gu; };
    s.set(f(1), f(2), f(3), f(4)); SKU.uSway5.value = f(5);
  };

  // ---------- now and again a leaf comes off and floats away on the sea ----------
  // It is a real one of the crown's, drawn by the same material: its few triangles are copied out, and the copy tumbles down on the wind,
  // lands with a small ring, drifts a while and goes under. It is as pale as a young leaf (aBorn), to be seen on the water. A limb in flower only loses flowers. One at a time or so: never a shower.
  // Leaves and flowers each wait until their own kind is fully out: one whose file came late is still hidden when the wood is long grown.
  // Beside that odd leaf from anywhere, a limb whose project has gone quiet loses its own, more often the longer its last commit is ago (QUIET).
  const fallen = [], crownOf = {}, dryFall = [Infinity, Infinity, Infinity]; let nextFall = Infinity;
  const fallFrom = (kind) => {   // a random piece of the crown: its triangles, and where it hangs
    const { g, m } = crownOf[kind], idx = g.index.array, cen = g.getAttribute("aCen"), same = (a, b) => cen.getX(a) === cen.getX(b) && cen.getY(a) === cen.getY(b) && cen.getZ(a) === cen.getZ(b);
    const t = Math.floor(Math.random() * idx.length / 3) * 3; let a = t, b = t + 3;
    while (a > 0 && same(idx[a - 3], idx[t])) a -= 3;
    while (b < idx.length && same(idx[b], idx[t])) b += 3;
    return { g, m, tri: idx.slice(a, b), lab: Math.round(g.getAttribute("aLab").getX(idx[t])), cen: new THREE.Vector3().fromBufferAttribute(cen, idx[t]) };
  };
  const shed = (limb = 0) => {   // limb: only a leaf of this one
    const lim = [0, ...SKU.uLeaf.value.toArray(), SKU.uLeaf5.value], blo = [0, ...SKU.uBloom.value.toArray(), SKU.uBloom5.value], sum = (l, k) => GROW[k].value >= GROW.end ? limb ? l[limb] : l.reduce((a, b) => a + b) : 0;
    const L = sum(lim, "leaves"), B = limb ? 0 : sum(blo, "petals"); if (L + B < (limb ? .02 : .1)) return false;
    for (let n = 0; n < (limb ? 90 : 24); n++) {
      const kind = Math.random() * (L + B) < L ? "leaves" : "petals", p = fallFrom(kind), amt = (kind === "leaves" ? lim : blo)[p.lab]; if (limb ? p.lab !== limb : Math.random() > amt * 2) continue;
      const at = sak.localToWorld(p.cen.clone()), out = at.clone().sub(BASE).setY(0).normalize().add(new THREE.Vector3(0, 0, .7)).normalize(),   // away from the trunk, and rather toward us than out to sea
        a = (Math.random() - .5) * 1.4, sink = .5 + Math.random() * .2, secs = at.y / sink;
      const go = out.applyAxisAngle(UP, a).multiplyScalar(.2 + Math.random() * .3), end = at.clone().addScaledVector(go, secs).setY(0);
      const flow = go.clone().multiplyScalar(.16), clear = (q) => FORM.dist(q.x, q.y, q.z) > .35;
      let free = true; for (let k = 1; k <= 8 && free; k++) free = clear(at.clone().lerp(end, k / 8)) && clear(end.clone().addScaledVector(flow, k * 6));
      if (!free) continue;   // it would come down on the stones, or drift into them: another one
      const g = new THREE.BufferGeometry(), N = p.tri.length;
      for (const k of ["position", "normal", "uv", "aCen", "aLab", "aBorn"]) { const src = p.g.getAttribute(k); if (!src) continue; const v = new Float32Array(N * src.itemSize);
        for (let i = 0; i < N; i++) for (let c = 0; c < src.itemSize; c++) v[i * src.itemSize + c] = k === "aLab" ? 9 : k === "aBorn" ? (GROW.end - .12) / 1.4 : src.getComponent(p.tri[i], c);
        g.setAttribute(k, new THREE.BufferAttribute(v, src.itemSize)); }
      const m = new THREE.Mesh(g, p.m); m.frustumCulled = false; m.matrixAutoUpdate = false; m.receiveShadow = true; scene.add(m);
      const P = g.getAttribute("position"), reach = Math.max(...Array.from({ length: N }, (_, i) => new THREE.Vector3().fromBufferAttribute(P, i).distanceTo(p.cen))) * sak.scale.x, [q0, q1, q2] = [0, 1, 2].map((i) => sak.localToWorld(new THREE.Vector3().fromBufferAttribute(P, i))), face = q1.sub(q0).cross(q2.sub(q0)).normalize();
      if (face.y < 0) face.negate();
      fallen.push({ m, big: clamp(.16 / reach, 1, 5), at, go, flow, sink, t: 0, afloat: false, lab: p.lab, kind, back: p.cen.clone().negate(), flat: new THREE.Quaternion().setFromUnitVectors(face, UP), ph: Math.random() * 6.283, spin: (Math.random() - .5) * 2.4, yaw: 0, lie: 0, base: at.clone() });
      return true;
    }
    return false;
  };
  const stepFall = (o) => {
    if (!GROW.on || GROW.t < GROW.secs) return;
    const dt = Math.min(o.dt, .1), wind = 1 + 1.5 * o.storm; if (nextFall === Infinity) nextFall = 2;
    if ((nextFall -= dt * wind) <= 0) nextFall = fallen.length < 24 && shed() ? 8 + Math.random() * 12 : 1;
    PROJECTS.forEach((k, i) => { const rest = restOf(dryness(QUIET[k]), Math.random()); dryFall[i] = Math.min(dryFall[i], rest * 1.5) - dt * wind;
      if (rest === Infinity) dryFall[i] = Infinity; else if (dryFall[i] <= 0) dryFall[i] = fallen.length < 24 && shed(SKU.uLabOf.value.getComponent(i)) ? rest : 1; });
    const q = new THREE.Quaternion(), e = new THREE.Euler(), M = new THREE.Matrix4();
    for (let i = fallen.length - 1; i >= 0; i--) {
      const f = fallen[i]; f.t += dt; let sway = 0;
      if (!f.afloat) {   // it swings from side to side as it comes down, tipping into each swing and slowing at its ends
        const go = smooth(f.t / 1.2); sway = Math.sin(f.t * 2.3 + f.ph) * go;
        f.base.addScaledVector(f.go, dt * go * wind); f.base.y -= f.sink * dt * go * (.7 + .6 * Math.cos(f.t * 2.3 + f.ph) ** 2);
        f.at.copy(f.base); f.at.x += (sway - Math.sin(f.ph) * go) * .22; f.at.z += Math.cos(f.t * 1.7 + f.ph) * .1 * go; f.yaw += f.spin * dt * go; f.lie = .8 * go;
        if (f.at.y <= .02) { f.afloat = true; f.t = 0; f.base.copy(f.at); if (o.ring) o.ring(f.at.x, -f.at.z, .12); }
      } else {
        f.base.addScaledVector(f.flow, dt * wind); f.at.copy(f.base); f.at.y = .02 + .012 * Math.sin(o.clock * 1.1 + f.ph); f.yaw += f.spin * .08 * dt; f.lie = Math.min(1, f.lie + dt * .5);
      }
      const size = f.afloat ? f.big * (1 - smooth((f.t - 40) / 5)) : mix(1, f.big, smooth(f.t / 2));   // near life size in the crown; drawn bigger once it is off, or it would be a speck. It goes under in the end
      if (size <= 0) { scene.remove(f.m); f.m.geometry.dispose(); fallen.splice(i, 1); continue; }
      const tip = f.afloat ? .06 : .7 * smooth(f.t / 1.2); e.set(Math.sin(o.clock * 1.3 + f.ph) * tip * .6, f.yaw, -(f.afloat ? Math.sin(o.clock * .9 + f.ph) : Math.cos(f.t * 2.3 + f.ph)) * tip);
      q.identity().slerp(f.flat, f.lie).premultiply(new THREE.Quaternion().setFromEuler(e));
      f.m.matrix.makeTranslation(f.at.x, f.at.y, f.at.z).multiply(M.makeRotationFromQuaternion(q)).multiply(M.makeScale(size, size, size)).multiply(M.extractRotation(sak.matrixWorld)).multiply(M.makeScale(sak.scale.x, sak.scale.x, sak.scale.x)).multiply(M.makeTranslation(f.back.x, f.back.y, f.back.z));
      f.m.matrixWorldNeedsUpdate = true;
    }
  };

  // ---------- the first seconds: inside the rock, seen side-on, as if the stone were cut through ----------
  // A cut face through the seed: granite, a hairline crack up to the surface, the seed in a pocket of grit. The root goes
  // down first, then the shoot pushes up the crack, bent over in a hook to protect its tip, opens it, breaks the surface,
  // straightens and opens its two seed leaves. Then we rise out of the stone into the close-up over the rock.
  const SEC = 6;
  const sec = new THREE.Group(); scene.add(sec); sec.visible = false;
  const SU = { uO: { value: 0 }, uT: UG.uT, uL: { value: new THREE.Color(1, 1, 1) }, uA: { value: 1 }, uTip: { value: -1 } };
  const SD = .075;   // how deep the seed lies under the surface, metres
  const crackX = (y) => .006 * Math.sin(y * 90 + 1.3) + .004 * Math.sin(y * 230);   // the crack's line, y up from the surface (negative inside)
  { const g = new THREE.PlaneGeometry(.7, .32, 1, 1); g.translate(0, -.12, 0);
    const m = new THREE.ShaderMaterial({ uniforms: SU, transparent: true, depthWrite: true,
      vertexShader: "varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: "varying vec2 vP; uniform float uO, uT, uA, uTip; uniform vec3 uL;" + NOISE + `
        void main(){
          vec2 p = vP; float x = p.x, y = p.y;
          float surf = -1.6 * x * x + .006 * (n3(vec3(x * 60., 0., 1.)) - .5) + .003 * (n3(vec3(x * 240., 3., 0.)) - .5);
          if (y > surf) discard;
          // granite: pale feldspar, grey quartz, black mica, in grains; weathered and warmer towards the top
          float g1 = grain(vec3(p * 70., 1.)), g2 = grain(vec3(p * 160., 7.)), g3 = grain(vec3(p * 25., 3.));
          vec3 c = mix(vec3(.50, .46, .45), vec3(.72, .68, .66), smoothstep(.35, .7, g1));
          c = mix(c, vec3(.45, .45, .47), smoothstep(.62, .75, g2) * .8);
          c = mix(c, vec3(.07, .06, .06), smoothstep(.66, .74, grain(vec3(p * 140., 11.))));
          c *= .86 + .22 * g3;
          c = mix(c, c * vec3(1.08, .98, .9), smoothstep(-.05, .0, y - surf) * .5);
          // the crack, from the seed's pocket to the surface; it opens wider above the shoot as it pushes through
          float cx = .006 * sin(y * 90. + 1.3) + .004 * sin(y * 230.);
          float below = smoothstep(${(-SD - .07).toFixed(3)}, ${(-SD - .02).toFixed(3)}, y);
          float w = .0022 + .0018 * n3(vec3(0., y * 300., 2.)) + uO * .009 * smoothstep(uTip - .03, uTip + .01, y) * 0. + uO * .008 * (1. - smoothstep(uTip, uTip + .03, y));
          float dc = abs(x - cx);
          float crack = (1. - smoothstep(w, w + .0015, dc)) * below;
          float hair = (1. - smoothstep(.0, .0012, abs(x - cx - .02 * sin(y * 40.) - (y + .05) * .3))) * smoothstep(-.08, -.03, y) * .5;   // a fine side fracture
          // the pocket the seed lies in, with grit and a little soil washed down the crack
          float pk = length((p - vec2(crackX0, ${(-SD).toFixed(3)})) * vec2(1., 1.25));
          float pocket = 1. - smoothstep(.034, .038, pk);
          vec3 grit = vec3(.17, .13, .10) * (.6 + .8 * n3(vec3(p * 700., 5.)));
          c = mix(c, grit, max(pocket, crack));
          c = mix(c, c * .55, (1. - smoothstep(.0, .012, dc - w)) * below * .5 + (1. - smoothstep(.034, .06, pk)) * .35 + hair * .6);
          c *= mix(.72, 1., smoothstep(-.2, -.02, y));                    // deeper in the stone, less light reaches the cut
          c *= 1. + .25 * (1. - smoothstep(.0, .004, surf - y));             // the lit edge of the surface
          c *= uL * 1.15;
          gl_FragColor = vec4(c, uA);
        }`.replace("crackX0", crackX(-SD).toFixed(5)) });
    const card = new THREE.Mesh(g, m); card.renderOrder = 6; sec.add(card); sec.userData.card = m; }
  // the seed in its pocket (the same husk as on the rock), its root, its shoot, its seed leaves
  const sSeed = new THREE.Group(); sec.add(sSeed);
  for (const h of seed.children) { const c = new THREE.Mesh(h.geometry, h.material); c.scale.copy(h.scale).multiplyScalar(UNIT); c.rotation.copy(h.rotation); sSeed.add(c); }
  sSeed.position.set(crackX(-SD), -SD, .004); sSeed.rotation.z = .5;
  const sGreen = new THREE.MeshStandardMaterial({ color: new THREE.Color(.70, .74, .45), roughness: .55 });
  const sRoot = new THREE.MeshStandardMaterial({ color: new THREE.Color(.62, .52, .38), roughness: .7 });
  let sShoot = null, sRad = null; const sLeaves = [];
  const tube = (pts, r0, r1, mat, old) => {
    if (old) { sec.remove(old); old.geometry.dispose(); }
    if (pts.length < 2) return null;
    const pos = [], nor = [], idx = [], RT = 8;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q0 = pts[Math.max(0, i - 1)], q1 = pts[Math.min(pts.length - 1, i + 1)], d = norm([q1[0] - q0[0], q1[1] - q0[1], 0]);
      const side = [-d[1], d[0], 0], r = mix(r0, r1, i / (pts.length - 1)) * (i === pts.length - 1 ? .6 : 1);
      for (let k = 0; k <= RT; k++) { const a = k / RT * 6.283, n = [side[0] * Math.cos(a), side[1] * Math.cos(a), Math.sin(a)];
        pos.push(p[0] + n[0] * r, p[1] + n[1] * r, .004 + n[2] * r); nor.push(...n); }
      if (i) for (let k = 0; k < RT; k++) { const a0 = (i - 1) * (RT + 1) + k, b0 = a0 + RT + 1; idx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
    const m = new THREE.Mesh(g, mat); m.renderOrder = 7; sec.add(m); return m;
  };
  const stepSection = (tA) => {
    const radK = smooth((tA - .7) / 1.6), shK = smooth((tA - 1.5) / 2.6), emerge = smooth((tA - 3.7) / .6), leafK = smooth((tA - 4.1) / 1.1);
    sSeed.children.forEach((h, i) => { h.rotation.z = (i ? -1 : 1) * .25 * smooth((tA - .5) / .8); });
    // the root: down and a little sideways, following the crack below the seed
    { const pts = [], n = Math.max(2, Math.round(24 * radK)); for (let i = 0; i <= n; i++) { const u = i / 24, y = -SD - .02 - u * .075; pts.push([crackX(y) + u * u * .01, y]); }
      sRad = radK > .01 ? tube(pts, .0032, .0009, sRoot, sRad) : tube([], 0, 0, sRoot, sRad); }
    // the shoot: up the crack, its top bent over in a hook until it is out in the light, then it straightens
    const topY = -SD + .012 + shK * (SD + .016), hook = 1 - emerge;
    { const pts = [], n = 28; for (let i = 0; i <= n; i++) { const u = i / n, y = mix(-SD + .012, topY, u); pts.push([crackX(Math.min(y, -.002)) + .002, y]); }
      // the hook: the last stretch curls over, so the stem's shoulder leads the way through the grit
      const H = .016 * hook, L2 = pts.length; for (let i = 0; i < 8; i++) { const a = (i + 1) / 8 * Math.PI * .95 * hook; pts.push([pts[L2 - 1][0] + Math.sin(a) * H * .6, topY + (Math.cos(a) - 1) * H * .5 + .004 * (1 - hook) * (i + 1) / 8]); }
      sShoot = shK > .01 ? tube(pts, .0026, .0022, sGreen, sShoot) : tube([], 0, 0, sGreen, sShoot);
      SU.uTip.value = topY; SU.uO.value = shK; }
    // two seed leaves fold open at the top once it is out
    if (!sLeaves.length && LG[2]) for (let j = 0; j < 2; j++) { const m = new THREE.Mesh(LG[2], new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: .5, side: THREE.DoubleSide, color: new THREE.Color(.95, 1.15, .7) })); m.renderOrder = 7; sec.add(m); sLeaves.push(m); }
    sLeaves.forEach((m, j) => { m.visible = leafK > .01; const sd = j ? 1 : -1; m.position.set(crackX(-.002) + .002, topY + .004, .006); m.rotation.set(0, 0, sd * (.15 + 1.1 * leafK)); m.scale.setScalar(.003 + .011 * leafK); });
  };

  const stepSeed = (G) => {
    const sp = smooth((G - .004) / .02), gone = smooth((G - .05) / .04);
    seed.visible = false;   // the seed stays in its pocket in the stone (seen in the cut at the start); only the shoot comes up
    seed.children.forEach((h, i) => { const sd = i ? -1 : 1; h.position.set(.2 * sd * sp + .8 * sd * gone, .42 + .26 * sp - .16 * gone, 0); h.rotation.z = sd * (.5 * sp + 1.2 * gone); });
  };

  // ---------- growth from the projects ----------
  const ageNow = () => clamp(1 + Math.max(0, (Date.now() - BIRTHDAY) / 864e5) * DAILY + (+params.get("days") || 0) * DAILY, 0, G_MAX);
  const growthOf = { looksy: (d) => Math.log10(1 + d.searches) / Math.log10(1 + 5000), rig2rescue: (d) => Math.log10(1 + d.commitsLast30Days) / Math.log10(1 + 300) };
  const target = { G: ageNow(), gp: [growthOf.looksy({ searches: 543 }), growthOf.rig2rescue({ commitsLast30Days: 30 }), .12] };
  const cur = { G: target.G, gp: target.gp.slice() };
  fetch("/api/looksy-stats", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((d) => { if (d && typeof d.searches === "number") target.gp[0] = clamp(growthOf.looksy(d), .1, 1.4); }).catch(() => {});
  fetch("/api/rig2rescue-progress", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((d) => { if (d && typeof d.commitsLast30Days === "number") target.gp[1] = clamp(growthOf.rig2rescue(d), .1, 1.4); }).catch(() => {});
  if (params.has("G")) target.G = cur.G = +params.get("G");

  // first visit: it grows from a sprout while the camera pulls back; later visits: it grows from where you last saw it
  const KEY = "island-tree-v1";
  let last = null; try { last = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) {}
  const intro = { on: !JUN && !SAK && (params.has("grow") || (!last && !params.has("p") && !params.has("nogrow"))), t: 0, len: 16, skip: false };
  if (intro.on) document.body.classList.add("tree-intro");
  const regrow = { on: !JUN && !SAK && !intro.on && !!last && !params.has("nogrow"), t: 0, len: 4.5, from: last };
  if (intro.on) cur.G = 0;
  else if (regrow.on) { cur.G = clamp(last.G, 0, G_MAX); cur.gp = last.gp ? last.gp.slice() : cur.gp; }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ G: cur.G, gp: cur.gp, t: Date.now() })); } catch (e) {} };
  if (!intro.on && !regrow.on) save();
  const skipIntro = () => { if (intro.on) intro.skip = true; };
  function makeChip() {
    if (intro.chip && intro.chip.isConnected) intro.chip.remove();
    const chip = document.createElement("button"); chip.className = "skip-chip"; chip.textContent = "Skip"; chip.type = "button";
    chip.onclick = (e) => { e.stopPropagation(); skipIntro(); };
    document.body.appendChild(chip); intro.chip = chip;
    addEventListener("keydown", skipIntro, { once: true });
  }
  if (intro.on) makeChip();

  // ---------- the camera: the painting's, then moved toward the tree for close views ----------
  let lastW = 0, lastH = 0, dolly = 1;
  const anchorScreen = () => {   // where the trunk's foot is in the painting's frame (0..1)
    const v = BASE.clone(), Z = -v.z;
    return [.5 + v.x / (A * F * Z), HZ + (1 - v.y) / (F * Z)];
  };
  const AS = anchorScreen();
  const UP = new THREE.Vector3(0, 1, 0);
  function project(o, w, h, wE) {
    // the painting's own lens, for wherever it is on screen and however far it is zoomed; close up, centred on the sprout
    const Hs = o.STAGE_H * o.scale, f = Hs / F, n = camera.near;
    const cx = mix(o.OX + .5 * o.STAGE_W * o.scale, o.OX + AS[0] * o.STAGE_W * o.scale, wE), cy = mix(o.OY + HZ * Hs, o.OY + AS[1] * Hs, wE);
    camera.projectionMatrix.makePerspective(-cx / f * n, (w - cx) / f * n, cy / f * n, -(h - cy) / f * n, n, camera.far);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }
  const toScreen = (v) => { const p = v.clone().project(camera); return [(p.x * .5 + .5) * lastW, (-p.y * .5 + .5) * lastH]; };

  // the island seen from as far under the sea as we are above it: flipped, that is its reflection (for the coded sea, sea-code.js)
  const mirCam = new THREE.PerspectiveCamera(30, 1, .05, 400);
  function drawMirror(m) {
    const n = mirCam.near, X = (u) => (u - .5) * A * F * n, Y = (v) => (HZ - v) * F * n;
    mirCam.position.set(camera.position.x, camera.position.y < .05 ? Math.max(.05, -camera.position.y) : -camera.position.y, camera.position.z); mirCam.rotation.set(0, EXPLORE.turn, 0);   // the reflection is always taken looking level
    mirCam.projectionMatrix.makePerspective(X(m.u0), X(m.u1), Y(m.v0), Y(m.v1), n, mirCam.far);
    mirCam.projectionMatrixInverse.copy(mirCam.projectionMatrix).invert(); mirCam.updateMatrixWorld();
    const rain = (window.__rainMeshes || []).filter((r) => r.visible); rain.forEach((r) => (r.visible = false));
    renderer.render(scene, mirCam); m.take(renderer.domElement);
    rain.forEach((r) => (r.visible = true));
  }

  // ---------- each frame ----------
  // the far islands (far-isles.js): a plain one of each for the horizon, made in turn once the page has opened, and the full
  // one of the island being travelled to, made on the way. Only the last full one is kept
  const FAR = window.ISLES || null; let isleKit = null, plain = [], full = null, isleNext = 0, warmed = 0, isleAsked = false;
  function fetchIsles(again) { const el = document.createElement("script"); el.src = "far-isles.js"; el.onerror = () => { if (again) setTimeout(fetchIsles, 4000, again - 1); }; document.head.appendChild(el); }
  function stepIsles(opening, dt) {
    if (!FAR || intro.on || opening !== "tree" || !stoneDrawn) return;
    if (!FAR.build) { if (!isleAsked) { isleAsked = true; fetchIsles(1); } return; }      // the page is open: only now is the file asked for
    if (plain.length < FAR.list.length && performance.now() > isleNext) {
      isleNext = performance.now() + 150; isleKit = isleKit || FAR.build({ THREE, boulder, rockMat, NOISE, UG, water, rng, small });
      const g = isleKit.island(FAR.list[plain.length], false); scene.add(g); plain.push(g); FAR.ready = plain.length === FAR.list.length;
    } else if (warmed < 4 && TREE.here && performance.now() > isleNext) { isleNext = performance.now() + 200; isleKit.warm(warmed++); }
    if (FAR.ready) isleKit.UF.uIn.value = Math.min(1, isleKit.UF.uIn.value + Math.min(dt, .1) / 2);      // all there: they come out of the haze together
    FAR.list.forEach((o, i) => { if (!plain[i]) return; const near = full && full.o === o && Math.hypot(EXPLORE.x - o.x, EXPLORE.z - o.z) < 60; plain[i].visible = !near; if (full && full.o === o) full.g.visible = near; });
  }
  let built = "";
  window.TREE = {
    isle(o) { if (!isleKit || (full && full.o === o)) return;
      if (full) { scene.remove(full.g); full.g.traverse((m) => { if (m.isInstancedMesh) m.dispose(); else if (m.geometry) m.geometry.dispose(); }); }
      full = { o, g: isleKit.island(o, true) }; full.g.visible = false; scene.add(full.g); },
    // is anything of the island we are at nearer than dist at this point of the screen? (a far island behind it is then not what is touched)
    covers(x, y, dist) {
      crownRay.setFromCamera(crownN.set(x / lastW * 2 - 1, 1 - y / lastH * 2), camera); crownRay.near = 0; crownRay.far = dist;
      return [stonework || rocks, wood, full && full.g.visible ? full.g : null].some((o) => o && crownRay.intersectObject(o, true).length > 0);
    },
    get isleShown() { return full && full.g.visible ? full.o.name : ""; },   // for the smoke test
    get intro() { return intro.on; },
    stones: { g: FORM.g, dist: FORM.dist },   // for the water below (sea-code.js), which draws the part of them that stands in it
    get stone() { return stoneDrawn; },   // "" until the textured stones are on the canvas (the opening, in index.html, waits for it)
    seek(t) { if (SAK) { GROW.hold = true; GROW.t = Math.min(t, GROW.secs); return; } intro.on = true; intro.hold = true; intro.t = t; },   // for checking the close-up frame by frame
    replay() { if (SAK) { GROW.hold = false; if (GROW.on) GROW.t = GROW.leaves.value = GROW.petals.value = 0; return; } intro.on = true; intro.hold = false; intro.skip = false; intro.t = 0; regrow.on = false; cur.G = 0; document.body.classList.add("tree-intro"); makeChip(); },
    get here() { return SAK ? sakIn.bark && SHOW.value === 1 && GROW.t === GROW.secs : true; },   // the tree has arrived and is grown (the smoke test waits for it)
    get growth() { return { wood: GROW.bark.value / GROW.wood, leaves: GROW.leaves.value, flowers: GROW.petals.value }; },   // for the smoke test: the wood is whole from 1 on
    get fallen() { return fallen.map((f) => ({ at: f.at.toArray(), afloat: f.afloat, kind: f.kind, of: SKU.uLabOf.value.toArray().indexOf(f.lab) + 1 })); },   // the leaves on their way down and on the sea (also for the smoke test)
    shed() { nextFall = 0; },
    get parts() { return Object.keys(sakIn).filter((k) => sakIn[k]); },   // of the wood, the leaves and the flowers, those in the picture (also for the smoke test)
    metrics(o) { setTM(o); },
    preview(o) { preview(o); },
    tip(i) { if (EXPLORE.far) return null; if (sak && sakC) { const l = [0, SKU.uLabOf.value.x, SKU.uLabOf.value.y, SKU.uLabOf.value.z][i]; const c = sakC[l - 1]; return c ? toScreen(sak.localToWorld(c.clone())) : null; }
      const t = tips[i]; if (!t) return null; return toScreen(tree.localToWorld(new THREE.Vector3(...t))); },
    at(x, y, reach = 12) { return EXPLORE.far ? 0 : crownAt(x, y, reach); },   // which project's part of the tree is there: 1, 2, 3, or 0
    first(x, y) { return crown ? firstAt(x, y).is : ""; },   // "trunk", "limb", "stone" or "" (for the smoke test)
    box(i) { return crown && !intro.on && !EXPLORE.far ? crownOnScreen(i) : null; },   // [left, top, right, bottom] on the screen of a project's limb, or of the whole crown
    frame(o) {
      if (renderer.getContext().isContextLost()) return;   // recover.js sees to it
      const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2);
      if (w !== lastW || h !== lastH) { renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); lastW = w; lastH = h; }
      // growth
      dolly = 1;
      if (intro.on) {
        if (!intro.hold && o.opening === "tree") intro.t += o.dt * (intro.skip ? 8 : 1);
        const t = Math.max(0, intro.t - SEC), L = intro.len;   // first SEC seconds inside the rock
        const e = smooth((t - 2.2) / (L - 2.6));
        cur.G = t < 2.2 ? .03 : mix(.03, target.G, Math.pow(e, 1.3));   // it is already up when we come out of the stone
        cur.gp = target.gp.slice();
        // a hand's width from the seed, then out over the sea: the painting zooms (and blurs) up to 4x, the 3D camera does the rest
        const Zt = Math.pow(150, 1 - smooth(clamp((t - 1.2) / (L - 1.4), 0, 1)));
        const Zp = Math.min(Zt, 4);
        dolly = Zt / Zp;
        window.ISLAND_ZOOM = { z: Zp, u: AS[0], v: AS[1], k: smooth((Zt - 1.4) / 5.6), vy: .64, blur: 22 * smooth((Zt - 1.25) / 4.75) };
        if (t >= L) { intro.on = false; window.ISLAND_ZOOM = null; cur.G = target.G; save(); document.body.classList.remove("tree-intro");
          if (intro.chip) { intro.chip.classList.add("gone"); setTimeout(() => intro.chip.remove(), 600); } }
      } else if (regrow.on) {
        if (o.opening === "tree") regrow.t += o.dt; const k = smooth((regrow.t - .8) / regrow.len), f = regrow.from;
        cur.G = mix(clamp(f.G, 0, G_MAX), target.G, k);
        cur.gp = target.gp.map((g, i) => mix(f.gp ? f.gp[i] : g, g, k));
        if (regrow.t > regrow.len + .8) { regrow.on = false; save(); }
      } else {
        cur.gp = cur.gp.map((g, i) => g + (target.gp[i] - g) * Math.min(1, o.dt * 1.5));
        if (Math.abs(cur.G - target.G) > 1e-4) cur.G += (target.G - cur.G) * Math.min(1, o.dt);
      }
      const key = cur.G.toFixed(4) + "|" + cur.gp.map((x) => x.toFixed(3)).join(",");
      if (!SAK && key !== built) { seat(cur.G); build(cur.G, cur.gp); built = key; stepSeed(cur.G); stepSplit(cur.G, mix(.32, 1, smooth(cur.G / 1.1)), mix(.04, 1.15, Math.pow(smooth(cur.G / 1.5), .9))); }
      // camera: on the painting's spot, or moved in along the line to the young tree's top
      let wE = 0;
      camera.quaternion.identity();
      if (dolly > 1.0001) {
        const aim = sak && !intro.on ? sak.localToWorld(new THREE.Vector3(0, .17, 0)) : tree.localToWorld(tipLocal.clone()).lerp(BASE, .5);
        wE = intro.on ? smooth((dolly - 1.6) / 5) : 0;                       // close up, the view tips down onto the rock
        const back = CAM0.clone().sub(aim).normalize(), above = new THREE.Vector3(back.x * .4, .7, back.z).normalize();
        const dir = back.lerp(above, wE).normalize();
        camera.position.copy(aim).addScaledVector(dir, CAM0.distanceTo(aim) / dolly);
        // turn the camera so the sprout stays exactly where the painting's lens puts it
        if (wE > 0) camera.quaternion.setFromUnitVectors(aim.clone().sub(CAM0).normalize(), aim.clone().sub(camera.position).normalize());
      } else { camera.position.set(EXPLORE.x, EXPLORE.h, -EXPLORE.z); camera.rotation.set(-EXPLORE.tilt, EXPLORE.turn, 0, "YXZ"); UR.uTilt.value.set(Math.cos(EXPLORE.tilt), Math.sin(EXPLORE.tilt)); }   // where the visitor has walked to (explore.js)
      stepIsles(o.opening, o.dt);
      if (jun) stepJuniper(UG.uT.value);
      if (sakIn.bark && o.opening === "tree") {
        stepGrow(); sakDt = o.dt; stepSakura(UG.uT.value); stepFall(o);
      }
      if (real) { const k = clamp(cur.G, 0, 1); RU.uGrow.value = k * 1.12; RU.uGL.value.set(...[0, 1, 2].map((i) => mix(.8, 1, clamp((cur.gp[i] || 0) / 1.2, 0, 1))));
        real.scale.setScalar(1.5 * mix(.3, 1, smooth(cur.G / 1.1))); for (const c of tree.children) c.visible = false; }
      // inside the stone: side-on to the cut face, then up out of it into the close-up
      const tA = intro.on ? intro.t : 99;
      if (tA < SEC) {
        stepSection(tA);
        const b = smooth((tA - (SEC - 1.1)) / 1.1);
        sec.visible = b < .999; sec.position.copy(BASE); SU.uA.value = 1 - smooth(b / .8);
        sec.children.forEach((m, i) => { if (i) m.visible = (sLeaves.includes(m) ? m.visible : true) && b < .5; });
        // a dissolve, not a fly-through: the cut fades to the soft sky, and the close-up over the rock fades in
        canvas.style.opacity = (1 - Math.sin(Math.PI * b)).toFixed(3);
        const swap = b >= .5;
        if (!swap) { camera.position.copy(BASE).add(new THREE.Vector3(0, -.06, .26)); camera.quaternion.identity(); }
        const inside = !swap;
        for (const c of scene.children) if (c !== sec && !c.isLight && c !== sun.target) { if (c.userData.vis0 === undefined) c.userData.vis0 = c.visible; c.visible = inside ? false : c.userData.vis0; }
        if (!inside) { for (const c of scene.children) delete c.userData.vis0; }
        tree.visible = split.visible = !inside; sec.visible = b < .999;
        SU.uL.value.setRGB(.98, .95, .92).multiplyScalar(.42 + .45 * UG.uDay.value);
        project(o, w, h, 0);
        // a plain, centred lens for the cut face, easing into the painting's lens as we rise
        const PM = camera.projectionMatrix.clone(), n = camera.near, f = h * 1.15;
        camera.projectionMatrix.makePerspective(-w / 2 / f * n, w / 2 / f * n, h / 2 / f * n, -h / 2 / f * n, n, camera.far);
        if (swap) camera.projectionMatrix.copy(PM);
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      } else { if (sec.visible) { for (const c of scene.children) if (c.userData.vis0 !== undefined) { c.visible = c.userData.vis0; delete c.userData.vis0; } } sec.visible = false; tree.visible = true; canvas.style.opacity = ""; project(o, w, h, 0); }

      camera.updateMatrixWorld();
      // light
      const Lt = lightNow(o.w, o.storm, o.light);
      sun.color.setRGB(...Lt.sun); sun.intensity = Lt.si;
      { const far = EXPLORE.far > .6; sun.target.position.copy(ISLAND); if (far) { sun.target.position.x += EXPLORE.offX; sun.target.position.z -= EXPLORE.offZ; } sun.target.updateMatrixWorld(); }   // the shadows are cast where we are
      sun.position.copy(sun.target.position).add(new THREE.Vector3(...norm(Lt.dir)).multiplyScalar(30));
      hemi.color.setRGB(...Lt.sky); hemi.groundColor.setRGB(...Lt.gnd); hemi.intensity = Lt.hi;
      scene.fog.color.setRGB(...Lt.haze);
      // inside the rain the island greys into it
      { const vi = o.rain ? o.rain.veilIsl || 0 : 0; const off = EXPLORE.back; scene.fog.near = off; scene.fog.far = off + (vi > .001 ? Math.min(62, 26 / vi) : 62 + 100 * EXPLORE.far); if (isleKit) isleKit.UF.uFar.value = vi > .001 ? Math.min(110, 30 / vi) : 110;   // a little of the sky's haze on the island, as in the painting
        if (vi > .001) scene.fog.color.lerp(new THREE.Color(.5, .54, .6).multiplyScalar(.4 + .6 * (o.w[2] + .6 * (o.w[1] + o.w[3]))), .4 * vi); }
      UG.uDay.value = (.12 + .88 * (o.w[2] + .75 * (o.w[1] + o.w[3]))) * (1 - .6 * o.storm);
      UG.uT.value = o.clock; UG.uWind.value = 1 + o.storm * (2.6 + 1.6 * Math.max(0, Math.sin(o.clock * .37) * Math.sin(o.clock * 1.13))); UG.uFlash.value = o.flash || 0;
      UG.uGlow.value.set(o.glow[1] || 0, o.glow[2] || 0, o.glow[3] || 0);
      // rain: the band from the storm, the stone wet where it has fallen, the light of the moment on the drops
      const rn = o.rain;
      if (rn) { { const R0 = UR.uR.value, dt = Math.max(.001, o.dt || .016);
          if (R0.z > 0 && rn.zB > -.5) UR.uRv.value.lerp(new THREE.Vector2(clamp((rn.zF - R0.x) / dt, -40, 40), clamp((rn.zB - R0.y) / dt, -40, 40)), .1); else UR.uRv.value.set(0, 0); }
        UR.uR.value.set(rn.zF, rn.zB, rn.I, rn.wind); UR.uP.value.set(...rn.P); UR.uFat.value = rn.fat; UG.uWet.value = rn.wet;
        { const dl = o.w[2] + .7 * (o.w[1] + o.w[3]); UR.uCol.value.setRGB(...Lt.haze).multiplyScalar(.75).add(new THREE.Color(.16, .17, .19).multiplyScalar(.25 + .75 * dl)); }
        if (sandMat) { sandMat.userData.c0 = sandMat.userData.c0 || sandMat.color.clone(); sandMat.color.copy(sandMat.userData.c0).multiplyScalar(1 - .34 * rn.wet); }
        barkMat.color.setRGB(1.7 * (1 - .35 * rn.wet), 1.5 * (1 - .35 * rn.wet), 1.38 * (1 - .33 * rn.wet));
        leafMat.color.setRGB(1.08 * (1 - .24 * rn.wet), 1.14 * (1 - .22 * rn.wet), .8 * (1 - .2 * rn.wet)); }
      else UR.uR.value.set(-1, -1, 0, 0);
      { const W = o.w, wt = rn ? rn.wet : 0, g = [[.9, .95, 1.06], [1.06, .97, .9], [.95, 1, .95], [1.14, .93, .78]];
        const t = [0, 1, 2].map(j => (W[0] * g[0][j] + W[1] * g[1][j] + W[2] * g[2][j] + W[3] * g[3][j]) / Math.max(.001, W[0] + W[1] + W[2] + W[3]));
        leafMat.color.setRGB(1.04 * t[0] * (1 - .24 * wt), 1.08 * t[1] * (1 - .22 * wt), .8 * t[2] * (1 - .2 * wt));
        UG.uShal.value.setRGB(...Lt.sky).multiplyScalar(.55 * Lt.hi).add(new THREE.Color().setRGB(...Lt.haze).multiplyScalar(.35)).multiplyScalar(.5 + .5 * UG.uDay.value); }
      for (const m of window.__rainMeshes || []) m.visible = !!(rn && rn.I > .001 && rn.zB > 0);
      UR.uRes.value.set(w * dpr / 2, h * dpr / 2); UR.uPx.value = dpr;
      if (window.__CAMDBG) { const c = window.__CAMDBG; camera.position.set(...c.p); camera.lookAt(...c.t); camera.updateMatrixWorld(); }   // test hook: close-up shots
      if (o.mirror && !intro.on) { drawMirror(o.mirror); renderer.shadowMap.autoUpdate = false; }   // the same shadows serve both pictures
      if (!o.under) renderer.render(scene, camera);   // under water the sea draws the stones itself
      renderer.shadowMap.autoUpdate = true;
      stoneDrawn = stoneIn;
    },
  };
})();
