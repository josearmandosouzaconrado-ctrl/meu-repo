// Logística de obras: caminhões basculantes dirigidos por NPCs vão até a pedreira, o motorista desce e confere
// o pedido na prancheta, a escavadeira carrega (pedras, areia ou terra), o caminhão leva até uma obra e despeja.
import * as THREE from 'three';
import { N, P, LANE, GI0, GI1, GJ0, GJ1, roadLine, signal, heightAt } from './city.js';
import { createCar } from './vehicles.js';
import { createHuman } from './human.js';
import * as TX from './textures.js';

const V2 = (x, z) => ({ x, z });
const MATERIALS = ['pedras', 'areia', 'terra'];
const LABEL = { pedras: 'PEDRAS', areia: 'AREIA', terra: 'TERRA' };
const COLOR = { pedras: '#9a9a9e', areia: '#e2cf9c', terra: '#7a5a3c' };
const LOADS = 4;                 // conchadas por caminhão

// ---------- Layout da pedreira (ver YARD em city.js) ----------
const YARD_NODE = [GI0, 2];       // cruzamento na borda oeste da cidade (x = -364, z = -28)
const PILE = { pedras: V2(-441, 0), areia: V2(-441, -28), terra: V2(-441, -56) };
const BAY = Object.fromEntries(MATERIALS.map((m) => [m, V2(-420, PILE[m].z + 2.5)]));
const EXC_X = -428;
const YARD_IN = [V2(-372, -30.6), V2(-391, -30.6), V2(-398, -22), V2(-399, 0), V2(-404, 15), V2(-413, 23), V2(-420, 18)];
const yardOut = (z) => [V2(-420, z), V2(-420, -80), V2(-413, -90), V2(-399, -88), V2(-392, -74), V2(-392, -42), V2(-389, -30), V2(-380, -25.4), V2(-372, -25.4)];

// ---------- Obras (destinos) ----------
const SITES = [
  {
    name: 'OBRA CENTRO', arrive: { node: [-1, 1], dir: [1, 0] }, leave: { node: [-1, 2], dir: [-1, 0] },
    inPts: [V2(-176, -81.4), V2(-171, -79.5), V2(-168, -75), V2(-168, -68), V2(-168, -60)],
    outPts: [V2(-168, -60), V2(-168, -44), V2(-168, -37), V2(-170, -32.5), V2(-176, -30.6), V2(-188, -30.6)],
  },
  {
    name: 'OBRA ILHA', arrive: { node: [5, -1], dir: [1, 0] }, leave: { node: [5, -1], dir: [-1, 0] },
    inPts: [V2(206, -193.4), V2(386, -193.4), V2(432, -193.4), V2(494, -193.4), V2(503, -191.5), V2(508, -186), V2(508, -176), V2(508, -168)],
    outPts: [V2(508, -168), V2(508, -156), V2(508, -149), V2(505, -144.5), V2(498, -142.6), V2(487, -142.6), V2(482.6, -148), V2(482.6, -189), V2(478.5, -196.5), V2(470, -198.6), V2(432, -198.6), V2(386, -198.6), V2(206, -198.6), V2(148, -198.6)],
  },
];

// ---------- Rotas na grade de ruas ----------
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const inGrid = (k, l) => k >= GI0 && k <= GI1 + 1 && l >= GJ0 && l <= GJ1 + 1;
const rightOf = ([dx, dz]) => [-dz, dx];

function bfs(start, sdir, goal, gdir) {
  const key = (k, l, d) => `${k},${l},${d}`;
  const s0 = DIRS.findIndex((d) => d[0] === sdir[0] && d[1] === sdir[1]);
  const gd = DIRS.findIndex((d) => d[0] === gdir[0] && d[1] === gdir[1]);
  const prev = new Map([[key(start[0], start[1], s0), null]]);
  const q = [[start[0], start[1], s0]];
  while (q.length) {
    const [k, l, d] = q.shift();
    if (k === goal[0] && l === goal[1] && d === gd) {
      const path = []; let c = key(k, l, d);
      while (c) { const [a, b, e] = c.split(',').map(Number); path.unshift({ node: [a, b], dir: DIRS[e] }); c = prev.get(c); }
      return path;
    }
    // prefere seguir reto (ordem de expansão)
    const order = [d, ...[0, 1, 2, 3].filter((x) => x !== d)];
    for (const nd of order) {
      const [dx, dz] = DIRS[nd];
      if (dx === -DIRS[d][0] && dz === -DIRS[d][1]) continue;
      const nk = k + dx, nl = l + dz;
      if (!inGrid(nk, nl)) continue;
      const kk = key(nk, nl, nd);
      if (prev.has(kk)) continue;
      prev.set(kk, key(k, l, d)); q.push([nk, nl, nd]);
    }
  }
  return null;
}

