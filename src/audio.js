// Fully synthesized soundtrack and effects. No audio files.
// Reverb tail, generated at load so starting a game does not stall.
const IR = [0, 1].map(() => Float32Array.from({ length: 96000 }, (_, i) => (Math.random() * 2 - 1) * (1 - i / 96000) ** 3));
let ac, master, music, sfx, verb, delay, noiseBuf, timer, next = 0, step = 0;
export const mix = { music: 0.7, sfx: 0.8 };
export const mood = { intensity: 0, boss: false };
const hz = (n) => 440 * 2 ** ((n - 69) / 12);
const CH = [[38, 57, 62, 65, 69], [34, 58, 62, 65, 70], [41, 57, 60, 65, 69], [36, 55, 60, 64, 67], [38, 57, 62, 65, 72], [43, 58, 62, 67, 70], [34, 58, 62, 65, 74], [33, 57, 61, 64, 69]];

let held = false; // paused or in a background tab: gestures must not restart the sound
export const running = () => ac?.state === 'running';
export function unlock() {
  if (ac) { if (!held) ac.resume(); return; }
  try { ac = new AudioContext({ latencyHint: 'interactive' }); } catch { return; }
  const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.connect(ac.destination);
  master = ac.createGain(); master.gain.value = 0.85; master.connect(comp);
  music = ac.createGain(); sfx = ac.createGain(); music.connect(master); sfx.connect(master); apply();
  noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const ir = ac.createBuffer(2, 96000, ac.sampleRate); IR.forEach((d, c) => ir.copyToChannel(d, c));
  const cv = ac.createConvolver(); cv.buffer = ir; verb = ac.createGain(); verb.gain.value = 0.4; verb.connect(cv); cv.connect(master);
  delay = ac.createDelay(1); delay.delayTime.value = 0.4286; const fb = ac.createGain(); fb.gain.value = 0.42; delay.connect(fb); fb.connect(delay); delay.connect(music);
  next = ac.currentTime + 0.1; timer = setInterval(tick, 60);
}
export function apply() { if (ac) { music.gain.setTargetAtTime(mix.music * 0.62, ac.currentTime, 0.05); sfx.gain.setTargetAtTime(mix.sfx * 0.8, ac.currentTime, 0.05); } }
export function suspend(on) { held = on; if (ac) on ? ac.suspend() : ac.resume(); }

