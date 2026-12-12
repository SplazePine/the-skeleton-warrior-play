// The Skeleton Warrior — Stage 1 Playable v0.1 "The Little Graveyard"
// Engine-first: Physics System v2 (movement), Side-Scroll Camera v1 (camera + 5-layer parallax),
// Combat Mastery v1 (tells / parry / dodge / guard / gear-feel / tiers / Heart of the Warrior / snapshot),
// Audio System v1.1 (procedural text-kit SFX). Look Mode: Painted Pixels (all characters, gear, plates are painted PNG/JPG).
import { createPhysics } from "./vendor/physics-system.js";
import { createCamera } from "./vendor/sidescroll-camera.js";
import { createCombat, PHYS_BASE, TIERS } from "./vendor/combat-mastery.js";
import { createAudio } from "./vendor/audio-system.js";
import { createUI3 } from "./vendor/ui-system-v3.js"; // UI System v3 (frozen Fence 33): runtime UI engine — disclosure, salience, modal FSM, springs, act(), pointers
import { makeGothic, TIER_LOOK } from "./gothic-ui.js"; // Hand-Painted Gothic skin painted at ui.layout() coordinates
import { createLivingWorld } from "./living-world.js";
import * as LV from "./level-stage1.js"; // v0.4 handcrafted vertical Stage 1 layout + painted terrain // deterministic living graveyard (uses Lighting System v1)

const cv = document.getElementById("c"), ctx = cv.getContext("2d");
const GO = makeGothic(ctx);
const VW = 1280, VH = 720, PPU = 80, GY = 640, WORLD_W = LV.WORLD_W, HK = 0.62;
const Q = new URLSearchParams(location.search); const HITBOX = Q.get("hitbox") === "1"; // ?hitbox=1 collision overlay (off by default)
// 4 painted parallax depth layers (Side-Scroll Camera v1 fx rates). L1 sky/castle, L2 mausoleum ridge, L3 crypt walls, L4 play plane + foreground framing.
const PAR = { sky: 0.10, ridge: 0.35, crypts: 0.68, fore: 1.28 };
const ONLY = +(Q.get("only") || 0); const FREEZE = Q.get("freeze") === "1"; // debug: draw one depth layer alone (1..4) for the layer breakdown sheet
const toSX = (m) => m * PPU, toSY = (m) => GY - m * PPU;

// ---------- painted assets ----------
const A = {};
const names = ["hero-idle","hero-run","hero-punch","hero-guard","gear-picket","gear-clapper","gear-buckler","gear-cloak","gear-helm","crypt-shade","tomb-brute","ghoul","warden","headstone","fence","barrel","lamp-post","grave-mound","slab-long","slab-short","crate-planks"];
const plates = ["layer1-sky-v2"];
const layerPngs = ["layer2-ridge-v2","layer3-crypts-v2","layer4-fore-strip","ground-v2","ledge-v2"];
const load = (n, ext) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = "./assets/" + n + ext; A[n] = i; });
function flipped(img) { const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; const x = c.getContext("2d"); x.translate(img.width, 0); x.scale(-1, 1); x.drawImage(img, 0, 0); return c; }
function darkened(img, a) { const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; const x = c.getContext("2d"); x.drawImage(img, 0, 0); x.globalCompositeOperation = "source-atop"; x.fillStyle = "rgba(10,8,22," + a + ")"; x.fillRect(0, 0, c.width, c.height); return c; }
function feathered(img) { const c = document.createElement("canvas"); c.width = 1280; c.height = 720; const x = c.getContext("2d"); x.drawImage(img, 0, 0, 1280, 720);
  x.globalCompositeOperation = "destination-in"; const g = x.createLinearGradient(0, 0, 1280, 0); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(0.27, "#000"); g.addColorStop(0.73, "#000"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, 1280, 720); return c; }

// ---------- audio (engine Audio System v1.1) ----------
let audio = null, audioOn = false;
async function initAudio() { try { const kit = await (await fetch("./assets/skeleton.sound")).text(); audio = createAudio({ sound: kit }, { ac: () => new (window.AudioContext || window.webkitAudioContext)() }); } catch (e) { audio = null; } }
function sfx(n) { if (audio && audioOn) try { audio.play(n); } catch (e) {} }
function unlockAudio() { if (audio && !audioOn) { try { audio.unlock(); audio.trigger && audio.trigger("start"); audioOn = true; } catch (e) {} } }

// ---------- data: gear, moves ----------
const tiersFlags = (m, l) => ({ honed: { flags: ["honed-edge"] }, mastered: { rules: m, flags: ["iron-sheen"] }, legendary: { rules: l, flags: ["spectral-bone"] } });
const GEAR = {
  "bent-fence-picket": { slot: "weapon", weight: 6, mods: { air: -0.02 }, skill: { id: "wall-pin", w: 4, a: 45, r: 8, cooldown: 90, needs: "wall", effect: { kind: "pin", hold: 45 } }, tiers: tiersFlags(["riposte"], ["iron-poise"]) },
  "rusted-bell-clapper": { slot: "weapon", weight: 11, mods: { run: -0.05, jump: -0.04 }, skill: { id: "bell-slam", w: 14, a: 6, r: 20, cooldown: 150, needs: "ground", effect: { kind: "slam", radius: 3.2, stun: 70 } }, tiers: tiersFlags(["iron-poise"], ["second-wind"]) },
  "oak-barrel-buckler": { slot: "offhand", weight: 5, poise: 3, mods: { run: -0.02 }, tiers: tiersFlags(["riposte"], ["red-guard"]) },
  "tattered-banner-cloak": { slot: "cloak", weight: 1, mods: { jump: 0.04, air: 0.08, grav: -0.03 }, skill: { id: "banner-glide", w: 0, a: 90, r: 6, cooldown: 60, needs: "air", effect: { kind: "glide", gravityMul: 0.25, fallMax: 2 } }, tiers: tiersFlags(["featherweight"], ["second-wind"]) },
  "tin-bucket-helm": { slot: "head", weight: 4, poise: 3, mods: { run: -0.02, jump: -0.02 }, tiers: tiersFlags(["iron-poise"], ["second-wind"]) }
};
const GNAME = { "bent-fence-picket": "Bent Iron Fence Picket", "rusted-bell-clapper": "Rusted Bell Clapper", "oak-barrel-buckler": "Oak Barrel-Lid Buckler", "tattered-banner-cloak": "Tattered Banner Cloak", "tin-bucket-helm": "Tin Bucket Helm" };
const GIMG = { "bent-fence-picket": "gear-picket", "rusted-bell-clapper": "gear-clapper", "oak-barrel-buckler": "gear-buckler", "tattered-banner-cloak": "gear-cloak", "tin-bucket-helm": "gear-helm" };
const MOVES = {
  jab: { w: 5, a: 4, r: 9, damage: 7, posture: 14, impact: 3 },
  thrust: { w: 7, a: 5, r: 12, damage: 11, posture: 16, impact: 5 },
  slam: { w: 16, a: 6, r: 18, damage: 22, posture: 45, impact: 14 },
  claw: { w: 24, a: 4, r: 18, damage: 9, posture: 18, impact: 5, tell: "yellow" },
  cinder: { w: 40, a: 46, r: 30, damage: 8, posture: 14, impact: 3, tell: "yellow" },
  smash: { w: 52, a: 6, r: 34, damage: 26, posture: 40, impact: 22, tell: "red", blast: true },
  censer: { w: 28, a: 5, r: 18, damage: 12, posture: 22, impact: 6, tell: "yellow" },
  shove: { w: 18, a: 4, r: 14, damage: 8, posture: 25, impact: 8, tell: "yellow" },
  flail: { w: 44, a: 6, r: 26, damage: 22, posture: 38, impact: 20, tell: "red", blast: true }
};
const REACH = { jab: 1.0, thrust: 1.75, slam: 1.5 };
const ETYPE = {
  ghoul: { img: "ghoul", hp: 40, k: 0.7, speed: 3.0, range: 1.2, move: "claw", cd: 70, xp: 40, w: 0.8, h: 1.7, faceR: true },
  shade: { img: "crypt-shade", hp: 30, k: 0.72, speed: 2.0, range: 9, move: "cinder", cd: 120, xp: 55, w: 0.9, h: 1.8, fly: true, faceR: false },
  brute: { img: "tomb-brute", hp: 110, k: 0.82, speed: 1.3, range: 1.9, move: "smash", cd: 110, xp: 100, w: 1.6, h: 2.9, faceR: true, poise: 9 },
  warden: { img: "warden", hp: 260, k: 0.86, speed: 2.1, range: 2.1, move: "censer", cd: 60, xp: 0, w: 1.4, h: 3.2, faceR: false, poise: 8 }
};

// ---------- level (6 handcrafted vertical zones, level-stage1.js) ----------
const ZONES = LV.ZONES, PICKS0 = LV.PICKS, ENEMIES0 = LV.ENEMIES, PROPS = LV.PROPS;
const ANVIL_X = LV.ANVIL.x, ANVIL_Y = LV.ANVIL.top, BOSS_X = LV.BOSS_X, ARENA = LV.ARENA;
// ---------- collision helpers (metres, y-up) ----------
const box = (x, y, hw, hh) => [x - hw, y - hh, x + hw, y + hh];
const ov = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
const HERO_HW = 0.35, HERO_HH = 0.95;
const heroHurt = () => box(hero.x, hero.y, HERO_HW, HERO_HH);
const enemyBox = (e) => box(e.x, e.y, e.T.w / 2, e.T.h / 2);
// weapon hitboxes measured from the drawn weapon (fist at +0.70 m, picket tip +2.12 m, clapper head +1.6 m sweeping down) — [near, far, yLo, yHi] vs hero centre
const HERO_REACH = { jab: [0.2, 0.95, 0.15, 0.85], thrust: [0.2, 2.12, 0.25, 0.85], slam: [0.2, 1.65, -0.35, 0.8] };
function heroAtkBox(id) { const r = HERO_REACH[id] || HERO_REACH.jab, a = hero.x + S.face * r[0], b = hero.x + S.face * r[1]; return [Math.min(a, b), hero.y + r[2], Math.max(a, b), hero.y + r[3]]; }
const EREACH = { claw: 0.55, smash: 0.95, censer: 1.25, shove: 0.95, flail: 1.6 }; // reach past the enemy's front edge
function enemyAtkBox(e, id) { const ew = e.T.w / 2, r = EREACH[id] || 0.55, a = e.x + e.face * ew * 0.3, b = e.x + e.face * (ew + r); return [Math.min(a, b), e.y - e.T.h / 2 + 0.1, Math.max(a, b), e.y + e.T.h * 0.3]; }
function groundTopAt(xm, fromY) { const px = xm * PPU; let best = -Infinity;
  for (const b of LV.BLOCKS) if (px >= b[0] && px <= b[1] && b[2] <= fromY + 0.05 && b[2] > best) best = b[2];
  for (const o of LV.ONEWAYS) if (px >= o[0] && px <= o[1] && o[2] <= fromY + 0.05 && o[2] > best) best = o[2];
  if (S && S.bridge && S.bridge.state !== "gone" && px >= LV.BRIDGE.x0 && px <= LV.BRIDGE.x1 && S.bridge.top <= fromY + 0.05 && S.bridge.top > best) best = S.bridge.top;
  return best; }
function solidAt(b) { for (const k of LV.BLOCKS) if (b[2] * PPU > k[0] && b[0] * PPU < k[1] && b[3] > k[3] && b[1] < k[2]) return true;
  if (S && S.gate && S.gate.lift < 2.2 && b[2] > LV.GATE.x / PPU - 0.15 && b[0] < LV.GATE.x / PPU + 0.15 && b[1] < S.gate.lift + LV.GATE.h) return true; return false; }


