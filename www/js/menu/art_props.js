/*
 * menu/art_props.js — texturas dos objetos sobre a mesa (geradas uma vez).
 * Cada função devolve canvases offscreen; o tamanho físico (mm) de cada um é
 * conhecido pelo chamador (scene.js), que os aplica nos planos 3D.
 *   • Capacete M1: fatia (com luz direcional e textura de tinta com areia) em
 *     4 tons para empilhar do aro à cúpula, aro de aço e brilho especular.
 *   • Cinzeiro de latão: lateral e tampo (aro, entalhes, cinzas, bitucas).
 *   • Bússola de latão: caixa, mostrador, agulha, reflexo do vidro e tampa.
 *   • Rádio SCR-536 (BC-611): faces da caixa verde-oliva, plaqueta, fone e bocal.
 *   • Blocos de unidade (madeira pintada com símbolos), alfinetes e fumaça.
 */
import { makeCanvas, RNG, TAU } from '../engine.js';
import { TYPE } from './art_map.js';

function grit(g, rng, w, h, n, light, dark) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = rng.chance(0.5) ? light : dark;
    g.globalAlpha = rng.range(0.15, 0.5);
    const r = rng.range(0.3, 1.1);
    g.fillRect(rng.range(0, w), rng.range(0, h), r, r);
  }
  g.globalAlpha = 1;
}
function rrect(g, x, y, w, h, r) {
  g.beginPath();
  if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
}
/** Gradiente de luz direcional (lampião vindo de cima-esquerda). */
function sideLight(g, w, h, hi = 0.22, lo = 0.4) {
  const lg = g.createLinearGradient(w * 0.15, h * 0.1, w * 0.85, h * 0.95);
  lg.addColorStop(0, `rgba(255,236,190,${hi})`); lg.addColorStop(0.5, 'rgba(0,0,0,0)'); lg.addColorStop(1, `rgba(0,0,0,${lo})`);
  g.fillStyle = lg; g.fillRect(0, 0, w, h);
}

// ------------------------------------------------------------------ capacete
export function buildHelmet(rx, ry, k = 1.5) {
  const rng = new RNG(29), W = Math.ceil(rx * 2 * k), H = Math.ceil(ry * 2 * k);
  // textura base (tinta verde-oliva fosca com areia), recortada em elipse
  const base = makeCanvas(W, H), b = base.getContext('2d');
  b.fillStyle = '#545433'; b.fillRect(0, 0, W, H);
  grit(b, rng, W, H, W * H * 0.05, '#7a7a52', '#2c2c1a');
  for (let i = 0; i < 40; i++) {                      // manchas de desgaste
    b.fillStyle = `rgba(${rng.chance(0.5) ? '110,105,70' : '40,40,24'},${rng.range(0.06, 0.14)})`;
    b.beginPath(); b.ellipse(rng.range(0, W), rng.range(0, H), rng.range(6, 30), rng.range(4, 18), rng.range(0, 3), 0, TAU); b.fill();
  }
  sideLight(b, W, H, 0.3, 0.5);
  const rg = b.createRadialGradient(W * 0.42, H * 0.4, Math.min(W, H) * 0.2, W / 2, H / 2, Math.max(W, H) * 0.55);
  rg.addColorStop(0, 'rgba(0,0,0,0)'); rg.addColorStop(1, 'rgba(0,0,0,0.45)');
  b.fillStyle = rg; b.fillRect(0, 0, W, H);
  b.globalCompositeOperation = 'destination-in';
  b.beginPath(); b.ellipse(W / 2, H / 2, W / 2 - 1, H / 2 - 1, 0, 0, TAU); b.fill();
  b.globalCompositeOperation = 'source-over';
  // 4 tons (fatias de baixo mais escuras = oclusão e sombra própria)
  const tones = [0.5, 0.66, 0.82, 1].map((v) => {
    const c = makeCanvas(W, H), g = c.getContext('2d');
    g.drawImage(base, 0, 0);
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = `rgba(10,10,4,${1 - v})`; g.fillRect(0, 0, W, H);
    return c;
  });
  // aro de aço inoxidável (emenda frontal) — anel
  const rim = makeCanvas(W + 8, H + 8), r = rim.getContext('2d');
  r.lineWidth = 5; r.strokeStyle = '#3d3d26';
  r.beginPath(); r.ellipse(W / 2 + 4, H / 2 + 4, W / 2, H / 2, 0, 0, TAU); r.stroke();
  r.lineWidth = 1.6; r.strokeStyle = 'rgba(200,196,160,0.6)';
  r.beginPath(); r.ellipse(W / 2 + 4, H / 2 + 4, W / 2 - 1, H / 2 - 1, 0, Math.PI * 0.9, Math.PI * 1.7); r.stroke();
  // brilho especular (cúpula)
  const S = 96, spec = makeCanvas(S, S), s = spec.getContext('2d');
  const sg = s.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  sg.addColorStop(0, 'rgba(255,240,200,0.42)'); sg.addColorStop(0.5, 'rgba(255,230,180,0.12)'); sg.addColorStop(1, 'rgba(255,230,180,0)');
  s.fillStyle = sg; s.fillRect(0, 0, S, S);
  // insígnia da 29ª Divisão (yin-yang azul e cinza), pintada na cúpula
  const I = 64, ins = makeCanvas(I, I), n = ins.getContext('2d'), R = I / 2 - 2;
  n.translate(I / 2, I / 2);
  n.fillStyle = 'rgba(140,140,130,0.85)'; n.beginPath(); n.arc(0, 0, R, 0, TAU); n.fill();
  n.fillStyle = 'rgba(40,60,100,0.88)'; n.beginPath(); n.arc(0, 0, R, -Math.PI / 2, Math.PI / 2); n.arc(0, R / 2, R / 2, Math.PI / 2, -Math.PI / 2, true); n.arc(0, -R / 2, R / 2, Math.PI / 2, -Math.PI / 2, false); n.fill();
  n.globalCompositeOperation = 'destination-in'; n.fillStyle = 'rgba(0,0,0,0.75)'; n.fillRect(-I, -I, I * 2, I * 2);
  return { tones, rim, spec, ins, W, H };
}

