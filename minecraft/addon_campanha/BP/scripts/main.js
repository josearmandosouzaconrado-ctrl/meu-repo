// Campanha WW2 — ponto de entrada dos scripts.
import { world, system } from "@minecraft/server";
import { garantirDiario, abrirDiario, resgatarSeCaiu, verificarCeu } from "./historia.js";
import { atualizarMissoes, aoMorrer, pontoSeguroMissao } from "./missoes.js";
import { ARMAS, atirar, dispararCanhao, aoAcertar, atualizarMira } from "./armas.js";
import { titulo, prop, seguro } from "./util.js";

// Ao entrar no mundo: entrega o Diário de Guerra (fica preso no inventário e não cai ao morrer).
world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
  system.runTimeout(() => {
    if (!player.isValid) return;
    garantirDiario(player);
    seguro(() => verificarCeu(player));
    if (initialSpawn && (prop(player, "etapa") ?? "nova") === "nova") {
      titulo(player, "§lCampanha WW2", "§7Use o Diário de Guerra para começar", 100);
      player.sendMessage("§6[Campanha WW2]§r Use o §lDiário de Guerra§r (toque e segure / botão direito) para começar a história.");
    }
  }, 40);
});

// Usar itens: diário, armas e canhão do tanque.
world.afterEvents.itemUse.subscribe(({ source: player, itemStack }) => {
  if (!itemStack || player.typeId !== "minecraft:player") return;
  const id = itemStack.typeId;
  if (id === "ww2:diario") {
    system.run(() => abrirDiario(player));
  } else if (ARMAS[id]) {
    atirar(player, itemStack);
  } else if (id === "ww2:gatilho_canhao") {
    dispararCanhao(player);
  }
});

// Explosões de granadas e projéteis de canhão.
world.afterEvents.projectileHitBlock.subscribe((ev) => {
  aoAcertar(ev.projectile, ev.location, undefined, ev.source);
});
world.afterEvents.projectileHitEntity.subscribe((ev) => {
  const alvo = seguro(() => ev.getEntityHit()?.entity);
  aoAcertar(ev.projectile, ev.location, alvo, ev.source);
});

// Morte do jogador durante uma missão.
world.afterEvents.entityDie.subscribe(({ deadEntity }) => {
  if (deadEntity.typeId === "minecraft:player") aoMorrer(deadEntity);
});

// Laços de atualização.
system.runInterval(() => {
  for (const p of world.getPlayers()) atualizarMira(p);
}, 2);
system.runInterval(() => {
  seguro(atualizarMissoes);
  for (const p of world.getPlayers()) seguro(() => resgatarSeCaiu(p, pontoSeguroMissao(p)));
}, 10);
system.runInterval(() => {
  for (const p of world.getPlayers()) seguro(garantirDiario, p);
}, 200);
