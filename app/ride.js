// 타기: 미리 계산한 기록을 그대로 따라 열차를 움직이고 카메라를 놓는다. 계산은 core/physics.js, 여기는 보여 주기만 한다.
import * as THREE from 'three';
import { LOW, backOf, overhead, riseOf } from './core/chase.js';
import { viewOf } from './core/doors.js';
import { DECOR } from './core/pieces.js';
import { G, GAP, KMH } from './core/physics.js';
import { makeEyes } from './core/reel.js';
import { BIG } from './core/track.js';
import { LIFT } from './core/solid.js';

const { min, max, abs, sin, cos, hypot, exp, floor, round } = Math, clamp = (v, a, b) => max(a, min(b, v)), V = () => new THREE.Vector3();
export const VIEWS = [{ id: 'front', name: '맨 앞자리' }, { id: 'chase', name: '뒤에서' }, { id: 'side', name: '옆에서' }, { id: 'free', name: '자유롭게' }];

/** 끊긴 끝을 지나면 던진 공처럼 날아가는 레일. track.at 과 똑같이 읽는다. */
export function runaway(track, v) {
  const e = track.at(track.L), p0 = [...e.p], t0 = [...e.t], u0 = [...e.u], L = track.L;
  return {
    ...track, wrap: x => x, at(s, out = { p: [0, 0, 0], t: [0, 0, 0], u: [0, 0, 0], k: [0, 0, 0], w: 0 }) {
      if (s <= L) return track.at(s, out);
      const t = (s - L) / max(v, .3), d = [t0[0] * v, t0[1] * v - G * t, t0[2] * v], l = hypot(...d) || 1;
      for (let j = 0; j < 3; j++) { out.p[j] = p0[j] + t0[j] * v * t - (j === 1 ? G * t * t / 2 : 0); out.t[j] = d[j] / l; out.k[j] = 0; }
      const q = u0[0] * out.t[0] + u0[1] * out.t[1] + u0[2] * out.t[2];
      for (let j = 0; j < 3; j++) out.u[j] = u0[j] - out.t[j] * q;
      const m = hypot(...out.u) || 1;
      for (let j = 0; j < 3; j++) out.u[j] /= m;
      return out;
    },
  };
}

