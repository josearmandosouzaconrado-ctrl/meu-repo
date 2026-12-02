// Dados do "Vida na Cidade": moradores, perguntas das aulas, cursos, empregos e loja.

// papel: colega | rival | professor_escola | professor_ed_fisica | professor_fac | lanchonete | academia |
//        medico | chefe | celebrante | mae | pai
// idade: "colega" acompanha a idade do jogador; senão é um número fixo.
export const MORADORES = [
  { id: "lucas", nome: "Lucas", visual: 0, papel: "colega", jeito: "engraçado" },
  { id: "ana", nome: "Ana", visual: 1, papel: "colega", jeito: "simpática" },
  { id: "pedro", nome: "Pedro", visual: 2, papel: "colega", jeito: "esportista" },
  { id: "julia", nome: "Júlia", visual: 3, papel: "colega", jeito: "estudiosa" },
  { id: "diego", nome: "Diego", visual: 4, papel: "rival", jeito: "valentão" },
  { id: "bia", nome: "Bia", visual: 5, papel: "colega", jeito: "artista" },
  { id: "rafa", nome: "Rafa", visual: 6, papel: "colega", jeito: "nerd" },
  { id: "mari", nome: "Mari", visual: 7, papel: "colega", jeito: "popular" },
  { id: "theo", nome: "Théo", visual: 8, papel: "colega", jeito: "tímido" },
  { id: "lara", nome: "Lara", visual: 9, papel: "colega", jeito: "líder" },
  { id: "caio", nome: "Caio", visual: 10, papel: "colega", jeito: "gênio" },
  { id: "nina", nome: "Nina", visual: 12, papel: "colega", jeito: "aventureira" },
  { id: "gabi", nome: "Gabi", visual: 22, papel: "colega", jeito: "carinhosa" },
  { id: "enzo", nome: "Enzo", visual: 20, papel: "colega", jeito: "piadista" },
  { id: "mae", nome: "Mãe", visual: 15, papel: "mae", idade: 34 },
  { id: "pai", nome: "Pai", visual: 14, papel: "pai", idade: 36 },
  { id: "helena", nome: "Profª Helena", visual: 13, papel: "professor_escola", idade: 42 },
  { id: "carlos", nome: "Prof. Carlos", visual: 23, papel: "professor_ed_fisica", idade: 35 },
  { id: "sofia", nome: "Drª Sofia", visual: 19, papel: "professor_fac", idade: 50 },
  { id: "ricardo", nome: "Prof. Ricardo", visual: 16, papel: "professor_fac", idade: 58 },
  { id: "marta", nome: "Dona Marta", visual: 17, papel: "lanchonete", idade: 66 },
  { id: "jorge", nome: "Jorge", visual: 21, papel: "academia", idade: 30 },
  { id: "paulo", nome: "Dr. Paulo", visual: 18, papel: "medico", idade: 45 },
  { id: "renata", nome: "Renata (chefe)", visual: 13, papel: "chefe", idade: 40 },
  { id: "antonio", nome: "Antônio (celebrante)", visual: 16, papel: "celebrante", idade: 60 },
];

// Onde cada papel fica (tipo de zona).
export const POSTO = {
  mae: "casa", pai: "casa", professor_escola: "escola_aula", professor_ed_fisica: "quadra",
  professor_fac: "faculdade_aula", lanchonete: "lanchonete", academia: "academia", medico: "hospital",
  chefe: "escritorio", celebrante: "igreja",
};

export const NOMES_FILHOS = ["Alice", "Miguel", "Helena", "Arthur", "Laura", "Davi", "Sofia", "Bernardo", "Valentina", "Heitor"];

export const CURSOS = {
  medicina: { nome: "Medicina", emprego: "medico" },
  engenharia: { nome: "Engenharia", emprego: "engenheiro" },
  direito: { nome: "Direito", emprego: "advogado" },
  computacao: { nome: "Ciência da Computação", emprego: "programador" },
  artes: { nome: "Artes e Música", emprego: "artista" },
  educacao: { nome: "Pedagogia", emprego: "professor" },
};

