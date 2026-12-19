// Node smoke test: runs createScene with a permissive THREE stub (no real rendering).
const { createScene } = require('../src/scene.js');
const ALIGN = require('../assets/audio/voice_alignment.json');
function stub(name) {
  const f = function () {};
  const p = new Proxy(f, {
    get(t, k) { if (k === Symbol.toPrimitive) return () => 0; if (k in t && k !== 'name' && k !== 'length') return t[k]; if (k === 'then') return undefined;
      if (/^(x|y|z|w|r|g|b|a)$/.test(k)) return t[k] === undefined ? 0 : t[k]; t[k] = t[k] || stub(k); return t[k]; },
    set(t, k, v) { t[k] = v; return true; },
    apply() { return stub('ret'); }, construct() { return stub('new'); }
  });
  return p;
}
const T = new Proxy({}, { get: (_, k) => /^[A-Z]/.test(k) ? (/Blending|Wrapping|Side$/.test(k) ? 1 : stub(k)) : 1 });
const makeCanvas = () => ({ getContext: () => stub('ctx') });
const S = createScene({ THREE: T, ALIGN, makeCanvas });
const K = S.debug.K; let bad = 0;
for (let i = 1; i < K.length; i++) if (!(K[i][0] > K[i - 1][0])) { bad++; console.log('camera keys not increasing at', i); }
console.log('keys', K.length, 'T_END', S.T_END.toFixed(2), 'G', S.debug.G.map(x => x.toFixed(1)).join(' '));
let n = 0, maxPill = 0;
for (let t = 0; t <= S.T_END; t += 0.1) { const o = S.update(t, 9 / 16, 1280); n++; maxPill = Math.max(maxPill, o.pills.length); if (!isFinite(o.fade + o.flash + o.end)) { console.log('NaN overlay', t); bad++; } }
// pill overlap / spacing check
const P = S.debug.PILLS.slice().sort((a, b) => a.a - b.a); let over = 0;
for (let i = 1; i < P.length; i++) if (P[i].a < P[i - 1].b - 0.05) { over++; console.log('pill overlap', P[i - 1].text, '|', P[i].text, (P[i - 1].b - P[i].a).toFixed(2)); }
console.log('frames', n, 'max simultaneous pills', maxPill, 'overlaps', over, 'problems', bad);
