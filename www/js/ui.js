/*
 * ui.js — entrada 100% touch e HUD.
 *
 * Gestos (Pointer Events, sem depender de mouse/teclado):
 *  • 1 dedo (tocar/arrastar)  → prévia de ordem de mover com pontos de cobertura
 *                               (verde = pesada, amarelo = leve, vermelho = aberto);
 *                               ao soltar, indicador animado no destino.
 *                               Arrastar até a borda da tela rola a câmera.
 *  • 2 dedos                  → arrastar a câmera + pinça para zoom (ancorado nos dedos).
 *  • Botões laterais          → zoom +/− (segure para zoom contínuo), modo "mão"
 *                               (1 dedo passa a arrastar a câmera) e centralizar.
 *  • Minimapa                 → tocar/arrastar move a câmera.
 * Mouse (testes no PC): roda = zoom, botão direito/meio = arrastar.
 */
import { COVER } from './map/cover.js';
import { clamp, easeOutCubic, makeCanvas, TAU } from './engine.js';

const COVER_COLORS = ['#e8483a', '#f4c430', '#3fd46a']; // aberto, leve, pesada
const COVER_LABELS = ['CAMPO ABERTO', 'COBERTURA LEVE', 'COBERTURA PESADA'];
const DRAG_THRESHOLD = 10;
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
    this.pointers = new Map();
    this.mode = 'idle'; // idle | command | pan | pinch | blocked
    this.panMode = false;
    this.time = 0;
    this.preview = { active: false, sx: 0, sy: 0, fx: 0, fy: 0, wx: 0, wy: 0, v: 0, ok: true, t: 0, alpha: 0, mouse: false };
    this._res = { x: 0, y: 0, v: 0, ok: true };
    this.indicators = Array.from({ length: 8 }, () => ({ alive: false, wx: 0, wy: 0, t: 0, v: 0, ok: true }));
    this.vel = { x: 0, y: 0, t: 0 };
    this.pinch = null;
    this.zoomHold = 0;
    this.zoomHoldDelay = 0;
    this.fpsTimer = 0;
    this.mm = null;
    this._buildSprites();
    this._bindCanvas();
    this._bindHud();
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
    this.labelSpr = [label(COVER_LABELS[0], COVER_COLORS[0], warn), label(COVER_LABELS[1], COVER_COLORS[1], shield(false)), label(COVER_LABELS[2], COVER_COLORS[2], shield(true))];
    this.labelBad = label('POSIÇÃO INVÁLIDA', COVER_COLORS[0], warn);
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

  _down(e) {
    e.preventDefault();
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* ignora */ }
    if (e.pointerType === 'touch') this._tryFullscreen();
    const p = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, lx: e.clientX, ly: e.clientY, lt: e.timeStamp };
    this.pointers.set(e.pointerId, p);
    const n = this.pointers.size;
    const cam = this.cam;
    if (n === 1) {
      cam.vx = cam.vy = 0;
      this.vel.x = this.vel.y = 0;
      if (e.pointerType === 'mouse' && e.button !== 0) { this.mode = 'pan'; cam.held = true; return; }
      if (this.panMode) { this.mode = 'pan'; cam.held = true; return; }
      this.mode = 'command';
      this.cmdId = e.pointerId;
      const pv = this.preview;
      pv.active = true; pv.sx = e.clientX; pv.sy = e.clientY; pv.t = 0; pv.mouse = e.pointerType === 'mouse';
      this._updatePreview(0);
    } else if (n === 2) {
      this.preview.active = false; // segundo dedo cancela a ordem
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

  _move(e) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    p.lx = p.x; p.ly = p.y;
    p.x = e.clientX; p.y = e.clientY;
    const dt = Math.max(1, e.timeStamp - p.lt) / 1000;
    p.lt = e.timeStamp;
    const cam = this.cam;
    if (this.mode === 'command' && e.pointerId === this.cmdId) {
      this.preview.sx = p.x; this.preview.sy = p.y;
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
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.delete(e.pointerId);
    const cam = this.cam;
    if (this.mode === 'command' && e.pointerId === this.cmdId) {
      if (!cancel && this.preview.active) { this._updatePreview(0); this._issueOrder(); }
      this.preview.active = false;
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

  _issueOrder() {
    const p = this.preview;
    const ind = this.indicators.find((i) => !i.alive) || this.indicators[0];
    ind.alive = true; ind.t = 0; ind.wx = p.wx; ind.wy = p.wy; ind.v = p.v; ind.ok = p.ok;
    if (p.ok) this.e.bus.emit('command:move', { x: p.wx, y: p.wy, cover: p.v });
    try { navigator.vibrate?.(p.ok ? 12 : [18, 40, 18]); } catch { /* sem vibração */ }
  }

  _updatePreview(dt) {
    const p = this.preview;
    const w = this.cam.screenToWorld(p.sx, p.sy);
    p.fx = w.x; p.fy = w.y;
    const r = this.map.cover.resolve(w.x, w.y, this._res);
    p.wx = r.x; p.wy = r.y; p.ok = r.ok; p.v = r.ok ? r.v : COVER.OPEN;
    p.t += dt;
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

  setLoading(p) {
    const bar = document.getElementById('loading-bar');
    if (bar) bar.style.width = Math.round(p * 100) + '%';
  }

  hideLoading() {
    const el = document.getElementById('loading');
    el.classList.add('done');
    setTimeout(() => el.remove(), 700);
    setTimeout(() => document.getElementById('hint')?.classList.add('hide'), 8000);
  }

  onMapReady() {
    const c = document.getElementById('minimap');
    const r = c.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(r.width * dpr);
    c.height = Math.round(r.height * dpr);
    const base = makeCanvas(c.width, c.height);
    this.map.drawOverview(base.getContext('2d'), c.width, c.height);
    this.mm = { c, g: c.getContext('2d'), base, dpr, dirty: true, v: { x0: 0, y0: 0, x1: 0, y1: 0 } };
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
    const cam = this.cam, p = this.preview;
    if (this.mode === 'command' && p.active && !p.mouse) {
      let ex = 0, ey = 0;
      if (p.sx < EDGE) ex = -(1 - p.sx / EDGE); else if (p.sx > cam.viewW - EDGE) ex = 1 - (cam.viewW - p.sx) / EDGE;
      if (p.sy < EDGE) ey = -(1 - p.sy / EDGE); else if (p.sy > cam.viewH - EDGE) ey = 1 - (cam.viewH - p.sy) / EDGE;
      if (ex || ey) cam.panBy(-ex * 640 * dt, -ey * 640 * dt);
    }
    if (p.active) {
      this._updatePreview(dt);
      p.alpha = Math.min(1, p.alpha + dt * 8);
    } else if (p.alpha > 0) {
      p.alpha = Math.max(0, p.alpha - dt * 4.5);
    }
    for (const ind of this.indicators) if (ind.alive && (ind.t += dt) > 0.95) ind.alive = false;
    if (this.zoomHold) {
      this.zoomHoldDelay -= dt;
      if (this.zoomHoldDelay <= 0) cam.zoomTo(cam.tz * Math.exp(this.zoomHold * 1.8 * dt));
    }
    if (this.mm && (cam.moved || this.mm.dirty)) { this._drawMinimap(); this.mm.dirty = false; }
    if ((this.fpsTimer -= dt) <= 0) { this.fpsTimer = 0.5; this._updateFps(); }
  }

  render(ctx) {
    const ps = this.e.pixelScale;
    ctx.setTransform(ps, 0, 0, ps, 0, 0);
    if (this.preview.alpha > 0.01) this._renderPreview(ctx);
    this._renderIndicators(ctx, ps);
    ctx.globalAlpha = 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  _renderPreview(ctx) {
    const p = this.preview, cam = this.cam, cov = this.map.cover, cs = cov.cell, z = cam.zoom;
    const R = Math.max(120, 100 / z);           // raio em unidades do mundo (≥100 px na tela)
    const stride = z < 0.6 ? 2 : 1;             // menos pontos com zoom afastado
    const reveal = (p.t / 0.28) * R;            // onda que revela os pontos a partir do dedo
    const ds = clamp(3.5 + 3.5 * z, 5, 9);      // diâmetro do ponto em px
    const sw = ds * 2.8;
    const hw = cam.viewW * 0.5, hh = cam.viewH * 0.5;
    const i0 = Math.max(0, Math.floor((p.fx - R) / cs)), i1 = Math.min(cov.cols - 1, Math.floor((p.fx + R) / cs));
    const j0 = Math.max(0, Math.floor((p.fy - R) / cs)), j1 = Math.min(cov.rows - 1, Math.floor((p.fy + R) / cs));
    const R2 = R * R, data = cov.data, cols = cov.cols;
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
        ctx.globalAlpha = p.alpha * (0.22 + 0.78 * f);
        ctx.drawImage(this.dotSpr[v], (wx - cam.x) * z + hw - sz * 0.5, (wy - cam.y) * z + hh - sz * 0.5, sz, sz);
      }
    }
    // alvo no destino (já encaixado fora de obstáculos)
    const tx = (p.wx - cam.x) * z + hw, ty = (p.wy - cam.y) * z + hh;
    ctx.globalAlpha = p.alpha;
    if (p.ok) {
      const s = 46 * (1 + 0.07 * Math.sin(this.time * 8));
      ctx.drawImage(this.targetSpr[p.v], tx - s / 2, ty - s / 2, s, s);
    } else {
      ctx.drawImage(this.invalidSpr, tx - 14, ty - 14, 28, 28);
    }
    // rótulo acima do dedo (o polegar cobre o ponto tocado)
    const lab = p.ok ? this.labelSpr[p.v] : this.labelBad;
    const lw = lab.width / 2, lh = lab.height / 2;
    let ly = p.sy - (p.mouse ? 40 : 74) - lh;
    if (ly < 6) ly = p.sy + (p.mouse ? 26 : 44);
    const lx = clamp(p.sx - lw / 2, 6, cam.viewW - lw - 6);
    ctx.drawImage(lab, lx, ly, lw, lh);
  }

  _renderIndicators(ctx, ps) {
    const cam = this.cam, z = cam.zoom, hw = cam.viewW * 0.5, hh = cam.viewH * 0.5;
    for (const ind of this.indicators) {
      if (!ind.alive) continue;
      const sx = (ind.wx - cam.x) * z + hw, sy = (ind.wy - cam.y) * z + hh, t = ind.t;
      if (!ind.ok) {
        const shake = Math.sin(t * 60) * 3 * Math.max(0, 1 - t * 3);
        ctx.setTransform(ps, 0, 0, ps, 0, 0);
        ctx.globalAlpha = Math.max(0, 1 - t / 0.9);
        ctx.drawImage(this.invalidSpr, sx - 14 + shake, sy - 14, 28, 28);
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
