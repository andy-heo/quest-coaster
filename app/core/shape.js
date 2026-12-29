// 레일 조각의 모양을 만드는 수학. 화면과 상관없는 순수 계산이다.
// 좌표: x 앞, y 위, z 오른쪽(미터, 실제 방 크기). 모든 조각은 원점에서 +x 를 보고 똑바로 선 채 시작한다.
export const DS = .025;                                   // 레일을 나누는 간격(m)
export const HEART = .1;                                  // 레일에서 탄 사람 가슴까지의 높이. 제자리 롤은 이 점을 가운데에 두고 돈다

const { sin, cos, PI, hypot, min, max, abs } = Math;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (t * 6 - 15) + 10);      // 양 끝에서 기울기와 휘는 정도가 0

/** 0 에서 1 로 가되 가운데는 고르게 가는 곡선. q 는 양 끝에서 서서히 바뀌는 몫(0~.5). 양 끝의 1, 2차 미분이 0 이다. */
export function ease(t, q = .3) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  // 속도가 smoothstep 으로 올라가 일정했다가 내려온다. smoothstep 을 0~x 까지 쌓으면 x^3 - x^4/2
  const top = 1 / (1 - q), up = x => { const k = x / q; return q * (k * k * k - k * k * k * k / 2); };
  if (t < q) return top * up(t);
  if (t > 1 - q) return 1 - top * up(1 - t);
  return top * (q / 2 + (t - q));
}

/** 휘는 정도가 0 → 1/R → 0 으로 고르게 바뀌며 모두 total(라디안) 만큼 도는 길. {L, at(s)} */
export function turn(total, R, part = .55) {
  const a = total * R * part, L = total * R + a, k = 1 / R;
  return { L, at(s) {
    if (s <= 0) return 0;
    if (s >= L) return total;
    if (s < a) return k * s * s / (2 * a);
    if (s > L - a) { const r = L - s; return total - k * r * r / (2 * a); }
    return k * (s - a / 2);
  } };
}

/** 촘촘한 점들(자리, 방향, 위)을 같은 간격으로 다시 나눈다. */
function even(P, T, U, M) {
  const S = new Float64Array(M + 1);
  for (let i = 1; i <= M; i++) {
    const a = (i - 1) * 3, b = i * 3, dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2], c = clamp(T[a] * T[b] + T[a + 1] * T[b + 1] + T[a + 2] * T[b + 2], -1, 1), w = Math.acos(c) / 2;
    S[i] = S[i - 1] + hypot(dx, dy, dz) * (w > 1e-6 ? w / sin(w) : 1);
  }
  const L = S[M], n = max(4, Math.round(L / DS)), ds = L / n, p = new Float64Array(n * 3 + 3), t = new Float64Array(n * 3 + 3), u = new Float64Array(n * 3 + 3);
  for (let i = 0, k = 0; i <= n; i++) {
    const s = i === n ? L : i * ds;
    while (k < M - 1 && S[k + 1] < s) k++;
    const h = S[k + 1] - S[k] || 1e-12, x = clamp((s - S[k]) / h, 0, 1), x2 = x * x, x3 = x2 * x, a = k * 3, b = a + 3, o = i * 3;
    let tx = 0, uu = 0, d = 0;
    for (let j = 0; j < 3; j++) {
      p[o + j] = (2 * x3 - 3 * x2 + 1) * P[a + j] + (x3 - 2 * x2 + x) * h * T[a + j] + (3 * x2 - 2 * x3) * P[b + j] + (x3 - x2) * h * T[b + j];
      t[o + j] = T[a + j] + (T[b + j] - T[a + j]) * x;
      u[o + j] = U[a + j] + (U[b + j] - U[a + j]) * x;
      tx += t[o + j] ** 2;
    }
    tx = Math.sqrt(tx);
    for (let j = 0; j < 3; j++) { t[o + j] /= tx; d += t[o + j] * u[o + j]; }
    for (let j = 0; j < 3; j++) { u[o + j] -= t[o + j] * d; uu += u[o + j] ** 2; }
    uu = Math.sqrt(uu);
    for (let j = 0; j < 3; j++) u[o + j] /= uu;
  }
  return seal({ n, ds, len: L, p, t, u });
}

/** 끝의 자리와 보는 방향을 적는다. 모든 조각은 평평하고 똑바로 끝난다. */
function seal(g) {
  const e = g.n * 3;
  g.end = { x: g.p[e], y: g.p[e + 1], z: g.p[e + 2], yaw: Math.atan2(g.t[e + 2], g.t[e]) };
  return g;
}

/** f(u) → [x, y, z, 위x, 위y, 위z], u 는 0~1. */
export function explicit(f, size) {
  const M = max(80, Math.ceil(size / .006)), P = new Float64Array(M * 3 + 3), T = new Float64Array(M * 3 + 3), U = new Float64Array(M * 3 + 3), h = 2e-5;
  for (let i = 0; i <= M; i++) {
    const w = i / M, o = f(w), a = f(w - h), b = f(w + h), x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], l = hypot(x, y, z), k = i * 3;
    P[k] = o[0]; P[k + 1] = o[1]; P[k + 2] = o[2];
    T[k] = x / l; T[k + 1] = y / l; T[k + 2] = z / l;
    const d = (o[3] * x + o[4] * y + o[5] * z) / l, ux = o[3] - T[k] * d, uy = o[4] - T[k + 1] * d, uz = o[5] - T[k + 2] * d, m = hypot(ux, uy, uz);
    U[k] = ux / m; U[k + 1] = uy / m; U[k + 2] = uz / m;
  }
  return even(P, T, U, M);
}

