import { world, system, ItemStack, ItemLockMode } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { CURSOS, EMPREGOS, NOMES_FILHOS, nomeSerie } from "./dados.js";
import { lerJSON, gravarJSON, propMundo, titulo, som, mostrar, limitar, seguro, dim, espera } from "./util.js";

export const DIAS_POR_ANO_PADRAO = 2;

export function novaVida() {
  return {
    iniciado: true, idade: 6, serie: 1, estagio: "escola", anoFac: 0, curso: null, diploma: null,
    emprego: null, nivel: 0, turnos: 0, dinheiro: 20, notasAno: [], medias: [], bonusEstudo: 0,
    energia: 100, humor: 80, popularidade: 20, forca: 10, inteligencia: 10, diaAno: 0, aulaDia: -1,
    trabalhoDia: -1, dia: 0, parceiro: null, noivo: false, casado: false, filhos: [], conquistas: [],
    geracao: 1,
  };
}

export function ler(player) {
  return lerJSON(player, "dados", { iniciado: false });
}

export function gravar(player, d) {
  gravarJSON(player, "dados", d);
}

export function relacoes(player) {
  return lerJSON(player, "rel", {});
}

export function gravarRelacoes(player, r) {
  gravarJSON(player, "rel", r);
}

export function rel(player, id) {
  const r = relacoes(player);
  return r[id] ?? { a: 0, r: 0, s: "conhecido" };
}

export function mudarRel(player, id, da = 0, dr = 0) {
  const r = relacoes(player);
  const x = r[id] ?? { a: 0, r: 0, s: "conhecido" };
  x.a = limitar(x.a + da, -100, 100);
  x.r = limitar(x.r + dr, 0, 100);
  if (x.s !== "namorando" && x.s !== "noivo" && x.s !== "casado") {
    x.s = x.a >= 85 ? "melhor_amigo" : x.a >= 50 ? "amigo" : x.a <= -30 ? "rival" : "conhecido";
  }
  r[id] = x;
  gravarRelacoes(player, r);
  return x;
}

export function definirStatus(player, id, s) {
  const r = relacoes(player);
  r[id] = { ...(r[id] ?? { a: 0, r: 0 }), s };
  gravarRelacoes(player, r);
}

export const NOME_STATUS = {
  conhecido: "Conhecido(a)", amigo: "Amigo(a)", melhor_amigo: "Melhor amigo(a)", rival: "Rival",
  namorando: "Namorando", noivo: "Noivo(a)", casado: "Casado(a)",
};

export function alterar(player, mudancas) {
  const d = ler(player);
  for (const [k, v] of Object.entries(mudancas)) {
    if (k === "dinheiro") d.dinheiro = Math.max(0, Math.round(d.dinheiro + v));
    else d[k] = limitar((d[k] ?? 0) + v, 0, k === "energia" || k === "humor" || k === "popularidade" ? 100 : 999);
  }
  gravar(player, d);
  return d;
}

export function pagar(player, valor) {
  const d = ler(player);
  if (d.dinheiro < valor) return false;
  d.dinheiro -= valor;
  gravar(player, d);
  return true;
}

export function textoEstagio(d) {
  if (d.estagio === "escola") return nomeSerie(d.serie);
  if (d.estagio === "faculdade") return `${d.anoFac}º ano de ${CURSOS[d.curso]?.nome ?? "faculdade"}`;
  if (d.estagio === "aposentado") return "Aposentado(a)";
  return d.emprego ? EMPREGOS[d.emprego].nome : "Desempregado(a)";
}

export function diasPorAno() {
  return Number(propMundo("dias_por_ano") ?? DIAS_POR_ANO_PADRAO);
}

export function conquista(player, texto) {
  const d = ler(player);
  if (d.conquistas.includes(texto)) return;
  d.conquistas.push(texto);
  gravar(player, d);
  player.sendMessage(`§6★ Conquista: ${texto}`);
  som(player, "random.levelup", 1.4, 0.6);
}

export function darItem(player, id, qtd = 1) {
  const inv = player.getComponent("minecraft:inventory")?.container;
  if (inv) inv.addItem(new ItemStack(id, qtd));
}

