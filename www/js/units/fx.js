/*
 * units/fx.js — efeitos de combate da infantaria, todos em pools de capacidade
 * fixa (nenhuma alocação no loop): traçantes, impactos, granadas em arco,
 * foguetes de bazuca/Panzerschreck e explosões (partículas, clarão, onda de
 * choque, tremor de câmera, cratera carimbada no chão e dano/supressão).
 * Blindados: projéteis de canhão (traço luminoso), sopro do disparo (clarão,
 * fumaça, poeira levantada), ricochete (faíscas desviadas), impacto na blindagem,
 * poeira das esteiras, fumaça do escape e do motor danificado.
 * Água: explosão no mar vira coluna d'água + anel de espuma (sem cratera),
 * balas levantam borrifos e soldados vadeando deixam ondulações.
 */
import { vibrate } from '../settings.js';
import { ParticleSystem, SUN, TAU, clamp } from '../engine.js';
import { COVER } from '../map/cover.js';

// índices dos sprites em cada sistema de partículas
const G_DUST = 0, G_CLOD = 3, G_RING = 6, G_SPRAY = 7, G_FOAM = 8;
const F_FIRE = 0, F_SPARK = 1, F_GLOW = 2;
const TRACER_SPEED = 950;
const TRACER_LEN = 26;
const TRACER_COL = ['255,150,70', '255,226,150']; // Aliados: laranja-avermelhado; Eixo: amarelado

const rnd = Math.random;
/** Primeiro item livre de um pool (laço simples: sem closures no loop quente). */
function free(pool) {
  for (let i = 0; i < pool.length; i++) if (!pool[i].alive) return pool[i];
  return null;
}
const range = (a, b) => a + (b - a) * rnd();

export class FxSystem {
  constructor(engine, map, spr, audio) {
    this.e = engine;
    this.map = map;
    this.S = spr;
    this.audio = audio;
    this.ground = new ParticleSystem(320, [...spr.dust, ...spr.clod, spr.ring, spr.spray, spr.foamRing]);
    this.air = new ParticleSystem(200, spr.smoke);
    this.fire = new ParticleSystem(180, [spr.fire, spr.spark, spr.glow], { additive: true });
    this.tracers = Array.from({ length: 96 }, () => ({ alive: false, x0: 0, y0: 0, x1: 0, y1: 0, L: 1, t: 0, f: 0 }));
    this.grenades = Array.from({ length: 10 }, () => ({ alive: false, x0: 0, y0: 0, x1: 0, y1: 0, x: 0, y: 0, h: 0, t: 0, dur: 1, fuse: 1, H: 20, rot: 0, stick: false, ab: null, src: null, landed: false }));
    this.rockets = Array.from({ length: 8 }, () => ({ alive: false, x: 0, y: 0, dx: 0, dy: 0, d: 0, L: 0, w: null, src: null, smokeT: 0, vt: null, sx: 0, sy: 0 }));
    this.shells = Array.from({ length: 12 }, () => ({ alive: false, x0: 0, y0: 0, x1: 0, y1: 0, dx: 0, dy: 0, d: 0, L: 0, speed: 0, gun: null, src: null, vt: null, sx: 0, sy: 0, visual: false, ap: false }));
    this.onExplode = null; // (x, y, radius, dmg, supp, srcSoldier) → dano tratado pelo gerenciador
    this.onArmorHit = null; // (veículo, xDoAtirador, yDoAtirador, x, y, dano, penetração, foguete)
    this._v = { x0: 0, y0: 0, x1: 0, y1: 0 };
  }

  get density() { return this.e.density; }

  // ------------------------------------------------------------ disparos
  tracer(x0, y0, x1, y1, faction) {
    const t = free(this.tracers);
    if (!t) return;
    t.alive = true; t.x0 = x0; t.y0 = y0; t.x1 = x1; t.y1 = y1;
    t.L = Math.max(1, Math.hypot(x1 - x0, y1 - y0)); t.t = 0; t.f = faction;
  }

