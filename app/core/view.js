// 설계할 때 무엇이 카메라를 가리는지 잰다. 벽을 자르는 셈은 engine/world-shade.js 의 cutOff 와 같아야 한다.
export const CUT = { rise: 8 };                           // 뒤쪽 벽이 다시 높아지는 기울기
/** 초점보다 얼마나 뒤(m)부터 벽을 다시 세우는지. 가까이서 만들 때는 모두 낮게 잘라 잘린 자리가 눈앞에 오지 않게 한다. */
export const backOf = far => far < 7 ? 25 : .25;

/** 벽에 걸린 물건들의 id. 벽을 자르면 함께 잘라야 허공에 떠서 앞을 가리지 않는다. 장 위에 얹힌 것은 남긴다(잘라 내면 구워 둔 그늘만 얼룩으로 남는다). */
const high = i => i.bottom > 1.1 || (i.bottom > .3 && Math.min(i.size[0], i.size[1]) <= .06 && i.size[2] > .5);

const sets = new WeakMap();
export function hungOf(items) {
  if (!sets.has(items)) {
    const hung = new Set(), firm = [];
    for (const i of [...items].sort((a, b) => a.bottom - b.bottom)) {
      const on = firm.some(j => Math.abs(j.bottom + j.size[2] - i.bottom) < .05 && i.center[0] > j.box[0] && i.center[0] < j.box[2] && i.center[1] > j.box[1] && i.center[1] < j.box[3]);
      if (high(i) && !on) hung.add(i.id); else firm.push(i);
    }
    sets.set(items, hung);
  }
  return sets.get(items);
}

/** 자세 {x, y, z, yaw, pitch, far} 의 눈 */
export const eyeOf = f => { const c = Math.cos(f.pitch); return [f.x + Math.cos(f.yaw) * c * f.far, Math.max(.06, f.y + Math.sin(f.pitch) * f.far), f.z + Math.sin(f.yaw) * c * f.far]; };
export const lowOf = y => Math.max(.25, Math.min(.86, y + .35));      // 문손잡이(0.9m 위)가 반쯤 잘려 떠 있지 않게 그 아래에서 자른다
/** 그 눈으로 볼 때 벽을 어떻게 자르는지. 같은 방 안에서 볼 때는 자르지 않는다(null). */
export function cutOf(solid, eye, f) {
  const high = eye[1] > solid.roof - .15, r = solid.roomAt(eye[0], eye[2]), g = solid.roomAt(f.x, f.z);
  if (!high && r && r === g) return null;
  const x = eye[0] - f.x, z = eye[2] - f.z, l = Math.hypot(x, z) || 1;
  return { x: x / l, z: z / l, at: (f.x * x + f.z * z) / l - (f.back ?? backOf(f.far)), low: lowOf(f.y) };
}

/** 화면의 빈 곳(판과 단추를 뺀 곳) 가운데 초점 앞을 막고 선 것이 덮는 몫(0~1). lens: {fov, W, H, inset: [위, 오른쪽, 아래, 왼쪽]} */
export function coverOf(solid, f, { fov, W, H, inset }, nx = 16, ny = 11, reach = .6) {
  const eye = eyeOf(f), cut = cutOf(solid, eye, f), [t, r, b, l] = inset, k = Math.tan(fov * Math.PI / 360), cy = Math.cos(f.yaw), sy = Math.sin(f.yaw), cp = Math.cos(f.pitch), sp = Math.sin(f.pitch);
  const R = [sy, 0, -cy], U = [-cy * sp, cp, -sy * sp], F = [-cy * cp, -sp, -sy * cp], tall = Math.max(f.y + .5, 1.1);
  let n = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const px = l + (W - l - r) * (i + .5) / nx + (r - l) / 2, py = t + (H - t - b) * (j + .5) / ny + (b - t) / 2, u = (px / W * 2 - 1) * k * W / H, v = (1 - py / H * 2) * k;
    const d = F.map((q, a) => q + R[a] * u + U[a] * v), hit = solid.first(eye, d, f.far, cut);
    if (hit !== null && (hit < f.far * reach || eye[1] + d[1] * hit > tall)) n++;
  }
  return n / nx / ny;
}

