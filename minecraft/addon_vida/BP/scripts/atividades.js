import { world } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { CURSOS, EMPREGOS, LOJA, AJUDA, pergunta, nomeSerie } from "./dados.js";
import { abs, zonas, zonaEm, garantirCidade, detectarChao, cidadePronta } from "./construir.js";
import {
  ler, gravar, novaVida, alterar, pagar, textoEstagio, darItem, conquista, marcarHora, relacoes, NOME_STATUS,
  diasPorAno, temItem, mudarRel,
} from "./estado.js";
import { garantirMoradores, posicionarMoradores, reunir, liberar, casamento, terFilho, moradorPorId, idadeDe } from "./pessoas.js";
import { mostrar, titulo, barra, som, seguro, espera, propMundo, emCena, particula, limitar, ganchos } from "./util.js";

// ===========================================================================
// Celular
// ===========================================================================
export async function abrirCelular(player) {
  if (emCena.has(player.id)) {
    barra(player, "§7Aguarde...");
    return;
  }
  const d = ler(player);
  if (!d.iniciado) return telaInicial(player);
  const zona = zonaEm(player.location);
  const f = new ActionFormData().title("§lMinha Vida")
    .body(`${player.name}, ${d.idade} anos\n${textoEstagio(d)}\n\n` +
      `Dinheiro: §aR$ ${d.dinheiro}§r\nEnergia: ${d.energia}   Humor: ${d.humor}\n` +
      `Força: ${d.forca}   Inteligência: ${d.inteligencia}   Popularidade: ${d.popularidade}` +
      (d.estagio === "escola" || d.estagio === "faculdade" ? `\nNotas deste ano: ${d.notasAno.length ? d.notasAno.join(", ") : "nenhuma"}` : "") +
      `\n\nVocê está em: §e${zona ? zona.nome : "rua"}`);
  const acoes = [];
  const add = (t, icone, fn) => {
    f.button(t, icone);
    acoes.push(fn);
  };
  if (zona) add(`§lFazer aqui: ${zona.nome}`, "textures/items/vida_celular", () => menuZona(player, zona));
  add("Ir para...", "textures/items/vida_celular", () => irPara(player));
  add("Relacionamentos", "textures/items/vida_presente", () => verRelacoes(player));
  if (d.estagio === "adulto" || (d.idade >= 14 && d.estagio !== "aposentado")) add("Procurar emprego", "textures/items/vida_diploma", () => procurarEmprego(player));
  add("Conquistas", "textures/items/vida_diploma", () => mostrar(player, new ActionFormData().title("Conquistas")
    .body(d.conquistas.length ? d.conquistas.map((c) => "★ " + c).join("\n") : "Nenhuma ainda.").button("Voltar")));
  add("Avançar o tempo (pular 1 dia)", "textures/items/vida_celular", () => dormir(player, true));
  add("Configurações", "textures/items/vida_celular", () => configuracoes(player));
  add("Como jogar", "textures/items/vida_celular", () => mostrar(player, new ActionFormData().title("Como jogar").body(AJUDA).button("Voltar")));
  const r = await mostrar(player, f);
  if (r.canceled || r.selection === undefined) return;
  await acoes[r.selection]();
}

async function telaInicial(player) {
  const r = await mostrar(player, new ActionFormData().title("§lVida na Cidade")
    .body("Viva uma vida inteira numa cidade grande!\n\nComece aos 6 anos na escola, faça amigos, vá a festas, entre na faculdade, " +
      "arrume um emprego, encontre o amor (a partir dos 18 anos), case, tenha filhos e envelheça.\n\n" +
      "A cada poucos dias do Minecraft, você faz aniversário.")
    .button("§lComeçar minha vida").button("Como jogar"));
  if (r.selection === 1) return mostrar(player, new ActionFormData().title("Como jogar").body(AJUDA).button("Voltar"));
  if (r.selection !== 0) return;
  await comecarVida(player, novaVida());
}

