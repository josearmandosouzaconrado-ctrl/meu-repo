/*
 * units/tank-sprites.js — blindados pré-renderizados em canvas offscreen (uma vez).
 *
 * Vista de cima, frente = +x, lado direito = +y. Cada tanque gera:
 *   • casco: esteiras texturizadas (4 quadros de rolagem dos elos), chassi com
 *     camuflagem procedural, placas soldadas/rebitadas, escotilhas, grades do
 *     motor, ferramentas presas ao casco e insígnia (estrela branca no Sherman,
 *     Balkenkreuz no Panzer IV); Schürzen laterais no Panzer IV;
 *   • torre (sprite separado, gira sozinha) e cano (sprite separado, recua);
 *   • silhuetas desfocadas para a sombra projetada (desenhadas deslocadas pelo sol);
 *   • versão queimada (destroço) e decalques de rastro (marca permanente sutil e
 *     marca fresca mais escura que desvanece).
 * Mipmaps em 1, 1/2 e 1/4 da resolução para não serrilhar ao afastar a câmera.
 */
import { makeCanvas, RNG, TAU } from '../engine.js';
import { VEHICLES } from './types.js';

export const TANK_K = 4; // px por unidade do mundo no mip 0
const K = TANK_K;

const rgb = (c, f = 1, a = 1) => `rgba(${Math.min(255, Math.round(c[0] * f))},${Math.min(255, Math.round(c[1] * f))},${Math.min(255, Math.round(c[2] * f))},${a})`;

const PAL = {
  // Verde-oliva (OD) com manchas pretas/terra — padrão de campo de 1944
  sherman: {
    base: [96, 96, 62], camo: [[40, 42, 32], [92, 78, 52]], camoA: [0.62, 0.5], track: [40, 38, 34], trackHi: [84, 80, 72],
    metal: [58, 58, 52], wood: [128, 92, 56], dust: [168, 148, 112], soft: false,
  },
  // Dunkelgelb com faixas pulverizadas de verde-oliva e marrom-avermelhado
  panzer4: {
    base: [176, 152, 100], camo: [[78, 90, 54], [112, 64, 42]], camoA: [0.9, 0.85], track: [56, 52, 46], trackHi: [118, 104, 88],
    metal: [52, 52, 48], wood: [134, 96, 58], dust: [176, 156, 118], soft: true,
  },
};

// ------------------------------------------------------------ primitivas
function canvasFor(wu, hu, k = K) {
  const c = makeCanvas(Math.ceil(wu * k), Math.ceil(hu * k)), g = c.getContext('2d');
  g.setTransform(k, 0, 0, k, c.width / 2, c.height / 2);
  return [c, g];
}

function rr(g, x, y, w, h, r) {
  g.beginPath();
  if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
}

function fillRR(g, x, y, w, h, r, fill) { rr(g, x, y, w, h, r); g.fillStyle = fill; g.fill(); }

function circle(g, x, y, r, fill) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = fill; g.fill(); }

function line(g, x0, y0, x1, y1, w, col, cap = 'round') {
  g.lineCap = cap; g.lineWidth = w; g.strokeStyle = col;
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
}

/** Contorno suave por pontos (curvas quadráticas pelos pontos médios). */
function smoothPath(g, pts) {
  const n = pts.length;
  g.beginPath();
  const m0 = [(pts[n - 1][0] + pts[0][0]) / 2, (pts[n - 1][1] + pts[0][1]) / 2];
  g.moveTo(m0[0], m0[1]);
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    g.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
  }
  g.closePath();
}

function polyPath(g, pts) {
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.closePath();
}

/** Cabeças de rebite/parafuso: ponto escuro com brilho. */
function rivets(g, x0, y0, x1, y1, n, r = 0.32) {
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1), x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
    circle(g, x + 0.08, y + 0.08, r, 'rgba(0,0,0,0.45)');
    circle(g, x, y, r * 0.8, 'rgba(70,66,56,0.9)');
    circle(g, x - r * 0.25, y - r * 0.25, r * 0.35, 'rgba(255,248,220,0.5)');
  }
}

/** Costura de solda/junta de placas: linha escura + realce fino ao lado. */
function seam(g, x0, y0, x1, y1, w = 0.22) {
  line(g, x0, y0, x1, y1, w, 'rgba(18,16,10,0.55)', 'butt');
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = (-dy / L) * w, ny = (dx / L) * w;
  line(g, x0 + nx, y0 + ny, x1 + nx, y1 + ny, w * 0.6, 'rgba(255,250,225,0.18)', 'butt');
}

/** Contorno de placa/escotilha (sem preencher: a tinta de camuflagem continua por baixo). */
function plateOutline(g, x, y, w, h, r, dark = 0.55) {
  rr(g, x, y, w, h, r);
  g.lineWidth = 0.28; g.strokeStyle = `rgba(14,12,8,${dark})`; g.stroke();
  rr(g, x + 0.25, y + 0.25, w - 0.5, h - 0.5, Math.max(0, r - 0.25));
  g.lineWidth = 0.16; g.strokeStyle = 'rgba(255,250,225,0.22)'; g.stroke();
}

function hinge(g, x0, y0, x1, y1) {
  line(g, x0, y0, x1, y1, 0.75, 'rgba(30,28,22,0.75)', 'butt');
  line(g, x0, y0, x1, y1, 0.3, 'rgba(160,150,120,0.45)', 'butt');
}

function grille(g, x, y, w, h, step, vertical) {
  fillRR(g, x, y, w, h, 0.4, 'rgba(14,13,10,0.82)');
  g.lineWidth = step * 0.42; g.strokeStyle = 'rgba(120,112,92,0.55)';
  g.beginPath();
  if (vertical) for (let xx = x + step * 0.6; xx < x + w - 0.1; xx += step) { g.moveTo(xx, y + 0.3); g.lineTo(xx, y + h - 0.3); }
  else for (let yy = y + step * 0.6; yy < y + h - 0.1; yy += step) { g.moveTo(x + 0.3, yy); g.lineTo(x + w - 0.3, yy); }
  g.stroke();
  plateOutline(g, x - 0.2, y - 0.2, w + 0.4, h + 0.4, 0.5, 0.6);
}

/** Escotilha circular (opcionalmente bipartida) com dobradiça e alça. */
function roundHatch(g, x, y, r, split, P) {
  circle(g, x + 0.25, y + 0.3, r + 0.2, 'rgba(0,0,0,0.35)');
  const gr = g.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
  gr.addColorStop(0, 'rgba(255,250,230,0.16)'); gr.addColorStop(1, 'rgba(0,0,0,0.18)');
  circle(g, x, y, r, gr);
  g.beginPath(); g.arc(x, y, r, 0, TAU); g.lineWidth = 0.3; g.strokeStyle = 'rgba(16,14,10,0.7)'; g.stroke();
  if (split) line(g, x - r, y, x + r, y, 0.22, 'rgba(16,14,10,0.7)', 'butt');
  hinge(g, x - r * 0.9, y - r - 0.1, x + r * 0.9, y - r - 0.1);
  line(g, x - r * 0.3, y + r * 0.45, x + r * 0.3, y + r * 0.45, 0.35, rgb(P.metal, 1.4, 0.9));
}

function periscope(g, x, y, w, h, a = 0) {
  g.save(); g.translate(x, y); g.rotate(a);
  fillRR(g, -w / 2 - 0.25, -h / 2 - 0.25, w + 0.5, h + 0.5, 0.3, 'rgba(10,10,8,0.6)');
  fillRR(g, -w / 2, -h / 2, w, h, 0.25, 'rgba(46,46,40,1)');
  fillRR(g, w / 2 - 0.55, -h / 2 + 0.2, 0.4, h - 0.4, 0.1, 'rgba(150,190,200,0.75)'); // vidro
  g.restore();
}

// ------------------------------------------------------------ ferramentas
function toolShadow(g, fn) { g.save(); g.translate(0.25, 0.3); g.globalAlpha = 0.45; fn(true); g.restore(); fn(false); }

