import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import * as TX from './textures.js';
import { buildCity, roadLine, R, PIER, SHORE_X, PROM_X0, PROM_X1, EXT, ISLAND, YARD } from './city.js';
import { Vehicles, sharedCarMats, setVehicleTemplates } from './vehicles.js';
import { loadAssets, loadTrees } from './assets.js';
import { Works } from './works.js';
import { Shops } from './shops.js';
import { Buses } from './buses.js';
import { Police } from './police.js';
import { Physics } from './physics.js';
import { settings, onSettings, setHeroFactory, menuPanelOpen } from './menu.js';
import { createHuman, SKIN_TONES, SHIRTS, PANTS, HAIR } from './human.js';
import { Input } from './input.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (isTouch) document.body.classList.add('touch');
const params = new URLSearchParams(location.search);

// ---------- Renderer ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });   // MSAA na tela (barato em GPU de celular)
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
TX.setMaxAnisotropy(Math.min(8, renderer.capabilities.getMaxAnisotropy()));

const qPref = params.get('q') || (settings.quality !== 'auto' ? settings.quality : null);
let quality = qPref === 'low' || (isTouch && qPref !== 'high') ? 'low' : 'high';
const LOW = quality === 'low';            // perfil inicial (quantidade de carros/NPCs/luzes)
let dynScale = 1;                          // resolução dinâmica no modo leve (0,55 … 1)

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.2, LOW ? 2600 : 6000);
scene.fog = new THREE.FogExp2('#d69a86', 0.002);

// ---------- Céu, sol e ambiente ----------
const sky = new Sky(); sky.scale.setScalar(4500); scene.add(sky);
const envScene = new THREE.Scene(); const envSky = new Sky(); envSky.scale.setScalar(4500); envScene.add(envSky);
const pmrem = new THREE.PMREMGenerator(renderer);
let envRT = null;

const sun = new THREE.DirectionalLight('#ffffff', 3);
sun.castShadow = true;
sun.shadow.camera.left = -75; sun.shadow.camera.right = 75; sun.shadow.camera.top = 75; sun.shadow.camera.bottom = -75;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 500;
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight('#ffd6b5', '#6a4b3a', 0.6);
scene.add(hemi);

