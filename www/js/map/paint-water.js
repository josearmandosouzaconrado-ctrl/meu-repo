/*
 * map/paint-water.js — pintura (só no bake) da água do interior de Carentan:
 * pântanos alagados (água turva, reflexos do céu, capim emergindo), montículos
 * secos, rio Douve e canal (margens de lama, faixas de profundidade, correnteza),
 * o dique da estrada elevada, as pontes de pedra (sombra na água, tabuleiro,
 * remendo de pranchas na ponte dinamitada), a ferrovia e os juncos.
 * Pintura pura e determinística, como painters.js.
 */
import { hash2, TAU, bbHit, offsetLine, SUN } from '../engine.js';

function pathOf(pts, close = false) {
  const p = new Path2D();
  p.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) p.lineTo(pts[i].x, pts[i].y);
  if (close) p.closePath();
  return p;
}

function blobPath(x, y, r, seed, n = 16) {
  const p = new Path2D();
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU, k = 0.84 + hash2(seed, i % n, 431) * 0.26, px = x + Math.cos(a) * r * k, py = y + Math.sin(a) * r * k;
    if (i === 0) p.moveTo(px, py); else p.lineTo(px, py);
  }
  p.closePath();
  return p;
}

/** Pântano + montículos + rios + dique (antes das estradas). */
export function paintWater(ctx, d, q) {
  const w = d.water;
  if (!w) return;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // ---- pântanos alagados
  for (const m of w.marsh) {
    if (!bbHit(m.bb, q)) continue;
    const poly = m._p || (m._p = pathOf(m.poly, true));
    ctx.strokeStyle = 'rgba(66,60,40,0.55)'; ctx.lineWidth = 16; ctx.stroke(poly);   // lama da borda
    ctx.fillStyle = '#58624d'; ctx.fill(poly);
    ctx.save();
    ctx.clip(poly);
    ctx.strokeStyle = 'rgba(112,116,80,0.55)'; ctx.lineWidth = 26; ctx.stroke(poly); // raso perto da margem
    // manchas de profundidade (água mais escura) e de lodo claro
    for (let gy = Math.floor(q.y0 / 90) - 1; gy * 90 < q.y1 + 90; gy++) {
      for (let gx = Math.floor(q.x0 / 90) - 1; gx * 90 < q.x1 + 90; gx++) {
        const h = hash2(gx, gy, 432), x = (gx + hash2(gx, gy, 433)) * 90, y = (gy + hash2(gx, gy, 434)) * 90, r = 40 + h * 70;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        const c = h < 0.55 ? '52,66,62' : '120,118,84';
        g.addColorStop(0, `rgba(${c},${h < 0.55 ? 0.45 : 0.25})`); g.addColorStop(1, `rgba(${c},0)`);
        ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }
    // reflexos do céu (traços horizontais claros) e marolas
    const sky = new Path2D(), rip = new Path2D();
    for (let row = Math.floor(q.y0 / 8); row * 8 < q.y1 + 8; row++) {
      for (let seg = Math.floor(q.x0 / 44) - 1; seg * 44 < q.x1 + 44; seg++) {
        const h = hash2(seg, row, 435);
        if (h > 0.4) continue;
        const x = seg * 44 + h * 30, y = row * 8 + hash2(row, seg, 436) * 5, L = 10 + hash2(seg, row, 437) * 34;
        (h < 0.16 ? sky : rip).moveTo(x, y);
        (h < 0.16 ? sky : rip).lineTo(x + L, y + (h - 0.2) * 1.5);
      }
    }
    ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(196,206,200,0.2)'; ctx.stroke(sky);
    ctx.lineWidth = 1.1; ctx.strokeStyle = 'rgba(30,40,34,0.22)'; ctx.stroke(rip);
    // capim do pasto afogado emergindo em tufos
    const tuft = new Path2D(), tuftL = new Path2D();
    for (let gy = Math.floor(q.y0 / 14) - 1; gy * 14 < q.y1 + 14; gy++) {
      for (let gx = Math.floor(q.x0 / 14) - 1; gx * 14 < q.x1 + 14; gx++) {
        const h = hash2(gx, gy, 438);
        if (h > 0.34) continue;
        const x = (gx + hash2(gx, gy, 439)) * 14, y = (gy + hash2(gx, gy, 440)) * 14;
        for (let s = 0; s < 4; s++) {
          const a = -Math.PI / 2 + (hash2(gx + s, gy, 441) - 0.5) * 2.2, L = 2.5 + hash2(gx, gy + s, 442) * 4;
          const p = s & 1 ? tuftL : tuft;
          p.moveTo(x, y); p.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L);
        }
      }
    }
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = 'rgba(62,76,40,0.8)'; ctx.stroke(tuft);
    ctx.strokeStyle = 'rgba(132,140,84,0.6)'; ctx.stroke(tuftL);
    ctx.restore();
  }
  // ---- montículos secos (ilhas de pasto)
  for (const h of w.mounds) {
    if (!bbHit(h.bb, q)) continue;
    const p = h._p || (h._p = blobPath(h.x, h.y, h.r, h.seed));
    ctx.strokeStyle = 'rgba(72,64,42,0.7)'; ctx.lineWidth = 10; ctx.stroke(p);
    ctx.fillStyle = '#5e6a3a'; ctx.fill(p);
    const g = ctx.createRadialGradient(h.x - h.r * 0.3, h.y - h.r * 0.3, 0, h.x, h.y, h.r);
    g.addColorStop(0, 'rgba(150,150,96,0.35)'); g.addColorStop(0.7, 'rgba(90,100,56,0)'); g.addColorStop(1, 'rgba(40,46,26,0.35)');
    ctx.fillStyle = g; ctx.fill(p);
  }
  // ---- rio e canal: margens de lama → faixas de profundidade → correnteza
  for (const r of w.rivers) {
    if (!bbHit(r.bb, q)) continue;
    const p = r._p || (r._p = pathOf(r.pts));
    ctx.strokeStyle = 'rgba(62,72,40,0.6)'; ctx.lineWidth = r.half * 2 + 30; ctx.stroke(p);
    ctx.strokeStyle = '#5a5038'; ctx.lineWidth = r.half * 2 + 16; ctx.stroke(p);
    ctx.strokeStyle = '#4d5a4c'; ctx.lineWidth = r.half * 2 + 2; ctx.stroke(p);
    ctx.strokeStyle = '#41514a'; ctx.lineWidth = r.half * 1.55; ctx.stroke(p);
    ctx.strokeStyle = '#35453f'; ctx.lineWidth = r.half * 0.95; ctx.stroke(p);
    ctx.strokeStyle = '#2d3c38'; ctx.lineWidth = r.half * 0.4; ctx.stroke(p);
    if (!r._flow) {
      r._flow = [];
      for (let k = -3; k <= 3; k++) r._flow.push({ p: pathOf(offsetLine(r.pts, k * r.half * 0.26)), dash: [8 + hash2(k, r.seed, 443) * 30, 14 + hash2(r.seed, k, 444) * 40], off: hash2(k, k, 445) * 50 });
      r._bank = [-1, 1].map((s) => pathOf(offsetLine(r.pts, s * (r.half + 2))));
    }
    ctx.lineCap = 'butt';
    for (const f of r._flow) {
      ctx.setLineDash(f.dash); ctx.lineDashOffset = f.off;
      ctx.strokeStyle = 'rgba(176,196,190,0.12)'; ctx.lineWidth = 1.4; ctx.stroke(f.p);
    }
    ctx.setLineDash([]); ctx.lineDashOffset = 0;
    ctx.strokeStyle = 'rgba(200,210,196,0.2)'; ctx.lineWidth = 1.2;     // linha d'água brilhante
    for (const b of r._bank) ctx.stroke(b);
    ctx.lineCap = 'round';
  }
  // ---- dique: ombros gramados acima do alagado, pé úmido mais escuro
  for (const k of w.dikes) {
    if (!bbHit(k.bb, q)) continue;
    const p = k._p || (k._p = pathOf(k.pts));
    ctx.strokeStyle = 'rgba(44,48,30,0.55)'; ctx.lineWidth = k.half * 2 + 8; ctx.stroke(p);
    ctx.strokeStyle = '#5b6638'; ctx.lineWidth = k.half * 2 - 4; ctx.stroke(p);
    if (!k._lit) k._lit = pathOf(offsetLine(k.pts, -k.half * 0.62));
    ctx.strokeStyle = 'rgba(150,150,96,0.22)'; ctx.lineWidth = 10; ctx.stroke(k._lit);
  }
}

