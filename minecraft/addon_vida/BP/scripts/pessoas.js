import { world, system } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { MORADORES, POSTO } from "./dados.js";
import { abs, zonaPorTipo, zonaEm, pertoDaCidade, cidadePronta, BAIRROS } from "./construir.js";
import {
  ler, gravar, rel, mudarRel, definirStatus, NOME_STATUS, alterar, temItem, gastarItem, conquista, nomeFilho,
} from "./estado.js";
import { dim, mostrar, titulo, barra, som, seguro, aleatorio, distancia, espera } from "./util.js";

const PORTE = (idade) => (idade < 11 ? "crianca" : idade < 17 ? "adolescente" : idade < 60 ? "adulto" : "idoso");

export function idadeDe(m, d) {
  if (m.filho) return m.idade;
  return m.idade ?? d.idade;
}

function todosMoradores(d) {
  const filhos = (d.filhos ?? []).map((f) => ({ id: f.id, nome: f.nome, visual: f.visual, papel: "filho", filho: true, idade: f.idade }));
  return [...MORADORES, ...filhos];
}

export function moradorPorId(id, d) {
  return todosMoradores(d).find((m) => m.id === id);
}

export function entidades() {
  const mapa = new Map();
  for (const e of dim().getEntities({ type: "vida:pessoa" })) {
    const id = e.getDynamicProperty("vida:id");
    if (typeof id === "string") {
      if (mapa.has(id)) seguro(() => e.remove()); // duplicata
      else mapa.set(id, e);
    }
  }
  return mapa;
}

// ---------------------------------------------------------------------------
// Onde cada um fica em cada período do dia
// ---------------------------------------------------------------------------
export function periodo() {
  const h = world.getTimeOfDay();
  if (h < 6000) return "manha";
  if (h < 12000) return "tarde";
  if (h < 18000) return "noite";
  return "madrugada";
}

function pontoDaZona(z) {
  const lista = z.pontos ?? z.carteiras ?? [z.dentro];
  const p = aleatorio(lista);
  return abs(z.bairro, [p[0] + (Math.random() - 0.5) * 2, p[1], p[2] + (Math.random() - 0.5) * 2]);
}

function destino(m, d, per) {
  if (m.papel === "filho") return pontoDaZona(zonaPorTipo("casa"));
  if (m.id === d.parceiro && d.casado) return pontoDaZona(zonaPorTipo(per === "tarde" ? "parque" : "casa"));
  if (POSTO[m.papel]) return pontoDaZona(zonaPorTipo(POSTO[m.papel]));
  const idade = idadeDe(m, d);
  let tipo;
  if (per === "manha") tipo = idade < 18 ? "escola_aula" : d.estagio === "faculdade" ? "faculdade_aula" : aleatorio(["escritorio", "shopping", "hospital"]);
  else if (per === "tarde") tipo = aleatorio(idade < 18 ? ["parque", "quadra", "lanchonete"] : ["parque", "lanchonete", "academia", "shopping"]);
  else if (per === "noite") tipo = aleatorio(idade >= 18 ? ["clube", "lanchonete", "parque"] : ["parque", "lanchonete", "ginasio"]);
  else tipo = "parque";
  const z = zonaPorTipo(tipo) ?? zonaPorTipo("parque");
  return pontoDaZona(z);
}

function preparar(e, m, d) {
  e.setDynamicProperty("vida:id", m.id);
  e.nameTag = m.nome;
  seguro(() => e.triggerEvent(`vida:v${m.visual}`));
  seguro(() => e.triggerEvent(`vida:${PORTE(idadeDe(m, d))}`));
  seguro(() => e.triggerEvent(POSTO[m.papel] || m.papel === "filho" ? "vida:parado" : "vida:passear"));
  seguro(() => e.setProperty("vida:dancando", false));
  seguro(() => e.setProperty("vida:sentado", false));
}

/** Cria quem estiver faltando (quando o jogador está perto da cidade). */
export function garantirMoradores(player) {
  const d = ler(player);
  if (!d.iniciado || !cidadePronta() || !pertoDaCidade(player.location)) return;
  const mapa = entidades();
  const per = periodo();
  for (const m of todosMoradores(d)) {
    if (mapa.has(m.id)) continue;
    const local = destino(m, d, per);
    const e = seguro(() => dim().spawnEntity("vida:pessoa", local));
    if (e) preparar(e, m, d);
  }
}

