# Vida na Cidade — Add-on de vida real para Minecraft Bedrock

Viva uma vida inteira numa cidade grande: escola, faculdade, amigos, festas, trabalho, romance,
casamento, filhos e aposentadoria. A cada poucos dias do Minecraft, você faz aniversário.

![Cidade](previas/cidade.png)
![Moradores](previas/moradores.png)

## Instalar

1. Toque em **`Vida_na_Cidade.mcaddon`** e abra com o Minecraft.
2. Crie um mundo do tipo **PLANO (Flat)** com o complemento *Vida na Cidade* ativado (Minecraft 1.21.90+).
3. Você recebe um **Celular**, que fica preso no inventário. Use-o e toque em **Começar minha vida**.

## A cidade (4 bairros, 264 × 264 blocos)

- **Residencial:** sua casa de dois andares, casas coloridas com jardim, prédio de apartamentos, academia, parque com lago e parquinho.
- **Centro:** cinco arranha-céus de vidro (um deles é o escritório), shopping, lanchonete, prefeitura e **clube de festas** com pista colorida e luzes.
- **Escola:** salas com carteiras e quadro-negro, quadra de esportes, ginásio para festas da escola, refeitório e ônibus escolar.
- **Faculdade:** prédio com colunas e auditório, biblioteca, dormitório, **igreja** (casamentos), **hospital** e campus arborizado.

## Fases da vida

| Idade | Fase | O que fazer |
|---|---|---|
| 6–17 | Escola (Fundamental e Médio) | Aulas com perguntas (contas e conhecimentos gerais), esportes, festas da escola, amizades e rivalidades |
| 18–21 | Faculdade (6 cursos) | Medicina, Engenharia, Direito, Computação, Artes e Pedagogia. Precisa de média boa no Ensino Médio |
| 22–64 | Vida adulta | Trabalhar e ser promovido(a), namorar, casar na igreja, ter filhos, ir a festas no clube |
| 65+ | Aposentadoria | Pensão todo dia. Aos 85 anos aparece o resumo da sua vida e você pode **continuar como seu filho(a)** |

- **Notas:** a média do ano define se você passa de ano.
- **Vestibular:** no fim do Ensino Médio, média boa coloca você na faculdade.
- **Diploma:** libera empregos melhores (médico, engenheiro, advogado, programador, artista, professor).

## Pessoas

São 25 moradores com nome e personalidade: colegas que crescem junto com você, o Diego (valentão),
professores, sua mãe e seu pai, a Dona Marta da lanchonete, o Dr. Paulo do hospital, a chefe Renata e outros.
Eles mudam de lugar conforme a hora do dia: escola de manhã, parque à tarde, clube ou lanchonete à noite.

Toque numa pessoa → **Conversar**:
- **Amizade:** conversar, elogiar, contar piada, dar presente. Com o tempo vira amigo(a) e melhor amigo(a).
- **Rivalidade:** provocar ou **brigar**. A briga é no estilo desenho animado: quem perde desiste e ninguém se machuca de verdade. Brigar na escola pesa na nota.
- **Romance (só entre adultos, 18+):** paquerar, pedir em namoro, dar flores, encontros na lanchonete ou no parque, pedir em casamento com um anel comprado no shopping e casar na igreja com os convidados.
- **Família:** casados(as) podem ter filhos, que crescem a cada ano.

## Celular

O Celular mostra **idade, dinheiro, energia, humor, força, inteligência e popularidade**. Ele também tem:
- **Fazer aqui:** as atividades do lugar onde você está;
- **Ir para...:** ônibus para qualquer lugar da cidade (grátis para estudantes);
- relacionamentos, vagas de emprego e conquistas;
- **pular um dia** e escolher a velocidade da vida (1, 2, 3 ou 5 dias do Minecraft = 1 ano).

## Limitações (versão 1.0)

O add-on foi verificado fora do jogo: os scripts passaram pela checagem da API oficial e o gerador de
perguntas foi testado (25.200 perguntas, todas corretas). Mas ele **ainda não foi testado dentro do Minecraft**.
Se algo der errado, mande uma foto ou o texto do erro (Configurações → Criador → Registro de conteúdo).

## Editar

| Arquivo | O que tem |
|---|---|
| `BP/scripts/dados.js` | moradores, perguntas, cursos, empregos e loja |
| `BP/scripts/atividades.js` | Celular e atividades de cada lugar |
| `BP/scripts/pessoas.js` | conversa, amizade, romance, brigas, casamento e filhos |
| `BP/scripts/estado.js` | idade, notas, aniversários e formaturas |
| `ferramentas/cidade.py` | os prédios e as ruas da cidade |
| `ferramentas/gerar_addon_vida.py` | moradores, itens e arquivos do add-on |

Depois de editar os arquivos Python, rode `python3 ferramentas/gerar_addon_vida.py` e `python3 ferramentas/empacotar.py`.
