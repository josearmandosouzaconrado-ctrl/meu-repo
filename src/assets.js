// Carrega os modelos 3D (personagem, veículos, distrito de Miami) e prepara para o jogo.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { setRawHuman, RIG } from './human.js';

const loader = new GLTFLoader();
// window.__assetExt permite servir os modelos como glTF embutido (.gltf.json) onde .glb não é aceito.
const load = (url) => new Promise((res, rej) => loader.load(url.replace(/\.glb$/, window.__assetExt || '.glb'), res, undefined, rej));

export const glassMat = new THREE.MeshPhysicalMaterial({
  color: '#0a1016', transparent: true, opacity: 0.3, roughness: 0.03, metalness: 0.1, envMapIntensity: 1.6, depthWrite: false, side: THREE.DoubleSide,
});

// Árvores e arbusto feitos no Blender (tools/blender_trees.py → assets/trees.glb)
export async function loadTrees() {
  const g = await load('assets/trees.glb').catch(() => null);
  if (!g) return null;
  const byName = {};
  g.scene.traverse((o) => { if (o.isMesh) byName[o.name] = o; });
  const prep = (o, leaves) => {
    if (!o) return null;
    const geo = o.geometry.clone(); o.material = o.material.clone();
    if (leaves) {   // normais "esféricas" a partir do centro da copa: luz suave como uma copa de verdade
      geo.computeBoundingBox(); const c = geo.boundingBox.getCenter(new THREE.Vector3()); c.y -= (geo.boundingBox.max.y - geo.boundingBox.min.y) * 0.15;
      const P = geo.attributes.position, N = geo.attributes.normal, v = new THREE.Vector3();
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).sub(c).normalize(); N.setXYZ(i, v.x, v.y, v.z); }
      N.needsUpdate = true;
      const m = o.material; m.alphaTest = 0.45; m.transparent = false; m.side = THREE.DoubleSide; m.roughness = 0.8; m.metalness = 0;
      if (m.map) m.map.anisotropy = 4;
      m.alphaTest = 0.4; m.depthWrite = true;   // o glTF veio como BLEND (sem gravar profundidade): vira recorte
      // de longe o mipmap "apaga" as folhas (alpha médio cai): reforça o alpha conforme o nível de mip
      m.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', `
          #ifdef USE_MAP
            vec2 ddx = dFdx(vMapUv * 512.0), ddy = dFdy(vMapUv * 512.0);
            diffuseColor.a *= 1.0 + 0.45 * max(0.0, 0.5 * log2(max(dot(ddx, ddx), dot(ddy, ddy))));
          #endif
          if (diffuseColor.a < alphaTest) discard;`);
      };
      m.customProgramCacheKey = () => 'leafMip';
    } else { o.material.roughness = 0.95; o.material.metalness = 0; }
    return { geo, mat: o.material };
  };
  const variants = [0, 1, 2].map((i) => ({ trunk: prep(byName['tree' + i + '_trunk'], false), leaves: prep(byName['tree' + i + '_leaves'], true) })).filter((v) => v.trunk && v.leaves);
  return { variants, bush: prep(byName.bush0_leaves, true) };
}

export async function loadAssets(onStep = () => {}) {
  const [man, manLo, manNpc, veh, miami] = await Promise.all([
    load('assets/man.glb').then((r) => { onStep('personagem'); return r; }),
    load('assets/man_lo.glb'),
    load('assets/man_npc.glb'),
    load('assets/vehicles.glb').then((r) => { onStep('veículos'); return r; }),
    load('assets/miami.glb').then((r) => { onStep('Miami'); return r; }).catch(() => null),
  ]);

  // Personagem: geometria em float, pés em y = 0, frente para +z (versão leve para os NPCs)
  setRawHuman(man.scene, manNpc.scene);
  const manGeo = RIG ? humanGeo(man) : null, manGeoLo = humanGeo(manLo);

  // Veículos: um nó por modelo; vidro vira material transparente (dá para ver o interior)
  const vehicles = {};
  for (const node of veh.scene.children) {
    node.traverse((o) => {
      if (!o.isMesh) return;
      if (/glass/.test(o.name) || o.material.name === 'glass') { o.material = glassMat; o.castShadow = false; o.renderOrder = 2; }
      else {
        o.material.roughness = 0.42; o.material.metalness = 0.25; o.material.envMapIntensity = 1.2;
        o.material.side = THREE.DoubleSide;
        if (o.material.map) o.material.map.anisotropy = 8;
        o.castShadow = true;
      }
      o.receiveShadow = true;
    });
    const box = new THREE.Box3().setFromObject(node);
    const spec = WHEELS[node.name];
    const split = spec ? splitWheels(node, spec, box) : { body: node, wheels: [] };
    const gb = new THREE.Box3(); split.body.traverse((o) => { if (o.isMesh && o.material === glassMat) { o.geometry.computeBoundingBox(); gb.union(o.geometry.boundingBox); } });
    vehicles[node.name] = { node: split.body, wheels: split.wheels, r: spec ? spec.r : 0.36, size: box.getSize(new THREE.Vector3()), glass: gb.isEmpty() ? null : gb };
  }

  return { manGeo, manGeoLo, vehicles, miami: miami ? miami.scene : null };
}

function humanGeo(gltf) {
  let mesh = null;
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
  const src = mesh.geometry, n = src.attributes.position.count;
  const pos = new Float32Array(n * 3), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(src.attributes.position, i).applyMatrix4(mesh.matrixWorld); pos.set([v.x, v.y, v.z], i * 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  if (src.index) g.setIndex(src.index.clone());
  g.computeBoundingBox();
  g.translate(-(g.boundingBox.min.x + g.boundingBox.max.x) / 2, -g.boundingBox.min.y, -(g.boundingBox.min.z + g.boundingBox.max.z) / 2);
  g.computeBoundingBox();
  return g;
}


// Centro (z) e raio das rodas de cada modelo do pacote (achados pelo contato com o chão)
const WHEELS = {
  st_1: { r: 0.40, z: [-1.03, 1.23] }, st_2: { r: 0.38, z: [-1.28, 1.57] }, st_3: { r: 0.34, z: [-1.14, 1.575] },
  st_4: { r: 0.36, z: [-1.415, 1.36] }, st_5: { r: 0.36, z: [-1.275, 1.535] }, st_7: { r: 0.48, z: [-2.14, 3.79] },
  st_11: { r: 0.42, z: [-1.725, 2.345] }, st_15: { r: 0.55, z: [-2.55, -1.3, 2.25] }, st_16: { r: 0.52, z: [-2.29, -1.1, 2.19] },
  st_32: { r: 0.5, z: [-4.02, -2.99, 3.75] }, st_34: { r: 0.5, z: [-3.57, -2.51, 3.67] },
  st_24: { r: 0.36, z: [-1.13, 1.57] }, st_25: { r: 0.37, z: [-1.35, 1.505] }, st_26: { r: 0.37, z: [-1.275, 1.62] }, st_37: { r: 0.36, z: [-0.91, 1.13] },
};

// Separa os triângulos das rodas do resto da carroceria.
// Para cada roda: pega só triângulos com os 3 vértices na faixa externa do pneu (lado certo) e dentro do raio;
// recalcula o centro real a partir do que foi pego (2 passadas) e descarta o que não for redondo.
function splitWheels(node, spec, box) {
  const xm = Math.max(Math.abs(box.min.x), Math.abs(box.max.x)), BAND = 0.42;
  const body = new THREE.Group(); body.name = node.name;
  node.updateMatrixWorld(true);
  const inv = node.matrixWorld.clone().invert(), rel = new THREE.Matrix4();
  const items = [];
  node.traverse((o) => {
    if (!o.isMesh) return;
    const g0 = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g0.applyMatrix4(rel.multiplyMatrices(inv, o.matrixWorld));
    items.push({ g0, o, isGlass: o.material === glassMat });
  });
  const triIn = (pos, t, side, hy, hz, r) => {
    for (let v = 0; v < 3; v++) {
      const x = pos.getX(t + v), dy = pos.getY(t + v) - hy, dz = pos.getZ(t + v) - hz;
      if (Math.sign(x) !== side || Math.abs(x) < xm - BAND || dy * dy + dz * dz > r * r) return false;
    }
    return true;
  };
  const defs = [];
  spec.z.forEach((wz, k) => {
    for (const side of [-1, 1]) {
      let hy = spec.r, hz = wz, r = spec.r * 1.08, bb = null;
      for (let pass = 0; pass < 2; pass++) {
        const b = new THREE.Box3(); let cnt = 0;
        for (const it of items) {
          if (it.isGlass) continue;
          const pos = it.g0.attributes.position;
          for (let t = 0; t < pos.count; t += 3) if (triIn(pos, t, side, hy, hz, r)) { cnt++; for (let v = 0; v < 3; v++) b.expandByPoint(new THREE.Vector3().fromBufferAttribute(pos, t + v)); }
        }
        if (cnt < 12) { bb = null; break; }
        bb = b; hy = (b.min.y + b.max.y) / 2; hz = (b.min.z + b.max.z) / 2;
        r = Math.max(b.max.y - b.min.y, b.max.z - b.min.z) / 2 * 1.04;
      }
      if (!bb) continue;
      const dy = bb.max.y - bb.min.y, dz = bb.max.z - bb.min.z;
      const round = Math.abs(dy - dz) < 0.2 * Math.max(dy, dz) && dy > spec.r * 1.4 && dy < spec.r * 2.6 && bb.min.y < 0.1;
      if (round) defs.push({ k, side, hy, hz, r, x: (bb.min.x + bb.max.x) / 2 });
    }
  });
  const parts = defs.map(() => []);
  for (const it of items) {
    const pos = it.g0.attributes.position, n = pos.count;
    const owner = new Int16Array(n / 3).fill(-1);
    if (!it.isGlass) for (let t = 0; t < n; t += 3) {
      for (let d = 0; d < defs.length; d++) { const w = defs[d]; if (triIn(pos, t, w.side, w.hy, w.hz, w.r)) { owner[t / 3] = d; break; } }
    }
    const groups = new Map();
    for (let t = 0; t < n / 3; t++) { const k = owner[t]; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); }
    for (const [k, list] of groups) {
      const ng = new THREE.BufferGeometry();
      for (const name of Object.keys(it.g0.attributes)) {
        const src = it.g0.attributes[name], sz = src.itemSize, arr = new Float32Array(list.length * 3 * sz);
        list.forEach((t, i) => { for (let v = 0; v < 3; v++) for (let c = 0; c < sz; c++) arr[(i * 3 + v) * sz + c] = src.array[(t * 3 + v) * sz + c]; });
        ng.setAttribute(name, new THREE.BufferAttribute(arr, sz));
      }
      const mesh = new THREE.Mesh(ng, it.o.material); mesh.castShadow = it.o.castShadow; mesh.receiveShadow = true; mesh.renderOrder = it.o.renderOrder;
      if (k < 0) body.add(mesh); else parts[k].push(mesh);
    }
  }
  const maxZ = Math.max(...defs.map((d) => d.hz));
  const wheels = defs.map((w, d) => {
    const hub = new THREE.Vector3(w.x, w.hy, w.hz), grp = new THREE.Group();
    for (const m of parts[d]) { m.geometry.translate(-hub.x, -hub.y, -hub.z); grp.add(m); }
    return { group: grp, hub, front: Math.abs(w.hz - maxZ) < 0.05 && w.hz > 0, side: w.side };
  });
  return { body, wheels };
}
