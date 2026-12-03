/*
 * menu/art_table.js — tampo de carvalho da mesa de comando (pré-renderizado).
 *
 * Tábuas de carvalho com veios ondulados, raios medulares (as "manchas" claras
 * típicas do carvalho), poros, juntas, nós, riscos e verniz gasto; luz quente
 * do lampião já embutida. Itens planos (ordens datilografadas, lápis, placas
 * de identificação) e as sombras projetadas de TODOS os objetos (mesma luz)
 * também vão para a textura: por quadro, a mesa é só um punhado de drawImage.
 */
import { makeCanvas, RNG, TAU } from '../engine.js';
import { TYPE } from './art_map.js';

export const TABLE_W = 2000, TABLE_H = 1250; // mm
export const LAMP = { x: 860, y: 330, z: 1500 };

function rr(g, x, y, w, h, r) {
  g.beginPath();
  if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
}

function plank(g, rng, x0, y0, w, h, tone) {
  const base = g.createLinearGradient(0, y0, 0, y0 + h);
  const c0 = `rgb(${108 + tone},${72 + tone * 0.7},${42 + tone * 0.4})`, c1 = `rgb(${124 + tone},${85 + tone * 0.7},${50 + tone * 0.4})`;
  base.addColorStop(0, c0); base.addColorStop(0.5, c1); base.addColorStop(1, c0);
  g.fillStyle = base; g.fillRect(x0, y0, w, h);
  // veios: linhas longas onduladas, algumas formando "catedrais"
  const lines = Math.floor(h / 1.6);
  for (let i = 0; i < lines; i++) {
    const yb = y0 + (i + rng.next()) * (h / lines);
    const f1 = rng.range(0.002, 0.006), f2 = rng.range(0.011, 0.02), p1 = rng.range(0, TAU), p2 = rng.range(0, TAU);
    const a1 = rng.range(2, 9), a2 = rng.range(0.4, 1.6), cath = rng.chance(0.18) ? rng.range(6, 18) : 0, cx = rng.range(x0, x0 + w);
    const dark = rng.chance(0.62);
    g.strokeStyle = dark ? `rgba(52,30,14,${rng.range(0.08, 0.26)})` : `rgba(190,140,90,${rng.range(0.05, 0.14)})`;
    g.lineWidth = rng.range(0.4, dark ? 2.2 : 1.4);
    g.beginPath();
    for (let x = x0; x <= x0 + w + 20; x += 20) {
      const d = (x - cx) / 160, bump = cath ? cath * Math.exp(-d * d) : 0;
      const y = yb + Math.sin(x * f1 + p1) * a1 + Math.sin(x * f2 + p2) * a2 - bump;
      x === x0 ? g.moveTo(x, y) : g.lineTo(x, y);
    }
    g.stroke();
  }
  // raios medulares do carvalho (lâminas claras curtas) e poros escuros
  for (let i = 0; i < w * h * 0.0024; i++) {
    const x = rng.range(x0, x0 + w), y = rng.range(y0, y0 + h);
    g.fillStyle = `rgba(214,170,112,${rng.range(0.05, 0.16)})`;
    g.beginPath(); g.ellipse(x, y, rng.range(3, 16), rng.range(0.5, 1.6), rng.range(-0.08, 0.08), 0, TAU); g.fill();
  }
  g.fillStyle = 'rgba(40,22,10,0.22)';
  for (let i = 0; i < w * h * 0.012; i++) g.fillRect(rng.range(x0, x0 + w), rng.range(y0, y0 + h), rng.range(1, 3.5), 0.45);
  // nó ocasional
  if (rng.chance(0.55)) {
    const kx = rng.range(x0 + 80, x0 + w - 80), ky = rng.range(y0 + 30, y0 + h - 30), r = rng.range(5, 11);
    for (let j = 6; j >= 0; j--) {
      g.strokeStyle = `rgba(50,28,12,${0.12 + (6 - j) * 0.05})`; g.lineWidth = 1;
      g.beginPath(); g.ellipse(kx, ky, r + j * 3.4, (r + j * 3.4) * 0.42, 0, 0, TAU); g.stroke();
    }
    g.fillStyle = 'rgba(45,24,10,0.7)'; g.beginPath(); g.ellipse(kx, ky, r, r * 0.55, 0, 0, TAU); g.fill();
  }
  // junta entre tábuas (sulco escuro + chanfro iluminado)
  g.fillStyle = 'rgba(20,10,4,0.75)'; g.fillRect(x0, y0, w, 2.2);
  g.fillStyle = 'rgba(220,170,110,0.18)'; g.fillRect(x0, y0 + 2.2, w, 1.4);
  g.fillStyle = 'rgba(20,10,4,0.25)'; g.fillRect(x0, y0 + h - 2, w, 2);
}

