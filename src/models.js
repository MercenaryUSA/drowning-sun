// Procedural models: the lantern skiff and the glass fauna. Everything faces +z (toward the player).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { C, U } from './gfx.js';

const ANIM = {
  none: '',
  bell: 'float pu=sin(T*4.); p.xz*=1.+.16*pu*smoothstep(1.,-.3,p.y); p.y+=.1*pu;',
  tent: 'float q=max(0.,-p.y); p.x+=sin(T*3.2+q*2.2+p.z*4.)*.16*q; p.z+=cos(T*2.6+q*1.9+p.x*4.)*.16*q-q*.2;',
  wing: 'float q=abs(p.x); p.y+=sin(T*5.-q*1.3)*q*.3; p.x+=sin(T*3.+p.z*1.6)*.2*smoothstep(0.,-3.,p.z);',
  eel: 'float q=smoothstep(1.2,-2.4,p.z); p.x+=sin(T*11.+p.z*2.1)*.42*q;',
  spike: 'p*=1.+.07*sin(T*6.+p.x*3.+p.y*4.);',
};
const VS = (anim) => `uniform float uTime,uPh; varying vec3 vN,vV,vO; void main(){ float T=uTime+uPh; vec3 p=position; ${ANIM[anim]} vO=p; vec4 mv=modelViewMatrix*vec4(p,1.); vN=normalMatrix*normal; vV=-mv.xyz; gl_Position=projectionMatrix*mv; }`;

// Translucent bioluminescent flesh: dark body, bright fresnel rim, travelling bands of light.
function glass(rim, body, anim = 'none', o = {}) {
  return new THREE.ShaderMaterial({
    transparent: true, side: THREE.DoubleSide, depthWrite: o.depth ?? true,
    uniforms: { uTime: U.uTime, uPh: { value: 0 }, uHit: { value: 0 }, uRim: { value: C(rim) }, uBody: { value: C(body) }, uGain: { value: o.gain ?? 1 }, uA0: { value: o.a ?? 0.6 } },
    vertexShader: VS(anim),
    fragmentShader: `uniform float uTime,uPh,uHit,uGain,uA0; uniform vec3 uRim,uBody; varying vec3 vN,vV,vO;
    void main(){ vec3 N=normalize(vN),V=normalize(vV); float f=clamp(1.-abs(dot(N,V)),0.,1.); float r=pow(f,2.2);
      float b=.5+.5*sin(vO.y*7.+vO.z*4.-uTime*3.5+uPh); float v=.5+.5*sin(vO.x*9.+sin(vO.z*6.)*1.6);
      vec3 H=normalize(V+normalize(vec3(.3,.7,-.2))); float s=pow(max(abs(dot(N,H)),0.),40.);
      vec3 c=uBody*(.5+.5*abs(N.y))+uRim*(r*1.9+pow(b,6.)*.4+pow(v,10.)*.3)*uGain+vec3(1.)*s*.7;
      vec3 irid=.5+.5*cos(6.283*(f*1.1+vec3(0.,.33,.67))+uPh); c+=irid*r*.28;
      c=mix(c,vec3(2.6,2.3,2.),uHit); gl_FragColor=vec4(c,clamp(uA0+r+s+uHit,0.,1.)); }`,
  });
}
export function glow(hex, m = 2.2, pow = 2) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uC: { value: C(hex, m) } },
    vertexShader: 'varying vec3 vN,vV; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalMatrix*normal; vV=-mv.xyz; gl_Position=projectionMatrix*mv; }',
    fragmentShader: `uniform vec3 uC; varying vec3 vN,vV; void main(){ float f=max(dot(normalize(vN),normalize(vV)),0.); gl_FragColor=vec4(uC*(pow(f,${pow.toFixed(1)})*.8+pow(f,10.)),1.); }`,
  });
}

