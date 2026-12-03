/*
 * map/coast.js — geometria da costa da Normandia (ao sul do vilarejo).
 * Funções puras e determinísticas, compartilhadas pelo gerador, pela pintura
 * dos chunks (inclusive no Web Worker), pela grade de cobertura, pela água
 * animada e pelas embarcações — todos enxergam exatamente a mesma linha d'água.
 *
 * Perfil norte → sul (y cresce para o mar):
 *   interior (vilarejo) · pasto → dunas (crista com as defesas do Eixo)
 *   → areia seca (quebra-mar baixo, ouriços checos) → areia molhada (estacas)
 *   → linha d'água → faixa rasa vadeável (WADE) → água funda (bloqueada).
 */

export const COAST = {
  LAND_H: 1600,   // fim do interior: nada do vilarejo é gerado abaixo disso
  GRASS: 1614,    // borda média entre o pasto e a areia das dunas
  DUNE: 1676,     // crista média das dunas
  SEAWALL: 1806,  // quebra-mar baixo de pedra no alto da praia
  SHORE: 2040,    // linha d'água média
  WADE: 150,      // largura da faixa rasa (soldados vadeiam, barcos encalham)
  LANES: [930, 1092, 1290, 1452], // faixas de desembarque (x): sem estacas na areia molhada
};

/** Linha d'água (maré): y onde a areia molhada encontra o mar. */
export function shoreY(x) {
  return COAST.SHORE + 14 * Math.sin(x / 210 + 0.6) + 8 * Math.sin(x / 83 + 2.1);
}

/** Início da areia molhada (brilhante) acima da linha d'água. */
export function wetY(x) {
  return shoreY(x) - 66 - 7 * Math.sin(x / 120 + 1.7);
}

/** Limite da faixa vadeável: além disso a água é funda (bloqueada). */
export function deepY(x) {
  return shoreY(x) + COAST.WADE;
}

/** Crista das dunas. */
export function duneY(x) {
  return COAST.DUNE + 16 * Math.sin(x / 170 + 1.3) + 8 * Math.sin(x / 61 + 0.4);
}

/** Borda pasto/areia (irregular). */
export function grassY(x) {
  return COAST.GRASS + 9 * Math.sin(x / 97 + 0.8) + 5 * Math.sin(x / 31 + 2.6);
}

/** Pé das dunas (onde começa a praia aberta). */
export function duneFootY(x) {
  return duneY(x) + 62 + 6 * Math.sin(x / 73);
}

export const isWater = (x, y) => y > shoreY(x) + 2;
export const isDeep = (x, y) => y > deepY(x);