// ---------- game state ----------
let world, hero, combat, cam, S, ui, LW, BRB, GTB, PT;
const CAM_TOP = -260, CAM_H = 1300; const camY = (ym) => toSY(ym) - 40; // follow the hero's centre with the view slightly low so pits & ledges ahead stay in sight
const UI_SLOTS = { weapon: "weapon", offhand: "offhand", cloak: "cloak", head: "helm" };
const capT = (t) => t ? t[0].toUpperCase() + t.slice(1) : t;
const uiTaps = []; let hoverBtn = null;
function makeUI() {
  const u = createUI3({ width: VW, height: VH, margin: 18, row: 34, size: 20, slot: 64, slotGap: 12,
    slots: ["weapon", "offhand", "cloak", "helm"],
    stats: { time: { label: "TIME", format: "clock", quiet: true }, hp: { label: "HP", base: 100 }, composure: { label: "COMPOSURE", base: 260, quiet: true }, xp: { label: "XP", base: 0 },
      speed: { label: "SPEED", format: "pct", base: 100, revealOnChange: true }, jump: { label: "JUMP", format: "pct", base: 100, revealOnChange: true }, poise: { label: "POISE", base: 4, revealOnChange: true } } });
  u.on("tap", (e) => uiTaps.push(e.button));
  u.on("pulse", (e) => { S && S.pulseFx && S.pulseFx.push({ id: e.id, kind: e.kind, t: 0 }); });
  // HUD buttons (>=44 px Fitts targets, enter slop + exit hysteresis handled by createUI3)
  u.button("hud-loadout", { x: VW - 18 - 52 - 10 - 52, y: 16, w: 52, h: 52, state: "hud" });
  u.button("hud-pause", { x: VW - 18 - 52, y: 16, w: 52, h: 52, state: "hud" });
  for (const st of ["anvil", "loadout", "pause"]) for (let i = 0; i < 6; i++) u.button(st + "-row" + i, { x: VW * 0.25 + 12, y: VH * 0.15 + 20 + i * 48, w: VW * 0.5 - 24, h: 44, state: st });
  u.button("anvil-pour", { x: 344, y: 552, w: 190, h: 50, state: "anvil" }); u.button("anvil-equip", { x: 545, y: 552, w: 190, h: 50, state: "anvil" }); u.button("anvil-leave", { x: 746, y: 552, w: 190, h: 50, state: "anvil" });
  u.button("loadout-equip", { x: 444, y: 552, w: 190, h: 50, state: "loadout" }); u.button("loadout-close", { x: 646, y: 552, w: 190, h: 50, state: "loadout" });
  u.button("dialogue-next", { x: VW / 2 - 95, y: VH * 0.15 + 210, w: 190, h: 48, state: "dialogue" });
  u.button("victory-replay", { x: VW / 2 - 110, y: 540, w: 220, h: 52, state: "victory" });
  return u;
}
const uiGear = {};
function openModal(st) { if (ui.state() !== "hud" && st !== "pause") ui.go("hud"); const r = ui.go(st); if (st === "anvil" || st === "loadout") ui.items(st, ORDER.filter(owns).length + (st === "anvil" ? 1 : 0) || 1); if (st === "pause") ui.items("pause", 3); if (st === "dialogue") ui.items("dialogue", 1); return r; }
function syncUI() { if (!combat) return; const me = combat.read("warrior");
  ui.setStat("time", Math.floor(S.runTicks / 60)); ui.setStat("hp", Math.max(0, me.hp)); ui.setStat("composure", me.composure); ui.setStat("xp", S.xp);
  if (S.feel) { ui.setStat("speed", S.feel.run); ui.setStat("jump", S.feel.jump); ui.setStat("poise", S.feel.poise); }
  for (const g of ORDER) if (owns(g)) ui.discover(UI_SLOTS[GEAR[g].slot]);
  for (const slot of ["weapon", "offhand", "cloak", "head"]) { const g = equippedGear(slot); const key = g ? g + ":" + pieceInfo(g).tier : "-"; if (uiGear[slot] !== key) { uiGear[slot] = key; if (g || ui.raw().slots[UI_SLOTS[slot]].found) ui.equip(UI_SLOTS[slot], g ? { name: GNAME[g], tier: capT(pieceInfo(g).tier) } : null); } }
}
function heroInfo() { return { x: toSX(hero.x), y: hero.y, vx: hero.vx, vy: hero.vy, grounded: !!hero.grounded, dodging: S.dodgeT > 0 }; }
function tickAll() { if (S.mode === "dying") { if (--S.dead <= 0) respawn(); } else stepGame(); syncUI(); ui.tick(); LW.step(heroInfo()); if (S.pulseFx) { for (const p of S.pulseFx) p.t++; S.pulseFx = S.pulseFx.filter((p) => p.t < 40); } if (S.anvilFlash > 0) S.anvilFlash--; if (S.anvilMsg > 0) S.anvilMsg--; }
window.__hashes = () => ({ combat: combat.hash(), ui: ui.hash(), world: LW.hash(), tick: LW.raw().t });
const keys = {}, pressed = {};
function newGame() {
  world = createPhysics("gravity -20\nfloor " + LV.FLOOR + "\n");
  world.createBody({ name: "wallL", shape: "aabb", type: "static", mass: 0, x: -0.5, y: 0, hw: 0.5, hh: 30 });
  world.createBody({ name: "wallR", shape: "aabb", type: "static", mass: 0, x: WORLD_W / PPU + 0.5, y: 0, hw: 0.5, hh: 30 });
  LV.BLOCKS.forEach((b, i) => world.createBody({ name: "block" + i, shape: "aabb", type: "static", mass: 0, x: (b[0] + b[1]) / 2 / PPU, y: (b[2] + b[3]) / 2, hw: (b[1] - b[0]) / 2 / PPU, hh: (b[2] - b[3]) / 2 }));
  LV.ONEWAYS.forEach((o, i) => world.createBody({ name: "ledge" + i, shape: "aabb", type: "static", mass: 0, x: (o[0] + o[1]) / 2 / PPU, y: o[2] - 0.12, hw: (o[1] - o[0]) / 2 / PPU, hh: 0.12, oneWay: true }));
  BRB = world.createBody({ name: "bridge", shape: "aabb", type: "static", mass: 0, x: (LV.BRIDGE.x0 + LV.BRIDGE.x1) / 2 / PPU, y: LV.BRIDGE.top - 0.15, hw: (LV.BRIDGE.x1 - LV.BRIDGE.x0) / 2 / PPU, hh: 0.15 });
  GTB = world.createBody({ name: "portcullis", shape: "aabb", type: "static", mass: 0, x: LV.GATE.x / PPU, y: LV.GATE.h / 2, hw: 0.15, hh: LV.GATE.h / 2 });
  hero = world.platformer({ name: "warrior", x: 200 / PPU, y: 1.8 + 0.95, w: 0.7, h: 1.9, preset: "crisp" });
  combat = createCombat({ gear: GEAR, moves: MOVES, seed: 12, combos: { "bone-flurry": ["jab", "jab", "jab"], "picket-dance": ["thrust", "thrust"] } });
  combat.fighter({ id: "warrior", hp: 100, composure: 260 });   // BARE BONES: no gear at the start
  const enemies = ENEMIES0.map(([type, x, top], i) => { const T = ETYPE[type]; const id = type + i; combat.fighter({ id, hp: T.hp, poise: T.poise || 4 });
    const y0 = T.fly ? top + 2.0 : top + T.h / 2 + 0.01;
    const e = { id, type, T, x: x / PPU, y: y0, y0, x0: x / PPU, vx: 0, face: -1, cd: 60 + i * 7, alive: true, dead: 0, stun: 0, tell: null, flash: 0, kb: 0 };
    if (!T.fly) e.actor = world.platformer({ name: id, x: e.x, y: y0, w: T.w, h: T.h, preset: "crisp", runSpeed: T.speed, jumpSpeed: 0 });
    return e; });
  cam = createCamera({ viewW: VW, viewH: VH, x: 640, y: camY(2.75), bounds: { x: 0, y: CAM_TOP, w: WORLD_W, h: CAM_H }, look: { down: 90, fallSpeed: 260 },
    layers: [{ id: "sky", fx: PAR.sky }, { id: "ridge", fx: PAR.ridge }, { id: "crypts", fx: PAR.crypts }, { id: "play", fx: 1 }, { id: "fore", fx: PAR.fore }], shake: { seed: 3, maxX: 16, maxY: 10 } });
  cam.addZone({ id: "boss-arena", trigger: { x: ARENA.x + 60, y: CAM_TOP, w: ARENA.w, h: CAM_H }, priority: 2, blend: 40, lock: { x: ARENA.x + ARENA.w / 2, y: 560 }, bounds: { x: ARENA.x, y: CAM_TOP, w: ARENA.w, h: CAM_H } });
  S = { t: 0, runTicks: 0, face: 1, enemies, picks: PICKS0.map((p) => ({ ...p, taken: false })), owned: {}, weaponChoice: null, xp: 0, parries: 0, cleanParries: 0, dodges: 0, kills: 0,
    hitstop: 0, fx: [], shots: [], toasts: [], zone: 1, zoneShown: 0, panel: null, sel: 0, boss: { started: false, intro: 0, wall: false, phase: 1, done: false }, mode: "play",
    ckpt: null, glide: 0, pin: 0, dodgeT: 0, dead: 0, relic: false, hurtFlash: 0, feel: null, feelT: 0, lastPatch: null, prompt: "", kdUI: null, routeHigh: false, routeLow: false, deaths: 0,
    safe: { x: 200 / PPU, y: 2.75 }, iframes: 0, downT: -99, bridge: { state: "idle", t: 0, top: LV.BRIDGE.top, vy: 0 }, gate: { open: false, lift: 0 }, breaks: LV.BREAKS.map(([k, x, top]) => ({ k, x, top, broken: false })), hazardHits: 0, breaksDone: 0 };
  ui = makeUI(); for (const k in uiGear) delete uiGear[k]; S.pulseFx = []; S.anvilFlash = 0; S.anvilMsg = 0; S.dlg = null; S.sextonMet = false;
  LW = createLivingWorld({ ctx, VW, VH, GY, PPU, WORLD_W, PROPS: PROPS.filter((p) => p[2] === 0).map((p) => [p[0], p[1]]), A, layerLeft, PAR, seed: 1337 });
  applyFeel(true);
  checkpoint();
  toast("Wake, little skeleton. You start with nothing but bones.", 260);
}
const owns = (g) => S.owned[g];
function checkpoint() { S.ckpt = { snap: combat.snapshot(), x: hero.x, y: hero.y, alive: S.enemies.map((e) => e.alive) }; }
function healTo(hp) { const s = combat.snapshot(); const f = s.f.find((f) => f.id === "warrior"); f.hp = Math.min(f.hpMax, hp); combat.restore(s); }

// gear-feel: Combat Mastery -> Physics System v2 actor.set(patch)
function applyFeel(silent) {
  const p = combat.physics("warrior", PHYS_BASE); S.lastPatch = p; hero.set(p.patch);
  const run = Math.round(p.patch.runSpeed / PHYS_BASE.runSpeed * 100), jump = Math.round(p.patch.jumpSpeed / PHYS_BASE.jumpSpeed * 100);
  S.feel = { run, jump, poise: p.poise, weight: p.weight };
  if (!silent) { S.feelT = 200; }
}
function equipGear(g) { const uid = S.owned[g]; if (!uid) return; if (combat.equip("warrior", uid)) { if (GEAR[g].slot === "weapon") S.weaponChoice = g; applyFeel(); sfx("rattle"); } }
function unequipSlot(slot) { if (combat.unequip("warrior", slot)) { if (slot === "weapon") S.weaponChoice = null; applyFeel(); sfx("softrattle"); } }
function loadout() { return combat.read("warrior").load; }
function equippedGear(slot) { const uid = loadout()[slot]; return uid ? uid.split("#")[0] : null; }
function pieceInfo(g) { const m = combat.mastery("warrior").pieces.find((p) => p.gear === g); return m; }
function cycleWeapon() { const opts = [null, "bent-fence-picket", "rusted-bell-clapper"].filter((g) => g === null || owns(g)); const cur = equippedGear("weapon"); const n = opts[(opts.indexOf(cur) + 1) % opts.length];
  if (n) equipGear(n); else unequipSlot("weapon"); toast("Weapon: " + (n ? GNAME[n] : "Bare Fists"), 90); }
function toggleSlot(g) { if (!owns(g)) { toast("Not found yet: " + GNAME[g], 80); return; } if (equippedGear(GEAR[g].slot) === g) unequipSlot(GEAR[g].slot); else equipGear(g); toast((equippedGear(GEAR[g].slot) === g ? "Equipped: " : "Removed: ") + GNAME[g], 90); }

function toast(text, ticks = 140, color = "#e9dcb4") { S.toasts.push({ text, t: ticks, color }); if (S.toasts.length > 4) S.toasts.shift(); }
function fx(kind, x, y, extra = {}) { S.fx.push({ kind, x, y, t: 0, ...extra }); }

// ---------- input ----------
const KMAP = { ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", ArrowUp: "jump", KeyW: "jump", Space: "jump", ArrowDown: "down", KeyS: "down",
  KeyJ: "attack", KeyZ: "attack", KeyK: "parry", KeyX: "parry", KeyL: "dodge", ShiftLeft: "dodge", ShiftRight: "dodge", KeyU: "skill", KeyC: "skill", KeyE: "use", Enter: "use",
  Digit1: "g1", Digit2: "g2", Digit3: "g3", Digit4: "g4", Digit5: "g5", Tab: "gear", KeyI: "gear", KeyR: "restart", Escape: "esc", KeyP: "pause", KeyM: "mute" };
addEventListener("keydown", (e) => { const k = KMAP[e.code]; if (!k) return; e.preventDefault(); unlockAudio(); if (!keys[k]) pressed[k] = true; keys[k] = true; });
addEventListener("keyup", (e) => { const k = KMAP[e.code]; if (k) keys[k] = false; });
if (matchMedia("(pointer: coarse)").matches || innerWidth < 900) document.body.classList.add("touch");
document.querySelectorAll("#touch button").forEach((b) => { const k = b.dataset.k;
  b.addEventListener("pointerdown", (e) => { e.preventDefault(); unlockAudio(); if (!keys[k]) pressed[k] = true; keys[k] = true; });
  for (const ev of ["pointerup", "pointerleave", "pointercancel"]) b.addEventListener(ev, () => { keys[k] = false; }); });
// mouse + touch -> createUI3 pointer API (per-pointerId capture, drag-off + pointercancel cancellation, enter/exit hysteresis)
const toUI = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * VW / r.width, (e.clientY - r.top) * VH / r.height]; };
function hoverAt(x, y) { hoverBtn = null; if (!ui) return; const B = ui.raw().buttons; for (const id of Object.keys(B)) { const b = B[id]; if (b.state !== ui.state()) continue; const R = b.enter; if (x >= R.x && x <= R.x + R.w && y >= R.y && y <= R.y + R.h) hoverBtn = id; } }
cv.addEventListener("pointerdown", (e) => { unlockAudio(); if (!ui) return; const [x, y] = toUI(e); try { cv.setPointerCapture(e.pointerId); } catch (_) {} ui.pointer("down", e.pointerId, x, y); hoverAt(x, y); });
cv.addEventListener("pointermove", (e) => { if (!ui) return; const [x, y] = toUI(e); ui.pointer("move", e.pointerId, x, y); hoverAt(x, y); cv.style.cursor = hoverBtn ? "pointer" : "default"; });
cv.addEventListener("pointerup", (e) => { if (!ui) return; const [x, y] = toUI(e); ui.pointer("up", e.pointerId, x, y); });
cv.addEventListener("pointercancel", (e) => { if (!ui) return; const [x, y] = toUI(e); ui.pointer("cancel", e.pointerId, x, y); });