export function temItem(player, id) {
  const inv = player.getComponent("minecraft:inventory")?.container;
  if (!inv) return false;
  for (let i = 0; i < inv.size; i++) if (inv.getItem(i)?.typeId === id) return true;
  return false;
}

export function gastarItem(player, id) {
  const inv = player.getComponent("minecraft:inventory")?.container;
  if (!inv) return false;
  for (let i = 0; i < inv.size; i++) {
    const it = inv.getItem(i);
    if (it?.typeId === id) {
      if (it.amount > 1) {
        it.amount -= 1;
        inv.setItem(i, it);
      } else inv.setItem(i);
      return true;
    }
  }
  return false;
}

export function garantirCelular(player) {
  if (temItem(player, "vida:celular")) return;
  const inv = player.getComponent("minecraft:inventory")?.container;
  if (!inv) return;
  const c = new ItemStack("vida:celular", 1);
  c.lockMode = ItemLockMode.inventory;
  c.keepOnDeath = true;
  if (inv.emptySlotsCount > 0) inv.addItem(c);
  else inv.setItem(8, c);
}

// ---------------------------------------------------------------------------
// Passagem do tempo
// ---------------------------------------------------------------------------
let ultimaHora = -1;

/** Para quando o script muda a hora (dormir): evita contar um dia a mais. */
export function marcarHora() {
  ultimaHora = world.getTimeOfDay();
}

/** Chamado a cada segundo: detecta a virada do dia. */
export function verificarDia(aoNovoDia) {
  const h = world.getTimeOfDay();
  if (ultimaHora >= 0 && h + 12000 < ultimaHora) aoNovoDia();
  ultimaHora = h;
}

export async function novoDia(player, aoFimDoAno) {
  const d = ler(player);
  if (!d.iniciado) return;
  d.dia += 1;
  d.diaAno += 1;
  d.energia = limitar(d.energia + 40);
  if (d.idade < 14) d.dinheiro += 5; // mesada
  if (d.estagio === "aposentado") d.dinheiro += 60;
  gravar(player, d);
  player.sendMessage(`§7— Dia ${d.dia} — (${d.diaAno}/${diasPorAno()} do ano)`);
  if (d.diaAno >= diasPorAno()) await aoFimDoAno(player);
}

export async function fimDoAno(player, aoMudarIdade) {
  const d = ler(player);
  d.diaAno = 0;
  d.idade += 1;
  const media = d.notasAno.length ? d.notasAno.reduce((a, b) => a + b, 0) / d.notasAno.length : 0;
  d.notasAno = [];
  d.humor = limitar(d.humor + 10);
  d.filhos = (d.filhos ?? []).map((f) => ({ ...f, idade: f.idade + 1 }));
  gravar(player, d);
  titulo(player, "§6§lFeliz aniversário!", `§fAgora você tem ${d.idade} anos`, 100);
  som(player, "random.levelup", 1, 1);
  for (let i = 0; i < 4; i++) {
    seguro(() => dim().spawnEntity("minecraft:fireworks_rocket", {
      x: player.location.x + (Math.random() - 0.5) * 8, y: player.location.y + 1, z: player.location.z + (Math.random() - 0.5) * 8,
    }));
  }
  if (d.idade < 18) {
    alterar(player, { dinheiro: 20 });
    player.sendMessage("§aSeus pais te deram R$ 20 de presente!");
  }
  await espera(80);
  await avaliarAno(player, media);
  aoMudarIdade?.(player);
}

