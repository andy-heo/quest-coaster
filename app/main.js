// 게임의 흐름: 처음 화면 → 설계 → 타기 → 결과. 계산은 core/, 3D 는 stage.js 와 ride.js, 단추는 ui.js.
import * as THREE from 'three';
import { TIERS, buildWorld } from './engine/world.js';
import { COURSES } from './core/courses.js';
import { photoSpot, reelOf } from './core/reel.js';
import { REELS } from './core/reels.js';
import { DECOR, TYPES } from './core/pieces.js';
import { GAP, KMH, simulate, whyStuck } from './core/physics.js';
import { MISSIONS, calm, judge } from './core/missions.js';
import { PLACES, placeOf } from './core/places.js';
import { blank, build, clone, isClosed } from './core/track.js';
import { checkAll, explain, josa } from './core/check.js';
import { cleanName, decode, encode } from './core/code.js';
import { bridge, fit, spotOf } from './core/fit.js';
import { connectOr } from './core/connect.js';
import { viewOf } from './core/doors.js';
import { makeSolid } from './core/solid.js';
import { measure, score, tip } from './core/score.js';
import { nearestOr, roofsOf, throughOr, undersOf } from './core/under.js';
import { backOf, bestPose, clearPose, coverOf, cutOf, lowOf } from './core/view.js';
import { courseArt } from './art.js';
import { makeEditor } from './editor.js';
import { makeHaunt } from './haunt.js';
import { makeOrbit } from './orbit.js';
import { makeRide } from './ride.js';
import { makeSound } from './sound.js';
import { makeSparks } from './view/sparks.js';
import { makeStage } from './stage.js';
import { makeTrain } from './view/train.js';
import { loadCars } from './view/cars.js';
import { RAIL_COLORS } from './view/rails.js';
import { store } from './store.js';
import { icon } from './icons.js';
import { $, TABS, esc, makeUi } from './ui.js';

const params = new URLSearchParams(location.search), canvas = $('#view'), coarse = matchMedia('(pointer: coarse)');
function pickTier(card) {
  const asked = params.get('tier');
  if (TIERS[asked]) return asked;
  const memory = navigator.deviceMemory || 4, cores = navigator.hardwareConcurrency || 4, small = Math.min(screen.width, screen.height) < 600;
  const built_in = /intel|uhd|iris|radeon\(tm\) graphics|vega|swiftshader|basic render|llvmpipe|mali|adreno|powervr|apple gpu/i.test(card);
  if (coarse.matches && (small || memory <= 4)) return 'low';
  if (coarse.matches || built_in || memory <= 4 || cores <= 4) return 'mid';
  return 'high';
}

const act = (name, el) => ACTS[name]?.(el);
const ui = makeUi(act), sound = makeSound(store.get('sound', true));
ui.sound(sound.on);
let config, world, solid, cars = null;
try {
  config = await (await fetch('./game.config.json')).json();
  const [w, bin] = await Promise.all([buildWorld({ canvas, tier: card => { const t = pickTier(card); cars = loadCars(t === 'low'); cars.catch(() => {}); return t; }, first: ['lobby', 'hall'], onProgress: k => ui.progress(k) }), fetch('./lite/solid.bin').then(r => { if (!r.ok) throw new Error('solid.bin'); return r.arrayBuffer(); })]);
  await cars;
  world = w; world.tone(config.tone);
  solid = makeSolid(bin, world.data, new Set(config.staff));
} catch (e) {
  console.error(e);
  ui.fail(document.createElement('canvas').getContext('webgl2') ? '학원을 불러오지 못했습니다. 다시 열어 주세요.' : '이 브라우저에서는 3D 화면을 열 수 없습니다. 크롬, 엣지, 사파리의 새 버전으로 열어 주세요.');
  throw e;
}

const stage = makeStage(world, solid), camera = new THREE.PerspectiveCamera(50, 1, .02, 60), sparks = makeSparks(world.shade);
sparks.mesh.layers.set(3); world.toys.add(sparks.mesh);
const haunt = makeHaunt({ world, stage, sound, solid });
const st = { mode: 'load', course: 0, night: !!store.get('night', false), roof: null, way: null, unders: [], train: null, ride: null, mission: null, id: null, dirty: false, calm: store.get('calm', matchMedia('(prefers-reduced-motion: reduce)').matches), shared: null, from: 'home', result: null, fold: false };
const orbit = makeOrbit({ canvas, camera, bounds: world.data.bounds, on: { move: () => wake(), tap: (x, y) => tap(x, y) } });

