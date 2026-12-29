// 역을 놓을 수 있는 자리들(cm, 도). 모두 가구와 부딪히지 않는 것을 tests/ 가 확인한다.
export const PLACES = [
  { id: 'hall', name: '복도', st: { x: 645, z: 362, y: 60, yaw: 0 } },
  { id: 'lobby', name: '로비', st: { x: 180, z: 110, y: 150, yaw: 0 } },
  { id: 'base-camp', name: 'BASE CAMP', st: { x: 1170, z: 134, y: 120, yaw: 180 } },
  { id: 'room-04', name: '04호', st: { x: 1545, z: 326, y: 90, yaw: 180 } },
  { id: 'room-03', name: '03호', st: { x: 1560, z: 530, y: 150, yaw: 180 } },
  { id: 'room-02', name: '02호', st: { x: 899, z: 614, y: 120, yaw: 270 } },
];
export const placeOf = id => PLACES.find(p => p.id === id) ?? PLACES[0];
