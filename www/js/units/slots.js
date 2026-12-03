/*
 * units/slots.js — posições de cobertura para uma ordem de movimento.
 * Procura células perto do ponto tocado, pontua pela cobertura (pesada > leve
 * > aberto) e pela distância, exige linha livre a partir do ponto (para não
 * escolher o outro lado de um muro) e espaça os soldados. Completa com uma
 * formação em leque quando faltam posições protegidas.
 */
import { COVER } from '../map/cover.js';

const BONUS = [0, 1.1, 2.2];
const SPACING = 15;

/**
 * @param taken posições já escolhidas por outros esquadrões na mesma ordem
 * @returns [{x, y, v}] com `n` posições, a melhor primeiro
 */
export function coverSlots(map, px, py, n, heading, taken = [], radius = 64) {
  const cov = map.cover, nav = map.nav, cs = cov.cell;
  const cand = [];
  const i0 = Math.max(0, Math.floor((px - radius) / cs)), i1 = Math.min(cov.cols - 1, Math.floor((px + radius) / cs));
  const j0 = Math.max(0, Math.floor((py - radius) / cs)), j1 = Math.min(cov.rows - 1, Math.floor((py + radius) / cs));
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const v = cov.data[j * cov.cols + i];
      if (v === COVER.BLOCKED) continue;
      const x = (i + 0.5) * cs, y = (j + 0.5) * cs, d = Math.hypot(x - px, y - py);
      if (d > radius) continue;
      if (d > 20 && !nav.clear(px, py, x, y)) continue;
      cand.push({ x, y, v, s: BONUS[v] - d / 45 + ((i * 73 + j * 31) % 7) * 0.004 });
    }
  }
  cand.sort((a, b) => b.s - a.s);
  const out = [];
  const spaced = (x, y) => {
    for (const o of out) if ((o.x - x) ** 2 + (o.y - y) ** 2 < SPACING * SPACING) return false;
    for (const o of taken) if ((o.x - x) ** 2 + (o.y - y) ** 2 < SPACING * SPACING) return false;
    return true;
  };
  for (const c of cand) {
    if (out.length >= n) break;
    if (spaced(c.x, c.y)) out.push({ x: c.x, y: c.y, v: c.v });
  }
  // formação em leque ao redor do ponto se não houver posições suficientes
  for (let k = 0; out.length < n && k < 80; k++) {
    const ring = 1 + Math.floor(k / 8), a = heading + Math.PI / 2 + (k % 8) * (Math.PI / 4) + ring * 0.3;
    const x = px + Math.cos(a) * ring * 14, y = py + Math.sin(a) * ring * 14;
    if (nav.walkableAt(x, y) && spaced(x, y)) out.push({ x, y, v: cov.at(x, y) });
  }
  while (out.length < n) out.push({ x: px, y: py, v: cov.at(px, py) });
  return out;
}

/**
 * Atribui posições aos soldados vivos: o atirador da metralhadora fica com a
 * melhor; o restante por proximidade (guloso), evitando cruzamentos grandes.
 */
export function assignSlots(members, slots) {
  const res = new Map();
  const free = members.filter((m) => m.alive);
  const left = slots.slice(0, free.length);
  const gunner = free.find((m) => m.role === 'gunner');
  if (gunner && left.length) { res.set(gunner, left.shift()); free.splice(free.indexOf(gunner), 1); }
  for (const s of left) {
    let best = null, bd = Infinity;
    for (const m of free) {
      const d = (m.x - s.x) ** 2 + (m.y - s.y) ** 2;
      if (d < bd) { bd = d; best = m; }
    }
    if (!best) break;
    res.set(best, s);
    free.splice(free.indexOf(best), 1);
  }
  return res;
}