// ---------- tick ----------
function enemyById(id) { return S.enemies.find((e) => e.id === id); }
function heroBox() { return { x: hero.x, y: hero.y, hw: 0.35, hh: 0.95 }; }
function step() { tickAll(); }
function stepGame() {
  if (pressed.mute) { audioOn = !audioOn; }
  const tapped = uiTaps.splice(0);
  if (S.mode === "victory" || S.mode === "dead") { if (pressed.restart || pressed.use || tapped.includes("victory-replay")) { newGame(); } return; }
  if (pressed.restart) { newGame(); return; }
  if (ui.state() === "pause") { pauseInput(tapped); return; }
  if (ui.state() === "hud" && (pressed.esc || pressed.pause || tapped.includes("hud-pause"))) { openModal("pause"); sfx("softrattle"); return; }
  if (ui.state() === "hud" && tapped.includes("hud-loadout")) pressed.gear = true;
  const modal = ui.gatesCombat();
  if (modal) panelInput(tapped);
  if (S.boss.intro > 0) { S.boss.intro--; S.runTicks++; cam.target(toSX(hero.x), camY(hero.y), { facing: S.face, vx: 0 }); cam.step(); hero.control({ x: 0, y: 0, jump: false }); world.step(1 / 60); if (S.boss.intro === 0) { if (ui.state() === "dialogue") ui.back(); S.dlg = null; } if (S.boss.intro === 0) toast("Parry the YELLOW swings. DODGE the RED flail!", 200, "#ffd36a"); return; }
  S.t++; S.runTicks++;
  if (S.hitstop > 0) { S.hitstop--; return; }
  const me = combat.read("warrior");
  const down = me.state === "knockdown";
  // hero input -> physics
  let mx = modal ? 0 : (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const busy = me.state === "windup" || me.state === "active" || me.state === "staggered" || down;
  if (busy && me.move && me.move.kind !== "dodge") mx *= 0.25; if (down || me.state === "staggered") mx = 0;
  if (mx) S.face = mx > 0 ? 1 : -1;
  if (S.dodgeT > 0) { S.dodgeT--; hero.vx = S.face * 11; }
  if (S.pin > 0) { S.pin--; hero.vy = 0; }
  const dbl = pressed.down && S.t - S.downT < 16; if (pressed.down) S.downT = S.t; // S+Jump or double-tap S drops through one-way ledges
  hero.control({ x: mx, y: keys.down ? -1 : 0, jump: !!keys.jump && !down && !modal, drop: !modal && ((keys.down && pressed.jump) || dbl) });
  // combat input
  const ctxs = { wall: !!hero.wall, air: !hero.grounded, ground: !!hero.grounded };
  const wpn = equippedGear("weapon");
  if (!modal) {
  if (down) { if (pressed.attack || pressed.jump || pressed.use || pressed.parry) combat.control("warrior", { recover: true }); }
  else if (pressed.dodge) combat.control("warrior", { dodge: true });
  else if (pressed.parry) combat.control("warrior", { parry: true });
  else if (pressed.attack) combat.control("warrior", { attack: wpn === "rusted-bell-clapper" ? "slam" : wpn === "bent-fence-picket" ? "thrust" : "jab" });
  else if (pressed.skill) { const sk = combat.skills("warrior"); const pick = sk.find((s) => s.needs ? ctxs[s.needs] : true) || sk[0]; if (pick) combat.control("warrior", { skill: pick.skill, ctx: ctxs }); else toast("No gear skill equipped", 60); }
  else if (keys.parry && me.state === "idle") combat.control("warrior", { guard: true });
  if (pressed.g1) cycleWeapon(); if (pressed.g2) toggleSlot("oak-barrel-buckler"); if (pressed.g3) toggleSlot("tattered-banner-cloak"); if (pressed.g4) toggleSlot("tin-bucket-helm");
  if (pressed.gear || pressed.g5) { openModal("loadout"); sfx("softrattle"); }
  }
  // enemies AI -> combat controls + physics control
  for (const e of S.enemies) enemyThink(e);
  world.step(1 / 60);
  for (const e of S.enemies) if (e.actor) { e.x = e.actor.x; e.y = e.actor.y; }
  separate(); setPieces(); for (const e of S.enemies) { if (!e.alive && e.dead < 99) e.dead++; if (e.flash > 0) e.flash--; }
  combat.step();
  contacts();
  for (const ev of combat.events()) onEvent(ev);
  // glide / pin effects end
  if (S.glide > 0 && --S.glide === 0) applyFeel(true);
  if (hero.grounded && S.glide > 0) { S.glide = 0; applyFeel(true); }
  // projectiles
  for (const s of S.shots) { s.x += s.vx; s.y += s.vy; s.life--; const hb = heroBox();
    if (s.live && Math.abs(s.x - hb.x) < 0.55 && Math.abs(s.y - hb.y) < 1.0) { const r = combat.hit(s.owner, "warrior"); s.live = false; s.life = Math.min(s.life, 8); fx("burst", s.x, s.y, { c: "#ffb347" }); } }
  S.shots = S.shots.filter((s) => s.life > 0);
  // pickups / interact
  S.prompt = "";
  for (const p of S.picks) { if (p.taken) continue; if (Math.abs(p.x / PPU - hero.x) < 0.9 && Math.abs(p.y - (hero.y - 0.6)) < 1.6) { S.prompt = "E — take " + (p.relic ? "Forgotten Bone Relic (+150 Mastery XP)" : p.xp ? "the XP ember cache (+" + p.xp + " XP)" : GNAME[p.gear]); if (pressed.use && !modal) takePick(p); } }
  if (!S.gate.open && Math.abs(LV.LEVER.x / PPU - hero.x) < 1.0 && Math.abs(hero.y - 0.95 - LV.LEVER.top) < 0.6 && !S.prompt) { S.prompt = "E — pull the rusted lever (raise the portcullis)"; if (pressed.use && !modal) { S.gate.open = true; sfx("clang"); cam.shake(0.3); toast("The cemetery bell tolls — the portcullis grinds open!", 160, "#ffd9a0"); checkpoint(); } }
  if (Math.abs(ANVIL_X / PPU - hero.x) < 1.4 && Math.abs(hero.y - 0.95 - ANVIL_Y) < 0.6 && !S.prompt) { S.prompt = "E — use The Old Sexton's Anvil (upgrade & loadout)"; if (pressed.use && !modal) { openModal("anvil"); healTo(100); checkpoint(); sfx("clang"); } }
  if (!S.sextonMet && Math.abs(ANVIL_X / PPU - hero.x) < 6 && ui.state() === "hud") { S.sextonMet = true; S.dlg = { who: "THE OLD SEXTON (a voice in the anvil-smoke)", lines: ["“Bones that walk still need tending. Feed my anvil your Mastery XP,", "and your scrap will remember every clean parry you ever made.”"], t: 300 }; openModal("dialogue"); }
  if (S.dlg && S.dlg.who.startsWith("THE OLD") && ui.state() === "dialogue" && --S.dlg.t <= 0) { ui.back(); S.dlg = null; }
  // zones
  const zx = toSX(hero.x); const z = ZONES.find((z) => zx >= z.x0 && zx < z.x1) || ZONES[0];
  if (z.id !== S.zone) { S.zone = z.id; if (z.id > S.zoneShown) { S.zoneShown = z.id; toast("Zone " + z.id + " — " + z.name, 200, "#ffd9a0"); checkpoint(); } }
  if (z.id === 2) { if (hero.y > 2.5) S.routeHigh = true; else if (hero.y < -0.5) S.routeLow = true; }
  // boss start
  if (!S.boss.started && zx > BOSS_X) { S.boss.started = true; S.boss.intro = 270; checkpoint();
    world.createBody({ name: "arenaGate", shape: "aabb", type: "static", mass: 0, x: ARENA.x / PPU - 0.3, y: 0, hw: 0.3, hh: 30 }); S.boss.wall = true; sfx("warn");
    S.dlg = { who: "THE MAUSOLEUM BULLY", boss: true, lines: ["“Who's gonna stop me — YOU?! You're that creaking skeleton from outside the mausoleum,", "from that little unmarked grave nobody ever visits!”"] }; openModal("dialogue"); }
  // knockdown UI data
  S.kdUI = down ? combat.read("warrior").kd : null;
  if (down && S.kdUI && combat.tick % 4 === 0 && S.kdUI.target - combat.tick < 3 && S.kdUI.target >= combat.tick) {}
  // camera
  cam.target(toSX(hero.x), camY(hero.y), { facing: S.face, vx: hero.vx * PPU, vy: -hero.vy * PPU });
  cam.step();
  for (const f of S.fx) f.t++; S.fx = S.fx.filter((f) => f.t < (f.life || 30));
  for (const t of S.toasts) t.t--; S.toasts = S.toasts.filter((t) => t.t > 0);
  if (S.feelT > 0) S.feelT--; if (S.hurtFlash > 0) S.hurtFlash--;
  // bone rattle footsteps soften as Composure grows
  if (hero.grounded && Math.abs(hero.vx) > 2 && S.t % 18 === 0) sfx(me.composure > 500 ? "softrattle" : "rattle");
}
function takePick(p) { p.taken = true; sfx("pickup");
  if (p.xp) { S.xp += p.xp; toast("XP ember cache! +" + p.xp + " Mastery XP", 140, "#ffe28a"); return; }
  if (p.relic) { S.xp += 150; S.relic = true; toast("Forgotten Bone Relic! +150 Mastery XP for the anvil", 200, "#ffe28a"); return; }
  S.owned[p.gear] = combat.give("warrior", p.gear); equipGear(p.gear);
  const f = S.feel; toast("Equipped " + GNAME[p.gear] + " — speed " + f.run + "%, jump " + f.jump + "%, poise " + f.poise, 220, "#bfe6a8"); }

function enemyThink(e) {
  if (!e.alive) { if (e.actor) e.actor.control({ x: 0, y: 0, jump: false }); return; }
  const r = combat.read(e.id); const T = e.T;
  if (e.type === "warden" && (!S.boss.started || S.boss.intro > 0)) { if (e.actor) e.actor.control({ x: 0, y: 0, jump: false }); return; }
  const dx = hero.x - e.x, d = Math.abs(dx); const dyF = (hero.y - HERO_HH) - (e.y - (T.fly ? 2.0 : T.h / 2)); const aggro = d < (e.type === "warden" ? 30 : e.type === "shade" ? 9 : 7.5) && Math.abs(dyF) < 3.2;
  let mx = 0;
  if (r.state === "idle" && aggro && e.stun <= 0) {
    e.face = dx > 0 ? 1 : -1;
    if (e.type === "shade") { const want = 6; mx = d < want - 1 ? -Math.sign(dx) : d > want + 1.5 ? Math.sign(dx) : 0; if (Math.abs(e.x + mx * T.speed / 60 - e.x0) < 4) e.x += mx * T.speed / 60; e.y = e.y0 + Math.sin(S.t / 40 + e.x0) * 0.3;
      if (--e.cd <= 0 && d < T.range) { combat.control(e.id, { attack: "cinder" }); e.cd = T.cd; } }
    else {
      let move = T.move;
      if (e.type === "warden") { const hp = r.hp / T.hp; S.boss.phase = hp > 0.6 ? 1 : hp > 0.3 ? 2 : 3;
        const roll = (S.t * 7 + e.cd * 13) % 10; move = S.boss.phase === 1 ? (roll < 6 ? "censer" : "shove") : (roll < 4 ? "flail" : roll < 8 ? "censer" : "shove"); }
      if (d > T.range * 0.85) mx = Math.sign(dx);
      if (mx) { const feet = e.y - T.h / 2, ahead = e.x + mx * (T.w / 2 + 0.15); if (groundTopAt(ahead, feet) < feet - 0.3 || solidAt(box(ahead, e.y + 0.1, 0.05, T.h / 2 - 0.15))) mx = 0; } // edge + wall stop: no walking off ledges into pits
      if (--e.cd <= 0 && d < T.range + 0.3 && Math.abs(dyF) < 1.0) { combat.control(e.id, { attack: move }); e.cd = T.cd * (e.type === "warden" && S.boss.phase === 3 ? 0.65 : 1) | 0; }
    }
  }
  if (e.stun > 0) e.stun--;
  if (e.kb) { e.kb *= 0.85; if (Math.abs(e.kb) < 0.05) e.kb = 0; }
  if (e.actor) { e.actor.control({ x: mx, y: 0, jump: false }); if (e.kb) { const feet = e.y - T.h / 2; if (groundTopAt(e.x + Math.sign(e.kb) * (T.w / 2 + 0.2), feet) >= feet - 0.3) e.actor.vx = e.kb * 6; else e.kb = 0; } }
}
function contacts() { // AABB vs AABB: weapon hitbox (drawn weapon length) vs enemy hurtbox; enemy attack box vs hero hurtbox
  const me = combat.read("warrior");
  if (me.state === "active" && me.move && me.move.kind === "attack") { const hb = heroAtkBox(me.move.id); S.atkBox = hb;
    for (const e of S.enemies) { if (!e.alive) continue; if (ov(hb, enemyBox(e))) { const hr = combat.hit("warrior", e.id); S.dbg = e.id + ":" + JSON.stringify(hr); } }
    for (const b of S.breaks) { if (b.broken) continue; const [w, h, xp] = LV.BREAK_SIZE[b.k]; if (ov(hb, [b.x / PPU - w / 2, b.top, b.x / PPU + w / 2, b.top + h])) { b.broken = true; S.breaksDone++; S.xp += xp; fx("burst", b.x / PPU, b.top + h / 2, { c: "#ffd56a", life: 26 }); fx("spark", b.x / PPU, b.top + h / 2, { c: "#e8c890", life: 22 }); sfx("thud"); toast("+" + xp + " XP embers", 50, "#ffe28a"); } }
    S.dbgA = (S.dbgA || 0) + 1; } else S.atkBox = null;
  S.eBoxes = [];
  for (const e of S.enemies) { if (!e.alive) continue; const r = combat.read(e.id); if (r.state !== "active" || !r.move || r.move.kind !== "attack") continue;
    if (r.move.id === "cinder") { if (r.move.t0 + MOVES.cinder.w === combat.tick - 1) { const tx = hero.x - e.x, ty = (hero.y) - e.y, L = Math.hypot(tx, ty) || 1, sp = Math.max(0.12, L / 40);
        S.shots.push({ owner: e.id, x: e.x - 0.3 * Math.sign(tx), y: e.y - 0.2, vx: tx / L * sp, vy: ty / L * sp, life: 46, live: true }); sfx("swing"); } continue; }
    const ab = enemyAtkBox(e, r.move.id); S.eBoxes.push(ab); if (ov(ab, heroHurt())) combat.hit(e.id, "warrior"); }
}
function separate() { // soft body separation: enemies never stack inside the hero's sprite (dodges still pass through), nor inside each other
  if (S.dodgeT <= 0) for (const e of S.enemies) { if (!e.alive || !e.actor) continue; const ew = e.T.w / 2, dx = e.x - hero.x, minD = HERO_HW + ew - 0.12;
    if (Math.abs(dx) < minD && Math.abs((e.y - e.T.h / 2) - (hero.y - HERO_HH)) < 1.0) { const dir = dx === 0 ? S.face : Math.sign(dx), push = Math.min(0.12, minD - Math.abs(dx)), nx = e.actor.x + dir * push, feet = e.actor.y - e.T.h / 2;
      if (!solidAt(box(nx, e.actor.y, ew, e.T.h / 2 - 0.01)) && groundTopAt(nx + dir * ew * 0.5, feet) >= feet - 0.3) e.actor.x = nx; else { const hx = hero.x - dir * push; if (!solidAt(box(hx, hero.y, HERO_HW, HERO_HH - 0.01))) hero.x = hx; } e.x = e.actor.x; } }
  const G = S.enemies.filter((e) => e.alive && e.actor);
  for (let i = 0; i < G.length; i++) for (let j = i + 1; j < G.length; j++) { const a = G[i], b = G[j], dx = b.x - a.x, minD = a.T.w / 2 + b.T.w / 2 - 0.2;
    if (Math.abs(dx) < minD && Math.abs(a.y - a.T.h / 2 - (b.y - b.T.h / 2)) < 0.5) { const p = Math.min(0.06, (minD - Math.abs(dx)) / 2), sg = dx === 0 ? 1 : Math.sign(dx);
      for (const [e, d] of [[a, -sg], [b, sg]]) { const nx = e.actor.x + d * p, feet = e.actor.y - e.T.h / 2; if (!solidAt(box(nx, e.actor.y, e.T.w / 2, e.T.h / 2 - 0.01)) && groundTopAt(nx, feet) >= feet - 0.3) { e.actor.x = nx; e.x = nx; } } } }
}
function hurtHero(dmg, dir, why) { if (S.iframes > 0 || S.dodgeT > 0) return false; const hp = combat.read("warrior").hp; healTo(Math.max(1, hp - dmg)); S.iframes = 50; S.hazardHits++; S.hurtFlash = 14;
  ui.vignette({ id: "hurt", color: "#8a0d12", strength: 0.7, ticks: 22 }); sfx("hurt"); cam.shake(0.4); fx("burst", hero.x, hero.y + 0.2, { c: "#ff9966" }); hero.vx = dir * 7; hero.vy = 7; if (why) toast(why, 80, "#ffb0a0"); return true; }
function censerBob() { const c = LV.CENSER, th = c.A * Math.sin(2 * Math.PI * S.t / c.T); return { th, x: c.px / PPU + Math.sin(th) * c.L, y: c.py - Math.cos(th) * c.L }; }
function setPieces() {
  if (S.iframes > 0) S.iframes--;
  const feet = hero.y - HERO_HH, hx = hero.x * PPU, B = S.bridge, BR = LV.BRIDGE;
  if (B.state === "idle" && hero.grounded && hx > BR.x0 - 20 && hx < BR.x1 + 20 && Math.abs(feet - B.top) < 0.05) { B.state = "shake"; B.t = 40; sfx("rattle"); }
  else if (B.state === "shake") { if (--B.t <= 0) { B.state = "fall"; B.vy = 0; sfx("break"); } }
  else if (B.state === "fall") { B.vy -= 0.012; B.top += B.vy; if (B.top < -2.4) { B.state = "gone"; B.t = 240; } }
  else if (B.state === "gone") { if (--B.t <= 0 && !(hx > BR.x0 - 40 && hx < BR.x1 + 40 && feet < BR.top + 2 && feet > BR.top - 3)) { B.state = "idle"; B.top = BR.top; } }
  BRB.y = B.state === "gone" ? -60 : B.top - 0.15;
  if (S.gate.open && S.gate.lift < 3.4) S.gate.lift = Math.min(3.4, S.gate.lift + 0.045); GTB.y = LV.GATE.h / 2 + S.gate.lift;
  const cb = censerBob(); S.censer = cb; const hb = heroHurt(), cx = Math.max(hb[0], Math.min(cb.x, hb[2])), cy = Math.max(hb[1], Math.min(cb.y, hb[3]));
  if (Math.hypot(cb.x - cx, cb.y - cy) < LV.CENSER.r) hurtHero(LV.CENSER.dmg, Math.sign(hero.x - cb.x) || -1, "The censer swings into you!");
  const SP = LV.SPIKES; if (hx > SP.x0 && hx < SP.x1 && feet < SP.y + SP.h - 0.05) { hurtHero(SP.dmg, 0, "The spiked grate bites! Back to safe footing."); fx("ring", hero.x, feet, { life: 24, c: "#ffb060" }); hero.x = S.safe.x; hero.y = S.safe.y; hero.vx = 0; hero.vy = 0; S.iframes = Math.max(S.iframes, 50); }
  if (hero.y < LV.FLOOR + 2) { hero.x = S.safe.x; hero.y = S.safe.y; hero.vx = hero.vy = 0; }
  if (hero.grounded && !(hx > BR.x0 - 30 && hx < BR.x1 + 30 && feet > 2) && !(hx > SP.x0 && hx < SP.x1 && feet < -2) && S.iframes <= 0) { const gl = groundTopAt(hero.x - 0.4, feet), gr = groundTopAt(hero.x + 0.4, feet); if (Math.abs(gl - feet) < 0.05 && Math.abs(gr - feet) < 0.05) S.safe = { x: hero.x, y: hero.y }; }
}
function onEvent(ev) {
  const e = enemyById(ev.who); const hx = hero.x, hy = hero.y;
  switch (ev.k) {
    case "telegraph": { const en = enemyById(ev.who); if (en) { en.tell = { color: ev.color, from: ev.from, to: ev.to };
        if (Math.abs(en.x - hero.x) < 9) { const dur = Math.max(12, ev.to - combat.tick + 6); ui.attend("tell", dur, ev.color === "red" ? "DODGE" : "PARRY"); if (ev.color === "red") ui.vignette({ id: "red-tell", strength: 0.85, ticks: dur });
          if (ui.raw && ui.states[ui.state()].interruptible && Math.abs(en.x - hero.x) < 7) ui.interrupt("enemy-swing"); } } if (ev.color === "red") sfx("warn"); else sfx("yellow"); break; }
    case "parried": if (ev.who === "warrior") { S.parries++; if (ev.clean) S.cleanParries++; const at = enemyById(ev.by); fx("spark", (hx + (at ? at.x : hx)) / 2, hy + 0.3, { c: "#fff4c0", life: 24 }); sfx("clang"); if (at) at.kb = Math.sign(at.x - hx) * 1.2; toast(ev.clean ? "PERFECT PARRY!" : "Parry!", 50, "#ffe9a0"); } break;
    case "parry-rejected": toast("RED tell — can't parry! DODGE!", 70, "#ff7a6a"); break;
    case "dodged": if (ev.who === "warrior") { S.dodges++; if (ev.clean) toast("Clean dodge!", 40, "#bde3ff"); } break;
    case "dodge": if (ev.who === "warrior") { S.dodgeT = 7; sfx("dodge"); } break;
    case "guarded": if (ev.who === "warrior") { fx("spark", hx + S.face * 0.5, hy + 0.2, { c: "#d9c38a" }); sfx("clang"); } break;
    case "unblockable": if (ev.who === "warrior") toast("Unblockable RED smash!", 60, "#ff7a6a"); break;
    case "hit": if (ev.who === "warrior") { S.lastHitBy = ev.by + "/" + ev.move; S.hurtFlash = 14; ui.vignette({ id: "hurt", color: "#8a0d12", strength: Math.min(1, 0.45 + ev.dmg / 40), ticks: 22 }); if (ui.states[ui.state()].interruptible) ui.interrupt("enemy-hit"); sfx("hurt"); cam.shake(0.35 + ev.dmg / 60); fx("burst", hx, hy + 0.2, { c: "#ff9966" }); }
      else if (e) { e.flash = 8; e.kb = Math.sign(e.x - hx) * (ev.dmg > 15 ? 1.6 : 0.8); fx("spark", e.x, e.y + 0.2, { c: "#fff2c8" }); sfx(equippedGear("weapon") === "rusted-bell-clapper" ? "thud" : "hit"); if (ev.dmg > 15) cam.shake(0.3); } break;
    case "posturebreak": if (e) { toast(ETYPE[e.type] && e.type === "warden" ? "The Warden is STAGGERED — punish him!" : "Posture broken!", 60, "#ffd36a"); sfx("break"); } break;
    case "knockdown": if (ev.who === "warrior") { ui.interrupt("knockdown"); ui.attend("heart", 200, ev.mode === "bone-scramble" ? "BONE SCRAMBLE" : "COMPOSURE SNAP"); toast(ev.mode === "bone-scramble" ? "KNOCKED DOWN — Bone Scramble! Mash ATTACK on the rattles!" : "KNOCKED DOWN — Composure Snap: press ATTACK on the heartbeat!", 160, "#ffb0a0"); sfx("break"); } break;
    case "bone": sfx("rattle"); break;
    case "heartbeat": sfx("beat"); break;
    case "comeback": if (ev.who === "warrior") { ui.attend("heart", 1, null); toast(ev.mode === "composure-snap" ? "COMPOSURE SNAP! The Heart of the Warrior!" : "Up again — scrambled back to your feet!", 110, "#ffe28a"); cam.shake(0.3); } break;
    case "hitstop": S.hitstop = Math.min(ev.ticks, 10); break;
    case "tierup": toast(GNAME[ev.gear] + " rose " + ev.from.toUpperCase() + " → " + ev.to.toUpperCase() + (ev.unlocked.length ? " — unlocked " + ev.unlocked.join(", ") : ""), 260, "#ffe28a"); sfx("tier"); applyFeel(); break;
    case "effect": if (ev.who === "warrior" && ev.effect) { const k = ev.effect.kind;
        if (k === "glide") { const p = combat.physics("warrior", PHYS_BASE).patch; hero.set({ gravity: p.gravity * ev.effect.gravityMul, fallMax: ev.effect.fallMax }); S.glide = ev.to - ev.from + 1; fx("glide", hx, hy, { life: 40 }); }
        if (k === "pin") { S.pin = ev.effect.hold; toast("Wall-pin! Picket jammed into the stone", 60); sfx("clang"); }
        if (k === "slam") { sfx("thud"); cam.shake(0.7); fx("ring", hx + S.face * 0.6, 0.1, { life: 30, c: "#ffcf7a" }); for (const en of S.enemies) if (en.alive && Math.abs(en.x - hx) < ev.effect.radius && Math.abs(en.y - hy) < 2.5) { en.stun = ev.effect.stun; en.kb = Math.sign(en.x - hx) * 2; en.flash = 10; } } } break;
    case "combo": if (ev.who === "warrior") toast("Combo: " + ev.combo + "!", 60, "#ffe9a0"); break;
    case "hp0": if (ev.who === "warrior") { if (window.__deaths) window.__deaths.push(S.zone + ":" + (S.lastHitBy || "?")); S.mode = "dying"; S.dead = 90; sfx("die"); } else if (e && e.alive) { e.alive = false; e.dead = 1; S.kills++; S.xp += e.T.xp; sfx("die"); if (e.T.xp) toast("+" + e.T.xp + " Mastery XP", 60, "#c8e6a0");
        if (e.type === "warden") { S.boss.done = true; S.mode = "victory"; S.final = { ticks: S.runTicks }; if (ui.state() !== "hud") ui.go("hud"); ui.go("victory"); } } break;
  }
}
function respawn() { S.deaths++; const c = S.ckpt; combat.restore(c.snap); healTo(100); hero.x = c.x; hero.y = c.y; hero.vx = hero.vy = 0;
  S.enemies.forEach((e, i) => { e.alive = c.alive[i]; e.dead = e.alive ? 0 : 99; e.tell = null; e.stun = 0; e.kb = 0; if (e.alive) { e.x = e.x0; e.y = e.y0; if (e.actor) { e.actor.x = e.x0; e.actor.y = e.y0; e.actor.vx = 0; e.actor.vy = 0; } } }); S.iframes = 40;
  if (S.boss.started && !S.boss.done) { S.boss.intro = 60; }
  S.shots = []; S.mode = "play"; applyFeel(true); toast("You rise again from the grave dirt…", 140); }

// ---------- panels: loadout & anvil ----------
const ORDER = ["bent-fence-picket", "rusted-bell-clapper", "oak-barrel-buckler", "tattered-banner-cloak", "tin-bucket-helm"];
function pourXP(g) { // optimistic, idempotent: applies on frame 1; createUI3 refuses a same-group repeat inside 12 ticks (no double-spend)
  const amt = Math.min(100, S.xp); if (amt <= 0) { toast("No Mastery XP left — earn more by fighting clean!", 90); return { ok: false, reason: "empty" }; }
  const before = { snap: combat.snapshot(), xp: S.xp };
  const r = ui.act("pour:" + g + ":" + ui.now(), { group: "pour:" + g, apply: () => { S.xp -= amt; combat.upgrade("warrior", S.owned[g], amt); S.anvilFlash = 26; S.anvilMsg = 90; fx("spark", ANVIL_X / PPU, ANVIL_Y + 0.9, { c: "#ffd56a", life: 26 }); sfx("clang"); for (const ev of combat.events()) onEvent(ev); },
    undo: () => { combat.restore(before.snap); S.xp = before.xp; applyFeel(true); } });
  if (r.ok) ui.resolve(r.id, true); else if (r.reason === "guard") toast("Steady… the iron is still ringing", 40, "#d8c8a0");
  return r; }
function panelInput(tapped) {
  const st = ui.state(), list = ORDER.filter(owns);
  if (st === "dialogue") { if (pressed.use || pressed.attack || pressed.esc || tapped.includes("dialogue-next")) { if (S.dlg && S.dlg.boss) S.boss.intro = 1; else { ui.back(); S.dlg = null; } } return; }
  if (st === "victory") return;
  if (st === "loadout" || st === "anvil") ui.items(st, list.length + (st === "anvil" ? 1 : 0) || 1);
  for (const b of tapped) { const m = /-row(d)$/.exec(b); if (m) { if (ui.focus() === +m[1]) pressed.attack = st === "anvil" ? true : (pressed.parry = true, false); ui.focus(+m[1]); } }
  if (pressed.esc || pressed.gear || (st === "loadout" && (pressed.g5 || pressed.use)) || tapped.includes("loadout-close")) { ui.input("cancel"); return; }
  if (st === "anvil" && (pressed.use || tapped.includes("anvil-leave"))) { ui.back(); toast("The anvil cools. The Mausoleum Gate waits to the east.", 160); return; }
  if (pressed.down) ui.input("down"); if (pressed.jump) ui.input("up");
  if (pressed.g1) cycleWeapon(); if (pressed.g2) toggleSlot("oak-barrel-buckler"); if (pressed.g3) toggleSlot("tattered-banner-cloak"); if (pressed.g4) toggleSlot("tin-bucket-helm");
  const g = list[ui.focus()];
  if (st === "anvil" && !g && (pressed.attack || pressed.parry)) { ui.back(); return; } // "Leave" row
  if (!g) return;
  if (pressed.parry || pressed.right || pressed.left || tapped.includes("anvil-equip") || tapped.includes("loadout-equip")) toggleSlot(g);
  if (st === "anvil" && (pressed.attack || tapped.includes("anvil-pour"))) pourXP(g);
}
function pauseInput(tapped) {
  for (const b of tapped) { const m = /^pause-row(d)$/.exec(b); if (m) { ui.focus(+m[1]); pressed.attack = true; } }
  if (pressed.esc || pressed.pause) { ui.back(); return; }
  if (pressed.down) ui.input("down"); if (pressed.jump) ui.input("up");
  if (pressed.attack || pressed.use) { const f = ui.focus(); if (f === 0) ui.back(); else if (f === 1) newGame(); else { audioOn = !audioOn; } }
}

// ---------- render ----------
function drawImg(img, x, y, w, h, flip) { if (!img) return; if (flip) { ctx.save(); ctx.translate(x + w, y); ctx.scale(-1, 1); ctx.drawImage(img, 0, 0, w, h); ctx.restore(); } else ctx.drawImage(img, x, y, w, h); }
const POSE_ANCH = { // sprite-space (260 px tall) anchors: skull centre, front fist, back fist, back shoulder, weapon angle
  "hero-idle": { skull: [84, 24], ff: [128, 68], bf: [63, 90], sh: [47, 62], ang: -1.0 },
  "hero-run": { skull: [112, 24], ff: [160, 90], bf: [75, 105], sh: [70, 60], ang: -0.55 },
  "hero-punch": { skull: [101, 24], ff: [193, 64], bf: [60, 98], sh: [58, 60], ang: 0.02 },
  "hero-guard": { skull: [91, 24], ff: [129, 64], bf: [99, 80], sh: [42, 62], ang: -1.35 } };
const TIERCOL = ["#b0704a", "#c9ccd2", "#e9eef8", "#ffd56a"];
function heroPose(me) {
  if (me.state === "knockdown") return "down";
  if (me.move && me.move.kind === "attack") return me.state === "windup" ? "hero-guard" : "hero-punch";
  if (me.move && me.move.kind === "parry") return "hero-guard"; if (me.guard) return "hero-guard";
  if (me.move && me.move.kind === "skill") return "hero-punch";
  if (!hero.grounded) return "hero-run";
  if (Math.abs(hero.vx) > 0.6) return (Math.floor(S.t / 9) % 2) ? "hero-run" : "hero-idle";
  return "hero-idle";
}
function drawHero() {
  const me = combat.read("warrior"); const pose = heroPose(me); const sx = toSX(hero.x), feet = toSY(hero.y - 0.95);
  const flip = S.face < 0; const bob = hero.grounded && Math.abs(hero.vx) > 0.6 ? Math.abs(Math.sin(S.t / 4.5)) * 3 : Math.sin(S.t / 30) * 1.2;
  ctx.save();
  if (S.dodgeT > 0 || (S.ckpt && me.state === "active" && me.move && me.move.kind === "dodge")) ctx.globalAlpha = 0.55;
  // contact shadow
  ctx.fillStyle = "rgba(0,0,0,0.38)"; ctx.beginPath(); ctx.ellipse(sx, toSY(Math.max(LV.FLOOR, groundTopAt(hero.x, hero.y - 0.95))) + 2, 34, 8, 0, 0, 7); ctx.fill();
  if (pose === "down") { ctx.translate(sx, feet - 18); ctx.rotate(flip ? 1.45 : -1.45); const img = A["hero-idle"]; ctx.drawImage(img, -img.width * HK / 2, -img.height * HK / 2, img.width * HK, img.height * HK); ctx.restore(); return; }
  const img = A[pose]; const w = img.width * HK, h = img.height * HK; const ox = sx - w / 2, oy = feet - h - bob + 4;
  const an = POSE_ANCH[pose];
  ctx.translate(flip ? sx * 2 : 0, 0); ctx.scale(flip ? -1 : 1, 1); // mirror around hero x
  const P = (p) => [ox + p[0] * HK, oy + p[1] * HK];
  const glowOf = (g) => { const pi = pieceInfo(g); const t = pi ? TIERS.indexOf(pi.tier) : 0; return t; };
  const glow = (t) => { if (t > 0) { ctx.shadowColor = TIERCOL[t]; ctx.shadowBlur = 6 + t * 6; } else ctx.shadowBlur = 0; };
  // cloak (behind body)
  const cloak = equippedGear("cloak");
  if (cloak) { const [cx, cy] = P(an.sh); const sway = Math.max(-0.35, Math.min(0.5, -hero.vx * 0.045 * S.face)) + Math.sin(S.t / 12) * 0.05 + (S.glide ? 0.6 : 0);
    ctx.save(); glow(glowOf(cloak)); ctx.translate(cx + 4, cy - 6); ctx.rotate(0.12 + sway); const ci = A["gear-cloak"]; const cw = 92 * HK * 1.25, ch = cw * ci.height / ci.width; ctx.drawImage(ci, -cw * 0.62, -6, cw, ch * (S.glide ? 0.9 : 1)); ctx.restore(); }
  ctx.drawImage(img, ox, oy, w, h);
  // helm
  const helm = equippedGear("head");
  if (helm) { const [hx, hy] = P(an.skull); const hi = A["gear-helm"]; const hw = 78 * HK * 1.02, hh = hw * hi.height / hi.width; ctx.save(); glow(glowOf(helm)); ctx.drawImage(hi, hx - hw * 0.5, hy - hh * 0.78, hw, hh); ctx.restore(); }
  // weapon in front fist
  const wpn = equippedGear("weapon");
  if (wpn) { const [fx0, fy0] = P(an.ff); let ang = an.ang; const isClap = wpn === "rusted-bell-clapper";
    if (me.move && me.move.kind === "attack") ang = me.state === "windup" ? (isClap ? -2.3 : -1.6) : me.state === "active" ? (isClap ? 0.55 : 0.0) : (isClap ? 0.9 : 0.2);
    const wi = isClap ? A["gear-clapper"] : A.picketR; const L = (isClap ? 150 : 205) * HK * 1.15, H = L * wi.height / wi.width;
    ctx.save(); glow(glowOf(wpn)); ctx.translate(fx0, fy0); ctx.rotate(ang); ctx.drawImage(wi, -L * 0.22, -H / 2, L, H); ctx.restore(); }
  // buckler on the back fist (front layer)
  const off = equippedGear("offhand");
  if (off) { const [bx, by] = P(me.guard || (me.move && me.move.kind === "parry") ? an.ff : an.bf); const bi = A["gear-buckler"]; const bw = 70 * HK * 1.25; ctx.save(); glow(glowOf(off)); ctx.drawImage(bi, bx - bw / 2 - 4, by - bw / 2, bw, bw); ctx.restore(); }
  ctx.restore();
}
function drawEnemy(e) {
  const T = e.T, img = A[T.img]; if (!img) return; const r = combat.read(e.id); const gy0 = toSY(Math.max(LV.FLOOR, groundTopAt(e.x, e.y - (T.fly ? 0 : T.h / 2))));
  if (!e.alive && e.dead > 70) return; // fade is tick-driven (stepGame), never render-driven
  const w = img.width * T.k, h = img.height * T.k; const sx = toSX(e.x); const feet = T.fly ? toSY(e.y) + h * 0.45 : toSY(e.y - T.h / 2) + 4;
  let lunge = 0, lean = 0; if (r.state === "windup") lean = -0.06 * e.face; if (r.state === "active") lunge = 16 * e.face;
  const wob = r.state === "staggered" ? Math.sin(S.t / 2) * 0.06 : 0;
  ctx.save(); if (!e.alive) { ctx.globalAlpha = Math.max(0, 1 - e.dead / 70); }
  if (!T.fly) { ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.beginPath(); ctx.ellipse(sx, gy0 + 2, w * 0.35, 10, 0, 0, 7); ctx.fill(); }
  else { ctx.fillStyle = "rgba(255,170,60,0.10)"; ctx.beginPath(); ctx.ellipse(sx, gy0 + 2, 50, 8, 0, 0, 7); ctx.fill(); }
  ctx.translate(sx + lunge, feet + (e.alive ? 0 : e.dead * 0.6)); ctx.rotate(lean + wob);
  const tell = e.tell && combat.tick <= e.tell.to + 1 && e.alive ? e.tell : null;
  if (tell) { const pulse = 0.5 + 0.5 * Math.sin(S.t / 3); ctx.shadowColor = tell.color === "red" ? "rgba(255,40,30,0.95)" : "rgba(255,210,60,0.95)"; ctx.shadowBlur = 16 + pulse * 18; }
  if (e.flash > 0) { ctx.filter = "brightness(2)"; }
  const flip = T.faceR ? e.face < 0 : e.face > 0;
  drawImg(img, -w / 2, -h, w, h, flip); ctx.filter = "none"; ctx.shadowBlur = 0;
  ctx.restore();
  if (tell) { const yTop = feet - h - 22; const col = tell.color === "red" ? "#ff3b2f" : "#ffd23c";
    ctx.save(); ctx.fillStyle = col; ctx.strokeStyle = "#160a06"; ctx.lineWidth = 4; ctx.font = "bold 40px Georgia"; ctx.textAlign = "center"; ctx.strokeText("!", sx, yTop); ctx.fillText("!", sx, yTop);
    ctx.globalAlpha = 0.85; ctx.lineWidth = 4; ctx.strokeStyle = col; ctx.beginPath(); ctx.ellipse(sx + e.face * 30, gy0 + 2, 70, 14, 0, 0, 7); ctx.stroke();
    ctx.font = "bold 13px Georgia"; ctx.fillText(tell.color === "red" ? "DODGE" : "PARRY", sx, yTop + 18); ctx.restore(); }
  if (e.alive && (r.hp < T.hp || e.type === "warden") && e.type !== "warden") { ctx.fillStyle = "#1b0f0f"; ctx.fillRect(sx - 30, feet - h - 8, 60, 5); ctx.fillStyle = "#c8443a"; ctx.fillRect(sx - 30, feet - h - 8, 60 * r.hp / T.hp, 5); }
  if (e.stun > 0 && e.alive) { ctx.fillStyle = "#ffe28a"; ctx.font = "16px Georgia"; ctx.textAlign = "center"; ctx.fillText("✦ stunned ✦", sx, feet - h - 14); }
}
function drawAnvil() { const x = ANVIL_X, y = toSY(ANVIL_Y); ctx.save();
  const g = ctx.createRadialGradient(x, y - 40, 5, x, y - 40, 120); g.addColorStop(0, "rgba(255,170,70,0.45)"); g.addColorStop(1, "rgba(255,120,40,0)"); ctx.fillStyle = g; ctx.fillRect(x - 130, y - 170, 260, 180);
  if (A["slab-short"]) ctx.drawImage(A["slab-short"], x - 46, y - 46, 92, 46);
  ctx.fillStyle = "#2b2a30"; ctx.strokeStyle = "#0d0c10"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - 58, y - 78); ctx.lineTo(x + 52, y - 78); ctx.quadraticCurveTo(x + 82, y - 76, x + 92, y - 66); ctx.lineTo(x + 40, y - 60); ctx.lineTo(x + 26, y - 46); ctx.lineTo(x - 26, y - 46); ctx.lineTo(x - 36, y - 60); ctx.lineTo(x - 58, y - 62); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "rgba(255,190,110,0.5)"; ctx.fillRect(x - 54, y - 78, 100, 4);
  ctx.fillStyle = "#e9c88a"; ctx.font = "italic 15px Georgia"; ctx.textAlign = "center"; ctx.fillText("The Old Sexton's Anvil", x, y - 96); ctx.restore(); }
