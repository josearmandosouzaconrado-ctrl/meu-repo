/*
 * ui/hud.js — HUD em DOM dos esquadrões (fora do canvas, atualizado a 10 Hz):
 *  • barra de cartões dos esquadrões do jogador (toque = selecionar,
 *    toque duplo = centralizar a câmera), com saúde e estado;
 *  • painel de ações: Granada (com recarga), Ré (tanque selecionado: a próxima
 *    ordem de mover recua de frente para o inimigo) e limpar seleção;
 *  • canto superior direito: reforços (ui/callin.js), reiniciar a partida,
 *    ligar/desligar o som e voltar ao menu principal (trocar facção: só na cena de teste).
 *  • Esquadrões embarcados aparecem como "A bordo · Ns" (chegada) / "Desembarcando".
 * Todos os botões têm ≥ 48 px e dão retorno visual + sonoro + vibração.
 */
import { vibrate, settings, saveSettings } from '../settings.js';
import { makeEmblem } from '../units/sprites.js';
import { STATUS, FACTION_NAMES } from '../units/types.js';
import { MG_SETUP } from '../units/types.js';

const $ = (id) => document.getElementById(id);

export class SquadHud {
  constructor(ui, units, audio) {
    this.ui = ui;
    this.units = units;
    this.audio = audio;
    this.bar = $('squadbar');
    this.abilityBtn = $('btn-ability');
    this.clearBtn = $('btn-clear');
    this.reverseBtn = $('btn-reverse');
    this.cards = new Map();
    this.sig = '';
    this.t = 0;
    this._dirty = true;
    this.emblems = new Map();
    this._bind();
  }

  dirty() { this._dirty = true; }

  _bind() {
    const tap = (el, fn) => el.addEventListener('click', (e) => { e.preventDefault(); fn(); vibrate(8); });
    tap(this.abilityBtn, () => {
      const sq = this._abilitySquad();
      if (!sq) return;
      if (sq.abilityCd > 0 || sq.status === STATUS.PINNED) { this.audio?.radio('error', sq.cx, sq.cy, sq.faction); return; }
      this.ui.armAbility(sq);
      this.audio?.radio('select', sq.cx, sq.cy, sq.faction);
    });
    tap(this.reverseBtn, () => {
      const t = this._tank();
      if (!t) return;
      this.ui.armReverse();
      this.audio?.radio(this.ui.reverseArmed ? 'select' : 'error', t.cx, t.cy, t.faction);
    });
    tap(this.clearBtn, () => { this.units.select([]); this.ui.abilityArmed = null; this.ui.armReverse(false); });
    const fbtn = $('btn-faction');
    tap(fbtn, () => {
      this.units.setPlayer(1 - this.units.player);
      this.ui.abilityArmed = null;
      this.ui.armReverse(false);
      fbtn.querySelector('b').textContent = FACTION_NAMES[this.units.player];
      fbtn.classList.toggle('axis', this.units.player === 1);
      this.sig = '';
      this._dirty = true;
      this.audio?.radio('select', this.ui.cam.x, this.ui.cam.y, this.units.player);
    });
    tap($('btn-reset'), () => {
      if (this.ui.onRestart) this.ui.onRestart();
      else this.units.spawnScene();
      this.ui.abilityArmed = null;
      this.ui.armReverse(false);
      this.ui.armStrike(null);
      this.sig = '';
      this._dirty = true;
    });
    tap($('btn-menu'), () => this.ui.onMenu?.());
    const sbtn = $('btn-sound');
    tap(sbtn, () => {
      const on = !this.audio.enabled;
      this.audio.unlock();
      this.audio.setEnabled(on);
      settings.sound = on; saveSettings();
      this.syncSound();
    });
    this.syncSound();
  }

  /** Reflete a opção de som (também alterada pelo menu OPÇÕES) no botão. */
  /** Reflete a facção do jogador no botão de comando (só visível na cena de teste). */
  syncFaction() {
    const fbtn = $('btn-faction');
    fbtn.hidden = this.units.scene !== 'test';
    fbtn.querySelector('b').textContent = FACTION_NAMES[this.units.player];
    fbtn.classList.toggle('axis', this.units.player === 1);
    this.sig = '';
    this._dirty = true;
  }

  syncSound() {
    const sbtn = document.getElementById('btn-sound'), on = settings.sound;
    sbtn.classList.toggle('off', !on);
    sbtn.setAttribute('aria-pressed', String(on));
  }

  _emblem(sq) {
    const k = sq.key;
    if (!this.emblems.has(k)) this.emblems.set(k, makeEmblem(sq.def.icon, sq.faction, 64));
    return this.emblems.get(k);
  }

  _abilitySquad() {
    for (const sq of this.units.selected) if (sq.ability && sq.alive) return sq;
    return null;
  }

  _tank() {
    for (const s of this.units.selected) if (s.isVehicle && s.alive) return s;
    return null;
  }

