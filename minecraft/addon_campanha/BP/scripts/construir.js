import { system } from "@minecraft/server";
import { BLOCOS, OBRAS } from "./construcoes.js";
import { dim, espera, comando, barra, propMundo, seguro } from "./util.js";

// Região do mundo reservada para a campanha (longe do lugar onde o jogador nasce).
const BASE = { x: 30000, z: 30000 };
const DESLOC_FACCAO = { eua: 0, uk: 5000, de: 10000 };

/** Altura do chão das construções: no mundo PLANO usa o chão de verdade; senão, uma ilha no céu. */
export function chaoY() {
  return Number(propMundo("chao_y") ?? 160);
}

export function detectarChao(player) {
  if (propMundo("chao_y") !== undefined) return;
  let plano = false;
  const p = player.location;
  seguro(() => {
    const grama = dim().getBlock({ x: Math.floor(p.x), y: -61, z: Math.floor(p.z) });
    const terra = dim().getBlock({ x: Math.floor(p.x), y: -62, z: Math.floor(p.z) });
    const fundo = dim().getBlock({ x: Math.floor(p.x), y: -64, z: Math.floor(p.z) });
    plano = grama?.typeId === "minecraft:grass_block" && terra?.typeId === "minecraft:dirt" && fundo?.typeId === "minecraft:bedrock";
  });
  propMundo("chao_y", plano ? -61 : 160);
  propMundo("mundo_plano", plano);
}

export function origemCidade(f) {
  return { x: BASE.x + DESLOC_FACCAO[f], y: chaoY(), z: BASE.z };
}

/** O quartel fica 400 blocos a leste da cidade, na mesma linha do trilho. */
export function origemQuartel(f) {
  const c = origemCidade(f);
  return { x: c.x + 404, y: c.y, z: c.z - 6 };
}

/** Z do trilho que liga a cidade ao quartel (trilho da cidade em z relativo -36). */
export function trilhoZ(f) {
  return origemCidade(f).z - 36;
}

export function origemMissao(f, i) {
  const c = origemCidade(f);
  return { x: c.x + 1200 + i * 260, y: c.y, z: c.z + 1200 };
}

function* gerarOps(nome, origem, falhas) {
  const obra = OBRAS[nome];
  for (const op of obra.ops) {
    const [x1, y1, z1, x2, y2, z2, bi] = op;
    const bloco = BLOCOS[bi];
    const cmd = `fill ${origem.x + x1} ${origem.y + y1} ${origem.z + z1} ${origem.x + x2} ${origem.y + y2} ${origem.z + z2} ${bloco}`;
    try {
      dim().runCommand(cmd);
    } catch (e) {
      // bloco com estados que a versão não aceite: tenta sem os estados
      const simples = bloco.split(" ")[0];
      try {
        dim().runCommand(cmd.replace(bloco, simples));
      } catch (e2) {
        falhas.push(op);
      }
    }
    yield;
  }
}

function rodarJob(gen) {
  return new Promise((resolver) => {
    system.runJob(
      (function* () {
        yield* gen;
        resolver(undefined);
      })()
    );
  });
}

async function esperarCarregar(origem, area, player) {
  const [x1, z1, x2, z2] = area;
  const pontos = [
    [x1, z1], [x2, z1], [x1, z2], [x2, z2], [0, 0],
  ];
  for (let t = 0; t < 60; t++) {
    let ok = 0;
    for (const [x, z] of pontos) {
      const b = seguro(() => dim().getBlock({ x: origem.x + x, y: origem.y, z: origem.z + z }));
      if (b) ok++;
    }
    if (ok === pontos.length) return true;
    if (player) barra(player, `§7Carregando a região... ${Math.round((t / 60) * 100)}%`);
    await espera(10);
  }
  return false;
}

/**
 * Constrói uma obra (cidade, quartel ou arena) na origem dada.
 * O jogador deve estar perto (as áreas precisam estar carregadas).
 */
export async function construir(nome, origem, player) {
  const obra = OBRAS[nome];
  const [x1, z1, x2, z2] = obra.meta.area;
  comando("tickingarea remove ww2_obra");
  comando(`tickingarea add ${origem.x + x1} ${origem.y} ${origem.z + z1} ${origem.x + x2} ${origem.y} ${origem.z + z2} ww2_obra true`);
  await esperarCarregar(origem, obra.meta.area, player);
  let falhas = [];
  if (player) barra(player, "§7Construindo...");
  await rodarJob(gerarOps(nome, origem, falhas));
  for (let tentativa = 0; tentativa < 3 && falhas.length; tentativa++) {
    await espera(30);
    const pendentes = falhas;
    falhas = [];
    await rodarJob(
      (function* () {
        for (const op of pendentes) {
          const [a, b, c, d, e, f, bi] = op;
          const cmd = `fill ${origem.x + a} ${origem.y + b} ${origem.z + c} ${origem.x + d} ${origem.y + e} ${origem.z + f} ${BLOCOS[bi].split(" ")[0]}`;
          try {
            dim().runCommand(cmd);
          } catch (err) {
            falhas.push(op);
          }
          yield;
        }
      })()
    );
  }
  // paredes invisíveis (barreira) em volta, para ninguém cair da borda
  const y1 = origem.y + 1;
  const y2 = origem.y + 7;
  comando(`fill ${origem.x + x1 - 1} ${y1} ${origem.z + z1 - 1} ${origem.x + x2 + 1} ${y2} ${origem.z + z1 - 1} barrier`);
  comando(`fill ${origem.x + x1 - 1} ${y1} ${origem.z + z2 + 1} ${origem.x + x2 + 1} ${y2} ${origem.z + z2 + 1} barrier`);
  comando(`fill ${origem.x + x1 - 1} ${y1} ${origem.z + z1 - 1} ${origem.x + x1 - 1} ${y2} ${origem.z + z2 + 1} barrier`);
  comando(`fill ${origem.x + x2 + 1} ${y1} ${origem.z + z1 - 1} ${origem.x + x2 + 1} ${y2} ${origem.z + z2 + 1} barrier`);
  return falhas.length === 0;
}

export function metaDe(nome) {
  return OBRAS[nome].meta;
}

/** Abre um buraco na parede de barreira (usado para o trilho sair da cidade e entrar no quartel). */
export function abrirBarreira(x, y, z1, z2) {
  comando(`fill ${x} ${y} ${z1} ${x} ${y + 6} ${z2} air`);
}
