// Custom NPCs (Bedrock) - runtime
// Recreates the Custom NPCs editor (NPC Wand), roles, dialogs, trades, transport, followers,
// cloner, soulstones and the schematic builder with Script API forms.
import { world, system, ItemStack, EquipmentSlot, StructureRotation } from "@minecraft/server";
import { ActionFormData, ModalFormData, MessageFormData } from "@minecraft/server-ui";
import { SKINS, CATEGORIES, VOICES, SCHEMATICS, MARKOV, SOLDIER_NAMES } from "./data.js";

const NPC = "customnpcs:npc";
const WAND = "customnpcs:npcwand";
const CLONER = "customnpcs:npcmobcloner";
const STONE_EMPTY = "customnpcs:npcsoulstoneempty";
const STONE_FULL = "customnpcs:npcsoulstonefilled";
const BUILDER = "customnpcs:npcbuilder";
const TELEPORTER = "customnpcs:npcteleporter";

const HP = [["hp_20", "20 ❤"], ["hp_50", "50 ❤"], ["hp_100", "100 ❤"], ["hp_250", "250 ❤"], ["hp_1000", "1000 ❤"]];
const DMG = [["dmg_2", "2 (fraco)"], ["dmg_5", "5 (normal)"], ["dmg_10", "10 (forte)"], ["dmg_20", "20 (chefe)"]];
const SPD = [["spd_none", "Parado (estátua)"], ["spd_slow", "Devagar"], ["spd_normal", "Normal"], ["spd_fast", "Rápido"]];
const MOV = [["mov_stand", "Fica parado no lugar"], ["mov_wander", "Anda pela área"], ["mov_follow", "Segue o dono"]];
const FAC = [["fac_friendly", "Amigável (guarda: ataca monstros)"], ["fac_neutral", "Neutro (só revida)"], ["fac_passive", "Pacífico (foge)"],
  ["fac_hostile", "Hostil (ataca jogadores)"], ["fac_team_1", "Time 1 (vermelho)"], ["fac_team_2", "Time 2 (azul)"],
  ["fac_team_3", "Time 3 (verde)"], ["fac_team_4", "Time 4 (amarelo)"]];
const CMB = [["cmb_none", "Não ataca"], ["cmb_melee", "Corpo a corpo"], ["cmb_arrow", "Arco e flecha"], ["cmb_bullet", "Arma de fogo"],
  ["cmb_heavy", "Arma pesada"], ["cmb_fireball", "Magia (bola de fogo)"], ["cmb_snowball", "Bolas de neve"]];
const ROLES = [["none", "Nenhuma"], ["follower", "Seguidor / mercenário"], ["trader", "Comerciante"], ["transporter", "Transportador"]];
const VOICE_KEYS = ["", ...Object.keys(VOICES)];
const VOICE_LABELS = ["Sem voz", ...Object.keys(VOICES).map((k) => k.replace("male", "homem").replace("female", "mulher").replace("girl", "garota")
  .replace("heroic", "heroico").replace("evil", "malvado").replace("villager", "aldeão"))];

const DEFAULT = () => ({
  name: "NPC", skin: 0, size: 100, showName: true, hp: "hp_20", dmg: "dmg_5", spd: "spd_normal", mov: "mov_stand",
  fac: "fac_friendly", cmb: "cmb_none", invul: false, voice: "", role: "none",
  dialog: { text: "", options: [] }, trades: [], dests: [], hire: { item: "minecraft:emerald", count: 5 }, owner: "", equip: {},
});

// ---------------------------------------------------------------- helpers
const safe = (fn) => { try { return fn(); } catch (e) { return undefined; } };
const idx = (list, key) => Math.max(0, list.findIndex((x) => x[0] === key));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
function wpick(list) {
  let t = 0;
  for (const [, w] of list) t += w;
  let r = Math.random() * t;
  for (const [n, w] of list) { r -= w; if (r <= 0) return n; }
  return list.length ? list[list.length - 1][0] : "";
}
function catOf(skin) {
  for (let i = 0; i < CATEGORIES.length; i++) {
    const c = CATEGORIES[i];
    if (skin >= c.first && skin < c.first + c.count) return i;
  }
  return 0;
}
function canEdit(p) {
  return safe(() => String(p.getGameMode()).toLowerCase() === "creative") || safe(() => p.hasTag("npc_editor")) || false;
}
function tell(p, msg) { safe(() => p.sendMessage(msg)); }

