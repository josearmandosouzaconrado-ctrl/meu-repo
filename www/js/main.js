/*
 * main.js — ponto de entrada.
 *
 * 1. Mostra o Menu Principal Imersivo (mesa de comando) o quanto antes.
 * 2. Em segundo plano, carrega o jogo: engine, mapa (Web Worker), unidades,
 *    interface e campanha — o engine NÃO roda enquanto o menu está aberto.
 * 3. NOVA CAMPANHA / CONTINUAR: o menu faz o zoom do briefing e o fade; aqui o
 *    capítulo é montado, o engine começa e o preto se desfaz sobre o campo.
 * 4. ☰ no jogo (ou voltar do Android): pausa o engine, silencia o barramento
 *    do jogo e devolve a mesa de comando (a câmera se afasta do mapa).
 */
import { Engine } from './engine.js';
import { BattleMap } from './map.js';
import { UnitManager } from './units.js';
import { AudioEngine } from './audio.js';
import { UI } from './ui.js';
import { Campaign, loadSave } from './campaign.js';
import { MainMenu } from './main_menu.js';
import { settings, applyQuality } from './settings.js';

const CHAPTER_NAMES = { landing: 'Cap. 1 · Desembarque', village: 'Cap. 2 · O vilarejo' };

/** Carrega todo o jogo; `progress(p, texto)` alimenta a linha de status do menu. */
async function loadGame(audio, progress) {
  const engine = new Engine(document.getElementById('game'));
  applyQuality(engine);
  const map = new BattleMap(engine, 1944);
  engine.camera.setBounds(0, 0, map.W, map.H);
  const ui = new UI(engine, map);

  await map.load((p) => progress(p * 0.75, 'GERANDO A COSTA E O VILAREJO'));
  ui.onMapReady();
  const units = new UnitManager(engine, map, audio);
  await units.init((p) => progress(0.75 + p * 0.25, 'EQUIPANDO OS ESQUADRÕES'));
  ui.attach(units, audio);
  const campaign = new Campaign(engine, map, units, audio, ui);

  // simulação em passo fixo
  engine.addFixed((dt) => map.update(dt));
  engine.addFixed((dt) => units.update(dt));
  engine.addFixed((dt) => campaign.update(dt));
  // apresentação
  engine.addUpdate((dt) => ui.update(dt));
  engine.addUpdate(() => { audio.setListener(engine.camera); units.frame(); });

  engine.addLayer(0, (ctx) => map.renderGround(ctx));          // terreno pré-renderizado (+ crateras, corpos)
  engine.addLayer(2, (ctx) => map.renderSurf(ctx));            // arrebentação animada
  engine.addLayer(5, (ctx) => units.renderBoats(ctx));         // embarcações: rasto, sombra, casco, rampa
  engine.addLayer(8, (ctx) => units.renderUnder(ctx));         // seleção, rotas, sombras projetadas
  engine.addLayer(10, (ctx) => units.renderUnits(ctx));        // soldados + clarões do cano
  engine.addLayer(12, (ctx) => units.renderFxLow(ctx));        // poeira, traçantes, granadas, foguetes
  engine.addLayer(20, (ctx) => map.renderCanopy(ctx));         // copas das árvores (translúcidas sobre soldados)
  engine.addLayer(25, (ctx) => map.atmo.renderClouds(ctx));    // sombras de nuvens
  engine.addLayer(30, (ctx) => map.atmo.renderSmoke(ctx));     // fumaça, poeira, fogo do cenário
  engine.addLayer(31, (ctx) => units.renderFxHigh(ctx));       // fumaça e fogo das explosões
  engine.addLayer(40, (ctx) => map.atmo.renderScreen(ctx));    // gradação de cor + vinheta
  engine.addLayer(45, (ctx) => units.renderHud(ctx));          // emblemas, supressão, estados
  engine.addLayer(46, (ctx) => campaign.render(ctx));          // marcador do objetivo
  engine.addLayer(50, (ctx) => ui.render(ctx));                // cobertura, ordens, caixa de seleção

  progress(1);
  return { engine, map, units, audio, ui, campaign, started: false };
}

async function boot() {
  const audio = new AudioEngine();          // desbloqueia no primeiro toque
  audio.setEnabled(settings.sound);
  const fade = document.getElementById('fade');
  let game = null;

  /** Tira o preto da frente e põe o campo de batalha para rodar. */
  const enter = async (chapter) => {
    let msg = null;
    if (!game) {                             // jogador mais rápido que o carregamento
      msg = document.createElement('div'); msg.className = 'msg'; fade.appendChild(msg);
      const tick = setInterval(() => { msg.textContent = menu.statusEl.textContent || 'PREPARANDO…'; }, 120);
      try { await gameP; } finally { clearInterval(tick); }
    }
    const g = await gameP;
    if (chapter) { g.campaign.start(chapter); g.started = true; }
    menu.hide();
    g.audio.setGameMuted(false);
    g.ui.hud.syncSound?.();
    g.engine.start();
    g.ui.onGameShown();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    msg?.remove();
    fade.classList.remove('on');
  };

  const menu = new MainMenu(audio, {
    onNew: () => enter('landing'),
    onContinue: () => {
      if (game?.started) return enter(null);                    // retoma a partida pausada
      return enter(loadSave()?.chapter || 'landing');
    },
    canContinue: () => {
      if (game?.started) return 'retomar a operação em curso';
      const s = loadSave();
      return s && CHAPTER_NAMES[s.chapter] ? CHAPTER_NAMES[s.chapter] : null;
    },
    onQuality: () => { if (game) applyQuality(game.engine); },
    onSound: () => game?.ui.hud.syncSound?.(),
  });
  await menu.init();
  const splash = document.getElementById('loading');
  splash.classList.add('done');
  setTimeout(() => splash.remove(), 700);

  const gameP = loadGame(audio, (p, t) => menu.setProgress(p, t)).then((g) => {
    game = g;
    window.__game = g; // depuração
    // ☰ no HUD: pausa e volta à mesa de comando
    g.ui.onMenu = () => {
      if (!g.engine.running) return;
      fade.classList.add('on');
      setTimeout(() => {
        g.engine.stop();
        g.audio.setGameMuted(true);
        menu.show({ fromGame: true });
      }, 380);
    };
    return g;
  });
  gameP.catch((err) => { console.error(err); menu.setProgress(0, 'ERRO AO CARREGAR: ' + err.message); });

  // botão voltar do Android (Capacitor)
  window.Capacitor?.Plugins?.App?.addListener?.('backButton', () => {
    if (menu.visible) menu.back();
    else game?.ui.onMenu?.();
  });
}

boot().catch((err) => {
  console.error(err);
  const sub = document.querySelector('#loading .sub');
  if (sub) sub.textContent = 'Erro ao iniciar: ' + err.message;
});
