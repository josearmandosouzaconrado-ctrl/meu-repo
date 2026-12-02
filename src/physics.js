// Física real com cannon-es (Cannon.js): carro do jogador com suspensão (RaycastVehicle), chão em relevo
// (meio-fio, ponte, ilha) gerado em volta do carro, prédios/postes/palmeiras como corpos estáticos,
// carros do trânsito que viram destroços ao serem atingidos e pedestres atropelados que caem e se levantam.
import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { heightAt } from './city.js';

const FIELD = 56, ES = 0.8;            // pedaço de chão em relevo (m) e resolução
const NEAR = 48, FAR = 64;             // raio para criar / remover corpos estáticos
const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _e = new THREE.Euler();

export class Physics {
  constructor(world, vehicles) {
    this.world = world; this.vehicles = vehicles;
    const W = this.W = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
    W.broadphase = new CANNON.SAPBroadphase(W);
    W.allowSleep = true;
    W.solver.iterations = 8;
    this.mGround = new CANNON.Material('chao'); this.mCar = new CANNON.Material('carro'); this.mWheel = new CANNON.Material('roda'); this.mWreck = new CANNON.Material('destroco');
    W.addContactMaterial(new CANNON.ContactMaterial(this.mGround, this.mWreck, { friction: 0, restitution: 0.12 }));   // atrito aplicado à mão (o do cannon trava na hora)
    W.addContactMaterial(new CANNON.ContactMaterial(this.mCar, this.mWreck, { friction: 0.2, restitution: 0.3 }));
    W.addContactMaterial(new CANNON.ContactMaterial(this.mWreck, this.mWreck, { friction: 0.3, restitution: 0.3 }));
    W.addContactMaterial(new CANNON.ContactMaterial(this.mGround, this.mCar, { friction: 0.25, restitution: 0.05 }));
    W.addContactMaterial(new CANNON.ContactMaterial(this.mCar, this.mCar, { friction: 0.2, restitution: 0.25 }));
    W.addContactMaterial(new CANNON.ContactMaterial(this.mGround, this.mWheel, { friction: 0.3, restitution: 0 }));
    this.statics = new Map();      // collider/círculo → corpo
    this.kin = new Map();          // carro do trânsito → corpo cinemático
    this.wrecks = [];              // carros batidos (dinâmicos)
    this.rag = [];                 // pedestres caídos
    this.field = null; this.fieldC = { x: 1e9, z: 1e9 };
    this.player = null;            // { car, body, veh, ... }
    this.acc = 0; this.scanT = 0;
    this.events = []; this.pending = [];
  }

  // ---------------------------------------------------------------- chão em relevo em volta de um ponto
  ensureField(x, z) {
    if (Math.abs(x - this.fieldC.x) < FIELD * 0.22 && Math.abs(z - this.fieldC.z) < FIELD * 0.22) return;
    if (this.field) this.W.removeBody(this.field);
    const n = Math.round(FIELD / ES), x0 = x - FIELD / 2, z0 = z - FIELD / 2, data = [];
    for (let i = 0; i <= n; i++) { const col = []; for (let j = 0; j <= n; j++) col.push(Math.max(-1.2, heightAt(x0 + i * ES, z0 + FIELD - j * ES))); data.push(col); }
    const hf = new CANNON.Heightfield(data, { elementSize: ES });
    const b = new CANNON.Body({ mass: 0, material: this.mGround });
    b.addShape(hf);
    b.position.set(x0, 0, z0 + FIELD);
    b.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.W.addBody(b);
    this.field = b; this.fieldC = { x, z };
  }

