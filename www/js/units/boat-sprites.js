/*
 * units/boat-sprites.js — arte procedural da embarcação de desembarque LCVP
 * ("Higgins boat"), gerada UMA vez em canvas offscreen em alta resolução
 * (4 px por unidade do mundo) com mipmaps 1/2 e 1/4.
 *
 * Peças separadas (desenhadas por quadro só com drawImage):
 *   casco  — costado cinza-naval com camuflagem em manchas, borda (amurada),
 *            poço de carga com piso de pranchas e cavernas, poças d'água,
 *            convés de popa com tampa do motor (venezianas), postos das
 *            metralhadoras .30 com escudos, timão do patrão, cabeços, cabos
 *            do guincho da rampa, número do casco, ferrugem e sal;
 *   rampa  — chapa de aço da proa com nervuras, antiderrapante e dobradiça
 *            (vista pela face interna, escalada pela inclinação ao baixar);
 *   sombra — silhueta desfocada do casco (projetada na água pelo sol);
 *   espuma — bolha rendada (rasto) e leque de borrifo (onda de proa).
 * Orientação: +x = proa, +y = boreste. Escala igual à dos blindados.
 */
import { makeCanvas, RNG, TAU, LIGHT_DIR } from '../engine.js';
import { VEH_SCALE } from './types.js';

export const BOAT_K = 4;                 // px por unidade no mip 0
const M = 10 * VEH_SCALE;                 // unidades por metro
export const BOAT = {
  L: 10.3 * M,     // casco sem a rampa (popa → dobradiça)
  W: 3.3 * M,
  RAMP: 2.1 * M,   // comprimento da rampa
  RAMP_W: 2.75 * M,
  WELL_X0: -1.6 * M, WELL_X1: 4.95 * M, WELL_Y: 1.32 * M, // poço de carga (local)
};

function canvasFor(w, h, k = BOAT_K) {
  const c = makeCanvas(Math.ceil(w * k), Math.ceil(h * k)), g = c.getContext('2d');
  g.setTransform(k, 0, 0, k, (w * k) / 2, (h * k) / 2);
  return { c, g };
}

function rr(g, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Contorno do casco: popa arredondada, proa reta (dobradiça da rampa). */
function hullPath(g, L, W) {
  const x0 = -L / 2, x1 = L / 2, y = W / 2, rs = W * 0.36;
  g.beginPath();
  g.moveTo(x1, -y + 1.2);
  g.lineTo(x1, y - 1.2);
  g.quadraticCurveTo(x1, y, x1 - 1.2, y);
  g.lineTo(x0 + rs, y);
  g.quadraticCurveTo(x0, y, x0, y - rs);
  g.lineTo(x0, -y + rs);
  g.quadraticCurveTo(x0, -y, x0 + rs, -y);
  g.lineTo(x1 - 1.2, -y);
  g.quadraticCurveTo(x1, -y, x1, -y + 1.2);
  g.closePath();
}

function rivets(g, x0, y0, x1, y1, n, r = 0.32) {
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
    g.fillStyle = 'rgba(20,24,26,0.55)'; g.beginPath(); g.arc(x + 0.12, y + 0.12, r, 0, TAU); g.fill();
    g.fillStyle = 'rgba(210,216,214,0.55)'; g.beginPath(); g.arc(x - 0.08, y - 0.08, r * 0.6, 0, TAU); g.fill();
  }
}

function mips(c) {
  const out = [c];
  let cur = c;
  for (let i = 0; i < 2; i++) {
    const n = makeCanvas(Math.max(1, cur.width >> 1), Math.max(1, cur.height >> 1)), g = n.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(cur, 0, 0, n.width, n.height);
    out.push(n);
    cur = n;
  }
  return out;
}

function shadowOf(src, w, h, blur) {
  const s = makeCanvas(src.width / 4, src.height / 4), g = s.getContext('2d');
  g.filter = `blur(${blur}px)`;
  g.drawImage(src, 0, 0, s.width, s.height);
  g.filter = 'none';
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = '#060a10';
  g.fillRect(0, 0, s.width, s.height);
  return s;
}

