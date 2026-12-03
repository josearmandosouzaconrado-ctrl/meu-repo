/*
 * menu/scene.js — a mesa de comando montada em 3D leve (ver desk3d.js).
 *
 * Ordem por quadro: tampo (ladrilhos com culling) → mapa de papel (ladrilhos
 * com a ponta levantada/curvada) → objetos do mais distante ao mais próximo →
 * fumaça do cigarro (pool fixo de partículas 3D, zero alocação por quadro).
 * Toda textura e sombra é pré-renderizada em build(); render() só faz
 * drawImage / alguns traços (antena, cigarro, alfinetes).
 */
import { DeskCamera, DEG } from './desk3d.js';
import { buildTable, lightMap, TABLE_W, TABLE_H } from './art_table.js';
import { buildMap, MAP_W, MAP_H, OMAHA, geo } from './art_map.js';
import { buildHelmet, buildAshtray, buildCompass, buildRadio, buildBlock, buildPinHead, buildSmokePuff } from './art_props.js';
import { makeCanvas, TAU, clamp } from '../engine.js';

const K_TABLE = 0.85, K_MAP = 2;
const SMOKE = 96;

// ------------------------------------------------------------------ layout (mm)
const MAP = { x: 1235, y: 575, w: MAP_W, h: MAP_H, rot: -0.025 };
const HELMET = { x: 1505, y: 950, rx: 140, ry: 116, h: 165, rot: 0.42 };
const ASH = { x: 985, y: 262, r: 58, h: 20 };
const COMPASS = { x: 1035, y: 760, r: 31, h: 12, rot: 0.28 };
const RADIO = { x: 1640, y: 318, rot: 2.9, l: 390, w: 88, h: 82 };
const ANT = 270;

function mapToWorld(u, v) {
  const c = Math.cos(MAP.rot), s = Math.sin(MAP.rot), x = u - MAP.w / 2, y = v - MAP.h / 2;
  return [MAP.x + x * c - y * s, MAP.y + x * s + y * c];
}
/** Curvatura do papel: canto superior direito levantado, inferior esquerdo de leve. */
function curl(u, v) {
  const a = Math.max(0, (u / MAP.w - 0.72) / 0.28), b = Math.max(0, (0.32 - v / MAP.h) / 0.32);
  const c = Math.max(0, (0.16 - u / MAP.w) / 0.16), d = Math.max(0, (v / MAP.h - 0.8) / 0.2);
  return 0.6 + 14 * a * a * b * b + 5 * c * c * d * d;
}

// blocos de unidade sobre o mapa: [lon, lat, cor, tipo, rotação]
const BLOCKS = [
  [-1.20, 49.50, '#2c4f8f', 'inf', 0.1], [-0.88, 49.47, '#2c4f8f', 'inf', -0.08], [-0.78, 49.52, '#2c4f8f', 'arm', 0.05],
  [-0.56, 49.47, '#7a2a20', 'art', 0.0], [-0.42, 49.45, '#2c4f8f', 'inf', 0.12],
  [-0.70, 49.24, '#3a3a36', 'arm', -0.3], [-0.95, 49.30, '#3a3a36', 'inf', 0.2], [-0.40, 49.22, '#3a3a36', 'arm', 0.15],
];
const PINS = [[-0.875, 49.355, 'r'], [-1.25, 49.30, 'b'], [-0.37, 49.18, 'b'], [-1.32, 49.41, 'y'], [-0.70, 49.275, 'y']];

