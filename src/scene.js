/* Nuclear power plant explainer: scene engine.
 * Every frame is a pure function of time t. No DOM access except makeCanvas().
 * Sentence times come from assets/audio/voice_alignment.json (see scripts/align_voice.py). */
function createScene(env) {
  const T = env.THREE, ALIGN = env.ALIGN;
  // ---------------------------------------------------------------- timing
  const INTRO = 0, TAIL = 2.5; // voice starts at 0:00 (no silent intro)
  const S = ALIGN.sentences.map(s => ({ a: s.t0 + INTRO, b: s.t1 + INTRO }));
  const T_END = ALIGN.length + INTRO + TAIL;
  const st = i => S[i].a, en = i => S[i].b, du = i => S[i].b - S[i].a;
  const at = (i, f) => S[i].a + du(i) * f;
  const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
  const sm = x => { x = clamp(x); return x * x * (3 - 2 * x); };
  const ramp = (t, a, b) => sm((t - a) / (b - a));
  const lerp = (a, b, k) => a + (b - a) * k;
  const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const bump = (t, c, w) => Math.exp(-Math.pow((t - c) / w, 2));
  const M0 = [0, 100, 0]; // micro (atom) lab centre

  // uniform Catmull-Rom on arrays (matches THREE.CatmullRomCurve3 'catmullrom', tension .5)
  function cr(pts, u, closed) {
    const n = pts.length; let f, i, k, p0, p1, p2, p3;
    if (closed) { f = (u - Math.floor(u)) * n; i = Math.floor(f); k = f - i;
      p0 = pts[(i + n - 1) % n]; p1 = pts[i % n]; p2 = pts[(i + 1) % n]; p3 = pts[(i + 2) % n];
    } else { f = clamp(u) * (n - 1); i = Math.min(Math.floor(f), n - 2); k = f - i;
      p1 = pts[i]; p2 = pts[i + 1];
      p0 = i > 0 ? pts[i - 1] : [2 * p1[0] - p2[0], 2 * p1[1] - p2[1], 2 * p1[2] - p2[2]];
      p3 = i < n - 2 ? pts[i + 2] : [2 * p2[0] - p1[0], 2 * p2[1] - p1[1], 2 * p2[2] - p1[2]]; }
    const o = [0, 0, 0], k2 = k * k, k3 = k2 * k;
    for (let c = 0; c < 3; c++) o[c] = 0.5 * ((2 * p1[c]) + (-p0[c] + p2[c]) * k + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * k2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * k3);
    return o;
  }
  function makeAccum(fn, dt = 1 / 30) {
    const N = Math.ceil(T_END / dt) + 2, a = new Float32Array(N); let s = 0;
    for (let i = 1; i < N; i++) { s += fn(i * dt) * dt; a[i] = s; }
    return t => { const f = clamp(t / dt, 0, N - 2), i = Math.floor(f); return a[i] + (a[i + 1] - a[i]) * (f - i); };
  }

  // ---------------------------------------------------------------- basics
  const scene = new T.Scene();
  scene.fog = new T.FogExp2(0xc4d9ee, 0.0011);
  const camera = new T.PerspectiveCamera(46, 9 / 16, 0.3, 3000);
  const U = { uScale: { value: 1000 } };
  const upd = [];
  const M = (c, r = .55, m = .1, o) => new T.MeshStandardMaterial(Object.assign({ color: c, roughness: r, metalness: m, envMapIntensity: .5 }, o || {}));
  const GL = (c, op, o) => M(c, .2, .1, Object.assign({ transparent: true, opacity: op, depthWrite: false }, o || {}));
  function mesh(g, m, x, y, z, parent) { const o = new T.Mesh(g, m); o.position.set(x || 0, y || 0, z || 0); (parent || scene).add(o); return o; }
  function box(w, h, d, m, x, y, z, parent) { return mesh(new T.BoxGeometry(w, h, d), m, x, y, z, parent); }
  function cyl(rt, rb, h, m, x, y, z, parent, seg) { return mesh(new T.CylinderGeometry(rt, rb, h, seg || 32), m, x, y, z, parent); }
  function cylX(r, len, m, x, y, z, parent, seg) { const o = cyl(r, r, len, m, x, y, z, parent, seg); o.rotation.z = Math.PI / 2; return o; }
  function group(x, y, z, parent) { const g = new T.Group(); g.position.set(x || 0, y || 0, z || 0); (parent || scene).add(g); return g; }
  function pipe(pts, r, m, parent, seg) {
    const c = new T.CatmullRomCurve3(pts.map(p => new T.Vector3(p[0], p[1], p[2])), false, 'catmullrom', 0.5);
    return mesh(new T.TubeGeometry(c, seg || Math.max(12, pts.length * 10), r, 10, false), m, 0, 0, 0, parent);
  }
  const _o = new T.Object3D(), _c = new T.Color();
  function setI(m, i, x, y, z, sx, sy, sz, rx, ry, rz) {
    _o.position.set(x, y, z); _o.rotation.set(rx || 0, ry || 0, rz || 0); _o.scale.set(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz);
    _o.updateMatrix(); m.setMatrixAt(i, _o.matrix);
  }
  function setC(m, i, r, g, b) { _c.setRGB(r, g, b); m.setColorAt(i, _c); }
  function inst(g, m, n, parent) { const o = new T.InstancedMesh(g, m, n); (parent || scene).add(o); return o; }
  const setRGB = (col, c) => col.setRGB(c[0], c[1], c[2]);
  const mix3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
  const COLD = [.25, .6, 1], HOT = [1, .32, .08], WHITE = [.95, .97, 1], GOLD = [1, .85, .35];
  const tcol = k => mix3(COLD, HOT, clamp(k));

  // world-size point sprites (particles)
  const VS = 'attribute vec3 aColor;attribute float aSize;attribute float aAlpha;varying vec3 vC;varying float vA;uniform float uScale;' +
    'void main(){vC=aColor;vA=aAlpha;vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;gl_PointSize=aSize*uScale/max(0.1,-mv.z);}';
  const FS = 'varying vec3 vC;varying float vA;void main(){float d=length(gl_PointCoord-.5);float a=smoothstep(.5,.05,d)*vA;if(a<.003)discard;gl_FragColor=vec4(vC,a);}';
  function pts(n, additive, parent, order) {
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), siz = new Float32Array(n), alp = new Float32Array(n);
    const g = new T.BufferGeometry();
    const A = { p: new T.BufferAttribute(pos, 3), c: new T.BufferAttribute(col, 3), s: new T.BufferAttribute(siz, 1), a: new T.BufferAttribute(alp, 1) };
    g.setAttribute('position', A.p); g.setAttribute('aColor', A.c); g.setAttribute('aSize', A.s); g.setAttribute('aAlpha', A.a);
    const m = new T.ShaderMaterial({ uniforms: U, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: additive ? T.AdditiveBlending : T.NormalBlending });
    const o = new T.Points(g, m); o.frustumCulled = false; o.renderOrder = order || 5; (parent || scene).add(o);
    return { o, pos, col, siz, alp, flush() { A.p.needsUpdate = true; A.c.needsUpdate = true; A.s.needsUpdate = true; A.a.needsUpdate = true; } };
  }
  // particles flowing along a path (pure function of t)
  function flow(path, closed, n, speed, additive, size, colFn, visFn, jit, parent) {
    const P = pts(n, additive, parent);
    upd.push(t => {
      const v = visFn(t); P.o.visible = v > 0.003; if (!P.o.visible) return;
      for (let i = 0; i < n; i++) {
        const u = ((i / n) + t * speed) % 1, p = cr(path, u, closed), j = jit || .25;
        P.pos[i * 3] = p[0] + (hash(i * 3.1) - .5) * j; P.pos[i * 3 + 1] = p[1] + (hash(i * 5.7) - .5) * j; P.pos[i * 3 + 2] = p[2] + (hash(i * 7.3) - .5) * j;
        const c = colFn(u, i); P.col[i * 3] = c[0]; P.col[i * 3 + 1] = c[1]; P.col[i * 3 + 2] = c[2];
        P.siz[i] = size * (.7 + .6 * hash(i * 1.9)); P.alp[i] = v * .9;
      }
      P.flush();
    });
    return P;
  }

  // ---------------------------------------------------------------- sky, light, ground
  const SKYFS = 'varying vec3 vP;void main(){vec3 d=normalize(vP);float h=d.y;vec3 top=vec3(.10,.33,.78),hor=vec3(.86,.92,1.);vec3 c=mix(hor,top,pow(clamp(h,0.,1.),.45));' +
    'vec3 sd=normalize(vec3(-.5,.62,.45));float sdt=max(dot(d,sd),0.);c+=vec3(1.,.82,.55)*(pow(sdt,6.)*.22+pow(sdt,300.)*3.);' +
    'c=mix(c,vec3(.36,.45,.30),smoothstep(0.,-.25,h));gl_FragColor=vec4(c,1.);}';
  const SKYVS = 'varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
  const skyMat = () => new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: {}, vertexShader: SKYVS, fragmentShader: SKYFS });
  const sky = mesh(new T.SphereGeometry(1500, 32, 16), skyMat());
  sky.renderOrder = -10;
  if (env.renderer && T.PMREMGenerator) {
    const es = new T.Scene(); es.add(new T.Mesh(new T.SphereGeometry(500, 32, 16), skyMat()));
    const pm = new T.PMREMGenerator(env.renderer); scene.environment = pm.fromScene(es, 0.03).texture; pm.dispose();
  }
  scene.add(new T.HemisphereLight(0xcfe2ff, 0x58683f, 0.32));
  const sun = new T.DirectionalLight(0xffe2b0, 1.65); sun.position.set(-70, 110, 60); sun.target.position.set(30, 0, -10);
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -100, right: 100, top: 90, bottom: -90, near: 10, far: 400 }); sun.shadow.bias = -0.0004;
  scene.add(sun); scene.add(sun.target);
  const inLight = new T.PointLight(0xffffff, 0.7, 48); inLight.position.set(0, 14, 4); scene.add(inLight);
  const hallLight = new T.PointLight(0xfff4e0, 0.6, 50); hallLight.position.set(38, 10, 2); scene.add(hallLight);

  function fieldTex() {
    const c = env.makeCanvas(1024, 1024), x = c.getContext('2d'); x.fillStyle = '#5d8a45'; x.fillRect(0, 0, 1024, 1024);
    const pal = ['#6c9a4c', '#7aa653', '#8fae56', '#b2b060', '#a3955a', '#557f3e', '#4f7a3c', '#c0b66c'];
    for (let gy = 0; gy < 8; gy++) for (let gx = 0; gx < 8; gx++) { const h = hash(gx * 13 + gy * 7.7); x.fillStyle = pal[(h * 8) | 0]; x.fillRect(gx * 128 + 4, gy * 128 + 4, 120, 118);
      x.strokeStyle = 'rgba(40,60,30,.25)'; x.lineWidth = 1; for (let k = 0; k < 14; k++) { x.beginPath(); if (h > .5) { x.moveTo(gx * 128, gy * 128 + k * 9); x.lineTo(gx * 128 + 120, gy * 128 + k * 9); } else { x.moveTo(gx * 128 + k * 9, gy * 128); x.lineTo(gx * 128 + k * 9, gy * 128 + 118); } x.stroke(); } }
    for (let i = 0; i < 9000; i++) { const g = 90 + hash(i) * 90; x.fillStyle = 'rgba(' + (g * .6 | 0) + ',' + (g | 0) + ',' + (g * .4 | 0) + ',.18)'; x.fillRect(hash(i + .3) * 1024, hash(i + .7) * 1024, 3, 3); }
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(16, 16); if (t.anisotropy !== undefined) t.anisotropy = 8; return t;
  }
  function concreteTex(rx, ry, tone) {
    const c = env.makeCanvas(512, 512), x = c.getContext('2d'); x.fillStyle = tone; x.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 7000; i++) { const g = 130 + hash(i) * 110 | 0; x.fillStyle = 'rgba(' + g + ',' + g + ',' + (g - 6) + ',.22)'; x.fillRect(hash(i + .3) * 512, hash(i + .7) * 512, 2 + hash(i * 3) * 3, 2); }
    x.strokeStyle = 'rgba(70,72,74,.55)'; x.lineWidth = 2; for (let k = 0; k < 4; k++) { x.beginPath(); x.moveTo(0, k * 128 + 1); x.lineTo(512, k * 128 + 1); x.stroke(); }
    x.strokeStyle = 'rgba(70,72,74,.3)'; for (let k = 0; k < 8; k++) { x.beginPath(); x.moveTo(k * 64 + (k % 2 ? 32 : 0), 0); x.lineTo(k * 64 + (k % 2 ? 32 : 0), 512); x.stroke(); }
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx, ry); return t;
  }
  const ground = mesh(new T.PlaneGeometry(2600, 2600), M(0xb8c0b0, 1, 0, { map: fieldTex(), envMapIntensity: .08 }), 30, -0.1, 0);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
  for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2 + hash(i) * .2, r = 760 + hash(i * 3) * 300, hw = 120 + hash(i * 5) * 150, hh = 40 + hash(i * 7) * 85;
    const h = mesh(new T.SphereGeometry(1, 20, 12), M(new T.Color().setHSL(.28 + hash(i) * .06, .28, .30 + hash(i * 9) * .08), 1, 0, { envMapIntensity: .2 }), 30 + Math.cos(a) * r, -hh * .15, Math.sin(a) * r); h.scale.set(hw, hh, hw * .8); }
  const cloudM = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .75, fog: false, depthWrite: false });
  const clouds = inst(new T.SphereGeometry(1, 12, 8), cloudM, 150); let cn = 0;
  for (let k = 0; k < 14; k++) { const cx = (hash(k * 2.1) - .5) * 1500, cz = (hash(k * 3.3) - .5) * 1500, cy = 230 + hash(k * 4.7) * 140;
    for (let j = 0; j < 10; j++) setI(clouds, cn++, cx + (hash(k * 10 + j) - .5) * 120, cy + (hash(k * 11 + j) - .5) * 14, cz + (hash(k * 12 + j) - .5) * 60, 40 + hash(k * 13 + j) * 40, 9 + hash(k * 14 + j) * 8, 26 + hash(k * 15 + j) * 20); }
  while (cn < 150) setI(clouds, cn++, 0, -999, 0, 0, 0, 0);
  const lake = mesh(new T.PlaneGeometry(900, 300), M(0x2f77a8, .15, .2), 20, -0.02, 230); lake.rotation.x = -Math.PI / 2;
  const slabM = M(0xa8abad, .85, .05);
  const slab = box(136, .3, 74, slabM, 12, 0, -17); slab.receiveShadow = true; slab.position.y = -0.02;
  const road = M(0x34373b, .9, 0);
  box(260, .06, 6, road, 60, .16, 22); box(6, .06, 90, road, -58, .16, -12); box(150, .06, 5, road, 150, .06, 12);
  // props: storage tanks, side buildings
  [[-24, -32], [-24, -40], [70, -32]].forEach((p, i) => { const g = group(p[0], 0, p[1]); cyl(3.2, 3.2, 6, M(0xdfe3e6, .5, .3), 0, 3, 0, g, 24); cyl(3.3, 3.3, .3, M(0xb44, .6, .2), 0, 6.1, 0, g, 24); });
  [[-22, 8, 8, 5, 12], [72, -2, 7, 5, 8], [66, 10, 10, 5, 6]].forEach(b => { const o = box(b[2], b[4], b[3], M(0xe9ecee, .7, .05), b[0], b[4] / 2, b[1]); o.castShadow = true; });
  // unit 2 (exterior only), vent stack, switch tanks: gives the site its real scale
  const U2 = group(-36, 0, -14), cTex = concreteTex(10, 2, '#cfd0d0'), u2M = M(0xdadbdb, .9, 0, { map: cTex, bumpMap: cTex, bumpScale: .6 });
  cyl(13, 13, 20, u2M, 0, 10, 0, U2, 64).castShadow = true; mesh(new T.SphereGeometry(13, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2), u2M, 0, 20, 0, U2).scale.y = .6;
  box(22, 14, 16, M(0xc9cdd0, .8, .1), 22, 7, 4, U2).castShadow = true; box(14, 9, 12, M(0xd5d8da, .8, .1), -2, 4.5, 18, U2).castShadow = true;
  const ventG = group(-12, 0, 16); for (let k = 0; k < 8; k++) cyl(1.5 - k * .05, 1.55 - k * .05, 7.5, M(k % 2 ? 0xf2f2f0 : 0xc8352b, .6, .1), 0, 3.75 + k * 7.5, 0, ventG, 20).castShadow = true;
  [[100, -24], [110, -24], [100, -34], [110, -34]].forEach(q => { const b = group(q[0], 0, q[1]); cyl(3, 3, 6, M(0xe4e6e8, .45, .4), 0, 3, 0, b, 24); mesh(new T.SphereGeometry(3, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), M(0xe4e6e8, .45, .4), 0, 6, 0, b).scale.y = .4; });
  // trees (instanced)
  const trees = []; for (let i = 0; i < 900 && trees.length < 520; i++) {
    const x = -260 + hash(i * 1.3) * 560, z = -260 + hash(i * 2.9) * 420;
    if (x > -32 && x < 82 && z > -60 && z < 28) continue; if (x > 98 && x < 168 && z > -40 && z < 28) continue; if (z > 14 && z < 30) continue; if (z > 70) continue; trees.push([x, z, .8 + hash(i * 4.1) * 1.1]);
  }
  const trunkM = M(0x5b4631, 1, 0), leafM = M(0x2f6b2f, .95, 0);
  const tT = inst(new T.CylinderGeometry(.3, .4, 2, 6), trunkM, trees.length), tL = inst(new T.ConeGeometry(2, 6, 8), leafM, trees.length), tB = inst(new T.IcosahedronGeometry(2.4, 1), leafM, trees.length);
  trees.forEach((p, i) => { const dec = hash(i * 6.7) > .55; setI(tT, i, p[0], p[2], p[1], p[2], p[2], p[2]); if (dec) { setI(tL, i, 0, -999, 0, 0, 0, 0); setI(tB, i, p[0], 3.6 * p[2], p[1], p[2], p[2] * .85, p[2]); } else { setI(tB, i, 0, -999, 0, 0, 0, 0); setI(tL, i, p[0], 2 + 3 * p[2], p[1], p[2], p[2], p[2]); } const cc = [.12 + hash(i) * .14, .34 + hash(i + 9) * .2, .12 + hash(i + 4) * .05]; setC(tL, i, cc[0], cc[1], cc[2]); setC(tB, i, cc[0] * 1.2 + .04, cc[1] * 1.1, cc[2]); });
  tL.instanceColor.needsUpdate = true; tB.instanceColor.needsUpdate = true; tB.castShadow = false; tL.castShadow = false;

  // ---------------------------------------------------------------- containment + reactor
  const RB = group(0, 0, 0);
  const cTex2 = concreteTex(10, 2, '#cfd0d0'), contM = M(0xe2e3e3, .88, 0, { map: cTex2, bumpMap: cTex2, bumpScale: .6, transparent: true, opacity: 1, emissive: 0x000000 });
  const contC = mesh(new T.CylinderGeometry(13, 13, 20, 64, 1, true), contM, 0, 10, 0, RB);
  const contD = mesh(new T.SphereGeometry(13, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2), contM, 0, 20, 0, RB); contD.scale.y = .6;
  const contS = mesh(new T.CircleGeometry(13, 48), contM, 0, 20, 0, RB); contS.visible = false;
  [5, 10, 15].forEach(y => { mesh(new T.TorusGeometry(13.04, .12, 8, 64), M(0xb8babb, .9, 0), 0, y, 0, RB).rotation.x = Math.PI / 2; });
  contC.castShadow = true; contD.castShadow = true;
  // vessel
  const RV = group(-4, 0, 0, RB), steel = M(0x8a929c, .35, .85), vesM = GL(0x9aa3ad, .3, { metalness: .6 });
  mesh(new T.CylinderGeometry(2.55, 2.55, 11, 48, 1, true), vesM, 0, 6.5, 0, RV);
  const head = mesh(new T.SphereGeometry(2.55, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2), vesM, 0, 12, 0, RV); head.scale.y = .72;
  const bot = mesh(new T.SphereGeometry(2.55, 40, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), vesM, 0, 1, 0, RV); bot.scale.y = .72;
  mesh(new T.TorusGeometry(2.62, .16, 10, 48), steel, 0, 12, 0, RV).rotation.x = Math.PI / 2;
  const coolM = GL(0x3f8fe0, .38, { emissive: 0x0a2a55, emissiveIntensity: .6 });
  mesh(new T.CylinderGeometry(2.4, 2.4, 10.6, 40), coolM, 0, 6.5, 0, RV);
  // fuel assemblies: 3x3 assemblies of 4x4 rods
  const fuelM = M(0xbfc3c8, .3, .9, { emissive: 0xff7a1a, emissiveIntensity: 0 });
  const fuel = inst(new T.CylinderGeometry(.07, .07, 5, 10), fuelM, 144, RV); let fi = 0;
  const frameM = GL(0x6f7b88, .35, { metalness: .8 });
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    box(.96, 5.1, .96, frameM, a * 1.05, 5, b * 1.05, RV);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) setI(fuel, fi++, a * 1.05 + (i - 1.5) * .24, 5, b * 1.05 + (j - 1.5) * .24, 1, 1, 1);
  }
  // control rods (36), move with insertion
  const ctrlM = M(0x23262c, .4, .7); const ctrl = inst(new T.CylinderGeometry(.045, .045, 5, 8), ctrlM, 36, RV);
  const spider = mesh(new T.CylinderGeometry(2.0, 2.0, .18, 32), M(0x30343b, .5, .7), 0, 15, 0, RV);
  const ctrlPos = []; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(q => ctrlPos.push([a * 1.05 + q[0] * .24, b * 1.05 + q[1] * .24]));
  const ctrlYb = t => lerp(8.0, 3.0, clamp(crIn(t)));
  // reactor power (0.12 idle -> 1 steady -> 1.7 runaway -> 0.8 controlled)
  function power(t) {
    const base = .12 + .88 * ramp(t, at(7, .5), en(9)), run = .7 * ramp(t, st(11), en(11)), calm = ramp(t, at(12, .25), at(12, .95));
    return lerp(base + run, .8, calm);
  }
  function crIn(t) { const a = ramp(t, at(12, .2), at(12, .95)) * .7; return t > en(12) ? a + .05 * Math.sin(t * .9) : a; }
  // neutron cloud inside vessel (activity follows power)
  const NN = 150, neu = pts(NN, true, RV, 6);
  // reactor nozzles + pipes
  const pipeM = GL(0x7d8791, .35, { metalness: .7 });
  const hotPath = [[-1.4, 10.5, 0], [1.2, 10.5, 0], [3.4, 6, 0], [3.8, 1.8, 0]];
  const coldPath = [[6.3, 1.8, 0], [7.2, .9, 1], [2, .9, 1.4], [-4, .9, 1.4], [-4, 1.4, .6]];
  pipe(hotPath, .55, pipeM, RB, 40); pipe(coldPath, .5, pipeM, RB, 40);
  // water filling the primary-loop pipes (hot leg tinted by reactor power, cold leg stays blue)
  const hotWM = M(0x3f8fe0, .12, 0, { transparent: true, opacity: .9, emissive: 0x0a2a55, emissiveIntensity: .6 });
  const coldWM = M(0x2f86e0, .12, 0, { transparent: true, opacity: .9, emissive: 0x0a2a66, emissiveIntensity: .6 });
  pipe(hotPath, .42, hotWM, RB, 40); pipe(coldPath, .38, coldWM, RB, 40);
  // steam generator
  const SG = group(5, 0, 0, RB), sgM = GL(0x8c96a1, .22, { metalness: .7 });
  cyl(2.0, 2.0, 11, sgM, 0, 6, 0, SG, 40);
  cyl(2.0, 3.0, 1.5, sgM, 0, 12.25, 0, SG, 40);
  cyl(3.0, 3.0, 4.2, sgM, 0, 15.1, 0, SG, 40);
  const sgTop = mesh(new T.SphereGeometry(3.0, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), sgM, 0, 17.2, 0, SG); sgTop.scale.y = .5;
  cyl(2.0, 2.0, .3, steel, 0, 1.2, 0, SG, 32);
  const tubeM = M(0xd9753a, .3, .8, { emissive: 0xff3a10, emissiveIntensity: .1 });
  [[.4, -.6], [.4, 0], [.4, .6], [.75, -.9], [.75, -.3], [.75, .3], [.75, .9], [1.1, -.5], [1.1, .5], [1.4, 0]].forEach(q => {
    const r = q[0], z = q[1], p = [[-r, 1.2, z], [-r, 9.5, z]];
    for (let k = 1; k < 8; k++) { const a = Math.PI - Math.PI * k / 8; p.push([Math.cos(a) * r, 9.5 + Math.sin(a) * (r * .9 + .2), z]); }
    p.push([r, 9.5, z], [r, 1.2, z]); pipe(p, .07, tubeM, SG, 70);
  });
  const secM = GL(0x3a8fd0, 0, { emissive: 0x0a3a66, emissiveIntensity: .5 }); cyl(1.95, 1.95, 9.5, secM, 0, 6.25, 0, SG, 32);
  const steamM = GL(0xffffff, 0, {}); cyl(2.9, 2.9, 5.4, steamM, 0, 14.2, 0, SG, 32);
  const bub = pts(240, true, SG, 6);
  const boil = t => ramp(t, at(19, .1), at(19, .9));
  // steam line to turbine, feedwater return
  const steamPath = [[5, 17.5, 0], [5, 19, 0], [8, 18.6, 0], [13.2, 17.5, 0], [19, 15, 0], [22, 9, 0], [23.5, 6, 0]];
  const feedPath = [[33, 1, 4], [20, 1, 4], [13.2, 1, 4], [9.4, 2, 3.2], [8.6, 6, 1.6], [8.2, 11, .6], [7, 11.2, .3]];
  pipe(steamPath, .5, pipeM, scene, 60); pipe(feedPath, .35, pipeM, scene, 60);
  pipe(feedPath, .26, M(0x3a9be8, .12, 0, { transparent: true, opacity: .9, emissive: 0x0a3a77, emissiveIntensity: .6 }), scene, 60);
  // emergency tanks
  const tankM = M(0x2b5fb0, .4, .5, { emissive: 0x2255ff, emissiveIntensity: 0 });
  const ecc = [[-9.5, 3, -7], [-1, 3, -9]]; ecc.forEach(p => { cyl(1.4, 1.4, 5, tankM, p[0], p[1], p[2], RB, 24); });
  pipe([[-9.5, 5.6, -7], [-8, 8, -4], [-6, 9.5, -2], [-5.9, 9.2, -1.5]], .22, pipeM, RB, 30);
  pipe([[-1, 5.6, -9], [-2.5, 8, -5], [-4, 9.8, -2.6], [-4.3, 9.7, -2.0]], .22, pipeM, RB, 30);
  // pellet demo (exploded view): hollow tube + pellets
  const PD = group(-4, 4.6, 7.6, RB);
  mesh(new T.CylinderGeometry(.34, .34, 3.4, 20, 1, true), GL(0xc9cdd2, .32, { metalness: .9 }), 0, 0, 0, PD);
  const pel = inst(new T.CylinderGeometry(.24, .24, .36, 16), M(0x2a2e33, .35, .4, { emissive: 0x112233 }), 8, PD);
  function pelletDemo(t) {
    const a = at(5, 0), s = ramp(t, st(5) - .4, st(5) + .5) * (1 - ramp(t, at(5, .62), at(5, .8)));
    PD.visible = s > .01; PD.scale.set(s, s, s);
    for (let i = 0; i < 8; i++) { const k = ramp(t, at(5, .12 + i * .035), at(5, .24 + i * .035)); setI(pel, i, 0, lerp(2.4, -1.45 + i * .39, k), 0, 1, 1, 1); }
    pel.instanceMatrix.needsUpdate = true;
  }

  // ---------------------------------------------------------------- turbine hall
  const HALL = group(0, 0, 0);
  const hallM = M(0xcfd4d8, .7, .2, { transparent: true, opacity: 1 });
  const hall = box(42, 12, 16, hallM, 38, 6, 0, HALL); hall.castShadow = true;
  box(42, .4, 16.4, M(0x5c6168, .8, .2), 38, 12.1, 0, HALL);
  const floorH = box(42, .2, 16, M(0x80858a, .9, 0), 38, .12, 0, HALL);
  const rotor = group(0, 6, 0), stat = group(0, 6, 0);
  const metal = M(0xc2c7cc, .3, .95), dark = M(0x3b4048, .45, .8);
  cylX(.55, 32, metal, 38, 0, 0, rotor);
  cylX(.62, .5, dark, 29.5, 0, 0, rotor); cylX(.62, .5, dark, 44, 0, 0, rotor);
  const stages = [[24.5, 1.1], [25.7, 1.25], [26.9, 1.4], [28.1, 1.55], [30.5, 1.9], [31.7, 2.1], [32.9, 2.3], [34.1, 2.5], [35.3, 2.7], [37.7, 2.7], [38.9, 2.5], [40.1, 2.3], [41.3, 2.1], [42.5, 1.9]];
  const blades = inst(new T.BoxGeometry(.1, .7, .26), M(0xe0e3e6, .25, .95), stages.length * 36, rotor); let bi = 0;
  stages.forEach(s => {
    cylX(s[1], .14, metal, s[0], 0, 0, rotor, 40);
    for (let k = 0; k < 36; k++) { const a = k / 36 * Math.PI * 2, r = s[1] + .28; setI(blades, bi++, s[0], Math.cos(a) * r, Math.sin(a) * r, 1, s[1] * .22, 1, a - Math.PI / 2 + Math.PI / 2, 0, 0.35); }
  });
  // bolts/marks so rotation is readable
  const marks = inst(new T.BoxGeometry(.5, .16, .16), M(0xd23b2a, .5, .3), 4, rotor); [0, 1, 2, 3].forEach(i => { const a = i * Math.PI / 2; setI(marks, i, 29.5 + (i % 2) * 14.5, Math.cos(a) * .7, Math.sin(a) * .7, 1, 1, 1); });
  const caseM = GL(0xa9b4bf, .16, { metalness: .7 });
  cylX(1.9, 5.8, caseM, 26.3, 0, 0, stat, 40); cylX(3.0, 6.4, caseM, 33.2, 0, 0, stat, 48); cylX(3.0, 6.4, caseM, 40, 0, 0, stat, 48);
  box(30, .8, 5, M(0x4b5058, .6, .4), 36, -4.1, 0, stat);       // pedestal
  // generator
  const genRot = group(0, 6, 0), genSt = group(0, 6, 0), genM = M(0x3d5a80, .35, .5, { clearcoat: 1 });
  cylX(1.3, 8, M(0x9aa1a8, .35, .9), 50, 0, 0, genRot, 40);
  const mag = inst(new T.BoxGeometry(7, .5, .5), M(0xffffff, .4, .3), 8, genRot);
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; setI(mag, i, 50, Math.cos(a) * 1.45, Math.sin(a) * 1.45, 1, 1, 1, a, 0, 0); setC(mag, i, i % 2 ? .1 : .85, i % 2 ? .35 : .1, i % 2 ? .9 : .1); }
  mag.instanceColor.needsUpdate = true;
  cylX(2.7, 8.6, GL(0x5a7aa6, .2, { clearcoat: 1 }), 50, 0, 0, genSt, 48);
  cylX(2.75, .6, genM, 45.6, 0, 0, genSt, 48); cylX(2.75, .6, genM, 54.4, 0, 0, genSt, 48);
  const coilM = M(0xc77a33, .35, .9, { emissive: 0xffb43a, emissiveIntensity: 0 });
  const coils = inst(new T.BoxGeometry(7.4, .5, .7), coilM, 12, genSt);
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; setI(coils, i, 50, Math.cos(a) * 2.15, Math.sin(a) * 2.15, 1, 1, 1, a, 0, 0); }
  // condenser + cooling water tubes
  const cond = group(35.5, 0, 0), condM = GL(0x9fb3c4, .25, { metalness: .6 });
  box(13, 2.6, 6.4, condM, 0, 1.6, 0, cond);
  const ctubes = inst(new T.CylinderGeometry(.07, .07, 12.6, 8), M(0x33b6e8, .3, .5, { emissive: 0x0a5a88, emissiveIntensity: .6 }), 40, cond);
  for (let i = 0; i < 40; i++) setI(ctubes, i, 0, 1.0 + (i % 5) * .38, -2.6 + Math.floor(i / 5) * .75, 1, 1, 1, 0, 0, Math.PI / 2);
  box(12.6, .5, 6, GL(0x2d7fd0, .6, { emissive: 0x0a3a66, emissiveIntensity: .5 }), 0, .75, 0, cond);
  // cooling towers (cut open to show water falling)
  const prof = []; for (let i = 0; i <= 24; i++) { const y = i / 24, r = 6.2 + 4.8 * Math.pow(1 - y, 2.2) + 1.0 * y * y; prof.push(new T.Vector2(r, y * 42)); }
  const tTex = concreteTex(12, 5, '#bdb8ae'), twrM = M(0xcdc8be, .92, 0, { side: T.DoubleSide, map: tTex, bumpMap: tTex, bumpScale: .5 });
  [30, 54].forEach(x => {
    const g = group(x, 0, -40);
    const tw = mesh(new T.LatheGeometry(prof, 64, .65, Math.PI * 2 - 1.3), twrM, 0, 0, 0, g); tw.castShadow = true;
    mesh(new T.TorusGeometry(11.2, .25, 8, 64), M(0x2f4f9a, .6, .1), 0, .6, 0, g).rotation.x = Math.PI / 2;
    mesh(new T.TorusGeometry(7.3, .3, 8, 64), M(0xb02a2a, .6, .1), 0, 41.6, 0, g).rotation.x = Math.PI / 2;
    mesh(new T.RingGeometry(0.5, 11, 40), GL(0x2a79b8, .85), 0, .5, 0, g).rotation.x = -Math.PI / 2;
  });
  // droplets inside tower 1 (cooling), plumes above both
  const drop = pts(220, true, scene, 6);
  const plume = [pts(200, false, scene, 7), pts(200, false, scene, 7)];
  // cooling water loop: condenser -> tower -> back
  const coolPath = [[30, 1.8, -3.4], [30, 1.2, -18], [30, 2, -30], [30, 9, -38], [26, 3, -34], [26, 1, -26], [38, 1, -12], [38, 1.8, -3.4]];
  const coolPipeM = GL(0x3a7fb5, .45, { metalness: .5 });
  pipe(coolPath.slice(0, 4), .55, coolPipeM, scene, 50); pipe([[38, 1.8, -3.4], [38, 1, -12], [26, 1, -26], [26, 3, -34]], .55, coolPipeM, scene, 50);

  // ---------------------------------------------------------------- transformer, grid, town
  const TR = group(64, 0, 0), trM = M(0x5d7a68, .45, .55);
  box(5, 5, 3.4, trM, 0, 3.1, 0, TR).castShadow = true;
  const fins = inst(new T.BoxGeometry(.12, 4, 2.6), M(0x4e6858, .5, .5), 24, TR); for (let i = 0; i < 12; i++) { setI(fins, i, -3 + i * .08, 3.1, 0, 1, 1, 1); setI(fins, 12 + i, 3 + i * .08, 3.1, 0, 1, 1, 1); }
  for (let k = -1; k <= 1; k++) { for (let j = 0; j < 6; j++) cyl(.33 - j * .01, .33 - j * .01, .4, M(0xf0ece4, .3, 0), k * 1.2, 5.9 + j * .38, 0, TR, 16); cyl(.12, .12, 3, M(0xb8bcc2, .3, .9), k * 1.2, 7.9, 0, TR, 8); }
  box(8, .1, 4, slabM, 0, .1, 0, TR);
  function pylon(x) {
    const g = group(x, 0, 0), m = M(0xaeb4ba, .5, .8);
    cyl(.35, 1.2, 21, m, 0, 10.5, 0, g, 4).rotation.y = Math.PI / 4;
    [[16, 8], [19.5, 5.5]].forEach(a => { box(.3, .3, a[1], m, 0, a[0], 0, g); [-1, 1].forEach(s => cyl(.12, .12, 1.4, M(0xcfe7e0, .3, 0), 0, a[0] - .8, s * a[1] / 2, g, 8)); });
    g.children.forEach(c => c.castShadow = true); return g;
  }
  [74, 90, 106].forEach(pylon);
  // gantries
  [66, 114].forEach(x => { const g = group(x, 0, 0), m = M(0xaeb4ba, .5, .8); [-3, 3].forEach(z => cyl(.25, .3, 18, m, 0, 9, z, g, 8)); box(.3, .3, 7, m, 0, 17.5, 0, g); });
  // conductors
  const lineM = M(0x2a2d31, .6, .9);
  [[16, -3.5], [19.5, 0], [16, 3.5]].forEach(c => { const p = []; [66, 74, 90, 106, 114].forEach((x, i, a) => { p.push([x, c[0] + (x == 66 || x == 114 ? 1.5 : 0), c[1]]); if (i < a.length - 1) p.push([(x + a[i + 1]) / 2, c[0] - 1.8, c[1]]); }); pipe(p, .09, lineM, scene, 80); });
  // substation
  const SUB = group(114, 0, 0); box(4, 4, 3, M(0x7d8f9c, .45, .5), 0, 2.3, 0, SUB).castShadow = true; box(14, .1, 12, slabM, 0, .1, 0, SUB);
  for (let k = -1; k <= 1; k++) cyl(.25, .25, 1.4, M(0xf0ece4, .3, 0), k * 1, 5.3, 0, SUB, 12);
  // town
  const houseBody = inst(new T.BoxGeometry(5, 3.2, 5), M(0xe8dcc6, .85, 0), 40), houseRoof = inst(new T.ConeGeometry(4.2, 2, 4), M(0xa4402e, .8, 0), 40), win = inst(new T.BoxGeometry(1.1, .9, .1), new T.MeshBasicMaterial({ color: 0x151a22 }), 80);
  let hn = 0; const hp = [];
  [-26, -18, -10].forEach(z => [106, 114, 122, 130, 138, 146].forEach(x => hp.push([x, z])));
  [[110, 22], [138, 22], [146, 22], [134, 2], [142, 2]].forEach(p => hp.push(p));
  hp.slice(0, 40).forEach((p, i) => { setI(houseBody, i, p[0], 1.6, p[1], 1, 1, 1); setI(houseRoof, i, p[0], 4.2, p[1], 1, 1, 1, 0, Math.PI / 4, 0); setI(win, i * 2, p[0] - 1.2, 1.8, p[1] + 2.55, 1, 1, 1); setI(win, i * 2 + 1, p[0] + 1.2, 1.8, p[1] + 2.55, 1, 1, 1); hn++; });
  const fac = group(158, 0, -14); box(16, 8, 12, M(0xb7bcc2, .7, .3), 0, 4, 0, fac); [-3, 3].forEach(x => cyl(.8, 1, 16, M(0xb9553c, .8, 0), x + 4, 12, -2, fac, 12));
  const facWin = box(12, 1.2, .1, new T.MeshBasicMaterial({ color: 0x151a22 }), 0, 5, 6.06, fac);
  // hero house (cutaway front)
  const HH = group(124, 0, 6), hhM = M(0xefe6d2, .9, 0);
  box(8, .3, 8, M(0x8a6a4a, .8, 0), 0, .15, 0, HH); box(8, 3.6, .3, hhM, 0, 1.95, -3.85, HH); box(.3, 3.6, 8, hhM, -3.85, 1.95, 0, HH); box(.3, 3.6, 8, hhM, 3.85, 1.95, 0, HH);
  box(8.2, .3, 8.2, hhM, 0, 3.9, 0, HH); const hroof = mesh(new T.ConeGeometry(7, 2.6, 4), M(0xa4402e, .8, 0), 0, 5.3, 0, HH); hroof.rotation.y = Math.PI / 4;
  box(3, 1, 1.4, M(0x4b6a8c, .9, 0), -1.6, .8, -2.8, HH); box(1.2, 1.1, 1.2, M(0x7b5a3c, .8, 0), 2.6, .7, -2.6, HH);
  const bulb = mesh(new T.SphereGeometry(.22, 12, 8), new T.MeshBasicMaterial({ color: 0x222222 }), 2.6, 1.5, -2.6, HH);
  const fan = group(0, 3.55, 0, HH); cyl(.04, .04, .7, metal, 0, .1, 0, HH).position.y = 3.65; mesh(new T.CylinderGeometry(.22, .22, .16, 16), dark, 0, -.1, 0, fan);
  for (let i = 0; i < 4; i++) { const b = box(1.5, .03, .26, M(0xd9c7a1, .6, 0), 0, -.12, 0, fan); const a = i * Math.PI / 2; b.position.set(Math.cos(a) * .9, -.12, Math.sin(a) * .9); b.rotation.y = -a; }
  const roomLight = new T.PointLight(0xffd9a0, 0, 14); roomLight.position.set(124, 3, 6); scene.add(roomLight);
  // power state of the town (dark at the hook, restored when the current arrives at the end)
  const tOut = () => at(0, .35), tBack = () => at(35, .7);
  const homePower = t => t < tOut() ? 1 : t < tBack() ? 0 : ramp(t, tBack(), tBack() + 1.5);
  const fanAng = makeAccum(t => 12 * (t < tOut() ? 1 : t < tBack() ? Math.max(0, 1 - (t - tOut()) / 2.2) : ramp(t, tBack(), tBack() + 2.5)));
  // ---- power flow paths
  const pathGen = [[54.5, 6, 0], [58, 6, 0], [62, 5.5, 0], [64, 8.2, 0]];
  const pathGrid = [[64, 8.2, 0], [65.5, 14, 0], [66, 19.5, 0], [70, 17.7, 0], [74, 19.5, 0], [82, 17.7, 0], [90, 19.5, 0], [98, 17.7, 0], [106, 19.5, 0], [110, 17.7, 0], [114, 19.5, 0], [114, 6, 0]];
  const pathHome = [[114, 6, 0], [116, 5, 4], [120, 4.4, 8], [123, 4.3, 6], [124, 3.6, 6]];
  pipe(pathGen, .3, M(0x2a2d31, .6, .8), scene, 30); pipe(pathHome, .1, lineM, scene, 30);
  const genOn = t => ramp(t, at(24, .55), at(24, .95));
  flow(pathGen, false, 30, .5, true, .5, () => [.7, .9, 1], t => genOn(t), .1);
  flow(pathGrid, false, 90, .22, true, .85, () => GOLD, t => ramp(t, at(34, .1), at(34, .5)), .1);
  flow(pathHome, false, 20, .35, true, .45, () => [1, .8, .5], t => ramp(t, at(35, .2), at(35, .6)), .1);

  // ---------------------------------------------------------------- flows (invisible made visible)
  const loop = [[-4, 1.6, 0], [-4, 4, 0], [-4, 7.8, 0], [-1.4, 10.5, 0], [1.2, 10.5, 0], [3.4, 6, 0], [3.8, 1.8, 0], [4, 5, 0], [4.2, 9.5, 0], [5, 10.4, 0], [5.8, 9.5, 0], [6, 5, 0], [6.3, 1.8, 0], [7.2, .9, 1], [2, .9, 1.4], [-4, .9, 1.2]];
  const loopT = [0, .35, .95, 1, 1, .95, .92, .85, .7, .6, .55, .4, .3, .2, .1, 0];
  const nL = loop.length;
  flow(loop, true, 300, .035, true, .3, u => { const f = u * nL, i = Math.floor(f) % nL, k = f - Math.floor(f); return tcol(lerp(loopT[i], loopT[(i + 1) % nL], k) * clamp(power(cur) * 1.1)); }, t => ramp(t, st(4) + 1.2, st(4) + 3), .22, scene);
  let cur = 0; upd.unshift(t => { cur = t; });
  flow(steamPath, false, 120, .22, false, .5, () => WHITE, t => ramp(t, at(19, .7), at(20, .6)), .35, scene);
  flow(feedPath, false, 80, .06, true, .3, () => [.3, .65, 1], t => ramp(t, at(29, .1), at(29, .5)), .2, scene);
  // exhaust steam condensing in the condenser
  [33, 40].forEach((x, k) => flow([[x, 6, 0], [x, 3.7, 0], [x, 2.4, .5], [x, .9, 0]], false, 70, .28, false, .45, u => mix3(WHITE, [.3, .6, 1], ramp(u, .5, .9)), t => ramp(t, at(26, .2), at(28, .8)), .9 + k * 0, scene));
  // steam inside the turbine
  flow([[23.5, 6, 0], [30, 6, 0], [36, 6, 0], [42, 6, 0]], false, 100, .45, false, .35, () => WHITE, t => ramp(t, at(21, .6), at(22, .5)), 1.4, scene);
  // ECC water
  ecc.forEach((p, k) => flow([[p[0], 5.6, p[2]], [p[0] + (k ? -1.5 : 1.5), 8, p[2] * .6], [-4.2 + (k ? 0 : -1.5), 9.6, -2], [-4.3, 9.6, -1.4]], false, 40, .3, true, .3, () => [.3, .8, 1], t => ramp(t, at(33, .6), at(33, .8)), .2, RB));
  // neutron field in vessel + plumes + droplets + bubbles updated here
  upd.push(t => {
    const A = clamp(power(t) / 1.7) * ramp(t, at(7, .5), at(7, .9)), nVis = Math.floor(NN * A);
    for (let i = 0; i < NN; i++) {
      const r = Math.sqrt(hash(i * 1.1)) * 1.9, a = hash(i * 2.3) * 6.283, ph = hash(i * 3.7) * 6.283, f = 1.5 + hash(i * 4.9) * 2.5;
      neu.pos[i * 3] = Math.cos(a) * r + .6 * Math.sin(t * f + ph); neu.pos[i * 3 + 1] = 2.7 + 4.6 * hash(i * 5.3) + .5 * Math.sin(t * f * .8 + ph); neu.pos[i * 3 + 2] = Math.sin(a) * r + .6 * Math.cos(t * f + ph);
      neu.col[i * 3] = .5; neu.col[i * 3 + 1] = .95; neu.col[i * 3 + 2] = 1; neu.siz[i] = .16; neu.alp[i] = i < nVis ? .95 : 0;
    }
    neu.flush();
    // bubbles in SG secondary
    const b = boil(t);
    for (let i = 0; i < 240; i++) {
      const u = (hash(i * 1.7) + t * (.16 + .2 * hash(i * 2.9))) % 1, a = hash(i * 3.3) * 6.283, r = Math.sqrt(hash(i * 4.1)) * 1.7;
      bub.pos[i * 3] = Math.cos(a) * r; bub.pos[i * 3 + 1] = 2 + u * 9; bub.pos[i * 3 + 2] = Math.sin(a) * r;
      bub.col[i * 3] = .85; bub.col[i * 3 + 1] = .95; bub.col[i * 3 + 2] = 1; bub.siz[i] = .13 + .12 * hash(i * 6.1); bub.alp[i] = b * (u < .1 ? u * 10 : 1) * .85;
    }
    bub.flush();
    // cooling-tower droplets (inside tower 1)
    const dv = ramp(t, at(30, .0), at(30, .5));
    for (let i = 0; i < 220; i++) {
      const u = (hash(i * 1.3) + t * .45) % 1, a = hash(i * 2.1) * 6.283, r = Math.sqrt(hash(i * 3.9)) * 6.5;
      drop.pos[i * 3] = 30 + Math.cos(a) * r; drop.pos[i * 3 + 1] = 11 - u * 10.4; drop.pos[i * 3 + 2] = -40 + Math.sin(a) * r;
      const c = tcol(.8 - u * .8); drop.col[i * 3] = c[0]; drop.col[i * 3 + 1] = c[1]; drop.col[i * 3 + 2] = c[2]; drop.siz[i] = .22; drop.alp[i] = dv * .9;
    }
    drop.flush();
    plume.forEach((P, k) => {
      const v = ramp(t, at(30, .3), at(30, .9)) * (k ? .75 : 1);
      for (let i = 0; i < 200; i++) {
        const a = (hash(i * 1.9 + k) + t * .06) % 1, x = (k ? 54 : 30) + 1.5 * Math.sin(i) + a * 26 + Math.sin(a * 6 + i) * 1.5, y = 43 + a * 24, z = -40 + 1.5 * Math.cos(i) + a * 8;
        const o = Math.sin(a * Math.PI) * v;
        P.pos[i * 3] = x; P.pos[i * 3 + 1] = y; P.pos[i * 3 + 2] = z; P.col[i * 3] = .97; P.col[i * 3 + 1] = .98; P.col[i * 3 + 2] = 1; P.siz[i] = 6 + a * 16; P.alp[i] = .2 * o;
      }
      P.flush();
    });
  });

  // ---------------------------------------------------------------- micro lab: fission
  const ML = group(M0[0], M0[1], M0[2]);
  const bdC = env.makeCanvas(512, 512), bx = bdC.getContext('2d'), gr = bx.createRadialGradient(256, 256, 20, 256, 256, 360);
  gr.addColorStop(0, '#16243f'); gr.addColorStop(1, '#03050b'); bx.fillStyle = gr; bx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 260; i++) { bx.fillStyle = 'rgba(255,255,255,' + (.2 + hash(i) * .6) + ')'; bx.fillRect(hash(i + .1) * 512, hash(i + .6) * 512, 1.5, 1.5); }
  const bdM = new T.MeshBasicMaterial({ map: new T.CanvasTexture(bdC), side: T.BackSide, transparent: true, opacity: 0, fog: false, depthWrite: false });
  const backdrop = mesh(new T.SphereGeometry(70, 32, 16), bdM, 0, 0, 0, ML);
  const mlLight = new T.PointLight(0xffffff, 1.4, 90); mlLight.position.set(M0[0] + 6, M0[1] + 10, M0[2] + 18); scene.add(mlLight);
  const mlLight2 = new T.PointLight(0x88aaff, .8, 90); mlLight2.position.set(M0[0] - 12, M0[1] - 6, M0[2] + 12); scene.add(mlLight2);
  const SP = 3.4, nuc = [];
  for (let i = -1; i <= 1; i++) for (let j = -2; j <= 2; j++) for (let k = -1; k <= 1; k++) nuc.push({ i, j, k, d: Math.abs(i) + Math.abs(j) + Math.abs(k), p: [i * SP, j * SP, k * SP] });
  const G = [at(7, .42) + .25, st(8) + .6, st(9) + .1, st(9) + 1.6, st(9) + 3.0];
  nuc.forEach((n, idx) => { n.id = idx; n.f = G[n.d]; n.kids = []; });
  nuc.forEach(n => { if (!n.d) return; const c = nuc.filter(m => m.d === n.d - 1 && Math.abs(m.i - n.i) + Math.abs(m.j - n.j) + Math.abs(m.k - n.k) === 1); c.sort((a, b) => hash(a.id * 3 + n.id) - hash(b.id * 3 + n.id)); c[0].kids.push(n); });
  const NPN = 16, base = []; for (let q = 0; q < NPN; q++) { const y = 1 - (q + .5) / NPN * 2, r = Math.sqrt(1 - y * y), a = q * 2.399963 + hash(q) * .5, rr = .55 + hash(q + 7) * .35; base.push([Math.cos(a) * r * rr, y * rr, Math.sin(a) * r * rr]); }
  const nucMesh = inst(new T.SphereGeometry(.27, 16, 12), M(0xffffff, .3, .1, { emissive: 0x222222 }), nuc.length * NPN, ML);
  nuc.forEach((n, ni) => { for (let q = 0; q < NPN; q++) setC(nucMesh, ni * NPN + q, 1, 1, 1); });
  nucMesh.instanceColor.needsUpdate = true;
  const NSLOT = 6, neuMesh = inst(new T.SphereGeometry(.2, 12, 10), new T.MeshBasicMaterial({ color: 0xfff0a8 }), nuc.length * NSLOT + 1, ML);
  const flashM = new T.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false });
  const flashes = nuc.map((n, i) => mesh(new T.SphereGeometry(1, 20, 14), flashM.clone(), n.p[0], n.p[1], n.p[2], ML));
  const T0 = G[0], dirOf = n => { const a = hash(n.id * 1.7) * 6.283; return n.id === 22 || (n.i === 0 && n.j === 0 && n.k === 0) ? [0, .98, .2] : [Math.cos(a) * .7, .6, Math.sin(a) * .7]; };
  const easeO = x => 1 - Math.pow(1 - clamp(x), 3);
  function microUpdate(t) {
    for (let ni = 0; ni < nuc.length; ni++) {
      const n = nuc[ni], f = n.f, tau = t - f, d = dirOf(n), dl = Math.hypot(d[0], d[1], d[2]), dn = [d[0] / dl, d[1] / dl, d[2] / dl];
      const ex = ramp(t, f - .7, f); // swelling before split
      for (let q = 0; q < NPN; q++) {
        const b = base[q], side = (b[0] * dn[0] + b[1] * dn[1] + b[2] * dn[2]) > 0 ? 1 : -1;
        const jig = .05 * (1 + 3 * ex), jx = Math.sin(t * 9 + q * 1.3 + ni) * jig, jy = Math.cos(t * 8 + q * 2.1) * jig, jz = Math.sin(t * 7 + q * .7) * jig;
        const sep = tau > 0 ? easeO(tau / 1.3) * 1.5 * side : 0, stretch = 1 + .35 * ex * side * 0;
        const x = n.p[0] + b[0] * (1 + .25 * ex) + dn[0] * sep + jx, y = n.p[1] + b[1] * (1 + .25 * ex) + dn[1] * sep + jy, z = n.p[2] + b[2] * (1 + .25 * ex) + dn[2] * sep + jz;
        setI(nucMesh, ni * NPN + q, x, y, z, 1, 1, 1);
        const proton = q % 2 === 0, c0 = proton ? [.9, .22, .2] : [.75, .8, .88], c1 = side > 0 ? [1, .72, .2] : [.35, .8, .95], k = ramp(t, f, f + .5);
        const hot = bump(t, f + .2, .5), c = mix3(c0, c1, k);
        setC(nucMesh, ni * NPN + q, Math.min(1.4, c[0] + hot * .4), Math.min(1.4, c[1] + hot * .3), c[2] + hot * .1);
        // fragments settle: no extra work
      }
      const fl = flashes[ni], k = clamp(tau / 1.1);
      fl.visible = tau > 0 && k < 1; if (fl.visible) { const s = 1 + 3.4 * easeO(k); fl.scale.set(s, s, s); fl.material.opacity = .85 * Math.pow(1 - k, 2); }
      // neutrons from this nucleus
      for (let sl = 0; sl < NSLOT; sl++) {
        const id = ni * NSLOT + sl; let vis = false, px = 0, py = 0, pz = 0;
        const kid = n.kids[sl];
        if (kid) {
          const dir = [kid.p[0] - n.p[0], kid.p[1] - n.p[1], kid.p[2] - n.p[2]], L = Math.hypot(dir[0], dir[1], dir[2]), ex1 = [n.p[0] + dir[0] / L * 1.4, n.p[1] + dir[1] / L * 1.4, n.p[2] + dir[2] / L * 1.4];
          const e0 = f + .25, e1 = f + .85, FL = Math.min(1.4, (kid.f - f) - .95), s0 = kid.f - FL;
          if (t > e0 && t < kid.f) { vis = true; const a = easeO((t - e0) / (e1 - e0)), b = ramp(t, s0, kid.f);
            const hold = [lerp(n.p[0], ex1[0], a) + .12 * Math.sin(t * 11 + id), lerp(n.p[1], ex1[1], a) + .12 * Math.cos(t * 9 + id), lerp(n.p[2], ex1[2], a)];
            px = lerp(hold[0], kid.p[0], b); py = lerp(hold[1], kid.p[1], b); pz = lerp(hold[2], kid.p[2], b); }
        } else if (sl < 2) {
          const a = hash(id * 2.3) * 6.283, e = [Math.cos(a), (hash(id) - .5) * 1.4, Math.sin(a)], el = Math.hypot(e[0], e[1], e[2]), e0 = f + .25;
          if (t > e0 && t < e0 + 1.6) { vis = true; const u = (t - e0) / 1.6; px = n.p[0] + e[0] / el * u * 6; py = n.p[1] + e[1] / el * u * 6; pz = n.p[2] + e[2] / el * u * 6; }
        }
        if (vis) setI(neuMesh, id, px, py, pz, 1, 1, 1); else setI(neuMesh, id, 0, -999, 0, 0, 0, 0);
      }
    }
    // incoming neutron (the one that starts it all)
    const u0 = clamp((t - (T0 - 2.05)) / 1.8), nid = nuc.length * NSLOT;
    if (t > T0 - 2.05 && t < T0 - .25) setI(neuMesh, nid, lerp(-11, -1.35, u0), lerp(.5, 0, u0), lerp(.4, 0, u0), 1.25, 1.25, 1.25); else setI(neuMesh, nid, 0, -999, 0, 0, 0, 0);
    nucMesh.instanceMatrix.needsUpdate = true; nucMesh.instanceColor.needsUpdate = true; neuMesh.instanceMatrix.needsUpdate = true;
  }
  const microVis = t => t > st(6) + .3 && t < st(10) + 1.6;
  function microPos(x, y, z) { return [M0[0] + x, M0[1] + y, M0[2] + z]; }

  // ---------------------------------------------------------------- camera script
  const K = [
    [0, -150, 85, 170, 30, 8, -14], [2.7, 92, 6, 26, 124, 3, 6], [at(0, .8), 96, 4.5, 22, 124, 3, 6],
    [st(1) + .3, 104, 16, 34, 92, 5, 0], [st(2) + .5, 70, 70, 120, 36, 10, -10], [st(3), -78, 44, 96, 22, 16, -12], [en(3) + .3, -30, 28, 64, 18, 10, -8],
    [st(4) + .5, -4, 17, 34, -2, 9, 0], [en(4), -5, 6.5, 11.5, -4, 4.6, 7.6],
    [st(5) + .3, -4.4, 5, 12, -4, 4.6, 7.6], [at(5, .6), -5.5, 5.5, 11.5, -4, 4.6, 7.6], [en(5), -10, 8, 8.5, -4, 5.5, 0],
    [st(6) + .2, -6, 9, 12, -4, 6, 0], [st(6) + 1.2, -3, 46, 12, 0, 92, 0], [en(6) + .5, 1, 101, 16, 0, 100, 0],
    [at(7, .4), 1.5, 100.6, 9.5, 0, 100, 0], [en(7), -3.5, 101, 12.5, 0, 100, 0], [st(8) + 1, -6, 100, 15, 0, 100, 0],
    [st(9), -8, 101, 20, 0, 100, 0], [en(9) - .3, -9, 102, 26, 0, 100, 0],
    [st(10) + .6, -4, 40, 16, -4, 20, 0], [st(10) + 2.4, -9, 9, 10, -4, 6, 0],
    [en(11), -8, 10, 9, -4, 6.5, 0], [st(12) + .5, -7, 14, 8, -4, 10, 0], [en(12), -9, 9, 9, -4, 6, 0],
    [st(13) + .5, -8, 3.5, 7, -3, 5, 0], [en(13), 0, 9, 14, 0, 7, 0], [en(14), 8, 13, 19, 0, 6, 0],
    [st(15) + .5, 10, 11, 15, 5, 8, 0], [st(16) + .5, 11, 9, 11, 5, 9, 0],
    [st(17) + .5, 9.5, 6, 8, 4.5, 5, 0], [st(18) + .5, 9, 8, 7, 5, 8, 0], [st(19) + .3, 6.5, 12, 10, 5, 11, 0],
    [st(20) + .5, -26, 24, 40, 12, 12, 0], [st(21) + .3, 3, 19, 13, 12, 15, 0], [en(21), 15, 17, 11, 22, 9, 0],
    [st(22) + .3, 21, 9.5, 11, 30, 6, 0], [at(22, .9), 24, 9, 12, 33, 6, 0], [st(23) + .3, 36, 8.5, 10, 44, 6, 0],
    [st(24) + .5, 40, 9, 19, 50, 6, 0], [en(24), 56, 12, 21, 50, 6, 0],
    [st(25) + .5, 30, 40, 70, 34, 6, -6], [en(25), 44, 22, 30, 36, 4, 0],
    [st(26) + .5, 38, 12, 14, 35, 3, 0], [st(28), 35, 7, 10, 35, 2, 0], [st(29) + .3, 22, 6, 11, 14, 3, 3],
    [st(30) + .2, 20, 22, -6, 36, 16, -38], [st(31) + .3, 78, 24, 46, 42, 30, -40], [en(31), 36, 30, -4, 34, 24, -40],
    [st(32) + .3, -30, 22, 38, 0, 10, 0], [st(33) + .3, -16, 12, 26, -2, 10, 0], [en(33), -11, 10, 14, -4, 6, -2],
    [st(34) + .3, 58, 22, 22, 64, 4, 0], [at(34, .3), 60, 16, 16, 64, 4, 0], [at(34, .62), 60, 15, 15.5, 64, 4, 0], [at(34, .86), 72, 17, 26, 82, 10, 0], [st(35) + .2, 100, 14, 28, 114, 5, 0],
    [at(35, .75), 112, 7, 22, 122, 3, 5], [st(36) + .3, 116, 3.6, 17, 124, 2.8, 6], [st(37) + .3, 120, 3, 14.5, 124, 2.8, 6],
    [at(37, .1), -22, 30, 48, 5, 8, 0], [at(37, .35), 20, 30, 46, 30, 6, -4], [at(37, .6), 60, 26, 40, 66, 8, 0], [at(37, .9), 110, 9, 20, 124, 3, 6],
    [en(37) + .3, 114, 9, 22, 124, 3, 6], [st(38) + 1, 104, 32, 54, 122, 4, 0], [en(38), 88, 62, 98, 70, 6, -6], [st(39), 58, 96, 140, 56, 2, -10], [T_END, 54, 110, 156, 54, 2, -10]
  ];
  for (let k = 1; k < K.length; k++) if (K[k][0] < K[k - 1][0] + .3) K[k][0] = K[k - 1][0] + .3;
  const KM = K.map((k, i) => { const a = K[Math.max(0, i - 1)], b = K[Math.min(K.length - 1, i + 1)], dt = (b[0] - a[0]) || 1, m = []; for (let c = 1; c < 7; c++) m.push((i === 0 || i === K.length - 1) ? 0 : .6 * (b[c] - a[c]) / dt); return m; });
  function camAt(t) {
    let k = 0; while (k < K.length - 2 && t >= K[k + 1][0]) k++;
    const a = K[k], b = K[k + 1], dt = b[0] - a[0], s = clamp((t - a[0]) / dt), s2 = s * s, s3 = s2 * s;
    const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2, o = [];
    for (let c = 0; c < 6; c++) o.push(h00 * a[c + 1] + h10 * dt * KM[k][c] + h01 * b[c + 1] + h11 * dt * KM[k + 1][c]);
    return o;
  }

  // ---------------------------------------------------------------- on-screen text
  const PILLS = [], LABELS = [];
  const pill = (i, f0, f1, text, c) => PILLS.push({ a: at(i, f0), b: at(i, f1), text, c });
  const label = (i, f0, f1, text, pos, c) => LABELS.push({ a: at(i, f0), b: at(i, f1), text, pos, c });
  const GREEN = 'g', RED = 'r', ORG = 'o';
  pill(3, .05, 1, 'న్యూక్లియర్ పవర్ ప్లాంట్', GREEN);
  pill(4, .1, 1, 'న్యూక్లియర్ రియాక్టర్', GREEN); pill(5, .55, 1.1, 'ఫ్యూయల్ రాడ్స్ (యురేనియం)', GREEN);
  pill(7, .05, .5, 'న్యూట్రాన్ → యురేనియం అణువు', GREEN); pill(7, .55, 1.05, 'అణువు విడిపోతుంది + వేడి', ORG);
  pill(9, .12, 1.1, 'న్యూక్లియర్ చైన్ రియాక్షన్', GREEN);
  pill(11, .05, 1, 'అదుపు తప్పితే ప్రమాదం!', RED); pill(12, .05, .5, 'కంట్రోల్ రాడ్స్', GREEN); pill(12, .55, 1.05, 'ఇది అణు బాంబు కాదు: నియంత్రిత ప్రక్రియ', ORG);
  pill(13, .1, 1, 'కూలెంట్: వేడిని బయటకు తీసుకెళ్తుంది', GREEN);
  pill(16, .0, 1.1, 'స్టీమ్ జనరేటర్', GREEN); pill(17, .05, 1, 'ప్రాథమిక సర్క్యూట్: రియాక్టర్ నీరు', RED); pill(18, .05, 1, 'ద్వితీయ సర్క్యూట్: ఆవిరి నీరు', GREEN); pill(19, .15, 1, 'నీరు కలవదు, వేడి మాత్రమే బదిలీ', ORG);
  pill(21, .0, 1, 'అధిక పీడన ఆవిరి', GREEN); pill(22, .1, 1.1, 'టర్బైన్', GREEN); pill(23, .1, 1.1, 'షాఫ్ట్', GREEN); pill(24, .5, 1.1, 'జనరేటర్ → కరెంట్', GREEN);
  pill(28, .1, 1, 'కండెన్సర్', GREEN); pill(29, .1, 1, 'నీరు తిరిగి స్టీమ్ జనరేటర్‌కు', GREEN); pill(30, .1, 1, 'కూలింగ్ టవర్స్', GREEN); pill(31, .2, 1, 'తెల్లటి పొగ = నీటి ఆవిరి', ORG);
  pill(33, .0, .45, 'కంటైన్‌మెంట్ భవనం', GREEN); pill(33, .55, 1.1, 'అత్యవసర కూలింగ్', GREEN);
  pill(34, .05, .5, 'ట్రాన్స్‌ఫార్మర్: వోల్టేజ్ పెంపు', GREEN); pill(34, .6, 1.1, 'ట్రాన్స్‌మిషన్ లైన్లు', GREEN); pill(35, .1, 1, 'సబ్‌స్టేషన్: వోల్టేజ్ తగ్గింపు', GREEN);
  [[.02, 'యురేనియం'], [.19, 'రియాక్టర్'], [.36, 'ఆవిరి'], [.53, 'టర్బైన్'], [.70, 'జనరేటర్'], [.85, 'మన ఇంట్లో ఫ్యాన్']].forEach((a, k) => pill(37, a[0], a[0] + (k === 5 ? .14 : .155), a[1], GREEN));
  label(4, .3, 1.3, 'రియాక్టర్ వెసెల్', [-4, 13.5, 0], GREEN); label(33, 0, .5, 'కంటైన్‌మెంట్', [0, 24, 0], GREEN);
  label(5, .65, 1.2, 'ఫ్యూయల్ రాడ్స్', [-4, 7.9, 0], GREEN); label(12, .3, 1.1, 'కంట్రోల్ రాడ్స్', [-4, 13.5, 0], GREEN);
  label(16, .2, 1, 'స్టీమ్ జనరేటర్', [5, 18.5, 0], GREEN); label(22, .2, 1, 'టర్బైన్', [30, 10, 0], GREEN); label(24, .1, 1, 'జనరేటర్', [50, 9, 0], GREEN);
  label(28, .2, 1, 'కండెన్సర్', [35.5, 4.5, 3.4], GREEN); label(30, .1, 1, 'కూలింగ్ టవర్', [30, 44, -40], GREEN); label(34, .0, .6, 'ట్రాన్స్‌ఫార్మర్', [64, 9, 0], GREEN);
  [[.1, 'న్యూట్రాన్', microPos(-5.5, .3, .2)], [.62, 'వేడి', microPos(0, 2.4, 0)]].forEach((a, k) => label(7, a[0], a[0] + (k ? .32 : .3), a[1], a[2], k ? ORG : GREEN));
  label(7, .28, .6, 'యురేనియం అణువు', microPos(0, -2.4, 0), GREEN);

  // ---------------------------------------------------------------- per-frame update
  const turbAng = makeAccum(t => ramp(t, st(22) - .2, st(22) + 3) * 14);
  const _tmp = [0, 0, 0];
  function update(t, aspect, viewH) {
    camera.aspect = aspect; camera.updateProjectionMatrix(); U.uScale.value = viewH / (2 * Math.tan(46 * Math.PI / 360));
    const c = camAt(t);
    camera.position.set(c[0], c[1], c[2]);
    camera.lookAt(c[3], c[4], c[5]); sky.position.copy(camera.position);
    upd.forEach(f => f(t));
    // reactor
    const p = power(t), g = Math.min(1.1, p * .75);
    fuelM.emissiveIntensity = g; const wc = tcol(clamp(p * .85)); setRGB(coolM.color, wc); setRGB(coolM.emissive, [wc[0] * .35, wc[1] * .3, wc[2] * .3]);
    for (let i = 0; i < 36; i++) setI(ctrl, i, ctrlPos[i][0], ctrlYb(t) + 2.5, ctrlPos[i][1], 1, 1, 1); ctrl.instanceMatrix.needsUpdate = true; spider.position.y = ctrlYb(t) + 5.1;
    { const hc = tcol(.5 + .5 * clamp(p)); setRGB(hotWM.color, hc); setRGB(hotWM.emissive, [hc[0] * .45, hc[1] * .35, hc[2] * .3]); const cc = tcol(.05 + .12 * clamp(p)); setRGB(coldWM.color, cc); setRGB(coldWM.emissive, [cc[0] * .3, cc[1] * .3, cc[2] * .4]); }
    pelletDemo(t);
    tubeM.emissiveIntensity = .1 + .5 * ramp(t, st(13), st(17)); setRGB(secM.color, mix3([.23, .56, .82], [.6, .8, .95], boil(t)));
    secM.opacity = .55 * ramp(t, st(17), at(17, .6)); steamM.opacity = .26 * boil(t) * (.8 + .2 * Math.sin(t * 5));
    tankM.emissiveIntensity = .9 * bump(t, at(33, .85), .7);
    // containment / hall opacity
    const open = ramp(t, st(4) + .3, st(4) + 1.6), shut = ramp(t, st(34) - .3, st(34) + 1);
    const safe = bump(t, at(33, .2), .9);
    contM.opacity = lerp(1, .12, open) + .38 * safe * open + (1 - open + shut) * 0; contM.opacity = shut > 0 ? lerp(contM.opacity, 1, shut) : contM.opacity;
    contM.emissiveIntensity = 1; setRGB(contM.emissive, [.1 * safe, .5 * safe, .9 * safe]);
    const hOp = lerp(1, .13, ramp(t, st(20), st(20) + 1.5)); hallM.opacity = shut > 0 ? lerp(hOp, 1, ramp(t, en(33), st(34) + 1)) : hOp;
    hall.visible = true; inLight.intensity = .5 + .4 * open;
    // turbine & generator
    const ta = turbAng(t); rotor.rotation.x = ta; genRot.rotation.x = ta;
    const gv = genOn(t); coilM.emissiveIntensity = gv * (.45 + .45 * Math.sin(ta * 4));
    // town
    const hpw = homePower(t), win0 = [.08, .09, .12], win1 = [1, .82, .45];
    win.material.color.setRGB(lerp(win0[0], win1[0], hpw), lerp(win0[1], win1[1], hpw), lerp(win0[2], win1[2], hpw));
    facWin.material.color.setRGB(lerp(.08, 1, hpw), lerp(.09, .82, hpw), lerp(.12, .45, hpw));
    bulb.material.color.setRGB(lerp(.1, 1, hpw), lerp(.1, .9, hpw), lerp(.1, .6, hpw)); roomLight.intensity = 1.1 * hpw; fan.rotation.y = fanAng(t);
    // micro lab
    const mv = microVis(t); ML.visible = mv; mlLight.visible = mv; mlLight2.visible = mv;
    bdM.opacity = ramp(t, st(6) + .9, st(6) + 1.5) * (1 - ramp(t, st(10) + .5, st(10) + 1.2));
    if (mv) microUpdate(t);
    // overlay data
    const out = { pills: [], labels: [], flash: 0, fade: 0, end: 0 };
    PILLS.forEach(q => { const a = Math.min(ramp(t, q.a, q.a + .3), 1 - ramp(t, q.b - .3, q.b)); if (a > .01) out.pills.push({ text: q.text, c: q.c, a }); });
    LABELS.forEach(q => {
      const a = Math.min(ramp(t, q.a, q.a + .3), 1 - ramp(t, q.b - .3, q.b)); if (a < .01) return;
      const v = new T.Vector3(q.pos[0], q.pos[1], q.pos[2]).project(camera);
      if (v.z < 1) out.labels.push({ text: q.text, c: q.c, a, x: v.x, y: v.y });
    });
    out.flash = Math.max(bump(t, st(6) + 1.05, .3), bump(t, st(10) + .85, .3));
    out.fade = Math.max(1 - ramp(t, 0, .5), ramp(t, T_END - .8, T_END));
    out.end = ramp(t, at(39, .55), at(39, .8)) * .95; out.endT = t - at(39, .55);
    return out;
  }
  return { scene, camera, update, T_END, INTRO, S, sentences: ALIGN.sentences, debug: { K, G, nuc, PILLS } };
}
if (typeof module !== 'undefined') module.exports = { createScene };