/** Pontes (depois das estradas): sombra na água, tabuleiro de pedra, pranchas. */
export function paintBridges(ctx, d, q) {
  const w = d.water;
  if (!w) return;
  for (const b of w.bridges) {
    if (!bbHit(b.bb, q)) continue;
    const L = b.len / 2, W = b.w / 2;
    ctx.save();
    ctx.translate(b.x, b.y);
    // sombra projetada na água (deslocada pela luz)
    ctx.save();
    ctx.translate(SUN.x * 14, SUN.y * 14);
    ctx.rotate(b.a);
    ctx.fillStyle = 'rgba(12,18,16,0.42)';
    ctx.fillRect(-L * 0.8, -W, L * 1.6, W * 2);
    ctx.restore();
    ctx.rotate(b.a);
    // pilares/cabeceiras (pedra escura) e tabuleiro
    ctx.fillStyle = '#5e5a50';
    ctx.fillRect(-L - 6, -W - 5, 18, W * 2 + 10);
    ctx.fillRect(L - 12, -W - 5, 18, W * 2 + 10);
    ctx.fillStyle = '#8e897b';
    ctx.fillRect(-L, -W, L * 2, W * 2);
    // juntas das lajes
    ctx.strokeStyle = 'rgba(60,56,48,0.45)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let u = -L + 9; u < L; u += 9) { ctx.moveTo(u, -W + 1); ctx.lineTo(u + (hash2(u, 3, 446) - 0.5) * 2, W - 1); }
    for (let v = -W + 13; v < W; v += 13) { ctx.moveTo(-L, v); ctx.lineTo(L, v); }
    ctx.stroke();
    // rodeiras de terra (a estrada continua por cima)
    ctx.fillStyle = 'rgba(110,94,66,0.35)';
    ctx.fillRect(-L, -14, L * 2, 9); ctx.fillRect(-L, 5, L * 2, 9);
    if (b.blown) {
      // trecho dinamitado remendado com pranchas pelos engenheiros
      const u0 = -L * 0.16, u1 = L * 0.44;
      ctx.fillStyle = '#20302c'; ctx.fillRect(u0 - 4, W * 0.15, u1 - u0 + 8, W * 0.85 + 2);
      for (let u = u0; u < u1; u += 5) {
        const h = hash2(u, 7, 447);
        ctx.fillStyle = h < 0.33 ? '#6b5236' : h < 0.66 ? '#7b5f3e' : '#5d4730';
        ctx.fillRect(u, -W + 2, 4.2, W * 2 - 6 - h * 10);
      }
      ctx.fillStyle = 'rgba(30,24,16,0.5)';
      ctx.fillRect(u0, -W + 2, u1 - u0, 2);
    }
    ctx.restore();
  }
}

