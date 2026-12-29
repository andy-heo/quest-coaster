// 달린 기록에서 '보여 줄 만한 순간'을 고른다. 처음 화면과 결과 화면의 뒤에서 돌고, 탑승 사진도 여기서 자리를 찾는다.
// 탄 사람의 얼굴에서 카메라까지 벽, 가구, 다른 레일, 터널, 역 지붕, 기둥이 하나도 없는 순간만 쓴다.
import { checkAll } from './check.js';
import { viewOf } from './doors.js';
import { DECOR } from './pieces.js';
import { GAP, simulate } from './physics.js';
import { postsOf } from './posts.js';
import { LIFT } from './solid.js';
import { build } from './track.js';

const { cos, sin, hypot, max, min, abs, atan2, PI } = Math;
const spot = () => ({ p: [0, 0, 0], t: [0, 0, 0], u: [0, 0, 0], k: [0, 0, 0], w: 0 });
export const FACE = LIFT + .055;                          // 레일에서 탄 사람 얼굴까지의 높이

/** 두 점 사이를 가리는 것이 있는지 보는 함수를 만든다. track.checked 가 있어야 한다. */
export function makeEyes(track, solid) {
  const open = !!track.d.open, view = viewOf(track, solid), balls = [], posts = postsOf(track.parts, solid, track.checked.web, { open }), covered = q => q.k === 'station' || !!(q.d & DECOR.tunnel);
  for (const q of track.parts) for (let i = 0; i <= q.g.n; i += 4) {
    const k = i * 3, up = covered(q) ? LIFT : q.k === 'splash' ? -.05 : -.03, r = covered(q) ? q.k === 'station' ? .27 : .19 : q.k === 'splash' ? .11 : .05;
    balls.push([q.g.p[k] + q.g.u[k] * up, q.g.p[k + 1] + q.g.u[k + 1] * up, q.g.p[k + 2] + q.g.u[k + 2] * up, r]);
  }
  /** 두 선분 ab, cd 가 가장 가까운 거리. 긴 기둥도 놓치지 않게 정확히 잰다 */
  const near = (a, b, c, d) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]], w = [a[0] - c[0], a[1] - c[1], a[2] - c[2]], dot = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2], lim = x => max(0, min(1, x));
    const A = dot(u, u) || 1e-9, B = dot(u, v), D = dot(v, v) || 1e-9, e = dot(u, w), f = dot(v, w), det = A * D - B * B;
    let q = det > 1e-9 ? lim((B * f - D * e) / det) : 0, r = lim((B * q + f) / D);
    q = lim((B * r - e) / A);
    return hypot(w[0] + u[0] * q - v[0] * r, w[1] + u[1] * q - v[1] * r, w[2] + u[2] * q - v[2] * r);
  };
  return {
    open, covered, sight: view.sight, leaf: view.leaf,
    /** 카메라 앞에 코를 박은 레일과 기둥이 화면을 얼마나 막는지(0 이면 없음). far: 열차까지의 거리 */
    crowd(p, dir, far) {
      let v = 0;
      const add = (x, y, z, r) => { const f = x * dir[0] + y * dir[1] + z * dir[2], d = hypot(x, y, z); if (f < .08 || d > far * .85 || f < d * .62) return; v += (r / d) ** 2 * (f / d) ** 2; };
      for (const [x, y, z, r] of balls) add(x - p[0], y - p[1], z - p[2], r + .02);
      for (const { a, b } of posts) for (let k = 0; k <= 12; k++) add(a[0] + (b[0] - a[0]) * k / 12 - p[0], a[1] + (b[1] - a[1]) * k / 12 - p[1], a[2] + (b[2] - a[2]) * k / 12 - p[2], .03);
      return v;
    },
    /** 카메라 a 와 열차의 한 점 b 사이를 기둥이 지나는지 */
    post(a, b, r = .03) { for (const { a: c, b: d } of posts) if (near(a, a.map((v, j) => v + (b[j] - v) * .96), c, d) < r) return true; return false; },
    /** 카메라 p 의 코앞(0.55m 안)에 기둥이 서서 화면을 크게 가리는지. dir: 보는 쪽 */
    stub(p, dir) { const a = p.map((v, j) => v + dir[j] * .1), b = p.map((v, j) => v + dir[j] * .55); return posts.some(({ a: c, b: d }) => near(a, b, c, d) < .22); },
    clear(a, b) {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = dx * dx + dy * dy + dz * dz;
      for (const [x, y, z, r] of balls) { const k = max(0, min(1, ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / l)); if ((a[0] + dx * k - x) ** 2 + (a[1] + dy * k - y) ** 2 + (a[2] + dz * k - z) ** 2 < r * r) return false; }
      if (!view.sight(a, b)) return false;
      for (const { a: c, b: d } of posts) { if (min(c[0], d[0]) > max(a[0], b[0]) + .1 || max(c[0], d[0]) < min(a[0], b[0]) - .1 || min(c[2], d[2]) > max(a[2], b[2]) + .1 || max(c[2], d[2]) < min(a[2], b[2]) - .1) continue; if (near(a, b, c, d) < .05) return false; }
      return true;
    },
  };
}
/** 고른 자리에서 장면 내내(0.1초마다) 다시 본다. hid: 칸(얼굴, 앞뒤 몸통)이 벽, 레일, 기둥에 가린 몫, front: 앞 칸의 얼굴이 가린 몫, wall: 열차보다 가까운 벽과 물건이 열차 둘레의 화면을 막는 몫, post: 기둥이 앞을 지나는 칸의 몫 */
export function watch(track, sim, solid, eyes, { t, len, p }, tall = false) {
  let n = 0, hid = 0, m = 0, front = 0, w = 0, wall = 0, post = 0;
  for (let i = Math.round(t * 60); i <= (t + len) * 60; i += 6) {
    const cars = carsAt(track, sim, eyes, i);
    cars.forEach((c, k) => {
      const bad = c.hid || !eyes.clear(p, c.face);
      if (!k) { m++; front += bad; }
      if ([-.12, -.06, 0, .06, .12].some(e => eyes.post(p, c.mid.map((v, j) => v + c.t[j] * e + c.u[j] * .04)))) post++;
      for (const e of [0, -.09, .09]) { n++; hid += e ? c.hid || !eyes.clear(p, c.mid.map((v, j) => v + c.t[j] * e + c.u[j] * .03)) : bad; }
    });
    if (i % 18 >= 6) continue;
    const c = [0, 1, 2].map(j => cars.reduce((v, x) => v + x.mid[j], 0) / cars.length - p[j]), far = hypot(...c), yaw = atan2(c[2], c[0]), tilt = atan2(c[1], hypot(c[0], c[2]));
    for (const a of tall ? [-.22, -.11, 0, .11, .22] : [-.5, -.34, -.17, 0, .17, .34, .5]) for (const b of tall ? [-.36, -.18, 0, .18, .36] : [-.24, 0, .24]) {
      const d = [cos(yaw + a) * cos(tilt + b), sin(tilt + b), sin(yaw + a) * cos(tilt + b)];
      w++; if (solid.first(p, d, far * .8, null, .05) !== null || eyes.leaf(p, p.map((v, j) => v + d[j] * far * .8)) !== null) wall++;
    }
  }
  return { hid: hid / n, front: front / m, wall: wall / w, post: post * 3 / n };
}

