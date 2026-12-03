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
 *
 * Costa (map/coast.js): o mesmo terreno se estende ao sul até o mar; a água
 * funda é bloqueada na grade, a faixa rasa é vadeável e a arrebentação é
 * animada por cima do chão pré-renderizado (map/surf.js).
 *
 * Dois mapas (generateMap(seed, kind)): 'normandy' (costa + vilarejo) e
 * 'carentan' (map/carentan.js: estrada elevada sobre pântanos, rio Douve e
 * canal com pontes, cidade densa, ferrovia). A máscara de água (map/water.js)
 * marca pântano raso (infantaria vadeia, blindados não) e rio fundo (bloqueado
 * fora das pontes). reset(kind) regenera tudo no lugar, no worker.
 */
import { makeCanvas, nextFrame, clamp } from './engine.js';
import { generateMap } from './map/generate.js';
import { createResources, makeTreeSprite, paintChunk } from './map/painters.js';
import { CoverGrid, COVER } from './map/cover.js';
import { NavGrid } from './map/nav.js';
import { Atmosphere } from './map/atmosphere.js';
import { Surf } from './map/surf.js';
import { isWater, isDeep, shoreY } from './map/coast.js';
import { waterAt } from './map/water.js';

export { COVER } from './map/cover.js';
export { COAST, shoreY, duneY, wetY } from './map/coast.js';

const CH = 256;        // tamanho do chunk em unidades do mundo
const PAD = 6;         // margem do canvas de sombras (evita emendas no desfoque)
const HI_CAP = 24;     // máx. de chunks em alta resolução na memória (~25 MB)
const HI_INFLIGHT = 2; // pedidos simultâneos ao worker

export class BattleMap {
  constructor(engine, seed = 1944, kind = 'normandy') {
    this.engine = engine;
    this.seed = seed;
    this.canopyFade = null;      // (x, y, r) => bool — unidades sob a copa
    this.onDecal = null;
    this.surf = new Surf(engine);
    this.worker = null;
    this.bakeMode = 'main';
    this._v = { x0: 0, y0: 0, x1: 0, y1: 0 };
    this._setup(kind);
  }

  /** Gera o terreno do tipo pedido (dados, grades, caches vazios). */
  _setup(kind) {
    this.kind = kind;
    this.data = generateMap(this.seed, kind);
    this.W = this.data.W;
    this.H = this.data.H;
    this.water = this.data.water ? this.data.water.grid : null; // máscara do rio/pântano (Carentan)
    this.cover = new CoverGrid(this.W, this.H, 16);
    this.cover.build(this.data);
    this.nav = new NavGrid(this.cover);
    this.vnav = new NavGrid(this._vehicleGrid()); // blindados: obstáculos dilatados (casco largo)
    this.decals = [];            // crateras novas, carimbadas no chão pré-renderizado
    this.tracks = [];            // marcas de esteira (anel limitado: as mais antigas somem no re-bake)
    this.trackHead = 0;
    this.cols = Math.ceil(this.W / CH);
    this.rows = Math.ceil(this.H / CH);
    this.base = new Array(this.cols * this.rows); // 1 px por unidade
    this.lo = new Array(this.cols * this.rows);   // 0,5 px por unidade (zoom afastado, sem serrilhado)
    this.hi = new Map();                          // 2 px por unidade (zoom próximo), cache LRU
    this.scratch = this.scratch || new Map();
    this.res = null;
    this.trees = this.data.trees.filter((t) => !t.broken);
    this.atmo = new Atmosphere(this.engine, this.data);
    this.frameNo = 0;
    this.pending = new Set();
  }