  /** Impacto de bala: poeira no chão, lascas de pedra na cobertura pesada. */
  impact(x, y, hit, coverV) {
    if (rnd() > 0.35 + this.density * 0.5) return;
    if (!hit && this.map.isWater(x, y)) { // bala na água: borrifo fino
      this.ground.spawn(x, y, range(-6, 6), range(-6, 6), range(0.35, 0.55), 2, range(7, 11), 0.7, G_SPRAY, 4, 0, 0);
      return;
    }
    if (hit) {
      this.ground.spawn(x, y, range(-12, 12), range(-12, 12), 0.35, 3, 7, 0.55, G_CLOD + 2, 4);
      return;
    }
    this.ground.spawn(x, y, range(-8, 8), range(-8, 8), range(0.5, 0.8), 3, range(9, 14), 0.5, G_DUST + ((rnd() * 3) | 0), 3, 0.3);
    if (coverV === COVER.HEAVY) {
      for (let k = 0; k < 2; k++) this.fire.spawn(x, y, range(-70, 70), range(-70, 70), 0.18, 2.2, 0.6, 0.9, F_SPARK, 6);
    }
  }

  // ------------------------------------------------------------ granadas
  throwGrenade(x0, y0, x1, y1, ab, src) {
    const g = free(this.grenades);
    if (!g) return;
    const d = Math.hypot(x1 - x0, y1 - y0);
    g.alive = true; g.landed = false;
    g.x0 = g.x = x0; g.y0 = g.y = y0; g.x1 = x1; g.y1 = y1;
    g.t = 0; g.dur = 0.45 + d / 260; g.H = 14 + d * 0.16; g.h = 0;
    g.fuse = g.dur + (ab.kind === 'stick' ? 0.85 : 0.6);
    g.stick = ab.kind === 'stick'; g.ab = ab; g.src = src; g.rot = rnd() * TAU;
    this.audio?.throwSound(x0, y0);
  }

  // ------------------------------------------------------------ foguetes
  /** @param vt blindado visado (acerto previsto) ou null */
  rocket(x0, y0, x1, y1, w, src, vt = null) {
    const r = free(this.rockets);
    if (!r) return;
    const L = Math.max(1, Math.hypot(x1 - x0, y1 - y0));
    r.alive = true; r.x = x0; r.y = y0; r.dx = (x1 - x0) / L; r.dy = (y1 - y0) / L;
    r.d = 0; r.L = L; r.w = w; r.src = src; r.smokeT = 0;
    r.vt = vt; r.sx = src ? src.x : x0; r.sy = src ? src.y : y0;
    // sopro traseiro (backblast) e clarão na boca
    const n = Math.round(4 + 6 * this.density);
    for (let k = 0; k < n; k++) {
      const a = Math.atan2(-r.dy, -r.dx) + range(-0.5, 0.5), v = range(60, 170);
      this.ground.spawn(x0 - r.dx * 14, y0 - r.dy * 14, Math.cos(a) * v, Math.sin(a) * v, range(0.8, 1.4), 8, range(22, 34), 0.5, G_DUST + (k % 3), 2.5, 0.4);
    }
    this.fire.spawn(x0 - r.dx * 12, y0 - r.dy * 12, 0, 0, 0.12, 14, 26, 0.9, F_FIRE, 0);
    this.fire.spawn(x0, y0, 0, 0, 0.1, 10, 18, 0.8, F_FIRE, 0);
    this.audio?.rocketLaunch(x0, y0);
  }