/** Manchas de camuflagem naval (dois tons) recortadas pelo que já foi pintado. */
function camo(g, rng, L, W, cols) {
  g.save();
  g.globalCompositeOperation = 'source-atop';
  for (const [col, n, s] of cols) {
    g.fillStyle = col;
    for (let i = 0; i < n; i++) {
      const x = rng.range(-L / 2, L / 2), y = rng.range(-W / 2, W / 2), r = rng.range(s * 0.6, s);
      g.beginPath();
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * TAU, rr2 = r * rng.range(0.6, 1.15);
        const px = x + Math.cos(a) * rr2 * 1.8, py = y + Math.sin(a) * rr2;
        if (k) g.lineTo(px, py); else g.moveTo(px, py);
      }
      g.closePath();
      g.fill();
    }
  }
  g.restore();
}

function buildHull() {
  const { L, W } = BOAT, rng = new RNG(1306);
  const PW = L + 6, PH = W + 6;
  const { c, g } = canvasFor(PW, PH);
  // costado e convés
  hullPath(g, L, W);
  const gr = g.createLinearGradient(LIGHT_DIR.x * W, LIGHT_DIR.y * W, -LIGHT_DIR.x * W, -LIGHT_DIR.y * W);
  gr.addColorStop(0, '#8a9496'); gr.addColorStop(0.5, '#717c7f'); gr.addColorStop(1, '#5a6466');
  g.fillStyle = gr; g.fill();
  camo(g, rng, L, W, [['rgba(70,82,88,0.7)', 7, 7], ['rgba(150,158,156,0.45)', 6, 5.5]]);
  // sal e ferrugem escorrendo
  g.save(); hullPath(g, L, W); g.clip();
  for (let i = 0; i < 26; i++) {
    const x = rng.range(-L / 2, L / 2), side = rng.chance(0.5) ? 1 : -1, y = side * W / 2;
    g.strokeStyle = rng.chance(0.55) ? `rgba(126,64,32,${rng.range(0.25, 0.5)})` : `rgba(236,236,226,${rng.range(0.12, 0.25)})`;
    g.lineWidth = rng.range(0.4, 1.1);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + rng.range(-1, 1), y - side * rng.range(2, 5)); g.stroke();
  }
  g.restore();
  // defensa (verdugo) e contorno legível
  hullPath(g, L, W);
  g.lineWidth = 1.3; g.strokeStyle = '#2a3032'; g.stroke();
  g.save(); g.translate(-0.25, -0.25); hullPath(g, L - 1.6, W - 1.6); g.lineWidth = 0.6; g.strokeStyle = 'rgba(200,208,206,0.45)'; g.stroke(); g.restore();

  // poço de carga
  const x0 = BOAT.WELL_X0, x1 = BOAT.WELL_X1, wy = BOAT.WELL_Y;
  rr(g, x0, -wy, x1 - x0, wy * 2, 1.2);
  g.fillStyle = '#3e4648'; g.fill();
  rr(g, x0 + 1.4, -wy + 1.4, x1 - x0 - 2.4, wy * 2 - 2.8, 0.8);
  g.fillStyle = '#6b5e4b'; g.fill();
  g.save(); g.clip();
  // pranchas do piso (ao longo do barco) e cavernas transversais
  for (let y = -wy; y < wy; y += 3.1) {
    g.fillStyle = `rgba(${rng.chance(0.5) ? '92,80,62' : '120,106,84'},${rng.range(0.3, 0.6)})`;
    g.fillRect(x0, y + 0.2, x1 - x0, 2.7);
    g.fillStyle = 'rgba(30,26,20,0.55)'; g.fillRect(x0, y, x1 - x0, 0.35);
  }
  for (let x = x0 + 6; x < x1 - 2; x += 8.5) {
    g.fillStyle = 'rgba(40,46,46,0.75)'; g.fillRect(x, -wy, 1.6, wy * 2);
    g.fillStyle = 'rgba(160,168,164,0.35)'; g.fillRect(x - 0.3, -wy, 0.4, wy * 2);
  }
  // poças e respingos de água do mar
  for (let i = 0; i < 6; i++) {
    const x = rng.range(x0 + 4, x1 - 4), y = rng.range(-wy + 3, wy - 3);
    g.fillStyle = 'rgba(60,92,100,0.35)'; g.beginPath(); g.ellipse(x, y, rng.range(3, 7), rng.range(1.5, 3), rng.range(-0.3, 0.3), 0, TAU); g.fill();
    g.fillStyle = 'rgba(200,222,226,0.18)'; g.beginPath(); g.ellipse(x - 1, y - 0.6, 1.6, 0.6, 0, 0, TAU); g.fill();
  }
  // sombra interna: a parede do lado da luz (noroeste) escurece o piso
  let sh = g.createLinearGradient(0, -wy, 0, -wy + 7);
  sh.addColorStop(0, 'rgba(10,12,12,0.55)'); sh.addColorStop(1, 'rgba(10,12,12,0)');
  g.fillStyle = sh; g.fillRect(x0, -wy, x1 - x0, 7);
  sh = g.createLinearGradient(x0, 0, x0 + 6, 0);
  sh.addColorStop(0, 'rgba(10,12,12,0.5)'); sh.addColorStop(1, 'rgba(10,12,12,0)');
  g.fillStyle = sh; g.fillRect(x0, -wy, 6, wy * 2);
  g.restore();
  // amurada (borda superior do poço): chapas, rebites e cabos do guincho da rampa
  g.lineWidth = 1.1; g.strokeStyle = 'rgba(205,212,210,0.5)';
  g.beginPath(); g.moveTo(x0, wy + 0.6); g.lineTo(x1, wy + 0.6); g.stroke();
  g.strokeStyle = 'rgba(20,24,26,0.6)';
  g.beginPath(); g.moveTo(x0, -wy - 0.6); g.lineTo(x1, -wy - 0.6); g.stroke();
  for (const s of [-1, 1]) {
    rivets(g, x0 + 2, s * (wy + 1.7), x1 - 2, s * (wy + 1.7), 16, 0.28);
    for (let x = x0 + 14; x < x1; x += 15) { g.fillStyle = 'rgba(20,24,26,0.5)'; g.fillRect(x, s * (wy + 0.4) - 0.2, 0.5, s * 2.6); }
    g.strokeStyle = 'rgba(30,30,28,0.85)'; g.lineWidth = 0.5;
    g.beginPath(); g.moveTo(x0 - 4, s * (wy + 2.5)); g.lineTo(L / 2 - 1.5, s * (wy + 2.9)); g.stroke();
    // polias da corrente da rampa na proa
    g.fillStyle = '#2d3335'; g.beginPath(); g.arc(L / 2 - 2.2, s * (W / 2 - 2.4), 1.7, 0, TAU); g.fill();
    g.fillStyle = '#8d9695'; g.beginPath(); g.arc(L / 2 - 2.5, s * (W / 2 - 2.4) - 0.3, 0.8, 0, TAU); g.fill();
  }
  // dobradiça da rampa
  g.fillStyle = '#2b3133'; g.fillRect(L / 2 - 1.6, -BOAT.RAMP_W / 2, 1.6, BOAT.RAMP_W);
  g.fillStyle = 'rgba(190,198,196,0.5)'; g.fillRect(L / 2 - 1.6, -BOAT.RAMP_W / 2, 0.5, BOAT.RAMP_W);

  // convés de popa: tampa do motor com venezianas
  const ex0 = -L / 2 + 9, ex1 = x0 - 3;
  rr(g, ex0, -9.5, ex1 - ex0, 19, 1.5);
  g.fillStyle = '#5d686a'; g.fill();
  g.lineWidth = 0.6; g.strokeStyle = '#2a3032'; g.stroke();
  rr(g, ex0 + 0.8, -8.7, ex1 - ex0 - 1.6, 17.4, 1.2);
  g.fillStyle = '#788385'; g.fill();
  for (let x = ex0 + 3; x < ex1 - 2; x += 1.6) {
    g.fillStyle = 'rgba(24,28,30,0.7)'; g.fillRect(x, -6.5, 0.7, 5);
    g.fillStyle = 'rgba(24,28,30,0.7)'; g.fillRect(x, 1.5, 0.7, 5);
  }
  rivets(g, ex0 + 1.5, -8, ex1 - 1.5, -8, 8, 0.25);
  rivets(g, ex0 + 1.5, 8, ex1 - 1.5, 8, 8, 0.25);
  // número do casco
  g.save(); g.translate((ex0 + ex1) / 2, 0); g.rotate(-Math.PI / 2);
  g.font = 'bold 3.4px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(236,236,226,0.85)'; g.fillText('PA 33-21', 0, 0);
  g.restore();
  // postos das metralhadoras .30 (bombordo e boreste) com escudo
  for (const s of [-1, 1]) {
    const cx = x0 - 6.5, cy = s * (W / 2 - 5.6);
    g.fillStyle = '#262c2e'; g.beginPath(); g.arc(cx, cy, 4.1, 0, TAU); g.fill();
    g.fillStyle = '#3c4446'; g.beginPath(); g.arc(cx - 0.4, cy - 0.4, 3.2, 0, TAU); g.fill();
    g.lineWidth = 1.2; g.strokeStyle = '#6c7779';
    g.beginPath(); g.arc(cx, cy, 4.6, -1.2, 1.2); g.stroke();        // escudo voltado para a proa
    g.fillStyle = '#1c2022'; g.fillRect(cx, cy - 0.5, 7.5, 1);           // cano
    g.fillStyle = '#2f3537'; g.fillRect(cx + 1.4, cy - 0.85, 3.6, 1.7);   // camisa perfurada
    g.fillStyle = 'rgba(150,156,150,0.5)';
    for (let k = 0; k < 4; k++) g.fillRect(cx + 1.7 + k * 0.85, cy - 0.5, 0.35, 0.35);
  }
  // posto do patrão: timão e chapa de proteção
  const tx = -L / 2 + 5, ty = 6;
  g.lineWidth = 1.4; g.strokeStyle = '#5f696b';
  g.beginPath(); g.arc(tx + 2.5, ty, 5.6, -0.9, 0.9); g.stroke();
  g.lineWidth = 0.55; g.strokeStyle = '#2a2420';
  g.beginPath(); g.arc(tx + 2.6, ty, 1.9, 0, TAU); g.stroke();
  for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; g.beginPath(); g.moveTo(tx + 2.6, ty); g.lineTo(tx + 2.6 + Math.cos(a) * 2.2, ty + Math.sin(a) * 2.2); g.stroke(); }
  // cabeços de amarração e olhal de reboque
  for (const [bx, by] of [[-L / 2 + 3, -W / 2 + 3.4], [-L / 2 + 3, W / 2 - 3.4], [x0 - 1.5, -W / 2 + 2], [x0 - 1.5, W / 2 - 2]]) {
    g.fillStyle = '#25292b'; g.beginPath(); g.arc(bx, by, 1, 0, TAU); g.fill();
    g.fillStyle = 'rgba(190,196,194,0.55)'; g.beginPath(); g.arc(bx - 0.25, by - 0.25, 0.45, 0, TAU); g.fill();
  }
  // escape do motor (fuligem)
  g.fillStyle = 'rgba(16,16,16,0.35)'; g.beginPath(); g.ellipse(-L / 2 + 2.2, -3, 2.6, 1.4, 0, 0, TAU); g.fill();
  return { c, w: PW, h: PH };
}

