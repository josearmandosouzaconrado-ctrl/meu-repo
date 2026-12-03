/*
 * ui.js — entrada 100% touch e sobreposições de interface no canvas.
 *
 * Gestos (Pointer Events, sem depender de mouse/teclado):
 *  • Tocar num soldado aliado            → seleciona o esquadrão.
 *  • Arrastar 1 dedo a partir de um aliado
 *    (ou sem nada selecionado)           → caixa de seleção (borda + preenchimento).
 *  • Com esquadrão selecionado, tocar/arrastar no chão
 *                                        → prévia: pontos de cobertura (verde/amarelo/
 *                                          vermelho) + posições de cada soldado; ao
 *                                          soltar, ordem de mover para a cobertura.
 *  • Soltar sobre um inimigo             → ordem de ataque (marcador vermelho).
 *  • Segurar parado sem seleção          → inspeção dos pontos de cobertura.
 *  • Botão de habilidade (Granada)       → próximo toque escolhe o alvo.
 *  • Tanque selecionado + botão Ré       → próxima ordem de mover é feita de ré
 *                                          (frente blindada voltada para o inimigo).
 *  • 2 dedos                             → arrastar câmera + pinça (zoom ancorado).
 *  • Botões laterais                     → zoom +/−, modo "mão", centralizar.
 * Mouse (testes no PC): roda = zoom, botão direito/meio = arrastar.
 */
import { vibrate } from './settings.js';
import { COVER } from './map/cover.js';
import { clamp, easeOutCubic, makeCanvas, TAU } from './engine.js';
import { SquadHud } from './ui/hud.js';
import { CallinPanel } from './ui/callin.js';

const COVER_COLORS = ['#e8483a', '#f4c430', '#3fd46a']; // aberto, leve, pesada
const COVER_LABELS = ['CAMPO ABERTO', 'COBERTURA LEVE', 'COBERTURA PESADA'];
const ATTACK_COLOR = '#ff3355';
const ABILITY_COLOR = '#ffb020';
const REVERSE_COLOR = '#7fc7ff';
const DRAG_THRESHOLD = 10;
const HOLD_INSPECT = 0.28;
const TOUCH_R = 26;  // raio de toque em px (alvo ≥ 48 dp)
const EDGE = 42;
const QUALITY_NAMES = ['Baixa', 'Média', 'Alta'];

function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function sprite(w, h, draw, S = 2) {
  const c = makeCanvas(w * S, h * S), g = c.getContext('2d');
  g.scale(S, S);
  draw(g, w, h);
  return c;
}

function shieldPath(g, x, y, s) {
  g.beginPath();
  g.moveTo(x, y - 6 * s);
  g.lineTo(x + 5 * s, y - 4 * s);
  g.lineTo(x + 5 * s, y + 1 * s);
  g.quadraticCurveTo(x + 5 * s, y + 5 * s, x, y + 7 * s);
  g.quadraticCurveTo(x - 5 * s, y + 5 * s, x - 5 * s, y + 1 * s);
  g.lineTo(x - 5 * s, y - 4 * s);
  g.closePath();
}

export class UI {
  constructor(engine, map) {
    this.e = engine;
    this.map = map;
    this.cam = engine.camera;
    this.canvas = engine.canvas;
    this.units = null;
    this.audio = null;
    this.pointers = new Map();
    this.mode = 'idle'; // idle | pending | command | box | inspect | ability | pan | pinch | blocked
    this.panMode = false;
    this.abilityArmed = null; // esquadrão que vai lançar granada no próximo toque
    this.reverseArmed = false; // próxima ordem de mover dos tanques: marcha à ré
    this.strikeArmed = null;   // carta de apoio aéreo: o próximo toque é o alvo
    this.strike = { sx: 0, sy: 0, down: false };
    this.time = 0;
    this.preview = { active: false, sx: 0, sy: 0, fx: 0, fy: 0, wx: 0, wy: 0, v: 0, ok: true, t: 0, alpha: 0, mouse: false, orders: false, enemy: null, ability: false };
    this.box = { active: false, wx0: 0, wy0: 0, x0: 0, y0: 0, x1: 0, y1: 0, alpha: 0 };
    this.ghosts = { list: null, x: 1e9, y: 1e9, t: 0, rev: false };
    this._res = { x: 0, y: 0, v: 0, ok: true };
    this.indicators = Array.from({ length: 10 }, () => ({ alive: false, kind: 'move', wx: 0, wy: 0, t: 0, v: 0, ok: true, sq: null }));
    this.vel = { x: 0, y: 0, t: 0 };
    this.pinch = null;
    this.zoomHold = 0;
    this.zoomHoldDelay = 0;
    this.fpsTimer = 0;
    this.mmTimer = 0;
    this.mm = null;
    this._buildSprites();
    this._bindCanvas();
    this._bindHud();
  }

  /** Liga o sistema de unidades e o áudio (após o carregamento). */
  attach(units, audio) {
    this.units = units;
    this.audio = audio;
    this.hud = new SquadHud(this, units, audio);
    this.callin = new CallinPanel(this, units, audio);
    this.e.bus.on('unit:select', (list) => {
      this.hud.dirty();
      if (list.length) document.getElementById('hint')?.classList.add('hide'); // já aprendeu a selecionar
    });
  }

