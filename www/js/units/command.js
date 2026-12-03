/*
 * units/command.js — comando de cada facção: Mão de obra (recurso), limite de
 * tropas, cartas de reforço com custo/recarga/tempo de chegada e o apoio aéreo.
 *
 * É a MESMA interface para o jogador (ui/callin.js) e para a IA (ai.js):
 *   can(f, id) · request(f, id, alvo?) · eta(f, id) · pop(f) · res[f]
 * Os reforços entram pelas bordas do mapa (pontos de entrada definidos pelo
 * modo de jogo) e marcham até o ponto de reunião; o capítulo do desembarque
 * troca a entrega por LCVPs (hook `deliver`). O apoio aéreo chama
 * units.air.strike() no alvo tocado.
 */
import { FACTION, SQUADS, VEHICLES } from './types.js';

/** Cartas de reforço por facção. cd = recarga (s), eta = tempo até chegar (s), pop = peso no limite. */
export const CALLINS = [
  [
    { id: 'riflemen', kind: 'squad', unit: 'riflemen', cost: 100, cd: 6, eta: 3, pop: 1, icon: 'rifle' },
    { id: 'hmg30', kind: 'squad', unit: 'hmg30', cost: 140, cd: 10, eta: 3.5, pop: 1, icon: 'mg' },
    { id: 'bazooka', kind: 'squad', unit: 'bazooka', cost: 160, cd: 12, eta: 3.5, pop: 1, icon: 'at' },
    { id: 'sherman', kind: 'vehicle', unit: 'sherman', cost: 380, cd: 50, eta: 7, pop: 2, icon: 'tank' },
    { id: 'p47', kind: 'air', plane: 'p47', name: 'P-47 Thunderbolt', short: 'Caça P-47', cost: 250, cd: 70, eta: 4, pop: 0, icon: 'plane' },
  ],
  [
    { id: 'grenadiers', kind: 'squad', unit: 'grenadiers', cost: 100, cd: 6, eta: 3, pop: 1, icon: 'rifle' },
    { id: 'mg42', kind: 'squad', unit: 'mg42', cost: 140, cd: 10, eta: 3.5, pop: 1, icon: 'mg' },
    { id: 'pschreck', kind: 'squad', unit: 'pschreck', cost: 160, cd: 12, eta: 3.5, pop: 1, icon: 'at' },
    { id: 'panzer4', kind: 'vehicle', unit: 'panzer4', cost: 400, cd: 55, eta: 7, pop: 2, icon: 'tank' },
    { id: 'fw190', kind: 'air', plane: 'fw190', name: 'Fw 190 F-8', short: 'Caça Fw190', cost: 250, cd: 70, eta: 4, pop: 0, icon: 'plane' },
  ],
];
for (const list of CALLINS) {
  for (const c of list) {
    if (c.kind === 'squad') c.name = SQUADS[c.unit].name;
    if (c.kind === 'vehicle') c.name = VEHICLES[c.unit].name;
  }
}

const MAX_QUEUE = 12;

export class Command {
  constructor(units) {
    this.units = units;
    this.bus = units.bus;
    this.res = [0, 0];            // Mão de obra
    this.cap = [14, 14];          // limite de tropas
    this.cd = [new Map(), new Map()];
    this.locked = [new Map(), new Map()]; // id → motivo (ex.: "após a cabeça de praia")
    this.entries = [[], []];      // pontos de entrada {x, y, a}
    this.rally = [null, null];    // (f) => {x, y} ponto de reunião
    this.incomeFn = null;         // (f) => MP/s
    this.deliver = null;          // (f, def, rally) => true se o modo entregou (ex.: LCVP)
    this.active = [false, false]; // facções com o painel de reforços ligado
    this.queue = Array.from({ length: MAX_QUEUE }, () => ({ live: false, t: 0, f: 0, def: null }));
    this.spent = [0, 0];
  }

  /** Configura a partida/capítulo. */
  setup({ res = [300, 300], cap = [14, 14], entries, rally, income, deliver = null, active = [true, true] }) {
    this.res = res.slice();
    this.cap = cap.slice();
    this.entries = entries;
    this.rally = rally || [null, null];
    this.incomeFn = income || (() => 4);
    this.deliver = deliver;
    this.active = active.slice();
    this.spent = [0, 0];
    for (const m of this.cd) m.clear();
    for (const m of this.locked) m.clear();
    for (const q of this.queue) q.live = false;
  }

