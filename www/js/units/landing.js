/*
 * units/landing.js — embarcações de desembarque LCVP (simulação + desenho).
 *
 * Ciclo de cada barco (máquina de estados, passo fixo):
 *   wait → approach (acelera, desacelera ao chegar na arrebentação)
 *   → beach (encalha: tranco, borrifo) → ramp (a rampa cai ~1,5 s, com som de
 *   corrente e baque na água) → unload (os esquadrões saem em fila pela rampa e
 *   correm para a cobertura indicada na areia) → raise (a rampa sobe)
 *   → retreat (dá ré, gira e volta para o mar) → gone.
 *
 * Os soldados embarcados são soldados normais do UnitManager, mas ficam fora da
 * grade espacial (não são alvo, não atiram, não são selecionáveis) e são
 * posicionados pelo barco a cada passo. O rasto na água usa um pequeno buffer
 * circular por barco (sem alocações por quadro); a espuma da proa e da hélice
 * é desenhada direto. Sombra, casco e rampa vêm de sprites pré-renderizados
 * (units/boat-sprites.js); culling pela câmera.
 */
import { vibrate } from '../settings.js';
import { SUN, TAU, clamp } from '../engine.js';
import { BOAT } from './boat-sprites.js';
import { SPRITE_WORLD, UNIT_SCALE } from './sprites.js';
import { angDiff } from './squad.js';

let NEXT_ID = 2e6;
const WAKE_N = 44;             // partículas de rasto por barco (anel)
const WAKE_LIFE = 3.4;
const RAMP_DOWN = 1.45;        // s (a rampa cai acelerando)
const RAMP_UP = 2.2;
const SIZE = SPRITE_WORLD * UNIT_SCALE;

export class LandingCraft {
  /**
   * @param mgr UnitManager · (x, y) posição inicial (mar) · a rumo
   * @param bx, by ponto da dobradiça da rampa ao encalhar · delay espera inicial (s)
   * @param rally ponto de cobertura para onde a tropa corre ao desembarcar
   */
  constructor(mgr, x, y, a, bx, by, delay, rally) {
    this.id = NEXT_ID++;
    this.mgr = mgr;
    this.x = x; this.y = y; this.a = a;
    this.v = 0; this.vmax = 64; this.accel = 20; this.turn = 0;
    this.tx = bx - Math.cos(a) * BOAT.L / 2;  // centro do casco ao encalhar
    this.ty = by - Math.sin(a) * BOAT.L / 2;
    this.rally = rally;
    this.state = delay > 0 ? 'wait' : 'approach';
    this.t = delay;
    this.ramp = 0;
    this.squads = [];
    this.phase = Math.random() * TAU;
    this.bob = 0; this.roll = 0;
    this.rpm = 0.15;
    this.wake = new Float32Array(WAKE_N * 5); // x, y, vx, vy, idade
    for (let i = 0; i < WAKE_N; i++) this.wake[i * 5 + 4] = WAKE_LIFE;
    this.wi = 0; this.wakeT = 0;
    this.gone = false;
    this.landed = false;
    this.unloadT = 0;
  }

  get halfL() { return BOAT.L / 2; }
  get rampTip() {
    const L = BOAT.L / 2 + BOAT.RAMP * this.ramp;
    return { x: this.x + Math.cos(this.a) * L, y: this.y + Math.sin(this.a) * L };
  }
  /** Fração do trajeto até a praia (0 = longe, 1 = encalhado). */
  get eta() { return this.state === 'wait' ? this.t + Math.hypot(this.tx - this.x, this.ty - this.y) / this.vmax : Math.hypot(this.tx - this.x, this.ty - this.y) / Math.max(10, this.v); }

  /** Assentos no poço de carga (coordenadas locais), da proa para a popa, 2 por fileira. */
  _seat(k) {
    const row = k >> 1, col = k & 1;
    return [BOAT.WELL_X1 - 9 - row * 14.5, (col ? 1 : -1) * 6.4 + (row & 1 ? 1.2 : -1.2)];
  }

