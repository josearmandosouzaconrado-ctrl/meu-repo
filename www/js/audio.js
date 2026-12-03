/*
 * audio.js — motor de áudio 100% procedural (Web Audio API, nenhum arquivo).
 *
 * • Tiros e explosões são sintetizados UMA vez (OfflineAudioContext com
 *   osciladores, ruído, filtros e envelopes) em algumas variações; cada disparo
 *   é só um AudioBufferSourceNode barato com leve variação de altura/volume.
 * • Rádio/vozes de confirmação são sintetizados ao vivo (osciladores + filtros
 *   de formantes + distorção de rádio), pois são raros.
 * • Mixer: vozes → [perto | longe(passa-baixa)] → master → DynamicsCompressor
 *   → saída, com envio para reverb (ConvolverNode com resposta gerada).
 * • Limite de vozes total e por categoria; rajadas reutilizam a voz do atirador.
 * • Espacialização pela câmera: pan estéreo pela posição na tela, atenuação por
 *   distância e pelo zoom (mais longe = mais abafado).
 * • Blindados: motor contínuo sintetizado ao vivo (dente-de-serra + onda quadrada
 *   com pulsação dos pistões, ronco de ruído grave e chacoalhar das esteiras),
 *   no máximo MAX_ENGINES; o giro sobe com a aceleração. Canhão, ricochete e
 *   impacto na blindagem são pré-sintetizados como os tiros.
 * • Desembarque: motor diesel da LCVP (mesmo grafo do blindado, com chiado de
 *   água no lugar das esteiras), rampa baixando (corrente, freio do guincho,
 *   baque metálico e borrifo), coluna d'água e o mar quebrando na praia
 *   (ruído em loop com ondas lentas, volume pela proximidade da câmera).
 * • Menu principal: tecla e sino de máquina de escrever, papel deslizando
 *   (transição do briefing) e ambiente da sala de comando (ruído grave,
 *   artilharia distante abafada e chiado do rádio). Vão para um barramento de
 *   interface separado: o barramento do jogo (`master`) é silenciado quando o
 *   jogo está pausado atrás do menu.
 * • Desbloqueio no primeiro toque; suspende em segundo plano.
 */
import { clamp } from './engine.js';

const MAX_VOICES = 24;
const CAT_LIMIT = { gun: 12, mg: 4, boom: 5, ui: 3, misc: 4, veh: 6, menu: 4 };
const MAX_ENGINES = 9;
// motores: frequência de marcha lenta (Hz) e timbre — Sherman (Ford GAA V8) × Panzer IV (Maybach HL 120 V12)
const ENGINES = [
  { f0: 31, o2: 'triangle', o2g: 0.45, gain: 0.34, rumble: 120 },
  { f0: 26, o2: 'square', o2g: 0.3, gain: 0.36, rumble: 95 },
  // LCVP (Gray Marine 6-71 diesel): mais agudo e "batido"; chiado de água em vez das esteiras
  { f0: 36, o2: 'square', o2g: 0.42, gain: 0.3, rumble: 150, water: true },
  // caças-bombardeiros: P-47 (P&W R-2800, 18 cilindros) × Fw 190 (BMW 801, 14 cilindros) — ronco radial + vento da hélice
  { f0: 44, o2: 'square', o2g: 0.55, gain: 0.62, rumble: 210, air: true },
  { f0: 50, o2: 'sawtooth', o2g: 0.45, gain: 0.6, rumble: 240, air: true },
];

// ------------------------------------------------------------ síntese offline
function noiseBuffer(ctx, seconds, seed = 1) {
  const n = Math.floor(ctx.sampleRate * seconds), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  let s = seed >>> 0;
  for (let i = 0; i < n; i++) { s = (s * 1664525 + 1013904223) >>> 0; d[i] = (s / 4294967296) * 2 - 1; }
  return b;
}

/** Envelope exponencial: ataque curto e decaimento. */
function env(param, t0, peak, attack, decay, floor = 0.0001) {
  param.setValueAtTime(floor, t0);
  param.linearRampToValueAtTime(peak, t0 + attack);
  param.exponentialRampToValueAtTime(floor, t0 + attack + decay);
}

/**
 * Receita de tiro: estalo (ruído agudo), corpo (ruído médio), baque (seno
 * com queda de altura) e cauda (ruído grave e longo).
 */
async function renderShot(sr, o, seed) {
  const len = o.len;
  const ctx = new OfflineAudioContext(1, Math.ceil(sr * len), sr);
  const noise = noiseBuffer(ctx, len, seed);
  const out = ctx.createGain(); out.gain.value = o.gain; out.connect(ctx.destination);
  const sh = ctx.createWaveShaper();
  const curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) { const x = (i / 511.5) - 1; curve[i] = Math.tanh(x * o.drive) / Math.tanh(o.drive); }
  sh.curve = curve; sh.connect(out);
  const layer = (type, f, q, peak, att, dec) => {
    const src = ctx.createBufferSource(); src.buffer = noise;
    const flt = ctx.createBiquadFilter(); flt.type = type; flt.frequency.value = f; flt.Q.value = q;
    const g = ctx.createGain(); env(g.gain, 0, peak, att, dec);
    src.connect(flt); flt.connect(g); g.connect(sh); src.start(0);
    return flt;
  };
  layer('highpass', o.crackF, 0.7, o.crack, 0.0008, o.crackD);           // estalo supersônico
  layer('bandpass', o.bodyF, 0.9, o.body, 0.002, o.bodyD);               // corpo/detonação
  const tail = layer('lowpass', o.tailF, 0.5, o.tail, 0.01, o.tailD);    // cauda/eco
  tail.frequency.setValueAtTime(o.tailF, 0);
  tail.frequency.exponentialRampToValueAtTime(o.tailF * 0.35, o.tailD);
  const osc = ctx.createOscillator(); osc.type = 'sine';
  osc.frequency.setValueAtTime(o.thumpF, 0); osc.frequency.exponentialRampToValueAtTime(o.thumpF * 0.45, o.thumpD);
  const og = ctx.createGain(); env(og.gain, 0, o.thump, 0.001, o.thumpD);
  osc.connect(og); og.connect(sh); osc.start(0); osc.stop(len);
  if (o.mech) {                                                          // ruído mecânico (ferrolho/mecanismo)
    const src = ctx.createBufferSource(); src.buffer = noise;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3200; f.Q.value = 4;
    const g = ctx.createGain(); env(g.gain, o.mechT, o.mech, 0.001, 0.02);
    src.connect(f); f.connect(g); g.connect(out); src.start(0);
  }
  return ctx.startRendering();
}

async function renderPing(sr) {
  const len = 0.7, ctx = new OfflineAudioContext(1, Math.ceil(sr * len), sr);
  for (const [f, a] of [[2630, 0.22], [3960, 0.12], [5410, 0.06]]) {
    const o = ctx.createOscillator(); o.frequency.value = f;
    const g = ctx.createGain(); env(g.gain, 0.0, a, 0.002, 0.6);
    o.connect(g); g.connect(ctx.destination); o.start(0); o.stop(len);
  }
  return ctx.startRendering();
}

