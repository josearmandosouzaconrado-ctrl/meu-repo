// Gera a cidade "Porto Palmeira": grade 5×5 de quarteirões, centro com arranha-céus,
// bairros pastel, hotéis art déco de frente para a praia, parque com chafariz e um píer.
import * as THREE from 'three';
import * as TX from './textures.js';
import { boxGeo, ALL, SIDES, Batcher, instanced, merge, transformed, hipRoofGeo } from './geometry.js';

export const N = 5, P = 56, R = 12, HALF = N * P / 2, SW = 3.5, CURB = 0.15;
// Grade estendida (subúrbios): blocos i ∈ [GI0, GI1], j ∈ [GJ0, GJ1]
export const GI0 = -4, GI1 = 4, GJ0 = -4, GJ1 = 8;
export const roadLine = (k) => -HALF + k * P;
export const LANE = 2.6, PARK_OFF = 5.0;
const BAY = 3.2, FLOOR = 3.5, TILE_U = BAY * 8, TILE_V = FLOOR * 8;
export const PROM_X0 = HALF + R / 2, PROM_X1 = PROM_X0 + 6;   // calçadão
export const EXT = { x0: -HALF + GI0 * P - R / 2, x1: HALF + R / 2, z0: -HALF + GJ0 * P - R / 2, z1: -HALF + (GJ1 + 1) * P + R / 2 };
export const SHORE_X = 197.5;
export const PIER = { x0: 192, x1: 282, z: 30, half: 4, top: 1.2 };
export const WATER_Y = -0.15;
// Ponte (estilo causeway de Miami) ligando a avenida z = roadLine(-1) à ilha com o distrito de Miami
export const BRIDGE = { z: -HALF - P, half: 8, x0: 146, x1: 432, top: 7, upEnd: 206, downStart: 386 };
export const ISLAND = { x: 760, z: -HALF - P, r: 330, y: 0.9, block: 150, ring0: 158, ring1: 174, rot: -1.1 };
// Quarteirões da ilha (centros em ISLAND + 28 + 56·a / 56·b), em volta do distrito escaneado
export const ISLAND_BLOCKS = new Set();
for (let a = -7; a <= 6; a++) for (let b = -7; b <= 6; b++) {
  const d = Math.hypot(28 + a * 56, 28 + b * 56);
  if (d >= 212 && d <= 330 - 48) ISLAND_BLOCKS.add(a + ',' + b);
}
export const ISLAND_SITE = '-5,0';
// Pedreira / depósito de materiais (oeste da cidade) e obras
export const YARD = { x0: -482, x1: -370, z0: -98, z1: 34 };
export const SITE_A = { i: -1, j: 1 };
// Rodovia estilo interestadual (3 faixas por sentido + mureta central), no eixo x = HW.x, saindo pelo norte e pelo sul
export const HW = { x: -28, half: 15.5, med: 2.0, lane: 3.6, laneOff: [4.5, 8.1, 11.7], north: -2600, south: 2600 };
// Cidades afastadas: grade 4×4, a rua vertical do meio (x = HW.x) continua a rodovia
export const FAR_CITIES = [
  { name: 'SERRA AZUL', dir: -1, edge: HW.north, stop: { x: HW.x + 4.6, z: HW.north - 40 } },
  { name: 'VALE DOURADO', dir: 1, edge: HW.south, stop: { x: HW.x - 4.6, z: HW.south + 40 } },
];
export const farLine = (k) => HW.x + (k - 2) * P;                      // linhas verticais (k = 0..4)
export const farZLine = (c, k) => c.edge + c.dir * k * P;              // linhas horizontais (k = 0..4)
export function farRect(c) {
  const za = c.edge - c.dir * R / 2, zb = c.edge + c.dir * (4 * P + R / 2);
  return { x0: farLine(0) - R / 2, x1: farLine(4) + R / 2, z0: Math.min(za, zb), z1: Math.max(za, zb) };
}
// Rodoviária (quarteirão i = 1, j = -4)
export const BUS_BLOCK = { i: 1, j: -4 };
export function bridgeY(x) {
  if (x < BRIDGE.upEnd) return Math.max(0, (x - BRIDGE.x0) / (BRIDGE.upEnd - BRIDGE.x0)) * BRIDGE.top;
  if (x > BRIDGE.downStart) return BRIDGE.top + (ISLAND.y - BRIDGE.top) * Math.min(1, (x - BRIDGE.downStart) / (BRIDGE.x1 - BRIDGE.downStart));
  return BRIDGE.top;
}
// Canteiros centrais com palmeiras (Ocean Drive e a avenida da ponte)
export const MEDIANS = [];
for (let s = GJ0; s <= GJ1; s++) MEDIANS.push({ axis: 'z', c: roadLine(N), a: roadLine(s) + 10, b: roadLine(s + 1) - 10 });
for (let s = GI0; s <= GI1; s++) MEDIANS.push({ axis: 'x', c: BRIDGE.z, a: roadLine(s) + 10, b: roadLine(s + 1) - 10 });

const PASTEL = ['#f6d3c4', '#cfe9e3', '#f7e6ae', '#ecc8dc', '#ffffff', '#d6e4f5', '#f3e9da', '#ffd9b0', '#c9e7cf', '#e9d5f5'];
const GLASS_TINT = ['#ffffff', '#dbe9ff', '#d4f7ee', '#e6e0ff', '#fff1dc'];
const OFFICE_TINT = ['#ffffff', '#f1e8d8', '#e3eaee', '#f4dfd2'];
const DECO_TRIM = ['#2bb3a8', '#ff7fb0', '#f5a65b', '#6fc3e8', '#ffffff', '#b28dff'];
const HOTEL_NAMES = [['PALMEIRA', '#ff3fa4'], ['OCEANO', '#35e0ff'], ['HOTEL SOL', '#ffb347'], ['BRISA', '#b77bff'], ['CORAL', '#ff5f6d'], ['MARÉ', '#3fffb2'], ['FLAMINGO', '#ff4fd8'], ['LUA AZUL', '#4f8bff'], ['RIVIERA', '#ffe14f'], ['ATLÂNTICO', '#35e0ff']];

const mod = (a, n) => ((a % n) + n) % n;

export function heightAt(x, z) {
  if (Math.abs(z - BRIDGE.z) < BRIDGE.half && x > BRIDGE.x0 && x < BRIDGE.x1) return bridgeY(x);
  if (x > SHORE_X && (x - ISLAND.x) ** 2 + (z - ISLAND.z) ** 2 < ISLAND.r * ISLAND.r) {
    const dx = x - ISLAND.x, dz = z - ISLAND.z, a = Math.floor(dx / P), b = Math.floor(dz / P);
    if (ISLAND_BLOCKS.has(a + ',' + b)) { const fx = dx - a * P, fz = dz - b * P; if (fx > R / 2 && fx < P - R / 2 && fz > R / 2 && fz < P - R / 2) return ISLAND.y + CURB; }
    return ISLAND.y;
  }
  for (const c of FAR_CITIES) {
    const r = farRect(c);
    if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) {
      const fx = mod(x - farLine(0), P), fz = mod(z - c.edge, P);
      return (fx > R / 2 && fx < P - R / 2 && fz > R / 2 && fz < P - R / 2) ? CURB : 0;
    }
  }
  if (Math.abs(x - HW.x) < HW.half && z > HW.north && z < HW.south && (z < EXT.z0 || z > EXT.z1)) return 0;
  for (const m of MEDIANS) if (Math.abs((m.axis === 'x' ? z : x) - m.c) < 0.9 && (m.axis === 'x' ? x : z) > m.a && (m.axis === 'x' ? x : z) < m.b) return CURB;
  if (x > PIER.x0 && x < PIER.x1 && Math.abs(z - PIER.z) < PIER.half) {
    if (x < PIER.x0 + 10) return 0.02 + (x - PIER.x0) / 10 * (PIER.top - 0.02);
    return PIER.top;
  }
  if (x >= PROM_X0 && x <= PROM_X1 && z >= EXT.z0 && z <= EXT.z1) return CURB;
  if (x > EXT.x0 && x < EXT.x1 && z > EXT.z0 && z < EXT.z1) {
    const fx = mod(x + HALF, P), fz = mod(z + HALF, P);
    if (fx > R / 2 && fx < P - R / 2 && fz > R / 2 && fz < P - R / 2) return CURB;
    return 0;
  }
  if (x >= PROM_X1) return 0.02;
  return 0;
}

// Água / limites do mundo: devolve true se a posição não pode ser ocupada a pé/carro.
export function isOutOfBounds(x, z) {
  if (x > YARD.x0 && x < YARD.x1 + 1 && z > YARD.z0 && z < YARD.z1) return false;
  if (Math.abs(x - HW.x) < HW.half - 0.4 && z > HW.north - 5 && z < HW.south + 5) return false;
  for (const c of FAR_CITIES) { const r = farRect(c); if (x > r.x0 + 1 && x < r.x1 - 1 && z > r.z0 + 1 && z < r.z1 - 1) return false; }
  if (z < EXT.z0 - 20 || z > EXT.z1 + 20 || x < EXT.x0 - 20) return true;
  if (x > SHORE_X - 0.5) {
    const onPier = x < PIER.x1 - 0.6 && Math.abs(z - PIER.z) < PIER.half - 0.5;
    const onBridge = x < BRIDGE.x1 + 2 && Math.abs(z - BRIDGE.z) < BRIDGE.half - 0.9;
    const onIsland = (x - ISLAND.x) ** 2 + (z - ISLAND.z) ** 2 < (ISLAND.r - 14) ** 2;
    return !(onPier || onBridge || onIsland);
  }
  return false;
}

function snap(v, step) { return Math.max(step, Math.round(v / step) * step); }

let signalState = () => 'green';
export const signal = (ax) => signalState(ax);