/** Leva cada morador para onde ele deveria estar neste período. */
export function posicionarMoradores(player) {
  const d = ler(player);
  if (!d.iniciado) return;
  const mapa = entidades();
  const per = periodo();
  for (const m of todosMoradores(d)) {
    const e = mapa.get(m.id);
    if (!e || brigas.has(m.id)) continue;
    const alvo = destino(m, d, per);
    seguro(() => e.teleport(alvo));
    seguro(() => e.setProperty("vida:dancando", false));
    seguro(() => e.setProperty("vida:sentado", false));
  }
}

/** Quem se afastou demais do seu lugar volta (só quando ninguém está olhando de perto). */
export function recolherPerdidos(player) {
  const d = ler(player);
  for (const [id, e] of entidades()) {
    const m = moradorPorId(id, d);
    if (!m) {
      seguro(() => e.remove());
      continue;
    }
    if (brigas.has(id) || zonaEm(e.location)) continue;
    if (!pertoDaCidade(e.location, 140) && distancia(player.location, e.location) > 24) {
      seguro(() => e.teleport(destino(m, d, periodo())));
    }
  }
}

export function atualizarIdades(player) {
  const d = ler(player);
  for (const [id, e] of entidades()) {
    const m = moradorPorId(id, d);
    if (m) seguro(() => e.triggerEvent(`vida:${PORTE(idadeDe(m, d))}`));
  }
}

/** Coloca moradores sentados (aula) ou dançando (festa) num conjunto de pontos de uma zona. */
export function reunir(player, zona, filtro, modo, quantos = 12) {
  const d = ler(player);
  const pontos = zona.carteiras ?? zona.pontos ?? [zona.dentro];
  const mapa = entidades();
  const escolhidos = [];
  let i = 0;
  for (const m of todosMoradores(d)) {
    if (!filtro(m, idadeDe(m, d))) continue;
    const e = mapa.get(m.id);
    if (!e || brigas.has(m.id)) continue;
    const p = pontos[i % pontos.length];
    i++;
    seguro(() => e.teleport(abs(zona.bairro, p)));
    seguro(() => e.triggerEvent("vida:parado"));
    seguro(() => e.setProperty(modo === "sentar" ? "vida:sentado" : "vida:dancando", true));
    escolhidos.push(e);
    if (escolhidos.length >= quantos) break;
  }
  return escolhidos;
}

export function liberar(lista) {
  for (const e of lista) {
    if (!e.isValid) continue;
    seguro(() => e.setProperty("vida:sentado", false));
    seguro(() => e.setProperty("vida:dancando", false));
    const id = e.getDynamicProperty("vida:id");
    const m = MORADORES.find((x) => x.id === id);
    if (!m || !POSTO[m.papel]) seguro(() => e.triggerEvent("vida:passear"));
  }
}

// ---------------------------------------------------------------------------
// Conversa
// ---------------------------------------------------------------------------
const FRASES = {
  engraçado: ["Sabe por que o livro de matemática ficou triste? Tinha muitos problemas!", "Hoje eu tropecei no nada. De novo."],
  simpática: ["Que bom te ver! Como você está?", "Adorei sua roupa hoje!"],
  esportista: ["Bora jogar uma partida na quadra?", "Treinei a semana toda!"],
  estudiosa: ["Você estudou para a prova?", "A biblioteca é meu lugar favorito."],
  valentão: ["Tá olhando o quê?", "Sai da frente!"],
  artista: ["Estou desenhando um mural novo!", "A música do clube ontem estava incrível."],
  nerd: ["Você viu o lançamento do jogo novo?", "Montei um computador sozinho!"],
  popular: ["Vai ter festa sexta, hein?", "Todo mundo está falando de você!"],
  tímido: ["Ah... oi.", "Eu... gostei de conversar com você."],
  líder: ["Vamos organizar um time?", "Precisamos de alguém como você no grupo."],
  gênio: ["Resolvi o problema de física em dois minutos.", "Quer ajuda com matemática?"],
  aventureira: ["Vamos explorar o parque?", "Um dia vou viajar o mundo!"],
  carinhosa: ["Você é uma pessoa muito especial.", "Fiz um bolo, quer um pedaço?"],
  piadista: ["Qual é o cúmulo da paciência? Esperar o micro-ondas sem olhar!", "Eu sou hilário, admita."],
};