/** Folha datilografada (ordens de operação) com linhas de texto. */
function sheet(g, rng, x, y, w, h, rot, title) {
  g.save(); g.translate(x, y); g.rotate(rot);
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(-w / 2 + 3, -h / 2 + 4, w, h);
  g.fillStyle = '#e4dcc6'; g.fillRect(-w / 2, -h / 2, w, h);
  const gr = g.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
  gr.addColorStop(0, 'rgba(255,250,235,0.25)'); gr.addColorStop(1, 'rgba(120,90,50,0.18)');
  g.fillStyle = gr; g.fillRect(-w / 2, -h / 2, w, h);
  g.fillStyle = '#2a241c'; g.font = `bold 9px ${TYPE}`; g.textBaseline = 'top';
  g.fillText(title, -w / 2 + 16, -h / 2 + 16);
  g.font = `6.2px ${TYPE}`;
  const words = ['OBJ', 'SETOR', 'DOG', 'EASY', 'FOX', 'CHARLIE', 'H+30', 'RCT', 'BN', 'CIA', 'LCVP', 'LCT', 'DD', 'PRAIA', 'SAÍDA', 'D-1', 'D-3', 'VIERVILLE', 'LES MOULINS', 'ST-LAURENT', 'COLLEVILLE', 'MG', 'ART.', 'NAVAL', 'APOIO', 'ONDA', '1ª', '2ª', 'ENGENHARIA', 'MINAS', 'OBSTÁCULOS'];
  for (let ly = -h / 2 + 34; ly < h / 2 - 16; ly += 9.5) {
    let lx = -w / 2 + 16 + (rng.chance(0.2) ? 14 : 0), line = '';
    while (line.length < (w - 40) / 3.9) line += rng.pick(words) + ' ';
    if (rng.chance(0.15)) { ly += 4; continue; }
    g.fillStyle = `rgba(30,26,20,${rng.range(0.6, 0.85)})`;
    g.fillText(line.slice(0, Math.floor((w - 36 - (lx + w / 2 - 16)) / 3.75)), lx, ly);
  }
  g.restore();
}

/** Sombras projetadas de todos os objetos (coordenadas do mundo, em mm). */
export function drawShadows(g, list) {
  const L = LAMP;
  const ell = (x, y, rx, ry, rot, a) => { g.fillStyle = `rgba(18,10,4,${a})`; g.beginPath(); g.ellipse(x, y, Math.max(0.5, rx), Math.max(0.5, ry), rot, 0, TAU); g.fill(); };
  const off = (x, y, h) => { const k = h / Math.max(100, L.z - h); return [(x - L.x) * k, (y - L.y) * k]; };
  for (const o of list) {
    if (o.type === 'round') {
      const [dx, dy] = off(o.x, o.y, o.h);
      for (let pass = 0; pass < 4; pass++) {
        const spread = pass * o.soft, a = [0.07, 0.045, 0.03, 0.02][pass];
        for (let i = 0; i <= 10; i++) {
          const t = i / 10, s = 1 + (o.top - 1) * t;
          ell(o.x + dx * t, o.y + dy * t, o.rx * s + spread, o.ry * s + spread, o.rot, a);
        }
      }
      ell(o.x, o.y, o.rx * 1.02, o.ry * 1.02, o.rot, 0.35);             // oclusão de contato
    } else if (o.type === 'box') {
      const [dx, dy] = off(o.x, o.y, o.h);
      for (let pass = 0; pass < 4; pass++) {
        const sp = pass * o.soft, a = [0.09, 0.05, 0.03, 0.02][pass];
        g.fillStyle = `rgba(18,10,4,${a})`;
        for (let i = 0; i <= 8; i++) {
          const t = i / 8;
          g.save(); g.translate(o.x + dx * t, o.y + dy * t); g.rotate(o.rot);
          rr(g, -o.l / 2 - sp, -o.w / 2 - sp, o.l + sp * 2, o.w + sp * 2, 3 + sp); g.fill();
          g.restore();
        }
      }
      g.save(); g.translate(o.x, o.y); g.rotate(o.rot); g.fillStyle = 'rgba(18,10,4,0.4)'; g.fillRect(-o.l / 2 - 1, -o.w / 2 - 1, o.l + 2, o.w + 2); g.restore();
    } else if (o.type === 'line') {
      const [ax, ay] = off(o.x0, o.y0, o.z0), [bx, by] = off(o.x1, o.y1, o.z1);
      g.lineCap = 'round';
      for (let pass = 0; pass < 3; pass++) {
        g.strokeStyle = `rgba(18,10,4,${[0.22, 0.1, 0.05][pass]})`; g.lineWidth = o.w + pass * o.soft * 2;
        g.beginPath(); g.moveTo(o.x0 + ax, o.y0 + ay); g.lineTo(o.x1 + bx, o.y1 + by); g.stroke();
      }
    }
  }
}