  // ---------------------------------------------------------------- prédios, muros, postes e carros perto do foco
  scan(x, z) {
    const W = this.W, keep = new Set();
    for (const c of this.world.colliders) {
      if (c.camOnly || c.y1 < 0.3 || (c.y0 != null && c.y0 > 1.2)) continue;
      const dx = Math.max(c.x0 - x, 0, x - c.x1), dz = Math.max(c.z0 - z, 0, z - c.z1), d = Math.hypot(dx, dz);
      if (d > (this.statics.has(c) ? FAR : NEAR)) continue;
      keep.add(c);
      if (!this.statics.has(c)) {
        const y0 = c.y0 != null ? c.y0 : -0.5, hx = Math.max(0.05, (c.x1 - c.x0) / 2), hz = Math.max(0.05, (c.z1 - c.z0) / 2), hy = Math.max(0.1, (c.y1 - y0) / 2);
        const b = new CANNON.Body({ mass: 0, material: this.mGround, shape: new CANNON.Box(new CANNON.Vec3(hx, hy, hz)) });
        b.position.set((c.x0 + c.x1) / 2, y0 + hy, (c.z0 + c.z1) / 2);
        W.addBody(b); this.statics.set(c, b);
      }
    }
    for (const c of this.world.circles) {
      const d = Math.hypot(c.x - x, c.z - z);
      if (d > (this.statics.has(c) ? FAR : NEAR)) continue;
      keep.add(c);
      if (!this.statics.has(c)) {
        const b = new CANNON.Body({ mass: 0, material: this.mGround, shape: new CANNON.Cylinder(c.r, c.r, 4, 8) });
        b.position.set(c.x, heightAt(c.x, c.z) + 2, c.z);
        W.addBody(b); this.statics.set(c, b);
      }
    }
    for (const [c, b] of this.statics) if (!keep.has(c)) { W.removeBody(b); this.statics.delete(c); }
    // carros por perto viram corpos cinemáticos (empurram e são atingidos)
    const P = this.player && this.player.car;
    for (const car of this.vehicles.cars) {
      if (car === P || car.wreck) continue;
      const d = Math.hypot(car.x - x, car.z - z), has = this.kin.has(car);
      if (d < (has ? FAR : NEAR) && car.group.visible !== false) {
        if (!has) {
          const T = car.T, b = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, material: this.mCar });
          b.addShape(new CANNON.Box(new CANNON.Vec3(T.W * 0.45, T.H * 0.36, T.L * 0.47)), new CANNON.Vec3(0, T.H * 0.42, 0));
          b.userData = { car }; W.addBody(b); this.kin.set(car, b);
        }
      } else if (has) { W.removeBody(this.kin.get(car)); this.kin.delete(car); }
    }
  }
  syncKinematic(dt) {
    for (const [car, b] of this.kin) {
      b.position.set(car.x, car.y, car.z);
      b.quaternion.setFromEuler(0, car.heading, 0);
      const s = car.speed || 0;
      b.velocity.set(Math.sin(car.heading) * s, 0, Math.cos(car.heading) * s);
      void dt;
    }
  }

  // ---------------------------------------------------------------- carro do jogador
  enter(car) {
    if (this.player) this.exit();
    const wi = this.wrecks.findIndex((w) => w.car === car);   // entrou num carro batido: ele volta a ser dirigível
    if (wi >= 0) { this.W.removeBody(this.wrecks[wi].body); this.wrecks.splice(wi, 1); }
    car.wreck = false;
    const T = car.T, W = this.W;
    const mass = car.type === 'truck' ? 5200 : car.type === 'suv' ? 1900 : car.type === 'sport' ? 1250 : 1400;
    const com = T.H * 0.28;                       // centro de massa (altura)
    const body = new CANNON.Body({ mass, material: this.mCar });
    body.addShape(new CANNON.Box(new CANNON.Vec3(T.W * 0.46, T.H * 0.27, T.L * 0.47)), new CANNON.Vec3(0, T.H * 0.5 - com, 0));
    body.position.set(car.x, car.y + com + 0.05, car.z);
    body.quaternion.setFromEuler(0, car.heading, 0);
    body.angularDamping = 0.35; body.linearDamping = 0.02;
    body.collisionFilterGroup = 2;   // corpos atropelados não colidem de novo com o carro
    body.allowSleep = false;
    body.userData = { player: true, car };
    const veh = new CANNON.RaycastVehicle({ chassisBody: body, indexRightAxis: 0, indexUpAxis: 1, indexForwardAxis: 2 });
    const rest = 0.22, r = T.r || 0.36;
    const hubs = car.wheels.length ? car.wheels.map((w) => ({ p: w.steer.position.clone(), front: w.front })) :
      [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([sx, sz]) => ({ p: new THREE.Vector3(sx * T.W * 0.42, r, sz * T.wb / 2), front: sz > 0 }));
    car.wheels.forEach((w) => { w.baseY = w.baseY ?? w.steer.position.y; });
    for (const h of hubs) {
      veh.addWheel({
        radius: r, directionLocal: new CANNON.Vec3(0, -1, 0), axleLocal: new CANNON.Vec3(-1, 0, 0),
        chassisConnectionPointLocal: new CANNON.Vec3(h.p.x, h.p.y - com + rest + 0.05, h.p.z),   // +0,05: compressão em repouso
        suspensionRestLength: rest, suspensionStiffness: car.type === 'truck' ? 60 : 48, dampingRelaxation: 2.4, dampingCompression: 4.2,
        maxSuspensionForce: 1e6, maxSuspensionTravel: 0.22, rollInfluence: 0.06, frictionSlip: car.type === 'sport' ? 3.2 : 2.6,
        useCustomSlidingRotationalSpeed: true, customSlidingRotationalSpeed: -30,
      });
      veh.wheelInfos[veh.wheelInfos.length - 1].isFront = h.front;
    }
    veh.addToWorld(W);
    if (this.kin.has(car)) { W.removeBody(this.kin.get(car)); this.kin.delete(car); }
    this.player = { car, body, veh, com, rest, steer: 0, flipT: 0, last: { x: car.x, z: car.z, h: car.heading }, lastT: 0 };
    body.addEventListener('collide', (e) => this.onHit(e));
    this.ensureField(car.x, car.z); this.scan(car.x, car.z);
  }
  exit() {
    const p = this.player; if (!p) return;
    p.veh.removeFromWorld(this.W);
    const car = p.car;
    // deixa o carro parado; se estiver virado, desvira
    car.pitch = 0; car.roll = 0; car.speed = 0;
    car.group.quaternion.setFromEuler(_e.set(0, car.heading, 0));
    car.chassis.rotation.set(0, 0, 0);
    for (const w of car.wheels) { w.steer.position.y = w.baseY; w.steer.rotation.y = 0; }
    this.player = null;
  }

  onHit(e) {
    const p = this.player, other = e.body, imp = Math.abs(e.contact.getImpactVelocityAlongNormal());
    if (imp > 2.5) this.events.push({ kind: 'crash', imp });
    const car = other.userData && other.userData.car;
    if (car && !car.wreck && !car.police && imp > 3.5 && other.type === CANNON.Body.KINEMATIC) this.wreck(car, other, p.body);
  }
  // carro atingido: sai do trânsito e vira corpo dinâmico (gira, desliza, pode capotar)
  wreck(car, body, src) {
    car.wreck = true; car.traffic = null; car.mission = false; car.parked = true; car.speed = 0;
    this.kin.delete(car);
    // destroço: carroceria mais alta + 4 esferas no lugar das rodas (deslizam e capotam bem sobre o relevo)
    const T = car.T;
    while (body.shapes.length) body.removeShape(body.shapes[0]);
    body.addShape(new CANNON.Box(new CANNON.Vec3(T.W * 0.45, T.H * 0.3, T.L * 0.47)), new CANNON.Vec3(0, T.H * 0.6, 0));
    const rr = Math.min(0.36, T.r || 0.34);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) body.addShape(new CANNON.Sphere(rr), new CANNON.Vec3(sx * T.W * 0.36, rr, sz * T.L * 0.32));
    body.material = this.mWreck;
    body.type = CANNON.Body.DYNAMIC; body.mass = car.type === 'truck' ? 4500 : 1300; body.updateMassProperties();
    body.angularDamping = 0.3; body.linearDamping = 0.15; body.allowSleep = true; body.sleepSpeedLimit = 0.3;
    body.wakeUp();
    // troca de impulso (o corpo era cinemático na hora do choque): aplicada depois do passo, com a velocidade de antes
    this.pending.push({ body, src });
    // engavetamento: o destroço também pode atingir outros carros
    body.addEventListener('collide', (e) => {
      const oc = e.body.userData && e.body.userData.car;
      if (oc && !oc.wreck && !oc.police && e.body.type === CANNON.Body.KINEMATIC && Math.abs(e.contact.getImpactVelocityAlongNormal()) > 3) this.wreck(oc, e.body, body);
    });
    body.angularVelocity.set((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 2.5, (Math.random() - 0.5) * 0.6);
    if (car.siren) car.siren.on = false;
    this.wrecks.push({ car, body, t: 0 });
  }

  drive(car, dt, inp) {
    const p = this.player; if (!p || p.car !== car) return;
    const { veh, body } = p, T = car.T;
    const fwdV = _v.set(0, 0, 1).applyQuaternion(_q.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w));
    const vel = body.velocity, speed = vel.x * fwdV.x + vel.y * fwdV.y + vel.z * fwdV.z;
    const maxF = car.type === 'truck' ? 22000 : car.type === 'sport' ? 9500 : car.type === 'suv' ? 9000 : 8000;
    const vmax = car.type === 'sport' ? 52 : car.type === 'truck' ? 26 : car.type === 'suv' ? 38 : 42;
    let force = 0, brake = 0;
    if (inp.throttle > 0) { if (speed < -0.8) brake = 70 * inp.throttle; else force = maxF * inp.throttle * Math.max(0, 1 - speed / vmax); }
    else if (inp.throttle < 0) { if (speed > 0.8) brake = 70 * -inp.throttle; else force = -maxF * 0.55 * -inp.throttle * Math.max(0, 1 + speed / 14); }
    else brake = 6;
    const ms = 0.55 / (1 + Math.abs(speed) * 0.05);
    p.steer += (inp.steer * ms - p.steer) * (1 - Math.exp(-7 * dt));
    veh.wheelInfos.forEach((wi, i) => {
      if (wi.isFront) veh.setSteeringValue(p.steer, i);
      veh.applyEngineForce(wi.isFront ? -force * 0.35 : -force * 0.65, i);
      const hand = inp.brake && !wi.isFront;
      veh.setBrake(hand ? 90 : brake, i);
      wi.frictionSlip = hand ? 1.4 : (car.type === 'sport' ? 3.2 : 2.6);   // freio de mão: traseira solta (derrapa)
    });
    // carro virado e parado: desvira sozinho
    const up = _v.set(0, 1, 0).applyQuaternion(_q.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w));
    if (up.y < 0.35 && Math.abs(speed) < 1.5) { p.flipT += dt; if (p.flipT > 2.5) this.unflip(); } else p.flipT = 0;
    // caiu no mar / fora do mapa: volta para a última posição boa
    if (body.position.y < -1.5 || this.world.isOutOfBounds(body.position.x, body.position.z)) this.respawn();
    else if (up.y > 0.8 && body.position.y > -0.3) { p.lastT += dt; if (p.lastT > 1) { p.lastT = 0; p.last = { x: car.x, z: car.z, h: car.heading }; } }
  }
  unflip() {
    const p = this.player, b = p.body;
    b.position.y += 1.2; b.quaternion.setFromEuler(0, p.car.heading, 0); b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0); p.flipT = 0;
  }
  respawn() {
    const p = this.player, b = p.body, l = p.last;
    b.position.set(l.x, heightAt(l.x, l.z) + p.com + 0.4, l.z); b.quaternion.setFromEuler(0, l.h, 0); b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0);
  }

  // ---------------------------------------------------------------- pedestres atropelados
  knock(n, vel, recoverTo) {
    const b = new CANNON.Body({ mass: 70, material: this.mWreck, shape: new CANNON.Box(new CANNON.Vec3(0.24, 0.85, 0.14)) });
    b.position.set(n.x, (n.m.root.position.y || 0) + 0.9, n.z);
    b.quaternion.setFromEuler(0, n.h || 0, 0);
    const s = Math.hypot(vel.x, vel.z);
    b.velocity.set(vel.x * 0.75, 3.2 + s * 0.25, vel.z * 0.75);   // arremessado por cima do capô
    b.collisionFilterGroup = 4; b.collisionFilterMask = 1;      // só bate no chão e em obstáculos
    b.angularVelocity.set((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 8);
    b.angularDamping = 0.5; b.linearDamping = 0.1; b.allowSleep = true;
    this.W.addBody(b);
    n.busy = { by: 'ragdoll' };
    this.rag.push({ n, b, t: 0, recoverTo });
    this.events.push({ kind: 'ped' });
  }
  checkPeds(npcs) {
    const p = this.player; if (!p) return;
    const car = p.car, T = car.T, v = p.body.velocity, sp = Math.hypot(v.x, v.z);
    if (sp < 2.5) return;
    const c = Math.cos(car.heading), s = Math.sin(car.heading);
    for (const n of npcs) {
      if (n.busy || !n.m.root.visible) continue;
      const dx = n.x - car.x, dz = n.z - car.z;
      const lx = dx * c - dz * s, lz = dx * s + dz * c;   // local do carro (x lateral, z frente)
      if (Math.abs(lx) < T.W / 2 + 0.3 && Math.abs(lz) < T.L / 2 + 0.3) this.knock(n, v);
    }
  }

  // ---------------------------------------------------------------- passo e sincronização visual
  step(dt, focus, npcs, npcPathPos) {
    const p = this.player;
    const fx = p ? p.car.x : focus.x, fz = p ? p.car.z : focus.z;
    if (p || this.wrecks.length || this.rag.length) this.ensureField(fx, fz);
    this.scanT -= dt;
    if (this.scanT < 0) { this.scanT = 0.35; if (p || this.wrecks.length || this.rag.length) this.scan(fx, fz); }
    this.syncKinematic(dt);
    if (p) this.checkPeds(npcs);
    if (p) p.body.vPrev = p.body.velocity.clone();
    for (const w of this.wrecks) w.body.vPrev = w.body.velocity.clone();
    this.W.step(1 / 60, dt, 4);
    for (const { body, src } of this.pending.splice(0)) {
      const v = src.vPrev || src.velocity, m1 = src.mass, m2 = body.mass, k = m1 / (m1 + m2);
      body.velocity.set(v.x * k * 1.6, 0.8 + Math.hypot(v.x, v.z) * 0.05, v.z * k * 1.6);   // sai empurrado
      src.velocity.set(v.x * (1 - k) * 0.9, v.y, v.z * (1 - k) * 0.9);                        // quem bateu perde velocidade
      body.wakeUp(); body.sleepState = CANNON.Body.AWAKE; body.timeLastSleepy = 0;
    }
    // carro do jogador
    if (p) {
      const { car, body, veh, com } = p;
      _q.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
      _v.set(0, -com, 0).applyQuaternion(_q);
      car.group.position.set(body.position.x + _v.x, body.position.y + _v.y, body.position.z + _v.z);
      car.group.quaternion.copy(_q);
      car.chassis.rotation.set(0, 0, 0);
      const f = _v.set(0, 0, 1).applyQuaternion(_q);
      car.heading = Math.atan2(f.x, f.z);
      car.x = body.position.x; car.z = body.position.z; car.y = car.group.position.y;
      const vel = body.velocity; car.speed = vel.x * f.x + vel.y * f.y + vel.z * f.z;
      car.steer = p.steer;
      veh.wheelInfos.forEach((wi, i) => {
        const w = car.wheels[i]; if (!w) return;
        w.steer.rotation.y = wi.steering;
        w.spin.rotation.x = -wi.rotation;
        w.steer.position.y = w.baseY + (p.rest - wi.suspensionLength) - 0.05;
      });
    }
    // carros batidos
    for (let k = this.wrecks.length - 1; k >= 0; k--) {
      const w = this.wrecks[k], b = w.body, car = w.car; w.t += dt;
      // atrito de deslizamento (~0,5 g) e giro amortecido enquanto encosta no chão
      if (b.position.y < heightAt(b.position.x, b.position.z) + 0.6) {
        const vx = b.velocity.x, vz = b.velocity.z, sp = Math.hypot(vx, vz), dec = Math.min(sp, (sp < 1.2 ? 9 : 5) * dt);
        if (sp > 1e-4) { b.velocity.x -= vx / sp * dec; b.velocity.z -= vz / sp * dec; }
        b.angularVelocity.y *= Math.exp(-1.5 * dt);
      }
      _q.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
      car.group.position.set(b.position.x, b.position.y, b.position.z); car.group.quaternion.copy(_q); car.chassis.rotation.set(0, 0, 0);
      const f = _v.set(0, 0, 1).applyQuaternion(_q); car.heading = Math.atan2(f.x, f.z); car.x = b.position.x; car.z = b.position.z; car.y = b.position.y;
      if (Math.hypot(car.x - fx, car.z - fz) > FAR + 10 || (w.t > 25 && b.sleepState === CANNON.Body.SLEEPING)) { this.W.removeBody(b); this.wrecks.splice(k, 1); }
    }
    // pedestres caídos: tombam com a física e depois se levantam
    for (let k = this.rag.length - 1; k >= 0; k--) {
      const r = this.rag[k], n = r.n, root = n.m.root; r.t += dt;
      if (r.b) {
        if (r.b.position.y < heightAt(r.b.position.x, r.b.position.z) + 0.5) {   // arrasta no chão
          const vx = r.b.velocity.x, vz = r.b.velocity.z, sp = Math.hypot(vx, vz), dec = Math.min(sp, 7 * dt);
          if (sp > 1e-4) { r.b.velocity.x -= vx / sp * dec; r.b.velocity.z -= vz / sp * dec; }
          r.b.angularVelocity.scale(Math.exp(-2 * dt), r.b.angularVelocity);
        }
        _q.set(r.b.quaternion.x, r.b.quaternion.y, r.b.quaternion.z, r.b.quaternion.w);
        _v.set(0, -0.9, 0).applyQuaternion(_q);
        root.position.set(r.b.position.x + _v.x, r.b.position.y + _v.y, r.b.position.z + _v.z);
        root.quaternion.copy(_q);
        n.x = r.b.position.x; n.z = r.b.position.z;
        n.m.animate(dt, { speed: 0, pose: 'hands-up' });
        if (r.t > 4.5) {   // levanta
          this.W.removeBody(r.b); r.b = null;
          const yaw = Math.atan2(_v.set(0, 0, 1).applyQuaternion(_q).x, _v.z);
          root.quaternion.setFromEuler(_e.set(0, yaw, 0)); root.position.y = heightAt(n.x, n.z); n.h = yaw; r.t = 0;
        }
      } else {
        // volta andando para a calçada (ponto do caminho dele)
        const tgt = npcPathPos ? npcPathPos(n) : { x: n.x, z: n.z };
        const dx = tgt.x - n.x, dz = tgt.z - n.z, d = Math.hypot(dx, dz);
        if (r.t < 1.2) { n.m.animate(dt, { speed: 0 }); continue; }
        if (d < 0.4) { n.busy = null; this.rag.splice(k, 1); continue; }
        const st = Math.min(d, 1.3 * dt); n.x += dx / d * st; n.z += dz / d * st; n.h = Math.atan2(dx, dz);
        root.position.set(n.x, heightAt(n.x, n.z), n.z); root.rotation.set(0, n.h, 0);
        n.m.animate(dt, { speed: 1.3 });
      }
    }
  }
}
