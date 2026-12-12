// The Skeleton Warrior — Stage 1 Playable v0.1 "The Little Graveyard"
// Engine-first: Physics System v2 (movement), Side-Scroll Camera v1 (camera + 5-layer parallax),
// Combat Mastery v1 (tells / parry / dodge / guard / gear-feel / tiers / Heart of the Warrior / snapshot),
// Audio System v1.1 (procedural text-kit SFX). Look Mode: Painted Pixels (all characters, gear, plates are painted PNG/JPG).
import { createPhysics } from "./vendor/physics-system.js";
import { createCamera } from "./vendor/sidescroll-camera.js";
import { createCombat, PHYS_BASE, TIERS } from "./vendor/combat-mastery.js";
import { createAudio } from "./vendor/audio-system.js";

const cv = document.getElementById("c"), ctx = cv.getContext("2d");
const VW = 1280, VH = 720, PPU = 80, GY = 640, WORLD_W = 7200, HK = 0.62;
const Q = new URLSearchParams(location.search);
// 4 painted parallax depth layers (Side-Scroll Camera v1 fx rates). L1 sky/castle, L2 mausoleum ridge, L3 crypt walls, L4 play plane + foreground framing.
const PAR = { sky: 0.10, ridge: 0.35, crypts: 0.68, fore: 1.28 };
const ONLY = +(Q.get("only") || 0); // debug: draw one depth layer alone (1..4) for the layer breakdown sheet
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
  ghoul: { img: "ghoul", hp: 40, k: 0.7, speed: 3.0, range: 1.25, move: "claw", cd: 70, xp: 40, w: 0.8, h: 1.7, faceR: true },
  shade: { img: "crypt-shade", hp: 30, k: 0.72, speed: 2.0, range: 9, move: "cinder", cd: 120, xp: 55, w: 0.9, h: 1.8, fly: true, faceR: false },
  brute: { img: "tomb-brute", hp: 110, k: 0.82, speed: 1.3, range: 1.9, move: "smash", cd: 110, xp: 100, w: 1.6, h: 2.9, faceR: true, poise: 9 },
  warden: { img: "warden", hp: 260, k: 0.86, speed: 2.1, range: 2.1, move: "censer", cd: 60, xp: 0, w: 1.4, h: 3.2, faceR: false, poise: 8 }
};

// ---------- level (6 handcrafted zones) ----------
const ZONES = [
  { id: 1, name: "The Unmarked Grave", x0: 0, x1: 1150, plate: "plate-graveyard" },
  { id: 2, name: "The Iron Fence Split", x0: 1150, x1: 2650, plate: "plate-graveyard-flip" },
  { id: 3, name: "Bell-Tower Ruins", x0: 2650, x1: 3850, plate: "plate-belltower" },
  { id: 4, name: "The Sunken Ossuary", x0: 3850, x1: 5050, plate: "plate-ossuary" },
  { id: 5, name: "The Old Sexton's Anvil", x0: 5050, x1: 5950, plate: "plate-graveyard" },
  { id: 6, name: "The Mausoleum Gate", x0: 5950, x1: 7200, plate: "plate-mausoleum-gate" }
];
// platforms: [leftPx, rightPx, topMeters, oneWay]
const PLATS = [
  [1250, 1450, 1.6, 1], [1520, 1720, 2.8, 1], [1800, 2000, 3.9, 1], [2060, 2300, 4.9, 1], [2380, 2560, 3.4, 1], // high route: crypt roofs & wrought-iron ledges
  [3180, 3360, 1.2, 1], [3500, 3640, 2.6, 1],
  [4380, 4540, 2.4, 1], [4580, 4720, 3.7, 1], [4420, 4560, 5.0, 1], // ossuary secret ledge chain
  [5250, 5330, 0.7, 0]
];
const PICKS0 = [
  { gear: "bent-fence-picket", x: 560, y: 0.35 },
  { gear: "tattered-banner-cloak", x: 2180, y: 5.25 },
  { gear: "oak-barrel-buckler", x: 2100, y: 0.4 },
  { gear: "tin-bucket-helm", x: 2500, y: 0.4 },
  { gear: "rusted-bell-clapper", x: 3270, y: 1.6 },
  { relic: true, x: 4490, y: 5.4 }
];
const ENEMIES0 = [
  ["ghoul", 950], ["ghoul", 1650], ["ghoul", 1900], ["ghoul", 2250], ["ghoul", 2420],
  ["shade", 2950], ["ghoul", 3050], ["shade", 3450], ["ghoul", 3650],
  ["ghoul", 4050], ["brute", 4300], ["shade", 4650], ["brute", 4850], ["ghoul", 4950],
  ["warden", 6700]
];
const PROPS = [ ["grave-mound", 210], ["headstone", 90], ["fence", 470], ["fence", 640], ["lamp-post", 820], ["headstone", 1080], ["crate-planks", 2460], ["barrel", 2560], ["fence", 1180],
  ["headstone", 1600], ["headstone", 2000], ["lamp-post", 2620], ["headstone", 2800], ["slab-short", 3000], ["headstone", 3320], ["fence", 3760], ["barrel", 3920],
  ["headstone", 4180], ["crate-planks", 4600], ["headstone", 4900], ["lamp-post", 5120], ["barrel", 5380], ["crate-planks", 5560], ["lamp-post", 5880], ["fence", 6040], ["headstone", 7080] ];
const ANVIL_X = 5450, BOSS_X = 6050, ARENA = { x: 5960, w: 1240 };

