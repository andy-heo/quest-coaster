// 설계 의뢰. test 는 달린 결과(m), 코스(track), 설계(d)를 보고 됐는지와 지금 값을 말해 준다.
import { placeOf } from './places.js';

const roomsOf = (c, k) => c.track.parts.filter(q => q.k === k).map(q => { const i = Math.round(q.g.n / 2) * 3, r = c.solid.roomAt(q.g.p[i], q.g.p[i + 2]); return { q, room: r?.id }; });
const at = (c, k, room, by = q => q.a.n ?? 1) => roomsOf(c, k).filter(x => x.room === room).reduce((n, x) => n + by(x.q), 0);
const home = { text: '역까지 돌아오기', test: c => [c.m.done] };
// tip: 이 목표만 못 채웠을 때 결과에서 해 줄 말
const need = (text, value, goal, unit = '', tip = null) => ({ text, tip, test: c => { const v = value(c); return [v >= goal, `${Math.min(v, 999)}/${goal}${unit}`]; } });
const under = (text, value, goal, unit = '', tip = null) => ({ text, tip, test: c => { const v = value(c); return c.track.L > 6 ? [v <= goal, `${v}${unit}`] : [false, '']; } });      // 넘지 말아야 하는 목표는 한도를 글에 적고 지금 값만 보여 준다
const one = v => Math.round(v * 10) / 10;

export const MISSIONS = [
  { id: 'first', name: '첫 완주', place: 'hall', ask: '오르막 하나, 내려오는 레일 하나면 됩니다. 역으로 돌아오게 이어 주세요.', goals: [need('오르막 놓기', c => c.m.count('up'), 1), home] },
  { id: 'under', name: '책상 밑 탐험', place: 'base-camp', ask: '책상이나 의자 밑을 세 번 지나 역까지 돌아와 주세요.', goals: [need('책상이나 의자 밑 지나기', c => c.m.unders.filter(r => r.kind !== 'other').length, 3, '번'), home] },
  { id: 'loops', name: '로비의 두 바퀴', place: 'lobby', ask: '로비에 들어서자마자 보이게, 360도 루프를 두 번 돌려 주세요.', goals: [need('로비에서 360도 루프', c => at(c, 'loop', 'lobby'), 2, '번', '로비 안에 놓은 루프만 셉니다. 도는 횟수를 늘려도 됩니다.'), home] },
  { id: 'splash', name: '04호 물놀이', place: 'room-04', ask: '04호에서 물을 두 번 튀기는 시원한 코스를 만들어 주세요.', goals: [need('04호에서 물보라', c => at(c, 'splash', 'room-04'), 2, '번', '04호 안에 놓은 물보라만 셉니다.'), need('신남', c => c.r.fun, 4), home] },
  { id: 'gentle', name: '순한 열차', place: 'base-camp', ask: '동생도 탈 수 있게, 뒤집지 않고 세게 누르지 않는 코스가 필요합니다.', goals: [need('길이', c => Math.round(c.track.L * 5), 60, 'm', '레일을 더 붙여 길게 만들어 주세요.'), under('뒤집지 않기', c => c.m.flips, 0, '번', '뒤집는 조각을 빼 주세요.'), under('누르는 힘 2.6G까지', c => one(c.m.gmax), 2.6, 'G', '빠른 곳의 커브와 골짜기를 크게 하면 누르는 힘이 줄어듭니다.'), need('신남', c => c.r.fun, 3), home] },
  { id: 'fast', name: '복도 고속열차', place: 'hall', ask: '긴 복도를 시속 90km로 달리게 해 주세요.', goals: [need('최고 속도', c => c.m.kmh, 90, 'km', '급발진의 속도를 높이거나 더 높은 곳에서 떨어져 보세요.'), need('복도를 지나는 레일', c => c.track.parts.some(q => q.k !== 'station' && c.solid.roomAt(q.g.p[0], q.g.p[2])?.id === 'hall') ? 1 : 0, 1), home] },
  { id: 'screw', name: 'BASE CAMP 스크류', place: 'base-camp', ask: 'BASE CAMP에서 스크류로 세 바퀴를 돌게 해 주세요.', goals: [need('BASE CAMP에서 스크류', c => at(c, 'cork', 'base-camp'), 3, '바퀴', 'BASE CAMP 안에 놓은 스크류만 셉니다. 도는 횟수를 늘려도 됩니다.'), need('무서움', c => c.r.fear, 5, '', '더 높은 곳에서 더 빠르게 떨어져 보세요.'), home] },
  { id: 'rooms', name: '문을 지나서', place: 'lobby', ask: '로비에서 출발해 방 세 곳을 지나 돌아오는 코스를 놓아 주세요.', goals: [need('지나는 방', c => c.m.rooms.size, 3, '곳', '문으로 이어진 옆방까지 레일을 놓아 보세요.'), home] },
  { id: 'pure', name: '언덕 하나로', place: 'lobby', ask: '급발진 없이, 체인 오르막 하나의 힘만으로 다섯 번 뒤집어 주세요.', goals: [need('뒤집기', c => c.m.flips, 5, '번', '루프나 스크류의 도는 횟수를 늘려 보세요.'), under('급발진 없이', c => c.m.boosts, 0, '개', '급발진을 빼 주세요.'), under('체인 오르막 1개까지', c => c.m.chains, 1, '개', '체인 오르막은 하나만 남겨 주세요.'), home] },
  { id: 'low', name: '낮게, 더 낮게', place: 'hall', ask: '천장이 낮은 곳에도 놓게, 높이 8m를 넘지 않고 신나는 코스를 만들어 주세요.', goals: [under('높이 8m까지', c => c.m.tall, 8, 'm', '오르막의 높이를 낮춰 주세요.'), need('신남', c => c.r.fun, 5), home] },
].map(m => ({ ...m, st: placeOf(m.place).st }));

/** 목표마다 [됐는지, 지금 값]. c: {m, r, track, d, solid} */
export const judge = (mission, c) => mission.goals.map(g => { const [ok, now] = g.test(c); return { text: g.text, ok: !!ok, now: now ?? '', tip: g.tip }; });
/** 뒤집지 말아야 하는 의뢰인지 */
export const calm = mission => !!mission?.goals.some(g => g.text === '뒤집지 않기');
