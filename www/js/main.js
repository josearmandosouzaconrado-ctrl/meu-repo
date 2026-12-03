/*
 * main.js — ponto de entrada.
 *
 * 1. Mostra o Menu Principal Imersivo (mesa de comando) o quanto antes.
 * 2. Em segundo plano, carrega o jogo: engine, mapa (Web Worker), unidades,
 *    interface, setores, campanha e escaramuça — o engine NÃO roda com o menu aberto.
 * 3. NOVA CAMPANHA / CONTINUAR / ESCARAMUÇA: o menu faz o zoom do briefing e o
 *    fade; aqui o mapa certo é garantido (Normandia ou Carentan, regenerado no
 *    worker se preciso), o modo é montado e o preto se desfaz sobre o campo.
 * 4. Fim do Desembarque → fade → mapa de Carentan → capítulo 2.
 * 5. ☰ no jogo (ou voltar do Android): pausa o engine, silencia o barramento
 *    do jogo e devolve a mesa de comando (a câmera se afasta do mapa).
 */
import { Engine } from './engine.js';
import { BattleMap } from './map.js';
import { UnitManager } from './units.js';
import { AudioEngine } from './audio.js';
import { UI } from './ui.js';
import { Campaign, loadSave, CHAPTER_MAP, CHAPTER_NAMES } from './campaign.js';
import { Sectors } from './modes/sectors.js';
import { Skirmish, SKIRMISH_MAPS } from './modes/skirmish.js';
import { ResultScreen } from './ui/result.js';
import { MainMenu } from './main_menu.js';
import { settings, applyQuality } from './settings.js';

const MAP_LABEL = { normandy: 'GERANDO A COSTA E O VILAREJO', carentan: 'GERANDO CARENTAN, O RIO E OS PÂNTANOS' };

/** Carrega todo o jogo; `progress(p, texto)` alimenta a linha de status do menu. */
async function loadGame(audio, progress) {
  const engine = new Engine(document.getElementById('game'));
  applyQuality(engine);
  const map = new BattleMap(engine, 1944, 'normandy');
  engine.camera.setBounds(0, 0, map.W, map.H);
  const ui = new UI(engine, map);

  await map.load((p) => progress(p * 0.75, MAP_LABEL.normandy));
  ui.onMapReady();
  const units = new UnitManager(engine, map, audio);
  await units.init((p) => progress(0.75 + p * 0.25, 'EQUIPANDO OS ESQUADRÕES'));
  ui.attach(units, audio);
  const sectors = new Sectors(engine, units);
  ui.sectors = sectors;
  const g = { engine, map, units, audio, ui, sectors, started: false, mode: null, spec: null };
  g.campaign = new Campaign(engine, map, units, audio, ui, sectors);
  g.skirmish = new Skirmish(g);
  g.result = new ResultScreen();

  // simulação em passo fixo
  engine.addFixed((dt) => map.update(dt));
  engine.addFixed((dt) => units.update(dt));
  engine.addFixed((dt) => sectors.update(dt));
  engine.addFixed((dt) => g.mode?.update(dt));
  // apresentação
  engine.addUpdate((dt) => ui.update(dt));
  engine.addUpdate(() => { audio.setListener(engine.camera); units.frame(); });

  engine.addLayer(0, (ctx) => map.renderGround(ctx));          // terreno pré-renderizado (+ crateras, corpos)
  engine.addLayer(2, (ctx) => map.renderSurf(ctx));            // arrebentação animada
  engine.addLayer(5, (ctx) => units.renderBoats(ctx));         // embarcações: rasto, sombra, casco, rampa
  engine.addLayer(7, (ctx) => sectors.renderGround(ctx));      // anéis dos setores + sombra dos mastros
  engine.addLayer(8, (ctx) => units.renderUnder(ctx));         // seleção, rotas, sombras projetadas (+ aviões)
  engine.addLayer(10, (ctx) => units.renderUnits(ctx));        // soldados + clarões do cano
  engine.addLayer(12, (ctx) => units.renderFxLow(ctx));        // poeira, traçantes, granadas, foguetes
  engine.addLayer(20, (ctx) => map.renderCanopy(ctx));         // copas das árvores (translúcidas sobre soldados)
  engine.addLayer(22, (ctx) => sectors.render(ctx));           // mastros e bandeiras
  engine.addLayer(25, (ctx) => map.atmo.renderClouds(ctx));    // sombras de nuvens
  engine.addLayer(30, (ctx) => map.atmo.renderSmoke(ctx));     // fumaça, poeira, fogo do cenário
  engine.addLayer(31, (ctx) => units.renderFxHigh(ctx));       // fumaça e fogo das explosões
  engine.addLayer(33, (ctx) => units.renderAir(ctx));          // apoio aéreo (acima da fumaça)
  engine.addLayer(40, (ctx) => map.atmo.renderScreen(ctx));    // gradação de cor + vinheta
  engine.addLayer(45, (ctx) => units.renderHud(ctx));          // emblemas, supressão, estados
  engine.addLayer(46, (ctx) => g.campaign.render(ctx));        // marcador do objetivo
  engine.addLayer(50, (ctx) => ui.render(ctx));                // cobertura, ordens, caixa de seleção

  /** Garante o mapa (regenera no worker se for outro). */
  g.ensureMap = async (kind, status = () => {}) => {
    if (map.kind === kind && !map.decals.length && !map.tracks.length) return; // já pronto e limpo

    units.clearScene();
    sectors.clear();
    await map.reset(kind, (p) => status(p, MAP_LABEL[kind] || 'GERANDO O MAPA'));
    ui.refreshMinimap();
  };

  /** Monta um modo de jogo: { mode: 'story', chapter } | { mode: 'skirmish', map, side, difficulty }. */
  g.play = async (spec, status) => {
    g.mode?.stop?.();
    g.result.hide();
    ui.armStrike(null);
    const kind = spec.mode === 'skirmish' ? spec.map : CHAPTER_MAP[spec.chapter] || 'normandy';
    await g.ensureMap(kind, status);
    g.spec = spec;
    if (spec.mode === 'skirmish') {
      g.mode = g.skirmish;
      g.skirmish.start(spec);
    } else {
      g.mode = g.campaign;
      g.campaign.start(spec.chapter);
    }
    ui.hud.syncFaction();
    g.started = true;
  };

  g.showResult = (r) => g.result.show(r);
  g.hideResult = () => g.result.hide();
  g.campaign.showResult = g.showResult;

  progress(1);
  return g;
}

