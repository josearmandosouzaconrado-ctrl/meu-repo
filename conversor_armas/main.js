// Armas & Veículos WW2 (Bedrock) - runtime
// Guns (hitscan, magazines, reload, auto/semi/burst), grenades, tanks, AA guns and planes.
import { world, system, ItemStack } from "@minecraft/server";
import { GUNS, GRENADES, VEHICLES } from "./data.js";

const safe = (fn) => { try { return fn(); } catch (e) { return undefined; } };
const lastShot = new Map();   // player.id -> tick
const holding = new Map();    // player.id -> gun id (auto fire)
const reloading = new Map();  // player.id -> {end, gun}
const throttle = new Map();   // vehicle.id -> 0..1
const vehCd = new Map();      // vehicle.id+kind -> tick
let ridden = new Set();

function isCreative(p) { return safe(() => String(p.getGameMode()).toLowerCase() === "creative") || false; }
function heldItem(p) {
  const c = p.getComponent("minecraft:inventory")?.container;
  return c ? { c, slot: p.selectedSlotIndex, item: c.getItem(p.selectedSlotIndex) } : {};
}
function getMag(item, g) {
  const m = safe(() => item.getDynamicProperty("mag"));
  return typeof m === "number" ? m : g.mag;
}
function countAmmo(p, ids) {
  const c = p.getComponent("minecraft:inventory").container;
  let n = 0;
  for (let i = 0; i < c.size; i++) { const it = c.getItem(i); if (it && ids.includes(it.typeId)) n += it.amount; }
  return n;
}
function takeAmmo(p, ids, count) {
  const c = p.getComponent("minecraft:inventory").container;
  let taken = 0;
  for (let i = 0; i < c.size && taken < count; i++) {
    const it = c.getItem(i);
    if (!it || !ids.includes(it.typeId)) continue;
    const t = Math.min(count - taken, it.amount);
    taken += t;
    if (it.amount > t) { it.amount -= t; c.setItem(i, it); } else c.setItem(i, undefined);
  }
  return taken;
}
function hud(p, g, mag) {
  const reserve = isCreative(p) ? "∞" : String(countAmmo(p, g.ammo) * (g.rounds_per_item || 1));
  safe(() => p.onScreenDisplay.setActionBar(`§f${g.name} §e${mag}§7/${g.mag}  §7| §f${reserve}`));
}

function spreadDir(d, deg) {
  if (!deg) return d;
  const r = (deg * Math.PI) / 180;
  const v = { x: d.x + (Math.random() - 0.5) * 2 * r, y: d.y + (Math.random() - 0.5) * 2 * r, z: d.z + (Math.random() - 0.5) * 2 * r };
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}

function startReload(p, gid, g) {
  if (reloading.has(p.id)) return;
  if (!isCreative(p) && countAmmo(p, g.ammo) <= 0) {
    safe(() => p.onScreenDisplay.setActionBar("§cSem munição! §7(" + g.ammo.map((a) => a.split(":")[1]).join(", ") + ")"));
    safe(() => p.dimension.playSound("random.click", p.location, { pitch: 1.6 }));
    return;
  }
  reloading.set(p.id, { end: system.currentTick + g.reload, gun: gid });
  if (g.reload_sound) safe(() => p.dimension.playSound(g.reload_sound, p.location));
  safe(() => p.onScreenDisplay.setActionBar("§eRecarregando..."));
}

function finishReload(p, r) {
  reloading.delete(p.id);
  const { c, slot, item } = heldItem(p);
  if (!item || item.typeId !== r.gun) return;
  const g = GUNS[r.gun];
  let mag = getMag(item, g);
  if (isCreative(p)) mag = g.mag;
  else if (g.rounds_per_item > 1) { if (takeAmmo(p, g.ammo, 1)) mag = g.mag; }
  else mag += takeAmmo(p, g.ammo, g.mag - mag);
  safe(() => item.setDynamicProperty("mag", mag));
  c.setItem(slot, item);
  hud(p, g, mag);
}

