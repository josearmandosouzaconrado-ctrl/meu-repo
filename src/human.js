// Personagem humano a partir da malha estática (sem esqueleto) do arquivo assets/man.glb:
// cria um esqueleto pelas proporções do corpo, calcula os pesos de skinning automaticamente,
// pinta roupas por região (pele / camisa / calça / escuro = cabelo e sapatos) e reaproveita a
// animação procedural do manequim. A variante feminina deforma a malha e adiciona cabelo e saia.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeAnimator } from './mannequin.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Deformação feminina (aplicada igualmente a vértices e articulações)
function femaleMorph(p, H) {
  const yf = p.y / H;
  if (Math.abs(p.x) < 0.26) {
    const hip = Math.exp(-(((yf - 0.52) / 0.07) ** 2)) * 0.13;      // quadril mais largo
    const waist = Math.exp(-(((yf - 0.63) / 0.04) ** 2)) * -0.08;   // cintura mais fina
    p.x *= 1 + hip + waist;
  }
  p.multiplyScalar(0.94);
  return p;
}

function landmarks(pos, H) {
  // ponta dos dedos: vértice com maior |x| (pose em A)
  let tip = 0, tipY = 0;
  for (let i = 0; i < pos.count; i++) { const x = Math.abs(pos.getX(i)); if (x > tip) { tip = x; tipY = pos.getY(i); } }
  const J = {
    hips: V(0, 0.525 * H, 0), spine: V(0, 0.6 * H, 0), chest: V(0, 0.7 * H, 0), neck: V(0, 0.84 * H, 0), head: V(0, 0.885 * H, 0), top: V(0, 0.98 * H, 0),
    hip: V(0.05 * H, 0.51 * H, 0), knee: V(0.053 * H, 0.28 * H, 0.005), ankle: V(0.055 * H, 0.047 * H, -0.012 * H), toe: V(0.058 * H, 0.01 * H, 0.07 * H),
    shoulder: V(0.095 * H, 0.815 * H, -0.01 * H), tip: V(tip, tipY, 0),
  };
  const u = J.tip.clone().sub(J.shoulder); const len = u.length(); u.normalize();
  J.elbow = J.shoulder.clone().addScaledVector(u, 0.4 * len);
  J.wrist = J.shoulder.clone().addScaledVector(u, 0.745 * len);
  J.armAngle = Math.atan2(Math.abs(u.x), Math.abs(u.y));
  return J;
}

function segDist(p, a, b) {
  const ab = _ab.subVectors(b, a), ap = _ap.subVectors(p, a);
  const t = Math.max(0, Math.min(1, ap.dot(ab) / ab.lengthSq()));
  return [_c.copy(a).addScaledVector(ab, t).distanceTo(p), t];
}
const _ab = new THREE.Vector3(), _ap = new THREE.Vector3(), _c = new THREE.Vector3();