async function renderExplosion(sr, seed, big) {
  const len = big ? 2.4 : 1.6, ctx = new OfflineAudioContext(1, Math.ceil(sr * len), sr);
  const noise = noiseBuffer(ctx, len, seed);
  const out = ctx.createGain(); out.gain.value = 0.9; out.connect(ctx.destination);
  const sh = ctx.createWaveShaper(), curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; curve[i] = Math.tanh(x * 2.5); }
  sh.curve = curve; sh.connect(out);
  // estalo inicial
  let src = ctx.createBufferSource(); src.buffer = noise;
  let f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1500;
  let g = ctx.createGain(); env(g.gain, 0, 0.9, 0.001, 0.05);
  src.connect(f); f.connect(g); g.connect(sh); src.start(0);
  // estrondo grave filtrado (passa-baixa caindo)
  src = ctx.createBufferSource(); src.buffer = noise;
  f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.8;
  f.frequency.setValueAtTime(big ? 900 : 1300, 0); f.frequency.exponentialRampToValueAtTime(90, len * 0.8);
  g = ctx.createGain(); env(g.gain, 0, 1.2, 0.004, len * 0.75);
  src.connect(f); f.connect(g); g.connect(sh); src.start(0);
  // sub-grave
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(big ? 72 : 95, 0); o.frequency.exponentialRampToValueAtTime(28, 0.6);
  g = ctx.createGain(); env(g.gain, 0, 1.0, 0.003, 0.7);
  o.connect(g); g.connect(sh); o.start(0); o.stop(len);
  // detritos caindo (estalos curtos aleatórios)
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let k = 0; k < (big ? 22 : 12); k++) {
    const t = 0.25 + rnd() * (len * 0.55);
    src = ctx.createBufferSource(); src.buffer = noise;
    f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900 + rnd() * 3000; f.Q.value = 3;
    g = ctx.createGain(); env(g.gain, t, 0.05 + rnd() * 0.12, 0.001, 0.03 + rnd() * 0.05);
    src.connect(f); f.connect(g); g.connect(out); src.start(0, rnd() * 0.5);
  }
  return ctx.startRendering();
}

async function renderWhoosh(sr, seed) {
  const len = 0.9, ctx = new OfflineAudioContext(1, Math.ceil(sr * len), sr);
  const noise = noiseBuffer(ctx, len, seed);
  let src = ctx.createBufferSource(); src.buffer = noise;
  let f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.4;
  f.frequency.setValueAtTime(500, 0); f.frequency.exponentialRampToValueAtTime(2400, 0.12); f.frequency.exponentialRampToValueAtTime(700, len);
  let g = ctx.createGain(); env(g.gain, 0, 0.9, 0.01, len - 0.02);
  src.connect(f); f.connect(g); g.connect(ctx.destination); src.start(0);
  src = ctx.createBufferSource(); src.buffer = noise;                     // "pop" do disparo
  f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700;
  g = ctx.createGain(); env(g.gain, 0, 1.0, 0.002, 0.12);
  src.connect(f); f.connect(g); g.connect(ctx.destination); src.start(0);
  return ctx.startRendering();
}

async function renderClick(sr, seed, f0, len = 0.12) {
  const ctx = new OfflineAudioContext(1, Math.ceil(sr * len), sr);
  const noise = noiseBuffer(ctx, len, seed);
  const src = ctx.createBufferSource(); src.buffer = noise;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = f0; f.Q.value = 5;
  const g = ctx.createGain(); env(g.gain, 0, 0.9, 0.001, len * 0.5);
  src.connect(f); f.connect(g); g.connect(ctx.destination); src.start(0);
  const g2 = ctx.createGain(); env(g2.gain, len * 0.45, 0.5, 0.001, len * 0.4);
  f.connect(g2); g2.connect(ctx.destination);
  return ctx.startRendering();
}

/** Sinos inarmônicos (clang metálico) com decaimentos próprios. */
function partials(ctx, out, t0, list, glide = 1) {
  for (const [f, a, d] of list) {
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f, t0);
    if (glide !== 1) o.frequency.exponentialRampToValueAtTime(f * glide, t0 + d);
    const g = ctx.createGain(); env(g.gain, t0, a, 0.0015, d);
    o.connect(g); g.connect(out); o.start(t0); o.stop(t0 + d + 0.05);
  }
}

/**
 * Canhão de 75 mm: estalo supersônico, sopro grave, baque sub-grave com queda
 * de altura, cauda longa filtrada, ecos do vilarejo e o "clang" da culatra.
 */
async function renderCannon(sr, o, seed) {
  const len = 2.9, ctx = new OfflineAudioContext(1, Math.ceil(sr * len), sr);
  const noise = noiseBuffer(ctx, len, seed);
  const out = ctx.createGain(); out.gain.value = 0.85; out.connect(ctx.destination);
  const sh = ctx.createWaveShaper(), curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; curve[i] = Math.tanh(x * 3.2) / Math.tanh(3.2); }
  sh.curve = curve; sh.connect(out);
  const echo = ctx.createDelay(1.5); echo.delayTime.value = o.echo;
  const eg = ctx.createGain(); eg.gain.value = 0.32;
  const elp = ctx.createBiquadFilter(); elp.type = 'lowpass'; elp.frequency.value = 900;
  echo.connect(elp); elp.connect(eg); eg.connect(out); eg.connect(echo);   // eco com realimentação
  const layer = (type, f, q, peak, att, dec, toEcho) => {
    const src = ctx.createBufferSource(); src.buffer = noise;
    const flt = ctx.createBiquadFilter(); flt.type = type; flt.frequency.value = f; flt.Q.value = q;
    const g = ctx.createGain(); env(g.gain, 0, peak, att, dec);
    src.connect(flt); flt.connect(g); g.connect(sh); if (toEcho) g.connect(echo); src.start(0);
    return flt;
  };
  layer('highpass', o.crackF, 0.7, 1.0, 0.0005, 0.05, false);
  layer('bandpass', o.blastF, 0.6, 1.35, 0.002, 0.38, true);
  const tail = layer('lowpass', 1000, 0.5, 0.75, 0.02, 2.3, true);
  tail.frequency.setValueAtTime(1000, 0); tail.frequency.exponentialRampToValueAtTime(110, 2.2);
  for (const [f0, f1, a, d] of [[o.thump, o.thump * 0.4, 1.5, 0.65], [o.thump * 1.8, o.thump * 0.7, 0.8, 0.16]]) {
    const osc = ctx.createOscillator(); osc.type = 'sine';
    osc.frequency.setValueAtTime(f0, 0); osc.frequency.exponentialRampToValueAtTime(f1, d);
    const g = ctx.createGain(); env(g.gain, 0, a, 0.002, d);
    osc.connect(g); g.connect(sh); osc.start(0); osc.stop(len);
  }
  // culatra abrindo e estojo caindo
  const mech = ctx.createGain(); mech.gain.value = 0.28; mech.connect(ctx.destination);
  partials(ctx, mech, o.breech, [[1730, 0.4, 0.12], [2650, 0.3, 0.1], [4100, 0.18, 0.06]]);
  partials(ctx, mech, o.breech + 0.55, [[2950, 0.25, 0.25], [4420, 0.18, 0.2], [6100, 0.1, 0.12]]);
  return ctx.startRendering();
}

