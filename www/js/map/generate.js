/*
 * map/generate.js — geração procedural do campo de batalha:
 * vilarejo europeu destruído (casas em ruínas, igreja, praça com chafariz),
 * estradas de terra e calçamento, muros de pedra, cercas vivas, sacos de areia,
 * trincheira em zigue-zague, crateras, árvores, campos arados e marcas de esteira.
 * Ao sul: a costa da Normandia (map/coast.js) — dunas com as defesas do Eixo,
 * quebra-mar, ouriços checos, estacas com minas, crateras na areia e o mar.
 *
 * Toda a aleatoriedade acontece AQUI, uma única vez. A pintura (painters.js)
 * é pura: o mesmo dado sempre gera os mesmos pixels — essencial para que os
 * blocos (chunks) pré-renderizados se encaixem sem emendas.
 */
import {
  RNG, TAU, LIGHT_DIR, smoothPath, distToSeg, distToPolyline, pointInPoly, bboxOf, bbCircle,
} from '../engine.js';
import { COAST, shoreY, wetY, duneY, duneFootY, grassY } from './coast.js';
import { buildCarentan } from './carentan.js';

export const WORLD_W = 2400;
export const WORLD_H = 2400;
const LAND_H = COAST.LAND_H; // o vilarejo e o interior ocupam y < LAND_H

const WALL_COLORS = [[170, 160, 140], [156, 149, 134], [182, 168, 140], [148, 142, 128], [190, 178, 156]];
const CHURCH_COLOR = [176, 170, 156];
const FIELD_WALL = [150, 144, 128];
const PI = Math.PI;

function outline(pts, half) {
  const L = [], R = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let tx = b.x - a.x, ty = b.y - a.y;
    const l = Math.hypot(tx, ty) || 1;
    tx /= l; ty /= l;
    L.push({ x: pts[i].x - ty * half, y: pts[i].y + tx * half });
    R.push({ x: pts[i].x + ty * half, y: pts[i].y - tx * half });
  }
  return L.concat(R.reverse());
}

/** Retângulo com cantos chanfrados (forma de saco de areia), em coordenadas do mundo. */
function octagon(x, y, w, h, ang) {
  const c = Math.cos(ang), s = Math.sin(ang), k = Math.min(w, h) * 0.38;
  const hw = w / 2, hh = h / 2;
  const L = [-hw + k, -hh, hw - k, -hh, hw, -hh + k, hw, hh - k, hw - k, hh, -hw + k, hh, -hw, hh - k, -hw, -hh + k];
  const out = new Float32Array(16);
  for (let i = 0; i < 16; i += 2) {
    out[i] = x + L[i] * c - L[i + 1] * s;
    out[i + 1] = y + L[i] * s + L[i + 1] * c;
  }
  return out;
}

class Gen {
  constructor(seed) {
    this.rng = new RNG(seed);
    this.d = {
      W: WORLD_W, H: WORLD_H, seed,
      roads: [], square: null, fountain: null, fields: [], patches: [], blotches: [],
      houses: [], walls: [], blocks: [], bagSets: [], trenches: [], craters: [],
      trees: [], fallen: [], bushes: [], rubble: [], beams: [], shards: [], scorches: [],
      poles: [], wires: [], tracks: [], fires: [], rails: [], water: null,
      coast: true, dunes: [], hedgehogs: [], stakes: [], barbed: [], marram: [],
    };
  }

  run() {
    this.roads();
    this.village();
    this.fieldWalls();
    this.hedges();
    this.sandbags();
    this.trench();
    this.fields();
    this.forests();
    this.scatterBushes();
    this.craters();
    this.coast();
    this.patches();
    this.blotches();
    this.poles();
    this.tracks();
    return this.d;
  }

  // ------------------------------------------------------------ consultas
  roadDist(x, y) {
    let m = Infinity;
    for (const r of this.d.roads) {
      if (r.kind !== 'dirt') continue;
      const d = distToPolyline(x, y, r.pts) - r.half;
      if (d < m) m = d;
    }
    return m;
  }

  roadY(x) {
    const p = this.mainRoad.pts;
    for (let i = 1; i < p.length; i++) {
      if (p[i].x >= x) {
        const a = p[i - 1], b = p[i];
        return a.y + ((x - a.x) / (b.x - a.x || 1)) * (b.y - a.y);
      }
    }
    return p[p.length - 1].y;
  }

  /** Verdadeiro se (x,y) com raio r colide com estruturas. */
  blocked(x, y, r, { square = true } = {}) {
    const d = this.d;
    for (const h of d.houses) {
      if (x > h.bb.x0 - r && x < h.bb.x1 + r && y > h.bb.y0 - r && y < h.bb.y1 + r) return true;
    }
    for (const w of d.walls) {
      if (x < w.bb.x0 - r || x > w.bb.x1 + r || y < w.bb.y0 - r || y > w.bb.y1 + r) continue;
      if (distToSeg(x, y, w.ax, w.ay, w.bx, w.by) < r + w.t / 2 + 2) return true;
    }
    for (const b of d.blocks) if (Math.hypot(x - b.x, y - b.y) < r + b.size) return true;
    for (const s of d.bagSets) if (Math.hypot(x - s.x, y - s.y) < r + s.r + 10) return true;
    for (const t of d.trenches) {
      if (x < t.bb.x0 - r || x > t.bb.x1 + r || y < t.bb.y0 - r || y > t.bb.y1 + r) continue;
      if (distToPolyline(x, y, t.pts) < r + t.half + 10) return true;
    }
    const f = d.fountain;
    if (f && Math.hypot(x - f.x, y - f.y) < r + f.r + 6) return true;
    const q = d.square;
    if (square && q && Math.hypot(x - q.x, y - q.y) < r + q.r) return true;
    return false;
  }