// Converte a sequência de cruzamentos em pontos na faixa da direita (curvas suaves) + faixas de parada
function laneRoute(states, finalDir) {
  const pts = [], stops = [];
  states.forEach((st, i) => {
    const X = roadLine(st.node[0]), Z = roadLine(st.node[1]);
    const din = st.dir, dout = i + 1 < states.length ? states[i + 1].dir : finalDir;
    const ri = rightOf(din), ro = rightOf(dout);
    const entry = V2(X - din[0] * 8 + ri[0] * LANE, Z - din[1] * 8 + ri[1] * LANE);
    const exit = V2(X + dout[0] * 8 + ro[0] * LANE, Z + dout[1] * 8 + ro[1] * LANE);
    pts.push(entry);
    if (st.node[0] >= 0 && st.node[0] <= N && st.node[1] >= 0 && st.node[1] <= N && i > 0) stops.push({ p: entry, axis: din[0] ? 'x' : 'z' });
    if (din[0] !== dout[0] || din[1] !== dout[1]) {
      const c = V2(X + ri[0] * LANE + ro[0] * LANE, Z + ri[1] * LANE + ro[1] * LANE);
      for (let t = 0.2; t < 0.95; t += 0.2) { const u = 1 - t; pts.push(V2(u * u * entry.x + 2 * u * t * c.x + t * t * exit.x, u * u * entry.z + 2 * u * t * c.z + t * t * exit.z)); }
    }
    pts.push(exit);
  });
  return { pts, stops };
}

function makePath(segments, stops = []) {
  const raw = [];
  for (const s of segments) for (const p of s) { const l = raw[raw.length - 1]; if (!l || Math.hypot(l.x - p.x, l.z - p.z) > 0.3) raw.push(p); }
  const pts = [raw[0]];
  for (let i = 1; i < raw.length; i++) {
    const a = raw[i - 1], b = raw[i], L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(L / 3));
    for (let k = 1; k <= n; k++) pts.push(V2(a.x + (b.x - a.x) * k / n, a.z + (b.z - a.z) * k / n));
  }
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  const st = stops.map((s) => { let bi = 0, bd = 1e9; pts.forEach((p, i) => { const d = Math.hypot(p.x - s.p.x, p.z - s.p.z); if (d < bd) { bd = d; bi = i; } }); return { s: cum[bi], axis: s.axis }; });
  return { pts, cum, stops: st, len: cum[cum.length - 1], i: 0, s: 0 };
}

function routeGrid(fromNode, fromDir, toNode, toDir) {
  const states = bfs(fromNode, fromDir, toNode, toDir);
  return laneRoute(states, toDir);
}

// ---------- Divisão dos modelos em partes móveis ----------
function splitModel(node, pred) {
  const a = new THREE.Group(), b = new THREE.Group();
  node.updateMatrixWorld(true);
  const inv = node.matrixWorld.clone().invert(), rel = new THREE.Matrix4();
  node.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
    const pos = g.attributes.position, n = pos.count;
    const ga = [], gb = [];
    for (let t = 0; t < n; t += 3) {
      const cx = (pos.getX(t) + pos.getX(t + 1) + pos.getX(t + 2)) / 3, cy = (pos.getY(t) + pos.getY(t + 1) + pos.getY(t + 2)) / 3, cz = (pos.getZ(t) + pos.getZ(t + 1) + pos.getZ(t + 2)) / 3;
      (pred(cx, cy, cz) ? gb : ga).push(t);
    }
    for (const [list, grp] of [[ga, a], [gb, b]]) {
      if (!list.length) continue;
      const ng = new THREE.BufferGeometry();
      for (const name of Object.keys(g.attributes)) {
        const src = g.attributes[name], sz = src.itemSize, arr = new Float32Array(list.length * 3 * sz);
        list.forEach((t, k) => { for (let v = 0; v < 3; v++) for (let c = 0; c < sz; c++) arr[(k * 3 + v) * sz + c] = src.array[(t + v) * sz + c]; });
        ng.setAttribute(name, new THREE.BufferAttribute(arr, sz));
      }
      ng.applyMatrix4(rel.multiplyMatrices(inv, o.matrixWorld));
      const m = new THREE.Mesh(ng, o.material); m.castShadow = o.castShadow; m.receiveShadow = true; m.renderOrder = o.renderOrder;
      grp.add(m);
    }
  });
  return [a, b];
}

