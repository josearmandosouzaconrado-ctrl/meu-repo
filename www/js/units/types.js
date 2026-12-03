/*
 * units/types.js — dados das facções, armas, esquadrões e habilidades.
 * Escala: ~10 unidades do mundo = 1 metro. Tempos em segundos.
 */

export const FACTION = { ALLIES: 0, AXIS: 1 };
export const FACTION_NAMES = ['Aliados', 'Eixo'];

/**
 * kind: semi (tiro a tiro) | burst (rajada) | rocket (foguete)
 * acc/accFar: chance base de acerto perto/no alcance máximo
 * supp: supressão causada por disparo (antes do modificador de cobertura)
 */
export const WEAPONS = {
  garand: { name: 'M1 Garand', kind: 'semi', range: 240, rof: [0.8, 1.25], dmg: 25, acc: 0.58, accFar: 0.24, supp: 0.007, sound: 'garand', clip: 8, muzzle: 8.6, tracer: 0.12, moveFire: true },
  kar98: { name: 'Kar98k', kind: 'semi', range: 250, rof: [1.3, 1.8], dmg: 32, acc: 0.64, accFar: 0.28, supp: 0.008, sound: 'kar98', clip: 5, muzzle: 9, tracer: 0.12, moveFire: true },
  carbine: { name: 'M1 Carbine', kind: 'semi', range: 190, rof: [0.9, 1.3], dmg: 17, acc: 0.5, accFar: 0.2, supp: 0.005, sound: 'carbine', clip: 15, muzzle: 7.2, tracer: 0.1, moveFire: true },
  thompson: { name: 'Thompson', kind: 'burst', range: 150, burst: [4, 6], burstInt: 0.085, rof: [1.0, 1.6], dmg: 12, acc: 0.48, accFar: 0.14, supp: 0.006, sound: 'thompson', clip: 6, muzzle: 6.6, tracer: 0.15, moveFire: true },
  mp40: { name: 'MP40', kind: 'burst', range: 150, burst: [4, 6], burstInt: 0.11, rof: [1.0, 1.6], dmg: 12, acc: 0.48, accFar: 0.14, supp: 0.006, sound: 'mp40', clip: 6, muzzle: 6.4, tracer: 0.15, moveFire: true },
  m1919: { name: 'M1919 .30', kind: 'burst', mg: true, range: 330, burst: [14, 22], burstInt: 0.11, rof: [0.9, 1.4], dmg: 9, acc: 0.3, accFar: 0.14, supp: 0.024, sound: 'm1919', muzzle: 9.6, tracer: 0.34 },
  mg42: { name: 'MG42', kind: 'burst', mg: true, range: 330, burst: [20, 30], burstInt: 0.05, rof: [1.0, 1.5], dmg: 8, acc: 0.26, accFar: 0.12, supp: 0.031, sound: 'mg42', muzzle: 9.8, tracer: 0.25 },
  // foguetes AT: accVeh/accVehFar = acerto contra blindados (alvo grande); vdmg/pen = dano e penetração na blindagem
  bazooka: { name: 'Bazuca M1A1', kind: 'rocket', range: 270, rof: [6.0, 7.0], dmg: 90, splash: 32, acc: 0.36, accFar: 0.18, supp: 0.3, sound: 'rocket', muzzle: 9.2, speed: 360, accVeh: 0.78, accVehFar: 0.5, vdmg: 110, pen: 0.95 },
  pschreck: { name: 'Panzerschreck', kind: 'rocket', range: 280, rof: [6.5, 7.5], dmg: 100, splash: 34, acc: 0.38, accFar: 0.18, supp: 0.3, sound: 'rocket', muzzle: 9.2, speed: 340, accVeh: 0.8, accVehFar: 0.52, vdmg: 125, pen: 1.05 },
};

/**
 * kit = visual do soldado (sprites): rifle | smg | mg | ammo (municiador da MG,
 * tripé nas costas) | loader (municiador AT) | at. Municiadores não atiram:
 * assumem a arma principal se o atirador cair.
 */
export const SQUADS = {
  riflemen: {
    faction: 0, name: 'Fuzileiros', icon: 'rifle', speed: 38, ability: 'frag',
    members: [{ kit: 'smg', weapon: 'thompson' }, { kit: 'rifle', weapon: 'garand' }, { kit: 'rifle', weapon: 'garand' }, { kit: 'rifle', weapon: 'garand' }, { kit: 'rifle', weapon: 'garand' }],
  },
  hmg30: {
    faction: 0, name: 'MG M1919', icon: 'mg', speed: 30, mg: 'm1919',
    members: [{ kit: 'mg', weapon: 'm1919', role: 'gunner' }, { kit: 'ammo', weapon: 'carbine', role: 'loader' }, { kit: 'rifle', weapon: 'garand' }],
  },
  bazooka: {
    faction: 0, name: 'Bazuca', icon: 'at', speed: 34,
    members: [{ kit: 'at', weapon: 'bazooka', role: 'at' }, { kit: 'loader', weapon: 'carbine', role: 'loader' }, { kit: 'rifle', weapon: 'garand' }],
  },
  grenadiers: {
    faction: 1, name: 'Grenadiers', icon: 'rifle', speed: 38, ability: 'stick',
    members: [{ kit: 'smg', weapon: 'mp40' }, { kit: 'rifle', weapon: 'kar98' }, { kit: 'rifle', weapon: 'kar98' }, { kit: 'rifle', weapon: 'kar98' }, { kit: 'rifle', weapon: 'kar98' }],
  },
  mg42: {
    faction: 1, name: 'MG42', icon: 'mg', speed: 30, mg: 'mg42',
    members: [{ kit: 'mg', weapon: 'mg42', role: 'gunner' }, { kit: 'ammo', weapon: 'kar98', role: 'loader' }, { kit: 'rifle', weapon: 'kar98' }],
  },
  pschreck: {
    faction: 1, name: 'Panzerschreck', icon: 'at', speed: 34,
    members: [{ kit: 'at', weapon: 'pschreck', role: 'at' }, { kit: 'loader', weapon: 'kar98', role: 'loader' }, { kit: 'rifle', weapon: 'kar98' }],
  },
};

