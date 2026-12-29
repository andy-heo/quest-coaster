// 코스를 짧은 글자로 바꾸고 되돌린다. 주소(#c=…)와 저장에 쓴다. 어떤 글자가 들어와도 고장 나지 않고 null 을 준다.
import { BY_CODE, TYPES } from './pieces.js';
import { LONG, blank } from './track.js';

const VER = 1, ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export const TRAINS = 5, COLORS = 6, RAILS = 6, CARS = [2, 6], NAME = 20;

const sum = b => { let a = 1, c = 0; for (const v of b) { a = (a + v) % 251; c = (c + a) % 251; } return [a, c]; };
const base64 = b => { let s = ''; for (let i = 0; i < b.length; i += 3) { const v = b[i] << 16 | (b[i + 1] ?? 0) << 8 | (b[i + 2] ?? 0), n = Math.min(3, b.length - i) + 1; for (let k = 0; k < n; k++) s += ABC[v >> (18 - 6 * k) & 63]; } return s; };
const bytes = s => { const o = []; for (let i = 0; i < s.length; i += 4) { let v = 0, n = 0; for (let k = 0; k < 4; k++) { const c = i + k < s.length ? ABC.indexOf(s[i + k]) : 0; if (c < 0) return null; if (i + k < s.length) n++; v = v << 6 | c; } for (let k = 0; k < n - 1; k++) o.push(v >> (16 - 8 * k) & 255); } return o; };
export const cleanName = s => String(s ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME);

export function encode(d) {
  const o = [], num = v => { while (v > 127) { o.push(v & 127 | 128); v >>>= 7; } o.push(v); }, sig = v => num(v < 0 ? -v * 2 - 1 : v * 2);
  num(VER);
  sig(d.st.x); sig(d.st.z); num(d.st.y); num((d.st.yaw % 360 + 360) % 360);
  num((d.open ? 1 : 0) | (d.night ? 2 : 0)); num(d.train.kind); num(d.train.color); num(d.train.cars); num(d.rail);
  num(d.pieces.length);
  for (const p of d.pieces) {
    const t = TYPES[p.k];
    num(t.code); num(p.d || 0);
    for (const [k, q] of Object.entries(t.a)) num(Math.round((p.a[k] - q.min) / q.step));
  }
  const name = new TextEncoder().encode(cleanName(d.name));
  num(name.length); o.push(...name);
  o.push(...sum(o));
  return base64(o);
}

export function decode(text) {
  try {
    if (typeof text !== 'string' || text.length < 12 || text.length > 6000 || !/^[\w-]+$/.test(text)) return null;
    const b = bytes(text);
    if (!b || b.length < 8) return null;
    const [x, y] = sum(b.slice(0, -2));
    if (b[b.length - 2] !== x || b[b.length - 1] !== y) return null;
    let i = 0;
    const end = b.length - 2, bad = () => { throw new Error('bad'); };
    const num = () => { let v = 0, k = 0; for (;;) { if (i >= end || k > 28) bad(); const c = b[i++]; v += (c & 127) * 2 ** k; k += 7; if (c < 128) return v; } }, sig = () => { const v = num(); return v & 1 ? -(v + 1) / 2 : v / 2; };
    const upto = (v, a, z) => v < a || v > z ? bad() : v;
    if (num() !== VER) return null;
    const d = blank({ x: upto(sig(), -200, 3000), z: upto(sig(), -200, 2000), y: upto(num(), 5, 400), yaw: upto(num(), 0, 359) });
    const how = upto(num(), 0, 3); d.open = how & 1; d.night = how >> 1;      // 1 천장 열기, 2 불 끄기
    d.train = { kind: upto(num(), 0, TRAINS - 1), color: upto(num(), 0, COLORS - 1), cars: upto(num(), ...CARS) };
    d.rail = upto(num(), 0, RAILS - 1);
    const n = upto(num(), 0, LONG);
    for (let k = 0; k < n; k++) {
      const key = BY_CODE[num()] ?? bad(), p = { k: key, a: {}, d: upto(num(), 0, 63) };
      if (key === 'join' && k !== n - 1) bad();
      for (const [w, q] of Object.entries(TYPES[key].a)) p.a[w] = upto(q.min + num() * q.step, q.min, q.max);
      d.pieces.push(p);
    }
    const len = num();
    if (i + len !== end || len > 80) bad();
    d.name = cleanName(new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(b.slice(i, i + len))));
    return d;
  } catch { return null; }
}
