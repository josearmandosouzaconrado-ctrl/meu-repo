/*
 * campaign.js — roteiro da campanha (história): capítulos, objetivos e eventos.
 * Não é a IA inimiga (ai.js, futura): só monta cenas, agenda o bombardeio e
 * acompanha os objetivos. Fala com os outros módulos pelas mesmas interfaces
 * públicas que a interface usa (units.spawn*, fx.explode, audio.*, camera).
 *
 * Capítulo 1 — "Desembarque": 4 LCVPs trazem a primeira onda (Fuzileiros ×2,
 * MG M1919, Bazuca). Enquanto os barcos chegam, a artilharia naval castiga a
 * crista das dunas (supressão nos defensores = desembarque seguro) e a
 * artilharia alemã levanta colunas d'água perto dos barcos. Objetivos:
 *   1. aguardar o desembarque → 2. tomar a crista das dunas (MG42 + Grenadiers)
 *   → 3. avançar pela saída da praia até a orla do vilarejo → capítulo 2.
 *   Reforços pelo painel (ui/callin.js): a infantaria chega em novas LCVPs;
 *   o Sherman só depois de a praia estar limpa; o P-47 pode metralhar as dunas.
 * Capítulo 2 — "Carentan" (12 de junho de 1944): a estrada elevada sobre os
 *   pântanos alagados, as pontes do Douve e do canal, e a cidade. A IA (ai.js)
 *   defende os setores, pede reforços pela ferrovia e contra-ataca; no fim,
 *   um contra-ataque blindado tenta retomar a praça.
 * Progresso salvo em localStorage (Continuar jogo no menu principal).
 */
import { FACTION } from './units/types.js';
import { duneY, COAST } from './map/coast.js';
import { makeCanvas, TAU, clamp } from './engine.js';
import { vibrate } from './settings.js';
import { AICommander } from './ai.js';
import { frontRally } from './modes/skirmish.js';

const PI = Math.PI;
/** Capítulo → mapa necessário. */
export const CHAPTER_MAP = { landing: 'normandy', carentan: 'carentan' };
export const CHAPTER_NAMES = { landing: 'Cap. 1 · Desembarque', carentan: 'Cap. 2 · Carentan', done: 'Campanha concluída · Carentan' };
const CARENTAN_SECTORS = [
  { id: 'A', name: 'Posto avançado', x: 1178, y: 170, owner: 0 },
  { id: 'C', name: 'Ponte do Douve', x: 1204, y: 700, owner: 1 },
  { id: 'D', name: 'Eclusa do canal', x: 1208, y: 1020, owner: 1 },
  { id: 'E', name: 'Praça', x: 1215, y: 1560, owner: 1 },
  { id: 'F', name: 'Igreja', x: 1470, y: 1460, owner: 1 },
  { id: 'H', name: 'Estação', x: 1500, y: 2010, owner: 1 },
];
const HOLD_TIME = 90;

const SAVE_KEY = 'linha-de-frente.save';
const SHELLS = 12;

export function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (s && s.chapter === 'village') s.chapter = 'carentan'; // saves antigos: o vilarejo virou Carentan
    return s;
  } catch { return null; }
}
function writeSave(chapter) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ chapter, at: Date.now() })); } catch { /* modo privado */ }
}

function ringSprite() {
  const S = 128, c = makeCanvas(S, S), g = c.getContext('2d'), r = S / 2;
  g.translate(r, r);
  g.lineWidth = 5; g.strokeStyle = 'rgba(255,214,110,0.95)';
  g.beginPath(); g.arc(0, 0, r - 10, 0, TAU); g.stroke();
  g.lineWidth = 2; g.strokeStyle = 'rgba(255,240,200,0.6)';
  g.beginPath(); g.arc(0, 0, r - 22, 0, TAU); g.stroke();
  g.fillStyle = 'rgba(255,214,110,0.95)';
  for (let k = 0; k < 4; k++) {
    g.save(); g.rotate((k * TAU) / 4);
    g.beginPath(); g.moveTo(0, -r + 2); g.lineTo(-7, -r + 16); g.lineTo(7, -r + 16); g.closePath(); g.fill();
    g.restore();
  }
  return c;
}