export async function comecarVida(player, dados) {
  emCena.add(player.id);
  try {
    detectarChao(player);
    gravar(player, dados);
    propMundo("vida_dono", player.id);
    const casa = zonas().find((z) => z.tipo === "casa");
    seguro(() => player.addEffect("slow_falling", 600, { showParticles: false }));
    seguro(() => player.addEffect("resistance", 600, { amplifier: 4, showParticles: false }));
    player.teleport(abs(casa.bairro, [casa.dentro[0], casa.dentro[1] + 2, casa.dentro[2]]));
    await garantirCidade(player);
    player.teleport(abs(casa.bairro, casa.porta));
    seguro(() => player.setSpawnPoint({ dimension: player.dimension, ...abs(casa.bairro, casa.porta) }));
    world.setTimeOfDay(500);
    marcarHora();
    garantirMoradores(player);
    await espera(20);
    posicionarMoradores(player);
    titulo(player, "§l§bVida na Cidade", `§f${dados.idade} anos — ${textoEstagio(dados)}`, 100);
    await espera(60);
    player.sendMessage("§eMãe:§f Bom dia, meu amor! Hoje tem aula. A escola fica no bairro ao sul.");
    player.sendMessage("§7Use o §lCelular§r§7 → 'Ir para...' → Sala de aula, e depois 'Fazer aqui' para assistir à aula.");
  } finally {
    emCena.delete(player.id);
  }
}

async function configuracoes(player) {
  const opcoes = [1, 2, 3, 5];
  const f = new ActionFormData().title("Configurações").body(`Velocidade da vida: hoje ${diasPorAno()} dia(s) do Minecraft = 1 ano.`);
  for (const o of opcoes) f.button(`${o} dia(s) = 1 ano`);
  f.button("§cRecomeçar a vida do zero");
  const r = await mostrar(player, f);
  if (r.selection === undefined) return;
  if (r.selection < opcoes.length) {
    propMundo("dias_por_ano", opcoes[r.selection]);
    barra(player, `§aAgora ${opcoes[r.selection]} dia(s) = 1 ano.`);
  } else {
    const c = await mostrar(player, new ActionFormData().title("Recomeçar?").body("Toda a sua vida será apagada.").button("§cSim").button("Não"));
    if (c.selection === 0) {
      player.setDynamicProperty("vida:rel", undefined);
      await comecarVida(player, novaVida());
    }
  }
}

async function irPara(player) {
  const d = ler(player);
  const lista = zonas();
  const f = new ActionFormData().title("Ir para...").body(d.idade >= 18 ? "Ônibus: R$ 3 por viagem." : "Ônibus grátis para estudantes.");
  for (const z of lista) f.button(z.nome);
  const r = await mostrar(player, f);
  if (r.selection === undefined) return;
  if (d.idade >= 18 && !pagar(player, 3)) {
    barra(player, "§cSem dinheiro para o ônibus.");
    return;
  }
  const z = lista[r.selection];
  seguro(() => player.addEffect("resistance", 60, { amplifier: 4, showParticles: false }));
  player.teleport(abs(z.bairro, z.porta ?? z.dentro));
  barra(player, `§7Você chegou: ${z.nome}`);
}

async function verRelacoes(player) {
  const d = ler(player);
  const r = relacoes(player);
  const linhas = Object.entries(r).map(([id, x]) => {
    const m = moradorPorId(id, d);
    return m ? `${m.nome}: ${NOME_STATUS[x.s]} (amizade ${x.a}${x.r ? `, romance ${x.r}` : ""})` : null;
  }).filter(Boolean);
  const filhos = (d.filhos ?? []).map((fi) => `${fi.nome}: filho(a), ${fi.idade} anos`);
  await mostrar(player, new ActionFormData().title("Relacionamentos")
    .body([...linhas, ...filhos].join("\n") || "Você ainda não conhece ninguém. Toque nas pessoas e escolha 'Conversar'.").button("Voltar"));
}