const cache = new Map();
function buildBase(src, female, longPants = false) {
  const key = src.uuid + (female ? 'f' : 'm') + (longPants ? 'L' : '');
  if (cache.has(key)) return cache.get(key);
  let H = 0; src.computeBoundingBox(); H = src.boundingBox.max.y;
  let J = landmarks(src.attributes.position, H);
  let parts = [src.clone()];
  if (female) {
    const g = parts[0], p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); femaleMorph(v, H); p.setXYZ(i, v.x, v.y, v.z); }
    for (const k of Object.keys(J)) if (J[k].isVector3) femaleMorph(J[k], H);
    H *= 0.94;
    // cabelo longo, saia e busto (peças extras, também esfoladas)
    const hair = new THREE.SphereGeometry(1, 20, 14); hair.scale(0.112, 0.2, 0.085); hair.translate(0, 0.855 * H, -0.062);
    const cap = new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5); cap.scale(0.104, 0.075, 0.112); cap.translate(0, 0.943 * H, -0.018);
    const skirt = new THREE.CylinderGeometry(0.165, 0.27, 0.36 * H / 1.79, 24, 1, true); skirt.translate(0, 0.475 * H, 0.0);
    const bustL = new THREE.SphereGeometry(0.068, 14, 10); bustL.scale(1, 0.9, 0.8); bustL.translate(0.058, 0.735 * H, 0.085);
    const bustR = bustL.clone(); bustR.translate(-0.116, 0, 0);
    for (const [geo, region] of [[hair, 'dark'], [cap, 'dark'], [skirt, 'shirt'], [bustL, 'shirt'], [bustR, 'shirt']]) { geo.userData.region = region; parts.push(geo); }
  }
  parts[0].computeVertexNormals();
  // Sombreamento de cavidades (olhos, boca, orelhas, músculos): compara cada vértice com a média dos vizinhos
  {
    const g = parts[0], P = g.attributes.position, Nn = g.attributes.normal, I = g.index.array, n = P.count;
    const sum = new Float32Array(n * 3), cnt = new Float32Array(n), elen = new Float32Array(n);
    for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) {
      const a = I[t + k], b = I[t + (k + 1) % 3];
      for (const [u, v] of [[a, b], [b, a]]) {
        sum[u * 3] += P.getX(v); sum[u * 3 + 1] += P.getY(v); sum[u * 3 + 2] += P.getZ(v); cnt[u]++;
        elen[u] += Math.hypot(P.getX(v) - P.getX(u), P.getY(v) - P.getY(u), P.getZ(v) - P.getZ(u));
      }
    }
    let cav = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      if (!cnt[i]) continue;
      const dx = sum[i * 3] / cnt[i] - P.getX(i), dy = sum[i * 3 + 1] / cnt[i] - P.getY(i), dz = sum[i * 3 + 2] / cnt[i] - P.getZ(i);
      cav[i] = (dx * Nn.getX(i) + dy * Nn.getY(i) + dz * Nn.getZ(i)) / (elen[i] / cnt[i] + 1e-6);
    }
    for (let it = 0; it < 3; it++) {
      const nx = new Float32Array(n), nc = new Float32Array(n);
      for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { const a = I[t + k], b = I[t + (k + 1) % 3]; nx[a] += cav[b]; nc[a]++; nx[b] += cav[a]; nc[b]++; }
      for (let i = 0; i < n; i++) cav[i] = 0.5 * cav[i] + 0.5 * (nc[i] ? nx[i] / nc[i] : cav[i]);
    }
    const ao = new Float32Array(n);
    for (let i = 0; i < n; i++) ao[i] = Math.min(1.08, Math.max(0.5, 1 - cav[i] * 2.6));
    g.setAttribute('ao', new THREE.BufferAttribute(ao, 1));
  }
  for (const g of parts.slice(1)) g.setAttribute('ao', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1));
  const regionOf = parts.map((g) => g.userData.region || null);
  const flat = parts.map((g) => {
    const n = g.index ? g.toNonIndexed() : g.clone();
    for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'ao') n.deleteAttribute(k);
    return n;
  });
  const counts = flat.map((g) => g.attributes.position.count);
  const geo = mergeGeometries(flat);

  // ---- esqueleto (posições de repouso no espaço do modelo) ----
  const S = (s) => V(s * J.hip.x, J.hip.y, J.hip.z);
  const segs = []; // [nome, a, b, raio]
  segs.push(['hips', V(0, 0.47 * H, 0), J.spine, 0.16], ['spine', J.spine, J.chest, 0.14], ['chest', J.chest, J.neck, 0.16],
    ['neck', J.neck, J.head, 0.05], ['head', J.head, J.top, 0.09]);
  for (const s of [1, -1]) {
    const m = (v) => V(v.x * s, v.y, v.z);
    segs.push(['thigh' + s, S(s), m(J.knee), 0.085], ['shin' + s, m(J.knee), m(J.ankle), 0.055], ['foot' + s, m(J.ankle), m(J.toe), 0.04],
      ['upper' + s, m(J.shoulder), m(J.elbow), 0.05], ['fore' + s, m(J.elbow), m(J.wrist), 0.04], ['hand' + s, m(J.wrist), m(J.tip), 0.03]);
  }
  const names = segs.map((s) => s[0]);
  const pos = geo.attributes.position, n = pos.count;
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), col = new Float32Array(n * 3);
  const p = new THREE.Vector3();
  let part = 0, partEnd = counts[0];
  const bestOf = new Array(n), upperOf = new Float32Array(n), partOf = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    while (i >= partEnd) { part++; partEnd += counts[part]; }
    p.fromBufferAttribute(pos, i);
    const yf = p.y / H, ax = Math.abs(p.x);
    const cand = [];
    let upperT = 1, best = -1;
    segs.forEach(([name, a, b, r], bi) => {
      const side = /-1$/.test(name) ? -1 : /1$/.test(name) ? 1 : 0;
      const leg = /^(thigh|shin|foot)/.test(name), arm = /^(upper|fore|hand)/.test(name);
      if (leg && (side * p.x < -0.01 || yf > 0.56)) return;
      if (arm && (side * p.x < 0.07 * H || yf < 0.36 || yf > 0.86)) return;
      if ((name === 'neck' || name === 'head') && yf < 0.78) return;
      if (name === 'hips' && yf > 0.66) return;
      if (name === 'spine' && (yf < 0.45 || yf > 0.8)) return;
      if (name === 'chest' && yf < 0.6) return;
      const [d, t] = segDist(p, a, b);
      const de = Math.max(0, d - r);
      cand.push([bi, 1 / Math.pow(de + 0.012, 4), t]);
    });
    if (regionOf[part] === 'dark' && part > 0) { cand.length = 0; cand.push([names.indexOf('head'), 1, 0]); }
    if (regionOf[part] === 'shirt' && part > 0 && yf < 0.6) { cand.length = 0; cand.push([names.indexOf('hips'), 1, 0]); }
    if (regionOf[part] === 'shirt' && part > 0 && yf >= 0.6) { cand.length = 0; cand.push([names.indexOf('chest'), 1, 0]); }
    cand.sort((x, y) => y[1] - x[1]);
    const top = cand.slice(0, 2); const tot = top.reduce((s, c) => s + c[1], 0) || 1;
    top.forEach((c, k) => { si[i * 4 + k] = c[0] + 1; sw[i * 4 + k] = c[1] / tot; });
    best = top.length ? names[top[0][0]] : 'hips';
    if (/^upper/.test(best)) upperT = top[0][2];
    bestOf[i] = best; upperOf[i] = upperT; partOf[i] = part;
  }
  // ---- pintura por região (uma cor por triângulo → bordas nítidas) ----
  const c3 = new THREE.Vector3();
  const shoeA = new Float32Array(n);
  for (let t = 0; t < n; t += 3) {
    c3.set(0, 0, 0);
    for (let k = 0; k < 3; k++) { p.fromBufferAttribute(pos, t + k); c3.add(p); }
    c3.multiplyScalar(1 / 3);
    const yf = c3.y / H, ax = Math.abs(c3.x), part = partOf[t];
    const votes = [bestOf[t], bestOf[t + 1], bestOf[t + 2]];
    const best = votes.find((b, k) => votes.indexOf(b) !== k) || votes[0];
    const upperT = Math.min(upperOf[t], upperOf[t + 1], upperOf[t + 2]);
    let r = 1, g = 0, bl = 0;
    if (regionOf[part]) { r = 0; if (regionOf[part] === 'shirt') g = 1; }
    else if (yf < 0.048) { r = 0; for (let k = 0; k < 3; k++) shoeA[t + k] = 1; }                // sapatos
    else if (yf > (longPants ? 0.05 : 0.37) && yf < 0.565 && !/^(upper|fore|hand)/.test(best)) { r = 0; bl = 1; }      // bermuda / calça
    else if (yf >= 0.565 && yf < 0.83 && (/^(hips|spine|chest)/.test(best) || (/^upper/.test(best) && upperT < 0.5))) { r = 0; g = 1; } // camiseta
    else if (yf > 0.955 || (yf > 0.9 && c3.z < -0.03 * H) || (yf > 0.925 && c3.z < -0.01 && ax > 0.07 * H)) r = 0; // cabelo
    for (let k = 0; k < 3; k++) { col[(t + k) * 3] = r; col[(t + k) * 3 + 1] = g; col[(t + k) * 3 + 2] = bl; }
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('shoe', new THREE.BufferAttribute(shoeA, 1));
  geo.computeBoundingSphere();
  const base = { geo, J, H, names };
  cache.set(key, base);
  return base;
}