/** 눈앞을 가로지르는 레일이 얼마나 거슬리는지. 보는 거리의 45% 안이나 1m 안에 있으면서 화면에 잡힌 레일만 센다. rails: 레일 위의 점들, step: 점 사이(m) */
export function frontOf(f, rails, { fov, W, H }, step = .1) {
  const [ex, ey, ez] = eyeOf(f), k = Math.tan(fov * Math.PI / 360), cy = Math.cos(f.yaw), sy = Math.sin(f.yaw), cp = Math.cos(f.pitch), sp = Math.sin(f.pitch), most = Math.max(1, f.far * .45);
  let wide = 0, near = 9;
  for (const [px, py, pz] of rails) {
    const x = px - ex, y = py - ey, z = pz - ez, d = Math.hypot(x, y, z), deep = -(x * cy + z * sy) * cp - y * sp;
    if (d > most || deep < .03 || Math.abs(x * sy - z * cy) > deep * k * W / H * 1.05 || Math.abs(y * cp - (x * cy + z * sy) * sp) > deep * k * 1.05) continue;
    wide += step / d; near = Math.min(near, d);
  }
  return Math.min(1.5, wide * .6) + Math.max(0, 1 - near) * 1.5;
}

/** 그 자세에서 꼭 보여야 하는 점들 가운데 가려진 몫(0~1) */
function lostOf(solid, q, need) {
  if (!need.length) return 0;
  const eye = eyeOf(q), cut = cutOf(solid, eye, q);
  return need.filter(p => !solid.seen([p[0], p[1] + .06, p[2]], eye, cut)).length / need.length;
}
/** 덜 가리는 쪽으로 자세를 돌린다. 지금 자세가 괜찮으면 그대로 둔다. need: 꼭 보여야 하는 점들 */
export function clearPose(solid, f, lens, need = [], most = .1) {
  const turn = Math.PI / 4;
  let best = null;
  for (const pitch of [f.pitch, Math.max(f.pitch, 1.1)]) {
    for (const s of [0, 1, -1, 2, -2, 3, -3, 4]) {
      const q = { ...f, pitch, yaw: f.yaw + s * turn }, c = coverOf(solid, q, lens), v = c + lostOf(solid, q, need) * .35, ok = c <= most && v <= most + .12;
      if (ok) return q;
      if (!best || v + Math.abs(s) * .004 < best.v) best = { v: v + Math.abs(s) * .004, q };
    }
  }
  return best.q;
}
/** 여러 쪽과 높이에서 다시 맞춰 보고(frame(yaw, pitch)) 가장 덜 가리면서 가까이 담는 자세를 고른다. rails 의 레일이 눈앞을 가로지르는 자리는 피한다. 길을 잃지 않게 90도까지만 돌고, wide 면 그래서는 거의 다 가릴 때만 135도까지 돈다. */
export function bestPose(solid, frame, yaw, pitch, lens, need, wide = false, rails = []) {
  const all = [0, .13, .25, .38, .5, .75].flatMap((up, j) => [0, 1, -1, 2, -2, 3, -3, 4, -4, ...(wide ? [5, -5, 6, -6] : [])].map(s => ({ q: frame(yaw + s * Math.PI / 8, Math.min(1.25, pitch + up)), v: Math.abs(s) * .02 + up * .08 + (Math.abs(s) > 4 ? .5 : 0) }))), near = Math.min(...all.map(a => a.q.far));
  for (const a of all) { const lost = lostOf(solid, a.q, need); a.v += (a.q.far / near - 1) * .4 + lost * 1.05 + Math.max(0, lost - .5) * 1.8 + frontOf(a.q, rails, lens); }      // 가린 레일은 비쳐 보이므로 반까지는 봐준다
  all.sort((a, b) => a.v - b.v);
  let best = null;                                         // front: 보려는 곳보다 앞에 있는 벽과 물건이 화면을 채운 몫. 셋 가운데 하나를 넘으면 크게 깎는다
  for (const a of all) { if (best && a.v >= best.v) break; const c = coverOf(solid, a.q, lens), front = a.v + c < (best?.v ?? 99) ? coverOf(solid, a.q, lens, 16, 11, .85) : 1, v = a.v + c * .7 + front * .5 + Math.max(0, front - .35) * 1.6; if (!best || v < best.v) best = { v, q: a.q }; }
  return best.q;
}
