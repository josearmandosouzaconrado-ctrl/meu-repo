/*
 * map/bake-worker.js — pré-renderiza os chunks do terreno fora da thread
 * principal (OffscreenCanvas). Regenera o mapa a partir da mesma semente
 * (geração determinística) e devolve ImageBitmaps transferíveis, sem cópia.
 * Assim, aproximar a câmera nunca trava o jogo enquanto o LOD alto é pintado.
 */
import { generateMap } from './generate.js';
import { createResources, paintChunk } from './painters.js';

let d = null, res = null, CH = 256, PAD = 6, cols = 1;
const scratch = new Map();
const queue = [];
let busy = false;

function scratchFor(scale) {
  let s = scratch.get(scale);
  if (!s) {
    const px = Math.ceil((CH + PAD * 2) * scale);
    s = new OffscreenCanvas(px, px);
    scratch.set(scale, s);
  }
  return s;
}

function bake(i, scale) {
  const cx = i % cols, cy = (i / cols) | 0;
  const c = new OffscreenCanvas(CH * scale, CH * scale);
  const ctx = c.getContext('2d', { alpha: false });
  const q = { x0: cx * CH, y0: cy * CH, x1: (cx + 1) * CH, y1: (cy + 1) * CH };
  ctx.setTransform(scale, 0, 0, scale, -q.x0 * scale, -q.y0 * scale);
  paintChunk(ctx, d, res, q, scale, scratchFor(scale), PAD);
  return c;
}

function pump() {
  if (busy || !queue.length) return;
  busy = true;
  const i = queue.shift();
  try {
    const bmp = bake(i, 2).transferToImageBitmap();
    postMessage({ type: 'hi', i, bmp }, [bmp]);
  } catch (err) {
    postMessage({ type: 'hi-fail', i, message: String(err && err.message) });
  }
  busy = false;
  setTimeout(pump, 0);
}

onmessage = (e) => {
  const m = e.data;
  try {
    if (m.type === 'init') {
      CH = m.CH; PAD = m.PAD; cols = m.cols;
      d = generateMap(m.seed, m.kind);
      res = createResources();
      const n = m.cols * m.rows;
      for (let i = 0; i < n; i++) {
        const c = bake(i, 1);
        const lo = new OffscreenCanvas(CH / 2, CH / 2), g = lo.getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.drawImage(c, 0, 0, CH / 2, CH / 2);
        const bmp = c.transferToImageBitmap(), lbmp = lo.transferToImageBitmap();
        postMessage({ type: 'base', i, bmp, lo: lbmp }, [bmp, lbmp]);
      }
    } else if (m.type === 'hi') {
      if (!queue.includes(m.i)) queue.push(m.i);
      pump();
    } else if (m.type === 'cancel') {
      queue.length = 0;
    }
  } catch (err) {
    postMessage({ type: 'error', message: String(err && err.stack || err) });
  }
};
