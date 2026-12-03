/*
 * ui/callin.js — painel de REFORÇOS (substitui o antigo botão único "Reforços AT").
 *
 *  • Botão "Reforços" no canto superior direito mostra a Mão de obra (MP) e
 *    abre/fecha a bandeja de cartas.
 *  • Cada carta: emblema, nome, custo, recarga (máscara cônica), "a caminho"
 *    com contagem regressiva, e o motivo quando indisponível (MP, limite,
 *    bloqueada pelo capítulo). Toque = pedir; o reforço entra pela borda do
 *    mapa e marcha até a linha de frente.
 *  • Apoio aéreo: tocar a carta arma a mira; o próximo toque no mapa é o alvo
 *    (a ui.js desenha a mira e o corredor do rasante). Tocar de novo cancela.
 * Atualizado a ~8 Hz, só no DOM (fora do canvas). Alvos de toque ≥ 48 px.
 */
import { vibrate } from '../settings.js';
import { makeEmblem } from '../units/sprites.js';

const $ = (id) => document.getElementById(id);

export class CallinPanel {
  constructor(ui, units, audio) {
    this.ui = ui;
    this.units = units;
    this.cmd = units.command;
    this.audio = audio;
    this.btn = $('btn-reinf');
    this.btn.innerHTML = '<span>Reforços</span><b class="mp">0</b>';
    this.mpEl = this.btn.querySelector('.mp');
    this.tray = document.createElement('div');
    this.tray.id = 'callin';
    this.tray.hidden = true;
    this.tray.innerHTML = '<div class="hd"><span class="res"></span><span class="msg"></span></div><div class="row"></div>';
    $('hud').appendChild(this.tray);
    this.resEl = this.tray.querySelector('.res');
    this.msgEl = this.tray.querySelector('.msg');
    this.rowEl = this.tray.querySelector('.row');
    this.cards = [];
    this.faction = -1;
    this.t = 0;
    this.msgT = 0;
    this.open = false;
    this.btn.addEventListener('click', (e) => {
      e.preventDefault();
      if (this.btn.disabled) return;
      this.toggle();
      vibrate(8);
    });
    for (const el of [this.btn, this.tray]) el.addEventListener('contextmenu', (ev) => ev.preventDefault());
  }

  toggle(on = !this.open) {
    this.open = on;
    this.tray.hidden = !on;
    this.btn.classList.toggle('on', on);
    if (on) $('hint')?.classList.add('hide');   // a dica do topo ficaria por trás da bandeja
    if (!on && this.ui.strikeArmed) this.ui.armStrike(null);
    this.t = 0;
  }

  /** Mostra/esconde o recurso inteiro (ex.: cena de teste sem comando). */
  setEnabled(on) {
    this.btn.hidden = !on;
    if (!on) this.toggle(false);
  }

  _build(f) {
    this.faction = f;
    this.rowEl.textContent = '';
    this.cards = [];
    for (const d of this.cmd.list(f)) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'cin' + (d.kind === 'air' ? ' air' : '');
      const cv = document.createElement('canvas');
      cv.width = cv.height = 64;
      cv.getContext('2d').drawImage(makeEmblem(d.icon, f, 64), 0, 0);
      const nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = d.kind === 'air' ? d.short : d.name;
      const ct = document.createElement('div'); ct.className = 'ct'; ct.textContent = String(d.cost);
      const st = document.createElement('div'); st.className = 'st';
      el.append(cv, nm, ct, st);
      el.addEventListener('click', (e) => { e.preventDefault(); this._tap(d, el); });
      this.rowEl.appendChild(el);
      this.cards.push({ d, el, st });
    }
  }

  _say(text, bad = false) {
    this.msgEl.textContent = text;
    this.msgEl.classList.toggle('bad', bad);
    this.msgT = 2.2;
  }

  _tap(d, el) {
    const f = this.units.player, why = this.cmd.can(f, d.id);
    const cam = this.ui.cam;
    if (why) {
      this._say(`${d.kind === 'air' ? d.name : d.name}: ${why}`, true);
      this.audio?.radio('error', cam.x, cam.y, f);
      vibrate([18, 40, 18]);
      el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
      return;
    }
    if (d.kind === 'air') {
      const on = this.ui.strikeArmed !== d;
      this.ui.armStrike(on ? d : null);
      this._say(on ? 'Toque no mapa: alvo do ataque aéreo' : 'Ataque aéreo cancelado');
      this.audio?.radio('select', cam.x, cam.y, f);
      vibrate(10);
      return;
    }
    if (this.cmd.request(f, d.id)) {
      this._say(`${d.name} a caminho`);
      this.audio?.radio('move', cam.x, cam.y, f);
      vibrate([10, 30, 10]);
      el.classList.remove('ok'); void el.offsetWidth; el.classList.add('ok');
    }
    this.t = 0;
  }

  update(dt) {
    if ((this.msgT -= dt) <= 0 && this.msgEl.textContent) this.msgEl.textContent = '';
    if ((this.t -= dt) > 0) return;
    this.t = 0.12;
    const f = this.units.player, C = this.cmd;
    if (f !== this.faction) this._build(f);
    const mp = Math.floor(C.res[f]);
    if (this.mpEl.textContent !== String(mp)) this.mpEl.textContent = String(mp);
    if (!this.open) return;
    const inc = C.income(f);
    const res = `MÃO DE OBRA ${mp} · +${inc.toFixed(1).replace('.', ',')}/s · TROPAS ${C.pop(f)}/${C.cap[f]}`;
    if (this.resEl.textContent !== res) this.resEl.textContent = res;
    for (const c of this.cards) {
      const d = c.d, why = C.can(f, d.id), cd = C.cooldown(f, d.id), eta = C.eta(f, d.id);
      c.el.style.setProperty('--cd', String(cd > 0 ? cd / d.cd : 0));
      c.el.classList.toggle('off', !!why && why !== 'recarregando');
      c.el.classList.toggle('cool', cd > 0);
      c.el.classList.toggle('armed', this.ui.strikeArmed === d);
      let st = '';
      if (eta > 0) st = `A caminho ${Math.ceil(eta)}s`;
      else if (C.locked[f].get(d.id)) st = C.locked[f].get(d.id);
      else if (cd > 0) st = `${Math.ceil(cd)}s`;
      else if (why === 'mão de obra insuficiente') st = 'Sem MP';
      else if (why === 'limite de tropas') st = 'Limite';
      else if (why === 'aviões no ar') st = 'No ar';
      if (c.st.textContent !== st) c.st.textContent = st;
    }
  }
}
