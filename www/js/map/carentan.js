/*
 * map/carentan.js — layout procedural de Carentan (junho de 1944).
 *
 * Norte → sul (y cresce para o sul):
 *   bocage seco (fazendas, cercas vivas; entrada aliada) → pântanos alagados
 *   pelos alemães, cortados pelo rio Douve e por um canal → a estrada elevada
 *   (dique com álamos) que os atravessa por duas pontes → a cidade: ruas de
 *   calçamento, a praça, a igreja de Notre-Dame com a torre, casas de pedra
 *   meio destruídas → a ferrovia e a estação ao sul (entrada do Eixo).
 *
 * Usa as primitivas do gerador principal (casas, muros, cercas vivas, sacos de
 * areia, árvores, crateras) — toda a aleatoriedade acontece aqui, uma vez.
 */
import { TAU, smoothPath, distToPolyline, pointInPoly, bboxOf, bbCircle } from '../engine.js';
import { buildWaterMask } from './water.js';

const PI = Math.PI;
const BRIDGE_STONE = [150, 146, 134];
const FIELD_WALL = [150, 144, 128];

/** Estrada elevada (dique) que liga o bocage à cidade. */
const CAUSEWAY = [[1178, -80], [1170, 180], [1186, 400], [1204, 620], [1196, 800], [1208, 1000], [1216, 1180], [1215, 1400], [1215, 1560], [1220, 1900], [1228, 2200], [1232, 2480]];
const DOUVE = [[-80, 500], [260, 548], [560, 512], [880, 566], [1204, 604], [1500, 574], [1820, 624], [2120, 588], [2480, 634]];
const CANAL = [[-80, 934], [420, 902], [820, 936], [1208, 906], [1620, 940], [2010, 908], [2480, 930]];
const MAIN_Y = 1560;   // rua principal (leste–oeste)

export const CARENTAN = {
  SQUARE: { x: 1215, y: 1560 },
  CHURCH: { x: 1480, y: 1452 },
  STATION: { x: 1600, y: 2058 },
  NORTH_FARM: { x: 640, y: 176 },
};

/** Polígono irregular: subdivide as arestas e desloca os pontos médios. */
function jagged(rng, raw, amp, rounds = 2) {
  let pts = raw.map(([x, y]) => ({ x, y }));
  for (let r = 0; r < rounds; r++) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      out.push(a);
      const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1, k = rng.range(-amp, amp) * (L / 400);
      out.push({ x: (a.x + b.x) / 2 - (dy / L) * k, y: (a.y + b.y) / 2 + (dx / L) * k });
    }
    pts = out;
    amp *= 0.55;
  }
  return pts;
}

