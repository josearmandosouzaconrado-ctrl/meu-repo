/*
 * menu/art_map.js — mapa tático de papel da Normandia (pré-renderizado uma vez).
 *
 * Costa aproximada do Cotentin até o estuário do Sena em lon/lat reais, numa
 * projeção equiretangular simples. Papel envelhecido com dobras, grade de
 * coordenadas, relevo/bocage, rios, estradas, vilas, setores das praias e
 * anotações de lápis-cera do estado-maior (setas azuis da invasão, defesas
 * alemãs em vermelho e o objetivo circulado em OMAHA — alvo do zoom).
 */
import { makeCanvas, RNG, TAU } from '../engine.js';

export const MAP_W = 760, MAP_H = 500;   // mm
const FR = 30;                            // moldura (mm)
const LON0 = -1.98, LON1 = 0.30, LAT0 = 49.81, LAT1 = 48.88;
export const TYPE = "'Special Elite','Cutive Mono','serif-monospace','Courier Prime','Courier New',Courier,monospace";
const SERIF = "Georgia,'Noto Serif','Droid Serif','Times New Roman',serif";

/** lon/lat → mm no papel (origem no canto superior esquerdo do mapa). */
export function geo(lon, lat) {
  return [FR + ((lon - LON0) / (LON1 - LON0)) * (MAP_W - FR * 2), FR + ((LAT0 - lat) / (LAT0 - LAT1)) * (MAP_H - FR * 2)];
}

const COAST = [
  [-1.57, 48.86], [-1.585, 48.95], [-1.60, 49.02], [-1.59, 49.08], [-1.62, 49.14], [-1.65, 49.20], [-1.68, 49.26],
  [-1.74, 49.32], [-1.80, 49.37], [-1.82, 49.42], [-1.86, 49.48], [-1.88, 49.53], [-1.86, 49.57], [-1.88, 49.62],
  [-1.94, 49.67], [-1.95, 49.72], [-1.88, 49.725], [-1.80, 49.69], [-1.72, 49.68], [-1.65, 49.655], [-1.58, 49.65],
  [-1.50, 49.67], [-1.40, 49.70], [-1.30, 49.70], [-1.265, 49.695], [-1.25, 49.65], [-1.27, 49.60], [-1.29, 49.54],
  [-1.30, 49.50], [-1.25, 49.45], [-1.18, 49.41], [-1.13, 49.36], [-1.17, 49.33], [-1.13, 49.31], [-1.08, 49.33],
  [-1.05, 49.385], [-0.99, 49.40], [-0.92, 49.385], [-0.86, 49.365], [-0.78, 49.35], [-0.70, 49.345], [-0.62, 49.345],
  [-0.55, 49.34], [-0.47, 49.335], [-0.38, 49.325], [-0.30, 49.30], [-0.23, 49.285], [-0.19, 49.29], [-0.12, 49.29],
  [-0.05, 49.31], [0.03, 49.35], [0.10, 49.38], [0.18, 49.41], [0.24, 49.43], [0.30, 49.44],
];
const COAST_N = [[0.30, 49.47], [0.20, 49.47], [0.12, 49.48], [0.07, 49.51], [0.09, 49.56], [0.11, 49.62], [0.17, 49.68], [0.22, 49.71], [0.30, 49.74]];
const TOWNS = [
  ['Cherbourg', -1.62, 49.635, 2], ['Valognes', -1.47, 49.51, 1], ['Ste-Mère-Église', -1.32, 49.41, 1], ['Carentan', -1.25, 49.30, 1],
  ['Isigny', -1.10, 49.315, 1], ['Saint-Lô', -1.09, 49.115, 2], ['Bayeux', -0.70, 49.275, 1], ['Caen', -0.37, 49.18, 2],
  ['Villers-Bocage', -0.65, 49.08, 0], ['Lisieux', 0.23, 49.15, 1], ['Le Havre', 0.11, 49.49, 2], ['Coutances', -1.44, 49.05, 1],
  ['Périers', -1.41, 49.19, 0], ['Arromanches', -0.62, 49.335, 0], ['Ouistreham', -0.25, 49.275, 0], ['Vierville', -0.90, 49.37, 0],
];
const ROADS = [
  ['Cherbourg', 'Valognes', 'Ste-Mère-Église', 'Carentan', 'Isigny', 'Bayeux', 'Caen', 'Lisieux'],
  ['Saint-Lô', 'Bayeux'], ['Carentan', 'Périers', 'Coutances'], ['Saint-Lô', 'Isigny'], ['Caen', 'Villers-Bocage', 'Saint-Lô'],
  ['Caen', 'Ouistreham'], ['Bayeux', 'Arromanches'], ['Saint-Lô', 'Coutances'], ['Saint-Lô', 'Carentan'],
];
const RIVERS = [
  [[-1.13, 49.32], [-1.16, 49.27], [-1.12, 49.20], [-1.09, 49.12], [-1.06, 49.02], [-1.04, 48.90]],          // Vire
  [[-1.17, 49.32], [-1.25, 49.31], [-1.33, 49.34], [-1.41, 49.37], [-1.47, 49.43], [-1.52, 49.47]],          // Douve
  [[-1.20, 49.31], [-1.28, 49.26], [-1.33, 49.20], [-1.31, 49.12]],                                           // Taute
  [[-1.07, 49.33], [-0.98, 49.31], [-0.86, 49.30], [-0.74, 49.27], [-0.68, 49.24]],                          // Aure
  [[-0.22, 49.285], [-0.28, 49.23], [-0.36, 49.19], [-0.42, 49.12], [-0.47, 49.02], [-0.52, 48.90]],         // Orne
  [[-0.11, 49.29], [-0.08, 49.20], [-0.05, 49.10], [-0.02, 48.95]],                                           // Dives
  [[-0.44, 49.333], [-0.50, 49.26], [-0.56, 49.17], [-0.62, 49.10]],                                          // Seulles
  [[0.08, 49.37], [0.13, 49.27], [0.20, 49.17], [0.25, 49.05]],                                               // Touques
];
const BEACHES = [['UTAH', -1.18, 49.42, -1.23, 49.45], ['OMAHA', -0.86, 49.37, -0.93, 49.39], ['GOLD', -0.57, 49.345, -0.63, 49.35], ['JUNO', -0.43, 49.335, -0.47, 49.34], ['SWORD', -0.29, 49.30, -0.34, 49.32]];
export const OMAHA = geo(-0.875, 49.355);

