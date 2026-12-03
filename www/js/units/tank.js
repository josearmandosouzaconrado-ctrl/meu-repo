/*
 * units/tank.js — simulação de um blindado (sem renderização).
 *
 * • Movimento: segue o caminho do A* na grade de veículos (obstáculos dilatados),
 *   girando o chassi (pode girar parado, como esteiras de verdade), acelerando e
 *   freando suavemente. Marcha à ré: o chassi aponta para longe do destino, mantendo
 *   a blindagem frontal voltada para o inimigo. Motor danificado = mais lento.
 * • Esteiras: odômetro → carimbo de rastro no chão (map.stampTrack) + pontos de
 *   rastro fresco (anel fixo, sem alocação) que o renderizador desvanece.
 * • Torre: gira de forma independente (velocidade própria) para o alvo; o canhão
 *   só dispara alinhado. Prioriza blindados inimigos; contra infantaria usa HE e a
 *   metralhadora coaxial.
 * Interface compatível com Squad nos pontos usados pela interface/IA: alive,
 * faction, selected, cx/cy/top, forced/target, addSupp (blindado não sofre supressão).
 */
import { TAU, clamp } from '../engine.js';
import { VEHICLES, TANK_GUNS, WEAPONS, ARMOR, COVER_HIT, COVER_SUPP } from './types.js';
import { angDiff } from './squad.js';

let NEXT_ID = 1e6;            // não colide com ids de soldados (emissores de áudio)
const rnd = Math.random;
const range = (a, b) => a + (b - a) * rnd();
export const TRAIL = 48;      // pontos de rastro fresco por tanque
const STAMP_EVERY = 7;        // unidades percorridas entre carimbos de esteira
const COAX_RANGE = 260;

function turnTo(a, target, maxStep) {
  const d = angDiff(a, target);
  return Math.abs(d) <= maxStep ? target : a + Math.sign(d) * maxStep;
}

function wrap(a) {
  a %= TAU;
  return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a;
}

export class Tank {
  constructor(mgr, key, x, y, a) {
    const d = VEHICLES[key];
    this.id = NEXT_ID++;
    this.mgr = mgr;
    this.key = key;
    this.def = d;
    this.faction = d.faction;
    this.gun = TANK_GUNS[d.gun];
    this.coaxW = WEAPONS[d.coax];
    this.coaxKey = 'coax' + this.id;
    this.isVehicle = true;
    this.halfL = d.len / 2;
    this.halfW = (d.skirt || d.wid) / 2;
    this.x = x; this.y = y; this.a = a;
    this.tr = 0;                       // ângulo da torre relativo ao chassi
    this.hp = d.hp; this.alive = true;
    this.v = 0; this.turnV = 0; this.rpm = 0;
    this.path = null; this.pi = 0; this.job = null;
    this.reverse = false; this.arrived = true; this.gx = x; this.gy = y;
    this.engineDamaged = false;
    this.gunCd = range(1, 2); this.recoil = 0; this.flash = 0; this.flashRot = 0;
    this.mx = x; this.my = y;          // boca do canhão (mundo), atualizada ao disparar
    this.coax = { cd: 1, burst: 0, burstT: 0, flash: 0, x: x, y: y };
    this.target = null; this.forced = null; this.tLos = false;
    this.scanT = rnd() * 0.4; this.chaseT = 0;
    this.selected = false;
    this.cover = 0; this.prone = 0;    // compatível com o cálculo de acerto da infantaria
    this.trackD = 0; this.trackPhase = 0; this.stampA = a;
    this.trail = new Float32Array(TRAIL * 4); // x, y, ângulo, tempo
    this.trailN = 0; this.trailI = 0;
    this.dustT = 0; this.dustSide = 1; this.exhT = 0; this.smokeT = 0;
    this.deadT = 0; this.stuckT = 0; this.repath = 0;
    this.hitT = 0;
  }

