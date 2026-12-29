// 불 꺼진 학원에서 누가 언제 어디에 나타날지 미리 정한다. 같은 코스면 늘 같다. 그리기와 소리는 ../haunt.js 가 맡는다.
import { backOf, overhead, riseOf } from './chase.js';
import { viewOf } from './doors.js';
import { START } from './physics.js';
import { DECOR } from './pieces.js';

const { hypot, cos, sin, atan2, abs, min, max, round, PI } = Math;
export const TALL = 1.66;                                 // 사람만 한 인형의 키(m)
export const MOST = 18;                                   // 레일 옆에 서는 작은 인형의 수
/** 불이 꺼졌다 켜지는 때의 차례(초). 1초에 세 번 넘게 번쩍이지 않게 길이를 정했다. */
export const BEAT = { far: .8, dark: .34, near: .5, gone: .42 };
/** 코앞에 나타나는 인형: 키의 배수, 처음과 끝에 보는 눈에서 떨어진 거리(m), 화면 가운데에서 위로 올린 값, 열차 밖에서 볼 때의 배수(out) */
export const LUNGE = { size: .62, far: .78, close: .4, lift: .1, out: .6 };
/** 눈 e 에서 d 쪽으로 k(0~1)만큼 다가온 인형의 머리와 발 자리. u 는 보는 사람의 위쪽: 인형도 그쪽으로 서서 얼굴이 늘 정면에 온다. scale 이 작으면 작은 인형이 더 가까이 온다. */
export function lunge(e, d, u, k, scale = 1) {
  const l = (LUNGE.far + (LUNGE.close - LUNGE.far) * k) * scale, up = LUNGE.lift * l, head = e.map((v, j) => v + d[j] * l + u[j] * up);
  return { head, at: head.map((v, j) => v - u[j] * (TALL - .2) * LUNGE.size * scale) };
}

/** track, sim: 달릴 레일과 기록. solid: 물건 지도. windows: 창의 자리들. mild: 갑자기 튀어나오는 장면을 뺀다.
 *  people [{at, yaw, s}] 레일 옆의 작은 인형, giants [{t, steps: [{t0, t1, at, yaw, near}]}] 사람만 한 인형(near 는 자리가 없고 lunge 로 열차 앞을 따라다닌다), dark [[t0, t1]] 전조등이 꺼지는 때, bolts [t] 번개, guest {car, side} 태운 적 없는 손님 */
