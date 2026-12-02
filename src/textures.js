// Todas as texturas são geradas proceduralmente em <canvas> — nenhum arquivo de imagem externo.
import * as THREE from 'three';

export function makeRng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let maxAniso = 8;
export function setMaxAnisotropy(a) { maxAniso = a; }

function cnv(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return { c, g: c.getContext('2d') };
}

function toTex(c, srgb = true, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = maxAniso;
  return t;
}

function speckle(g, w, h, n, colors, rmin, rmax, rand, amin = 0.15, amax = 0.5) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[(rand() * colors.length) | 0];
    g.globalAlpha = amin + rand() * (amax - amin);
    const r = rmin + rand() * (rmax - rmin);
    g.fillRect(rand() * w, rand() * h, r, r);
  }
  g.globalAlpha = 1;
}

function blotches(g, S, n, color, rmin, rmax, rand) {
  for (let i = 0; i < n; i++) {
    const x = rand() * S, y = rand() * S, rad = rmin + rand() * (rmax - rmin);
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad);
      gr.addColorStop(0, color); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);
    }
  }
}

// ---------- Chão ----------
export function asphaltTextures() {
  const r = makeRng(11), S = 512;
  const { c, g } = cnv(S);
  g.fillStyle = '#3a3c3f'; g.fillRect(0, 0, S, S);
  blotches(g, S, 10, 'rgba(70,72,76,0.35)', 40, 120, r);
  blotches(g, S, 14, 'rgba(18,18,20,0.30)', 20, 80, r);
  speckle(g, S, S, 30000, ['#2a2b2e', '#56595d', '#47494d', '#1f2023', '#6b6d71'], 1, 2.4, r);
  g.strokeStyle = 'rgba(22,22,24,0.55)'; g.lineWidth = 1.3;
  for (let i = 0; i < 9; i++) {
    let x = r() * S, y = r() * S; g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 9; k++) { x += (r() - 0.5) * 36; y += (r() - 0.5) * 36; g.lineTo(x, y); }
    g.stroke();
  }
  const R = cnv(S);
  R.g.fillStyle = '#d0d0d0'; R.g.fillRect(0, 0, S, S);
  speckle(R.g, S, S, 14000, ['#8c8c8c', '#ffffff', '#b0b0b0'], 1, 3, r);
  return { map: toTex(c), roughnessMap: toTex(R.c, false) };
}

