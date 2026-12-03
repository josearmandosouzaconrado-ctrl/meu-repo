/*
 * units/squad.js — simulação de soldados e esquadrões (sem renderização).
 *
 * Soldado: segue caminho do A* até sua posição de cobertura, mira, atira
 * (tiro a tiro, rajada ou foguete), recua a arma, deita quando imobilizado.
 * Esquadrão: barra de supressão com histerese (Normal → Suprimido → Imobilizado),
 * escolha de alvo, perseguição em ordem de ataque, estados do tripé da
 * metralhadora (montar/desmontar ~1,5 s, cone de fogo, giro) e granadas.
 */
import { TAU, clamp } from '../engine.js';
import { WEAPONS, SQUADS, ABILITIES, MG_SETUP, MG_PIVOT, MG_CONE, SUPP, STATUS, COVER_HIT, COVER_SUPP, SOLDIER_HP } from './types.js';

let NEXT_ID = 1;
const rnd = Math.random;
const range = (a, b) => a + (b - a) * rnd();

export function angDiff(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
  return d;
}

function turnTo(a, target, maxStep) {
  const d = angDiff(a, target);
  return Math.abs(d) <= maxStep ? target : a + Math.sign(d) * maxStep;
}

const SPEED_MUL = [1, 0.55, 0.25];   // normal, suprimido, imobilizado (rastejando)
const ACC_MUL = [1, 0.6, 0.25];
const FIRE_RATE = [1, 0.8, 0.33];    // imobilizado quase não atira

// ======================================================================
export class Soldier {
  constructor(squad, m, x, y, a) {
    this.id = NEXT_ID++;
    this.squad = squad;
    this.faction = squad.faction;
    this.kit = m.kit;
    this.role = m.role || '';
    this.wkey = m.weapon;
    this.weapon = WEAPONS[m.weapon];
    this.x = x; this.y = y; this.a = a;
    this.hp = SOLDIER_HP;
    this.alive = true;
    this.path = null; this.pi = 0; this.job = null;
    this.gx = x; this.gy = y; this.slotV = 0; this.arrived = true;
    this.moving = false;
    this.phase = rnd();
    this.cd = range(0.3, 1.5);
    this.burst = 0; this.burstT = 0;
    this.clip = this.weapon?.clip || 0;
    this.tgt = null; this.tgtT = range(0, 0.4);
    this.recoil = 0; this.flash = 0; this.flashRot = 0; this.aimT = 0;
    this.prone = 0; this.cover = 0;
    this.throwT = 0;
    this.hitT = 0;
    this.deadT = 0; this.stamped = false;
    this.mx = x; this.my = y; // boca do cano (mundo), atualizada ao atirar
    this.holdT = 0;           // espera na fila para descer a rampa da embarcação
    this.wadeT = 0;
  }

  get shooter() { return !!this.weapon && this.kit !== 'ammo' && this.kit !== 'loader'; }

  goTo(x, y, v) {
    const nav = this.squad.mgr.map.nav;
    if (this.job) nav.cancel(this.job);
    this.gx = x; this.gy = y; this.slotV = v; this.arrived = false;
    this.path = null;
    const job = (this.job = nav.request(this.x, this.y, x, y, (p) => {
      if (this.job !== job) return;
      this.job = null;
      if (!this.alive) return;
      if (p && p.length) { this.path = p; this.pi = 0; } else this.arrived = true;
    }));
  }

  halt() {
    if (this.job) this.squad.mgr.map.nav.cancel(this.job);
    this.job = null; this.path = null; this.arrived = true;
    this.gx = this.x; this.gy = this.y;
  }

