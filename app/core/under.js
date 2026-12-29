// 가구의 판 아래를 실제로 지난 구간을 센다.
import { connect, approach } from './connect.js';
import { simulate } from './physics.js';
import { build, piece, placed, MOST } from './track.js';
import { shapeOf } from './pieces.js';
import { checkShape, checkAll, exits } from './check.js';

const { PI, abs, cos, sin, ceil, max, hypot } = Math;
// 등받이나 화면이 있는 가구는 전체 높이와 별도로 판이 시작하는 칸을 쓴다.
const plates = { '이동식 TV': .84, '안내데스크': .56, '사무 의자': .44, '흰 높은 의자': .60, '흰 의자': .40, '파란 의자': .40 };
const cache = new WeakMap();
const above = (r, solid, x, z) => solid.solidAt(x, r.top + .02, z) || solid.solidAt(x, r.top + .06, z);

// 닫힌 벤치는 안에 빈 칸이 있어도 바깥에서 들어올 수 없다.
// 열차보다 작은 한 점도 판의 가장자리까지 못 가는 경우만 거른다.
function enclosed(r, solid) {
  const { cell, origin: [ox, oz] } = solid, [x, z] = r.center;
  const w = ceil((r.size[0] + .16) / cell), h = ceil((r.size[1] + .16) / cell), n = ceil((r.top + .12) / cell);
  const x0 = ox + (Math.floor((x - ox) / cell) - Math.floor(w / 2) + .5) * cell;
  const z0 = oz + (Math.floor((z - oz) / cell) - Math.floor(h / 2) + .5) * cell;
  const seen = new Uint8Array(w * h * n), queue = [];
  for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) {
    const px = x0 + i * cell, pz = z0 + j * cell;
    if (abs(px - x) > r.size[0] / 2 - .03 || abs(pz - z) > r.size[1] / 2 - .03) continue;
    for (let k = 0; k * cell <= r.top - .19; k++) queue.push((k * h + j) * w + i);
  }
  for (const index of queue) {
    if (seen[index]) continue;
    seen[index] = 1;
    const i = index % w, j = Math.floor(index / w) % h, k = Math.floor(index / w / h);
    if (solid.solidAt(x0 + i * cell, (k + .5) * cell, z0 + j * cell)) continue;
    if (!i || !j || i === w - 1 || j === h - 1 || k === n - 1) return false;
    queue.push(index - 1, index + 1, index - w, index + w, index + w * h);
    if (k) queue.push(index - w * h);
  }
  return true;
}

export function roofsOf(map, solid) {
  if (cache.get(solid)?.items === map.items) return cache.get(solid).roofs;
  const roofs = [];
  for (const { id, name, space, center, size, rot, bottom } of map.items) {
    if (bottom > .02 || !name || solid.rooms.some(r => r.staff && r.id === space)) continue;
    const kind = /책상/.test(name) ? 'desk' : /의자/.test(name) ? 'chair' : 'other';
    if (kind === 'other' && !/안내데스크|이동식 TV|벤치/.test(name)) continue;
    const top = plates[name] ?? Math.floor((size[2] - .025) / .04) * .04;
    const r = { id, name, kind, space, center, size, rot, top };
    if (passes(r, solid, true).length && (name !== '벤치' || !enclosed(r, solid))) roofs.push(r);
  }
  cache.set(solid, { items: map.items, roofs });
  return roofs;
}

export function undersOf(track, roofs, solid) {
  const out = [], { P, S, n } = track;
  for (const r of roofs) {
    const { id, name, kind, center: [cx, cz], size: [w, h], top } = r, a = r.rot * PI / 180, c = cos(a), s = sin(a);
    let start = -1, end = -1;
    const finish = () => {
      if (start >= 0 && end - start >= .16) out.push({ id, name, kind, s0: start, s1: end, s: (start + end) / 2 });
      start = -1;
    };
    for (let i = 0; i <= n; i++) {
      const k = i * 3;
      if (P[k + 1] + .198 > top) continue;
      const x = P[k] - cx, z = P[k + 2] - cz;
      if (abs(c * x + s * z) > w / 2 - .06 || abs(c * z - s * x) > h / 2 - .06 || !above(r, solid, P[k], P[k + 2])) continue;
      if (S[i] - end > .12) finish();
      if (start < 0) start = S[i];
      end = S[i];
    }
    finish();
  }
  return out.sort((a, b) => a.s - b.s);
}

