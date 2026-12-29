// 화면의 단추와 판. 게임의 흐름은 main.js, 설계의 내용은 editor.js 가 맡는다.
import { TYPES, DECOR } from './core/pieces.js';
import { BIG } from './core/track.js';
import { decorArt, nightArt, pieceArt, underArt } from './art.js';
import { drawIcons, icon } from './icons.js';
import { KINDS, TRAIN_COLORS } from './view/train.js';
import { RAIL_COLORS } from './view/rails.js';
import { VIEWS } from './ride.js';

export const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]), hex = c => `#${c.toString(16).padStart(6, '0')}`;
export { esc };

/** 조각 단추들. id 는 단추의 이름, k 는 조각, a 는 다르게 시작하는 값 */
export const TABS = [
  { id: 'rail', name: '레일', tiles: [{ id: 'up', k: 'up' }, { id: 'drop', k: 'drop' }, { id: 'curve', k: 'curve' }, { id: 'hills', k: 'hills' }, { id: 'straight', k: 'straight' }, { id: 'down', k: 'down' }, { id: 'tight', k: 'curve', name: '급커브', a: { r: 45, ang: 135, bank: 60 } }, { id: 'sway', k: 'sway' }, { id: 'helix', k: 'helix' }] },
  { id: 'flip', name: '뒤집기', tiles: ['loop', 'cork', 'roll', 'zerog', 'immel', 'dive', 'cobra'].map(k => ({ id: k, k })) },
  { id: 'gear', name: '장치', tiles: ['boost', 'splash', 'brake', 'hold'].map(k => ({ id: k, k })) },
  { id: 'decor', name: '꾸미기' }, { id: 'train', name: '열차' },
];
export const DECOR_NAME = { tunnel: '터널', rings: '빛 고리', confetti: '색종이', flame: '불꽃', bubbles: '비눗방울', photo: '탑승 사진' };
const metre = v => { const m = Math.round(v / 100 * BIG * 10) / 10; return `${m}m`; };
export const show = (q, v) => ({ cm: metre, deg: x => `${x}°`, side: x => x ? '오른쪽' : '왼쪽', chain: x => x ? '있음' : '없음', n: x => `${x}번`, v: x => `시속 ${x}km`, sec: x => `${x}초` })[q.unit](v);

