// Ônibus intermunicipais: rodoviária de Porto Palmeira ⇄ Serra Azul (norte) e Vale Dourado (sul) pela rodovia.
import * as THREE from 'three';
import { HW, FAR_CITIES, LANE, N, roadLine, heightAt } from './city.js';
import { followPath, makePath, labelSprite } from './works.js';
import { createHuman, createDriver } from './human.js';

const V2 = (x, z) => ({ x, z });
const CITY_N = HW.x + LANE, CITY_S = HW.x - LANE;                 // faixas da rua x = HW.x (norte / sul)
const HW_N = HW.x + HW.laneOff[2], HW_S = HW.x - HW.laneOff[2];   // faixa da direita da rodovia em cada sentido

// Arredonda as esquinas de uma polilinha (curva de Bézier em cada canto)
function rounded(pts, r = 10) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], p = pts[i], b = pts[i + 1];
    const la = Math.hypot(p.x - a.x, p.z - a.z), lb = Math.hypot(b.x - p.x, b.z - p.z);
    const ax = (p.x - a.x) / la, az = (p.z - a.z) / la, bx = (b.x - p.x) / lb, bz = (b.z - p.z) / lb;
    if (ax * bx + az * bz > 0.985) { out.push(p); continue; }
    const ra = Math.min(r, la / 2), rb = Math.min(r, lb / 2);
    const s = V2(p.x - ax * ra, p.z - az * ra), e = V2(p.x + bx * rb, p.z + bz * rb);
    for (let t = 0; t <= 1.001; t += 1 / 6) { const u = 1 - t; out.push(V2(u * u * s.x + 2 * u * t * p.x + t * t * e.x, u * u * s.z + 2 * u * t * p.z + t * t * e.z)); }
  }
  out.push(pts[pts.length - 1]);
  return out;
}
// Semáforos da rua x = HW.x dentro do centro (cruzamentos 0..N)
const signalStops = (dir, laneX) => Array.from({ length: N + 1 }, (_, l) => ({ p: V2(laneX, roadLine(l) - dir * 8), axis: 'z' }));

const BAYS = { north: V2(-46, -334), south: V2(-58, -334) };
function routes() {
  const [cn, cs] = FAR_CITIES, zl = (c, k) => c.edge + c.dir * k * 56;
  return {
    north: {
      model: 'st_32', city: cn, bay: BAYS.north, color: '#2c6fa8',
      go: { pts: rounded([BAYS.north, V2(-46, -322), V2(CITY_N, -322), V2(CITY_N, -372), V2(HW_N, -440), V2(HW_N, HW.north + 60), V2(CITY_N, HW.north - 4), V2(cn.stop.x, cn.stop.z + 12), cn.stop]), stops: [] },
      back: { pts: rounded([cn.stop, V2(CITY_N, cn.stop.z - 10), V2(CITY_N, zl(cn, 1) + LANE), V2(HW.x + 56 - LANE, zl(cn, 1) + LANE), V2(HW.x + 56 - LANE, cn.edge - LANE), V2(CITY_S, cn.edge - LANE), V2(CITY_S, HW.north + 6), V2(HW_S, HW.north + 60), V2(HW_S, -440), V2(CITY_S, -380), V2(CITY_S, -346), V2(-46, -346), BAYS.north]), stops: [] },
    },
    south: {
      model: 'st_34', city: cs, bay: BAYS.south, color: '#c8a020',
      go: { pts: rounded([BAYS.south, V2(-58, -322), V2(CITY_S, -322), V2(CITY_S, 372), V2(HW_S, 440), V2(HW_S, HW.south - 60), V2(CITY_S, HW.south + 4), V2(cs.stop.x, cs.stop.z - 12), cs.stop]), stops: signalStops(1, CITY_S) },
      back: { pts: rounded([cs.stop, V2(CITY_S, cs.stop.z + 10), V2(CITY_S, zl(cs, 1) - LANE), V2(HW.x - 56 + LANE, zl(cs, 1) - LANE), V2(HW.x - 56 + LANE, cs.edge + LANE), V2(CITY_N, cs.edge + LANE), V2(CITY_N, HW.south - 6), V2(HW_N, HW.south - 60), V2(HW_N, 440), V2(CITY_N, 380), V2(CITY_N, -346), V2(-58, -346), BAYS.south]), stops: signalStops(-1, CITY_N) },
    },
  };
}

