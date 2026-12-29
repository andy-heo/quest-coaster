// 열차와 탄 사람. 원점은 레일 가운데, +x 앞, +y 위, +z 오른쪽(칸 하나의 길이 .26m). 칸의 모양은 cars.js, 사람은 figure.js.
import * as THREE from 'three';
import { GAP } from '../core/physics.js';
import { carMesh } from './cars.js';
import { figure } from './figure.js';
import { Mesher } from './mesher.js';

export const KINDS = [{ id: 'racer', name: '레이서' }, { id: 'rocket', name: '로켓' }, { id: 'bug', name: '애벌레' }, { id: 'spin', name: '회전 컵' }, { id: 'cart', name: '광산 수레' }];
export const TRAIN_COLORS = [['주황', 0xe8500a, 0xf2f0ea], ['남색', 0x1a2bb0, 0xf0b41e], ['빨강', 0xc0161d, 0xf2f0ea], ['초록', 0x0f7f46, 0xf0dfa8], ['하늘', 0x1789c4, 0xf2f0ea], ['분홍', 0xe0427f, 0xf2f0ea]];
/** 엉덩이가 닿는 자리 [x, y]. 좌우는 ±SIDE */
const SEAT = { racer: [-.045, .052], rocket: [-.04, .07], bug: [-.04, .066], spin: [-.034, .055], cart: [-.04, .052] }, SIDE = .036;

/** 열차 하나. set(track, s, {yaw, arms}) 로 자리를 정한다. lo 는 폰에서 쓰는 가벼운 모양, guest 는 {car, side} 자리에 앉힐 창백한 손님(밤) */
export function makeTrain(shade, { kind = 0, color = 0, cars = 4 } = {}, { lo = false, guest = null } = {}) {
  const id = KINDS[kind].id, paint = TRAIN_COLORS[color], group = new THREE.Group(), list = [], spin = id === 'spin', q = { p: [0, 0, 0], t: [0, 0, 0], u: [0, 0, 0], k: [0, 0, 0], w: 0 }, points = Array.from({ length: cars }, () => new THREE.Vector3()), [sx, sy] = SEAT[id], fine = !lo;
  const add = (geo, to) => { const o = new THREE.Mesh(geo, shade.toy); o.frustumCulled = false; o.layers.set(2); to.add(o); return o; };
  const crew = (i, more) => { const m = new Mesher(); for (const s of [-1, 1]) { const pale = guest && guest.car === i && guest.side === s, o = more(pale, s); if (o) figure(m, new THREE.Matrix4().makeTranslation(sx, sy, s * SIDE), i * 2 + (s > 0 ? 1 : 0), { fine, pale, ...o }); } return m.build(); };
  for (let i = 0; i < cars; i++) {
    const car = new THREE.Group(), turn = new THREE.Group(), part = i === 0 ? 'front' : i === cars - 1 ? 'rear' : 'mid';
    car.matrixAutoUpdate = false;
    add(carMesh(spin ? 'spin-base' : `${id}-${part}`, paint, lo), car);
    if (spin) add(carMesh('spin-cup', paint, lo), turn);
    add(crew(i, () => ({ body: true, head: false })), turn);
    const down = add(crew(i, pale => ({ head: true, arms: pale ? 'hang' : 'down', mood: pale ? 'ghost' : (i * 3 + 1) % 4 ? 'calm' : 'grin' })), turn), up = add(crew(i, pale => ({ head: true, arms: pale ? 'hang' : 'up', mood: pale ? 'ghost' : 'scream' })), turn);
    up.visible = false;
    const own = i ? [] : [add(crew(0, () => ({ head: false, arms: 'down', near: true })), turn), add(crew(0, (_, s) => ({ head: false, arms: 'cheer', only: s, near: true })), turn)];      // 맨 앞자리에서 볼 때는 제 머리를 빼고 손만 보인다
    for (const o of own) { o.visible = false; o.layers.set(3); }      // 눈앞의 손은 그림자 지도의 칸이 보일 만큼 가까워 그림자를 드리우지 않는다
    car.add(turn);
    group.add(car);
    list.push({ car, turn, down, up, own });
  }
  return {
    group, cars: list, spin, points, id,
    set(track, s, { yaw = 0, arms = false, hideFront = false } = {}) {
      list.forEach((c, i) => {
        track.at(s - i * GAP, q);
        const { p, t, u } = q, r = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
        c.car.matrix.set(t[0], u[0], r[0], p[0], t[1], u[1], r[1], p[1], t[2], u[2], r[2], p[2], 0, 0, 0, 1);
        c.car.matrixWorldNeedsUpdate = true;
        points[i].set(p[0] + u[0] * .08, p[1] + u[1] * .08, p[2] + u[2] * .08);
        const mine = hideFront && i === 0;
        c.turn.rotation.y = spin && !mine ? -yaw * (i % 2 ? .83 : 1) : 0;      // 맨 앞자리에서 볼 때는 제 컵을 세워 둔다. 돌리면 등받이가 앞을 가린다
        c.down.visible = !mine && !arms; c.up.visible = !mine && arms;
        if (c.own.length) { c.own[0].visible = mine && !arms; c.own[1].visible = mine && arms; }
      });
    },
    dispose() { group.traverse(o => o.geometry?.dispose()); group.removeFromParent(); },
  };
}