async function procurarEmprego(player) {
  const d = ler(player);
  const disponiveis = Object.entries(EMPREGOS).filter(([, e]) => {
    if (d.idade < 18) return e.local === "lanchonete" || e.local === "shopping";
    if (e.diploma) return d.diploma === e.diploma;
    if (e.requisito === "forca") return d.forca >= 40;
    return true;
  });
  const f = new ActionFormData().title("Vagas de emprego")
    .body(`${d.emprego ? `Emprego atual: ${EMPREGOS[d.emprego].nome}\n\n` : ""}${d.idade < 18 ? "Menores de idade: só meio período." : "Escolha uma vaga:"}`);
  for (const [, e] of disponiveis) f.button(`${e.nome}\n§8R$ ${e.salario} por turno`);
  const r = await mostrar(player, f);
  if (r.selection === undefined) return;
  const [chave, e] = disponiveis[r.selection];
  d.emprego = chave;
  d.nivel = 0;
  d.turnos = 0;
  gravar(player, d);
  titulo(player, "§aContratado(a)!", e.nome, 70);
  const z = zonas().find((zz) => zz.tipo === e.local);
  player.sendMessage(`§aVocê trabalha em: ${z?.nome ?? e.local}. Vá até lá e use o Celular → 'Fazer aqui' → Trabalhar.`);
  conquista(player, "Primeiro emprego");
}

// ===========================================================================
// Atividades em cada lugar
// ===========================================================================
async function menuZona(player, zona) {
  const d = ler(player);
  const h = world.getTimeOfDay();
  const dia = h < 12000;
  const f = new ActionFormData().title(zona.nome);
  const acoes = [];
  const add = (t, fn) => {
    f.button(t);
    acoes.push(fn);
  };
  const t = zona.tipo;

  if (t === "casa") {
    add("Dormir (próximo dia)", () => dormir(player, false));
    add("Comer em casa (+20 energia)", async () => {
      alterar(player, { energia: 20 });
      barra(player, "§aHum, comida caseira!");
    });
    add("Estudar (+inteligência)", async () => estudar(player));
    add("Jogar videogame (+humor)", async () => {
      alterar(player, { humor: 12, energia: -5 });
      barra(player, "§aVocê zerou uma fase difícil!");
    });
    if (d.casado && d.idade >= 22 && d.idade <= 45) add("§bTer um bebê", () => terFilho(player));
  }
  if (t === "escola_aula") {
    if (d.estagio === "escola") add(dia ? "§lAssistir à aula" : "Aula (só de dia)", () => aula(player, zona, false));
    if (d.emprego === "professor") add("Trabalhar: dar aula", () => trabalhar(player, zona));
  }
  if (t === "faculdade_aula" && d.estagio === "faculdade") add(dia ? "§lAssistir à aula" : "Aula (só de dia)", () => aula(player, zona, true));
  if (t === "biblioteca") add("Estudar na biblioteca", async () => estudar(player, 2));
  if (t === "quadra") {
    add("Jogar futebol", () => esporte(player, "futebol"));
    add("Jogar basquete", () => esporte(player, "basquete"));
  }
  if (t === "ginasio") add(d.idade < 18 ? "§dFesta da escola" : "§dBaile dos ex-alunos", () => festa(player, zona, (m, idade) => Math.abs(idade - d.idade) <= 3));
  if (t === "clube") {
    if (d.idade < 18) add("§7Festa no clube (só +18)", async () => barra(player, "§cO segurança não deixou você entrar: só maiores de 18."));
    else add(h >= 12000 ? "§dCurtir a festa" : "§dCurtir a festa (melhor à noite)", () => festa(player, zona, (m, idade) => idade >= 18 && (m.papel === "colega" || m.papel === "rival" || m.papel === "academia")));
  }
  if (t === "lanchonete") {
    add("Comer um lanche (R$ 8, +30 energia)", async () => {
      if (!pagar(player, 8)) return barra(player, "§cSem dinheiro.");
      alterar(player, { energia: 30, humor: 4 });
      barra(player, "§aQue hambúrguer delicioso!");
    });
    if (d.parceiro) add("§dLevar seu amor para um encontro (R$ 20)", () => encontro(player));
  }
  if (t === "shopping") {
    for (const [chave, it] of Object.entries(LOJA)) {
      add(`Comprar ${it.nome} — R$ ${it.preco}`, async () => {
        if (!pagar(player, it.preco)) return barra(player, "§cSem dinheiro.");
        if (it.item) darItem(player, it.item);
        else alterar(player, { humor: 10, popularidade: 3 });
        barra(player, `§aVocê comprou: ${it.nome}`);
        som(player, "random.orb", 1.2, 1);
        if (chave === "anel") conquista(player, "Comprou um anel");
      });
    }
  }
  if (t === "academia") {
    add("Treinar (R$ 5, +força)", async () => {
      if (d.energia < 20) return barra(player, "§cVocê está cansado(a) demais.");
      if (d.idade >= 12 && !pagar(player, 5)) return barra(player, "§cSem dinheiro.");
      alterar(player, { forca: 4, energia: -20, humor: 3 });
      som(player, "random.anvil_land", 1.6, 0.4);
      barra(player, "§aVocê treinou pesado! +força");
    });
  }
  if (t === "parque") {
    add("Passear (+humor)", async () => {
      alterar(player, { humor: 8, energia: -3 });
      barra(player, "§aQue dia bonito!");
    });
    add("Correr (+força)", async () => {
      alterar(player, { forca: 2, energia: -10 });
      barra(player, "§aVocê correu 5 km!");
    });
    if (d.parceiro) add("§dPiquenique com seu amor", () => encontro(player));
  }
  if (t === "hospital") {
    add("Fazer um check-up (R$ 20)", async () => {
      if (!pagar(player, 20)) return barra(player, "§cSem dinheiro.");
      seguro(() => player.getComponent("minecraft:health")?.resetToMaxValue());
      alterar(player, { energia: 15 });
      barra(player, "§aDr. Paulo: Você está ótimo(a)!");
    });
  }
  if (t === "igreja" && d.noivo) add("§d§lCasar agora", () => comCena(player, () => casamento(player)));
  if (t === "prefeitura") add("Agência de empregos", () => procurarEmprego(player));
  // trabalho no lugar certo
  if (d.emprego && EMPREGOS[d.emprego].local === t && t !== "escola_aula") add(`§aTrabalhar (${EMPREGOS[d.emprego].nome})`, () => trabalhar(player, zona));
  if (d.idade >= 14 && d.idade < 18 && t === "lanchonete" && !d.emprego) add("Bico de meio período (R$ 15)", () => trabalhar(player, zona, 15));

  if (!acoes.length) {
    barra(player, "§7Nada para fazer aqui agora.");
    return;
  }
  const r = await mostrar(player, f);
  if (r.canceled || r.selection === undefined) return;
  await acoes[r.selection]();
}

