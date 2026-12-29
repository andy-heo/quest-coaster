// 간단한 도형을 모아 엔진의 재질(shade.toy)이 읽는 꼭짓점으로 만든다. 색은 sRGB 와 구석의 그늘(ao), look 은 [거칠기, 금속, 발광, 겉의 종류(engine/coast.js 의 SKIN)].
import * as THREE from 'three';
import { SKIN } from '../engine/coast.js';

const hex = c => typeof c === 'number' ? [c >> 16 & 255, c >> 8 & 255, c & 255] : c;
export const PLASTIC = [.38, 0, 0], METAL = [.32, .75, 0], MATT = [.8, 0, 0];
export const PAINT = [.42, 0, 0, SKIN.paint], STEEL = [.3, .9, 0], ZINC = [.4, .85, 0, SKIN.zinc], BLOCK = [.34, 0, 0, SKIN.block], RUBBER = [.7, 0, 0, SKIN.rubber], WOOD = [.75, 0, 0, SKIN.wood], RUST = [.7, .5, 0, SKIN.rust], SEAT = [.5, 0, 0, SKIN.seat], DECK = [.86, 0, 0, SKIN.deck], LENS = g => [.2, 0, g, SKIN.lens], BULB = g => [.3, 0, g, SKIN.bulb];      // BULB 는 방의 불과 함께 꺼지고, LENS 는 밤에도 켜져 있다