/** Ricochete: "clang" agudo na chapa + assobio que cai de altura (projétil desviado). */
async function renderRicochet(sr, seed, k) {
  const len = 1.0, ctx = new OfflineAudioContext(1, Math.ceil(sr * len), sr);
  const noise = noiseBuffer(ctx, len, seed);
  const out = ctx.createGain(); out.gain.value = 0.8; out.connect(ctx.destination);
  partials(ctx, out, 0, [[1240 * k, 0.32, 0.32], [1880 * k, 0.26, 0.28], [2930 * k, 0.2, 0.22], [4170 * k, 0.12, 0.16], [620 * k, 0.22, 0.18]]);
  // assobio: seno com queda de altura e trêmulo rápido
  const wh = ctx.createOscillator(); wh.type = 'sine';
  wh.frequency.setValueAtTime(3600 * k, 0.015); wh.frequency.exponentialRampToValueAtTime(1500 * k, 0.6);
  const vib = ctx.createOscillator(); vib.frequency.value = 34;
  const vg = ctx.createGain(); vg.gain.value = 55 * k;
  vib.connect(vg); vg.connect(wh.frequency);
  const wg = ctx.createGain(); env(wg.gain, 0.015, 0.3, 0.02, 0.6);
  wh.connect(wg); wg.connect(out); wh.start(0); vib.start(0); wh.stop(len); vib.stop(len);
  // sopro de ar e faísca inicial
  const src = ctx.createBufferSource(); src.buffer = noise;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2.5;
  bp.frequency.setValueAtTime(6000 * k, 0); bp.frequency.exponentialRampToValueAtTime(1600 * k, 0.55);
  const ng = ctx.createGain(); env(ng.gain, 0, 0.35, 0.003, 0.55);
  src.connect(bp); bp.connect(ng); ng.connect(out); src.start(0);
  const src2 = ctx.createBufferSource(); src2.buffer = noise;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3500;
  const hg = ctx.createGain(); env(hg.gain, 0, 0.7, 0.0005, 0.025);
  src2.connect(hp); hp.connect(hg); hg.connect(out); src2.start(0);
  return ctx.startRendering();
}

/** Carga oca / perfurante entrando na blindagem: estrondo + chapa grossa ressoando. */
async function renderArmorHit(sr, seed) {
  const len = 1.7, ctx = new OfflineAudioContext(1, Math.ceil(sr * len), sr);
  const noise = noiseBuffer(ctx, len, seed);
  const out = ctx.createGain(); out.gain.value = 0.85; out.connect(ctx.destination);
  const sh = ctx.createWaveShaper(), curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; curve[i] = Math.tanh(x * 2.6); }
  sh.curve = curve; sh.connect(out);
  partials(ctx, out, 0, [[312, 0.38, 0.9], [478, 0.3, 0.75], [823, 0.24, 0.55], [1291, 0.16, 0.4], [1874, 0.1, 0.28]], 0.985);
  let src = ctx.createBufferSource(); src.buffer = noise;
  let f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.7;
  f.frequency.setValueAtTime(1600, 0); f.frequency.exponentialRampToValueAtTime(120, 1.0);
  let g = ctx.createGain(); env(g.gain, 0, 1.1, 0.003, 1.0);
  src.connect(f); f.connect(g); g.connect(sh); src.start(0);
  src = ctx.createBufferSource(); src.buffer = noise;
  f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 2200;
  g = ctx.createGain(); env(g.gain, 0, 0.8, 0.0006, 0.045);
  src.connect(f); f.connect(g); g.connect(sh); src.start(0);
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(88, 0); o.frequency.exponentialRampToValueAtTime(34, 0.45);
  g = ctx.createGain(); env(g.gain, 0, 1.0, 0.002, 0.45);
  o.connect(g); g.connect(sh); o.start(0); o.stop(len);
  return ctx.startRendering();
}

function impulse(ctx, seconds, decay) {
  const n = Math.floor(ctx.sampleRate * seconds), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let s = 7 + c * 99;
    for (let i = 0; i < n; i++) {
      s = (s * 1664525 + 1013904223) >>> 0;
      const t = i / n;
      d[i] = ((s / 4294967296) * 2 - 1) * Math.pow(1 - t, decay) * (i < 400 ? i / 400 : 1);
    }
  }
  return b;
}

// Parâmetros das armas: o M1919 é mais grave e lento; a MG42 é mais aguda e seca.
// ------------------------------------------------------------- menu
/** Tecla de máquina de escrever: martelo no rolo (estalo seco) + mecanismo. */
async function renderTypeKey(sr, seed) {
  const len = 0.16, ctx = new OfflineAudioContext(1, Math.ceil(sr * len), sr);
  const noise = noiseBuffer(ctx, len, seed);
  let src = ctx.createBufferSource(); src.buffer = noise;
  let f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3200 + (seed % 7) * 140; f.Q.value = 2.2;
  let g = ctx.createGain(); env(g.gain, 0, 1, 0.0008, 0.025);
  src.connect(f); f.connect(g); g.connect(ctx.destination); src.start(0);
  src = ctx.createBufferSource(); src.buffer = noise;                    // rolo de borracha (corpo)
  f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 520;
  g = ctx.createGain(); env(g.gain, 0.002, 0.8, 0.001, 0.05);
  src.connect(f); f.connect(g); g.connect(ctx.destination); src.start(0);
  src = ctx.createBufferSource(); src.buffer = noise;                    // tecla voltando
  f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 4;
  g = ctx.createGain(); env(g.gain, 0.07, 0.35, 0.001, 0.04);
  src.connect(f); f.connect(g); g.connect(ctx.destination); src.start(0);
  return ctx.startRendering();
}

/** Sino do fim de linha (parciais inarmônicas) + alavanca do carro. */
async function renderBell(sr) {
  const len = 1.6, ctx = new OfflineAudioContext(1, Math.ceil(sr * len), sr);
  const out = ctx.createGain(); out.gain.value = 0.5; out.connect(ctx.destination);
  partials(ctx, out, 0.08, [[2093, 0.5, 1.3], [5420, 0.18, 0.5], [3871, 0.14, 0.8], [8210, 0.06, 0.25]]);
  const noise = noiseBuffer(ctx, 0.4, 77);
  const src = ctx.createBufferSource(); src.buffer = noise;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 1.2;
  const g = ctx.createGain(); env(g.gain, 0, 0.5, 0.01, 0.22);
  src.connect(f); f.connect(g); g.connect(ctx.destination); src.start(0);
  return ctx.startRendering();
}

/** Papel deslizando / ar passando (zoom dramático no mapa). */
async function renderSwoosh(sr, seed) {
  const len = 1.9, ctx = new OfflineAudioContext(1, Math.ceil(sr * len), sr);
  const noise = noiseBuffer(ctx, len, seed);
  const src = ctx.createBufferSource(); src.buffer = noise;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.9;
  f.frequency.setValueAtTime(320, 0); f.frequency.exponentialRampToValueAtTime(1900, 1.35); f.frequency.exponentialRampToValueAtTime(600, len);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, 0); g.gain.exponentialRampToValueAtTime(0.7, 1.3); g.gain.exponentialRampToValueAtTime(0.0001, len);
  src.connect(f); f.connect(g); g.connect(ctx.destination); src.start(0);
  const o = ctx.createOscillator(); o.type = 'sine';                       // pressão grave
  o.frequency.setValueAtTime(42, 0); o.frequency.exponentialRampToValueAtTime(70, 1.4);
  const og = ctx.createGain(); og.gain.setValueAtTime(0.0001, 0); og.gain.exponentialRampToValueAtTime(0.5, 1.35); og.gain.exponentialRampToValueAtTime(0.0001, len);
  o.connect(og); og.connect(ctx.destination); o.start(0); o.stop(len);
  return ctx.startRendering();
}