export class Campaign {
  constructor(engine, map, units, audio, ui, sectors) {
    this.e = engine; this.map = map; this.units = units; this.audio = audio; this.ui = ui; this.sectors = sectors;
    this.kind = 'story';
    this.ai = null;
    this.onChapterEnd = null;      // (próximo capítulo) → main.js troca o mapa e chama start()
    this.showResult = null;
    this.holdT = 0;
    this.chapter = null;
    this.t = 0;
    this.step = 0;
    this.follow = false;
    this.target = null;            // marcador do objetivo atual {x, y}
    this.beach = [];               // defensores da praia
    this.shells = Array.from({ length: SHELLS }, () => ({ live: false, t: 0, x: 0, y: 0, dmg: 0, supp: 0, r: 0 }));
    this.navalT = 0; this.coastalT = 2;
    this.ring = ringSprite();
    this.objEl = document.getElementById('objective');
    this.banEl = document.getElementById('banner');
    this._objText = '';
    this._v = { x0: 0, y0: 0, x1: 0, y1: 0 };
    ui.campaign = this;
  }

  // ------------------------------------------------------------- cenas
  start(chapter) {
    this._run = (this._run || 0) + 1;     // invalida telas pendentes de uma partida anterior
    this.chapter = chapter;
    this.t = 0; this.step = 0; this.target = null; this.ai = null; this.over = false;
    for (const sh of this.shells) sh.live = false;
    this.sectors.clear();
    if (chapter === 'carentan') this._carentan();
    else this._landing();
    writeSave(chapter);
    this.ui.callin?.toggle(false);
  }

  restart() { this.onRestart ? this.onRestart(this.chapter || 'landing') : this.start(this.chapter || 'landing'); }

  stop() { this._run = (this._run || 0) + 1; this.sectors.clear(); this.target = null; this.ai = null; if (this.objEl) this.objEl.hidden = true; }

  _landing() {
    const U = this.units;
    U.clearScene();
    U.scene = 'landing';
    U.setPlayer(FACTION.ALLIES);
    // defensores da crista das dunas (MG42 nos ninhos de sacos de areia, Grenadiers nas trincheiras)
    const S = Math.PI / 2;
    this.beach = [
      U.spawn('mg42', 1046, duneY(1046) - 2, S, true),
      U.spawn('mg42', 1612, duneY(1612) - 2, S, true),
      U.spawn('grenadiers', 1478, duneY(1478) - 16, S),
      U.spawn('grenadiers', 915, duneY(915) - 16, S),
    ];
    // guarnição do vilarejo (fica ao norte, fora do objetivo)
    U.spawn('grenadiers', 1392, 772, Math.PI);
    U.spawn('mg42', 1392, 850, Math.PI, true);
    // primeira onda: 4 LCVPs (escalonadas), cada uma com o ponto de cobertura nos ouriços checos
    const wave = [['riflemen', 0.0], ['hmg30', 1.1], ['riflemen', 0.4], ['bazooka', 1.7]];
    COAST.LANES.forEach((x, i) => {
      const [key, delay] = wave[i];
      const b = U.spawnBoat(x, delay, { x: x + (i % 2 ? 14 : -14), y: 1962 });
      U.spawnEmbarked(key, b);
    });
    U._rebuildGrid();
    this._landingCommand();
    const cam = this.e.camera;
    cam.moveTo(1190, 2210, false); cam.zoom = cam.tz = 1.05;
    this.follow = true;
    this.navalT = 0.6; this.coastalT = 2.5;
    this._objective('Aguarde o desembarque: as LCVPs da 1ª onda estão chegando.');
    this._banner('CAPÍTULO 1 · DESEMBARQUE', 'Costa da Normandia · 6 de junho de 1944 · Hora H');
  }

  /** Painel de reforços no desembarque: infantaria chega de LCVP; Sherman só após a praia. */
  _landingCommand() {
    const U = this.units, C = U.command;
    let lane = 0;
    C.setup({
      res: [220, 0],
      cap: [12, 12],
      entries: [[{ x: 1190, y: 2300, a: -PI / 2 }], [{ x: 1200, y: 20, a: PI / 2 }]],
      rally: [() => (this.step >= 2 ? { x: 1172 + (Math.random() - 0.5) * 120, y: 1560 } : null), null],
      income: () => 3.2,
      active: [true, false],
      deliver: (f, d) => {
        if (f !== FACTION.ALLIES) return false;
        if (d.kind === 'squad') {
          const x = COAST.LANES[lane++ % COAST.LANES.length] + (Math.random() - 0.5) * 30;
          const b = U.spawnBoat(x, 0, { x, y: 1946 });
          U.spawnEmbarked(d.unit, b);
          return true;
        }
        // blindado: desembarcado por uma LCT na saída da praia
        const t = U.spawnVehicle(d.unit, 1168, 1905, -PI / 2);
        U.orderMove([t], 1172, 1640);
        return true;
      },
    });
    C.lock(FACTION.ALLIES, 'sherman', 'Após a praia');
  }