// local = tipo de zona onde se trabalha
export const EMPREGOS = {
  atendente: { nome: "Atendente da lanchonete", local: "lanchonete", salario: 40 },
  vendedor: { nome: "Vendedor(a) no shopping", local: "shopping", salario: 45 },
  auxiliar: { nome: "Auxiliar de escritório", local: "escritorio", salario: 50 },
  instrutor: { nome: "Instrutor(a) de academia", local: "academia", salario: 50, requisito: "forca" },
  medico: { nome: "Médico(a)", local: "hospital", salario: 200, diploma: "medicina" },
  engenheiro: { nome: "Engenheiro(a)", local: "escritorio", salario: 170, diploma: "engenharia" },
  advogado: { nome: "Advogado(a)", local: "prefeitura", salario: 160, diploma: "direito" },
  programador: { nome: "Programador(a)", local: "escritorio", salario: 160, diploma: "computacao" },
  artista: { nome: "Artista e DJ", local: "clube", salario: 120, diploma: "artes" },
  professor: { nome: "Professor(a)", local: "escola_aula", salario: 110, diploma: "educacao" },
};

export const LOJA = {
  presente: { nome: "Presente", preco: 15, item: "vida:presente" },
  flores: { nome: "Buquê de flores", preco: 20, item: "vida:flores" },
  anel: { nome: "Anel de noivado", preco: 300, item: "vida:anel" },
  roupa: { nome: "Roupa nova (humor +10)", preco: 40 },
};

export function nomeSerie(serie) {
  if (serie <= 9) return `${serie}º ano do Fundamental`;
  if (serie <= 12) return `${serie - 9}º ano do Ensino Médio`;
  return "Ensino Médio concluído";
}

// ---------------------------------------------------------------------------
// Perguntas das aulas
// ---------------------------------------------------------------------------
function inteiro(a, b) {
  return a + Math.floor(Math.random() * (b - a + 1));
}

function opcoesNumericas(certa) {
  const s = new Set([certa]);
  let tentativas = 0;
  while (s.size < 4 && tentativas++ < 100) {
    const v = certa + inteiro(-6, 6);
    if (v >= 0) s.add(v);
  }
  for (let v = certa + 1; s.size < 4; v++) s.add(v);
  return embaralhar([...s].map(String)).map((t) => ({ t, ok: t === String(certa) }));
}