export class DeskScene {
  constructor() {
    this.cam = new DeskCamera();
    this.t = 0;
    this.ready = false;
    this.p = { x: 0, y: 0, s: 1, z: 1 }; this.q = { x: 0, y: 0, s: 1, z: 1 };
    // fumaça: SoA em Float32Array
    this.sx = new Float32Array(SMOKE); this.sy = new Float32Array(SMOKE); this.sz = new Float32Array(SMOKE);
    this.svx = new Float32Array(SMOKE); this.svy = new Float32Array(SMOKE); this.svz = new Float32Array(SMOKE);
    this.sage = new Float32Array(SMOKE); this.slife = new Float32Array(SMOKE); this.sseed = new Float32Array(SMOKE);
    this.sn = 0; this.spawnAcc = 0;
    this.needle = 0.9; this.needleV = 0; this.needleTarget = MAP.rot;
    this._key = new Float64Array(8); this.bg = null; this.bgG = null; this.bgValid = false;
    this.lowQ = false;
    // ponto de foco do zoom do briefing: OMAHA no papel
    const [ox, oy] = mapToWorld(OMAHA[0], OMAHA[1]);
    this.focus = { x: ox, y: oy, z: curl(OMAHA[0], OMAHA[1]) };
    // cigarro apoiado no entalhe do cinzeiro
    const a = -Math.PI / 2 + 0.4, ca = Math.cos(a), sa = Math.sin(a);
    this.cig = {
      x0: ASH.x + ca * (ASH.r + 34), y0: ASH.y + sa * (ASH.r + 34), z0: ASH.h + 2,          // filtro (fora)
      x1: ASH.x + ca * ASH.r * 0.22, y1: ASH.y + sa * ASH.r * 0.22, z1: ASH.h - 1,          // brasa (dentro)
    };
  }