  // ------------------------------------------------------------ eventos
  _shell(x, y, lead, dmg, supp, r) {
    for (const s of this.shells) {
      if (s.live) continue;
      s.live = true; s.t = lead; s.x = x; s.y = y; s.dmg = dmg; s.supp = supp; s.r = r;
      this.audio?.whistle(x, y);
      return;
    }
  }

  _objective(text) {
    this._objText = text;
    if (!this.objEl) return;
    this.objEl.hidden = false;
    this.objEl.querySelector('span').textContent = text;
    this.objEl.classList.remove('new');
    void this.objEl.offsetWidth; // reinicia a animação de destaque
    this.objEl.classList.add('new');
  }

  _banner(title, sub) {
    const el = this.banEl;
    if (!el) return;
    el.innerHTML = '';
    const a = document.createElement('b'), b = document.createElement('span');
    a.textContent = title; b.textContent = sub;
    el.append(a, b);
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }

  _done(next) {
    this.audio?.radio('select', this.e.camera.x, this.e.camera.y, FACTION.ALLIES);
    vibrate([20, 40, 20]);
    this.step = next;
  }

  update(dt) {
    if (this.chapter === 'carentan') { this._updateCarentan(dt); return; }
    if (this.chapter !== 'landing') return;
    const U = this.units, cam = this.e.camera, rnd = Math.random;
    this.t += dt;
    // projéteis agendados (assobio → impacto)
    for (const s of this.shells) {
      if (!s.live || (s.t -= dt) > 0) continue;
      s.live = false;
      U.fx.explode(s.x, s.y, s.r, s.dmg, s.supp, null, true);
    }
    const approaching = U.boats.some((b) => b.state === 'wait' || b.state === 'approach' || b.state === 'beach' || b.state === 'ramp');
    // artilharia naval na crista enquanto a 1ª onda chega (suprime os defensores)
    // (cobre a chegada e a corrida até os ouriços; metade dos tiros cai sobre os ninhos de MG)
    if (this.t < 30 && (this.navalT -= dt) <= 0) {
      this.navalT = 0.85 + rnd() * 0.75;
      const x = rnd() < 0.5 ? (rnd() < 0.5 ? 1046 : 1612) + (rnd() - 0.5) * 120 : 820 + rnd() * 940;
      this._shell(x, duneY(x) + (rnd() - 0.45) * 70, 0.85, 22, 0.75, 30);
    }
    // artilharia costeira alemã: colunas d'água perto dos barcos
    if (approaching && (this.coastalT -= dt) <= 0) {
      this.coastalT = 1.8 + rnd() * 1.6;
      const b = U.boats[(rnd() * U.boats.length) | 0];
      if (b && b.state !== 'wait') this._shell(b.x + (rnd() < 0.5 ? -1 : 1) * (45 + rnd() * 70), b.y - 40 - rnd() * 90, 0.8, 0, 0.2, 22);
    }
    // câmera acompanha a onda até o desembarque (para assim que o jogador mexer)
    if (this.ui.pointers.size > 0) this.follow = false;
    if (this.follow) {
      let n = 0, x = 0, y = 0;
      for (const b of U.boats) if (b.state !== 'wait') { x += b.x; y += b.y; n++; }
      if (n) cam.moveTo(x / n, Math.max(1860, y / n - 70), true);
    }
    switch (this.step) {
      case 0:
        if (U.squads.some((s) => s.faction === FACTION.ALLIES && !s.boat)) {
          this._done(1);
          this._objective('Tome a crista das dunas: elimine as MG42 e os Grenadiers.');
          this.target = { x: 1300, y: duneY(1300) };
          if (this.follow) { this.follow = false; cam.moveTo(1190, 1990, true); }
        }
        break;
      case 1: {
        const left = this.beach.filter((s) => s.alive).length;
        if (left === 0) {
          this._done(2);
          U.command.lock(FACTION.ALLIES, 'sherman', null);
          this.ui.callin?._say('M4 Sherman liberado: a praia está limpa');
          this._objective('Avance pela saída da praia até a orla do vilarejo.');
          this.target = { x: 1172, y: 1540 };
        } else if (!this._objText.endsWith(`(${left} restantes)`)) {
          this._objective(`Tome a crista das dunas: elimine as MG42 e os Grenadiers (${left} restantes).`);
        }
        break;
      }
      case 2: {
        const T = this.target;
        if (U.squads.some((s) => s.faction === FACTION.ALLIES && !s.boat && Math.hypot(s.cx - T.x, s.cy - T.y) < 110)) {
          this._done(3);
          writeSave('carentan');
          this._objective('Cabeça de praia garantida! Próximo destino: Carentan.');
          this.target = null;
          this._banner('CABEÇA DE PRAIA GARANTIDA', 'Progresso salvo · próximo capítulo: Carentan');
          this.nextT = 6;
        }
        break;
      }
      case 3:
        if (this.nextT > 0 && (this.nextT -= dt) <= 0) this.onChapterEnd?.('carentan');
        break;
      default: break;
    }
  }

