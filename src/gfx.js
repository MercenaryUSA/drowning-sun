// Rendering: sky, sea, pillars, particles, post-processing.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const V3 = THREE.Vector3;
export const C = (hex, m = 1) => new THREE.Color(hex).multiplyScalar(m);
export const NL = 22; // water lights
const NR = 10; // water ripples

export const PALETTES = [
  { a: '#ffb45c', b: '#c2325a', h: '#0d4a5c', z: '#030817' }, // ember over teal
  { a: '#8affd8', b: '#2a5cff', h: '#1b2a6b', z: '#02050f' }, // cold aurora
  { a: '#ff6a5a', b: '#8a1a7a', h: '#4a1230', z: '#0a0210' }, // blood tide
  { a: '#e8c8ff', b: '#6a3cff', h: '#123a52', z: '#04031a' }, // violet dawn
];

// One set of uniform objects shared by every world shader.
export const U = {
  uTime: { value: 0 }, uScroll: { value: 0 },
  uA: { value: C('#ffb45c') }, uB: { value: C('#c2325a') }, uH: { value: C('#0d4a5c') }, uZ: { value: C('#030817') },
  uSurge: { value: 0 },
};

const NOISE = /* glsl */`
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.1; a*=.5; } return s; }
`;
const SKY = /* glsl */`
uniform float uTime,uSurge; uniform vec3 uA,uB,uH,uZ;
const vec3 SUN=vec3(0.,.0610,-.9981);
const float SR=.135;
vec3 sunlight(vec3 d){
  vec3 up=normalize(cross(vec3(1,0,0),-SUN)); up*=sign(up.y);
  vec2 p=vec2(d.x,dot(d,up)); float r=length(p); if(d.z>0.) return vec3(0);
  vec2 n=p/max(r,1e-4);
  float st=fbm(n*3.2+vec2(uTime*.05,-uTime*.03)+r*1.5);
  float fine=noise(n*16.+vec2(uTime*.12,r*5.));
  float out_=max(r-SR,0.);
  float edge=smoothstep(SR-.003,SR+.002,r);
  float rim=exp(-out_*95.)*1.9;
  float cor=exp(-out_*(12.-st*9.))*(.06+st*st*1.7)*(.75+.4*fine);
  float halo=exp(-out_*4.)*.11;
  vec3 c=mix(uB,uA,exp(-out_*8.))*cor+mix(uA,vec3(1.,.93,.82),.65)*rim+uB*halo;
  float bead=exp(-length(p-SR*vec2(.72,.69))*80.);
  c+=vec3(1.,.95,.85)*bead*6.;
  c*=edge*(1.+uSurge*.6);
  c+=(1.-edge)*uB*.006*(1.+2.*pow(r/SR,6.));
  return c;
}
`;

