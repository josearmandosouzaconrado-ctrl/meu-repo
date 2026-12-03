/*
 * main.js — ponto de entrada: cria o engine, o mapa e a interface, e registra
 * as camadas de renderização na ordem correta.
 */
import { Engine } from './engine.js';
import { BattleMap } from './map.js';
import { UI } from './ui.js';

async function boot() {
  const engine = new Engine(document.getElementById('game'));
  const map = new BattleMap(engine, 1944);
  engine.camera.setBounds(0, 0, map.W, map.H);
  const ui = new UI(engine, map);

  await map.load((p) => ui.setLoading(p));
  ui.onMapReady();

  engine.addFixed((dt) => map.update(dt));
  engine.addUpdate((dt) => ui.update(dt));

  engine.addLayer(0, (ctx) => map.renderGround(ctx));          // terreno pré-renderizado
  // 10: unidades (units.js — próxima etapa)
  engine.addLayer(20, (ctx) => map.renderCanopy(ctx));         // copas das árvores
  engine.addLayer(25, (ctx) => map.atmo.renderClouds(ctx));    // sombras de nuvens
  engine.addLayer(30, (ctx) => map.atmo.renderSmoke(ctx));     // fumaça, poeira, fogo
  engine.addLayer(40, (ctx) => map.atmo.renderScreen(ctx));    // gradação de cor + vinheta
  engine.addLayer(50, (ctx) => ui.render(ctx));                // pontos de cobertura, ordens

  // abertura: começa afastado e aproxima suavemente sobre a praça
  const cam = engine.camera;
  cam.x = map.W / 2; cam.y = map.H / 2;
  cam.zoom = cam.tz = Math.max(cam.minZoom, 0.5);
  cam.clampPos();
  cam.zoomTo(1);

  engine.start();
  ui.hideLoading();
  window.__game = { engine, map, ui }; // depuração
}

boot().catch((err) => {
  console.error(err);
  const sub = document.querySelector('#loading .sub');
  if (sub) sub.textContent = 'Erro ao iniciar: ' + err.message;
});