  get squad() { return this; }
  get name() { return this.def.name; }
  get cx() { return this.x; }
  get cy() { return this.y; }
  get top() { return this.y - this.halfL; }
  get aliveCount() { return this.alive ? 1 : 0; }
  get maxSpeed() { return this.def.speed * (this.engineDamaged ? ARMOR.engineSpeed : 1); }
  /** Pivô da torre no mundo. */
  get px() { return this.x + Math.cos(this.a) * this.def.turretX; }
  get py() { return this.y + Math.sin(this.a) * this.def.turretX; }
  get ta() { return this.a + this.tr; }

  addSupp() { /* blindados não sofrem supressão */ }

  /** Ponto dentro da caixa orientada do casco (com margem). */
  contains(px, py, m = 0) {
    const dx = px - this.x, dy = py - this.y, c = Math.cos(this.a), s = Math.sin(this.a);
    return Math.abs(dx * c + dy * s) <= this.halfL + m && Math.abs(-dx * s + dy * c) <= this.halfW + m;
  }

  /** Recuo automático: destino curto atrás do tanque é feito de ré (não expõe a traseira). */
  wantsReverse(x, y, forced = false) {
    if (forced) return true;
    const d = Math.hypot(x - this.x, y - this.y);
    return d < 150 && Math.abs(angDiff(this.a, Math.atan2(y - this.y, x - this.x))) > 2.3;
  }

  /** Orientação final prevista do chassi para uma ordem (prévia da interface). */
  finalHeading(x, y, reverse) {
    if (Math.hypot(x - this.x, y - this.y) < 4) return this.a;
    const a = Math.atan2(y - this.y, x - this.x);
    return this.wantsReverse(x, y, reverse) ? a + Math.PI : a;
  }

  goTo(x, y, reverse = false) {
    const nav = this.mgr.map.vnav;
    if (this.job) nav.cancel(this.job);
    this.gx = x; this.gy = y; this.arrived = false; this.path = null; this.stuckT = 0;
    this.reverse = this.wantsReverse(x, y, reverse);
    const job = (this.job = nav.request(this.x, this.y, x, y, (p) => {
      if (this.job !== job) return;
      this.job = null;
      if (!this.alive) return;
      if (p && p.length) { this.path = p; this.pi = 0; } else this.arrived = true;
    }));
  }

  halt() {
    if (this.job) this.mgr.map.vnav.cancel(this.job);
    this.job = null; this.path = null; this.arrived = true;
    this.gx = this.x; this.gy = this.y;
  }

