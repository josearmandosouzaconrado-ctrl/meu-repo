/*
 * units/air.js — apoio aéreo aproximado: uma parelha de caças-bombardeiros
 * (P-47 Thunderbolt para os Aliados, Fw 190 F-8 para o Eixo) entra pela borda
 * da própria facção, mergulha sobre o alvo tocado, metralha um corredor de
 * ~30 m à frente (só acerta inimigos: o piloto escolhe o alvo) e solta as
 * bombas no ponto marcado (estas ferem qualquer um — cuidado com os seus),
 * depois sobe e sai pelo outro lado.
 *
 * Tudo em pool fixo (4 aviões, 6 bombas): nada é alocado no loop. Sombra
 * projetada coerente com a luz (SUN) e deslocada pela altitude; o motor radial
 * é uma voz de motor ao vivo (audio.engine) com efeito Doppler aproximado.
 */
import { SUN, clamp, TAU } from '../engine.js';
import { COVER_HIT, COVER_SUPP } from './types.js';
import { buildAirArt } from './air-sprites.js';

export const PLANES = {
  p47: { name: 'P-47 Thunderbolt', speed: 560, gun: 'm2', guns: 8, strafeDmg: 34, bombs: 2, bombR: 62, bombDmg: 160, bombVeh: 260, engine: 3 },
  fw190: { name: 'Fw 190 F-8', speed: 590, gun: 'mg151', guns: 4, strafeDmg: 38, bombs: 1, bombR: 74, bombDmg: 190, bombVeh: 300, engine: 4 },
};

const PATH = 1500;          // distância do ponto de entrada até o alvo (cada lado)
const STRAFE_FROM = 360;    // começa a metralhar a esta distância do alvo
const STRAFE_TO = 40;
const LEAD = 150;           // os tiros caem à frente do avião (convergência)
const RELEASE = 210;        // solta as bombas antes do alvo (trajetória com inércia)
const MAX_PLANES = 4;
const MAX_BOMBS = 6;
let IDS = 9000;

export class AirSupport {
  constructor(mgr) {
    this.m = mgr;
    this.art = buildAirArt();
    this.planes = Array.from({ length: MAX_PLANES }, () => ({
      alive: false, id: IDS++, key: 'p47', P: null, f: 0, x: 0, y: 0, a: 0, ux: 1, uy: 0, s: 0, tx: 0, ty: 0, h: 260,
      side: 0, fireT: 0, dropped: 0, shots: 0, prop: 0, bank: 0,
    }));
    this.bombs = Array.from({ length: MAX_BOMBS }, () => ({ alive: false, x0: 0, y0: 0, x1: 0, y1: 0, t: 0, dur: 1, h0: 0, a: 0, P: null, f: 0 }));
  }

  busy(f) { return this.planes.some((p) => p.alive && p.f === f); }

  /** Pede a passagem: líder + ala, vindos da direção (ex, ey) da facção. */
  strike(f, key, tx, ty, ex, ey) {
    const free = this.planes.filter((p) => !p.alive);
    if (free.length < 2) return false;
    let a = Math.atan2(ty - ey, tx - ex);
    if (!isFinite(a) || Math.hypot(ty - ey, tx - ex) < 1) a = f ? Math.PI / 2 : -Math.PI / 2;
    const ux = Math.cos(a), uy = Math.sin(a), P = PLANES[key];
    [[0, 0], [1, 1]].forEach(([wing, k]) => {
      const p = free[k];
      const lat = wing ? 64 : 0, back = wing ? 150 : 0;
      p.alive = true; p.key = key; p.P = P; p.f = f; p.a = a; p.ux = ux; p.uy = uy;
      p.side = lat;
      p.tx = tx - uy * lat; p.ty = ty + ux * lat;
      p.s = -PATH - back;  // distância até o alvo (negativa = antes)
      p.fireT = Math.random() * 0.05; p.dropped = 0; p.shots = 0; p.prop = Math.random() * TAU; p.bank = 0;
      p.wing = !!wing;
      this._place(p);
    });
    this.m.audio?.radio('ability', tx, ty, f);
    return true;
  }

