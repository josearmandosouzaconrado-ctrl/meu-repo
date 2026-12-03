/*
 * map.js — mapa de batalha: gera o vilarejo, pré-renderiza o terreno em chunks
 * offscreen com 3 níveis de detalhe (LOD), desenha só o que está na tela,
 * mantém a grade de cobertura e a atmosfera (fumaça, fogo, poeira, nuvens).
 *
 * Custo por quadro: ~6–20 drawImage de chunks + copas visíveis. Toda a pintura
 * pesada roda num Web Worker (OffscreenCanvas → ImageBitmap): o LOD base no
 * carregamento e o LOD alto sob demanda ao aproximar a câmera, sem travar a
 * thread principal. Sem suporte a OffscreenCanvas, cai para a thread principal
 * (no máximo 1 chunk por quadro).
 */
import { makeCanvas, nextFrame, clamp } from './engine.js';
import { generateMap } from './map/generate.js';
import { createResources, makeTreeSprite, paintChunk } from './map/painters.js';
import { CoverGrid } from './map/cover.js';
import { Atmosphere } from './map/atmosphere.js';

export { COVER } from './map/cover.js';

const CH = 256;        // tamanho do chunk em unidades do mundo
const PAD = 6;         // margem do canvas de sombras (evita emendas no desfoque)
const HI_CAP = 24;     // máx. de chunks em alta resolução na memória (~25 MB)
const HI_INFLIGHT = 2; // pedidos simultâneos ao worker

export class BattleMap {
  constructor(engine, seed = 1944) {
    this.engine = engine;
    this.seed = seed;
    this.data = generateMap(seed);
    this.W = this.data.W;
    this.H = this.data.H;
    this.cover = new CoverGrid(this.W, this.H, 16);
    this.cover.build(this.data);
    this.cols = Math.ceil(this.W / CH);
    this.rows = Math.ceil(this.H / CH);
    this.base = new Array(this.cols * this.rows); // 1 px por unidade
    this.lo = new Array(this.cols * this.rows);   // 0,5 px por unidade (zoom afastado, sem serrilhado)
    this.hi = new Map();                          // 2 px por unidade (zoom próximo), cache LRU
    this.scratch = new Map();
    this.res = null;
    this.trees = this.data.trees.filter((t) => !t.broken);
    this.atmo = new Atmosphere(engine, this.data);
    this.frameNo = 0;
    this.worker = null;
    this.pending = new Set();
    this.bakeMode = 'main';
    this._v = { x0: 0, y0: 0, x1: 0, y1: 0 };
  }

  async load(progress = () => {}) {
    for (const t of this.trees) t.sprite = makeTreeSprite(t, 2);
    progress(0.08);
    if (typeof OffscreenCanvas !== 'undefined' && typeof Worker !== 'undefined') {
      try {
        await this._loadViaWorker(progress);
        this.bakeMode = 'worker';
        return;
      } catch (err) {
        console.warn('Bake no worker indisponível; usando a thread principal.', err);
        this.worker?.terminate();
        this.worker = null;
      }
    }
    await this._loadMain(progress);
  }

  _loadViaWorker(progress) {
    return new Promise((resolve, reject) => {
      const n = this.cols * this.rows;
      let got = 0;
      const w = (this.worker = new Worker(new URL('./map/bake-worker.js', import.meta.url), { type: 'module' }));
      const timer = setTimeout(() => reject(new Error('tempo esgotado')), 45000);
      w.onerror = (e) => { clearTimeout(timer); reject(e.error || new Error(e.message || 'erro no worker')); };
      w.onmessage = (e) => {
        const m = e.data;
        if (m.type === 'base') {
          this.base[m.i] = m.bmp;
          this.lo[m.i] = m.lo;
          progress(0.08 + (0.92 * ++got) / n);
          if (got === n) {
            clearTimeout(timer);
            w.onmessage = (ev) => this._onWorker(ev.data);
            w.onerror = (ev) => console.error('worker:', ev.message);
            resolve();
          }
        } else if (m.type === 'error') {
          clearTimeout(timer);
          reject(new Error(m.message));
        }
      };
      w.postMessage({ type: 'init', seed: this.seed, CH, PAD, cols: this.cols, rows: this.rows });
    });
  }

  _onWorker(m) {
    if (m.type === 'hi') {
      this.pending.delete(m.i);
      if (this.hi.size >= HI_CAP) this._evictHi();
      this.hi.set(m.i, { c: m.bmp, used: this.frameNo });
    } else if (m.type === 'hi-fail') {
      this.pending.delete(m.i);
    }
  }

  _evictHi() {
    let oldK = -1, oldU = Infinity;
    for (const [k, h] of this.hi) if (h.used < oldU) { oldU = h.used; oldK = k; }
    const h = this.hi.get(oldK);
    if (h && h.c.close) h.c.close(); // libera a memória da GPU do ImageBitmap
    this.hi.delete(oldK);
    return h;
  }