export function buildCarentan(G) {
  const rng = G.rng, d = G.d;
  d.coast = false;
  d.kind = 'carentan';
  const w = (d.water = { rivers: [], marsh: [], mounds: [], dikes: [], bridges: [] });

  // ------------------------------------------------------------ água
  for (const [raw, half] of [[DOUVE, 34], [CANAL, 22]]) {
    const pts = smoothPath(raw, 10);
    w.rivers.push({ pts, half, bb: bboxOf(pts, half + 14), seed: rng.int(1, 1e6) });
  }
  const marshW = jagged(rng, [[-60, 372], [280, 336], [700, 368], [1108, 344], [1130, 700], [1124, 1160], [820, 1180], [420, 1148], [-60, 1176]], 120);
  const marshE = jagged(rng, [[1296, 352], [1720, 330], [2120, 364], [2460, 342], [2460, 1166], [2010, 1188], [1610, 1150], [1302, 1170]], 120);
  for (const poly of [marshW, marshE]) w.marsh.push({ poly, bb: bboxOf(poly, 8) });
  const wet = (x, y) => w.marsh.some((m) => pointInPoly(x, y, m.poly)) || w.rivers.some((r) => distToPolyline(x, y, r.pts) < r.half + 14);

  // estrada elevada (dique) + continuação dentro da cidade
  const cw = G.road(CAUSEWAY, 30, 'dirt');
  cw.dike = true;
  const dikePts = cw.pts.filter((p) => p.y > 300 && p.y < 1240);
  w.dikes.push({ pts: dikePts, half: 46, bb: bboxOf(dikePts, 50) });
  G.mainRoad = cw;

  // pontes: onde o dique cruza o Douve e o canal
  for (const r of w.rivers) {
    let best = null, bd = Infinity;
    for (let i = 1; i < cw.pts.length - 1; i++) {
      const p = cw.pts[i], dd = distToPolyline(p.x, p.y, r.pts);
      if (dd < bd) { bd = dd; best = i; }
    }
    const p = cw.pts[best], a0 = cw.pts[best - 1], a1 = cw.pts[best + 1];
    const a = Math.atan2(a1.y - a0.y, a1.x - a0.x), len = r.half * 2 + 34, bw = 78;
    const b = { x: p.x, y: p.y, a, len, w: bw, blown: r.half > 30, bb: bbCircle(p.x, p.y, len / 2 + bw) };
    w.bridges.push(b);
    // parapeitos de pedra (cobertura pesada; a ponte do Douve tem um trecho caído)
    const ca = Math.cos(a), sa = Math.sin(a);
    for (const side of [-1, 1]) {
      const v = side * (bw / 2 - 3);
      const P = (u) => ({ x: p.x + ca * u - sa * v, y: p.y + sa * u + ca * v });
      if (b.blown && side > 0) {
        G.wall(P(-len / 2), P(-len * 0.08), 6, 15, BRIDGE_STONE);
        G.wall(P(len * 0.22), P(len / 2), 6, 15, BRIDGE_STONE);
        G.rubbleAt(P(len * 0.07).x + ca * 4, P(len * 0.07).y + sa * 4, 7, BRIDGE_STONE);
      } else {
        G.wall(P(-len / 2), P(len / 2), 6, 15, BRIDGE_STONE);
      }
    }
  }

  // montículos secos no alagado (ilhas de pasto com árvores e ruínas)
  for (let k = 0, placed = 0; k < 80 && placed < 12; k++) {
    const x = rng.range(80, 2320), y = rng.range(420, 1120), r = rng.range(42, 78);
    if (!wet(x, y) || Math.abs(x - 1205) < 150 + r) continue;
    if (w.rivers.some((rv) => distToPolyline(x, y, rv.pts) < rv.half + r + 20)) continue;
    if (w.mounds.some((m) => Math.hypot(m.x - x, m.y - y) < m.r + r + 40)) continue;
    w.mounds.push({ x, y, r, seed: rng.int(1, 1e6), bb: bbCircle(x, y, r + 12) });
    placed++;
    if (rng.chance(0.7)) G.tree(x + rng.range(-r, r) * 0.3, y + rng.range(-r, r) * 0.3, rng.range(16, 22), rng.int(0, 2), rng.chance(0.3));
    if (rng.chance(0.5)) G.bushAt(x + rng.range(-r, r) * 0.4, y + rng.range(-r, r) * 0.4, rng.range(8, 12));
    if (rng.chance(0.3)) G.rubbleAt(x, y, rng.range(10, 16), FIELD_WALL);
  }

  // ------------------------------------------------------------ cidade
  const S = CARENTAN.SQUARE;
  G.road([[-80, MAIN_Y + 14], [400, MAIN_Y + 4], [800, MAIN_Y], [1215, MAIN_Y], [1640, MAIN_Y - 2], [2060, MAIN_Y + 10], [2480, MAIN_Y + 20]], 32, 'dirt');
  G.road([[640, MAIN_Y], [1215, MAIN_Y], [1880, MAIN_Y - 1]], 28, 'cobble');
  G.road([[1215, 1250], [1215, 1560], [1220, 1900], [1225, 2010]], 26, 'cobble');
  G.road([[760, 1322], [1215, 1318], [1700, 1324]], 21, 'cobble');
  G.road([[760, 1826], [1215, 1832], [1760, 1828]], 21, 'cobble');
  G.road([[900, 1300], [900, 1560], [906, 1980]], 21, 'cobble');
  G.road([[1612, 1300], [1606, 1560], [1610, 2010]], 21, 'cobble');
  G.road([[1610, 2010], [1600, 2090]], 18, 'dirt');                           // acesso à estação
  d.square = { x: S.x, y: S.y, r: 84, bb: bbCircle(S.x, S.y, 90) };
  d.fountain = { x: S.x, y: S.y, r: 24, bb: bbCircle(S.x, S.y, 30) };      // monumento aos mortos

  // igreja de Notre-Dame (torre a oeste, voltada para a rua)
  const C = CARENTAN.CHURCH;
  G.house({ x: C.x, y: C.y, w: 108, h: 186, ang: -PI / 2, church: true, burning: false, damage: 0.45 });

  // estação ferroviária ao sul
  const ST = CARENTAN.STATION;
  G.house({ x: ST.x, y: ST.y, w: 176, h: 70, ang: 0, garden: 0, burning: false, damage: 0.35 });

  // casas em fileiras ao longo das ruas (fachada voltada para a rua)
  const roadsAll = d.roads;
  const freeRect = (x, y, hw, hh, ang) => {
    const ca = Math.cos(ang), sa = Math.sin(ang);
    for (const [u, v] of [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const px = x + u * hw * ca - v * hh * sa, py = y + u * hw * sa + v * hh * ca;
      if (px < 30 || px > d.W - 30) return false;
      for (const r of roadsAll) {
        if (px < r.bb.x0 - 6 || px > r.bb.x1 + 6 || py < r.bb.y0 - 6 || py > r.bb.y1 + 6) continue;
        if (distToPolyline(px, py, r.pts) < r.half + 3) return false;
      }
      if (Math.hypot(px - S.x, py - S.y) < d.square.r + 8) return false;
      for (const h of d.houses) if (px > h.bb.x0 - 3 && px < h.bb.x1 + 3 && py > h.bb.y0 - 3 && py < h.bb.y1 + 3) return false;
    }
    return true;
  };
  const row = (a, b, base, half, side, vertical) => {
    let t = a + rng.range(0, 14);
    while (t < b) {
      const dp = rng.range(60, 80);
      const off = half + 8 + dp / 2;
      // fachada (−y local) para a rua: norte da rua → ang π; sul → 0; leste → −π/2; oeste → π/2
      const ang = vertical ? (side > 0 ? -PI / 2 : PI / 2) : (side < 0 ? PI : 0);
      let placed = 0;
      for (const wl of [rng.range(78, 118), rng.range(56, 74)]) {
        const x = vertical ? base + side * off : t + wl / 2, y = vertical ? t + wl / 2 : base + side * off;
        const hw = vertical ? dp / 2 : wl / 2, hh = vertical ? wl / 2 : dp / 2;
        if (freeRect(x, y, hw, hh, 0)) {
          if (!rng.chance(0.05)) G.house({ x, y, w: wl, h: dp, ang: ang + rng.range(-0.02, 0.02), garden: 0, burning: rng.chance(0.12), damage: rng.range(0.35, 0.8) });
          placed = wl;
          break;
        }
      }
      t += placed ? placed + rng.range(10, 20) : 18;
    }
  };
  row(660, 1860, MAIN_Y, 33, -1, false); row(660, 1860, MAIN_Y, 33, 1, false);
  row(780, 1690, 1320, 21, 1, false);
  row(780, 1740, 1829, 21, -1, false); row(780, 1740, 1829, 21, 1, false);
  row(1330, 1960, 900, 21, -1, true); row(1330, 1960, 900, 21, 1, true);
  row(1330, 1990, 1610, 21, 1, true); row(1330, 1990, 1610, 21, -1, true);
  row(1330, 1990, 1217, 31, -1, true); row(1330, 1990, 1217, 31, 1, true);

  // ferrovia Cherbourg–Paris ao sul (lastro, dormentes e trilhos)
  const rail = smoothPath([[-80, 2150], [600, 2136], [1200, 2140], [1800, 2128], [2480, 2146]], 10);
  d.rails = [{ pts: rail, bb: bboxOf(rail, 30) }];

  // ------------------------------------------------------------ bocage ao norte e ao sul
  const P = (a) => a.map(([x, y]) => ({ x, y }));
  G.house({ x: 640, y: 176, w: 140, h: 92, ang: 0.05, garden: 80, burning: true });     // fazenda norte (oeste)
  G.house({ x: 1760, y: 160, w: 120, h: 84, ang: -0.06, garden: 70, burning: false });  // fazenda norte (leste)
  G.house({ x: 1868, y: 232, w: 60, h: 52, ang: 0.2, garden: 0, burning: false });
  G.wallLine(P([[440, 300], [860, 312]]), 13, 7, 0.2, FIELD_WALL);
  G.hedge([[40, 330], [420, 318], [880, 322], [1120, 300]]);
  G.hedge([[1290, 300], [1640, 318], [2100, 306], [2380, 322]]);
  G.hedge([[960, 40], [990, 300]]);
  G.hedge([[1400, 30], [1380, 290]]);
  G.hedge([[300, 1250], [700, 1236], [760, 1460]]);
  G.hedge([[1800, 1250], [2200, 1270], [2380, 1240]]);
  G.hedge([[300, 1960], [740, 1990], [820, 2080]]);
  G.hedge([[1760, 1980], [2150, 2000], [2320, 1960]]);
  const F = (kind, ang, pts) => {
    const poly = pts.map(([x, y]) => ({ x, y }));
    d.fields.push({ id: d.fields.length, kind, ang, poly, bb: bboxOf(poly, 6) });
  };
  F('wheat', 0.1, [[60, 40], [900, 30], [920, 290], [80, 300]]);
  F('plowed', -0.2, [[1420, 30], [2360, 40], [2340, 280], [1440, 270]]);
  F('meadow', 0.4, [[80, 2200], [1100, 2190], [1100, 2380], [80, 2390]]);
  F('plowed', 1.2, [[1340, 2200], [2340, 2190], [2350, 2380], [1350, 2390]]);
  F('wheat', -0.1, [[1880, 1300], [2360, 1310], [2340, 1900], [1900, 1880]]);

  // defesas alemãs: trincheira na orla norte, ninhos de MG nas pontes e na praça
  const trench = (x0, x1, y0) => {
    const pts = [];
    for (let x = x0, i = 0; x <= x1; x += 44, i++) pts.push({ x, y: y0 + (i % 2 ? 9 : -9) + rng.range(-3, 3) });
    d.trenches.push({ pts, half: 9, bb: bboxOf(pts, 30) });
  };
  trench(860, 1150, 1248);
  trench(1290, 1580, 1252);
  G.bags(1262, 1040, 22, -PI / 2, 2.4);           // cabeceira sul da ponte do canal
  G.bags(1160, 1046, 22, -PI / 2, 2.4);
  G.bags(1300, 1500, 22, -PI * 0.75, 2.4);        // praça (MG)
  G.bags(1215, 1975, 28, PI / 2, 2.2);            // bloqueio sul
  G.bags(1215, 240, 26, -PI / 2, 2.2);            // posto aliado no bocage
  for (const [x, y] of [[1160, 680], [1250, 760]]) G.rubbleAt(x, y, 8, BRIDGE_STONE);

  // ------------------------------------------------------------ vegetação
  // álamos em fila nos ombros do dique
  for (let i = 4; i < dikePts.length - 2; i += 5) {
    const p = dikePts[i], q2 = dikePts[i + 1], a = Math.atan2(q2.y - p.y, q2.x - p.x);
    if (w.bridges.some((b) => Math.hypot(b.x - p.x, b.y - p.y) < b.len / 2 + 110)) continue;
    for (const s of [-1, 1]) {
      if (rng.chance(0.25)) continue;
      const x = p.x - Math.sin(a) * s * 40, y = p.y + Math.cos(a) * s * 40;
      G.tree(x, y, rng.range(13, 17), rng.int(0, 1), rng.chance(0.35));
    }
  }
  const scatter = (x0, y0, x1, y1, tries, rMin, rMax, broken, pals) => {
    for (let i = 0; i < tries; i++) {
      const r = rng.range(rMin, rMax), x = rng.range(x0, x1), y = rng.range(y0, y1);
      if (wet(x, y) || G.blocked(x, y, r * 0.5) || G.inField(x, y) || G.roadDist(x, y) < r * 0.6 + 4 || G.nearTree(x, y, r, 0.6)) continue;
      if (distToPolyline(x, y, rail) < 30) continue;
      G.tree(x, y, r, rng.pick(pals), rng.chance(broken));
    }
  };
  scatter(20, 20, 2380, 330, 50, 16, 26, 0.15, [0, 1]);         // bocage norte
  scatter(40, 1200, 640, 2120, 60, 16, 24, 0.25, [0, 1, 3]);    // pomares a oeste da cidade
  scatter(1900, 1200, 2380, 2120, 50, 16, 24, 0.25, [0, 1, 2]); // leste
  scatter(20, 2170, 2380, 2390, 30, 16, 26, 0.1, [0, 1]);       // além da ferrovia
  for (let gx = 0; gx < 5; gx++) {                                // pomar na entrada oeste
    for (let gy = 0; gy < 4; gy++) {
      const x = 300 + gx * 56 + rng.range(-6, 6), y = 1640 + gy * 54 + rng.range(-6, 6);
      if (!G.blocked(x, y, 10) && G.roadDist(x, y) > 20) G.tree(x, y, rng.range(14, 18), rng.chance(0.3) ? 2 : 0, rng.chance(0.25));
    }
  }
  for (let i = 0; i < 120; i++) {
    const r = rng.range(7, 12), x = rng.range(20, d.W - 20), y = rng.range(20, d.H - 20);
    if (wet(x, y) || G.roadDist(x, y) < r + 2 || G.blocked(x, y, r) || (G.inField(x, y) && rng.chance(0.85)) || G.nearTree(x, y, r, 0.6)) continue;
    G.bushAt(x, y, r);
  }
  // juncos nas margens (arbustos baixos, cobertura leve) — sobre o alagado raso
  for (let i = 0; i < 90; i++) {
    const r = rng.range(6, 10), x = rng.range(20, d.W - 20), y = rng.range(360, 1180);
    if (!wet(x, y) || Math.abs(x - 1205) < 70) continue;
    if (w.rivers.some((rv) => distToPolyline(x, y, rv.pts) < rv.half + 4)) continue;
    G.bushAt(x, y, r, 5);
    d.bushes[d.bushes.length - 1].reed = true;
  }

  // ------------------------------------------------------------ cicatrizes
  let placed = 0;
  for (let k = 0; k < 160 && placed < 46; k++) {
    const big = rng.chance(0.12), r = big ? rng.range(30, 40) : rng.range(11, 26);
    let x, y;
    if (rng.chance(0.5)) { x = 1215 + rng.gauss() * 360; y = 1500 + rng.gauss() * 300; }
    else { x = rng.range(60, d.W - 60); y = rng.range(60, d.H - 60); }
    if (x < r || y < r || x > d.W - r || y > d.H - r || wet(x, y)) continue;
    if (G.blocked(x, y, r + 4, { square: false }) || G.roadDist(x, y) < -8) continue;
    if (d.craters.some((c) => Math.hypot(c.x - x, c.y - y) < (c.r + r) * 0.6) || G.nearTree(x, y, r, 0.5)) continue;
    G.craterAt(x, y, r);
    placed++;
  }
  // manchas (lama nas estradas, terra no centro, queimado nos incêndios)
  const roadPts = d.roads.filter((r) => r.kind === 'dirt').flatMap((r) => r.pts);
  for (let i = 0; i < 26; i++) {
    const p = rng.pick(roadPts), r = rng.range(14, 40);
    d.patches.push({ x: p.x + rng.range(-30, 30), y: p.y + rng.range(-30, 30), r, kind: 'mud' });
  }
  for (let i = 0; i < 30; i++) {
    const a = rng.range(0, TAU), dist = rng.range(0, 560), r = rng.range(25, 70);
    d.patches.push({ x: S.x + Math.cos(a) * dist, y: S.y + Math.sin(a) * dist * 0.7, r, kind: 'dirt' });
  }
  for (const f of d.fires) for (let k = 0; k < 2; k++) d.patches.push({ x: f.x + rng.range(-40, 40), y: f.y + rng.range(-40, 40), r: rng.range(30, 60), kind: 'burn' });
  for (const p of d.patches) p.bb = bbCircle(p.x, p.y, p.r);
  const kinds = [[72, 86, 44], [122, 122, 70], [110, 92, 62], [88, 98, 52], [64, 74, 40]];
  for (let i = 0; i < 430; i++) {
    const x = rng.range(-50, d.W + 50), y = rng.range(-50, d.H + 50), r = rng.range(40, 180);
    d.blotches.push({ x, y, r, c: rng.pick(kinds), a: rng.range(0.22, 0.5), bb: bbCircle(x, y, r) });
  }
  for (let i = 0; i < 70; i++) {
    const a = rng.range(0, TAU), dist = rng.range(0, 520), r = rng.range(50, 140);
    const x = S.x + Math.cos(a) * dist, y = S.y + Math.sin(a) * dist * 0.6;
    d.blotches.push({ x, y, r, c: [110, 94, 66], a: rng.range(0.3, 0.5), bb: bbCircle(x, y, r) });
  }
  // postes telegráficos ao longo do dique
  for (let i = 2; i < dikePts.length; i += 7) {
    const p = dikePts[i];
    d.poles.push({ x: p.x + 30, y: p.y, h: rng.range(78, 90), broken: rng.chance(0.3), ang: rng.range(0, TAU), bb: bbCircle(p.x + 30, p.y, 80) });
  }
  for (let i = 1; i < d.poles.length; i++) {
    const a = d.poles[i - 1], b = d.poles[i];
    if (!a.broken && !b.broken && Math.hypot(b.x - a.x, b.y - a.y) < 150) d.wires.push({ a, b, bb: bboxOf([a, b], 80) });
  }
  // marcas de esteira na estrada sul
  for (const raw of [[[1232, 2480], [1226, 2200], [1222, 1960]], [[2480, 1580], [2000, 1572], [1700, 1566]]]) {
    const pts = smoothPath(raw, 10);
    d.tracks.push({ pts, half: 11, bb: bboxOf(pts, 20) });
  }

  w.grid = buildWaterMask(w, d.W, d.H);
  return d;
}