  _place(p) {
    p.x = p.tx + p.ux * p.s; p.y = p.ty + p.uy * p.s;
    // altitude: chega alto, mergulha até ~90 sobre o alvo, sobe ao sair
    const s = p.s;
    p.h = s < -700 ? 300 : s < 0 ? 300 - (700 + s) / 700 * 210 : 90 + Math.min(1, s / 600) * 260;
    p.bank = s > 120 ? Math.min(0.5, (s - 120) / 500) * (p.wing ? 1 : -1) : 0;
  }

  update(dt) {
    const m = this.m;
    for (const p of this.planes) {
      if (!p.alive) continue;
      p.s += p.P.speed * dt;
      p.prop += dt * 60;
      this._place(p);
      // metralhar: rajadas no corredor à frente do avião
      const d = -p.s;
      if (d < STRAFE_FROM && d > STRAFE_TO) {
        p.fireT -= dt;
        while (p.fireT <= 0) {
          p.fireT += p.P.gun === 'm2' ? 0.045 : 0.055;
          this._shoot(p);
        }
      }
      // bombas: soltas antes do alvo, caem com a inércia do avião
      if (p.dropped < p.P.bombs && d < RELEASE - p.dropped * 34) {
        const b = this.bombs.find((k) => !k.alive);
        if (b) {
          b.alive = true; b.P = p.P; b.f = p.f;
          b.x0 = p.x; b.y0 = p.y;
          b.x1 = p.tx + p.ux * (p.dropped * 40 - 10); b.y1 = p.ty + p.uy * (p.dropped * 40 - 10);
          b.t = 0; b.dur = 0.95; b.h0 = p.h; b.a = p.a;
        }
        p.dropped++;
        if (p.dropped === 1) m.audio?.whistle(p.tx, p.ty);
      }
      if (p.s > PATH + 300) { p.alive = false; m.audio?.engineStop(p.id); }
    }
    for (const b of this.bombs) {
      if (!b.alive || (b.t += dt) < b.dur) continue;
      b.alive = false;
      this._boom(b);
    }
  }

  _shoot(p) {
    const m = this.m;
    const lat = (Math.random() < 0.5 ? -1 : 1) * (6 + Math.random() * 10), fwd = (Math.random() - 0.5) * 30;
    const x = p.x + p.ux * (LEAD + fwd) - p.uy * lat, y = p.y + p.uy * (LEAD + fwd) + p.ux * lat;
    p.shots++;
    m.fx.impact(x, y, false, m.map.coverAt(x, y));
    if (p.shots % 3 === 0) m.fx.tracer(p.x + p.ux * 20, p.y + p.uy * 20, x, y, p.f);
    if (p.shots % 2 === 0) m.audio?.shot(p.P.gun, p.x, p.y, p, m.time);
    // projéteis pesados: dano em quem estiver muito perto; supressão num raio maior
    m._scan(x, y, 30, (t) => {
      if (t.faction === p.f) return false;
      const dd = Math.hypot(t.x - x, t.y - y);
      if (dd < 10) t.damage(p.P.strafeDmg * COVER_HIT[t.cover] * (0.7 + Math.random() * 0.6));
      t.squad.addSupp(0.05 * COVER_SUPP[t.cover]);
      return false;
    });
    for (const v of m.vehicles) {
      if (!v.alive || v.faction === p.f || !v.contains(x, y, 4)) continue;
      v.damage(p.P.gun === 'm2' ? 4 : 6); // calibre .50 / 20 mm no teto fino do casco
      m.fx.armorSpark(x, y);
    }
  }

  _boom(b) {
    const m = this.m, P = b.P;
    m.fx.explode(b.x1, b.y1, P.bombR, P.bombDmg, 1.0, null, true);
    m.fx.explode(b.x1 + Math.cos(b.a) * 18, b.y1 + Math.sin(b.a) * 18, P.bombR * 0.55, 0, 0.3, null, false);
    for (const v of m.vehicles) {
      if (!v.alive) continue;
      const dd = Math.hypot(v.x - b.x1, v.y - b.y1) - v.halfL * 0.5;
      if (dd > P.bombR) continue;
      v.damage(P.bombVeh * clamp(1 - dd / P.bombR, 0.15, 1));
      if (v.alive) m.tankView.popup('pen', v);
    }
    m.bus.emit('air:bomb', { x: b.x1, y: b.y1, faction: b.f });
  }

