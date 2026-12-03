/*
 * ai.js — comandante inimigo. Joga com as MESMAS ferramentas do jogador:
 * pede reforços e apoio aéreo pelo Command (units/command.js) e dá ordens
 * por units.orderMove / orderAttack — exatamente o que a ui.js faz ao toque.
 *
 * Decisões a cada ~1,2 s (com orçamento: só algumas unidades por ciclo):
 *  • Compras: equilibra fuzileiros/MG/AT; responde a blindados inimigos com
 *    AT e tanque; guarda mão de obra para o apoio aéreo nas dificuldades altas.
 *  • Apoio aéreo: mira aglomerações (≥ 2 esquadrões) ou um blindado inimigo.
 *  • Setores: unidades ociosas recebem um objetivo — defender setor ameaçado,
 *    tomar o setor neutro/inimigo mais próximo, ou reforçar a linha.
 *  • Modo "defend" (campanha): segura os setores e contra-ataca em ondas.
 */
import { FACTION } from './units/types.js';

const DIFF = {
  easy: { think: 2.2, income: 0.75, air: 0.35, aim: 160, wave: 140 },
  normal: { think: 1.4, income: 1.0, air: 0.7, aim: 90, wave: 100 },
  hard: { think: 0.9, income: 1.3, air: 1.0, aim: 45, wave: 70 },
};

export class AICommander {
  constructor(units, sectors, faction, { difficulty = 'normal', mode = 'skirmish' } = {}) {
    this.U = units;
    this.C = units.command;
    this.S = sectors;
    this.f = faction;
    this.enemy = 1 - faction;
    this.mode = mode;
    this.D = DIFF[difficulty] || DIFF.normal;
    this.t = 1.5;
    this.airT = 25 + Math.random() * 20;    // primeira passagem aérea não vem cedo
    this.waveT = this.D.wave;
    this.orders = new Map();                // unidade → { sector, t }
    this.enabled = true;
  }

  get incomeMul() { return this.D.income; }

  _mine() {
    const out = [];
    for (const s of this.U.squads) if (s.alive && s.faction === this.f && !s.boat) out.push(s);
    for (const v of this.U.vehicles) if (v.alive && v.faction === this.f) out.push(v);
    return out;
  }

  update(dt) {
    if (!this.enabled) return;
    this.airT -= dt;
    this.waveT -= dt;
    for (const o of this.orders.values()) o.t += dt;
    if ((this.t -= dt) > 0) return;
    this.t = this.D.think * (0.8 + Math.random() * 0.4);
    this._buy();
    this._air();
    this._command();
  }

  // ------------------------------------------------------------ compras
  _buy() {
    const C = this.C, f = this.f, U = this.U;
    const list = C.list(f);
    const byKind = (k) => list.find((d) => d.icon === k);
    let tanksEnemy = 0, tanksMine = 0;
    for (const v of U.vehicles) if (v.alive) { if (v.faction === f) tanksMine++; else tanksEnemy++; }
    const count = { rifle: 0, mg: 0, at: 0 };
    for (const s of U.squads) if (s.alive && s.faction === f) count[s.def.icon] = (count[s.def.icon] || 0) + 1;
    // reserva para o avião nas dificuldades altas
    const air = byKind('plane'), keep = this.D.air >= 0.7 && this.airT < 10 ? air.cost : 0;
    let want = null;
    if (tanksEnemy > count.at) want = byKind('at');
    else if (C.res[f] > 520 + keep && tanksMine < 1 + (tanksEnemy > 0 ? 1 : 0)) want = byKind('tank');
    else if (count.mg < Math.max(1, count.rifle / 2.5)) want = byKind('mg');
    else if (count.at < 1) want = byKind('at');
    else want = byKind('rifle');
    if (!want || C.res[f] - keep < want.cost) return;
    C.request(f, want.id);
  }

  // ------------------------------------------------------------ apoio aéreo
  _air() {
    const C = this.C, f = this.f, air = C.list(f).find((d) => d.kind === 'air');
    if (!air || this.airT > 0 || C.can(f, air.id)) return;
    if (Math.random() > this.D.air) { this.airT = 15; return; }
    // alvo: blindado inimigo, ou esquadrão com mais vizinhos inimigos por perto
    let best = null, score = 1.5;
    for (const v of this.U.vehicles) if (v.alive && v.faction === this.enemy) { best = { x: v.x, y: v.y }; score = 3; break; }
    if (!best) {
      const foes = this.U.squads.filter((s) => s.alive && s.faction === this.enemy && !s.boat);
      for (const a of foes) {
        let n = 0;
        for (const b of foes) if (Math.hypot(a.cx - b.cx, a.cy - b.cy) < 150) n++;
        // não bombardeia em cima das próprias tropas
        let near = false;
        for (const m of this.U.squads) if (m.alive && m.faction === f && Math.hypot(m.cx - a.cx, m.cy - a.cy) < 110) { near = true; break; }
        if (!near && n > score) { score = n; best = { x: a.cx, y: a.cy }; }
      }
    }
    if (!best) { this.airT = 8; return; }
    const err = this.D.aim;
    const tx = best.x + (Math.random() - 0.5) * err, ty = best.y + (Math.random() - 0.5) * err;
    if (C.request(f, air.id, { x: tx, y: ty })) this.airT = 55 + Math.random() * 30;
  }