async function boot() {
  const audio = new AudioEngine();          // desbloqueia no primeiro toque
  audio.setEnabled(settings.sound);
  const fade = document.getElementById('fade');
  let game = null;

  /** Tira o preto da frente e põe o campo de batalha para rodar. */
  const enter = async (spec) => {
    const msg = document.createElement('div'); msg.className = 'msg'; fade.appendChild(msg);
    if (!game) {                             // jogador mais rápido que o carregamento
      const tick = setInterval(() => { msg.textContent = menu.statusEl.textContent || 'PREPARANDO…'; }, 120);
      try { await gameP; } finally { clearInterval(tick); }
    }
    const g = await gameP;
    if (spec) {
      await g.play(spec, (p, t) => { msg.textContent = `${t} · ${Math.round(p * 100)}%`; });
    }
    menu.hide();
    g.audio.setGameMuted(false);
    g.ui.hud.syncSound?.();
    g.engine.start();
    g.ui.onGameShown();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    msg.remove();
    fade.classList.remove('on');
  };

  /** Troca de capítulo/partida sem passar pelo menu (fade → mapa → modo). */
  const transition = async (spec) => {
    const g = await gameP;
    fade.classList.add('on');
    await new Promise((r) => setTimeout(r, 420));
    g.engine.stop();
    const msg = document.createElement('div'); msg.className = 'msg'; fade.appendChild(msg);
    await g.play(spec, (p, t) => { msg.textContent = `${t} · ${Math.round(p * 100)}%`; });
    g.engine.start();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    msg.remove();
    fade.classList.remove('on');
  };

  const menu = new MainMenu(audio, {
    onNew: () => enter({ mode: 'story', chapter: 'landing' }),
    onContinue: () => {
      if (game?.started) return enter(null);                    // retoma a partida pausada
      const ch = loadSave()?.chapter;
      return enter({ mode: 'story', chapter: ch === 'carentan' || ch === 'done' ? 'carentan' : 'landing' });
    },
    canContinue: () => {
      if (game?.started) return 'retomar a operação em curso';
      const s = loadSave();
      return s && CHAPTER_NAMES[s.chapter] ? CHAPTER_NAMES[s.chapter] : null;
    },
    onSkirmish: (o) => enter({ mode: 'skirmish', map: o.map, side: o.side, difficulty: o.difficulty }),
    skirmishMaps: Object.fromEntries(Object.entries(SKIRMISH_MAPS).map(([k, m]) => [k, m.name])),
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
    // reiniciar (HUD e tela de resultado) e passagem de capítulo
    g.ui.onRestart = () => { if (g.spec) transition(g.spec); };
    g.campaign.onChapterEnd = (chapter) => transition({ mode: 'story', chapter });
    g.result.onRetry = () => { if (g.spec) transition(g.spec); };
    g.result.onMenu = () => { g.started = false; g.ui.onMenu(); };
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