// ---------- v0.4 terrain + set-pieces (painted via level-stage1.js) ----------
function drawWorld(view) { const t = LW.raw().t;
  for (const b of LV.BACKWALLS) PT.backwall(b, view, t);
  for (const b of LV.BLOCKS) PT.block(b, view);
  for (const [n, x, top] of PROPS) { if (n !== "lamp-post" || x < view.left - 300 || x > view.left + VW + 300) continue; ctx.save(); ctx.translate(x, toSY(top) + 2); ctx.scale(1, 0.25); const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 260); g.addColorStop(0, "rgba(255,176,80,0.42)"); g.addColorStop(1, "rgba(255,150,60,0)"); ctx.fillStyle = g; ctx.fillRect(-260, -260, 520, 520); ctx.restore(); }
  for (const [n, x, top] of PROPS) { if (x < view.left - 300 || x > view.left + VW + 300) continue; const im = A[n]; ctx.drawImage(im, x - im.width / 2, toSY(top) + 6 - im.height, im.width, im.height); }
  for (const o of LV.ONEWAYS) PT.oneway(o, view);
}
function drawSetPieces(view) { const t = LW.raw().t, B = S.bridge, BR = LV.BRIDGE;
  if (B.state !== "gone") { const y = toSY(B.top), sh = B.state === "shake" ? Math.sin(S.t * 1.9) * 2.5 : 0, im = A["slab-long"], n = Math.ceil((BR.x1 - BR.x0) / 80);
    for (let i = 0; i < n; i++) { const x = BR.x0 + i * (BR.x1 - BR.x0) / n, w = (BR.x1 - BR.x0) / n + 2, drop = B.state === "fall" ? (BR.top - B.top) * PPU * (0.6 + 0.15 * i) - (BR.top - B.top) * PPU : 0; ctx.save(); ctx.translate(x + w / 2 + sh, y + 10 + drop); if (B.state === "fall") ctx.rotate((i - n / 2) * 0.04 * (BR.top - B.top)); ctx.drawImage(im, -w / 2, -14, w, 30); ctx.restore(); }
    if (B.state === "shake") { ctx.fillStyle = "rgba(200,190,170,0.6)"; for (let i = 0; i < 6; i++) ctx.fillRect(BR.x0 + ((S.t * 13 + i * 47) % (BR.x1 - BR.x0)), y + 22 + ((S.t + i * 9) % 30), 3, 3); } }
  PT.spikes(LV.SPIKES, view);
  PT.gate(LV.GATE, S.gate.lift, LV.LEVER, S.gate.open, t);
  for (const b of S.breaks) if (b.x > view.left - 100 && b.x < view.left + VW + 100) PT.breakable(b.k, b.x, b.top, b.broken, t);
  const c = S.censer || censerBob(); if (LV.CENSER.px > view.left - 300 && LV.CENSER.px < view.left + VW + 300) { ctx.save(); ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.beginPath(); ctx.ellipse(toSX(c.x), toSY(-2.0) + 2, 26, 6, 0, 0, 7); ctx.fill(); ctx.restore(); PT.censer(LV.CENSER, c.th, t); }
}
function drawHitboxes(Lp) { ctx.setTransform(...Lp); ctx.save(); ctx.lineWidth = 2;
  const R = (b, col, dash) => { ctx.setLineDash(dash ? [6, 4] : []); ctx.strokeStyle = col; ctx.strokeRect(b[0] * PPU, toSY(b[3]), (b[2] - b[0]) * PPU, (b[3] - b[1]) * PPU); };
  for (const k of LV.BLOCKS) R([k[0] / PPU, Math.max(k[3], k[2] - 6), k[1] / PPU, k[2]], "#00e5ff");
  if (S.bridge.state !== "gone") R([LV.BRIDGE.x0 / PPU, S.bridge.top - 0.3, LV.BRIDGE.x1 / PPU, S.bridge.top], "#00e5ff");
  R([LV.GATE.x / PPU - 0.15, S.gate.lift, LV.GATE.x / PPU + 0.15, S.gate.lift + LV.GATE.h], "#00e5ff");
  for (const o of LV.ONEWAYS) R([o[0] / PPU, o[2] - 0.24, o[1] / PPU, o[2]], "#7dff3a");
  R([LV.SPIKES.x0 / PPU, LV.SPIKES.y, LV.SPIKES.x1 / PPU, LV.SPIKES.y + LV.SPIKES.h], "#ff9a1f");
  const c = S.censer || censerBob(); ctx.setLineDash([]); ctx.strokeStyle = "#ff9a1f"; ctx.beginPath(); ctx.arc(toSX(c.x), toSY(c.y), LV.CENSER.r * PPU, 0, 7); ctx.stroke();
  for (const b of S.breaks) if (!b.broken) { const [w, h] = LV.BREAK_SIZE[b.k]; R([b.x / PPU - w / 2, b.top, b.x / PPU + w / 2, b.top + h], "#ff9a1f", true); }
  R(heroHurt(), "#39ff6a");
  for (const e of S.enemies) if (e.alive) { R(enemyBox(e), "#ffe23a"); const r = combat.read(e.id); if (e.tell && combat.tick <= e.tell.to + 1 && r.move && r.move.id !== "cinder") R(enemyAtkBox(e, r.move.id), "#ff2a2a", r.state !== "active"); }
  if (S.atkBox) R(S.atkBox, "#ff2a2a"); for (const b of S.eBoxes || []) R(b, "#ff2a2a");
  for (const q of S.shots) if (q.live) { ctx.setLineDash([]); ctx.strokeStyle = "#ff2a2a"; ctx.beginPath(); ctx.arc(toSX(q.x), toSY(q.y), 18, 0, 7); ctx.stroke(); }
  ctx.restore(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  const items = [["#00e5ff", "solid"], ["#7dff3a", "one-way"], ["#ff9a1f", "hazard/brk"], ["#39ff6a", "hero"], ["#ffe23a", "enemy"], ["#ff2a2a", "weapon/tell"]];
  ctx.fillStyle = "rgba(8,6,12,0.85)"; ctx.fillRect(250, VH - 112, 700, 30); ctx.font = "bold 12px monospace"; ctx.textAlign = "left"; items.forEach(([c, l], i) => { ctx.fillStyle = c; ctx.fillRect(260 + i * 114, VH - 102, 12, 12); ctx.fillText(l, 276 + i * 114, VH - 92); });
}
// ---------- 4-layer painted parallax ----------
function mirrorTile(img, w, h) { const c = document.createElement("canvas"); c.width = w * 2; c.height = h; const x = c.getContext("2d"); x.drawImage(img, 0, 0, w, h); x.translate(w * 2, 0); x.scale(-1, 1); x.drawImage(img, 0, 0, w, h); return c; }
function tinted(img, col) { const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; const x = c.getContext("2d"); x.drawImage(img, 0, 0); x.globalCompositeOperation = "source-atop"; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height); return c; }
function fadeSide(c, right) { const x = c.getContext("2d"); x.globalCompositeOperation = "destination-in"; const g = x.createLinearGradient(0, 0, c.width, 0);
  if (right) { g.addColorStop(0, "#000"); g.addColorStop(0.7, "#000"); g.addColorStop(1, "rgba(0,0,0,0)"); } else { g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(0.3, "#000"); g.addColorStop(1, "#000"); } x.fillStyle = g; x.fillRect(0, 0, c.width, c.height); return c; }
