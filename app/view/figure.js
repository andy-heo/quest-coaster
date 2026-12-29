// 블록 인형. 실제 블록 인형의 치수(mm)로 만들고 MM 으로 줄인다. 원점은 앉는 면의 가운데(서 있으면 발바닥), +x 앞, +y 위, +z 오른쪽.
import * as THREE from 'three';
import { BLOCK, LENS, hex } from './mesher.js';

export const MM = .00322;
const YELLOW = 0xf6c51f, BLACK = 0x15161c, WHITE = 0xf4f4f2;
const SHIRT = [0xc8201c, 0x0b57b8, 0xf08a1d, 0x1f7f3f, 0xf4f4f2, 0x6b2fa0, 0x1ba3d6, 0x23262e], PANTS = [0x1c3f7c, 0x23262e, 0x6e7378, 0x8a5a34, 0x0b57b8, 0x3a3f46], HAIR = [0x2a1a12, 0x14141a, 0x6b3a1c, 0xc98a34, 0x3b2417, 0x8a2d12];
const PALE = { skin: 0xb4b9ab, shirt: 0x6f7672, pants: 0x3b4144, hair: 0x0e0f13 };      // 색이 바랜 인형
const HEAD = 21.3, R = 5.1;                               // 머리의 아랫면 높이와 반지름
const { sin, cos, PI, max, min, abs } = Math, mix = (a, b, k) => a + (b - a) * k, smooth = (a, b, x) => { const t = max(0, min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** 머리 둘레에 인쇄한 그림. 각도 w(라디안, 0 이 앞)와 머리 아랫면부터의 높이 y 로 적는다. */
function printer(m, y0, look = BLOCK) {
  const at = (w, y, up, c, l) => m.vertex(cos(w) * (R + up), y0 + y, sin(w) * (R + up), cos(w), 0, sin(w), hex(c), l ?? look);
  return {
    oval(w, y, a, b, c, up = .05, l = look, from = 0, to = 2 * PI, n = 16) { const o = at(w, y, up, c, l), ring = []; for (let i = 0; i <= n; i++) { const g = from + (to - from) * i / n; ring.push(at(w + cos(g) * a / R, y + sin(g) * b, up, c, l)); } for (let i = 0; i < n; i++) m.I.push(o, ring[i + 1], ring[i]); },
    line(pts, wide, c, up = .06, l = look) { const id = pts.map((p, i) => { const a = pts[max(0, i - 1)], b = pts[min(pts.length - 1, i + 1)], dx = (b[0] - a[0]) * R, dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, t = wide / 2 * (i === 0 || i === pts.length - 1 ? .45 : 1); return [1, -1].map(s => at(p[0] - dy / d * t * s / R, p[1] + dx / d * t * s, up, c, l)); }); for (let i = 1; i < id.length; i++) { const [a, b] = id[i - 1], [d, e] = id[i]; m.quad(a, d, e, b); } },
  };
}
const arcs = (w, y, a, b, from, to, n = 10) => Array.from({ length: n + 1 }, (_, i) => { const g = from + (to - from) * i / n; return [w + cos(g) * a, y + sin(g) * b]; });

/** 표정: calm 웃음, grin 활짝, scream 비명, worry 겁먹음, ghost 밤의 인형 */
export function face(m, mood, i = 0, y0 = HEAD) {
  const p = printer(m, y0), eye = .37, lash = i % 3 === 1;
  if (mood === 'ghost') {
    for (const s of [-1, 1]) { p.oval(s * .40, 5.3, 1.35, 1.55, 0x08080b); p.oval(s * .39, 5.35, .34, .34, 0xff3b1e, .12, LENS(5)); }
    p.line(arcs(0, 3.9, .86, 2.1, PI * 1.08, PI * 1.92, 16), .5, 0x120c0a);
    for (let k = 0; k < 9; k++) { const g = PI * (1.13 + .74 * k / 8), w = cos(g) * .86, y = 3.9 + sin(g) * 2.1; p.line([[w, y + .62], [w * 1.02, y - .62]], .22, 0x120c0a, .08); }
    p.line([[.12, 8], [.2, 7.2], [.1, 6.7], [.24, 6]], .16, 0x3a3b36, .05); p.line([[-.9, 6.4], [-.8, 5.6], [-.95, 5]], .14, 0x3a3b36, .05);
    return;
  }
  const wide = mood === 'scream', brow = i % 4 === 3 ? 0x5a3a1e : BLACK;
  for (const s of [-1, 1]) {
    if (wide) { p.oval(s * eye, 5.45, 1.12, 1.3, WHITE); p.oval(s * eye, 5.4, .55, .62, BLACK, .09); p.oval(s * eye - .035, 5.65, .2, .2, WHITE, .13); }
    else { p.oval(s * eye, 5.15, .72, .92, BLACK); p.oval(s * eye - .045, 5.45, .24, .26, WHITE, .1); }
    const lift = wide ? 7.25 : mood === 'worry' ? 6.75 : 6.75, tilt = mood === 'worry' || wide ? -.55 : .12;
    p.line([[s * (eye - .2), lift - tilt * .8], [s * eye, lift + .18], [s * (eye + .22), lift + tilt * .6 - .1]], .42, brow);
    if (lash && !wide) p.line([[s * (eye + .13), 5.6], [s * (eye + .24), 6]], .24, BLACK, .07);
  }
  if (wide) { p.oval(0, 2.35, 1.55, 1.6, 0x3a0c10); p.oval(0, 1.55, .95, .6, 0xc8433c, .1); p.line([[-.2, 3.45], [0, 3.6], [.2, 3.45]], .5, WHITE, .11); }
  else if (mood === 'worry') p.line([[-.26, 2.3], [-.14, 2.62], [0, 2.4], [.14, 2.66], [.27, 2.3]], .36, BLACK);
  else if (mood === 'grin') { p.oval(0, 3.15, 1.9, 1.75, 0x3a0c10, .05, BLOCK, PI, 2 * PI); p.line([[-.31, 2.95], [0, 2.95], [.31, 2.95]], .5, WHITE, .1); p.oval(0, 1.75, .8, .3, 0xc8433c, .1); }
  else { p.line(arcs(0, 3.35, .38, 1.15, PI * 1.05, PI * 1.95), .38, BLACK); if (i % 2) p.line([[-.42, 3.3], [-.36, 3.05]], .3, 0xb7801b); }
}

/** 끼우는 머리카락과 모자 */
function hair(m, i, color, y0, seg) {
  const style = i % 7, cap = style === 3, top = y0 + (cap ? 10.7 : 11.3), dome = 5.2, wave = [.035, .02, .03, 0, .045, .10, .03][style];
  const rim = w => { const f = abs(w), front = smooth(1.25, .75, f), back = smooth(1.9, 2.6, f); return y0 + ({ 0: mix(mix(4.4, 1.9, back), 7.1 + sin(w * 5 + 1) * .5, front), 1: mix(mix(.6, -.8, back), 6.9 - w * .5, front), 2: mix(mix(4.6, 2.4, back), 7.2 - abs(w) * .4, front), 3: 6.5, 4: mix(mix(4.2, 2.2, back), 6.9 + w * 1.1, front), 5: mix(mix(3.6, 1.6, back), 7.3, front), 6: mix(mix(3.4, 1.4, back), 7.4 - w * w * 1.4, front) })[style]; };
  const f = (u, v) => {
    const w = (u % 1) * 2 * PI - PI, strand = 1 + wave * sin(w * (style === 5 ? 13 : 17) + v * (style === 5 ? 21 : 5)) * min(1, v * 5), rad = (cap ? 5.75 : 6.05) * strand;
    if (v < .5) { const g = v / .5 * PI / 2; return [cos(w) * rad * sin(g) ** .82, top - dome * (1 - cos(g)), sin(w) * rad * sin(g) ** .82]; }
    if (v < .9) { const k = (v - .5) / .4; return [cos(w) * rad, mix(top - dome, rim(w), k), sin(w) * rad * (1 + (style === 1 ? .06 * k : 0))]; }
    const k = (v - .9) / .1; return [cos(w) * mix(rad, 4.7, k), rim(w) + k * .5, sin(w) * mix(rad, 4.7, k)];      // 안으로 접힌 두께
  };
  m.surf(f, seg, seg > 20 ? 18 : 12, color, BLOCK);
  if (cap) { m.surf((u, v) => { const w = ((u % 1) - .5) * 2.1, k = v, r = 5.6 + sin(PI * u) ** .5 * 5.4 * (k < .5 ? k * 2 : 2 - k * 2); return [cos(w) * r, y0 + 6.55 + (k < .5 ? .75 : .1) - (r - 5.6) * .1, sin(w) * min(r, 7)]; }, 14, 8, color, BLOCK, true); m.ball(0, top + .1, 0, .9, .45, .9, color, BLOCK, 10, 4); }
  if (style === 2) { m.ball(-6.6, y0 + 7.4, 0, 1.6, 1.6, 1.5, 0xc8201c, BLOCK, 10, 6); m.ball(-8, y0 + 4.6, 0, 2, 3.6, 2.1, color, BLOCK, 12, 8); }
  if (style === 6) m.ball(-1.4, top + 1.1, 0, 2.7, 2.2, 2.7, color, BLOCK, 12, 7);
}

/** 집게손. 바를 쥘 수 있게 옆으로 뚫려 있고 모서리가 둥글다. */
function hand(m, x, y, z, toward, skin, n) {
  const open = 1.15, c = hex(skin), W = .5, Z = 1.75, r = .22, K = n > 12 ? 3 : 1, ring = [];      // 두께의 절반, 폭의 절반, 모서리
  for (const [u, v, g0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let k = 0; k <= K; k++) { const g = (g0 + k / K) * PI / 2; ring.push([u * (W - r) + cos(g) * r, v * (Z - r) + sin(g) * r, cos(g), sin(g)]); }
  const N = ring.length, rows = [];
  for (let k = 0; k <= n; k++) { const g = open / 2 + (2 * PI - open) * k / n + toward, a = cos(g), b = sin(g); rows.push(ring.map(([d, e, nr, nz]) => m.vertex(x + a * (2.05 + d), y + b * (2.05 + d), z + e, a * nr, b * nr, nz, c, BLOCK))); }
  for (let k = 0; k < n; k++) for (let i = 0; i < N; i++) { const h = (i + 1) % N; m.quad(rows[k][i], rows[k + 1][i], rows[k + 1][h], rows[k][h]); }
  for (const [k, s] of [[0, -1], [n, 1]]) {                  // 집게의 두 끝
    const g = open / 2 + (2 * PI - open) * k / n + toward, a = cos(g), b = sin(g), t = [-b * s, a * s, 0], o = m.vertex(x + a * 2.05, y + b * 2.05, z, ...t, c, BLOCK), e = ring.map(([d, w]) => m.vertex(x + a * (2.05 + d), y + b * (2.05 + d), z + w, ...t, c, BLOCK));
    for (let i = 0; i < N; i++) { const h = (i + 1) % N; if (s > 0) m.I.push(o, e[h], e[i]); else m.I.push(o, e[i], e[h]); }
  }
}

/** 팔 하나: 어깨 → 팔꿈치 → 손목 → 손 */
function arm(m, s, pose, shirt, skin, seg, lift = 0) {
  const a = [0, 18.7 + lift, s * 6.5], [b, c, to] = { down: [[1.6, 13.6 + lift, s * 8.7], [7.2, 11.9 + lift, s * 7.6], -.25], up: [[-.6, 23.2 + lift, s * 9.1], [1.8, 28.2 + lift, s * 9.4], 1.1], hang: [[-.2, 13.2 + lift, s * 8.9], [2.2, 8.8 + lift, s * 8.6], -1.2], reach: [[4.6, 19.4 + lift, s * 8.4], [10, 21.4 + lift, s * 7.2], .35], cheer: [[12, 20 + lift, s * 10], [25, 26 + lift, s * 9.6], .5] }[pose];
  m.ball(...a, 2.7, 2.75, 2.1, shirt, BLOCK, seg, 8); m.rod(a, b, 2.45, shirt, BLOCK, seg, 2.3); m.ball(...b, 2.3, 2.3, 2.3, shirt, BLOCK, seg, 7); m.rod(b, c, 2.3, shirt, BLOCK, seg, 2.05, true);
  const d = c.map((v, k) => v - b[k]), l = Math.hypot(...d), w = c.map((v, k) => v + d[k] / l * 1.1), h = c.map((v, k) => v + d[k] / l * 3.1);
  m.rod(c, w, 1.45, skin, BLOCK, seg, 1.45); hand(m, h[0], h[1], h[2], Math.atan2(d[1], d[0]) + (pose === 'down' ? -.5 : 0), skin, seg > 20 ? 40 : seg > 10 ? 18 : 9);
}

export const look = (i, pale) => pale ? { ...PALE } : { skin: YELLOW, shirt: SHIRT[i * 5 % 8], pants: PANTS[(i * 7 + 1) % 6], hair: i % 7 === 3 ? SHIRT[(i * 3 + 1) % 8] : HAIR[i * 5 % 6] };

/** 인형을 m 에 더한다. at: 앉는 자리(THREE.Matrix4), parts: 'body' | 'arms' | 'head', pose: 팔, mood: 표정, stand: 서 있는지, only: 한쪽 팔만(-1 왼쪽, 1 오른쪽) */
export function figure(m, at, i, { body = false, head = body,  arms = null, mood = null, stand = false, pale = false, fine = true, near = false, only = 0 } = {}) {      // near: 눈앞에 두고 보는 손과 팔
  const { skin, shirt, pants, hair: wool } = look(i, pale), seg = near ? 30 : fine ? 14 : 9, up = stand ? 7.6 : 0;
  m.at(at.clone().multiply(new THREE.Matrix4().makeScale(MM, MM, MM)));
  m.ao = stand ? (x, y) => mix(.72, 1, smooth(0, 6, y)) : (x, y, z) => mix(.42, 1, smooth(1, 15, y)) * (y > 20 && y < 22 ? .7 : 1);
  if (body) {
    if (stand) { m.rbox(0, 13.6, 0, 7.6, 4.4, 15.8, .5, pants, BLOCK); for (const s of [-1, 1]) { m.rod([0, 11.9, s * .35], [0, 11.9, s * 7.75], 4, pants, BLOCK, fine ? 20 : 12, 4, true); m.rbox(0, 6, s * 4.05, 7.6, 12, 7.3, .45, pants, BLOCK); m.rbox(2.4, 1.6, s * 4.05, 9.6, 3.2, 7.3, .45, pants, BLOCK); } }
    else for (const s of [-1, 1]) { m.rod([0, 4, s * .4], [0, 4, s * 7.8], 4, pants, BLOCK, fine ? 18 : 10, 4, true); m.rbox(6.2, 3.95, s * 4.1, 12.2, 7.7, 7.3, .45, pants, BLOCK); m.rbox(10.9, 5.6, s * 4.1, 2.9, 11, 7.3, .45, 0x2c2f36, BLOCK); }
    const y = 8 + up, thin = ([px, py, pz]) => [px * (1 - .1 * (py - y) / 13), py, pz * (1 - .25 * smooth(0, 1, (py - y) / 13) * .98)];
    m.rbox(0, y + 6.5, 0, 7.9, 13, 15.8, .55, shirt, BLOCK, thin);
    const c = i % 4, X = 4, patch = (y0, y1, z0, z1, col) => { const e = (py, pz) => { const q = thin([X, y + py, pz]); return m.vertex(q[0] + .06, q[1], q[2], 1, .1, 0, hex(col), BLOCK); }; m.quad(e(y0, z1), e(y0, z0), e(y1, z0), e(y1, z1)); };
    if (!pale) {                                             // 가슴의 인쇄: 지퍼, 줄무늬, 번호, 멜빵
      const ink = shirt === WHITE || shirt === 0xf4f4f2 ? 0x0b57b8 : WHITE;
      if (c === 0) { patch(.4, 12.6, -.22, .22, 0xb9bec8); patch(9, 12.7, -2.2, -.3, 0x23262e); patch(9, 12.7, .3, 2.2, 0x23262e); patch(3, 6, -5.4, -2.2, shade(shirt)); patch(3, 6, 2.2, 5.4, shade(shirt)); }
      if (c === 1) for (const h of [2, 5.6, 9.2]) patch(h, h + 1.5, -7, 7, ink);
      if (c === 2) { patch(3.2, 9.4, -2.6, -1.3, ink); patch(3.2, 9.4, 1.3, 2.6, ink); patch(5.6, 6.9, -1.3, 1.3, ink); patch(8.6, 9.9, -2.6, 2.6, ink); }
      if (c === 3) { patch(.4, 12.7, -4.6, -3.1, pants); patch(.4, 12.7, 3.1, 4.6, pants); patch(.4, 5.4, -4.6, 4.6, pants); }
    } else { patch(1, 12.6, -.18, .18, 0x101116); for (const h of [3, 6, 9]) m.ball(4.2, y + h, .9, .3, .45, .45, 0x6f737c, BLOCK, 7, 4); }
    m.lathe(0, y + 12.9, 0, [[3.1, 0], [3.1, .6]], skin, BLOCK, seg);
  }
  if (head) {
    m.lathe(0, HEAD + up, 0, [[2.6, 0], [3.9, .12], [4.75, .6], [R, 1.5], [R, 7.1], [4.78, 7.98], [3.95, 8.46], [2.6, 8.6]], skin, BLOCK, fine ? 26 : 16);
    if (pale) m.lathe(0, HEAD + up + 8.55, 0, [[2.4, 0], [2.4, 1.55], [2.2, 1.75], [0, 1.78]], skin, BLOCK, seg);
    else hair(m, i, wool, HEAD + up, fine ? 34 : 20);
  }
  if (mood) face(m, mood, i, HEAD + up);
  if (arms) for (const s of only ? [only] : [-1, 1]) arm(m, s, Array.isArray(arms) ? arms[s > 0 ? 1 : 0] : arms, shirt, skin, seg, up);
  m.at(null); m.ao = null;
  return m;
}
const shade = c => { const [a, b, d] = hex(c); return [a * .72, b * .72, d * .72].map(Math.round); };