  // ------------------------------------------------------------ explosão
  explode(x, y, radius, dmg, supp, src, big = true) {
    const dens = this.density;
    const R = radius;
    if (this.map.isWater(x, y)) { // no mar: coluna d'água, sem cratera nem fogo
      this.splash(x, y, R, big);
      this.audio?.explosion(x, y, big ? 0.8 : 0.55);
      this.audio?.splash(x, y, big ? 1 : 0.7);
      if (this.onExplode) this.onExplode(x, y, R, dmg, supp, src);
      return;
    }
    this.fire.spawn(x, y, 0, 0, 0.22, R * 2.2, R * 3.4, 0.9, F_GLOW, 0);
    const nf = Math.round(3 + 5 * dens);
    for (let k = 0; k < nf; k++) {
      const a = rnd() * TAU, v = range(20, 90);
      this.fire.spawn(x, y, Math.cos(a) * v, Math.sin(a) * v, range(0.25, 0.5), R * 0.3, R * range(0.7, 1.1), 0.95, F_FIRE, 3);
    }
    const ns = Math.round(6 + 12 * dens);
    for (let k = 0; k < ns; k++) {
      const a = rnd() * TAU, v = range(160, 360);
      this.fire.spawn(x, y, Math.cos(a) * v, Math.sin(a) * v, range(0.3, 0.7), 3, 1, 1, F_SPARK, 2.2);
    }
    this.ground.spawn(x, y, 0, 0, 0.42, R * 0.4, R * 3.4, 0.75, G_RING, 0);
    const nd = Math.round(5 + 9 * dens);
    for (let k = 0; k < nd; k++) {
      const a = rnd() * TAU, v = range(50, 150);
      this.ground.spawn(x, y, Math.cos(a) * v, Math.sin(a) * v, range(1.4, 2.4), R * 0.5, R * range(1.3, 1.9), 0.7, G_DUST + (k % 3), 2.2, 0.6);
    }
    const nc = Math.round(6 + 12 * dens);
    for (let k = 0; k < nc; k++) {
      const a = rnd() * TAU, v = range(110, 280), s = range(3, 6.5);
      this.ground.spawn(x, y, Math.cos(a) * v, Math.sin(a) * v, range(0.45, 0.85), s, s, 1, G_CLOD + (k % 3), 3);
    }
    const nk = Math.round(2 + 4 * dens);
    for (let k = 0; k < nk; k++) {
      const a = rnd() * TAU, v = range(10, 30);
      this.air.spawn(x, y, Math.cos(a) * v, Math.sin(a) * v, range(3, 5), R * 0.8, R * range(2.2, 3), 0.75, k % 3, 0.5, 0.9, -5);
    }
    // tremor de câmera proporcional à distância do centro da tela
    const cam = this.e.camera, d = Math.hypot(x - cam.x, y - cam.y);
    const amp = (big ? 7 : 4) * clamp(1 - d / (700 / Math.max(0.6, cam.zoom)), 0, 1);
    if (amp > 0.3) cam.shake(amp, big ? 0.45 : 0.3);
    // cratera permanente + cobertura leve dentro dela (estilo CoH)
    this.map.stampDecal(x, y, R * 0.62, this.S.crater, rnd() * TAU);
    this._craterCover(x, y, R * 0.42);
    this.audio?.explosion(x, y, big ? 1 : 0.7);
    if (amp > 2) vibrate(Math.round(amp * 6));
    if (this.onExplode) this.onExplode(x, y, R, dmg, supp, src);
  }

