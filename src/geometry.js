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
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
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
    // agrupa por material E por pedaço do mapa (120 m) para o frustum culling funcionar
    const big = geo.boundingSphere ? geo.boundingSphere.radius > 200 : false;
    const key = big ? 'all' : `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
    if (!this.groups.has(mat)) this.groups.set(mat, new Map());
    const m = this.groups.get(mat);
    if (!m.has(key)) m.set(key, []);
    m.get(key).push(transformed(geo, x, y, z, rx, ry, rz, sx, sy, sz));
  }
  build(parent) {
    const meshes = [];
    for (const [mat, chunks] of this.groups) for (const list of chunks.values()) {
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

const CHUNK = 220;
// Instâncias divididas por pedaço do mapa (permite culling por câmera e por sombra)
export function instanced(geo, mat, items, parent, opts = {}) {
  const groups = new Map();
  for (const it of items) { const k = `${Math.floor(it.x / 130)},${Math.floor(it.z / 130)}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(it); }
  const meshes = [];
  for (const list of groups.values()) meshes.push(instancedOne(geo, mat, list, parent, opts));
  return meshes;
}
function instancedOne(geo, mat, items, parent, { cast = true, receive = true } = {}) {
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

// Telhado de quatro águas (base w × d, altura h) com UV em metros para telhas.
export function hipRoofGeo(w, d, h, tile = 2) {
  const ridgeAlongX = w >= d, a = w / 2, b = d / 2;
  const r = ridgeAlongX ? Math.max(0, a - b) : Math.max(0, b - a);
  const R0 = ridgeAlongX ? [-r, h, 0] : [0, h, -r], R1 = ridgeAlongX ? [r, h, 0] : [0, h, r];
  const c = { nn: [-a, 0, -b], pn: [a, 0, -b], pp: [a, 0, b], np: [-a, 0, b] };
  const tris = [];
  if (ridgeAlongX) {
    tris.push([c.np, c.pp, R1], [c.np, R1, R0]);           // frente (+z)
    tris.push([c.pn, c.nn, R0], [c.pn, R0, R1]);           // trás (-z)
    tris.push([c.pp, c.pn, R1]); tris.push([c.nn, c.np, R0]);
  } else {
    tris.push([c.pp, c.pn, R0], [c.pp, R0, R1]);           // +x
    tris.push([c.nn, c.np, R1], [c.nn, R1, R0]);           // -x
    tris.push([c.np, c.pp, R1]); tris.push([c.pn, c.nn, R0]);
  }
  const pos = [], uv = [];
  const v3 = (p) => new THREE.Vector3(...p);
  for (const t of tris) {
    const [A, B, C] = t.map(v3);
    const n = new THREE.Vector3().subVectors(B, A).cross(new THREE.Vector3().subVectors(C, A)).normalize();
    const up = new THREE.Vector3(0, 1, 0).sub(n.clone().multiplyScalar(n.y)).normalize();
    const side = new THREE.Vector3().crossVectors(up, n).normalize();
    for (const P of [A, B, C]) { pos.push(P.x, P.y, P.z); uv.push(P.dot(side) / tile, P.dot(up) / tile); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