// ---------- game state ----------
let world, hero, combat, cam, S;
const keys = {}, pressed = {};
function newGame() {
  world = createPhysics("gravity -20\nfloor 0\n");
  world.createBody({ name: "wallL", shape: "aabb", type: "static", mass: 0, x: -0.5, y: 10, hw: 0.5, hh: 10 });
  world.createBody({ name: "wallR", shape: "aabb", type: "static", mass: 0, x: WORLD_W / PPU + 0.5, y: 10, hw: 0.5, hh: 10 });
  PLATS.forEach((p, i) => world.createBody({ name: "plat" + i, shape: "aabb", type: "static", mass: 0, x: (p[0] + p[1]) / 2 / PPU, y: p[2] - 0.12, hw: (p[1] - p[0]) / 2 / PPU, hh: 0.12, oneWay: !!p[3] }));
  hero = world.platformer({ name: "warrior", x: 200 / PPU, y: 0.95, w: 0.7, h: 1.9, preset: "crisp" });
  combat = createCombat({ gear: GEAR, moves: MOVES, seed: 12, combos: { "bone-flurry": ["jab", "jab", "jab"], "picket-dance": ["thrust", "thrust"] } });
  combat.fighter({ id: "warrior", hp: 100, composure: 260 });   // BARE BONES: no gear at the start
  const enemies = ENEMIES0.map(([type, x], i) => { const T = ETYPE[type]; const id = type + i; combat.fighter({ id, hp: T.hp, poise: T.poise || 4 });
    const e = { id, type, T, x: x / PPU, y: T.fly ? 2 : T.h / 2, x0: x / PPU, vx: 0, face: -1, cd: 60 + i * 7, alive: true, dead: 0, stun: 0, tell: null, flash: 0, kb: 0 };
    if (!T.fly) e.actor = world.platformer({ name: id, x: e.x, y: T.h / 2 + 0.01, w: T.w, h: T.h, preset: "crisp", runSpeed: T.speed, jumpSpeed: 0 });
    return e; });
  cam = createCamera({ viewW: VW, viewH: VH, x: 640, y: 360, bounds: { x: 0, y: 0, w: WORLD_W, h: VH },
    layers: [{ id: "sky", fx: PAR.sky }, { id: "ridge", fx: PAR.ridge }, { id: "crypts", fx: PAR.crypts }, { id: "play", fx: 1 }, { id: "fore", fx: PAR.fore }], shake: { seed: 3, maxX: 16, maxY: 10 } });
  cam.addZone({ id: "boss-arena", trigger: { x: ARENA.x + 60, y: 0, w: ARENA.w, h: VH }, priority: 2, blend: 40, lock: { x: ARENA.x + ARENA.w / 2, y: 360 }, bounds: { x: ARENA.x, y: 0, w: ARENA.w, h: VH } });
  S = { t: 0, runTicks: 0, face: 1, enemies, picks: PICKS0.map((p) => ({ ...p, taken: false })), owned: {}, weaponChoice: null, xp: 0, parries: 0, cleanParries: 0, dodges: 0, kills: 0,
    hitstop: 0, fx: [], shots: [], toasts: [], zone: 1, zoneShown: 0, panel: null, sel: 0, boss: { started: false, intro: 0, wall: false, phase: 1, done: false }, mode: "play",
    ckpt: null, glide: 0, pin: 0, dodgeT: 0, dead: 0, relic: false, hurtFlash: 0, feel: null, feelT: 0, lastPatch: null, prompt: "", kdUI: null, routeHigh: false, routeLow: false, deaths: 0 };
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
  Digit1: "g1", Digit2: "g2", Digit3: "g3", Digit4: "g4", Digit5: "g5", Tab: "gear", KeyR: "restart", Escape: "esc", KeyM: "mute" };
addEventListener("keydown", (e) => { const k = KMAP[e.code]; if (!k) return; e.preventDefault(); unlockAudio(); if (!keys[k]) pressed[k] = true; keys[k] = true; });
addEventListener("keyup", (e) => { const k = KMAP[e.code]; if (k) keys[k] = false; });
if (matchMedia("(pointer: coarse)").matches || innerWidth < 900) document.body.classList.add("touch");
document.querySelectorAll("#touch button").forEach((b) => { const k = b.dataset.k;
  b.addEventListener("pointerdown", (e) => { e.preventDefault(); unlockAudio(); if (!keys[k]) pressed[k] = true; keys[k] = true; });
  for (const ev of ["pointerup", "pointerleave", "pointercancel"]) b.addEventListener(ev, () => { keys[k] = false; }); });
cv.addEventListener("pointerdown", (e) => { unlockAudio(); if (S && (S.mode === "victory" || S.mode === "dead")) pressed.restart = true; });

// ---------- tick ----------
function enemyById(id) { return S.enemies.find((e) => e.id === id); }
function heroBox() { return { x: hero.x, y: hero.y, hw: 0.35, hh: 0.95 }; }
function step() {
  if (pressed.mute) { audioOn = !audioOn; }
  if (S.mode === "victory" || S.mode === "dead") { if (pressed.restart || pressed.use) { newGame(); } return; }
  if (pressed.restart) { newGame(); return; }
  if (S.panel) { panelInput(); return; }
  if (S.boss.intro > 0) { S.boss.intro--; S.runTicks++; cam.target(toSX(hero.x), 360, { facing: S.face, vx: 0 }); cam.step(); hero.control({ x: 0, y: 0, jump: false }); world.step(1 / 60); if (S.boss.intro === 0) toast("Parry the YELLOW swings. DODGE the RED flail!", 200, "#ffd36a"); return; }
  S.t++; S.runTicks++;
  if (S.hitstop > 0) { S.hitstop--; return; }
  const me = combat.read("warrior");
  const down = me.state === "knockdown";
  // hero input -> physics
  let mx = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const busy = me.state === "windup" || me.state === "active" || me.state === "staggered" || down;
  if (busy && me.move && me.move.kind !== "dodge") mx *= 0.25; if (down || me.state === "staggered") mx = 0;
  if (mx) S.face = mx > 0 ? 1 : -1;
  if (S.dodgeT > 0) { S.dodgeT--; hero.vx = S.face * 11; }
  if (S.pin > 0) { S.pin--; hero.vy = 0; }
  hero.control({ x: mx, y: keys.down ? -1 : 0, jump: !!keys.jump && !down, drop: keys.down && pressed.jump });
  // combat input
  const ctxs = { wall: !!hero.wall, air: !hero.grounded, ground: !!hero.grounded };
  const wpn = equippedGear("weapon");
  if (down) { if (pressed.attack || pressed.jump || pressed.use || pressed.parry) combat.control("warrior", { recover: true }); }
  else if (pressed.dodge) combat.control("warrior", { dodge: true });
  else if (pressed.parry) combat.control("warrior", { parry: true });
  else if (pressed.attack) combat.control("warrior", { attack: wpn === "rusted-bell-clapper" ? "slam" : wpn === "bent-fence-picket" ? "thrust" : "jab" });
  else if (pressed.skill) { const sk = combat.skills("warrior"); const pick = sk.find((s) => s.needs ? ctxs[s.needs] : true) || sk[0]; if (pick) combat.control("warrior", { skill: pick.skill, ctx: ctxs }); else toast("No gear skill equipped", 60); }
  else if (keys.parry && me.state === "idle") combat.control("warrior", { guard: true });
  if (pressed.g1) cycleWeapon(); if (pressed.g2) toggleSlot("oak-barrel-buckler"); if (pressed.g3) toggleSlot("tattered-banner-cloak"); if (pressed.g4) toggleSlot("tin-bucket-helm");
  if (pressed.gear || pressed.g5) { S.panel = "loadout"; S.sel = 0; }
  // enemies AI -> combat controls + physics control
  for (const e of S.enemies) enemyThink(e);
  world.step(1 / 60);
  for (const e of S.enemies) if (e.actor) { e.x = e.actor.x; e.y = e.actor.y; }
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
  for (const p of S.picks) { if (p.taken) continue; if (Math.abs(p.x / PPU - hero.x) < 0.9 && Math.abs(p.y - (hero.y - 0.6)) < 1.6) { S.prompt = "E — take " + (p.relic ? "Forgotten Bone Relic (+150 Mastery XP)" : GNAME[p.gear]); if (pressed.use) takePick(p); } }
  if (Math.abs(ANVIL_X / PPU - hero.x) < 1.4 && !S.prompt) { S.prompt = "E — use The Old Sexton's Anvil (upgrade & loadout)"; if (pressed.use) { S.panel = "anvil"; S.sel = 0; healTo(100); checkpoint(); sfx("clang"); } }
  // zones
  const zx = toSX(hero.x); const z = ZONES.find((z) => zx >= z.x0 && zx < z.x1) || ZONES[0];
  if (z.id !== S.zone) { S.zone = z.id; if (z.id > S.zoneShown) { S.zoneShown = z.id; toast("Zone " + z.id + " — " + z.name, 200, "#ffd9a0"); checkpoint(); } }
  if (z.id === 2) { if (hero.y > 2.5) S.routeHigh = true; else if (zx > 1650) S.routeLow = true; }
  // boss start
  if (!S.boss.started && zx > BOSS_X) { S.boss.started = true; S.boss.intro = 270; checkpoint();
    world.createBody({ name: "arenaGate", shape: "aabb", type: "static", mass: 0, x: ARENA.x / PPU - 0.3, y: 10, hw: 0.3, hh: 10 }); S.boss.wall = true; sfx("warn"); }
  // knockdown UI data
  S.kdUI = down ? combat.read("warrior").kd : null;
  if (down && S.kdUI && combat.tick % 4 === 0 && S.kdUI.target - combat.tick < 3 && S.kdUI.target >= combat.tick) {}
  // camera
  cam.target(toSX(hero.x), 360, { facing: S.face, vx: hero.vx * PPU });
  cam.step();
  for (const f of S.fx) f.t++; S.fx = S.fx.filter((f) => f.t < (f.life || 30));
  for (const t of S.toasts) t.t--; S.toasts = S.toasts.filter((t) => t.t > 0);
  if (S.feelT > 0) S.feelT--; if (S.hurtFlash > 0) S.hurtFlash--;
  // bone rattle footsteps soften as Composure grows
  if (hero.grounded && Math.abs(hero.vx) > 2 && S.t % 18 === 0) sfx(me.composure > 500 ? "softrattle" : "rattle");
}
function takePick(p) { p.taken = true; sfx("pickup");
  if (p.relic) { S.xp += 150; S.relic = true; toast("Forgotten Bone Relic! +150 Mastery XP for the anvil", 200, "#ffe28a"); return; }
  S.owned[p.gear] = combat.give("warrior", p.gear); equipGear(p.gear);
  const f = S.feel; toast("Equipped " + GNAME[p.gear] + " — speed " + f.run + "%, jump " + f.jump + "%, poise " + f.poise, 220, "#bfe6a8"); }