  damage(dmg) {
    if (!this.alive) return;
    this.hp -= dmg;
    this.hitT = 0.25;
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      this.deadT = 0;
      this.halt();
      this.burst = 0;
      this.a += range(-0.8, 0.8);
      this.squad.mgr.onDeath(this);
    }
  }

  update(dt) {
    if (!this.alive) { this.deadT += dt; return; }
    const sq = this.squad, mgr = sq.mgr, st = sq.status;
    this.recoil = Math.max(0, this.recoil - dt * 9);
    this.flash = Math.max(0, this.flash - dt);
    this.aimT = Math.max(0, this.aimT - dt);
    this.hitT = Math.max(0, this.hitT - dt);

    // ---- movimento
    const mgLocked = this.role === 'gunner' && sq.mg && sq.mg.state !== 'packed';
    let spd = sq.def.speed * SPEED_MUL[st];
    if (mgLocked || this.throwT > 0 || (sq.mg && sq.queued)) spd = 0;
    if (this.holdT > 0) { this.holdT -= dt; spd = 0; }
    const wading = mgr.map.isWater(this.x, this.y);
    if (wading) spd *= 0.6; // água pela cintura
    this.moving = false;
    let moveA = this.a;
    if (this.path && spd > 0) {
      const p = this.path[this.pi], dx = p.x - this.x, dy = p.y - this.y, d = Math.hypot(dx, dy), step = spd * dt;
      if (d <= step) {
        this.x = p.x; this.y = p.y;
        if (++this.pi >= this.path.length) { this.path = null; this.arrived = true; }
      } else {
        this.x += (dx / d) * step; this.y += (dy / d) * step;
      }
      if (d > 0.01) moveA = Math.atan2(dy, dx);
      this.moving = true;
      this.phase = (this.phase + step / (st === STATUS.PINNED ? 9 : 15)) % 1;
      if (wading && (this.wadeT -= dt) <= 0) { this.wadeT = 0.24; mgr.fx.wade(this.x, this.y); }
    }
    mgr.separate(this, dt);
    const cv = mgr.map.cover.at(this.x, this.y);
    this.cover = cv > 2 ? 2 : cv;

    // ---- postura deitada: imobilizado, ou equipe da MG montada
    let proneT = st === STATUS.PINNED ? 1 : 0;
    if (sq.mg && sq.mg.state !== 'packed' && (this.role === 'gunner' || this.kit === 'ammo')) {
      proneT = sq.mg.state === 'teardown' && sq.mg.t > MG_SETUP * 0.55 ? 0 : 1;
    }
    this.prone = clamp(this.prone + Math.sign(proneT - this.prone) * dt * 3.2, 0, 1);

    // ---- combate e orientação
    let faceA = this.moving ? moveA : sq.face;
    if (mgLocked) faceA = sq.mg.dir;
    const aim = this._combat(dt, moveA);
    if (aim !== null && !mgLocked) faceA = aim;
    if (this.throwT > 0 && sq.pendingThrow) faceA = Math.atan2(sq.pendingThrow.y - this.y, sq.pendingThrow.x - this.x);
    this.a = turnTo(this.a, faceA, dt * (mgLocked ? 2.2 : 7));
  }

  /** Atualiza mira/disparos. Devolve o ângulo de mira (ou null). */
  _combat(dt, moveA) {
    const w = this.weapon, sq = this.squad, st = sq.status;
    if (!this.shooter) return null;
    this.cd -= dt * FIRE_RATE[st];

    if ((this.tgtT -= dt) <= 0) {
      this.tgtT = range(0.45, 0.75);
      this.tgt = sq.mgr.pickTarget(this, sq.target, w.range);
    }
    const t = this.tgt;
    if (!t || !t.alive) { this.tgt = null; this.burst = 0; return null; }
    const dx = t.x - this.x, dy = t.y - this.y, d = Math.hypot(dx, dy);
    if (d > w.range + 8) { this.tgt = null; this.burst = 0; return null; }
    const aim = Math.atan2(dy, dx);

    // quem pode atirar agora
    let can = true;
    if (w.mg) can = this.role === 'gunner' && sq.mg && sq.mg.state === 'deployed' && Math.abs(angDiff(sq.mg.dir, aim)) <= MG_CONE;
    else if (this.moving) can = !!w.moveFire && Math.abs(angDiff(moveA, aim)) < 1.7;
    if (w.kind === 'rocket' && this.moving) can = false;
    if (this.throwT > 0) can = false;

    if (this.burst > 0) {
      if (!can) { this.burst = 0; return aim; }
      this.burstT -= dt;
      while (this.burstT <= 0 && this.burst > 0) {
        this._fire(t, d, -this.burstT);
        this.burst--;
        this.burstT += w.burstInt;
      }
      return aim;
    }
    if (!can || this.cd > 0) return this.moving && !w.mg ? (Math.abs(angDiff(moveA, aim)) < 1.7 ? aim : null) : aim;
    if (Math.abs(angDiff(this.a, aim)) > (w.mg ? MG_CONE : 0.3)) return aim;

    if (w.kind === 'burst') {
      this.burst = Math.round(range(w.burst[0], w.burst[1]));
      this.burstT = 0;
      this.cd = range(w.rof[0], w.rof[1]) + this.burst * w.burstInt;
      this._fire(t, d, 0);
      this.burst--;
      this.burstT = w.burstInt;
    } else {
      this.cd = range(w.rof[0], w.rof[1]) * (this.moving ? 1.6 : 1);
      this._fire(t, d, 0);
    }
    if (w.clip && --this.clip <= 0) {
      this.clip = w.clip;
      this.cd += w.kind === 'burst' ? 1.8 : w.clip > 6 ? 1.6 : 2.2; // recarga
      if (this.wkey === 'garand') sq.mgr.audio?.ping(this.x, this.y);
    }
    return aim;
  }

  _fire(t, d, late) {
    const w = this.weapon, sq = this.squad, mgr = sq.mgr;
    this.recoil = 1;
    this.flash = w.mg ? 0.035 : w.kind === 'rocket' ? 0.09 : 0.05;
    this.flashRot = rnd();
    this.aimT = 0.4;
    const c = Math.cos(this.a), s = Math.sin(this.a);
    const mz = mgr.muzzleLocal(this);
    this.mx = this.x + c * mz[0] - s * mz[1];
    this.my = this.y + s * mz[0] + c * mz[1];

    if (t.isVehicle) { this._fireAtVehicle(t, d, late); return; }

    let p = (w.acc + (w.accFar - w.acc) * clamp(d / w.range, 0, 1)) * COVER_HIT[t.cover] * ACC_MUL[sq.status];
    if (this.moving) p *= 0.5;
    if (t.prone > 0.5) p *= 0.7;
    const hit = rnd() < p;
    const tsq = t.squad;

    if (w.kind === 'rocket') {
      let ix = t.x, iy = t.y;
      if (!hit) { const a = rnd() * TAU, r = range(14, 38); ix += Math.cos(a) * r; iy += Math.sin(a) * r; }
      mgr.fx.rocket(this.mx, this.my, ix, iy, w, this);
      return;
    }
    mgr.audio?.shot(w.sound, this.x, this.y, this.id, mgr.time - late);
    let ix, iy;
    if (hit) {
      ix = t.x + range(-2, 2); iy = t.y + range(-2, 2);
      t.damage(w.dmg * range(0.85, 1.15));
    } else {
      const ux = (t.x - this.x) / d, uy = (t.y - this.y) / d, f = range(-4, 26), side = range(-12, 12);
      ix = t.x + ux * f - uy * side; iy = t.y + uy * f + ux * side;
    }
    tsq.addSupp(w.supp * COVER_SUPP[t.cover]);
    if (rnd() < w.tracer) mgr.fx.tracer(this.mx, this.my, ix, iy, this.faction);
    mgr.fx.impact(ix, iy, hit, t.cover);
  }

  /**
   * Disparo contra blindado. Foguetes AT: alvo grande (acerto maior), antecipam o
   * movimento do tanque e o resultado na blindagem é decidido no impacto
   * (UnitManager.hitVehicle). Armas leves: só faíscas e um "ping" — sem dano.
   */
  _fireAtVehicle(t, d, late) {
    const w = this.weapon, sq = this.squad, mgr = sq.mgr;
    if (w.kind === 'rocket') {
      const lead = d / w.speed;
      let ix = t.x + Math.cos(t.a) * t.v * lead, iy = t.y + Math.sin(t.a) * t.v * lead, vt = null;
      const p = (w.accVeh + (w.accVehFar - w.accVeh) * clamp(d / w.range, 0, 1)) * ACC_MUL[sq.status] * (this.moving ? 0.5 : 1) * (Math.abs(t.v) > 6 ? 0.8 : 1);
      if (rnd() < p) {
        vt = t;
        const lx = range(-0.25, 0.25) * t.def.len, ly = range(-0.25, 0.25) * t.def.wid, ca = Math.cos(t.a), sa = Math.sin(t.a);
        ix += lx * ca - ly * sa; iy += lx * sa + ly * ca;
      } else {
        const a = rnd() * TAU, r = range(t.halfL + 6, t.halfL + 30);
        ix += Math.cos(a) * r; iy += Math.sin(a) * r;
      }
      mgr.fx.rocket(this.mx, this.my, ix, iy, w, this, vt);
      return;
    }
    mgr.audio?.shot(w.sound, this.x, this.y, this.id, mgr.time - late);
    const hit = rnd() < 0.7;
    const ix = t.x + range(-0.4, 0.4) * t.def.len, iy = t.y + range(-0.4, 0.4) * t.def.wid;
    if (rnd() < w.tracer) mgr.fx.tracer(this.mx, this.my, ix, iy, this.faction);
    if (hit) {
      mgr.fx.armorSpark(ix, iy);
      if (rnd() < 0.08) mgr.audio?.bulletPing(ix, iy);
    } else mgr.fx.impact(ix + range(-10, 10), iy + range(-10, 10), false, 0);
  }
}

