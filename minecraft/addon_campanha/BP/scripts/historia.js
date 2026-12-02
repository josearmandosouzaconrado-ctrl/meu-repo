import { world, system, ItemStack, ItemLockMode, EquipmentSlot } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { FACCOES, MISSOES, FINAIS, AJUDA } from "./dados.js";
import {
  dim, espera, segundos, rel, comando, titulo, barra, som, fala, mostrar, prop, propMundo,
  cameraLivre, cameraNormal, escurecer, travar, seguro, particula, distancia, emCena,
} from "./util.js";
import {
  construir, metaDe, origemCidade, origemQuartel, chaoY, detectarChao, corrigirCeu, demolir,
} from "./construir.js";
import { iniciarMissao, abandonarMissao, emMissao } from "./missoes.js";

const ocupado = emCena; // jogadores no meio de uma cena ou carregando uma área

// ===========================================================================
// Diário de Guerra (item permanente)
// ===========================================================================
export function garantirDiario(player) {
  const inv = seguro(() => player.getComponent("minecraft:inventory")?.container);
  if (!inv) return;
  for (let i = 0; i < inv.size; i++) {
    if (inv.getItem(i)?.typeId === "ww2:diario") return;
  }
  const diario = new ItemStack("ww2:diario", 1);
  diario.lockMode = ItemLockMode.inventory;
  diario.keepOnDeath = true;
  if (inv.emptySlotsCount > 0) inv.addItem(diario);
  else inv.setItem(8, diario);
}

export async function abrirDiario(player) {
  if (ocupado.has(player.id)) {
    barra(player, "§7Aguarde a cena terminar...");
    return;
  }
  const etapa = prop(player, "etapa") ?? "nova";
  const f = prop(player, "faccao");
  const prox = Number(prop(player, "missao") ?? 0);
  const form = new ActionFormData().title("§lDiário de Guerra");
  const acoes = [];
  const add = (texto, icone, acao) => {
    form.button(texto, icone);
    acoes.push(acao);
  };

  if (etapa === "nova") {
    form.body("Uma história de coragem, saudade e amizade na Segunda Guerra Mundial.\n\nEscolha seu país e comece sua jornada.");
    add("§lHistória", "textures/items/ww2_diario", () => escolherFaccao(player));
  } else if (etapa === "cidade" || etapa === "trem") {
    form.body(`Campanha: ${FACCOES[f].nome}\nSua história foi interrompida.`);
    add("Continuar a história", "textures/items/ww2_diario", () => cenaCidade(player, f));
  } else if (etapa === "chegada") {
    form.body(`Campanha: ${FACCOES[f].nome}\nVocê chegou ao campo de treinamento.`);
    add("Ir até o intendente", "textures/items/ww2_uniforme_" + f, () => comCena(player, () => chegadaQuartel(player, f)));
  } else if (etapa === "missao" && emMissao(player)) {
    form.body("Você está em uma missão.");
    add("§cAbandonar a missão", "textures/items/ww2_granada", () => abandonarMissao(player));
  } else {
    const total = MISSOES[f].length;
    const corpo = etapa === "fim"
      ? `Campanha ${FACCOES[f].nome} concluída!\nVocê pode jogar qualquer missão de novo.`
      : `Campanha: ${FACCOES[f].nome}\nMissões cumpridas: ${Math.min(prox, total)}/${total}`;
    form.body(corpo);
    if (prox < total) {
      const m = MISSOES[f][prox];
      add(`§lMissão ${prox + 1}: ${m.titulo}\n§r§8${m.local}`, "textures/items/" + armaIcone(f), () => iniciarMissao(player, prox, false));
    }
    if (prox > 0) add("Jogar uma missão de novo", "textures/items/ww2_diario", () => listaMissoes(player, f, prox));
    add("Ir para o quartel", "textures/items/ww2_uniforme_" + f, () => comCena(player, () => irParaQuartel(player, f)));
    if (etapa === "fim") add("Ver o final de novo", "textures/items/ww2_diario", () => cenaFinal(player, f));
  }
  add("Como jogar", "textures/items/ww2_diario", () => mostrar(player, new ActionFormData().title("Como jogar").body(AJUDA).button("Voltar")));
  if (etapa !== "nova") add("§cRecomeçar a campanha", "textures/items/ww2_granada", () => recomecar(player));

  const r = await mostrar(player, form);
  if (r.canceled || r.selection === undefined) return;
  await acoes[r.selection]();
}

