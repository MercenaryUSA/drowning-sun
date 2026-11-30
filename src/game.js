// Simulation: player, fauna, bosses, waves, boons. Collisions happen on the XZ plane.
import * as THREE from 'three';
import { C } from './gfx.js';
import { FAUNA, makeShip, makeBolts, glow } from './models.js';
import { play, mood } from './audio.js';

const PZ = 9, TAU = Math.PI * 2, SPEED = 13;
const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const GOLD = C('#ffb45c', 2), TEAL = C('#5affe0', 1.6), ROSE = C('#ff4a7a', 1.8), WHITE = C('#fff0d8', 2);

// hp, radius, points, light colour, first wave, spawn cost, hover height
const KIND = {
  lull: { hp: 2, r: 1.0, pts: 100, c: '#3dffdc', from: 1, cost: 1, y: 1.7 },
  veil: { hp: 3, r: 1.3, pts: 150, c: '#5a8bff', from: 2, cost: 1.4, y: 1.4 },
  needle: { hp: 2, r: 0.8, pts: 200, c: '#ffd84a', from: 3, cost: 1.6, y: 1.1 },
  burr: { hp: 4, r: 1.1, pts: 220, c: '#ff4a9a', from: 4, cost: 2, y: 1.4 },
  vault: { hp: 8, r: 1.3, pts: 320, c: '#d58bff', from: 6, cost: 3, y: 1.4 },
  lure: { hp: 8, r: 1.3, pts: 400, c: '#ff8a4a', from: 7, cost: 3.4, y: 1.4 },
};
const BOSSES = [
  { k: 'crown', name: 'The Pale Crown', hp: 210, r: 3.1, c: '#7affe8' },
  { k: 'serpentHead', name: 'Ouro, the Long Hunger', hp: 320, r: 1.7, c: '#ff5a4a' },
  { k: 'pearl', name: 'The Black Pearl', hp: 460, r: 2.4, c: '#c89aff' },
];
export const BOONS = [
  { id: 'wick', n: 'Twin Wick', d: 'One more bolt in every volley.', max: 4 },
  { id: 'burn', n: 'Fast Burn', d: 'Fire 18% faster.', max: 5 },
  { id: 'heavy', n: 'Heavy Light', d: 'Bolts hit 30% harder.', max: 5 },
  { id: 'pierce', n: 'Needle Glass', d: 'Bolts pass through one more creature.', max: 2 },
  { id: 'motes', n: 'Moth Familiars', d: 'A homing moth joins your fire.', max: 3 },
  { id: 'arc', n: 'Kindred Spark', d: 'Kills arc lightning into nearby creatures.', max: 3 },
  { id: 'halo', n: 'Wide Halo', d: 'Graze from further away and charge Flare faster.', max: 3 },
  { id: 'fin', n: 'Quick Fin', d: 'Dash recharges 25% sooner.', max: 3 },
  { id: 'wakefire', n: 'Wakefire', d: 'Dashing burns everything nearby.', max: 2 },
  { id: 'dawn', n: 'Second Dawn', d: 'Flare does 60% more damage.', max: 3 },
  { id: 'mend', n: 'Mend the Lamp', d: 'Restore two lamps and gain room for one more.', max: 2 },
];