  /**
   * Troca de mapa (capítulo/escaramuça): libera as texturas do mapa anterior,
   * gera o novo terreno e refaz o bake (no worker). Quem guarda referência ao
   * BattleMap (unidades, interface) continua válido.
   */
  async reset(kind, progress = () => {}) {
    this.worker?.terminate();
    this.worker = null;
    for (const h of this.hi.values()) h.c.close?.();
    for (const b of [...this.base, ...this.lo]) b?.close?.();
    this._setup(kind);
    await this.load(progress);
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
      w.postMessage({ type: 'init', seed: this.seed, kind: this.kind, CH, PAD, cols: this.cols, rows: this.rows });
    });
  }

  _onWorker(m) {
    if (m.type === 'hi') {
      this.pending.delete(m.i);
      if (this.hi.size >= HI_CAP) this._evictHi();
      const h = { c: m.bmp, used: this.frameNo };
      this.hi.set(m.i, h);
      this._applyDecals(m.i, 2, h, 'c');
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
    const h = { c, used: this.frameNo };
    this.hi.set(i, h);
    this._applyDecals(i, 2, h, 'c');
  }

  /**
   * Grade de navegação dos blindados: qualquer célula vizinha (3×3) de um
   * obstáculo também bloqueia — o centro do tanque fica a ≥ 1,5 célula das
   * paredes, então o casco passa nas ruas mas não atravessa casas/muros.
   */
  _vehicleGrid() {
    const c = this.cover, cols = c.cols, rows = c.rows, src = c.data, data = new Uint8Array(src.length);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        let v = src[j * cols + i];
        if (v !== COVER.BLOCKED && this.water && this._wetCell(i, j)) v = COVER.BLOCKED;
        if (v !== COVER.BLOCKED) {
          for (let dj = -1; dj <= 1 && v !== COVER.BLOCKED; dj++) {
            for (let di = -1; di <= 1; di++) {
              const ii = i + di, jj = j + dj;
              if (ii < 0 || jj < 0 || ii >= cols || jj >= rows || src[jj * cols + ii] === COVER.BLOCKED || (this.water && this._wetCell(ii, jj))) { v = COVER.BLOCKED; break; }
            }
          }
        }
        data[j * cols + i] = v;
      }
    }
    return { cols, rows, cell: c.cell, data };
  }

  /** Célula da grade de cobertura sobre água (pântano ou rio): blindados não entram. */
  _wetCell(i, j) {
    const c = this.cover.cell;
    return waterAt(this.water, (i + 0.5) * c, (j + 0.5) * c) > 0;
  }

  update(dt) {
    this.atmo.update(dt);
    this.surf.update(dt);
    this.nav.update(2500); // A* com orçamento fixo de nós por passo
    this.vnav.update(1500);
  }

  // ------------------------------------------------------------- decalques
  /** Garante um canvas gravável em holder[key] (ImageBitmap → canvas). */
  _writable(holder, key, px) {
    const img = holder[key];
    if (img && img.getContext) return img;
    const c = makeCanvas(px, px);
    c.getContext('2d', { alpha: false }).drawImage(img, 0, 0, px, px);
    if (img && img.close) img.close();
    holder[key] = c;
    return c;
  }

  _stampInto(canvas, i, scale, list) {
    const cx = i % this.cols, cy = (i / this.cols) | 0;
    const g = canvas.getContext('2d');
    g.setTransform(scale, 0, 0, scale, -cx * CH * scale, -cy * CH * scale);
    for (const d of list) {
      if (d.a) {
        const c = Math.cos(d.a) * scale, s = Math.sin(d.a) * scale;
        g.setTransform(c, s, -s, c, (d.x - cx * CH) * scale, (d.y - cy * CH) * scale);
        g.drawImage(d.img, -d.r, -d.r, d.r * 2, d.r * 2);
        g.setTransform(scale, 0, 0, scale, -cx * CH * scale, -cy * CH * scale);
      } else g.drawImage(d.img, d.x - d.r, d.y - d.r, d.r * 2, d.r * 2);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  _chunksOf(x, y, r, fn) {
    const i0 = clamp(Math.floor((x - r) / CH), 0, this.cols - 1), i1 = clamp(Math.floor((x + r) / CH), 0, this.cols - 1);
    const j0 = clamp(Math.floor((y - r) / CH), 0, this.rows - 1), j1 = clamp(Math.floor((y + r) / CH), 0, this.rows - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * this.cols + i, i, j);
  }

  _applyDecals(i, scale, holder, key) {
    const cx = i % this.cols, cy = (i / this.cols) | 0;
    const inside = (d) => d.x + d.r > cx * CH && d.x - d.r < (cx + 1) * CH && d.y + d.r > cy * CH && d.y - d.r < (cy + 1) * CH;
    const list = this.tracks.filter(inside).concat(this.decals.filter(inside)); // rastros por baixo das crateras
    if (!list.length) return;
    this._stampInto(this._writable(holder, key, CH * scale), i, scale, list);
  }

  /**
   * Carimba uma cratera/queimadura permanente no terreno (todos os LODs).
   * Custo único por explosão; nada é redesenhado por quadro.
   */
  stampDecal(x, y, r, img, a = 0) {
    const d = { x, y, r, img, a };
    this.decals.push(d);
    this._chunksOf(x, y, r, (i) => {
      this._stampInto(this._writable(this.base, i, CH), i, 1, [d]);
      this._stampInto(this._writable(this.lo, i, CH / 2), i, 0.5, [d]);
      const h = this.hi.get(i);
      if (h) this._stampInto(this._writable(h, 'c', CH * 2), i, 2, [d]);
    });
    if (this.onDecal) this.onDecal();
  }

  /**
   * Marca de esteira: carimbada uma vez nos LODs do chão (custo fixo, nada por
   * quadro). Não suja o minimapa. Guarda no máximo MAX_TRACKS marcas para
   * reaplicar quando um chunk de alta resolução é refeito; as mais antigas
   * somem nesse momento (desvanecimento natural dos rastros antigos).
   */
  stampTrack(x, y, r, img, a) {
    const MAX_TRACKS = 1600;
    let d;
    if (this.tracks.length < MAX_TRACKS) { d = { x, y, r, img, a }; this.tracks.push(d); }
    else { d = this.tracks[this.trackHead]; d.x = x; d.y = y; d.r = r; d.img = img; d.a = a; this.trackHead = (this.trackHead + 1) % MAX_TRACKS; }
    this._chunksOf(x, y, r, (i) => {
      this._stampInto(this._writable(this.base, i, CH), i, 1, [d]);
      this._stampInto(this._writable(this.lo, i, CH / 2), i, 0.5, [d]);
      const h = this.hi.get(i);
      if (h) this._stampInto(this._writable(h, 'c', CH * 2), i, 2, [d]);
    });
  }

  coverAt(x, y) { return this.cover.at(x, y); }

  /** Água (rasa ou funda) — soldados vadeiam mais devagar; explosões viram colunas d'água. */
  isWater(x, y) { return this.water ? waterAt(this.water, x, y) > 0 : isWater(x, y); }
  isDeep(x, y) { return this.water ? waterAt(this.water, x, y) === 2 : isDeep(x, y); }
  shoreY(x) { return shoreY(x); }
  get hasCoast() { return !!this.data.coast; }

  /** Arrebentação animada (camada logo acima do chão) — só no mapa com costa. */
  renderSurf(ctx) { if (this.data.coast) this.surf.render(ctx); else this.surf.level = 0; }

  renderGround(ctx) {
    const e = this.engine, cam = e.camera, ps = e.pixelScale, s = ps * cam.zoom;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const ox = e.width * 0.5 * ps - (cam.x + cam.ox) * s, oy = e.height * 0.5 * ps - (cam.y + cam.oy) * s;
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
        if (!img) continue; // troca de mapa em andamento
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
      // copa fica translúcida quando há soldados embaixo
      const target = this.canopyFade && this.canopyFade(t.x, t.y, t.r) ? 0.38 : 1;
      t.alpha = t.alpha === undefined ? 1 : t.alpha + (target - t.alpha) * 0.15;
      ctx.globalAlpha = t.alpha;
      ctx.drawImage(t.sprite.canvas, t.x - R, t.y - R, R * 2, R * 2);
    }
    ctx.globalAlpha = 1;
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