async function comCena(player, fn) {
  ocupado.add(player.id);
  try {
    await fn();
  } finally {
    ocupado.delete(player.id);
  }
}

/** Mundos da versão 1.0.0/1.0.1 podem ter o acampamento no céu: no mundo plano, move tudo para o chão. */
export async function verificarCeu(player) {
  if (ocupado.has(player.id)) return;
  if (!corrigirCeu(player)) return;
  const f = prop(player, "faccao");
  if (!f) return;
  const q = origemQuartel(f);
  const c = origemCidade(f);
  demolir(`quartel_${f}`, { x: q.x, y: 160, z: q.z });
  demolir(`cidade_${f}`, { x: c.x, y: 160, z: c.z });
  player.sendMessage("§aO acampamento foi movido para o chão do mundo plano.");
  const etapa = prop(player, "etapa");
  if (etapa === "chegada") await comCena(player, () => chegadaQuartel(player, f));
  else if (etapa === "quartel" || etapa === "missao" || etapa === "fim") {
    if (etapa === "missao") prop(player, "etapa", "quartel");
    await comCena(player, () => irParaQuartel(player, f));
  }
}

function armaIcone(f) {
  return { eua: "ww2_m1_garand", uk: "ww2_lee_enfield", de: "ww2_kar98k" }[f];
}

async function listaMissoes(player, f, prox) {
  const form = new ActionFormData().title("Missões").body("Escolha uma missão para jogar de novo.");
  const n = Math.min(prox, MISSOES[f].length);
  for (let i = 0; i < n; i++) form.button(`${i + 1}. ${MISSOES[f][i].titulo}`);
  const r = await mostrar(player, form);
  if (r.canceled || r.selection === undefined) return;
  await iniciarMissao(player, r.selection, true);
}

async function recomecar(player) {
  const r = await mostrar(player, new ActionFormData().title("Recomeçar?")
    .body("Todo o progresso da campanha será apagado e você poderá escolher outra facção.")
    .button("§cSim, recomeçar").button("Não"));
  if (r.selection !== 0) return;
  if (emMissao(player)) await abandonarMissao(player);
  prop(player, "etapa", "nova");
  prop(player, "faccao", undefined);
  prop(player, "missao", 0);
  titulo(player, "§lCampanha reiniciada", "Abra o Diário de Guerra");
}

// ===========================================================================
// Escolha da facção
// ===========================================================================
async function escolherFaccao(player) {
  const chaves = ["eua", "uk", "de"];
  const form = new ActionFormData().title("§lEscolha seu lado")
    .body("Cada país tem sua cidade natal, seu uniforme, suas armas e 19 missões diferentes.");
  for (const k of chaves) form.button(`§l${FACCOES[k].nome}\n§r§8${FACCOES[k].cidade}`, `textures/items/ww2_capacete_${k}`);
  const r = await mostrar(player, form);
  if (r.canceled || r.selection === undefined) return;
  const f = chaves[r.selection];
  const c = await mostrar(player, new ActionFormData().title(FACCOES[f].nome)
    .body(FACCOES[f].descricao).button("§lComeçar a história").button("Voltar"));
  if (c.selection !== 0) return escolherFaccao(player);
  detectarChao(player);
  prop(player, "faccao", f);
  prop(player, "missao", 0);
  comando("gamerule keepinventory true");
  if (!propMundo("mundo_plano")) {
    player.sendMessage("§7Dica: a campanha funciona melhor num mundo do tipo PLANO. Neste mundo, as construções usam a altura do chão onde você está agora.");
  }
  await cenaCidade(player, f);
}

