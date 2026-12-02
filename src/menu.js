// Menu principal (arte do menu com áreas clicáveis): Configurações, Personagens, Créditos e Sair.
// Este módulo roda antes do jogo terminar de carregar, então os painéis já funcionam durante o carregamento.
import * as THREE from 'three';

const KEY = 'porto-palmeira-config';
const DEFAULTS = { quality: 'auto', time: 0, sens: 1, invertY: false, showFps: true, minimap: true };
export const settings = (() => { try { return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY)) || {}) }; } catch (_) { return { ...DEFAULTS }; } })();
const listeners = [];
export function onSettings(fn) { listeners.push(fn); fn(settings); }
function save() { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (_) { /* sem armazenamento */ } listeners.forEach((f) => f(settings)); }

const M = window.__menu;
const panel = document.getElementById('menuPanel');
const body = panel.querySelector('.body');
let closeHook = null;
function open(title, html, after) {
  panel.querySelector('h2').textContent = title;
  body.innerHTML = html;
  panel.classList.add('on');
  after && after(body);
}
function close() { panel.classList.remove('on'); if (closeHook) { closeHook(); closeHook = null; } }
panel.querySelector('.close').addEventListener('click', (e) => { e.stopPropagation(); close(); });
panel.addEventListener('click', (e) => { e.stopPropagation(); if (e.target === panel) close(); });
addEventListener('keydown', (e) => { if (panel.classList.contains('on') && e.code === 'Escape') close(); });
export const menuPanelOpen = () => panel.classList.contains('on');