  // ----------------------------------------------------- capítulo 2: Carentan
  _carentan() {
    const U = this.units, S = this.sectors, C = U.command;
    U.clearScene();
    U.scene = 'carentan';
    U.setPlayer(FACTION.ALLIES);
    S.setup(CARENTAN_SECTORS);
    const homes = [{ x: 1178, y: 170 }, { x: 1500, y: 2010 }];
    this.ai = new AICommander(U, S, FACTION.AXIS, { difficulty: 'normal', mode: 'defend' });
    C.setup({
      res: [320, 120],
      cap: [14, 12],
      entries: [[{ x: 1178, y: 24, a: PI / 2 }], [{ x: 1232, y: 2380, a: -PI / 2 }, { x: 640, y: 2380, a: -PI / 2 }]],
      rally: [(f) => frontRally(S, f, homes[1]), (f) => frontRally(S, f, homes[0])],
      income: (f) => (f === FACTION.ALLIES ? 3 + 1.1 * S.owned(f) : 1.6 + 0.6 * S.owned(f)),
      active: [true, true],
    });
    // 101ª Aerotransportada + 2ª Blindada: chegam pela estrada elevada
    const S2 = PI / 2;
    U.spawn('riflemen', 1150, 230, S2);
    U.spawn('riflemen', 1215, 250, S2);
    U.spawn('hmg30', 1120, 170, S2);
    U.spawn('bazooka', 1240, 175, S2);
    U.spawnVehicle('sherman', 1178, 90, S2);
    // defesas alemãs: posto na ponte do Douve, ninho na eclusa, trincheira da orla, praça e igreja
    const N = -PI / 2;
    U.spawn('grenadiers', 1200, 720, N);
    U.spawn('mg42', 1262, 1052, N, true);
    U.spawn('grenadiers', 1160, 1060, N);
    U.spawn('mg42', 1000, 1252, N, true);
    U.spawn('grenadiers', 1420, 1262, N);
    U.spawn('grenadiers', 1250, 1600, N);
    U.spawn('pschreck', 1180, 1620, N);
    U.spawn('mg42', 1440, 1505, -PI * 0.75, true);
    U.spawn('grenadiers', 1520, 2000, N);
    U._rebuildGrid();
    const cam = this.e.camera;
    cam.moveTo(1190, 380, false); cam.zoom = cam.tz = 1.0;
    this.follow = false;
    this.holdT = 0;
    this._objective('Avance pela estrada elevada e tome a Ponte do Douve.');
    this.target = { x: 1204, y: 700 };
    this._banner('CAPÍTULO 2 · CARENTAN', 'Estrada elevada sobre os pântanos · 12 de junho de 1944');
    this.ui.callin?._say('Reforços disponíveis: toque em "Reforços"');
  }