function getCfg(npc) {
  const raw = safe(() => npc.getDynamicProperty("cfg"));
  if (typeof raw === "string") {
    const c = safe(() => JSON.parse(raw));
    if (c) return Object.assign(DEFAULT(), c);
  }
  return null;
}
function saveCfg(npc, cfg) { safe(() => npc.setDynamicProperty("cfg", JSON.stringify(cfg))); }

function apply(npc, cfg) {
  saveCfg(npc, cfg);
  const ev = (g) => safe(() => npc.triggerEvent(`customnpcs:${g}`));
  ev(cfg.hp); ev(cfg.dmg); ev(cfg.spd); ev(cfg.fac); ev(cfg.cmb);
  ev(cfg.mov === "mov_follow" && !cfg.owner ? "mov_stand" : cfg.mov);
  ev(cfg.invul ? "invulnerable" : "vulnerable");
  ev(cfg.showName ? "name_shown" : "name_hidden");
  safe(() => npc.setProperty("customnpcs:skin", Math.min(SKINS.length - 1, Math.max(0, cfg.skin | 0))));
  safe(() => npc.setProperty("customnpcs:size", Math.min(400, Math.max(25, cfg.size | 0))));
  safe(() => npc.setProperty("customnpcs:ranged", !["cmb_none", "cmb_melee"].includes(cfg.cmb)));
  safe(() => { npc.nameTag = cfg.name || ""; });
  const slots = { mainhand: "slot.weapon.mainhand", offhand: "slot.weapon.offhand", head: "slot.armor.head",
    chest: "slot.armor.chest", legs: "slot.armor.legs", feet: "slot.armor.feet" };
  for (const [k, slot] of Object.entries(slots)) {
    const id = cfg.equip[k];
    safe(() => npc.runCommand(id ? `replaceitem entity @s ${slot} 0 ${id}` : `replaceitem entity @s ${slot} 0 air`));
  }
}

