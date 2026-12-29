// 조각의 목록과 모양. 값은 모두 정수다(길이 cm, 각도 도). 그래야 주소로 나눠 줘도 똑같은 코스가 된다.
import { HEART, clamp, ease, even, explicit, heading, reversed, scaled, smooth, spinPath, turn } from './shape.js';

const { PI, sin, cos, min, max, abs, hypot } = Math, RAD = PI / 180;
export const STATION = 200;                               // 역의 길이(cm)

const len = (min, max, def, name = '길이', step = 10) => ({ name, min, max, step, def, unit: 'cm' });
const deg = (min, max, def, name, step = 5) => ({ name, min, max, step, def, unit: 'deg' });
const side = (name = '방향') => ({ name, min: 0, max: 1, step: 1, def: 1, unit: 'side' });
const num = (min, max, def, name) => ({ name, min, max, step: 1, def, unit: 'n' });

/** code 는 주소에 적는 번호라 바꾸지 않는다. a 의 차례도 바꾸지 않는다. 새 값은 맨 뒤에 더한다. */
export const TYPES = {
  straight: { code: 1, name: '직선', a: { len: len(30, 400, 100) } },
  up: { code: 2, name: '오르막', a: { h: len(20, 260, 120, '높이'), deg: deg(15, 60, 40, '가파르기'), chain: { name: '체인', min: 0, max: 1, step: 1, def: 1, unit: 'chain' } } },
  down: { code: 3, name: '내리막', a: { h: len(20, 400, 80, '높이'), deg: deg(15, 60, 35, '가파르기') } },
  drop: { code: 4, name: '급낙하', a: { h: len(60, 500, 180, '높이'), deg: deg(60, 90, 80, '가파르기') } },
  curve: { code: 5, name: '커브', a: { ang: deg(15, 270, 90, '꺾기', 15), r: len(35, 200, 80, '크기', 5), h: len(-200, 200, 0, '높이 변화'), bank: deg(0, 80, 40, '기울임'), dir: side() } },
  helix: { code: 6, name: '나선', a: { ang: deg(360, 1440, 720, '도는 양', 90), r: len(40, 130, 60, '크기', 5), h: len(-300, 300, -80, '높이 변화'), bank: deg(0, 80, 55, '기울임'), dir: side() } },
  hills: { code: 7, name: '낙타 언덕', a: { h: len(20, 200, 60, '높이'), len: len(100, 500, 200), n: num(1, 4, 1, '언덕 수') } },
  loop: { code: 8, name: '360도 루프', a: { h: len(80, 420, 160, '크기'), n: num(1, 3, 1, '도는 횟수'), dir: side('나가는 쪽') } },
  cork: { code: 9, name: '스크류', a: { h: len(50, 260, 100, '크기'), len: len(160, 440, 240, '한 바퀴 길이'), n: num(1, 5, 1, '도는 횟수'), dir: side('도는 쪽') } },
  roll: { code: 10, name: '제자리 롤', a: { len: len(120, 340, 180, '한 바퀴 길이'), n: num(1, 4, 1, '도는 횟수'), dir: side('도는 쪽') } },
  zerog: { code: 11, name: '무중력 롤', a: { h: len(30, 200, 70, '높이'), len: len(220, 570, 300), dir: side('도는 쪽') } },
  immel: { code: 12, name: '임멜만', a: { h: len(80, 380, 150, '높이'), dir: side('도는 쪽') } },
  dive: { code: 13, name: '다이브 루프', a: { h: len(80, 380, 150, '높이'), dir: side('도는 쪽') } },
  cobra: { code: 14, name: '코브라 롤', a: { h: len(90, 380, 150, '크기'), dir: side() } },
  boost: { code: 15, name: '급발진', a: { len: len(80, 300, 140), v: { name: '빠르기', min: 20, max: 100, step: 5, def: 60, unit: 'v' } } },
  brake: { code: 16, name: '브레이크', a: { len: len(60, 300, 100), v: { name: '빠르기', min: 10, max: 50, step: 5, def: 20, unit: 'v' } } },
  hold: { code: 17, name: '멈칫 구간', a: { sec: { name: '멈추는 시간', min: 1, max: 4, step: 1, def: 2, unit: 'sec' } } },
  splash: { code: 18, name: '물보라', a: { len: len(120, 400, 200) } },
  sway: { code: 19, name: 'S자 커브', a: { len: len(120, 500, 240), w: len(20, 200, 60, '옆으로'), bank: deg(0, 70, 35, '기울임'), dir: side() } },
  join: { code: 20, name: '역으로 잇기', a: {} },
};
export const BY_CODE = Object.fromEntries(Object.entries(TYPES).map(([k, t]) => [t.code, k]));
/** 조각에 얹는 장식. 비트로 적는다. */
export const DECOR = { tunnel: 1, rings: 2, confetti: 4, flame: 8, photo: 16, bubbles: 32 };