  // ------------------------------------------------------------ sprites
  _buildSprites() {
    this.dotSpr = COVER_COLORS.map((col) => sprite(20, 20, (g) => {
      const gl = g.createRadialGradient(10, 10, 0, 10, 10, 10);
      gl.addColorStop(0, rgba(col, 0.55)); gl.addColorStop(0.45, rgba(col, 0.22)); gl.addColorStop(1, rgba(col, 0));
      g.fillStyle = gl; g.fillRect(0, 0, 20, 20);
      g.beginPath(); g.arc(10, 10, 3.6, 0, TAU); g.fillStyle = 'rgba(0,0,0,0.65)'; g.fill();
      g.beginPath(); g.arc(10, 10, 2.8, 0, TAU); g.fillStyle = col; g.fill();
      g.beginPath(); g.arc(9.2, 9.1, 1, 0, TAU); g.fillStyle = 'rgba(255,255,255,0.75)'; g.fill();
    }));
    this.targetSpr = COVER_COLORS.map((col) => sprite(64, 64, (g) => {
      const gl = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gl.addColorStop(0, rgba(col, 0.45)); gl.addColorStop(0.5, rgba(col, 0.16)); gl.addColorStop(1, rgba(col, 0));
      g.fillStyle = gl; g.fillRect(0, 0, 64, 64);
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * TAU + TAU / 8, c = Math.cos(a), s = Math.sin(a);
        g.beginPath();
        g.moveTo(32 + c * 12, 32 + s * 12);
        g.lineTo(32 + c * 21 - s * 4, 32 + s * 21 + c * 4);
        g.lineTo(32 + c * 21 + s * 4, 32 + s * 21 - c * 4);
        g.closePath();
        g.fillStyle = 'rgba(0,0,0,0.6)'; g.fill();
        g.lineWidth = 1; g.strokeStyle = col; g.stroke();
      }
      g.beginPath(); g.arc(32, 32, 6, 0, TAU); g.fillStyle = 'rgba(0,0,0,0.6)'; g.fill();
      g.beginPath(); g.arc(32, 32, 4.6, 0, TAU); g.fillStyle = col; g.fill();
      g.beginPath(); g.arc(31, 31, 1.6, 0, TAU); g.fillStyle = 'rgba(255,255,255,0.85)'; g.fill();
    }));
    this.chevSpr = COVER_COLORS.map((col) => sprite(24, 24, (g) => {
      g.beginPath();
      g.moveTo(2, 6); g.lineTo(12, 14); g.lineTo(22, 6); g.lineTo(22, 11); g.lineTo(12, 20); g.lineTo(2, 11);
      g.closePath();
      g.lineJoin = 'round'; g.lineWidth = 2.4; g.strokeStyle = 'rgba(0,0,0,0.7)'; g.stroke();
      g.fillStyle = col; g.fill();
      g.beginPath(); g.moveTo(3.5, 7.5); g.lineTo(12, 14.5); g.lineTo(20.5, 7.5);
      g.lineWidth = 0.8; g.strokeStyle = 'rgba(255,255,255,0.6)'; g.stroke();
    }));
    // mira de ataque (vermelho/rosa, forma própria) e marcador de granada (âmbar)
    const reticle = (col) => sprite(64, 64, (g) => {
      const gl = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gl.addColorStop(0, rgba(col, 0.35)); gl.addColorStop(0.6, rgba(col, 0.1)); gl.addColorStop(1, rgba(col, 0));
      g.fillStyle = gl; g.fillRect(0, 0, 64, 64);
      g.lineCap = 'round';
      for (const [w, c] of [[5, 'rgba(0,0,0,0.65)'], [2.6, col]]) {
        g.lineWidth = w; g.strokeStyle = c;
        g.beginPath(); g.arc(32, 32, 17, 0.35, Math.PI / 2 - 0.35); g.stroke();
        g.beginPath(); g.arc(32, 32, 17, Math.PI / 2 + 0.35, Math.PI - 0.35); g.stroke();
        g.beginPath(); g.arc(32, 32, 17, Math.PI + 0.35, 1.5 * Math.PI - 0.35); g.stroke();
        g.beginPath(); g.arc(32, 32, 17, 1.5 * Math.PI + 0.35, TAU - 0.35); g.stroke();
        g.beginPath(); g.moveTo(32, 8); g.lineTo(32, 20); g.moveTo(32, 44); g.lineTo(32, 56); g.moveTo(8, 32); g.lineTo(20, 32); g.moveTo(44, 32); g.lineTo(56, 32); g.stroke();
      }
      g.beginPath(); g.arc(32, 32, 3.2, 0, TAU); g.fillStyle = col; g.fill();
    });
    this.attackSpr = reticle(ATTACK_COLOR);
    this.abilitySpr = reticle(ABILITY_COLOR);
    this.attackChev = sprite(24, 24, (g) => {
      g.beginPath(); g.moveTo(12, 2); g.lineTo(22, 20); g.lineTo(12, 15); g.lineTo(2, 20); g.closePath();
      g.lineJoin = 'round'; g.lineWidth = 2.4; g.strokeStyle = 'rgba(0,0,0,0.7)'; g.stroke();
      g.fillStyle = ATTACK_COLOR; g.fill();
    });
    this.ringSpr = sprite(64, 64, (g) => {
      const gl = g.createRadialGradient(32, 32, 20, 32, 32, 32);
      gl.addColorStop(0, 'rgba(230,215,170,0)'); gl.addColorStop(0.7, 'rgba(230,215,170,0.55)'); gl.addColorStop(1, 'rgba(230,215,170,0)');
      g.fillStyle = gl; g.fillRect(0, 0, 64, 64);
    });
    this.invalidSpr = sprite(32, 32, (g) => {
      g.lineCap = 'round';
      for (const [w, c] of [[7, 'rgba(0,0,0,0.7)'], [4.2, '#e8483a']]) {
        g.lineWidth = w; g.strokeStyle = c;
        g.beginPath(); g.moveTo(9, 9); g.lineTo(23, 23); g.moveTo(23, 9); g.lineTo(9, 23); g.stroke();
      }
    });
    const font = '700 12px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    const meas = makeCanvas(1, 1).getContext('2d');
    meas.font = font;
    const label = (text, col, icon) => {
      const tw = meas.measureText(text).width, w = Math.ceil(tw + 42), h = 26;
      return sprite(w, h, (g) => {
        g.beginPath(); g.roundRect ? g.roundRect(0.5, 0.5, w - 1, h - 1, 13) : g.rect(0.5, 0.5, w - 1, h - 1);
        g.fillStyle = 'rgba(16,18,12,0.82)'; g.fill();
        g.lineWidth = 1; g.strokeStyle = rgba(col, 0.7); g.stroke();
        icon(g, 16, 13, col);
        g.font = font; g.textBaseline = 'middle'; g.fillStyle = '#f2ead2';
        g.fillText(text, 29, 13.5);
      });
    };
    const shield = (full) => (g, x, y, col) => {
      shieldPath(g, x, y, 1); g.fillStyle = 'rgba(0,0,0,0.5)'; g.fill();
      g.save(); shieldPath(g, x, y, 0.85); g.clip();
      g.fillStyle = col; g.fillRect(x - 6, y - 7, full ? 12 : 6, 15);
      g.fillStyle = rgba(col, 0.35); g.fillRect(x, y - 7, 6, 15);
      g.restore();
    };
    const warn = (g, x, y, col) => {
      g.beginPath(); g.moveTo(x, y - 7); g.lineTo(x + 7, y + 6); g.lineTo(x - 7, y + 6); g.closePath();
      g.fillStyle = col; g.fill();
      g.fillStyle = '#1a1a14'; g.fillRect(x - 0.9, y - 3, 1.8, 5); g.fillRect(x - 0.9, y + 3, 1.8, 1.6);
    };
    const cross = (g, x, y, col) => {
      g.strokeStyle = col; g.lineWidth = 2; g.lineCap = 'round';
      g.beginPath(); g.arc(x, y, 5.5, 0, TAU); g.moveTo(x, y - 8); g.lineTo(x, y + 8); g.moveTo(x - 8, y); g.lineTo(x + 8, y); g.stroke();
    };
    const nade = (g, x, y, col) => {
      g.beginPath(); g.ellipse(x, y + 1, 5, 6, 0, 0, TAU); g.fillStyle = col; g.fill();
      g.fillStyle = '#1a1a14'; g.fillRect(x - 2, y - 7, 4, 3);
    };
    this.labelSpr = [label(COVER_LABELS[0], COVER_COLORS[0], warn), label(COVER_LABELS[1], COVER_COLORS[1], shield(false)), label(COVER_LABELS[2], COVER_COLORS[2], shield(true))];
    this.labelBad = label('POSIÇÃO INVÁLIDA', COVER_COLORS[0], warn);
    this.labelAttack = label('ATACAR', ATTACK_COLOR, cross);
    this.labelAbility = label('LANÇAR GRANADA', ABILITY_COLOR, nade);
    const back = (g, x, y, col) => {
      g.beginPath(); g.moveTo(x, y + 7); g.lineTo(x - 6, y); g.lineTo(x - 2.2, y); g.lineTo(x - 2.2, y - 7); g.lineTo(x + 2.2, y - 7); g.lineTo(x + 2.2, y); g.lineTo(x + 6, y); g.closePath();
      g.fillStyle = col; g.fill();
    };
    this.labelReverse = label('MARCHA À RÉ', REVERSE_COLOR, back);
  }

  // ------------------------------------------------------------ entrada
  _bindCanvas() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => this._down(e), { passive: false });
    c.addEventListener('pointermove', (e) => this._move(e), { passive: false });
    c.addEventListener('pointerup', (e) => this._up(e, false), { passive: false });
    c.addEventListener('pointercancel', (e) => this._up(e, true), { passive: false });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.cam.zoomTo(this.cam.tz * Math.exp(-e.deltaY * 0.0016), e.clientX, e.clientY);
    }, { passive: false });
  }

  /** Unidade (esquadrão ou blindado) sob o dedo (raio fixo em px de tela → alvo de toque grande). */
  _squadAt(sx, sy, faction) {
    if (!this.units) return null;
    const w = this.cam.screenToWorld(sx, sy);
    return this.units.pickAt(w.x, w.y, TOUCH_R / this.cam.zoom, faction);
  }

  get _hasTank() {
    if (!this.units) return false;
    for (const s of this.units.selected) if (s.isVehicle && s.alive) return true;
    return false;
  }

  /** Botão Ré: arma/desarma a marcha à ré para a próxima ordem de mover. */
  armReverse(on = !this.reverseArmed) {
    this.reverseArmed = on && this._hasTank;
    this.ghosts.x = 1e9;
    this.hud?.dirty();
  }

  /** Arma/desarma a mira do apoio aéreo (carta do painel de reforços). */
  armStrike(def) {
    this.strikeArmed = def || null;
    this.strike.down = false;
    document.body.classList.toggle('targeting', !!def);
  }

  _issueStrike(sx, sy) {
    const d = this.strikeArmed, U = this.units;
    this.armStrike(null);
    if (!d || !U) return;
    const w = this.cam.screenToWorld(sx, sy);
    const f = U.player;
    if (U.command.request(f, d.id, { x: w.x, y: w.y })) {
      this._indicator('strike', w.x, w.y, 0, true);
      this.callin?._say(`${d.name}: alvo marcado`);
      this._vibrate([12, 40, 12, 40, 12]);
    } else {
      this._indicator('move', w.x, w.y, 0, false);
      this.audio?.radio('error', w.x, w.y, f);
    }
  }

  get _hasSel() { return !!this.units && this.units.selected.length > 0; }

  _down(e) {
    e.preventDefault();
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* ignora */ }
    if (e.pointerType === 'touch') this._tryFullscreen();
    const p = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, lx: e.clientX, ly: e.clientY, lt: e.timeStamp, t0: e.timeStamp };
    this.pointers.set(e.pointerId, p);
    const n = this.pointers.size;
    const cam = this.cam;
    if (n === 1) {
      cam.vx = cam.vy = 0;
      this.vel.x = this.vel.y = 0;
      if (e.pointerType === 'mouse' && e.button !== 0) { this.mode = 'pan'; cam.held = true; return; }
      if (this.panMode) { this.mode = 'pan'; cam.held = true; return; }
      this.cmdId = e.pointerId;
      if (this.strikeArmed) {
        this.mode = 'strike';
        this.strike.sx = e.clientX; this.strike.sy = e.clientY; this.strike.down = true;
        return;
      }
      this.downOwn = this.units ? this._squadAt(e.clientX, e.clientY, this.units.player) : null;
      this.holdT = 0;
      const pv = this.preview;
      pv.sx = e.clientX; pv.sy = e.clientY; pv.mouse = e.pointerType === 'mouse';
      if (this.abilityArmed) {
        this.mode = 'ability';
        this._startPreview(true, true);
      } else if (this._hasSel && !this.downOwn) {
        this.mode = 'command';           // prévia imediata: pontos de cobertura + posições
        this._startPreview(true, false);
      } else {
        this.mode = 'pending';           // decide no arrasto (caixa) ou ao soltar (toque)
      }
    } else if (n === 2) {
      // segundo dedo cancela ordem/caixa e passa para câmera
      this.preview.active = false;
      this.strike.down = false;
      this.box.active = false;
      const [a, b] = [...this.pointers.values()];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const w = cam.screenToWorld(mx, my);
      this.pinch = { d0: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), z0: cam.zoom, wx: w.x, wy: w.y, mx, my };
      this.mode = 'pinch';
      cam.held = true;
      cam.anchor = null;
      cam.tz = cam.zoom;
      this.vel.x = this.vel.y = 0;
    }
  }

  _startPreview(orders, ability) {
    const pv = this.preview;
    pv.active = true; pv.t = 0; pv.orders = orders; pv.ability = ability; pv.enemy = null;
    this.ghosts.list = null; this.ghosts.x = 1e9;
    this._updatePreview(0);
  }

  _move(e) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    p.lx = p.x; p.ly = p.y;
    p.x = e.clientX; p.y = e.clientY;
    const dt = Math.max(1, e.timeStamp - p.lt) / 1000;
    p.lt = e.timeStamp;
    const cam = this.cam;
    if (e.pointerId === this.cmdId && this.mode === 'strike') {
      this.strike.sx = p.x; this.strike.sy = p.y;
    } else if (e.pointerId === this.cmdId && (this.mode === 'command' || this.mode === 'inspect' || this.mode === 'ability')) {
      this.preview.sx = p.x; this.preview.sy = p.y;
    } else if (e.pointerId === this.cmdId && this.mode === 'pending') {
      if (Math.hypot(p.x - p.x0, p.y - p.y0) > DRAG_THRESHOLD) {
        this.mode = 'box';
        const b = this.box, w = cam.screenToWorld(p.x0, p.y0);
        b.active = true; b.wx0 = w.x; b.wy0 = w.y; b.x0 = p.x0; b.y0 = p.y0; b.x1 = p.x; b.y1 = p.y;
      }
    } else if (e.pointerId === this.cmdId && this.mode === 'box') {
      this.box.x1 = p.x; this.box.y1 = p.y;
    } else if (this.mode === 'pan') {
      const dx = p.x - p.lx, dy = p.y - p.ly;
      cam.panBy(dx, dy);
      this._trackVel(-dx / cam.zoom / dt, -dy / cam.zoom / dt, e.timeStamp);
    } else if (this.mode === 'pinch' && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, d = Math.hypot(a.x - b.x, a.y - b.y);
      const pc = this.pinch;
      const z = clamp(pc.z0 * (d / pc.d0), cam.minZoom, cam.maxZoom);
      const ox = cam.x, oy = cam.y;
      cam.zoom = cam.tz = z;
      cam.x = pc.wx - (mx - cam.viewW * 0.5) / z;
      cam.y = pc.wy - (my - cam.viewH * 0.5) / z;
      cam.clampPos();
      cam.moved = true;
      this._trackVel((cam.x - ox) / dt, (cam.y - oy) / dt, e.timeStamp);
    }
  }

  _up(e, cancel) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    this.pointers.delete(e.pointerId);
    const cam = this.cam;
    if (e.pointerId === this.cmdId && this.mode !== 'pan' && this.mode !== 'pinch' && this.mode !== 'blocked') {
      if (!cancel) {
        if (this.mode === 'strike') this._issueStrike(p.x, p.y);
        else if (this.mode === 'command' && this.preview.active) { this._updatePreview(0); this._issueOrder(); }
        else if (this.mode === 'ability' && this.preview.active) { this._updatePreview(0); this._issueAbility(); }
        else if (this.mode === 'box') this._finishBox();
        else if (this.mode === 'pending') this._tap(p.x, p.y);
      }
      this.preview.active = false;
      this.box.active = false;
      this.strike.down = false;
      this.mode = 'idle';
    } else if (this.mode === 'pan') {
      cam.held = false;
      if (e.timeStamp - this.vel.t < 90) cam.fling(this.vel.x, this.vel.y);
      this.mode = 'idle';
    } else if (this.mode === 'pinch') {
      cam.held = false;
      if (e.timeStamp - this.vel.t < 90) cam.fling(this.vel.x * 0.6, this.vel.y * 0.6);
      this.mode = this.pointers.size ? 'blocked' : 'idle';
    }
    if (this.pointers.size === 0) this.mode = 'idle';
  }

  /** Toque simples sem arrasto (sem prévia ativa): seleciona aliado ou limpa a seleção. */
  _tap(sx, sy) {
    if (!this.units) return;
    const own = this._squadAt(sx, sy, this.units.player);
    if (own) {
      this.units.select([own]);
      this.audio?.radio('select', own.cx, own.cy, own.faction);
      this._vibrate(10);
    } else if (this._hasSel) {
      this.units.select([]);
    }
  }

  _finishBox() {
    const b = this.box, cam = this.cam;
    const a = cam.screenToWorld(Math.min(b.x0, b.x1), Math.min(b.y0, b.y1));
    const x0 = a.x, y0 = a.y;
    const c = cam.screenToWorld(Math.max(b.x0, b.x1), Math.max(b.y0, b.y1));
    const list = this.units ? this.units.squadsInRect(x0, y0, c.x, c.y, this.units.player) : [];
    if (!this.units) return;
    this.units.select(list);
    if (list.length) {
      this.audio?.radio('select', list[0].cx, list[0].cy, list[0].faction);
      this._vibrate(12);
    }
  }

  _trackVel(vx, vy, t) {
    const v = this.vel;
    v.x += (vx - v.x) * 0.35;
    v.y += (vy - v.y) * 0.35;
    v.t = t;
  }

  _tryFullscreen() {
    if (this._fsTried || window.Capacitor) return;
    this._fsTried = true;
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) {
      el.requestFullscreen({ navigationUI: 'hide' })
        .then(() => screen.orientation?.lock?.('landscape'))
        .catch(() => {});
    }
  }

  _vibrate(p) { vibrate(p); }

  _indicator(kind, wx, wy, v, ok, sq = null) {
    let ind = this.indicators.find((i) => !i.alive);
    if (!ind) ind = this.indicators.reduce((a, b) => (a.t > b.t ? a : b));
    ind.alive = true; ind.kind = kind; ind.t = 0; ind.wx = wx; ind.wy = wy; ind.v = v; ind.ok = ok; ind.sq = sq;
  }

  _issueOrder() {
    const p = this.preview, U = this.units;
    if (!p.orders || !U || !U.selected.length) return;
    const sel = U.selected;
    if (p.enemy) {
      U.orderAttack(sel, p.enemy);
      this._indicator('attack', p.enemy.cx, p.enemy.cy, 0, true, p.enemy);
      this.audio?.radio('attack', sel[0].cx, sel[0].cy, sel[0].faction);
      this._vibrate([10, 30, 10]);
      return;
    }
    this._indicator('move', p.wx, p.wy, p.v, p.ok);
    if (p.ok) {
      const reverse = this.reverseArmed && this._hasTank;
      U.orderMove(sel, p.wx, p.wy, { reverse });
      this.audio?.radio('move', sel[0].cx, sel[0].cy, sel[0].faction);
      this._vibrate(12);
      if (this.reverseArmed) this.armReverse(false);
    } else {
      this.audio?.radio('error', p.wx, p.wy, sel[0].faction);
      this._vibrate([18, 40, 18]);
    }
  }

  _issueAbility() {
    const p = this.preview, sq = this.abilityArmed, U = this.units;
    this.abilityArmed = null;
    this.hud?.dirty();
    if (!sq || !sq.alive || !U) return;
    if (p.ok && U.orderAbility(sq, p.wx, p.wy)) {
      this._indicator('ability', p.wx, p.wy, 0, true);
      this.audio?.radio('ability', sq.cx, sq.cy, sq.faction);
      this._vibrate([8, 20, 8]);
    } else {
      this._indicator('move', p.wx, p.wy, 0, false);
      this.audio?.radio('error', p.wx, p.wy, sq.faction);
    }
  }

  /** Arma a granada do esquadrão (botão de habilidade); o próximo toque é o alvo. */
  armAbility(sq) {
    this.abilityArmed = this.abilityArmed === sq ? null : sq;
    this.hud?.dirty();
  }

  _updatePreview(dt) {
    const p = this.preview;
    const w = this.cam.screenToWorld(p.sx, p.sy);
    p.fx = w.x; p.fy = w.y;
    const r = this.map.cover.resolve(w.x, w.y, this._res);
    p.wx = r.x; p.wy = r.y; p.ok = r.ok; p.v = r.ok ? r.v : COVER.OPEN;
    p.enemy = null;
    if (this.units && p.orders && !p.ability) p.enemy = this._squadAt(p.sx, p.sy, 1 - this.units.player);
    p.t += dt;
    // posições de cada soldado (recalculadas no máximo ~8x/s ou ao mover o dedo)
    const g = this.ghosts;
    g.t -= dt;
    const rev = this.reverseArmed && this._hasTank;
    if (this.units && p.orders && !p.ability && !p.enemy && p.ok && (g.t <= 0 || g.rev !== rev || Math.hypot(p.wx - g.x, p.wy - g.y) > 10)) {
      if (Math.hypot(p.wx - g.x, p.wy - g.y) > 3 || g.rev !== rev) {
        g.list = this.units.previewSlots(this.units.selected, p.wx, p.wy, { reverse: rev });
        g.x = p.wx; g.y = p.wy; g.rev = rev;
      }
      g.t = 0.12;
    }
    if (p.enemy || !p.ok) { g.list = null; g.x = 1e9; }
  }

  // ---------------------------------------------------------------- HUD
  _bindHud() {
    const $ = (id) => document.getElementById(id);
    const hold = (el, dir) => {
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.cam.zoomTo(this.cam.tz * (dir > 0 ? 1.35 : 1 / 1.35));
        this.zoomHold = dir;
        this.zoomHoldDelay = 0.35;
      });
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) el.addEventListener(ev, () => { this.zoomHold = 0; });
    };
    hold($('btn-zin'), 1);
    hold($('btn-zout'), -1);
    const pan = $('btn-pan');
    pan.addEventListener('click', () => {
      this.panMode = !this.panMode;
      pan.classList.toggle('on', this.panMode);
      pan.setAttribute('aria-pressed', String(this.panMode));
    });
    $('btn-home').addEventListener('click', () => {
      this.cam.moveTo(this.map.W / 2, this.map.H / 2);
      this.cam.tz = 1;
      this.cam.anchor = null;
    });
    this.fpsEl = $('fps');
    this.fpsEl.addEventListener('click', () => {
      // Auto → Alta → Média → Baixa → Auto
      const e = this.e;
      if (e.autoQuality) e.setQuality(2, true);
      else if (e.quality > 0) e.setQuality(e.quality - 1, true);
      else { e.enableAutoQuality(); e.setQuality(2); }
      this._updateFps();
    });
    for (const el of document.querySelectorAll('#hud button')) {
      el.addEventListener('contextmenu', (ev) => ev.preventDefault());
    }
  }

  /** Primeira vez que o campo de batalha aparece: esconde a dica após 10 s. */
  onGameShown() {
    if (this._shown) return;
    this._shown = true;
    setTimeout(() => document.getElementById('hint')?.classList.add('hide'), 10000);
  }

  /** (Re)desenha a base do minimapa — também ao trocar de mapa. */
  refreshMinimap() {
    const c = document.getElementById('minimap');
    const r = c.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.max(32, Math.round(r.width * dpr));
    c.height = Math.max(32, Math.round(r.height * dpr));
    const base = makeCanvas(c.width, c.height);
    this.map.drawOverview(base.getContext('2d'), c.width, c.height);
    this.mm = { c, g: c.getContext('2d'), base, dpr, dirty: true, v: { x0: 0, y0: 0, x1: 0, y1: 0 } };
  }

  onMapReady() {
    this.refreshMinimap();
    const c = this.mm.c;
    this.map.onDecal = () => { if (this.mm) this.mm.dirty = true; };
    const move = (e, smooth) => {
      const b = c.getBoundingClientRect();
      const wx = ((e.clientX - b.left) / b.width) * this.map.W, wy = ((e.clientY - b.top) / b.height) * this.map.H;
      this.cam.moveTo(wx, wy, smooth);
    };
    c.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { c.setPointerCapture(e.pointerId); } catch { /* ignora */ }
      this.mmDrag = e.pointerId;
      move(e, true);
    });
    c.addEventListener('pointermove', (e) => { if (this.mmDrag === e.pointerId) move(e, false); });
    const end = (e) => { if (this.mmDrag === e.pointerId) this.mmDrag = null; };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
  }

  _drawMinimap() {
    const m = this.mm, g = m.g, W = m.c.width, H = m.c.height;
    const sx = W / this.map.W, sy = H / this.map.H;
    g.drawImage(m.base, 0, 0);
    g.fillStyle = 'rgba(255,150,50,0.95)';
    for (const f of this.map.data.fires) { g.beginPath(); g.arc(f.x * sx, f.y * sy, 1.8 * m.dpr, 0, TAU); g.fill(); }
    // soldiers: verde = controlados pelo jogador, vermelho = inimigos, claro = selecionados
    if (this.units) {
      const r = 1.6 * m.dpr;
      this.units.boatView.minimap(g, sx, sy, m.dpr);   // LCVPs (casco cinza-naval)
      this.sectors?.minimap(g, sx, sy, m.dpr);         // pontos de captura
      for (const sq of this.units.squads) {
        g.fillStyle = sq.selected ? '#eaffb0' : sq.faction === this.units.player ? '#7fd34e' : '#ff5a3c';
        for (const s of sq.members) if (s.alive) g.fillRect(s.x * sx - r, s.y * sy - r, r * 2, r * 2);
      }
      // blindados: casco orientado + cano (destroços em cinza)
      for (const v of this.units.vehicles) {
        const c = Math.cos(v.a), sn = Math.sin(v.a), L = 4.2 * m.dpr, W = 2.6 * m.dpr;
        g.setTransform(c, sn, -sn, c, v.x * sx, v.y * sy);
        g.fillStyle = !v.alive ? '#8a8578' : 'rgba(0,0,0,0.6)';
        g.fillRect(-L - 0.8, -W - 0.8, L * 2 + 1.6, W * 2 + 1.6);
        g.fillStyle = !v.alive ? '#5a564c' : v.selected ? '#eaffb0' : v.faction === this.units.player ? '#7fd34e' : '#ff5a3c';
        g.fillRect(-L, -W, L * 2, W * 2);
        if (v.alive) {
          const ca = Math.cos(v.tr), sa = Math.sin(v.tr);
          g.transform(ca, sa, -sa, ca, 0, 0);
          g.fillRect(0, -0.6 * m.dpr, L * 1.6, 1.2 * m.dpr);
        }
        g.setTransform(1, 0, 0, 1, 0, 0);
      }
    }
    const v = this.cam.viewRect(0, m.v);
    const x0 = Math.max(0, v.x0 * sx), y0 = Math.max(0, v.y0 * sy), x1 = Math.min(W, v.x1 * sx), y1 = Math.min(H, v.y1 * sy);
    g.fillStyle = 'rgba(255,248,220,0.12)';
    g.fillRect(x0, y0, x1 - x0, y1 - y0);
    g.lineWidth = 1.3 * m.dpr;
    g.strokeStyle = 'rgba(255,248,220,0.9)';
    g.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0 - 1);
  }

  _updateFps() {
    const e = this.e;
    this.fpsEl.textContent = `${Math.round(e.stats.fps)} FPS · ${QUALITY_NAMES[e.quality]}${e.autoQuality ? ' (auto)' : ''}`;
  }

  // ------------------------------------------------------------- quadro
  update(dt) {
    this.time += dt;
    const cam = this.cam, p = this.preview, b = this.box;
    // segurar parado sem seleção → inspeção de cobertura
    if (this.mode === 'pending' && this.pointers.has(this.cmdId) && (this.holdT += dt) > HOLD_INSPECT) {
      this.mode = 'inspect';
      this._startPreview(false, false);
    }
    // rolagem pela borda enquanto arrasta uma ordem ou a caixa de seleção
    const edging = (this.mode === 'command' || this.mode === 'ability' || this.mode === 'box' || this.mode === 'strike') && !p.mouse;
    if (edging) {
      const sx = this.mode === 'box' ? b.x1 : this.mode === 'strike' ? this.strike.sx : p.sx, sy = this.mode === 'box' ? b.y1 : this.mode === 'strike' ? this.strike.sy : p.sy;
      let ex = 0, ey = 0;
      if (sx < EDGE) ex = -(1 - sx / EDGE); else if (sx > cam.viewW - EDGE) ex = 1 - (cam.viewW - sx) / EDGE;
      if (sy < EDGE) ey = -(1 - sy / EDGE); else if (sy > cam.viewH - EDGE) ey = 1 - (cam.viewH - sy) / EDGE;
      if (ex || ey) cam.panBy(-ex * 640 * dt, -ey * 640 * dt);
    }
    if (b.active) { // a origem da caixa acompanha o mundo quando a câmera rola
      const s = cam.worldToScreen(b.wx0, b.wy0);
      b.x0 = s.x; b.y0 = s.y;
    }
    if (p.active) {
      this._updatePreview(dt);
      p.alpha = Math.min(1, p.alpha + dt * 8);
    } else if (p.alpha > 0) {
      p.alpha = Math.max(0, p.alpha - dt * 4.5);
    }
    b.alpha = b.active ? Math.min(1, b.alpha + dt * 10) : Math.max(0, b.alpha - dt * 6);
    for (const ind of this.indicators) if (ind.alive && (ind.t += dt) > (ind.kind === 'ability' || ind.kind === 'move' ? 0.95 : 1.2)) ind.alive = false;
    if (this.zoomHold) {
      this.zoomHoldDelay -= dt;
      if (this.zoomHoldDelay <= 0) cam.zoomTo(cam.tz * Math.exp(this.zoomHold * 1.8 * dt));
    }
    this.mmTimer -= dt;
    if (this.mm && (cam.moved || this.mm.dirty || this.mmTimer <= 0)) { this._drawMinimap(); this.mm.dirty = false; this.mmTimer = 0.2; }
    if ((this.fpsTimer -= dt) <= 0) { this.fpsTimer = 0.5; this._updateFps(); }
    this.hud?.update(dt);
    this.callin?.update(dt);
  }

  render(ctx) {
    const ps = this.e.pixelScale;
    const p = this.preview;
    ctx.setTransform(ps, 0, 0, ps, 0, 0);
    if (p.alpha > 0.01) this._renderPreview(ctx);
    // posições de cada soldado por cima dos pontos de cobertura
    if (p.alpha > 0.01 && this.units && this.ghosts.list && p.orders) {
      this.units.view.renderGhosts(ctx, this.ghosts.list, p.alpha, this.time);
      ctx.setTransform(ps, 0, 0, ps, 0, 0);
    }
    this._renderIndicators(ctx, ps);
    if (this.strikeArmed && this.strike.down) this._renderStrike(ctx, ps);
    if (this.box.alpha > 0.01) this._renderBox(ctx);
    ctx.globalAlpha = 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  _renderBox(ctx) {
    const b = this.box;
    const x = Math.min(b.x0, b.x1), y = Math.min(b.y0, b.y1), w = Math.abs(b.x1 - b.x0), h = Math.abs(b.y1 - b.y0);
    ctx.globalAlpha = b.alpha;
    ctx.fillStyle = 'rgba(170,230,120,0.16)';
    ctx.fillRect(x, y, w, h);
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.strokeRect(x + 0.5, y + 0.5, w, h);
    ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(200,255,150,0.95)';
    ctx.strokeRect(x + 0.5, y + 0.5, w, h);
    // cantos reforçados
    const L = Math.min(14, w / 3, h / 3);
    ctx.lineWidth = 3; ctx.strokeStyle = '#d8ff9a';
    ctx.beginPath();
    for (const [cx, cy, dx, dy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
      ctx.moveTo(cx, cy + dy * L); ctx.lineTo(cx, cy); ctx.lineTo(cx + dx * L, cy);
    }
    ctx.stroke();
  }

  _renderPreview(ctx) {
    const p = this.preview, cam = this.cam, cov = this.map.cover, cs = cov.cell, z = cam.zoom;
    const hw = cam.viewW * 0.5, hh = cam.viewH * 0.5;
    const ox = cam.x + cam.ox, oy = cam.y + cam.oy;

    if (p.ability) {                               // alvo da granada
      const tx = (p.wx - ox) * z + hw, ty = (p.wy - oy) * z + hh, s = 54 * (1 + 0.06 * Math.sin(this.time * 9));
      ctx.globalAlpha = p.alpha;
      ctx.drawImage(p.ok ? this.abilitySpr : this.invalidSpr, tx - s / 2, ty - s / 2, s, s);
      this._label(ctx, p.ok ? this.labelAbility : this.labelBad, p);
      return;
    }
    if (p.enemy) {                                 // soltar aqui = atacar
      const e = p.enemy, tx = (e.cx - ox) * z + hw, ty = (e.cy - oy) * z + hh, s = 64 * (1 + 0.08 * Math.sin(this.time * 10));
      ctx.globalAlpha = p.alpha;
      ctx.drawImage(this.attackSpr, tx - s / 2, ty - s / 2, s, s);
      this._label(ctx, this.labelAttack, p);
      return;
    }

    const R = Math.max(120, 100 / z);           // raio em unidades do mundo (≥100 px na tela)
    const stride = z < 0.6 ? 2 : 1;             // menos pontos com zoom afastado
    const reveal = (p.t / 0.28) * R;            // onda que revela os pontos a partir do dedo
    const ds = clamp(3.5 + 3.5 * z, 5, 9);      // diâmetro do ponto em px
    const sw = ds * 2.8;
    const i0 = Math.max(0, Math.floor((p.fx - R) / cs)), i1 = Math.min(cov.cols - 1, Math.floor((p.fx + R) / cs));
    const j0 = Math.max(0, Math.floor((p.fy - R) / cs)), j1 = Math.min(cov.rows - 1, Math.floor((p.fy + R) / cs));
    const R2 = R * R, data = cov.data, cols = cov.cols;
    const dim = this.ghosts.list ? 0.75 : 1;
    for (let j = j0; j <= j1; j++) {
      if (j % stride) continue;
      const wy = (j + 0.5) * cs, dy = wy - p.fy;
      for (let i = i0; i <= i1; i++) {
        if (i % stride) continue;
        const v = data[j * cols + i];
        if (v === COVER.BLOCKED) continue;
        const wx = (i + 0.5) * cs, dx = wx - p.fx, d2 = dx * dx + dy * dy;
        if (d2 > R2 || d2 > reveal * reveal) continue;
        const f = 1 - d2 / R2;
        const sz = sw * (0.7 + 0.3 * f);
        ctx.globalAlpha = p.alpha * (0.22 + 0.78 * f) * dim;
        ctx.drawImage(this.dotSpr[v], (wx - ox) * z + hw - sz * 0.5, (wy - oy) * z + hh - sz * 0.5, sz, sz);
      }
    }
    // alvo no destino (já encaixado fora de obstáculos)
    const tx = (p.wx - ox) * z + hw, ty = (p.wy - oy) * z + hh;
    ctx.globalAlpha = p.alpha;
    if (p.ok) {
      const s = 46 * (1 + 0.07 * Math.sin(this.time * 8));
      ctx.drawImage(this.targetSpr[p.v], tx - s / 2, ty - s / 2, s, s);
    } else {
      ctx.drawImage(this.invalidSpr, tx - 14, ty - 14, 28, 28);
    }
    const rev = p.ok && this.reverseArmed && this._hasTank;
    this._label(ctx, rev ? this.labelReverse : p.ok ? this.labelSpr[p.v] : this.labelBad, p);
  }

  /** Rótulo acima do dedo (o polegar cobre o ponto tocado). */
  _label(ctx, lab, p) {
    const cam = this.cam, lw = lab.width / 2, lh = lab.height / 2;
    let ly = p.sy - (p.mouse ? 40 : 74) - lh;
    if (ly < 6) ly = p.sy + (p.mouse ? 26 : 44);
    const lx = clamp(p.sx - lw / 2, 6, cam.viewW - lw - 6);
    ctx.drawImage(lab, lx, ly, lw, lh);
  }

  /**
   * Mira do apoio aéreo enquanto o dedo está no mapa: corredor do rasante
   * (vindo da borda da própria facção) e o raio das bombas no ponto tocado.
   */
  _renderStrike(ctx, ps) {
    const U = this.units, d = this.strikeArmed;
    if (!U) return;
    const st = this.strike, w = this.cam.screenToWorld(st.sx, st.sy), z = this.cam.zoom;
    const ent = U.command.entries[U.player]?.[0] || { x: w.x, y: U.player ? 0 : this.map.H };
    const a = Math.atan2(w.y - ent.y, w.x - ent.x), c = Math.cos(a), s = Math.sin(a);
    const L = 360 * z, half = 22 * z, R = (d.plane === 'fw190' ? 74 : 62) * z, t = this.time;
    ctx.setTransform(c * ps, s * ps, -s * ps, c * ps, st.sx * ps, st.sy * ps);
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = 'rgba(255,150,40,0.16)';
    ctx.fillRect(-L, -half, L - R * 0.4, half * 2);
    ctx.strokeStyle = 'rgba(255,190,90,0.85)'; ctx.lineWidth = 1.5;
    ctx.setLineDash([8, 6]); ctx.lineDashOffset = -t * 40;
    ctx.strokeRect(-L, -half, L - R * 0.4, half * 2);
    ctx.setLineDash([]);
    // setas da direção de entrada
    ctx.fillStyle = 'rgba(255,214,140,0.9)';
    for (let k = 0; k < 3; k++) {
      const x = -L + 20 + ((t * 120 + k * 60) % (L - R)) ;
      ctx.beginPath(); ctx.moveTo(x + 9, 0); ctx.lineTo(x - 5, -7); ctx.lineTo(x - 5, 7); ctx.closePath(); ctx.fill();
    }
    ctx.setTransform(ps, 0, 0, ps, st.sx * ps, st.sy * ps);
    ctx.strokeStyle = 'rgba(255,90,50,0.95)'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.stroke();
    ctx.fillStyle = 'rgba(255,80,40,0.14)'; ctx.fill();
    ctx.beginPath();
    for (const [x0, y0, x1, y1] of [[-R - 10, 0, -R * 0.45, 0], [R * 0.45, 0, R + 10, 0], [0, -R - 10, 0, -R * 0.45], [0, R * 0.45, 0, R + 10]]) { ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  _renderIndicators(ctx, ps) {
    const cam = this.cam, z = cam.zoom, hw = cam.viewW * 0.5, hh = cam.viewH * 0.5;
    const ox = cam.x + cam.ox, oy = cam.y + cam.oy;
    for (const ind of this.indicators) {
      if (!ind.alive) continue;
      if (ind.sq && ind.sq.alive) { ind.wx = ind.sq.cx; ind.wy = ind.sq.cy; }
      const sx = (ind.wx - ox) * z + hw, sy = (ind.wy - oy) * z + hh, t = ind.t;
      if (!ind.ok) {
        const shake = Math.sin(t * 60) * 3 * Math.max(0, 1 - t * 3);
        ctx.setTransform(ps, 0, 0, ps, 0, 0);
        ctx.globalAlpha = Math.max(0, 1 - t / 0.9);
        ctx.drawImage(this.invalidSpr, sx - 14 + shake, sy - 14, 28, 28);
        continue;
      }
      if (ind.kind === 'attack' || ind.kind === 'ability' || ind.kind === 'strike') {
        // mira que se fecha sobre o alvo e pisca
        const k = easeOutCubic(Math.min(1, t / 0.3)), dur = ind.kind === 'ability' ? 0.95 : 1.2;
        const alpha = t < dur * 0.55 ? 1 : Math.max(0, 1 - (t - dur * 0.55) / (dur * 0.45));
        const s = 110 - 54 * k;
        ctx.setTransform(ps, 0, 0, ps, 0, 0);
        ctx.globalAlpha = alpha * (0.75 + 0.25 * Math.sin(t * 30));
        const spr = ind.kind === 'attack' ? this.attackSpr : this.abilitySpr;
        const rot = (1 - k) * 1.2, c = Math.cos(rot) * ps, sn = Math.sin(rot) * ps;
        ctx.setTransform(c, sn, -sn, c, sx * ps, sy * ps);
        ctx.drawImage(spr, -s / 2, -s / 2, s, s);
        if (ind.kind === 'attack') {
          const r = 44 - 20 * k;
          for (let q = 0; q < 3; q++) {
            const a = (q * TAU) / 3 - Math.PI / 2 + t * 2, cc = Math.cos(a), ss = Math.sin(a);
            const th = a - Math.PI / 2, ct = Math.cos(th) * ps, st = Math.sin(th) * ps;
            ctx.setTransform(ct, st, -st, ct, (sx + cc * r) * ps, (sy + ss * r) * ps);
            ctx.drawImage(this.attackChev, -9, -9, 18, 18);
          }
        }
        continue;
      }
      const k = easeOutCubic(Math.min(1, t / 0.35));
      const alpha = t < 0.45 ? 1 : Math.max(0, 1 - (t - 0.45) / 0.45);
      // onda de poeira no chão
      ctx.setTransform(ps, 0, 0, ps, 0, 0);
      const rs = 12 + 52 * k;
      ctx.globalAlpha = alpha * (1 - k) * 0.8;
      ctx.drawImage(this.ringSpr, sx - rs, sy - rs, rs * 2, rs * 2);
      // quatro setas convergindo para o ponto
      const r = 34 + (9 - 34) * k, rot = t * 1.4;
      ctx.globalAlpha = alpha;
      for (let q = 0; q < 4; q++) {
        const a = rot + (q * TAU) / 4 + TAU / 8, c = Math.cos(a), s = Math.sin(a);
        const th = a + Math.PI / 2, ct = Math.cos(th) * ps, st = Math.sin(th) * ps;
        ctx.setTransform(ct, st, -st, ct, (sx + c * r) * ps, (sy + s * r) * ps);
        ctx.drawImage(this.chevSpr[ind.v], -10, -10, 20, 20);
      }
      ctx.setTransform(ps, 0, 0, ps, 0, 0);
      const ds = 9 * (1 - 0.3 * k);
      ctx.drawImage(this.dotSpr[ind.v], sx - ds * 1.4, sy - ds * 1.4, ds * 2.8, ds * 2.8);
    }
  }
}
