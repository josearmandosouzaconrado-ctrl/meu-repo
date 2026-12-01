// Lojas com interior: lanchonete COROA BURGER e loja de roupas GALERIA PORTO (marcas fictícias).
// Dinheiro (R$), catálogo, comprar e vestir camiseta / calça / tênis / boné.
import * as THREE from 'three';
import * as TX from './textures.js';
import { Batcher, boxGeo, ALL } from './geometry.js';
import { CURB } from './city.js';
import { createHuman } from './human.js';

// ---------- Marcas fictícias e logos desenhados em canvas ----------
const BRANDS = {
  VOLTA: (g, c) => { g.beginPath(); g.moveTo(150, 20); g.lineTo(80, 130); g.lineTo(130, 130); g.lineTo(100, 230); g.lineTo(185, 100); g.lineTo(135, 100); g.lineTo(165, 20); g.closePath(); g.fillStyle = c; g.fill(); },
  ONDA: (g, c) => { g.strokeStyle = c; g.lineWidth = 22; g.lineCap = 'round'; for (const y of [95, 150]) { g.beginPath(); g.moveTo(30, y); g.bezierCurveTo(80, y - 60, 120, y + 50, 170, y - 10); g.bezierCurveTo(195, y - 40, 215, y - 20, 228, y - 5); g.stroke(); } },
  JAGUARA: (g, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(60, 70); g.lineTo(85, 20); g.lineTo(110, 60); g.lineTo(146, 60); g.lineTo(171, 20); g.lineTo(196, 70); g.quadraticCurveTo(220, 200, 128, 220); g.quadraticCurveTo(36, 200, 60, 70); g.fill(); g.fillStyle = 'rgba(0,0,0,0.85)'; g.beginPath(); g.ellipse(100, 120, 12, 18, 0.3, 0, 7); g.ellipse(156, 120, 12, 18, -0.3, 0, 7); g.fill(); },
  'URBANO 22': (g, c) => { g.fillStyle = c; g.fillRect(18, 70, 220, 116); g.fillStyle = 'rgba(0,0,0,0.9)'; g.font = 'bold 54px Anton, Impact, sans-serif'; g.textAlign = 'center'; g.fillText('URBANO', 128, 128); g.font = 'bold 40px Anton, Impact, sans-serif'; g.fillText('22', 128, 175); },
  LAGO: (g, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(115, 128, 70, 38, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(180, 128); g.lineTo(235, 85); g.lineTo(235, 171); g.closePath(); g.fill(); g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.arc(78, 118, 8, 0, 7); g.fill(); },
  TOPO: (g, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(20, 210); g.lineTo(100, 60); g.lineTo(140, 130); g.lineTo(165, 95); g.lineTo(236, 210); g.closePath(); g.fill(); },
  COROA: (g, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(30, 190); g.lineTo(40, 70); g.lineTo(85, 130); g.lineTo(128, 50); g.lineTo(171, 130); g.lineTo(216, 70); g.lineTo(226, 190); g.closePath(); g.fill(); },
};
const logoCache = new Map();
function logoCanvas(brand, color, withName = true) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.save(); if (withName) { g.translate(128, 100); g.scale(0.72, 0.72); g.translate(-128, -128); }
  BRANDS[brand](g, color); g.restore();
  if (withName && brand !== 'URBANO 22') { g.fillStyle = color; g.font = 'bold 46px Anton, Impact, sans-serif'; g.textAlign = 'center'; g.fillText(brand, 128, 238); }
  return c;
}
export function logoTexture(brand, color) {
  const k = brand + color;
  if (!logoCache.has(k)) { const t = new THREE.CanvasTexture(logoCanvas(brand, color)); t.colorSpace = THREE.SRGBColorSpace; logoCache.set(k, t); }
  return logoCache.get(k);
}