function fadeBottom(img, s, frac) { const w = Math.round(img.width * s), h = Math.round(img.height * s); const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"); x.drawImage(img, 0, 0, w, h);
  x.globalCompositeOperation = "destination-in"; const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#000"); g.addColorStop(1 - frac, "#000"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, w, h); return c; }
function segment(img, sx0, sx1, s) { const w = Math.round((sx1 - sx0) * s), h = Math.round(img.height * s); const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"); x.drawImage(img, sx0, 0, sx1 - sx0, img.height, 0, 0, w, h);
  x.globalCompositeOperation = "destination-in"; const g = x.createLinearGradient(0, 0, w, 0); const e = Math.min(0.12, 26 / w); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(e, "#000"); g.addColorStop(1 - e, "#000"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, w, h);
  const v = x.createLinearGradient(0, 0, 0, h); v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(0.07, "#000"); v.addColorStop(1, "#000"); x.fillStyle = v; x.fillRect(0, 0, w, h); return c; }
const LY = { ridgeY: 434, cryptS: 0.72, cryptBase: 335, foreS: 0.42, groundS: 0.42, groundLip: 23, ledgeS: 0.30, ledgeLip: 22, skyX: -1494, skyY: -40 };
// 4layer-v2: crypt object columns in layer3-crypts-v2.png (cut at transparent gaps, never through a silhouette)
const CRYPT_COLS = [[41, 246], [296, 380], [451, 560], [620, 834], [886, 1078], [1134, 1236]];
function cutSeg(img, sx0, sx1, s, flip) { const m = 18; sx0 = Math.max(0, sx0 - m); sx1 = Math.min(img.width, sx1 + m); const w = Math.round((sx1 - sx0) * s), h = Math.round(img.height * s);
  const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"); if (flip) { x.translate(w, 0); x.scale(-1, 1); } x.drawImage(img, sx0, 0, sx1 - sx0, img.height, 0, 0, w, h);
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = "destination-in"; const g = x.createLinearGradient(0, 0, w, 0); const e = Math.min(0.2, 16 / w); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(e, "#000"); g.addColorStop(1 - e, "#000"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, w, h); return c; }
function scaled(img, s) { const c = document.createElement("canvas"); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); return c; }
function buildLayers() {
  A.ridgeTile = A["layer2-ridge-v2"]; // seamless non-mirrored strip (cross-faded at hill-only columns)
  const c = A["layer3-crypts-v2"], K = CRYPT_COLS, S_ = LY.cryptS;
  A.cryptSegs = [cutSeg(c, ...K[0], S_), cutSeg(c, ...K[1], S_), cutSeg(c, ...K[4], S_), cutSeg(c, ...K[2], S_), cutSeg(c, ...K[3], S_), cutSeg(c, ...K[5], S_), cutSeg(c, ...K[2], S_, true), cutSeg(c, ...K[0], S_, true), cutSeg(c, ...K[1], S_), cutSeg(c, ...K[4], S_, true)];
  const f = A["layer4-fore-strip"]; A.foreTile = mirrorTile(f, f.width * LY.foreS, f.height * LY.foreS);
  A.groundTile = scaled(A["ground-v2"], LY.groundS);
  const L = A["ledge-v2"], s = LY.ledgeS, cap = 150; A.ledgeL = cutRaw(L, 0, cap, s); A.ledgeM = cutRaw(L, cap, L.width - cap, s); A.ledgeR = cutRaw(L, L.width - cap, L.width, s);
}
function cutRaw(img, sx0, sx1, s) { const w = Math.round((sx1 - sx0) * s), h = Math.round(img.height * s); const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").drawImage(img, sx0, 0, sx1 - sx0, img.height, 0, 0, w, h); return c; }
function drawLedge(x0, x1, top) { // thick mossy Gothic stone ledge with carved corbel underside (no legs)
  const y = top - Math.round(LY.ledgeLip * LY.ledgeS) - 2, Lw = A.ledgeL.width, Rw = A.ledgeR.width, w = x1 - x0;
  const lw = Math.min(Lw, w / 2), rw = Math.min(Rw, w / 2);
  ctx.drawImage(A.ledgeL, 0, 0, lw, A.ledgeL.height, x0, y, lw, A.ledgeL.height);
  for (let x = x0 + lw; x < x1 - rw; x += A.ledgeM.width) { const ww = Math.min(A.ledgeM.width, x1 - rw - x); ctx.drawImage(A.ledgeM, 0, 0, ww, A.ledgeM.height, x, y, ww, A.ledgeM.height); }
  ctx.drawImage(A.ledgeR, Rw - rw, 0, rw, A.ledgeR.height, x1 - rw, y, rw, A.ledgeR.height);
}
const layerLeft = (view, fx) => (view.left + VW / 2) * fx - VW / 2;   // layer-space x at the screen's left edge
function tileX(img, L, view, fx, y, pad) { const W = img.width, lx = layerLeft(view, fx) - pad; for (let x = Math.floor(lx / W) * W; x < lx + VW + 2 * pad; x += W) ctx.drawImage(img, x, y); }
function drawSky(L, view) { // Layer 1 — far sky, one moon, distant gothic castle (0.10x)
  ctx.setTransform(1, 0, 0, 1, 0, 0); const sg = ctx.createLinearGradient(0, 0, 0, VH); sg.addColorStop(0, "#0a0b22"); sg.addColorStop(1, "#1e2448"); ctx.fillStyle = sg; ctx.fillRect(0, 0, VW, VH);
  ctx.setTransform(...L.sky); const sk = A["layer1-sky-v2"]; ctx.drawImage(sk, LY.skyX, LY.skyY, sk.width * 1.06, sk.height * 1.06);
  ctx.setTransform(1, 0, 0, 1, 0, 0); const hz = ctx.createLinearGradient(0, 300, 0, VH); hz.addColorStop(0, "rgba(60,72,130,0)"); hz.addColorStop(1, "rgba(60,72,130,0.35)"); ctx.fillStyle = hz; ctx.fillRect(0, 300, VW, VH - 300); }
function drawRidge(L, view) { // Layer 2 — mid-far mausoleum ridge + weeping willows (0.35x)
  ctx.setTransform(...L.ridge); tileX(A.ridgeTile, L, view, PAR.ridge, LY.ridgeY, 40);
  ctx.setTransform(1, 0, 0, 1, 0, 0); const m = ctx.createLinearGradient(0, 420, 0, 640); m.addColorStop(0, "rgba(40,48,96,0)"); m.addColorStop(1, "rgba(40,48,96,0.42)"); ctx.fillStyle = m; ctx.fillRect(0, 420, VW, VH - 420); }
const CRYPT_GAPS = [150, 230, 120, 260, 180, 300, 140, 210, 260, 190];
function drawCrypts(L, view) { // Layer 3 — near-mid crypt walls, arches, angels, lanterns, mist (0.68x)
  ctx.setTransform(...L.crypts); const segs = A.cryptSegs; let period = 0; segs.forEach((g, i) => (period += g.width + CRYPT_GAPS[i]));
  const lx = layerLeft(view, PAR.crypts) - 60; const y = (g) => GY - 6 - Math.round(LY.cryptBase * LY.cryptS);
  for (let base = Math.floor(lx / period) * period; base < lx + VW + 120; base += period) { let x = base; segs.forEach((g, i) => { ctx.drawImage(g, x, y(g)); x += g.width + CRYPT_GAPS[i]; }); }
  ctx.setTransform(1, 0, 0, 1, 0, 0); const t = (S ? S.t : 0); ctx.globalAlpha = 0.5;
  for (let i = 0; i < 4; i++) { const fxp = ((i * 420 - t * (0.25 + i * 0.05) - view.left * 0.75) % 1680 + 1680) % 1680 - 200; ctx.save(); ctx.translate(fxp, 610); ctx.scale(1, 0.22); const g = ctx.createRadialGradient(0, 0, 10, 0, 0, 340); g.addColorStop(0, "rgba(110,120,170,0.5)"); g.addColorStop(1, "rgba(110,120,170,0)"); ctx.fillStyle = g; ctx.fillRect(-340, -340, 680, 680); ctx.restore(); }
  ctx.globalAlpha = 1; }
function drawFore(L, view) { // Layer 4b — foreground framing (1.28x), only below the knees and the top band
  ctx.setTransform(...L.fore); const fy = VH + 4 - A.foreTile.height; tileX(A.foreTile, L, view, PAR.fore, fy, 80);
}
function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const L = {}; for (const l of cam.layers({ snap: true })) { const m = l.matrix.slice(); if (l.id !== "play") m[5] = 0; L[l.id] = m; } const view = cam.view();
  if (ONLY) { ctx.fillStyle = "#07060c"; ctx.fillRect(0, 0, VW, VH); }
  if (!ONLY || ONLY === 1) { drawSky(L, view); LW.sky(view, L.sky); }
  if (!ONLY || ONLY === 2) { drawRidge(L, view); LW.ridge(view, L.ridge); }
  if (!ONLY || ONLY === 3) { drawCrypts(L, view); LW.mid(view, L.crypts); }
  if (ONLY && ONLY < 4) { ctx.setTransform(1, 0, 0, 1, 0, 0); return; }
  const left = view.left;
  // play layer
  ctx.setTransform(...L.play);
  drawWorld(view);
  LW.playBack(view); ctx.setTransform(...L.play); // ground fog (parts on dash / landing), perched ravens that startle, will-o'-wisps
  drawSetPieces(view);
  ctx.fillStyle = "#d8c08a"; ctx.font = "italic 16px Georgia"; ctx.textAlign = "center"; ctx.fillText("↑ crypt roofs   ·   foggy tomb alley ↓", 1350, toSY(0.8) - 170);
  drawAnvil();
  if (S.boss.wall) { const fy = toSY(ARENA.floor); ctx.fillStyle = "rgba(20,16,26,0.9)"; for (let i = 0; i < 9; i++) ctx.fillRect(ARENA.x - 30 + i * 7, fy - 320, 4, 320); ctx.fillRect(ARENA.x - 34, fy - 324, 70, 8); }
  for (const p of S.picks) { if (p.taken) continue; const x = p.x, y = toSY(p.y) + Math.sin(S.t / 20) * 5; const gl = ctx.createRadialGradient(x, y, 2, x, y, 60); gl.addColorStop(0, p.relic ? "rgba(180,255,190,0.6)" : "rgba(255,220,140,0.55)"); gl.addColorStop(1, "rgba(255,200,120,0)"); ctx.fillStyle = gl; ctx.fillRect(x - 60, y - 60, 120, 120);
    if (p.relic) { ctx.drawImage(A["hero-idle"], 30, 0, 90, 70, x - 22, y - 18, 45, 35); continue; }
    if (p.xp) { for (let i = 0; i < 5; i++) { const a = S.t * 0.05 + i * 1.26; const g = ctx.createRadialGradient(x + Math.cos(a) * 14, y + Math.sin(a) * 8, 1, x + Math.cos(a) * 14, y + Math.sin(a) * 8, 9); g.addColorStop(0, "#fff2b8"); g.addColorStop(1, "rgba(240,170,60,0)"); ctx.fillStyle = g; ctx.fillRect(x - 30, y - 24, 60, 48); } continue; }
    const im = p.gear === "bent-fence-picket" ? A.picketR : A[GIMG[p.gear]]; const s = Math.min(90 / im.width, 70 / im.height); ctx.save(); ctx.translate(x, y); if (p.gear === "bent-fence-picket") ctx.rotate(-0.5); ctx.drawImage(im, -im.width * s / 2, -im.height * s / 2, im.width * s, im.height * s); ctx.restore(); }
  for (const e of S.enemies) if (e.x * PPU > left - 300 && e.x * PPU < left + VW + 300) drawEnemy(e);
  drawHero();
  for (const s of S.shots) { const x = toSX(s.x), y = toSY(s.y); const g = ctx.createRadialGradient(x, y, 1, x, y, 18); g.addColorStop(0, "#fff1c0"); g.addColorStop(0.4, "#ffae3a"); g.addColorStop(1, "rgba(255,120,20,0)"); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 18, 0, 7); ctx.fill(); }
  for (const f of S.fx) { const x = toSX(f.x), y = toSY(f.y), u = f.t / (f.life || 30); ctx.save(); ctx.globalAlpha = 1 - u;
    if (f.kind === "spark") { ctx.strokeStyle = f.c; ctx.lineWidth = 3; for (let i = 0; i < 10; i++) { const a = i * 0.63 + f.t * 0.02; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * 8, y + Math.sin(a) * 8); ctx.lineTo(x + Math.cos(a) * (14 + u * 50), y + Math.sin(a) * (14 + u * 50)); ctx.stroke(); } }
    if (f.kind === "burst") { ctx.fillStyle = f.c; ctx.beginPath(); ctx.arc(x, y, 10 + u * 30, 0, 7); ctx.fill(); }
    if (f.kind === "ring") { ctx.strokeStyle = f.c; ctx.lineWidth = 6; ctx.beginPath(); ctx.ellipse(x, y, 30 + u * 220, 8 + u * 30, 0, 0, 7); ctx.stroke(); }
    ctx.restore(); }
  // Layer 4b: foreground framing (1.28x) — bottom edge below the knees + top overhangs only
  LW.playFront(view);
  drawFore(L, view);
  LW.weather(view);
  if (HITBOX) drawHitboxes(L.play);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // fog + vignette
  const vg = ctx.createRadialGradient(VW / 2, VH / 2, 300, VW / 2, VH / 2, 800); vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,0.55)"); ctx.fillStyle = vg; ctx.fillRect(0, 0, VW, VH);
  if (!ONLY) drawHUD();
}
function bar(x, y, w, h, v, col, label) { ctx.fillStyle = "rgba(10,6,14,0.75)"; ctx.fillRect(x - 2, y - 2, w + 4, h + 4); ctx.fillStyle = col; ctx.fillRect(x, y, w * Math.max(0, Math.min(1, v)), h); ctx.strokeStyle = "#8a7550"; ctx.lineWidth = 1; ctx.strokeRect(x - 2, y - 2, w + 4, h + 4);
  ctx.fillStyle = "#e9dcb4"; ctx.font = "12px Georgia"; ctx.textAlign = "left"; ctx.fillText(label, x + 4, y + h - 2); }
