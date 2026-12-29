// 학원 안을 그린다. academy-tour/app/engine/world.js 를 롤러코스터에 맞게 고친 것이다(천장 열기, 카메라 쪽 벽 자르기, 레일을 놓을 자리 toys).
// 투어의 것은 academy/site/app/world.js 를 고친 것이다.
// 달라진 점: 물건을 옮기지 않으므로 공간마다 한 덩어리로 합쳐 그리고, 공간별 조각을 나중에 더하며, 기기에 맞춰 품질을 고르고, 그래픽 문맥을 잃어도 되살아난다.
import { hungOf } from '../core/view.js';
import * as THREE from 'three';
import {loadCore, loadSpace, merge} from './world-load.js';
import {makeShade} from './world-shade.js';
import {FullScreen, Shadows, Mirrors, ENV, FIRST} from './world-light.js';
import {Finish} from './world-post.js';
import {Lamps, SIZES} from './lamps.js';

/** 기기 등급마다의 품질. pics 는 그림 [바닥과 나무, 결, 인쇄물] 의 한 변, hd 는 큰 화면용 3D를 받을지, levels 는 느리면 한 단계씩 내리는 [그리는 크기, 계단 줄이기, 구석 그늘]. */
export const TIERS = {
  low: {dpr: 2, pixels: 1.25e6, pics: [512, 256, 1024], cell: .1, dirs: 128, budget: 1, start: 1, levels: [[1, 4, true], [.85, 2, true], [.72, 2, false], [.6, 2, false], [.5, 0, false]]},
  mid: {dpr: 2, pixels: 2.4e6, pics: [512, 256, 1024], cell: .05, dirs: 256, budget: 1, start: 1, levels: [[1, 4, true], [.85, 4, true], [.72, 2, true], [.62, 2, false], [.5, 2, false]]},
  high: {dpr: 2, pixels: 4.2e6, pics: [1024, 512, 2048], hd: true, cell: .05, dirs: 1024, budget: 4, start: 0, levels: [[1, 4, true], [.85, 4, true], [.72, 4, true], [.62, 2, true], [.5, 2, false]]},
};

/** 평면도의 자리마다 어느 방인지 적은 그림과 방의 크기. */
function floorPlan(data) {
  const step = .05, [x0, y0, x1, y1] = data.bounds, W = Math.ceil((x1 - x0) / step) + 8, H = Math.ceil((y1 - y0) / step) + 8, ox = x0 - 4 * step, oy = y0 - 4 * step;
  const inside = (x, y, q) => {
    let hit = false;
    for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > y) !== (q[j][1] > y) && x < (q[j][0] - q[i][0]) * (y - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]) hit = !hit;
    return hit;
  };
  const boxes2 = data.spaces.map(s => { const xs = s.polygon.map(p => p[0]), ys = s.polygon.map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; });
  const cell = new Uint8Array(W * H).fill(255), queue = [];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = ox + (i + .5) * step, y = oy + (j + .5) * step;
    const k = data.spaces.findIndex((s, n) => x >= boxes2[n][0] && x <= boxes2[n][2] && y >= boxes2[n][1] && y <= boxes2[n][3] && inside(x, y, s.polygon));
    if (k >= 0) { cell[j * W + i] = k; queue.push(j * W + i); }
  }
  for (let a = 0; a < queue.length; a++) {                      // 벽 속과 바깥은 가까운 방의 것으로 채운다
    const c = queue[a], i = c % W;
    for (const [n, ok] of [[c - 1, i > 0], [c + 1, i < W - 1], [c - W, c >= W], [c + W, c < W * (H - 1)]]) if (ok && cell[n] === 255) { cell[n] = cell[c]; queue.push(n); }
  }
  const map = new THREE.DataTexture(cell, W, H, THREE.RedFormat);
  map.unpackAlignment = 1;
  map.needsUpdate = true;
  const names = data.spaces.map(s => s.id), group = names.map((_, i) => i);
  for (const w of data.walls) if (w.kind === 'open') {          // 트인 곳으로 이어진 방은 그늘을 함께 잰다
    const [a, b] = w.spaces.map(s => names.indexOf(s));
    if (a >= 0 && b >= 0) { const from = group[b], to = group[a]; group.forEach((g, i) => { if (g === from) group[i] = to; }); }
  }
  const used = [...new Set(group)];
  group.forEach((g, i) => { group[i] = used.indexOf(g); });
  const rooms = boxes2.map((b, i) => new THREE.Box3(new THREE.Vector3(b[0], 0, b[1]), new THREE.Vector3(b[2], data.spaces[i].ceiling, b[3]))), boxes = used.map((_, g) => {
    const b = new THREE.Box3();
    rooms.forEach((r, i) => { if (group[i] === g) b.union(r); });
    return b.expandByScalar(.12);                               // 벽 두께 안으로 들어간 창턱의 물건까지
  });
  const zoneAt = (x, y) => cell[Math.min(H - 1, Math.max(0, Math.floor((y - oy) / step))) * W + Math.min(W - 1, Math.max(0, Math.floor((x - ox) / step)))];
  return {map, box: new THREE.Vector4(ox, oy, 1 / (W * step), 1 / (H * step)), names, group, boxes, rooms, zoneAt, groupAt: (x, y) => group[zoneAt(x, y)],
    mid: data.spaces.map(s => new THREE.Vector3(s.center[0], 1.45, s.center[1])),
    lo: new THREE.Vector3(x0 - .1, 0, y0 - .1), hi: new THREE.Vector3(x1 + .1, Math.max(...data.spaces.map(s => s.ceiling)), y1 + .1)};
}

