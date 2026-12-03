/*
 * map/painters.js — renderização procedural em alta definição do terreno.
 * Usado SOMENTE no pré-cozimento (bake) dos chunks em canvas offscreen; nada
 * daqui roda por quadro. Cada função recebe o retângulo do chunk `q` (mundo) e
 * desenha apenas o que o intersecta. Pintura pura/determinística.
 *
 * Ordem: chão → texturas → campos → estradas → trincheira → pisos → crateras →
 * esteiras → granulação → sombras projetadas (suavizadas) → objetos com altura.
 * Costa: areia das dunas e da praia, areia molhada, mar (cor pela profundidade,
 * cristas, bancos de areia, espuma na arrebentação), capim, ouriços checos,
 * estacas com minas, arame farpado e a casamata — tudo no bake.
 */
import { makeCanvas, hash2, tileNoise, RNG, TAU, bbHit, offsetLine, clamp, SUN, LIGHT_DIR } from '../engine.js';
import { COAST, shoreY, wetY, duneFootY, grassY } from './coast.js';
import { paintWater, paintBridges, paintRails, paintReed } from './paint-water.js';

const SHADOW_REACH = 150 * Math.hypot(SUN.x, SUN.y) + 36;
const LVL = [0.74, 0.86, 0.96, 1.06, 1.16];
const BRICK = [138, 76, 56];
const BAG_BASE = ['#6f5f40', '#7d6b4a', '#8a7853'];
const BAG_HI = ['#94825c', '#a08e66', '#ad9b72'];
const SHARDS = ['#94503a', '#7d432f', '#ab6044'];
const CLODS = ['#3f3223', '#5c4a33', '#76623f'];
const SAND_CLODS = ['#8d7a58', '#a8946c', '#6f5f45'];
const FIELD = {
  plowed: { base: '#5a4834', dark: 'rgba(48,37,24,0.85)', light: 'rgba(124,102,72,0.55)', sp: 6, w1: 2.6, w2: 1.5 },
  wheat: { base: '#958447', dark: 'rgba(118,102,50,0.8)', light: 'rgba(198,180,110,0.45)', sp: 4, w1: 1.6, w2: 1.0 },
  meadow: { base: '#5f6c38', dark: 'rgba(70,82,40,0.6)', light: 'rgba(130,140,80,0.35)', sp: 10, w1: 4, w2: 3 },
};
const PATCH = { mud: [[58, 46, 30], 0.6], dirt: [[118, 98, 68], 0.45], burn: [[28, 25, 20], 0.6] };
export const TREE_PALETTES = [
  ['#24311a', '#384a24', '#536833', '#7c8c4a'], // verão
  ['#2c3419', '#434e26', '#616a36', '#8a8c52'], // oliva
  ['#382d16', '#584822', '#7b6830', '#a08a45'], // outono
  ['#221e15', '#383121', '#4e4430', '#685a3b'], // chamuscada
];

// ------------------------------------------------------------- utilidades
const _cc = new Map();
export function tone(c, f = 1, a = 1) {
  const k = c[0] * 1e6 + c[1] * 1e3 + c[2] + '|' + f + '|' + a;
  let s = _cc.get(k);
  if (!s) {
    s = `rgba(${clamp(Math.round(c[0] * f), 0, 255)},${clamp(Math.round(c[1] * f), 0, 255)},${clamp(Math.round(c[2] * f), 0, 255)},${a})`;
    _cc.set(k, s);
  }
  return s;
}

function fillPolys(ctx, a, n = 4) {
  if (!a || a.length === 0) return;
  const step = n * 2;
  ctx.beginPath();
  for (let i = 0; i < a.length; i += step) {
    ctx.moveTo(a[i], a[i + 1]);
    for (let k = 2; k < step; k += 2) ctx.lineTo(a[i + k], a[i + k + 1]);
    ctx.closePath();
  }
  ctx.fill();
}

function pathOf(pts, close = false) {
  const p = new Path2D();
  p.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) p.lineTo(pts[i].x, pts[i].y);
  if (close) p.closePath();
  return p;
}

function circle(ctx, x, y, r) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); }

function radial(ctx, x, y, r0, r1, stops) {
  const g = ctx.createRadialGradient(x, y, r0, x, y, r1);
  for (const [o, c] of stops) g.addColorStop(o, c);
  ctx.fillStyle = g;
  ctx.fillRect(x - r1, y - r1, r1 * 2, r1 * 2);
}

/** Envoltória convexa (monotone chain) de pontos planos [x0,y0,x1,y1,...]; adiciona ao path. */
function hullPath(ctx, pts) {
  const n = pts.length / 2;
  const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => pts[2 * a] - pts[2 * b] || pts[2 * a + 1] - pts[2 * b + 1]);
  const cross = (o, a, b) => (pts[2 * a] - pts[2 * o]) * (pts[2 * b + 1] - pts[2 * o + 1]) - (pts[2 * a + 1] - pts[2 * o + 1]) * (pts[2 * b] - pts[2 * o]);
  const lo = [], up = [];
  for (const i of idx) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], i) <= 0) lo.pop(); lo.push(i); }
  for (let k = idx.length - 1; k >= 0; k--) { const i = idx[k]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], i) <= 0) up.pop(); up.push(i); }
  lo.pop(); up.pop();
  const h = lo.concat(up);
  ctx.moveTo(pts[2 * h[0]], pts[2 * h[0] + 1]);
  for (let k = 1; k < h.length; k++) ctx.lineTo(pts[2 * h[k]], pts[2 * h[k] + 1]);
  ctx.closePath();
}

/** Volume de sombra de um prisma (polígono convexo de altura h): base ∪ topo deslocado. */
function extrude(ctx, flat, h) {
  const ox = SUN.x * h, oy = SUN.y * h, n = flat.length;
  const pts = new Array(n * 2);
  for (let i = 0; i < n; i++) { pts[i] = flat[i]; pts[n + i] = flat[i] + (i & 1 ? oy : ox); }
  hullPath(ctx, pts);
}

// -------------------------------------------------------------- recursos
export function createResources() {
  return { grain: makeGrain(), cobble: makeCobble() };
}

