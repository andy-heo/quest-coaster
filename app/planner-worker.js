// 몇 초 걸릴 수 있는 계산을 화면과 따로 한다: "역까지 잇기"와, 뒤에 보여 줄 장면 고르기.
import { connectOr } from './core/connect.js';
import { reelOf } from './core/reel.js';
import { makeSolid } from './core/solid.js';
import { nearestOr, roofsOf, throughOr } from './core/under.js';

let ready = null;
onmessage = async e => {
  const { id, d, staff, reel, tall, under, skip } = e.data;
  try {
    ready ??= Promise.all([fetch(new URL('../lite/solid.bin', import.meta.url)).then(r => r.arrayBuffer()), fetch(new URL('../lite/map.json', import.meta.url)).then(r => r.json())]).then(([b, m]) => makeSolid(b, m, new Set(staff)));
    const solid = await ready;
    if (under) {
      const roofs = roofsOf(solid, solid), result = under === true ? nearestOr(d, solid, roofs.filter(r => r.id !== skip)) : throughOr(d, solid, roofs.find(r => r.id === under));
      const { id: roofId, ...rest } = result;
      postMessage({ id, roofId, ...rest });
      return;
    }
    postMessage({ id, ...(reel ? { shots: reelOf(d, solid, { tall }) } : connectOr(d, solid, 9000)) });
  } catch (x) { ready = null; postMessage({ id, fail: String(x) }); }
};
