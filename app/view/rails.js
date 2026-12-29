// 레일, 받침 기둥, 역, 장식을 그린다. 조각마다 따로 만들어 고친 조각만 다시 만든다. 실제 강철 코스터의 짜임(두 레일, 등뼈 관, 비스듬한 침목, 플랜지 이음)을 따른다.
import * as THREE from 'three';
import { DECOR } from '../core/pieces.js';
import { DEEP, postsOf } from '../core/posts.js';
import { LIFT } from '../core/solid.js';
import { SKIN } from '../engine/coast.js';
import { figure } from './figure.js';
import { BULB, DECK, LENS, Mesher, PAINT, PLASTIC, RUBBER, STEEL, WOOD, ZINC, hex } from './mesher.js';

/** 레일 색: [레일, 등뼈와 침목, 기둥] */
export const RAIL_COLORS = [
  { name: '남색', rail: 0x2438c8, spine: 0x1a2ba6, post: 0xd9dce2 }, { name: '주황', rail: 0xef6414, spine: 0xe2570a, post: 0x4a4f58 }, { name: '초록', rail: 0x178a4f, spine: 0x107a42, post: 0xd8dcd6 },
  { name: '빨강', rail: 0xcc2026, spine: 0xb8161c, post: 0xdcdad6 }, { name: '노랑', rail: 0xf2b41c, spine: 0xe9a80c, post: 0x3c414a }, { name: '하늘', rail: 0x2c9ed8, spine: 0x1f8fc9, post: 0xe2e5e8 },
];
const HALF = .06, TUBE = .0115, SPINE = .0205, MIDNIGHT = 0x23262e, WHITE = 0xeceae4, NAVY = 0x1a2ba6, ORANGE = 0xef6414, YELLOW = 0xf0b41e, RAILING = [.36, .55, 0, SKIN.paint];
const FINE = { low: { rail: 6, spine: 7, every: 3, tie: 4, more: 0 }, mid: { rail: 9, spine: 12, every: 2, tie: 6, more: 1 }, high: { rail: 14, spine: 20, every: 2, tie: 8, more: 2 } };
const FLAT = new Set(['station', 'straight', 'boost', 'brake', 'hold', 'splash']), { PI, sin, cos, max, min, round, abs } = Math;

/** 점 i 의 자리에서 앞 a, 위 b, 오른쪽 c 만큼 떨어진 곳 */
function local(g, i) {
  const k = i * 3, { p, t, u } = g, r = [t[k + 1] * u[k + 2] - t[k + 2] * u[k + 1], t[k + 2] * u[k] - t[k] * u[k + 2], t[k] * u[k + 1] - t[k + 1] * u[k]];
  return (a, b, c) => [p[k] + t[k] * a + u[k] * b + r[0] * c, p[k + 1] + t[k + 1] * a + u[k + 1] * b + r[1] * c, p[k + 2] + t[k + 2] * a + u[k + 2] * b + r[2] * c];
}
export function frameAt(g, i, out = new THREE.Matrix4()) {
  const k = i * 3, { p, t, u } = g;
  return out.set(t[k], u[k], t[k + 1] * u[k + 2] - t[k + 2] * u[k + 1], p[k], t[k + 1], u[k + 1], t[k + 2] * u[k] - t[k] * u[k + 2], p[k + 1], t[k + 2], u[k + 2], t[k] * u[k + 1] - t[k + 1] * u[k], p[k + 2], 0, 0, 0, 1);
}
/** 등뼈의 깊이. 바닥에 닿을 만큼 낮은 레일은 등뼈를 끌어올려 땅에 묻히지 않게 한다. */
const deep = (g, i) => { const y = g.p[i * 3 + 1], up = g.u[i * 3 + 1]; return up > .3 ? min(DEEP, max(.012, (y - SPINE - .006) / up)) : DEEP; };
/** 고리를 놓을 점들. 곧은 조각은 양 끝만 있으면 된다. */
function ringsOf(g, every, flat) { const o = []; if (flat) return [0, g.n]; for (let i = 0; i < g.n; i += every) o.push(i); if (g.n - o[o.length - 1] < every / 2 && o.length > 1) o.pop(); o.push(g.n); return o; }