export function embaralhar(lista) {
  const a = [...lista];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const CONHECIMENTO_FUNDAMENTAL = [
  ["Qual é a capital do Brasil?", "Brasília", ["São Paulo", "Rio de Janeiro", "Salvador"]],
  ["Quantas patas tem uma aranha?", "8", ["6", "4", "10"]],
  ["Qual planeta é conhecido como Planeta Vermelho?", "Marte", ["Júpiter", "Vênus", "Saturno"]],
  ["Qual é o maior oceano da Terra?", "Pacífico", ["Atlântico", "Índico", "Ártico"]],
  ["De que as plantas precisam para fazer fotossíntese?", "Luz do sol", ["Areia", "Sal", "Chocolate"]],
  ["Quantos dias tem um ano normal?", "365", ["300", "366", "360"]],
  ["Qual é o maior animal do mundo?", "Baleia-azul", ["Elefante", "Girafa", "Tubarão-branco"]],
  ["A água ferve a quantos graus Celsius?", "100", ["50", "200", "0"]],
  ["Quem escreveu o 'Sítio do Picapau Amarelo'?", "Monteiro Lobato", ["Machado de Assis", "Cecília Meireles", "Ziraldo"]],
  ["Qual é o plural de 'pão'?", "pães", ["pãos", "pões", "pãoses"]],
  ["Qual é a cor que se forma misturando azul e amarelo?", "Verde", ["Roxo", "Laranja", "Marrom"]],
  ["Quantos continentes existem?", "6", ["4", "8", "10"]],
];

const CONHECIMENTO_MEDIO = [
  ["Em que ano o Brasil declarou a independência?", "1822", ["1500", "1889", "1922"]],
  ["Qual é a fórmula química da água?", "H2O", ["CO2", "O2", "NaCl"]],
  ["Quem pintou a Mona Lisa?", "Leonardo da Vinci", ["Picasso", "Van Gogh", "Tarsila do Amaral"]],
  ["Qual é a menor parte de um elemento químico?", "Átomo", ["Célula", "Molécula", "Tecido"]],
  ["Qual é a maior floresta tropical do mundo?", "Amazônia", ["Mata Atlântica", "Congo", "Taiga"]],
  ["Quem formulou a teoria da gravitação universal?", "Isaac Newton", ["Galileu", "Einstein", "Darwin"]],
  ["Qual órgão bombeia o sangue pelo corpo?", "Coração", ["Pulmão", "Fígado", "Rim"]],
  ["Em que ano terminou a Segunda Guerra Mundial?", "1945", ["1939", "1918", "1964"]],
  ["Qual é a língua oficial do Brasil?", "Português", ["Espanhol", "Inglês", "Tupi"]],
  ["Qual é o resultado de 2 elevado a 5?", "32", ["10", "25", "64"]],
  ["Qual gás os seres humanos expiram?", "Gás carbônico", ["Oxigênio", "Hélio", "Hidrogênio"]],
  ["Quem escreveu 'Dom Casmurro'?", "Machado de Assis", ["José de Alencar", "Clarice Lispector", "Jorge Amado"]],
];

const CONHECIMENTO_CURSO = {
  medicina: [["Qual é o maior órgão do corpo humano?", "Pele", ["Fígado", "Cérebro", "Pulmão"]],
    ["Quantos ossos tem um adulto, aproximadamente?", "206", ["106", "306", "56"]],
    ["Qual célula do sangue transporta oxigênio?", "Hemácia", ["Plaqueta", "Leucócito", "Neurônio"]],
    ["Qual vitamina o corpo produz com a luz do sol?", "Vitamina D", ["Vitamina C", "Vitamina A", "Vitamina B12"]]],
  engenharia: [["Qual é a unidade de força no Sistema Internacional?", "Newton", ["Joule", "Watt", "Pascal"]],
    ["Qual figura é mais usada em treliças por ser rígida?", "Triângulo", ["Quadrado", "Círculo", "Hexágono"]],
    ["Qual material é a mistura de cimento, areia, brita e água?", "Concreto", ["Aço", "Vidro", "Gesso"]],
    ["Qual é a unidade de potência?", "Watt", ["Volt", "Metro", "Grama"]]],
  direito: [["Qual é a lei mais importante do Brasil?", "Constituição Federal", ["Código Civil", "CLT", "Estatuto"]],
    ["Em que ano foi promulgada a Constituição atual?", "1988", ["1964", "1946", "2002"]],
    ["Quantos são os Poderes da República?", "3", ["2", "4", "5"]],
    ["Quem julga os crimes dolosos contra a vida?", "Tribunal do Júri", ["Prefeito", "Delegado", "Senado"]]],
  computacao: [["Quantos bits tem um byte?", "8", ["4", "16", "2"]],
    ["Qual sistema numérico o computador usa internamente?", "Binário", ["Decimal", "Romano", "Hexadecimal"]],
    ["O que significa 'CPU'?", "Unidade Central de Processamento", ["Computador Pessoal Útil", "Cabo de Processamento", "Central de Programas"]],
    ["Qual estrutura repete um trecho de código?", "Laço (loop)", ["Variável", "Comentário", "Pixel"]]],
  artes: [["Quantas notas musicais existem na escala básica?", "7", ["5", "12", "9"]],
    ["Quais são as três cores primárias na pintura?", "Azul, vermelho e amarelo", ["Verde, roxo e laranja", "Preto, branco e cinza", "Rosa, azul e verde"]],
    ["Quem compôs 'Aquarela do Brasil'?", "Ary Barroso", ["Tom Jobim", "Chico Buarque", "Pixinguinha"]],
    ["Qual instrumento tem teclas brancas e pretas?", "Piano", ["Violão", "Flauta", "Bateria"]]],
  educacao: [["Quem foi o educador brasileiro autor de 'Pedagogia do Oprimido'?", "Paulo Freire", ["Anísio Teixeira", "Darcy Ribeiro", "Rubem Alves"]],
    ["Até que idade vai a educação básica obrigatória no Brasil?", "17 anos", ["10 anos", "14 anos", "21 anos"]],
    ["Como se chama o plano de uma aula?", "Plano de aula", ["Boletim", "Diploma", "Agenda"]],
    ["O que avalia o aprendizado ao longo do ano?", "Avaliação contínua", ["Sorteio", "Altura", "Idade"]]],
};

function deLista(lista) {
  const [p, certa, erradas] = lista[Math.floor(Math.random() * lista.length)];
  return { p, opcoes: embaralhar([{ t: certa, ok: true }, ...erradas.map((t) => ({ t, ok: false }))]) };
}

/** Gera uma pergunta adequada à série (1–12) ou ao curso da faculdade. */
export function pergunta(serie, curso) {
  if (curso && Math.random() < 0.7) return deLista(CONHECIMENTO_CURSO[curso]);
  const conta = Math.random() < 0.55;
  if (serie <= 3) {
    if (conta) {
      const a = inteiro(1, 10 + serie * 5), b = inteiro(1, 10);
      return Math.random() < 0.6 ? { p: `Quanto é ${a} + ${b}?`, opcoes: opcoesNumericas(a + b) }
        : { p: `Quanto é ${a + b} - ${b}?`, opcoes: opcoesNumericas(a) };
    }
    return deLista(CONHECIMENTO_FUNDAMENTAL);
  }
  if (serie <= 9) {
    if (conta) {
      const a = inteiro(2, 9 + serie), b = inteiro(2, 9);
      return Math.random() < 0.6 ? { p: `Quanto é ${a} × ${b}?`, opcoes: opcoesNumericas(a * b) }
        : { p: `Quanto é ${a * b} ÷ ${b}?`, opcoes: opcoesNumericas(a) };
    }
    return deLista(Math.random() < 0.5 ? CONHECIMENTO_FUNDAMENTAL : CONHECIMENTO_MEDIO);
  }
  if (conta) {
    const x = inteiro(2, 12), a = inteiro(2, 6), b = inteiro(1, 15);
    return Math.random() < 0.5 ? { p: `Se ${a}x + ${b} = ${a * x + b}, quanto vale x?`, opcoes: opcoesNumericas(x) }
      : { p: `Quanto é ${x}²?`, opcoes: opcoesNumericas(x * x) };
  }
  return deLista(CONHECIMENTO_MEDIO);
}

export const AJUDA =
  "COMO JOGAR\n\n" +
  "• Celular: use (toque e segure / botão direito) para abrir o menu da sua vida.\n" +
  "• O tempo passa sozinho: a cada poucos dias do Minecraft você faz aniversário.\n" +
  "• Vá aos lugares da cidade e use o Celular para fazer atividades: assistir aula, trabalhar, treinar, festejar...\n" +
  "• 'Ir para...' no Celular leva você a qualquer lugar da cidade.\n" +
  "• Toque em uma pessoa e escolha 'Conversar' para fazer amizade, paquerar (só adultos) ou brigar.\n" +
  "• Notas boas na escola = faculdade. Faculdade = empregos melhores.\n" +
  "• Durma em casa para recuperar a energia.\n\n" +
  "Dica: crie o mundo no tipo PLANO para a cidade ficar no chão.";
