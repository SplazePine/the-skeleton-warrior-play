// Stage 1 "The Little Graveyard" — v0.4 handcrafted vertical layout (t736u: collision + level redesign).
// Pure data + Canvas painters. Physics is Physics System v2 (static AABB blocks, oneWay ledges); this file never steps physics.
export const WORLD_W = 7800, FLOOR = -8;
// solid terrain [x0px, x1px, topM, bottomM, style]
export const BLOCKS = [
  [-40, 420, 1.8, FLOOR, "earth"],            // Z1 quiet grave terrace (spawn)
  [420, 520, 1.2, FLOOR, "stone"], [520, 620, 0.6, FLOOR, "stone"], // broken stone steps
  [620, 900, 0, FLOOR, "earth"],
  [900, 1060, -0.6, FLOOR, "earth"],          // sunken grave trench
  [1060, 1400, 0.2, FLOOR, "earth"], [1300, 1400, 0.8, 0.2, "stone"], // uneven footing + crypt step
  [1400, 2720, -2.0, FLOOR, "earth"],         // Z2 low: Foggy Tomb Alley floor
  [1480, 1760, 1.9, 1.0, "roof"], [1760, 2000, 2.9, 1.0, "roof"], [2240, 2520, 3.6, 1.0, "roof"], [2520, 2690, 2.6, 1.0, "roof"], // Z2 high: crypt roofs
  [2720, 2760, -1.3, FLOOR, "stone"], [2760, 2800, -0.6, FLOOR, "stone"], [2800, 3120, 0, FLOOR, "earth"], // alley exit + merge yard
  [3120, 3720, -2.6, FLOOR, "earth"],         // Z3 bone chasm floor (spiked grate)
  [3260, 3400, 0.4, -2.6, "pillar"], [3520, 3640, 1.0, -2.6, "pillar"],
  [3720, 4080, 0, FLOOR, "earth"], [4080, 4520, 2.55, FLOOR, "tower"], // bell-tower floor + upper landing
  [4520, 4620, 1.7, FLOOR, "stone"], [4620, 4720, 0.85, FLOOR, "stone"], [4720, 4820, 0, FLOOR, "earth"],
  [4820, 5520, -1.6, FLOOR, "earth"],         // Z4 ossuary basin
  [5520, 5570, -0.85, FLOOR, "stone"], [5570, 5620, -0.2, FLOOR, "stone"], [5620, 5700, 0.3, FLOOR, "stone"], [5700, 6300, 0.9, FLOOR, "stone"], // Z5 raised sanctuary
  [6300, 6400, 0.3, FLOOR, "stone"], [6400, 6500, -0.3, FLOOR, "stone"], [6500, 6600, -0.9, FLOOR, "stone"], // Z6 grand broken stair
  [6600, 7840, -1.5, FLOOR, "earth"]          // Warden courtyard
];
// one-way ledges [x0, x1, topM, style]
export const ONEWAYS = [
  [3300, 3500, 2.0, "iron"],                                   // chasm rafters (XP cache)
  [3780, 3920, 0.85, "iron"], [3880, 4040, 1.7, "iron"],        // bell-tower tiers 1-2
  [4150, 4330, 3.6, "ledge"],                                  // tower rafter: flank the Brute
  [4840, 4960, -0.5, "ledge"], [4990, 5110, 0.6, "ledge"], [5130, 5250, 1.7, "ledge"], [5270, 5410, 2.8, "ledge"], [5400, 5510, -0.5, "ledge"], // ossuary balconies + secret rafters
  [6680, 6840, -0.4, "ledge"], [7560, 7720, -0.4, "ledge"]     // boss flank ledges
];
export const BRIDGE = { x0: 2000, x1: 2240, top: 2.9 };        // crumbling stone bridge (shake 40 ticks, fall, reset 240)
export const CENSER = { px: 1850, py: 1.0, L: 1.9, A: 1.15, T: 144, r: 0.3, dmg: 10 };
export const GATE = { x: 3000, h: 3.6 }, LEVER = { x: 2900, top: 0 };
export const SPIKES = { x0: 3120, x1: 3720, y: -2.6, h: 0.45, dmg: 12 };
export const ZONES = [
  { id: 1, name: "The Unmarked Grave", x0: 0, x1: 1400 },
  { id: 2, name: "Crypt Roofs · Foggy Tomb Alley", x0: 1400, x1: 3050 },
  { id: 3, name: "The Bone Chasm & Bell-Tower", x0: 3050, x1: 4700 },
  { id: 4, name: "The Sunken Ossuary", x0: 4700, x1: 5700 },
  { id: 5, name: "The Old Sexton's Anvil", x0: 5700, x1: 6300 },
  { id: 6, name: "The Mausoleum Gate", x0: 6300, x1: 7800 }
];
export const PICKS = [
  { gear: "bent-fence-picket", x: 860, y: 0.35 },
  { gear: "oak-barrel-buckler", x: 1600, y: -1.65 },
  { gear: "tin-bucket-helm", x: 2640, y: -1.65 },
  { gear: "tattered-banner-cloak", x: 2460, y: 3.95 },
  { xp: 60, x: 2330, y: 3.95 },
  { xp: 40, x: 3400, y: 2.35 },
  { gear: "rusted-bell-clapper", x: 4460, y: 2.9 },
  { relic: true, x: 5340, y: 3.15 }
];
// [type, x, surfaceTopM]  (shades: hover centre = top + 2.0)
export const ENEMIES = [
  ["ghoul", 1180, 0.2], ["ghoul", 1880, 2.9], ["shade", 2400, 3.6], ["ghoul", 2300, -2.0], ["ghoul", 2420, -2.0], ["ghoul", 2540, -2.0],
  ["ghoul", 2950, 0], ["shade", 3460, 0.6], ["ghoul", 3760, 0], ["shade", 3990, 1.7], ["brute", 4300, 2.55],
  ["ghoul", 4980, -1.6], ["shade", 5100, -1.6], ["brute", 5250, -1.6],
  ["warden", 7300, -1.5]
];
export const PROPS = [ ["grave-mound", 210, 1.8], ["headstone", 90, 1.8], ["headstone", 330, 1.8], ["fence", 700, 0], ["lamp-post", 640, 0], ["headstone", 1120, 0.2], ["fence", 1210, 0.2],
  ["headstone", 1560, -2.0], ["lamp-post", 2080, -2.0], ["headstone", 2600, -2.0], ["headstone", 1620, 1.9], ["fence", 2400, 3.6],
  ["lamp-post", 2850, 0], ["headstone", 3060, 0], ["fence", 3760, 0], ["lamp-post", 4140, 2.55], ["headstone", 4760, 0],
  ["headstone", 4900, -1.6], ["headstone", 5460, -1.6], ["lamp-post", 5760, 0.9], ["lamp-post", 6240, 0.9], ["fence", 6680, -1.5], ["headstone", 7760, -1.5], ["lamp-post", 6640, -1.5], ["lamp-post", 7700, -1.5] ];