/** 레일을 따라가는 관. uv 는 [둘레, 길이(m)] 라서 바퀴가 닿는 위와 옆만 닳는다(coast.js 의 rail). */
function tube(m, g, up, right, radius, color, look, sides, rings) {
  const c = hex(color), first = m.count, { p, t, u } = g;
  for (const i of rings) {
    const k = i * 3, h = typeof up === 'function' ? up(i) : up, bx = t[k + 1] * u[k + 2] - t[k + 2] * u[k + 1], by = t[k + 2] * u[k] - t[k] * u[k + 2], bz = t[k] * u[k + 1] - t[k + 1] * u[k];
    const x = p[k] + u[k] * h + bx * right, y = p[k + 1] + u[k + 1] * h + by * right, z = p[k + 2] + u[k + 2] * h + bz * right;
    for (let j = 0; j <= sides; j++) {
      const a = j / sides * 2 * PI, s = sin(a), q = cos(a), nx = u[k] * s + bx * q, ny = u[k + 1] * s + by * q, nz = u[k + 2] * s + bz * q;
      m.vertex(x + nx * radius, y + ny * radius, z + nz * radius, nx, ny, nz, c, look, j / sides, i * g.ds);
    }
  }
  for (let r = 0; r < rings.length - 1; r++) for (let j = 0; j < sides; j++) { const a = first + r * (sides + 1) + j, b = a + sides + 1; m.quad(a, b, b + 1, a + 1); }
}
/** 단면(점 [위, 오른쪽] 들을 이은 선)을 레일을 따라 밀어낸 판. 선이 왼쪽에서 오른쪽으로 가면 위가 겉이다. */
function sweep(m, g, line, color, look, rings, from = 0, to = 0) {
  const c = hex(color), { p, t, u } = g;
  for (let e = 0; e < line.length - 1; e++) {
    const [a0, b0] = line[e], [a1, b1] = line[e + 1], l = Math.hypot(a1 - a0, b1 - b0) || 1, nu = (b1 - b0) / l, nr = -(a1 - a0) / l; let last = null;
    for (const i of rings) {
      const k = i * 3, s = i * g.ds, r = [t[k + 1] * u[k + 2] - t[k + 2] * u[k + 1], t[k + 2] * u[k] - t[k] * u[k + 2], t[k] * u[k + 1] - t[k + 1] * u[k]], off = i === 0 ? from : i === g.n ? -to : 0;
      const id = [[a0, b0], [a1, b1]].map(([a, b]) => m.vertex(...[0, 1, 2].map(j => p[k + j] + u[k + j] * a + r[j] * b + t[k + j] * off), ...[0, 1, 2].map(j => u[k + j] * nu + r[j] * nr), c, look, s, a + b));
      if (last) m.quad(last[0], last[1], id[1], id[0]);
      last = id;
    }
  }
}
/** 볼트로 조인 플랜지 한 쌍 */
function flange(m, f, up, right, r, color, fine, bolts = 8) {
  for (const s of [-1, 1]) m.rod(f(s * .0012, up, right), f(s * .0085, up, right), r, color, PAINT, fine.spine, r, true);
  if (fine.more > 1) for (let i = 0; i < bolts; i++) { const a = (i + .5) / bolts * 2 * PI, y = up + sin(a) * r * .82, z = right + cos(a) * r * .82; m.rod(f(-.0125, y, z), f(.0125, y, z), r * .1, 0xb9bdc4, ZINC, 6, r * .1, true); }
}

