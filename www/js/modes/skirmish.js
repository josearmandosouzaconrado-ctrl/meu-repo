/*
 * modes/skirmish.js — ESCARAMUÇA: partida livre contra a IA (ai.js).
 *
 * Cada lado começa com um setor-base, 4 esquadrões e 300 de mão de obra.
 * Setores dão +MP/s e Pontos de Vitória: quem controla mais setores drena os
 * pontos do adversário (300 cada). Zerou = derrota. Reforços e apoio aéreo
 * pelo painel (ui/callin.js) — a IA usa o mesmo Command.
 * Mapas: o vilarejo da Normandia (Aliados vêm da praia, ao sul) e Carentan
 * (Aliados pela estrada elevada ao norte, Eixo pela ferrovia ao sul).
 */
import { FACTION, FACTION_NAMES } from '../units/types.js';
import { AICommander } from '../ai.js';
import { vibrate } from '../settings.js';

const PI = Math.PI;
const VP_START = 300;
const VP_DRAIN = 0.55;  // pontos/s por setor de vantagem

export const SKIRMISH_MAPS = {
  normandy: {
    name: 'Vilarejo · Normandia',
    sectors: [
      { id: 'A', name: 'Saída da praia', x: 1172, y: 1470, owner: 0 },
      { id: 'B', name: 'Pomar', x: 450, y: 1300 },
      { id: 'C', name: 'Igreja', x: 705, y: 990 },
      { id: 'D', name: 'Praça', x: 1200, y: 800 },
      { id: 'E', name: 'Trincheira', x: 2120, y: 1150 },
      { id: 'F', name: 'Fazenda', x: 1960, y: 420 },
      { id: 'G', name: 'Estrada norte', x: 1207, y: 220, owner: 1 },
    ],
    entries: [
      [{ x: 1168, y: 1700, a: -PI / 2 }, { x: 1560, y: 1590, a: -PI / 2 }],
      [{ x: 1212, y: 24, a: PI / 2 }, { x: 640, y: 24, a: PI / 2 }],
    ],
    start: [{ x: 1172, y: 1520, a: -PI / 2 }, { x: 1207, y: 180, a: PI / 2 }],
  },
  carentan: {
    name: 'Carentan',
    sectors: [
      { id: 'A', name: 'Posto avançado', x: 1178, y: 170, owner: 0 },
      { id: 'B', name: 'Fazenda oeste', x: 560, y: 250 },
      { id: 'C', name: 'Ponte do Douve', x: 1204, y: 700 },
      { id: 'D', name: 'Eclusa do canal', x: 1208, y: 1020 },
      { id: 'E', name: 'Praça', x: 1215, y: 1560 },
      { id: 'F', name: 'Igreja', x: 1470, y: 1460 },
      { id: 'G', name: 'Pomar oeste', x: 420, y: 1720 },
      { id: 'H', name: 'Estação', x: 1500, y: 2010, owner: 1 },
    ],
    entries: [
      [{ x: 1178, y: 24, a: PI / 2 }, { x: 1760, y: 24, a: PI / 2 }],
      [{ x: 1232, y: 2380, a: -PI / 2 }, { x: 640, y: 2380, a: -PI / 2 }],
    ],
    start: [{ x: 1178, y: 210, a: PI / 2 }, { x: 1300, y: 2050, a: -PI / 2 }],
  },
};

const STARTING = [['riflemen', 'riflemen', 'hmg30', 'bazooka'], ['grenadiers', 'grenadiers', 'mg42', 'pschreck']];
const $ = (id) => document.getElementById(id);

/** Ponto de reunião: setor próprio mais avançado em direção à base inimiga. */
export function frontRally(sectors, f, enemyHome) {
  let best = null, bd = Infinity;
  for (const s of sectors.list) {
    if (s.owner !== f) continue;
    const d = Math.hypot(s.x - enemyHome.x, s.y - enemyHome.y);
    if (d < bd) { bd = d; best = s; }
  }
  if (!best) return null;
  const a = Math.random() * PI * 2, r = Math.random() * best.r * 0.5;
  return { x: best.x + Math.cos(a) * r, y: best.y + Math.sin(a) * r };
}

export class Skirmish {
  constructor(game) {
    this.g = game;            // { engine, map, units, audio, ui, sectors }
    this.kind = 'skirmish';
    this.opts = null;
    this.ai = null;
    this.vp = [VP_START, VP_START];
    this.over = false;
    this.t = 0;
    this._buildHud();
  }

  _buildHud() {
    if ($('score')) { this.el = $('score'); } else {
      const el = (this.el = document.createElement('div'));
      el.id = 'score';
      el.hidden = true;
      el.innerHTML = '<div class="side al"><b>ALIADOS</b><i><u></u></i><span></span></div><div class="flags"></div><div class="side ax"><b>EIXO</b><i><u></u></i><span></span></div>';
      $('hud').appendChild(el);
    }
    this.barA = this.el.querySelector('.al u'); this.barX = this.el.querySelector('.ax u');
    this.txtA = this.el.querySelector('.al span'); this.txtX = this.el.querySelector('.ax span');
    this.flagsEl = this.el.querySelector('.flags');
  }