// ------------------------------------------------------------------ cinzeiro
export function buildAshtray(R, k = 3) {
  const rng = new RNG(77), S = Math.ceil(R * 2 * k), c = S / 2;
  const side = makeCanvas(S, S), sd = side.getContext('2d');
  const mg = sd.createLinearGradient(0, 0, S, S);
  mg.addColorStop(0, '#b08a46'); mg.addColorStop(0.45, '#7a5a26'); mg.addColorStop(1, '#3b2a10');
  sd.fillStyle = mg; sd.beginPath(); sd.arc(c, c, c - 1, 0, TAU); sd.fill();
  const top = makeCanvas(S, S), t = top.getContext('2d');
  // aro de latão
  const rg = t.createLinearGradient(0, 0, S, S);
  rg.addColorStop(0, '#f0d38a'); rg.addColorStop(0.35, '#b58d45'); rg.addColorStop(0.7, '#8b6a2e'); rg.addColorStop(1, '#5a4218');
  t.fillStyle = rg; t.beginPath(); t.arc(c, c, c - 1, 0, TAU); t.fill();
  // bacia (rebaixada: sombra na borda de cima-esquerda, luz embaixo-direita)
  const bowl = c * 0.74;
  const bg = t.createRadialGradient(c + bowl * 0.25, c + bowl * 0.25, bowl * 0.2, c, c, bowl);
  bg.addColorStop(0, '#6f5a3a'); bg.addColorStop(0.8, '#3c2c16'); bg.addColorStop(1, '#22180a');
  t.fillStyle = bg; t.beginPath(); t.arc(c, c, bowl, 0, TAU); t.fill();
  // cinzas
  for (let i = 0; i < 260; i++) {
    const a = rng.range(0, TAU), d = Math.sqrt(rng.next()) * bowl * 0.7;
    t.fillStyle = `rgba(${rng.chance(0.5) ? '150,146,138' : '90,86,80'},${rng.range(0.3, 0.7)})`;
    t.beginPath(); t.arc(c + Math.cos(a) * d + bowl * 0.1, c + Math.sin(a) * d + bowl * 0.12, rng.range(0.8, 3.2), 0, TAU); t.fill();
  }
  // bitucas amassadas
  for (const [x, y, a] of [[-0.25, 0.2, 0.6], [0.2, -0.1, -0.9]]) {
    t.save(); t.translate(c + x * bowl, c + y * bowl); t.rotate(a);
    t.fillStyle = '#d8cfba'; rrect(t, -14 * k / 3, -3 * k / 3, 18 * k / 3, 6 * k / 3, 2); t.fill();
    t.fillStyle = '#a77d48'; t.fillRect(4 * k / 3, -3 * k / 3, 7 * k / 3, 6 * k / 3);
    t.fillStyle = '#3c3530'; t.fillRect(-15 * k / 3, -3 * k / 3, 2.4 * k / 3, 6 * k / 3);
    t.restore();
  }
  // entalhes do aro para o cigarro
  for (let i = 0; i < 3; i++) {
    const a = -Math.PI / 2 + (i * TAU) / 3 + 0.4;
    t.save(); t.translate(c + Math.cos(a) * (bowl + (c - bowl) / 2), c + Math.sin(a) * (bowl + (c - bowl) / 2)); t.rotate(a);
    t.fillStyle = '#3a2a12'; rrect(t, -(c - bowl) / 2 - 1, -4 * k / 3, c - bowl + 2, 8 * k / 3, 3); t.fill();
    t.restore();
  }
  // brilho do aro
  t.strokeStyle = 'rgba(255,245,210,0.6)'; t.lineWidth = 2.2;
  t.beginPath(); t.arc(c, c, c - 3, Math.PI * 1.05, Math.PI * 1.55); t.stroke();
  t.strokeStyle = 'rgba(40,25,8,0.6)'; t.lineWidth = 1.5; t.beginPath(); t.arc(c, c, bowl, 0, TAU); t.stroke();
  return { side, top };
}