function townAt(name) { const t = TOWNS.find((q) => q[0] === name); return geo(t[1], t[2]); }

function pathOf(g, pts, close, fresh = true) {
  if (fresh) g.beginPath();
  pts.forEach(([lo, la], i) => { const [x, y] = geo(lo, la); i ? g.lineTo(x, y) : g.moveTo(x, y); });
  if (close) g.closePath();
}

function landPath(g) {
  pathOf(g, COAST, false);
  let [x, y] = geo(LON1 + 0.05, 49.44); g.lineTo(x, y);
  [x, y] = geo(LON1 + 0.05, LAT1 - 0.05); g.lineTo(x, y);
  [x, y] = geo(-1.57, LAT1 - 0.05); g.lineTo(x, y);
  g.closePath();
  pathOf(g, COAST_N, false, false);
  [x, y] = geo(LON1 + 0.05, 49.84); g.lineTo(x, y);
  [x, y] = geo(LON1 + 0.05, 49.47); g.lineTo(x, y);
  g.closePath();
}

/** Traço de lápis-cera: várias passadas irregulares e translúcidas. */
function crayon(g, pts, color, w, rng, passes = 4) {
  g.strokeStyle = color; g.lineCap = 'round'; g.lineJoin = 'round';
  for (let p = 0; p < passes; p++) {
    g.globalAlpha = 0.28 + rng.next() * 0.2;
    g.lineWidth = w * (0.7 + rng.next() * 0.5);
    g.beginPath();
    pts.forEach(([x, y], i) => { const jx = x + rng.range(-0.6, 0.6), jy = y + rng.range(-0.6, 0.6); i ? g.lineTo(jx, jy) : g.moveTo(jx, jy); });
    g.stroke();
  }
  g.globalAlpha = 1;
}

