// Living Graveyard v1 — The Skeleton Warrior Stage 1 ambient life ("the world is alive").
// Deterministic: every motion is a closed-form function of the fixed-step tick t, or sim state advanced in step() from a seeded PRNG.
// No unseeded randomness, no wall clock. Engine: Lighting System v1 (vendored, frozen) draws the moonlight shafts and the firefly / will-o'-wisp swarms.
import { createLighting } from "./vendor/lighting-system.js";

function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function fnv(str) { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return ("0000000" + h.toString(16)).slice(-8); }
const mod = (a, n) => ((a % n) + n) % n;
const mk = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };

export function createLivingWorld(o) {
  const { ctx, VW, VH, GY, PPU, WORLD_W, PROPS, A, layerLeft, PAR } = o;
  const rnd = mulberry(o.seed || 1337);
  // ---------- cached painterly sprites ----------
  const glow = (r, c0, c1) => { const c = mk(r * 2, r * 2), g = c.getContext("2d"), gr = g.createRadialGradient(r, r, 0, r, r, r); gr.addColorStop(0, c0); gr.addColorStop(0.35, c1); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(0, 0, r * 2, r * 2); return c; };
  const G = { warm: glow(128, "rgba(255,190,100,0.9)", "rgba(255,130,50,0.35)"), ember: glow(16, "rgba(255,236,170,1)", "rgba(255,140,40,0.6)"), candle: glow(24, "rgba(255,214,140,0.95)", "rgba(255,150,60,0.35)"),
    moon: glow(160, "rgba(220,228,255,0.55)", "rgba(160,176,240,0.18)"), bolt: glow(200, "rgba(210,220,255,0.7)", "rgba(140,160,255,0.22)"), wisp: glow(22, "rgba(190,255,200,0.95)", "rgba(80,220,150,0.35)"), blur: glow(40, "rgba(255,190,110,0.55)", "rgba(255,140,60,0.2)") };
  const cloud = (w, h, seed) => { const r = mulberry(seed), c = mk(w, h), g = c.getContext("2d");
    for (let i = 0; i < 46; i++) { const x = w * (0.1 + 0.8 * r()), y = h * (0.45 + 0.35 * r() - 0.25 * Math.sin(Math.PI * x / w)), rr = h * (0.18 + 0.22 * r());
      const gr = g.createRadialGradient(x, y - rr * 0.3, 0, x, y, rr); gr.addColorStop(0, "rgba(150,162,214,0.42)"); gr.addColorStop(0.6, "rgba(70,82,140,0.28)"); gr.addColorStop(1, "rgba(30,36,80,0)"); g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2); }
    g.globalCompositeOperation = "source-atop"; const rim = g.createLinearGradient(0, 0, 0, h); rim.addColorStop(0, "rgba(230,236,255,0.55)"); rim.addColorStop(0.35, "rgba(200,210,255,0.08)"); rim.addColorStop(1, "rgba(10,12,40,0.35)"); g.fillStyle = rim; g.fillRect(0, 0, w, h); return c; };
  const CL = [cloud(520, 150, 3), cloud(700, 190, 5), cloud(420, 120, 8), cloud(600, 160, 13)];
  const fogPuff = (() => { const c = mk(360, 110), g = c.getContext("2d"); g.translate(180, 55); g.scale(1, 0.3); const gr = g.createRadialGradient(0, 0, 0, 0, 0, 180); gr.addColorStop(0, "rgba(170,180,215,0.55)"); gr.addColorStop(0.5, "rgba(140,150,195,0.25)"); gr.addColorStop(1, "rgba(120,130,180,0)"); g.fillStyle = gr; g.fillRect(-180, -180, 360, 360); return c; })();
  const mist = (() => { const c = mk(900, 120), g = c.getContext("2d"); g.translate(450, 60); g.scale(1, 0.12); const gr = g.createRadialGradient(0, 0, 0, 0, 0, 450); gr.addColorStop(0, "rgba(130,142,200,0.5)"); gr.addColorStop(1, "rgba(100,112,170,0)"); g.fillStyle = gr; g.fillRect(-450, -450, 900, 900); return c; })();
  // ---------- painterly shaded stone / iron / foliage sprites (replaces the flat cutouts) ----------
  // A mask is shaded with a moon-side gradient, weathering grain, masonry courses, moss, a moonlight rim-light and an indigo depth haze.
  function shaded(w, h, maskFn, o = {}) {
    const m = mk(w, h), mg = m.getContext("2d"); mg.fillStyle = "#000"; mg.strokeStyle = "#000"; maskFn(mg);
    const c = mk(w, h), x = c.getContext("2d"), r = mulberry(o.seed || 1); x.drawImage(m, 0, 0); x.globalCompositeOperation = "source-atop";
    let g = x.createLinearGradient(w * 0.1, 0, w * 0.95, h); g.addColorStop(0, o.hi || "#414d84"); g.addColorStop(0.5, o.mid || "#202650"); g.addColorStop(1, o.lo || "#10143a"); x.fillStyle = g; x.fillRect(0, 0, w, h);
    g = x.createLinearGradient(0, 0, w, 0); g.addColorStop(0, "rgba(6,8,24,0.5)"); g.addColorStop(0.55, "rgba(6,8,24,0.02)"); g.addColorStop(1, "rgba(130,150,230,0.12)"); x.fillStyle = g; x.fillRect(0, 0, w, h);
    if (o.stone) { const cs = o.course || 20; for (let yy = 6, row = 0; yy < h; yy += cs, row++) { x.fillStyle = "rgba(8,10,28,0.4)"; x.fillRect(0, yy, w, 1.3); x.fillStyle = "rgba(160,176,240,0.12)"; x.fillRect(0, yy + 1.3, w, 1); for (let xx = (row % 2) * 16 + r() * 8; xx < w; xx += 30 + r() * 16) { x.fillStyle = "rgba(8,10,28,0.32)"; x.fillRect(xx, yy, 1.3, cs); } } }
    for (let i = 0; i < (o.grain || (w * h / 70) | 0); i++) { x.fillStyle = r() < 0.55 ? "rgba(8,10,28,0.24)" : "rgba(160,176,240,0.11)"; x.fillRect(r() * w, r() * h, 1 + r() * 2.5, 1 + r() * (o.streak || 4)); }
    if (o.moss) { g = x.createLinearGradient(0, h * 0.55, 0, h); g.addColorStop(0, "rgba(24,64,56,0)"); g.addColorStop(1, "rgba(24,64,56,0.5)"); x.fillStyle = g; x.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { x.fillStyle = "rgba(30,78,60,0.35)"; x.beginPath(); x.ellipse(r() * w, h * (0.6 + 0.4 * r()), 3 + r() * 6, 2 + r() * 3, 0, 0, 7); x.fill(); } }
    const rim = mk(w, h), rg = rim.getContext("2d"); rg.drawImage(m, 0, 0); rg.globalCompositeOperation = "destination-out"; rg.drawImage(m, -(o.rimDx || 3), o.rimDy || 2); rg.globalCompositeOperation = "source-in"; rg.fillStyle = o.rim || "rgba(190,206,255,0.9)"; rg.fillRect(0, 0, w, h);
    x.globalAlpha = o.rimA === undefined ? 0.16 : Math.min(o.rimA, 0.18); x.drawImage(rim, 0, 0); x.globalAlpha = 1;
    g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "rgba(72,90,170," + (o.hazeTop === undefined ? 0.1 : o.hazeTop) + ")"); g.addColorStop(1, "rgba(52,68,148," + (o.hazeBot === undefined ? 0.5 : o.hazeBot) + ")"); x.fillStyle = g; x.fillRect(0, 0, w, h);
    return c; }
  const cypress = (h, seed, willow) => willow
    ? shaded(240, h + 14, (g) => { const r = mulberry(seed), cx = 120; g.beginPath(); g.moveTo(cx - 9, h + 12); g.quadraticCurveTo(cx - 5, h * 0.6, cx - 4, h * 0.3); g.lineTo(cx + 4, h * 0.3); g.quadraticCurveTo(cx + 6, h * 0.6, cx + 10, h + 12); g.fill();
        g.lineWidth = 6; g.lineCap = "round"; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(cx, h * 0.42); g.quadraticCurveTo(cx + s * 40, h * 0.2, cx + s * 86, h * 0.27); g.stroke(); }
        for (let i = 0; i < 30; i++) { const a = r() * 6.283, rad = 14 + r() * 78; g.beginPath(); g.ellipse(cx + Math.cos(a) * rad * 1.15, h * 0.27 + Math.sin(a) * rad * 0.3, 12 + r() * 12, 8 + r() * 6, 0, 0, 7); g.fill(); }
        for (let i = 0; i < 150; i++) { const dx = (r() * 2 - 1) * 96, x0 = cx + dx, y0 = h * 0.27 + Math.sqrt(Math.max(0, 1 - (dx / 100) * (dx / 100))) * h * 0.07, len = h * (0.2 + 0.5 * r() * (1 - Math.abs(dx) / 160)); g.lineWidth = 0.9 + r() * 1.1; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(x0 + Math.sign(dx) * 6 + (r() - 0.5) * 8, y0 + len * 0.5, x0 + Math.sign(dx) * (4 + 10 * r()), y0 + len); g.stroke(); } }, { seed, hi: "#46568e", mid: "#222a56", lo: "#12163a", grain: 500, hazeBot: 0.55, rimA: 0.6 })
    : shaded(96, h + 14, (g) => { const r = mulberry(seed), cx = 48; for (let i = 0; i <= 28; i++) { const u = i / 28, y = h * (0.04 + 0.84 * u), hw = 3 + 25 * Math.pow(u, 0.72); for (const k of [-0.55, 0, 0.55]) { g.beginPath(); g.ellipse(cx + k * hw + (r() - 0.5) * 4, y + (r() - 0.5) * 3, hw * 0.55 + 1.5, 9 + r() * 3, (r() - 0.5) * 0.4, 0, 7); g.fill(); } } g.fillRect(cx - 4, h * 0.86, 8, h * 0.14 + 12); }, { seed, hi: "#46568e", mid: "#202852", lo: "#10143a", grain: 600, hazeBot: 0.5, rimA: 0.7 });
  const TREES = [cypress(150, 21), cypress(190, 22), cypress(120, 23), cypress(150, 24, true), cypress(170, 25), cypress(130, 26, true)];
  const SP = {};
  const INNER = (g) => { g.moveTo(22, 205); g.lineTo(22, 104); g.quadraticCurveTo(22, 56, 55, 24); g.quadraticCurveTo(88, 56, 88, 104); g.lineTo(88, 205); g.closePath(); };
  SP.lancetFrame = shaded(110, 250, (g) => { g.beginPath(); g.moveTo(6, 250); g.lineTo(6, 100); g.quadraticCurveTo(6, 40, 55, 0); g.quadraticCurveTo(104, 40, 104, 100); g.lineTo(104, 250); g.closePath(); g.fill();
    g.globalCompositeOperation = "destination-out"; g.beginPath(); INNER(g); g.fill(); g.globalCompositeOperation = "source-over"; g.fillRect(53, 26, 4, 180); g.fillRect(22, 100, 66, 4); g.fillRect(22, 150, 66, 3.5); g.lineWidth = 3.5; g.beginPath(); g.arc(55, 64, 12, 0, 7); g.stroke(); }, { seed: 41, stone: true, course: 18, moss: true, hazeBot: 0.3, hazeTop: 0.05, hi: "#36416f", mid: "#1b2145", lo: "#0e1130", rimA: 0.55 });
  SP.lancetGlass = (() => { const c = mk(110, 250), g = c.getContext("2d"); g.beginPath(); INNER(g); g.save(); g.clip(); const cols = [["#6a2644", "#2c0e20"], ["#2a4a92", "#0e1a40"], ["#2a6a50", "#0e2e20"], ["#8a6a2c", "#3a280e"]];
    for (let row = 0; row < 6; row++) for (let col = 0; col < 2; col++) { const cc = cols[(row * 2 + col + (row % 2)) % 4], y0 = 20 + row * 31, lg = g.createLinearGradient(0, y0, 0, y0 + 31); lg.addColorStop(0, cc[0]); lg.addColorStop(1, cc[1]); g.fillStyle = lg; g.fillRect(22 + col * 33, y0, 34, 32); }
    const wash = g.createLinearGradient(100, 20, 10, 200); wash.addColorStop(0, "rgba(190,210,255,0.4)"); wash.addColorStop(0.5, "rgba(150,170,240,0.08)"); wash.addColorStop(1, "rgba(40,50,110,0.35)"); g.fillStyle = wash; g.fillRect(0, 0, 110, 250);
    g.strokeStyle = "rgba(8,6,16,0.9)"; g.lineWidth = 1.6; for (let row = 0; row <= 6; row++) { g.beginPath(); g.moveTo(22, 20 + row * 31); g.lineTo(88, 20 + row * 31); g.stroke(); }
    g.strokeStyle = "rgba(225,235,255,0.55)"; g.lineWidth = 1; g.beginPath(); g.moveTo(30, 176); g.lineTo(46, 142); g.lineTo(40, 116); g.stroke(); g.restore(); return c; })();
  SP.angel = shaded(130, 190, (g) => { const cx = 65; g.fillRect(cx - 34, 152, 68, 38); g.fillRect(cx - 41, 145, 82, 10); g.fillRect(cx - 38, 186, 76, 4);
    g.beginPath(); g.moveTo(cx - 12, 58); g.quadraticCurveTo(cx - 17, 100, cx - 25, 148); g.lineTo(cx + 25, 148); g.quadraticCurveTo(cx + 17, 100, cx + 12, 58); g.closePath(); g.fill();
    g.beginPath(); g.ellipse(cx, 60, 16, 7, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(cx, 98, 9, 6, 0, 0, 7); g.fill(); g.beginPath(); g.arc(cx, 42, 10, 0, 7); g.fill(); g.fillRect(cx - 4, 48, 8, 10);
    for (const s of [-1, 1]) { g.save(); g.translate(cx, 66); g.scale(s, 1); for (let i = 0; i < 8; i++) { g.save(); g.rotate(-0.08 - i * 0.15); g.beginPath(); g.ellipse(30 + (8 - i) * 3, 0, 32 - i * 1.6, 5.6, 0, 0, 7); g.fill(); g.restore(); } g.beginPath(); g.ellipse(14, -8, 14, 9, -0.5, 0, 7); g.fill(); g.restore(); } },
    { seed: 43, stone: false, hi: "#3c4880", mid: "#1d2348", lo: "#0f1233", moss: true, hazeBot: 0.3, hazeTop: 0.05, grain: 900, rimA: 0.55 });
  SP.gargoyle = shaded(110, 170, (g) => { g.fillRect(35, 112, 40, 58); g.fillRect(27, 104, 56, 10); g.save(); g.translate(55, 104); g.beginPath(); g.moveTo(-24, 0); g.quadraticCurveTo(-30, -30, -10, -42); g.lineTo(-4, -58); g.lineTo(4, -46); g.quadraticCurveTo(26, -44, 30, -20); g.lineTo(40, -64); g.lineTo(48, -24); g.quadraticCurveTo(38, 0, 24, 0); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(-10, -40); g.lineTo(-20, -62); g.lineTo(-4, -46); g.fill(); g.beginPath(); g.ellipse(-8, -38, 9, 8, 0, 0, 7); g.fill(); g.restore(); }, { seed: 44, stone: true, course: 22, moss: true, hazeBot: 0.3, hazeTop: 0.05, rimA: 0.55 });
  SP.gate = shaded(200, 215, (g) => { g.lineWidth = 4; g.lineCap = "round"; for (let i = -6; i <= 6; i++) { const x = 100 + i * 13, hh = 120 + 30 * Math.cos(i / 6 * 1.2); g.fillRect(x - 2, 215 - hh, 4, hh); g.beginPath(); g.moveTo(x - 4.5, 215 - hh); g.lineTo(x, 215 - hh - 13); g.lineTo(x + 4.5, 215 - hh); g.fill(); }
    g.beginPath(); g.moveTo(22, 118); g.quadraticCurveTo(100, 24, 178, 118); g.stroke(); g.beginPath(); g.moveTo(22, 150); g.lineTo(178, 150); g.stroke(); g.lineWidth = 2.5; for (const s of [-1, 1]) { g.beginPath(); g.arc(100 + s * 36, 172, 12, 0, 7); g.stroke(); g.beginPath(); g.arc(100 + s * 60, 186, 7, 0, 7); g.stroke(); }
    g.fillRect(98, 30, 4, 26); g.fillRect(91, 38, 18, 4); }, { seed: 45, hi: "#4a5688", mid: "#222850", lo: "#10143a", grain: 300, rimA: 0.9, rimDx: 2, hazeBot: 0.38 });
  SP.pier = shaded(34, 215, (g) => { g.fillRect(4, 22, 26, 193); g.fillRect(0, 14, 34, 12); g.beginPath(); g.arc(17, 8, 9, 0, 7); g.fill(); }, { seed: 46, stone: true, course: 19, moss: true, hazeBot: 0.3, hazeTop: 0.05, rimA: 0.55 });
  SP.arch = shaded(190, 262, (g) => { g.beginPath(); g.moveTo(0, 262); g.lineTo(0, 132); g.quadraticCurveTo(0, 40, 95, 0); g.quadraticCurveTo(190, 40, 190, 132); g.lineTo(190, 262); g.closePath(); g.fill();
    g.globalCompositeOperation = "destination-out"; g.beginPath(); g.moveTo(36, 262); g.lineTo(36, 138); g.quadraticCurveTo(36, 68, 95, 32); g.quadraticCurveTo(154, 68, 154, 138); g.lineTo(154, 262); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(146, 6); g.lineTo(190, 18); g.lineTo(190, 74); g.lineTo(170, 62); g.lineTo(158, 36); g.closePath(); g.fill(); g.globalCompositeOperation = "source-over"; }, { seed: 47, stone: true, course: 21, moss: true, hazeBot: 0.3, hazeTop: 0.06, hi: "#36416f", mid: "#1b2145", lo: "#0e1130", rimA: 0.55 });
  SP.ledge = shaded(190, 40, (g) => { g.beginPath(); g.roundRect(0, 8, 190, 32, 3); g.fill(); g.fillRect(6, 2, 178, 8); }, { seed: 48, stone: true, course: 16, moss: true, hazeBot: 0.35 });
  const sprAt = (s, x, y, a) => { ctx.globalAlpha = a === undefined ? 1 : a; ctx.drawImage(s, x, y); ctx.globalAlpha = 1; };
  // ---------- background creatures (closed-form in the fixed-step tick; cool indigo / slate / soft amber only) ----------
  const ZB = [0, 1150, 2650, 3850, 5050, 5950, 7200], zoneOf = (wx) => { let z = 1; for (let i = 1; i < 6; i++) if (wx >= ZB[i]) z = i + 1; return z; };
  const lerpA = (a, b, u) => a + (b - a) * u, sstep = (u) => u * u * (3 - 2 * u);
  // level design table: stone arches (explicit world-x), flags: o owl perch, s spider, p phantom; ledges for rats (zones 1-3)
  const ARCHES = [[480, "o"], [1450, "o"], [2150, ""], [2850, "sp"], [3300, "sop"], [3750, "s"], [4250, "sp"], [4700, "sop"], [5200, "p"], [5700, "op"], [6400, "o"], [6950, ""]];
  const LEDGES = [[250, 2], [760, 1], [1350, 2], [1800, 1], [2300, 2], [2600, 1]];
  const GROUND_RATS = [880, 1500, 2050];
  const HOUNDS = [5200, 5650, 6150, 6700];
  function moths(x, y, t, ph, n) { for (let i = 0; i < n; i++) { const a = t * (0.05 + 0.012 * i) + ph * 2 + i * 2.1, r = 12 + 8 * Math.sin(t * 0.027 + i + ph), mx = x + Math.cos(a) * r * 1.5, my = y + Math.sin(a * 1.4) * r * 0.7 - 4, fl = Math.abs(Math.sin(t * 0.9 + i * 1.7));
      ctx.save(); ctx.translate(mx, my); ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = 0.4; ctx.drawImage(G.candle, -7, -7, 14, 14); ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 0.9; ctx.fillStyle = "rgba(226,222,214,0.92)";
      for (const s of [-1, 1]) { ctx.save(); ctx.scale(s, 1); ctx.rotate(0.45 * (0.4 + fl)); ctx.beginPath(); ctx.ellipse(3.6, -1, 1 + 4.4 * fl, 3, 0, 0, 7); ctx.fill(); ctx.restore(); } ctx.fillStyle = "#2a2230"; ctx.fillRect(-0.7, -2.5, 1.4, 6); ctx.restore(); } }
  function owl(x, y, t, ph) { const tt = t + ph, turn = Math.max(-1, Math.min(1, Math.sin(tt * 0.011) * 2.6)), blink = (tt % 190) < 7, bob = Math.sin(tt * 0.04) * 0.5;
    ctx.save(); ctx.translate(x, y); ctx.scale(0.74, 0.74); ctx.globalAlpha = 0.9; let g = ctx.createLinearGradient(-12, -36, 12, 0); g.addColorStop(0, "#2c3560"); g.addColorStop(1, "#0f1230"); ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, -16 + bob * 0.3, 12.5, 17, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = "rgba(110,124,180,0.16)"; ctx.lineWidth = 1; for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc((i % 3 - 1) * 5, -10 + (i / 3 | 0) * 7, 3, 0.2, 2.9); ctx.stroke(); }
    const hx = turn * 4.5, hy = -34 + bob; ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(hx, hy, 11.5, 9.5, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.moveTo(hx - 9, hy - 4); ctx.lineTo(hx - 8, hy - 15); ctx.lineTo(hx - 2, hy - 8); ctx.moveTo(hx + 9, hy - 4); ctx.lineTo(hx + 8, hy - 15); ctx.lineTo(hx + 2, hy - 8); ctx.fill();
    ctx.fillStyle = "rgba(120,132,182,0.28)"; ctx.beginPath(); ctx.ellipse(hx + turn * 2.8, hy + 0.5, 8.5, 7.2, 0, 0, 7); ctx.fill();
    for (const e of [-3.8, 3.8]) { const ex = hx + turn * 3.8 + e * (1 - 0.18 * Math.abs(turn)); if (blink) { ctx.strokeStyle = "#141733"; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(ex - 2.2, hy); ctx.lineTo(ex + 2.2, hy); ctx.stroke(); } else { ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = 0.35; ctx.drawImage(G.candle, ex - 7, hy - 7, 14, 14); ctx.restore(); ctx.fillStyle = "rgba(214,164,86,0.85)"; ctx.beginPath(); ctx.arc(ex, hy, 2.1, 0, 7); ctx.fill(); ctx.fillStyle = "#0c0e22"; ctx.beginPath(); ctx.arc(ex + turn * 0.7, hy, 1.0, 0, 7); ctx.fill(); } }
    ctx.fillStyle = "rgba(150,146,150,0.6)"; ctx.beginPath(); ctx.moveTo(hx + turn * 3.8 - 1.4, hy + 3); ctx.lineTo(hx + turn * 3.8, hy + 6.5); ctx.lineTo(hx + turn * 3.8 + 1.4, hy + 3); ctx.fill();
    ctx.restore(); }
  function spider(x, y0, len, t, ph) { ctx.strokeStyle = "rgba(196,210,255,0.34)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y0 + len); ctx.stroke();
    const gl = (t * 0.9 + ph * 13) % Math.max(10, len); ctx.fillStyle = "rgba(235,242,255,0.85)"; ctx.fillRect(x - 0.8, y0 + gl, 1.6, 3.5);
    ctx.save(); ctx.translate(x, y0 + len + 6); ctx.scale(1.35, 1.35); ctx.strokeStyle = "#141838"; ctx.lineWidth = 1.2; for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const wg = Math.sin(t * 0.2 + i * 1.3 + ph) * 1.2; ctx.beginPath(); ctx.moveTo(s * 2, -1 + i * 1.2); ctx.lineTo(s * 6.5, -5 + i * 2.6 + wg); ctx.lineTo(s * 10, -2 + i * 3.6 + wg); ctx.stroke(); }
    const g = ctx.createRadialGradient(-1, -2, 0.5, 0, 0, 5.5); g.addColorStop(0, "#58659c"); g.addColorStop(1, "#141838"); ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 1.5, 3.6, 4.6, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(0, -3, 2.4, 0, 7); ctx.fill();
    ctx.fillStyle = "rgba(190,205,255,0.5)"; ctx.fillRect(-0.7, 0, 1.4, 4); ctx.restore(); }
  function rat(x, y, dir, run, tt) { ctx.save(); ctx.translate(x, y); ctx.scale(dir * 1.9, 1.9); const leg = run ? Math.sin(tt * 1.3) * 3 : 0, nod = run ? 0 : Math.sin(tt * 0.3) * 0.8;
    const g = ctx.createLinearGradient(0, -10, 0, 0); g.addColorStop(0, "#4a5688"); g.addColorStop(1, "#171b3c"); ctx.strokeStyle = "#1a1e42"; ctx.lineWidth = 1.5; for (const lx of [-5, 4]) { ctx.beginPath(); ctx.moveTo(lx, -3); ctx.lineTo(lx + leg * (lx < 0 ? -1 : 1), 0); ctx.stroke(); }
    ctx.strokeStyle = "rgba(150,164,214,0.6)"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(-9, -5); ctx.quadraticCurveTo(-17, -9 + Math.sin(tt * 0.5) * 2, -22, -3); ctx.stroke();
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, -5.2, 9.5, 4.6, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.ellipse(9, -5.6 + nod, 4.6, 3.1, 0.1, 0, 7); ctx.fill(); ctx.beginPath(); ctx.moveTo(12, -7 + nod); ctx.lineTo(17.5, -4.8 + nod); ctx.lineTo(12, -3.6 + nod); ctx.fill(); ctx.beginPath(); ctx.arc(7.4, -9 + nod, 2.1, 0, 7); ctx.fill();
    ctx.fillStyle = "rgba(205,214,245,0.9)"; ctx.beginPath(); ctx.arc(11, -6.6 + nod, 0.8, 0, 7); ctx.fill(); ctx.strokeStyle = "rgba(180,198,255,0.6)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(0, -5.2, 9.5, 4.6, 0, 3.6, 5.6); ctx.stroke(); ctx.restore(); }
  // a rat darts A<->B along [x0,x1]: pause, dart, pause, dart back
  function ratAt(x0, x1, y, t, ph, gnd) { const P = 300, u = (t + ph) % P; let u01, dir, run = 0; if (u < 90) { u01 = 0; dir = -1; } else if (u < 130) { u01 = sstep((u - 90) / 40); dir = 1; run = 1; } else if (u < 210) { u01 = 1; dir = 1; } else if (u < 250) { u01 = 1 - sstep((u - 210) / 40); dir = -1; run = 1; } else { u01 = 0; dir = -1; }
    rat(lerpA(x0, x1, u01), y, dir, run, t + ph); }
  function phantom(x, y, t, ph) { const s = t * 0.01 + ph, px = x + Math.sin(s * 0.6) * 70, py = y + Math.sin(s * 1.7) * 6 + 40, a = 0.34 + 0.1 * Math.sin(s * 1.3);
    ctx.save(); ctx.translate(px, py); ctx.globalCompositeOperation = "lighter";
    // layered vertical mist trails drifting downward, each swaying with its own phase
    for (let k = 0; k < 5; k++) { const kx = (k - 2) * 6.5, sway = Math.sin(s * 2.1 + k * 1.3) * 7, len = 96 + (k % 2) * 22 - Math.abs(k - 2) * 8, wdt = 7 - Math.abs(k - 2) * 1.2;
      const g = ctx.createLinearGradient(0, -112, 0, -112 + len); g.addColorStop(0, "rgba(150,200,240," + a * (k === 2 ? 0.9 : 0.55) + ")"); g.addColorStop(0.45, "rgba(110,170,225," + a * 0.4 + ")"); g.addColorStop(1, "rgba(80,130,210,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(kx - wdt, -104); ctx.quadraticCurveTo(kx + sway * 0.6 - wdt * 1.3, -104 + len * 0.5, kx + sway - wdt * 0.4, -104 + len); ctx.lineTo(kx + sway + wdt * 0.4, -104 + len); ctx.quadraticCurveTo(kx + sway * 0.6 + wdt * 1.3, -104 + len * 0.5, kx + wdt, -104); ctx.closePath(); ctx.fill(); }
    // hooded cowl silhouette: pointed hood, sloping shoulders, no eyes
    const hs = Math.sin(s * 1.1) * 2; const hg = ctx.createLinearGradient(0, -150, 0, -96); hg.addColorStop(0, "rgba(170,220,250," + a * 1.05 + ")"); hg.addColorStop(1, "rgba(120,180,235," + a * 0.5 + ")"); ctx.fillStyle = hg;
    ctx.beginPath(); ctx.moveTo(hs, -150); ctx.quadraticCurveTo(13 + hs, -142, 12 + hs * 0.6, -124); ctx.quadraticCurveTo(20, -112, 24, -100); ctx.lineTo(-24, -100); ctx.quadraticCurveTo(-20, -112, -12 + hs * 0.6, -124); ctx.quadraticCurveTo(-13 + hs, -142, hs, -150); ctx.closePath(); ctx.fill();
    // soft pale-cyan inner glow inside the cowl + chest
    ctx.fillStyle = "rgba(10,16,44,0.55)"; ctx.beginPath(); ctx.moveTo(hs * 0.7, -141); ctx.quadraticCurveTo(7 + hs * 0.7, -134, 6 + hs * 0.7, -122); ctx.lineTo(-6 + hs * 0.7, -122); ctx.quadraticCurveTo(-7 + hs * 0.7, -134, hs * 0.7, -141); ctx.fill();
    const ig = ctx.createRadialGradient(hs * 0.6, -130, 0, hs * 0.6, -130, 9); ig.addColorStop(0, "rgba(170,245,255," + (0.5 + 0.15 * Math.sin(s * 2.7)) + ")"); ig.addColorStop(1, "rgba(120,220,255,0)"); ctx.fillStyle = ig; ctx.beginPath(); ctx.ellipse(hs * 0.6, -130, 4.5, 7, 0, 0, 7); ctx.fill();
    const cg = ctx.createRadialGradient(0, -100, 0, 0, -100, 26); cg.addColorStop(0, "rgba(150,235,250,0.22)"); cg.addColorStop(1, "rgba(120,220,255,0)"); ctx.fillStyle = cg; ctx.fillRect(-26, -126, 52, 52);
    ctx.restore(); }
  function hound(lx, y, t, ph) { const u = (t + ph) % 800; let off, dir, walking = 0, lift = 0; if (u < 200) { walking = 1; off = 50 * u / 200; dir = 1; } else if (u < 400) { off = 50; dir = 1; lift = Math.min(1, (u - 200) / 40) * Math.min(1, (400 - u) / 40); } else if (u < 600) { walking = 1; off = 50 - 50 * (u - 400) / 200; dir = -1; } else { off = 0; dir = -1; }
    const S_ = 0.62, cyc = walking ? t * 0.16 : 0, bob = walking ? Math.abs(Math.sin(cyc)) * 0.8 : 0;
    ctx.save(); ctx.translate(lx + off, y + 1); ctx.scale(dir * S_, S_); ctx.globalAlpha = 0.92; ctx.fillStyle = "#0b0f26"; ctx.strokeStyle = "#0b0f26"; ctx.lineCap = "round"; ctx.lineJoin = "round";
    const leg = (hx, hy, phs, hind) => { const sw = walking ? Math.sin(cyc + phs) : 0, sw2 = walking ? Math.cos(cyc + phs) : 0;
      ctx.lineWidth = hind ? 3.2 : 2.6; ctx.beginPath(); ctx.moveTo(hx, hy);
      if (hind) { ctx.lineTo(hx - 3 - sw * 3, hy + 9); ctx.lineTo(hx + 1 + sw * 5, hy + 17 + Math.max(0, sw2) * 2); ctx.lineTo(hx + 2 + sw * 6, hy + 24); }
      else { ctx.lineTo(hx + 1.5 + sw * 3, hy + 11); ctx.lineTo(hx - 1 + sw * 5, hy + 23); }
      ctx.stroke(); };
    leg(-15, -23, Math.PI, true); leg(13, -24, Math.PI, false);
    // body: arched back, deep chest, tucked belly
    ctx.beginPath(); ctx.moveTo(-21, -27); ctx.quadraticCurveTo(-14, -35, -2, -33.5); ctx.quadraticCurveTo(9, -33, 15, -37); ctx.lineTo(19, -30); ctx.quadraticCurveTo(17, -21, 12, -20); ctx.quadraticCurveTo(2, -25, -8, -22); ctx.quadraticCurveTo(-18, -20, -21, -27); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.ellipse(-17, -26, 5.5, 6.5, 0.3, 0, 7); ctx.fill();
    // tail, low and slightly curved
    ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(-20, -29); ctx.quadraticCurveTo(-30, -31, -34, -22 + (walking ? Math.sin(cyc) * 1.5 : 0)); ctx.stroke();
    // neck + head: lift raises the head
    const ang = lerpA(-0.15, 0.75, lift), nl = 13, nx = 18 + nl * Math.cos(ang) * 0.55, ny = -33 - nl * Math.sin(ang + 0.5);
    ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(15, -33); ctx.lineTo(nx, ny); ctx.stroke();
    ctx.save(); ctx.translate(nx + 2, ny - 1); ctx.rotate(-ang * 0.35);
    ctx.beginPath(); ctx.moveTo(-4, -4); ctx.quadraticCurveTo(2, -5.5, 7, -3); ctx.lineTo(15, -0.5); ctx.lineTo(15.5, 1.2); ctx.lineTo(6, 3); ctx.quadraticCurveTo(0, 4, -4, 2); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-3, -3.5); ctx.lineTo(-5.5, -12); ctx.lineTo(0.5, -5); ctx.fill(); ctx.beginPath(); ctx.moveTo(1, -4.5); ctx.lineTo(1.5, -12.5); ctx.lineTo(4.5, -5); ctx.fill(); ctx.restore();
    leg(-11, -22, 0, true); leg(16, -23, 0, false);
    ctx.restore(); }
  const ironG = (x0, x1) => { const g = ctx.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, "#0e0f20"); g.addColorStop(0.7, "#262c52"); g.addColorStop(1, "#4a5a96"); return g; };
  // ---------- sim state ----------
  const st = { t: 0, bolt: { next: 260, left: 0, x: 0 }, ravens: [], dist: [], wasGround: true, lastVy: 0 };
  // ravens perch on painted play-plane props (headstones, fences, lamp posts)
  PROPS.forEach(([n, x], i) => { if (!["headstone", "fence", "lamp-post", "grave-mound"].includes(n) || i % 2 === 1 && n === "fence") return; const im = A[n]; if (!im) return;
    st.ravens.push({ id: i, x0: x + (rnd() - 0.5) * im.width * 0.4, y0: GY + 6 - im.height + 3 + (n === "lamp-post" ? 4 : 0), x: 0, y: 0, vx: 0, vy: 0, fly: 0, face: rnd() < 0.5 ? -1 : 1, ph: Math.floor(rnd() * 600), away: 0 }); });
  for (const r of st.ravens) { r.x = r.x0; r.y = r.y0; }
  // Lighting System v1: moon shafts (screen), fireflies (midground layer space), will-o'-wisps (play plane)
  const rays = createLighting(ctx, { seed: 7, width: VW, height: VH }); rays.godRays({ corner: "top-right", color: "#b8c6ff", sway: 0.55, strength: 0.075, count: 5 });
  const flies = createLighting(ctx, { seed: 11, width: VW, height: VH }); for (let x = -200; x < 4500; x += 760) flies.fireflies({ x, y: 470, w: 520, h: 140, count: 5, color: "#ffd77a", size: 1.6, glow: 12, light: 0 });
  const wisps = createLighting(ctx, { seed: 13, width: VW, height: VH }); for (let x = 300; x < WORLD_W; x += 860) wisps.fireflies({ x, y: GY - 150, w: 380, h: 110, count: 3, color: (x / 860 | 0) % 2 ? "#8dffb4" : "#ffc76a", size: 2.2, glow: 18, light: 0, speed: 22 });

  function step(h) { // h: { x (px), y (m), vx (m/s), grounded, dodging }
    st.t++; const t = st.t;
    const b = st.bolt; if (b.left > 0) b.left--; else if (t >= b.next) { b.left = 26; b.x = Math.floor(rnd() * 900) - 520; b.next = t + 420 + Math.floor(rnd() * 600); }
    for (const r of st.ravens) {
      if (!r.fly) { const d = h.x - r.x; if (Math.abs(d) < 170 && Math.abs(h.vx) > 1.6) { r.fly = 1; r.vx = (d > 0 ? -1 : 1) * (2.2 + (r.id % 3) * 0.5); r.vy = -3.2; r.face = Math.sign(r.vx); } }
      else { r.fly++; r.x += r.vx; r.y += r.vy; r.vy = Math.max(-4.2, r.vy * 0.985 - 0.02); r.vx *= 1.004;
        if (r.y < -60 && Math.abs(h.x - r.x0) > 1300) { r.fly = 0; r.x = r.x0; r.y = r.y0; r.vx = r.vy = 0; } }
    }
    const landed = h.grounded && !st.wasGround && st.lastVy < -6; st.wasGround = h.grounded; st.lastVy = h.vy;
    if (landed || (h.dodging && t % 4 === 0)) st.dist.push({ x: h.x, t, k: landed ? 1.2 : 0.8 }); st.dist = st.dist.filter((d) => t - d.t < 150);
    rays.update(1 / 60); flies.update(1 / 60); wisps.update(1 / 60);
  }
  const T = () => st.t;
  // ---------- drawing ----------
  function bat(x, y, s, flap) { ctx.beginPath(); const w = Math.sin(flap) * 0.8; ctx.moveTo(x, y); ctx.quadraticCurveTo(x - 5 * s, y - 6 * s * w - 2 * s, x - 11 * s, y - 2 * s * w); ctx.quadraticCurveTo(x - 6 * s, y + 1 * s, x, y + 2 * s); ctx.quadraticCurveTo(x + 6 * s, y + 1 * s, x + 11 * s, y - 2 * s * w); ctx.quadraticCurveTo(x + 5 * s, y - 6 * s * w - 2 * s, x, y); ctx.fill(); }
  function sky(view, Lsky) { const t = T(); const sl = layerLeft(view, PAR.sky);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const mx = 410 - sl - 550, my = 100; // the painted moon sits at sky-layer x ≈ -140 (screen 410 when the sky layer's left is -550)
    ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = 0.35 + 0.05 * Math.sin(t / 90); ctx.drawImage(G.moon, mx - 160, my - 160); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    // heat-lightning shimmer behind the far spires
    const b = st.bolt; if (b.left > 0) { const k = b.left > 18 ? (b.left - 18) / 8 : b.left > 12 ? 0.25 : b.left > 6 ? (b.left - 6) / 6 * 0.7 : b.left / 6 * 0.2; ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.55 * k; ctx.drawImage(G.bolt, b.x - sl - 200, 280, 400, 260); ctx.globalAlpha = 0.07 * k; ctx.fillStyle = "#9fb0ff"; ctx.fillRect(0, 0, VW, 520); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over"; }
    // drifting moonlit cloud banks (own wind + 0.12x parallax)
    const P = VW + 900; for (let i = 0; i < 6; i++) { const c = CL[i % 4]; const x = mod(i * 520 - t * (0.12 + 0.05 * (i % 3)) - view.left * 0.12, P) - 700, y = [60, 150, 30, 210, 110, 250][i];
      const near = Math.max(0, 1 - Math.abs(x + c.width / 2 - mx) / 500) * (Math.abs(y + c.height / 2 - my) < 140 ? 1 : 0.3); ctx.globalAlpha = 0.55 + 0.25 * near; ctx.drawImage(c, x, y); }
    ctx.globalAlpha = 1;
    // candlelit windows in the far abbey towers
    ctx.globalCompositeOperation = "lighter"; const W = [[-95, 505], [-80, 540], [-60, 522], [-118, 560], [-40, 575], [-100, 590], [-440, 540], [-462, 575], [-415, 566], [680, 548], [702, 575], [664, 582]];
    W.forEach(([x, y], i) => { const f = 0.55 + 0.25 * Math.sin(t * 0.21 + i * 2.1) + 0.2 * Math.sin(t * 0.53 + i); ctx.globalAlpha = Math.max(0.15, f) * 0.55; ctx.drawImage(G.candle, x - sl - 6, y - 6, 12, 12); });
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    // wheeling bat flocks
    ctx.fillStyle = "#07060f"; for (let f = 0; f < 2; f++) { const per = 1100 + f * 300, ph = mod(t + f * 520, per) / per; const cx = -160 + ph * (VW + 320), cy = 150 + f * 70 + Math.sin(ph * 6.28 * 1.5) * 50;
      for (let i = 0; i < 8; i++) { const a = t * 0.04 + i * 0.8; bat(cx + Math.cos(a) * (18 + i * 6) + i * 9, cy + Math.sin(a * 1.3) * (10 + i * 3), 0.7 + (i % 3) * 0.18, t * 0.55 + i * 1.7); } }
  }
  // feet anchored on the actual painted ridge surface: first fully-opaque row of layer2-ridge-v2 under this layer-x (tile 1031 wide, drawn at LY.ridgeY)
  const RIDGE_TOP = (() => { const im = A["layer2-ridge-v2"]; if (!im) return null; const c = mk(im.width, im.height), g = c.getContext("2d"); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, im.width, im.height).data, out = new Int16Array(im.width);
    for (let x = 0; x < im.width; x++) { let y = 0; for (; y < im.height; y++) if (d[(y * im.width + x) * 4 + 3] > 230) break; out[x] = y; } return { top: out, w: im.width }; })();
  const ridgeGroundY = (lx) => { if (!RIDGE_TOP) return 548; const x = mod(Math.round(lx), RIDGE_TOP.w); let m = 0; for (let k = -6; k <= 6; k++) m = Math.max(m, RIDGE_TOP.top[mod(x + k, RIDGE_TOP.w)]); return 434 + Math.max(m, 106) + 1; };
  function ridge(view, Lr) { const t = T(); ctx.setTransform(...Lr); const ll = layerLeft(view, PAR.ridge);
    const per = 1500, slots = [[80, 0, 538], [260, 1, 540], [430, 3, 548], [700, 2, 545], [930, 4, 540], [1180, 5, 552], [1330, 0, 545]];
    for (let base = Math.floor((ll - 300) / per) * per; base < ll + VW + 300; base += per) for (const [ox, k, by] of slots) { const im = TREES[k], x = base + ox, sw = 0.035 * Math.sin(t * 0.018 + x * 0.01) + 0.015 * Math.sin(t * 0.047 + x);
      ctx.save(); ctx.translate(x, by); ctx.transform(1, 0, sw, 1, 0, 0); ctx.globalAlpha = 0.7; ctx.drawImage(im, -im.width / 2, -im.height + 10); ctx.restore(); }
    HOUNDS.forEach((wx, i) => { const lx = wx * PAR.ridge; if (lx < ll - 200 || lx > ll + VW + 200) return; hound(lx + 25, ridgeGroundY(lx + 25), t, i * 211); });
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
    rays.draw();
    for (let i = 0; i < 5; i++) { const x = mod(i * 410 - t * (0.3 + i * 0.07) - view.left * 0.35, VW + 900) - 900; ctx.globalAlpha = 0.5 + 0.2 * Math.sin(t * 0.01 + i); ctx.drawImage(mist, x, 470 + i * 26 + Math.sin(t * 0.012 + i) * 8); }
    ctx.globalAlpha = 1;
  }
  // ---- midground (0.68x): braziers, lanterns, statues, lancet windows, gates, ivy, headstones
  function flame(x, y, s, t, ph) { const f = 1 + 0.12 * Math.sin(t * 0.37 + ph) + 0.08 * Math.sin(t * 0.91 + ph * 2);
    ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = 0.4 + 0.08 * Math.sin(t * 0.3 + ph); ctx.drawImage(G.warm, x - 110 * s, y - 120 * s, 220 * s, 220 * s); ctx.globalAlpha = 1;
    for (const [c, k] of [["rgba(255,110,30,0.85)", 1], ["rgba(255,190,70,0.9)", 0.66], ["rgba(255,245,200,0.95)", 0.35]]) { const h = 34 * s * f * k + 6, w = 11 * s * k + 2, lean = Math.sin(t * 0.13 + ph) * 4 * s;
      ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x - w, y); ctx.quadraticCurveTo(x - w * 0.9, y - h * 0.55, x + lean, y - h); ctx.quadraticCurveTo(x + w * 0.9, y - h * 0.55, x + w, y); ctx.closePath(); ctx.fill(); }
    for (let i = 0; i < 9; i++) { const life = 90 + (i * 23) % 50, u = mod(t + i * 37 + ph * 10, life) / life; ctx.globalAlpha = (1 - u) * 0.9; const ex = x + Math.sin(u * 7 + i) * 14 * s + (i - 4) * 2, ey = y - 20 * s - u * 150 * s; ctx.drawImage(G.ember, ex - 3, ey - 3, 6 * (1 - u * 0.5), 6 * (1 - u * 0.5)); }
    ctx.globalCompositeOperation = "source-over";
    for (let i = 0; i < 5; i++) { const u = mod(t * 0.6 + i * 40 + ph * 7, 200) / 200; ctx.globalAlpha = 0.16 * Math.sin(u * Math.PI); ctx.fillStyle = "#5a5866"; ctx.beginPath(); ctx.arc(x + Math.sin(u * 5 + i) * 16 * s + u * 20, y - 40 * s - u * 170 * s, (8 + u * 26) * s, 0, 7); ctx.fill(); }
    ctx.globalAlpha = 1; }
  function brazier(x, y, t, ph) { ctx.fillStyle = ironG(x - 9, x + 9); ctx.strokeStyle = "#3a4678"; ctx.lineWidth = 1.5;
    ctx.fillRect(x - 9, y - 70, 18, 70); ctx.fillRect(x - 15, y - 8, 30, 8); ctx.beginPath(); ctx.moveTo(x - 26, y - 92); ctx.lineTo(x + 26, y - 92); ctx.lineTo(x + 16, y - 70); ctx.lineTo(x - 16, y - 70); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "rgba(255,160,70,0.35)"; ctx.fillRect(x - 24, y - 93, 48, 3); flame(x, y - 92, 1, t, ph); moths(x, y - 104, t, ph, 4); }
  function lantern(x, y, len, t, ph) { const a = 0.13 * Math.sin(t * 0.034 + ph) + 0.04 * Math.sin(t * 0.09 + ph); const lx = x + Math.sin(a) * len, ly = y + Math.cos(a) * len;
    ctx.strokeStyle = "#1a1822"; ctx.lineWidth = 2; ctx.setLineDash([3, 2]); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(lx, ly); ctx.stroke(); ctx.setLineDash([]);
    ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = 0.5 + 0.1 * Math.sin(t * 0.4 + ph); ctx.drawImage(G.warm, lx - 70, ly - 50, 140, 140); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    ctx.save(); ctx.translate(lx, ly); ctx.rotate(-a); ctx.fillStyle = "#17141d"; ctx.fillRect(-9, 0, 18, 4); ctx.fillStyle = "rgba(255,200,110,0.9)"; ctx.fillRect(-7, 4, 14, 18); ctx.fillStyle = "#17141d"; ctx.fillRect(-1, 4, 2, 18); ctx.fillRect(-9, 22, 18, 4); ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(0, -8); ctx.lineTo(9, 0); ctx.fill(); ctx.restore(); moths(lx, ly + 10, t, ph + 3, 4); }
  function ivy(x0, x1, y, t) { ctx.strokeStyle = "#0f1e14"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0, y); const mx = (x0 + x1) / 2, sag = 34 + 4 * Math.sin(t * 0.02 + x0); ctx.quadraticCurveTo(mx, y + sag, x1, y); ctx.stroke(); ctx.fillStyle = "#16301c";
    for (let i = 0; i <= 14; i++) { const u = i / 14, px = x0 + (x1 - x0) * u, py = y + sag * 2 * u * (1 - u) * 1 + Math.sin(i * 1.7) * 3; ctx.beginPath(); ctx.ellipse(px, py + 4, 4, 2.5, i, 0, 7); ctx.fill(); if (i % 3 === 0) { ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + Math.sin(t * 0.03 + i) * 3, py + 18 + (i % 4) * 6); ctx.stroke(); } } }
  function mid(view, Lc) { const t = T(); ctx.setTransform(...Lc); const fx = PAR.crypts, ll = layerLeft(view, fx), per = 1700, y = GY - 8, lo = ll - 320, hi = ll + VW + 320;
    // phantoms drift behind the sunken-ossuary arches (zones 3-5), drawn first so the stone arch hides their edges
    ARCHES.forEach(([wx, fl], i) => { const lx = wx * fx; if (lx < lo || lx > hi || fl.indexOf("p") < 0 || zoneOf(wx) < 3 || zoneOf(wx) > 5) return; phantom(lx, y - 70, t, i * 1.9); });
    // ledges + rats (zones 1-3)
    LEDGES.forEach(([wx, n], i) => { const lx = wx * fx; if (lx < lo || lx > hi) return; sprAt(SP.ledge, lx - 95, y - 36, 0.95); if (zoneOf(wx) <= 3) for (let k = 0; k < n; k++) ratAt(lx - 78 + k * 30, lx + 78 - k * 20, y - 31, t, i * 77 + k * 140); });
    // stone arches: owl perch (top), spiders hang from the keystone (zones 3-4)
    ARCHES.forEach(([wx, fl], i) => { const lx = wx * fx; if (lx < lo || lx > hi) return; const z = zoneOf(wx); sprAt(SP.arch, lx - 95, y - 258, 0.88);
      if (fl.indexOf("s") >= 0 && z >= 3 && z <= 4) { spider(lx - 14, y - 226, 46 + 40 * (0.5 + 0.5 * Math.sin(t * 0.011 + i)), t, i); spider(lx + 26, y - 206, 34 + 34 * (0.5 + 0.5 * Math.sin(t * 0.009 + i * 2.3)), t, i + 4); }
      if (fl.indexOf("o") >= 0) owl(lx - 6, y - 252, t, i * 53); });
    for (let base = Math.floor((ll - 400) / per) * per; base < ll + VW + 400; base += per) { const k = Math.round(base / per), wz = zoneOf((base + 980) / fx);
      ctx.globalAlpha = 0.82; if (A.dark2 && A.dark2.headstone) { const im = A.dark2.headstone; for (const [ox, rot] of [[150, -0.12], [540, 0.09], [1210, -0.06], [1560, 0.14]]) { ctx.save(); ctx.translate(base + ox, y); ctx.rotate(rot); ctx.drawImage(im, -im.width * 0.35, -im.height * 0.7, im.width * 0.7, im.height * 0.7); ctx.restore(); } }
      if (wz <= 3) for (let q = 0; q < GROUND_RATS.length; q++) ratAt(base + 880 + q * 40, base + 1010 + q * 40, y - 6, t, q * 91 + k * 17);
      if (A.dark2 && A.dark2.fence) { const im = A.dark2.fence; ctx.drawImage(im, base + 860, y - im.height * 0.75, im.width * 0.75, im.height * 0.75); }
      ctx.globalAlpha = 1;
      // painterly lancet window: glass with a moon wash, a stone tracery frame, moonlight pooling through the glass
      const wx0 = base + 330 - 55, wy0 = y - 250; ctx.drawImage(SP.lancetGlass, wx0, wy0); ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = 0.1 + 0.1 * Math.max(0, Math.sin(t * 0.008 + base)); ctx.drawImage(SP.lancetGlass, wx0, wy0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 0.92; ctx.drawImage(SP.lancetFrame, wx0, wy0); ctx.globalAlpha = 1;
      ctx.drawImage(SP.pier, base + 980 - 108, y - 215); ctx.drawImage(SP.pier, base + 980 + 74, y - 215); ctx.drawImage(SP.gate, base + 980 - 100, y - 215);
      if (k % 2) ctx.drawImage(SP.gargoyle, base + 700 - 55, y - 170);
      ivy(base + 290, base + 370, y - 196, t); ivy(base + 904, base + 1056, y - 150, t);
      brazier(base + 610, y, t, k * 1.7); brazier(base + 1120, y, t, k * 2.3 + 1);
      ctx.fillStyle = ironG(base + 1268, base + 1276); ctx.fillRect(base + 1268, y - 190, 8, 190); ctx.fillRect(base + 1268, y - 190, 60, 6); lantern(base + 1320, y - 186, 46, t, k);
      lantern(base + 300, y - 270, 30, t, k + 2);
    }
    flies.draw(); ctx.setTransform(1, 0, 0, 1, 0, 0); }
  // ---- play plane: ground fog (back + front), ravens, will-o'-wisps
  function fogLayer(view, front) { const t = T(); const left = view.left; const step = 150;
    for (let x = Math.floor((left - 300) / step) * step; x < left + VW + 300; x += step) { const i = x / step; let px = x + Math.sin(t * 0.008 + i * 1.3) * 60 - mod(t * 0.35, step), push = 0;
      for (const d of st.dist) { const dx = px - d.x, age = (t - d.t) / 150; push += Math.sign(dx || 1) * d.k * 90 * Math.exp(-Math.abs(dx) / 160) * Math.sin(Math.PI * Math.min(1, age * 1.4)) * (1 - age); }
      const a = front ? 0.16 + 0.06 * Math.sin(t * 0.02 + i) : 0.28 + 0.08 * Math.sin(t * 0.015 + i * 2); ctx.globalAlpha = Math.max(0, a - Math.abs(push) / 400);
      ctx.drawImage(fogPuff, px + push - 180, (front ? GY + 14 : GY - 46) + Math.sin(t * 0.02 + i) * 5 - Math.abs(push) * 0.12, 360 + Math.abs(push), 110); }
    ctx.globalAlpha = 1; }
  function raven(r, t) { const x = r.x, y = r.y; ctx.save(); ctx.translate(x, y); ctx.scale(r.face, 1); ctx.fillStyle = "#08070c";
    if (!r.fly) { const ph = (t + r.ph) % 600, preen = ph > 520 && ph < 580, bob = Math.sin((t + r.ph) * 0.08) * 0.8;
      ctx.beginPath(); ctx.ellipse(0, -9 + bob, 11, 7, -0.25, 0, 7); ctx.fill(); ctx.beginPath(); ctx.moveTo(-8, -6 + bob); ctx.lineTo(-20, 0); ctx.lineTo(-7, -2 + bob); ctx.fill();
      const hx = preen ? -2 : 9, hy = preen ? -10 : -17 + bob; ctx.beginPath(); ctx.arc(hx, hy, 5, 0, 7); ctx.fill(); ctx.beginPath(); ctx.moveTo(hx + 4, hy - 1); ctx.lineTo(hx + (preen ? 2 : 13), hy + (preen ? 8 : 2)); ctx.lineTo(hx + 3, hy + 3); ctx.fill();
      ctx.strokeStyle = "#08070c"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-2, -3); ctx.lineTo(-3, 1); ctx.moveTo(3, -3); ctx.lineTo(3, 1); ctx.stroke();
      ctx.fillStyle = "rgba(255,240,200,0.9)"; ctx.fillRect(hx + 1, hy - 2, 1.6, 1.6); }
    else { const f = Math.sin(r.fly * 0.55); ctx.beginPath(); ctx.ellipse(0, 0, 11, 5, -0.15, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(10, -3, 4.5, 0, 7); ctx.fill(); ctx.beginPath(); ctx.moveTo(13, -4); ctx.lineTo(21, -2); ctx.lineTo(13, -1); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(-20, 4); ctx.lineTo(-10, 3); ctx.fill(); ctx.beginPath(); ctx.moveTo(-3, -2); ctx.quadraticCurveTo(-8, -20 * f - 4, -22, -24 * f); ctx.quadraticCurveTo(-6, -6 * f, 6, -1); ctx.fill(); }
    ctx.restore(); }
  function playBack(view) { fogLayer(view, false); const t = T(); for (const r of st.ravens) if (r.x > view.left - 60 && r.x < view.left + VW + 60) raven(r, t); wisps.draw(); }
  function playFront(view) { fogLayer(view, true); }
  // ---- screen-space weather: tumbling leaves, ash motes; fore (1.28x) out-of-focus embers
  function weather(view) { const t = T(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let i = 0; i < 22; i++) { const sp = 0.6 + (i % 5) * 0.22, x = mod(i * 173 - t * sp - view.left * 1.1 + Math.sin(t * 0.02 + i) * 30, VW + 120) - 60, y = mod(i * 97 + t * (0.35 + (i % 3) * 0.12) + Math.sin(t * 0.03 + i * 2) * 14, VH + 60) - 30;
      ctx.save(); ctx.translate(x, y); ctx.rotate(t * 0.04 * (i % 2 ? 1 : -1) + i); ctx.scale(1, Math.abs(Math.sin(t * 0.05 + i)) * 0.8 + 0.2); ctx.fillStyle = ["#7a3e1c", "#9a5a22", "#5e2c18", "#a4762c"][i % 4]; ctx.globalAlpha = 0.85;
      ctx.beginPath(); ctx.ellipse(0, 0, 6, 3, 0, 0, 7); ctx.fill(); ctx.strokeStyle = "rgba(30,14,6,0.7)"; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(7, 0); ctx.stroke(); ctx.restore(); }
    ctx.globalAlpha = 0.5; ctx.fillStyle = "#cfc8c0"; for (let i = 0; i < 40; i++) { const x = mod(i * 211 - t * 0.25 - view.left * 0.9, VW), y = mod(i * 59 - t * (0.15 + (i % 4) * 0.05), VH); ctx.fillRect(x, y, 1.5, 1.5); }
    ctx.globalCompositeOperation = "lighter"; for (let i = 0; i < 6; i++) { const u = mod(t + i * 133, 520) / 520, x = mod(i * 260 - view.left * 1.28 + Math.sin(u * 6 + i) * 40, VW + 200) - 100, y = VH - 40 - u * 300;
      ctx.globalAlpha = Math.sin(u * Math.PI) * 0.45; ctx.drawImage(G.blur, x - 30, y - 30, 60, 60); }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over"; }
  function hash() { return fnv(JSON.stringify(st)); }
  function counts() { return { ravens: st.ravens.length, flying: st.ravens.filter((r) => r.fly).length, disturb: st.dist.length, t: st.t, rays: rays.state ? 1 : 1 }; }
  return { step, sky, ridge, mid, playBack, playFront, weather, hash, counts, raw: () => st };
}
