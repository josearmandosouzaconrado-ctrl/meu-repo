import { world, system, ItemStack } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { FACCOES, MISSOES } from "./dados.js";
import {
  dim, espera, segundos, rel, comando, titulo, barra, som, mostrar, prop, escurecer, travar, seguro, aleatorio, emCena,
} from "./util.js";
import { construir, metaDe, origemMissao } from "./construir.js";
import { irParaQuartel, cenaFinal } from "./historia.js";

const ativas = new Map(); // player.id -> estado da missão

export function pontoSeguroMissao(player) {
  const e = ativas.get(player.id);
  return e ? rel(e.origem, e.meta.inicio) : undefined;
}

export function emMissao(player) {
  return ativas.has(player.id);
}

const TEXTO_OBJETIVO = {
  treino: "Acerte todos os alvos.",
  eliminar: "Elimine todos os inimigos.",
  sobreviver: "Resista até o tempo acabar.",
  chegar: "Chegue à área marcada (as casamatas / o ponto final).",
  tanques: "Destrua todos os tanques inimigos.",
};

function spawnar(id, local, eventos, tags, nome) {
  const e = seguro(() => dim().spawnEntity(id, local));
  if (!e) return undefined;
  for (const ev of eventos) seguro(() => e.triggerEvent(ev));
  for (const t of tags) e.addTag(t);
  if (nome) e.nameTag = nome;
  return e;
}

function limparEntidades() {
  for (const e of dim().getEntities({ tags: ["ww2_missao"] })) {
    seguro(() => e.getComponent("minecraft:rideable")?.ejectRiders());
    seguro(() => e.remove());
  }
}

function tirarItem(player, id) {
  const inv = player.getComponent("minecraft:inventory")?.container;
  if (!inv) return;
  for (let i = 0; i < inv.size; i++) if (inv.getItem(i)?.typeId === id) inv.setItem(i);
}

// ===========================================================================
// Início da missão
// ===========================================================================
export async function iniciarMissao(player, idx, repeticao) {
  const f = prop(player, "faccao");
  const m = MISSOES[f][idx];
  const D = FACCOES[f];
  const inimigoF = m.inimigo ?? D.inimigoPadrao;
  const r = await mostrar(player, new ActionFormData()
    .title(`§lMissão ${idx + 1}: ${m.titulo}`)
    .body(`§7${m.local}§r\n\n${m.briefing}\n\n§eObjetivo:§r ${TEXTO_OBJETIVO[m.objetivo]}` +
      (m.objetivo === "sobreviver" ? `\n§eTempo:§r ${Math.floor(m.tempo / 60)}:${String(m.tempo % 60).padStart(2, "0")}` : ""))
    .button("§lPartir para a missão")
    .button("Voltar"));
  if (r.selection !== 0) return;

  limparEntidades();
  emCena.add(player.id);
  try {
    await prepararMissao(player, idx, repeticao, f, m, D, inimigoF);
  } finally {
    emCena.delete(player.id);
  }
}

