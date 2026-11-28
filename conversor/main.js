// CBs WW2 Frontlines - Bedrock port runtime (Script API @minecraft/server 2.x)
// Re-implements the parts of the Java mod that were MCreator "procedures":
// guns, grenades, encounter spawners ("flea" mobs), radios/blocks that call troops,
// landmines, mission messages and structure spawning.
import { world, system } from "@minecraft/server";
import { GUNS, ITEM_ACTIONS, BLOCK_ACTIONS, ENTITY_ACTIONS, PROJ_ACTIONS, MARKERS } from "./data.js";

const MAX_SUMMONS_PER_ACTION = 16;  // safety cap (avoids lag spikes)
const FLEAS_PER_CYCLE = 2;          // encounters processed per second
const cooldowns = new Map();

function now() { return system.currentTick; }

function onCooldown(key, ticks) {
  const t = cooldowns.get(key);
  if (t !== undefined && now() - t < ticks) return true;
  cooldowns.set(key, now());
  if (cooldowns.size > 2000) cooldowns.clear();
  return false;
}

function safe(fn) { try { return fn(); } catch (e) { /* ignore unloaded chunks etc. */ } }

function placeStructure(dim, name, loc) {
  const id = `cbs_ww2:${name}`;
  const pos = { x: Math.floor(loc.x), y: Math.floor(loc.y), z: Math.floor(loc.z) };
  const ok = safe(() => { world.structureManager.place(id, dim, pos); return true; });
  if (!ok) safe(() => dim.runCommand(`structure load ${id} ${pos.x} ${pos.y} ${pos.z}`));
}

function runAction(a, dim, loc, player, source, effTarget) {
  if (!a) return;
  let n = 0;
  for (const [name, off] of a.structures || []) {
    placeStructure(dim, name, { x: loc.x + (off[0] || 0), y: loc.y + (off[1] || 0), z: loc.z + (off[2] || 0) });
  }
  for (const id of a.summons || []) {
    if (n++ >= MAX_SUMMONS_PER_ACTION) break;
    const p = { x: loc.x + (Math.random() * 4 - 2), y: loc.y + 0.2, z: loc.z + (Math.random() * 4 - 2) };
    safe(() => dim.spawnEntity(id, p));
  }
  for (const s of a.sounds || []) safe(() => dim.playSound(s, loc));
  if (a.explode && a.barrage) {
    // artillery strike: several shells around the caller, never on top of them
    for (let i = 0; i < 5; i++) {
      system.runTimeout(() => {
        const ang = Math.random() * Math.PI * 2, r = 10 + Math.random() * 12;
        const p = { x: loc.x + Math.cos(ang) * r, y: loc.y, z: loc.z + Math.sin(ang) * r };
        const top = safe(() => dim.getTopmostBlock({ x: p.x, z: p.z }));
        if (top) p.y = top.y + 1;
        safe(() => dim.createExplosion(p, Math.min(a.explode, 4), { breaksBlocks: true }));
      }, 40 + i * 15);
    }
  } else if (a.explode && a.delay) {
    system.runTimeout(() => safe(() => dim.createExplosion(loc, Math.min(a.explode, 6), { breaksBlocks: true })), a.delay);
  } else if (a.explode) safe(() => dim.createExplosion(loc, Math.min(a.explode, 6), { breaksBlocks: true, source }));
  if (effTarget) {
    for (const [eff, dur, amp] of a.effects || []) safe(() => effTarget.addEffect(eff, Math.max(20, dur), { amplifier: amp, showParticles: false }));
  }
  const targets = player ? [player] : safe(() => dim.getPlayers({ location: loc, maxDistance: 32 })) || [];
  for (const pl of targets) {
    for (const m of a.messages || []) safe(() => pl.sendMessage(m));
  }
  if (player && !effTarget) {
    for (const [eff, dur, amp] of a.effects || []) safe(() => player.addEffect(eff, Math.max(20, dur), { amplifier: amp, showParticles: true }));
    if (a.heal) safe(() => {
      const h = player.getComponent("minecraft:health");
      h.setCurrentValue(Math.min(h.effectiveMax, h.currentValue + 6));
    });
    for (const g of a.gives || []) safe(() => player.runCommand(`give @s ${g} 1`));
  }
}

function isCreative(player) {
  return safe(() => String(player.getGameMode()).toLowerCase() === "creative") || false;
}