// ===========================================================================
// Cena 1: a cidade natal, o oficial e a despedida
// ===========================================================================
function spawnCena(id, local, evento, nome) {
  const e = seguro(() => dim().spawnEntity(id, local));
  if (!e) return undefined;
  if (evento) seguro(() => e.triggerEvent(evento));
  e.addTag("ww2_cena");
  if (nome) e.nameTag = nome;
  return e;
}

export function limparCena() {
  for (const e of dim().getEntities({ tags: ["ww2_cena"] })) seguro(() => e.remove());
}

export function protegerQueda(player, ticks = 400) {
  seguro(() => player.addEffect("slow_falling", ticks, { showParticles: false }));
  seguro(() => player.addEffect("resistance", ticks, { amplifier: 4, showParticles: false }));
}

async function irComProtecao(player, local) {
  protegerQueda(player);
  player.teleport({ x: local.x, y: local.y + 2, z: local.z });
}

/** Rede de segurança: quem cair de uma construção volta para um lugar seguro. */
export function resgatarSeCaiu(player, pontoMissao) {
  const etapa = prop(player, "etapa");
  const f = prop(player, "faccao");
  if (!f || etapa === "nova" || ocupado.has(player.id)) return;
  const p = player.location;
  if (p.x < 29000 || p.y >= chaoY() - 6) return;
  if (seguro(() => player.getComponent("minecraft:riding")?.entityRidingOn)) return;
  let destino = pontoMissao;
  if (!destino) {
    const quartel = etapa === "quartel" || etapa === "chegada" || etapa === "missao";
    const origem = quartel ? origemQuartel(f) : origemCidade(f);
    destino = rel(origem, metaDe(quartel ? `quartel_${f}` : `cidade_${f}`).inicio);
  }
  protegerQueda(player, 200);
  player.teleport({ x: destino.x, y: destino.y + 1, z: destino.z });
  barra(player, "§7Você foi levado de volta a um lugar seguro.");
}

async function garantirObra(nome, origem, player) {
  const chave = `obra_${nome}`;
  if (propMundo(chave) === 2) return;
  const ok = await construir(nome, origem, player);
  if (ok) propMundo(chave, 2);
}

async function andarAte(entidade, destino, ticks) {
  const ini = entidade.location;
  for (let t = 1; t <= ticks; t++) {
    if (!entidade.isValid) return;
    const k = t / ticks;
    const p = { x: ini.x + (destino.x - ini.x) * k, y: destino.y, z: ini.z + (destino.z - ini.z) * k };
    seguro(() => entidade.teleport(p, { facingLocation: destino }));
    await espera(1);
  }
}

