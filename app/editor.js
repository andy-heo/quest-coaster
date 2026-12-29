// 설계하는 동안의 상태: 지금 코스, 고른 조각, 붙이려는 조각, 되돌리기. 화면(DOM)과 3D 를 모른다.
import { TYPES, tidy, shapeOf, jointLean, tightest } from './core/pieces.js';
import { checkAll, checkShape } from './core/check.js';
import { MOST, after, assemble, build, clone, isClosed, placed, startOf } from './core/track.js';
import { simulate } from './core/physics.js';
import { canJoin } from './core/connect.js';
import { deadEnd, fit, spotOf } from './core/fit.js';

export function makeEditor({ solid, plan, on }) {
  let d = null, sel = null, pend = null, undo = [], redo = [], held = null, job = 0, busy = false, info = null;
  let loose = false;                                      // 이어져 있던 코스를 고치느라 이음 레일을 걷은 상태. 손을 떼면 다시 잇는다
  const opts = () => ({ cars: d.train.cars, spin: d.train.kind === 3 });
  const snap = () => ({ d: clone(d), sel });
  const push = () => { undo.push(snap()); if (undo.length > 120) undo.shift(); redo = []; held = null; };
  const strip = x => { const c = clone(x); while (c.pieces.length && (c.pieces.at(-1).auto || c.pieces.at(-1).k === 'join')) c.pieces.pop(); return c; };
  const say = (what = 'all') => { info = null; on(what); };
  /** 닫힌 코스의 앞쪽을 고쳤을 때: 이음 레일이 그대로 맞으면 두고, 아니면 걷고 다시 찾는다. */
  function mend(was) {
    if (!was) return;
    if (isClosed(d)) {
      const rest = { ...d, pieces: d.pieces.slice(0, -1) }, end = assemble(rest).end, ok = canJoin(end, startOf(d)) && !checkAll(d, solid).bad.size;
      if (ok) return;
    }
    d = strip(d); loose = true;
    api.join({ quiet: true });
  }
  const stop = () => { job++; busy = false; };

  const api = {
    get d() { return d; }, get sel() { return sel; }, get pend() { return pend; }, get busy() { return busy; },
    get closed() { return isClosed(d); }, get canUndo() { return undo.length > 0; }, get canRedo() { return redo.length > 0; },
    load(x, { keep = false } = {}) { stop(); if (keep) push(); else { undo = []; redo = []; } d = clone(x); sel = null; pend = null; held = null; loose = false; say(); },
    /** 지금 코스의 레일과 달린 기록(바뀌기 전까지 다시 쓴다) */
    get info() {
      if (!info) { const track = build(d), check = checkAll(d, solid, track); info = { track, bad: check.bad, sim: check.bad.size ? null : simulate(track, opts()) }; }
      return info;
    },
    undo() { if (pend) return api.cancel(); if (!undo.length) return; stop(); redo.push(snap()); ({ d, sel } = undo.pop()); held = null; loose = false; say('undo'); },
    redo() { if (!redo.length) return; stop(); pend = null; undo.push(snap()); ({ d, sel } = redo.pop()); held = null; loose = false; say('undo'); },

    /** 새 조각을 고른다. 고른 조각이 있으면 그 뒤에 끼우고, 없으면 끝에 붙인다. */
    pick(k, a = {}, id = k) {
      stop();
      const mid = sel !== null && sel < strip(d).pieces.length - 1, base = strip(d), j = sel === null ? base.pieces.length : Math.min(sel + 1, base.pieces.length);
      if (base.pieces.length >= MOST) return { full: true };
      const spot = spotOf(base, j)(solid), f = fit(k, a, spot, solid);
      pend = { k, id, a: f.a, j, spot, mid, base, fits: f.ok, first: f.a };
      if (sel !== null && !mid) sel = null;
      say('pend');
      return api.preview();
    },
    /** 붙이려는 조각의 모습과 판정 */
    preview() {
      if (!pend) return null;
      const { spot, k, a } = pend, g = shapeOf(k, a, jointLean(spot.last, { k, a }), 0), w = placed(g, spot.at), res = checkShape(w, solid, { web: spot.web, s0: spot.L, open: spot.open });
      let weak = false, v = spot.v;
      if (spot.v === null) weak = 'before';
      else { const t = build({ ...spot.pre, pieces: [...spot.pre.pieces, { k, a, d: 0 }] }), sim = simulate(t, opts()); if (sim.end === 'stuck') weak = 'here'; else v = sim.f.v[sim.n - 1]; }
      return { part: { k, a, d: 0, g: w, i: -2, at: spot.at }, res, weak, dead: res.ok && !pend.mid && deadEnd(after(spot.at, g), spot, solid, g.len), v0: spot.v, v, end: after(spot.at, g), base: pend.base, mid: pend.mid, tight: tightest(g) };
    },
    turn(key, value) { if (!pend) return; pend.a = tidy(pend.k, { ...pend.a, [key]: value }); on('pend'); },
    commit() {
      if (!pend) return false;
      const p = api.preview();
      if (!p.res.ok && !pend.mid) return false;
      const was = pend.mid && (isClosed(d) || loose), { k, a, j, base, mid } = pend;
      push();
      d = clone(base);
      d.pieces.splice(j, 0, { k, a: { ...a }, d: 0 });
      pend = null;
      loose = !!was;
      if (mid) { sel = j; if (was) api.join({ quiet: true }); }
      say('add');
      return true;
    },
    cancel() { if (!pend) return; pend = null; say('pend'); },

    select(i) { if (i !== null && (i < -1 || i >= d.pieces.length)) i = null; if (i !== null && d.pieces[i]?.k === 'join') i = null; if (pend) { pend = null; } sel = i; held = null; say('sel'); },
    /** 고른 조각의 값을 바꾼다. 끌어서 이어 바꾸는 동안은 되돌리기 한 번으로 친다. */
    change(key, value) {
      if (sel === null || sel < 0) return;
      const q = d.pieces[sel], a = tidy(q.k, { ...q.a, [key]: value });
      if (a[key] === q.a[key]) return;
      stop();
      if (held !== `${sel}${key}`) { push(); held = `${sel}${key}`; }
      q.a = a; q.auto = 0;
      say('change');
    },
    /** 값을 다 바꿨을 때(손을 뗄 때) */
    settle() { if (held !== null && (isClosed(d) || loose)) { mend(true); say(); } else on('settled'); },
    station(st) { stop(); if (held !== 'st') { push(); held = 'st'; } const was = isClosed(d); Object.assign(d.st, st); if (was) d = clone(d); say('change'); },
    remove(i = sel) {
      if (i === null || i < 0 || i >= d.pieces.length) return;
      stop();
      const was = isClosed(d) || loose, tail = isClosed(d) && i >= strip(d).pieces.length;
      push(); d.pieces.splice(i, 1); pend = null;
      sel = null;
      if (was && !tail) mend(true); else if (was) { d = strip(d); loose = false; }
      say('remove');
    },
    /** 여러 조각을 한꺼번에 끝에 붙인다(되돌리기 한 번) */
    /** 끝에 여러 조각을 한 번에 붙인다. drop 이 있으면 마지막 조각을 그만큼 빼고 붙인다. */
    extend(more, drop = 0) { stop(); push(); d = strip(d); d.pieces.splice(d.pieces.length - drop); d.pieces.push(...more.map(q => ({ ...q, a: { ...q.a }, d: q.d ?? 0 }))); sel = null; pend = null; loose = false; say(); },
    clear() { stop(); if (!d.pieces.length) return; push(); d.pieces = []; sel = null; pend = null; say(); },
    decor(bit, i = sel ?? strip(d).pieces.length - 1) { if (i < 0 || !d.pieces[i]) return null; push(); d.pieces[i].d ^= bit; say('look'); return i; },
    set(more) { push(); Object.assign(d, more); say('look'); },
    train(more) { push(); d.train = { ...d.train, ...more }; say('look'); },
    rename(name) { d.name = name; on('name'); },
    /** 잇는 길 찾기를 그만둔다 */
    halt() { if (busy) { stop(); say('busy'); } },
    /** 역까지 잇기 */
    async join({ quiet = false } = {}) {
      pend = null; sel = quiet ? sel : null;
      const me = ++job, from = strip(d);
      if (!from.pieces.length) return { why: '조각을 하나 이상 붙인 다음 눌러 주세요.' };
      busy = true; on('busy');
      const r = await plan(from);
      if (me !== job) return { stale: true };
      busy = false;
      if (r.pieces) {                                       // 찾는 동안 바꾼 꾸미기와 열차는 그대로 둔다
        if (!quiet) push();
        const now = d.pieces; d = { ...d, pieces: r.pieces.map((p, i) => i < from.pieces.length && now[i] ? { ...p, d: now[i].d } : p) }; loose = false;
      }
      say('joined');
      on('join-end', { ...r, quiet });
      return r;
    },
    MOST, strip, TYPES,
  };
  return api;
}