function buildRamp() {
  const Lr = BOAT.RAMP, Wr = BOAT.RAMP_W, rng = new RNG(77);
  // origem na dobradiça (x = 0): o desenho fica em x ∈ [0, Lr]
  const c = makeCanvas(Math.ceil((Lr + 2) * BOAT_K), Math.ceil((Wr + 2) * BOAT_K)), g = c.getContext('2d');
  g.setTransform(BOAT_K, 0, 0, BOAT_K, BOAT_K, ((Wr + 2) * BOAT_K) / 2);
  rr(g, 0, -Wr / 2, Lr, Wr, 1.1);
  const gr = g.createLinearGradient(0, -Wr / 2, Lr, Wr / 2);
  gr.addColorStop(0, '#7d8786'); gr.addColorStop(1, '#5f6969');
  g.fillStyle = gr; g.fill();
  g.lineWidth = 0.9; g.strokeStyle = '#2b3133'; g.stroke();
  // nervuras transversais e antiderrapante (face interna: por onde a tropa desce)
  for (let x = 4.5; x < Lr - 1; x += 4.6) {
    g.fillStyle = 'rgba(30,34,36,0.7)'; g.fillRect(x, -Wr / 2 + 1, 1.1, Wr - 2);
    g.fillStyle = 'rgba(200,206,204,0.4)'; g.fillRect(x - 0.35, -Wr / 2 + 1, 0.35, Wr - 2);
  }
  g.strokeStyle = 'rgba(36,40,40,0.55)'; g.lineWidth = 0.4;
  for (let x = 1.5; x < Lr - 1; x += 1.6) {
    for (let y = -Wr / 2 + 2; y < Wr / 2 - 2; y += 2.6) {
      const o = ((x / 1.6) | 0) % 2 ? 1.3 : 0;
      g.beginPath(); g.moveTo(x, y + o); g.lineTo(x + 0.9, y + o + 0.9); g.stroke();
    }
  }
  // dobradiça e olhais das correntes
  g.fillStyle = '#272c2e'; g.fillRect(0, -Wr / 2, 1.6, Wr);
  for (const s of [-1, 1]) {
    g.fillStyle = '#272c2e'; g.beginPath(); g.arc(Lr - 1.8, s * (Wr / 2 - 1.6), 1.1, 0, TAU); g.fill();
  }
  rivets(g, Lr - 0.9, -Wr / 2 + 1.5, Lr - 0.9, Wr / 2 - 1.5, 10, 0.26);
  // desgaste: arranhões claros e ferrugem
  for (let i = 0; i < 14; i++) {
    g.strokeStyle = rng.chance(0.5) ? 'rgba(220,224,220,0.28)' : 'rgba(128,66,34,0.4)';
    g.lineWidth = rng.range(0.3, 0.7);
    const x = rng.range(2, Lr - 2), y = rng.range(-Wr / 2 + 2, Wr / 2 - 2);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + rng.range(-2, 2), y + rng.range(-3, 3)); g.stroke();
  }
  return { c, w: Lr + 2, h: Wr + 2 };
}