const BOARD_TIME = 35, FAR_WAIT = 20;

export class Buses {
  constructor(scene, vehicles, assets) {
    this.scene = scene; this.vehicles = vehicles; this.assets = assets;
    this.R = routes();
    this.list = [];
    this.respawn = [];
    this.walkers = [];
    this.spawn('north', 12);
    this.spawn('south', 30);
  }

  spawn(key, wait = BOARD_TIME) {
    const r = this.R[key];
    const car = this.vehicles.spawn(r.model, r.bay.x, r.bay.z, 0);
    car.mission = true; car.speed = 0; car.heading = 0;   // estacionado virado para +z (sul)
    this.vehicles.setDriver(car, true);
    const label = labelSprite(); label.position.set(0, car.T.H + 1.8, 0); car.group.add(label);
    // poltronas: duas colunas ao longo do ônibus, na altura do banco do motorista
    const seats = [], T = car.T, sy = car.seat.position.y - 0.33, sc = car.seat.userData.scale * 0.95;
    for (let z = T.L / 2 - 3.0; z > -T.L / 2 + 1.6; z -= 1.0) for (const x of [-0.55, 0.55]) seats.push({ x, y: sy, z, taken: null });
    const bus = { key, r, car, label, pax: [], seats, sc, state: 'board', t: BOARD_TIME - wait, path: null, wait: 0, onArrive: null };
    this.spawnWaiting(bus, r.bay.x - 3.4, r.bay.z, Math.PI / 2, 5);
    this.vehicles.place(car);
    this.list.push(bus);
    return bus;
  }

  // ---- passageiros ----
  spawnWaiting(b, x, z, ry, n) {
    for (let i = 0; i < n; i++) {
      const h = createHuman(this.assets.manGeoLo, { female: Math.random() < 0.5 });
      h.root.position.set(x + (Math.random() - 0.5) * 1.2, heightAt(x, z) + 0, z - 5 + i * 2.4); h.root.rotation.y = ry;
      this.scene.add(h.root); b.pax.push({ h, state: 'wait' });
    }
  }
  doorWorld(b) {   // porta dianteira, lado direito (-x local)
    const c = b.car, lx = -(c.T.W / 2 + 0.7), lz = c.T.L / 2 - 1.6, cs = Math.cos(c.heading), sn = Math.sin(c.heading);
    return { x: c.x + lx * cs + lz * sn, z: c.z - lx * sn + lz * cs };
  }
  seatPassenger(b) {
    const s = b.seats.find((q) => !q.taken); if (!s) return;
    const d = createDriver({ scale: b.sc }); d.position.set(s.x, s.y, s.z);
    b.car.chassis.add(d); s.taken = d;
  }
  unseatAll(b) {   // todos descem: cada um sai pela porta e vai embora andando
    const door = this.doorWorld(b); let k = 0;
    for (const s of b.seats) if (s.taken) {
      s.taken.removeFromParent(); s.taken = null;
      const h = createHuman(this.assets.manGeoLo, {});
      h.root.position.set(door.x, heightAt(door.x, door.z), door.z); this.scene.add(h.root);
      const a = Math.random() * 6.28, dist = 14 + Math.random() * 10;
      this.walkers.push({ h, from: { ...door }, to: { x: door.x + Math.cos(a) * dist, z: door.z + Math.sin(a) * dist }, t: -k * 0.8, dur: dist / 1.3, remove: true });
      k++;
    }
  }
  updatePax(b, dt, boarding) {
    const door = this.doorWorld(b);
    let walkingNow = b.pax.some((p) => p.state === 'walk');
    for (const p of b.pax) {
      const r = p.h.root;
      if (p.state === 'wait') {
        p.h.animate(dt, { speed: 0 });
        if (boarding && !walkingNow) { p.state = 'walk'; walkingNow = true; p.from = { x: r.position.x, z: r.position.z }; }
      } else if (p.state === 'walk') {
        const dx = door.x - r.position.x, dz = door.z - r.position.z, d = Math.hypot(dx, dz);
        if (d < 0.35) { p.state = 'in'; r.removeFromParent(); this.seatPassenger(b); continue; }
        const v = Math.min(d, 1.4 * dt);
        r.position.x += dx / d * v; r.position.z += dz / d * v; r.position.y = heightAt(r.position.x, r.position.z);
        r.rotation.y = Math.atan2(dx, dz); p.h.animate(dt, { speed: 1.4 });
      }
    }
    b.pax = b.pax.filter((p) => p.state !== 'in');
  }
  updateWalkers(dt) {
    for (const w of this.walkers) {
      w.t += dt; if (w.t < 0) { w.h.root.visible = false; continue; }
      w.h.root.visible = true;
      const k = Math.min(1, w.t / w.dur), x = w.from.x + (w.to.x - w.from.x) * k, z = w.from.z + (w.to.z - w.from.z) * k;
      w.h.root.position.set(x, heightAt(x, z), z); w.h.root.rotation.y = Math.atan2(w.to.x - w.from.x, w.to.z - w.from.z);
      w.h.animate(dt, { speed: k < 1 ? 1.3 : 0 });
      if (k >= 1) { w.done = true; w.h.root.removeFromParent(); }
    }
    this.walkers = this.walkers.filter((w) => !w.done);
  }

