// 설계를 3D로 보여 준다: 레일, 받침 기둥, 그늘, 물, 미리 보기, 고른 조각, 빨간 표시, 끝의 화살표.
import * as THREE from 'three';
import { build } from './core/track.js';
import { checkAll } from './core/check.js';
import { crewMesh, postMesh, railMesh, waterMesh } from './view/rails.js';
import { makeDoors } from './view/doors.js';
import { Mesher, PLASTIC } from './view/mesher.js';

/** 광선이 역의 지붕과 승강장을 지나는지. 지붕을 눌러도 뒤의 가구가 아니라 역이 골라지게 한다. */
const crossed = (o, d, { x, y, z, yaw }, long) => {
  const c = Math.cos(yaw), s = Math.sin(yaw), px = o.x - x, pz = o.z - z, O = [px * c + pz * s, o.y - y, pz * c - px * s], D = [d.x * c + d.z * s, d.y, d.z * c - d.x * s], lo = [0, -.02, -.24], hi = [long, .39, .24];
  let a = .1, b = 1e9;
  for (let i = 0; i < 3; i++) { const u = (lo[i] - O[i]) / D[i], v = (hi[i] - O[i]) / D[i]; a = Math.max(a, Math.min(u, v)); b = Math.min(b, Math.max(u, v)); }
  return a < b;
};
export function makeStage(world, solid) {
  const { shade, toys, data, lamps, cast } = world, tier = world.tier, doors = makeDoors(world, solid), rails = new Map();
  const mats = { sel: shade.puffed([.04, .16, 1.25], 1.1), hot: shade.puffed([1.35, .03, .02], 1.1), ok: shade.tinted([.12, .75, .32], .66), warn: shade.tinted([1.5, .5, .03], .7), no: shade.tinted([1.25, .10, .07], .7), arrow: shade.tinted([1.5, .42, .03], .92), rim: shade.puffed([2.2, 2.2, 2.2], 2.8, true), bad: shade.tinted([1.35, .03, .02], .88, false, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), dim: shade.tinted([1.8, .42, .4], .92, false, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }) };
  mats.mark = shade.tinted([1.5, .02, .01], 1, false, { depthTest: false }); mats.ring = shade.tinted([2.2, 2.2, 2.2], 1, false, { depthTest: false });
  // 벽이나 가구에 가린 레일을 그 너머로 비쳐 보이게 한다. 뒤에 있을 때만 그리고(Greater), 제 몸에 가린 것은 뺀다(polygonOffset)
  const behind = (c, a) => shade.tinted(c, a, false, { depthFunc: THREE.GreaterDepth, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -2400 });
  mats.thru = { ok: behind([.12, .75, .32], .34), warn: behind([1.5, .5, .03], .34), no: behind([1.25, .10, .07], .36), blue: behind([.05, .16, 1.1], .34), tip: behind([1.5, .42, .03], .5) };
  const rest = {}, layer = name => { const m = new THREE.Mesh(new THREE.BufferGeometry(), shade.toy); m.name = name; m.frustumCulled = false; m.visible = false; m.layers.set(name === 'posts' || name === 'crew' ? 1 : 3); toys.add(m); return rest[name] = m; };
  layer('posts'); layer('crew'); layer('water').material = shade.water; layer('ghost').material = mats.ok; layer('sel').material = mats.sel; layer('rim').material = mats.rim; layer('arrow').material = mats.arrow; layer('hit').material = mats.mark; layer('ring').material = mats.ring; layer('thru').material = mats.thru.blue; layer('tip').material = mats.thru.tip; layer('halo'); layer('was'); layer('mark').material = mats.frame = shade.tinted([1.7, .46, .03], .95, false, { depthTest: false }); mats.halo = shade.tinted([1.9, 1.9, 1.9], .9, false, { depthTest: false }), mats.gone = shade.tinted([.05, .055, .075], .92, false, { depthTest: false });
  rest.halo.renderOrder = 6; rest.was.renderOrder = 7; rest.mark.renderOrder = 8; rest.water.renderOrder = 3; rest.ghost.renderOrder = 6; rest.sel.renderOrder = 5; rest.rim.renderOrder = 3; rest.arrow.renderOrder = 7; rest.ring.renderOrder = 8; rest.hit.renderOrder = 9; rest.thru.renderOrder = rest.tip.renderOrder = 10;
  { const ball = () => { const m = new Mesher(); m.ball(0, 0, 0, 1, 1, 1, 0xff2020); return m.build(); }; rest.hit.geometry = ball(); rest.ring.geometry = ball(); }
  const put = (m, geo) => { m.geometry.dispose(); m.geometry = geo ?? new THREE.BufferGeometry(); m.visible = !!geo; };
  /** 가구를 테로 두른다 */
  function frame(mesh, r, mat, far, fat = 1) {
    if (!r) { mesh.visible = false; return; }
    const [w, h] = r.size, y = r.top + .012, m = new Mesher(), t = Math.max(.011, far * .0021) * fat, c = 0xff7a1a, X = w / 2 + .02, Z = h / 2 + .02;
    for (const s of [-1, 1]) { m.rod([-X, y, s * Z], [X, y, s * Z], t, c, PLASTIC, 6); m.rod([s * X, y, -Z], [s * X, y, Z], t, c, PLASTIC, 6); m.rod([-X, .012, s * Z], [X, .012, s * Z], t, c, PLASTIC, 6); m.rod([s * X, .012, -Z], [s * X, .012, Z], t, c, PLASTIC, 6); for (const e of [-1, 1]) { m.rod([s * X, 0, e * Z], [s * X, y, e * Z], t, c, PLASTIC, 6); m.ball(s * X, y, e * Z, t, t, t, c); } }
    put(mesh, m.build()); mesh.material = mat; mesh.position.set(r.center[0], 0, r.center[1]); mesh.rotation.y = -r.rot * Math.PI / 180;
  }

  // 가구 윗면의 정확한 높이. 칸 지도는 4cm 단위라 기둥이 뜨거나 파묻혀 보인다
  const tops = data.items.filter(i => i.solid !== false && i.size[2] > .02).map(i => ({ b: i.box, top: i.bottom + i.size[2], x: i.center[0], z: i.center[1], w: i.size[0] / 2, d: i.size[1] / 2, c: Math.cos(i.rot * Math.PI / 180), s: Math.sin(i.rot * Math.PI / 180) }));
  const topOf = (x, z, h) => {
    if (h < .03) return 0;
    let best = null;
    for (const t of tops) {
      if (Math.abs(t.top - h) > .062 || x < t.b[0] || x > t.b[2] || z < t.b[1] || z > t.b[3]) continue;
      const dx = x - t.x, dz = z - t.z;
      if (Math.abs(dx * t.c + dz * t.s) <= t.w + .02 && Math.abs(-dx * t.s + dz * t.c) <= t.d + .02 && (best === null || Math.abs(t.top - h + .02) < Math.abs(best - h + .02))) best = t.top;      // 책상 밑에 넣은 의자의 등받이가 아니라 책상을 고른다
    }
    return best ?? h - .02;
  };

  // 끝을 가리키는 화살표
  const pointer = () => { const m = new Mesher().at(new THREE.Matrix4().makeRotationX(-Math.PI / 2)); for (const x of [0, .13]) m.slab([[x + .045, -.075], [x + .145, 0], [x + .045, .075], [x, .075], [x + .1, 0], [x, -.075]], .016, 0xff7a1a, PLASTIC); return m.build(); };
  put(rest.arrow, pointer()); rest.arrow.visible = false; rest.tip.geometry = rest.arrow.geometry;

  let now = null, waters = [], time = 0, bads = [], offs = [], standing = '', night = false;
  const spot = new THREE.Vector3();
  const key = (q, d) => [q.k, ...Object.values(q.a), q.d, d.rail, ...['x', 'y', 'z', 'yaw'].map(k => q.at[k].toFixed(4)), q.g.len.toFixed(4), q.g.u[q.g.u.length - 2].toFixed(3), q.g.u[1].toFixed(3)].join();
  const api = {
    doors, topOf, mats,
    /** 불을 끄면 승강장의 사람들이 바뀐다. 다음 show 부터 */
    set night(v) { night = !!v; },
    get track() { return now; },
    get checked() { return now?.checked; },
    /** 설계를 그린다. 바뀐 조각만 다시 만든다. light 면 기둥과 그늘은 그대로 둔다(끌어 고치는 동안). */
    show(d, { light = false } = {}) {
      const track = build(d), seen = new Set();
      track.checked = checkAll(d, solid, track);
      for (const m of bads) m.removeFromParent();
      bads = [];
      for (const q of track.parts) {
        const k = key(q, d);
        let m = rails.get(k);
        if (!m) { m = new THREE.Mesh(railMesh(q, { tier, color: d.rail }), shade.toy); m.geometry.computeBoundingSphere(); m.matrixAutoUpdate = false; m.layers.set(1); toys.add(m); rails.set(k, m); }
        m.userData.i = q.i;
        seen.add(k);
        if (track.checked.bad.has(q.i)) { const b = new THREE.Mesh(m.geometry, mats.bad); b.renderOrder = 4; b.matrixAutoUpdate = false; b.layers.set(3); b.userData.i = q.i; toys.add(b); bads.push(b); }
      }
      for (const [k, m] of rails) if (!seen.has(k)) { m.removeFromParent(); m.geometry.dispose(); rails.delete(k); }
      if (!light) {
        put(rest.posts, postMesh(track.parts, solid, track.checked.web, { color: d.rail, open: !!d.open, topOf, tier }));
        const at = `${Object.values(d.st)}${night}`;
        if (at !== standing) { standing = at; put(rest.crew, crewMesh(track.parts[0], { fine: tier !== 'low', night })); }
      }
      (cast.box ??= new THREE.Box3()).makeEmpty();
      for (const q of track.parts) for (let i = 0; i <= q.g.n; i += 6) cast.box.expandByPoint(spot.set(q.g.p[i * 3], q.g.p[i * 3 + 1], q.g.p[i * 3 + 2]));
      cast.box.expandByScalar(.42); lamps.dirty = true;
      waters = track.parts.filter(q => q.k === 'splash');
      put(rest.water, waters.length ? join(waters.map(waterMesh)) : null);
      doors.follow(track.parts);
      now = track;
      return track;
    },
    /** 붙이기 전의 모습. parts 는 세상 자리로 옮긴 조각들, ok 면 초록, 붙일 수는 있지만 뒤가 막히면(warn) 주황, 아니면 빨강 */
    ghost(parts, ok = true, warn = false) {
      if (!parts?.length) { if (rest.thru.geometry === rest.ghost.geometry) rest.thru.visible = false; put(rest.ghost, null); return; }
      put(rest.ghost, join(parts.map(q => railMesh(q, { tier: 'low', bare: q.k !== 'splash' }))));
      rest.ghost.material = !ok ? mats.no : warn ? mats.warn : mats.ok;
      rest.thru.geometry = rest.ghost.geometry; rest.thru.material = mats.thru[!ok ? 'no' : warn ? 'warn' : 'ok']; rest.thru.visible = true;
    },
    /** 부딪힌 자리에 흰 테를 두른 빨간 점. 무엇에도 가리지 않고, 멀리서 봐도 같은 크기로 보인다 */
    hit(at) { rest.hit.visible = rest.ring.visible = !!at; if (at) { rest.hit.position.set(...at); rest.ring.position.set(...at); } },
    select(i) {
      for (const b of bads) b.material = i === null || i === undefined || b.userData.i === i ? mats.bad : mats.dim;      // 하나를 고치는 동안 다른 빨간 조각은 옅게
      const q = now?.parts.find(p => p.i === i);
      if (!q || i === null || i === undefined) { rest.sel.visible = rest.rim.visible = false; return; }
      const m = [...rails.values()].find(m => m.userData.i === i);
      if (m) { if (rest.sel.geometry !== m.geometry) rest.sel.geometry = m.geometry; rest.rim.geometry = m.geometry; rest.rim.visible = true; rest.sel.visible = true; rest.sel.material = now.checked.bad.has(i) ? mats.hot : mats.sel; }      // 부딪힌 조각은 빨강 그대로 두고 테두리만
    },
    /** 고르거나 방금 붙인 조각이 가려져도 비쳐 보이게 한다. 미리 보기는 ghost 가 맡는다. */
    through(i) {
      if (rest.ghost.visible) return;
      const m = i === null ? null : [...rails.values()].find(m => m.userData.i === i);
      rest.thru.visible = !!m; if (m) { rest.thru.geometry = m.geometry; rest.thru.material = now.checked.bad.has(i) ? mats.thru.no : mats.thru.blue; }
    },
    /** 그 번호부터 끝까지 빨갛게: 빼야 하는 조각들. null 이면 지운다 */
    leave(from) {
      for (const m of offs) m.removeFromParent();
      offs = from === null ? [] : [...rails.values()].filter(m => m.userData.i >= from).map(m => { const b = new THREE.Mesh(m.geometry, mats.bad); b.renderOrder = 4; b.matrixAutoUpdate = false; b.layers.set(3); toys.add(b); return b; });
    },
    /** 밑으로 지나갈 가구를 테로 둘러 보여 준다. ok 가 아니면 회색. also: 골랐지만 갈 수 없는 가구도 함께(회색). far: 보는 거리(m). 멀리서도 테가 보이게 굵게 그린다 */
    mark(r, ok = true, also = null, far = 0) {
      const off = ok ? also : r;
      frame(rest.mark, ok ? r : null, mats.frame, far); frame(rest.was, off, mats.gone, far); frame(rest.halo, off, mats.halo, far, 2);      // 짙은 테는 어두운 가구 위에서도 보이게 흰 테를 두른다
    },
    arrow(at) { rest.arrow.visible = rest.tip.visible = !!at; if (at) rest.arrow.userData.at = at; },
    /** 광선이 맞힌 조각의 번호(-1 역). 없으면 null. 레일이 가늘어 가까이 지나가면 맞은 것으로 본다. */
    pick(ray, camera, px) {
      if (!now) return null;
      const o = ray.origin, d = ray.direction, k = Math.tan(camera.fov * Math.PI / 360) * 2 / px;
      let best = null, score = 1;
      for (const q of now.parts) for (let i = 0; i <= q.g.n; i += 2) {
        const x = q.g.p[i * 3] - o.x, y = q.g.p[i * 3 + 1] - o.y, z = q.g.p[i * 3 + 2] - o.z, t = x * d.x + y * d.y + z * d.z;
        if (t < .1) continue;
        const off = Math.sqrt(Math.max(0, x * x + y * y + z * z - t * t)), near = off / (.1 + t * k * 14);
        if (near < 1 && near * .3 + t * .01 < score) { score = near * .3 + t * .01; best = q.i; }
      }
      return best ?? (crossed(o, d, now.parts[0].at, now.parts[0].g.len) ? -1 : null);
    },
    tick(dt, camera) {
      if (rest.hit.visible) { const r = camera.position.distanceTo(rest.hit.position) * .0155; rest.hit.scale.setScalar(r); rest.ring.scale.setScalar(r * 1.4); }
      time += dt;
      shade.water.uniforms.time.value = time;
      const a = rest.arrow;
      if (a.visible) { const at = a.userData.at, k = .2 + Math.sin(time * 5) * .03; a.position.set(at.x + Math.cos(at.yaw) * k, at.y + .03, at.z + Math.sin(at.yaw) * k); a.rotation.set(0, -at.yaw, 0); rest.tip.position.copy(a.position); rest.tip.rotation.copy(a.rotation); }
      return doors.swing(dt) || a.visible || waters.length > 0;
    },
  };
  return api;
}

/** 형식이 같은 덩어리들을 하나로 */
export function join(list) {
  if (list.length === 1) return list[0];
  const out = new THREE.BufferGeometry(), total = list.reduce((n, g) => n + g.attributes.position.count, 0), idx = list.reduce((n, g) => n + g.index.count, 0);
  for (const name of Object.keys(list[0].attributes)) {
    const a = list[0].attributes[name], arr = new a.array.constructor(total * a.itemSize);
    let o = 0;
    for (const g of list) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize, a.normalized));
  }
  const I = new Uint32Array(idx);
  let o = 0, base = 0;
  for (const g of list) { for (let i = 0; i < g.index.count; i++) I[o++] = g.index.array[i] + base; base += g.attributes.position.count; g.dispose(); }
  out.setIndex(new THREE.BufferAttribute(I, 1));
  return out;
}
