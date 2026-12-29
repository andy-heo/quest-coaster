// "역까지 자동으로 잇기". 지금 끝에서 역의 시작까지 부딪히지 않는 길을 찾아 보통 조각들로 만든다.
import { jointLean, joinShape, shapeOf, tidy, tightest } from './pieces.js';
import { checkAll, checkShape } from './check.js';
import { LIFT } from './solid.js';
import { after, assemble, build, clone, placed, startOf } from './track.js';
import { CHAIN, G, KMH, ROLL, simulate } from './physics.js';

const { PI, cos, sin, hypot, abs, max, min, round, floor } = Math, norm = a => Math.atan2(sin(a), cos(a));
const TURN = .5, FADE = 4, WT = 4;                         // 이을 자리 앞에서 몸을 1라디안 돌리는 값(m), 그 값을 따지기 시작하는 거리(m), 어림 거리의 무게
const p = (k, a) => ({ k, a: tidy(k, a), d: 0, auto: 1 });
const MOVES = [];
for (const len of [40, 100, 200]) MOVES.push(p('straight', { len }));
for (const r of [42, 60, 90]) for (const ang of [30, 45, 90]) for (const dir of [0, 1]) MOVES.push(p('curve', { ang, r, dir, bank: r < 80 ? 45 : 35 }));
for (const dir of [0, 1]) { MOVES.push(p('curve', { ang: 180, r: 42, dir, bank: 40 })); for (const ang of [90, 180]) for (const h of [-60, -30]) MOVES.push(p('curve', { ang, r: 65, h, dir, bank: 40 })); }
for (const [len, w] of [[120, 30], [160, 60]]) for (const dir of [0, 1]) MOVES.push(p('sway', { len, w, dir, bank: 20 }));
for (const h of [20, 40, 80, 140]) MOVES.push(p('down', { h, deg: 40 }));
for (const h of [20, 40, 80]) MOVES.push(p('up', { h, deg: 40, chain: 1 }));

const HOME = [...MOVES, p('boost', { len: 80, v: 45 })];      // 역으로 돌아갈 때는 급발진도 스스로 놓는다
const TIGHT = [...MOVES, ...[0, 1].flatMap(dir => [90, 180].map(ang => p('curve', { ang, r: 35, dir, bank: 30 })))];      // 그래도 못 찾으면 더 급하게 돌아 본다
/** 조각을 지난 뒤에 남는 힘(v²/2). 평지에서는 마찰로 줄고 내려오면 는다. 0 보다 작으면 도중에 멈춘다. */
const left = (e, k, a, len, dy) => {
  if (e === Infinity) return e;
  e -= G * dy + (G * ROLL * 1.15 + .0084 * max(0, e)) * len;
  return k === 'up' && a.chain ? max(e, CHAIN * CHAIN / 2) : k === 'boost' ? max(e, (a.v / KMH) ** 2 / 2) : e;
};

export function approach(y) {
  const h = round((y - .1) * 10) * 10;
  if (h < 20) return MOVES;
  return [...MOVES, p('down', { h, deg: 60 }), p('down', { h, deg: 35 }), ...[0, 1].flatMap(dir => [90, 180].map(ang => p('curve', { r: 55, ang, dir, h: -h, bank: 30 })))];
}

class Heap {
  constructor() { this.a = []; }
  push(v) { const a = this.a; let i = a.push(v) - 1; while (i) { const j = (i - 1) >> 1; if (a[j].f <= v.f) break; a[i] = a[j]; i = j; } a[i] = v; }
  pop() { const a = this.a, top = a[0], v = a.pop(); if (a.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= a.length) break; if (c + 1 < a.length && a[c + 1].f < a[c].f) c++; if (a[c].f >= v.f) break; a[i] = a[c]; i = c; } a[i] = v; } return top; }
}

