// The island's bonsai: one tree, grown in code, that gets bigger as the work does.
// Each project is a main limb (1 Looksy, 2 Rig2Rescue, 3 the next one). The tree as a whole ages a little every day.
// Drawn with three.js on its own canvas over the painting; placed and lit from the island's own layout and time of day.
(function () {
  const THREE = window.THREE;
  if (!THREE) return;
  const PLATE_W = 2752, PLATE_H = 1536;
  const ANCHOR = [1146 / PLATE_W, 721 / PLATE_H];        // where the trunk meets the rock, in the frame (0..1)
  const BIRTHDAY = Date.UTC(2026, 11, 14);              // the day the tree was planted
  const DAILY = .004, G_MAX = 1.8;                      // how much it ages a day, and where it stops
  const SIZE = 2.9, LEAF = 1.55 / SIZE;                                    // the whole tree, against the painting

  // ---------- small helpers ----------
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const mix = (a, b, k) => a + (b - a) * k;
  function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const bez = (a, c, b, t) => { const u = 1 - t; return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1], u * u * a[2] + 2 * u * t * c[2] + t * t * b[2]]; };
  const bezD = (a, c, b, t) => { const u = 1 - t; return [2 * u * (c[0] - a[0]) + 2 * t * (b[0] - c[0]), 2 * u * (c[1] - a[1]) + 2 * t * (b[1] - c[1]), 2 * u * (c[2] - a[2]) + 2 * t * (b[2] - c[2])]; };
  const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

  // ---------- the shape: a deterministic plan for given project growth ----------
  // a branch: quadratic curve a-c-b, radius r0..r1, appears at G = birth and takes dur to reach full length
  function plan(gp) {
    const R = rng(7), B = [], P = [];
    const br = (a, c, b, r0, r1, birth, dur, limb) => { const o = { a, c, b, r0, r1, birth, dur, limb }; B.push(o); return o; };
    const pad = (on, rx, ry, rz, birth, limb, n) => { P.push({ on, rx, ry, rz, birth, limb, n: n || Math.round(rx * ry / 3.6 / (LEAF * LEAF) * .8), seed: R() * 1e9 | 0 }); };
    const at = (o, t) => bez(o.a, o.c, o.b, t);
    const follow = (prev, o, k) => { const d = norm([prev.b[0] - prev.c[0], prev.b[1] - prev.c[1], prev.b[2] - prev.c[2]]), L = Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]) * (k || .45);
      o.c = [o.a[0] + d[0] * L, o.a[1] + d[1] * L, o.a[2] + d[2] * L];
      o.tone = prev.tone != null ? prev.tone : .5; o.v0 = (prev.v0 || 0) + Math.hypot(prev.b[0] - prev.a[0], prev.b[1] - prev.a[1]) / 30; };
    // trunk: a gnarled informal upright that leans left, like the old pine on the rock
    const T = [];
    T.push(br([0, 0, 0], [-11, 12, 2], [-4, 27, 0], 15, 11.5, 0, .14, 0)); T[0].tone = .5;
    T.push(br([-4, 27, 0], [5, 38, -2], [11, 47, 0], 11.5, 9.5, .12, .12, 0));
    T.push(br([11, 47, 0], [15, 59, 2], [2, 69, 0], 9.5, 8, .22, .12, 0));
    T.push(br([2, 69, 0], [-8, 79, -2], [-21, 87, 0], 8, 6.4, .32, .12, 0));
    T.push(br([-21, 87, 0], [-31, 95, 2], [-30, 108, 0], 6.4, 4.2, .42, .12, 0));
    // roots gripping the rock
    br([-2, 8, 2], [-12, 3, 5], [-15, -9, 7], 9, 3.5, .5, .3, 0);
    br([3, 8, 0], [16, 3, 2], [22, -10, 4], 8, 3.2, .55, .3, 0);
    br([0, 6, 6], [-2, -2, 10], [-5, -14, 12], 8, 3.4, .6, .25, 0);
    br([4, 8, -6], [12, 2, -10], [15, -10, -12], 6, 3, .65, .25, 0);
    for (let i = 1; i < T.length; i++) follow(T[i - 1], T[i]);
    pad(T[4], 36, 14, 22, .3, 0);                                   // the crown pad rides the growing tip from the start
    // the three limbs, each a two-part reach scaled by how that project is doing
    const limb = (id, base, segs, r0, birth, g) => {
      const f = .42 + .58 * clamp(g, 0, 1.4);
      let a = base, prev = null; const out = [];
      segs.forEach(([c, b], k) => {
        const sc = (p) => [base[0] + (p[0] - base[0]) * f, base[1] + (p[1] - base[1]) * f, p[2]];
        const o = br(a, sc(c), sc(b), k ? prev.r1 : r0, k ? r0 * .32 : r0 * .62, birth + k * .2, .24, id);
        if (k) follow(prev, o, .5);
        out.push(o); prev = o; a = o.b;
      });
      // side branches, each ending in a cloud pad; more of them as the project grows, and later ones arrive with the days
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
        pad(o, 15 + 11 * R() * f, 6.5 + 4 * R(), 12 + 8 * R(), bb + .08, id);
      }
      const end = out[out.length - 1];
      pad(end, 22 * (.6 + .4 * f), 9, 16, end.birth + .12, id);
      return out;
    };
    limb(1, [1, 68, 0], [[[-46, 60, 4], [-92, 71, 6]], [[-122, 77, 8], [-152, 67, 4]]], 6.4, .38, gp[0]);   // Looksy reaches far to the left
    limb(2, [10, 46, 0], [[[44, 46, -4], [70, 59, -6]], [[92, 67, -6], [114, 58, -8]]], 6, .36, gp[1]);      // Rig2Rescue to the right
    limb(3, [-21, 87, 0], [[[-8, 100, 6], [5, 117, 8]]], 3.4, .5, gp[2]);                                     // the next one, a young shoot
    // a low pad on the trunk for balance
    { const p = at(T[2], .5), o = br(p, [p[0] + 14, p[1] + 2, 6], [p[0] + 30, p[1] + 8, 8], 3, 1, .3, .14, 0); pad(o, 20, 8, 14, .4, 0); }
    return { B, P, T };
  }

  // ---------- leaf cluster texture ----------
  function leafTexture() {
    const cv = document.createElement("canvas"); cv.width = cv.height = 128;
    const g = cv.getContext("2d"), R = rng(3);
    g.clearRect(0, 0, 128, 128);
    for (let i = 0; i < 520; i++) {
      const a = R() * 6.283, r = Math.pow(R(), .6) * 54, x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r * .75;
      const v = (110 + R() * 145) * (1 - .35 * (y - 30) / 70) | 0;      // lighter toward the top of each tuft
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.save(); g.translate(x, y); g.rotate(R() * 6.283); g.beginPath(); g.ellipse(0, 0, 2.6 + R() * 2, 1 + R() * .6, 0, 0, 6.283); g.fill(); g.restore();
    }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
  }

  // ---------- palettes per light (picked from the painting) ----------
  const C = (r, g, b) => [r / 255, g / 255, b / 255];
  const PAL = {
    night: { lo: C(3, 5, 10), mid: C(9, 14, 24), hi: C(26, 36, 54), blo: C(6, 7, 14), bhi: C(42, 44, 58), haze: C(18, 24, 42), L: [-.4, .7, .5], rim: C(40, 60, 100) },
    dawn: { lo: C(98, 84, 82), mid: C(150, 130, 112), hi: C(222, 190, 160), blo: C(104, 66, 66), bhi: C(214, 156, 142), haze: C(222, 196, 214), L: [.55, .6, .55], rim: C(255, 200, 190) },
    day: { lo: C(58, 66, 46), mid: C(104, 110, 72), hi: C(164, 160, 112), blo: C(82, 54, 48), bhi: C(186, 136, 118), haze: C(176, 186, 214), L: [.55, .65, .5], rim: C(220, 225, 255) },
    dusk: { lo: C(30, 22, 32), mid: C(66, 48, 56), hi: C(128, 90, 88), blo: C(44, 26, 40), bhi: C(132, 82, 90), haze: C(150, 106, 128), L: [.6, .5, .55], rim: C(255, 170, 160) },
    storm: { lo: C(20, 36, 42), mid: C(44, 62, 68), hi: C(92, 112, 122), blo: C(34, 42, 52), bhi: C(80, 88, 98), haze: C(70, 86, 96), L: [.3, .8, .5], rim: C(120, 140, 160) },
  };
  function palette(w, st) {
    const keys = ["night", "dawn", "day", "dusk"], out = {};
    for (const f of ["lo", "mid", "hi", "blo", "bhi", "haze", "L", "rim"]) {
      const v = [0, 0, 0];
      keys.forEach((k, i) => { for (let j = 0; j < 3; j++) v[j] += PAL[k][f][j] * w[i]; });
      for (let j = 0; j < 3; j++) v[j] = mix(v[j], PAL.storm[f][j], st);
      out[f] = v;
    }
    out.L = norm(out.L);
    return out;
  }

  // ---------- three.js setup ----------
  const canvas = document.createElement("canvas");
  canvas.id = "tree"; canvas.className = "tree";
  const host = document.getElementById("stage");
  host.parentNode.insertBefore(canvas, host.nextSibling);
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, 1, 0, -1, -40000, 40000);
  const group = new THREE.Group(); scene.add(group);
  const U = {
    uL: { value: new THREE.Vector3(.5, .7, .5) }, uLo: { value: new THREE.Vector3() }, uMid: { value: new THREE.Vector3() }, uHi: { value: new THREE.Vector3() },
    uBLo: { value: new THREE.Vector3() }, uBHi: { value: new THREE.Vector3() }, uHaze: { value: new THREE.Vector3() }, uRim: { value: new THREE.Vector3() },
    uHazeK: { value: .16 }, uGlow: { value: new THREE.Vector3() }, uT: { value: 0 }, uWind: { value: 1 }, uTex: { value: leafTexture() }, uFlash: { value: 0 },
  };
  const GLOW = `float glowOf(float l){ return l < .5 ? 0. : l < 1.5 ? uGlow.x : l < 2.5 ? uGlow.y : uGlow.z; }`;
  const WIND = `vec3 wind(vec3 p, float leafy){ float h = max(0., p.y) / 120.; p.x += (sin(uT * .8 + p.y * .02) * 1.4 * h * h + leafy * sin(uT * 1.7 + p.x * .07 + p.z * .05) * .6 * h) * uWind; p.y += leafy * sin(uT * 1.3 + p.x * .05) * .35 * h * uWind; return p; }`;
  const head = `uniform vec3 uL, uLo, uMid, uHi, uBLo, uBHi, uHaze, uRim, uGlow; uniform float uHazeK, uT, uWind, uFlash; uniform sampler2D uTex;`;
  const barkMat = new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: `${head} attribute float aLimb, aTone; varying vec3 vN, vP; varying float vLimb, vTone, vV, vU; ${WIND}
      void main(){ vN = normal; vP = position; vLimb = aLimb; vTone = aTone; vV = uv.y; vU = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(wind(position, 0.), 1.); }`,
    fragmentShader: `${head} varying vec3 vN, vP; varying float vLimb, vTone, vV, vU; ${GLOW}
      float h3(vec3 p){ p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
        return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
      void main(){
        vec3 n = normalize(vN);
        float l = clamp(dot(n, uL) * .62 + .42, 0., 1.);
        float an = vU * 6.2832; vec3 q = vec3(cos(an) * 2.2, sin(an) * 2.2, vV * .9 + vTone * 7.); float fis = n3(q * vec3(1., 1., .35)) * .65 + n3(q * 2.3) * .35; float streak = .74 + .36 * smoothstep(.2, .8, fis);
        vec3 c = mix(uBLo, uBHi, l * l) * streak;
        float rim = pow(1. - abs(n.z), 3.);
        c += uRim * rim * .18;
        float g = glowOf(vLimb);
        c += vec3(1., .86, .62) * g * .28 + uFlash * .5;
        c = mix(c, uHaze, uHazeK);
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  const leafMat = new THREE.ShaderMaterial({
    uniforms: U, transparent: false,
    vertexShader: `${head} attribute vec3 iP, iN; attribute float iS, iR, iTone, iLimb; varying vec2 vUv; varying vec3 vN; varying float vTone, vLimb; ${WIND}
      void main(){ vUv = uv; vN = iN; vTone = iTone; vLimb = iLimb;
        float c = cos(iR), s = sin(iR); vec2 q = mat2(c, -s, s, c) * position.xy * iS;
        vec3 p = wind(iP, 1.); p.xy += q;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`,
    fragmentShader: `${head} varying vec2 vUv; varying vec3 vN; varying float vTone, vLimb; ${GLOW}
      void main(){
        vec4 t = texture2D(uTex, vUv);
        if (t.a < .42) discard;
        float l = clamp(dot(normalize(vN), uL) * .55 + .5, 0., 1.);
        vec3 c = l < .5 ? mix(uLo, uMid, l * 2.) : mix(uMid, uHi, l * 2. - 1.);
        c *= (.62 + .5 * t.r) * (.88 + .24 * vTone);
        float g = glowOf(vLimb);
        c += vec3(1., .9, .66) * g * .32 + uFlash * .45;
        c = mix(c, uHaze, uHazeK * .9);
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  let barkMesh = null, leafMesh = null;
  const quad = new THREE.PlaneGeometry(1, 1);

  // ---------- the close-up: a crack in the rock, soil, a seed, its first two leaves ----------
  // all in code, so it is sharp at any zoom; it lives in the tree's own space (the trunk starts at 0,0)
  const sprout = { tip: null, dir: [0, 1, 0] };
  const ROCK = {
    night: [C(6, 8, 16), C(40, 46, 64)], dawn: [C(140, 100, 106), C(240, 202, 192)], day: [C(112, 86, 92), C(226, 192, 182)],
    dusk: [C(58, 40, 54), C(168, 120, 126)], storm: [C(30, 38, 46), C(92, 100, 110)],
  };
  const macro = new THREE.Group(); group.add(macro);
  const MU = { uLo: { value: new THREE.Vector3() }, uHi: { value: new THREE.Vector3() }, uL: U.uL, uHaze: U.uHaze, uA: { value: 1 } };
  {
    const geo = new THREE.PlaneGeometry(44, 30, 176, 120); geo.rotateX(-Math.PI / 2);
    const P = geo.getAttribute("position"), n = P.count, soil = new Float32Array(n), R = rng(5);
    const hash = (x, z) => { const v = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return v - Math.floor(v); };
    const vn = (x, z) => { const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
      return mix(mix(hash(ix, iz), hash(ix + 1, iz), sx), mix(hash(ix, iz + 1), hash(ix + 1, iz + 1), sx), sz); };
    for (let i = 0; i < n; i++) {
      const x = P.getX(i), z = P.getZ(i) - 4;
      const crackX = x - Math.sin(z * .35) * 1.1;                       // the crack wanders across the rock, front to back
      const cw = 1.5 + .5 * Math.sin(z * .7);
      const inCrack = Math.exp(-Math.pow(crackX / cw, 2));
      let y = (vn(x * .25, z * .25) - .5) * 2.4 + (vn(x * .9, z * .9) - .5) * .6 + (vn(x * 3, z * 3) - .5) * .12;
      y -= .015 * (x * x + z * z) * .25;                                  // the rock falls away around the crack, like the top of a boulder
      y = mix(y, -.25 + (vn(x * 4, z * 4) - .5) * .25, inCrack);           // soil sits in the crack, a little below the rock
      P.setY(i, y); P.setZ(i, z + 4); soil[i] = inCrack;
    }
    geo.computeVertexNormals();
    geo.setAttribute("aSoil", new THREE.BufferAttribute(soil, 1));
    const rockMat = new THREE.ShaderMaterial({ uniforms: MU, transparent: true, depthWrite: true,
      vertexShader: `attribute float aSoil; varying vec3 vN, vP; varying float vSoil; void main(){ vN = normal; vP = position; vSoil = aSoil; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform vec3 uLo, uHi, uL, uHaze; uniform float uA; varying vec3 vN, vP; varying float vSoil;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n2(vec2 x){ vec2 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + vec2(1,1)), f.x), f.y); }
        void main(){
          vec3 n = normalize(vN); float l = clamp(dot(n, uL) * .7 + .4, 0., 1.);
          // granite: speckles of dark mica and pale feldspar, lichen in places
          float g = n2(vP.xz * 9.) * .5 + n2(vP.xz * 23.) * .35 + n2(vP.xz * 2.) * .15;
          vec3 rock = mix(uLo, uHi, l) * (.8 + .32 * g); rock *= 1. - .35 * step(.86, n2(vP.xz * 31. + 7.));
          vec3 soilC = mix(uLo * vec3(.42, .3, .24), uLo * vec3(.7, .5, .4) + .04, l) * (.75 + .5 * n2(vP.xz * 40.));
          vec3 c = mix(rock, soilC, smoothstep(.35, .75, vSoil));
          c = mix(c, uHaze, .05);
          // the patch melts into the blurred island at its edges
          float r = length(vP.xz / vec2(22., 15.) - vec2(0., .1));
          gl_FragColor = vec4(c, uA * (1. - smoothstep(.25, .95, r)));
        }` });
    const rock = new THREE.Mesh(geo, rockMat); rock.renderOrder = -1; macro.add(rock);
    // the seed: two halves of a husk that split open
    const seedMat = new THREE.MeshBasicMaterial({ color: 0xa07a52, transparent: true });
    const half = new THREE.SphereGeometry(.6, 28, 18, 0, Math.PI); half.scale(1.4, 1, 1);
    const s1 = new THREE.Mesh(half, seedMat), s2 = new THREE.Mesh(half, seedMat.clone());
    s1.rotation.y = 0; s2.rotation.y = Math.PI; macro.add(s1, s2);
    macro.userData = { rock, s1, s2, rockMat };
    // two first leaves
    const leafShape = new THREE.Shape(); leafShape.moveTo(0, 0); leafShape.quadraticCurveTo(.55, .35, 0, 1.25); leafShape.quadraticCurveTo(-.55, .35, 0, 0);
    const lgeo = new THREE.ShapeGeometry(leafShape, 8);
    const coMat = new THREE.ShaderMaterial({ uniforms: Object.assign({ uC: { value: new THREE.Vector3() }, uA2: { value: 1 } }, MU), side: THREE.DoubleSide, transparent: true,
      vertexShader: `varying vec2 vQ; void main(){ vQ = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform vec3 uC; uniform float uA2; varying vec2 vQ; void main(){ float vein = 1. - .25 * smoothstep(.06, .0, abs(vQ.x)); gl_FragColor = vec4(uC * (.85 + .3 * vQ.y) * vein, uA2); }` });
    const c1 = new THREE.Mesh(lgeo, coMat), c2 = new THREE.Mesh(lgeo, coMat);
    group.add(c1, c2); macro.userData.co = [c1, c2]; macro.userData.coMat = coMat;
  }
  function stepMacro(G, P, w, st, split, show) {
    const M = macro.userData;
    macro.visible = show > .001;
    const keys = ["night", "dawn", "day", "dusk"], lo = [0, 0, 0], hi = [0, 0, 0];
    keys.forEach((k, i) => { for (let j = 0; j < 3; j++) { lo[j] += ROCK[k][0][j] * w[i]; hi[j] += ROCK[k][1][j] * w[i]; } });
    for (let j = 0; j < 3; j++) { lo[j] = mix(lo[j], ROCK.storm[0][j], st); hi[j] = mix(hi[j], ROCK.storm[1][j], st); }
    MU.uLo.value.set(...lo); MU.uHi.value.set(...hi); MU.uA.value = show;
    // the husk splits and its halves fall aside
    const sp = smooth(split);
    M.s1.position.set(-.1 - .7 * sp, .05 - .1 * sp, 0); M.s1.rotation.z = .9 * sp;
    M.s2.position.set(.1 + .7 * sp, .05 - .1 * sp, 0); M.s2.rotation.z = -.9 * sp;
    M.s1.material.opacity = M.s2.material.opacity = show * (1 - smooth((G - .25) / .1));
    // the first two leaves open at the tip, then give way to the tuft
    const co = smooth((G - .004) / .03) * (1 - smooth((G - .1) / .12));
    M.co.forEach((m, i) => {
      m.visible = co > .001 && !!sprout.tip;
      if (!m.visible) return;
      const open = smooth((G - .01) / .04), side = i ? -1 : 1;
      m.position.set(sprout.tip[0], sprout.tip[1], sprout.tip[2]);
      m.rotation.set(0, i ? .4 : -.4, side * (.15 + 1.05 * open));
      m.scale.setScalar(.5 + 1.2 * co);
    });
    M.coMat.uniforms.uC.value.set(P.mid[0] * 1.15, P.mid[1] * 1.3, P.mid[2] * .9); M.coMat.uniforms.uA2.value = 1;
  }

  // ---------- build the geometry for a growth state ----------
  let shape = null, shapeKey = "";
  const tips = [null, null, null, null];
  function build(G, gp) {
    const key = gp.map((x) => x.toFixed(3)).join(",");
    if (key !== shapeKey) { shape = plan(gp); shapeKey = key; }
    const thick = mix(.006, .22 + .78 * Math.pow(clamp(G, 0, 1.8) / 1.8, .55) * 1.25, Math.pow(smooth(G / .5), 1.4));
    const pos = [], nor = [], uvs = [], limb = [], tone = [], idx = [];
    const RAD = 12;
    const grown = new Map();
    for (const o of shape.B) {
      const s = smooth((G - o.birth) / o.dur);
      grown.set(o, s);
      if (s <= .001) continue;
      const len = Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]) + 1;
      const nseg = Math.max(3, Math.ceil(len * s / 2.6));
      const base = pos.length / 3, tn = o.tone != null ? o.tone : Math.abs((o.a[0] * 13.1 + o.a[1] * 7.7) % 1), v0 = o.v0 || 0;
      for (let i = 0; i <= nseg; i++) {
        const t = s * i / nseg, d = norm(bezD(o.a, o.c, o.b, t)), p0 = bez(o.a, o.c, o.b, t), back = i === 0 ? Math.min(3, o.r0 * .4) : 0, p = [p0[0] - d[0] * back, p0[1] - d[1] * back, p0[2] - d[2] * back];
        let side = norm(cross(d, [0, 0, 1])); if (!isFinite(side[0])) side = [1, 0, 0];
        const up = cross(side, d);
        // radius tapers along the branch; a growing tip is thin
        const tf = t / Math.max(s, .001), r = Math.max(.07, mix(o.r0, o.r1, t) * thick * (.2 + .8 * s) * mix(1, .45, tf * tf * (1 - s)) * (1 + .06 * Math.sin(t * 11 + o.a[0])));
        for (let k = 0; k < RAD; k++) {
          const a = k / RAD * 6.283, ca = Math.cos(a), sa = Math.sin(a);
          const n = [side[0] * ca + up[0] * sa, side[1] * ca + up[1] * sa, side[2] * ca + up[2] * sa];
          pos.push(p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r);
          nor.push(n[0], n[1], n[2]); uvs.push(k / RAD, v0 + t * len / 30); limb.push(o.limb); tone.push(Math.abs(tn));
        }
        if (i > 0) for (let k = 0; k < RAD; k++) {
          const a0 = base + (i - 1) * RAD + k, a1 = base + (i - 1) * RAD + (k + 1) % RAD, b0 = a0 + RAD, b1 = a1 + RAD;
          idx.push(a0, b0, a1, a1, b0, b1);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    g.setAttribute("aLimb", new THREE.Float32BufferAttribute(limb, 1));
    g.setAttribute("aTone", new THREE.Float32BufferAttribute(tone, 1));
    g.setIndex(idx);
    if (barkMesh) { group.remove(barkMesh); barkMesh.geometry.dispose(); }
    barkMesh = new THREE.Mesh(g, barkMat); barkMesh.frustumCulled = false; group.add(barkMesh);

    // leaves
    const iP = [], iN = [], iS = [], iR = [], iT = [], iL = [];
    tips[1] = tips[2] = tips[3] = null;
    for (const p of shape.P) {
      const s = grown.get(p.on) || 0;
      const k = smooth((G - p.birth) / .14) * (p.on.limb === 0 && p === shape.P[0] ? 1 : 1);
      const crown = p === shape.P[0];
      const vis = crown ? smooth(G / .08) : k;
      if (vis <= .001 || s <= .001) continue;
      const c = bez(p.on.a, p.on.c, p.on.b, s);
      const sz = crown ? mix(.25, 1, smooth(G / .7)) * vis : vis;
      if (p.on.limb && (!tips[p.on.limb] || c[0] * (p.on.limb === 1 ? -1 : 1) > tips[p.on.limb][0] * (p.on.limb === 1 ? -1 : 1))) tips[p.on.limb] = [c[0], c[1] + p.ry * sz];
      const R = rng(p.seed), n = Math.max(3, Math.round(p.n * (.35 + .65 * sz)));
      for (let i = 0; i < n; i++) {
        // a flattened cloud: fuller on top, a little hollow below
        let x, y, z; do { x = R() * 2 - 1; y = R() * 2 - 1; z = R() * 2 - 1; } while (x * x + y * y + z * z > 1);
        y = y > 0 ? y : y * .55;
        const px = c[0] + x * p.rx * sz, py = c[1] + 2 + y * p.ry * sz, pz = c[2] + z * p.rz * sz;
        const nn = norm([x, y * 1.4 + .55, z + .25]);
        iP.push(px, py, pz); iN.push(nn[0], nn[1], nn[2]);
        iS.push((12 + R() * 9) * LEAF * 1.15 * (.55 + .45 * sz)); iR.push(R() * 6.283); iT.push(R()); iL.push(p.limb);
      }
    }
    // the young tree: a small tuft rides the growing tip until the crown takes over
    { let tipB = null, ts = 0; for (const o of shape.T) { const g = grown.get(o) || 0; if (g > .001) { tipB = o; ts = g; } }
      const k = smooth(G / .05) * (1 - smooth((G - .55) / .2));
      if (tipB && k > .001) {
        const c = bez(tipB.a, tipB.c, tipB.b, ts), R = rng(11), n = Math.round(16 + 50 * smooth(G / .4));
        const rx = (2 + 16 * smooth(G / .4)) * k, ry = (1.2 + 6 * smooth(G / .4)) * k;
        if (G > .06) for (let i = 0; i < n; i++) {
          let x, y, z; do { x = R() * 2 - 1; y = R() * 2 - 1; z = R() * 2 - 1; } while (x * x + y * y + z * z > 1);
          const nn = norm([x, y * 1.4 + .55, z + .25]);
          iP.push(c[0] + x * rx, c[1] + 1 + Math.max(y, y * .5) * ry, c[2] + z * rx * .7); iN.push(nn[0], nn[1], nn[2]);
          iS.push((5 + R() * 5) * LEAF * 1.15 * (.3 + .7 * smooth(G / .4))); iR.push(R() * 6.283); iT.push(R()); iL.push(0);
        }
        sprout.tip = c; sprout.dir = norm(bezD(tipB.a, tipB.c, tipB.b, ts));
      } else sprout.tip = null;
    }
    const lg = new THREE.InstancedBufferGeometry();
    lg.index = quad.index; lg.setAttribute("position", quad.getAttribute("position")); lg.setAttribute("uv", quad.getAttribute("uv"));
    lg.setAttribute("iP", new THREE.InstancedBufferAttribute(new Float32Array(iP), 3));
    lg.setAttribute("iN", new THREE.InstancedBufferAttribute(new Float32Array(iN), 3));
    lg.setAttribute("iS", new THREE.InstancedBufferAttribute(new Float32Array(iS), 1));
    lg.setAttribute("iR", new THREE.InstancedBufferAttribute(new Float32Array(iR), 1));
    lg.setAttribute("iTone", new THREE.InstancedBufferAttribute(new Float32Array(iT), 1));
    lg.setAttribute("iLimb", new THREE.InstancedBufferAttribute(new Float32Array(iL), 1));
    lg.instanceCount = iS.length;
    if (leafMesh) { group.remove(leafMesh); leafMesh.geometry.dispose(); }
    leafMesh = new THREE.Mesh(lg, leafMat); leafMesh.frustumCulled = false; group.add(leafMesh);
  }

  // ---------- growth from the projects ----------
  const params = new URLSearchParams(location.search);
  const ageNow = () => clamp(1 + Math.max(0, (Date.now() - BIRTHDAY) / 864e5) * DAILY + (+params.get("days") || 0) * DAILY, 0, G_MAX);
  const growthOf = { looksy: (d) => Math.log10(1 + d.searches) / Math.log10(1 + 5000), rig2rescue: (d) => Math.log10(1 + d.commitsLast30Days) / Math.log10(1 + 300) };
  const target = { G: ageNow(), gp: [growthOf.looksy({ searches: 543 }), growthOf.rig2rescue({ commitsLast30Days: 30 }), .12] };
  const cur = { G: target.G, gp: target.gp.slice() };
  // live numbers make the limbs longer (on the real site; the preview has no API)
  fetch("/api/looksy-stats", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((d) => { if (d && typeof d.searches === "number") target.gp[0] = clamp(growthOf.looksy(d), .1, 1.4); }).catch(() => {});
  fetch("/api/rig2rescue-progress", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((d) => { if (d && typeof d.commitsLast30Days === "number") target.gp[1] = clamp(growthOf.rig2rescue(d), .1, 1.4); }).catch(() => {});

  // first visit: it grows from a sprout while the view eases back; later visits: it grows from where you last saw it
  const KEY = "island-tree-v1";
  let last = null; try { last = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) {}
  const intro = { on: params.has("grow") || (!last && !params.has("p") && !params.has("nogrow")), t: 0, len: 14, z0: 34, skip: false };
  if (intro.on) document.body.classList.add("tree-intro");
  const regrow = { on: !intro.on && !!last && !params.has("nogrow"), t: 0, len: 4.5, from: last };
  if (intro.on) { cur.G = .0; }
  else if (regrow.on) { cur.G = clamp(last.G, 0, G_MAX); cur.gp = last.gp ? last.gp.slice() : cur.gp; }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ G: cur.G, gp: cur.gp, t: Date.now() })); } catch (e) {} };
  if (!intro.on && !regrow.on) save();
  const skipIntro = () => { if (intro.on) intro.skip = true; };
  if (intro.on) {
    const chip = document.createElement("button"); chip.className = "skip-chip"; chip.textContent = "Skip"; chip.type = "button";
    chip.onclick = (e) => { e.stopPropagation(); skipIntro(); };
    document.body.appendChild(chip); intro.chip = chip;
    addEventListener("keydown", skipIntro, { once: true });
  }

  // ---------- each frame ----------
  let built = "", lastW = 0, lastH = 0;
  window.TREE = {
    get intro() { return intro.on; },
    tip(i) {   // screen position of a limb's outer pad (for the thread from its star)
      const t = tips[i]; if (!t) return null;
      const s = group.scale.x; return [group.position.x + t[0] * s, -(group.position.y + t[1] * s)];
    },
    frame(o) {
      if (renderer.getContext().isContextLost()) return;   // recover.js sees to it
      const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2);
      if (w !== lastW || h !== lastH) {
        renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); lastW = w; lastH = h;
        camera.left = 0; camera.right = w; camera.top = 0; camera.bottom = -h; camera.updateProjectionMatrix();
      }
      // growth
      let treeMul = 1, tilt = 0, show = 0, split = 0;
      if (intro.on) {
        intro.t += o.dt * (intro.skip ? 8 : 1);
        const t = intro.t, L = intro.len;
        // a still seed in the soil; it splits; a sprout rises; then the long climb into the tree
        const e0 = smooth((t - 3.6) / (L - 4.2));
        cur.G = t < 3.6 ? .05 * smooth((t - 2.1) / 1.5) : mix(.05, target.G, Math.pow(e0, 2.1));
        cur.gp = target.gp.slice();
        split = (t - 1.2) / .9;
        // the camera starts a hand's width from the seed and pulls back out over the sea
        const e = smooth((t - 3.6) / (L - 4.2)), Zt = Math.pow(intro.z0, 1 - e);
        const Zp = Math.min(Zt, 4);
        treeMul = Zt / Zp;
        tilt = .5 * smooth((Zt - 2) / 7);
        show = smooth((Zt - 2.6) / 3.4);
        window.ISLAND_ZOOM = { z: Zp, u: ANCHOR[0], v: ANCHOR[1], k: smooth((Zt - 1.4) / 5.6), vy: .64, blur: 22 * smooth((Zt - 1.25) / 4.75) };
        if (t >= L) { intro.on = false; window.ISLAND_ZOOM = null; cur.G = target.G; save(); document.body.classList.remove("tree-intro");
          if (intro.chip) { intro.chip.classList.add("gone"); setTimeout(() => intro.chip.remove(), 600); } }
      } else if (regrow.on) {
        regrow.t += o.dt; const k = smooth((regrow.t - .8) / regrow.len);
        const f = regrow.from;
        cur.G = mix(clamp(f.G, 0, G_MAX), target.G, k);
        cur.gp = target.gp.map((g, i) => mix(f.gp ? f.gp[i] : g, g, k));
        if (regrow.t > regrow.len + .8) { regrow.on = false; save(); }
      } else {
        // live numbers can arrive late: ease toward them
        cur.gp = cur.gp.map((g, i) => g + (target.gp[i] - g) * Math.min(1, o.dt * 1.5));
        if (Math.abs(cur.G - target.G) > 1e-4) cur.G += (target.G - cur.G) * Math.min(1, o.dt);
      }
      const key = cur.G.toFixed(4) + "|" + cur.gp.map((x) => x.toFixed(3)).join(",");
      if (key !== built) { build(cur.G, cur.gp); built = key; }
      // placement: the trunk on its rock, at the island's scale
      const sc = o.scale * o.STAGE_W / PLATE_W * SIZE;
      group.position.set(o.OX + ANCHOR[0] * o.STAGE_W * o.scale, -(o.OY + ANCHOR[1] * o.STAGE_H * o.scale), 0);
      group.scale.setScalar(sc * treeMul);
      group.rotation.x = tilt;
      // light
      const P = palette(o.w, o.storm);
      U.uL.value.set(...P.L); U.uLo.value.set(...P.lo); U.uMid.value.set(...P.mid); U.uHi.value.set(...P.hi);
      U.uBLo.value.set(...P.blo); U.uBHi.value.set(...P.bhi); U.uHaze.value.set(...P.haze); U.uRim.value.set(...P.rim);
      U.uHazeK.value = .14 + .22 * o.storm; U.uWind.value = 1 + 2.5 * o.storm; U.uT.value = o.clock; U.uFlash.value = o.flash || 0;
      U.uGlow.value.set(o.glow[1] || 0, o.glow[2] || 0, o.glow[3] || 0);
      stepMacro(cur.G, P, o.w, o.storm, split, show);
      renderer.render(scene, camera);
    },
  };
})();