function paintMaterial(c) {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.62, metalness: 0, sheen: 0.45, sheenRoughness: 0.55, sheenColor: new THREE.Color('#ffd9c4') });
  const u = { uSkin: { value: new THREE.Color(c.skin) }, uShirt: { value: new THREE.Color(c.shirt) }, uPants: { value: new THREE.Color(c.pants) }, uDark: { value: new THREE.Color(c.dark) }, uShoes: { value: new THREE.Color(c.shoes || '#1c1c1e') } };
  m.userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'attribute float ao;\nattribute float shoe;\nvarying float vAo;\nvarying float vShoe;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vAo = ao; vShoe = shoe;');
    sh.fragmentShader = 'uniform vec3 uSkin, uShirt, uPants, uDark, uShoes;\nvarying float vAo;\nvarying float vShoe;\n' + sh.fragmentShader.replace('#include <color_fragment>',
      '#if defined( USE_COLOR )\n diffuseColor.rgb *= uSkin * vColor.r + uShirt * vColor.g + uPants * vColor.b + mix(uDark, uShoes, vShoe) * max(0.0, 1.0 - vColor.r - vColor.g - vColor.b);\n diffuseColor.rgb *= vAo * vAo;\n#endif');
  };
  m.customProgramCacheKey = () => 'humanPaint';
  return m;
}