function arrow(g, x0, y0, x1, y1, bend, color, w, rng) {
  const mx = (x0 + x1) / 2 + bend * (y1 - y0) * 0.25, my = (y0 + y1) / 2 - bend * (x1 - x0) * 0.25;
  const pts = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t;
    pts.push([a * x0 + b * mx + c * x1, a * y0 + b * my + c * y1]);
  }
  crayon(g, pts.slice(0, -1), color, w, rng);
  const [px, py] = pts[pts.length - 3], ang = Math.atan2(y1 - py, x1 - px), L = w * 3.4;
  g.fillStyle = color;
  for (let p = 0; p < 3; p++) {
    g.globalAlpha = 0.35 + rng.next() * 0.15;
    g.beginPath();
    g.moveTo(x1 + Math.cos(ang) * w * 0.8, y1 + Math.sin(ang) * w * 0.8);
    g.lineTo(x1 + Math.cos(ang + 2.6) * L + rng.range(-0.5, 0.5), y1 + Math.sin(ang + 2.6) * L);
    g.lineTo(x1 + Math.cos(ang - 2.6) * L, y1 + Math.sin(ang - 2.6) * L + rng.range(-0.5, 0.5));
    g.closePath(); g.fill();
  }
  g.globalAlpha = 1;
}

/**
 * Desenha o mapa em `k` px/mm. Devolve o canvas.
 */