const lathe = (pts, seg = 28) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
function param(fn, u, v) { // parametric grid
  const p = [], ix = [];
  for (let j = 0; j <= v; j++) for (let i = 0; i <= u; i++) p.push(...fn(i / u, j / v));
  for (let j = 0; j < v; j++) for (let i = 0; i < u; i++) { const a = j * (u + 1) + i, b = a + u + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals();
  const nr = g.attributes.normal; for (let i = 0; i < nr.count; i++) if (!(Math.hypot(nr.getX(i), nr.getY(i), nr.getZ(i)) > 0.5)) nr.setXYZ(i, 0, 1, 0); // collapsed poles have no normal
  return g;
}
const tendril = (x, z, len, w) => param((a, t) => { const r = w * (1 - t * 0.85), an = a * 6.283; return [x * (1 + t * 0.3) + Math.cos(an) * r, -t * len, z * (1 + t * 0.3) + Math.sin(an) * r]; }, 5, 14);
const tendrils = (n, rad, len, w) => mergeGeometries(Array.from({ length: n }, (_, i) => tendril(Math.cos((i / n) * 6.283) * rad, Math.sin((i / n) * 6.283) * rad, len * (0.75 + 0.5 * ((i * 7) % 5) / 5), w)));
const bell = (seg = 32, scallop = 8) => param((u, v) => { const a = u * 6.283, t = v * 1.85, r = Math.sin(t) * (1 + (v > 0.8 ? (v - 0.8) * 0.5 * Math.cos(a * scallop) : 0)); return [Math.cos(a) * r, Math.cos(t) * 0.95 + (v > 0.85 ? Math.cos(a * scallop) * 0.07 : 0), Math.sin(a) * r]; }, seg, 16);
const manta = () => param((u, v) => {
  const s = u * 2 - 1, q = Math.abs(s), chord = 1.5 * Math.pow(1 - q, 0.8) + 0.04, lead = 0.9 - q * q * 0.9;
  return [s * 2.1, (1 - q) * 0.26 * Math.sin(v * 3.14), lead - v * chord - q * 0.5];
}, 30, 10);
const nautilus = () => param((u, v) => { const t = u * 11.5, R = 0.1 * Math.exp(t * 0.2), r = R * 0.62, a = v * 6.283; return [Math.sin(a) * r * 1.25, -Math.cos(-t + 11.5) * 0 + Math.sin(t) * (R + Math.cos(a) * r) * 1.25, Math.cos(t) * (R + Math.cos(a) * r) * 1.25]; }, 90, 12);
const spikes = (n, r, len, w) => mergeGeometries(Array.from({ length: n }, (_, i) => {
  const y = 1 - (i / (n - 1)) * 2, a = i * 2.39996, q = Math.sqrt(1 - y * y), d = new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q);
  const g = new THREE.ConeGeometry(w, len, 5); g.translate(0, r + len / 2 - 0.05, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d)); return g;
}));
const angler = () => param((u, v) => { const a = u * 6.283, t = v, z = 1 - t * 2.4, r = 0.85 * Math.pow(Math.sin(Math.min(1, t * 0.93 + 0.12) * 3.05), 0.75) + 0.02; return [Math.cos(a) * r, Math.sin(a) * r * 0.85 + (t > 0.8 ? Math.sin(a) * (t - 0.8) * 3 : 0), z]; }, 20, 18);

const sphere = new THREE.SphereGeometry(1, 20, 14);
const geo = {};
const G = (k, f) => (geo[k] ??= f());

