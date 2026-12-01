// Boneco de teste (manequim articulado) com animação procedural de idle / andar / correr / pular.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

export function createMannequin({ color = '#f4f4f2', joint = '#c9c9c9', accent = null } = {}) {
  // Todas as peças viram UMA malha com esqueleto (1 draw call por boneco).
  const body = color, jm = joint, acc = accent || color;
  const root = new THREE.Group();
  const skelRoot = new THREE.Bone();
  const bones = [skelRoot];
  const parts = [];
  const mk = (geo, col, parent, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
    const o = new THREE.Object3D();
    o.position.set(x, y, z); o.scale.set(sx, sy, sz);
    parent.add(o);
    parts.push({ geo, col, o, bone: parent });
    return o;
  };
  const pivot = (parent, x, y, z) => { const g = new THREE.Bone(); g.position.set(x, y, z); parent.add(g); bones.push(g); return g; };
  const sph = (r, ws = 20, hs = 14) => new THREE.SphereGeometry(r, ws, hs);
  const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 6, 14);

  const hips = pivot(skelRoot, 0, 0.98, 0);
  mk(sph(1), acc === body ? body : acc, hips, 0, 0, 0, 0.165, 0.11, 0.12);
  const spine = pivot(hips, 0, 0.07, 0);
  mk(cap(0.105, 0.1), jm, spine, 0, 0.1, 0);
  const chest = pivot(spine, 0, 0.2, 0);
  mk(sph(1), acc === body ? body : acc, chest, 0, 0.12, 0.005, 0.19, 0.22, 0.125);
  const neck = pivot(chest, 0, 0.33, 0);
  mk(new THREE.CylinderGeometry(0.042, 0.05, 0.1, 12), jm, neck, 0, 0.03, 0);
  const head = pivot(neck, 0, 0.09, 0);
  mk(sph(1, 24, 18), body, head, 0, 0.1, 0.008, 0.098, 0.122, 0.108);
  mk(sph(1, 12, 8), body, head, 0, 0.055, 0.06, 0.05, 0.045, 0.05); // queixo / face

  const legs = [], arms = [];
  for (const s of [-1, 1]) {
    const hip = pivot(hips, s * 0.095, -0.04, 0);
    mk(sph(0.07), jm, hip);
    const thigh = pivot(hip, 0, 0, 0);
    mk(cap(0.07, 0.28), body, thigh, 0, -0.21, 0);
    const knee = pivot(thigh, 0, -0.43, 0);
    mk(sph(0.058), jm, knee);
    const shin = pivot(knee, 0, 0, 0);
    mk(cap(0.056, 0.3), body, shin, 0, -0.2, 0);
    const ankle = pivot(shin, 0, -0.41, 0);
    mk(sph(0.042), jm, ankle);
    const foot = pivot(ankle, 0, 0, 0);
    const f = mk(cap(0.045, 0.12), body, foot, 0, -0.03, 0.06);
    f.rotation.x = Math.PI / 2; f.scale.set(1.05, 1, 0.8);
    legs.push({ thigh, shin, foot, side: s });

    const sh = pivot(chest, s * 0.215, 0.24, 0);
    mk(sph(0.062), jm, sh);
    const upper = pivot(sh, 0, 0, 0);
    mk(cap(0.048, 0.2), body, upper, 0, -0.15, 0);
    const elbow = pivot(upper, 0, -0.29, 0);
    mk(sph(0.044), jm, elbow);
    const fore = pivot(elbow, 0, 0, 0);
    mk(cap(0.04, 0.18), body, fore, 0, -0.13, 0);
    const wrist = pivot(fore, 0, -0.26, 0);
    const hand = mk(sph(1), body, wrist, 0, -0.06, 0.005, 0.035, 0.075, 0.025);
    hand.rotation.y = s * 0.3;
    arms.push({ upper, fore, wrist, side: s });
  }

  const animate = makeAnimator({ hips, spine, chest, head, legs, arms });

  // Monta a malha esfolada (skinning rígido: cada peça pertence a 1 osso)
  skelRoot.updateMatrixWorld(true);
  const geos = parts.map(({ geo, col, o, bone }) => {
    o.updateMatrixWorld(true);
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k);
    g.applyMatrix4(o.matrixWorld);
    const n = g.attributes.position.count, c = new THREE.Color(col);
    const colors = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    const bi = bones.indexOf(bone);
    for (let i = 0; i < n; i++) { colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b; si[i * 4] = bi; sw[i * 4] = 1; }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    o.removeFromParent();
    return g;
  });
  const merged = mergeGeometries(geos);
  const mat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.34, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.25 });
  const mesh = new THREE.SkinnedMesh(merged, mat);
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  mesh.add(skelRoot);
  mesh.bind(new THREE.Skeleton(bones));
  root.add(mesh);
  return { root, animate };
}

