/*
 * units/sprites.js — sprites de infantaria pré-renderizados em canvas offscreen.
 *
 * Cada soldado é um sprite de 128×128 px (cobre SPRITE_WORLD unidades do mundo,
 * reduzido na tela) composto em camadas, olhando para +x:
 *   sombra de contato → pernas/botas → equipamento nas costas → tronco/ombros
 *   com uniforme texturizado → correame → arma detalhada → braços → mãos →
 *   cabeça/capacete (M1 com rede ou Stahlhelm com aba).
 * A sombra projetada no chão é um sprite à parte (silhueta desfocada), desenhada
 * deslocada pela direção do sol — fica correta em qualquer rotação.
 * Poses: parado/mirando, 6 quadros de caminhada, deitado, morto e (metralhadora)
 * montada no tripé. Cada sprite tem mipmaps 128/64/32 para não serrilhar.
 */
import { makeCanvas, RNG, TAU } from '../engine.js';

export const SPRITE_WORLD = 24;      // unidades do mundo cobertas pelo sprite
/** Exagero de escala da infantaria na tela (legibilidade em celular, como em RTS). */
export const UNIT_SCALE = 1.3;
const PX = 128, K = PX / SPRITE_WORLD; // px por unidade dentro do sprite
export const WALK_FRAMES = 6;
export const KITS = ['rifle', 'smg', 'mg', 'ammo', 'loader', 'at'];

const rgb = (c, f = 1, a = 1) => `rgba(${Math.min(255, Math.round(c[0] * f))},${Math.min(255, Math.round(c[1] * f))},${Math.min(255, Math.round(c[2] * f))},${a})`;

const PAL = [
  { // Aliados — verde-oliva (OD), capacete M1, botas marrons
    coat: [98, 94, 62], pants: [90, 86, 60], web: [150, 138, 98], helmet: [86, 88, 56], pack: [108, 104, 72],
    boots: [78, 54, 34], skin: [200, 152, 120], metal: [44, 44, 42], wood: [112, 74, 44], kit: [84, 88, 58],
  },
  { // Eixo — cinza-feldgrau, Stahlhelm, botas pretas, correame de couro preto
    coat: [92, 98, 86], pants: [84, 88, 82], web: [34, 31, 27], helmet: [84, 90, 84], pack: [96, 92, 74],
    boots: [28, 26, 24], skin: [204, 156, 124], metal: [36, 36, 36], wood: [92, 60, 34], kit: [88, 94, 84],
  },
];

// ------------------------------------------------------------ primitivas
function ell(g, x, y, rx, ry, rot, fill) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, rot, 0, TAU);
  g.fillStyle = fill;
  g.fill();
}

function cap(g, x1, y1, x2, y2, w, col) {
  g.lineCap = 'round';
  g.lineWidth = w;
  g.strokeStyle = col;
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.stroke();
}

/** Membro com volume: contorno escuro + faixa clara central. */
function limb(g, x1, y1, x2, y2, w, c) {
  cap(g, x1, y1, x2, y2, w + 0.35, rgb(c, 0.55));
  cap(g, x1, y1, x2, y2, w, rgb(c, 1));
  cap(g, x1, y1, x2, y2, w * 0.38, rgb(c, 1.22, 0.7));
}

function rrect(g, x, y, w, h, r, fill) {
  g.beginPath();
  if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
  g.fillStyle = fill;
  g.fill();
}

function bar(g, x0, x1, y, w, col, hi = 1.3) {
  g.fillStyle = rgb(col, 0.6); g.fillRect(x0, y - w / 2 - 0.08, x1 - x0, w + 0.16);
  g.fillStyle = rgb(col, 1); g.fillRect(x0, y - w / 2, x1 - x0, w);
  g.fillStyle = rgb(col, hi, 0.8); g.fillRect(x0, y - w * 0.18, x1 - x0, w * 0.22);
}

