// 「뒤에서」 볼 때 카메라가 레일 위로 얼마나 떠서 따라가는지. ride.js 가 그대로 쓰고, haunt.js 가 얼굴이 보일 때를 고를 때도 쓴다.
import { GAP } from './physics.js';
import { DECOR } from './pieces.js';

export const LOW = .15;
const { abs, max, min } = Math;
/** 열차의 가운데 칸이 아니라 맨 뒤 칸보다 이만큼(m) 뒤에서 본다 */
export const backOf = cars => (cars - 1) * GAP + .55;
/** 앞이나 뒤로 이어진 레일이 아닌, 머리 위를 지나는 다른 레일이나 역의 승강장이 그 자리에 있는지 */
export function overhead(track, s, p) {
  const { checked, L, closed } = track;
  return !!checked?.web.hit(...p, q => { const d = abs(q - s); return d < 1.6 || !!closed && L - d < 1.6; });
}
/** 레일 위의 자리 o(track.at 의 답)와 그 s 에서 카메라가 떠 있을 높이 */
export function riseOf(track, o, s, solid, open) {
  const part = track.parts?.[o.w], on = h => o.p.map((v, j) => v + o.u[j] * h);
  let h = part && (part.k === 'station' || part.d & (DECOR.tunnel | DECOR.rings)) ? .21 : .36;      // 터널과 역 안에서는 낮게 따라간다
  while (h > LOW && (solid.blocked(...on(h), open, .06) || overhead(track, s, on(h + .08)))) h -= .04;
  while (h > LOW && solid.solidAt(...on(h + .03), open)) h -= .03;
  return max(LOW, min(.36, h));
}