function enemyThink(e) {
  if (!e.alive) { if (e.actor) e.actor.control({ x: 0, y: 0, jump: false }); return; }
  const r = combat.read(e.id); const T = e.T;
  if (e.type === "warden" && (!S.boss.started || S.boss.intro > 0)) { if (e.actor) e.actor.control({ x: 0, y: 0, jump: false }); return; }
  const dx = hero.x - e.x, d = Math.abs(dx); const aggro = d < (e.type === "warden" ? 30 : 11);
  let mx = 0;
  if (r.state === "idle" && aggro && e.stun <= 0) {
    e.face = dx > 0 ? 1 : -1;
    if (e.type === "shade") { const want = 6; mx = d < want - 1 ? -Math.sign(dx) : d > want + 1.5 ? Math.sign(dx) : 0; if (Math.abs(e.x + mx * T.speed / 60 - e.x0) < 4) e.x += mx * T.speed / 60; e.y = 2.0 + Math.sin(S.t / 40 + e.x0) * 0.3;
      if (--e.cd <= 0 && d < T.range) { combat.control(e.id, { attack: "cinder" }); e.cd = T.cd; } }
    else {
      let move = T.move;
      if (e.type === "warden") { const hp = r.hp / T.hp; S.boss.phase = hp > 0.6 ? 1 : hp > 0.3 ? 2 : 3;
        const roll = (S.t * 7 + e.cd * 13) % 10; move = S.boss.phase === 1 ? (roll < 6 ? "censer" : "shove") : (roll < 4 ? "flail" : roll < 8 ? "censer" : "shove"); }
      if (d > T.range * 0.85) mx = Math.sign(dx);
      if (--e.cd <= 0 && d < T.range + 0.3 && Math.abs(hero.y - e.y) < 2.2) { combat.control(e.id, { attack: move }); e.cd = T.cd * (e.type === "warden" && S.boss.phase === 3 ? 0.65 : 1) | 0; }
    }
  }
  if (e.stun > 0) e.stun--;
  if (e.kb) { e.kb *= 0.85; if (Math.abs(e.kb) < 0.05) e.kb = 0; }
  if (e.actor) { e.actor.control({ x: mx, y: 0, jump: false }); if (e.kb) e.actor.vx = e.kb * 6; }
}
function contacts() {
  const me = combat.read("warrior");
  if (me.state === "active" && me.move && me.move.kind === "attack") { const reach = REACH[me.move.id] || 1;
    for (const e of S.enemies) { if (!e.alive) continue; const dx = (e.x - hero.x) * S.face; if (dx > -0.3 && dx < reach + e.T.w / 2 && Math.abs(e.y - hero.y) < e.T.h / 2 + 0.9) { const hr = combat.hit("warrior", e.id); S.dbg = e.id + ":" + JSON.stringify(hr); } } S.dbgA = (S.dbgA || 0) + 1; }
  for (const e of S.enemies) { if (!e.alive) continue; const r = combat.read(e.id); if (r.state !== "active" || !r.move || r.move.kind !== "attack") continue;
    if (r.move.id === "cinder") { if (r.move.t0 + MOVES.cinder.w === combat.tick - 1) { const tx = hero.x - e.x, ty = (hero.y) - e.y, L = Math.hypot(tx, ty) || 1, sp = Math.max(0.12, L / 40);
        S.shots.push({ owner: e.id, x: e.x - 0.3 * Math.sign(tx), y: e.y - 0.2, vx: tx / L * sp, vy: ty / L * sp, life: 46, live: true }); sfx("swing"); } continue; }
    const reach = e.T.range + 0.4; const dx = hero.x - e.x;
    if (Math.sign(dx) === e.face && Math.abs(dx) < reach && Math.abs(hero.y - e.y) < e.T.h / 2 + 1) combat.hit(e.id, "warrior"); }
}
function onEvent(ev) {
  const e = enemyById(ev.who); const hx = hero.x, hy = hero.y;
  switch (ev.k) {
    case "telegraph": { const en = enemyById(ev.who); if (en) { en.tell = { color: ev.color, from: ev.from, to: ev.to }; } if (ev.color === "red") sfx("warn"); else sfx("yellow"); break; }
    case "parried": if (ev.who === "warrior") { S.parries++; if (ev.clean) S.cleanParries++; const at = enemyById(ev.by); fx("spark", (hx + (at ? at.x : hx)) / 2, hy + 0.3, { c: "#fff4c0", life: 24 }); sfx("clang"); if (at) at.kb = Math.sign(at.x - hx) * 1.2; toast(ev.clean ? "PERFECT PARRY!" : "Parry!", 50, "#ffe9a0"); } break;
    case "parry-rejected": toast("RED tell — can't parry! DODGE!", 70, "#ff7a6a"); break;
    case "dodged": if (ev.who === "warrior") { S.dodges++; if (ev.clean) toast("Clean dodge!", 40, "#bde3ff"); } break;
    case "dodge": if (ev.who === "warrior") { S.dodgeT = 7; sfx("dodge"); } break;
    case "guarded": if (ev.who === "warrior") { fx("spark", hx + S.face * 0.5, hy + 0.2, { c: "#d9c38a" }); sfx("clang"); } break;
    case "unblockable": if (ev.who === "warrior") toast("Unblockable RED smash!", 60, "#ff7a6a"); break;
    case "hit": if (ev.who === "warrior") { S.lastHitBy = ev.by + "/" + ev.move; S.hurtFlash = 14; sfx("hurt"); cam.shake(0.35 + ev.dmg / 60); fx("burst", hx, hy + 0.2, { c: "#ff9966" }); }
      else if (e) { e.flash = 8; e.kb = Math.sign(e.x - hx) * (ev.dmg > 15 ? 1.6 : 0.8); fx("spark", e.x, e.y + 0.2, { c: "#fff2c8" }); sfx(equippedGear("weapon") === "rusted-bell-clapper" ? "thud" : "hit"); if (ev.dmg > 15) cam.shake(0.3); } break;
    case "posturebreak": if (e) { toast(ETYPE[e.type] && e.type === "warden" ? "The Warden is STAGGERED — punish him!" : "Posture broken!", 60, "#ffd36a"); sfx("break"); } break;
    case "knockdown": if (ev.who === "warrior") { toast(ev.mode === "bone-scramble" ? "KNOCKED DOWN — Bone Scramble! Mash ATTACK on the rattles!" : "KNOCKED DOWN — Composure Snap: press ATTACK on the heartbeat!", 160, "#ffb0a0"); sfx("break"); } break;
    case "bone": sfx("rattle"); break;
    case "heartbeat": sfx("beat"); break;
    case "comeback": if (ev.who === "warrior") { toast(ev.mode === "composure-snap" ? "COMPOSURE SNAP! The Heart of the Warrior!" : "Up again — scrambled back to your feet!", 110, "#ffe28a"); cam.shake(0.3); } break;
    case "hitstop": S.hitstop = Math.min(ev.ticks, 10); break;
    case "tierup": toast(GNAME[ev.gear] + " rose " + ev.from.toUpperCase() + " → " + ev.to.toUpperCase() + (ev.unlocked.length ? " — unlocked " + ev.unlocked.join(", ") : ""), 260, "#ffe28a"); sfx("tier"); applyFeel(); break;
    case "effect": if (ev.who === "warrior" && ev.effect) { const k = ev.effect.kind;
        if (k === "glide") { const p = combat.physics("warrior", PHYS_BASE).patch; hero.set({ gravity: p.gravity * ev.effect.gravityMul, fallMax: ev.effect.fallMax }); S.glide = ev.to - ev.from + 1; fx("glide", hx, hy, { life: 40 }); }
        if (k === "pin") { S.pin = ev.effect.hold; toast("Wall-pin! Picket jammed into the stone", 60); sfx("clang"); }
        if (k === "slam") { sfx("thud"); cam.shake(0.7); fx("ring", hx + S.face * 0.6, 0.1, { life: 30, c: "#ffcf7a" }); for (const en of S.enemies) if (en.alive && Math.abs(en.x - hx) < ev.effect.radius && Math.abs(en.y - hy) < 2.5) { en.stun = ev.effect.stun; en.kb = Math.sign(en.x - hx) * 2; en.flash = 10; } } } break;
    case "combo": if (ev.who === "warrior") toast("Combo: " + ev.combo + "!", 60, "#ffe9a0"); break;
    case "hp0": if (ev.who === "warrior") { if (window.__deaths) window.__deaths.push(S.zone + ":" + (S.lastHitBy || "?")); S.mode = "dying"; S.dead = 90; sfx("die"); } else if (e && e.alive) { e.alive = false; e.dead = 1; S.kills++; S.xp += e.T.xp; sfx("die"); if (e.T.xp) toast("+" + e.T.xp + " Mastery XP", 60, "#c8e6a0");
        if (e.type === "warden") { S.boss.done = true; S.mode = "victory"; S.final = { ticks: S.runTicks }; } } break;
  }
}
function respawn() { S.deaths++; const c = S.ckpt; combat.restore(c.snap); healTo(100); hero.x = c.x; hero.y = c.y; hero.vx = hero.vy = 0;
  S.enemies.forEach((e, i) => { e.alive = c.alive[i]; e.dead = e.alive ? 0 : 99; e.tell = null; e.stun = 0; if (e.alive) { e.x = e.x0; if (e.actor) { e.actor.x = e.x0; e.actor.vx = 0; } } });
  if (S.boss.started && !S.boss.done) { S.boss.intro = 60; }
  S.shots = []; S.mode = "play"; applyFeel(true); toast("You rise again from the grave dirt…", 140); }