// ---------- Catálogo ----------
const CATALOG = [
  { id: 'cam_volta', cat: 'Camisetas', name: 'Camiseta VOLTA Preta', brand: 'VOLTA', price: 120, shirt: '#1b1c20', fg: '#ffffff' },
  { id: 'cam_onda', cat: 'Camisetas', name: 'Camiseta ONDA Oceano', brand: 'ONDA', price: 95, shirt: '#2f78c4', fg: '#ffffff' },
  { id: 'cam_lago', cat: 'Camisetas', name: 'Polo LAGO Branca', brand: 'LAGO', price: 150, shirt: '#f4f4f2', fg: '#1f8a4c' },
  { id: 'cam_urbano', cat: 'Camisetas', name: 'Camiseta URBANO 22', brand: 'URBANO 22', price: 110, shirt: '#c8202c', fg: '#ffffff' },
  { id: 'cam_jaguara', cat: 'Camisetas', name: 'Camiseta JAGUARA Amarela', brand: 'JAGUARA', price: 99, shirt: '#f2c200', fg: '#1a1a1a' },
  { id: 'cam_topo', cat: 'Camisetas', name: 'Camiseta TOPO Verde', brand: 'TOPO', price: 85, shirt: '#2f6b3a', fg: '#ffffff' },
  { id: 'cam_basica', cat: 'Camisetas', name: 'Camiseta básica branca', brand: null, price: 0, shirt: '#f4f4f1' },
  { id: 'calca_jeans', cat: 'Calças', name: 'Jeans LAGO Azul', brand: 'LAGO', price: 200, pants: '#2c4a78' },
  { id: 'calca_cargo', cat: 'Calças', name: 'Cargo URBANO 22 Bege', brand: 'URBANO 22', price: 180, pants: '#b49a6c' },
  { id: 'calca_treino', cat: 'Calças', name: 'Calça VOLTA Treino', brand: 'VOLTA', price: 160, pants: '#1d1e22' },
  { id: 'calca_linho', cat: 'Calças', name: 'Calça ONDA Linho', brand: 'ONDA', price: 170, pants: '#e8e2d2' },
  { id: 'tenis_volta', cat: 'Tênis', name: 'Tênis VOLTA Air Branco', brand: 'VOLTA', price: 380, shoes: '#f2f2f2' },
  { id: 'tenis_jaguara', cat: 'Tênis', name: 'Tênis JAGUARA Speed', brand: 'JAGUARA', price: 320, shoes: '#16161a' },
  { id: 'tenis_onda', cat: 'Tênis', name: 'Tênis ONDA Surf Azul', brand: 'ONDA', price: 260, shoes: '#2a6fd1' },
  { id: 'tenis_urbano', cat: 'Tênis', name: 'Tênis URBANO 22 Vermelho', brand: 'URBANO 22', price: 299, shoes: '#c8202c' },
  { id: 'bone_topo', cat: 'Bonés', name: 'Boné TOPO Preto', brand: 'TOPO', price: 80, cap: '#18181b', fg: '#ffffff' },
  { id: 'bone_urbano', cat: 'Bonés', name: 'Boné URBANO 22', brand: 'URBANO 22', price: 85, cap: '#c8202c', fg: '#ffffff' },
  { id: 'bone_onda', cat: 'Bonés', name: 'Boné ONDA Branco', brand: 'ONDA', price: 70, cap: '#f2f2f2', fg: '#2f78c4' },
  { id: 'bone_volta', cat: 'Bonés', name: 'Boné VOLTA Marinho', brand: 'VOLTA', price: 90, cap: '#1d3d6e', fg: '#ffffff' },
  { id: 'sem_bone', cat: 'Bonés', name: 'Sem boné', brand: null, price: 0, cap: null },
];
const MENU = [
  { id: 'combo', name: 'Combo Coroa (burger + batata + refri)', price: 32, msg: 'Combo Coroa devorado. Que delícia!' },
  { id: 'bacon', name: 'Duplo Bacon', price: 28, msg: 'Duplo Bacon: crocante e suculento.' },
  { id: 'frango', name: 'Coroa Frango Crispy', price: 24, msg: 'Frango crispy saindo quentinho.' },
  { id: 'batata', name: 'Batata Grande', price: 12, msg: 'Batata sequinha e salgadinha.' },
  { id: 'shake', name: 'Milk-shake de morango', price: 15, msg: 'Milk-shake gelado. Brain freeze!' },
  { id: 'refri', name: 'Refrigerante 500 ml', price: 8, msg: 'Refri bem gelado.' },
];

const SAVE_KEY = 'porto-palmeira-save';
function loadSave() { try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || null; } catch (_) { return null; } }
function storeSave(s) { try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch (_) { /* sem armazenamento */ } }