  setLabel(b, title, sub) { if (b._lt !== title + sub) { b._lt = title + sub; b.label.userData.draw(title, sub, b.r.color); } }

  vmax(b) { const z = Math.abs(b.car.z); return z > 385 && z < 2585 ? 22 : 11; }

  update(dt, ctx) {
    for (const b of this.list) {
      const car = b.car; b.t += dt;
      if (ctx.driven === car) {   // jogador pegou o ônibus: outro sai da rodoviária depois
        car.mission = false; b.dead = true; b.label.visible = false; this.vehicles.setDriver(car, false, true);
        b.pax.forEach((p) => p.h.root.removeFromParent()); b.seats.forEach((s) => s.taken && s.taken.removeFromParent());
        this.respawn.push({ key: b.key, t: 30 });
        continue;
      }
      const name = b.r.city.name;
      switch (b.state) {
        case 'board': {
          const left = Math.max(0, BOARD_TIME - b.t);
          this.setLabel(b, `→ ${name}`, left > 0 ? `embarque · partida em ${Math.ceil(left)} s` : 'partindo…');
          this.updatePax(b, dt, left < 22);
          if (left <= 0 && b.pax.length === 0) {
            b.path = makePath([b.r.go.pts], b.r.go.stops); b.state = 'go';
            b.onArrive = () => {
              b.state = 'far'; b.t = 0; this.unseatAll(b);
              const c = b.r.city; this.spawnWaiting(b, c.stop.x + Math.sign(c.stop.x - HW.x) * 3.1, c.stop.z, c.dir < 0 ? -Math.PI / 2 : Math.PI / 2, 2 + ((Math.random() * 3) | 0));
            };
          }
          break;
        }
        case 'go':
        case 'back':
          if (b.path) followPath(b, dt, this.vehicles, ctx.player, (x) => this.vmax(x), 4);
          this.setLabel(b, b.state === 'go' ? `→ ${name}` : '→ PORTO PALMEIRA', `${Math.round(car.speed * 3.6)} km/h`);
          break;
        case 'far': {
          const left = Math.max(0, FAR_WAIT - b.t);
          this.setLabel(b, `Chegou em ${name}`, `volta para Porto Palmeira em ${Math.ceil(left)} s`);
          this.updatePax(b, dt, b.t > 3);
          if (left <= 0 && b.pax.length === 0) {
            b.path = makePath([b.r.back.pts], b.r.back.stops); b.state = 'back';
            b.onArrive = () => { b.state = 'board'; b.t = 0; car.heading = 0; this.unseatAll(b); this.spawnWaiting(b, b.r.bay.x - 3.4, b.r.bay.z, Math.PI / 2, 3 + ((Math.random() * 3) | 0)); };
          }
          break;
        }
      }
      b.label.visible = (car.x - ctx.cam.x) ** 2 + (car.z - ctx.cam.z) ** 2 < 160 * 160;
    }
    this.updateWalkers(dt);
    this.list = this.list.filter((b) => !b.dead);
    for (const r of this.respawn) r.t -= dt;
    for (const r of this.respawn.filter((q) => q.t <= 0)) this.spawn(r.key, BOARD_TIME);
    this.respawn = this.respawn.filter((q) => q.t > 0);
  }

  mapMarkers() { return this.list.map((b) => ({ x: b.car.x, z: b.car.z, bus: true })); }
}
