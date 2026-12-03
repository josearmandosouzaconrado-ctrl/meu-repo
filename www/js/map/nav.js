/*
 * map/nav.js — navegação em grade (A* com 8 direções, sem cortar quinas).
 * Pedidos entram numa fila e são resolvidos com ORÇAMENTO por quadro
 * (nós expandidos), de forma retomável: uma ordem para 10 soldados nunca
 * trava a thread principal. Buffers reutilizados (carimbo de geração), sem
 * alocações grandes por pedido. Caminho final suavizado por linha de visada.
 */
import { COVER } from './cover.js';

const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];

export class NavGrid {
  constructor(cover) {
    this.cov = cover;
    this.cols = cover.cols;
    this.rows = cover.rows;
    this.cell = cover.cell;
    const n = this.cols * this.rows;
    this.g = new Float32Array(n);
    this.parent = new Int32Array(n);
    this.seen = new Uint32Array(n);
    this.closed = new Uint32Array(n);
    this.heap = new Int32Array(n * 2);
    this.heapF = new Float32Array(n * 2);
    this.hn = 0;
    this.gen = 0;
    this.queue = [];
    this.job = null;
  }

  walkable(i, j) {
    return i >= 0 && j >= 0 && i < this.cols && j < this.rows && this.cov.data[j * this.cols + i] !== COVER.BLOCKED;
  }

  walkableAt(x, y) { return this.walkable(Math.floor(x / this.cell), Math.floor(y / this.cell)); }

  /** Linha livre de obstáculos (amostragem a cada 4 unidades, com folga lateral). */
  clear(x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy);
    if (L < 1) return true;
    const n = Math.ceil(L / 4), nx = (-dy / L) * 2.5, ny = (dx / L) * 2.5;
    for (let k = 1; k < n; k++) {
      const t = k / n, x = x0 + dx * t, y = y0 + dy * t;
      if (!this.walkableAt(x, y) || !this.walkableAt(x + nx, y + ny) || !this.walkableAt(x - nx, y - ny)) return false;
    }
    return true;
  }

  /** Enfileira um pedido. `cb(path|null)`; path = [{x,y}, ...] (sem o ponto inicial). */
  request(sx, sy, tx, ty, cb) {
    const job = { sx, sy, tx, ty, cb, cancelled: false };
    if (this.clear(sx, sy, tx, ty) && this.walkableAt(tx, ty)) {
      job.direct = true; // linha reta: resolve no próximo update sem A*
    }
    this.queue.push(job);
    return job;
  }

  cancel(job) { if (job) job.cancelled = true; }

  update(budget = 2500) {
    while (budget > 0) {
      if (!this.job) {
        const j = this.queue.shift();
        if (!j) return;
        if (j.cancelled) continue;
        if (j.direct) { j.cb([{ x: j.tx, y: j.ty }]); continue; }
        if (!this._start(j)) continue;
        this.job = j;
      }
      budget = this._step(budget);
    }
  }

  _nearestWalkable(i, j, r = 3) {
    if (this.walkable(i, j)) return j * this.cols + i;
    let best = -1, bd = Infinity;
    for (let dj = -r; dj <= r; dj++) {
      for (let di = -r; di <= r; di++) {
        if (!this.walkable(i + di, j + dj)) continue;
        const d = di * di + dj * dj;
        if (d < bd) { bd = d; best = (j + dj) * this.cols + i + di; }
      }
    }
    return best;
  }

  _start(job) {
    const c = this.cell;
    const s = this._nearestWalkable(Math.floor(job.sx / c), Math.floor(job.sy / c));
    const t = this._nearestWalkable(Math.floor(job.tx / c), Math.floor(job.ty / c));
    if (s < 0 || t < 0) { job.cb(null); return false; }
    job.s = s; job.t = t;
    job.ti = t % this.cols; job.tj = (t / this.cols) | 0;
    job.best = s; job.bestH = Infinity;
    this.gen++;
    this.hn = 0;
    this.g[s] = 0;
    this.seen[s] = this.gen;
    this.parent[s] = -1;
    this._push(s, this._h(s, job));
    return true;
  }

  _h(k, job) {
    const dx = Math.abs((k % this.cols) - job.ti), dy = Math.abs(((k / this.cols) | 0) - job.tj);
    return dx + dy + (Math.SQRT2 - 2) * Math.min(dx, dy);
  }

  _push(k, f) {
    let i = this.hn++;
    const H = this.heap, F = this.heapF;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (F[p] <= f) break;
      H[i] = H[p]; F[i] = F[p]; i = p;
    }
    H[i] = k; F[i] = f;
  }

  _pop() {
    const H = this.heap, F = this.heapF, top = H[0];
    const k = H[--this.hn], f = F[this.hn];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= this.hn) break;
      if (c + 1 < this.hn && F[c + 1] < F[c]) c++;
      if (F[c] >= f) break;
      H[i] = H[c]; F[i] = F[c]; i = c;
    }
    H[i] = k; F[i] = f;
    return top;
  }

  _step(budget) {
    const job = this.job, cols = this.cols, gen = this.gen;
    while (budget-- > 0) {
      if (this.hn === 0 || job.cancelled) { this._finish(job, job.cancelled ? -1 : job.best); return budget; }
      const k = this._pop();
      if (this.closed[k] === gen) continue;
      this.closed[k] = gen;
      if (k === job.t) { this._finish(job, k); return budget; }
      const h = this._h(k, job);
      if (h < job.bestH) { job.bestH = h; job.best = k; }
      const i = k % cols, j = (k / cols) | 0, gk = this.g[k];
      for (const [di, dj, cost] of DIRS) {
        const ni = i + di, nj = j + dj;
        if (!this.walkable(ni, nj)) continue;
        if (di && dj && (!this.walkable(i + di, j) || !this.walkable(i, j + dj))) continue;
        const nk = nj * cols + ni;
        if (this.closed[nk] === gen) continue;
        const ng = gk + cost;
        if (this.seen[nk] === gen && ng >= this.g[nk]) continue;
        this.seen[nk] = gen;
        this.g[nk] = ng;
        this.parent[nk] = k;
        this._push(nk, ng + this._h(nk, job));
      }
    }
    return 0;
  }

  _finish(job, end) {
    this.job = null;
    if (job.cancelled || end < 0) return;
    const c = this.cell, cols = this.cols, cells = [];
    for (let k = end; k !== -1 && k !== job.s; k = this.parent[k]) cells.push(k);
    cells.reverse();
    const pts = cells.map((k) => ({ x: ((k % cols) + 0.5) * c, y: (((k / cols) | 0) + 0.5) * c }));
    if (end === job.t && this.walkableAt(job.tx, job.ty)) {
      if (pts.length) pts[pts.length - 1] = { x: job.tx, y: job.ty };
      else pts.push({ x: job.tx, y: job.ty });
    }
    // suavização: pula pontos intermediários com linha livre
    const out = [];
    let ax = job.sx, ay = job.sy, i = 0;
    while (i < pts.length) {
      let far = i;
      for (let k = Math.min(pts.length - 1, i + 24); k > i; k--) {
        if (this.clear(ax, ay, pts[k].x, pts[k].y)) { far = k; break; }
      }
      out.push(pts[far]);
      ax = pts[far].x; ay = pts[far].y;
      i = far + 1;
    }
    job.cb(out.length ? out : null);
  }
}