const BED = { st_15: { z: 0.05, y: 0.98 }, st_16: { z: -0.05, y: 1.1 } };
const splitCache = {};

// ---------- Texturas / materiais ----------
let MAT = null;
function materials() {
  if (MAT) return MAT;
  const sand = TX.sandTexture(), dirt = TX.dirtTexture(5), grav = TX.gravelTexture();
  for (const t of [sand, dirt, grav]) t.repeat.set(0.8, 0.8);
  MAT = {
    pedras: new THREE.MeshStandardMaterial({ map: grav, roughness: 0.95 }),
    areia: new THREE.MeshStandardMaterial({ map: sand, roughness: 1 }),
    terra: new THREE.MeshStandardMaterial({ map: dirt, roughness: 1 }),
    board: new THREE.MeshStandardMaterial({ color: '#7a5434', roughness: 0.7 }),
    clip: new THREE.MeshStandardMaterial({ color: '#c9cdd2', metalness: 0.8, roughness: 0.3 }),
  };
  return MAT;
}

function moundGeo(r, h, seed) {
  const g = new THREE.SphereGeometry(1, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  const p = g.attributes.position, rnd = TX.makeRng(seed);
  const bumps = [0, 1, 2, 3, 4].map(() => [rnd() * 6.28, 0.05 + rnd() * 0.08, 2 + ((rnd() * 4) | 0)]);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
    let k = 1; for (const [ph, amp, f] of bumps) k += Math.sin(a * f + ph) * amp * (1 - y);
    p.setXYZ(i, x * r * k, Math.pow(y, 0.85) * h, z * r * k);
  }
  g.computeVertexNormals();
  const uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 4, p.getZ(i) / 4);
  return g;
}

function labelSprite() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sp.scale.set(6.4, 1.6, 1); sp.renderOrder = 10;
  sp.userData.draw = (title, sub, col) => {
    const g = c.getContext('2d'); g.clearRect(0, 0, 512, 128);
    g.fillStyle = 'rgba(12,14,22,0.82)'; g.beginPath(); g.roundRect(4, 8, 504, 112, 22); g.fill();
    g.fillStyle = col; g.beginPath(); g.roundRect(4, 8, 18, 112, [22, 0, 0, 22]); g.fill();
    g.fillStyle = '#ffffff'; g.font = 'bold 34px Inter, Arial, sans-serif'; g.textBaseline = 'middle'; g.fillText(title, 40, 46, 456);
    g.fillStyle = '#c9d1dc'; g.font = '28px Inter, Arial, sans-serif'; g.fillText(sub, 40, 92, 456);
    tex.needsUpdate = true;
  };
  return sp;
}

function clipboard(order) {
  const M = materials();
  const g = new THREE.Group();
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.012), M.board); g.add(board);
  const tex = TX.textCanvasTexture([['PEDIDO Nº ' + (100 + ((Math.random() * 900) | 0)), 'bold 40px Inter, Arial'], ['Material: ' + LABEL[order.mat], 'bold 46px Inter, Arial'], ['Destino: ' + order.site.name, '38px Inter, Arial'], ['Qtd: 12 t   ☐ conferido', '36px Inter, Arial']], { w: 512, h: 640, accent: COLOR[order.mat] });
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.27), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
  paper.position.z = 0.008; g.add(paper);
  const back = paper.clone(); back.position.z = -0.008; back.rotation.y = Math.PI; g.add(back);
  const clip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.02), M.clip); clip.position.set(0, 0.15, 0.01); g.add(clip);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// =====================================================================================================
