/*
 * units.js — ponto de entrada do sistema de unidades (Aliados × Eixo):
 * infantaria e blindados (M4 Sherman × Panzer IV Ausf. H).
 *
 * UnitManager reúne a simulação (units/squad.js, units/tank.js), as posições de
 * cobertura (units/slots.js), os efeitos (units/fx.js) e a renderização
 * (units/draw.js, units/tank-draw.js). Blindagem direcional: hitVehicle().
 * Mantém uma grade espacial uniforme reconstruída a cada passo: seleção,
 * separação, busca de alvos, dano de explosões e copas translúcidas consultam
 * só as células vizinhas — nunca O(n²) sobre todas as unidades.
 *
 * Interface de ordens (usada pela ui.js e pela ai.js do mesmo jeito).
 * "Unidades" são esquadrões ou blindados (ambos com alive/faction/cx/cy/selected):
 *   select(lista) · orderMove(lista, x, y, { reverse }) · orderAttack(lista, alvo)
 *   orderAbility(squad, x, y) · previewSlots(lista, x, y, { reverse }) · pickAt(x, y, r, facção)
 *
 * Desembarque anfíbio (units/landing.js): embarcações LCVP trazem esquadrões
 * embarcados (fora da grade: não atiram nem são alvo) e os soltam em fila pela
 * rampa, correndo para a cobertura indicada na areia (disembark()).
 *
 * Comando (units/command.js): mão de obra, limite de tropas, cartas de reforço
 * com recarga e tempo de chegada — o jogador (ui/callin.js) e a IA usam a mesma
 * API. Apoio aéreo (units/air.js): P-47 / Fw 190 em rasante com metralhadoras e
 * bombas, sombra projetada pela altitude.
 */
import { nextFrame, clamp } from './engine.js';
import { FACTION, SQUADS, STATUS, COVER_HIT, ARMOR } from './units/types.js';
import { buildSoldierAtlas, buildFxSprites, UNIT_SCALE } from './units/sprites.js';
import { FxSystem } from './units/fx.js';
import { Squad, angDiff } from './units/squad.js';
import { Tank } from './units/tank.js';
import { buildTankArt } from './units/tank-sprites.js';
import { TankRenderer } from './units/tank-draw.js';
import { coverSlots, assignSlots } from './units/slots.js';
import { UnitRenderer } from './units/draw.js';
import { LandingCraft, LandingRenderer } from './units/landing.js';
import { buildBoatArt } from './units/boat-sprites.js';
import { AirSupport } from './units/air.js';
import { Command } from './units/command.js';

const GRID = 48;
const MAX_SOLDIERS = 512;
const CORPSE_STAMP = 3; // s até o corpo ser carimbado no chão

export class UnitManager {
  constructor(engine, map, audio) {
    this.e = engine;
    this.map = map;
    this.audio = audio;
    this.bus = engine.bus;
    this.defs = SQUADS;
    this.squads = [];
    this.soldiers = [];
    this.selected = [];
    this.player = FACTION.ALLIES;
    this.time = 0;
    this.cols = Math.ceil(map.W / GRID);
    this.rows = Math.ceil(map.H / GRID);
    this.head = new Int32Array(this.cols * this.rows).fill(-1);
    this.next = new Int32Array(MAX_SOLDIERS);
    this.live = [];
    this._mz = [0, 0];
    this._pt = [0, 0];
    this._hitSq = new Map();
    this.vehicles = [];          // blindados (vivos e destroços)
    this.lastHit = null;         // último impacto em blindado (depuração/testes)
    this._engT = 0;
    this.boats = [];             // embarcações de desembarque
    this.scene = 'test';
    map.canopyFade = (x, y, r) => this.anyNear(x, y, r);
  }