// ---------- panels: loadout & anvil ----------
const ORDER = ["bent-fence-picket", "rusted-bell-clapper", "oak-barrel-buckler", "tattered-banner-cloak", "tin-bucket-helm"];
function panelInput() {
  const list = ORDER.filter(owns);
  if (pressed.esc || pressed.gear || (S.panel === "loadout" && pressed.g5) || (pressed.use && S.panel === "loadout")) { S.panel = null; return; }
  if (S.panel === "anvil" && pressed.use) { S.panel = null; toast("The anvil cools. The Mausoleum Gate waits to the east.", 160); return; }
  if (pressed.down) S.sel = (S.sel + 1) % Math.max(1, list.length); if (pressed.jump) S.sel = (S.sel - 1 + list.length) % Math.max(1, list.length);
  if (pressed.g1) cycleWeapon(); if (pressed.g2) toggleSlot("oak-barrel-buckler"); if (pressed.g3) toggleSlot("tattered-banner-cloak"); if (pressed.g4) toggleSlot("tin-bucket-helm");
  const g = list[S.sel]; if (!g) return;
  if (pressed.parry || pressed.right || pressed.left) toggleSlot(g);
  if (S.panel === "anvil" && pressed.attack) { const amt = Math.min(100, S.xp); if (amt <= 0) { toast("No Mastery XP left — earn more by fighting clean!", 90); return; }
    S.xp -= amt; combat.upgrade("warrior", S.owned[g], amt); sfx("clang"); for (const ev of combat.events()) onEvent(ev); }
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
  ctx.fillStyle = "rgba(0,0,0,0.38)"; ctx.beginPath(); ctx.ellipse(sx, toSY(Math.max(0, hero.grounded ? hero.y - 0.95 : 0)) + 2, 42, 9, 0, 0, 7); ctx.fill();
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
  const T = e.T, img = A[T.img]; if (!img) return; const r = combat.read(e.id);
  if (!e.alive) { e.dead++; if (e.dead > 70) return; }
  const w = img.width * T.k, h = img.height * T.k; const sx = toSX(e.x); const feet = T.fly ? toSY(e.y) + h * 0.45 : toSY(e.y - T.h / 2) + 4;
  let lunge = 0, lean = 0; if (r.state === "windup") lean = -0.06 * e.face; if (r.state === "active") lunge = 16 * e.face;
  const wob = r.state === "staggered" ? Math.sin(S.t / 2) * 0.06 : 0;
  ctx.save(); if (!e.alive) { ctx.globalAlpha = Math.max(0, 1 - e.dead / 70); }
  if (!T.fly) { ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.beginPath(); ctx.ellipse(sx, toSY(0) + 2, w * 0.35, 10, 0, 0, 7); ctx.fill(); }
  else { ctx.fillStyle = "rgba(255,170,60,0.10)"; ctx.beginPath(); ctx.ellipse(sx, toSY(0) + 2, 50, 8, 0, 0, 7); ctx.fill(); }
  ctx.translate(sx + lunge, feet + (e.alive ? 0 : e.dead * 0.6)); ctx.rotate(lean + wob);
  const tell = e.tell && combat.tick <= e.tell.to + 1 && e.alive ? e.tell : null;
  if (tell) { const pulse = 0.5 + 0.5 * Math.sin(S.t / 3); ctx.shadowColor = tell.color === "red" ? "rgba(255,40,30,0.95)" : "rgba(255,210,60,0.95)"; ctx.shadowBlur = 16 + pulse * 18; }
  if (e.flash > 0) { e.flash--; ctx.filter = "brightness(2)"; }
  const flip = T.faceR ? e.face < 0 : e.face > 0;
  drawImg(img, -w / 2, -h, w, h, flip); ctx.filter = "none"; ctx.shadowBlur = 0;
  ctx.restore();
  if (tell) { const yTop = feet - h - 22; const col = tell.color === "red" ? "#ff3b2f" : "#ffd23c";
    ctx.save(); ctx.fillStyle = col; ctx.strokeStyle = "#160a06"; ctx.lineWidth = 4; ctx.font = "bold 40px Georgia"; ctx.textAlign = "center"; ctx.strokeText("!", sx, yTop); ctx.fillText("!", sx, yTop);
    ctx.globalAlpha = 0.85; ctx.lineWidth = 4; ctx.strokeStyle = col; ctx.beginPath(); ctx.ellipse(sx + e.face * 30, toSY(0) + 2, 70, 14, 0, 0, 7); ctx.stroke();
    ctx.font = "bold 13px Georgia"; ctx.fillText(tell.color === "red" ? "DODGE" : "PARRY", sx, yTop + 18); ctx.restore(); }
  if (e.alive && (r.hp < T.hp || e.type === "warden") && e.type !== "warden") { ctx.fillStyle = "#1b0f0f"; ctx.fillRect(sx - 30, feet - h - 8, 60, 5); ctx.fillStyle = "#c8443a"; ctx.fillRect(sx - 30, feet - h - 8, 60 * r.hp / T.hp, 5); }
  if (e.stun > 0 && e.alive) { ctx.fillStyle = "#ffe28a"; ctx.font = "16px Georgia"; ctx.textAlign = "center"; ctx.fillText("✦ stunned ✦", sx, feet - h - 14); }
}
function drawAnvil() { const x = ANVIL_X, y = GY; ctx.save();
  const g = ctx.createRadialGradient(x, y - 40, 5, x, y - 40, 120); g.addColorStop(0, "rgba(255,170,70,0.45)"); g.addColorStop(1, "rgba(255,120,40,0)"); ctx.fillStyle = g; ctx.fillRect(x - 130, y - 170, 260, 180);
  if (A["slab-short"]) ctx.drawImage(A["slab-short"], x - 46, y - 46, 92, 46);
  ctx.fillStyle = "#2b2a30"; ctx.strokeStyle = "#0d0c10"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - 58, y - 78); ctx.lineTo(x + 52, y - 78); ctx.quadraticCurveTo(x + 82, y - 76, x + 92, y - 66); ctx.lineTo(x + 40, y - 60); ctx.lineTo(x + 26, y - 46); ctx.lineTo(x - 26, y - 46); ctx.lineTo(x - 36, y - 60); ctx.lineTo(x - 58, y - 62); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "rgba(255,190,110,0.5)"; ctx.fillRect(x - 54, y - 78, 100, 4);
  ctx.fillStyle = "#e9c88a"; ctx.font = "italic 15px Georgia"; ctx.textAlign = "center"; ctx.fillText("The Old Sexton's Anvil", x, y - 96); ctx.restore(); }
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
  if (!ONLY || ONLY === 1) drawSky(L, view);
  if (!ONLY || ONLY === 2) drawRidge(L, view);
  if (!ONLY || ONLY === 3) drawCrypts(L, view);
  if (ONLY && ONLY < 4) { ctx.setTransform(1, 0, 0, 1, 0, 0); return; }
  const left = view.left;
  // play layer
  ctx.setTransform(...L.play);
  { // painted mossy flagstone path + earthen embankment (4layer-v2), tiled across the play plane
    const G = A.groundTile, gy = GY - Math.round(LY.groundLip * LY.groundS) - 4; ctx.fillStyle = "#120d0c"; ctx.fillRect(left - 10, gy + 20, VW + 20, VH - gy);
    for (let x = Math.floor(left / G.width) * G.width; x < left + VW + G.width; x += G.width) ctx.drawImage(G, x, gy);
    const sh = ctx.createLinearGradient(0, GY + 10, 0, VH); sh.addColorStop(0, "rgba(14,12,30,0)"); sh.addColorStop(1, "rgba(10,8,24,0.55)"); ctx.fillStyle = sh; ctx.fillRect(left - 10, GY + 10, VW + 20, VH - GY);
    for (const [n, x] of PROPS) { if (n !== "lamp-post" || x < left - 300 || x > left + VW + 300) continue; // warm lantern pool on the ground
      ctx.save(); ctx.translate(x, GY + 2); ctx.scale(1, 0.25); const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 260); g.addColorStop(0, "rgba(255,176,80,0.42)"); g.addColorStop(1, "rgba(255,150,60,0)"); ctx.fillStyle = g; ctx.fillRect(-260, -260, 520, 520); ctx.restore(); }
  }
  for (const [n, x] of PROPS) { if (x < left - 300 || x > left + VW + 300) continue; const im = A[n]; ctx.drawImage(im, x - im.width / 2, GY + 6 - im.height, im.width, im.height); }
  for (const p of PLATS) { const top = toSY(p[2]);
    if (!p[3]) { ctx.fillStyle = "#1c1720"; ctx.fillRect(p[0] + 6, top + 22, p[1] - p[0] - 12, GY - top - 22); ctx.fillStyle = "rgba(60,50,70,0.6)"; for (let y = top + 34; y < GY; y += 26) ctx.fillRect(p[0] + 6, y, p[1] - p[0] - 12, 2); }
    drawLedge(p[0], p[1], top); }
  // zone 2 sign
  ctx.fillStyle = "#d8c08a"; ctx.font = "italic 16px Georgia"; ctx.textAlign = "center"; ctx.fillText("↑ crypt roofs   ·   foggy tomb alley →", 1230, GY - 150);
  drawAnvil();
  if (S.boss.wall) { ctx.fillStyle = "rgba(20,16,26,0.9)"; for (let i = 0; i < 9; i++) ctx.fillRect(ARENA.x - 30 + i * 7, GY - 320, 4, 320); ctx.fillRect(ARENA.x - 34, GY - 324, 70, 8); }
  for (const p of S.picks) { if (p.taken) continue; const x = p.x, y = toSY(p.y) + Math.sin(S.t / 20) * 5; const gl = ctx.createRadialGradient(x, y, 2, x, y, 60); gl.addColorStop(0, p.relic ? "rgba(180,255,190,0.6)" : "rgba(255,220,140,0.55)"); gl.addColorStop(1, "rgba(255,200,120,0)"); ctx.fillStyle = gl; ctx.fillRect(x - 60, y - 60, 120, 120);
    if (p.relic) { ctx.drawImage(A["hero-idle"], 30, 0, 90, 70, x - 22, y - 18, 45, 35); continue; }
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
  drawFore(L, view);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // fog + vignette
  const vg = ctx.createRadialGradient(VW / 2, VH / 2, 300, VW / 2, VH / 2, 800); vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,0.55)"); ctx.fillStyle = vg; ctx.fillRect(0, 0, VW, VH);
  if (S.hurtFlash) { ctx.fillStyle = "rgba(160,20,20," + S.hurtFlash / 40 + ")"; ctx.fillRect(0, 0, VW, VH); }
  const redNear = S.enemies.some((e) => e.alive && e.tell && e.tell.color === "red" && combat.tick <= e.tell.to && Math.abs(e.x - hero.x) < 6);
  if (redNear) { ctx.strokeStyle = "rgba(255,40,30," + (0.35 + 0.25 * Math.sin(S.t / 3)) + ")"; ctx.lineWidth = 18; ctx.strokeRect(9, 9, VW - 18, VH - 18); }
  if (!ONLY) drawHUD();
}
function bar(x, y, w, h, v, col, label) { ctx.fillStyle = "rgba(10,6,14,0.75)"; ctx.fillRect(x - 2, y - 2, w + 4, h + 4); ctx.fillStyle = col; ctx.fillRect(x, y, w * Math.max(0, Math.min(1, v)), h); ctx.strokeStyle = "#8a7550"; ctx.lineWidth = 1; ctx.strokeRect(x - 2, y - 2, w + 4, h + 4);
  ctx.fillStyle = "#e9dcb4"; ctx.font = "12px Georgia"; ctx.textAlign = "left"; ctx.fillText(label, x + 4, y + h - 2); }