export function makeGfx(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the grade pass encodes sRGB itself
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 900);

  // ---------- sky ----------
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: U,
    vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=vec4(p.xy,p.w*.99999,p.w); }`,
    fragmentShader: `varying vec3 vD; ${NOISE}${SKY}
    void main(){
      vec3 d=normalize(vD); float y=max(d.y,0.);
      vec3 c=mix(uH*.85,uZ,smoothstep(0.,.42,y));
      vec2 q=d.xz/(y+.28);
      float neb=fbm(q*1.1+fbm(q*1.6-uTime*.008)*1.6);
      float neb2=fbm(q*2.4+8.);
      c+=uB*pow(neb,3.5)*.32*smoothstep(0.,.25,y); c+=uH*pow(neb2,2.5)*.4; c*=.62;
      // aurora curtains
      float cx=d.x*5.+fbm(vec2(d.x*3.,uTime*.06))*2.4;
      float cur=pow(noise(vec2(cx*1.7,uTime*.1)),3.)*(.55+.45*noise(vec2(cx*15.,uTime*.7)));
      float band=smoothstep(.04,.14,y)*exp(-max(y-.14,0.)*6.5);
      c+=mix(uA,uH*3.5,smoothstep(.06,.35,y))*cur*band*.42;
      // stars
      for(int k=0;k<2;k++){ vec2 g=vec2(atan(d.x,-d.z),asin(d.y))*(90.+80.*float(k)); vec2 id=floor(g); float h=hash(id+float(k)*17.);
        if(h>.955){ vec2 o=vec2(hash(id+3.),hash(id+7.))*.6+.2; float s=smoothstep(.16,0.,length(fract(g)-o));
          c+=s*(h-.955)*28.*(.6+.4*sin(uTime*2.+h*900.))*smoothstep(.02,.2,y); } }
      c*=1.-.97*smoothstep(.138,.133,length(d-SUN));
      c+=sunlight(d);
      // low fog, lit by the corona
      c+=mix(uH,uB,exp(-d.x*d.x*10.))*exp(-y*24.)*.2;
      gl_FragColor=vec4(c,1.);
    }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 32), skyMat);
  sky.frustumCulled = false; sky.renderOrder = -10;
  scene.add(sky);

  const pm = new THREE.PMREMGenerator(renderer);
  const bake = () => { const s = new THREE.Scene(); s.add(new THREE.Mesh(sky.geometry, skyMat)); const t = pm.fromScene(s, 0, 0.3, 900); const old = scene.environment; scene.environment = t.texture; old?.dispose(); };

  // ---------- sea ----------
  const seaU = {
    ...U,
    uL: { value: Array.from({ length: NL }, () => new THREE.Vector4(0, 1, 0, 0)) },
    uLC: { value: Array.from({ length: NL }, () => new THREE.Color(0)) },
    uR: { value: Array.from({ length: NR }, () => new THREE.Vector4(0, 0, 99, 0)) },
    uShip: { value: new THREE.Vector4(0, 0, 9, 0) },
  };
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: seaU,
    vertexShader: `varying vec3 vP; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `varying vec3 vP; uniform float uScroll; uniform vec4 uL[${NL}]; uniform vec3 uLC[${NL}]; uniform vec4 uR[${NR}]; uniform vec4 uShip;
    ${NOISE}${SKY}
    vec2 lod;
    float swell(vec2 p){ float t=uTime; float h=0.;
      h+=sin(p.x*.32+t*.7+p.y*.12)*.5; h+=sin(p.y*.55-t*.4+p.x*.2)*.34;
      h+=(noise(p*.85+vec2(t*.35,0.))-.5)*1.05; h+=(noise(p*2.3-vec2(t*.5,t*.2))-.5)*.42*lod.x; h+=(noise(p*6.1+vec2(0.,t*.8))-.5)*.13*lod.y;
      return h; }
    void main(){
      vec3 V=cameraPosition-vP; float dist=length(V); V/=dist;
      vec2 p=vP.xz-vec2(0.,uScroll);
      lod=vec2(1.-smoothstep(25.,90.,dist),1.-smoothstep(10.,34.,dist)); float e=.04+dist*.0035; float h0=swell(p);
      vec2 g=vec2(swell(p+vec2(e,0.))-h0,swell(p+vec2(0.,e))-h0)/e;
      g*=.3*exp(-dist*.009)+.045;
      float foam=0.;
      for(int i=0;i<${NR};i++){ vec4 r=uR[i]; if(r.w>0.){ vec2 q=vP.xz-r.xy; float l=length(q); float x=l-r.z;
        float w=exp(-x*x*1.6)*r.w; g+=q/max(l,.1)*cos(x*3.2)*w*.75; foam+=exp(-x*x*9.)*r.w*.35; } }
      // ship wake
      vec2 s=vP.xz-uShip.xz; float bz=s.y+.4;
      if(bz>0.){ float w=abs(s.x-uShip.w*bz*.03); float arm=exp(-pow((w-bz*.34-.25)*2.1,2.))*exp(-bz*.16);
        g.x+=sin(bz*5.-uTime*16.)*arm*.4; foam+=arm*.6*(.4+noise(vec2(w*5.,bz*4.-uTime*18.)));
        foam+=exp(-w*w*7.)*exp(-bz*.3)*noise(vec2(w*7.,bz*3.-uTime*20.))*.9; }
      vec3 N=normalize(vec3(-g.x,1.,-g.y));
      vec3 R=reflect(-V,N); R.y=abs(R.y);
      float fr=.035+.965*pow(clamp(1.-dot(N,V),0.,1.),5.);
      vec3 refl=mix(uH*.5,uZ,smoothstep(0.,.42,R.y));
      float cx=R.x*5.; refl+=uA*pow(noise(vec2(cx*1.7,uTime*.1)),3.)*smoothstep(.04,.14,R.y)*exp(-max(R.y-.14,0.)*6.5)*.25;
      refl+=min(sunlight(normalize(R)),vec3(1.6));
      vec3 deep=uZ*.55+uH*.045;
      vec3 c=deep+refl*fr*1.25;
      c+=uA*pow(max(dot(R,normalize(SUN+vec3(0.,.1,0.))),0.),70.)*.35;
      c+=uH*smoothstep(.35,1.1,h0)*.16*exp(-dist*.02);
      float pl=0.; vec2 pg=p*3.2; vec2 id=floor(pg); float hh=hash(id); if(hh>.82){ pl=smoothstep(.3,.0,length(fract(pg)-.3-.4*vec2(hash(id+1.),hash(id+2.))))*(.5+.5*sin(uTime*3.+hh*400.)); }
      for(int i=0;i<${NL};i++){ float I=uL[i].w; if(I<=0.) continue; vec3 L=uL[i].xyz-vP; float d2=dot(L,L);
        vec3 l=L/sqrt(max(d2,1e-4));
        float sp=pow(max(dot(R,l),0.),42.)*22./(14.+d2)+pow(max(dot(R,l),0.),9.)*1.6/(6.+d2);
        float sc=.55/(1.+d2*.28);
        c+=uLC[i]*I*(sp+sc*(.16+.25*max(h0,0.)+pl*3.)+foam*sc*.9); }
      c+=mix(uH*2.2,uA,.35)*foam*.2;
      float f=1.-exp(-pow(dist*.0052,2.2));
      vec3 vd=-V; vec3 fog=uH*.53+mix(uH,uB,exp(-vd.x*vd.x*10.))*.2+uB*exp(-vd.x*vd.x*26.)*.1;
      c=mix(c,fog,f*.72);
      gl_FragColor=vec4(c,1.);
    }`,
  }));
  scene.add(sea);

  // ---------- drifting monoliths ----------
  const NP = 46;
  const pg = new THREE.CylinderGeometry(0.16, 1.0, 1, 5, 6); pg.translate(0, 0.5, 0);
  const pillars = new THREE.InstancedMesh(pg, new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: `varying vec3 vN,vW; varying float vY,vS; void main(){ vY=position.y; vS=instanceMatrix[3].x; vec4 w=instanceMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(instanceMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `varying vec3 vN,vW; varying float vY,vS; uniform vec3 uA,uB,uH,uZ; uniform float uTime;
    ${NOISE}
    void main(){ vec3 V=normalize(cameraPosition-vW); float n=noise(vW.xy*vec2(2.2,.7)+vS)*.6+noise(vW.zy*vec2(6.,1.2))*.4;
      float back=pow(clamp(1.-abs(dot(normalize(vN),V)),0.,1.),2.); float toSun=smoothstep(.1,-1.,vN.z);
      vec3 c=uZ*.5+uH*.1*n+mix(uB,uA,.5)*(back*.22+toSun*.12)*n*.45;
      float cell=step(.84,hash(floor(vec2(atan(vN.x,vN.z)*3.,vW.y*2.2))+floor(vS)));
      float rune=cell*smoothstep(.3,.0,abs(fract(vW.y*2.2)-.5))*smoothstep(0.,.2,vY)*smoothstep(.75,.3,vY);
      c+=uA*rune*(.6+.5*sin(uTime*1.3+vS*3.+vW.y));
      float d=length(cameraPosition-vW); c=mix(c,uH*.4+uB*.1,(1.-exp(-d*d*.00005))*.8);
      c+=uH*exp(-vW.y*1.3)*.3; gl_FragColor=vec4(c,1.); }`,
  }), NP);
  pillars.frustumCulled = false; scene.add(pillars);
  const pd = Array.from({ length: NP }, (_, i) => ({ s: i % 2 ? 1 : -1, o: 2 + Math.pow(Math.random(), 1.6) * 46, z: (i / NP) * 260, w: 0.7 + Math.random() * 1.7, h: 5 + Math.random() * 15, r: Math.random() * 6, t: (Math.random() - 0.5) * 0.28 }));
  const M = new THREE.Object3D();
  function movePillars(W) {
    pd.forEach((p, i) => {
      const z = ((p.z + U.uScroll.value) % 260) - 235;
      M.position.set(p.s * (W + 5 + p.o), -0.5, z); M.rotation.set(0, p.r, p.t);
      M.scale.set(p.w, p.h * (0.45 + Math.min(1, p.o / 14) * 0.75), p.w); M.updateMatrix(); pillars.setMatrixAt(i, M.matrix);
    });
    pillars.instanceMatrix.needsUpdate = true;
  }

  // ---------- stateless GPU particles (velocity-stretched billboards) ----------
  const MAXP = 7000;
  const ig = new THREE.InstancedBufferGeometry();
  ig.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); ig.setIndex([0, 1, 2, 0, 2, 3]);
  const attr = (n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * k), k); a.setUsage(THREE.DynamicDrawUsage); ig.setAttribute(n, a); return a; };
  const aP = attr('aP', 3), aV = attr('aV', 3), aC = attr('aC', 3), aM = attr('aM', 4), aG = attr('aG', 2);
  aM.array.fill(-99); ig.instanceCount = MAXP;
  const pTime = { value: 0 };
  const pmesh = new THREE.Mesh(ig, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: pTime },
    vertexShader: `attribute vec3 aP,aV,aC; attribute vec4 aM; attribute vec2 aG; uniform float uT; varying vec2 vUv; varying vec3 vC; varying float vK;
    void main(){ float t=uT-aM.x, k=t/aM.y; vUv=position.xy; vC=aC; vK=k;
      if(k<0.||k>=1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
      float e=exp(-aM.w*t); vec3 p=aP+aV*(1.-e)/aM.w; p.y+=.5*aG.x*t*t; vec3 v=aV*e; v.y+=aG.x*t;
      p.y=abs(p.y-.03)+.03;
      vec4 mv=viewMatrix*vec4(p,1.); vec3 vv=mat3(viewMatrix)*v; float sp=length(vv.xy);
      vec2 dir=sp>.01?vv.xy/sp:vec2(0.,1.); vec2 nrm=vec2(-dir.y,dir.x);
      float s=aM.z*(1.-k*k); mv.xy+=nrm*position.x*s+dir*position.y*(s+min(sp*aG.y,4.)); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec2 vUv; varying vec3 vC; varying float vK; void main(){ float r=dot(vUv,vUv); if(r>1.) discard; float a=pow(1.-r,2.); gl_FragColor=vec4(vC*(a+pow(a,6.)*1.5)*(1.-vK),a); }`,
  }));
  pmesh.frustumCulled = false; pmesh.renderOrder = 8; scene.add(pmesh);
  let head = 0, dirty = 0;
  const seedHead = () => head;
  function spark(x, y, z, vx, vy, vz, c, life, size, drag = 2, grav = -6, stretch = 0.06) {
    const i = head; head = (head + 1) % MAXP; dirty++;
    aP.setXYZ(i, x, y, z); aV.setXYZ(i, vx, vy, vz); aC.setXYZ(i, c.r, c.g, c.b); aM.setXYZW(i, pTime.value, life, size, drag); aG.setXY(i, grav, stretch);
  }
  function burst(x, y, z, c, n, sp = 12, size = 0.12, life = 0.9, grav = -7) {
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * 6.283, q = Math.sqrt(1 - u * u), s = sp * (0.2 + Math.random() * 0.9);
      spark(x, y, z, Math.cos(a) * q * s, Math.abs(u) * s * 0.9, Math.sin(a) * q * s, c, life * (0.4 + Math.random() * 0.8), size * (0.4 + Math.random()), 1.8, grav);
    }
  }
  function flushParticles() {
    if (!dirty) return;
    const n = Math.min(dirty, MAXP); let s = (head - n + MAXP) % MAXP;
    const parts = s + n <= MAXP ? [[s, n]] : [[s, MAXP - s], [0, n - (MAXP - s)]];
    for (const a of [aP, aV, aC, aM, aG]) { a.clearUpdateRanges(); for (const [o, l] of parts) a.addUpdateRange(o * a.itemSize, l * a.itemSize); a.needsUpdate = true; }
    dirty = 0;
  }

  // ---------- expanding rings ----------
  const rings = Array.from({ length: 18 }, () => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uK: { value: 0 }, uC: { value: C('#fff') } }, side: THREE.DoubleSide,
      vertexShader: `varying vec2 v; void main(){ v=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec2 v; uniform float uK; uniform vec3 uC; void main(){ float r=length(v); float w=mix(.3,.04,uK); float a=smoothstep(1.,.98,r)*smoothstep(1.-w*2.,1.,r); a+=exp(-r*r*5.)*(1.-uK)*(1.-uK)*.5; gl_FragColor=vec4(uC*a*pow(1.-uK,1.5),a); }`,
    })); m.visible = false; m.renderOrder = 6; scene.add(m); return { m, t: 1, d: 1, r: 1 };
  });
  let ri = 0;
  function ring(x, y, z, r, c, d = 0.6) { const o = rings[ri++ % rings.length]; o.m.position.set(x, y, z); o.m.material.uniforms.uC.value.copy(c); o.t = 0; o.d = d; o.r = r; o.m.visible = true; }
  let rp = 0;
  const ripples = Array.from({ length: NR }, () => ({ x: 0, z: 0, t: 9, p: 0 }));
  function ripple(x, z, p) { Object.assign(ripples[rp++ % NR], { x, z, t: 0, p }); }
  const flashes = [];
  function flash(x, y, z, c, i, d = 0.5) { flashes.push({ x, y, z, c, i, d, t: 0 }); if (flashes.length > 14) flashes.shift(); }

  // ---------- post ----------
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  // Bloom spreads a single bad pixel over the whole screen, so reject NaN/Inf and cap fireflies first.
  composer.addPass(new ShaderPass({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
    fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse;
    void main(){ vec3 c=texture2D(tDiffuse,vUv).rgb; uvec3 b=floatBitsToUint(c)&0x7f800000u; if(b.x==0x7f800000u||b.y==0x7f800000u||b.z==0x7f800000u) c=vec3(0.); /* bit test: compilers drop isnan() */
      c=max(c,0.); float m=max(c.r,max(c.g,c.b)); gl_FragColor=vec4(c*min(1.,8./max(m,1e-4)),1.); }`,
  }));
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.42, 0.6, 1.0);
  composer.addPass(bloom);
  const grade = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uT: { value: 0 }, uAsp: { value: 1 }, uShock: { value: new THREE.Vector4(0.5, 0.5, 9, 0) }, uCA: { value: 0 }, uHurt: { value: 0 }, uFl: { value: 0 }, uDesat: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
    fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uT,uAsp,uCA,uHurt,uFl,uDesat; uniform vec4 uShock;
    vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
    void main(){ vec2 u=vUv; vec2 d=(u-uShock.xy)*vec2(uAsp,1.); float r=length(d); float x=(r-uShock.z)*9.; u-=normalize(d+1e-5)/vec2(uAsp,1.)*x*exp(-x*x)*uShock.w;
      vec2 c=u-.5; float k=dot(c,c); vec2 o=c*(k*.011+uCA);
      vec3 col=vec3(texture2D(tDiffuse,u-o).r,texture2D(tDiffuse,u).g,texture2D(tDiffuse,u+o).b);
      col*=1.06; col=mix(col,vec3(dot(col,vec3(.3,.6,.1))),uDesat);
      col*=1.-k*.85; col+=vec3(.75,.06,.1)*uHurt*k*1.6; col+=vec3(1.,.85,.6)*uFl;
      col=aces(col); col=pow(col,vec3(1./2.2));
      float n=fract(sin(dot(gl_FragCoord.xy+fract(uT)*91.,vec2(12.9898,78.233)))*43758.5453); col+=(n-.5)*.028;
      gl_FragColor=vec4(col,1.); }`,
  });
  composer.addPass(grade);
  const G = grade.uniforms;

  const view = { W: 12, ratio: 1, maxRatio: Math.min(devicePixelRatio || 1, 1.75), portrait: false };
  function resize() {
    const w = innerWidth, h = innerHeight; if (!w || !h) return;
    camera.aspect = w / h; view.portrait = w / h < 0.85; view.W = view.portrait ? 8 : 12;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(view.ratio); renderer.setSize(w, h, false);
    composer.setPixelRatio(view.ratio); composer.setSize(w, h); G.uAsp.value = w / h;
  }
  view.ratio = view.maxRatio; resize(); addEventListener('resize', resize);

  // Camera rig: blends a low cinematic menu shot with the play shot.
  const cam = { play: 0, shake: 0, sway: 0, zoom: 0 };
  const a = new V3(), b = new V3(), la = new V3(), lb = new V3();
  function rig(t, px) {
    const asp = camera.aspect, need = (view.W + 3.2) / Math.tan((camera.fov * Math.PI) / 360) / asp;
    const far = Math.max(0, need - 17);
    const k = cam.play * cam.play * (3 - 2 * cam.play);
    a.set(Math.sin(t * 0.13) * 2.2, 2.3 + Math.sin(t * 0.4) * 0.15, 21); la.set(Math.sin(t * 0.13) * 0.6, 4.6, -20);
    cam.sway += (px * 0.16 - cam.sway) * 0.07;
    b.set(cam.sway, 14 + far * 0.62, 22.5 + far * 0.72); lb.set(cam.sway * 0.5, 0, -12 + far * 0.1);
    camera.position.lerpVectors(a, b, k); la.lerp(lb, k);
    const s = cam.shake * cam.shake;
    camera.position.x += Math.sin(t * 61) * s * 0.7; camera.position.y += Math.sin(t * 73 + 1) * s * 0.5;
    camera.lookAt(la); camera.rotateZ(Math.sin(t * 47) * s * 0.02 - cam.sway * 0.006 * k);
  }

  const tmp = new V3(); let shockT = 9, shockP = 0; const shockW = new V3();
  function shock(x, y, z, p) { shockW.set(x, y, z); shockT = 0; shockP = p; }
  const target = { a: C(PALETTES[0].a), b: C(PALETTES[0].b), h: C(PALETTES[0].h), z: C(PALETTES[0].z) };
  function palette(i) { const p = PALETTES[i % PALETTES.length]; for (const k of 'abhz') target[k].set(p[k]); }
  const fx = { hurt: 0, flash: 0, desat: 0 };

  // dt = simulated seconds, rdt = real seconds. lights: [{x,y,z,c,i}] in priority order.
  function frame(dt, rdt, lights, ship, speed) {
    U.uTime.value += rdt; U.uScroll.value += dt * speed; pTime.value += dt;
    const k = 1 - Math.exp(-rdt * 0.9);
    U.uA.value.lerp(target.a, k); U.uB.value.lerp(target.b, k); U.uH.value.lerp(target.h, k); U.uZ.value.lerp(target.z, k);
    U.uSurge.value *= Math.exp(-rdt * 2);
    movePillars(view.W);
    for (const o of rings) if (o.m.visible) { o.t += dt / o.d; if (o.t >= 1) { o.m.visible = false; continue; } const e = 1 - Math.pow(1 - o.t, 3); o.m.scale.setScalar(o.r * e + 0.01); o.m.material.uniforms.uK.value = o.t; }
    ripples.forEach((r, i) => { r.t += dt; seaU.uR.value[i].set(r.x, r.z, r.t * 9, r.t > 2.5 ? 0 : r.p * Math.exp(-r.t * 1.9)); });
    let n = 0;
    const put = (x, y, z, c, i) => { if (n < NL) { seaU.uL.value[n].set(x, y, z, i); seaU.uLC.value[n].copy(c); n++; } };
    for (let i = flashes.length - 1; i >= 0; i--) { const f = flashes[i]; f.t += dt; if (f.t > f.d) { flashes.splice(i, 1); continue; } put(f.x, f.y, f.z, f.c, f.i * Math.pow(1 - f.t / f.d, 2)); }
    for (const l of lights) put(l.x, l.y, l.z, l.c, l.i);
    for (; n < NL; n++) seaU.uL.value[n].w = 0;
    seaU.uShip.value.set(ship.x, 0, ship.on ? ship.z : 999, ship.vx);
    rig(U.uTime.value, ship.x);
    sky.position.copy(camera.position); camera.updateMatrixWorld();
    cam.shake *= Math.exp(-rdt * 4); fx.hurt *= Math.exp(-rdt * 2.2); fx.flash *= Math.exp(-rdt * 5);
    shockT += rdt; tmp.copy(shockW).project(camera);
    G.uShock.value.set(tmp.x / 2 + 0.5, tmp.y / 2 + 0.5, shockT * 1.15, shockP * Math.exp(-shockT * 3) * 0.085);
    G.uT.value = U.uTime.value % 10; G.uHurt.value = fx.hurt; G.uFl.value = fx.flash; G.uDesat.value = fx.desat; G.uCA.value = Math.min(0.012, cam.shake * 0.007);
    flushParticles(); composer.render();
  }
  bake();

  function quality(ratio) { view.ratio = ratio; resize(); }
  return { renderer, scene, camera, view, cam, fx, frame, spark, burst, ring, ripple, flash, shock, palette, quality, bake, seedHead };
}
