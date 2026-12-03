/*
 * main_menu.js — Menu Principal Imersivo: a mesa de comando do briefing.
 *
 * • Cena: mesa de carvalho com o mapa tático da Normandia, bússola de latão,
 *   rádio SCR-536, capacete M1 e cinzeiro com fumaça (menu/scene.js, em canvas
 *   2D com perspectiva; texturas pré-renderizadas uma vez).
 * • Parallax por toque: arrastar o dedo gira a câmera alguns graus (giro e
 *   inclinação) e a desloca levemente, com mola suave; ao soltar ela volta
 *   devagar ao repouso. Parada, a cena estática é assada num fundo único.
 * • HUD (DOM, ≥ 48 dp, fonte de máquina de escrever): NOVA CAMPANHA (1944),
 *   CONTINUAR JOGO, ESCARAMUÇA (mapa · lado · dificuldade), OPÇÕES, SAIR.
 *   Opções: som, vibração e qualidade gráfica.
 * • Transição "briefing": zoom dramático até OMAHA no papel → fade para preto
 *   → o mapa tático jogável assume (main.js). Ao voltar do jogo (☰), a câmera
 *   faz o caminho inverso, afastando-se do mapa.
 * • O laço do menu só roda enquanto ele está visível (o engine do jogo fica
 *   parado); pausa com o app em segundo plano.
 */
import { DeskScene } from './menu/scene.js';
import { DEG } from './menu/desk3d.js';
import { settings, saveSettings, vibrate } from './settings.js';
import { clamp, damp, nextFrame } from './engine.js';

const REST = { tx: 925, ty: 600, dist: 1950, pitch: 40 * DEG, yaw: -2 * DEG };
const PARALLAX = { yaw: 8 * DEG, pitch: 5 * DEG, x: 40, y: 26 };
const ZOOM_T = 2.1;          // duração do zoom do briefing (s)
const FADE_AT = 1.45;        // quando começa o escurecimento (s)
const QUALITY_LABEL = { auto: 'AUTOMÁTICO', 2: 'ALTA', 1: 'MÉDIA', 0: 'BAIXA' };
const QUALITY_NEXT = { auto: 2, 2: 1, 1: 0, 0: 'auto' };
const QUALITY_SCALE = { auto: 1.5, 2: 1.5, 1: 1.25, 0: 1 };

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeIn = (t) => t * t * t;

const DIFFS = ['easy', 'normal', 'hard'];
const DIFF_LABEL = { easy: 'Fácil · IA lenta e econômica', normal: 'Normal', hard: 'Difícil · IA rápida, mais recursos' };

const HTML = `
  <canvas id="menu-canvas"></canvas>
  <div class="menu-shade"></div>
  <nav class="menu-panel" id="menu-main" aria-label="Menu principal">
    <header class="menu-head">
      <div class="menu-kicker">QG ALIADO · PLANO NETUNO</div>
      <h1>LINHA DE FRENTE</h1>
      <div class="menu-date" id="menu-date" aria-hidden="true"></div>
    </header>
    <button type="button" class="mbtn" data-act="new">NOVA CAMPANHA (1944)</button>
    <button type="button" class="mbtn" data-act="continue">CONTINUAR JOGO<small></small></button>
    <button type="button" class="mbtn" data-act="skirmish">ESCARAMUÇA<small>partida livre contra a IA</small></button>
    <button type="button" class="mbtn" data-act="options">OPÇÕES</button>
    <button type="button" class="mbtn" data-act="exit">SAIR</button>
  </nav>
  <nav class="menu-panel" id="menu-skirm" aria-label="Escaramuça" hidden>
    <header class="menu-head"><h1 class="small">ESCARAMUÇA</h1></header>
    <button type="button" class="mbtn" data-sk="map"></button>
    <button type="button" class="mbtn" data-sk="side"></button>
    <button type="button" class="mbtn" data-sk="diff"></button>
    <button type="button" class="mbtn go" data-sk="go">INICIAR COMBATE</button>
    <button type="button" class="mbtn" data-sk="back">VOLTAR</button>
  </nav>
  <nav class="menu-panel" id="menu-opts" aria-label="Opções" hidden>
    <header class="menu-head"><h1 class="small">OPÇÕES</h1></header>
    <button type="button" class="mbtn" data-opt="sound"></button>
    <button type="button" class="mbtn" data-opt="vibration"></button>
    <button type="button" class="mbtn" data-opt="quality"></button>
    <button type="button" class="mbtn" data-opt="back">VOLTAR</button>
  </nav>
  <div class="menu-status" id="menu-status" aria-live="polite"></div>
  <div class="menu-exit" id="menu-exit" hidden>
    <p>FIM DA TRANSMISSÃO.</p><small>Feche o aplicativo ou toque para voltar ao QG.</small>
  </div>`;