// ------------------------------------------------------------- armas
// Frame local da arma: x ao longo do cano, origem na coronha. grips: [mão direita, mão esquerda].
const WEAPON_ART = {
  garand(g, P) {
    cap(g, -0.2, 0.55, 6.2, 0.55, 0.12, 'rgba(176,160,110,0.8)');        // bandoleira
    bar(g, -1.4, 3.0, 0, 0.95, P.wood); bar(g, 2.8, 4.4, 0, 0.72, P.metal);
    bar(g, 4.2, 6.5, 0, 0.7, P.wood); bar(g, 6.4, 8.6, 0, 0.32, P.metal);
    g.fillStyle = rgb(P.metal, 0.7); g.fillRect(8.3, -0.25, 0.3, 0.5);
    return { grips: [[2.2, 0.3], [5.0, -0.3]], muzzle: 8.6 };
  },
  kar98(g, P) {
    cap(g, -0.2, 0.5, 6.5, 0.5, 0.12, 'rgba(40,34,28,0.8)');
    bar(g, -1.4, 6.6, 0, 0.86, P.wood, 1.25); bar(g, 2.8, 4.6, 0, 0.5, P.metal);
    ell(g, 3.2, 0.85, 0.32, 0.32, 0, rgb(P.metal, 1.4));                // ferrolho
    cap(g, 3.2, 0.2, 3.2, 0.85, 0.18, rgb(P.metal, 1.2));
    bar(g, 6.5, 9.0, 0, 0.3, P.metal);
    return { grips: [[2.4, 0.3], [5.2, -0.3]], muzzle: 9.0 };
  },
  carbine(g, P) {
    bar(g, -1.1, 2.6, 0, 0.85, P.wood); bar(g, 2.5, 3.6, 0, 0.66, P.metal);
    bar(g, 3.5, 5.4, 0, 0.62, P.wood); bar(g, 5.3, 7.2, 0, 0.28, P.metal);
    g.fillStyle = rgb(P.metal, 0.8); g.fillRect(3.0, -1.1, 0.5, 0.8);   // carregador
    return { grips: [[2.0, 0.3], [4.4, -0.3]], muzzle: 7.2 };
  },
  thompson(g, P) {
    bar(g, -1.4, 1.6, 0, 0.95, P.wood); bar(g, 1.5, 4.3, 0, 1.0, P.metal, 1.5);
    bar(g, 3.0, 4.2, 0, 0.6, P.wood);                                   // empunhadura frontal
    g.fillStyle = rgb(P.metal, 0.7); g.fillRect(2.4, -1.9, 0.6, 1.4);   // carregador lateral
    bar(g, 4.2, 6.2, 0, 0.36, P.metal); bar(g, 6.0, 6.7, 0, 0.5, P.metal);
    for (let x = 4.5; x < 6; x += 0.45) { g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(x, 0.12, 0.18, 0.12); }
    return { grips: [[2.0, 0.35], [3.6, -0.35]], muzzle: 6.7 };
  },
  mp40(g, P) {
    cap(g, -1.2, -0.35, 1.4, -0.35, 0.2, rgb(P.metal, 1.4)); cap(g, -1.2, 0.35, 1.4, 0.35, 0.2, rgb(P.metal, 1.4));
    cap(g, -1.2, -0.35, -1.2, 0.35, 0.25, rgb(P.metal, 1.4));
    bar(g, 1.2, 4.3, 0, 0.82, P.metal, 1.6); bar(g, 4.2, 6.4, 0, 0.36, P.metal);
    g.fillStyle = rgb(P.metal, 0.6); g.fillRect(3.2, -1.8, 0.55, 1.3);
    return { grips: [[2.2, 0.35], [3.6, -0.4]], muzzle: 6.4 };
  },
  m1919(g, P) {
    bar(g, -2.6, 0.2, 0, 1.2, P.metal, 1.5); rrect(g, -0.2, -0.9, 3.0, 1.8, 0.2, rgb(P.metal, 1.1));
    bar(g, 2.6, 8.0, 0, 1.0, P.metal, 1.6);
    g.fillStyle = 'rgba(160,160,150,0.55)';
    for (let x = 3.0; x < 7.8; x += 0.55) { g.beginPath(); g.arc(x, -0.2, 0.13, 0, TAU); g.arc(x + 0.27, 0.2, 0.13, 0, TAU); g.fill(); }
    bar(g, 7.9, 9.6, 0, 0.42, P.metal);
    cap(g, 0.4, 0.9, 0.4, 2.6, 0.5, 'rgba(176,140,60,0.95)');            // fita de munição
    for (let y = 1.1; y < 2.6; y += 0.32) { g.fillStyle = 'rgba(214,176,90,0.9)'; g.fillRect(0.15, y, 0.5, 0.18); }
    return { grips: [[-1.6, 0.4], [1.8, -0.7]], muzzle: 9.6 };
  },
  mg42(g, P) {
    bar(g, -2.6, -0.4, 0, 1.0, [40, 38, 36], 1.5);                       // coronha
    bar(g, -0.6, 3.4, 0, 1.0, P.metal, 1.6);
    bar(g, 3.3, 8.4, 0, 0.92, P.metal, 1.7);
    g.fillStyle = 'rgba(150,150,140,0.6)';
    for (let x = 3.7; x < 8.2; x += 0.75) rrect(g, x, -0.2, 0.42, 0.4, 0.18, 'rgba(150,150,140,0.6)');
    bar(g, 8.3, 9.8, 0, 0.62, P.metal, 1.5);
    cap(g, 7.6, -0.3, 6.0, -0.9, 0.18, rgb(P.metal, 1.3)); cap(g, 7.6, 0.3, 6.0, 0.9, 0.18, rgb(P.metal, 1.3)); // bipé recolhido
    cap(g, 0.6, -0.8, -0.2, -2.6, 0.5, 'rgba(170,134,60,0.95)');          // cinta de munição
    for (let t = 0; t < 1; t += 0.18) { g.fillStyle = 'rgba(214,176,90,0.95)'; g.fillRect(0.6 - 0.8 * t - 0.25, -0.8 - 1.8 * t, 0.5, 0.18); }
    return { grips: [[-0.2, 0.45], [1.6, -0.6]], muzzle: 9.8 };
  },
  bazooka(g, P) {
    const c = [80, 84, 52];
    bar(g, -6.0, 9.0, 0, 1.15, c, 1.35);
    ell(g, -6.0, 0, 0.35, 0.95, 0, rgb(c, 0.7)); rrect(g, -6.4, -0.95, 0.8, 1.9, 0.3, rgb(c, 0.85)); // campânula traseira
    rrect(g, 0.0, -0.4, 1.4, 1.2, 0.2, rgb(c, 0.75));                    // empunhadura/bateria
    rrect(g, 5.6, -0.95, 0.8, 0.5, 0.1, rgb(P.metal, 1.2));              // mira
    ell(g, 9.0, 0, 0.18, 0.58, 0, 'rgba(20,20,18,0.9)');
    return { grips: [[0.6, 0.5], [3.2, -0.5]], muzzle: 9.0 };
  },
  pschreck(g, P) {
    const c = [66, 72, 58];
    bar(g, -6.0, 9.0, 0, 1.25, c, 1.35);
    ell(g, -6.0, 0, 0.3, 0.9, 0, 'rgba(20,20,18,0.9)');
    rrect(g, 0.2, -0.45, 1.3, 1.3, 0.2, rgb(c, 0.7));
    rrect(g, 3.0, -1.7, 0.55, 4.6, 0.12, rgb([96, 104, 88], 1));        // escudo contra chama
    rrect(g, 3.05, 0.35, 0.45, 0.8, 0.1, 'rgba(30,40,40,0.9)');         // janela de mira
    ell(g, 9.0, 0, 0.18, 0.62, 0, 'rgba(20,20,18,0.9)');
    return { grips: [[0.8, 0.5], [2.4, -0.6]], muzzle: 9.0 };
  },
};