function tone(t, f, d, g, type = 'sine', o = {}) {
  const os = ac.createOscillator(), a = ac.createGain(); os.type = type; os.frequency.setValueAtTime(f, t); if (o.to) os.frequency.exponentialRampToValueAtTime(Math.max(o.to, 1), t + (o.glide ?? d)); if (o.det) os.detune.value = o.det;
  a.gain.setValueAtTime(0.0001, t); a.gain.linearRampToValueAtTime(g, t + (o.at ?? 0.004)); a.gain.exponentialRampToValueAtTime(0.0001, t + d);
  let n = os; if (o.lp) { const l = ac.createBiquadFilter(); l.type = 'lowpass'; l.Q.value = o.q ?? 1; l.frequency.setValueAtTime(o.lp, t); if (o.lpTo) l.frequency.exponentialRampToValueAtTime(o.lpTo, t + d); n.connect(l); n = l; }
  n.connect(a); a.connect(o.out ?? sfx); if (o.rev) { const s = ac.createGain(); s.gain.value = o.rev * (o.out === music ? mix.music : mix.sfx); a.connect(s); s.connect(verb); } if (o.echo) a.connect(delay);
  os.start(t); os.stop(t + d + 0.02);
}
function hiss(t, d, g, f0, f1, o = {}) {
  const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const l = ac.createBiquadFilter(); l.type = o.type ?? 'lowpass'; l.Q.value = o.q ?? 0.8; l.frequency.setValueAtTime(f0, t); l.frequency.exponentialRampToValueAtTime(f1, t + d);
  const a = ac.createGain(); a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(0.0001, t + d); s.connect(l); l.connect(a); a.connect(o.out ?? sfx); if (o.rev) { const r = ac.createGain(); r.gain.value = o.rev * mix.sfx; a.connect(r); r.connect(verb); }
  s.start(t, Math.random()); s.stop(t + d + 0.02);
}
function tick() {
  if (ac.state !== 'running') return; if (next < ac.currentTime - 0.3) next = ac.currentTime + 0.05;
  while (next < ac.currentTime + 0.18) { seq(next, step); next += 60 / 105 / 4; step++; }
}
function seq(t, s) {
  const bar = Math.floor(s / 16), b = s % 16, I = mood.intensity, c = CH[bar % 8], out = music;
  if (b === 0) { for (let i = 1; i < 5; i++) for (const det of [-9, 8]) tone(t, hz(c[i] - (mood.boss ? 12 : 0)), 2.7, 0.028, 'sawtooth', { at: 0.5, lp: 480 + I * 900, lpTo: 300, det, out, rev: 0.5 }); tone(t, hz(c[0] - 12), 2.4, 0.2, 'sine', { at: 0.05, out }); }
  if (I > 0.15 && b % 2 === 0 && b !== 0) tone(t, hz(c[0] + (b === 14 ? 12 : 0)), 0.22, 0.14, 'sawtooth', { lp: 260 + I * 700, lpTo: 110, q: 5, out });
  const arp = [1, 3, 2, 4, 3, 1, 4, 2]; if ((I > 0.05 ? b % 2 === 0 : b % 4 === 2) && (bar * 5 + b) % 7 !== 3) tone(t, hz(c[arp[(b / 2 + bar) % 8 | 0]] + (I > 0.6 && b % 8 === 6 ? 24 : 12)), 0.35, 0.05 + I * 0.02, 'triangle', { lp: 2600, out, echo: true, rev: 0.4 });
  if (I > 0.25 && b % 4 === 0) tone(t, 130, 0.28, 0.5, 'sine', { to: 40, glide: 0.12, out });
  if (I > 0.4 && (b === 4 || b === 12)) hiss(t, 0.16, 0.16, 2600, 900, { type: 'bandpass', out });
  if (I > 0.35 && (b % 2 || I > 0.75)) hiss(t, 0.04, 0.05, 9000, 8000, { type: 'highpass', out });
  if (mood.boss && (b === 0 || b === 6 || b === 11)) { tone(t, 64, 0.5, 0.34, 'sine', { to: 34, out }); tone(t, hz(c[0] + 12), 0.2, 0.05, 'square', { lp: 900, lpTo: 200, out }); }
}
const last = {};
const DEF = {
  shot: (t) => { tone(t, 1150 + Math.random() * 120, 0.09, 0.055, 'triangle', { to: 380 }); hiss(t, 0.03, 0.03, 7000, 3000, { type: 'highpass' }); },
  hit: (t) => tone(t, 520 + Math.random() * 260, 0.06, 0.07, 'triangle', { to: 240 }),
  ping: (t) => tone(t, 2100, 0.12, 0.06, 'sine', { rev: 0.3 }),
  kill: (t) => { tone(t, 190, 0.4, 0.3, 'sine', { to: 44 }); hiss(t, 0.35, 0.24, 3200, 180, { rev: 0.5 }); [0, 0.03, 0.07].forEach((d) => tone(t + d, 1400 + Math.random() * 1900, 0.3, 0.035, 'sine', { rev: 0.7 })); },
  big: (t) => { tone(t, 120, 1.8, 0.7, 'sine', { to: 24 }); hiss(t, 1.7, 0.5, 5000, 70, { rev: 1 }); for (let i = 0; i < 12; i++) tone(t + i * 0.05, 700 + Math.random() * 3000, 0.7, 0.03, 'sine', { rev: 1 }); },
  eshot: (t) => tone(t, 330, 0.14, 0.05, 'square', { to: 160, lp: 1200 }),
  warn: (t) => tone(t, 620, 0.26, 0.055, 'sawtooth', { to: 900, lp: 1700 }),
  beam: (t) => { tone(t, 90, 0.7, 0.22, 'sawtooth', { lp: 2400, lpTo: 200, rev: 0.4 }); hiss(t, 0.6, 0.16, 6000, 500); },
  graze: (t) => tone(t, 2600 + Math.random() * 700, 0.08, 0.04, 'sine', { rev: 0.3 }),
  ember: (t) => { tone(t, 880, 0.12, 0.06, 'sine'); tone(t + 0.05, 1320, 0.18, 0.06, 'sine', { rev: 0.3 }); },
  dash: (t) => hiss(t, 0.28, 0.26, 600, 5200, { type: 'bandpass', q: 1.4 }),
  hurt: (t) => { tone(t, 240, 0.6, 0.45, 'sawtooth', { to: 42, lp: 1300, lpTo: 100 }); hiss(t, 0.6, 0.42, 2200, 90, { rev: 0.6 }); },
  flare: (t) => { tone(t, 70, 2, 0.7, 'sine', { to: 26 }); hiss(t, 1.6, 0.46, 400, 8000, { type: 'bandpass', rev: 1 }); [62, 69, 74, 77, 81].forEach((n, i) => tone(t + i * 0.04, hz(n), 1.6, 0.08, 'triangle', { rev: 1 })); },
  ready: (t) => [74, 77, 81, 86].forEach((n, i) => tone(t + i * 0.07, hz(n), 0.5, 0.06, 'triangle', { rev: 0.6 })),
  ui: (t) => tone(t, 660, 0.1, 0.06, 'sine', { to: 880, rev: 0.3 }),
  boon: (t) => [62, 69, 74, 78].forEach((n, i) => tone(t + i * 0.06, hz(n), 0.9, 0.08, 'triangle', { rev: 0.9 })),
  wave: (t) => { tone(t, 110, 1.8, 0.22, 'sawtooth', { at: 0.3, lp: 700, rev: 0.8 }); tone(t, 165, 1.8, 0.14, 'sawtooth', { at: 0.3, lp: 700, rev: 0.8 }); },
  bossIn: (t) => { [55, 58.3, 82.4].forEach((f) => tone(t, f, 3.4, 0.28, 'sawtooth', { at: 0.6, lp: 420, rev: 1 })); hiss(t, 3, 0.3, 120, 900, { rev: 1 }); },
  over: (t) => [69, 65, 62, 57, 50].forEach((n, i) => tone(t + i * 0.22, hz(n), 2.2, 0.12, 'triangle', { rev: 1 })),
};
export function play(k, gap = 0.04) { if (!ac || ac.state !== 'running') return; const t = ac.currentTime; if (last[k] > t - gap) return; last[k] = t; DEF[k](t + 0.002); }
