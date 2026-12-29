// 설계(조각의 목록)를 이어 붙여 레일 하나로 만든다. 화면과 상관없는 순수 계산이다.
import { STATION, TYPES, jointLean, joinShape, shapeOf, tidy } from './pieces.js';
import { DS } from './shape.js';

export const BIG = 5;                                     // 화면에 적는 크기는 실제의 다섯 배(탄 사람이 작아진 만큼)
export const MOST = 80, LONG = 200;                       // 손으로 붙일 수 있는 조각의 수, 저절로 이은 것까지 더해 읽을 수 있는 수(255 아래)
const { sin, cos, PI, hypot, min } = Math;

/** 새 설계. st: 역이 시작하는 자리(cm)와 방향(도). 방향 0 은 +x, 90 은 +z(평면도의 아래). */
export const blank = (st = { x: 560, z: 335, y: 20, yaw: 0 }) => ({ name: '', st: { ...st }, open: 0, night: 0, train: { kind: 0, color: 0, cars: 4 }, rail: 0, pieces: [] });
export const piece = (k, a = {}, more = {}) => ({ k, a: tidy(k, a), d: 0, ...more });
export const isClosed = d => d.pieces.length > 0 && d.pieces[d.pieces.length - 1].k === 'join';
export const clone = d => ({ ...d, st: { ...d.st }, train: { ...d.train }, pieces: d.pieces.map(p => ({ ...p, a: { ...p.a } })) });

export const startOf = d => ({ x: d.st.x / 100, y: d.st.y / 100, z: d.st.z / 100, yaw: d.st.yaw * PI / 180 });
/** 조각을 이어 붙였을 때의 끝 자리 */
export function after(at, g) {
  const c = cos(at.yaw), s = sin(at.yaw);
  return { x: at.x + g.end.x * c - g.end.z * s, y: at.y + g.end.y, z: at.z + g.end.x * s + g.end.z * c, yaw: at.yaw + g.end.yaw };
}
/** 조각을 세상 자리로 옮긴 점들 */
export function placed(g, at) {
  const c = cos(at.yaw), s = sin(at.yaw), m = g.p.length, p = new Float64Array(m), t = new Float64Array(m), u = new Float64Array(m);
  for (let i = 0; i < m; i += 3) {
    p[i] = at.x + g.p[i] * c - g.p[i + 2] * s; p[i + 1] = at.y + g.p[i + 1]; p[i + 2] = at.z + g.p[i] * s + g.p[i + 2] * c;
    t[i] = g.t[i] * c - g.t[i + 2] * s; t[i + 1] = g.t[i + 1]; t[i + 2] = g.t[i] * s + g.t[i + 2] * c;
    u[i] = g.u[i] * c - g.u[i + 2] * s; u[i + 1] = g.u[i + 1]; u[i + 2] = g.u[i] * s + g.u[i + 2] * c;
  }
  return { n: g.n, ds: g.ds, len: g.len, p, t, u };
}

/** 조각마다의 세상 점들. parts[0] 은 역이다. */
export function assemble(d) {
  let at = startOf(d);
  const parts = [], st = placed(shapeOf('station', {}), at);
  parts.push({ k: 'station', a: {}, d: 0, at, g: st, i: -1 });
  at = after(at, shapeOf('station', {}));
  d.pieces.forEach((q, i) => {
    if (q.k === 'join') {
      const g = joinShape(at, startOf(d));
      parts.push({ ...q, at, g, i });
      at = startOf(d);
      return;
    }
    const g = shapeOf(q.k, q.a, jointLean(d.pieces[i - 1], q), jointLean(q, d.pieces[i + 1]));
    parts.push({ ...q, at, g: placed(g, at), i });
    at = after(at, g);
  });
  return { parts, end: at };
}