function weaponName(faction, kit) {
  const A = faction === 0;
  return { rifle: A ? 'garand' : 'kar98', smg: A ? 'thompson' : 'mp40', mg: A ? 'm1919' : 'mg42', at: A ? 'bazooka' : 'pschreck' }[kit];
}

/** Desenha a arma num frame (ox, oy, rot) e devolve as mãos e a boca do cano em coords do sprite. */
function drawWeapon(g, P, name, ox, oy, rot) {
  g.save();
  g.translate(ox, oy);
  g.rotate(rot);
  const info = WEAPON_ART[name](g, P);
  g.restore();
  const c = Math.cos(rot), s = Math.sin(rot);
  const tr = ([x, y]) => [ox + x * c - y * s, oy + x * s + y * c];
  return { R: tr(info.grips[0]), L: tr(info.grips[1]), muzzle: tr([info.muzzle, 0]) };
}

// ------------------------------------------------------------ camadas
function helmet(g, P, faction, x, y, rng) {
  ell(g, x + 0.75, y, 0.55, 0.85, 0, rgb(P.skin, 0.9));                // rosto sob a aba
  if (faction === 0) {
    ell(g, x, y, 1.85, 1.85, 0, rgb(P.helmet, 0.55));
    const gr = g.createRadialGradient(x - 0.25, y - 0.25, 0.15, x, y, 1.65);
    gr.addColorStop(0, rgb(P.helmet, 1.5)); gr.addColorStop(1, rgb(P.helmet, 0.82));
    ell(g, x, y, 1.62, 1.62, 0, gr);
    g.save(); g.beginPath(); g.arc(x, y, 1.62, 0, TAU); g.clip();         // rede de camuflagem
    g.strokeStyle = 'rgba(40,38,24,0.45)'; g.lineWidth = 0.1;
    for (let k = -4; k <= 4; k++) {
      g.beginPath(); g.moveTo(x + k * 0.42 - 2, y - 2); g.lineTo(x + k * 0.42 + 2, y + 2); g.stroke();
      g.beginPath(); g.moveTo(x + k * 0.42 - 2, y + 2); g.lineTo(x + k * 0.42 + 2, y - 2); g.stroke();
    }
    for (let k = 0; k < 4; k++) ell(g, x + rng.range(-1.3, 1.3), y + rng.range(-1.3, 1.3), rng.range(0.25, 0.45), rng.range(0.2, 0.35), rng.range(0, 3), 'rgba(62,72,36,0.55)'); // folhagem na rede
    g.restore();
  } else {
    const shape = (s0) => {
      const s = s0 * 0.8;
      g.beginPath();
      g.moveTo(x + 1.95 * s, y);
      g.bezierCurveTo(x + 1.9 * s, y + 1.5 * s, x + 0.6 * s, y + 2.0 * s, x - 0.6 * s, y + 2.05 * s);
      g.bezierCurveTo(x - 1.6 * s, y + 2.4 * s, x - 2.5 * s, y + 1.6 * s, x - 2.45 * s, y);
      g.bezierCurveTo(x - 2.5 * s, y - 1.6 * s, x - 1.6 * s, y - 2.4 * s, x - 0.6 * s, y - 2.05 * s);
      g.bezierCurveTo(x + 0.6 * s, y - 2.0 * s, x + 1.9 * s, y - 1.5 * s, x + 1.95 * s, y);
      g.closePath();
    };
    shape(1.08); g.fillStyle = rgb(P.helmet, 0.55); g.fill();
    shape(1); g.fillStyle = rgb(P.helmet, 0.8); g.fill();                  // aba alargada
    const gr = g.createRadialGradient(x - 0.15, y - 0.2, 0.15, x - 0.1, y, 1.4);
    gr.addColorStop(0, rgb(P.helmet, 1.45)); gr.addColorStop(1, rgb(P.helmet, 0.9));
    ell(g, x - 0.1, y, 1.36, 1.36, 0, gr);
    g.save(); shape(1); g.clip();                                         // manchas de lama
    for (let k = 0; k < 5; k++) ell(g, x + rng.range(-1.7, 1.2), y + rng.range(-1.5, 1.5), rng.range(0.25, 0.55), rng.range(0.18, 0.4), rng.range(0, 3), 'rgba(70,58,38,0.45)');
    g.restore();
  }
}

