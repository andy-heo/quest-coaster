// 소리는 모두 여기서 만든다. 받아 오는 소리 파일은 없다.
export function makeSound(on = true) {
  let c = null, out, noise, run = null, wet = 0, gloom = null;
  const now = () => c.currentTime, note = (n) => 440 * 2 ** ((n - 69) / 12);
  function wake() {
    if (c) { if (c.state === 'suspended') c.resume().catch(() => {}); return !!c; }
    const A = window.AudioContext || window.webkitAudioContext;
    if (!A) return false;
    try {
      c = new A();
      const press = c.createDynamicsCompressor(); press.threshold.value = -14; press.ratio.value = 5;
      out = c.createGain(); out.gain.value = on ? .8 : 0; out.connect(press); press.connect(c.destination);
      noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
      const d = noise.getChannelData(0); let b = 0;
      for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = .97 * b + .03 * w; d[i] = w * .55 + b * 3; }
      for (let i = 0; i < 900; i++) d[i] = d[i] * i / 900 + d[d.length - 900 + i] * (1 - i / 900);
    } catch { c = null; return false; }
    return true;
  }
  const tone = (f, at, len, { type = 'sine', gain = .2, to = f, attack = .005 } = {}) => {
    const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, at); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + len);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + attack); g.gain.exponentialRampToValueAtTime(.0004, at + len);
    o.connect(g).connect(out); o.start(at); o.stop(at + len + .02);
  };
  const hiss = (at, len, { f = 1200, to = f, q = .8, gain = .3, type = 'bandpass', attack = .004 } = {}) => {
    const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = noise; s.loop = true; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, at); b.frequency.exponentialRampToValueAtTime(to, at + len);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + attack); g.gain.exponentialRampToValueAtTime(.0004, at + len);
    s.connect(b).connect(g).connect(out); s.start(at, Math.random()); s.stop(at + len + .02);
  };
  /** 이어지는 소리 하나: 잡음 → 거름 → 크기 */
  const bed = (type, f, q) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = noise; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b).connect(g).connect(out); s.start(0, Math.random()); return { s, b, g }; };
  /** 어긋난 현악기처럼 긁는 소리 하나 */
  const scrape = (f, at, len, gain, to = f) => { const o = c.createOscillator(), w = c.createOscillator(), wg = c.createGain(), b = c.createBiquadFilter(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, at); o.frequency.exponentialRampToValueAtTime(to, at + len); w.frequency.value = 7 + Math.random() * 3; wg.gain.value = f * .012; w.connect(wg).connect(o.frequency); b.type = 'bandpass'; b.frequency.value = f * 2.1; b.Q.value = .7; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + .015); g.gain.setValueAtTime(gain, at + len * .45); g.gain.exponentialRampToValueAtTime(.0004, at + len); o.connect(b).connect(g).connect(out); o.start(at); w.start(at); o.stop(at + len + .02); w.stop(at + len + .02); };
  const thump = (t, gain) => { tone(58, t, .17, { gain, to: 34, attack: .012 }); tone(50, t + .23, .2, { gain: gain * .7, to: 30, attack: .012 }); };
  const PLAY = {
    // 밤의 소리
    powerdown: t => { tone(210, t, 1.5, { gain: .16, type: 'sawtooth', to: 24, attack: .02 }); tone(105, t, 1.6, { gain: .2, to: 20, attack: .02 }); hiss(t, 1.2, { f: 1800, to: 90, gain: .16, q: .6 }); },
    clunk: t => { tone(150, t, .09, { gain: .34, to: 52 }); hiss(t, .05, { f: 1900, to: 600, gain: .28, q: .8 }); hiss(t + .02, .22, { f: 420, to: 160, gain: .1, q: 1.2 }); },
    lamp: t => { tone(1900, t, .03, { gain: .05, type: 'square' }); tone(120, t + .02, .3, { gain: .05, type: 'sawtooth' }); },
    heart: t => thump(t, .24), heartfast: t => thump(t, .42),
    whisper: t => { for (let i = 0; i < 5; i++) hiss(t + i * .13 + Math.random() * .05, .16, { f: 2100 + Math.random() * 2600, gain: .075, q: 5, attack: .05 }); },
    creak: t => { for (let i = 0; i < 9; i++) tone(210 + i * 17 + Math.random() * 26, t + i * .055, .06, { gain: .07, type: 'sawtooth', to: 170 + i * 15 }); scrape(311, t + .05, 1.1, .05, 296); },
    sting: t => { for (const [f, g] of [[466, .17], [494, .17], [698, .15], [740, .15], [1397, .09]]) scrape(f, t, 1.15, g, f * 1.05); hiss(t, .35, { f: 3200, to: 700, gain: .4, q: .5 }); tone(74, t, .8, { gain: .5, to: 32 }); },
    thunder: t => { hiss(t + .35, 2.6, { f: 260, to: 60, gain: .75, q: .5, type: 'lowpass', attack: .09 }); hiss(t + .3, .35, { f: 900, to: 200, gain: .3, q: .4, attack: .02 }); tone(48, t + .4, 1.8, { gain: .3, to: 26, attack: .1 }); },
    static: t => { hiss(t, .9, { f: 5200, to: 3800, gain: .12, q: .4, type: 'highpass', attack: .01 }); tone(15200, t, .5, { gain: .01 }); },
    musicbox: t => [[76, 0], [83, .5], [81, 1], [79, 1.5], [76, 2.25], [78, 2.75], [71, 3.25], [75, 4.1]].forEach(([n, d], i) => { const f = note(n) * (1 - .004 * i); tone(f, t + d, 1.2, { gain: .055 }); tone(f * 3.01, t + d, .3, { gain: .016 }); }),
    // 낮에도 나는 소리
    whoosh: t => { hiss(t, .34, { f: 520, to: 1500, gain: .5, q: .7, attack: .07 }); hiss(t + .1, .3, { f: 260, to: 120, gain: .4, q: .8, type: 'lowpass', attack: .05 }); },
    tick: t => tone(1500, t, .035, { gain: .07, type: 'triangle' }),
    pick: t => { tone(note(76), t, .07, { gain: .11, type: 'triangle' }); tone(note(83), t + .05, .09, { gain: .09, type: 'triangle' }); },
    place: t => { hiss(t, .06, { f: 900, to: 300, gain: .35 }); tone(210, t, .11, { gain: .3, to: 120 }); tone(note(79), t + .05, .16, { gain: .1, type: 'triangle' }); },
    no: t => { tone(190, t, .11, { gain: .18, type: 'square', to: 150 }); tone(150, t + .11, .16, { gain: .15, type: 'square', to: 110 }); },
    remove: t => { tone(520, t, .14, { gain: .14, type: 'triangle', to: 180 }); hiss(t, .09, { f: 2200, to: 700, gain: .12 }); },
    join: t => [67, 71, 74, 79].forEach((n, i) => tone(note(n), t + i * .075, .28, { gain: .14, type: 'triangle' })),
    bell: t => [[84, 0], [88, .16]].forEach(([n, d]) => { tone(note(n), t + d, .9, { gain: .16 }); tone(note(n) * 2.76, t + d, .35, { gain: .05 }); }),
    boost: t => { hiss(t, .7, { f: 300, to: 3600, gain: .5, q: .6, attack: .08 }); tone(90, t, .6, { gain: .2, type: 'sawtooth', to: 420, attack: .05 }); },
    splash: t => { hiss(t, .95, { f: 2600, to: 500, gain: .65, q: .35, type: 'lowpass', attack: .03 }); hiss(t + .08, .6, { f: 5200, to: 2400, gain: .2, q: .5, type: 'highpass', attack: .05 }); },
    brake: t => { hiss(t, .55, { f: 3400, to: 1500, gain: .17, q: 3, attack: .04 }); },
    pop: t => { hiss(t, .16, { f: 700, to: 2600, gain: .6, q: .5 }); tone(160, t, .15, { gain: .35, to: 60 }); },
    shutter: t => { hiss(t, .03, { f: 3800, gain: .4 }); hiss(t + .07, .045, { f: 2500, gain: .35 }); },
    crash: t => { hiss(t, .5, { f: 900, to: 160, gain: .8, q: .4, type: 'lowpass' }); tone(120, t, .35, { gain: .45, to: 38 }); },
    good: t => [72, 76, 79, 84].forEach((n, i) => { tone(note(n), t + i * .1, .5, { gain: .14, type: 'triangle' }); tone(note(n - 12), t + i * .1, .4, { gain: .07 }); }),
    sad: t => [67, 64, 60].forEach((n, i) => tone(note(n), t + i * .17, .3, { gain: .13, type: 'triangle' })),
  };
  return {
    wake,
    get on() { return on; },
    toggle(v = !on) { on = v; if (c) out.gain.setTargetAtTime(on ? .8 : 0, now(), .03); return on; },
    play(name) { if (on && c && c.state === 'running') PLAY[name]?.(now() + .005); },
    /** 달리는 소리를 켠다. */
    start() { if (!wake() || run) return; run = { roll: bed('bandpass', 240, .7), joint: bed('bandpass', 900, 1.6), wind: bed('highpass', 1400, .4), hum: null, link: 0, far: 0 }; const o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = 50; g.gain.value = 0; o.connect(g).connect(out); o.start(); run.hum = { o, g }; },
    /** 매 장면: 속도(m/s), 놓인 조각, 가까이 듣는 정도(0~1), 앞 장면부터 지난 시간(초) */
    ride(v, k, chain, near = 1, dt = 1 / 60) {
      if (!run) return;
      const t = now(), set = (p, x, s = .05) => p.setTargetAtTime(x, t, s), a = Math.min(1, v / 4.5);
      set(run.roll.b.frequency, 150 + v * 130); set(run.roll.g.gain, near * (.04 + a * .5) * (v > .05 ? 1 : 0));
      set(run.joint.b.frequency, 700 + v * 260); set(run.joint.g.gain, near * a * .16 * (.55 + .45 * Math.sin(run.far * 54)));
      set(run.wind.g.gain, near * a * a * .3); set(run.wind.b.frequency, 900 + v * 420);
      set(run.hum.o.frequency, 38 + v * 26); set(run.hum.g.gain, near * a * .2);
      run.far += v * dt;
      if (chain && v > .2) { run.link += v * dt; if (run.link > .085) { run.link = 0; hiss(t + .004, .03, { f: 2300 + Math.random() * 400, gain: .26 * near, q: 2.5 }); tone(330, t + .004, .025, { gain: .1 * near, type: 'square' }); } }
      wet = k === 'splash' && v > .5 ? wet + dt : 0;
      if (wet > .23) { wet = 0; hiss(t, .3, { f: 2400, to: 900, gain: .28 * near, q: .4, type: 'lowpass', attack: .03 }); }
    },
    stop() { if (!run) return; const t = now(); for (const b of [run.roll, run.joint, run.wind]) { b.g.gain.setTargetAtTime(0, t, .06); b.s.stop(t + .5); } run.hum.g.gain.setTargetAtTime(0, t, .06); run.hum.o.stop(t + .5); run = null; },
    /** 불 꺼진 학원의 낮은 울림. 0 이면 끈다 */
    night(k) {
      if (!k) { if (gloom) { const t = now(), g = gloom; gloom = null; g.g.gain.setTargetAtTime(0, t, .25); for (const s of g.all) s.stop(t + 1.6); } return; }
      if (!c || c.state !== 'running') { if (!c) return; }
      if (!gloom) {
        const g = c.createGain(), b = c.createBiquadFilter(), all = []; g.gain.value = 0; b.type = 'lowpass'; b.frequency.value = 210; b.connect(g).connect(out);
        for (const [f, v] of [[41.2, .5], [43.1, .36], [61.8, .2], [87.6, .07]]) { const o = c.createOscillator(), h = c.createGain(); o.type = 'sawtooth'; o.frequency.value = f; h.gain.value = v; o.connect(h).connect(b); o.start(); all.push(o); }
        const s = c.createBufferSource(), n = c.createBiquadFilter(), h = c.createGain(), w = c.createOscillator(), wg = c.createGain(); s.buffer = noise; s.loop = true; n.type = 'bandpass'; n.frequency.value = 340; n.Q.value = 3; h.gain.value = .5; w.frequency.value = .11; wg.gain.value = 170; w.connect(wg).connect(n.frequency); s.connect(n).connect(h).connect(g); s.start(); w.start(); all.push(s, w);      // 창틈의 바람
        gloom = { g, all };
      }
      gloom.g.gain.setTargetAtTime(.20 * k, now(), .6);
    },
    quiet(v) { if (c) v ? c.suspend().catch(() => {}) : c.resume().catch(() => {}); },
  };
}