  damage(dmg) {
    if (!this.alive) return;
    this.hp -= dmg;
    this.hitT = 0.3;
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      this.deadT = 0;
      this.halt();
      this.v = 0;
      this.forced = this.target = null;
      this.mgr.onVehicleDestroyed(this);
    }
  }

  // ------------------------------------------------------------- passo
  update(dt) {
    if (!this.alive) { this.deadT += dt; this._wreckFx(dt); return; }
    this.hitT = Math.max(0, this.hitT - dt);
    this.recoil = Math.max(0, this.recoil - dt * 1.7);
    this.flash = Math.max(0, this.flash - dt);
    this.coax.flash = Math.max(0, this.coax.flash - dt);
    this._drive(dt);
    this._combat(dt);
    this._fx(dt);
  }

  _drive(dt) {
    const d = this.def, nav = this.mgr.map.vnav;
    let tv = 0, want = null;
    if (this.path) {
      let p = this.path[this.pi], dx = p.x - this.x, dy = p.y - this.y, dist = Math.hypot(dx, dy);
      const last = this.pi === this.path.length - 1;
      if (dist < (last ? 3 : 12)) {
        if (++this.pi >= this.path.length) { this.path = null; this.arrived = true; }
        else { p = this.path[this.pi]; dx = p.x - this.x; dy = p.y - this.y; dist = Math.hypot(dx, dy); }
      }
      if (this.path) {
        const travel = Math.atan2(dy, dx);
        want = this.reverse ? travel + Math.PI : travel;
        const err = Math.abs(angDiff(this.a, want));
        let rem = dist;
        for (let i = this.pi + 1; i < this.path.length; i++) rem += Math.hypot(this.path[i].x - this.path[i - 1].x, this.path[i].y - this.path[i - 1].y);
        const vmax = this.maxSpeed * (this.reverse ? d.reverse : 1);
        // desalinhado demais → gira parado (esteiras em sentidos opostos)
        const k = err < 0.25 ? 1 : err < 1.0 ? 1 - ((err - 0.25) / 0.75) * 0.85 : 0;
        tv = Math.min(vmax * k, Math.sqrt(2 * d.accel * 1.3 * rem) + 1.5);
        if (this.reverse) tv = -tv;
      }
    }
    const braking = Math.abs(tv) < Math.abs(this.v) || (tv !== 0 && Math.sign(tv) !== Math.sign(this.v));
    const acc = d.accel * (braking ? 1.8 : 1) * (this.engineDamaged ? 0.6 : 1);
    this.v += clamp(tv - this.v, -acc * dt, acc * dt);
    const a0 = this.a;
    if (want !== null) this.a = wrap(turnTo(this.a, want, d.turn * (this.engineDamaged ? 0.7 : 1) * dt));
    this.turnV = angDiff(a0, this.a) / dt;

    let moved = 0;
    if (Math.abs(this.v) > 0.01) {
      const sx = Math.cos(this.a) * this.v * dt, sy = Math.sin(this.a) * this.v * dt;
      if (nav.walkableAt(this.x + sx, this.y + sy)) { this.x += sx; this.y += sy; moved = Math.abs(this.v) * dt; this.stuckT = 0; }
      else if (nav.walkableAt(this.x + sx, this.y)) { this.x += sx; moved = Math.abs(sx); }
      else if (nav.walkableAt(this.x, this.y + sy)) { this.y += sy; moved = Math.abs(sy); }
      else { this.v *= 0.3; this.stuckT += dt; }
    }
    if (this.path && this.stuckT > 1.2) {   // preso: recalcula a rota uma vez, depois desiste
      this.stuckT = 0;
      if (this.repath++ < 1) this.goTo(this.gx, this.gy, this.reverse); else { this.halt(); this.repath = 0; }
    }
    if (!this.path && !this.job) this.repath = 0;

    // esteiras: fase dos elos (giro parado também move as esteiras) e carimbo no chão
    const scrub = Math.abs(this.turnV * dt) * this.halfW;
    this.trackPhase = (this.trackPhase + (this.v * dt + Math.sign(this.turnV) * scrub) / d.pitch + 8) % 1;
    this.trackD += moved + scrub;
    if (this.trackD >= STAMP_EVERY || (this.trackD > 1.5 && Math.abs(angDiff(this.stampA, this.a)) > 0.28)) {
      this.trackD = 0;
      this.stampA = this.a;
      // marca deixada logo atrás do tanque (na frente, se em ré)
      const off = (this.v >= 0 ? -1 : 1) * (this.halfL - 6);
      const tx = this.x + Math.cos(this.a) * off, ty = this.y + Math.sin(this.a) * off;
      const t = this.trail, i = this.trailI * 4;
      t[i] = tx; t[i + 1] = ty; t[i + 2] = this.a; t[i + 3] = this.mgr.time;
      this.trailI = (this.trailI + 1) % TRAIL;
      if (this.trailN < TRAIL) this.trailN++;
      this.mgr.stampTrack(this, tx, ty, this.a);
    }
    // rotação do motor (áudio): marcha lenta → giro alto ao acelerar/girar
    const load = Math.abs(this.v) / this.def.speed + Math.min(1, Math.abs(this.turnV) / d.turn) * 0.35 + (Math.abs(tv) > Math.abs(this.v) + 2 ? 0.25 : 0);
    this.rpm += (clamp(0.12 + load * 0.8, 0, 1) - this.rpm) * Math.min(1, dt * 2.5);
  }

  _combat(dt) {
    const g = this.gun, mgr = this.mgr;
    this.gunCd -= dt;
    if (this.forced && !this.forced.alive) this.forced = null;
    if (this.target && !this.target.alive) this.target = null;
    const px = this.px, py = this.py;
    if ((this.scanT -= dt) <= 0) {
      this.scanT = 0.4;
      this.target = this.forced || mgr.tankTarget(this, g.range);
      this.tLos = !!this.target && mgr.map.cover.los(px, py, this.target.x, this.target.y);
    }
    // ordem de ataque fora de alcance/visada: aproxima-se (de frente)
    if (this.forced && (this.chaseT -= dt) <= 0) {
      this.chaseT = 1.6;
      const f = this.forced, dd = Math.hypot(f.x - this.x, f.y - this.y);
      if ((dd > g.range * 0.95 || !this.tLos) && !this.path && !this.job) {
        const k = Math.min(1, (g.range * 0.7) / dd);
        this.goTo(f.x + (this.x - f.x) * k, f.y + (this.y - f.y) * k, false);
      }
    }
    const t = this.target;
    const aim = t ? Math.atan2(t.y - py, t.x - px) : this.a;
    this.tr = wrap(turnTo(this.tr, angDiff(this.a, aim), this.def.turretRate * dt));
    if (!t) { this.coax.burst = 0; return; }
    const dist = Math.hypot(t.x - px, t.y - py);
    const err = Math.abs(angDiff(this.a + this.tr, aim));
    if (this.gunCd <= 0 && err < 0.04 && dist <= g.range && this.tLos) this._fireGun(t, dist);
    this._coax(dt, t, dist, aim);
  }

  _fireGun(t, dist) {
    const g = this.gun, mgr = this.mgr, d = this.def;
    this.gunCd = range(g.rof[0], g.rof[1]);
    this.recoil = 1; this.flash = 0.12; this.flashRot = rnd();
    const ta = this.a + this.tr, c = Math.cos(ta), s = Math.sin(ta);
    const mx = this.px + c * d.gunLen, my = this.py + s * d.gunLen;
    this.mx = mx; this.my = my;
    const moving = Math.abs(this.v) > 4;
    const lead = dist / g.speed;               // antecipa o alvo em movimento
    let ix = t.x, iy = t.y, vt = null;
    if (t.isVehicle) {
      ix += Math.cos(t.a) * t.v * lead; iy += Math.sin(t.a) * t.v * lead;
      const p = (g.acc + (g.accFar - g.acc) * clamp(dist / g.range, 0, 1)) * (moving ? 0.6 : 1) * (Math.abs(t.v) > 6 ? 0.85 : 1);
      if (rnd() < p) {
        vt = t;
        const lx = range(-0.3, 0.3) * t.def.len, ly = range(-0.3, 0.3) * t.def.wid, ca = Math.cos(t.a), sa = Math.sin(t.a);
        ix += lx * ca - ly * sa; iy += lx * sa + ly * ca;
      } else {
        const over = range(14, 46), side = range(-18, 18);
        ix += c * over - s * side; iy += s * over + c * side;
      }
    } else {
      const sp = g.he.spread * (moving ? 1.6 : 1) * (0.4 + dist / g.range), a = rnd() * TAU, r = sp * Math.sqrt(rnd());
      ix += Math.cos(a) * r; iy += Math.sin(a) * r;
    }
    mgr.fx.shell(mx, my, ix, iy, g, this, vt, !!t.isVehicle);
    mgr.fx.muzzleBlast(mx, my, ta);
    mgr.audio?.cannon(g.sound, mx, my);
  }

  _coax(dt, t, dist, aim) {
    const w = this.coaxW, c = this.coax;
    c.cd -= dt;
    const ok = !t.isVehicle && dist <= COAX_RANGE && this.tLos && Math.abs(angDiff(this.a + this.tr, aim)) < 0.12;
    if (c.burst > 0) {
      if (!ok) { c.burst = 0; return; }
      c.burstT -= dt;
      while (c.burstT <= 0 && c.burst > 0) { this._coaxShot(t, dist, -c.burstT); c.burst--; c.burstT += w.burstInt; }
      return;
    }
    if (!ok || c.cd > 0) return;
    c.burst = Math.round(range(w.burst[0], w.burst[1]) * 0.7);
    c.burstT = 0;
    c.cd = range(w.rof[0], w.rof[1]) + c.burst * w.burstInt;
  }

  _coaxShot(t, d, late) {
    const w = this.coaxW, mgr = this.mgr, cp = this.def.coaxPos, c = this.coax;
    const ta = this.a + this.tr, ca = Math.cos(ta), sa = Math.sin(ta);
    const px = this.px, py = this.py;
    c.x = px + ca * cp[0] - sa * cp[1]; c.y = py + sa * cp[0] + ca * cp[1];
    c.flash = 0.035;
    let p = (w.acc + (w.accFar - w.acc) * clamp(d / w.range, 0, 1)) * COVER_HIT[t.cover] * (Math.abs(this.v) > 4 ? 0.6 : 1);
    if (t.prone > 0.5) p *= 0.7;
    const hit = rnd() < p;
    mgr.audio?.shot(w.sound, c.x, c.y, this.coaxKey, mgr.time - late);
    let ix, iy;
    if (hit) { ix = t.x + range(-2, 2); iy = t.y + range(-2, 2); t.damage(w.dmg * range(0.85, 1.15)); }
    else {
      const ux = (t.x - c.x) / d, uy = (t.y - c.y) / d, f = range(-4, 26), side = range(-12, 12);
      ix = t.x + ux * f - uy * side; iy = t.y + uy * f + ux * side;
    }
    t.squad.addSupp(w.supp * 0.8 * COVER_SUPP[t.cover]);
    if (rnd() < w.tracer) mgr.fx.tracer(c.x, c.y, ix, iy, this.faction);
    mgr.fx.impact(ix, iy, hit, t.cover);
  }

  // ------------------------------------------------------------ efeitos
  _local(lx, ly, out) {
    const c = Math.cos(this.a), s = Math.sin(this.a);
    out[0] = this.x + lx * c - ly * s; out[1] = this.y + lx * s + ly * c;
    return out;
  }

  _fx(dt) {
    const fx = this.mgr.fx, P = this.mgr._pt, dens = this.mgr.e.density;
    const sp = Math.abs(this.v);
    // poeira leve das esteiras (alternando os lados traseiros)
    if (sp > 8 && (this.dustT -= dt) <= 0) {
      this.dustT = (0.16 - 0.08 * Math.min(1, sp / 40)) / Math.max(0.35, dens);
      this.dustSide = -this.dustSide;
      const back = this.v > 0 ? -1 : 1;
      this._local(back * (this.halfL - 2), this.dustSide * (this.halfW - 2.5), P);
      fx.tankDust(P[0], P[1], Math.cos(this.a) * back * sp * 0.25, Math.sin(this.a) * back * sp * 0.25, sp / 40);
    }
    // fumaça do escape: mais escura e frequente em giro alto
    if ((this.exhT -= dt) <= 0) {
      this.exhT = (0.45 - this.rpm * 0.3) / Math.max(0.35, dens);
      const e = this.def.exhaust[(rnd() * this.def.exhaust.length) | 0];
      this._local(e[0], e[1], P);
      fx.exhaust(P[0], P[1], -Math.cos(this.a) * 12, -Math.sin(this.a) * 12, this.rpm);
    }
    // motor danificado: fumaça preta saindo do convés
    if (this.engineDamaged && (this.smokeT -= dt) <= 0) {
      this.smokeT = 0.16 / Math.max(0.35, dens);
      this._local(-this.halfL * 0.55, range(-4, 4), P);
      fx.engineSmoke(P[0], P[1], false);
    }
  }

  _wreckFx(dt) {
    if (this.deadT > 40 || (this.smokeT -= dt) > 0) return;
    const dens = this.mgr.e.density, P = this.mgr._pt;
    this.smokeT = (this.deadT < 20 ? 0.12 : 0.3) / Math.max(0.35, dens);
    this._local(range(-this.halfL * 0.6, this.halfL * 0.2), range(-6, 6), P);
    this.mgr.fx.engineSmoke(P[0], P[1], this.deadT < 20);
  }
}