/** 달릴 수 있는 레일. at(s, out) 으로 아무 자리나 읽는다. */
export function build(d) {
  const { parts, end } = assemble(d), closed = isClosed(d);
  let n = 0;
  for (const q of parts) n += q.g.n;
  const P = new Float64Array(n * 3 + 3), T = P.slice(), U = P.slice(), K = P.slice(), S = new Float64Array(n + 1), W = new Uint8Array(n + 1);
  let o = 0, s = 0;
  parts.forEach((q, w) => {
    q.s0 = s; q.i0 = o;
    P.set(q.g.p, o * 3); T.set(q.g.t, o * 3); U.set(q.g.u, o * 3);
    for (let i = 0; i <= q.g.n; i++) { S[o + i] = s + i * q.g.ds; W[o + i] = w; }
    o += q.g.n; s += q.g.len;
    q.s1 = s; q.i1 = o;
  });
  const L = s;
  for (let i = 0; i <= n; i++) {                           // 휘는 정도(방향이 있는 값)
    const a = i === 0 ? closed ? n - 1 : 0 : i - 1, b = i === n ? closed ? 1 : n : i + 1, h = (i === 0 && closed ? S[n] - S[n - 1] + S[1] : i === n && closed ? S[n] - S[n - 1] + S[1] : S[b] - S[a]) || 1;
    for (let j = 0; j < 3; j++) K[i * 3 + j] = (T[b * 3 + j] - T[a * 3 + j]) / h;
  }
  const lut = new Uint32Array(Math.ceil(L / DS) + 2);
  for (let i = 0, k = 0; k < lut.length; k++) { while (i < n - 1 && S[i + 1] <= k * DS) i++; lut[k] = i; }
  const find = x => { let i = lut[min(lut.length - 1, Math.floor(x / DS))]; while (i < n - 1 && S[i + 1] <= x) i++; while (i > 0 && S[i] > x) i--; return i; };
  const wrap = x => closed ? ((x % L) + L) % L : x < 0 ? 0 : x > L ? L : x;
  /** 자리 s 의 자리(p), 방향(t), 위(u), 휨(k), 조각 번호(w) */
  const at = (x, out = { p: [0, 0, 0], t: [0, 0, 0], u: [0, 0, 0], k: [0, 0, 0], w: 0 }) => {
    x = wrap(x);
    const i = find(x), h = S[i + 1] - S[i], f = h > 0 ? (x - S[i]) / h : 0, a = i * 3;
    const f2 = f * f, f3 = f2 * f, h0 = 2 * f3 - 3 * f2 + 1, h1 = (f3 - 2 * f2 + f) * h, h2 = 3 * f2 - 2 * f3, h3 = (f3 - f2) * h;
    for (let j = 0; j < 3; j++) {
      out.p[j] = h0 * P[a + j] + h1 * T[a + j] + h2 * P[a + 3 + j] + h3 * T[a + 3 + j];
      out.t[j] = T[a + j] + (T[a + 3 + j] - T[a + j]) * f;
      out.u[j] = U[a + j] + (U[a + 3 + j] - U[a + j]) * f;
      out.k[j] = K[a + j] + (K[a + 3 + j] - K[a + j]) * f;
    }
    const lt = hypot(...out.t);
    out.t[0] /= lt; out.t[1] /= lt; out.t[2] /= lt;
    const q = out.u[0] * out.t[0] + out.u[1] * out.t[1] + out.u[2] * out.t[2];
    out.u[0] -= out.t[0] * q; out.u[1] -= out.t[1] * q; out.u[2] -= out.t[2] * q;
    const lu = hypot(...out.u);
    out.u[0] /= lu; out.u[1] /= lu; out.u[2] /= lu;
    out.w = W[i];
    return out;
  };
  return { d, parts, end, closed, L, n, P, T, U, K, S, W, at, wrap, find, partAt: x => parts[W[find(wrap(x))]] };
}

/** 뒤집힌 횟수: 똑바로 있다가 거꾸로 되는 때마다 한 번 */
export function flips(t, a = 0, b = t.n) {
  let c = 0, up = true;
  for (let i = a; i <= b; i++) { const y = t.U[i * 3 + 1]; if (up && y < -.35) { c++; up = false; } else if (!up && y > .35) up = true; }
  return c;
}
export const label = q => q.k === 'station' ? '역' : TYPES[q.k].name;
export { STATION };