  placeCrew() {
    const c = Math.cos(this.a), s = Math.sin(this.a);
    let k = 0;
    for (const sq of this.squads) {
      if (sq.boat !== this) continue;
      for (const m of sq.members) {
        if (!m.alive) continue;
        const [lx, ly] = this._seat(k++);
        m.x = m.gx = this.x + c * lx - s * ly;
        m.y = m.gy = this.y + s * lx + c * ly;
        m.a = this.a + this.roll * 2;
        m.moving = false;
      }
    }
  }

  _emitWake(dt) {
    const sp = Math.abs(this.v);
    if (sp < 5 || (this.wakeT -= dt) > 0) return;
    this.wakeT = 0.075;
    const c = Math.cos(this.a), s = Math.sin(this.a), back = this.v > 0 ? -BOAT.L / 2 : BOAT.L / 2;
    for (const side of [-1, 0, 1]) {
      const i = this.wi * 5, w = this.wake;
      this.wi = (this.wi + 1) % WAKE_N;
      const ly = side * BOAT.W * 0.4;
      w[i] = this.x + c * back - s * ly;
      w[i + 1] = this.y + s * back + c * ly;
      const out = side * sp * 0.22;            // abertura em "V"
      w[i + 2] = -s * out - c * this.v * 0.1;
      w[i + 3] = c * out - s * this.v * 0.1;
      w[i + 4] = 0;
    }
  }

  update(dt) {
    const mgr = this.mgr, a = mgr.audio, fx = mgr.fx;
    this.phase += dt;
    // balanço no mar (encalhado: quase parado)
    const sea = this.landed && this.state !== 'retreat' ? 0.25 : 1;
    this.roll = Math.sin(this.phase * 1.3) * 0.012 * sea;
    this.bob = Math.sin(this.phase * 1.9 + 1) * 1.2 * sea;
    for (let i = 0; i < WAKE_N; i++) {
      const k = i * 5, w = this.wake;
      if (w[k + 4] >= WAKE_LIFE) continue;
      w[k] += w[k + 2] * dt; w[k + 1] += w[k + 3] * dt;
      w[k + 2] *= 1 - dt * 0.6; w[k + 3] *= 1 - dt * 0.6;
      w[k + 4] += dt;
    }
    let want = 0.15;
    switch (this.state) {
      case 'wait':
        if ((this.t -= dt) <= 0) this.state = 'approach';
        break;
      case 'approach': {
        const dx = this.tx - this.x, dy = this.ty - this.y, d = Math.hypot(dx, dy);
        const brake = Math.sqrt(2 * this.accel * 1.4 * Math.max(0, d - 2));
        const target = Math.max(5, Math.min(this.vmax, brake)); // velocidade mínima para encostar de vez
        this.v += clamp(target - this.v, -this.accel * 1.6 * dt, this.accel * dt);
        const step = Math.min(d, this.v * dt);
        if (d > 0.01) { this.x += (dx / d) * step; this.y += (dy / d) * step; }
        want = 0.35 + 0.65 * (this.v / this.vmax);
        if (d < 1.5 || step >= d) {
          this.v = 0; this.landed = true; this.state = 'beach'; this.t = 0.55;
          const tip = this.rampTip;
          fx?.splash(tip.x, tip.y, 10, false);
          a?.splash(tip.x, tip.y, 0.6);
          mgr.e.camera.shake(2.5, 0.25);
        }
        break;
      }
      case 'beach':
        if ((this.t -= dt) <= 0) { this.state = 'ramp'; this.t = 0; a?.rampDown(this.x, this.y); }
        break;
      case 'ramp':
        this.t += dt;
        this.ramp = Math.min(1, (this.t / RAMP_DOWN) ** 2);
        if (this.t >= RAMP_DOWN) {
          this.ramp = 1; this.state = 'unload'; this.unloadT = 0;
          const tip = this.rampTip;
          fx?.splash(tip.x, tip.y, 16, true);
          mgr.e.camera.shake(3.5, 0.3);
          vibrate(30);
          for (const sq of this.squads) if (sq.boat === this) mgr.disembark(sq, this);
        }
        break;
      case 'unload': {
        this.unloadT += dt;
        let aboard = false;
        const c = Math.cos(this.a), s = Math.sin(this.a);
        for (const sq of this.squads) {
          for (const m of sq.members) {
            if (!m.alive) continue;
            const lx = (m.x - this.x) * c + (m.y - this.y) * s;
            if (lx < BOAT.L / 2 + 4) { aboard = true; break; }
          }
        }
        if ((!aboard && this.unloadT > 2) || this.unloadT > 12) { this.state = 'raise'; this.t = 0; a?.rampUp(this.x, this.y); }
        break;
      }
      case 'raise':
        this.t += dt;
        this.ramp = 1 - clamp(this.t / RAMP_UP, 0, 1);
        if (this.t >= RAMP_UP + 0.4) { this.state = 'retreat'; this.t = 0; }
        break;
      case 'retreat': {
        this.t += dt;
        if (this.t < 3.2) { // ré para desencalhar, já girando a popa
          this.v += clamp(-16 - this.v, -14 * dt, 14 * dt);
          this.a += 0.42 * dt * Math.sign(this.id % 2 ? 1 : -1) * Math.min(1, -this.v / 10);
          want = 0.8;
        } else {           // meia-volta e de volta ao navio de transporte
          const goal = Math.PI / 2, da = angDiff(this.a, goal);
          this.a += clamp(da, -0.75 * dt, 0.75 * dt);
          this.v += clamp(this.vmax * (Math.abs(da) < 0.8 ? 1 : 0.45) - this.v, -30 * dt, this.accel * dt);
          want = 0.45 + 0.55 * (this.v / this.vmax);
        }
        this.x += Math.cos(this.a) * this.v * dt;
        this.y += Math.sin(this.a) * this.v * dt;
        if (this.y > mgr.map.H + 160) this.gone = true;
        break;
      }
      default: break;
    }
    this.rpm += (want - this.rpm) * Math.min(1, dt * 2.5);
    this._emitWake(dt);
    if (this.state === 'wait' || this.state === 'approach' || this.state === 'beach' || this.state === 'ramp') this.placeCrew();
  }
}