function build(parts) {
  const g = new THREE.Group(); g.userData.mats = [];
  for (const [ge, mat, t] of parts) {
    const m = new THREE.Mesh(ge, mat); if (t) { if (t.p) m.position.set(...t.p); if (t.s) Array.isArray(t.s) ? m.scale.set(...t.s) : m.scale.setScalar(t.s); if (t.r) m.rotation.set(...t.r); if (t.o) m.renderOrder = t.o; if (t.n) g.userData[t.n] = m; }
    if (mat.uniforms?.uHit) g.userData.mats.push(mat); g.add(m);
  }
  return g;
}
const A = '#ff9a4a';
export const FAUNA = {
  lull: () => build([
    [sphere, glow('#49ffe0', 2.4), { s: 0.42, p: [0, 0.35, 0] }],
    [G('tend', () => tendrils(8, 0.5, 1.5, 0.05)), glass('#2affd2', '#06463f', 'tent', { gain: 1.3 }), {}],
    [G('bell', () => bell()), glass('#3dffdc', '#04403f', 'bell', { a: 0.4 }), { o: 2 }]]),
  veil: () => build([
    [G('manta', manta), glass('#5a8bff', '#0a1650', 'wing', { a: 0.75 }), {}],
    [G('tail', () => param((u, t) => { const a = u * 6.283, r = 0.07 * (1 - t); return [Math.cos(a) * r, Math.sin(a) * r, -0.5 - t * 2.4]; }, 5, 16)), glass('#7aa5ff', '#102070', 'wing'), {}],
    [sphere, glow('#8fb4ff', 2.6), { s: [0.24, 0.16, 0.5], p: [0, 0.2, 0.2] }]]),
  needle: () => build([
    [G('eel', () => param((u, t) => { const a = u * 6.283, r = 0.27 * Math.sin(Math.min(1, t * 1.08 + 0.04) * 3.0) ** 0.6 * (1 - t * 0.5); return [Math.cos(a) * r, Math.sin(a) * r * 1.3, 1.3 - t * 3.9]; }, 10, 34)), glass('#ffd84a', '#4a2c04', 'eel', { a: 0.8, gain: 1.3 }), {}],
    [sphere, glow('#fff0a0', 2.6), { s: [0.26, 0.22, 0.4], p: [0, 0.05, 1.1] }]]),
  burr: () => build([
    [sphere, glow('#ff4a8a', 2.2), { s: 0.45, n: 'core' }],
    [G('spk', () => mergeGeometries([spikes(34, 0.5, 0.75, 0.08), new THREE.IcosahedronGeometry(0.55, 2).toNonIndexed()].map((g) => { const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); return n; }))), glass('#ff3d9a', '#3c0630', 'spike', { a: 0.55 }), { o: 2 }]]),
  vault: () => build([
    [G('naut', nautilus), glass('#d58bff', '#2a0c48', 'none', { a: 0.9, gain: 0.9 }), { s: 1.25, r: [0.25, 0.5, 0] }],
    [G('vten', () => tendrils(6, 0.22, 0.9, 0.06)), glass('#ff9af0', '#501050', 'tent'), { p: [0, 0.3, 0.9], r: [-1.1, 0, 0] }],
    [sphere, glow('#f0b0ff', 2.6), { s: 0.36, p: [0, 0.4, 0.95], n: 'core' }]]),
  lure: () => build([
    [G('ang', angler), glass('#ff7a3a', '#32100a', 'none', { a: 0.92 }), { s: 1.1 }],
    [G('teeth', () => mergeGeometries(Array.from({ length: 13 }, (_, i) => { const a = (i / 13) * 6.283, g = new THREE.ConeGeometry(0.06, 0.42, 4); g.rotateX(1.57); g.translate(Math.cos(a) * 0.48, Math.sin(a) * 0.4, 1.05); return g; }))), glass('#ffe0c0', '#a07050', 'none', { a: 1 }), {}],
    [G('stalk', () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0.7, -0.2], [0, 1.6, 0.2], [0, 1.75, 1.1], [0, 1.25, 1.7]].map((p) => new THREE.Vector3(...p))), 16, 0.045, 5)), glass(A, '#401808', 'none', { a: 1 }), {}],
    [sphere, glow('#ffb060', 3), { s: 0.3, p: [0, 1.15, 1.75], n: 'core' }],
    [sphere, glow('#ffe0a0', 2.4), { s: 0.13, p: [0.48, 0.42, 0.7] }], [sphere, glow('#ffe0a0', 2.4), { s: 0.13, p: [-0.48, 0.42, 0.7] }]]),
  crown: () => {
    const g = build([
      [sphere, glow('#b8fff0', 2.2), { s: 1.5, p: [0, 1.2, 0], n: 'core' }],
      [G('ctend', () => tendrils(16, 1.9, 4.2, 0.12)), glass('#4affd8', '#05443e', 'tent', { gain: 1.3 }), { p: [0, 0.6, 0] }],
      [G('cbell2', () => bell(64, 12)), glass('#ff8ad0', '#40103a', 'bell', { a: 0.25, depth: false }), { s: 2.2, p: [0, 1.1, 0], o: 2 }],
      [G('cbell', () => bell(72, 14)), glass('#7affe8', '#04383c', 'bell', { a: 0.28, depth: false }), { s: [3.6, 3, 3.6], p: [0, 1, 0], o: 3 }]]);
    const h = new THREE.Group(); for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(sphere, glow(i % 2 ? '#ffd27a' : '#ff7ac0', 2.4)); m.scale.setScalar(0.24); m.position.set(Math.cos((i / 12) * 6.283) * 4.2, 2.6, Math.sin((i / 12) * 6.283) * 4.2); h.add(m); }
    g.add(h); g.userData.spin = h; return g;
  },
  serpentHead: () => build([
    [G('shead', () => param((u, v) => { const a = u * 6.283, z = 1.9 - v * 3.6, r = (0.35 + Math.sin(v * 2.6) * 1.0) * (v < 0.02 ? 0.4 : 1); return [Math.cos(a) * r * 1.15, Math.sin(a) * r * 0.75, z]; }, 24, 18)), glass('#ff5a4a', '#3a0810', 'none', { a: 0.95, gain: 1.2 }), {}],
    [G('horns', () => mergeGeometries([-1, 1, -0.45, 0.45].map((s) => { const g = new THREE.ConeGeometry(0.17, 2.6, 6); g.rotateX(-1.25); g.rotateY(-s * 0.35); g.translate(s * 0.95, 1, -1.5); return g; }))), glass('#ffc07a', '#5a2010', 'none', { a: 1 }), {}],
    [sphere, glow('#fff0a0', 3), { s: [0.3, 0.2, 0.36], p: [0.72, 0.45, 0.8], n: 'core' }], [sphere, glow('#fff0a0', 3), { s: [0.3, 0.2, 0.36], p: [-0.72, 0.45, 0.8] }],
    [sphere, glow('#ff6a2a', 2.6), { s: 0.4, p: [0, 0, 1.8] }]]),
  serpentSeg: () => build([
    [sphere, glow('#ff7a3a', 1.8), { s: 0.55 }],
    [G('sseg', () => { const a = new THREE.SphereGeometry(1, 20, 12), parts = [a]; for (const [x, y, rz] of [[0, 1.15, 0], [1.1, 0.3, -1.2], [-1.1, 0.3, 1.2]]) { const c = new THREE.ConeGeometry(0.26, 1.1, 5); c.rotateX(-0.5); c.rotateZ(rz); c.translate(x, y, -0.2); parts.push(c); } return mergeGeometries(parts); }), glass('#ff4a5a', '#30060f', 'none', { a: 0.75 }), {}]]),
  pearl: () => {
    const g = build([
      [sphere, glass('#c8a8ff', '#05030c', 'none', { a: 1, gain: 0.5 }), { s: 2.1, p: [0, 1, 0] }],
      [sphere, glow('#a070ff', 1.1, 1), { s: 2.5, p: [0, 1, 0] }],
      [sphere, glow('#ffffff', 2.4), { s: 0.5, p: [0, 1.7, 1.9], n: 'core' }]]);
    const h = new THREE.Group(); g.userData.plates = []; const mat = glass('#a868ff', '#1a0e3a', 'none', { a: 0.85, gain: 0.5 });
    for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(G('plate', () => param((u, v) => { const a = (u - 0.5) * 0.8, b = v * 1.5 - 0.5, r = 3.5 + 0.12 * Math.cos(u * 40); return [Math.sin(a) * r * Math.cos(b * 0.6), b * 2.2 + 0.6, Math.cos(a) * r * Math.cos(b * 0.6)]; }, 24, 12)), mat); m.rotation.y = (i / 5) * 6.283; h.add(m); }
    g.add(h); g.userData.spin = h; g.userData.mats.push(mat); return g;
  },
};