function fmt(t) { const s = Math.floor(t / 60); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }
function drawHUD() {
  const me = combat.read("warrior");
  ctx.fillStyle = "rgba(12,8,18,0.62)"; ctx.fillRect(14, 12, 330, 108); ctx.strokeStyle = "#6e5a3a"; ctx.strokeRect(14, 12, 330, 108);
  ctx.fillStyle = "#efe2bb"; ctx.font = "bold 16px Georgia"; ctx.textAlign = "left"; ctx.fillText("THE SKELETON WARRIOR", 24, 32);
  bar(24, 40, 300, 14, me.hp / 100, "#b8382e", "Bones " + me.hp);
  bar(24, 60, 300, 10, me.posture / 100, "#d79a3a", "Posture");
  bar(24, 76, 300, 10, me.composure / 1000, "#5fa8c8", "Composure " + me.composure);
  ctx.fillStyle = "#cfe3a8"; ctx.font = "13px Georgia"; ctx.fillText("Mastery XP: " + S.xp + "   Kills: " + S.kills + "   Parries: " + S.parries, 24, 108);
  // gear slots
  const slots = [["weapon", "1"], ["offhand", "2"], ["cloak", "3"], ["head", "4"]]; let x = 360;
  for (const [slot, key] of slots) { const g = equippedGear(slot); ctx.fillStyle = "rgba(12,8,18,0.7)"; ctx.fillRect(x, 14, 64, 64); ctx.strokeStyle = "#6e5a3a"; ctx.strokeRect(x, 14, 64, 64);
    if (g) { const im = g === "bent-fence-picket" ? A.picketR : A[GIMG[g]]; const s = Math.min(56 / im.width, 56 / im.height); ctx.drawImage(im, x + 32 - im.width * s / 2, 46 - im.height * s / 2, im.width * s, im.height * s);
      const pi = pieceInfo(g); const t = TIERS.indexOf(pi.tier); ctx.fillStyle = TIERCOL[t]; ctx.fillRect(x, 66, 64, 12); ctx.fillStyle = "#140c08"; ctx.font = "bold 10px Georgia"; ctx.textAlign = "center"; ctx.fillText(pi.tier.toUpperCase(), x + 32, 76); }
    else { ctx.fillStyle = "#6c5f50"; ctx.font = "11px Georgia"; ctx.textAlign = "center"; ctx.fillText(slot === "weapon" ? "fists" : "empty", x + 32, 50); }
    ctx.fillStyle = "#d8c590"; ctx.font = "10px Georgia"; ctx.textAlign = "left"; ctx.fillText(key, x + 3, 25); x += 70; }
  // feel indicator
  const f = S.feel; ctx.textAlign = "left"; ctx.font = (S.feelT > 0 ? "bold " : "") + "13px Georgia"; ctx.fillStyle = S.feelT > 0 ? "#ffe9a0" : "#bfb08c";
  ctx.fillText("Feel — speed " + f.run + "% · jump " + f.jump + "% · poise " + f.poise + " · load " + f.weight, 360, 96);
  // timer + zone
  ctx.textAlign = "center"; ctx.fillStyle = "#efe2bb"; ctx.font = "bold 22px Georgia"; ctx.fillText(fmt(S.runTicks), VW - 90, 40); ctx.font = "12px Georgia"; ctx.fillText("STAGE 1 · ZONE " + S.zone + "/6", VW - 90, 58);
  ctx.font = "italic 13px Georgia"; ctx.fillText(ZONES[S.zone - 1].name, VW - 90, 74);
  // toasts
  S.toasts.forEach((t, i) => { ctx.globalAlpha = Math.min(1, t.t / 30); ctx.font = "bold 20px Georgia"; ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillText(t.text, VW / 2 + 2, 172 + i * 30); ctx.fillStyle = t.color; ctx.fillText(t.text, VW / 2, 170 + i * 30); ctx.globalAlpha = 1; });
  if (S.prompt) { ctx.font = "16px Georgia"; const w = ctx.measureText(S.prompt).width + 30; ctx.fillStyle = "rgba(12,8,18,0.8)"; ctx.fillRect(VW / 2 - w / 2, VH - 64, w, 32); ctx.fillStyle = "#ffe9b0"; ctx.fillText(S.prompt, VW / 2, VH - 43); }
  // boss bar + line
  const W = S.enemies.find((e) => e.type === "warden");
  if (S.boss.started && W.alive) { const r = combat.read(W.id); ctx.fillStyle = "rgba(12,8,18,0.75)"; ctx.fillRect(VW / 2 - 300, VH - 58, 600, 30); bar(VW / 2 - 290, VH - 50, 580, 14, r.hp / W.T.hp, "#8e2a6a", "THE MAUSOLEUM BULLY · Graveyard Warden — phase " + S.boss.phase); }
  if (S.boss.intro > 0) { ctx.fillStyle = "rgba(8,5,12,0.86)"; ctx.fillRect(140, 250, 1000, 110); ctx.strokeStyle = "#a07a40"; ctx.strokeRect(140, 250, 1000, 110);
    ctx.fillStyle = "#ffcf8a"; ctx.font = "bold 16px Georgia"; ctx.textAlign = "left"; ctx.fillText("THE MAUSOLEUM BULLY", 160, 274); ctx.fillStyle = "#f3e6c4"; ctx.font = "italic 19px Georgia";
    ctx.fillText("\u201cWho's gonna stop me \u2014 YOU?! You're that creaking skeleton from outside the mausoleum,", 160, 304); ctx.fillText("from that little unmarked grave nobody ever visits!\u201d", 160, 332); }
  if (S.kdUI) { const kd = S.kdUI; const until = kd.target - combat.tick; ctx.save(); ctx.translate(toSX(hero.x) - cam.view().left, toSY(hero.y) - 120); const pulse = Math.max(0, 1 - Math.abs(until) / 12);
    ctx.strokeStyle = "rgba(255,230,160," + (0.4 + pulse * 0.6) + ")"; ctx.lineWidth = 3 + pulse * 5; ctx.beginPath(); ctx.arc(0, 0, 22 + pulse * 14, 0, 7); ctx.stroke(); ctx.fillStyle = "#ffe9b0"; ctx.font = "bold 14px Georgia"; ctx.textAlign = "center"; ctx.fillText("RISE! " + (kd.got || 0) + "/" + kd.need, 0, 5); ctx.restore(); }
  ctx.font = "11px Georgia"; ctx.textAlign = "left"; ctx.fillStyle = "rgba(230,215,180,0.75)"; ctx.fillText("A/D move · W/Space jump · J attack · K parry (hold guard) · L dodge · U skill · E interact · 1-4 gear · Tab loadout · R restart · M sound", 16, VH - 10);
  if (S.panel) drawPanel();
  if (S.mode === "dying" || S.mode === "dead") { ctx.fillStyle = "rgba(20,0,0,0.55)"; ctx.fillRect(0, 0, VW, VH); ctx.fillStyle = "#f0d8c0"; ctx.font = "bold 40px Georgia"; ctx.textAlign = "center"; ctx.fillText("Your bones scatter…", VW / 2, VH / 2); }
  if (S.mode === "victory") drawVictory();
}
function drawPanel() {
  const list = ORDER.filter(owns); const anvil = S.panel === "anvil";
  ctx.fillStyle = "rgba(6,4,10,0.86)"; ctx.fillRect(250, 120, 780, 470); ctx.strokeStyle = "#b08a4a"; ctx.lineWidth = 2; ctx.strokeRect(250, 120, 780, 470);
  ctx.textAlign = "center"; ctx.fillStyle = "#ffd9a0"; ctx.font = "bold 26px Georgia"; ctx.fillText(anvil ? "THE OLD SEXTON'S ANVIL" : "LOADOUT", 640, 158);
  ctx.font = "italic 14px Georgia"; ctx.fillStyle = "#d8c8a0"; ctx.fillText(anvil ? "Choose which piece drinks your Mastery XP.  W/S select · J pour 100 XP · K toggle equip · E leave" : "W/S select · K toggle equip · 1-4 quick swap · Tab/E close", 640, 182);
  ctx.textAlign = "left"; ctx.fillStyle = "#cfe3a8"; ctx.font = "bold 16px Georgia"; ctx.fillText("Mastery XP to pour: " + S.xp, 280, 214);
  if (!list.length) { ctx.fillStyle = "#bba"; ctx.fillText("No gear found yet — you are pure bare bones.", 280, 260); }
  list.forEach((g, i) => { const y = 232 + i * 66; const pi = pieceInfo(g); const t = TIERS.indexOf(pi.tier); const sel = i === S.sel;
    ctx.fillStyle = sel ? "rgba(120,90,40,0.35)" : "rgba(40,30,40,0.35)"; ctx.fillRect(272, y, 736, 58); if (sel) { ctx.strokeStyle = "#ffd56a"; ctx.strokeRect(272, y, 736, 58); }
    const im = g === "bent-fence-picket" ? A.picketR : A[GIMG[g]]; const s = Math.min(70 / im.width, 50 / im.height); ctx.drawImage(im, 312 - im.width * s / 2, y + 29 - im.height * s / 2, im.width * s, im.height * s);
    ctx.fillStyle = "#efe2bb"; ctx.font = "bold 16px Georgia"; ctx.fillText(GNAME[g] + (pi.equipped ? "   [EQUIPPED]" : ""), 360, y + 22);
    ctx.font = "13px Georgia"; ctx.fillStyle = TIERCOL[t]; const nx = pi.next; ctx.fillText(pi.tier.toUpperCase() + "  ·  xp " + pi.xp + (nx ? " / " + nx : " (max)") + (pi.rules.length ? "  ·  rules: " + pi.rules.join(", ") : ""), 360, y + 44);
    ctx.fillStyle = "rgba(255,255,255,0.12)"; ctx.fillRect(780, y + 34, 210, 8); ctx.fillStyle = TIERCOL[Math.min(3, t + 1)]; const base = [0, 100, 400, 1200][t]; ctx.fillRect(780, y + 34, nx ? 210 * (pi.xp - base) / (nx - base) : 210, 8); });
  const f = S.feel; ctx.fillStyle = "#ffe9a0"; ctx.font = "15px Georgia"; ctx.fillText("Gear-feel now: speed " + f.run + "% · jump " + f.jump + "% · poise " + f.poise + " · load " + f.weight + "   (Combat Mastery → Physics v2)", 280, 572);
}
function drawVictory() { const F = S.final; ctx.fillStyle = "rgba(6,4,10,0.84)"; ctx.fillRect(0, 0, VW, VH); ctx.textAlign = "center"; ctx.fillStyle = "#ffd98a"; ctx.font = "bold 46px Georgia"; ctx.fillText("VICTORY — The Little Graveyard", VW / 2, 190);
  ctx.fillStyle = "#efe2bb"; ctx.font = "italic 20px Georgia"; ctx.fillText("The bully who mocked the unmarked grave lies in the dirt. Nobody overlooks you now.", VW / 2, 236);
  const tiers = ORDER.filter(owns).map((g) => GNAME[g] + ": " + pieceInfo(g).tier.toUpperCase());
  const lines = ["Run time: " + fmt(F.ticks), "Parries: " + S.parries + " (" + S.cleanParries + " perfect)   ·   Dodges: " + S.dodges + "   ·   Kills: " + S.kills + "   ·   Deaths: " + S.deaths, "Route: " + (S.routeHigh && S.routeLow ? "both" : S.routeHigh ? "high (crypt roofs)" : S.routeLow ? "low (foggy tomb alley)" : "—") + (S.relic ? "   ·   Bone Relic found" : ""), ...(tiers.length ? tiers : ["Finished BARE BONES — no gear at all!"])];
  ctx.font = "19px Georgia"; lines.forEach((l, i) => ctx.fillText(l, VW / 2, 300 + i * 32)); ctx.fillStyle = "#ffe9b0"; ctx.font = "bold 22px Georgia"; ctx.fillText("Press R / tap to replay", VW / 2, 620); }