/** 시각 t 의 칸마다 {얼굴, 방향, 위, 덮였는지} */
export function carsAt(track, sim, eyes, i, cars = sim.cars) {
  const out = [];
  for (let c = 0; c < cars; c++) {
    const s = sim.f.s[max(0, min(sim.n - 1, i))] - c * GAP, q = track.at(s, spot());
    out.push({ face: q.p.map((v, j) => v + q.u[j] * FACE), mid: q.p.map((v, j) => v + q.u[j] * .06), t: q.t, u: q.u, hid: s < 0 && !track.closed || eyes.covered(track.parts[q.w]) });
  }
  return out;
}

/** 보여 줄 장면들. [{t: 시작(초), len: 길이(초), p: 카메라 자리, v: 점수, hid: 가린 몫}] 점수가 높은 것부터. tall 이면 세로 화면에 맞춘다. */
export function highlights(track, sim, solid, { tall = false, many = 5, len = 2.8, work = 900, tries = 54, at = null, care = 1, clean = false } = {}) {
  const eyes = makeEyes(track, solid), step = 18, n = Math.floor(len * 60 / step), last = sim.n - len * 60 - 20, times = [];
  if (last < 60) return [];
  for (let i = 60; i < last; i += 15) {
    if (at !== null && abs(i / 60 - at) > .3) continue;       // at: 이 시각(초) 언저리에서만 찾는다
    const set = [];
    let hid = 0;
    for (let k = 0; k <= n; k++) { const c = carsAt(track, sim, eyes, i + k * step); set.push(c); hid += c.filter(x => x.hid).length; }
    if (hid > sim.cars * .35) continue;                       // 터널이나 역 안에 오래 있는 순간은 뺀다
    let v = 0;
    for (let k = 0; k <= n; k++) { const q = set[k][0], w = abs(sim.f.v[i + k * step]); v += (min(w, 3.4) * .5 + (q.u[1] < 0 ? 1.1 : 0) + (abs(q.t[1]) > .5 ? .5 : 0)) / (n + 1); }
    times.push({ i, set, v });
  }
  times.sort((a, b) => b.v - a.v);
  const found = [];
  let left = work;
  for (const { i, set, v } of times) {
    if (left <= 0) break;
    if (found.some(f => abs(f.i - i) < 70)) continue;
    const all = set.flat(), c = [0, 1, 2].map(j => all.reduce((s, x) => s + x.mid[j], 0) / all.length);
    const picks = [];
    for (let k = 0; k < tries; k++) {
      const w = k * 2.39996 + i, far = (tall ? 1.2 : .9) + (k % 7) * (tall ? .27 : .17), y = max(.2, min(eyes.open ? 5.6 : 2.86, c[1] + [.15, .45, -.15, .8, 0][k % 5])), p = [c[0] + cos(w) * far, y, c[2] + sin(w) * far];
      if (solid.blocked(...p, eyes.open, .16)) continue;
      left--;
      const mid = set[n >> 1];
      if (!eyes.clear(p, mid[0].face)) continue;
      let seen = 0, first = 0, faces = 0, total = 0, close = 9;
      for (let a = 0; a <= n; a++) for (let b = 0; b < set[a].length; b += b ? 2 : 1) {      // 1, 2, 4번째 칸
        const x = set[a][b], ok = !x.hid && eyes.clear(p, x.face), d = hypot(p[0] - x.face[0], p[1] - x.face[1], p[2] - x.face[2]);
        total++; close = min(close, d);
        if (ok) { seen++; if (!b) first++; if (((p[0] - x.face[0]) * x.t[0] + (p[1] - x.face[1]) * x.t[1] + (p[2] - x.face[2]) * x.t[2]) / d > .1) faces++; }
      }
      if (seen < total * .82 || first < n || close < (tall ? .8 : .62)) continue;
      // 열차가 화면 폭을 넘치는 만큼 깎는다(세로 화면은 폭이 좁다)
      let over = 0;
      for (const s of set) {
        const m = [0, 1, 2].map(j => s.reduce((v, x) => v + x.mid[j], 0) / s.length), d = hypot(m[0] - p[0], m[1] - p[1], m[2] - p[2]), g = m.map((v, j) => (v - p[j]) / d);
        for (const x of [s[0], s.at(-1)]) { const e = x.mid.map((v, j) => v - p[j]), f = max(.1, e[0] * g[0] + e[1] * g[1] + e[2] * g[2]), side = (abs(e[2] * g[0] - e[0] * g[2]) / (hypot(g[0], g[2]) || 1) + .12) / f; over += max(0, side / (tall ? .32 : .8) - 1) / set.length; }
      }
      // 뒤가 바로 벽이면 심심하다. 화면 둘레로 여섯 줄을 뻗어 얼마나 트였는지 본다
      const yaw = atan2(c[2] - p[2], c[0] - p[0]), tilt = atan2(c[1] - p[1], hypot(c[0] - p[0], c[2] - p[2]));
      const crowd = eyes.crowd(p, [cos(yaw) * cos(tilt), sin(tilt), sin(yaw) * cos(tilt)], far);
      let deep = 0, flat = 0;
      for (const [a, b] of tall ? [[-.2, .35], [.2, .35], [-.2, 0], [.2, 0], [-.2, -.3], [.2, -.3]] : [[-.55, .1], [-.3, .22], [.3, .22], [.55, .1], [-.4, -.2], [.4, -.2]]) {
        const d = [cos(yaw + a) * cos(tilt + b), sin(tilt + b), sin(yaw + a) * cos(tilt + b)];
        let r = .15; while (r < 5 && !solid.solidAt(p[0] + d[0] * r, p[1] + d[1] * r, p[2] + d[2] * r, eyes.open)) r += .08;
        r *= eyes.leaf(p, p.map((v, j) => v + d[j] * r)) ?? 1;
        deep += min(r, 4) / 4 / 6; if (r < far + .25) flat++;
      }
      const g = seen / total * 2 + faces / total * 1.6 + deep * 2.6 - flat * .35 - abs(far - (tall ? 1.7 : 1.45)) * .5 - max(0, -tilt - .5) * 1.5 - min(3, crowd * 14) - over * 2.2;
      picks.push({ g, p });
    }
    // 점수가 높은 자리부터 장면 내내 가리지 않는지 다시 본다
    let best = null;
    picks.sort((a, b) => b.g - a.g);
    for (const { g, p } of picks.slice(0, 40 * care)) {
      if (best && g <= best.g) break;
      const w = watch(track, sim, solid, eyes, { t: i / 60, len, p: p.map(x => Math.round(x * 100) / 100) }, tall), v = g - (w.hid * 9 + w.front * 6 + w.wall * 8 + w.post * 5) * care;      // care: 가리는 것을 얼마나 꺼리는지
      if (clean && w.post) continue;                        // clean: 기둥이 열차 앞을 한 번도 지나지 않는 자리만
      if (w.hid < .2 && w.front < .15 && w.wall < .14 && (!best || v > best.g)) best = { g: v, p, hid: w.hid, post: w.post };
    }
    if (best) found.push({ i, t: i / 60, len, p: best.p.map(x => Math.round(x * 100) / 100), v: Math.round((best.g + v) * 100) / 100, hid: best.hid, post: best.post });
  }
  found.sort((a, b) => b.v - a.v);
  const out = [];
  for (const f of found) if (out.length < many && out.every(o => abs(o.t - f.t) > len + .2)) out.push({ t: Math.round(f.t * 100) / 100, len: f.len, p: f.p, v: f.v, hid: f.hid, post: f.post });
  return out;
}

