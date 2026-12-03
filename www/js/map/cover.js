/*
 * map/cover.js — grade de cobertura (estilo Company of Heroes).
 * Cada célula guarda o melhor tipo de proteção disponível naquele ponto:
 *   OPEN (campo aberto) < LIGHT (crateras, arbustos, entulho) < HEAVY (muros,
 *   sacos de areia, trincheiras) < BLOCKED (dentro de um obstáculo).
 * Costa: água funda é BLOCKED; a faixa rasa é aberta (vadeável). Ouriços checos,
 * estacas e capim-das-dunas dão cobertura leve; quebra-mar e casamata, pesada.
 * Calculada uma única vez; consultas são O(1).
 */
import { distToSeg, distToPolyline, pointInPoly } from '../engine.js';
import { deepY } from './coast.js';
import { waterAt, WATER } from './water.js';

export const COVER = { OPEN: 0, LIGHT: 1, HEAVY: 2, BLOCKED: 3 };

export class CoverGrid {
  constructor(w, h, cell = 16) {
    this.cell = cell;
    this.cols = Math.ceil(w / cell);
    this.rows = Math.ceil(h / cell);
    this.data = new Uint8Array(this.cols * this.rows);
    this.tall = new Uint8Array(this.cols * this.rows); // paredes altas: bloqueiam linha de tiro
  }

  /** Aplica `fn(x, y)` aos centros de célula dentro do retângulo, mantendo o maior valor. */
  _area(x0, y0, x1, y1, fn) {
    const c = this.cell;
    const i0 = Math.max(0, Math.floor(x0 / c)), i1 = Math.min(this.cols - 1, Math.floor(x1 / c));
    const j0 = Math.max(0, Math.floor(y0 / c)), j1 = Math.min(this.rows - 1, Math.floor(y1 / c));
    for (let j = j0; j <= j1; j++) {
      const py = (j + 0.5) * c;
      for (let i = i0; i <= i1; i++) {
        const v = fn((i + 0.5) * c, py);
        const k = j * this.cols + i;
        if (v > this.data[k]) this.data[k] = v;
      }
    }
  }

  _circle(x, y, rBlock, rCover, value) {
    this._area(x - rCover, y - rCover, x + rCover, y + rCover, (px, py) => {
      const d = Math.hypot(px - x, py - y);
      return d <= rBlock ? COVER.BLOCKED : d <= rCover ? value : 0;
    });
  }