/** Granulação cinza periódica (256 px = 128 unidades do mundo). */
function makeGrain() {
  const N = 256, c = makeCanvas(N, N), g = c.getContext('2d');
  const img = g.createImageData(N, N), D = img.data;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const n = 0.42 * tileNoise(x / 32, y / 32, 8, 11) + 0.3 * tileNoise(x / 8, y / 8, 32, 12) + 0.28 * hash2(x, y, 13);
      const v = clamp(128 + (n - 0.5) * 180, 0, 255), k = (y * N + x) * 4;
      D[k] = D[k + 1] = D[k + 2] = v;
      D[k + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

function rrect(g, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Paralelepípedos periódicos (256 px = 128 unidades). */
function makeCobble() {
  const S = 2, W = 128, c = makeCanvas(W * S, W * S), g = c.getContext('2d'), rng = new RNG(777);
  g.fillStyle = '#38352e';
  g.fillRect(0, 0, W * S, W * S);
  g.scale(S, S);
  const cols = ['#6f6a60', '#646057', '#7a7468', '#5c5850', '#757062', '#6a655a', '#5f594d', '#7d7466'];
  const rowH = 8;
  const stone = (x, y, w, col) => {
    const x0 = x + 0.7, y0 = y + 0.7, w0 = w - 1.4, h0 = rowH - 1.4;
    g.fillStyle = 'rgba(0,0,0,0.35)'; rrect(g, x0 + 0.6, y0 + 0.7, w0, h0, 1.8); g.fill();
    g.fillStyle = col; rrect(g, x0, y0, w0, h0, 1.8); g.fill();
    g.fillStyle = 'rgba(255,250,235,0.13)'; rrect(g, x0 + 0.6, y0 + 0.5, w0 - 1.6, h0 * 0.45, 1.2); g.fill();
    g.fillStyle = `rgba(40,32,20,${(rng.next() * 0.25).toFixed(2)})`; rrect(g, x0, y0, w0, h0, 1.8); g.fill();
  };
  for (let r = 0; r < W / rowH; r++) {
    const ws = [];
    let sum = 0;
    while (sum < W - 12) { const w = rng.range(6, 10.5); ws.push(w); sum += w; }
    const last = W - sum;
    if (last < 5) ws[ws.length - 1] += last; else ws.push(last);
    let x = rng.range(0, W);
    for (const w of ws) {
      const col = rng.pick(cols);
      stone(x, r * rowH, w, col);
      if (x + w > W) stone(x - W, r * rowH, w, col);
      x += w;
      if (x >= W) x -= W;
    }
  }
  return c;
}

function pattern(ctx, canvas, scale) {
  const p = ctx.createPattern(canvas, 'repeat');
  if (p.setTransform) p.setTransform(new DOMMatrix([scale, 0, 0, scale, 0, 0]));
  return p;
}

/** Copa de árvore pré-renderizada (sprite), em escala S px por unidade. */
export function makeTreeSprite(t, S = 2) {
  const R = t.r + 4, size = Math.ceil(R * 2 * S);
  const c = makeCanvas(size, size), g = c.getContext('2d');
  g.setTransform(S, 0, 0, S, R * S, R * S);
  const pal = TREE_PALETTES[t.pal], b = t.blobs, rng = new RNG(t.seed);
  const layer = (col, off, sc) => {
    g.fillStyle = col;
    g.beginPath();
    for (let i = 0; i < b.length; i += 3) circle(g, b[i] + LIGHT_DIR.x * b[i + 2] * off, b[i + 1] + LIGHT_DIR.y * b[i + 2] * off, b[i + 2] * sc);
    g.fill();
  };
  layer(pal[0], 0, 1);
  layer(pal[1], 0.22, 0.78);
  layer(pal[2], 0.42, 0.44);
  for (let k = 0; k < 70; k++) {
    const a = rng.range(0, TAU), d = t.r * Math.sqrt(rng.next()) * 0.85;
    g.fillStyle = rng.chance(0.55) ? pal[3] : pal[0];
    g.globalAlpha = rng.range(0.35, 0.7);
    g.beginPath();
    circle(g, Math.cos(a) * d, Math.sin(a) * d, rng.range(0.7, 1.6));
    g.fill();
  }
  g.globalAlpha = 1;
  // volume: escurece o lado oposto à luz
  g.globalCompositeOperation = 'source-atop';
  const gr = g.createRadialGradient(LIGHT_DIR.x * t.r * 0.35, LIGHT_DIR.y * t.r * 0.35, t.r * 0.1, 0, 0, t.r * 1.1);
  gr.addColorStop(0, 'rgba(255,240,200,0.08)');
  gr.addColorStop(0.6, 'rgba(0,0,0,0)');
  gr.addColorStop(1, 'rgba(0,0,0,0.38)');
  g.fillStyle = gr;
  g.fillRect(-R, -R, R * 2, R * 2);
  return { canvas: c, R };
}

// ----------------------------------------------------------------- chão
function paintBase(ctx, d, q) {
  ctx.fillStyle = '#5b6638';
  ctx.fillRect(q.x0, q.y0, q.x1 - q.x0, q.y1 - q.y0);
  for (const b of d.blotches) {
    if (!bbHit(b.bb, q)) continue;
    radial(ctx, b.x, b.y, 0, b.r, [[0, tone(b.c, 1, b.a)], [0.55, tone(b.c, 1, b.a * 0.55)], [1, tone(b.c, 1, 0)]]);
  }
}

function paintTufts(ctx, q) {
  const cs = 11;
  const gx0 = Math.floor(q.x0 / cs) - 1, gx1 = Math.ceil(q.x1 / cs);
  const gy0 = Math.floor(q.y0 / cs) - 1, gy1 = Math.ceil(q.y1 / cs);
  const dark = new Path2D(), light = new Path2D(), peb = new Path2D();
  for (let gy = gy0; gy <= gy1; gy++) {
    for (let gx = gx0; gx <= gx1; gx++) {
      const h = hash2(gx, gy, 5);
      if (h > 0.72) continue;
      const x = (gx + hash2(gx, gy, 6)) * cs, y = (gy + hash2(gx, gy, 7)) * cs;
      const n = 2 + ((h * 4) | 0);
      for (let s = 0; s < n; s++) {
        const a = hash2(gx * 7 + s, gy, 8) * TAU, len = 2 + hash2(gx, gy * 5 + s, 9) * 3.2;
        const p = s & 1 ? light : dark;
        const ox = x + (hash2(s, gx, gy) - 0.5) * 4, oy = y + (hash2(gy, s, gx) - 0.5) * 4;
        p.moveTo(ox, oy);
        p.lineTo(ox + Math.cos(a) * len, oy + Math.sin(a) * len);
      }
      if (h < 0.05) { peb.moveTo(x + 1.3, y); peb.arc(x, y, 1.1 + h * 12, 0, TAU); }
    }
  }
  ctx.lineWidth = 1;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(40,50,24,0.55)'; ctx.stroke(dark);
  ctx.strokeStyle = 'rgba(146,150,90,0.38)'; ctx.stroke(light);
  ctx.fillStyle = 'rgba(128,122,108,0.75)'; ctx.fill(peb);
}

function paintFields(ctx, d, q) {
  for (const f of d.fields) {
    if (!bbHit(f.bb, q)) continue;
    const st = FIELD[f.kind];
    const poly = f._p || (f._p = pathOf(f.poly, true));
    ctx.save();
    ctx.clip(poly);
    ctx.fillStyle = st.base;
    ctx.fillRect(q.x0, q.y0, q.x1 - q.x0, q.y1 - q.y0);
    const dx = Math.cos(f.ang), dy = Math.sin(f.ang), nx = -dy, ny = dx;
    let o0 = Infinity, o1 = -Infinity, t0 = Infinity, t1 = -Infinity;
    for (const [cx, cy] of [[q.x0, q.y0], [q.x1, q.y0], [q.x1, q.y1], [q.x0, q.y1]]) {
      const o = cx * nx + cy * ny, t = cx * dx + cy * dy;
      o0 = Math.min(o0, o); o1 = Math.max(o1, o); t0 = Math.min(t0, t); t1 = Math.max(t1, t);
    }
    const furrow = new Path2D(), ridge = new Path2D();
    for (let i = Math.floor(o0 / st.sp) - 1; i * st.sp <= o1 + st.sp; i++) {
      const o = i * st.sp, p = hash2(i, f.id, 21) > 0.5 ? furrow : ridge;
      const w = (hash2(i, f.id, 22) - 0.5) * 1.2;
      p.moveTo(nx * (o + w) + dx * (t0 - 4), ny * (o + w) + dy * (t0 - 4));
      p.lineTo(nx * (o - w) + dx * (t1 + 4), ny * (o - w) + dy * (t1 + 4));
    }
    ctx.lineCap = 'butt';
    ctx.strokeStyle = st.dark; ctx.lineWidth = st.w1; ctx.stroke(furrow);
    ctx.strokeStyle = st.light; ctx.lineWidth = st.w2; ctx.stroke(ridge);
    ctx.restore();
    ctx.strokeStyle = 'rgba(58,66,34,0.55)';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.stroke(poly);
  }
}

function paintPatches(ctx, d, q) {
  for (const p of d.patches) {
    if (!bbHit(p.bb, q)) continue;
    const [c, a] = PATCH[p.kind];
    radial(ctx, p.x, p.y, 0, p.r, [[0, tone(c, 1, a)], [0.6, tone(c, 1, a * 0.6)], [1, tone(c, 1, 0)]]);
  }
}

function paintRoads(ctx, d, res, q, cobble) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const r of d.roads) {
    if (!bbHit(r.bb, q)) continue;
    const p = r._p || (r._p = pathOf(r.pts));
    if (r.kind === 'dirt') {
      ctx.strokeStyle = 'rgba(66,54,36,0.3)'; ctx.lineWidth = r.half * 2 + 14; ctx.stroke(p);
      ctx.strokeStyle = '#74634a'; ctx.lineWidth = r.half * 2 + 2; ctx.stroke(p);
      ctx.strokeStyle = '#827050'; ctx.lineWidth = r.half * 2 - 7; ctx.stroke(p);
      if (!r._ruts) {
        r._ruts = [-1, 1].map((s) => pathOf(offsetLine(r.pts, s * r.half * 0.42)));
        r._ridges = [-1, 1].map((s) => pathOf(offsetLine(r.pts, s * (r.half * 0.42 + 3.6))));
      }
      ctx.strokeStyle = 'rgba(56,44,28,0.5)'; ctx.lineWidth = 4.5;
      for (const rp of r._ruts) ctx.stroke(rp);
      ctx.strokeStyle = 'rgba(166,146,108,0.24)'; ctx.lineWidth = 1.6;
      for (const rp of r._ridges) ctx.stroke(rp);
      if (r.half > 20) { ctx.strokeStyle = 'rgba(84,94,50,0.38)'; ctx.lineWidth = 3.5; ctx.stroke(p); }
    } else {
      const poly = r._poly || (r._poly = pathOf(r.poly, true));
      ctx.fillStyle = cobble;
      ctx.fill(poly);
      ctx.strokeStyle = 'rgba(80,66,46,0.22)'; ctx.lineWidth = r.half * 1.1; ctx.stroke(p);
      if (!r._curbs) {
        r._curbs = [-1, 1].map((s) => pathOf(offsetLine(r.pts, s * r.half)));
        r._curbsHi = [-1, 1].map((s) => pathOf(offsetLine(r.pts, s * (r.half - 1.8))));
      }
      ctx.lineCap = 'butt';
      ctx.strokeStyle = '#4d483f'; ctx.lineWidth = 2.6;
      for (const c of r._curbs) ctx.stroke(c);
      ctx.strokeStyle = 'rgba(205,196,175,0.25)'; ctx.lineWidth = 1;
      for (const c of r._curbsHi) ctx.stroke(c);
      ctx.lineCap = 'round';
    }
  }
  const s = d.square;
  if (bbHit(s.bb, q)) {
    ctx.beginPath(); circle(ctx, s.x, s.y, s.r);
    ctx.fillStyle = cobble; ctx.fill();
    radial(ctx, s.x, s.y, s.r * 0.3, s.r, [[0, 'rgba(80,66,46,0)'], [1, 'rgba(70,58,40,0.25)']]);
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU);
    ctx.strokeStyle = '#4d483f'; ctx.lineWidth = 3; ctx.stroke();
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r - 2, 0, TAU);
    ctx.strokeStyle = 'rgba(205,196,175,0.22)'; ctx.lineWidth = 1; ctx.stroke();
  }
}