function shovel(g, x, y, a, len, P) {
  g.save(); g.translate(x, y); g.rotate(a);
  toolShadow(g, (sh) => {
    line(g, 0, 0, len * 0.68, 0, 0.62, sh ? '#000' : rgb(P.wood, 1));
    if (!sh) line(g, 0, -0.1, len * 0.68, -0.1, 0.18, rgb(P.wood, 1.35, 0.7));
    g.beginPath(); g.moveTo(len * 0.66, -1.05); g.lineTo(len * 0.95, -0.9); g.quadraticCurveTo(len * 1.04, 0, len * 0.95, 0.9); g.lineTo(len * 0.66, 1.05); g.closePath();
    g.fillStyle = sh ? '#000' : rgb(P.metal, 1.25); g.fill();
    if (!sh) { line(g, len * 0.7, -0.6, len * 0.92, -0.45, 0.16, 'rgba(255,250,230,0.35)'); fillRR(g, -0.9, -0.75, 1.1, 1.5, 0.4, rgb(P.metal, 1.1)); }
  });
  for (const t of [0.25, 0.55]) fillRR(g, len * t - 0.35, -0.85, 0.7, 1.7, 0.15, 'rgba(34,32,26,0.85)'); // presilhas
  g.restore();
}

function axe(g, x, y, a, len, P) {
  g.save(); g.translate(x, y); g.rotate(a);
  toolShadow(g, (sh) => {
    line(g, 0, 0, len, 0, 0.55, sh ? '#000' : rgb(P.wood, 0.95));
    g.beginPath(); g.moveTo(len - 1.2, -0.4); g.lineTo(len + 0.2, -0.45); g.lineTo(len + 0.6, -2.0); g.lineTo(len - 1.4, -1.6); g.closePath();
    g.fillStyle = sh ? '#000' : rgb(P.metal, 1.15); g.fill();
    if (!sh) line(g, len + 0.45, -1.95, len - 1.25, -1.55, 0.18, 'rgba(230,230,220,0.6)');
  });
  for (const t of [0.2, 0.6]) fillRR(g, len * t - 0.3, -0.7, 0.6, 1.4, 0.15, 'rgba(34,32,26,0.85)');
  g.restore();
}

function pick(g, x, y, a, len, P) {
  g.save(); g.translate(x, y); g.rotate(a);
  toolShadow(g, (sh) => {
    line(g, 0, 0, len, 0, 0.6, sh ? '#000' : rgb(P.wood, 1.05));
    g.beginPath(); g.moveTo(len - 0.4, -2.8); g.quadraticCurveTo(len + 0.6, 0, len - 0.4, 2.8); g.lineTo(len + 0.4, 2.6); g.quadraticCurveTo(len + 1.4, 0, len + 0.4, -2.6); g.closePath();
    g.fillStyle = sh ? '#000' : rgb(P.metal, 1.1); g.fill();
  });
  g.restore();
}

function bar(g, x, y, a, len, w, col, hiA = 0.3) {
  g.save(); g.translate(x, y); g.rotate(a);
  line(g, 0.25, 0.3, len + 0.25, 0.3, w, 'rgba(0,0,0,0.4)');
  line(g, 0, 0, len, 0, w, col);
  line(g, 0, -w * 0.22, len, -w * 0.22, w * 0.3, `rgba(255,250,230,${hiA})`);
  g.restore();
}

function sledge(g, x, y, a, len, P) {
  bar(g, x, y, a, len, 0.55, rgb(P.wood, 1.05), 0.25);
  g.save(); g.translate(x, y); g.rotate(a);
  fillRR(g, len - 0.5 + 0.2, -1.3 + 0.25, 1.6, 2.6, 0.3, 'rgba(0,0,0,0.4)');
  fillRR(g, len - 0.5, -1.3, 1.6, 2.6, 0.3, rgb(P.metal, 1.05));
  line(g, len - 0.3, -1.1, len + 0.9, -1.1, 0.2, 'rgba(255,250,230,0.3)');
  g.restore();
}

/** Cabo de reboque: duas laçadas de cabo trançado. */
function towCable(g, x0, y0, x1, y1, off) {
  for (const s of [-1, 1]) {
    const ox = 0, oy = s * off;
    g.lineCap = 'round';
    g.lineWidth = 0.75; g.strokeStyle = 'rgba(0,0,0,0.4)';
    g.beginPath(); g.moveTo(x0 + 0.25, y0 + oy + 0.3); g.lineTo(x1 + 0.25, y1 + oy + 0.3); g.stroke();
    g.lineWidth = 0.62; g.strokeStyle = 'rgb(54,50,42)';
    g.beginPath(); g.moveTo(x0 + ox, y0 + oy); g.lineTo(x1 + ox, y1 + oy); g.stroke();
    g.setLineDash([0.35, 0.45]); g.lineWidth = 0.4; g.strokeStyle = 'rgba(140,130,110,0.6)';
    g.beginPath(); g.moveTo(x0 + ox, y0 + oy); g.lineTo(x1 + ox, y1 + oy); g.stroke();
    g.setLineDash([]);
  }
  for (const [x, y] of [[x0, y0], [x1, y1]]) { g.beginPath(); g.ellipse(x, y, 0.9, off + 0.5, 0, 0, TAU); g.lineWidth = 0.55; g.strokeStyle = 'rgb(54,50,42)'; g.stroke(); }
}

// ------------------------------------------------------------ camuflagem
function blobPath(g, rng, x, y, rx, ry, a) {
  const n = 12, pts = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * TAU, k = 0.65 + rng.next() * 0.55;
    const lx = Math.cos(t) * rx * k, ly = Math.sin(t) * ry * k;
    pts.push([x + lx * Math.cos(a) - ly * Math.sin(a), y + lx * Math.sin(a) + ly * Math.cos(a)]);
  }
  smoothPath(g, pts);
}

/** Pinta manchas de camuflagem só sobre o que já foi pintado (source-atop). */
function applyCamo(c, P, seed, wu, hu, scale = 1) {
  const g = c.getContext('2d'), rng = new RNG(seed);
  g.save();
  g.globalCompositeOperation = 'source-atop';
  if (P.soft) g.filter = `blur(${K * 0.5}px)`; // tinta pulverizada (bordas suaves)
  const n = Math.round((wu * hu) / (P.soft ? 90 : 120) * scale) + 3;
  for (let k = 0; k < P.camo.length; k++) {
    for (let i = 0; i < n; i++) {
      const x = rng.range(-wu / 2, wu / 2), y = rng.range(-hu / 2, hu / 2);
      const long = P.soft ? rng.range(5, 11) : rng.range(3, 7), short = P.soft ? rng.range(1.6, 3.2) : rng.range(2.2, 4.5);
      g.globalAlpha = P.camoA[k] * rng.range(0.8, 1);
      g.fillStyle = rgb(P.camo[k]);
      blobPath(g, rng, x, y, long, short, P.soft ? -0.7 + rng.range(-0.5, 0.5) : rng.range(0, TAU));
      g.fill();
    }
  }
  g.restore();
}

/** Textura de chapa/ferro fundido + poeira + respingos de lama + arranhões. */
function weather(c, P, seed, wu, hu, cast = false) {
  const g = c.getContext('2d'), rng = new RNG(seed * 7 + 3);
  g.save();
  g.globalCompositeOperation = 'source-atop';
  const n = Math.round(wu * hu * (cast ? 2.2 : 1.2));
  for (let i = 0; i < n; i++) {
    const x = rng.range(-wu / 2, wu / 2), y = rng.range(-hu / 2, hu / 2), r = rng.range(0.12, cast ? 0.5 : 0.35);
    g.fillStyle = rng.chance(0.5) ? `rgba(0,0,0,${rng.range(0.05, 0.14)})` : `rgba(255,250,230,${rng.range(0.03, 0.09)})`;
    g.fillRect(x, y, r, r);
  }
  // poeira acumulada nas bordas laterais
  for (const s of [-1, 1]) {
    const gr = g.createLinearGradient(0, s * hu * 0.5, 0, s * hu * 0.22);
    gr.addColorStop(0, rgb(P.dust, 1, 0.42)); gr.addColorStop(1, rgb(P.dust, 1, 0));
    g.fillStyle = gr;
    g.fillRect(-wu / 2, s > 0 ? hu * 0.22 : -hu * 0.5, wu, hu * 0.28);
  }
  for (let i = 0; i < wu * 0.9; i++) {
    const x = rng.range(-wu / 2, wu / 2), y = (rng.chance(0.5) ? 1 : -1) * rng.range(hu * 0.3, hu * 0.5);
    g.fillStyle = `rgba(${rng.chance(0.5) ? '74,58,40' : '120,100,72'},${rng.range(0.25, 0.55)})`;
    g.beginPath(); g.ellipse(x, y, rng.range(0.3, 1.1), rng.range(0.2, 0.6), rng.range(0, 3), 0, TAU); g.fill();
  }
  for (let i = 0; i < wu * 0.25; i++) {
    const x = rng.range(-wu / 2, wu / 2), y = rng.range(-hu / 2, hu / 2), a = rng.range(0, TAU), L = rng.range(0.8, 2.6);
    line(g, x, y, x + Math.cos(a) * L, y + Math.sin(a) * L, 0.14, 'rgba(225,215,190,0.32)');
  }
  g.restore();
}

