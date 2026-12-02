import { system, world } from "@minecraft/server";
import { BLOCOS, OBRAS } from "./cidade.js";
import { dim, espera, comando, barra, titulo, propMundo, seguro } from "./util.js";

// A cidade fica longe do lugar onde o jogador nasce, para não estragar construções dele.
const CENTRO = { x: 60000, z: 60000 };
export const BAIRROS = ["residencial", "centro", "escola", "faculdade"];

export function chaoY() {
  return Number(propMundo("chao_y") ?? -61);
}

function mundoPlanoEm(x, z) {
  const grama = seguro(() => dim().getBlock({ x, y: -61, z }));
  const fundo = seguro(() => dim().getBlock({ x, y: -64, z }));
  return grama?.typeId === "minecraft:grass_block" && fundo?.typeId === "minecraft:bedrock";
}

/** No mundo plano a cidade fica na grama (y = -61); em outros mundos, na altura do chão do jogador. */
export function detectarChao(player) {
  if (propMundo("chao_y") !== undefined) return;
  const x = Math.floor(player.location.x);
  const z = Math.floor(player.location.z);
  let y = -61;
  if (!mundoPlanoEm(x, z)) {
    for (let yy = Math.floor(player.location.y) - 1; yy > Math.floor(player.location.y) - 40; yy--) {
      const b = seguro(() => dim().getBlock({ x, y: yy, z }));
      if (b && !b.isAir && !b.isLiquid) {
        y = yy;
        break;
      }
    }
  }
  propMundo("chao_y", y);
}

export function origemBairro(nome) {
  const c = OBRAS[nome].centro;
  return { x: CENTRO.x + c[0], y: chaoY(), z: CENTRO.z + c[1] };
}

export function centroCidade() {
  return { x: CENTRO.x, y: chaoY(), z: CENTRO.z };
}

/** Posição do mundo de um ponto [x, y, z] relativo ao centro de um bairro. */
export function abs(bairro, p) {
  const o = origemBairro(bairro);
  return { x: o.x + p[0] + 0.5, y: o.y + p[1], z: o.z + p[2] + 0.5 };
}

export function zonas() {
  const lista = [];
  for (const b of BAIRROS) for (const z of OBRAS[b].meta.zonas) lista.push({ ...z, bairro: b });
  return lista;
}

/** Zona (lugar) onde a posição está, ou undefined. */
export function zonaEm(pos) {
  for (const b of BAIRROS) {
    const o = origemBairro(b);
    const x = pos.x - o.x;
    const z = pos.z - o.z;
    if (Math.abs(x) > 67 || Math.abs(z) > 67) continue;
    for (const zn of OBRAS[b].meta.zonas) {
      const [x1, z1, x2, z2] = zn.area;
      if (x >= x1 && x <= x2 + 1 && z >= z1 && z <= z2 + 1 && pos.y >= o.y - 2 && pos.y <= o.y + 40) return { ...zn, bairro: b };
    }
  }
  return undefined;
}

export function zonaPorTipo(tipo) {
  return zonas().find((z) => z.tipo === tipo);
}

export function pertoDaCidade(pos, raio = 220) {
  return Math.abs(pos.x - CENTRO.x) < raio && Math.abs(pos.z - CENTRO.z) < raio;
}

function* gerarOps(nome, origem, falhas) {
  for (const op of OBRAS[nome].ops) {
    const [x1, y1, z1, x2, y2, z2, bi] = op;
    const bloco = BLOCOS[bi];
    const cmd = `fill ${origem.x + x1} ${origem.y + y1} ${origem.z + z1} ${origem.x + x2} ${origem.y + y2} ${origem.z + z2} ${bloco}`;
    try {
      dim().runCommand(cmd);
    } catch (e) {
      try {
        dim().runCommand(cmd.replace(bloco, bloco.split(" ")[0]));
      } catch (e2) {
        falhas.push(op);
      }
    }
    yield;
  }
}

function rodarJob(gen) {
  return new Promise((resolver) => {
    system.runJob((function* () {
      yield* gen;
      resolver(undefined);
    })());
  });
}

async function esperarCarregar(origem, player) {
  const pontos = [[-66, -66], [66, -66], [-66, 66], [66, 66], [0, 0]];
  for (let t = 0; t < 80; t++) {
    let ok = 0;
    for (const [x, z] of pontos) if (seguro(() => dim().getBlock({ x: origem.x + x, y: origem.y, z: origem.z + z }))) ok++;
    if (ok === pontos.length) return;
    if (player) barra(player, `§7Carregando a região... ${Math.round((t / 80) * 100)}%`);
    await espera(10);
  }
}

export async function construirBairro(nome, player) {
  const origem = origemBairro(nome);
  comando("tickingarea remove vida_obra");
  comando(`tickingarea add ${origem.x - 67} ${origem.y} ${origem.z - 67} ${origem.x + 67} ${origem.y} ${origem.z + 67} vida_obra true`);
  await esperarCarregar(origem, player);
  let falhas = [];
  await rodarJob(gerarOps(nome, origem, falhas));
  for (let t = 0; t < 3 && falhas.length; t++) {
    await espera(30);
    const pend = falhas;
    falhas = [];
    await rodarJob((function* () {
      for (const op of pend) {
        const [a, b, c, d, e, f, bi] = op;
        try {
          dim().runCommand(`fill ${origem.x + a} ${origem.y + b} ${origem.z + c} ${origem.x + d} ${origem.y + e} ${origem.z + f} ${BLOCOS[bi].split(" ")[0]}`);
        } catch (err) {
          falhas.push(op);
        }
        yield;
      }
    })());
  }
  comando("tickingarea remove vida_obra");
  return falhas.length === 0;
}

/** Constrói os bairros que ainda não existem. */
export async function garantirCidade(player) {
  const nomes = { residencial: "o bairro residencial", centro: "o centro", escola: "a escola", faculdade: "a faculdade" };
  for (const [i, b] of BAIRROS.entries()) {
    if (propMundo(`bairro_${b}`) === 1) continue;
    titulo(player, "§7Construindo a cidade...", `§8${i + 1}/4 — ${nomes[b]}`, 400);
    const ok = await construirBairro(b, player);
    if (ok) propMundo(`bairro_${b}`, 1);
  }
  titulo(player, " ", " ", 1);
}

export function cidadePronta() {
  return BAIRROS.every((b) => propMundo(`bairro_${b}`) === 1);
}

export { world };
