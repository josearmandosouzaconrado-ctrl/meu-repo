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
 * Capítulo 2 — "O vilarejo": a cena da praça (Eixo com Panzer IV).
 * Progresso salvo em localStorage (Continuar jogo no menu principal).
 */
import { FACTION } from './units/types.js';
import { duneY, COAST } from './map/coast.js';
import { makeCanvas, TAU, clamp } from './engine.js';
import { vibrate } from './settings.js';

const SAVE_KEY = 'linha-de-frente.save';
const SHELLS = 12;

export function loadSave() {
  try { return JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch { return null; }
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
  constructor(engine, map, units, audio, ui) {
    this.e = engine; this.map = map; this.units = units; this.audio = audio; this.ui = ui;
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
    this.chapter = chapter;
    this.t = 0; this.step = 0; this.target = null;
    for (const s of this.shells) s.live = false;
    const cam = this.e.camera;
    if (chapter === 'village') {
      this.units.spawnScene();
      this.units.scene = 'village';
      cam.moveTo(1195, 795, false); cam.zoom = cam.tz = 1.25;
      this._objective('Limpe a praça do vilarejo: MG42, Grenadiers e o Panzer IV.');
      this.target = { x: 1300, y: 805 };
      this._banner('CAPÍTULO 2 · O VILAREJO', 'Normandia · 6 de junho de 1944 · fim da tarde');
      this.follow = false;
    } else {
      this._landing();
    }
    writeSave(chapter);
    document.getElementById('btn-reinf').disabled = false;
  }

  restart() { this.start(this.chapter || 'landing'); }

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
    // vilarejo (capítulo seguinte, já no mapa)
    U.spawn('grenadiers', 1392, 772, Math.PI);
    U.spawn('mg42', 1392, 850, Math.PI, true);
    U.spawnVehicle('panzer4', 1500, 805, Math.PI);
    // primeira onda: 4 LCVPs (escalonadas), cada uma com o ponto de cobertura nos ouriços checos
    const wave = [['riflemen', 0.0], ['hmg30', 1.1], ['riflemen', 0.4], ['bazooka', 1.7]];
    COAST.LANES.forEach((x, i) => {
      const [key, delay] = wave[i];
      const b = U.spawnBoat(x, delay, { x: x + (i % 2 ? 14 : -14), y: 1962 });
      U.spawnEmbarked(key, b);
    });
    U._rebuildGrid();
    const cam = this.e.camera;
    cam.moveTo(1190, 2210, false); cam.zoom = cam.tz = 1.05;
    this.follow = true;
    this.navalT = 0.6; this.coastalT = 2.5;
    this._objective('Aguarde o desembarque: as LCVPs da 1ª onda estão chegando.');
    this._banner('CAPÍTULO 1 · DESEMBARQUE', 'Costa da Normandia · 6 de junho de 1944 · Hora H');
  }

  /** Reforços: na praia chega uma 2ª onda (Bazuca + Fuzileiros); no vilarejo, as equipes AT. */
  reinforce() {
    const U = this.units;
    if (this.chapter !== 'landing') { U.spawnReinforcements(); return; }
    for (const [x, key] of [[1010, 'bazooka'], [1372, 'riflemen']]) {
      const b = U.spawnBoat(x, 0, { x, y: 1946 });
      U.spawnEmbarked(key, b);
    }
    U._rebuildGrid();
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
          writeSave('village');
          this._objective('Cabeça de praia garantida! Agora limpe a praça do vilarejo.');
          this.target = { x: 1300, y: 805 };
          this._banner('CABEÇA DE PRAIA GARANTIDA', 'Progresso salvo · próximo objetivo: o vilarejo');
        }
        break;
      }
      default: break;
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
