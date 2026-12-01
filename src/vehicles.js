// Carros: modelo procedural (perfil extrudado com bisel), trânsito em grade com curvas suaves e direção arcade.
import * as THREE from 'three';
import { P, roadLine, LANE, heightAt, GI0, GI1, GJ0, GJ1 } from './city.js';
import { merge, transformed, boxGeo, ALL } from './geometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PALETTE = ['#f2f2f0', '#141518', '#b3121d', '#1d4ea6', '#f2c14e', '#1fae9c', '#ff6fa8', '#8b9098', '#f07b2f', '#4b2c7a', '#0e6b3a', '#d9d4c7'];

export const sharedCarMats = {
  glass: new THREE.MeshPhysicalMaterial({ color: '#0b1016', metalness: 0.1, roughness: 0.04, clearcoat: 1, envMapIntensity: 1.6 }),
  trim: new THREE.MeshStandardMaterial({ color: '#17181b', roughness: 0.55, metalness: 0.2 }),
  chrome: new THREE.MeshStandardMaterial({ color: '#d7dadf', roughness: 0.18, metalness: 1 }),
  tire: new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.92 }),
  lights: new THREE.MeshBasicMaterial({ vertexColors: true }),
  wheel: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.35 }),
};

const TYPES = {
  sedan: { L: 4.6, W: 1.86, bottom: 0.3, belt: 0.95, roof: 1.44, r: 0.35, wb: 2.75,
    body: [[-2.25, 0.3], [2.2, 0.3], [2.33, 0.45], [2.3, 0.72], [1.95, 0.86], [0.8, 0.97], [-1.35, 0.98], [-2.12, 0.95], [-2.3, 0.78], [-2.32, 0.48]],
    cabin: [[-1.55, 0.94], [0.85, 0.94], [0.08, 1.44], [-0.95, 1.44]] },
  suv: { L: 4.8, W: 1.96, bottom: 0.42, belt: 1.15, roof: 1.82, r: 0.42, wb: 2.85,
    body: [[-2.35, 0.42], [2.3, 0.42], [2.42, 0.6], [2.4, 0.95], [2.0, 1.1], [1.0, 1.15], [-2.25, 1.17], [-2.42, 1.0], [-2.42, 0.6]],
    cabin: [[-2.2, 1.12], [1.05, 1.12], [0.45, 1.82], [-2.05, 1.82]] },
  sport: { L: 4.45, W: 1.96, bottom: 0.24, belt: 0.82, roof: 1.2, r: 0.34, wb: 2.6,
    body: [[-2.15, 0.24], [2.15, 0.24], [2.27, 0.36], [2.22, 0.56], [1.6, 0.74], [0.55, 0.85], [-1.4, 0.88], [-2.1, 0.9], [-2.24, 0.7], [-2.25, 0.4]],
    cabin: [[-1.45, 0.84], [0.6, 0.84], [-0.25, 1.2], [-0.95, 1.2]] },
};

function colored(g, hex) {
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

function extrude(points, width, bevel) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 4 });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  g.rotateY(-Math.PI / 2);       // perfil x -> eixo z (frente do carro = +z)
  return g;
}

function glassProfile(c) {
  const [c0, c1, c2, c3] = c.map(([x, y]) => new THREE.Vector2(x, y));
  const lerp = (a, b, t) => a.clone().lerp(b, t);
  const off = (a, b) => { const e = b.clone().sub(a).normalize(); return new THREE.Vector2(e.y, -e.x).multiplyScalar(0.02); };
  const nF = off(c1, c2), nR = off(c3, c0);
  const fb = lerp(c1, c2, 0.06).add(nF), ft = lerp(c1, c2, 0.9).add(nF);
  const rt = lerp(c3, c0, 0.1).add(nR), rb = lerp(c3, c0, 0.94).add(nR);
  return [[rb.x, rb.y], [fb.x, fb.y], [ft.x, ft.y], [rt.x, rt.y]];
}