const FLOORS = [.17, .28, .42, .6, .82, 1.08, 1.4, 1.75, 2.1, 2.5], ABOVE = [3.1, 3.8, 4.6, 5.5], UP = 1.5, DOWN = .7;      // 층마다의 높이(열차 가운데, m), 1m 오르고 내리는 값
/** 목표로부터의 거리. 10cm 칸을 높이마다 두고 목표에서 거꾸로 퍼지므로 가구 밑에서 빠져나와 벽을 넘는 길까지 안다. 물어본 자리까지만 퍼진다. */
function far(docks, solid, open) {
  const cell = .1, ys = open ? [...FLOORS, ...ABOVE] : FLOORS, [ox, oz] = solid.origin, w = Math.ceil(solid.size[0] * solid.cell / cell), h = Math.ceil(solid.size[2] * solid.cell / cell), size = w * h;
  const dist = new Float64Array(size * ys.length).fill(Infinity), free = new Uint8Array(size * ys.length), from = new Int16Array(size * ys.length), STEP = .025, queue = [];      // 값을 2.5cm 마다 나눈 줄에 담는다
  const level = y => { let k = 0; for (let i = 1; i < ys.length; i++) if (abs(ys[i] - y) < abs(ys[k] - y)) k = i; return k; };
  const at = (x, z) => { const i = floor((x - ox) / cell), j = floor((z - oz) / cell); return i < 0 || j < 0 || i >= w || j >= h ? -1 : j * w + i; };
  const put = (i, d) => { if (d < dist[i]) { dist[i] = d; (queue[floor(d / STEP)] ??= []).push(i); } };
  const clear = i => {                                     // 1 넉넉함, 3 의자 다리 사이처럼 좁음, 0 막힘
    if (!free[i]) { const x = ox + (i % size % w + .5) * cell, y = ys[floor(i / size)], z = oz + (floor(i % size / w) + .5) * cell; free[i] = !solid.blocked(x, y, z, open) ? 2 : !solid.blocked(x, y, z, open, .05) ? 4 : 1; }
    return free[i] - 1;
  };
  for (const [n, q] of docks.entries()) { const i = at(q.x, q.z), k0 = level(q.y + LIFT); if (i >= 0) for (const k of [k0 - 1, k0, k0 + 1]) if (ys[k]) { const e = q.g + abs(ys[k] - q.y - LIFT); if (e < dist[k * size + i]) from[k * size + i] = n; put(k * size + i, e); } }
  let now = 0;
  const spread = until => {                                // until 의 거리가 정해질 때까지 퍼진다
    for (; now < queue.length; now++) {
      const list = queue[now];
      if (!list) continue;
      while (list.length) {
        const i = list.pop(), d = dist[i];
        if (floor(d / STEP) !== now) continue;
        const k = floor(i / size), j = i % size, x = j % w, z = floor(j / w);
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if ((dx || dz) && x + dx >= 0 && z + dz >= 0 && x + dx < w && z + dz < h) { const q = i + dz * w + dx, e = d + (dx && dz ? .1414 : .1), c = e < dist[q] && clear(q); if (c) { const v = d + (e - d) * c; if (v < dist[q]) from[q] = from[i]; put(q, v); } }
        if (k + 1 < ys.length) { const q = i + size, e = d + (ys[k + 1] - ys[k]) * DOWN; if (e < dist[q] && clear(q)) { from[q] = from[i]; put(q, e); } }
        if (k) { const q = i - size, e = d + (ys[k] - ys[k - 1]) * UP; if (e < dist[q] && clear(q)) { from[q] = from[i]; put(q, e); } }
      }
      queue[now] = null;
      if (dist[until] < now * STEP) return;
    }
  };
  return ({ x, y, z, yaw }) => {
    const j = at(x, z), k = level(y + LIFT);
    if (j < 0) return Infinity;
    let best = Infinity;
    for (const q of [k, k - 1, k + 1]) if (ys[q] && clear(q * size + j)) {
      const i = q * size + j;
      if (!(dist[i] < now * STEP)) spread(i);
      let v = dist[i] + abs(ys[q] - y - LIFT) * (ys[q] > y + LIFT ? UP : DOWN);
      const dock = docks[from[i]];
      if (dock.turn) v += TURN * abs(norm(yaw - dock.yaw)) * max(0, 1 - v / FADE);      // 이을 자리에 가까울수록 방향도 맞아야 한다
      if (v < best) best = v;
      if (q === k && v < Infinity) break;
    }
    return best;
  };
}

