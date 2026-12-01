import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Caixa com UV em metros (u ao longo da face, v na altura), escalável por su/sv e com offset.
// faces: 'px','nx','py','ny','pz','nz'
export function boxGeo(w, h, d, faces = ['px', 'nx', 'py', 'pz', 'nz'], uv = {}) {
  const { su = 1, sv = 1, ou = 0, ov = 0 } = uv;
  const a = w / 2, b = h / 2, c = d / 2;
  const defs = {
    px: { n: [1, 0, 0], p: [[a, -b, c], [a, -b, -c], [a, b, -c], [a, b, c]], W: d, H: h },
    nx: { n: [-1, 0, 0], p: [[-a, -b, -c], [-a, -b, c], [-a, b, c], [-a, b, -c]], W: d, H: h },
    pz: { n: [0, 0, 1], p: [[-a, -b, c], [a, -b, c], [a, b, c], [-a, b, c]], W: w, H: h },
    nz: { n: [0, 0, -1], p: [[a, -b, -c], [-a, -b, -c], [-a, b, -c], [a, b, -c]], W: w, H: h },
    py: { n: [0, 1, 0], p: [[-a, b, c], [a, b, c], [a, b, -c], [-a, b, -c]], W: w, H: d },
    ny: { n: [0, -1, 0], p: [[-a, -b, -c], [a, -b, -c], [a, -b, c], [-a, -b, c]], W: w, H: d },
  };
  const pos = [], nor = [], uvs = [];
  for (const f of faces) {
    const q = defs[f];
    const uq = [[0, 0], [q.W, 0], [q.W, q.H], [0, q.H]];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      pos.push(...q.p[i]); nor.push(...q.n);
      uvs.push(uq[i][0] / su + ou, uq[i][1] / sv + ov);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return g;
}

export const ALL = ['px', 'nx', 'py', 'pz', 'nz'];
export const SIDES = ['px', 'nx', 'pz', 'nz'];

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
const _e = new THREE.Euler();

export function normalizeGeo(geo) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  g.morphAttributes = {};
  return g;
}

export function transformed(geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const g = normalizeGeo(geo);
  _m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz));
  g.applyMatrix4(_m);
  return g;
}

export function merge(list) { return mergeGeometries(list.map(normalizeGeo)); }

// Junta todas as peças estáticas por material => poucas draw calls.
export class Batcher {
  constructor() { this.groups = new Map(); }
  add(mat, geo, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    if (!this.groups.has(mat)) this.groups.set(mat, []);
    this.groups.get(mat).push(transformed(geo, x, y, z, rx, ry, rz, sx, sy, sz));
  }
  build(parent) {
    const meshes = [];
    for (const [mat, list] of this.groups) {
      const geo = mergeGeometries(list);
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = !mat.userData.noCast;
      mesh.receiveShadow = !mat.userData.noReceive;
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      parent.add(mesh); meshes.push(mesh);
    }
    this.groups.clear();
    return meshes;
  }
}

export function instanced(geo, mat, items, parent, { cast = true, receive = true } = {}) {
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  items.forEach((it, i) => {
    _m.compose(_v.set(it.x, it.y || 0, it.z), _q.setFromEuler(_e.set(it.rx || 0, it.ry || 0, it.rz || 0, 'YXZ')), _s.setScalar(it.s || 1));
    if (it.sy) _s.y = it.sy;
    _m.compose(_v, _q, _s);
    mesh.setMatrixAt(i, _m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = cast; mesh.receiveShadow = receive;
  mesh.computeBoundingSphere();
  parent.add(mesh);
  return mesh;
}