function fmt(t) { const s = Math.floor(t / 60); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }
function drawHUD() { // every UI element below is painted at the coordinates createUI3's layout() returns (createUI3's placeholder boxes are never used)
  const me = combat.read("warrior"), L = ui.layout(), t = LW.raw().t, by = {}; for (const it of L) by[it.id] = it;
  const st = ui.state(), modalOpen = st !== "hud";
  // world-anchored overlays below the HUD plane
  overlays(me);
  for (const it of L) {
    if (it.kind === "vignette") paintVignette(it);
    else if (it.kind === "plate") paintPlate(it, by, me, t);
    else if (it.kind === "slot") paintSlot(it, t);
    else if (it.kind === "badge") GO.badge(it.x - 64 + 18 + 1, it.y + 6 + 64 - 17, it.tier, it.alpha);
    else if (it.kind === "pulse") paintPulse(it, by);
    else if (it.kind === "salient") paintSalient(it, t);
    else if (it.kind === "panel") paintPanel(it, by, t);
    else if (it.kind === "highlight") paintHighlight(it, t);
    else if (it.kind === "button" && it.id.startsWith("button:hud-")) paintHudButton(it);
  }
  if (!modalOpen) paintZone();
  if (S.mode === "dying" || S.mode === "dead") { ctx.fillStyle = "rgba(20,0,0,0.55)"; ctx.fillRect(0, 0, VW, VH); GO.text("Your bones scatter…", VW / 2, VH / 2, { font: "bold 40px Georgia", align: "center", color: "#f0d8c0" }); }
}
function overlays(me) {
  S.toasts.forEach((t, i) => { if (i > 2) return; GO.text(t.text, VW / 2, 300 + i * 28, { font: "bold 19px Georgia", align: "center", color: t.color, alpha: Math.min(1, t.t / 30) * (ui.attention() ? 0.55 : 1) }); });
  if (S.prompt && ui.state() === "hud") { ctx.font = "16px Georgia"; const w = ctx.measureText(S.prompt).width + 40; GO.frame(VW / 2 - w / 2, VH - 70, w, 34, { rivets: true }); GO.text(S.prompt, VW / 2, VH - 47, { font: "16px Georgia", align: "center", color: "#ffe9b0" }); }
  const W = S.enemies.find((e) => e.type === "warden");
  if (S.boss.started && W.alive && S.boss.intro === 0) { const r = combat.read(W.id); GO.frame(VW / 2 - 310, VH - 66, 620, 40, { gold: true });
    GO.liquid(VW / 2 - 296, VH - 46, 592, 12, r.hp / W.T.hp, "#c03a8a", "#4a0e34", LW.raw().t, 1, 0); GO.text("THE MAUSOLEUM BULLY · Graveyard Warden — phase " + S.boss.phase, VW / 2, VH - 51, { font: "bold 12px Georgia", align: "center", color: "#ffd9e8" }); }
  if (S.kdUI) { const kd = S.kdUI; const until = kd.target - combat.tick; ctx.save(); ctx.translate(toSX(hero.x) - cam.view().left, toSY(hero.y) - cam.view().top - 120); const pulse = Math.max(0, 1 - Math.abs(until) / 12);
    ctx.strokeStyle = "rgba(255,230,160," + (0.4 + pulse * 0.6) + ")"; ctx.lineWidth = 3 + pulse * 5; ctx.beginPath(); ctx.arc(0, 0, 22 + pulse * 14, 0, 7); ctx.stroke(); ctx.restore(); GO.text("RISE! " + (kd.got || 0) + "/" + kd.need, toSX(hero.x) - cam.view().left, toSY(hero.y) - cam.view().top - 115, { font: "bold 14px Georgia", align: "center", color: "#ffe9b0" }); }
  // minimal hint ribbon (bottom-right, out of the slots' way)
  const hint = "A/D move · W jump · J attack · K parry · L dodge · U skill · E use · Tab gear · Esc pause"; ctx.font = "11px Georgia"; const hw = ctx.measureText(hint).width + 28;
  ctx.save(); ctx.globalAlpha = 0.8; ctx.fillStyle = "rgba(10,8,14,0.7)"; ctx.fillRect(VW - 18 - hw, VH - 28, hw, 20); ctx.strokeStyle = "#5c4a2e"; ctx.strokeRect(VW - 18 - hw, VH - 28, hw, 20); ctx.restore(); GO.text(hint, VW - 32, VH - 14, { font: "11px Georgia", align: "right", color: "rgba(233,220,180,0.85)" });
}
function paintVignette(it) { ctx.save(); ctx.globalAlpha = Math.max(0, Math.min(1, it.alpha)); const g = ctx.createRadialGradient(VW / 2, VH / 2, VH * 0.42, VW / 2, VH / 2, VW * 0.62); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(0.55, it.color + "66"); g.addColorStop(1, it.color); ctx.fillStyle = g; ctx.fillRect(0, 0, VW, VH); ctx.restore(); }
const STAT_LIQ = { hp: ["#d8443a", "#5a0c10"], composure: ["#4fc08a", "#a8781e"], xp: ["#f0cc6a", "#7a5414"], speed: ["#8fb8e8", "#2a3c66"], jump: ["#8fb8e8", "#2a3c66"], poise: ["#c8b090", "#4a3a2a"] };
function paintPlate(it, by, me, t) { const id = it.id.slice(6), dim = it.alpha / 0.85; GO.frame(it.x, it.y, it.w, it.h, { alpha: dim, rivets: true });
  const fr = id === "hp" ? me.hp / 100 : id === "composure" ? me.composure / 1000 : id === "xp" ? Math.min(1, S.xp / 400) : id === "speed" ? S.feel.run / 100 : id === "jump" ? S.feel.jump / 100 : id === "poise" ? Math.min(1, S.feel.poise / 16) : 0;
  const beat = id === "hp" && me.hp < 35 && me.hp > 0 ? Math.pow(Math.max(0, Math.sin(t * 0.22)), 6) : 0;
  if (STAT_LIQ[id]) GO.liquid(it.x + 4, it.y + 4, it.w - 8, it.h - 8, fr, STAT_LIQ[id][0], STAT_LIQ[id][1], t, dim * 0.62, beat);
  if (id === "time") { ctx.save(); ctx.globalAlpha = dim; ctx.strokeStyle = "#c9a960"; ctx.lineWidth = 1.5; const x = it.x + it.w - 76, y = it.y + 8; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 10, y); ctx.lineTo(x, y + 16); ctx.lineTo(x + 10, y + 16); ctx.closePath(); ctx.stroke(); ctx.restore(); }
  if (id === "xp") { ctx.save(); ctx.globalAlpha = dim; const cx = it.x + it.w + 20, cy = it.y + it.h / 2, g = ctx.createRadialGradient(cx - 4, cy - 4, 1, cx, cy, 15); g.addColorStop(0, "#fff2b8"); g.addColorStop(0.5, "#d8a840"); g.addColorStop(1, "#6a4612"); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, 14, 0, 7); ctx.fill(); ctx.strokeStyle = "#2a1a08"; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = "#3a2408"; ctx.font = "bold 13px Georgia"; ctx.textAlign = "center"; ctx.fillText("✠", cx, cy + 5); ctx.restore(); }
  const lab = by["label:" + id], val = by["value:" + id]; if (lab) GO.text(lab.text, lab.x + 4, lab.y - 2, { font: "bold 12px Georgia", alpha: lab.alpha, color: "#efe0bc" }); if (val) GO.glyphs(val, { font: "bold 19px Georgia", color: id === "hp" && me.hp < 35 ? "#ffd0c8" : "#f6edd6" }); }
function gearImg(name) { const g = ORDER.find((k) => GNAME[k] === name); return g ? (g === "bent-fence-picket" ? A.picketR : A[GIMG[g]]) : null; }
function paintSlot(it, t) { if (it.alpha <= 0.01) return; const dim = it.alpha / 0.85; GO.frame(it.x, it.y, it.w, it.h, { alpha: dim, r: 8 });
  ctx.save(); ctx.globalAlpha = dim; const im = it.name ? gearImg(it.name) : null; if (im) { const s = Math.min(50 / im.width, 44 / im.height); ctx.drawImage(im, it.x + 32 - im.width * s / 2, it.y + 28 - im.height * s / 2, im.width * s, im.height * s); }
  else { ctx.fillStyle = "#6c5f50"; ctx.font = "italic 11px Georgia"; ctx.textAlign = "center"; ctx.fillText("empty", it.x + 32, it.y + 32); }
  const sid = it.id.slice(5); ctx.fillStyle = "#d8c590"; ctx.font = "bold 10px Georgia"; ctx.textAlign = "left"; ctx.fillText({ weapon: "1", offhand: "2", cloak: "3", helm: "4" }[sid], it.x + 5, it.y + 13); ctx.restore(); }