// breakables [kind, x, topM]: coffin / urn / barrel / crate -> XP embers
export const BREAKS = [ ["coffin", 700, 0], ["urn", 770, 0], ["urn", 815, 0], ["barrel", 1680, -2.0], ["barrel", 2200, -2.0], ["crate", 2480, 3.6],
  ["urn", 3200, -2.6], ["coffin", 3800, 0], ["urn", 4880, -1.6], ["urn", 5470, -1.6], ["crate", 5800, 0.9], ["crate", 6200, 0.9] ];
export const BREAK_SIZE = { coffin: [1.4, 0.55, 25], urn: [0.45, 0.7, 10], barrel: [0.62, 0.85, 15], crate: [1.15, 0.7, 15] }; // w, h (m), xp
export const ANVIL = { x: 6000, top: 0.9 }, BOSS_X = 6720, ARENA = { x: 6600, w: 1200, floor: -1.5 };
// robot nav hints (feet height y0): stand = stop + straight jump, run = jump while running, walk = no auto-jumps, left = back up
export const ROBOT_NAV = [ { x0: 1340, x1: 1430, y0: 0.8, act: "walk" }, { x0: 3925, x1: 4075, y0: 0, act: "left" }, { x0: 3840, x1: 3924, y0: 0, act: "stand" },
  { x0: 3880, x1: 3950, y0: 0.85, act: "stand" }, { x0: 3990, x1: 4030, y0: 1.7, act: "run" } ];
