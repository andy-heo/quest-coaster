// 설계할 때의 카메라: 한 손가락(왼쪽 단추)으로 돌리고, 두 손가락(오른쪽 단추)으로 옮기고, 오므리거나 바퀴로 확대한다. 짧게 누르면 고르기.
import * as THREE from 'three';

const { min, max, sin, cos, exp, hypot, abs, tan, PI } = Math, clamp = (v, a, b) => max(a, min(b, v));
const FAR = 26;                                            // 가장 멀리. 폰을 세워도 학원의 긴 쪽이 다 들어온다
export function makeOrbit({ canvas, camera, bounds, on }) {
  const now = { x: 4, y: .6, z: 2, yaw: .9, pitch: .8, far: 5 }, goal = { ...now }, touch = new Map(), keys = new Set();
  let active = false, tapped = false, moved = 0, downAt = 0, pinch = null, still = true, free = null;
  let pace = 8;
  const limit = (g = goal) => { g.pitch = clamp(g.pitch, .06, 1.5); g.far = clamp(g.far, .7, FAR); g.x = clamp(g.x, bounds[0], bounds[2]); g.z = clamp(g.z, bounds[1], bounds[3]); g.y = clamp(g.y, 0, 4); return g; };
  const pan = (dx, dy) => { const k = goal.far * tan(camera.fov * PI / 360) * 2 / canvas.clientHeight, c = cos(goal.yaw), s = sin(goal.yaw), f = 1 / max(.35, sin(goal.pitch)); goal.x -= (s * dx + c * dy * f) * k; goal.z += (c * dx - s * dy * f) * k; };
  const turn = (dx, dy) => { if (free) return free(dx, dy); goal.yaw += dx * .0056; goal.pitch += dy * .0048; };
  const zoom = k => { if (free) return free(0, 0, k); goal.far *= k; };
  canvas.addEventListener('pointerdown', e => {
    if (!active) return;
    canvas.setPointerCapture(e.pointerId); touch.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button });
    if (touch.size === 1) { moved = 0; downAt = e.timeStamp; } else { moved = 99; pinch = null; }
  });
  canvas.addEventListener('pointermove', e => {
    const p = touch.get(e.pointerId);
    if (!p) { if (active && e.pointerType === 'mouse') on.hover?.(e.clientX, e.clientY); return; }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (touch.size === 1) { moved += abs(dx) + abs(dy); if (moved > 7) { p.b === 2 || p.b === 1 || e.shiftKey ? pan(dx, dy) : turn(dx, dy); limit(); on.move(); } }
    else if (touch.size === 2) {
      const [a, b] = [...touch.values()], m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: hypot(a.x - b.x, a.y - b.y) };
      if (pinch) { if (!free) pan(m.x - pinch.x, m.y - pinch.y); zoom(clamp(pinch.d / max(20, m.d), .8, 1.25)); limit(); on.move(); }
      pinch = m;
    }
  });
  const up = e => { const p = touch.get(e.pointerId); if (!p) return; touch.delete(e.pointerId); pinch = null; tapped = e.type === 'pointerup' && active && moved <= 7 && e.timeStamp - downAt < 450 && p.b === 0; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  // 고르기는 손가락 동작의 맨 끝인 click 에서 한다. pointerup 에서 하면 판이 먼저 올라오고, 뒤따른 click 이 그 자리에 새로 온 단추를 누른다
  canvas.addEventListener('click', e => { if (tapped && active) on.tap?.(e.clientX, e.clientY); tapped = false; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('wheel', e => { if (!active) return; e.preventDefault(); zoom(exp(clamp(e.deltaY * (e.deltaMode ? 16 : 1), -120, 120) * .0014)); limit(); on.move(); }, { passive: false });
  addEventListener('keydown', e => { if (active && !free && /^(Arrow|[wasdqe]$)/i.test(e.key) && !e.ctrlKey && !e.metaKey && !e.target.closest?.('input,button,[role=slider],dialog')) { keys.add(e.key.toLowerCase()); on.move(); e.preventDefault(); } });
  addEventListener('keyup', e => keys.delete(e.key.toLowerCase())); addEventListener('blur', () => { keys.clear(); touch.clear(); });
  return {
    now, goal, limit,
    get holding() { return touch.size > 0; },
    /** f(dx, dy, zoom) 를 주면 끄는 것을 거기로 보낸다(타는 동안의 둘러보기). */
    use(v, f = null) { active = v; free = f; if (!v) { touch.clear(); keys.clear(); } },
    /** 점들이 다 보이는 자리. 원근까지 셈해서 화면의 빈 곳(inset 을 뺀 곳)에 꼭 맞춘다. yaw 가 여럿이면 가장 가까이서 볼 수 있는 쪽 */
    frameOf(points, { yaw = goal.yaw, pitch = goal.pitch, room = 1.15, inset = [0, 0, 0, 0] } = {}) {
      const [t, r, b, l] = inset, W = canvas.clientWidth, H = canvas.clientHeight, w = max(60, W - l - r), h = max(60, H - t - b), k = tan(camera.fov * PI / 360) / room, kx = k * w / H, ky = k * h / H;
      const cy = cos(yaw), sy = sin(yaw), cp = cos(pitch), sp = sin(pitch), R = [sy, 0, -cy], U = [-cy * sp, cp, -sy * sp], F = [-cy * cp, -sp, -sy * cp], dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, f0 = 1e9, f1 = -1e9, lo = 1e9, hi = -1e9;
      for (const p of points) {
        const u = dot(p, R), v = dot(p, U), f = dot(p, F);
        x1 = max(x1, u - kx * f); x0 = min(x0, u + kx * f); y1 = max(y1, v - ky * f); y0 = min(y0, v + ky * f); f0 = min(f0, f); f1 = max(f1, f); lo = min(lo, p[1]); hi = max(hi, p[1]);
      }
      const eye = min((x0 - x1) / 2 / kx, (y0 - y1) / 2 / ky), a = (x0 + x1) / 2, c = (y0 + y1) / 2;
      const f = pitch > .3 ? (c * cp - (lo + hi) / 2) / sp : (f0 + f1) / 2, at = i => R[i] * a + U[i] * c + F[i] * f;      // 초점은 점들의 가운데 높이에 둔다
      return { x: at(0), y: at(1), z: at(2), yaw, pitch, far: max(f - eye, .35 / k) };
    },
    fit(points, { now: hop = false, ...how } = {}) { pace = 8; Object.assign(goal, this.frameOf(points, how)); limit(); if (hop) Object.assign(now, goal); on.move(); },
    /** rate: 다가가는 빠르기. 8 이면 0.5초쯤, 4.5 면 1초쯤 */
    to(more, hop = false, rate = 8) { pace = rate; Object.assign(goal, more); limit(); if (hop) Object.assign(now, goal); on.move(); },
    zoom(k) { zoom(k); limit(); on.move(); },
    /** 카메라를 놓는다. 아직 움직이는 중이면 true */
    frame(dt) {
      if (keys.size) { const v = dt * 420, h = k => keys.has(k); pan((h('arrowleft') || h('a') ? v : 0) - (h('arrowright') || h('d') ? v : 0), (h('arrowup') || h('w') ? v : 0) - (h('arrowdown') || h('s') ? v : 0)); if (h('q')) goal.yaw += dt * 1.5; if (h('e')) goal.yaw -= dt * 1.5; limit(); }
      const k = 1 - exp(-dt * (touch.size ? 22 : pace));
      let d = 0;
      for (const n of ['x', 'y', 'z', 'yaw', 'pitch', 'far']) { const v = goal[n] - now[n]; d += abs(v); now[n] += v * k; }
      const c = cos(now.pitch);
      camera.position.set(now.x + cos(now.yaw) * c * now.far, max(.06, now.y + sin(now.pitch) * now.far), now.z + sin(now.yaw) * c * now.far);
      camera.up.set(0, 1, 0); camera.lookAt(now.x, now.y, now.z); camera.updateMatrixWorld();
      still = d < .002;
      return !still || keys.size > 0;
    },
    focus: () => new THREE.Vector3(now.x, now.y, now.z),
  };
}
