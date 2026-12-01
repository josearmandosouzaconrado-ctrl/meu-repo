// Ônibus intermunicipais: rodoviária de Porto Palmeira ⇄ Serra Azul (norte) e Vale Dourado (sul) pela rodovia.
import * as THREE from 'three';
import { HW, FAR_CITIES, LANE, N, roadLine } from './city.js';
import { followPath, makePath, labelSprite } from './works.js';
import { createHuman } from './human.js';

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
    this.spawn('north', 12);
    this.spawn('south', 30);
  }

  spawn(key, wait = BOARD_TIME) {
    const r = this.R[key];
    const car = this.vehicles.spawn(r.model, r.bay.x, r.bay.z, 0);
    car.mission = true; car.speed = 0; car.heading = 0;   // estacionado virado para +z (sul)
    this.vehicles.setDriver(car, true);
    const label = labelSprite(); label.position.set(0, car.T.H + 1.8, 0); car.group.add(label);
    // passageiros esperando na plataforma
    const pax = [];
    for (let i = 0; i < 3; i++) {
      const h = createHuman(this.assets.manGeoLo, { female: i === 1 });
      h.root.position.set(r.bay.x - 3.4, 0.15, r.bay.z - 4 + i * 3.2); h.root.rotation.y = Math.PI / 2;
      this.scene.add(h.root); pax.push(h);
    }
    const bus = { key, r, car, label, pax, state: 'board', t: BOARD_TIME - wait, path: null, wait: 0, onArrive: null };
    this.vehicles.place(car);
    this.list.push(bus);
    return bus;
  }

  setLabel(b, title, sub) { if (b._lt !== title + sub) { b._lt = title + sub; b.label.userData.draw(title, sub, b.r.color); } }

  vmax(b) { const z = Math.abs(b.car.z); return z > 385 && z < 2585 ? 22 : 11; }

  update(dt, ctx) {
    for (const b of this.list) {
      const car = b.car; b.t += dt;
      if (ctx.driven === car) {   // jogador pegou o ônibus: outro sai da rodoviária depois
        car.mission = false; b.dead = true; b.label.visible = false; this.vehicles.setDriver(car, false, true);
        b.pax.forEach((p) => p.root.removeFromParent());
        this.respawn.push({ key: b.key, t: 30 });
        continue;
      }
      const name = b.r.city.name;
      switch (b.state) {
        case 'board': {
          const left = Math.max(0, BOARD_TIME - b.t);
          this.setLabel(b, `→ ${name}`, left > 0 ? `embarque · partida em ${Math.ceil(left)} s` : 'partindo…');
          b.pax.forEach((p) => { p.root.visible = true; p.animate(dt, { speed: 0 }); });
          if (left <= 0) {
            b.pax.forEach((p) => { p.root.visible = false; });
            b.path = makePath([b.r.go.pts], b.r.go.stops); b.state = 'go';
            b.onArrive = () => { b.state = 'far'; b.t = 0; };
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
          if (left <= 0) {
            b.path = makePath([b.r.back.pts], b.r.back.stops); b.state = 'back';
            b.onArrive = () => { b.state = 'board'; b.t = 0; car.heading = 0; };
          }
          break;
        }
      }
      b.label.visible = (car.x - ctx.cam.x) ** 2 + (car.z - ctx.cam.z) ** 2 < 160 * 160;
    }
    this.list = this.list.filter((b) => !b.dead);
    for (const r of this.respawn) r.t -= dt;
    for (const r of this.respawn.filter((q) => q.t <= 0)) this.spawn(r.key, BOARD_TIME);
    this.respawn = this.respawn.filter((q) => q.t > 0);
  }

  mapMarkers() { return this.list.map((b) => ({ x: b.car.x, z: b.car.z, bus: true })); }
}