// ------------------------------------------------------------------ bússola
export function buildCompass(R, k = 4) {
  const S = Math.ceil(R * 2 * k), c = S / 2;
  const brass = (g, r) => {
    const bg = g.createLinearGradient(c - r, c - r, c + r, c + r);
    bg.addColorStop(0, '#f6dd96'); bg.addColorStop(0.4, '#c49a48'); bg.addColorStop(0.75, '#8e6a2a'); bg.addColorStop(1, '#5e4416');
    return bg;
  };
  const body = makeCanvas(S, S), bd = body.getContext('2d');
  bd.fillStyle = brass(bd, c); bd.beginPath(); bd.arc(c, c, c - 1, 0, TAU); bd.fill();
  bd.fillStyle = 'rgba(30,18,4,0.35)'; bd.beginPath(); bd.arc(c, c, c - 1, 0, TAU); bd.fill();
  // mostrador
  const dial = makeCanvas(S, S), d = dial.getContext('2d');
  d.fillStyle = brass(d, c); d.beginPath(); d.arc(c, c, c - 1, 0, TAU); d.fill();
  d.strokeStyle = 'rgba(60,40,10,0.55)'; d.lineWidth = 1.2;                    // serrilhado do aro
  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * TAU;
    d.beginPath(); d.moveTo(c + Math.cos(a) * (c - 2), c + Math.sin(a) * (c - 2)); d.lineTo(c + Math.cos(a) * (c - 7), c + Math.sin(a) * (c - 7)); d.stroke();
  }
  const fr = c * 0.78;
  d.fillStyle = '#ece2c6'; d.beginPath(); d.arc(c, c, fr, 0, TAU); d.fill();
  d.strokeStyle = '#2a241a'; d.lineWidth = 1;
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * TAU - Math.PI / 2, L = i % 9 === 0 ? 10 : i % 3 === 0 ? 6 : 3.5;
    d.lineWidth = i % 9 === 0 ? 1.6 : 0.9;
    d.beginPath(); d.moveTo(c + Math.cos(a) * fr * 0.96, c + Math.sin(a) * fr * 0.96); d.lineTo(c + Math.cos(a) * (fr * 0.96 - L), c + Math.sin(a) * (fr * 0.96 - L)); d.stroke();
  }
  d.fillStyle = '#2a241a'; d.textAlign = 'center'; d.textBaseline = 'middle';
  ['N', 'L', 'S', 'O'].forEach((l, i) => {
    const a = (i * TAU) / 4 - Math.PI / 2;
    d.font = `bold ${Math.round(fr * 0.24)}px ${TYPE}`;
    d.fillStyle = i === 0 ? '#a01e16' : '#2a241a';
    d.fillText(l, c + Math.cos(a) * fr * 0.62, c + Math.sin(a) * fr * 0.62);
  });
  d.font = `${Math.round(fr * 0.11)}px ${TYPE}`; d.fillStyle = '#2a241a';
  for (let i = 1; i < 12; i++) if (i % 3) {
    const a = (i * TAU) / 12 - Math.PI / 2;
    d.fillText(String(i * 30), c + Math.cos(a) * fr * 0.66, c + Math.sin(a) * fr * 0.66);
  }
  d.strokeStyle = 'rgba(40,25,8,0.7)'; d.lineWidth = 2; d.beginPath(); d.arc(c, c, fr, 0, TAU); d.stroke();
  // agulha (desenhada apontando para −Y = norte do mostrador)
  const needle = makeCanvas(S, S), n = needle.getContext('2d'), nl = fr * 0.86;
  n.translate(c, c);
  n.fillStyle = 'rgba(0,0,0,0.25)'; n.beginPath(); n.moveTo(2, -nl + 2); n.lineTo(6, 2); n.lineTo(2, nl + 2); n.lineTo(-2, 2); n.fill();
  n.fillStyle = '#b3251b'; n.beginPath(); n.moveTo(0, -nl); n.lineTo(5, 0); n.lineTo(-5, 0); n.fill();
  n.fillStyle = '#d8d8d0'; n.beginPath(); n.moveTo(0, nl); n.lineTo(5, 0); n.lineTo(-5, 0); n.fill();
  n.fillStyle = '#8a6a2a'; n.beginPath(); n.arc(0, 0, 4.5, 0, TAU); n.fill();
  n.fillStyle = '#f0d890'; n.beginPath(); n.arc(-1, -1, 1.8, 0, TAU); n.fill();
  // reflexo do vidro
  const glass = makeCanvas(S, S), gl = glass.getContext('2d');
  const gg = gl.createLinearGradient(c - fr, c - fr, c + fr * 0.4, c + fr * 0.4);
  gg.addColorStop(0, 'rgba(255,255,245,0.5)'); gg.addColorStop(0.35, 'rgba(255,255,245,0.12)'); gg.addColorStop(0.36, 'rgba(255,255,245,0)'); gg.addColorStop(1, 'rgba(255,255,245,0.05)');
  gl.fillStyle = gg; gl.beginPath(); gl.arc(c, c, fr, 0, TAU); gl.fill();
  // tampa (face interna): latão escovado, fenda de mira e anel
  const lid = makeCanvas(S, S), l = lid.getContext('2d');
  l.fillStyle = brass(l, c); l.beginPath(); l.arc(c, c, c - 1, 0, TAU); l.fill();
  const lg = l.createRadialGradient(c, c, 0, c, c, c);
  lg.addColorStop(0, 'rgba(255,250,220,0.25)'); lg.addColorStop(1, 'rgba(40,25,5,0.35)');
  l.fillStyle = lg; l.beginPath(); l.arc(c, c, c - 1, 0, TAU); l.fill();
  l.fillStyle = 'rgba(25,15,3,0.32)'; l.beginPath(); l.arc(c, c, c - 1, 0, TAU); l.fill();   // face na sombra (luz por trás)
  l.fillStyle = '#3a2a10'; l.fillRect(c - 1.5, c * 0.25, 3, c * 1.3);
  l.strokeStyle = 'rgba(60,40,10,0.6)'; l.lineWidth = 1.4; l.beginPath(); l.arc(c, c, c * 0.82, 0, TAU); l.stroke();
  l.font = `bold ${Math.round(c * 0.16)}px ${TYPE}`; l.fillStyle = 'rgba(60,40,10,0.6)'; l.textAlign = 'center';
  l.fillText('U.S.', c * 0.62, c * 1.28); l.fillText('1943', c * 1.4, c * 1.28);
  return { body, dial, needle, glass, lid };
}

