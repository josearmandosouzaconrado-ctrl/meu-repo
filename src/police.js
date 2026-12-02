// Polícia de Porto Palmeira: delegacia com celas, policiais a pé (com fome e sede), viaturas com giroflex,
// bandidos que assaltam pedestres, perseguição, algemas, revista, transporte na viatura e prisão na cela.
import * as THREE from 'three';
import { roadLine, R, P, LANE, CURB, GI0, GI1, GJ0, GJ1, PROM_X0, POLICE_BLOCK, heightAt } from './city.js';
import { boxGeo, ALL, Batcher } from './geometry.js';
import { createHuman, createDriver, SKIN_TONES2 } from './human.js';
import { makePath, followPath, routeTo, labelSprite } from './works.js';
import * as TX from './textures.js';

const V2 = (x, z) => ({ x, z });   // mesmo formato de pontos usado em works.js (makePath)
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const rnd = (a, b) => a + Math.random() * (b - a);
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const angDamp = (a, b, k, dt) => { let d = b - a; d = Math.atan2(Math.sin(d), Math.cos(d)); return a + d * (1 - Math.exp(-k * dt)); };

// ---------------------------------------------------------------------------------------------
// Navegação a pé: cantos das calçadas de cada quarteirão + travessias nas esquinas + calçadão da praia
const O = 2.3, PX = PROM_X0 + 1.6;
function blockRect(i, j) { return { x0: roadLine(i) + R / 2, x1: roadLine(i + 1) - R / 2, z0: roadLine(j) + R / 2, z1: roadLine(j + 1) - R / 2 }; }
class Nav {
  constructor() {
    this.nodes = []; this.adj = []; const id = {};
    const add = (k, x, z) => { id[k] = this.nodes.length; this.nodes.push({ x, z }); this.adj.push([]); };
    const link = (a, b) => { const A = id[a], B = id[b]; if (A == null || B == null) return; const d = Math.hypot(this.nodes[A].x - this.nodes[B].x, this.nodes[A].z - this.nodes[B].z); this.adj[A].push([B, d]); this.adj[B].push([A, d]); };
    for (let i = GI0; i <= GI1; i++) for (let j = GJ0; j <= GJ1; j++) {
      const r = blockRect(i, j), k = `${i},${j},`;
      add(k + '00', r.x0 + O, r.z0 + O); add(k + '10', r.x1 - O, r.z0 + O); add(k + '11', r.x1 - O, r.z1 - O); add(k + '01', r.x0 + O, r.z1 - O);
    }
    for (let i = GI0; i <= GI1; i++) for (let j = GJ0; j <= GJ1; j++) {
      const k = `${i},${j},`;
      link(k + '00', k + '10'); link(k + '10', k + '11'); link(k + '11', k + '01'); link(k + '01', k + '00');
      link(k + '10', `${i + 1},${j},00`); link(k + '11', `${i + 1},${j},01`);
      link(k + '01', `${i},${j + 1},00`); link(k + '11', `${i},${j + 1},10`);
    }
    for (let j = GJ0; j <= GJ1; j++) {
      const r = blockRect(GI1, j);
      add(`p${j}a`, PX, r.z0 + O); add(`p${j}b`, PX, r.z1 - O);
      link(`${GI1},${j},10`, `p${j}a`); link(`${GI1},${j},11`, `p${j}b`); link(`p${j}a`, `p${j}b`);
      if (j > GJ0) link(`p${j - 1}b`, `p${j}a`);
    }
  }
  nearest(x, z) { let b = 0, bd = 1e18; this.nodes.forEach((n, i) => { const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; b = i; } }); return b; }
  route(ax, az, bx, bz) {
    const s = this.nearest(ax, az), t = this.nearest(bx, bz), n = this.nodes.length;
    const dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
    dist[s] = 0;
    for (;;) {
      let u = -1, bd = Infinity; for (let i = 0; i < n; i++) if (!done[i] && dist[i] < bd) { bd = dist[i]; u = i; }
      if (u < 0 || u === t) break;
      done[u] = 1;
      for (const [v, w] of this.adj[u]) if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; prev[v] = u; }
    }
    const pts = []; for (let c = t; c >= 0; c = prev[c]) { pts.unshift({ x: this.nodes[c].x, z: this.nodes[c].z }); if (c === s) break; }
    pts.push({ x: bx, z: bz });
    const A = { x: ax, z: az };
    // não volta para trás: corta o primeiro nó se o segundo fica mais perto do início; idem com o último antes do destino
    const back = (p, q, r) => (q.x - p.x) * (r.x - q.x) + (q.z - p.z) * (r.z - q.z) < 0;   // em q o caminho dá meia-volta
    if (pts.length >= 3 && back(A, pts[0], pts[1])) pts.shift();
    if (pts.length >= 3 && back(pts[pts.length - 3], pts[pts.length - 2], pts[pts.length - 1])) pts.splice(pts.length - 2, 1);
    return pts;
  }
  randomNear(x, z, r0, r1) {
    const c = this.nodes.filter((n) => { const d = Math.hypot(n.x - x, n.z - z); return d > r0 && d < r1; });
    return c.length ? pick(c) : this.nodes[this.nearest(x, z)];
  }
}

// Parada na guia: rua mais próxima de um ponto, na faixa da direita encostada na calçada do ponto
export function curbStop(x, z) {
  const i = Math.floor((x + 140 + P * 10) / P) - 10, j = Math.floor((z + 140 + P * 10) / P) - 10;   // roadLine(k) = -140 + 56k
  const kx = [i, i + 1], kz = [j, j + 1];
  const opts = [];
  for (const k of kx) {
    if (k < GI0 || k > GI1 + 1) continue;
    const X = roadLine(k), side = x < X ? -1 : 1;   // calçada a oeste (-1) ou leste (+1) da rua
    const dir = side < 0 ? [0, 1] : [0, -1];
    const zz = Math.max(roadLine(j) + 13, Math.min(roadLine(j + 1) - 13, z));
    const node = dir[1] > 0 ? [k, j] : [k, j + 1];
    if (node[1] < GJ0 || node[1] > GJ1 + 1) continue;
    opts.push({ d: Math.abs(x - X), node, dir, stop: V2(X + side * LANE, zz), walk: { x: X + side * (R / 2 + 0.9), z: zz } });
  }
  for (const l of kz) {
    if (l < GJ0 || l > GJ1 + 1) continue;
    const Z = roadLine(l), side = z < Z ? -1 : 1;
    const dir = side < 0 ? [-1, 0] : [1, 0];      // direita de (-1,0) = (0,-1) (norte); de (1,0) = (0,1)
    const xx = Math.max(roadLine(i) + 13, Math.min(roadLine(i + 1) - 13, x));
    const node = dir[0] > 0 ? [i, l] : [i + 1, l];
    if (node[0] < GI0 || node[0] > GI1 + 1) continue;
    opts.push({ d: Math.abs(z - Z), node, dir, stop: V2(xx, Z + side * LANE), walk: { x: xx, z: Z + side * (R / 2 + 0.9) } });
  }
  opts.sort((a, b) => a.d - b.d);
  return opts[0] || null;
}