  _craterCover(x, y, r) {
    const cov = this.map.cover, c = cov.cell;
    const i0 = Math.max(0, Math.floor((x - r) / c)), i1 = Math.min(cov.cols - 1, Math.floor((x + r) / c));
    const j0 = Math.max(0, Math.floor((y - r) / c)), j1 = Math.min(cov.rows - 1, Math.floor((y + r) / c));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const k = j * cov.cols + i;
        if (cov.data[k] === COVER.OPEN && Math.hypot((i + 0.5) * c - x, (j + 0.5) * c - y) <= r + c * 0.5) cov.data[k] = COVER.LIGHT;
      }
    }
  }

  // ------------------------------------------------------------ blindados
  /**
   * Projétil do canhão (traço luminoso). vt = blindado atingido se chegar dentro do
   * casco; ap = perfurante (contra blindado): se errar, só levanta terra.
   */
  shell(x0, y0, x1, y1, gun, src, vt, ap, visual = false) {
    const s = free(this.shells);
    if (!s) return;
    const L = Math.max(1, Math.hypot(x1 - x0, y1 - y0));
    s.alive = true; s.visual = visual; s.ap = ap;
    s.x0 = x0; s.y0 = y0; s.x1 = x1; s.y1 = y1; s.dx = (x1 - x0) / L; s.dy = (y1 - y0) / L;
    s.d = 0; s.L = L; s.speed = gun ? gun.speed : 1300; s.gun = gun; s.src = src; s.vt = vt;
    s.sx = src ? src.x : x0; s.sy = src ? src.y : y0;
  }

  /** Sopro do canhão: clarão, fumaça em leque para a frente e poeira levantada no chão. */
  muzzleBlast(x, y, a) {
    const dens = this.density, c = Math.cos(a), s = Math.sin(a);
    this.fire.spawn(x + c * 6, y + s * 6, c * 40, s * 40, 0.14, 18, 34, 1, F_FIRE, 0);
    this.fire.spawn(x + c * 14, y + s * 14, c * 70, s * 70, 0.1, 10, 22, 0.9, F_FIRE, 0);
    this.fire.spawn(x, y, 0, 0, 0.2, 40, 70, 0.7, F_GLOW, 0);
    const n = Math.round(4 + 7 * dens);
    for (let k = 0; k < n; k++) {
      const da = range(-0.55, 0.55), v = range(40, 130), aa = a + da;
      this.air.spawn(x + c * range(4, 16), y + s * range(4, 16), Math.cos(aa) * v, Math.sin(aa) * v, range(1.6, 2.8), range(8, 12), range(30, 46), 0.5, 1 + (k & 1), 1.4, 0.8, -4);
    }
    const nd = Math.round(3 + 6 * dens);
    for (let k = 0; k < nd; k++) {
      const aa = rnd() * TAU, v = range(60, 140);
      this.ground.spawn(x - c * 10, y - s * 10, Math.cos(aa) * v, Math.sin(aa) * v, range(0.9, 1.5), 10, range(26, 38), 0.38, G_DUST + (k % 3), 2.4, 0.5);
    }
    this.ground.spawn(x - c * 10, y - s * 10, 0, 0, 0.35, 10, 70, 0.55, G_RING, 0);
    const cam = this.e.camera, d = Math.hypot(x - cam.x, y - cam.y);
    const amp = 3.2 * clamp(1 - d / (700 / Math.max(0.6, cam.zoom)), 0, 1);
    if (amp > 0.3) cam.shake(amp, 0.25);
  }

  /** Ricochete: chuva de faíscas na direção desviada + traço do projétil saindo. */
  ricochet(x, y, a) {
    const n = Math.round(8 + 10 * this.density);
    for (let k = 0; k < n; k++) {
      const aa = a + range(-0.6, 0.6), v = range(180, 420);
      this.fire.spawn(x, y, Math.cos(aa) * v, Math.sin(aa) * v, range(0.2, 0.45), 2.6, 0.8, 1, F_SPARK, 3.2);
    }
    this.fire.spawn(x, y, 0, 0, 0.12, 14, 26, 0.95, F_GLOW, 0);
    this.fire.spawn(x, y, 0, 0, 0.06, 6, 12, 1, F_FIRE, 0);
    this.shell(x, y, x + Math.cos(a) * 220, y + Math.sin(a) * 220, null, null, null, true, true);
  }

  /** Impacto que penetra/explode na blindagem (carga oca ou perfurante). */
  armorBlast(x, y, rocket) {
    const dens = this.density;
    this.fire.spawn(x, y, 0, 0, 0.2, 20, rocket ? 56 : 40, 0.95, F_GLOW, 0);
    for (let k = 0; k < (rocket ? 4 : 2); k++) this.fire.spawn(x, y, range(-40, 40), range(-40, 40), range(0.2, 0.35), 8, rocket ? 22 : 16, 1, F_FIRE, 3);
    const n = Math.round(6 + 10 * dens);
    for (let k = 0; k < n; k++) {
      const aa = rnd() * TAU, v = range(120, 320);
      this.fire.spawn(x, y, Math.cos(aa) * v, Math.sin(aa) * v, range(0.25, 0.55), 2.4, 0.8, 1, F_SPARK, 2.6);
    }
    for (let k = 0; k < Math.round(2 + 3 * dens); k++) {
      this.air.spawn(x, y, range(-12, 12), range(-12, 12), range(2, 3.2), 8, range(26, 40), 0.65, k % 2, 0.6, 0.9, -6);
    }
    const cam = this.e.camera, d = Math.hypot(x - cam.x, y - cam.y);
    const amp = 2.5 * clamp(1 - d / (700 / Math.max(0.6, cam.zoom)), 0, 1);
    if (amp > 0.3) cam.shake(amp, 0.2);
  }

  /** Projétil perfurante que erra: terra levantada e pequena cratera (sem estilhaços). */
  groundHit(x, y) {
    const dens = this.density;
    for (let k = 0; k < Math.round(4 + 6 * dens); k++) {
      const aa = rnd() * TAU, v = range(80, 220), sz = range(3, 5.5);
      this.ground.spawn(x, y, Math.cos(aa) * v, Math.sin(aa) * v, range(0.4, 0.7), sz, sz, 1, G_CLOD + (k % 3), 3);
    }
    for (let k = 0; k < Math.round(2 + 4 * dens); k++) {
      const aa = rnd() * TAU, v = range(20, 70);
      this.ground.spawn(x, y, Math.cos(aa) * v, Math.sin(aa) * v, range(1.2, 1.8), 8, range(20, 30), 0.6, G_DUST + (k % 3), 2.2, 0.5);
    }
    this.map.stampDecal(x, y, 6, this.S.crater, rnd() * TAU);
    this.audio?.explosion(x, y, 0.45);
  }

  /** Coluna d'água: borrifo branco subindo e caindo + anel de espuma que se abre. */
  splash(x, y, R, big) {
    const dens = this.density, n = Math.round((big ? 10 : 6) + (big ? 14 : 8) * dens);
    for (let k = 0; k < n; k++) {
      const a = rnd() * TAU, v = range(20, big ? 150 : 90);
      this.ground.spawn(x, y, Math.cos(a) * v, Math.sin(a) * v - range(10, 50), range(0.7, big ? 1.6 : 1.1), R * 0.35, R * range(0.9, 1.6), 0.85, G_SPRAY, 2.4, 0, 0);
    }
    this.ground.spawn(x, y, 0, 0, big ? 1.3 : 0.9, R * 0.3, R * (big ? 3.2 : 2.4), 0.8, G_FOAM, 0);
    this.ground.spawn(x, y, 0, 0, big ? 2.2 : 1.4, R * 0.6, R * 1.6, 0.6, G_SPRAY, 0);
    if (big) {
      const cam = this.e.camera, d = Math.hypot(x - cam.x, y - cam.y);
      const amp = 3.5 * clamp(1 - d / (700 / Math.max(0.6, cam.zoom)), 0, 1);
      if (amp > 0.3) cam.shake(amp, 0.3);
    }
  }

  /** Ondulação de quem vadeia na faixa rasa. */
  wade(x, y) {
    this.ground.spawn(x, y, 0, 0, 0.9, 3, 14, 0.4, G_FOAM, 0);
    if (rnd() < 0.5) this.ground.spawn(x + range(-3, 3), y + range(-3, 3), range(-10, 10), range(-10, 10), 0.4, 2, 6, 0.5, G_SPRAY, 3);
  }

  /** Poeira leve levantada pelas esteiras (k = 0..1 pela velocidade). */
  tankDust(x, y, vx, vy, k) {
    this.ground.spawn(x + range(-2, 2), y + range(-2, 2), vx + range(-6, 6), vy + range(-6, 6), range(1.3, 2.0), 7, range(18, 26) * (0.7 + 0.4 * k), 0.16 + 0.12 * k, G_DUST + ((rnd() * 3) | 0), 1.2, 0.7);
  }

  exhaust(x, y, vx, vy, rpm) {
    this.air.spawn(x, y, vx + range(-4, 4), vy + range(-4, 4), range(1.0, 1.6), 3, range(10, 16), 0.18 + 0.3 * rpm, rpm > 0.55 ? 0 : 1, 1.2, 0.8, -5);
  }

  /** Fumaça preta (motor danificado / destroço) e chamas no destroço. */
  engineSmoke(x, y, burning) {
    this.air.spawn(x, y, range(-5, 5), range(-5, 5), range(2.4, 3.6), 6, range(26, 40), 0.55, 0, 0.6, 0.9, -9);
    if (burning && rnd() < 0.7) this.fire.spawn(x + range(-3, 3), y + range(-3, 3), range(-6, 6), range(-12, -2), range(0.35, 0.6), range(6, 9), range(10, 16), 0.85, F_FIRE, 1.2);
  }

  /** Bala de arma leve contra blindagem: faíscas sem dano. */
  armorSpark(x, y) {
    if (rnd() > 0.4 + this.density * 0.5) return;
    for (let k = 0; k < 2; k++) this.fire.spawn(x, y, range(-90, 90), range(-90, 90), 0.15, 2, 0.6, 1, F_SPARK, 6);
  }

  // ----------------------------------------------------------- simulação
  update(dt, wind) {
    for (const t of this.tracers) if (t.alive && (t.t += dt) * TRACER_SPEED > t.L + TRACER_LEN) t.alive = false;

    for (const g of this.grenades) {
      if (!g.alive) continue;
      g.t += dt;
      if (g.t < g.dur) {
        const u = g.t / g.dur;
        g.x = g.x0 + (g.x1 - g.x0) * u;
        g.y = g.y0 + (g.y1 - g.y0) * u;
        g.h = 4 * g.H * u * (1 - u);
        g.rot += dt * (g.stick ? 14 : 9);
      } else {
        if (!g.landed) {
          g.landed = true; g.h = 0;
          this.ground.spawn(g.x1, g.y1, 0, 0, 0.5, 4, 12, 0.5, G_DUST, 3);
          this.audio?.grenadeLand(g.x1, g.y1);
        }
        // pequeno rolamento após cair
        const u = Math.min(1, (g.t - g.dur) / 0.3), dx = g.x1 - g.x0, dy = g.y1 - g.y0, L = Math.hypot(dx, dy) || 1;
        g.x = g.x1 + (dx / L) * 6 * (1 - (1 - u) * (1 - u));
        g.y = g.y1 + (dy / L) * 6 * (1 - (1 - u) * (1 - u));
        if (u < 1) g.rot += dt * 6 * (1 - u);
        if (g.t >= g.fuse) {
          g.alive = false;
          this.explode(g.x, g.y, g.ab.radius * 0.55, g.ab.dmg, g.ab.supp, g.src, true);
        }
      }
    }

    for (const r of this.rockets) {
      if (!r.alive) continue;
      const step = r.w.speed * dt;
      r.d += step; r.x += r.dx * step; r.y += r.dy * step;
      if ((r.smokeT -= dt) <= 0) {
        r.smokeT = 0.025 / Math.max(0.4, this.density);
        this.air.spawn(r.x - r.dx * 8, r.y - r.dy * 8, range(-6, 6), range(-6, 6), range(0.8, 1.3), 5, range(14, 20), 0.45, 2, 1.5, 0.6, -3);
      }
      const blocked = !this.map.nav.walkableAt(r.x, r.y) && this.map.cover.tall[((r.y / this.map.cover.cell) | 0) * this.map.cover.cols + ((r.x / this.map.cover.cell) | 0)];
      // carga oca no blindado: o resultado (ricochete/penetração) é decidido pelo gerenciador
      if (r.vt && r.vt.alive && r.vt.contains(r.x, r.y, 2) && this.onArmorHit) {
        r.alive = false;
        this.onArmorHit(r.vt, r.sx, r.sy, r.x, r.y, r.w.vdmg, r.w.pen, true);
        continue;
      }
      if (r.d >= r.L || blocked) {
        r.alive = false;
        this.explode(r.x, r.y, r.w.splash, r.w.dmg * 0.45, r.w.supp, r.src, false);
      }
    }

    const cov = this.map.cover;
    for (const s of this.shells) {
      if (!s.alive) continue;
      const step = s.speed * dt;
      s.d += step;
      const x = s.x0 + s.dx * Math.min(s.d, s.L), y = s.y0 + s.dy * Math.min(s.d, s.L);
      if (s.visual) { if (s.d >= s.L + 40) s.alive = false; continue; }
      const ci = (x / cov.cell) | 0, cj = (y / cov.cell) | 0;
      const wall = s.d > 30 && ci >= 0 && cj >= 0 && ci < cov.cols && cj < cov.rows && cov.tall[cj * cov.cols + ci];
      if (s.vt && s.vt.alive && s.d > 20 && s.vt.contains(x, y, 2) && this.onArmorHit) {
        s.alive = false;
        this.onArmorHit(s.vt, s.sx, s.sy, x, y, s.gun.dmg, s.gun.pen, false);
      } else if (s.d >= s.L || wall) {
        s.alive = false;
        if (s.ap) this.groundHit(x, y);                     // perfurante que errou
        else this.explode(x, y, s.gun.he.radius, s.gun.he.dmg, s.gun.he.supp, s.src, false); // HE contra infantaria
      }
    }

    this.ground.update(dt, wind.x * 0.4, wind.y * 0.4);
    this.air.update(dt, wind.x, wind.y);
    this.fire.update(dt, wind.x * 0.3, wind.y * 0.3);
  }

  // ---------------------------------------------------------- renderização
  /** Camada baixa (logo acima dos soldados): poeira, traçantes, granadas, foguetes. */
  renderLow(ctx, time) {
    const e = this.e, v = e.camera.viewRect(40, this._v);
    e.worldTransform(ctx);
    this.ground.render(ctx, v);

    // traçantes: dois traços em lote por facção (halo + núcleo), modo aditivo
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let f = 0; f < 2; f++) {
      for (let pass = 0; pass < 2; pass++) {
        ctx.beginPath();
        let any = false;
        for (const t of this.tracers) {
          if (!t.alive || t.f !== f) continue;
          const head = Math.min(t.L, t.t * TRACER_SPEED), tail = Math.max(0, head - TRACER_LEN);
          if (tail >= t.L) continue;
          const ux = (t.x1 - t.x0) / t.L, uy = (t.y1 - t.y0) / t.L;
          ctx.moveTo(t.x0 + ux * tail, t.y0 + uy * tail);
          ctx.lineTo(t.x0 + ux * head, t.y0 + uy * head);
          any = true;
        }
        if (!any) break;
        ctx.strokeStyle = pass ? `rgba(255,250,225,0.95)` : `rgba(${TRACER_COL[f]},0.45)`;
        ctx.lineWidth = pass ? 0.7 : 2.4;
        ctx.stroke();
      }
    }
    // projéteis de canhão: traço quente e longo
    let anyShell = false;
    for (const s of this.shells) if (s.alive) { anyShell = true; break; }
    if (anyShell) {
      for (let pass = 0; pass < 2; pass++) {
        ctx.beginPath();
        for (const s of this.shells) {
          if (!s.alive) continue;
          const head = Math.min(s.L, s.d), tail = Math.max(0, head - (s.visual ? 22 : 46));
          ctx.moveTo(s.x0 + s.dx * tail, s.y0 + s.dy * tail);
          ctx.lineTo(s.x0 + s.dx * head, s.y0 + s.dy * head);
        }
        ctx.strokeStyle = pass ? 'rgba(255,248,220,0.95)' : 'rgba(255,170,70,0.5)';
        ctx.lineWidth = pass ? 1.1 : 3.6;
        ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = 'source-over';

    // foguetes
    for (const r of this.rockets) {
      if (!r.alive) continue;
      const c = r.dx, s = r.dy, ps = e.pixelScale * e.camera.zoom;
      const cam = e.camera, ox = e.width * 0.5 * e.pixelScale - (cam.x + cam.ox) * ps, oy = e.height * 0.5 * e.pixelScale - (cam.y + cam.oy) * ps;
      ctx.setTransform(c * ps, s * ps, -s * ps, c * ps, ox + (r.x + SUN.x * 5) * ps, oy + (r.y + SUN.y * 5) * ps);
      ctx.globalAlpha = 0.35;
      ctx.drawImage(this.S.blob, -8, -2.5, 16, 5);
      ctx.globalAlpha = 1;
      ctx.setTransform(c * ps, s * ps, -s * ps, c * ps, ox + r.x * ps, oy + r.y * ps);
      ctx.drawImage(this.S.rocket, -12, -4, 24, 8);
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(this.S.fire, -22, -5, 12, 10);
      ctx.globalCompositeOperation = 'source-over';
    }
    e.worldTransform(ctx);

    // granadas: aviso pulsante no chão, sombra deslocada pela altura, sprite girando
    for (const g of this.grenades) {
      if (!g.alive) continue;
      if (g.landed) {
        const pulse = 0.5 + 0.5 * Math.sin(time * 22), R = g.ab.radius * 0.55;
        ctx.globalAlpha = 0.25 + 0.35 * pulse;
        ctx.drawImage(this.S.warn, g.x - R, g.y - R, R * 2, R * 2);
      }
      ctx.globalAlpha = 0.45;
      const sh = 5 + g.h * 0.08;
      ctx.drawImage(this.S.blob, g.x + SUN.x * g.h - sh / 2, g.y + SUN.y * g.h - sh / 2, sh, sh);
      ctx.globalAlpha = 1;
      const s = 5.5 * (1 + g.h / 70), c = Math.cos(g.rot), sn = Math.sin(g.rot);
      const ps = e.pixelScale * e.camera.zoom, cam = e.camera;
      const ox = e.width * 0.5 * e.pixelScale - (cam.x + cam.ox) * ps, oy = e.height * 0.5 * e.pixelScale - (cam.y + cam.oy) * ps;
      ctx.setTransform(c * ps, sn * ps, -sn * ps, c * ps, ox + g.x * ps, oy + g.y * ps);
      ctx.drawImage(g.stick ? this.S.stick : this.S.frag, -s, -s, s * 2, s * 2);
      e.worldTransform(ctx);
    }
    ctx.globalAlpha = 1;
  }

  /** Camada alta (acima das copas): fumaça das explosões, fogo, faíscas e clarões. */
  renderHigh(ctx) {
    const e = this.e, v = e.camera.viewRect(60, this._v);
    e.worldTransform(ctx);
    this.air.render(ctx, v);
    this.fire.render(ctx, v);
  }

  clear() {
    this.ground.clear(); this.air.clear(); this.fire.clear();
    for (const p of this.tracers) p.alive = false;
    for (const p of this.grenades) p.alive = false;
    for (const p of this.rockets) p.alive = false;
    for (const p of this.shells) p.alive = false;
  }
}
