/*
 * units/tank-draw.js — renderização dos blindados (separada da simulação).
 *  • camada 8  (chão): rastros frescos que desvanecem (anel de pontos por tanque),
 *    arcos de blindagem (frente verde / laterais amarelas / traseira vermelha) e
 *    rotas dos tanques selecionados, sombras projetadas do casco e da torre;
 *  • camada 10 (unidades): casco com esteiras animadas (4 quadros), cano com recuo,
 *    torre independente, clarão do canhão e da coaxial; destroço queimado;
 *  • camada 45 (HUD): placa com emblema, blindagem restante e estado (motor
 *    danificado / em ré), e avisos de impacto (RICOCHETE!, PENETROU, TRASEIRA!…).
 * Tudo vem de sprites pré-renderizados; só desenha o que está na câmera.
 */
import { SUN, TAU, makeCanvas, easeOutCubic } from '../engine.js';
import { TANK_K } from './tank-sprites.js';
import { makeEmblem } from './sprites.js';
import { VEHICLES } from './types.js';

const FRESH = 16;           // s até o rastro fresco sumir (fica só a marca permanente sutil)
const HUD_S = 2;
const HULL_H = 12;          // altura (unidades) usada para deslocar a sombra do casco
const TURRET_H = 21;       // ... e da torre
const POPUP = {
  ric: ['RICOCHETE!', '#ffe27a'],
  pen: ['PENETROU', '#ffab4a'],
  rear: ['TRASEIRA! DANO CRÍTICO', '#ff5a3c'],
  engine: ['MOTOR DANIFICADO', '#ff5a3c'],
  kill: ['DESTRUÍDO', '#ff3355'],
};

function sprite(w, h, draw) {
  const c = makeCanvas(w * HUD_S, h * HUD_S), g = c.getContext('2d');
  g.scale(HUD_S, HUD_S);
  draw(g);
  return c;
}

export class TankRenderer {
  constructor(mgr) {
    this.m = mgr;
    this.e = mgr.e;
    this.art = mgr.tankArt;
    this._v = { x0: 0, y0: 0, x1: 0, y1: 0 };
    this.popups = Array.from({ length: 12 }, () => ({ alive: false, x: 0, y: 0, t: 0, spr: null, dy: 0, src: null }));
    this.hudCache = new WeakMap();
    this._build();
  }