// ---------------------------------------------------------------------------------------------
// Texturas e objetos de mão
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
const badgeTex = () => canvasTex(128, 128, (g) => {
  g.fillStyle = '#d8b54a'; g.beginPath();
  for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? 26 : 58; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); }
  g.closePath(); g.fill(); g.strokeStyle = '#8a6a1a'; g.lineWidth = 4; g.stroke();
  g.fillStyle = '#1c2a4a'; g.font = 'bold 18px Inter, Arial'; g.textAlign = 'center'; g.fillText('PPM', 64, 71);
});
const textTex = (text, sub, bg, fg, w = 1024, h = 256) => canvasTex(w, h, (g) => {
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `bold ${Math.round(h * (sub ? 0.42 : 0.6))}px Anton, Impact, Arial Black, sans-serif`; g.fillText(text, w / 2, sub ? h * 0.38 : h / 2, w * 0.94);
  if (sub) { g.font = `bold ${Math.round(h * 0.2)}px Inter, Arial`; g.fillText(sub, w / 2, h * 0.78, w * 0.94); }
});

function makeItem(kind) {
  const g = new THREE.Group(), M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...o });
  if (kind === 'burger') {
    const bun = M('#d39a4e');
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), bun); top.scale.y = 0.7; top.position.y = 0.025; g.add(top);
    const pat = new THREE.Mesh(new THREE.CylinderGeometry(0.057, 0.057, 0.018, 14), M('#4a2a18')); pat.position.y = 0.012; g.add(pat);
    const let_ = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.006, 14), M('#5aa03a')); let_.position.y = 0.024; g.add(let_);
    const bot = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.022, 14), bun); bot.position.y = -0.004; g.add(bot);
    const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.058, 0.04, 14, 1, true), M('#b8262e', { side: THREE.DoubleSide })); wrap.position.y = -0.005; g.add(wrap);
  } else if (kind === 'soda') {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.031, 0.14, 14), M('#b8262e')); g.add(cup);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.012, 14), M('#f2f2f2')); lid.position.y = 0.074; g.add(lid);
    const straw = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.12, 6), M('#ffd21a')); straw.position.set(0.01, 0.12, 0); straw.rotation.z = 0.15; g.add(straw);
  } else if (kind === 'coco') {
    const c = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 10), M('#4f8a2a', { roughness: 0.5 })); c.scale.y = 1.1; g.add(c);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.01, 10), M('#e8e2c8')); top.position.y = 0.08; g.add(top);
    const straw = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.16, 6), M('#ff4fa3')); straw.position.set(0.01, 0.14, 0); straw.rotation.z = 0.2; g.add(straw);
  } else if (kind === 'wallet') {
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.025), M('#5a3a22', { roughness: 0.45 })); g.add(w);
  } else if (kind === 'bag') {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.09), M('#7a2a3a', { roughness: 0.5 })); b.position.y = -0.14; g.add(b);
    const s = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.008, 6, 14, Math.PI), M('#3a1a20')); s.position.y = -0.05; g.add(s);
  } else if (kind === 'contraband') {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.04), M('#e8e8e0')); g.add(p);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// ---------------------------------------------------------------------------------------------
// Corpo controlado: anda por uma lista de pontos, olha, anima, mostra placa de texto
class Body {
  constructor(police, m, x, z, h = 0) {
    this.P = police; this.m = m; this.x = x; this.z = z; this.h = h; this.speed = 0; this.want = 1.4;
    this.path = []; this.pose = null; this.lookAt = null; this.label = null; this.labelT = 0; this.hidden = false;
  }
  go(points, speed = 1.4) { this.path = points.map((p) => ({ x: p.x, z: p.z })); this.want = speed; }
  walkTo(x, z, speed = 1.4) { this.go(this.P.nav.route(this.x, this.z, x, z), speed); }
  get arrived() { return this.path.length === 0; }
  move(dt) {
    if (this.path.length) {
      const t = this.path[0], dx = t.x - this.x, dz = t.z - this.z, d = Math.hypot(dx, dz);
      if (d < 0.3) { this.path.shift(); }
      else {
        this.speed = damp(this.speed, this.want, 5, dt);
        const s = Math.min(d, this.speed * dt);
        this.x += dx / d * s; this.z += dz / d * s;
        this.h = angDamp(this.h, Math.atan2(dx, dz), 10, dt);
      }
    } else this.speed = damp(this.speed, 0, 8, dt);
    if (this.lookAt && !this.path.length) this.h = angDamp(this.h, Math.atan2(this.lookAt.x - this.x, this.lookAt.z - this.z), 8, dt);
  }
  say(title, sub, col = '#35b7ff', t = 4) {
    if (!this.label) { this.label = labelSprite(); this.label.scale.set(3.4, 0.85, 1); this.P.scene.add(this.label); }
    this.label.userData.draw(title, sub, col); this.labelT = t;
  }
  render(dt, cam) {
    if (this._f === this.P.frame) return; this._f = this.P.frame;   // uma vez por quadro
    const root = this.m.root;
    const d2 = (this.x - cam.x) ** 2 + (this.z - cam.z) ** 2;
    root.visible = !this.hidden && d2 < 80 * 80;
    root.position.set(this.x, heightAt(this.x, this.z), this.z); root.rotation.y = this.h;
    if (root.visible) this.m.animate(dt, { speed: this.speed, grounded: true, pose: this.pose });
    if (this.label) {
      this.labelT -= dt;
      this.label.visible = this.labelT > 0 && !this.hidden && d2 < 45 * 45;
      this.label.position.set(this.x, root.position.y + 2.45, this.z);
    }
  }
  dispose() { if (this.label) { this.label.removeFromParent(); this.label = null; } }
}

const POLICE_LOOK = () => ({ skin: pick(SKIN_TONES2), shirt: '#22365c', pants: '#18213a', longPants: true, longSleeve: false, shoes: '#111114', hair: pick(['#16110e', '#2b1d14', '#3a3a3a']), denim: false, pattern: 0 });
const BANDIT_LOOK = () => ({ skin: pick(SKIN_TONES2), shirt: pick(['#1d1f24', '#2a2d33', '#3b3f2a']), pants: pick(['#1d1e22', '#2c4a78']), longPants: true, longSleeve: true, shoes: '#16161a', hair: '#16110e', denim: Math.random() < 0.5, pattern: 0 });
const ILLEGAL = ['arma sem registro', 'drogas', 'celular roubado', 'faca escondida'];

// =============================================================================================
export class Police {
  constructor(scene, world, vehicles, assets, npcs, { low = false, toast = () => {} } = {}) {
    this.scene = scene; this.world = world; this.vehicles = vehicles; this.assets = assets; this.npcs = npcs; this.low = low; this.toast = toast;
    this.nav = new Nav();
    this.zones = []; this.officers = []; this.bandits = []; this.cars = []; this.events = [];
    this.badge = badgeTex();
    this.buildStation();
    this.buildKiosk();
    for (let k = 0; k < (low ? 2 : 3); k++) this.spawnOfficer(k);
    for (let k = 0; k < (low ? 1 : 2); k++) this.spawnBandit();
    for (let k = 0; k < (low ? 1 : 2); k++) this.spawnCar(k);
  }

