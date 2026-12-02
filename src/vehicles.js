// Carros: modelos do pacote de veículos (com interior visível pelo vidro), trânsito em grade com curvas suaves e direção arcade.
import * as THREE from 'three';
import { N, P, roadLine, LANE, heightAt, GI0, GI1, GJ0, GJ1, signal } from './city.js';
import { transformed } from './geometry.js';
import { createDriver, BUST_HEIGHT } from './human.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const sharedCarMats = {
  lights: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
};

function colored(g, hex) {
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

// Modelos do pacote de veículos (assets/vehicles.glb) e frequência no trânsito
let TEMPLATES = null;
const POOL = [['st_4', 5], ['st_5', 5], ['st_3', 4], ['st_1', 3], ['st_25', 3], ['st_24', 2], ['st_26', 2], ['st_37', 2], ['st_2', 2], ['st_11', 1], ['st_7', 1]];
export function setVehicleTemplates(t) { TEMPLATES = t; }
function randModel() {
  const pool = POOL.filter(([n]) => TEMPLATES[n]);
  let r = Math.random() * pool.reduce((s, p) => s + p[1], 0);
  for (const [n, w] of pool) { if ((r -= w) <= 0) return n; }
  return pool[0][0];
}

const lightCache = {};
function lightGeo(name, T) {
  if (lightCache[name]) return lightCache[name];
  const y = Math.min(T.H * 0.42, 0.85), x = T.W * 0.34;
  const q = (w, h) => new THREE.PlaneGeometry(w, h);
  const parts = [];
  for (const s of [-1, 1]) {
    parts.push(colored(transformed(q(0.32, 0.13), s * x, y, T.L / 2 + 0.02), '#fff1d6'));
    parts.push(colored(transformed(q(0.34, 0.12), s * x, y + 0.05, -T.L / 2 - 0.02, 0, Math.PI), '#ff1a10'));
  }
  lightCache[name] = mergeGeometries(parts.map((g) => { const n = g.index ? g.toNonIndexed() : g; return n; }));
  return lightCache[name];
}

export function createCar(name) {
  const tpl = TEMPLATES[name];
  const s = tpl.size;
  const T = { L: s.z, W: s.x, H: s.y, wb: s.z * 0.6, r: tpl.r || 0.36 };
  const type = T.L > 6.5 ? 'truck' : T.H > 1.65 ? 'suv' : T.H < 1.3 ? 'sport' : 'sedan';
  const group = new THREE.Group();
  const chassis = new THREE.Group(); group.add(chassis);
  chassis.add(tpl.node.clone());
  const wheels = [];
  for (const w of tpl.wheels || []) {
    const steer = new THREE.Group(); steer.position.copy(w.hub);
    const spin = new THREE.Group(); spin.add(w.group.clone()); steer.add(spin);
    group.add(steer); wheels.push({ steer, spin, front: w.front });
  }
  const lights = new THREE.Mesh(lightGeo(name, T), sharedCarMats.lights);
  lights.renderOrder = 3;
  chassis.add(lights);
  // banco do motorista (lado esquerdo = +x), na altura certa para a cabeça ficar abaixo do teto
  const seat = new THREE.Group();
  const gb = tpl.glass;
  if (gb) {
    const sc = Math.min(0.9, Math.max(0.7, (gb.max.y - gb.min.y + 0.55) / BUST_HEIGHT));
    seat.position.set(Math.min(T.W * 0.2, gb.max.x * 0.42), gb.max.y - 0.08 - BUST_HEIGHT * sc, gb.min.z + (gb.max.z - gb.min.z) * (T.L > 6 ? 0.55 : 0.6));
    seat.userData.scale = sc;
  } else { seat.position.set(T.W * 0.2, T.H * 0.35, 0); seat.userData.scale = 0.8; }
  chassis.add(seat);
  return { group, chassis, wheels, T, type, name, seat };
}

// ----------------------------------------------------------------------------------------------
export class Vehicles {
  constructor(scene, world, { traffic = 30, parkedKeep = 1, viewDist = 170 } = {}) {
    this.scene = scene; this.world = world; this.viewDist = viewDist;
    this.cars = [];
    for (const s of world.parkedSpots) {
      if (parkedKeep < 1 && Math.random() > parkedKeep) continue;
      const car = this.spawn(randModel(), s.x, s.z, s.h);
      car.parked = true;
    }
    for (let i = 0; i < traffic; i++) this.spawnTraffic();
  }

  // mostra/esconde alguém sentado ao volante
  setDriver(car, on, hero = false, look = null) {
    if (car.driver && (!on || car.driver.userData.hero !== hero || (look && car.driver.userData.look !== look))) { car.driver.removeFromParent(); car.driver = null; }
    if (on && !car.driver) { car.driver = createDriver({ hero, scale: car.seat.userData.scale, look }); car.driver.userData.hero = hero; car.driver.userData.look = look; car.seat.add(car.driver); }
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

  spawnTraffic(model = null) {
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
      const car = this.spawn(model || randModel(), p.x, p.z, p.h);
      car.traffic = tr; car.speed = tr.cruise;
      this.setDriver(car, true);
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
    const check = (x, z, rad, gap) => {
      const vx = x - car.x, vz = z - car.z;
      const ahead = vx * fx + vz * fz, lat = Math.abs(-vx * fz + vz * fx);
      if (ahead > 0 && ahead < gap + 8 && lat < rad) target = Math.min(target, Math.max(0, (ahead - gap) * 1.4));
    };
    if (tr.ignore <= 0) for (const o of this.cars) if (o !== car) check(o.x, o.z, 1.9, (car.T.L + o.T.L) / 2 + 1.2);
    if (player) check(player.x, player.z, 1.6, car.T.L / 2 + 3);
    // semáforo: para no vermelho (e no amarelo se ainda estiver longe)
    if (tr.seg.kind === 'line') {
      const bx = tr.ix + tr.dx, bz = tr.iz + tr.dz;
      if (bx >= 0 && bx <= N && bz >= 0 && bz <= N) {
        const st = signal(tr.dx ? 'x' : 'z'), rem = tr.seg.len - tr.s - car.T.L / 2;
        if (rem < 35 && rem > -0.5 && (st === 'red' || (st === 'yellow' && rem > 6))) target = Math.min(target, Math.max(0, (rem - 1.2) * 1.1));
      }
    }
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
    const maxF = car.type === 'sport' ? 48 : car.type === 'suv' ? 36 : car.type === 'truck' ? 26 : 40, accel = car.type === 'sport' ? 13 : car.type === 'truck' ? 5.5 : 9.5;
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
    // rolagem da carroceria: pequena (máx. ~2,5°) e para FORA da curva, como um carro de verdade
    const rollT = Math.max(-0.045, Math.min(0.045, yawRate * car.speed * 0.0035));
    car.roll += (rollT - car.roll) * (1 - Math.exp(-5 * dt));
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
      if (car.wreck) { if (camPos) car.group.visible = (car.x - camPos.x) ** 2 + (car.z - camPos.z) ** 2 < this.viewDist * this.viewDist; continue; }   // destroço: posição vem da física
      if (car.mission) { if (camPos) car.group.visible = (car.x - camPos.x) ** 2 + (car.z - camPos.z) ** 2 < 260 * 260; this.place(car, dt); continue; }
      if (camPos) car.group.visible = (car.x - camPos.x) ** 2 + (car.z - camPos.z) ** 2 < this.viewDist * this.viewDist;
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