// Estrelas
const stars = (() => {
  const n = 1800, pos = new Float32Array(n * 3), r = TX.makeRng(4);
  for (let i = 0; i < n; i++) {
    const th = r() * Math.PI * 2, y = 0.08 + r() * 0.92, rad = Math.sqrt(1 - y * y);
    pos.set([Math.cos(th) * rad * 2000, y * 2000, Math.sin(th) * rad * 2000], i * 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({ color: '#ffffff', size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0, depthWrite: false });
  const p = new THREE.Points(g, m); p.frustumCulled = false; scene.add(p); return p;
})();

// Nuvens
const clouds = [];
{
  const r = TX.makeRng(12), texs = [TX.cloudTexture(1), TX.cloudTexture(2), TX.cloudTexture(3)];
  for (let i = 0; i < 18; i++) {
    const m = new THREE.SpriteMaterial({ map: texs[i % 3], fog: false, transparent: true, depthWrite: false, opacity: 0.8 });
    const s = new THREE.Sprite(m);
    const a = r() * Math.PI * 2, d = 1100 + r() * 900;
    s.position.set(Math.cos(a) * d, 260 + r() * 260, Math.sin(a) * d);
    const sc = 500 + r() * 600; s.scale.set(sc, sc * 0.42, 1);
    scene.add(s); clouds.push(s);
  }
}

// Cúpula noturna (escurece o céu do shader Sky e dá um degradê azul-arroxeado)
const nightDome = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, transparent: true, fog: false,
  uniforms: { uAmt: { value: 0 } },
  vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform float uAmt; varying vec3 vP;
    void main(){ float h = clamp(vP.y, 0.0, 1.0);
      vec3 top = vec3(0.006, 0.010, 0.030), mid = vec3(0.020, 0.030, 0.075), hor = vec3(0.10, 0.075, 0.12);
      vec3 c = mix(hor, mid, smoothstep(0.0, 0.12, h)); c = mix(c, top, smoothstep(0.12, 0.7, h));
      gl_FragColor = vec4(c, uAmt); }`,
}));
nightDome.renderOrder = -1;
scene.add(nightDome);
stars.renderOrder = 0;

// ---------- Mundo ----------
const world = buildCity(scene, { low: LOW, trees: await loadTrees() });
const houses = world.homes;
const ASSETS = await loadAssets(() => {});
setVehicleTemplates(ASSETS.vehicles);
const vehicles = new Vehicles(scene, world, { traffic: LOW ? 14 : 30, parkedKeep: LOW ? 0.45 : 1, viewDist: LOW ? 100 : 170 });
const works = new Works(scene, world, vehicles, ASSETS);
const buses = new Buses(scene, vehicles, ASSETS);

// Modo leve: esconde pedaços da cidade longe da câmera (a névoa cobre o corte)
const cullList = [];
world.root.traverse((o) => {
  if (!(o.isMesh) || !o.geometry) return;
  if (o.isInstancedMesh && !o.boundingSphere) o.computeBoundingSphere();
  if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
  const bs = o.isInstancedMesh ? o.boundingSphere : o.geometry.boundingSphere;
  if (!bs || bs.radius > 260) return;          // chão, mar e morros ficam sempre
  o.updateMatrixWorld(true);
  cullList.push({ o, c: o.isInstancedMesh ? bs.center.clone() : bs.center.clone().applyMatrix4(o.matrixWorld), r: bs.radius });
});
let cullT = 0;
function distanceCull(dt) {
  cullT -= dt; if (cullT > 0) return; cullT = 0.4;
  const low = quality === 'low', p = camera.position;
  for (const it of cullList) it.o.visible = !low || it.c.distanceTo(p) - it.r < (it.o.isInstancedMesh ? 300 : 430);
}

// Distrito de Miami (modelo escaneado) numa ilha do outro lado da água
if (ASSETS.miami) {
  const isl = new THREE.Group();
  const m = ASSETS.miami;
  const scanMats = new Map();
  m.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = false; o.receiveShadow = false;
    if (!scanMats.has(o.material)) scanMats.set(o.material, new THREE.MeshBasicMaterial({ map: o.material.map, fog: true }));
    o.material = scanMats.get(o.material);
  });
  world.timeFns.push((L) => { for (const mt of scanMats.values()) mt.color.setScalar(1.12 - L * 0.9); });
  m.scale.setScalar(1.0);
  m.position.y = ISLAND.y - 0.05;
  isl.add(m);
  isl.position.set(ISLAND.x, 0, ISLAND.z);
  isl.rotation.y = ISLAND.rot;
  scene.add(isl);
}

// Luzes reais dos postes mais próximos (só à noite) — iluminam o boneco e os carros
const pointLights = [];
for (let i = 0; i < (LOW ? 2 : 6); i++) {
  const pl = new THREE.PointLight('#ffcf8f', 0, 22, 1.6);
  scene.add(pl); pointLights.push(pl);
}
let plTimer = 0;
let insideZone = null;
function updatePointLights(dt, focus) {
  insideZone = driven ? null : (shops.zoneAt(player) || houses.zoneAt(player) || (police && police.zoneAt(player)));
  if (insideZone) { pointLights.forEach((pl, i) => { const p = insideZone.lights[i % insideZone.lights.length]; pl.position.copy(p); pl.intensity = i < insideZone.lights.length ? (insideZone.li || 4) : 0; pl.distance = 10; }); return; }
  pointLights.forEach((pl) => { pl.distance = 22; });
  plTimer -= dt; if (plTimer > 0) return; plTimer = 0.3;
  const best = world.lampHeads.map((h) => [h, (h.x - focus.x) ** 2 + (h.z - focus.z) ** 2]).sort((a, b) => a[1] - b[1]);
  pointLights.forEach((pl, i) => { const h = best[i][0]; pl.position.set(h.x, h.y - 0.4, h.z); });
}

// ---------- Hora do dia ----------
const PRESETS = [
  { name: 'Pôr do sol', time: '18:42', elev: 9, azim: -122, light: null, sun: '#ffab70', sunI: 3.2, hemiSky: '#ffd2b4', hemiGround: '#5a4434', hemiI: 0.7,
    exposure: 0.55, turbidity: 6, rayleigh: 2.6, mie: 0.006, mieG: 0.88, fog: '#d29a8a', fogD: 0.0007, env: 0.8, L: 0.42, bloom: 0.32, thr: 1.1, cloud: '#ffb79e', stars: 0, night: 0 },
  { name: 'Dia', time: '13:05', elev: 50, azim: -150, light: null, sun: '#fff1dc', sunI: 2.7, hemiSky: '#bcd6ff', hemiGround: '#6b5d48', hemiI: 0.7,
    exposure: 0.44, turbidity: 2.4, rayleigh: 1.3, mie: 0.003, mieG: 0.8, fog: '#b3cce3', fogD: 0.0006, env: 1.0, L: 0, bloom: 0.18, thr: 1.6, cloud: '#ffffff', stars: 0, night: 0 },
  { name: 'Noite', time: '23:20', elev: -6, azim: -122, light: { elev: 40, azim: 40 }, sun: '#8aa4ff', sunI: 0.45, hemiSky: '#3a4f88', hemiGround: '#1a1512', hemiI: 0.75,
    exposure: 0.85, turbidity: 1.5, rayleigh: 0.6, mie: 0.002, mieG: 0.7, fog: '#121a2e', fogD: 0.0012, env: 0.35, L: 1, bloom: 0.55, thr: 0.95, cloud: '#2a3350', stars: 1, night: 1 },
];
let presetIdx = params.has('t') ? Math.max(0, Math.min(2, +params.get('t'))) : settings.time;
const cur = {};
const tgt = {};
const COLOR_KEYS = ['sun', 'hemiSky', 'hemiGround', 'fog', 'cloud'];
const NUM_KEYS = ['elev', 'azim', 'lelev', 'lazim', 'sunI', 'hemiI', 'exposure', 'turbidity', 'rayleigh', 'mie', 'mieG', 'fogD', 'env', 'L', 'bloom', 'thr', 'stars', 'night'];
function loadPreset(p, into) {
  for (const k of COLOR_KEYS) into[k] = new THREE.Color(p[k]);
  for (const k of NUM_KEYS) into[k] = p[k];
  into.lelev = p.light ? p.light.elev : p.elev; into.lazim = p.light ? p.light.azim : p.azim;
}
loadPreset(PRESETS[presetIdx], cur); loadPreset(PRESETS[presetIdx], tgt);
let envDirty = true, envTimer = 0;

function setPreset(i) {
  presetIdx = i; loadPreset(PRESETS[i], tgt);
  $('clock').querySelector('.time').textContent = PRESETS[i].time;
  $('clock').querySelector('.label').textContent = PRESETS[i].name;
}
setPreset(presetIdx);

const sunDir = new THREE.Vector3(), lightDir = new THREE.Vector3();
function applyTime(dt) {
  let moving = false;
  const k = 1 - Math.exp(-dt * 1.8);
  for (const key of COLOR_KEYS) { cur[key].lerp(tgt[key], k); }
  for (const key of NUM_KEYS) { const d = tgt[key] - cur[key]; if (Math.abs(d) > 1e-4) moving = true; cur[key] += d * k; }
  sunDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - cur.elev), THREE.MathUtils.degToRad(cur.azim));
  lightDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - Math.max(cur.lelev, 3)), THREE.MathUtils.degToRad(cur.lazim));
  for (const s of [sky, envSky]) {
    const u = s.material.uniforms;
    u.sunPosition.value.copy(sunDir); u.turbidity.value = cur.turbidity; u.rayleigh.value = cur.rayleigh;
    u.mieCoefficient.value = cur.mie; u.mieDirectionalG.value = cur.mieG;
  }
  sun.color.copy(cur.sun); sun.intensity = cur.sunI;
  hemi.color.copy(cur.hemiSky); hemi.groundColor.copy(cur.hemiGround); hemi.intensity = cur.hemiI;
  scene.fog.color.copy(cur.fog); scene.fog.density = cur.fogD * (quality === 'low' ? 1.7 : 1);
  renderer.toneMappingExposure = cur.exposure;
  scene.environmentIntensity = cur.env;
  stars.material.opacity = cur.stars;
  nightDome.material.uniforms.uAmt.value = cur.night;
  nightDome.visible = cur.night > 0.01;
  const li = Math.max(0, cur.L - 0.3) / 0.7;
  for (const pl of pointLights) pl.intensity = li * 55;
  for (const c of clouds) c.material.color.copy(cur.cloud);
  bloom.strength = quality === 'high' ? cur.bloom : cur.bloom * 0.8; bloom.threshold = cur.thr;
  for (const f of world.timeFns) f(cur.L);
  sharedCarMats.lights.color.setScalar(Math.max(0, cur.L - 0.25) * 4.5);
  if (moving) { envTimer += dt; if (envTimer > 0.4) { envDirty = true; envTimer = 0; } }
  if (envDirty) {
    envDirty = false;
    const old = envRT;
    envRT = pmrem.fromScene(envScene, 0, 1, 5000);
    scene.environment = envRT.texture;
    if (old) old.dispose();
  }
}

// ---------- Pós-processamento ----------
let composer, bloom;
function setupComposer() {
  const pr = quality === 'high' ? Math.min(devicePixelRatio, 2) : Math.min(devicePixelRatio, 1.6) * dynScale;
  renderer.setPixelRatio(pr);
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.shadowMap.type = quality === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = quality === 'high';
  const szL = quality === 'high' ? 4096 : 1024;
  if (sun.shadow.mapSize.x !== szL) { sun.shadow.mapSize.set(szL, szL); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  if (!bloom) bloom = { strength: 0, threshold: 1 };
  if (quality === 'low') { composer = null; return; }   // modo leve: sem pós-processamento (desenha direto na tela)
  const rt = new THREE.WebGLRenderTarget(innerWidth * pr, innerHeight * pr, { type: THREE.HalfFloatType, samples: quality === 'high' ? 4 : 2 });
  composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight);
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.4, 0.32, 0.95);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  composer.addPass(new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uSat: { value: 1.12 }, uVig: { value: 0.26 }, uTexel: { value: new THREE.Vector2(1 / (innerWidth * pr), 1 / (innerHeight * pr)) }, uSharp: { value: 0.35 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uSat, uVig, uSharp; uniform vec2 uTexel; varying vec2 vUv;
      void main(){ vec4 c = texture2D(tDiffuse, vUv);
        // nitidez (unsharp mask leve, limitado para não criar halos)
        vec3 nb = texture2D(tDiffuse, vUv + vec2(uTexel.x, 0.0)).rgb + texture2D(tDiffuse, vUv - vec2(uTexel.x, 0.0)).rgb
                + texture2D(tDiffuse, vUv + vec2(0.0, uTexel.y)).rgb + texture2D(tDiffuse, vUv - vec2(0.0, uTexel.y)).rgb;
        c.rgb = clamp(c.rgb + clamp((c.rgb * 4.0 - nb) * uSharp, -0.08, 0.08), 0.0, 1.0);
        float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
        c.rgb = mix(vec3(l), c.rgb, uSat);
        c.rgb = (c.rgb - 0.5) * 1.05 + 0.5;
        c.rgb += vec3(0.012, 0.0, 0.018) * (1.0 - l);
        vec2 d = vUv - 0.5; c.rgb *= 1.0 - uVig * dot(d, d) * 1.6;
        gl_FragColor = vec4(clamp(c.rgb, 0.0, 1.0), c.a); }`,
  }));
}
setupComposer();
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); setupComposer(); });