  // ------------------------------------------------------------------ delegacia
  buildStation() {
    const blk = blockRect(POLICE_BLOCK.i, POLICE_BLOCK.j), y = CURB;
    const b = new Batcher(), std = (o) => new THREE.MeshStandardMaterial(o);
    const wallM = std({ map: TX.plasterTexture(51), color: '#f1f0ec', roughness: 0.9 }), blue = std({ color: '#1f3f8a', roughness: 0.6 });
    const inner = std({ color: '#dfe3e6', roughness: 0.9 }), floorM = std({ map: TX.concreteTextures(5, '#c9cdd0').map, roughness: 0.5 });
    const asphalt = std({ map: TX.asphaltTextures().map, roughness: 0.9 }), lineM = std({ color: '#f4f4f4', roughness: 0.8 });
    const steel = std({ color: '#5d646d', metalness: 0.8, roughness: 0.35 }), dark = std({ color: '#2a2d33', roughness: 0.6 });
    const glass = new THREE.MeshPhysicalMaterial({ color: '#9fc3d6', transparent: true, opacity: 0.3, roughness: 0.05, depthWrite: false });
    glass.userData.noCast = true;
    const lampM = std({ color: '#ffffff', emissive: '#e8f2ff', emissiveIntensity: 1.2 });
    const col = this.world.colliders;
    const X0 = blk.x0 + 3.5, X1 = blk.x1 - 3.5;   // área interna (sem calçada)
    // estacionamento
    const LZ0 = blk.z0 + 3.5, LZ1 = LZ0 + 13;
    b.add(asphalt, boxGeo(X1 - X0, 0.02, LZ1 - LZ0, ['py'], { su: 8, sv: 8 }), (X0 + X1) / 2, y + 0.01, (LZ0 + LZ1) / 2);
    for (let x = X0 + 4; x < X1 - 2; x += 4) b.add(lineM, boxGeo(0.12, 0.01, 4.5, ['py']), x, y + 0.025, LZ1 - 2.6);
    b.add(asphalt, boxGeo(3.6, 0.02, 7, ['py'], { su: 2, sv: 2 }), blk.x1 - 1.75, y + 0.012, LZ0 + 5.5);   // rampa leste
    b.add(asphalt, boxGeo(3.6, 0.02, 7, ['py'], { su: 2, sv: 2 }), blk.x0 + 1.75, y + 0.012, LZ0 + 5.5);   // rampa oeste
    // prédio
    const BX0 = X0 + 1.5, BX1 = X1 - 1.5, BZ0 = LZ1 + 1.5, BZ1 = blk.z1 - 4.5, H = 4.4, t = 0.3, cx = (BX0 + BX1) / 2;
    this.st = { BX0, BX1, BZ0, BZ1, cx, LZ0, LZ1, blk, H };
    const wallSeg = (x0, x1, z0, z1, h0 = 0, h1 = H, m = wallM, collide = true) => {
      b.add(m, boxGeo(x1 - x0, h1 - h0, z1 - z0, ALL, { su: 2, sv: 2 }), (x0 + x1) / 2, y + (h0 + h1) / 2, (z0 + z1) / 2);
      if (collide) col.push({ x0, x1, z0, z1, y1: y + h1 });
    };
    const door = 2.2;
    // fachada (norte) com porta de vidro e janelas
    wallSeg(BX0, cx - door / 2, BZ0, BZ0 + t); wallSeg(cx + door / 2, BX1, BZ0, BZ0 + t);
    wallSeg(cx - door / 2, cx + door / 2, BZ0, BZ0 + t, 2.7, H, wallM, false);
    for (const wx of [BX0 + 4, BX0 + 9, BX1 - 9, BX1 - 4]) { b.add(glass, boxGeo(2.6, 1.4, 0.06, ALL), wx, y + 1.9, BZ0 - 0.01); b.add(dark, boxGeo(2.8, 0.12, 0.2, ALL), wx, y + 1.15, BZ0 - 0.05); }
    wallSeg(BX0, BX1, BZ1 - t, BZ1); wallSeg(BX0, BX0 + t, BZ0, BZ1); wallSeg(BX1 - t, BX1, BZ0, BZ1);
    // faixa azul e letreiro
    b.add(blue, boxGeo(BX1 - BX0 + 0.1, 0.5, BZ1 - BZ0 + 0.1, ['px', 'nx', 'pz', 'nz']), cx, y + 3.3, (BZ0 + BZ1) / 2);
    b.add(dark, boxGeo(BX1 - BX0 + 0.6, 0.35, BZ1 - BZ0 + 0.6, ALL), cx, y + H + 0.17, (BZ0 + BZ1) / 2);
    const sign = textTex('DELEGACIA DE POLÍCIA', '1º DISTRITO · PORTO PALMEIRA', '#1f3f8a', '#ffffff');
    const signM = std({ map: sign, emissiveMap: sign, emissive: '#ffffff', emissiveIntensity: 0.5 });
    b.add(signM, boxGeo(11, 2.75, 0.2, ['nz'], { su: 11, sv: 2.75 }), cx, y + H + 1.7, BZ0 + 0.3);
    b.add(dark, boxGeo(11.3, 3, 0.15, ALL), cx, y + H + 1.7, BZ0 + 0.45);
    for (const s of [-1, 1]) { b.add(std({ color: '#2a5cff', emissive: '#2a5cff', emissiveIntensity: 2 }), boxGeo(0.3, 0.5, 0.3, ALL), cx + s * 1.8, y + 2.6, BZ0 - 0.2); }
    // marquise sobre a porta
    b.add(dark, boxGeo(4.5, 0.18, 2.2, ALL), cx, y + 2.95, BZ0 - 1.0);
    // interior: piso, teto, recepção
    b.add(floorM, boxGeo(BX1 - BX0 - 2 * t, 0, BZ1 - BZ0 - 2 * t, ['py'], { su: 3, sv: 3 }), cx, y + 0.02, (BZ0 + BZ1) / 2);
    b.add(inner, boxGeo(BX1 - BX0 - 2 * t, 0.02, BZ1 - BZ0 - 2 * t, ['ny']), cx, y + H - 0.01, (BZ0 + BZ1) / 2);
    col.push({ x0: BX0, x1: BX1, z0: BZ0, z1: BZ1, y0: y + H - 0.05, y1: y + H + 0.6, camOnly: true });
    const WZ = BZ0 + 9;   // parede interna entre recepção e carceragem
    const desk = std({ color: '#3b4f7a', roughness: 0.5 }), top = std({ color: '#e8e4da', roughness: 0.4 });
    b.add(desk, boxGeo(5, 1.1, 0.7, ALL), cx - 4, y + 0.55, BZ0 + 5); b.add(top, boxGeo(5.2, 0.06, 0.9, ALL), cx - 4, y + 1.13, BZ0 + 5);
    col.push({ x0: cx - 6.6, x1: cx - 1.4, z0: BZ0 + 4.6, z1: BZ0 + 5.4, y1: y + 1.2 });
    for (let k = 0; k < 3; k++) { b.add(dark, boxGeo(1.8, 0.45, 0.5, ALL), cx + 4 + k * 0.0, y + 0.23, BZ0 + 2 + k * 2.2); }
    const flag = textTex('★ PPM ★', null, '#1f3f8a', '#ffffff', 512, 256);
    b.add(std({ map: flag }), boxGeo(2.4, 1.2, 0.05, ['nz'], { su: 2.4, sv: 1.2 }), cx - 4, y + 2.6, WZ - 0.05);
    // parede da carceragem com porta
    wallSeg(BX0, cx - 0.9, WZ, WZ + 0.2, 0, H, inner); wallSeg(cx + 0.9, BX1, WZ, WZ + 0.2, 0, H, inner);
    wallSeg(cx - 0.9, cx + 0.9, WZ, WZ + 0.2, 2.4, H, inner, false);
    // celas: 3 ao fundo, grades na frente com portão que desliza
    const CZ = WZ + 4.2, cw = (BX1 - BX0 - 2 * t) / 3;
    this.cells = [];
    const barGeo = new THREE.CylinderGeometry(0.025, 0.025, 2.7, 6);
    for (let c = 0; c < 3; c++) {
      const x0 = BX0 + t + c * cw, x1 = x0 + cw, gx = (x0 + x1) / 2;
      if (c > 0) wallSeg(x0 - 0.1, x0 + 0.1, CZ, BZ1 - t, 0, H, inner);
      const gate0 = gx - 0.7, gate1 = gx + 0.7;
      for (let x = x0 + 0.15; x < x1 - 0.1; x += 0.16) if (x < gate0 || x > gate1) b.add(steel, barGeo, x, y + 1.35, CZ);
      b.add(steel, boxGeo(cw, 0.08, 0.08, ALL), gx, y + 2.72, CZ); b.add(steel, boxGeo(cw, 0.08, 0.08, ALL), gx, y + 0.1, CZ);
      col.push({ x0, x1: gate0, z0: CZ - 0.08, z1: CZ + 0.08, y1: y + 2.8 }, { x0: gate1, x1, z0: CZ - 0.08, z1: CZ + 0.08, y1: y + 2.8 });
      // portão (malha separada para poder mover)
      const gate = new THREE.Group();
      for (let x = -0.62; x <= 0.62; x += 0.155) { const m = new THREE.Mesh(barGeo, steel); m.position.set(x, 1.35, 0); gate.add(m); }
      const fr = new THREE.Mesh(boxGeo(1.4, 0.08, 0.08, ALL), steel); fr.position.y = 1.4; gate.add(fr);
      gate.position.set(gx, y, CZ + 0.12); this.scene.add(gate);
      const gcol = { x0: gate0, x1: gate1, z0: CZ - 0.08, z1: CZ + 0.2, y1: y + 2.8 }; col.push(gcol);
      // cama de concreto e vaso
      b.add(std({ color: '#b9bcbf', roughness: 0.9 }), boxGeo(cw - 1.2, 0.5, 0.9, ALL), gx, y + 0.25, BZ1 - t - 0.5);
      b.add(std({ color: '#f4f4f4', roughness: 0.3 }), boxGeo(0.45, 0.45, 0.55, ALL), x1 - 0.5, y + 0.23, BZ1 - t - 1.6);
      b.add(lampM, boxGeo(0.9, 0.04, 0.4, ['ny']), gx, y + H - 0.04, (CZ + BZ1) / 2);
      this.cells.push({ gx, x0, x1, z: CZ, inZ: (CZ + BZ1) / 2 + 0.3, gate, gcol, open: 0, want: 0, occ: [] });
    }
    for (const lx of [cx - 5, cx, cx + 5]) b.add(lampM, boxGeo(1.6, 0.04, 0.4, ['ny']), lx, y + H - 0.04, BZ0 + 4);
    b.add(lampM, boxGeo(6, 0.04, 0.3, ['ny']), cx, y + H - 0.04, WZ + 2);
    b.build(this.scene);
    this.world.mapData.buildings.push({ x: cx, z: (BZ0 + BZ1) / 2, w: BX1 - BX0, d: BZ1 - BZ0, h: H + 1, police: true });
    this.zones.push({ x0: BX0, x1: BX1, z0: BZ0, z1: BZ1, lights: [new THREE.Vector3(cx - 5, y + 3.3, BZ0 + 4), new THREE.Vector3(cx + 5, y + 3.3, BZ0 + 4), new THREE.Vector3(cx, y + 3.3, WZ + 2), ...this.cells.map((c) => new THREE.Vector3(c.gx, y + 3.3, c.inZ))], li: 2.2, kind: 'police' });
    // pontos de caminhada
    this.st.door = { x: cx, z: BZ0 - 1.2 }; this.st.inside = { x: cx, z: BZ0 + 2.5 }; this.st.wdoor = { x: cx, z: WZ + 1.2 }; this.st.corr = CZ - 1.3; this.st.WZ = WZ;
    this.st.parks = [X1 - 5, X1 - 11, X1 - 17, X1 - 23].map((x) => ({ x, z: LZ1 - 3.2, busy: false }));
    this.st.laneZ = LZ0 + 3.2;
  }
  zoneAt(p) { return this.zones.find((z) => p.x > z.x0 && p.x < z.x1 && p.z > z.z0 && p.z < z.z1) || null; }