export function hauntOf(track, sim, solid, { windows = [], mild = false } = {}) {
  const { f, n } = sim, end = n / 60, q = { p: [0, 0, 0], t: [0, 0, 0], u: [0, 0, 0], k: [0, 0, 0], w: 0 }, { P } = track, open = !!track.d.open, view = viewOf(track, solid);
  const free = (x, y, z, r, k = 8) => { if (solid.solidAt(x, y, z, open) || view.gap([x, y, z]) < r + .03) return false; for (let i = 0; i < k; i++) if (solid.solidAt(x + cos(i * 2 * PI / k) * r, y, z + sin(i * 2 * PI / k) * r, open)) return false; return true; };
  /** 레일에서 떨어진 거리. low~high 는 살필 높이 */
  const apart = (x, y, z, flat, high) => { let d = 9; for (let i = 0; i <= track.n; i += 3) { const k = i * 3; if (flat && P[k + 1] > high) continue; d = min(d, flat ? hypot(P[k] - x, P[k + 2] - z) : hypot(P[k] - x, P[k + 1] - y, P[k + 2] - z)); } return d; };

  // ---------- 레일 옆의 작은 인형 ----------
  const people = [];
  let last = -9, side = 1, crowd = 0;
  for (let s = START + 1.6; s < track.L - 1.2 && people.length < MOST; s += .16) {
    if (s - last < (crowd > 0 ? .16 : 1.15)) continue;
    track.at(s, q);
    if (abs(q.t[1]) > .62 || q.u[1] < .55) continue;
    const l = hypot(q.t[0], q.t[2]) || 1, r = [-q.t[2] / l, q.t[0] / l];
    let put = null;
    for (const e of crowd > 0 ? [side] : [-side, side]) for (const off of [.25, .32, .4]) {
      if (put) break;
      const x = q.p[0] + r[0] * off * e, z = q.p[2] + r[1] * off * e, y = solid.floorUnder(x, q.p[1] + .03, z), up = q.p[1] - y;
      if (up < -.02 || up > .5 || !solid.roomAt(x, z) || !free(x, y + .05, z, .045) || !free(x, y + .13, z, .045) || apart(x, y + .08, z) < .185 || people.some(p => hypot(p.at[0] - x, p.at[2] - z) < .1)) continue;
      put = { at: [x, y, z], yaw: atan2(-(q.p[2] - z), q.p[0] - x), s, e };
    }
    if (!put) { crowd = 0; continue; }
    side = put.e; last = s; delete put.e;
    people.push(put);
    crowd = crowd > 0 ? crowd - 1 : people.length % 4 === 2 ? 2 : 0;      // 가끔은 셋이 나란히 선다
  }

  // ---------- 사람만 한 인형 ----------
  /** i 번째 장면에 앞자리의 눈과 전조등이 보는 쪽. 고개가 너무 기울면 null */
  const memo = new Map();
  function gaze(i) {
    if (!memo.has(i)) {
      track.at(f.s[min(n - 1, i)], q);
      const e = [0, 1, 2].map(j => q.p[j] + q.u[j] * .176), t = [...q.t], up = [...q.u], u = up[1];
      track.at(f.s[min(n - 1, i)] + 1.25, q);
      const w = [0, 1, 2].map(j => q.p[j] + q.u[j] * .06 - e[j] + (j === 1 ? .1 : 0)), l = hypot(...w) || 1, d = w.map((v, j) => v / l * .6 + t[j] * .4), m = hypot(...d) || 1;
      memo.set(i, u > .72 ? { e, u: up, d: d.map(v => v / m) } : null);
    }
    return memo.get(i);
  }
  /** i 번째 장면에 앞자리가 터널 안이거나 바로 앞인지. 터널 벽이 얼굴을 자른다 */
  const pipes = track.parts.filter(p => p.d & DECOR.tunnel), piped = (i, lead) => { const s = f.s[min(n - 1, i)]; return pipes.some(p => s > p.s0 - lead && s < p.s1 + .1); };
  /** 눈에서 얼굴까지 가는 길을 레일이 가로막는지 */
  const veiled = (e, x, y, z) => {
    const v = [x - e[0], y - e[1], z - e[2]], l = hypot(...v);
    for (let i = 0; i <= track.n; i += 2) {
      const k = i * 3, p = [P[k] - e[0], P[k + 1] - e[1], P[k + 2] - e[2]], a = (p[0] * v[0] + p[1] * v[1] + p[2] * v[2]) / l;
      if (a > .06 && a < l - .05 && hypot(p[0] - v[0] / l * a, p[1] - v[1] / l * a, p[2] - v[2] / l * a) < .13 + .09 * a / l) return true;      // 레일의 반 폭에 그 거리에서 얼굴이 차지하는 만큼을 더한다
    }
    return false;
  };
  /** 코앞의 얼굴 위쪽을 레일이 가로지르는지. 제 레일은 늘 얼굴 아래로 지난다 */
  const crossed = (g, head) => {
    const v = head.map((x, j) => x - g.e[j]), l = hypot(...v);
    for (let i = 0; i <= track.n; i += 2) {
      const k = i * 3, p = [P[k] - g.e[0], P[k + 1] - g.e[1], P[k + 2] - g.e[2]], a = (p[0] * v[0] + p[1] * v[1] + p[2] * v[2]) / l;
      if (a < .06 || a > l + .06) continue;
      const o = p.map((x, j) => x - v[j] / l * a), up = o[0] * g.u[0] + o[1] * g.u[1] + o[2] * g.u[2];
      if (up > -.03 && hypot(...o) < .07 + .13 * a / l) return true;
    }
    return false;
  };
  const angle = (g, x, y, z) => { const v = [x - g.e[0], y - g.e[1], z - g.e[2]], l = hypot(...v); return { a: Math.acos(max(-1, min(1, (v[0] * g.d[0] + v[1] * g.d[1] + v[2] * g.d[2]) / l))), l }; };
  /** i 번째 장면부터 long 장면 동안 전조등 안에 서 있을 자리. lo~hi(m) 앞에서 찾는다 */
  function stand(i, long, lo, hi) {
    if (i + long >= n - 30 || f.v[i] < .3 || f.v[i] > 4.2 || [0, .5, 1].some(k => piped(i + round(long * k), 1.4))) return null;
    const looks = [0, .33, .66, 1].map(k => gaze(i + Math.round(long * k)));
    if (!looks[0] || !looks[1] || !looks[2]) return null;
    const { e, d } = looks[0], w = atan2(d[2], d[0]);
    let best = null;
    for (let far = hi; far >= lo; far -= .25) for (const a of [0, .09, -.09, .18, -.18, .28, -.28]) {
      const x = e[0] + cos(w + a) * far, z = e[2] + sin(w + a) * far;
      if (!solid.roomAt(x, z) || solid.floorUnder(x, .5, z) > .05) continue;
      let v = 0;
      for (const [k, g] of looks.entries()) {
        if (!g) { v -= 2; continue; }
        const head = angle(g, x, TALL - .2, z), chest = angle(g, x, TALL - .6, z);
        if (head.l < .55) { v = -99; break; }
        const near = min(head.a, chest.a);
        if (near > (k < 3 ? .36 : .7) || head.a > (k < 3 ? .5 : 1) || !view.sight(g.e, [x, TALL - .2, z])) { if (k < 3) { v = -99; break; } v -= 1; continue; }
        v += 3 - near * 5 + (view.sight(g.e, [x, .8, z]) ? .8 : 0);
      }
      v -= max(0, far - 3.4) * .8;      // 멀면 어둠에 묻혀 못 보고 지나친다
      if (v < 3 || best && v <= best.v) continue;
      if (![.12, .4, .8, 1.2, TALL].every(y => free(x, y, z, .26)) || apart(x, 0, z, true, TALL + .15) < .4) continue;
      const [soon, ...late] = looks.slice(0, 3).map(g => veiled(g.e, x, TALL - .2, z));      // 처음에 살짝 가리는 것은 괜찮지만 다가가는 동안에는 얼굴이 보여야 한다
      if (late.some(Boolean) || soon && (v -= 2) < 3 || best && v <= best.v) continue;
      best = { v, at: [x, 0, z], yaw: atan2(-(e[2] - z), e[0] - x) };
    }
    return best;
  }
  const spots = [], giants = [];
  for (let i = 270; i < n - 150; i += 6) { const a = stand(i, BEAT.far * 60, 1.9, 5.2); if (a) spots.push({ t: i / 60, a }); }
  for (const { t, a } of spots.sort((x, y) => y.a.v - x.a.v || x.t - y.t)) {
    if (giants.length > 3) break;
    if (giants.some(g => abs(g.t - t) < 6)) continue;
    giants.push({ t, steps: [{ t0: t, t1: t + BEAT.far, at: a.at, yaw: a.yaw, near: false }] });
  }

  // ---------- 코앞에 나타나는 인형 ----------
  /** 그때 앞자리의 눈앞이 비어 있어 얼굴이 잘 보이는지 */
  const seen = t => [0, .33, .66, 1].every(k => {
    const i = round((t + BEAT.near * k) * 60), g = !piped(i, 1.1) && gaze(i), h = g && lunge(g.e, g.d, g.u, k).head;
    return g && free(...h, .07) && view.sight(g.e, h) && !crossed(g, h);
  });
  /** 「뒤에서」 볼 때(ride.js 의 chase)도 얼굴이 물건 속에 들어가지 않는지 */
  const trailed = t => [0, .2, .4, .6, .8, 1].every(k => {
    const s = f.s[min(n - 1, round((t + BEAT.near * k) * 60))], back = backOf(sim.cars), at = max(s - back, .02);
    track.at(at, q);
    const u = [...q.u], h = riseOf(track, q, at, solid, open), e = q.p.map((v, j) => v + u[j] * h);
    track.at(s - back * .25, q);
    const v = e.map((x, j) => q.p[j] + q.u[j] * .1 - x), l = hypot(...v) || 1, head = lunge(e, v.map(x => x / l), u, k * k, LUNGE.out).head;
    return free(...head, .06) && view.sight(e, head) && !overhead(track, at, head) && !overhead(track, at, e.map((x, j) => (x + head[j]) / 2));
  });
  // 빠른 코스일수록 많이: 살살 달리면 한 번, 짧으면 한 번, 길면 두 번. 멀리 선 인형이 있으면 그 바로 뒤에 온다.
  let top = 0, left = 0;
  for (let i = 0; i < n; i++) top = max(top, f.v[i]);
  if (!mild) left = top > 3.2 && end > 26 ? 2 : 1;
  const nears = [];
  for (const both of [true, false]) for (const g of [...giants].sort((x, y) => y.t - x.t)) {      // 되도록 앞자리와 뒤에서 모두 잘 보이는 때를 고른다
    const t0 = g.t + BEAT.far + BEAT.dark;
    if (left && !g.steps[1] && (!both || trailed(t0)) && t0 < end - 3 && nears.every(t => abs(t - t0) > 8) && seen(t0)) { g.steps.push({ t0, t1: t0 + BEAT.near, near: true }); nears.push(t0); left--; }
  }
  const calmest = [];
  if (left) for (let i = 420; i < n - 180; i += 6) if (f.v[i] > .35 && seen(i / 60)) calmest.push({ t: i / 60, v: abs(f.v[i] - 1.3), ok: trailed(i / 60) });
  calmest.sort((x, y) => x.v - y.v || x.t - y.t);
  for (const [gap, both] of [[12, true], [7, true], [12, false], [7, false]]) for (const { t, ok } of calmest) {      // 되도록 멀리 떨어뜨리고, 자리가 없으면 7초까지 좁힌다
    if (!left) break;
    if (both && !ok) continue;
    if (nears.some(x => abs(x - t) < gap) || giants.some(g => abs(g.t - t) < 4)) continue;
    giants.push({ t, steps: [{ t0: t, t1: t + BEAT.near, near: true }] }); nears.push(t); left--;
  }
  giants.sort((a, b) => a.t - b.t);
  const dark = giants.flatMap(g => [[g.t - BEAT.gone, g.t], ...g.steps.map((s, i) => [s.t1, s.t1 + (g.steps[i + 1] ? BEAT.dark : BEAT.gone)])]);

  // ---------- 번개 ----------
  const bolts = [];
  for (let i = 260; i < n - 150; i += 12) {
    const t = i / 60;
    if (t - (bolts.at(-1) ?? -9) < 9 || dark.some(([a, b]) => t > a - 1.6 && t < b + 1.6)) continue;
    const e = track.at(f.s[i], q).p;
    if (windows.some(w => hypot(w.center[0] - e[0], w.center[1] - e[2]) < 2.6)) bolts.push(t);
  }
  return { people, giants, dark, bolts, end, guest: { car: min(1, track.d.train.cars - 1), side: 1 } };
}
