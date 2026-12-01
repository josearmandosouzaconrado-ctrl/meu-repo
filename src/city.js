// Gera a cidade "Porto Palmeira": grade 5×5 de quarteirões, centro com arranha-céus,
// bairros pastel, hotéis art déco de frente para a praia, parque com chafariz e um píer.
import * as THREE from 'three';
import * as TX from './textures.js';
import { boxGeo, ALL, SIDES, Batcher, instanced, merge, transformed } from './geometry.js';

export const N = 5, P = 56, R = 12, HALF = N * P / 2, SW = 3.5, CURB = 0.15;
// Grade estendida (subúrbios): blocos i ∈ [GI0, GI1], j ∈ [GJ0, GJ1]
export const GI0 = -3, GI1 = 4, GJ0 = -3, GJ1 = 7;
export const roadLine = (k) => -HALF + k * P;
export const LANE = 2.6, PARK_OFF = 5.0;
const BAY = 3.2, FLOOR = 3.5, TILE_U = BAY * 8, TILE_V = FLOOR * 8;
export const PROM_X0 = HALF + R / 2, PROM_X1 = PROM_X0 + 6;   // calçadão
export const EXT = { x0: -HALF + GI0 * P - R / 2, x1: HALF + R / 2, z0: -HALF + GJ0 * P - R / 2, z1: -HALF + (GJ1 + 1) * P + R / 2 };
export const SHORE_X = 197.5;
export const PIER = { x0: 192, x1: 282, z: 30, half: 4, top: 1.2 };
export const WATER_Y = -0.15;

const PASTEL = ['#f6d3c4', '#cfe9e3', '#f7e6ae', '#ecc8dc', '#ffffff', '#d6e4f5', '#f3e9da', '#ffd9b0', '#c9e7cf', '#e9d5f5'];
const GLASS_TINT = ['#ffffff', '#dbe9ff', '#d4f7ee', '#e6e0ff', '#fff1dc'];
const OFFICE_TINT = ['#ffffff', '#f1e8d8', '#e3eaee', '#f4dfd2'];
const DECO_TRIM = ['#2bb3a8', '#ff7fb0', '#f5a65b', '#6fc3e8', '#ffffff', '#b28dff'];
const HOTEL_NAMES = [['PALMEIRA', '#ff3fa4'], ['OCEANO', '#35e0ff'], ['HOTEL SOL', '#ffb347'], ['BRISA', '#b77bff'], ['CORAL', '#ff5f6d'], ['MARÉ', '#3fffb2'], ['FLAMINGO', '#ff4fd8'], ['LUA AZUL', '#4f8bff'], ['RIVIERA', '#ffe14f'], ['ATLÂNTICO', '#35e0ff']];

const mod = (a, n) => ((a % n) + n) % n;

export function heightAt(x, z) {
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
  if (z < EXT.z0 - 20 || z > EXT.z1 + 20 || x < EXT.x0 - 20) return true;
  if (x > SHORE_X - 0.5) {
    const onPier = x < PIER.x1 - 0.6 && Math.abs(z - PIER.z) < PIER.half - 0.5;
    return !onPier;
  }
  return false;
}

function snap(v, step) { return Math.max(step, Math.round(v / step) * step); }