// ----------------------------------------------------------------- guns & grenades
function fire(player, gun, item) {
  const dim = player.dimension;
  const head = player.getHeadLocation();
  const dir = player.getViewDirection();
  const spawn = { x: head.x + dir.x * 0.9, y: head.y + dir.y * 0.9 - 0.1, z: head.z + dir.z * 0.9 };
  const proj = safe(() => dim.spawnEntity(gun.projectile, spawn));
  if (!proj) return false;
  const pc = proj.getComponent("minecraft:projectile");
  if (pc) {
    pc.owner = player;
    const spread = gun.grenade ? 0.02 : 0.01;
    pc.shoot({
      x: (dir.x + (Math.random() - 0.5) * spread) * gun.power,
      y: (dir.y + (Math.random() - 0.5) * spread) * gun.power,
      z: (dir.z + (Math.random() - 0.5) * spread) * gun.power,
    });
  } else {
    proj.applyImpulse({ x: dir.x * gun.power, y: dir.y * gun.power, z: dir.z * gun.power });
  }
  if (gun.sound) safe(() => dim.playSound(gun.sound, player.location, { volume: 1.0 }));
  return true;
}

function damageHeldItem(player, item) {
  if (isCreative(player)) return;
  const eq = player.getComponent("minecraft:equippable");
  const inv = player.getComponent("minecraft:inventory");
  const dur = item.getComponent("minecraft:durability");
  if (!dur) return;
  if (dur.damage + 1 >= dur.maxDurability) {
    safe(() => inv.container.setItem(player.selectedSlotIndex, undefined));
    safe(() => player.dimension.playSound("random.break", player.location));
  } else {
    dur.damage += 1;
    safe(() => inv.container.setItem(player.selectedSlotIndex, item));
  }
}

function consumeAmmo(player, ammo) {
  if (!ammo || isCreative(player)) return true;
  const c = player.getComponent("minecraft:inventory").container;
  for (let i = 0; i < c.size; i++) {
    const it = c.getItem(i);
    if (it && it.typeId === ammo) {
      if (it.amount > 1) { it.amount -= 1; c.setItem(i, it); } else c.setItem(i, undefined);
      return true;
    }
  }
  return false;
}

world.afterEvents.itemUse.subscribe((ev) => {
  const player = ev.source;
  const item = ev.itemStack;
  if (!item) return;
  const gun = GUNS[item.typeId];
  if (gun) {
    if (onCooldown(`gun:${player.id}`, gun.cooldown)) return;
    if (!consumeAmmo(player, gun.ammo)) {
      safe(() => player.onScreenDisplay.setActionBar("§cNo ammo!"));
      return;
    }
    if (fire(player, gun, item)) damageHeldItem(player, item);
    return;
  }
  const acts = ITEM_ACTIONS[item.typeId];
  if (acts && acts.use) {
    if (onCooldown(`item:${player.id}:${item.typeId}`, 20)) return;
    runAction(acts.use, player.dimension, player.location, player, player);
    if (acts.use.consume && !isCreative(player)) {
      const c = player.getComponent("minecraft:inventory").container;
      const it = c.getItem(player.selectedSlotIndex);
      if (it) { if (it.amount > 1) { it.amount -= 1; c.setItem(player.selectedSlotIndex, it); } else c.setItem(player.selectedSlotIndex, undefined); }
    }
  }
});

world.afterEvents.itemCompleteUse.subscribe((ev) => {
  const acts = ITEM_ACTIONS[ev.itemStack?.typeId];
  if (acts && acts.eat) runAction(acts.eat, ev.source.dimension, ev.source.location, ev.source, ev.source);
});

// ----------------------------------------------------------------- projectile impacts
function projHit(ev) {
  const id = safe(() => ev.projectile.typeId);
  const a = id && PROJ_ACTIONS[id];
  if (!a) return;
  const shooter = safe(() => ev.source);
  runAction(a.hit, ev.dimension, ev.location, shooter && shooter.typeId === "minecraft:player" ? shooter : undefined, shooter);
}
world.afterEvents.projectileHitBlock.subscribe(projHit);
world.afterEvents.projectileHitEntity.subscribe(projHit);

// ----------------------------------------------------------------- entity procedures
world.afterEvents.entitySpawn.subscribe((ev) => {
  const e = ev.entity;
  const acts = safe(() => ENTITY_ACTIONS[e.typeId]);
  if (!acts || !acts.spawn) return;
  const dim = e.dimension, loc = e.location;
  system.run(() => {
    runAction(acts.spawn, dim, loc, undefined, e, e);
    if (acts.spawn.remove) safe(() => e.remove());
  });
});