// ---------- 잇기는 따로 계산한다 ----------
let worker = null, jobs = new Map(), jobNo = 0;
/** 찾던 길을 버린다. 오래 걸리는 계산은 멈출 수 없으니 일꾼을 새로 두고, 함께 맡긴 다른 일은 다시 맡긴다. */
function quit() {
  const all = [...jobs.values()];
  if (!worker || !all.some(j => j.ask.join || j.ask.under)) return;
  worker.terminate(); worker = null; jobs.clear();
  for (const j of all) j.ask.join || j.ask.under ? j.done({ stale: true }) : away(j.ask, j.here).then(j.done);
}
function away(ask, here) {
  if (worker === null) {
    try {
      worker = new Worker(new URL('./planner-worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = e => { const j = jobs.get(e.data.id); jobs.delete(e.data.id); j?.done(e.data.fail ? j.here() : e.data); };
      worker.onerror = () => { worker = false; const all = [...jobs.values()]; jobs.clear(); for (const j of all) j.done(j.here()); };
    } catch { worker = false; }
  }
  if (!worker) return new Promise(r => setTimeout(() => r(here()), 30));
  return new Promise(done => { const id = ++jobNo; jobs.set(id, { ask, here, done }); worker.postMessage({ id, ...ask, staff: config.staff }); });
}
const plan = d => { quit(); return away({ d, join: true }, () => connectOr(d, solid, 4000)); };
const editor = makeEditor({ solid, plan, on: (what, r) => changed(what, r) });

// ---------- 화면 크기와 그리기 ----------
let raf = 0, last = 0, until = 0, W = 0, H = 0;
const inset = { t: 0, r: 0, b: 0, l: 0 }, shift = { x: 0, y: 0 };
function measureInset() {
  const box = s => { const r = $(s).getBoundingClientRect(); return r.width ? r : null; }, m = st.mode;
  Object.assign(inset, { t: 0, r: 0, b: 0, l: 0 });
  if (m === 'build') { const p = box('#panel'), t = box('#top'); inset.t = t ? t.bottom : 0; const s = box('#side'); if (s) inset.r = W - s.left; if (p) { if (p.width < W * .6 && p.height > H * .5) inset.r = Math.max(inset.r, W - p.left); else inset.b = H - Math.min(p.top, ...['#go', '#hint'].map(s => box(s)?.top ?? H).filter(y => y > H * .3)); } }
  if (m === 'build' && st.mission) { const q = box('#mission'), by = st.side ?? (H <= 480 ? st.fold ? '' : 'l' : W < 760 && q?.bottom < H * .4 ? 't' : ''); if (q && by) inset[by] = Math.max(inset[by], by === 'l' ? q.right : q.bottom); }      // 의뢰 판이 덮는 자리도 비워 둔다. st.side 는 whole 이 고른다
  if (m === 'home') { const p = box('#home-foot'), t = box('#home header'); if (p) { if (p.left > W * .3) inset.r = W - p.left; else { inset.b = H - p.top; if (W < 760 && t) inset.t = t.bottom * .6; } } }
  if (m === 'result') { const p = box('#result'); if (p) { if (p.width < W * .7) inset.r = W - p.left; else inset.b = H - p.top; } }
}
function layout() {
  W = innerWidth; H = innerHeight;
  camera.aspect = W / H; camera.updateProjectionMatrix();
  world.resize(W, H, devicePixelRatio || 1);
  measureInset(); wake();
  const lie = W > H; if (st.mode === 'build' && st.lie !== undefined && st.lie !== lie && !editor.pend && editor.sel === null) whole(); st.lie = lie;      // 폰을 돌리면 코스가 다시 다 보이게
  if (st.ride?.st.view === 'reel' && st.tall !== tall()) film();
}
addEventListener('resize', layout);
new ResizeObserver(() => { measureInset(); wake(); }).observe($('#dock'));
const wake = (ms = 350) => { until = Math.max(until, performance.now() + ms); if (!raf) { last = 0; raf = requestAnimationFrame(loop); } };
function loop(t) {
  raf = 0;
  if (document.hidden || world.lost) return;
  if (last && t - last < (resting ? 30 : 11)) { raf = requestAnimationFrame(loop); return; }      // 주사율이 높은 화면에서도 초당 60~90장만, 흔들리는 화살표뿐이거나 창이 덮였으면 30장만 그린다
  const dt = last ? Math.min(.1, (t - last) / 1000) : 1 / 60, moving = ['home', 'ride', 'result'].includes(st.mode);
  last = t;
  let more = moving;
  if (st.mode === 'build') { camera.fov !== 50 && (camera.fov = 50, camera.updateProjectionMatrix()); more = orbit.frame(dt) || more; more = outside(dt) || more; }
  else if (st.ride) playing(dt);
  else if (st.mode === 'home') { orbit.goal.yaw += dt * .05; orbit.frame(dt); outside(dt); }
  more = sparks.update(dt, camera) || more;
  const sway = stage.tick(dt, camera);
  more = haunt.tick(dt, { ride: st.ride, train: st.mode === 'build' ? null : st.train, camera, calm: st.calm }) || more;
  const goal = st.mode === 'ride' ? [0, 0] : [(inset.r - inset.l) / 2, (inset.b - inset.t) / 2], k = 1 - Math.exp(-dt * 9);
  shift.x += (goal[0] - shift.x) * k; shift.y += (goal[1] - shift.y) * k;
  if (Math.abs(goal[0] - shift.x) + Math.abs(goal[1] - shift.y) > .5) more = true; else [shift.x, shift.y] = goal;
  if (shift.x || shift.y) camera.setViewOffset(W, H, shift.x, shift.y, W, H); else if (camera.view?.enabled) camera.clearViewOffset();
  world.finish.smear = st.mode === 'ride' && !st.calm && world.tier !== 'low' ? 1 : 0; if (world.finish.smear) world.finish.close = st.ride.st.view === 'front' ? .4 : camera.position.distanceTo(st.train.points[st.train.points.length >> 1]) + .7;      // 밖에서 볼 때는 열차까지 또렷하고 그 뒤만 흐른다
  world.render(camera, dt, moving);
  frames++;
  resting = ui.boxed || !more && sway; more ||= sway;
  if (more || world.busy || performance.now() < until) raf = requestAnimationFrame(loop);
}
let frames = 0, resting = false, dark = 0;
document.addEventListener('visibilitychange', () => { sound.quiet(document.hidden); if (document.hidden) hide(); else wake(); });      // 폰은 다른 앱에 간 사이 탭을 지우기도 하니 숨을 때 바로 저장한다
world.on('lost', () => { ui.toast('그래픽 장치를 다시 준비하고 있습니다.', { time: 6000 }); clearTimeout(dark); dark = setTimeout(() => { if (world.lost) ui.toast('화면을 되찾지 못했습니다. 다시 열어 주세요.', { button: '다시 열기', time: 6e5, on: () => { hide(); location.reload(); } }); }, 5000); });
world.on('back', () => { clearTimeout(dark); ui.quiet(); wake(2000); });
/** 밖에서 내려다볼 때는 천장을 걷고 카메라 쪽 벽을 낮춘다. */
let backs = .25;
/** 벽을 어디부터 다시 세울지. 멀리서 볼 때도 코스의 가장 먼 끝보다 뒤에서 세워, 다 만든 코스를 벽이 가리지 않게 한다. */
function rear(f) {
  const x = Math.cos(f.yaw), z = Math.sin(f.yaw), t = stage.track;
  let v = backOf(f.far);
  if (v < 1 && t) for (let i = 0; i <= t.n; i += 12) v = Math.max(v, (f.x - t.P[i * 3]) * x + (f.z - t.P[i * 3 + 2]) * z + .5);
  return v;
}
function outside(dt) {
  const f = { ...orbit.now, back: backs }, cut = cutOf(solid, camera.position.toArray(), f);
  world.setRoof(!cut && !(st.mode === 'home' ? stage.track.d : editor.d).open);
  world.cutaway(cut ? new THREE.Vector3(f.x, f.y, f.z) : null, camera, lowOf(f.y), backs);
  const want = rear(orbit.goal), gap = want - backs;       // 벽이 앞에서 뒤로 차례로 낮아지고 높아진다
  backs = Math.abs(gap) < .05 ? want : backs + Math.sign(gap) * Math.min(Math.abs(gap), dt * 26);
  return backs !== want;
}


// ---------- 열차 ----------
function trainFor(d) { park(); st.train = makeTrain(world.shade, d.train, { lo: world.tier === 'low', guest: st.mode === 'build' ? null : haunt.guest }); world.cast.cars = st.train.points; world.toys.add(st.train.group); return st.train; }
function park() { st.train?.dispose(); st.train = null; world.cast.cars = null; }
const run = (track, d) => simulate(track, { cars: d.train.cars, spin: d.train.kind === 3 });
function setRide(d, view, hooks = {}) {
  const track = stage.track, sim = run(track, d), train = trainFor(d);
  sparks.clear();
  st.ride = makeRide({ track, sim, train, sparks, solid, camera, hooks, calm: () => st.calm, free: () => [1 - (inset.l + inset.r) / W, 1 - (inset.t + inset.b) / H] });
  st.ride.view(view);
  haunt.fill(track, sim, { ride: st.mode === 'ride', mild: gentle() });
  world.cutaway(null); world.setRoof(!d.open);
  return st.ride;
}

const tall = () => W < H * .9, reels = new Map();
/** 뒤에서 돌아갈 장면들. 완성 코스는 미리 골라 두었고(core/reels.js), 다른 코스는 따로 계산하는 동안 옆에서 본다. */
async function film() {
  const r = st.ride, d = st.mode === 'home' ? courses()[st.course].d : st.riding, high = st.tall = tall(), k = encode({ ...d, name: '' }) + high, done = REELS[list.find(c => c.d === d || lit(c.d) === d)?.id]?.[high ? 'tall' : 'wide'];
  if (done) return r.reel(done);
  if (!reels.has(k)) { if (reels.size > 30) reels.clear(); reels.set(k, away({ d, reel: true, tall: high }, () => ({ shots: reelOf(d, solid, { tall: high }) }))); }
  const { shots } = await reels.get(k);
  if (st.ride === r && ['home', 'result'].includes(st.mode)) r.reel(shots);
}

// ---------- 처음 화면 ----------
const list = COURSES.map(c => ({ ...c, d: { ...decode(c.code), name: c.name } })), arts = new Map();
const art = (d, size) => { const k = encode(d) + (size?.w ?? ''); if (!arts.has(k)) arts.set(k, courseArt(build(d), { color: `#${RAIL_COLORS[d.rail].spine.toString(16).padStart(6, '0')}`, ...size })); return arts.get(k); };
const courses = () => (st.shared ? [{ id: 'shared', name: st.shared.name || '받은 코스', line: '친구가 보낸 코스', d: st.shared }, ...list] : list).map(c => ({ ...c, d: lit(c.d) }));
// ---------- 불 끄기 ----------
const twins = new WeakMap();
/** 처음 화면에서 고른 밝기로 보는 코스. 같은 코스에는 늘 같은 것을 준다. */
const lit = d => { if (!!d.night === st.night) return d; if (!twins.has(d)) twins.set(d, { ...d, night: d.night ? 0 : 1 }); return twins.get(d); };
const gentle = () => st.calm || store.get('scare') !== 'full';      // 갑자기 튀어나오는 장면을 뺀다. 고르기 전에는 나오지 않는다
/** 불 꺼진 학원에 처음 들어갈 때 무엇이 나오는지 알리고 고르게 한다. 다 고르면 then 을 한다. */
let willing = null;
function warn(then, go = '불 끄기', less = '덜 무섭게 끄기') {
  willing = then;
  ui.open('불 꺼진 학원', `<div class="share"><p>전조등 하나만 켜고 어두운 학원을 달립니다. 깜짝 놀라는 장면과 큰 소리가 나옵니다.</p><div class="row"><button type="button" class="btn main" data-act="scare" data-id="full" data-icon="moon"><span>${go}</span></button><button type="button" class="btn" data-act="scare" data-id="mild"><span>${less}</span></button></div></div>`);
}
/** 지금 화면의 불을 맞춘다. slow 면 방마다 차례로 꺼지고 켜진다. */
function mood(slow = false) {
  const m = st.mode, on = !!(m === 'build' ? editor.d.night : m === 'home' ? st.night : st.riding?.night);
  stage.night = on && m !== 'build';
  haunt.set(on, m, { slow, from: st.train ? st.train.points[0].clone() : new THREE.Vector3(orbit.goal.x, 1, orbit.goal.z) });
  document.body.toggleAttribute('data-night', on && m !== 'build');
  const b = $('#lights'); b.querySelector('.icon').outerHTML = icon(st.night ? 'bulb' : 'moon'); b.querySelector('span').textContent = st.night ? '불 켜기' : '불 끄기';
}
function lights(on) {
  st.night = on; store.set('night', on); mood(true); course(st.course);
  if (on) { const mild = store.get('scare') === 'mild'; ui.toast(mild ? '깜짝 놀라는 장면을 뺐습니다.' : '깜짝 놀라는 장면이 나옵니다.', { button: mild ? '더 무섭게' : '덜 무섭게', time: 5000, on: () => { store.set('scare', mild ? 'full' : 'mild'); ui.toast(mild ? '깜짝 놀라는 장면이 나옵니다.' : '깜짝 놀라는 장면을 뺐습니다.'); } }); } else ui.quiet();
}

function home(i = st.course) {
  st.mode = 'home'; st.mission = null; st.result = null;
  sound.stop(); editor.halt(); quit(); $('#vignette').style.opacity = 0; orbit.use(false); stage.ghost(null); stage.through(null); stage.select(null); stage.arrow(null); stage.hit(null);
  ui.state('home'); ui.close(); mood();
  $('#cards').innerHTML = courses().map((c, k) => `<button type="button" class="card" data-act="course" data-id="${k}">${art(c.d)}<b>${esc(c.name).replace(' 한 ', ' 한\u00A0')}</b><span>${esc(c.line)}</span></button>`).join('');
  $('#mission-count').textContent = `${MISSIONS.filter(m => store.done(m.id) !== null).length}/${MISSIONS.length}`;
  $('#mine-count').textContent = store.list().length || '';
  course(Math.min(i, courses().length - 1));
  measureInset();
}
function course(i) {
  st.course = i;
  const c = courses()[i];
  for (const b of $('#cards').children) b.setAttribute('aria-pressed', +b.dataset.id === i);
  stage.show(c.d);
  const m = facts(c.d);
  measureInset();
  const reds = stage.track.checked.bad, go = $('#home-acts .go, #home-acts .mend');
  if (reds.size) still(reds); else { setRide(c.d, 'side'); film(); }
  go.dataset.act = reds.size ? 'home-mend' : 'home-ride'; go.classList.toggle('go', !reds.size); go.classList.toggle('mend', !!reds.size);
  go.querySelector('.icon').outerHTML = icon(reds.size ? 'warn' : 'play'); go.querySelector('span').textContent = reds.size ? '조각 고치기' : '타기';
  $('#now-name').textContent = c.name;
  $('#now-line').textContent = m ? `최고 시속 ${m.m.kmh}km · ${m.m.under > m.m.flips ? `가구 밑 ${m.m.under}번` : `뒤집기 ${m.m.flips}번`} · ${Math.round(m.m.time)}초` : `부딪히는 조각이 ${reds.size}개 있습니다. 고치면 탈 수 있습니다.`;
  wake();
}
/** 부딪힌 코스는 달리지 못하니, 빨간 조각이 보이게 위에서 천천히 돌려 보여 준다. */
function still(reds) {
  park(); st.ride = null; sparks.clear(); lens();
  Object.assign(orbit.now, orbit.limit(orbit.frameOf(pointsOf(stage.track.parts.filter(q => reds.has(q.i))), { inset: insets(), room: 2.2, pitch: .9 }))); Object.assign(orbit.goal, orbit.now);
  backs = rear(orbit.now);
}
const known = new Map();
/** 달려 보지 않고 잰 값과 점수. 부딪힌 곳이 있으면 null */
function facts(d) {
  const k = encode({ ...d, name: '' });
  if (!known.has(k)) { const track = build(d), bad = (track.checked = checkAll(d, solid, track)).bad.size; if (known.size > 60) known.clear(); if (bad) known.set(k, null); else { const sim = run(track, d), m = measure(track, sim, solid); known.set(k, { track, sim, m, r: score(m) }); } }
  return known.get(k);
}

// ---------- 설계 ----------
function open(d, { mission = null, id = null, select = null, touch = false } = {}) {
  st.mode = 'build'; st.mission = mission; st.id = id; st.dirty = false; st.touch = touch; st.ride = null; st.result = null; st.insert = false; st.rode = store.list().find(x => x.id === id)?.score?.[0] ?? null; quit(); ui.quiet();
  park(); parked = null; lens();
  sound.stop(); sparks.clear(); ui.close(); ui.hint(null); ui.state('build'); ui.now.tab = 'rail'; ui.now.on = null;
  orbit.use(true); stage.night = false; unmark();
  editor.load({ ...d, name: d.name || fresh() }); mood();
  $('#mission').hidden = !mission;
  if (mission) { $('#mission-name').textContent = mission.name; $('#mission-ask').textContent = mission.ask; fold(W < 700 || H < 480); }
  measureInset();
  whole(true);
  if (select !== null) { editor.select(select); focusOn(select); }
  if (location.hash.startsWith('#c=')) { history.replaceState(null, '', location.pathname + location.search); hash = ''; }
  stay();
}
function back(select = null) {                              // 타고 나서 하던 설계로
  if (ui.now.tab === 'train') ui.now.tab = 'rail';
  st.mode = 'build'; st.ride = null; st.result = null; park(); lens();
  sound.stop(); sparks.clear(); ui.state('build'); orbit.use(true); measureInset(); mood();
  changed('all');
  if (select !== null) { editor.select(select); focusOn(select); } else if (editor.closed) whole(true); else focusEnd();
}
const insets = () => [inset.t + 10, inset.r + 10, inset.b + 10, inset.l + 10], eyes = () => ({ fov: 50, W, H, inset: [inset.t, inset.r, inset.b, inset.l] });
/** 그 점들을 화면에 가득 담고, need 는 하나도 가리지 않는 쪽에서 본다 */
function seeAll(points, need, room, pitch, wide = false) {
  const frame = (yaw, pitch) => orbit.limit({ ...orbit.goal, ...orbit.frameOf(points, { inset: insets(), room, yaw, pitch }) });
  const f = bestPose(solid, frame, orbit.goal.yaw, pitch, eyes(), need, wide, pointsOf([...stage.track.parts, ...(st.way?.parts ?? [])], 4));
  orbit.to(f, false, Math.abs(f.yaw - orbit.now.yaw) > 1.6 ? 4.5 : 8);      // 많이 돌 때는 천천히
}
/** 그 자리를 본다. 벽이나 물건이 앞을 막으면 덜 막는 쪽으로 돌아서 본다. need: 꼭 보여야 하는 점들 */
function see(more, need = []) { orbit.to(clearPose(solid, orbit.limit({ ...orbit.goal, ...more }), eyes(), need)); }
const pointsOf = (parts, step = 10) => { const o = []; for (const q of parts) for (let i = 0; i <= q.g.n; i += step) o.push([q.g.p[i * 3], q.g.p[i * 3 + 1], q.g.p[i * 3 + 2]]); return o; };
const lens = () => { camera.fov = 50; camera.updateProjectionMatrix(); };      // 설계할 때의 렌즈. 맞추는 셈을 하기 전에 되돌려 둔다
/** 코스가 다 보이게. 늘 위에서 내려다보고, 화면의 긴 쪽에 학원의 긴 쪽을 맞춘다. */
function whole(hop = false) {
  const t = stage.track;
  if (!t) return;
  drop();
  const card = !!st.mission && t.parts.length > 1;
  st.side = null; measureInset();
  const how = { inset: insets(), room: t.parts.length < 2 ? 2.4 : 1.06, pitch: hop ? .82 : Math.max(.72, orbit.goal.pitch) }, points = pointsOf(t.parts), now = orbit.goal.yaw, turn = Math.PI * 2, near = y => y + Math.round((now - y) / turn) * turn;
  if (t.parts.length < 2) {                                // 역만 있을 때: 벽과 물건에 가장 덜 가리는 쪽에서 본다
    const e = t.end, see = [...points.filter((_, i) => i % 2 === 0), ...[.3, .7].map(k => [e.x + Math.cos(e.yaw) * k, e.y, e.z + Math.sin(e.yaw) * k])];
    let top = null;
    for (let i = 0; i < 16; i++) {
      const f = orbit.frameOf(points, { ...how, yaw: near(i * turn / 16) }), c = Math.cos(f.pitch), eye = [f.x + Math.cos(f.yaw) * c * f.far, f.y + Math.sin(f.pitch) * f.far, f.z + Math.sin(f.yaw) * c * f.far];
      const v = indoor(f) * 1.8 + see.filter(p => solid.seen([p[0], p[1] + .1, p[2]], eye, cutOf(solid, eye, f))).length / see.length * 3 + Math.min(.8, Math.abs(Math.sin(f.yaw - e.yaw))) * 1.6 - Math.abs(f.yaw - now) * .12 - f.far * .1;      // 레일을 옆에서 비스듬히 보아야 높낮이가 보인다
      if (!top || v > top.v) top = { v, f };
    }
    return orbit.to(top.f);
  }
  const pick = () => {
    const [mine, ...ways] = [now, ...(W < H ? [Math.PI, 0] : [Math.PI / 2 - .3, -Math.PI / 2 + .3, Math.PI / 2 + .3, -Math.PI / 2 - .3])].map(y => orbit.frameOf(points, { ...how, inset: insets(), yaw: near(y) })), best = ways.reduce((a, b) => b.far < a.far * .97 ? b : a);
    return mine.far < best.far * 1.12 && !hop ? mine : best;
  };
  if (!card) return orbit.to(pick());
  const [a, b] = ['l', 't'].map(side => { st.side = side; measureInset(); return { side, f: pick() }; }), top = b.f.far < a.f.far ? b : a;      // 의뢰 판의 오른쪽과 아래쪽 가운데 더 가까이서 다 보이는 쪽
  st.side = top.side; measureInset(); orbit.to(top.f);
}
/** 화면의 빈 곳에 보이는 바닥 가운데 학원 안인 몫(0~1) */
function indoor(f) {
  const k = Math.tan(25 * Math.PI / 180), cy = Math.cos(f.yaw), sy = Math.sin(f.yaw), cp = Math.cos(f.pitch), sp = Math.sin(f.pitch), eye = [f.x + cy * cp * f.far, f.y + sp * f.far, f.z + sy * cp * f.far];
  let n = 0, all = 0;
  for (let j = 0; j < 7; j++) for (let i = 0; i < 6; i++) {
    const px = inset.l + (W - inset.l - inset.r) * (i + .5) / 6 + (inset.r - inset.l) / 2, py = inset.t + (H - inset.t - inset.b) * (j + .5) / 7 + (inset.b - inset.t) / 2, u = (px / W * 2 - 1) * k * W / H, v = (1 - py / H * 2) * k;
    const dx = -cy * cp + sy * u - cy * sp * v, dy = -sp + cp * v, dz = -sy * cp - cy * u - sy * sp * v, t = dy < -.05 ? -eye[1] / dy : 0;
    all++; if (t && solid.roomAt(eye[0] + dx * t, eye[2] + dz * t)) n++;
  }
  return n / all;
}
/** 그 점들이 화면의 빈 곳에 다 들어오는지 */
function inView(points) {
  const v = new THREE.Vector3(), dx = (inset.r - inset.l) / 2 - shift.x, dy = (inset.b - inset.t) / 2 - shift.y;
  return points.every(p => { v.set(...p).project(camera); const x = (v.x + 1) / 2 * W - dx, y = (1 - v.y) / 2 * H - dy; return v.z < 1 && x > inset.l && x < W - inset.r && y > inset.t && y < H - inset.b; });
}
/** 그 조각이 화면의 빈 곳에 다 보이는지 */
function shown(i) { const q = stage.track?.parts.find(p => p.i === i); return !!q && inView(pointsOf([q])); }
function focusOn(i) { const q = stage.track?.parts.find(p => p.i === i); if (q) orbit.fit(pointsOf([q]), { inset: insets(), room: 1.9, pitch: Math.max(.5, orbit.goal.pitch) }); }
/** 빨간 조각과 그것이 부딪힌 자리를 함께, 둘레까지 넉넉히 담는다. */
function focusBad(i) {
  const q = stage.track.parts.find(p => p.i === i), at = stage.track.checked.bad.get(i)?.at;
  if (!q || !at) return focusOn(i);
  const near = [-.45, .45].flatMap(k => [[at[0] + k, at[1], at[2]], [at[0], at[1] + k * .6, at[2]], [at[0], at[1], at[2] + k]]);
  see(orbit.frameOf([...pointsOf([q]).filter(p => Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2]) < 1.4), ...near], { inset: insets(), room: 1.5, pitch: Math.max(.6, orbit.goal.pitch) }), [at]);
}
function focusEnd() { const e = stage.track.end; if (editor.closed) return whole(); see({ x: e.x, y: e.y, z: e.z, far: Math.min(orbit.goal.far, 4.2) }, [[e.x, e.y, e.z]]); }