// ---------- Jogador (boneco de teste) ----------
const pick = (a, r = Math.random) => a[Math.floor(r() * a.length)];
const HERO_LOOK = () => ({ skin: settings.skin || '#eac0a5', shirt: '#f4f4f1', pants: '#2c4a78', denim: 1, longPants: true, longSleeve: false, pattern: 0, shoes: '#f2f2f2', hair: '#2b1d14' });
const hero = createHuman(ASSETS.manGeo, { hero: true, look: HERO_LOOK() });
scene.add(hero.root);
const shops = new Shops(scene, world, ASSETS, hero);
if (LOW) hero.root.traverse((o) => { if (o.isMesh) o.castShadow = false; });
const START = { x: PROM_X0 + 2.2, z: 14, heading: Math.PI };
const player = { x: START.x, z: START.z, y: 0.15, vy: 0, vx: 0, vz: 0, heading: START.heading, grounded: true, speed: 0 };
let driven = null;
const input = new Input(canvas);
input.onPadConnect = (name) => shops.toast('🎮 Controle conectado' + (name && name !== 'Controle' ? ': ' + name.replace(/\(.*\)/, '').slice(0, 40) : '') + '<br><small>Triângulo entra no carro · R2 acelera · L2 freia · R1 freio de mão</small>');
const cam = { yaw: 0.35, pitch: 0.14, dist: 5.4, cur: 5.4, carDist: 8.5 };
if (params.has('yaw')) cam.yaw = +params.get('yaw');
if (params.has('pitch')) cam.pitch = +params.get('pitch');
const freeCam = params.has('free') ? params.get('free').split(',').map(Number) : null;
if (params.has('dist')) cam.dist = cam.cur = +params.get('dist');
if (params.has('x')) { player.x = +params.get('x'); player.z = +params.get('z'); }

