// 레일을 받치는 기둥이 설 자리. 그리는 쪽(view/rails.js)과 카메라가 가려지는지 보는 쪽(reel.js)이 함께 쓴다.
import { LIFT, REACH } from './solid.js';
export const DEEP = .055;                                 // 레일에서 등뼈까지의 깊이(m)

const BEAM = .034;                                        // 등뼈에서 가로보까지의 높이(m). 옆으로 기운 자리에서는 칸의 옆면에 닿지 않게 더 올린다
const HULL = [[LIFT, REACH + .035], [.19, .14], [-.04, .11]];      // [레일에서의 높이, 반지름]: 차체, 든 손, 레일과 등뼈
const GATES = [.22, .27, .33, .42].flatMap(wide => [.34, .28, .44, .56, .7, .86].filter(foot => foot > wide).map(foot => [wide, foot]));      // [어깨, 발] 을 벌리는 폭
/** 아래로 내려 바닥이나 가구 위에 세운다. 다른 레일이 막으면 건너뛴다. [{a: 아래, b: 위, leg: 문의 기둥인지, beam: 문의 가로보인지(hold: 붙드는 등뼈의 자리), low: 바닥에 붙은 받침인지}] */
export function postsOf(parts, solid, web, { open = false, topOf = (x, z, h) => h } = {}) {
  const out = [], clear = (x, y0, y1, z, s) => { for (let y = y0; y < y1; y += .1) if (web.hit(x, y, z, q => Math.abs(q - s) < .45)) return false; return true; };
  // 열차와 탄 사람이 지나가는 자리. 기둥이 여기에 닿으면 탄 사람을 뚫고 지나간다
  let hull = null;
  const swept = (a, b, own = -9) => {                      // own: 이 자리를 받치는 기둥이면 제 레일은 보지 않는다
    if (!hull) { hull = []; for (const { g, s0 } of parts) for (let i = 0; i <= g.n; i += 3) for (const [h, r] of HULL) hull.push([0, 1, 2].map(j => g.p[i * 3 + j] + g.u[i * 3 + j] * h).concat(r, s0 + i * g.ds)); }
    const d = b.map((v, j) => v - a[j]), l = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
    return hull.some(([x, y, z, r, s]) => { if (Math.abs(s - own) < .45) return false; const k = Math.max(0, Math.min(1, ((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / l)); return (a[0] + d[0] * k - x) ** 2 + (a[1] + d[1] * k - y) ** 2 + (a[2] + d[2] * k - z) ** 2 < r * r; });
  };
  // 받침판의 네 귀퉁이가 같은 높이에 놓여야 선다. 턱에 걸치거나 얇은 화면 위에 서지 않는다
  const flat = (x, z, y) => { const h = solid.floorUnder(x, y, z); return [[-1, -1], [-1, 1], [1, -1], [1, 1]].every(([e, f]) => Math.abs(solid.floorUnder(x + e * .036, y, z + f * .036) - h) < .02) && !(h > .9 && /TV|화면/.test(solid.what(x, h - .03, z, open, .05) ?? '')); };
  // 칸 지도에 없는, 매달리거나 얹힌 물건(긴 조명, 장식 줄, 우승컵)
  const loose = solid.items.filter(i => i.solid === false && i.bottom > .3 && Math.max(...i.size) > .15);
  const pokes = (a, b) => loose.some(i => {
    const q = i.rot * Math.PI / 180, c = Math.cos(q), n = Math.sin(q);
    for (let y = Math.max(a[1] + .03, i.bottom); y <= Math.min(b[1], i.bottom + i.size[2]); y += .03) { const k = (y - a[1]) / (b[1] - a[1]), x = a[0] + (b[0] - a[0]) * k - i.center[0], z = a[2] + (b[2] - a[2]) * k - i.center[1]; if (Math.abs(x * c + z * n) < i.size[0] / 2 + .02 && Math.abs(z * c - x * n) < i.size[1] / 2 + .02) return true; }
    return false;
  });
  const dock = parts[0].k === 'station' ? parts[0].g.len : 0, home = p => dock > 0 && web.hit(...p, s => s > dock);      // 역의 승강장과 지붕
  let next = .35, lone = null, held = -9;
  for (const q of parts) {
    const { g } = q, s0 = q.s0;
    for (let i = 0; i <= g.n; i += 2) {
      const s = s0 + i * g.ds;
      if (s < next) continue;
      const k = i * 3, uy = g.u[k + 1], top = [0, 1, 2].map(j => g.p[k + j] - g.u[k + j] * DEEP);
      if (uy > .25) {
        const [x, y, z] = top, h = solid.floorUnder(x, y - .06, z), base = topOf(x, z, h);
        if (y - base < .07) { if (y - base > -.05) out.push({ a: [x, base, z], b: [x, y, z], leg: false, low: true }); next = s + .3; continue; }
        if (!clear(x, base + .16, y - .22, z, s) || swept([x, base, z], [x, y, z], s) || !flat(x, z, y - .06) || pokes([x, base, z], [x, y, z])) { next = s + .1; continue; }
        out.push({ a: [x, base, z], b: [x, y, z], leg: false });
        next = s + (y - base > 1.2 ? .62 : .5);
      } else if (uy < -.8 && g.t[k + 1] ** 2 < .12) {        // 뒤집힌 꼭대기는 열차가 아래에 매달려 지나가므로, 양옆에 기둥을 세우고 등뼈 위로 가로보를 건넌 문으로 붙든다
        const l = Math.hypot(g.t[k], g.t[k + 2]) || 1, r = [g.t[k + 2] / l, -g.t[k] / l], y = top[1] + BEAM + .12 * Math.abs(g.u[k] * r[0] + g.u[k + 2] * r[1]), at = (e, w) => [top[0] + r[0] * e * w, y, top[2] + r[1] * e * w];
        const step = (a, b, v) => a.map((x, j) => x + (b[j] - x) * v);
        /** e 쪽(-1, 1)에 어깨를 side, 발을 foot 만큼 벌려 세운 기둥과 등뼈까지의 가로보 */
        const side = (e, wide, foot) => {
          const b = at(e, wide), f = at(e, foot), a = [f[0], topOf(f[0], f[2], solid.floorUnder(f[0], y - .05, f[2])), f[2]], mid = at(0, 0);
          if (y - a[1] < .3 || !flat(f[0], f[2], y - .05) || !solid.sight([a[0], a[1] + .06, a[2]], b, open) || !solid.sight(b, mid, open) || solid.solidAt(...b, open)) return null;
          for (let v = 0, n = Math.ceil((y - a[1]) / .1); v <= n; v++) if (home(step([a[0], a[1] + .05, a[2]], b, v / n))) return null;
          return swept(a, b) || swept(b, mid, s) || pokes(a, b) ? null : { a, b };
        };
        let gate = null, one = null;
        for (const [wide, foot] of GATES) { const p = side(-1, wide, foot), q = p && side(1, wide, foot); if (q) { gate = [p, q]; break; } }
        if (!gate) { const [p, q] = [-1, 1].map(e => { for (const [wide, foot] of GATES) { const p = side(e, wide, foot); if (p) return p; } return null; }); if (p && q) gate = [p, q]; else one = p ?? q; }
        if (gate) { for (const { a, b } of gate) out.push({ a, b, leg: true }); out.push({ a: gate[0].b, b: gate[1].b, beam: true, hold: top }); lone = null; held = s; next = s + .8; }
        else { if (one && s - held > .8 && (!lone || uy < lone.uy)) lone = { uy, leg: one, end: at(0, 0), top }; next = s + .08; }
        continue;
      }
      if (lone) { out.push({ ...lone.leg, leg: true }, { a: lone.leg.b, b: lone.end, beam: true, hold: lone.top }); lone = null; }      // 한쪽에만 설 자리가 있으면 외팔로 붙든다
    }
  }
  return out;
}