// ======================================================================
export class Squad {
  constructor(mgr, key, x, y, a) {
    const def = SQUADS[key];
    this.id = NEXT_ID++;
    this.mgr = mgr;
    this.key = key;
    this.def = def;
    this.faction = def.faction;
    this.members = def.members.map((m) => new Soldier(this, m, x, y, a));
    this.primary = def.members[0].weapon;
    const counts = {};
    for (const m of def.members) if (m.kit !== 'ammo' && m.kit !== 'loader') counts[m.weapon] = (counts[m.weapon] || 0) + 1;
    const main = Object.keys(counts).sort((p, q) => counts[q] - counts[p] || WEAPONS[q].range - WEAPONS[p].range)[0];
    this.range = def.mg ? WEAPONS[def.mg].range : WEAPONS[main].range;
    this.supp = 0; this.suppT = 99; this.status = STATUS.NORMAL; this.statusT = 0;
    this.target = null; this.forced = null; this.scanT = rnd() * 0.3; this.chaseT = 0;
    this.face = a;
    this.mg = def.mg ? { state: 'packed', t: 0, dir: a, want: false } : null;
    this.queued = null;
    this.ability = def.ability ? ABILITIES[def.ability] : null;
    this.abilityCd = 0;
    this.pendingThrow = null; this.thrower = null;
    this.replaceT = 0;
    this.cx = x; this.cy = y; this.top = y;
    this.alive = true; this.aliveCount = this.members.length;
    this.selected = false;
    this.hudSupp = 0;
    this.boat = null; // LandingCraft enquanto embarcado
  }