  async _loadMain(progress) {
    this.res = createResources();
    const n = this.cols * this.rows;
    let last = performance.now();
    for (let i = 0; i < n; i++) {
      const c = makeCanvas(CH, CH);
      this._bake(i, 1, c);
      this.base[i] = c;
      const l = makeCanvas(CH / 2, CH / 2), g = l.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(c, 0, 0, CH / 2, CH / 2);
      this.lo[i] = l;
      if (performance.now() - last > 40) {
        progress(0.08 + (0.92 * (i + 1)) / n);
        await nextFrame();
        last = performance.now();
      }
    }
    progress(1);
  }

  _scratchFor(scale) {
    let s = this.scratch.get(scale);
    if (!s) {
      const px = Math.ceil((CH + PAD * 2) * scale);
      s = makeCanvas(px, px);
      this.scratch.set(scale, s);
    }
    return s;
  }

  _bake(i, scale, canvas) {
    const cx = i % this.cols, cy = (i / this.cols) | 0;
    const ctx = canvas.getContext('2d', { alpha: false });
    const q = { x0: cx * CH, y0: cy * CH, x1: (cx + 1) * CH, y1: (cy + 1) * CH };
    ctx.setTransform(scale, 0, 0, scale, -q.x0 * scale, -q.y0 * scale);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none';
    paintChunk(ctx, this.data, this.res, q, scale, this._scratchFor(scale), PAD);
  }

  _bakeHi(i) {
    let c = null;
    if (this.hi.size >= HI_CAP) {
      let oldK = -1, oldU = Infinity;
      for (const [k, h] of this.hi) if (h.used < oldU) { oldU = h.used; oldK = k; }
      if (oldU >= this.frameNo) return; // todos em uso neste quadro
      c = this.hi.get(oldK).c;
      this.hi.delete(oldK);
    } else {
      c = makeCanvas(CH * 2, CH * 2);
    }
    this._bake(i, 2, c);
    this.hi.set(i, { c, used: this.frameNo });
  }

  update(dt) { this.atmo.update(dt); }

  coverAt(x, y) { return this.cover.at(x, y); }

  renderGround(ctx) {
    const e = this.engine, cam = e.camera, ps = e.pixelScale, s = ps * cam.zoom;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const ox = e.width * 0.5 * ps - cam.x * s, oy = e.height * 0.5 * ps - cam.y * s;
    const v = cam.viewRect(0, this._v);
    const cx0 = clamp(Math.floor(v.x0 / CH), 0, this.cols - 1), cx1 = clamp(Math.floor(v.x1 / CH), 0, this.cols - 1);
    const cy0 = clamp(Math.floor(v.y0 / CH), 0, this.rows - 1), cy1 = clamp(Math.floor(v.y1 / CH), 0, this.rows - 1);
    const tier = s > 1.5 ? 2 : s < 0.7 ? 0 : 1;
    let want = -1, wantD = Infinity;
    for (let cy = cy0; cy <= cy1; cy++) {
      const Y0 = Math.floor(oy + cy * CH * s), Y1 = Math.floor(oy + (cy + 1) * CH * s);
      for (let cx = cx0; cx <= cx1; cx++) {
        const i = cy * this.cols + cx;
        let img = tier === 0 ? this.lo[i] : this.base[i];
        if (tier === 2) {
          const h = this.hi.get(i);
          if (h) { h.used = this.frameNo; img = h.c; }
          else {
            const dx = (cx + 0.5) * CH - cam.x, dy = (cy + 0.5) * CH - cam.y, d2 = dx * dx + dy * dy;
            if (d2 < wantD) { wantD = d2; want = i; }
          }
        }
        const X0 = Math.floor(ox + cx * CH * s), X1 = Math.floor(ox + (cx + 1) * CH * s);
        ctx.drawImage(img, X0, Y0, X1 - X0, Y1 - Y0);
      }
    }
    if (want >= 0) {
      if (!this.worker) this._bakeHi(want);
      else if (!this.pending.has(want) && this.pending.size < HI_INFLIGHT) {
        this.pending.add(want);
        this.worker.postMessage({ type: 'hi', i: want });
      }
    }
    this.frameNo++;
  }

  renderCanopy(ctx) {
    this.engine.worldTransform(ctx);
    const v = this.engine.camera.viewRect(40, this._v);
    for (const t of this.trees) {
      const R = t.sprite.R;
      if (t.x + R < v.x0 || t.x - R > v.x1 || t.y + R < v.y0 || t.y - R > v.y1) continue;
      ctx.drawImage(t.sprite.canvas, t.x - R, t.y - R, R * 2, R * 2);
    }
  }

  /** Visão geral do mapa (minimapa), desenhada uma única vez. */
  drawOverview(g, w, h) {
    const sx = w / this.W, sy = h / this.H;
    g.imageSmoothingQuality = 'high';
    for (let i = 0; i < this.base.length; i++) {
      const cx = i % this.cols, cy = (i / this.cols) | 0;
      g.drawImage(this.lo[i], cx * CH * sx, cy * CH * sy, CH * sx + 0.5, CH * sy + 0.5);
    }
    for (const t of this.trees) {
      const R = t.sprite.R;
      g.drawImage(t.sprite.canvas, (t.x - R) * sx, (t.y - R) * sy, R * 2 * sx, R * 2 * sy);
    }
  }
}