// ------------------------------------------------------------------ rádio
/** Faces do SCR-536 deitado de costas: L (comprimento), Wd (largura), Hd (altura). */
export function buildRadio(L, Wd, Hd, k = 1.8) {
  const rng = new RNG(536);
  const od = (w, h, tone = 0) => {
    const c = makeCanvas(Math.ceil(w * k), Math.ceil(h * k)), g = c.getContext('2d'), W = c.width, H = c.height;
    g.fillStyle = `rgb(${76 + tone},${80 + tone},${50 + tone})`; g.fillRect(0, 0, W, H);
    grit(g, rng, W, H, W * H * 0.04, '#8d9060', '#2e3020');
    for (let i = 0; i < 22; i++) {                        // tinta lascada (metal aparecendo nas quinas)
      const edge = rng.chance(0.7), x = rng.range(0, W), y = edge ? (rng.chance(0.5) ? rng.range(0, 3) : H - rng.range(0, 3)) : rng.range(0, H);
      g.fillStyle = `rgba(150,150,135,${rng.range(0.3, 0.6)})`;
      g.beginPath(); g.ellipse(x, y, rng.range(1, 5), rng.range(0.6, 2), 0, 0, TAU); g.fill();
    }
    g.strokeStyle = 'rgba(20,22,12,0.6)'; g.lineWidth = 1.2; g.strokeRect(0.6, 0.6, W - 1.2, H - 1.2);
    g.strokeStyle = 'rgba(200,205,160,0.18)'; g.lineWidth = 1; g.strokeRect(2, 2, W - 4, H - 4);
    return { c, g, W, H };
  };
  // frente (para cima): fone na ponta de cima (+x), bocal na de baixo (−x), plaqueta no meio
  const front = od(L, Wd, 4);
  {
    const { g, W, H } = front;
    g.fillStyle = 'rgba(20,22,12,0.5)'; g.fillRect(W * 0.08, H * 0.48, W * 0.84, 1.2);     // emenda da carcaça
    const px = W * 0.36, py = H * 0.2, pw = W * 0.3, ph = H * 0.6;
    g.fillStyle = '#1c1c16'; g.fillRect(px, py, pw, ph);
    g.strokeStyle = '#9a9a88'; g.lineWidth = 1; g.strokeRect(px + 1.5, py + 1.5, pw - 3, ph - 3);
    g.fillStyle = '#d8d4c0'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `bold ${Math.round(ph * 0.16)}px ${TYPE}`; g.fillText('RADIO RECEIVER &', px + pw / 2, py + ph * 0.24);
    g.fillText('TRANSMITTER', px + pw / 2, py + ph * 0.42);
    g.font = `bold ${Math.round(ph * 0.2)}px ${TYPE}`; g.fillText('BC-611-F', px + pw / 2, py + ph * 0.66);
    g.font = `${Math.round(ph * 0.11)}px ${TYPE}`; g.fillText('SIGNAL CORPS · U.S. ARMY', px + pw / 2, py + ph * 0.86);
    for (const [x, y] of [[px - 4, py + 4], [px - 4, py + ph - 4], [px + pw + 4, py + 4], [px + pw + 4, py + ph - 4]]) {
      g.fillStyle = '#2a2c1c'; g.beginPath(); g.arc(x, y, 1.8, 0, TAU); g.fill();
      g.fillStyle = 'rgba(220,220,190,0.4)'; g.beginPath(); g.arc(x - 0.5, y - 0.5, 0.8, 0, TAU); g.fill();
    }
    g.fillStyle = 'rgba(230,230,200,0.75)'; g.font = `bold ${Math.round(H * 0.17)}px ${TYPE}`;
    g.save(); g.translate(W * 0.2, H / 2); g.rotate(-Math.PI / 2); g.fillText('SCR-536', 0, 0); g.restore();
    sideLight(g, W, H, 0.18, 0.25);
  }
  const side = od(L, Hd, -6);
  {
    const { g, W, H } = side;
    g.fillStyle = '#25261a'; g.fillRect(W * 0.56, H * 0.3, W * 0.16, H * 0.4);                // botão de transmitir
    g.fillStyle = 'rgba(200,200,170,0.25)'; g.fillRect(W * 0.56, H * 0.3, W * 0.16, 1.5);
    g.fillStyle = 'rgba(20,22,12,0.5)'; g.fillRect(W * 0.06, H * 0.12, 1.2, H * 0.76); g.fillRect(W * 0.94, H * 0.12, 1.2, H * 0.76);
    sideLight(g, W, H, 0.1, 0.3);
  }
  const end = od(Wd, Hd, -2);
  {
    const { g, W, H } = end;
    const cx = W / 2, cy = H / 2, r = Math.min(W, H) * 0.32;
    g.fillStyle = '#1e1f16'; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(200,200,170,0.4)'; g.lineWidth = 1.2;
    for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; g.beginPath(); g.moveTo(cx + Math.cos(a) * r * 0.7, cy + Math.sin(a) * r * 0.7); g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); g.stroke(); }
    g.fillStyle = '#b8b8ae'; g.beginPath(); g.arc(cx, cy, r * 0.35, 0, TAU); g.fill();
  }
  // fone e bocal: discos de baquelite empilháveis
  const D = 96, cup = makeCanvas(D, D), cp = cup.getContext('2d');
  const cg = cp.createRadialGradient(D * 0.38, D * 0.36, 2, D / 2, D / 2, D / 2);
  cg.addColorStop(0, '#5a5a50'); cg.addColorStop(0.5, '#25251f'); cg.addColorStop(1, '#0d0d0a');
  cp.fillStyle = cg; cp.beginPath(); cp.arc(D / 2, D / 2, D / 2 - 1, 0, TAU); cp.fill();
  const grill = makeCanvas(D, D), gr = grill.getContext('2d');
  gr.drawImage(cup, 0, 0);
  gr.fillStyle = 'rgba(0,0,0,0.75)';
  for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) if (x * x + y * y <= 10) { gr.beginPath(); gr.arc(D / 2 + x * 8, D / 2 + y * 8, 2.2, 0, TAU); gr.fill(); }
  gr.strokeStyle = 'rgba(200,200,190,0.35)'; gr.lineWidth = 2; gr.beginPath(); gr.arc(D / 2, D / 2, D / 2 - 4, Math.PI, Math.PI * 1.6); gr.stroke();
  return { front: front.c, side: side.c, end: end.c, cup, grill };
}

