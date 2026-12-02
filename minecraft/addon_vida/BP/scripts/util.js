import { world, system } from "@minecraft/server";

/** Jogadores em cena de história ou esperando uma área ser construída. */
export const emCena = new Set();

/** Funções registradas pelo main.js (evita importação circular). */
export const ganchos = {};

export const espera = (ticks) => system.waitTicks(Math.max(1, Math.round(ticks)));
export const segundos = (s) => espera(s * 20);

export function dim() {
  return world.getDimension("overworld");
}

export function soma(a, b) {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function escala(v, k) {
  return { x: v.x * k, y: v.y * k, z: v.z * k };
}

export function normalizar(v) {
  const n = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / n, y: v.y / n, z: v.z / n };
}

export function distancia(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/** Converte uma posição relativa [x, y, z] de uma construção em posição do mundo. */
export function rel(origem, p, dx = 0.5, dz = 0.5) {
  return { x: origem.x + p[0] + dx, y: origem.y + p[1], z: origem.z + p[2] + dz };
}

export function seguro(fn, ...args) {
  try {
    return fn(...args);
  } catch (e) {
    return undefined;
  }
}

export function comando(texto) {
  try {
    dim().runCommand(texto);
    return true;
  } catch (e) {
    return false;
  }
}

export function titulo(player, texto, sub = "", tempo = 60) {
  seguro(() =>
    player.onScreenDisplay.setTitle(texto, { subtitle: sub, fadeInDuration: 10, stayDuration: tempo, fadeOutDuration: 15 })
  );
}

export function barra(player, texto) {
  seguro(() => player.onScreenDisplay.setActionBar(texto));
}

export function som(player, id, pitch = 1, volume = 1) {
  seguro(() => player.playSound(id, { pitch, volume }));
}

export function somNoLocal(id, local, pitch = 1, volume = 1) {
  seguro(() => dim().playSound(id, local, { pitch, volume }));
}

export function particula(id, local) {
  seguro(() => dim().spawnParticle(id, local));
}

/** Fala de um personagem: legenda na tela e linha no chat. */
export async function fala(player, quem, texto, ticks = 70) {
  player.sendMessage(`§e${quem}:§f ${texto}`);
  titulo(player, " ", `§e${quem}:§f ${texto}`, ticks);
  som(player, "mob.villager.idle", 0.9 + Math.random() * 0.2, 0.6);
  await espera(ticks + 10);
}

/** Mostra um formulário repetindo enquanto o jogador estiver ocupado (ex.: chat aberto). */
export async function mostrar(player, form) {
  for (let i = 0; i < 40; i++) {
    const r = await form.show(player);
    if (r.canceled && r.cancelationReason === "UserBusy") {
      await espera(10);
      continue;
    }
    return r;
  }
  return { canceled: true };
}

export function prop(player, chave, valor) {
  if (valor === undefined) return player.getDynamicProperty(`vida:${chave}`);
  player.setDynamicProperty(`vida:${chave}`, valor);
}

export function propMundo(chave, valor) {
  if (valor === undefined) return world.getDynamicProperty(`vida:${chave}`);
  world.setDynamicProperty(`vida:${chave}`, valor);
}

export function cameraLivre(player, local, olharPara, tempo = 1.5) {
  seguro(() =>
    player.camera.setCamera("minecraft:free", {
      location: local,
      facingLocation: olharPara,
      easeOptions: { easeTime: tempo, easeType: "InOutSine" },
    })
  );
}

export function cameraNormal(player) {
  seguro(() => player.camera.clear());
}

export function escurecer(player, entrada = 0.6, segurar = 1.0, saida = 0.6) {
  seguro(() =>
    player.camera.fade({
      fadeTime: { fadeInTime: entrada, holdTime: segurar, fadeOutTime: saida },
      fadeColor: { red: 0, green: 0, blue: 0 },
    })
  );
}

export function travar(player, travado) {
  // 2 = movimento, 1 = câmera (InputPermissionCategory)
  seguro(() => player.inputPermissions.setPermissionCategory(2, !travado));
}

export function aleatorio(lista) {
  return lista[Math.floor(Math.random() * lista.length)];
}

export function lerJSON(player, chave, padrao) {
  const v = prop(player, chave);
  if (typeof v !== "string") return padrao;
  try {
    return JSON.parse(v);
  } catch (e) {
    return padrao;
  }
}

export function gravarJSON(player, chave, valor) {
  prop(player, chave, JSON.stringify(valor));
}

export function limitar(v, a = 0, b = 100) {
  return Math.max(a, Math.min(b, v));
}