function buildFoam() {
  const S = 64, c = makeCanvas(S, S), g = c.getContext('2d'), rng = new RNG(9);
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(250,252,250,0.75)'); gr.addColorStop(0.5, 'rgba(236,244,242,0.35)'); gr.addColorStop(1, 'rgba(236,244,242,0)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 70; i++) {
    const a = rng.range(0, TAU), d = Math.sqrt(rng.next()) * S * 0.42, r = rng.range(1, 3.6);
    g.fillStyle = `rgba(255,255,255,${rng.range(0.25, 0.7)})`;
    g.beginPath(); g.arc(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, r, 0, TAU); g.fill();
  }
  return c;
}

function buildSpray() {
  const W = 64, H = 32, c = makeCanvas(W, H), g = c.getContext('2d'), rng = new RNG(31);
  // leque de borrifo: estreito na ponta (x = 0) e abrindo para trás
  for (let i = 0; i < 120; i++) {
    const t = rng.next(), x = t * W, half = 2 + t * (H / 2 - 3), y = H / 2 + rng.range(-half, half);
    g.fillStyle = `rgba(250,252,250,${(1 - t) * rng.range(0.3, 0.8)})`;
    g.beginPath(); g.arc(x, y, rng.range(0.8, 2.6) * (1 - t * 0.5), 0, TAU); g.fill();
  }
  return c;
}

/** Gera toda a arte da embarcação (custo único no carregamento). */
export function buildBoatArt() {
  const hull = buildHull(), ramp = buildRamp();
  return {
    hull: { l: mips(hull.c), w: hull.w, h: hull.h, shadow: shadowOf(hull.c, hull.w, hull.h, 1.3) },
    ramp: { l: mips(ramp.c), w: ramp.w, h: ramp.h },
    foam: buildFoam(),
    spray: buildSpray(),
  };
}