/** 마지막 한 조각으로 역에 이을 수 있는지 */
export function canJoin(from, goal) {
  const dx = goal.x - from.x, dz = goal.z - from.z, dy = goal.y - from.y, ahead = dx * cos(from.yaw) + dz * sin(from.yaw), back = dx * cos(goal.yaw) + dz * sin(goal.yaw), d = hypot(dx, dz);
  if (d < .25 || d > 3.2 || ahead < d * .35 || back < d * .35 || abs(norm(goal.yaw - from.yaw)) > 1.7 || abs(dy) > d * .75) return null;
  const g = joinShape(from, goal);
  return tightest(g) >= .36 ? g : null;
}

/** 역 뒤에서 마지막 한 조각으로 이을 수 있는 자리들. 길 찾기는 역이 아니라 이 자리들을 향한다. */
function docksOf(goal, solid, open, web, L, fine = false) {
  const out = [], c = cos(goal.yaw), s = sin(goal.yaw), gap = fine ? .16 : .4;
  for (let back = fine ? .32 : .6; back <= 2.6; back += gap) for (let side = -gap * floor(2 / gap); side <= 2; side += gap) for (const up of fine ? [0, .15, -.15, .4, -.4] : [0, .3, -.3]) for (let a = -6; a <= 6; a++) {
    const q = { x: goal.x - c * back - s * side, y: goal.y + up, z: goal.z - s * back + c * side, yaw: goal.yaw + a * PI / 12 };
    if (a * side > .001 || q.y < .08 || solid.blocked(q.x, q.y + LIFT, q.z, open)) continue;
    const g = canJoin(q, goal);
    if (g && checkShape(g, solid, { web, s0: L + 9, open, L: L + 9 + g.len }).ok) out.push({ ...q, g: g.len * .5, turn: true });
  }
  return fine || out.length > 20 ? out : docksOf(goal, solid, open, web, L, true);      // 구석에 놓인 역은 더 촘촘히 본다
}