const geoCache = {};
function carGeometries(type) {
  if (geoCache[type]) return geoCache[type];
  const T = TYPES[type];
  const body = merge([extrude(T.body, T.W, 0.07), extrude(T.cabin, T.W - 0.22, 0.05)]);
  const glass = merge([extrude(glassProfile(T.cabin), T.W - 0.18, 0.02)]);
  const midX = (T.cabin[0][0] + T.cabin[1][0]) / 2 - 0.1;
  const gy = (T.cabin[0][1] + T.cabin[2][1]) / 2;
  const pillar = transformed(boxGeo(T.W - 0.15, T.roof - T.belt - 0.06, 0.12, ALL), 0, gy, midX);
  const zf = T.body[2][0], zr = T.body[T.body.length - 1][0];
  const trim = merge([
    pillar,
    transformed(boxGeo(T.W - 0.05, 0.16, 0.12, ALL), 0, T.bottom + 0.08, zf),
    transformed(boxGeo(T.W - 0.05, 0.16, 0.12, ALL), 0, T.bottom + 0.08, zr),
    transformed(boxGeo(T.W * 0.42, 0.16, 0.06, ALL), 0, T.bottom + 0.3, zf + 0.03),
    transformed(boxGeo(0.1, 0.1, 0.22, ALL), T.W / 2 + 0.04, T.belt + 0.05, T.cabin[1][0] - 0.15),
    transformed(boxGeo(0.1, 0.1, 0.22, ALL), -T.W / 2 - 0.04, T.belt + 0.05, T.cabin[1][0] - 0.15),
  ]);
  const lights = mergeGeometries([
    ...[-1, 1].map((s) => colored(transformed(boxGeo(0.42, 0.11, 0.06, ALL), s * (T.W / 2 - 0.33), T.body[3][1] - 0.08, zf - 0.04), '#fff4e0')),
    ...[-1, 1].map((s) => colored(transformed(boxGeo(0.46, 0.12, 0.06, ALL), s * (T.W / 2 - 0.32), T.body[T.body.length - 2][1] - 0.1, zr + 0.04), '#ff1010')),
    colored(transformed(boxGeo(0.5, 0.13, 0.03, ALL), 0, T.bottom + 0.3, zr - 0.02), '#9a9a96'),
  ]);
  const wheel = mergeGeometries([
    colored(transformed(new THREE.CylinderGeometry(T.r, T.r, 0.24, 22), 0, 0, 0, 0, 0, Math.PI / 2), '#121212'),
    colored(transformed(new THREE.CylinderGeometry(T.r * 0.62, T.r * 0.62, 0.25, 14), 0, 0, 0, 0, 0, Math.PI / 2), '#c9ccd1'),
    ...[0, 1, 2, 3, 4].map((k) => colored(transformed(boxGeo(0.26, 0.05, T.r * 1.1, ALL), 0, 0, 0, k * Math.PI / 5), '#8d9196')),
  ]);
  geoCache[type] = { body, glass, trim, lights, wheel, T };
  return geoCache[type];
}

export function createCar(type = 'sedan', color = null) {
  const G = carGeometries(type), T = G.T;
  const paint = new THREE.MeshPhysicalMaterial({ color: color || PALETTE[(Math.random() * PALETTE.length) | 0], metalness: 0.55, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.3 });
  const group = new THREE.Group();
  const chassis = new THREE.Group(); group.add(chassis);
  const add = (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; chassis.add(m); return m; };
  add(G.body, paint); add(G.glass, sharedCarMats.glass); add(G.trim, sharedCarMats.trim);
  add(G.lights, sharedCarMats.lights, false);
  const wheels = [];
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const steer = new THREE.Group();
    steer.position.set(sx * (T.W / 2 - 0.16), T.r, sz * T.wb / 2);
    const spin = new THREE.Group(); steer.add(spin);
    const t = new THREE.Mesh(G.wheel, sharedCarMats.wheel); t.receiveShadow = true; spin.add(t);
    group.add(steer);
    wheels.push({ steer, spin, front: sz > 0 });
  }
  return { group, chassis, wheels, T, paint, type };
}

const randType = () => { const r = Math.random(); return r < 0.55 ? 'sedan' : r < 0.82 ? 'suv' : 'sport'; };