function paintPulse(it, by) { const [, kind, id] = it.id.split(":"); const a = by["plate:" + id] || by["slot:" + id]; if (!a) return; const k = it.intensity, rise = (1 - k) * 18;
  ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = k; ctx.strokeStyle = kind === "tier-up" ? "#ffd56a" : "#f0c870"; ctx.lineWidth = 2 + 4 * k; ctx.shadowColor = "#ffc860"; ctx.shadowBlur = 18 * k; ctx.beginPath(); ctx.roundRect(a.x - 3 - (1 - k) * 6, a.y - 3 - (1 - k) * 6, a.w + 6 + (1 - k) * 12, a.h + 6 + (1 - k) * 12, 6); ctx.stroke(); ctx.restore();
  const isSlot = !!by["slot:" + id] && !by["plate:" + id]; ctx.font = "bold 13px Georgia"; const w = ctx.measureText(it.text).width + 22; const x = isSlot ? a.x : a.x + a.w + (id === "xp" ? 42 : 10), y = isSlot ? a.y - 30 - rise : a.y + 3 - rise * 0.5;
  ctx.save(); ctx.globalAlpha = Math.min(1, k * 1.6); const g = ctx.createLinearGradient(0, y, 0, y + 24); g.addColorStop(0, "#5a4218"); g.addColorStop(1, "#24180a"); ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(x, y, w, 24, 12); ctx.fill(); ctx.strokeStyle = "#e8c070"; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
  GO.text(it.text, x + 11, y + 17, { font: "bold 13px Georgia", color: "#ffe6a8", alpha: Math.min(1, k * 1.6) }); }
function paintSalient(it, t) { const red = it.text === "DODGE", heart = it.id === "salient:heart"; const col = heart ? "#ffd56a" : red ? "#ff4a36" : "#ffd23c"; const w = heart ? 420 : 300, h = 62, x = it.x - w / 2, y = it.y - 44; const p = 0.5 + 0.5 * Math.sin(t * 0.35);
  ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = 16 + 14 * p; GO.frame(x, y, w, h, { gold: true, filigree: true }); ctx.restore();
  ctx.save(); ctx.strokeStyle = col; ctx.globalAlpha = 0.6 + 0.4 * p; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(x + 5, y + 5, w - 10, h - 10, 4); ctx.stroke(); ctx.restore();
  GO.text((heart ? "♥ HEART OF THE WARRIOR · " : red ? "⚠ RED TELL · " : "✦ YELLOW TELL · ") + it.text, it.x, y + 40, { font: "bold " + (heart ? 22 : 26) + "px Georgia", align: "center", color: col }); }
function paintHudButton(it) { const id = it.id.slice(7), hov = hoverBtn === id; GO.button(it.x, it.y, it.w, it.h, "", { round: true, hover: hov, pressed: it.pressed });
  ctx.save(); ctx.translate(it.x + it.w / 2, it.y + it.h / 2 + (it.pressed ? 2 : 0)); ctx.fillStyle = hov ? "#ffe9b0" : "#e0cc98"; ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 2.4;
  if (id === "hud-pause") { ctx.fillRect(-8, -10, 5, 20); ctx.fillRect(3, -10, 5, 20); } else { ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(11, -7); ctx.lineTo(9, 7); ctx.lineTo(0, 14); ctx.lineTo(-9, 7); ctx.lineTo(-11, -7); ctx.closePath(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(0, 8); ctx.moveTo(-6, -1); ctx.lineTo(6, -1); ctx.stroke(); }
  ctx.restore(); GO.text(id === "hud-pause" ? "ESC" : "TAB", it.x + it.w / 2, it.y + it.h + 13, { font: "bold 9px Georgia", align: "center", color: "#bfae86" }); }
function paintZone() { const z = ZONES[S.zone - 1]; const w = 250, x = VW - 18 - w, y = 88; GO.frame(x, y, w, 44, {}); GO.text("STAGE 1 · ZONE " + S.zone + "/6", x + w / 2, y + 18, { font: "bold 11px Georgia", align: "center", color: "#d8c590" }); GO.text(z.name, x + w / 2, y + 36, { font: "italic 15px Georgia", align: "center", color: "#f2ead8" }); }
function btnRect(by, id, dy) { const b = by["button:" + id]; return b ? { x: b.x, y: b.y + dy, w: b.w, h: b.h, pressed: b.pressed, hover: hoverBtn === id } : null; }
function paintHighlight(it, t) { if (ui.state() === "dialogue" || ui.state() === "victory") return; ctx.save(); ctx.globalAlpha = it.alpha; const p = 0.5 + 0.5 * Math.sin(t * 0.12);
  ctx.globalCompositeOperation = "lighter"; const g = ctx.createLinearGradient(it.x, 0, it.x + it.w, 0); g.addColorStop(0, "rgba(255,200,100,0)"); g.addColorStop(0.15, "rgba(255,200,100," + (0.1 + 0.05 * p) + ")"); g.addColorStop(0.85, "rgba(255,200,100," + (0.1 + 0.05 * p) + ")"); g.addColorStop(1, "rgba(255,200,100,0)"); ctx.fillStyle = g; ctx.fillRect(it.x, it.y, it.w, it.h);
  ctx.globalCompositeOperation = "source-over"; ctx.strokeStyle = "#f2cf7a"; ctx.lineWidth = 2; ctx.shadowColor = "rgba(255,200,90,0.9)"; ctx.shadowBlur = 10 + 6 * p; ctx.beginPath(); ctx.roundRect(it.x, it.y, it.w, it.h, 6); ctx.stroke();
  ctx.fillStyle = "#f2cf7a"; ctx.beginPath(); ctx.moveTo(it.x - 12, it.y + it.h / 2 - 7); ctx.lineTo(it.x - 2, it.y + it.h / 2); ctx.lineTo(it.x - 12, it.y + it.h / 2 + 7); ctx.fill(); ctx.restore(); }
function paintPanel(it, by, t) { const k = it.id.slice(6), a = it.alpha / 0.95, dy = it.y - VH * 0.15; if (a <= 0.01) return;
  ctx.save(); ctx.globalAlpha = a * (k === "dialogue" ? 0.25 : 0.55); ctx.fillStyle = "#05030a"; ctx.fillRect(0, 0, VW, VH); ctx.restore();
  ctx.save(); ctx.globalAlpha = a;
  if (k === "dialogue") { const d = S.dlg || { who: "", lines: [] }; GO.frame(it.x - 60, it.y, it.w + 120, 196, { parchment: true, filigree: true, gold: true }); GO.text(d.who, it.x - 30, it.y + 36, { font: "bold 16px Georgia", color: "#ffcf8a" });
    d.lines.forEach((l, i) => GO.text(l, it.x - 30, it.y + 76 + i * 30, { font: "italic 18px Georgia", color: "#f3e6c4" })); const b = btnRect(by, "dialogue-next", dy); if (b) GO.button(b.x, b.y, b.w, b.h, "E — continue", b); ctx.restore(); return; }
  if (k === "victory") { paintVictory(it, by, dy); ctx.restore(); return; }
  const title = k === "anvil" ? "THE OLD SEXTON'S ANVIL" : k === "loadout" ? "LOADOUT — WHAT THE BONES CARRY" : "PAUSED — THE GRAVEYARD HOLDS ITS BREATH";
  GO.frame(it.x + 70, it.y - 56, it.w - 140, 46, { gold: true }); GO.text(title, it.x + it.w / 2, it.y - 26, { font: "bold 20px Georgia", align: "center", color: "#ffd9a0" });
  GO.frame(it.x, it.y, it.w, it.h, { parchment: true, filigree: true });
  const rowY = (i) => it.y + 20 + i * 48;
  if (k === "pause") { ["Resume", "Restart Stage 1", "Sound: " + (audioOn ? "on" : "off")].forEach((l, i) => GO.text(l, it.x + it.w / 2, rowY(i) + 29, { font: "bold 18px Georgia", align: "center", color: hoverBtn === "pause-row" + i ? "#ffe9b0" : "#efe2bb" }));
    ["Move A/D · Jump W/Space · Attack J · Parry K (hold: guard)", "Dodge L/Shift · Gear skill U · Interact E · Gear 1-4 · Loadout Tab/I", "Red tells: DODGE · Yellow tells: PARRY · Knocked down: the Heart of the Warrior"].forEach((l, i) => GO.text(l, it.x + it.w / 2, it.y + 210 + i * 28, { font: "14px Georgia", align: "center", color: "#cdbf9c" }));
    ctx.restore(); return; }
  const list = ORDER.filter(owns), foc = ui.focus();
  GO.text("Mastery XP to pour: " + S.xp, it.x + it.w - 24, it.y + 14, { font: "bold 13px Georgia", align: "right", color: "#cfe3a8" });
  if (!list.length) GO.text("No gear found yet — you are pure bare bones.", it.x + 40, rowY(0) + 28, { font: "italic 16px Georgia", color: "#bba" });
  list.forEach((g, i) => { const y = rowY(i), pi = pieceInfo(g), tn = capT(pi.tier), ti = TIERS.indexOf(pi.tier); const im = g === "bent-fence-picket" ? A.picketR : A[GIMG[g]]; const s = Math.min(54 / im.width, 38 / im.height);
    ctx.drawImage(im, it.x + 48 - im.width * s / 2, y + 22 - im.height * s / 2, im.width * s, im.height * s);
    GO.text(GNAME[g], it.x + 88, y + 20, { font: "bold 15px Georgia", color: "#efe2bb" }); if (pi.equipped) GO.text("EQUIPPED", it.x + 88, y + 37, { font: "bold 10px Georgia", color: "#9fd08a" });
    GO.badge(it.x + 296, y + 13, tn, 1); const nx = pi.next, base = [0, 100, 400, 1200][ti]; GO.liquid(it.x + 398, y + 17, 130, 9, nx ? (pi.xp - base) / (nx - base) : 1, TIER_LOOK[capT(TIERS[Math.min(3, ti + 1)])].a, TIER_LOOK[tn].b, t, 1, 0);
    GO.text(nx ? pi.xp + " / " + nx + " xp" : "MAX", it.x + it.w - 22, y + 26, { font: "11px Georgia", align: "right", color: "#d8c8a0" }); });
  if (k === "anvil") GO.text("Leave the anvil", it.x + 88, rowY(list.length) + 27, { font: "italic 15px Georgia", color: "#d8c8a0" });
  const g = list[foc]; const dy0 = it.y + 322;
  if (g) { const pi = pieceInfo(g), ti = TIERS.indexOf(pi.tier); GO.text(GNAME[g] + (pi.rules.length ? "  ·  rules: " + pi.rules.join(", ") : ""), it.x + it.w / 2, dy0, { font: "bold 14px Georgia", align: "center", color: "#ffe3a0" });
    ["Scrap", "Honed", "Mastered", "Legendary"].forEach((tn, i) => { const x = it.x + 66 + i * 140; if (i) { ctx.strokeStyle = i <= ti ? "#e8c070" : "#4a3c26"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - 66, dy0 + 34); ctx.lineTo(x - 2, dy0 + 34); ctx.stroke(); } GO.badge(x, dy0 + 25, tn, i <= ti ? 1 : 0.35, 1.15); });
    if (k === "anvil" && S.anvilFlash > 0) { const u = S.anvilFlash / 26, cx = it.x + 66 + ti * 140 + 36, cy = dy0 + 35; ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = u; const fg = ctx.createRadialGradient(cx, cy, 0, cx, cy, 60); fg.addColorStop(0, "rgba(255,240,190,0.95)"); fg.addColorStop(1, "rgba(255,170,60,0)"); ctx.fillStyle = fg; ctx.fillRect(cx - 60, cy - 60, 120, 120);
      ctx.strokeStyle = "#ffe3a0"; ctx.lineWidth = 2; for (let i = 0; i < 14; i++) { const an = i * 0.449 + 0.2, r0 = 14 + (1 - u) * 30, r1 = r0 + 18 + (1 - u) * 40; ctx.beginPath(); ctx.moveTo(cx + Math.cos(an) * r0, cy + Math.sin(an) * r0); ctx.lineTo(cx + Math.cos(an) * r1, cy + Math.sin(an) * r1); ctx.stroke(); }
      const ry = rowY(foc); ctx.globalAlpha = u * 0.6; ctx.fillStyle = "rgba(255,210,120,0.5)"; ctx.fillRect(it.x + 12, ry, it.w - 24, 44); ctx.restore(); }
    if (k === "anvil" && S.anvilMsg > 0) { const ma = Math.min(1, S.anvilMsg / 24); ctx.save(); ctx.globalAlpha = ma; GO.frame(it.x + it.w / 2 - 130, dy0 + 66, 260, 30, { gold: true, rivets: false, r: 15 }); ctx.restore(); GO.text("CLANG!  +100 XP poured", it.x + it.w / 2, dy0 + 87, { font: "bold 17px Georgia", align: "center", color: "#ffe9a0", alpha: ma }); } }
  const f = S.feel; GO.text("Gear-feel now: speed " + f.run + "% · jump " + f.jump + "% · poise " + f.poise + " · load " + f.weight + "  (Combat Mastery → Physics v2)", it.x + it.w / 2, it.y + 432, { font: "13px Georgia", align: "center", color: "#ffe9a0" });
  const btns = k === "anvil" ? [["anvil-pour", "J · POUR 100 XP"], ["anvil-equip", "K · " + (g && pieceInfo(g).equipped ? "REMOVE" : "EQUIP")], ["anvil-leave", "E · LEAVE"]] : [["loadout-equip", "K · " + (g && pieceInfo(g).equipped ? "REMOVE" : "EQUIP")], ["loadout-close", "TAB · CLOSE"]];
  for (const [id, lab] of btns) { const b = btnRect(by, id, dy); if (b) GO.button(b.x, b.y, b.w, b.h, lab, Object.assign({ disabled: id === "anvil-pour" && S.xp <= 0 }, b)); }
  ctx.restore(); }
function paintVictory(it, by, dy) { const F = S.final || { ticks: S.runTicks }; GO.frame(it.x - 80, it.y, it.w + 160, it.h, { parchment: true, filigree: true, gold: true });
  GO.text("VICTORY — The Little Graveyard", VW / 2, it.y + 56, { font: "bold 34px Georgia", align: "center", color: "#ffd98a" });
  GO.text("The bully who mocked the unmarked grave lies in the dirt. Nobody overlooks you now.", VW / 2, it.y + 92, { font: "italic 16px Georgia", align: "center", color: "#efe2bb" });
  const tiers = ORDER.filter(owns).map((g) => GNAME[g] + ": " + pieceInfo(g).tier.toUpperCase());
  const lines = ["Run time: " + fmt(F.ticks), "Parries: " + S.parries + " (" + S.cleanParries + " perfect)  ·  Dodges: " + S.dodges + "  ·  Kills: " + S.kills + "  ·  Deaths: " + S.deaths, "Route: " + (S.routeHigh && S.routeLow ? "both" : S.routeHigh ? "high (crypt roofs)" : S.routeLow ? "low (foggy tomb alley)" : "—") + (S.relic ? "  ·  Bone Relic found" : ""), ...(tiers.length ? tiers : ["Finished BARE BONES — no gear at all!"])];
  lines.slice(0, 8).forEach((l, i) => GO.text(l, VW / 2, it.y + 140 + i * 30, { font: "17px Georgia", align: "center", color: "#efe2bb" }));
  const b = btnRect(by, "victory-replay", dy); if (b) GO.button(b.x, b.y, b.w, b.h, "R · REPLAY", b); }

// ---------- boot + loop ----------
(async function boot() {
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, VW, VH); ctx.fillStyle = "#e9dcb4"; ctx.font = "24px Georgia"; ctx.textAlign = "center"; ctx.fillText("Digging up the Little Graveyard…", VW / 2, VH / 2);
  await Promise.all([...names.map((n) => load(n, ".png")), ...plates.map((n) => load(n, ".jpg")), ...layerPngs.map((n) => load(n, ".png")), initAudio()]);
  A.picketR = flipped(A["gear-picket"]); buildLayers(); PT = LV.createPainter({ ctx, A, PPU, GY, VW, VH }); PT.build();
  A.dark = {}; A.dark2 = {}; for (const n of ["headstone", "fence", "lamp-post", "grave-mound"]) { A.dark[n] = darkened(A[n], 0.55); A.dark2[n] = darkened(A[n], 0.93); }
  newGame();
  if (Q.get("shot")) { try { setupShot(+Q.get("shot")); } catch (e) { if (e !== "STOP") console.error(e); } }
  let last = performance.now(), acc = 0;
  function frame(now) { acc += Math.min(100, now - last); last = now;
    if (FREEZE) acc = 0; // deterministic screenshot scenes: render only, no wall-clock stepping
    while (acc >= 1000 / 60) { acc -= 1000 / 60; tickAll(); for (const k in pressed) pressed[k] = false; if (audio && audioOn) try { audio.step(1 / 60); } catch (e) {} }
    render(); requestAnimationFrame(frame); }
  requestAnimationFrame(frame);
  render(); window.__ready = true;
  window.SW = { get S() { return S; }, combat: () => combat, hero: () => hero, step, render, setupShot, newGame };
})();

