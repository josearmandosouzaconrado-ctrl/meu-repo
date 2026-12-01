// Carrega os modelos 3D (personagem, veículos, distrito de Miami) e prepara para o jogo.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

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
  const manGeo = humanGeo(man), manGeoLo = humanGeo(manLo);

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
    vehicles[node.name] = { node, size: box.getSize(new THREE.Vector3()) };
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