// ------------------------------------------------------------ esteiras
/** Faixa de esteira (frente = +x) com elos deslocados por `phase` (0..1 de um passo). */
function trackStrip(g, x0, x1, yc, w, pitch, phase, kind, P) {
  const r = w * 0.5;
  fillRR(g, x0 - 0.3, yc - w / 2 - 0.3, x1 - x0 + 0.6, w + 0.6, r + 0.3, 'rgba(8,8,6,0.9)');
  fillRR(g, x0, yc - w / 2, x1 - x0, w, r, rgb(P.track));
  g.save();
  rr(g, x0, yc - w / 2, x1 - x0, w, r); g.clip();
  const off = phase * pitch;
  for (let x = x0 - pitch + off; x < x1 + pitch; x += pitch) {
    if (kind === 'rubber') {
      // T48: chevrons de borracha com conectores de aço nas bordas
      g.lineWidth = pitch * 0.36; g.strokeStyle = rgb(P.trackHi, 0.85);
      g.beginPath(); g.moveTo(x - pitch * 0.25, yc - w * 0.42); g.lineTo(x + pitch * 0.22, yc); g.lineTo(x - pitch * 0.25, yc + w * 0.42); g.stroke();
      g.lineWidth = pitch * 0.12; g.strokeStyle = 'rgba(255,250,230,0.16)';
      g.beginPath(); g.moveTo(x - pitch * 0.32, yc - w * 0.4); g.lineTo(x + pitch * 0.12, yc); g.lineTo(x - pitch * 0.32, yc + w * 0.4); g.stroke();
      for (const s of [-1, 1]) fillRR(g, x + pitch * 0.32, yc + s * w * 0.5 - (s > 0 ? 0.75 : 0), pitch * 0.34, 0.75, 0.1, rgb(P.trackHi, 1.35));
      line(g, x + pitch * 0.5, yc - w / 2, x + pitch * 0.5, yc + w / 2, 0.12, 'rgba(0,0,0,0.6)', 'butt');
    } else {
      // aço com garras transversais e guia central
      fillRR(g, x - pitch * 0.42, yc - w * 0.46, pitch * 0.84, w * 0.92, 0.15, rgb(P.track, 1.18));
      line(g, x - pitch * 0.05, yc - w * 0.44, x - pitch * 0.05, yc + w * 0.44, pitch * 0.32, rgb(P.trackHi, 0.95), 'butt');
      line(g, x - pitch * 0.15, yc - w * 0.44, x - pitch * 0.15, yc + w * 0.44, pitch * 0.1, 'rgba(255,240,210,0.25)', 'butt');
      fillRR(g, x - pitch * 0.25, yc - 0.45, pitch * 0.5, 0.9, 0.1, rgb(P.trackHi, 1.4)); // dente-guia gasto (metal brilhante)
      line(g, x + pitch * 0.5, yc - w / 2, x + pitch * 0.5, yc + w / 2, 0.14, 'rgba(0,0,0,0.65)', 'butt');
      if ((Math.round((x - off) / pitch) & 3) === 1) fillRR(g, x - pitch * 0.4, yc + w * 0.2, pitch * 0.5, w * 0.22, 0.1, 'rgba(120,70,40,0.35)'); // ferrugem
    }
  }
  // sombreamento cilíndrico (rodas/roletes sob a esteira) + terra
  const gr = g.createLinearGradient(0, yc - w / 2, 0, yc + w / 2);
  gr.addColorStop(0, 'rgba(0,0,0,0.38)'); gr.addColorStop(0.35, 'rgba(0,0,0,0)'); gr.addColorStop(0.7, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.38)');
  g.fillStyle = gr; g.fillRect(x0, yc - w / 2, x1 - x0, w);
  for (const ex of [x0, x1]) {
    const eg = g.createRadialGradient(ex, yc, 0, ex, yc, w * 0.9);
    eg.addColorStop(0, 'rgba(0,0,0,0)'); eg.addColorStop(0.55, 'rgba(0,0,0,0)'); eg.addColorStop(1, 'rgba(0,0,0,0.5)');
    g.fillStyle = eg; g.fillRect(ex - w, yc - w, w * 2, w * 2);
  }
  g.fillStyle = rgb(P.dust, 0.75, 0.18);
  g.fillRect(x0, yc - w / 2, x1 - x0, w);
  g.restore();
}

// ====================================================================== Sherman
const SH = { tw: VEHICLES.sherman.tread, pitch: VEHICLES.sherman.pitch };

function shermanTracks(g, d, phase, P) {
  const hl = d.len / 2, hw = d.wid / 2;
  for (const s of [-1, 1]) trackStrip(g, -hl, hl, s * (hw - SH.tw / 2), SH.tw, SH.pitch, phase, 'rubber', P);
}

/** Chapas pintadas do casco (recebem camuflagem). */
function shermanPaint(g, d, P) {
  const hl = d.len / 2, hw = d.wid / 2, bw = hw - SH.tw * 0.55;
  // deck principal (para-lamas/sponsons + teto do casco)
  fillRR(g, -hl + 1.0, -bw, d.len - 7.5, bw * 2, 1.2, rgb(P.base));
  // capa da transmissão (nariz arredondado, 3 peças aparafusadas)
  const ng = g.createLinearGradient(hl - 7.2, 0, hl, 0);
  ng.addColorStop(0, rgb(P.base, 1.02)); ng.addColorStop(0.55, rgb(P.base, 0.95)); ng.addColorStop(1, rgb(P.base, 0.72));
  fillRR(g, hl - 7.4, -bw + 0.5, 7.4, (bw - 0.5) * 2, [0.6, 3.4, 3.4, 0.6], ng);
  // glacis inclinado (um pouco mais claro: voltado para o céu)
  const gg = g.createLinearGradient(hl - 17, 0, hl - 7, 0);
  gg.addColorStop(0, rgb(P.base, 1.0)); gg.addColorStop(1, rgb(P.base, 1.1));
  g.fillStyle = gg; g.fillRect(hl - 17, -bw, 10, bw * 2);
  // placa traseira / defletor de escape
  fillRR(g, -hl, -bw + 0.4, 1.6, (bw - 0.4) * 2, 0.4, rgb(P.base, 0.78));
}

