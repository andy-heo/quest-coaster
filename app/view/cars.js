// 열차의 칸. Blender 로 만든 모양(tools/train/)을 tools/pack_train.py 가 묶은 assets/train.bin 에서 읽고, 재질마다 색과 겉을 입힌다.
import * as THREE from 'three';
import { SKIN } from '../engine/coast.js';

/** 재질 이름 → [색(main, trim 은 고른 열차 색), 거칠기, 금속, 발광, 겉의 종류] */
const LOOK = {
  paintA: ['main', .4, 0, 0, SKIN.paint], paintB: ['trim', .4, 0, 0, SKIN.paint], dark: [0x1d1f24, .55, 0, 0, 0], steel: [0x9a9ea4, .34, .9, 0, 0], chrome: [0xe4e6e8, .1, 1, 0, 0], rubber: [0x1b1c1f, .7, 0, 0, SKIN.rubber], seat: [0x23252b, .5, 0, 0, SKIN.seat],
  lens: [0xfff3dc, .15, 0, 2.4, SKIN.lens], tail: [0xff2414, .2, 0, 1.3, SKIN.lens], wood: [0x8d6238, .75, 0, 0, SKIN.wood], rust: [0x6b4a34, .7, .5, 0, SKIN.rust], white: [0xf3f2ee, .3, 0, 0, SKIN.block], black: [0x08090b, .4, 0, 0, 0], fire: [0xff7a22, .4, 0, 3.4, SKIN.lens],
};
const SETS = new Map();                                   // 'hi' | 'lo' → {looks, cars: Map(이름 → 원래 값)}

/** 게임을 열 때 한 번 받는다. lo 는 폰에서 쓰는 가벼운 모양 */
export async function loadCars(lo = false) {
  const key = lo ? 'lo' : 'hi';
  if (SETS.has(key)) return;
  const url = `./assets/${lo ? 'train-lo' : 'train'}.bin`, get = async u => { const r = await fetch(u); if (!r.ok) throw new Error(`${u} (${r.status})`); return r.arrayBuffer(); };
  let buf = null;
  if (typeof DecompressionStream === 'function') try { const b = await get(`${url}.gz`), h = new Uint8Array(b, 0, 2); buf = h[0] === 31 && h[1] === 139 ? await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b; } catch { /* 누르지 않은 것을 받는다 */ }
  buf ??= await get(url);
  const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), cars = new Map();
  let at = 4 + n;
  const take = (T, count) => { const a = new T(buf, at, count); at += a.byteLength + (-a.byteLength & 3); return a; };
  for (const [name, count, tris] of head.cars) cars.set(name, { count, p: take(Int16Array, count * 3), n: take(Int8Array, count * 3), ao: take(Uint8Array, count), m: take(Uint8Array, count), uv: take(Int16Array, count * 2), i: take(Uint16Array, tris * 3) });
  SETS.set(key, { looks: head.looks, cars });
}

/** 칸 하나를 색을 입혀 만든다. paint: [이름, 주된 색, 둘째 색] */
export function carMesh(name, [, main, trim], lo = false) {
  const set = SETS.get(lo ? 'lo' : 'hi') ?? SETS.values().next().value, s = set.cars.get(name), n = s.count;
  const P = new Float32Array(n * 3), N = new Int8Array(n * 4), C = new Uint8Array(n * 4), L = new Uint8Array(n * 4), U = new Float32Array(n * 2);
  const table = set.looks.map(k => { const [c, rough, metal, glow, skin] = LOOK[k] ?? LOOK.dark, v = c === 'main' ? main : c === 'trim' ? trim : c; return [v >> 16 & 255, v >> 8 & 255, v & 255, rough * 255, metal * 255, Math.min(1, glow / 8) * 255, skin]; });
  for (let i = 0; i < n; i++) {
    const t = table[s.m[i]];
    for (let j = 0; j < 3; j++) { P[i * 3 + j] = s.p[j * n + i] / 65536; N[i * 4 + j] = s.n[j * n + i]; }
    C.set([t[0], t[1], t[2], s.ao[i]], i * 4); L.set([t[3], t[4], t[5], t[6]], i * 4);
    U[i * 2] = s.uv[i] / 4096; U[i * 2 + 1] = s.uv[n + i] / 4096;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setAttribute('color', new THREE.BufferAttribute(C, 4, true)); g.setAttribute('look', new THREE.BufferAttribute(L, 4, true));
  g.setIndex(new THREE.BufferAttribute(s.i, 1));
  return g;
}