function paintTrenches(ctx, d, q) {
  for (const t of d.trenches) {
    if (!bbHit(t.bb, q)) continue;
    const p = t._p || (t._p = pathOf(t.pts));
    ctx.lineJoin = 'miter';
    ctx.lineCap = 'butt';
    ctx.strokeStyle = 'rgba(96,78,50,0.95)'; ctx.lineWidth = t.half * 2 + 18; ctx.stroke(p);   // terra escavada
    ctx.strokeStyle = 'rgba(128,106,72,0.6)'; ctx.lineWidth = t.half * 2 + 9; ctx.stroke(p);  // borda
    ctx.strokeStyle = '#2b2218'; ctx.lineWidth = t.half * 2; ctx.stroke(p);                  // fundo
    ctx.save();
    ctx.translate(2.4, 1.8);
    ctx.strokeStyle = '#44352a'; ctx.lineWidth = t.half * 2 - 6; ctx.stroke(p);              // parede iluminada
    ctx.restore();
    ctx.setLineDash([2.2, 2.8]);
    ctx.strokeStyle = '#6f5a3e'; ctx.lineWidth = t.half * 1.05; ctx.stroke(p);               // pranchas
    ctx.setLineDash([]);
  }
}

function paintFloors(ctx, d, q) {
  for (const h of d.houses) {
    if (!bbHit(h.bb, q)) continue;
    const hw = h.w / 2, hh = h.h / 2;
    ctx.save();
    ctx.translate(h.x, h.y);
    ctx.rotate(h.ang);
    ctx.beginPath();
    ctx.rect(-hw, -hh, h.w, h.h);
    ctx.clip();
    if (h.floor === 'planks') {
      ctx.fillStyle = '#3e3022'; ctx.fillRect(-hw, -hh, h.w, h.h);
      const cols = ['#5a4630', '#4f3d2a', '#63503a', '#47372a'];
      let i = 0;
      for (let y = -hh; y < hh; y += 4.6, i++) {
        ctx.fillStyle = cols[(hash2(h.id, i, 3) * 4) | 0];
        ctx.fillRect(-hw, y + 0.35, h.w, 3.9);
      }
      ctx.fillStyle = 'rgba(20,14,8,0.5)';
      i = 0;
      for (let y = -hh; y < hh; y += 4.6, i++) {
        for (let x = -hw + hash2(h.id, i, 4) * 30, k = 0; x < hw; k++) {
          ctx.fillRect(x, y + 0.35, 0.7, 3.9);
          x += 22 + hash2(h.id * 31 + k, i, 5) * 26;
        }
      }
    } else if (h.floor === 'tiles') {
      ctx.fillStyle = '#4a3226'; ctx.fillRect(-hw, -hh, h.w, h.h);
      const T = 7, cols = ['#8e5b43', '#7f5039', '#97644a', '#74493a'];
      for (let y = -hh, j = 0; y < hh; y += T, j++) {
        for (let x = -hw, i = 0; x < hw; x += T, i++) {
          const r = hash2(i + h.id * 97, j, 6);
          if (r < 0.12) continue;
          ctx.fillStyle = cols[((i + j) & 1) * 2 + (r > 0.6 ? 1 : 0)];
          ctx.fillRect(x + 0.6, y + 0.6, T - 1.2, T - 1.2);
        }
      }
    } else {
      ctx.fillStyle = '#3f3c37'; ctx.fillRect(-hw, -hh, h.w, h.h);
      const cols = ['#77736a', '#6c685f', '#827d72', '#656159'];
      for (let y = -hh, j = 0; y < hh; y += 12, j++) {
        let x = -hw - hash2(j, h.id, 7) * 10, i = 0;
        while (x < hw) {
          const w = 10 + hash2(i, j + h.id * 13, 8) * 10;
          ctx.fillStyle = cols[(hash2(i, j, 9 + h.id) * 4) | 0];
          ctx.fillRect(x + 0.8, y + 0.8, w - 1.6, 10.4);
          x += w; i++;
        }
      }
    }
    const R = Math.max(hw, hh);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
    g.addColorStop(0, 'rgba(84,76,62,0.18)');
    g.addColorStop(1, 'rgba(28,24,18,0.5)');
    ctx.fillStyle = g;
    ctx.fillRect(-hw, -hh, h.w, h.h);
    ctx.restore();
  }
  for (const s of d.scorches) {
    if (!bbHit(s.bb, q)) continue;
    radial(ctx, s.x, s.y, 0, s.r, [[0, 'rgba(14,12,10,0.72)'], [0.6, 'rgba(20,17,13,0.35)'], [1, 'rgba(20,17,13,0)']]);
  }
}

function paintCraters(ctx, d, q) {
  for (const c of d.craters) {
    if (!bbHit(c.bb, q)) continue;
    const { x, y, r, rim, id } = c, sand = !!c.sand;
    // fuligem e terra lançada pela explosão (na areia: mais clara)
    if (sand) radial(ctx, x, y, r * 0.4, r * 2.3, [[0, 'rgba(60,50,36,0.5)'], [0.45, 'rgba(90,76,52,0.22)'], [1, 'rgba(90,76,52,0)']]);
    else radial(ctx, x, y, r * 0.4, r * 2.3, [[0, 'rgba(28,24,18,0.62)'], [0.45, 'rgba(40,34,25,0.3)'], [1, 'rgba(40,34,25,0)']]);
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(34,28,20,0.2)';
    ctx.beginPath();
    for (let k = 0; k < 9; k++) {
      const a = hash2(id, k, 31) * TAU, l = r * (1.3 + hash2(id, k, 32) * 0.6);
      ctx.moveTo(x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9);
      ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    }
    ctx.lineWidth = Math.max(1.5, r * 0.2);
    ctx.stroke();
    for (let k = 0; k < 3; k++) { ctx.fillStyle = (sand ? SAND_CLODS : CLODS)[k]; fillPolys(ctx, c.clods[k]); }
    const ring = (sc) => {
      ctx.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU, rr = r * sc * rim[i];
        if (i) ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        else ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      ctx.closePath();
    };
    // borda elevada de terra revolvida (levemente iluminada a noroeste)
    ring(1.12);
    ctx.fillStyle = sand ? '#a99470' : '#54452f'; ctx.fill();
    let g = ctx.createLinearGradient(x + LIGHT_DIR.x * r, y + LIGHT_DIR.y * r, x - LIGHT_DIR.x * r, y - LIGHT_DIR.y * r);
    g.addColorStop(0, 'rgba(190,168,124,0.26)'); g.addColorStop(0.5, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.3)');
    ctx.fillStyle = g; ctx.fill();
    // bacia: parede noroeste na sombra, sudeste recebendo luz
    ring(0.8);
    g = ctx.createLinearGradient(x + LIGHT_DIR.x * r * 0.7, y + LIGHT_DIR.y * r * 0.7, x - LIGHT_DIR.x * r * 0.7, y - LIGHT_DIR.y * r * 0.7);
    if (sand) { g.addColorStop(0, '#5a4c36'); g.addColorStop(0.55, '#7d6b4e'); g.addColorStop(1, '#a28e6a'); }
    else { g.addColorStop(0, '#17110b'); g.addColorStop(0.55, '#2c2217'); g.addColorStop(1, '#4d3e2a'); }
    ctx.fillStyle = g; ctx.fill();
    radial(ctx, x + r * 0.08, y + r * 0.06, 0, r * 0.45, [[0, 'rgba(12,9,6,0.55)'], [1, 'rgba(12,9,6,0)']]);
    if (c.puddle) {
      ctx.beginPath(); ctx.ellipse(x + r * 0.1, y + r * 0.08, r * 0.36, r * 0.27, 0.3, 0, TAU);
      ctx.fillStyle = '#2c383e'; ctx.fill();
      ctx.beginPath(); ctx.ellipse(x - r * 0.02, y - r * 0.04, r * 0.16, r * 0.06, 0.3, 0, TAU);
      ctx.fillStyle = 'rgba(196,214,220,0.22)'; ctx.fill();
    }
  }
}