/** Ferrovia: lastro, dormentes e trilhos. */
export function paintRails(ctx, d, q) {
  for (const r of d.rails || []) {
    if (!bbHit(r.bb, q)) continue;
    const p = r._p || (r._p = pathOf(r.pts));
    ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
    ctx.strokeStyle = 'rgba(52,48,40,0.4)'; ctx.lineWidth = 34; ctx.stroke(p);
    ctx.strokeStyle = '#6c665a'; ctx.lineWidth = 26; ctx.stroke(p);
    ctx.setLineDash([3.2, 5.6]);
    ctx.strokeStyle = '#3f3226'; ctx.lineWidth = 19; ctx.stroke(p);
    ctx.setLineDash([]);
    if (!r._rails) r._rails = [-1, 1].map((s) => [pathOf(offsetLine(r.pts, s * 5.5)), pathOf(offsetLine(r.pts, s * 5.5 - 0.7))]);
    for (const [a, b] of r._rails) {
      ctx.strokeStyle = '#2c2a26'; ctx.lineWidth = 2.4; ctx.stroke(a);
      ctx.strokeStyle = '#a7a59c'; ctx.lineWidth = 1; ctx.stroke(b);
    }
  }
}

/** Juncos na beira d'água (substitui o arbusto redondo). */
export function paintReed(ctx, b) {
  const n = 14 + ((b.r * 2) | 0);
  const dark = new Path2D(), lite = new Path2D();
  for (let k = 0; k < n; k++) {
    const a = hash2(k, b.x | 0, 448) * TAU, dd = b.r * Math.sqrt(hash2(b.y | 0, k, 449));
    const x = b.x + Math.cos(a) * dd, y = b.y + Math.sin(a) * dd;
    const la = -Math.PI / 2 - 0.6 + hash2(k, 3, 450) * 1.2, L = 5 + hash2(k, 4, 451) * 7;
    const p = k % 3 ? dark : lite;
    p.moveTo(x, y); p.lineTo(x + Math.cos(la) * L, y + Math.sin(la) * L);
  }
  ctx.lineCap = 'round';
  ctx.lineWidth = 1.5; ctx.strokeStyle = '#3d4a24'; ctx.stroke(dark);
  ctx.lineWidth = 1.1; ctx.strokeStyle = '#8c8a52'; ctx.stroke(lite);
}
