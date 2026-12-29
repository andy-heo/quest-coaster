// 달린 기록에서 잰 값과 점수를 만든다.
import { DECOR } from './pieces.js';
import { KMH, START } from './physics.js';
import { BIG, flips } from './track.js';
import { roofsOf, undersOf } from './under.js';
import { LIFT } from './solid.js';

const { max, min, abs, round } = Math, soft = (x, full) => 1 - Math.exp(-x / full);      // full 에서 63%, 두 배에서 86%
const one = x => round(clamp(x, 0, 10) * 10) / 10, clamp = (v, a, b) => max(a, min(b, v));

/** solid 를 주면 가구 옆을 아슬아슬하게 지난 곳도 센다. */
export function measure(track, sim, solid = null) {
  const { f, n } = sim, { parts, L } = track, to = min(sim.best, L), m = {};
  let top = 0, low = 99, air = 0, hi = 1, lo = 1, side = 0, vmax = 0, fast = 0, slow = 0, sideTime = 0, bump = 0, whirl = 0;
  const A = { p: [0, 0, 0], t: [0, 0, 0], u: [0, 0, 0], k: [0, 0, 0], w: 0 }, B = { p: [0, 0, 0], t: [0, 0, 0], u: [0, 0, 0], k: [0, 0, 0], w: 0 };
  for (let i = 0; i < n; i++) {
    const v = abs(f.v[i]), x = f.gv[i];
    vmax = max(vmax, v);
    if (f.s[i] > START + 1.2 && f.s[i] < L - .1) {
      hi = max(hi, x); lo = min(lo, x); side = max(side, abs(f.gl[i]));
      if (x < .3) air += 1 / 60;
      if (abs(f.gl[i]) > 1.3) sideTime += 1 / 60;
      if (x > 5.5 || x < -2) bump += 1 / 60;
      if (v > 1.5 && i % 2 === 0) { track.at(f.s[i], A); track.at(f.s[i] + .03, B); if (Math.acos(max(-1, min(1, A.u[0] * B.u[0] + A.u[1] * B.u[1] + A.u[2] * B.u[2]))) / .03 * v > 10) whirl += 1 / 30; }      // 1초에 570도보다 빨리 도는 시간
      if (v > 2.6) fast += 1 / 60;
      if (v < .7) slow += 1 / 60;
    }
  }
  const last = track.find(to);
  let drop = 0, peak = track.P[1], drops = 0, inDrop = false, valley = peak;
  for (let i = 0; i <= last; i++) {
    const y = track.P[i * 3 + 1];
    top = max(top, y); low = min(low, y);
    if (y > valley + .12) { if (inDrop) { inDrop = false; } peak = y; valley = y; } else if (y > peak && !inDrop) { peak = valley = y; }
    if (y < valley) { valley = y; if (!inDrop && peak - y > .4) { inDrop = true; drops++; } drop = max(drop, peak - y); }
  }
  const rode = parts.filter(q => q.i >= 0 && q.k !== 'join' && q.s0 < to - .1), kinds = new Set(rode.map(q => q.k)), rooms = new Set();
  let close = 0, closeAt = -9;
  if (solid) for (let i = 0; i <= last; i += 4) {
    const u = track.U, p = track.P, x = p[i * 3] + u[i * 3] * LIFT, y = p[i * 3 + 1] + u[i * 3 + 1] * LIFT, z = p[i * 3 + 2] + u[i * 3 + 2] * LIFT, r = solid.roomAt(x, z);
    if (r) rooms.add(r.id);
    if (track.S[i] - closeAt > 1.2 && y > .3 && solid.blocked(x, y, z, !!track.d.open, .2) === 1) { close++; closeAt = track.S[i]; }
  }
  const decor = Object.fromEntries(Object.entries(DECOR).map(([k, b]) => [k, rode.filter(q => q.d & b).length]));
  Object.assign(m, { time: sim.time, len: to, kmh: round(vmax * KMH), top, tall: round(top * BIG * 10) / 10, drop, drops, gmax: hi, gmin: lo, side, air, flips: flips(track, 0, last), kinds, rooms, close, decor, fast, slow, sideTime, bump, whirl, chains: rode.filter(q => q.k === 'up' && q.a.chain).length, splash: rode.filter(q => q.k === 'splash').length, count: k => rode.filter(q => q.k === k).length, boosts: rode.filter(q => q.k === 'boost').length, turns: k => rode.filter(q => q.k === k).reduce((s, q) => s + (q.a.n ?? 1), 0), done: sim.end === 'done', spin: sim.spin, night: !!track.d.night });
  m.unders = solid?.items ? undersOf(track, roofsOf(solid, solid), solid).filter(q => q.s <= to) : [];
  m.under = m.unders.length;
  return m;
}