const paths = new WeakMap();
/** 판의 두 축을 따라 양쪽에서 들어가는 직선. 자리는 m, 방향은 라디안, 길이는 cm. */
export function passes(r, solid, first = false) {
  if (paths.get(r)?.solid === solid) return paths.get(r).list;
  const list = [], [cx, cz] = r.center, strict = { ...solid, strict: true };
  const fits = line => {
    if (!checkShape(line, strict).ok) return false;
    // TV처럼 얇은 판은 가운데 한 점만 덮이는 경로가 많다.
    const S = Array.from({ length: line.n + 1 }, (_, i) => i * line.ds);
    return undersOf({ P: line.p, S, n: line.n }, [r], solid).length === 1;
  };
  for (const j of [0, 1]) {
    const a = r.rot * PI / 180 + j * PI / 2, c = cos(a), s = sin(a), len = ceil((r.size[j] + .04) * 10) * 10, g = shapeOf('straight', { len });
    for (let i = 0; i * .025 <= r.size[1 - j] / 2 - .07; i++) for (const sign of i ? [-1, 1] : [1]) {
      const x = cx - s * i * sign * .025, z = cz + c * i * sign * .025;
      if (!above(r, solid, x, z)) continue;
      for (const y of [.1, .15, .08, .19, .3, .4, .5, .6]) {
        if (y + .2 > r.top + .001) continue;
        const q = { x: x - c * len / 200, y, z: z - s * len / 200, yaw: a, len };
        const line = placed(g, q);
        if (!fits(line)) continue;
        if (first) return [q];
        list.push(q, { x: x + c * len / 200, y, z: z + s * len / 200, yaw: a + PI, len });
      }
    }
  }
  // 가운데 칸막이가 있거나 벽에 붙은 가구는 열린 쪽의 판 아래를 가로지른다.
  if (!list.length && r.kind !== 'chair') {
    const a = r.rot * PI / 180, c = cos(a), s = sin(a);
    for (const side of [-1, 1]) for (const off of [0, .1, -.1, .16]) {
      const x = cx + c * side * r.size[0] / 4 - s * off, z = cz + s * side * r.size[0] / 4 + c * off;
      if (!above(r, solid, x, z)) continue;
      for (const y of [.1, .2, .3]) {
        const q = { x: x - c * .3, y, z: z - s * .3, yaw: a, len: 60 };
        if (fits(placed(shapeOf('straight', { len: 60 }), q))) list.push(q, { x: x + c * .3, y, z: z + s * .3, yaw: a + PI, len: 60 });
      }
    }
  }
  paths.set(r, { solid, list });
  return list;
}

const blocked = { why: '조금 더 가까이에서 다시 이어 주세요.' };

const BOOST = piece('boost', { len: 80, v: 45 }), turns = [];
for (const r of [35, 45, 55, 65, 80]) for (const ang of [180, 90, 135]) for (const dir of [0, 1]) {
  const move = piece('curve', { r, ang, dir, bank: 15 });
  turns.push({ move, shape: shapeOf(move.k, move.a) });
}