export function buildMap(k = 2) {
  const W = MAP_W, H = MAP_H, c = makeCanvas(W * k, H * k), g = c.getContext('2d');
  const rng = new RNG(1944);
  g.scale(k, k);

  // --- papel
  g.fillStyle = '#e6dcc0'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 2600; i++) {                     // fibras e manchas do papel
    const x = rng.range(0, W), y = rng.range(0, H), r = rng.range(1, 9);
    g.fillStyle = rng.chance(0.5) ? `rgba(255,250,232,${rng.range(0.03, 0.1)})` : `rgba(140,110,60,${rng.range(0.02, 0.06)})`;
    g.beginPath(); g.ellipse(x, y, r, r * rng.range(0.4, 1), rng.range(0, 3), 0, TAU); g.fill();
  }

  // --- mar: tom azul-acinzentado, linhas de batimetria e hachura
  const ix0 = FR, iy0 = FR, iw = W - FR * 2, ih = H - FR * 2;
  g.save();
  g.beginPath(); g.rect(ix0, iy0, iw, ih); g.clip();
  g.fillStyle = '#b9c4bb'; g.fillRect(ix0, iy0, iw, ih);
  g.strokeStyle = 'rgba(70,95,105,0.16)'; g.lineWidth = 0.35;
  for (let y = iy0 + 2; y < iy0 + ih; y += 2.6) {
    g.beginPath();
    for (let x = ix0; x <= ix0 + iw; x += 8) g.lineTo(x, y + Math.sin(x * 0.07 + y * 0.3) * 0.5);
    g.stroke();
  }
  // linhas de profundidade (contornos deslocados da costa)
  for (let d = 1; d <= 3; d++) {
    g.save(); g.translate(0, -d * 9); g.strokeStyle = `rgba(60,90,110,${0.3 - d * 0.06})`; g.lineWidth = 0.5;
    g.setLineDash([3, 2.2]); pathOf(g, COAST.slice(20), false); g.stroke(); g.restore();
  }
  g.setLineDash([]);

  // --- terra
  landPath(g);
  g.fillStyle = '#e1d6b4'; g.fill();
  g.save(); landPath(g); g.clip();
  for (let i = 0; i < 520; i++) {                     // relevo: manchas de colinas
    const x = rng.range(ix0, ix0 + iw), y = rng.range(iy0, iy0 + ih), r = rng.range(8, 34);
    g.fillStyle = rng.chance(0.6) ? `rgba(150,140,90,${rng.range(0.04, 0.09)})` : `rgba(120,140,80,${rng.range(0.04, 0.08)})`;
    g.beginPath(); g.ellipse(x, y, r, r * rng.range(0.5, 1), rng.range(0, 3), 0, TAU); g.fill();
  }
  // bocage: sebes como pequenos traços verdes
  g.strokeStyle = 'rgba(80,110,60,0.35)'; g.lineWidth = 0.45;
  for (let i = 0; i < 2400; i++) {
    const x = rng.range(ix0, ix0 + iw), y = rng.range(iy0 + 60, iy0 + ih), a = rng.range(0, TAU), l = rng.range(2, 5);
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a + 0.8) * l, y + Math.sin(a + 0.8) * l, x + Math.cos(a) * l * 1.6, y + Math.sin(a) * l * 1.6); g.stroke();
  }
  // florestas (Cerisy, Saint-Sever, Grimbosq…)
  for (const [lo, la, r] of [[-0.88, 49.19, 16], [-1.0, 48.95, 12], [-0.45, 49.04, 9], [-1.55, 49.36, 9], [-0.06, 49.06, 10]]) {
    const [x, y] = geo(lo, la);
    for (let i = 0; i < 70; i++) {
      const a = rng.range(0, TAU), d = Math.sqrt(rng.next()) * r;
      g.fillStyle = `rgba(70,105,55,${rng.range(0.25, 0.45)})`;
      g.beginPath(); g.arc(x + Math.cos(a) * d * 1.4, y + Math.sin(a) * d, rng.range(1.2, 2.6), 0, TAU); g.fill();
    }
  }
  // pântanos inundados (Douve/Merderet): tracinhos azuis
  g.strokeStyle = 'rgba(70,105,140,0.45)'; g.lineWidth = 0.5;
  for (let i = 0; i < 160; i++) {
    const [x, y] = geo(rng.range(-1.42, -1.15), rng.range(49.28, 49.40));
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + 3, y); g.stroke();
  }
  g.restore();

  // --- litoral: sombra interna, linha de costa e praias
  g.strokeStyle = 'rgba(60,90,110,0.35)'; g.lineWidth = 3; pathOf(g, COAST, false); g.stroke(); pathOf(g, COAST_N, false); g.stroke();
  g.strokeStyle = '#2e2a22'; g.lineWidth = 0.9; pathOf(g, COAST, false); g.stroke(); pathOf(g, COAST_N, false); g.stroke();
  for (const [lo, la] of [[-1.15, 49.50], [-1.14, 49.495]]) { const [x, y] = geo(lo, la); g.fillStyle = '#2e2a22'; g.beginPath(); g.arc(x, y, 1.1, 0, TAU); g.fill(); }

  // rios
  g.strokeStyle = 'rgba(55,95,135,0.85)'; g.lineJoin = 'round';
  for (const r of RIVERS) { g.lineWidth = 0.9; pathOf(g, r, false); g.stroke(); }
  // estradas (traço duplo marrom-avermelhado)
  for (const route of ROADS) {
    const pts = route.map(townAt);
    for (const [w, col] of [[1.8, 'rgba(120,60,40,0.75)'], [0.8, '#efe2c2']]) {
      g.strokeStyle = col; g.lineWidth = w; g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
    }
  }
  // vilas
  g.textBaseline = 'middle';
  for (const [name, lo, la, size] of TOWNS) {
    const [x, y] = geo(lo, la), s = 1.6 + size * 1.1;
    g.fillStyle = '#2b251c';
    if (size === 2) { g.fillRect(x - s, y - s, s * 2, s * 2); g.fillStyle = '#e6dcc0'; g.fillRect(x - s * 0.45, y - s * 0.45, s * 0.9, s * 0.9); }
    else { g.beginPath(); g.arc(x, y, s * 0.8, 0, TAU); g.fill(); }
    g.fillStyle = '#2b251c';
    g.font = `${size === 2 ? 'bold ' : ''}${6 + size * 1.4}px ${SERIF}`;
    const left = x > W - FR - 60;
    g.textAlign = left ? 'right' : 'left';
    g.fillText(name, left ? x - s - 2 : x + s + 2, y - 0.5);
  }
  g.restore(); // fim do clip interno

  // --- grade de coordenadas e moldura
  g.strokeStyle = 'rgba(60,50,35,0.25)'; g.lineWidth = 0.35;
  g.font = `5.5px ${TYPE}`; g.fillStyle = '#3a3226'; g.textAlign = 'center';
  for (let lo = -1.8; lo <= 0.21; lo += 0.2) {
    const [x] = geo(lo, 49); g.beginPath(); g.moveTo(x, FR); g.lineTo(x, H - FR); g.stroke();
    const lab = `${Math.abs(lo).toFixed(1)}°${lo < 0 ? 'O' : 'L'}`;
    g.fillText(lab, x, FR - 5); g.fillText(lab, x, H - FR + 6);
  }
  g.textAlign = 'right';
  for (let la = 48.9; la <= 49.81; la += 0.1) {
    const [, y] = geo(0, la); g.beginPath(); g.moveTo(FR, y); g.lineTo(W - FR, y); g.stroke();
    g.fillText(`${la.toFixed(1)}°N`, FR - 3, y);
  }
  g.strokeStyle = '#2b251c'; g.lineWidth = 1.4; g.strokeRect(FR, FR, W - FR * 2, H - FR * 2);
  g.lineWidth = 0.4; g.strokeRect(FR - 4, FR - 4, W - FR * 2 + 8, H - FR * 2 + 8);
  // escala alternada na moldura
  for (let x = FR, i = 0; x < W - FR; x += 20, i++) { g.fillStyle = i % 2 ? '#e6dcc0' : '#2b251c'; g.fillRect(x, FR - 4, Math.min(20, W - FR - x), 2.6); g.fillRect(x, H - FR + 1.4, Math.min(20, W - FR - x), 2.6); }

  // --- rótulos do mar
  g.textAlign = 'center';
  g.fillStyle = 'rgba(40,70,90,0.75)';
  g.font = `italic 15px ${SERIF}`;
  let [x, y] = geo(-0.85, 49.66); g.save(); g.translate(x, y); g.fillText('L A   M A N C H E', 0, 0); g.restore();
  g.font = `italic 9px ${SERIF}`;
  [x, y] = geo(-0.22, 49.47); g.fillText('Baie de Seine', x, y);
  [x, y] = geo(-1.72, 49.12); g.save(); g.translate(x, y); g.rotate(-1.2); g.fillText('Golfe de Saint-Malo', 0, 0); g.restore();

  // --- anotações do estado-maior (lápis-cera)
  const blue = '#1f4fa8', red = '#b4221c';
  // linha de defesa alemã (Muralha do Atlântico): vermelho dentado logo atrás da costa
  const wall = COAST.slice(28, 48).map(([lo, la]) => geo(lo, la - 0.03));
  crayon(g, wall, red, 1.6, rng, 3);
  g.strokeStyle = red; g.globalAlpha = 0.55; g.lineWidth = 0.9;
  for (let i = 0; i < wall.length - 1; i++) {
    const [ax, ay] = wall[i], [bx, by] = wall[i + 1], mx = (ax + bx) / 2, my = (ay + by) / 2, a = Math.atan2(by - ay, bx - ax) + Math.PI / 2;
    g.beginPath(); g.moveTo(mx, my); g.lineTo(mx + Math.cos(a) * 3.4, my + Math.sin(a) * 3.4); g.stroke();
  }
  g.globalAlpha = 1;
  // setas azuis da invasão, do mar para as praias
  BEACHES.forEach(([name, lo, la], i) => {
    const [bx, by] = geo(lo, la), sx = bx + (i - 2) * 6, sy = 60 + (i % 2) * 8;
    arrow(g, sx, sy, bx, by - 5, (i - 2) * 0.25, blue, 2.6, rng);
  });
  // rótulos das praias (setores)
  BEACHES.forEach(([name, , , lo, la]) => {
    const [bx, by] = geo(lo, la);
    g.font = `bold 9px ${TYPE}`; g.textAlign = 'center';
    g.fillStyle = 'rgba(230,220,192,0.75)'; g.fillRect(bx - name.length * 3.2 - 2, by - 12, name.length * 6.4 + 4, 9);
    g.fillStyle = blue; g.fillText(name, bx, by - 7.5);
  });
  // paraquedistas: elipses tracejadas + símbolo
  for (const [lo, la, rx, ry] of [[-1.30, 49.39, 26, 14], [-0.20, 49.22, 18, 12]]) {
    const [cx, cy] = geo(lo, la);
    g.strokeStyle = blue; g.globalAlpha = 0.65; g.lineWidth = 1.3; g.setLineDash([4, 3]);
    g.beginPath(); g.ellipse(cx, cy, rx, ry, -0.2, 0, TAU); g.stroke(); g.setLineDash([]);
    g.lineWidth = 1; g.beginPath(); g.arc(cx, cy - 2, 5, Math.PI, 0); g.stroke();
    for (const d of [-5, 0, 5]) { g.beginPath(); g.moveTo(cx + d, cy - 2); g.lineTo(cx, cy + 5); g.stroke(); }
    g.globalAlpha = 1;
  }
  // posições alemãs (X vermelhos) no interior
  for (const [lo, la] of [[-1.2, 49.36], [-0.98, 49.36], [-0.80, 49.33], [-0.52, 49.31], [-0.38, 49.28], [-0.62, 49.21], [-0.40, 49.20]]) {
    const [px, py] = geo(lo, la);
    crayon(g, [[px - 3.5, py - 3.5], [px + 3.5, py + 3.5]], red, 1.4, rng, 2);
    crayon(g, [[px + 3.5, py - 3.5], [px - 3.5, py + 3.5]], red, 1.4, rng, 2);
  }
  // objetivo: OMAHA circulado à mão
  const [ox, oy] = OMAHA;
  g.strokeStyle = red; g.lineCap = 'round';
  for (let p = 0; p < 3; p++) {
    g.globalAlpha = 0.45; g.lineWidth = 1.8 + p * 0.3;
    g.beginPath();
    for (let a = -0.4; a <= TAU + 0.3; a += 0.12) {
      const r = 21 + Math.sin(a * 3 + p) * 1.5 + p * 0.6;
      const px = ox + Math.cos(a) * r * 1.35, py = oy + Math.sin(a) * r;
      a <= -0.39 ? g.moveTo(px, py) : g.lineTo(px, py);
    }
    g.stroke();
  }
  g.globalAlpha = 0.85; g.fillStyle = red; g.font = `bold 8.5px ${TYPE}`; g.textAlign = 'left';
  g.save(); g.translate(ox + 22, oy - 34); g.rotate(-0.06); g.fillText('OBJETIVO — 6/6 · H', 0, 0); g.font = `7px ${TYPE}`; g.fillText('116º RCT · 1ª DIV.', 0, 9); g.restore();
  g.globalAlpha = 1;

  // --- cartucho do título (canto inferior direito, sobre a terra)
  const cw = 196, ch = 74, cx0 = W - FR - cw - 8, cy0 = H - FR - ch - 8;
  g.fillStyle = 'rgba(238,230,206,0.96)'; g.fillRect(cx0, cy0, cw, ch);
  g.strokeStyle = '#2b251c'; g.lineWidth = 1; g.strokeRect(cx0, cy0, cw, ch); g.lineWidth = 0.4; g.strokeRect(cx0 + 3, cy0 + 3, cw - 6, ch - 6);
  g.fillStyle = '#211c14'; g.textAlign = 'center';
  g.font = `bold 13px ${TYPE}`; g.fillText('NORMANDIA', cx0 + cw / 2, cy0 + 17);
  g.font = `7px ${TYPE}`; g.fillText('OPERAÇÃO OVERLORD · NETUNO', cx0 + cw / 2, cy0 + 30);
  g.fillText('FOLHA 1 — CALVADOS / MANCHE', cx0 + cw / 2, cy0 + 40);
  g.fillText('ESCALA 1:250.000', cx0 + cw / 2, cy0 + 50);
  for (let i = 0; i < 5; i++) { g.fillStyle = i % 2 ? '#e6dcc0' : '#2b251c'; g.fillRect(cx0 + 48 + i * 20, cy0 + 57, 20, 3); }
  g.strokeStyle = '#2b251c'; g.lineWidth = 0.4; g.strokeRect(cx0 + 48, cy0 + 57, 100, 3);
  g.font = `5px ${TYPE}`; g.fillStyle = '#2b251c'; g.fillText('0          10          20 km', cx0 + cw / 2, cy0 + 67);
  // carimbo ULTRASSECRETO
  g.save(); g.translate(cx0 - 52, cy0 + 38); g.rotate(-0.16);
  g.globalAlpha = 0.62; g.strokeStyle = red; g.fillStyle = red; g.lineWidth = 1.6;
  g.strokeRect(-56, -12, 112, 24); g.lineWidth = 0.6; g.strokeRect(-53, -9, 106, 18);
  g.font = `bold 11px ${TYPE}`; g.fillText('ULTRASSECRETO', 0, 1);
  g.font = `5px ${TYPE}`; g.fillText('BIGOT · NÃO REPRODUZIR', 0, 8);
  g.restore(); g.globalAlpha = 1;

  // rosa dos ventos (canto superior esquerdo do mar)
  g.save(); g.translate(FR + 46, FR + 48);
  g.strokeStyle = '#2b251c'; g.lineWidth = 0.6;
  g.beginPath(); g.arc(0, 0, 20, 0, TAU); g.stroke(); g.beginPath(); g.arc(0, 0, 16, 0, TAU); g.stroke();
  for (let i = 0; i < 8; i++) {
    g.save(); g.rotate((i * TAU) / 8);
    const L = i % 2 ? 13 : 25;
    g.fillStyle = '#2b251c'; g.beginPath(); g.moveTo(0, -L); g.lineTo(3, 0); g.lineTo(0, 0); g.fill();
    g.fillStyle = '#e6dcc0'; g.beginPath(); g.moveTo(0, -L); g.lineTo(-3, 0); g.lineTo(0, 0); g.fill(); g.stroke();
    g.restore();
  }
  g.font = `bold 8px ${SERIF}`; g.fillStyle = '#2b251c'; g.textAlign = 'center'; g.fillText('N', 0, -30);
  g.restore();

  // --- envelhecimento: dobras, mancha de café, bordas
  const fold = (x0, y0, x1, y1) => {
    g.lineWidth = 1.2; g.strokeStyle = 'rgba(90,70,40,0.16)'; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    g.lineWidth = 0.8; g.strokeStyle = 'rgba(255,250,235,0.35)';
    g.beginPath(); g.moveTo(x0 + (y1 !== y0 ? 1.2 : 0), y0 + (y1 === y0 ? 1.2 : 0)); g.lineTo(x1 + (y1 !== y0 ? 1.2 : 0), y1 + (y1 === y0 ? 1.2 : 0)); g.stroke();
  };
  fold(W / 3, 0, W / 3, H); fold((W * 2) / 3, 0, (W * 2) / 3, H); fold(0, H / 2, W, H / 2);
  for (const [fx, fy] of [[W / 3, H / 2], [(W * 2) / 3, H / 2]]) {    // desgaste no cruzamento das dobras
    const gr = g.createRadialGradient(fx, fy, 0, fx, fy, 14);
    gr.addColorStop(0, 'rgba(255,250,235,0.35)'); gr.addColorStop(1, 'rgba(255,250,235,0)');
    g.fillStyle = gr; g.fillRect(fx - 14, fy - 14, 28, 28);
  }
  // anel de café
  const [kx, ky] = [W * 0.83, H * 0.26];
  for (let p = 0; p < 3; p++) {
    g.strokeStyle = `rgba(120,70,25,${0.12 + p * 0.04})`; g.lineWidth = 2.2 - p * 0.6;
    g.beginPath(); g.arc(kx + p * 0.4, ky, 34 - p * 0.6, 0.3 + p * 0.2, TAU - 0.4); g.stroke();
  }
  g.fillStyle = 'rgba(140,90,40,0.06)'; g.beginPath(); g.arc(kx, ky, 33, 0, TAU); g.fill();
  // bordas escurecidas e gastas
  const eg = g.createLinearGradient(0, 0, 0, H);
  eg.addColorStop(0, 'rgba(110,80,40,0.22)'); eg.addColorStop(0.06, 'rgba(110,80,40,0)'); eg.addColorStop(0.94, 'rgba(110,80,40,0)'); eg.addColorStop(1, 'rgba(110,80,40,0.25)');
  g.fillStyle = eg; g.fillRect(0, 0, W, H);
  const eg2 = g.createLinearGradient(0, 0, W, 0);
  eg2.addColorStop(0, 'rgba(110,80,40,0.2)'); eg2.addColorStop(0.04, 'rgba(110,80,40,0)'); eg2.addColorStop(0.96, 'rgba(110,80,40,0)'); eg2.addColorStop(1, 'rgba(110,80,40,0.22)');
  g.fillStyle = eg2; g.fillRect(0, 0, W, H);
  // bordas rasgadas: recorta pequenas mordidas com destination-out
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 90; i++) {
    const side = i % 4, t = rng.next(), r = rng.range(0.6, 2.2);
    const px = side === 0 ? t * W : side === 1 ? W : side === 2 ? t * W : 0;
    const py = side === 0 ? 0 : side === 1 ? t * H : side === 2 ? H : t * H;
    g.beginPath(); g.arc(px, py, r, 0, TAU); g.fill();
  }
  g.globalCompositeOperation = 'source-over';
  return c;
}