let later = 0, fitting = 0, joinHold = null, slow = 0, since = 0;
function changed(what, r) {
  if (st.mode !== 'build') return;
  if (what === 'join-end' && r.quiet && !r.pieces && !editor.info.bad.size) ui.toast('고친 자리가 맞지 않아 이음이 풀렸습니다. 역까지 잇기를 다시 눌러 주세요.', { time: 5000 });
  if (['all', 'sel', 'add', 'remove', 'undo'].includes(what) || editor.sel === null) st.insert = false;
  if (what === 'busy') { clearTimeout(slow); if (editor.busy) { since = performance.now(); slow = setTimeout(() => editor.busy && dress(), 1300); } }
  if (!['busy', 'settled', 'join-end', 'name'].includes(what)) unmark();
  const d = editor.d, p = editor.pend, shown = p ? p.base : d;
  if (!['all', 'sel', 'pend', 'busy', 'settled', 'join-end', 'name'].includes(what)) st.dirty = true;
  if (what === 'join-end') return;
  if (what !== 'busy' && what !== 'name' && what !== 'sel') { stage.show(shown, { light: what === 'change' }); if (st.train) seat(); }
  clearTimeout(later);
  if (what === 'change') later = setTimeout(() => { stage.show(editor.d); wake(); }, 180);
  const pre = p ? editor.preview() : null;
  stage.ghost(pre ? [pre.part] : null, pre?.res.ok, !!(pre?.dead || pre?.weak));
  stage.shape = pre?.part ?? null; stage.tip = pre ? pre.end : editor.closed ? null : stage.track.end;
  stage.hit(pre ? pre.res.ok ? null : pre.res.at : stage.track.checked.bad.get(editor.sel)?.at ?? null);
  stage.select(p ? null : editor.sel);
  stage.arrow(stage.tip);
  behind();
  if (what === 'add') { sound.play('place'); ui.now.on = null; const q = editor.sel === null ? null : stage.track.parts.find(x => x.i === editor.sel), k = q && q.g.n * 3; follow(q ? { x: q.g.p[k], y: q.g.p[k + 1], z: q.g.p[k + 2] } : stage.track.end, q); }      // 사이에 끼웠으면 끼운 조각을 본다
  if (what === 'remove') sound.play('remove');
  if (what === 'pend' && p && p !== joinHold) { joinHold = p; const h = pre.res.at; if (pre.res.ok) follow(pre.end, pre.part); else follow({ x: h[0], y: h[1], z: h[2] }); }      // 막힌 조각은 부딪힌 자리를 가운데에 둔다
  dress(pre);
  if (what === 'undo') revisit();
  wake(1200);
}
/** 고르거나 방금 붙인 레일은 벽과 가구 너머로도 비쳐 보인다. 역만 있거나 열차를 고를 때는 켜지 않는다(역이 제 지붕에 비친다). */
const behind = () => stage.through(editor.pend || editor.sel === null && (editor.closed || !editor.d.pieces.length || ui.now.tab === 'train') ? null : editor.sel ?? stage.track.parts.at(-1).i);
/** 끝을 따라간다. 보는 쪽은 앞이 막힐 때만 바꾼다. */
function follow(e, part = null) {
  const far = Math.max(3.6, Math.min(orbit.goal.far, 5.2)), q = part ? pointsOf([part]) : [[e.x, e.y, e.z]], c = q[q.length >> 1];
  see({ x: (e.x + c[0]) / 2, y: (e.y + c[1]) / 2, z: (e.z + c[2]) / 2, far }, [c, [e.x, e.y, e.z]]);
}
const BASE_DEFS = { y: { name: '높이', min: 20, max: 260, step: 10, unit: 'cm' }, x: { name: '가로 자리', min: 0, max: 1700, step: 10, unit: 'cm' }, z: { name: '세로 자리', min: 0, max: 700, step: 10, unit: 'cm' }, yaw: { name: '방향', min: 0, max: 345, step: 15, unit: 'deg' } };
/** 단추와 판을 지금 설계에 맞춘다. */
function dress(pre = editor.preview()) {
  const d = editor.d, p = editor.pend, sel = editor.sel, info = p ? null : editor.info, bad = info?.bad.size ?? 0, speed = v => `시속 ${Math.round(v * KMH)}km`;
  ui.now.on = p?.id ?? null;
  const small = SMALL.matches, into = small ? [{ act: 'insert', text: '뒤에 끼우기', icon: 'plus' }] : [];      // 폰은 값을 고치는 동안 조각 띠를 접으니, 끼울 때 다시 펴는 단추를 둔다
  if (p) {
    const { res, weak } = pre, open = sky(pre);
    const say = !res.ok ? explain(res) : weak === 'before' ? '앞에서 멈춰서 여기까지 오지 못합니다.' : weak === 'here' ? `${speed(pre.v0)}로는 넘지 못합니다. 작게 하거나 앞에 급발진을 넣어 보세요.` : pre.dead ? '붙일 수 있지만 다음 길이 막힙니다.' : p.mid ? '고른 조각 뒤에 끼웁니다.' : [where(pre.part), pre.v0 > .4 ? `여기서 ${speed(pre.v0)}` : where(pre.part) ? '' : '붙일 수 있습니다.'].filter(Boolean).join(' · ');
    const way = res.ok ? null : open ? { text: '천장 열기', act: 'roof', icon: 'roof' } : p.fix, swap = way && !p.mid;      // 막혔으면 못 누르는 단추 대신 풀 수 있는 길을 그 자리에 둔다
    ui.adjust({ title: titleOf(p), defs: TYPES[p.k].a, a: p.a, say, bad: !res.ok ? 'no' : weak || pre.dead ? 'warn' : 'ok', fix: swap ? null : way, acts: [{ act: 'cancel', text: '취소', icon: 'close' }, swap ? { ...way, cls: 'main' } : { act: 'commit', text: p.mid ? '끼우기' : '붙이기', icon: 'check', cls: 'main', off: !res.ok && !p.mid }] });
  } else if (st.insert) ui.adjust(null);
  else if (sel === -1) {
    ui.adjust({ title: '역', defs: BASE_DEFS, a: d.st, say: info.bad.has(-1) ? explain(info.bad.get(-1)) : '역을 옮기면 레일도 함께 움직입니다.', bad: info.bad.has(-1) ? 'no' : 'ok', places: PLACES, here: solid.roomAt(d.st.x / 100, d.st.z / 100)?.id, acts: [...(d.pieces.length ? into : []), { act: 'done', text: '완료', icon: 'check', cls: 'main' }] });
  } else if (sel !== null && d.pieces[sel]) {
    const q = d.pieces[sel], b = info.bad.get(sel);
    ui.adjust({ title: titleOf(q), defs: TYPES[q.k].a, a: q.a, say: b ? explain(b) : info.sim?.end === 'stuck' && info.sim.stop.part.i === sel ? '여기서 속도가 모자라 멈춥니다.' : small ? '값을 바꾸거나 뒤에 끼울 수 있습니다.' : '새 조각을 고르면 이 뒤에 끼웁니다.', bad: b ? 'no' : info.sim?.end === 'stuck' && info.sim.stop.part.i === sel ? 'warn' : 'ok', acts: [{ act: 'remove', text: '지우기', icon: 'trash' }, ...(b?.kind === 'ceiling' && !d.open ? [{ act: 'done', text: '완료', icon: 'check' }, { act: 'roof', text: '천장 열기', icon: 'roof', cls: 'main' }] : [...into, { act: 'done', text: '완료', icon: 'check', cls: 'main' }])] });
  } else if (st.roof) { const [say, acts, bad = 'ok'] = offer(st.way, st.roof); ui.adjust({ title: st.roof.name, defs: {}, a: {}, say, bad, acts, plain: true }); }
  else ui.adjust(null);
  act.last = () => editor.strip(d).pieces.length - 1;
  ui.shelf(d, sel);
  $('#name').textContent = nameOf(d);
  const set = (id, on) => { document.querySelector(`#top [data-act="${id}"]`).disabled = !on; };
  set('undo', editor.canUndo || !!p); set('redo', editor.canRedo); set('save', d.pieces.length); set('share', d.pieces.length);
  const roof = $('[data-act="roof"]'); roof.setAttribute('aria-pressed', !!d.open); roof.querySelector('.long').textContent = d.open ? '천장 닫기' : '천장 열기'; roof.setAttribute('aria-label', d.open ? '천장 닫기' : '천장 열기');
  const j = $('#join'), r = $('#ride'), reds = bad ? [...info.bad.keys()] : [];
  $('#mend').hidden = !!p || !reds.some(i => i !== sel); $('#mend span').textContent = reds.includes(sel) ? '다음 빨간 조각' : '빨간 조각 고치기';
  j.hidden = !!bad || editor.closed || !d.pieces.length || !!p || sel !== null; j.disabled = editor.busy && performance.now() - since < 1200; j.querySelector('span').textContent = !editor.busy ? '역까지 잇기' : j.disabled ? '길을 찾는 중' : '그만 찾기'; j.toggleAttribute('data-busy', editor.busy); j.classList.toggle('main', !editor.closed && d.pieces.length > 1);
  r.hidden = !!bad || !d.pieces.length || !!p || sel !== null; r.disabled = editor.busy; r.querySelector('span').textContent = editor.closed ? '타기' : '여기까지 타 보기';
  $('#insert-off').hidden = !st.insert || !!p;
  if (ui.now.keyed && document.activeElement === document.body) ($('#adjust-acts .main') ?? $('#tiles [aria-pressed="true"]') ?? $('#tiles button'))?.focus();      // 키보드로 고르는 동안 초점을 잃지 않게
  tell(p, pre, info);
  clearTimeout(rescuing); if (p && !pre.res.ok && !p.mid && !sky(pre)) rescuing = setTimeout(() => rescue(p), 30);
  clearTimeout(fitting); fitting = setTimeout(survey, 60);
  document.querySelector('#dock').dataset.free = String(!p && sel === null);
}
const titleOf = q => TABS.flatMap(t => t.tiles ?? []).find(t => t.id === q.id)?.name ?? TYPES[q.k].name;
const SMALL = matchMedia('(max-width: 759px), (max-height: 480px)');
SMALL.addEventListener('change', () => { if (st.mode === 'build') { st.insert = false; dress(); } });
/** 의뢰를 하는 동안에는 조각이 놓이는 방의 이름을 알려 준다. */
const where = q => { if (!st.mission) return ''; const i = (q.g.n >> 1) * 3; return solid.roomAt(q.g.p[i], q.g.p[i + 2])?.name ?? ''; };
const sky = pre => !pre.res.ok && pre.res.kind === 'ceiling' && !editor.d.open;
const toward = w => { const c = (w.charCodeAt(w.length - 1) - 0xAC00) % 28; return w + (c && c !== 8 ? '으로' : '로'); };
/** 붙일 수 없는 조각을 골랐을 때 한 번에 풀 수 있는 길을 찾아 단추로 내놓는다. */
let rescuing = 0;
function rescue(p) {
  if (editor.pend !== p || p.fix) return;
  const { spot } = p, all = TABS.flatMap(t => t.tiles ?? []), near = TABS.find(t => t.id === ui.now.tab)?.tiles ?? [], other = [...near, ...all].find(t => ui.now.tiles[t.id] && t.k !== p.k);      // 같은 갈래에서 먼저 찾는다
  if (p.fits) p.fix = { text: '맞는 크기로', act: 'refit' };
  else if (p.via = bridge(p.k, p.first, spot, solid)) p.fix = { text: `${TYPES[p.via.k].name} 넣고 붙이기`, act: 'bridge' };
  else if (other) { p.other = other.id; p.fix = { text: `${toward(other.name ?? TYPES[other.k].name)} 바꾸기`, act: 'swap' }; }
  else p.fix = { text: '앞 조각 지우기', act: 'unlast' };
  dress(); measureInset();
}
/** 안내는 어느 조각을 붙일 수 있는지 잰 다음에 바꾼다(survey 가 다시 부른다). */
function tell(p, pre, info) {
  const n = editor.d.pieces.length;
  if (diving) ui.hint(long ? '조각을 빼는 길까지 찾고 있습니다. 조금만 더 기다려 주세요.' : '가구 밑으로 갈 길을 찾고 있습니다.', true);
  else if (p || !n || editor.closed || info?.bad.size || editor.busy || surveyed === surveyKey() || st.insert) ui.hint(st.insert && !p ? `${editor.sel < 0 ? '역' : titleOf(editor.d.pieces[editor.sel])} 뒤에 끼울 조각을 골라 주세요.` : hint(p, pre, info), !n && !p || st.insert && !p);
  measureInset();
}
/** 처음 하는 사람에게만 한 줄씩 알려 준다. */
function hint(p, pre, info) {
  if (info?.bad.size) return null;                          // 단추와 고치기 판이 이미 말해 준다
  if (st.touch && !st.dirty && !p) return editor.sel === null ? '조각을 누르면 고칠 수 있습니다.' : null;
  if (store.get('learned')) return null;
  const n = editor.d.pieces.length;
  if (p) return pre.res.ok && !pre.dead && !pre.weak ? '초록색이면 붙일 수 있습니다.' : null;
  if (ui.now.tab === 'train' || n && editor.sel !== null) return null;      // 열차를 고르거나 레일을 고치는 동안에는 붙이는 말을 하지 않는다
  if (editor.busy) return null;
  if (!n) return '먼저 오르막을 눌러 열차를 높이 올려 주세요.';
  if (editor.closed) return editor.sel === null ? '다 이어졌습니다. 이제 타 보세요.' : null;
  const can = id => ui.now.tiles[id] !== false && !ui.now.dead[id], all = Object.keys(ui.now.tiles), few = all.filter(can);
  if (all.length && !few.length && all.some(id => ui.now.tiles[id])) return '더 붙이면 길이 막힙니다. 이제 역까지 이어 주세요.';
  if (all.length && !few.length) return '여기서는 더 붙일 수 없습니다. 되돌리거나 역까지 이어 주세요.';
  if (all.length && few.length <= all.length / 2) return can('curve') || can('tight') ? '여기서는 커브로 방향을 바꿔 주세요.' : '여기서는 앞쪽에 있는 조각을 붙일 수 있습니다.';
  const near = TABS.find(t => t.id === ui.now.tab)?.tiles ?? [];
  if (n > 1 && near.some(t => ui.now.dead[t.id]) && (st.told ??= n) === n) return '주황 표시가 붙은 조각은 다음 길이 막힙니다.';      // 처음 한 번만
  if (n === 1) return can('drop') ? '이제 급낙하나 커브를 붙여 보세요.' : '이제 커브를 붙여 보세요.';
  return '마음껏 붙인 다음 역까지 잇기를 눌러 주세요.';
}
/** 지금 끝에 붙일 수 없는 조각은 흐리게 */
let surveyed = '', turnNo = 0;
const surveyKey = () => encode({ ...editor.d, name: '', rail: 0 }) + editor.sel;
async function survey() {
  if (st.mode !== 'build') return;
  goals();
  const d = editor.d, key = surveyKey();
  if (key !== surveyed) {
    surveyed = '';
    const base = editor.strip(d), j = editor.sel === null || editor.sel < 0 ? base.pieces.length : Math.min(editor.sel + 1, base.pieces.length), spot = spotOf(base, j)(solid);
    const me = ++turnNo, found = {}, dead = {}, tiles = TABS.flatMap(t => t.tiles ?? []);
    let t = performance.now();
    for (const x of tiles) {                                // 느린 폰에서 화면이 멎지 않게 나눠서 잰다
      if (performance.now() - t > 12) { await new Promise(r => setTimeout(r, 8)); if (me !== turnNo || st.mode !== 'build') return; t = performance.now(); }
      const f = fit(x.k, x.a ?? {}, spot, solid); found[x.id] = f.ok; dead[x.id] = !!f.dead && j === base.pieces.length;
    }
    if (me !== turnNo || st.mode !== 'build') return;
    const moved = tiles.some(x => ui.now.tiles[x.id] !== found[x.id] || !!ui.now.dead[x.id] !== dead[x.id]);
    ui.now.tiles = found; ui.now.dead = dead; surveyed = key;
    if (moved && !editor.pend) { ui.shelf(d, editor.sel); if (TABS.find(t => t.id === ui.now.tab).tiles) $('#tiles').scrollLeft = 0; }
    if (!editor.pend) tell(null, null, editor.info);
  }
  for (const b of $('#tiles').querySelectorAll('[data-act="tile"]')) { b.dataset.off = String(ui.now.tiles[b.dataset.id] === false); b.dataset.dead = String(!!ui.now.dead[b.dataset.id]); }
}
// ---------- 가구 밑으로 ----------
const roofs = () => roofsOf(solid, solid);
const views = new Map(), keyOf = d => encode({ ...d, name: '' });      // 가구 밑으로 길을 붙이기 전과 뒤에 보던 자리. 되돌리면 그 자리로 돌아간다
const spot = () => ({ ...orbit.goal }), stayed = v => !!v && Object.keys(v).every(k => Math.abs(v[k] - orbit.goal[k]) < 1e-6);
/** 고르기를 그만두면 보던 자리로 돌아간다. 그 사이 손으로 돌렸으면 그대로 둔다. */
function giveUp() { const w = st.way; unmark(); if (stayed(w?.moved)) orbit.to(w.view); dress(); wake(); }
/** 되돌리거나 다시 한 뒤: 그 설계에서 보던 자리로. 모르면 끝이 보이게만 한다. */
function revisit() {
  ui.quiet(); measureInset();
  const v = views.get(keyOf(editor.d)), t = stage.track, e = t.end;
  if (v) orbit.to(v); else if (editor.sel !== null) { if (!shown(editor.sel)) focusOn(editor.sel); } else if (editor.closed ? !inView(pointsOf(t.parts)) : !inView([[e.x, e.y, e.z]])) editor.closed ? whole() : focusEnd();
}
let diving = 0, dives = 0, long = false, kept = null;                    // long: 찾는 데 3초가 넘었다
function unmark() {
  const w = st.way;
  if (w) kept = stayed(w.moved) ? { view: w.view, moved: w.moved } : null;      // 바로 다른 가구를 누르면 처음에 보던 자리를 물려받는다
  if (st.roof) { stage.mark(null); stage.leave(null); }
  st.roof = st.way = null;
  if (w?.how === 'look' || w?.how === 'seek') quit();
  if (w?.parts) { stage.ghost(null); if (st.mode === 'build') behind(); }
}
/** 화면의 그 자리에 보이는, 밑으로 지나갈 수 있는 가구 */
function furniture(x, y) {
  const o = camera.position.toArray(), cut = cutOf(solid, o, { ...orbit.now, back: backs }), heights = new Map(world.data.items.map(i => [i.id, i.bottom + i.size[2]]));
  for (const [dx, dy] of [[0, 0], [9, 0], [-9, 0], [0, 9], [0, -9]]) {
    ray.setFromCamera(at.set((x + dx) / W * 2 - 1, 1 - (y + dy) / H * 2), camera);
    const d = ray.ray.direction.toArray(), t = solid.first(o, d, 40, cut);
    if (t === null) continue;
    const p = o.map((v, k) => v + d[k] * (t + .02)), hit = roofs().filter(r => { const a = r.rot * Math.PI / 180, u = p[0] - r.center[0], v = p[2] - r.center[1]; return p[1] < heights.get(r.id) + .06 && Math.abs(u * Math.cos(a) + v * Math.sin(a)) < r.size[0] / 2 + .05 && Math.abs(v * Math.cos(a) - u * Math.sin(a)) < r.size[1] / 2 + .05; });
    if (hit.length) return hit.sort((a, b) => a.size[0] * a.size[1] - b.size[0] * b.size[1])[0];
  }
  return null;
}
const under = (from, ask) => away({ d: from, ...ask }, () => { const { id, ...q } = ask.under === true ? nearestOr(from, solid, roofs().filter(r => r.id !== ask.skip)) : throughOr(from, solid, roofs().find(r => r.id === ask.under)); return { ...q, roofId: id }; });
/** 끝에서 가까운 가구 밑을 지나는 길을 찾아 붙인다. */
async function dive() {
  if (diving) { diving = 0; ui.now.diving = false; quit(); dress(); return; }
  if (editor.pend) editor.cancel();
  editor.halt(); drop(); ui.quiet();
  const from = editor.strip(editor.d), key = keyOf(from), me = diving = ++dives; ui.now.diving = true;
  if (from.pieces.length > editor.MOST - 3) { diving = 0; ui.now.diving = false; return ui.toast(`조각은 ${editor.MOST}개까지 붙일 수 있습니다.`); }
  sound.play('pick'); if (editor.sel !== null) editor.select(null); unmark(); long = false; dress();
  const slow = setTimeout(() => { long = true; if (diving === me) dress(); }, 3000), got = await under(from, { under: true });
  clearTimeout(slow);
  if (diving !== me) return;
  diving = 0; ui.now.diving = false;
  if (st.mode !== 'build') return;
  if (got.stale || key !== keyOf(editor.strip(editor.d))) return dress();
  if (!got.pieces) { sound.play('no'); dress(); return ui.toast('여기서는 가구 밑으로 갈 길이 없습니다. 조금 더 이은 다음 눌러 주세요.', { time: 5000 }); }
  const r = roofs().find(x => x.id === got.roofId);
  if (!got.drop) return pass(r, got);
  sound.play('tick'); st.roof = r; propose(st.way = { from, ...inherit() }, 'less', r, got);      // 조각을 빼야 하면 보여 주고 물어본다
}
const inherit = () => stayed(kept?.moved) ? kept : {};
/** 찾은 길을 초록색으로 보여 주고 붙일지 묻는다. 고른 가구와 갈 가구가 다르면 둘 다 두른다. */
function propose(way, how, to, got) {
  const { from } = way, keep = from.pieces.length - (got.drop ?? 0);
  Object.assign(way, { how, to, got, go: false, parts: build({ ...from, pieces: [...from.pieces.slice(0, keep), ...got.pieces] }).parts.filter(q => q.i >= keep) });
  stage.ghost(way.parts); stage.leave(got.drop ? keep : null); dress(); measureInset();
  const points = [...pointsOf(way.parts), ...pointsOf(stage.track.parts.filter(q => got.drop && q.i >= keep)), ...boxOf(to), ...boxOf(st.roof)];
  if (!stayed(way.moved)) way.view = spot();
  if (!inView(points)) seeAll(points, [st.roof, to].map(r => [r.center[0], r.size[2] + .05, r.center[1]]), 1.12, Math.max(.6, orbit.goal.pitch));
  way.moved = spot(); stage.mark(to, true, to === st.roof ? null : st.roof, orbit.goal.far);
  wake();
}
const boxOf = r => [-1, 1].flatMap(a => [-1, 1].flatMap(b => [0, r.top].map(y => [r.center[0] + a * r.size[0] / 2, y, r.center[1] + b * r.size[1] / 2])));
/** 찾은 길을 붙이고, 가구 밑으로 들어가고 나오는 레일이 벽에 가리지 않는 쪽에서 본다. */
function pass(g, { pieces, drop = 0 }) {
  const was = editor.closed;
  unmark(); views.set(keyOf(editor.d), inherit().view ?? spot()); editor.extend(pieces, drop); sound.play('join');
  const [cx, cz] = g.center, t = stage.track, e = [t.end.x, t.end.y, t.end.z], run = facts(editor.d)?.m.unders.filter(u => u.id === g.id).at(-1);
  measureInset();
  seeAll([...pointsOf(t.parts.slice(-2)).filter(p => Math.hypot(p[0] - cx, p[2] - cz) < 1.6), e, ...boxOf(g)], [...(run ? [run.s0 - .5, run.s0 - .22, run.s0 - .08, run.s1 + .08, run.s1 + .22].map(s => [...t.at(Math.max(0, Math.min(t.L, s))).p]) : [[cx, g.top, cz]]), e], 1.6, .5, true);
  views.set(keyOf(editor.d), spot());
  ui.toast(`레일 ${pieces.length}개를 이어 ${g.name} 밑을 지나갑니다.${was ? ' 역까지 다시 이어 주세요.' : store.get('dived') ? '' : ' 책상이나 의자를 직접 눌러 고를 수도 있습니다.'}`, { time: 5000 }); store.set('dived', 1);
}
/** 가구를 고르면 길부터 찾아 초록색으로 보여 준다. st.way.how: look 찾는 중, ok, less 조각을 빼면 된다, seek 다른 가구를 찾는 중, other 다른 가구는 된다, been 이미 지나간다, full, bad, no */
async function choose(r) {
  editor.halt(); drop(); ui.quiet();
  const from = editor.strip(editor.d), way = { how: 'look', from, ...inherit() }, mine = () => st.way === way && st.mode === 'build';
  st.roof = r; st.way = way;
  if (editor.closed ? facts(editor.d)?.m.unders.some(u => u.id === r.id) : undersOf(stage.track, [r], solid).length) way.how = 'been';
  else if (from.pieces.length > editor.MOST - 3) way.how = 'full'; else if (editor.info.bad.size) way.how = 'bad';
  stage.mark(r, way.how === 'look'); sound.play('tick'); dress(); wake();
  if (way.how !== 'look') return;
  setTimeout(() => { if (mine() && way.how === 'look') { way.long = true; dress(); } }, 3000);
  let got = await under(from, { under: r.id });
  if (!mine()) return;
  if (!got.pieces) {
    way.how = 'seek'; stage.mark(r, false); dress(); wake();
    if (way.go) sound.play('no');
    way.go = false;
    got = await under(from, { under: true, skip: r.id });
    if (!mine()) return;
    if (got.pieces) return propose(way, 'other', roofs().find(x => x.id === got.roofId), got);
    way.how = 'no';
  } else return way.go && !got.drop ? pass(r, got) : propose(way, got.drop ? 'less' : 'ok', r, got);
  dress(); wake();
}
/** 고른 가구에 대해 알려 줄 말과 단추 */
function offer({ how, go, got, to, long, from }, r) {
  const all = got?.drop && got.drop === from.pieces.length, off = { act: 'dive-off', text: ['been', 'full', 'bad', 'no'].includes(how) ? '닫기' : '취소', icon: 'close' }, main = (text, more) => [off, { act: 'dive', text, icon: 'down', cls: 'main', ...more }];
  return {
    look: [long ? '조각을 빼는 길까지 찾고 있습니다. 조금만 더 기다려 주세요.' : '지나갈 길을 찾고 있습니다.', main(go ? '찾는 중' : '밑으로 지나가기', { off: go })],
    ok: ['초록색 길로 밑을 지나갑니다.', main('밑으로 지나가기')],
    less: [all ? '붙인 조각을 모두 빼고 새로 이으면 지나갈 수 있습니다.' : `끝의 빨간 조각 ${got?.drop}개를 빼면 지나갈 수 있습니다.`, main('빼고 지나가기')],
    seek: ['여기까지는 갈 길이 없습니다. 갈 수 있는 다른 가구를 찾고 있습니다.', [off], 'warn'],
    other: [`여기까지는 갈 길이 없습니다. ${all ? '붙인 조각을 모두 빼면 ' : got?.drop ? `끝의 빨간 조각 ${got.drop}개를 빼면 ` : ''}주황색으로 두른 ${to?.name} 밑은 지날 수 있습니다.`, main(got?.drop ? '빼고 그 밑으로' : '그 밑으로 지나가기'), 'warn'],
    no: ['여기까지는 갈 길이 없습니다. 레일을 더 가까이 이은 다음 눌러 주세요.', [off], 'warn'],
    been: [`레일이 이미 이 ${r.name} 밑을 지나갑니다.`, [off]],
    bad: ['빨간 조각을 고치면 길을 찾을 수 있습니다.', [off], 'warn'],
    full: [`조각은 ${editor.MOST}개까지 붙일 수 있습니다.`, [off], 'warn'],
  }[how];
}
function goals() {
  if (!st.mission) return;
  const f = editor.info.bad.size ? null : facts(editor.d), res = f ? judge(st.mission, { ...f, d: editor.d, solid }) : st.mission.goals.map(g => ({ text: g.text, ok: false, now: '' }));
  $('#mission-goals').innerHTML = goalRows(res);
  $('#mission-sum').textContent = `${res.filter(r => r.ok).length}/${res.length}`;
  const left = res.find(r => !r.ok); $('#mission-next').innerHTML = left ? `<span>${esc(left.text)}</span><b>${esc(left.now)}</b>` : '다 채웠습니다. 타 보세요.';      // 접었을 때도 다음에 할 일은 보인다
}
const goalRows = res => res.map(r => `<li data-ok="${r.ok}"><i></i><span>${esc(r.text)}</span><b>${esc(r.now)}</b></li>`).join('');
function fold(v) { st.fold = v; st.side = null; $('#mission').toggleAttribute('data-fold', v); $('#mission .head').setAttribute('aria-expanded', String(!v)); measureInset(); wake(); }