  async init(progress = () => {}) {
    this.atlas = await buildSoldierAtlas(progress, nextFrame);
    this.fxSpr = buildFxSprites();
    this.fx = new FxSystem(this.e, this.map, this.fxSpr, this.audio);
    this.fx.onExplode = (x, y, r, dmg, supp, src) => this._blast(x, y, r, dmg, supp, src);
    this.fx.onArmorHit = (v, sx, sy, x, y, dmg, pen, rocket) => this.hitVehicle(v, sx, sy, x, y, dmg, pen, rocket);
    this.tankArt = await buildTankArt(nextFrame);
    this.boatArt = buildBoatArt();
    this.boatView = new LandingRenderer(this);
    this.view = new UnitRenderer(this);
    this.tankView = new TankRenderer(this);
    this.air = new AirSupport(this);         // apoio aéreo (P-47 / Fw 190)
    this.command = new Command(this);        // mão de obra + cartas de reforço (jogador e IA)
  }

  // ------------------------------------------------------------ grade
  _rebuildGrid() {
    this.head.fill(-1);
    const live = this.live;
    live.length = 0;
    for (const s of this.soldiers) {
      if (!s.alive || s.squad.boat || live.length >= MAX_SOLDIERS) continue;
      const i = live.length;
      live.push(s);
      const c = this._cell(s.x, s.y);
      this.next[i] = this.head[c];
      this.head[c] = i;
    }
  }

  _cell(x, y) {
    const i = Math.min(this.cols - 1, Math.max(0, (x / GRID) | 0)), j = Math.min(this.rows - 1, Math.max(0, (y / GRID) | 0));
    return j * this.cols + i;
  }

