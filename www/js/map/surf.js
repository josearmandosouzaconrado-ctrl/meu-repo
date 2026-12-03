/*
 * map/surf.js — arrebentação animada sobre o mar pré-renderizado.
 * Uma única faixa de espuma (canvas offscreen, gerada uma vez) é desenhada em
 * fatias ao longo da linha d'água: o "lambido" que sobe e desce na areia e a
 * linha de ondas que vem do largo. Só desenha as fatias visíveis (culling) e
 * nada quando a câmera está longe da costa. Custo: ~20–60 drawImage por quadro.
 */
import { makeCanvas, hash2, TAU } from '../engine.js';
import { shoreY, COAST } from './coast.js';

const STRIP_W = 256;   // unidades do mundo (período horizontal da textura)
const STRIP_H = 22;
const PX = 2;          // px por unidade

function buildStrip() {
  const c = makeCanvas(STRIP_W * PX, STRIP_H * PX), g = c.getContext('2d');
  g.scale(PX, PX);
  // borda frontal (topo = lado da praia) brilhante e recortada
  for (let x = 0; x < STRIP_W; x += 1.5) {
    const h = hash2(x * 2, 1, 501), y = 5 + Math.sin((x / STRIP_W) * TAU * 7) * 1.4 + h * 1.6;
    g.fillStyle = `rgba(250,252,246,${0.55 + h * 0.4})`;
    g.beginPath(); g.ellipse(x, y, 1.6 + h * 1.4, 1.1 + h * 0.8, 0, 0, TAU); g.fill();
  }
  // renda de espuma atrás da borda (mais rala para baixo)
  for (let i = 0; i < 900; i++) {
    const x = hash2(i, 2, 502) * STRIP_W, t = hash2(i, 3, 502), y = 6 + t * t * (STRIP_H - 8);
    const r = 0.5 + hash2(i, 4, 502) * 1.6 * (1 - t * 0.6);
    g.fillStyle = `rgba(236,242,238,${(1 - t) * 0.5})`;
    for (const ox of [0, STRIP_W, -STRIP_W]) { // repete nas bordas: textura periódica
      g.beginPath(); g.ellipse(x + ox, y, r * 1.6, r, 0, 0, TAU); g.fill();
    }
  }
  return c;
}

export class Surf {
  constructor(engine) {
    this.e = engine;
    this.strip = buildStrip();
    this.t = 0;
    this._v = { x0: 0, y0: 0, x1: 0, y1: 0 };
    this.level = 0; // 0..1: quanto da costa está na tela (ambiente sonoro do mar)
  }

  update(dt) { this.t += dt; }

  render(ctx) {
    const e = this.e, cam = e.camera, v = cam.viewRect(30, this._v);
    const top = COAST.SHORE - 30, bot = COAST.SHORE + COAST.WADE;
    this.level = v.y1 < top - 200 ? 0 : Math.min(1, (v.y1 - (top - 200)) / 400);
    if (v.y1 < top || v.y0 > bot + 40) return;
    e.worldTransform(ctx);
    const S = cam.zoom > 0.8 ? 32 : 64, sw = (S / STRIP_W) * this.strip.width, sh = this.strip.height, t = this.t;
    for (let x = Math.floor(v.x0 / S) * S; x < v.x1; x += S) {
      const xm = x + S * 0.5, sy = shoreY(xm), src = ((((x % STRIP_W) + STRIP_W) % STRIP_W) / STRIP_W) * this.strip.width;
      // linha de ondas que chega do largo e se desfaz na arrebentação
      const c = (t * 0.11 + xm * 0.0006) % 1;
      const yb = sy + 8 + 74 * (1 - c), ab = Math.sin(Math.PI * c) * 0.55;
      if (ab > 0.03) {
        ctx.globalAlpha = ab;
        ctx.drawImage(this.strip, src, 0, sw, sh, x, yb - 6, S + 0.6, STRIP_H * (0.7 + 0.3 * c));
      }
      // espuma que sobe e desce na areia molhada
      const u = 0.5 + 0.5 * Math.sin(t * 0.55 + xm * 0.0021);
      ctx.globalAlpha = 0.3 + 0.5 * u;
      ctx.drawImage(this.strip, src, 0, sw, sh, x, sy - 5 - u * 15, S + 0.6, STRIP_H * (0.55 + 0.25 * u));
    }
    ctx.globalAlpha = 1;
  }
}
