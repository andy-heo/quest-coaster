// 불 꺼진 학원. 등을 끄고 켜는 차례, 열차의 전조등, 지켜보는 인형들, 저절로 켜지는 화면, 번개. 무엇이 언제 나타날지는 core/haunt.js 가 정한다.
import * as THREE from 'three';
import { LUNGE, TALL, hauntOf, lunge } from './core/haunt.js';
import { MM, figure } from './view/figure.js';
import { Mesher } from './view/mesher.js';

const { min, max, abs, sin, cos, exp, floor, atan2, PI } = Math, clamp = (v, a, b) => max(a, min(b, v));
/** 불이 꺼지고 남는 빛: 고르는 화면, 만드는 화면(잘 보여야 한다), 타는 동안, 결과 */
const DIM = { home: [.095, .125, .21], build: [.30, .35, .48], ride: [.013, .019, .037], result: [.06, .08, .14] };
const LAMP = [14, 12.7, 10.6], SHUT = [.02, .06, 0];       // 전조등의 빛
const face = (geo, to, mat) => { const m = new THREE.Mesh(geo, mat); m.layers.set(4); to.add(m); return m; };

export function makeHaunt({ world, stage, sound, solid }) {
  const { shade, lamps, finish, toys, screens, data, plan } = world, u = shade.uniforms, look = finish.last.uniforms, fine = world.tier !== 'low', root = new THREE.Group();
  toys.add(root); root.visible = false;
  const st = { on: false, mode: 'home', k: 0, wave: null, dim: [...DIM.home], power: 0, fear: 0, flash: 0, t: 0, plan: null, seen: 0, beat: 0, tune: 0 };
  let shapes = null, people = [], giants = [], live = false, hooks = {};

  // ---------- 인형 ----------
  /** 몸, 머리, 늘어뜨린 팔, 뻗은 팔. 모두 같은 모양을 나눠 쓴다 */
  function forms() {
    if (shapes) return shapes;
    const make = more => { const m = new Mesher(); figure(m, new THREE.Matrix4(), 1, { stand: true, pale: true, fine, ...more }); return m.build(); };
    return shapes = { body: make({ body: true, head: false }), head: make({ head: true, mood: 'ghost' }), hang: make({ head: false, arms: 'hang' }), reach: make({ head: false, arms: 'reach' }) };
  }
  const tall = TALL / (40.6 * MM);                         // 작은 인형을 사람만 하게 키우는 배수
  function doll(size, arms) {
    const s = forms(), g = new THREE.Group(), o = { g, size, body: face(s.body, g, shade.toy), head: face(s.head, g, shade.toy), hang: face(s.hang, g, shade.toy), reach: arms ? face(s.reach, g, shade.toy) : null, turn: 0 };
    if (o.reach) o.reach.visible = false;
    g.scale.setScalar(size); root.add(g);
    return o;
  }
  const put = (o, at, yaw) => { o.g.position.set(...at); o.g.rotation.set(0, yaw, 0); tilt(o, 0); o.yaw = yaw; o.turn = 0; };
  /** 목을 축으로 고개를 옆으로 꺾는다 */
  function tilt(o, a) { const h = (TALL - .3) / tall; o.head.rotation.set(a, 0, 0); o.head.position.set(0, h - h * cos(a), -h * sin(a)); }
  /** 머리만 돌려 p 를 본다 */
  function stare(o, p, dt, quick) {
    const w = atan2(-(p.z - o.g.position.z), p.x - o.g.position.x) - o.yaw, d = clamp(atan2(sin(w), cos(w)), -2.4, 2.4);
    o.turn += (d - o.turn) * (1 - exp(-dt * quick)); o.head.rotation.y = o.turn;
  }

  // ---------- 화면 ----------
  const canvas = document.createElement('canvas'), pen = canvas.getContext('2d'); canvas.width = 256; canvas.height = 144;
  const snow = new THREE.CanvasTexture(canvas); snow.colorSpace = THREE.SRGBColorSpace; snow.generateMipmaps = false; snow.minFilter = THREE.LinearFilter; snow.magFilter = THREE.LinearFilter;
  const tubes = data.items.filter(i => i.screen && screens.has(i.id) || i.screen).map(i => ({ id: i.id, at: [i.screen.center[0], i.screen.center[2], i.screen.center[1]], yaw: (i.screen.rot ?? 0) * PI / 180, on: false, wide: i.screen.size[0] }));
  let drawn = 0;
  function noise(t, peek) {
    if (t - drawn < .06 && t >= drawn) return;
    drawn = t;
    const p = pen.createImageData(256, 144), d = p.data, band = floor(t * 46) % 180;
    let v = 0;
    for (let y = 0; y < 144; y++) for (let x = 0; x < 256; x++) {
      const i = (y * 256 + x) * 4, e = (x - 128) / 34, h = (y - 72) / 52, eye = Math.hypot((abs(x - 128) - 16) / 9.2, (y - 56) / 14), mouth = Math.hypot(e * 1.25, (y - 96) / 8.4);
      v = (x & 1) ? v : Math.random() * 105 + (abs(y - band) < 8 ? 46 : 0);
      const c = peek && Math.hypot(e, h) < 1.05 ? eye < 1 || mouth < 1 ? v * .16 : v * .5 + 74 : v;      // 잡음 속에 얼굴이 비친다
      d[i] = c * .86; d[i + 1] = c * .97; d[i + 2] = c * 1.1; d[i + 3] = 255;
    }
    pen.putImageData(p, 0, 0); snow.needsUpdate = true;
  }
  const quietTubes = () => { for (const s of tubes) if (s.on) { s.on = false; screens.get(s.id)?.set(null); } lamps.dot(4, null); };

  // ---------- 등 ----------
  /** 방들의 등을 끄는 차례: 가까운 방부터 */
  function wave(on, from) {
    const order = plan.names.map((_, z) => z).sort((a, b) => plan.mid[a].distanceTo(from) - plan.mid[b].distanceTo(from));
    st.wave = { on, t: 0, order, done: 0, step: on ? .15 : .05 };
    if (on) sound.play('powerdown');
  }
  const rooms = v => u.roomOn.value.fill(v);

  /** 레일 옆의 인형과 화면들을 갖춘다. ride: 탈 때만 사람만 한 인형과 번개를 더한다 */
  function fill(track, sim, { ride = false, mild = false } = {}) {
    clear();
    const p = st.plan = hauntOf(track, sim, solid, { windows: data.windows, mild });
    people = p.people.map(q => { const o = doll(1, false); put(o, [q.at[0], stage.topOf(q.at[0], q.at[2], q.at[1]), q.at[2]], q.yaw); o.s = q.s; o.met = false; return o; });
    if (ride) giants = p.giants.map(g => ({ ...g, o: doll(tall, true), was: -1 }));
    for (const g of giants) g.o.g.visible = false;
    p.next = 0; p.mild = mild; p.ride = ride;
    st.seen = 0; st.fear = 0; st.tune = 5;
  }
  function clear() { for (const o of [...people, ...giants.map(g => g.o)]) o.g.removeFromParent(); people = []; giants = []; st.plan = null; quietTubes(); }

  const at = { p: [0, 0, 0], t: [0, 0, 0], u: [0, 0, 0], k: [0, 0, 0], w: 0 }, eye = new THREE.Vector3(), dir = new THREE.Vector3(), fwd = new THREE.Vector3(), base = [0, 0, 0], turn = new THREE.Matrix4();
  const api = {
    st, forms,
    get on() { return st.on; }, get seen() { return st.seen; }, get plan() { return st.plan; },
    /** 불을 끄고 켠다. mode: home | build | ride | result. from 은 방의 차례를 정하는 자리. slow 면 방마다 차례로 */
    set(on, mode, { from = null, slow = false } = {}) {
      on = !!on; st.mode = mode;
      if (on !== st.on) { st.on = on; if (slow && from) { if (on) { u.night.value = 1; rooms(1); } wave(on, from); } else { st.wave = null; rooms(on ? 0 : 1); } }
      root.visible = on && mode !== 'build';
      sound.night(on && mode !== 'build' ? mode === 'ride' ? 1 : .4 : 0);
      if (!on || mode === 'build') { clear(); live = false; }
    },
    /** 코앞에 나타나기 1초 전부터 1초 뒤까지. 그 사이에는 글자를 띄우지 않는다 */
    near(t) { return !!st.on && giants.some(g => g.steps.some(s => t > s.t0 - (s.near ? 1.2 : .9) && t < s.t1 + (s.near ? 1 : .3))); },
    /** 이 코스에 인형들을 세운다 */
    fill(track, sim, more = {}) { hooks = more.hooks ?? {}; if (st.on) fill(track, sim, more); else clear(); },
    /** 매 장면. ride: 달리는 열차({track, time, st}) 또는 null, train: 열차, camera. 그릴 것이 남았으면 true */
    tick(dt, { ride = null, train = null, camera, calm = false, center = null }) {
      st.t += dt;
      const goal = st.on ? 1 : 0, w = st.wave;
      if (w) {                                               // 방의 등이 차례로 꺼진다
        w.t += dt;
        while (w.done < w.order.length && w.t > .08 + w.done * w.step) { u.roomOn.value[w.order[w.done]] = w.on ? 0 : 1; if (w.done % (w.on ? 1 : 3) === 0) sound.play(w.on ? 'clunk' : 'lamp'); w.done++; }
        if (w.done >= w.order.length) st.wave = null;
        u.night.value = 1;
      } else u.night.value += (goal - u.night.value) * (1 - exp(-dt * 6));
      if (!st.on && !st.wave && u.night.value < .004) u.night.value = 0;
      if (!u.night.value) { if (live !== null) { for (let i = 0; i < 6; i++) lamps.dot(i, null); u.spotCol.value.set(0, 0, 0); look.fear.value = 0; live = null; } return false; }
      live = true;
      const out = st.mode === 'ride' && ride && ride.st.view !== 'front';      // 밖에서 볼 때는 열차가 보일 만큼 옅은 달빛을 준다
      DIM[st.mode].forEach((v, i) => { v *= out ? 2.4 : 1; base[i] = v; st.dim[i] += (v - st.dim[i]) * (1 - exp(-dt * 4)); });

      const now = ride?.time ?? 0, p = st.plan, riding = p?.ride && st.mode === 'ride' && ride;
      // 전조등
      let want = train && st.on ? 1 : 0;
      if (riding) { if (now < .55) want = 0; else if (now < 1.1) want = [1, .1, .8, 1][floor((now - .55) / .14)] ?? 1; if (p.dark.some(([a, b]) => now >= a && now < b)) want = SHUT[0]; }
      const facing = riding && giants.some(g => g.steps.some(s => s.near && now >= s.t0 && now < s.t1));
      if (facing) want *= ride.st.view === 'front' ? .5 : .3;      // 코앞의 얼굴이 하얗게 날아가지 않게
      st.power = riding || want > st.power ? want : st.power + (want - st.power) * (1 - exp(-dt * 8));
      if (train) {
        const m = train.cars[0].car.matrix.elements, s = ride ? ride.st.s : 1.88, path = ride?.track ?? stage.track;
        eye.set(m[12] + m[0] * .17 + m[4] * .07, m[13] + m[1] * .17 + m[5] * .07, m[14] + m[2] * .17 + m[6] * .07);
        path.at(path.closed ? s + 1.25 : min(path.L, s + 1.25), at);
        dir.set(at.p[0] + at.u[0] * .06 - eye.x, at.p[1] + at.u[1] * .06 - eye.y, at.p[2] + at.u[2] * .06 - eye.z);
        if (dir.lengthSq() < .04) dir.set(m[0], m[1], m[2]);
        dir.normalize().lerp(fwd.set(m[0], m[1], m[2]), .4);
        if (ride?.st.view === 'front') { const k = min(1, Math.hypot(ride.st.look.x, ride.st.look.y) * 1.6); if (k > .02) dir.lerp(camera.getWorldDirection(fwd), k); }      // 고개를 돌리면 불빛도 따라간다
        dir.normalize();
        if (facing) { camera.getWorldDirection(dir).addScaledVector(fwd.set(0, 1, 0).applyQuaternion(camera.quaternion), LUNGE.lift).normalize(); if (ride.st.view !== 'front') eye.copy(camera.position).add(fwd.multiplyScalar(.05)); }      // 코앞의 얼굴은 정면으로 비춘다. 밖에서 볼 때는 보는 사람 앞에 나타난다
        u.spotPos.value.copy(eye); u.spotDir.value.copy(dir);
        const back = train.points.at(-1), front = train.points[0];
        lamps.dot(0, [front.x + m[4] * .13 - m[0] * .02, front.y + m[5] * .13 - m[1] * .02, front.z + m[6] * .13 - m[2] * .02], .5, [.055, .048, .040].map(v => v * (.25 + .75 * st.power)));      // 계기판의 옅은 빛
        lamps.dot(1, [back.x - m[0] * .17, back.y + .05, back.z - m[2] * .17], .8, [.12, .007, .004]);
      } else { lamps.dot(0, null); lamps.dot(1, null); }
      const hum = 1 - .05 * abs(sin(st.t * 31) * sin(st.t * 7.3)), power = st.power * hum * (st.mode === 'ride' ? 1 : .8);
      u.spotCol.value.set(LAMP[0] * power, LAMP[1] * power, LAMP[2] * power);
      // 비상구의 초록빛과 역의 등
      lamps.dot(2, [.2, 2.8, 1.235], 1.9, [.02, .19, .075]); lamps.dot(3, [2.11, 2.8, 3.1], 1.9, [.02, .19, .075]);
      if (stage.track && st.mode !== 'ride') { stage.track.at(1.1, at); lamps.dot(5, [at.p[0] + at.u[0] * .42, at.p[1] + .42, at.p[2]], 1.5, [.42, .27, .12].map(v => v * goal)); } else if (out && train) { const c = train.points[train.points.length >> 1]; lamps.dot(5, [c.x, c.y + .5, c.z], 1.7, [.20, .25, .38]); } else lamps.dot(5, null);

      // 인형들
      let fear = 0;
      const mark = train ? train.points[0] : camera.position;
      for (const o of people) { const d = o.g.position.distanceTo(mark); if (d < 2.6) stare(o, mark, dt, 5); if (riding && !o.met && d < .75) { o.met = true; st.seen++; if (st.seen % 3 === 1) sound.play('whisper'); } }
      if (riding) for (const g of giants) {
        const i = g.steps.findIndex(s => now >= s.t0 && now < s.t1 + .1);
        if (i !== g.was) {
          g.was = i; g.o.g.visible = i >= 0;
          if (i >= 0) {
            const s = g.steps[i]; if (!s.near) put(g.o, s.at, s.yaw); g.o.reach.visible = s.near; g.o.hang.visible = !s.near;
            sound.play(s.near ? 'sting' : 'creak'); if (i === 0) st.seen++;
          }
        }
        if (i >= 0) {
          const s = g.steps[i];
          if (s.near) {                                      // 보는 사람의 눈앞에 붙어 다가온다
            const k = clamp((now - s.t0) / (s.t1 - s.t0), 0, 1), size = ride.st.view === 'front' ? 1 : LUNGE.out, e = camera.matrixWorld.elements, z = [-e[8], -e[9], -e[10]], y = [e[4], e[5], e[6]], q = lunge(camera.position.toArray(), z, y, k * k, size);
            g.o.g.position.set(...q.at); g.o.g.scale.setScalar(tall * LUNGE.size * size); g.o.g.quaternion.setFromRotationMatrix(turn.set(-z[0], y[0], -e[0], 0, -z[1], y[1], -e[1], 0, -z[2], y[2], -e[2], 0, 0, 0, 0, 1)); tilt(g.o, .2 * k); fear = 1;
          } else stare(g.o, camera.position, dt, 3);
          if (!s.near && !out) {                            // 멀리 선 인형의 얼굴에 옅은 빛을 더해 먼지 속에서도 알아보게 한다
            const dx = camera.position.x - s.at[0], dz = camera.position.z - s.at[2], l = Math.hypot(dx, dz) || 1;
            lamps.dot(5, [s.at[0] + dx / l * .55, TALL - .1, s.at[2] + dz / l * .55], 1.1, [1.5, 1.42, 1.25]);
          }
          if (!s.near) { fear = max(fear, .45); g.o.g.scale.setScalar(tall); g.o.head.rotation.z = 0; }
        } else if (now > g.t - 2.6 && now < g.t) fear = max(fear, .3 * (now - g.t + 2.6) / 2.6);
      }
      // 번개. 한 번에 두 번, .3초 사이를 두고 옅게
      if (riding) { while (p.next < p.bolts.length && now > p.bolts[p.next]) { if (now - p.bolts[p.next] < .3) { st.bolt = 0; sound.play('thunder'); } p.next++; } }
      if (st.bolt !== undefined) { st.bolt += dt; const b = st.bolt, soft = calm ? .35 : 1; st.flash = b < .1 ? soft : b < .38 ? .06 * soft : b < .52 ? .7 * soft : max(0, .7 * soft * (1 - (b - .52) / .5)); if (b > 1.05) { st.bolt = undefined; st.flash = 0; } }
      u.night.value = st.on && !st.wave ? min(u.night.value, 1 - .42 * st.flash) : u.night.value;
      u.dimCol.value.set(st.dim[0] + .20 * st.flash, st.dim[1] + .24 * st.flash, st.dim[2] + .34 * st.flash);

      // 저절로 켜지는 화면
      let glow = null;
      if (riding) for (const s of tubes) {
        const d = Math.hypot(s.at[0] - mark.x, s.at[2] - mark.z), on = d < 2.7 && screens.has(s.id);
        if (on !== s.on) { s.on = on; screens.get(s.id)?.set(on ? snow : null, { fit: 'cover' }); if (on && d > 1) sound.play('static'); }
        if (on && (!glow || s.wide / d > glow.k)) glow = { k: s.wide / d, s };
      }
      if (glow) { const { s } = glow; noise(now, sin(now * 2.3) > .55); lamps.dot(4, [s.at[0] + sin(s.yaw) * .16, s.at[1], s.at[2] + cos(s.yaw) * .16], 1.5 + s.wide, [.16, .19, .24].map(v => v * s.wide * (.85 + .15 * Math.random()))); } else lamps.dot(4, null);

      st.fear += (fear * (calm ? .4 : 1) - st.fear) * (1 - exp(-dt * (fear > st.fear ? 14 : 1.6)));
      look.fear.value = st.fear * .85;
      if (riding) {
        st.beat -= dt; if (st.beat < 0) { st.beat = 1.15 - .6 * st.fear; sound.play(st.fear > .5 ? 'heartfast' : 'heart'); }
        st.tune -= dt; if (st.tune < 0 && abs(ride.st.v) < 1.3) { st.tune = 11; sound.play('musicbox'); }      // 천천히 오를 때 오르골이 들린다
      }
      return true;
    },
    /** 사진기의 불빛으로 찍는다: 그 사이만 전조등을 사진기 자리로 옮긴다 */
    snap(cam, shot) {
      if (!st.on) return shot();
      const s = u.spotPos.value.clone(), d = u.spotDir.value.clone(), c = u.spotCol.value.clone(), k = u.spotCone.value.clone(), n = u.dimCol.value.clone(), r = root.visible;
      cam.getWorldDirection(u.spotDir.value); u.spotPos.value.copy(cam.position).addScaledVector(cam.up, .05); u.spotCone.value.set(.93, .62); const far = 2.6; u.spotCol.value.set(far * 1.0, far * .98, far * .94); u.dimCol.value.set(.03, .04, .07); look.fear.value = .12; u.night.value = 1; root.visible = true;
      const out = shot();
      u.spotPos.value.copy(s); u.spotDir.value.copy(d); u.spotCol.value.copy(c); u.spotCone.value.copy(k); u.dimCol.value.copy(n); root.visible = r;
      return out;
    },
    get guest() { return st.on ? { car: 1, side: 1 } : null; },
  };
  return api;
}