function paintTracks(ctx, d, q) {
  for (const t of d.tracks) {
    if (!bbHit(t.bb, q)) continue;
    if (!t._s) t._s = [-1, 1].map((s) => pathOf(offsetLine(t.pts, s * t.half)));
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    for (const p of t._s) {
      ctx.strokeStyle = 'rgba(40,32,20,0.13)'; ctx.lineWidth = 7.5; ctx.stroke(p);
      ctx.setLineDash([2.1, 2.5]);
      ctx.strokeStyle = 'rgba(36,28,18,0.3)'; ctx.lineWidth = 6; ctx.stroke(p);
      ctx.setLineDash([]);
    }
  }
}

function paintGrain(ctx, res, q) {
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha = 0.4;
  ctx.fillStyle = pattern(ctx, res.grain, 0.5);
  ctx.fillRect(q.x0, q.y0, q.x1 - q.x0, q.y1 - q.y0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

// --------------------------------------------------------------- sombras
/**
 * Desenha todos os volumes de sombra em opaco num canvas auxiliar (com margem),
 * desfoca uma vez e compõe com transparência uniforme: sombras sobrepostas não
 * escurecem em dobro e as bordas ficam suaves — tudo no bake, custo zero por quadro.
 */
function paintShadows(ctx, d, q, scale, sc, pad) {
  const g = sc.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, sc.width, sc.height);
  g.setTransform(scale, 0, 0, scale, (pad - q.x0) * scale, (pad - q.y0) * scale);
  const qq = { x0: q.x0 - SHADOW_REACH - pad, y0: q.y0 - SHADOW_REACH - pad, x1: q.x1 + pad, y1: q.y1 + pad };
  g.fillStyle = '#0a0f1c';
  g.strokeStyle = '#0a0f1c';
  g.lineCap = 'round';
  g.lineJoin = 'round';

  // prismas: muros, chaminés, torre, sacos de areia
  g.beginPath();
  for (const w of d.walls) if (bbHit(w.bb, qq)) extrude(g, w.pf, w.h);
  for (const b of d.blocks) if (bbHit(b.bb, qq)) extrude(g, b.pf, b.h);
  for (const s of d.bagSets) {
    if (!bbHit(s.bb, qq)) continue;
    for (const row of s.rows) for (const P of row.polys) extrude(g, P, row.h);
  }
  g.fill();
  // oclusão de contato na base dos muros
  g.lineWidth = 3.2;
  g.beginPath();
  for (const w of d.walls) {
    if (!bbHit(w.bb, qq)) continue;
    const p = w.pf;
    g.moveTo(p[0], p[1]); g.lineTo(p[2], p[3]); g.lineTo(p[4], p[5]); g.lineTo(p[6], p[7]); g.closePath();
  }
  g.stroke();

  // copas (flutuam: sombra deslocada pela altura) e troncos
  g.beginPath();
  for (const t of d.trees) {
    if (t.broken || !bbHit(t.bb, qq)) continue;
    const ox = t.x + SUN.x * t.h, oy = t.y + SUN.y * t.h, b = t.blobs;
    for (let i = 0; i < b.length; i += 3) circle(g, ox + b[i], oy + b[i + 1], b[i + 2] * 0.95);
  }
  const f = d.fountain;
  if (bbHit(f.bb, qq)) circle(g, f.x + SUN.x * 5, f.y + SUN.y * 5, f.r + 1);
  g.fill();
  for (const t of d.trees) {
    if (!bbHit(t.bb, qq)) continue;
    g.lineWidth = t.trunk * 2;
    g.beginPath();
    g.moveTo(t.x, t.y);
    const k = t.broken ? 10 : t.h * 0.8;
    g.lineTo(t.x + SUN.x * k, t.y + SUN.y * k);
    g.stroke();
  }
  // volumes baixos: arbustos, cercas vivas, entulho, troncos caídos
  for (const b of d.bushes) {
    if (!bbHit(b.bb, qq)) continue;
    const bl = b.blobs, ox = SUN.x * b.h, oy = SUN.y * b.h;
    for (let i = 0; i < bl.length; i += 3) {
      const x = b.hedge ? bl[i] : b.x + bl[i], y = b.hedge ? bl[i + 1] : b.y + bl[i + 1];
      g.lineWidth = bl[i + 2] * 1.9;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + ox, y + oy); g.stroke();
    }
  }
  for (const r of d.rubble) {
    if (!bbHit(r.bb, qq)) continue;
    g.lineWidth = r.r * 1.3;
    g.beginPath(); g.moveTo(r.x, r.y); g.lineTo(r.x + SUN.x * 4, r.y + SUN.y * 4); g.stroke();
  }
  for (const fl of d.fallen) {
    if (!bbHit(fl.bb, qq)) continue;
    g.lineWidth = fl.w;
    g.beginPath(); g.moveTo(fl.x + SUN.x * 4, fl.y + SUN.y * 4); g.lineTo(fl.ex + SUN.x * 4, fl.ey + SUN.y * 4); g.stroke();
  }
  // costa: ouriços checos (vigas que sobem), estacas inclinadas, estacas do arame
  if (d.coast) {
    for (const h of d.hedgehogs) {
      if (!bbHit(h.bb, qq)) continue;
      const H = h.s * 1.5;
      g.lineWidth = 2.4;
      g.beginPath();
      for (let k = 0; k < 3; k++) {
        const a = h.a + (k * TAU) / 3, ex = Math.cos(a) * h.s, ey = Math.sin(a) * h.s;
        g.moveTo(h.x - ex, h.y - ey); g.lineTo(h.x + ex + SUN.x * H, h.y + ey + SUN.y * H);
      }
      g.stroke();
    }
    g.lineWidth = 2.2;
    g.beginPath();
    for (const st of d.stakes) {
      if (!bbHit(st.bb, qq)) continue;
      const tx = st.x + Math.cos(st.a) * st.len * 0.5, ty = st.y + Math.sin(st.a) * st.len * 0.5, H = st.len * 0.8;
      g.moveTo(st.x, st.y); g.lineTo(tx + SUN.x * H, ty + SUN.y * H);
    }
    g.stroke();
    g.lineWidth = 3;
    g.beginPath();
    for (const w of d.barbed) {
      if (!bbHit(w.bb, qq)) continue;
      const p = w.pts;
      g.moveTo(p[0].x + SUN.x * 6, p[0].y + SUN.y * 6);
      for (let i = 1; i < p.length; i++) g.lineTo(p[i].x + SUN.x * 6, p[i].y + SUN.y * 6);
    }
    g.globalAlpha = 0.35; g.stroke(); g.globalAlpha = 1;
  }
  // postes e fios
  for (const p of d.poles) {
    if (!bbHit(p.bb, qq)) continue;
    g.lineWidth = 2.6;
    g.beginPath();
    if (p.broken) { g.moveTo(p.x, p.y); g.lineTo(p.x + Math.cos(p.ang) * 70 + SUN.x * 3, p.y + Math.sin(p.ang) * 70 + SUN.y * 3); }
    else {
      const tx = p.x + SUN.x * p.h, ty = p.y + SUN.y * p.h;
      g.moveTo(p.x, p.y); g.lineTo(tx, ty);
      g.moveTo(tx, ty - 7); g.lineTo(tx, ty + 7);
    }
    g.stroke();
  }
  g.lineWidth = 0.8;
  g.beginPath();
  for (const w of d.wires) {
    if (!bbHit(w.bb, qq)) continue;
    const a = w.a, b = w.b;
    for (const s of [-6, 6]) {
      g.moveTo(a.x + SUN.x * a.h, a.y + SUN.y * a.h + s);
      g.lineTo(b.x + SUN.x * b.h, b.y + SUN.y * b.h + s);
    }
  }
  g.stroke();

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 0.46;
  ctx.filter = `blur(${(1.1 * scale).toFixed(2)}px)`;
  ctx.drawImage(sc, -pad * scale, -pad * scale);
  ctx.restore();
}