export class Works {
  constructor(scene, world, vehicles, assets) {
    this.scene = scene; this.world = world; this.vehicles = vehicles; this.assets = assets;
    this.trucks = []; this.requests = []; this.piles = [];
    const M = materials();
    // montes de material na pedreira
    for (const m of MATERIALS) {
      const mesh = new THREE.Mesh(moundGeo(9, 5.5, m.length * 7), M[m]);
      mesh.position.set(PILE[m].x, 0, PILE[m].z); mesh.receiveShadow = true; mesh.castShadow = true;
      scene.add(mesh);
      world.circles.push({ x: PILE[m].x, z: PILE[m].z, r: 8.5 });
    }
    // pedras soltas espalhadas
    {
      const rock = new THREE.DodecahedronGeometry(0.5, 0), r = TX.makeRng(5);
      const im = new THREE.InstancedMesh(rock, M.pedras, 70), mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
      for (let i = 0; i < 70; i++) { const a = r() * 6.28, d = 6 + r() * 5, s = 0.5 + r() * 1.3; mt.compose(new THREE.Vector3(PILE.pedras.x + Math.cos(a) * d, 0.2 * s, PILE.pedras.z + Math.sin(a) * d), q.setFromEuler(e.set(r() * 3, r() * 3, r() * 3)), new THREE.Vector3(s, s * 0.7, s)); im.setMatrixAt(i, mt); }
      im.castShadow = true; im.receiveShadow = true; scene.add(im);
    }
    this.lumpGeo = moundGeo(0.9, 0.6, 3);
    this.makeExcavator();
    // caminhões: um já na baia, outros a caminho
    this.spawnTruck('st_16', 'atBay');
    this.spawnTruck('st_15', 'fromCity', [0, 2], [-1, 0]);
    this.spawnTruck('st_16', 'fromSite', 0);
    this.spawnTruck('st_15', 'fromSite', 1);
    this.respawn = [];
  }

