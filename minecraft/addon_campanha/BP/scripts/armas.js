import { system, EquipmentSlot, EntityDamageCause } from "@minecraft/server";
import { dim, soma, escala, normalizar, som, somNoLocal, particula, barra, seguro } from "./util.js";

export const ARMAS = {
  "ww2:m1_garand": { bala: "ww2:bala_garand", recarga: 7, pitch: 0.95, velocidade: 6, pente: 8, nome: "M1 Garand" },
  "ww2:lee_enfield": { bala: "ww2:bala_fuzil", recarga: 22, pitch: 0.7, velocidade: 6.5, pente: 10, nome: "Lee-Enfield" },
  "ww2:kar98k": { bala: "ww2:bala_fuzil", recarga: 24, pitch: 0.62, velocidade: 6.5, pente: 5, nome: "Kar98k" },
};

const proximoTiro = new Map();
const disparos = new Map();
const proximoCanhao = new Map();

export function itemNaMao(player) {
  return seguro(() => player.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand));
}

function iniciarRecargaVisual(player, item) {
  seguro(() => item.getComponent("minecraft:cooldown")?.startCooldown(player));
}

export function atirar(player, item) {
  const arma = ARMAS[item.typeId];
  if (!arma) return;
  const agora = system.currentTick;
  if (agora < (proximoTiro.get(player.id) ?? 0)) return;

  const mirando = player.isSneaking;
  let d = player.getViewDirection();
  const espalhar = mirando ? 0.004 : 0.03;
  d = normalizar({
    x: d.x + (Math.random() - 0.5) * espalhar,
    y: d.y + (Math.random() - 0.5) * espalhar,
    z: d.z + (Math.random() - 0.5) * espalhar,
  });
  const cabeca = player.getHeadLocation();
  const saida = soma(cabeca, escala(d, 1.1));
  const bala = seguro(() => dim().spawnEntity(arma.bala, saida));
  if (bala) {
    const proj = bala.getComponent("minecraft:projectile");
    if (proj) {
      proj.owner = player;
      proj.shoot(escala(d, arma.velocidade), { uncertainty: 0 });
    }
  }
  somNoLocal("firework.blast", cabeca, arma.pitch, 1.4);
  particula("minecraft:basic_flame_particle", soma(cabeca, escala(d, 1.6)));
  particula("minecraft:basic_smoke_particle", soma(cabeca, escala(d, 1.8)));

  // pente: depois de N tiros, recarrega
  const n = (disparos.get(player.id) ?? 0) + 1;
  if (n >= arma.pente) {
    disparos.set(player.id, 0);
    proximoTiro.set(player.id, agora + 50);
    if (item.typeId === "ww2:m1_garand") som(player, "random.anvil_land", 2.0, 0.5); // o "ping" do Garand
    barra(player, "§eRecarregando...");
    system.runTimeout(() => som(player, "random.click", 1.4, 0.8), 40);
  } else {
    disparos.set(player.id, n);
    proximoTiro.set(player.id, agora + arma.recarga);
    barra(player, `§7${arma.nome}: §f${arma.pente - n}§7/${arma.pente}`);
  }
  iniciarRecargaVisual(player, item);
}

/** Tanque em que o jogador está montado (ou undefined). */
export function tanqueDoJogador(player) {
  const v = seguro(() => player.getComponent("minecraft:riding")?.entityRidingOn);
  if (v && (v.typeId === "ww2:sherman" || v.typeId === "ww2:tiger")) return v;
  return undefined;
}

export function dispararCanhao(player) {
  const tanque = tanqueDoJogador(player);
  if (!tanque) {
    barra(player, "§cVocê precisa estar dentro de um tanque.");
    return;
  }
  const agora = system.currentTick;
  if (agora < (proximoCanhao.get(player.id) ?? 0)) {
    barra(player, "§eCarregando o canhão...");
    return;
  }
  proximoCanhao.set(player.id, agora + 60);
  const d = player.getViewDirection();
  const horiz = normalizar({ x: d.x, y: Math.max(-0.15, Math.min(0.25, d.y)), z: d.z });
  const base = soma(tanque.location, { x: 0, y: 2.4, z: 0 });
  const saida = soma(base, escala(horiz, 6.5));
  const granada = seguro(() => dim().spawnEntity("ww2:projetil_canhao", saida));
  if (granada) {
    const proj = granada.getComponent("minecraft:projectile");
    if (proj) {
      proj.owner = player;
      proj.shoot(escala(horiz, 4.5), { uncertainty: 0 });
    }
  }
  somNoLocal("random.explode", saida, 0.6, 2.0);
  particula("minecraft:large_explosion", saida);
  barra(player, "§6FOGO!");
}

const EXPLOSIVOS = {
  "ww2:projetil_canhao": { raio: 3.2, dano: 70 },
  "ww2:projetil_canhao_inimigo": { raio: 2.2, dano: 0 },
  "ww2:granada_lancada": { raio: 3.0, dano: 20 },
};

/** Chamado quando um projétil acerta algo. */
export function aoAcertar(projetil, local, atingido, dono) {
  let tipo;
  try {
    tipo = projetil.typeId;
  } catch (e) {
    return;
  }
  const ex = EXPLOSIVOS[tipo];
  if (!ex) return;
  seguro(() => dim().createExplosion(local, ex.raio, { breaksBlocks: false, causesFire: false, source: dono }));
  particula("minecraft:huge_explosion_emitter", local);
  if (atingido && ex.dano > 0 && (atingido.typeId === "ww2:sherman" || atingido.typeId === "ww2:tiger")) {
    seguro(() => atingido.applyDamage(ex.dano, { cause: EntityDamageCause.entityExplosion, damagingEntity: dono }));
  }
}

/** Mirar: agachado com a arma na mão aproxima a visão (efeito de lentidão muda o campo de visão). */
export function atualizarMira(player) {
  const item = itemNaMao(player);
  if (item && ARMAS[item.typeId] && player.isSneaking) {
    seguro(() => player.addEffect("slowness", 6, { amplifier: 4, showParticles: false }));
  }
}
