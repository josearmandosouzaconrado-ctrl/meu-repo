/*
 * map/water.js — água do interior (Carentan): rio Douve, canal e pântanos
 * alagados. Os dados vêm do gerador (determinístico) e viram uma máscara em
 * grade (célula de 8 u): 0 = seco, 1 = raso (pântano: infantaria vadeia,
 * blindados não entram), 2 = fundo (rio/canal: bloqueado, só pelas pontes).
 * A máscara é calculada uma vez no gerador — também dentro do Web Worker do
 * bake — e as consultas são O(1).
 */
import { distToPolyline, pointInPoly } from '../engine.js';

export const WATER_CELL = 8;
export const WATER = { DRY: 0, SHALLOW: 1, DEEP: 2 };

/**
 * Rasteriza rios, pântanos, montículos secos, pontes e diques (estradas
 * elevadas que atravessam o alagado) numa máscara Uint8Array.
 */
export function buildWaterMask(w, W, H) {
  const c = WATER_CELL, cols = Math.ceil(W / c), rows = Math.ceil(H / c);
  const mask = new Uint8Array(cols * rows);
  const put = (bb, fn) => {
    const i0 = Math.max(0, Math.floor(bb.x0 / c)), i1 = Math.min(cols - 1, Math.floor(bb.x1 / c));
    const j0 = Math.max(0, Math.floor(bb.y0 / c)), j1 = Math.min(rows - 1, Math.floor(bb.y1 / c));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const v = fn((i + 0.5) * c, (j + 0.5) * c);
        if (v >= 0) mask[j * cols + i] = v;
      }
    }
  };
  for (const m of w.marsh) put(m.bb, (x, y) => (pointInPoly(x, y, m.poly) ? WATER.SHALLOW : -1));
  for (const h of w.mounds) put({ x0: h.x - h.r, y0: h.y - h.r, x1: h.x + h.r, y1: h.y + h.r }, (x, y) => (Math.hypot(x - h.x, y - h.y) < h.r * 0.86 ? WATER.DRY : -1));
  for (const k of w.dikes) put(k.bb, (x, y) => (distToPolyline(x, y, k.pts) < k.half ? WATER.DRY : -1));
  for (const r of w.rivers) put(r.bb, (x, y) => {
    const d = distToPolyline(x, y, r.pts);
    return d < r.half ? WATER.DEEP : d < r.half + 10 ? WATER.SHALLOW : -1;
  });
  for (const b of w.bridges) {
    const ca = Math.cos(b.a), sa = Math.sin(b.a), R = b.len / 2 + b.w;
    put({ x0: b.x - R, y0: b.y - R, x1: b.x + R, y1: b.y + R }, (x, y) => {
      const u = (x - b.x) * ca + (y - b.y) * sa, v = -(x - b.x) * sa + (y - b.y) * ca;
      return Math.abs(u) <= b.len / 2 && Math.abs(v) <= b.w / 2 ? WATER.DRY : -1;
    });
  }
  return { cols, rows, cell: c, mask };
}

/** Consulta da máscara (fora do mapa = seco). */
export function waterAt(wm, x, y) {
  const i = Math.floor(x / wm.cell), j = Math.floor(y / wm.cell);
  if (i < 0 || j < 0 || i >= wm.cols || j >= wm.rows) return 0;
  return wm.mask[j * wm.cols + i];
}