function barraRel(x) {
  const n = Math.round((x.a + 100) / 20);
  return "§a" + "█".repeat(n) + "§7" + "█".repeat(10 - n);
}

export async function menuPessoa(player, e) {
  const id = e.getDynamicProperty("vida:id");
  const d = ler(player);
  const m = moradorPorId(id, d);
  if (!d.iniciado || !m) {
    barra(player, "§7Comece sua vida pelo Celular.");
    return;
  }
  const idade = idadeDe(m, d);
  const x = rel(player, id);
  const adultos = d.idade >= 18 && idade >= 18;
  const podeRomance = adultos && (m.papel === "colega" || m.papel === "rival") &&
    (!d.parceiro || d.parceiro === id) && !(d.casado && d.parceiro !== id);
  const f = new ActionFormData().title(m.nome)
    .body(`Idade: ${idade} anos\nRelação: ${NOME_STATUS[x.s]}\nAmizade: ${barraRel(x)}` +
      (adultos && x.r > 0 ? `\n§dRomance: ${x.r}/100` : ""));
  const acoes = [];
  const add = (t, fn) => {
    f.button(t);
    acoes.push(fn);
  };

  add("Conversar", async () => {
    const frase = aleatorio(FRASES[m.jeito] ?? ["Oi! Tudo bem?"]);
    player.sendMessage(`§e${m.nome}:§f ${frase}`);
    const n = mudarRel(player, id, m.papel === "rival" ? 2 : 5);
    alterar(player, { humor: 2, energia: -2 });
    if (n.s === "melhor_amigo") conquista(player, `Melhor amigo(a): ${m.nome}`);
  });
  add("Elogiar", async () => {
    const ok = Math.random() < 0.8;
    mudarRel(player, id, ok ? 8 : -3);
    player.sendMessage(ok ? `§e${m.nome}:§f Ah, obrigado(a)! Você é muito gentil.` : `§e${m.nome}:§f Hã... valeu, eu acho.`);
  });
  add("Contar uma piada", async () => {
    const ok = Math.random() < 0.6;
    mudarRel(player, id, ok ? 10 : -4);
    alterar(player, { popularidade: ok ? 2 : -1 });
    player.sendMessage(ok ? `§e${m.nome}:§f HAHAHA! Essa foi ótima!` : `§e${m.nome}:§f ...não entendi.`);
  });
  if (temItem(player, "vida:presente")) {
    add("Dar um presente", async () => {
      gastarItem(player, "vida:presente");
      mudarRel(player, id, 15, adultos ? 5 : 0);
      player.sendMessage(`§e${m.nome}:§f Para mim?! Muito obrigado(a)!`);
      som(player, "random.orb", 1.2, 1);
    });
  }
  if (m.papel === "mae" || m.papel === "pai") {
    add("Abraçar", async () => {
      mudarRel(player, id, 6);
      alterar(player, { humor: 8 });
      player.sendMessage(`§e${m.nome}:§f Eu te amo, meu bem.`);
    });
    if (d.idade < 18) {
      add("Pedir mesada", async () => {
        if (Math.random() < 0.5) {
          alterar(player, { dinheiro: 10 });
          player.sendMessage(`§e${m.nome}:§f Tome R$ 10. Use com sabedoria!`);
        } else player.sendMessage(`§e${m.nome}:§f Hoje não, querido(a). Já te dei ontem!`);
      });
    }
  }
  if (m.papel === "professor_escola" || m.papel === "professor_fac") {
    add("Tirar dúvidas", async () => {
      alterar(player, { inteligencia: 3, bonusEstudo: 1 });
      player.sendMessage(`§e${m.nome}:§f Ótima pergunta! Isso vai cair na prova.`);
    });
  }
  if (x.a < 0) {
    add("Pedir desculpas", async () => {
      mudarRel(player, id, 12);
      player.sendMessage(`§e${m.nome}:§f Tá bom... desculpas aceitas.`);
    });
  }
  if (podeRomance) {
    if (x.s !== "namorando" && x.s !== "noivo" && x.s !== "casado") {
      add("§dPaquerar", async () => {
        const ok = Math.random() < 0.45 + x.a / 250;
        mudarRel(player, id, ok ? 3 : -5, ok ? 12 : 0);
        player.sendMessage(ok ? `§d${m.nome}:§f *sorri* Você é uma graça.` : `§e${m.nome}:§f Vamos só ser amigos, tá?`);
      });
      if (x.r >= 60 && x.a >= 40) {
        add("§dPedir em namoro", async () => {
          if (Math.random() < 0.75) {
            definirStatus(player, id, "namorando");
            const n = ler(player);
            n.parceiro = id;
            gravar(player, n);
            titulo(player, "§d§lVocês estão namorando!", `§f${m.nome} disse sim`, 80);
            som(player, "random.levelup", 1.5, 1);
            conquista(player, "Primeiro namoro");
          } else {
            mudarRel(player, id, -5, -10);
            player.sendMessage(`§e${m.nome}:§f Ainda não estou pronto(a)... vamos com calma.`);
          }
        });
      }
    } else {
      add("§dDar um beijo no rosto", async () => {
        mudarRel(player, id, 3, 5);
        alterar(player, { humor: 6 });
        player.sendMessage(`§d${m.nome}:§f Adoro você.`);
      });
      if (temItem(player, "vida:flores")) {
        add("§dDar flores", async () => {
          gastarItem(player, "vida:flores");
          mudarRel(player, id, 5, 12);
          player.sendMessage(`§d${m.nome}:§f São lindas! Obrigado(a)!`);
        });
      }
      if (x.s === "namorando" && x.r >= 90 && temItem(player, "vida:anel")) {
        add("§d§lPedir em casamento", async () => {
          gastarItem(player, "vida:anel");
          definirStatus(player, id, "noivo");
          const n = ler(player);
          n.noivo = true;
          gravar(player, n);
          titulo(player, "§d§lNoivos!", `§f${m.nome} aceitou!`, 100);
          som(player, "random.levelup", 1.2, 1);
          player.sendMessage("§dMarquem o casamento na §lIgreja§r§d (faculdade): vá até lá e use o Celular.");
        });
      }
    }
  }
  if (m.papel === "colega" || m.papel === "rival") {
    add("§cProvocar", async () => {
      mudarRel(player, id, -15);
      alterar(player, { popularidade: m.papel === "rival" ? 3 : -2 });
      player.sendMessage(`§e${m.nome}:§f Ah é? Repete isso se tiver coragem!`);
    });
    add("§c§lBrigar", async () => iniciarBriga(player, e, m));
  }
  const r = await mostrar(player, f);
  if (r.canceled || r.selection === undefined) return;
  await acoes[r.selection]();
}