// to.accept 가 있으면 진입점에서 직선을 붙여 본 뒤 채택할 수 있다.
/** 설계 d 의 끝을 역에 잇는다. {pieces} 또는 {why}. budget 은 살펴볼 자리의 수. push 가 참이면 열차가 멈추지 않는 길만 찾는다. greed 가 작으면 더 짧은 길을 오래 찾는다. to 를 주면 역 대신 그 자리 가까이까지만 간다(완성 코스를 짤 때 쓴다). */
export function connect(d, solid, { budget = 16000, to = null, until = Infinity, push = true, greed = WT } = {}) {
  d = clone(d);
  while (d.pieces.length && (d.pieces[d.pieces.length - 1].auto || d.pieces[d.pieces.length - 1].k === 'join')) d.pieces.pop();      // 전에 자동으로 이은 것은 새로 찾는다
  const made = assemble(d), goal = to ?? startOf(d), open = !!d.open, { web, L, bad } = checkAll(d, solid, made), from = made.end;
  if (bad.size) return { why: '빨갛게 표시된 조각부터 고쳐 주세요.' };
  const c = cos(goal.yaw), v = sin(goal.yaw), docks = to ? to.docks ?? [.4, 0, -.4].map(back => ({ ...goal, x: goal.x - c * back, z: goal.z - v * back, g: 0 })) : docksOf(goal, solid, open, web, L);
  if (!docks.length) return { why: '역 뒤가 막혀 있어 이을 수 없습니다. 역을 다른 곳으로 옮겨 주세요.' };
  const guess = far(docks, solid, open);
  if (!Number.isFinite(guess(from))) return { why: '끝이 막혀 있습니다. 마지막 조각을 지우고 다시 이어 주세요.' };
  const seen = new Map(), key = (q, e) => `${round(q.x / .16)},${round(q.z / .16)},${round(q.y / .16)},${round(norm(q.yaw) / (PI / 12)) % 24},${e < .16 ? 0 : e < .4 ? 1 : 2}`, heap = new Heap();
  // 역 앞에 이미 놓인 레일과는 이어질 것이므로 부딪힌 것으로 치지 않는다: 이은 뒤 다시 정확히 본다
  const root = { q: from, g: 0, f: guess(from) * 2.5, s: L, e: to && !to.push || !push ? Infinity : power(d), prev: null, move: null };
  heap.push(root);
  let count = 0;
  // 같은 쪽으로 도는 커브가 이어지면 이음매에서도 기울어 있다. 그 모양으로도 지나가는지 본다.
  const move = a => a?.move ?? (a === root ? d.pieces.at(-1) : null), leans = n => {
    const a = n.prev, b1 = a && jointLean(move(a), n.move);
    if (!b1) return true;
    if (a.move && !checkShape(placed(shapeOf(a.move.k, a.move.a, jointLean(move(a.prev), a.move), b1), a.prev.q), solid, { web, s0: a.prev.s, open }).ok) return false;
    return checkShape(placed(shapeOf(n.move.k, n.move.a, b1, 0), a.q), solid, { web, s0: a.s, open }).ok;
  };
  while (heap.a.length && count < budget && (count & 15 || performance.now() < until)) {
    const n = heap.pop(), k = key(n.q, n.e);
    if (seen.has(k) && seen.get(k) <= n.g || crosses(n) || !leans(n)) continue;
    seen.set(k, n.g);
    count++;
    if (to) {
      if (to.accept) {
        const result = to.accept(n.q, () => {
          const list = [];
          for (let a = n; a.move; a = a.prev) list.unshift({ ...a.move, a: { ...a.move.a } });
          return merge(list).map(q => ({ ...q, auto: 0 }));
        }, n.m);
        if (result) return result;
      } else if (hypot(n.q.x - goal.x, n.q.z - goal.z) < (to.near ?? .3) && abs(n.q.y - goal.y) < .13 && abs(norm(n.q.yaw - goal.yaw)) < (to.turn ?? .14)) {
        const list = [];
        for (let a = n; a.move; a = a.prev) list.unshift({ ...a.move, a: { ...a.move.a } });
        return { pieces: merge([...d.pieces, ...list]).map(q => ({ ...q, auto: 0 })), count };
      }
    } else if (hypot(n.q.x - goal.x, n.q.z - goal.z) < 3.2) {
      const g = canJoin(n.q, goal);
      if (g && left(n.e, 'join', null, g.len, goal.y - n.q.y) > .04 && checkShape(g, solid, { web, s0: n.s, open, L: n.s + g.len }).ok) {
        const list = [];
        for (let a = n; a.move; a = a.prev) list.unshift({ ...a.move, a: { ...a.move.a } });
        const out = merge([...d.pieces, ...list, { k: 'join', a: {}, d: 0, auto: 1 }]), whole = { ...d, pieces: out };
        if (!checkAll(whole, solid).bad.size) return { pieces: enough(whole).pieces, count };
      }
    }
    for (const m of to?.moves?.(n.q) ?? (to ? MOVES : push ? HOME : TIGHT)) {
      const shape = shapeOf(m.k, m.a), g = placed(shape, n.q), q = after(n.q, shape), cost = shape.len * (m.k === 'up' ? 1.6 : 1) + (m.k === 'straight' ? 0 : m.k === 'boost' ? .8 : .25), e = left(n.e, m.k, m.a, shape.len, shape.end.y), kk = key(q, e), gg = n.g + cost;
      if (e < .04 || seen.has(kk) && seen.get(kk) <= gg) continue;
      const h = guess(q);
      if (h === Infinity || !checkShape(g, solid, { web, s0: n.s, open }).ok) continue;
      heap.push({ q, g: gg, f: gg + h * greed, s: n.s + shape.len, e, prev: n, move: m, pts: g });
    }
  }
  return { why: '역까지 가는 길을 찾지 못했습니다. 끝을 역 쪽으로 더 옮긴 뒤 눌러 주세요.', count };
}

/** 지금 끝에 닿을 때 열차에 남은 힘. 거기까지 못 가면 힘을 따지지 않는다. */
function power(d) { const sim = simulate(build(d), { cars: d.train.cars }); return sim.end === 'open' ? sim.f.v.at(-1) ** 2 / 2 : Infinity; }