  inField(x, y) {
    for (const f of this.d.fields) if (pointInPoly(x, y, f.poly)) return true;
    return false;
  }

  nearTree(x, y, r, k = 0.8) {
    for (const t of this.d.trees) if (Math.hypot(x - t.x, y - t.y) < (r + t.r) * k) return true;
    return false;
  }

  // ------------------------------------------------------------ primitivas
  road(raw, half, kind, filter) {
    let pts = smoothPath(raw, 10);
    if (filter) pts = pts.filter(filter);
    const r = { pts, half, kind, poly: outline(pts, half) };
    r.bb = bboxOf(r.poly, 10);
    this.d.roads.push(r);
    return r;
  }

  wall(A, B, t, h, col) {
    const rng = this.rng;
    const dx = B.x - A.x, dy = B.y - A.y, L = Math.hypot(dx, dy);
    if (L < 2) return null;
    const ux = dx / L, uy = dy / L, nx = -uy, ny = ux, ht = t / 2;
    const poly = [
      { x: A.x + nx * ht, y: A.y + ny * ht }, { x: B.x + nx * ht, y: B.y + ny * ht },
      { x: B.x - nx * ht, y: B.y - ny * ht }, { x: A.x - nx * ht, y: A.y - ny * ht },
    ];
    // pedras do topo do muro, agrupadas por tonalidade (1 fill por grupo)
    const sg = [[], [], [], [], []];
    const rows = t >= 8.5 ? 2 : 1, rh = t / rows;
    const j = () => rng.range(-0.35, 0.35);
    for (let r = 0; r < rows; r++) {
      const v0 = -ht + r * rh + 0.5, v1 = -ht + (r + 1) * rh - 0.5;
      let u = -rng.range(0, 3);
      while (u < L) {
        const len = rng.range(3.5, 7.5);
        const u0 = Math.max(0, u + 0.45), u1 = Math.min(L, u + len - 0.45);
        if (u1 - u0 > 1 && !rng.chance(0.07)) {
          const P = (uu, vv) => [A.x + ux * uu + nx * vv + j(), A.y + uy * uu + ny * vv + j()];
          sg[rng.int(0, 4)].push(...P(u0, v0), ...P(u1, v0), ...P(u1, v1), ...P(u0, v1));
        }
        u += len;
      }
    }
    const pf = new Float32Array(8);
    poly.forEach((p, i) => { pf[i * 2] = p.x; pf[i * 2 + 1] = p.y; });
    const w = {
      ax: A.x, ay: A.y, bx: B.x, by: B.y, nx, ny, t, h, col, poly, pf,
      sg: sg.map((a) => new Float32Array(a)), bb: bboxOf(poly, 2),
    };
    this.d.walls.push(w);
    return w;
  }