  /** opts: { map: 'normandy'|'carentan', side: 0|1, difficulty } (o mapa já está carregado). */
  start(opts) {
    this.opts = opts;
    const { units: U, sectors: S, engine } = this.g, M = SKIRMISH_MAPS[opts.map];
    const me = opts.side, foe = 1 - me;
    U.clearScene();
    U.scene = 'skirmish';
    U.setPlayer(me);
    S.setup(M.sectors);
    this.over = false;
    this.t = 0;
    this.vp = [VP_START, VP_START];
    this.ai = new AICommander(U, S, foe, { difficulty: opts.difficulty, mode: 'skirmish' });
    const homes = [M.start[0], M.start[1]];
    const ai = this.ai;
    U.command.setup({
      res: [300, 300],
      cap: [14, 14],
      entries: M.entries,
      rally: [(f) => frontRally(S, f, homes[1 - f]), (f) => frontRally(S, f, homes[1 - f])],
      income: (f) => (3 + 1.1 * S.owned(f)) * (f === foe ? ai.incomeMul : 1),
      active: [true, true],
    });
    // tropas iniciais em leque na base de cada lado
    for (const f of [0, 1]) {
      const h = homes[f];
      STARTING[f].forEach((key, k) => {
        const off = (k - 1.5) * 70, px = -Math.sin(h.a), py = Math.cos(h.a);
        U.spawn(key, h.x + px * off, h.y + py * off, h.a, key === 'hmg30' || key === 'mg42');
      });
    }
    U._rebuildGrid();
    const h = homes[me], cam = engine.camera;
    cam.moveTo(h.x + Math.cos(h.a) * 120, h.y + Math.sin(h.a) * 120, false);
    cam.zoom = cam.tz = 1.1;
    this.flagsEl.textContent = '';
    this.flagEls = S.list.map((s) => {
      const f = document.createElement('span');
      f.textContent = s.id;
      this.flagsEl.appendChild(f);
      return f;
    });
    this.el.hidden = false;
    $('objective').hidden = true;
    $('hint')?.classList.add('hide');   // o placar ocupa o topo
    this._hideResult();
    this.g.ui.callin?.toggle(true);
    this._banner(`ESCARAMUÇA · ${M.name.toUpperCase()}`, `Você comanda: ${FACTION_NAMES[me]} · dificuldade ${({ easy: 'fácil', normal: 'normal', hard: 'difícil' })[opts.difficulty] || 'normal'}`);
  }

  restart() { this.g.onRestartSkirmish?.(this.opts); }

  stop() {
    this.el.hidden = true;
    this._hideResult();
    this.g.sectors.clear();
    this.ai = null;
  }

  _banner(title, sub) {
    const el = $('banner');
    el.innerHTML = '';
    const a = document.createElement('b'), b = document.createElement('span');
    a.textContent = title; b.textContent = sub;
    el.append(a, b);
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  }

  update(dt) {
    if (!this.opts) return;
    this.t += dt;
    const S = this.g.sectors;
    if (!this.over) {
      this.ai?.update(dt);
      const diff = S.owned(0) - S.owned(1);
      const k = Math.abs(diff) === S.list.length ? 2 : 1; // dominação total drena em dobro
      if (diff > 0) this.vp[1] = Math.max(0, this.vp[1] - diff * VP_DRAIN * k * dt);
      else if (diff < 0) this.vp[0] = Math.max(0, this.vp[0] + diff * VP_DRAIN * k * dt);
      if (this.vp[0] <= 0 || this.vp[1] <= 0) this._end(this.vp[this.opts.side] > 0);
    }
    if ((this._hudT = (this._hudT || 0) - dt) <= 0) {
      this._hudT = 0.2;
      this.barA.style.width = (this.vp[0] / VP_START) * 100 + '%';
      this.barX.style.width = (this.vp[1] / VP_START) * 100 + '%';
      this.txtA.textContent = String(Math.ceil(this.vp[0]));
      this.txtX.textContent = String(Math.ceil(this.vp[1]));
      S.list.forEach((s, i) => {
        const f = this.flagEls[i];
        const cls = (s.owner === 0 ? 'al' : s.owner === 1 ? 'ax' : '') + (s.contested ? ' ct' : '');
        if (f.className !== cls) f.className = cls;
      });
    }
  }

  _end(win) {
    this.over = true;
    if (this.ai) this.ai.enabled = false;
    const U = this.g.units;
    vibrate(win ? [30, 60, 30, 60, 30] : [80, 60, 80]);
    U.audio?.radio(win ? 'select' : 'error', this.g.engine.camera.x, this.g.engine.camera.y, U.player);
    const spentMe = Math.round(U.command.spent[this.opts.side]), spentAi = Math.round(U.command.spent[1 - this.opts.side]);
    const min = Math.floor(this.t / 60), sec = Math.floor(this.t % 60).toString().padStart(2, '0');
    this.g.showResult?.({
      title: win ? 'VITÓRIA' : 'DERROTA',
      sub: win ? 'O inimigo perdeu todos os pontos de vitória.' : 'Seus pontos de vitória acabaram.',
      stats: `Duração ${min}:${sec} · Mão de obra gasta: você ${spentMe} · inimigo ${spentAi}`,
      win,
      retry: 'REVANCHE',
    });
  }

  _hideResult() { this.g.hideResult?.(); }

  render() { /* setores são desenhados por modes/sectors.js */ }
}

export { FACTION };