export function buildCity(scene, opts = {}) {
  const houseReqs = [];
  const rng = TX.makeRng(2026);
  const ri = (a, b) => a + Math.floor(rng() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const root = new THREE.Group(); root.name = 'city'; scene.add(root);
  const batch = new Batcher();
  const colliders = [];          // AABB: {x0,x1,z0,z1,y1}
  const circles = [];            // {x,z,r}
  const lamps = [], palms = [], trees = [], bushes = [], lampHeads = [], billboardReqs = [];
  const parkedSpots = [];
  const mapData = { blocks: [], buildings: [], grass: [], lots: [], plaza: [] };
  const timeFns = [];            // f(L) com L = 0 (dia) … 1 (noite)
  const updaters = [];

  // ---------- Materiais ----------
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const asph = TX.asphaltTextures();
  const side = TX.concreteTextures(4);
  const curbT = TX.concreteTextures(2, '#d4cfc4');
  const plazaT = TX.concreteTextures(6, '#d9ccb2');
  const roofT = TX.concreteTextures(3, '#8a8780');
  const woodT = TX.concreteTextures(8, '#8f6b48');
  const M = {
    asphalt: std({ map: asph.map, roughnessMap: asph.roughnessMap, roughness: 1, metalness: 0 }),
    sidewalk: std({ map: side.map, roughnessMap: side.roughnessMap, roughness: 1 }),
    curb: std({ map: curbT.map, roughness: 0.9 }),
    plaza: std({ map: plazaT.map, roughnessMap: plazaT.roughnessMap, roughness: 1 }),
    roof: std({ map: roofT.map, roughness: 0.95 }),
    grass: std({ map: TX.grassTexture(), roughness: 1 }),
    sand: (() => { const t = TX.sandTextures(); return std({ map: t.map, normalMap: t.normalMap, normalScale: new THREE.Vector2(0.55, 0.55), roughness: 0.95 }); })(),
    wood: std({ map: woodT.map, roughness: 0.85 }),
    metal: std({ color: '#a3a9b0', metalness: 0.7, roughness: 0.4 }),
    darkMetal: std({ color: '#2a2d33', metalness: 0.6, roughness: 0.45 }),
    stone: std({ map: curbT.map, color: '#efe9dc', roughness: 0.8 }),
    white: std({ color: '#f4f2ee', roughness: 0.6 }),
    lineW: std({ color: '#cfcdc6', roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    lineY: std({ color: '#e9b43a', roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    pool: std({ color: '#38c6d9', roughness: 0.05, metalness: 0.1, emissive: '#0b6f86', emissiveIntensity: 0.2 }),
    red: std({ color: '#c8262c', roughness: 0.5 }),
    green: std({ color: '#2f5d43', roughness: 0.6 }),
    tile: std({ map: TX.roofTileTexture(), roughness: 0.75 }),
    hedge: std({ map: TX.leafBlobTexture(), roughness: 0.95 }),
    garage: std({ map: TX.garageDoorTexture(), roughness: 0.6 }),
    door: std({ color: '#5b3a24', roughness: 0.55 }),
    straw: std({ map: TX.strawTexture(), roughness: 1 }),
    concrete: std({ map: curbT.map, color: '#c9c4ba', roughness: 0.9 }),
    dirt: std({ map: TX.dirtTexture(), roughness: 1 }),
    hoarding: std({ map: TX.stripeTexture('#1d3d6e', '#24497f', 6), roughness: 0.8 }),
    fence: std({ color: '#9aa0a6', metalness: 0.5, roughness: 0.5, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }),
    craneLattice: std({ color: '#f2c200', roughness: 0.6, metalness: 0.2 }),
  };
  M.dirt.userData.noCast = true; M.fence.userData.noCast = true;
  M.awn = [['#2bb3a8', '#ffffff'], ['#d94a5a', '#ffffff'], ['#1d3d6e', '#f3e9da'], ['#f5a65b', '#fff7e6'], ['#2f5d43', '#f3e9da']]
    .map(([a, b]) => std({ map: TX.stripeTexture(a, b, 12), roughness: 0.8, side: THREE.DoubleSide }));
  for (const k of ['asphalt', 'sidewalk', 'plaza', 'grass', 'sand', 'lineW', 'lineY']) M[k].userData.noCast = true;
  // areia molhada perto da água (mais escura e brilhante)
  M.sand.onBeforeCompile = (sh) => {
    sh.uniforms.uShore = { value: SHORE_X };
    sh.vertexShader = 'varying vec3 vWPos;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'uniform float uShore;\nvarying vec3 vWPos;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        // quebra a repetição: mistura a textura numa escala 4x maior + manchas grandes
        vec3 big = texture2D(map, vMapUv * 0.23 + vec2(0.37, 0.11)).rgb;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * big * 1.55, 0.45);
        float patchN = sin(vWPos.x * 0.031 + sin(vWPos.z * 0.017) * 2.0) * sin(vWPos.z * 0.023 + 1.3) * 0.5 + 0.5;
        diffuseColor.rgb *= mix(0.93, 1.05, patchN);
        // areia seca mais clara perto do calçadão, molhada (escura e brilhante) perto da água
        float dry = 1.0 - smoothstep(uShore - 45.0, uShore - 25.0, vWPos.x);
        diffuseColor.rgb *= mix(1.0, 1.06, dry);
        float wet = smoothstep(uShore - 9.0, uShore - 1.5, vWPos.x) * step(vWPos.x, uShore + 200.0);
        diffuseColor.rgb *= mix(1.0, 0.6, wet);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.22, wet);');
  };
  M.asphalt.map.repeat.set(1, 1);

  const facadeSets = {
    glass: [TX.facadeTextures('glass', 1), TX.facadeTextures('glass', 2)],
    stucco: [TX.facadeTextures('stucco', 3), TX.facadeTextures('stucco', 4)],
    office: [TX.facadeTextures('office', 5), TX.facadeTextures('office', 6)],
  };
  const facadeCache = new Map();
  function facadeMat(style, color) {
    const v = Math.floor(rng() * 2);
    const key = style + v + color;
    if (facadeCache.has(key)) return facadeCache.get(key);
    const t = facadeSets[style][v];
    const m = std({
      map: t.map, roughnessMap: t.roughnessMap, emissiveMap: t.emissiveMap, emissive: '#ffffff', emissiveIntensity: 0,
      color, roughness: 1, metalness: style === 'glass' ? 0.3 : 0, envMapIntensity: style === 'glass' ? 1.7 : 1,
    });
    const k = style === 'glass' ? 1.6 : 1.35;
    timeFns.push((L) => { m.emissiveIntensity = Math.max(0, L - 0.15) * k; });
    facadeCache.set(key, m);
    return m;
  }
  const sf = TX.storefrontTextures(7);
  const storeMat = std({ map: sf.map, emissiveMap: sf.emissiveMap, roughnessMap: sf.roughnessMap, emissive: '#ffffff', roughness: 1 });
  timeFns.push((L) => { storeMat.emissiveIntensity = 0.12 + L * 1.5; });
  const trimCache = new Map();
  function trimMat(color) {
    if (!trimCache.has(color)) trimCache.set(color, std({ color, roughness: 0.75 }));
    return trimCache.get(color);
  }

  // ---------- Chão ----------
  const S = HALF + R / 2;
  batch.add(M.asphalt, boxGeo(EXT.x1 - EXT.x0, 0, EXT.z1 - EXT.z0, ['py'], { su: 8, sv: 8 }), (EXT.x0 + EXT.x1) / 2, 0, (EXT.z0 + EXT.z1) / 2);
  batch.add(M.grass, boxGeo(3200 + PROM_X0, 0, 7600, ['py'], { su: 7, sv: 7 }), (-3200 + PROM_X0) / 2, -0.1, 0);
  // Areia com declive para o mar
  {
    const xs = [PROM_X0, 192, 196, 198, 200, 202, 204, 207, 230, 400];
    const ys = [0.02, 0.02, 0.02, -0.2, -0.5, -0.85, -1.2, -1.6, -2.4, -4];
    const zs = [-3800, 3800];
    const pos = [], uv = [], idx = [];
    for (let j = 0; j < 2; j++) for (let i = 0; i < xs.length; i++) { pos.push(xs[i], ys[i], zs[j]); uv.push(xs[i] / 10, zs[j] / 10); }
    for (let i = 0; i < xs.length - 1; i++) { const a = i, b = i + 1, c = xs.length + i, d = xs.length + i + 1; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    batch.add(M.sand, g);
  }
  // Calçadão à beira-mar
  const PZ = (EXT.z0 + EXT.z1) / 2, PL = EXT.z1 - EXT.z0;
  batch.add(M.plaza, boxGeo(PROM_X1 - PROM_X0, CURB, PL, ['py'], { su: 4, sv: 4 }), (PROM_X0 + PROM_X1) / 2, CURB / 2, PZ);
  batch.add(M.curb, boxGeo(PROM_X1 - PROM_X0, CURB, PL, ['px', 'nx', 'pz', 'nz'], { su: 2, sv: 2 }), (PROM_X0 + PROM_X1) / 2, CURB / 2, PZ);
  for (let z = EXT.z0 + 6; z <= EXT.z1 - 4; z += 12) {
    if (Math.abs(z - BRIDGE.z) < 12) continue;
    palms.push({ x: PROM_X0 + 4.2, z: z + (rng() - 0.5) * 2, v: ri(0, 2), ry: rng() * 6.28, s: 0.9 + rng() * 0.3 });
    if (Math.abs(z - PIER.z) > 8) lamps.push({ x: PROM_X0 + 0.6, z: z + 6, ry: Math.PI });
  }
  for (let z = EXT.z0 + 8; z <= EXT.z1; z += 24) if (Math.abs(z - BRIDGE.z) > 12) addBench(PROM_X1 - 0.8, z, -Math.PI / 2);

  // ---------- Sinalização das ruas ----------
  const dash = [], dashY = [], cross = [];
  for (let k = GI0; k <= GI1 + 1; k++) for (let s = GJ0; s <= GJ1; s++) {     // linhas ao longo de z (x = const)
    const L0 = roadLine(k), a = roadLine(s) + R / 2 + 1, b = roadLine(s + 1) - R / 2 - 1, len = b - a, mid = (a + b) / 2;
    for (const o of [-0.16, 0.16]) dashY.push({ x: L0 + o, z: mid, sx: 0.12, sz: len });
    for (const o of [-4, 4]) dash.push({ x: L0 + o, z: mid, sx: 0.14, sz: len });
  }
  for (let k = GJ0; k <= GJ1 + 1; k++) for (let s = GI0; s <= GI1; s++) {     // linhas ao longo de x (z = const)
    const L0 = roadLine(k), a = roadLine(s) + R / 2 + 1, b = roadLine(s + 1) - R / 2 - 1, len = b - a, mid = (a + b) / 2;
    for (const o of [-0.16, 0.16]) dashY.push({ x: mid, z: L0 + o, sx: len, sz: 0.12 });
    for (const o of [-4, 4]) dash.push({ x: mid, z: L0 + o, sx: len, sz: 0.14 });
  }
  for (let k = 0; k <= N; k++) {
    for (let l = 0; l <= N; l++) {
      const X = roadLine(k), Z = roadLine(l);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nk = k + dx, nl = l + dz;
        if (nk < 0 || nk > N || nl < 0 || nl > N) continue;
        const cxp = X + dx * 8, czp = Z + dz * 8;
        for (let t = -5; t <= 5; t += 1.1) {
          if (dx) cross.push({ x: cxp, z: Z + t, sx: 3, sz: 0.55 }); else cross.push({ x: X + t, z: czp, sx: 0.55, sz: 3 });
        }
      }
    }
  }
  const quad = boxGeo(1, 0, 1, ['py']);
  for (const d of dash) batch.add(M.lineW, quad, d.x, 0.012, d.z, 0, 0, 0, d.sx, 1, d.sz);
  for (const d of dashY) batch.add(M.lineY, quad, d.x, 0.012, d.z, 0, 0, 0, d.sx, 1, d.sz);
  for (const d of cross) batch.add(M.lineW, quad, d.x, 0.013, d.z, 0, 0, 0, d.sx, 1, d.sz);

  // ---------- Peças auxiliares ----------
  function addBench(x, z, ry) {
    const c = Math.cos(ry), s = Math.sin(ry);
    const P2 = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
    let [px, pz] = P2(0, 0);
    batch.add(M.wood, boxGeo(1.9, 0.07, 0.5, ALL, { su: 1, sv: 1 }), px, CURB + 0.46, pz, ry);
    [px, pz] = P2(0, -0.27);
    batch.add(M.wood, boxGeo(1.9, 0.45, 0.06, ALL), px, CURB + 0.8, pz, ry, -0.12);
    for (const lx of [-0.8, 0.8]) { [px, pz] = P2(lx, -0.05); batch.add(M.darkMetal, boxGeo(0.07, 0.45, 0.55, ALL), px, CURB + 0.22, pz, ry); }
  }
  function addBin(x, z) {
    batch.add(M.green, new THREE.CylinderGeometry(0.28, 0.25, 0.9, 12), x, CURB + 0.45, z);
    batch.add(M.darkMetal, new THREE.CylinderGeometry(0.3, 0.3, 0.06, 12), x, CURB + 0.92, z);
  }
  function addHydrant(x, z) {
    batch.add(M.red, new THREE.CylinderGeometry(0.13, 0.15, 0.6, 10), x, CURB + 0.3, z);
    batch.add(M.red, new THREE.SphereGeometry(0.14, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), x, CURB + 0.6, z);
    batch.add(M.red, new THREE.CylinderGeometry(0.06, 0.06, 0.4, 8), x, CURB + 0.38, z, 0, 0, Math.PI / 2);
  }

  function rooftop(x, z, w, d, top) {
    const n = ri(1, 3);
    for (let i = 0; i < n; i++) {
      const ax = x + (rng() - 0.5) * (w - 4), az = z + (rng() - 0.5) * (d - 4);
      batch.add(M.metal, boxGeo(1.6, 1.0, 1.2, ALL), ax, top + 0.5, az);
      batch.add(M.darkMetal, new THREE.CylinderGeometry(0.42, 0.42, 0.08, 14), ax, top + 1.04, az);
    }
    if (rng() < 0.35 && w > 10) {
      const tx = x + (rng() - 0.5) * (w - 6), tz = z + (rng() - 0.5) * (d - 6);
      for (const [lx, lz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) batch.add(M.darkMetal, boxGeo(0.12, 1.6, 0.12, ALL), tx + lx, top + 0.8, tz + lz);
      batch.add(M.wood, new THREE.CylinderGeometry(1.3, 1.3, 2.4, 16, 1, false), tx, top + 2.8, tz);
      batch.add(M.darkMetal, new THREE.ConeGeometry(1.4, 0.7, 16), tx, top + 4.35, tz);
    }
  }

  // Prédio genérico: térreo comercial + corpo com janelas + cornija + telhado
  function building({ x, z, w, d, floors, style, color, trim = '#f7f4ee', storefront = true, deco = null, base = CURB }) {
    let y = base;
    if (storefront) {
      batch.add(storeMat, boxGeo(w, 4.2, d, SIDES, { su: 12.8, sv: 4.2, ou: ri(0, 3) / 4 }), x, y + 2.1, z);
      batch.add(trimMat(trim), boxGeo(w + 0.5, 0.35, d + 0.5, ALL), x, y + 4.2 + 0.17, z);
      if (!deco && rng() < 0.5) {   // toldos listrados sobre as vitrines
        const am = pick(M.awn), ay = CURB + 3.55;
        batch.add(am, boxGeo(1.4, 0.05, d - 1.2, ALL, { su: 1.4, sv: 1.4 }), x + w / 2 + 0.66, ay, z, 0, 0, -0.38);
        batch.add(am, boxGeo(1.4, 0.05, d - 1.2, ALL, { su: 1.4, sv: 1.4 }), x - w / 2 - 0.66, ay, z, 0, 0, 0.38);
        batch.add(am, boxGeo(w - 1.2, 0.05, 1.4, ALL, { su: 1.4, sv: 1.4 }), x, ay, z + d / 2 + 0.66, 0, 0.38, 0);
        batch.add(am, boxGeo(w - 1.2, 0.05, 1.4, ALL, { su: 1.4, sv: 1.4 }), x, ay, z - d / 2 - 0.66, 0, -0.38, 0);
      }
      y += 4.55;
    }
    const bodyH = floors * FLOOR;
    batch.add(facadeMat(style, color), boxGeo(w, bodyH, d, SIDES, { su: TILE_U, sv: TILE_V, ou: ri(0, 7) / 8, ov: ri(0, 7) / 8 }), x, y + bodyH / 2, z);
    y += bodyH;
    batch.add(trimMat(trim), boxGeo(w + 0.6, 0.7, d + 0.6, ALL), x, y + 0.35, z);
    batch.add(M.roof, boxGeo(w - 0.7, 0.05, d - 0.7, ['py'], { su: 4, sv: 4 }), x, y + 0.72, z);
    const top = y + 0.7;
    if (deco) decoDetails(x, z, w, d, top, trim, deco);
    else rooftop(x, z, w, d, top);
    colliders.push({ x0: x - w / 2 - 0.3, x1: x + w / 2 + 0.3, z0: z - d / 2 - 0.3, z1: z + d / 2 + 0.3, y1: top });
    mapData.buildings.push({ x, z, w, d, h: top });
    return top;
  }

  // Hotel art déco: frisos verticais, coroa escalonada e letreiro neon virado para a praia
  function decoDetails(x, z, w, d, top, trim, { name, color }) {
    const tm = trimMat(trim);
    const fx = x + w / 2 + 0.25;
    for (const oz of [-d * 0.3, 0, d * 0.3]) {
      const extra = oz === 0 ? 3.2 : 1.4;
      batch.add(tm, boxGeo(0.7, top - CURB - 4.2 + extra, 0.5, ALL), fx, (CURB + 4.2 + top + extra) / 2, z + oz);
    }
    batch.add(tm, boxGeo(w * 0.45, 2.2, d * 0.35, ALL), x + w * 0.1, top + 1.1, z);
    batch.add(tm, boxGeo(w * 0.3, 1.4, d * 0.22, ALL), x + w * 0.1, top + 2.9, z);
    // Letreiro
    const signW = Math.min(d * 0.8, 12), signH = signW * 0.25;
    batch.add(M.darkMetal, boxGeo(0.25, signH + 0.3, signW + 0.3, ALL), x + w / 2 - 0.6, top + signH / 2 + 0.4, z);
    const tex = TX.neonTexture(name, color);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: '#ffffff' });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(signW, signH), mat);
    sign.position.set(x + w / 2 - 0.45, top + signH / 2 + 0.4, z);
    sign.rotation.y = Math.PI / 2;
    root.add(sign);
    timeFns.push((L) => { mat.color.setScalar(0.55 + L * 2.6); });
    // faixa de neon na marquise
    const strip = std({ color: '#111', emissive: color, emissiveIntensity: 1 });
    timeFns.push((L) => { strip.emissiveIntensity = 0.4 + L * 4; });
    batch.add(strip, boxGeo(0.12, 0.12, d + 0.4, ALL), x + w / 2 + 0.32, CURB + 4.05, z);
  }

  function tower({ x, z, w, d, floors, crown = true, base = CURB }) {
    const tint = pick(GLASS_TINT);
    const pw = Math.min(35.2, w + 9.6), pd = Math.min(35.2, d + 9.6);
    const podiumTop = building({ x, z, w: pw, d: pd, floors: ri(1, 2), style: 'office', color: pick(OFFICE_TINT), base });
    mapData.buildings.pop();
    mapData.buildings.push({ x, z, w: pw, d: pd, h: podiumTop });
    let y = podiumTop;
    const H = floors * FLOOR;
    const gm = facadeMat('glass', tint);
    batch.add(gm, boxGeo(w, H, d, SIDES, { su: TILE_U, sv: TILE_V, ou: ri(0, 7) / 8, ov: ri(0, 7) / 8 }), x, y + H / 2, z);
    // faixas horizontais a cada 8 andares
    for (let f = 8; f < floors; f += 8) batch.add(trimMat('#d9dde2'), boxGeo(w + 0.3, 0.4, d + 0.3, ALL), x, y + f * FLOOR, z);
    y += H;
    colliders.push({ x0: x - w / 2 - 0.2, x1: x + w / 2 + 0.2, z0: z - d / 2 - 0.2, z1: z + d / 2 + 0.2, y1: y, camOnly: true });
    if (crown) {
      const cw = snap(w * 0.7, BAY), cd = snap(d * 0.7, BAY), ch = ri(2, 4) * FLOOR;
      batch.add(trimMat('#e8ebef'), boxGeo(w + 0.4, 0.8, d + 0.4, ALL), x, y + 0.4, z);
      batch.add(gm, boxGeo(cw, ch, cd, SIDES, { su: TILE_U, sv: TILE_V, ou: ri(0, 7) / 8 }), x, y + 0.8 + ch / 2, z);
      y += 0.8 + ch;
      batch.add(trimMat('#e8ebef'), boxGeo(cw + 0.4, 0.6, cd + 0.4, ALL), x, y + 0.3, z);
      y += 0.6;
      if (rng() < 0.6) {
        batch.add(M.metal, new THREE.CylinderGeometry(0.12, 0.25, 14, 8), x, y + 7, z);
        const tip = std({ color: '#300', emissive: '#ff2020', emissiveIntensity: 3 });
        batch.add(tip, new THREE.SphereGeometry(0.3, 10, 8), x, y + 14.2, z);
      } else {
        batch.add(M.roof, new THREE.CylinderGeometry(Math.min(cw, cd) * 0.38, Math.min(cw, cd) * 0.38, 0.25, 24), x, y + 0.12, z);
      }
    } else {
      batch.add(trimMat('#e8ebef'), boxGeo(w + 0.4, 0.8, d + 0.4, ALL), x, y + 0.4, z);
      rooftop(x, z, w, d, y + 0.8);
    }
    mapData.buildings.push({ x, z, w, d, h: y });
  }

  function smallPlaza(x, z, w, d) {
    batch.add(M.plaza, boxGeo(w, 0.02, d, ['py'], { su: 4, sv: 4 }), x, CURB + 0.01, z);
    mapData.plaza.push({ x, z, w, d });
    palms.push({ x: x - w * 0.25, z: z - d * 0.25, v: ri(0, 2), ry: rng() * 6.28, s: 0.9 + rng() * 0.3 });
    palms.push({ x: x + w * 0.25, z: z + d * 0.2, v: ri(0, 2), ry: rng() * 6.28, s: 0.9 + rng() * 0.3 });
    addBench(x, z + 1.5, 0); addBench(x + 3, z - 3, Math.PI / 2);
    bushes.push({ x: x - w * 0.3, z: z + d * 0.3, s: 1.2 }, { x: x + w * 0.3, z: z - d * 0.3, s: 1.0 });
  }

  // Subúrbio: casas baixas pastel em volta do quarteirão, quintal central com grama/piscina
  function suburb(cx, cz, ih) {
    const kind = rng();
    if (kind < 0.08) { // pracinha
      batch.add(M.grass, boxGeo(ih * 2, 0.02, ih * 2, ['py'], { su: 6, sv: 6 }), cx, CURB + 0.01, cz);
      mapData.grass.push({ x: cx, z: cz, w: ih * 2, d: ih * 2 });
      for (let n = 0; n < 7; n++) palms.push({ x: cx + (rng() - 0.5) * ih * 1.6, z: cz + (rng() - 0.5) * ih * 1.6, v: ri(0, 2), ry: rng() * 6.28, s: 0.9 + rng() * 0.3 });
      for (let n = 0; n < 4; n++) trees.push({ x: cx + (rng() - 0.5) * ih * 1.4, z: cz + (rng() - 0.5) * ih * 1.4, s: 0.9 + rng() * 0.3, ry: rng() * 6 });
      return;
    }
    batch.add(M.grass, boxGeo(ih * 2, 0.02, ih * 2, ['py'], { su: 6, sv: 6 }), cx, CURB + 0.005, cz);
    const lot = ih * 2 / 3;
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
      const lx = cx - ih + lot * (a + 0.5), lz = cz - ih + lot * (b + 0.5);
      if (a === 1 && b === 1) {
        if (rng() < 0.65) { batch.add(M.plaza, boxGeo(9, 0.03, 6, ['py'], { su: 4, sv: 4 }), lx, CURB + 0.02, lz); batch.add(M.pool, boxGeo(7, 0.04, 3.8, ['py']), lx, CURB + 0.035, lz); }
        else trees.push({ x: lx, z: lz, s: 0.9 + rng() * 0.3, ry: rng() * 6 });
        continue;
      }
      const [fx, fz] = a === 0 ? [-1, 0] : a === 2 ? [1, 0] : b === 0 ? [0, -1] : [0, 1];
      house(lx, lz, lot, fx, fz);
    }
  }

  // Casa estilo Miami: estuque pastel, telhado de telha (ou laje moderna), garagem, entrada, sebe, caixa de correio
  function house(lx, lz, lot, fx, fz) {
    if (opts.houses) {   // casas do pacote low-poly-city (colocadas depois, para escolher as 100 abertas)
      houseReqs.push({ lx, lz, lot, fx, fz });
      if (rng() < 0.5) palms.push({ x: lx - fz * (lot / 2 - 1.2) + fx * (lot / 2 - 1.4), z: lz + fx * (lot / 2 - 1.2) + fz * (lot / 2 - 1.4), v: ri(0, 2), ry: rng() * 6.28, s: 0.75 + rng() * 0.3 });
      return;
    }
    houseOld(lx, lz, lot, fx, fz);
  }
  function houseOld(lx, lz, lot, fx, fz) {
    const rx = -fz, rz = fx, half = lot / 2, ry = Math.atan2(fx, fz);
    const hasGarage = rng() < 0.7, gW = 3.2, gD = 6;
    const W = hasGarage ? pick([6.4, 7.2]) : pick([8, 9.6]), D = pick([7.2, 8]);
    const floors = rng() < 0.68 ? 1 : 2, modern = rng() < 0.18, setback = 3;
    const color = modern ? '#ffffff' : pick(PASTEL);
    const off = hasGarage ? -gW / 2 : 0;
    const hx = lx + fx * (half - setback - D / 2) + rx * off, hz = lz + fz * (half - setback - D / 2) + rz * off;
    const ax = fz !== 0; // largura ao longo de x quando a frente aponta para ±z
    const wx = ax ? W : D, wz = ax ? D : W, H = floors * FLOOR + 0.25;
    batch.add(facadeMat(modern ? 'office' : 'stucco', color), boxGeo(wx, H, wz, SIDES, { su: TILE_U, sv: TILE_V, ou: ri(0, 7) / 8, ov: ri(0, 7) / 8 }), hx, CURB + H / 2, hz);
    const top = CURB + H;
    if (modern) {
      batch.add(M.white, boxGeo(wx + 0.5, 0.45, wz + 0.5, ALL), hx, top + 0.22, hz);
      batch.add(M.roof, boxGeo(wx - 0.4, 0.05, wz - 0.4, ['py'], { su: 4, sv: 4 }), hx, top + 0.46, hz);
    } else {
      batch.add(trimMat('#f6f1e7'), boxGeo(wx + 0.3, 0.22, wz + 0.3, ALL), hx, top + 0.11, hz);
      batch.add(M.tile, hipRoofGeo(wx + 1.1, wz + 1.1, 1.5 + rng() * 0.9), hx, top + 0.2, hz);
    }
    // porta, degrau e luminária
    const fxp = hx + fx * (D / 2 + 0.04), fzp = hz + fz * (D / 2 + 0.04);
    batch.add(M.door, boxGeo(1.1, 2.15, 0.08, ALL), fxp, CURB + 1.08, fzp, ry);
    batch.add(trimMat('#f6f1e7'), boxGeo(1.5, 2.45, 0.05, ALL), fxp - fx * 0.03, CURB + 1.2, fzp - fz * 0.03, ry);
    batch.add(M.concrete, boxGeo(2.4, 0.14, 1.4, ALL), hx + fx * (D / 2 + 0.7), CURB + 0.07, hz + fz * (D / 2 + 0.7), ry);
    batch.add(M.concrete, boxGeo(1.2, 0.02, setback - 1.4, ['py']), hx + fx * (D / 2 + 1.4 + (setback - 1.4) / 2), CURB + 0.03, hz + fz * (D / 2 + 1.4 + (setback - 1.4) / 2), ry);
    colliders.push({ x0: hx - wx / 2 - 0.3, x1: hx + wx / 2 + 0.3, z0: hz - wz / 2 - 0.3, z1: hz + wz / 2 + 0.3, y1: top + 2 });
    mapData.buildings.push({ x: hx, z: hz, w: wx, d: wz, h: top });
    let dwx = null;
    if (hasGarage) {
      const go = off + W / 2 + gW / 2;
      const gx = lx + fx * (half - setback - gD / 2) + rx * go, gz = lz + fz * (half - setback - gD / 2) + rz * go;
      const gwx = ax ? gW : gD, gwz = ax ? gD : gW;
      batch.add(facadeMat('stucco', color), boxGeo(gwx, 3, gwz, SIDES, { su: TILE_U, sv: TILE_V, ov: 0.55 }), gx, CURB + 1.5, gz);
      batch.add(trimMat('#f6f1e7'), boxGeo(gwx + 0.3, 0.25, gwz + 0.3, ALL), gx, CURB + 3.1, gz);
      if (!modern) batch.add(M.tile, hipRoofGeo(gwx + 0.7, gwz + 0.7, 1.0), gx, CURB + 3.2, gz);
      const gdx = gx + fx * (gD / 2 + 0.03), gdz = gz + fz * (gD / 2 + 0.03);
      batch.add(M.garage, boxGeo(2.7, 2.3, 0.05, ['pz']), gdx, CURB + 1.2, gdz, ry);
      colliders.push({ x0: gx - gwx / 2 - 0.2, x1: gx + gwx / 2 + 0.2, z0: gz - gwz / 2 - 0.2, z1: gz + gwz / 2 + 0.2, y1: CURB + 4 });
      // entrada de carro até a calçada
      const dl = setback + 0.2;
      dwx = { x: gx + fx * (gD / 2 + dl / 2), z: gz + fz * (gD / 2 + dl / 2) };
      batch.add(M.concrete, boxGeo(3, 0.02, dl, ['py'], { su: 3, sv: 3 }), dwx.x, CURB + 0.025, dwx.z, ry);
      // caixa de correio
      const mx = dwx.x + fx * (dl / 2 - 0.3) + rx * 1.9, mz = dwx.z + fz * (dl / 2 - 0.3) + rz * 1.9;
      batch.add(M.white, boxGeo(0.08, 1.0, 0.08, ALL), mx, CURB + 0.5, mz);
      batch.add(pick([M.red, M.green, M.darkMetal, M.white]), boxGeo(0.28, 0.24, 0.45, ALL), mx, CURB + 1.08, mz, ry);
    }
    // sebe na frente do lote (com abertura para o caminho e a garagem)
    const ex = lx + fx * (half - 0.45), ez = lz + fz * (half - 0.45);
    for (const [u0, u1] of [[-half + 0.3, off - 0.9], [off + 0.9, hasGarage ? off + W / 2 + 0.2 : half - 0.3]]) {
      if (u1 - u0 < 0.6) continue;
      const um = (u0 + u1) / 2;
      batch.add(M.hedge, boxGeo(u1 - u0, 0.85, 0.6, ALL, { su: 1.5, sv: 1.5 }), ex + rx * um, CURB + 0.43, ez + rz * um, ry);
    }
    if (rng() < 0.6) palms.push({ x: lx + fx * (half - 1.8) + rx * (off - W / 2 + 0.6), z: lz + fz * (half - 1.8) + rz * (off - W / 2 + 0.6), v: ri(0, 2), ry: rng() * 6.28, s: 0.75 + rng() * 0.3 });
    else bushes.push({ x: lx + fx * (half - 1.6) + rx * (off - W / 2 + 0.8), z: lz + fz * (half - 1.6) + rz * (off - W / 2 + 0.8), s: 0.9 });
    if (dwx && rng() < 0.1) parkedSpots.push({ x: dwx.x, z: dwx.z, h: ry + Math.PI, drive: true });
  }

  // Obra: chão de terra, tapume com portões (norte/sul), estrutura de concreto, contêineres e grua
  function constructionSite(cx, cz, base, ih, name) {
    batch.add(M.dirt, boxGeo(ih * 2, 0.03, ih * 2, ['py'], { su: 10, sv: 10 }), cx, base + 0.015, cz);
    const tap = (ax, az, bx, bz) => {
      const L = Math.hypot(bx - ax, bz - az); if (L < 0.5) return;
      const ang = Math.atan2(bz - az, bx - ax);
      batch.add(M.hoarding, boxGeo(L, 2.4, 0.08, ALL, { su: 2.4, sv: 2.4 }), (ax + bx) / 2, base + 1.2, (az + bz) / 2, -ang);
      colliders.push({ x0: Math.min(ax, bx) - 0.2, x1: Math.max(ax, bx) + 0.2, z0: Math.min(az, bz) - 0.2, z1: Math.max(az, bz) + 0.2, y1: base + 2.6, noCam: true });
    };
    const e = ih - 0.3, g = 4.5;
    tap(cx - e, cz - e, cx - g, cz - e); tap(cx + g, cz - e, cx + e, cz - e);
    tap(cx - e, cz + e, cx - g, cz + e); tap(cx + g, cz + e, cx + e, cz + e);
    tap(cx - e, cz - e, cx - e, cz + e); tap(cx + e, cz - e, cx + e, cz + e);
    // estrutura de concreto inacabada (lado oeste)
    const fx0 = cx - ih + 2, fx1 = cx - 6.5, fz0 = cz - ih + 2, fz1 = cz + ih - 2, floors = 4;
    for (let f = 0; f < floors; f++) {
      const y = base + f * 3.4;
      batch.add(M.concrete, boxGeo(fx1 - fx0, 0.3, fz1 - fz0, ALL, { su: 3, sv: 3 }), (fx0 + fx1) / 2, y + 0.15, (fz0 + fz1) / 2);
      if (f === floors - 1) break;
      for (let xx = fx0 + 0.3; xx <= fx1 - 0.2; xx += (fx1 - fx0 - 0.6) / 2) for (let zz = fz0 + 0.3; zz <= fz1 - 0.2; zz += (fz1 - fz0 - 0.6) / 4) {
        batch.add(M.concrete, boxGeo(0.45, 3.1, 0.45, ALL), xx, y + 0.3 + 1.55, zz);
        if (f === floors - 2) batch.add(M.darkMetal, new THREE.CylinderGeometry(0.03, 0.03, 1.4, 4), xx, y + 3.4 + 0.85, zz);
      }
    }
    colliders.push({ x0: fx0 - 0.3, x1: fx1 + 0.3, z0: fz0 - 0.3, z1: fz1 + 0.3, y1: base + 3.4 * floors });
    mapData.buildings.push({ x: (fx0 + fx1) / 2, z: (fz0 + fz1) / 2, w: fx1 - fx0, d: fz1 - fz0, h: 10 });
    // contêineres do canteiro e pilha de vigas
    batch.add(trimMat('#f2f2f2'), boxGeo(2.4, 2.6, 6, ALL), cx + ih - 3, base + 1.3, cz - ih + 5);
    batch.add(trimMat('#2c6fa8'), boxGeo(2.4, 2.6, 6, ALL), cx + ih - 3, base + 1.3, cz - ih + 11.5);
    colliders.push({ x0: cx + ih - 4.4, x1: cx + ih - 1.6, z0: cz - ih + 1.8, z1: cz - ih + 14.6, y1: base + 3 });
    for (let k = 0; k < 5; k++) batch.add(M.darkMetal, boxGeo(0.3, 0.3, 7, ALL), cx + ih - 7 - k * 0.35, base + 0.18 + (k % 2) * 0.3, cz + ih - 9);
    const sTex = TX.textCanvasTexture([[name, 'bold 64px Anton, Impact, sans-serif'], ['CONSTRUTORA PALMEIRA · USE CAPACETE', 'bold 24px Inter, Arial, sans-serif']], { w: 512, h: 160, bg: '#1d3d6e', fg: '#ffffff', accent: '#f2c14e' });
    const sMat = std({ map: sTex, roughness: 0.6 });
    batch.add(sMat, boxGeo(6, 1.9, 0.1, ['nz'], { su: 6, sv: 1.9 }), cx - 10, base + 3.6, cz - ih - 0.05);
    batch.add(sMat, boxGeo(6, 1.9, 0.1, ['pz'], { su: 6, sv: 1.9 }), cx + 10, base + 3.6, cz + ih + 0.05);
    // grua (gira devagar)
    const crane = new THREE.Group();
    const yel = trimMat('#f2c200');
    const mastH = 34;
    const mast = new THREE.Mesh(boxGeo(1.6, mastH, 1.6, ALL), M.craneLattice); mast.position.y = mastH / 2; crane.add(mast);
    const top = new THREE.Group(); top.position.y = mastH; crane.add(top);
    const jib = new THREE.Mesh(boxGeo(30, 1.2, 1.2, ALL), M.craneLattice); jib.position.set(11, 0.6, 0); top.add(jib);
    const cjib = new THREE.Mesh(boxGeo(9, 1, 1.4, ALL), yel); cjib.position.set(-6.5, 0.5, 0); top.add(cjib);
    const cw = new THREE.Mesh(boxGeo(2.4, 2.2, 2.2, ALL), M.concrete); cw.position.set(-9.5, -0.6, 0); top.add(cw);
    const cab = new THREE.Mesh(boxGeo(1.8, 1.8, 1.8, ALL), yel); cab.position.set(1.4, -1, 1.4); top.add(cab);
    const apex = new THREE.Mesh(new THREE.ConeGeometry(0.9, 5, 4), yel); apex.position.y = 3.4; top.add(apex);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 18, 4), M.darkMetal); cable.position.set(20, -9, 0); top.add(cable);
    const hook = new THREE.Mesh(boxGeo(1.2, 0.5, 2.8, ALL), M.darkMetal); hook.position.set(20, -18, 0); top.add(hook);
    crane.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    crane.position.set(cx + ih - 9, base, cz + 6);
    root.add(crane);
    circles.push({ x: cx + ih - 9, z: cz + 6, r: 1.3 });
    const ph = rng() * 6;
    updaters.push((dt, t) => { top.rotation.y = ph + Math.sin(t * 0.05 + ph) * 1.6; });
    (mapData.sites = mapData.sites || []).push({ x: cx, z: cz, w: ih * 2, d: ih * 2, name });
  }

  // ---------- Quarteirões ----------
  for (let i = GI0; i <= GI1; i++) for (let j = GJ0; j <= GJ1; j++) {
    const x0 = roadLine(i) + R / 2, x1 = roadLine(i + 1) - R / 2, z0 = roadLine(j) + R / 2, z1 = roadLine(j + 1) - R / 2;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, B = x1 - x0, inner = B - SW * 2, ih = inner / 2;
    const core = i >= 0 && i < N && j >= 0 && j < N;
    const type = (i === BUS_BLOCK.i && j === BUS_BLOCK.j) ? 'bus' : (i === SITE_A.i && j === SITE_A.j) ? 'site' : !core ? (i === 4 ? 'beach' : 'sub') : (i === 2 && j === 2) ? 'park' : (i === 0 && j === 4) ? 'parking' : (i === 4) ? 'beach'
      : (Math.max(Math.abs(i - 2), Math.abs(j - 2)) <= 1) ? 'downtown' : 'res';
    mapData.blocks.push({ x0, x1, z0, z1, type });
    batch.add(M.sidewalk, boxGeo(B, CURB, B, ['py'], { su: 6, sv: 6 }), cx, CURB / 2, cz);
    batch.add(M.curb, boxGeo(B, CURB, B, SIDES, { su: 2, sv: 2 }), cx, CURB / 2, cz);

    // postes de luz na calçada (braço apontando para a rua)
    if (type !== 'bus') for (const t of (type === 'sub' ? [0.5] : [0.27, 0.73])) {
      lamps.push({ x: x0 + t * B, z: z0 + 0.55, ry: Math.PI / 2 });
      lamps.push({ x: x0 + t * B, z: z1 - 0.55, ry: -Math.PI / 2 });
      lamps.push({ x: x0 + 0.55, z: z0 + t * B, ry: Math.PI });
      lamps.push({ x: x1 - 0.55, z: z0 + t * B, ry: 0 });
    }
    if (type === 'res' || type === 'beach' || type === 'parking' || (type === 'sub' && rng() < 0.6)) {
      for (const t of [0.1, 0.5, 0.9]) {
        for (const [px, pz] of [[x0 + t * B, z0 + 1.2], [x0 + t * B, z1 - 1.2], [x0 + 1.2, z0 + t * B], [x1 - 1.2, z0 + t * B]]) {
          if (rng() < 0.75) palms.push({ x: px, z: pz, v: ri(0, 2), ry: rng() * 6.28, s: 0.8 + rng() * 0.35 });
        }
      }
    } else if (type === 'downtown') {
      for (const t of [0.12, 0.5, 0.88]) for (const [px, pz] of [[x0 + t * B, z0 + 1.3], [x0 + t * B, z1 - 1.3], [x0 + 1.3, z0 + t * B], [x1 - 1.3, z0 + t * B]]) {
        if (rng() < 0.6) trees.push({ x: px, z: pz, s: 0.65 + rng() * 0.2, ry: rng() * 6.28 });
      }
    }
    if (type !== 'bus') {
      if (rng() < 0.7) addBin(x0 + 1.0, z0 + B * 0.4);
      if (rng() < 0.7) addHydrant(x1 - 0.9, z0 + B * 0.6);
      if (rng() < 0.5) addBench(x0 + B * 0.7, z1 - 1.1, 0);
    }

    if (type === 'bus') {
      busTerminal(x0, x1, z0, z1);
    } else if (type === 'sub') {
      suburb(cx, cz, ih);
    } else if (type === 'site') {
      constructionSite(cx, cz, CURB, ih, 'OBRA CENTRO');
    } else if (type === 'park') {
      batch.add(M.grass, boxGeo(inner, 0.02, inner, ['py'], { su: 6, sv: 6 }), cx, CURB + 0.01, cz);
      mapData.grass.push({ x: cx, z: cz, w: inner, d: inner });
      batch.add(M.plaza, boxGeo(inner, 0.02, 5, ['py'], { su: 4, sv: 4 }), cx, CURB + 0.02, cz);
      batch.add(M.plaza, boxGeo(5, 0.02, inner, ['py'], { su: 4, sv: 4 }), cx, CURB + 0.021, cz);
      batch.add(M.plaza, new THREE.CylinderGeometry(10, 10, 0.02, 48), cx, CURB + 0.022, cz);
      mapData.plaza.push({ x: cx, z: cz, w: inner, d: 5 }, { x: cx, z: cz, w: 5, d: inner }, { x: cx, z: cz, w: 18, d: 18, round: true });
      // chafariz
      batch.add(M.stone, new THREE.CylinderGeometry(5.2, 5.4, 0.7, 48), cx, CURB + 0.35, cz);
      batch.add(M.stone, new THREE.CylinderGeometry(0.7, 0.9, 2.6, 20), cx, CURB + 1.3, cz);
      batch.add(M.stone, new THREE.CylinderGeometry(1.9, 0.9, 0.45, 28), cx, CURB + 2.7, cz);
      batch.add(M.stone, new THREE.CylinderGeometry(0.25, 0.35, 0.9, 12), cx, CURB + 3.3, cz);
      circles.push({ x: cx, z: cz, r: 5.4 });
      fountain(cx, cz);
      for (const [a, rr] of [[0.4, 13], [1.2, 15], [2.0, 13], [2.8, 15], [3.6, 13], [4.4, 15], [5.2, 13], [5.9, 15]]) {
        palms.push({ x: cx + Math.cos(a) * rr, z: cz + Math.sin(a) * rr, v: ri(0, 2), ry: rng() * 6.28, s: 1.0 + rng() * 0.25 });
      }
      for (const [qx, qz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        trees.push({ x: cx + qx * 12, z: cz + qz * 12, s: 1.0 + rng() * 0.3, ry: rng() * 6 });
        for (let b = 0; b < 4; b++) bushes.push({ x: cx + qx * (5 + rng() * 11), z: cz + qz * (4.2 + rng() * 1), s: 0.8 + rng() * 0.4 });
        for (let b = 0; b < 3; b++) bushes.push({ x: cx + qx * (4.2 + rng() * 1), z: cz + qz * (6 + rng() * 10), s: 0.8 + rng() * 0.4 });
        addBench(cx + qx * 7, cz + qz * 3.4, qz > 0 ? Math.PI : 0);
        addBench(cx + qx * 3.4, cz + qz * 7, qx > 0 ? -Math.PI / 2 : Math.PI / 2);
        lamps.push({ x: cx + qx * 3.2, z: cz + qz * 12, ry: qx > 0 ? Math.PI : 0 });
      }
    } else if (type === 'parking') {
      batch.add(M.asphalt, boxGeo(inner, 0.02, inner, ['py'], { su: 8, sv: 8 }), cx, CURB + 0.01, cz);
      mapData.lots.push({ x: cx, z: cz, w: inner, d: inner });
      for (let r = 0; r < 2; r++) {
        const rz = cz + (r ? 9 : -9);
        for (let s = 0; s <= 10; s++) {
          const sx = x0 + SW + 1.5 + s * 3.2;
          batch.add(M.lineW, quad, sx, CURB + 0.025, rz + (r ? 2.6 : -2.6), 0, 0, 0, 0.12, 1, 5.2);
          if (s < 10 && rng() < 0.45) parkedSpots.push({ x: sx + 1.6, z: rz + (r ? 2.6 : -2.6), h: r ? Math.PI : 0, lot: true });
        }
      }
      building({ x: x0 + SW + 4, z: z1 - SW - 4, w: 6.4, d: 6.4, floors: 0, style: 'stucco', color: '#ffd9b0', storefront: true });
    } else if (type === 'beach') {
      const hw = pick([16, 19.2]), hd = 16;
      for (const s of [-1, 1]) {
        const [name, col] = HOTEL_NAMES[mod(j * 2 + (s > 0 ? 1 : 0), HOTEL_NAMES.length)];
        building({
          x: x1 - SW - hw / 2, z: cz + s * (ih - hd / 2), w: hw, d: hd, floors: ri(4, 8), style: 'stucco',
          color: pick(PASTEL), trim: pick(DECO_TRIM), deco: { name, color: col },
        });
        // fundos: prédio baixo (no quarteirão 4,2 ficam a lanchonete e a loja de roupas — ver shops.js)
        if (!(i === 4 && j === 2)) building({ x: x0 + SW + 6.4, z: cz + s * (ih - 6.4), w: 12.8, d: 12.8, floors: ri(1, 2), style: 'stucco', color: pick(PASTEL) });
      }
      // piscina entre os hotéis
      const px = x1 - SW - hw / 2, pzc = cz;
      batch.add(M.plaza, boxGeo(hw, 0.04, 4.6, ['py'], { su: 4, sv: 4 }), px, CURB + 0.02, pzc);
      batch.add(M.pool, boxGeo(hw - 3, 0.05, 2.6, ['py']), px, CURB + 0.04, pzc);
      mapData.plaza.push({ x: px, z: pzc, w: hw, d: 4.6 });
    } else if (type === 'downtown') {
      const adj = Math.abs(i - 2) + Math.abs(j - 2) === 1;
      const opt = rng();
      if (opt < 0.45) {
        tower({ x: cx, z: cz, w: 22.4, d: 22.4, floors: adj ? ri(22, 32) : ri(12, 20) });
      } else if (opt < 0.75) {
        const ax = rng() < 0.5;
        building({ x: cx, z: cz, w: 35.2, d: 35.2, floors: 0, style: 'office', color: pick(OFFICE_TINT) });
        mapData.buildings.pop();
        for (const s of [-1, 1]) {
          const tx = ax ? cx + s * 8.8 : cx, tz = ax ? cz : cz + s * 8.8;
          const w = ax ? 12.8 : 19.2, d = ax ? 19.2 : 12.8;
          const H = (adj ? ri(16, 26) : ri(9, 15)) * FLOOR;
          const gm = facadeMat(rng() < 0.6 ? 'glass' : 'office', rng() < 0.6 ? pick(GLASS_TINT) : pick(OFFICE_TINT));
          const yb = CURB + 4.55 + 0.7;
          batch.add(gm, boxGeo(w, H, d, SIDES, { su: TILE_U, sv: TILE_V, ou: ri(0, 7) / 8, ov: ri(0, 7) / 8 }), tx, yb + H / 2, tz);
          batch.add(trimMat('#e8ebef'), boxGeo(w + 0.5, 0.8, d + 0.5, ALL), tx, yb + H + 0.4, tz);
          rooftop(tx, tz, w, d, yb + H + 0.8);
          colliders.push({ x0: tx - w / 2, x1: tx + w / 2, z0: tz - d / 2, z1: tz + d / 2, y1: yb + H, camOnly: true });
          mapData.buildings.push({ x: tx, z: tz, w, d, h: yb + H });
        }
        mapData.buildings.push({ x: cx, z: cz, w: 35.2, d: 35.2, h: 5 });
      } else {
        const w = 19.2, d = 28.8;
        tower({ x: cx, z: cz, w: rng() < 0.5 ? w : d, d: rng() < 0.5 ? d : w, floors: adj ? ri(18, 28) : ri(10, 18), crown: rng() < 0.6 });
      }
    } else { // residencial
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const w = pick([12.8, 16, 16]), d = pick([12.8, 16, 16]);
        const bx = cx + sx * (ih - w / 2), bz = cz + sz * (ih - d / 2);
        if (rng() < 0.14) { smallPlaza(cx + sx * ih / 2, cz + sz * ih / 2, ih - 0.5, ih - 0.5); continue; }
        const office = rng() < 0.22;
        const btop = building({
          x: bx, z: bz, w, d, floors: office ? ri(3, 6) : ri(1, 4), style: office ? 'office' : 'stucco',
          color: office ? pick(OFFICE_TINT) : pick(PASTEL), storefront: rng() < 0.75, trim: rng() < 0.2 ? pick(DECO_TRIM) : '#f7f4ee',
        });
        if (rng() < 0.2 && btop > 9) billboardReqs.push([bx + sx * (w / 2 - 1.2), bz, btop, sx]);
      }
    }
  }

  // ---------- Carros estacionados nas ruas ----------
  for (let k = GJ0; k <= GJ1 + 1; k++) for (let s = GI0; s <= GI1; s++) {   // ruas ao longo de x
    const L0 = roadLine(k), a = roadLine(s) + 11, b = roadLine(s + 1) - 11;
    const pr = (k >= 0 && k <= N && s >= 0 && s < N) ? 0.07 : 0.018;
    for (let p = a; p <= b; p += 6.2) {
      if (rng() < pr) parkedSpots.push({ x: p, z: L0 + PARK_OFF, h: Math.PI / 2 });
      if (rng() < pr) parkedSpots.push({ x: p, z: L0 - PARK_OFF, h: -Math.PI / 2 });
    }
  }
  for (let k = GI0; k <= GI1 + 1; k++) for (let s = GJ0; s <= GJ1; s++) {   // ruas ao longo de z
    const L0 = roadLine(k), a = roadLine(s) + 11, b = roadLine(s + 1) - 11;
    const pr = (k >= 0 && k <= N && s >= 0 && s < N) ? 0.07 : 0.018;
    for (let p = a; p <= b; p += 6.2) {
      if (rng() < pr) parkedSpots.push({ x: L0 - PARK_OFF, z: p, h: 0 });
      if (rng() < pr && k <= GI1) parkedSpots.push({ x: L0 + PARK_OFF, z: p, h: Math.PI });
    }
  }

  // ---------- Praia ----------
  const umbrellaCols = [['#ff4f8b', '#ffffff'], ['#2bb3a8', '#ffffff'], ['#ffb347', '#ffffff'], ['#4f8bff', '#ffe14f']];
  const umbMats = umbrellaCols.map(([a, b]) => std({ map: TX.stripeTexture(a, b, 10), roughness: 0.8, side: THREE.DoubleSide }));
  for (let n = 0; n < 26; n++) {
    const ux = 162 + rng() * 26, uz = -140 + rng() * 280;
    if (Math.abs(uz - PIER.z) < 8) continue;
    batch.add(M.white, new THREE.CylinderGeometry(0.04, 0.04, 2.4, 6), ux, 1.2, uz);
    batch.add(pick(umbMats), new THREE.ConeGeometry(1.5, 0.6, 20, 1, true), ux, 2.35, uz);
    for (const o of [-0.7, 0.7]) {
      batch.add(M.white, boxGeo(0.6, 0.12, 1.8, ALL), ux + o, 0.35, uz + 1.6, 0, 0.15);
      batch.add(M.white, boxGeo(0.6, 0.5, 0.08, ALL), ux + o, 0.55, uz + 0.75, 0, -0.5);
    }
  }
  // posto de salva-vidas
  for (const lz of [-90, 95]) {
    const lx = 180;
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) batch.add(M.white, boxGeo(0.15, 2.4, 0.15, ALL), lx + a, 1.2, lz + b);
    batch.add(trimMat('#ff7fb0'), boxGeo(2.8, 0.2, 2.8, ALL), lx, 2.45, lz);
    batch.add(trimMat('#6fc3e8'), boxGeo(2.4, 1.7, 2.4, ALL), lx, 3.4, lz);
    batch.add(trimMat('#ffe14f'), new THREE.ConeGeometry(2.2, 1.0, 4), lx, 4.75, lz, Math.PI / 4);
    batch.add(M.white, boxGeo(1.8, 0.1, 3.0, ALL), lx - 2.2, 1.2, lz, 0, 0, -0.9);
    colliders.push({ x0: lx - 1.3, x1: lx + 1.3, z0: lz - 1.3, z1: lz + 1.3, y1: 5 });
    mapData.buildings.push({ x: lx, z: lz, w: 2.8, d: 2.8, h: 5 });
  }
  // vôlei
  {
    const vx = 172, vz = -40;
    for (const o of [-4.5, 4.5]) batch.add(M.white, new THREE.CylinderGeometry(0.06, 0.06, 2.5, 8), vx, 1.25, vz + o);
    batch.add(M.white, boxGeo(0.04, 0.8, 9, ALL), vx, 2.0, vz);
  }

  // ---------- Píer ----------
  {
    const { x0, x1, z, half, top } = PIER;
    const rampL = 10, ang = Math.atan2(top - 0.02, rampL);
    batch.add(M.wood, boxGeo(Math.hypot(rampL, top), 0.3, half * 2, ALL, { su: 4, sv: 4 }), x0 + rampL / 2, (top + 0.02) / 2 - 0.15, z, 0, 0, ang);
    batch.add(M.wood, boxGeo(x1 - x0 - rampL, 0.3, half * 2, ALL, { su: 4, sv: 4 }), (x0 + rampL + x1) / 2, top - 0.15, z);
    for (let px = x0 + rampL + 2; px < x1; px += 6) for (const o of [-half + 0.3, half - 0.3]) {
      batch.add(M.wood, new THREE.CylinderGeometry(0.2, 0.2, 5, 8), px, top - 2.6, z + o);
    }
    for (const o of [-half + 0.1, half - 0.1]) {
      batch.add(M.white, boxGeo(x1 - x0 - rampL, 0.1, 0.1, ALL), (x0 + rampL + x1) / 2, top + 1.0, z + o);
      batch.add(M.white, boxGeo(x1 - x0 - rampL, 0.06, 0.06, ALL), (x0 + rampL + x1) / 2, top + 0.55, z + o);
      for (let px = x0 + rampL; px <= x1; px += 3) batch.add(M.white, boxGeo(0.1, 1.0, 0.1, ALL), px, top + 0.5, z + o);
    }
    batch.add(M.white, boxGeo(0.1, 1, half * 2, ALL), x1, top + 0.5, z);
    for (let px = x0 + 20; px < x1; px += 18) {
      lamps.push({ x: px, z: z - half + 0.35, ry: -Math.PI / 2, y: top, small: true });
      lamps.push({ x: px + 9, z: z + half - 0.35, ry: Math.PI / 2, y: top, small: true });
    }
    // quiosque na ponta
    const kx = x1 - 8;
    building({ x: kx, z, w: 6.4, d: 6.4, floors: 0, style: 'stucco', color: '#cfe9e3', storefront: true, trim: '#ff7fb0', base: top });
  }

  // ---------- Mar ----------
  const waterNormal = TX.waterNormalTexture();
  waterNormal.repeat.set(1, 1);
  // Água v2: ondas Gerstner (deslocam e inclinam a superfície), normais analíticas, brilho do sol nas
  // ondinhas (normal map duplo), reflexo do céu com Fresnel, cor por profundidade, espuma na crista e na beira.
  const waterMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.035, metalness: 0.0, normalMap: waterNormal, normalScale: new THREE.Vector2(0.32, 0.32), envMapIntensity: 1.35, transparent: true });
  const waterUniforms = { uTime: { value: 0 }, uShore: { value: SHORE_X }, uNight: { value: 0 } };
  const GERSTNER = `
    uniform float uTime, uShore;
    varying vec3 vWPos; varying float vCrest;
    vec3 gw(vec2 p, vec2 dir, float steep, float wl, inout vec3 T, inout vec3 B) {
      float k = 6.28318 / wl, c = sqrt(9.8 / k); vec2 d = normalize(dir);
      float f = k * (dot(d, p) - c * uTime), a = steep / k, s = sin(f), co = cos(f);
      T += vec3(-d.x * d.x * steep * s, d.x * steep * co, -d.x * d.y * steep * s);
      B += vec3(-d.x * d.y * steep * s, d.y * steep * co, -d.y * d.y * steep * s);
      return vec3(d.x * a * co, a * s, d.y * a * co);
    }`;
  waterMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, waterUniforms);
    sh.vertexShader = GERSTNER + '\n' + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vec3 gwp = (modelMatrix * vec4(position, 1.0)).xyz;
        float gdsh = gwp.x - uShore;
        float gfade = smoothstep(0.0, 70.0, gdsh);
        vec3 gT = vec3(1.0, 0.0, 0.0), gB = vec3(0.0, 0.0, 1.0), gD = vec3(0.0);
        gD += gw(gwp.xz, vec2(-1.0, 0.25), 0.036 * gfade, 64.0, gT, gB);    // ~0,37 m
        gD += gw(gwp.xz, vec2(-0.8, -0.55), 0.042 * gfade, 33.0, gT, gB);   // ~0,22 m
        gD += gw(gwp.xz, vec2(-0.55, 0.9), 0.040 * gfade, 19.0, gT, gB);    // ~0,12 m
        gD += gw(gwp.xz, vec2(-1.0, -0.12), 0.035 * (0.4 + 0.6 * gfade), 9.0, gT, gB);
        objectNormal = normalize(cross(gB, gT));`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed += gD;
        transformed.y += 0.09 * sin(gdsh * 0.42 - uTime * 1.7) * (1.0 - smoothstep(0.0, 30.0, gdsh));
        vCrest = gD.y;
        vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    sh.fragmentShader = 'uniform float uTime, uShore, uNight;\nvarying vec3 vWPos;\nvarying float vCrest;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float dsh = vWPos.x - uShore;
        vec3 shallow = vec3(0.13, 0.52, 0.50), mid = vec3(0.016, 0.22, 0.30), deep = vec3(0.004, 0.045, 0.085);
        vec3 wc = mix(shallow, mid, smoothstep(0.0, 22.0, dsh));
        wc = mix(wc, deep, smoothstep(12.0, 110.0, dsh));
        // luz atravessando a crista da onda (verde-azulado mais claro)
        wc += vec3(0.0, 0.07, 0.06) * smoothstep(0.08, 0.4, vCrest) * smoothstep(20.0, 80.0, dsh) * (1.0 - uNight * 0.8);
        vec3 fn = texture2D(normalMap, vNormalMapUv * 1.7 + vec2(uTime * 0.02, -uTime * 0.013)).xyz;
        float foamTex = smoothstep(0.42, 0.75, fn.x * 0.6 + fn.y * 0.4);
        float band = smoothstep(0.82, 1.0, sin(dsh * 0.42 - uTime * 1.7) * 0.5 + 0.5) * (1.0 - smoothstep(2.0, 24.0, dsh));
        float edge = 1.0 - smoothstep(0.0, 2.2, dsh);
        float crest = smoothstep(0.42, 0.62, vCrest) * smoothstep(20.0, 60.0, dsh);
        float foam = clamp(band * 0.75 + edge + crest * foamTex * 0.8, 0.0, 1.0);
        wc = mix(wc, vec3(0.93, 0.96, 0.96), foam * (1.0 - uNight * 0.6));
        diffuseColor.rgb = wc;
        diffuseColor.a = mix(0.45, 1.0, smoothstep(0.0, 16.0, dsh)) + foam * 0.5;`)
      .replace('#include <normal_fragment_maps>', `
        float camD = length(vWPos - cameraPosition);
        float nsc = mix(1.0, 0.18, smoothstep(15.0, 260.0, camD));   // menos detalhe longe (evita chiado)
        vec2 wuvA = vNormalMapUv + vec2(uTime * 0.012, uTime * 0.007);
        vec2 wuvB = vNormalMapUv * 2.3 + vec2(-uTime * 0.009, uTime * 0.013);
        vec3 nA = texture2D(normalMap, wuvA).xyz * 2.0 - 1.0;
        vec3 nB = texture2D(normalMap, wuvB).xyz * 2.0 - 1.0;
        vec3 mapN = normalize(vec3(nA.xy + nB.xy, nA.z * nB.z));
        mapN.xy *= normalScale * nsc;
        normal = normalize(tbn * mapN);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.6, foam);`);
  };
  const nearGeo = new THREE.PlaneGeometry(560, 1700, 140, 340).rotateX(-Math.PI / 2);
  { const p = nearGeo.attributes.position, uv = nearGeo.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 24, -p.getZ(i) / 24); }
  const nearWater = new THREE.Mesh(nearGeo, waterMat);
  nearWater.position.set(190 + 280, WATER_Y, 0);
  nearWater.receiveShadow = true; nearWater.renderOrder = 1;
  root.add(nearWater);
  const farGeo = merge([
    transformed(boxGeo(5440, 0, 8000, ['py'], { su: 24, sv: 24 }), 750 + 2720, 0, 0),
    transformed(boxGeo(560, 0, 3150, ['py'], { su: 24, sv: 24 }), 470, 0, 850 + 1575),
    transformed(boxGeo(560, 0, 3150, ['py'], { su: 24, sv: 24 }), 470, 0, -850 - 1575),
  ]);
  const water = new THREE.Mesh(farGeo, waterMat);
  water.position.y = WATER_Y;
  root.add(water);
  timeFns.push((L) => { waterUniforms.uNight.value = L; });
  updaters.push((dt, t) => { waterUniforms.uTime.value = t; });


  // ---------- Outdoors ----------
  const adMats = [0, 1, 2, 3, 4, 5].map((i) => { const t = TX.billboardTexture(i); const m = std({ map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.6 }); timeFns.push((L) => { m.emissiveIntensity = Math.max(0, L - 0.2) * 0.9; }); return m; });
  let adN = 0;
  function billboard(x, z, top, sx) {
    const m = adMats[adN++ % adMats.length];
    batch.add(m, boxGeo(0.25, 4, 8, [sx > 0 ? 'px' : 'nx'], { su: 8, sv: 4 }), x + sx * 0.14, top + 3.6, z);
    batch.add(M.darkMetal, boxGeo(0.25, 4.3, 8.3, ALL), x, top + 3.6, z);
    for (const o of [-2.8, 2.8]) batch.add(M.darkMetal, boxGeo(0.18, 1.6, 0.18, ALL), x, top + 0.8, z + o);
    batch.add(M.darkMetal, boxGeo(0.12, 0.12, 8, ALL), x + sx * 0.6, top + 5.9, z);
  }
  for (const b of billboardReqs) billboard(...b);

  // ---------- Canteiros centrais com palmeiras ----------
  for (const m of MEDIANS) {
    const len = m.b - m.a, mid = (m.a + m.b) / 2;
    const [mx, mz, wx, wz] = m.axis === 'x' ? [mid, m.c, len, 1.8] : [m.c, mid, 1.8, len];
    batch.add(M.curb, boxGeo(wx, CURB, wz, SIDES, { su: 2, sv: 2 }), mx, CURB / 2, mz);
    batch.add(M.grass, boxGeo(wx, CURB, wz, ['py'], { su: 4, sv: 4 }), mx, CURB / 2 + 0.005, mz);
    for (let t = m.a + 4; t < m.b - 2; t += 9) {
      const [px, pz] = m.axis === 'x' ? [t, m.c] : [m.c, t];
      palms.push({ x: px, z: pz, v: ri(0, 2), ry: rng() * 6.28, s: 0.95 + rng() * 0.2 });
    }
  }

  // ---------- Semáforos (centro da cidade) ----------
  const sigItems = [], lensItems = { x: [[], [], []], z: [[], [], []] };
  for (let k = 0; k <= N; k++) for (let l = 0; l <= N; l++) {
    const X = roadLine(k), Z = roadLine(l);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const pk = k - dx, pl = l - dz;
      if (pk < GI0 || pk > GI1 + 1 || pl < GJ0 || pl > GJ1 + 1) continue;
      const rxv = -dz, rzv = dx, px = X - dx * 7.6 + rxv * 7.6, pz = Z - dz * 7.6 + rzv * 7.6;
      if (heightAt(px, pz) < CURB - 0.01) continue;
      const ry = Math.atan2(-dx, -dz), c = Math.cos(ry), sn = Math.sin(ry);
      sigItems.push({ x: px, y: CURB, z: pz, ry });
      circles.push({ x: px, z: pz, r: 0.2 });
      const loc = (ox, oy, oz) => ({ x: px + ox * c + oz * sn, y: CURB + oy, z: pz - ox * sn + oz * c, ry });
      [0.34, 0, -0.34].forEach((dy, ci) => lensItems[dx ? 'x' : 'z'][ci].push(loc(-5.0, 5.3 + dy, 0.17)));
    }
  }
  {
    const geo = merge([
      transformed(new THREE.CylinderGeometry(0.11, 0.15, 6.1, 10), 0, 3.05, 0),
      transformed(boxGeo(5.3, 0.13, 0.13, ALL), -2.6, 5.95, 0),
      transformed(boxGeo(0.42, 1.12, 0.3, ALL), -5.0, 5.3, 0),
      transformed(boxGeo(0.62, 1.3, 0.04, ALL), -5.0, 5.3, -0.17),
      transformed(boxGeo(0.3, 0.45, 0.22, ALL), 0.0, 2.6, 0.15),
    ]);
    instanced(geo, M.darkMetal, sigItems, root);
    const lens = new THREE.CircleGeometry(0.12, 14);
    const cols = ['#ff2a1a', '#ffb31a', '#2aff6a'];
    const sigMats = { x: [], z: [] };
    for (const ax of ['x', 'z']) for (let ci = 0; ci < 3; ci++) {
      const m = new THREE.MeshBasicMaterial({ color: cols[ci] });
      sigMats[ax].push(m);
      instanced(lens, m, lensItems[ax][ci], root, { cast: false, receive: false });
    }
    const state = { x: 'green', z: 'red' };
    updaters.push((dt, t) => {
      const T = t % 36;
      state.x = T < 14 ? 'green' : T < 17 ? 'yellow' : 'red';
      state.z = T >= 18 && T < 32 ? 'green' : T >= 32 && T < 35 ? 'yellow' : 'red';
      for (const ax of ['x', 'z']) ['red', 'yellow', 'green'].forEach((st, ci) => sigMats[ax][ci].color.set(cols[ci]).multiplyScalar(state[ax] === st ? 2.6 : 0.08));
    });
    signalState = (ax) => state[ax];
  }

  // ---------- Ponte para a ilha (causeway) ----------
  {
    const { z, half, x0, x1, top, upEnd, downStart } = BRIDGE;
    for (const [ax, ay, bx, by] of [[x0, 0, upEnd, top], [upEnd, top, downStart, top], [downStart, top, x1, ISLAND.y]]) {
      const L = Math.hypot(bx - ax, by - ay), ang = Math.atan2(by - ay, bx - ax), mx = (ax + bx) / 2, my = (ay + by) / 2;
      batch.add(M.concrete, boxGeo(L, 1.1, half * 2, ALL, { su: 4, sv: 4 }), mx, my - 0.56, z, 0, 0, ang);
      batch.add(M.asphalt, boxGeo(L, 0, half * 2 - 0.8, ['py'], { su: 8, sv: 8 }), mx, my + 0.004, z, 0, 0, ang);
      for (const o of [-0.16, 0.16]) batch.add(M.lineY, boxGeo(L, 0, 0.12, ['py']), mx, my + 0.02, z + o, 0, 0, ang);
      for (const o of [-(half - 1.3), half - 1.3, -4, 4]) batch.add(M.lineW, boxGeo(L, 0, 0.14, ['py']), mx, my + 0.02, z + o, 0, 0, ang);
      for (const sd of [-1, 1]) batch.add(M.concrete, boxGeo(L, 0.95, 0.4, ALL, { su: 3, sv: 3 }), mx, my + 0.46, z + sd * (half - 0.2), 0, 0, ang);
    }
    for (let px = x0 + 22; px < x1 - 6; px += 22) {
      const y = bridgeY(px), bot = px < SHORE_X ? 0 : -6;
      if (y < 1.8) continue;
      const h = y - 1.1 - bot;
      for (const o of [-half + 2.4, half - 2.4]) batch.add(M.concrete, new THREE.CylinderGeometry(0.8, 0.9, h, 14), px, bot + h / 2, z + o);
      batch.add(M.concrete, boxGeo(2.2, 1.0, half * 2 - 1.5, ALL), px, y - 1.55, z);
    }
    for (let px = x0 + 14; px < x1 - 4; px += 28) for (const sd of [-1, 1]) lamps.push({ x: px, z: z + sd * (half - 0.45), ry: sd > 0 ? Math.PI / 2 : -Math.PI / 2, y: bridgeY(px) + 0.95 });
    for (const sd of [-1, 1]) colliders.push({ x0: x0 + 4, x1, z0: z + sd * half - 0.25, z1: z + sd * half + 0.25, y1: 30, noCam: true });
    mapData.bridge = { x0, x1, z, half };
  }

  // ---------- Ilha de Miami (chão, anel viário, quarteirões novos, obra) ----------
  {
    const { x, z, r, y } = ISLAND;
    batch.add(M.sand, new THREE.CylinderGeometry(r + 16, r + 46, 3, 96), x, y - 1.6, z);
    batch.add(M.asphalt, (() => { const g = new THREE.CylinderGeometry(r - 10, r - 8, 0.4, 96); const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 8, p.getZ(i) / 8); return g; })(), x, y - 0.2, z);
    batch.add(M.grass, new THREE.CylinderGeometry(ISLAND.ring0 - 1, ISLAND.ring0 - 1, 0.02, 72), x, y + 0.004, z);
    for (const rr of [ISLAND.ring0, ISLAND.ring1]) {
      const ring = new THREE.RingGeometry(rr - 0.1, rr + 0.1, 128, 1).rotateX(-Math.PI / 2);
      batch.add(M.lineW, ring, x, y + 0.012, z);
    }
    // calçadão da orla da ilha com palmeiras e postes
    for (let a = 0; a < 360; a += 5) {
      const ar = a * Math.PI / 180, rr = r - 16, px = x + Math.cos(ar) * rr, pz = z + Math.sin(ar) * rr;
      if (Math.abs(pz - z) < 12 && px < x) continue;
      palms.push({ x: px, z: pz, v: ri(0, 2), ry: rng() * 6.28, s: 1 + rng() * 0.3 });
      if (a % 15 === 0) lamps.push({ x: x + Math.cos(ar) * (r - 20), z: z + Math.sin(ar) * (r - 20), ry: Math.PI - ar, y });
    }
    // quarteirões novos (torres e prédios) em volta do distrito escaneado
    const base = y + CURB;
    for (const key of ISLAND_BLOCKS) {
      const [a, b] = key.split(',').map(Number);
      const bx0 = x + a * P + R / 2, bz0 = z + b * P + R / 2, B = P - R, cx = bx0 + B / 2, cz = bz0 + B / 2, ih = (B - SW * 2) / 2;
      mapData.blocks.push({ x0: bx0, x1: bx0 + B, z0: bz0, z1: bz0 + B, type: 'island' });
      batch.add(M.sidewalk, boxGeo(B, CURB, B, ['py'], { su: 6, sv: 6 }), cx, y + CURB / 2, cz);
      batch.add(M.curb, boxGeo(B, CURB, B, SIDES, { su: 2, sv: 2 }), cx, y + CURB / 2, cz);
      for (const t of [0.27, 0.73]) {
        lamps.push({ x: bx0 + t * B, z: bz0 + 0.55, ry: Math.PI / 2, y: base }, { x: bx0 + t * B, z: bz0 + B - 0.55, ry: -Math.PI / 2, y: base });
        lamps.push({ x: bx0 + 0.55, z: bz0 + t * B, ry: Math.PI, y: base }, { x: bx0 + B - 0.55, z: bz0 + t * B, ry: 0, y: base });
      }
      for (const t of [0.1, 0.5, 0.9]) for (const [px, pz] of [[bx0 + t * B, bz0 + 1.2], [bx0 + t * B, bz0 + B - 1.2]]) if (rng() < 0.7) palms.push({ x: px, z: pz, v: ri(0, 2), ry: rng() * 6.28, s: 0.9 + rng() * 0.3 });
      if (key === ISLAND_SITE) { constructionSite(cx, cz, base, ih, 'OBRA ILHA'); continue; }
      const d = Math.hypot(cx - x, cz - z);
      if (d < 250 && rng() < 0.7) tower({ x: cx, z: cz, w: pick([19.2, 22.4]), d: pick([19.2, 22.4]), floors: ri(12, 26), base });
      else for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const w = pick([12.8, 16]), dd = pick([12.8, 16]);
        building({ x: cx + sx * (ih - w / 2), z: cz + sz * (ih - dd / 2), w, d: dd, floors: ri(2, 6), style: rng() < 0.7 ? 'stucco' : 'office', color: pick(PASTEL), storefront: rng() < 0.7, trim: rng() < 0.3 ? pick(DECO_TRIM) : '#f7f4ee', base });
      }
    }
    // torres novas no lugar de duas torres que vieram defeituosas no escaneamento
    const c = Math.cos(ISLAND.rot), sn = Math.sin(ISLAND.rot);
    for (const [lx, lz, w, fl] of [[10, 97, 25.6, 36], [103, -17, 22.4, 30]]) {
      tower({ x: x + lx * c + lz * sn, z: z - lx * sn + lz * c, w, d: w, floors: fl, base: y });
    }
    circles.push({ x, z, r: ISLAND.block });
    mapData.island = { x, z, r };
  }

  // ---------- Pedreira / depósito de materiais ----------
  {
    const { x0, x1, z0, z1 } = YARD, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    batch.add(M.dirt, boxGeo(x1 - x0, 0, z1 - z0, ['py'], { su: 10, sv: 10 }), cx, 0.01, cz);
    batch.add(M.asphalt, boxGeo(14, 0, 12, ['py'], { su: 8, sv: 8 }), x1 - 5, 0.012, -28);
    // cerca de tela com portão
    const fence = (ax, az, bx, bz) => {
      const L = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bz - az, bx - ax);
      batch.add(M.fence, boxGeo(L, 2.2, 0.05, ['pz', 'nz'], { su: 2.2, sv: 2.2 }), (ax + bx) / 2, 1.1, (az + bz) / 2, -ang);
      for (let t = 0; t <= L; t += 3) batch.add(M.darkMetal, new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6), ax + Math.cos(ang) * t, 1.2, az + Math.sin(ang) * t);
    };
    fence(x0, z0, x1, z0); fence(x0, z1, x1, z1); fence(x0, z0, x0, z1);
    fence(x1, z0, x1, -35); fence(x1, -21, x1, z1);
    for (const sd of [-1, 1]) colliders.push({ x0: x0 - 0.3, x1: x1 + 0.3, z0: (sd < 0 ? z0 : z1) - 0.3, z1: (sd < 0 ? z0 : z1) + 0.3, y1: 3, noCam: true });
    colliders.push({ x0: x0 - 0.3, x1: x0 + 0.3, z0, z1, y1: 3, noCam: true });
    colliders.push({ x0: x1 - 0.3, x1: x1 + 0.3, z0, z1: -35, y1: 3, noCam: true }, { x0: x1 - 0.3, x1: x1 + 0.3, z0: -21, z1, y1: 3, noCam: true });
    // escritório (contêineres), placa e postes
    for (const [ox, oz, col] of [[-393, 24, '#e08a1e'], [-393, 27.2, '#2c6fa8'], [-386.5, 25.6, '#2c8c5a']]) {
      batch.add(trimMat(col), boxGeo(6, 2.6, 2.4, ALL), ox, 1.3, oz);
      colliders.push({ x0: ox - 3.1, x1: ox + 3.1, z0: oz - 1.3, z1: oz + 1.3, y1: 2.8 });
    }
    batch.add(trimMat('#e08a1e'), boxGeo(6, 2.6, 2.4, ALL), -393, 3.95, 25.6);
    const signTex = TX.textCanvasTexture([['PEDREIRA', 'bold 70px Anton, Impact, sans-serif'], ['PORTO PALMEIRA · AREIA · PEDRA · TERRA', 'bold 26px Inter, Arial, sans-serif']], { w: 512, h: 192, bg: '#f2c14e', fg: '#1a1a1a' });
    const signMat = std({ map: signTex, roughness: 0.6 });
    batch.add(signMat, boxGeo(0.2, 2.2, 6.6, ['px'], { su: 6.6, sv: 2.2 }), x1 + 0.3, 4.2, -42);
    for (const o of [-2.8, 2.8]) batch.add(M.darkMetal, boxGeo(0.15, 5.3, 0.15, ALL), x1 + 0.2, 2.65, -42 + o);
    for (const [lx, lz] of [[-400, -6], [-400, -52], [-450, 22], [-450, -88], [-380, -60]]) lamps.push({ x: lx, z: lz, ry: 0, y: 0 });
    mapData.yard = { x0, x1, z0, z1 };
  }

  // ---------- Praia: bar de palha, capim de duna, pranchas, barcos ----------
  {
    const bx = 170, bz = 70;
    batch.add(M.wood, new THREE.CylinderGeometry(2.6, 2.6, 1.1, 6), bx, 0.57, bz);
    batch.add(M.white, new THREE.CylinderGeometry(2.8, 2.8, 0.08, 6), bx, 1.14, bz);
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; batch.add(M.wood, new THREE.CylinderGeometry(0.1, 0.12, 3.4, 6), bx + Math.cos(a) * 3.3, 1.7, bz + Math.sin(a) * 3.3); }
    batch.add(M.straw, new THREE.ConeGeometry(4.6, 2.3, 10), bx, 4.4, bz);
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2 + 0.2; batch.add(M.darkMetal, new THREE.CylinderGeometry(0.22, 0.18, 0.75, 10), bx + Math.cos(a) * 3.4, 0.4, bz + Math.sin(a) * 3.4); }
    circles.push({ x: bx, z: bz, r: 3.0 });
    mapData.buildings.push({ x: bx, z: bz, w: 5, d: 5, h: 5 });
    const boardMats = ['#ff4f8b', '#35b7ff', '#ffe14f', '#2bb3a8', '#ffffff'].map((c) => std({ color: c, roughness: 0.35 }));
    const board = new THREE.CapsuleGeometry(0.27, 1.6, 4, 12);
    for (const [px, pz, n] of [[bx - 3.6, bz + 2, 3], [180 - 2, -90 + 2, 2], [180 - 2, 95 + 2, 2]]) for (let k = 0; k < n; k++) batch.add(pick(boardMats), board, px, 1.05, pz + k * 0.7, 0, 0.25, 0, 1, 1, 0.14);
    const towelMats = ['#ff7fb0', '#35b7ff', '#ffe14f', '#2bb3a8', '#f5a65b'].map((c) => std({ map: TX.stripeTexture(c, '#ffffff', 6), roughness: 0.9 }));
    for (let n = 0; n < 30; n++) { const tx = 160 + rng() * 30, tz = -140 + rng() * 280; if (Math.abs(tz - PIER.z) < 8 || Math.abs(tz - bz) < 6) continue; batch.add(pick(towelMats), boxGeo(1.0, 0.01, 1.9, ['py'], { su: 1, sv: 1.9 }), tx, 0.035, tz, rng() * 0.6 - 0.3); }
    // capim nas dunas
    const tuftTex = TX.grassTuftTexture();
    const tuftMat = std({ map: tuftTex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1 });
    const tuft = merge([transformed(new THREE.PlaneGeometry(1.2, 0.9), 0, 0.45, 0), transformed(new THREE.PlaneGeometry(1.2, 0.9), 0, 0.45, 0, 0, Math.PI / 2, 0)]);
    const tufts = [];
    for (let n = 0; n < 420; n++) { const tx = PROM_X1 + 0.6 + rng() * 7, tz = EXT.z0 + rng() * (EXT.z1 - EXT.z0); if (Math.abs(tz - BRIDGE.z) < 9 || Math.abs(tz - PIER.z) < 5) continue; tufts.push({ x: tx, y: 0.02, z: tz, ry: rng() * 3, s: 0.7 + rng() * 0.7 }); }
    instanced(tuft, tuftMat, tufts, root, { cast: false });
    // barcos ancorados
    const hullShape = new THREE.Shape([[-6, -1.8], [3.6, -1.8], [6.2, 0], [3.6, 1.8], [-6, 1.8]].map(([a, b]) => new THREE.Vector2(a, b)));
    const hull = new THREE.ExtrudeGeometry(hullShape, { depth: 1.7, bevelEnabled: true, bevelThickness: 0.15, bevelSize: 0.15, bevelSegments: 2 });
    hull.rotateX(Math.PI / 2); hull.translate(0, 1.7, 0);
    const hullMat = std({ color: '#f7f7f4', roughness: 0.35 }), stripeMat = std({ color: '#1d3d6e', roughness: 0.4 }), winMat = std({ color: '#10161c', roughness: 0.05, metalness: 0.3 });
    const boats = [];
    for (const [px, pz, ry] of [[262, -60, 0.4], [300, 120, -0.6], [345, -10, 1.2], [280, -290, 2.4], [420, 70, 0.1], [360, 210, -1.9]]) {
      const g = new THREE.Group();
      const add = (geo, m, x = 0, yy = 0, zz = 0) => { const me = new THREE.Mesh(geo, m); me.position.set(x, yy, zz); me.castShadow = true; me.receiveShadow = true; g.add(me); };
      add(hull, hullMat);
      add(boxGeo(10.5, 0.25, 3.7, ALL), stripeMat, -0.3, 1.2, 0);
      add(boxGeo(5, 1.5, 2.7, ALL), hullMat, -1.2, 2.45, 0);
      add(boxGeo(5.06, 0.55, 2.76, ALL), winMat, -1.2, 2.6, 0);
      add(boxGeo(2.4, 0.9, 2.4, ALL), hullMat, -1.8, 3.6, 0);
      g.position.set(px, WATER_Y - 0.7, pz); g.rotation.y = ry;
      root.add(g); boats.push({ g, ph: rng() * 6.28, y: WATER_Y - 0.7 });
    }
    updaters.push((dt, t) => { for (const b of boats) { b.g.position.y = b.y + Math.sin(t * 0.9 + b.ph) * 0.12; b.g.rotation.z = Math.sin(t * 0.7 + b.ph) * 0.035; b.g.rotation.x = Math.sin(t * 0.55 + b.ph * 2) * 0.02; } });
  }


  // ---------- Rodoviária ----------
  function busTerminal(x0, x1, z0, z1) {
    const ix0 = x0 + SW, ix1 = x1 - SW, iz0 = z0 + SW, iz1 = z1 - SW;
    batch.add(M.asphalt, boxGeo(ix1 - ix0, 0.02, iz1 - iz0, ['py'], { su: 8, sv: 8 }), (ix0 + ix1) / 2, CURB + 0.01, (iz0 + iz1) / 2);
    mapData.lots.push({ x: (ix0 + ix1) / 2, z: (iz0 + iz1) / 2, w: ix1 - ix0, d: iz1 - iz0 });
    for (const dz of [-346, -322]) batch.add(M.concrete, boxGeo(SW + 0.2, 0.03, 8, ['py'], { su: 3, sv: 3 }), x1 - SW / 2, CURB + 0.016, dz);
    // vagas (linhas) e faixas amarelas de embarque
    for (const bx of [-40, -52, -64]) batch.add(M.lineW, quad, bx, CURB + 0.03, -334, 0, 0, 0, 0.15, 1, 18);
    for (const bx of [-46, -58]) batch.add(M.lineY, quad, bx - 4.2, CURB + 0.03, -334, 0, 0, 0, 0.3, 1, 16);
    // prédio do terminal
    building({ x: ix0 + 5.2, z: (iz0 + iz1) / 2, w: 9.6, d: 32, floors: 1, style: 'office', color: '#f3e9da', storefront: true, trim: '#2c6fa8' });
    // cobertura das plataformas
    const blue = trimMat('#2c6fa8'), steel = M.metal;
    batch.add(blue, boxGeo(27, 0.35, 34, ALL), -50.5, CURB + 5.4, (iz0 + iz1) / 2);
    batch.add(M.white, boxGeo(26.6, 0.02, 33.6, ['ny']), -50.5, CURB + 5.21, (iz0 + iz1) / 2);
    for (const cxp of [-63.5, -52, -40]) for (const czp of [-339, -329]) {
      batch.add(steel, new THREE.CylinderGeometry(0.18, 0.22, 5.3, 10), cxp, CURB + 2.65, czp);
      circles.push({ x: cxp, z: czp, r: 0.3 });
    }
    const sign = TX.textCanvasTexture([['RODOVIÁRIA', 'bold 96px Anton, Impact, sans-serif'], ['PORTO PALMEIRA · SERRA AZUL · VALE DOURADO', 'bold 30px Inter, Arial, sans-serif']], { w: 1024, h: 256, bg: '#2c6fa8', fg: '#ffffff', accent: '#f2c14e' });
    const sm = std({ map: sign, emissiveMap: sign, emissive: '#ffffff', emissiveIntensity: 0.6, roughness: 0.5 });
    batch.add(sm, boxGeo(0.2, 2.4, 9.6, ['px'], { su: 9.6, sv: 2.4 }), -37.0, CURB + 6.8, -334);
    batch.add(M.darkMetal, boxGeo(0.25, 2.6, 9.8, ALL), -37.2, CURB + 6.8, -334);
    const board = TX.textCanvasTexture([['PARTIDAS', 'bold 54px Anton, Impact, sans-serif'], ['SERRA AZUL  ·  PLATAFORMA 1', 'bold 34px Inter, Arial'], ['VALE DOURADO  ·  PLATAFORMA 2', 'bold 34px Inter, Arial']], { w: 512, h: 256, bg: '#101418', fg: '#ffd34f' });
    const bm = std({ map: board, emissiveMap: board, emissive: '#ffffff', emissiveIntensity: 0.9 });
    batch.add(bm, boxGeo(0.1, 1.4, 2.8, ['px'], { su: 2.8, sv: 1.4 }), -63.2, CURB + 3.6, -334);
    for (const bz of [-350, -342, -326, -318]) addBench(-62.5, bz, -Math.PI / 2);
    for (const [lx, lz] of [[-37.5, -352], [-37.5, -316]]) lamps.push({ x: lx, z: lz, ry: 0 });
    mapData.buildings.push({ x: -50.5, z: (iz0 + iz1) / 2, w: 27, d: 34, h: 6 });
  }

  // ---------- Rodovia (estilo interestadual) ----------
  function highway(za, zb, towardName, cityName) {
    const L = Math.abs(zb - za), zc = (za + zb) / 2, x = HW.x, dirFar = Math.sign(zb - za);
    const zmin = Math.min(za, zb), zmax = Math.max(za, zb);
    batch.add(M.asphalt, boxGeo(HW.half * 2, 0, L, ['py'], { su: 8, sv: 8 }), x, 0.004, zc);
    for (const sd of [-1, 1]) {
      batch.add(M.lineW, boxGeo(0.18, 0, L, ['py']), x + sd * (HW.half - 2), 0.014, zc);
      batch.add(M.lineY, boxGeo(0.15, 0, L, ['py']), x + sd * (HW.med + 0.6), 0.014, zc);
      for (const off of [6.3, 9.9]) for (let z = zmin + 4; z < zmax - 4; z += 12) batch.add(M.lineW, quad, x + sd * off, 0.014, z, 0, 0, 0, 0.15, 1, 3.2);
      // acostamento mais escuro e guard-rail
      batch.add(M.metal, boxGeo(0.08, 0.32, L, ALL), x + sd * (HW.half - 0.3), 0.62, zc);
      for (let z = zmin + 2; z < zmax; z += 6) batch.add(M.darkMetal, boxGeo(0.1, 0.7, 0.1, ALL), x + sd * (HW.half - 0.25), 0.35, z);
      colliders.push({ x0: x + sd * (HW.half - 0.3) - 0.2, x1: x + sd * (HW.half - 0.3) + 0.2, z0: zmin, z1: zmax, y1: 1.2, noCam: true });
    }
    // mureta central de concreto (tipo New Jersey)
    batch.add(M.concrete, boxGeo(0.95, 0.35, L, ALL, { su: 3, sv: 3 }), x, 0.175, zc);
    batch.add(M.concrete, boxGeo(0.45, 0.65, L, ALL, { su: 3, sv: 3 }), x, 0.68, zc);
    colliders.push({ x0: x - 0.5, x1: x + 0.5, z0: zmin + 4, z1: zmax - 4, y1: 1.1, noCam: true });
    // postes duplos na mureta
    for (let z = zmin + 30; z < zmax; z += 64) { lamps.push({ x: x + 0.3, z, ry: 0, y: 0.9 }, { x: x - 0.3, z, ry: Math.PI, y: 0.9 }); }
    // pórticos com placas verdes
    for (let d = 300; d < L - 100; d += 650) {
      const z = za + dirFar * d;
      for (const sd of [-1, 1]) batch.add(M.darkMetal, boxGeo(0.4, 7.4, 0.4, ALL), x + sd * (HW.half + 0.6), 3.7, z);
      batch.add(M.darkMetal, boxGeo(HW.half * 2 + 1.6, 0.4, 0.4, ALL), x, 7.2, z);
      const toFar = (L - d) / 1000, toHome = d / 1000;
      const sideFar = dirFar < 0 ? 1 : -1;     // faixa de quem vai para a cidade afastada
      const mk = (txt, km) => { const t = TX.textCanvasTexture([[txt, 'bold 76px Inter, Arial, sans-serif'], [(km < 1 ? Math.round(km * 1000) + ' m' : km.toFixed(1).replace('.', ',') + ' km') + '   ↑', 'bold 64px Inter, Arial, sans-serif']], { w: 640, h: 256, bg: '#106b3a', fg: '#ffffff' }); return std({ map: t, roughness: 0.6 }); };
      const mFar = mk(cityName, toFar), mHome = mk(towardName, toHome);
      // placa para quem vai à cidade afastada (frente virada para quem vem de za)
      batch.add(mFar, boxGeo(8, 3.2, 0.1, [dirFar < 0 ? 'pz' : 'nz'], { su: 8, sv: 3.2 }), x + sideFar * 8, 6.6, z - dirFar * 0.3);
      batch.add(mHome, boxGeo(8, 3.2, 0.1, [dirFar < 0 ? 'nz' : 'pz'], { su: 8, sv: 3.2 }), x - sideFar * 8, 6.6, z + dirFar * 0.3);
      batch.add(M.darkMetal, boxGeo(HW.half * 2, 3.4, 0.2, ALL), x, 6.6, z);
    }
    // árvores e arbustos no campo ao lado
    for (let z = zmin + 10; z < zmax; z += 22) for (const sd of [-1, 1]) {
      if (rng() < 0.55) trees.push({ x: x + sd * (24 + rng() * 60), z: z + rng() * 10, s: 0.9 + rng() * 0.6, ry: rng() * 6, y: 0 });
      if (rng() < 0.35) bushes.push({ x: x + sd * (19 + rng() * 30), z: z + rng() * 10, s: 1 + rng() * 0.8 });
    }
    (mapData.highways = mapData.highways || []).push({ x, z0: zmin, z1: zmax, half: HW.half });
  }

  // ---------- Cidade afastada ----------
  function farCity(c) {
    const r = farRect(c);
    batch.add(M.asphalt, boxGeo(r.x1 - r.x0, 0, r.z1 - r.z0, ['py'], { su: 8, sv: 8 }), (r.x0 + r.x1) / 2, 0.003, (r.z0 + r.z1) / 2);
    (mapData.far = mapData.far || []).push({ ...r, name: c.name });
    for (let k = 0; k <= 4; k++) for (let b = 0; b < 4; b++) {
      const zA = farZLine(c, b), zB = farZLine(c, b + 1), za = Math.min(zA, zB) + R / 2 + 1, zb = Math.max(zA, zB) - R / 2 - 1;
      batch.add(M.lineY, quad, farLine(k), 0.012, (za + zb) / 2, 0, 0, 0, 0.14, 1, zb - za);
      const xa = farLine(b) + R / 2 + 1, xb = farLine(b + 1) - R / 2 - 1;
      batch.add(M.lineY, quad, (xa + xb) / 2, 0.012, farZLine(c, k), 0, 0, 0, xb - xa, 1, 0.14);
    }
    const stopA = c.dir < 0 ? 2 : 1;
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
      const bx0 = farLine(a) + R / 2, bx1 = farLine(a + 1) - R / 2;
      const zA = farZLine(c, b), zB = farZLine(c, b + 1), bz0 = Math.min(zA, zB) + R / 2, bz1 = Math.max(zA, zB) - R / 2;
      const cx = (bx0 + bx1) / 2, cz = (bz0 + bz1) / 2, B = bx1 - bx0, ih = (B - SW * 2) / 2;
      mapData.blocks.push({ x0: bx0, x1: bx1, z0: bz0, z1: bz1, type: 'far' });
      batch.add(M.sidewalk, boxGeo(B, CURB, B, ['py'], { su: 6, sv: 6 }), cx, CURB / 2, cz);
      batch.add(M.curb, boxGeo(B, CURB, B, SIDES, { su: 2, sv: 2 }), cx, CURB / 2, cz);
      for (const t of [0.3, 0.7]) { lamps.push({ x: bx0 + t * B, z: bz0 + 0.55, ry: Math.PI / 2 }, { x: bx0 + t * B, z: bz1 - 0.55, ry: -Math.PI / 2 }, { x: bx0 + 0.55, z: bz0 + t * B, ry: Math.PI }, { x: bx1 - 0.55, z: bz0 + t * B, ry: 0 }); }
      for (const t of [0.12, 0.5, 0.88]) if (rng() < 0.6) palms.push({ x: bx0 + t * B, z: bz0 + 1.2, v: ri(0, 2), ry: rng() * 6.28, s: 0.85 + rng() * 0.3 });
      if (a === stopA && b === 0) {   // quarteirão do ponto de ônibus: praça + abrigo
        smallPlaza(cx, cz, ih * 2 - 1, ih * 2 - 1);
        busShelter(c.stop.x + Math.sign(c.stop.x - HW.x) * 3.1, c.stop.z, c);
        continue;
      }
      const k = rng();
      if (k < 0.45) suburb(cx, cz, ih);
      else if (k < 0.82) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const w = pick([12.8, 16]), d = pick([12.8, 16]);
        building({ x: cx + sx * (ih - w / 2), z: cz + sz * (ih - d / 2), w, d, floors: ri(1, 4), style: rng() < 0.75 ? 'stucco' : 'office', color: pick(PASTEL), storefront: rng() < 0.7, trim: rng() < 0.25 ? pick(DECO_TRIM) : '#f7f4ee' });
      }
      else tower({ x: cx, z: cz, w: 19.2, d: 19.2, floors: ri(8, 14), crown: rng() < 0.5 });
    }
    // placa de boas-vindas na entrada
    const t = TX.textCanvasTexture([['BEM-VINDO A', 'bold 44px Inter, Arial'], [c.name, 'bold 92px Anton, Impact, sans-serif']], { w: 640, h: 256, bg: '#f3e9da', fg: '#1d3d6e', accent: '#2bb3a8' });
    const wz = c.edge - c.dir * 22;
    batch.add(std({ map: t, roughness: 0.7 }), boxGeo(7, 2.8, 0.15, [c.dir < 0 ? 'pz' : 'nz'], { su: 7, sv: 2.8 }), HW.x + 26, 3.2, wz);
    for (const o of [-3, 3]) batch.add(M.darkMetal, boxGeo(0.2, 3.2, 0.2, ALL), HW.x + 26 + o, 1.6, wz);
  }

  function busShelter(x, z, c) {
    const glassM = std({ color: '#b8d4e0', transparent: true, opacity: 0.3, roughness: 0.05, depthWrite: false });
    const side = Math.sign(x - HW.x);
    batch.add(trimMat('#2c6fa8'), boxGeo(2.2, 0.15, 5, ALL), x, CURB + 2.6, z);
    batch.add(glassM, boxGeo(0.05, 2.3, 5, ALL), x + side * 1.0, CURB + 1.3, z);
    for (const o of [-2.4, 2.4]) batch.add(M.metal, boxGeo(0.1, 2.6, 0.1, ALL), x + side * 1.0, CURB + 1.3, z + o);
    addBench(x + side * 0.4, z, side > 0 ? -Math.PI / 2 : Math.PI / 2);
    const t = TX.textCanvasTexture([['🚌 PONTO', 'bold 70px Inter, Arial'], ['PORTO PALMEIRA', 'bold 52px Inter, Arial']], { w: 512, h: 256, bg: '#ffffff', fg: '#1d3d6e', accent: '#2bb3a8' });
    batch.add(M.darkMetal, boxGeo(0.1, 3.2, 0.1, ALL), x - side * 1.1, CURB + 1.6, z + 3);
    batch.add(std({ map: t }), boxGeo(1.4, 0.7, 0.05, ['pz', 'nz'], { su: 1.4, sv: 0.7 }), x - side * 1.1, CURB + 2.9, z + 3);
    circles.push({ x: x + side * 1.0, z, r: 0.3 });
  }

  highway(EXT.z0, HW.north, 'PORTO PALMEIRA', FAR_CITIES[0].name);
  highway(EXT.z1, HW.south, 'PORTO PALMEIRA', FAR_CITIES[1].name);
  for (const c of FAR_CITIES) farCity(c);

  // ---------- Casas do pacote: as 100 mais perto do centro ficam abertas (com interior) ----------
  if (opts.houses) {
    const order = houseReqs.map((r, i) => [Math.hypot(r.lx - 40, r.lz - 40), i]).sort((a, b) => a[0] - b[0]);
    const openSet = new Set(order.slice(0, 100).map((o) => o[1]));
    houseReqs.forEach((r, i) => {
      const res = opts.houses.place(r.lx, r.lz, r.fx, r.fz, r.lot, rng, colliders, openSet.has(i), CURB);
      const it = res.item || { x: res.mesh.position.x, z: res.mesh.position.z };
      mapData.buildings.push({ x: it.x, z: it.z, w: 9, d: 9, h: 4, open: !!res.mesh });
    });
  }

  // ---------- Vegetação (instanciada) ----------
  const barkMat = std({ map: TX.barkTexture(), roughness: 0.95 });
  const frondMat = std({ map: TX.frondTexture(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.75 });
  const palmVariants = [0, 1, 2].map((v) => palmGeometry(v, TX.makeRng(300 + v)));
  for (let v = 0; v < 3; v++) {
    const items = palms.filter((p) => p.v === v).map((p) => ({ x: p.x, y: heightAt(p.x, p.z), z: p.z, ry: p.ry, s: p.s }));
    if (!items.length) continue;
    instanced(palmVariants[v].trunk, barkMat, items, root);
    instanced(palmVariants[v].fronds, frondMat, items, root, { receive: false });
  }
  for (const p of palms) circles.push({ x: p.x, z: p.z, r: 0.35 });

  const leafMat = std({ map: TX.leafBlobTexture(), roughness: 0.95, color: '#ffffff' });
  {
    const rr = TX.makeRng(9);
    const parts = [];
    for (let k = 0; k < 6; k++) {
      const g = new THREE.IcosahedronGeometry(1.5 + rr() * 0.8, 1);
      parts.push(transformed(g, (rr() - 0.5) * 2.4, 4.6 + rr() * 1.8, (rr() - 0.5) * 2.4));
    }
    const crown = merge(parts);
    const trunk = merge([transformed(new THREE.CylinderGeometry(0.18, 0.28, 4.6, 8), 0, 2.3, 0)]);
    const items = trees.map((t) => ({ x: t.x, y: t.y ?? heightAt(t.x, t.z), z: t.z, ry: t.ry, s: t.s }));
    instanced(trunk, barkMat, items, root);
    instanced(crown, leafMat, items, root);
    for (const t of trees) circles.push({ x: t.x, z: t.z, r: 0.35 * t.s });
    const bush = merge([transformed(new THREE.IcosahedronGeometry(0.9, 1), 0, 0.55, 0, 0, 0, 0, 1.2, 0.75, 1.2)]);
    instanced(bush, leafMat, bushes.map((b) => ({ x: b.x, y: heightAt(b.x, b.z), z: b.z, s: b.s, ry: b.x })), root);
  }

  // ---------- Postes de luz ----------
  const lampLensMat = new THREE.MeshStandardMaterial({ color: '#fff7e0', emissive: '#ffd59a', emissiveIntensity: 1 });
  timeFns.push((L) => { lampLensMat.emissiveIntensity = 0.15 + L * 6; });
  {
    const pole = merge([
      transformed(new THREE.CylinderGeometry(0.08, 0.13, 7, 8), 0, 3.5, 0),
      transformed(new THREE.CylinderGeometry(0.2, 0.24, 0.5, 8), 0, 0.25, 0),
      transformed(boxGeo(1.9, 0.1, 0.1, ALL), 0.95, 6.95, 0),
      transformed(boxGeo(0.8, 0.16, 0.38, ALL), 1.85, 6.9, 0),
    ]);
    const lens = merge([transformed(boxGeo(0.66, 0.02, 0.3, ['ny']), 1.85, 6.81, 0)]);
    const items = lamps.map((l) => ({ x: l.x, y: l.y ?? heightAt(l.x, l.z), z: l.z, ry: l.ry, s: l.small ? 0.65 : 1 }));
    instanced(pole, M.darkMetal, items, root);
    instanced(lens, lampLensMat, items, root, { cast: false });
    for (const l of lamps) circles.push({ x: l.x, z: l.z, r: 0.2 });
    for (const it of items) lampHeads.push(new THREE.Vector3(it.x + Math.cos(it.ry) * 1.85 * it.s, it.y + 6.7 * it.s, it.z - Math.sin(it.ry) * 1.85 * it.s));
    // poças de luz no chão (só à noite)
    const poolTex = TX.radialTexture('rgba(255,214,150,1)', 'rgba(255,214,150,0)');
    const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    const poolItems = lamps.map((l) => {
      const sc = l.small ? 0.65 : 1;
      const px = l.x + Math.cos(l.ry) * 1.85 * sc, pz = l.z - Math.sin(l.ry) * 1.85 * sc;
      return { x: px, y: (l.y ?? Math.max(heightAt(px, pz), heightAt(l.x, l.z))) + 0.03, z: pz, s: l.small ? 6 : 11 };
    });
    instanced(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), poolMat, poolItems, root, { cast: false, receive: false });
    timeFns.push((L) => { poolMat.opacity = Math.max(0, L - 0.35) * 0.75; });
  }

  // ---------- Morros distantes ----------
  {
    const hillMat = std({ color: '#4f6a48', roughness: 1, flatShading: true });
    hillMat.userData.noCast = true;
    const hr = TX.makeRng(77);
    for (let k = 0, made = 0; made < 26 && k < 400; k++) {
      const a = Math.PI * 0.5 + hr() * Math.PI, dist = 900 + hr() * 1900, rad = 320 + hr() * 380;
      if (Math.abs(Math.cos(a) * dist - HW.x) < rad + 260) continue;      // longe da rodovia e das cidades afastadas
      made++;
      const g = new THREE.ConeGeometry(rad, 50 + hr() * 90, 9, 3);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) if (pos.getY(i) < 40) { pos.setX(i, pos.getX(i) * (0.9 + hr() * 0.25)); pos.setZ(i, pos.getZ(i) * (0.9 + hr() * 0.25)); }
      batch.add(hillMat, g, Math.cos(a) * dist, 10, Math.sin(a) * dist, hr() * 6);
    }
  }

  // ---------- Chafariz ----------
  function fountain(cx, cz) {
    batch.add(M.pool, new THREE.CylinderGeometry(4.8, 4.8, 0.05, 40), cx, CURB + 0.6, cz);
    batch.add(M.pool, new THREE.CylinderGeometry(1.7, 1.7, 0.05, 24), cx, CURB + 2.9, cz);
    const n = 700, pos = new Float32Array(n * 3), vel = new Float32Array(n * 3), life = new Float32Array(n);
    const spawn = (i) => {
      const a = Math.random() * Math.PI * 2, jet = Math.random() < 0.55;
      pos[i * 3] = cx + (jet ? 0 : Math.cos(a) * 1.7); pos[i * 3 + 1] = CURB + (jet ? 3.8 : 2.95); pos[i * 3 + 2] = cz + (jet ? 0 : Math.sin(a) * 1.7);
      const sp = jet ? 1.1 + Math.random() * 0.6 : 0.9 + Math.random() * 0.4;
      vel[i * 3] = Math.cos(a) * sp; vel[i * 3 + 1] = jet ? 5.2 + Math.random() * 1.2 : 0.6; vel[i * 3 + 2] = Math.sin(a) * sp;
      life[i] = 0;
    };
    for (let i = 0; i < n; i++) { spawn(i); life[i] = Math.random() * 2; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: '#dff6ff', size: 0.11, transparent: true, opacity: 0.85, depthWrite: false });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    root.add(pts);
    updaters.push((dt) => {
      for (let i = 0; i < n; i++) {
        vel[i * 3 + 1] -= 9.8 * dt;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        life[i] += dt;
        if (pos[i * 3 + 1] < CURB + 0.62) spawn(i);
      }
      geo.attributes.position.needsUpdate = true;
    });
  }

  batch.build(root);
  if (opts.houses) opts.houses.build(root);

  return {
    root, colliders, circles, parkedSpots, mapData, timeFns, heightAt, isOutOfBounds, lampHeads,
    update(dt, t) { for (const u of updaters) u(dt, t); },
  };
}