  /** Voz do motor (chamada a ~10 Hz por UnitManager.frame). */
  sound(a, listener) {
    for (const p of this.planes) {
      if (!p.alive) continue;
      // Doppler aproximado: aproximando-se da câmera → mais agudo
      const dx = listener.x - p.x, dy = listener.y - p.y, L = Math.hypot(dx, dy) || 1;
      const closing = (dx * p.ux + dy * p.uy) / L;
      const dive = p.s < 0 && p.s > -700 ? 0.25 : 0;
      a.engine(p.id, p.x, p.y, clamp(0.55 + closing * 0.25 + dive, 0, 1), 1, p.P.engine);
    }
  }

  clear() {
    for (const p of this.planes) if (p.alive) { p.alive = false; this.m.audio?.engineStop(p.id); }
    for (const b of this.bombs) b.alive = false;
  }

  // ------------------------------------------------------------ desenho
  /** Sombras no chão (camada de baixo): deslocadas pela luz e pela altitude. */
  renderShadows(ctx) {
    const e = this.m.e, v = e.camera.viewRect(220, this._v || (this._v = { x0: 0, y0: 0, x1: 0, y1: 0 }));
    for (const p of this.planes) {
      if (!p.alive) continue;
      const sx = p.x + SUN.x * p.h * 1.1, sy = p.y + SUN.y * p.h * 1.1;
      if (sx < v.x0 || sx > v.x1 || sy < v.y0 || sy > v.y1) continue;
      const S = this.art[p.key].shadow;
      e.worldTransform(ctx);
      ctx.translate(sx, sy); ctx.rotate(p.a); ctx.scale(1, Math.cos(p.bank));
      ctx.globalAlpha = clamp(0.5 - p.h / 1400, 0.18, 0.42);
      ctx.drawImage(S.canvas, -S.W / 2, -S.H / 2, S.W, S.H);
    }
    for (const b of this.bombs) {
      if (!b.alive) continue;
      const t = b.t / b.dur, x = b.x0 + (b.x1 - b.x0) * t, y = b.y0 + (b.y1 - b.y0) * t, h = b.h0 * (1 - t * t);
      e.worldTransform(ctx);
      ctx.globalAlpha = 0.35;
      ctx.translate(x + SUN.x * h, y + SUN.y * h); ctx.rotate(b.a);
      ctx.drawImage(this.art.bomb, -9, -4, 18, 8);
    }
    ctx.globalAlpha = 1;
  }

  /** Aviões e bombas (acima da fumaça): maiores quanto mais alto (perto da câmera). */
  render(ctx) {
    const e = this.m.e, v = e.camera.viewRect(240, this._v2 || (this._v2 = { x0: 0, y0: 0, x1: 0, y1: 0 }));
    for (const b of this.bombs) {
      if (!b.alive) continue;
      const t = b.t / b.dur, x = b.x0 + (b.x1 - b.x0) * t, y = b.y0 + (b.y1 - b.y0) * t;
      e.worldTransform(ctx);
      ctx.translate(x, y); ctx.rotate(b.a + t * 0.5);
      const k = 1 + (1 - t) * 0.4;
      ctx.drawImage(this.art.bomb, -12 * k, -5 * k, 24 * k, 10 * k);
    }
    for (const p of this.planes) {
      if (!p.alive || p.x < v.x0 || p.x > v.x1 || p.y < v.y0 || p.y > v.y1) continue;
      const A = this.art[p.key], B = A.body, sc = 1 + p.h / 900;
      e.worldTransform(ctx);
      ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.scale(sc, sc * Math.cos(p.bank));
      ctx.drawImage(B.canvas, -B.W / 2, -B.H / 2, B.W, B.H);
      // disco da hélice girando
      ctx.translate(B.nose + 1, 0); ctx.rotate(p.prop); ctx.scale(0.35, 1);
      const R = (p.key === 'p47' ? 19 : 16);
      ctx.drawImage(A.prop, -R, -R, R * 2, R * 2);
      // clarões das armas nas asas durante o rasante
      const d = -p.s;
      if (d < STRAFE_FROM && d > STRAFE_TO && (p.shots & 1)) {
        e.worldTransform(ctx);
        ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.scale(sc, sc);
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(255,200,110,0.85)';
        for (const s of [-1, 1]) {
          ctx.beginPath(); ctx.ellipse(18, s * 30, 9, 2.6, 0, 0, TAU); ctx.fill();
        }
        ctx.globalCompositeOperation = 'source-over';
      }
    }
  }
}