const ray = new THREE.Raycaster(), at = new THREE.Vector2();
function tap(x, y) {
  if (st.mode !== 'build') return;
  ray.setFromCamera(at.set(x / W * 2 - 1, 1 - y / H * 2), camera);
  const i = stage.pick(ray.ray, camera, H);
  if (editor.pend) return;
  if (i === null) {
    const r = furniture(x, y), same = r && r === st.roof;
    if (editor.sel !== null) editor.select(null); else if (st.roof) { if (r && !same) { unmark(); dress(); } else giveUp(); }
    if (r && !same && !editor.busy && !diving) choose(r);
    return;
  }
  if (editor.d.pieces[i]?.k === 'join') { ui.toast('역까지 저절로 이어진 레일입니다. 지우려면 되돌리기를 눌러 주세요.'); return; }
  sound.play('tick');
  editor.select(i === editor.sel ? null : i);
}

async function join() {
  if (editor.busy) { editor.halt(); quit(); return; }      // 오래 걸리면 그만둘 수 있다
  drop(); ui.quiet(); unmark(); dress();
  sound.play('pick');
  const r = await editor.join();
  if (r.stale || st.mode !== 'build') return;
  if (r.pieces) {
    sound.play('join'); whole();
    const f = editor.info;
    if (f.sim?.end === 'stuck') { const i = f.sim.stop.part.i; ui.toast(`이었지만 ${whyStuck(f.track, f.sim).name}에서 속도가 모자랍니다. 앞에 급발진을 넣어 보세요.`, { button: '그 자리 보기', on: () => { editor.select(i); focusOn(i); } }); }
    return;
  }
  sound.play('no');
  if (r.alt) { const names = r.alt.drop.map(k => TYPES[k].name).join(', '); ui.toast(`이 자리에서는 이을 길이 없습니다. ${josa(names, '을', '를')} 빼면 이을 수 있습니다.`, { button: '빼고 잇기', on: () => { editor.load({ ...editor.d, pieces: r.alt.pieces }, { keep: true }); st.dirty = true; sound.play('join'); whole(); } }); }
  else ui.toast(r.why);
}