export function makeShip() {
  const g = new THREE.Group();
  const hull = new THREE.MeshPhysicalMaterial({ color: '#9fb4cc', metalness: 0.9, roughness: 0.36, clearcoat: 0.35, clearcoatRoughness: 0.4, iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessMinimum: 200, iridescenceThicknessMaximum: 600, envMapIntensity: 1.5, side: THREE.DoubleSide });
  const dark = new THREE.MeshPhysicalMaterial({ color: '#132033', metalness: 0.8, roughness: 0.42, envMapIntensity: 2 });
  const add = (ge, m, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) => { const o = new THREE.Mesh(ge, m); o.position.set(...p); o.rotation.set(...r); o.scale.set(...s); g.add(o); return o; };
  const body = param((u, v) => { const a = u * 6.283, r = Math.pow(Math.sin(Math.min(1, v * 0.86 + 0.02) * 3.1), 0.8); return [Math.cos(a) * r * 0.34, Math.sin(a) * r * 0.26, -1.75 + v * 2.9]; }, 18, 22);
  add(body, hull);
  for (const s of [-1, 1]) {
    // sweeping sail-wing, outrigger float, strut light
    add(param((u, v) => { const x = 0.2 + u * 1.55, ch = 1.25 * (1 - u * 0.72); return [s * x, 0.05 + u * u * 0.75 + Math.sin(v * 3.14) * 0.06, -0.25 + u * 0.75 - ch * 0.5 + v * ch]; }, 12, 6), hull);
    add(param((u, v) => { const a = u * 6.283, r = Math.sin(v * 3.1) ** 0.7 * 0.16; return [s * 1.15 + Math.cos(a) * r, -0.32 + Math.sin(a) * r, -0.9 + v * 2.2]; }, 10, 14), dark);
    add(new THREE.BoxGeometry(0.9, 0.05, 0.22), dark, [s * 0.65, -0.15, 0.2], [0, 0, -s * 0.35]);
    add(new THREE.CylinderGeometry(0.02, 0.02, 1.1, 5), new THREE.MeshBasicMaterial({ color: C('#ffb45c', 2.6) }), [s * 1.72, 0.78, 0.42], [1.57, 0, 0]);
    add(sphere, glow('#ffc070', 1.8), [s * 0.42, 0.02, 1.12], [0, 0, 0], [0.15, 0.15, 0.4]);
  }
  add(new THREE.TorusGeometry(0.42, 0.035, 8, 36), hull, [0, 0.42, 0.15], [0.35, 0, 0]);
  const lamp = add(sphere, glow('#ffe2a0', 3.4), [0, 0.42, 0.15], [0, 0, 0], [0.3, 0.3, 0.3]);
  const halo = add(sphere, glow('#ff9a3c', 0.3, 3), [0, 0.42, 0.15], [0, 0, 0], [0.95, 0.95, 0.95]);
  // bubble shield (shown while invulnerable)
  const shield = add(sphere, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime, uK: { value: 0 } },
    vertexShader: 'varying vec3 vN,vV,vO; void main(){ vO=position; vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalMatrix*normal; vV=-mv.xyz; gl_Position=projectionMatrix*mv; }',
    fragmentShader: 'uniform float uTime,uK; varying vec3 vN,vV,vO; void main(){ float f=pow(clamp(1.-abs(dot(normalize(vN),normalize(vV))),0.,1.),2.5); float h=pow(.5+.5*sin(vO.y*22.+sin(vO.x*14.)*2.-uTime*9.),8.); gl_FragColor=vec4(vec3(.5,.9,1.)*(f*1.6+h*.18)*uK,1.); }' }), [0, 0.1, 0], [0, 0, 0], [2.1, 1.5, 2.1]);
  g.userData = { lamp, halo, shield: shield.material.uniforms.uK };
  g.scale.setScalar(1.12);
  return g;
}

