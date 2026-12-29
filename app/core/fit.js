// 고른 조각을 지금 끝에 맞게 저절로 줄이고 돌린다. 처음 하는 사람도 누르자마자 붙일 수 있는 모양이 나오게 하는 곳이다.
import { shapeOf, tidy, TYPES } from './pieces.js';
import { checkAll, checkShape, exits } from './check.js';
import { G, simulate } from './physics.js';
import { after, build, placed, startOf } from './track.js';
import { canJoin } from './connect.js';

/** 붙일 자리의 사정: 끝의 자리, 앞에 놓인 레일, 거기 닿을 때의 속도(m/s, 못 닿으면 null) */
export function spotOf(d, j = d.pieces.length) {
  const pre = { ...d, pieces: d.pieces.slice(0, j).filter(p => p.k !== 'join') };
  return solid => {
    const track = build(pre), { web, L, bad } = checkAll(pre, solid, track), sim = simulate(track, { cars: d.train.cars, spin: d.train.kind === 3 });
    return { pre, at: track.end, web, L, bad, open: !!d.open, sim, v: sim.end === 'open' ? sim.f.v[sim.n - 1] : null, last: pre.pieces[pre.pieces.length - 1] };
  };
}
const SIZE = { up: [], down: [], drop: [], straight: ['len'], curve: ['r'], helix: ['r', 'h'], hills: ['h', 'len'], loop: ['h'], cork: ['h', 'len'], roll: ['len'], zerog: ['h', 'len'], immel: ['h'], dive: ['h'], cobra: ['h'], boost: ['len'], brake: ['len'], splash: ['len'], sway: ['len', 'w'] };
const RISE = { loop: 1, cork: 1, immel: 1, zerog: 1, hills: 1, cobra: 1 };

/** 커브 다음에 이런 것들을 얼마나 붙일 수 있는지로 '넓은 쪽'을 고른다 */
let after3 = null;
const NEXT = () => after3 ??= [['straight', { len: 150 }], ['straight', { len: 260 }], ['up', { h: 80 }], ['curve', { r: 80, dir: 0 }], ['curve', { r: 80, dir: 1 }], ['hills', {}], ['loop', { h: 120 }], ['cork', {}]].map(([k, a]) => shapeOf(k, tidy(k, a)));
const roomy = (q, solid, web, s0, open) => NEXT().filter(g => checkShape(placed(g, q), solid, { web, s0, open }).ok).length;

/** 여기까지 놓으면 다음에 붙일 것도, 역으로 이을 길도 없는지 */
export const deadEnd = (q, spot, solid, len) => !exits(q, solid, spot.web, spot.L + len, spot.open) && !canJoin(q, startOf(spot.pre));

/** k 조각의 값 a 를 자리에 맞춘다. {a, ok, dead(다음 길이 없음), why(부딪힌 까닭)} */
export function fit(k, a, spot, solid) {
  const def = tidy(k, a), { at, web, L, open, v, last } = spot, high = Math.round((at.y - .2) * 100), reach = v === null ? 0 : v * v / 2 / G;
  const list = [], add = (more, cost) => list.push({ a: tidy(k, { ...def, ...more }), cost });
  const dirs = 'dir' in def ? [def.dir, 1 - def.dir] : [null], scales = [1, .8, .65, 1.25, .5, .4];
  if (k === 'down' || k === 'drop') {
    const most = Math.min(high, def.h);
    for (let h = most; h >= TYPES[k].a.h.min; h -= 20) for (const deg of [def.deg, k === 'down' ? 55 : 90]) add({ h: Math.floor(h / 10) * 10, deg }, (most - h) * .012 + (deg === def.deg ? 0 : .25));
  } else if (k === 'up') {
    for (let h = def.h; h >= 20; h -= 20) for (const deg of [def.deg, 60]) add({ h, deg }, (def.h - h) * .01 + (deg === def.deg ? 0 : .35));
  } else for (const dir of dirs) for (const s of scales) {
    const size = Object.fromEntries((SIZE[k] ?? []).filter(x => def[x] > 0).map(x => [x, def[x] * s]));
    if (dir !== null) size.dir = dir;
    for (const ang of k === 'curve' ? [def.ang, def.ang - 15, def.ang + 15, 45, 180].filter(x => x >= 15) : [null]) {
      if (ang !== null) size.ang = ang;
      for (const h of k === 'dive' ? [def.h * s, high - 10] : k === 'helix' ? [def.h * s, Math.max(def.h, -high), 0] : [null]) {
        if (h !== null) size.h = h;
        add(size, Math.abs(Math.log(s)) * 1.6 + (dir !== null && dir !== def.dir ? k === 'curve' ? .02 : .45 : 0) + (ang !== null ? Math.abs(ang - def.ang) * .012 : 0));
      }
    }
    if (!SIZE[k] || k === 'hold') break;
  }
  let best = null, first = null;
  const ahead = n => n === 0 ? 4 : n === 1 ? 1.5 : n === 2 ? .8 : n < 5 ? .3 : 0;      // 막다른 곳으로 가지 않게 한다
  for (const c of list) {
    if (best && c.cost >= best.cost) continue;
    const shape = shapeOf(k, c.a), res = checkShape(placed(shape, at), solid, { web, s0: L, open });
    if (c === list[0] || !first) first ??= { a: c.a, res };
    if (!res.ok) continue;
    const end = after(at, shape), ways = exits(end, solid, web, L + shape.len, open);
    let cost = c.cost + ahead(ways);
    if (k === 'curve') cost += (NEXT().length - roomy(end, solid, web, L + shape.len, open)) * .16;
    if (RISE[k] && v !== null) { const need = c.a.h / 100 * (k === 'loop' || k === 'cobra' ? 1.25 : 1.08) + .05; if (need > reach) cost += 1 + (need - reach) * 2; }
    if (!best || cost < best.cost) best = { a: c.a, cost, end, ways };
  }
  return best ? { a: best.a, ok: true, dead: !best.ways && !canJoin(best.end, startOf(spot.pre)) } : { a: first?.a ?? def, ok: false, why: first?.res };
}

/** 막힌 조각 앞에 커브나 오르막 하나를 넣으면 붙일 수 있는지 찾는다. {k, a}, 없으면 null */
export function bridge(k, a, spot, solid) {
  const ways = [], turns = [];
  for (const h of [120, 180, 80]) ways.push(['up', tidy('up', { h })]);
  for (const ang of [45, 90, 135, 180]) for (const r of [45, 65, 90]) for (const dir of [1, 0]) turns.push(['curve', tidy('curve', { ang, r, dir })]);
  for (const list of k === 'drop' || k === 'down' || k === 'dive' ? [ways, turns] : [turns, ways]) {
    let best = null;
    for (const [w, c] of list) {
      const g = shapeOf(w, c);
      if (!checkShape(placed(g, spot.at), solid, { web: spot.web, s0: spot.L, open: spot.open }).ok) continue;
      const q = { ...spot, at: after(spot.at, g), L: spot.L + g.len, last: { k: w, a: c, d: 0 } }, f = fit(k, a, q, solid);
      if (!f.ok) continue;
      const v = roomy(after(q.at, shapeOf(k, f.a)), solid, spot.web, q.L + 1, spot.open) - (c.ang ?? 0) / 90;
      if (!best || v > best.v) best = { v, k: w, a: c };
    }
    if (best) return best;
  }
  return null;
}
