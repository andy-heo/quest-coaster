// 문짝. 레일이 지나는 문은 가구에 닿기 전까지 열린다. 칸 지도(solid.bin)에는 문짝이 없으므로 시야를 볼 때는 여기 것을 함께 본다.
import { box, overlap } from '../engine/geom.js';

const { hypot, atan2, cos, sin, max, min, PI } = Math;
/** 열고 닫을 수 있는 문짝들 {door, leaf, len, base, sweep, wide}. wide: 가구에 닿지 않고 열리는 몫(0~1) */
export function gatesOf(map, staff) {
  const out = [], furniture = map.items.filter(i => i.solid && i.bottom < 1.75 && i.bottom + i.size[2] > .12).map(i => box(i.center[0], i.center[1], i.size[0], i.size[1], i.rot));
  for (const door of map.doors) for (const leaf of door.leaves ?? []) {
    if (leaf.fixed || !leaf.open_tip || door.main_entrance || door.between.some(s => staff.has(s))) continue;
    const a = [leaf.closed_tip[0] - leaf.hinge[0], leaf.closed_tip[1] - leaf.hinge[1]], b = [leaf.open_tip[0] - leaf.hinge[0], leaf.open_tip[1] - leaf.hinge[1]], len = hypot(...a), base = atan2(a[1], a[0]), sweep = atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]);
    const at = t => { const w = base + sweep * t; return box(leaf.hinge[0] + cos(w) * len / 2, leaf.hinge[1] + sin(w) * len / 2, len, .045, w * 180 / PI); }, near = furniture.filter(f => hypot(f.x - leaf.hinge[0], f.y - leaf.hinge[1]) < len + 2);
    let wide = 1;
    for (let t = .3; t < 1; t += .04) if (near.some(f => overlap(at(t), f))) { wide = max(.3, t - .06); break; }
    out.push({ door, leaf, len, base, sweep, wide });
  }
  return out;
}
/** 이 레일이 놓였을 때 문이 열리는 몫. 레일이 지나지 않는 문은 0 */
export function openOf(g, parts) {
  const [x, z] = g.door.center;
  return parts.some(({ g: { p } }) => { for (let i = 0; i < p.length; i += 9) if (p[i + 1] < g.door.height + .3 && (p[i] - x) ** 2 + (p[i + 2] - z) ** 2 < .36) return true; return false; }) ? g.wide : 0;
}
const stand = (g, t) => { const w = g.base + g.sweep * t, [x, z] = g.leaf.hinge; return { a: [x, z], b: [x + cos(w) * g.len, z + sin(w) * g.len], top: g.door.height, id: g.door.id }; };
/** 이 레일이 놓였을 때 문짝들이 서 있는 자리 [{a, b: 평면의 양 끝, top}] */
export const leavesOf = (gates, parts) => gates.map(g => stand(g, openOf(g, parts)));
/** 두 점 p, q 사이를 문짝이 막는지. 막으면 p 에서 거기까지의 몫(0~1), 아니면 null */
export function leafIn(leaves, p, q) {
  let best = null;
  for (const { a, b, top } of leaves) {
    const dx = q[0] - p[0], dz = q[2] - p[2], ex = b[0] - a[0], ez = b[1] - a[1], det = dx * ez - dz * ex;
    if (Math.abs(det) < 1e-9) continue;
    const t = ((a[0] - p[0]) * ez - (a[1] - p[2]) * ex) / det, u = ((a[0] - p[0]) * dz - (a[1] - p[2]) * dx) / det;
    if (t >= 0 && t <= 1 && u >= -.02 && u <= 1.02 && p[1] + (q[1] - p[1]) * t < top && (best === null || t < best)) best = t;
  }
  return best;
}
/** 점 p 에서 가장 가까운 문짝까지의 거리(평면) */
export const leafGap = (leaves, p) => min(9, ...leaves.filter(l => p[1] < l.top).map(({ a, b }) => { const x = b[0] - a[0], z = b[1] - a[1], k = max(0, min(1, ((p[0] - a[0]) * x + (p[2] - a[1]) * z) / (x * x + z * z))); return hypot(p[0] - a[0] - x * k, p[2] - a[1] - z * k); }));
/** 이 레일이 놓인 학원에서 보는 눈: 벽과 물건에 문짝까지 함께 본다 */
export function viewOf(track, solid) {
  const leaves = leavesOf(solid.gates, track.parts), open = !!track.d.open;
  return { leaves, gap: p => leafGap(leaves, p), leaf: (a, b) => leafIn(leaves, a, b), sight: (a, b) => leafIn(leaves, a, b) === null && solid.sight(a, b, open) };
}