  get name() { return this.def.name; }

  addSupp(v) {
    this.supp = Math.min(1, this.supp + v);
    this.suppT = 0;
  }

  /** Aplica posições já atribuídas (Map soldado → {x,y,v}). */
  applyMove(assign, face) {
    this.pendingThrow = null; this.thrower = null;
    for (const m of this.members) m.throwT = 0;
    const mg = this.mg;
    if (mg) {
      if (mg.state === 'deployed' || mg.state === 'teardown') {
        if (mg.state === 'deployed') { mg.state = 'teardown'; mg.t = 0; }
        this.queued = { assign, face };
        for (const m of this.members) if (m.alive) m.halt();
        return;
      }
      if (mg.state === 'setup') { mg.state = 'packed'; mg.t = 0; }
    }
    this._go(assign, face);
  }

  _go(assign, face) {
    this.face = face;
    for (const [m, s] of assign) if (m.alive) m.goTo(s.x, s.y, s.v);
    if (this.mg) this.mg.want = true;
  }

  _withRole(role) {
    for (const m of this.members) if (m.alive && m.role === role) return m;
    return null;
  }

  get settled() {
    for (const m of this.members) if (m.alive && (m.path || m.job)) return false;
    return true;
  }

  throwAt(x, y) {
    const ab = this.ability;
    if (!ab || this.abilityCd > 0 || this.status === STATUS.PINNED) return false;
    this.pendingThrow = { x, y };
    this.thrower = null;
    return true;
  }

