/*
 * units/draw.js — renderização da infantaria (separada da simulação).
 *  • camada 8  (sob as unidades): brilho de seleção, rotas/destinos com a cor
 *    da cobertura, sombras projetadas (direção única do sol) e corpos;
 *  • camada 10 (unidades): sprites pré-renderizados com rotação, quadros de
 *    caminhada, transição deitado/em pé, recuo da arma e clarão do cano;
 *  • camada 45 (HUD em px de tela): emblema, integrantes, barra de supressão,
 *    ícones Suprimido (amarelo) / Imobilizado (vermelho), progresso do tripé.
 * Só desenha o que está dentro da câmera.
 */
import { SUN, TAU, clamp, makeCanvas } from '../engine.js';
import { STATUS, MG_SETUP } from './types.js';
import { SPRITE_WORLD, UNIT_SCALE, WALK_FRAMES, makeEmblem } from './sprites.js';

const COVER_COL = ['#e8483a', '#f4c430', '#3fd46a'];
const SIZE = SPRITE_WORLD * UNIT_SCALE;
const HUD_S = 2; // resolução das placas do HUD (px de dispositivo por px CSS)
const HALF = SIZE / 2;

function hudSprite(w, h, draw) {
  const S = 2, c = makeCanvas(w * S, h * S), g = c.getContext('2d');
  g.scale(S, S);
  draw(g);
  return c;
}

function shield(g, x, y, s, col) {
  g.beginPath();
  g.moveTo(x, y - 6 * s); g.lineTo(x + 5 * s, y - 4 * s); g.lineTo(x + 5 * s, y + 1 * s);
  g.quadraticCurveTo(x + 5 * s, y + 5 * s, x, y + 7 * s);
  g.quadraticCurveTo(x - 5 * s, y + 5 * s, x - 5 * s, y + 1 * s);
  g.lineTo(x - 5 * s, y - 4 * s); g.closePath();
  g.fillStyle = 'rgba(0,0,0,0.7)'; g.fill();
  g.save(); g.translate(x, y); g.scale(0.78, 0.78); g.translate(-x, -y);
  g.fillStyle = col; g.fill(); g.restore();
}

export class UnitRenderer {
  constructor(mgr) {
    this.m = mgr;
    this.e = mgr.e;
    this._v = { x0: 0, y0: 0, x1: 0, y1: 0 };
    this.flashes = new Array(96).fill(null);
    this.nf = 0;
    this.hudCache = new WeakMap();
    this._buildHud();
  }