async function comCena(player, fn) {
  emCena.add(player.id);
  try {
    await fn();
  } finally {
    emCena.delete(player.id);
  }
}

export async function dormir(player, pular) {
  const d = ler(player);
  if (!pular && world.getTimeOfDay() < 11000 && d.energia > 40) {
    barra(player, "§7Ainda é cedo para dormir.");
    return;
  }
  emCena.add(player.id);
  try {
    seguro(() => player.camera.fade({ fadeTime: { fadeInTime: 0.8, holdTime: 1.5, fadeOutTime: 0.8 }, fadeColor: { red: 0, green: 0, blue: 0 } }));
    await espera(20);
    world.setTimeOfDay(500);
    marcarHora();
    alterar(player, { energia: 100 });
    titulo(player, "§fBom dia!", "§7Um novo dia começou", 50);
    if (ganchos.aoNovoDia) await ganchos.aoNovoDia(player);
  } finally {
    emCena.delete(player.id);
  }
}

async function estudar(player, bonus = 1) {
  const d = ler(player);
  if (d.energia < 15) return barra(player, "§cCansado(a) demais para estudar.");
  alterar(player, { inteligencia: 2 + bonus, bonusEstudo: bonus, energia: -12, humor: -2 });
  barra(player, "§aVocê estudou bastante! A próxima aula vai ser mais fácil.");
}

