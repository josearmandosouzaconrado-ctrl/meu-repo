/*
 * units.js — ponto de entrada do sistema de infantaria (Aliados × Eixo).
 *
 * UnitManager reúne a simulação (units/squad.js), as posições de cobertura
 * (units/slots.js), os efeitos (units/fx.js) e a renderização (units/draw.js).
 * Mantém uma grade espacial uniforme reconstruída a cada passo: seleção,
 * separação, busca de alvos, dano de explosões e copas translúcidas consultam
 * só as células vizinhas — nunca O(n²) sobre todas as unidades.
 *
 * Interface de ordens (usada pela ui.js e, no futuro, pela ai.js do mesmo jeito):
 *   select(squads) · orderMove(squads, x, y) · orderAttack(squads, alvo)
 *   orderAbility(squad, x, y) · previewSlots(squads, x, y)
 */
import { nextFrame } from './engine.js';
import { FACTION, SQUADS, STATUS, COVER_HIT } from './units/types.js';
import { buildSoldierAtlas, buildFxSprites, UNIT_SCALE } from './units/sprites.js';
import { FxSystem } from './units/fx.js';
import { Squad } from './units/squad.js';
import { coverSlots, assignSlots } from './units/slots.js';
import { UnitRenderer } from './units/draw.js';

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
    this._hitSq = new Map();
    map.canopyFade = (x, y, r) => this.anyNear(x, y, r);
  }

  async init(progress = () => {}) {
    this.atlas = await buildSoldierAtlas(progress, nextFrame);
    this.fxSpr = buildFxSprites();
    this.fx = new FxSystem(this.e, this.map, this.fxSpr, this.audio);
    this.fx.onExplode = (x, y, r, dmg, supp, src) => this._blast(x, y, r, dmg, supp, src);
    this.view = new UnitRenderer(this);
  }

  // ------------------------------------------------------------ grade
  _rebuildGrid() {
    this.head.fill(-1);
    const live = this.live;
    live.length = 0;
    for (const s of this.soldiers) {
      if (!s.alive || live.length >= MAX_SOLDIERS) continue;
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
    if (sq && sq.alive) {
      let best = null, bd = r2;
      for (const t of sq.members) {
        if (!t.alive) continue;
        const d2 = (t.x - s.x) ** 2 + (t.y - s.y) ** 2;
        if (d2 < bd && this._los(s, t)) { bd = d2; best = t; }
      }
      if (best) return best;
    }
    return this.nearestEnemy(s.x, s.y, range, s.faction, s);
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
    this.selected = list.filter((s) => s.alive && s.faction === this.player);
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

  squadsInRect(x0, y0, x1, y1, faction) {
    const out = new Set();
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, r = Math.hypot(x1 - x0, y1 - y0) / 2 + 1;
    this._scan(cx, cy, r, (t) => {
      if (t.faction === faction && t.x >= x0 && t.x <= x1 && t.y >= y0 && t.y <= y1) out.add(t.squad);
      return false;
    });
    return [...out];
  }

  /** Calcula as posições de cobertura de vários esquadrões para um ponto (sem aplicar). */
  _plan(squads, x, y) {
    const live = squads.filter((s) => s.alive);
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

  orderMove(squads, x, y) {
    const plans = this._plan(squads, x, y);
    for (const p of plans) {
      p.sq.forced = null;
      p.sq.applyMove(assignSlots(p.sq.members, p.slots), p.heading);
    }
    this.bus.emit('unit:order', { kind: 'move', squads, x, y });
    return plans;
  }

  previewSlots(squads, x, y) {
    const out = [];
    for (const p of this._plan(squads, x, y)) {
      const asg = assignSlots(p.sq.members, p.slots);
      for (const [m, s] of asg) out.push({ x: s.x, y: s.y, v: s.v, kit: m.kit, faction: m.faction, a: p.heading });
    }
    return out;
  }

  orderAttack(squads, target) {
    for (const sq of squads) {
      if (!sq.alive) continue;
      sq.forced = target; sq.target = target; sq.chaseT = 0;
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

  /** Cena de teste: 2 esquadrões de cada lado da praça central. */
  spawnScene() {
    this.select([]);
    this.squads.length = 0;
    this.soldiers.length = 0;
    this.fx?.clear();
    this.spawn('riflemen', 1012, 765, 0);
    this.spawn('hmg30', 1022, 850, 0, true);
    this.spawn('grenadiers', 1392, 772, Math.PI);
    this.spawn('mg42', 1392, 850, Math.PI, true);
    this._rebuildGrid();
  }

  /** Equipes antitanque (Bazuca / Panzerschreck) entram pelas laterais do vilarejo. */
  spawnReinforcements() {
    const a = this.spawn('bazooka', 880, 800, 0);
    const b = this.spawn('pschreck', 1520, 800, Math.PI);
    this._rebuildGrid();
    return [a, b];
  }

  // ----------------------------------------------------------- simulação
  update(dt) {
    this.time += dt;
    this._rebuildGrid();
    for (const sq of this.squads) sq.update(dt);
    // remove esquadrões eliminados (os corpos continuam em `soldiers`)
    let gone = false;
    for (let i = this.squads.length - 1; i >= 0; i--) {
      if (!this.squads[i].alive) { this.squads.splice(i, 1); gone = true; }
    }
    if (gone && this.selected.some((s) => !s.alive)) this.select(this.selected);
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

  /** Mantém o relógio do áudio alinhado com o tempo da simulação. */
  frame() { this.audio?.sync(this.time); }

  // ------------------------------------------------------------ camadas
  renderUnder(ctx) { this.view.renderUnder(ctx); }
  renderUnits(ctx) { this.view.renderUnits(ctx); }
  renderFxLow(ctx) { this.fx.renderLow(ctx, this.time); }
  renderFxHigh(ctx) { this.fx.renderHigh(ctx); }
  renderHud(ctx) { this.view.renderHud(ctx); }
}

export { FACTION, STATUS };
