// Vida na Cidade — ponto de entrada dos scripts.
import { world, system } from "@minecraft/server";
import { abrirCelular, fimDaVida } from "./atividades.js";
import { ler, garantirCelular, verificarDia, novoDia, fimDoAno, textoEstagio } from "./estado.js";
import {
  menuPessoa, aoMachucar, verificarBrigas, garantirMoradores, posicionarMoradores, recolherPerdidos, atualizarIdades,
  periodo,
} from "./pessoas.js";
import { zonaEm } from "./construir.js";
import { barra, titulo, seguro, emCena, ganchos } from "./util.js";

function aoMudarIdade(player) {
  atualizarIdades(player);
  if (ler(player).idade >= 85) system.run(() => fimDaVida(player));
}

async function aoNovoDia(player) {
  await novoDia(player, (p) => fimDoAno(p, aoMudarIdade));
}
ganchos.aoNovoDia = aoNovoDia;

function jogadoresVivendo() {
  return world.getPlayers().filter((p) => ler(p).iniciado);
}

world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
  system.runTimeout(() => {
    if (!player.isValid) return;
    garantirCelular(player);
    if (initialSpawn && !ler(player).iniciado) {
      titulo(player, "§l§bVida na Cidade", "§7Use o Celular para começar", 100);
      player.sendMessage("§b[Vida na Cidade]§r Use o §lCelular§r (toque e segure / botão direito) para começar sua vida.");
    }
  }, 40);
});

world.afterEvents.itemUse.subscribe(({ source, itemStack }) => {
  if (itemStack?.typeId === "vida:celular" && source.typeId === "minecraft:player") system.run(() => abrirCelular(source));
});

world.afterEvents.playerInteractWithEntity.subscribe(({ player, target }) => {
  if (target?.typeId === "vida:pessoa" && !emCena.has(player.id)) system.run(() => menuPessoa(player, target));
});

world.afterEvents.entityHurt.subscribe(({ hurtEntity }) => {
  seguro(() => aoMachucar(hurtEntity));
});

// a cada segundo: virada do dia e brigas
system.runInterval(() => {
  verificarDia(() => {
    for (const p of jogadoresVivendo()) if (!emCena.has(p.id)) aoNovoDia(p);
  });
  seguro(verificarBrigas);
}, 20);

// a cada 2 segundos: painel na tela
system.runInterval(() => {
  for (const p of jogadoresVivendo()) {
    if (emCena.has(p.id)) continue;
    const d = ler(p);
    const z = zonaEm(p.location);
    barra(p, `§f${d.idade} anos §7| ${textoEstagio(d)} §7| §aR$ ${d.dinheiro} §7| Energia ${d.energia} §7| Humor ${d.humor}` +
      (z ? `\n§e${z.nome} §7— use o Celular` : ""));
  }
}, 40);

// moradores: mudam de lugar conforme a hora do dia
let ultimoPeriodo = "";
system.runInterval(() => {
  const per = periodo();
  for (const p of jogadoresVivendo()) {
    seguro(() => garantirMoradores(p));
    if (per !== ultimoPeriodo && !emCena.has(p.id)) seguro(() => posicionarMoradores(p));
    seguro(() => recolherPerdidos(p));
    seguro(() => garantirCelular(p));
  }
  ultimoPeriodo = per;
}, 200);
