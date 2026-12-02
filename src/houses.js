// Casas do pacote "low-poly-city-v2" (67 modelos diferentes) espalhadas pelos bairros.
// - Janelas: a máscara (assets/house_mask.png) marca os vidros do atlas; nas casas fechadas o vidro mostra um
//   interior falso (interior mapping: chão, teto, paredes e luz à noite, com perspectiva real);
// - 100 casas abertas: porta recortada na fachada, janelas transparentes e interior de verdade (sala com móveis).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { boxGeo, ALL, Batcher } from './geometry.js';

const loader = new GLTFLoader();
const load = (url) => new Promise((res, rej) => loader.load(url.replace(/\.glb$/, window.__assetExt || '.glb'), res, undefined, rej));

export async function loadHouseModels() {
  const [g, meta, mask] = await Promise.all([
    load('assets/houses.glb'),
    fetch('assets/houses_meta.json').then((r) => r.json()),
    new Promise((res) => new THREE.TextureLoader().load('assets/house_mask.png', res, undefined, () => res(null))),
  ]);
  const models = [];
  g.scene.traverse((o) => { if (o.isMesh) models.push(o); });
  models.sort((a, b) => +a.name.split('_')[1] - +b.name.split('_')[1]);
  const atlas = models[0].material.map;
  atlas.anisotropy = 8;
  if (mask) { mask.flipY = false; mask.colorSpace = THREE.NoColorSpace; }
  return models.map((m, i) => ({ geo: m.geometry, meta: meta[i], atlas, mask }));
}

// ---------- Material das casas ----------
const HOUSE_SHADER = `
  uniform sampler2D uMask; uniform float uNight, uOpen;
  varying vec3 vHW; varying vec3 vHN; varying vec3 vLocal; varying vec4 vDoor; varying vec3 vLN;
  // janelas procedurais nas paredes (coordenadas locais em metros): 1 = vidro, 2 = moldura, 0 = parede
  float winMask(vec3 p, vec3 n) {
    vec3 an = abs(normalize(n));
    if (an.y > 0.25 || max(an.x, an.z) < 0.92) return 0.0;
    float along = an.x > an.z ? p.z : p.x;
    float u = fract((along + 0.4) / 3.0) * 3.0;          // posição dentro do vão de 3 m
    float y1 = p.y - 0.95, y2 = p.y - 3.65;
    float yy = (y1 > -0.1 && y1 < 1.25) ? y1 : (y2 > -0.1 && y2 < 1.25) ? y2 : -1.0;
    if (yy < -0.5) return 0.0;
    float du = abs(u - 1.5), dy = abs(yy - 0.575);
    if (du < 0.5 && dy < 0.55) return (du < 0.03 || dy < 0.025) ? 2.0 : 1.0;   // vidro com cruzeta
    if (du < 0.58 && dy < 0.63) return 2.0;                                      // moldura
    return 0.0;
  }
  float hh(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  vec3 roomColor(vec3 wp, vec3 V, out float lit) {
    vec3 S = vec3(3.2, 2.7, 3.2);
    vec3 p = wp + V * 0.02, cell = floor(p / S);
    vec3 pl = (cell + step(0.0, V)) * S;
    vec3 t = (pl - p) / V;
    float tm = min(t.x, min(t.y, t.z));
    vec3 hp = p + V * tm, uvw = fract(hp / S);
    float r = hh(cell);
    vec3 wallA = mix(vec3(0.86, 0.80, 0.70), vec3(0.70, 0.78, 0.82), step(0.5, r));
    wallA = mix(wallA, vec3(0.85, 0.70, 0.62), step(0.8, r));
    vec3 c;
    if (tm == t.y) {
      if (V.y < 0.0) { // chão de madeira + tapete
        c = vec3(0.45, 0.30, 0.18) * (0.85 + 0.15 * step(0.5, fract(hp.x * 2.5)));
        vec2 q = abs(uvw.xz - 0.5); if (max(q.x, q.y) < 0.25) c = mix(vec3(0.55, 0.15, 0.12), vec3(0.2, 0.3, 0.45), step(0.6, r));
      } else c = vec3(0.92, 0.91, 0.88); // teto
    } else {
      float side = tm == t.x ? uvw.z : uvw.x;
      c = wallA * (tm == t.x ? 0.92 : 1.0);
      // quadro na parede e móvel baixo (sofá/estante) para dar escala
      if (uvw.y > 0.45 && uvw.y < 0.7 && abs(side - 0.5) < 0.16) c = mix(vec3(0.2, 0.35, 0.5), vec3(0.6, 0.4, 0.2), step(0.5, hh(cell + 3.0)));
      if (uvw.y < 0.28 && abs(side - 0.5) < 0.38) c = mix(vec3(0.25, 0.27, 0.32), vec3(0.45, 0.32, 0.22), step(0.4, hh(cell + 7.0)));
    }
    c *= mix(0.95, 0.55, smoothstep(1.0, 6.0, tm));      // fundo mais escuro
    lit = step(0.35, hh(cell + 11.0));
    return c;
  }
`;