export const ABILITIES = {
  frag: { name: 'Granada de fragmentação', short: 'Granada', kind: 'frag', range: 160, cooldown: 25, fuse: 1.1, radius: 60, dmg: 115, supp: 0.55 },
  stick: { name: 'Stielhandgranate', short: 'Granada', kind: 'stick', range: 170, cooldown: 25, fuse: 1.3, radius: 62, dmg: 110, supp: 0.55 },
};

export const MG_SETUP = 1.5;      // montar/desmontar o tripé
export const MG_PIVOT = 0.9;      // girar a arma montada para fora do cone
export const MG_CONE = 0.62;      // meio-ângulo do cone de fogo (~35°)

export const SUPP = {
  decayDelay: 1.8,  // s sem receber fogo antes de começar a recuperar
  decay: 0.13,      // por segundo
  suppressedAt: 0.4, suppressedExit: 0.22,
  pinnedAt: 0.82, pinnedExit: 0.5,
};

export const STATUS = { NORMAL: 0, SUPPRESSED: 1, PINNED: 2 };
export const COVER_HIT = [1.0, 0.7, 0.45];   // modificador de acerto: aberto, leve, pesada
export const COVER_SUPP = [1.0, 0.75, 0.5];  // modificador de supressão
export const SOLDIER_HP = 100;

// ====================================================================== blindados
/** Exagero de escala dos blindados (acompanha o UNIT_SCALE da infantaria). */
export const VEH_SCALE = 1.15;
const M = 10 * VEH_SCALE; // metros → unidades do mundo

/**
 * Canhões principais. acc/accFar contra blindados; HE contra infantaria
 * (raio/dano/supressão da explosão). pen > 1 reduz a chance de ricochete.
 */
export const TANK_GUNS = {
  m3: { name: 'M3 75 mm', range: 300, rof: [5.0, 5.8], dmg: 150, pen: 1.0, acc: 0.82, accFar: 0.58, he: { radius: 24, dmg: 70, supp: 0.5, spread: 16 }, sound: 'cannon75', speed: 1500 },
  kwk40: { name: 'KwK 40 L/48', range: 320, rof: [5.6, 6.4], dmg: 160, pen: 1.2, acc: 0.86, accFar: 0.62, he: { radius: 22, dmg: 65, supp: 0.45, spread: 15 }, sound: 'kwk40', speed: 1650 },
};

/**
 * armor: chance-base de ricochete por setor (frente/lateral/traseira), multiplicada
 * por (2 − penetração da arma). Traseira: dano ×1,5 e chance de danificar o motor.
 * Medidas reais em metros (convertidas por VEH_SCALE): comprimento/largura do
 * casco, posição do anel da torre e distância do pivô até a boca do canhão.
 */
export const VEHICLES = {
  sherman: {
    faction: 0, name: 'M4 Sherman', icon: 'tank', hp: 640, speed: 40, accel: 24, turn: 0.95, turretRate: 0.75, reverse: 0.5,
    len: 5.84 * M, wid: 2.62 * M, turretX: 0.15 * M, gunLen: 3.05 * M,
    tread: 4.8, pitch: 1.73, coaxPos: [15.0, 3.1], exhaust: [[-35, -6], [-35, 6]],
    gun: 'm3', coax: 'm1919', armor: { front: 0.7, side: 0.13, rear: 0 }, engine: 0,
  },
  panzer4: {
    faction: 1, name: 'Panzer IV Ausf. H', icon: 'tank', hp: 600, speed: 36, accel: 21, turn: 0.85, turretRate: 0.55, reverse: 0.5,
    len: 5.89 * M, wid: 2.88 * M, skirt: 3.29 * M, turretX: 0.05 * M, gunLen: 4.05 * M,
    tread: 4.6, pitch: 1.38, coaxPos: [11.6, -2.6], exhaust: [[-37, 0], [-36, 8.4]],
    gun: 'kwk40', coax: 'mg42', armor: { front: 0.75, side: 0.15, rear: 0 }, engine: 1,
  },
};

export const ARMOR = {
  frontArc: 0.87,    // |ângulo| < 50° em relação à frente do casco
  rearArc: 2.27,     // |ângulo| > 130°
  rearMul: 1.5,      // dano crítico na traseira
  engineChance: 0.55,
  engineSpeed: 0.45, // velocidade máx. com motor danificado
  maxRicochet: 0.92,
};