/** 잇지 못하면 마지막 조각을 몇 개 빼면 되는지까지 찾아 준다: {why, alt: {pieces, drop: [뺀 조각의 종류]}} */
export function connectOr(d, solid, limit = Infinity) {      // limit: 이만큼(ms) 찾고도 못 찾으면 그만둔다
  const t0 = performance.now(), r = connect(d, solid, { until: t0 + limit * .5 });
  if (r.pieces) return r;
  const any = connect(d, solid, { until: t0 + limit * .75, push: false });      // 멈추지 않는 길이 없으면 이어지기만 하는 길이라도 찾는다. enough 가 급발진을 넣어 본다
  if (any.pieces) return any;
  const mine = clone(d);
  while (mine.pieces.length && (mine.pieces[mine.pieces.length - 1].auto || mine.pieces[mine.pieces.length - 1].k === 'join')) mine.pieces.pop();
  for (let n = 1; n <= 3 && mine.pieces.length > 1; n++) {
    mine.pieces.pop();
    const q = connect(mine, solid, { budget: 6000, until: t0 + limit });
    if (q.pieces) return { ...r, alt: { pieces: q.pieces, drop: clone(d).pieces.filter(p => !p.auto && p.k !== 'join').slice(-n).map(p => p.k) } };
  }
  return r;
}

/** 새로 찾은 길이 제 앞부분과 부딪히는지 */
function crosses(n) {
  if (!n.pts) return false;
  const { p, u } = n.pts, m = [];
  for (let i = 0; i <= n.pts.n; i += 5) m.push([p[i * 3] + u[i * 3] * .09, p[i * 3 + 1] + u[i * 3 + 1] * .09, p[i * 3 + 2] + u[i * 3 + 2] * .09]);
  n.m = m; n.c = m[m.length >> 1]; n.r = n.pts.len / 2;
  n.pts = null;
  for (let a = n.prev; a?.move; a = a.prev) {
    if (hypot(a.c[0] - n.c[0], a.c[1] - n.c[1], a.c[2] - n.c[2]) > a.r + n.r + .3) continue;
    for (let i = 0; i < a.m.length; i++) for (let j = 0; j < m.length; j++) if (hypot(a.m[i][0] - m[j][0], a.m[i][1] - m[j][1], a.m[i][2] - m[j][2]) < .27 && n.s - n.r * 2 - a.s + (a.m.length - 1 - i + j) * .125 > .65) return true;
  }
  return false;
}

/** 이어진 직선은 하나로 */
function merge(list) {
  const out = [];
  for (const q of list) {
    const l = out[out.length - 1];
    if (q.auto && l?.auto && q.k === 'straight' && l.k === 'straight' && l.a.len + q.a.len <= 400) l.a.len += q.a.len;
    else out.push(q);
  }
  return out;
}

/** 역까지 못 가면 자동으로 이은 직선을 급발진으로 바꾼다. */
export function enough(d) {
  const run = x => simulate(build(x), { cars: x.train.cars });
  let best = d;
  for (let i = 0; i < 14; i++) {
    const sim = run(best);
    if (sim.end === 'done') return best;
    const w = sim.stop?.part.i ?? -1, next = clone(best);
    let j = -1, up = -1;
    best.pieces.forEach((q, k) => {
      if (k > w && w >= 0 || !q.auto) return;
      if (q.k === 'straight' && q.a.len >= 80) j = k;
      if (q.k === 'boost' && q.a.v < 100) up = k;
    });
    if (j < 0 && up < 0) return best;
    if (j > up || up < 0) {
      const rest = best.pieces[j].a.len - 80;
      next.pieces[j] = p('boost', { len: rest < 30 ? 80 + rest : 80, v: 45 });      // 남는 길이가 짧으면 버리지 않고 급발진에 더한다. 버리면 뒤의 레일이 모두 밀려 부딪힌다
      if (rest >= 30) next.pieces.splice(j + 1, 0, p('straight', { len: rest }));
    } else next.pieces[up].a.v = min(100, next.pieces[up].a.v + 15);      // 더 바꿀 직선이 없으면 이미 놓은 급발진을 세게 한다
    best = next;
  }
  return best;
}