/** track, sim: 달릴 레일과 기록. train: makeTrain 의 것. hooks: {event(name, data)} */
export function makeRide({ track, sim, train, sparks, solid, camera, hooks = {}, calm = () => false, free = () => [1, 1] }) {
  const { f, n } = sim, vEnd = f.v[n - 1], path = sim.end === 'open' ? runaway(track, max(.4, vEnd)) : track, open = !!track.d.open, q = { p: [0, 0, 0], t: [0, 0, 0], u: [0, 0, 0], k: [0, 0, 0], w: 0 }, a = { ...q, p: [0, 0, 0], t: [0, 0, 0], u: [0, 0, 0] };
  const st = { t: 0, s: f.s[0], v: 0, g: 1, gl: 0, yaw: 0, view: 'front', done: false, height: 0, i: -1, arms: false, look: { x: 0, y: 0 }, orbit: { yaw: .8, pitch: .35, far: 2.1 }, flying: false, back: false };
  const fired = new Set(), cam = { p: V(), look: V(), up: V(), q: new THREE.Quaternion(), h: .3, fov: 78, cut: 0, spot: null, fresh: true }, x1 = V(), x2 = V(), x3 = V(), m4 = new THREE.Matrix4();
  const marks = track.parts.filter(p => p.d).map(p => ({ p, s: (p.s0 + p.s1) / 2 }));
  let shake = 0, water = 0, reel = [], cut = 0;

  const read = t => {
    const x = clamp(t * 60, 0, n - 1), i = min(n - 2, floor(x)), k = x - i, at = l => l[i] + (l[i + 1] - l[i]) * k;
    if (n < 2) return;
    st.s = at(f.s); st.v = at(f.v); st.g = at(f.gv); st.gl = at(f.gl); st.yaw = at(f.yaw);
  };
  const world = (o, fwd, up, right) => { const { p, t, u } = o; return [0, 1, 2].map(j => p[j] + t[j] * fwd + u[j] * up + (t[(j + 1) % 3] * u[(j + 2) % 3] - t[(j + 2) % 3] * u[(j + 1) % 3]) * right); };

  const view = viewOf(track, solid);                       // 벽과 물건에 문짝까지 함께 본다
  let eyes = null;                                         // 옆에서 볼 때 기둥과 레일이 가리는지 보는 눈
  /** 자리 p 에서 열차의 한 점 at 이 보이는지. cover: 0 트인 곳, 1 터널(덮개는 치지 않고 벽만 따진다), 2 역(지붕과 승강장 사이로 들여다보이는 높이여야 한다) */
  const coverAt = w => { const part = track.parts[w]; return !eyes?.covered(part) ? 0 : part.k === 'station' ? 2 : 1; };
  const shows = (p, at, cover) => {
    if (!cover) return (eyes?.clear ?? view.sight)(p, at);
    const rise = (p[1] - at[1]) / (hypot(p[0] - at[0], p[2] - at[2]) || 1);
    return (cover === 1 || rise > -.3 && rise < .26) && view.sight(p, at);
  };
  /** t 초에 열차 가운데가 있는 자리와 그곳의 덮개(cover) */
  const middle = t => { path.at(f.s[clamp(round(t * 60), 0, n - 1)] - (sim.cars - 1) * GAP / 2, a); const at = world(a, 0, .12, 0); at.cover = coverAt(a.w); return at; };
  /** 옆에서 보는 자리: 앞으로 몇 초 동안 열차가 벽, 문짝, 레일, 기둥에 가장 덜 가리는 곳을 고른다. */
  function spot() {
    const ahead = [], picks = [];
    if (track.checked) eyes ??= makeEyes(track, solid);
    for (let t = st.t + .1; t < st.t + 4.2 && ahead.length < 14; t += .3) {
      const at = middle(t), k = ahead.length;
      ahead.push(at);
      if (k >= 2 && k < 8 || at.cover === 2) for (const e of [-1, 1]) for (const [r, u] of at.cover === 2 ? [[.95, .16], [1.25, .3], [1.6, .2]] : [[.36, .16], [.52, .3], [.75, .2]]) picks.push([...world(a, 0, u, r * e), true]);      // 레일 바로 옆: 열차가 다가와 스쳐 지나간다
    }
    const c = ahead[min(ahead.length - 1, 4)];
    for (let k = 0; k < 90; k++) {
      const w = k * 2.399 + st.t, far = .7 + (k % 7) * .3, low = c[1] < .5 && k % 5 !== 3, y = low ? [.17, .25, .4, 0, .2][k % 5] : clamp(c[1] + [-.5, .1, .5, 1, -.2][k % 5], .16, open ? 5.5 : 2.85);
      picks.push([c[0] + cos(w) * far, y, c[2] + sin(w) * far, low]);
    }
    let best = null;
    for (const [x, y, z, low] of picks) {
      const p = [x, y, z], far = hypot(c[0] - x, c[1] - y, c[2] - z) || 1, to = [0, 1, 2].map(j => (c[j] - p[j]) / far);
      if (y > (open ? 5.5 : 2.85) || solid.blocked(...p, open, low ? .12 : .2) || view.gap(p) < .15) continue;      // 가구 밑을 지날 때는 카메라도 바닥 가까이 내려간다
      const web = track.checked?.web;
      if (web && [0, .22, .44].some(d => web.hit(p[0] + to[0] * d, p[1] + to[1] * d, p[2] + to[2] * d, () => false))) continue;      // 레일에 코를 박지 않게
      let seen = 0, miss = 0, size = 0;
      for (const [j, at] of ahead.entries()) {
        const d = hypot(at[0] - x, at[1] - y, at[2] - z);
        if (d > (at.cover ? .8 : .3) && d < 4 && shows(p, at, at.cover)) { const k = (at.cover === 1 ? .5 : 1) * (j < 5 ? 1 : .6); seen += k; size += min(1, 1.2 / d) ** 2 * k; } else if (++miss > 1 || j < 4) break;      // 곧 가릴 자리면 장면이 너무 빨리 바뀐다
      }
      if (!seen) continue;
      let wall = 0;                                         // 열차보다 가까운 벽과 물건이 화면을 막는 몫. 지금과 1.5초 뒤에 보는 쪽으로 여덟 줄씩 뻗어 본다
      for (const at of [ahead[0], ahead[min(5, ahead.length - 1)]]) {
        const d = max(.7, hypot(at[0] - x, at[1] - y, at[2] - z)), yaw = Math.atan2(at[2] - z, at[0] - x), tilt = Math.asin(clamp((at[1] - y) / d, -1, 1)), half = min(.62, .72 / d) * min(1.3, camera.aspect);
        for (const e of [-.9, -.6, -.3, 0, .3, .6, .9, .5]) { const h = yaw + e * half, g = tilt + (e === .5 ? .3 : .08), l = d * .85; if (!view.sight(p, [x + cos(h) * cos(g) * l, max(.02, y + sin(g) * l), z + sin(h) * cos(g) * l])) wall += 1 / 16; }
      }
      let v = seen * .7 + size * 1.3 - miss * .8 - wall * 7 - (y < c[1] - .1 ? 1.5 : 0) + (cam.spot ? min(1.5, hypot(x - cam.spot[0], z - cam.spot[2])) * .4 : 0);
      if (best && v <= best.v) continue;
      if (eyes) v -= (eyes.stub(p, to) ? 3 : 0) + min(4, eyes.crowd(p, to, far) * 16);      // 기둥과 레일이 카메라 코앞을 막는 자리는 피한다
      if (!best || v > best.v) best = { p, v, seen };
    }
    return best;
  }
  /** 골라 둔 자리에서 열차를 지켜본다(처음 화면과 결과의 뒤). 열차가 화면의 빈 곳에 알맞은 크기로 들어오게 렌즈를 맞춘다. */
  function film(snap, dt) {
    const eye = x2.set(...reel[cut].p), mid = x1.set(0, 0, 0), n = sim.cars, at = [];
    for (let i = 0; i < n; i++) { path.at(st.s - i * GAP, a); at.push(world(a, 0, .09, 0)); mid.x += at[i][0] / n; mid.y += at[i][1] / n; mid.z += at[i][2] / n; }
    snap ? cam.look.copy(mid) : cam.look.lerp(mid, 1 - exp(-dt * 14));
    camera.position.copy(eye); camera.up.set(0, 1, 0); camera.lookAt(cam.look);
    const dir = x3.copy(cam.look).sub(eye).normalize(), [w, h] = free();
    let wide = .12;
    for (const p of at) { const dx = p[0] - eye.x, dy = p[1] - eye.y, dz = p[2] - eye.z, f = max(.1, dx * dir.x + dy * dir.y + dz * dir.z); wide = max(wide, (hypot(dx - dir.x * f, dy - dir.y * f, dz - dir.z * f) + .17) / f); }
    return clamp(2 * Math.atan(wide / min(h * .8, w * camera.aspect * .84)) * 180 / Math.PI, 24, 76);
  }
  function shoot(dt) {
    const quiet = calm(), aspect = camera.aspect, tall = aspect < .8, snap = cam.fresh;
    path.at(st.s, q);
    const dir = st.view;
    let fov = 64;
    if (dir === 'front') {
      const eye = world(q, -.025, tall ? .184 : .176, 0);
      cam.p.set(...eye);
      path.at(st.s + .28, a);
      x1.set(a.p[0] - q.p[0] + a.u[0] * .02, a.p[1] - q.p[1] + a.u[1] * .02, a.p[2] - q.p[2] + a.u[2] * .02).normalize().lerp(x2.set(...q.t), .45).normalize();
      x3.set(...q.u);
      if (quiet && x3.y > .35) x3.lerp(x2.set(0, 1, 0), .45 * min(1, (x3.y - .35) / .4)).normalize();      // 흔들림 줄이기: 고개를 덜 기울인다
      const climb = clamp((q.t[1] - .3) / .3, 0, 1) * clamp((1.7 - st.v) / .5, 0, 1) * clamp(q.u[1] * 2 - .4, 0, 1);      // 천천히 오르는 동안은 고개를 숙여 천장 말고 꼭대기와 방이 보이게
      if (tall || climb) x1.addScaledVector(x3, (tall ? .17 - climb * .31 : climb * -.13)).normalize();       // 세로 화면에서는 열차 코가 속도판 위로 올라오지 않을 만큼만 위를 본다. 더 들면 레일이 아래로 밀려나 벽만 보인다
      m4.lookAt(x2.set(0, 0, 0), x1, x3);
      const goal = cam.q2 ??= new THREE.Quaternion();
      goal.setFromRotationMatrix(m4);
      if (st.look.x || st.look.y) { goal.multiply(qt.setFromEuler(eu.set(st.look.y, st.look.x, 0, 'YXZ'))); }
      snap ? cam.q.copy(goal) : cam.q.slerp(goal, 1 - exp(-dt * (quiet ? 13 : 24)));
      fov = (tall ? 90 : 76) + (quiet ? 0 : clamp((st.v - 1.2) * 3.2, 0, 13));
      if (!quiet) { const r = clamp((st.v - 2.2) * .0009, 0, .0035) + shake * .008; cam.p.x += sin(st.t * 71) * r; cam.p.y += sin(st.t * 83 + 1) * r; cam.p.z += cos(st.t * 67) * r; }
      camera.quaternion.copy(cam.q); camera.position.copy(cam.p);
    } else if (dir === 'chase') {
      const back = backOf(sim.cars), at = max(st.s - back, track.closed ? -1e9 : .02);
      const rise = s => riseOf(track, path.at(s, a), track.wrap(s), solid, open), ahead = rise(at + .3), want = min(ahead, rise(at));      // 낮은 곳은 닿기 전에 미리 내려간다
      cam.h += (want - cam.h) * (snap ? 1 : 1 - exp(-dt * (want < cam.h ? 14 : 5)));
      while (cam.h > LOW && (solid.solidAt(...world(a, 0, cam.h + .03, 0), open) || overhead(track, track.wrap(at), world(a, 0, cam.h, 0)))) cam.h -= .03;
      const p = world(a, 0, cam.h, 0);
      cam.p.set(...p); path.at(st.s - back * .25, q); x1.set(...world(q, 0, .1, 0)); x3.set(...a.u).lerp(x2.set(...q.u), .35).normalize();
      m4.lookAt(cam.p, x1, x3); (cam.q2 ??= new THREE.Quaternion()).setFromRotationMatrix(m4);
      snap ? cam.q.copy(cam.q2) : cam.q.slerp(cam.q2, 1 - exp(-dt * (quiet ? 7 : 12)));
      camera.quaternion.copy(cam.q); camera.position.copy(cam.p);
      fov = tall ? 88 : 68;
    } else if (dir === 'reel') fov = film(snap, dt);
    else {
      path.at(st.s - (sim.cars - 1) * GAP / 2, a);
      const aim = x1.set(...world(a, 0, .1, 0));
      if (dir === 'side') {
        cam.cut -= dt;
        // 달릴 길을 미리 아니까 벽이나 가구, 레일 뒤로 들어가기 직전에 자리를 옮긴다. 의자 다리나 기둥이 잠깐 가리는 것은 참는다: 장면이 너무 자주 바뀌면 어지럽다
        const lost = !!cam.spot && (hypot(cam.spot[0] - aim.x, cam.spot[1] - aim.y, cam.spot[2] - aim.z) > 3.6 || [.05, .2, .35].every(t => { const at = middle(st.t + t); return !shows(cam.spot, at, at.cover); }));
        if (!cam.spot || (lost && cam.cut < .1) || cam.cut < -5) { const b = spot(); if (b) { cam.spot = b.p; cam.look.copy(aim); } cam.cut = b ? 1 : .15; if (!b && !cam.spot) { cam.spot = [aim.x + .8, min(2.6, aim.y + .5), aim.z + .5]; cam.look.copy(aim); } }
        cam.look.lerp(aim, 1 - exp(-dt * 11));
        const d = cam.look.distanceTo(x2.set(...cam.spot));
        camera.position.set(...cam.spot); camera.up.set(0, 1, 0); camera.lookAt(cam.look);
        fov = clamp(2 * Math.atan(.72 / max(.5, d)) * 180 / Math.PI, 24, 62) * (tall ? 1.35 : 1);
      } else {
        snap ? cam.look.copy(aim) : cam.look.lerp(aim, 1 - exp(-dt * 9));
        const { yaw, pitch, far } = st.orbit, toward = p => [cos(yaw) * cos(p), sin(p), sin(yaw) * cos(p)];
        /** 그 높이로 볼 때 벽이나 문짝에 닿지 않고 물러날 수 있는 거리 */
        const reach = p => {
          const w = toward(p), q = cam.look.toArray();
          let r = far;
          if (!open) for (let d = .1; d < far; d += .05) if (solid.blocked(q[0] + w[0] * d, q[1] + w[1] * d, q[2] + w[2] * d, open, .05)) { r = max(.06, d - .05); break; }
          const leaf = view.leaf(q, q.map((x, j) => x + w[j] * r));
          return leaf === null ? r : max(.06, leaf * r - .06);
        };
        let tilt = 0;                                       // 벽에 바짝 붙어 달리면 카메라가 물러날 데가 없다. 그럴 때는 위로 들어 본다
        for (let best = 0, k = 0; k < 4 && best < .45; k++) { const p = min(1.45, pitch + k * .4) - pitch, r = reach(pitch + p); if (r > best + .05) { best = r; tilt = p; } }
        cam.tilt = snap ? tilt : (cam.tilt ?? 0) + (tilt - (cam.tilt ?? 0)) * (1 - exp(-dt * 7));
        const w = toward(pitch + cam.tilt), r = reach(pitch + cam.tilt);
        cam.far = snap || !cam.far || r < cam.far ? r : cam.far + (r - cam.far) * (1 - exp(-dt * 3));
        camera.position.set(cam.look.x + w[0] * cam.far, max(.05, cam.look.y + w[1] * cam.far), cam.look.z + w[2] * cam.far); camera.up.set(0, 1, 0); camera.lookAt(cam.look);
        fov = tall ? 72 : 55;
      }
    }
    cam.fov = snap || dir === 'side' && cam.cut > 1.05 ? fov : cam.fov + (fov - cam.fov) * (1 - exp(-dt * 4));
    if (abs(camera.fov - cam.fov) > .02) { camera.fov = cam.fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    cam.fresh = false;
  }

  /** 지나가는 자리마다의 효과 */
  function effects(dt, s0) {
    const s = st.s, part = track.parts[path.at(min(s, track.L), q).w], v = abs(st.v);
    if (part.i !== st.i) { st.i = part.i; hooks.event?.('part', part); }
    for (const { p, s: at } of marks) if (s0 < at && s >= at && !fired.has(p.i)) {
      fired.add(p.i);
      path.at(at, a);
      const side = e => world(a, 0, .04, e * .15), up = e => { const r = world(a, 0, 1, e * .5); return r.map((x, j) => x - a.p[j]); }, drift = a.t.map(x => x * v * .35);
      for (const e of [-1, 1]) {
        if (p.d & DECOR.confetti) sparks.burst('confetti', side(e), up(e), 46, .5, drift);
        if (p.d & DECOR.flame) sparks.burst('flame', side(e), up(e), 34, .18, drift);
        if (p.d & DECOR.bubbles) sparks.burst('bubbles', side(e), up(e), 26, .8, drift);
      }
      if (p.d & DECOR.photo) hooks.event?.('photo', p);
      if (p.d & (DECOR.confetti | DECOR.flame)) hooks.event?.('pop', p);
    }
    if (part.k === 'splash' && v > .5) {
      if (st.wet !== part.i) { st.wet = part.i; hooks.event?.('splash', part); }
      for (water += dt * 90 * min(1.6, v / 2); water > 1; water--) { const e = Math.random() < .5 ? -1 : 1, p = world(q, .05, -.01, e * .1), w = world(q, .2 * v, .8, e * .75); sparks.burst('splash', p, w.map((x, j) => x - q.p[j]), 1, .25, q.t.map(x => x * v * .4)); }
    }
    if (part.k === 'boost' && v > .5 && Math.random() < dt * 60) { const e = Math.random() < .5 ? -1 : 1; sparks.burst('spark', world(q, -.05, .01, e * .035), q.t.map((x, j) => -x + (j === 1 ? .6 : 0)), 2, .4, q.t.map(x => x * v * .5)); }
    const g = max(0, abs(st.g - 1) - 2.2);
    shake += (min(1, g * .3) - shake) * min(1, dt * 6);
  }

  const qt = new THREE.Quaternion(), eu = new THREE.Euler();
  const api = {
    st, cam, sim, track,
    get time() { return st.t; }, get length() { return n / 60; },
    view(id) { if (id !== st.view) { st.view = id; cam.fresh = true; cam.spot = null; cam.cut = 0; st.look.x = st.look.y = 0; } },
    /** 보여 줄 장면들(core/reel.js)을 차례로 돌린다. */
    reel(list) { if (!list?.length) return; reel = list; cut = 0; this.view('reel'); this.cut(0); },
    cut(i) { cut = i % reel.length; st.t = reel[cut].t; st.done = false; cam.fresh = true; fired.clear(); sparks.clear(); read(st.t); },
    get shot() { return reel[cut]; },
    /** 두 팔 들기. 내려가거나 몸이 뜰 때 저절로 든다. */
    frame(dt) {
      if (st.view === 'reel' && st.t > reel[cut].t + reel[cut].len) this.cut(cut + 1);
      const s0 = st.s, was = st.t;
      st.t += dt;
      const last = (n - 1) / 60;
      if (st.t <= last) read(st.t);
      else if (sim.end === 'open' && !st.done) {
        if (!st.flying) { st.flying = true; hooks.event?.('fly'); }
        st.v = max(.4, vEnd); st.s = track.L + (st.t - last) * st.v;
        path.at(st.s, a);
        const y = a.p[1], low = solid.floorUnder(a.p[0], y + .05, a.p[2]);
        if (y < low + .03 || solid.solidAt(a.p[0] + a.t[0] * .15, y + .05, a.p[2] + a.t[2] * .15, open) || st.t - last > 3) { st.done = true; sparks.burst('puff', a.p, [0, 1, 0], 40, 1); sparks.burst('confetti', a.p, [0, 1, 0], 40, .8); hooks.event?.('crash'); }
      } else if (was <= last) { read(last); st.done = true; }
      path.at(st.s, q);
      st.height = q.p[1] * BIG;
      st.arms = (q.t[1] < -.35 && st.v > .8) || st.g < .25 || st.flying;
      train.set(path, st.s, { yaw: st.yaw, arms: st.arms, hideFront: st.view === 'front' });
      effects(dt, s0);
      if (st.view === 'front' && !st.held) { st.look.x *= exp(-dt * 2.5); st.look.y *= exp(-dt * 2.5); }
      shoot(dt);
    },
    /** 멈춘 화면(사진)을 위해 열차를 세우고 카메라를 둔다. spot: core/reel.js 의 photoSpot */
    pose({ s, p, look, up }, cam2, arms = true) { train.set(path, s, { yaw: 0, arms, hideFront: false }); cam2.position.set(...p); cam2.up.set(...up); cam2.lookAt(...look); cam2.updateMatrixWorld(); },
    path, kmh: () => abs(st.v) * KMH,
    LIFT,
  };
  read(0); train.set(path, st.s);
  return api;
}
