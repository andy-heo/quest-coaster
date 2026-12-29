// 레일이 벽, 가구, 다른 레일에 부딪히는지 본다.
import { LIFT, REACH } from './solid.js';
import { after, assemble, placed } from './track.js';
import { shapeOf, tidy } from './pieces.js';

const GAP = .25;                                          // 레일과 레일 사이에 있어야 하는 거리(m)
const NEAR = .62;                                         // 레일을 따라 이보다 가까운 곳은 같은 레일로 본다
const STEP = 3;                                           // 몇 점마다 볼지(7.5cm)

/** 이미 놓인 레일의 자리를 칸에 담아 두고 가까운 것을 빨리 찾는다. */
export function makeWeb() {
  const map = new Map(), key = (x, y, z) => (x + 128) * 65536 + (y + 128) * 256 + (z + 128), at = v => Math.floor(v / GAP);
  return {
    add(x, y, z, s, w) { const k = key(at(x), at(y), at(z)); let l = map.get(k); if (!l) map.set(k, l = []); l.push([x, y, z, s, w]); },
    /** 가까이 있는 다른 레일. ok(s) 가 참인 자리는 뺀다. */
    hit(x, y, z, skip) {
      const a = at(x), b = at(y), c = at(z);
      for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) for (let k = c - 1; k <= c + 1; k++) {
        const l = map.get(key(i, j, k));
        if (l) for (const q of l) if ((q[0] - x) ** 2 + (q[1] - y) ** 2 + (q[2] - z) ** 2 < GAP * GAP && !skip(q[3])) return q;
      }
      return null;
    },
  };
}
const mid = (g, i) => [g.p[i * 3] + g.u[i * 3] * LIFT, g.p[i * 3 + 1] + g.u[i * 3 + 1] * LIFT, g.p[i * 3 + 2] + g.u[i * 3 + 2] * LIFT];

const WHY = { 2: '바닥', 3: '천장', 4: '직원 공간', 5: '학원 밖' };
/** 조각 하나가 놓일 수 있는지. web 은 앞에 놓인 레일, s0 은 이 조각이 시작하는 자리, loop 는 {L} 이면 끝이 처음과 이어진다. */
export function checkShape(g, solid, { web = null, s0 = 0, open = false, L = 0, r = REACH } = {}) {
  let narrow = false;
  const own = makeWeb(), away = s => q => { const d = Math.abs(q - s); return d < NEAR || (L > 0 && Math.abs(L - d) < NEAR); };
  for (let i = 0; i <= g.n; i += STEP) {
    if (i + STEP > g.n) i = g.n;
    const [x, y, z] = mid(g, i), why = solid.blocked(x, y, z, open, r), s = s0 + i * g.ds;
    let clear = false;
    if (why === 1 && r === REACH && solid.touches) {
      // 공이 걸린 점부터 보고, 앞뒤의 가는 다리도 놓치지 않는다.
      for (let j = Math.max(0, i - STEP + 1); j <= Math.min(g.n, i + STEP - 1); j++) if (solid.touches(g, j, open)) {
        const at = mid(g, j);
        return { ok: false, i: j, at, s: s0 + j * g.ds, kind: 'thing', name: solid.what(...at, open, r) ?? '벽' };
      }
      narrow = clear = true;
    }
    if (why && !clear) return { ok: false, i, at: [x, y, z], s, kind: why === 1 ? 'thing' : ['floor', 'ceiling', 'staff', 'out'][why - 2], name: why === 1 ? solid.what(x, y, z, open, r) ?? '벽' : WHY[why] };
    const q = web?.hit(x, y, z, away(s)) ?? own.hit(x, y, z, away(s));
    if (q) return { ok: false, i, at: [x, y, z], s, kind: 'track', name: '다른 레일', with: q[4] };
    own.add(x, y, z, s, -9);
  }
  if (narrow || solid.strict) for (let j = 0; j <= g.n; j++) if (solid.touches(g, j, open)) {
    const at = mid(g, j);
    return { ok: false, i: j, at, s: s0 + j * g.ds, kind: 'thing', name: solid.what(...at, open, r) ?? '벽' };
  }
  return { ok: true };
}
export function weave(web, g, s0, w) {
  for (let i = 0; i <= g.n; i += STEP) {
    const p = mid(g, i), s = s0 + i * g.ds;
    web.add(...p, s, w);
    if (w === -1) for (const q of around(g, i)) web.add(...q, s, w);      // 역은 승강장과 지붕까지 비워 둔다
  }
}
const around = (g, i) => [[.36, 0], [.1, .2], [.1, -.2]].map(([up, side]) => [g.p[i * 3] - g.t[i * 3 + 2] * side, g.p[i * 3 + 1] + up, g.p[i * 3 + 2] + g.t[i * 3] * side]);