/** 보는 방향(yaw)과 고개(pitch), 기울임(bank)으로 정해지는 길. f(s) → [yaw, pitch, bank] */
export function heading(f, L) {
  const M = max(60, Math.ceil(L / .006)), h = L / M, P = new Float64Array(M * 3 + 3), T = new Float64Array(M * 3 + 3), U = new Float64Array(M * 3 + 3);
  const way = (s, o) => { const [w, q] = f(s); o[0] = cos(q) * cos(w); o[1] = sin(q); o[2] = cos(q) * sin(w); return o; };
  const a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0];
  for (let i = 0; i <= M; i++) {
    const s = i * h, k = i * 3, [w, q, r] = f(s);
    way(s, a);
    T.set(a, k);
    const nx = -sin(q) * cos(w), ny = cos(q), nz = -sin(q) * sin(w), bx = -sin(w), bz = cos(w);      // 기울이기 전의 위쪽, 오른쪽
    U[k] = cos(r) * nx + sin(r) * bx; U[k + 1] = cos(r) * ny; U[k + 2] = cos(r) * nz + sin(r) * bz;
    if (i < M) {
      way(s + h / 2, b); way(s + h, c);
      for (let j = 0; j < 3; j++) P[k + 3 + j] = P[k + j] + h / 6 * (a[j] + 4 * b[j] + c[j]);
    }
  }
  return even(P, T, U, M);
}

/** 몸을 기준으로 고개를 드는 빠르기(pitch)와 옆으로 도는 빠르기(roll)를 적분한다. rate(u) → [pitch, roll] (라디안, u 0~1). 크기 1짜리 촘촘한 점들을 준다. */
export function spinPath(rate, M = 1600) {
  const P = new Float64Array(M * 3 + 3), T = new Float64Array(M * 3 + 3), U = new Float64Array(M * 3 + 3), h = 1 / M;
  let t = [1, 0, 0], u = [0, 1, 0];
  const rot = (v, k, a) => { const c = cos(a), s = sin(a), d = (v[0] * k[0] + v[1] * k[1] + v[2] * k[2]) * (1 - c); return [v[0] * c + (k[1] * v[2] - k[2] * v[1]) * s + k[0] * d, v[1] * c + (k[2] * v[0] - k[0] * v[2]) * s + k[1] * d, v[2] * c + (k[0] * v[1] - k[1] * v[0]) * s + k[2] * d]; };
  for (let i = 0; i <= M; i++) {
    T.set(t, i * 3); U.set(u, i * 3);
    if (i === M) break;
    const [q, r] = rate((i + .5) * h), b = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];      // b 오른쪽
    // 고개: T 가 U 쪽으로(오른쪽 축 둘레로 도는 것). 기울임: U 가 오른쪽으로
    const w = [t[0] * r * h + b[0] * q * h, t[1] * r * h + b[1] * q * h, t[2] * r * h + b[2] * q * h], a = hypot(...w);
    const before = t;
    if (a > 1e-12) { const k = w.map(v => v / a); t = rot(t, k, a); u = rot(u, k, a); }
    for (let j = 0; j < 3; j++) P[i * 3 + 3 + j] = P[i * 3 + j] + (before[j] + t[j]) * h / 2;
  }
  return { P, T, U, M };
}

/** 크기 1짜리 점들을 k 배로 키워 조각으로 만든다. flip 이면 왼쪽과 오른쪽을 바꾼다. */
export function scaled({ P, T, U, M }, k, flip) {
  const z = flip ? -1 : 1, p = P.map((v, i) => v * k * (i % 3 === 2 ? z : 1)), t = z < 0 ? T.map((v, i) => i % 3 === 2 ? -v : v) : T, u = z < 0 ? U.map((v, i) => i % 3 === 2 ? -v : v) : U;
  return even(p, t, u, M);
}

/** 조각을 거꾸로 달린다. 다시 원점에서 +x 를 보며 시작하게 돌려 놓는다. */
export function reversed(g) {
  const { n } = g, p = new Float64Array(n * 3 + 3), t = new Float64Array(n * 3 + 3), u = new Float64Array(n * 3 + 3), e = n * 3, tx = -g.t[e], tz = -g.t[e + 2], l = hypot(tx, tz), c = tx / l, s = tz / l;
  for (let i = 0; i <= n; i++) {
    const a = (n - i) * 3, o = i * 3, put = (d, x, y, z) => { d[o] = x * c + z * s; d[o + 1] = y; d[o + 2] = -x * s + z * c; };
    put(p, g.p[a] - g.p[e], g.p[a + 1] - g.p[e + 1], g.p[a + 2] - g.p[e + 2]);
    put(t, -g.t[a], -g.t[a + 1], -g.t[a + 2]);
    put(u, g.u[a], g.u[a + 1], g.u[a + 2]);
  }
  return seal({ n, ds: g.ds, len: g.len, p, t, u });
}
export { even };