export function makeBolts(hex, n, kind) {
  const ge = kind === 'bolt' ? new THREE.SphereGeometry(1, 10, 8).scale(0.13, 0.13, 0.95) : new THREE.SphereGeometry(0.46, 16, 12);
  const m = new THREE.InstancedMesh(ge, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: kind === 'bolt' ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { uC: { value: C(hex) }, uTime: U.uTime },
    vertexShader: 'varying vec3 vN,vV; void main(){ vec4 mv=viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.); vN=mat3(viewMatrix)*mat3(instanceMatrix)*normal; vV=-mv.xyz; gl_Position=projectionMatrix*mv; }',
    fragmentShader: kind === 'bolt'
      ? 'uniform vec3 uC; varying vec3 vN,vV; void main(){ float f=max(dot(normalize(vN),normalize(vV)),0.); gl_FragColor=vec4(mix(uC*1.6,vec3(2.6,2.3,1.9),pow(f,3.))*pow(f,.8),1.); }'
      : 'uniform vec3 uC; varying vec3 vN,vV; void main(){ float f=max(dot(normalize(vN),normalize(vV)),0.); float core=smoothstep(.86,.95,f); vec3 c=mix(uC*1.15,vec3(1.5,1.1,1.25),core); c*=mix(.4,1.,smoothstep(.1,.4,f)); gl_FragColor=vec4(c,smoothstep(.02,.22,f)); }',
  }), n);
  m.frustumCulled = false; m.count = 0; m.renderOrder = 7; return m;
}