function torso(g, P, faction, sway, long = false, rng = null) {
  g.save();
  g.rotate(sway);
  const rx = long ? 3.2 : 2.5, ry = long ? 2.6 : 3.8, cx = long ? -0.6 : -0.3;
  ell(g, cx, 0, rx + 0.2, ry + 0.2, 0, rgb(P.coat, 0.55));
  const gr = g.createRadialGradient(cx + 0.3, 0, 0.3, cx, 0, Math.max(rx, ry));
  gr.addColorStop(0, rgb(P.coat, 1.28)); gr.addColorStop(0.7, rgb(P.coat, 1)); gr.addColorStop(1, rgb(P.coat, 0.78));
  ell(g, cx, 0, rx, ry, 0, gr);
  if (rng) {                                                            // camuflagem procedural do uniforme
    g.save(); g.beginPath(); g.ellipse(cx, 0, rx, ry, 0, 0, TAU); g.clip();
    const cols = faction === 0 ? ['rgba(70,78,44,0.38)', 'rgba(118,104,70,0.32)', 'rgba(52,58,34,0.35)'] : ['rgba(64,74,58,0.4)', 'rgba(110,104,84,0.3)', 'rgba(50,58,48,0.4)'];
    for (let k = 0; k < 11; k++) {
      const x = cx + rng.range(-rx, rx), y = rng.range(-ry, ry);
      g.fillStyle = cols[k % 3];
      if (faction === 0) ell(g, x, y, rng.range(0.4, 0.9), rng.range(0.3, 0.7), rng.range(0, 3), cols[k % 3]); // manchas arredondadas
      else {                                                            // estilhaços angulares (Splittertarn)
        const a = rng.range(0, 3), l = rng.range(0.8, 1.6);
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.lineTo(x + Math.cos(a + 0.5) * l * 0.6, y + Math.sin(a + 0.5) * l * 0.6); g.closePath(); g.fill();
      }
    }
    g.restore();
  }
  g.strokeStyle = rgb(P.coat, 0.62); g.lineWidth = 0.12;                // costura central e dobras
  g.beginPath(); g.moveTo(cx - rx * 0.9, 0); g.lineTo(cx + rx * 0.4, 0); g.stroke();
  g.beginPath(); g.moveTo(cx - 0.8, -ry * 0.6); g.quadraticCurveTo(cx, -ry * 0.3, cx - 0.4, -ry * 0.05); g.stroke();
  g.beginPath(); g.moveTo(cx - 0.8, ry * 0.6); g.quadraticCurveTo(cx, ry * 0.3, cx - 0.4, ry * 0.05); g.stroke();
  if (faction === 0) {                                                  // suspensórios de lona
    for (const s of [-1, 1]) cap(g, cx + rx * 0.75, s * 1.3, cx - rx * 0.85, s * 1.35, 0.5, rgb(P.web));
  } else {                                                              // correame em Y + cartucheiras
    for (const s of [-1, 1]) cap(g, cx + rx * 0.8, s * 1.4, cx - rx * 0.7, s * 0.25, 0.42, rgb(P.web));
    cap(g, cx - rx * 0.7, 0, cx - rx, 0, 0.42, rgb(P.web));
    if (!long) for (const s of [-1, 1]) for (let k = 0; k < 3; k++) rrect(g, cx + rx * 0.72, s * (0.55 + k * 0.6) - 0.25, 0.65, 0.5, 0.1, rgb([40, 36, 30]));
    for (const s of [-1, 1]) rrect(g, cx - 0.3, s * (ry - 0.5) - 0.35, 0.9, 0.7, 0.15, rgb(P.coat, 0.7)); // ombreiras
  }
  g.restore();
}

function backGear(g, P, faction, kit, rng, long = false) {
  const bx = long ? -2.4 : -2.5;
  if (kit === 'ammo') {                                                 // tripé dobrado nas costas + arma a tiracolo
    cap(g, bx - 2.2, -2.6, bx + 3.6, 2.4, 0.45, rgb(P.metal, 1.3));
    cap(g, bx - 2.0, -2.2, bx + 3.4, 2.8, 0.38, rgb(P.metal, 1.1));
    cap(g, bx - 2.4, -2.0, bx + 3.0, 2.0, 0.38, rgb(P.metal, 1.2));
    ell(g, bx + 0.6, 0.2, 0.8, 0.8, 0, rgb(P.metal, 1.5));
    cap(g, bx - 1.8, 2.2, bx + 1.6, -2.6, 0.55, rgb(P.wood, 0.95));
    return;
  }
  if (kit === 'loader') {                                               // bolsa com foguetes de reserva
    rrect(g, bx - 1.4, -1.8, 1.9, 3.6, 0.4, rgb(P.pack, 0.9));
    for (let k = 0; k < 3; k++) { ell(g, bx - 0.4, -1.1 + k * 1.1, 0.48, 0.48, 0, rgb([70, 72, 50], 1)); ell(g, bx - 0.4, -1.1 + k * 1.1, 0.22, 0.22, 0, 'rgba(20,20,18,0.9)'); }
    return;
  }
  if (faction === 0) {                                                  // mochila M1928 + pá + cantil
    rrect(g, bx - 1.0, -1.35, 1.8, 2.7, 0.35, rgb(P.pack, 0.75));
    rrect(g, bx - 0.85, -1.2, 1.5, 2.4, 0.3, rgb(P.pack, 1.05));
    cap(g, bx - 0.6, -1.2, bx - 0.6, 1.2, 0.12, rgb(P.pack, 0.7));
    rrect(g, bx - 1.9, -0.6, 0.9, 1.2, 0.2, rgb([66, 70, 48], 1));
    cap(g, bx - 1.5, 0, bx + 0.6, 0, 0.22, rgb(P.wood, 0.9));
    ell(g, -0.6, 2.9, 0.7, 0.55, 0, rgb([80, 84, 56], 1));
  } else {                                                              // lona enrolada (camuflagem), máscara de gás, sacola
    rrect(g, bx - 0.6, -2.1, 1.1, 4.2, 0.5, rgb([110, 104, 76], 1));
    g.save(); g.beginPath(); g.rect(bx - 0.6, -2.1, 1.1, 4.2); g.clip();
    for (let k = 0; k < 7; k++) {
      g.beginPath(); const y = -2.1 + k * 0.62;
      g.moveTo(bx - 0.6, y); g.lineTo(bx + 0.5, y + rng.range(0.2, 0.6)); g.lineTo(bx + 0.5, y + 0.4); g.closePath();
      g.fillStyle = k % 2 ? 'rgba(70,84,52,0.8)' : 'rgba(88,64,44,0.7)'; g.fill();
    }
    g.restore();
    g.save(); g.translate(bx - 0.9, 1.2); g.rotate(0.5);
    rrect(g, -1.1, -0.45, 2.2, 0.9, 0.4, rgb([82, 90, 80], 1));
    for (let x = -0.8; x < 1.0; x += 0.35) cap(g, x, -0.4, x, 0.4, 0.07, 'rgba(30,30,28,0.5)');
    g.restore();
    rrect(g, -1.8, -3.4, 1.3, 0.9, 0.3, rgb([104, 98, 76], 1));
  }
}