export async function cenaCidade(player, f) {
  ocupado.add(player.id);
  try {
    prop(player, "etapa", "cidade");
    const D = FACCOES[f];
    const origem = origemCidade(f);
    const meta = metaDe(`cidade_${f}`);
    limparCena();
    escurecer(player, 0.5, 4, 1);
    travar(player, true);
    await irComProtecao(player, rel(origem, meta.inicio));
    titulo(player, "§7Carregando...", "Construindo sua cidade natal", 200);
    await garantirObra(`cidade_${f}`, origem, player);
    world.setTimeOfDay(1000);
    comando("weather clear");

    const casa = rel(origem, meta.inicio);
    player.teleport(casa, { facingLocation: rel(origem, meta.oficial_inicio) });
    const familia = [
      spawnCena("ww2:civil", rel(origem, meta.familia[0]), "ww2:mae", "Mãe"),
      spawnCena("ww2:civil", rel(origem, meta.familia[1]), "ww2:pai", "Pai"),
      spawnCena("ww2:civil", rel(origem, meta.familia[2]), "ww2:irma", "Irmã"),
    ];
    titulo(player, `§l${D.ano}`, `§7${D.cidade}`, 80);
    await segundos(4);
    player.sendMessage(`§7§o${D.cidade}. Uma manhã tranquila como qualquer outra...`);
    await fala(player, "Mãe", "O café está pronto! Venha antes que esfrie.", 60);

    // o oficial chega pela rua
    const oficial = spawnCena("ww2:oficial", rel(origem, meta.oficial_inicio), `ww2:${f}`, D.oficial);
    cameraLivre(player, rel(origem, meta.camera), rel(origem, meta.oficial_inicio), 2);
    barra(player, "§7Alguém está vindo pela rua...");
    await segundos(1);
    if (oficial) {
      const destino = rel(origem, meta.oficial_fim);
      cameraLivre(player, rel(origem, meta.camera), destino, 6);
      await andarAte(oficial, destino, 120);
      seguro(() => oficial.teleport(oficial.location, { facingLocation: player.location }));
    }
    for (const linha of D.convocacao) await fala(player, D.oficial, linha.replace("%s", player.name), 70);

    await mostrar(player, new ActionFormData().title("§lCarta de Convocação").body(D.carta).button("Aceitar a convocação"));

    // despedida da família
    const meio = rel(origem, meta.familia[2]);
    cameraLivre(player, { x: meio.x, y: meio.y + 2.2, z: meio.z - 5 }, { x: meio.x, y: meio.y + 1.4, z: meio.z }, 2);
    comando("weather rain 3000");
    await segundos(2);
    for (const [quem, texto] of D.despedida) await fala(player, quem, texto, 90);
    som(player, "mob.villager.no", 0.7, 0.8);
    titulo(player, " ", "§7§oVocê abraça sua família uma última vez.", 70);
    await segundos(4);

    // estação de trem
    escurecer(player, 0.8, 1.5, 0.8);
    await segundos(1);
    const embarque = rel(origem, meta.embarque);
    player.teleport(embarque, { facingLocation: rel(origem, meta.trem) });
    familia.forEach((e, i) => e && seguro(() => e.teleport({ x: embarque.x - 2 + i * 2, y: embarque.y, z: embarque.z + 3 }, { facingLocation: embarque })));
    if (oficial) seguro(() => oficial.teleport({ x: embarque.x + 4, y: embarque.y, z: embarque.z }, { facingLocation: embarque }));
    cameraNormal(player);
    travar(player, false);

    const trem = spawnCena("ww2:trem", rel(origem, meta.trem));
    if (trem) seguro(() => trem.teleport(trem.location, { rotation: { x: 0, y: -90 } }));
    await espera(10);
    const rideable = trem?.getComponent("minecraft:rideable");
    // outros recrutas já sentados no vagão
    seguro(() => rideable?.addRider(player));
    for (const nome of D.recrutas) {
      const s = spawnCena("ww2:soldado", rel(origem, meta.trem), `ww2:${f}`, nome);
      if (s) {
        seguro(() => s.triggerEvent("ww2:parado"));
        seguro(() => rideable?.addRider(s));
      }
    }
    await fala(player, D.oficial, "Todos a bordo! O trem vai partir.", 60);
    if (!seguro(() => player.getComponent("minecraft:riding")?.entityRidingOn)) {
      barra(player, "§eToque no trem para embarcar.");
      for (let t = 0; t < 600; t++) {
        if (seguro(() => player.getComponent("minecraft:riding")?.entityRidingOn)) break;
        if (t % 40 === 0) barra(player, "§eToque no vagão do trem para embarcar.");
        await espera(1);
      }
    }
    prop(player, "etapa", "trem");
    await viagemTrem(player, f, trem, familia);
  } finally {
    ocupado.delete(player.id);
    travar(player, false);
    cameraNormal(player);
  }
}

