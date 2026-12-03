/*
 * units/air-sprites.js — arte procedural (gerada uma vez em canvas offscreen)
 * dos caças-bombardeiros vistos de cima, nariz para +x:
 *   • P-47D Thunderbolt: verde-oliva com manchas, faixas de invasão preto e
 *     branco nas asas e na fuselagem, estrela americana, capô radial e bolha.
 *   • Fw 190 F-8: cinza com camuflagem "splinter" (74/75), Balkenkreuz nas
 *     asas, faixa amarela da Defesa do Reich, capô BMW 801.
 * Também: sombra (silhueta borrada), disco da hélice e a bomba.
 */
import { makeCanvas, hash2, TAU } from '../engine.js';

export const AIR_K = 3; // px por unidade do mundo

/** Silhueta (asa, fuselagem, empenagem) em coordenadas locais (unidades). */
function outline(g, P) {
  const L = P.len, S = P.span, c0 = P.chord;
  g.beginPath();
  // fuselagem
  g.moveTo(L * 0.5, -P.body * 0.5);
  g.quadraticCurveTo(L * 0.56, 0, L * 0.5, P.body * 0.5);
  g.lineTo(-L * 0.38, P.body * 0.22);
  g.lineTo(-L * 0.5, P.body * 0.12);
  g.lineTo(-L * 0.5, -P.body * 0.12);
  g.lineTo(-L * 0.38, -P.body * 0.22);
  g.closePath();
  // asas (bordo de ataque reto, de fuga curvado; pontas arredondadas)
  const x0 = P.wingX;
  for (const s of [-1, 1]) {
    g.moveTo(x0 + c0 * 0.35, s * P.body * 0.4);
    g.lineTo(x0 + c0 * 0.22, s * S * 0.47);
    g.quadraticCurveTo(x0 + c0 * 0.05, s * S * 0.53, x0 - c0 * 0.28, s * S * 0.46);
    g.quadraticCurveTo(x0 - c0 * 0.7, s * S * 0.22, x0 - c0 * 0.65, s * P.body * 0.4);
    g.closePath();
  }
  // estabilizadores
  const tx = -L * 0.42, tc = P.tail;
  for (const s of [-1, 1]) {
    g.moveTo(tx + tc * 0.4, s * P.body * 0.15);
    g.lineTo(tx + tc * 0.12, s * P.tailSpan * 0.5);
    g.quadraticCurveTo(tx - tc * 0.2, s * P.tailSpan * 0.54, tx - tc * 0.45, s * P.tailSpan * 0.42);
    g.lineTo(tx - tc * 0.5, s * P.body * 0.12);
    g.closePath();
  }
}

function cross(g, x, y, s) {
  g.fillStyle = '#f2f0e6'; g.fillRect(x - s * 0.55, y - s * 0.55, s * 1.1, s * 1.1);
  g.fillStyle = '#16171a';
  g.fillRect(x - s * 0.5, y - s * 0.14, s, s * 0.28);
  g.fillRect(x - s * 0.14, y - s * 0.5, s * 0.28, s);
}

function star(g, x, y, r) {
  g.fillStyle = '#26365e';
  g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  g.fillRect(x - r * 1.9, y - r * 0.32, r * 3.8, r * 0.64);
  g.fillStyle = '#f2f0e6';
  g.fillRect(x - r * 1.75, y - r * 0.2, r * 3.5, r * 0.4);
  g.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? r * 0.38 : r * 0.92;
    g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath(); g.fill();
}

export const PLANE_ART = {
  p47: { len: 110, span: 124, chord: 30, body: 15, wingX: 8, tail: 16, tailSpan: 44, base: '#59593a', dark: '#44462c', light: '#727250', prop: 4, cowl: '#3d3f2c' },
  fw190: { len: 90, span: 105, chord: 24, body: 12, wingX: 10, tail: 13, tailSpan: 36, base: '#7c8378', dark: '#545c52', light: '#969c90', prop: 3, cowl: '#3e4440' },
};