// Pedestres
const npcs = [];
{
  const r = TX.makeRng(808);
  for (let i = 0; i < (LOW ? 12 : 22); i++) {
    let pts;
    if (i >= 16) {   // caminhando no calçadão da praia
      const x = PROM_X0 + 1.6 + (i % 2) * 2.2, za = -130 + r() * 60, zb = za + 120 + r() * 100;
      pts = [[x, za], [x, zb], [x + 0.5, zb], [x + 0.5, za]];
    } else {
      let bi, bj; do { bi = (r() * 5) | 0; bj = (r() * 5) | 0; } while (bi === 2 && bj === 2);
      const x0 = roadLine(bi) + R / 2, x1 = roadLine(bi + 1) - R / 2, z0 = roadLine(bj) + R / 2, z1 = roadLine(bj + 1) - R / 2, o = 2.3;
      pts = [[x0 + o, z0 + o], [x1 - o, z0 + o], [x1 - o, z1 - o], [x0 + o, z1 - o]];
    }
    if (r() < 0.5) pts.reverse();
    const female = i % 2 === 0;
    const m = createHuman(ASSETS.manGeoLo, {
      female, longPants: r() < 0.5, skin: pick(SKIN_TONES, r), shirt: pick(SHIRTS, r), pants: female ? null : pick(PANTS, r), dark: pick(HAIR, r),
    });
    scene.add(m.root);
    const lens = pts.map((p, k) => Math.hypot(pts[(k + 1) % 4][0] - p[0], pts[(k + 1) % 4][1] - p[1]));
    const per = lens.reduce((a, b) => a + b, 0);
    npcs.push({ m, pts, lens, per, s: r() * per, speed: 1.1 + r() * 0.5, x: 0, z: 0, h: 0, cur: 0 });
  }
}
// Física (cannon-es): carro com suspensão, batidas, destroços e atropelamentos. ?arcade volta à direção antiga.
const physics = params.has('arcade') ? null : new Physics(world, vehicles);
function npcPathPos(n) {
  let seg = 0, rem = n.s % n.per;
  while (seg < 3 && rem > n.lens[seg]) { rem -= n.lens[seg]; seg++; }
  const t = Math.min(1, rem / n.lens[seg]), a = n.pts[seg], b = n.pts[(seg + 1) % 4];
  return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t };
}
let shakeT = 0;

// Polícia, bandidos, viaturas e delegacia
const police = new Police(scene, world, vehicles, ASSETS, npcs, { low: LOW, toast: (m) => shops.toast(m) });

function updateNPCs(dt) {
  const near = driven ? { x: driven.x, z: driven.z } : player;
  for (const n of npcs) {
    if (n.busy) continue;   // controlado pela polícia/bandido (assalto, revista, prisão)
    const per = n.per;
    let seg = 0, rem = n.s % per;
    while (seg < 3 && rem > n.lens[seg]) { rem -= n.lens[seg]; seg++; }
    const t = Math.min(1, rem / n.lens[seg]);
    const a = n.pts[seg], b = n.pts[(seg + 1) % 4];
    const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
    const h = Math.atan2(b[0] - a[0], b[1] - a[1]);
    const fx = Math.sin(h), fz = Math.cos(h), vx = near.x - x, vz = near.z - z;
    const ahead = vx * fx + vz * fz, lat = Math.abs(vx * fz - vz * fx);
    const blocked = ahead > 0 && ahead < 1.6 && lat < 0.9;
    n.cur += ((blocked ? 0 : n.speed) - n.cur) * (1 - Math.exp(-6 * dt));
    n.s = (n.s + n.cur * dt) % per;
    let dh = h - n.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); n.h += dh * (1 - Math.exp(-8 * dt));
    n.x = x; n.z = z;
    n.m.root.position.set(x, world.heightAt(x, z), z);
    n.m.root.rotation.y = n.h;
    const d2 = (x - camera.position.x) ** 2 + (z - camera.position.z) ** 2;
    n.m.root.visible = d2 < (LOW ? 45 * 45 : 70 * 70);
    if (n.m.root.visible) n.m.animate(dt, { speed: n.cur, grounded: true });
  }
}

// ---------- Colisões ----------
function collideCircle(p, r, y) {
  for (const b of world.colliders) {
    if (b.camOnly || y > b.y1) continue;
    if (p.x < b.x0 - r || p.x > b.x1 + r || p.z < b.z0 - r || p.z > b.z1 + r) continue;
    const cx = Math.max(b.x0, Math.min(p.x, b.x1)), cz = Math.max(b.z0, Math.min(p.z, b.z1));
    let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
    if (d2 < r * r) {
      if (d2 < 1e-8) { // dentro da caixa: empurra pelo lado mais próximo
        const opts = [[p.x - b.x0, -1, 0], [b.x1 - p.x, 1, 0], [p.z - b.z0, 0, -1], [b.z1 - p.z, 0, 1]].sort((a, c) => a[0] - c[0]);
        p.x += opts[0][1] * (opts[0][0] + r); p.z += opts[0][2] * (opts[0][0] + r); continue;
      }
      const d = Math.sqrt(d2); p.x += dx / d * (r - d); p.z += dz / d * (r - d);
    }
  }
  for (const c of world.circles) {
    const dx = p.x - c.x, dz = p.z - c.z, rr = r + c.r, d2 = dx * dx + dz * dz;
    if (d2 < rr * rr && d2 > 1e-8) { const d = Math.sqrt(d2); p.x += dx / d * (rr - d); p.z += dz / d * (rr - d); }
  }
  for (const car of vehicles.cars) {
    if (car === driven) continue;
    const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
    for (const o of [-1.45, -0.5, 0.5, 1.45]) {
      const cx = car.x + fx * o * car.T.L / 3.2, cz = car.z + fz * o * car.T.L / 3.2;
      const dx = p.x - cx, dz = p.z - cz, rr = r + car.T.W * 0.5, d2 = dx * dx + dz * dz;
      if (d2 < rr * rr && d2 > 1e-8) { const d = Math.sqrt(d2); p.x += dx / d * (rr - d); p.z += dz / d * (rr - d); }
    }
  }
}

