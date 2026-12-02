# Chuva de Estrelas 🌠

Jogo 2D para Android feito em **Unity**, criado 100% por código — você **não precisa abrir a Unity**
para montar cenas nem para testar. O GitHub compila o jogo sozinho e gera um **APK** que você
instala direto no celular.

## Como jogar

- **Arraste o dedo** para mover a nave.
- **Pegue as estrelas amarelas** (+10 pontos cada).
- **Desvie dos meteoros** — você tem 3 vidas.
- Cada segundo vivo vale +1 ponto, e o jogo vai ficando mais rápido.
- O recorde fica salvo no celular. O botão "voltar" do Android volta ao menu.

## Configurar a licença da Unity (uma única vez)

A Unity exige uma licença (a **Personal é grátis**) até para compilar no GitHub. Você precisa
fazer isso **uma vez**, num computador (Windows, Mac ou Linux):

1. Crie uma conta grátis em <https://id.unity.com>.
2. Instale o **Unity Hub** (<https://unity.com/download>) e entre com essa conta.
   *Não precisa instalar o editor da Unity, só o Hub.*
3. No Hub: **Preferências (engrenagem) → Licenses → Add → Get a free personal license**.
4. Localize o arquivo de licença criado:
   - Windows: `C:\ProgramData\Unity\Unity_lic.ulf`
   - Mac: `/Library/Application Support/Unity/Unity_lic.ulf`
   - Linux: `~/.local/share/unity3d/Unity/Unity_lic.ulf`
5. No GitHub, abra este repositório → **Settings → Secrets and variables → Actions →
   New repository secret** e crie os 3 segredos:

   | Nome             | Valor                                                  |
   |------------------|--------------------------------------------------------|
   | `UNITY_LICENSE`  | Todo o conteúdo do arquivo `Unity_lic.ulf` (abra no Bloco de Notas e copie tudo) |
   | `UNITY_EMAIL`    | E-mail da sua conta Unity                              |
   | `UNITY_PASSWORD` | Senha da sua conta Unity                               |

> Se a sua conta Unity tiver verificação em duas etapas por aplicativo autenticador,
> a compilação pode falhar no login. Nesse caso use uma conta sem esse tipo de 2FA.

## Gerar e baixar o APK

1. Depois de criar os segredos, vá em **Actions → Gerar APK Android → Run workflow**
   (ou simplesmente faça qualquer commit — a build roda sozinha a cada push).
2. A primeira build leva uns **20–40 minutos** (as próximas são mais rápidas por causa do cache).
3. Quando terminar, o APK aparece em dois lugares:
   - **Releases** (lado direito da página do repositório) → `ChuvaDeEstrelas.apk`.
     É o jeito mais fácil: abra no navegador do celular e toque para baixar.
   - **Actions → (execução) → Artifacts → ChuvaDeEstrelas-APK** (vem dentro de um .zip).
4. No celular, abra o APK e permita **"instalar apps desconhecidos"** quando o Android pedir.

## Estrutura do projeto

```
Assets/Scripts/Game.cs            → o jogo inteiro (câmera, sprites, sons, interface, regras)
Assets/Editor/AndroidBuilder.cs   → cria a cena e gera o APK automaticamente
Packages/manifest.json            → módulos da Unity usados
ProjectSettings/ProjectVersion.txt→ versão da Unity (2022.3.62f3 LTS)
.github/workflows/build-apk.yml   → automação do GitHub que compila o APK
```

Para mudar o jogo (velocidade, vidas, cores, textos…), edite as constantes no topo de
`Assets/Scripts/Game.cs` e faça commit — um novo APK será gerado.
