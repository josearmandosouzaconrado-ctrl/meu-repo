/*
 * engine.js — núcleo do jogo.
 * Loop com passo fixo, câmera tática (pan/zoom suave com inércia), canvas com
 * resolução adaptativa, controle automático de qualidade, sistema de partículas
 * com pool (sem alocações no loop) e utilidades matemáticas/geométricas.
 */

// ---------------------------------------------------------------- matemática
export const TAU = Math.PI * 2;
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
/** Fator de suavização exponencial independente da taxa de quadros. */
export const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
export const easeOutCubic = (t) => 1 - (1 - t) * (1 - t) * (1 - t);
export function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

// ------------------------------------------------------ iluminação global
/** Deslocamento da sombra por unidade de altura (sol da tarde vindo do noroeste). */
export const SUN = { x: 0.62, y: 0.46 };
/** Direção (normalizada) de onde a luz vem. */
export const LIGHT_DIR = { x: -0.8, y: -0.6 };

// ---------------------------------------------- aleatoriedade determinística
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class RNG {
  constructor(seed = 1) { this.next = mulberry32(seed); }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return a + Math.floor(this.next() * (b - a + 1)); }
  chance(p) { return this.next() < p; }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  /** Aproximação de normal padrão (média 0, desvio 1). */
  gauss() { return (this.next() + this.next() + this.next() + this.next() - 2) * 1.7320508; }
}

/** Hash inteiro → [0,1). Puro: mesma entrada, mesma saída (texturas sem emenda). */
export function hash2(x, y, seed = 0) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Ruído de valor periódico (período `p` em células) — texturas que repetem sem emenda. */
export function tileNoise(x, y, p, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const x0 = ((xi % p) + p) % p, y0 = ((yi % p) + p) % p;
  const x1 = (x0 + 1) % p, y1 = (y0 + 1) % p;
  const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// ----------------------------------------------------------------- geometria
export function distToSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = ax + dx * t - px, qy = ay + dy * t - py;
  return Math.sqrt(qx * qx + qy * qy);
}

export function distToPolyline(px, py, pts) {
  let m = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const d = distToSeg(px, py, a.x, a.y, b.x, b.y);
    if (d < m) m = d;
  }
  return m;
}

export function pointInPoly(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > py) !== (b.y > py) && px < ((b.x - a.x) * (py - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function bboxOf(pts, pad = 0) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) {
    if (p.x < x0) x0 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.x > x1) x1 = p.x;
    if (p.y > y1) y1 = p.y;
  }
  return { x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad };
}
export const bbCircle = (x, y, r) => ({ x0: x - r, y0: y - r, x1: x + r, y1: y + r });
export const bbHit = (a, b) => a.x0 <= b.x1 && a.x1 >= b.x0 && a.y0 <= b.y1 && a.y1 >= b.y0;

/** Suaviza uma polilinha com Catmull-Rom (passa pelos pontos de controle). */
export function smoothPath(raw, steps = 8) {
  const p = raw.map((q) => (Array.isArray(q) ? { x: q[0], y: q[1] } : q));
  const out = [];
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[Math.max(0, i - 1)], p1 = p[i], p2 = p[i + 1], p3 = p[Math.min(p.length - 1, i + 2)];
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      out.push({
        x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  out.push({ x: p[p.length - 1].x, y: p[p.length - 1].y });
  return out;
}

/** Polilinha deslocada lateralmente (positivo = lado esquerdo da direção). */
export function offsetLine(pts, off) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let tx = b.x - a.x, ty = b.y - a.y;
    const l = Math.hypot(tx, ty) || 1;
    tx /= l; ty /= l;
    out.push({ x: pts[i].x - ty * off, y: pts[i].y + tx * off });
  }
  return out;
}