// ----------------------------------------------------------------------------------------------
export class Vehicles {
  constructor(scene, world) {
    this.scene = scene; this.world = world;
    this.cars = [];
    for (const s of world.parkedSpots) {
      const car = this.spawn(randType(), s.x, s.z, s.h);
      car.parked = true;
    }
    for (let i = 0; i < 30; i++) this.spawnTraffic();
  }

  spawn(type, x, z, heading) {
    const c = createCar(type);
    const car = { ...c, x, z, y: heightAt(x, z), heading, speed: 0, steer: 0, spinA: 0, parked: false, traffic: null, pitch: 0, roll: 0 };
    car.radius = c.T.L * 0.5;
    this.scene.add(c.group);
    this.cars.push(car);
    this.place(car);
    return car;
  }

  spawnTraffic() {
    for (let tries = 0; tries < 20; tries++) {
      const core = Math.random() < 0.6;
      const ix = core ? (Math.random() * 6) | 0 : GI0 + ((Math.random() * (GI1 - GI0 + 2)) | 0);
      const iz = core ? (Math.random() * 6) | 0 : GJ0 + ((Math.random() * (GJ1 - GJ0 + 2)) | 0);
      const dirs = this.validDirs(ix, iz);
      const d = dirs[(Math.random() * dirs.length) | 0];
      const tr = { ix, iz, dx: d[0], dz: d[1], seg: null, s: 0, wait: 0, ignore: 0, cruise: 8 + Math.random() * 4 };
      this.buildStraight(tr);
      tr.s = Math.random() * tr.seg.len;
      const p = this.sample(tr.seg, tr.s);
      if (this.cars.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 9)) continue;
      const car = this.spawn(randType(), p.x, p.z, p.h);
      car.traffic = tr; car.speed = tr.cruise;
      return car;
    }
  }

  validDirs(ix, iz) {
    return [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dz]) => ix + dx >= GI0 && ix + dx <= GI1 + 1 && iz + dz >= GJ0 && iz + dz <= GJ1 + 1);
  }
  node(ix, iz) { return new THREE.Vector2(roadLine(ix), roadLine(iz)); }
  right(dx, dz) { return new THREE.Vector2(-dz, dx); }

  buildStraight(tr) {
    const A = this.node(tr.ix, tr.iz), d = new THREE.Vector2(tr.dx, tr.dz), r = this.right(tr.dx, tr.dz).multiplyScalar(LANE);
    const a = A.clone().addScaledVector(d, 8).add(r), b = A.clone().addScaledVector(d, P - 8).add(r);
    tr.seg = { kind: 'line', a, b, len: a.distanceTo(b) };
  }
  buildTurn(tr, nd) {
    const B = this.node(tr.ix + tr.dx, tr.iz + tr.dz);
    const d = new THREE.Vector2(tr.dx, tr.dz), d2 = new THREE.Vector2(nd[0], nd[1]);
    const r1 = this.right(tr.dx, tr.dz).multiplyScalar(LANE), r2 = this.right(nd[0], nd[1]).multiplyScalar(LANE);
    const a = B.clone().addScaledVector(d, -8).add(r1), b = B.clone().addScaledVector(d2, 8).add(r2);
    const straight = nd[0] === tr.dx && nd[1] === tr.dz;
    const c = straight ? a.clone().add(b).multiplyScalar(0.5) : B.clone().add(r1).add(r2);
    let len = 0, prev = a.clone();
    for (let i = 1; i <= 12; i++) { const p = this.bez(a, c, b, i / 12); len += p.distanceTo(prev); prev = p; }
    tr.seg = { kind: 'bez', a, b, c, len, straight };
  }
  bez(a, c, b, t) {
    const u = 1 - t;
    return new THREE.Vector2(u * u * a.x + 2 * u * t * c.x + t * t * b.x, u * u * a.y + 2 * u * t * c.y + t * t * b.y);
  }
  sample(seg, s) {
    const t = Math.min(1, s / seg.len);
    if (seg.kind === 'line') {
      const p = seg.a.clone().lerp(seg.b, t); const d = seg.b.clone().sub(seg.a);
      return { x: p.x, z: p.y, h: Math.atan2(d.x, d.y) };
    }
    const p = this.bez(seg.a, seg.c, seg.b, t);
    const u = 1 - t;
    const dx = 2 * u * (seg.c.x - seg.a.x) + 2 * t * (seg.b.x - seg.c.x), dz = 2 * u * (seg.c.y - seg.a.y) + 2 * t * (seg.b.y - seg.c.y);
    return { x: p.x, z: p.y, h: Math.atan2(dx, dz) };
  }

  updateTraffic(car, dt, player) {
    const tr = car.traffic;
    // percepção: carro/pedestre à frente
    const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
    let target = tr.seg.kind === 'bez' && !tr.seg.straight ? 5.5 : tr.cruise;
    tr.ignore = Math.max(0, tr.ignore - dt);
    const check = (x, z, rad) => {
      const vx = x - car.x, vz = z - car.z;
      const ahead = vx * fx + vz * fz, lat = Math.abs(-vx * fz + vz * fx);
      if (ahead > 0 && ahead < 13 && lat < rad) target = Math.min(target, Math.max(0, (ahead - 5.5) * 1.4));
    };
    if (tr.ignore <= 0) for (const o of this.cars) if (o !== car) check(o.x, o.z, 1.9);
    if (player) check(player.x, player.z, 1.6);
    if (car.speed < 0.3 && target < 0.3) { tr.wait += dt; if (tr.wait > 3.5) { tr.ignore = 1.6; tr.wait = 0; } } else tr.wait = 0;
    car.speed += Math.sign(target - car.speed) * Math.min(Math.abs(target - car.speed), (target < car.speed ? 14 : 3.5) * dt);
    tr.s += car.speed * dt;
    while (tr.s >= tr.seg.len) {
      tr.s -= tr.seg.len;
      if (tr.seg.kind === 'line') {
        const opts = this.validDirs(tr.ix + tr.dx, tr.iz + tr.dz).filter(([dx, dz]) => !(dx === -tr.dx && dz === -tr.dz));
        const straight = opts.find(([dx, dz]) => dx === tr.dx && dz === tr.dz);
        const nd = straight && Math.random() < 0.5 ? straight : opts[(Math.random() * opts.length) | 0];
        this.buildTurn(tr, nd);
        tr.next = nd;
      } else {
        tr.ix += tr.dx; tr.iz += tr.dz; tr.dx = tr.next[0]; tr.dz = tr.next[1];
        this.buildStraight(tr);
      }
    }
    const p = this.sample(tr.seg, tr.s);
    car.x = p.x; car.z = p.z;
    let dh = p.h - car.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    car.steer = THREE.MathUtils.clamp(dh * 6, -0.5, 0.5);
    car.heading = p.h;
  }

  // Física arcade do carro do jogador
  drive(car, dt, inp, colliders, circles, isOut) {
    const T = car.T;
    const fwd = inp.throttle, steerIn = inp.steer;
    const maxF = car.type === 'sport' ? 48 : car.type === 'suv' ? 36 : 40, accel = car.type === 'sport' ? 13 : 9.5;
    if (fwd > 0) car.speed += (car.speed < 0 ? 22 : accel * (1 - car.speed / maxF)) * fwd * dt;
    else if (fwd < 0) car.speed += (car.speed > 0 ? -22 : -6 * (1 + car.speed / 12)) * -fwd * dt;
    else car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), 3.5 * dt);
    if (inp.brake) car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), 18 * dt);
    car.speed -= car.speed * 0.08 * dt;
    const maxSteer = 0.55 / (1 + Math.abs(car.speed) * 0.045);
    car.steer += (steerIn * maxSteer - car.steer) * (1 - Math.exp(-8 * dt));
    const yawRate = car.speed / T.wb * Math.tan(car.steer) * (inp.brake ? 1.35 : 1);
    car.heading += yawRate * dt;
    const nx = car.x + Math.sin(car.heading) * car.speed * dt, nz = car.z + Math.cos(car.heading) * car.speed * dt;
    car.x = nx; car.z = nz;
    // colisões com prédios/objetos: dois círculos (frente e trás)
    const hitR = T.W * 0.55;
    let hit = false;
    for (const o of [-T.L * 0.28, 0, T.L * 0.28]) {
      let cx = car.x + Math.sin(car.heading) * o, cz = car.z + Math.cos(car.heading) * o;
      for (const b of colliders) {
        if (b.camOnly) continue;
        const px = Math.max(b.x0, Math.min(cx, b.x1)), pz = Math.max(b.z0, Math.min(cz, b.z1));
        const dx = cx - px, dz = cz - pz, d2 = dx * dx + dz * dz;
        if (d2 < hitR * hitR) {
          const d = Math.sqrt(d2) || 0.001, push = hitR - d;
          car.x += dx / d * push; car.z += dz / d * push; cx += dx / d * push; cz += dz / d * push; hit = true;
        }
      }
      for (const c of circles) {
        const dx = cx - c.x, dz = cz - c.z, rr = hitR + c.r, d2 = dx * dx + dz * dz;
        if (d2 < rr * rr) { const d = Math.sqrt(d2) || 0.001, push = rr - d; car.x += dx / d * push; car.z += dz / d * push; hit = true; }
      }
      for (const o2 of this.cars) {
        if (o2 === car) continue;
        const dx = cx - o2.x, dz = cz - o2.z, rr = hitR + o2.T.W * 0.6, d2 = dx * dx + dz * dz;
        if (d2 < rr * rr && d2 < (o2.T.L * 0.5 + hitR) ** 2) {
          const d = Math.sqrt(d2) || 0.001, push = (rr - d) * 0.5; car.x += dx / d * push; car.z += dz / d * push; hit = true;
        }
      }
    }
    if (isOut(car.x, car.z)) { car.x -= Math.sin(car.heading) * car.speed * dt * 1.5; car.z -= Math.cos(car.heading) * car.speed * dt * 1.5; hit = true; }
    if (hit && Math.abs(car.speed) > 2) car.speed *= 0.55;
    // inclinação (roll/pitch) para dar peso
    car.roll += (-yawRate * car.speed * 0.012 - car.roll) * (1 - Math.exp(-6 * dt));
    car.pitch += ((fwd > 0 ? -0.012 : fwd < 0 ? 0.02 : 0) * Math.min(1, Math.abs(car.speed) / 5) - car.pitch) * (1 - Math.exp(-5 * dt));
    return hit;
  }

  place(car, dt = 0) {
    const T = car.T;
    const gy = Math.max(heightAt(car.x + Math.sin(car.heading) * T.wb / 2, car.z + Math.cos(car.heading) * T.wb / 2),
      heightAt(car.x - Math.sin(car.heading) * T.wb / 2, car.z - Math.cos(car.heading) * T.wb / 2));
    car.y = dt ? car.y + (gy - car.y) * (1 - Math.exp(-14 * dt)) : gy;
    car.group.position.set(car.x, car.y, car.z);
    car.group.rotation.set(0, car.heading, 0);
    car.chassis.rotation.set(car.pitch, 0, car.roll);
    car.spinA += car.speed * dt / T.r;
    for (const w of car.wheels) { w.spin.rotation.x = car.spinA; w.steer.rotation.y = w.front ? car.steer : 0; }
  }

  update(dt, player, driven, camPos) {
    for (const car of this.cars) {
      if (car === driven) { car.group.visible = true; continue; }
      if (camPos) car.group.visible = (car.x - camPos.x) ** 2 + (car.z - camPos.z) ** 2 < 230 * 230;
      if (car.traffic) this.updateTraffic(car, dt, player);
      else if (!car.parked && Math.abs(car.speed) > 0.01) {
        car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), 6 * dt);
        car.x += Math.sin(car.heading) * car.speed * dt; car.z += Math.cos(car.heading) * car.speed * dt;
      }
      car.roll *= 0.9; car.pitch *= 0.9;
      this.place(car, dt);
    }
  }

  nearest(x, z, maxD) {
    let best = null, bd = maxD;
    for (const c of this.cars) { const d = Math.hypot(c.x - x, c.z - z) - c.T.W * 0.5; if (d < bd) { bd = d; best = c; } }
    return best;
  }
}