// ---------------------------------------------------------------------------------------------------------
// MODO POSE ORIGINAL (padrão): mostra o model.glb exatamente como veio no arquivo.
//  - sem esqueleto/ossos criados por código, sem pesos automáticos, sem animação procedural;
//  - nenhum vértice alterado, sem computeVertexNormals(), sem flatShading forçado por este código
//    (o arquivo não tem normais; o GLTFLoader liga o sombreamento facetado sozinho, como manda o padrão glTF);
//  - só escala uniforme (setScalar). O rig antigo continua disponível com ?rig=1 na URL.
export const RIG = typeof location !== 'undefined' && new URLSearchParams(location.search).has('rig');
let RAW = null, RAW_NPC = null;
function prepRaw(gltfScene) {
  gltfScene.updateMatrixWorld(true);
  let mesh = null;
  gltfScene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
  const box = new THREE.Box3().setFromObject(mesh);
  // o material padrão do glTF é metálico (metalness 1); só esse parâmetro do material é ajustado
  mesh.material.metalness = 0; mesh.material.roughness = 0.75; mesh.material.color.set('#d9d6d2');
  return { mesh, box, height: box.max.y - box.min.y, busts: {} };
}
// hero: model.glb original; npc: versão leve gerada à parte (assets/man_npc.glb)
export function setRawHuman(gltfScene, npcScene) { RAW = prepRaw(gltfScene); RAW_NPC = npcScene ? prepRaw(npcScene) : RAW; }