export class MainMenu {
  /**
   * @param audio   AudioEngine (sons do menu e ambiente)
   * @param hooks   { onNew(), onContinue(), canContinue() → string|null, onSkirmish({map, side, difficulty}), skirmishMaps {chave: nome}, onQuality(), onSound() }
   */
  constructor(audio, hooks) {
    this.audio = audio;
    this.hooks = hooks;
    this.root = document.createElement('div');
    this.root.id = 'menu';
    this.root.innerHTML = HTML;
    document.body.appendChild(this.root);
    this.canvas = this.root.querySelector('#menu-canvas');
    this.ctx = this.canvas.getContext('2d', { alpha: false });
    this.fade = document.getElementById('fade');
    this.statusEl = this.root.querySelector('#menu-status');
    this.dateEl = this.root.querySelector('#menu-date');
    this.scene = new DeskScene();
    this.cam = { ...REST };              // estado atual da câmera
    this.par = { x: 0, y: 0, tx: 0, ty: 0, touching: false, id: -1 };
    this.trans = null;                   // { kind: 'in'|'out', t, from }
    this.visible = false;
    this.running = false;
    this.busy = false;
    this.t = 0;
    this.stats = { fps: 60, interval: 16.7 };
    this.date = 'NORMANDIA · 5 DE JUNHO DE 1944 · 22h00';
    this.typed = 0; this.typeT = 0;
    this._loop = this._loop.bind(this);
    this._bind();
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.running = false;
      else if (this.visible && !this.running) this._start();
    });
    window.__menu = this; // depuração / testes
  }

  /** Gera as texturas (bloqueia ~0,1–0,3 s) e mostra o menu. */
  async init() {
    await nextFrame();
    this.scene.lowQ = settings.quality === 0;
    this.scene.build();
    this.resize();
    this.scene.resize();
    this.show();
    this._render(0);
    await nextFrame();
  }

  resize() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    const cap = settings.quality === 'auto' ? (this.autoCap ?? 1.5) : (QUALITY_SCALE[settings.quality] ?? 1.5);
    const ps = Math.min(window.devicePixelRatio || 1, cap);
    this.ps = ps;
    this.canvas.width = Math.round(w * ps); this.canvas.height = Math.round(h * ps);
    this.canvas.style.width = w + 'px'; this.canvas.style.height = h + 'px';
    this.scene.cam.setViewport(w, h, ps);
    // campo de visão: mais aberto em telas estreitas para caber a mesa
    this.scene.cam.fov = clamp(1.3 * (w / h) / 2.1, 1.05, 1.45);
    if (this.scene.ready) this.scene.resize();
  }

  // ------------------------------------------------------------ visibilidade
  show({ fromGame = false } = {}) {
    this.visible = true;
    this.root.classList.remove('gone', 'leaving');
    this._swapPanel('main');
    this._refreshContinue();
    if (fromGame) {
      // começa colado no mapa e se afasta (caminho inverso do briefing)
      this.trans = { kind: 'out', t: 0 };
      Object.assign(this.cam, { tx: this.scene.focus.x, ty: this.scene.focus.y, dist: 240, pitch: 6 * DEG, yaw: 0 });
      this.root.classList.add('leaving');
      this.fade.classList.add('on');
      requestAnimationFrame(() => this.fade.classList.remove('on'));
    }
    this.typed = 0; this.typeT = -0.6;
    this._start();
  }

  hide() {
    this.visible = false;
    this.running = false;
    this.root.classList.add('gone');
    this.audio.menuAmbience(false);
  }

  setProgress(p, text) {
    this.progress = p;
    if (p >= 1) { this.statusEl.textContent = ''; this.statusEl.classList.add('done'); return; }
    this.statusEl.classList.remove('done');
    this.statusEl.textContent = `${text || 'PREPARANDO O TEATRO DE OPERAÇÕES'}… ${Math.round(p * 100)}%`;
  }

  _start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame(this._loop);
  }

  // ------------------------------------------------------------ entrada
  _bind() {
    const R = this.root, P = this.par;
    const setTarget = (e) => {
      const w = window.innerWidth, h = window.innerHeight;
      P.tx = clamp((e.clientX - w * 0.5) / (w * 0.5), -1, 1);
      P.ty = clamp((e.clientY - h * 0.5) / (h * 0.5), -1, 1);
    };
    R.addEventListener('pointerdown', (e) => { P.touching = true; P.id = e.pointerId; setTarget(e); }, { passive: true });
    R.addEventListener('pointermove', (e) => { if (P.touching && e.pointerId === P.id) setTarget(e); }, { passive: true });
    const up = (e) => { if (e.pointerId === P.id) { P.touching = false; P.id = -1; } };
    R.addEventListener('pointerup', up, { passive: true });
    R.addEventListener('pointercancel', up, { passive: true });
    R.addEventListener('contextmenu', (e) => e.preventDefault());

    for (const b of R.querySelectorAll('[data-act]')) b.addEventListener('click', () => this._act(b.dataset.act));
    for (const b of R.querySelectorAll('[data-opt]')) b.addEventListener('click', () => this._opt(b.dataset.opt));
    for (const b of R.querySelectorAll('[data-sk]')) b.addEventListener('click', () => this._sk(b.dataset.sk));
    R.querySelector('#menu-exit').addEventListener('click', () => { R.querySelector('#menu-exit').hidden = true; this._feedback(); });
  }

  _feedback() { this.audio.unlock(); this.audio.menuKey(); vibrate(10); }

  _act(a) {
    if (this.busy || this.trans) return;
    this._feedback();
    if (a === 'new') this.begin('new');
    else if (a === 'continue') { if (this.hooks.canContinue()) this.begin('continue'); }
    else if (a === 'skirmish') this._swapPanel('skirm');
    else if (a === 'options') this._swapPanel('opts');
    else if (a === 'exit') this._exit();
  }

  _opt(o) {
    this._feedback();
    if (o === 'back') { this._swapPanel('main'); return; }
    if (o === 'sound') { settings.sound = !settings.sound; this.audio.setEnabled(settings.sound); this.hooks.onSound?.(); }
    else if (o === 'vibration') { settings.vibration = !settings.vibration; vibrate(30); }
    else if (o === 'quality') {
      settings.quality = QUALITY_NEXT[settings.quality] ?? 'auto';
      this.scene.lowQ = settings.quality === 0;
      this.resize();
      this.hooks.onQuality?.();
    }
    saveSettings();
    this._refreshOpts();
  }

  /** Opções da escaramuça: mapa · lado · dificuldade (lembradas em localStorage). */
  _sk(k) {
    if (this.busy || this.trans) return;
    this._feedback();
    const o = this.skirm, maps = Object.keys(this.hooks.skirmishMaps || {});
    if (k === 'back') { this._swapPanel('main'); return; }
    if (k === 'go') {
      try { localStorage.setItem('ldf-skirm', JSON.stringify(o)); } catch { /* sem armazenamento */ }
      this.begin('skirmish');
      return;
    }
    if (k === 'map') o.map = maps[(maps.indexOf(o.map) + 1) % maps.length] || o.map;
    else if (k === 'side') o.side = 1 - o.side;
    else if (k === 'diff') o.difficulty = DIFFS[(DIFFS.indexOf(o.difficulty) + 1) % DIFFS.length];
    this._refreshSkirm();
  }

  get skirm() {
    if (!this._skirm) {
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem('ldf-skirm')); } catch { /* inválido */ }
      const maps = this.hooks.skirmishMaps || {};
      this._skirm = {
        map: saved && maps[saved.map] ? saved.map : Object.keys(maps)[0] || 'normandy',
        side: saved?.side === 1 ? 1 : 0,
        difficulty: DIFFS.includes(saved?.difficulty) ? saved.difficulty : 'normal',
      };
    }
    return this._skirm;
  }

  _refreshSkirm() {
    const q = (k) => this.root.querySelector(`[data-sk="${k}"]`), o = this.skirm;
    const name = (this.hooks.skirmishMaps || {})[o.map] || o.map;
    q('map').innerHTML = 'MAPA<small></small>'; q('map').querySelector('small').textContent = name;
    q('side').innerHTML = `LADO<small>${o.side === 0 ? 'Aliados (EUA)' : 'Eixo (Wehrmacht)'}</small>`;
    q('diff').innerHTML = `INIMIGO<small>${DIFF_LABEL[o.difficulty]}</small>`;
  }

  _swapPanel(which) {
    this.root.querySelector('#menu-main').hidden = which !== 'main';
    this.root.querySelector('#menu-opts').hidden = which !== 'opts';
    this.root.querySelector('#menu-skirm').hidden = which !== 'skirm';
    if (which === 'opts') this._refreshOpts();
    if (which === 'skirm') this._refreshSkirm();
  }

  _refreshOpts() {
    const q = (k) => this.root.querySelector(`[data-opt="${k}"]`);
    q('sound').textContent = `SOM: ${settings.sound ? 'LIGADO' : 'DESLIGADO'}`;
    q('vibration').textContent = `VIBRAÇÃO: ${settings.vibration ? 'LIGADA' : 'DESLIGADA'}`;
    q('quality').textContent = `GRÁFICOS: ${QUALITY_LABEL[settings.quality] || 'AUTOMÁTICO'}`;
  }

  _refreshContinue() {
    const b = this.root.querySelector('[data-act="continue"]'), info = this.hooks.canContinue();
    b.disabled = !info;
    b.querySelector('small').textContent = info || 'nenhuma operação salva';
  }

  _exit() {
    const App = window.Capacitor?.Plugins?.App;
    if (App?.exitApp) { App.exitApp(); return; }
    try { window.close(); } catch { /* navegador não deixa */ }
    this.root.querySelector('#menu-exit').hidden = false;
  }

  /** Botão voltar do Android: fecha OPÇÕES, ou sai do app. */
  back() {
    if (this.root.querySelector('#menu-main').hidden) this._swapPanel('main');
    else this._exit();
  }

  // ------------------------------------------------------------ transição
  /** Zoom dramático até OMAHA no mapa de papel, fade e entrega ao jogo. */
  begin(kind) {
    if (this.trans) return;
    this.trans = { kind: 'in', t: 0, from: { ...this.cam }, what: kind, faded: false };
    this.root.classList.add('leaving');
    this.audio.unlock();
    this.audio.menuBell();
    setTimeout(() => this.audio.menuSwoosh(), 250);
    vibrate([12, 60, 12]);
  }

  _transition(dt) {
    const T = this.trans, c = this.cam, F = this.scene.focus;
    T.t += dt;
    if (T.kind === 'in') {
      const k = clamp(T.t / ZOOM_T, 0, 1), e = easeInOut(k), ez = easeIn(k) * 0.55 + e * 0.45;
      c.tx = T.from.tx + (F.x - T.from.tx) * e;
      c.ty = T.from.ty + (F.y - T.from.ty) * e;
      c.dist = T.from.dist + (220 - T.from.dist) * ez;
      c.pitch = T.from.pitch + (4 * DEG - T.from.pitch) * e;
      c.yaw = T.from.yaw * (1 - e);
      if (!T.faded && T.t >= FADE_AT) { T.faded = true; this.fade.classList.add('on'); }
      if (T.t >= ZOOM_T + 0.15 && !this.busy) {
        this.busy = true;
        const fn = T.what === 'continue' ? this.hooks.onContinue
          : T.what === 'skirmish' ? () => this.hooks.onSkirmish({ ...this.skirm }) : this.hooks.onNew;
        Promise.resolve(fn()).finally(() => { this.busy = false; this.trans = null; });
      }
    } else {
      const k = clamp(T.t / 1.7, 0, 1), e = 1 - Math.pow(1 - k, 3);
      c.tx = F.x + (REST.tx - F.x) * e; c.ty = F.y + (REST.ty - F.y) * e;
      c.dist = 240 + (REST.dist - 240) * e;
      c.pitch = 6 * DEG + (REST.pitch - 6 * DEG) * e;
      c.yaw = REST.yaw * e;
      if (k > 0.35) this.root.classList.remove('leaving');
      if (k >= 1) this.trans = null;
    }
  }

  // ------------------------------------------------------------ laço
  _loop(now) {
    if (!this.running) return;
    requestAnimationFrame(this._loop);
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (dt > 0.05) dt = 0.05;
    if (dt < 0) dt = 0;
    const s = this.stats;
    s.interval += (dt * 1000 - s.interval) * 0.05; s.fps = 1000 / s.interval;
    this.t += dt;
    this._update(dt);
    this._render(dt);
    this._adapt(dt);
  }

  /**
   * Qualidade automática (como no engine): se o quadro com a câmera em
   * movimento passar de ~20 ms por 1,5 s, reduz a resolução interna do menu.
   */
  _adapt(dt) {
    if (settings.quality !== 'auto' || this.scene.bgValid) { this._slow = 0; return; }
    this._slow = this.stats.interval > 20 ? (this._slow || 0) + dt : 0;
    const cap = this.autoCap ?? 1.5;
    if (this._slow > 1.5 && cap > 1) {
      this._slow = 0;
      this.autoCap = Math.max(1, cap - 0.25);
      this.stats.interval = 16.7;
      this.resize();
    }
  }

  _update(dt) {
    const P = this.par, c = this.cam;
    // alvo do parallax: segue o dedo; sem toque, volta devagar ao centro
    const follow = P.touching ? damp(6, dt) : damp(0.9, dt);
    if (!P.touching) {
      P.tx *= 1 - damp(0.8, dt); P.ty *= 1 - damp(0.8, dt);
      if (Math.abs(P.tx) < 1e-3 && Math.abs(P.x) < 1e-3) P.tx = P.x = 0;
      if (Math.abs(P.ty) < 1e-3 && Math.abs(P.y) < 1e-3) P.ty = P.y = 0;
    }
    P.x += (P.tx - P.x) * follow; P.y += (P.ty - P.y) * follow;
    if (this.trans) this._transition(dt);
    else {
      // câmera em repouso fica PARADA (sem "respiração"): o fundo estático é
      // assado uma vez e o quadro ocioso custa só uma cópia + fumaça
      const k = damp(4, dt);
      const goal = [REST.tx + P.x * PARALLAX.x, REST.ty + P.y * PARALLAX.y, REST.dist, REST.yaw + P.x * PARALLAX.yaw, REST.pitch + P.y * PARALLAX.pitch];
      const keys = ['tx', 'ty', 'dist', 'yaw', 'pitch'], eps = [0.02, 0.02, 0.05, 2e-5, 2e-5];
      for (let i = 0; i < 5; i++) {
        const d = goal[i] - c[keys[i]];
        c[keys[i]] = Math.abs(d) < eps[i] ? goal[i] : c[keys[i]] + d * k;
      }
    }
    const sc = this.scene.cam;
    sc.tx = c.tx; sc.ty = c.ty; sc.dist = c.dist; sc.pitch = c.pitch; sc.yaw = c.yaw;
    this.scene.update(dt);
    // data do briefing sendo datilografada
    if (this.typed < this.date.length && (this.typeT += dt) > 0.055) {
      this.typeT = 0; this.typed++;
      this.dateEl.textContent = this.date.slice(0, this.typed);
      if (this.date[this.typed - 1] !== ' ' && this.typed % 2) this.audio.menuKey?.();
    }
    this.audio.menuAmbience(!this.trans || this.trans.kind === 'out', dt);
  }

  /** A vinheta fica no CSS (.menu-shade), na mesma camada da sombra do painel. */
  _render() {
    this.scene.render(this.ctx);
  }
}