const SHOTS = {
  garand:   { len: 0.75, gain: 0.85, drive: 2.2, crackF: 2400, crack: 0.9, crackD: 0.035, bodyF: 900, body: 0.8, bodyD: 0.09, tailF: 700, tail: 0.32, tailD: 0.6, thumpF: 110, thump: 0.7, thumpD: 0.09 },
  kar98:    { len: 0.9, gain: 0.9, drive: 2.4, crackF: 2000, crack: 1.0, crackD: 0.04, bodyF: 700, body: 0.95, bodyD: 0.11, tailF: 600, tail: 0.38, tailD: 0.75, thumpF: 95, thump: 0.8, thumpD: 0.11, mech: 0.12, mechT: 0.55 },
  carbine:  { len: 0.5, gain: 0.7, drive: 2.0, crackF: 3000, crack: 0.7, crackD: 0.025, bodyF: 1300, body: 0.6, bodyD: 0.06, tailF: 900, tail: 0.22, tailD: 0.4, thumpF: 140, thump: 0.45, thumpD: 0.06 },
  thompson: { len: 0.35, gain: 0.7, drive: 2.0, crackF: 1800, crack: 0.5, crackD: 0.02, bodyF: 600, body: 0.9, bodyD: 0.06, tailF: 500, tail: 0.25, tailD: 0.28, thumpF: 120, thump: 0.6, thumpD: 0.06 },
  mp40:     { len: 0.33, gain: 0.68, drive: 2.0, crackF: 2100, crack: 0.5, crackD: 0.018, bodyF: 750, body: 0.85, bodyD: 0.05, tailF: 600, tail: 0.22, tailD: 0.26, thumpF: 135, thump: 0.5, thumpD: 0.05 },
  m1919:    { len: 0.42, gain: 0.8, drive: 2.6, crackF: 1700, crack: 0.7, crackD: 0.03, bodyF: 520, body: 1.0, bodyD: 0.08, tailF: 420, tail: 0.3, tailD: 0.34, thumpF: 85, thump: 0.9, thumpD: 0.08 },
  m2:       { len: 0.5, gain: 0.85, drive: 2.8, crackF: 1300, crack: 0.9, crackD: 0.03, bodyF: 380, body: 1.1, bodyD: 0.1, tailF: 320, tail: 0.38, tailD: 0.42, thumpF: 70, thump: 1.0, thumpD: 0.1 },
  mg151:    { len: 0.48, gain: 0.85, drive: 3.0, crackF: 1500, crack: 0.9, crackD: 0.03, bodyF: 300, body: 1.15, bodyD: 0.12, tailF: 280, tail: 0.4, tailD: 0.45, thumpF: 62, thump: 1.1, thumpD: 0.12 },
  mg42:     { len: 0.26, gain: 0.78, drive: 3.0, crackF: 2600, crack: 0.8, crackD: 0.02, bodyF: 1000, body: 0.9, bodyD: 0.045, tailF: 750, tail: 0.24, tailD: 0.2, thumpF: 120, thump: 0.6, thumpD: 0.045 },
};
const VARIANTS = 3;

/**
 * Rampa da LCVP baixando: corrente correndo na polia (estalos metálicos cada vez
 * mais rápidos), chiado do freio do guincho e, no fim, o baque da chapa de aço
 * na água (grave + parciais metálicas + borrifo). `slam` = false: só a corrente
 * (rampa subindo).
 */
async function renderRamp(sr, seed, slam) {
  const len = slam ? 2.4 : 2.0, T = 1.45, ctx = new OfflineAudioContext(1, Math.ceil(sr * len), sr);
  const noise = noiseBuffer(ctx, len, seed);
  const out = ctx.createGain(); out.gain.value = 0.9; out.connect(ctx.destination);
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  // elos da corrente: intervalos encurtando (a rampa acelera ao cair)
  let t = 0.02;
  while (t < (slam ? T : 1.8)) {
    const src = ctx.createBufferSource(); src.buffer = noise;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2200 + rnd() * 2600; f.Q.value = 6;
    const g = ctx.createGain(); env(g.gain, t, 0.22 + rnd() * 0.25, 0.0008, 0.025 + rnd() * 0.02);
    src.connect(f); f.connect(g); g.connect(out); src.start(t, rnd() * 0.5);
    t += slam ? Math.max(0.028, 0.12 * (1 - t / T) + 0.02) : 0.07 + rnd() * 0.02;
  }
  // freio do guincho (rangido)
  const o = ctx.createOscillator(); o.type = 'sawtooth';
  o.frequency.setValueAtTime(slam ? 620 : 380, 0); o.frequency.linearRampToValueAtTime(slam ? 410 : 520, slam ? T : 1.8);
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1300; bp.Q.value = 5;
  const og = ctx.createGain(); og.gain.setValueAtTime(0, 0); og.gain.linearRampToValueAtTime(0.06, 0.2); og.gain.linearRampToValueAtTime(0.0, slam ? T : 1.8);
  o.connect(bp); bp.connect(og); og.connect(out); o.start(0); o.stop(len);
  if (slam) {
    // baque grave da chapa
    const b = ctx.createOscillator(); b.type = 'sine';
    b.frequency.setValueAtTime(70, T); b.frequency.exponentialRampToValueAtTime(34, T + 0.5);
    const bg = ctx.createGain(); env(bg.gain, T, 1.0, 0.003, 0.55);
    b.connect(bg); bg.connect(out); b.start(T); b.stop(len);
    // ressonância metálica (parciais inarmônicas)
    for (const [f, a, d] of [[212, 0.28, 0.7], [347, 0.2, 0.55], [618, 0.12, 0.4], [1031, 0.07, 0.3]]) {
      const p = ctx.createOscillator(); p.frequency.value = f;
      const pg = ctx.createGain(); env(pg.gain, T, a, 0.002, d);
      p.connect(pg); pg.connect(out); p.start(T); p.stop(len);
    }
    // borrifo: ruído brilhante caindo de altura
    const src = ctx.createBufferSource(); src.buffer = noise;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.8;
    f.frequency.setValueAtTime(3200, T); f.frequency.exponentialRampToValueAtTime(900, T + 0.8);
    const g = ctx.createGain(); env(g.gain, T + 0.01, 0.55, 0.02, 0.8);
    src.connect(f); f.connect(g); g.connect(out); src.start(T);
  }
  return ctx.startRendering();
}

/** Assobio de projétil de artilharia chegando (altura caindo, efeito Doppler). */
async function renderWhistle(sr) {
  const len = 1.1, ctx = new OfflineAudioContext(1, Math.ceil(sr * len), sr);
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(1900, 0); o.frequency.exponentialRampToValueAtTime(520, len);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, 0); g.gain.exponentialRampToValueAtTime(0.22, len * 0.75); g.gain.exponentialRampToValueAtTime(0.0001, len);
  const v = ctx.createOscillator(); v.frequency.value = 7;
  const vg = ctx.createGain(); vg.gain.value = 18; v.connect(vg); vg.connect(o.frequency);
  o.connect(g); g.connect(ctx.destination); o.start(0); v.start(0);
  return ctx.startRendering();
}

/** Coluna d'água: estouro abafado + chiado de borrifo caindo de volta. */
async function renderSplash(sr, seed, big) {
  const len = big ? 1.8 : 1.1, ctx = new OfflineAudioContext(1, Math.ceil(sr * len), sr);
  const noise = noiseBuffer(ctx, len, seed);
  const out = ctx.createGain(); out.gain.value = 0.8; out.connect(ctx.destination);
  let src = ctx.createBufferSource(); src.buffer = noise;
  let f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600;
  let g = ctx.createGain(); env(g.gain, 0, big ? 0.9 : 0.6, 0.004, 0.25);
  src.connect(f); f.connect(g); g.connect(out); src.start(0);
  src = ctx.createBufferSource(); src.buffer = noise;
  f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.7;
  f.frequency.setValueAtTime(900, 0); f.frequency.exponentialRampToValueAtTime(3600, 0.12); f.frequency.exponentialRampToValueAtTime(1500, len);
  g = ctx.createGain(); g.gain.setValueAtTime(0.0001, 0); g.gain.linearRampToValueAtTime(big ? 0.6 : 0.45, 0.06);
  g.gain.exponentialRampToValueAtTime(0.0001, len);
  src.connect(f); f.connect(g); g.connect(out); src.start(0, 0.3);
  return ctx.startRendering();
}