// ------------------------------------------------------------------- canvas
/** Canvas offscreen; funciona na thread principal e dentro de Web Workers. */
export function makeCanvas(w, h) {
  w = Math.max(1, Math.ceil(w));
  h = Math.max(1, Math.ceil(h));
  if (typeof document === 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

// ---------------------------------------------------------------- eventos
export class EventBus {
  constructor() { this.map = new Map(); }
  on(type, fn) {
    if (!this.map.has(type)) this.map.set(type, new Set());
    this.map.get(type).add(fn);
    return () => this.off(type, fn);
  }
  off(type, fn) { this.map.get(type)?.delete(fn); }
  emit(type, payload) { this.map.get(type)?.forEach((fn) => fn(payload)); }
}

// ------------------------------------------------------------------ câmera
/**
 * Câmera tática ortográfica. Coordenadas de tela em px CSS; `zoom` = px CSS por
 * unidade do mundo. Zoom suave ancorado (o ponto sob o dedo/cursor permanece
 * fixo durante a animação), pan direto com inércia e limites do mapa.
 */
export class Camera {
  constructor() {
    this.x = 0; this.y = 0; this.zoom = 1;
    this.tz = 1;          // zoom alvo
    this.anchor = null;   // { sx, sy, wx, wy } durante zoom suave
    this.goal = null;     // { x, y } deslocamento suave (minimapa/centralizar)
    this.vx = 0; this.vy = 0; // inércia em unidades do mundo/s
    this.held = false;    // dedo segurando a câmera (sem inércia)
    this.minZoom = 0.3; this.maxZoomBase = 2.6; this.maxZoom = 2.6;
    this.viewW = 1; this.viewH = 1;
    this.bounds = { x: 0, y: 0, w: 1, h: 1 };
    this.moved = true;
    this.ox = 0; this.oy = 0;            // deslocamento do tremor (só visual)
    this.shakeT = 0; this.shakeDur = 1; this.shakeAmp = 0;
    this._p = { x: 0, y: 0 };
  }

  /** Tremor de câmera (explosões). Amplitude em px de tela. */
  shake(amp, dur = 0.35) {
    const current = this.shakeT > 0 ? (this.shakeAmp * this.shakeT) / this.shakeDur : 0;
    if (amp < current) return;
    this.shakeAmp = amp;
    this.shakeT = this.shakeDur = dur;
  }

  setBounds(x, y, w, h) { this.bounds = { x, y, w, h }; this._limits(); this.clampPos(); }
  setViewport(w, h) { this.viewW = w; this.viewH = h; this._limits(); this.clampPos(); this.moved = true; }

  _limits() {
    this.minZoom = Math.max(this.viewW / this.bounds.w, this.viewH / this.bounds.h);
    this.maxZoom = Math.max(this.maxZoomBase, this.minZoom);
    this.zoom = clamp(this.zoom, this.minZoom, this.maxZoom);
    this.tz = clamp(this.tz, this.minZoom, this.maxZoom);
  }

  screenToWorld(sx, sy, out = this._p) {
    out.x = this.x + (sx - this.viewW * 0.5) / this.zoom;
    out.y = this.y + (sy - this.viewH * 0.5) / this.zoom;
    return out;
  }

  worldToScreen(wx, wy, out = this._p) {
    out.x = (wx - this.x) * this.zoom + this.viewW * 0.5;
    out.y = (wy - this.y) * this.zoom + this.viewH * 0.5;
    return out;
  }

  /** Retângulo visível no mundo (com margem). Passe `out` para não alocar. */
  viewRect(margin = 0, out = { x0: 0, y0: 0, x1: 0, y1: 0 }) {
    const hw = this.viewW / (2 * this.zoom) + margin, hh = this.viewH / (2 * this.zoom) + margin;
    out.x0 = this.x - hw; out.x1 = this.x + hw;
    out.y0 = this.y - hh; out.y1 = this.y + hh;
    return out;
  }

  /** Arrasta o conteúdo junto com o dedo (dx, dy em px de tela). */
  panBy(dx, dy) {
    const wx = dx / this.zoom, wy = dy / this.zoom;
    this.x -= wx; this.y -= wy;
    if (this.anchor) { this.anchor.wx -= wx; this.anchor.wy -= wy; }
    this.goal = null;
    this.clampPos();
    this.moved = true;
  }

  /** Zoom imediato mantendo o ponto de tela (sx, sy) sobre o mesmo ponto do mundo. */
  setZoomAt(sx, sy, z) {
    z = clamp(z, this.minZoom, this.maxZoom);
    const w = this.screenToWorld(sx, sy);
    const wx = w.x, wy = w.y;
    this.zoom = this.tz = z;
    this.anchor = null;
    this.x = wx - (sx - this.viewW * 0.5) / z;
    this.y = wy - (sy - this.viewH * 0.5) / z;
    this.clampPos();
    this.moved = true;
  }

  /** Zoom suave ancorado em (sx, sy) — padrão: centro da tela. */
  zoomTo(z, sx = this.viewW * 0.5, sy = this.viewH * 0.5) {
    this.tz = clamp(z, this.minZoom, this.maxZoom);
    const w = this.screenToWorld(sx, sy);
    this.anchor = { sx, sy, wx: w.x, wy: w.y };
    this.goal = null;
  }

  moveTo(x, y, smooth = true) {
    this.vx = this.vy = 0;
    if (smooth) { this.goal = { x, y }; this.anchor = null; return; }
    this.goal = null;
    this.x = x; this.y = y;
    if (this.anchor) this.anchor = null;
    this.clampPos();
    this.moved = true;
  }

  fling(vx, vy) {
    const max = 3000 / this.zoom;
    this.vx = clamp(vx, -max, max);
    this.vy = clamp(vy, -max, max);
  }

  update(dt) {
    if (!this.held && (this.vx !== 0 || this.vy !== 0)) {
      this.x += this.vx * dt; this.y += this.vy * dt;
      const f = Math.exp(-4.5 * dt);
      this.vx *= f; this.vy *= f;
      if (this.vx * this.vx + this.vy * this.vy < 4) this.vx = this.vy = 0;
      this.moved = true;
    }
    if (this.tz !== this.zoom) {
      const d = this.tz - this.zoom;
      if (Math.abs(d) < 0.0005 * this.tz) this.zoom = this.tz;
      else this.zoom += d * damp(13, dt);
      if (this.anchor) {
        this.x = this.anchor.wx - (this.anchor.sx - this.viewW * 0.5) / this.zoom;
        this.y = this.anchor.wy - (this.anchor.sy - this.viewH * 0.5) / this.zoom;
      }
      this.moved = true;
    } else {
      this.anchor = null;
    }
    if (this.shakeT > 0) {
      this.shakeT = Math.max(0, this.shakeT - dt);
      const a = (this.shakeAmp * this.shakeT) / this.shakeDur / this.zoom;
      this.ox = (Math.random() * 2 - 1) * a;
      this.oy = (Math.random() * 2 - 1) * a;
      this.moved = true;
    } else if (this.ox || this.oy) { this.ox = this.oy = 0; }
    if (this.goal) {
      const k = damp(7, dt);
      this.x += (this.goal.x - this.x) * k;
      this.y += (this.goal.y - this.y) * k;
      if (Math.abs(this.goal.x - this.x) + Math.abs(this.goal.y - this.y) < 0.5) this.goal = null;
      this.moved = true;
    }
    this.clampPos();
  }

  clampPos() {
    const hw = this.viewW / (2 * this.zoom), hh = this.viewH / (2 * this.zoom);
    const b = this.bounds;
    const nx = hw * 2 >= b.w ? b.x + b.w / 2 : clamp(this.x, b.x + hw, b.x + b.w - hw);
    const ny = hh * 2 >= b.h ? b.y + b.h / 2 : clamp(this.y, b.y + hh, b.y + b.h - hh);
    if (nx !== this.x) { this.x = nx; this.vx = 0; }
    if (ny !== this.y) { this.y = ny; this.vy = 0; }
  }
}

// --------------------------------------------------------------- partículas
/**
 * Sistema de partículas em "structure of arrays" com capacidade fixa:
 * nenhuma alocação durante o jogo. Remoção por troca com o último elemento.
 */
export class ParticleSystem {
  constructor(capacity, sprites, { additive = false } = {}) {
    this.cap = capacity;
    this.n = 0;
    this.sprites = sprites;
    this.additive = additive;
    const F = () => new Float32Array(capacity);
    this.x = F(); this.y = F(); this.vx = F(); this.vy = F();
    this.age = F(); this.life = F(); this.s0 = F(); this.s1 = F(); this.a = F();
    this.drag = F(); this.wind = F(); this.lift = F();
    this.spr = new Uint8Array(capacity);
  }

  /**
   * @param drag  taxa com que a velocidade tende ao vento
   * @param wind  quanto o vento arrasta a partícula (0..1+)
   * @param lift  aceleração constante em -y (sugere altura / subida)
   */
  spawn(x, y, vx, vy, life, s0, s1, alpha, spr, drag = 0.5, wind = 0, lift = 0) {
    if (this.n >= this.cap) return -1;
    const i = this.n++;
    this.x[i] = x; this.y[i] = y; this.vx[i] = vx; this.vy[i] = vy;
    this.age[i] = 0; this.life[i] = life; this.s0[i] = s0; this.s1[i] = s1;
    this.a[i] = alpha; this.spr[i] = spr; this.drag[i] = drag; this.wind[i] = wind; this.lift[i] = lift;
    return i;
  }

  update(dt, wx = 0, wy = 0) {
    let i = 0;
    while (i < this.n) {
      const age = this.age[i] + dt;
      if (age >= this.life[i]) { this._kill(i); continue; }
      this.age[i] = age;
      const k = Math.min(1, this.drag[i] * dt), w = this.wind[i];
      this.vx[i] += (wx * w - this.vx[i]) * k;
      this.vy[i] += (wy * w - this.vy[i]) * k + this.lift[i] * dt;
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
      i++;
    }
  }

  _kill(i) {
    const j = --this.n;
    if (i === j) return;
    this.x[i] = this.x[j]; this.y[i] = this.y[j]; this.vx[i] = this.vx[j]; this.vy[i] = this.vy[j];
    this.age[i] = this.age[j]; this.life[i] = this.life[j]; this.s0[i] = this.s0[j]; this.s1[i] = this.s1[j];
    this.a[i] = this.a[j]; this.spr[i] = this.spr[j]; this.drag[i] = this.drag[j];
    this.wind[i] = this.wind[j]; this.lift[i] = this.lift[j];
  }

  clear() { this.n = 0; }

  /** Desenha em coordenadas do mundo (transformação já aplicada). */
  render(ctx, view) {
    if (this.n === 0) return;
    ctx.globalCompositeOperation = this.additive ? 'lighter' : 'source-over';
    for (let i = 0; i < this.n; i++) {
      const t = this.age[i] / this.life[i];
      const e = 1 - (1 - t) * (1 - t);
      const size = this.s0[i] + (this.s1[i] - this.s0[i]) * e;
      const h = size * 0.5, x = this.x[i], y = this.y[i];
      if (x + h < view.x0 || x - h > view.x1 || y + h < view.y0 || y - h > view.y1) continue;
      const fade = t < 0.12 ? t / 0.12 : (1 - t) / 0.88;
      ctx.globalAlpha = this.a[i] * fade;
      ctx.drawImage(this.sprites[this.spr[i]], x - h, y - h, size, size);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
}

// ------------------------------------------------------------------- engine
const QUALITY_SCALE = [1.0, 1.25, 1.5];   // teto de px de dispositivo por px CSS
const QUALITY_DENSITY = [0.35, 0.6, 1.0]; // multiplicador de partículas

export class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
    this.camera = new Camera();
    this.bus = new EventBus();
    this.fixedStep = 1 / 60;
    this.acc = 0;
    this.time = 0;
    this.frame = 0;
    this.fixed = [];
    this.variable = [];
    this.layers = [];
    this.quality = 2;
    this.autoQuality = true;
    this.maxAutoQuality = 2;
    this.pixelScale = 1;
    this.width = 1; this.height = 1;
    this.stats = { fps: 60, interval: 16.7, work: 0 };
    this._adapt = { slow: 0, grace: 3 };
    this.running = false;
    this._loop = this._loop.bind(this);

    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.running = false;
      else if (!this.running && this._started) this.start();
    });
    this.resize();
  }

  get density() { return QUALITY_DENSITY[this.quality]; }

  addFixed(fn) { this.fixed.push(fn); }
  addUpdate(fn) { this.variable.push(fn); }
  addLayer(order, fn) {
    this.layers.push({ order, fn });
    this.layers.sort((a, b) => a.order - b.order);
  }

  setQuality(q, manual = false) {
    q = clamp(q | 0, 0, 2);
    if (manual) this.autoQuality = false;
    if (q === this.quality) return;
    this.quality = q;
    this.resize();
    this._adapt.grace = 2;
    this.bus.emit('quality', q);
  }

  enableAutoQuality() {
    this.autoQuality = true;
    this.maxAutoQuality = 2;
    this._adapt.slow = 0;
    this._adapt.grace = 3;
  }

  resize() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    const dpr = window.devicePixelRatio || 1;
    this.pixelScale = Math.min(dpr, QUALITY_SCALE[this.quality]);
    this.width = w; this.height = h;
    this.canvas.width = Math.round(w * this.pixelScale);
    this.canvas.height = Math.round(h * this.pixelScale);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.ctx.imageSmoothingEnabled = true;
    this.camera.setViewport(w, h);
    this.bus.emit('resize', { w, h });
  }

  /** Transformação mundo → pixels do canvas. */
  worldTransform(ctx = this.ctx) {
    const c = this.camera, s = this.pixelScale * c.zoom;
    ctx.setTransform(s, 0, 0, s, this.width * 0.5 * this.pixelScale - (c.x + c.ox) * s, this.height * 0.5 * this.pixelScale - (c.y + c.oy) * s);
  }

  /** Transformação em px CSS de tela (HUD desenhado no canvas). */
  screenTransform(ctx = this.ctx) {
    ctx.setTransform(this.pixelScale, 0, 0, this.pixelScale, 0, 0);
  }

  start() {
    if (this.running) return;
    this._started = true;
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame(this._loop);
  }

  /** Pausa o laço (menu principal aberto): nada de simulação nem desenho. */
  stop() {
    this._started = false;
    this.running = false;
  }

  _loop(now) {
    if (!this.running) return;
    requestAnimationFrame(this._loop);
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (dt > 0.1) dt = 0.1;
    if (dt < 0) dt = 0;
    const t0 = performance.now();

    // simulação em passo fixo (determinística)
    this.acc += dt;
    let steps = 0;
    while (this.acc >= this.fixedStep && steps < 5) {
      for (const fn of this.fixed) fn(this.fixedStep);
      this.acc -= this.fixedStep;
      this.time += this.fixedStep;
      steps++;
    }
    if (steps === 5) this.acc = 0;

    // apresentação (taxa variável: 60/90/120 Hz)
    this.camera.update(dt);
    for (const fn of this.variable) fn(dt);
    const ctx = this.ctx;
    for (const l of this.layers) l.fn(ctx);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    this.camera.moved = false;
    this.frame++;
    const s = this.stats;
    s.work += (performance.now() - t0 - s.work) * 0.05;
    s.interval += (dt * 1000 - s.interval) * 0.05;
    s.fps = 1000 / s.interval;
    this._autoQuality(dt);
  }

  /** Reduz resolução/efeitos se o aparelho não sustentar ~60 FPS. */
  _autoQuality(dt) {
    const a = this._adapt;
    if (!this.autoQuality) return;
    if (a.grace > 0) { a.grace -= dt; return; }
    if (this.stats.interval > 19.5) a.slow += dt;
    else a.slow = Math.max(0, a.slow - dt * 0.5);
    if (a.slow > 2.5 && this.quality > 0) {
      a.slow = 0;
      this.maxAutoQuality = this.quality - 1; // não volta a subir: evita oscilação
      this.stats.interval = 16.7;
      this.setQuality(this.quality - 1);
    }
  }
}
