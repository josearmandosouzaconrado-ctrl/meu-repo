/*
 * main.js — ponto de entrada: cria o engine, o mapa, as unidades, o áudio e a
 * interface, e registra as camadas de renderização na ordem correta.
 */
import { Engine } from './engine.js';
import { BattleMap } from './map.js';
import { UnitManager } from './units.js';
import { AudioEngine } from './audio.js';
import { UI } from './ui.js';

async function boot() {
  const engine = new Engine(document.getElementById('game'));
  const audio = new AudioEngine();          // desbloqueia no primeiro toque
  const map = new BattleMap(engine, 1944);
  engine.camera.setBounds(0, 0, map.W, map.H);
  const ui = new UI(engine, map);

  await map.load((p) => ui.setLoading(p * 0.75));
  ui.onMapReady();
  const units = new UnitManager(engine, map, audio);
  await units.init((p) => ui.setLoading(0.75 + p * 0.25, 'Equipando os esquadrões…'));
  ui.attach(units, audio);
  units.spawnScene();

  // simulação em passo fixo
  engine.addFixed((dt) => map.update(dt));
  engine.addFixed((dt) => units.update(dt));
  // apresentação
  engine.addUpdate((dt) => ui.update(dt));
  engine.addUpdate(() => { audio.setListener(engine.camera); units.frame(); });

  engine.addLayer(0, (ctx) => map.renderGround(ctx));          // terreno pré-renderizado (+ crateras, corpos)
  engine.addLayer(8, (ctx) => units.renderUnder(ctx));         // seleção, rotas, sombras projetadas
  engine.addLayer(10, (ctx) => units.renderUnits(ctx));        // soldados + clarões do cano
  engine.addLayer(12, (ctx) => units.renderFxLow(ctx));        // poeira, traçantes, granadas, foguetes
  engine.addLayer(20, (ctx) => map.renderCanopy(ctx));         // copas das árvores (translúcidas sobre soldados)
  engine.addLayer(25, (ctx) => map.atmo.renderClouds(ctx));    // sombras de nuvens
  engine.addLayer(30, (ctx) => map.atmo.renderSmoke(ctx));     // fumaça, poeira, fogo do cenário
  engine.addLayer(31, (ctx) => units.renderFxHigh(ctx));       // fumaça e fogo das explosões
  engine.addLayer(40, (ctx) => map.atmo.renderScreen(ctx));    // gradação de cor + vinheta
  engine.addLayer(45, (ctx) => units.renderHud(ctx));          // emblemas, supressão, estados
  engine.addLayer(50, (ctx) => ui.render(ctx));                // cobertura, ordens, caixa de seleção

  // abertura: começa afastado e aproxima suavemente sobre a praça
  const cam = engine.camera;
  cam.x = 1195; cam.y = 795; // praça central: Aliados a oeste, Eixo a leste
  cam.zoom = cam.tz = Math.max(cam.minZoom, 0.5);
  cam.clampPos();
  cam.zoomTo(1.3);

  engine.start();
  ui.hideLoading();
  window.__game = { engine, map, units, audio, ui }; // depuração
}

boot().catch((err) => {
  console.error(err);
  const sub = document.querySelector('#loading .sub');
  if (sub) sub.textContent = 'Erro ao iniciar: ' + err.message;
});