  /** Muro baixo ao longo de uma polilinha, com brechas aleatórias. */
  wallLine(pts, h, t, gap, col) {
    const rng = this.rng;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const L = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / L, uy = (b.y - a.y) / L;
      let u = 0, start = null;
      const flush = (end) => {
        if (start !== null && end - start > 6) {
          const e0 = start === 0 ? -t / 2 : 0, e1 = end >= L ? t / 2 : 0;
          this.wall(
            { x: a.x + ux * (start + e0), y: a.y + uy * (start + e0) },
            { x: a.x + ux * (end + e1), y: a.y + uy * (end + e1) },
            t, h * rng.range(0.75, 1.15), col,
          );
        }
        start = null;
      };
      while (u < L) {
        const len = Math.min(L - u, rng.range(22, 40));
        if (rng.chance(gap)) {
          flush(u);
          if (rng.chance(0.6)) this.rubbleAt(a.x + ux * (u + len / 2), a.y + uy * (u + len / 2), rng.range(5, 9), col);
        } else if (start === null) start = u;
        u += len;
      }
      flush(L);
    }
  }

  block(x, y, size, ang, h, kind, col) {
    const c = Math.cos(ang), s = Math.sin(ang), k = size / 2;
    const poly = [[-k, -k], [k, -k], [k, k], [-k, k]].map(([lx, ly]) => ({ x: x + lx * c - ly * s, y: y + lx * s + ly * c }));
    const pf = new Float32Array(8);
    poly.forEach((p, i) => { pf[i * 2] = p.x; pf[i * 2 + 1] = p.y; });
    this.d.blocks.push({ x, y, size, ang, h, kind, col, poly, pf, bb: bboxOf(poly, 2) });
  }

  quad(arr, cx, cy, w, h, rot, jit = 0.3) {
    const c = Math.cos(rot), s = Math.sin(rot), rng = this.rng;
    const hw = w / 2, hh = h / 2;
    for (const [lx, ly] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) {
      arr.push(cx + lx * c - ly * s + rng.range(-jit, jit), cy + lx * s + ly * c + rng.range(-jit, jit));
    }
  }

  rubbleAt(x, y, r, col) {
    const rng = this.rng;
    const g = [[], [], [], [], [], []]; // 0-4 tons do muro, 5 tijolo
    const n = Math.round(r * 1.6) + 4;
    for (let k = 0; k < n; k++) {
      const a = rng.range(0, TAU), dd = r * Math.sqrt(rng.next()) * 0.95;
      const w = rng.range(2, 5.5) * (1 - (dd / r) * 0.4), h = w * rng.range(0.5, 0.9);
      this.quad(g[rng.chance(0.18) ? 5 : rng.int(0, 4)], x + Math.cos(a) * dd, y + Math.sin(a) * dd, w, h, rng.range(0, TAU));
    }
    this.d.rubble.push({ x, y, r, col, g: g.map((a) => new Float32Array(a)), bb: bbCircle(x, y, r * 1.2 + 3) });
  }

  shardsAt(x, y, r, n) {
    const rng = this.rng, g = [[], [], []];
    for (let k = 0; k < n; k++) {
      const a = rng.range(0, TAU), dd = r * Math.sqrt(rng.next());
      this.quad(g[rng.int(0, 2)], x + Math.cos(a) * dd, y + Math.sin(a) * dd, rng.range(4, 7), rng.range(3, 4.5), rng.range(0, TAU), 0.4);
    }
    this.d.shards.push({ x, y, g: g.map((a) => new Float32Array(a)), bb: bbCircle(x, y, r + 5) });
  }

  bushAt(x, y, r, h = 7) {
    const rng = this.rng, bl = [0, 0, r * 0.62];
    for (let k = rng.int(2, 4); k > 0; k--) {
      const a = rng.range(0, TAU), dd = r * rng.range(0.2, 0.5);
      bl.push(Math.cos(a) * dd, Math.sin(a) * dd, r * rng.range(0.4, 0.55));
    }
    this.d.bushes.push({ x, y, r, h, blobs: new Float32Array(bl), bb: bbCircle(x, y, r + 2) });
  }

  tree(x, y, r, pal, broken) {
    const rng = this.rng;
    const bl = [0, 0, r * 0.6];
    for (let k = rng.int(5, 8); k > 0; k--) {
      const a = rng.range(0, TAU), dd = r * rng.range(0.15, 0.45);
      bl.push(Math.cos(a) * dd, Math.sin(a) * dd, r * rng.range(0.4, 0.55));
    }
    const t = {
      x, y, r, pal, broken, h: rng.range(42, 70), trunk: rng.range(2.4, 3.6),
      blobs: new Float32Array(bl), seed: rng.int(1, 1e9), bb: bbCircle(x, y, r + 2),
    };
    this.d.trees.push(t);
    if (broken) {
      const ang = rng.range(0, TAU), len = rng.range(30, 58);
      const ex = x + Math.cos(ang) * len, ey = y + Math.sin(ang) * len;
      const br = [];
      for (let k = rng.int(3, 6); k > 0; k--) {
        const f = rng.range(0.4, 1), bx = x + Math.cos(ang) * len * f, by = y + Math.sin(ang) * len * f;
        const ba = ang + (rng.chance(0.5) ? 1 : -1) * rng.range(0.5, 1.1), bl2 = rng.range(6, 16);
        br.push(bx, by, bx + Math.cos(ba) * bl2, by + Math.sin(ba) * bl2);
      }
      this.d.fallen.push({
        x, y, ex, ey, w: t.trunk * 2.2, br: new Float32Array(br), leaves: rng.chance(0.6),
        bb: bboxOf([{ x, y }, { x: ex, y: ey }], 22),
      });
    }
    return t;
  }

  craterAt(x, y, r) {
    const rng = this.rng;
    const raw = Array.from({ length: 16 }, () => rng.range(0.8, 1.2));
    const rim = new Float32Array(16);
    for (let i = 0; i < 16; i++) rim[i] = (raw[(i + 15) % 16] + raw[i] * 2 + raw[(i + 1) % 16]) / 4;
    const g = [[], [], []];
    for (let k = Math.round(r * 1.1); k > 0; k--) {
      const a = rng.range(0, TAU), dd = r * rng.range(1.05, 1.95), s = rng.range(1.2, 3.5) * (r / 25 + 0.5);
      this.quad(g[rng.int(0, 2)], x + Math.cos(a) * dd, y + Math.sin(a) * dd, s, s * rng.range(0.6, 1), rng.range(0, TAU), s * 0.2);
    }
    this.d.craters.push({
      id: this.d.craters.length, x, y, r, rim, clods: g.map((a) => new Float32Array(a)), puddle: r > 22 && rng.chance(0.35),
      bb: bbCircle(x, y, r * 2.3),
    });
  }

  bags(cx, cy, r, facing, span, rows = 2) {
    const rng = this.rng;
    const set = { x: cx, y: cy, r: r + rows * 8, rows: [], centers: [], bb: bbCircle(cx, cy, r + rows * 8.5 + 10) };
    const layers = [];
    for (let row = rows - 1; row >= 0; row--) layers.push({ rr: r + row * 8.5, stag: row % 2 ? 0.5 : 0, h: 9 });
    layers.push({ rr: r + (rows - 1) * 4.25, stag: 0.25, h: 13, top: true });
    for (const L of layers) {
      const n = Math.max(2, Math.round((L.rr * span) / 12.5));
      const row = { h: L.h, base: [[], [], []], hi: [[], [], []], seams: [], polys: [] };
      for (let k = 0; k < n; k++) {
        if (L.top && rng.chance(0.35)) continue;
        if (L.stag && k === n - 1) continue;
        const a = facing - span / 2 + ((k + 0.5 + L.stag) / n) * span;
        const x = cx + Math.cos(a) * L.rr + rng.range(-0.8, 0.8), y = cy + Math.sin(a) * L.rr + rng.range(-0.8, 0.8);
        const ang = a + PI / 2 + rng.range(-0.12, 0.12);
        const w = rng.range(12, 14.5), h = rng.range(7, 8.6);
        const lvl = L.top ? rng.int(1, 2) : rng.int(0, 2);
        const P = octagon(x, y, w, h, ang);
        row.base[lvl].push(...P);
        row.polys.push(P);
        row.hi[lvl].push(...octagon(x + LIGHT_DIR.x * 0.9, y + LIGHT_DIR.y * 0.9, w * 0.7, h * 0.5, ang));
        const c = Math.cos(ang), s = Math.sin(ang), u = w * 0.32 * (rng.chance(0.5) ? 1 : -1);
        row.seams.push(x + c * u - s * h * 0.42, y + s * u + c * h * 0.42, x + c * u + s * h * 0.42, y + s * u - c * h * 0.42);
        if (!L.top) set.centers.push(x, y);
      }
      row.base = row.base.map((a) => new Float32Array(a));
      row.hi = row.hi.map((a) => new Float32Array(a));
      row.seams = new Float32Array(row.seams);
      set.rows.push(row);
    }
    this.d.bagSets.push(set);
  }

  // --------------------------------------------------------------- etapas
  roads() {
    const main = [[-80, 842], [300, 824], [650, 808], [950, 800], [1200, 800], [1450, 796], [1750, 782], [2100, 768], [2480, 756]];
    const ns = [[1212, -80], [1207, 380], [1200, 800], [1190, 1220], [1172, 1640], [1166, 1790]]; // desce até a praia (saída das dunas)
    this.road([[1215, 545], [1450, 425], [1750, 305], [1945, 268]], 16, 'dirt'); // estrada da fazenda
    this.road([[700, 806], [703, 930], [704, 992]], 15, 'dirt');                  // acesso à igreja
    this.mainRoad = this.road(main, 34, 'dirt');
    this.road(ns, 30, 'dirt');
    this.road(main, 30, 'cobble', (p) => p.x > 800 && p.x < 1640);
    this.road(ns, 26, 'cobble', (p) => p.y > 560 && p.y < 1050);
    this.d.square = { x: 1200, y: 800, r: 118, bb: bbCircle(1200, 800, 124) };
    this.d.fountain = { x: 1200, y: 800, r: 28, bb: bbCircle(1200, 800, 34) };
    this.rubbleAt(1224, 814, 11, [160, 154, 142]); // borda do chafariz desmoronada
  }

  house(o) {
    const rng = this.rng, d = this.d;
    const ca = Math.cos(o.ang), sa = Math.sin(o.ang);
    const toW = (lx, ly) => ({ x: o.x + lx * ca - ly * sa, y: o.y + lx * sa + ly * ca });
    const hw = o.w / 2, hh = o.h / 2, dmg = o.damage ?? 1; // 1 = ruína total (vilarejo); < 1 = cidade mais inteira
    const col = o.church ? CHURCH_COLOR : rng.pick(WALL_COLORS);
    const poly = [toW(-hw, -hh), toW(hw, -hh), toW(hw, hh), toW(-hw, hh)];
    const house = {
      id: d.houses.length, x: o.x, y: o.y, w: o.w, h: o.h, ang: o.ang, poly, col,
      floor: o.church ? 'stone' : rng.pick(['planks', 'tiles', 'stone', 'planks']), bb: bboxOf(poly, 2),
    };
    d.houses.push(house);
    const t = o.church ? 12 : 9;
    const baseH = o.church ? rng.range(80, 105) : rng.range(40, 66);

    // paredes externas: frente (-y local) com porta, buracos de explosão e colapsos
    const sides = [[-hw, -hh, hw, -hh, true], [hw, -hh, hw, hh, false], [hw, hh, -hw, hh, false], [-hw, hh, -hw, -hh, false]];
    for (const [ax, ay, bx, by, front] of sides) {
      const L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / L, uy = (by - ay) / L;
      let iv = [[0, L]];
      const cut = (c0, c1) => {
        iv = iv.flatMap(([u0, u1]) => (c1 <= u0 || c0 >= u1 ? [[u0, u1]] : [...(c0 > u0 ? [[u0, c0]] : []), ...(c1 < u1 ? [[c1, u1]] : [])]));
      };
      if (front) { const c = L * rng.range(0.3, 0.7); cut(c - 10, c + 10); }
      for (let k = Math.round(rng.int(0, o.church ? 3 : 2) * dmg); k > 0; k--) {
        const c = rng.range(0.12, 0.88) * L, w = rng.range(12, 34);
        cut(c - w / 2, c + w / 2);
      }
      if (rng.chance((o.church ? 0.25 : 0.32) * dmg)) {
        const keep = rng.range(0.25, 0.6) * L;
        if (rng.chance(0.5)) cut(keep, L + 1); else cut(-1, L - keep);
      }
      for (const [u0, u1] of iv) {
        if (u1 - u0 < 7) continue;
        const e0 = u0 < 0.5 ? -t / 2 : 0, e1 = u1 > L - 0.5 ? t / 2 : 0;
        const A = toW(ax + ux * (u0 + e0), ay + uy * (u0 + e0)), B = toW(ax + ux * (u1 + e1), ay + uy * (u1 + e1));
        this.wall(A, B, t, baseH * rng.range(0.5, 1) * (u1 - u0 < 24 ? 0.6 : 1), col);
      }
      // entulho nas brechas, caindo para fora
      const ox = uy, oy = -ux; // normal externa (local)
      let prev = 0;
      for (const [u0, u1] of [...iv, [L, L]]) {
        const gap = u0 - prev;
        if (gap > 12 && rng.chance(0.75)) {
          const gc = (prev + u0) / 2, off = rng.range(-3, 10);
          const p = toW(ax + ux * gc + ox * off, ay + uy * gc + oy * off);
          this.rubbleAt(p.x, p.y, Math.min(gap / 2, 15) + 3, col);
        }
        prev = u1;
      }
    }
    // parede interna com passagem
    if (!o.church && o.w > 90 && rng.chance(0.55)) {
      const px = rng.range(-0.2, 0.2) * o.w, g = rng.range(-hh * 0.35, hh * 0.35);
      const ih = baseH * rng.range(0.4, 0.8);
      if (g - 9 - (-hh + t / 2) > 8) this.wall(toW(px, -hh + t / 2), toW(px, g - 9), t * 0.8, ih, col);
      if (hh - t / 2 - (g + 9) > 8) this.wall(toW(px, g + 9), toW(px, hh - t / 2), t * 0.8, ih, col);
    }
    if (!o.church && rng.chance(0.55)) {
      const c = toW(rng.pick([-1, 1]) * (hw - 8), rng.range(-hh * 0.5, hh * 0.5));
      this.block(c.x, c.y, 15, o.ang, rng.range(85, 115), 'chimney', col);
    }
    if (o.church) {
      const c = toW(0, -hh - 22);
      this.block(c.x, c.y, 46, o.ang, 150, 'tower', col);
    }
    // interior destruído
    for (let k = Math.round(rng.int(3, o.church ? 9 : 6) * dmg); k > 0; k--) {
      const side = rng.int(0, 3), m = rng.range(8, 18);
      let lx, ly;
      if (side === 0) { lx = rng.range(-hw + 10, hw - 10); ly = -hh + m; }
      else if (side === 1) { lx = hw - m; ly = rng.range(-hh + 10, hh - 10); }
      else if (side === 2) { lx = rng.range(-hw + 10, hw - 10); ly = hh - m; }
      else { lx = -hw + m; ly = rng.range(-hh + 10, hh - 10); }
      const p = toW(lx, ly);
      this.rubbleAt(p.x, p.y, rng.range(9, 20), col);
    }
    if (rng.chance(0.6)) {
      const p = toW(rng.range(-hw * 0.4, hw * 0.4), rng.range(-hh * 0.4, hh * 0.4));
      this.rubbleAt(p.x, p.y, rng.range(12, 24), col);
    }
    for (let k = rng.int(2, 4); k > 0; k--) {
      const p = toW(rng.range(-hw * 0.6, hw * 0.6), rng.range(-hh * 0.6, hh * 0.6));
      const len = rng.range(26, Math.min(o.w, o.h) * 0.9);
      d.beams.push({ x: p.x, y: p.y, ang: rng.range(0, TAU), len, w: rng.range(4, 6.5), bb: bbCircle(p.x, p.y, len / 2 + 4) });
    }
    for (let k = rng.int(1, 3); k > 0; k--) {
      const p = toW(rng.range(-hw * 0.7, hw * 0.7), rng.range(-hh * 0.7, hh * 0.7));
      this.shardsAt(p.x, p.y, rng.range(10, 22), rng.int(10, 22));
    }
    if (o.burning || rng.chance(0.4)) {
      for (let k = rng.int(1, 3); k > 0; k--) {
        const p = toW(rng.range(-hw * 0.5, hw * 0.5), rng.range(-hh * 0.5, hh * 0.5)), r = rng.range(22, 45);
        d.scorches.push({ x: p.x, y: p.y, r, bb: bbCircle(p.x, p.y, r) });
      }
    }
    if (o.burning) {
      for (let k = o.church ? 2 : 1; k > 0; k--) {
        const p = toW(rng.range(-hw * 0.3, hw * 0.3), rng.range(-hh * 0.35, hh * 0.35));
        d.fires.push({ x: p.x, y: p.y, size: o.church ? 1.2 : rng.range(0.9, 1.1) });
      }
    }
    // quintal murado nos fundos
    if (o.garden) {
      const gx0 = -hw - 8, gx1 = hw + 8, gy0 = hh, gy1 = hh + o.garden;
      this.wallLine([toW(gx0, gy0 + 2), toW(gx0, gy1), toW(gx1, gy1), toW(gx1, gy0 + 2)], 13, 7, 0.22, col);
      for (let k = rng.int(1, 3); k > 0; k--) {
        const p = toW(rng.range(gx0 + 12, gx1 - 12), rng.range(gy0 + 14, gy1 - 12));
        this.bushAt(p.x, p.y, rng.range(7, 11));
      }
      if (rng.chance(0.5)) {
        const p = toW(rng.range(gx0 + 22, gx1 - 22), rng.range(gy0 + 22, gy1 - 16));
        this.tree(p.x, p.y, rng.range(15, 21), rng.int(0, 2), rng.chance(0.25));
      }
    }
    // entulho espalhado na rua
    for (let k = rng.int(3, 7); k > 0; k--) {
      const a = rng.range(0, TAU), dist = Math.max(hw, hh) + rng.range(6, 30);
      this.rubbleAt(o.x + Math.cos(a) * dist, o.y + Math.sin(a) * dist, rng.range(4, 8), col);
    }
  }

  village() {
    const N = PI, rng = this.rng;
    const list = [
      // x, y, w, h, ângulo, quintal, em chamas
      [985, 690, 120, 86, N, 0, 0], [845, 684, 104, 80, N, 80, 0], [700, 690, 96, 76, N, 70, 0],
      [1040, 565, 92, 78, N / 2, 0, 0], [1410, 688, 118, 88, N, 0, 1], [1560, 680, 100, 80, N, 80, 0],
      [1700, 668, 92, 74, N, 70, 0], [1395, 560, 86, 84, -N / 2, 0, 0],
      [990, 935, 118, 92, 0, 80, 0], [850, 945, 104, 84, 0, 90, 1], [1415, 930, 126, 92, 0, 0, 0],
      [1570, 940, 100, 84, 0, 80, 0], [1410, 1075, 90, 78, 0, 0, 0],
      [1975, 235, 150, 96, 0.04, 0, 0], [2078, 300, 64, 56, 0.25, 0, 0], // fazenda
    ];
    for (const [x, y, w, h, ang, garden, burning] of list) {
      this.house({ x, y, w, h, ang: ang + rng.range(-0.04, 0.04), garden, burning: !!burning });
    }
    this.house({ x: 700, y: 1120, w: 110, h: 170, ang: 0.01, church: true, burning: true });
    this.wallLine([{ x: 605, y: 985 }, { x: 605, y: 1250 }, { x: 775, y: 1250 }, { x: 775, y: 1090 }], 15, 8, 0.2, CHURCH_COLOR);
  }

  fieldWalls() {
    const P = (a) => a.map(([x, y]) => ({ x, y }));
    this.wallLine(P([[120, 610], [560, 640], [600, 760]]), 13, 7, 0.18, FIELD_WALL);
    this.wallLine(P([[1720, 1010], [2060, 1060]]), 13, 7, 0.2, FIELD_WALL);
    this.wallLine(P([[60, 895], [555, 876]]), 12, 7, 0.25, FIELD_WALL);
    this.wallLine(P([[1870, 150], [1870, 240]]), 13, 7, 0.1, FIELD_WALL);
    this.wallLine(P([[1870, 300], [1870, 370], [2070, 392]]), 13, 7, 0.15, FIELD_WALL);
  }

  hedge(raw) {
    const rng = this.rng;
    const pts = raw.map(([x, y]) => ({ x, y }));
    let bl = [], x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const flush = () => {
      if (bl.length > 6) {
        this.d.bushes.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, r: 10, h: 12, hedge: true, blobs: new Float32Array(bl), bb: { x0: x0 - 12, y0: y0 - 12, x1: x1 + 12, y1: y1 + 12 } });
      }
      bl = []; x0 = y0 = Infinity; x1 = y1 = -Infinity;
    };
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], L = Math.hypot(b.x - a.x, b.y - a.y);
      const ux = (b.x - a.x) / L, uy = (b.y - a.y) / L;
      for (let u = 0; u < L; u += rng.range(7, 10)) {
        if (rng.chance(0.012)) { flush(); u += rng.range(20, 34); continue; }
        const off = rng.range(-3, 3), x = a.x + ux * u - uy * off, y = a.y + uy * u + ux * off;
        if (this.roadDist(x, y) < 4) { flush(); continue; }
        bl.push(x, y, rng.range(6, 10));
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      }
    }
    flush();
  }

  hedges() {
    this.hedge([[60, 440], [400, 400], [820, 380], [1000, 260], [1060, 60]]);
    this.hedge([[1820, 600], [2120, 560]]);
    this.hedge([[1460, 1320], [1800, 1325], [2120, 1345]]);
    this.hedge([[240, 1120], [580, 1110]]);
  }

  sandbags() {
    this.bags(470, 812, 30, PI, 2.2);              // bloqueio oeste
    this.bags(1880, 776, 30, 0, 2.2);              // bloqueio leste
    this.bags(1207, 330, 28, -PI / 2, 2.2);        // bloqueio norte
    this.bags(1180, 1300, 28, PI / 2, 2.2);        // bloqueio sul
    this.bags(1295, 880, 22, PI / 4, 2.6);         // ninho de metralhadora na praça
    this.bags(560, 930, 24, PI * 0.9, 2.0);        // perto da igreja
    this.bags(1990, 420, 24, PI / 2, 2.2);         // fazenda
  }

  trench() {
    const rng = this.rng, x0 = 2196, segs = [[]];
    for (let y = 90, i = 0; y <= 1510; y += 62, i++) {
      if (Math.abs(y - 764) < 75) { if (segs[segs.length - 1].length) segs.push([]); continue; }
      segs[segs.length - 1].push({ x: x0 + (i % 2 ? 21 : -21) + rng.range(-4, 4), y: y + rng.range(-5, 5) });
    }
    for (const pts of segs) if (pts.length > 1) this.d.trenches.push({ pts, half: 10, bb: bboxOf(pts, 30) });
    this.bags(2214, 300, 16, 0, 1.5, 1);
    this.bags(2214, 1050, 16, 0, 1.5, 1);
    this.bags(2214, 1360, 16, 0, 1.5, 1);
  }

  fields() {
    const F = (kind, ang, pts) => {
      const poly = pts.map(([x, y]) => ({ x, y }));
      this.d.fields.push({ id: this.d.fields.length, kind, ang, poly, bb: bboxOf(poly, 6) });
    };
    F('plowed', 0.06, [[80, 80], [900, 60], [950, 330], [120, 380]]);
    F('wheat', -0.25, [[1300, 80], [1820, 70], [1790, 250], [1320, 330]]);
    F('wheat', 0.02, [[60, 905], [550, 886], [540, 1050], [60, 1080]]);
    F('plowed', 1.45, [[1480, 1360], [2120, 1370], [2110, 1560], [1460, 1560]]);
    F('meadow', 0.9, [[2270, 820], [2390, 820], [2390, 1560], [2270, 1560]]);
  }

  forests() {
    const rng = this.rng;
    // alameda de árvores ao sul da estrada principal
    for (const [a, b] of [[100, 640], [1720, 2140]]) {
      for (let x = a; x <= b; x += 62) {
        const y = this.roadY(x) + 54 + rng.range(-3, 3);
        if (!this.blocked(x, y, 10)) this.tree(x, y, rng.range(17, 22), 1, rng.chance(0.3));
      }
    }
    // pomar
    for (let gx = 0; gx < 6; gx++) {
      for (let gy = 0; gy < 6; gy++) {
        const x = 310 + gx * 54 + rng.range(-6, 6), y = 1180 + gy * 52 + rng.range(-6, 6);
        if (!this.blocked(x, y, 10)) this.tree(x, y, rng.range(14, 18), rng.chance(0.3) ? 2 : 0, rng.chance(0.3));
      }
    }
    const scatter = (x0, y0, x1, y1, tries, rMin, rMax, k, broken, pals) => {
      for (let i = 0; i < tries; i++) {
        const r = rng.range(rMin, rMax), x = rng.range(x0, x1), y = rng.range(y0, y1);
        if (this.blocked(x, y, r * 0.5) || this.inField(x, y) || this.roadDist(x, y) < r * 0.6 + 4 || this.nearTree(x, y, r, k)) continue;
        this.tree(x, y, r, rng.pick(pals), rng.chance(broken));
      }
    };
    scatter(20, 1120, 240, 1590, 60, 20, 30, 0.55, 0.12, [0, 1]);       // bosque oeste
    scatter(2265, 60, 2390, 720, 40, 20, 30, 0.55, 0.15, [0, 1, 2]);     // bosque nordeste
    scatter(1240, 1180, 1450, 1330, 18, 18, 26, 0.6, 0.2, [1, 2]);       // arvoredo sudeste
    scatter(40, 440, 1000, 600, 18, 16, 24, 0.8, 0.3, [0, 1, 3]);        // árvores esparsas
    scatter(30, 30, WORLD_W - 30, LAND_H - 30, 60, 15, 24, 0.9, 0.35, [0, 1, 2, 3]);
  }

  scatterBushes() {
    const rng = this.rng;
    for (let i = 0; i < 110; i++) {
      const r = rng.range(7, 13), x = rng.range(20, WORLD_W - 20), y = rng.range(20, LAND_H - 10);
      if (this.roadDist(x, y) < r + 2 || this.blocked(x, y, r) || (this.inField(x, y) && rng.chance(0.85)) || this.nearTree(x, y, r, 0.6)) continue;
      this.bushAt(x, y, r);
    }
    // arbustos encostados nos muros baixos
    const low = this.d.walls.filter((w) => w.t <= 8);
    for (let i = 0; i < 26 && low.length; i++) {
      const w = rng.pick(low), f = rng.next(), side = rng.chance(0.5) ? 1 : -1, r = rng.range(7, 11);
      const x = w.ax + (w.bx - w.ax) * f + w.nx * side * (w.t / 2 + r * 0.8), y = w.ay + (w.by - w.ay) * f + w.ny * side * (w.t / 2 + r * 0.8);
      if (this.roadDist(x, y) > r) this.bushAt(x, y, r);
    }
  }

  craters() {
    const rng = this.rng, d = this.d;
    let placed = 0;
    for (let k = 0; k < 140 && placed < 58; k++) {
      const big = rng.chance(0.12), r = big ? rng.range(32, 44) : rng.range(11, 28);
      let x, y;
      if (rng.chance(0.55)) { x = 1200 + rng.gauss() * 380; y = 800 + rng.gauss() * 300; }
      else { x = rng.range(60, WORLD_W - 60); y = rng.range(60, LAND_H - 40); }
      if (x < r || y < r || x > WORLD_W - r || y > LAND_H - r) continue;
      if (this.blocked(x, y, r + 4, { square: false })) continue;
      if (d.craters.some((c) => Math.hypot(c.x - x, c.y - y) < (c.r + r) * 0.6)) continue;
      if (this.nearTree(x, y, r, 0.5)) continue;
      this.craterAt(x, y, r);
      placed++;
    }
  }

  patches() {
    const rng = this.rng, d = this.d;
    const roadPts = d.roads.filter((r) => r.kind === 'dirt').flatMap((r) => r.pts);
    for (let i = 0; i < 26; i++) {
      const p = rng.pick(roadPts), r = rng.range(14, 40);
      d.patches.push({ x: p.x + rng.range(-30, 30), y: p.y + rng.range(-30, 30), r, kind: 'mud' });
    }
    for (let i = 0; i < 34; i++) {
      const a = rng.range(0, TAU), dist = rng.range(0, 600), r = rng.range(25, 70);
      d.patches.push({ x: 1200 + Math.cos(a) * dist, y: 800 + Math.sin(a) * dist * 0.7, r, kind: 'dirt' });
    }
    for (const f of d.fires) {
      for (let k = 0; k < 2; k++) d.patches.push({ x: f.x + rng.range(-40, 40), y: f.y + rng.range(-40, 40), r: rng.range(30, 60), kind: 'burn' });
    }
    for (const p of d.patches) p.bb = bbCircle(p.x, p.y, p.r);
  }

  blotches() {
    const rng = this.rng, d = this.d;
    const kinds = [[72, 86, 44], [122, 122, 70], [110, 92, 62], [88, 98, 52], [64, 74, 40]];
    for (let i = 0; i < 430; i++) {
      const x = rng.range(-50, WORLD_W + 50), y = rng.range(-50, LAND_H + 120), r = rng.range(40, 180);
      d.blotches.push({ x, y, r, c: rng.pick(kinds), a: rng.range(0.22, 0.5), bb: bbCircle(x, y, r) });
    }
    for (let i = 0; i < 80; i++) { // chão pisoteado no vilarejo
      const a = rng.range(0, TAU), dist = rng.range(0, 520), r = rng.range(50, 140);
      const x = 1200 + Math.cos(a) * dist, y = 800 + Math.sin(a) * dist * 0.7;
      d.blotches.push({ x, y, r, c: [110, 94, 66], a: rng.range(0.3, 0.5), bb: bbCircle(x, y, r) });
    }
  }

  poles() {
    const rng = this.rng, d = this.d;
    for (let x = 40; x < WORLD_W - 30; x += 104) {
      if (x > 690 && x < 1700) continue;
      if (Math.abs(x - 2200) < 50) continue;
      const px = x + rng.range(-4, 4), py = this.roadY(x) - 54 + rng.range(-3, 3);
      if (this.blocked(px, py, 6, { square: false })) continue;
      d.poles.push({ x: px, y: py, h: rng.range(78, 90), broken: rng.chance(0.22), ang: rng.range(0, TAU), bb: bbCircle(px, py, 80) });
    }
    for (let i = 1; i < d.poles.length; i++) {
      const a = d.poles[i - 1], b = d.poles[i];
      if (a.broken || b.broken || Math.hypot(b.x - a.x, b.y - a.y) > 130) continue;
      d.wires.push({ a, b, bb: bboxOf([a, b], 80) });
    }
  }

  // -------------------------------------------------------------- costa
  /**
   * Praia da Normandia: dunas (crista com casamata, ninhos de MG e trincheiras),
   * arame farpado no pé das dunas, quebra-mar baixo com brechas, ouriços checos
   * e crateras na areia seca, estacas com minas na areia molhada. As faixas de
   * desembarque (COAST.LANES) ficam livres de estacas para os barcos encalharem.
   */
  coast() {
    const rng = this.rng, d = this.d, lanes = COAST.LANES;
    const inLane = (x, m) => lanes.some((l) => Math.abs(x - l) < m);
    // montes de areia ao longo da crista
    for (let x = -40; x < WORLD_W + 60; x += rng.range(46, 78)) {
      const y = duneY(x) + rng.range(-8, 16), rx = rng.range(46, 86), ry = rng.range(20, 34);
      d.dunes.push({ x, y, rx, ry, a: rng.range(-0.16, 0.16), bb: bbCircle(x, y, rx + 8) });
    }
    // capim-das-dunas (cobertura leve nos tufos maiores)
    for (let i = 0; i < 420; i++) {
      const x = rng.range(0, WORLD_W), y0 = grassY(x) + 4, y1 = duneFootY(x) - 10;
      const y = rng.range(y0, y1), r = rng.range(3.5, 9);
      if (Math.abs(x - 1168) < 26) continue; // trilha da saída da praia
      d.marram.push({ x, y, r, n: (5 + r) | 0, seed: rng.int(1, 1e6), bb: bbCircle(x, y, r + 4) });
    }
    // defesas do Eixo na crista
    const crest = (x) => duneY(x) - 6;
    this.block(1336, crest(1336) - 4, 58, 0.03, 34, 'bunker', [156, 152, 140]);   // casamata (Tobruk)
    this.bags(1046, crest(1046) + 4, 24, PI / 2, 2.5);                              // ninho de MG oeste
    this.bags(1612, crest(1612) + 4, 24, PI / 2, 2.5);                              // ninho de MG leste
    const trench = (x0, x1) => {
      const pts = [];
      for (let x = x0, i = 0; x <= x1; x += 42, i++) pts.push({ x, y: crest(x) - 12 + (i % 2 ? 8 : -8) + rng.range(-3, 3) });
      d.trenches.push({ pts, half: 9, bb: bboxOf(pts, 30) });
    };
    trench(1396, 1560);
    trench(846, 984);
    for (const [x0, x1] of [[640, 1128], [1206, 1790]]) {                            // arame farpado (sanfona)
      let pts = [];
      for (let x = x0; x <= x1; x += 18) {
        if (rng.chance(0.03) && pts.length > 3) { d.barbed.push({ pts, bb: bboxOf(pts, 12) }); pts = []; x += rng.range(24, 40); continue; }
        pts.push({ x, y: duneFootY(x) + 10 + rng.range(-2, 2) });
      }
      if (pts.length > 1) d.barbed.push({ pts, bb: bboxOf(pts, 12) });
    }
    // quebra-mar baixo de pedra (cobertura pesada no alto da praia), brecha na saída
    const SW = [166, 160, 146];
    const wallPts = (x0, x1) => {
      const pts = [];
      for (let x = x0; x <= x1; x += 60) pts.push({ x, y: COAST.SEAWALL + 8 * Math.sin(x / 140) + 4 * Math.sin(x / 47) });
      return pts;
    };
    this.wallLine(wallPts(600, 1132), 16, 9, 0.18, SW);
    this.wallLine(wallPts(1204, 1820), 16, 9, 0.18, SW);
    // ouriços checos (cobertura leve) em duas fileiras desencontradas
    for (const [row, y0] of [[0, 1888], [1, 1952]]) {
      for (let x = 560 + row * 32; x < 1880; x += rng.range(56, 74)) {
        if (rng.chance(0.18)) continue;
        const y = y0 + rng.range(-12, 12);
        d.hedgehogs.push({ x, y, a: rng.range(0, PI), s: rng.range(9, 11.5), rust: rng.next(), bb: bbCircle(x, y, 40) });
      }
    }
    // estacas de madeira com minas Teller, inclinadas para o mar
    for (let x = 540; x < 1900; x += rng.range(38, 56)) {
      if (inLane(x, 52)) continue;
      const y = rng.range(wetY(x) + 14, shoreY(x) - 6);
      d.stakes.push({ x, y, a: PI / 2 + rng.range(-0.35, 0.35), len: rng.range(16, 22), mine: rng.chance(0.6), bb: bbCircle(x, y, 36) });
    }
    // crateras de bombardeio na areia
    let placed = 0;
    for (let k = 0; k < 90 && placed < 16; k++) {
      const x = rng.range(520, 1900), r = rng.range(12, 26);
      const y = rng.range(duneFootY(x) + r + 10, wetY(x) - r);
      if (Math.abs(y - COAST.SEAWALL) < r + 16) continue;
      if (d.hedgehogs.some((h) => Math.hypot(h.x - x, h.y - y) < r + 16)) continue;
      if (d.craters.some((c) => Math.hypot(c.x - x, c.y - y) < (c.r + r) * 0.9)) continue;
      this.craterAt(x, y, r);
      d.craters[d.craters.length - 1].sand = true;
      placed++;
    }
  }

  tracks() {
    const T = (raw) => {
      const pts = smoothPath(raw, 10);
      this.d.tracks.push({ pts, half: 11, bb: bboxOf(pts, 20) });
    };
    T([[2400, 1180], [2050, 1020], [1760, 880], [1560, 815]]);
    T([[150, 260], [420, 520], [640, 700], [860, 790]]);
    T([[1320, 1580], [1350, 1350], [1260, 1130], [1215, 960]]);
    T([[2480, 742], [2000, 752], [1650, 786]]);
    T([[1500, 80], [1560, 260], [1480, 420]]);
  }
}

/** kind: 'normandy' (vilarejo + costa do desembarque) | 'carentan' (cidade, rio e pântanos). */
export function generateMap(seed = 1944, kind = 'normandy') {
  const g = new Gen(seed);
  if (kind === 'carentan') return buildCarentan(g);
  g.d.kind = 'normandy';
  return g.run();
}