world.afterEvents.entityDie.subscribe((ev) => {
  const e = ev.deadEntity;
  const acts = safe(() => ENTITY_ACTIONS[e.typeId]);
  if (!acts || !acts.death) return;
  const killer = ev.damageSource?.damagingEntity;
  runAction(acts.death, e.dimension, e.location, killer && killer.typeId === "minecraft:player" ? killer : undefined, e);
});

world.afterEvents.playerInteractWithEntity.subscribe((ev) => {
  const acts = ENTITY_ACTIONS[ev.target.typeId];
  if (!acts || !acts.interact) return;
  if (onCooldown(`ent:${ev.target.id}`, 60)) return;
  runAction(acts.interact, ev.target.dimension, ev.target.location, ev.player, ev.player);
});

// Encounter spawners ("flea" entities): when a player gets close, build the encounter and disappear.
const FLEA_IDS = Object.keys(ENTITY_ACTIONS).filter((k) => ENTITY_ACTIONS[k].tick);
system.runInterval(() => {
  let processed = 0;
  for (const dimId of ["overworld", "nether", "the_end"]) {
    const dim = safe(() => world.getDimension(dimId));
    if (!dim) continue;
    const fleas = safe(() => dim.getEntities({ families: ["ww2_flea"] })) || [];
    for (const f of fleas) {
      if (processed >= FLEAS_PER_CYCLE) return;
      const a = ENTITY_ACTIONS[f.typeId]?.tick;
      if (!a) continue;
      const loc = f.location;
      const near = safe(() => dim.getPlayers({ location: loc, maxDistance: a.radius || 32 })) || [];
      if (!near.length) continue;
      processed++;
      runAction(a, dim, loc, undefined, f);
      if (a.remove) safe(() => f.remove());
    }
  }
}, 20);

// ----------------------------------------------------------------- custom block components
system.beforeEvents.startup.subscribe((ev) => {
  ev.blockComponentRegistry.registerCustomComponent("cbs_ww2:actions", {
    onPlayerInteract(e) {
      const acts = BLOCK_ACTIONS[e.block.typeId];
      if (!acts || !acts.use || !e.player) return;
      const key = `blk:${e.block.x},${e.block.y},${e.block.z}`;
      if (onCooldown(key, 100)) { safe(() => e.player.onScreenDisplay.setActionBar("§7...")); return; }
      const loc = { x: e.block.x + 0.5, y: e.block.y + 1, z: e.block.z + 0.5 };
      const a = acts.use.explode ? Object.assign({}, acts.use, { barrage: true }) : acts.use;
      runAction(a, e.dimension, loc, e.player, e.player);
      if (acts.use.remove) safe(() => e.block.setType("minecraft:air"));
    },
    onStepOn(e) {
      const acts = BLOCK_ACTIONS[e.block.typeId];
      if (!acts || !acts.step) return;
      if (e.entity && (e.entity.typeId.endsWith("_projectile") || e.entity.typeId === "minecraft:item")) return;
      const key = `step:${e.block.x},${e.block.y},${e.block.z}`;
      if (onCooldown(key, 20)) return;
      const loc = { x: e.block.x + 0.5, y: e.block.y + 0.5, z: e.block.z + 0.5 };
      const pl = e.entity && e.entity.typeId === "minecraft:player" ? e.entity : undefined;
      if (acts.step.explode) safe(() => e.block.setType("minecraft:air"));
      runAction(acts.step, e.dimension, loc, pl, e.entity);
    },
    onPlace(e) {
      const acts = BLOCK_ACTIONS[e.block.typeId];
      if (!acts || !acts.placed) return;
      const loc = { x: e.block.x + 0.5, y: e.block.y + 1, z: e.block.z + 0.5 };
      const a = Object.assign({}, acts.placed, { delay: 80 });
      const blk = e.block, dim = e.dimension;
      system.run(() => runAction(a, dim, loc, undefined, undefined));
      if (acts.placed.explode) system.runTimeout(() => safe(() => blk.setType("minecraft:air")), 79);
    },
  });

  // Invisible marker blocks inside structures: spawn the mob that was saved in the Java structure.
  const spawnMarker = (e) => {
    const id = MARKERS[e.block.typeId];
    if (!id) return;
    const c = { x: e.block.x + 0.5, y: e.block.y, z: e.block.z + 0.5 };
    const near = safe(() => e.dimension.getPlayers({ location: c, maxDistance: 64 })) || [];
    if (!near.length) return;
    safe(() => e.block.setType("minecraft:air"));
    safe(() => e.dimension.spawnEntity(id, c));
  };
  ev.blockComponentRegistry.registerCustomComponent("cbs_ww2:spawner", { onTick: spawnMarker, onRandomTick: spawnMarker });
});