export function makeGame(gfx, ui) {
  const { scene, view } = gfx;
  const ship = makeShip(); ship.position.set(0, 0.75, PZ); scene.add(ship);
  const sun = new THREE.DirectionalLight('#ffc890', 1.3); sun.position.set(2, 5, -12); scene.add(sun);
  const key = new THREE.DirectionalLight('#8fb8ff', 0.7); key.position.set(-5, 9, 14); scene.add(key);
  const boltM = makeBolts('#ffb03c', 260, 'bolt'), shotM = makeBolts('#ff2a6a', 520, 'shot'), emberM = makeBolts('#ffc46a', 160, 'bolt'); scene.add(boltM, shotM, emberM);
  const O = new THREE.Object3D();
  // warning/beam quads lying just above the water
  const beams = Array.from({ length: 10 }, () => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uC: { value: C('#fff') }, uK: { value: 0 }, uT: { value: 0 } },
      vertexShader: 'varying vec2 v; void main(){ v=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec2 v; uniform vec3 uC; uniform float uK,uT; void main(){ float x=abs(v.x)*2.; float a=mix(smoothstep(1.,.85,x)*(.08+.16*step(.5,fract(v.y*16.-uT*2.)))+smoothstep(.85,.97,x)*.35*smoothstep(1.,.97,x),exp(-x*x*5.)*1.6+exp(-x*x*50.)*3.,uK); a*=smoothstep(0.,.02,v.y)*smoothstep(1.,.8,v.y); gl_FragColor=vec4(uC*a,1.); }' }));
    m.visible = false; m.renderOrder = 6; scene.add(m); return m;
  });
  let bi = 0;
  function beam(x, z, ang, len, w, c, k) { if (bi >= beams.length) return; const m = beams[bi++]; m.visible = true; m.position.set(x, 0.5 + k * 0.6, z); m.rotation.y = ang; m.scale.set(w, 1, len); m.material.uniforms.uC.value.set(c); m.material.uniforms.uK.value = k; m.material.uniforms.uT.value = S.t; }
  const moths = Array.from({ length: 3 }, () => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), glow('#9affff', 2.6)); m.visible = false; scene.add(m); return m; });

  const S = { on: false, t: 0 };
  const pool = {};
  const input = { left: false, right: false, fire: false, auto: false, target: null, dash: false, flare: false };
  const colors = Object.fromEntries([...Object.entries(KIND), ...BOSSES.map((b) => [b.k, b])].map(([k, v]) => [k, C(v.c, 1.5)])); colors.serpentSeg = colors.serpentHead;

  function model(k) {
    const g = pool[k]?.pop() ?? FAUNA[k](); g.visible = true; const ph = rnd(20); g.traverse((o) => { if (o.material?.uniforms?.uPh) o.material.uniforms.uPh.value = ph; });
    g.rotation.set(0, 0, 0); g.scale.setScalar(1); scene.add(g); return g;
  }
  function free(e) { scene.remove(e.m); (pool[e.k] ??= []).push(e.m); if (e.segs) for (const s of e.segs) { scene.remove(s.m); (pool.serpentSeg ??= []).push(s.m); } }

  function reset() {
    for (const e of S.foes ?? []) free(e);
    Object.assign(S, {
      on: true, over: false, t: 0, score: 0, wave: 0, mult: 1, chain: 0, chainT: 0, best: 1, kills: 0, foes: [], bolts: [], shots: [], embers: [],
      x: 0, vx: 0, cool: 0, inv: 2, hull: 4, maxHull: 4, dashT: 0, dashCd: 0, dashDir: 1, flare: 0, ready: false, flareT: 0, slow: 1, stop: 0,
      boons: Object.fromEntries(BOONS.map((b) => [b.id, 0])), state: 'break', stT: 1.2, queue: [], waveT: 0, boss: null, deadT: 0, mothCd: 0,
    });
    ship.visible = true; gfx.fx.desat = 0; gfx.palette(0); ui.hud(S);
  }
  function idle() { for (const e of S.foes ?? []) free(e); S.foes = []; S.bolts = []; S.shots = []; S.embers = []; S.on = false; S.boss = null; S.x = 0; S.vx = 0; S.inv = 0; S.dashT = 0; ship.visible = true; mood.intensity = 0; mood.boss = false; gfx.fx.desat = 0; gfx.palette(0); sync(0); }

  // ---------- waves ----------
  function formation(n, W) {
    const f = pick(['rows', 'arc', 'vee', 'circle', 'pincer']), o = [];
    for (let i = 0; i < n; i++) {
      const k = n === 1 ? 0 : (i / (n - 1)) * 2 - 1;
      if (f === 'rows') { const c = Math.ceil(n / 2), r = Math.floor(i / c), m = Math.min(c, n - r * c); o.push([((i % c) - (m - 1) / 2) * Math.min(3.4, (W * 1.8) / c), -18 + r * 5]); }
      else if (f === 'arc') o.push([k * W * 0.85, -10 - 8 * (1 - k * k)]);
      else if (f === 'vee') o.push([k * W * 0.8, -11 - Math.abs(k) * 8]);
      else if (f === 'circle') o.push([Math.cos((i / n) * TAU) * W * 0.6, -14 + Math.sin((i / n) * TAU) * 5.5]);
      else o.push([(i % 2 ? 1 : -1) * W * (0.45 + 0.4 * rnd()), -19 + Math.floor(i / 2) * (12 / Math.ceil(n / 2))]);
    }
    return o;
  }
  function startWave() {
    S.wave++; S.state = 'fight'; S.waveT = 0; S.queue = [];
    const tier = Math.floor((S.wave - 1) / 5); gfx.palette(tier);
    if (S.wave % 5 === 0) {
      const n = S.wave / 5 - 1, B = BOSSES[n % 3]; mood.boss = true; play('bossIn'); ui.banner(B.name, 'Something vast is rising');
      S.queue.push({ t: 2.2, boss: B, n }); return;
    }
    play('wave'); ui.banner('Tide ' + S.wave, S.wave === 1 ? 'Keep the lamp lit' : pick(['The water stirs', 'They are drawn to the light', 'Deeper now', 'Hold the channel', 'The sun sinks lower']));
    const kinds = Object.keys(KIND).filter((k) => KIND[k].from <= S.wave); const fresh = kinds.find((k) => KIND[k].from === S.wave);
    let budget = 12 + S.wave * 3, t = 1.2; const groups = 2 + Math.min(3, Math.floor(S.wave / 3));
    for (let g = 0; g < groups; g++) {
      let b = budget / groups; const list = []; const main = g === 0 && fresh ? fresh : pick(kinds);
      while (b > 0.3 && list.length < 14) { const k = rnd() < 0.65 ? main : pick(kinds); list.push(k); b -= KIND[k].cost; }
      const side = rnd() < 0.5 ? -1 : 1;
      formation(list.length, view.W).forEach(([x, z], i) => S.queue.push({ t: t + i * 0.16, k: list[i], x, z, side: g % 2 ? side : 0 }));
      t += 5.2;
    }
  }
  function spawn(q) {
    const K = KIND[q.k], m = model(q.k), hp = Math.ceil(K.hp * (1 + 0.13 * (S.wave - 1)));
    const e = { k: q.k, m, r: K.r, hp, max: hp, pts: K.pts, y: K.y, x: q.side ? q.side * (view.W + 14) : q.x * 0.4 + rnd(-6, 6), z: q.side ? rnd(-30, -22) : -62, sx: q.x, sz: q.z, st: 'in', t: 0, ph: rnd(TAU), cd: rnd(1.4, 3.6), hit: 0, open: 1, vx: 0, vz: 0 };
    e.ox = e.x; e.oz = e.z; e.dur = rnd(1.7, 2.2); S.foes.push(e);
  }
  function spawnBoss({ boss: B, n }) {
    const hp = Math.round(B.hp * (1 + n * 0.65)), m = model(B.k);
    const e = { k: B.k, boss: true, name: B.name, m, r: B.r, hp, max: hp, pts: 4000 + n * 1500, y: 2, x: 0, z: -60, ox: 0, oz: -60, sx: 0, sz: -15, st: 'in', t: 0, dur: 3, ph: 0, cd: 1.5, pat: 0, hit: 0, open: 1, spin: 0, vx: 0, vz: 0 };
    if (B.k === 'serpentHead') { e.trail = []; e.segs = Array.from({ length: 15 }, (_, i) => ({ m: model('serpentSeg'), x: 0, z: -70, r: 1.15 * (1 - i * 0.04), i })); }
    S.foes.push(e); S.boss = e; gfx.cam.shake = 0.8;
  }

  // ---------- combat helpers ----------
  function shoot(x, z, a, sp) { if (S.shots.length < 500) S.shots.push({ x, z, vx: Math.sin(a) * sp, vz: Math.cos(a) * sp, g: false, t: 0 }); }
  const aim = (e) => Math.atan2(S.x - e.x, PZ - e.z);
  const bs = () => 10.5 + Math.min(7, S.wave * 0.35);
  function addFlare(v) { if (S.flareT > 0) return; S.flare = Math.min(100, S.flare + v * (1 + 0.3 * S.boons.halo)); if (S.flare >= 100 && !S.ready) { S.ready = true; play('ready'); ui.toast('Flare ready'); } }
  function score(v) { S.score += Math.round(v * S.mult); }
  function hurt(e, d, x, z) {
    if (e.dead || (e.st === 'in' && e.boss)) return false;
    if (e.k === 'vault' && e.open < 0.4) { play('ping', 0.07); gfx.burst(x, e.y, z, colors.vault, 3, 7, 0.07, 0.3); return false; }
    e.hp -= d; e.hit = 1; play('hit', 0.05); gfx.burst(x, e.y, z, GOLD, 3, 9, 0.05, 0.3, -2);
    if (e.boss) addFlare(0.35);
    if (e.hp <= 0) kill(e); return true;
  }
  function kill(e) {
    if (e.dead) return; e.dead = true; S.kills++;
    const c = colors[e.k]; S.chain++; S.chainT = 3.2; S.mult = Math.min(9, 1 + Math.floor(S.chain / 5)); S.best = Math.max(S.best, S.mult); score(e.pts); addFlare(2.2);
    ui.pop(e.x, e.y + 1, e.z, '+' + Math.round(e.pts * S.mult).toLocaleString());
    if (e.boss) {
      play('big'); S.boss = null; mood.boss = false; S.shots.length = 0; S.slow = 0.18; gfx.cam.shake = 1.5; gfx.fx.flash = 0.2; gfx.shock(e.x, 2, e.z, 1.6);
      for (let i = 0; i < 5; i++) gfx.burst(e.x + rnd(-2, 2), 2, e.z + rnd(-2, 2), i % 2 ? WHITE : c, 120, 12 + i * 7, 0.2, 2.2);
      for (let i = 0; i < 3; i++) gfx.ring(e.x, 0.6 + i, e.z, 12 + i * 7, c, 1.1 + i * 0.4); gfx.ripple(e.x, e.z, 2.4); gfx.flash(e.x, 3, e.z, c, 30, 2);
      for (const s of e.segs ?? []) { gfx.burst(s.x, 1.4, s.z, c, 40, 12, 0.16, 1.4); gfx.flash(s.x, 2, s.z, c, 6, 1); }
      for (let i = 0; i < 24; i++) ember(e.x + rnd(-3, 3), e.z + rnd(-3, 3), i < 2 ? 'lamp' : 0);
    } else {
      play('kill', 0.05); gfx.burst(e.x, e.y, e.z, c, 44, 14, 0.15, 1); gfx.burst(e.x, e.y, e.z, WHITE, 12, 22, 0.08, 0.5); gfx.ring(e.x, 0.5, e.z, 4.5, c, 0.6); gfx.ripple(e.x, e.z, 0.8); gfx.flash(e.x, e.y + 0.6, e.z, c, 9, 0.7); gfx.cam.shake = Math.min(0.7, gfx.cam.shake + 0.2); S.stop = Math.max(S.stop, 0.022);
      if (rnd() < 0.55) ember(e.x, e.z); if (S.hull < S.maxHull && rnd() < 0.018) ember(e.x, e.z, 'lamp');
      if (e.k === 'burr') { for (let i = 0; i < 10; i++) shoot(e.x, e.z, (i / 10) * TAU, 6.5); play('eshot'); }
      if (S.boons.arc) { let n = S.boons.arc; for (const o of S.foes) { if (n <= 0) break; const dx = o.x - e.x, dz = o.z - e.z; if (o.dead || dx * dx + dz * dz > 64) continue; n--; for (let i = 0; i < 10; i++) gfx.spark(e.x + (dx * i) / 10, e.y + rnd(0.5), e.z + (dz * i) / 10, rnd(-2, 2), rnd(2), rnd(-2, 2), TEAL, 0.35, 0.13, 3, 0); hurt(o, 1.5, o.x, o.z); } }
    }
  }
  function ember(x, z, kind) { if (S.embers.length < 150) S.embers.push({ x, z, vx: rnd(-5, 5), vz: rnd(-6, 2), t: 0, kind }); }
  function damage() {
    if (S.inv > 0 || S.over) return; S.hull--; S.inv = 2.2; S.chain = 0; S.mult = 1; play('hurt'); gfx.cam.shake = 1.15; gfx.fx.hurt = 1.4; gfx.shock(S.x, 1, PZ, 1); gfx.burst(S.x, 1, PZ, ROSE, 70, 16, 0.14, 1.1); gfx.ripple(S.x, PZ, 1.3); gfx.ring(S.x, 0.6, PZ, 6, ROSE, 0.6); S.slow = 0.3;
    S.shots = S.shots.filter((s) => (s.x - S.x) ** 2 + (s.z - PZ) ** 2 > 36);
    if (S.hull <= 0) { S.over = true; S.deadT = 2.6; ship.visible = false; S.slow = 0.12; play('big'); gfx.burst(S.x, 1, PZ, GOLD, 260, 24, 0.2, 2.4); gfx.ring(S.x, 0.6, PZ, 18, GOLD, 1.6); gfx.flash(S.x, 2, PZ, GOLD, 30, 1.8); mood.intensity = 0; mood.boss = false; }
  }
  function doFlare() {
    if (!S.ready || S.over) return; S.ready = false; S.flare = 0; S.flareT = 1; play('flare'); gfx.cam.shake = 1.3; gfx.fx.flash = 0.13; gfx.shock(S.x, 1, PZ, 2); S.slow = 0.35; S.inv = Math.max(S.inv, 1.4);
    for (let i = 0; i < 3; i++) gfx.ring(S.x, 0.6 + i * 0.4, PZ, 48 - i * 8, GOLD, 1.3 + i * 0.25); gfx.ripple(S.x, PZ, 2.6); gfx.flash(S.x, 3, PZ, GOLD, 14, 1.2);
    for (const s of S.shots) { gfx.spark(s.x, 1, s.z, 0, 6, 0, GOLD, 0.8, 0.22, 2, -4); score(10); } S.shots.length = 0;
    const d = (8 + S.wave * 0.45) * (1 + 0.6 * S.boons.dawn); for (const e of [...S.foes]) { e.open = 1; hurt(e, e.boss ? d * 1.7 : d, e.x, e.z); }
  }
  function doDash() {
    if (S.dashCd > 0 || S.over) return; S.dashDir = input.left ? -1 : input.right ? 1 : S.vx < -0.5 ? -1 : 1; S.dashT = 0.2; S.dashCd = 1.5 * 0.75 ** S.boons.fin; S.dashMax = S.dashCd; S.inv = Math.max(S.inv, 0.34); play('dash');
    gfx.ripple(S.x, PZ, 0.8); gfx.ring(S.x, 0.5, PZ, 3, TEAL, 0.4);
  }

  // ---------- fauna brains ----------
  function act(e, dt) {
    e.t += dt; e.hit = Math.max(0, e.hit - dt * 7); const px = e.x, pz = e.z, W = view.W;
    if (e.st === 'in') {
      const k = clamp(e.t / e.dur, 0, 1), s = 1 - (1 - k) ** 3; e.x = e.ox + (e.sx - e.ox) * s + Math.sin(k * Math.PI) * 4 * (e.boss ? 0 : Math.sin(e.ph)); e.z = e.oz + (e.sz - e.oz) * s;
      if (k >= 1) { e.st = 'hold'; e.t = 0; }
    } else if (e.boss) boss(e, dt);
    else if (e.st === 'hold') {
      const creep = Math.max(0, S.waveT - 24) * 0.0022; e.sz += creep * dt * 60;
      e.x += (e.sx + Math.sin(S.t * 0.9 + e.ph) * 1.3 - e.x) * 3 * dt; e.z += (e.sz + Math.cos(S.t * 0.7 + e.ph) * 0.8 - e.z) * 3 * dt; e.cd -= dt;
      if (e.sz > 0) return dive(e);
      const rate = Math.max(0.4, 0.85 - S.wave * 0.025);
      if (e.k === 'vault') { e.open = clamp(Math.sin(e.t * 1.5) * 1.6 + 0.5, 0, 1); }
      if (e.cd <= 0) {
        if (e.k === 'lull') { shoot(e.x, e.z + 0.5, aim(e) + rnd(-0.12, 0.12), bs()); play('eshot'); e.cd = rnd(2.6, 4.6) * rate; }
        else if (e.k === 'veil') { if (rnd() < 0.45) dive(e); else { for (const o of [-0.22, 0.22]) shoot(e.x, e.z, aim(e) + o, bs()); play('eshot'); } e.cd = rnd(2.2, 4) * rate; }
        else if (e.k === 'needle') { e.st = 'mark'; e.t = 0; play('warn'); }
        else if (e.k === 'burr') { for (let i = 0; i < 6; i++) shoot(e.x, e.z, (i / 6) * TAU + e.ph + S.t, 6); play('eshot'); e.cd = rnd(3, 4.5) * rate; if (rnd() < 0.3) dive(e); }
        else if (e.k === 'vault') { if (e.open > 0.6) { for (let i = -2; i <= 2; i++) shoot(e.x, e.z, aim(e) + i * 0.17, bs()); play('eshot'); e.cd = 3.2 * rate; } }
        else if (e.k === 'lure') { e.st = 'mark'; e.t = 0; e.a = aim(e); play('warn'); }
      }
    } else if (e.st === 'mark') {
      if (e.k === 'needle') { e.a = e.t < 0.55 ? aim(e) : e.a; beam(e.x, e.z, e.a, 46, 1.2, '#ffd84a', 0); if (e.t > 0.85) { e.st = 'lance'; e.vx = Math.sin(e.a) * 36; e.vz = Math.cos(e.a) * 36; play('dash'); } }
      else if (e.t < 1.1) { if (e.t < 0.75) e.a += clamp(aim(e) - e.a, -1.1 * dt, 1.1 * dt); beam(e.x, e.z + 1.5, e.a, 46, 1.6, '#ff8a4a', 0); }
      else { // firing
        if (!e.fired) { e.fired = true; play('beam'); gfx.cam.shake = Math.max(gfx.cam.shake, 0.4); }
        beam(e.x, e.z + 1.5, e.a, 46, 2.2 * (1 - (e.t - 1.1) * 1.1), '#ff7a3a', 1);
        const dx = S.x - e.x, dz = PZ - e.z - 1.5, side = Math.abs(dx * Math.cos(e.a) - dz * Math.sin(e.a)); if (side < 0.85 && e.t < 1.6) damage();
        if (e.t > 1.75) { e.st = 'hold'; e.fired = false; e.cd = rnd(2.4, 4); e.t = 0; }
      }
    } else if (e.st === 'lance') { e.x += e.vx * dt; e.z += e.vz * dt; gfx.spark(e.x, e.y, e.z, rnd(-1, 1), rnd(1), 0, colors.needle, 0.5, 0.14, 2, 0); if (e.z > 20) back(e); }
    else if (e.st === 'dive') { e.vz = Math.min(15, e.vz + 12 * dt); e.vx += clamp(S.x - e.x, -4, 4) * 2.2 * dt; e.vx *= 1 - dt; e.x += (e.vx + Math.cos(e.t * 4) * 3.2) * dt; e.z += e.vz * dt; if (e.z > 19) back(e); }
    e.vxs = (e.x - px) / Math.max(dt, 1e-4); e.vzs = (e.z - pz) / Math.max(dt, 1e-4);
    if (S.over) return; const dx = e.x - S.x, dz = e.z - PZ, rr = e.r * 0.75 + 0.5; if (dx * dx + dz * dz < rr * rr && S.inv <= 0) { damage(); if (!e.boss) kill(e); }
  }
  function dive(e) { e.st = 'dive'; e.t = 0; e.vx = 0; e.vz = -6; }
  function back(e) { e.st = 'in'; e.t = 0; e.dur = 2.2; e.x = e.ox = rnd(-8, 8); e.z = e.oz = -60; e.sx = clamp(e.sx, -view.W + 1, view.W - 1); e.sz = rnd(-19, -10); e.cd = rnd(1.5, 3); S.chain = Math.max(0, S.chain - 3); S.mult = Math.min(9, 1 + Math.floor(S.chain / 5)); }
  function boss(e, dt) {
    const W = view.W, rage = e.hp / e.max < 0.45, n = Math.floor(S.wave / 5) - 1, f = (rage ? 1.35 : 1) * (1 + Math.min(0.5, n * 0.1)); e.cd -= dt * f; e.spin += dt * (rage ? 1.3 : 0.8);
    if (e.k === 'crown') {
      e.x = Math.sin(e.t * 0.5) * W * 0.55; e.z = -15 + Math.sin(e.t * 0.8) * 2;
      if (e.cd <= 0) {
        const p = e.pat % 36; e.pat++;
        if (p < 14) { for (const o of [0, 1, 2]) shoot(e.x, e.z + 2, e.spin * 1.6 + (o / 3) * TAU, 8); e.cd = 0.16; }
        else if (p < 20) { const a = aim(e); for (let i = -3; i <= 3; i++) shoot(e.x, e.z + 2, a + i * 0.2 + (p % 2) * 0.1, 10.5); e.cd = 0.55; play('eshot'); }
        else if (p === 20) { for (let i = 0; i < 4 && S.foes.length < 8; i++) spawn({ k: 'lull', x: (i - 1.5) * W * 0.45, z: -7 }); e.cd = 1.6; }
        else { for (const s of [-1, 1]) shoot(e.x + s * 3, e.z, Math.sin(e.t * 2.2) * 0.65 * s, 11); e.cd = 0.14; }
      }
    } else if (e.k === 'serpentHead') {
      const a = e.t * 0.72 * (rage ? 1.2 : 1); e.x += (Math.sin(a) * W * 0.85 - e.x) * 2.5 * dt; e.z += (-11 + Math.sin(a * 2) * 7.5 - e.z) * 2.5 * dt;
      if (e.cd <= 0) {
        const p = e.pat++ % 14;
        if (p < 8) { const q = aim(e); for (let i = -1; i <= 1; i++) shoot(e.x, e.z, q + i * 0.14, 12); e.cd = 0.5; play('eshot'); }
        else { e.segs.forEach((s, i) => { if ((i + p) % 3 === 0) shoot(s.x, s.z, Math.atan2(S.x - s.x, PZ - s.z) + rnd(-0.3, 0.3), 8); }); e.cd = 0.75; play('eshot'); }
      }
    } else {
      e.x = Math.sin(e.t * 0.35) * W * 0.4; e.z = -13 + Math.sin(e.t * 0.6) * 2;
      if (e.beamT > 0) {
        e.beamT -= dt; const w = e.beamT > 2.2;
        for (const s of [-1, 1]) { const a = s * (0.75 - (2.2 - Math.min(2.2, e.beamT)) * 0.3); beam(e.x, e.z + 2, a, 50, w ? 1.6 : 2.4, '#b88aff', w ? 0 : 1); if (!w) { const dx = S.x - e.x, dz = PZ - e.z - 2; if (Math.abs(dx * Math.cos(a) - dz * Math.sin(a)) < 0.8) damage(); } }
        if (!w && !e.snd) { e.snd = true; play('beam'); }
      } else if (e.cd <= 0) {
        const p = e.pat++ % 26;
        if (p < 12) { for (let i = 0; i < 2; i++) { shoot(e.x, e.z, e.spin * 2 + i * Math.PI, 8); shoot(e.x, e.z, -e.spin * 2 + i * Math.PI, 8); } e.cd = 0.17; }
        else if (p === 12) { e.beamT = 3.4; e.snd = false; play('warn'); e.cd = 0.6; }
        else if (p < 25) { const o = p * 0.13; for (let i = 0; i < 7; i++) shoot(e.x, e.z, (i - 3) * 0.3 + Math.sin(o * 4) * 0.2, 7.5 + (p % 3)); e.cd = 0.42; play('eshot'); }
        else { spawn({ k: 'burr', x: -W * 0.6, z: -9 }); spawn({ k: 'burr', x: W * 0.6, z: -9 }); e.cd = 1.2; }
      }
    }
  }

  // ---------- main step ----------
  function step(dt) {
    bi = 0; for (const b of beams) b.visible = false;
    if (!S.on) return;
    S.t += dt; S.waveT += dt;
    const W = view.W;
    if (S.over) { S.deadT -= dt; gfx.fx.desat = Math.min(0.7, gfx.fx.desat + dt * 0.6); if (S.deadT <= 0) { S.on = false; ui.gameOver(S); } }
    else {
      // movement
      let ax = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      if (input.target !== null) { const d = input.target - S.x; ax = clamp(d * 0.9, -1, 1); }
      if (S.dashT > 0) { S.dashT -= dt; S.vx = S.dashDir * 40; for (let i = 0; i < 3; i++) gfx.spark(S.x + rnd(-0.6, 0.6), rnd(0.4, 1.4), PZ + rnd(-1, 1), rnd(-1, 1), rnd(1), rnd(2), TEAL, 0.5, 0.18, 2, 0);
        if (S.boons.wakefire) for (const e of S.foes) if (!e.wf || e.wf < S.t) if ((e.x - S.x) ** 2 + (e.z - PZ) ** 2 < 70) { e.wf = S.t + 0.4; hurt(e, 3 * S.boons.wakefire, e.x, e.z); } }
      else S.vx += (ax * 17 - S.vx) * (1 - Math.exp(-13 * dt));
      S.x += S.vx * dt; if (Math.abs(S.x) > W) { S.x = clamp(S.x, -W, W); S.vx = 0; }
      if (input.dash) doDash(); if (input.flare) doFlare(); input.dash = input.flare = false;
      S.dashCd = Math.max(0, S.dashCd - dt); S.inv = Math.max(0, S.inv - dt); S.flareT = Math.max(0, S.flareT - dt); S.cool -= dt;
      const B = S.boons, dmg = 1 + 0.3 * B.heavy;
      if ((input.fire || input.auto) && S.cool <= 0) {
        S.cool = 0.17 * 0.82 ** B.burn; const n = 1 + B.wick; play('shot', 0.05);
        for (let i = 0; i < n; i++) { const o = i - (n - 1) / 2; S.bolts.push({ x: S.x + o * 0.5, z: PZ - 1.8, vx: S.vx * 0.04 + o * 0.9, vz: -46, d: dmg * (n > 2 ? 0.85 : 1), p: B.pierce, hit: null }); }
        gfx.spark(S.x, 0.9, PZ - 1.9, rnd(-2, 2), 1, -8, GOLD, 0.16, 0.3, 4, 0);
      }
      if (B.motes) { S.mothCd -= dt; if (S.mothCd <= 0 && S.foes.length) { S.mothCd = 0.65; for (let i = 0; i < B.motes; i++) S.bolts.push({ x: moths[i].position.x, z: moths[i].position.z, vx: rnd(-8, 8), vz: -18, d: 0.8, p: 0, home: true, t: 0 }); } }
      S.chainT -= dt; if (S.chainT <= 0 && S.chain > 0) { S.chain = Math.max(0, S.chain - 5); S.chainT = 0.9; S.mult = Math.min(9, 1 + Math.floor(S.chain / 5)); }
      // wave flow
      if (S.state === 'break') { S.stT -= dt; if (S.stT <= 0) startWave(); }
      else if (S.state === 'fight') {
        for (let i = S.queue.length - 1; i >= 0; i--) { const q = S.queue[i]; if (S.waveT >= q.t) { q.boss ? spawnBoss(q) : spawn(q); S.queue.splice(i, 1); } }
        if (!S.foes.some((e) => !e.dead) && S.queue.length) { const m = Math.min(...S.queue.map((q) => q.t)); if (m - S.waveT > 1.2) for (const q of S.queue) q.t -= m - S.waveT - 1.2; }
        if (!S.foes.length && !S.queue.length) { S.state = 'clear'; S.stT = 1.7; score(250 * S.wave); S.shots.length = 0; for (const b of S.embers) b.pull = true; }
      } else if (S.state === 'clear') { S.stT -= dt; if (S.stT <= 0) { S.state = 'draft'; const left = BOONS.filter((b) => S.boons[b.id] < b.max); if (left.length) ui.draft(left.sort(() => rnd() - 0.5).slice(0, 3), S); else take(null); } }
      mood.intensity += ((S.boss ? 1 : S.state === 'fight' ? clamp(0.4 + S.wave * 0.04 + S.mult * 0.04, 0, 0.9) : 0.3) - mood.intensity) * dt;
    }
    for (const e of [...S.foes]) if (!e.dead) act(e, dt);
    // bolts
    for (let i = S.bolts.length - 1; i >= 0; i--) {
      const b = S.bolts[i];
      if (b.home) { b.t += dt; let best = null, bd = 1e9; for (const e of S.foes) { const d = (e.x - b.x) ** 2 + (e.z - b.z) ** 2; if (!e.dead && d < bd) { bd = d; best = e; } } if (best) { const a = Math.atan2(best.x - b.x, best.z - b.z), k = 1 - Math.exp(-5 * dt); b.vx += (Math.sin(a) * 26 - b.vx) * k; b.vz += (Math.cos(a) * 26 - b.vz) * k; } if (b.t > 2.5) { S.bolts.splice(i, 1); continue; } }
      b.x += b.vx * dt; b.z += b.vz * dt; let gone = b.z < -48 || Math.abs(b.x) > 40 || b.z > 20;
      if (!gone) for (const e of S.foes) {
        if (e.dead || b.hit === e) continue;
        if (e.k === 'pearl') { // orbiting plates deflect bolts
          const dx = b.x - e.x, dz = b.z - e.z, r = Math.hypot(dx, dz); if (r < 3.7 && r > 2.9) { const a = Math.atan2(dx, dz) - e.spin, q = (((a % (TAU / 5)) + TAU / 5) % (TAU / 5)); if (Math.min(q, TAU / 5 - q) < 0.36 && !b.home) { gone = true; play('ping', 0.07); gfx.burst(b.x, 1.4, b.z, colors.pearl, 4, 8, 0.07, 0.3); break; } }
        }
        if (e.segs) { for (const s of e.segs) if ((b.x - s.x) ** 2 + (b.z - s.z) ** 2 < s.r * s.r) { hurt(e, b.d * 0.45, b.x, b.z); s.hit = 1; gone = true; break; } if (gone) break; }
        const rr = e.r + 0.25; if ((b.x - e.x) ** 2 + (b.z - e.z) ** 2 < rr * rr) { hurt(e, b.d, b.x, b.z); b.hit = e; if (b.p-- <= 0) { gone = true; break; } }
      }
      if (gone) S.bolts.splice(i, 1);
    }
    // enemy shots, with graze
    const gr = 1.75 + S.boons.halo * 0.4;
    for (let i = S.shots.length - 1; i >= 0; i--) {
      const s = S.shots[i]; if (!s) continue; s.t += dt; s.x += s.vx * dt; s.z += s.vz * dt; if (s.z > 24 || s.z < -50 || Math.abs(s.x) > 34) { S.shots.splice(i, 1); continue; }
      if (S.over) continue; const d = (s.x - S.x) ** 2 + (s.z - PZ) ** 2;
      if (d < 0.55 && S.inv <= 0) { S.shots.splice(i, 1); damage(); }
      else if (!s.g && d < gr * gr) { s.g = true; addFlare(S.dashT > 0 ? 4.5 : 3); score(15); play('graze', 0.03); for (let k = 0; k < 4; k++) gfx.spark(s.x, 1, s.z, rnd(-3, 3), rnd(4), rnd(-3, 3), TEAL, 0.4, 0.09, 3, 0); }
    }
    for (let i = S.embers.length - 1; i >= 0; i--) {
      const b = S.embers[i]; b.t += dt; const dx = S.x - b.x, dz = PZ - b.z, d = Math.hypot(dx, dz); const near = (d < 5 || b.pull) && !S.over;
      if (near) { const k = 1 - Math.exp(-6 * dt); b.vx += ((dx / d) * 26 - b.vx) * k; b.vz += ((dz / d) * 26 - b.vz) * k; } else { b.vx *= 1 - 1.5 * dt; b.vz += (6.5 - b.vz) * dt * 1.5; }
      b.x = clamp(b.x + b.vx * dt, -W - 1, W + 1); b.z += b.vz * dt;
      if (d < 1.4 && !S.over) { S.embers.splice(i, 1); play('ember'); if (b.kind === 'lamp') { S.hull = Math.min(S.maxHull, S.hull + 1); ui.toast('Lamp restored'); } else { addFlare(3.5); score(25); } gfx.burst(S.x, 1, PZ, GOLD, 8, 6, 0.08, 0.4, 0); } else if (b.z > 22) S.embers.splice(i, 1);
    }
    for (let i = S.foes.length - 1; i >= 0; i--) if (S.foes[i].dead) { free(S.foes[i]); S.foes.splice(i, 1); }
    S.over || ui.hud(S);
  }
  function take(id) { if (id) { S.boons[id]++; play('boon'); if (id === 'mend') { S.maxHull++; S.hull = Math.min(S.maxHull, S.hull + 2); } gfx.ring(S.x, 0.6, PZ, 9, GOLD, 0.9); gfx.burst(S.x, 1, PZ, GOLD, 60, 12, 0.12, 1); } S.state = 'break'; S.stT = 1; S.inv = 1; }

  // ---------- push state into the scene ----------
  const lights = [];
  function sync(dt) {
    const t = gfx.seedHead && performance.now() / 1000; lights.length = 0;
    ship.position.set(S.x ?? 0, 0.78 + Math.sin(t * 2.1) * 0.09, PZ); ship.rotation.set(Math.sin(t * 1.7) * 0.03, -(S.vx ?? 0) * 0.008, -(S.vx ?? 0) * 0.028);
    const fl = 1 + Math.sin(t * 17) * 0.05 + ((S.flare ?? 0) / 100) * 0.5; ship.userData.lamp.scale.setScalar(0.3 * fl); ship.userData.halo.scale.setScalar(0.95 * fl); ship.userData.shield.value = S.on ? clamp((S.inv ?? 0) * 1.4, 0, 1) : 0;
    if (ship.visible) { lights.push({ x: ship.position.x, y: 1.5, z: PZ - 0.3, c: GOLD, i: 1 + (S.flare ?? 0) * 0.012 }); if (dt) for (const s of [-1, 1]) gfx.spark(ship.position.x + s * 0.45, 0.7, PZ + 1.5, rnd(-0.6, 0.6) , rnd(0.6), rnd(5, 9), GOLD, 0.32, 0.15, 2, 0); }
    moths.forEach((m, i) => { m.visible = !!S.on && !S.over && i < (S.boons?.motes ?? 0); m.position.set((S.x ?? 0) + Math.cos(t * 2.2 + i * 2.1) * 2, 1.6 + Math.sin(t * 3 + i) * 0.3, PZ + Math.sin(t * 2.2 + i * 2.1) * 1.2); });
    for (const e of S.foes ?? []) {
      const u = e.m.userData, k = 1 - Math.exp(-8 * dt); e.m.position.set(e.x, e.y + Math.sin(t * 1.8 + e.ph) * 0.18, e.z);
      e.m.rotation.z += (clamp(-(e.vxs ?? 0) * 0.04, -0.7, 0.7) - e.m.rotation.z) * k;
      const face = e.st === 'lance' || (e.st === 'mark') ? e.a : e.k === 'serpentHead' ? Math.atan2(e.vxs ?? 0, (e.vzs ?? 0) + 3) : e.k === 'burr' ? e.m.rotation.y + dt * 2 : clamp((e.vxs ?? 0) * 0.04, -0.6, 0.6);
      e.m.rotation.y = e.k === 'burr' ? face : e.m.rotation.y + (face - e.m.rotation.y) * k;
      for (const m of u.mats) m.uniforms.uHit.value = e.hit * (e.boss ? 0.07 : 0.5); if (!e.boss) e.m.scale.setScalar((1 + e.hit * 0.12) * 1.45);
      if (e.k === 'vault') u.core.scale.setScalar(0.06 + e.open * 0.42); if (e.k === 'lure') u.core.scale.setScalar(0.3 + (e.st === 'mark' ? Math.min(1, e.t) * 0.5 : 0));
      if (u.spin) u.spin.rotation.y = e.spin ?? 0;
      if (e.segs) { if (dt) { const h = e.trail[0]; if (!h || Math.hypot(h.x - e.x, h.z - e.z) > 0.35) { e.trail.unshift({ x: e.x, z: e.z }); if (e.trail.length > 120) e.trail.pop(); } } e.segs.forEach((s, i) => { const p = e.trail[Math.min(e.trail.length - 1, (i + 1) * 5)] ?? e, q = e.trail[Math.min(e.trail.length - 1, (i + 1) * 5 - 3)] ?? e; s.x = p.x; s.z = p.z; s.m.position.set(p.x, 1.6 + Math.sin(t * 2.4 - i * 0.6) * 0.55, p.z); s.m.scale.setScalar(s.r * 1.05); s.m.rotation.y = Math.atan2(q.x - p.x, q.z - p.z + 0.001); s.hit = Math.max(0, (s.hit ?? 0) - dt * 6); for (const m of s.m.userData.mats) m.uniforms.uHit.value = s.hit * 0.3; if (i % 4 === 1) lights.push({ x: p.x, y: 1.8, z: p.z, c: colors.serpentHead, i: 1.2 }); }); }
      lights.push({ x: e.x, y: e.y + 0.4, z: e.z, c: colors[e.k], i: e.boss ? 5 : 1.1 });
    }
    const all = (m, arr, f) => { const n = Math.min(arr.length, m.instanceMatrix.count); for (let i = 0; i < n; i++) { f(arr[i], i); O.updateMatrix(); m.setMatrixAt(i, O.matrix); } m.count = n; m.instanceMatrix.needsUpdate = true; };
    all(boltM, S.bolts ?? [], (b) => { O.position.set(b.x, 1.1, b.z); O.rotation.set(0, Math.atan2(b.vx, b.vz), 0); O.scale.setScalar(b.home ? 0.8 : 1.5); });
    all(shotM, S.shots ?? [], (b) => { O.position.set(b.x, 1.1, b.z); O.rotation.set(0, 0, 0); O.scale.setScalar(Math.min(1, b.t * 8 + 0.3) * (1 + Math.sin(t * 14 + b.x) * 0.06)); });
    all(emberM, S.embers ?? [], (b) => { O.position.set(b.x, 1 + Math.sin(t * 5 + b.x) * 0.2, b.z); O.rotation.set(0, t * 3, 0); if (b.kind === 'lamp') O.scale.set(4.5, 4.5, 0.7); else O.scale.set(1.8, 1.8, 0.3); });
    for (const b of (S.shots ?? []).slice(0, 5)) lights.push({ x: b.x, y: 1.1, z: b.z, c: ROSE, i: 0.45 });
    return lights;
  }
  // Compile every shader up front so first appearances never hitch.
  for (const k of Object.keys(FAUNA)) model(k);
  for (const b of beams) b.visible = true;
  for (const m of moths) m.visible = true;
  gfx.renderer.compile(scene, gfx.camera);
  for (const o of [...scene.children]) if (o.userData?.mats) { scene.remove(o); }
  for (const b of beams) b.visible = false;
  for (const m of moths) m.visible = false;
  return { S, input, reset, idle, step, sync, take, spawn, startWave, damage, doFlare, ship, PZ, SPEED };
}