  build(d) {
    const { BLOCKED: B, HEAVY: H, LIGHT: L } = COVER;
    const c = this.cell;
    const markTall = (x0, y0, x1, y1, fn) => {
      const i0 = Math.max(0, Math.floor(x0 / c)), i1 = Math.min(this.cols - 1, Math.floor(x1 / c));
      const j0 = Math.max(0, Math.floor(y0 / c)), j1 = Math.min(this.rows - 1, Math.floor(y1 / c));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (fn((i + 0.5) * c, (j + 0.5) * c)) this.tall[j * this.cols + i] = 1;
    };
    for (const w of d.walls) {
      if (w.h < 28) continue; // muros baixos: cobertura, mas não bloqueiam o tiro
      markTall(w.bb.x0, w.bb.y0, w.bb.x1, w.bb.y1, (x, y) => distToSeg(x, y, w.ax, w.ay, w.bx, w.by) <= w.t / 2 + 1);
    }
    for (const b of d.blocks) markTall(b.bb.x0, b.bb.y0, b.bb.x1, b.bb.y1, (x, y) => pointInPoly(x, y, b.poly));
    for (const w of d.walls) {
      const R = w.t / 2 + 20;
      this._area(w.bb.x0 - R, w.bb.y0 - R, w.bb.x1 + R, w.bb.y1 + R, (x, y) => {
        const dd = distToSeg(x, y, w.ax, w.ay, w.bx, w.by);
        return dd <= w.t / 2 + 2 ? B : dd <= R ? H : 0;
      });
    }
    for (const b of d.blocks) {
      const R = b.size * 0.7 + 20;
      this._area(b.x - R, b.y - R, b.x + R, b.y + R, (x, y) => (pointInPoly(x, y, b.poly) ? B : Math.hypot(x - b.x, y - b.y) <= R ? H : 0));
    }
    for (const s of d.bagSets) {
      const c = s.centers;
      for (let i = 0; i < c.length; i += 2) this._circle(c[i], c[i + 1], 6, 24, H);
    }
    const f = d.fountain;
    if (f) this._circle(f.x, f.y, f.r + 2, f.r + 20, H);
    for (const t of d.trenches) {
      this._area(t.bb.x0, t.bb.y0, t.bb.x1, t.bb.y1, (x, y) => (distToPolyline(x, y, t.pts) <= t.half + 1 ? H : 0));
    }
    for (const c of d.craters) this._circle(c.x, c.y, -1, c.r * 0.85, L);
    for (const b of d.bushes) {
      const bl = b.blobs;
      for (let i = 0; i < bl.length; i += 3) {
        const x = b.hedge ? bl[i] : b.x + bl[i], y = b.hedge ? bl[i + 1] : b.y + bl[i + 1];
        this._circle(x, y, -1, bl[i + 2] + 8, L);
      }
    }
    for (const r of d.rubble) if (r.r >= 7) this._circle(r.x, r.y, -1, r.r + 4, L);
    for (const t of d.trees) this._circle(t.x, t.y, 5, 22, L);
    if (d.coast) {
      for (const h of d.hedgehogs) this._circle(h.x, h.y, 4, h.s + 12, L);
      for (const st of d.stakes) this._circle(st.x, st.y, -1, 11, L);
      for (const m of d.marram) if (m.r > 6.5) this._circle(m.x, m.y, -1, m.r + 5, L);
      // água funda: ninguém entra (a faixa rasa continua livre)
      for (let i = 0; i < this.cols; i++) {
        const px = (i + 0.5) * c, j0 = Math.max(0, Math.floor(deepY(px) / c));
        for (let j = j0; j < this.rows; j++) if ((j + 0.5) * c > deepY(px)) this.data[j * this.cols + i] = B;
      }
    }
    if (d.water) {
      // rio/canal: água funda bloqueada (só se atravessa pelas pontes); pântano raso é aberto (vadeável)
      const wm = d.water.grid;
      for (let j = 0; j < this.rows; j++) {
        for (let i = 0; i < this.cols; i++) {
          if (waterAt(wm, (i + 0.5) * c, (j + 0.5) * c) === WATER.DEEP) this.data[j * this.cols + i] = B;
        }
      }
    }
    for (const fl of d.fallen) {
      this._area(fl.bb.x0, fl.bb.y0, fl.bb.x1, fl.bb.y1, (x, y) => {
        const dd = distToSeg(x, y, fl.x, fl.y, fl.ex, fl.ey);
        return dd <= fl.w * 0.5 ? B : dd <= 18 ? L : 0;
      });
    }
  }

  /**
   * Linha de tiro livre? Paredes altas e torres bloqueiam; os primeiros/últimos
   * 14 u são ignorados (quem está colado num muro atira por cima/pela janela).
   */
  los(x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy);
    if (L < 30) return true;
    const n = Math.ceil(L / 6), c = this.cell;
    for (let k = 1; k < n; k++) {
      const d = (k / n) * L;
      if (d < 14 || d > L - 14) continue;
      const x = x0 + (dx * d) / L, y = y0 + (dy * d) / L;
      const i = Math.floor(x / c), j = Math.floor(y / c);
      if (i >= 0 && j >= 0 && i < this.cols && j < this.rows && this.tall[j * this.cols + i]) return false;
    }
    return true;
  }

  getCell(i, j) {
    if (i < 0 || j < 0 || i >= this.cols || j >= this.rows) return COVER.BLOCKED;
    return this.data[j * this.cols + i];
  }

  at(x, y) { return this.getCell(Math.floor(x / this.cell), Math.floor(y / this.cell)); }

  /**
   * Ponto de ordem válido mais próximo: se (x,y) cair dentro de um obstáculo,
   * encaixa na célula livre mais próxima (até `maxCells`). Escreve em `out`.
   */
  resolve(x, y, out, maxCells = 2) {
    const c = this.cell;
    const i = Math.floor(x / c), j = Math.floor(y / c);
    const v = this.getCell(i, j);
    out.x = x; out.y = y; out.v = v; out.ok = v !== COVER.BLOCKED;
    if (out.ok) return out;
    let best = Infinity;
    for (let dj = -maxCells; dj <= maxCells; dj++) {
      for (let di = -maxCells; di <= maxCells; di++) {
        const vv = this.getCell(i + di, j + dj);
        if (vv === COVER.BLOCKED) continue;
        const cx = (i + di + 0.5) * c, cy = (j + dj + 0.5) * c;
        const d2 = (cx - x) * (cx - x) + (cy - y) * (cy - y);
        if (d2 < best) { best = d2; out.x = cx; out.y = cy; out.v = vv; out.ok = true; }
      }
    }
    return out;
  }
}
