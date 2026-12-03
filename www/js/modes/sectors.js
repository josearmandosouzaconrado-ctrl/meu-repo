/*
 * modes/sectors.js — pontos de captura (setores) para a Escaramuça e para o
 * capítulo de Carentan. Cada setor tem um mastro com bandeira (procedural,
 * pré-renderizada), a sombra do mastro coerente com a luz, e um anel no chão
 * que se enche com a cor de quem está capturando.
 *
 * Captura (estilo CoH): esquadrões/blindados de uma só facção dentro do raio
 * empurram o progresso; os dois lados presentes = contestado (congela).
 * Imobilizados (pinned) e embarcados não capturam. Tirar o setor do dono
 * primeiro o neutraliza; depois o novo lado o conquista.
 * Avaliado a 4 Hz sobre a lista curta de esquadrões (nada O(n²)).
 */
import { makeCanvas, TAU, SUN, clamp } from '../engine.js';
import { FACTION } from '../units/types.js';
import { STATUS } from '../units/types.js';

const CAP_TIME = 11;   // s para conquistar com 1 esquadrão (mais esquadrões = mais rápido)
const COLORS = ['#8fcf5a', '#ff6a4a'];
const NEUTRAL = '#efe6c8';

function flagSprite(kind) {
  const W = 64, H = 40, c = makeCanvas(W * 2, H * 2), g = c.getContext('2d');
  g.scale(2, 2);
  if (kind === 0) {           // Aliados: verde-oliva com a estrela branca
    g.fillStyle = '#4f6a2e'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#efe6c8';
    g.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / 5, r = k % 2 ? 6 : 14;
      g.lineTo(W / 2 + Math.cos(a) * r, H / 2 + 1 + Math.sin(a) * r);
    }
    g.closePath(); g.fill();
  } else if (kind === 1) {    // Eixo: cinza-campanha com a cruz
    g.fillStyle = '#5b5f58'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#efe6c8'; g.fillRect(W / 2 - 12, H / 2 - 12, 24, 24);
    g.fillStyle = '#17181a';
    g.fillRect(W / 2 - 11, H / 2 - 3.5, 22, 7); g.fillRect(W / 2 - 3.5, H / 2 - 11, 7, 22);
  } else {                    // neutro: pano claro rasgado
    g.fillStyle = '#d9d0b4'; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(120,100,70,0.35)';
    for (let k = 0; k < 6; k++) g.fillRect(k * 11 + 3, 0, 3, H);
  }
  // dobras do tecido (luz/sombra verticais)
  for (let x = 0; x < W; x += 2) {
    g.fillStyle = `rgba(0,0,0,${0.12 + 0.12 * Math.sin(x * 0.35)})`;
    g.fillRect(x, 0, 2, H);
  }
  g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 1; g.strokeRect(0.5, 0.5, W - 1, H - 1);
  return { c, W, H };
}

export class Sectors {
  constructor(engine, units) {
    this.e = engine;
    this.units = units;
    this.list = [];
    this.flags = [flagSprite(0), flagSprite(1), flagSprite(2)];
    this.t = 0;
    this._v = { x0: 0, y0: 0, x1: 0, y1: 0 };
  }

  /** defs: [{ id, name, x, y, r?, owner? (−1 neutro, 0, 1), vp? }] */
  setup(defs) {
    this.list = defs.map((d) => ({
      id: d.id, name: d.name, x: d.x, y: d.y, r: d.r || 95, owner: d.owner ?? -1, vp: d.vp !== false,
      cap: d.owner === 0 ? -1 : d.owner === 1 ? 1 : 0, who: [0, 0], contested: false, wave: Math.random() * 10,
    }));
  }

  clear() { this.list = []; }

  owned(f) {
    let n = 0;
    for (const s of this.list) if (s.owner === f) n++;
    return n;
  }

  get(id) { return this.list.find((s) => s.id === id) || null; }

  update(dt) {
    if (!this.list.length) return;
    this.t += dt;
    for (const s of this.list) s.wave += dt;
    if ((this._acc = (this._acc || 0) + dt) < 0.25) return;
    const step = this._acc;
    this._acc = 0;
    const U = this.units;
    for (const s of this.list) {
      s.who[0] = s.who[1] = 0;
      const r2 = s.r * s.r;
      for (const q of U.squads) {
        if (!q.alive || q.boat || q.status === STATUS.PINNED) continue;
        if ((q.cx - s.x) ** 2 + (q.cy - s.y) ** 2 < r2) s.who[q.faction]++;
      }
      for (const v of U.vehicles) {
        if (v.alive && (v.x - s.x) ** 2 + (v.y - s.y) ** 2 < r2) s.who[v.faction]++;
      }
      const a = s.who[0], b = s.who[1];
      s.contested = a > 0 && b > 0;
      if (s.contested || (a === 0 && b === 0)) continue;
      const f = a > 0 ? 0 : 1, n = a || b, dir = f === 0 ? -1 : 1;
      const rate = (step / CAP_TIME) * Math.min(2.2, 0.7 + 0.3 * n + 0.3);
      const before = s.cap;
      s.cap = clamp(s.cap + dir * rate, -1, 1);
      // perdeu o dono ao cruzar o zero; conquistou ao chegar no extremo
      if (s.owner !== -1 && s.owner !== f && Math.sign(s.cap) !== Math.sign(before) && before !== 0) {
        const lost = s.owner;
        s.owner = -1;
        U.bus.emit('sector:lost', { sector: s, faction: lost });
      }
      if (s.owner !== f && Math.abs(s.cap) >= 1) {
        s.owner = f;
        U.bus.emit('sector:captured', { sector: s, faction: f });
        if (f === U.player) U.audio?.radio('select', s.x, s.y, f);
      }
    }
  }