// Raio da câmera contra caixas dos prédios (slab test)
function rayBoxes(o, dir, maxD) {
  let best = maxD;
  for (const b of world.colliders) {
    if (b.noCam) continue;
    let t0 = 0, t1 = best;
    const mins = [b.x0, b.y0 || 0, b.z0], maxs = [b.x1, b.y1, b.z1], os = [o.x, o.y, o.z], ds = [dir.x, dir.y, dir.z];
    let ok = true;
    for (let a = 0; a < 3; a++) {
      if (Math.abs(ds[a]) < 1e-9) { if (os[a] < mins[a] || os[a] > maxs[a]) { ok = false; break; } continue; }
      let ta = (mins[a] - os[a]) / ds[a], tb = (maxs[a] - os[a]) / ds[a];
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
      if (t0 > t1) { ok = false; break; }
    }
    if (ok && t0 < best) best = t0;
  }
  return best;
}

// ---------- Minimapa ----------
const MAP_SIZE = ISLAND.x + ISLAND.r + 60 - (YARD.x0 - 30);
const MAP = { minX: YARD.x0 - 30, minZ: -MAP_SIZE / 2, size: MAP_SIZE, px: 2048 };
const mapCanvas = (() => {
  const c = document.createElement('canvas'); c.width = c.height = MAP.px;
  const g = c.getContext('2d'), s = MAP.px / MAP.size;
  const X = (x) => (x - MAP.minX) * s, Z = (z) => (z - MAP.minZ) * s;
  const rect = (x0, z0, x1, z1, col) => { g.fillStyle = col; g.fillRect(X(x0), Z(z0), (x1 - x0) * s, (z1 - z0) * s); };
  rect(MAP.minX, MAP.minZ, MAP.minX + MAP.size, MAP.minZ + MAP.size, '#3c5a3a');
  rect(PROM_X0, MAP.minZ, 400, MAP.minZ + MAP.size, '#dbc996');
  rect(SHORE_X, MAP.minZ, 400, MAP.minZ + MAP.size, '#2d7596');
  rect(EXT.x0, EXT.z0, EXT.x1, EXT.z1, '#2e3138');
  rect(PROM_X0, EXT.z0, PROM_X1, EXT.z1, '#b9ad94');
  for (const b of world.mapData.blocks) rect(b.x0, b.z0, b.x1, b.z1, '#6f727a');
  for (const p of world.mapData.grass) rect(p.x - p.w / 2, p.z - p.d / 2, p.x + p.w / 2, p.z + p.d / 2, '#4f8a45');
  for (const p of world.mapData.lots) rect(p.x - p.w / 2, p.z - p.d / 2, p.x + p.w / 2, p.z + p.d / 2, '#3d4047');
  for (const p of world.mapData.plaza) rect(p.x - p.w / 2, p.z - p.d / 2, p.x + p.w / 2, p.z + p.d / 2, '#a99f8c');
  rect(PIER.x0, PIER.z - PIER.half, PIER.x1, PIER.z + PIER.half, '#8a6a4a');
  if (world.mapData.island) { const I = world.mapData.island; g.fillStyle = '#dbc996'; g.beginPath(); g.arc(X(I.x), Z(I.z), (I.r + 20) * s, 0, 7); g.fill(); g.fillStyle = '#4f7a45'; g.beginPath(); g.arc(X(I.x), Z(I.z), I.r * s, 0, 7); g.fill(); g.strokeStyle = '#2e3138'; g.lineWidth = 16 * s; g.beginPath(); g.arc(X(I.x), Z(I.z), (I.r - 32) * s, 0, 7); g.stroke(); g.fillStyle = '#b9bcc6'; g.beginPath(); g.arc(X(I.x), Z(I.z), 140 * s, 0, 7); g.fill(); }
  if (world.mapData.yard) { const Y = world.mapData.yard; rect(Y.x0, Y.z0, Y.x1, Y.z1, '#8a6a48'); }
  for (const st of world.mapData.sites || []) rect(st.x - st.w / 2, st.z - st.d / 2, st.x + st.w / 2, st.z + st.d / 2, '#a87a4a');
  if (world.mapData.bridge) { const B = world.mapData.bridge; rect(B.x0, B.z - B.half, B.x1 + 20, B.z + B.half, '#585c66'); }
  for (const b of world.mapData.buildings) {
    const shade = Math.min(1, b.h / 90);
    g.fillStyle = `rgb(${200 + shade * 40},${200 + shade * 40},${210 + shade * 35})`;
    g.fillRect(X(b.x - b.w / 2), Z(b.z - b.d / 2), b.w * s, b.d * s);
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1.5; g.strokeRect(X(b.x - b.w / 2), Z(b.z - b.d / 2), b.w * s, b.d * s);
  }
  return c;
})();
const mm = $('minimap'), mg = mm.getContext('2d');
function drawMinimap() {
  const W = mm.width, s = MAP.px / MAP.size, zoom = 0.62;
  const px = driven ? driven.x : player.x, pz = driven ? driven.z : player.z;
  mg.save();
  mg.fillStyle = '#3c5a3a'; mg.fillRect(0, 0, W, W);
  mg.translate(W / 2, W / 2);
  mg.rotate(cam.yaw);
  mg.scale(zoom, zoom);
  const R2 = (x0, z0, x1, z1, col) => { mg.fillStyle = col; mg.fillRect((x0 - px) * s, (z0 - pz) * s, (x1 - x0) * s, (z1 - z0) * s); };
  R2(SHORE_X - 50, -5000, 6000, 5000, '#dbc996'); R2(SHORE_X, -5000, 6000, 5000, '#2d7596');
  mg.drawImage(mapCanvas, -(px - MAP.minX) * s, -(pz - MAP.minZ) * s);
  for (const h of world.mapData.highways || []) { R2(h.x - h.half, h.z0, h.x + h.half, h.z1, '#2e3138'); R2(h.x - 0.6, h.z0, h.x + 0.6, h.z1, '#c9c4ba'); }
  for (const f of world.mapData.far || []) R2(f.x0, f.z0, f.x1, f.z1, '#2e3138');
  for (const b of world.mapData.blocks) if (b.type === 'far') R2(b.x0, b.z0, b.x1, b.z1, '#6f727a');
  for (const b of world.mapData.buildings) if (Math.abs(b.z) > 2000) R2(b.x - b.w / 2, b.z - b.d / 2, b.x + b.w / 2, b.z + b.d / 2, '#d6d8e0');
  mg.fillStyle = '#ffffff';
  for (const c of vehicles.cars) {
    if (c === driven || !c.traffic) continue;
    mg.beginPath(); mg.arc((c.x - px) * s, (c.z - pz) * s, 4, 0, Math.PI * 2); mg.fill();
  }
  for (const m of police.mapMarkers()) {
    mg.fillStyle = m.col; mg.strokeStyle = '#ffffff'; mg.lineWidth = 2;
    const X = (m.x - px) * s, Y = (m.z - pz) * s;
    if (m.station) { mg.fillRect(X - 7, Y - 7, 14, 14); mg.strokeRect(X - 7, Y - 7, 14, 14); mg.fillStyle = '#fff'; mg.font = 'bold 11px Inter, sans-serif'; mg.textAlign = 'center'; mg.textBaseline = 'middle'; mg.fillText('D', X, Y + 1); }
    else { mg.beginPath(); mg.arc(X, Y, m.car ? 4.5 : 3.2, 0, Math.PI * 2); mg.fill(); mg.stroke(); }
  }
  for (const m of works.mapMarkers().concat(buses.mapMarkers())) {
    mg.fillStyle = m.bus ? '#35b7ff' : m.exc ? '#ffd21a' : '#ff8a1a'; mg.strokeStyle = '#1a1a1a'; mg.lineWidth = 2;
    mg.beginPath(); mg.rect((m.x - px) * s - 6, (m.z - pz) * s - 6, 12, 12); mg.fill(); mg.stroke();
  }
  // jogador
  const h = driven ? driven.heading : player.heading;
  mg.rotate(Math.PI - h);
  mg.beginPath(); mg.moveTo(0, -16); mg.lineTo(11, 12); mg.lineTo(0, 6); mg.lineTo(-11, 12); mg.closePath();
  mg.fillStyle = '#ff4fa3'; mg.strokeStyle = '#fff'; mg.lineWidth = 3; mg.fill(); mg.stroke();
  mg.restore();
  // norte
  const nAng = cam.yaw, rr = W / 2 - 22;
  const nx = W / 2 + Math.sin(-nAng) * rr * -1, ny = W / 2 - Math.cos(nAng) * rr;
  mg.fillStyle = 'rgba(10,12,20,.7)'; mg.beginPath(); mg.arc(nx, ny, 16, 0, Math.PI * 2); mg.fill();
  mg.fillStyle = '#fff'; mg.font = 'bold 18px Inter, sans-serif'; mg.textAlign = 'center'; mg.textBaseline = 'middle'; mg.fillText('N', nx, ny + 1);
}

