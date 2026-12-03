/*
 * menu/desk3d.js — "3D leve" do menu principal em Canvas 2D (sem WebGL/Three.js).
 *
 * Câmera em perspectiva olhando a mesa de comando (plano Z = 0, unidades em mm;
 * X para a direita, Y para o jogador, Z para cima). Tudo que é desenhado é uma
 * textura pré-renderizada (canvas offscreen) aplicada num plano 3D com a
 * transformação afim LOCAL (jacobiano da projeção no centro do plano): exata no
 * centro e com erro sub-pixel para planos pequenos. Planos grandes (mesa, mapa)
 * são quebrados em ladrilhos. Assim um objeto é um punhado de drawImage:
 *   • caixas (rádio, blocos de unidade): faces texturizadas com culling de costas;
 *   • sólidos de revolução (capacete, cinzeiro, bússola): "fatias" empilhadas;
 *   • linhas 3D (antena, agulha, alfinetes) e partículas (fumaça) projetadas.
 */
const DEG = Math.PI / 180;

export class DeskCamera {
  constructor() {
    // alvo (ponto da mesa no centro da tela), distância, inclinação e giro
    this.tx = 0; this.ty = 0; this.tz = 0;
    this.dist = 1500;
    this.pitch = 38 * DEG;   // 0 = olhando reto para baixo
    this.yaw = 0;
    this.fov = 1;            // focal = fov * largura da tela
    this.W = 1; this.H = 1; this.cx = 0; this.cy = 0; this.F = 1;
    // base ortonormal da câmera e posição
    this.C = [0, 0, 0]; this.r = [1, 0, 0]; this.u = [0, 1, 0]; this.f = [0, 0, -1];
    this.p = { x: 0, y: 0, s: 1, z: 1 };
  }

  setViewport(w, h, scale) {
    this.W = w * scale; this.H = h * scale;
    this.cx = this.W * 0.5; this.cy = this.H * 0.5;
  }

  /** Recalcula a base da câmera; chamar uma vez por quadro. */
  update() {
    const sp = Math.sin(this.pitch), cp = Math.cos(this.pitch), sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const C = this.C, d = this.dist;
    C[0] = this.tx + d * sp * sy; C[1] = this.ty + d * sp * cy; C[2] = this.tz + d * cp;
    // f = (alvo − C) normalizado = −(sp·sy, sp·cy, cp)
    const f = this.f; f[0] = -sp * sy; f[1] = -sp * cy; f[2] = -cp;
    // r = Z × f normalizado (horizontal)
    const r = this.r; let rx = -f[1], ry = f[0]; const rl = Math.hypot(rx, ry) || 1;
    if (rl < 1e-6) { rx = cy; ry = -sy; } else { rx /= rl; ry /= rl; }
    r[0] = rx; r[1] = ry; r[2] = 0;
    // u = f × r
    const u = this.u;
    u[0] = f[1] * r[2] - f[2] * r[1]; u[1] = f[2] * r[0] - f[0] * r[2]; u[2] = f[0] * r[1] - f[1] * r[0];
    this.F = this.fov * this.W;
  }

  /** Projeta (x, y, z) → p {x, y em px do canvas; s = px por mm; z = profundidade}. */
  project(x, y, z, out = this.p) {
    const C = this.C, dx = x - C[0], dy = y - C[1], dz = z - C[2];
    const r = this.r, u = this.u, f = this.f;
    const zc = dx * f[0] + dy * f[1] + dz * f[2];
    const k = this.F / Math.max(1, zc);
    out.x = this.cx + (dx * r[0] + dy * r[1]) * k;
    out.y = this.cy - (dx * u[0] + dy * u[1] + dz * u[2]) * k;
    out.s = k; out.z = zc;
    return out;
  }

  /**
   * Transformação afim local do plano que passa por (x, y, z) com eixos
   * a = (ax, ay, az) e b = (bx, by, bz) (em mm por unidade local).
   */
  planeTransform(ctx, x, y, z, ax, ay, az, bx, by, bz) {
    const C = this.C, r = this.r, u = this.u, f = this.f;
    const dx = x - C[0], dy = y - C[1], dz = z - C[2];
    const xc = dx * r[0] + dy * r[1], yc = dx * u[0] + dy * u[1] + dz * u[2];
    const zc = Math.max(1, dx * f[0] + dy * f[1] + dz * f[2]);
    const F = this.F, iz = 1 / zc, iz2 = iz * iz;
    const ar = ax * r[0] + ay * r[1], au = ax * u[0] + ay * u[1] + az * u[2], af = ax * f[0] + ay * f[1] + az * f[2];
    const br = bx * r[0] + by * r[1], bu = bx * u[0] + by * u[1] + bz * u[2], bf = bx * f[0] + by * f[1] + bz * f[2];
    ctx.setTransform(
      F * (ar * zc - xc * af) * iz2, -F * (au * zc - yc * af) * iz2,
      F * (br * zc - xc * bf) * iz2, -F * (bu * zc - yc * bf) * iz2,
      this.cx + F * xc * iz, this.cy - F * yc * iz,
    );
    return zc;
  }

  /** Atalho: plano horizontal (paralelo à mesa) na altura z, girado `rot`. */
  flat(ctx, x, y, z, rot = 0) {
    const c = Math.cos(rot), s = Math.sin(rot);
    return this.planeTransform(ctx, x, y, z, c, s, 0, -s, c, 0);
  }

  /** O ponto (x, y, z) está voltado para a câmera pela normal n? */
  facing(x, y, z, nx, ny, nz) {
    const C = this.C;
    return (C[0] - x) * nx + (C[1] - y) * ny + (C[2] - z) * nz > 0;
  }
}

export { DEG };