/** 값을 정해진 범위와 간격에 맞춘다. 모자란 값은 기본값. */
export function tidy(k, a = {}) {
  const out = {};
  for (const [key, d] of Object.entries(TYPES[k].a)) {
    const v = Number.isFinite(a[key]) ? a[key] : d.def;
    out[key] = clamp(d.min + Math.round((v - d.min) / d.step) * d.step, d.min, d.max);
  }
  if (k === 'curve' || k === 'helix') { const most = Math.floor(steepest(out) / 10) * 10; out.h = clamp(out.h, -most, most) || 0; }      // 짧은 커브가 절벽이 되지 않게
  if (LONG.has(k)) { const q = TYPES[k].a.len; while (out.len < q.max && tight(k, out) < .24) out.len = min(q.max, out.len + q.step); while (out.h > TYPES[k].a.h?.min && tight(k, out) < .24) out.h -= 10; }      // 너무 급하게 휘지 않게 길이를 늘린다
  return out;
}
const steepest = a => { const l = a.ang * PI / 180 * a.r; return l * clamp(l / 80, .3, .75) + 1e-6; }, LONG = new Set(['hills', 'cork', 'roll', 'zerog', 'sway']), narrow = new Map();
function tight(k, a) { const key = k + Object.values(a).join(); let r = narrow.get(key); if (r === undefined) { if (narrow.size > 4000) narrow.clear(); narrow.set(key, r = tightest(shapeOf(k, a))); } return r; }

/** 이어진 두 조각이 함께 기울어 있을 수 있는지: 같은 쪽으로 도는 커브면 이음매에서 다시 서지 않는다. */
export const leanOf = p => p.k === 'curve' || p.k === 'helix' ? (p.a.dir ? 1 : -1) * p.a.bank : 0;
export const jointLean = (a, b) => { const x = a ? leanOf(a) : 0, y = b ? leanOf(b) : 0; return x * y > 0 ? (abs(x) < abs(y) ? x : y) : 0; };

// ---------- 오르내리막 ----------
function rise(total, R) { const t = turn(total, R), n = 200, h = t.L / n; let y = 0; for (let i = 0; i < n; i++) y += sin(t.at((i + .5) * h)) * h; return y; }
const slopes = new Map();
function slope(H, angle) {
  const key = H * 1000 + angle;
  if (slopes.has(key)) return slopes.get(key);
  const h = abs(H) / 100, down = H < 0, crest = clamp(.26 * h + .2, .3, .9), valley = clamp(.42 * h + .2, .35, 1.3);
  let q = angle * RAD, R0 = down ? crest : valley, R1 = down ? valley : crest, a = rise(q, R0), b = rise(q, R1);
  if (a + b > h) {                                         // 높이가 모자라면 덜 가파르게 한다
    let lo = .01, hi = q;
    for (let i = 0; i < 40; i++) { q = (lo + hi) / 2; a = rise(q, R0); b = rise(q, R1); if (a + b > h) hi = q; else lo = q; }
  }
  const A = turn(q, R0), B = turn(q, R1), hold = max(0, (h - a - b) / sin(q)), L = A.L + hold + B.L, sign = down ? -1 : 1;
  const out = { L, at: s => sign * (s < A.L ? A.at(s) : s < A.L + hold ? q : q - B.at(s - A.L - hold)) };
  slopes.set(key, out);
  return out;
}

