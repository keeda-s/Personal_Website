// The far islands: real places out on the horizon, which a visitor can travel to (explore.js flies there and walks around them).
// This file is the one map of them: where each lies, its shoreline and the sea floor round it (for the page, and as GLSL for the
// sea's shaders), and what stands on it. world.js calls build() to make them: a plain one of each, for the horizon, and the full
// one of the island being travelled to. Units as in explore.js: x across, z away from where the page opens, the sea at 0.
(function () {
  "use strict";
  const TREE = { x: -3.9, z: 9.7 };                       // the home island's tree, which they are laid out around
  // r: how far its shore is from its middle; long, turn: it is that many times longer one way, and which way that lies; ph: the shape
  // of its bays; top: how high its ground rises. rocks: [x, z, how wide, how high, how deep, turned, which stone, sunk by].
  // palms and trees: how many; reach: the palms keep to this part of the way out to the shore
  const LIST = [
    { name: "cay", x: -60, z: 76, r: 4.3, long: 1.3, turn: .3, ph: 1.7, top: .55, y: 1.5, palms: 13, trees: 4, reach: .62, seed: 11,
      rocks: [[3.6, -1.6, .9, .6, .7, .4, 0, .1], [4.5, -1, .55, .42, .6, 1.2, 2, .06], [-4.6, .9, .7, .5, .55, 2, 1, .1]] },
    { name: "green", x: 84, z: 60, r: 5, long: 1.2, turn: -.4, ph: 4.1, top: 2.3, y: 2.2, palms: 9, trees: 34, reach: .84, seed: 23,
      rocks: [[-3.4, -2.6, 1.5, 1.5, 1.2, .3, 0, .3], [-4.6, -1.9, 1, .9, .9, 1.4, 1, .2], [-2.1, -3.6, .9, .7, .8, 2.2, 2, .15], [1.1, .6, 1.5, 2.1, 1.3, .9, 3, -1.5], [2.3, 0, 1, 1.3, 1, 2, 1, -1.3], [4.9, 1.6, 1.1, .9, .9, .1, 0, .2], [3.6, -3, .6, .5, .7, 3, 2, .1]] },
    { name: "tors", x: -97, z: 26, r: 4.2, long: 1.35, turn: .2, ph: 2.6, top: .8, y: 2.6, palms: 3, trees: 6, reach: .7, seed: 31,
      rocks: [[-1.9, .5, 2.3, 2, 1.7, .2, 3, .35], [1.3, .3, 2.5, 2.7, 1.9, 1.3, 0, .5], [3.6, .7, 1.5, 1.4, 1.5, 2.4, 2, .3], [-4, -.5, 1.3, .9, 1.1, .8, 1, .25], [-.3, -1.5, 1.7, 1.1, 1.2, 1.9, 2, .25], [2.6, -1.4, 1.2, .7, 1, .4, 3, .15], [-2.2, -2, 1, .5, .8, 2.7, 0, .1], [4.9, -.5, .9, .6, .8, 1.6, 1, .1], [-1.2, .5, 1.1, .8, .9, .9, 1, -2.6]] },
    { name: "needles", x: 62, z: -58, r: 3.3, long: 1.25, turn: .9, ph: .4, top: .7, y: 3, palms: 2, trees: 9, reach: .6, seed: 43,
      rocks: [[.4, .3, 1.5, 4.7, 1.3, .3, 1, .4], [-1.3, .1, 1.1, 3.3, 1.1, 1.5, 3, .3], [2, -.3, 1, 2.4, 1, 2.3, 1, .3], [-2.6, .5, .9, 1.8, .8, .7, 0, .2], [.3, -1.5, 1.1, 1, .9, 2.9, 2, .2], [2.9, .7, .8, 1.1, .8, .2, 3, .2], [-1.4, -1.6, .7, .6, .7, 1, 0, .1]] },
    { name: "bank", x: -36, z: -90, r: 3.8, long: 1.7, turn: -.25, ph: 5.2, top: .34, y: 1.2, palms: 3, trees: 0, reach: .3, seed: 57,
      rocks: [[4.9, .4, .6, .35, .5, .7, 2, .08], [5.7, .1, .4, .26, .36, 1.9, 0, .05]] },
    { name: "crown", x: 104, z: -10, r: 4.8, long: 1.15, turn: 1.1, ph: 3.3, top: 1.5, y: 2.6, palms: 10, trees: 20, reach: .8, seed: 71,
      rocks: [[0, .6, 2.2, 2.6, 1.8, .5, 0, -1.1], [-1.7, 0, 1.4, 1.9, 1.2, 1.6, 3, -.9], [1.9, .3, 1.3, 1.5, 1.3, 2.6, 2, -.9], [.6, .7, 1.1, 1, 1, .1, 1, -3.4], [-3.6, -2.2, 1.2, 1, 1, .9, 1, .2], [3.4, -2.6, 1.3, 1.1, 1.1, 2.1, 0, .2], [2.2, -3.6, .7, .5, .6, 1.4, 2, .1], [-4.8, .8, .9, .8, .9, 0, 3, .1]] },
  ];
  LIST.forEach((o) => { o.c = Math.cos(o.turn); o.s = Math.sin(o.turn); o.tall = Math.max(o.top + (o.palms ? 2.2 : 0), ...o.rocks.map((q) => 1.2 * q[3] - q[7])); o.wide = o.r * o.long; });

  const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  // how far a point is outside an island's shore (less than nothing: inland), and the sea floor there: a wide shelf of pale sand, then the drop
  const bays = (an, ph) => .13 * Math.sin(an * 3 + ph) + .08 * Math.sin(an * 5 + 2.1 * ph) + .04 * Math.sin(an * 11 + 3.3 * ph);
  function shore(o, x, z) {
    x -= o.x; z -= o.z; const a = (o.c * x + o.s * z) / o.long, b = o.c * z - o.s * x;
    return Math.hypot(a, b) - o.r * (1 + bays(Math.atan2(b, a + 1e-4), o.ph));
  }
  const under = (d) => -(.3 * Math.max(d, 0) + .5 * ss(1, 4, d) + 7 * ss(4.4, 7, d) + 60 * ss(6.4, 16, d)) + .3 * Math.max(-d, 0);
  const nearest = (x, z) => LIST.reduce((a, b) => (Math.hypot(a.x - x, a.z - z) < Math.hypot(b.x - x, b.z - z) ? a : b));
  const ISLES = (window.ISLES = {
    list: LIST, shore, nearest, ready: false,
    here: LIST[0],                                       // the one whose shallows the sea draws: explore.js says which
    floor: (x, z) => under(shore(nearest(x, z), x, z)),
    GLSL: `uniform vec4 ISLE, ISLEB;   // x, z, r, ph; long, cos and sin of how it is turned
float isleOut(vec2 P){ P -= ISLE.xy; vec2 q = vec2((ISLEB.y * P.x + ISLEB.z * P.y) / ISLEB.x, ISLEB.y * P.y - ISLEB.z * P.x); float an = atan(q.y, q.x + .0001);
  return length(q) - ISLE.z * (1. + .13 * sin(an * 3. + ISLE.w) + .08 * sin(an * 5. + 2.1 * ISLE.w) + .04 * sin(an * 11. + 3.3 * ISLE.w)); }
float isleFloor(vec2 P){ vec2 e = P - ISLE.xy; if (dot(e, e) > 900.) return -99.; float d = isleOut(P);
  return -(.3 * d + .5 * smoothstep(1., 4., d) + 7. * smoothstep(4.4, 7., d) + 60. * smoothstep(6.4, 16., d)); }
`,
    set(gl, u) { const o = ISLES.here; if (!u.ISLE) return; gl.uniform4f(u.ISLE, o.x, o.z, o.r, o.ph); gl.uniform4f(u.ISLEB, o.long, o.c, o.s, 0); },
    build, TREE,
  });

  // ---------- what they are made of ----------
  // kit: from world.js { THREE, boulder, rockMat, NOISE, UG, rng, small (a phone), water (the clipping plane) }.
  // island(o, full) makes one, plain or full. Nothing here is made before the page has opened.
  function build(kit) {
    const { THREE, NOISE, UG } = kit, rng = kit.rng, UF = { uFar: { value: 110 }, uIn: { value: 0 } };
    const hash = (x, z) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); };
    const vn = (x, z) => { const i = Math.floor(x), j = Math.floor(z), a = ss(0, 1, x - i), b = ss(0, 1, z - j), m = (p, q, k) => p + (q - p) * k; return m(m(hash(i, j), hash(i + 1, j), a), m(hash(i, j + 1), hash(i + 1, j + 1), a), b); };

    // far off the air takes their colour, by the real distance: at home that is most of it, standing on them almost none
    const airy = (m, more) => {
      m.onBeforeCompile = (sh) => {
        if (more) more(sh); sh.uniforms.uFar = UF.uFar; sh.uniforms.uIn = UF.uIn;
        sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uFar, uIn;")
          .replace("#include <fog_fragment>", "#ifdef USE_FOG\n gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * mix(vec3(1.), vec3(.60, .68, .80), smoothstep(20., 90., vFogDepth)), 1. - exp(-vFogDepth / uFar));\n#endif\n gl_FragColor *= uIn;");
      };
      m.customProgramCacheKey = () => "isle" + (more ? more.name : "");
      return m;
    };
    const rock = kit.rockMat.clone(), stone = kit.rockMat.onBeforeCompile;
    airy(rock, function rocky(sh) { stone(sh); }); rock.clippingPlanes = kit.water; rock.vertexColors = true;
    const land = airy(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .96, vertexColors: true, clippingPlanes: kit.water }), function sandy(sh) {
      sh.uniforms.uT = UG.uT; sh.uniforms.uWet = UG.uWet;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWP;").replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.)).xyz;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWP; uniform float uT, uWet;" + NOISE).replace("#include <map_fragment>", `#include <map_fragment>
        { float close = 1. - smoothstep(6., 30., length(vWP - cameraPosition));
          float fine = grain(vec3(vWP.xz * 34., 1.)), rib = sin(vWP.z * 26. + vWP.x * 9. + 6. * n3(vec3(vWP.xz * 1.6, 2.)));
          diffuseColor.rgb *= 1. + close * ((fine - .5) * .3 + .035 * rib) + .16 * (n3(vec3(vWP.xz * 1.3, 5.)) - .5);
          float sw = .012 + .010 * sin(uT * .9 + vWP.x * 1.7), h = vWP.y;                          // the last wave runs up the sand and back
          diffuseColor.rgb *= mix(1., .62, 1. - smoothstep(sw, sw + .07, h)) * (1. - .3 * uWet);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.95, .97, .99), close * (1. - smoothstep(0., .013, abs(h - sw))) * smoothstep(.38, .6, grain(vec3(vWP.xz * 12., uT * .3))) * .85); }`)
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .35, 1. - smoothstep(.02, .08, vWP.y));");
    });
    // leaves: lit as the round mass they belong to, with some of the light coming through them, and stirred by the wind
    const leafy = airy(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .62, vertexColors: true, side: THREE.DoubleSide, clippingPlanes: kit.water }), function leaves(sh) {
      sh.uniforms.uT = UG.uT; sh.uniforms.uWind = UG.uWind; sh.uniforms.uDay = UG.uDay;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uT, uWind; attribute float aS;")
        .replace("#include <begin_vertex>", `#include <begin_vertex>
        { vec4 at = instanceMatrix[3]; float g = sin(uT * .9 + at.x * .5 + at.z * .3) + .5 * sin(uT * 2.3 + at.x * 2. + position.x * 3.) + .3 * sin(uT * 4.1 + position.z * 9.);
          transformed.x += aS * uWind * .022 * g; transformed.y += aS * uWind * .012 * sin(uT * 2.9 + position.x * 7. + at.z); }`);
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uDay;")
        .replace("#include <normal_fragment_begin>", "float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * .10 * uDay;");
    });

    // loose triangles, gathered: positions, normals, colours, and how far the wind moves each corner
    const Bag = () => { const P = [], N = [], C = [], S = [];
      return { P, tri(a, b, c, n, ca, cb, cc, sa = 0, sb = sa, sc = sb) { P.push(...a, ...b, ...c); N.push(...n, ...n, ...n); C.push(...ca, ...cb, ...cc); S.push(sa, sb, sc); }, N, C, S,
        done() { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); g.setAttribute("aS", new THREE.Float32BufferAttribute(S, 1)); return g; } }; };
    const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); }, add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], times = (a, k) => a.map((x) => x * k);

    // a coconut palm: a leaning, ringed trunk and a crown of fronds, the young ones up, the old ones hanging and browned
    const palms = {};
    function palm(kind, full) {
      if (palms[kind + "" + full]) return palms[kind + "" + full];
      const R = rng(900 + kind * 77), b = Bag(), H = 1.7 + .5 * R(), bend = .35 + .5 * R(), at = (t) => [bend * t * t * .9 - .12 * bend * Math.sin(t * 3.14), H * t, .1 * Math.sin(t * 2.5 + kind)];
      const n = full ? 26 : 5, m = full ? 9 : 4, ring = (i) => { const t = i / n, c = at(t), r = (.052 - .022 * t + .035 * Math.exp(-t * 14)) * (full && i % 2 ? 1.07 : 1); return Array.from({ length: m + 1 }, (q, k) => { const a = k / m * 6.2832; return [add(c, [Math.cos(a) * r, 0, Math.sin(a) * r]), [Math.cos(a), .1, Math.sin(a)]]; }); };
      for (let i = 0; i < n; i++) { const p = ring(i), q = ring(i + 1), t = i / n, k = (i % 2 ? .82 : 1) * (.8 + .3 * R()), col = [.30 * k, .255 * k, .20 * k], s = t * t * .5, s1 = (t + 1 / n) ** 2 * .5;
        for (let j = 0; j < m; j++) { b.tri(p[j][0], q[j][0], p[j + 1][0], p[j][1], col, col, col, s, s1, s); b.tri(p[j + 1][0], q[j][0], q[j + 1][0], p[j + 1][1], col, col, col, s, s1, s1); } }
      const top = at(1), F = full ? 19 : 11;
      for (let f = 0; f < F; f++) {
        const age = f / (F - 1), az = f * 2.39996 + R() * .4, L = (.86 + .3 * R()) * (1 - .25 * Math.max(0, .25 - age) * 4), side = [-Math.sin(az), 0, Math.cos(az)];
        let el = 1.25 - 1.75 * age + (R() - .5) * .25, p = add(top, [0, .02, 0]); const N = full ? 24 : 6, ds = L / N, old = age > .86 ? 1 : 0, tint = .85 + .3 * R();
        const green = old ? [.36, .27, .12] : [.13 + .07 * age, .24 + .03 * age, .045], tipC = old ? [.42, .32, .17] : [.30, .36, .10];
        for (let i = 0; i < N; i++) {
          const t = (i + .5) / N; el -= (1.5 + 1.1 * t) * ds * (1 + .4 * age); const dir = [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)], q = add(p, dir, ds), upv = unit(cross(side, dir)), sw = .5 + 1.2 * t, sw1 = .5 + 1.2 * (t + 1 / N);
          const w = .010 * (1 - t) + .003, rc = [.30, .30, .12];
          b.tri(add(p, side, w), add(p, side, -w), q, upv, rc, rc, rc, sw, sw, sw1);
          const len = .30 * Math.pow(Math.sin(3.1416 * Math.min(1, .10 + .88 * t)), .7) * (full ? 1 : 1.05) + .02;
          for (const sg of [-1, 1]) {      // a leaflet each side: out and forward, then drooping at its end
            const droop = .25 + .5 * R() + .5 * age, out = unit(add(add(times(side, sg), dir, .5 + .5 * t), [0, -1, 0], droop * .45)), mid = add(p, out, len * .55), end = add(mid, unit(add(out, [0, -1, 0], droop * .8)), len * .45), wd = full ? .011 : ds * .42;
            const nn = unit(add(add(times(upv, 1), times(side, sg), .35), [0, .5, 0])), k = tint * (.82 + .36 * R()), c0 = times(green, k * .8), c1 = times(green, k * 1.1), c2 = times(tipC, k);
            b.tri(add(p, dir, -wd), add(p, dir, wd), add(mid, dir, -wd * .8), nn, c0, c0, c1, sw, sw, sw + .15); b.tri(add(mid, dir, -wd * .8), add(p, dir, wd), add(mid, dir, wd * .8), nn, c1, c0, c1, sw + .15, sw, sw + .15);
            b.tri(add(mid, dir, -wd * .8), add(mid, dir, wd * .8), end, nn, c1, c1, c2, sw + .15, sw + .15, sw + .3);
          }
          p = q;
        }
      }
      if (full) for (let i = 0; i < 7; i++) { const g = new THREE.IcosahedronGeometry(.034, 1), q = g.getAttribute("position"), a = i * 2.4, c = add(top, [Math.cos(a) * .055, -.05 - .02 * (i % 3), Math.sin(a) * .055]), col = i % 3 ? [.26, .25, .07] : [.30, .18, .07];
        for (let j = 0; j < q.count; j += 3) { const v = [0, 1, 2].map((k) => [q.getX(j + k), q.getY(j + k), q.getZ(j + k)]); b.tri(add(c, v[0]), add(c, v[1]), add(c, v[2]), unit(v[0]), col, col, col, .5); } }
      return (palms[kind + "" + full] = b.done());
    }
    // a bough of a broad-leaved shore tree: leaves over a dark, round heart
    const boughs = {};
    function bough(kind, full) {
      if (boughs[kind + "" + full]) return boughs[kind + "" + full];
      const R = rng(300 + kind * 13), b = Bag(), heart = new THREE.IcosahedronGeometry(1, 1), q = heart.getAttribute("position");
      for (let j = 0; j < q.count; j += 3) { const v = [0, 1, 2].map((k) => times([q.getX(j + k), q.getY(j + k) * .72, q.getZ(j + k)], .37)), c = (p) => times([.045, .085, .025], .7 + .8 * (p[1] + .27)); b.tri(...v, unit(v[0]), c(v[0]), c(v[1]), c(v[2]), .2); }
      for (let i = 0, N = full ? (kit.small ? 170 : 290) : 34; i < N; i++) {
        const y = 1 - 1.55 * (i + .5) / N, a = i * 2.39996, r = Math.sqrt(Math.max(0, 1 - y * y)), d = [Math.cos(a) * r, y, Math.sin(a) * r], out = .37 + .13 * R(), c = [d[0] * out, d[1] * out * .74, d[2] * out], L = (full ? (kit.small ? .08 : .062) : .19) * (.7 + .6 * R());
        const face = unit(add(d, [R() - .5, R() - .1, R() - .5], .9)), along = unit(cross(face, [R() - .5, R() - .5, R() - .5])), across = cross(face, along), W = L * .42;
        const lit = (.55 + .5 * (y + .55) / 1.55) * (.75 + .5 * R()), g = times(R() < .08 ? [.33, .30, .07] : [.12 + .05 * R(), .225 + .04 * R(), .05], lit), g1 = times(g, 1.3);
        const A = add(c, along, -L), B = add(c, across, W), C = add(add(c, along, L), d, -L * .3), D = add(c, across, -W), n = unit(add(d, face, .45));
        b.tri(A, B, D, n, g, g, g, .4, .7, .7); b.tri(B, C, D, n, g, g1, g, .7, 1, .7);
      }
      heart.dispose(); return (boughs[kind + "" + full] = b.done());
    }
    let tuftG = null;
    function tuft() {
      if (tuftG) return tuftG; const R = rng(8), b = Bag();
      for (let i = 0; i < 22; i++) { const a = i * 2.4, l = .10 + .13 * R(), o = [Math.cos(a) * .03 * R(), 0, Math.sin(a) * .03 * R()], lean = [Math.cos(a) * l * (.3 + .5 * R()), l, Math.sin(a) * l * (.3 + .5 * R())], s = [-Math.sin(a) * .005, 0, Math.cos(a) * .005], g = times([.24, .27, .10], .7 + .6 * R());
        b.tri(add(o, s), add(o, s, -1), add(o, lean), unit([Math.cos(a) * .4, 1, Math.sin(a) * .4]), times(g, .6), times(g, .6), g, 0, 0, .5); }
      return (tuftG = b.done());
    }

    // four stones, weathered as the shards at home are, each kept in a plain and a full version; every rock here is one of them, stretched, turned and sunk
    const stones = {};
    const stoneOf = (k, full) => stones[k + "" + full] || (stones[k + "" + full] = kit.boulder(1, 1, 1, 61 + k * 9, .55 + .12 * (k % 3), full ? (kit.small ? 9 : 13) : 4));

    // the ground inland, over the sea floor's own shore
    const height = (o, x, z) => { const d = -shore(o, x, z); if (d <= 0) return .3 * d - .5 * ss(1, 4, -d);
      const n = vn(x * .55 + o.seed, z * .55) * .65 + vn(x * 1.7, z * 1.7 + o.seed) * .35;
      return .15 * Math.min(d, 1.4) + .12 * ss(.7, 1.6, d) + o.top * ss(.8, o.r * .95, d) * (.62 + .7 * n) + (n - .5) * .10 * ss(.2, 1.2, d); };

    function island(o, full) {
      const G = new THREE.Group(); G.position.set(o.x, 0, -o.z); G.name = o.name;
      const R = rng(o.seed), Y = (x, z) => height(o, x + o.x, z + o.z);
      // ground
      { const rings = full ? 64 : 14, spokes = full ? 150 : 30, P = [], C = [], I = [];
        for (let i = 0; i <= rings; i++) for (let j = 0; j <= spokes; j++) {
          const an = j / spokes * 6.28319, r = i / rings, a = Math.cos(an) * r, b = Math.sin(an) * r, k = o.r * (1 + bays(Math.atan2(b, a + 1e-4), o.ph)) + .5;
          const A = a * k * o.long, B = b * k, x = o.c * A - o.s * B, z = o.s * A + o.c * B, y = Y(x, z), d = -shore(o, x + o.x, z + o.z);
          const grow = ss(.9, 1.9, d + .8 * (vn(x * 1.9, z * 1.9 + 3) - .5)) * (o.trees || o.top > .4 ? 1 : .25), sand = [.80, .70, .56], soil = [.17, .20, .075], w = .85 + .3 * vn(x * 3, z * 3);
          P.push(x, y, -z); for (let q = 0; q < 3; q++) C.push((sand[q] + (soil[q] - sand[q]) * grow) * w);
          if (i < rings && j < spokes) { const p = i * (spokes + 1) + j, q = p + spokes + 1; I.push(p, q, p + 1, q, q + 1, p + 1); }
        }
        const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals();
        const m = new THREE.Mesh(g, land); m.receiveShadow = true; m.castShadow = full; G.add(m); }
      // rocks: one mesh, darkened where they meet the ground and each other
      const rocks = o.rocks.map(([x, z, w, h, d, t, k, sunk]) => ({ x, z, w, h, d, k, c: Math.cos(t), s: Math.sin(t), y: (sunk < 0 ? -sunk : Y(x, z) - sunk) + h * .62 }));
      if (full) for (let i = 0, n = 9 + 3 * o.rocks.length; i < n; i++) {      // and smaller ones about their feet and along the shore
        const by = i % 3 ? o.rocks[i % o.rocks.length] : null, a = R() * 6.28, q = by ? by[2] * (1 + .5 * R()) : 0, e = (o.r - .3 + .5 * R()) , x = by ? by[0] + Math.cos(a) * q : (o.c * Math.cos(a) * o.long - o.s * Math.sin(a)) * e, z = by ? by[1] + Math.sin(a) * q : (o.s * Math.cos(a) * o.long + o.c * Math.sin(a)) * e, w = .07 + .26 * R() * R();
        rocks.push({ x, z, w, h: w * (.6 + .4 * R()), d: w * (.7 + .5 * R()), k: i % 4, c: Math.cos(a * 3), s: Math.sin(a * 3), y: Y(x, z) + w * .15, small: true }); }
      { let total = 0; const src = rocks.map((q) => { const g = stoneOf(q.k, full && !q.small); total += g.getAttribute("position").count; return g; });
        const P = new Float32Array(total * 3), N = new Float32Array(total * 3), C = new Float32Array(total * 3), big = rocks.filter((q) => !q.small); let at = 0;
        rocks.forEach((q, i) => { const p = src[i].getAttribute("position"), n = src[i].getAttribute("normal"), tint = .9 + .18 * hash(i, o.seed);
          for (let j = 0; j < p.count; j++, at += 3) {
            const a = p.getX(j) * q.w, y = p.getY(j) * q.h, b = p.getZ(j) * q.d, x = q.x + q.c * a - q.s * b, z = q.z + q.s * a + q.c * b, Yw = q.y + y;
            let na = n.getX(j) / q.w, ny = n.getY(j) / q.h, nb = n.getZ(j) / q.d; const l = Math.hypot(na, ny, nb) || 1; na /= l; ny /= l; nb /= l;
            P[at] = x; P[at + 1] = Yw; P[at + 2] = -z; N[at] = q.c * na - q.s * nb; N[at + 1] = ny; N[at + 2] = -(q.s * na + q.c * nb);
            let ao = 1 - .4 * Math.max(0, -ny); if (full) { ao *= .6 + .4 * ss(-.05, .55, Yw - Y(x, z)); for (const e of big) if (e !== q) { const u = x - e.x, v = z - e.z, f = Math.hypot((e.c * u + e.s * v) / e.w, (Yw - e.y) / e.h, (e.c * v - e.s * u) / e.d); ao *= .5 + .5 * ss(.92, 1.35, f); } }
            C[at] = C[at + 1] = C[at + 2] = ao * tint;
          } });
        for (let j = 0; j < total * 3; j += 9) for (const A of [P, N, C]) for (let q = 0; q < 3; q++) { const t = A[j + 3 + q]; A[j + 3 + q] = A[j + 6 + q]; A[j + 6 + q] = t; }      // z was turned round: so is each triangle
        const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 3)); g.setAttribute("color", new THREE.BufferAttribute(C, 3));
        const m = new THREE.Mesh(g, rock); m.castShadow = m.receiveShadow = full; G.add(m); }
      const inRock = (x, z, room) => o.rocks.some((q) => Math.hypot(x - q[0], z - q[1]) < Math.max(q[2], q[4]) * room);
      const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(), tone = new THREE.Color();
      const put = (geo, spots) => { if (!spots.length) return; const m = new THREE.InstancedMesh(geo, leafy, spots.length);
        spots.forEach(([x, y, z, k, turn, tilt = 0, shade = 1, flat = 1], i) => { E.set(tilt, turn, tilt * .6, "YXZ"); m.setMatrixAt(i, M.compose(V.set(x, y, -z), Q.setFromEuler(E), S.set(k, k * flat, k))); m.setColorAt(i, tone.setRGB(shade, shade * (.96 + .08 * hash(i, 2)), shade)); });
        m.castShadow = m.receiveShadow = full; m.frustumCulled = true; m.computeBoundingSphere(); G.add(m); };
      const spot = (reach, room, min = 0) => { for (let t = 0; t < 60; t++) { const a = R() * 6.2832, r = Math.sqrt(min + R() * (1 - min)) * reach * o.r, A = Math.cos(a) * r * o.long, B = Math.sin(a) * r, x = o.c * A - o.s * B, z = o.s * A + o.c * B; if (!inRock(x, z, room)) return [x, z]; } return null; };
      // palms, in three shapes, standing apart from each other
      { const by = [[], [], []], stood = [];
        for (let i = 0; i < o.palms; i++) for (let t = 0; t < 12; t++) { const p = spot(o.reach, 1.05, o.trees > 12 ? .55 : 0); if (!p || stood.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < .75)) continue; stood.push(p);
          by[i % 3].push([p[0], Y(...p) - .04, p[1], .85 + .45 * R(), R() * 6.28, (R() - .5) * .16, .85 + .3 * R()]); break; }
        by.forEach((l, k) => put(palm(k, full), l)); }
      // shore trees: each a dome of boughs, the taller further in; and low scrub where the grass begins
      { const by = [[], []], trees = []; for (let i = 0; i < o.trees; i++) { const p = spot(.72, .95); if (p) trees.push([...p, .55 + .55 * R()]); }
        for (const [x, z, k] of trees) { const y0 = Y(x, z), shade = .8 + .4 * R(); for (let j = 0, n = full ? 8 : 4; j < n; j++) { const a = j * 2.4 + x, r = j ? k * (.34 + .32 * R()) : 0; by[j % 2].push([x + Math.cos(a) * r, y0 + k * (j ? .42 + .4 * R() : 1.02), z + Math.sin(a) * r, k * (1.02 + .3 * R()), R() * 6.28, 0, shade]); } }
        for (let i = 0, n = full && o.top > .4 ? 16 + o.trees : 0; i < n; i++) { const p = spot(.8, .9, .3); if (p) by[i % 2].push([p[0], Y(...p) + .05, p[1], .28 + .35 * R(), R() * 6.28, 0, .85 + .4 * R(), .7]); }
        by.forEach((l, k) => put(bough(k, full), l)); }
      if (full) { const l = []; for (let i = 0; i < 150; i++) { const p = spot(.86, .9, .15); if (p) l.push([p[0], Y(...p) - .01, p[1], .7 + .9 * R(), R() * 6.28, 0, .8 + .5 * R()]); } put(tuft(), l); }
      return G;
    }
    return { UF, island, warm: (k) => stoneOf(k, true) };      // warm: the four full stones take a moment to make, so they are made one by one before anyone sets off
  }
})();