// ---------------------------------------------------------------------------
// Brigas (sem sangue: quem perde se rende)
// ---------------------------------------------------------------------------
export const brigas = new Map(); // id -> { e, player, fim }

async function iniciarBriga(player, e, m) {
  if (brigas.size) {
    barra(player, "§cJá tem uma briga acontecendo!");
    return;
  }
  brigas.set(m.id, { e, player, fim: system.currentTick + 20 * 25, m });
  seguro(() => e.setProperty("vida:sentado", false));
  seguro(() => e.setProperty("vida:dancando", false));
  seguro(() => e.triggerEvent("vida:briga"));
  titulo(player, "§c§lBRIGA!", `§fBata em ${m.nome} até ele(a) desistir`, 50);
  som(player, "mob.ravager.roar", 1.4, 0.6);
  mudarRel(player, m.id, -20);
}

export function aoMachucar(alvo) {
  // morador apanhando
  if (alvo.typeId === "vida:pessoa") {
    const id = alvo.getDynamicProperty("vida:id");
    const b = brigas.get(id);
    if (!b) return;
    const vida = alvo.getComponent("minecraft:health");
    if (vida && vida.currentValue <= 8) terminarBriga(id, "venceu");
    return;
  }
  // jogador apanhando
  if (alvo.typeId === "minecraft:player") {
    for (const [id, b] of brigas) {
      if (b.player.id !== alvo.id) continue;
      const vida = alvo.getComponent("minecraft:health");
      if (vida && vida.currentValue <= 6) terminarBriga(id, "perdeu");
    }
  }
}

export function verificarBrigas() {
  for (const [id, b] of brigas) if (system.currentTick > b.fim || !b.e.isValid) terminarBriga(id, "empate");
}