/** 벽과 기둥을 낮게 잘랐을 때 덮을 뚜껑. 평면도의 상자마다 윗면을 5cm 띠로 나눠 둔다(높이는 재질이 자르는 면에 맞춘다). */
function lids(data) {
  const pos = [], look = [], index = [], box = (x0, z0, x1, z1, top) => {
    const long = x1 - x0 > z1 - z0, n = Math.ceil((long ? x1 - x0 : z1 - z0) / .05), at = pos.length / 3;
    for (let i = 0; i <= n; i++) for (const e of [0, 1]) { pos.push(long ? x0 + (x1 - x0) * i / n : e ? x1 : x0, top, long ? e ? z1 : z0 : z0 + (z1 - z0) * i / n); look.push(top, 0, 0, 0); }
    for (let i = 0; i < n; i++) { const a = at + i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  };
  for (const b of [...data.walls.flatMap(w => w.kind === 'solid' ? w.boxes : []), ...data.corner_posts]) {
    const low = b.center[2] - b.size[2] / 2, turned = Math.round(b.rot / 90) % 2, w = b.size[turned ? 1 : 0] / 2, d = b.size[turned ? 0 : 1] / 2;
    if (low < .3 && b.size[2] > 1) box(b.center[0] - w, b.center[1] - d, b.center[0] + w, b.center[1] + d, low + b.size[2]);
  }
  for (const w of data.walls) if (w.kind === 'glass') for (const b of w.boxes) if (b.center[2] < b.size[2]) for (const e of [-1, 1]) {      // 유리벽의 양 끝 틀
    const x = b.center[0] + e * (b.size[0] / 2 - .025); box(x - .025, b.center[1] - b.size[1] / 2, x + .025, b.center[1] + b.size[1] / 2, b.size[2]);
  }
  for (const d of data.doors) if (!d.main_entrance) for (const e of [-1, 1]) {      // 문틀
    const turned = Math.round(d.rot / 90) % 2, a = e * (d.width / 2 + .025), x = d.center[0] + (turned ? 0 : a), z = d.center[1] + (turned ? a : 0), w = turned ? .055 : .03, h = turned ? .03 : .055;
    box(x - w, z - h, x + w, z + h, d.height);
  }
  for (const i of data.items) if (i.name === '기둥' && i.bottom < .3) box(...i.box, i.bottom + i.size[2]);
  return lidGeo(pos, look, index);
}
function lidGeo(pos, look, index) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('look', new THREE.Float32BufferAttribute(look, 4)); geo.setIndex(index);
  return geo;
}