// ======================================================================
export class LandingRenderer {
  constructor(mgr) {
    this.m = mgr;
    this.e = mgr.e;
    this.art = mgr.boatArt;
    this._v = { x0: 0, y0: 0, x1: 0, y1: 0 };
  }

  _rot(ctx, x, y, a) {
    const s = this.s, c = Math.cos(a) * s, n = Math.sin(a) * s;
    ctx.setTransform(c, n, -n, c, this.ox + x * s, this.oy + y * s);
  }

  /** Camada 5 (logo acima da água): rasto, sombra, casco, rampa e o patrão. */
  render(ctx) {
    const m = this.m, boats = m.boats;
    if (!boats.length) return;
    const e = this.e, cam = e.camera, ps = e.pixelScale, s = (this.s = ps * cam.zoom);
    this.ox = e.width * 0.5 * ps - (cam.x + cam.ox) * s;
    this.oy = e.height * 0.5 * ps - (cam.y + cam.oy) * s;
    const v = cam.viewRect(140, this._v), A = this.art;
    const mip = s > 2.4 ? 0 : s > 1.2 ? 1 : 2;
    const L = BOAT.L, W = BOAT.W, hw = A.hull.w, hh = A.hull.h;
    for (const b of boats) {
      if (b.x < v.x0 || b.x > v.x1 || b.y < v.y0 || b.y > v.y1) continue;
      const c = Math.cos(b.a), sn = Math.sin(b.a), sp = Math.abs(b.v);
      // rasto na água (espuma que abre em V e se desfaz)
      ctx.setTransform(s, 0, 0, s, this.ox, this.oy);
      const w = b.wake;
      for (let i = 0; i < WAKE_N; i++) {
        const k = i * 5, age = w[k + 4];
        if (age >= WAKE_LIFE) continue;
        const f = 1 - age / WAKE_LIFE, r = 7 + age * 11;
        ctx.globalAlpha = f * f * 0.5;
        ctx.drawImage(A.foam, w[k] - r, w[k + 1] - r * 0.8, r * 2, r * 1.6);
      }
      // espuma da hélice (popa) ao acelerar ou dar ré
      if (b.rpm > 0.3 && b.state !== 'wait') {
        const px = b.x - c * (L / 2 + 4), py = b.y - sn * (L / 2 + 4), r = 10 + b.rpm * 12;
        ctx.globalAlpha = 0.35 + 0.3 * b.rpm;
        ctx.drawImage(A.foam, px - r, py - r, r * 2, r * 2);
      }
      ctx.globalAlpha = 1;
      // sombra projetada na água
      const h = 7 + b.bob;
      this._rot(ctx, b.x + SUN.x * h, b.y + SUN.y * h, b.a + b.roll);
      ctx.globalAlpha = 0.42;
      ctx.drawImage(A.hull.shadow, -hw / 2, -hh / 2, hw, hh);
      // sombra da rampa (quanto mais em pé, mais longa)
      const th = b.ramp * (Math.PI / 2 + 0.1), proj = Math.max(1.4, BOAT.RAMP * Math.sin(th)), rise = BOAT.RAMP * Math.cos(th);
      this._rot(ctx, b.x, b.y, b.a + b.roll);
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = '#060a10';
      const rx = L / 2, rw = BOAT.RAMP_W / 2, sx = (SUN.x * c + SUN.y * sn) * (6 + rise), sy = (-SUN.x * sn + SUN.y * c) * (6 + rise);
      ctx.beginPath();
      ctx.moveTo(rx, -rw); ctx.lineTo(rx + proj + sx, -rw + sy); ctx.lineTo(rx + proj + sx, rw + sy); ctx.lineTo(rx, rw);
      ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 1;
      // casco
      this._rot(ctx, b.x, b.y - b.bob * 0.15, b.a + b.roll);
      ctx.drawImage(A.hull.l[mip], -hw / 2, -hh / 2, hw, hh);
      // onda de proa (leque de borrifo para trás dos dois lados)
      if (sp > 8 && b.v > 0) {
        const k = clamp(sp / b.vmax, 0, 1), len = 16 + k * 26, wid = 8 + k * 9;
        ctx.globalAlpha = 0.45 + 0.4 * k;
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.translate(L / 2 + 1, side * (W / 2 - 2));
          ctx.rotate(side * (Math.PI - 0.32));
          ctx.scale(1, side);
          ctx.drawImage(A.spray, 0, -wid / 2, len, wid);
          ctx.restore();
        }
        ctx.globalAlpha = 1;
      }
      // patrão (timoneiro) na popa
      const at = m.atlas && m.atlas[0] && m.atlas[0].rifle;
      if (at) {
        const smip = SIZE * s > 72 ? 0 : SIZE * s > 38 ? 1 : 2;
        ctx.drawImage(at.stand.l[smip], -L / 2 + 8 - SIZE / 2, 6 - SIZE / 2, SIZE, SIZE);
      }
      // rampa: vista pela face interna, encurtada pela inclinação
      ctx.save();
      ctx.translate(L / 2, 0);
      ctx.scale(proj / BOAT.RAMP, 1);
      ctx.drawImage(A.ramp.l[mip], -1, -A.ramp.h / 2, A.ramp.w, A.ramp.h);
      const dark = (1 - Math.sin(th)) * 0.55;
      if (dark > 0.02) { ctx.globalAlpha = dark; ctx.fillStyle = '#141a1c'; ctx.fillRect(0, -BOAT.RAMP_W / 2, BOAT.RAMP, BOAT.RAMP_W); ctx.globalAlpha = 1; }
      ctx.restore();
      if (b.ramp < 0.15) { // borda superior da rampa em pé (chapa grossa vista de cima)
        ctx.fillStyle = '#353c3e';
        ctx.fillRect(L / 2 - 0.4, -BOAT.RAMP_W / 2, 2.2, BOAT.RAMP_W);
        ctx.fillStyle = 'rgba(200,208,206,0.55)';
        ctx.fillRect(L / 2 - 0.4, -BOAT.RAMP_W / 2, 0.6, BOAT.RAMP_W);
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Minimapa: casco orientado (cinza naval). */
  minimap(g, sx, sy, dpr) {
    for (const b of this.m.boats) {
      const c = Math.cos(b.a), sn = Math.sin(b.a);
      g.setTransform(c, sn, -sn, c, b.x * sx, b.y * sy);
      g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(-4.6 * dpr, -2 * dpr, 9.2 * dpr, 4 * dpr);
      g.fillStyle = '#c8d2d4'; g.fillRect(-4 * dpr, -1.4 * dpr, 8 * dpr, 2.8 * dpr);
      g.setTransform(1, 0, 0, 1, 0, 0);
    }
  }
}
