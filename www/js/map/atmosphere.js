/*
 * map/atmosphere.js — iluminação dinâmica e efeitos leves de ambiente:
 * colunas de fumaça dos incêndios, chamas e brasas (aditivas), brilho
 * tremeluzente do fogo no chão, poeira levantada pelo vento nas estradas,
 * sombras de nuvens passando e gradação de cor + vinheta da tela.
 *
 * Orçamento para GPU de celular (Mali-G52): sprites pequenos pré-renderizados,
 * pools fixos de partículas, culling pela câmera, densidade escalada pela
 * qualidade do engine e no máximo 1 desenho em tela cheia (overlay).
 */
import { ParticleSystem, makeCanvas, RNG, TAU } from '../engine.js';

function puffSprite(rng, rgb, size = 64) {
  const c = makeCanvas(size, size), g = c.getContext('2d');
  for (let k = 0; k < 7; k++) {
    const a = rng.range(0, TAU), d = rng.range(0, size * 0.15), r = rng.range(size * 0.18, size * 0.3);
    const x = size / 2 + Math.cos(a) * d, y = size / 2 + Math.sin(a) * d;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(${rgb},0.55)`);
    gr.addColorStop(0.6, `rgba(${rgb},0.22)`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr;
    g.fillRect(0, 0, size, size);
  }
  return c;
}

function radialSprite(size, stops) {
  const c = makeCanvas(size, size), g = c.getContext('2d'), r = size / 2;
  const gr = g.createRadialGradient(r, r, 0, r, r, r);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  return c;
}

function cloudSprite(rng) {
  const S = 256, c = makeCanvas(S, S), g = c.getContext('2d');
  for (let k = 0; k < 11; k++) {
    const a = rng.range(0, TAU), d = rng.range(0, S * 0.22), r = rng.range(S * 0.16, S * 0.3);
    const x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d * 0.7;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(8,12,20,0.5)');
    gr.addColorStop(1, 'rgba(8,12,20,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
  }
  return c;
}

/** Gradação de cor (luz quente do NO, sombra fria do SE) + vinheta, num canvas minúsculo esticado. */
function buildOverlay() {
  const W = 192, H = 108, c = makeCanvas(W, H), g = c.getContext('2d');
  const lg = g.createLinearGradient(0, 0, W, H);
  lg.addColorStop(0, 'rgba(255,210,140,0.08)');
  lg.addColorStop(0.5, 'rgba(255,210,140,0)');
  lg.addColorStop(1, 'rgba(40,60,96,0.12)');
  g.fillStyle = lg;
  g.fillRect(0, 0, W, H);
  const rg = g.createRadialGradient(W / 2, H / 2, H * 0.32, W / 2, H / 2, W * 0.62);
  rg.addColorStop(0, 'rgba(12,10,6,0)');
  rg.addColorStop(1, 'rgba(12,10,6,0.52)');
  g.fillStyle = rg;
  g.fillRect(0, 0, W, H);
  return c;
}

export class Atmosphere {
  constructor(engine, d) {
    this.e = engine;
    this.d = d;
    const rng = (this.rng = new RNG((d.seed ^ 0x9e3779b9) >>> 0));
    const spr = [];
    for (let i = 0; i < 4; i++) spr.push(puffSprite(rng, '24,22,20'));   // 0-3 fumaça escura
    for (let i = 0; i < 2; i++) spr.push(puffSprite(rng, '120,116,108')); // 4-5 fumaça clara
    for (let i = 0; i < 3; i++) spr.push(puffSprite(rng, '152,132,100')); // 6-8 poeira
    this.smoke = new ParticleSystem(240, spr);
    this.fx = new ParticleSystem(160, [
      radialSprite(32, [[0, 'rgba(255,245,200,1)'], [0.25, 'rgba(255,190,80,0.9)'], [0.6, 'rgba(230,90,20,0.45)'], [1, 'rgba(0,0,0,0)']]),
      radialSprite(8, [[0, '#fff3c0'], [0.5, 'rgba(255,150,40,0.8)'], [1, 'rgba(0,0,0,0)']]),
    ], { additive: true });
    this.glow = radialSprite(128, [[0, 'rgba(255,150,60,0.9)'], [0.25, 'rgba(255,120,40,0.45)'], [0.6, 'rgba(200,80,20,0.12)'], [1, 'rgba(0,0,0,0)']]);
    this.cloud = cloudSprite(rng);
    this.overlay = buildOverlay();
    this.fires = d.fires.map((f) => ({ ...f, acc: rng.next(), facc: 0, eacc: 0, ph: rng.range(0, 100) }));
    this.roadPts = d.roads.filter((r) => r.kind === 'dirt').flatMap((r) => r.pts);
    this.wind = { x: 15, y: -5 };
    this.gust = 0;
    this.t = 0;
    this.dustAcc = 0;
    this.clouds = Array.from({ length: 3 }, () => ({
      x: rng.range(0, d.W), y: rng.range(0, d.H), r: rng.range(420, 650), a: rng.range(0.1, 0.15),
    }));
    this._v = { x0: 0, y0: 0, x1: 0, y1: 0 };
    this._r = { x0: 0, y0: 0, x1: 0, y1: 0 };
    // pré-aquecimento: colunas de fumaça já formadas ao abrir o mapa
    this._warm = { x0: -1e9, y0: -1e9, x1: 1e9, y1: 1e9 };
    for (let i = 0; i < 300; i++) this.update(1 / 30);
    this._warm = null;
  }

  update(dt) {
    const rng = this.rng, t = (this.t += dt);
    const dens = this.e.density;
    const ang = -0.32 + Math.sin(t * 0.045) * 0.35;
    if (rng.next() < dt * 0.08) this.gust = 1;
    this.gust = Math.max(0, this.gust - dt * 0.25);
    const spd = 13 + Math.sin(t * 0.11) * 4 + this.gust * 22;
    this.wind.x = Math.cos(ang) * spd;
    this.wind.y = Math.sin(ang) * spd;
    const v = this._warm || this.e.camera.viewRect(260, this._v);

    for (const f of this.fires) {
      if (f.x < v.x0 || f.x > v.x1 || f.y < v.y0 || f.y > v.y1) continue;
      const s = f.size;
      f.acc += dt * 7 * dens;
      while (f.acc >= 1) {
        f.acc -= 1;
        const light = rng.next() < 0.22;
        this.smoke.spawn(
          f.x + rng.range(-7, 7) * s, f.y + rng.range(-7, 7) * s, rng.range(-4, 4), rng.range(-6, 0),
          rng.range(4.5, 7), 14 * s, rng.range(75, 110) * s, light ? 0.45 : 0.66,
          light ? rng.int(4, 5) : rng.int(0, 3), 0.55, 1, -2.5,
        );
      }
      f.facc += dt * 20 * dens;
      while (f.facc >= 1) {
        f.facc -= 1;
        this.fx.spawn(f.x + rng.range(-11, 11) * s, f.y + rng.range(-8, 8) * s, rng.range(-3, 3), rng.range(-6, -2),
          rng.range(0.35, 0.75), rng.range(9, 15) * s, 2.5, 0.85, 0, 2.2, 0.25, -16);
      }
      f.eacc += dt * 3.5 * dens;
      while (f.eacc >= 1) {
        f.eacc -= 1;
        this.fx.spawn(f.x + rng.range(-8, 8), f.y + rng.range(-8, 8), rng.range(-14, 14), rng.range(-20, -6),
          rng.range(1.2, 2.4), 3.2, 1.6, 1, 1, 0.9, 1.2, -6);
      }
    }

    // poeira soprada pelas estradas de terra (mais forte nas rajadas)
    this.dustAcc += dt * (0.5 + this.gust * 2.5) * dens;
    while (this.dustAcc >= 1) {
      this.dustAcc -= 1;
      for (let k = 0; k < 6; k++) {
        const p = this.roadPts[(rng.next() * this.roadPts.length) | 0];
        if (p.x > v.x0 && p.x < v.x1 && p.y > v.y0 && p.y < v.y1) {
          this.smoke.spawn(p.x + rng.range(-20, 20), p.y + rng.range(-20, 20), 0, 0, rng.range(3, 5), 18,
            rng.range(60, 100), rng.range(0.1, 0.18), rng.int(6, 8), 0.7, 1.15, 0);
          break;
        }
      }
    }

    this.smoke.update(dt, this.wind.x, this.wind.y);
    this.fx.update(dt, this.wind.x, this.wind.y);

    const W = this.d.W, H = this.d.H;
    for (const c of this.clouds) {
      c.x += this.wind.x * 1.6 * dt;
      c.y += this.wind.y * 1.6 * dt;
      const m = c.r + 100;
      if (c.x - m > W) c.x = -m; else if (c.x + m < 0) c.x = W + m;
      if (c.y - m > H) c.y = -m; else if (c.y + m < 0) c.y = H + m;
    }
  }

  renderClouds(ctx) {
    if (this.e.quality === 0) return;
    this.e.worldTransform(ctx);
    const v = this.e.camera.viewRect(0, this._r);
    for (const c of this.clouds) {
      if (c.x + c.r < v.x0 || c.x - c.r > v.x1 || c.y + c.r < v.y0 || c.y - c.r > v.y1) continue;
      ctx.globalAlpha = c.a;
      ctx.drawImage(this.cloud, c.x - c.r, c.y - c.r, c.r * 2, c.r * 2);
    }
    ctx.globalAlpha = 1;
  }

  renderSmoke(ctx) {
    this.e.worldTransform(ctx);
    const v = this.e.camera.viewRect(90, this._r);
    // 1) luz do fogo no chão (aditiva), 2) fumaça por cima, 3) chamas e brasas
    ctx.globalCompositeOperation = 'lighter';
    const t = this.t;
    for (const f of this.fires) {
      const R = 105 * f.size;
      if (f.x + R < v.x0 || f.x - R > v.x1 || f.y + R < v.y0 || f.y - R > v.y1) continue;
      ctx.globalAlpha = 0.3 + 0.07 * Math.sin(t * 13 + f.ph) + 0.05 * Math.sin(t * 7.3 + f.ph * 2) + 0.04 * Math.sin(t * 23.7 + f.ph * 3);
      ctx.drawImage(this.glow, f.x - R, f.y - R, R * 2, R * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    this.smoke.render(ctx, v);
    this.fx.render(ctx, v);
  }

  renderScreen(ctx) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.overlay, 0, 0, ctx.canvas.width, ctx.canvas.height);
  }
}