export function concreteTextures(tiles = 4, base = '#bdb7ab') {
  const r = makeRng(23), S = 512, step = S / tiles;
  const { c, g } = cnv(S);
  g.fillStyle = base; g.fillRect(0, 0, S, S);
  blotches(g, S, 16, 'rgba(120,112,100,0.18)', 20, 90, r);
  speckle(g, S, S, 16000, ['#a49e93', '#d2ccc0', '#8f897f', '#e0dbd0'], 1, 2.2, r);
  for (let i = 0; i < tiles; i++) for (let j = 0; j < tiles; j++) {
    g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},${0.02 + r() * 0.05})`;
    g.fillRect(i * step, j * step, step, step);
  }
  g.fillStyle = 'rgba(60,56,50,0.55)';
  for (let i = 0; i <= tiles; i++) { g.fillRect(i * step - 1.5, 0, 3, S); g.fillRect(0, i * step - 1.5, S, 3); }
  g.fillStyle = 'rgba(255,255,255,0.25)';
  for (let i = 0; i <= tiles; i++) { g.fillRect(i * step + 1.5, 0, 1, S); g.fillRect(0, i * step + 1.5, S, 1); }
  const R = cnv(S);
  R.g.fillStyle = '#e0e0e0'; R.g.fillRect(0, 0, S, S);
  speckle(R.g, S, S, 6000, ['#a0a0a0', '#ffffff'], 1, 4, r);
  return { map: toTex(c), roughnessMap: toTex(R.c, false) };
}

export function grassTexture() {
  const r = makeRng(5), S = 512;
  const { c, g } = cnv(S);
  g.fillStyle = '#4d7a2c'; g.fillRect(0, 0, S, S);
  blotches(g, S, 24, 'rgba(110,150,50,0.35)', 30, 110, r);
  blotches(g, S, 18, 'rgba(30,60,20,0.35)', 30, 100, r);
  const cols = ['#3f6b22', '#5c8f33', '#6fa63c', '#355d1c', '#7fb04a', '#4a7d2a'];
  for (let i = 0; i < 26000; i++) {
    const x = r() * S, y = r() * S, l = 3 + r() * 7, a = -Math.PI / 2 + (r() - 0.5) * 0.9;
    g.strokeStyle = cols[(r() * cols.length) | 0]; g.globalAlpha = 0.35 + r() * 0.5; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  g.globalAlpha = 1;
  return toTex(c);
}

export function sandTexture() {
  const r = makeRng(9), S = 512;
  const { c, g } = cnv(S);
  g.fillStyle = '#e4d0a0'; g.fillRect(0, 0, S, S);
  blotches(g, S, 20, 'rgba(200,170,120,0.35)', 30, 120, r);
  blotches(g, S, 14, 'rgba(255,245,220,0.4)', 30, 100, r);
  speckle(g, S, S, 40000, ['#cdb683', '#f4e7c4', '#b89f6c', '#fff6dd', '#a78c5c'], 1, 2, r, 0.2, 0.7);
  g.strokeStyle = 'rgba(170,140,95,0.18)'; g.lineWidth = 2;
  for (let y = 0; y < S; y += 18 + r() * 10) {
    g.beginPath();
    for (let x = 0; x <= S; x += 16) g.lineTo(x, y + Math.sin(x * 0.05 + y) * 4);
    g.stroke();
  }
  return toTex(c);
}

// ---------- Fachadas (8 colunas × 8 andares por tile) ----------
function litColor(r) {
  const p = r();
  if (p < 0.55) return [255, 196 + r() * 30, 120 + r() * 40];   // quente
  if (p < 0.85) return [255, 236, 200 + r() * 30];              // branco quente
  return [150 + r() * 40, 200 + r() * 30, 255];                 // TV / frio
}

export function facadeTextures(style, seed = 1) {
  const r = makeRng(seed), S = 512, C = 64;
  const A = cnv(S), E = cnv(S), R = cnv(S);
  const a = A.g, e = E.g, ro = R.g;
  e.fillStyle = '#000'; e.fillRect(0, 0, S, S);

  if (style === 'glass') {
    a.fillStyle = '#353b44'; a.fillRect(0, 0, S, S);
    ro.fillStyle = '#8a8a8a'; ro.fillRect(0, 0, S, S);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      const x = i * C, y = j * C;
      const t = r();
      const gr = a.createLinearGradient(0, y, 0, y + 50);
      gr.addColorStop(0, `rgb(${40 + t * 20},${70 + t * 25},${96 + t * 30})`);
      gr.addColorStop(1, `rgb(${18 + t * 10},${34 + t * 12},${50 + t * 15})`);
      a.fillStyle = gr; a.fillRect(x + 2, y + 2, C - 4, 48);
      a.fillStyle = '#262b31'; a.fillRect(x + 2, y + 52, C - 4, 10);       // spandrel
      a.fillStyle = 'rgba(255,255,255,0.06)'; a.fillRect(x + C / 2 - 1, y + 2, 2, 48);
      ro.fillStyle = '#0d0d0d'; ro.fillRect(x + 2, y + 2, C - 4, 48);
      ro.fillStyle = '#404040'; ro.fillRect(x + 2, y + 52, C - 4, 10);
      if (r() < 0.38) {
        const [cr, cg, cb] = litColor(r); const k = 0.45 + r() * 0.55;
        const eg = e.createLinearGradient(0, y + 2, 0, y + 50);
        eg.addColorStop(0, `rgba(${cr},${cg},${cb},${k})`); eg.addColorStop(1, `rgba(${cr},${cg},${cb},${k * 0.55})`);
        e.fillStyle = eg; e.fillRect(x + 3, y + 3, C - 6, 46);
        if (r() < 0.3) { e.fillStyle = 'rgba(0,0,0,0.85)'; e.fillRect(x + 3 + r() * 30, y + 3, 6 + r() * 14, 46); }
      }
    }
  } else if (style === 'office') {
    a.fillStyle = '#ece6da'; a.fillRect(0, 0, S, S);
    ro.fillStyle = '#d8d8d8'; ro.fillRect(0, 0, S, S);
    speckle(a, S, S, 5000, ['#d9d2c4', '#f7f2e8'], 1, 2, r);
    for (let j = 0; j < 8; j++) {
      const y = j * C;
      const gr = a.createLinearGradient(0, y + 6, 0, y + 44);
      gr.addColorStop(0, '#5b7890'); gr.addColorStop(1, '#22323f');
      a.fillStyle = gr; a.fillRect(0, y + 6, S, 38);
      ro.fillStyle = '#101010'; ro.fillRect(0, y + 6, S, 38);
      a.fillStyle = '#c9c2b4'; a.fillRect(0, y + 44, S, 3);
      for (let k = 0; k < S; k += 32) { a.fillStyle = '#d8d2c6'; a.fillRect(k, y + 6, 3, 38); }
      for (let k = 0; k < S; k += 32) {
        if (r() < 0.35) {
          const [cr, cg, cb] = litColor(r); const kk = 0.5 + r() * 0.5;
          e.fillStyle = `rgba(${cr},${cg},${cb},${kk})`; e.fillRect(k + 3, y + 7, 29, 36);
        }
      }
    }
  } else { // stucco: paredes claras com janelas recortadas
    a.fillStyle = '#ffffff'; a.fillRect(0, 0, S, S);
    speckle(a, S, S, 9000, ['#ececec', '#f7f7f7', '#e2e2e2'], 1, 3, r);
    ro.fillStyle = '#ececec'; ro.fillRect(0, 0, S, S);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      const x = i * C, y = j * C;
      const wx = x + 14, wy = y + 10, ww = 36, wh = 40;
      a.fillStyle = 'rgba(0,0,0,0.10)'; a.fillRect(wx - 3, wy - 3, ww + 6, 4);      // sombra do lintel
      a.fillStyle = '#f4f4f4'; a.fillRect(wx - 3, wy - 2, ww + 6, wh + 4);          // moldura
      const gr = a.createLinearGradient(0, wy, 0, wy + wh);
      gr.addColorStop(0, '#5d7487'); gr.addColorStop(1, '#1f2a33');
      a.fillStyle = gr; a.fillRect(wx, wy, ww, wh);
      a.fillStyle = '#e9e9e9'; a.fillRect(wx + ww / 2 - 1, wy, 2, wh);              // caixilho
      ro.fillStyle = '#121212'; ro.fillRect(wx, wy, ww, wh);
      const blind = r() < 0.5 ? r() * wh * 0.7 : 0;
      if (blind > 0) { a.fillStyle = '#d9d2c3'; a.fillRect(wx, wy, ww, blind); ro.fillStyle = '#bbbbbb'; ro.fillRect(wx, wy, ww, blind); }
      a.fillStyle = '#d6d6d6'; a.fillRect(wx - 5, wy + wh + 2, ww + 10, 4);           // peitoril
      a.fillStyle = 'rgba(0,0,0,0.12)'; a.fillRect(wx - 5, wy + wh + 6, ww + 10, 3);
      if (r() < 0.42) {
        const [cr, cg, cb] = litColor(r); const k = 0.55 + r() * 0.45;
        e.fillStyle = `rgba(${cr},${cg},${cb},${k})`; e.fillRect(wx, wy, ww, wh);
        if (blind > 0) { e.fillStyle = `rgba(${cr},${(cg * 0.8) | 0},${(cb * 0.6) | 0},${k * 0.6})`; e.fillRect(wx, wy, ww, blind); }
      }
    }
  }
  return { map: toTex(A.c), emissiveMap: toTex(E.c), roughnessMap: toTex(R.c, false) };
}

// Térreo comercial: 4 lojas por tile (12,8 m × 4,2 m)
export function storefrontTextures(seed = 3) {
  const r = makeRng(seed), W = 512, H = 168, shop = W / 4;
  const A = cnv(W, H), E = cnv(W, H), R = cnv(W, H);
  const a = A.g, e = E.g, ro = R.g;
  a.fillStyle = '#e9e5dc'; a.fillRect(0, 0, W, H);
  e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
  ro.fillStyle = '#dddddd'; ro.fillRect(0, 0, W, H);
  const signCols = ['#c8324b', '#1f6f8b', '#2c8c5a', '#e08a1e', '#6a3fa0', '#222831', '#d6457a'];
  for (let i = 0; i < 4; i++) {
    const x = i * shop;
    a.fillStyle = '#cfc9bd'; a.fillRect(x, 0, 4, H);
    const sc = signCols[(r() * signCols.length) | 0];
    a.fillStyle = sc; a.fillRect(x + 8, 10, shop - 16, 22);
    a.fillStyle = 'rgba(255,255,255,0.85)';
    for (let k = 0; k < 4 + r() * 4; k++) a.fillRect(x + 20 + k * 11, 17, 7, 8);
    e.fillStyle = 'rgba(255,240,220,0.55)'; e.fillRect(x + 20, 17, 80, 8);
    // vitrine
    const gx = x + 8, gy = 40, gw = shop - 16, gh = H - 48;
    const gr = a.createLinearGradient(0, gy, 0, gy + gh);
    gr.addColorStop(0, '#6f8798'); gr.addColorStop(1, '#1b232a');
    a.fillStyle = '#2b2f33'; a.fillRect(gx - 3, gy - 3, gw + 6, gh + 6);
    a.fillStyle = gr; a.fillRect(gx, gy, gw, gh);
    ro.fillStyle = '#0e0e0e'; ro.fillRect(gx, gy, gw, gh);
    const door = r() < 0.5 ? gx + 6 : gx + gw - 36;
    a.fillStyle = '#2b2f33'; a.fillRect(door - 2, gy, 34, gh);
    a.fillStyle = '#33414c'; a.fillRect(door + 2, gy + 4, 26, gh - 4);
    // interior iluminado (noite)
    const [cr, cg, cb] = litColor(r);
    const eg = e.createLinearGradient(0, gy, 0, gy + gh);
    eg.addColorStop(0, `rgba(${cr},${cg},${cb},0.95)`); eg.addColorStop(1, `rgba(${cr},${cg},${cb},0.45)`);
    e.fillStyle = eg; e.fillRect(gx, gy, gw, gh);
    e.fillStyle = '#000'; e.fillRect(door - 2, gy, 2, gh); e.fillRect(door + 30, gy, 2, gh);
    // prateleiras
    a.fillStyle = 'rgba(255,255,255,0.08)';
    for (let k = 0; k < 3; k++) a.fillRect(gx + 4, gy + 24 + k * 30, gw - 8, 2);
  }
  return { map: toTex(A.c), emissiveMap: toTex(E.c), roughnessMap: toTex(R.c, false) };
}

// ---------- Natureza ----------
export function barkTexture() {
  const r = makeRng(31), W = 256, H = 64;
  const { c, g } = cnv(W, H);
  g.fillStyle = '#8b7458'; g.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x += 16) {
    const gr = g.createLinearGradient(x, 0, x + 16, 0);
    gr.addColorStop(0, '#5f4c37'); gr.addColorStop(0.35, '#a58b6a'); gr.addColorStop(1, '#6d583f');
    g.fillStyle = gr; g.fillRect(x, 0, 16, H);
  }
  speckle(g, W, H, 3000, ['#4d3d2b', '#b39a78', '#7a6448'], 1, 2, r);
  return toTex(c);
}

export function frondTexture() {
  const W = 512, H = 128;
  const { c, g } = cnv(W, H);
  g.clearRect(0, 0, W, H);
  const r = makeRng(77);
  for (let i = 0; i < 70; i++) {
    const t = i / 70, x = 12 + t * (W - 24);
    const len = (H * 0.48) * Math.sin(Math.PI * (0.08 + t * 0.9)) * (0.85 + r() * 0.2);
    for (const side of [-1, 1]) {
      const ang = side * (0.95 + r() * 0.15);
      const ex = x + Math.cos(ang) * len * 0.55 + len * 0.45, ey = H / 2 + Math.sin(ang) * len;
      const grd = g.createLinearGradient(x, H / 2, ex, ey);
      grd.addColorStop(0, '#3e6a22'); grd.addColorStop(1, r() < 0.2 ? '#9a9a3a' : '#5f9a32');
      g.strokeStyle = grd; g.lineWidth = 3.2 * (1 - t * 0.6); g.lineCap = 'round';
      g.beginPath(); g.moveTo(x, H / 2); g.quadraticCurveTo(x + len * 0.2, H / 2 + Math.sin(ang) * len * 0.6, ex, ey); g.stroke();
    }
  }
  g.strokeStyle = '#6a7a35'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke();
  const t = toTex(c, true, false);
  return t;
}

export function leafBlobTexture() {
  const r = makeRng(41), S = 256;
  const { c, g } = cnv(S);
  g.fillStyle = '#3f6a26'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 2500; i++) {
    const x = r() * S, y = r() * S, rad = 2 + r() * 5;
    g.fillStyle = ['#2f5520', '#5a8a35', '#6f9f3e', '#3a6424', '#4d7a2c'][(r() * 5) | 0];
    g.beginPath(); g.ellipse(x, y, rad, rad * 0.6, r() * 3, 0, Math.PI * 2); g.fill();
  }
  return toTex(c);
}

// ---------- Água ----------
export function waterNormalTexture() {
  const S = 256, r = makeRng(101);
  const waves = [];
  for (let i = 0; i < 14; i++) {
    let kx = Math.round((r() - 0.5) * 16), ky = Math.round((r() - 0.5) * 16);
    if (kx === 0 && ky === 0) kx = 1;
    const k = Math.hypot(kx, ky);
    waves.push({ kx, ky, a: 1 / (k * 1.2 + 1), p: r() * Math.PI * 2 });
  }
  const h = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let v = 0;
    for (const w of waves) v += w.a * Math.sin(2 * Math.PI * (w.kx * x + w.ky * y) / S + w.p);
    h[y * S + x] = v;
  }
  const { c, g } = cnv(S);
  const img = g.createImageData(S, S);
  const strength = 2.2;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const hl = h[y * S + ((x - 1 + S) % S)], hr = h[y * S + ((x + 1) % S)];
    const hd = h[((y - 1 + S) % S) * S + x], hu = h[((y + 1) % S) * S + x];
    let nx = (hl - hr) * strength, ny = (hd - hu) * strength, nz = 1;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * S + x) * 4;
    img.data[i] = (nx * 0.5 + 0.5) * 255; img.data[i + 1] = (ny * 0.5 + 0.5) * 255; img.data[i + 2] = (nz * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return toTex(c, false);
}

export function foamTexture() {
  const r = makeRng(55), W = 512, H = 64;
  const { c, g } = cnv(W, H);
  g.clearRect(0, 0, W, H);
  for (let i = 0; i < 900; i++) {
    const x = r() * W, y = H * 0.5 + (r() - 0.5) * H * 0.8 * r();
    g.fillStyle = `rgba(255,255,255,${0.15 + r() * 0.5})`;
    g.beginPath(); g.ellipse(x, y, 2 + r() * 10, 1 + r() * 2, 0, 0, Math.PI * 2); g.fill();
  }
  const t = toTex(c, true, true);
  return t;
}

// ---------- Efeitos ----------
export function radialTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)', S = 128) {
  const { c, g } = cnv(S);
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, inner); gr.addColorStop(0.35, inner.replace(/[\d.]+\)$/, '0.55)')); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  return toTex(c, true, false);
}

export function cloudTexture(seed = 1) {
  const r = makeRng(seed), W = 512, H = 256;
  const { c, g } = cnv(W, H);
  for (let i = 0; i < 46; i++) {
    const x = W * (0.18 + r() * 0.64), y = H * (0.45 + (r() - 0.5) * 0.35), rad = 30 + r() * 80;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  return toTex(c, true, false);
}

export function stripeTexture(colA, colB, n = 8) {
  const { c, g } = cnv(256, 8);
  for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? colA : colB; g.fillRect(i * 256 / n, 0, 256 / n + 1, 8); }
  return toTex(c);
}

export function neonTexture(text, color) {
  const W = 512, H = 128;
  const { c, g } = cnv(W, H);
  g.clearRect(0, 0, W, H);
  g.font = 'bold 84px Anton, Impact, "Arial Black", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = color; g.shadowBlur = 24;
  g.lineWidth = 7; g.strokeStyle = color; g.strokeText(text, W / 2, H / 2 + 4);
  g.shadowBlur = 6; g.fillStyle = '#ffffff'; g.fillText(text, W / 2, H / 2 + 4);
  return toTex(c, true, false);
}

// ---------- Casas / detalhes ----------
export function roofTileTexture(seed = 7) {
  const r = makeRng(seed), S = 256, rows = 8, cols = 8;
  const { c, g } = cnv(S);
  const base = [[176, 74, 44], [190, 88, 52], [160, 66, 40], [200, 104, 64]];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const [R0, G0, B0] = base[(r() * base.length) | 0], k = 0.85 + r() * 0.25;
    const x = i * S / cols + (j % 2 ? S / cols / 2 : 0), y = j * S / rows, w = S / cols, h = S / rows;
    for (const ox of [0, -S]) {
      const gr = g.createLinearGradient(x + ox, 0, x + ox + w, 0);
      gr.addColorStop(0, `rgb(${R0 * k * 0.6 | 0},${G0 * k * 0.6 | 0},${B0 * k * 0.6 | 0})`);
      gr.addColorStop(0.45, `rgb(${Math.min(255, R0 * k * 1.15) | 0},${G0 * k * 1.1 | 0},${B0 * k | 0})`);
      gr.addColorStop(1, `rgb(${R0 * k * 0.55 | 0},${G0 * k * 0.55 | 0},${B0 * k * 0.55 | 0})`);
      g.fillStyle = gr; g.fillRect(x + ox, y, w, h);
    }
    g.fillStyle = 'rgba(40,15,8,0.45)'; g.fillRect(0, y + h - 3, S, 3);
  }
  speckle(g, S, S, 3000, ['#5a2a18', '#e9a27a', '#7a3a22'], 1, 2, r);
  return toTex(c);
}

export function garageDoorTexture() {
  const { c, g } = cnv(256, 256);
  g.fillStyle = '#f1efe9'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    const gr = g.createLinearGradient(0, y, 0, y + 32);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.85, '#dcd9d2'); gr.addColorStop(1, '#b9b5ad');
    g.fillStyle = gr; g.fillRect(0, y, 256, 32);
  }
  g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = 2;
  for (let x = 32; x < 256; x += 64) for (let y = 4; y < 256; y += 32) g.strokeRect(x - 26, y + 4, 52, 20);
  return toTex(c, true, false);
}

export function strawTexture() {
  const r = makeRng(17), S = 256;
  const { c, g } = cnv(S);
  g.fillStyle = '#b8955a'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 4000; i++) {
    const x = r() * S, y = r() * S, l = 8 + r() * 18;
    g.strokeStyle = ['#8a6a38', '#d6b77a', '#a07d45', '#e4c98f'][(r() * 4) | 0]; g.globalAlpha = 0.5; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 3, y + l); g.stroke();
  }
  g.globalAlpha = 1;
  return toTex(c);
}

export function grassTuftTexture() {
  const r = makeRng(23), W = 128, H = 128;
  const { c, g } = cnv(W, H);
  g.clearRect(0, 0, W, H);
  for (let i = 0; i < 60; i++) {
    const x = 10 + r() * (W - 20), h = 40 + r() * 80, bend = (r() - 0.5) * 30;
    g.strokeStyle = ['#7a8f45', '#9aa65a', '#5f7a36', '#b3ac6a'][(r() * 4) | 0]; g.lineWidth = 2 + r() * 2; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, H); g.quadraticCurveTo(x + bend * 0.3, H - h * 0.6, x + bend, H - h); g.stroke();
  }
  return toTex(c, true, false);
}

const ADS = [
  ['SORVETE', 'POLAR', '#35b7ff', '#ffffff'], ['RÁDIO', 'ONDA FM 98', '#ff4fa3', '#fff3a8'], ['CAFÉ', 'BRISA', '#2b1d14', '#f5c27a'],
  ['PRAIA MAR', 'RESORT', '#0f7c8c', '#ffe9c2'], ['TURBO', 'ENERGÉTICO', '#121212', '#b6ff3b'], ['AÇAÍ', 'TROPICAL', '#5b1f6e', '#ffd34f'],
];
export function billboardTexture(i) {
  const [a, b, bg, fg] = ADS[i % ADS.length];
  const { c, g } = cnv(512, 256);
  const gr = g.createLinearGradient(0, 0, 512, 256); gr.addColorStop(0, bg); gr.addColorStop(1, '#000000');
  g.fillStyle = bg; g.fillRect(0, 0, 512, 256);
  g.globalAlpha = 0.35; g.fillStyle = gr; g.fillRect(0, 0, 512, 256); g.globalAlpha = 1;
  g.fillStyle = fg; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.font = 'bold 64px Anton, Impact, "Arial Black", sans-serif'; g.fillText(a, 30, 110);
  g.font = 'bold 92px Anton, Impact, "Arial Black", sans-serif'; g.fillText(b, 30, 210);
  g.beginPath(); g.arc(440, 70, 40, 0, Math.PI * 2); g.fill();
  return toTex(c, true, false);
}

export function dirtTexture(seed = 61, base = '#7a5a3c') {
  const r = makeRng(seed), S = 512;
  const { c, g } = cnv(S);
  g.fillStyle = base; g.fillRect(0, 0, S, S);
  blotches(g, S, 26, 'rgba(60,40,25,0.35)', 30, 110, r);
  blotches(g, S, 18, 'rgba(160,125,90,0.3)', 30, 90, r);
  speckle(g, S, S, 30000, ['#5e432c', '#9a7a58', '#4a3322', '#b39270', '#6b5a48'], 1, 3, r, 0.2, 0.6);
  g.strokeStyle = 'rgba(40,28,18,0.35)'; g.lineWidth = 3;
  for (let k = 0; k < 6; k++) { g.beginPath(); const y = r() * S; for (let x = 0; x <= S; x += 16) g.lineTo(x, y + Math.sin(x * 0.03 + k) * 8); g.stroke(); }
  return toTex(c);
}

export function gravelTexture(seed = 71) {
  const r = makeRng(seed), S = 512;
  const { c, g } = cnv(S);
  g.fillStyle = '#77777a'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) {
    const x = r() * S, y = r() * S, rad = 3 + r() * 9, v = 90 + r() * 110 | 0;
    g.fillStyle = `rgb(${v},${v - 4 + r() * 8 | 0},${v - 8 + r() * 10 | 0})`;
    g.beginPath(); g.ellipse(x, y, rad, rad * (0.6 + r() * 0.4), r() * 3, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.beginPath(); g.ellipse(x - rad * 0.3, y - rad * 0.3, rad * 0.35, rad * 0.25, 0, 0, Math.PI * 2); g.fill();
  }
  return toTex(c);
}

// Texto em placa/canvas (prancheta, letreiros)
export function textCanvasTexture(lines, { w = 512, h = 256, bg = '#ffffff', fg = '#1a1a1a', font = 'bold 44px Inter, Arial, sans-serif', accent = null } = {}) {
  const { c, g } = cnv(w, h);
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  if (accent) { g.fillStyle = accent; g.fillRect(0, 0, w, 14); }
  g.fillStyle = fg; g.textBaseline = 'top';
  lines.forEach((ln, i) => { g.font = Array.isArray(ln) ? ln[1] : font; g.fillText(Array.isArray(ln) ? ln[0] : ln, 24, 28 + i * (h - 40) / lines.length); });
  return toTex(c, true, false);
}

// ---------- Areia v2: grãos, conchinhas, variação grande e relevo de ondulações (normal map) ----------
export function sandTextures(S = 1024) {
  const r = makeRng(19);
  const { c, g } = cnv(S);
  g.fillStyle = '#e3cd9b'; g.fillRect(0, 0, S, S);
  blotches(g, S, 30, 'rgba(206,176,122,0.30)', 60, 220, r);
  blotches(g, S, 22, 'rgba(250,238,205,0.35)', 50, 180, r);
  blotches(g, S, 10, 'rgba(180,150,105,0.18)', 80, 260, r);
  speckle(g, S, S, 160000, ['#cdb27c', '#f5e8c6', '#b89a66', '#fff7e2', '#a88d5f', '#d9c08c'], 1, 2.2, r, 0.25, 0.8);
  for (let i = 0; i < 260; i++) {          // conchinhas e pedrinhas
    const x = r() * S, y = r() * S, rad = 1.5 + r() * 3.5;
    g.fillStyle = ['#fff4ea', '#f2d6c9', '#c9b8a6', '#8b7a66'][(r() * 4) | 0]; g.globalAlpha = 0.85;
    g.beginPath(); g.ellipse(x, y, rad, rad * (0.5 + r() * 0.5), r() * 3, 0, Math.PI * 2); g.fill();
  }
  g.globalAlpha = 1;
  // altura: ondulações de vento (frequências inteiras = textura sem emenda) + grão fino
  const N = 256, h = new Float32Array(N * N), waves = [];
  for (let i = 0; i < 7; i++) waves.push({ kx: 6 + ((r() * 6) | 0), ky: ((r() - 0.5) * 6) | 0, a: 0.6 / (i + 1), p: r() * 6.28 });
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let v = 0;
    for (const w of waves) { const s = Math.sin(2 * Math.PI * (w.kx * x + w.ky * y) / N + w.p); v += w.a * (s > 0 ? s : s * 0.35); }
    h[y * N + x] = v + (r() - 0.5) * 0.25;
  }
  const n = cnv(N); const img = n.g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const hl = h[y * N + (x + N - 1) % N], hr = h[y * N + (x + 1) % N], hd = h[((y + N - 1) % N) * N + x], hu = h[((y + 1) % N) * N + x];
    let nx = (hl - hr) * 1.4, ny = (hd - hu) * 1.4, nz = 1; const l = Math.hypot(nx, ny, nz);
    const i = (y * N + x) * 4; img.data[i] = (nx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (ny / l * 0.5 + 0.5) * 255; img.data[i + 2] = (nz / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  n.g.putImageData(img, 0, 0);
  return { map: toTex(c), normalMap: toTex(n.c, false) };
}

// Reboco (estuque) liso com leve variação — tingido pela cor do material
export function plasterTexture(seed = 33) {
  const r = makeRng(seed), S = 256;
  const { c, g } = cnv(S);
  g.fillStyle = '#f2f2f2'; g.fillRect(0, 0, S, S);
  blotches(g, S, 10, 'rgba(255,255,255,0.06)', 30, 90, r);
  blotches(g, S, 8, 'rgba(180,180,180,0.05)', 30, 90, r);
  speckle(g, S, S, 7000, ['#e8e8e8', '#fbfbfb', '#e0e0e0'], 0.6, 1.4, r, 0.15, 0.35);
  return toTex(c);
}

// Tábuas de madeira (painéis e decks)
export function plankTexture(seed = 44, base = [150, 104, 66]) {
  const r = makeRng(seed), S = 256;
  const { c, g } = cnv(S);
  for (let y = 0; y < S; y += 16) {
    const k = 0.8 + r() * 0.35;
    g.fillStyle = `rgb(${base[0] * k | 0},${base[1] * k | 0},${base[2] * k | 0})`; g.fillRect(0, y, S, 16);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, y + 15, S, 1);
    for (let i = 0; i < 6; i++) { g.strokeStyle = 'rgba(60,35,15,0.25)'; g.beginPath(); const yy = y + 2 + r() * 12; g.moveTo(0, yy); g.bezierCurveTo(80, yy + 2, 160, yy - 2, S, yy + 1); g.stroke(); }
  }
  return toTex(c);
}