function buildPlane(key) {
  const P = PLANE_ART[key], K = AIR_K;
  const W = Math.ceil(P.len * 1.25), H = Math.ceil(P.span * 1.1);
  const c = makeCanvas(W * K, H * K), g = c.getContext('2d');
  g.setTransform(K, 0, 0, K, (W / 2) * K, (H / 2) * K);
  outline(g, P);
  g.fillStyle = P.base;
  g.fill('nonzero');
  g.save();
  outline(g, P);
  g.clip('nonzero');
  // camuflagem: manchas (P-47 oliva) ou splinter angular (Fw 190)
  if (key === 'fw190') {
    for (let i = 0; i < 26; i++) {
      const x = -W / 2 + hash2(i, 1, 801) * W, y = -H / 2 + hash2(i, 2, 801) * H, s = 10 + hash2(i, 3, 801) * 22;
      g.fillStyle = i % 2 ? P.dark : P.light;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + s, y + s * 0.3); g.lineTo(x + s * 0.6, y + s); g.lineTo(x - s * 0.3, y + s * 0.7); g.closePath(); g.fill();
    }
    g.fillStyle = '#d6b43a'; g.fillRect(-P.len * 0.33, -P.body * 0.6, 7, P.body * 1.2); // faixa amarela
  } else {
    for (let i = 0; i < 70; i++) {
      const x = -W / 2 + hash2(i, 1, 802) * W, y = -H / 2 + hash2(i, 2, 802) * H, r = 2 + hash2(i, 3, 802) * 6;
      g.fillStyle = i % 3 ? 'rgba(68,70,44,0.55)' : 'rgba(120,118,84,0.35)';
      g.beginPath(); g.ellipse(x, y, r * 1.6, r, hash2(i, 4, 802) * 3, 0, TAU); g.fill();
    }
    // faixas de invasão (Dia D): 5 faixas brancas/pretas nas asas e na fuselagem traseira
    const sw = 4.4;
    for (let k = 0; k < 5; k++) {
      g.fillStyle = k % 2 ? '#16171a' : '#ecebe3';
      g.fillRect(P.wingX - 12 + k * sw - sw * 2.5 + 10, -P.span * 0.5, sw, P.span * 0.33);
      g.fillRect(P.wingX - 12 + k * sw - sw * 2.5 + 10, P.span * 0.17, sw, P.span * 0.33);
      g.fillRect(-P.len * 0.3 + k * sw, -P.body, sw, P.body * 2);
    }
  }
  // painéis e linhas de rebite
  g.strokeStyle = 'rgba(20,22,14,0.35)'; g.lineWidth = 0.5;
  g.beginPath();
  for (let x = -P.len * 0.4; x < P.len * 0.45; x += 9) { g.moveTo(x, -P.body * 0.5); g.lineTo(x, P.body * 0.5); }
  for (const s of [-1, 1]) { g.moveTo(P.wingX + 2, s * P.body * 0.5); g.lineTo(P.wingX - 2, s * P.span * 0.46); }
  g.stroke();
  // luz do sol vindo de noroeste (lado esquerdo-superior mais claro)
  const lg = g.createLinearGradient(-W / 2, -H / 2, W / 2, H / 2);
  lg.addColorStop(0, 'rgba(255,250,220,0.18)'); lg.addColorStop(0.5, 'rgba(255,250,220,0)'); lg.addColorStop(1, 'rgba(0,0,0,0.22)');
  g.fillStyle = lg; g.fillRect(-W / 2, -H / 2, W, H);
  g.restore();
  // insígnias
  if (key === 'fw190') {
    cross(g, P.wingX - 6, -P.span * 0.33, 11);
    cross(g, P.wingX - 6, P.span * 0.33, 11);
  } else {
    star(g, P.wingX - 6, -P.span * 0.38, 6.5);
  }
  // capô do motor radial (anel escuro) e cabine com bolha
  const nx = P.len * 0.5;
  g.fillStyle = P.cowl;
  g.beginPath(); g.ellipse(nx - 6, 0, 8, P.body * 0.58, 0, 0, TAU); g.fill();
  g.fillStyle = key === 'fw190' ? '#d6b43a' : '#1f2018';
  g.beginPath(); g.ellipse(nx - 1, 0, 3, P.body * 0.42, 0, 0, TAU); g.fill();
  g.fillStyle = 'rgba(30,40,48,0.9)';
  g.beginPath(); g.ellipse(P.wingX - 6, 0, 9, P.body * 0.3, 0, 0, TAU); g.fill();
  g.fillStyle = 'rgba(190,220,240,0.55)';
  g.beginPath(); g.ellipse(P.wingX - 4, -P.body * 0.1, 4, P.body * 0.12, 0, 0, TAU); g.fill();
  // contorno fino
  outline(g, P);
  g.strokeStyle = 'rgba(16,18,12,0.7)'; g.lineWidth = 0.7; g.stroke();
  return { canvas: c, W, H, nose: nx };
}

function buildShadow(key) {
  const P = PLANE_ART[key], K = 1.5;
  const W = Math.ceil(P.len * 1.4), H = Math.ceil(P.span * 1.2);
  const c = makeCanvas(W * K, H * K), g = c.getContext('2d');
  g.setTransform(K, 0, 0, K, (W / 2) * K, (H / 2) * K);
  g.filter = 'blur(2px)';
  outline(g, P);
  g.fillStyle = 'rgba(8,10,6,1)';
  g.fill('nonzero');
  g.filter = 'none';
  return { canvas: c, W, H };
}

function buildProp(blades) {
  const S = 64, c = makeCanvas(S, S), g = c.getContext('2d'), r = S / 2;
  const gr = g.createRadialGradient(r, r, 2, r, r, r);
  gr.addColorStop(0, 'rgba(40,40,36,0.5)'); gr.addColorStop(0.85, 'rgba(60,60,56,0.18)'); gr.addColorStop(1, 'rgba(60,60,56,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(r, r, r, 0, TAU); g.fill();
  g.translate(r, r);
  for (let k = 0; k < blades; k++) {
    g.rotate(TAU / blades);
    g.fillStyle = 'rgba(30,30,28,0.35)';
    g.beginPath(); g.moveTo(0, -2.5); g.lineTo(r - 2, -1); g.lineTo(r - 2, 1); g.lineTo(0, 2.5); g.closePath(); g.fill();
  }
  return c;
}

function buildBomb() {
  const c = makeCanvas(48, 20), g = c.getContext('2d');
  g.translate(24, 10);
  g.fillStyle = '#3c4030';
  g.beginPath(); g.ellipse(2, 0, 15, 5, 0, 0, TAU); g.fill();
  g.fillStyle = '#5a5e48'; g.beginPath(); g.ellipse(4, -1.5, 10, 2, 0, 0, TAU); g.fill();
  g.fillStyle = '#2a2c22';
  g.beginPath(); g.moveTo(-12, 0); g.lineTo(-20, -6); g.lineTo(-20, 6); g.closePath(); g.fill();
  g.fillStyle = '#b89a3a'; g.fillRect(9, -4.5, 2, 9);
  return c;
}

export function buildAirArt() {
  return {
    p47: { body: buildPlane('p47'), shadow: buildShadow('p47'), prop: buildProp(4) },
    fw190: { body: buildPlane('fw190'), shadow: buildShadow('fw190'), prop: buildProp(3) },
    bomb: buildBomb(),
  };
}