// ---------- Loop ----------
const clock = new THREE.Clock();
let started = false, t = 0, fpsAcc = 0, fpsN = 0, frameN = 0, dynAcc = 0, dynN = 0;
const tmpV = new THREE.Vector3(), camTarget = new THREE.Vector3(), camDir = new THREE.Vector3();
const prompt = $('prompt'), speedo = $('speedo');
let helpOn = false;

function updatePlayer(dt) {
  const a = input.axis();
  const mag = Math.min(1, Math.hypot(a.x, a.y));
  const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw);
  let mx = fx * a.y + rx * a.x, mz = fz * a.y + rz * a.x;
  const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
  const run = input.run;
  const target = mag > 0.05 ? (run ? 6.2 : 2.1 * (input.joy.active ? Math.min(1, mag * 1.4) : 1)) : 0;
  const accel = player.grounded ? 12 : 3;
  player.vx += (mx * target - player.vx) * (1 - Math.exp(-accel * dt));
  player.vz += (mz * target - player.vz) * (1 - Math.exp(-accel * dt));
  if (mag > 0.05) {
    const h = Math.atan2(mx, mz);
    let dh = h - player.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    player.heading += dh * (1 - Math.exp(-12 * dt));
  }
  const p = { x: player.x + player.vx * dt, z: player.z + player.vz * dt };
  collideCircle(p, 0.32, player.y + 0.3);
  if (world.isOutOfBounds(p.x, p.z)) { p.x = player.x; p.z = player.z; }
  const ground = world.heightAt(p.x, p.z);
  if (ground - player.y > 0.45 && player.grounded) { p.x = player.x; p.z = player.z; }
  player.speed = Math.hypot(p.x - player.x, p.z - player.z) / Math.max(dt, 1e-4);
  player.x = p.x; player.z = p.z;
  const g2 = world.heightAt(player.x, player.z);
  if (player.grounded && input.consume('Space')) { player.vy = 5.4; player.grounded = false; }
  if (!player.grounded) {
    player.vy -= 15 * dt; player.y += player.vy * dt;
    if (player.y <= g2) { player.y = g2; player.vy = 0; player.grounded = true; }
  } else {
    if (g2 < player.y - 0.5) { player.grounded = false; player.vy = 0; }
    else player.y += (g2 - player.y) * (1 - Math.exp(-20 * dt));
  }
  hero.root.position.set(player.x, player.y, player.z);
  hero.root.rotation.y = player.heading;
  if (window.__animOverride) { const o = window.__animOverride; if (!o.done) { for (let q = 0; q < Math.ceil(o.t * 60); q++) hero.animate(1 / 60, { speed: o.speed, grounded: o.grounded, vy: 2, hold: o.hold }); o.done = true; } }   // pose congelada (teste)
  else hero.animate(dt, { speed: player.speed, grounded: player.grounded, vy: player.vy });
}