function shermanDetails(g, d, P, rng) {
  const hl = d.len / 2, hw = d.wid / 2, bw = hw - SH.tw * 0.55, tx = d.turretX;
  // bordas superiores das laterais (sponsons) e costuras soldadas
  for (const s of [-1, 1]) {
    line(g, -hl + 1.5, s * (bw - 0.2), hl - 7.5, s * (bw - 0.2), 0.3, 'rgba(255,250,225,0.22)', 'butt');
    seam(g, -hl + 1.2, s * (bw - 1.2), hl - 17, s * (bw - 1.2));
  }
  seam(g, hl - 17, -bw, hl - 17, bw);
  seam(g, hl - 7.3, -bw + 0.5, hl - 7.3, bw - 0.5);
  seam(g, -9.5, -bw, -9.5, bw);
  // rebites da capa da transmissão: flange com a glacis e duas juntas
  rivets(g, hl - 6.7, -bw + 1.4, hl - 6.7, bw - 1.4, 15, 0.3);
  for (const s of [-1, 1]) { line(g, hl - 6.3, s * bw * 0.34, hl - 0.4, s * bw * 0.34, 0.5, 'rgba(20,18,12,0.5)', 'butt'); rivets(g, hl - 5.8, s * bw * 0.34 - 0.55, hl - 1.2, s * bw * 0.34 - 0.55, 5, 0.26); rivets(g, hl - 5.8, s * bw * 0.34 + 0.55, hl - 1.2, s * bw * 0.34 + 0.55, 5, 0.26); }
  // ganchos de reboque na frente
  for (const s of [-1, 1]) { g.beginPath(); g.arc(hl + 0.2, s * 5.2, 0.9, -Math.PI / 2, Math.PI / 2); g.lineWidth = 0.45; g.strokeStyle = rgb(P.metal, 1.2); g.stroke(); }
  // faróis com protetor
  for (const s of [-1, 1]) {
    const x = hl - 8.2, y = s * (bw - 1.6);
    circle(g, x + 0.2, y + 0.25, 1.0, 'rgba(0,0,0,0.4)');
    circle(g, x, y, 0.95, 'rgb(70,70,62)'); circle(g, x + 0.25, y, 0.55, 'rgba(220,225,200,0.65)');
    g.beginPath(); g.moveTo(x - 1.2, y - 1.3); g.lineTo(x + 1.6, y - 1.3); g.lineTo(x + 1.6, y + 1.3); g.lineTo(x - 1.2, y + 1.3);
    g.lineWidth = 0.22; g.strokeStyle = rgb(P.base, 0.7); g.stroke();
  }
  // escotilhas do motorista e do auxiliar, com periscópios
  for (const s of [-1, 1]) {
    const x = hl - 15.6, y = s * 5.8;
    plateOutline(g, x, y - 2.5, 5.4, 5.0, 0.8, 0.7);
    hinge(g, x + 0.2, y + s * 2.6, x + 5.2, y + s * 2.6);
    line(g, x + 1.4, y - s * 1.2, x + 3.6, y - s * 1.2, 0.32, rgb(P.metal, 1.4, 0.8));
    periscope(g, x + 4.8, y, 1.0, 2.2);
  }
  // metralhadora de proa (.30) em reparo esférico
  circle(g, hl - 8.8, 6.6, 1.55, 'rgba(10,10,8,0.55)');
  circle(g, hl - 8.8, 6.6, 1.25, rgb(P.base, 0.85));
  line(g, hl - 8.4, 6.6, hl - 6.0, 6.6, 0.5, rgb(P.metal, 0.9));
  // anel/guarda da torre
  g.beginPath(); g.arc(tx, 0, 11.4, 0, TAU); g.lineWidth = 0.55; g.strokeStyle = 'rgba(16,14,10,0.6)'; g.stroke();
  // convés do motor: portas, tampas de combustível, grade de admissão
  for (const s of [-1, 1]) {
    const y0 = s > 0 ? 0.5 : -bw + 1.3;
    plateOutline(g, -hl + 9.2, y0, 18.6, bw - 1.8, 0.6, 0.6);
    hinge(g, -hl + 10, s * 0.9, -hl + 27, s * 0.9);
    rivets(g, -hl + 10.2, s * (bw - 1.0), -hl + 26.8, s * (bw - 1.0), 7, 0.24);
    roundHatch(g, -11.8, s * (bw - 3.2), 1.0, false, P);
  }
  grille(g, -hl + 2.0, -bw + 1.6, 6.3, (bw - 1.6) * 2, 0.72, true);
  // estrela branca de identificação aérea (círculo + estrela), desgastada
  shermanStar(g, -hl + 18.6, 0, 6.6, rng, P);
  // ferramentas presas ao casco
  shovel(g, -hl + 9.6, -bw + 0.9, 0, 12.5, P);
  axe(g, -hl + 10.4, bw - 0.9, 0, 9.5, P);
  pick(g, -hl + 13, -bw + 2.6, 0, 8.4, P);
  bar(g, -hl + 8.4, -bw + 3.8, Math.PI / 2, 7.4, 0.5, rgb(P.metal, 1.05));       // pé-de-cabra
  sledge(g, -hl + 22, bw - 2.6, Math.PI, 7.2, P);
  towCable(g, -hl + 6.6, bw - 4.6, hl - 19, bw - 4.6, 0.55);
  // escape fuliginoso na traseira e lanternas
  const eg = g.createLinearGradient(-hl, 0, -hl + 4, 0);
  eg.addColorStop(0, 'rgba(14,12,10,0.6)'); eg.addColorStop(1, 'rgba(14,12,10,0)');
  g.fillStyle = eg; g.fillRect(-hl, -bw + 2, 4, (bw - 2) * 2);
  for (const s of [-1, 1]) { fillRR(g, -hl + 0.2, s * (bw - 1.3) - 0.6, 1.0, 1.2, 0.2, 'rgba(110,40,30,0.9)'); }
  // óleo/manchas no convés
  for (let i = 0; i < 6; i++) {
    g.fillStyle = 'rgba(20,18,12,0.18)';
    g.beginPath(); g.ellipse(-hl + rng.range(3, 24), rng.range(-bw + 2, bw - 2), rng.range(0.8, 2.2), rng.range(0.5, 1.4), rng.range(0, 3), 0, TAU); g.fill();
  }
}