function search(d, solid, roofs, until, budget, greed) {
  if (!roofs.length || performance.now() >= until) return blocked;
  if (d.pieces.some(p => p.auto || p.k === 'join')) return { why: '역으로 이은 길을 먼저 풀어 주세요.' };
  const t = build(d), [x, z] = roofs[0].center, strict = { ...solid, strict: true };
  // 가구의 어느 쪽으로든 들어가는 자리를 모두 목표로 삼는다.
  const docks = roofs.flatMap(r => passes(r, solid).map(q => ({ ...q, g: 0, turn: true })));
  const to = { x, z, y: .12, yaw: 0, docks, push: true, moves: q => [...approach(q.y), BOOST] };
  to.accept = (q, route, trail) => {
    if (performance.now() >= until || q.y < .07999 || q.y > .7) return;
    const c = cos(q.yaw), s = sin(q.yaw);
    for (const r of roofs) {
      if (performance.now() >= until) return;
      const dx = r.center[0] - q.x, dz = r.center[1] - q.z, along = dx * c + dz * s, side = dz * c - dx * s;
      if (q.y + .199 > r.top || abs(along) > 3 || abs(side) > 2.4) continue;
      const a = q.yaw - r.rot * PI / 180, u = cos(a), v = sin(a), w = r.size[0] / 2 - .06, h = r.size[1] / 2 - .06;
      const inside = (x, z) => abs(u * x - v * z) <= w && abs(v * x + u * z) <= h;
      const finish = pieces => {
        if (pieces.length + d.pieces.length > MOST) return;
        const next = { ...d, pieces: [...d.pieces, ...pieces] }, line = build(next);
        if (!undersOf(line, [r], solid).some(u => u.s > t.L && u.s1 < line.L - .04)) return;
        const { bad, web, L } = checkAll(next, strict, line);
        if (bad.size || !exits(line.end, solid, web, L, !!d.open)) return;
        if (simulate(line, { cars: d.train.cars }).end === 'open') return { pieces, id: r.id };
      };
      if (trail && !inside(-along, -side) && trail.some(([x, y, z]) => y < r.top && inside((x - q.x) * c + (z - q.z) * s - along, (z - q.z) * c - (x - q.x) * s - side))) {
        const result = finish(route());
        if (result) return result;
      }
      const tryMove = (last, shape) => {
        // 벽을 향한 책상은 판 아래에서 돌아 나와야 한다.
        if (inside(shape.end.x - along, shape.end.z - side)) return;
        let hits = 0;
        for (let i = 0; i <= shape.n; i += 3) if (inside(shape.p[i * 3] - along, shape.p[i * 3 + 2] - side) && ++hits >= 2) break;
        if (hits < 2 || !checkShape(placed(shape, q), strict).ok) return;
        return finish([...route(), { ...last, a: { ...last.a } }]);
      };
      if (along > -.25 && abs(side) <= .76) {
        const half = (abs(u) * r.size[0] + abs(v) * r.size[1]) / 2;
        const last = piece('straight', { len: max(30, ceil((along + half + .04) * 10) * 10) });
        const result = tryMove(last, shapeOf(last.k, last.a));
        if (result) return result;
      }
      if (along >= -.75 && along <= 1.8) for (const { move, shape } of turns) {
        const result = tryMove(move, shape);
        if (result) return result;
      }
    }
  };
  const result = connect(d, strict, { until, budget, to, greed });
  return result.pieces ? result : blocked;
}

/** 끝에서 그 가구 밑을 지나는 길. 찾은 뒤에도 잠깐(polish ms) 더 짧은 길을 찾아본다. */
export function through(d, solid, roof, { until = performance.now() + 3500, polish = 700 } = {}) {
  if (!roof) return blocked;
  const best = search(d, solid, [roof], until, 90000);
  return best.pieces && polish ? shorter(best, d, solid, roof, polish) : best;
}
/** 이미 찾은 길보다 짧은 길을 ms 동안 더 찾아본다 */
function shorter(best, d, solid, roof, ms) {
  let len = long(best.pieces);
  const end = performance.now() + ms;
  for (const greed of [1.6, 1.1]) {
    const q = search(d, solid, [roof], end, 90000, greed), l = q.pieces && long(q.pieces);
    if (l < len) { best = q; len = l; }
  }
  return best;
}
/** 길이(m)와 조각 수를 함께 따진 값 */
const long = pieces => pieces.reduce((v, p) => v + shapeOf(p.k, p.a).len + .3, 0);

/** 열차가 지금 끝까지 가는지. 도중에 멈추는 길은 뒤에 무엇을 이어도 못 가므로 찾지 않고 바로 조각을 뺀다. */
const reaches = d => simulate(build(d), { cars: d.train.cars }).end !== 'stuck';