  update(dt) {
    let n = 0, sx = 0, sy = 0, top = Infinity;
    for (const m of this.members) {
      if (!m.alive) continue;
      n++; sx += m.x; sy += m.y;
      if (m.y < top) top = m.y;
    }
    this.aliveCount = n;
    if (!n) { this.alive = false; this.selected = false; return; }
    this.cx = sx / n; this.cy = sy / n; this.top = top;
    // embarcado: a embarcação posiciona os soldados; ninguém atira nem é alvo
    if (this.boat) return;

    // ---- supressão com histerese
    this.suppT += dt;
    if (this.suppT > SUPP.decayDelay) this.supp = Math.max(0, this.supp - SUPP.decay * dt);
    const prev = this.status;
    if (this.status === STATUS.PINNED) {
      if (this.supp < SUPP.pinnedExit) this.status = this.supp >= SUPP.suppressedExit ? STATUS.SUPPRESSED : STATUS.NORMAL;
    } else if (this.supp >= SUPP.pinnedAt) this.status = STATUS.PINNED;
    else if (this.status === STATUS.SUPPRESSED) { if (this.supp < SUPP.suppressedExit) this.status = STATUS.NORMAL; }
    else if (this.supp >= SUPP.suppressedAt) this.status = STATUS.SUPPRESSED;
    if (prev !== this.status) { this.statusT = 0; this.mgr.onStatus(this, prev); }
    this.statusT += dt;
    this.hudSupp += (this.supp - this.hudSupp) * Math.min(1, dt * 8);

    this.abilityCd = Math.max(0, this.abilityCd - dt);

    // ---- alvo do esquadrão
    if (this.forced && !this.forced.alive) this.forced = null;
    if (this.target && !this.target.alive) this.target = null;
    if ((this.scanT -= dt) <= 0) {
      this.scanT = 0.35;
      this.target = this.forced || this.mgr.findTargetSquad(this, this.range + 10);
    }
    if (this.forced && (this.chaseT -= dt) <= 0) {
      this.chaseT = 1.6;
      const f = this.forced, d = Math.hypot(f.cx - this.cx, f.cy - this.cy);
      if (d > this.range * 0.92 && this.status !== STATUS.PINNED) {
        const k = (this.range * 0.68) / d;
        this.mgr.moveSquad(this, f.cx + (this.cx - f.cx) * k, f.cy + (this.cy - f.cy) * k, true);
      }
    }

    if (this.mg) this._updateMg(dt);
    this._replaceCrew(dt);
    if (this.pendingThrow) this._updateThrow(dt);

    for (const m of this.members) m.update(dt);
  }