  // ------------------------------------------------------------------ quiosque de água de coco (calçadão)
  buildKiosk() {
    const x = PROM_X0 + 4.6, z = -62, y = CURB, b = new Batcher(), std = (o) => new THREE.MeshStandardMaterial(o);
    const wood = std({ color: '#8a5a32', roughness: 0.7 }), green = std({ color: '#2f8a4a', roughness: 0.6 });
    b.add(wood, boxGeo(1.4, 1.05, 2.6, ALL), x + 0.3, y + 0.52, z);
    b.add(std({ color: '#f2e6c8', roughness: 0.5 }), boxGeo(1.6, 0.06, 2.8, ALL), x + 0.3, y + 1.08, z);
    for (const s of [-1, 1]) b.add(wood, boxGeo(0.08, 2.3, 0.08, ALL), x + 0.9, y + 1.15, z + s * 1.25);
    b.add(green, boxGeo(2.2, 0.12, 3.4, ALL), x + 0.4, y + 2.35, z);
    const t = textTex('ÁGUA DE COCO', 'GELADA · SUCOS NATURAIS', '#2f8a4a', '#ffffff', 1024, 256);
    b.add(std({ map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: 0.35 }), boxGeo(0.06, 0.7, 2.8, ['nx'], { su: 2.8, sv: 0.7 }), x - 0.5, y + 2.8, z);
    for (let k = 0; k < 6; k++) b.add(std({ color: '#4f8a2a' }), new THREE.SphereGeometry(0.11, 10, 8), x + 0.1 + (k % 2) * 0.25, y + 1.2, z - 0.9 + k * 0.33);
    b.build(this.scene);
    this.world.colliders.push({ x0: x - 0.4, x1: x + 1.0, z0: z - 1.3, z1: z + 1.3, y1: y + 1.1 });
    const vendor = createHuman(this.assets.manGeoLo, { look: { skin: '#b97c56', shirt: '#f5a65b', pants: '#e8e2d2', longPants: false, longSleeve: false, shoes: '#7a4a2a', hair: '#16110e' } });
    vendor.setOutfit({ cap: { color: '#2f8a4a' } });
    vendor.root.position.set(x + 0.95, y, z); vendor.root.rotation.y = -Math.PI / 2; this.scene.add(vendor.root);
    this.kiosk = { x, z, buy: { x: x - 0.95, z }, vendor };
    this.burger = { out: { x: 91.6, z: 11.5 }, inside: { x: 95.4, z: 11.5 }, buy: { x: 103.1, z: 10.5 }, eat: { x: 89.5, z: 13.5 } };
  }

  // ------------------------------------------------------------------ pessoas
  human(look, cap = null, logo = null) {
    const m = createHuman(this.assets.manGeoLo, { look });
    if (cap) m.setOutfit({ cap }); if (logo) m.setOutfit({ logo });
    this.scene.add(m.root);
    return m;
  }
  homeNear(x, z) { return this.nav.randomNear(x, z, 40, 130); }