// ---------- deterministic screenshot / test scenes (?shot=N) ----------
function tp(px, ym = 0.95) { hero.x = px / PPU; hero.y = ym; hero.vx = hero.vy = 0; for (let i = 0; i < 90; i++) { cam.target(px, camY(ym), { facing: S.face, vx: 0 }); cam.step(); } }
function sim(n, input) { for (let i = 0; i < n; i++) { if (input) input(i); step(); for (const k in pressed) pressed[k] = false; } }
function robotRun(maxTicks) { // genuine traversal: holds right, auto-jumps walls & pits, follows LV.ROBOT_NAV hints, times the censer, pulls the lever, fights by tells
  const log = { zones: [], picks: [], hazards: 0 }; let t = 0, jumpHold = 0, jumpGap = 0, stand = 0, lastX = hero.x, stuckT = 0;
  while (t < maxTicks && S.mode !== "victory") {
    if (S.mode === "dying") { tickAll(); t++; jumpHold = 0; stand = 0; continue; }
    keys.right = true; keys.left = false; keys.jump = false;
    const feet = hero.y - HERO_HH, hx = hero.x * PPU, me = combat.read("warrior");
    const near = S.enemies.filter((e) => e.alive && Math.abs(e.x - hero.x) < 1.9 && (e.T.fly ? Math.abs(e.y - hero.y) < 1.6 : Math.abs((e.y - e.T.h / 2) - feet) < 0.8) && (e.type !== "warden" || (S.boss.started && S.boss.intro === 0)));
    if (near.length) { keys.right = false; S.face = near[0].x > hero.x ? 1 : -1; }
    for (const e of S.enemies) { if (!e.alive || !e.tell) continue; const dt = e.tell.from - combat.tick; if (Math.abs(e.x - hero.x) < 9) { if (e.tell.color === "yellow" && dt === 2) pressed.parry = true; if (e.tell.color === "red" && dt === 3) pressed.dodge = true; } }
    const tellSoon = S.enemies.some((e) => e.alive && e.tell && e.tell.to >= combat.tick - 1 && e.tell.from - combat.tick < 30 && Math.abs(e.x - hero.x) < 9); if (S.shots.some((q) => q.live && Math.abs(q.x - hero.x) < 1.1 && Math.abs(q.y - hero.y) < 1.4) && me.state === "idle") pressed.parry = true;
    if (!pressed.parry && !pressed.dodge && near.length && !tellSoon && me.state === "idle") pressed.attack = true;
    if (me.state === "knockdown" && t % 5 === 0) pressed.attack = true;
    let auto = !near.length;
    // censer: wait at the left of its arc, run when the bob is at the near (left) extreme so you pass under it as it swings away
    const C = LV.CENSER; if (feet < -1.5 && hx > C.px - 260 && hx < C.px - 150 && !near.length) { const ph = ((S.t % C.T) + C.T) % C.T / C.T; if (!(ph > 0.72 && ph < 0.8)) { keys.right = false; auto = false; } }
    for (const n of LV.ROBOT_NAV) if (hx >= n.x0 && hx <= n.x1 && Math.abs(feet - n.y0) < 0.15 && hero.grounded && !near.length) { auto = false;
      if (n.act === "left") { keys.right = false; keys.left = true; } if (n.act === "stand" && stand <= 0) { stand = 52; jumpHold = 22; } if (n.act === "run" && jumpHold <= 0) jumpHold = 20; }
    if (auto && hero.grounded && jumpHold <= 0 && jumpGap <= 0) { const f = 1, wall = solidAt(box(hero.x + f * (HERO_HW + 0.12), feet + 0.85, 0.08, 0.7));
      const ahead = groundTopAt(hero.x + 0.55, feet); let land = false; for (let d = 0.8; d <= 3.2; d += 0.2) if (groundTopAt(hero.x + d, feet + 1.5) >= feet - 1.0) { land = true; break; }
      if (wall || (ahead < feet - 1.2 && land)) jumpHold = 20; }
    if (stand > 0) { stand--; keys.right = false; keys.left = false; }
    if (jumpHold > 0) { keys.jump = true; if (--jumpHold === 0) jumpGap = 5; } else if (jumpGap > 0) jumpGap--;
    if (!near.length && Math.abs(hero.x - lastX) < 0.002 && hero.grounded && !keys.left && keys.right) stuckT++; else stuckT = 0; lastX = hero.x;
    if (stuckT > 30 && jumpHold <= 0) { jumpHold = 20; stuckT = 0; }
    if (S.prompt && (S.prompt.indexOf("take") >= 0 || S.prompt.indexOf("pull") >= 0)) pressed.use = true;
    const z = S.zone; step(); for (const k in pressed) pressed[k] = false; t++;
    if (S.zone !== z && !log.zones.find((q) => q.z === S.zone)) log.zones.push({ z: S.zone, t });
    if (ui.state() === "loadout" || ui.state() === "anvil" || (ui.state() === "dialogue" && !(S.dlg && S.dlg.boss))) { ui.go("hud"); S.dlg = null; }
  }
  keys.right = false; keys.left = false; keys.jump = false;
  return { ticks: t, seconds: Math.round(t / 60), victory: S.mode === "victory", zone: S.zone, kills: S.kills, deaths: S.deaths, parries: S.parries, dodges: S.dodges, owned: Object.keys(S.owned), zones: log.zones, hazardHits: S.hazardHits, gateOpen: S.gate.open, routeLow: S.routeLow, minFeet: 0, hash: combat.hash(), uiHash: ui.hash(), worldHash: LW.hash(), uiState: ui.state() };
}
function setupShot(n) {
  if (n === 9) { window.__deaths = []; const r = robotRun(60 * 60 * 8); r.deathLog = window.__deaths.slice(0, 12);  r.hx = +(hero.x * PPU).toFixed(0); r.hy = +hero.y.toFixed(2); r.grounded = hero.grounded; r.wall = hero.wall; r.st = combat.read("warrior").state; r.dbg = S.dbg; r.dbgA = S.dbgA; r.near = S.enemies.filter((e) => e.alive && Math.abs(e.x - hero.x) < 8).map((e) => e.id + "@" + (e.x * PPU).toFixed(0) + "," + e.y.toFixed(2) + ":" + combat.read(e.id).state + ":hp" + combat.read(e.id).hp); const pre = document.createElement("pre"); pre.id = "out"; pre.textContent = "ROBOT " + JSON.stringify(r); document.body.appendChild(pre); return; }
  S.toasts = [];
  if (n === 11) { tp(+(Q.get("px") || 900)); sim(+(Q.get("sim") || 24)); S.toasts = []; S.zoneShown = S.zone; }
  if (n === 1) { tp(260); sim(40); S.toasts = []; toast("Wake, little skeleton. You start with nothing but bones.", 400); }
  if (n === 2) { for (const g of ["bent-fence-picket", "oak-barrel-buckler", "tattered-banner-cloak", "tin-bucket-helm"]) { const p = S.picks.find((p) => p.gear === g); p.taken = true; S.owned[g] = combat.give("warrior", g); equipGear(g); }
    combat.upgrade("warrior", S.owned["oak-barrel-buckler"], 120); combat.events(); applyFeel(); tp(1500); S.enemies.forEach((e) => { if (e.x < 25) { e.alive = false; e.dead = 99; } }); sim(20); S.toasts = []; toast("Equipped Tin Bucket Helm — speed " + S.feel.run + "%, jump " + S.feel.jump + "%, poise " + S.feel.poise, 400, "#bfe6a8"); S.feelT = 400; }
  if (n === 3) { const p = S.picks.find((p) => p.gear === "rusted-bell-clapper"); p.taken = true; S.owned[p.gear] = combat.give("warrior", p.gear); equipGear(p.gear);
    S.enemies.forEach((e) => { if (e.x * PPU < 3900) { e.alive = false; e.dead = 99; } });
    tp(4100); S.face = 1; const b = S.enemies.find((e) => e.type === "brute" && e.x0 * PPU === 4300); b.actor.x = hero.x + 2.0; const g = S.enemies.find((e) => e.x0 * PPU === 4050); g.actor.x = hero.x - 1.3; g.cd = 1; b.cd = 1;
    const sh = S.enemies.find((e) => e.x0 * PPU === 4650); sh.x = hero.x + 5.5; sh.cd = 1;
    let shot = false; sim(200, (i) => { const tb = S.enemies.find((e) => e.x0 * PPU === 4300); if (!shot && tb.tell && combat.tick > tb.tell.from - 26) { shot = true; throw "STOP"; } });
  }
  if (n === 4) { for (const g of ["bent-fence-picket", "rusted-bell-clapper", "oak-barrel-buckler", "tattered-banner-cloak", "tin-bucket-helm"]) { S.picks.find((p) => p.gear === g).taken = true; S.owned[g] = combat.give("warrior", g); }
    equipGear("bent-fence-picket"); equipGear("oak-barrel-buckler"); equipGear("tattered-banner-cloak"); S.xp = 1650; S.enemies.forEach((e) => { if (e.type !== "warden") { e.alive = false; e.dead = 99; } });
    combat.upgrade("warrior", S.owned["bent-fence-picket"], 450); combat.upgrade("warrior", S.owned["oak-barrel-buckler"], 130); combat.events(); applyFeel(true); tp(ANVIL_X); S.zone = 5; S.zoneShown = 5; S.sextonMet = true; openModal("anvil"); S.toasts = []; }
  if (n === 5) { for (const g of ["bent-fence-picket", "oak-barrel-buckler", "tin-bucket-helm"]) { S.picks.find((p) => p.gear === g).taken = true; S.owned[g] = combat.give("warrior", g); equipGear(g); }
    S.enemies.forEach((e) => { if (e.type !== "warden") { e.alive = false; e.dead = 99; } }); S.zoneShown = 6; tp(6000); sim(75, () => { keys.right = true; }); keys.right = false; sim(80); }
  // ---- v0.4 eye-pass scenes (collision audit + redesigned level). Deterministic fixed-step sim, render frozen (?freeze=1)
  const giveAll = (list) => { for (const g of list) { const p = S.picks.find((p) => p.gear === g); p.taken = true; S.owned[g] = combat.give("warrior", g); equipGear(g); } };
  const killBefore = (px) => S.enemies.forEach((e) => { if (e.x0 * PPU < px && e.type !== "warden") { e.alive = false; e.dead = 99; } });
  if (n === 31) { giveAll(["bent-fence-picket"]); S.zoneShown = 1; tp(1110, 0.3 + 0.95); S.face = 1; const g0 = S.enemies[0]; g0.actor.x = hero.x + 1.55; g0.x = g0.actor.x; g0.cd = 30;
    let swung = false; for (let i = 0; i < 260; i++) { const r = combat.read(g0.id); if (!swung && r.state === "windup") { pressed.attack = true; swung = true; } step(); for (const k in pressed) pressed[k] = false; if (swung && S.atkBox && g0.alive) break; } S.toasts = []; }
  if (n === 32) { giveAll(["bent-fence-picket"]); killBefore(1400); S.zoneShown = 2; S.zone = 2; const g1 = S.enemies[1]; g1.actor.x = 1960 / PPU; g1.x = g1.actor.x; tp(1640, -2.0 + 0.95); S.face = 1; sim(30); S.toasts = []; }
  if (n === 33) { giveAll(["bent-fence-picket", "oak-barrel-buckler", "tin-bucket-helm"]); killBefore(4700); S.zoneShown = 4; S.zone = 4; tp(4900, -0.5 + 0.95); S.face = 1;
    const br = S.enemies.find((e) => e.type === "brute" && e.x0 * PPU === 5250); br.actor.x = 5230 / PPU; br.cd = 1; const gh = S.enemies.find((e) => e.x0 * PPU === 4980); gh.actor.x = 5180 / PPU;
    for (let i = 0; i < 240; i++) { step(); for (const k in pressed) pressed[k] = false; if (br.tell && combat.tick > br.tell.from - 20) break; } S.toasts = []; }
  if (n === 34) { giveAll(["bent-fence-picket", "oak-barrel-buckler", "tin-bucket-helm"]); killBefore(7000); S.sextonMet = true; S.zoneShown = 6; tp(6560, -0.9 + 0.95); sim(75, () => { keys.right = true; }); keys.right = false; sim(290);
    const Wd = S.enemies.find((e) => e.type === "warden"); hero.x = 7060 / PPU; hero.y = ARENA.floor + 0.95; Wd.actor.x = hero.x + 2.3; S.face = 1; sim(80, (i) => { if (i % 26 === 0) pressed.attack = true; }); S.toasts = []; }
  // ---- v2 eye-pass scenes (UI System v3 + living graveyard). Deterministic: fixed-step sim only, render frozen (?freeze=1)
  if (n === 21) { const g0 = S.enemies[0]; g0.actor.x = 1250 / PPU; g0.cd = 9999; tp(300); sim(150, (i) => { keys.right = i > 40 && i < 120; }); keys.right = false; sim(60); S.toasts = []; toast("Wake, little skeleton. You start with nothing but bones.", 400); }
  if (n === 22) { for (const g of ["bent-fence-picket", "oak-barrel-buckler", "tattered-banner-cloak", "tin-bucket-helm"]) takePick(S.picks.find((p) => p.gear === g));
    sim(40); S.enemies.forEach((e) => { if (e.x * PPU < 3900) { e.alive = false; e.dead = 99; } }); tp(4100); S.face = 1; S.zoneShown = 4;
    const b = S.enemies.find((e) => e.type === "brute" && e.x0 * PPU === 4300); b.actor.x = hero.x + 2.0; b.cd = 1; const sh = S.enemies.find((e) => e.x0 * PPU === 4650); sh.x = hero.x + 5.5; sh.cd = 1;
    for (let i = 0; i < 200; i++) { step(); for (const k in pressed) pressed[k] = false; if (b.tell && b.tell.color === "red" && combat.tick > b.tell.from - 24) break; }
    combat.upgrade("warrior", S.owned["oak-barrel-buckler"], 120); for (const ev of combat.events()) onEvent(ev); syncUI(); for (let i = 0; i < 3; i++) ui.tick(); S.toasts = []; }
  if (n === 23) { for (const g of ["bent-fence-picket", "rusted-bell-clapper", "oak-barrel-buckler", "tattered-banner-cloak", "tin-bucket-helm"]) { S.picks.find((p) => p.gear === g).taken = true; S.owned[g] = combat.give("warrior", g); }
    equipGear("bent-fence-picket"); equipGear("oak-barrel-buckler"); equipGear("tattered-banner-cloak"); S.xp = 850; S.enemies.forEach((e) => { if (e.type !== "warden") { e.alive = false; e.dead = 99; } });
    combat.upgrade("warrior", S.owned["bent-fence-picket"], 330); combat.events(); applyFeel(true); S.sextonMet = true; tp(ANVIL_X); S.zone = 5; S.zoneShown = 5; sim(30);
    sim(1, () => { pressed.use = true; }); sim(8); sim(1, () => { pressed.down = true; }); sim(6); sim(1, () => { pressed.attack = true; }); sim(1, () => { pressed.attack = true; }); sim(10); S.toasts = []; }
  if (n === 24) { for (const g of ["bent-fence-picket", "oak-barrel-buckler", "tin-bucket-helm"]) { S.picks.find((p) => p.gear === g).taken = true; S.owned[g] = combat.give("warrior", g); equipGear(g); }
    S.enemies.forEach((e) => { if (e.type !== "warden") { e.alive = false; e.dead = 99; } }); S.sextonMet = true; S.zoneShown = 6; tp(6000); sim(75, () => { keys.right = true; }); keys.right = false; sim(290);
    const Wd = S.enemies.find((e) => e.type === "warden"); hero.x = (ARENA.x + ARENA.w / 2 - 170) / PPU; Wd.actor.x = hero.x + 2.3; S.face = 1; sim(80, (i) => { if (i % 26 === 0) pressed.attack = true; }); }
}