  /** Gera todas as texturas (chamado uma vez; ~100–300 ms em celular). */
  build() {
    const shadows = [];
    const L = { map: MAP, helmet: HELMET, shadows };
    shadows.push({ type: 'box', table: true, x: MAP.x + 2, y: MAP.y + 3, l: MAP.w, w: MAP.h, rot: MAP.rot, h: 4, soft: 3 });
    shadows.push({ type: 'round', table: true, x: HELMET.x, y: HELMET.y, rx: HELMET.rx, ry: HELMET.ry, rot: HELMET.rot, h: HELMET.h, top: 0.35, soft: 9 });
    shadows.push({ type: 'round', x: ASH.x, y: ASH.y, rx: ASH.r, ry: ASH.r, rot: 0, h: ASH.h, top: 1, soft: 4 });
    shadows.push({ type: 'line', x0: this.cig.x0, y0: this.cig.y0, z0: this.cig.z0, x1: this.cig.x1, y1: this.cig.y1, z1: this.cig.z1, w: 7, soft: 2 });
    shadows.push({ type: 'round', x: COMPASS.x, y: COMPASS.y, rx: COMPASS.r, ry: COMPASS.r, rot: 0, h: COMPASS.h, top: 1, soft: 3 });
    const lidC = this._lidCenter();
    shadows.push({ type: 'line', x0: lidC.hx, y0: lidC.hy, z0: COMPASS.h, x1: lidC.x + (lidC.x - lidC.hx), y1: lidC.y + (lidC.y - lidC.hy), z1: COMPASS.h + COMPASS.r * 1.9, w: COMPASS.r * 1.7, soft: 3 });
    shadows.push({ type: 'box', x: RADIO.x, y: RADIO.y, l: RADIO.l, w: RADIO.w, rot: RADIO.rot, h: RADIO.h, soft: 6 });
    const ex = Math.cos(RADIO.rot), ey = Math.sin(RADIO.rot);
    shadows.push({ type: 'line', x0: RADIO.x + ex * RADIO.l / 2, y0: RADIO.y + ey * RADIO.l / 2, z0: RADIO.h / 2, x1: RADIO.x + ex * (RADIO.l / 2 + ANT), y1: RADIO.y + ey * (RADIO.l / 2 + ANT), z1: RADIO.h / 2, w: 4, soft: 2 });
    this.blocks = BLOCKS.map(([lo, la, color, kind, rot]) => {
      const [u, v] = geo(lo, la), [x, y] = mapToWorld(u, v);
      const b = { x, y, rot: MAP.rot + rot, l: 34, w: 22, h: 13, z0: curl(u, v), color, kind };
      shadows.push({ type: 'box', x, y, l: b.l, w: b.w, rot: b.rot, h: b.h, soft: 2 });
      return b;
    });
    this.pins = PINS.map(([lo, la, c]) => {
      const [u, v] = geo(lo, la), [x, y] = mapToWorld(u, v);
      shadows.push({ type: 'line', x0: x, y0: y, z0: 0, x1: x + 3, y1: y + 4, z1: 15, w: 1.2, soft: 1 });
      shadows.push({ type: 'round', x: x + 3, y: y + 4, rx: 0.1, ry: 0.1, rot: 0, h: 15, top: 55, soft: 1 });
      return { x, y, z0: curl(u, v), c };
    });

    this.table = buildTable(L, K_TABLE);
    this.map = buildMap(K_MAP);
    lightMap(this.map, L, K_MAP);
    this.helmet = buildHelmet(HELMET.rx, HELMET.ry, 1.1);
    this.ash = buildAshtray(ASH.r);
    this.compass = buildCompass(COMPASS.r);
    this.radio = buildRadio(RADIO.l, RADIO.w, RADIO.h);
    const texCache = new Map();
    for (const b of this.blocks) {
      const key = b.color + b.kind;
      if (!texCache.has(key)) texCache.set(key, buildBlock(b.l, b.w, b.color, b.kind));
      b.tex = texCache.get(key);
    }
    this.pinHeads = { r: buildPinHead('#c0261c'), b: buildPinHead('#2856b8'), y: buildPinHead('#d8b021') };
    this.puff = buildSmokePuff();
    const G = 64; this.glow = makeCanvas(G, G);
    const gg = this.glow.getContext('2d'), rg = gg.createRadialGradient(G / 2, G / 2, 0, G / 2, G / 2, G / 2);
    rg.addColorStop(0, 'rgba(255,200,110,0.95)'); rg.addColorStop(0.25, 'rgba(255,120,30,0.55)'); rg.addColorStop(1, 'rgba(255,80,10,0)');
    gg.fillStyle = rg; gg.fillRect(0, 0, G, G);
    // ordem de desenho dos objetos (reordenada pela profundidade a cada quadro)
    this.props = [
      { x: ASH.x, y: ASH.y, d: 0, fn: (c) => this._ashtray(c) },
      { x: COMPASS.x, y: COMPASS.y, d: 0, fn: (c) => this._compass(c) },
      { x: RADIO.x, y: RADIO.y, d: 0, fn: (c) => this._radio(c) },
      { x: HELMET.x, y: HELMET.y, d: 0, fn: (c) => this._helmet(c) },
      ...this.blocks.map((b) => ({ x: b.x, y: b.y, d: 0, fn: (c) => this._box(c, b, b.z0, b.tex.top, b.tex.side, b.tex.side) })),
      ...this.pins.map((p) => ({ x: p.x, y: p.y, d: 0, fn: (c) => this._pin(c, p) })),
    ];
    this.ready = true;
  }

