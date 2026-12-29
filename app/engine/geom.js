// 평면도 위의 계산. x 오른쪽, y 아래쪽, 각도는 시계 방향 도.
export const rad = d => d * Math.PI / 180;
export const turn = d => ((d % 360) + 360) % 360;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** 돌린 네모. w 는 좌우 폭, d 는 앞뒤 깊이. */
export function box(x, y, w, d, rot = 0) {
  const a = rad(rot);
  return { x, y, w: w / 2, d: d / 2, c: Math.cos(a), s: Math.sin(a) };
}

export function inside(poly, x, y) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[j];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) hit = !hit;
  }
  return hit;
}

export const spaceAt = (spaces, x, y) => spaces.find(s => inside(s.polygon, x, y)) ?? null;

/** 점에서 여러 모서리 땅까지의 거리와 가장 가까운 점. */
export function toEdge(poly, x, y) {
  let best = { gap: Infinity, x, y };
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length];
    const dx = bx - ax, dy = by - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    const px = ax + dx * t, py = ay + dy * t, gap = Math.hypot(x - px, y - py);
    if (gap < best.gap) best = { gap, x: px, y: py };
  }
  return best;
}

/** 두 네모가 겹치면 a 를 b 밖으로 빼는 가장 짧은 걸음 {x, y}, 겹치지 않으면 null.
 *  b 가 얇은 벽(wall)이면 벽을 따라 미끄러지기보다 벽에서 떨어지는 쪽을 고른다. 벽은 여러 토막이라 그러지 않으면 토막 사이에 걸린다. */
export function overlap(a, b, wall = false) {
  let best = null, least = Infinity;
  const dx = a.x - b.x, dy = a.y - b.y;
  for (const [ux, uy] of [[a.c, a.s], [-a.s, a.c], [b.c, b.s], [-b.s, b.c]]) {
    const reach = q => q.w * Math.abs(q.c * ux + q.s * uy) + q.d * Math.abs(-q.s * ux + q.c * uy);
    const at = dx * ux + dy * uy, deep = reach(a) + reach(b) - Math.abs(at);
    if (deep <= 1e-6) return null;
    const cost = wall ? deep / Math.max(.08, Math.abs(b.w > b.d ? -b.s * ux + b.c * uy : b.c * ux + b.s * uy) ** 3) : deep;
    if (cost < least - 1e-9) { least = cost; const k = at < 0 ? -deep : deep; best = { x: ux * k, y: uy * k }; }
  }
  return best;
}

/** 반지름 r 인 사람이 네모에 닿으면 밀려나는 걸음. 네모 한가운데 갇혔으면 막지 않는다(걸어 나올 수 있게). */
export function pushOut(b, x, y, r) {
  const dx = x - b.x, dy = y - b.y, u = dx * b.c + dy * b.s, v = -dx * b.s + dy * b.c;
  const pu = clamp(u, -b.w, b.w), pv = clamp(v, -b.d, b.d), gu = u - pu, gv = v - pv, gap = Math.hypot(gu, gv);
  if (gap >= r || gap < 1e-6) return null;
  const k = (r - gap) / gap;
  return { x: (gu * b.c - gv * b.s) * k, y: (gu * b.s + gv * b.c) * k };
}

/** 밖에 있던 점이 (x0, y0) 에서 (x1, y1) 로 가면서 네모 속으로 들어가거나 뚫고 지나가는지. */
export function crosses(b, x0, y0, x1, y1) {
  const at = (x, y) => [(x - b.x) * b.c + (y - b.y) * b.s, -(x - b.x) * b.s + (y - b.y) * b.c], p = at(x0, y0), q = at(x1, y1), half = [b.w, b.d];
  if (Math.abs(p[0]) < b.w && Math.abs(p[1]) < b.d) return false;
  let from = 0, to = 1;
  for (const k of [0, 1]) {
    const go = q[k] - p[k];
    if (Math.abs(go) < 1e-9) { if (Math.abs(p[k]) >= half[k]) return false; continue; }
    const [a, z] = [(-half[k] - p[k]) / go, (half[k] - p[k]) / go].sort((m, n) => m - n);
    from = Math.max(from, a); to = Math.min(to, z);
  }
  return from < to - 1e-9;
}

/** 가운데 (cx, cy) 를 축으로 점을 deg 만큼 돌린다. */
export function spin(x, y, cx, cy, deg) {
  const a = rad(deg), c = Math.cos(a), s = Math.sin(a), dx = x - cx, dy = y - cy;
  return [cx + dx * c - dy * s, cy + dx * s + dy * c];
}