function randomName(listId, female) {
  if (MARKOV[listId]) return markov(listId);
  const s = SOLDIER_NAMES[listId];
  if (!s) return "NPC";
  if (s.fixed) return pick(s.fixed);
  if (s.patterns) return pick(s.patterns).replace(/#/g, () => String(Math.floor(Math.random() * 10)));
  const g = wpick(s.groups.map((x, i) => [i, x.w || 1]));
  const grp = s.groups[g];
  let given = female && grp.f.length ? wpick(grp.f) : grp.m.length ? wpick(grp.m) : wpick(grp.f);
  const surList = female && grp.fs ? grp.fs : grp.s;
  const sur = surList && surList.length ? wpick(surList) : "";
  if (!sur) return given;
  return grp.sf ? `${sur} ${given}` : `${given} ${sur}`;
}

const markovCache = {};
function markov(listId) {
  const names = MARKOV[listId];
  if (!names || !names.length) return "NPC";
  let m = markovCache[listId];
  if (!m) {
    m = {};
    for (const n of names) {
      const w = `^^${n.toLowerCase()}$`;
      for (let i = 2; i < w.length; i++) (m[w.slice(i - 2, i)] = m[w.slice(i - 2, i)] || []).push(w[i]);
    }
    markovCache[listId] = m;
  }
  for (let tries = 0; tries < 20; tries++) {
    let out = "^^";
    while (out.length < 16) {
      const next = m[out.slice(-2)];
      if (!next) break;
      const c = pick(next);
      if (c === "$") break;
      out += c;
    }
    const name = out.slice(2);
    if (name.length >= 3 && name.length <= 13) return name[0].toUpperCase() + name.slice(1);
  }
  return pick(names);
}

function playVoice(npc, kind) {
  const cfg = getCfg(npc);
  if (!cfg || !cfg.voice || !VOICES[cfg.voice]) return;
  const list = VOICES[cfg.voice][kind];
  if (!list || !list.length) return;
  safe(() => npc.dimension.playSound(pick(list), npc.location, { volume: 1 }));
}

function spawnNpc(dim, loc, cfg, player) {
  const npc = safe(() => dim.spawnEntity(NPC, loc));
  if (!npc) return undefined;
  system.run(() => {
    if (cfg.owner && player) safe(() => npc.getComponent("minecraft:tameable").tame(player));
    apply(npc, cfg);
  });
  return npc;
}

function viewLocation(player) {
  const hit = safe(() => player.getBlockFromViewDirection({ maxDistance: 10 }));
  if (hit && hit.block) return { x: hit.block.x + 0.5, y: hit.block.y + 1, z: hit.block.z + 0.5 };
  const d = player.getViewDirection();
  const l = player.location;
  return { x: l.x + d.x * 2, y: l.y, z: l.z + d.z * 2 };
}

function countItem(player, id) {
  const c = player.getComponent("minecraft:inventory").container;
  let n = 0;
  for (let i = 0; i < c.size; i++) { const it = c.getItem(i); if (it && it.typeId === id) n += it.amount; }
  return n;
}
function takeItem(player, id, count) {
  if (countItem(player, id) < count) return false;
  const c = player.getComponent("minecraft:inventory").container;
  for (let i = 0; i < c.size && count > 0; i++) {
    const it = c.getItem(i);
    if (!it || it.typeId !== id) continue;
    const take = Math.min(count, it.amount);
    count -= take;
    if (it.amount > take) { it.amount -= take; c.setItem(i, it); } else c.setItem(i, undefined);
  }
  return true;
}
function giveItem(player, id, count) {
  const c = player.getComponent("minecraft:inventory").container;
  const st = safe(() => new ItemStack(id, Math.max(1, Math.min(64, count))));
  if (!st) return false;
  const left = c.addItem(st);
  if (left) safe(() => player.dimension.spawnItem(left, player.location));
  return true;
}
const niceId = (id) => id.replace("minecraft:", "").replace(/_/g, " ");

// ---------------------------------------------------------------- editor
async function editor(player, npc) {
  let cfg = getCfg(npc) || DEFAULT();
  const f = new ActionFormData().title(`Editar: ${cfg.name || "NPC"}`).body("Custom NPCs – escolha o que editar")
    .button("Aparência (nome, skin, tamanho)").button("Atributos (vida, dano, velocidade)")
    .button("Comportamento (movimento, facção, ataque, voz)").button("Função (seguidor, comerciante, transporte)")
    .button("Diálogo").button("Equipamento").button("Gerar nome aleatório")
    .button("Salvar como modelo (clonador)").button("§cRemover NPC");
  const r = await f.show(player);
  if (r.canceled || !npc.isValid) return;
  switch (r.selection) {
    case 0: return appearance(player, npc, cfg);
    case 1: return stats(player, npc, cfg);
    case 2: return behaviour(player, npc, cfg);
    case 3: return roleEditor(player, npc, cfg);
    case 4: return dialogEditor(player, npc, cfg);
    case 5: return equipEditor(player, npc, cfg);
    case 6: return nameMenu(player, npc, cfg);
    case 7: return savePreset(player, npc, cfg);
    case 8: {
      const c = await new MessageFormData().title("Remover NPC").body(`Remover "${cfg.name}"?`).button1("Cancelar").button2("Remover").show(player);
      if (c.selection === 1 && npc.isValid) npc.remove();
    }
  }
}

async function appearance(player, npc, cfg) {
  const cf = new ActionFormData().title("Tipo de skin").body("Escolha a categoria");
  for (const c of CATEGORIES) cf.button(`${c.label} (${c.count})`);
  const cr = await cf.show(player);
  if (cr.canceled || !npc.isValid) return;
  const cat = CATEGORIES[cr.selection];
  const sameCat = catOf(cfg.skin) === cr.selection;
  const labels = [];
  for (let i = 0; i < cat.count; i++) labels.push(SKINS[cat.first + i][0]);
  const m = new ModalFormData().title(cat.label)
    .textField("Nome", "Nome do NPC", { defaultValue: cfg.name })
    .dropdown("Skin", labels, { defaultValueIndex: sameCat ? cfg.skin - cat.first : 0 })
    .slider("Tamanho (%)", 25, 400, { valueStep: 5, defaultValue: sameCat ? cfg.size : cat.size })
    .toggle("Mostrar nome", { defaultValue: cfg.showName });
  const r = await m.show(player);
  if (r.canceled || !npc.isValid) return;
  const [name, sk, size, show] = r.formValues;
  cfg.name = String(name).slice(0, 48); cfg.skin = cat.first + Number(sk); cfg.size = Number(size); cfg.showName = !!show;
  apply(npc, cfg);
}

async function stats(player, npc, cfg) {
  const r = await new ModalFormData().title("Atributos")
    .dropdown("Vida", HP.map((x) => x[1]), { defaultValueIndex: idx(HP, cfg.hp) })
    .dropdown("Dano corpo a corpo", DMG.map((x) => x[1]), { defaultValueIndex: idx(DMG, cfg.dmg) })
    .dropdown("Velocidade", SPD.map((x) => x[1]), { defaultValueIndex: idx(SPD, cfg.spd) })
    .toggle("Invencível", { defaultValue: cfg.invul }).show(player);
  if (r.canceled || !npc.isValid) return;
  const [h, d, s, inv] = r.formValues;
  cfg.hp = HP[h][0]; cfg.dmg = DMG[d][0]; cfg.spd = SPD[s][0]; cfg.invul = !!inv;
  apply(npc, cfg);
}

async function behaviour(player, npc, cfg) {
  const r = await new ModalFormData().title("Comportamento")
    .dropdown("Movimento", MOV.map((x) => x[1]), { defaultValueIndex: idx(MOV, cfg.mov) })
    .dropdown("Facção", FAC.map((x) => x[1]), { defaultValueIndex: idx(FAC, cfg.fac) })
    .dropdown("Ataque", CMB.map((x) => x[1]), { defaultValueIndex: idx(CMB, cfg.cmb) })
    .dropdown("Voz", VOICE_LABELS, { defaultValueIndex: Math.max(0, VOICE_KEYS.indexOf(cfg.voice)) }).show(player);
  if (r.canceled || !npc.isValid) return;
  const [mv, fc, cb, vc] = r.formValues;
  cfg.mov = MOV[mv][0]; cfg.fac = FAC[fc][0]; cfg.cmb = CMB[cb][0]; cfg.voice = VOICE_KEYS[vc];
  if (cfg.mov === "mov_follow" && !cfg.owner) {
    cfg.owner = player.id;
    safe(() => npc.getComponent("minecraft:tameable").tame(player));
    tell(player, `§a${cfg.name} agora segue você.`);
  }
  apply(npc, cfg);
}

async function roleEditor(player, npc, cfg) {
  const r = await new ModalFormData().title("Função")
    .dropdown("Função", ROLES.map((x) => x[1]), { defaultValueIndex: idx(ROLES, cfg.role) }).show(player);
  if (r.canceled || !npc.isValid) return;
  cfg.role = ROLES[r.formValues[0]][0];
  apply(npc, cfg);
  if (cfg.role === "follower") {
    const h = await new ModalFormData().title("Seguidor: preço para contratar")
      .textField("Item (id)", "minecraft:emerald", { defaultValue: cfg.hire.item })
      .slider("Quantidade", 0, 64, { valueStep: 1, defaultValue: cfg.hire.count }).show(player);
    if (!h.canceled) { cfg.hire = { item: String(h.formValues[0]) || "minecraft:emerald", count: Number(h.formValues[1]) }; apply(npc, cfg); }
  } else if (cfg.role === "trader") return tradeEditor(player, npc, cfg);
  else if (cfg.role === "transporter") return destEditor(player, npc, cfg);
}

async function tradeEditor(player, npc, cfg) {
  const f = new ActionFormData().title("Trocas do comerciante")
    .body("Toque numa troca para apagar.\n'Da hotbar': slot 1 = preço, slot 2 = produto (com as quantidades).")
    .button("+ Adicionar da hotbar").button("+ Adicionar digitando");
  for (const t of cfg.trades) f.button(`§c✕ §r${t.cc}x ${niceId(t.c)} → ${t.rc}x ${niceId(t.r)}`);
  const r = await f.show(player);
  if (r.canceled || !npc.isValid) return;
  if (r.selection === 0) {
    const c = player.getComponent("minecraft:inventory").container;
    const a = c.getItem(0), b = c.getItem(1);
    if (!a || !b) { tell(player, "§cColoque o preço no slot 1 e o produto no slot 2 da hotbar."); return tradeEditor(player, npc, cfg); }
    cfg.trades.push({ c: a.typeId, cc: a.amount, r: b.typeId, rc: b.amount });
  } else if (r.selection === 1) {
    const m = await new ModalFormData().title("Nova troca")
      .textField("Preço (id do item)", "minecraft:emerald", { defaultValue: "minecraft:emerald" })
      .slider("Quantidade do preço", 1, 64, { valueStep: 1, defaultValue: 1 })
      .textField("Produto (id do item)", "minecraft:bread", { defaultValue: "minecraft:bread" })
      .slider("Quantidade do produto", 1, 64, { valueStep: 1, defaultValue: 1 }).show(player);
    if (m.canceled) return tradeEditor(player, npc, cfg);
    const [ci, cc, ri, rc] = m.formValues;
    cfg.trades.push({ c: String(ci), cc: Number(cc), r: String(ri), rc: Number(rc) });
  } else cfg.trades.splice(r.selection - 2, 1);
  cfg.trades = cfg.trades.slice(0, 20);
  apply(npc, cfg);
  return tradeEditor(player, npc, cfg);
}

async function destEditor(player, npc, cfg) {
  const f = new ActionFormData().title("Destinos do transportador").body("Toque num destino para apagar.").button("+ Adicionar minha posição atual");
  for (const d of cfg.dests) f.button(`§c✕ §r${d.n} (${d.x}, ${d.y}, ${d.z})`);
  const r = await f.show(player);
  if (r.canceled || !npc.isValid) return;
  if (r.selection === 0) {
    const m = await new ModalFormData().title("Novo destino").textField("Nome do destino", "Vila", { defaultValue: "Destino " + (cfg.dests.length + 1) }).show(player);
    if (m.canceled) return destEditor(player, npc, cfg);
    const l = player.location;
    cfg.dests.push({ n: String(m.formValues[0]).slice(0, 32), x: Math.floor(l.x), y: Math.floor(l.y), z: Math.floor(l.z), d: player.dimension.id });
  } else cfg.dests.splice(r.selection - 1, 1);
  cfg.dests = cfg.dests.slice(0, 20);
  apply(npc, cfg);
  return destEditor(player, npc, cfg);
}

async function dialogEditor(player, npc, cfg) {
  const o = cfg.dialog.options;
  const m = new ModalFormData().title("Diálogo")
    .textField("Fala do NPC (use \\n para quebrar linha)", "Olá, viajante!", { defaultValue: cfg.dialog.text });
  for (let i = 0; i < 3; i++) {
    m.textField(`Opção ${i + 1}: texto do botão`, "(vazio = sem opção)", { defaultValue: o[i]?.l || "" });
    m.textField(`Opção ${i + 1}: resposta do NPC`, "", { defaultValue: o[i]?.r || "" });
    m.textField(`Opção ${i + 1}: comando (opcional, ex: give @p bread 1)`, "", { defaultValue: o[i]?.c || "" });
  }
  const r = await m.show(player);
  if (r.canceled || !npc.isValid) return;
  const v = r.formValues.map((x) => String(x ?? ""));
  cfg.dialog = { text: v[0], options: [] };
  for (let i = 0; i < 3; i++) {
    const [l, rep, c] = v.slice(1 + i * 3, 4 + i * 3);
    if (l.trim()) cfg.dialog.options.push({ l, r: rep, c: c.replace(/^\//, "") });
  }
  apply(npc, cfg);
}

async function equipEditor(player, npc, cfg) {
  const r = await new ActionFormData().title("Equipamento")
    .body("O NPC copia o que você está segurando e vestindo (mão, mão secundária e armadura).")
    .button("Copiar meus itens para o NPC").button("Tirar tudo do NPC").show(player);
  if (r.canceled || !npc.isValid) return;
  if (r.selection === 0) {
    const eq = player.getComponent("minecraft:equippable");
    const map = { mainhand: EquipmentSlot.Mainhand, offhand: EquipmentSlot.Offhand, head: EquipmentSlot.Head,
      chest: EquipmentSlot.Chest, legs: EquipmentSlot.Legs, feet: EquipmentSlot.Feet };
    cfg.equip = {};
    for (const [k, s] of Object.entries(map)) {
      const it = safe(() => eq.getEquipment(s));
      if (it) cfg.equip[k] = it.typeId;
    }
  } else cfg.equip = {};
  apply(npc, cfg);
}

async function nameMenu(player, npc, cfg) {
  const ids = [...Object.keys(SOLDIER_NAMES), ...Object.keys(MARKOV)];
  const f = new ActionFormData().title("Gerar nome").body("Soldados (Wolff) e geradores clássicos (Custom NPCs)");
  for (const id of ids) f.button(SOLDIER_NAMES[id] ? `⚔ ${SOLDIER_NAMES[id].label}` : `✎ ${id.replace(/_/g, " ")}`);
  const r = await f.show(player);
  if (r.canceled || !npc.isValid) return;
  const female = !!CATEGORIES[catOf(cfg.skin)]?.female;
  cfg.name = randomName(ids[r.selection], female);
  apply(npc, cfg);
  tell(player, `§aNovo nome: §f${cfg.name}`);
}

// ---------------------------------------------------------------- presets (cloner)
function presetIndex() { return safe(() => JSON.parse(world.getDynamicProperty("customnpcs:presets") || "[]")) || []; }
function setPresetIndex(list) { world.setDynamicProperty("customnpcs:presets", JSON.stringify(list.slice(0, 200))); }
async function savePreset(player, npc, cfg) {
  const r = await new ModalFormData().title("Salvar modelo").textField("Nome do modelo", "Soldado", { defaultValue: cfg.name }).show(player);
  if (r.canceled) return;
  const name = String(r.formValues[0]).slice(0, 32) || "NPC";
  const c = Object.assign({}, cfg, { owner: "" });
  world.setDynamicProperty(`customnpcs:preset:${name}`, JSON.stringify(c));
  const list = presetIndex().filter((x) => x !== name);
  list.push(name);
  setPresetIndex(list);
  tell(player, `§aModelo "${name}" salvo. Use o Clonador para gerar cópias.`);
}
async function presetMenu(player) {
  const list = presetIndex();
  if (!list.length) { tell(player, "§eNenhum modelo salvo. Clique num NPC com o Clonador para salvar."); return; }
  const f = new ActionFormData().title("Clonador").body("Escolha o modelo para gerar");
  for (const n of list) f.button(n);
  f.button("§cApagar um modelo…");
  const r = await f.show(player);
  if (r.canceled) return;
  if (r.selection === list.length) {
    const d = new ActionFormData().title("Apagar modelo");
    for (const n of list) d.button(n);
    const dr = await d.show(player);
    if (dr.canceled) return;
    world.setDynamicProperty(`customnpcs:preset:${list[dr.selection]}`, undefined);
    list.splice(dr.selection, 1);
    setPresetIndex(list);
    return;
  }
  const raw = world.getDynamicProperty(`customnpcs:preset:${list[r.selection]}`);
  const cfg = Object.assign(DEFAULT(), safe(() => JSON.parse(raw)) || {});
  spawnNpc(player.dimension, viewLocation(player), cfg);
}

// ---------------------------------------------------------------- talking to NPCs
async function talk(player, npc) {
  const cfg = getCfg(npc);
  if (!cfg) return;
  playVoice(npc, "talk");
  const btns = [];
  const f = new ActionFormData().title(cfg.name || "NPC").body((cfg.dialog.text || "...").replace(/\\n/g, "\n"));
  for (const o of cfg.dialog.options) { f.button(o.l); btns.push(["opt", o]); }
  if (cfg.role === "trader" && cfg.trades.length) { f.button("💰 Negociar"); btns.push(["trade"]); }
  if (cfg.role === "transporter" && cfg.dests.length) { f.button("🧭 Viajar"); btns.push(["travel"]); }
  if (cfg.role === "follower") {
    if (!cfg.owner) {
      f.button(cfg.hire.count > 0 ? `🤝 Contratar (${cfg.hire.count}x ${niceId(cfg.hire.item)})` : "🤝 Chamar para o grupo");
      btns.push(["hire"]);
    } else if (cfg.owner === player.id) {
      f.button("Me siga"); btns.push(["follow"]);
      f.button("Espere aqui"); btns.push(["wait"]);
      f.button("Dispensar"); btns.push(["dismiss"]);
    }
  }
  f.button("Tchau"); btns.push(["bye"]);
  const r = await f.show(player);
  if (r.canceled || !npc.isValid) return;
  const [kind, o] = btns[r.selection];
  if (kind === "opt") {
    if (o.c) safe(() => npc.runCommand(o.c));
    if (o.r) {
      await new ActionFormData().title(cfg.name).body(o.r.replace(/\\n/g, "\n")).button("Ok").show(player);
    }
  } else if (kind === "trade") return tradeMenu(player, npc, cfg);
  else if (kind === "travel") return travelMenu(player, npc, cfg);
  else if (kind === "hire") {
    if (cfg.hire.count > 0 && !takeItem(player, cfg.hire.item, cfg.hire.count)) {
      tell(player, `§c${cfg.name}: Preciso de ${cfg.hire.count}x ${niceId(cfg.hire.item)}.`); return;
    }
    cfg.owner = player.id; cfg.mov = "mov_follow";
    safe(() => npc.getComponent("minecraft:tameable").tame(player));
    apply(npc, cfg);
    tell(player, `§a${cfg.name} agora trabalha para você.`);
  } else if (kind === "follow") { cfg.mov = "mov_follow"; apply(npc, cfg); }
  else if (kind === "wait") { cfg.mov = "mov_stand"; apply(npc, cfg); }
  else if (kind === "dismiss") { cfg.owner = ""; cfg.mov = "mov_wander"; apply(npc, cfg); tell(player, `§e${cfg.name} foi dispensado.`); }
}

async function tradeMenu(player, npc, cfg) {
  const f = new ActionFormData().title(`${cfg.name}: loja`).body("Toque para comprar");
  for (const t of cfg.trades) f.button(`${t.rc}x ${niceId(t.r)}\n§8por ${t.cc}x ${niceId(t.c)}`);
  const r = await f.show(player);
  if (r.canceled || !npc.isValid) return;
  const t = cfg.trades[r.selection];
  if (!takeItem(player, t.c, t.cc)) { tell(player, `§cVocê precisa de ${t.cc}x ${niceId(t.c)}.`); return; }
  giveItem(player, t.r, t.rc);
  safe(() => player.dimension.playSound("random.orb", player.location));
  return tradeMenu(player, npc, cfg);
}

async function travelMenu(player, npc, cfg) {
  const f = new ActionFormData().title(`${cfg.name}: viagens`);
  for (const d of cfg.dests) f.button(d.n);
  const r = await f.show(player);
  if (r.canceled) return;
  const d = cfg.dests[r.selection];
  safe(() => player.teleport({ x: d.x + 0.5, y: d.y, z: d.z + 0.5 }, { dimension: world.getDimension(d.d || "overworld") }));
}

// ---------------------------------------------------------------- builder & teleporter
async function builderMenu(player) {
  const f = new ActionFormData().title("Construtor").body("Escolha uma construção do Custom NPCs");
  for (const s of SCHEMATICS) f.button(`${s.label}\n§8${s.size[0]}x${s.size[1]}x${s.size[2]}`);
  const r = await f.show(player);
  if (r.canceled) return;
  const s = SCHEMATICS[r.selection];
  const rot = await new ModalFormData().title(s.label)
    .dropdown("Rotação", ["0°", "90°", "180°", "270°"], { defaultValueIndex: 0 })
    .toggle("Confirmo: vai substituir os blocos no local", { defaultValue: false }).show(player);
  if (rot.canceled || !rot.formValues[1]) return;
  const R = [StructureRotation.None, StructureRotation.Rotate90, StructureRotation.Rotate180, StructureRotation.Rotate270][rot.formValues[0]];
  const base = viewLocation(player);
  const loc = { x: Math.floor(base.x), y: Math.floor(base.y), z: Math.floor(base.z) };
  const ok = safe(() => { world.structureManager.place(s.id, player.dimension, loc, { rotation: R }); return true; });
  if (!ok) safe(() => player.dimension.runCommand(`structure load ${s.id} ${loc.x} ${loc.y} ${loc.z} ${["0_degrees", "90_degrees", "180_degrees", "270_degrees"][rot.formValues[0]]}`));
  tell(player, `§aConstruído: ${s.label}`);
}

async function teleporterMenu(player) {
  const key = "customnpcs:waypoints";
  const list = safe(() => JSON.parse(player.getDynamicProperty(key) || "[]")) || [];
  const f = new ActionFormData().title("Teleportador").button("+ Salvar posição atual");
  for (const w of list) f.button(w.n);
  if (list.length) f.button("§cApagar um ponto…");
  const r = await f.show(player);
  if (r.canceled) return;
  if (r.selection === 0) {
    const m = await new ModalFormData().title("Novo ponto").textField("Nome", "Casa", { defaultValue: "Ponto " + (list.length + 1) }).show(player);
    if (m.canceled) return;
    const l = player.location;
    list.push({ n: String(m.formValues[0]).slice(0, 32), x: l.x, y: l.y, z: l.z, d: player.dimension.id });
  } else if (r.selection === list.length + 1) {
    const d = new ActionFormData().title("Apagar ponto");
    for (const w of list) d.button(w.n);
    const dr = await d.show(player);
    if (dr.canceled) return;
    list.splice(dr.selection, 1);
  } else {
    const w = list[r.selection - 1];
    safe(() => player.teleport({ x: w.x, y: w.y, z: w.z }, { dimension: world.getDimension(w.d) }));
    return;
  }
  player.setDynamicProperty(key, JSON.stringify(list.slice(0, 30)));
}

// ---------------------------------------------------------------- events
const lastEntityUse = new Map();

world.beforeEvents.playerInteractWithEntity.subscribe((ev) => {
  const npc = ev.target, player = ev.player;
  if (npc.typeId !== NPC) return;
  const item = ev.itemStack?.typeId;
  lastEntityUse.set(player.id, system.currentTick);
  if (item === WAND || item === CLONER || item === STONE_EMPTY) {
    ev.cancel = true;
    system.run(() => {
      if (item === WAND) {
        if (!canEdit(player)) return tell(player, "§cSó no modo criativo (ou com a tag npc_editor) dá para editar NPCs.");
        editor(player, npc);
      } else if (item === CLONER) {
        if (!canEdit(player)) return tell(player, "§cSó no modo criativo (ou com a tag npc_editor).");
        savePreset(player, npc, getCfg(npc) || DEFAULT());
      } else captureSoul(player, npc);
    });
    return;
  }
  const cfg = getCfg(npc);
  if (cfg && (cfg.dialog.text || cfg.dialog.options.length || cfg.role !== "none")) {
    ev.cancel = true;
    system.run(() => talk(player, npc));
  } else if (cfg && cfg.voice) system.run(() => playVoice(npc, "talk"));
});

function captureSoul(player, npc) {
  const cfg = getCfg(npc) || DEFAULT();
  if (!canEdit(player) && cfg.owner !== player.id) return tell(player, "§cSó dá para guardar NPCs que trabalham para você.");
  if (!canEdit(player) && !takeItem(player, STONE_EMPTY, 1)) return;
  const st = new ItemStack(STONE_FULL, 1);
  safe(() => st.setDynamicProperty("cfg", JSON.stringify(cfg)));
  st.setLore([`§7${cfg.name}`]);
  giveItem2(player, st);
  npc.remove();
  safe(() => player.dimension.playSound("mob.endermen.portal", player.location));
}
function giveItem2(player, st) {
  const left = player.getComponent("minecraft:inventory").container.addItem(st);
  if (left) player.dimension.spawnItem(left, player.location);
}

world.afterEvents.itemUse.subscribe((ev) => {
  const player = ev.source, item = ev.itemStack;
  if (!item) return;
  const t = lastEntityUse.get(player.id);
  if (t !== undefined && system.currentTick - t < 3) return;
  switch (item.typeId) {
    case WAND: {
      if (!canEdit(player)) return tell(player, "§cSó no modo criativo (ou com a tag npc_editor).");
      const cfg = DEFAULT();
      const human = CATEGORIES.filter((c) => /Humano/.test(c.label));
      const c = pick(human.length ? human : CATEGORIES);
      cfg.skin = c.first + Math.floor(Math.random() * c.count);
      cfg.size = c.size;
      cfg.name = randomName("customnpcs_classic", c.female);
      spawnNpc(player.dimension, viewLocation(player), cfg);
      return;
    }
    case CLONER:
      if (!canEdit(player)) return tell(player, "§cSó no modo criativo (ou com a tag npc_editor).");
      return void presetMenu(player);
    case STONE_FULL: {
      const raw = safe(() => item.getDynamicProperty("cfg"));
      const cfg = Object.assign(DEFAULT(), safe(() => JSON.parse(raw)) || {});
      const npc = spawnNpc(player.dimension, viewLocation(player), cfg, player);
      if (npc) {
        const c = player.getComponent("minecraft:inventory").container;
        c.setItem(player.selectedSlotIndex, canEdit(player) ? undefined : new ItemStack(STONE_EMPTY, 1));
      }
      return;
    }
    case BUILDER:
      if (!canEdit(player)) return tell(player, "§cSó no modo criativo (ou com a tag npc_editor).");
      return void builderMenu(player);
    case TELEPORTER:
      return void teleporterMenu(player);
  }
});

// spawn egg / summon: give fresh NPCs a look and a name
world.afterEvents.entitySpawn.subscribe((ev) => {
  const e = ev.entity;
  if (safe(() => e.typeId) === "customnpcs:bullet" || safe(() => e.typeId) === "customnpcs:heavy_bullet") {
    safe(() => e.dimension.playSound("customnpcs.gun.pistol.shot", e.location, { volume: 0.8 }));
    return;
  }
  if (safe(() => e.typeId) !== NPC) return;
  system.runTimeout(() => {
    if (!e.isValid || getCfg(e)) return;
    const cfg = DEFAULT();
    const human = CATEGORIES.filter((c) => /Humano/.test(c.label));
    const c = pick(human.length ? human : CATEGORIES);
    cfg.skin = c.first + Math.floor(Math.random() * c.count);
    cfg.size = c.size;
    cfg.name = randomName("customnpcs_classic", c.female);
    apply(e, cfg);
  }, 2);
});

// voices
const voiceCd = new Map();
function voiceThrottle(id, ticks) {
  const t = voiceCd.get(id);
  if (t !== undefined && system.currentTick - t < ticks) return true;
  voiceCd.set(id, system.currentTick);
  if (voiceCd.size > 500) voiceCd.clear();
  return false;
}
world.afterEvents.entityHurt.subscribe((ev) => {
  if (!voiceThrottle(ev.hurtEntity.id, 20)) playVoice(ev.hurtEntity, "hurt");
}, { entityTypes: [NPC] });
world.afterEvents.entityDie.subscribe((ev) => {
  playVoice(ev.deadEntity, "death");
}, { entityTypes: [NPC] });
world.afterEvents.entityHitEntity.subscribe((ev) => {
  if (!voiceThrottle(ev.damagingEntity.id + "a", 80)) playVoice(ev.damagingEntity, "attack");
}, { entityTypes: [NPC] });