// Só o tronco (da cintura para cima) para sentar ao volante: escolhe triângulos, não mexe em vértices.
function bustGeometry(R, cutFromFeet) {
  if (R.busts[cutFromFeet]) return R.busts[cutFromFeet];
  const g = R.mesh.geometry, P = g.attributes.position, cut = R.box.min.y + cutFromFeet;
  const I = g.index ? g.index.array : null, n = I ? I.length : P.count, keep = [];
  for (let t = 0; t < n; t += 3) {
    const a = I ? I[t] : t, b = I ? I[t + 1] : t + 1, c = I ? I[t + 2] : t + 2;
    if (!(P.getY(a) > cut && P.getY(b) > cut && P.getY(c) > cut)) continue;
    // sem antebraços/mãos (na A-pose eles atravessariam a porta); mantém tronco, ombros e braço
    const low = R.box.min.y + 1.25, arm = (v) => Math.abs(P.getX(v)) > 0.34 && P.getY(v) < low;
    if (arm(a) || arm(b) || arm(c)) continue;
    keep.push(a, b, c);
  }
  const bg = new THREE.BufferGeometry();
  for (const k of Object.keys(g.attributes)) bg.setAttribute(k, g.attributes[k]);   // mesmos atributos (compartilhados)
  bg.setIndex(keep);
  bg.computeBoundingSphere();
  R.busts[cutFromFeet] = bg;
  return bg;
}
const BUST_CUT = 0.9;   // metros a partir dos pés (modelo com 1,9 m)
export const BUST_HEIGHT = 1.904 - BUST_CUT;
export function createDriver({ hero = false, scale = 0.85 } = {}) {
  const R = hero ? RAW : RAW_NPC;
  const g = new THREE.Group();
  const m = new THREE.Mesh(bustGeometry(R, BUST_CUT), R.mesh.material);
  m.position.y = -(R.box.min.y + BUST_CUT);
  m.castShadow = false; m.receiveShadow = true;
  const holder = new THREE.Group(); holder.scale.setScalar(scale); holder.add(m); g.add(holder);
  return g;
}

function createRawHuman({ height = 1.8, hero = false } = {}) {
  const R = hero ? RAW : RAW_NPC;
  const root = new THREE.Group();
  const s = height / R.height;                   // escala uniforme
  const holder = new THREE.Group();
  holder.scale.setScalar(s);
  const m = new THREE.Mesh(R.mesh.geometry, R.mesh.material);  // geometria compartilhada, intacta
  m.position.y = -R.box.min.y;                 // pés no chão (posição do objeto, não dos vértices)
  m.castShadow = hero; m.receiveShadow = true;
  holder.add(m); root.add(holder);
  // pontos de encaixe (não deformam nada): mão esquerda e cabeça
  const hand = new THREE.Object3D(); hand.position.set(-0.55 * s, 0.93 * s, 0.05 * s); root.add(hand);
  const head = new THREE.Object3D(); head.position.set(0, 1.72 * s, 0); root.add(head);
  return { root, animate() {}, height, bones: { 'hand-1': hand, head }, setOutfit() {}, raw: true };
}

// ---------------------------------------------------------------------------------------------------------
// ESQUELETO v2 sobre o model.glb original (skinning na GPU: os vértices do arquivo não mudam).
// Juntas medidas no próprio modelo (fatias horizontais), pesos por região com transição só em volta das juntas.
// Coordenadas abaixo: pés em y = 0, modelo de referência com 1,903 m; escaladas para o tamanho real (k).
const JOINTS = {
  hips: [0, 0.93, -0.01], spine: [0, 1.06, -0.02], chest: [0, 1.26, -0.02], neck: [0, 1.56, -0.03], head: [0, 1.655, -0.01],
  thigh: [0.095, 0.90, -0.01], shin: [0.125, 0.52, -0.04], foot: [0.152, 0.095, -0.065],
  upper: [0.215, 1.43, -0.02], fore: [0.421, 1.16, -0.02], hand: [0.54, 0.99, -0.01],
};
const TORSO_HALF = [[0.86, 0.200], [0.90, 0.198], [1.00, 0.186], [1.10, 0.167], [1.20, 0.153], [1.26, 0.164], [1.30, 0.179], [1.34, 0.192], [1.38, 0.205]];
const sst = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function torsoHalf(y) {
  if (y <= TORSO_HALF[0][0]) return TORSO_HALF[0][1];
  for (let i = 1; i < TORSO_HALF.length; i++) if (y <= TORSO_HALF[i][0]) { const [y0, a] = TORSO_HALF[i - 1], [y1, b] = TORSO_HALF[i]; return a + (b - a) * (y - y0) / (y1 - y0); }
  return TORSO_HALF[TORSO_HALF.length - 1][1];
}
const BONE_NAMES = ['hips', 'spine', 'chest', 'neck', 'head', 'thigh1', 'shin1', 'foot1', 'upper1', 'fore1', 'hand1', 'thigh-1', 'shin-1', 'foot-1', 'upper-1', 'fore-1', 'hand-1'];