function feet(g, P, phase, stance) {
  let fl, fr;
  if (stance) { fl = [1.6, -1.5]; fr = [-1.0, 1.7]; }
  else { const s = Math.sin(phase * TAU) * 3.4; fl = [s, -1.6]; fr = [-s, 1.6]; }
  for (const [f, side] of [[fl, -1], [fr, 1]]) {
    limb(g, -0.4, side * 1.2, f[0], f[1], 1.25, P.pants);
    ell(g, f[0] + 0.35, f[1], 1.15, 0.62, 0, rgb(P.boots, 0.8));
    ell(g, f[0] + 0.5, f[1] - 0.1, 0.6, 0.3, 0, rgb(P.boots, 1.5, 0.6));
  }
}

function arm(g, P, sx, sy, hand, elbowBias) {
  const mx = (sx + hand[0]) / 2, my = (sy + hand[1]) / 2;
  const dx = hand[0] - sx, dy = hand[1] - sy, L = Math.hypot(dx, dy) || 1;
  const ex = mx + (-dy / L) * elbowBias, ey = my + (dx / L) * elbowBias;
  limb(g, sx, sy, ex, ey, 1.45, P.coat);
  limb(g, ex, ey, hand[0], hand[1], 1.25, P.coat);
}

function hand(g, P, p) { ell(g, p[0], p[1], 0.62, 0.55, 0, rgb(P.skin, 0.85)); ell(g, p[0] - 0.1, p[1] - 0.1, 0.35, 0.3, 0, rgb(P.skin, 1.08)); }

/** Desenha um soldado completo. pose: stand | walk | prone | deployed | dead */
function drawSoldier(g, faction, kit, pose, frame, rng, contact) {
  const P = PAL[faction];
  const wname = weaponName(faction, kit);
  if (contact) {
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, pose === 'prone' || pose === 'deployed' || pose === 'dead' ? 7 : 5.2);
    gr.addColorStop(0, 'rgba(0,0,0,0.36)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(-10, -10, 20, 20);
    return;
  }
  if (pose === 'prone' || pose === 'deployed' || pose === 'dead') {
    const dead = pose === 'dead';
    for (const s of [-1, 1]) {                                          // pernas estendidas para trás
      const spread = dead ? 2.6 : 1.9;
      limb(g, -3.2, s * 0.9, -8.0, s * spread, 1.5, P.pants);
      ell(g, -8.4, s * spread, 0.65, 1.0, 0, rgb(P.boots, 0.85));
    }
    if (!dead) backGear(g, P, faction, kit, rng, true);
    torso(g, P, faction, 0, true, rng);
    if (dead) backGear(g, P, faction, kit, rng, true);
    let W;
    if (pose === 'deployed') {                                          // tripé + metralhadora montada
      for (const [x, y] of [[8.6, 0], [1.4, -3.2], [1.4, 3.2]]) cap(g, 4.4, 0.3, x, y, 0.45, rgb(P.metal, 1.25));
      ell(g, 4.4, 0.3, 0.6, 0.6, 0, rgb(P.metal, 1.4));
      W = drawWeapon(g, P, wname, 0.8, 0.3, 0);
    } else if (dead) {
      if (wname) drawWeapon(g, P, wname, 1.0, 3.6, 0.9);
      W = { R: [1.2, 3.6], L: [1.0, -4.2] };
    } else if (wname && kit !== 'at') {
      W = drawWeapon(g, P, wname, 0.4, 0.55, 0);
    } else {
      W = { R: [3.2, 1.8], L: [3.2, -1.8] };
      if (kit === 'at') drawWeapon(g, P, wname, -2.0, 2.0, 0);
    }
    arm(g, P, 0.6, 2.2, W.R, dead ? 0 : 0.9);
    arm(g, P, 0.8, -2.2, W.L, dead ? 0 : -0.9);
    hand(g, P, W.R); hand(g, P, W.L);
    if (dead) {
      ell(g, 2.1, 0, 1.25, 1.2, 0, rgb([52, 40, 30], 1));             // cabeça sem capacete
      helmet(g, P, faction, 3.6, -3.4, rng);
    } else helmet(g, P, faction, 2.2, 0, rng);
    if (dead) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(20,16,12,0.3)'; g.fillRect(-12, -12, 24, 24); g.globalCompositeOperation = 'source-over'; }
    return;
  }

  const walk = pose === 'walk';
  const phase = frame / WALK_FRAMES;
  const sway = walk ? Math.sin(phase * TAU) * 0.07 : 0;
  feet(g, P, phase, !walk);
  backGear(g, P, faction, kit, rng);
  torso(g, P, faction, sway, false, rng);
  let W = null;
  if (kit === 'rifle' || kit === 'smg') {
    W = walk ? drawWeapon(g, P, wname, -0.6, 2.4, -0.55) : drawWeapon(g, P, wname, -0.4, 1.0, 0);
  } else if (kit === 'mg') {
    W = walk ? drawWeapon(g, P, wname, -2.6, 2.4, -0.06) : drawWeapon(g, P, wname, -1.2, 1.6, -0.05);
  } else if (kit === 'at') {
    W = drawWeapon(g, P, wname, -4.6, 2.3, 0);
  }
  if (W) {
    arm(g, P, 0.1, 3.0, W.R, 0.7);
    arm(g, P, 0.3, -3.1, W.L, -0.9);
    hand(g, P, W.R); hand(g, P, W.L);
  } else {                                                             // carregadores: caixas de munição / foguetes
    const sw = walk ? Math.sin(phase * TAU) * 0.6 : 0;
    const R = [0.9 + sw, 3.8], L = [0.9 - sw, -3.8];
    arm(g, P, 0.1, 3.0, R, 0.3);
    arm(g, P, 0.1, -3.0, L, -0.3);
    for (const h of [R, L]) {
      rrect(g, h[0] - 1.0, h[1] + (h[1] > 0 ? 0.1 : -1.1), 2.0, 1.0, 0.15, rgb(P.kit, 0.75));
      rrect(g, h[0] - 0.9, h[1] + (h[1] > 0 ? 0.18 : -1.02), 1.8, 0.4, 0.1, rgb(P.kit, 1.15));
      hand(g, P, h);
    }
  }
  helmet(g, P, faction, 0.45, walk ? sway * 2 : 0.15, rng);
}