/** 조각 하나의 레일. bare 면 장치와 장식 없이(미리 보기) */
export function railMesh(q, { tier = 'mid', color = 0, bare = false } = {}) {
  const g = q.g, m = new Mesher(), { rail, spine } = RAIL_COLORS[color], F = FINE[tier], flat = FLAT.has(q.k), rings = ringsOf(g, F.every, flat), low = i => -deep(g, i);
  for (const s of [-1, 1]) tube(m, g, 0, s * HALF, TUBE, rail, [.4, 0, 0, SKIN.rail], F.rail, rings);
  tube(m, g, low, 0, SPINE, spine, PAINT, F.spine, rings);
  const ties = max(2, round(g.len / .115)), at = (i, n) => min(g.n, round((i + .5) / n * g.n));
  for (let i = 0; i < ties; i++) {
    const k = at(i, ties), f = local(g, k), d = -deep(g, k);
    for (const s of [-1, 1]) {
      m.rod(f(0, d + .006, s * .008), f(0, -.005, s * (HALF - .006)), .0075, spine, PAINT, F.tie, .0062);
      if (F.more) m.rod(f(-.0085, 0, s * HALF), f(.0085, 0, s * HALF), .01, spine, PAINT, F.tie + 2, .01);      // 레일을 감싸 용접한 자리
    }
    if (d < -.03) m.rod(f(0, -.0145, HALF - .008), f(0, -.0145, -HALF + .008), .0052, spine, PAINT, F.tie);
  }
  if (!bare && F.more && q.i >= 0) {                         // 레일을 이어 붙인 자리. 조각의 시작과 긴 조각의 중간
    const n = max(1, round(g.len / 1.5));
    for (let i = 0; i < n; i++) { const k = round(i / n * g.n), f = local(g, k), d = -deep(g, k); if (d < -.05) flange(m, f, d, 0, .0315, spine, F); for (const s of [-1, 1]) for (const e of [-1, 1]) m.rod(f(e * .0009, -.0004, s * HALF), f(e * .007, -.0004, s * HALF), .0128, spine, PAINT, F.rail, .0128, true); }
  }
  if (!bare) gear(m, q, tier, rings);
  return m.build();
}