function buildSkin(R) {
  if (R.skin) return R.skin;
  const g = R.mesh.geometry, P = g.attributes.position, n = P.count, y0 = R.box.min.y, k = R.height / 1.903;
  const bi = (nm) => BONE_NAMES.indexOf(nm) + 1;   // 0 = raiz
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  const tB = [1.00, 1.17, 1.55, 1.65], tW = [0.06, 0.07, 0.04, 0.03], tN = ['hips', 'spine', 'chest', 'neck', 'head'];
  const sh = JOINTS.upper, el = JOINTS.fore, wr = JOINTS.hand;
  const ux0 = wr[0] - sh[0], uy0 = wr[1] - sh[1], ul = Math.hypot(ux0, uy0), ux = ux0 / ul, uy = uy0 / ul;
  const tE = Math.hypot(el[0] - sh[0], el[1] - sh[1]), tWr = ul;
  for (let i = 0; i < n; i++) {
    const x = P.getX(i) / k, y = (P.getY(i) - y0) / k, z = P.getZ(i) / k, ax = Math.abs(x), side = x >= 0 ? 1 : -1;
    const inf = [];
    // ---- tronco (cadeia hips → spine → chest → neck → head) ----
    let tor = null;
    for (let j = 0; j < tB.length; j++) if (Math.abs(y - tB[j]) < tW[j]) { const w = sst(tB[j] - tW[j], tB[j] + tW[j], y); tor = [[tN[j], 1 - w], [tN[j + 1], w]]; break; }
    if (!tor) { let j = 0; while (j < tB.length && y > tB[j]) j++; tor = [[tN[j], 1]]; }
    // ---- braço: projeção no eixo ombro → pulso ----
    const vx = ax - sh[0], vy = y - sh[1], t = vx * ux + vy * uy;
    const px = vx - t * ux, py = vy - t * uy, perp = Math.hypot(px, py, z - sh[2]);
    let armW = sst(-0.03, 0.05, t) * (1 - sst(0.10, 0.14, perp));
    if (y < 1.37) armW *= sst(torsoHalf(y) - 0.01, torsoHalf(y) + 0.02, ax);
    // ---- perna ----
    let legW = (1 - sst(0.80, 0.97, y)) * sst(0.0, 0.045, ax);
    if (ax > 0.32) legW = 0;
    let limb = null, limbW = 0;
    if (armW > legW && armW > 0.001) {
      limbW = armW;
      limb = t < (tE + tWr) / 2 ? [['upper' + side, 1 - sst(tE - 0.035, tE + 0.035, t)], ['fore' + side, sst(tE - 0.035, tE + 0.035, t)]]
        : [['fore' + side, 1 - sst(tWr - 0.03, tWr + 0.03, t)], ['hand' + side, sst(tWr - 0.03, tWr + 0.03, t)]];
    } else if (legW > 0.001) {
      limbW = legW;
      if (y > 0.30) { const w = 1 - sst(0.475, 0.565, y); limb = [['thigh' + side, 1 - w], ['shin' + side, w]]; }
      else { const w = 1 - sst(0.07, 0.13, y); limb = [['shin' + side, 1 - w], ['foot' + side, w]]; }
    }
    for (const [nm, w] of tor) inf.push([bi(nm), w * (1 - limbW)]);
    if (limb) for (const [nm, w] of limb) inf.push([bi(nm), w * limbW]);
    inf.sort((a, b) => b[1] - a[1]);
    let tot = 0; for (let q = 0; q < 4 && q < inf.length; q++) tot += inf[q][1];
    for (let q = 0; q < 4 && q < inf.length; q++) { si[i * 4 + q] = inf[q][0]; sw[i * 4 + q] = inf[q][1] / (tot || 1); }
  }
  const geo = new THREE.BufferGeometry();
  for (const key of Object.keys(g.attributes)) geo.setAttribute(key, g.attributes[key]);   // posições originais (compartilhadas)
  if (g.index) geo.setIndex(g.index);
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  geo.boundingBox = g.boundingBox; geo.boundingSphere = g.boundingSphere;
  if (!geo.boundingSphere) geo.computeBoundingSphere();
  R.skin = { geo, k };
  return R.skin;
}