// -------------------------------------------------------- construção
function noiseTile(seed) {
  const c = makeCanvas(16, 16), g = c.getContext('2d'), img = g.createImageData(16, 16), r = new RNG(seed);
  for (let i = 0; i < 256; i++) { const v = 128 + (r.next() - 0.5) * 90; img.data.set([v, v, v, 255], i * 4); }
  g.putImageData(img, 0, 0);
  return c;
}

function mips(c) {
  const out = [c];
  let src = c;
  for (const s of [64, 32]) {
    const m = makeCanvas(s, s), g = m.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, 0, 0, s, s);
    out.push(m);
    src = m;
  }
  return out;
}

function renderOne(faction, kit, pose, frame, fabric) {
  const seed = faction * 1000 + KITS.indexOf(kit) * 97 + frame * 13 + pose.length;
  // 1) figura (camadas) + textura de tecido só sobre o que foi pintado
  const fig = makeCanvas(PX, PX), fg = fig.getContext('2d');
  fg.setTransform(K, 0, 0, K, PX / 2, PX / 2);
  drawSoldier(fg, faction, kit, pose, frame, new RNG(seed), false);
  fg.setTransform(1, 0, 0, 1, 0, 0);
  fg.globalCompositeOperation = 'source-atop';
  fg.globalAlpha = 0.22;
  fg.fillStyle = fg.createPattern(fabric, 'repeat');
  fg.fillRect(0, 0, PX, PX);
  fg.globalAlpha = 1;
  fg.globalCompositeOperation = 'source-over';
  // 2) silhueta escura (contorno de legibilidade e base da sombra projetada)
  const sil = makeCanvas(PX, PX), sg = sil.getContext('2d');
  sg.drawImage(fig, 0, 0);
  sg.globalCompositeOperation = 'source-in';
  sg.fillStyle = '#0c0d08';
  sg.fillRect(0, 0, PX, PX);
  // 3) composição: sombra de contato → contorno → figura
  const c = makeCanvas(PX, PX), g = c.getContext('2d');
  g.setTransform(K, 0, 0, K, PX / 2, PX / 2);
  drawSoldier(g, faction, kit, pose, frame, null, true);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 0.5;
  for (const [dx, dy] of [[-1.5, 0], [1.5, 0], [0, -1.5], [0, 1.5], [-1, -1], [1, 1], [-1, 1], [1, -1]]) g.drawImage(sil, dx, dy);
  g.globalAlpha = 1;
  g.drawImage(fig, 0, 0);
  // 4) sombra projetada: silhueta desfocada (desenhada deslocada pelo sol)
  const sh = makeCanvas(64, 64), hg = sh.getContext('2d');
  hg.filter = 'blur(1.4px)';
  hg.drawImage(sil, 0, 0, 64, 64);
  return { l: mips(c), shadow: sh };
}

/** Gera todo o atlas: atlas[faction][kit] = { stand, walk[6], prone, dead, deployed? }. */
export async function buildSoldierAtlas(progress = () => {}, yieldFn = null) {
  const atlas = [{}, {}];
  const fabric = [noiseTile(11), noiseTile(23)];
  const total = 2 * KITS.length;
  let done = 0;
  for (let f = 0; f < 2; f++) {
    for (const kit of KITS) {
      const e = { stand: renderOne(f, kit, 'stand', 0, fabric[f]), walk: [], prone: renderOne(f, kit, 'prone', 0, fabric[f]), dead: renderOne(f, kit, 'dead', 0, fabric[f]) };
      for (let i = 0; i < WALK_FRAMES; i++) e.walk.push(renderOne(f, kit, 'walk', i, fabric[f]));
      if (kit === 'mg') e.deployed = renderOne(f, kit, 'deployed', 0, fabric[f]);
      atlas[f][kit] = e;
      progress(++done / total);
      if (yieldFn) await yieldFn();
    }
  }
  return atlas;
}

// ----------------------------------------------------------- efeitos
function radial(size, stops) {
  const c = makeCanvas(size, size), g = c.getContext('2d'), r = size / 2;
  const gr = g.createRadialGradient(r, r, 0, r, r, r);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  return c;
}

