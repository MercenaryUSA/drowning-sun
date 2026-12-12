import './style.css';
import * as THREE from 'three';
import { makeGfx } from './gfx.js';
import { makeGame } from './game.js';
import * as audio from './audio.js';

const $ = (id) => document.getElementById(id);
// In the desktop app (Tauri), saves go to a file in %APPDATA% and the window has its own controls.
const desktop = window.__TAURI__?.core;
const saved = window.__SAVE__ ?? {};
const store = desktop ? { get: (k, d) => saved[k] ?? d, set(k, v) { saved[k] = v; desktop.invoke('save', { data: saved }).catch(console.error); } } : { get(k, d) { try { return JSON.parse(localStorage.getItem('drownedsun.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('drownedsun.' + k, JSON.stringify(v)); } catch { /* private mode */ } } };
const cfg = { music: 70, sfx: 80, shake: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 100, quality: 'auto', auto: matchMedia('(pointer: coarse)').matches, ...store.get('cfg', {}) };

let gfx;
try { gfx = makeGfx($('c')); } catch (err) { console.error(err); $('nogl').hidden = false; $('menu').hidden = true; throw err; }

let mode = 'menu'; // menu | play | pause | draft | over
const v = new THREE.Vector3();
const last = {};
const set = (id, val) => { if (last[id] !== val) { last[id] = val; $(id).textContent = val; } };
const attr = (id, k, val) => { const key = id + k; if (last[key] !== val) { last[key] = val; $(id).style.setProperty(k, val); } };
const restart = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };

const ui = {
  hud(S) {
    set('score', S.score.toLocaleString()); set('wave', String(Math.max(1, S.wave))); set('mult', '×' + S.mult);
    attr('mult', '--k', (S.chain % 5) / 5 + (S.mult >= 9 ? 1 : 0)); $('multbox').classList.toggle('hot', S.mult > 1);
    attr('flare', '--k', (S.flare / 100).toFixed(2)); $('flare').classList.toggle('ready', S.ready);
    attr('dash', '--k', (1 - S.dashCd / (S.dashMax || 1)).toFixed(2)); $('dash').classList.toggle('ready', S.dashCd <= 0);
    const h = S.hull + '/' + S.maxHull; if (last.h !== h) { last.h = h; $('lamps').innerHTML = Array.from({ length: S.maxHull }, (_, i) => `<i class="${i < S.hull ? 'lit' : ''}"></i>`).join(''); $('lamps').setAttribute('aria-label', `${S.hull} of ${S.maxHull} lamps lit`); }
    $('boss').hidden = !S.boss; if (S.boss) { set('bossname', S.boss.name); attr('bossbar', '--k', Math.max(0, S.boss.hp / S.boss.max).toFixed(3)); }
  },
  banner(a, b) { $('bt').textContent = a; $('bs').textContent = b; restart($('banner'), 'show'); },
  toast(t) { $('toast').textContent = t; restart($('toast'), 'show'); },
  pop(x, y, z, t) { const e = pops[pi++ % pops.length]; v.set(x, y, z).project(gfx.camera); e.textContent = t; e.style.translate = `${((v.x + 1) / 2) * innerWidth}px ${((1 - v.y) / 2) * innerHeight}px`; restart(e, 'show'); },
  draft(list, S) {
    mode = 'draft'; clearInput(); const at = performance.now();
    $('cards').replaceChildren(...list.map((b, i) => { const el = document.createElement('button'); el.type = 'button'; el.className = 'card'; el.innerHTML = `<kbd>${i + 1}</kbd><strong>${b.n}</strong><span>${b.d}</span><small>${S.boons[b.id] ? `Held ${S.boons[b.id]} of ${b.max}` : 'New'}</small>`; el.onclick = () => { if (performance.now() - at < 350) return; $('draft').dataset.done = '1'; $('draft').close(); mode = 'play'; game.take(b.id); }; return el; }));
    $('draft').dataset.done = ''; $('draft').showModal();
  },
  gameOver(S) {
    mode = 'over'; $('hud').hidden = true; audio.play('over'); clearInput();
    $('fscore').textContent = S.score.toLocaleString(); $('fstat').textContent = `Tide ${S.wave} · ${S.kills} creatures · best chain ×${S.best}`;
    const b = store.get('board', []); const q = S.score > 0 && (b.length < 5 || S.score > b[b.length - 1].s); $('entry').hidden = !q; $('fhead').textContent = q && (!b.length || S.score > b[0].s) ? 'Brightest light yet' : 'The lamp went out'; board();
    $('over').showModal(); if (q) { $('name').value = store.get('name', ''); $('name').focus(); } else $('again').focus();
  },
};
const pops = Array.from({ length: 12 }, () => { const e = document.createElement('div'); e.className = 'pop'; $('hud').append(e); return e; }); let pi = 0;
const game = makeGame(gfx, ui);
const { S, input } = game;

function board() {
  const b = store.get('board', []);
  for (const el of document.querySelectorAll('.board')) el.replaceChildren(...(b.length ? b.map((r) => { const li = document.createElement('li'); const n = document.createElement('span'), w = document.createElement('em'), s = document.createElement('b'); n.textContent = r.n; w.textContent = 'tide ' + r.w; s.textContent = r.s.toLocaleString(); li.append(n, w, s); return li; }) : []));
  $('nobest').hidden = !!b.length;
}
function clearInput() { input.left = input.right = input.fire = input.dash = input.flare = false; input.target = null; }
function start() { audio.unlock(); audio.play('ui'); closeAll(); $('menu').hidden = true; $('hud').hidden = false; document.activeElement?.blur(); clearInput(); game.reset(); mode = 'play'; $('tips').classList.remove('gone'); setTimeout(() => $('tips').classList.add('gone'), 7000); }
function menu() { closeAll(); game.idle(); $('hud').hidden = true; $('menu').hidden = false; mode = 'menu'; board(); $('play').focus({ preventScroll: true }); }
let closing = false;
function closeAll() { closing = true; for (const d of document.querySelectorAll('dialog[open]')) d.close(); }
function pause() { if (mode !== 'play') return; mode = 'pause'; clearInput(); closing = false; $('pause').showModal(); audio.suspend(true); }

$('play').onclick = start; $('again').onclick = start; $('toMenu').onclick = menu; $('quit').onclick = () => { audio.suspend(false); menu(); };
$('resume').onclick = () => $('pause').close();
$('restart').onclick = () => { audio.suspend(false); start(); };
$('pausebtn').onclick = pause;
$('pause').addEventListener('close', () => { if (mode === 'pause' && !$('settings').open) { mode = 'play'; audio.suspend(false); } });
$('draft').addEventListener('cancel', (e) => e.preventDefault());
$('draft').addEventListener('close', () => { if (!$('draft').dataset.done && mode === 'draft') $('draft').showModal(); });
$('over').addEventListener('cancel', (e) => { e.preventDefault(); menu(); });
for (const b of document.querySelectorAll('[data-open]')) b.onclick = () => { audio.unlock(); audio.play('ui'); $(b.dataset.open).showModal(); };
$('entry').onsubmit = (e) => { e.preventDefault(); const n = $('name').value.trim().slice(0, 14) || 'Lamplighter'; store.set('name', n); const b = store.get('board', []); b.push({ n, s: S.score, w: S.wave }); b.sort((p, q) => q.s - p.s); store.set('board', b.slice(0, 5)); $('entry').hidden = true; board(); $('again').focus(); };

// ---------- settings ----------
function applyCfg() { audio.mix.music = cfg.music / 100; audio.mix.sfx = cfg.sfx / 100; audio.apply(); input.auto = cfg.auto; const R = gfx.view.maxRatio; const r = { auto: gfx.view.ratio, high: R, medium: Math.min(R, 1), low: 0.65 }[cfg.quality]; if (r !== gfx.view.ratio) gfx.quality(r); store.set('cfg', cfg); }
for (const k of ['music', 'sfx', 'shake']) { $('s-' + k).value = cfg[k]; $('s-' + k).oninput = (e) => { cfg[k] = +e.target.value; applyCfg(); }; }
$('s-quality').value = cfg.quality; $('s-quality').onchange = (e) => { cfg.quality = e.target.value; applyCfg(); };
$('s-auto').checked = cfg.auto; $('s-auto').onchange = (e) => { cfg.auto = e.target.checked; applyCfg(); };
applyCfg(); board();

// ---------- desktop window ----------
if (desktop) {
  for (const el of document.querySelectorAll('.desktop')) el.hidden = false;
  $('exit').onclick = () => desktop.invoke('quit');
  $('s-full').onclick = () => desktop.invoke('toggle_fullscreen');
  addEventListener('keydown', (e) => { if (!e.repeat && (e.code === 'F11' || (e.altKey && e.code === 'Enter'))) { e.preventDefault(); e.stopImmediatePropagation(); desktop.invoke('toggle_fullscreen'); } }, true);
  addEventListener('contextmenu', (e) => e.preventDefault());
}

// ---------- input ----------
const K = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'fire', ArrowUp: 'fire', KeyW: 'fire' };
addEventListener('keydown', (e) => {
  if (mode === 'draft' && /^(Digit|Numpad)[123]$/.test(e.code)) { $('cards').children[+e.code.slice(-1) - 1]?.click(); return; }
  if (mode !== 'play') return;
  if (e.code === 'Escape' || e.code === 'KeyP') { e.preventDefault(); return pause(); }
  if (K[e.code]) { input[K[e.code]] = true; input.target = null; e.preventDefault(); }
  else if (!e.repeat && (e.code.startsWith('Shift') || e.code === 'KeyK')) input.dash = true;
  else if (!e.repeat && (e.code === 'KeyE' || e.code === 'KeyF' || e.code === 'KeyL' || e.code === 'Enter')) input.flare = true;
});
addEventListener('keyup', (e) => { if (K[e.code]) input[K[e.code]] = false; });
// A Space still held from firing must not press whichever dialog button just took focus.
let spaceFromPlay = false;
addEventListener('keydown', (e) => { if (e.code !== 'Space') return; if (mode === 'play') spaceFromPlay = true; else if (spaceFromPlay && e.repeat) e.preventDefault(); else spaceFromPlay = false; }, true);
addEventListener('keyup', (e) => { if (e.code === 'Space' && spaceFromPlay) { if (mode !== 'play') e.preventDefault(); spaceFromPlay = false; } }, true);
// Mouse or touch: the ship follows the pointer while it is held.
const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -game.PZ), ndc = new THREE.Vector2(); let touch = null;
function px(e) { ndc.set((e.clientX / innerWidth) * 2 - 1, -0.5); ray.setFromCamera(ndc, gfx.camera); return ray.ray.intersectPlane(plane, v)?.x ?? 0; }
$('c').addEventListener('pointerdown', (e) => { if (mode !== 'play') return; if (e.button === 2) { input.flare = true; return; } $('c').setPointerCapture(e.pointerId); touch = { id: e.pointerId, x: px(e), sx: S.x, mouse: e.pointerType === 'mouse' }; input.fire = true; if (touch.mouse) input.target = touch.x; });
$('c').addEventListener('pointermove', (e) => { if (touch?.id !== e.pointerId || mode !== 'play') return; input.target = touch.mouse ? px(e) : touch.sx + (px(e) - touch.x) * 1.25; });
const up = (e) => { if (touch?.id !== e.pointerId) return; touch = null; input.fire = false; input.target = null; };
$('c').addEventListener('pointerup', up); $('c').addEventListener('pointercancel', up); $('c').addEventListener('contextmenu', (e) => e.preventDefault());
$('dash').onpointerdown = (e) => { e.preventDefault(); if (mode === 'play') input.dash = true; }; $('flare').onpointerdown = (e) => { e.preventDefault(); if (mode === 'play') input.flare = true; };
addEventListener('blur', () => { clearInput(); pause(); }); document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

// ---------- music from the very start ----------
// Browsers block sound until the visitor interacts. Play at once where that is allowed;
// otherwise open on a "press any key" moment so the music is already going when the menu appears.
const gate = $('gate');
function openGate() { if (gate.hidden) return; gate.hidden = true; $('menu').hidden = mode !== 'menu'; if (mode === 'menu') $('play').focus({ preventScroll: true, focusVisible: false }); }
const mute = () => audio.suspend(document.hidden || mode === 'pause');
document.addEventListener('visibilitychange', mute);
for (const t of ['pointerdown', 'pointerup', 'keydown']) addEventListener(t, () => audio.unlock(), true); // any gesture counts
const notActivation = /^(Escape|Tab|Shift|Control|Alt|Meta|CapsLock)/;
addEventListener('keydown', (e) => { if (!gate.hidden && (e.code === 'Enter' || e.code === 'Space')) e.preventDefault(); }, true);
addEventListener('keyup', (e) => { if (!gate.hidden && !notActivation.test(e.key)) { e.preventDefault(); openGate(); } }, true);
gate.onclick = openGate;
mute(); audio.unlock();
if (!audio.running()) {
  gate.hidden = false; $('menu').hidden = true; gate.focus({ preventScroll: true, focusVisible: false });
  // Allowed contexts may take a moment to report that they are running.
  const t0 = performance.now(); const poll = setInterval(() => { if (audio.running() && !document.hidden) openGate(); if (gate.hidden || performance.now() - t0 > 1500) clearInterval(poll); }, 50);
}

// ---------- loop ----------
let prev = performance.now(), slowN = 0, drop = null, avg = 16;
function advance(rdt) {
  let dt = 0; const playing = mode === 'play' || mode === 'over';
  if (mode === 'play') {
    S.slow += (1 - S.slow) * (1 - Math.exp(-rdt * 2.6)); if (S.stop > 0) S.stop -= rdt; else dt = rdt * S.slow;
    let left = dt; do { const h = Math.min(left, 1 / 90); game.step(h); left -= h; } while (left > 1e-5 && mode === 'play');
  } else if (mode !== 'pause') dt = rdt * (mode === 'draft' ? 0.25 : 1);
  gfx.cam.play += ((playing || mode === 'pause' || mode === 'draft' ? 1 : 0) - gfx.cam.play) * (1 - Math.exp(-rdt * 2.2));
  const keep = gfx.cam.shake; gfx.cam.shake *= cfg.shake / 100; if (cfg.shake < 50) gfx.fx.flash *= cfg.shake / 100;
  gfx.frame(dt, mode === 'pause' ? 0.0001 : rdt, game.sync(dt), { x: S.x ?? 0, z: game.PZ, vx: S.vx ?? 0, on: game.ship.visible }, mode === 'menu' ? 5 : game.SPEED);
  gfx.cam.shake = keep * Math.exp(-rdt * 4);
}
function loop(now) {
  requestAnimationFrame(loop); const raw = now - prev; prev = now; const rdt = Math.min(raw / 1000, 0.05);
  if (cfg.quality === 'auto' && raw < 200) { // adaptive resolution
    avg += (raw - avg) * 0.05; if (avg > 21) { if (++slowN > 60 && gfx.view.ratio > 0.6) {
      // Keep a lower resolution only if the previous drop actually helped (the display may simply be capped).
      if (drop && avg > drop.avg * 0.93) { gfx.quality(drop.ratio); slowN = -1e9; } else { drop = { avg, ratio: gfx.view.ratio }; gfx.quality(Math.max(0.6, gfx.view.ratio * 0.84)); slowN = 0; }
    } } else slowN = Math.min(slowN, 0);
  }
  advance(rdt); // draw after any resolution change: resizing clears the canvas
}
if (desktop) { advance(0); desktop.invoke('ready'); } // reveal the window on a finished frame
requestAnimationFrame(loop);
if (location.search.includes('debug')) window.__ds = { S, input, game, gfx, advance, start, mode: (m) => (m ? (mode = m) : mode), avg: () => avg };