/** 문짝의 뚜껑. 문이 열리면 함께 돈다. 손잡이가 튀어나온 데를 빼고 아래쪽에서 두께를 잰다. */
function leafLid(m) {
  const b = new THREE.Box3(), v = new THREE.Vector3(), P = m.geometry.attributes.position; let top = 0;
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); const y = v.clone().applyMatrix4(m.matrixWorld).y; top = Math.max(top, y); if (y < .4) b.expandByPoint(v); }
  return lidGeo([[b.min.x, b.min.z], [b.max.x, b.min.z], [b.max.x, b.max.z], [b.min.x, b.max.z]].flatMap(([x, z]) => [x, top, z]), Array(4).fill([top, 0, 0, 0]).flat(), [0, 1, 2, 0, 2, 3]);
}

/** 화면 면의 가로세로와, 앞에서 봤을 때 왼쪽 아래가 (0, 0) 인 UV. */
function screenFace(geo) {
  const g = geo.groups.find(q => q.materialIndex === 2);
  if (!g) return null;
  const ids = [...new Set(geo.index.array.subarray(g.start, g.start + g.count))], P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv;
  const n = new THREE.Vector3(), p = new THREE.Vector3();
  for (const i of ids) n.add(p.fromBufferAttribute(N, i));
  n.normalize();
  const right = new THREE.Vector3(0, 1, 0).cross(n).normalize(), up = n.clone().cross(right), lo = [1e9, 1e9], hi = [-1e9, -1e9];
  const at = ids.map(i => { p.fromBufferAttribute(P, i); const q = [p.dot(right), p.dot(up)]; q.forEach((v, k) => { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); }); return q; });
  const size = [hi[0] - lo[0], hi[1] - lo[1]], us = ids.map(i => U.getX(i)), vs = ids.map(i => U.getY(i));
  const given = Math.abs(Math.max(...us) - Math.min(...us) - 1) < .02 && Math.abs(Math.max(...vs) - Math.min(...vs) - 1) < .02;
  if (!given) ids.forEach((i, k) => U.setXY(i, (at[k][0] - lo[0]) / size[0], (at[k][1] - lo[1]) / size[1]));
  return {size};
}