/** 체인, 급발진, 브레이크처럼 기능이 있는 것과 장식 */
function gear(m, q, tier, rings) {
  const { g, k } = q, F = FINE[tier], M = new THREE.Matrix4();
  const step = (gap, fn) => { const n = max(1, round(g.len / gap)); for (let i = 0; i < n; i++) { const at = min(g.n, round((i + .5) / n * g.n)); m.at(frameAt(g, at, M)); fn(i, n, at); m.at(null); } };
  if (k === 'up' && q.a.chain) {                             // 체인이 다니는 홈통과 롤러 체인
    sweep(m, g, [[-.008, -.017], [-.024, -.017], [-.024, .017], [-.008, .017]], 0x70757d, ZINC, rings); sweep(m, g, [[-.008, .0185], [-.026, .0185], [-.026, -.0185], [-.008, -.0185]], 0x70757d, ZINC, rings);
    if (F.more) step(.024, i => { const w = i % 2 ? .0052 : .0078; for (const s of [-1, 1]) m.box(0, -.0155, s * w, .021, .0088, .0018, i % 2 ? 0x4b4f56 : 0x5e636b, STEEL); m.rod([.012, -.0155, -.0095], [.012, -.0155, .0095], .0032, 0x8d9299, STEEL, 6, .0032, true); });
    else step(.03, i => m.box(0, -.0155, 0, .024, .009, i % 2 ? .011 : .017, 0x565b63, STEEL));
  }
  if (k === 'boost') {                                       // 자석(LSM) 가속기: 검은 고정자와 냉각 핀, 켜진 줄
    for (const s of [-1, 1]) sweep(m, g, s > 0 ? [[.001, .0225], [-.006, .0225]] : [[-.006, -.0225], [.001, -.0225]], 0x59c4ff, [.2, 0, 3.2, SKIN.lens], rings);
    step(.1, i => {
      for (const s of [-1, 1]) {
        m.rbox(0, -.004, s * .031, .086, .026, .013, .0025, 0x23262c, [.45, .2, 0]); m.rbox(0, -.0185, s * .031, .092, .006, .021, .0015, 0xa8adb4, ZINC);
        if (F.more) for (const x of [-.03, -.018, -.006, .006, .018, .03]) m.box(x, -.004, s * .0385, .005, .021, .004, 0xb7bcc2, STEEL);
        if (F.more > 1) for (const x of [-.039, .039]) m.rod([x, -.016, s * .031], [x, -.0128, s * .031], .0032, 0xd4d7db, STEEL, 6, .0032, true);
      }
      m.box(0, -.021, 0, .02, .004, .062, 0x8f949b, ZINC);
    });
  }
  if (k === 'brake') step(.1, i => {                         // 마찰 브레이크: 양쪽에서 무는 집게와 공기 실린더
    for (const s of [-1, 1]) { m.rbox(0, .0005, s * .0165, .078, .021, .0075, .002, 0xb4b9bf, STEEL); m.rbox(0, .0005, s * .0116, .074, .017, .0028, .001, 0x2b2320, RUBBER); m.rod([0, -.0125, s * .022], [0, -.0125, s * .043], .0085, i % 2 ? 0xc0161d : 0xb4b9bf, PAINT, F.more ? 12 : 7, .0085, true); if (F.more) for (const x of [-.026, .026]) { m.rod([x, -.004, s * .02], [x, -.004, s * .032], .0036, 0x7c8188, STEEL, 6, .0036, true); } }
  });
  if (k === 'hold') step(.15, i => {                         // 열차를 붙잡고 밀어 내보내는 구동 바퀴
    for (const s of [-1, 1]) { m.rod([0, -.014, s * .031], [0, .001, s * .031], .021, 0x1b1c1f, RUBBER, F.more ? 20 : 10, .021, true); m.rod([0, -.0145, s * .031], [0, .0018, s * .031], .012, YELLOW, PAINT, F.more ? 14 : 8, .012, true); m.rod([0, -.05, s * .031], [0, -.014, s * .031], .0125, 0x3f6f8f, PAINT, F.more ? 14 : 8, .0125, true); }
  });
  if (k === 'splash') {                                      // 물길: 유리섬유 물통과 쇠테. 물은 따로 그린다
    sweep(m, g, [[-.008, -.118], [-.075, -.108], [-.088, -.09], [-.088, .09], [-.075, .108], [-.008, .118]], 0xbfe3ee, PAINT, rings); sweep(m, g, [[-.004, .128], [-.082, .117], [-.097, .094], [-.097, -.094], [-.082, -.117], [-.004, -.128]], 0x1f8fc9, PAINT, rings);
    for (const s of [-1, 1]) { tube(m, g, -.006, s * .123, .0065, 0xd4d7db, STEEL, F.more ? 8 : 5, rings); }
    step(.25, () => { for (const s of [-1, 1]) m.rbox(0, -.05, s * .1275, .012, .085, .012, .002, 0x1a7fb4, PAINT); m.box(0, -.1, 0, .014, .012, .2, 0x8f949b, ZINC); });
  }
  if (k === 'station') station(m, g, tier);
  if (q.d & DECOR.tunnel) step(.13, i => {                   // 골함석 굴. 틈으로 안이 보인다
    const c = i % 2 ? 0xe4e2dc : NAVY, n = { low: 12, mid: 22, high: 30 }[tier], y = v => LIFT + sin(v) * .176, z = v => cos(v) * .176;
    for (let j = 0; j < n; j++) { const a = (-.12 + 1.24 * j / n) * PI, b = (-.12 + 1.24 * (j + 1) / n) * PI; arc(m, y, z, a, b, .042, c); if (F.more) for (const x of [-.042, .042]) { const e = (b - a) * .12, u = a - e, w = b + e; m.rod([x, y(u) + sin(u) * .004, z(u) + cos(u) * .004], [x, y(w) + sin(w) * .004, z(w) + cos(w) * .004], .0068, 0xc4c8cd, ZINC, 8); } }
  });
  if (q.d & DECOR.rings) step(.5, i => {                     // 빛나는 고리: 쇠테 안쪽에 켜진 줄
    const r = .178, n = { low: 24, mid: 40, high: 72 }[tier], c = [0xff2f55, 0xff9a14, 0x18c86a, 0x1f9dff, 0x9a4bff][i % 5], at = (j, w) => { const a = j / n * 2 * PI; return [0, LIFT + sin(a) * w, cos(a) * w]; };
    for (let j = 0; j < n; j++) { m.rod(at(j - .05, r), at(j + 1.05, r), .0095, 0x2a2d34, PAINT, F.more ? 8 : 5); m.rod(at(j - .05, r - .0085), at(j + 1.05, r - .0085), .0042, c, [.2, 0, 4, SKIN.lens], 5); }
    for (const s of [-1, 1]) m.rod([0, -.03, s * .02], [0, LIFT - .15, s * .098], .006, 0x2a2d34, PAINT, 6);
  });
  if (q.d & DECOR.photo) {
    m.at(frameAt(g, round(g.n / 2), M));
    m.rod([0, -.05, .1], [0, .165, .165], .0065, 0x5b6068, ZINC, 10); m.rbox(0, .19, .165, .066, .046, .052, .006, 0x1d1f24, [.5, 0, 0]); m.rod([-.03, .19, .165], [-.052, .188, .156], .017, 0x15161a, [.35, .4, 0], 16, .019, true); m.rod([-.052, .188, .156], [-.054, .188, .1555], .0145, 0x223a66, [.05, .3, 0], 16, .0145, true); m.rbox(0, .2215, .165, .036, .017, .034, .003, 0xfff8ea, [.2, 0, 1.6, SKIN.lens]); m.rbox(0, .19, .19, .05, .03, .004, .001, YELLOW, PAINT);
    m.at(null);
  }
  if (q.d & (DECOR.confetti | DECOR.flame | DECOR.bubbles)) {
    const c = q.d & DECOR.flame ? 0xc0161d : q.d & DECOR.confetti ? YELLOW : 0x1f8fc9;
    m.at(frameAt(g, round(g.n / 2), M));
    for (const s of [-1, 1]) { m.rod([0, -.045, s * .1], [0, .022, s * .135], .0165, c, PAINT, F.more ? 16 : 8, .0235, true); m.rod([0, .018, s * .1325], [0, .027, s * .1375], .0255, 0xc9ccd1, STEEL, F.more ? 16 : 8, .0255); m.rod([0, .0268, s * .1374], [0, .0274, s * .1378], .0225, 0x0b0b0d, [.9, 0, 0], F.more ? 16 : 8, .0225, true); m.rod([0, -.05, s * .02], [0, -.036, s * .102], .006, 0x5b6068, ZINC, 6); }
    m.at(null);
  }
}
function arc(m, y, z, a, b, half, color) {
  const c = hex(color);
  for (const s of [1, -1]) {
    const v = (x, w, r) => m.vertex(x, y(w) + sin(w) * r, z(w) + cos(w) * r, 0, s * sin(w), s * cos(w), c, PAINT), r = s > 0 ? .008 : 0;
    const p = [v(-half, a, r), v(half, a, r), v(half, b, r), v(-half, b, r)];
    s > 0 ? m.quad(p[0], p[1], p[2], p[3]) : m.quad(p[3], p[2], p[1], p[0]);
    const e = (w, k) => m.vertex(s * half, y(w) + sin(w) * k, z(w) + cos(w) * k, s, 0, 0, c, PAINT), q = [e(a, 0), e(a, .008), e(b, .008), e(b, 0)];      // 앞뒤로 보이는 두께
    s > 0 ? m.quad(q[3], q[2], q[1], q[0]) : m.quad(q[0], q[1], q[2], q[3]);
  }
}