  spawnOfficer(k) {
    const look = POLICE_LOOK();
    const m = this.human(look, { color: '#18233a', logo: this.badge }, this.badge);
    const start = this.nav.nodes[this.nav.nearest(40 + k * 30, 40 - k * 25)];
    const o = new Body(this, m, start.x, start.z);
    Object.assign(o, { kind: 'officer', id: k + 1, look, state: 'patrol', t: 0, hunger: rnd(35, 85), thirst: rnd(30, 90), friskCd: rnd(20, 45), home: start, item: null });
    this.officers.push(o);
    this.patrol(o);
  }
  patrol(o) {
    o.state = 'patrol'; o.pose = null; o.lookAt = null;
    const tgt = this.nav.randomNear(o.home.x, o.home.z, 15, 70);
    o.walkTo(tgt.x, tgt.z, 1.35);
  }
  spawnBandit() {
    const look = BANDIT_LOOK();
    const m = this.human(look, Math.random() < 0.6 ? { color: '#111114' } : null);
    const b = new Body(this, m, 0, 0);
    Object.assign(b, { kind: 'bandit', look, state: 'hidden', t: rnd(10, 25), hidden: true, victim: null, loot: null });
    this.bandits.push(b);
  }

  spawnCar(k) {
    const T = this.vehicles;
    const name = ['st_4', 'st_5', 'st_3', 'st_1'].find((n) => this.assets.vehicles[n]) || Object.keys(this.assets.vehicles)[0];
    const car = T.spawnTraffic(name);
    if (!car) return;
    car.police = true;
    const look = POLICE_LOOK();
    T.setDriver(car, true, false, look);
    this.livery(car);
    this.cars.push({ car, id: k + 1, state: 'patrol', look, job: null, seats: {} });
  }
  livery(car) {
    const T = car.T, top = (car.seat.position.y + 1.25 * (car.seat.userData.scale || 0.8)) || T.H;
    const roof = Math.min(T.H, Math.max(top, T.H * 0.85));
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.1, 0.32), new THREE.MeshStandardMaterial({ color: '#1a1a1e', roughness: 0.4 }));
    g.add(base);
    const red = new THREE.MeshStandardMaterial({ color: '#ff2020', emissive: '#ff1010', emissiveIntensity: 0.2, transparent: true, opacity: 0.92 });
    const blue = new THREE.MeshStandardMaterial({ color: '#2040ff', emissive: '#1030ff', emissiveIntensity: 0.2, transparent: true, opacity: 0.92 });
    const lr = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.13, 0.28), red); lr.position.set(0.28, 0.1, 0); g.add(lr);
    const lb = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.13, 0.28), blue); lb.position.set(-0.28, 0.1, 0); g.add(lb);
    const txt = textTex('POLÍCIA', null, '#ffffff', '#1f3f8a', 512, 128);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.16), new THREE.MeshStandardMaterial({ map: txt, roughness: 0.6 }));
    plate.position.set(0, 0.04, 0.165); g.add(plate);
    const plate2 = plate.clone(); plate2.position.z = -0.165; plate2.rotation.y = Math.PI; g.add(plate2);
    g.position.set(0, roof + 0.06, -0.1);
    car.chassis.add(g);
    // faixas laterais "POLÍCIA" nas portas
    const side = textTex('POLÍCIA', '190', '#ffffff', '#1f3f8a', 1024, 256);
    const sm = new THREE.MeshStandardMaterial({ map: side, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 });
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(T.L * 0.42, T.L * 0.42 / 4), sm);
      p.position.set(s * (T.W / 2 - 0.035), T.H * 0.42, 0); p.rotation.y = s * Math.PI / 2; car.chassis.add(p);
    }
    car.siren = { red, blue, on: false, t: 0 };
  }

  // passageiros (bustos) no carro
  seat(c, who, slot, look) {
    const car = c.car;
    if (c.seats[slot]) { c.seats[slot].removeFromParent(); c.seats[slot] = null; }
    if (!who) return;
    const g = new THREE.Group(), s = car.seat;
    g.position.set(-s.position.x, s.position.y, s.position.z - (slot === 'back' ? 0.95 : 0));
    const bust = createDriver({ scale: s.userData.scale || 0.8, look }); g.add(bust);
    car.chassis.add(g); c.seats[slot] = g;
  }
  sideOf(car, local) {   // ponto ao lado do carro (coordenadas locais → mundo)
    const c = Math.cos(car.heading), s = Math.sin(car.heading);
    return { x: car.x + local.x * c + local.z * s, z: car.z - local.x * s + local.z * c };
  }

  // ------------------------------------------------------------------ viaturas
  freeCar(x, z) {
    let best = null, bd = 1e9;
    for (const c of this.cars) if (c.state === 'patrol' && c.car.traffic) { const d = Math.hypot(c.car.x - x, c.car.z - z); if (d < bd) { bd = d; best = c; } }
    return best;
  }
  carRouteTo(c, nodeTo, dirTo, extra = [], stops = []) {
    const car = c.car, tr = car.traffic;
    let from, dir;
    if (tr) { dir = [tr.dx, tr.dz]; from = [tr.ix + tr.dx, tr.iz + tr.dz]; }
    else { dir = c.lastDir || [0, -1]; from = c.lastNode; }
    const r = routeTo(from, dir, nodeTo, dirTo) || { pts: [], stops: [] };
    car.traffic = null; car.mission = true; car.parked = false;
    c.path = { car, path: makePath([[V2(car.x, car.z)], r.pts, extra], r.stops.concat(stops)), wait: 0, siren: !!(car.siren && car.siren.on) };
    c.endNode = nodeTo; c.endDir = dirTo;
  }
  dispatch(c, cs, onArrive) {
    c.state = 'toPickup'; c.cs = cs;
    this.carRouteTo(c, cs.node, cs.dir, [V2(cs.stop.x, cs.stop.z)]);
    c.lastNode = [cs.node[0] + cs.dir[0], cs.node[1] + cs.dir[1]]; c.lastDir = cs.dir;
    c.onArrive = onArrive;
  }
  toStation(c, onArrive) {
    const st = this.st, spot = st.parks.find((p) => !p.busy) || st.parks[0]; spot.busy = true; c.spot = spot;
    const ex = roadLine(POLICE_BLOCK.i + 1) - LANE;
    c.state = 'toStation';
    this.carRouteTo(c, [POLICE_BLOCK.i + 1, POLICE_BLOCK.j], [0, 1], [V2(ex, st.LZ0 + 0.5), V2(ex - 2.5, st.laneZ), V2(spot.x + 7, st.laneZ), V2(spot.x + 3, spot.z - 0.6), V2(spot.x, spot.z)]);
    c.onArrive = onArrive;
  }
  fromStation(c, cs, onArrive) {
    const st = this.st, wx = roadLine(POLICE_BLOCK.i) + LANE;
    if (c.spot) c.spot.busy = false;
    const car = c.car;
    car.mission = true;
    const lead = [V2(car.x, car.z), V2(car.x - 5, st.laneZ), V2(st.blk.x0 + 3, st.laneZ), V2(wx + 1.2, st.LZ0 + 0.8)];
    const node = [POLICE_BLOCK.i, POLICE_BLOCK.j], dir = [0, -1];
    if (cs) {
      const r = routeTo(node, dir, cs.node, cs.dir) || { pts: [], stops: [] };
      c.path = { car, path: makePath([lead, r.pts, [V2(cs.stop.x, cs.stop.z)]], r.stops), wait: 0 };
      c.endNode = cs.node; c.endDir = cs.dir;
    } else {
      c.path = { car, path: makePath([lead, [V2(wx, roadLine(POLICE_BLOCK.j) - 9)]]), wait: 0 };
      c.endNode = node; c.endDir = dir;
    }
    c.state = 'returning'; c.onArrive = onArrive;
  }
  // devolve a viatura ao trânsito a partir da rua onde está parada
  release(c) {
    const car = c.car, V = this.vehicles, [ix, iz] = c.endNode, [dx, dz] = c.endDir;
    const tr = { ix, iz, dx, dz, seg: null, s: 0, wait: 0, ignore: 0, cruise: 9 };
    V.buildStraight(tr);
    const a = tr.seg.a, b = tr.seg.b, ab = b.clone().sub(a);
    tr.s = Math.max(0, Math.min(tr.seg.len - 1, (car.x - a.x) * ab.x / ab.length() + (car.z - a.y) * ab.y / ab.length()));
    car.traffic = tr; car.mission = false; car.speed = 3; c.state = 'patrol'; c.path = null;
    if (car.siren) car.siren.on = false;
  }

  // ------------------------------------------------------------------ eventos
  near(x, z, r) { const c = this.cam; return c && (c.x - x) ** 2 + (c.z - z) ** 2 < r * r; }
  news(x, z, msg) { if (this.near(x, z, 90)) this.toast(msg); }

  // ------------------------------------------------------------------ prisão: algemar e levar
  arrest(o, prisoner, reason) {
    o.state = 'arresting'; o.t = 0; o.prisoner = prisoner; o.reason = reason; o.path = [];
    prisoner.pose = 'hands-up'; prisoner.path = []; prisoner.lookAt = { x: o.x, z: o.z };
    o.say('VOCÊ ESTÁ PRESO!', reason, '#ff3b3b', 4);
    o.pose = 'point';
    this.news(o.x, o.z, `🚓 <b>Polícia prendeu</b> ${prisoner.kind === 'bandit' ? 'um ladrão' : 'um suspeito'} (${reason})`);
  }
  // o preso anda na frente, o policial logo atrás segurando
  escortStep(o, dt) {
    const p = o.prisoner; if (!p) return;
    p.move(dt);
    const fx = Math.sin(p.h), fz = Math.cos(p.h);
    const tx = p.x - fx * 0.7 + fz * 0.3, tz = p.z - fz * 0.7 - fx * 0.3;
    const d = Math.hypot(tx - o.x, tz - o.z);
    if (d > 0.05) { const s = Math.min(d, Math.max(p.speed, 1.2) * dt * 1.4); o.x += (tx - o.x) / d * s; o.z += (tz - o.z) / d * s; }
    o.h = angDamp(o.h, p.h, 8, dt); o.speed = p.speed;
  }
  callCar(o) {
    const p = o.prisoner, cs = curbStop(o.x, o.z), c = cs && this.freeCar(o.x, o.z);
    if (!c) { o.state = 'walkToStation'; p.walkTo(this.st.door.x, this.st.door.z, 1.2); o.say('Sem viatura livre', 'levando a pé para a delegacia', '#35b7ff', 4); return; }
    o.car = c; c.job = { officer: o };
    o.state = 'toCurb'; p.go([cs.walk], 1.1);
    c.car.siren.on = true;
    this.dispatch(c, cs, () => { c.state = 'waiting'; });
    o.say('Central, viatura ' + (190 + c.id) + '…', 'preso para transporte', '#35b7ff', 4);
  }
  board(o) {
    const c = o.car, p = o.prisoner;
    this.seat(c, p, 'back', p.look); this.seat(c, o, 'front', o.look);
    p.hidden = true; o.hidden = true; o.pose = null;
    this.toStation(c, () => { c.state = 'atStation'; this.unload(o); });
    o.state = 'riding';
  }
  unload(o) {
    const c = o.car, p = o.prisoner, car = c.car;
    this.seat(c, null, 'back'); this.seat(c, null, 'front');
    const a = this.sideOf(car, { x: 1.4, z: -0.8 }), b = this.sideOf(car, { x: 1.4, z: 0.5 });
    p.x = a.x; p.z = a.z; o.x = b.x; o.z = b.z; p.hidden = false; o.hidden = false;
    this.toCell(o);
  }
  toCell(o) {
    const p = o.prisoner, st = this.st;
    const cell = this.cells.reduce((a, b) => (b.occ.length < a.occ.length ? b : a));
    o.cell = cell;
    p.go([{ x: st.cx, z: st.BZ0 - 1.5 }, st.door, st.inside, { x: st.cx, z: st.WZ - 1 }, st.wdoor, { x: cell.gx, z: st.corr }], 1.15);
    o.state = 'toCell';
  }
  jail(o) {
    const p = o.prisoner, cell = o.cell;
    cell.want = 1; p.go([{ x: cell.gx, z: cell.z + 0.6 }, { x: cell.gx + rnd(-1.2, 1.2), z: cell.inZ }], 1.0);
    p.state = 'jailed'; p.jailT = rnd(120, 200); p.cell = cell; cell.occ.push(p);
    p.pose = 'cuffed';
    o.state = 'lockup'; o.t = 0; o.prisoner = null; o.lookAt = { x: cell.gx, z: cell.z };
    this.jailed.push(p);
    this.news(o.x, o.z, '🔒 Preso colocado na cela da delegacia');
  }
  get jailed() { return this._jailed || (this._jailed = []); }

  // ------------------------------------------------------------------ assaltos
  robbery(b) {
    const v = b.victim;
    b.state = 'rob'; b.t = 0; b.path = []; b.pose = 'grab'; b.lookAt = v; b.looted = false;
    v.busy = { by: 'robbery' }; v.pose = 'hands-up';
    const vb = this.wrapNpc(v); vb.lookAt = { x: b.x, z: b.z }; vb.pose = 'hands-up';
    b.loot = makeItem(Math.random() < 0.5 ? 'wallet' : 'bag');
    v.m.hold && v.m.hold(b.loot, 1, 'upright', new THREE.Vector3(0, -0.02, 0));
    vb.say('SOCORRO! LADRÃO!', 'estão me assaltando', '#ff3b3b', 7);
    b.say('PASSA TUDO!', 'assalto', '#ff3b3b', 3);
    this.news(b.x, b.z, '🚨 <b>Assalto!</b> Um ladrão está roubando um pedestre');
    this.events.push({ x: b.x, z: b.z, t: 0, kind: 'robbery', bandit: b });
  }
  // pedestre (do main) controlado temporariamente
  wrapNpc(n) {
    if (n.body) return n.body;
    const body = new Body(this, n.m, n.x, n.z, n.h);
    body.kind = 'npc'; body.npc = n; body.look = n.m.look;
    n.body = body; return body;
  }
  freeNpc(n) {
    if (n.body) { n.body.dispose(); n.x = n.body.x; n.z = n.body.z; n.h = n.body.h; n.body = null; }
    n.busy = null; n.m.animate(0.016, { speed: 0, pose: null });
  }

  // =============================================================================================
  update(dt, ctx) {
    this.cam = ctx.cam; this.frame = (this.frame || 0) + 1;
    const player = ctx.player || ctx.driven || { x: 0, z: 0 };
    this.player = player;
    // portões das celas
    for (const c of this.cells) {
      c.open = damp(c.open, c.want, 4, dt);
      c.gate.position.x = c.gx + c.open * 1.35;
      c.gcol.y1 = c.open > 0.6 ? -10 : CURB + 2.8;
    }
    // giroflex
    for (const c of this.cars) {
      const s = c.car.siren; if (!s) continue;
      s.t += dt;
      const ph = Math.floor(s.t * 6) % 2;
      s.red.emissiveIntensity = s.on ? (ph ? 6 : 0.3) : 0.2; s.blue.emissiveIntensity = s.on ? (ph ? 0.3 : 6) : 0.2;
      if (c.path) { followPath(c.path, dt, this.vehicles, ctx.player, s.on ? 13 : 10); if (!c.path.path) { c.path = null; const cb = c.onArrive; c.onArrive = null; cb && cb(); } }
    }
    for (const o of this.officers) this.updateOfficer(o, dt);
    for (const b of this.bandits) this.updateBandit(b, dt);
    // presos nas celas
    for (let k = this.jailed.length - 1; k >= 0; k--) {
      const p = this.jailed[k];
      p.move(dt);
      if (p.arrived) { p.lookAt = { x: p.cell.gx, z: p.cell.z }; p.pose = null; }
      p.jailT -= dt;
      if (p.jailT < 4 && p.state === 'jailed') { p.cell.want = 1; p.state = 'leaving'; p.go([{ x: p.cell.gx, z: p.cell.z - 0.8 }, this.st.wdoor, this.st.inside, this.st.door, { x: this.st.cx, z: this.st.LZ0 - 2 }], 1.3); }
      if (p.state === 'leaving' && p.arrived) {
        p.cell.occ.splice(p.cell.occ.indexOf(p), 1); if (!p.cell.occ.some((q) => q.state === 'leaving')) p.cell.want = 0;
        this.jailed.splice(k, 1);
        if (p.kind === 'npc') this.freeNpc(p.npc);
        else { p.state = 'hidden'; p.hidden = true; p.t = rnd(30, 60); p.pose = null; }
      }
      if (p.state === 'jailed' && p.arrived && p.cell.want === 1 && !p.cell.occ.some((q) => q !== p && q.state !== 'jailed')) p.cell.want = 0;
      p.render(dt, this.cam);
    }
    // pedestres controlados
    for (const n of this.npcs) if (n.busy && n.body) { const bd = n.body; if (!bd.state) bd.move(dt); bd.render(dt, this.cam); n.x = bd.x; n.z = bd.z; }
    // policiais e bandidos
    for (const o of this.officers) o.render(dt, this.cam);
    for (const b of this.bandits) b.render(dt, this.cam);
  }

  // ------------------------------------------------------------------ comportamento do policial
  updateOfficer(o, dt) {
    o.t += dt;
    if (!['eating', 'drinking'].includes(o.state)) { o.hunger += dt * 100 / 260; o.thirst += dt * 100 / 200; }
    switch (o.state) {
      case 'patrol': {
        o.move(dt);
        if (o.arrived) this.patrol(o);
        // longe demais do jogador: muda a área de patrulha para perto dele (fora da vista)
        if (Math.hypot(o.x - this.player.x, o.z - this.player.z) > 260 && !this.near(o.x, o.z, 90)) {
          const n = this.homeNear(this.player.x, this.player.z); o.home = n; o.x = n.x; o.z = n.z; this.patrol(o); break;
        }
        // assalto por perto → persegue
        const ev = this.events.find((e) => e.kind === 'robbery' && !e.taken && e.bandit.state !== 'hidden' && Math.hypot(e.bandit.x - o.x, e.bandit.z - o.z) < 95);
        if (ev) { ev.taken = o; o.state = 'chase'; o.target = ev.bandit; o.say('PARADO! POLÍCIA!', 'perseguindo o ladrão', '#ff3b3b', 5); o.pose = 'point'; break; }
        if (o.hunger > 100) { o.state = 'toFood'; o.food = 'burger'; o.walkTo(this.burger.out.x, this.burger.out.z, 1.45); o.say('Policial com fome', 'indo comer na Coroa Burger', '#f5a65b', 5); break; }
        if (o.thirst > 100) { o.state = 'toFood'; o.food = 'coco'; o.walkTo(this.kiosk.buy.x, this.kiosk.buy.z, 1.45); o.say('Policial com sede', 'indo tomar água de coco', '#2bb3a8', 5); break; }
        o.friskCd -= dt;
        if (o.friskCd < 0) {
          o.friskCd = rnd(35, 70);
          const n = this.npcs.find((q) => !q.busy && this.near(q.x, q.z, 70) && Math.hypot(q.x - o.x, q.z - o.z) < 10);
          if (n) { n.busy = { by: 'frisk' }; const v = this.wrapNpc(n); v.lookAt = { x: o.x, z: o.z }; o.state = 'frisk'; o.t = 0; o.target = v; o.say('PARADO! REVISTA POLICIAL', 'mãos na cabeça', '#35b7ff', 4); }
        }
        break;
      }
      case 'chase': {
        const b = o.target;
        if (!b || b.state === 'hidden') { o.target = null; this.patrol(o); break; }
        o.path = [{ x: b.x, z: b.z }]; o.want = 5.3; o.move(dt);
        if (Math.hypot(b.x - o.x, b.z - o.z) < 1.3) {
          b.state = 'caught'; b.path = [];
          if (b.loot) { b.m.release && b.m.release(b.loot); b.loot = null; }
          this.arrest(o, b, 'roubo');
        }
        break;
      }
      case 'frisk': {
        const v = o.target, n = v.npc;
        const fx = Math.sin(v.h), fz = Math.cos(v.h);
        if (o.t < 1.2) { v.pose = 'hands-up'; v.lookAt = { x: v.x + (v.x - o.x), z: v.z + (v.z - o.z) }; o.path = [{ x: v.x - fx * 0.75, z: v.z - fz * 0.75 }]; o.want = 1.3; o.move(dt); }
        else { o.path = []; o.lookAt = { x: v.x, z: v.z }; o.move(dt); o.pose = 'frisk'; }
        if (o.t > 5.2 && !o.result) {
          o.result = Math.random() < 0.3 ? pick(ILLEGAL) : 'ok';
          if (o.result === 'ok') { o.say('Tudo certo', 'pode seguir, cidadão', '#3ddc84', 3); v.say('Obrigado, policial', '', '#3ddc84', 2.5); }
          else { o.say('ENCONTROU: ' + o.result.toUpperCase(), 'suspeito detido', '#ff3b3b', 4); const it = makeItem('contraband'); o.m.hold && o.m.hold(it, 1, 'upright'); o.evidence = it; }
        }
        if (o.t > 7) {
          const r = o.result; o.result = null; o.pose = null; o.lookAt = null;
          if (o.evidence) { o.m.release(o.evidence); o.evidence = null; }
          if (r === 'ok') { this.freeNpc(n); this.patrol(o); }
          else { v.state = 'caught'; this.arrest(o, v, r); }
        }
        break;
      }
      case 'arresting': {
        const p = o.prisoner; p.move(dt); o.move(dt);
        if (o.t > 1.4) p.pose = 'cuffed';
        if (o.t > 2.6) { o.pose = null; this.callCar(o); }
        break;
      }
      case 'toCurb': {
        this.escortStep(o, dt);
        const p = o.prisoner, c = o.car;
        if (p.arrived) { p.lookAt = { x: c.car.x, z: c.car.z }; }
        if (c.state === 'waiting' && p.arrived) {
          const door = this.sideOf(c.car, { x: -1.35, z: -0.9 });   // porta traseira do lado da calçada
          p.go([door], 1.1); o.state = 'boarding';
        }
        break;
      }
      case 'boarding': this.escortStep(o, dt); if (o.prisoner.arrived) this.board(o); break;
      case 'riding': {
        const car = o.car.car; o.x = car.x; o.z = car.z; o.prisoner.x = car.x; o.prisoner.z = car.z;
        break;
      }
      case 'walkToStation': this.escortStep(o, dt); if (o.prisoner.arrived) this.toCell(o); break;
      case 'toCell': this.escortStep(o, dt); if (o.prisoner.arrived) { o.cell.want = 1; o.t = 0; o.state = 'opening'; } break;
      case 'opening': o.prisoner.move(dt); o.lookAt = { x: o.cell.gx, z: o.cell.z }; o.move(dt); if (o.t > 1.2) this.jail(o); break;
      case 'lockup': {
        o.move(dt);
        if (o.t > 3.5) {
          o.lookAt = null;
          const c = o.car;
          if (c && c.state === 'atStation') {   // volta de viatura até a área de patrulha
            const back = this.sideOf(c.car, { x: -1.4, z: 0.3 });
            o.go([this.st.wdoor, this.st.inside, this.st.door, back], 1.4); o.state = 'toCar';
          } else { o.walkTo(o.home.x, o.home.z, 1.45); o.state = 'walkHome'; }
        }
        break;
      }
      case 'toCar': {
        o.move(dt);
        if (o.arrived) {
          const c = o.car; this.seat(c, o, 'front', o.look); o.hidden = true; o.state = 'riding';
          const cs = curbStop(o.home.x, o.home.z);
          this.fromStation(c, cs, () => {
            const w = cs ? cs.walk : this.sideOf(c.car, { x: -2, z: 0 });
            this.seat(c, null, 'front'); o.hidden = false; o.x = w.x; o.z = w.z; o.car = null; c.job = null;
            this.release(c); this.patrol(o);
          });
        }
        break;
      }
      case 'walkHome': o.move(dt); if (o.arrived) this.patrol(o); break;
      case 'toFood': {
        o.move(dt);
        if (o.arrived) {
          if (o.food === 'burger') { o.go([this.burger.inside, this.burger.buy], 1.2); o.state = 'enterShop'; }
          else { o.state = 'buying'; o.t = 0; o.lookAt = { x: this.kiosk.x + 1, z: this.kiosk.z }; o.say('Uma água de coco, por favor', 'comprando', '#2bb3a8', 3); }
        }
        break;
      }
      case 'enterShop': o.move(dt); if (o.arrived) { o.state = 'buying'; o.t = 0; o.lookAt = { x: this.burger.buy.x + 2, z: this.burger.buy.z }; o.say('Um Duplo Bacon e um refri', 'comprando lanche', '#f5a65b', 3); } break;
      case 'buying': {
        o.move(dt);
        if (o.t > 4) {
          o.item = makeItem(o.food === 'burger' ? 'burger' : 'coco');
          o.m.hold(o.item, 1, 'upright', new THREE.Vector3(0, 0.02, 0));
          if (o.food === 'burger') { o.go([this.burger.inside, this.burger.out, this.burger.eat], 1.2); o.state = 'toEat'; }
          else { o.go([{ x: this.kiosk.buy.x - 1.6, z: this.kiosk.buy.z + 1.5 }], 1.0); o.state = 'toEat'; }
        }
        break;
      }
      case 'toEat': o.move(dt); if (o.arrived) { o.state = o.food === 'burger' ? 'eating' : 'drinking'; o.t = 0; o.pose = 'eat'; o.say(o.food === 'burger' ? 'Comendo um lanche' : 'Bebendo água de coco', 'pausa rápida', o.food === 'burger' ? '#f5a65b' : '#2bb3a8', 4); } break;
      case 'eating': case 'drinking': {
        o.move(dt);
        if (o.state === 'eating') o.hunger = Math.max(0, o.hunger - dt * 12); else o.thirst = Math.max(0, o.thirst - dt * 15);
        if (o.t > 11) {
          o.pose = null; if (o.item) { o.m.release(o.item); o.item = null; }
          if (o.state === 'eating') o.hunger = 0; else o.thirst = 0;
          o.walkTo(o.home.x, o.home.z, 1.4); o.state = 'walkHome';
        }
        break;
      }
    }
  }

  // ------------------------------------------------------------------ comportamento do bandido
  updateBandit(b, dt) {
    b.t -= dt;
    switch (b.state) {
      case 'hidden':
        if (b.t < 0) {   // aparece perto do jogador, mas fora da vista
          const n = this.nav.randomNear(this.player.x, this.player.z, 45, 120);
          if (this.near(n.x, n.z, 30)) { b.t = 3; break; }
          b.x = n.x; b.z = n.z; b.hidden = false; b.state = 'roam'; b.t = rnd(15, 35); b.pose = null;
          const t = this.nav.randomNear(b.x, b.z, 20, 60); b.walkTo(t.x, t.z, 1.3);
        }
        break;
      case 'roam': {
        b.move(dt);
        if (b.arrived) { const t = this.nav.randomNear(b.x, b.z, 20, 60); b.walkTo(t.x, t.z, 1.3); }
        if (b.t < 0) {
          const v = this.npcs.filter((n) => !n.busy && Math.hypot(n.x - b.x, n.z - b.z) < 35).sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z))[0];
          if (v) { b.victim = v; b.state = 'stalk'; b.t = 25; } else b.t = 5;
        }
        if (Math.hypot(b.x - this.player.x, b.z - this.player.z) > 280 && !this.near(b.x, b.z, 80)) { b.state = 'hidden'; b.hidden = true; b.t = 2; }
        break;
      }
      case 'stalk': {
        const v = b.victim;
        if (!v || v.busy || b.t < 0) { b.victim = null; b.state = 'roam'; b.t = rnd(10, 20); break; }
        b.path = [{ x: v.x, z: v.z }]; b.want = 2.1; b.move(dt);
        if (Math.hypot(v.x - b.x, v.z - b.z) < 1.1) this.robbery(b);
        break;
      }
      case 'rob': {
        b.move(dt);
        const v = b.victim, vb = v.body;
        if (b.t < -1.6 && b.loot && !b.looted) { b.looted = true; v.m.release(b.loot); b.m.hold(b.loot, 1, 'upright', new THREE.Vector3(0, -0.02, 0)); }
        if (b.t < -2.6) {
          b.pose = null; b.lookAt = null;
          const far = this.nav.randomNear(b.x, b.z, 90, 160);
          b.walkTo(far.x, far.z, 4.0); b.state = 'flee'; b.t = 0;
          b.say('Fugindo!', '', '#ff3b3b', 2);
          if (vb) { vb.pose = null; vb.t2 = 6; }
          setTimeout(() => { if (v.busy && v.busy.by === 'robbery') this.freeNpc(v); }, 6000);
        }
        break;
      }
      case 'flee':
        b.move(dt);
        if (b.arrived) {
          const ev = this.events.find((e) => e.bandit === b); if (ev) this.events.splice(this.events.indexOf(ev), 1);
          if (b.loot) { b.m.release(b.loot); b.loot = null; }
          b.state = 'hidden'; b.hidden = true; b.t = rnd(40, 80);
          this.news(b.x, b.z, '💨 O ladrão fugiu');
        }
        break;
      case 'caught': {
        const ev = this.events.find((e) => e.bandit === b); if (ev) this.events.splice(this.events.indexOf(ev), 1);
        break;   // controlado pelo policial
      }
    }
  }

  mapMarkers() {
    const out = [];
    for (const o of this.officers) if (!o.hidden) out.push({ x: o.x, z: o.z, col: '#3b7bff' });
    for (const c of this.cars) out.push({ x: c.car.x, z: c.car.z, col: c.car.siren && c.car.siren.on ? '#ff3b3b' : '#3b7bff', car: true });
    for (const b of this.bandits) if (['rob', 'flee'].includes(b.state)) out.push({ x: b.x, z: b.z, col: '#ff3b3b' });
    out.push({ x: this.st.cx, z: (this.st.BZ0 + this.st.BZ1) / 2, col: '#1f3f8a', station: true });
    return out;
  }
}