async function aula(player, zona, faculdade) {
  const d = ler(player);
  if (world.getTimeOfDay() >= 12000) return barra(player, "§7As aulas são de manhã e à tarde. Volte amanhã!");
  if (d.aulaDia === d.dia) return barra(player, "§7Você já assistiu à aula hoje.");
  if (d.energia < 15) return barra(player, "§cVocê está cansado(a) demais. Durma ou coma algo.");
  await comCena(player, async () => {
    const turma = reunir(player, zona, (m, idade) => (m.papel === "colega" || m.papel === "rival") && Math.abs(idade - d.idade) <= 2, "sentar", 14);
    const prof = reunir(player, { ...zona, carteiras: [zona.professor] }, (m) => m.papel === (faculdade ? "professor_fac" : "professor_escola"), "nada", 1);
    for (const p of prof) seguro(() => p.setProperty("vida:dancando", false));
    player.teleport(abs(zona.bairro, zona.dentro), { facingLocation: abs(zona.bairro, zona.professor) });
    titulo(player, faculdade ? "§lAula na faculdade" : "§lHora da aula", faculdade ? CURSOS[d.curso].nome : nomeSerie(d.serie), 50);
    await espera(40);
    let acertos = 0;
    const total = 5;
    for (let i = 0; i < total; i++) {
      const q = pergunta(d.estagio === "escola" ? d.serie : 12, faculdade ? d.curso : null);
      const f = new ActionFormData().title(`Pergunta ${i + 1}/${total}`).body(q.p);
      for (const o of q.opcoes) f.button(o.t);
      const r = await mostrar(player, f);
      if (r.selection === undefined) break;
      if (q.opcoes[r.selection].ok) {
        acertos++;
        som(player, "random.orb", 1.4, 0.7);
        barra(player, "§aCerto!");
      } else {
        som(player, "note.bass", 0.6, 0.7);
        barra(player, `§cErrado! A resposta era: ${q.opcoes.find((o) => o.ok).t}`);
      }
      await espera(15);
    }
    const n = ler(player);
    const nota = Math.min(10, acertos * 2 + (n.bonusEstudo > 0 ? 1 : 0));
    n.notasAno.push(nota);
    n.bonusEstudo = 0;
    n.aulaDia = n.dia;
    n.energia = limitar(n.energia - 15);
    n.inteligencia += acertos;
    gravar(player, n);
    titulo(player, nota >= 6 ? `§aNota ${nota}` : `§cNota ${nota}`, `${acertos} de ${total} acertos`, 70);
    if (nota === 10) conquista(player, "Tirou 10 numa prova");
    liberar([...turma, ...prof]);
  });
}

async function esporte(player, tipo) {
  const d = ler(player);
  if (d.energia < 20) return barra(player, "§cCansado(a) demais para jogar.");
  const chance = 0.35 + d.forca / 200;
  const venceu = Math.random() < chance;
  alterar(player, { energia: -20, forca: 2, popularidade: venceu ? 6 : 1, humor: venceu ? 10 : 2 });
  titulo(player, venceu ? "§a§lVITÓRIA!" : "§7Derrota...", `Partida de ${tipo}`, 60);
  if (venceu) conquista(player, `Venceu no ${tipo}`);
}