  list(f) { return CALLINS[f]; }
  def(f, id) { return CALLINS[f].find((c) => c.id === id) || null; }
  income(f) { return this.active[f] ? this.incomeFn(f) : 0; }
  lock(f, id, why) { if (why) this.locked[f].set(id, why); else this.locked[f].delete(id); }
  cooldown(f, id) { return this.cd[f].get(id) || 0; }

  /** Tropas em campo (esquadrões vivos + blindados ×2) + reforços a caminho. */
  pop(f) {
    let n = 0;
    for (const s of this.units.squads) if (s.alive && s.faction === f) n++;
    for (const v of this.units.vehicles) if (v.alive && v.faction === f) n += 2;
    for (const q of this.queue) if (q.live && q.f === f) n += q.def.pop;
    return n;
  }

  /** Pode pedir? → '' (sim) ou o motivo. */
  can(f, id) {
    const d = this.def(f, id);
    if (!d || !this.active[f]) return 'indisponível';
    const lk = this.locked[f].get(id);
    if (lk) return lk;
    if (this.cooldown(f, id) > 0) return 'recarregando';
    if (this.res[f] < d.cost) return 'mão de obra insuficiente';
    if (d.pop && this.pop(f) + d.pop > this.cap[f]) return 'limite de tropas';
    if (d.kind === 'air' && this.units.air.busy(f)) return 'aviões no ar';
    return '';
  }

  /** Pede reforço/apoio. `target` {x, y} é obrigatório para o apoio aéreo. */
  request(f, id, target = null) {
    const d = this.def(f, id);
    if (!d || this.can(f, id)) return false;
    if (d.kind === 'air') {
      if (!target) return false;
      const e = this._entry(f);
      if (!this.units.air.strike(f, d.plane, target.x, target.y, e.x, e.y)) return false;
    } else {
      const q = this.queue.find((k) => !k.live);
      if (!q) return false;
      q.live = true; q.t = d.eta; q.f = f; q.def = d;
    }
    this.res[f] -= d.cost;
    this.spent[f] += d.cost;
    this.cd[f].set(id, d.cd);
    this.bus.emit('callin:request', { faction: f, def: d, target });
    return true;
  }

  /** Quanto falta para o próximo reforço daquele tipo chegar (s), ou 0. */
  eta(f, id) {
    let m = 0;
    for (const q of this.queue) if (q.live && q.f === f && q.def.id === id) m = Math.max(m, q.t);
    return m;
  }

  _entry(f) {
    const list = this.entries[f];
    if (!list || !list.length) return { x: this.units.map.W / 2, y: f === FACTION.ALLIES ? this.units.map.H - 20 : 20, a: 0 };
    return list[(Math.random() * list.length) | 0];
  }

  _rallyOf(f, e) {
    const r = this.rally[f] && this.rally[f](f);
    return r || { x: e.x + Math.cos(e.a) * 220, y: e.y + Math.sin(e.a) * 220 };
  }

  update(dt) {
    for (const f of [0, 1]) {
      if (this.active[f]) this.res[f] = Math.min(9999, this.res[f] + this.income(f) * dt);
      for (const [k, v] of this.cd[f]) {
        if (v - dt <= 0) this.cd[f].delete(k); else this.cd[f].set(k, v - dt);
      }
    }
    for (const q of this.queue) {
      if (!q.live || (q.t -= dt) > 0) continue;
      q.live = false;
      this._arrive(q.f, q.def);
    }
  }

  _arrive(f, d) {
    const U = this.units, e = this._entry(f), r = this._rallyOf(f, e);
    let unit = null;
    if (this.deliver && this.deliver(f, d, r)) {
      unit = null;
    } else if (d.kind === 'squad') {
      unit = U.spawn(d.unit, e.x, e.y, e.a);
      U.moveSquad(unit, r.x, r.y);
    } else {
      unit = U.spawnVehicle(d.unit, e.x, e.y, e.a);
      U.orderMove([unit], r.x, r.y);
    }
    U._rebuildGrid();
    this.bus.emit('callin:arrive', { faction: f, def: d, unit });
    if (f === U.player) U.audio?.radio('move', e.x, e.y, f);
  }

  clear() {
    for (const q of this.queue) q.live = false;
  }
}