function shermanStar(g, x, y, R, rng, P) {
  g.save(); g.translate(x, y);
  g.globalAlpha = 0.9;
  g.beginPath(); g.arc(0, 0, R, 0, TAU); g.lineWidth = 0.75; g.strokeStyle = '#ecebe2'; g.stroke();
  const r = R * 0.92;
  g.beginPath();
  for (let i = 0; i < 10; i++) {                 // ponta principal voltada para a frente (+x)
    const a = (i * Math.PI) / 5, q = i % 2 ? r * 0.382 : r;
    if (i) g.lineTo(Math.cos(a) * q, Math.sin(a) * q); else g.moveTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  g.closePath(); g.fillStyle = '#ecebe2'; g.fill();
  // desgaste: lascas onde aparece o verde-oliva por baixo
  g.globalAlpha = 1;
  for (let i = 0; i < 30; i++) {
    const a = rng.range(0, TAU), d = rng.range(0, R);
    g.fillStyle = rgb(P.base, rng.range(0.85, 1.05), rng.range(0.5, 0.9));
    g.fillRect(Math.cos(a) * d, Math.sin(a) * d, rng.range(0.2, 0.7), rng.range(0.2, 0.5));
  }
  g.restore();
}

function shermanTurretPaint(g, P) {
  const pts = [[10.8, -7.2], [8.2, -10.2], [2, -11.5], [-5, -11.4], [-11, -9.4], [-14.8, -5.2], [-15.6, 0], [-14.8, 5.2], [-11, 9.4], [-5, 11.4], [2, 11.5], [8.2, 10.2], [10.8, 7.2], [11.4, 0]];
  smoothPath(g, pts);
  g.fillStyle = rgb(P.base, 1.04); g.fill();
  // mantelete M34A1 (placa curva larga)
  const mg = g.createLinearGradient(9.2, 0, 13.8, 0);
  mg.addColorStop(0, rgb(P.base, 0.9)); mg.addColorStop(0.4, rgb(P.base, 1.05)); mg.addColorStop(1, rgb(P.base, 0.76));
  fillRR(g, 9.2, -7.6, 4.6, 15.2, 1.4, mg);
}

function shermanTurretDetails(g, P, rng) {
  // volume de aço fundido: centro claro, bordas escuras
  const pts = [[10.8, -7.2], [8.2, -10.2], [2, -11.5], [-5, -11.4], [-11, -9.4], [-14.8, -5.2], [-15.6, 0], [-14.8, 5.2], [-11, 9.4], [-5, 11.4], [2, 11.5], [8.2, 10.2], [10.8, 7.2], [11.4, 0]];
  g.save(); smoothPath(g, pts); g.clip();
  const sh = g.createRadialGradient(-2, -1, 2, -2, 0, 16);
  sh.addColorStop(0, 'rgba(255,250,225,0.14)'); sh.addColorStop(0.6, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.42)');
  g.fillStyle = sh; g.fillRect(-17, -13, 34, 26);
  g.restore();
  smoothPath(g, pts); g.lineWidth = 0.35; g.strokeStyle = 'rgba(14,12,8,0.7)'; g.stroke();
  // mantelete: parafusos, mira telescópica e coaxial .30
  rivets(g, 9.8, -6.6, 9.8, 6.6, 6, 0.28);
  circle(g, 13.2, -3.8, 0.55, 'rgba(10,10,8,0.85)');
  line(g, 13.4, 3.1, 15.0, 3.1, 0.55, rgb(P.metal, 0.9));
  circle(g, 13.6, 3.1, 0.55, 'rgba(10,10,8,0.85)');
  // escotilhas: comandante (bipartida) e municiador (oval), periscópios, ventilador
  roundHatch(g, -4.6, 5.2, 3.4, true, P);
  g.save(); g.translate(-2.6, -5.6); g.scale(1.45, 1); roundHatch(g, 0, 0, 2.1, false, P); g.restore();
  periscope(g, 3.6, 6.0, 1.1, 2.4);
  periscope(g, 3.8, -6.0, 1.1, 2.4);
  periscope(g, 0.2, 8.6, 1.0, 2.0, 0.5);
  circle(g, 6.4, 1.6, 1.35, 'rgba(0,0,0,0.4)'); circle(g, 6.2, 1.4, 1.25, rgb(P.base, 1.12)); circle(g, 5.9, 1.1, 0.5, 'rgba(255,250,230,0.3)');
  // olhais de içamento
  for (const [x, y] of [[-12.6, 0], [4, -10.4], [4, 10.4]]) { g.beginPath(); g.arc(x, y, 0.7, 0, TAU); g.lineWidth = 0.3; g.strokeStyle = rgb(P.metal, 1.2); g.stroke(); }
  // número de fundição (texto em relevo discreto)
  g.save(); g.translate(-9.6, -3.6); g.rotate(Math.PI / 2); g.font = '1.6px sans-serif'; g.fillStyle = 'rgba(255,250,225,0.18)'; g.fillText('D50878', 0, 0); g.restore();
  // .50 cal M2 no reparo traseiro, apontada para a frente-esquerda
  g.save(); g.translate(-9.4, 1.2); g.rotate(-0.42);
  line(g, 0.3, 0.35, 14.3, 0.35, 0.62, 'rgba(0,0,0,0.4)');
  fillRR(g, -1.4, -0.8, 4.4, 1.6, 0.3, 'rgb(40,40,36)');
  line(g, 3, 0, 14, 0, 0.5, 'rgb(46,46,42)');
  line(g, 3, -0.12, 9, -0.12, 0.66, 'rgba(46,46,42,0.9)', 'butt');               // luva perfurada
  line(g, 3.2, -0.25, 13.8, -0.25, 0.14, 'rgba(255,250,230,0.25)');
  line(g, -1.4, 0, -2.6, -0.7, 0.3, 'rgb(40,40,36)'); line(g, -1.4, 0, -2.6, 0.7, 0.3, 'rgb(40,40,36)');
  fillRR(g, -0.6, 0.9, 2.2, 1.6, 0.2, 'rgb(84,88,56)');                          // caixa de munição
  g.restore();
  circle(g, -9.4, 1.2, 0.7, 'rgb(36,36,32)');
  void rng;
}

function shermanBarrel(g, d, P) {
  const L = d.gunLen;
  // luva de recuo (base grossa) + tubo afilado + boca
  const tube = (x0, x1, w0, w1, f) => {
    const gr = g.createLinearGradient(0, -w0 / 2, 0, w0 / 2);
    gr.addColorStop(0, rgb(P.base, 0.62 * f)); gr.addColorStop(0.35, rgb(P.base, 1.18 * f)); gr.addColorStop(0.55, rgb(P.base, 1.0 * f)); gr.addColorStop(1, rgb(P.base, 0.55 * f));
    g.beginPath(); g.moveTo(x0, -w0 / 2); g.lineTo(x1, -w1 / 2); g.lineTo(x1, w1 / 2); g.lineTo(x0, w0 / 2); g.closePath();
    g.fillStyle = gr; g.fill();
    g.lineWidth = 0.18; g.strokeStyle = 'rgba(10,10,8,0.7)'; g.stroke();
  };
  tube(12.6, 18, 2.9, 2.7, 0.95);
  tube(18, L - 0.6, 2.2, 1.95, 1);
  tube(L - 0.7, L, 2.3, 2.3, 1.05);
  circle(g, L, 0, 0.75, 'rgba(8,8,6,0.95)');
}

// ====================================================================== Panzer IV
const P4 = { tw: VEHICLES.panzer4.tread, pitch: VEHICLES.panzer4.pitch };

function p4Tracks(g, d, phase, P) {
  const hl = d.len / 2, hw = d.wid / 2;
  for (const s of [-1, 1]) trackStrip(g, -hl + 0.6, hl, s * (hw - P4.tw / 2), P4.tw, P4.pitch, phase, 'steel', P);
}

function p4Paint(g, d, P) {
  const hl = d.len / 2, hw = d.wid / 2, hs = d.skirt / 2, fy = hw - P4.tw - 0.3;
  // para-lamas sobre as esteiras
  for (const s of [-1, 1]) {
    fillRR(g, -hl + 3.6, s > 0 ? fy : -hw - 0.3, d.len - 8.6, hw + 0.3 - fy, 0.3, rgb(P.base, 0.96));
    // Schürzen: placas penduradas por fora (uma faltando do lado esquerdo)
    const n = 5, x0 = hl - 10.8, x1 = -hl + 2.4, pl = (x0 - x1) / n;
    for (let i = 0; i < n; i++) {
      if (s < 0 && i === 1) continue;
      const xa = x0 - (i + 1) * pl + 0.18, tilt = ((i * 37 + (s > 0 ? 11 : 0)) % 5) * 0.06 - 0.12;
      g.save(); g.translate(xa + pl / 2, s * (hs - 0.85)); g.rotate(tilt * 0.08);
      fillRR(g, -pl / 2 + 0.18, -0.85, pl - 0.36, 1.7, 0.15, rgb(P.base, 1.02));
      g.restore();
    }
  }
  // casco superior / casamata
  fillRR(g, -hl + 1.2, -fy, d.len - 1.8, fy * 2, 0.8, rgb(P.base));
  // glacis superior (estreito, inclinado) e placa de proa
  const gg = g.createLinearGradient(hl - 18.6, 0, hl, 0);
  gg.addColorStop(0, rgb(P.base, 0.88)); gg.addColorStop(0.15, rgb(P.base, 1.08)); gg.addColorStop(0.75, rgb(P.base, 1.02)); gg.addColorStop(1, rgb(P.base, 0.8));
  fillRR(g, hl - 18.6, -fy + 0.4, 18.4, (fy - 0.4) * 2, [0.3, 1.2, 1.2, 0.3], gg);
}

function p4Details(g, d, P, rng) {
  const hl = d.len / 2, hw = d.wid / 2, hs = d.skirt / 2, fy = hw - P4.tw - 0.3, tx = d.turretX;
  // Schürzen: suportes, bordas e mossas; trilho visível na placa que falta
  const n = 5, x0 = hl - 10.8, x1 = -hl + 2.4, pl = (x0 - x1) / n;
  for (const s of [-1, 1]) {
    line(g, x0, s * (hs - 1.9), x1, s * (hs - 1.9), 0.35, 'rgba(30,28,22,0.8)', 'butt'); // trilho de fixação
    for (let i = 0; i < n; i++) {
      const xa = x0 - (i + 1) * pl + 0.18, ya = s * (hs - 0.85);
      if (s < 0 && i === 1) {
        for (const t of [0.25, 0.75]) fillRR(g, xa + pl * t - 0.3, ya - 0.9, 0.6, 1.8, 0.1, 'rgba(34,32,26,0.85)');
        continue;
      }
      rr(g, xa + 0.18, ya - 0.85, pl - 0.36, 1.7, 0.15);
      g.lineWidth = 0.22; g.strokeStyle = 'rgba(14,12,8,0.7)'; g.stroke();
      line(g, xa + 0.4, ya - s * 0.65, xa + pl - 0.6, ya - s * 0.65, 0.16, 'rgba(255,250,225,0.3)', 'butt');
      for (const t of [0.22, 0.78]) fillRR(g, xa + pl * t - 0.35, ya - s * 1.35 - 0.35, 0.7, 0.9, 0.15, 'rgba(36,34,28,0.9)'); // ganchos
      if ((i + (s > 0 ? 1 : 0)) % 2) { g.beginPath(); g.arc(xa + pl * rng.range(0.3, 0.7), ya, 0.7, 0, Math.PI); g.lineWidth = 0.14; g.strokeStyle = 'rgba(0,0,0,0.35)'; g.stroke(); }
    }
    // borda do para-lama
    line(g, -hl + 3.8, s * (hw + 0.1), hl - 5.2, s * (hw + 0.1), 0.24, 'rgba(14,12,8,0.6)', 'butt');
    seam(g, -hl + 1.4, s * (fy - 0.15), hl - 18.4, s * (fy - 0.15));
  }
  // casamata: placa frontal vertical (vista de topo), visor do motorista e MG34 de proa
  line(g, hl - 18.6, -fy + 0.4, hl - 18.6, fy - 0.4, 1.1, rgb(P.base, 0.6), 'butt');
  fillRR(g, hl - 18.9, -7.4, 1.4, 3.6, 0.3, 'rgb(48,46,40)');
  circle(g, hl - 18.4, 5.6, 1.4, rgb(P.base, 0.78)); line(g, hl - 18, 5.6, hl - 15.8, 5.6, 0.45, 'rgb(38,38,34)');
  // escotilhas do motorista e do rádio-operador (bipartidas)
  for (const s of [-1, 1]) {
    const x = hl - 25.4, y = s * 6.0;
    plateOutline(g, x, y - 2.3, 5.2, 4.6, 0.5, 0.7);
    line(g, x + 2.6, y - 2.2, x + 2.6, y + 2.2, 0.2, 'rgba(14,12,8,0.7)', 'butt');
    hinge(g, x + 0.2, y - 2.6, x + 0.2, y + 2.6);
    hinge(g, x + 5.0, y - 2.6, x + 5.0, y + 2.6);
  }
  // escotilhas de acesso aos freios na proa (parafusadas)
  for (const s of [-1, 1]) {
    plateOutline(g, hl - 14.2, s * 5.2 - 2.9, 5.2, 5.8, 0.5, 0.7);
    hinge(g, hl - 14.2, s * 5.2 - 2.7, hl - 14.2, s * 5.2 + 2.7);
    rivets(g, hl - 13.4, s * 5.2 - 2.2, hl - 9.8, s * 5.2 - 2.2, 4, 0.22);
    rivets(g, hl - 13.4, s * 5.2 + 2.2, hl - 9.8, s * 5.2 + 2.2, 4, 0.22);
  }
  // blindagem adicional aparafusada (fileiras de parafusos) na proa
  rivets(g, hl - 15.4, -fy + 1.2, hl - 15.4, fy - 1.2, 12, 0.3);
  // elos de esteira sobressalentes pendurados na proa
  for (let i = 0; i < 8; i++) {
    const y = -8.4 + i * 2.1;
    fillRR(g, hl - 7.3 + 0.2, y - 0.85 + 0.25, 3.9, 1.7, 0.2, 'rgba(0,0,0,0.45)');
    fillRR(g, hl - 7.3, y - 0.85, 3.9, 1.7, 0.2, rgb(P.track, 1.25));
    line(g, hl - 6.6, y, hl - 4.0, y, 0.5, rgb(P.trackHi, 1.0), 'butt');
    fillRR(g, hl - 6.0, y - 0.3, 0.9, 0.6, 0.1, rgb(P.trackHi, 1.4));
  }
  line(g, hl - 7.6, -9.4, hl - 7.6, 9.4, 0.4, 'rgba(36,34,28,0.9)', 'butt'); // barra de fixação
  // ganchos de reboque e luz Notek / farol Bosch no para-lama esquerdo
  for (const s of [-1, 1]) { g.beginPath(); g.arc(hl + 0.1, s * 9.2, 0.9, -Math.PI / 2, Math.PI / 2); g.lineWidth = 0.5; g.strokeStyle = rgb(P.metal, 1.2); g.stroke(); }
  circle(g, hl - 6.4, -hw + 1.2, 0.95, 'rgb(46,46,40)'); circle(g, hl - 6.1, -hw + 1.2, 0.55, 'rgba(200,210,190,0.6)');
  fillRR(g, hl - 9.2, hw - 1.8, 1.1, 0.9, 0.2, 'rgb(50,50,44)');
  // anel da torre
  g.beginPath(); g.arc(tx, 0, 11.0, 0, TAU); g.lineWidth = 0.5; g.strokeStyle = 'rgba(16,14,10,0.6)'; g.stroke();
  // convés do motor: escotilhas, grades laterais de admissão e radiador
  seam(g, -7.2, -fy, -7.2, fy);
  for (const s of [-1, 1]) {
    plateOutline(g, -hl + 11.6, s > 0 ? 0.3 : -5.6, 15.4, 5.3, 0.5, 0.65);
    hinge(g, -hl + 12.2, s * 0.6, -hl + 26.4, s * 0.6);
    grille(g, -hl + 5, s > 0 ? 6.1 : -10.9, 18.6, 4.8, 0.62, true);
  }
  // Balkenkreuz na placa traseira do convés
  balkenkreuz(g, -hl + 6.8, 0, 7.6);
  // escape: silencioso grande na traseira (ferrugem e fuligem) + gerador auxiliar
  const mx = -hl - 1.2;
  const mg = g.createLinearGradient(mx - 1.4, 0, mx + 1.4, 0);
  mg.addColorStop(0, 'rgb(58,40,30)'); mg.addColorStop(0.45, 'rgb(122,82,52)'); mg.addColorStop(1, 'rgb(46,34,26)');
  fillRR(g, mx - 1.5 + 0.25, -6 + 0.3, 3.0, 12, 1.4, 'rgba(0,0,0,0.4)');
  fillRR(g, mx - 1.5, -6, 3.0, 12, 1.4, mg);
  for (let i = 0; i < 10; i++) { g.fillStyle = `rgba(30,20,14,${rng.range(0.2, 0.5)})`; g.fillRect(mx - 1.2 + rng.range(0, 2.2), -5.6 + rng.range(0, 11), 0.5, 0.4); }
  circle(g, mx + 0.2, 8.4, 1.0, 'rgb(64,46,34)');
  // ferramentas: macaco, pá, cortador de arame, extintor, tubo de limpeza do cano
  const jx = -hl + 5.4, jy = -hw + 1.9;
  fillRR(g, jx + 0.25, jy - 1.1 + 0.3, 6.4, 2.2, 0.6, 'rgba(0,0,0,0.4)');
  fillRR(g, jx, jy - 1.1, 6.4, 2.2, 0.6, rgb(P.metal, 1.15));
  line(g, jx + 0.5, jy - 0.5, jx + 5.9, jy - 0.5, 0.25, 'rgba(255,250,230,0.25)');
  fillRR(g, jx - 1.4, jy - 1.4, 1.4, 2.8, 0.3, rgb(P.metal, 0.9));
  shovel(g, hl - 21, -hw + 1.9, Math.PI, 12, P);
  bar(g, -hl + 13.4, hw - 1.4, 0, 22, 1.25, rgb(P.base, 0.85), 0.22);           // tubo das varetas de limpeza
  for (const t of [0.15, 0.85]) fillRR(g, -hl + 13.4 + 22 * t - 0.3, hw - 2.3, 0.6, 1.8, 0.1, 'rgba(34,32,26,0.85)');
  fillRR(g, hl - 15, hw - 2.4, 3.6, 1.6, 0.7, 'rgb(120,36,30)');                // extintor
  line(g, hl - 17.6, -hw + 1.9, hl - 13.6, -hw + 1.9, 0.6, rgb(P.metal, 1.1));    // alicate de arame
  axe(g, -hl + 13, -hw + 1.6, 0, 8, P);
  // antena de rádio (2 m) inclinada para trás + base
  circle(g, -6.0, fy - 1.1, 0.8, 'rgb(38,38,34)');
  line(g, -6.0, fy - 1.1, -24, fy + 1.8, 0.2, 'rgba(30,30,26,0.85)');
  // fuligem traseira
  const eg = g.createLinearGradient(-hl, 0, -hl + 4, 0);
  eg.addColorStop(0, 'rgba(14,12,10,0.55)'); eg.addColorStop(1, 'rgba(14,12,10,0)');
  g.fillStyle = eg; g.fillRect(-hl + 1, -fy + 1, 4, (fy - 1) * 2);
}

function balkenkreuz(g, x, y, S, a = 0) {
  g.save(); g.translate(x, y); g.rotate(a);
  const w = S * 0.32, L = S / 2;
  g.fillStyle = '#efeee6';                                   // bordas brancas
  g.fillRect(-L, -w / 2 - 0.55, S, w + 1.1); g.fillRect(-w / 2 - 0.55, -L, w + 1.1, S);
  g.fillStyle = '#141414';
  g.fillRect(-L + 0.55, -w / 2, S - 1.1, w); g.fillRect(-w / 2, -L + 0.55, w, S - 1.1);
  g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(-L, w / 2 + 0.2, S, 0.35);
  g.restore();
}

const P4T = [[8.2, -6.2], [4.2, -8.8], [-9.6, -9.6], [-12.6, -6.8], [-12.6, 6.8], [-9.6, 9.6], [4.2, 8.8], [8.2, 6.2]];
const P4SK = [[3.6, -12.4], [-12.4, -12.8], [-16.4, -9.2], [-17.6, 0], [-16.4, 9.2], [-12.4, 12.8], [3.6, 12.4]];

function p4TurretPaint(g, P) {
  // Schürzen da torre (cinta em ferradura, aberta na frente)
  g.lineJoin = 'round';
  g.beginPath(); g.moveTo(P4SK[0][0], P4SK[0][1]);
  for (let i = 1; i < P4SK.length; i++) g.lineTo(P4SK[i][0], P4SK[i][1]);
  g.lineWidth = 1.7; g.strokeStyle = rgb(P.base, 1.02); g.stroke();
  // suportes ligando a cinta à torre
  for (const [x0, y0, x1, y1] of [[1.5, -12.4, 1.5, -8.9], [-8, -12.7, -8, -9.6], [1.5, 12.4, 1.5, 8.9], [-8, 12.7, -8, 9.6], [-14.5, 0, -12.6, 0]]) line(g, x0, y0, x1, y1, 0.6, rgb(P.base, 0.8), 'butt');
  // corpo da torre (faces inclinadas) e cúpula do comandante
  polyPath(g, P4T); g.fillStyle = rgb(P.base, 1.04); g.fill();
  circle(g, -10.2, 0, 3.9, rgb(P.base, 0.98));
  // mantelete interno
  const mg = g.createLinearGradient(7.2, 0, 10.4, 0);
  mg.addColorStop(0, rgb(P.base, 0.9)); mg.addColorStop(0.5, rgb(P.base, 1.08)); mg.addColorStop(1, rgb(P.base, 0.78));
  fillRR(g, 7.2, -5.4, 3.2, 10.8, 0.9, mg);
}

function p4TurretDetails(g, P) {
  // faces laterais inclinadas: faixas mais escuras junto às bordas
  g.save(); polyPath(g, P4T); g.clip();
  for (const s of [-1, 1]) {
    const gr = g.createLinearGradient(0, s * 9.6, 0, s * 6.6);
    gr.addColorStop(0, 'rgba(0,0,0,0.32)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(-14, s > 0 ? 6.6 : -9.8, 23, 3.2);
  }
  g.restore();
  polyPath(g, P4T); g.lineWidth = 0.35; g.strokeStyle = 'rgba(14,12,8,0.75)'; g.stroke();
  // bordas da cinta da torre
  g.beginPath(); g.moveTo(P4SK[0][0], P4SK[0][1]);
  for (let i = 1; i < P4SK.length; i++) g.lineTo(P4SK[i][0], P4SK[i][1]);
  g.lineWidth = 0.18; g.strokeStyle = 'rgba(255,250,225,0.3)'; g.stroke();
  for (const s of [-1, 1]) {
    line(g, 3.6, s * (12.4 + 0.85), -12.4, s * (12.8 + 0.85), 0.2, 'rgba(14,12,8,0.6)', 'butt');
    // portas de acesso na cinta (contorno)
    line(g, -1.5, s * 12.5, -1.5, s * 13.3, 0.18, 'rgba(14,12,8,0.6)', 'butt');
    line(g, -6.5, s * 12.6, -6.5, s * 13.4, 0.18, 'rgba(14,12,8,0.6)', 'butt');
  }
  // cúpula do comandante: blocos de visão + escotilha bipartida
  for (let i = 0; i < 5; i++) {
    const a = Math.PI * 0.2 + (i / 4) * Math.PI * 1.6 - Math.PI;
    const x = -10.2 + Math.cos(a) * 3.5, y = Math.sin(a) * 3.5;
    periscope(g, x, y, 0.6, 1.2, a);
  }
  roundHatch(g, -10.2, 0, 2.7, true, P);
  // teto: ventilador, porta de sinalização, olhais
  circle(g, 2.6, 2.4, 1.2, 'rgba(0,0,0,0.35)'); circle(g, 2.4, 2.2, 1.1, rgb(P.base, 1.12)); circle(g, 2.1, 1.9, 0.45, 'rgba(255,250,230,0.3)');
  roundHatch(g, -2.4, -4.2, 1.0, false, P);
  for (const [x, y] of [[-6, -9], [-6, 9], [5, -7.8], [5, 7.8]]) { g.beginPath(); g.arc(x, y, 0.55, 0, TAU); g.lineWidth = 0.28; g.strokeStyle = rgb(P.metal, 1.2); g.stroke(); }
  rivets(g, 7.6, -4.6, 7.6, 4.6, 5, 0.26);
  // MG34 coaxial (à esquerda) e abertura da mira
  line(g, 10.2, -2.6, 11.6, -2.6, 0.5, 'rgb(36,36,32)');
  circle(g, 10.4, -2.6, 0.5, 'rgba(8,8,6,0.9)');
  circle(g, 10.1, -4.3, 0.42, 'rgba(8,8,6,0.85)');
}

function p4Barrel(g, d, P) {
  const L = d.gunLen;
  const tube = (x0, x1, w0, w1, f) => {
    const gr = g.createLinearGradient(0, -w0 / 2, 0, w0 / 2);
    gr.addColorStop(0, rgb(P.base, 0.6 * f)); gr.addColorStop(0.35, rgb(P.base, 1.15 * f)); gr.addColorStop(0.55, rgb(P.base, 0.98 * f)); gr.addColorStop(1, rgb(P.base, 0.52 * f));
    g.beginPath(); g.moveTo(x0, -w0 / 2); g.lineTo(x1, -w1 / 2); g.lineTo(x1, w1 / 2); g.lineTo(x0, w0 / 2); g.closePath();
    g.fillStyle = gr; g.fill();
    g.lineWidth = 0.16; g.strokeStyle = 'rgba(10,10,8,0.7)'; g.stroke();
  };
  tube(9.8, 14.4, 3.0, 2.6, 0.95);
  tube(14.4, L - 3.4, 1.95, 1.7, 1);
  // faixas de camuflagem no cano
  g.save(); g.beginPath(); g.rect(14.4, -1.2, L - 18, 2.4); g.clip();
  for (let x = 17; x < L - 4; x += 6.5) { g.fillStyle = rgb(P.camo[(x | 0) % 2], 1, 0.85); g.fillRect(x, -1.2, 2.6, 2.4); }
  g.restore();
  // freio de boca de câmara dupla
  const bx = L - 3.4;
  const bg = g.createLinearGradient(0, -1.7, 0, 1.7);
  bg.addColorStop(0, 'rgb(40,40,36)'); bg.addColorStop(0.4, 'rgb(96,94,86)'); bg.addColorStop(1, 'rgb(34,34,30)');
  fillRR(g, bx, -1.7, 3.4, 3.4, 0.45, bg);
  for (const x of [bx + 0.85, bx + 2.15]) fillRR(g, x, -1.75, 0.5, 3.5, 0.1, 'rgba(8,8,6,0.95)');
  circle(g, L, 0, 0.6, 'rgba(8,8,6,0.95)');
}

// ====================================================================== montagem
function silhouette(src) {
  const s = makeCanvas(src.width, src.height), g = s.getContext('2d');
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = '#0b0c08';
  g.fillRect(0, 0, s.width, s.height);
  return s;
}

/** Contorno de legibilidade (silhueta deslocada em 8 direções) + figura. */
function compose(fig, sil) {
  const c = makeCanvas(fig.width, fig.height), g = c.getContext('2d');
  g.globalAlpha = 0.5;
  for (const [dx, dy] of [[-1.5, 0], [1.5, 0], [0, -1.5], [0, 1.5], [-1, -1], [1, 1], [-1, 1], [1, -1]]) g.drawImage(sil, dx, dy);
  g.globalAlpha = 1;
  g.drawImage(fig, 0, 0);
  return c;
}

function mips(c) {
  const out = [c];
  let src = c;
  for (let k = 0; k < 2; k++) {
    const m = makeCanvas(Math.max(2, Math.round(src.width / 2)), Math.max(2, Math.round(src.height / 2))), g = m.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, 0, 0, m.width, m.height);
    out.push(m);
    src = m;
  }
  return out;
}

/** Sombra projetada: silhueta em 1/4 da resolução, desfocada uma vez. */
function shadowOf(sil) {
  const w = Math.round(sil.width / 4) + 4, h = Math.round(sil.height / 4) + 4;
  const c = makeCanvas(w, h), g = c.getContext('2d');
  g.filter = 'blur(1.1px)';
  g.drawImage(sil, 2, 2, w - 4, h - 4);
  return c;
}

/** Destroço: escurece (queimado), manchas de cinza e ferrugem. */
function burnt(src, seed) {
  const c = makeCanvas(src.width, src.height), g = c.getContext('2d'), rng = new RNG(seed);
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = 'rgba(26,22,18,0.78)'; g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 40; i++) {
    const x = rng.range(0, c.width), y = rng.range(0, c.height), r = rng.range(4, 18);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const col = rng.chance(0.5) ? '110,62,36' : rng.chance(0.5) ? '84,80,74' : '10,8,6';
    gr.addColorStop(0, `rgba(${col},0.55)`); gr.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return c;
}

/** Decalque do rastro: as duas faixas das esteiras num trecho curto (carimbado a cada ~7 unidades). */
function trackDecal(d, kind, fresh) {
  const hw = d.wid / 2, tw = kind === 'rubber' ? SH.tw : P4.tw, pitch = kind === 'rubber' ? SH.pitch : P4.pitch;
  const R = hw + 1, k = 3, S = Math.ceil(R * 2 * k), c = makeCanvas(S, S), g = c.getContext('2d');
  g.setTransform(k, 0, 0, k, S / 2, S / 2);
  const seg = 9;
  for (const s of [-1, 1]) {
    const yc = s * (hw - tw / 2);
    // faixa de terra compactada com bordas suaves
    const gr = g.createLinearGradient(0, yc - tw / 2 - 0.6, 0, yc + tw / 2 + 0.6);
    const a = fresh ? 0.5 : 0.2;
    gr.addColorStop(0, 'rgba(40,30,20,0)'); gr.addColorStop(0.18, `rgba(40,30,20,${a})`); gr.addColorStop(0.82, `rgba(40,30,20,${a})`); gr.addColorStop(1, 'rgba(40,30,20,0)');
    g.fillStyle = gr;
    g.fillRect(-seg / 2, yc - tw / 2 - 0.6, seg, tw + 1.2);
    // marcas das garras/chevrons
    g.lineWidth = pitch * 0.34;
    g.strokeStyle = `rgba(22,16,10,${fresh ? 0.55 : 0.22})`;
    g.beginPath();
    for (let x = -seg / 2 + pitch * 0.5; x < seg / 2; x += pitch) {
      if (kind === 'rubber') { g.moveTo(x - pitch * 0.25, yc - tw * 0.4); g.lineTo(x + pitch * 0.2, yc); g.lineTo(x - pitch * 0.25, yc + tw * 0.4); }
      else { g.moveTo(x, yc - tw * 0.44); g.lineTo(x, yc + tw * 0.44); }
    }
    g.stroke();
    if (fresh) { // bordas de terra revolvida, mais claras
      g.fillStyle = 'rgba(150,128,96,0.22)';
      g.fillRect(-seg / 2, yc - tw / 2 - 0.9, seg, 0.5); g.fillRect(-seg / 2, yc + tw / 2 + 0.4, seg, 0.5);
    }
  }
  return { img: c, r: R };
}

function buildOne(key) {
  const d = VEHICLES[key], P = PAL[key], sher = key === 'sherman';
  const rng = new RNG(sher ? 1944 : 1943);
  const HL = d.len / 2 + 5, HWu = (d.skirt || d.wid) / 2 + 4;
  const W = HL * 2, H = HWu * 2;

  // ---- corpo pintado + camuflagem + desgaste + detalhes
  const [body, bg] = canvasFor(W, H);
  (sher ? shermanPaint : p4Paint)(bg, d, P);
  applyCamo(body, P, sher ? 77 : 91, W, H);
  weather(body, P, sher ? 5 : 6, W, H);
  bg.setTransform(K, 0, 0, K, body.width / 2, body.height / 2);
  (sher ? shermanDetails : p4Details)(bg, d, P, rng);

  // ---- 4 quadros de esteira (elos deslocados) + corpo
  const figs = [];
  for (let f = 0; f < 4; f++) {
    const [fig, fg] = canvasFor(W, H);
    (sher ? shermanTracks : p4Tracks)(fg, d, f / 4, P);
    fg.setTransform(1, 0, 0, 1, 0, 0);
    fg.drawImage(body, 0, 0);
    figs.push(fig);
  }
  const hullSil = silhouette(figs[0]);
  const hull = { frames: figs.map((f) => ({ l: mips(compose(f, hullSil)) })), w: W, h: H };
  hull.burnt = { l: mips(burnt(hull.frames[0].l[0], 3)) };
  hull.shadow = shadowOf(hullSil);

  // ---- torre (pivô no centro do canvas)
  const TW = 38, TH = 32;
  const [tur, tg] = canvasFor(TW, TH);
  (sher ? shermanTurretPaint : p4TurretPaint)(tg, P);
  applyCamo(tur, P, sher ? 13 : 17, TW, TH, 1.4);
  weather(tur, P, sher ? 8 : 9, TW, TH, sher);
  tg.setTransform(K, 0, 0, K, tur.width / 2, tur.height / 2);
  (sher ? shermanTurretDetails : p4TurretDetails)(tg, P, rng);
  const turSil = silhouette(tur);
  const turret = { l: mips(compose(tur, turSil)), w: TW, h: TH };
  turret.burnt = { l: mips(burnt(turret.l[0], 5)) };

  // ---- cano (mesmo pivô; desenhado por baixo do mantelete, recua no disparo)
  const BW = (d.gunLen + 3) * 2, BH = 6;
  const [brl, bgc] = canvasFor(BW, BH);
  (sher ? shermanBarrel : p4Barrel)(bgc, d, P);
  const brlSil = silhouette(brl);
  const barrel = { l: mips(compose(brl, brlSil)), w: BW, h: BH };
  barrel.burnt = { l: mips(burnt(barrel.l[0], 7)) };

  // ---- sombra da torre + cano (mesmo canvas)
  const [ts, tsg] = canvasFor(BW, TH);
  tsg.setTransform(1, 0, 0, 1, 0, 0);
  tsg.drawImage(turSil, (ts.width - turSil.width) / 2, 0);
  tsg.drawImage(brlSil, 0, (ts.height - brlSil.height) / 2);
  turret.shadow = shadowOf(ts);
  turret.shadowW = BW; turret.shadowH = TH;

  return {
    key, def: d, hull, turret, barrel,
    track: trackDecal(d, sher ? 'rubber' : 'steel', false),
    trackFresh: trackDecal(d, sher ? 'rubber' : 'steel', true),
  };
}

/** Constrói a arte de todos os blindados (cede o quadro entre tanques). */
export async function buildTankArt(yieldFn = null) {
  const out = {};
  for (const key of Object.keys(VEHICLES)) {
    out[key] = buildOne(key);
    if (yieldFn) await yieldFn();
  }
  return out;
}