// Animação procedural compartilhada (manequim e personagem com esqueleto).
export function makeAnimator({ hips, spine, chest, head, legs, arms }, { hipBase = 0.98, armDown = 0, hs = 1, breatheScale = true } = {}) {
  const st = { phase: 0, t: 0 };
  const pose = {};
  const set = (key, obj, axis, target, k, dt) => {
    const id = key;
    pose[id] = damp(pose[id] ?? 0, target, k, dt);
    obj.rotation[axis] = pose[id];
  };

  return function animate(dt, { speed = 0, grounded = true, vy = 0, hold = false }) {
    st.t += dt;
    const walk = Math.min(1, speed / 2.0), run = Math.max(0, Math.min(1, (speed - 2.6) / 3.2));
    st.phase += dt * (speed > 0.1 ? 2.6 + speed * 1.1 : 0);
    const ph = st.phase;
    const k = 14;
    const amp = 0.55 * walk + 0.35 * run;
    let hipsY = hipBase, lean = 0.05 * walk + 0.2 * run;

    if (!grounded) {
      const up = vy > 0 ? 1 : 0;
      for (const l of legs) {
        set('th' + l.side, l.thigh, 'x', l.side > 0 ? -0.9 : -0.35 - up * 0.2, 10, dt);
        set('sh' + l.side, l.shin, 'x', l.side > 0 ? 1.3 : 0.7, 10, dt);
        set('ft' + l.side, l.foot, 'x', 0.3, 10, dt);
      }
      for (const a of arms) {
        set('ua' + a.side, a.upper, 'x', -0.6 * up - 0.2, 10, dt);
        set('uz' + a.side, a.upper, 'z', a.side * 0.5 - a.side * armDown * 0.5, 10, dt);
        set('fa' + a.side, a.fore, 'x', -0.8, 10, dt);
      }
      lean = 0.12;
    } else {
      for (const l of legs) {
        const p = ph + (l.side > 0 ? 0 : Math.PI);
        const sw = Math.sin(p);
        set('th' + l.side, l.thigh, 'x', -sw * amp, k, dt);
        const kneeBend = Math.max(0, Math.cos(p)) * (0.5 * walk + 0.9 * run) + Math.max(0, -sw) * 0.25 * walk;
        set('sh' + l.side, l.shin, 'x', kneeBend + 0.03, k, dt);
        set('ft' + l.side, l.foot, 'x', -Math.min(0, Math.cos(p)) * 0.25 * walk - 0.05 * walk, k, dt);
      }
      for (const a of arms) {
        const p = ph + (a.side > 0 ? Math.PI : 0);
        const idle = (1 - walk) * Math.sin(st.t * 1.6) * 0.03;
        if (!(hold && a.side === -1)) {
          set('ua' + a.side, a.upper, 'x', -Math.sin(p) * (0.45 * walk + 0.4 * run) + idle, k, dt);
          set('uz' + a.side, a.upper, 'z', a.side * (0.07 + 0.08 * run) - a.side * armDown, k, dt);
          set('fa' + a.side, a.fore, 'x', -(0.18 + 0.35 * walk + 0.9 * run), k, dt);
        } else {   // segurando a prancheta na frente do peito
          set('ua' + a.side, a.upper, 'x', -0.55, 8, dt);
          set('uz' + a.side, a.upper, 'z', -a.side * armDown + 0.42, 8, dt);
          set('fa' + a.side, a.fore, 'x', -1.35, 8, dt);
        }
      }
      hipsY = hipBase - Math.abs(Math.cos(ph)) * (0.03 * walk + 0.05 * run) * hs - 0.03 * run * hs;
    }
    pose.hy = damp(pose.hy ?? hipBase, hipsY, 18, dt);
    hips.position.y = pose.hy;
    set('lean', spine, 'x', lean, 8, dt);
    set('twist', chest, 'y', Math.sin(ph) * 0.12 * walk, k, dt);
    hips.rotation.y = -Math.sin(ph) * 0.08 * walk;
    const breathe = 1 + Math.sin(st.t * 2.2) * 0.012 * (1 - walk);
    if (breatheScale) chest.scale.set(breathe, breathe, breathe);
    set('headx', head, 'x', (hold ? 0.38 : 0) - lean * 0.6 + Math.sin(st.t * 0.7) * 0.02 * (1 - walk), 6, dt);
  };
}