// ---------- 커브 ----------
function bend(ang, r, h, dir, b0, b1, bank) {
  const total = ang * RAD, R = r / 100, H = clamp(h, -steepest({ ang, r }), steepest({ ang, r })) / 100, t = turn(total, R, min(.55, .5 / total)), L = t.L, sgn = dir ? 1 : -1, q = clamp(.5 / L, .12, .45), full = sgn * bank * RAD, edge = min(.4, .55 / L);
  const lean = u => { const a = smooth(u / edge), b = smooth((1 - u) / edge); return b0 * RAD * (1 - a) + b1 * RAD * (1 - b) + full * (a + b - 1); };
  const dy = u => (ease(u + 1e-5, q) - ease(u - 1e-5, q)) / 2e-5 * H / L;
  // 평면도의 길이 s 로 적은 것을 실제 길이로 바꾼다
  const M = max(80, Math.ceil(L / .006)), step = L / M, P = new Float64Array(M * 3 + 3), T = new Float64Array(M * 3 + 3), U = new Float64Array(M * 3 + 3);
  for (let i = 0; i <= M; i++) {
    const s = i * step, u = i / M, w = sgn * t.at(s), pitch = Math.atan(H ? dy(u) : 0), k = i * 3, r2 = lean(u);
    P[k + 1] = H * ease(u, q);
    T[k] = cos(pitch) * cos(w); T[k + 1] = sin(pitch); T[k + 2] = cos(pitch) * sin(w);
    const nx = -sin(pitch) * cos(w), ny = cos(pitch), nz = -sin(pitch) * sin(w);
    U[k] = cos(r2) * nx - sin(r2) * sin(w); U[k + 1] = cos(r2) * ny; U[k + 2] = cos(r2) * nz + sin(r2) * cos(w);
    if (i < M) { const m = sgn * t.at(s + step / 2), e = sgn * t.at(s + step); P[k + 3] = P[k] + step / 6 * (cos(w) + 4 * cos(m) + cos(e)); P[k + 5] = P[k + 2] + step / 6 * (sin(w) + 4 * sin(m) + sin(e)); }
  }
  return even(P, T, U, M);
}

// ---------- 뒤집기 ----------
const ramp = (u, a) => smooth(min(1, u / a));
const normal = (w, total, n = 4000) => { let s = 0; for (let i = 0; i < n; i++) s += w((i + .5) / n) / n; return total / s; };
let unitLoop, unitHalf, unitCobra;
/** 위가 좁고 아래가 넓은 물방울 모양의 루프 한 바퀴. 크기 1 */
function loopShape() {
  if (unitLoop) return unitLoop;
  const w = u => ramp(u, .1) * ramp(1 - u, .1) * (.4 + .6 * sin(PI * u) ** 2), k = normal(w, 2 * PI), g = spinPath(u => [w(u) * k, 0], 2400);
  let top = 0;
  for (let i = 0; i <= g.M; i++) top = max(top, g.P[i * 3 + 1]);
  const at = u => { const x = clamp(u, 0, 1) * g.M, i = min(g.M - 1, Math.floor(x)), f = x - i, a = i * 3; return [0, 1].map(j => (g.P[a + j] + (g.P[a + 3 + j] - g.P[a + j]) * f) / top).concat([0, 1].map(j => g.U[a + j] + (g.U[a + 3 + j] - g.U[a + j]) * f)); };
  return unitLoop = { at, long: g.P[g.M * 3] / top, size: 1 / top, g, top };
}
function halfShape() {
  if (unitHalf) return unitHalf;
  const w = u => ramp(u, .16) * ramp(1 - u, .2) * (.36 + .64 * sin(PI * u / 2) ** 2), k = normal(w, PI), g = spinPath(u => [w(u) * k, 0], 1600);
  return unitHalf = { ...g, top: g.P[g.M * 3 + 1] };
}
/** 코브라 롤의 앞 절반. 고개를 들며 뒤집히다가 옆을 보며 바로 선다. 뒤 절반은 거울에 비춘 것이다. */
function cobraShape() {
  if (unitCobra) return unitCobra;
  const wp = u => ramp(u, .14) * (.42 + .58 * sin(PI * min(1, u * 1.15) / 2) ** 2), wr = u => smooth((u - .65) / .12) * smooth((1 - u) / .12), kp = normal(wp, 1), kr = normal(wr, 1);
  const end = (p, r, M = 500) => { const g = spinPath(u => [wp(u) * kp * p, wr(u) * kr * r], M); return g; };
  let p = 5.25, r = 1.9;
  for (let i = 0; i < 30; i++) {                          // 가운데에서 정확히 옆(z)을 보게 두 값을 찾는다
    const f = (a, b) => { const g = end(a, b), e = g.M * 3; return [g.T[e], g.T[e + 1]]; }, o = f(p, r), dp = f(p + 1e-4, r), dr = f(p, r + 1e-4);
    const a = (dp[0] - o[0]) / 1e-4, b = (dr[0] - o[0]) / 1e-4, c = (dp[1] - o[1]) / 1e-4, d = (dr[1] - o[1]) / 1e-4, D = a * d - b * c;
    if (abs(o[0]) + abs(o[1]) < 1e-10 || abs(D) < 1e-9) break;
    const x = (o[0] * d - o[1] * b) / D, y = (a * o[1] - c * o[0]) / D, k = min(1, .4 / hypot(x, y));
    p -= x * k; r -= y * k;
  }
  const g = end(p, r, 1200), M = g.M, z = g.T[M * 3 + 2] > 0 ? 1 : -1, P = new Float64Array(M * 6 + 3), T = P.slice(), U = P.slice(), mid = g.P[M * 3 + 2];
  // 마지막에 남은 아주 작은 오차를 없애려고 가운데의 방향을 똑바로 놓는다
  for (let i = 0; i <= M; i++) for (let j = 0; j < 3; j++) {
    const a = i * 3 + j, b = (2 * M - i) * 3 + j, f = j === 2 ? -1 : 1;
    P[a] = g.P[a] * (j === 2 ? z : 1); T[a] = g.T[a] * (j === 2 ? z : 1); U[a] = g.U[a] * (j === 2 ? z : 1);
    P[b] = j === 2 ? (2 * mid - g.P[a]) * z : g.P[a]; T[b] = -f * g.T[a] * (j === 2 ? z : 1); U[b] = f * g.U[a] * (j === 2 ? z : 1);
  }
  let top = 0;
  for (let i = 0; i <= 2 * M; i++) top = max(top, P[i * 3 + 1]);
  return unitCobra = { P, T, U, M: 2 * M, top, p, r, miss: hypot(g.T[M * 3], g.T[M * 3 + 1]), up: g.U[M * 3 + 1] };
}