async function prepararMissao(player, idx, repeticao, f, m, D, inimigoF) {
  const origem = origemMissao(f, idx);
  const meta = metaDe(m.modelo);
  escurecer(player, 0.5, 3, 1);
  travar(player, true);
  seguro(() => player.addEffect("slow_falling", 400, { showParticles: false }));
  seguro(() => player.addEffect("resistance", 400, { amplifier: 4, showParticles: false }));
  player.teleport(rel(origem, [meta.inicio[0], meta.inicio[1] + 3, meta.inicio[2]]));
  titulo(player, "§7Preparando o campo de batalha...", m.local, 200);
  await construir(m.modelo, origem, player);
  world.setTimeOfDay(m.noite ? 18000 : 5000);
  comando(m.modelo.includes("neve") ? "weather rain 6000" : "weather clear");
  prop(player, "etapa", "missao");
  travar(player, false);

  const estado = {
    f, idx, m, origem, meta, inimigoF, repeticao, player,
    onda: 0, inicio: system.currentTick, fim: false, ultimaOnda: system.currentTick, pausa: true,
  };
  ativas.set(player.id, estado);

  // aliados
  const aliados = meta.aliados ?? [];
  aliados.forEach((p, i) => spawnar("ww2:soldado", rel(estado.origem, p), [`ww2:${f}`, "ww2:aliado"], ["ww2_missao", "ww2_aliado_m"],
    D.recrutas[i % D.recrutas.length]));

  // como o jogador entra no combate
  if (m.inicio === "paraquedas") {
    player.teleport(rel(origem, [meta.inicio[0], meta.inicio[1] + 70, meta.inicio[2]]));
    seguro(() => player.removeEffect("slow_falling"));
    titulo(player, "§lSALTE!", "§7O paraquedas abre sozinho", 60);
    som(player, "elytra.loop", 1, 0.6);
    system.runTimeout(() => {
      seguro(() => player.addEffect("slow_falling", 20 * 30, { showParticles: false }));
      titulo(player, " ", "§fParaquedas aberto!", 40);
      som(player, "armor.equip_leather", 0.8, 1);
    }, 30);
  } else if (m.inicio === "barco") {
    player.teleport(rel(origem, meta.inicio));
    titulo(player, "§lDESEMBARQUE", "§7A rampa vai abrir em 8 segundos", 70);
    for (const s of dim().getEntities({ tags: ["ww2_aliado_m"] })) seguro(() => s.triggerEvent("ww2:parado"));
    for (let i = 8; i > 0; i--) {
      barra(player, `§eRampa abrindo em ${i}...`);
      som(player, "note.bass", 0.6, 0.8);
      await espera(20);
    }
    const [a, b, c, d, e, g] = meta.rampa;
    comando(`fill ${origem.x + a} ${origem.y + b} ${origem.z + c} ${origem.x + d} ${origem.y + e} ${origem.z + g} air`);
    som(player, "random.door_open", 0.5, 1);
    titulo(player, "§c§lVAI! VAI! VAI!", "", 40);
    for (const s of dim().getEntities({ tags: ["ww2_aliado_m"] })) seguro(() => s.triggerEvent("ww2:aliado"));
  } else if (m.inicio === "tanque") {
    const local = rel(origem, meta.inicio);
    player.teleport(local);
    const tanque = spawnar(D.tanque, local, ["ww2:jogador"], ["ww2_missao"]);
    await espera(10);
    seguro(() => tanque?.getComponent("minecraft:rideable")?.addRider(player));
    const inv = player.getComponent("minecraft:inventory")?.container;
    if (inv) {
      tirarItem(player, "ww2:gatilho_canhao");
      inv.addItem(new ItemStack("ww2:gatilho_canhao", 1));
    }
    titulo(player, "§lAo comando do tanque!", "§7Use 'Disparar o canhão' para atirar", 80);
  } else {
    seguro(() => player.addEffect("resistance", 100, { amplifier: 4, showParticles: false }));
    player.teleport(rel(origem, meta.inicio));
    titulo(player, `§lMissão ${idx + 1}`, `§7${m.titulo}`, 70);
  }
  estado.inicio = system.currentTick;
  estado.pausa = false;
  proximaOnda(estado);
}

// ===========================================================================
// Ondas de inimigos
// ===========================================================================
function proximaOnda(estado) {
  const { m, meta, origem, inimigoF, f } = estado;
  estado.onda++;
  estado.ultimaOnda = system.currentTick;
  const spawns = meta.spawns ?? [meta.inicio];
  const treino = m.objetivo === "treino";
  for (let i = 0; i < m.porOnda; i++) {
    const p = treino ? spawns[i % spawns.length] : aleatorio(spawns);
    const local = rel(origem, p, 0.5 + (treino ? 0 : Math.random() * 3 - 1.5), 0.5 + (treino ? 0 : Math.random() * 3 - 1.5));
    const ev = treino ? [`ww2:${f}`, "ww2:treino"] : [`ww2:${inimigoF}`, "ww2:inimigo"];
    spawnar("ww2:soldado", local, ev, ["ww2_missao", "ww2_alvo"], treino ? "Alvo" : undefined);
  }
  if (m.tanques && estado.onda === 1) {
    const lugares = meta.tanques_inimigos ?? spawns;
    for (let i = 0; i < m.tanques; i++) {
      spawnar(FACCOES[f].tanqueInimigo, rel(origem, lugares[i % lugares.length]), ["ww2:inimigo"],
        ["ww2_missao", "ww2_tanque_alvo"]);
    }
  }
  if (estado.onda > 1) {
    titulo(estado.player, " ", "§cMais inimigos se aproximando!", 40);
    som(estado.player, "note.bass", 0.5, 1);
  }
}