// ---------- 타기 ----------
function ride(d, from) {
  if (!d.pieces.length) return ui.toast('조각을 하나 이상 붙여 주세요.');
  const f = facts(d);
  if (!f) { ui.toast('빨간 조각을 고치면 탈 수 있습니다.'); sound.play('no'); return; }
  if (d.night && !store.get('scare')) { sound.wake(); return warn(() => ride(d, from), '타기', '덜 무섭게 타기'); }      // 친구가 보낸 코스나 만들다가 불을 끈 코스도 먼저 묻는다
  st.from = from; st.riding = d;
  if (from === 'build' && editor.pend) editor.cancel();
  drop(); ui.quiet();
  st.mode = 'ride'; mood(); orbit.use(true, look); ui.close(); st.unders = [...f.m.unders]; st.dove = -9; ui.state('ride'); awake(); stay();
  stage.ghost(null); stage.through(null); stage.select(null); stage.arrow(null); stage.hit(null);
  stage.show(d);
  let last = '';
  setRide(d, store.get('view', 'front'), {
    event(name, q) {
      if (name === 'part') { if (q.k === 'boost') sound.play('boost'); else if (q.k === 'brake') sound.play('brake'); if (q.i >= 0 && !haunt.near(st.ride?.time) && q.k !== 'join' && !['straight', 'curve', 'up', 'down'].includes(q.k) && st.ride?.st.v > .2 && last !== q.i) { last = q.i; ui.call(TYPES[q.k].name); } }
      if (name === 'splash') sound.play('splash');
      if (name === 'pop') sound.play('pop');
      if (name === 'photo') { ui.flash(); sound.play('shutter'); }
      if (name === 'crash') sound.play('crash');
    },
  });
  ui.view(st.ride.st.view); ui.call('');
  $('[data-act="calm"]').setAttribute('aria-pressed', st.calm);
  sound.wake(); sound.start(); sound.night(d.night ? 1 : 0); sound.play(d.night ? 'clunk' : 'bell');
  st.over = 0;
  wake();
}
function look(dx, dy, zoom = 1) {                             // 타는 동안 끌면 둘러본다
  const r = st.ride; if (!r) return;
  if (r.st.view === 'front') { r.st.look.x = Math.max(-2.2, Math.min(2.2, r.st.look.x + dx * .004)); r.st.look.y = Math.max(-.9, Math.min(.9, r.st.look.y + dy * .004)); }
  else if (r.st.view === 'free') { const o = r.st.orbit; o.yaw += dx * .0056; o.pitch = Math.max(-.3, Math.min(1.4, o.pitch + dy * .0048)); o.far = Math.max(.5, Math.min(4, o.far * zoom)); }
  else if (Math.abs(dx) + Math.abs(dy) > 2) { r.view('free'); ui.view('free'); }
}
function playing(dt) {
  const r = st.ride, s = r.st;
  s.held = orbit.holding;
  r.frame(dt);
  if (st.mode === 'ride') {
    const part = r.track.parts[Math.max(0, r.track.parts.findIndex(p => p.i === s.i))];
    ui.gauge(r.kmh(), s.height, s.g, Math.min(1, s.s / r.track.L));
    sound.ride(s.flying ? 0 : Math.abs(s.v), part.k, part.k === 'up' && part.a.chain && s.v < 1.1, s.view === 'front' ? 1 : .7, dt);
    $('#vignette').style.opacity = st.calm && s.view === 'front' ? Math.min(.85, Math.abs(s.v) / 3.5) : 0;
    while (st.unders.length && s.s > st.unders[0].s0 - .12) {      // 가구 밑으로 들어가는 순간
      const q = st.unders.shift();
      if (s.s > q.s1) continue;
      sound.play('whoosh'); if (r.time - st.dove > 1.6 && !haunt.near(r.time)) ui.call(`${{ desk: '책상', chair: '의자' }[q.kind] ?? q.name} 밑`); st.dove = r.time;
    }
    if (s.done && (st.over += dt) > .55) finish();
  } else if (s.done && (st.over = (st.over ?? 0) + dt) > .8) { st.over = 0; setRide(st.mode === 'home' ? courses()[st.course].d : st.riding, 'side'); }
}
/** 가장 짜릿한 순간에 찍은 사진 한 장. 앞 칸의 얼굴이 다 보이는 자리에서 찍는다. */
function photo(d, f) {
  const { sim, track } = f, box = track.parts.find(q => q.d & DECOR.photo && q.s1 < sim.best), spot = photoSpot(track, sim, solid, box ? (box.s0 + box.s1) / 2 : null);
  if (!spot) return null;
  const w = canvas.width, h = canvas.height, ch = Math.min(h, w * .75), cw = ch / .75, cam = new THREE.PerspectiveCamera(2 * Math.atan(Math.tan(19 * Math.PI / 180) * h / ch) * 180 / Math.PI, W / H, .02, 60);
  if (box) stage.show({ ...d, pieces: d.pieces.map(p => ({ ...p, d: p.d & ~DECOR.photo })) }, { light: true });      // 사진기는 사진에 나오지 않는다. 바로 뒤의 setRide 가 다시 세운다
  st.ride.pose(spot, cam);
  world.setRoof(!d.open);
  haunt.snap(cam, () => world.render(cam, 0, true));
  const c = document.createElement('canvas'); c.width = 640; c.height = 480;
  c.getContext('2d').drawImage(canvas, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, 640, 480);
  return c.toDataURL('image/jpeg', .88);
}
const WHY = { 속도: ['빠르게 달리고', '빠르게 달려서'], 낙하: ['높은 곳에서 떨어지고', '높은 곳에서 떨어져서'], 뒤집기: ['여러 번 뒤집히고', '여러 번 뒤집혀서'], 에어타임: ['몸이 붕 뜨고', '몸이 붕 떠서'], '여러 가지 조각': ['조각이 여러 가지이고', '조각이 여러 가지라서'], 길이: ['오래 달리고', '오래 달려서'] };
/** 점수가 왜 그런지 한 문장으로 */
function because(m, r) {
  if (r.fun < 2.5) return '아직 심심한 코스입니다. 신남 점수가 낮습니다.';
  const [a, b] = Object.entries(r.parts).filter(([k]) => k !== '낙하' || m.drop > .8).sort((x, y) => y[1] - x[1]).slice(0, 2)  .map(([k]) => k !== '볼거리' ? WHY[k] : m.under > 1 ? ['가구 밑을 지나고', '가구 밑을 지나서'] : m.close + m.rooms.size * 2 > m.splash * 2 + m.decor.tunnel * 2 + m.decor.confetti + m.decor.flame + m.decor.rings ? m.rooms.size > 2 ? ['여러 방을 지나고', '여러 방을 지나서'] : ['가구 옆을 스치고', '가구 옆을 스쳐서'] : m.decor.tunnel ? ['터널을 지나고', '터널을 지나서'] : m.splash ? ['물을 튀기고', '물을 튀겨서'] : ['꾸민 것이 많고', '꾸민 것이 많아서']);
  return `${a[0]} ${b[1]} ${r.fun >= 7 ? '신남 점수가 높습니다.' : '신남 점수를 얻었습니다.'}`;
}
function finish() {
  const d = st.riding, f = facts(d), { m, r, sim, track } = f, stuck = whyStuck(track, sim), mine = st.from === 'build';
  if (stuck && d.train.cars < 4 && simulate(track, { cars: 4, spin: d.train.kind === 3 }).end !== 'stuck') stuck.text += ' 칸을 4개로 늘리면 넘어갑니다.';
  st.mode = 'result'; st.result = f; st.over = 0; mood();
  sound.stop();
  orbit.use(false); $('#vignette').style.opacity = 0;
  const pic = photo(d, f), mission = mine ? st.mission : null, res = mission ? judge(mission, { ...f, d, solid }) : null, won = res?.every(x => x.ok), before = mission && store.done(mission.id) !== null;
  if (won) store.finish(mission.id, r.fun);
  if (mine && isClosed(d) && sim.end === 'done') { store.set('learned', 1); if (st.id) st.id = store.save(d, { id: st.id, score: [r.fun, r.fear, r.sick], mission: st.mission?.id }) ?? st.id; }
  const gap = mine && sim.end === 'done' && st.rode !== null ? Math.round((r.fun - st.rode) * 10) / 10 : 0, was = st.rode;      // 고치고 다시 타면 지난번과 견준다
  if (mine && sim.end === 'done') st.rode = r.fun;
  $('#photo').hidden = !pic; if (pic) $('#photo img').src = pic; $('#photo-text').textContent = nameOf(d);
  $('#result-title').textContent = won ? (before ? '의뢰를 다시 해냈습니다' : '의뢰를 해냈습니다') : sim.end === 'done' ? res ? `${['', '한', '두', '세', '네', '다섯'][res.filter(x => !x.ok).length]} 가지 남았습니다` : '무사히 돌아왔습니다' : sim.end === 'open' ? '끊긴 곳에서 날아갔습니다' : '도중에 멈췄습니다';
  $('#result-text').textContent = stuck ? stuck.text : sim.end === 'open' ? '레일이 끝나는 곳까지 탔습니다. 역까지 이으면 끝까지 탈 수 있습니다.' : gap ? `신남이 ${was.toFixed(1)}에서 ${r.fun.toFixed(1)}로 ${gap > 0 ? '올랐습니다' : '내렸습니다'}.${res && H <= 480 ? '' : ` ${because(m, r)}`}` : d.night && sim.end === 'done' && pic ? '사진을 잘 보세요. 태운 적 없는 손님이 타고 있습니다.' : because(m, r);
  $('#scores').innerHTML = [['신남', r.fun, 'fun'], ['무서움', r.fear, 'fear'], ['멀미', r.sick, 'sick']].map(([n, v, k]) => `<div class="score" data-k="${k}"><span>${n}</span><b>${v.toFixed(1)}</b><i><u style="width:max(${v ? 12 : 0}px, ${v * 10}%)"></u></i></div>`).join('');
  $('#facts').innerHTML = [['최고 시속', `${m.kmh}km`], ['최고 높이', `${m.tall}m`], ['누르는 힘', `${m.gmax.toFixed(1)}G`], ['뒤집기', `${m.flips}번`], m.under ? ['가구 밑', `${m.under}번`] : ['길이', `${Math.round(m.len * 5)}m`], ['시간', `${Math.round(m.time)}초`]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
  $('#result-goals').innerHTML = res ? goalRows(res) : ''; $('#result-goals').hidden = !res;
  $('#tip').textContent = mine && sim.end === 'done' ? res?.find(x => !x.ok && x.tip)?.tip ?? tip(m, r, calm(mission)) : ''; $('#tip').hidden = !(mine && sim.end === 'done') || !!won;      // 해냈을 때는 고칠 점을 말하지 않는다
  const miss = !!res && !won; $('#result').toggleAttribute('data-miss', miss); if (res) $('#result').dataset.goals = res.length; else delete $('#result').dataset.goals;
  if (miss) $('#result-text').after($('#tip')); else $('#result .body').append($('#tip'));      // 못 채운 까닭은 점수보다 먼저 보인다
  const next = won && MISSIONS.find(x => store.done(x.id) === null);
  const B = (a, t, cls = '', more = '') => `<button type="button" class="btn ${cls}" data-act="${a}" ${more}><span>${t}</span></button>`;
  $('#result-acts').innerHTML = (mine
    ? stuck ? B('fix', '멈춘 자리 고치기', 'main', `data-id="${stuck.i}"`) : sim.end === 'open' ? B('keep', '이어서 만들기', 'main') : next ? B('next', '다음 의뢰', 'main') + B('keep', '더 고치기') : B('keep', '더 고치기', 'main')
    : B('home-edit', '내 것으로 고치기', 'main')) + B('again', '다시 타기') + (mine && sim.end === 'done' ? B('share', '보내기') : '') + B('home', '처음으로');
  setRide(d, 'side');
  $('#result-acts').dataset.many = $('#result-acts').children.length;
  ui.state('result'); $('#result .body').scrollTop = 0; $('#result').focus({ preventScroll: true });
  measureInset(); film();
  sound.play(won || sim.end === 'done' ? 'good' : 'sad');
}
function endRide() {
  sound.stop(); $('#vignette').style.opacity = 0;
  if (st.from === 'build') back(); else home();
}

// ---------- 뒤로 가기 ----------
// 폰의 뒤로 가기가 게임을 닫아 버리지 않게, 처음 화면을 떠날 때 자리를 하나 쌓아 두고 뒤로 오면 한 단계씩 돌아간다.
let guard = false, hash = location.hash;
function stay() { if (!guard) { guard = true; history.pushState(null, ''); } }
addEventListener('popstate', () => {
  guard = false;
  if (location.hash !== hash) { hash = location.hash; return; }      // 다른 코스 주소로 갔다. hashchange 가 맡는다
  if (ui.boxed) ui.close();
  else if (st.mode === 'ride') endRide();
  else if (st.mode === 'build' && editor.pend) editor.cancel();
  else if (st.mode === 'build' && st.insert) ACTS['insert-off']();
  else if (st.mode === 'build' && editor.sel !== null) editor.select(null);
  else if (st.mode === 'build' && st.roof) ACTS['dive-off']();
  else if (st.mode === 'result' && st.from === 'build') back();
  else if (st.mode !== 'home') ACTS.home();
  else return history.back();
  if (st.mode !== 'home') stay();
});

// ---------- 저장과 보내기 ----------
const nameOf = d => d.name || '이름 없는 코스';
const fresh = () => { const used = new Set(store.list().map(x => x.d.name)); let n = 1; while (used.has(`내 코스 ${n}`)) n++; return `내 코스 ${n}`; };
function save(quiet = false) {
  if (!editor.d?.pieces.length) return false;
  if (!editor.d.name || !st.id && /^내 코스 \d+$/.test(editor.d.name) && store.list().some(x => x.d.name === editor.d.name)) editor.rename(fresh());
  const f = editor.info.bad.size ? null : facts(editor.d), score = f?.sim.end === 'done' ? [f.r.fun, f.r.fear, f.r.sick] : null;
  const apart = quiet && !score && !!store.list().find(x => x.id === st.id)?.score;      // 완주한 코스를 고치다 말고 나가면, 저절로 저장하는 것이 완주한 것을 덮지 않게 따로 둔다
  if (apart) { st.id = null; editor.rename(`${editor.d.name.replace(/ 고치는 중$/, '').slice(0, 14).trim()} 고치는 중`); }
  const id = store.save(editor.d, { id: st.id, score, mission: st.mission?.id });
  if (!id) { if (!quiet) ui.toast(`이 기기에는 ${store.MOST}개까지 저장할 수 있습니다. 안 쓰는 코스를 지워 주세요.`); return false; }
  if (apart) ui.toast('완주한 코스는 그대로 두고, 고치던 것은 따로 저장했습니다.', { time: 5000 });
  st.id = id; st.dirty = false;
  if (!quiet) { ui.toast(store.works ? `‘${editor.d.name}’ 저장했습니다.` : '이 창에서는 저장이 막혀 있습니다. ‘친구에게 보내기’에서 주소를 받아 두세요.'); sound.play('pick'); }
  $('#name').textContent = editor.d.name;
  return true;
}
const keepWork = () => !(st.dirty && editor.d?.pieces.length && ['build', 'ride', 'result'].includes(st.mode)) || save(true);
/** 창이 숨거나 닫힐 때. 저장할 자리가 없으면 한 칸 따로 두었다가 다음에 열 때 되살린다. */
const hide = () => { if (!keepWork()) store.set('held', { code: encode(editor.d), mission: st.mission?.id }); };
addEventListener('pagehide', hide);
{ const h = store.get('held'), d = h && decode(h.code); if (d && store.save(d, { mission: h.mission })) store.set('held', null); }
const linkOf = d => `${location.origin}${location.pathname}#c=${encode(d)}`;
function share() {
  const d = st.mode === 'result' ? st.riding : editor.d;
  if (st.mode === 'build' || st.from === 'build') save(true);
  if (st.mode === 'build' && editor.info.bad.size) return ui.open('친구에게 보내기', `<div class="share">${art(d, { w: 300, h: 150 })}<p>빨간 조각을 고친 뒤 보낼 수 있습니다.</p><div class="row"><button type="button" class="btn mend" data-act="mend" data-icon="warn"><span>빨간 조각 고치기</span></button></div></div>`);
  ui.open('친구에게 보내기', `<div class="share">${art(d, { w: 300, h: 150 })}<p>주소를 받은 친구는 ‘${esc(nameOf(d)).replaceAll(' ', '&nbsp;')}’ 코스를 바로 탑니다.</p><input type="text" id="link" readonly aria-label="코스 주소" value="${esc(linkOf(d))}"><div class="row"><button type="button" class="btn main" data-act="copy" data-icon="copy"><span>주소 복사</span></button>${navigator.share ? '<button type="button" class="btn" data-act="send" data-icon="share"><span>보내기</span></button>' : ''}</div></div>`);
}
function fromHash() {
  const h = location.hash;
  if (!h.startsWith('#c=')) return false;
  const d = decode(h.slice(3));
  if (!d) { ui.toast('코스 주소가 잘못되었습니다. 주소를 끝까지 복사했는지 봐 주세요.', { time: 6000 }); return false; }
  st.shared = d; st.course = 0; st.night = !!d.night;
  return true;
}
addEventListener('hashchange', () => { ui.quiet(); hide(); if (fromHash()) home(0); });

function missions() {
  ui.open('설계 의뢰', `<ul class="list">${MISSIONS.map((m, i) => { const v = store.done(m.id); return `<li><button type="button" data-act="mission" data-id="${m.id}" data-done="${v !== null}"><i class="mark" ${v !== null ? 'data-icon="check"' : ''}>${v !== null ? '' : i + 1}</i><span><b>${m.name}</b><small>${m.ask}</small></span><em>${placeOf(m.place).name}</em></button></li>`; }).join('')}</ul>`, 'list');
}
function mine() {
  const all = store.list();
  ui.open('내 코스', all.length ? `<ul class="list mine">${all.map(x => `<li><button type="button" data-act="load" data-id="${x.id}">${art(x.d)}<span><b>${esc(nameOf(x.d))}</b><small>${x.score ? `<u>신남 ${x.score[0].toFixed(1)}</u> <u>무서움 ${x.score[1].toFixed(1)}</u>` : isClosed(x.d) ? '아직 타지 않음' : '만드는 중'}</small></span></button><button type="button" class="tool" data-act="forget" data-id="${x.id}" data-icon="trash" aria-label="${esc(x.d.name || '코스')} 지우기"></button></li>`).join('')}</ul>` : '<p class="empty">아직 저장한 코스가 없습니다.</p><button type="button" class="btn main full" data-act="home-new" data-icon="plus"><span>직접 만들기</span></button>', all.length ? 'list' : '');
}
function rename() {
  ui.open('코스 이름', `<form id="name-form"><input type="text" id="name-in" maxlength="20" value="${esc(editor.d.name)}" aria-label="코스 이름" placeholder="${esc(fresh())}" autocomplete="off"><button class="btn main"><span>정하기</span></button></form>`);
  const i = $('#name-in'); i.focus(); i.select();
  $('#name-form').onsubmit = e => { e.preventDefault(); editor.rename(cleanName(i.value) || fresh()); st.dirty = true; $('#name').textContent = editor.d.name; ui.close(); };
}

// ---------- 단추 ----------
const nudge = s => { const a = ui.now.adj, q = a?.defs[ui.now.key]; if (q) { value(ui.now.key, a.a[ui.now.key] + q.step * s); if (!editor.pend) editor.settle(); } };
function value(key, v) {
  if (editor.pend) editor.turn(key, v);
  else if (editor.sel === -1) { const q = BASE_DEFS[key]; editor.station({ [key]: Math.max(q.min, Math.min(q.max, v)) }); }
  else editor.change(key, v);
}
/** 의뢰를 연다. 만들다 만 것이 있으면 이어서 한다. */
function begin(m) {
  const x = store.done(m.id) === null && store.list().find(v => v.mission === m.id && v.d.pieces.length), anew = () => open({ ...blank(m.st), name: '', night: st.night ? 1 : 0 }, { mission: m });
  if (!x) return anew();
  open(x.d, { id: x.id, mission: m });
  ui.toast('만들던 코스를 이어서 엽니다.', { button: '새로 시작', on: anew });
}
const ACTS = {
  home: () => {
    ui.quiet();
    if (keepWork()) return home();
    ui.open('저장할 자리가 없습니다', `<div class="share"><p>이 기기에 ${store.MOST}개가 다 찼습니다. 안 쓰는 코스를 지우면 지금 코스를 저장할 수 있습니다.</p><div class="row"><button type="button" class="btn main" data-act="mine"><span>내 코스 정리</span></button><button type="button" class="btn" data-act="leave"><span>버리고 나가기</span></button></div></div>`);
  },
  leave: () => { st.dirty = false; home(); },
  insert: () => { st.insert = true; ui.hint(null); dress(); $('#tiles').scrollLeft = 0; measureInset(); if (!shown(editor.sel)) { const q = stage.track.parts.find(p => p.i === editor.sel), k = q.g.n * 3; follow({ x: q.g.p[k], y: q.g.p[k + 1], z: q.g.p[k + 2] }, q); } wake(); }, 'insert-off': () => { st.insert = false; ui.hint(null); dress(); wake(); },
  course: el => { sound.wake(); sound.play('tick'); course(+el.dataset.id); },
  'home-ride': () => ride(courses()[st.course].d, 'home'),
  'home-new': () => { sound.wake(); open({ ...blank(PLACES[0].st), night: st.night ? 1 : 0 }); },
  night: () => { sound.wake(); if (!st.night && !store.get('scare')) warn(() => lights(true)); else lights(!st.night); },
  scare: el => { store.set('scare', el.dataset.id); ui.close(); willing?.(); willing = null; },
  dark: () => { editor.set({ night: editor.d.night ? 0 : 1 }); mood(true); ui.toast(editor.d.night ? '불을 껐습니다. 만드는 동안은 어둡게만 보입니다.' : '불을 켰습니다.'); },
  under: () => { unpark(); dive(); }, dive: () => { const w = st.way; if (!w) return; if (w.got) pass(w.to, w.got); else if (w.how === 'look') { w.go = true; dress(); } }, 'dive-off': () => giveUp(),
  'home-edit': () => { const c = st.mode === 'result' ? st.riding : courses()[st.course].d; open({ ...clone(c), name: '' }, { touch: true }); },
  'home-mend': () => { open({ ...clone(courses()[st.course].d) }); ACTS.mend(); },
  missions, mine, rename, share,
  mission: el => begin(MISSIONS.find(x => x.id === el.dataset.id)),
  'mission-fold': () => fold(!st.fold),
  next: () => { keepWork(); const m = MISSIONS.find(x => store.done(x.id) === null); if (m) begin(m); },
  load: el => { const x = store.list().find(v => v.id === el.dataset.id); if (x) open(x.d, { id: x.id, mission: MISSIONS.find(m => m.id === x.mission) }); },
  forget: el => { const x = store.remove(el.dataset.id); mine(); $('#mine-count').textContent = store.list().length || ''; ui.toast('코스를 지웠습니다.', { button: '되돌리기', on: () => { store.put(x); if (ui.boxed) mine(); $('#mine-count').textContent = store.list().length; } }); },
  'box-close': () => ui.close(),
  copy: async () => { const i = $('#link'); try { await navigator.clipboard.writeText(i.value); } catch { i.select(); document.execCommand?.('copy'); } ui.close(); ui.toast('주소를 복사했습니다.'); },
  send: () => navigator.share({ title: document.title, url: $('#link').value }).catch(() => {}),
  tab: el => { if (el.dataset.tab !== 'train') unpark(); ui.now.tab = el.dataset.tab; sound.play('tick'); if (['decor', 'train'].includes(ui.now.tab) && editor.pend) editor.cancel(); ui.shelf(editor.d, editor.sel); if (!editor.pend) tell(null, null, editor.info); behind(); if (ui.now.tab === 'train') showTrain(); survey(); },
  tile: el => {
    sound.wake(); unpark();
    const x = TABS.flatMap(t => t.tiles ?? []).find(t => t.id === el.dataset.id);
    if (editor.pend?.id === x.id) return ACTS.commit();      // 같은 단추를 한 번 더 누르면 붙인다
    const p = editor.pick(x.k, x.a, x.id);
    if (p?.full) return ui.toast(`조각은 ${editor.MOST}개까지 붙일 수 있습니다.`);
    sound.play(p.res.ok ? 'pick' : 'no');
  },
  chip: el => {
    const k = el.dataset.key, a = ui.now.adj;
    if ('flip' in el.dataset) { value(k, 1 - a.a[k]); if (!editor.pend) editor.settle(); sound.play('tick'); return; }
    ui.now.key = k; for (const c of $('#chips').children) if (!('flip' in c.dataset)) c.setAttribute('aria-selected', c === el); ui.range();
  },
  value: ({ key, value: v }) => value(key, v),
  'value-end': () => { if (!editor.pend) editor.settle(); },
  less: () => nudge(-1), more: () => nudge(1),
  commit: () => { if (editor.pend && !editor.commit()) sound.play('no'); },
  bridge: () => {                                            // 커브나 오르막을 먼저 붙이고, 고르던 조각을 이어서 고른다
    const { k, id, via, first } = editor.pend;
    editor.cancel(); editor.pick(via.k, via.a, via.k); editor.pend.a = via.a;
    if (editor.commit()) editor.pick(k, first, id);
  },
  refit: () => { const { k, id, first } = editor.pend; editor.pick(k, first, id); },
  swap: () => { const x = TABS.flatMap(t => t.tiles ?? []).find(t => t.id === editor.pend.other), tab = TABS.find(t => t.tiles?.includes(x)); ui.now.tab = tab.id; editor.pick(x.k, x.a, x.id); sound.play('pick'); },
  unlast: () => { editor.cancel(); editor.remove(editor.strip(editor.d).pieces.length - 1); focusEnd(); },
  cancel: () => editor.cancel(), done: () => editor.select(null), remove: () => editor.remove(),
  undo: () => { editor.undo(); sound.play('tick'); }, redo: () => { editor.redo(); sound.play('tick'); },
  save: () => save(), join, ride: () => ride(editor.d, 'build'),
  decor: el => { const i = editor.decor(DECOR[el.dataset.id]); if (i === null) return; sound.play('pick'); if (editor.d.pieces[i].d & DECOR[el.dataset.id]) focusOn(i); },
  'train-kind': el => showTrain({ kind: +el.dataset.id }), 'train-color': el => showTrain({ color: +el.dataset.id }), 'train-cars': el => showTrain({ cars: +el.dataset.id }),
  'rail-color': el => { editor.set({ rail: +el.dataset.id }); sound.play('tick'); },
  roof: () => {
    const p = editor.pend && { ...editor.pend }, now = editor.d.open ? 0 : 1;
    if (p) editor.cancel();
    editor.set({ open: now }); surveyed = '';
    if (p) { editor.pick(p.k, p.a, p.id); }
    ui.toast(now ? '천장을 열었습니다. 30m까지 됩니다.' : '천장을 닫았습니다.'); sound.play('pick');
  },
  focus: () => { unpark(); focusEnd(); }, whole: () => { if (SMALL.matches && st.mission && !st.fold) fold(true); whole(); },
  mend: () => {                                              // 부딪힌 조각을 차례로 골라 보여 준다
    const reds = [...editor.info.bad.keys()], i = reds[(reds.indexOf(editor.sel) + 1) % reds.length];
    ui.close(); unpark(); sound.play('tick');
    if (editor.d.pieces[i]?.k === 'join') return join();
    editor.select(i); measureInset(); focusBad(i);
  },
  sound: () => { const v = sound.toggle(); store.set('sound', v); ui.sound(v); if (v) { sound.wake(); sound.play('tick'); } },
  calm: () => { st.calm = !st.calm; store.set('calm', st.calm); $('[data-act="calm"]').setAttribute('aria-pressed', st.calm); ui.toast(st.calm ? '흔들림을 줄였습니다.' : '흔들림 줄이기를 껐습니다.'); },
  view: el => { awake(); st.ride?.view(el.dataset.id); store.set('view', el.dataset.id); ui.view(el.dataset.id); },
  'ride-end': endRide,
  again: () => ride(st.riding, st.from), keep: () => back(), fix: el => back(Math.max(0, +el.dataset.id)),
};
for (const p of PLACES) ACTS[`place-${p.id}`] = () => { editor.station(p.st); editor.settle(); focusOn(-1); };
/** 열차를 보여 주느라 옮긴 카메라. 보기가 끝나면 그 전 자리로 돌아간다(그사이 손으로 돌렸으면 그대로 둔다). */
let parked = null;
function drop() { if (st.mode === 'build' && st.train) park(); if (parked && Object.entries(parked.to).every(([k, v]) => orbit.goal[k] === v)) Object.assign(orbit.goal, parked.from); parked = null; }
const unpark = () => { if (parked || st.train) { drop(); wake(1500); } };
const seat = () => st.train.set(stage.track, 1.88);
function showTrain(more) {                                   // 역에 세워 두고 보여 준다
  const from = parked && Object.entries(parked.to).every(([k, v]) => orbit.goal[k] === v) ? parked.from : { ...orbit.goal };
  if (more) { editor.train(more); sound.play('tick'); }
  trainFor(editor.d); seat();
  // 지붕과 벽에 가리지 않는 자리를 골라 옆에서 낮게 본다
  const t = stage.track, view = viewOf(t, solid), seats = [1.8, 1.4, 1, .6].map(s => t.at(s).p.slice()), c = t.at(1.25).p.slice(), a = Math.atan2(t.at(1.25).t[2], t.at(1.25).t[0]), span = Math.PI * 2;
  let best = null;
  const edge = W < 760 ? 60 : 0, room = insets(); room[1] += edge;      // 휴대폰은 오른쪽에 세로로 선 단추를 피한다
  const body = Array.from({ length: 9 }, (_, i) => t.at(Math.max(.05, 2.02 - i / 8 * (editor.d.train.cars * GAP + .02))).p.slice()).flatMap(q => [-.12, .12].flatMap(w => [0, .2].map(h => [q[0] - Math.sin(a) * w, q[1] + h, q[2] + Math.cos(a) * w])));      // 앞머리부터 꼬리까지 다 들어오는 거리에서 본다
  for (const turn of [.3, .45, .7, 1, 1.4]) for (const y of [a + turn, a - turn, a + Math.PI + turn, a + Math.PI - turn]) for (const pitch of [.16, .3, .45]) {
    const fit = orbit.frameOf(body, { yaw: y, pitch, inset: room, room: 1.1 }), far = Math.max(1.3, fit.far), off = edge / H * Math.tan(25 * Math.PI / 180) * Math.max(.5, far - Math.abs(Math.cos(y - a)) * editor.d.train.cars * GAP / 2), at = { x: fit.x + Math.sin(y) * off, y: fit.y, z: fit.z - Math.cos(y) * off };
    const p = [at.x + Math.cos(y) * Math.cos(pitch) * far, at.y + Math.sin(pitch) * far, at.z + Math.sin(y) * Math.cos(pitch) * far];
    if (p[1] > 2.9 || solid.roomAt(p[0], p[2]) !== solid.roomAt(c[0], c[2]) || solid.blocked(...p, false, .08)) continue;      // 다른 방에서는 닫힌 문이 가린다
    const v = seats.filter(q => view.sight(p, [q[0], q[1] + .12, q[2]])).length * 2 + turn * .8 - pitch * 2 - Math.max(0, far - 2) * .7 + (Math.cos(y - a) > 0 ? 1.8 : 0);      // 탄 사람의 얼굴이 보이는 앞쪽이 먼저
    if (!best || v > best.v) best = { v, ...at, pitch, far, yaw: y + Math.round((orbit.goal.yaw - y) / span) * span };
  }
  if (best) { const { v, ...to } = best; orbit.to(to); } else focusOn(-1);
  parked = { from, to: { ...orbit.goal } };
}

// 타는 동안 3초쯤 손대지 않으면 위의 단추를 흐리게 한다
let dozing = 0;
function awake() { const h = $('#hud'); h.removeAttribute('data-dim'); clearTimeout(dozing); dozing = setTimeout(() => { if (st.mode === 'ride') h.setAttribute('data-dim', ''); }, 3000); }
for (const e of ['pointerdown', 'pointermove', 'keydown']) addEventListener(e, () => { if (st.mode === 'ride') awake(); }, { passive: true });

addEventListener('keydown', e => {
  if (ui.boxed || e.target.matches?.('input[type=text]')) return;
  const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey, go = f => { e.preventDefault(); f(); };
  if (st.mode === 'build') {
    if (ctrl && k === 'z') return go(() => e.shiftKey ? editor.redo() : editor.undo());
    if (ctrl && k === 'y') return go(() => editor.redo());
    if (ctrl && k === 's') return go(() => save());
    if (ctrl || e.altKey) return;
    if (k === 'enter' && editor.pend && !e.target.closest('button')) return go(ACTS.commit);
    if (k === 'escape') return go(() => editor.pend ? editor.cancel() : st.roof ? ACTS['dive-off']() : editor.select(null));
    if ((k === 'delete' || k === 'backspace') && editor.sel >= 0 && editor.sel !== null) return go(() => editor.remove());
    if ((k === '[' || k === ']') && !editor.pend) { const n = editor.d.pieces.length, i = editor.sel ?? (k === ']' ? -2 : n); return go(() => { let j = i; do j += k === ']' ? 1 : -1; while (editor.d.pieces[j]?.k === 'join'); if (j >= -1 && j < n) { editor.select(j); focusOn(j); } }); }      // 레일을 차례로 고른다
    if (k === 'f') return go(focusEnd);
    if (k === 'g') return go(() => whole());
  } else if (st.mode === 'ride') {
    if (k === 'escape') return go(endRide);
    if ('1234'.includes(k) && k) return ACTS.view($('#views').children[+k - 1]);
  }
  if (k === 'm' && !ctrl) ACTS.sound();
});

// ---------- 시작 ----------
layout();
fromHash();
home();
ui.progress(1);
layout();
(async () => { 
  let left = world.data.spaces.map(s => s.id);
  for (const wait of [0, 3000, 15000]) {                    // 못 받은 방은 조금 뒤에 다시 받는다
    if (wait && left.length) await new Promise(r => setTimeout(r, wait));
    const miss = [];
    for (const id of left) { try { await world.addSpace(id); wake(); } catch (e) { miss.push(id); console.warn('[코스터] 방의 물건을 받지 못했습니다.', id, e); } }
    left = miss;
  }
})();
window.__coaster = { haunt, roofs, code: encode, decode, st, editor, world, stage, solid, orbit, camera, sound, store, facts, cover: () => coverOf(solid, orbit.goal, eyes()), get frames() { return frames; }, get ride() { return st.ride; } };      // 자동 시험이 들여다보는 곳