  _rebuild(list) {
    this.bar.textContent = '';
    this.cards.clear();
    // muitos esquadrões (reforços): cartas compactas (emblema + vida), em até 2 fileiras
    const room = this.bar.clientWidth || 480;
    this.bar.classList.toggle('many', list.length * 148 > room);
    for (const sq of list) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'card';
      const cv = document.createElement('canvas');
      cv.width = cv.height = 64;
      cv.getContext('2d').drawImage(this._emblem(sq), 0, 0);
      const info = document.createElement('div');
      info.className = 'info';
      info.innerHTML = '<div class="nm"></div><div class="hp"><i></i></div><div class="st"></div>';
      info.querySelector('.nm').textContent = sq.name;
      el.append(cv, info);
      let last = 0;
      el.addEventListener('click', (e) => {
        e.preventDefault();
        const now = performance.now();
        if (now - last < 320) this.ui.cam.moveTo(sq.cx, sq.cy);
        last = now;
        this.units.select([sq]);
        this.audio?.radio('select', sq.cx, sq.cy, sq.faction);
        vibrate(8);
      });
      this.bar.append(el);
      this.cards.set(sq, { el, hp: info.querySelector('.hp i'), st: info.querySelector('.st') });
    }
  }

  update(dt) {
    if ((this.t -= dt) > 0 && !this._dirty) return;
    this.t = 0.1;
    this._dirty = false;
    const U = this.units;
    const list = U.squads.filter((s) => s.alive && s.faction === U.player);
    for (const v of U.vehicles) if (v.alive && v.faction === U.player) list.push(v);
    const sig = list.map((s) => s.id).join(',');
    if (sig !== this.sig) { this.sig = sig; this._rebuild(list); }
    for (const [sq, c] of this.cards) {
      if (sq.isVehicle) { this._vehicleCard(sq, c); continue; }
      let hp = 0;
      for (const m of sq.members) hp += m.alive ? m.hp : 0;
      c.hp.style.width = Math.round((hp / (sq.members.length * 100)) * 100) + '%';
      c.el.classList.toggle('sel', sq.selected);
      c.el.classList.toggle('supp', sq.status === STATUS.SUPPRESSED);
      c.el.classList.toggle('pin', sq.status === STATUS.PINNED);
      let st = `${sq.aliveCount}/${sq.members.length}`;
      c.el.classList.toggle('aboard', !!sq.boat);
      if (sq.boat) st = sq.boat.state === 'approach' || sq.boat.state === 'wait' ? `A bordo · ${Math.ceil(sq.boat.eta)}s` : 'Desembarcando';
      else if (sq.status === STATUS.PINNED) st = 'IMOBILIZADO';
      else if (sq.status === STATUS.SUPPRESSED) st = 'SUPRIMIDO';
      else if (sq.mg && sq.mg.state === 'setup') st = `Montando ${Math.round((sq.mg.t / MG_SETUP) * 100)}%`;
      else if (sq.mg && sq.mg.state === 'teardown') st = 'Desmontando';
      else if (sq.mg && sq.mg.state === 'deployed') st = 'MG montada';
      else if (sq.forced) st = 'Atacando';
      if (c.st.textContent !== st) c.st.textContent = st;
    }
    // painel de ações
    const asq = this._abilitySquad();
    const ab = this.abilityBtn;
    ab.hidden = !asq;
    if (asq) {
      const cd = asq.abilityCd / asq.ability.cooldown;
      ab.style.setProperty('--cd', String(cd));
      ab.classList.toggle('cooling', cd > 0);
      ab.classList.toggle('on', this.ui.abilityArmed === asq);
      ab.classList.toggle('blocked', asq.status === STATUS.PINNED);
      ab.querySelector('span').textContent = cd > 0 ? `${Math.ceil(asq.abilityCd)}s` : asq.ability.short;
    }
    // marcha à ré (só com tanque selecionado)
    const tank = this._tank();
    if (!tank && this.ui.reverseArmed) this.ui.reverseArmed = false;
    this.reverseBtn.hidden = !tank;
    this.reverseBtn.classList.toggle('on', this.ui.reverseArmed);
    this.reverseBtn.setAttribute('aria-pressed', String(this.ui.reverseArmed));
    this.clearBtn.hidden = U.selected.length === 0;
  }

  _vehicleCard(t, c) {
    c.hp.style.width = Math.round((t.hp / t.def.hp) * 100) + '%';
    c.el.classList.toggle('sel', t.selected);
    c.el.classList.toggle('pin', t.engineDamaged);
    c.el.classList.toggle('supp', false);
    let st = `Blindagem ${Math.round((t.hp / t.def.hp) * 100)}%`;
    if (t.engineDamaged) st = 'MOTOR DANIFICADO';
    else if (t.reverse && !t.arrived) st = 'Em marcha à ré';
    else if (t.forced) st = 'Atacando';
    else if (!t.arrived) st = 'Em movimento';
    if (c.st.textContent !== st) c.st.textContent = st;
  }
}