// ===========================================================================
// Atualização (chamada a cada 10 ticks)
// ===========================================================================
export function atualizarMissoes() {
  for (const estado of ativas.values()) {
    if (estado.fim || estado.pausa) continue;
    const { player, m, meta, origem } = estado;
    if (!player.isValid) {
      ativas.delete(player.id);
      continue;
    }
    const alvos = dim().getEntities({ tags: ["ww2_alvo"] }).length;
    const tanques = dim().getEntities({ tags: ["ww2_tanque_alvo"] }).length;
    const passou = (system.currentTick - estado.inicio) / 20;
    let hud = `§fMissão ${estado.idx + 1}`;

    const ondasTotal = m.objetivo === "sobreviver" ? 99 : m.ondas;
    const tempoOnda = (system.currentTick - estado.ultimaOnda) / 20;
    if (estado.onda < ondasTotal && (alvos <= 1 || (m.objetivo === "sobreviver" && tempoOnda > 35))) {
      if (m.objetivo !== "treino") proximaOnda(estado);
    }

    let venceu = false;
    if (m.objetivo === "treino" || m.objetivo === "eliminar") {
      hud += ` §7| Inimigos: §c${alvos} §7| Onda ${Math.min(estado.onda, m.ondas)}/${m.ondas}`;
      venceu = estado.onda >= m.ondas && alvos === 0;
    } else if (m.objetivo === "tanques") {
      hud += ` §7| Tanques inimigos: §c${tanques}`;
      venceu = tanques === 0 && estado.onda >= 1;
    } else if (m.objetivo === "sobreviver") {
      const resta = Math.max(0, Math.ceil(m.tempo - passou));
      hud += ` §7| Resista: §e${Math.floor(resta / 60)}:${String(resta % 60).padStart(2, "0")} §7| Inimigos: §c${alvos}`;
      venceu = resta === 0;
    } else if (m.objetivo === "chegar") {
      const [x1, y1, z1, x2, y2, z2] = meta.objetivo;
      const p = player.location;
      const dentro = p.x >= origem.x + x1 && p.x <= origem.x + x2 + 1 && p.z >= origem.z + z1 && p.z <= origem.z + z2 + 1 &&
        p.y >= origem.y + y1 - 1 && p.y <= origem.y + y2 + 2;
      const cx = origem.x + (x1 + x2) / 2;
      const cz = origem.z + (z1 + z2) / 2;
      const dist = Math.round(Math.hypot(p.x - cx, p.z - cz));
      hud += ` §7| Objetivo a §e${dist}m §7| Inimigos: §c${alvos}`;
      venceu = dentro;
    }
    barra(player, hud);
    if (venceu) {
      estado.fim = true;
      sucesso(estado);
    }
  }
}

// ===========================================================================
// Fim da missão
// ===========================================================================
async function sucesso(estado) {
  const { player, f, idx, m, repeticao } = estado;
  titulo(player, "§a§lMISSÃO CUMPRIDA", `§7${m.titulo}`, 80);
  som(player, "random.levelup", 1, 1);
  const atual = Number(prop(player, "missao") ?? 0);
  if (idx + 1 > atual) prop(player, "missao", idx + 1);
  await segundos(4);
  await mostrar(player, new ActionFormData().title("§lCarta para casa").body(`§o${m.carta}`).button("Guardar a carta"));
  await encerrar(estado);
  if (idx === MISSOES[f].length - 1 && !repeticao) {
    await cenaFinal(player, f);
  } else {
    emCena.add(player.id);
    try {
      await irParaQuartel(player, f);
    } finally {
      emCena.delete(player.id);
    }
    const prox = Number(prop(player, "missao") ?? 0);
    if (prox < MISSOES[f].length) player.sendMessage(`§aPróxima missão: §l${prox + 1}. ${MISSOES[f][prox].titulo}§r§a — abra o Diário de Guerra.`);
  }
}

async function encerrar(estado) {
  const { player } = estado;
  seguro(() => player.getComponent("minecraft:riding")?.entityRidingOn?.getComponent("minecraft:rideable")?.ejectRiders());
  ativas.delete(player.id);
  limparEntidades();
  tirarItem(player, "ww2:gatilho_canhao");
  comando("tickingarea remove ww2_obra");
  prop(player, "etapa", "quartel");
  world.setTimeOfDay(6000);
  comando("weather clear");
}

/** O jogador caiu em combate. */
export async function aoMorrer(player) {
  const estado = ativas.get(player.id);
  if (!estado || estado.fim) return;
  estado.fim = true;
  await encerrar(estado);
  system.runTimeout(() => {
    titulo(player, "§c§lMISSÃO FALHOU", "§7Você caiu em combate. Tente de novo pelo Diário.", 80);
  }, 40);
}

export async function abandonarMissao(player) {
  const estado = ativas.get(player.id);
  if (estado) {
    estado.fim = true;
    await encerrar(estado);
  }
  emCena.add(player.id);
  try {
    await irParaQuartel(player, prop(player, "faccao"));
  } finally {
    emCena.delete(player.id);
  }
  titulo(player, "§7Missão abandonada", "", 40);
}