  // ------------------------------------------------------------ ordens
  _objective(u) {
    const S = this.S, f = this.f, x = u.cx, y = u.cy;
    if (!S || !S.list.length) {
      // sem setores: avança contra o inimigo mais próximo
      let best = null, bd = Infinity;
      for (const s of this.U.squads) {
        if (!s.alive || s.faction !== this.enemy || s.boat) continue;
        const d = (s.cx - x) ** 2 + (s.cy - y) ** 2;
        if (d < bd) { bd = d; best = s; }
      }
      return best ? { x: best.cx, y: best.cy, sector: null } : null;
    }
    // ameaçado: setor meu com inimigos dentro → defender (mais perto primeiro)
    let threat = null, td = Infinity;
    for (const s of S.list) {
      if (s.owner !== f || !s.who[this.enemy]) continue;
      const d = (s.x - x) ** 2 + (s.y - y) ** 2;
      if (d < td) { td = d; threat = s; }
    }
    if (threat && Math.random() < 0.7) return { x: threat.x, y: threat.y, sector: threat };
    if (this.mode === 'defend' && this.waveT > 0) {
      // segura o setor próprio mais próximo (ou o designado)
      const home = S.nearest(x, y, (s) => s.owner === f) || S.nearest(x, y);
      return home ? { x: home.x, y: home.y, sector: home } : null;
    }
    // tomar: setor não-meu mais próximo, preferindo os que ninguém está indo tomar
    let best = null, bs = Infinity;
    for (const s of S.list) {
      if (s.owner === f && Math.abs(s.cap) >= 0.99) continue;
      let claimed = 0;
      for (const o of this.orders.values()) if (o.sector === s) claimed++;
      const d = Math.hypot(s.x - x, s.y - y) + claimed * 260 + (s.owner === this.enemy ? 120 : 0);
      if (d < bs) { bs = d; best = s; }
    }
    if (best) return { x: best.x, y: best.y, sector: best };
    const any = S.nearest(x, y, (s) => s.owner === this.enemy);
    return any ? { x: any.x, y: any.y, sector: any } : null;
  }

  _command() {
    const mine = this._mine();
    if (this.mode === 'defend' && this.waveT <= 0) {
      // contra-ataque: metade das tropas parte para o setor inimigo mais próximo
      this.waveT = this.D.wave * (0.9 + Math.random() * 0.4);
      let k = 0;
      for (const u of mine) {
        if (k++ % 2) continue;
        const tgt = this.S.nearest(u.cx, u.cy, (s) => s.owner === this.enemy);
        if (tgt) this._send(u, { x: tgt.x, y: tgt.y, sector: tgt });
      }
    }
    let budget = 4;
    for (const u of mine) {
      if (budget <= 0) break;
      const o = this.orders.get(u);
      const idle = u.isVehicle ? u.arrived && !u.forced : u.settled && !u.forced;
      const done = o && o.sector && o.sector.owner === this.f && Math.abs(o.sector.cap) >= 0.99 && !o.sector.who[this.enemy];
      const stale = o && o.t > 70;
      if (o && !done && !stale && !(idle && o.t > 14)) continue;
      if (o && idle && !done && !stale && o.sector && Math.hypot(u.cx - o.sector.x, u.cy - o.sector.y) < o.sector.r) continue; // está no setor: segura
      const obj = this._objective(u);
      if (!obj) continue;
      this._send(u, obj);
      budget--;
    }
    for (const u of this.orders.keys()) if (!u.alive) this.orders.delete(u);
  }

  _send(u, obj) {
    const r = obj.sector ? obj.sector.r * 0.55 : 40;
    const a = Math.random() * Math.PI * 2, d = Math.random() * r;
    this.U.orderMove([u], obj.x + Math.cos(a) * d, obj.y + Math.sin(a) * d);
    this.orders.set(u, { sector: obj.sector, t: 0 });
  }
}

export { FACTION };