// ---------- Configurações ----------
function openSettings() {
  const seg = (key, opts) => `<div class="seg" data-key="${key}">${opts.map(([v, t]) => `<button data-v="${v}" class="${String(settings[key]) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  open('CONFIGURAÇÕES', `
    <div class="row"><span>Qualidade gráfica</span>${seg('quality', [['auto', 'Automática'], ['high', 'Alta'], ['low', 'Leve (celular)']])}</div>
    <div class="row"><span>Hora do dia ao começar</span>${seg('time', [[0, 'Pôr do sol'], [1, 'Dia'], [2, 'Noite']])}</div>
    <div class="row"><span>Sensibilidade da câmera</span><input id="cfgSens" type="range" min="0.4" max="2.2" step="0.1" value="${settings.sens}"></div>
    <div class="row"><span>Inverter câmera (vertical)</span><input id="cfgInv" type="checkbox" ${settings.invertY ? 'checked' : ''}></div>
    <div class="row"><span>Mostrar FPS</span><input id="cfgFps" type="checkbox" ${settings.showFps ? 'checked' : ''}></div>
    <div class="row"><span>Mostrar minimapa</span><input id="cfgMap" type="checkbox" ${settings.minimap ? 'checked' : ''}></div>
    <p style="opacity:.7;margin-top:12px">A quantidade de carros e pedestres segue a qualidade escolhida ao abrir o jogo. Controles: WASD/mouse, toque ou controle de PS4.</p>`, (el) => {
    el.querySelectorAll('.seg').forEach((sg) => sg.querySelectorAll('button').forEach((bt) => bt.addEventListener('click', () => {
      const k = sg.dataset.key, v = bt.dataset.v; settings[k] = k === 'time' ? +v : v;
      sg.querySelectorAll('button').forEach((q) => q.classList.toggle('on', q === bt)); save();
    })));
    el.querySelector('#cfgSens').addEventListener('input', (e) => { settings.sens = +e.target.value; save(); });
    el.querySelector('#cfgInv').addEventListener('change', (e) => { settings.invertY = e.target.checked; save(); });
    el.querySelector('#cfgFps').addEventListener('change', (e) => { settings.showFps = e.target.checked; save(); });
    el.querySelector('#cfgMap').addEventListener('change', (e) => { settings.minimap = e.target.checked; save(); });
  });
}

// ---------- Personagens (prévia 3D animada) ----------
let heroFactory = null;
export function setHeroFactory(fn) { heroFactory = fn; }
function openChars() {
  open('PERSONAGENS', `<div class="charView"><canvas width="720" height="900"></canvas><div class="info">
      <h3 style="margin:0 0 6px;color:#ffb35c">Protagonista</h3>
      <p>Modelo original <code>model.glb</code> (1,86 m), sem alterar vértices. Esqueleto com juntas medidas no próprio modelo.</p>
      <p style="margin:10px 0 4px">Tom de pele</p>
      <div class="seg" id="charSkin">${['#f3d5c4', '#eac0a5', '#d9a07c', '#b97c56', '#8a5636', '#5b3622'].map((c) => `<button data-c="${c}" title="${c}" style="width:34px;height:34px;padding:0;background:${c};outline:${(settings.skin || '#eac0a5') === c ? '3px solid #b6ff3b' : 'none'}"></button>`).join('')}</div>
      <div class="seg" style="margin:12px 0" id="charAnim"><button data-a="idle" class="on">Parado</button><button data-a="walk">Andando</button><button data-a="run">Correndo</button><button data-a="jump">Pulando</button></div>
      <p style="opacity:.7">Arraste para girar. Os pedestres usam uma versão leve do mesmo modelo.</p>
      <p id="charWait" style="color:#b6ff3b">${heroFactory ? '' : 'Carregando o personagem…'}</p></div></div>`, (el) => {
    const cv = el.querySelector('canvas');
    let alive = true, r = null, h = null, anim = 'idle', rot = 0.4, drag = null;
    const start = () => {
      if (!alive || !heroFactory) { if (alive) setTimeout(start, 300); return; }
      el.querySelector('#charWait').textContent = '';
      r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
      r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.1;
      const sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, cv.width / cv.height, 0.1, 50);
      cam.position.set(0, 1.15, 4.3); cam.lookAt(0, 0.95, 0);
      sc.add(new THREE.HemisphereLight('#ffe2f0', '#2a1a33', 1.4));
      const key = new THREE.DirectionalLight('#ffd0a0', 2.4); key.position.set(2, 3, 3); sc.add(key);
      const rim = new THREE.DirectionalLight('#6fc3ff', 1.6); rim.position.set(-3, 2, -2); sc.add(rim);
      const floor = new THREE.Mesh(new THREE.CircleGeometry(1.1, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#2a1f33', roughness: 0.6 }));
      sc.add(floor);
      h = heroFactory(); sc.add(h.root);
      const clock = new THREE.Clock();
      const loop = () => {
        if (!alive) return;
        requestAnimationFrame(loop);
        const dt = Math.min(0.05, clock.getDelta());
        const sp = anim === 'walk' ? 1.9 : anim === 'run' ? 6 : 0;
        h.animate(dt, { speed: sp, grounded: anim !== 'jump', vy: Math.sin(performance.now() / 300) });
        if (!drag) rot += dt * 0.25;
        h.root.rotation.y = rot;
        r.render(sc, cam);
      };
      loop();
    };
    start();
    el.querySelectorAll('#charSkin button').forEach((bt) => bt.addEventListener('click', () => {
      settings.skin = bt.dataset.c; save(); if (h) h.setOutfit({ skin: bt.dataset.c });
      el.querySelectorAll('#charSkin button').forEach((q) => { q.style.outline = q === bt ? '3px solid #b6ff3b' : 'none'; });
    }));
    el.querySelectorAll('#charAnim button').forEach((bt) => bt.addEventListener('click', () => { anim = bt.dataset.a; el.querySelectorAll('#charAnim button').forEach((q) => q.classList.toggle('on', q === bt)); }));
    cv.addEventListener('pointerdown', (e) => { drag = e.clientX; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', (e) => { if (drag !== null) { rot += (e.clientX - drag) * 0.012; drag = e.clientX; } });
    cv.addEventListener('pointerup', () => { drag = null; });
    closeHook = () => { alive = false; if (h) h.root.removeFromParent(); if (r) { r.dispose(); r.forceContextLoss(); } };
  });
}

// ---------- Créditos ----------
function openCredits() {
  open('CRÉDITOS', `<div class="credits">
    <p><b>Porto Palmeira</b> — protótipo de mundo aberto feito com Three.js. Cidade, ruas, praia, água e texturas são gerados por código.</p>
    <h3>Arquivos enviados por você</h3>
    <p><code>gta-character.zip</code> → <code>model.glb</code>: personagem gerado no Meshy (protagonista, pedestres e motoristas; versão leve gerada para os pedestres).</p>
    <p><code>54-vehicle-pack.zip</code> → OBJ + 54 texturas: carros, caminhões basculantes, escavadeira e os 2 ônibus intermunicipais.</p>
    <p><code>Miami_City.usdz</code> → distrito escaneado na ilha: “Miami City” por <b>aaelick</b> (Sketchfab), licença <b>CC BY 4.0</b> — sketchfab.com/3d-models/miami-city-30f86a072f3b4b229040a678e2538de7</p>
    <p><code>low-poly-city-v2.zip</code>: testado nas casas, mas substituído por casas procedurais no estilo real de Miami (popular, mediterrânea, Coral Gables e moderna de Miami Beach).</p>
    <p>Arte do menu (imagem “Porto Palmeira”).</p>
    <p style="opacity:.7"><code>gta-v-sapphire.zip</code> não foi usado (personagem extraído do GTA V, da Rockstar).</p>
    <h3>Bibliotecas e fontes</h3>
    <p>Three.js r170 — licença MIT (three.js authors).</p>
    <p><b>cannon-es</b> 0.20 (Cannon.js) — motor de física, licença MIT (cannon.js authors): suspensão e batidas dos carros, destroços e atropelamentos.</p>
    <p>Fontes Anton e Inter — Google Fonts, licença SIL Open Font License.</p>
    <h3>Ferramentas usadas na conversão</h3>
    <p><b>Blender</b> (módulo <code>bpy</code> 5.0, Blender Foundation, GPL) — árvores e arbusto modelados por script (<code>tools/blender_trees.py</code>). glTF-Transform e meshoptimizer (MIT), OpenUSD <code>usd-core</code> (Pixar, Apache 2.0 modificada), Pillow, Playwright (testes), Gradle + Android SDK no GitHub Actions (APK).</p>
    <h3>Marcas</h3>
    <p>VOLTA, ONDA, JAGUARA, URBANO 22, LAGO, TOPO, COROA BURGER e GALERIA PORTO são marcas fictícias criadas para o jogo. A Polícia de Porto Palmeira (PPM) e o quiosque ÁGUA DE COCO também são fictícios.</p>
    <h3>Desenvolvimento</h3>
    <p>Programação e conteúdo procedural: Claude (Anthropic), a pedido do criador do projeto.</p></div>`);
}

// ---------- Sair ----------
function exitGame() {
  if (window.AndroidApp && window.AndroidApp.exit) { window.AndroidApp.exit(); return; }
  open('SAIR', '<p>No navegador, é só fechar a aba para sair. No app Android, este botão fecha o jogo.</p><p><button class="btn" id="backBtn">Voltar ao menu</button></p>', (el) => el.querySelector('#backBtn').addEventListener('click', close));
}

Object.assign(M.handlers, { quick: openSettings, settings: openSettings, chars: openChars, credits: openCredits, exit: exitGame });
window.__menuEarly = (act) => M.handlers[act] && M.handlers[act]();