  _build() {
    const font = '800 13px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    const meas = makeCanvas(1, 1).getContext('2d');
    meas.font = font;
    this.labels = {};
    for (const [k, [text, col]] of Object.entries(POPUP)) {
      const w = Math.ceil(meas.measureText(text).width + 18), h = 22;
      this.labels[k] = sprite(w, h, (g) => {
        g.beginPath(); g.roundRect ? g.roundRect(0.5, 0.5, w - 1, h - 1, 6) : g.rect(0.5, 0.5, w - 1, h - 1);
        g.fillStyle = 'rgba(12,12,8,0.78)'; g.fill();
        g.lineWidth = 1.2; g.strokeStyle = col; g.stroke();
        g.font = font; g.textBaseline = 'middle'; g.textAlign = 'center';
        g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.8)'; g.strokeText(text, w / 2, h / 2 + 0.5);
        g.fillStyle = col; g.fillText(text, w / 2, h / 2 + 0.5);
      });
    }
    // placas: [selecionado, próprio, inimigo] por tipo de blindado
    this.plates = new Map();
    for (const key of Object.keys(VEHICLES)) {
      const d = VEHICLES[key], em = makeEmblem(d.icon, d.faction, 64);
      this.plates.set(key, ['#d8ff8a', '#8fbf5a', '#f0583e'].map((col, k) => sprite(30, 30, (g) => {
        if (k === 0) { const gr = g.createRadialGradient(15, 15, 10, 15, 15, 15); gr.addColorStop(0, 'rgba(216,255,138,0.6)'); gr.addColorStop(1, 'rgba(216,255,138,0)'); g.fillStyle = gr; g.fillRect(0, 0, 30, 30); }
        g.beginPath(); g.arc(15, 15, 12.6, 0, TAU); g.fillStyle = col; g.fill();
        g.drawImage(em, 3.5, 3.5, 23, 23);
      })));
    }
    // ícones de estado: motor danificado (engrenagem quebrada vermelha) e marcha à ré (seta)
    this.iconEngine = sprite(20, 20, (g) => {
      g.beginPath(); g.arc(10, 10, 9, 0, TAU); g.fillStyle = 'rgba(0,0,0,0.75)'; g.fill();
      g.beginPath(); g.arc(10, 10, 7.5, 0, TAU); g.fillStyle = '#e8483a'; g.fill();
      g.strokeStyle = '#2a0a06'; g.lineWidth = 1.6; g.lineCap = 'round';
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; g.beginPath(); g.moveTo(10 + Math.cos(a) * 3, 10 + Math.sin(a) * 3); g.lineTo(10 + Math.cos(a) * 5.6, 10 + Math.sin(a) * 5.6); g.stroke(); }
      g.beginPath(); g.arc(10, 10, 2.6, 0, TAU); g.stroke();
      g.beginPath(); g.moveTo(6, 15); g.lineTo(9, 11); g.lineTo(11, 12.5); g.lineTo(14, 8); g.strokeStyle = '#ffe9d0'; g.lineWidth = 1.2; g.stroke();
    });
    this.iconReverse = sprite(20, 20, (g) => {
      g.beginPath(); g.arc(10, 10, 9, 0, TAU); g.fillStyle = 'rgba(0,0,0,0.75)'; g.fill();
      g.beginPath(); g.arc(10, 10, 7.5, 0, TAU); g.fillStyle = '#7fc7ff'; g.fill();
      g.beginPath(); g.moveTo(10, 15.5); g.lineTo(5, 9.5); g.lineTo(8.3, 9.5); g.lineTo(8.3, 4.5); g.lineTo(11.7, 4.5); g.lineTo(11.7, 9.5); g.lineTo(15, 9.5); g.closePath();
      g.fillStyle = '#08243a'; g.fill();
    });
    // arcos de blindagem direcional (frente ±50°, traseira ±50°)
    this.armorRing = (() => {
      const S = 256, c = makeCanvas(S, S), g = c.getContext('2d'), r = S / 2 - 8;
      g.translate(S / 2, S / 2);
      g.lineCap = 'butt';
      const arc = (a0, a1, col) => {
        g.beginPath(); g.arc(0, 0, r, a0, a1); g.lineWidth = 11; g.strokeStyle = 'rgba(0,0,0,0.45)'; g.stroke();
        g.beginPath(); g.arc(0, 0, r, a0 + 0.02, a1 - 0.02); g.lineWidth = 6; g.strokeStyle = col; g.stroke();
      };
      const F = 0.87, R = Math.PI - 2.27;
      arc(-F, F, '#46d46e');
      arc(F, Math.PI - R, '#f4c430'); arc(-Math.PI + R, -F, '#f4c430');
      arc(Math.PI - R, Math.PI + R, '#ff4a32');
      // seta da frente
      g.beginPath(); g.moveTo(r + 16, 0); g.lineTo(r + 4, -9); g.lineTo(r + 4, 9); g.closePath();
      g.fillStyle = '#46d46e'; g.fill(); g.lineWidth = 2; g.strokeStyle = 'rgba(0,0,0,0.5)'; g.stroke();
      return c;
    })();
  }

  _xf() {
    const e = this.e, cam = e.camera, ps = e.pixelScale, s = ps * cam.zoom;
    this.s = s;
    this.ox = e.width * 0.5 * ps - (cam.x + cam.ox) * s;
    this.oy = e.height * 0.5 * ps - (cam.y + cam.oy) * s;
    this.mip = s > TANK_K * 0.6 ? 0 : s > TANK_K * 0.3 ? 1 : 2;
    return cam.viewRect(60, this._v);
  }

  _visible(x, y, v) { return x > v.x0 && x < v.x1 && y > v.y0 && y < v.y1; }

  _rot(ctx, x, y, a) {
    const s = this.s, c = Math.cos(a) * s, n = Math.sin(a) * s;
    ctx.setTransform(c, n, -n, c, this.ox + x * s, this.oy + y * s);
  }

  /** Mostrar os arcos de blindagem de um tanque inimigo? (há caçador de tanques selecionado) */
  _hunting() {
    for (const s of this.m.selected) if (s.isVehicle || s.primary === 'bazooka' || s.primary === 'pschreck') return true;
    return false;
  }

  // ------------------------------------------------------- camada 8: chão
  renderUnder(ctx) {
    const m = this.m, v = this._xf(), time = m.time, s = this.s;
    if (!m.vehicles.length) return;
    // rastros frescos (mais escuros) que desvanecem sobre a marca permanente sutil
    for (const t of m.vehicles) {
      const A = this.art[t.key].trackFresh, tr = t.trail;
      for (let k = 0; k < t.trailN; k++) {
        const i = k * 4, age = time - tr[i + 3];
        if (age >= FRESH || !this._visible(tr[i], tr[i + 1], v)) continue;
        const f = 1 - age / FRESH;
        ctx.globalAlpha = f * f * 0.9;
        this._rot(ctx, tr[i], tr[i + 1], tr[i + 2]);
        ctx.drawImage(A.img, -A.r, -A.r, A.r * 2, A.r * 2);
      }
    }
    ctx.globalAlpha = 1;

    // arcos de blindagem e brilho de seleção / alvo
    const pulse = 0.75 + 0.25 * Math.sin(time * 5), hunting = this._hunting(), fxs = m.fxSpr;
    for (const t of m.vehicles) {
      if (!t.alive || !this._visible(t.x, t.y, v)) continue;
      const target = m.isAttackTarget(t), own = t.faction === m.player;
      if (t.selected || target) {
        this._rot(ctx, t.x, t.y, t.a);
        ctx.globalAlpha = pulse * 0.55;
        ctx.drawImage(t.selected ? fxs.sel[0] : fxs.sel[1], -t.halfL - 6, -t.halfW - 8, t.halfL * 2 + 12, t.halfW * 2 + 16);
      }
      if (t.selected || (!own && (hunting || target))) {
        const R = t.halfL + 9;
        this._rot(ctx, t.x, t.y, t.a);
        ctx.globalAlpha = (t.selected ? 0.6 : 0.42) * (0.85 + 0.15 * pulse);
        ctx.drawImage(this.armorRing, -R, -R, R * 2, R * 2);
      }
    }
    ctx.globalAlpha = 1;

    // rotas dos tanques selecionados
    ctx.setTransform(s, 0, 0, s, this.ox, this.oy);
    const z = this.e.camera.zoom;
    for (const t of m.selected) {
      if (!t.isVehicle || t.arrived) continue;
      ctx.beginPath();
      ctx.moveTo(t.x, t.y);
      if (t.path) for (let i = t.pi; i < t.path.length; i++) ctx.lineTo(t.path[i].x, t.path[i].y);
      else ctx.lineTo(t.gx, t.gy);
      ctx.strokeStyle = t.reverse ? 'rgba(127,199,255,0.55)' : 'rgba(236,228,200,0.4)';
      ctx.lineWidth = 2 / z;
      ctx.setLineDash([7 / z, 5 / z]);
      ctx.stroke();
      ctx.setLineDash([]);
      const r = 12 + Math.sin(time * 8) * 1.2;
      ctx.drawImage(m.view.destPip[0], t.gx - r, t.gy - r, r * 2, r * 2);
    }

    // sombras projetadas (casco e torre separadas: a da torre gira com ela)
    ctx.globalAlpha = 0.5;
    for (const t of m.vehicles) {
      if (!this._visible(t.x, t.y, v)) continue;
      const A = this.art[t.key];
      this._rot(ctx, t.x + SUN.x * HULL_H, t.y + SUN.y * HULL_H, t.a);
      ctx.drawImage(A.hull.shadow, -A.hull.w / 2, -A.hull.h / 2, A.hull.w, A.hull.h);
      this._rot(ctx, t.px + SUN.x * TURRET_H, t.py + SUN.y * TURRET_H, t.ta);
      ctx.drawImage(A.turret.shadow, -A.turret.shadowW / 2, -A.turret.shadowH / 2, A.turret.shadowW, A.turret.shadowH);
    }
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------ camada 10: blindados
  renderTanks(ctx) {
    const m = this.m, v = this._xf(), mip = this.mip, fxs = m.fxSpr;
    let flashes = 0;
    for (const t of m.vehicles) {
      if (!this._visible(t.x, t.y, v)) continue;
      const A = this.art[t.key], dead = !t.alive;
      // casco (quadro da esteira pela fase dos elos)
      this._rot(ctx, t.x, t.y, t.a);
      const H = dead ? A.hull.burnt : A.hull.frames[((t.trackPhase * 4) | 0) & 3];
      ctx.drawImage(H.l[mip], -A.hull.w / 2, -A.hull.h / 2, A.hull.w, A.hull.h);
      // cano (recua e volta) por baixo do mantelete, depois a torre
      this._rot(ctx, t.px, t.py, t.ta);
      const rec = t.recoil * t.recoil * 6;
      const B = dead ? A.barrel.burnt : A.barrel;
      ctx.drawImage(B.l[mip], -A.barrel.w / 2 - rec, -A.barrel.h / 2, A.barrel.w, A.barrel.h);
      const T = dead ? A.turret.burnt : A.turret;
      ctx.drawImage(T.l[mip], -A.turret.w / 2, -A.turret.h / 2, A.turret.w, A.turret.h);
      if (t.flash > 0 || t.coax.flash > 0) flashes++;
    }
    if (!flashes) return;
    // clarões do canhão e da coaxial (aditivo)
    ctx.globalCompositeOperation = 'lighter';
    for (const t of m.vehicles) {
      if (!t.alive || !(t.flash > 0 || t.coax.flash > 0) || !this._visible(t.x, t.y, v)) continue;
      this._rot(ctx, t.px, t.py, t.ta);
      if (t.flash > 0) {
        const k = t.flash / 0.12, L = (30 + t.flashRot * 10) * (0.6 + 0.4 * k), H = (18 + t.flashRot * 6) * (0.6 + 0.4 * k), x = t.def.gunLen - 2;
        ctx.globalAlpha = 0.8 * k;
        ctx.drawImage(fxs.glow, x - 22, -22, 44, 44);
        ctx.globalAlpha = k;
        ctx.drawImage(fxs.flash, x - L * 0.2, -H / 2, L, H);
      }
      if (t.coax.flash > 0) {
        const cp = t.def.coaxPos;
        ctx.globalAlpha = 0.9;
        ctx.drawImage(fxs.flashMg, cp[0] - 2, cp[1] - 3, 9, 6);
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /** Fantasma do tanque na posição/orientação final prevista (prévia de ordem). */
  ghost(ctx, g, alpha) {
    const A = this.art[g.key];
    this._xf();
    this._rot(ctx, g.x, g.y, g.a);
    ctx.globalAlpha = alpha * 0.5;
    ctx.drawImage(A.hull.frames[0].l[this.mip], -A.hull.w / 2, -A.hull.h / 2, A.hull.w, A.hull.h);
    ctx.translate(A.def.turretX, 0);
    ctx.drawImage(A.barrel.l[this.mip], -A.barrel.w / 2, -A.barrel.h / 2, A.barrel.w, A.barrel.h);
    ctx.drawImage(A.turret.l[this.mip], -A.turret.w / 2, -A.turret.h / 2, A.turret.w, A.turret.h);
    if (g.reverse) {                                      // seta indicando marcha à ré
      ctx.globalAlpha = alpha * 0.9;
      const R = A.def.len * 0.5 + 9;
      ctx.translate(-A.def.turretX, 0);
      ctx.drawImage(this.armorRing, -R, -R, R * 2, R * 2);
    }
    ctx.globalAlpha = 1;
  }

  // ---------------------------------------------------------- camada 45: HUD
  renderHud(ctx) {
    const m = this.m, e = this.e, cam = e.camera, z = cam.zoom, hw = cam.viewW * 0.5, hh = cam.viewH * 0.5;
    const ps = e.pixelScale;
    ctx.setTransform(ps, 0, 0, ps, 0, 0);
    for (const t of m.vehicles) {
      if (!t.alive) continue;
      const sx = (t.x - cam.x - cam.ox) * z + hw, sy = (t.y - cam.y - cam.oy) * z + hh - t.halfL * z * 0.75 - 18;
      if (sx < -80 || sx > cam.viewW + 80 || sy < -40 || sy > cam.viewH + 40) continue;
      const own = t.faction === m.player;
      ctx.globalAlpha = 1;
      if (z < 0.5) { ctx.drawImage(this.plates.get(t.key)[t.selected ? 0 : own ? 1 : 2], sx - 10, sy - 10, 20, 20); continue; }
      const h = this._hudFor(t, own);
      ctx.drawImage(h, sx - 36, sy - 15, h.width / HUD_S, h.height / HUD_S);
    }
    // avisos de impacto subindo e sumindo
    for (const p of this.popups) {
      if (!p.alive) continue;
      p.t = m.time - p.t0;
      if (p.t > 1.8) { p.alive = false; continue; }
      if (p.src) { p.x = p.src.x; p.y = p.src.y; }
      const k = easeOutCubic(Math.min(1, p.t / 0.35));
      const sx = (p.x - cam.x - cam.ox) * z + hw, sy = (p.y - cam.y - cam.oy) * z + hh - 30 - 28 * k - p.dy;
      const w = p.spr.width / HUD_S, h = p.spr.height / HUD_S, sc = 0.7 + 0.3 * k + (p.t < 0.12 ? 0.25 * (1 - p.t / 0.12) : 0);
      ctx.globalAlpha = p.t < 1.3 ? 1 : 1 - (p.t - 1.3) / 0.5;
      ctx.drawImage(p.spr, sx - (w * sc) / 2, sy - (h * sc) / 2, w * sc, h * sc);
    }
    ctx.globalAlpha = 1;
  }

  popup(kind, t) {
    let p = this.popups.find((q) => !q.alive);
    if (!p) p = this.popups.reduce((a, b) => (a.t0 < b.t0 ? a : b));
    let dy = 0;
    for (const q of this.popups) if (q.alive && q.src === t && this.m.time - q.t0 < 0.6) dy += 22;
    p.alive = true; p.spr = this.labels[kind]; p.src = t; p.x = t.x; p.y = t.y; p.t0 = this.m.time; p.t = 0; p.dy = dy;
  }

  _hudFor(t, own) {
    const hp = Math.max(0, Math.ceil((t.hp / t.def.hp) * 40));
    const key = ((t.selected ? 2 : own ? 1 : 0) * 64 + hp) * 4 + (t.engineDamaged ? 2 : 0) + (t.reverse && !t.arrived ? 1 : 0);
    let h = this.hudCache.get(t);
    if (h && h.key === key) return h.c;
    const W = 34 + 44 + 46, H = 30;
    if (!h) { h = { c: makeCanvas(W * HUD_S, H * HUD_S), key: -1 }; this.hudCache.set(t, h); }
    h.key = key;
    const g = h.c.getContext('2d');
    g.setTransform(HUD_S, 0, 0, HUD_S, 0, 0);
    g.clearRect(0, 0, W, H);
    g.drawImage(this.plates.get(t.key)[t.selected ? 0 : own ? 1 : 2], 0, 1, 28, 28);
    // barra de blindagem segmentada (4 blocos)
    const bx = 32, by = 9, bw = 42, f = t.hp / t.def.hp;
    g.fillStyle = 'rgba(0,0,0,0.72)'; g.fillRect(bx - 1, by - 1, bw + 2, 9);
    g.fillStyle = f > 0.6 ? '#8fd26a' : f > 0.3 ? '#e0c24a' : '#e2553c';
    g.fillRect(bx, by, bw * f, 7);
    g.fillStyle = 'rgba(0,0,0,0.6)';
    for (let i = 1; i < 4; i++) g.fillRect(bx + (bw * i) / 4 - 0.5, by, 1, 7);
    g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(bx, by, bw * f, 2);
    let ix = bx + bw + 4;
    if (t.engineDamaged) { g.drawImage(this.iconEngine, ix, 4, 20, 20); ix += 22; }
    if (t.reverse && !t.arrived) g.drawImage(this.iconReverse, ix, 4, 20, 20);
    return h.c;
  }
}