// ---------- boot + loop ----------
(async function boot() {
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, VW, VH); ctx.fillStyle = "#e9dcb4"; ctx.font = "24px Georgia"; ctx.textAlign = "center"; ctx.fillText("Digging up the Little Graveyard…", VW / 2, VH / 2);
  await Promise.all([...names.map((n) => load(n, ".png")), ...plates.map((n) => load(n, ".jpg")), ...layerPngs.map((n) => load(n, ".png")), initAudio()]);
  A.picketR = flipped(A["gear-picket"]); buildLayers();
  A.dark = {}; A.dark2 = {}; for (const n of ["headstone", "fence", "lamp-post", "grave-mound"]) { A.dark[n] = darkened(A[n], 0.55); A.dark2[n] = darkened(A[n], 0.93); }
  newGame();
  if (Q.get("shot")) { try { setupShot(+Q.get("shot")); } catch (e) { if (e !== "STOP") console.error(e); } }
  let last = performance.now(), acc = 0;
  function frame(now) { acc += Math.min(100, now - last); last = now;
    while (acc >= 1000 / 60) { acc -= 1000 / 60; if (S.mode === "dying") { if (--S.dead <= 0) respawn(); } else step(); for (const k in pressed) pressed[k] = false; if (audio && audioOn) try { audio.step(1 / 60); } catch (e) {} }
    render(); requestAnimationFrame(frame); }
  requestAnimationFrame(frame);
  window.SW = { get S() { return S; }, combat: () => combat, hero: () => hero, step, render, setupShot, newGame };
})();