// ---------- Texturas das lojas ----------
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; return t;
}
const checkerTex = () => { const t = canvasTex(256, 256, (g) => { for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { g.fillStyle = (i + j) % 2 ? '#f3ece0' : '#b8262e'; g.fillRect(i * 32, j * 32, 32, 32); } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
const woodFloorTex = () => { const r = TX.makeRng(9); const t = canvasTex(512, 512, (g) => { for (let y = 0; y < 512; y += 32) for (let x = -(y * 7 % 128); x < 512; x += 128) { const v = 150 + r() * 50 | 0; g.fillStyle = `rgb(${v},${v * 0.72 | 0},${v * 0.48 | 0})`; g.fillRect(x, y, 128, 32); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x, y, 2, 32); g.fillRect(x, y + 30, 128, 2); } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
function signTex(text, sub, bg, fg, crown) {
  return canvasTex(1024, 256, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, 1024, 256);
    if (crown) { g.save(); g.translate(40, 20); g.scale(0.85, 0.85); BRANDS.COROA(g, '#ffc928'); g.restore(); }
    g.fillStyle = fg; g.font = 'bold 120px Anton, Impact, sans-serif'; g.textBaseline = 'middle'; g.fillText(text, crown ? 270 : 50, 118);
    g.font = 'bold 40px Inter, Arial, sans-serif'; g.fillText(sub, crown ? 274 : 54, 212);
  });
}
function menuBoardTex(items, title) {
  return canvasTex(512, 384, (g) => {
    g.fillStyle = '#1a1210'; g.fillRect(0, 0, 512, 384);
    g.fillStyle = '#ffc928'; g.font = 'bold 44px Anton, Impact, sans-serif'; g.fillText(title, 24, 56);
    g.font = '28px Inter, Arial, sans-serif';
    items.forEach((it, i) => { g.fillStyle = '#ffffff'; g.fillText(it.name.split(' (')[0], 24, 110 + i * 46); g.fillStyle = '#ffc928'; g.textAlign = 'right'; g.fillText('R$ ' + it.price, 490, 110 + i * 46); g.textAlign = 'left'; });
  });
}

// =====================================================================================================
export class Shops {
  constructor(scene, world, assets, hero) {
    this.scene = scene; this.world = world; this.hero = hero; this.assets = assets;
    this.zones = []; this.npcs = []; this.uiOpen = false;
    const save = loadSave();
    this.state = save || { money: 2500, owned: ['cam_basica', 'sem_bone'], outfit: { shirt: 'cam_basica', pants: null, shoes: null, cap: 'sem_bone' } };
    this.applyOutfit();
    const b = new Batcher();
    this.b = b;
    this.std = (o) => new THREE.MeshStandardMaterial(o);
    this.buildBurger(93.5, 4.5, 16, 14);
    this.buildStore(93.5, -18.5, 16, 14);
    b.build(scene);
    this.makeUI();
    this.updateMoneyHUD();
  }

  // ---------- Estrutura genérica: chão, paredes, vitrine com porta (oeste), teto, letreiro ----------
  shell({ x0, z0, w, d, h = 4.4, wall, floor, floorRep = 4, sign, signW = 12, lightCol = '#fff3dc' }) {
    const b = this.b, x1 = x0 + w, z1 = z0 + d, zc = (z0 + z1) / 2, y = CURB, t = 0.25;
    const wallM = this.std({ color: wall, roughness: 0.85 }), dark = this.std({ color: '#2a2d33', roughness: 0.5, metalness: 0.5 });
    const glass = new THREE.MeshPhysicalMaterial({ color: '#b8d4e0', transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide });
    floor.repeat.set(1, 1);
    b.add(this.std({ map: floor, roughness: 0.55 }), boxGeo(w - t, 0, d - t, ['py'], { su: floorRep, sv: floorRep }), x0 + w / 2, y + 0.012, zc);
    b.add(wallM, boxGeo(t, h, d, ALL), x1 - t / 2, y + h / 2, zc);
    b.add(wallM, boxGeo(w, h, t, ALL), x0 + w / 2, y + h / 2, z0 + t / 2);
    b.add(wallM, boxGeo(w, h, t, ALL), x0 + w / 2, y + h / 2, z1 - t / 2);
    // fachada de vidro com porta no meio
    const door = 2.4, segs = [[z0, zc - door / 2], [zc + door / 2, z1]];
    for (const [a, c] of segs) {
      b.add(glass, boxGeo(0.06, h - 1.1, c - a, ALL), x0 + 0.1, y + 0.5 + (h - 1.1) / 2, (a + c) / 2);
      b.add(dark, boxGeo(0.18, 0.5, c - a, ALL), x0 + 0.1, y + 0.25, (a + c) / 2);
      for (let zz = a; zz <= c + 0.01; zz += (c - a) / 3) b.add(dark, boxGeo(0.14, h - 0.6, 0.1, ALL), x0 + 0.1, y + (h - 0.6) / 2, zz);
      this.world.colliders.push({ x0: x0 - 0.15, x1: x0 + 0.35, z0: a, z1: c, y1: y + h });
    }
    b.add(dark, boxGeo(0.2, 0.6, d, ALL), x0 + 0.1, y + h - 0.3, zc);
    b.add(this.std({ color: '#3b4048', roughness: 0.8 }), boxGeo(w + 0.4, 0.35, d + 0.4, ALL), x0 + w / 2, y + h + 0.17, zc);
    b.add(this.std({ color: '#f1efe9', roughness: 0.9 }), boxGeo(w - t * 2, 0.02, d - t * 2, ['ny']), x0 + w / 2, y + h - 0.01, zc);
    // luminárias do teto (emissivas)
    const lamp = this.std({ color: '#ffffff', emissive: lightCol, emissiveIntensity: 1.0 });
    const lights = [];
    for (let k = 0; k < 3; k++) { const lx = x0 + w * (0.2 + k * 0.3); b.add(lamp, boxGeo(2.4, 0.05, 0.5, ['ny']), lx, y + h - 0.04, zc); lights.push(new THREE.Vector3(lx, y + h - 0.6, zc)); }
    lights.push(new THREE.Vector3(x0 + w * 0.5, y + h - 0.6, z0 + 2.5), new THREE.Vector3(x0 + w * 0.5, y + h - 0.6, z1 - 2.5), new THREE.Vector3(x0 + 1.5, y + 3, zc));
    // letreiro no topo da fachada
    const sm = this.std({ map: sign, emissiveMap: sign, emissive: '#ffffff', emissiveIntensity: 0.9, roughness: 0.5 });
    b.add(sm, boxGeo(0.3, signW / 4, signW, ['nx'], { su: signW, sv: signW / 4 }), x0 - 0.2, y + h + 0.35 + signW / 8, zc);
    b.add(dark, boxGeo(0.25, signW / 4 + 0.2, signW + 0.2, ALL), x0 - 0.05, y + h + 0.35 + signW / 8, zc);
    this.world.colliders.push({ x0: x1 - t, x1: x1 + 0.1, z0, z1, y1: y + h }, { x0, x1, z0: z0 - 0.1, z1: z0 + t, y1: y + h }, { x0, x1, z0: z1 - t, z1: z1 + 0.1, y1: y + h });
    this.world.colliders.push({ x0, x1, z0, z1, y0: y + h - 0.05, y1: y + h + 0.5, camOnly: true });
    this.world.mapData.buildings.push({ x: x0 + w / 2, z: zc, w, d, h: h + 1 });
    const zone = { x0, x1, z0, z1, lights, door: new THREE.Vector3(x0, y, zc) };
    this.zones.push(zone);
    return zone;
  }

  npc(x, z, ry, look) {
    const m = createHuman(this.assets.manGeoLo, { longPants: true, skin: look.skin, shirt: look.shirt, pants: look.pants || '#2b3a55', dark: look.dark || '#2a2320', shoes: '#1a1a1a' });
    if (look.cap) m.setOutfit({ cap: { color: look.cap, logo: look.capLogo || null } });
    if (look.logo) m.setOutfit({ logo: look.logo });
    m.root.position.set(x, CURB, z); m.root.rotation.y = ry;
    this.scene.add(m.root);
    this.npcs.push(m);
    return m;
  }

  // ---------- COROA BURGER ----------
  buildBurger(x0, z0, w, d) {
    const b = this.b, y = CURB, x1 = x0 + w, z1 = z0 + d, zc = z0 + d / 2;
    const zone = this.shell({ x0, z0, w, d, wall: '#e9cfa8', floor: checkerTex(), floorRep: 4, sign: signTex('COROA BURGER', 'FLAME GRILL · DESDE 1987', '#b8262e', '#ffffff', true), signW: 12, lightCol: '#ffe2b0' });
    zone.kind = 'burger'; zone.name = 'Coroa Burger';
    const red = this.std({ color: '#b8262e', roughness: 0.5 }), wood = this.std({ color: '#7a4a2a', roughness: 0.6 }), steel = this.std({ color: '#c9cdd2', metalness: 0.85, roughness: 0.3 });
    const yel = this.std({ color: '#ffc928', roughness: 0.5 }), black = this.std({ color: '#1d1e22', roughness: 0.5 });
    // balcão
    const cx = x1 - 5.2;
    b.add(red, boxGeo(0.9, 1.05, d - 5, ALL), cx, y + 0.52, z0 + 1.6 + (d - 5) / 2);
    b.add(wood, boxGeo(1.1, 0.06, d - 4.8, ALL), cx, y + 1.08, z0 + 1.6 + (d - 5) / 2);
    this.world.colliders.push({ x0: cx - 0.5, x1: cx + 0.5, z0: z0 + 1.5, z1: z0 + d - 3.3, y1: y + 1.2 });
    for (const zz of [zc - 2.5, zc + 0.5]) { b.add(black, boxGeo(0.4, 0.3, 0.45, ALL), cx, y + 1.27, zz); b.add(this.std({ color: '#38c6d9', emissive: '#38c6d9', emissiveIntensity: 0.8 }), boxGeo(0.02, 0.22, 0.32, ['nx']), cx - 0.21, y + 1.3, zz); }
    // cozinha: chapa, fritadeiras, coifa, máquina de refri
    b.add(steel, boxGeo(1.0, 0.95, d - 2, ALL), x1 - 0.8, y + 0.47, zc);
    b.add(black, boxGeo(0.9, 0.05, 3, ALL), x1 - 0.8, y + 0.97, zc - 2);
    for (const zz of [zc + 1.2, zc + 2.2]) b.add(this.std({ color: '#c9a03a', roughness: 0.3, metalness: 0.4 }), boxGeo(0.6, 0.05, 0.7, ALL), x1 - 0.8, y + 0.97, zz);
    b.add(steel, boxGeo(1.2, 0.5, 4, ALL), x1 - 0.85, y + 2.35, zc - 1.5);
    b.add(steel, boxGeo(0.7, 1.7, 1.3, ALL), cx + 0.1, y + 0.85, z1 - 2.4);
    this.world.colliders.push({ x0: x1 - 1.4, x1, z0, z1, y1: y + 1.2 });
    // painéis de cardápio iluminados
    for (let k = 0; k < 3; k++) {
      const items = [MENU.slice(0, 2), MENU.slice(2, 4), MENU.slice(4)][k];
      const t = menuBoardTex(items, ['COMBOS', 'BURGERS & BATATA', 'BEBIDAS'][k]);
      b.add(this.std({ map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: 0.7 }), boxGeo(0.05, 1.2, 1.6, ['nx'], { su: 1.6, sv: 1.2 }), cx + 0.6, y + 3.3, zc - 2.7 + k * 1.75);
      b.add(black, boxGeo(0.06, 1.3, 1.7, ALL), cx + 0.64, y + 3.3, zc - 2.7 + k * 1.75);
    }
    // mesas e bancos perto da vitrine
    for (const [tx, tz] of [[x0 + 2.4, z0 + 2.4], [x0 + 2.4, z1 - 2.4], [x0 + 6.2, z0 + 2.4], [x0 + 6.2, z1 - 2.4]]) {
      b.add(wood, new THREE.CylinderGeometry(0.6, 0.6, 0.05, 20), tx, y + 0.76, tz);
      b.add(steel, new THREE.CylinderGeometry(0.06, 0.25, 0.75, 10), tx, y + 0.37, tz);
      for (let a = 0; a < 4; a++) { const ang = a * Math.PI / 2 + 0.4; b.add(red, new THREE.CylinderGeometry(0.2, 0.2, 0.08, 14), tx + Math.cos(ang) * 0.95, y + 0.48, tz + Math.sin(ang) * 0.95); b.add(steel, new THREE.CylinderGeometry(0.04, 0.04, 0.45, 6), tx + Math.cos(ang) * 0.95, y + 0.22, tz + Math.sin(ang) * 0.95); }
      this.world.circles.push({ x: tx, z: tz, r: 0.7 });
    }
    b.add(yel, new THREE.CylinderGeometry(0.3, 0.28, 1.0, 14), x0 + 1, y + 0.5, z1 - 0.8);
    // pôster com a coroa
    const poster = canvasTex(256, 384, (g) => { g.fillStyle = '#ffc928'; g.fillRect(0, 0, 256, 384); g.save(); g.translate(20, 40); g.scale(0.85, 0.85); BRANDS.COROA(g, '#b8262e'); g.restore(); g.fillStyle = '#b8262e'; g.font = 'bold 54px Anton, Impact, sans-serif'; g.fillText('DUPLO', 30, 300); g.fillText('BACON', 30, 360); });
    b.add(this.std({ map: poster }), boxGeo(1.6, 2.4, 0.03, ['pz'], { su: 1.6, sv: 2.4 }), x0 + 5, y + 2.3, z0 + 0.27);
    // atendente
    this.npc(cx + 0.9, zc - 1, -Math.PI / 2, { skin: '#c68e68', shirt: '#b8262e', pants: '#1d1e22', cap: '#b8262e', capLogo: logoTexture('COROA', '#ffc928') });
    this.trayMat = red;
    zone.spot = new THREE.Vector3(cx - 1.3, y, zc - 1);
    zone.cx = cx;
  }

  // ---------- GALERIA PORTO (roupas) ----------
  buildStore(x0, z0, w, d) {
    const b = this.b, y = CURB, x1 = x0 + w, z1 = z0 + d, zc = z0 + d / 2;
    const zone = this.shell({ x0, z0, w, d, wall: '#d9d6d0', floor: woodFloorTex(), floorRep: 5, sign: signTex('GALERIA PORTO', 'VOLTA · ONDA · JAGUARA · URBANO 22 · LAGO · TOPO', '#16161a', '#ffffff', false), signW: 12, lightCol: '#ffffff' });
    zone.kind = 'store'; zone.name = 'Galeria Porto';
    const chrome = this.std({ color: '#d6d9de', metalness: 1, roughness: 0.2 }), shelf = this.std({ color: '#e8e1d6', roughness: 0.7 }), black = this.std({ color: '#1d1e22', roughness: 0.5 });
    // araras com camisetas penduradas
    const shirts = CATALOG.filter((i) => i.shirt && i.brand);
    for (let r = 0; r < 2; r++) {
      const rz = zc + (r ? 2.2 : -2.2), rx0 = x0 + 4, rx1 = x0 + 10;
      b.add(chrome, boxGeo(rx1 - rx0, 0.05, 0.05, ALL), (rx0 + rx1) / 2, y + 1.55, rz);
      for (const xx of [rx0, rx1]) b.add(chrome, boxGeo(0.05, 1.55, 0.05, ALL), xx, y + 0.78, rz);
      for (let k = 0; k < 11; k++) {
        const it = shirts[(k + r * 3) % shirts.length];
        b.add(this.std({ color: it.shirt, roughness: 0.9 }), boxGeo(0.07, 0.75, 0.55, ALL), rx0 + 0.3 + k * 0.52, y + 1.12, rz);
      }
      this.world.colliders.push({ x0: rx0 - 0.1, x1: rx1 + 0.1, z0: rz - 0.35, z1: rz + 0.35, y1: y + 1.7 });
    }
    // parede de tênis (fundo) e de bonés (lateral)
    const shoes = CATALOG.filter((i) => i.shoes);
    for (let s = 0; s < 4; s++) {
      b.add(shelf, boxGeo(0.4, 0.04, d - 3, ALL), x1 - 0.45, y + 0.6 + s * 0.55, zc);
      for (let k = 0; k < 10; k++) {
        const it = shoes[(k + s) % shoes.length], zz = z0 + 2 + k * 1.05;
        for (const o of [-0.09, 0.09]) b.add(this.std({ color: it.shoes, roughness: 0.6 }), boxGeo(0.28, 0.12, 0.1, ALL), x1 - 0.45, y + 0.68 + s * 0.55, zz + o);
      }
    }
    this.world.colliders.push({ x0: x1 - 0.8, x1, z0, z1, y1: y + 2.5 });
    const caps = CATALOG.filter((i) => i.cap);
    for (let k = 0; k < 12; k++) {
      const it = caps[k % caps.length], cx = x0 + 3 + (k % 6) * 1.6, cy = y + 1.6 + Math.floor(k / 6) * 0.6;
      const dome = new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
      b.add(this.std({ color: it.cap, roughness: 0.7 }), dome, cx, cy, z1 - 0.4, 0, 0, 0, 0.11, 0.08, 0.12);
      b.add(chrome, boxGeo(0.03, 0.03, 0.2, ALL), cx, cy - 0.02, z1 - 0.3);
    }
    // pôsteres das marcas
    ['VOLTA', 'ONDA', 'JAGUARA', 'URBANO 22', 'LAGO'].forEach((br, k) => {
      const t = canvasTex(256, 256, (g) => { g.fillStyle = ['#16161a', '#2f78c4', '#f2c200', '#c8202c', '#f4f4f2'][k]; g.fillRect(0, 0, 256, 256); g.drawImage(logoCanvas(br, ['#ffffff', '#ffffff', '#1a1a1a', '#ffffff', '#1f8a4c'][k]), 0, 0); });
      b.add(this.std({ map: t }), boxGeo(1.4, 1.4, 0.03, ['pz'], { su: 1.4, sv: 1.4 }), x0 + 2.5 + k * 2.4, y + 3.0, z0 + 0.27);
    });
    // espelho e balcão
    b.add(new THREE.MeshStandardMaterial({ color: '#dfe8ee', metalness: 1, roughness: 0.02 }), boxGeo(0.05, 2.2, 1.2, ALL), x1 - 0.9, y + 1.3, z0 + 0.9);
    b.add(black, boxGeo(0.8, 1.0, 3, ALL), x0 + 12.4, y + 0.5, z1 - 2.6);
    this.world.colliders.push({ x0: x0 + 11.9, x1: x0 + 12.9, z0: z1 - 4.2, z1: z1 - 1.0, y1: y + 1.2 });
    // manequins vestindo as marcas e atendente
    const m1 = this.npc(x0 + 1.6, z0 + 2.2, -Math.PI / 2 + 0.6, { skin: '#e9e9e9', shirt: '#1b1c20', pants: '#2c4a78', dark: '#e9e9e9', logo: logoTexture('VOLTA', '#ffffff') });
    const m2 = this.npc(x0 + 1.6, z1 - 2.2, -Math.PI / 2 - 0.6, { skin: '#e9e9e9', shirt: '#c8202c', pants: '#b49a6c', dark: '#e9e9e9', cap: '#c8202c', logo: logoTexture('URBANO 22', '#ffffff') });
    for (const m of [m1, m2]) { m.static = true; m.animate(1, { speed: 0 }); }
    this.world.circles.push({ x: x0 + 1.6, z: z0 + 2.2, r: 0.5 }, { x: x0 + 1.6, z: z1 - 2.2, r: 0.5 });
    this.npc(x0 + 13.3, z1 - 2.6, -Math.PI / 2, { skin: '#7d4f35', shirt: '#16161a', pants: '#16161a', logo: logoTexture('TOPO', '#ffffff') });
  }

  zoneAt(p) { return this.zones.find((z) => p.x > z.x0 && p.x < z.x1 && p.z > z.z0 && p.z < z.z1) || null; }

  prompt(p) {
    const z = this.zoneAt(p);
    if (!z) return null;
    if (z.kind === 'burger') {
      if (Math.hypot(p.x - z.spot.x, p.z - z.spot.z) < 2.2) return { text: 'Pressione <b>E</b> para fazer o pedido', action: () => this.open('burger') };
      return { text: 'Coroa Burger — vá até o balcão para pedir', action: null };
    }
    return { text: 'Pressione <b>E</b> para ver o catálogo da Galeria Porto', action: () => this.open('store') };
  }

  update(dt) { for (const m of this.npcs) if (!m.static) m.animate(dt, { speed: 0 }); }

  // ---------- Dinheiro e roupas ----------
  save() { storeSave(this.state); }
  updateMoneyHUD() {
    let el = document.getElementById('money');
    if (!el) { el = document.createElement('div'); el.id = 'money'; el.className = 'hud'; document.body.appendChild(el); }
    el.textContent = 'R$ ' + this.state.money.toLocaleString('pt-BR');
  }
  applyOutfit() {
    const o = this.state.outfit, get = (id) => CATALOG.find((i) => i.id === id);
    const shirt = get(o.shirt), pants = o.pants && get(o.pants), shoes = o.shoes && get(o.shoes), cap = o.cap && get(o.cap);
    this.hero.setOutfit({
      shirt: shirt ? shirt.shirt : '#f4f4f1', logo: shirt && shirt.brand ? logoTexture(shirt.brand, shirt.fg) : null, pattern: shirt && shirt.id === 'cam_lago' ? 2 : 0,
      pants: pants ? pants.pants : '#2c4a78', longPants: true, denim: !pants || pants.id === 'calca_jeans', shoes: shoes ? shoes.shoes : '#f2f2f2',
      cap: cap && cap.cap ? { color: cap.cap, logo: cap.brand ? logoTexture(cap.brand, cap.fg) : null } : null,
    });
  }
  toast(msg) {
    let el = document.getElementById('toast');
    if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'hud'; document.body.appendChild(el); }
    el.innerHTML = msg; el.style.opacity = '1';
    clearTimeout(this._tt); this._tt = setTimeout(() => { el.style.opacity = '0'; }, 2600);
  }

  // ---------- Interface da loja ----------
  makeUI() {
    const css = document.createElement('style');
    css.textContent = `
      #money { top: max(48px, env(safe-area-inset-top)); left: 16px; font-family: Anton, Impact, sans-serif; font-size: 26px; letter-spacing: 1px; color: #7dff9a; text-shadow: 0 2px 8px rgba(0,0,0,.7); }
      body.touch #money { top: auto; bottom: max(176px, env(safe-area-inset-bottom)); }
      #toast { left: 50%; top: 18%; transform: translateX(-50%); padding: 12px 20px; border-radius: 12px; background: rgba(10,12,20,.78); color: #fff; font-size: 15px; opacity: 0; transition: opacity .3s; max-width: 90vw; text-align: center; }
      #shopUI { position: fixed; inset: 0; z-index: 40; display: none; align-items: center; justify-content: center; background: rgba(5,6,10,.55); padding: 16px; }
      #shopUI.on { display: flex; }
      #shopUI .panel { width: min(860px, 100%); max-height: min(640px, 92vh); display: flex; flex-direction: column; background: #f6f3ee; color: #17171b; border-radius: 18px; overflow: hidden; box-shadow: 0 20px 80px rgba(0,0,0,.5); }
      #shopUI header { display: flex; align-items: center; gap: 12px; padding: 14px 18px; background: #17171b; color: #fff; }
      #shopUI header h2 { margin: 0; font-family: Anton, Impact, sans-serif; font-weight: 400; letter-spacing: 1px; font-size: 26px; flex: 1; }
      #shopUI header .cash { font-family: Anton, Impact, sans-serif; color: #7dff9a; font-size: 22px; }
      #shopUI header button { border: 0; background: #ffffff22; color: #fff; font-size: 20px; width: 40px; height: 40px; border-radius: 50%; cursor: pointer; }
      #shopUI .tabs { display: flex; gap: 6px; padding: 10px 14px 0; flex-wrap: wrap; }
      #shopUI .tabs button { border: 0; padding: 8px 14px; border-radius: 999px; background: #e6e0d6; font-weight: 700; cursor: pointer; }
      #shopUI .tabs button.on { background: #17171b; color: #fff; }
      #shopUI .grid { padding: 14px; overflow: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 10px; }
      #shopUI .item { background: #fff; border-radius: 14px; padding: 10px; display: flex; flex-direction: column; gap: 8px; border: 2px solid transparent; }
      #shopUI .item.worn { border-color: #2bb3a8; }
      #shopUI .sw { height: 92px; border-radius: 10px; display: flex; align-items: center; justify-content: center; }
      #shopUI .sw img { height: 70px; }
      #shopUI .nm { font-weight: 700; font-size: 14px; min-height: 36px; }
      #shopUI .row { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
      #shopUI .pr { font-family: Anton, Impact, sans-serif; font-size: 18px; }
      #shopUI .row button { border: 0; padding: 8px 12px; border-radius: 10px; font-weight: 800; cursor: pointer; background: #ff4fa3; color: #fff; }
      #shopUI .row button.wear { background: #2bb3a8; }
      #shopUI .row button:disabled { background: #bbb; cursor: default; }
    `;
    document.head.appendChild(css);
    const ui = document.createElement('div'); ui.id = 'shopUI';
    ui.innerHTML = `<div class="panel"><header><h2></h2><span class="cash"></span><button aria-label="Fechar">✕</button></header><div class="tabs"></div><div class="grid"></div></div>`;
    document.body.appendChild(ui);
    ui.querySelector('header button').addEventListener('click', () => this.close());
    ui.addEventListener('click', (e) => { if (e.target === ui) this.close(); });
    addEventListener('keydown', (e) => { if (this.uiOpen && (e.code === 'Escape' || e.code === 'KeyE')) { e.stopPropagation(); this.close(); } }, true);
    this.ui = ui;
  }
  open(kind) {
    this.uiOpen = true; this.kind = kind;
    try { if (document.pointerLockElement) document.exitPointerLock(); } catch (_) { /* ok */ }
    this.ui.classList.add('on');
    this.tab = kind === 'burger' ? 'Cardápio' : 'Camisetas';
    this.render();
  }
  close() { this.uiOpen = false; this.ui.classList.remove('on'); this._justClosed = performance.now(); }
  render() {
    const ui = this.ui, st = this.state;
    ui.querySelector('h2').textContent = this.kind === 'burger' ? 'COROA BURGER' : 'GALERIA PORTO';
    ui.querySelector('.cash').textContent = 'R$ ' + st.money.toLocaleString('pt-BR');
    const tabs = this.kind === 'burger' ? ['Cardápio'] : ['Camisetas', 'Calças', 'Tênis', 'Bonés'];
    ui.querySelector('.tabs').innerHTML = tabs.map((t) => `<button class="${t === this.tab ? 'on' : ''}">${t}</button>`).join('');
    ui.querySelectorAll('.tabs button').forEach((bt, i) => bt.addEventListener('click', () => { this.tab = tabs[i]; this.render(); }));
    const grid = ui.querySelector('.grid'); grid.innerHTML = '';
    const items = this.kind === 'burger' ? MENU : CATALOG.filter((i) => i.cat === this.tab);
    for (const it of items) {
      const div = document.createElement('div'); div.className = 'item';
      const slot = it.shirt !== undefined ? 'shirt' : it.pants ? 'pants' : it.shoes ? 'shoes' : 'cap';
      const worn = this.kind !== 'burger' && st.outfit[slot] === it.id;
      if (worn) div.classList.add('worn');
      const col = it.shirt || it.pants || it.shoes || it.cap || '#e6e0d6';
      let img = '';
      if (this.kind === 'burger') img = `<span style="font-size:52px">${{ combo: '🍔', bacon: '🥓', frango: '🍗', batata: '🍟', shake: '🥤', refri: '🥤' }[it.id]}</span>`;
      else if (it.brand) img = `<img alt="" src="${logoCanvas(it.brand, it.fg || (col === '#f2f2f2' || col === '#f4f4f2' || col === '#e8e2d2' ? '#1a1a1a' : '#ffffff')).toDataURL()}">`;
      const owned = st.owned.includes(it.id);
      const btn = this.kind === 'burger' ? `<button>Pedir</button>` : owned ? `<button class="wear" ${worn ? 'disabled' : ''}>${worn ? 'Usando' : 'Vestir'}</button>` : `<button ${st.money < it.price ? 'disabled' : ''}>Comprar</button>`;
      div.innerHTML = `<div class="sw" style="background:${this.kind === 'burger' ? '#ffe9b8' : col}">${img}</div><div class="nm">${it.name}</div><div class="row"><span class="pr">${it.price ? 'R$ ' + it.price : 'grátis'}</span>${btn}</div>`;
      div.querySelector('button').addEventListener('click', () => this.buy(it, slot));
      grid.appendChild(div);
    }
  }
  buy(it, slot) {
    const st = this.state;
    if (this.kind === 'burger') {
      if (st.money < it.price) { this.toast('Dinheiro insuficiente.'); return; }
      st.money -= it.price; this.save(); this.updateMoneyHUD(); this.render();
      this.toast(`🍔 ${it.msg} <b>−R$ ${it.price}</b>`);
      return;
    }
    if (!st.owned.includes(it.id)) {
      if (st.money < it.price) { this.toast('Dinheiro insuficiente.'); return; }
      st.money -= it.price; st.owned.push(it.id);
      this.toast(`Você comprou <b>${it.name}</b> por R$ ${it.price}`);
    } else this.toast(`Vestindo <b>${it.name}</b>`);
    st.outfit[slot] = it.id;
    this.applyOutfit(); this.save(); this.updateMoneyHUD(); this.render();
  }
}