/** tier 는 TIERS 의 이름이거나 그래픽 장치 이름을 받아 이름을 돌려주는 함수, first 는 처음에 함께 받을 공간 id 들(맨 앞이 처음 서는 곳). */
export async function buildWorld({canvas, onProgress, tier = 'mid', first = []}) {
  const params = new URLSearchParams(location.search);
  const renderer = new THREE.WebGLRenderer({canvas, antialias: false, depth: false, stencil: false, alpha: false, powerPreference: 'high-performance'});
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;       // 색 보정은 world-post.js 가 한다
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.info.autoReset = false;
  renderer.debug.checkShaderErrors = params.has('debug');
  const gl = renderer.getContext(), named = gl.getExtension('WEBGL_debug_renderer_info'), card = named ? gl.getParameter(named.UNMASKED_RENDERER_WEBGL) : '';
  if (typeof tier === 'function') tier = tier(card);          // 그래픽 장치 이름을 보고 등급을 정할 수 있다
  const T = TIERS[tier] ?? TIERS.mid;
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('이 기기는 3D 화면에 필요한 기능이 없습니다.');
  const pack = params.get('pack'), hd = pack ? pack === 'hd' : !!T.hd;      // 주소에 ?pack=lite|hd 로 고를 수 있다
  const files = await loadCore(onProgress, {renderer, first, hd, pictureSizes: hd ? TIERS.high.pics : TIERS.mid.pics});
  const {data, g} = files, plan = floorPlan(data), full = new FullScreen(), scene = new THREE.Scene(), glass = new THREE.Scene();
  glass.matrixWorldAutoUpdate = false;

  // ---------- 재질이 함께 쓰는 값 ----------
  const lampSize = SIZES[tier] ?? SIZES.mid, shade = makeShade(plan.names.length, ENV, T.cell, {exit: files.g.layers.indexOf('exit') + 1 || -1, taps: lampSize.taps, spot: lampSize.spot}), vec = (list, order) => list.map(a => new THREE.Vector3(...order.map(k => a[k])));
  const blocks = plan.names.map(n => files.probes.blocks.find(b => b.space === n));
  Object.assign(shade.uniforms, {
    zoneMap: {value: plan.map}, zoneBox: {value: plan.box}, layers: {value: files.textures.layers}, grains: {value: files.textures.grains}, prints: {value: files.textures.prints},
    probes: {value: files.probes.tex}, probeSize: {value: new THREE.Vector3(...files.probes.size)},
    probeLo: {value: vec(blocks.map(b => b.lo), [0, 1, 2])}, probeHi: {value: vec(blocks.map(b => b.hi), [0, 1, 2])}, probeN: {value: vec(blocks.map(b => b.n), [0, 1, 2])}, probeX: {value: blocks.map(b => b.x)},
    roomLo: {value: plan.rooms.map(r => r.min)}, roomHi: {value: plan.rooms.map(r => r.max)}, roomMid: {value: plan.mid},
    lightMap: {value: files.light?.map ?? null}, lightRange: {value: files.light?.meta.range ?? 1},
    cutWay: {value: new THREE.Vector4(1, 0, 0, 1e3)}, sharp: {value: null}, sharpDepth: {value: null}, veil: {value: null}, veilBlur: {value: null}, screen: {value: new THREE.Vector2()}, blurOn: {value: 0},
  });
  const shadows = new Shadows(renderer, full, plan, shade, files.still, T.dirs, T.cell), mirrors = new Mirrors(renderer, full, plan, shade), finish = new Finish(renderer, full, files.look);
  shade.uniforms.sharpDepth.value = finish.far.texture;
  [shade.uniforms.veil.value, shade.uniforms.veilBlur.value] = finish.veil.textures;
  const lamps = new Lamps(renderer, scene, shade, plan, tier);
  finish.link(shade.uniforms, tier);
  shade.build();
  onProgress?.(.94);

  // ---------- 벽과 붙박이 ----------
  const roof = [], toys = new THREE.Group(), clears = [], off = shade.screen();                      // clears: 문짝처럼 움직이는 유리 [유리만 그리는 짝, 원래 물건]
  const pane = (geo, matrix, up) => {                               // 유리는 마지막에 따로 그린다
    if (!geo?.groups.some(q => q.materialIndex === 1)) return null;
    const twin = new THREE.Mesh(geo, [shade.none, shade.clear, shade.none]);
    twin.matrixAutoUpdate = false;
    if (matrix) { twin.matrix.copy(matrix); twin.matrixWorld.copy(matrix); }
    glass.add(twin);
    if (up) roof.push(twin);
    return twin;
  };
  for (const s of files.still) {
    const m = new THREE.Mesh(s.geo, s.lit ? shade.baked : shade.fixed);
    m.matrixAutoUpdate = false;
    scene.add(m);
    if (s.up) roof.push(m);
  }
  for (const n of files.shell) if (n.prims.some(p => g.surfaces[p.material].kind === 1)) pane(merge(g, n.prims.map(prim => ({prim}))), n.m, n.up);

  // ---------- 문짝 ----------
  const doors = new Map(), casters = [], swings = [];
  for (const d of data.doors) doors.set(d.id, {door: d, leaves: []});
  for (const n of files.leaves) {
    const d = doors.get(n.above);
    if (!d) continue;
    const geo = merge(g, n.prims.map(prim => ({prim}))), m = new THREE.Mesh(geo, [shade.fixed, shade.none, off]);
    m.name = n.id;
    n.m.decompose(m.position, m.quaternion, m.scale);
    const frame = new THREE.Group();                            // 문틀의 방향은 여기에 두어 문짝의 rotation.y 는 닫혔을 때 0 이다
    frame.position.copy(m.position), frame.quaternion.copy(m.quaternion);
    m.position.set(0, 0, 0), m.quaternion.identity();
    frame.add(m);
    scene.add(frame);
    const twin = pane(geo);
    if (twin) clears.push([twin, m]);
    d.leaves.push({leaf: d.door.leaves?.[d.leaves.length], node: m});
    const both = [...new Set(d.door.between.map(s => plan.names.indexOf(s)).filter(i => i >= 0).map(i => plan.group[i]))];
    casters.push({mesh: m, both, leaf: true});
    swings.push({m, y: 0});
  }

  // ---------- 자른 벽의 뚜껑 ----------
  scene.updateMatrixWorld(true);
  const caps = [], cap = (geo, to) => { const m = new THREE.Mesh(geo, shade.lid); m.matrixAutoUpdate = false; m.frustumCulled = false; m.visible = false; m.layers.set(3); to.add(m); caps.push(m); };
  cap(lids(data), scene);
  for (const { door, leaves } of doors.values()) if (!door.main_entrance) for (const { node } of leaves) cap(leafLid(node), node);

  // ---------- 물건: 공간마다 한 덩어리 ----------
  const hung = hungOf(data.items), screens = new Map(), loaded = new Set(), anyScreen = data.items.some(i => i.screen);
  let loading = 0, dead = false;
  function oneScreen(part, t, group) {
    const geo = merge(part, t.prims.map(prim => ({prim, hung: hung.has(t.item.id)})));
    if (!geo) return;
    const face = screenFace(geo), mat = shade.screen(), size = t.item.screen?.size ?? face?.size ?? [1, 1], state = {texture: null, fit: 'contain'};
    const m = new THREE.Mesh(geo, [shade.air, shade.none, mat]);
    m.name = t.id;
    t.m.decompose(m.position, m.quaternion, m.scale);
    scene.add(m);
    m.updateMatrixWorld(true);
    pane(geo, m.matrixWorld);
    casters.push({mesh: m, both: [group]});
    const sync = () => {
      const x = state.texture, i = x?.image, w = i?.videoWidth || i?.naturalWidth || i?.width || 0, h = i?.videoHeight || i?.naturalHeight || i?.height || 0;
      mat.uniforms.on.value = x && w && h ? 1 : 0;
      if (!mat.uniforms.on.value) return;
      const r = (w / h) / (size[0] / size[1]), wide = state.fit === 'cover' ? r < 1 : r > 1;      // 그림이 화면보다 넓적하면 위아래에 여백
      mat.uniforms.fitBox.value.set(wide ? 1 : 1 / r, wide ? r : 1, 0, 0);
      mat.uniforms.picture.value = x;
      mat.uniforms.raw.value = x.isVideoTexture || x.colorSpace !== THREE.SRGBColorSpace ? 1 : 0;
      if (x.matrixAutoUpdate) x.updateMatrix();
      mat.uniforms.turn.value.copy(x.matrix);
    };
    m.onBeforeRender = () => { if (state.texture) sync(); };
    screens.set(t.id, {size: [...size], set(texture, {fit = 'contain'} = {}) { Object.assign(state, {texture: texture || null, fit}); sync(); }});
  }

  /** 한 공간의 물건을 받아 장면에 더한다. 이미 있으면 아무것도 하지 않는다. */
  async function addSpace(id) {
    if (loaded.has(id)) return;
    loaded.add(id);
    loading++;
    try {
      const {g: part, things} = await loadSpace(files, id);
      if (dead || !things.length) return;
      const zone = plan.names.indexOf(id), group = zone >= 0 ? plan.group[zone] : plan.groupAt(things[0].item.center[0], things[0].item.center[1]);
      for (const up of [false, true]) {                          // 천장에 달린 것은 따로 묶어 천장을 열 때 함께 숨긴다
        const loose = [], fixed = [];
        for (const t of things) if (!!t.up === up) {
          const hasScreen = t.prims.some(p => part.surfaces[p.material].kind === 2);
          if (t.item.movable !== false && hasScreen && (t.item.screen || !anyScreen)) { oneScreen(part, t, group); continue; }
          (t.item.movable === false ? fixed : loose).push(...t.prims.map(prim => ({prim, m: t.m, hung: hung.has(t.item.id)})));
        }
        const a = loose.length ? merge(part, loose) : null, b = fixed.length ? merge(part, fixed) : null;
        if (a) {
          const m = new THREE.Mesh(a, [shade.air, shade.none, off]);
          m.matrixAutoUpdate = false;
          scene.add(m);
          if (up) roof.push(m);
          pane(a, null, up);
          casters.push({mesh: m, both: [group]});
        }
        if (b) {                                                  // 붙박이 물건. 구운 빛이 있으면 이미 벽과 함께 그려져 있어 유리만 더한다
          if (!files.light) { const m = new THREE.Mesh(b, [shade.fixed, shade.none, off]); m.matrixAutoUpdate = false; scene.add(m); if (up) roof.push(m); }
          pane(b, null, up);
        }
        const paper = files.light && fixed.length ? merge(part, fixed, s => s.print) : null;      // 붙박이에 붙은 인쇄물은 구운 벽에 없어 따로 그린다
        if (paper) {
          const m = new THREE.Mesh(paper, shade.fixed);
          m.matrixAutoUpdate = false;
          scene.add(m);
          if (up) roof.push(m);
        }
      }
      setRoof(roofOn);
      scene.updateMatrixWorld(true);
      shadows.setCasters(casters);
      if (zone >= 0) mirrors.wait.add(zone);
      mirrorWait ||= 8;
    } catch (e) { loaded.delete(id); throw e; } finally { loading--; }      // 못 받았으면 다시 받을 수 있게 지운다
  }

  // ---------- 천장과 벽 ----------
  let roofOn = true;
  /** 천장과 거기 달린 것을 보이거나 숨긴다. */
  function setRoof(on) { roofOn = on; for (const o of roof) o.visible = on; }
  /** 카메라 쪽 벽을 low 높이로 자른다. 초점보다 back 만큼 뒤부터는 다시 세운다. null 이면 자르지 않는다. */
  function cutaway(focus, camera, low = 1, back = .25) {
    const c = shade.uniforms.cutWay.value, on = !!focus;
    if (on) { const x = camera.position.x - focus.x, z = camera.position.z - focus.z, l = Math.hypot(x, z) || 1; c.set(x / l, z / l, (focus.x * x + focus.z * z) / l - back, low); } else c.w = 1e3;
    shade.baked.side = shade.fixed.side = on ? THREE.DoubleSide : THREE.FrontSide; for (const m of caps) m.visible = on;
  }
  scene.add(toys);

  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), shade.sky);
  sky.frustumCulled = false;
  sky.renderOrder = 10;
  sky.layers.set(3); mirrors.eye.layers.enable(3);
  scene.add(sky);
  scene.updateMatrixWorld(true);
  shadows.setCasters(casters);

  // ---------- 그리기 ----------
  const LEVELS = T.levels;
  let target = null, level = T.start, W = 2, H = 2, frames = 0, slow = 0, quick = 0, hold = 90, mirrorWait = 0, fps = 0, lastInfo = {calls: 0, triangles: 0}, shadowLeft = true, eye = Math.max(0, plan.names.indexOf(first[0]));
  const waiting = [], cast = {box: null, cars: null};
  let gpu = 0, clock = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const fixedLevel = params.get('level');
  if (fixedLevel !== null) level = Math.min(LEVELS.length - 1, Math.max(0, +fixedLevel));

  function retarget() {
    const [scale, samples] = LEVELS[level], k = Math.min(1, Math.sqrt(T.pixels / (W * H))) * scale, w = Math.max(2, Math.round(W * k)), h = Math.max(2, Math.round(H * k));
    if (target && target.width === w && target.height === h && target.samples === samples) return;
    target?.depthTexture.dispose();
    target?.dispose();
    target = new THREE.WebGLRenderTarget(w, h, {type: THREE.HalfFloatType, samples, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType)});
    finish.size(w, h);
    shade.uniforms.screen.value.set(w, h);
  }

  /** 그리는 데 든 시간을 보고 단계를 바꾼다. */
  function pace(dt) {
    const ms = dt * 1000;
    if (ms > 0 && ms < 400) { fps = fps ? fps + (1 / dt - fps) * .06 : 1 / dt; }
    while (waiting.length && gl.getQueryParameter(waiting[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = waiting.shift(), t = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
      if (!gl.getParameter(clock.GPU_DISJOINT_EXT)) gpu = gpu ? gpu + (t - gpu) * .1 : t;
      gl.deleteQuery(q);
    }
    if (fixedLevel !== null || ms <= 0 || ms > 400 || --hold > 0 || loading) return;
    slow = ms > 21 && (!gpu || gpu > 11) ? slow + 1 : Math.max(0, slow - 1);
    quick = gpu && gpu < 5 ? quick + 1 : 0;
    if (slow > 40 && level < LEVELS.length - 1) { level++; retarget(); slow = 0; hold = 60; gpu = 0; quick = -600; }
    else if (quick > 240 && level > 0) { level--; retarget(); quick = 0; hold = 120; gpu = 0; }
  }

  /** 방의 둘레 풍경을 한 번에 한 방씩 찍는다. 서 있는 방부터. */
  function refreshMirror() {
    const z = mirrors.wait.has(eye) ? eye : mirrors.wait.values().next().value;
    if (z === undefined) return;
    mirrors.wait.delete(z);
    const cut = shade.uniforms.cutWay.value.w, was = roofOn, u = shade.uniforms, dark = u.night.value, sun = u.sunOn.value;
    u.night.value = u.sunOn.value = 0;                            // 풍경은 늘 불이 켜진 채로 찍고, 비칠 때 어둡게 한다
    shade.uniforms.cutWay.value.w = 1e3; setRoof(true); toys.visible = false;      // 비치는 풍경에는 움직이는 것과 자른 벽을 넣지 않는다
    mirrors.shoot(scene, [z]);
    shade.uniforms.cutWay.value.w = cut; setRoof(was); toys.visible = true; u.night.value = dark; u.sunOn.value = sun;
  }

  function render(camera, dt = 0, calm = false) {      // calm: 걷는 중이라 그늘 계산을 조금씩만 한다
    if (dead || lost) return;
    pace(dt);
    renderer.info.reset();
    eye = plan.zoneAt(camera.position.x, camera.position.z);
    for (const s of swings) if (Math.abs(s.y - s.m.rotation.y) > 1e-4) { s.y = s.m.rotation.y; shadows.touch(s.m); }
    shadowLeft = shadows.update(gpu > 9 || calm ? 1 : T.budget, plan.group[eye]);
    if (mirrorWait > 0 && --mirrorWait === 0 && mirrors.wait.size) { refreshMirror(); mirrorWait = mirrors.wait.size ? 6 : 0; }

    camera.layers.mask = -1;                                     // 그림자를 가르는 겹(lamps.js)을 모두 본다
    lamps.update(cast);
    let q = null;
    if (clock && waiting.length < 4 && !shadowLeft && ++frames % 4 === 0) { q = gl.createQuery(); gl.beginQuery(clock.TIME_ELAPSED_EXT, q); }
    renderer.setClearColor(0, 1);
    renderer.autoClear = true;
    shade.uniforms.blurOn.value = 0;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    finish.middle(target, camera, LEVELS[level][2]);
    finish.beams(camera, shade.uniforms, dt); finish.motion(camera, dt, finish.smear ?? 0, finish.close);
    for (const [twin, m] of clears) twin.matrixWorld.copy(m.matrixWorld);
    shade.uniforms.sharp.value = target.texture;
    renderer.setClearColor(0, 0);
    renderer.autoClear = true;
    glass.overrideMaterial = shade.veil;
    renderer.setRenderTarget(finish.veil);
    renderer.render(glass, camera);
    glass.overrideMaterial = null;
    renderer.autoClear = false;
    shade.uniforms.blurOn.value = 1;
    renderer.setRenderTarget(target);
    renderer.render(glass, camera);
    finish.end(target, W, H, null);
    if (q) { gl.endQuery(clock.TIME_ELAPSED_EXT); waiting.push(q); }
    renderer.autoClear = true;
    lastInfo = {calls: renderer.info.render.calls, triangles: renderer.info.render.triangles};
  }

  function resize(w, h, dpr = 1) {
    renderer.setPixelRatio(Math.min(dpr, T.dpr));
    renderer.setSize(w, h, false);
    W = renderer.domElement.width, H = renderer.domElement.height;
    hold = Math.max(hold, 30);
    retarget();
  }

  // ---------- 그래픽 문맥을 잃었을 때 ----------
  let lost = false;
  const listeners = {lost: [], back: []};
  const onLost = e => { e.preventDefault(); lost = true; listeners.lost.forEach(f => f()); };
  const onBack = () => {                                        // 그림은 three.js 가 다시 올린다. 직접 잰 그늘과 풍경, 직접 올린 인쇄물만 다시 만든다
    lost = false;
    waiting.length = 0; gpu = 0;
    clock = gl.getExtension('EXT_disjoint_timer_query_webgl2');      // 확장 기능은 문맥을 되찾을 때마다 다시 켜야 한다. 옛것을 쓰면 경고가 수백 개 찍힌다
    try {
      shadows.again(); lamps.again();
      plan.names.forEach((_, z) => mirrors.wait.add(z));
      files.textures.again().catch(e => console.warn('[코스터] 인쇄물 그림을 다시 올리지 못했습니다.', e));
    } catch (e) { console.warn('[코스터] 그늘을 다시 만들지 못했습니다.', e); }      // 여기서 멈추면 화면이 '다시 불러오는 중'에 머문다. 알리기는 꼭 한다
    mirrorWait = 2; hold = 60;
    listeners.back.forEach(f => f());
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onBack);

  resize(canvas.clientWidth || 1280, canvas.clientHeight || 720, window.devicePixelRatio || 1);
  for (const w of data.walls) if (w.kind === 'open' && w.spaces.includes(first[0])) first = [...new Set([...first, ...w.spaces])];      // 벽 없이 트인 옆 공간도 처음부터 보인다
  await Promise.all(first.filter(id => plan.names.includes(id)).map(addSpace));
  onProgress?.(.97);
  const here = plan.group[eye];                                 // 서 있는 방의 그늘과 풍경만 먼저 만든다. 나머지는 그리면서 채운다
  for (let n = 0; n < 8 && shadows.groups[here].k < FIRST; n++) shadows.update(4, here);
  mirrors.wait.add(eye);
  refreshMirror();
  mirrorWait = 4;
  onProgress?.(1);

  return {
    THREE, renderer, scene, toys, shade, lamps, cast, finish, setRoof, cutaway, data, plan, doors, screens, render, resize, addSpace, tier, loaded, far: finish.far,
    /** 화면의 밝기와 따뜻한 정도. brighter 는 노출 단계(+1 이면 두 배), warmer 는 붉은 쪽으로 기우는 정도(0.05 면 5%). */
    tone({brighter = 0, warmer = 0} = {}) {  finish.u.exposure.value = 2 ** (-.4 + brighter); finish.u.tint.value.set(1 + warmer, 1, 1 - warmer); },
    /** 그늘과 풍경을 아직 만들고 있거나 조각을 받고 있으면 true. 그동안은 계속 그려야 한다. */
    get busy() { return shadowLeft || mirrors.wait.size > 0 || mirrorWait > 0 || loading > 0; },
    get lost() { return lost; },
    on(name, f) { listeners[name].push(f); },
    dispose() { dead = true; canvas.removeEventListener('webglcontextlost', onLost); canvas.removeEventListener('webglcontextrestored', onBack); renderer.dispose(); },
    stats: () => ({...lastInfo, fps: Math.round(fps), gpu: +gpu.toFixed(2), level, tier, card, baked: !!files.light, hd: files.src.hd, size: [target.width, target.height], spaces: [...loaded]}),
  };
}