// ===========================================================================
// Cena 2: o trem parte da estação (depois a tela escurece e você chega ao quartel)
// ===========================================================================
async function viagemTrem(player, f, trem, familia) {
  const D = FACCOES[f];
  for (const p of [0.9, 1.2, 0.9]) {
    som(player, "note.flute", p, 1);
    await espera(8);
  }
  titulo(player, " ", "§7§oSua família acena na plataforma...", 80);
  familia.forEach((e) => e && seguro(() => e.teleport(e.location, { facingLocation: trem?.location ?? player.location })));

  // o trem anda devagar só dentro da cidade, onde o chão já existe
  let vel = 0;
  for (let t = 0; t < 110 && trem?.isValid; t++) {
    vel = Math.min(0.09, vel + 0.002);
    seguro(() => {
      trem.clearVelocity();
      trem.applyImpulse({ x: vel, y: -0.08, z: 0 });
    });
    if (t % 6 === 0) {
      const pos = trem.location;
      particula("minecraft:campfire_smoke_particle", { x: pos.x + 4.6, y: pos.y + 3.4, z: pos.z });
    }
    if (t === 50) {
      const [quem, texto] = D.conversaTrem[0];
      player.sendMessage(`§e${quem}:§f ${texto}`);
    }
    await espera(1);
  }
  seguro(() => trem?.clearVelocity());
  escurecer(player, 1.0, 4, 1.0);
  await segundos(1);
  titulo(player, "§7Semanas depois...", "§8A caminho do campo de treinamento", 100);
  for (const [quem, texto] of D.conversaTrem.slice(1)) player.sendMessage(`§7§o${quem}: ${texto}`);
  await chegadaQuartel(player, f, trem);
}

// ===========================================================================
// Cena 3: chegada ao quartel — uniforme e armas
// ===========================================================================
export async function chegadaQuartel(player, f, trem) {
  prop(player, "etapa", "chegada");
  const D = FACCOES[f];
  const origem = origemQuartel(f);
  const meta = metaDe(`quartel_${f}`);
  // primeiro desce do trem e some com a cena antiga, depois teleporta com proteção contra queda
  seguro(() => trem?.getComponent("minecraft:rideable")?.ejectRiders());
  await espera(5);
  limparCena();
  travar(player, true);
  await irComProtecao(player, rel(origem, meta.desembarque));
  await garantirObra(`quartel_${f}`, origem, player);
  world.setTimeOfDay(10000);
  comando("weather clear");
  protegerQueda(player, 200);
  player.teleport(rel(origem, meta.desembarque), { facingLocation: rel(origem, meta.intendente) });
  travar(player, false);
  titulo(player, "§lCampo de Treinamento", "§7Semanas depois...", 80);
  povoarQuartel(f);
  const intendente = spawnCena("ww2:oficial", rel(origem, meta.intendente), `ww2:${f}`, "Intendente");
  await segundos(3);
  await fala(player, D.oficial, "Recrutas, em forma! Peguem uniforme e armas com o intendente.", 70);
  for (let t = 0; t < 20 * 600; t += 10) {
    if (!player.isValid) return;
    const alvo = intendente?.isValid ? intendente.location : rel(origem, meta.intendente);
    if (distancia(player.location, alvo) < 4) break;
    if (t % 40 === 0) barra(player, "§eVá até a barraca do intendente (a maior barraca) para pegar seu equipamento.");
    await espera(10);
  }
  await mostrar(player, new ActionFormData().title("Intendente")
    .body(`Aqui está, soldado: seu uniforme ${D.adjetivo}, seu fuzil e algumas granadas.\n\nCuide bem deles. Eles vão cuidar de você.`)
    .button("Vestir o uniforme"));
  equipar(player, f);
  som(player, "random.levelup", 1, 1);
  titulo(player, "§lAgora você é um soldado!", `§7${D.nome}`, 80);
  prop(player, "etapa", "quartel");
  seguro(() => player.setSpawnPoint({ dimension: dim(), ...rel(origem, meta.inicio) }));
  limparCena();
  await segundos(4);
  player.sendMessage("§aAbra o §lDiário de Guerra§r§a para começar a Missão 1.");
  barra(player, "§aAbra o Diário de Guerra para começar a Missão 1.");
}

export function equipar(player, f) {
  const eq = player.getComponent("minecraft:equippable");
  const vestir = (slot, id) => seguro(() => eq?.setEquipment(slot, new ItemStack(id, 1)));
  vestir(EquipmentSlot.Head, `ww2:capacete_${f}`);
  vestir(EquipmentSlot.Chest, `ww2:uniforme_${f}`);
  vestir(EquipmentSlot.Legs, `ww2:calca_${f}`);
  vestir(EquipmentSlot.Feet, `ww2:botas_${f}`);
  darArmas(player, f);
}

