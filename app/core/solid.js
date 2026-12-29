// 학원 안의 빈 곳과 찬 곳. tools/solids.py 가 만든 칸 지도(solid.bin)를 읽어, 열차가 지나갈 틈이 있는지 잰다.
import { gatesOf } from './doors.js';
import { CUT, hungOf } from './view.js';

export const REACH = .13;                                 // 열차가 지나가는 데 필요한 반지름(m)
export const LIFT = .09;                                  // 레일에서 그 가운데까지의 높이
export const SKY = 6;                                     // 천장을 열었을 때 올라갈 수 있는 높이(m)

const { max, min } = Math;
const inside = (q, x, y) => { let hit = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > y) !== (q[j][1] > y) && x < (q[j][0] - q[i][0]) * (y - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]) hit = !hit; return hit; };

/** buf: solid.bin 의 내용(ArrayBuffer), map: lite/map.json, staff: 들어가지 못하는 방 id 들 */
export function makeSolid(buf, map, staff) {
  const v = new DataView(buf);
  if (v.getUint32(0, true) !== 0x31425343) throw new Error('칸 지도(solid.bin)를 읽지 못했습니다.');
  const nx = v.getUint16(4, true), ny = v.getUint16(6, true), nz = v.getUint16(8, true), ox = v.getFloat32(12, true), oz = v.getFloat32(20, true), cell = v.getFloat32(24, true), bytes = Math.ceil(nx * ny * nz / 8);
  const bits = [new Uint8Array(buf, 28, bytes), new Uint8Array(buf, 28 + bytes, bytes)], roof = Math.min(...map.spaces.map(s => s.ceiling));
  const full = (layer, i) => bits[layer][i >> 3] >> (i & 7) & 1;
  const rooms = map.spaces.map(s => ({ ...s, staff: staff.has(s.id) }));
  /** 평면도의 자리가 어느 방인지. 벽 속이나 문틀이면 null */
  const roomAt = (x, z) => rooms.find(r => inside(r.polygon, x, z)) ?? null;
  // 자리마다 0 손님 쪽, 1 직원 공간, 2 학원 밖, 3 벽 속과 문틀
  const plan = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = ox + (i + .5) * cell, z = oz + (j + .5) * cell, r = roomAt(x, z);
    plan[j * nx + i] = r ? r.staff ? 1 : 0 : 2;
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (plan[j * nx + i] === 2) {      // 두 방 사이의 벽은 밖이 아니다
    const near = (dx, dz) => { for (let k = 1; k <= 5; k++) { const a = i + dx * k, b = j + dz * k; if (a < 0 || b < 0 || a >= nx || b >= nz) return false; if (plan[b * nx + a] < 2) return true; } return false; };
    if (near(1, 0) && near(-1, 0) || near(0, 1) && near(0, -1)) plan[j * nx + i] = 3;
  }
  // 반지름 안의 칸들. 반지름마다 한 번 만든다. memo 는 이미 잰 칸을 기억한다(0 모름, 1 비었음, 2 막힘)
  const balls = new Map();
  const ball = r => {
    if (!balls.has(r)) {
      const n = Math.ceil(r / cell), list = [];
      for (let y = -n; y <= n; y++) for (let z = -n; z <= n; z++) for (let x = -n; x <= n; x++) { const d = Math.hypot(x, y, z) * cell; if (d <= r) list.push([x, y, z, d]); }
      list.sort((a, b) => a[3] - b[3]);
      balls.set(r, { list, memo: [new Uint8Array(nx * ny * nz), new Uint8Array(nx * ny * nz)] });
    }
    return balls.get(r);
  };
  const scan = (x, y, z, list, open) => {                 // 막은 칸의 번호. 없으면 -1
    for (const [dx, dy, dz] of list) {
      const a = x + dx, b = y + dy, c = z + dz;
      if (a < 0 || c < 0 || a >= nx || c >= nz || b < 0 || b >= ny) continue;
      const i = (b * nz + c) * nx + a;
      if (full(0, i) || (!open && full(1, i))) return i;
    }
    return -1;
  };
  /** 그 자리에 열차가 지나갈 틈이 있으면 0, 막혔으면 까닭: 1 물건이나 벽, 2 바닥, 3 천장, 4 직원 공간, 5 학원 밖 */
  function blocked(px, py, pz, open = false, r = REACH) {
    if (py < r - .005) return 2;
    if (py > (open ? SKY : roof - r)) return 3;
    const x = Math.floor((px - ox) / cell), y = Math.floor(py / cell), z = Math.floor((pz - oz) / cell);
    if (x < 0 || z < 0 || x >= nx || z >= nz) return 5;
    const w = plan[z * nx + x];
    if (w === 1) return 4;
    if (w === 2) return 5;
    if (y >= ny + 4) return 0;
    const b = ball(r), i = (Math.min(y, ny - 1) * nz + z) * nx + x, memo = b.memo[open ? 1 : 0];
    if (y < ny && memo[i]) return memo[i] - 1;
    const hit = scan(x, y, z, b.list, open) >= 0 ? 1 : 0;
    if (y < ny) memo[i] = hit + 1;
    return hit;
  }
  const things = map.items.filter(i => i.name).map(i => ({ name: i.name, b: [i.box[0] - .04, i.box[1] - .04, i.box[2] + .04, i.box[3] + .04], lo: i.bottom - .05, hi: i.bottom + i.size[2] + .05, vol: i.size[0] * i.size[1] * i.size[2] }));
  /** 막은 것이 무엇인지 이름으로 */
  function what(px, py, pz, open = false, r = REACH) {
    const x = Math.floor((px - ox) / cell), y = Math.floor(py / cell), z = Math.floor((pz - oz) / cell), i = scan(x, y, z, ball(r).list, open);
    if (i < 0) return null;
    const qx = ox + (i % nx + .5) * cell, qz = oz + (Math.floor(i / nx) % nz + .5) * cell, qy = (Math.floor(i / nx / nz) + .5) * cell;
    const hits = things.filter(t => qx > t.b[0] && qx < t.b[2] && qz > t.b[1] && qz < t.b[3] && qy > t.lo && qy < t.hi).sort((a, b) => a.vol - b.vol);
    if (hits.length) return hits[0].name.length <= 9 ? hits[0].name : '물건';
    for (const w of map.windows) if (Math.hypot(qx - w.center[0], qz - w.center[1]) < w.width / 2 + .1 && qy > w.sill - .05 && plan[Math.floor((qz - oz) / cell) * nx + Math.floor((qx - ox) / cell)] !== 0) return '창문';
    for (const d of map.doors) if (Math.hypot(qx - d.center[0], qz - d.center[1]) < d.width / 2 + .2) return qy > d.height - .1 ? '문 위의 벽' : '문';
    return '벽';
  }
  const hung = new Float32Array(nx * nz).fill(99);          // 벽에 걸린 물건이 있는 자리: 그 아랫면의 높이
  const loose = hungOf(map.items);
  for (const t of map.items) if (loose.has(t.id)) for (let j = Math.floor((t.box[1] - .05 - oz) / cell); j <= (t.box[3] + .05 - oz) / cell; j++) for (let i = Math.floor((t.box[0] - .05 - ox) / cell); i <= (t.box[2] + .05 - ox) / cell; i++) if (i >= 0 && j >= 0 && i < nx && j < nz) hung[j * nx + i] = Math.min(hung[j * nx + i], t.bottom - .05);
  const edge = new Uint8Array(nx * nz);                     // 벽이거나 벽에 붙은 칸(벽의 칸이 방 안으로 한 칸 걸치기도 한다)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) for (let b = max(0, j - 1); b <= min(nz - 1, j + 1); b++) for (let a = max(0, i - 1); a <= min(nx - 1, i + 1); a++) if (plan[b * nx + a]) edge[j * nx + i] = 1;
  /** 설계할 때 잘라 놓아 보이지 않는 벽인지. cut 은 view.js 의 cutOf */
  const gone = (x, y, z, cut) => {
    if (y <= cut.low + Math.max(0, cut.at - x * cut.x - z * cut.z) * CUT.rise) return false;
    const i = Math.floor((x - ox) / cell), j = Math.floor((z - oz) / cell);
    return i < 0 || j < 0 || i >= nx || j >= nz || edge[j * nx + i] === 1 || y >= hung[j * nx + i];
  };
  /** 바로 아래에 있는 바닥이나 물건 윗면의 높이 */
  function floorUnder(px, py, pz) {
    const x = Math.floor((px - ox) / cell), z = Math.floor((pz - oz) / cell);
    if (x < 0 || z < 0 || x >= nx || z >= nz) return 0;
    for (let y = Math.min(ny - 1, Math.floor(py / cell)); y >= 0; y--) if (full(0, (y * nz + z) * nx + x)) return (y + 1) * cell;
    return 0;
  }
  const solidAt = (px, py, pz, open = false) => {
    const x = Math.floor((px - ox) / cell), y = Math.floor(py / cell), z = Math.floor((pz - oz) / cell);
    if (y < 0) return true;
    if (x < 0 || z < 0 || x >= nx || z >= nz || y >= ny) return !open && y >= ny;
    const i = (y * nz + z) * nx + x;
    return !!full(0, i) || (!open && !!full(1, i));
  };
  // 모서리까지 칸보다 촘촘하게 본다.
  const section = [];
  for (const [lo, hi, w] of [[-.036, 0, .085], [0, .13, .098], [.13, .20, .082]]) {
    const n = Math.ceil((hi - lo) / .025), m = Math.ceil(w / .025);
    for (let j = 0; j <= n; j++) for (let i = -m; i <= m; i++) section.push(lo + (hi - lo) * j / n, w * i / m);
  }
  function touches({ p, u, t }, i, open = false) {
    const k = i * 3, a = u[k], b = u[k + 1], c = u[k + 2];
    const x = t[k + 1] * c - t[k + 2] * b, y = t[k + 2] * a - t[k] * c, z = t[k] * b - t[k + 1] * a;
    for (let j = 0; j < section.length; j += 2) {
      const h = section[j], w = section[j + 1];
      if (solidAt(p[k] + a * h + x * w, p[k + 1] + b * h + y * w, p[k + 2] + c * h + z * w, open)) return true;
    }
    return false;
  }
  /** 두 점 사이가 트여 있는지 */
  function sight(a, b, open = false) {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.ceil(d / (cell * .8));
    for (let i = 1; i < n; i++) { const k = i / n; if (solidAt(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, open)) return false; }
    return true;
  }
  /** 설계할 때 위에서 보는 눈(eye)에 p 가 보이는지. cut 은 잘라 놓은 벽(없으면 null) */
  function seen(p, eye, cut) {
    const d = Math.hypot(eye[0] - p[0], eye[1] - p[1], eye[2] - p[2]);
    return first(p, [(eye[0] - p[0]) / d, (eye[1] - p[1]) / d, (eye[2] - p[2]) / d], d, cut, cell) === null;
  }
  /** eye 에서 d 쪽으로 가다 처음 부딪히는 거리(d 의 길이가 단위). 없으면 null */
  function first(eye, d, far, cut, from = .1) {
    const step = cell * .8 / Math.hypot(...d);
    for (let t = from; t < far; t += step) {
      const x = eye[0] + d[0] * t, y = eye[1] + d[1] * t, z = eye[2] + d[2] * t;
      if (y < 0) return null;
      if (y < SKY && solidAt(x, y, z, true) && !(cut && gone(x, y, z, cut))) return t;
    }
    return null;
  }
  return { items: map.items, gates: gatesOf(map, staff), touches, blocked, what, floorUnder, solidAt, sight, seen, first, roomAt, rooms, roof, cell, size: [nx, ny, nz], origin: [ox, oz], plan };
}