/** 역: 쇠틀 위에 나무 마루를 깐 두 승강장과 금속 지붕 */
function station(m, g, tier) {
  const L = g.len, F = FINE[tier], M = new THREE.Matrix4(), W = 0xe6e4de, wood = [0x9a7148, 0x8d6540, 0xa67c52, 0x946c45];
  m.at(frameAt(g, 0, M));
  for (const s of [-1, 1]) {
    const rows = 4, w = .0272;                               // 마루널. 이음매를 엇갈리게 놓는다
    for (let r = 0; r < rows; r++) { const cuts = F.more ? [.02, ...[.5, 1, 1.5].map(x => x + (r % 2 ? .23 : 0) - .1), L - .02] : [.02, L - .02]; for (let i = 0; i < cuts.length - 1; i++) m.rbox((cuts[i] + cuts[i + 1]) / 2, 0, s * (.1345 + r * w), cuts[i + 1] - cuts[i] - .0022, .011, w - .0022, .0014, wood[(r * 2 + i) % 4], WOOD); }
    m.rbox(L / 2, .0005, s * .1125, L - .04, .012, .0135, .0015, YELLOW, DECK);
    for (const z of [.116, .218]) { m.box(L / 2, -.011, s * z, L - .05, .004, .014, 0x4d525a, PAINT); m.box(L / 2, -.022, s * z, L - .05, .02, .004, 0x4d525a, PAINT); m.box(L / 2, -.033, s * z, L - .05, .004, .014, 0x4d525a, PAINT); }      // H 형강
    const beams = F.more ? 9 : 5; for (let i = 0; i < beams; i++) m.box(.06 + i * (L - .12) / (beams - 1), -.022, s * .167, .006, .02, .1, 0x4d525a, PAINT);
    const n = 9, x = i => .06 + i * (L - .12) / (n - 1);     // 난간
    for (let i = 0; i < n; i++) { m.rod([x(i), -.02, s * .2235], [x(i), .1, s * .2235], .0042, W, RAILING, F.more ? 10 : 5); if (F.more) m.rod([x(i), .004, s * .2235], [x(i), .0075, s * .2235], .0085, W, RAILING, 10, .0085, true); }
    for (const [y, r] of [[.1, .0052], [.062, .0034], [.03, .0034]]) m.rod([.06, y, s * .2235], [L - .06, y, s * .2235], r, y > .09 ? ORANGE : W, RAILING, F.more ? 10 : 5, r, true);
  }
  const posts = [.28, L - .28], N = F.more ? 12 : 6, half = .238, top = .386, eave = .318, roofY = z => eave + (top - eave) * cos(z / half * PI / 2) ** .9;
  for (const x of posts) for (const s of [-1, 1]) { m.rod([x, -.035, s * .206], [x, .325, s * .206], .0085, W, RAILING, F.more ? 14 : 7); m.rod([x, .001, s * .206], [x, .012, s * .206], .016, W, RAILING, F.more ? 14 : 7, .013, true); m.rod([x, .262, s * .206], [x, .345, s * .12], .0055, W, RAILING, F.more ? 10 : 5); }
  for (const x of posts) for (let i = 0; i < N; i++) { const a = -half + i / N * half * 2, b = -half + (i + 1) / N * half * 2; m.rod([x, roofY(a) - .008, a], [x, roofY(b) - .008, b], .0062, W, RAILING, F.more ? 8 : 5); }
  const x0 = .14, x1 = L - .14;                             // 거멀접기 금속 지붕
  for (const f of [1, -1]) for (let i = 0; i < N; i++) {
    const v = (x, k) => { const z = -half + k / N * half * 2, e = 1e-3, d = (roofY(z + e) - roofY(z - e)) / 2 / e; return m.vertex(x, roofY(z) + (f > 0 ? .004 : -.001), z, 0, f, -d * f, hex(f > 0 ? NAVY : 0xf0eee8), f > 0 ? PAINT : PLASTIC); }, p = [v(x0, i), v(x0, i + 1), v(x1, i + 1), v(x1, i)];
    f > 0 ? m.quad(...p) : m.quad(p[3], p[2], p[1], p[0]);
  }
  if (F.more) for (let i = 0; i <= 16; i++) { const x = x0 + (x1 - x0) * i / 16; for (let j = 0; j < N; j++) { const a = -half + j / N * half * 2, b = -half + (j + 1) / N * half * 2; m.rod([x, roofY(a) + .005, a], [x, roofY(b) + .005, b], .0028, NAVY, PAINT, 5); } }
  for (const s of [-1, 1]) { m.rbox(L / 2, eave - .008, s * (half + .003), x1 - x0 + .012, .026, .008, .002, ORANGE, PAINT); m.rod([x0, eave + .008, s * (half + .006)], [x1, eave + .008, s * (half + .006)], .0065, 0xc9ccd1, ZINC, F.more ? 8 : 5, .0065, true); }
  for (const x of [.5, 1, 1.5]) for (const s of [-1, 1]) { m.rbox(x, roofY(.1) - .012, s * .1, .22, .008, .022, .002, 0x3a3e46, PLASTIC); m.rbox(x, roofY(.1) - .0175, s * .1, .21, .004, .016, .001, 0xfff1d6, BULB(2.6)); }      // 지붕 아래 등
  // 운전대: 마루 끝에 선 조작반
  m.rbox(1.7, .045, .186, .05, .085, .034, .004, 0xcfd2d6, PAINT); m.at(M.clone().multiply(new THREE.Matrix4().makeTranslation(1.7, .094, .183).multiply(new THREE.Matrix4().makeRotationX(-.5)))); m.rbox(0, 0, 0, .056, .008, .042, .002, 0x2a2d34, PLASTIC); m.rod([-.015, .003, .004], [-.015, .009, .004], .005, 0x18c86a, LENS(1.6), 10, .005, true); m.rod([0, .003, .004], [0, .009, .004], .005, YELLOW, LENS(1), 10, .005, true); m.rod([.015, .003, .004], [.015, .011, .004], .0065, 0xd01a1a, PLASTIC, 12, .0065, true);
  m.at(null);
}
/** 역에 서 있는 사람들. 밤에는 창백한 인형이 줄지어 선다. */
export function crewMesh(q, { fine = true, night = false } = {}) {
  const m = new Mesher(), M = frameAt(q.g, 0), put = (x, z, turn, i, more) => figure(m, M.clone().multiply(new THREE.Matrix4().makeTranslation(x, .0055, z)).multiply(new THREE.Matrix4().makeRotationY(turn)), i, { body: true, stand: true, fine, ...more });
  if (night) { for (const [x, z, t] of [[.42, .176, PI / 2], [.72, .178, PI / 2 - .25], [1.24, -.176, -PI / 2]]) put(x, z, t, 1, { pale: true, arms: 'hang', mood: 'ghost' }); return m.build(); }
  put(1.64, .165, PI / 2 + .5, 3, { arms: ['hang', 'up'], mood: 'grin' });      // 손을 흔드는 역무원
  for (const [x, z, t, i] of [[.4, -.172, -PI / 2, 5], [.58, -.178, -PI / 2 + .5, 8], [.98, -.17, -PI / 2 - .3, 12]]) put(x, z, t, i, { arms: i === 8 ? 'up' : 'hang', mood: i === 5 ? 'calm' : 'grin' });
  return m.build();
}