  /** Mastro mais próximo do ponto (para a IA e o ponto de reunião). */
  nearest(x, y, pred = () => true) {
    let best = null, bd = Infinity;
    for (const s of this.list) {
      if (!pred(s)) continue;
      const d = (s.x - x) ** 2 + (s.y - y) ** 2;
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }

  // ------------------------------------------------------------ desenho
  /** Anéis no chão (camada baixa). */
  renderGround(ctx) {
    if (!this.list.length) return;
    const e = this.e, v = e.camera.viewRect(140, this._v), t = this.t;
    e.worldTransform(ctx);
    for (const s of this.list) {
      if (s.x + s.r < v.x0 || s.x - s.r > v.x1 || s.y + s.r < v.y0 || s.y - s.r > v.y1) continue;
      const col = s.owner >= 0 ? COLORS[s.owner] : NEUTRAL;
      ctx.globalAlpha = 0.11;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill();
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.setLineDash([14, 10]); ctx.lineDashOffset = -t * 6;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.stroke();
      ctx.lineWidth = 2; ctx.strokeStyle = col;
      ctx.stroke();
      ctx.setLineDash([]);
      // progresso da captura em curso (arco na cor de quem está tomando)
      const p = Math.abs(s.cap);
      if (p > 0.01 && p < 0.999) {
        const f = s.cap < 0 ? 0 : 1;
        ctx.globalAlpha = 0.95;
        ctx.lineWidth = 5; ctx.strokeStyle = COLORS[f];
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r - 4, -Math.PI / 2, -Math.PI / 2 + p * TAU); ctx.stroke();
      }
      if (s.contested) {
        ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t * 8);
        ctx.lineWidth = 3; ctx.strokeStyle = '#ffd66e';
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r + 5, 0, TAU); ctx.stroke();
      }
      // sombra do mastro (luz única de noroeste)
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 2.5; ctx.strokeStyle = '#000';
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x + SUN.x * 60, s.y + SUN.y * 60); ctx.stroke();
      ctx.fillStyle = '#000';
      ctx.globalAlpha = 0.22;
      ctx.fillRect(s.x + SUN.x * 60, s.y + SUN.y * 60 - 2, 26, 15);
    }
    ctx.globalAlpha = 1;
  }

  /** Mastros e bandeiras tremulando + nome do setor. */
  render(ctx) {
    if (!this.list.length) return;
    const e = this.e, v = e.camera.viewRect(140, this._v), z = e.camera.zoom;
    for (const s of this.list) {
      if (s.x + s.r < v.x0 || s.x - s.r > v.x1 || s.y + s.r < v.y0 || s.y - s.r > v.y1) continue;
      e.worldTransform(ctx);
      // mastro visto de cima com leve inclinação: base → topo (para cima na tela)
      const top = s.y - 46;
      ctx.lineCap = 'round';
      ctx.lineWidth = 3.2; ctx.strokeStyle = '#2a241a';
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x, top); ctx.stroke();
      ctx.lineWidth = 1.4; ctx.strokeStyle = '#b9a77a';
      ctx.beginPath(); ctx.moveTo(s.x - 0.6, s.y); ctx.lineTo(s.x - 0.6, top); ctx.stroke();
      ctx.fillStyle = '#d8c48a'; ctx.beginPath(); ctx.arc(s.x, top - 1, 2.6, 0, TAU); ctx.fill();
      // bandeira em fatias com onda (vento de oeste)
      const F = this.flags[s.owner >= 0 ? s.owner : 2], fw = 30, fh = 19, n = 8, sw = fw / n;
      for (let k = 0; k < n; k++) {
        const off = Math.sin(s.wave * 5 - k * 0.7) * (1 + k * 0.35);
        ctx.drawImage(F.c, (k * F.c.width) / n, 0, F.c.width / n + 1, F.c.height, s.x + 1 + k * sw, top + 1 + off, sw + 0.4, fh * (1 - k * 0.012));
      }
      // nome (tamanho constante na tela)
      if (z > 0.45) {
        const ps = e.pixelScale, p = e.camera.worldToScreen(s.x, s.y + 12);
        ctx.setTransform(ps, 0, 0, ps, 0, 0);
        ctx.font = '700 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.7)';
        ctx.strokeText(s.name, p.x, p.y + 10);
        ctx.fillStyle = s.owner >= 0 ? COLORS[s.owner] : NEUTRAL;
        ctx.fillText(s.name, p.x, p.y + 10);
      }
    }
  }

  /** Bandeirinhas no minimapa. */
  minimap(g, sx, sy, dpr) {
    for (const s of this.list) {
      const x = s.x * sx, y = s.y * sy;
      g.fillStyle = 'rgba(0,0,0,0.7)';
      g.fillRect(x - 1, y - 7 * dpr, 1.6 * dpr, 7 * dpr);
      g.fillStyle = s.owner >= 0 ? COLORS[s.owner] : NEUTRAL;
      g.fillRect(x + 0.6 * dpr, y - 7 * dpr, 5 * dpr, 3.4 * dpr);
      if (s.contested) { g.strokeStyle = '#ffd66e'; g.lineWidth = dpr; g.strokeRect(x - 3 * dpr, y - 8 * dpr, 10 * dpr, 10 * dpr); }
    }
  }
}

export { FACTION };