export function buildCity(scene) {
  const rng = TX.makeRng(2026);
  const ri = (a, b) => a + Math.floor(rng() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const root = new THREE.Group(); root.name = 'city'; scene.add(root);
  const batch = new Batcher();
  const colliders = [];          // AABB: {x0,x1,z0,z1,y1}
  const circles = [];            // {x,z,r}
  const lamps = [], palms = [], trees = [], bushes = [], lampHeads = [];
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
    sand: std({ map: TX.sandTexture(), roughness: 1 }),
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
  };
  for (const k of ['asphalt', 'sidewalk', 'plaza', 'grass', 'sand', 'lineW', 'lineY']) M[k].userData.noCast = true;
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
  batch.add(M.grass, boxGeo(2000 + PROM_X0, 0, 4000, ['py'], { su: 7, sv: 7 }), (-2000 + PROM_X0) / 2, -0.1, 0);
  // Areia com declive para o mar
  {
    const xs = [PROM_X0, 192, 196, 198, 200, 202, 204, 207, 230, 400];
    const ys = [0.02, 0.02, 0.02, -0.2, -0.5, -0.85, -1.2, -1.6, -2.4, -4];
    const zs = [-1500, 1500];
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
    palms.push({ x: PROM_X0 + 4.2, z: z + (rng() - 0.5) * 2, v: ri(0, 2), ry: rng() * 6.28, s: 0.9 + rng() * 0.3 });
    if (Math.abs(z - PIER.z) > 8) lamps.push({ x: PROM_X0 + 0.6, z: z + 6, ry: Math.PI });
  }
  for (let z = EXT.z0 + 8; z <= EXT.z1; z += 24) addBench(PROM_X1 - 0.8, z, -Math.PI / 2);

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

  function tower({ x, z, w, d, floors, crown = true }) {
    const tint = pick(GLASS_TINT);
    const pw = Math.min(35.2, w + 9.6), pd = Math.min(35.2, d + 9.6);
    const podiumTop = building({ x, z, w: pw, d: pd, floors: ri(1, 2), style: 'office', color: pick(OFFICE_TINT) });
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
        if (rng() < 0.6) { batch.add(M.plaza, boxGeo(8, 0.03, 5.5, ['py'], { su: 4, sv: 4 }), lx, CURB + 0.02, lz); batch.add(M.pool, boxGeo(6.4, 0.04, 3.6, ['py']), lx, CURB + 0.035, lz); }
        else trees.push({ x: lx, z: lz, s: 0.9 + rng() * 0.3, ry: rng() * 6 });
        continue;
      }
      if (rng() < 0.12) { palms.push({ x: lx, z: lz, v: ri(0, 2), ry: rng() * 6.28, s: 0.9 + rng() * 0.3 }); continue; }
      const w = pick([6.4, 9.6, 9.6]), d = pick([6.4, 9.6, 9.6]);
      const bx = lx + (a === 0 ? -1 : a === 2 ? 1 : 0) * (lot - w) / 2 * 0.8;
      const bz = lz + (b === 0 ? -1 : b === 2 ? 1 : 0) * (lot - d) / 2 * 0.8;
      building({ x: bx, z: bz, w, d, floors: ri(1, 2), style: rng() < 0.85 ? 'stucco' : 'office', color: pick(PASTEL), storefront: false, trim: rng() < 0.3 ? pick(DECO_TRIM) : '#f7f4ee' });
      if (rng() < 0.5) bushes.push({ x: bx + (rng() - 0.5) * w, z: bz + (rng() < 0.5 ? -1 : 1) * (d / 2 + 0.9), s: 0.7 + rng() * 0.4 });
    }
  }

  // ---------- Quarteirões ----------
  for (let i = GI0; i <= GI1; i++) for (let j = GJ0; j <= GJ1; j++) {
    const x0 = roadLine(i) + R / 2, x1 = roadLine(i + 1) - R / 2, z0 = roadLine(j) + R / 2, z1 = roadLine(j + 1) - R / 2;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, B = x1 - x0, inner = B - SW * 2, ih = inner / 2;
    const core = i >= 0 && i < N && j >= 0 && j < N;
    const type = !core ? (i === 4 ? 'beach' : 'sub') : (i === 2 && j === 2) ? 'park' : (i === 0 && j === 4) ? 'parking' : (i === 4) ? 'beach'
      : (Math.max(Math.abs(i - 2), Math.abs(j - 2)) <= 1) ? 'downtown' : 'res';
    mapData.blocks.push({ x0, x1, z0, z1, type });
    batch.add(M.sidewalk, boxGeo(B, CURB, B, ['py'], { su: 6, sv: 6 }), cx, CURB / 2, cz);
    batch.add(M.curb, boxGeo(B, CURB, B, SIDES, { su: 2, sv: 2 }), cx, CURB / 2, cz);

    // postes de luz na calçada (braço apontando para a rua)
    for (const t of (type === 'sub' ? [0.5] : [0.27, 0.73])) {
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
    if (rng() < 0.7) addBin(x0 + 1.0, z0 + B * 0.4);
    if (rng() < 0.7) addHydrant(x1 - 0.9, z0 + B * 0.6);
    if (rng() < 0.5) addBench(x0 + B * 0.7, z1 - 1.1, 0);

    if (type === 'sub') {
      suburb(cx, cz, ih);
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
        // fundos: prédio baixo
        building({ x: x0 + SW + 6.4, z: cz + s * (ih - 6.4), w: 12.8, d: 12.8, floors: ri(1, 2), style: 'stucco', color: pick(PASTEL) });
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
        building({
          x: bx, z: bz, w, d, floors: office ? ri(3, 6) : ri(1, 4), style: office ? 'office' : 'stucco',
          color: office ? pick(OFFICE_TINT) : pick(PASTEL), storefront: rng() < 0.75, trim: rng() < 0.2 ? pick(DECO_TRIM) : '#f7f4ee',
        });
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
  const waterMat = new THREE.MeshStandardMaterial({ color: '#0d5a6c', roughness: 0.06, metalness: 0.15, normalMap: waterNormal, normalScale: new THREE.Vector2(0.55, 0.55), envMapIntensity: 1.3 });
  const waterUniforms = { uTime: { value: 0 } };
  waterMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = waterUniforms.uTime;
    sh.fragmentShader = 'uniform float uTime;\n' + sh.fragmentShader.replace('#include <normal_fragment_maps>', `
      vec2 wuvA = vNormalMapUv + vec2(uTime * 0.012, uTime * 0.007);
      vec2 wuvB = vNormalMapUv * 2.3 + vec2(-uTime * 0.009, uTime * 0.013);
      vec3 nA = texture2D(normalMap, wuvA).xyz * 2.0 - 1.0;
      vec3 nB = texture2D(normalMap, wuvB).xyz * 2.0 - 1.0;
      vec3 mapN = normalize(vec3(nA.xy + nB.xy, nA.z * nB.z));
      mapN.xy *= normalScale;
      normal = normalize(tbn * mapN);
    `);
  };
  const water = new THREE.Mesh(boxGeo(4000, 0, 6000, ['py'], { su: 24, sv: 24 }), waterMat);
  water.position.set(190 + 2000, WATER_Y, 0);
  water.receiveShadow = true;
  root.add(water);
  updaters.push((dt, t) => { waterUniforms.uTime.value = t; });
  // espuma na arrebentação
  const foamTex = TX.foamTexture();
  const foamMat = new THREE.MeshBasicMaterial({ map: foamTex, transparent: true, depthWrite: false, opacity: 0.8 });
  const foam = new THREE.Mesh(boxGeo(6, 0, 3000, ['py'], { su: 6, sv: 60 }), foamMat);
  foam.position.set(SHORE_X + 1.2, WATER_Y + 0.03, 0);
  foam.geometry.rotateY(0);
  root.add(foam);
  {
    const uv = foam.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) { const u = uv.getX(i), v = uv.getY(i); uv.setXY(i, v, u); }
  }
  updaters.push((dt, t) => { foamTex.offset.x = t * 0.01; foamTex.offset.y = Math.sin(t * 0.6) * 0.12; foamMat.opacity = 0.55 + Math.sin(t * 0.6) * 0.25; });
  timeFns.push((L) => { foamMat.color.setScalar(1 - L * 0.75); });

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
    const items = trees.map((t) => ({ x: t.x, y: CURB, z: t.z, ry: t.ry, s: t.s }));
    instanced(trunk, barkMat, items, root);
    instanced(crown, leafMat, items, root);
    for (const t of trees) circles.push({ x: t.x, z: t.z, r: 0.35 * t.s });
    const bush = merge([transformed(new THREE.IcosahedronGeometry(0.9, 1), 0, 0.55, 0, 0, 0, 0, 1.2, 0.75, 1.2)]);
    instanced(bush, leafMat, bushes.map((b) => ({ x: b.x, y: CURB, z: b.z, s: b.s, ry: b.x })), root);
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
    for (let k = 0; k < 22; k++) {
      const a = Math.PI * 0.5 + hr() * Math.PI, dist = 1000 + hr() * 700;
      const g = new THREE.ConeGeometry(320 + hr() * 380, 50 + hr() * 90, 9, 3);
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
  const tube = new THREE.TubeGeometry(curve, 18, 0.19, 8, false);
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
    trunkParts.push(transformed(new THREE.SphereGeometry(0.16, 8, 6), top.x + Math.cos(a) * 0.25, top.y - 0.25, top.z + Math.sin(a) * 0.25));
  }
  trunkParts.push(transformed(new THREE.SphereGeometry(0.32, 10, 8), top.x, top.y, top.z, 0, 0, 0, 1, 0.8, 1));
  const fronds = [];
  const n = 11;
  for (let k = 0; k < n; k++) {
    const len = 3.6 + r() * 1.4;
    const g = new THREE.PlaneGeometry(len, 1.25, 10, 2);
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