/** 물보라 조각의 물 */
export function waterMesh(q) {
  const g = q.g, m = new Mesher();
  for (let i = 0; i <= g.n; i += 2) { if (i + 2 > g.n) i = g.n; const f = local(g, i); for (const s of [-1, 1]) m.vertex(...f(0, -.022, s * .1155), g.u[i * 3], g.u[i * 3 + 1], g.u[i * 3 + 2], [255, 255, 255], [.1, 0, 0]); if (i === g.n) break; }
  for (let k = 0; k + 3 < m.count; k += 2) m.quad(k, k + 1, k + 3, k + 2);
  return m.build();
}

/** 받침 기둥: 볼트로 박은 밑판, 덧댄 삼각판, 긴 기둥의 이음 */
export function postMesh(parts, solid, web, { color = 0, open = false, topOf, tier = 'mid' }) {
  const m = new Mesher(), F = FINE[tier], c = RAIL_COLORS[color].post, spine = RAIL_COLORS[color].spine, n = F.more ? 16 : 8, look = [.42, 0, 0, SKIN.paint];
  const foot = ([x, y, z], r, wide = .036) => {
    m.rbox(x, y + .0045, z, wide * 2, .008, wide * 2, .0015, 0xa9aeb5, ZINC);
    if (F.more) for (const [i, j] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) { m.rod([x + i * wide * .72, y + .008, z + j * wide * .72], [x + i * wide * .72, y + .0135, z + j * wide * .72], .0042, 0xc9ccd1, STEEL, 6, .0042, true); }
    if (F.more > 1) for (let i = 0; i < 4; i++) { m.at(new THREE.Matrix4().makeRotationY(i * PI / 2 + PI / 4).setPosition(x, y + .008, z)); m.slab([[r * .8, 0], [wide * .95, 0], [wide * .95, .004], [r * .9, .036], [r * .8, .036]], .0045, c, look); m.at(null); }
  };
  for (const { a, b: [x, y, z], leg, low, beam, hold } of postsOf(parts, solid, web, { open, topOf })) {
    if (beam) {                                            // 문의 가로보: 끝마다 이음판과 마개, 등뼈에는 안장으로 물린다
      const l = Math.hypot(x - a[0], z - a[2]) || 1, d = [(x - a[0]) / l, 0, (z - a[2]) / l], on = v => a.map((q, j) => q + d[j] * v), solo = Math.hypot(x - hold[0], z - hold[2]) < .05;
      m.rod(on(-.02), on(solo ? l + .012 : l + .02), .0145, c, look, n, .0145, true);
      for (const v of solo ? [-.02] : [-.02, l + .02]) m.rod(on(v - .002), on(v + .002), .0175, c, look, n, .0175, true);
      const h = on((hold[0] - a[0]) * d[0] + (hold[2] - a[2]) * d[2]);
      m.rod([h[0] - d[0] * .02, h[1], h[2] - d[2] * .02], [h[0] + d[0] * .02, h[1], h[2] + d[2] * .02], .0205, spine, PAINT, n, .0205, true); m.rod(h, hold, .0165, spine, PAINT, n);
      continue;
    }
    const long = Math.hypot(x - a[0], y - a[1], z - a[2]);
    if (low) { m.rbox(a[0], a[1] + .004, a[2], .07, .007, .11, .0015, 0xa9aeb5, ZINC); if (y - a[1] > .004) m.rbox(a[0], (a[1] + y + .012) / 2, a[2], .034, y - a[1] + .012, .034, .002, c, look); continue; }      // 바닥에 붙은 레일은 받침판에 바로 올린다
    foot(a, .0145);
    m.rod(a, [x, leg ? y : y - .006, z], .0145, c, look, n);
    if (F.more && long > .9) { const k = .5, p = [0, 1, 2].map(j => a[j] + ([x, y, z][j] - a[j]) * k), d = [0, 1, 2].map(j => ([x, y, z][j] - a[j]) / long); for (const s of [-1, 1]) m.rod(p.map((v, j) => v + d[j] * s * .001), p.map((v, j) => v + d[j] * s * .008), .0235, c, look, n, .0235, true); }
    if (!leg) { m.rod([x, y - .034, z], [x, y - .027, z], .0225, c, look, n, .0225, true); m.rod([x, y - .0262, z], [x, y - .019, z], .0225, spine, PAINT, n, .0225, true); m.rod([x, y - .02, z], [x, y + .004, z], .016, spine, PAINT, n, .0195); }
  }
  for (const q of parts) if (q.k === 'station') {            // 승강장의 다리. 다른 레일이 지나가면 세우지 않는다
    const M = frameAt(q.g, 0), v = new THREE.Vector3(), legs = [];
    for (const s of [-1, 1]) for (const x of [.2, 1, 1.8]) { v.set(x, -.034, s * .2).applyMatrix4(M); const h = solid.floorUnder(v.x, v.y - .02, v.z), base = topOf(v.x, v.z, h); let ok = v.y - base > .04; for (let y = base + .05; ok && y < v.y - .1; y += .1) if (web.hit(v.x, y, v.z, w => w < q.g.len + .3)) ok = false; if (ok) { foot([v.x, base, v.z], .0105, .027); m.rod([v.x, base, v.z], [v.x, v.y, v.z], .0105, 0x4d525a, look, F.more ? 12 : 6); legs.push([s, x, v.x, base, v.y, v.z]); } }
    for (const l of legs) for (const k of legs) if (l[0] === k[0] && abs(k[1] - l[1] - .8) < .01 && l[4] - max(l[3], k[3]) > .35) { const y0 = max(l[3], k[3]) + .12, y1 = l[4] - .05; m.rod([l[2], y0, l[5]], [k[2], y1, k[5]], .004, 0x6c717a, look, 6); m.rod([l[2], y1, l[5]], [k[2], y0, k[5]], .004, 0x6c717a, look, 6); }
  }
  return m.build();
}
export { local };