/** 지금 끝에서 갈 길이 없으면 마지막 조각을 몇 개 빼면 되는지까지 찾아 준다: {pieces, drop} 또는 {why} */
export function throughOr(d, solid, roof, { first = 1800, each = 1000, most = 2600 } = {}) {
  if (!roof) return blocked;
  const r = reaches(d) ? through(d, solid, roof, { until: performance.now() + (d.pieces.length ? first : 6000) }) : blocked;      // 뺄 조각이 없으면 끝까지 찾아본다
  if (r.pieces) return r;
  const under = undersOf(build(d), [roof], solid).length, end = performance.now() + most;
  for (let n = 1; n <= 4 && n <= d.pieces.length && performance.now() < end; n++) {
    const less = { ...d, pieces: d.pieces.slice(0, -n) };
    if (undersOf(build(less), [roof], solid).length < under) break;      // 이미 그 밑을 지나는 길은 빼지 않는다
    const q = reaches(less) ? through(less, solid, roof, { until: performance.now() + each }) : blocked;
    if (q.pieces) return { ...q, drop: n };
  }
  return r;
}

/** 끝에서 가까운 차례. 이미 밑을 지난 가구는 뒤로 미룬다 */
function sortedFrom(d, solid, roofs) {
  const t = build(d), q = t.end, used = new Set(undersOf(t, roofs, solid).map(r => r.id));
  const cost = r => {
    const dx = r.center[0] - q.x, dz = r.center[1] - q.z;
    return hypot(dx, dz) - .35 * (dx * cos(q.yaw) + dz * sin(q.yaw)) + (used.has(r.id) ? 15 : 0);
  };
  return { used, sorted: [...roofs].sort((a, b) => cost(a) - cost(b)) };
}

export function nearest(d, solid, roofs, { until = performance.now() + 3500 } = {}) {
  const { used, sorted } = sortedFrom(d, solid, roofs);
  for (const repeat of [false, true]) for (const space of new Set(sorted.map(r => r.space))) {
    const group = sorted.filter(r => r.space === space && used.has(r.id) === repeat).slice(0, 12);
    if (!group.length) continue;
    const result = search(d, solid, group, until, 1500);
    if (result.pieces) return result;
    if (performance.now() >= until) return blocked;
  }
  return blocked;
}

/** 가까운 가구로 가는 길이 없으면 마지막 조각을 몇 개 빼면 되는지까지 찾아 준다: {pieces, id, drop} 또는 {why}
 *  여럿을 한꺼번에 찾아 보고(together ms), 없으면 가까운 여섯 곳을 하나씩 짧게(alone ms) 본 다음에야 조각을 하나 더 뺀다.
 *  둘 넘게 빼야 한다고 나오면 하나 덜 빼도 되는지 조금 더 오래(again ms) 다시 본다. 붙인 것을 모두 빼라고 하기 전에는 1.2초를 더 본다. 나머지는 most ms 안에서 하고, 그때까지 못 찾았으면 짧게만 더 본다. */
export function nearestOr(d, solid, roofs, { together = 1100, alone = 240, many = 6, again = 420, most = 3600 } = {}) {
  const start = performance.now(), under = undersOf(build(d), roofs, solid).length, cut = n => n ? { ...d, pieces: d.pieces.slice(0, -n) } : d;
  let least = 0;                                          // 적어도 이만큼은 빼야 열차가 끝까지 간다
  const each = (less, many, ms, end = start + most) => {      // end 가 지나면 더 보지 않는다
    for (const r of sortedFrom(less, solid, roofs).sorted.slice(0, many)) { if (performance.now() > end) break; const q = search(less, solid, [r], performance.now() + ms, 90000); if (q.pieces) return q; }
    return blocked;
  };
  for (let n = 0; n <= 6 && n <= d.pieces.length; n++) {
    const less = cut(n), late = performance.now() - start > most;
    if (n && undersOf(build(less), roofs, solid).length < under) break;      // 이미 가구 밑을 지나는 길은 빼지 않는다
    if (!reaches(less)) { least = n + 1; continue; }
    let q = nearest(less, solid, roofs, { until: performance.now() + (n === d.pieces.length ? 6000 : late ? together * .4 : n ? together : together * 1.5) }), drop = n;
    if (!q.pieces && !late) q = each(less, many, alone);
    if (!q.pieces) continue;
    while (drop > max(1, least)) { const p = each(cut(drop - 1), 5, again, start + most + (drop === d.pieces.length ? 1200 : 0)); if (!p.pieces) break; q = p; drop--; }
    q = shorter(q, cut(drop), solid, roofs.find(r => r.id === q.id), performance.now() - start > most ? 200 : 500);
    return drop ? { ...q, drop } : q;
  }
  return blocked;
}