function terminarBriga(id, resultado) {
  const b = brigas.get(id);
  if (!b) return;
  brigas.delete(id);
  const { e, player, m } = b;
  seguro(() => e.triggerEvent("vida:calmo"));
  seguro(() => e.getComponent("minecraft:health")?.resetToMaxValue());
  seguro(() => player.getComponent("minecraft:health")?.resetToMaxValue());
  const naEscola = zonaEm(player.location)?.bairro === "escola";
  if (resultado === "venceu") {
    titulo(player, "§aVocê venceu a briga", `§7${m.nome} desistiu`, 60);
    alterar(player, { forca: 3, popularidade: 4, humor: 3 });
    conquista(player, "Venceu uma briga");
  } else if (resultado === "perdeu") {
    titulo(player, "§cVocê perdeu a briga", `§7${m.nome} venceu desta vez`, 60);
    alterar(player, { humor: -10, popularidade: -3 });
  } else {
    titulo(player, "§7A briga acabou", "§7Ninguém venceu", 50);
  }
  if (naEscola) {
    const d = ler(player);
    d.notasAno.push(2);
    gravar(player, d);
    player.sendMessage("§cProfª Helena: Brigar na escola dá suspensão! Isso vai pesar na sua nota.");
  }
}

// ---------------------------------------------------------------------------
// Casamento e filhos
// ---------------------------------------------------------------------------
export async function casamento(player) {
  const d = ler(player);
  const parceiro = moradorPorId(d.parceiro, d);
  const igreja = zonaPorTipo("igreja");
  const mapa = entidades();
  const convidados = reunir(player, igreja, (m, idade) => m.id !== d.parceiro && (m.papel === "colega" || m.papel === "mae" || m.papel === "pai") && rel(player, m.id).a >= 20, "sentar", 12);
  const noivo = mapa.get(d.parceiro);
  const cel = mapa.get("antonio");
  const altar = igreja.altar;
  seguro(() => noivo?.teleport(abs("faculdade", [altar[0] + 1, altar[1], altar[2] + 2]), { facingLocation: player.location }));
  seguro(() => cel?.teleport(abs("faculdade", altar)));
  seguro(() => player.teleport(abs("faculdade", [altar[0] - 1, altar[1], altar[2] + 2])));
  titulo(player, "§d§lO grande dia", `§fCasamento com ${parceiro.nome}`, 80);
  som(player, "block.bell.hit", 1, 1);
  await espera(80);
  player.sendMessage("§eAntônio:§f Estamos reunidos hoje para celebrar o amor de vocês dois.");
  await espera(70);
  player.sendMessage(`§eAntônio:§f ${parceiro.nome}, você aceita?  §d${parceiro.nome}: Aceito!`);
  await espera(70);
  player.sendMessage("§eAntônio:§f E você, aceita?  §dVocê: Aceito!");
  await espera(50);
  titulo(player, "§d§lRecém-casados!", "§fPodem se beijar!", 100);
  for (let i = 0; i < 6; i++) {
    seguro(() => dim().spawnEntity("minecraft:fireworks_rocket", { x: player.location.x + (Math.random() - 0.5) * 10, y: player.location.y, z: player.location.z + 6 }));
    await espera(8);
  }
  definirStatus(player, d.parceiro, "casado");
  const n = ler(player);
  n.casado = true;
  n.noivo = false;
  n.humor = 100;
  gravar(player, n);
  conquista(player, "Casou-se");
  liberar(convidados);
}

export async function terFilho(player) {
  const d = ler(player);
  const opcoes = [];
  for (let i = 0; i < 4; i++) opcoes.push(nomeFilho());
  const f = new ActionFormData().title("Um bebê chegou!").body("Que nome vocês vão dar?");
  for (const o of opcoes) f.button(o);
  const r = await mostrar(player, f);
  const nome = opcoes[r.selection ?? 0];
  const filho = { id: `filho_${Date.now() % 100000}`, nome, idade: 0, visual: [0, 1, 3, 5, 7, 12, 20, 22][Math.floor(Math.random() * 8)] };
  d.filhos = [...(d.filhos ?? []), filho];
  gravar(player, d);
  titulo(player, "§b§lBem-vindo(a), " + nome + "!", "§fSua família cresceu", 100);
  conquista(player, "Teve um filho(a)");
  garantirMoradores(player);
}

export { BAIRROS };