  // ------------------------------------------------------------- simulação
  update(dt) {
    this.t += dt;
    // agulha da bússola: mola amortecida para o norte do papel com leve tremor
    const target = this.needleTarget;
    this.needleV += ((target - this.needle) * 9 - this.needleV * 1.6) * dt;
    this.needle += this.needleV * dt;
    if (Math.abs(this.needleV) < 0.002 && Math.abs(target - this.needle) < 0.002) { this.needle = target; this.needleV = 0; }
    // fumaça
    const c = this.cig, rate = this.lowQ ? 10 : 20;
    this.spawnAcc += dt * rate;
    while (this.spawnAcc >= 1) {
      this.spawnAcc -= 1;
      if (this.sn >= SMOKE) break;
      const i = this.sn++;
      this.sx[i] = c.x1 + (Math.random() - 0.5) * 2; this.sy[i] = c.y1 + (Math.random() - 0.5) * 2; this.sz[i] = c.z1 + 3;
      this.svx[i] = (Math.random() - 0.5) * 3; this.svy[i] = (Math.random() - 0.5) * 3; this.svz[i] = 16 + Math.random() * 8;
      this.sage[i] = 0; this.slife[i] = 3.2 + Math.random() * 2.2; this.sseed[i] = Math.random() * 10;
    }
    const t = this.t;
    for (let i = this.sn - 1; i >= 0; i--) {
      const a = (this.sage[i] += dt);
      if (a >= this.slife[i]) {                    // swap-remove: sem alocação
        const j = --this.sn;
        this.sx[i] = this.sx[j]; this.sy[i] = this.sy[j]; this.sz[i] = this.sz[j];
        this.svx[i] = this.svx[j]; this.svy[i] = this.svy[j]; this.svz[i] = this.svz[j];
        this.sage[i] = this.sage[j]; this.slife[i] = this.slife[j]; this.sseed[i] = this.sseed[j];
        continue;
      }
      const sd = this.sseed[i], turb = Math.min(1, a * 0.7);
      this.svx[i] += (Math.sin(t * 1.3 + sd + a * 2.1) * 14 * turb + 4) * dt;     // ondula e deriva com a corrente de ar
      this.svy[i] += Math.cos(t * 1.1 + sd * 1.7 + a * 1.6) * 10 * turb * dt;
      this.svx[i] *= 1 - 0.6 * dt; this.svy[i] *= 1 - 0.6 * dt;
      this.svz[i] += (6 - this.svz[i] * 0.25) * dt;
      this.sx[i] += this.svx[i] * dt; this.sy[i] += this.svy[i] * dt; this.sz[i] += this.svz[i] * dt;
    }
  }