function shootOnce(p, gid, g) {
  const { c, slot, item } = heldItem(p);
  if (!item || item.typeId !== gid) return false;
  if (reloading.has(p.id)) return false;
  let mag = getMag(item, g);
  if (mag <= 0) { startReload(p, gid, g); return false; }
  const now = system.currentTick;
  const interval = Math.max(1, Math.round(1200 / g.rpm));
  if (now - (lastShot.get(p.id) ?? -999) < interval) return false;
  lastShot.set(p.id, now);
  mag -= 1;
  safe(() => item.setDynamicProperty("mag", mag));
  c.setItem(slot, item);
  fire(p, g);
  hud(p, g, mag);
  if (mag <= 0) system.runTimeout(() => startReload(p, gid, g), 4);
  return true;
}

function fire(p, g) {
  const dim = p.dimension;
  const head = p.getHeadLocation();
  const view = p.getViewDirection();
  if (g.shoot) safe(() => dim.playSound(g.shoot, p.location, { volume: 1.2 }));
  safe(() => p.runCommand("camerashake add @s 0.15 0.08 rotational"));
  if (g.explode) {
    const e = safe(() => dim.spawnEntity("flansww2:rocket", { x: head.x + view.x * 1.2, y: head.y + view.y * 1.2, z: head.z + view.z * 1.2 }));
    const pc = e && e.getComponent("minecraft:projectile");
    if (pc) { pc.owner = p; pc.shoot({ x: view.x * 2.5, y: view.y * 2.5, z: view.z * 2.5 }); }
    return;
  }
  const range = g.flame ? 8 : g.range;
  for (let i = 0; i < Math.min(g.pellets, 16); i++) {
    const d = spreadDir(view, g.spread);
    const bh = safe(() => dim.getBlockFromRay(head, d, { maxDistance: range, includeLiquidBlocks: false, includePassableBlocks: false }));
    let maxD = range;
    if (bh) {
      const b = bh.block, f = bh.faceLocation;
      maxD = Math.hypot(b.x + f.x - head.x, b.y + f.y - head.y, b.z + f.z - head.z);
    }
    const hits = safe(() => dim.getEntitiesFromRay(head, d, { maxDistance: maxD })) || [];
    let hitD = maxD;
    for (const h of hits) {
      const t = h.entity;
      if (t.id === p.id || t.typeId === "minecraft:item" || t.typeId === "minecraft:xp_orb") continue;
      if (safe(() => p.getComponent("minecraft:riding")?.entityRidingOn?.id) === t.id) continue;
      hitD = h.distance;
      let dmg = g.dmg;
      const hy = head.y + d.y * h.distance;
      const th = safe(() => t.getHeadLocation().y);
      if (th !== undefined && hy > th - 0.3) dmg *= g.head;
      safe(() => t.applyDamage(Math.max(1, Math.round(dmg)), { cause: "projectile", damagingEntity: p }));
      if (g.fire) safe(() => t.setOnFire(4, true));
      break;
    }
    // tracer / impact particles (few, cheap)
    const step = g.flame ? 1 : Math.max(3, hitD / 5);
    const part = g.flame ? "minecraft:basic_flame_particle" : "minecraft:basic_crit_particle";
    for (let s = 1.5; s < hitD; s += step) {
      safe(() => dim.spawnParticle(part, { x: head.x + d.x * s, y: head.y + d.y * s - 0.1, z: head.z + d.z * s }));
    }
    if (bh && hitD >= maxD - 0.01 && !g.flame) {
      safe(() => dim.spawnParticle("minecraft:basic_smoke_particle", { x: head.x + d.x * hitD, y: head.y + d.y * hitD, z: head.z + d.z * hitD }));
    }
  }
}

