// Casas de Miami por faixa de renda (baseado nos estilos reais da região):
//  popular  — casa térrea de bloco e reboco dos anos 50 (Hialeah/Little Havana): telhado baixo de telha asfáltica
//             ou laje, carport em colunas finas, grade e toldo nas janelas, ar-condicionado de janela, alambrado;
//  media    — mediterrânea/espanhola (Westchester/Kendall): reboco claro, telha cerâmica curva, entrada em arco,
//             garagem, pavê, palmeiras;
//  rica     — Mediterranean Revival (Coral Gables): dois andares, loggia em arcos, torre, sacada de ferro, muro, piscina;
//  mansao   — tropical modern (Miami Beach): volumes brancos, laje plana com beiral profundo e balanço, paredes de
//             vidro do piso ao teto, painel de madeira, piscina com deck, garagem para 3 carros.
// Todas têm janelas de vidro de verdade (dá para ver o interior). As casas "abertas" têm porta livre e móveis.
import * as THREE from 'three';
import { boxGeo, hipRoofGeo, normalizeGeo } from './geometry.js';

const ALL5 = ['px', 'nx', 'py', 'pz', 'nz'];

export function makeHomes(ctx) {
  const { batch, M, std, colliders, circles, mapData, palms, bushes, trees, parkedSpots, rng, ri, pick, CURB, timeFns, TX, low } = ctx;
  const zones = [];

  // ---------- materiais ----------
  const plasterTex = TX.plasterTexture();
  // Cores por vértice: todas as cores de reboco (e de estofados) dividem um único material → poucas draw calls
  const tinted = (base) => { const cache = new Map(); return (c) => { if (!cache.has(c)) cache.set(c, { tint: new THREE.Color(c), base }); return cache.get(c); }; };
  const plaster = tinted(std({ map: plasterTex, vertexColors: true, roughness: 0.92 }));
  const fabric = tinted(std({ vertexColors: true, roughness: 0.92 }));
  const colored = (geo, col) => {
    const g = normalizeGeo(geo), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.Float32BufferAttribute(a, 3)); return g;
  };
  const glass = new THREE.MeshPhysicalMaterial({ color: '#cfe2ea', transparent: true, opacity: 0.3, roughness: 0.03, metalness: 0.15, envMapIntensity: 1.8, depthWrite: false });
  const glassTint = new THREE.MeshPhysicalMaterial({ color: '#6f8a96', transparent: true, opacity: 0.4, roughness: 0.03, metalness: 0.25, envMapIntensity: 1.8, depthWrite: false });
  glass.userData.noCast = true; glassTint.userData.noCast = true;
  const frameW = std({ color: '#f4f2ed', roughness: 0.5 }), frameD = std({ color: '#25282c', roughness: 0.35, metalness: 0.6 });
  const frameWin = std({ color: '#f4f2ed', roughness: 0.5 }); frameWin.userData.noCast = true; frameD.userData.noCast = true;   // molduras não projetam sombra (economia)
  // paredes internas: a maioria acende à noite (luz quente), algumas ficam apagadas
  const inner = ['#e6dccb', '#d9e0e2', '#e8d6c6', '#dfd9e6', '#ece7dc', '#e2d7c2', '#d6dccf'].map((c, i) => std({ color: c, roughness: 0.95, emissive: '#ffcf8e', emissiveIntensity: 0, userData: { k: i < 5 ? 0.55 : 0.04 } }));
  timeFns.push((L) => { for (const m of inner) m.emissiveIntensity = Math.max(0, L - 0.3) * m.userData.k; });
  for (const m of inner) m.userData.noCast = true;
  const ceilM = std({ color: '#ece9e2', roughness: 0.95, emissive: '#ffdca8', emissiveIntensity: 0 }); ceilM.userData.noCast = true;
  timeFns.push((L) => { ceilM.emissiveIntensity = Math.max(0, L - 0.3) * 0.35; });
  const lampM = std({ color: '#fff8e8', emissive: '#ffe2ae', emissiveIntensity: 0.6 });
  timeFns.push((L) => { lampM.emissiveIntensity = 0.15 + L * 2.2; });
  const floorWood = std({ map: TX.plankTexture(44, [150, 104, 66]), roughness: 0.55 });
  const floorTile = std({ map: TX.concreteTextures(4, '#e9e3d6').map, roughness: 0.4 });
  const deck = std({ map: TX.plankTexture(45, [160, 118, 80]), roughness: 0.8 });
  const slats = std({ map: TX.plankTexture(46, [120, 80, 48]), roughness: 0.7 });
  for (const m of [floorWood, floorTile, deck]) m.userData.noCast = true;
  const shingle = std({ map: TX.roofTileTexture(9), color: '#8d939b', roughness: 0.9 });
  const gravel = std({ map: TX.concreteTextures(3, '#b9b6ae').map, roughness: 1 });
  const FUR = {
    sofa: ['#4a5a6e', '#8a3b2e', '#d9d0bf', '#2f4a3a', '#6b6460'].map(fabric),
    wood: std({ color: '#6b4a30', roughness: 0.6 }), dark: std({ color: '#1d1e22', roughness: 0.4 }),
    tv: std({ color: '#0d1820', emissive: '#2a4d6e', emissiveIntensity: 0.7, roughness: 0.2 }),
    rug: ['#b2553f', '#3d5a80', '#c9b48a'].map(fabric),
    bed: fabric('#f1eee6'), blanket: fabric('#2f6b8f'),
    counter: std({ color: '#e3dfd6', roughness: 0.35 }), plant: std({ color: '#3f7a35', roughness: 0.9 }),
  };
  const lowColors = ['#f1dc9c', '#f4c9a8', '#cfe3c4', '#bcd6e6', '#f3e2b5', '#e9b8a6', '#f6f1e6', '#d8c7e6', '#a9d8cf', '#f2d0d8'];
  const midColors = ['#f3dfc0', '#efd0b0', '#f6e8cf', '#e9c9a8', '#f4e4c4', '#fbf3e3', '#ead6bc', '#f1d8c8'];
  const richColors = ['#efd8b4', '#f2e2c4', '#e8cba4', '#f4e6cc', '#ecd2b8'];

  // ---------- quadro local: x ao longo da rua, +z = frente (rua) ----------
  function frame(lx, lz, turn, open) {
    const c = Math.round(Math.cos(turn)), s = Math.round(Math.sin(turn));
    const W = (x, z) => [lx + x * c + z * s, lz - x * s + z * c];
    const put = (mat, geo, x, y, z, rx = 0, rz = 0, extraRy = 0) => { const [wx, wz] = W(x, z); if (mat.tint) { geo = colored(geo, mat.tint); mat = mat.base; } batch.add(mat, geo, wx, y, wz, turn + extraRy, rx, rz); };
    const aabb = (x0, x1, z0, z1, y1, extra = {}) => {
      const [ax, az] = W(x0, z0), [bx, bz] = W(x1, z1);
      return { x0: Math.min(ax, bx), x1: Math.max(ax, bx), z0: Math.min(az, bz), z1: Math.max(az, bz), y1, ...extra };
    };
    const solid = (x0, x1, z0, z1, y1) => colliders.push(aabb(x0, x1, z0, z1, y1));
    const mapB = (x0, x1, z0, z1, h) => { const b = aabb(x0, x1, z0, z1, h); mapData.buildings.push({ x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, w: b.x1 - b.x0, d: b.z1 - b.z0, h }); };
    return { W, put, aabb, solid, mapB, open };
  }

  // Parede com aberturas. axis 'z': plano z = c (normal sign·z), vai de a0 a a1 em x. axis 'x': plano x = c, vai em z.
  function wall(F, ext, inn, axis, c, sign, a0, a1, y0, y1, t, openings, collide) {
    const edges = [a0, a1];
    for (const o of openings) edges.push(o.a0, o.a1);
    const E = [...new Set(edges.map((v) => +v.toFixed(3)))].filter((v) => v >= a0 - 1e-6 && v <= a1 + 1e-6).sort((p, q) => p - q);
    const outer = axis === 'z' ? (sign > 0 ? 'pz' : 'nz') : (sign > 0 ? 'px' : 'nx');
    const innerF = axis === 'z' ? (sign > 0 ? 'nz' : 'pz') : (sign > 0 ? 'nx' : 'px');
    const faces = ['px', 'nx', 'py', 'ny', 'pz', 'nz'].filter((f) => f !== innerF);
    const cc = c - sign * t / 2;
    for (let i = 0; i < E.length - 1; i++) {
      const p = E[i], q = E[i + 1], len = q - p; if (len < 0.005) continue;
      const o = openings.find((op) => op.a0 <= p + 1e-4 && op.a1 >= q - 1e-4);
      if (collide && !(o && o.kind === 'door')) colliders.push(axis === 'z' ? F.aabb(p, q, cc - t / 2, cc + t / 2, y1) : F.aabb(cc - t / 2, cc + t / 2, p, q, y1));
      const spans = o ? [[y0, o.y0], [o.y1, y1]] : [[y0, y1]];
      for (const [s0, s1] of spans) {
        const h = s1 - s0; if (h < 0.01) continue;
        const m = (p + q) / 2, ym = (s0 + s1) / 2;
        if (axis === 'z') {
          F.put(ext, boxGeo(len, h, t, faces, { su: 2, sv: 2 }), m, ym, cc);
          F.put(inn, boxGeo(len, h, t, [innerF], { su: 2, sv: 2 }), m, ym, cc);
        } else {
          F.put(ext, boxGeo(t, h, len, faces, { su: 2, sv: 2 }), cc, ym, m);
          F.put(inn, boxGeo(t, h, len, [innerF], { su: 2, sv: 2 }), cc, ym, m);
        }
      }
    }
    // preenchimento das aberturas: vidro + caixilho, porta
    for (const o of openings) {
      const w = o.a1 - o.a0, h = o.y1 - o.y0, m = (o.a0 + o.a1) / 2, ym = (o.y0 + o.y1) / 2;
      const P = (mat, gw, gh, gt, along, y, off = 0, fc) => axis === 'z' ? F.put(mat, boxGeo(gw, gh, gt, fc), along, y, cc + sign * off) : F.put(mat, boxGeo(gt, gh, gw, fc), cc + sign * off, y, along);
      const thin = axis === 'z' ? ['pz', 'nz'] : ['px', 'nx'];
      if (o.kind === 'door') {
        if (!F.open) P(o.leaf || M.door, w, h, 0.06, m, ym, t / 2 - 0.05);
        P(o.frame || frameW, w + 0.16, 0.12, t + 0.04, m, o.y1 + 0.06);
        continue;
      }
      if (o.kind === 'garage') { P(o.leaf || M.garage, w, h, 0.06, m, ym, t / 2 - 0.05); continue; }
      const fm = o.frame || frameWin, gm = o.glass || glass, ft = 0.07;
      P(gm, w, h, 0.03, m, ym, 0, thin);
      P(fm, w + ft * 2, ft, t * 0.6, m, o.y1 + ft / 2); if (o.noSill) P(fm, w + ft * 2, ft, t * 0.6, m, o.y0 - ft / 2);
      P(fm, ft, h, t * 0.6, o.a0 - ft / 2, ym); P(fm, ft, h, t * 0.6, o.a1 + ft / 2, ym);
      if (!low) for (let k = 1; k < Math.round(w / (o.mull || 1.1)); k++) P(fm, 0.04, h, 0.06, o.a0 + w * k / Math.round(w / (o.mull || 1.1)), ym);
      if (!o.noSill) P(fm, w + 0.25, 0.06, t + 0.12, m, o.y0 - 0.09);
      if (o.bars && !low) for (let k = 0; k <= Math.round(w / 0.15); k++) P(M.darkMetal, 0.02, h, 0.02, o.a0 + k * w / Math.round(w / 0.15), ym, t / 2 + 0.05);
      if (o.awning) {
        const ax = axis === 'z' ? m : cc + sign * 0.45, az = axis === 'z' ? cc + sign * 0.45 : m;
        F.put(o.awning, boxGeo(axis === 'z' ? w + 0.4 : 0.9, 0.04, axis === 'z' ? 0.9 : w + 0.4), ax, o.y1 + 0.35, az, axis === 'z' ? sign * 0.45 : 0, axis === 'x' ? -sign * 0.45 : 0);
      }
      if (o.arch && !low) {   // verga em arco (mediterrâneo)
        const tor = new THREE.TorusGeometry(w / 2 + 0.06, 0.07, 3, 8, Math.PI);
        if (axis === 'z') F.put(o.archMat || frameW, tor, m, o.y1, cc + sign * (t / 2 + 0.02));
        else F.put(o.archMat || frameW, tor, cc + sign * (t / 2 + 0.02), o.y1, m, 0, 0, Math.PI / 2);
      }
    }
  }

  // Bloco da casa: paredes com janelas automáticas, pisos, tetos e interior.
  function block(F, b) {
    const { x0, x1, z0, z1, floors = 1, fh = 3.0, color, t = 0.2 } = b;
    const ext = plaster(color), inn = pick(inner), base = CURB;
    const fl = b.floorMat || (rng() < 0.5 ? floorWood : floorTile);
    for (let f = 0; f < floors; f++) {
      const y0 = base + f * fh, y1 = y0 + fh, ground = f === 0;
      const faces = [['z', z1, 1, x0, x1, 'front'], ['z', z0, -1, x0, x1, 'back'], ['x', x1, 1, z0, z1, 'right'], ['x', x0, -1, z0, z1, 'left']];
      for (const [axis, c, sign, a0, a1, name] of faces) {
        const len = a1 - a0, ops = [];
        const glassWall = (b.glassFaces || []).includes(name) && (ground || b.glassUp);
        const door = ground && name === 'front' && b.door ? b.door : null;
        const garage = ground && b.garage && b.garage.face === name ? b.garage : null;
        if (door) ops.push({ a0: door.x - door.w / 2, a1: door.x + door.w / 2, y0: y0 + 0.02, y1: y0 + door.h, kind: 'door', leaf: door.leaf, frame: b.frame });
        if (garage) ops.push({ a0: garage.x - garage.w / 2, a1: garage.x + garage.w / 2, y0: y0 + 0.02, y1: y0 + 2.4, kind: 'garage', leaf: garage.leaf });
        if (glassWall) {
          const g0 = a0 + 0.35, g1 = a1 - 0.35, free = (p, q) => !ops.some((o) => p < o.a1 + 0.3 && q > o.a0 - 0.3);
          let p = g0;
          for (const o of [...ops].sort((u, v) => u.a0 - v.a0)) { if (o.a0 - 0.3 - p > 1.2) ops.push({ a0: p, a1: o.a0 - 0.3, y0: y0 + 0.12, y1: y1 - 0.4, glass: b.glassMat || glassTint, frame: b.frame || frameD, mull: 2.4, noSill: true }); p = o.a1 + 0.3; }
          if (g1 - p > 1.2 && free(p, g1)) ops.push({ a0: p, a1: g1, y0: y0 + 0.12, y1: y1 - 0.4, glass: b.glassMat || glassTint, frame: b.frame || frameD, mull: 2.4, noSill: true });
        } else {
          const ww = b.winW || 1.3, wh = b.winH || 1.35, sill = b.sill || 0.95;
          const n = Math.max(0, Math.floor((len - 0.8) / (b.winGap || 3.0)));
          for (let k = 0; k < n; k++) {
            const m = a0 + (k + 0.5) * len / n;
            if (ops.some((o) => m + ww / 2 > o.a0 - 0.35 && m - ww / 2 < o.a1 + 0.35)) continue;
            ops.push({ a0: m - ww / 2, a1: m + ww / 2, y0: y0 + sill, y1: y0 + sill + wh, frame: b.frame, glass: b.glassMat,
              bars: b.bars && ground, awning: b.awnings && name === 'front' ? pick(M.awn) : null, arch: b.arch, mull: b.mull || 0.7 });
          }
        }
        wall(F, ext, inn, axis, c, sign, a0, a1, y0, y1, t, ops, F.open && ground);
      }
      // piso e teto do andar
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, iw = x1 - x0 - 2 * t, id = z1 - z0 - 2 * t;
      F.put(fl, boxGeo(iw, 0, id, ['py'], { su: 2.5, sv: 2.5 }), cx, y0 + 0.025, cz);
      F.put(ceilM, boxGeo(iw, 0, id, ['ny']), cx, y1 - 0.01, cz);
      F.put(lampM, boxGeo(0.8, 0.04, 0.8, ['ny']), cx, y1 - 0.03, cz);
      if (F.open) colliders.push(F.aabb(x0, x1, z0, z1, y1 + 0.4, { y0: y1 - 0.05, camOnly: true }));
      if (f > 0) F.put(plaster(b.trim || '#f7f4ee'), boxGeo(x1 - x0 + 0.12, 0.22, z1 - z0 + 0.12, ['px', 'nx', 'pz', 'nz']), cx, y0, cz);   // faixa entre andares
      if (ground) { if (F.open || !low) furnish(F, x0 + t, x1 - t, z0 + t, z1 - t, y0, F.open); }
      else if (F.open || (!low && rng() < 0.6)) bedroom(F, x0 + t, x1 - t, z0 + t, z1 - t, y0);
    }
    if (!F.open || b.solidAnyway) F.solid(x0, x1, z0, z1, CURB + floors * fh);
    F.mapB(x0, x1, z0, z1, floors * fh + 1);
    return CURB + floors * fh;
  }

  function furnish(F, x0, x1, z0, z1, y, full) {
    const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2;
    const sofa = pick(FUR.sofa);
    F.put(pick(FUR.rug), boxGeo(Math.min(3, w * 0.35), 0.02, Math.min(2.2, d * 0.35)), x0 + w * 0.3, y + 0.04, z0 + d * 0.55);
    F.put(sofa, boxGeo(2.1, 0.45, 0.85), x0 + w * 0.3, y + 0.25, z0 + d * 0.25); F.put(sofa, boxGeo(2.1, 0.55, 0.2), x0 + w * 0.3, y + 0.55, z0 + d * 0.25 - 0.33);
    F.put(FUR.dark, boxGeo(1.6, 0.5, 0.4), x0 + w * 0.3, y + 0.25, z0 + d * 0.85); F.put(FUR.tv, boxGeo(1.3, 0.75, 0.05), x0 + w * 0.3, y + 0.95, z0 + d * 0.85);
    if (!full) return;
    F.put(FUR.wood, boxGeo(1.0, 0.4, 0.6), x0 + w * 0.3, y + 0.2, z0 + d * 0.55);
    F.put(FUR.counter, boxGeo(Math.min(2.8, w * 0.3), 0.9, 0.62), x1 - Math.min(1.5, w * 0.16), y + 0.45, z0 + 0.4);
    F.put(FUR.wood, boxGeo(1.2, 0.05, 0.8), x1 - w * 0.22, y + 0.75, z0 + d * 0.55);
    for (const [a, b] of [[-0.5, -0.32], [0.5, -0.32], [-0.5, 0.32], [0.5, 0.32]]) F.put(FUR.wood, boxGeo(0.06, 0.73, 0.06), x1 - w * 0.22 + a, y + 0.37, z0 + d * 0.55 + b);
    for (const a of [-0.7, 0.7]) F.put(FUR.wood, boxGeo(0.42, 0.45, 0.42), x1 - w * 0.22 + a, y + 0.23, z0 + d * 0.55);
    F.put(FUR.plant, new THREE.IcosahedronGeometry(0.33, 0), x0 + 0.45, y + 0.62, z1 - 0.45); F.put(FUR.wood, new THREE.CylinderGeometry(0.2, 0.16, 0.4, 10), x0 + 0.45, y + 0.2, z1 - 0.45);
  }
  function bedroom(F, x0, x1, z0, z1, y) {
    const w = x1 - x0, d = z1 - z0;
    F.put(FUR.bed, boxGeo(1.6, 0.5, 2.0), x0 + w * 0.3, y + 0.25, z0 + 1.15); F.put(FUR.blanket, boxGeo(1.62, 0.06, 1.3), x0 + w * 0.3, y + 0.52, z0 + 1.45);
    F.put(FUR.wood, boxGeo(1.6, 0.9, 0.08), x0 + w * 0.3, y + 0.45, z0 + 0.1);
    F.put(FUR.wood, boxGeo(1.4, 2.0, 0.55), x1 - 1.0, y + 1.0, z0 + 0.35);
  }

  function hip(F, x0, x1, z0, z1, y, h, mat, over = 0.55) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0 + over * 2, d = z1 - z0 + over * 2;
    F.put(mat, hipRoofGeo(w, d, h), cx, y + 0.12, cz);
    F.put(frameW, boxGeo(w, 0.2, d, ['px', 'nx', 'pz', 'nz', 'ny']), cx, y + 0.02, cz);
  }
  function flat(F, x0, x1, z0, z1, y, over, th = 0.35, mat = frameW) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    F.put(mat, boxGeo(x1 - x0 + over * 2, th, z1 - z0 + over * 2, ['px', 'nx', 'pz', 'nz', 'ny']), cx, y + th / 2, cz);
    F.put(gravel, boxGeo(x1 - x0 + over * 2 - 0.3, 0, z1 - z0 + over * 2 - 0.3, ['py'], { su: 4, sv: 4 }), cx, y + th, cz);
    F.put(mat, boxGeo(x1 - x0 + over * 2, 0.3, z1 - z0 + over * 2, ['px', 'nx', 'pz', 'nz']), cx, y + th + 0.15, cz);
  }
  const palm = (F, x, z, s = 1) => { const [wx, wz] = F.W(x, z); palms.push({ x: wx, z: wz, v: ri(0, 2), ry: rng() * 6.28, s }); };
  const bush = (F, x, z, s = 1) => { const [wx, wz] = F.W(x, z); bushes.push({ x: wx, z: wz, s }); };
  const hedge = (F, x0, x1, z, h = 0.9) => { if (x1 - x0 > 0.4) F.put(M.hedge, boxGeo(x1 - x0, h, 0.6, ALL5, { su: 1.5, sv: 1.5 }), (x0 + x1) / 2, CURB + h / 2, z); };
  const path = (F, x, z0, z1, w = 1.2, mat = M.concrete) => F.put(mat, boxGeo(w, 0.02, z1 - z0, ['py'], { su: 3, sv: 3 }), x, CURB + 0.03, (z0 + z1) / 2);
  const carSpot = (F, x, z, ry) => { const [wx, wz] = F.W(x, z); parkedSpots.push({ x: wx, z: wz, h: ry, drive: true }); };

  // ---------------- tipos ----------------
  function popular(F, W, D, turn) {
    const color = pick(lowColors), hw = Math.min(8.6, W - 4.4), hd = 7.4, fz = D / 2;
    const x0 = -W / 2 + 0.6, x1 = x0 + hw, z1 = fz - 4.2, z0 = z1 - hd;
    const door = { x: x0 + hw * 0.62, w: 0.95, h: 2.1 };
    const top = block(F, { x0, x1, z0, z1, fh: 2.8, color, door, bars: rng() < 0.7, awnings: rng() < 0.6, winW: 1.2, winH: 1.15, sill: 1.0, mull: 0.6, winGap: 2.7 });
    if (rng() < 0.65) hip(F, x0, x1, z0, z1, top, 1.15, shingle, 0.6); else flat(F, x0, x1, z0, z1, top, 0.35, 0.25);
    F.put(M.metal, boxGeo(0.7, 0.45, 0.55), x1 + 0.25, CURB + 1.6, z0 + hd * 0.6);   // ar-condicionado de janela
    // carport
    const cx0 = x1 + 0.2, cx1 = Math.min(W / 2 - 0.4, cx0 + 3.6), cz0 = z0 + 1, cz1 = fz - 0.6;
    if (cx1 - cx0 > 2.6) {
      const rz0 = z1 - 4.2, rz1 = Math.min(cz1, z1 + 2.6);
      F.put(frameW, boxGeo(cx1 - cx0 + 0.3, 0.16, rz1 - rz0, ['px', 'nx', 'py', 'ny', 'pz', 'nz']), (cx0 + cx1) / 2, CURB + 2.55, (rz0 + rz1) / 2);
      for (const [px, pz] of [[cx1 - 0.1, rz0 + 0.2], [cx1 - 0.1, rz1 - 0.2]]) { F.put(M.metal, new THREE.CylinderGeometry(0.05, 0.05, 2.45, 8), px, CURB + 1.23, pz); const [wx, wz] = F.W(px, pz); circles.push({ x: wx, z: wz, r: 0.12 }); }
      F.put(M.concrete, boxGeo(cx1 - cx0, 0.02, cz1 - cz0 + 0.6, ['py'], { su: 3, sv: 3 }), (cx0 + cx1) / 2, CURB + 0.03, (cz0 + cz1) / 2 + 0.3);
      if (rng() < 0.55) carSpot(F, (cx0 + cx1) / 2, z1 - 1.2, turn);
    }
    path(F, door.x, z1, fz - 0.3, 1.0);
    // alambrado na frente (vão no caminho e no carport)
    if (rng() < 0.6) {
      const fzF = fz - 0.35, segs = [[-W / 2 + 0.3, door.x - 0.7], [door.x + 0.7, x1 + 0.1]];
      for (const [a, b] of segs) if (b - a > 0.4) { F.put(M.fence, boxGeo(b - a, 1.1, 0.03, ['pz', 'nz'], { su: 1.1, sv: 1.1 }), (a + b) / 2, CURB + 0.55, fzF); for (let p = a; p <= b + 0.01; p += 2.2) F.put(M.metal, new THREE.CylinderGeometry(0.03, 0.03, 1.2, 6), p, CURB + 0.6, fzF); colliders.push(F.aabb(a, b, fzF - 0.1, fzF + 0.1, CURB + 1.2, { noCam: true })); }
    } else bush(F, x0 + 1, fz - 1.5, 0.8);
    if (rng() < 0.5) palm(F, -W / 2 + 1.2, fz - 1.6, 0.8);
    return { door, z1, ground: [x0, x1, z0, z1] };
  }

  function media(F, W, D, turn) {
    const color = pick(midColors), two = rng() < 0.35, hw = Math.min(9.6, W - 4.6), hd = Math.min(two ? 8.4 : 8.8, D - 5.3), fz = D / 2;
    const x0 = -W / 2 + 0.5, x1 = x0 + hw, z1 = fz - 4.6, z0 = z1 - hd;
    const door = { x: x0 + hw * 0.45, w: 1.05, h: 2.3 };
    const fh = 3.1, top = block(F, { x0, x1, z0, z1, floors: two ? 2 : 1, fh, color, door, arch: true, winW: 1.15, winH: 1.5, sill: 0.85, mull: 0.58, winGap: 2.8 });
    hip(F, x0, x1, z0, z1, top, two ? 2.0 : 1.7, M.tile, 0.55);
    // entrada em arco: colunas + arco
    const pz = z1 + 1.3;
    for (const dx of [-0.95, 0.95]) F.put(plaster('#f7f4ee'), new THREE.CylinderGeometry(0.14, 0.16, 2.6, 12), door.x + dx, CURB + 1.3, pz);
    F.put(plaster('#f7f4ee'), boxGeo(2.4, 0.45, 1.5, ALL5), door.x, CURB + 2.85, z1 + 0.65);
    F.put(M.tile, hipRoofGeo(2.7, 1.8, 0.55), door.x, CURB + 3.08, z1 + 0.7);
    F.put(plaster('#f7f4ee'), new THREE.TorusGeometry(0.95, 0.12, 4, 12, Math.PI), door.x, CURB + 1.95, pz);
    // garagem
    const gx0 = x1, gx1 = Math.min(W / 2 - 0.3, gx0 + 3.8), gz1 = z1 + 0.4, gz0 = gz1 - 6.4;
    if (gx1 - gx0 > 3) {
      const gtop = block(F, { x0: gx0, x1: gx1, z0: gz0, z1: gz1, fh: 2.9, color, garage: { face: 'front', x: (gx0 + gx1) / 2, w: gx1 - gx0 - 0.9 }, winGap: 99, solidAnyway: true });
      hip(F, gx0, gx1, gz0, gz1, gtop, 1.1, M.tile, 0.4);
      F.put(M.plaza, boxGeo(gx1 - gx0 - 0.4, 0.02, fz - gz1 - 0.2, ['py'], { su: 3, sv: 3 }), (gx0 + gx1) / 2, CURB + 0.03, (gz1 + fz) / 2);
      if (rng() < 0.45) carSpot(F, (gx0 + gx1) / 2, gz1 + 2.2, turn + Math.PI);
    }
    path(F, door.x, z1 + 1.4, fz - 0.3, 1.2, M.plaza);
    hedge(F, -W / 2 + 0.4, door.x - 0.9, fz - 0.6);
    palm(F, -W / 2 + 1.3, fz - 2.0, 1.0); if (rng() < 0.6) palm(F, x1 - 0.8, fz - 2.2, 0.9);
    return { door, z1, ground: [x0, x1, z0, z1] };
  }

  function rica(F, W, D, turn) {
    const color = pick(richColors), fz = D / 2, fh = 3.3;
    const x0 = -W / 2 + 7, x1 = x0 + 13, z1 = fz - 5.6, z0 = z1 - Math.min(9.6, D - 8);
    const door = { x: (x0 + x1) / 2, w: 1.5, h: 2.6, leaf: FUR.wood };
    const top = block(F, { x0, x1, z0, z1, floors: 2, fh, color, door, arch: true, winW: 1.2, winH: 1.8, sill: 0.6, mull: 0.6, winGap: 2.6, trim: '#efe2c8' });
    hip(F, x0, x1, z0, z1, top, 2.2, M.tile, 0.6);
    // loggia em arcos na frente
    const lz = z1 + 1.4;
    for (let k = 0; k <= 3; k++) { const px = x0 + 1 + k * (x1 - x0 - 2) / 3; F.put(plaster('#f6efe1'), new THREE.CylinderGeometry(0.18, 0.2, 3.0, 12), px, CURB + 1.5, lz + 0.8); }
    for (let k = 0; k < 3; k++) { const a = x0 + 1 + k * (x1 - x0 - 2) / 3, b = a + (x1 - x0 - 2) / 3; F.put(plaster('#f6efe1'), new THREE.TorusGeometry((b - a) / 2, 0.14, 4, 12, Math.PI), (a + b) / 2, CURB + 2.25, lz + 0.8); }
    F.put(plaster('#f6efe1'), boxGeo(x1 - x0 - 1.2, 0.5, 2.6, ALL5), (x0 + x1) / 2, CURB + 3.25, z1 + 1.3);
    // sacada de ferro no 2º andar
    for (let k = 0; k <= 14; k++) F.put(M.darkMetal, boxGeo(0.03, 1.0, 0.03), (x0 + x1) / 2 - 2 + k * 4 / 14, CURB + 3.5 + 0.5 + 0.02, z1 + 2.5);
    F.put(M.darkMetal, boxGeo(4, 0.05, 0.05), (x0 + x1) / 2, CURB + 4.5, z1 + 2.5);
    // torre
    const tx0 = x1 - 0.2, tx1 = tx0 + 4, tz1 = z1 - 0.2, tz0 = tz1 - 4;
    const ttop = block(F, { x0: tx0, x1: tx1, z0: tz0, z1: tz1, floors: 3, fh: 3.0, color, winW: 1.0, winH: 1.5, sill: 0.8, arch: true, winGap: 3.4, solidAnyway: true });
    hip(F, tx0, tx1, tz0, tz1, ttop, 2.2, M.tile, 0.45);
    // ala térrea (garagem) do outro lado
    const wx1 = x0 + 0.1, wx0 = Math.max(-W / 2 + 0.3, wx1 - 5.5);
    if (wx1 - wx0 > 4) {
      const wtop = block(F, { x0: wx0, x1: wx1, z0: z0 + 2, z1: z1 - 1, fh: 3.0, color, garage: { face: 'front', x: (wx0 + wx1) / 2, w: wx1 - wx0 - 1.0, leaf: FUR.wood }, winGap: 99, solidAnyway: true });
      hip(F, wx0, wx1, z0 + 2, z1 - 1, wtop, 1.3, M.tile, 0.45);
      F.put(M.plaza, boxGeo(wx1 - wx0 - 0.4, 0.02, fz - z1 + 0.6, ['py'], { su: 3, sv: 3 }), (wx0 + wx1) / 2, CURB + 0.03, (z1 - 1 + fz) / 2);
    }
    // muro baixo com portão e piscina nos fundos
    const mz = fz - 0.4;
    for (const [a, b] of [[-W / 2 + 0.3, door.x - 1.4], [door.x + 1.4, W / 2 - 0.3]]) { F.put(plaster(color), boxGeo(b - a, 1.2, 0.3, ALL5, { su: 2, sv: 2 }), (a + b) / 2, CURB + 0.6, mz); colliders.push(F.aabb(a, b, mz - 0.15, mz + 0.15, CURB + 1.2, { noCam: true })); }
    for (const dx of [-1.4, 1.4]) F.put(plaster('#f6efe1'), boxGeo(0.5, 1.8, 0.5, ALL5), door.x + dx, CURB + 0.9, mz);
    path(F, door.x, z1 + 2.6, fz - 0.4, 1.8, M.plaza);
    { const px0 = tx1 + 1.2, px1 = W / 2 - 1, pz = (z0 + z1) / 2;   // piscina ao lado, com deck de pedra
      if (px1 - px0 > 6) { F.put(M.plaza, boxGeo(px1 - px0, 0.03, 6, ['py'], { su: 3, sv: 3 }), (px0 + px1) / 2, CURB + 0.02, pz); F.put(M.pool, boxGeo(px1 - px0 - 2, 0.04, 3.4, ['py']), (px0 + px1) / 2, CURB + 0.04, pz); hedge(F, px0, px1, z0 - 1.2, 1.6); } }
    palm(F, -W / 2 + 1.4, fz - 2.4, 1.1); palm(F, W / 2 - 1.4, fz - 2.4, 1.1); palm(F, door.x - 3.2, fz - 3.2, 1.0); palm(F, door.x + 3.2, fz - 3.2, 1.0);
    return { door, z1, ground: [x0, x1, z0, z1] };
  }

  function mansao(F, W, D, turn) {
    const fz = D / 2, fh = 3.4;
    const x0 = -W / 2 + 1.0, x1 = Math.min(W / 2 - 1.0, x0 + 15.5), z1 = fz - 6.5, z0 = z1 - Math.min(9.4, D - 8.5);
    const gw = 3.2;
    const door = { x: x0 + gw * 3 + 1.6, w: 1.4, h: 2.9, leaf: slats };
    // térreo: garagem para 3 carros + vidro do piso ao teto
    const top0 = block(F, { x0, x1, z0, z1, floors: 1, fh, color: '#f7f7f4', door, frame: frameD, glassFaces: ['front', 'back'], garage: { face: 'front', x: x0 + gw * 1.5 + 0.2, w: gw * 3 - 0.4, leaf: frameD }, floorMat: floorTile });
    flat(F, x0, x1, z0, z1, top0, 0.2, 0.3);
    // andar de cima deslocado (balanço) com beiral profundo
    const ux0 = x0 + 3.0, ux1 = x1 + 2.2, uz0 = z0 + 0.6, uz1 = z1 + 1.4;
    const top1 = (() => {
      const y = CURB + fh + 0.3, H = fh;
      // bloco superior construído manualmente acima do térreo
      const inn = pick(inner), ext = plaster('#fbfbf8');
      const faces = [['z', uz1, 1, ux0, ux1, 'front'], ['z', uz0, -1, ux0, ux1, 'back'], ['x', ux1, 1, uz0, uz1, 'right'], ['x', ux0, -1, uz0, uz1, 'left']];
      for (const [axis, c, sign, a0, a1, name] of faces) {
        const ops = (name === 'front' || name === 'back' || name === 'right') ? [{ a0: a0 + 0.4, a1: a1 - 0.4, y0: y + 0.12, y1: y + H - 0.4, glass: glassTint, frame: frameD, mull: 2.4, noSill: true }] : [];
        wall(F, ext, inn, axis, c, sign, a0, a1, y, y + H, 0.22, ops, false);
      }
      F.put(floorWood, boxGeo(ux1 - ux0 - 0.44, 0, uz1 - uz0 - 0.44, ['py']), (ux0 + ux1) / 2, y + 0.03, (uz0 + uz1) / 2);
      F.put(ceilM, boxGeo(ux1 - ux0 - 0.44, 0, uz1 - uz0 - 0.44, ['ny']), (ux0 + ux1) / 2, y + H - 0.01, (uz0 + uz1) / 2);
      F.put(frameW, boxGeo(ux1 - ux0, 0.3, uz1 - uz0, ['ny']), (ux0 + ux1) / 2, y - 0.15, (uz0 + uz1) / 2);
      bedroom(F, ux0 + 0.22, ux1 - 0.22, uz0 + 0.22, uz1 - 0.22, y);
      F.put(slats, boxGeo(2.6, H, 0.12, ALL5, { su: 2, sv: 2 }), ux0 + 1.6, y + H / 2, uz1 + 0.07);
      F.mapB(ux0, ux1, uz0, uz1, fh * 2 + 1);
      F.solid(Math.max(ux0, x1), ux1, uz0, uz1, y + H);
      return y + H;
    })();
    flat(F, ux0, ux1, uz0, uz1, top1, 1.3, 0.35);
    // pilar sob o balanço
    F.put(frameW, boxGeo(0.35, fh + 0.3, 0.35), ux1 - 0.4, CURB + (fh + 0.3) / 2, uz1 - 0.4);
    // piscina com deck nos fundos, entrada de carro, sebe alta e palmeiras
    { const px0 = ux1 + 1.4, px1 = W / 2 - 1.2, pz = (z0 + z1) / 2;   // piscina com deck de madeira ao lado
      if (px1 - px0 > 6) {
        F.put(deck, boxGeo(px1 - px0, 0.06, 7.5, ALL5, { su: 2, sv: 2 }), (px0 + px1) / 2, CURB + 0.03, pz);
        F.put(M.pool, boxGeo(px1 - px0 - 2.5, 0.07, 3.2, ['py']), (px0 + px1) / 2, CURB + 0.07, pz - 0.6);
        for (let k = 0; k < 3; k++) F.put(frameW, boxGeo(0.7, 0.3, 1.8), px0 + 1.6 + k * 1.3, CURB + 0.2, pz + 2.6);   // espreguiçadeiras
        hedge(F, px0, px1, z0 - 1.0, 2.2);
      } }
    F.put(M.plaza, boxGeo(gw * 3, 0.02, fz - z1, ['py'], { su: 3, sv: 3 }), x0 + gw * 1.5 + 0.2, CURB + 0.03, (z1 + fz) / 2);
    path(F, door.x, z1, fz - 0.3, 1.6, M.plaza);
    hedge(F, door.x + 1.2, W / 2 - 0.3, fz - 0.5, 1.8);
    if (rng() < 0.7) carSpot(F, x0 + gw * 0.6 + 1.0, z1 + 2.8, turn + Math.PI);
    palm(F, W / 2 - 1.6, fz - 2.5, 1.2); palm(F, door.x + 2.6, fz - 3.4, 1.0); palm(F, W / 2 - 1.6, z0, 1.1); palm(F, ux1 + 1.0, fz - 1.5, 1.2);
    return { door, z1, ground: [x0, x1, z0, z1] };
  }

  const TYPES = { popular, media, rica, mansao };

  // Constrói uma casa no lote (centro lx,lz; tamanho W×D; frente para (fx,fz)).
  function build(lx, lz, W, D, fx, fz, tier, open) {
    const turn = fz !== 0 ? (fz > 0 ? 0 : Math.PI) : (fx > 0 ? Math.PI / 2 : -Math.PI / 2);
    const ax = fz !== 0;
    const lw = ax ? W : D, ld = ax ? D : W;   // largura ao longo da rua / profundidade
    const F = frame(lx, lz, turn, open);
    const kind = tier === 'rica' ? (rng() < 0.5 ? 'rica' : 'mansao') : tier;
    const res = TYPES[kind](F, lw, ld, turn);
    if (open) {
      const [x0, x1, z0, z1] = res.ground, b = F.aabb(x0, x1, z0, z1, 0);
      const [dx, dz] = F.W(res.door.x, res.z1 + 0.9);
      const [cx, cz] = F.W((x0 + x1) / 2, (z0 + z1) / 2);
      zones.push({ x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1, door: new THREE.Vector3(dx, CURB, dz), lights: [F.W((x0 * 2 + x1) / 3, (z0 + z1) / 2), F.W((x0 + x1 * 2) / 3, (z0 + z1) / 2)].map(([lx2, lz2]) => new THREE.Vector3(lx2, CURB + 1.9, lz2)), li: 1.3, kind: 'house', style: kind });
    }
    return kind;
  }

  return {
    build, zones,
    zoneAt: (p) => zones.find((z) => p.x > z.x0 && p.x < z.x1 && p.z > z.z0 && p.z < z.z1) || null,
    nearDoor: (p) => zones.find((z) => Math.hypot(p.x - z.door.x, p.z - z.door.z) < 2.6) || null,
  };
}