/** 탑승 사진을 찍을 자리. want: 사진 찍는 곳을 놓은 자리(없으면 null). 앞 칸의 얼굴이 다 보이는 곳만 고른다. {s, p, look, up} */
export function photoSpot(track, sim, solid, want = null) {
  const eyes = makeEyes(track, solid), list = [];
  for (let i = 60; i < sim.n - 30; i += 5) {
    const s = sim.f.s[i], q = track.at(s, spot());
    if (s > min(track.L, sim.best) - .8) break;
    list.push({ i, s, v: abs(sim.f.v[i]) + (sim.f.gv[i] < .3 ? 1.2 : 0) + (q.t[1] < -.3 ? .8 : 0) - (q.u[1] < .2 ? 3 : 0) - (want === null ? 0 : abs(s - want) * 3) });
  }
  list.sort((a, b) => b.v - a.v);
  let spare = null, best = null, good = 0;
  for (const { i, s, v } of list.slice(0, 160)) {
    if (good > 40) break;
    const cars = carsAt(track, sim, eyes, i, min(3, sim.cars)), q = track.at(s, spot()), { p, t, u } = q, r = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]], at = (a, b, c) => [0, 1, 2].map(j => p[j] + t[j] * a + u[j] * b + r[j] * c);
    if (cars[0].hid || cars[1]?.hid) continue;
    for (const [a, b, c] of [[.85, .3, .4], [.85, .3, -.4], [.7, .36, .12], [.7, .36, -.12], [.6, .28, .36], [.6, .28, -.36]]) {
      const cam = at(a, b, c);
      if (solid.blocked(...cam, eyes.open, .07)) continue;
      const seen = cars.filter(x => !x.hid && eyes.clear(cam, x.face)).length, out = { s, p: cam, look: at(-.2, .085, 0), up: u };
      if (seen < cars.length) { if (seen && !spare) spare = out; continue; }
      const far = hypot(...[0, 1, 2].map(j => out.look[j] - cam[j])), w = v - min(4, eyes.crowd(cam, [0, 1, 2].map(j => (out.look[j] - cam[j]) / far), far * 1.3) * 26);      // 코앞의 레일과 기둥이 사진을 덮지 않는 자리
      good++; if (!best || w > best.w) best = { w, out };
    }
  }
  return best?.out ?? spare;
}

/** 설계만 가지고 장면을 고른다. 부딪힌 곳이 있으면 [] */
export function reelOf(d, solid, more) {
  const track = build(d);
  track.checked = checkAll(d, solid, track);
  return track.checked.bad.size ? [] : highlights(track, simulate(track, { cars: d.train.cars, spin: d.train.kind === 3 }), solid, more);
}