export class Mesher {
  constructor() { this.P = []; this.N = []; this.C = []; this.L = []; this.U = []; this.I = []; this.m = null; this.ao = null; }
  get count() { return this.P.length / 3; }
  /** 이 뒤에 더하는 도형의 자리(THREE.Matrix4). null 이면 그대로 */
  at(m) { this.m = m; this.nm = m ? new THREE.Matrix3().getNormalMatrix(m) : null; return this; }
  vertex(x, y, z, nx, ny, nz, c, l, u = 0, v = 0, a = 255) {
    if (this.ao) a *= this.ao(x, y, z);
    if (this.m) {
      const e = this.m.elements, n = this.nm.elements;
      [x, y, z] = [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]];
      [nx, ny, nz] = [n[0] * nx + n[3] * ny + n[6] * nz, n[1] * nx + n[4] * ny + n[7] * nz, n[2] * nx + n[5] * ny + n[8] * nz];
    }
    const k = 127 / (Math.hypot(nx, ny, nz) || 1);
    this.P.push(x, y, z); this.N.push(Math.round(nx * k), Math.round(ny * k), Math.round(nz * k), 0);
    this.C.push(c[0], c[1], c[2], a); this.L.push(l[0] * 255, l[1] * 255, Math.min(1, l[2] / 8) * 255, l[3] ?? 0); this.U.push(u, v);
    return this.count - 1;
  }
  quad(a, b, c, d) { this.I.push(a, b, c, a, c, d); }
  /** 상자. 가운데와 크기 */
  box(cx, cy, cz, sx, sy, sz, color, look = PLASTIC) {
    const c = hex(color), x = sx / 2, y = sy / 2, z = sz / 2;
    const face = (n, p) => { const i = p.map(q => this.vertex(cx + q[0], cy + q[1], cz + q[2], ...n, c, look)); this.quad(...i); };
    face([0, 1, 0], [[-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]]); face([0, -1, 0], [[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]]);
    face([0, 0, 1], [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]]); face([0, 0, -1], [[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]]);
    face([1, 0, 0], [[x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z]]); face([-1, 0, 0], [[-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z]]);
    return this;
  }
  /** 모서리를 깎은 상자. 깎은 면은 옆 면의 법선을 이어받아 둥글게 빛난다. warp([x, y, z]) 로 모양을 비튼다. */
  rbox(cx, cy, cz, sx, sy, sz, r, color, look = PLASTIC, warp = null) {
    const c = hex(color), h = [sx / 2, sy / 2, sz / 2], w = Math.min(r, ...h.map(v => v * .98)), at = {};
    const put = (s, k) => { const p = [0, 1, 2].map(j => s[j] * (h[j] - (j === k ? 0 : w))), n = [0, 0, 0]; n[k] = s[k]; const q = [cx + p[0], cy + p[1], cz + p[2]], e = warp ? warp(q) : q; return this.vertex(...e, ...n, c, look, look[3] === SKIN.wood ? (k === 0 ? q[1] : q[0]) + cy * 7.3 + cz * 3.1 : 0, look[3] === SKIN.wood ? (k === 2 ? q[1] : q[2]) + cy * 5.7 : 0); };
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) at[[x, y, z]] = [0, 1, 2].map(k => put([x, y, z], k));
    const tri = (a, b, d) => { const P = this.P, v = i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], [p, q, s] = [v(a), v(b), v(d)], u = q.map((e, j) => e - p[j]), t = s.map((e, j) => e - p[j]), n = [u[1] * t[2] - u[2] * t[1], u[2] * t[0] - u[0] * t[2], u[0] * t[1] - u[1] * t[0]], m = [0, 1, 2].map(j => this.N[a * 4 + j] + this.N[b * 4 + j] + this.N[d * 4 + j]); n[0] * m[0] + n[1] * m[1] + n[2] * m[2] >= 0 ? this.I.push(a, b, d) : this.I.push(a, d, b); };
    const four = (a, b, d, e) => { tri(a, b, d); tri(a, d, e); };
    for (let k = 0; k < 3; k++) { const i = (k + 1) % 3, j = (k + 2) % 3, v = (a, b, e) => { const s = []; s[k] = a; s[i] = b; s[j] = e; return at[s]; }; for (const s of [-1, 1]) four(v(s, -1, -1)[k], v(s, 1, -1)[k], v(s, 1, 1)[k], v(s, -1, 1)[k]); for (const s of [-1, 1]) for (const t of [-1, 1]) four(v(-1, s, t)[i], v(1, s, t)[i], v(1, s, t)[j], v(-1, s, t)[j]); }
    for (const q of Object.values(at)) tri(...q);
    return this;
  }
  /** 매끈한 곡면. f(u, v) 는 0~1 을 자리로 바꾼다. u 는 한 바퀴 돈다. 법선은 이웃한 점에서 잰다. */
  surf(f, nu, nv, color, look = PLASTIC, flip = false) {
    const c = hex(color), first = this.count, e = 1e-3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, p = f(u, v), a = f(u + e, Math.min(.9995, Math.max(.0005, v))), b = f(u - e, Math.min(.9995, Math.max(.0005, v))), d = f(u, Math.min(1, v + e)), g = f(u, Math.max(0, v - e));
      const x = a.map((q, k) => q - b[k]), y = d.map((q, k) => q - g[k]), n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], s = flip ? -1 : 1;
      this.vertex(...p, n[0] * s, n[1] * s || 1e-9, n[2] * s, c, look, u, v);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = first + j * (nu + 1) + i, b = a + nu + 1; flip ? this.quad(a, b, b + 1, a + 1) : this.quad(a, a + 1, b + 1, b); }
    return this;
  }
  /** y 축을 도는 돌림꼴. profile 은 아래에서 위로 [반지름, 높이] */
  lathe(cx, cy, cz, profile, color, look = PLASTIC, seg = 20) {
    const c = hex(color), first = this.count, n = profile.length;
    profile.forEach(([r, y], j) => { const a = profile[Math.max(0, j - 1)], b = profile[Math.min(n - 1, j + 1)], nr = b[1] - a[1], ny = a[0] - b[0]; for (let i = 0; i <= seg; i++) { const g = i / seg * 2 * Math.PI, x = Math.cos(g), z = Math.sin(g); this.vertex(cx + x * r, cy + y, cz + z * r, x * nr, ny, z * nr, c, look); } });
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < seg; i++) { const a = first + j * (seg + 1) + i; this.quad(a, a + seg + 1, a + seg + 2, a + 1); }
    return this;
  }
  /** 두 점을 잇는 둥근 막대. r2 를 주면 끝의 굵기 */
  rod(a, b, r, color, look = PLASTIC, sides = 6, r2 = r, caps = false) {
    const c = hex(color), d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1e-9, t = d.map(v => v / l), s = Math.abs(t[1]) < .9 ? [0, 1, 0] : [1, 0, 0];
    let u = [t[1] * s[2] - t[2] * s[1], t[2] * s[0] - t[0] * s[2], t[0] * s[1] - t[1] * s[0]]; const ul = Math.hypot(...u); u = u.map(v => v / ul);
    const w = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]], first = this.count;
    for (let i = 0; i <= sides; i++) { const g = i / sides * 2 * Math.PI, x = Math.cos(g), y = Math.sin(g), n = [0, 1, 2].map(j => u[j] * x + w[j] * y); this.vertex(...a.map((v, j) => v + n[j] * r), ...n, c, look); this.vertex(...b.map((v, j) => v + n[j] * r2), ...n, c, look); }
    for (let i = 0; i < sides; i++) { const k = first + i * 2; this.quad(k, k + 2, k + 3, k + 1); }
    if (caps) for (const [p, q, n] of [[a, r, t.map(v => -v)], [b, r2, t]]) {
      const o = this.vertex(...p, ...n, c, look);
      for (let i = 0; i <= sides; i++) { const g = i / sides * 2 * Math.PI, x = Math.cos(g) * q, y = Math.sin(g) * q; this.vertex(...p.map((v, j) => v + u[j] * x + w[j] * y), ...n, c, look); }
      for (let i = 1; i <= sides; i++) p === a ? this.I.push(o, o + i + 1, o + i) : this.I.push(o, o + i, o + i + 1);
    }
    return this;
  }
  /** 타원체. 위아래를 자르려면 from, to(-1~1) */
  ball(cx, cy, cz, rx, ry, rz, color, look = PLASTIC, seg = 10, rings = 7, from = -1, to = 1) {
    const c = hex(color), first = this.count;
    for (let j = 0; j <= rings; j++) { const y = from + (to - from) * j / rings, h = Math.sin(y * Math.PI / 2), r = Math.cos(y * Math.PI / 2); for (let i = 0; i <= seg; i++) { const g = i / seg * 2 * Math.PI, x = Math.cos(g) * r, z = Math.sin(g) * r; this.vertex(cx + x * rx, cy + h * ry, cz + z * rz, x / rx, h / ry, z / rz, c, look); } }
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) { const a = first + j * (seg + 1) + i; this.quad(a, a + seg + 1, a + seg + 2, a + 1); }
    return this;
  }
  /** 옆에서 본 꼴(점 [x, y] 들, 시계 반대 방향)을 z 로 밀어낸 덩어리. taper 는 위로 갈수록 좁아지는 정도 */
  slab(points, wide, color, look = PLASTIC, taper = 0) {
    const c = hex(color), top = Math.max(...points.map(p => p[1])), low = Math.min(...points.map(p => p[1])), z = p => wide / 2 * (1 - taper * (p[1] - low) / (top - low || 1)), n = points.length;
    for (let i = 0; i < n; i++) {
      const a = points[i], b = points[(i + 1) % n], nx = b[1] - a[1], ny = a[0] - b[0];
      this.quad(this.vertex(a[0], a[1], z(a), nx, ny, 0, c, look), this.vertex(a[0], a[1], -z(a), nx, ny, 0, c, look), this.vertex(b[0], b[1], -z(b), nx, ny, 0, c, look), this.vertex(b[0], b[1], z(b), nx, ny, 0, c, look));
    }
    for (const s of [1, -1]) {
      const id = points.map(p => this.vertex(p[0], p[1], z(p) * s, 0, taper * .3, s, c, look));
      for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(points.map(p => new THREE.Vector2(...p)), [])) s > 0 ? this.I.push(id[i], id[j], id[k]) : this.I.push(id[i], id[k], id[j]);
    }
    return this;
  }
  build() {
    if (!this.I.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.P), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.N), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.U), 2));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.C), 4, true));
    g.setAttribute('look', new THREE.BufferAttribute(new Uint8Array(this.L.map(Math.round)), 4, true));
    g.setIndex(new THREE.BufferAttribute(this.count < 65536 ? new Uint16Array(this.I) : new Uint32Array(this.I), 1));
    g.computeBoundingSphere();
    return g;
  }
}
export { hex };
