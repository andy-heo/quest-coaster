// 조각과 코스의 작은 그림(SVG). 실제 레일의 모양을 비스듬히 내려다본 그대로 그린다.
import { shapeOf, tidy } from './core/pieces.js';

const { cos, sin, min, max, hypot, PI } = Math;
/** g: {n, p, u, t}. 비스듬히 본 레일을 먼 곳부터 그린다. */
function strip(g, { w = 64, h = 44, az = -.55, el = .42, wide = .06, steps = 44, rail = '#1823B4', tie = '#A9B1EE', line = 1.7, pad = 5, casing = '#fff', marks = null, flat = false } = {}) {
  const ca = cos(az), sa = sin(az), ce = cos(el), se = sin(el), see = v => [v[0] * ca - v[2] * sa, -(v[1] * ce) + (v[0] * sa + v[2] * ca) * se, (v[0] * sa + v[2] * ca) * ce + v[1] * se], pts = [];
  let lo = [1e9, 1e9], hi = [-1e9, -1e9];
  for (let k = 0; k <= steps; k++) { const i = Math.round(k / steps * g.n) * 3; for (let j = 0; j < 1; j++) { const q = see([g.p[i], g.p[i + 1], g.p[i + 2]]); lo = [min(lo[0], q[0]), min(lo[1], q[1])]; hi = [max(hi[0], q[0]), max(hi[1], q[1])]; } }
  const size = max((hi[0] - lo[0]) / (w - pad * 2), (hi[1] - lo[1]) / (h - pad * 2), .012), half = wide * size * w * .55, ox = w / 2 - (lo[0] + hi[0]) / 2 / size, oy = h / 2 - (lo[1] + hi[1]) / 2 / size;
  for (let k = 0; k <= steps; k++) {
    const i = Math.round(k / steps * g.n) * 3, t = [g.t[i], g.t[i + 1], g.t[i + 2]], u = [g.u[i], g.u[i + 1], g.u[i + 2]], r = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]], p = [g.p[i], g.p[i + 1], g.p[i + 2]];
    const f = s => { const q = see(p.map((v, j) => v + r[j] * half * s)); return [q[0] / size + ox, q[1] / size + oy, q[2]]; };
    pts.push({ a: f(-1), b: f(1), z: f(0)[2], i });
  }
  const d = (k, c) => { const A = pts[k][c], B = pts[k + 1][c], P = pts[max(0, k - 1)][c], N = pts[min(steps, k + 2)][c], n = v => v.toFixed(1); return `M${n(A[0])} ${n(A[1])}C${n(A[0] + (B[0] - P[0]) / 6)} ${n(A[1] + (B[1] - P[1]) / 6)} ${n(B[0] - (N[0] - A[0]) / 6)} ${n(B[1] - (N[1] - A[1]) / 6)} ${n(B[0])} ${n(B[1])}`; };
  const order = [...Array(steps).keys()].sort((x, y) => pts[x].z + pts[x + 1].z - pts[y].z - pts[y + 1].z), out = [];
  for (const k of order) {
    const m = pts[k], tieC = marks?.(k / steps) ?? tie, both = d(k, 'a') + d(k, 'b');
    if (casing) out.push(`<path d="${both}" stroke="${casing}" stroke-width="${line * 2.4}" stroke-linecap="butt"/>`);
    if (!flat && k % (steps > 60 ? 1 : 2) === 0) out.push(`<path d="M${m.a[0].toFixed(1)} ${m.a[1].toFixed(1)}L${m.b[0].toFixed(1)} ${m.b[1].toFixed(1)}" stroke="${tieC}" stroke-width="${line * 1.05}"/>`);
    out.push(`<path d="${both}" stroke="${rail}" stroke-width="${line}"/>`);
  }
  const e = pts[steps], s = pts[steps - 1], c = q => [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2], E = c(e), S = c(s), l = hypot(E[0] - S[0], E[1] - S[1]) || 1;
  return { body: out.join(''), end: E, dir: [(E[0] - S[0]) / l, (E[1] - S[1]) / l], start: c(pts[0]) };
}
const wrap = (body, w, h, cls) => `<svg class="${cls}" viewBox="0 0 ${w} ${h}" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const arrow = ([x, y], [a, b], c = '#FF7A1A', s = 4.2) => `<path d="M${(x + a * s * 1.5).toFixed(1)} ${(y + b * s * 1.5).toFixed(1)}L${(x - b * s).toFixed(1)} ${(y + a * s).toFixed(1)}L${(x + b * s).toFixed(1)} ${(y - a * s).toFixed(1)}Z" fill="${c}"/>`;

const LOOK = { loop: { az: -.35, el: .25 }, cork: { az: -.45, el: .3 }, roll: { az: -.35, el: .35, wide: .11 }, zerog: { az: -.35, el: .3, wide: .09 }, immel: { az: -.45, el: .3 }, dive: { az: -.45, el: .3 }, cobra: { az: -1.0, el: .35 }, curve: { az: -.2, el: .85 }, sway: { az: -.2, el: .75 }, helix: { az: -.4, el: .55 }, up: { az: -.25, el: .3 }, down: { az: -.25, el: .3 }, drop: { az: -.25, el: .25 }, hills: { az: -.3, el: .3 } };
const SHOW = { up: { h: 100 }, down: { h: 100, deg: 35 }, drop: { h: 180, deg: 85 }, hills: { h: 60, len: 160, n: 2 }, cork: { h: 100, len: 220, n: 2 }, roll: { len: 180, n: 1 }, straight: { len: 160 }, boost: { len: 160 }, brake: { len: 160 }, splash: { len: 160 }, helix: { ang: 720, h: -110, r: 50 } };
const memo = new Map();
/** 조각 단추의 그림 */
export function pieceArt(k, a = {}, w = 64, h = 44) {
  const key = k + JSON.stringify(a) + w;
  if (!memo.has(key)) {
    const g = shapeOf(k, tidy(k, { ...SHOW[k], ...a })), hot = { up: q => a.chain === 0 ? null : '#FF7A1A', boost: q => (Math.floor(q * 9) % 3 === 0 ? '#FF7A1A' : '#5C8CFF'), brake: () => '#E3262E' }[k];
    const s = strip(g, { w, h, steps: ['cork', 'cobra', 'helix', 'loop'].includes(k) ? 56 : 28, marks: hot, wide: .055, ...LOOK[k] });
    let over = arrow(s.end, s.dir);
    if (k === 'splash') { const [x, y] = [w / 2, h / 2]; over += `<path d="M${x - 9} ${y - 6}q-3-8-9-8M${x + 3} ${y - 8}q3-9 9-9M${x - 3} ${y - 9}v-7" stroke="#18A9E6" stroke-width="2.4"/>`; }
    if (k === 'hold') over += `<g stroke="#FF7A1A" stroke-width="3"><path d="M${w / 2 - 4} 5v9M${w / 2 + 4} 5v9"/></g>`;
    if (k === 'boost') over += `<path d="M${w / 2 - 9} 6l5 4-5 4M${w / 2 - 1} 6l5 4-5 4" stroke="#FF7A1A" stroke-width="2.6"/>`;
    if (k === 'brake') over += `<path d="M${w / 2 - 6} 5h12v9h-12z" stroke="#E3262E" stroke-width="2.4"/>`;
    memo.set(key, wrap(s.body + over, w, h, 'art'));
  }
  return memo.get(key);
}
/** 코스 전체의 그림. track: build() 의 결과. 작게 그려도 루프와 언덕이 보이게 높이를 키우고 굵은 선 하나로 그린다. */
export function courseArt(track, { w = 160, h = 96, color = '#1823B4', line = w > 200 ? 3 : 3.6 } = {}) {
  const steps = min(320, Math.round(track.L * 7)), pad = line * 1.6, P = [...Array(steps + 1)].map((_, k) => { const i = Math.round(k / steps * track.n) * 3; return [track.P[i], track.P[i + 1] * 1.7, track.P[i + 2]]; });
  const view = (az, el) => { const ca = cos(az), sa = sin(az), ce = cos(el), se = sin(el); return (x, y, z) => [x * ca - z * sa, (x * sa + z * ca) * se - y * ce, (x * sa + z * ca) * ce + y * se]; };
  let best = null;
  for (let az = -1.2; az < 1.25; az += .1) for (const el of [.5, .7]) {      // 그림 칸에 가장 크게 들어오는 쪽에서 본다
    const see = view(az, el); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const p of P) for (const q of [see(...p), see(p[0], 0, p[2])]) { x0 = min(x0, q[0]); x1 = max(x1, q[0]); y0 = min(y0, q[1]); y1 = max(y1, q[1]); }
    const size = max((x1 - x0) / (w - pad * 2), (y1 - y0) / (h - pad * 2), .012);
    if (!best || size < best.size) best = { size, see, x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  }
  const put = (...p) => { const q = best.see(...p); return [(q[0] - best.x) / best.size + w / 2, (q[1] - best.y) / best.size + h / 2, q[2]]; }, n = q => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`;
  const top = P.map(p => put(...p)), low = P.map(p => put(p[0], 0, p[2])), order = [...Array(steps).keys()].sort((x, y) => top[x][2] - top[y][2]);
  const body = [`<path d="M${low.map(n).join('L')}" stroke="#7D87B4" stroke-opacity=".22" stroke-width="${line}"/>`];
  for (let k = 0; k < steps; k += 7) body.push(`<path d="M${n(top[k])}L${n(low[k])}" stroke="#7D87B4" stroke-opacity=".3" stroke-width="${line * .28}"/>`);
  for (const k of order) { const d = `M${n(top[k])}L${n(top[k + 1])}`; body.push(`<path class="casing" d="${d}" stroke-width="${line * 1.9}" stroke-linecap="butt"/><path d="${d}" stroke="${color}" stroke-width="${line}"/>`); }
  return wrap(`${body.join('')}<circle cx="${top[0][0].toFixed(1)}" cy="${top[0][1].toFixed(1)}" r="${line * 1.5}" fill="#FF7A1A" stroke="#fff" stroke-width="${line * .5}"/>`, w, h, 'map');
}
/** 장식 단추의 그림 */
export const DECOR_ART = {
  tunnel: '<path d="M10 38V24a14 14 0 0 1 28 0v14M20 38V24a14 14 0 0 1 28 0v14" stroke="#1823B4" stroke-width="3"/><path d="M24 10h10" stroke="#1823B4" stroke-width="3"/><path d="M15 12.5l10 0M44 15l-10-3" stroke="#FF7A1A" stroke-width="3"/>',
  rings: '<ellipse cx="18" cy="24" rx="7" ry="14" stroke="#FF4D6A" stroke-width="3"/><ellipse cx="32" cy="24" rx="7" ry="14" stroke="#FFB020" stroke-width="3"/><ellipse cx="46" cy="24" rx="7" ry="14" stroke="#24C56B" stroke-width="3"/>',
  confetti: '<path d="M12 38l8-20 12 12z" fill="#FFC21A" stroke="#1823B4" stroke-width="2.4"/><path d="M32 10l3 5M46 20l-5 2M40 8l-1 6M50 32l-6-2" stroke="#FF4D6A" stroke-width="3"/><path d="M27 8l1 4M52 12l-4 4M44 38l-3-4" stroke="#24C56B" stroke-width="3"/>',
  flame: '<path d="M32 6c2 8 11 12 11 21a11 11 0 0 1-22 0c0-6 4-8 5-13 3 2 4 4 4 7 2-4 3-9 2-15z" fill="#FFB020" stroke="#E3562E" stroke-width="2.4"/>',
  photo: '<path d="M14 15h9l3-5h12l3 5h9v22H14z" stroke="#1823B4" stroke-width="3"/><circle cx="32" cy="25" r="6.5" stroke="#FF7A1A" stroke-width="3"/>',
  bubbles: '<circle cx="22" cy="28" r="9" stroke="#18A9E6" stroke-width="2.6"/><circle cx="41" cy="17" r="7" stroke="#18A9E6" stroke-width="2.6"/><circle cx="42" cy="35" r="4.5" stroke="#18A9E6" stroke-width="2.6"/><path d="M18 25a5 5 0 0 1 4-3" stroke="#18A9E6" stroke-width="2.2"/>',
};
export const decorArt = k => wrap(DECOR_ART[k], 64, 44, 'art');
/** 책상 밑을 지나는 레일 */
export const underArt = () => wrap('<path d="M10 8h44" stroke="#8C96E4" stroke-width="5"/><path d="M15 11v28M49 11v28" stroke="#8C96E4" stroke-width="3.2"/><path d="M3 31.500C16 23 26 25 34 25.500S48 25 56 19.500M6 37C18 29 27 31 35 31.500S50 31 58 25.500" stroke="#1823B4" stroke-width="2.2"/><path d="M10 28l3.500 5M17 25.200l2.200 5.200M25 24.800l1 5.800M33 25.400l.6 6M41 25.200l1.400 5.800M48.500 23.400l2.500 5.200" stroke="#1823B4" stroke-width="1.6"/><path d="M63.500 18.500L55.300 16.800L59.300 27.300Z" fill="#FF7A1A"/>', 64, 44, 'art');
export const nightArt = () => wrap('<path d="M40 27.500A14 14 0 1 1 25.500 9a11 11 0 0 0 14.500 18.500z" fill="#1823B4"/><path d="M47 9v7M43.500 12.500h7M53 21v4M51 23h4" stroke="#FF7A1A" stroke-width="2.4"/>', 64, 44, 'art');