/** Tampo da mesa inteiro em `k` px/mm (sombras incluídas, exceto as sobre o mapa). */
export function buildTable(layout, k = 0.85) {
  const W = TABLE_W, H = TABLE_H, c = makeCanvas(W * k, H * k), g = c.getContext('2d');
  const rng = new RNG(4401);
  g.scale(k, k);
  // tábuas (com emendas de topo deslocadas)
  const PH = 172;
  for (let y = -40, row = 0; y < H; y += PH, row++) {
    let x = -rng.range(0, 600);
    while (x < W) {
      const len = rng.range(900, 1700), tone = rng.range(-14, 12);
      plank(g, rng, x, y, len, PH, tone);
      g.fillStyle = 'rgba(20,10,4,0.6)'; g.fillRect(x + len - 1.5, y, 2, PH);
      x += len;
    }
  }
  // verniz gasto: riscos, marcas de copo, mancha de tinta
  for (let i = 0; i < 260; i++) {
    const x = rng.range(0, W), y = rng.range(0, H), a = rng.range(-0.5, 0.5), l = rng.range(10, 70);
    g.strokeStyle = `rgba(230,190,140,${rng.range(0.04, 0.1)})`; g.lineWidth = rng.range(0.3, 0.9);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  for (const [x, y, r] of [[560, 900, 40], [1640, 220, 36]]) {
    g.strokeStyle = 'rgba(40,20,8,0.25)'; g.lineWidth = 3;
    g.beginPath(); g.arc(x, y, r, 0.2, TAU - 0.6); g.stroke();
    g.strokeStyle = 'rgba(220,180,130,0.08)'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, r - 3, 0, TAU); g.stroke();
  }
  g.fillStyle = 'rgba(15,15,35,0.5)';
  g.beginPath(); g.ellipse(1610, 520, 9, 6, 0.4, 0, TAU); g.fill();
  for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(1610 + rng.range(-20, 20), 520 + rng.range(-14, 14), rng.range(1, 2.6), 0, TAU); g.fill(); }

  // itens planos: ordens datilografadas sob o mapa (lado do menu), envelope, lápis e placas
  sheet(g, rng, 520, 470, 210, 290, -0.12, 'ORDEM DE OPERAÇÕES Nº 7');
  sheet(g, rng, 600, 660, 210, 290, 0.06, 'ANEXO 3 — PLANO DE FOGOS');
  g.save(); g.translate(430, 820); g.rotate(-0.3);
  g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(-118, -68, 240, 140);
  g.fillStyle = '#b89c6c'; g.fillRect(-120, -70, 240, 140);
  g.strokeStyle = 'rgba(80,55,25,0.5)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-120, -70); g.lineTo(0, 8); g.lineTo(120, -70); g.stroke();
  g.fillStyle = 'rgba(150,30,25,0.7)'; g.font = `bold 12px ${TYPE}`; g.fillText('SECRETO', -100, 50);
  g.restore();
  // lápis de cera vermelho (hexagonal) com ponta apontada
  g.save(); g.translate(1180, 905); g.rotate(-0.18);
  g.fillStyle = 'rgba(15,8,3,0.35)'; g.fillRect(-82, -1, 172, 9);
  g.fillStyle = '#9b2a1f'; g.fillRect(-85, -4, 150, 8);
  g.fillStyle = '#c4473a'; g.fillRect(-85, -4, 150, 2.6);
  g.fillStyle = '#6e1a12'; g.fillRect(-85, 2.2, 150, 1.8);
  g.fillStyle = '#d8b88a'; g.beginPath(); g.moveTo(65, -4); g.lineTo(86, 0); g.lineTo(65, 4); g.fill();
  g.fillStyle = '#b4221c'; g.beginPath(); g.moveTo(80, -1.2); g.lineTo(86, 0); g.lineTo(80, 1.2); g.fill();
  g.restore();
  // placas de identificação com corrente de bolinhas
  g.save(); g.translate(1250, 1010);
  for (let i = 0; i < 70; i++) {
    const t = i / 70, x = -120 + t * 150 + Math.sin(t * 9) * 14, y = -60 + t * 70 + Math.cos(t * 6) * 18;
    g.fillStyle = 'rgba(15,8,3,0.4)'; g.beginPath(); g.arc(x + 1.5, y + 1.5, 1.6, 0, TAU); g.fill();
    g.fillStyle = '#a8a69c'; g.beginPath(); g.arc(x, y, 1.5, 0, TAU); g.fill();
  }
  for (const [x, y, r] of [[30, 6, 0.3], [44, 16, -0.2]]) {
    g.save(); g.translate(x, y); g.rotate(r);
    g.fillStyle = 'rgba(15,8,3,0.45)'; rr(g, -23, -12, 50, 30, 7); g.fill();
    const mg = g.createLinearGradient(-25, -15, 25, 15); mg.addColorStop(0, '#d9d7cc'); mg.addColorStop(1, '#8d8b80');
    g.fillStyle = mg; rr(g, -25, -14, 50, 28, 7); g.fill();
    g.fillStyle = 'rgba(40,40,35,0.6)'; g.font = `5px ${TYPE}`; g.fillText('J. MILLER', -18, -3); g.fillText('3352 9441 T43', -18, 4); g.fillText('O  CATÓLICO', -18, 10);
    g.restore();
  }
  g.restore();

  // jugular do capacete caída sobre a mesa
  if (layout.helmet) {
    const h = layout.helmet;
    g.save(); g.translate(h.x, h.y); g.rotate(h.rot);
    for (const [w, col] of [[16, 'rgba(15,8,3,0.4)'], [13, '#5b5236'], [2, 'rgba(200,190,150,0.25)']]) {
      g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round';
      g.beginPath(); g.moveTo(-h.rx * 0.92, 10); g.bezierCurveTo(-h.rx * 1.25, h.ry * 0.9, h.rx * 0.2, h.ry * 1.45, h.rx * 0.7, h.ry * 0.95); g.stroke();
    }
    g.fillStyle = '#8c8670'; g.fillRect(-h.rx * 0.25, h.ry * 1.17, 22, 14);
    g.strokeStyle = '#3d3a2c'; g.lineWidth = 2; g.strokeRect(-h.rx * 0.25, h.ry * 1.17, 22, 14);
    g.restore();
  }

  drawShadows(g, layout.shadows);

  // luz do lampião (quente no centro) e queda para as bordas
  const lg = g.createRadialGradient(LAMP.x + 120, LAMP.y + 160, 40, LAMP.x + 120, LAMP.y + 160, 1150);
  lg.addColorStop(0, 'rgba(255,190,110,0.16)'); lg.addColorStop(0.35, 'rgba(255,170,90,0.05)');
  lg.addColorStop(0.7, 'rgba(10,5,2,0.3)'); lg.addColorStop(1, 'rgba(6,3,1,0.72)');
  g.fillStyle = lg; g.fillRect(0, 0, W, H);
  return c;
}

/** Luz do lampião aplicada ao mapa (mesmo gradiente, no referencial do mapa). */
export function lightMap(mapCanvas, layout, k) {
  const g = mapCanvas.getContext('2d'), M = layout.map;
  g.save();
  g.setTransform(k, 0, 0, k, 0, 0);
  g.translate(M.w / 2, M.h / 2); g.rotate(-M.rot); g.translate(-M.x, -M.y);
  g.globalCompositeOperation = 'source-atop';
  drawShadows(g, layout.shadows.filter((o) => !o.table));
  const lg = g.createRadialGradient(LAMP.x + 120, LAMP.y + 160, 40, LAMP.x + 120, LAMP.y + 160, 1150);
  lg.addColorStop(0, 'rgba(255,200,120,0.14)'); lg.addColorStop(0.35, 'rgba(255,170,90,0.04)');
  lg.addColorStop(0.7, 'rgba(10,5,2,0.26)'); lg.addColorStop(1, 'rgba(6,3,1,0.6)');
  g.fillStyle = lg; g.fillRect(-200, -200, TABLE_W + 400, TABLE_H + 400);
  g.restore();
}