  _updateCarentan(dt) {
    const U = this.units, S = this.sectors;
    this.t += dt;
    this.ai?.update(dt);
    if (this.over) return;
    const own = (id) => S.get(id)?.owner === FACTION.ALLIES;
    switch (this.step) {
      case 0:
        if (own('C')) {
          this._done(1);
          this._objective('Ponte tomada. Atravesse o canal: tome a Eclusa.');
          this.target = { x: 1208, y: 1020 };
        }
        break;
      case 1:
        if (own('D')) {
          this._done(2);
          this._objective('Entre em Carentan: tome a Praça e a Igreja.');
          this.target = { x: 1300, y: 1520 };
          this._banner('A CIDADE', 'As ruas de Carentan · cuidado com as janelas');
        }
        break;
      case 2:
        if (own('E') && own('F')) {
          this._done(3);
          this.holdT = HOLD_TIME;
          this._objective(`Contra-ataque blindado! Segure a Praça e a Igreja (${HOLD_TIME}s).`);
          this.target = { x: 1215, y: 1560 };
          this._banner('CONTRA-ATAQUE!', 'Blindados alemães vindos do sudoeste');
          // a ofensiva: Panzer IV + infantaria pela ferrovia; a IA parte para cima
          U.spawnVehicle('panzer4', 1232, 2360, -PI / 2);
          U.spawnVehicle('panzer4', 640, 2360, -PI / 2);
          U.spawn('grenadiers', 1180, 2330, -PI / 2);
          U.spawn('grenadiers', 700, 2330, -PI / 2);
          U.spawn('pschreck', 1290, 2330, -PI / 2);
          U._rebuildGrid();
          U.command.res[FACTION.AXIS] += 400;
          if (this.ai) { this.ai.mode = 'skirmish'; this.ai.airT = 12; }
        }
        break;
      case 3: {
        const held = own('E') || own('F');
        if (held) this.holdT -= dt;
        const left = Math.max(0, Math.ceil(this.holdT));
        const txt = `Contra-ataque blindado! Segure a Praça ou a Igreja (${left}s).`;
        if (this._objText !== txt && ((left % 5 === 0) || left < 10)) this._objective(txt);
        if (this.holdT <= 0) {
          this._done(4);
          this.over = true;
          if (this.ai) this.ai.enabled = false;
          writeSave('done');
          this.target = null;
          this._objective('Carentan libertada!');
          this._banner('CARENTAN LIBERTADA', 'A ligação entre Utah e Omaha está garantida');
          const run = this._run;
          setTimeout(() => run === this._run && this.showResult?.({ title: 'VITÓRIA', sub: 'Carentan libertada — fim da campanha (por enquanto).', stats: `Mão de obra gasta: ${Math.round(U.command.spent[0])}`, win: true, retry: 'JOGAR DE NOVO' }), 3500);
        }
        break;
      }
      default: break;
    }
    // derrota: sem tropas e sem mão de obra para pedir mais
    if (!this.over && this.t > 20) {
      const alive = U.squads.some((s) => s.alive && s.faction === FACTION.ALLIES) || U.vehicles.some((v) => v.alive && v.faction === FACTION.ALLIES);
      if (!alive && U.command.res[0] < 100 && !U.command.queue.some((q) => q.live && q.f === 0)) {
        this.over = true;
        this.showResult?.({ title: 'DERROTA', sub: 'Sua força de ataque foi destruída.', stats: 'Tente usar o apoio aéreo e a cobertura das casas.', win: false, retry: 'TENTAR DE NOVO' });
      }
    }
  }

  /** Marcador do objetivo no mundo (anel pulsante) ou seta na borda da tela. */
  render(ctx) {
    const T = this.target;
    if (!T) return;
    const e = this.e, cam = e.camera, ps = e.pixelScale, time = e.time;
    const p = cam.worldToScreen(T.x, T.y), sx = p.x, sy = p.y, m = 56;
    const on = sx > m && sx < cam.viewW - m && sy > m && sy < cam.viewH - m;
    ctx.setTransform(ps, 0, 0, ps, 0, 0);
    if (on) {
      const r = (34 + Math.sin(time * 3) * 4) * clamp(cam.zoom, 0.6, 1.6);
      ctx.globalAlpha = 0.85;
      ctx.drawImage(this.ring, sx - r, sy - r, r * 2, r * 2);
      ctx.globalAlpha = 1;
      return;
    }
    // fora da tela: seta presa à borda apontando para o objetivo
    const cx = cam.viewW / 2, cy = cam.viewH / 2, a = Math.atan2(sy - cy, sx - cx);
    const k = Math.min((cam.viewW / 2 - m) / Math.abs(Math.cos(a) || 1e-6), (cam.viewH / 2 - m) / Math.abs(Math.sin(a) || 1e-6));
    const ax = cx + Math.cos(a) * k, ay = cy + Math.sin(a) * k;
    ctx.translate(ax, ay); ctx.rotate(a);
    ctx.globalAlpha = 0.6 + 0.3 * Math.sin(time * 4);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(-10, -14); ctx.lineTo(-4, 0); ctx.lineTo(-10, 14); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd66e';
    ctx.beginPath(); ctx.moveTo(15, 0); ctx.lineTo(-8, -11); ctx.lineTo(-3, 0); ctx.lineTo(-8, 11); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.setTransform(ps, 0, 0, ps, 0, 0);
  }
}
