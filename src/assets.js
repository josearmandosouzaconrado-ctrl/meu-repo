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

export async function loadAssets(onStep = () => {}) {
  const [man, manLo, veh, miami] = await Promise.all([
    load('assets/man.glb').then((r) => { onStep('personagem'); return r; }),
    load('assets/man_lo.glb'),
    load('assets/vehicles.glb').then((r) => { onStep('veículos'); return r; }),
    load('assets/miami.glb').then((r) => { onStep('Miami'); return r; }).catch(() => null),
  ]);

  // Personagem: geometria em float, pés em y = 0, frente para +z (versão leve para os NPCs)
  setRawHuman(man.scene);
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
    vehicles[node.name] = { node: split.body, wheels: split.wheels, r: spec ? spec.r : 0.36, size: box.getSize(new THREE.Vector3()) };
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
  st_24: { r: 0.36, z: [-1.13, 1.57] }, st_25: { r: 0.37, z: [-1.35, 1.505] }, st_26: { r: 0.37, z: [-1.275, 1.62] }, st_37: { r: 0.36, z: [-0.91, 1.13] },
};

// Separa os triângulos das rodas (cilindro em volta de cada cubo, na lateral) do resto da carroceria
function splitWheels(node, spec, box) {
  const xm = Math.max(Math.abs(box.min.x), Math.abs(box.max.x));
  const body = new THREE.Group(); body.name = node.name;
  const wheelParts = new Map();   // chave 'k,lado' -> lista de {geo, mat}
  node.updateMatrixWorld(true);
  const inv = node.matrixWorld.clone().invert(), rel = new THREE.Matrix4();
  node.traverse((o) => {
    if (!o.isMesh) return;
    const g0 = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g0.applyMatrix4(rel.multiplyMatrices(inv, o.matrixWorld));
    const pos = g0.attributes.position, n = pos.count, isGlass = o.material === glassMat;
    const owner = new Int16Array(n / 3).fill(-1);
    if (!isGlass) for (let t = 0; t < n; t += 3) {
      let cx = 0; for (let v = 0; v < 3; v++) cx += pos.getX(t + v); cx /= 3;
      if (Math.abs(cx) < xm - 0.62) continue;
      spec.z.forEach((wz, k) => {
        let ok = true;
        for (let v = 0; v < 3 && ok; v++) { const dy = pos.getY(t + v) - spec.r, dz = pos.getZ(t + v) - wz; if (dy * dy + dz * dz > (spec.r * 1.06) ** 2) ok = false; }
        if (ok) owner[t / 3] = k * 2 + (cx > 0 ? 1 : 0);
      });
    }
    const groups = new Map();
    for (let t = 0; t < n / 3; t++) { const k = owner[t]; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); }
    for (const [k, list] of groups) {
      const ng = new THREE.BufferGeometry();
      for (const name of Object.keys(g0.attributes)) {
        const src = g0.attributes[name], sz = src.itemSize, arr = new Float32Array(list.length * 3 * sz);
        list.forEach((t, i) => { for (let v = 0; v < 3; v++) for (let c = 0; c < sz; c++) arr[(i * 3 + v) * sz + c] = src.array[(t * 3 + v) * sz + c]; });
        ng.setAttribute(name, new THREE.BufferAttribute(arr, sz));
      }
      const mesh = new THREE.Mesh(ng, o.material); mesh.castShadow = o.castShadow; mesh.receiveShadow = true; mesh.renderOrder = o.renderOrder;
      if (k < 0) body.add(mesh);
      else { if (!wheelParts.has(k)) wheelParts.set(k, []); wheelParts.get(k).push(mesh); }
    }
  });
  const wheels = [];
  for (const [k, meshes] of wheelParts) {
    const wz = spec.z[k >> 1], side = k & 1 ? 1 : -1;
    const bb = new THREE.Box3(); meshes.forEach((m) => { m.geometry.computeBoundingBox(); bb.union(m.geometry.boundingBox); });
    const hub = new THREE.Vector3((bb.min.x + bb.max.x) / 2, spec.r, wz);
    const grp = new THREE.Group();
    for (const m of meshes) { m.geometry.translate(-hub.x, -hub.y, -hub.z); grp.add(m); }
    wheels.push({ group: grp, hub, front: wz > 0 && wz === Math.max(...spec.z), side });
  }
  return { body, wheels };
}