/** 루프가 제 몸에 닿지 않게 옆으로 비키는 거리(m) */
const ASIDE = .36;

const MAKE = {
  station: () => heading(() => [0, 0, 0], STATION / 100),
  straight: a => heading(() => [0, 0, 0], a.len / 100),
  up: a => { const s = slope(a.h, a.deg); return heading(x => [0, s.at(x), 0], s.L); },
  down: a => { const s = slope(-a.h, a.deg); return heading(x => [0, s.at(x), 0], s.L); },
  curve: (a, b0, b1) => bend(a.ang, a.r, a.h, a.dir, b0, b1, a.bank),
  helix: (a, b0, b1) => bend(a.ang, a.r, a.h, a.dir, b0, b1, a.bank),
  hills: a => {
    const L = a.len / 100, H = a.h / 100, bump = u => { const x = u - Math.floor(u); return u <= 0 || u >= a.n ? 0 : 64 * (x * (1 - x)) ** 3; };
    return explicit(u => [u * L * a.n, H * bump(u * a.n), 0, 0, 1, 0], (L + H * 2) * a.n);
  },
  loop: a => {
    const s = loopShape(), H = a.h / 100, z = a.dir ? 1 : -1, n = a.n, wide = ASIDE;
    return explicit(u => {
      const v = u * n, i = clamp(Math.floor(v), 0, n - 1), [x, y, ux, uy] = s.at(v - i), over = v < 0 ? v : v > n ? v - n : 0;
      return [(x + s.long * i + over * s.size * .5) * H, y * H, z * wide * n * ease(u, .4 / n), ux, uy, 0];
    }, s.size * H * n);
  },
  cork: a => {
    const R = a.h / 200, L = a.len / 100 * a.n, z = a.dir ? 1 : -1, q = .42 / a.n;
    return explicit(u => { const f = 2 * PI * a.n * ease(u, q); return [L * u, R * (1 - cos(f)), z * R * sin(f), 0, cos(f), -z * sin(f)]; }, L + 2 * PI * R * a.n);
  },
  zerog: a => {
    const L = a.len / 100, H = a.h / 100, z = a.dir ? 1 : -1;
    return explicit(u => { const x = clamp(u, 0, 1), f = 2 * PI * ease(u, .45), y = H * 64 * (x * (1 - x)) ** 3 + HEART; return [L * u, y - HEART * cos(f), z * HEART * sin(f), 0, cos(f), -z * sin(f)]; }, L + H * 2);
  },
  roll: a => {
    const L = a.len / 100 * a.n, z = a.dir ? 1 : -1;
    return explicit(u => { const f = 2 * PI * a.n * ease(u, .42 / a.n); return [L * u, HEART * (1 - cos(f)), z * HEART * sin(f), 0, cos(f), -z * sin(f)]; }, L);
  },
  immel: a => {
    const s = halfShape(), H = a.h / 100 + 2 * HEART, k = H / s.top, z = a.dir ? 1 : -1, M = s.M, L = max(.8, H * .62), m = Math.ceil(L / .006), N = M + m, P = new Float64Array(N * 3 + 3), T = P.slice(), U = P.slice(), e = M * 3;
    for (let i = 0; i <= M * 3 + 2; i++) { P[i] = s.P[i] * k; T[i] = s.T[i]; U[i] = s.U[i]; }
    for (let i = 1; i <= m; i++) {                         // 뒤집힌 채 반대로 가며 가슴을 가운데에 두고 반 바퀴 돌아 선다
      const u = i / m, f = PI * ease(u, .45), df = PI * (ease(u + 1e-5, .45) - ease(u - 1e-5, .45)) / 2e-5 / L, o = e + i * 3, y0 = P[e + 1] - HEART;
      P[o] = P[e] - L * u; P[o + 1] = y0 + HEART * cos(f); P[o + 2] = z * HEART * sin(f);
      const v = [-1, -HEART * sin(f) * df, z * HEART * cos(f) * df], l = hypot(...v), w = [0, -cos(f), -z * sin(f)], d = (v[1] * w[1] + v[2] * w[2]) / l;
      for (let j = 0; j < 3; j++) { T[o + j] = v[j] / l; U[o + j] = w[j] - v[j] / l * d; }
      const g = hypot(U[o], U[o + 1], U[o + 2]);
      for (let j = 0; j < 3; j++) U[o + j] /= g;
    }
    return even(P, T, U, N);
  },
  cobra: a => { const s = cobraShape(); return scaled(s, a.h / 100 / s.top, !a.dir); },
  sway: a => {
    const L = a.len / 100, W = a.w / 100, z = a.dir ? 1 : -1, b = a.bank * RAD;
    return explicit(u => { const x = clamp(u, 0, 1), r = z * b * sin(2 * PI * x) * smooth(min(x, 1 - x) / .18); return [L * u, 0, z * W * smooth(u), 0, cos(r), sin(r)]; }, L + W);
  },
};
MAKE.drop = MAKE.down;
MAKE.boost = MAKE.brake = MAKE.splash = MAKE.straight;
MAKE.hold = () => heading(() => [0, 0, 0], 1.8);
MAKE.dive = a => reversed(MAKE.immel(a));