export function darArmas(player, f) {
  const inv = player.getComponent("minecraft:inventory")?.container;
  if (!inv) return;
  const arma = FACCOES[f].arma;
  let temArma = false;
  let granadas = 0;
  for (let i = 0; i < inv.size; i++) {
    const it = inv.getItem(i);
    if (it?.typeId === arma) temArma = true;
    if (it?.typeId === "ww2:granada") granadas += it.amount;
  }
  if (!temArma) inv.addItem(new ItemStack(arma, 1));
  if (granadas < 6) inv.addItem(new ItemStack("ww2:granada", 6 - granadas));
}

function povoarQuartel(f) {
  const origem = origemQuartel(f);
  const meta = metaDe(`quartel_${f}`);
  if (dim().getEntities({ tags: ["ww2_quartel"] }).length > 0) return;
  meta.soldados.forEach((p, i) => {
    const s = seguro(() => dim().spawnEntity("ww2:soldado", rel(origem, p)));
    if (!s) return;
    seguro(() => s.triggerEvent(`ww2:${f}`));
    seguro(() => s.triggerEvent("ww2:parado"));
    s.addTag("ww2_quartel");
    s.nameTag = FACCOES[f].recrutas[i % FACCOES[f].recrutas.length];
  });
}

export async function irParaQuartel(player, f) {
  const origem = origemQuartel(f);
  const meta = metaDe(`quartel_${f}`);
  escurecer(player, 0.4, 1.5, 0.6);
  await irComProtecao(player, rel(origem, meta.inicio));
  await garantirObra(`quartel_${f}`, origem, player);
  player.teleport(rel(origem, meta.inicio));
  world.setTimeOfDay(6000);
  povoarQuartel(f);
  darArmas(player, f);
  seguro(() => player.setSpawnPoint({ dimension: dim(), ...rel(origem, meta.inicio) }));
  barra(player, "§7Quartel. Abra o Diário de Guerra para a próxima missão.");
}

// ===========================================================================
// Final: a volta para casa
// ===========================================================================
export async function cenaFinal(player, f) {
  ocupado.add(player.id);
  try {
    const origem = origemCidade(f);
    const meta = metaDe(`cidade_${f}`);
    escurecer(player, 0.8, 3, 1);
    await irComProtecao(player, rel(origem, meta.embarque));
    await garantirObra(`cidade_${f}`, origem, player);
    limparCena();
    world.setTimeOfDay(f === "de" ? 12500 : 6000);
    comando("weather clear");
    const chegada = rel(origem, meta.embarque);
    player.teleport(chegada);
    const nomes = [["ww2:mae", "Mãe"], ["ww2:pai", "Pai"], ["ww2:irma", "Irmã"]];
    nomes.forEach(([ev, nome], i) => spawnCena("ww2:civil", { x: chegada.x - 2 + i * 2, y: chegada.y, z: chegada.z + 3 }, ev, nome));
    for (const linha of FINAIS[f]) {
      titulo(player, " ", `§7§o${linha}`, 80);
      await segundos(5);
    }
    await fala(player, "Irmã", "Você voltou! Você voltou mesmo!", 70);
    await fala(player, "Mãe", "Meu filho... eu sabia. Eu sabia que você ia voltar.", 80);
    await fala(player, "Pai", "Bem-vindo de volta para casa.", 70);
    if (f !== "de") {
      for (let i = 0; i < 6; i++) {
        seguro(() => dim().spawnEntity("minecraft:fireworks_rocket", { x: chegada.x + (Math.random() - 0.5) * 16, y: chegada.y + 1, z: chegada.z + 8 + Math.random() * 6 }));
        await espera(10);
      }
    }
    titulo(player, "§lFIM", "§7Obrigado por jogar a Campanha WW2", 120);
    prop(player, "etapa", "fim");
  } finally {
    ocupado.delete(player.id);
  }
}

export function estaOcupado(player) {
  return ocupado.has(player.id);
}
