// 열차의 움직임. 중력, 마찰, 공기 저항으로 속도가 정해진다. 1/120 초씩 똑같이 나눠 계산해 어느 기기에서나 결과가 같다.
import { TYPES } from './pieces.js';

/** 작아진 세계의 중력(m/s²). 실제(9.8)로 두면 방 하나를 1초도 안 돼 지나가고, 크기에 맞춰 1/5 로 줄이면 느리다. 그 사이에서 골랐다. */
export const G = 4.4;
export const KMH = 18;                                    // m/s → 화면에 적는 시속(크기 5배 × 3.6)
export const DT = 1 / 120;
export const GAP = .3;                                    // 칸 사이 간격(m)
export const START = 1.88;                                // 역에서 맨 앞 칸이 서는 자리
export const CHAIN = .95;
export const ROLL = .011;
const AIR = .0042, LAUNCH = 10, BRAKE = 9, WATER = .55, KICK = .75;
const { abs, sign, max, min } = Math;

/** track: build(d) 의 결과. 끝까지 미리 계산한 기록을 준다.
 *  end: 'done' 역에 돌아옴, 'open' 끊긴 끝에 닿음, 'stuck' 도중에 멈춤. f 는 1/60 초마다의 값들. */
export function simulate(track, { cars = 4, spin = false, most = 240 } = {}) {
  const { L, closed, parts } = track, f = { s: [], v: [], gv: [], gl: [], yaw: [] }, q = { p: [0, 0, 0], t: [0, 0, 0], u: [0, 0, 0], k: [0, 0, 0], w: 0 };
  let s = START, v = 0, t = 0, best = s, bestAt = 0, end = null, held = new Map(), turn = 0, turnV = 0, gv = 1, gl = 0, back = false;
  const goal = closed ? L + START : L, half = (cars - 1) * GAP / 2;
  const on = x => parts[track.W[track.find(track.wrap(x))]];
  for (let step = 0; !end; step++) {
    // 칸마다의 기울기와 놓인 조각
    let pull = 0, chain = false, boost = 0, brake = 0, wet = 0, hold = null, home = 0;
    for (let i = 0; i < cars; i++) {
      const x = s - i * GAP;
      track.at(x, q);
      pull -= G * q.t[1] / cars;
      const p = parts[q.w];
      if (p.k === 'up' && p.a.chain) chain = true;
      else if (p.k === 'boost') boost = max(boost, p.a.v / KMH);
      else if (p.k === 'brake') brake = p.a.v / KMH;
      else if (p.k === 'splash') wet += 1 / cars;
      else if (p.k === 'hold') hold = p;
      else if (p.k === 'station') home++;
    }
    for (let i = cars; i < 4 && !chain; i++) { const p = on(s - i * GAP); chain = s - i * GAP > 0 && p.k === 'up' && !!p.a.chain; }      // 짧은 열차도 네 칸짜리만큼은 체인이 밀어 준다. 아니면 칸 수만 줄여도 꼭대기를 못 넘는다
    track.at(s - half, q);
    // 느끼는 힘(중력의 몇 배). 몸 위쪽과 오른쪽으로 나눈다
    const r = [q.t[1] * q.u[2] - q.t[2] * q.u[1], q.t[2] * q.u[0] - q.t[0] * q.u[2], q.t[0] * q.u[1] - q.t[1] * q.u[0]], a = v * v / G;
    const nv = a * (q.k[0] * q.u[0] + q.k[1] * q.u[1] + q.k[2] * q.u[2]) + q.u[1], nl = a * (q.k[0] * r[0] + q.k[1] * r[1] + q.k[2] * r[2]) + r[1];
    gv += (nv - gv) * .11; gl += (nl - gl) * .11;           // 아주 짧은 떨림은 빼고 0.07초쯤의 평균으로 본다
    if (spin) {                                           // 옆으로 쏠리는 힘이 앉은 판을 돌린다
      turnV += (nl * 9 * Math.cos(turn) - turnV * .9) * DT;
      turnV = max(-9, min(9, turnV));
      turn += turnV * DT;
    }
    if (step % 2 === 0) { f.s.push(s); f.v.push(v); f.gv.push(gv); f.gl.push(gl); f.yaw.push(turn); }
    if (t > most) { end = 'stuck'; break; }

    const dir = sign(v), drag = G * ROLL * max(.35, Math.hypot(nv, nl)) + AIR * v * v + WATER * wet * v * v * .25;
    let acc = pull - dir * drag;
    if (v === 0 && abs(pull) <= G * ROLL) acc = 0;
    if (home && s < START + (cars - 1) * GAP + .3) { if (t > .8 && v < 1.15) acc = max(acc, 2.2); else if (t <= .8) acc = 0; }      // 역에서 밀어 준다
    if (chain && v < CHAIN) acc = max(acc, min(12, (CHAIN - v) / DT));
    if (boost && v < boost) acc = max(acc, LAUNCH);
    if (brake && v > brake) acc = min(acc, -BRAKE); else if (brake && v < KICK) acc = max(acc, 3);
    if (hold) {
      const h = held.get(hold.i) ?? held.set(hold.i, { t: 0, go: false }).get(hold.i), left = hold.s1 - .12 - s;
      if (!h.go) {
        const stop = Math.sqrt(max(0, 2 * 5 * left));
        if (v > stop) acc = min(acc, (stop - v) / DT * .5); else if (v < .5 && left > .06) acc = max(acc, 3);
        if (left <= .06 || (v < .08 && left < .2)) { v = 0; acc = 0; h.t += DT; if (h.t >= hold.a.sec) h.go = true; }
      } else if (v < .6) acc = max(acc, 3);
    }
    if (closed && s > L) {                                // 역으로 돌아왔다
      const left = goal - s, stop = Math.sqrt(max(0, 2 * 7 * left));
      if (v > stop) acc = min(acc, -max(BRAKE * 1.4, (v - stop) / DT * .5)); else if (v < .5) acc = 3;
      if (left < .012 || (v < .1 && left < .03)) { end = 'done'; v = 0; }
    }
    const was = v;
    v += acc * DT;
    if (was * v < 0 && abs(pull) <= G * ROLL * 1.02) v = 0;
    s += v * DT; t += DT;
    if (s < START && t > 1) { s = max(s, half * 2 + .02); if (v < 0 && s <= START) { v = 0; } }
    if (v < -.02) back = true;
    if (s > best + .002) { best = s; bestAt = t; } else if (t - bestAt > 6.5 && t > 6) end = 'stuck';
    if (!closed && s >= L) { s = L; end = 'open'; }
  }
  if (closed && end === 'done') { f.s.push(goal); f.v.push(0); f.gv.push(1); f.gl.push(0); f.yaw.push(turn); }
  const w = track.W[track.find(track.wrap(min(best, closed ? best : L)))];
  return { f, n: f.s.length, time: t, end, cars, spin, best, back, stop: end === 'stuck' ? { s: best, w, part: parts[w], next: parts[min(parts.length - 1, w + 1)] } : null };
}

/** 멈춘 까닭을 쉬운 말로. */
export function whyStuck(track, sim) {
  if (sim.end !== 'stuck') return null;
  const at = track.at(sim.best).p, part = sim.stop.part, name = part.k === 'station' ? '역' : TYPES[part.k].name;
  let need = 0;
  for (let s = sim.best; s < track.L && s < sim.best + 8; s += .05) { const y = track.at(s).p[1]; if (y > at[1] + need) need = y - at[1]; else if (need && y < at[1] + need - .02) break; }
  return { at, i: part.i, name, back: sim.back, need, text: need > .03 ? `${name}에서 속도가 모자라 ${sim.back ? '되돌아 내려왔습니다' : '멈췄습니다'}. ${need * 5 > 6 ? '앞에 급발진을 넣어 보세요.' : `앞 오르막을 ${Math.max(1, Math.ceil(need * 5))}m 더 높이거나 급발진을 넣어 보세요.`}` : `${name}에서 힘이 다해 멈췄습니다.` };
}