const cache = new Map();
/** 조각의 모양(원점 기준). b0, b1 은 앞뒤 이음매의 기울임(도). */
export function shapeOf(k, a, b0 = 0, b1 = 0) {
  const key = `${k}|${Object.values(a).join()}|${b0}|${b1}`;
  let g = cache.get(key);
  if (!g) {
    if (cache.size > 1500) cache.clear();
    cache.set(key, g = MAKE[k](a, b0, b1));
  }
  return g;
}

/** 두 자리를 매끄럽게 잇는 길(5차 곡선). 이미 나란하면 곧은 레일이 된다. from, to: {x, y, z, yaw}. 세상 좌표로 준다. */
export function joinShape(from, to) {
  const d = [to.x - from.x, to.y - from.y, to.z - from.z], far = hypot(...d), off = abs(Math.atan2(sin(to.yaw - from.yaw), cos(to.yaw - from.yaw)));
  const m = max(.05, far * (1 + .22 * off * off)), v0 = [cos(from.yaw) * m, 0, sin(from.yaw) * m], v1 = [cos(to.yaw) * m, 0, sin(to.yaw) * m], p0 = [from.x, from.y, from.z];
  const f = u => { const a = u * u * u, b = a * u, c = b * u, h1 = u - 6 * a + 8 * b - 3 * c, h2 = 10 * a - 15 * b + 6 * c, h3 = -4 * a + 7 * b - 3 * c; return [0, 1, 2].map(j => p0[j] + v0[j] * h1 + d[j] * h2 + v1[j] * h3); };
  const bank = u => { if (u <= 0 || u >= 1) return 0; const h = 1e-3, a = f(u - h), b = f(u), c = f(u + h), x1 = b[0] - a[0], z1 = b[2] - a[2], x2 = c[0] - b[0], z2 = c[2] - b[2], l = hypot(x1, z1) || 1e-9; return clamp((x1 * z2 - z1 * x2) / (l * l * l) * 38 * RAD, -.8, .8) * smooth(min(u, 1 - u) / .25); };
  return explicit(u => { const p = f(u), q = f(u + 1e-3), x = q[0] - p[0], z = q[2] - p[2], l = hypot(x, z) || 1e-9, r = bank(u); return [...p, -z / l * sin(r), cos(r), x / l * sin(r)]; }, far * 1.3 + .1);
}
/** 가장 급하게 휜 곳의 반지름(m) */
export function tightest(g) {
  let k = 0;
  for (let i = 3; i <= g.n * 3; i += 3) k = max(k, hypot(g.t[i] - g.t[i - 3], g.t[i + 1] - g.t[i - 2], g.t[i + 2] - g.t[i - 1]) / g.ds);
  return 1 / max(k, 1e-6);
}