export const BACKWALLS = [ { x0: 1400, x1: 2720, y0: -2.0, y1: 1.0, kind: "catacomb" }, { x0: 3720, x1: 4080, y0: 0, y1: 5.6, kind: "tower" }, { x0: 4820, x1: 5520, y0: -1.6, y1: 3.8, kind: "ossuary" }, { x0: 5700, x1: 6300, y0: 0.9, y1: 4.2, kind: "sanctuary" } ];

// ---------- painters (Hand-Painted Gothic 2.5D: painted asset textures + procedural masonry, mossy caps, depth shading) ----------
export function createPainter({ ctx, A, PPU, GY, VW, VH }) {
  const toSY = (m) => GY - m * PPU;
  const mk = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  let seed = 991; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  function masonry(base, mossy) { const W = 256, H = 192, c = mk(W, H), g = c.getContext("2d"); g.fillStyle = "#120f17"; g.fillRect(0, 0, W, H);
    let y = 0; let row = 0; while (y < H) { const h = row % 2 ? 44 : 52; let x = -(row * 37 % 60);
      while (x < W) { const w = 56 + Math.floor(rnd() * 44); const t = rnd() * 0.22 - 0.11; const col = (k) => "rgb(" + base.map((v) => Math.max(0, Math.min(255, Math.round(v * (1 + t) * k)))).join(",") + ")";
        for (const ox of [0, -W, W]) { const X = x + ox + 2, Y = y + 2, w2 = w - 4, h2 = h - 4; if (X > W || X + w2 < 0) continue;
          const gr = g.createLinearGradient(0, Y, 0, Y + h2); gr.addColorStop(0, col(1.25)); gr.addColorStop(0.5, col(1)); gr.addColorStop(1, col(0.7)); g.fillStyle = gr; g.beginPath(); g.roundRect(X, Y, w2, h2, 5); g.fill();
          g.fillStyle = "rgba(255,240,220,0.07)"; g.fillRect(X + 3, Y + 2, w2 - 6, 3); g.fillStyle = "rgba(0,0,0,0.28)"; g.fillRect(X + 2, Y + h2 - 4, w2 - 4, 4);
          for (let i = 0; i < 14; i++) { g.fillStyle = rnd() < 0.5 ? "rgba(0,0,0,0.13)" : "rgba(255,255,255,0.05)"; g.fillRect(X + rnd() * w2, Y + rnd() * h2, 2 + rnd() * 3, 1 + rnd() * 2); }
          if (rnd() < 0.18) { g.strokeStyle = "rgba(10,8,14,0.6)"; g.lineWidth = 1.2; g.beginPath(); let cx = X + rnd() * w2, cy = Y + 3; g.moveTo(cx, cy); for (let k = 0; k < 4; k++) { cx += (rnd() - 0.5) * 14; cy += h2 / 4; g.lineTo(cx, cy); } g.stroke(); }
          if (mossy && rnd() < 0.3) { g.fillStyle = "rgba(70,98,40,0.55)"; for (let k = 0; k < 6; k++) { g.beginPath(); g.ellipse(X + rnd() * w2, Y + rnd() * 6, 6 + rnd() * 8, 2 + rnd() * 3, 0, 0, 7); g.fill(); } } }
        x += w; }
      y += h; row++; }
    return c; }
  const P = {};
  function build() {
    P.stone = ctx.createPattern(masonry([74, 68, 82], true), "repeat"); P.roof = ctx.createPattern(masonry([66, 62, 80], true), "repeat");
    P.tower = ctx.createPattern(masonry([80, 72, 78], true), "repeat"); P.back = ctx.createPattern(masonry([40, 37, 50], false), "repeat");
    const G = A["ground-v2"], s = 0.42; // earth body from the painted ground strip, mirrored vertically to tile seamlessly
    const e0 = 70, eh = G.height - e0, ew = Math.round(G.width * s), ehh = Math.round(eh * s), ec = mk(ew, ehh * 2), eg = ec.getContext("2d");
    eg.drawImage(G, 0, e0, G.width, eh, 0, 0, ew, ehh); eg.save(); eg.translate(0, ehh * 2); eg.scale(1, -1); eg.drawImage(G, 0, e0, G.width, eh, 0, 0, ew, ehh); eg.restore();
    eg.fillStyle = "rgba(12,9,14,0.35)"; eg.fillRect(0, 0, ew, ehh * 2); P.earth = ctx.createPattern(ec, "repeat");
    const cc = mk(ew, Math.round(78 * s)); cc.getContext("2d").drawImage(G, 0, 0, G.width, 78, 0, 0, ew, cc.height); P.groundCap = cc;
    const Lg = A["ledge-v2"], ls = 0.3; const cap = mk(Math.round(Lg.width * ls), Math.round(64 * ls)); cap.getContext("2d").drawImage(Lg, 0, 0, Lg.width, 64, 0, 0, cap.width, cap.height); P.stoneCap = cap;
    const cor = mk(Math.round(Lg.width * ls), Math.round((Lg.height - 70) * ls)); cor.getContext("2d").drawImage(Lg, 0, 70, Lg.width, Lg.height - 70, 0, 0, cor.width, cor.height); P.corbel = cor;
  }
  function tileH(img, x0, x1, y) { for (let x = x0; x < x1; x += img.width) { const w = Math.min(img.width, x1 - x); ctx.drawImage(img, (x - x0) % 97 % Math.max(1, img.width - w + 1), 0, w, img.height, x, y, w, img.height); } }
  function block(b, view) { const [x0, x1, top, bot, style] = b; if (x1 < view.left - 40 || x0 > view.left + VW + 40) return;
    const yT = toSY(top), yB = Math.min(toSY(bot), view.top + VH + 40), w = x1 - x0; if (yT > view.top + VH + 30) return;
    ctx.save(); ctx.beginPath(); ctx.rect(x0, yT - 40, w, yB - yT + 40); ctx.clip();
    ctx.fillStyle = style === "earth" ? P.earth : P[style === "pillar" ? "stone" : style] || P.stone; ctx.fillRect(x0, yT + 4, w, yB - yT);
    const dg = ctx.createLinearGradient(0, yT, 0, yT + 360); dg.addColorStop(0, "rgba(8,6,16,0)"); dg.addColorStop(0.35, "rgba(8,6,16,0.35)"); dg.addColorStop(1, "rgba(6,4,12,0.85)"); ctx.fillStyle = dg; ctx.fillRect(x0, yT, w, yB - yT);
    if (style === "roof" || style === "pillar") { const bg = ctx.createLinearGradient(0, yB - 30, 0, yB); bg.addColorStop(0, "rgba(6,4,12,0)"); bg.addColorStop(1, "rgba(6,4,12,0.7)"); ctx.fillStyle = bg; ctx.fillRect(x0, yB - 30, w, 30); }
    const lr = ctx.createLinearGradient(x0, 0, x0 + 14, 0); lr.addColorStop(0, "rgba(150,170,230,0.22)"); lr.addColorStop(1, "rgba(150,170,230,0)"); ctx.fillStyle = lr; ctx.fillRect(x0, yT, 14, yB - yT);
    const rr = ctx.createLinearGradient(x1 - 18, 0, x1, 0); rr.addColorStop(0, "rgba(4,3,8,0)"); rr.addColorStop(1, "rgba(4,3,8,0.55)"); ctx.fillStyle = rr; ctx.fillRect(x1 - 18, yT, 18, yB - yT);
    ctx.restore();
    if (style === "roof") { ctx.save(); ctx.beginPath(); ctx.rect(x0, yB - 6, w, P.corbel.height + 6); ctx.clip(); tileH(P.corbel, x0, x1, yB - 6); ctx.restore(); }
    if (style === "earth") tileH(P.groundCap, x0, x1, yT - 12); else tileH(P.stoneCap, x0 - 4, x1 + 4, yT - 6);
    if (style === "pillar") { ctx.fillStyle = "rgba(220,200,160,0.10)"; for (let y = yT + 40; y < yB - 20; y += 90) { ctx.beginPath(); ctx.ellipse((x0 + x1) / 2, y, 10, 8, 0, 0, 7); ctx.fill(); } } // carved skull bosses
  }
  function oneway(o, view) { const [x0, x1, top, style] = o; if (x1 < view.left - 40 || x0 > view.left + VW + 40) return; const y = toSY(top);
    if (style === "iron") { ctx.save(); const g = ctx.createLinearGradient(0, y - 3, 0, y + 9); g.addColorStop(0, "#6a6f82"); g.addColorStop(0.4, "#2c2e3a"); g.addColorStop(1, "#14131b"); ctx.fillStyle = g; ctx.fillRect(x0, y - 3, x1 - x0, 11);
      ctx.strokeStyle = "#23232e"; ctx.lineWidth = 3; for (let x = x0 + 4; x < x1 - 20; x += 26) { ctx.beginPath(); ctx.moveTo(x, y + 8); ctx.lineTo(x + 26, y + 30); ctx.moveTo(x + 26, y + 8); ctx.lineTo(x, y + 30); ctx.stroke(); }
      ctx.fillStyle = "#1a1a24"; ctx.fillRect(x0, y + 28, x1 - x0, 4); ctx.fillStyle = "rgba(255,190,120,0.35)"; for (let x = x0 + 10; x < x1; x += 26) ctx.fillRect(x, y, 3, 2);
      ctx.strokeStyle = "rgba(160,170,210,0.35)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0, y - 3); ctx.lineTo(x1, y - 3); ctx.stroke(); ctx.restore(); return; }
    const L = A.ledgeL, M = A.ledgeM, R = A.ledgeR, yy = y - 9, lw = Math.min(L.width, (x1 - x0) / 2), rw = Math.min(R.width, (x1 - x0) / 2);
    ctx.drawImage(L, 0, 0, lw, L.height, x0, yy, lw, L.height); for (let x = x0 + lw; x < x1 - rw; x += M.width) { const ww = Math.min(M.width, x1 - rw - x); ctx.drawImage(M, 0, 0, ww, M.height, x, yy, ww, M.height); }
    ctx.drawImage(R, R.width - rw, 0, rw, R.height, x1 - rw, yy, rw, R.height); }
  function backwall(b, view, t) { const x0 = b.x0, x1 = b.x1, yT = toSY(b.y1), yB = toSY(b.y0); if (x1 < view.left || x0 > view.left + VW) return;
    ctx.save(); ctx.fillStyle = P.back; ctx.fillRect(x0, yT, x1 - x0, yB - yT); const g = ctx.createLinearGradient(0, yT, 0, yB); g.addColorStop(0, "rgba(6,5,12,0.75)"); g.addColorStop(1, "rgba(6,5,12,0.25)"); ctx.fillStyle = g; ctx.fillRect(x0, yT, x1 - x0, yB - yT);
    const step = b.kind === "ossuary" ? 140 : 190;
    for (let x = x0 + 70; x < x1 - 40; x += step) { const ah = b.kind === "tower" ? 200 : Math.min(150, (yB - yT) * 0.6), aw = 64, ay = yB - ah - 8;
      ctx.fillStyle = "rgba(4,3,8,0.75)"; ctx.beginPath(); ctx.moveTo(x - aw / 2, yB - 8); ctx.lineTo(x - aw / 2, ay + aw / 2); ctx.quadraticCurveTo(x - aw / 2, ay - aw * 0.3, x, ay - aw * 0.55); ctx.quadraticCurveTo(x + aw / 2, ay - aw * 0.3, x + aw / 2, ay + aw / 2); ctx.lineTo(x + aw / 2, yB - 8); ctx.fill();
      ctx.strokeStyle = "rgba(120,110,130,0.35)"; ctx.lineWidth = 3; ctx.stroke();
      if (b.kind === "ossuary") { ctx.fillStyle = "rgba(205,190,160,0.55)"; for (let r = 0; r < 4; r++) for (let k = 0; k < 3; k++) { const sx = x - 18 + k * 18, sy = ay + 4 + r * 22; ctx.beginPath(); ctx.ellipse(sx, sy, 7, 6, 0, 0, 7); ctx.fill(); ctx.fillStyle = "rgba(10,8,12,0.8)"; ctx.fillRect(sx - 4, sy - 1, 3, 3); ctx.fillRect(sx + 1, sy - 1, 3, 3); ctx.fillStyle = "rgba(205,190,160,0.55)"; } }
      else { const f = 0.7 + 0.3 * Math.sin(t * 0.21 + x); ctx.globalCompositeOperation = "lighter"; const cg = ctx.createRadialGradient(x, yB - 34, 1, x, yB - 34, 46); cg.addColorStop(0, "rgba(255,180,90," + 0.45 * f + ")"); cg.addColorStop(1, "rgba(255,140,60,0)"); ctx.fillStyle = cg; ctx.fillRect(x - 46, yB - 80, 92, 92); ctx.globalCompositeOperation = "source-over"; ctx.fillStyle = "#e9dcc0"; ctx.fillRect(x - 2, yB - 30, 4, 12); ctx.fillStyle = "rgba(255,220,140,0.95)"; ctx.beginPath(); ctx.ellipse(x, yB - 34, 2.4, 5 * f, 0, 0, 7); ctx.fill(); }
    }
    if (b.kind === "tower") { const bx = (x0 + x1) / 2, by = yT + 40, sw = Math.sin(t * 0.02) * 0.06; ctx.save(); ctx.translate(bx, yT); ctx.rotate(sw); ctx.strokeStyle = "#1a1820"; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 40); ctx.stroke();
      const bg = ctx.createLinearGradient(-40, 0, 40, 0); bg.addColorStop(0, "#3a2c18"); bg.addColorStop(0.45, "#8a6a34"); bg.addColorStop(1, "#2a1e10"); ctx.fillStyle = bg; ctx.beginPath(); ctx.moveTo(-14, 40); ctx.quadraticCurveTo(-20, 70, -42, 104); ctx.lineTo(42, 104); ctx.quadraticCurveTo(20, 70, 14, 40); ctx.closePath(); ctx.fill(); ctx.restore(); }
    ctx.restore(); }
  function spikes(S, view) { const y = toSY(S.y); if (S.x1 < view.left || S.x0 > view.left + VW) return; ctx.save(); ctx.fillStyle = "#18161e"; ctx.fillRect(S.x0, y - 8, S.x1 - S.x0, 8);
    for (let x = S.x0 + 6; x < S.x1; x += 16) { const h = S.h * PPU * (0.8 + 0.2 * Math.sin(x)); const g = ctx.createLinearGradient(x - 6, 0, x + 6, 0); g.addColorStop(0, "#2a2a34"); g.addColorStop(0.5, "#8b8797"); g.addColorStop(1, "#1a1a22"); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - 6, y - 6); ctx.lineTo(x, y - h); ctx.lineTo(x + 6, y - 6); ctx.fill(); ctx.fillStyle = "rgba(140,60,30,0.45)"; ctx.fillRect(x - 4, y - 14, 8, 6); }
    ctx.fillStyle = "rgba(220,205,170,0.6)"; for (let x = S.x0 + 30; x < S.x1; x += 70) { ctx.beginPath(); ctx.ellipse(x, y - 4, 8, 6, 0, 0, 7); ctx.fill(); ctx.fillRect(x + 10, y - 5, 18, 3); } ctx.restore(); }
  function censer(c, th, t) { const px = c.px, py = toSY(c.py), L = c.L * PPU, bx = px + Math.sin(th) * L, by = py + Math.cos(th) * L; ctx.save();
    ctx.globalAlpha = 0.12; ctx.strokeStyle = "#ffb060"; ctx.lineWidth = 10; ctx.beginPath(); ctx.arc(px, py, L, Math.PI / 2 - c.A, Math.PI / 2 + c.A); ctx.stroke(); ctx.globalAlpha = 1;
    ctx.fillStyle = "#1c1a22"; ctx.fillRect(px - 16, py - 4, 32, 10); ctx.strokeStyle = "#2a2830"; ctx.lineWidth = 3; const n = 14; for (let i = 0; i < n; i++) { const u = i / n; ctx.beginPath(); ctx.ellipse(px + (bx - px) * u, py + (by - py) * u, 4, 7, -th, 0, 7); ctx.stroke(); }
    ctx.globalCompositeOperation = "lighter"; const fl = 0.8 + 0.2 * Math.sin(t * 0.4); const gl = ctx.createRadialGradient(bx, by, 2, bx, by, 70); gl.addColorStop(0, "rgba(255,170,70," + 0.55 * fl + ")"); gl.addColorStop(1, "rgba(255,120,40,0)"); ctx.fillStyle = gl; ctx.fillRect(bx - 70, by - 70, 140, 140); ctx.globalCompositeOperation = "source-over";
    const ig = ctx.createLinearGradient(bx - 22, 0, bx + 22, 0); ig.addColorStop(0, "#1e1c24"); ig.addColorStop(0.5, "#5e5a6a"); ig.addColorStop(1, "#18161e"); ctx.fillStyle = ig; ctx.beginPath(); ctx.moveTo(bx - 22, by - 6); ctx.quadraticCurveTo(bx - 24, by + 22, bx, by + 26); ctx.quadraticCurveTo(bx + 24, by + 22, bx + 22, by - 6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#2a2732"; ctx.beginPath(); ctx.moveTo(bx - 16, by - 6); ctx.quadraticCurveTo(bx, by - 26, bx + 16, by - 6); ctx.fill(); ctx.fillStyle = "rgba(255,170,80,0.9)"; for (let i = -2; i <= 2; i++) ctx.fillRect(bx + i * 7 - 1.5, by + 2, 3, 6);
    for (let i = 0; i < 4; i++) { const u = ((t * 0.7 + i * 30) % 120) / 120; ctx.globalAlpha = 0.18 * (1 - u); ctx.fillStyle = "#77707f"; ctx.beginPath(); ctx.arc(bx - Math.sin(th) * u * 60 + i * 3, by - 20 - u * 70, 8 + u * 22, 0, 7); ctx.fill(); }
    ctx.globalAlpha = 1; ctx.restore(); return [bx, by]; }
  function gate(g, lift, lever, pulled, t) { const x = g.x, yb = toSY(lift), yt = toSY(lift + g.h); ctx.save();
    ctx.fillStyle = "#15131b"; ctx.fillRect(x - 40, toSY(g.h + 0.4) - 10, 80, 22); // lintel
    ctx.strokeStyle = "#2b2a34"; ctx.lineWidth = 5; for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(x + i * 14, yt); ctx.lineTo(x + i * 14, yb); ctx.stroke(); }
    for (let y = yt + 20; y < yb - 10; y += 34) { ctx.beginPath(); ctx.moveTo(x - 32, y); ctx.lineTo(x + 32, y); ctx.stroke(); }
    ctx.fillStyle = "#3d3b48"; for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(x + i * 14 - 5, yb - 4); ctx.lineTo(x + i * 14, yb + 10); ctx.lineTo(x + i * 14 + 5, yb - 4); ctx.fill(); }
    ctx.strokeStyle = "rgba(170,180,220,0.3)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x - 30, yt); ctx.lineTo(x - 30, yb); ctx.stroke();
    const lx = lever.x, ly = toSY(lever.top); ctx.fillStyle = "#1e1c24"; ctx.fillRect(lx - 14, ly - 18, 28, 18); ctx.save(); ctx.translate(lx, ly - 16); ctx.rotate(pulled ? 0.9 : -0.9); ctx.fillStyle = "#4a4654"; ctx.fillRect(-3, -54, 6, 54); ctx.fillStyle = "#8a5a30"; ctx.beginPath(); ctx.arc(0, -56, 7, 0, 7); ctx.fill(); ctx.restore();
    // rusted cemetery bell on a frame
    ctx.fillStyle = "#1a1820"; ctx.fillRect(lx + 30, ly - 120, 6, 120); ctx.fillRect(lx + 84, ly - 120, 6, 120); ctx.fillRect(lx + 26, ly - 124, 68, 8); const sw = pulled ? Math.sin(t * 0.25) * Math.max(0, 0.5 - (t % 2000) * 0) : 0;
    ctx.save(); ctx.translate(lx + 60, ly - 116); ctx.rotate(sw * 0.4); const bg = ctx.createLinearGradient(-20, 0, 20, 0); bg.addColorStop(0, "#3a2a18"); bg.addColorStop(0.5, "#8a6436"); bg.addColorStop(1, "#2a1c0e"); ctx.fillStyle = bg; ctx.beginPath(); ctx.moveTo(-9, 6); ctx.quadraticCurveTo(-12, 26, -22, 42); ctx.lineTo(22, 42); ctx.quadraticCurveTo(12, 26, 9, 6); ctx.closePath(); ctx.fill(); ctx.restore(); ctx.restore(); }
  function breakable(k, x, top, broken, t) { const y = toSY(top); ctx.save();
    if (broken) { ctx.globalAlpha = 0.85; ctx.fillStyle = k === "urn" ? "#7a5a40" : "#4a3626"; for (let i = 0; i < 6; i++) { ctx.save(); ctx.translate(x - 30 + i * 12, y - 4); ctx.rotate(i * 1.3); ctx.fillRect(-7, -2, 14, 5); ctx.restore(); } ctx.restore(); return; }
    if (k === "urn") { const g = ctx.createLinearGradient(x - 18, 0, x + 18, 0); g.addColorStop(0, "#3a2418"); g.addColorStop(0.45, "#a2724a"); g.addColorStop(1, "#2a180e"); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - 9, y - 56); ctx.quadraticCurveTo(x - 24, y - 36, x - 12, y); ctx.lineTo(x + 12, y); ctx.quadraticCurveTo(x + 24, y - 36, x + 9, y - 56); ctx.closePath(); ctx.fill(); ctx.fillStyle = "#2a1a10"; ctx.fillRect(x - 11, y - 60, 22, 6); ctx.strokeStyle = "rgba(240,210,150,0.35)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x - 14, y - 30); ctx.lineTo(x + 14, y - 30); ctx.stroke(); }
    else if (k === "coffin") { const w = 112, h = 44; const g = ctx.createLinearGradient(0, y - h, 0, y); g.addColorStop(0, "#6a4a30"); g.addColorStop(1, "#2c1c12"); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - w / 2, y - h * 0.45); ctx.lineTo(x - w * 0.3, y - h); ctx.lineTo(x + w / 2, y - h * 0.8); ctx.lineTo(x + w / 2, y); ctx.lineTo(x - w * 0.3, y); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = "rgba(20,12,8,0.7)"; ctx.lineWidth = 2; for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(x - w * 0.3 + i * 18, y - h + 2); ctx.lineTo(x - w * 0.3 + i * 18, y); ctx.stroke(); } ctx.strokeStyle = "#c9b07a"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x + 6, y - h * 0.85); ctx.lineTo(x + 6, y - h * 0.2); ctx.moveTo(x - 6, y - h * 0.6); ctx.lineTo(x + 18, y - h * 0.6); ctx.stroke(); }
    else { const im = A[k === "barrel" ? "barrel" : "crate-planks"]; const s = k === "barrel" ? 0.85 : 0.75; if (im) ctx.drawImage(im, x - im.width * s / 2, y - im.height * s + 2, im.width * s, im.height * s); }
    ctx.restore(); }
  return { build, block, oneway, backwall, spikes, censer, gate, breakable, P };
}