  // ---------- Escavadeira ----------
  makeExcavator() {
    const c = createCar('st_17');
    const model = c.chassis.children[0];
    const [tracks, upper] = splitModel(model, (x, y, z) => !(y < 1.15 && Math.abs(z) < 2.4));
    const box = new THREE.Box3().setFromObject(tracks), pv = box.getCenter(new THREE.Vector3());
    const ub = new THREE.Box3().setFromObject(upper);
    const group = new THREE.Group(), swing = new THREE.Group();
    group.add(tracks); tracks.position.set(-pv.x, 0, -pv.z);
    swing.position.set(0, 1.1, 0); group.add(swing);
    upper.position.set(-pv.x, -1.1, -pv.z); swing.add(upper);
    const lump = new THREE.Mesh(this.lumpGeo, materials().terra); lump.visible = false; lump.castShadow = true;
    lump.position.set(0, 0.3 - 1.1 + 0.6, ub.max.z - pv.z - 0.9); swing.add(lump);
    this.scene.add(group);
    const col = { x: EXC_X, z: 26, r: 2.8 };
    this.world.circles.push(col);
    this.exc = { group, swing, lump, x: EXC_X, z: 26, h: Math.PI, state: 'idle', t: 0, job: null, col, reach: ub.max.z - pv.z };
    this.placeExc();
  }
  placeExc() {
    const e = this.exc;
    e.group.position.set(e.x, heightAt(e.x, e.z), e.z); e.group.rotation.y = e.h;
    e.col.x = e.x; e.col.z = e.z;
  }
  updateExcavator(dt) {
    const e = this.exc; e.t += dt;
    const yawTo = (px, pz) => { let a = Math.atan2(px - e.x, pz - e.z) - e.h; return Math.atan2(Math.sin(a), Math.cos(a)); };
    const turnSwing = (target, rate) => { let d = target - e.swing.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); const st = Math.sign(d) * Math.min(Math.abs(d), rate * dt); e.swing.rotation.y += st; return Math.abs(d) < 0.03; };
    switch (e.state) {
      case 'idle':
        if (this.requests.length) { e.job = this.requests.shift(); e.state = 'move'; }
        else turnSwing(0, 0.6);
        break;
      case 'move': {
        const tz = BAY[e.job.mat].z + 1.6, dz = tz - e.z;
        turnSwing(0, 0.8);
        const want = dz > 0 ? 0 : Math.PI;
        let dh = want - e.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        if (Math.abs(dz) > 0.3) {
          if (Math.abs(dh) > 0.05) e.h += Math.sign(dh) * Math.min(Math.abs(dh), 0.9 * dt);
          else e.z += Math.sign(dz) * Math.min(Math.abs(dz), 2.4 * dt);
        } else { e.state = 'toPile'; e.n = 0; }
        break;
      }
      case 'toPile': {
        const p = PILE[e.job.mat];
        if (turnSwing(yawTo(p.x + 6, p.z), 1.3)) { e.state = 'scoop'; e.t = 0; e.lump.material = materials()[e.job.mat]; }
        break;
      }
      case 'scoop':
        e.swing.rotation.x = Math.sin(Math.min(1, e.t / 1.0) * Math.PI) * 0.06;
        e.lump.visible = e.t > 0.45; e.lump.scale.setScalar(Math.min(1, Math.max(0.01, (e.t - 0.45) / 0.4)));
        if (e.t > 1.0) { e.swing.rotation.x = 0; e.state = 'toTruck'; }
        break;
      case 'toTruck': {
        const tr = e.job.truck, bx = tr.car.x - Math.sin(tr.car.heading) * 1.8, bz = tr.car.z - Math.cos(tr.car.heading) * 1.8;
        if (turnSwing(yawTo(bx, bz), 1.3)) { e.state = 'dump'; e.t = 0; e.from = e.lump.getWorldPosition(new THREE.Vector3()); e.to = new THREE.Vector3(bx, tr.car.y + 2.0, bz); this.scene.attach(e.lump); }
        break;
      }
      case 'dump': {
        const k = Math.min(1, e.t / 0.9);
        e.lump.position.lerpVectors(e.from, e.to, k); e.lump.position.y += Math.sin(k * Math.PI) * 2.2;
        e.lump.scale.setScalar(1 - k * 0.6);
        if (k >= 1) {
          e.swing.attach(e.lump); e.lump.visible = false;
          e.lump.position.set(0, -0.2, e.reach - 0.9); e.lump.rotation.set(0, 0, 0);
          e.job.truck.fill = Math.min(1, e.job.truck.fill + 1 / LOADS);
          e.n++;
          if (e.n >= LOADS) { e.job.truck.loaded = true; e.job = null; e.state = 'idle'; } else e.state = 'toPile';
        }
        break;
      }
    }
    this.placeExc();
  }

  // ---------- Caminhões ----------
  spawnTruck(model, mode, a, b) {
    let x = BAY.pedras.x, z = BAY.pedras.z, h = Math.PI;
    if (mode === 'fromCity') { x = roadLine(a[0]) + 6; z = roadLine(a[1]) - LANE; h = -Math.PI / 2; }
    if (mode === 'fromSite') { const p = SITES[a].outPts[0]; x = p.x; z = p.z; h = 0; }
    const car = this.vehicles.spawn(model, x, z, h);
    car.mission = true; car.speed = 0;
    // caçamba basculante separada do chassi
    const bed = BED[model];
    const clone = car.chassis.children[0];
    const [rest, bedPart] = splitModel(clone, (cx, cy, cz) => cz < bed.z && cy > bed.y);
    car.chassis.remove(clone); car.chassis.add(rest);
    const bb = new THREE.Box3().setFromObject(bedPart);
    const hinge = new THREE.Group(); hinge.position.set(0, bed.y, bb.min.z + 0.2); car.chassis.add(hinge);
    bedPart.position.set(0, -bed.y, -(bb.min.z + 0.2)); hinge.add(bedPart);
    const fill = new THREE.Mesh(new THREE.BoxGeometry(bb.max.x - bb.min.x - 0.35, 1, bb.max.z - bb.min.z - 0.45), materials().terra);
    const cap = new THREE.Mesh(this.lumpGeo, materials().terra);
    fill.visible = cap.visible = false; fill.castShadow = cap.castShadow = true;
    hinge.add(fill, cap);
    const label = labelSprite(); label.position.set(0, car.T.H + 1.6, 0); car.group.add(label);
    const driver = createHuman(this.assets.manGeoLo, { longPants: true, skin: ['#e0ac88', '#a56f4e', '#c68e68', '#7d4f35'][this.trucks.length % 4], shirt: '#ff7a1a', pants: '#2b3a55', dark: '#f2c200' });
    driver.root.visible = false; this.scene.add(driver.root);
    const truck = {
      car, model, hinge, fillBox: fill, cap, bedBox: bb, bedY: bed.y, label, driver, state: 'drive', fillMat: 'terra', fill: 0, loaded: false,
      order: null, path: null, onArrive: null, t: 0, tilt: 0, wait: 0, clip: null,
    };
    car.truck = truck;
    this.trucks.push(truck);
    if (mode === 'atBay') { car.x = BAY.pedras.x; car.z = BAY.pedras.z; this.arriveBay(truck, 'pedras'); }
    else if (mode === 'fromCity') this.goToYard(truck, a, b);
    else this.goToYardFromSite(truck, SITES[a]);
    this.vehicles.place(car);
    return truck;
  }

  setLabel(tr, title, sub) {
    const col = tr.order ? COLOR[tr.order.mat] : '#f2c14e';
    tr.label.userData.draw(title, sub, col);
  }

  goToYard(tr, node, dir) {
    const r = routeGrid(node, dir, [YARD_NODE[0] + 1, YARD_NODE[1]], [-1, 0]);
    const extra = laneRoute([{ node: YARD_NODE, dir: [-1, 0] }], [-1, 0]);
    const mat = tr.nextMat || MATERIALS[(Math.random() * 3) | 0];
    tr.nextMat = mat;
    tr.path = makePath([r.pts, extra.pts, YARD_IN, [V2(-420, 18), BAY[mat]]], r.stops);
    tr.state = 'drive'; tr.onArrive = () => this.arriveBay(tr, mat);
    this.setLabel(tr, 'Indo à PEDREIRA', 'buscar novo pedido');
  }
  goToYardFromSite(tr, site) {
    const r = routeGrid(site.leave.node, site.leave.dir, [YARD_NODE[0] + 1, YARD_NODE[1]], [-1, 0]);
    const extra = laneRoute([{ node: YARD_NODE, dir: [-1, 0] }], [-1, 0]);
    const mat = MATERIALS[(Math.random() * 3) | 0]; tr.nextMat = mat;
    tr.path = makePath([site.outPts, r.pts, extra.pts, YARD_IN, [V2(-420, 18), BAY[mat]]], r.stops);
    tr.state = 'drive'; tr.onArrive = () => this.arriveBay(tr, mat);
    this.setLabel(tr, 'Indo à PEDREIRA', 'buscar novo pedido');
  }
  arriveBay(tr, mat) {
    const site = SITES[(Math.random() * SITES.length) | 0];
    tr.order = { mat, site };
    tr.car.speed = 0;
    tr.fill = 0; tr.loaded = false; tr.fillMat = mat;
    tr.state = 'driverOut'; tr.t = 0;
    this.setLabel(tr, 'Conferindo o pedido', 'motorista lendo a prancheta…');
  }
  goToSite(tr) {
    const site = tr.order.site;
    const r = routeGrid(YARD_NODE, [1, 0], site.arrive.node, site.arrive.dir);
    tr.path = makePath([yardOut(BAY[tr.order.mat].z), r.pts, site.inPts], r.stops);
    tr.state = 'drive'; tr.onArrive = () => { tr.state = 'dump'; tr.t = 0; this.setLabel(tr, `Descarregando ${LABEL[tr.order.mat]}`, site.name); };
    this.setLabel(tr, `${LABEL[tr.order.mat]} → ${site.name}`, '12 t · em rota');
  }

  driveTruck(tr, dt, player) {
    const car = tr.car, path = tr.path, pts = path.pts;
    // progresso ao longo do caminho
    let best = path.i, bd = 1e9;
    for (let k = path.i; k < Math.min(pts.length, path.i + 8); k++) { const d = (pts[k].x - car.x) ** 2 + (pts[k].z - car.z) ** 2; if (d < bd) { bd = d; best = k; } }
    path.i = best; path.s = path.cum[best];
    const look = path.s + 4 + car.speed * 0.45;
    let j = best; while (j < pts.length - 1 && path.cum[j] < look) j++;
    const tgt = pts[j];
    const rem = path.len - path.s + Math.hypot(pts[best].x - car.x, pts[best].z - car.z) * (best === pts.length - 1 ? 1 : 0);
    // velocidade desejada
    let v = 9.5;
    let far = best; while (far < pts.length - 1 && path.cum[far] < path.s + 14) far++;
    const hFar = Math.atan2(pts[far].x - car.x, pts[far].z - car.z);
    let turn = hFar - car.heading; turn = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
    if (turn > 0.35) v = Math.min(v, 5);
    v = Math.min(v, Math.sqrt(2 * 2.2 * Math.max(0, rem - 0.3)));
    for (const st of path.stops) {
      const ahead = st.s - path.s;
      if (ahead > -1 && ahead < 32) { const sg = signal(st.axis); if (sg === 'red' || (sg === 'yellow' && ahead > 7)) v = Math.min(v, Math.max(0, (ahead - car.T.L / 2 - 1) * 1.1)); }
    }
    const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
    const check = (x, z, rad, gap) => { const vx = x - car.x, vz = z - car.z, a = vx * fx + vz * fz, lat = Math.abs(-vx * fz + vz * fx); if (a > 0 && a < gap + 9 && lat < rad) v = Math.min(v, Math.max(0, (a - gap) * 1.2)); };
    for (const o of this.vehicles.cars) if (o !== car) check(o.x, o.z, 2.1, (car.T.L + o.T.L) / 2 + 1.5);
    if (player) check(player.x, player.z, 1.8, car.T.L / 2 + 2.5);
    if (car.speed < 0.2 && v < 0.2 && rem > 2) { tr.wait += dt; if (tr.wait > 6) { v = 2; } } else tr.wait = 0;
    car.speed += Math.sign(v - car.speed) * Math.min(Math.abs(v - car.speed), (v < car.speed ? 6 : 2.2) * dt);
    // direção (perseguição pura)
    const want = Math.atan2(tgt.x - car.x, tgt.z - car.z);
    let dh = want - car.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    const maxYaw = Math.max(0.15, car.speed / car.T.wb * Math.tan(0.62)) * dt;
    const yaw = Math.max(-maxYaw, Math.min(maxYaw, dh));
    car.heading += yaw; car.steer = Math.max(-0.6, Math.min(0.6, dh * 2));
    car.x += Math.sin(car.heading) * car.speed * dt; car.z += Math.cos(car.heading) * car.speed * dt;
    if (rem < 0.9 && car.speed < 0.4) { car.speed = 0; tr.path = null; const cb = tr.onArrive; tr.onArrive = null; cb && cb(); }
  }

  updateTruck(tr, dt, ctx) {
    const car = tr.car; tr.t += dt;
    if (ctx.driven === car) {   // jogador roubou o caminhão: sai da missão, outro vem no lugar
      car.mission = false; tr.dead = true; tr.label.visible = false; tr.driver.root.visible = false;
      if (tr.clip) tr.clip.removeFromParent();
      this.requests = this.requests.filter((r) => r.truck !== tr);
      if (this.exc.job && this.exc.job.truck === tr) { this.exc.job = null; this.exc.state = 'idle'; this.exc.lump.visible = false; }
      this.respawn.push({ model: tr.model, t: 20 });
      return;
    }
    const left = V2(Math.cos(car.heading), -Math.sin(car.heading)), fwd = V2(Math.sin(car.heading), Math.cos(car.heading));
    const door = V2(car.x + left.x * (car.T.W / 2 + 0.45) + fwd.x * 1.6, car.z + left.z * (car.T.W / 2 + 0.45) + fwd.z * 1.6);
    const spot = V2(door.x + left.x * 0.7 + fwd.x * 2.4, door.z + left.z * 0.7 + fwd.z * 2.4);
    const dr = tr.driver;
    const walk = (from, to, k) => { const x = from.x + (to.x - from.x) * k, z = from.z + (to.z - from.z) * k; dr.root.position.set(x, heightAt(x, z), z); dr.root.rotation.y = Math.atan2(to.x - from.x, to.z - from.z); };
    switch (tr.state) {
      case 'drive': if (tr.path) this.driveTruck(tr, dt, ctx.player); break;
      case 'driverOut': {
        dr.root.visible = true;
        const k = Math.min(1, tr.t / 1.6); walk(door, spot, k);
        dr.animate(dt, { speed: k < 1 ? 1.3 : 0 });
        if (k >= 1) {
          tr.state = 'reading'; tr.t = 0;
          tr.clip = clipboard(tr.order);
          dr.bones['hand-1'].add(tr.clip);
          tr.clip.position.set(0.02, -0.12, 0.06); tr.clip.rotation.set(-0.9, 0.35, 0);
        }
        break;
      }
      case 'reading':
        dr.root.position.set(spot.x, heightAt(spot.x, spot.z), spot.z);
        dr.root.rotation.y = car.heading + Math.PI - 0.45;
        dr.animate(dt, { speed: 0, hold: true });
        if (tr.t > 3.2) {
          tr.state = 'loading'; tr.t = 0; tr.fill = 0; tr.loaded = false; tr.fillMat = tr.order.mat;
          this.requests.push({ truck: tr, mat: tr.order.mat });
          this.setLabel(tr, `Carregando ${LABEL[tr.order.mat]}`, `destino: ${tr.order.site.name}`);
        }
        break;
      case 'loading':
        dr.root.rotation.y = car.heading + Math.PI - 0.45;
        dr.animate(dt, { speed: 0, hold: true });
        this.setLabelProgress(tr);
        if (tr.loaded) { tr.state = 'driverIn'; tr.t = 0; if (tr.clip) { tr.clip.removeFromParent(); tr.clip = null; } }
        break;
      case 'driverIn': {
        const k = Math.min(1, tr.t / 1.6); walk(spot, door, k);
        dr.animate(dt, { speed: k < 1 ? 1.3 : 0 });
        if (k >= 1) { dr.root.visible = false; this.goToSite(tr); }
        break;
      }
      case 'dump': {
        // levanta a caçamba, o material escorre e forma um monte atrás do caminhão
        const T = tr.t, up = Math.min(1, T / 2.2), down = T > 5 ? Math.min(1, (T - 5) / 2) : 0;
        tr.tilt = -0.8 * (up - down);
        if (T > 1.2 && T < 5) {
          const k = (T - 1.2) / 3.8;
          tr.fill = Math.max(0, 1 - k);
          if (!tr.pile) tr.pile = this.newPile(tr);
          tr.pile.scale.setScalar(0.25 + 0.75 * k);
        }
        if (T > 7.2) { tr.tilt = 0; tr.pile = null; this.goToYardFromSite(tr, tr.order.site); tr.order = null; }
        break;
      }
    }
    // caçamba e carga
    tr.hinge.rotation.x = tr.tilt || 0;
    const bb = tr.bedBox, H = (bb.max.y - bb.min.y) * 0.8;
    const show = tr.fill > 0.01;
    const fm = tr.fillBox, cap = tr.cap;
    fm.visible = cap.visible = show;
    if (show) {
      const m = materials()[tr.fillMat]; fm.material = m; cap.material = m;
      const h = Math.max(0.05, tr.fill * H);
      const z0 = -(bb.min.z + 0.2), zc = (bb.min.z + bb.max.z) / 2 + z0, y0 = bb.min.y - tr.bedY + 0.25;
      fm.scale.y = h; fm.position.set(0, y0 + h / 2, zc);
      cap.position.set(0, y0 + h - 0.05, zc); cap.scale.set((bb.max.x - bb.min.x) * 0.45, Math.min(1.2, 0.3 + tr.fill), (bb.max.z - bb.min.z) * 0.42);
    }
    tr.label.visible = (car.x - ctx.cam.x) ** 2 + (car.z - ctx.cam.z) ** 2 < 140 * 140;
  }

  setLabelProgress(tr) {
    const n = Math.round(tr.fill * LOADS);
    if (tr._n === n) return; tr._n = n;
    this.setLabel(tr, `Carregando ${LABEL[tr.order.mat]}  ${n}/${LOADS}`, `destino: ${tr.order.site.name}`);
  }

  newPile(tr) {
    const car = tr.car;
    const x = car.x - Math.sin(car.heading) * (car.T.L / 2 + 2.2) + (Math.random() - 0.5) * 3, z = car.z - Math.cos(car.heading) * (car.T.L / 2 + 2.2) + (Math.random() - 0.5) * 2;
    const m = new THREE.Mesh(moundGeo(2.6, 1.8, (Math.random() * 1000) | 0), materials()[tr.fillMat]);
    m.position.set(x, heightAt(x, z), z); m.castShadow = true; m.receiveShadow = true;
    this.scene.add(m); this.piles.push(m);
    if (this.piles.length > 14) { const o = this.piles.shift(); o.removeFromParent(); }
    return m;
  }

  update(dt, ctx) {
    this.updateExcavator(dt);
    for (const tr of this.trucks) if (!tr.dead) this.updateTruck(tr, dt, ctx);
    this.trucks = this.trucks.filter((t) => !t.dead);
    for (const r of this.respawn) r.t -= dt;
    const ready = this.respawn.filter((r) => r.t <= 0);
    this.respawn = this.respawn.filter((r) => r.t > 0);
    for (const r of ready) this.spawnTruck(r.model, 'fromCity', [0, 2], [-1, 0]);
  }

  mapMarkers() { return this.trucks.map((t) => ({ x: t.car.x, z: t.car.z, h: t.car.heading })).concat([{ x: this.exc.x, z: this.exc.z, exc: true }]); }
}