// --------------------------------------------------------------- objetos
function paintBeams(ctx, d, q) {
  for (const b of d.beams) {
    if (!bbHit(b.bb, q)) continue;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.ang);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(-b.len / 2 + 1.5, -b.w / 2 + 1.2, b.len, b.w);
    ctx.fillStyle = '#211811';
    ctx.fillRect(-b.len / 2, -b.w / 2, b.len, b.w);
    ctx.fillStyle = '#3d2d1f';
    ctx.fillRect(-b.len / 2, -b.w / 2, b.len, b.w * 0.35);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    for (let x = -b.len / 2 + 3; x < b.len / 2 - 2; x += 4.5) ctx.fillRect(x, -b.w / 2, 0.8, b.w);
    ctx.restore();
  }
}

function paintShards(ctx, d, q) {
  for (const s of d.shards) {
    if (!bbHit(s.bb, q)) continue;
    for (let k = 0; k < 3; k++) { ctx.fillStyle = SHARDS[k]; fillPolys(ctx, s.g[k]); }
  }
}

function paintBushes(ctx, d, q) {
  for (const b of d.bushes) {
    if (!bbHit(b.bb, q)) continue;
    if (b.reed) { paintReed(ctx, b); continue; }
    const bl = b.blobs;
    const pass = (col, off, sc) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      for (let i = 0; i < bl.length; i += 3) {
        const x = b.hedge ? bl[i] : b.x + bl[i], y = b.hedge ? bl[i + 1] : b.y + bl[i + 1];
        circle(ctx, x + LIGHT_DIR.x * bl[i + 2] * off, y + LIGHT_DIR.y * bl[i + 2] * off, bl[i + 2] * sc);
      }
      ctx.fill();
    };
    pass('#29361a', 0, 1);
    pass('#3f5127', 0.22, 0.74);
    pass('#5e7038', 0.42, 0.38);
  }
}

function paintFallen(ctx, d, q) {
  for (const t of d.trees) {
    if (!t.broken || !bbHit(t.bb, q)) continue;
    ctx.beginPath(); circle(ctx, t.x, t.y, t.trunk * 1.5);
    ctx.fillStyle = '#4a3826'; ctx.fill();
    ctx.beginPath(); circle(ctx, t.x - 0.4, t.y - 0.4, t.trunk * 1.05);
    ctx.fillStyle = '#9a7d55'; ctx.fill();
    ctx.strokeStyle = 'rgba(70,52,32,0.7)'; ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.arc(t.x - 0.4, t.y - 0.4, t.trunk * 0.6, 0, TAU); ctx.stroke();
  }
  ctx.lineCap = 'round';
  for (const f of d.fallen) {
    if (!bbHit(f.bb, q)) continue;
    ctx.strokeStyle = '#3b2e20'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < f.br.length; i += 4) { ctx.moveTo(f.br[i], f.br[i + 1]); ctx.lineTo(f.br[i + 2], f.br[i + 3]); }
    ctx.stroke();
    if (f.leaves) {
      ctx.fillStyle = 'rgba(78,74,40,0.85)';
      ctx.beginPath();
      for (let i = 0; i < f.br.length; i += 4) circle(ctx, f.br[i + 2], f.br[i + 3], 4.5);
      ctx.fill();
    }
    ctx.strokeStyle = '#3e3022'; ctx.lineWidth = f.w;
    ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.ex, f.ey); ctx.stroke();
    ctx.strokeStyle = '#5c4934'; ctx.lineWidth = f.w * 0.38;
    ctx.beginPath();
    ctx.moveTo(f.x + LIGHT_DIR.x * f.w * 0.22, f.y + LIGHT_DIR.y * f.w * 0.22);
    ctx.lineTo(f.ex + LIGHT_DIR.x * f.w * 0.22, f.ey + LIGHT_DIR.y * f.w * 0.22);
    ctx.stroke();
  }
}

function paintWalls(ctx, d, q) {
  for (const w of d.walls) {
    if (!bbHit(w.bb, q)) continue;
    const p = w.pf;
    ctx.fillStyle = tone(w.col, 0.5);
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]); ctx.lineTo(p[2], p[3]); ctx.lineTo(p[4], p[5]); ctx.lineTo(p[6], p[7]); ctx.closePath();
    ctx.fill();
    for (let k = 0; k < 5; k++) { ctx.fillStyle = tone(w.col, LVL[k] * 0.88); fillPolys(ctx, w.sg[k]); }
    // lado iluminado x lado na sombra
    const lit = w.nx * LIGHT_DIR.x + w.ny * LIGHT_DIR.y > 0;
    const [la, lb, da, db] = lit ? [0, 2, 6, 4] : [6, 4, 0, 2];
    ctx.lineCap = 'butt';
    ctx.strokeStyle = 'rgba(255,246,225,0.42)'; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(p[la], p[la + 1]); ctx.lineTo(p[lb], p[lb + 1]); ctx.stroke();
    ctx.strokeStyle = 'rgba(12,9,6,0.5)'; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(p[da], p[da + 1]); ctx.lineTo(p[db], p[db + 1]); ctx.stroke();
  }
}

function paintBlocks(ctx, d, q) {
  for (const b of d.blocks) {
    if (!bbHit(b.bb, q)) continue;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.ang);
    const k = b.size / 2;
    if (b.kind === 'bunker') {
      paintBunker(ctx, b, k);
    } else if (b.kind === 'chimney') {
      ctx.fillStyle = '#5a3326'; ctx.fillRect(-k, -k, b.size, b.size);
      ctx.fillStyle = '#7d4836';
      for (let y = -k + 0.6, r = 0; y < k - 1; y += 3.2, r++) {
        for (let x = -k + 0.6 - (r & 1) * 2.4; x < k - 0.6; x += 4.8) {
          const x0 = Math.max(x, -k + 0.6), x1 = Math.min(x + 4.2, k - 0.6);
          if (x1 > x0) ctx.fillRect(x0, y, x1 - x0, 2.6);
        }
      }
      ctx.fillStyle = '#100c0a'; ctx.fillRect(-k * 0.42, -k * 0.42, k * 0.84, k * 0.84);
      ctx.fillStyle = 'rgba(10,8,6,0.4)'; ctx.fillRect(-k * 0.6, -k * 0.6, k * 1.2, k * 1.2);
    } else {
      ctx.fillStyle = tone(b.col, 0.5); ctx.fillRect(-k, -k, b.size, b.size);
      const inner = k * 0.62;
      ctx.fillStyle = tone(b.col, 1.0); ctx.fillRect(-k + 1, -k + 1, b.size - 2, k - inner - 1);
      ctx.fillStyle = tone(b.col, 0.88); ctx.fillRect(-k + 1, inner, b.size - 2, k - inner - 1);
      ctx.fillStyle = tone(b.col, 0.95); ctx.fillRect(-k + 1, -inner, k - inner - 1, inner * 2);
      ctx.fillStyle = tone(b.col, 0.8); ctx.fillRect(inner, -inner, k - inner - 1, inner * 2);
      ctx.fillStyle = '#1b1712'; ctx.fillRect(-inner, -inner, inner * 2, inner * 2);
      const g = ctx.createLinearGradient(-inner, -inner, inner, inner);
      g.addColorStop(0, 'rgba(0,0,0,0.5)'); g.addColorStop(1, 'rgba(120,108,90,0.25)');
      ctx.fillStyle = g; ctx.fillRect(-inner, -inner, inner * 2, inner * 2);
      ctx.fillStyle = tone(b.col, 0.7);
      for (let i = 0; i < 14; i++) {
        const x = (hash2(i, 3, 77) - 0.5) * inner * 1.6, y = (hash2(i, 4, 77) - 0.5) * inner * 1.6, s = 2 + hash2(i, 5, 77) * 4;
        ctx.fillRect(x, y, s, s * 0.7);
      }
    }
    ctx.restore();
    // arestas: as voltadas para a luz recebem brilho, as opostas escurecem
    const p = b.pf;
    for (let i = 0; i < 4; i++) {
      const ax = p[i * 2], ay = p[i * 2 + 1], bx = p[((i + 1) % 4) * 2], by = p[((i + 1) % 4) * 2 + 1];
      const lit = (by - ay) * LIGHT_DIR.x - (bx - ax) * LIGHT_DIR.y > 0;
      ctx.strokeStyle = lit ? 'rgba(255,246,225,0.38)' : 'rgba(12,9,6,0.5)';
      ctx.lineWidth = lit ? 0.9 : 1.1;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    }
  }
}