function puff(rng, rgbs, size = 48, a = 0.55) {
  const c = makeCanvas(size, size), g = c.getContext('2d');
  for (let k = 0; k < 6; k++) {
    const an = rng.range(0, TAU), d = rng.range(0, size * 0.16), r = rng.range(size * 0.18, size * 0.3);
    const x = size / 2 + Math.cos(an) * d, y = size / 2 + Math.sin(an) * d;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(${rgbs},${a})`); gr.addColorStop(0.6, `rgba(${rgbs},${a * 0.4})`); gr.addColorStop(1, `rgba(${rgbs},0)`);
    g.fillStyle = gr; g.fillRect(0, 0, size, size);
  }
  return c;
}

export function buildFxSprites() {
  const rng = new RNG(4242);
  const flash = (n, len) => {
    const S = 64, c = makeCanvas(S, S), g = c.getContext('2d');
    g.translate(S / 2, S / 2);
    const gl = g.createRadialGradient(0, 0, 0, 0, 0, S / 2);
    gl.addColorStop(0, 'rgba(255,250,220,1)'); gl.addColorStop(0.2, 'rgba(255,200,90,0.8)'); gl.addColorStop(1, 'rgba(255,120,20,0)');
    g.fillStyle = gl; g.fillRect(-S / 2, -S / 2, S, S);
    g.fillStyle = 'rgba(255,236,170,0.95)';
    for (let k = 0; k < n; k++) {                                       // pétalas do clarão (frente = +x)
      const a = k === 0 ? 0 : ((k % 2 ? 1 : -1) * Math.ceil(k / 2) * Math.PI) / (n - 1) * 0.9;
      const L = (k === 0 ? len : len * 0.5) * S * 0.5, w = 2.6;
      g.beginPath(); g.moveTo(0, -w); g.lineTo(Math.cos(a) * L, Math.sin(a) * L); g.lineTo(0, w); g.closePath(); g.fill();
    }
    return c;
  };
  const grenade = (stick) => {
    const c = makeCanvas(32, 32), g = c.getContext('2d');
    g.translate(16, 16);
    if (stick) {
      rrect(g, -12, -2, 14, 4, 1.5, '#6b4a2c');
      rrect(g, 1, -5, 10, 10, 2.5, '#4f564a');
      rrect(g, 2, -4, 8, 3, 1.5, 'rgba(160,170,150,0.5)');
    } else {
      ell(g, 0, 0, 7, 5.5, 0, '#3f4630');
      g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 0.9;
      for (let x = -4; x <= 4; x += 2.6) { g.beginPath(); g.moveTo(x, -5); g.lineTo(x, 5); g.stroke(); }
      g.beginPath(); g.moveTo(-7, 0); g.lineTo(7, 0); g.stroke();
      ell(g, -2, -2, 2.5, 1.6, 0, 'rgba(150,160,110,0.45)');
      rrect(g, 6, -1.5, 4, 3, 0.8, '#6e6e66');
    }
    return c;
  };
  const rocket = (() => {
    const c = makeCanvas(48, 16), g = c.getContext('2d');
    g.translate(24, 8);
    rrect(g, -14, -2.2, 22, 4.4, 2, '#4a4f3a');
    ell(g, 9, 0, 6, 2.6, 0, '#5c6248');
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(-14, 0); g.lineTo(-20, s * 5); g.lineTo(-16, 0); g.closePath(); g.fillStyle = '#3b3f30'; g.fill(); }
    return c;
  })();
  const crater = (() => {                                              // decalque permanente no chão
    const S = 128, c = makeCanvas(S, S), g = c.getContext('2d'), r = S / 2;
    let gr = g.createRadialGradient(r, r, 4, r, r, r);
    gr.addColorStop(0, 'rgba(18,14,10,0.85)'); gr.addColorStop(0.35, 'rgba(26,22,16,0.65)'); gr.addColorStop(0.7, 'rgba(36,30,22,0.25)'); gr.addColorStop(1, 'rgba(36,30,22,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    g.lineCap = 'round'; g.strokeStyle = 'rgba(24,18,12,0.35)';
    for (let k = 0; k < 16; k++) {
      const a = rng.range(0, TAU), l0 = r * 0.3, l1 = r * rng.range(0.6, 0.95);
      g.lineWidth = rng.range(1.5, 4);
      g.beginPath(); g.moveTo(r + Math.cos(a) * l0, r + Math.sin(a) * l0); g.lineTo(r + Math.cos(a) * l1, r + Math.sin(a) * l1); g.stroke();
    }
    for (let k = 0; k < 40; k++) {
      const a = rng.range(0, TAU), d = r * rng.range(0.3, 0.8), s = rng.range(1, 3.5);
      ell(g, r + Math.cos(a) * d, r + Math.sin(a) * d, s, s * 0.7, a, rng.chance(0.5) ? 'rgba(66,52,36,0.85)' : 'rgba(40,32,22,0.85)');
    }
    ell(g, r, r, r * 0.3, r * 0.28, 0, 'rgba(84,68,46,0.9)');
    gr = g.createLinearGradient(r - r * 0.22, r - r * 0.18, r + r * 0.22, r + r * 0.18);
    gr.addColorStop(0, '#1a130c'); gr.addColorStop(1, '#4a3b28');
    ell(g, r, r, r * 0.23, r * 0.21, 0, gr);
    return c;
  })();
  const sel = (col) => {
    const c = makeCanvas(64, 64), g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 10, 32, 32, 32);
    gr.addColorStop(0, `rgba(${col},0.0)`); gr.addColorStop(0.55, `rgba(${col},0.5)`); gr.addColorStop(0.75, `rgba(${col},0.32)`); gr.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return c;
  };
  return {
    flash: flash(5, 1), flashMg: flash(3, 1), glow: radial(64, [[0, 'rgba(255,190,90,0.9)'], [0.4, 'rgba(255,140,40,0.35)'], [1, 'rgba(0,0,0,0)']]),
    fire: radial(32, [[0, 'rgba(255,246,210,1)'], [0.3, 'rgba(255,170,60,0.9)'], [0.7, 'rgba(200,70,20,0.4)'], [1, 'rgba(0,0,0,0)']]),
    spark: radial(8, [[0, '#fff6d0'], [0.5, 'rgba(255,170,60,0.9)'], [1, 'rgba(0,0,0,0)']]),
    ring: radial(64, [[0, 'rgba(230,215,180,0)'], [0.72, 'rgba(230,215,180,0)'], [0.86, 'rgba(230,215,180,0.55)'], [1, 'rgba(230,215,180,0)']]),
    // água: borrifo branco e anel de espuma (explosões no mar, soldados vadeando)
    spray: puff(rng, '236,242,240', 48, 0.8),
    foamRing: radial(64, [[0, 'rgba(240,246,244,0)'], [0.66, 'rgba(240,246,244,0.05)'], [0.84, 'rgba(244,248,246,0.7)'], [1, 'rgba(240,246,244,0)']]),
    dust: [puff(rng, '150,130,98'), puff(rng, '138,120,92'), puff(rng, '160,142,110')],
    smoke: [puff(rng, '40,38,34', 64, 0.6), puff(rng, '58,54,48', 64, 0.6), puff(rng, '88,84,78', 64, 0.5)],
    clod: [0, 1, 2].map((k) => { const c = makeCanvas(12, 12), g = c.getContext('2d'); ell(g, 6, 6, rng.range(3, 5), rng.range(2, 4), rng.range(0, 3), ['#3a2d1f', '#55432e', '#2a221a'][k]); return c; }),
    frag: grenade(false), stick: grenade(true), rocket, crater,
    blob: radial(32, [[0, 'rgba(8,10,16,0.85)'], [0.55, 'rgba(8,10,16,0.45)'], [1, 'rgba(8,10,16,0)']]),
    warn: (() => {                                                     // aviso de granada no chão
      const S = 96, c = makeCanvas(S, S), g = c.getContext('2d'), r = S / 2;
      const gr = g.createRadialGradient(r, r, r * 0.2, r, r, r);
      gr.addColorStop(0, 'rgba(255,60,30,0.05)'); gr.addColorStop(0.75, 'rgba(255,60,30,0.35)'); gr.addColorStop(0.92, 'rgba(255,90,50,0.8)'); gr.addColorStop(1, 'rgba(255,60,30,0)');
      g.fillStyle = gr; g.fillRect(0, 0, S, S);
      g.translate(r, r);
      g.beginPath(); g.moveTo(0, -13); g.lineTo(13, 10); g.lineTo(-13, 10); g.closePath();
      g.fillStyle = 'rgba(255,214,80,0.95)'; g.fill();
      g.fillStyle = '#2a1a10'; g.fillRect(-1.6, -5, 3.2, 9); g.fillRect(-1.6, 6, 3.2, 2.6);
      return c;
    })(),
    sel: [sel('176,240,104'), sel('255,150,96')],
  };
}

/** Emblema do esquadrão (HUD e cartões): chip preenchido com ícone da função. */
export function makeEmblem(icon, faction, size = 64) {
  const c = makeCanvas(size, size), g = c.getContext('2d'), s = size / 64;
  g.scale(s, s);
  const base = faction === 0 ? ['#3f5a28', '#6f8f44'] : ['#4a4a46', '#7a3a2c'];
  g.beginPath(); g.arc(32, 32, 30, 0, TAU); g.fillStyle = 'rgba(0,0,0,0.6)'; g.fill();
  const gr = g.createLinearGradient(0, 0, 64, 64);
  gr.addColorStop(0, base[1]); gr.addColorStop(1, base[0]);
  g.beginPath(); g.arc(32, 32, 27, 0, TAU); g.fillStyle = gr; g.fill();
  g.fillStyle = '#efe6c8'; g.strokeStyle = '#efe6c8'; g.lineCap = 'round';
  if (icon === 'rifle') {
    g.save(); g.translate(32, 32); g.rotate(-0.6);
    rrect(g, -20, -2.2, 14, 4.4, 1.5, '#efe6c8'); rrect(g, -7, -1.6, 12, 3.2, 1, '#efe6c8'); rrect(g, 4, -0.9, 16, 1.8, 0.8, '#efe6c8');
    g.restore();
    g.save(); g.translate(32, 32); g.rotate(0.6); g.globalAlpha = 0.75;
    rrect(g, -20, -2.2, 14, 4.4, 1.5, '#efe6c8'); rrect(g, -7, -1.6, 12, 3.2, 1, '#efe6c8'); rrect(g, 4, -0.9, 16, 1.8, 0.8, '#efe6c8');
    g.restore();
  } else if (icon === 'mg') {
    rrect(g, 12, 20, 30, 6, 2, '#efe6c8'); rrect(g, 40, 21.5, 12, 3, 1, '#efe6c8');
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(28, 26); g.lineTo(18, 46); g.moveTo(28, 26); g.lineTo(38, 46); g.moveTo(28, 26); g.lineTo(28, 44); g.stroke();
  } else if (icon === 'tank') {
    // blindado visto de cima: esteiras, casco, torre e cano
    g.save(); g.translate(31, 33); g.rotate(-0.5);
    rrect(g, -17, -13, 34, 5.5, 2.5, '#efe6c8'); rrect(g, -17, 7.5, 34, 5.5, 2.5, '#efe6c8');
    rrect(g, -15, -8.5, 30, 17, 2, 'rgba(239,230,200,0.75)');
    g.beginPath(); g.arc(-1, 0, 7.5, 0, TAU); g.fillStyle = '#efe6c8'; g.fill();
    rrect(g, 4, -1.6, 21, 3.2, 1.2, '#efe6c8');
    g.beginPath(); g.arc(-1, 0, 7.5, 0, TAU); g.lineWidth = 1.4; g.strokeStyle = 'rgba(40,40,30,0.55)'; g.stroke();
    g.restore();
  } else if (icon === 'plane') {
    // caça-bombardeiro visto de cima: fuselagem, asas, empenagem e hélice
    g.save(); g.translate(32, 33); g.rotate(-0.78);
    rrect(g, -3.2, -22, 6.4, 40, 3, '#efe6c8');
    g.beginPath(); g.moveTo(-24, -2); g.lineTo(24, -2); g.lineTo(22, 5); g.lineTo(-22, 5); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(-10, 14); g.lineTo(10, 14); g.lineTo(8, 18.5); g.lineTo(-8, 18.5); g.closePath(); g.fill();
    g.lineWidth = 2; g.globalAlpha = 0.8;
    g.beginPath(); g.moveTo(-8, -24); g.lineTo(8, -24); g.stroke();
    g.restore();
  } else {
    g.save(); g.translate(32, 32); g.rotate(-0.35);
    rrect(g, -22, -3.5, 40, 7, 3, '#efe6c8');
    g.beginPath(); g.moveTo(18, -5); g.lineTo(26, 0); g.lineTo(18, 5); g.closePath(); g.fill();
    g.restore();
  }
  return c;
}