/** 신남, 무서움, 멀미(0~10)와 까닭. */
export function score(m) {
  const deco = min(1, (m.decor.tunnel + m.decor.rings + m.decor.confetti + m.decor.flame + m.decor.photo + m.decor.bubbles + m.splash) / 6), g = max(0, m.gmax - 1);
  const parts = {
    속도: 2.1 * soft(max(0, m.kmh - 20), 45), 낙하: 1.5 * soft(m.drop, 1.3) + .7 * soft(m.drops, 3), 뒤집기: 1.6 * soft(m.flips, 3), 에어타임: 1.2 * soft(m.air, 1.6),
    '여러 가지 조각': 1.5 * soft(max(0, m.kinds.size - 1), 5), 길이: 1.2 * soft(m.len, 45), 볼거리: .45 * soft(m.under, 3) + .9 * deco + .7 * soft(m.close, 4) + .5 * soft(max(0, m.rooms.size - 1), 2) + (m.spin ? .4 : 0),
  };
  let fun = Object.values(parts).reduce((a, b) => a + b, 0);
  const bad = [];
  const dull = m.slow > 14 ? min(1.2, (m.slow - 14) * .08) : 0, hard = min(2, m.bump * 2.2), tug = min(1.2, m.sideTime * .25), spun = min(1.6, m.whirl * 1.1), short = m.len < 12 ? (12 - m.len) * .22 : 0;
  if (dull > .3) bad.push(['느리게 가는 곳이 길어요', dull]);
  if (hard > .3) bad.push([m.gmax > 5.5 ? '눌리는 힘이 너무 세요' : '몸이 너무 튀어 올라요', hard]);
  if (tug > .3) bad.push(['옆으로 쏠려요', tug]);
  if (spun > .3) bad.push(['너무 빨리 돌아요', spun]);
  if (short > .3) bad.push(['코스가 짧아요', short]);
  fun = (fun - dull - hard - tug - spun - short) * 1.02;
  const fear = 3.1 * soft(max(0, m.kmh - 15), 55) + 2.4 * soft(m.drop, 1.6) + 1.9 * soft(m.flips, 3.5) + 1.5 * soft(m.air, 2.2) + 1.6 * soft(g, 3.2) + (m.night ? 1.8 : 0);      // 불을 끄면 더 무섭다
  const sick = 2.6 * soft(m.flips, 5) + 2.2 * soft(m.sideTime, 3) + 1.8 * soft(g, 4) + 1.4 * soft(m.air, 4) + (m.spin ? 1.8 : 0) + 1.2 * soft(m.whirl, .6) + 1.2 * soft(m.bump, 1) + .5 * soft(m.count('helix') + m.count('sway'), 2);
  const best = Object.entries(parts).map(([k, v]) => [k, v]).sort((a, b) => b[1] - a[1]);
  return { fun: one(fun), fear: one(fear), sick: one(sick), parts, best: best.slice(0, 2).map(b => b[0]), bad: bad.sort((a, b) => b[1] - a[1]).map(b => b[0]) };
}

/** 더 재미있게 하는 방법 하나 */
export function tip(m, r, calm = false) {                  // calm: 뒤집으라는 말을 하지 않는다
  if (r.bad.includes('코스가 짧아요')) return '언덕이나 루프를 더 붙여 길게 만들어 보세요.';
  if (r.bad.includes('눌리는 힘이 너무 세요')) return '빠른 곳의 커브와 골짜기를 크게 하면 눌리는 힘이 줄어요.';
  if (r.bad.includes('몸이 너무 튀어 올라요')) return '언덕을 낮추거나 길게 하면 덜 튀어요.';
  if (r.bad.includes('옆으로 쏠려요')) return '빠른 커브는 더 많이 기울여 보세요.';
  if (r.bad.includes('너무 빨리 돌아요')) return m.flips ? '롤과 스크류의 한 바퀴 길이를 늘리면 덜 어지러워요.' : '커브를 더 크게 하면 덜 어지러워요.';
  if (r.bad.includes('느리게 가는 곳이 길어요')) return '오르막을 가파르게 하거나 급발진을 넣어 보세요.';
  if (m.drop < 1) return '더 높이 올라갔다가 급낙하로 떨어져 보세요.';
  if (!m.flips && !calm) return '360도 루프나 스크류를 넣어 뒤집어 보세요.';
  if (!m.under) return '책상이나 의자 밑으로 달려 보세요.';
  if (m.air < .5) return '내려온 다음 낙타 언덕을 넣으면 몸이 떠요.';
  if (m.kinds.size < 6) return '아직 안 써 본 조각을 넣어 보세요.';
  if (m.splash + m.decor.tunnel + m.decor.confetti + m.decor.rings < 2) return '터널이나 물보라 같은 볼거리를 넣어 보세요.';
  return '다른 방까지 이어서 더 긴 코스를 만들어 보세요.';
}