  // ------------------------------------------------------------- render
  /**
   * Quadro: se a câmera está parada (igual ao quadro anterior) a parte estática
   * (mesa, mapa, objetos) é "assada" UMA vez num canvas de fundo e depois só
   * copiada 1:1; por quadro restam a fumaça e a brasa. Com a câmera em
   * movimento (parallax, zoom do briefing) tudo é desenhado direto.
   */
  render(ctx) {
    const cam = this.cam;
    cam.update();
    this.frame = (this.frame | 0) + 1;
    const K = this._key, still = K[0] === cam.tx && K[1] === cam.ty && K[2] === cam.dist && K[3] === cam.pitch && K[4] === cam.yaw && K[5] === cam.W && K[6] === cam.H && K[7] === cam.fov;
    K[0] = cam.tx; K[1] = cam.ty; K[2] = cam.dist; K[3] = cam.pitch; K[4] = cam.yaw; K[5] = cam.W; K[6] = cam.H; K[7] = cam.fov;
    const settled = still && Math.abs(this.needleV) < 0.004 && Math.abs(this.needle - this.needleTarget) < 0.004;
    if (settled && this.bg) {
      if (!this.bgValid) { this._static(this.bgG); this.bgValid = true; }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.bg, 0, 0);
    } else {
      this.bgValid = false;
      this._static(ctx);
    }
    this._ember(ctx);
    this._smoke(ctx);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
  }

  _static(ctx) {
    const cam = this.cam;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#120c07';
    ctx.fillRect(0, 0, cam.W, cam.H);
    this._tiles(ctx, this.table, TABLE_W, TABLE_H, K_TABLE, 8, 5, null);
    this._tiles(ctx, this.map, MAP.w, MAP.h, K_MAP, 8, 5, MAP);
    // objetos: do mais distante para o mais próximo
    const P = this.props;
    for (const o of P) { this.cam.project(o.x, o.y, 0, this.p); o.d = this.p.z; o.sx = this.p.x; o.sy = this.p.y; o.s = this.p.s; }
    P.sort((a, b) => b.d - a.d);
    const W = cam.W, H = cam.H;
    for (const o of P) {
      const m = 320 * o.s;                         // culling pela tela (raio generoso)
      if (o.sx < -m || o.sx > W + m || o.sy < -m || o.sy > H + m) continue;
      o.fn(ctx);
    }
  }

  /** Brasa do cigarro pulsando (aditiva, por cima do fundo). */
  _ember(ctx) {
    const c = this.cig, q = this.cam.project(c.x1, c.y1, c.z1, this.q);
    if (q.x < -50 || q.x > this.cam.W + 50 || q.y < -50 || q.y > this.cam.H + 50) return;
    const pulse = 0.75 + 0.25 * Math.sin(this.t * 2.3) * Math.sin(this.t * 0.7 + 1), g = 8 * q.s * 2.6;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = pulse;
    ctx.drawImage(this.glow, q.x - g, q.y - g, g * 2, g * 2);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /** Plano grande em ladrilhos (cada um com sua afim local). `M` = transformação do mapa. */
  _tiles(ctx, img, w, h, k, nx, ny, M) {
    const cam = this.cam, tw = w / nx, th = h / ny, pw = img.width / nx, ph = img.height / ny, ov = M ? 1.015 : 1.035;
    const c = M ? Math.cos(M.rot) : 1, s = M ? Math.sin(M.rot) : 0;
    const W = cam.W, H = cam.H, p = this.p;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const u = (i + 0.5) * tw, v = (j + 0.5) * th;
        let x = u, y = v, z = 0, dzu = 0, dzv = 0;
        if (M) {
          const lx = u - w / 2, ly = v - h / 2;
          x = M.x + lx * c - ly * s; y = M.y + lx * s + ly * c;
          z = curl(u, v); dzu = (curl(u + 4, v) - curl(u - 4, v)) / 8; dzv = (curl(u, v + 4) - curl(u, v - 4)) / 8;
        }
        cam.project(x, y, z, p);
        const m = Math.max(tw, th) * p.s;
        if (p.x < -m || p.x > W + m || p.y < -m || p.y > H + m || p.z < 20) continue;
        cam.planeTransform(ctx, x, y, z, c, s, dzu, -s, c, dzv);
        ctx.drawImage(img, i * pw, j * ph, pw, ph, -tw * 0.5 * ov, -th * 0.5 * ov, tw * ov, th * ov);
      }
    }
  }

  _flat(ctx, img, x, y, z, w, h, rot = 0) {
    this.cam.flat(ctx, x, y, z, rot);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
  }

  /** Número de fatias para que o degrau entre elas fique ~1,5 px na tela. */
  _slices(x, y, h, min, max) {
    const a = this.cam.project(x, y, 0, this.p).y, b = this.cam.project(x, y, h, this.q).y;
    return clamp(Math.round(Math.abs(a - b) / (this.lowQ ? 2.6 : 1.5)), min, this.lowQ ? (max * 0.6) | 0 : max);
  }

  /**
   * Capacete: até ~56 fatias grandes (o objeto mais caro em preenchimento).
   * Renderizado num "impostor" (canvas offscreen) que só é refeito quando a
   * câmera gira/inclina/aproxima o bastante (no máx. a cada 2 quadros); nos
   * outros quadros o impostor é reposicionado pela âncora da base projetada.
   */
  _helmet(ctx) {
    if (this.noImpostor) { this._helmetSlices(ctx); return; }
    const o = HELMET, cam = this.cam, a = cam.project(o.x, o.y, 0, this.p), I = this.imp;
    const ax = a.x, ay = a.y, as = a.s;
    const d = Math.abs(cam.yaw - I.yaw) + Math.abs(cam.pitch - I.pitch) + Math.abs(cam.dist / I.dist - 1) * 0.5;
    if (!I.valid || (d > 0.002 && this.frame - I.frame >= 2) || d > 0.02) {
      const R = (o.rx * 1.12 + 26) * as, top = o.h * as * 1.05;
      const x0 = Math.floor(ax - R), y0 = Math.floor(ay - R - top);
      I.w = Math.min(I.c.width, Math.ceil(R * 2) + 2); I.h = Math.min(I.c.height, Math.ceil(R * 2 + top) + 2);
      const g = I.g;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, I.w + 2, I.h + 2);
      cam.cx -= x0; cam.cy -= y0;
      this._helmetSlices(g);
      cam.cx += x0; cam.cy += y0;
      I.ax = ax - x0; I.ay = ay - y0; I.s = as;
      I.yaw = cam.yaw; I.pitch = cam.pitch; I.dist = cam.dist; I.frame = this.frame; I.valid = true;
    }
    const k = as / I.s;
    ctx.setTransform(k, 0, 0, k, ax - I.ax * k, ay - I.ay * k);
    ctx.drawImage(I.c, 0, 0, I.w, I.h, 0, 0, I.w, I.h);
  }

  _helmetSlices(ctx) {
    const o = HELMET, T = this.helmet, n = this._slices(o.x, o.y, o.h, 10, 56);
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1), z = f * o.h;
      const sc = Math.pow(Math.max(0, 1 - Math.pow(f, 2.6)), 1 / 2.6) * (f < 0.06 ? 1.03 : 1);
      if (sc < 0.04) break;
      const tone = T.tones[Math.min(3, (f * 4.2) | 0)];
      this._flat(ctx, tone, o.x, o.y, z, o.rx * 2 * sc, o.ry * 2 * sc, o.rot);
      if (i === 1) this._flat(ctx, T.rim, o.x, o.y, z + 2, o.rx * 2.06, o.ry * 2.06, o.rot);
    }
    // insígnia e brilho especular na cúpula (lado da luz)
    const c = Math.cos(o.rot), s = Math.sin(o.rot);
    const ix = -o.rx * 0.18, iy = o.ry * 0.3;
    this._flat(ctx, T.ins, o.x + ix * c - iy * s, o.y + ix * s + iy * c, o.h * 0.9, 46, 46, o.rot);
    const hx = -o.rx * 0.32, hy = -o.ry * 0.3;
    this._flat(ctx, T.spec, o.x + hx * c - hy * s, o.y + hx * s + hy * c, o.h * 0.86, 120, 92, o.rot - 0.5);
  }

  /** (Re)aloca o impostor do capacete para o tamanho de tela atual (só no resize). */
  resize() {
    if (!this.bg || this.bg.width !== this.cam.W || this.bg.height !== this.cam.H) {
      this.bg = makeCanvas(this.cam.W, this.cam.H);
      this.bgG = this.bg.getContext('2d', { alpha: false });
    }
    this.bgValid = false;
    const size = Math.ceil(Math.min(1400, Math.max(this.cam.W, this.cam.H) * 0.6));
    if (!this.imp || this.imp.c.width !== size) {
      const c = makeCanvas(size, size);
      this.imp = { c, g: c.getContext('2d'), valid: false, w: 0, h: 0, ax: 0, ay: 0, s: 1, yaw: 0, pitch: 0, dist: 1, frame: 0 };
    }
    this.imp.valid = false;
  }

  _ashtray(ctx) {
    const o = ASH, T = this.ash, n = this._slices(o.x, o.y, o.h, 4, 12);
    for (let i = 0; i < n; i++) this._flat(ctx, T.side, o.x, o.y, (i / n) * o.h, o.r * 2 * (0.94 + 0.06 * (i / n)), o.r * 2 * (0.94 + 0.06 * (i / n)));
    this._flat(ctx, T.top, o.x, o.y, o.h, o.r * 2, o.r * 2);
    // cigarro: papel, cinza na ponta e brasa pulsando
    const c = this.cig, p = this.cam.project(c.x0, c.y0, c.z0, this.p), q = this.cam.project(c.x1, c.y1, c.z1, this.q);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.lineCap = 'round';
    const w = 8 * (p.s + q.s) * 0.5;
    const lerp = (t) => [p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t];
    const [fx, fy] = lerp(0.3), [ax, ay] = lerp(0.84);
    ctx.lineWidth = w; ctx.strokeStyle = '#c79358';
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(fx, fy); ctx.stroke();
    ctx.strokeStyle = '#ebe5d4'; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(ax, ay); ctx.stroke();
    ctx.lineWidth = w * 0.3; ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.moveTo(fx, fy - w * 0.2); ctx.lineTo(ax, ay - w * 0.2); ctx.stroke();
    ctx.lineWidth = w * 0.96; ctx.strokeStyle = '#77736c'; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(q.x, q.y); ctx.stroke();
    ctx.fillStyle = '#5a2a10'; ctx.beginPath(); ctx.arc(q.x, q.y, w * 0.42, 0, TAU); ctx.fill();   // brasa (a luz vem de _ember)
  }

  /** Tampa aberta 105°: dobradiça no lado "norte" da caixa; u = direção da dobradiça para fora. */
  _lidCenter() {
    const o = COMPASS, c = Math.cos(o.rot), s = Math.sin(o.rot), th = 105 * DEG;
    const hx = o.x + s * o.r, hy = o.y - c * o.r;
    // fechada a tampa aponta para +y local; aberta: cos(th)·(+y local) + sin(th)·Z
    const ux = -s * Math.cos(th), uy = c * Math.cos(th), uz = Math.sin(th);
    return { hx, hy, x: hx + ux * o.r, y: hy + uy * o.r, z: o.h + uz * o.r, ux, uy, uz };
  }

  _compass(ctx) {
    const o = COMPASS, T = this.compass, L = this._lidCenter(), c = Math.cos(o.rot), s = Math.sin(o.rot);
    // tampa aberta (atrás): plano com eixo a = dobradiça, b = de fora para a dobradiça
    this.cam.planeTransform(ctx, L.x, L.y, L.z, c, s, 0, -L.ux, -L.uy, -L.uz);
    ctx.drawImage(T.lid, -o.r, -o.r, o.r * 2, o.r * 2);
    for (let i = 0; i < 5; i++) this._flat(ctx, T.body, o.x, o.y, (i / 5) * o.h, o.r * 2, o.r * 2, o.rot);
    this._flat(ctx, T.dial, o.x, o.y, o.h, o.r * 2, o.r * 2, o.rot);
    this._flat(ctx, T.needle, o.x, o.y, o.h - 0.5, o.r * 2, o.r * 2, this.needle);
    this._flat(ctx, T.glass, o.x, o.y, o.h + 0.6, o.r * 2, o.r * 2, o.rot);
  }

  /** Caixa texturizada (faces com culling de costas). */
  _box(ctx, b, z0, top, side, end, topFlip = false) {
    const cam = this.cam, c = Math.cos(b.rot), s = Math.sin(b.rot), hl = b.l / 2, hw = b.w / 2, zc = z0 + b.h / 2;
    // laterais ±largura
    for (const sg of [1, -1]) {
      const x = b.x - s * hw * sg, y = b.y + c * hw * sg;
      if (!cam.facing(x, y, zc, -s * sg, c * sg, 0)) continue;
      cam.planeTransform(ctx, x, y, zc, c * sg, s * sg, 0, 0, 0, -1);
      ctx.drawImage(side, -hl, -b.h / 2, b.l, b.h);
    }
    // pontas ±comprimento
    for (const sg of [1, -1]) {
      const x = b.x + c * hl * sg, y = b.y + s * hl * sg;
      if (!cam.facing(x, y, zc, c * sg, s * sg, 0)) continue;
      cam.planeTransform(ctx, x, y, zc, -s * sg, c * sg, 0, 0, 0, -1);
      ctx.drawImage(end, -hw, -b.h / 2, b.w, b.h);
    }
    this._flat(ctx, top, b.x, b.y, z0 + b.h, b.l, b.w, b.rot + (topFlip ? Math.PI : 0));
  }

  _radio(ctx) {
    const o = RADIO, T = this.radio, c = Math.cos(o.rot), s = Math.sin(o.rot);
    // antena (sai da ponta +x, na meia altura): por trás da caixa ou na frente conforme a profundidade
    const ax = o.x + c * o.l / 2, ay = o.y + s * o.l / 2, az = o.h / 2;
    this._box(ctx, o, 0, T.front, T.side, T.end, true);
    const cam = this.cam, p = cam.project(ax, ay, az, this.p), q = cam.project(ax + c * ANT, ay + s * ANT, az, this.q);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.lineCap = 'round';
    const seg = (t0, t1, d, col) => {
      ctx.lineWidth = d * (p.s + q.s) * 0.5; ctx.strokeStyle = col;
      ctx.beginPath(); ctx.moveTo(p.x + (q.x - p.x) * t0, p.y + (q.y - p.y) * t0); ctx.lineTo(p.x + (q.x - p.x) * t1, p.y + (q.y - p.y) * t1); ctx.stroke();
    };
    seg(0, 0.1, 13, '#1d1e16');
    seg(0.08, 0.55, 6.5, '#9a9c96'); seg(0.54, 1, 4.4, '#b3b5ae');
    seg(0.08, 0.55, 2, 'rgba(255,255,250,0.7)'); seg(0.54, 1, 1.4, 'rgba(255,255,250,0.75)');
    const r = 4.5 * q.s;
    ctx.fillStyle = '#c9cac4'; ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.arc(q.x - r * 0.3, q.y - r * 0.3, r * 0.35, 0, TAU); ctx.fill();
    // fone (ponta +x) e bocal (ponta −x) sobre a face de cima
    for (const [k, rr, hh] of [[0.33, 34, 10], [-0.36, 30, 14]]) {
      const x = o.x + c * o.l * k, y = o.y + s * o.l * k;
      for (let i = 0; i < 4; i++) this._flat(ctx, T.cup, x, y, o.h + (i / 4) * hh, rr * 2 * (1 - i * 0.04), rr * 2 * (1 - i * 0.04));
      this._flat(ctx, T.grill, x, y, o.h + hh, rr * 1.8, rr * 1.8, o.rot);
    }
  }

  _pin(ctx, pn) {
    const cam = this.cam, p = cam.project(pn.x, pn.y, pn.z0, this.p), q = cam.project(pn.x + 3, pn.y + 4, pn.z0 + 15, this.q);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.strokeStyle = '#c8c8c0'; ctx.lineWidth = Math.max(1, 1.1 * q.s);
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
    const r = 5.5 * q.s;
    ctx.drawImage(this.pinHeads[pn.c], q.x - r, q.y - r, r * 2, r * 2);
  }

  _smoke(ctx) {
    const cam = this.cam, p = this.p, img = this.puff, t = this.t, z0 = this.cig.z1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let i = 0; i < this.sn; i++) {
      const a = this.sage[i], L = this.slife[i], f = a / L, sd = this.sseed[i];
      const size = 2 + a * 7 + a * a * 2.6;                   // filete fino que se abre em véu
      const alpha = Math.min(1, a * 3) * (1 - f) * (1 - f) * (a < 1 ? 0.5 + 0.2 * (1 - a) : 0.46);
      if (alpha < 0.01) continue;
      // serpenteia: amplitude cresce com a altura (fumaça laminar → turbulenta)
      const h = this.sz[i] - z0, amp = h * 0.16;
      const ox = Math.sin(h * 0.045 - t * 1.7 + sd * 0.25) * amp, oy = Math.cos(h * 0.038 - t * 1.3 + sd * 0.4) * amp * 0.6;
      cam.project(this.sx[i] + ox, this.sy[i] + oy, this.sz[i], p);
      const r = size * p.s;
      ctx.globalAlpha = alpha;
      ctx.drawImage(img, p.x - r, p.y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
  }
}