async function festa(player, zona, filtro) {
  const d = ler(player);
  if (d.energia < 20) return barra(player, "§cVocê está cansado(a) demais para festejar.");
  await comCena(player, async () => {
    const pessoas = reunir(player, zona, filtro, "dancar", 14);
    player.teleport(abs(zona.bairro, zona.dentro));
    seguro(() => player.playSound("record.chirp", { volume: 0.8 }));
    titulo(player, "§d§lFESTA!", "§fDance, converse e divirta-se", 60);
    for (let i = 0; i < 12; i++) {
      for (let k = 0; k < 4; k++) {
        const p = zona.pontos[Math.floor(Math.random() * zona.pontos.length)];
        particula("minecraft:note_particle", { ...abs(zona.bairro, p), y: abs(zona.bairro, p).y + 2.5 });
      }
      await espera(10);
    }
    const r = await mostrar(player, new ActionFormData().title("Festa")
      .body(`${pessoas.length} pessoas dançando!`).button("Dançar muito").button("Conversar com todo mundo").button("Ir embora"));
    if (r.selection === 0) {
      alterar(player, { humor: 15, energia: -20, popularidade: 4 });
      barra(player, "§dVocê arrasou na pista!");
    } else if (r.selection === 1) {
      alterar(player, { popularidade: 8, energia: -10, humor: 6 });
      barra(player, "§dVocê fez novos amigos!");
    }
    conquista(player, "Foi a uma festa");
    await espera(100);
    liberar(pessoas);
  });
}

async function encontro(player) {
  const d = ler(player);
  if (!pagar(player, 20)) return barra(player, "§cSem dinheiro para o encontro.");
  const m = moradorPorId(d.parceiro, d);
  mudarRel(player, d.parceiro, 5, 10);
  alterar(player, { humor: 12, energia: -5 });
  titulo(player, "§d§lEncontro", `§fUm momento especial com ${m?.nome ?? "seu amor"}`, 70);
  som(player, "random.orb", 1.6, 1);
}

async function trabalhar(player, zona, valorFixo) {
  const d = ler(player);
  if (d.energia < 25) return barra(player, "§cCansado(a) demais para trabalhar.");
  if (d.trabalhoDia === d.dia && !valorFixo) return barra(player, "§7Você já trabalhou hoje. Volte amanhã!");
  await comCena(player, async () => {
    titulo(player, "§lTrabalhando...", zona.nome, 60);
    await espera(60);
    const n = ler(player);
    const base = valorFixo ?? EMPREGOS[n.emprego].salario;
    const ganho = Math.round(base * Math.pow(1.3, n.nivel ?? 0));
    n.dinheiro += ganho;
    n.energia = limitar(n.energia - 25);
    n.trabalhoDia = n.dia;
    n.turnos = (n.turnos ?? 0) + 1;
    let promovido = false;
    if (!valorFixo && n.turnos % 8 === 0) {
      n.nivel = (n.nivel ?? 0) + 1;
      promovido = true;
    }
    gravar(player, n);
    titulo(player, `§a+ R$ ${ganho}`, promovido ? "§6Você foi promovido(a)!" : "Bom trabalho!", 60);
    if (promovido) conquista(player, `Promoção nível ${n.nivel}`);
  });
}

/** Aos 85 anos: resumo da vida e opção de continuar com um filho. */
export async function fimDaVida(player) {
  const d = ler(player);
  const texto = `Você viveu ${d.idade} anos.\n\n${d.conquistas.map((c) => "★ " + c).join("\n") || "Uma vida tranquila."}\n\n` +
    `Patrimônio: R$ ${d.dinheiro}\nFilhos: ${(d.filhos ?? []).map((f) => f.nome).join(", ") || "nenhum"}`;
  const filho = (d.filhos ?? []).find((f) => f.idade >= 6);
  const f = new ActionFormData().title("§lSua história").body(texto);
  if (filho) f.button(`Continuar como ${filho.nome}`);
  f.button("Começar uma vida nova");
  const r = await mostrar(player, f);
  const nova = novaVida();
  nova.geracao = (d.geracao ?? 1) + 1;
  nova.dinheiro = 20 + Math.floor(d.dinheiro / 2);
  if (filho && r.selection === 0) {
    nova.idade = Math.min(filho.idade, 17);
    nova.serie = Math.max(1, Math.min(12, nova.idade - 5));
    player.sendMessage(`§bVocê agora é ${filho.nome}, ${nova.idade} anos. A herança da família é R$ ${nova.dinheiro}.`);
  }
  player.setDynamicProperty("vida:rel", undefined);
  await comecarVida(player, nova);
}

export { cidadePronta, temItem, idadeDe };
