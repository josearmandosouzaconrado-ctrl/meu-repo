# Armas & Veículos WW2 → Minecraft Bedrock

Conversor que junta dois pacotes num único Add-on de Bedrock:

- **Khan's WWII Armory** (pacote de armas do TACZ, por Murasame_chaan): 86 armas, como Kar98k,
  Mosin, Garand, PPSh-41, MP40, Thompson, MG42, DP-28, Luger, C96, Boys, bazucas, mosquetes e outras.
- **Flan's Mod – World War Two Pack** (1.7.10):
  - 37 armas;
  - 38 munições;
  - 6 granadas, incluindo mina e granada de fumaça;
  - 40 peças de uniforme (EUA, Reino Unido, Alemanha, URSS, Japão, versões de neve e de deserto);
  - 19 veículos (Sherman, Tiger, Panzer IV, T-34, KV-1, Churchill, Cromwell, Chi-Ha, Jeep, Kübelwagen,
    canhões Pak40, Bofors, 57mm…);
  - 8 aviões (Spitfire, Mustang, BF109, Zero, Yak-9, Lancaster, Camel, Fokker).

O add-on pronto é entregue direto para você e **não fica no repositório**. A licença do Khan's
WWII Armory (CC BY-NC-ND 4.0) não deixa publicar versões modificadas, e o pacote do Flan's não
diz qual é a licença dele. Use só para você.

## Como jogar

- **Atirar:** botão direito (no celular, tocar com a arma na mão). As armas automáticas atiram
  enquanto você segura.
- **Recarregar:** recarrega sozinho quando o pente acaba. Para recarregar antes, agache e use a arma.
- **Munição:** cada arma usa a munição dela, que aparece na barra de ação. Tem receitas simples na
  bancada de trabalho: pólvora + pepita de ferro + lingote de cobre. Munição de foguete é TNT +
  ferro. As armas do Khan também têm receita. No criativo a munição é infinita.
- **Tiro na cabeça** dá dano extra. Armas de foguete disparam um projétil que explode, e o
  lança-chamas põe fogo.
- **Granadas:** botão direito joga. Elas explodem pelo tempo de espoleta, a mina explode quando
  alguém chega perto, e a de fumaça solta fumaça.
- **Tanques e jipes:** use o ovo de gerar e clique para montar. Você dirige com WASD (ou o
  analógico) e atira com o botão de **pular**. O canhão sobe e desce com a mira.
- **Canhões fixos** (Pak40, Bofors…): giram para onde você olha. O tiro é no **pular**.
- **Aviões:** frente acelera e trás freia. Com velocidade suficiente o avião voa para onde você
  olha. **Pular** atira com a metralhadora, e usar um item solta bomba (nos aviões que levam
  bombas).
- Os NPCs do add-on Custom NPCs podem segurar essas armas e entrar nos veículos.

## Limitações

- **Arma em primeira pessoa:** a posição da arma na tela foi calculada sem poder testar no jogo.
  Se ela aparecer torta, me mande um print que eu ajusto o ângulo.
- **Modelos do Flan's:** as formas inclinadas ("shapebox") viraram malha 3D (poly_mesh). Se alguma
  textura aparecer de ponta-cabeça, é um ajuste de uma linha no conversor.
- **Animações e acessórios do TACZ:** não existem no Bedrock. Ficaram de fora as animações de
  recarga e inspeção e os acessórios (miras, coronhas).
- **Física dos veículos:** é simplificada. A torre não gira separada do casco (o tanque vira para
  onde você olha), e o voo dos aviões é por script.
- **Binóculo:** é só um item, porque não dá para dar zoom no Bedrock.
- **Itens do Flan's:** as armas, os veículos e os uniformes só aparecem no criativo. Só a munição
  tem receita.

## Gerar de novo

```bash
javap -p -c -constants -cp FlansWW2 $(classes do pacote) > ww2_all.txt
python3 build_armas.py <pasta do KhanPowder> <pasta do WW2 Pack> ww2_all.txt <saida>
```