function createSkinnedHuman({ height = 1.86, hero = false } = {}) {
  const R = hero ? RAW : RAW_NPC;
  const { geo, k } = buildSkin(R);
  const y0 = R.box.min.y;
  const J = (nm, side = 1) => { const j = JOINTS[nm]; return new THREE.Vector3(j[0] * side * k, j[1] * k + y0, j[2] * k); };
  const rootBone = new THREE.Bone(); rootBone.userData.world = new THREE.Vector3();
  const bones = [rootBone], byName = {};
  const mk = (name, parent, world) => {
    const b = new THREE.Bone(); b.name = name; b.position.copy(world).sub(parent.userData.world); b.userData.world = world.clone();
    parent.add(b); byName[name] = b; return b;
  };
  const hips = mk('hips', rootBone, J('hips')), spine = mk('spine', hips, J('spine')), chest = mk('chest', spine, J('chest'));
  const neck = mk('neck', chest, J('neck')), head = mk('head', neck, J('head'));
  const legs = [], arms = [];
  for (const sd of [1, -1]) {
    const thigh = mk('thigh' + sd, hips, J('thigh', sd)), shin = mk('shin' + sd, thigh, J('shin', sd)), foot = mk('foot' + sd, shin, J('foot', sd));
    const upper = mk('upper' + sd, chest, J('upper', sd)), fore = mk('fore' + sd, upper, J('fore', sd)), hand = mk('hand' + sd, fore, J('hand', sd));
    legs.push({ thigh, shin, foot, side: sd }); arms.push({ upper, fore, wrist: hand, side: sd });
  }
  for (const nm of BONE_NAMES) bones.push(byName[nm]);
  const mesh = new THREE.SkinnedMesh(geo, R.mesh.material);
  mesh.castShadow = hero; mesh.receiveShadow = true; mesh.frustumCulled = !hero;
  mesh.add(rootBone);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  const holder = new THREE.Group();
  holder.scale.setScalar(height / R.height);     // escala uniforme
  mesh.position.y = -y0;                         // pés no chão (posição do objeto)
  holder.add(mesh);
  const root = new THREE.Group(); root.add(holder);
  // braço aberto ~37° na A-pose: abaixa só 0,38 rad (o resto fica natural, sem esmagar o ombro)
  const animate = makeAnimator({ hips, spine, chest, head, legs, arms }, { hipBase: J('hips').y, armDown: 0.38, hs: 1, breatheScale: false });
  const bonesOut = Object.assign({}, byName, { 'hand-1': byName['hand-1'], head });
  return { root, animate, height, bones: bonesOut, setOutfit() {}, raw: true };
}

const POSE_ONLY = typeof location !== 'undefined' && new URLSearchParams(location.search).has('pose');
export function createHuman(srcGeo, opts = {}) {
  if (!RIG && RAW) return POSE_ONLY ? createRawHuman({ height: opts.female ? 1.72 : 1.86, hero: !!opts.hero })
    : createSkinnedHuman({ height: opts.female ? 1.72 : 1.86, hero: !!opts.hero });
  return createRiggedHuman(srcGeo, opts);
}