function paintFountain(ctx, d, q) {
  const f = d.fountain;
  if (!bbHit(f.bb, q)) return;
  ctx.beginPath(); circle(ctx, f.x, f.y, f.r + 2); ctx.fillStyle = '#5e594f'; ctx.fill();
  ctx.beginPath(); circle(ctx, f.x, f.y, f.r); ctx.fillStyle = '#9a948a'; ctx.fill();
  ctx.beginPath(); ctx.arc(f.x, f.y, f.r - 3, 0, TAU);
  ctx.setLineDash([6, 1.2]); ctx.strokeStyle = '#aca598'; ctx.lineWidth = 5; ctx.stroke(); ctx.setLineDash([]);
  ctx.beginPath(); circle(ctx, f.x, f.y, f.r - 6); ctx.fillStyle = '#26333a'; ctx.fill();
  const g = ctx.createLinearGradient(f.x - f.r, f.y - f.r, f.x + f.r, f.y + f.r);
  g.addColorStop(0, 'rgba(0,0,0,0.45)'); g.addColorStop(0.5, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(160,190,200,0.18)');
  ctx.fillStyle = g; ctx.fill();
  ctx.beginPath(); circle(ctx, f.x, f.y, 8); ctx.fillStyle = '#7d776c'; ctx.fill();
  ctx.beginPath(); circle(ctx, f.x - 1, f.y - 1, 5.5); ctx.fillStyle = '#9d968a'; ctx.fill();
  ctx.fillStyle = '#6d675d';
  ctx.fillRect(f.x - 2, f.y - 3, 4, 3);
  ctx.fillRect(f.x + 1, f.y + 1, 3, 2);
}

function paintRubble(ctx, d, q) {
  for (const r of d.rubble) {
    if (!bbHit(r.bb, q)) continue;
    radial(ctx, r.x, r.y, 0, r.r * 1.2, [[0, tone(r.col, 0.62, 0.55)], [1, tone(r.col, 0.62, 0)]]);
    for (let k = 0; k < 5; k++) { ctx.fillStyle = tone(r.col, LVL[k] * 0.8); fillPolys(ctx, r.g[k]); }
    ctx.fillStyle = tone(BRICK, 1); fillPolys(ctx, r.g[5]);
  }
}

function paintBags(ctx, d, q) {
  for (const s of d.bagSets) {
    if (!bbHit(s.bb, q)) continue;
    for (const row of s.rows) {
      ctx.fillStyle = 'rgba(30,24,14,0.55)';
      for (let k = 0; k < 3; k++) fillPolys(ctx, row.base[k], 8);
      ctx.save();
      ctx.translate(LIGHT_DIR.x * 0.5, LIGHT_DIR.y * 0.5);
      for (let k = 0; k < 3; k++) { ctx.fillStyle = BAG_BASE[k]; fillPolys(ctx, row.base[k], 8); }
      ctx.restore();
      for (let k = 0; k < 3; k++) { ctx.fillStyle = BAG_HI[k]; fillPolys(ctx, row.hi[k], 8); }
      const sm = row.seams;
      ctx.strokeStyle = 'rgba(40,32,20,0.45)'; ctx.lineWidth = 0.7;
      ctx.beginPath();
      for (let i = 0; i < sm.length; i += 4) { ctx.moveTo(sm[i], sm[i + 1]); ctx.lineTo(sm[i + 2], sm[i + 3]); }
      ctx.stroke();
    }
  }
}

function paintPoles(ctx, d, q) {
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(24,20,16,0.85)';
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  for (const w of d.wires) {
    if (!bbHit(w.bb, q)) continue;
    for (const s of [-6, 6]) { ctx.moveTo(w.a.x, w.a.y + s); ctx.lineTo(w.b.x, w.b.y + s); }
  }
  ctx.stroke();
  for (const p of d.poles) {
    if (!bbHit(p.bb, q)) continue;
    if (p.broken) {
      const ex = p.x + Math.cos(p.ang) * 70, ey = p.y + Math.sin(p.ang) * 70;
      ctx.strokeStyle = '#4a3a28'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.strokeStyle = '#6a5640'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(p.x - 0.8, p.y - 0.8); ctx.lineTo(ex - 0.8, ey - 0.8); ctx.stroke();
      const nx = -Math.sin(p.ang) * 7, ny = Math.cos(p.ang) * 7;
      ctx.strokeStyle = '#2d2218'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(ex - nx, ey - ny); ctx.lineTo(ex + nx, ey + ny); ctx.stroke();
      continue;
    }
    ctx.strokeStyle = '#2d2218'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(p.x, p.y - 7); ctx.lineTo(p.x, p.y + 7); ctx.stroke();
    ctx.beginPath(); circle(ctx, p.x, p.y, 2.5); ctx.fillStyle = '#3b2d20'; ctx.fill();
    ctx.beginPath(); circle(ctx, p.x - 0.6, p.y - 0.6, 1.2); ctx.fillStyle = '#6b5640'; ctx.fill();
    ctx.fillStyle = '#d8d4c8';
    ctx.fillRect(p.x - 0.8, p.y - 7, 1.6, 1.6);
    ctx.fillRect(p.x - 0.8, p.y + 5.4, 1.6, 1.6);
  }
}

// ------------------------------------------------------------ entrada
/** Pinta um chunk inteiro. `ctx` já transformado mundo → pixels do chunk. */
// ------------------------------------------------------------------ costa
/** Polígono do chão entre a curva fy(x) e o fim do chunk (faixa → mar). */
function bandPath(ctx, q, fy, fy2 = null) {
  const x0 = q.x0 - 8, x1 = q.x1 + 8, step = 4;
  ctx.beginPath();
  ctx.moveTo(x0, fy(x0));
  for (let x = x0 + step; x <= x1 + step; x += step) ctx.lineTo(x, fy(x));
  if (fy2) for (let x = x1 + step; x >= x0; x -= step) ctx.lineTo(x, fy2(x));
  else { ctx.lineTo(x1 + step, q.y1 + 12); ctx.lineTo(x0, q.y1 + 12); }
  ctx.closePath();
}

function strokeCurve(ctx, q, fy, off = 0, wob = 0, f = 0.05) {
  ctx.beginPath();
  for (let x = q.x0 - 8; x <= q.x1 + 12; x += 4) {
    const y = fy(x) + off + (wob ? wob * Math.sin(x * f + off) : 0);
    if (x === q.x0 - 8) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
}

function paintCoast(ctx, d, q) {
  if (!d.coast || q.y1 < COAST.GRASS - 60) return;
  // manchas de areia avançando sobre o pasto (transição para o interior)
  for (let gx = Math.floor(q.x0 / 64) - 1; gx * 64 < q.x1 + 64; gx++) {
    const x = gx * 64 + hash2(gx, 3, 401) * 40, y = grassY(x) - 10 - hash2(gx, 4, 401) * 34, r = 26 + hash2(gx, 5, 401) * 34;
    if (y + r < q.y0 || y - r > q.y1) continue;
    radial(ctx, x, y, 0, r, [[0, 'rgba(172,154,112,0.45)'], [0.6, 'rgba(160,144,104,0.2)'], [1, 'rgba(160,144,104,0)']]);
  }
  // areia: dunas (mais acinzentada) → praia seca (dourada)
  let g = ctx.createLinearGradient(0, COAST.GRASS, 0, COAST.SHORE);
  g.addColorStop(0, '#a89a74'); g.addColorStop(0.22, '#b8a87f'); g.addColorStop(0.45, '#c9b68b'); g.addColorStop(1, '#ccb88e');
  bandPath(ctx, q, grassY);
  ctx.fillStyle = g; ctx.fill();
  // franja de capim na borda do pasto
  const fringe = new Path2D();
  for (let x = Math.floor(q.x0 / 3) * 3; x < q.x1 + 3; x += 3) {
    const h = hash2(x, 7, 402), y = grassY(x) + (h - 0.4) * 8;
    if (y < q.y0 - 12 || y > q.y1 + 12) continue;
    fringe.moveTo(x, y - 4 - h * 4); fringe.lineTo(x + (h - 0.5) * 5, y + 3 + h * 6);
  }
  ctx.lineCap = 'round'; ctx.lineWidth = 1.4;
  ctx.strokeStyle = 'rgba(82,92,48,0.75)'; ctx.stroke(fringe);
  // montes das dunas: lado noroeste iluminado, sudeste na sombra
  for (const du of d.dunes) {
    if (!bbHit(du.bb, q)) continue;
    ctx.save();
    ctx.translate(du.x, du.y); ctx.rotate(du.a); ctx.scale(du.rx, du.ry);
    const gr = ctx.createRadialGradient(-0.32, -0.38, 0, 0, 0, 1);
    gr.addColorStop(0, 'rgba(236,224,190,0.55)'); gr.addColorStop(0.45, 'rgba(214,198,158,0.22)');
    gr.addColorStop(0.78, 'rgba(112,94,62,0.2)'); gr.addColorStop(1, 'rgba(112,94,62,0)');
    ctx.fillStyle = gr; ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  // ondulações de vento na areia seca (recortadas entre o pé das dunas e a areia molhada)
  ctx.save();
  bandPath(ctx, q, (x) => duneFootY(x) - 30, wetY);
  ctx.clip();
  const rip = new Path2D(), ripD = new Path2D();
  for (let row = Math.floor(q.y0 / 7) - 1; row * 7 < q.y1 + 7; row++) {
    for (let seg = Math.floor(q.x0 / 40) - 1; seg * 40 < q.x1 + 40; seg++) {
      const h = hash2(seg, row, 403);
      if (h > 0.62) continue;
      const x0 = seg * 40 + h * 18, L = 16 + hash2(seg, row, 404) * 26, y = row * 7 + Math.sin(x0 * 0.05 + row) * 2;
      const p = h < 0.3 ? rip : ripD;
      p.moveTo(x0, y); p.quadraticCurveTo(x0 + L * 0.5, y - 2.2, x0 + L, y + 0.6);
    }
  }
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = 'rgba(244,232,200,0.22)'; ctx.stroke(rip);
  ctx.strokeStyle = 'rgba(120,100,66,0.16)'; ctx.stroke(ripD);
  ctx.restore();
  // grãos e conchas
  const dark = new Path2D(), lite = new Path2D();
  for (let gy = Math.floor(q.y0 / 6); gy * 6 < q.y1; gy++) {
    for (let gx = Math.floor(q.x0 / 6); gx * 6 < q.x1; gx++) {
      const h = hash2(gx, gy, 405);
      if (h > 0.22) continue;
      const x = (gx + hash2(gx, gy, 406)) * 6, y = (gy + hash2(gx, gy, 407)) * 6;
      if (y < grassY(x) + 4 || y > shoreY(x)) continue;
      (h < 0.12 ? dark : lite).rect(x, y, 0.9 + h * 4, 0.7 + h * 3);
    }
  }
  ctx.fillStyle = 'rgba(110,94,66,0.35)'; ctx.fill(dark);
  ctx.fillStyle = 'rgba(246,238,214,0.45)'; ctx.fill(lite);
  if (q.y1 < Math.min(wetY(q.x0), wetY(q.x1)) - 40) return;
  // areia molhada: borda suave, mais escura e brilhante perto da água
  strokeCurve(ctx, q, wetY);
  ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(160,142,108,0.35)'; ctx.stroke();
  g = ctx.createLinearGradient(0, COAST.SHORE - 80, 0, COAST.SHORE);
  g.addColorStop(0, '#ab9a76'); g.addColorStop(0.7, '#968566'); g.addColorStop(1, '#85775c');
  bandPath(ctx, q, wetY);
  ctx.fillStyle = g; ctx.fill();
  const sheen = new Path2D();
  for (let row = Math.floor(q.y0 / 9); row * 9 < q.y1; row++) {
    for (let seg = Math.floor(q.x0 / 50) - 1; seg * 50 < q.x1 + 50; seg++) {
      const h = hash2(seg, row, 408), x = seg * 50 + h * 30, y = row * 9 + h * 4;
      if (h > 0.5 || y < wetY(x) + 6 || y > shoreY(x) - 2) continue;
      sheen.moveTo(x, y); sheen.lineTo(x + 14 + h * 40, y + (h - 0.25) * 2);
    }
  }
  ctx.lineWidth = 2.2; ctx.strokeStyle = 'rgba(214,226,224,0.16)'; ctx.stroke(sheen);
  // mar: cor pela profundidade
  g = ctx.createLinearGradient(0, COAST.SHORE - 22, 0, d.H);
  g.addColorStop(0, '#8aa293'); g.addColorStop(0.08, '#6e8f87'); g.addColorStop(0.3, '#557a7b');
  g.addColorStop(0.62, '#41646b'); g.addColorStop(1, '#30505a');
  bandPath(ctx, q, shoreY);
  ctx.fillStyle = g; ctx.fill();
  ctx.save();
  ctx.clip();
  // bancos de areia submersos (faixa rasa)
  for (let k = Math.floor(q.x0 / 140) - 1; k * 140 < q.x1 + 140; k++) {
    const x = k * 140 + hash2(k, 1, 409) * 80, y = shoreY(x) + 40 + hash2(k, 2, 409) * 70;
    ctx.save(); ctx.translate(x, y); ctx.scale(90 + hash2(k, 3, 409) * 60, 14 + hash2(k, 4, 409) * 10);
    const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    gr.addColorStop(0, 'rgba(176,180,150,0.22)'); gr.addColorStop(1, 'rgba(176,180,150,0)');
    ctx.fillStyle = gr; ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  // cristas e cavados das ondas (paralelos à costa)
  const crest = new Path2D(), trough = new Path2D();
  for (let row = 0; row < 40; row++) {
    const off = 26 + row * 11 + (row * row) * 0.12;
    for (let seg = Math.floor(q.x0 / 36) - 1; seg * 36 < q.x1 + 36; seg++) {
      const h = hash2(seg, row, 410);
      if (h > 0.55) continue;
      const x = seg * 36 + h * 20, L = 12 + hash2(seg, row, 411) * 28, y = shoreY(x) + off + (h - 0.5) * 5;
      if (y < q.y0 - 6 || y > q.y1 + 6) continue;
      crest.moveTo(x, y); crest.quadraticCurveTo(x + L * 0.5, y - 1.6, x + L, y);
      trough.moveTo(x + 2, y + 2.6); trough.quadraticCurveTo(x + L * 0.5 + 2, y + 1.4, x + L + 2, y + 2.6);
    }
  }
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(214,230,226,0.16)'; ctx.stroke(crest);
  ctx.strokeStyle = 'rgba(16,36,46,0.16)'; ctx.stroke(trough);
  ctx.restore();
  // espuma da arrebentação (a parte que se move é desenhada por quadro em map/surf.js)
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  strokeCurve(ctx, q, shoreY, -1);
  ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(214,222,212,0.3)'; ctx.stroke();
  ctx.lineWidth = 2.4; ctx.strokeStyle = 'rgba(244,246,238,0.62)'; ctx.stroke();
}

/** Objetos da praia com altura: capim, arame farpado, estacas com minas, ouriços checos. */
function paintBeach(ctx, d, q) {
  if (!d.coast) return;
  // capim-das-dunas (folhas finas em leque, 3 tons em lote)
  const pd = new Path2D(), pm = new Path2D(), pl = new Path2D();
  for (const m of d.marram) {
    if (!bbHit(m.bb, q)) continue;
    for (let k = 0; k < m.n; k++) {
      const a = -Math.PI / 2 + (hash2(m.seed, k, 412) - 0.5) * 2.6, L = m.r * (0.6 + hash2(k, m.seed, 413) * 0.6);
      const p = k % 3 === 0 ? pd : k % 3 === 1 ? pm : pl;
      const bx = m.x + (hash2(m.seed, k, 414) - 0.5) * m.r * 0.5;
      p.moveTo(bx, m.y);
      p.quadraticCurveTo(bx + Math.cos(a) * L * 0.5, m.y + Math.sin(a) * L * 0.5 - 1, bx + Math.cos(a + 0.25) * L, m.y + Math.sin(a + 0.25) * L * 0.8);
    }
  }
  ctx.lineCap = 'round';
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = '#5c6334'; ctx.stroke(pd);
  ctx.strokeStyle = '#8a8c52'; ctx.stroke(pm);
  ctx.strokeStyle = '#b4ad74'; ctx.stroke(pl);
  // arame farpado em sanfona + estacas em X
  for (const w of d.barbed) {
    if (!bbHit(w.bb, q)) continue;
    const coil = new Path2D(), posts = new Path2D();
    let acc = 0;
    for (let i = 1; i < w.pts.length; i++) {
      const a = w.pts[i - 1], b = w.pts[i], L = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / L, uy = (b.y - a.y) / L;
      for (let u = 0; u < L; u += 3.2) {
        const x = a.x + ux * u, y = a.y + uy * u;
        coil.moveTo(x + 4.2, y); coil.ellipse(x, y, 4.2, 3.1, Math.atan2(uy, ux) + 0.5, 0, TAU);
        if ((acc += 3.2) > 34) { acc = 0; posts.moveTo(x - 3, y - 3); posts.lineTo(x + 3, y + 3); posts.moveTo(x + 3, y - 3); posts.lineTo(x - 3, y + 3); }
      }
    }
    ctx.lineWidth = 0.55; ctx.strokeStyle = 'rgba(38,34,30,0.85)'; ctx.stroke(coil);
    ctx.lineWidth = 1.7; ctx.strokeStyle = '#4b3b2a'; ctx.stroke(posts);
  }
  // estacas de madeira inclinadas com mina Teller na ponta
  for (const st of d.stakes) {
    if (!bbHit(st.bb, q)) continue;
    const c = Math.cos(st.a), sn = Math.sin(st.a);
    const bx = st.x - c * st.len * 0.5, by = st.y - sn * st.len * 0.5, tx = st.x + c * st.len * 0.5, ty = st.y + sn * st.len * 0.5;
    ctx.lineWidth = 3.4; ctx.strokeStyle = '#3e3020';
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(tx, ty); ctx.stroke();
    ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(150,124,88,0.7)';
    ctx.beginPath(); ctx.moveTo(bx - sn * 0.8, by + c * 0.8); ctx.lineTo(tx - sn * 0.8, ty + c * 0.8); ctx.stroke();
    // escora curta
    ctx.lineWidth = 2.2; ctx.strokeStyle = '#4a3a28';
    ctx.beginPath(); ctx.moveTo(st.x, st.y); ctx.lineTo(st.x - c * 6 + sn * 5, st.y - sn * 6 - c * 5); ctx.stroke();
    if (st.mine) {
      ctx.beginPath(); circle(ctx, tx, ty, 3.6); ctx.fillStyle = '#4a4c38'; ctx.fill();
      ctx.beginPath(); circle(ctx, tx - 0.6, ty - 0.6, 2.2); ctx.fillStyle = '#6a6c50'; ctx.fill();
      ctx.beginPath(); circle(ctx, tx, ty, 0.9); ctx.fillStyle = '#2a2a22'; ctx.fill();
    }
  }
  // ouriços checos: 3 vigas de aço em L cruzadas, com ferrugem
  for (const h of d.hedgehogs) {
    if (!bbHit(h.bb, q)) continue;
    for (let k = 0; k < 3; k++) {
      const a = h.a + (k * TAU) / 3, ex = Math.cos(a) * h.s, ey = Math.sin(a) * h.s;
      ctx.lineCap = 'butt';
      ctx.lineWidth = 3.2; ctx.strokeStyle = '#2b2a28';
      ctx.beginPath(); ctx.moveTo(h.x - ex, h.y - ey); ctx.lineTo(h.x + ex, h.y + ey); ctx.stroke();
      ctx.lineWidth = 1.2; ctx.strokeStyle = k === 1 ? 'rgba(160,150,136,0.55)' : 'rgba(120,112,100,0.5)';
      ctx.beginPath(); ctx.moveTo(h.x - ex + LIGHT_DIR.x * 0.8, h.y - ey + LIGHT_DIR.y * 0.8); ctx.lineTo(h.x + ex + LIGHT_DIR.x * 0.8, h.y + ey + LIGHT_DIR.y * 0.8); ctx.stroke();
      if (h.rust > 0.3) {
        ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(132,66,30,0.55)';
        const f = 0.2 + hash2(k, h.x | 0, 415) * 0.5;
        ctx.beginPath(); ctx.moveTo(h.x + ex * f, h.y + ey * f); ctx.lineTo(h.x + ex * (f + 0.3), h.y + ey * (f + 0.3)); ctx.stroke();
      }
    }
    ctx.beginPath(); circle(ctx, h.x, h.y, 2.4); ctx.fillStyle = '#3c3a36'; ctx.fill();
    ctx.beginPath(); circle(ctx, h.x - 0.6, h.y - 0.6, 1.1); ctx.fillStyle = 'rgba(190,180,160,0.6)'; ctx.fill();
  }
}

/** Casamata de concreto (vista de cima): teto camuflado, seteira voltada para o mar. */
function paintBunker(ctx, b, k) {
  // aterro de areia em volta
  radial(ctx, 0, 0, k * 0.8, k * 1.9, [[0, 'rgba(150,132,96,0.8)'], [0.6, 'rgba(160,142,104,0.4)'], [1, 'rgba(160,142,104,0)']]);
  ctx.fillStyle = tone(b.col, 0.62); ctx.fillRect(-k, -k, b.size, b.size);
  ctx.fillStyle = tone(b.col, 0.95); ctx.fillRect(-k + 2, -k + 2, b.size - 4, b.size - 4);
  // camuflagem pintada no teto (areia e oliva)
  ctx.save();
  ctx.beginPath(); ctx.rect(-k + 2, -k + 2, b.size - 4, b.size - 4); ctx.clip();
  const blobs = [['rgba(170,150,104,0.75)', 7], ['rgba(96,102,64,0.7)', 6], ['rgba(120,96,70,0.55)', 4]];
  blobs.forEach(([col, n], j) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = (hash2(i, j, 420) - 0.5) * b.size, y = (hash2(j, i, 421) - 0.5) * b.size, r = 5 + hash2(i, j, 422) * 9;
      ctx.moveTo(x + r, y); ctx.ellipse(x, y, r, r * 0.7, hash2(i, i, j) * 3, 0, TAU);
    }
    ctx.fill();
  });
  // rede de camuflagem (trama)
  ctx.strokeStyle = 'rgba(40,40,28,0.1)'; ctx.lineWidth = 0.5;
  ctx.beginPath();
  for (let u = -k; u < k; u += 7) { ctx.moveTo(u, -k); ctx.lineTo(u + k, k); ctx.moveTo(u, k); ctx.lineTo(u + k, -k); }
  ctx.stroke();
  ctx.restore();
  // cúpula de observação e respiros
  ctx.beginPath(); circle(ctx, -k * 0.35, -k * 0.25, 6.5); ctx.fillStyle = tone(b.col, 0.55); ctx.fill();
  ctx.beginPath(); circle(ctx, -k * 0.35 - 1, -k * 0.25 - 1, 4.6); ctx.fillStyle = tone(b.col, 1.05); ctx.fill();
  ctx.fillStyle = '#1a1814'; ctx.fillRect(-k * 0.35 - 3, -k * 0.25 + 2.4, 6, 1.4);
  ctx.fillStyle = tone(b.col, 0.5);
  for (const [x, y] of [[k * 0.4, -k * 0.5], [k * 0.55, -k * 0.2]]) ctx.fillRect(x - 2, y - 2, 4, 4);
  // seteira (lado do mar, +y local) e entrada traseira
  const g = ctx.createLinearGradient(0, k - 9, 0, k + 1);
  g.addColorStop(0, '#0d0c0a'); g.addColorStop(1, '#3a362e');
  ctx.fillStyle = tone(b.col, 0.45); ctx.fillRect(-k * 0.62, k - 10, k * 1.24, 11);
  ctx.fillStyle = g; ctx.fillRect(-k * 0.52, k - 7, k * 1.04, 5);
  ctx.fillStyle = '#16140f'; ctx.fillRect(-6, -k - 1, 12, 7);
  // lascas de impactos
  ctx.fillStyle = tone(b.col, 0.7);
  for (let i = 0; i < 9; i++) {
    const x = (hash2(i, 9, 423) - 0.5) * b.size * 0.9, y = (hash2(i, 8, 423) - 0.5) * b.size * 0.9;
    ctx.beginPath(); circle(ctx, x, y, 1 + hash2(i, 7, 423) * 2.2); ctx.fill();
  }
}

export function paintChunk(ctx, d, res, q, scale, shadowCanvas, pad) {
  const cobble = pattern(ctx, res.cobble, 0.34);
  paintBase(ctx, d, q);
  paintTufts(ctx, q);
  paintCoast(ctx, d, q);
  paintFields(ctx, d, q);
  paintWater(ctx, d, q);
  paintRoads(ctx, d, res, q, cobble);
  paintBridges(ctx, d, q);
  paintRails(ctx, d, q);
  paintPatches(ctx, d, q);
  paintTrenches(ctx, d, q);
  paintFloors(ctx, d, q);
  paintCraters(ctx, d, q);
  paintTracks(ctx, d, q);
  paintGrain(ctx, res, q);
  paintShadows(ctx, d, q, scale, shadowCanvas, pad);
  paintBeams(ctx, d, q);
  paintShards(ctx, d, q);
  paintBushes(ctx, d, q);
  paintBeach(ctx, d, q);
  paintFallen(ctx, d, q);
  paintWalls(ctx, d, q);
  paintBlocks(ctx, d, q);
  paintFountain(ctx, d, q);
  paintRubble(ctx, d, q);
  paintBags(ctx, d, q);
  paintPoles(ctx, d, q);
}