// ======================================================================
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.enabled = true;
    this.voices = [];
    this.engines = new Map(); // id do blindado → grafo do motor (ao vivo)
    this.emitters = new Map();
    this.bufs = {};
    this.offset = 0;
    this.listener = { x: 0, y: 0, zoom: 1, w: 800, h: 450 };
    const unlock = () => this.unlock();
    window.addEventListener('pointerdown', unlock, { capture: true });
    window.addEventListener('keydown', unlock, { capture: true });
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend(); else if (this.enabled) this.ctx.resume();
    });
    // pré-síntese não exige gesto do usuário (OfflineAudioContext)
    this._prep = this._prepare().catch((e) => console.warn('áudio: síntese falhou', e));
  }

  async _prepare() {
    if (typeof OfflineAudioContext === 'undefined') return;
    const sr = 32000, jobs = [];
    for (const [k, o] of Object.entries(SHOTS)) {
      this.bufs[k] = [];
      for (let v = 0; v < VARIANTS; v++) {
        const oo = { ...o, crackF: o.crackF * (1 + (v - 1) * 0.07), bodyF: o.bodyF * (1 + (v - 1) * 0.05) };
        jobs.push(renderShot(sr, oo, 17 + v * 31 + k.length).then((b) => { this.bufs[k][v] = b; }));
      }
    }
    jobs.push(renderPing(sr).then((b) => { this.bufs.ping = [b]; }));
    this.bufs.boom = []; this.bufs.boomS = [];
    for (let v = 0; v < 2; v++) {
      jobs.push(renderExplosion(sr, 1234 + v * 777, true).then((b) => { this.bufs.boom[v] = b; }));
      jobs.push(renderExplosion(sr, 4321 + v * 555, false).then((b) => { this.bufs.boomS[v] = b; }));
    }
    jobs.push(renderWhoosh(sr, 99).then((b) => { this.bufs.whoosh = [b]; }));
    jobs.push(renderClick(sr, 5, 2400, 0.14).then((b) => { this.bufs.clank = [b]; }));     // tripé/ferrolho
    jobs.push(renderClick(sr, 9, 1600, 0.08).then((b) => { this.bufs.tink = [b]; }));      // granada no chão
    jobs.push(renderClick(sr, 13, 900, 0.1).then((b) => { this.bufs.toss = [b]; }));       // arremesso
    // blindados: M3 75 mm (Sherman) mais grave e "redondo"; KwK 40 L/48 mais seco e cortante
    jobs.push(renderCannon(sr, { crackF: 1700, blastF: 260, thump: 60, echo: 0.42, breech: 0.6 }, 71).then((b) => { this.bufs.cannon75 = [b]; }));
    jobs.push(renderCannon(sr, { crackF: 2500, blastF: 340, thump: 70, echo: 0.38, breech: 0.55 }, 83).then((b) => { this.bufs.kwk40 = [b]; }));
    this.bufs.ricochet = [];
    for (let v = 0; v < 3; v++) jobs.push(renderRicochet(sr, 301 + v * 17, 0.9 + v * 0.11).then((b) => { this.bufs.ricochet[v] = b; }));
    jobs.push(renderArmorHit(sr, 555).then((b) => { this.bufs.armorHit = [b]; }));
    // desembarque
    jobs.push(renderRamp(sr, 811, true).then((b) => { this.bufs.rampDown = [b]; }));
    jobs.push(renderRamp(sr, 977, false).then((b) => { this.bufs.rampUp = [b]; }));
    jobs.push(renderWhistle(sr).then((b) => { this.bufs.whistle = [b]; }));
    this.bufs.splash = []; this.bufs.splashS = [];
    for (let v = 0; v < 2; v++) {
      jobs.push(renderSplash(sr, 61 + v * 19, true).then((b) => { this.bufs.splash[v] = b; }));
      jobs.push(renderSplash(sr, 23 + v * 41, false).then((b) => { this.bufs.splashS[v] = b; }));
    }
    // menu principal
    this.bufs.typeKey = [];
    for (let v = 0; v < 3; v++) jobs.push(renderTypeKey(sr, 131 + v * 7).then((b) => { this.bufs.typeKey[v] = b; }));
    jobs.push(renderBell(sr).then((b) => { this.bufs.bell = [b]; }));
    jobs.push(renderSwoosh(sr, 515).then((b) => { this.bufs.swoosh = [b]; }));
    await Promise.all(jobs);
    this.ready = true;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = (this.ctx = new AC({ latencyHint: 'interactive' }));
      const comp = ctx.createDynamicsCompressor();          // evita estourar o alto-falante
      comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 10;
      comp.attack.value = 0.003; comp.release.value = 0.22;
      const main = (this.main = ctx.createGain());           // saída final
      main.gain.value = 0.8;
      main.connect(comp); comp.connect(ctx.destination);
      const master = (this.master = ctx.createGain());       // barramento do jogo
      master.gain.value = this.gameMuted ? 0 : 1;
      master.connect(main);
      this.uiBus = ctx.createGain(); this.uiBus.gain.value = 0.9; this.uiBus.connect(main);
      this.near = ctx.createGain(); this.near.connect(master);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1500; lp.Q.value = 0.5;
      this.far = ctx.createGain(); this.far.connect(lp); lp.connect(master);
      const rev = ctx.createConvolver(); rev.buffer = impulse(ctx, 1.8, 3.2);
      this.revSend = ctx.createGain(); this.revSend.gain.value = 0.32;
      this.revSend.connect(rev); rev.connect(master);
      this.noise = noiseBuffer(ctx, 1.5, 4242);           // ruído reutilizável (rádio, motores)
      this.engineCurve = new Float32Array(256);
      for (let i = 0; i < 256; i++) { const x = i / 127.5 - 1; this.engineCurve[i] = Math.tanh(x * 2.2); }
      this.radioCurve = new Float32Array(256);
      for (let i = 0; i < 256; i++) { const x = i / 127.5 - 1; this.radioCurve[i] = Math.tanh(x * 3); }
    }
    if (this.ctx.state !== 'running' && this.enabled && !document.hidden) this.ctx.resume();
  }

  /** Silencia o barramento do jogo (motores, mar…) enquanto o menu está aberto. */
  setGameMuted(m) {
    this.gameMuted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.12);
  }

  get live() { return this.ctx && this.ctx.state === 'running' && this.ready && this.enabled; }

  setEnabled(on) {
    this.enabled = on;
    if (!this.ctx) return;
    if (on) this.ctx.resume(); else this.ctx.suspend();
  }

  // -------------------------------------------------------- espacialização
  setListener(cam) {
    const L = this.listener;
    L.x = cam.x; L.y = cam.y; L.zoom = cam.zoom; L.w = cam.viewW; L.h = cam.viewH;
  }

  /** Relógio: tempo de simulação → tempo do áudio (rajadas regulares). */
  sync(simTime) {
    if (!this.ctx) return;
    const target = this.ctx.currentTime + 0.05 - simTime;
    if (Math.abs(target - this.offset) > 0.12) this.offset = target;
    else this.offset += (target - this.offset) * 0.05;
  }

  _when(simTime) {
    const now = this.ctx.currentTime;
    return simTime === undefined ? now : Math.max(now, simTime + this.offset);
  }

  /** pan, ganho e "distância" a partir da posição na tela. */
  _spatial(x, y, out) {
    const L = this.listener, z = L.zoom;
    const sx = (x - L.x) * z, sy = (y - L.y) * z;
    const hw = L.w * 0.5, hh = L.h * 0.5;
    out.pan = clamp(sx / (hw * 1.15), -0.9, 0.9);
    const n = Math.hypot(sx / hw, sy / hh);                    // 1 = borda da tela
    const zoomAtt = 0.55 + 0.45 * clamp((z - 0.35) / 1.4, 0, 1); // câmera alta = mais distante
    out.gain = zoomAtt / (1 + Math.max(0, n - 0.6) * 1.4);
    out.far = n > 1.15 || z < 0.55;
    return out;
  }

  // ----------------------------------------------------------- vozes
  _prune() {
    const now = this.ctx.currentTime;
    const v = this.voices;
    for (let i = v.length - 1; i >= 0; i--) {
      if (v[i].end >= now) continue;
      if (v[i].key !== undefined && this.emitters.get(v[i].key) === v[i]) this.emitters.delete(v[i].key);
      v.splice(i, 1);
    }
  }

  /** Reserva uma voz respeitando os limites; rouba a mais fraca se valer a pena. */
  _alloc(cat, gain) {
    this._prune();
    let inCat = 0, weakest = null;
    for (const v of this.voices) {
      if (v.cat === cat) inCat++;
      if (!weakest || v.gain < weakest.gain) weakest = v;
    }
    if (inCat >= CAT_LIMIT[cat]) {
      let wc = null;
      for (const v of this.voices) if (v.cat === cat && (!wc || v.gain < wc.gain)) wc = v;
      if (!wc || wc.gain >= gain) return false;
      this._kill(wc);
    } else if (this.voices.length >= MAX_VOICES) {
      if (!weakest || weakest.gain >= gain) return false;
      this._kill(weakest);
    }
    return true;
  }

  _kill(v) {
    try { v.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.015); } catch { /* já parou */ }
    v.end = 0;
    if (v.key !== undefined) this.emitters.delete(v.key);
    const i = this.voices.indexOf(v);
    if (i >= 0) this.voices.splice(i, 1);
  }

  _chain(sp, gain) {
    const ctx = this.ctx, out = ctx.createGain(), pan = ctx.createStereoPanner();
    out.gain.value = gain;
    pan.pan.value = sp.pan;
    out.connect(pan);
    pan.connect(sp.far ? this.far : this.near);
    pan.connect(this.revSend);
    return out;
  }

  _play(buf, out, when, rate = 1, gain = 1) {
    const ctx = this.ctx, src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    if (gain !== 1) {
      const g = ctx.createGain(); g.gain.value = gain;
      src.connect(g); g.connect(out);
    } else src.connect(out);
    src.start(when);
    return when + buf.duration / rate;
  }

  _sp = { pan: 0, gain: 1, far: false };

  // ------------------------------------------------------------- sons
  /**
   * Um disparo. Rajadas (mesmo `emitter` em sequência) reaproveitam a mesma voz,
   * agendadas pelo relógio da simulação: a MG42 sai a ~1200 tiros/min exatos.
   */
  shot(kind, x, y, emitter, simTime) {
    if (!this.live) return;
    const bank = this.bufs[kind];
    if (!bank) return;
    const isMg = kind === 'mg42' || kind === 'm1919' || kind === 'm2' || kind === 'mg151';
    const sp = this._spatial(x, y, this._sp);
    const base = (isMg ? 0.7 : kind === 'thompson' || kind === 'mp40' ? 0.6 : 0.75) * sp.gain;
    const when = this._when(simTime);
    let v = this.emitters.get(emitter);
    if (v && v.end > this.ctx.currentTime - 0.05) {
      v.end = Math.max(v.end, this._play(bank[(Math.random() * VARIANTS) | 0], v.out, when, 1 + (Math.random() - 0.5) * 0.06, 0.82 + Math.random() * 0.3));
      return;
    }
    if (!this._alloc(isMg ? 'mg' : 'gun', base)) return;
    const out = this._chain(sp, base);
    const end = this._play(bank[(Math.random() * VARIANTS) | 0], out, when, 1 + (Math.random() - 0.5) * 0.05, 0.9 + Math.random() * 0.2);
    v = { cat: isMg ? 'mg' : 'gun', gain: base, out, end, key: emitter };
    this.voices.push(v);
    this.emitters.set(emitter, v);
  }

  _oneShot(name, cat, x, y, gain, rate = 1, delay = 0) {
    if (!this.live || !this.bufs[name]) return;
    const sp = this._spatial(x, y, this._sp), g = gain * sp.gain;
    if (!this._alloc(cat, g)) return;
    const out = this._chain(sp, g);
    const b = this.bufs[name];
    const end = this._play(b[(Math.random() * b.length) | 0], out, this.ctx.currentTime + delay, rate);
    this.voices.push({ cat, gain: g, out, end });
  }

  // ------------------------------------------------------- menu principal
  _ui(name, gain, rate = 1, pan = 0, delay = 0, filter = 0) {
    if (!this.live || !this.bufs[name]) return;
    if (!this._alloc('menu', gain)) return;
    const ctx = this.ctx, out = ctx.createGain(), p = ctx.createStereoPanner();
    out.gain.value = gain; p.pan.value = pan;
    if (filter) {
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filter;
      out.connect(f); f.connect(p);
    } else out.connect(p);
    p.connect(this.uiBus);
    const b = this.bufs[name];
    const end = this._play(b[(Math.random() * b.length) | 0], out, ctx.currentTime + delay, rate);
    this.voices.push({ cat: 'menu', gain, out, end });
  }
  /** Toque num item do menu: duas teclas rápidas. */
  menuKey() {
    this._ui('typeKey', 0.55, 0.95 + Math.random() * 0.1, -0.15);
    this._ui('typeKey', 0.4, 1.0 + Math.random() * 0.1, -0.1, 0.07 + Math.random() * 0.03);
  }
  menuBell() { this._ui('bell', 0.5, 1, 0.1); }
  menuSwoosh() { this._ui('swoosh', 0.75, 1, 0); }

  /**
   * Ambiente da sala de comando (chamado pelo laço do menu): ruído grave da
   * sala, baques distantes da artilharia (bufs de explosão bem abafados) e
   * chiados curtos do rádio SCR-536. Um único grafo contínuo + one-shots raros.
   */
  menuAmbience(on, dt = 0) {
    if (!this.live) return;
    const ctx = this.ctx;
    if (!this.roomV) {
      const out = ctx.createGain(); out.gain.value = 0; out.connect(this.uiBus);
      const nz = ctx.createBufferSource(); nz.buffer = this.noise; nz.loop = true;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 140;
      nz.connect(lp); lp.connect(out); nz.start();
      // chiado do rádio: ruído em banda com portão aleatório
      const st = ctx.createGain(); st.gain.value = 0;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1900; bp.Q.value = 1.1;
      const sp = ctx.createStereoPanner(); sp.pan.value = 0.45;
      nz.connect(bp); bp.connect(st); st.connect(sp); sp.connect(this.uiBus);
      this.roomV = { out, st, boomT: 2.5, radioT: 5 };
    }
    const R = this.roomV, t = ctx.currentTime;
    R.out.gain.setTargetAtTime(on ? 0.22 : 0, t, on ? 0.8 : 0.2);
    if (!on) { R.st.gain.setTargetAtTime(0, t, 0.05); return; }
    if ((R.boomT -= dt) <= 0) {                     // artilharia ao longe
      R.boomT = 3.5 + Math.random() * 6;
      this._ui('boomS', 0.22 + Math.random() * 0.2, 0.6 + Math.random() * 0.2, (Math.random() - 0.5) * 1.2, 0, 220);
    }
    if ((R.radioT -= dt) <= 0) {                    // rádio chiando sobre a mesa
      R.radioT = 6 + Math.random() * 8;
      const g = R.st.gain;
      g.cancelScheduledValues(t); g.setValueAtTime(0, t);
      let k = t;
      for (let i = 0; i < 6; i++) { k += 0.04 + Math.random() * 0.12; g.linearRampToValueAtTime(Math.random() * 0.05, k); }
      g.linearRampToValueAtTime(0, k + 0.1);
    }
  }

  ping(x, y) { this._oneShot('ping', 'misc', x, y, 0.5, 1 + (Math.random() - 0.5) * 0.04); }
  mgSetup(x, y) { this._oneShot('clank', 'misc', x, y, 0.55, 0.8); }
  throwSound(x, y) { this._oneShot('toss', 'misc', x, y, 0.6, 1.1); }
  grenadeLand(x, y) { this._oneShot('tink', 'misc', x, y, 0.7, 1.2); }
  rocketLaunch(x, y) { this._oneShot('whoosh', 'boom', x, y, 0.9, 0.95 + Math.random() * 0.1); }

  explosion(x, y, size = 1) {
    this._oneShot(size >= 1 ? 'boom' : 'boomS', 'boom', x, y, 1.0 * size + 0.2, 0.92 + Math.random() * 0.14);
  }

  // ------------------------------------------------------------- blindados
  /** Estampido do canhão principal ('cannon75' | 'kwk40'). */
  cannon(kind, x, y) { this._oneShot(kind, 'veh', x, y, 1.2, 0.97 + Math.random() * 0.06); }
  /** Ricochete metálico agudo. */
  ricochet(x, y) { this._oneShot('ricochet', 'veh', x, y, 0.95, 0.94 + Math.random() * 0.12); }
  /** Impacto de bazuca/Panzerschreck (carga oca) ou perfurante na blindagem. */
  armorHit(x, y, rocket) { this._oneShot('armorHit', 'veh', x, y, rocket ? 1.05 : 0.9, rocket ? 0.94 : 1.12); }
  /** Bala de fuzil batendo na chapa. */
  bulletPing(x, y) { this._oneShot('ricochet', 'misc', x, y, 0.16, 1.7 + Math.random() * 0.4); }
  /** Blindado destruído: explosão + munição detonando logo depois. */
  tankExplosion(x, y) {
    this._oneShot('boom', 'boom', x, y, 1.35, 0.7);
    this._oneShot('armorHit', 'veh', x, y, 0.8, 0.8, 0.08);
    this._oneShot('boom', 'boom', x, y, 0.95, 0.86, 0.5);
  }

  // ------------------------------------------------------------ desembarque
  /** Rampa da embarcação caindo na água (corrente + baque + borrifo). */
  rampDown(x, y) { this._oneShot('rampDown', 'veh', x, y, 1.0, 0.97 + Math.random() * 0.06); }
  /** Assobio de chegada (o projétil cai `lead` s depois). */
  whistle(x, y) { this._oneShot('whistle', 'misc', x, y, 0.55, 0.92 + Math.random() * 0.16); }
  /** Rampa subindo (só a corrente e o guincho). */
  rampUp(x, y) { this._oneShot('rampUp', 'veh', x, y, 0.6, 1); }
  /** Coluna d'água (projétil no mar, rampa, barco encalhando). */
  splash(x, y, size = 1) { this._oneShot(size >= 0.8 ? 'splash' : 'splashS', 'boom', x, y, 0.55 + 0.5 * size, 0.94 + Math.random() * 0.12); }

  /**
   * Ambiente do mar quebrando na praia: ruído em loop (grave + chiado) com
   * modulação lenta de ondas; `level` 0..1 = quanto da costa está na tela.
   * Um único grafo criado na primeira vez; depois só rampas de ganho.
   */
  surf(level) {
    if (!this.live) return;
    if (!this.surfV) {
      const ctx = this.ctx, t = ctx.currentTime;
      const out = ctx.createGain(); out.gain.value = 0; out.connect(this.master);
      const nz = ctx.createBufferSource(); nz.buffer = this.noise; nz.loop = true;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520;
      const hp = ctx.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 2600; hp.Q.value = 0.6;
      const wave = ctx.createGain(); wave.gain.value = 0.5;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.11;           // ondas a cada ~9 s
      const lg = ctx.createGain(); lg.gain.value = 0.45; lfo.connect(lg); lg.connect(wave.gain);
      const hg = ctx.createGain(); hg.gain.value = 0.35;
      nz.connect(lp); lp.connect(wave);
      nz.connect(hp); hp.connect(hg); hg.connect(wave);
      wave.connect(out);
      nz.start(t); lfo.start(t);
      this.surfV = { out };
    }
    this.surfV.out.gain.setTargetAtTime(0.32 * level, this.ctx.currentTime, 0.6);
  }

  /**
   * Motor contínuo do blindado `id` (chamado a ~10 Hz). rpm 0..1 sobe o giro
   * (altura, brilho do filtro e volume); speed 0..1 controla o chacoalhar das
   * esteiras. kind: 0 = Sherman, 1 = Panzer IV. Parâmetros mudam com rampas
   * suaves (setTargetAtTime) — nenhum nó é criado depois que o motor existe.
   */
  engine(id, x, y, rpm, speed, kind) {
    if (!this.live) return;
    let e = this.engines.get(id);
    if (!e) {
      if (this.engines.size >= MAX_ENGINES) return;
      e = this._engineVoice(kind);
      this.engines.set(id, e);
    }
    const t = this.ctx.currentTime, P = ENGINES[kind], sp = this._spatial(x, y, this._sp);
    const f = P.f0 * (1 + rpm * 1.35);
    e.o1.frequency.setTargetAtTime(f, t, 0.12);
    e.o2.frequency.setTargetAtTime(f * 2.01, t, 0.12);
    e.lfo.frequency.setTargetAtTime(f * 0.5, t, 0.12);              // pulsos dos pistões
    e.lp.frequency.setTargetAtTime((240 + rpm * 1150) * (sp.far ? 0.55 : 1), t, 0.15);
    e.bp.frequency.setTargetAtTime(P.rumble * (1 + rpm * 0.8), t, 0.15);
    e.out.gain.setTargetAtTime(P.gain * sp.gain * (0.35 + 0.65 * rpm), t, 0.12);
    if (P.air) { // avião: rugido do vento/hélice no lugar das esteiras
      e.clat.gain.setTargetAtTime(0.55 * sp.gain, t, 0.15);
      e.links.frequency.setTargetAtTime(14 + rpm * 10, t, 0.2);
    } else if (P.water) { // embarcação: chiado da água no casco e batida das ondas na proa
      e.clat.gain.setTargetAtTime((0.12 + speed * 0.6) * sp.gain, t, 0.15);
      e.links.frequency.setTargetAtTime(0.7 + speed * 1.6, t, 0.2);
    } else {
      e.clat.gain.setTargetAtTime(Math.min(1, speed * 1.3) * 0.5 * sp.gain, t, 0.1);
      e.links.frequency.setTargetAtTime(2 + speed * 24, t, 0.1);       // batida dos elos
    }
    e.pan.pan.setTargetAtTime(sp.pan, t, 0.1);
  }

  engineStop(id) {
    const e = this.engines.get(id);
    if (!e) return;
    this.engines.delete(id);
    const t = this.ctx.currentTime;
    e.out.gain.setTargetAtTime(0, t, 0.08);
    e.clat.gain.setTargetAtTime(0, t, 0.05);
    for (const n of e.srcs) try { n.stop(t + 0.6); } catch { /* já parou */ }
  }

  _engineVoice(kind) {
    const ctx = this.ctx, P = ENGINES[kind], t = ctx.currentTime;
    const out = ctx.createGain(); out.gain.value = 0;
    const pan = ctx.createStereoPanner();
    out.connect(pan); pan.connect(this.near); pan.connect(this.revSend);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.4; lp.frequency.value = 300;
    const sh = ctx.createWaveShaper(); sh.curve = this.engineCurve;
    const mix = ctx.createGain(); mix.gain.value = 0.55;
    mix.connect(sh); sh.connect(lp); lp.connect(out);
    // dente-de-serra + 2º harmônico, com modulação de amplitude dos pistões
    const am = ctx.createGain(); am.gain.value = 0.6; am.connect(mix);
    const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = P.f0; o1.connect(am);
    const o2 = ctx.createOscillator(); o2.type = P.o2; o2.frequency.value = P.f0 * 2;
    const g2 = ctx.createGain(); g2.gain.value = P.o2g; o2.connect(g2); g2.connect(am);
    const lfo = ctx.createOscillator(); lfo.frequency.value = P.f0 / 2;
    const lg = ctx.createGain(); lg.gain.value = 0.4; lfo.connect(lg); lg.connect(am.gain);
    // ronco grave de ruído (escape)
    const nz = ctx.createBufferSource(); nz.buffer = this.noise; nz.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = P.rumble; bp.Q.value = 0.9;
    const ng = ctx.createGain(); ng.gain.value = 0.9;
    nz.connect(bp); bp.connect(ng); ng.connect(mix);
    // chacoalhar metálico das esteiras (fora do passa-baixa), pulsado pela batida dos elos
    const cb = ctx.createBiquadFilter(); cb.type = 'bandpass'; cb.frequency.value = P.air ? 650 : P.water ? 900 : kind ? 1900 : 1400; cb.Q.value = P.air ? 0.45 : P.water ? 0.5 : 1.6;
    const clat = ctx.createGain(); clat.gain.value = 0;
    const cam = ctx.createGain(); cam.gain.value = 0.5;
    const links = ctx.createOscillator(); links.type = P.water || P.air ? 'sine' : 'square'; links.frequency.value = 2;
    const lkg = ctx.createGain(); lkg.gain.value = 0.5; links.connect(lkg); lkg.connect(cam.gain);
    nz.connect(cb); cb.connect(cam); cam.connect(clat); clat.connect(pan);
    const srcs = [o1, o2, lfo, nz, links];
    for (const n of srcs) n.start(t);
    return { out, pan, lp, bp, o1, o2, lfo, clat, links, srcs };
  }

  // ------------------------------------------------------ rádio e vozes (ao vivo)
  /** Bipes de rádio tático. kind: select | move | attack | ability | error | pinned | suppressed */
  radio(kind, x, y, faction = 0) {
    if (!this.live || !this._alloc('ui', 1)) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.01;
    const out = ctx.createGain(); out.gain.value = 0.5;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1600; bp.Q.value = 0.8;
    const sh = ctx.createWaveShaper(); sh.curve = this.radioCurve;
    out.connect(sh); sh.connect(bp); bp.connect(this.master);
    const pitch = faction === 0 ? 1 : 0.84;
    let end = t + 0.3;
    const beep = (at, f, d, a = 0.35, type = 'square') => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f * pitch;
      const g = ctx.createGain(); env(g.gain, at, a, 0.004, d);
      o.connect(g); g.connect(out); o.start(at); o.stop(at + d + 0.02);
      end = Math.max(end, at + d + 0.05);
    };
    const squelch = (at, d, a = 0.25) => {
      const s = ctx.createBufferSource(); s.buffer = this.noise;
      const g = ctx.createGain(); env(g.gain, at, a, 0.003, d);
      s.connect(g); g.connect(out); s.start(at, Math.random()); s.stop(at + d + 0.02);
      end = Math.max(end, at + d + 0.05);
    };
    switch (kind) {
      case 'select':
        squelch(t, 0.05, 0.18);
        beep(t + 0.04, 1250, 0.05); beep(t + 0.11, 1650, 0.06);
        end = Math.max(end, this._voice(out, t + 0.16, 2, faction));
        break;
      case 'move':
        squelch(t, 0.07);
        end = Math.max(end, this._voice(out, t + 0.06, 3, faction));
        beep(end - 0.02, 1500, 0.06, 0.25);
        squelch(end + 0.06, 0.08, 0.2);
        break;
      case 'attack':
        squelch(t, 0.06);
        end = Math.max(end, this._voice(out, t + 0.05, 3, faction, 1.12));
        beep(end - 0.02, 1100, 0.05); beep(end + 0.06, 1100, 0.05);
        break;
      case 'ability':
        squelch(t, 0.05);
        end = Math.max(end, this._voice(out, t + 0.05, 2, faction, 1.2));
        beep(end, 1900, 0.05);
        break;
      case 'pinned':
      case 'suppressed':
        squelch(t, 0.12, 0.3);
        end = Math.max(end, this._voice(out, t + 0.1, kind === 'pinned' ? 4 : 3, faction, 1.3));
        break;
      default: // error
        beep(t, 320, 0.09, 0.3, 'sawtooth'); beep(t + 0.12, 240, 0.12, 0.3, 'sawtooth');
    }
    this.voices.push({ cat: 'ui', gain: 1, out, end });
  }

  /**
   * "Voz" sintetizada curta: pulso glotal (dente-de-serra) com contorno de
   * altura passando por 3 filtros de formantes que saltam entre vogais.
   */
  _voice(out, t, syll, faction, urgency = 1) {
    const ctx = this.ctx;
    const VOW = [[730, 1090, 2440], [530, 1840, 2480], [300, 2200, 2950], [570, 840, 2410], [440, 1020, 2240], [660, 1720, 2410]];
    const f0 = (faction === 0 ? 128 : 112) * urgency;
    const src = ctx.createOscillator(); src.type = 'sawtooth';
    const vg = ctx.createGain(); vg.gain.value = 0;
    src.connect(vg);
    const fs = [0, 1, 2].map((k) => {
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = k === 0 ? 6 : 9;
      const g = ctx.createGain(); g.gain.value = [1.0, 0.55, 0.3][k];
      vg.connect(f); f.connect(g); g.connect(out);
      return f;
    });
    const sd = 0.085 / Math.sqrt(urgency);
    let tt = t;
    for (let s = 0; s < syll; s++) {
      const v = VOW[(Math.random() * VOW.length) | 0];
      for (let k = 0; k < 3; k++) fs[k].frequency.setTargetAtTime(v[k] * (faction === 0 ? 1 : 0.94), tt, 0.012);
      src.frequency.setTargetAtTime(f0 * (1 + (s === 0 ? 0.12 : -0.05 * s) + (Math.random() - 0.5) * 0.08), tt, 0.02);
      vg.gain.setTargetAtTime(0.9, tt, 0.008);
      vg.gain.setTargetAtTime(0.12, tt + sd * 0.8, 0.012);
      tt += sd + 0.015;
    }
    vg.gain.setTargetAtTime(0, tt, 0.015);
    src.frequency.setValueAtTime(f0, t);
    src.start(t); src.stop(tt + 0.1);
    return tt + 0.05;
  }
}