function makeHouseMaterial(atlas, mask, open) {
  const m = new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.85, metalness: 0, side: THREE.DoubleSide });   // o modelo tem faces nos dois sentidos
  m.userData.u = { uMask: { value: mask }, uNight: { value: 0 }, uOpen: { value: open ? 1 : 0 } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, m.userData.u);
    sh.vertexShader = 'attribute vec4 aDoor;\nvarying vec3 vHW; varying vec3 vHN; varying vec3 vLocal; varying vec4 vDoor; varying vec3 vLN;\n' + sh.vertexShader.replace('#include <project_vertex>', `
      vec4 hwp = vec4(transformed, 1.0); vec3 hnn = objectNormal;
      #ifdef USE_INSTANCING
        hwp = instanceMatrix * hwp; hnn = mat3(instanceMatrix) * hnn;
      #endif
      vHW = (modelMatrix * hwp).xyz; vHN = normalize(mat3(modelMatrix) * hnn); vLocal = transformed; vDoor = aDoor; vLN = objectNormal;
      #include <project_vertex>`);
    sh.fragmentShader = HOUSE_SHADER + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        float wm = winMask(vLocal, vLN);
        float win = wm > 0.5 && wm < 1.5 ? 1.0 : 0.0;
        if (wm > 1.5) diffuseColor.rgb = vec3(0.93, 0.92, 0.89);
        if (uOpen > 0.5) {
          // porta: túnel na fachada da frente (+z local) e janelas transparentes
          vec2 dq = vLocal.xz - vDoor.xy;
          if (abs(dq.x) < 0.75 && vLocal.y < 2.35 && dq.y > -vDoor.z && dq.y < 0.6) discard;
          if (win > 0.5) discard;
        }
        float rlit = 0.0; vec3 rc = vec3(0.0);
        if (win > 0.5) {
          vec3 V = normalize(vHW - cameraPosition);
          rc = roomColor(vHW, V, rlit);
          float fres = pow(1.0 - abs(dot(V, vHN)), 3.0);
          diffuseColor.rgb = mix(rc * 0.55, vec3(0.55, 0.65, 0.75), 0.15 + 0.5 * fres);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n if (win > 0.5) roughnessFactor = 0.08;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (win > 0.5) totalEmissiveRadiance += rc * (0.18 + uNight * rlit * vec3(1.6, 1.25, 0.8));`);
  };
  m.customProgramCacheKey = () => 'house' + (open ? 'O' : 'C');
  return m;
}

// =====================================================================================================
export class Houses {
  constructor(scene, models, timeFns) {
    this.scene = scene; this.models = models;
    this.matClosed = makeHouseMaterial(models[0].atlas, models[0].mask, false);
    this.matOpen = makeHouseMaterial(models[0].atlas, models[0].mask, true);
    this._tf = (L) => { for (const m of [this.matClosed, this.matOpen]) m.userData.u.uNight.value = Math.max(0, L - 0.25) / 0.75; };
    this.instances = models.map(() => []);
    this.open = [];
    this.zones = [];
    this.next = 0; this.nextOpen = 0;
    // modelos usáveis (os muito compridos, que eram casas geminadas, ficam de fora) e os que recebem interior
    this.usable = models.map((M, i) => i).filter((i) => models[i].meta.w <= 24);
    this.openable = this.usable.filter((i) => { const m = models[i].meta, r = m.room; return m.w <= 16 && r[2] - r[0] >= 6 && r[3] - r[1] >= 5; });
    this.interior = new Batcher();
    const std = (o) => new THREE.MeshStandardMaterial(o);
    this.IM = {
      floor: std({ color: '#8a6040', roughness: 0.6 }), wallA: std({ color: '#e9dcc6', roughness: 0.9, side: THREE.BackSide }), wallB: std({ color: '#c9dce4', roughness: 0.9, side: THREE.BackSide }),
      ceil: std({ color: '#f2f0ea', roughness: 0.95, side: THREE.BackSide }), sofa: std({ color: '#4a5a6e', roughness: 0.9 }), sofa2: std({ color: '#8a3b2e', roughness: 0.9 }),
      wood: std({ color: '#6b4a30', roughness: 0.6 }), dark: std({ color: '#1d1e22', roughness: 0.4 }), screen: std({ color: '#0d1820', emissive: '#2a4d6e', emissiveIntensity: 0.8, roughness: 0.2 }),
      rug: std({ color: '#b2553f', roughness: 1 }), bed: std({ color: '#f1eee6', roughness: 0.9 }), blanket: std({ color: '#2f6b8f', roughness: 0.9 }),
      lamp: std({ color: '#fff4dd', emissive: '#ffe0a8', emissiveIntensity: 1.4 }), plant: std({ color: '#3f7a35', roughness: 0.9 }), counter: std({ color: '#d8d4cc', roughness: 0.4 }),
    };
  }

  // Coloca uma casa no lote. (cx, cz) centro do lote, (fx, fz) direção da rua, size = lado do lote.
  place(cx, cz, fx, fz, size, rng, colliders, open = false, base = 0.15) {
    const idx = open ? this.openable[this.nextOpen++ % this.openable.length] : this.usable[(this.next++ * 7) % this.usable.length];
    const M = this.models[idx], m = M.meta;
    const turn = fz !== 0 ? (fz > 0 ? 0 : Math.PI) : (fx > 0 ? Math.PI / 2 : -Math.PI / 2);   // local +z → rua
    const s = Math.min(1, (size - 1.5) / m.w, (size - 3.0) / m.d);
    const off = (size - m.d * s) / 2 - 0.8;                    // encosta perto da calçada (recuo ~0,8 m)
    const x = cx + fx * Math.max(0, off - 1.2), z = cz + fz * Math.max(0, off - 1.2);
    const item = { x, y: base, z, ry: turn, s };
    const c = Math.cos(turn), sn = Math.sin(turn);
    const L2W = (lx, lz) => [x + (lx * c + lz * sn) * s, z + (-lx * sn + lz * c) * s];
    const hw = m.w / 2 * s, hd = m.d / 2 * s, ax = fz !== 0;
    if (!open) {
      this.instances[idx].push(item);
      colliders.push({ x0: x - (ax ? hw : hd) - 0.15, x1: x + (ax ? hw : hd) + 0.15, z0: z - (ax ? hd : hw) - 0.15, z1: z + (ax ? hd : hw) + 0.15, y1: base + m.h * s });
      return { item };
    }
    // ---- casa aberta: malha própria com o atributo da porta + interior ----
    const IN = 0.75, rx0 = m.room[0] + IN, rz0 = m.room[1] + IN, rx1 = m.room[2] - IN, rz1 = m.room[3] - IN;   // sala recuada das paredes
    const doorX = (rx0 + rx1) / 2, front = m.d / 2;
    const geo = M.geo.clone();
    const n = geo.attributes.position.count, dA = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) dA.set([doorX, front, front - rz1 + 0.5, 0], i * 4);
    geo.setAttribute('aDoor', new THREE.BufferAttribute(dA, 4));
    const mesh = new THREE.Mesh(geo, this.matOpen);
    mesh.position.set(x, base, z); mesh.rotation.y = turn; mesh.scale.setScalar(s);
    mesh.castShadow = true; mesh.receiveShadow = true;
    this.scene.add(mesh);
    // interior: sala no maior retângulo livre (coordenadas locais × escala)
    const wallH = Math.min(m.wallH, 2.9) * s, y = base;
    const R0 = L2W(rx0 + 0.15, rz0 + 0.15), R1 = L2W(rx1 - 0.15, rz1 - 0.15);
    const rx = Math.min(R0[0], R1[0]), rX = Math.max(R0[0], R1[0]), rz = Math.min(R0[1], R1[1]), rZ = Math.max(R0[1], R1[1]);
    const W = rX - rx, D = rZ - rz, mx = (rx + rX) / 2, mz = (rz + rZ) / 2, B = this.interior, IM = this.IM;
    const wallMat = rng() < 0.5 ? IM.wallA : IM.wallB;
    B.add(IM.floor, boxGeo(W, 0, D, ['py'], { su: 1, sv: 1 }), mx, y + 0.02, mz);
    B.add(wallMat, boxGeo(W, wallH, D, ['px', 'nx', 'pz', 'nz'], { su: 3, sv: 3 }), mx, y + wallH / 2, mz);
    B.add(IM.ceil, boxGeo(W, 0, D, ['py']), mx, y + wallH, mz);
    // móveis em coordenadas locais da sala (u ao longo da largura, v da frente para o fundo)
    const lw = (rx1 - rx0) * s, ld = (rz1 - rz0) * s;
    const put = (mat, geo, u, v, h, extraRy = 0) => { const [wx, wz] = L2W((rx0 + rx1) / 2 + u / s, rz1 - 0.2 - v / s); B.add(mat, geo, wx, y + h, wz, turn + extraRy); };
    put(IM.rug, boxGeo(Math.min(3.2, lw * 0.5), 0.02, Math.min(2.2, ld * 0.4), ALL), -lw * 0.18, ld * 0.45, 0.03);
    put(IM.sofa, boxGeo(2.1, 0.45, 0.85, ALL), -lw * 0.18, ld * 0.7, 0.25); put(IM.sofa, boxGeo(2.1, 0.55, 0.22, ALL), -lw * 0.18, ld * 0.7 + 0.35, 0.55);
    put(IM.wood, boxGeo(1.1, 0.4, 0.6, ALL), -lw * 0.18, ld * 0.45, 0.2);
    put(IM.dark, boxGeo(1.6, 0.5, 0.4, ALL), -lw * 0.18, Math.max(0.6, ld * 0.12), 0.25); put(IM.screen, boxGeo(1.3, 0.75, 0.05, ALL), -lw * 0.18, Math.max(0.6, ld * 0.12), 0.95);
    put(IM.counter, boxGeo(Math.min(2.6, lw * 0.3), 0.9, 0.6, ALL), lw * 0.3, ld - 0.5, 0.45);
    put(IM.wood, boxGeo(1.2, 0.05, 0.8, ALL), lw * 0.28, ld * 0.45, 0.75);
    for (const [a, b] of [[-0.45, -0.3], [0.45, -0.3], [-0.45, 0.3], [0.45, 0.3]]) put(IM.wood, boxGeo(0.06, 0.73, 0.06, ALL), lw * 0.28 + a, ld * 0.45 + b, 0.37);
    for (const a of [-0.6, 0.6]) { put(IM.wood, boxGeo(0.42, 0.45, 0.42, ALL), lw * 0.28 + a, ld * 0.45, 0.23); }
    if (lw > 7) { put(IM.bed, boxGeo(1.6, 0.5, 2.0, ALL), lw * 0.36, ld * 0.15 + 1.0, 0.25); put(IM.blanket, boxGeo(1.62, 0.06, 1.3, ALL), lw * 0.36, ld * 0.15 + 1.3, 0.52); }
    put(IM.plant, new THREE.IcosahedronGeometry(0.35, 0), -lw * 0.45 + 0.4, ld - 0.5, 0.6); put(IM.wood, new THREE.CylinderGeometry(0.2, 0.16, 0.4, 10), -lw * 0.45 + 0.4, ld - 0.5, 0.2);
    put(IM.lamp, boxGeo(0.9, 0.05, 0.9, ALL), 0, ld * 0.5, wallH - 0.05);
    // colisão: paredes da sala com vão na porta (frente) + caixa da casa por fora com o mesmo vão
    const doorW = 1.5 * s, [dwx, dwz] = L2W(doorX, rz1);
    const t = 0.2;
    const wall = (x0, z0, x1, z1) => colliders.push({ x0: Math.min(x0, x1) - t, x1: Math.max(x0, x1) + t, z0: Math.min(z0, z1) - t, z1: Math.max(z0, z1) + t, y1: y + wallH, house: true });
    // lados e fundo
    if (ax) {
      const fzS = Math.sign(fz), back = fzS > 0 ? rz : rZ, frontZ = fzS > 0 ? rZ : rz;
      wall(rx, back, rX, back); wall(rx, rz, rx, rZ); wall(rX, rz, rX, rZ);
      wall(rx, frontZ, dwx - doorW / 2, frontZ); wall(dwx + doorW / 2, frontZ, rX, frontZ);
    } else {
      const fxS = Math.sign(fx), back = fxS > 0 ? rx : rX, frontX = fxS > 0 ? rX : rx;
      wall(back, rz, back, rZ); wall(rx, rz, rX, rz); wall(rx, rZ, rX, rZ);
      wall(frontX, rz, frontX, dwz - doorW / 2); wall(frontX, dwz + doorW / 2, frontX, rZ);
    }
    const zone = { x0: rx, x1: rX, z0: rz, z1: rZ, lights: [new THREE.Vector3(mx, y + wallH - 0.4, mz)], door: new THREE.Vector3(dwx, y, dwz), kind: 'house' };
    this.zones.push(zone); this.open.push(mesh);
    return { mesh, zone };
  }

  build(parent) {
    // casas fechadas: instâncias por modelo, divididas em pedaços do mapa (culling)
    const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    this.models.forEach((M, i) => {
      const chunks = new Map();
      for (const it of this.instances[i]) { const k = `${Math.floor(it.x / 160)},${Math.floor(it.z / 160)}`; if (!chunks.has(k)) chunks.set(k, []); chunks.get(k).push(it); }
      for (const list of chunks.values()) {
        const geo = M.geo.clone();
        geo.setAttribute('aDoor', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 4), 4));
        const im = new THREE.InstancedMesh(geo, this.matClosed, list.length);
        list.forEach((it, k) => im.setMatrixAt(k, mtx.compose(v.set(it.x, it.y, it.z), q.setFromEuler(e.set(0, it.ry, 0)), sc.setScalar(it.s))));
        im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere();
        parent.add(im);
      }
    });
    for (const m of this.interior.build(parent)) { m.castShadow = false; m.receiveShadow = true; }
  }

  timeFns0() { return [this._tf]; }

  zoneAt(p) { return this.zones.find((z) => p.x > z.x0 && p.x < z.x1 && p.z > z.z0 && p.z < z.z1) || null; }
  nearDoor(p) { return this.zones.find((z) => Math.hypot(p.x - z.door.x, p.z - z.door.z) < 3) || null; }
}