// ---------------------------------------------------------------- item events
world.afterEvents.itemUse.subscribe((ev) => {
  const p = ev.source, item = ev.itemStack;
  if (!item) return;
  // bombs from planes
  const veh = safe(() => p.getComponent("minecraft:riding")?.entityRidingOn);
  if (veh && VEHICLES[veh.typeId]?.bombs) {
    dropBomb(veh);
    return;
  }
  const g = GUNS[item.typeId];
  if (g) {
    if (p.isSneaking) { startReload(p, item.typeId, g); return; }
    if (g.burst) {
      for (let i = 0; i < 3; i++) system.runTimeout(() => shootOnce(p, item.typeId, g), i * Math.max(1, Math.round(1200 / g.rpm)));
    } else shootOnce(p, item.typeId, g);
    return;
  }
  const gr = GRENADES[item.typeId];
  if (gr) {
    const head = p.getHeadLocation(), d = p.getViewDirection();
    const e = safe(() => p.dimension.spawnEntity(gr.entity, { x: head.x + d.x, y: head.y + d.y, z: head.z + d.z }));
    const pc = e && e.getComponent("minecraft:projectile");
    if (pc) { pc.owner = p; pc.shoot({ x: d.x * gr.power, y: d.y * gr.power + 0.1, z: d.z * gr.power }); }
    if (gr.smoke && e) {
      const dim = p.dimension;
      for (let t = 40; t < 300; t += 10) system.runTimeout(() => {
        if (!e.isValid) return;
        const l = e.location;
        for (let k = 0; k < 4; k++) safe(() => dim.spawnParticle("minecraft:campfire_tall_smoke_particle", { x: l.x + Math.random() * 2 - 1, y: l.y + 0.3, z: l.z + Math.random() * 2 - 1 }));
      }, t);
      system.runTimeout(() => safe(() => e.remove()), 300);
    }
    if (!isCreative(p)) {
      const { c, slot, item: it } = heldItem(p);
      if (it) { if (it.amount > 1) { it.amount -= 1; c.setItem(slot, it); } else c.setItem(slot, undefined); }
    }
  }
});

world.afterEvents.itemStartUse.subscribe((ev) => {
  const g = ev.itemStack && GUNS[ev.itemStack.typeId];
  if (g && g.auto) holding.set(ev.source.id, ev.itemStack.typeId);
});
const stopHold = (ev) => holding.delete(ev.source.id);
world.afterEvents.itemStopUse.subscribe(stopHold);
world.afterEvents.itemReleaseUse.subscribe(stopHold);

// ---------------------------------------------------------------- vehicles
function vCooldown(veh, kind, ticks) {
  const k = veh.id + kind, t = vehCd.get(k) ?? -999;
  if (system.currentTick - t < ticks) return true;
  vehCd.set(k, system.currentTick);
  return false;
}
function launch(veh, p, id, speed, spec) {
  const d = p.getViewDirection();
  const l = veh.location;
  const start = { x: l.x + d.x * 3.5, y: l.y + (spec.height || 1.5) + d.y * 3.5, z: l.z + d.z * 3.5 };
  const e = safe(() => veh.dimension.spawnEntity(id, start));
  const pc = e && e.getComponent("minecraft:projectile");
  if (pc) { pc.owner = p; pc.shoot({ x: d.x * speed, y: d.y * speed, z: d.z * speed }); }
}
function vehicleGun(veh, p, spec) {
  const g = { name: "", dmg: 6, pellets: 1, spread: 1.2, range: 120, head: 1.2, shoot: spec.gun_sound, flame: false, explode: 0, fire: false };
  fire(p, g);
}
function dropBomb(veh) {
  if (vCooldown(veh, "bomb", 30)) return;
  const l = veh.location;
  const e = safe(() => veh.dimension.spawnEntity("flansww2:bomb", { x: l.x, y: l.y - 1, z: l.z }));
  const pc = e && e.getComponent("minecraft:projectile");
  if (pc) pc.shoot({ x: 0, y: -0.2, z: 0 });
}
function pressed(p, button) {
  const s = safe(() => p.inputInfo.getButtonState(button));
  return s !== undefined && String(s).toLowerCase() === "pressed";
}