  _updateMg(dt) {
    const mg = this.mg;
    const g = this._withRole('gunner');
    if (!g) { mg.state = 'packed'; mg.t = 0; if (this.queued) { this._go(this.queued.assign, this.queued.face); this.queued = null; } return; }
    const tc = this.target;
    const aimTo = tc ? Math.atan2(tc.cy - g.y, tc.cx - g.x) : null;
    switch (mg.state) {
      case 'packed':
        if (this.queued) { this._go(this.queued.assign, this.queued.face); this.queued = null; break; }
        if (this.settled && (mg.want || tc)) {
          mg.state = 'setup'; mg.t = 0;
          mg.dir = aimTo !== null ? aimTo : this.face;
          this.mgr.audio?.mgSetup(g.x, g.y);
        }
        break;
      case 'setup':
        mg.t += dt * (this.status === STATUS.PINNED ? 0.6 : 1);
        if (mg.t >= MG_SETUP) { mg.state = 'deployed'; mg.t = 0; mg.want = false; }
        break;
      case 'deployed':
        if (aimTo !== null) {
          const diff = angDiff(mg.dir, aimTo);
          if (Math.abs(diff) > MG_CONE * 0.5) mg.dir += Math.sign(diff) * Math.min(Math.abs(diff), dt * ((MG_CONE * 2) / MG_PIVOT));
        }
        break;
      case 'teardown':
        mg.t += dt;
        if (mg.t >= MG_SETUP) {
          mg.state = 'packed'; mg.t = 0;
          if (this.queued) { this._go(this.queued.assign, this.queued.face); this.queued = null; }
        }
        break;
    }
  }

  /** Municiador assume a MG/lança-foguetes se o atirador cair. */
  _replaceCrew(dt) {
    const role = this.def.mg ? 'gunner' : this.primary === 'bazooka' || this.primary === 'pschreck' ? 'at' : null;
    if (!role) return;
    if (this._withRole(role)) { this.replaceT = 0; return; }
    if ((this.replaceT += dt) < 1.2) return;
    let heir = this._withRole('loader');
    if (!heir) for (const m of this.members) if (m.alive) { heir = m; break; }
    if (!heir) return;
    heir.role = role;
    heir.kit = role === 'gunner' ? 'mg' : 'at';
    heir.wkey = this.primary;
    heir.weapon = WEAPONS[this.primary];
    heir.clip = 0; heir.cd = 1.5; heir.burst = 0;
    this.replaceT = 0;
  }

  _updateThrow(dt) {
    const p = this.pendingThrow, ab = this.ability;
    if (this.status === STATUS.PINNED) { this.pendingThrow = null; if (this.thrower) this.thrower.throwT = 0; return; }
    let th = this.thrower;
    if (!th || !th.alive) {
      th = null;
      let bd = Infinity;
      for (const m of this.members) {
        if (!m.alive || (m.kit !== 'rifle' && m.kit !== 'smg')) continue;
        const d = Math.hypot(m.x - p.x, m.y - p.y);
        if (d < bd) { bd = d; th = m; }
      }
      this.thrower = th;
      if (!th) { this.pendingThrow = null; return; }
    }
    const d = Math.hypot(th.x - p.x, th.y - p.y);
    if (d > ab.range) {
      if (!th.path && !th.job) {
        const k = (ab.range * 0.85) / d;
        th.goTo(p.x + (th.x - p.x) * k, p.y + (th.y - p.y) * k, 0);
      }
      return;
    }
    if (th.path || th.job) th.halt();
    th.throwT += dt;
    if (th.throwT >= 0.45) {
      th.throwT = 0;
      th.recoil = 1;
      const c = Math.cos(th.a), s = Math.sin(th.a);
      this.mgr.fx.throwGrenade(th.x + c * 3 - s * 3, th.y + s * 3 + c * 3, p.x, p.y, ab, th);
      this.abilityCd = ab.cooldown;
      this.pendingThrow = null;
      this.thrower = null;
    }
  }
}