function createRiggedHuman(srcGeo, { female = false, longPants = false, skin = '#c99a7a', shirt = '#f2f2f2', pants = '#2d3e5c', dark = '#2a2320', shoes = null } = {}) {
  const { geo, J, H, names } = buildBase(srcGeo, female, longPants && !female);
  const root = new THREE.Group();
  const bones = [new THREE.Bone()]; // 0 = raiz
  const byName = {};
  const mk = (name, parent, world) => {
    const b = new THREE.Bone(); b.name = name;
    const pw = parent.userData.world || V(0, 0, 0);
    b.position.copy(world).sub(pw); b.userData.world = world.clone();
    parent.add(b); byName[name] = b; return b;
  };
  bones[0].userData.world = V(0, 0, 0);
  const hips = mk('hips', bones[0], J.hips);
  const spine = mk('spine', hips, J.spine), chest = mk('chest', spine, J.chest), neck = mk('neck', chest, J.neck), head = mk('head', neck, J.head);
  const legs = [], arms = [];
  for (const s of [1, -1]) {
    const m = (v) => V(v.x * s, v.y, v.z);
    const thigh = mk('thigh' + s, hips, m(J.hip)), shin = mk('shin' + s, thigh, m(J.knee)), foot = mk('foot' + s, shin, m(J.ankle));
    const upper = mk('upper' + s, chest, m(J.shoulder)), fore = mk('fore' + s, upper, m(J.elbow)), hand = mk('hand' + s, fore, m(J.wrist));
    legs.push({ thigh, shin, foot, side: s }); arms.push({ upper, fore, wrist: hand, side: s });
  }
  for (const nm of names) bones.push(byName[nm]);
  const mesh = new THREE.SkinnedMesh(geo, paintMaterial({ skin, shirt, pants: pants || shirt, dark, shoes: shoes || dark }));
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  mesh.add(bones[0]);
  bones[0].updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  root.add(mesh);
  const animate = makeAnimator({ hips, spine, chest, head, legs, arms }, { hipBase: J.hips.y, armDown: Math.max(0, J.armAngle - 0.13), hs: H / 1.9, breatheScale: false });
  // ---- roupa trocável: cores, boné e logo da marca no peito ----
  const U = mesh.material.userData.u;
  let cap = null, logo = null;
  function setOutfit(o = {}) {
    if (o.shirt) U.uShirt.value.set(o.shirt);
    if (o.pants) U.uPants.value.set(o.pants);
    if (o.shoes) U.uShoes.value.set(o.shoes);
    if ('cap' in o) {
      if (cap) { cap.removeFromParent(); cap = null; }
      if (o.cap) {
        cap = new THREE.Group();
        const cm = new THREE.MeshStandardMaterial({ color: o.cap.color, roughness: 0.7 });
        const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2), cm);
        dome.scale.set(0.108, 0.08, 0.118); cap.add(dome);
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.012, 18, 1, false, -Math.PI / 2, Math.PI), cm);
        brim.scale.set(1.0, 1, 1.15); brim.position.set(0, 0.004, 0.06); cap.add(brim);
        if (o.cap.logo) {
          const lm = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.04), new THREE.MeshStandardMaterial({ map: o.cap.logo, transparent: true, alphaTest: 0.3, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }));
          lm.position.set(0, 0.045, 0.105); lm.rotation.x = -0.45; cap.add(lm);
        }
        cap.traverse((q) => { if (q.isMesh) q.castShadow = true; });
        cap.position.set(0, 0.95 * H - J.head.y, -0.012);
        byName.head.add(cap);
      }
    }
    if ('logo' in o) {
      if (logo) { logo.removeFromParent(); logo = null; }
      if (o.logo) {
        logo = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.15), new THREE.MeshStandardMaterial({ map: o.logo, transparent: true, alphaTest: 0.25, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 }));
        logo.position.set(0.045, 0.045 * H, 0.128 * H / 1.9 + 0.005);
        byName.chest.add(logo);
      }
    }
  }
  return { root, animate, height: H, bones: byName, setOutfit };
}

export const SKIN_TONES = ['#f1c7a8', '#e0ac88', '#c68e68', '#a56f4e', '#7d4f35', '#5a3824'];
export const SHIRTS = ['#f2f2f2', '#1d1f24', '#d94a5a', '#3f7fd8', '#2bb3a8', '#f5a65b', '#8f6ad8', '#e8d36a', '#6b8f4e', '#ff7fb0'];
export const PANTS = ['#2d3e5c', '#1f1f22', '#7b6a55', '#4b5563', '#c9b48a', '#3b4f3a', '#e8e4da'];
export const HAIR = ['#1c1714', '#3a2a1f', '#6b4a2b', '#a87a46', '#d9c08a', '#2b2b2b'];