// ---------- deterministic screenshot / test scenes (?shot=N) ----------
function tp(px, ym = 0.95) { hero.x = px / PPU; hero.y = ym; hero.vx = hero.vy = 0; for (let i = 0; i < 90; i++) { cam.target(px, 360, { facing: S.face, vx: 0 }); cam.step(); } }
function sim(n, input) { for (let i = 0; i < n; i++) { if (input) input(i); step(); for (const k in pressed) pressed[k] = false; } }
function robotRun(maxTicks) {
  const log = { zones: [], picks: [] }; let t = 0;
  while (t < maxTicks && S.mode !== "victory") {
    if (S.mode === "dying") { if (--S.dead <= 0) respawn(); t++; continue; }
    keys.right = true; keys.left = false; keys.jump = false;
    const near = S.enemies.filter((e) => e.alive && Math.abs(e.x - hero.x) < 1.9 && Math.abs(e.y - hero.y) < 2.0 && (e.type !== "warden" || (S.boss.started && S.boss.intro === 0)));
    if (near.length) { keys.right = false; S.face = near[0].x > hero.x ? 1 : -1; }
    for (const e of S.enemies) { if (!e.alive || !e.tell) continue; const dt = e.tell.from - combat.tick; if (Math.abs(e.x - hero.x) < 9) { if (e.tell.color === "yellow" && dt === 2) pressed.parry = true; if (e.tell.color === "red" && dt === 3) pressed.dodge = true; } }
    const tellSoon = S.enemies.some((e) => e.alive && e.tell && e.tell.to >= combat.tick - 1 && e.tell.from - combat.tick < 30 && Math.abs(e.x - hero.x) < 9); if (S.shots.some((q) => q.live && Math.abs(q.x - hero.x) < 1.1 && Math.abs(q.y - hero.y) < 1.4) && combat.read("warrior").state === "idle") pressed.parry = true;
    if (!pressed.parry && !pressed.dodge && near.length && !tellSoon && combat.read("warrior").state === "idle") pressed.attack = true;
    if (combat.read("warrior").state === "knockdown" && t % 5 === 0) pressed.attack = true;
    if (!near.length && Math.abs(hero.vx) < 0.5 && hero.grounded) S.stuck = (S.stuck || 0) + 1; else S.stuck = 0; if ((hero.wall || S.stuck > 6) && t % 40 < 20) keys.jump = true;
    if (S.prompt && S.prompt.indexOf("take") >= 0) pressed.use = true;
    const z = S.zone; step(); for (const k in pressed) pressed[k] = false; t++;
    if (S.zone !== z && !log.zones.find((q) => q.z === S.zone)) log.zones.push({ z: S.zone, t });
    if (S.panel) S.panel = null;
  }
  keys.right = false;
  return { ticks: t, seconds: Math.round(t / 60), victory: S.mode === "victory", zone: S.zone, kills: S.kills, deaths: S.deaths, parries: S.parries, dodges: S.dodges, owned: Object.keys(S.owned), zones: log.zones, hash: combat.hash() };
}
function setupShot(n) {
  if (n === 9) { window.__deaths = []; const r = robotRun(60 * 60 * 8); r.deathLog = window.__deaths.slice(0, 12); r.hx = +(hero.x * PPU).toFixed(0); r.hy = +hero.y.toFixed(2); r.grounded = hero.grounded; r.wall = hero.wall; r.st = combat.read("warrior").state; r.dbg = S.dbg; r.dbgA = S.dbgA; r.near = S.enemies.filter((e) => e.alive && Math.abs(e.x - hero.x) < 8).map((e) => e.id + "@" + (e.x * PPU).toFixed(0) + "," + e.y.toFixed(2) + ":" + combat.read(e.id).state + ":hp" + combat.read(e.id).hp); const pre = document.createElement("pre"); pre.id = "out"; pre.textContent = "ROBOT " + JSON.stringify(r); document.body.appendChild(pre); return; }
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
    combat.upgrade("warrior", S.owned["bent-fence-picket"], 450); combat.upgrade("warrior", S.owned["oak-barrel-buckler"], 130); combat.events(); applyFeel(true); tp(ANVIL_X); S.zone = 5; S.zoneShown = 5; S.panel = "anvil"; S.sel = 0; S.toasts = []; }
  if (n === 5) { for (const g of ["bent-fence-picket", "oak-barrel-buckler", "tin-bucket-helm"]) { S.picks.find((p) => p.gear === g).taken = true; S.owned[g] = combat.give("warrior", g); equipGear(g); }
    S.enemies.forEach((e) => { if (e.type !== "warden") { e.alive = false; e.dead = 99; } }); S.zoneShown = 6; tp(6000); sim(75, () => { keys.right = true; }); keys.right = false; sim(80); }
}