function tryCar() {
  if (driven) {
    const c = driven, h = c.heading;
    const sides = [[Math.cos(h), -Math.sin(h)], [-Math.cos(h), Math.sin(h)]];
    for (const [sx, sz] of sides) {
      const p = { x: c.x + sx * (c.T.W / 2 + 0.75), z: c.z + sz * (c.T.W / 2 + 0.75) };
      const before = { ...p };
      driven = null; collideCircle(p, 0.32, 0.5); driven = c;
      if (Math.hypot(p.x - before.x, p.z - before.z) < 0.3 && !world.isOutOfBounds(p.x, p.z)) {
        player.x = p.x; player.z = p.z; player.y = world.heightAt(p.x, p.z); player.vx = player.vz = 0;
        player.heading = h; if (physics) physics.exit(); vehicles.setDriver(c, false); driven = null; hero.root.visible = true;
        cam.dist = 5.4; return;
      }
    }
    return;
  }
  const c = vehicles.nearest(player.x, player.z, 2.6);
  if (c) {
    driven = c; c.parked = false; c.traffic = null; c.speed = Math.min(c.speed, 4); c.group.visible = true;
    vehicles.setDriver(c, true, true);
    if (physics) physics.enter(c);
    cam.pitch = 0.2;
    hero.root.visible = false;
    cam.yaw = c.heading + Math.PI;
  }
}