system.runInterval(() => {
  const now = new Set();
  // auto fire
  for (const [pid, gid] of holding) {
    const p = world.getEntity(pid);
    const { item } = p ? heldItem(p) : {};
    if (!p || !item || item.typeId !== gid) { holding.delete(pid); continue; }
    shootOnce(p, gid, GUNS[gid]);
  }
  // reloads
  for (const [pid, r] of reloading) {
    if (system.currentTick < r.end) continue;
    const p = world.getEntity(pid);
    if (p) finishReload(p, r); else reloading.delete(pid);
  }
  for (const p of world.getAllPlayers()) {
    const veh = safe(() => p.getComponent("minecraft:riding")?.entityRidingOn);
    if (!veh) continue;
    const spec = VEHICLES[veh.typeId];
    if (!spec) continue;
    const driver = safe(() => veh.getComponent("minecraft:rideable").getRiders()[0]);
    if (!driver || driver.id !== p.id) continue;
    now.add(veh.id);
    const rot = p.getRotation();
    if (spec.static) safe(() => veh.setRotation({ x: 0, y: rot.y }));
    if (spec.kind === "vehicle") {
      const gp = Math.max(-10, Math.min(30, -rot.x));
      const cur = safe(() => veh.getProperty("flansww2:gun_pitch")) ?? 0;
      if (Math.abs(cur - gp) > 2) safe(() => veh.setProperty("flansww2:gun_pitch", gp));
    }
    if (spec.kind === "plane") flyPlane(p, veh, spec, rot);
    if (pressed(p, "Jump")) {
      if (spec.shell && !vCooldown(veh, "shell", spec.shell_delay)) {
        launch(veh, p, "flansww2:shell", 4, spec);
        if (spec.shoot_sound) safe(() => veh.dimension.playSound(spec.shoot_sound, veh.location, { volume: 2 }));
        safe(() => p.runCommand("camerashake add @s 0.4 0.2 positional"));
      } else if (!spec.shell && spec.gun && !vCooldown(veh, "gun", Math.max(2, spec.gun_delay))) {
        vehicleGun(veh, p, spec);
      }
    }
  }
  // planes that lost their pilot fall again
  for (const id of ridden) {
    if (now.has(id)) continue;
    const v = world.getEntity(id);
    if (v && VEHICLES[v.typeId]?.kind === "plane") { safe(() => v.triggerEvent("flansww2:park")); throttle.delete(id); }
  }
  ridden = now;
}, 1);

function flyPlane(p, veh, spec, rot) {
  const mv = safe(() => p.inputInfo.getMovementVector()) || { x: 0, y: 0 };
  let t = throttle.get(veh.id) ?? 0;
  if (mv.y > 0.3) t = Math.min(1, t + 0.015);
  else if (mv.y < -0.3) t = Math.max(0, t - 0.025);
  throttle.set(veh.id, t);
  const speed = t * Math.min(2.2, spec.speed * 0.7);
  const d = p.getViewDirection();
  const flying = speed > 0.45;
  if (flying) {
    if (t > 0 && !veh.hasTag("ww2_flying")) { safe(() => veh.triggerEvent("flansww2:fly")); veh.addTag("ww2_flying"); }
    safe(() => veh.clearVelocity());
    safe(() => veh.applyImpulse({ x: d.x * speed, y: d.y * speed, z: d.z * speed }));
  } else {
    if (veh.hasTag("ww2_flying")) { safe(() => veh.triggerEvent("flansww2:park")); veh.removeTag("ww2_flying"); }
    if (speed > 0.02) safe(() => veh.applyImpulse({ x: d.x * speed * 0.3, y: 0, z: d.z * speed * 0.3 }));
  }
  safe(() => veh.setRotation({ x: 0, y: rot.y }));
  const pitch = flying ? Math.max(-60, Math.min(60, rot.x)) : 0;
  const roll = flying ? Math.max(-45, Math.min(45, -mv.x * 30)) : 0;
  const cp = safe(() => veh.getProperty("flansww2:pitch")) ?? 0;
  if (Math.abs(cp - pitch) > 2) safe(() => veh.setProperty("flansww2:pitch", pitch));
  const cr = safe(() => veh.getProperty("flansww2:roll")) ?? 0;
  if (Math.abs(cr - roll) > 3) safe(() => veh.setProperty("flansww2:roll", roll));
  safe(() => p.onScreenDisplay.setActionBar(`§fMotor §e${Math.round(t * 100)}%  §7(frente = acelerar, trás = frear, pular = metralhadora)`));
}

world.afterEvents.entityDie.subscribe((ev) => {
  const e = ev.deadEntity;
  const spec = safe(() => VEHICLES[e.typeId]);
  if (spec) safe(() => e.dimension.createExplosion(e.location, spec.explode_on_death, { breaksBlocks: false }));
}, { entityTypes: Object.keys(VEHICLES) });