// Palmeira: tronco curvo afunilado + folhas arqueadas (alpha-tested)
function palmGeometry(variant, r) {
  const H = 7.5 + variant * 1.6, lean = 0.8 + r() * 1.4;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(lean * 0.1, H * 0.33, 0),
    new THREE.Vector3(lean * 0.45, H * 0.7, 0), new THREE.Vector3(lean, H, 0),
  ]);
  const tube = new THREE.TubeGeometry(curve, 12, 0.19, 6, false);
  const pos = tube.attributes.position, uv = tube.attributes.uv;
  const c = new THREE.Vector3(), p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i);
    curve.getPointAt(u, c);
    p.fromBufferAttribute(pos, i).sub(c);
    const sc = 1.25 - u * 0.45 + Math.max(0, 1 - u * 10) * 0.7;
    p.multiplyScalar(sc).add(c);
    pos.setXYZ(i, p.x, p.y, p.z);
    uv.setXY(i, u * 16, uv.getY(i));
  }
  tube.computeVertexNormals();
  const top = curve.getPointAt(1);
  const trunkParts = [tube];
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * Math.PI * 2;
    trunkParts.push(transformed(new THREE.SphereGeometry(0.16, 5, 4), top.x + Math.cos(a) * 0.25, top.y - 0.25, top.z + Math.sin(a) * 0.25));
  }
  trunkParts.push(transformed(new THREE.SphereGeometry(0.32, 6, 4), top.x, top.y, top.z, 0, 0, 0, 1, 0.8, 1));
  const fronds = [];
  const n = 10;
  for (let k = 0; k < n; k++) {
    const len = 3.6 + r() * 1.4;
    const g = new THREE.PlaneGeometry(len, 1.25, 7, 2);
    g.translate(len / 2, 0, 0);
    g.rotateX(-Math.PI / 2);
    const gp = g.attributes.position;
    const droop = 1.4 + r() * 1.2;
    for (let i = 0; i < gp.count; i++) {
      const x = gp.getX(i), z = gp.getZ(i), t = x / len;
      gp.setY(i, gp.getY(i) + Math.sin(t * Math.PI * 0.6) * 0.9 - t * t * droop * 1.6 + Math.abs(z) * 0.35);
      gp.setZ(i, z * (1 - t * 0.35));
    }
    g.computeVertexNormals();
    const yaw = k / n * Math.PI * 2 + r() * 0.3;
    fronds.push(transformed(g, top.x, top.y + 0.05, top.z, 0, yaw, 0.15 + (k % 3) * 0.12 - 0.12));
  }
  return { trunk: merge(trunkParts), fronds: merge(fronds) };
}
