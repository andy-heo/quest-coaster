// 색종이, 불꽃, 물방울, 비눗방울. 네모판 한 묶음을 매 장면 고쳐 그린다.
import * as THREE from 'three';

const MOST = 420, PARTY = [[255, 77, 106], [255, 194, 26], [36, 197, 107], [37, 168, 255], [160, 91, 255], [255, 255, 255]];
export function makeSparks(shade) {
  const geo = new THREE.BufferGeometry(), P = new Float32Array(MOST * 12), C = new Uint8Array(MOST * 16), L = new Uint8Array(MOST * 16), U = new Float32Array(MOST * 8), I = new Uint16Array(MOST * 6), N = new Int8Array(MOST * 16);
  for (let i = 0; i < MOST; i++) { U.set([-1, -1, 1, -1, 1, 1, -1, 1], i * 8); I.set([0, 1, 2, 0, 2, 3].map(v => v + i * 4), i * 6); for (let k = 0; k < 4; k++) N[i * 16 + k * 4 + 1] = 127; }
  const put = (n, a, w, norm) => { const b = new THREE.BufferAttribute(a, w, norm); b.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(n, b); return b; };
  const pos = put('position', P, 3), col = put('color', C, 4, true), look = put('look', L, 4, true);
  put('uv', U, 2); put('normal', N, 4, true);
  geo.setIndex(new THREE.BufferAttribute(I, 1));
  geo.setDrawRange(0, 0);
  const mesh = new THREE.Mesh(geo, shade.spark), live = [], x = new THREE.Vector3(), y = new THREE.Vector3();
  mesh.frustumCulled = false; mesh.renderOrder = 20;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const KIND = {
    confetti: () => ({ life: rnd(1.4, 2.4), g: .9, air: 2.2, size: rnd(.008, .015), c: PARTY[Math.floor(Math.random() * 6)], flip: rnd(4, 11), square: 1, v: rnd(1, 2) }),
    flame: () => ({ life: rnd(.25, .55), g: -1.4, air: 1.5, size: rnd(.02, .045), c: Math.random() < .5 ? [255, 176, 32] : [255, 96, 20], glow: 5, v: rnd(1.3, 2.3) }),
    splash: () => ({ life: rnd(.35, .8), g: 4.4, air: .6, size: rnd(.007, .02), c: [205, 238, 255], glow: .3, v: rnd(.6, 2) }),
    bubbles: () => ({ life: rnd(1.6, 3), g: -.12, air: 1.6, size: rnd(.014, .034), c: [190, 232, 255], ring: 1, glow: .5, v: rnd(.3, .9) }),
    spark: () => ({ life: rnd(.2, .5), g: 3, air: 1, size: rnd(.004, .008), c: [255, 214, 110], glow: 6, v: rnd(.6, 1.6) }),
    puff: () => ({ life: rnd(.5, 1), g: -.2, air: 3, size: rnd(.03, .07), c: [240, 244, 250], v: rnd(.4, 1.1), soft: .5 }),
  };
  return {
    mesh, get count() { return live.length; },
    /** 한 점에서 way 쪽으로 n 개를 뿌린다. */
    burst(kind, at, way, n, spread = .5, drift = [0, 0, 0]) {
      for (let i = 0; i < n && live.length < MOST; i++) {
        const k = KIND[kind](), d = way.map(v => v + rnd(-spread, spread)), l = Math.hypot(...d) || 1;
        live.push({ ...k, p: [...at], d: d.map((v, j) => v / l * k.v + drift[j]), t: 0, a: rnd(0, 6) });
      }
    },
    clear() { live.length = 0; geo.setDrawRange(0, 0); },
    update(dt, camera) {
      x.setFromMatrixColumn(camera.matrixWorld, 0); y.setFromMatrixColumn(camera.matrixWorld, 1);
      let n = 0;
      for (let i = live.length - 1; i >= 0; i--) if ((live[i].t += dt) > live[i].life) live.splice(i, 1);
      for (const s of live) {
        const k = Math.exp(-s.air * dt);
        for (let j = 0; j < 3; j++) { s.d[j] *= k; s.p[j] += s.d[j] * dt; }
        s.d[1] -= s.g * dt;
        if (s.p[1] < .01) { s.p[1] = .01; s.d = [0, 0, 0]; }
        const f = 1 - s.t / s.life, a = Math.min(1, f * 2.5) * (s.soft ?? 1), w = s.size * (s.square ? 1 : .6 + .4 * f + (s.soft ? 1 - f : 0)), q = s.flip ? Math.cos(s.a + s.t * s.flip) : 1, c = Math.cos(s.a), e = Math.sin(s.a);
        for (let v = 0; v < 4; v++) {
          const u = v === 0 || v === 3 ? -w : w, h = (v < 2 ? -w : w) * q, X = s.square ? u * c - h * e : u, Y = s.square ? u * e + h * c : h, o = n * 12 + v * 3, b = n * 16 + v * 4;
          P[o] = s.p[0] + x.x * X + y.x * Y; P[o + 1] = s.p[1] + x.y * X + y.y * Y; P[o + 2] = s.p[2] + x.z * X + y.z * Y;
          C[b] = s.c[0]; C[b + 1] = s.c[1]; C[b + 2] = s.c[2]; C[b + 3] = a * 255;
          L[b] = s.square ? 255 : 0; L[b + 1] = s.ring ? 255 : 0; L[b + 2] = (s.glow ?? 0) / 8 * 255;
        }
        n++;
      }
      geo.setDrawRange(0, n * 6);
      if (n) { pos.needsUpdate = col.needsUpdate = look.needsUpdate = true; }
      return n > 0;
    },
  };
}