  _buildHud() {
    this.coverPip = COVER_COL.map((col) => hudSprite(12, 16, (g) => shield(g, 6, 8, 1, col)));
    this.destPip = COVER_COL.map((col) => hudSprite(16, 16, (g) => {
      const gr = g.createRadialGradient(8, 8, 0, 8, 8, 8);
      gr.addColorStop(0, col); gr.addColorStop(0.35, col); gr.addColorStop(0.45, 'rgba(0,0,0,0.6)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.25)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 16, 16);
    }));
    // Suprimido: placa amarela com setas para baixo; Imobilizado: placa vermelha com soldado deitado
    this.iconSupp = hudSprite(22, 22, (g) => {
      g.beginPath(); g.moveTo(11, 1); g.lineTo(21, 11); g.lineTo(11, 21); g.lineTo(1, 11); g.closePath();
      g.fillStyle = 'rgba(0,0,0,0.7)'; g.fill();
      g.beginPath(); g.moveTo(11, 3); g.lineTo(19, 11); g.lineTo(11, 19); g.lineTo(3, 11); g.closePath();
      g.fillStyle = '#f4c430'; g.fill();
      g.strokeStyle = '#2a2008'; g.lineWidth = 2; g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(7.5, 7.5); g.lineTo(11, 10.5); g.lineTo(14.5, 7.5); g.moveTo(7.5, 11.5); g.lineTo(11, 14.5); g.lineTo(14.5, 11.5); g.stroke();
    });
    this.iconPin = hudSprite(22, 22, (g) => {
      g.beginPath(); g.moveTo(11, 1); g.lineTo(21, 11); g.lineTo(11, 21); g.lineTo(1, 11); g.closePath();
      g.fillStyle = 'rgba(0,0,0,0.75)'; g.fill();
      g.beginPath(); g.moveTo(11, 3); g.lineTo(19, 11); g.lineTo(11, 19); g.lineTo(3, 11); g.closePath();
      g.fillStyle = '#e8483a'; g.fill();
      g.fillStyle = '#2a0a06';
      g.beginPath(); g.arc(15, 11.2, 1.7, 0, TAU); g.fill();
      g.fillRect(6, 10.4, 7.5, 2.2);
      g.fillRect(5.5, 13.2, 11, 1.2);
    });
    // placas de emblema por tipo de esquadrão: [selecionado, próprio, inimigo]
    this.plates = new Map();
    for (const key of Object.keys(this.m.defs)) {
      const d = this.m.defs[key];
      const em = makeEmblem(d.icon, d.faction, 64);
      this.plates.set(key, ['#d8ff8a', '#8fbf5a', '#f0583e'].map((col, k) => hudSprite(30, 30, (g) => {
        if (k === 0) { const gr = g.createRadialGradient(15, 15, 10, 15, 15, 15); gr.addColorStop(0, 'rgba(216,255,138,0.6)'); gr.addColorStop(1, 'rgba(216,255,138,0)'); g.fillStyle = gr; g.fillRect(0, 0, 30, 30); }
        g.beginPath(); g.arc(15, 15, 12.6, 0, TAU); g.fillStyle = col; g.fill();
        g.drawImage(em, 3.5, 3.5, 23, 23);
      })));
    }
  }

  _xf() {
    const e = this.e, cam = e.camera, ps = e.pixelScale, s = ps * cam.zoom;
    this.s = s;
    this.ox = e.width * 0.5 * ps - (cam.x + cam.ox) * s;
    this.oy = e.height * 0.5 * ps - (cam.y + cam.oy) * s;
    const px = SIZE * s;
    this.mip = px > 72 ? 0 : px > 38 ? 1 : 2;
    return cam.viewRect(30, this._v);
  }

  _visible(x, y, v) { return x > v.x0 && x < v.x1 && y > v.y0 && y < v.y1; }

  _rot(ctx, x, y, a) {
    const s = this.s, c = Math.cos(a) * s, n = Math.sin(a) * s;
    ctx.setTransform(c, n, -n, c, this.ox + x * s, this.oy + y * s);
  }

  _standImg(sol, A) {
    if (sol.throwT > 0) return A.walk[1];
    if (sol.moving && sol.aimT <= 0) return A.walk[Math.floor(sol.phase * WALK_FRAMES) % WALK_FRAMES];
    return A.stand;
  }

  _lyingImg(sol, A) {
    return sol.kit === 'mg' && sol.role === 'gunner' && sol.squad.mg && sol.squad.mg.state !== 'packed' && A.deployed ? A.deployed : A.prone;
  }

  // ------------------------------------------------- camada 8: sob as unidades
  renderUnder(ctx) {
    const m = this.m, v = this._xf(), s = this.s, atlas = m.atlas, fxs = m.fxSpr, time = m.time;
    ctx.setTransform(s, 0, 0, s, this.ox, this.oy);

    // brilho de seleção (aliado) e marcação do alvo de ataque (inimigo)
    const pulse = 0.75 + 0.25 * Math.sin(time * 5);
    for (const sq of m.squads) {
      if (!sq.alive) continue;
      let spr = null;
      if (sq.selected) spr = fxs.sel[0];
      else if (m.isAttackTarget(sq)) spr = fxs.sel[1];
      if (!spr) continue;
      ctx.globalAlpha = pulse * 0.7;
      for (const sol of sq.members) {
        if (!sol.alive || !this._visible(sol.x, sol.y, v)) continue;
        ctx.drawImage(spr, sol.x - 12, sol.y - 12, 24, 24);
      }
    }
    ctx.globalAlpha = 1;

    // rotas e destinos (cor = cobertura da posição) dos esquadrões selecionados
    ctx.beginPath();
    let any = false;
    for (const sq of m.selected) {
      if (sq.isVehicle) continue;
      for (const sol of sq.members) {
        if (!sol.alive || sol.arrived) continue;
        ctx.moveTo(sol.x, sol.y);
        if (sol.path) for (let i = sol.pi; i < sol.path.length; i++) ctx.lineTo(sol.path[i].x, sol.path[i].y);
        else ctx.lineTo(sol.gx, sol.gy);
        any = true;
      }
    }
    if (any) {
      ctx.strokeStyle = 'rgba(236,228,200,0.32)';
      ctx.lineWidth = 1.1 / m.e.camera.zoom;
      ctx.setLineDash([4 / m.e.camera.zoom, 4 / m.e.camera.zoom]);
      ctx.stroke();
      ctx.setLineDash([]);
      for (const sq of m.selected) {
        if (sq.isVehicle) continue;
        for (const sol of sq.members) {
          if (!sol.alive || sol.arrived) continue;
          const r = 9 + Math.sin(time * 8 + sol.id) * 0.8;
          ctx.drawImage(this.destPip[sol.slotV > 2 ? 2 : sol.slotV], sol.gx - r, sol.gy - r, r * 2, r * 2);
        }
      }
    }

    // sombras projetadas (silhueta desfocada deslocada na direção do sol)
    ctx.globalAlpha = 0.5;
    for (const sol of m.soldiers) {
      if (sol.stamped || !this._visible(sol.x, sol.y, v)) continue;
      const A = atlas[sol.faction][sol.kit];
      let img, h;
      if (!sol.alive) { img = A.dead; h = 2; }
      else if (sol.prone > 0.5) { img = this._lyingImg(sol, A); h = 3.5; }
      else { img = this._standImg(sol, A); h = 11; }
      this._rot(ctx, sol.x + SUN.x * h * 0.62 * UNIT_SCALE, sol.y + SUN.y * h * 0.62 * UNIT_SCALE, sol.a);
      ctx.drawImage(img.shadow, -HALF, -HALF, SIZE, SIZE);
    }
    ctx.globalAlpha = 1;

    // corpos (caem e depois são carimbados no chão pelo gerenciador)
    for (const sol of m.soldiers) {
      if (sol.alive || sol.stamped || !this._visible(sol.x, sol.y, v)) continue;
      const A = atlas[sol.faction][sol.kit], k = clamp(sol.deadT / 0.35, 0, 1);
      this._rot(ctx, sol.x, sol.y, sol.a);
      if (k < 1) {
        ctx.globalAlpha = 1 - k;
        ctx.drawImage(A.stand.l[this.mip], -HALF, -HALF, SIZE, SIZE);
      }
      ctx.globalAlpha = k;
      ctx.drawImage(A.dead.l[this.mip], -HALF, -HALF, SIZE, SIZE);
    }
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------ camada 10: soldados
  renderUnits(ctx) {
    const m = this.m, v = this._xf(), atlas = m.atlas, mip = this.mip;
    this.nf = 0;
    for (const sol of m.soldiers) {
      if (!sol.alive || !this._visible(sol.x, sol.y, v)) continue;
      const A = atlas[sol.faction][sol.kit];
      const c = Math.cos(sol.a), s = Math.sin(sol.a), rec = sol.recoil * (sol.weapon && sol.weapon.kind === 'rocket' ? 2.6 : 1.5);
      // passo: leve balanço lateral do corpo ao caminhar
      const bob = sol.moving ? Math.sin(sol.phase * TAU * 2) * 0.5 : 0;
      const x = sol.x - c * rec - s * bob, y = sol.y - s * rec + c * bob;
      this._rot(ctx, x, y, sol.a);
      const p = sol.prone;
      if (p < 1) {
        ctx.globalAlpha = 1 - p;
        ctx.drawImage(this._standImg(sol, A).l[mip], -HALF, -HALF, SIZE, SIZE);
      }
      if (p > 0) {
        ctx.globalAlpha = p;
        ctx.drawImage(this._lyingImg(sol, A).l[mip], -HALF, -HALF, SIZE, SIZE);
      }
      if (sol.flash > 0 && this.nf < this.flashes.length) this.flashes[this.nf++] = sol;
    }
    ctx.globalAlpha = 1;

    // clarões do cano em lote aditivo (+ luz no chão)
    if (this.nf) {
      const fxs = m.fxSpr;
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < this.nf; i++) {
        const sol = this.flashes[i];
        this.flashes[i] = null;
        const mz = m.muzzleLocal(sol), w = sol.weapon;
        this._rot(ctx, sol.x, sol.y, sol.a);
        const big = w.mg ? 1.25 : w.kind === 'rocket' ? 1.6 : 1;
        ctx.globalAlpha = 0.55;
        ctx.drawImage(fxs.glow, mz[0] - 9 * big, mz[1] - 9 * big, 18 * big, 18 * big);
        ctx.globalAlpha = 1;
        const L = (7 + sol.flashRot * 3) * big, H = (4.5 + sol.flashRot * 2) * big;
        ctx.drawImage(w.mg ? fxs.flashMg : fxs.flash, mz[0] - L * 0.35, mz[1] - H / 2, L, H);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  // ----------------------------------------------- camada 45: HUD dos esquadrões
  renderHud(ctx) {
    const m = this.m, e = this.e, cam = e.camera, ps = e.pixelScale, z = cam.zoom;
    const hw = cam.viewW * 0.5, hh = cam.viewH * 0.5, time = m.time;
    ctx.setTransform(ps, 0, 0, ps, 0, 0);
    const small = z < 0.5;
    for (const sq of m.squads) {
      if (!sq.alive) continue;
      const sx = (sq.cx - cam.x - cam.ox) * z + hw, sy = (sq.top - cam.y - cam.oy) * z + hh - 16 - 6 * z;
      if (sx < -60 || sx > cam.viewW + 60 || sy < -40 || sy > cam.viewH + 40) continue;
      const own = sq.faction === m.player;
      if (small) {
        const P = 20;
        ctx.globalAlpha = 1;
        ctx.drawImage(this.plates.get(sq.key)[sq.selected ? 0 : own ? 1 : 2], sx - P / 2, sy - P / 2, P, P);
        this._status(ctx, sq, sx + 12, sy, time, 16);
        continue;
      }
      // placa pré-renderizada: só é redesenhada quando saúde/supressão/estado mudam
      const hud = this._hudFor(sq, own);
      ctx.globalAlpha = 1;
      ctx.drawImage(hud, sx - 34, sy - 15, hud.width / HUD_S, hud.height / HUD_S);
      if (sq.status !== STATUS.NORMAL && sq.statusT < 0.25) this._status(ctx, sq, sx - 34 + sq.members.length * 8 + 46, sy, time, 22);

      // tripé: anel de progresso montando/desmontando
      const mg = sq.mg;
      if (mg && (mg.state === 'setup' || mg.state === 'teardown')) {
        const k = mg.state === 'setup' ? mg.t / MG_SETUP : 1 - mg.t / MG_SETUP;
        const cx = sx - 20, cy = sy;  // centro do emblema
        ctx.globalAlpha = 1;
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(0,0,0,0.7)';
        ctx.beginPath(); ctx.arc(cx, cy, 16, 0, TAU); ctx.stroke();
        ctx.strokeStyle = mg.state === 'setup' ? '#ffe08a' : '#c9b98a';
        ctx.beginPath(); ctx.arc(cx, cy, 16, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(k, 0, 1)); ctx.stroke();
        ctx.font = '700 10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#f5ecd0';
        ctx.fillText(mg.state === 'setup' ? 'MONTANDO' : 'DESMONTANDO', cx, cy - 22);
        ctx.textAlign = 'start';
      }
    }

    // indicador de cobertura de cada soldado dos esquadrões selecionados
    if (z > 0.55) {
      ctx.globalAlpha = 0.95;
      for (const sq of m.selected) {
        if (sq.isVehicle) continue;
        for (const sol of sq.members) {
          if (!sol.alive || !sol.arrived) continue;
          const px = (sol.x - cam.x - cam.ox) * z + hw, py = (sol.y - cam.y - cam.oy) * z + hh;
          ctx.drawImage(this.coverPip[sol.cover], px + 4 * z, py - 9 - 8 * z, 9, 12);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  /**
   * Prévia de posicionamento: "fantasmas" dos soldados nas posições de cobertura
   * escolhidas, com a cor da cobertura (verde/amarelo/vermelho) sob cada um, e
   * dos blindados na orientação final (de ré: frente voltada para trás).
   */
  renderGhosts(ctx, slots, alpha, time) {
    if (!slots || !slots.length) return;
    for (const g of slots) if (g.tank) this.m.tankView.ghost(ctx, g, alpha);
    this._xf();
    const s = this.s, atlas = this.m.atlas;
    ctx.setTransform(s, 0, 0, s, this.ox, this.oy);
    for (const g of slots) {
      if (g.tank) continue;
      const r = 12 + Math.sin(time * 7 + g.x) * 0.8;
      ctx.globalAlpha = alpha * 0.8;
      ctx.drawImage(this.destPip[g.v > 2 ? 2 : g.v], g.x - r, g.y - r, r * 2, r * 2);
    }
    for (const g of slots) {
      if (g.tank) continue;
      this._rot(ctx, g.x, g.y, g.a);
      ctx.globalAlpha = alpha * 0.7;
      ctx.drawImage(atlas[g.faction][g.kit].stand.l[this.mip], -HALF, -HALF, SIZE, SIZE);
    }
    // escudo com a cor da cobertura acima de cada posição (tamanho fixo na tela)
    const e = this.e, ps = e.pixelScale;
    ctx.setTransform(ps, 0, 0, ps, 0, 0);
    ctx.globalAlpha = alpha;
    const cam = e.camera, z = cam.zoom, hw = cam.viewW / 2, hh = cam.viewH / 2;
    for (const g of slots) {
      if (g.tank) continue;
      const sx = (g.x - cam.x - cam.ox) * z + hw, sy = (g.y - cam.y - cam.oy) * z + hh;
      ctx.drawImage(this.coverPip[g.v > 2 ? 2 : g.v], sx - 6, sy - 16 - 10 * z, 12, 16);
    }
    ctx.globalAlpha = 1;
  }

  /**
   * Placa do esquadrão (emblema, saúde de cada integrante, barra de supressão,
   * ícone de estado) num canvas próprio. A chave numérica evita alocação.
   */
  _hudFor(sq, own) {
    const n = sq.members.length;
    let key = sq.status * 3 + (sq.selected ? 2 : own ? 1 : 0);
    key = key * 41 + Math.round(sq.hudSupp * 40);
    for (const sol of sq.members) key = key * 12 + (sol.alive ? 1 + Math.ceil(sol.hp / 10) : 0);
    let h = this.hudCache.get(sq);
    if (h && h.key === key) return h.c;
    const W = 34 + n * 8 + 26, H = 30;
    if (!h) { h = { c: makeCanvas(W * HUD_S, H * HUD_S), key: -1 }; this.hudCache.set(sq, h); }
    h.key = key;
    const g = h.c.getContext('2d');
    g.setTransform(HUD_S, 0, 0, HUD_S, 0, 0);
    g.clearRect(0, 0, W, H);
    g.drawImage(this.plates.get(sq.key)[sq.selected ? 0 : own ? 1 : 2], 0, 1, 28, 28);
    const bx = 34, by = 7, bw = 6, gap = 2;
    for (let i = 0; i < n; i++) {
      const sol = sq.members[i];
      g.fillStyle = 'rgba(0,0,0,0.7)';
      g.fillRect(bx + i * (bw + gap) - 1, by - 1, bw + 2, 7);
      if (!sol.alive) continue;
      const hp = sol.hp / 100;
      g.fillStyle = hp > 0.6 ? '#8fd26a' : hp > 0.3 ? '#e0c24a' : '#e2553c';
      g.fillRect(bx + i * (bw + gap), by + 5 * (1 - hp), bw, 5 * hp);
    }
    const BW = n * (bw + gap) - gap, sup = sq.hudSupp;
    g.fillStyle = 'rgba(0,0,0,0.7)';
    g.fillRect(bx - 1, by + 8, BW + 2, 6);
    if (sup > 0.01) {
      g.fillStyle = sq.status === STATUS.PINNED ? '#ff4a32' : sq.status === STATUS.SUPPRESSED ? '#f4c430' : '#d9c58a';
      g.fillRect(bx, by + 9, BW * sup, 4);
    }
    if (sq.status !== STATUS.NORMAL) g.drawImage(sq.status === STATUS.PINNED ? this.iconPin : this.iconSupp, bx + BW + 3, 4, 22, 22);
    return h.c;
  }

  _status(ctx, sq, x, y, time, S) {
    if (sq.status === STATUS.NORMAL) return;
    const pinned = sq.status === STATUS.PINNED;
    const pop = Math.min(1, sq.statusT / 0.18);
    const s = S * (0.6 + 0.4 * pop) * (pinned ? 1 + 0.08 * Math.sin(time * 9) : 1);
    ctx.globalAlpha = 1;
    ctx.drawImage(pinned ? this.iconPin : this.iconSupp, x - s / 2, y - s / 2, s, s);
  }
}