async function avaliarAno(player, media) {
  let d = ler(player);
  const m = Math.round(media * 10) / 10;
  if (d.estagio === "escola") {
    d.medias.push(m);
    if (m >= 6) {
      d.serie += 1;
      gravar(player, d);
      await mostrar(player, new ActionFormData().title("Boletim")
        .body(`Média do ano: §a${m}§r\n\nVocê passou de ano! Agora está no ${nomeSerie(d.serie)}.`).button("Oba!"));
    } else {
      gravar(player, d);
      await mostrar(player, new ActionFormData().title("Boletim")
        .body(`Média do ano: §c${m}§r\n\nVocê não passou de ano e vai repetir o ${nomeSerie(d.serie)}.\n\nDica: assista às aulas e estude em casa ou na biblioteca.`).button("Vou me esforçar"));
    }
    d = ler(player);
    if (d.serie > 12) await formaturaEscola(player);
  } else if (d.estagio === "faculdade") {
    if (m >= 6) {
      d.anoFac += 1;
      gravar(player, d);
      if (d.anoFac > 4) await formaturaFaculdade(player);
      else await mostrar(player, new ActionFormData().title("Faculdade").body(`Média do ano: §a${m}§r\nVocê passou para o ${d.anoFac}º ano.`).button("Ok"));
    } else {
      gravar(player, d);
      await mostrar(player, new ActionFormData().title("Faculdade").body(`Média do ano: §c${m}§r\nVocê vai repetir o ${d.anoFac}º ano.`).button("Ok"));
    }
  } else if (d.estagio === "adulto" && d.idade >= 65) {
    d.estagio = "aposentado";
    d.emprego = null;
    gravar(player, d);
    await mostrar(player, new ActionFormData().title("Aposentadoria")
      .body("Depois de tantos anos de trabalho, você se aposentou! Agora recebe uma pensão todo dia e tem tempo para a família e os amigos.").button("Aproveitar a vida"));
    conquista(player, "Aposentado(a)");
  }
}

async function formaturaEscola(player) {
  const d = ler(player);
  const medio = d.medias.slice(-3);
  const geral = medio.length ? medio.reduce((a, b) => a + b, 0) / medio.length : 0;
  titulo(player, "§6§lFormatura!", "§fVocê terminou o Ensino Médio", 100);
  conquista(player, "Formado(a) no Ensino Médio");
  if (geral >= 6.5) {
    const chaves = Object.keys(CURSOS);
    const f = new ActionFormData().title("Vestibular")
      .body(`Média do Ensino Médio: §a${Math.round(geral * 10) / 10}§r\n\nVocê passou no vestibular! Escolha seu curso:`);
    for (const k of chaves) f.button(CURSOS[k].nome);
    const r = await mostrar(player, f);
    const escolha = chaves[r.selection ?? 0];
    const n = ler(player);
    n.estagio = "faculdade";
    n.curso = escolha;
    n.anoFac = 1;
    gravar(player, n);
    conquista(player, "Entrou na faculdade");
    player.sendMessage(`§aBem-vindo(a) ao curso de ${CURSOS[escolha].nome}! As aulas são no Auditório da Faculdade.`);
  } else {
    const r = await mostrar(player, new ActionFormData().title("Vestibular")
      .body(`Média do Ensino Médio: §c${Math.round(geral * 10) / 10}§r\n\nNão deu para passar no vestibular desta vez.`)
      .button("Começar a trabalhar").button("Estudar e tentar de novo"));
    const n = ler(player);
    if (r.selection === 1) {
      n.serie = 12;
      n.medias = n.medias.slice(0, -1);
      player.sendMessage("§eVocê vai refazer o último ano para tentar de novo.");
    } else {
      n.estagio = "adulto";
      player.sendMessage("§eVocê agora é adulto(a). Use o Celular → 'Procurar emprego'.");
    }
    gravar(player, n);
  }
}

async function formaturaFaculdade(player) {
  const d = ler(player);
  d.estagio = "adulto";
  d.diploma = d.curso;
  gravar(player, d);
  darItem(player, "vida:diploma");
  titulo(player, "§6§lFormado(a)!", `§f${CURSOS[d.curso].nome}`, 100);
  conquista(player, `Diploma em ${CURSOS[d.curso].nome}`);
  await mostrar(player, new ActionFormData().title("Formatura")
    .body(`Parabéns! Você é formado(a) em ${CURSOS[d.curso].nome}.\n\nAgora pode trabalhar como ${EMPREGOS[CURSOS[d.curso].emprego].nome}. Use o Celular → 'Procurar emprego'.`).button("Comemorar!"));
}

export function nomeFilho() {
  return NOMES_FILHOS[Math.floor(Math.random() * NOMES_FILHOS.length)];
}

export { system };
