// 이 기기에 저장한다. 사생활 보호 창처럼 저장이 막힌 곳에서도 게임은 그대로 된다.
import { decode, encode } from './core/code.js';

const KEY = 'coaster.v1', MOST = 100;
let mem;
function read() {
  mem = { list: [], done: {}, set: {} };
  const table = v => v && typeof v === 'object' ? v : {};
  try { const v = table(JSON.parse(localStorage.getItem(KEY))); mem = { list: Array.isArray(v.list) ? v.list.filter(x => x && typeof x.id === 'string' && decode(x.code)).slice(0, MOST) : [], done: table(v.done), set: table(v.set) }; } catch { /* 잘못 저장된 것은 버린다 */ }
}
read();
addEventListener('storage', e => { if (e.key === KEY) read(); });      // 다른 창에서 저장한 것을 덮어쓰지 않게
let works = true;
const write = () => { try { localStorage.setItem(KEY, JSON.stringify(mem)); works = true; } catch { works = false; } return works; };

export const store = {
  get works() { return works; },
  MOST,
  list: () => mem.list.map(x => ({ ...x, d: decode(x.code) })).filter(x => x.d),
  /** 저장한다. id 가 있으면 고쳐 쓰고, 없으면 새로 만든다. 저장한 id 를 준다(자리가 없으면 null). */
  save(d, { id = null, score = null, mission = null } = {}) {      // mission: 만들던 의뢰의 이름
    let x = mem.list.find(v => v.id === id);
    if (!x) { if (mem.list.length >= MOST) return null; x = { id: Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36) }; mem.list.unshift(x); }
    Object.assign(x, { code: encode(d), at: Date.now(), score: score ?? undefined, mission: mission ?? undefined });      // 고쳐서 못 달리게 된 코스에 옛 점수를 남기지 않는다
    mem.list.sort((a, b) => b.at - a.at);
    write();
    return x.id;
  },
  remove(id) { const x = mem.list.find(v => v.id === id); mem.list = mem.list.filter(v => v.id !== id); write(); return x; },
  put(x) { mem.list.push(x); mem.list.sort((a, b) => b.at - a.at); write(); },
  done: id => mem.done[id] ?? null,
  finish(id, fun) { const best = Math.max(fun, mem.done[id] ?? 0); mem.done[id] = best; write(); },
  get: (k, d) => mem.set[k] ?? d,
  set(k, v) { mem.set[k] = v; write(); },
};