  /** Visita soldados vivos em células que cobrem o círculo (x, y, r). Callback retorna true para parar. */
  _scan(x, y, r, fn) {
    const i0 = Math.max(0, ((x - r) / GRID) | 0), i1 = Math.min(this.cols - 1, ((x + r) / GRID) | 0);
    const j0 = Math.max(0, ((y - r) / GRID) | 0), j1 = Math.min(this.rows - 1, ((y + r) / GRID) | 0);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        for (let k = this.head[j * this.cols + i]; k !== -1; k = this.next[k]) if (fn(this.live[k])) return;
      }
    }
  }

  anyNear(x, y, r) {
    const i0 = Math.max(0, ((x - r) / GRID) | 0), i1 = Math.min(this.cols - 1, ((x + r) / GRID) | 0);
    const j0 = Math.max(0, ((y - r) / GRID) | 0), j1 = Math.min(this.rows - 1, ((y + r) / GRID) | 0);
    const r2 = r * r;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        for (let k = this.head[j * this.cols + i]; k !== -1; k = this.next[k]) {
          const s = this.live[k], dx = s.x - x, dy = s.y - y;
          if (dx * dx + dy * dy < r2) return true;
        }
      }
    }
    for (const v of this.vehicles) {
      const R = r + v.halfL, dx = v.x - x, dy = v.y - y;
      if (dx * dx + dy * dy < R * R) return true;
    }
    return false;
  }

  /** Empurra soldados do mesmo lado que estejam colados (sem sair do caminhável). */
  separate(s, dt) {
    const c = this._cell(s.x, s.y), ci = c % this.cols, cj = (c / this.cols) | 0;
    let px = 0, py = 0;
    for (let j = Math.max(0, cj - 1); j <= Math.min(this.rows - 1, cj + 1); j++) {
      for (let i = Math.max(0, ci - 1); i <= Math.min(this.cols - 1, ci + 1); i++) {
        for (let k = this.head[j * this.cols + i]; k !== -1; k = this.next[k]) {
          const o = this.live[k];
          if (o === s || !o.alive) continue;
          const dx = s.x - o.x, dy = s.y - o.y, d2 = dx * dx + dy * dy;
          if (d2 >= 100 || d2 < 1e-4) continue;
          const d = Math.sqrt(d2), f = (10 - d) / d;
          px += dx * f; py += dy * f;
        }
      }
    }
    if (px === 0 && py === 0) return;
    const k = Math.min(1, dt * 6), nx = s.x + px * k, ny = s.y + py * k;
    if (this.map.nav.walkableAt(nx, ny)) { s.x = nx; s.y = ny; }
  }

  // ------------------------------------------------------------- alvos
  _los(a, b) { return this.map.cover.los(a.x, a.y, b.x, b.y); }

  /** Alvo de um soldado: integrante mais próximo do esquadrão-alvo com linha de tiro; senão o inimigo visível mais próximo. */
  pickTarget(s, sq, range) {
    const r2 = range * range;
    if (sq && sq.alive && sq.isVehicle) {
      if ((sq.x - s.x) ** 2 + (sq.y - s.y) ** 2 < r2 && this._los(s, sq)) return sq;
    } else if (sq && sq.alive) {
      let best = null, bd = r2;
      for (const t of sq.members) {
        if (!t.alive) continue;
        const d2 = (t.x - s.x) ** 2 + (t.y - s.y) ** 2;
        if (d2 < bd && this._los(s, t)) { bd = d2; best = t; }
      }
      if (best) return best;
    }
    // equipes antitanque priorizam blindados
    if (s.weapon && s.weapon.kind === 'rocket') {
      const v = this.nearestVehicle(s.x, s.y, range, s.faction, s);
      if (v) return v;
    }
    return this.nearestEnemy(s.x, s.y, range, s.faction, s);
  }

  /** Blindado inimigo vivo mais próximo com linha de tiro (lista curta: poucos veículos). */
  nearestVehicle(x, y, range, faction, from = null) {
    let best = null, bd = range * range;
    for (const v of this.vehicles) {
      if (!v.alive || v.faction === faction) continue;
      const d2 = (v.x - x) ** 2 + (v.y - y) ** 2;
      if (d2 < bd && (!from || this.map.cover.los(from.x, from.y, v.x, v.y))) { bd = d2; best = v; }
    }
    return best;
  }

  /** Alvo de um tanque: blindado inimigo primeiro; senão o soldado inimigo visível mais próximo. */
  tankTarget(t, range) {
    return this.nearestVehicle(t.px, t.py, range, t.faction, t) || this.nearestEnemy(t.px, t.py, range, t.faction, t);
  }

  nearestEnemy(x, y, range, faction, from = null) {
    let best = null, bd = range * range;
    this._scan(x, y, range, (t) => {
      if (t.faction === faction) return false;
      const d2 = (t.x - x) ** 2 + (t.y - y) ** 2;
      if (d2 < bd && (!from || this._los(from, t))) { bd = d2; best = t; }
      return false;
    });
    return best;
  }

  /** Esquadrão inimigo mais próximo do centro do esquadrão (com linha de tiro de preferência). */
  findTargetSquad(sq, range) {
    let best = null, bd = Infinity, bestBlind = null, bdBlind = Infinity;
    const r2 = range * range, x = sq.cx, y = sq.cy;
    this._scan(x, y, range, (t) => {
      if (t.faction === sq.faction) return false;
      const d2 = (t.x - x) ** 2 + (t.y - y) ** 2;
      if (d2 > r2) return false;
      if (d2 < bd && this.map.cover.los(x, y, t.x, t.y)) { bd = d2; best = t.squad; }
      else if (d2 < bdBlind) { bdBlind = d2; bestBlind = t.squad; }
      return false;
    });
    return best || bestBlind;
  }

  muzzleLocal(s) {
    const m = s.weapon.muzzle, out = this._mz, lying = s.prone > 0.5;
    if (s.kit === 'mg') { out[0] = lying ? m + 0.8 : m - 1.2; out[1] = lying ? 0.3 : 1.6; }
    else if (s.kit === 'at') { out[0] = lying ? m - 2 : m - 4.6; out[1] = lying ? 2 : 2.3; }
    else { out[0] = lying ? m + 0.4 : m - 0.4; out[1] = lying ? 0.55 : 1.0; }
    out[0] *= UNIT_SCALE; out[1] *= UNIT_SCALE;
    return out;
  }

  // ------------------------------------------------------- dano em área
  _blast(x, y, R, dmg, supp, src) {
    const hit = this._hitSq;
    hit.clear();
    this._scan(x, y, R * 2.2, (t) => {
      const d = Math.hypot(t.x - x, t.y - y);
      if (d < R * 2.2) {
        const f = Math.max(0, 1 - d / (R * 2.2));
        hit.set(t.squad, Math.max(hit.get(t.squad) || 0, f));
      }
      if (d < R) {
        const f = 1 - d / R;
        t.damage(dmg * (0.2 + 0.8 * f) * (0.55 + 0.45 * COVER_HIT[t.cover]));
      }
      return false;
    });
    for (const [sq, f] of hit) sq.addSupp(supp * f);
  }

  // ---------------------------------------------- blindagem direcional (CoH)
  /**
   * Impacto de projétil/foguete num blindado. O setor é o ângulo do atirador em
   * relação à frente do casco: frente (<50°), traseira (>130°) ou lateral.
   * Chance de ricochete = blindagem do setor × (2 − penetração); frente alta,
   * lateral baixa, traseira nula. Traseira: dano ×1,5 e chance de danificar o motor.
   */
  hitVehicle(v, sx, sy, x, y, dmg, pen, rocket) {
    const rel = Math.abs(angDiff(v.a, Math.atan2(sy - v.y, sx - v.x)));
    const zone = rel < ARMOR.frontArc ? 'front' : rel > ARMOR.rearArc ? 'rear' : 'side';
    const chance = clamp(v.def.armor[zone] * (2 - pen), 0, ARMOR.maxRicochet);
    const res = { key: v.key, zone, chance, ricochet: false, engine: false, dmg: 0, t: this.time, rocket };
    this.lastHit = res;
    if (Math.random() < chance) {
      res.ricochet = true;
      // reflete a trajetória na normal da placa atingida
      let dx = x - sx, dy = y - sy;
      const L = Math.hypot(dx, dy) || 1, c = Math.cos(v.a), s = Math.sin(v.a);
      dx /= L; dy /= L;
      let nx = c, ny = s;
      if (zone === 'rear') { nx = -c; ny = -s; } else if (zone === 'side') { const side = Math.sign(-(sx - v.x) * s + (sy - v.y) * c) || 1; nx = -s * side; ny = c * side; }
      const dot = dx * nx + dy * ny;
      const out = Math.atan2(dy - 2 * dot * ny, dx - 2 * dot * nx) + (Math.random() - 0.5) * 0.5;
      this.fx.ricochet(x, y, out);
      this.audio?.ricochet(x, y);
      this.tankView.popup('ric', v);
      v.hitT = 0.15;
    } else {
      const dd = dmg * (zone === 'rear' ? ARMOR.rearMul : 1) * (0.9 + Math.random() * 0.2);
      res.dmg = dd;
      this.fx.armorBlast(x, y, rocket);
      this.audio?.armorHit(x, y, rocket);
      if (zone === 'rear' && !v.engineDamaged && Math.random() < ARMOR.engineChance) { v.engineDamaged = true; res.engine = true; }
      v.damage(dd);
      if (v.alive) {
        this.tankView.popup(zone === 'rear' ? 'rear' : 'pen', v);
        if (res.engine) this.tankView.popup('engine', v);
      }
    }
    this.bus.emit('vehicle:hit', res);
    return res;
  }

  onVehicleDestroyed(v) {
    this.tankView.popup('kill', v);
    this.fx.explode(v.x, v.y, 30, 70, 0.6, v, true);
    this.fx.armorBlast(v.px, v.py, true);
    this.audio?.engineStop(v.id);
    this.audio?.tankExplosion(v.x, v.y);
    this.bus.emit('vehicle:destroyed', v);
  }

  /** Marca permanente da esteira na camada do chão (map.js). */
  stampTrack(t, x, y, a) {
    const A = this.tankArt[t.key].track;
    this.map.stampTrack(x, y, A.r, A.img, a);
  }

  /** Blindados empurram soldados para fora do casco; tanques não se sobrepõem. */
  _vehiclePush(dt) {
    const nav = this.map.nav, vnav = this.map.vnav;
    for (const v of this.vehicles) {
      const c = Math.cos(v.a), s = Math.sin(v.a);
      this._scan(v.x, v.y, v.halfL + 8, (sol) => {
        const dx = sol.x - v.x, dy = sol.y - v.y, lx = dx * c + dy * s, ly = -dx * s + dy * c;
        if (Math.abs(lx) > v.halfL + 5 || Math.abs(ly) > v.halfW + 5) return false;
        // sai pelo lado mais próximo (lateral ou frente/trás)
        const ex = v.halfL + 5 - Math.abs(lx), ey = v.halfW + 5 - Math.abs(ly);
        let nlx = lx, nly = ly;
        if (ey < ex) nly = Math.sign(ly || 1) * (v.halfW + 5); else nlx = Math.sign(lx || 1) * (v.halfL + 5);
        const k = Math.min(1, dt * 12);
        const tx = v.x + nlx * c - nly * s, ty = v.y + nlx * s + nly * c;
        const nx = sol.x + (tx - sol.x) * k, ny = sol.y + (ty - sol.y) * k;
        if (nav.walkableAt(nx, ny)) { sol.x = nx; sol.y = ny; }
        return false;
      });
    }
    const V = this.vehicles;
    for (let i = 0; i < V.length; i++) {
      for (let j = i + 1; j < V.length; j++) {
        const a = V[i], b = V[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = (a.halfL + b.halfL) * 0.72;
        if (d >= min || d < 1e-3) continue;
        const push = (min - d) * Math.min(1, dt * 4), ux = dx / d, uy = dy / d;
        const wa = !a.alive ? 0 : !b.alive ? 1 : 0.5, wb = 1 - wa;
        if (a.alive && vnav.walkableAt(a.x - ux * push * wa, a.y - uy * push * wa)) { a.x -= ux * push * wa; a.y -= uy * push * wa; }
        if (b.alive && vnav.walkableAt(b.x + ux * push * wb, b.y + uy * push * wb)) { b.x += ux * push * wb; b.y += uy * push * wb; }
      }
    }
  }

  onDeath(s) {
    this.bus.emit('unit:death', s);
  }

  onStatus(sq, prev) {
    if (sq.faction === this.player && sq.status > prev) this.audio?.radio(sq.status === STATUS.PINNED ? 'pinned' : 'suppressed', sq.cx, sq.cy, sq.faction);
  }

  isAttackTarget(sq) {
    for (const s of this.selected) if (s.forced === sq) return true;
    return false;
  }

  // ------------------------------------------------------------- ordens
  setPlayer(f) {
    this.player = f;
    this.select([]);
  }

  select(list) {
    for (const s of this.selected) s.selected = false;
    this.selected = list.filter((s) => s.alive && !s.boat && s.faction === this.player);
    for (const s of this.selected) s.selected = true;
    this.bus.emit('unit:select', this.selected);
    return this.selected;
  }

  squadAt(wx, wy, r, faction = null) {
    let best = null, bd = r * r;
    this._scan(wx, wy, r, (t) => {
      if (faction !== null && t.faction !== faction) return false;
      const d2 = (t.x - wx) ** 2 + (t.y - wy) ** 2;
      if (d2 < bd) { bd = d2; best = t.squad; }
      return false;
    });
    return best;
  }

  /** Unidade sob o toque: blindado (casco inteiro é alvo) ou esquadrão. */
  pickAt(wx, wy, r, faction = null) {
    let best = null, bd = Infinity;
    for (const v of this.vehicles) {
      if (!v.alive || (faction !== null && v.faction !== faction) || !v.contains(wx, wy, r * 0.5)) continue;
      const d = Math.hypot(v.x - wx, v.y - wy);
      if (d < bd) { bd = d; best = v; }
    }
    return best || this.squadAt(wx, wy, r, faction);
  }

  squadsInRect(x0, y0, x1, y1, faction) {
    const out = new Set();
    for (const v of this.vehicles) if (v.alive && v.faction === faction && v.x >= x0 && v.x <= x1 && v.y >= y0 && v.y <= y1) out.add(v);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, r = Math.hypot(x1 - x0, y1 - y0) / 2 + 1;
    this._scan(cx, cy, r, (t) => {
      if (t.faction === faction && t.x >= x0 && t.x <= x1 && t.y >= y0 && t.y <= y1) out.add(t.squad);
      return false;
    });
    return [...out];
  }

  /** Calcula as posições de cobertura de vários esquadrões para um ponto (sem aplicar). */
  _plan(squads, x, y) {
    const live = squads.filter((s) => s.alive && !s.isVehicle);
    if (!live.length) return [];
    let gx = 0, gy = 0;
    for (const s of live) { gx += s.cx; gy += s.cy; }
    gx /= live.length; gy /= live.length;
    const heading = Math.hypot(x - gx, y - gy) > 4 ? Math.atan2(y - gy, x - gx) : live[0].face;
    const px = -Math.sin(heading), py = Math.cos(heading);
    // ordena pela posição lateral para os esquadrões não se cruzarem
    live.sort((a, b) => (a.cx * px + a.cy * py) - (b.cx * px + b.cy * py));
    const taken = [], plans = [];
    const res = { x: 0, y: 0, v: 0, ok: true };
    live.forEach((sq, k) => {
      const off = (k - (live.length - 1) / 2) * 70;
      this.map.cover.resolve(x + px * off, y + py * off, res, 4);
      const n = sq.aliveCount || sq.members.length;
      const slots = coverSlots(this.map, res.x, res.y, n, heading, taken);
      taken.push(...slots);
      plans.push({ sq, slots, heading });
    });
    return plans;
  }

  moveSquad(sq, x, y, internal = false) {
    const [plan] = this._plan([sq], x, y);
    if (!plan) return;
    if (!internal) sq.forced = null;
    sq.applyMove(assignSlots(sq.members, plan.slots), plan.heading);
  }

  /** Célula livre mais próxima na grade de veículos (anéis até ~5 células). */
  _vnavResolve(x, y, out) {
    const nav = this.map.vnav, c = nav.cell;
    out.x = x; out.y = y; out.ok = true;
    if (nav.walkableAt(x, y)) return out;
    const i0 = Math.floor(x / c), j0 = Math.floor(y / c);
    let bd = Infinity;
    for (let r = 1; r <= 5 && bd === Infinity; r++) {
      for (let dj = -r; dj <= r; dj++) {
        for (let di = -r; di <= r; di++) {
          if (Math.max(Math.abs(di), Math.abs(dj)) !== r || !nav.walkable(i0 + di, j0 + dj)) continue;
          const px = (i0 + di + 0.5) * c, py = (j0 + dj + 0.5) * c, d = (px - x) ** 2 + (py - y) ** 2;
          if (d < bd) { bd = d; out.x = px; out.y = py; }
        }
      }
    }
    out.ok = bd !== Infinity;
    return out;
  }

  /** Destinos dos blindados: lado a lado; atrás do ponto se acompanham infantaria. */
  _vehiclePlan(veh, x, y, withInf, reverse) {
    if (!veh.length) return [];
    let gx = 0, gy = 0;
    for (const v of veh) { gx += v.x; gy += v.y; }
    gx /= veh.length; gy /= veh.length;
    const heading = Math.hypot(x - gx, y - gy) > 4 ? Math.atan2(y - gy, x - gx) : veh[0].a;
    const px = -Math.sin(heading), py = Math.cos(heading), hx = Math.cos(heading), hy = Math.sin(heading);
    const list = veh.slice().sort((a, b) => (a.x * px + a.y * py) - (b.x * px + b.y * py));
    const back = withInf ? 56 : 0, res = { x: 0, y: 0, ok: true }, out = [];
    list.forEach((t, k) => {
      const off = (k - (list.length - 1) / 2) * 64;
      this._vnavResolve(x + px * off - hx * back, y + py * off - hy * back, res);
      if (!res.ok) return;
      out.push({ tank: t, key: t.key, faction: t.faction, x: res.x, y: res.y, a: t.finalHeading(res.x, res.y, reverse), reverse: t.wantsReverse(res.x, res.y, reverse) });
    });
    return out;
  }

  orderMove(list, x, y, opts = {}) {
    const inf = list.filter((s) => !s.isVehicle), veh = list.filter((s) => s.isVehicle && s.alive);
    const plans = this._plan(inf, x, y);
    for (const p of plans) {
      p.sq.forced = null;
      p.sq.applyMove(assignSlots(p.sq.members, p.slots), p.heading);
    }
    for (const g of this._vehiclePlan(veh, x, y, plans.length > 0, !!opts.reverse)) {
      g.tank.forced = null;
      g.tank.goTo(g.x, g.y, !!opts.reverse);
    }
    this.bus.emit('unit:order', { kind: opts.reverse ? 'reverse' : 'move', squads: list, x, y });
    return plans;
  }

  previewSlots(list, x, y, opts = {}) {
    const out = [];
    const plans = this._plan(list, x, y);
    for (const p of plans) {
      const asg = assignSlots(p.sq.members, p.slots);
      for (const [m, s] of asg) out.push({ x: s.x, y: s.y, v: s.v, kit: m.kit, faction: m.faction, a: p.heading });
    }
    const veh = list.filter((s) => s.isVehicle && s.alive);
    for (const g of this._vehiclePlan(veh, x, y, plans.length > 0, !!opts.reverse)) out.push(g);
    return out;
  }

  orderAttack(squads, target) {
    for (const sq of squads) {
      if (!sq.alive) continue;
      sq.forced = target; sq.target = target; sq.chaseT = 0;
      if (sq.isVehicle) { sq.scanT = 0; continue; }
      sq.pendingThrow = null;
    }
    this.bus.emit('unit:order', { kind: 'attack', squads, target });
  }

  orderAbility(sq, x, y) {
    const ok = sq.throwAt(x, y);
    if (ok) this.bus.emit('unit:order', { kind: 'ability', squads: [sq], x, y });
    return ok;
  }

  // ------------------------------------------------------------- cena
  spawn(key, x, y, facing, deployed = false) {
    const sq = new Squad(this, key, x, y, facing);
    const slots = coverSlots(this.map, x, y, sq.members.length, facing, [], 56);
    const asg = assignSlots(sq.members, slots);
    for (const [m, s] of asg) { m.x = m.gx = s.x; m.y = m.gy = s.y; m.slotV = s.v; m.a = facing + (Math.random() - 0.5) * 0.4; }
    if (deployed && sq.mg) {
      sq.mg.state = 'deployed'; sq.mg.dir = facing;
      for (const m of sq.members) if (m.role === 'gunner' || m.kit === 'ammo') { m.prone = 1; m.a = facing; }
    }
    sq.update(0);
    this.squads.push(sq);
    this.soldiers.push(...sq.members);
    return sq;
  }

  /** Coloca um blindado na célula livre mais próxima da grade de veículos. */
  spawnVehicle(key, x, y, a) {
    const p = this._vnavResolve(x, y, { x: 0, y: 0, ok: true });
    const t = new Tank(this, key, p.x, p.y, a);
    this.vehicles.push(t);
    return t;
  }

  // ------------------------------------------------------- desembarque
  /** Embarcação vinda do mar pela faixa `x`, encalhando na linha d'água. */
  spawnBoat(x, delay, rally) {
    const by = this.map.shoreY(x) + 30;
    const b = new LandingCraft(this, x, this.map.H + 90, -Math.PI / 2, x, by, delay, rally);
    this.boats.push(b);
    return b;
  }

  /** Esquadrão já a bordo de `boat` (posicionado nos assentos do poço de carga). */
  spawnEmbarked(key, boat) {
    const sq = new Squad(this, key, boat.x, boat.y, boat.a);
    sq.boat = boat;
    boat.squads.push(sq);
    boat.placeCrew();
    sq.update(0);
    this.squads.push(sq);
    this.soldiers.push(...sq.members);
    return sq;
  }

  /** A rampa caiu: os soldados descem em fila (quem está na proa primeiro) e correm para a cobertura. */
  disembark(sq, boat) {
    sq.boat = null;
    const c = Math.cos(boat.a), s = Math.sin(boat.a);
    const order = sq.members.filter((m) => m.alive).sort((p, q) => ((q.x - boat.x) * c + (q.y - boat.y) * s) - ((p.x - boat.x) * c + (p.y - boat.y) * s));
    order.forEach((m, k) => { m.holdT = 0.15 + k * 0.32; });
    const r = boat.rally || boat.rampTip;
    this.moveSquad(sq, r.x, r.y);
    this.audio?.radio('move', sq.cx, sq.cy, sq.faction);
    this.bus.emit('unit:landed', sq);
  }

  /** Limpa a cena (unidades, barcos, efeitos e motores). */
  clearScene() {
    this.select([]);
    for (const v of this.vehicles) this.audio?.engineStop(v.id);
    for (const b of this.boats) this.audio?.engineStop(b.id);
    this.vehicles.length = 0;
    this.boats.length = 0;
    this.squads.length = 0;
    this.soldiers.length = 0;
    this.lastHit = null;
    this.fx?.clear();
    this.air?.clear();
    this.command?.clear();
  }

  /** Cena de teste: 2 esquadrões + 1 blindado de cada lado da praça central. */
  spawnScene() {
    this.clearScene();
    this.scene = 'test';
    this.spawn('riflemen', 1012, 765, 0);
    this.spawn('hmg30', 1022, 850, 0, true);
    this.spawn('grenadiers', 1392, 772, Math.PI);
    this.spawn('mg42', 1392, 850, Math.PI, true);
    this.spawnVehicle('sherman', 905, 805, 0);
    this.spawnVehicle('panzer4', 1500, 805, Math.PI);
    this._rebuildGrid();
  }

  /** Equipes antitanque (Bazuca / Panzerschreck) entram pelas laterais do vilarejo. */
  spawnReinforcements() {
    const a = this.spawn('bazooka', 905, 730, 0);
    const b = this.spawn('pschreck', 1500, 730, Math.PI);
    this._rebuildGrid();
    return [a, b];
  }

  // ----------------------------------------------------------- simulação
  update(dt) {
    this.time += dt;
    this._rebuildGrid();
    for (const b of this.boats) b.update(dt);
    for (let i = this.boats.length - 1; i >= 0; i--) {
      if (this.boats[i].gone) { this.audio?.engineStop(this.boats[i].id); this.boats.splice(i, 1); }
    }
    for (const sq of this.squads) sq.update(dt);
    for (const v of this.vehicles) v.update(dt);
    this._vehiclePush(dt);
    this.air.update(dt);
    this.command.update(dt);
    // remove esquadrões eliminados (os corpos continuam em `soldiers`)
    let gone = false;
    for (let i = this.squads.length - 1; i >= 0; i--) {
      if (!this.squads[i].alive) { this.squads.splice(i, 1); gone = true; }
    }
    if ((gone || this.vehicles.length) && this.selected.some((s) => !s.alive)) this.select(this.selected);
    this.fx.update(dt, this.map.atmo.wind);
    // corpos: depois de caírem, são carimbados no terreno pré-renderizado
    let stamped = 0;
    for (const s of this.soldiers) {
      if (s.alive || s.stamped || s.deadT < CORPSE_STAMP || stamped > 0) continue;
      const A = this.atlas[s.faction][s.kit];
      this.map.stampDecal(s.x, s.y, 12 * UNIT_SCALE, A.dead.l[0], s.a);
      s.stamped = true;
      stamped++;
    }
    if (stamped) this.soldiers = this.soldiers.filter((s) => !s.stamped);
  }

  /** Mantém o relógio do áudio alinhado com a simulação; motores dos blindados a ~10 Hz. */
  frame() {
    const a = this.audio;
    if (!a) return;
    a.sync(this.time);
    if (this.time - this._engT < 0.1) return;
    this._engT = this.time;
    for (const v of this.vehicles) if (v.alive) a.engine(v.id, v.x, v.y, v.rpm, Math.abs(v.v) / v.def.speed, v.def.engine);
    for (const b of this.boats) if (b.state !== 'wait') a.engine(b.id, b.x, b.y, b.rpm, Math.abs(b.v) / b.vmax, 2);
    this.air.sound(a, this.e.camera);
    a.surf(this.map.surf.level);
  }

  // ------------------------------------------------------------ camadas
  renderBoats(ctx) { this.boatView.render(ctx); }
  renderUnder(ctx) { this.tankView.renderUnder(ctx); this.view.renderUnder(ctx); this.air.renderShadows(ctx); }
  renderAir(ctx) { this.air.render(ctx); }
  renderUnits(ctx) { this.tankView.renderTanks(ctx); this.view.renderUnits(ctx); }
  renderFxLow(ctx) { this.fx.renderLow(ctx, this.time); }
  renderFxHigh(ctx) { this.fx.renderHigh(ctx); }
  renderHud(ctx) { this.view.renderHud(ctx); this.tankView.renderHud(ctx); }
}

export { FACTION, STATUS };