/** 설계 전체를 본다. bad: 조각 번호(-1 은 역) → 까닭 */
export function checkAll(d, solid, made = assemble(d)) {
  const web = makeWeb(), bad = new Map();
  let s = 0;
  const L = made.parts.reduce((n, q) => n + q.g.len, 0), closed = made.parts[made.parts.length - 1].k === 'join';
  for (const q of made.parts) {
    const res = checkShape(q.g, solid, { web, s0: s, open: !!d.open, L: closed ? L : 0 });
    if (res.ok && q.i === -1) for (let i = 0; i <= q.g.n && res.ok; i += 6) for (const [x, y, z] of around(q.g, i)) if (res.ok && solid.blocked(x, y, z, !!d.open, .05)) Object.assign(res, { ok: false, at: [x, y, z], s: 0, kind: 'thing', name: solid.what(x, y, z, !!d.open, .05) ?? '벽' });
    if (!res.ok) bad.set(q.i, res);
    weave(web, q.g, s, q.i);
    s += q.g.len;
  }
  return { bad, web, L };
}

const TRY = [['straight', { len: 80 }], ['curve', { ang: 90, r: 45, dir: 0, bank: 30 }], ['curve', { ang: 90, r: 45, dir: 1, bank: 30 }], ['curve', { ang: 45, r: 70, dir: 0, bank: 30 }], ['curve', { ang: 45, r: 70, dir: 1, bank: 30 }], ['curve', { ang: 180, r: 45, dir: 0, bank: 30 }], ['curve', { ang: 180, r: 45, dir: 1, bank: 30 }], ['down', { h: 40, deg: 45 }], ['up', { h: 40, deg: 45 }]].map(([k, a]) => [k, tidy(k, a)]);
/** 그 끝에서 이어 갈 수 있는 길의 수(0 이면 막다른 곳). 두 조각 앞까지 본다. */
export function exits(at, solid, web, s, open, deep = 1) {
  let n = 0;
  for (const [k, a] of TRY) {
    const g = shapeOf(k, a);
    if (checkShape(placed(g, at), solid, { web, s0: s, open }).ok && (!deep || exits(after(at, g), solid, web, s + g.len, open, 0))) { n++; if (!deep) return 1; }
  }
  return n;
}

const josa = (w, a, b) => { const c = w.charCodeAt(w.length - 1) - 0xAC00; return w + (c >= 0 && c < 11172 && c % 28 ? a : b); };
export { josa };
/** 화면에 보여 줄 까닭 */
export function explain(r) {
  if (r.ok) return '';
  if (r.kind === 'floor') return '바닥에 닿습니다. 높이를 올려 주세요.';
  if (r.kind === 'ceiling') return '천장에 닿습니다. 낮추거나 천장을 열어 주세요.';
  if (r.kind === 'staff') return '직원 공간에는 레일을 놓을 수 없습니다.';
  if (r.kind === 'out') return '학원 밖으로 나갑니다.';
  if (r.kind === 'track') return '다른 레일과 너무 가깝습니다.';
  return `${josa(r.name, '과', '와')} 부딪힙니다.`;
}