// ------------------------------------------------------------------ blocos, alfinetes, fumaça
/** Bloco de unidade (madeira pintada): topo com símbolo e lateral. kind: 'inf' | 'arm' | 'art'. */
export function buildBlock(w, d, color, kind, k = 4) {
  const W = Math.ceil(w * k), H = Math.ceil(d * k), rng = new RNG(w * 7 + color.length);
  const top = makeCanvas(W, H), t = top.getContext('2d');
  t.fillStyle = color; t.fillRect(0, 0, W, H);
  t.strokeStyle = 'rgba(0,0,0,0.12)'; t.lineWidth = 1;
  for (let y = 2; y < H; y += 3) { t.beginPath(); t.moveTo(0, y + rng.range(-1, 1)); t.lineTo(W, y + rng.range(-1, 1)); t.stroke(); }
  sideLight(t, W, H, 0.25, 0.3);
  const sx = W * 0.22, sy = H * 0.24, sw = W * 0.56, sh = H * 0.52;
  t.strokeStyle = '#f2eee2'; t.lineWidth = Math.max(2, k * 0.8);
  t.strokeRect(sx, sy, sw, sh);
  t.beginPath();
  if (kind === 'inf') { t.moveTo(sx, sy); t.lineTo(sx + sw, sy + sh); t.moveTo(sx + sw, sy); t.lineTo(sx, sy + sh); }
  else if (kind === 'arm') t.ellipse(sx + sw / 2, sy + sh / 2, sw * 0.34, sh * 0.3, 0, 0, TAU);
  else { t.arc(sx + sw / 2, sy + sh / 2, sh * 0.16, 0, TAU); }
  t.stroke();
  if (kind === 'art') { t.fillStyle = '#f2eee2'; t.beginPath(); t.arc(sx + sw / 2, sy + sh / 2, sh * 0.14, 0, TAU); t.fill(); }
  t.strokeStyle = 'rgba(0,0,0,0.35)'; t.lineWidth = 1.5; t.strokeRect(0.75, 0.75, W - 1.5, H - 1.5);
  const side = makeCanvas(W, Math.ceil(W * 0.4)), s = side.getContext('2d');
  s.fillStyle = color; s.fillRect(0, 0, side.width, side.height);
  s.fillStyle = 'rgba(0,0,0,0.35)'; s.fillRect(0, 0, side.width, side.height);
  s.strokeStyle = 'rgba(0,0,0,0.2)';
  for (let y = 1; y < side.height; y += 2.5) { s.beginPath(); s.moveTo(0, y); s.lineTo(side.width, y); s.stroke(); }
  return { top, side };
}

export function buildPinHead(color) {
  const S = 48, c = makeCanvas(S, S), g = c.getContext('2d');
  const rg = g.createRadialGradient(S * 0.36, S * 0.34, 1, S / 2, S / 2, S / 2);
  rg.addColorStop(0, '#ffffff'); rg.addColorStop(0.18, color); rg.addColorStop(0.85, color); rg.addColorStop(1, 'rgba(0,0,0,0.9)');
  g.fillStyle = rg; g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 1, 0, TAU); g.fill();
  g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, S * 0.55, S, S);
  return c;
}

export function buildSmokePuff() {
  const S = 64, c = makeCanvas(S, S), g = c.getContext('2d');
  const rg = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  rg.addColorStop(0, 'rgba(214,214,220,0.55)'); rg.addColorStop(0.45, 'rgba(200,202,210,0.22)'); rg.addColorStop(1, 'rgba(190,192,200,0)');
  g.fillStyle = rg; g.fillRect(0, 0, S, S);
  return c;
}