export function makeUi(act) {
  drawIcons(document.body);
  const now = { tab: 'rail', key: null, tiles: {}, dead: {}, adj: null, keyed: false };
  // 누르기 시작한 단추와 떼고 나서 눌린 단추가 다르면(그사이 판이 움직였으면) 듣지 않는다. 키보드로 누른 것은 detail 이 0
  const same = e => { const b = e?.closest?.('button,input,dialog,canvas'); return b && [b.id, b.dataset.act, b.dataset.id, b.dataset.key, b.dataset.tab].join('|'); };
  let began;
  document.addEventListener('pointerdown', e => { began = same(e.target); }, true);
  document.addEventListener('click', e => { if (e.detail && began !== undefined && same(e.target) !== began) { e.stopPropagation(); e.preventDefault(); } }, true);
  // 잇달아 두 번 두드린 둘째가, 그사이 바뀐 화면의 다른 단추를 누르지 않게 한다
  let tapped = { t: -1e4 };
  document.addEventListener('click', e => {
    now.keyed = !e.detail;
    if (!e.detail) return;
    const k = same(e.target), quick = e.timeStamp - tapped.t < 400 && Math.hypot(e.clientX - tapped.x, e.clientY - tapped.y) < 20 && k !== tapped.k;
    if (quick) { e.stopPropagation(); e.preventDefault(); } else tapped = { t: e.timeStamp, x: e.clientX, y: e.clientY, k };
  }, true);
  document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) act(b.dataset.act, b); });

  // ---------- 조각 띠 ----------
  $('#tabs').innerHTML = TABS.map(t => `<button type="button" role="tab" data-act="tab" data-tab="${t.id}">${t.name}</button>`).join('');
  function shelf(d, sel) {
    const t = TABS.find(x => x.id === now.tab), box = $('#tiles'), at = box.dataset.tab === t.id ? box.scrollLeft : 0;
    for (const b of $('#tabs').children) b.setAttribute('aria-selected', b.dataset.tab === now.tab);
    // 한눈에 다 보이는 넓은 화면에서는 단추의 자리를 바꾸지 않는다. 폰에서는 밀어야 보이니 붙일 수 있는 것부터 앞에 둔다
    const fixed = innerWidth >= 740;
    const rank = x => now.tiles[x.id] === false ? 2 : now.dead[x.id] ? 1 : 0;
    if (t.tiles) box.innerHTML = [...t.tiles].sort((a, b) => fixed ? 0 : rank(a) - rank(b)).map(x => `<button type="button" class="tile" data-act="tile" data-id="${x.id}" data-off="${now.tiles[x.id] === false}" data-dead="${!!now.dead[x.id]}" aria-pressed="${now.on === x.id}" ${now.dead[x.id] ? 'title="붙이면 다음 길이 막힙니다"' : ''}>${pieceArt(x.k, x.a)}<span>${x.name ?? TYPES[x.k].name}</span></button>`).map((h, i) => t.id === 'rail' && i === 3 ? `<button type="button" class="tile" data-act="under" aria-pressed="${!!now.diving}">${underArt()}<span>${now.diving ? '그만 찾기' : '가구 밑으로'}</span></button>${h}` : h).join('');
    else if (t.id === 'decor') { const q = d.pieces[sel ?? act.last?.()]; box.innerHTML = `<button type="button" class="tile" data-act="dark" aria-pressed="${!!d.night}">${nightArt()}<span>불 끄기</span></button>` + Object.entries(DECOR_NAME).map(([k, n]) => `<button type="button" class="tile" data-act="decor" data-id="${k}" aria-pressed="${!!(q?.d & DECOR[k])}" ${q ? '' : 'disabled'}>${decorArt(k)}<span>${n}</span></button>`).join(''); }
    else {
      const chip = (a, i, on, body, label) => `<button type="button" class="pick" data-act="${a}" data-id="${i}" aria-pressed="${on}" ${label ? `aria-label="${label}"` : ''}>${body}</button>`;
      box.innerHTML = `<div class="set"><b>모양</b><div>${KINDS.map((k, i) => chip('train-kind', i, d.train.kind === i, k.name)).join('')}</div></div>
        <div class="set"><b>열차 색</b><div>${TRAIN_COLORS.map(([n, c], i) => chip('train-color', i, d.train.color === i, `<i style="background:${hex(c)}"></i>`, n)).join('')}</div></div>
        <div class="set"><b>레일 색</b><div>${RAIL_COLORS.map((c, i) => chip('rail-color', i, d.rail === i, `<i style="background:${hex(c.spine)}"></i>`, c.name)).join('')}</div></div>
        <div class="set"><b>칸 수</b><div>${[2, 3, 4, 5, 6].map(n => chip('train-cars', n, d.train.cars === n, n, `${n}칸`)).join('')}</div></div>`;
    }
    box.dataset.tab = t.id; box.scrollLeft = at;
  }

  // ---------- 값 고치기 ----------
  /** spec: {title, defs: {key: 정의}, a, say, bad, fix: {text, act}, acts: [{act, text, icon, cls, off}]} */
  function adjust(spec) {
    const el = $('#adjust');
    now.adj = spec;
    if (!spec) now.of = null;
    el.hidden = !spec;
    document.body.toggleAttribute('data-adjust', !!spec && !spec.plain); document.body.toggleAttribute('data-plain', !!spec?.plain);      // plain: 바꿀 값이 없는 한 줄짜리 판
    if (!spec) return;
    const keys = Object.keys(spec.defs), slides = keys.filter(k => !['side', 'chain'].includes(spec.defs[k].unit));
    if (now.of !== spec.title || !slides.includes(now.key)) now.key = slides[0] ?? null;      // 다른 조각을 고르면 그 조각의 첫 값부터
    now.of = spec.title;
    $('#adjust-name').textContent = spec.title;
    say(spec);
    $('#places').hidden = !spec.places; el.toggleAttribute('data-places', !!spec.places); $('#adjust-acts').dataset.many = spec.acts.length;
    if (spec.places) $('#places').innerHTML = spec.places.map(p => `<button type="button" class="chip go" data-act="place-${p.id}" aria-pressed="${p.id === spec.here}"><b>${p.name}</b></button>`).join('');
    $('#chips').innerHTML = keys.map(k => { const q = spec.defs[k], flip = ['side', 'chain'].includes(q.unit); return `<button type="button" class="chip" data-act="chip" data-key="${k}" ${flip ? 'data-flip' : `role="tab" aria-selected="${k === now.key}"`}><i>${q.name}</i><b>${show(q, spec.a[k])}</b></button>`; }).join('');
    $('#chips').hidden = !keys.length;
    range();
    $('#adjust-acts').innerHTML = spec.acts.map(a => `<button type="button" class="btn ${a.cls ?? ''}" data-act="${a.act}" ${a.off ? 'disabled' : ''}>${a.icon ? icon(a.icon) : ''}<span>${a.text}</span></button>`).join('');
  }
  function say({ say, bad, fix }) {
    const p = $('#adjust-say'); p.textContent = say ?? ''; p.dataset.kind = bad ?? '';
    const b = $('#adjust-fix'); b.hidden = !fix; if (fix) { b.textContent = fix.text; b.dataset.act = fix.act; }
  }
  function range() {
    const s = now.adj, q = s?.defs[now.key], r = $('#range');
    $('#slide').hidden = !q;
    if (!q) return;
    r.min = q.min; r.max = q.max; r.step = q.step; r.value = s.a[now.key]; r.setAttribute('aria-label', q.name); r.setAttribute('aria-valuetext', show(q, s.a[now.key]));
    r.style.setProperty('--at', `${(s.a[now.key] - q.min) / (q.max - q.min) * 100}%`);
  }
  // 끄는 동안은 한 장면에 한 번만 다시 만든다
  let pull = 0;
  const drag = () => { cancelAnimationFrame(pull); pull = 0; act('value', { key: now.key, value: +$('#range').value }); };
  $('#range').addEventListener('input', () => { pull ||= requestAnimationFrame(drag); });
  $('#range').addEventListener('change', () => { if (pull) drag(); act('value-end'); });

  // ---------- 알림과 창 ----------
  let timer = 0;
  const box = $('#box');
  function toast(text, { button = null, on: press = null, time = button ? 9000 : 3200 } = {}) {
    const t = $('#toast'), b = t.querySelector('button');
    clearTimeout(timer); document.body.toggleAttribute('data-toast', true);
    const say = t.querySelector('span'); say.textContent = text; say.style.width = ''; b.hidden = !button; b.textContent = button ?? ''; b.onclick = () => { quiet(); press?.(); };
    (box.open ? box : document.body).append(t); // 창이 떠 있으면 창 안에 두어야 누를 수 있다
    t.hidden = false; more();
    const lines = document.createRange(); lines.selectNodeContents(say); const wide = [...lines.getClientRects()].map(r => r.width);      // 줄이 바뀌면 상자를 글 너비에 맞춘다
    if (wide.length > 1) say.style.width = `${Math.ceil(Math.max(...wide) / (say.currentCSSZoom ?? 1)) + 1}px`;
    timer = setTimeout(quiet, time);
  }
  const quiet = () => { $('#toast').hidden = true; document.body.toggleAttribute('data-toast', false); more(); };
  let hinting = 0;
  box.addEventListener('click', e => { if (e.target === box) box.close(); });
  box.addEventListener('close', () => document.body.append($('#toast')));
  function open(title, body, kind = '') { $('#box-title').textContent = title; $('#box-body').innerHTML = body; drawIcons($('#box-body')); box.dataset.kind = kind; if (!box.open) box.showModal(); $('#box-body').scrollTop = 0; more(); }
  /** 아래로 더 있을 때만 끝을 흐리게 */
  const more = () => { const b = $('#box-body'); box.toggleAttribute('data-more', b.scrollHeight - b.clientHeight - b.scrollTop > 6); };
  $('#box-body').addEventListener('scroll', more, { passive: true }); addEventListener('resize', more);

  // ---------- 타는 동안 ----------
  const ICONS = { front: 'seat', chase: 'follow', side: 'side', free: 'free' };
  $('#views').innerHTML = VIEWS.map(v => `<button type="button" class="tool" data-act="view" data-id="${v.id}" title="${v.name}" aria-label="${v.name}">${icon(ICONS[v.id])}<span>${v.name}</span></button>`).join('');
  const text = (e, v) => { if (e.textContent !== v) e.textContent = v; }, kmh = $('#kmh'), tall = $('#tall'), gee = $('#gee'), bar = $('#run-now');

  return {
    now, shelf, adjust, say, range, toast, open, close: () => box.open && box.close(), get boxed() { return box.open; },
    state(s) { document.body.dataset.state = s; },
    progress(k, words) { $('#load-bar').style.transform = `scaleX(${k})`; if (words) $('#load-text').textContent = words; },
    fail(words) { $('#load-text').textContent = words; $('.bar').hidden = true; $('#load-again').hidden = false; $('#load-again').onclick = () => location.reload(); },
    /** 한 줄 안내. stay 가 아니면 6초쯤 뒤에 사라져 코스를 가리지 않는다(같은 말은 다시 띄우지 않는다). */
    hint(words, stay = false) {
      const h = $('#hint');
      if (!words) { h.hidden = true; h.textContent = ''; clearTimeout(hinting); return; }
      if (h.textContent === words) return;
      h.textContent = words; h.hidden = false;
      clearTimeout(hinting); if (!stay) hinting = setTimeout(() => { h.hidden = true; }, 6000);
    },
    quiet,
    view(id) { for (const b of $('#views').children) b.setAttribute('aria-pressed', b.dataset.id === id); },
    gauge(v, y, g, k) { text(kmh, String(Math.round(v))); text(tall, y.toFixed(1)); text(gee, (Math.round(g * 10) / 10).toFixed(1)); bar.style.transform = `scaleX(${k})`; },
    call(words) { const c = $('#call'); if (!words) { c.classList.remove('on'); return; } c.textContent = words; c.classList.remove('on'); void c.offsetWidth; c.classList.add('on'); },
    flash() { const f = $('#flash'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on'); },
    sound(on) { for (const b of document.querySelectorAll('[data-act="sound"]')) { b.querySelector('.icon').outerHTML = icon(on ? 'sound' : 'mute'); b.setAttribute('aria-label', on ? '소리 끄기' : '소리 켜기'); } },
  };
}