function updateCamera(dt) {
  const sens = (isTouch ? 0.0042 : 0.0026) * settings.sens;
  cam.yaw -= input.look.x * sens;
  cam.pitch = THREE.MathUtils.clamp(cam.pitch + input.look.y * sens * 0.85 * (settings.invertY ? -1 : 1), -0.22, 1.25);
  if (input.wheel) { if (driven) cam.carDist = THREE.MathUtils.clamp(cam.carDist + input.wheel * 0.8, 5, 16); else cam.dist = THREE.MathUtils.clamp(cam.dist + input.wheel * 0.5, 2.2, 12); }
  let dist;
  if (driven) {
    camTarget.set(driven.x, driven.y + 1.55, driven.z);
    dist = cam.carDist;
    if (performance.now() - input.lastLook > 1300 && Math.abs(driven.speed) > 1.5) {
      const want = driven.heading + (driven.speed < 0 ? 0 : Math.PI);
      let d = want - cam.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      cam.yaw += d * (1 - Math.exp(-2.5 * dt));
      cam.pitch += (0.2 - cam.pitch) * (1 - Math.exp(-1.5 * dt));
    }
  } else {
    camTarget.set(player.x, player.y + 1.62, player.z);
    camTarget.x += Math.cos(cam.yaw) * 0.35; camTarget.z -= Math.sin(cam.yaw) * 0.35;
    dist = cam.dist;
  }
  camDir.set(Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), Math.cos(cam.yaw) * Math.cos(cam.pitch));
  const hit = rayBoxes(camTarget, camDir, dist + 0.4);
  const want = Math.max(1.0, Math.min(dist, hit - 0.4));
  cam.cur = want < cam.cur ? want : cam.cur + (want - cam.cur) * (1 - Math.exp(-4 * dt));
  camera.position.copy(camTarget).addScaledVector(camDir, cam.cur);
  const gy = world.heightAt(camera.position.x, camera.position.z) + 0.3;
  if (camera.position.y < gy) camera.position.y = gy;
  camera.lookAt(camTarget);
  if (shakeT > 0) { shakeT -= dt; const k = shakeT * 0.25; camera.position.x += (Math.random() - 0.5) * k; camera.position.y += (Math.random() - 0.5) * k; }   // tremida da batida
  const fc = window.__free || freeCam;
  if (fc) { camera.position.set(fc[0], fc[1], fc[2]); camera.lookAt(fc[3], fc[4], fc[5]); }
  // sombra acompanha o foco (com snap ao texel para não tremer)
  const focus = tmpV.copy(camTarget).addScaledVector(camDir, -18);
  const texel = 150 / sun.shadow.mapSize.x;
  focus.x = Math.round(focus.x / texel) * texel; focus.z = Math.round(focus.z / texel) * texel; focus.y = 0;
  sun.target.position.copy(focus);
  sun.position.copy(focus).addScaledVector(lightDir, 220);
}

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  t += dt;
  input.driving = !!driven;
  input.poll(dt);
  if (!started && input.consume('PadAny')) begin();
  if (shops.uiOpen && (input.consume('Escape') || input.consume('PadCircle'))) shops.close();
  if (started) {
    if (input.consume('KeyT')) setPreset((presetIdx + 1) % PRESETS.length);
    if (input.consume('Escape') && !shops.uiOpen) { showMenu(); }
    if (input.consume('KeyH')) { helpOn = !helpOn; $('help').style.display = helpOn ? 'block' : 'none'; }
    if (input.consume('KeyQ')) { quality = quality === 'high' ? 'low' : 'high'; dynScale = 1; setupComposer(); }
    const shopP = !driven && !shops.uiOpen ? shops.prompt(player) : null;
    if (input.consume('KeyE') || input.consume('KeyF')) {
      if (shops.uiOpen || performance.now() - (shops._justClosed || 0) < 300) { /* fechou o catálogo */ }
      else if (shopP && shopP.action) shopP.action();
      else tryCar();
    }
    if (driven) {
      const a = input.axis();
      if (physics) physics.drive(driven, dt, { throttle: a.y, steer: -a.x, brake: input.jumpHeld });
      else { vehicles.drive(driven, dt, { throttle: a.y, steer: -a.x, brake: input.jumpHeld }, world.colliders, world.circles, world.isOutOfBounds); vehicles.place(driven, dt); }
      player.x = driven.x; player.z = driven.z;
      input.consume('Space');
    } else if (!shops.uiOpen) updatePlayer(dt);
  }
  vehicles.update(dt * (window.__ts || 1), driven ? { x: driven.x, z: driven.z } : player, driven, camera.position);
  updatePointLights(dt, camTarget);
  sky.position.copy(camera.position); nightDome.position.copy(camera.position); stars.position.copy(camera.position);
  distanceCull(dt);
  works.update(dt, { driven, player: driven ? null : player, cam: camera.position });
  buses.update(dt, { driven, player: driven ? null : player, cam: camera.position });
  shops.update(dt);
  updateNPCs(dt);
  if (physics) {
    physics.step(dt, driven || player, npcs, npcPathPos);
    if (driven) { player.x = driven.x; player.z = driven.z; }
    for (const e of physics.events.splice(0)) {
      if (e.kind === 'crash' && e.imp > 5) shakeT = Math.min(0.5, 0.15 + e.imp * 0.02);
      if (e.kind === 'ped') shops.toast('💥 Você atropelou um pedestre!');
    }
  }
  police.update(dt * (window.__ts || 1), { player: driven ? null : player, driven, cam: camera.position });
  world.update(dt, t);
  applyTime(dt);
  if (insideZone) pointLights.forEach((pl, i) => { pl.intensity = i < insideZone.lights.length ? (insideZone.li || 4) : 0; });
  updateCamera(dt);
  for (const c of clouds) c.position.x += dt * 3, c.position.x > 2200 && (c.position.x -= 4400);

  // HUD
  if (started) {
    const near = !driven && vehicles.nearest(player.x, player.z, 2.6);
    const hz = !driven && houses.nearDoor(player);
    const sp = !driven && !shops.uiOpen ? (shops.prompt(player) || (hz && !houses.zoneAt(player) ? { text: 'Casa aberta — entre pela porta' } : null)) : null;
    prompt.style.display = (near || driven || sp) && !shops.uiOpen ? 'block' : 'none';
    prompt.innerHTML = sp ? (isTouch ? sp.text.replace('Pressione <b>E</b>', 'Toque em <b>CARRO</b>') : sp.text)
      : driven ? (isTouch ? 'Toque em <b>CARRO</b> para sair' : 'Pressione <b>E</b> para sair do carro')
      : (isTouch ? 'Toque em <b>CARRO</b> para entrar' : 'Pressione <b>E</b> para entrar no carro');
    if (driven) prompt.style.bottom = '12%'; else prompt.style.bottom = '22%';
    speedo.style.display = driven ? 'block' : 'none';
    if (driven) speedo.querySelector('.v').textContent = Math.round(Math.abs(driven.speed) * 3.6);
    $('bCar').style.opacity = near || driven ? '1' : '0.45';
  }
  // menu aberto: não desenha a cena (poupa bateria); o jogo fica congelado atrás da arte do menu
  if (!started && menuShownAt && performance.now() - menuShownAt > 400) { input.endFrame(); return; }
  if (settings.minimap && (quality === 'high' || (frameN % 3) === 0)) drawMinimap();
  if (quality === 'low' && (frameN % 4) === 0) renderer.shadowMap.needsUpdate = true;
  frameN++;
  if (composer) composer.render(); else renderer.render(scene, camera);
  // resolução dinâmica no modo leve: mira ~45 fps
  if (quality === 'low') {
    dynAcc += dt; dynN++;
    if (dynAcc > 2) {
      const fps = dynN / dynAcc; dynAcc = 0; dynN = 0;
      const old = dynScale;
      if (fps < 30) dynScale = Math.max(0.7, dynScale * 0.9); else if (fps > 50) dynScale = Math.min(1, dynScale * 1.08);
      if (Math.abs(old - dynScale) > 0.01) renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6) * dynScale);
    }
  }
  input.endFrame();
  fpsAcc += dt; fpsN++;
  if (fpsAcc > 0.5) { $('fps').textContent = `${Math.round(fpsN / fpsAcc)} fps · ${quality === 'high' ? 'alta qualidade' : 'modo leve ' + Math.round(dynScale * 100) + '%'}`; fpsAcc = 0; fpsN = 0; }
}

// Renderiza uma vez e libera o menu
applyTime(1);
updateCamera(0.016);
const startEl = $('start');
let menuShownAt = 0;
function begin() {
  if (started || menuPanelOpen()) return;
  started = true; startEl.style.display = 'none'; startEl.classList.remove('waiting'); menuShownAt = 0;
  clock.getDelta();
  if (!isTouch) { try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (_) { /* ignore */ } }
}
function showMenu() {
  started = false; startEl.style.display = 'block'; menuShownAt = performance.now();
  try { if (document.pointerLockElement) document.exitPointerLock(); } catch (_) { /* ok */ }
}
menuShownAt = performance.now();
window.__menu.handlers.play = begin;
window.__menu.ready = true;
setHeroFactory(() => { const h = createHuman(ASSETS.manGeo, { hero: true, look: HERO_LOOK() }); return h; });
onSettings((st) => {
  if (st.skin) hero.setOutfit({ skin: st.skin });
  $('fps').style.display = st.showFps ? '' : 'none';
  $('minimapWrap').style.display = st.minimap ? '' : 'none';
  const want = params.get('q') || (st.quality === 'auto' ? (isTouch ? 'low' : 'high') : st.quality);
  if (want !== quality) { quality = want; dynScale = 1; setupComposer(); }
});
if (window.__menu.wantPlay || params.has('play')) begin();
window.__game = { physics, police, hero, houses, renderer, buses, input, works, shops, npcs, player, cam, vehicles, world, setPreset, get driven() { return driven; }, tryCar };
frame();
