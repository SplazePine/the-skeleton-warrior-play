/**
 * Physics System v2 (0.2.0-proposed). v1 floor + opt-in Platformer Feel actors (world.platformer).
 * Generic drop-in: movement, gravity, collision detection and response,
 * and a spatial-hash broad phase. CPU only. No fetch, no drawing, no engines.
 *
 * .phys parse is a twin of Game Wizard Physics core 1.18 for existing keywords.
 * Simulation is 2D rigid-body (impulse + positional correction), not PBD particles.
 */
export const VERSION = "0.2.0-proposed";
export const NAME = "Physics System";
export const STEP = 1 / 60;
export const VMAX = 40;
export const CELL = 1.2;
export const SLOP = 0.008;
export const BAUMGARTE = 0.2;

// v2: Platformer Feel presets (seconds and world units; y-up). Copy one and override any field.
const CRISP = { runSpeed: 6, groundAccel: 70, groundDecel: 90, airAccel: 45, airDecel: 30, gravity: 40, fallMax: 14, jumpSpeed: 12, jumpCut: 0.45, apexThreshold: 2, apexGravMul: 0.5, apexAirMul: 1.3, coyote: 0.1, jumpBuffer: 0.1, cornerCorrect: 0.15, dropThrough: 0.2, dropOnDownJump: true, inheritX: 1, inheritY: 1, wallSlide: true, wallSlideMax: 3, wallJump: true, wallJumpX: 7, wallJumpY: 11, wallCoyote: 0.1, wallJumpLock: 0.12, wallReach: 0.04 };
export const PLATFORMER_PRESETS = Object.freeze({
  crisp: Object.freeze(Object.assign({}, CRISP)),
  floaty: Object.freeze(Object.assign({}, CRISP, { gravity: 28, jumpSpeed: 10, apexGravMul: 0.4, coyote: 0.13, jumpBuffer: 0.13, airAccel: 35 })),
  strict: Object.freeze(Object.assign({}, CRISP, { coyote: 0, jumpBuffer: 0, jumpCut: 1, apexGravMul: 1, apexAirMul: 1, cornerCorrect: 0, wallCoyote: 0, inheritX: 0, inheritY: 0, wallJumpLock: 0, wallReach: 0 }))
});

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const isNum = (w) => w != null && w !== "" && !isNaN(+w);
const col = (h) => {
  h = String(h || "").replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  return /^[0-9a-f]{6}$/i.test(h) ? [0, 2, 4].map((i) => parseInt(h.substr(i, 2), 16) / 255) : null;
};
const EVENTS = ["hit", "bump", "land", "splash", "knock", "rag"];

// ---- parse(text) -> { ...rules, errors, bytes }
export function parse(text, opts = {}) {
  const fault = opts.fault || null;
  const defBounce = fault === "PB_PARSE_DRIFT" ? 0.25 : 0.2;
  const P = {
    g: [0, -20, 0], steps: 2, iter: 5, sleep: [0.06, 0.5], floor: null, walls: [],
    mats: { "": { bounce: defBounce, grip: 0.6 } }, tiles: {},
    water: { lift: 2.2, drag: 2.5, flow: 1.5, min: 1 },
    bodies: {}, chars: {}, rag: { stiff: 0.04, mass: 1, up: null, blend: 0.5, rest: 0.35, max: 3, throw: 0.5 },
    on: [], react: [], put: [], errors: [], bytes: (text || "").length
  };
  String(text || "").split(/\n/).forEach((raw, li) => raw.replace(/(^|\s)#(\s.*)?$/, "").split(";").forEach((st) => {
    const t = st.replace(/(^|\s)#(\s.*)?$/, "").trim().split(/\s+/).filter(Boolean); if (!t.length) return;
    const err = (m) => P.errors.push(`line ${li + 1}: ${m} (${st.trim()})`);
    const num = (i) => { if (!isNum(t[i])) { err(`"${t[0]}" needs a number at word ${i + 1}`); return 0; } return +t[i]; };
    const C = (i) => { const c = col(t[i]); if (!c) err(`"${t[0]}" needs a #hex colour at word ${i + 1}`); return c || [1, 0, 1]; };
    const opts = (from, o, allowed) => {
      for (let i = from; i < t.length; i++) {
        const w = t[i];
        if (w[0] === "#" && allowed.includes("#")) o.c = C(i);
        else if (w === "glow" && allowed.includes("glow")) { o.glow = { c: C(i + 1), k: num(i + 2), r: 4 }; i += 2; if (isNum(t[i + 1])) o.glow.r = +t[++i]; }
        else if (w === "flash" && allowed.includes("flash")) { o.flash = { c: C(i + 1), k: num(i + 2) }; i += 2; }
        else if (w === "shake" && allowed.includes("shake")) { o.shake = [num(i + 1), num(i + 2)]; i += 2; }
        else if (w === "trigger" && allowed.includes("trigger")) o.trigger = true;
        else if (w === "bullet" && allowed.includes("bullet")) o.bullet = true;
        else if (w === "oneway" && allowed.includes("oneway")) o.oneway = true;
        else if (w === "type" && allowed.includes("type")) { if (!t[i + 1]) err('"type" needs a name'); else o.type = t[++i]; }
        else if (allowed.includes(w) && ["mat", "sfx", "fx", "sting", "do", "up", "spell"].includes(w)) { if (!t[i + 1]) err(`"${w}" needs a name`); o[w] = t[++i]; }
        else if (allowed.includes(w)) o[w] = num(++i);
        else err(`unknown ${t[0]} option "${w}"`);
      }
      return o;
    };
    switch (t[0]) {
      case "gravity": P.g = [isNum(t[2]) ? +t[2] : 0, num(1), isNum(t[3]) ? +t[3] : 0]; break;
      case "steps": P.steps = clamp(num(1) | 0, 1, 8); break;
      case "iter": P.iter = clamp(num(1) | 0, 1, 20); break;
      case "sleep": P.sleep = [num(1), num(2)]; break;
      case "floor": P.floor = opts(2, { y: num(1), mat: "" }, ["mat"]); break;
      case "wall": P.walls.push(opts(7, { p: [num(1), num(2), num(3)], s: [num(4), num(5), num(6)], mat: "" }, ["mat", "type", "layer", "mask", "trigger", "oneway"])); break;
      case "mat": if (!t[1] || isNum(t[1])) { err('"mat" needs a NAME'); break; } P.mats[t[1]] = opts(2, { bounce: 0.2, grip: 0.6 }, ["bounce", "grip"]); break;
      case "tile": for (let i = 1; i + 1 < t.length; i += 2) P.tiles[t[i]] = t[i + 1]; if (t.length % 2 === 0) err('"tile" needs TILE MAT pairs'); break;
      case "water": opts(1, P.water, ["lift", "drag", "flow", "min"]); break;
      case "body": {
        const n = t[1], k = t[2], o = { name: n, kind: k, mat: "", mass: 1, drag: 0.02, c: [0.7, 0.6, 0.5], glow: null };
        if (!n || isNum(n)) { err('"body" needs a NAME'); break; }
        let i = 3;
        if (k === "ball") o.r = num(i++);
        else if (k === "box") { o.s = [num(i), num(i + 1), isNum(t[i + 2]) ? +t[i + 2] : num(i)]; i += isNum(t[i + 2]) ? 3 : 2; }
        else if (k === "rope") { o.n = clamp(num(i) | 0, 2, 40); o.len = num(i + 1); o.r = isNum(t[i + 2]) ? +t[i + 2] : 0.05; i += isNum(t[i + 2]) ? 3 : 2; }
        else if (k === "capsule") { o.r = num(i++); o.len = isNum(t[i]) ? +t[i++] : 0; }
        else { err(`body kind "${k}" (ball r | box w h [d] | rope n len [r])`); break; }
        P.bodies[n] = opts(i, o, ["mat", "mass", "drag", "#", "glow", "spell", "type", "layer", "mask", "trigger", "bullet", "oneway"]);
        break;
      }
      case "char": {
        const n = t[1]; if (!n || isNum(n)) { err('"char" needs a NAME'); break; }
        P.chars[n] = opts(3, { name: n, r: num(2), speed: 3, accel: 12, jump: 7, slope: 38, mass: 3, mat: "" }, ["speed", "accel", "jump", "slope", "mass", "mat", "type", "layer", "mask", "step", "bullet"]);
        break;
      }
      case "rag": opts(1, P.rag, ["stiff", "mass", "up", "blend", "rest", "max", "throw"]); break;
      case "on": {
        if (!t[1]) { err('"on" needs WHAT v0'); break; }
        const o = { what: t[1], v0: num(2), v1: 1e9 }; let i = 3; if (isNum(t[3])) { o.v1 = +t[3]; i = 4; }
        P.on.push(opts(i, o, ["sfx", "fx", "shake", "stop", "flash", "sting", "do"])); break;
      }
      case "react": { if (!t[1]) { err('"react" needs MOVE v0'); break; } P.react.push({ move: t[1], v0: num(2), v1: isNum(t[3]) ? +t[3] : 1e9 }); break; }
      case "put": { const o = { name: t[1], p: [num(2), num(3), num(4)], n: 1, d: [0, 0, 0] }; if (isNum(t[5])) { o.n = +t[5] | 0; o.d = [num(6), num(7), num(8)]; } P.put.push(o); break; }
      default: err(`unknown word "${t[0]}"`);
    }
  }));
  for (const b of Object.values(P.bodies).concat(Object.values(P.chars), P.walls, P.floor ? [P.floor] : [])) if (b.mat && !P.mats[b.mat]) P.errors.push(`unknown mat "${b.mat}" (define it with "mat ${b.mat} ...")`);
  for (const k in P.tiles) if (!P.mats[P.tiles[k]]) P.errors.push(`tile ${k}: unknown mat "${P.tiles[k]}"`);
  for (const p of P.put) if (!P.bodies[p.name]) P.errors.push(`put: unknown body "${p.name}"`);
  for (const o of P.on) if (!P.mats[o.what] && !P.bodies[o.what] && !P.chars[o.what] && !EVENTS.includes(o.what) && o.what !== "any") P.errors.push(`on: "${o.what}" is not a mat, body, char or event (${EVENTS.join(" ")} any)`);
  return P;
}

// ---------- 2D geometry (built-in fallback; oracle must not copy this) ----------
function aabbOf(b) {
  if (b.shape === "plane") {
    // not used for hashing; caller should treat planes as globals
    return [b.x - 1e6, b.y - 1, b.x + 1e6, b.y + 1];
  }
  let hw, hh;
  if (b.shape === "circle") { hw = b.r; hh = b.r; }
  else if (b.shape === "stadium") {
    const a = b.angle || 0;
    const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    hw = b.r + (b.len || 0) * 0.5 * s;
    hh = b.r + (b.len || 0) * 0.5 * c;
  } else {
    const a = b.angle || 0;
    const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    hw = b.hw * c + b.hh * s; hh = b.hw * s + b.hh * c;
  }
  return [b.x - hw, b.y - hh, b.x + hw, b.y + hh];
}

function chebyshevGap(a, b) {
  const gapX = Math.max(0, a[0] - b[2], b[0] - a[2]);
  const gapY = Math.max(0, a[1] - b[3], b[1] - a[3]);
  return Math.max(gapX, gapY);
}

function aabbOverlap(a, b) {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

function closestOnSeg2(px, py, ax, ay, bx, by, out) {
  const abx = bx - ax, aby = by - ay;
  const ab2 = abx * abx + aby * aby;
  let t = 0;
  if (ab2 > 1e-16) t = clamp(((px - ax) * abx + (py - ay) * aby) / ab2, 0, 1);
  out[0] = ax + abx * t; out[1] = ay + aby * t; out[2] = t;
  return out;
}

function stadiumEnds(b, outA, outB) {
  const a = b.angle || 0;
  const ux = -Math.sin(a), uy = Math.cos(a);
  const h = (b.len || 0) * 0.5;
  outA[0] = b.x - ux * h; outA[1] = b.y - uy * h;
  outB[0] = b.x + ux * h; outB[1] = b.y + uy * h;
}

const _cA = [0, 0], _cB = [0, 0], _sA = [0, 0], _sB = [0, 0], _sC = [0, 0], _sD = [0, 0];

function manifoldCircles(ax, ay, ar, bx, by, br) {
  const dx = bx - ax, dy = by - ay;
  const d2 = dx * dx + dy * dy;
  const r = ar + br;
  if (d2 >= r * r) return null;
  if (d2 < 1e-16) return { nx: 0, ny: 1, pen: r, px: ax, py: ay };
  const d = Math.sqrt(d2);
  return { nx: dx / d, ny: dy / d, pen: r - d, px: ax + (dx / d) * ar, py: ay + (dy / d) * ar };
}

function manifoldAabbAabb(ax, ay, ahw, ahh, bx, by, bhw, bhh) {
  const dx = bx - ax, dy = by - ay;
  const px = ahw + bhw - Math.abs(dx);
  const py = ahh + bhh - Math.abs(dy);
  if (px <= 0 || py <= 0) return null;
  if (px < py) {
    const s = dx < 0 ? -1 : 1;
    return { nx: s, ny: 0, pen: px, px: ax + s * ahw, py: ay + clamp(by - ay, -ahh, ahh) };
  }
  const s = dy < 0 ? -1 : 1;
  return { nx: 0, ny: s, pen: py, px: ax + clamp(bx - ax, -ahw, ahw), py: ay + s * ahh };
}

function manifoldCircleAabb(cx, cy, r, bx, by, hw, hh) {
  const qx = clamp(cx, bx - hw, bx + hw);
  const qy = clamp(cy, by - hh, by + hh);
  let dx = cx - qx, dy = cy - qy;
  const d2 = dx * dx + dy * dy;
  if (d2 < 1e-16) {
    const ox = r + hw - Math.abs(cx - bx);
    const oy = r + hh - Math.abs(cy - by);
    if (ox < oy) {
      const s = cx < bx ? -1 : 1;
      return { nx: s, ny: 0, pen: ox, px: bx + s * hw, py: cy, fromBox: true };
    }
    const s = cy < by ? -1 : 1;
    return { nx: 0, ny: s, pen: oy, px: cx, py: by + s * hh, fromBox: true };
  }
  if (d2 >= r * r) return null;
  const d = Math.sqrt(d2);
  // normal from AABB (closest point) toward circle, then we need A->B later
  return { nx: dx / d, ny: dy / d, pen: r - d, px: qx, py: qy, fromBox: true };
}

function supportObb(hw, hh, c, s, nx, ny) {
  const lx = nx * c + ny * s, ly = -nx * s + ny * c;
  const sx = lx < 0 ? -hw : hw, sy = ly < 0 ? -hh : hh;
  return { x: sx * c - sy * s, y: sx * s + sy * c };
}

function manifoldObbObb(A, B) {
  const ca = Math.cos(A.angle || 0), sa = Math.sin(A.angle || 0);
  const cb = Math.cos(B.angle || 0), sb = Math.sin(B.angle || 0);
  const axes = [
    [ca, sa], [-sa, ca],
    [cb, sb], [-sb, cb]
  ];
  let minPen = Infinity, nx = 1, ny = 0;
  for (let i = 0; i < 4; i++) {
    const ax = axes[i][0], ay = axes[i][1];
    const sA = supportObb(A.hw, A.hh, ca, sa, ax, ay);
    const tA = supportObb(A.hw, A.hh, ca, sa, -ax, -ay);
    const sB = supportObb(B.hw, B.hh, cb, sb, ax, ay);
    const tB = supportObb(B.hw, B.hh, cb, sb, -ax, -ay);
    const a0 = A.x + tA.x, a1 = A.x + sA.x;
    const b0 = B.x + tB.x, b1 = B.x + sB.x;
    // project centers+supports onto axis — use min/max of the two supports + center already in support
    const amin = Math.min(A.x + tA.x, A.x + sA.x);
    const amax = Math.max(A.x + tA.x, A.x + sA.x);
    const bmin = Math.min(B.x + tB.x, B.x + sB.x);
    const bmax = Math.max(B.x + tB.x, B.x + sB.x);
    // 2D SAT: project all 4 corners? supports already extrema.
    // Also need Y component of projection! I used only x. Fix: dot with axis.
  }
  // Proper SAT:
  minPen = Infinity; nx = 1; ny = 0;
  const corners = (X, hw, hh, c, s, out) => {
    const xs = [hw, hw, -hw, -hw], ys = [hh, -hh, -hh, hh];
    for (let i = 0; i < 4; i++) {
      out[i * 2] = X.x + xs[i] * c - ys[i] * s;
      out[i * 2 + 1] = X.y + xs[i] * s + ys[i] * c;
    }
  };
  const CA = new Array(8), CB = new Array(8);
  corners(A, A.hw, A.hh, ca, sa, CA);
  corners(B, B.hw, B.hh, cb, sb, CB);
  for (let i = 0; i < 4; i++) {
    const axn = axes[i][0], ayn = axes[i][1];
    let amin = Infinity, amax = -Infinity, bmin = Infinity, bmax = -Infinity;
    for (let k = 0; k < 4; k++) {
      const da = CA[k * 2] * axn + CA[k * 2 + 1] * ayn;
      const db = CB[k * 2] * axn + CB[k * 2 + 1] * ayn;
      if (da < amin) amin = da; if (da > amax) amax = da;
      if (db < bmin) bmin = db; if (db > bmax) bmax = db;
    }
    const overlap = Math.min(amax, bmax) - Math.max(amin, bmin);
    if (overlap <= 0) return null;
    if (overlap < minPen) {
      minPen = overlap;
      const midA = (amin + amax) * 0.5, midB = (bmin + bmax) * 0.5;
      const sign = midB >= midA ? 1 : -1;
      nx = axn * sign; ny = ayn * sign;
    }
  }
  return { nx, ny, pen: minPen, px: (A.x + B.x) * 0.5, py: (A.y + B.y) * 0.5 };
}

function toLocal(px, py, ox, oy, c, s) {
  const dx = px - ox, dy = py - oy;
  return [dx * c + dy * s, -dx * s + dy * c];
}

function manifoldCircleObb(C, B) {
  const c = Math.cos(B.angle || 0), s = Math.sin(B.angle || 0);
  const loc = toLocal(C.x, C.y, B.x, B.y, c, s);
  const m = manifoldCircleAabb(loc[0], loc[1], C.r, 0, 0, B.hw, B.hh);
  if (!m) return null;
  // normal in local (from box to circle if fromBox, or already circle-from-box)
  let lx = m.nx, ly = m.ny;
  if (!m.fromBox) { /* circle-aabb returns from box to circle when fromBox, else from closest toward circle */ }
  const nx = lx * c - ly * s;
  const ny = lx * s + ly * c;
  const px = B.x + (m.px || 0) * c - (m.py || 0) * s;
  const py = B.y + (m.px || 0) * s + (m.py || 0) * c;
  return { nx, ny, pen: m.pen, px, py, fromBox: true };
}

function manifoldStadiumStadium(A, B) {
  stadiumEnds(A, _sA, _sB);
  stadiumEnds(B, _sC, _sD);
  // closest points on two segments (Ericson-ish)
  const d1x = _sB[0] - _sA[0], d1y = _sB[1] - _sA[1];
  const d2x = _sD[0] - _sC[0], d2y = _sD[1] - _sC[1];
  const rx = _sA[0] - _sC[0], ry = _sA[1] - _sC[1];
  const a = d1x * d1x + d1y * d1y;
  const e = d2x * d2x + d2y * d2y;
  const b = d1x * d2x + d1y * d2y;
  const c = d1x * rx + d1y * ry;
  const f = d2x * rx + d2y * ry;
  const den = a * e - b * b;
  let s = 0, t = 0;
  if (den > 1e-16) s = clamp((b * f - c * e) / den, 0, 1);
  t = (b * s + f) / (e || 1);
  if (t < 0) { t = 0; s = clamp(-c / (a || 1), 0, 1); }
  else if (t > 1) { t = 1; s = clamp((b - c) / (a || 1), 0, 1); }
  const pax = _sA[0] + d1x * s, pay = _sA[1] + d1y * s;
  const pbx = _sC[0] + d2x * t, pby = _sC[1] + d2y * t;
  const m = manifoldCircles(pax, pay, A.r, pbx, pby, B.r);
  return m;
}

function manifoldCircleStadium(C, S) {
  stadiumEnds(S, _sA, _sB);
  closestOnSeg2(C.x, C.y, _sA[0], _sA[1], _sB[0], _sB[1], _cA);
  const m = manifoldCircles(C.x, C.y, C.r, _cA[0], _cA[1], S.r);
  return m;
}

function segHitsAabb(ax, ay, bx, by, minx, miny, maxx, maxy) {
  let t0 = 0, t1 = 1, dx = bx - ax, dy = by - ay;
  const clip = (p, q) => {
    if (Math.abs(p) < 1e-16) return q >= 0;
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
    else { if (r < t0) return false; if (r < t1) t1 = r; }
    return true;
  };
  if (!clip(-dx, ax - minx) || !clip(dx, maxx - ax) || !clip(-dy, ay - miny) || !clip(dy, maxy - ay)) return false;
  return t1 >= t0;
}

function manifoldObbStadium(Box, S) {
  const c = Math.cos(Box.angle || 0), s = Math.sin(Box.angle || 0);
  stadiumEnds(S, _sA, _sB);
  const locA = toLocal(_sA[0], _sA[1], Box.x, Box.y, c, s);
  const locB = toLocal(_sB[0], _sB[1], Box.x, Box.y, c, s);
  const dx = locB[0] - locA[0], dy = locB[1] - locA[1];
  // stadiumEnds uses u = (-sin a, cos a); recover that angle
  const ang = Math.atan2(-dx, dy);
  const localBox = { x: 0, y: 0, hw: Box.hw, hh: Box.hh, angle: 0, shape: "aabb" };
  const localS = { r: S.r, len: Math.hypot(dx, dy), angle: ang, x: (locA[0] + locB[0]) * 0.5, y: (locA[1] + locB[1]) * 0.5, shape: "stadium" };
  const m = manifoldAabbStadium(localBox, localS);
  if (!m) return null;
  const nx = m.nx * c - m.ny * s, ny = m.nx * s + m.ny * c;
  const px = Box.x + (m.px || 0) * c - (m.py || 0) * s;
  const py = Box.y + (m.px || 0) * s + (m.py || 0) * c;
  return { nx, ny, pen: m.pen, px, py, fromBox: true };
}

function manifoldAabbStadium(Box, S) {
  stadiumEnds(S, _sA, _sB);
  // Deep or crossing overlaps: a single midpoint sample under-estimates pen
  // (S-R6-4). Take the deepest circle-vs-AABB along the segment.
  let best = null;
  closestOnSeg2(Box.x, Box.y, _sA[0], _sA[1], _sB[0], _sB[1], _cA);
  let pnx = _cA[0] - Box.x, pny = _cA[1] - Box.y;
  const pnl = Math.hypot(pnx, pny);
  if (pnl > 1e-12) { pnx /= pnl; pny /= pnl; } else { pnx = 0; pny = 1; }
  const considerCirc = (x, y) => {
    const m = manifoldCircleAabb(x, y, S.r, Box.x, Box.y, Box.hw, Box.hh);
    if (!m) return;
    // Drop samples whose normal points the opposite way of box-centre →
    // closest stadium point; those push the box through the capsule.
    if (m.nx * pnx + m.ny * pny < -0.1) return;
    if (!best || m.pen > best.pen) best = m;
  };
  const steps = 12;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    considerCirc(_sA[0] + (_sB[0] - _sA[0]) * t, _sA[1] + (_sB[1] - _sA[1]) * t);
  }
  considerCirc(_cA[0], _cA[1]);
  if (best) { best.fromBox = true; return best; }
  const minx = Box.x - Box.hw, miny = Box.y - Box.hh, maxx = Box.x + Box.hw, maxy = Box.y + Box.hh;
  // closest point of segment to AABB = clamp endpoints and closest on edges; use closest-on-aabb of a point on seg
  // Sample: closest of AABB centre to seg, then circle-aabb at that point is wrong.
  // Point on segment closest to box: clamp each endpoint onto box, also check box corners onto seg.
  let bestD2 = Infinity, qx = 0, qy = 0, sx = 0, sy = 0;
  function consider(px, py) {
    const cx = clamp(px, Box.x - Box.hw, Box.x + Box.hw);
    const cy = clamp(py, Box.y - Box.hh, Box.y + Box.hh);
    const d2 = (px - cx) * (px - cx) + (py - cy) * (py - cy);
    if (d2 < bestD2) { bestD2 = d2; qx = cx; qy = cy; sx = px; sy = py; }
  }
  consider(_sA[0], _sA[1]);
  consider(_sB[0], _sB[1]);
  const corners = [
    [Box.x - Box.hw, Box.y - Box.hh], [Box.x + Box.hw, Box.y - Box.hh],
    [Box.x + Box.hw, Box.y + Box.hh], [Box.x - Box.hw, Box.y + Box.hh]
  ];
  for (const p of corners) {
    closestOnSeg2(p[0], p[1], _sA[0], _sA[1], _sB[0], _sB[1], _cA);
    consider(_cA[0], _cA[1]);
  }
  const m = manifoldCircles(qx, qy, 0, sx, sy, S.r);
  if (!m) {
    // segment may be fully inside: treat as circle at closest interior
    const midX = (_sA[0] + _sB[0]) * 0.5, midY = (_sA[1] + _sB[1]) * 0.5;
    return manifoldCircleAabb(midX, midY, S.r, Box.x, Box.y, Box.hw, Box.hh);
  }
  // normal from box point toward stadium point
  return m;
}

function asCircle(b) {
  return b.shape === "circle" || ((b.shape === "stadium") && !(b.len > 0));
}

function hasAngle(b) {
  return (b.angle || 0) !== 0 && (b.shape === "aabb" || b.shape === "obb" || b.shape === "stadium");
}

function shapeOf(b) {
  if (b.shape === "plane") return "plane";
  if (b.shape === "circle") return "circle";
  if (b.shape === "stadium") return "stadium";
  if ((b.angle || 0) !== 0) return "obb";
  return "aabb";
}

function mathOverlaps(math, A, B, counter) {
  if (!math) return null;
  if (counter) counter.n++;
  const z = 0;
  const sa = shapeOf(A), sb = shapeOf(B);
  const cA = [A.x, A.y, z], cB = [B.x, B.y, z];
  try {
    if (sa === "circle" && sb === "circle" && math.overlapSphere)
      return math.overlapSphere(cA, A.r, cB, B.r);
    if (sa === "circle" && sb === "aabb" && math.overlapSphereAabb)
      return math.overlapSphereAabb(cA, A.r, [B.x - B.hw, B.y - B.hh, z], [B.x + B.hw, B.y + B.hh, z]);
    if (sa === "aabb" && sb === "circle" && math.overlapSphereAabb)
      return math.overlapSphereAabb(cB, B.r, [A.x - A.hw, A.y - A.hh, z], [A.x + A.hw, A.y + A.hh, z]);
    if (sa === "aabb" && sb === "aabb" && !A.angle && !B.angle && math.overlapAabb)
      return math.overlapAabb([A.x - A.hw, A.y - A.hh], [A.x + A.hw, A.y + A.hh], [B.x - B.hw, B.y - B.hh], [B.x + B.hw, B.y + B.hh]);
    if (sa === "circle" && sb === "stadium" && math.overlapSphereCapsule) {
      const e = [0, 0], f = [0, 0]; stadiumEnds(B, e, f);
      return math.overlapSphereCapsule(cA, A.r, [e[0], e[1], z], [f[0], f[1], z], B.r);
    }
    if (sa === "stadium" && sb === "circle" && math.overlapSphereCapsule) {
      const e = [0, 0], f = [0, 0]; stadiumEnds(A, e, f);
      return math.overlapSphereCapsule(cB, B.r, [e[0], e[1], z], [f[0], f[1], z], A.r);
    }
  } catch (err) { return null; }
  return null;
}

function manifoldBody(A, B, math, fault, mathCounter) {
  if (math && !fault) {
    const gate = mathOverlaps(math, A, B, mathCounter);
    if (gate === false) return null;
  }
  if (!fault && A.shape === "circle" && B.shape === "circle") return manifoldCircles(A.x, A.y, A.r, B.x, B.y, B.r);
  if (!fault && A.shape === "circle" && B.shape === "aabb" && !B.angle) {
    const m = manifoldCircleAabb(A.x, A.y, A.r, B.x, B.y, B.hw, B.hh);
    if (m && m.fromBox) { m.nx = -m.nx; m.ny = -m.ny; }
    return m;
  }
  if (!fault && A.shape === "aabb" && !A.angle && B.shape === "circle") {
    return manifoldCircleAabb(B.x, B.y, B.r, A.x, A.y, A.hw, A.hh);
  }
  if (!fault && A.shape === "aabb" && B.shape === "aabb" && !A.angle && !B.angle) {
    return manifoldAabbAabb(A.x, A.y, A.hw, A.hh, B.x, B.y, B.hw, B.hh);
  }
  const sa = shapeOf(A), sb = shapeOf(B);
  if (fault === "PB_NARROW_AABB" && (sa === "aabb" || sb === "aabb" || sa === "obb" || sb === "obb")) {
    // classic miss: exclusive overlap / shrink the box
    return null;
  }
  if (fault === "PB_NARROW_CAPSULE" && (sa === "stadium" || sb === "stadium")) {
    // old 12-step clamp loop: misses shallow-angle overlaps (and often all of them)
    return manifoldCapsuleIter(A, B) && null;
  }
  if (sa === "plane" || sb === "plane") {
    const plane = sa === "plane" ? A : B, other = sa === "plane" ? B : A;
    let ext;
    if (other.shape === "circle") ext = other.r;
    else if (other.shape === "stadium") ext = other.r + (other.len || 0) * 0.5;
    else if (other.shape === "obb" || ((other.angle || 0) !== 0)) {
      const a = other.angle || 0;
      ext = (other.hw || 0) * Math.abs(Math.sin(a)) + (other.hh || 0) * Math.abs(Math.cos(a));
    } else ext = other.hh || other.r || 0;
    const low = other.y - ext;
    const pen = plane.y - low;
    if (pen <= 0) return null;
    const m = { nx: 0, ny: 1, pen, px: other.x, py: plane.y, fromBox: true };
    // normal should go from A to B. Plane below other: if A is other, n = (0,-1)
    if (sa !== "plane") { m.nx = 0; m.ny = -1; }
    return m;
  }
  let m = null;
  if (sa === "circle" && sb === "circle") m = manifoldCircles(A.x, A.y, A.r, B.x, B.y, B.r);
  else if (sa === "circle" && sb === "aabb") {
    m = manifoldCircleAabb(A.x, A.y, A.r, B.x, B.y, B.hw, B.hh);
    if (m && m.fromBox) { m.nx = -m.nx; m.ny = -m.ny; }
  } else if (sa === "aabb" && sb === "circle") {
    m = manifoldCircleAabb(B.x, B.y, B.r, A.x, A.y, A.hw, A.hh);
    // from box A to circle B: already fromBox, normal box->circle == A->B. good
  } else if (sa === "aabb" && sb === "aabb") m = manifoldAabbAabb(A.x, A.y, A.hw, A.hh, B.x, B.y, B.hw, B.hh);
  else if (sa === "circle" && sb === "obb") {
    m = manifoldCircleObb(A, B);
    if (m && m.fromBox) { m.nx = -m.nx; m.ny = -m.ny; }
  } else if (sa === "obb" && sb === "circle") m = manifoldCircleObb(B, A); // from B-box to A-circle, need A->B so flip
  else if ((sa === "obb" || sa === "aabb") && (sb === "obb" || sb === "aabb")) m = manifoldObbObb(A, B);
  else if (sa === "circle" && sb === "stadium") m = manifoldCircleStadium(A, B);
  else if (sa === "stadium" && sb === "circle") {
    m = manifoldCircleStadium(B, A);
    if (m) { m.nx = -m.nx; m.ny = -m.ny; }
  } else if (sa === "aabb" && sb === "stadium") {
    m = manifoldAabbStadium(A, B); // circle at box point vs stadium — normal from box pt to stad
  } else if (sa === "stadium" && sb === "aabb") {
    m = manifoldAabbStadium(B, A);
    if (m) { m.nx = -m.nx; m.ny = -m.ny; }
  } else if (sa === "stadium" && sb === "stadium") m = manifoldStadiumStadium(A, B);
  else if (sa === "obb" && sb === "stadium") {
    m = manifoldObbStadium(A, B);
  } else if (sa === "stadium" && sb === "obb") {
    m = manifoldObbStadium(B, A);
    if (m) { m.nx = -m.nx; m.ny = -m.ny; }
  }
  if (!m) return null;
  return m;
}

function manifoldCapsuleIter(A, B) {
  // Intentionally bad: 12-step lerp along the stadium, misses shallow hits (Math Library B1).
  const S = A.shape === "stadium" ? A : B;
  const O = S === A ? B : A;
  stadiumEnds(S, _sA, _sB);
  let hit = null;
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const x = _sA[0] + (_sB[0] - _sA[0]) * t;
    const y = _sA[1] + (_sB[1] - _sA[1]) * t;
    const dummy = { shape: "circle", x, y, r: S.r, angle: 0 };
    let m;
    if (O.shape === "circle") m = manifoldCircles(x, y, S.r, O.x, O.y, O.r);
    else if (shapeOf(O) === "aabb") m = manifoldCircleAabb(x, y, S.r, O.x, O.y, O.hw, O.hh);
    else m = manifoldCircles(x, y, S.r, O.x, O.y, O.r || Math.max(O.hw || 0, O.hh || 0));
    if (m && (!hit || m.pen > hit.pen)) hit = m;
  }
  if (hit && S === A) return hit;
  if (hit) { hit.nx = -hit.nx; hit.ny = -hit.ny; return hit; }
  return null;
}

// ---------- ray / sweep (2D) ----------
function raycastAabb2(ox, oy, dx, dy, minx, miny, maxx, maxy, maxT) {
  const EPS = 1e-10;
  if (ox >= minx - EPS && ox <= maxx + EPS && oy >= miny - EPS && oy <= maxy + EPS) {
    return { hit: true, t: 0, nx: 0, ny: 1, x: ox, y: oy };
  }
  let tmin = 0, tmax = maxT, nx = 0, ny = 0;
  // X slab
  if (Math.abs(dx) < EPS) {
    if (ox < minx - EPS || ox > maxx + EPS) return { hit: false, t: maxT };
  } else {
    const inv = 1 / dx;
    let t1 = (minx - ox) * inv, t2 = (maxx - ox) * inv;
    let n1 = -1, n2 = 1; // minx faces -x, maxx faces +x
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; const tn = n1; n1 = n2; n2 = tn; }
    if (t1 > tmin) { tmin = t1; nx = n1; ny = 0; }
    if (t2 < tmax) tmax = t2;
    if (tmax < tmin) return { hit: false, t: maxT };
  }
  // Y slab
  if (Math.abs(dy) < EPS) {
    if (oy < miny - EPS || oy > maxy + EPS) return { hit: false, t: maxT };
  } else {
    const inv = 1 / dy;
    let t1 = (miny - oy) * inv, t2 = (maxy - oy) * inv;
    let n1 = -1, n2 = 1; // miny faces -y, maxy faces +y
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; const tn = n1; n1 = n2; n2 = tn; }
    if (t1 > tmin) { tmin = t1; nx = 0; ny = n1; }
    if (t2 < tmax) tmax = t2;
    if (tmax < tmin) return { hit: false, t: maxT };
  }
  const t = tmin >= 0 ? tmin : 0;
  if (t > maxT || tmax < 0) return { hit: false, t: maxT };
  return { hit: true, t, nx, ny, x: ox + dx * t, y: oy + dy * t };
}

function raycastCircle2(ox, oy, dx, dy, cx, cy, r, maxT) {
  const mx = ox - cx, my = oy - cy;
  const d2 = mx * mx + my * my;
  if (d2 <= r * r) return { hit: true, t: 0, nx: d2 > 1e-16 ? mx / Math.sqrt(d2) : 0, ny: d2 > 1e-16 ? my / Math.sqrt(d2) : 1, x: ox, y: oy };
  const a = dx * dx + dy * dy;
  if (a < 1e-20) return { hit: false, t: maxT };
  const b = mx * dx + my * dy;
  const c = d2 - r * r;
  const disc = b * b - a * c;
  if (disc < 0) return { hit: false, t: maxT };
  const t = (-b - Math.sqrt(disc)) / a;
  if (t < 0 || t > maxT) {
    const t2 = (-b + Math.sqrt(disc)) / a;
    if (t < 0 && t2 >= 0 && t2 <= maxT) {
      // origin outside going away? already handled inside
    }
    return { hit: false, t: maxT };
  }
  const x = ox + dx * t, y = oy + dy * t;
  const nx = x - cx, ny = y - cy, L = Math.hypot(nx, ny) || 1;
  return { hit: true, t, nx: nx / L, ny: ny / L, x, y };
}

function raycastStadium2(ox, oy, dx, dy, S, maxT) {
  stadiumEnds(S, _sA, _sB);
  let best = { hit: false, t: maxT };
  const h0 = raycastCircle2(ox, oy, dx, dy, _sA[0], _sA[1], S.r, maxT);
  const h1 = raycastCircle2(ox, oy, dx, dy, _sB[0], _sB[1], S.r, maxT);
  if (h0.hit && h0.t < best.t) best = h0;
  if (h1.hit && h1.t < best.t) best = h1;
  // slab against the rectangular mid-section
  const abx = _sB[0] - _sA[0], aby = _sB[1] - _sA[1];
  const L = Math.hypot(abx, aby);
  if (L > 1e-9) {
    const ux = abx / L, uy = aby / L, vx = -uy, vy = ux;
    // local frame at sA
    const rox = (ox - _sA[0]) * ux + (oy - _sA[1]) * uy;
    const roy = (ox - _sA[0]) * vx + (oy - _sA[1]) * vy;
    const rdx = dx * ux + dy * uy, rdy = dx * vx + dy * vy;
    const box = raycastAabb2(rox, roy, rdx, rdy, 0, -S.r, L, S.r, maxT);
    if (box.hit && box.t < best.t) {
      const wx = _sA[0] + ux * box.x - vx * 0; // use hit in local
      // reconstruct
      const hx = _sA[0] + ux * (rox + rdx * box.t) + vx * (roy + rdy * box.t);
      const hy = _sA[1] + uy * (rox + rdx * box.t) + vy * (roy + rdy * box.t);
      const nx = vx * box.ny + ux * box.nx; // approx
      const ny = vy * box.ny + uy * box.nx;
      best = { hit: true, t: box.t, nx, ny, x: hx, y: hy };
    }
  }
  return best;
}

function raycastBody(ox, oy, dx, dy, B, maxT, math) {
  if (B.shape === "plane") {
    // plane y = B.y, normal (0,1)
    if (Math.abs(dy) < 1e-16) {
      if (Math.abs(oy - B.y) < 1e-9) return { hit: true, t: 0, nx: 0, ny: 1, x: ox, y: oy };
      return { hit: false, t: maxT };
    }
    const t = (B.y - oy) / dy;
    if (t < 0 || t > maxT) {
      if (oy <= B.y) return { hit: true, t: 0, nx: 0, ny: 1, x: ox, y: oy };
      return { hit: false, t: maxT };
    }
    return { hit: true, t, nx: 0, ny: 1, x: ox + dx * t, y: oy + dy * t };
  }
  const sh = shapeOf(B);
  if (sh === "circle") return raycastCircle2(ox, oy, dx, dy, B.x, B.y, B.r, maxT);
  if (sh === "aabb") return raycastAabb2(ox, oy, dx, dy, B.x - B.hw, B.y - B.hh, B.x + B.hw, B.y + B.hh, maxT);
  if (sh === "obb") {
    const c = Math.cos(B.angle || 0), s = Math.sin(B.angle || 0);
    const loc = toLocal(ox, oy, B.x, B.y, c, s);
    const ldx = dx * c + dy * s, ldy = -dx * s + dy * c;
    const h = raycastAabb2(loc[0], loc[1], ldx, ldy, -B.hw, -B.hh, B.hw, B.hh, maxT);
    if (!h.hit) return h;
    const nx = h.nx * c - h.ny * s, ny = h.nx * s + h.ny * c;
    return { hit: true, t: h.t, nx, ny, x: ox + dx * h.t, y: oy + dy * h.t };
  }
  if (sh === "stadium") return raycastStadium2(ox, oy, dx, dy, B, maxT);
  return { hit: false, t: maxT };
}

function minExtent(b) {
  if (b.shape === "circle") return b.r * 2;
  if (b.shape === "stadium") return b.r * 2;
  return Math.min(b.hw, b.hh) * 2;
}

// ---------- world ----------
export function createPhysics(spec, opt = {}) {
  if (typeof spec === "string" || spec == null) spec = parse(spec || "", opt);
  const fault = opt.fault || null;
  const F = (n) => fault === n;
  const TOP = !!opt.top;
  const P = spec;
  const steps = clamp((P.steps || 2) | 0, 1, 8);
  const iterN = clamp((P.iter || 5) | 0, 1, 20);
  const sleepV = (P.sleep && P.sleep[0]) || 0.06;
  const sleepT = (P.sleep && P.sleep[1]) || 0.5;
  const cell = opt.cell || CELL;
  const math = opt.math || null;
  const grid = F("PB_TILE_GHOST") ? null : (opt.grid || null);
  const scene = opt.scene || null;
  const slop = F("PB_REST_JITTER") ? 0 : SLOP;
  const baum = F("PB_REST_JITTER") ? 1.2 : (F("PB_NO_SEPARATE") ? 0 : BAUMGARTE);
  const g = (opt.g ? opt.g.slice() : P.g.slice());
  if (TOP && !opt.g) { g[0] = 0; g[1] = 0; g[2] = 0; }
  const waterY = opt.waterY != null ? opt.waterY : null;

  const bodies = [];
  const chars = [];
  const actors = [];
  const world = {
    P, top: TOP, bodies, chars, T: 0, acc: 0, frozen: 0,
    errors: (P.errors || []).slice(),
    info: { ms: 0, events: 0, steps: 0, contacts: 0, pairs: 0 },
    log: [],
    _fault: fault
  };
  const mathUsed = { n: 0 };
  world.mathCalls = 0;
  world.aabbOf = aabbOf;

  const matOf = (name) => P.mats[name] || P.mats[""] || { bounce: 0.2, grip: 0.6 };

  function inertiaFor(b, mass) {
    if (!mass) return 0;
    if (b.shape === "circle") return 0.5 * mass * b.r * b.r;
    if (b.shape === "stadium") {
      const h = (b.len || 0) + 2 * b.r, w = 2 * b.r;
      return mass * (w * w + h * h) / 12;
    }
    return mass * ((2 * b.hw) ** 2 + (2 * b.hh) ** 2) / 12;
  }

  function makeBody(init) {
    const type = init.type || (init.mass === 0 ? "static" : "dynamic");
    const mass = type === "dynamic" ? (init.mass != null ? init.mass : 1) : 0;
    const M = matOf(init.mat || "");
    const b = {
      id: init.id != null ? init.id : bodies.length,
      name: init.name || ("body#" + bodies.length),
      kind: init.kind || init.shape || "circle",
      shape: init.shape || "circle",
      type,
      x: init.x || 0, y: init.y || 0, angle: init.angle || 0,
      vx: init.vx || 0, vy: init.vy || 0, omega: init.omega || 0,
      px: init.x || 0, py: init.y || 0,
      r: init.r || 0, hw: init.hw || 0, hh: init.hh || 0, len: init.len || 0,
      mass, inv: type === "dynamic" && mass > 0 ? 1 / mass : 0,
      I: 0, invI: 0,
      rest: init.rest != null ? init.rest : M.bounce,
      grip: init.grip != null ? init.grip : M.grip,
      drag: init.drag != null ? init.drag : 0.02,
      mat: init.mat || "",
      layer: init.layer != null ? init.layer : 1,
      mask: init.mask != null ? init.mask : 0xffffffff,
      trigger: !!init.trigger,
      bullet: !!init.bullet,
      asleep: type !== "dynamic",
      still: 0,
      alive: true,
      entity: init.entity || null,
      isChar: !!init.isChar,
      cool: 0
    };
    if (type === "dynamic" && mass > 0) {
      b.I = inertiaFor(b, mass);
      b.invI = b.I > 0 ? 1 / b.I : 0;
    }
    if (init.oneWay || init.oneway) b.oneWay = true;
    if (F("PB_STATIC_PUSH") && type === "static") { b.inv = 1; b.invI = 1; }
    if (F("PB_KINEMATIC_PUSHED") && type === "kinematic") { b.inv = 1; b.invI = 1; }
    bodies.push(b);
    return b;
  }

  function fromSpec(s, x, y, extra) {
    const o = Object.assign({}, s, extra || {});
    let shape = "circle", r = s.r || 0, hw = 0, hh = 0, len = s.len || 0;
    if (s.kind === "ball" || s.kind === "circle") { shape = "circle"; r = s.r; }
    else if (s.kind === "box" || s.kind === "aabb") {
      shape = "aabb";
      const sz = s.s || [s.hw * 2, s.hh * 2, s.hw * 2];
      hw = sz[0] / 2; hh = sz[1] / 2;
    } else if (s.kind === "capsule" || s.kind === "stadium") {
      shape = "stadium"; r = s.r; len = s.len || 0;
    } else if (s.kind === "rope") {
      // v1: parse only, do not simulate
      world.errors.push(`rope "${s.name}" is not simulated in v1`);
      return null;
    } else if (s.kind === "char") {
      shape = (s.len > 0) ? "stadium" : "circle";
      r = s.r; len = s.len || 0;
    }
    const type = o.type || s.type || "dynamic";
    return makeBody({
      name: s.name, kind: s.kind, shape, x, y, r, hw, hh, len,
      mass: s.mass, drag: s.drag, mat: s.mat, type,
      layer: s.layer, mask: s.mask, trigger: s.trigger, bullet: s.bullet || o.bullet,
      angle: o.angle || 0, vx: o.vx || 0, vy: o.vy || 0, rest: o.rest, grip: o.grip,
      entity: o.entity, isChar: !!o.isChar, oneWay: s.oneway || o.oneWay
    });
  }

  world.add = (name, x, y, o = {}) => {
    const s = P.bodies[name];
    if (!s) { world.errors.push(`add: unknown body "${name}"`); return null; }
    return fromSpec(s, x, y, o);
  };

  world.createBody = (init) => makeBody(init);

  world.remove = (b) => {
    if (!b) return false;
    const body = typeof b === "object" ? b : bodies.find((x) => x.id === b || x.name === b);
    if (!body || !body.alive) return false;
    insertHash();
    const neigh = lastPartners.get(body) || new Set();
    gatherTouchingIsland(body, neigh);
    body.alive = false;
    body.asleep = true;
    body._deadWoke = true;
    if (neigh) for (const n of neigh) wakeBody(n);
    lastPartners.delete(body);
    const ci = chars.indexOf(body);
    if (ci >= 0) chars.splice(ci, 1);
    return true;
  };

  world.wake = (b) => {
    if (!b) return b;
    const body = typeof b === "object" ? b : bodies.find((x) => x.id === b || x.name === b);
    if (!body) return b;
    wakeIsland(body);
    return body;
  };

  world.char = (name, x, y, o = {}) => {
    const s = P.chars[name];
    if (!s) { world.errors.push(`char: unknown char "${name}"`); return null; }
    const b = fromSpec(Object.assign({}, s, { kind: "char" }), x, y == null ? (s.r + 0.01) : y, Object.assign({}, o, { isChar: true }));
    if (!b) return null;
    const stepH = F("PB_CHAR_STEP") ? 0 : (s.step != null ? s.step : (o.step != null ? o.step : 0.25));
    const C = b;
    C.want = [0, 0];
    C.grounded = !!TOP;
    C.air = 0;
    C.stun = 0;
    C.slide = false;
    C.wade = 0;
    C.fall = 0;
    C.face = 1;
    C.speed = s.speed; C.accel = s.accel; C.jumpSp = s.jump; C.slopeDeg = s.slope;
    C.stepH = stepH;
    C.slowMul = 1; C.slowT = 0;
    C.move = (dx, dy = 0) => { C.want = [dx, dy]; return C; };
    C.slow = (mul, secs) => { C.slowMul = +mul; C.slowT = +secs; return C; };
    C.jump = () => {
      if (!C.grounded) return false;
      C.vy = C.jumpSp;
      C.grounded = false; C.air = 0; C._gHold = 0;
      C._jumpLock = 8;
      emit({ k: "jump", what: name, v: C.jumpSp, p: [C.x, C.y], b: C });
      return true;
    };
    C.feet = () => [C.x, C.y - (C.r + (C.len || 0) * 0.5)];
    chars.push(C);
    return C;
  };

  function emit(e) {
    e.t = +world.T.toFixed(4);
    if (e.v != null) e.v = +e.v.toFixed(3);
    world.log.push(e);
    if (world.log.length > 600) world.log.splice(0, world.log.length - 400);
    world.info.events++;
    return e;
  }

  world.knock = (T0, dir, force) => {
    const B = T0 && T0.pts ? null : T0;
    if (!B) return null;
    const dlen = Math.hypot(dir[0] || 0, dir[1] || 0) || 1;
    const dx = (dir[0] || 0) / dlen, dy = (dir[1] || 0) / dlen;
    const m = B.mass || 1;
    const dv = force / Math.sqrt(m);
    B.vx += dx * dv; B.vy += dy * dv;
    B.asleep = false; B.still = 0;
    if (B.isChar) { B.stun = Math.max(B.stun || 0, 0.25 + 0.03 * force); B.grounded = false; }
    return emit({ k: "knock", what: B.name, v: force, p: [B.x, B.y], b: B, n: [dx, dy] });
  };

  world.blast = (c, r, force, o = {}) => {
    const out = [];
    for (const B of bodies) {
      if (!B.alive || B === (o && o.skip) || B.inv === 0) continue;
      const dx = B.x - c[0], dy = B.y - c[1], L = Math.hypot(dx, dy);
      if (L > r) continue;
      const k = force * Math.sqrt(Math.max(0, 1 - L / r));
      out.push(world.knock(B, [dx, Math.max(0.35, dy) + 0.25], k));
    }
    return out;
  };

  function canCollide(A, B) {
    if (!A.alive || !B.alive || A === B) return false;
    if (A.inv === 0 && B.inv === 0 && A.type !== "kinematic" && B.type !== "kinematic") {
      // static-static skip (kinematics may need vs static? no). kinematic-static no response needed unless trigger
      if (!A.trigger && !B.trigger) return false;
    }
    if (F("PB_LAYER_MASK")) return true;
    return ((A.layer & B.mask) !== 0) && ((B.layer & A.mask) !== 0);
  }

  const bins = new Map();
  const larges = [];
  const binPool = [];
  const _pairs = [];
  const _seen = new Set();
  // Only infinite planes (and truly huge spans) skip the grid. Arena walls
  // of a few hundred cells stay hashed, same as the Stage 1 C-PERF probe.
  const MAX_AREA = 1024;
  function insertHash() {
    for (const bin of bins.values()) { bin.length = 0; binPool.push(bin); }
    bins.clear();
    larges.length = 0;
    const shrink = F("PB_BROAD_MISS") ? 0.35 : 1;
    const nB = bodies.length;
    for (let i = 0; i < nB; i++) {
      const b = bodies[i];
      if (!b.alive) continue;
      if (b.shape === "plane") { larges.push(i); continue; }
      let hw, hh;
      const sh = b.shape;
      if (sh === "circle") { hw = hh = b.r * shrink; }
      else if (sh === "stadium") {
        const a = b.angle || 0;
        const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
        hw = (b.r + (b.len || 0) * 0.5 * s) * shrink;
        hh = (b.r + (b.len || 0) * 0.5 * c) * shrink;
      } else if (b.angle) {
        const a = b.angle;
        const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
        hw = (b.hw * c + b.hh * s) * shrink;
        hh = (b.hw * s + b.hh * c) * shrink;
      } else {
        hw = b.hw * shrink; hh = b.hh * shrink;
      }
      const x0 = Math.floor((b.x - hw) / cell), y0 = Math.floor((b.y - hh) / cell);
      const x1 = Math.floor((b.x + hw) / cell), y1 = Math.floor((b.y + hh) / cell);
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);
      if (area > MAX_AREA) { larges.push(i); continue; }
      for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1; y++) {
          const k = (x + 4096) * 8192 + (y + 4096);
          let bin = bins.get(k);
          if (!bin) {
            bin = binPool.pop() || [];
            bins.set(k, bin);
          }
          bin.push(i);
        }
      }
    }
  }

  function collectPairs() {
    const seen = _seen; seen.clear();
    const pairs = _pairs; pairs.length = 0;
    const add = (i, j) => {
      if (i > j) { const t = i; i = j; j = t; }
      const A = bodies[i], B = bodies[j];
      if (!A.alive || !B.alive || A === B) return;
      if (A.inv === 0 && B.inv === 0 && A.type !== "kinematic" && B.type !== "kinematic" && !A.trigger && !B.trigger) return;
      if (A.type === "dynamic" && A.asleep && B.type === "dynamic" && B.asleep && !A.trigger && !B.trigger) return;
      if (!F("PB_LAYER_MASK") && (((A.layer & B.mask) === 0) || ((B.layer & A.mask) === 0))) return;
      const key = i * 1000003 + j;
      if (seen.has(key)) return;
      seen.add(key);
      pairs.push(i, j);
    };
    if (F("PB_BROAD_FAR")) {
      for (let i = 0; i < bodies.length; i++) {
        for (let j = i + 1; j < bodies.length; j++) add(i, j);
      }
      return pairs;
    }
    const L = larges, nL = L.length;
    for (const bin of bins.values()) {
      const n = bin.length;
      for (let a = 0; a < n; a++) {
        const ia = bin[a];
        for (let b = a + 1; b < n; b++) add(ia, bin[b]);
        for (let k = 0; k < nL; k++) add(ia, L[k]);
      }
    }
    for (let a = 0; a < nL; a++) {
      for (let b = a + 1; b < nL; b++) add(L[a], L[b]);
    }
    return pairs;
  }

  world.pairs = () => {
    insertHash();
    const p = collectPairs();
    const out = [];
    for (let k = 0; k < p.length; k += 2) out.push([p[k], p[k + 1]]);
    return out;
  };
  world.aabbOf = aabbOf;
  world.chebyshevGap = chebyshevGap;

  function queryAabb(minx, miny, maxx, maxy, out) {
    out.length = 0;
    const x0 = Math.floor(minx / cell), y0 = Math.floor(miny / cell);
    const x1 = Math.floor(maxx / cell), y1 = Math.floor(maxy / cell);
    const seen = new Set();
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        const bin = bins.get((x + 4096) * 8192 + (y + 4096));
        if (!bin) continue;
        for (const i of bin) {
          if (seen.has(i)) continue;
          seen.add(i);
          const b = bodies[i];
          if (!b.alive) continue;
          const ab = aabbOf(b);
          if (ab[0] <= maxx && ab[2] >= minx && ab[1] <= maxy && ab[3] >= miny) out.push(i);
        }
      }
    }
    for (const i of larges) {
      if (seen.has(i)) continue;
      seen.add(i);
      const b = bodies[i];
      if (!b.alive) continue;
      if (b.shape === "plane") { out.push(i); continue; }
      const ab = aabbOf(b);
      if (ab[0] <= maxx && ab[2] >= minx && ab[1] <= maxy && ab[3] >= miny) out.push(i);
    }
    return out;
  }

  const _q = [];

  function raycastWorld(ox, oy, dx, dy, optsR) {
    const maxT = optsR && optsR.max != null ? optsR.max : 1e6;
    const mask = optsR && optsR.mask != null ? optsR.mask : 0xffffffff;
    const ignore = optsR && optsR.ignore;
    const skipTrig = !!(optsR && (optsR.skipTriggers || optsR.triggers === false));
    const L = Math.hypot(dx, dy);
    if (F("PB_RAY_MISS")) return { hit: false, t: maxT };
    if (!(optsR && optsR.hashed)) insertHash();
    let best = { hit: false, t: maxT };
    if (L < 1e-16) {
      // zero-length: overlap test at origin
      queryAabb(ox - 0.01, oy - 0.01, ox + 0.01, oy + 0.01, _q);
      for (const i of _q) {
        const B = bodies[i];
        if (ignore && (ignore === B || ignore === B.id || (Array.isArray(ignore) && ignore.includes(B)))) continue;
        if (!F("PB_LAYER_MASK") && (B.layer & mask) === 0) continue;
        if (skipTrig && B.trigger) continue;
        const h = raycastBody(ox, oy, 1, 0, B, 0, math);
        if (h.hit && h.t === 0) return { hit: true, t: 0, nx: h.nx, ny: h.ny, x: ox, y: oy, body: B };
      }
      return best;
    }
    const ux = dx / L, uy = dy / L;
    const x1 = ox + ux * maxT, y1 = oy + uy * maxT;
    const minx = Math.min(ox, x1), miny = Math.min(oy, y1);
    const maxx = Math.max(ox, x1), maxy = Math.max(oy, y1);
    queryAabb(minx, miny, maxx, maxy, _q);
    for (const i of _q) {
      const B = bodies[i];
      if (ignore && (ignore === B || ignore === B.id || (Array.isArray(ignore) && (ignore.includes(B) || ignore.includes(B.id))))) continue;
      if (!F("PB_LAYER_MASK") && (B.layer & mask) === 0) continue;
      if (skipTrig && B.trigger) continue;
      const h = raycastBody(ox, oy, ux, uy, B, maxT, math);
      if (h.hit && h.t < best.t) { best = h; best.body = B; }
    }
    return best;
  }

  world.raycast = (origin, dir, optsR) => {
    const ox = origin.x != null ? origin.x : origin[0];
    const oy = origin.y != null ? origin.y : origin[1];
    const dx = dir.x != null ? dir.x : dir[0];
    const dy = dir.y != null ? dir.y : dir[1];
    return raycastWorld(ox, oy, dx, dy, optsR || {});
  };

  function firstImpact(A, O, dx, dy) {
    const x0 = A.x, y0 = A.y;
    const hits = () => manifoldBody(A, O, math, null);
    const m0 = hits();
    if (m0) return { hit: true, t: 0, nx: m0.nx, ny: m0.ny };
    // Fast analytical TOI for the common circle cases (keeps C-PERF honest)
    if (A.shape === "circle" && O.shape === "circle") {
      const r = (A.r || 0) + (O.r || 0);
      const hit = raycastCircle2(x0, y0, dx, dy, O.x, O.y, r, 1);
      if (!hit.hit) return { hit: false, t: 1 };
      return { hit: true, t: hit.t, nx: hit.nx, ny: hit.ny };
    }
    if (A.shape === "circle" && O.shape === "aabb" && !O.angle) {
      const r = A.r || 0;
      const hit = raycastAabb2(x0, y0, dx, dy, O.x - O.hw - r, O.y - O.hh - r, O.x + O.hw + r, O.y + O.hh + r, 1);
      if (hit.hit) {
        A.x = x0 + dx * hit.t; A.y = y0 + dy * hit.t;
        const m = hits();
        A.x = x0; A.y = y0;
        if (m) return { hit: true, t: hit.t, nx: m.nx, ny: m.ny };
        // expanded-box corner ghost: fall through to general search
      } else {
        return { hit: false, t: 1 };
      }
    }
    if (A.shape === "aabb" && !A.angle && O.shape === "circle") {
      const r = O.r || 0;
      const hit = raycastAabb2(O.x, O.y, -dx, -dy, x0 - A.hw - r, y0 - A.hh - r, x0 + A.hw + r, y0 + A.hh + r, 1);
      if (hit.hit) {
        A.x = x0 + dx * hit.t; A.y = y0 + dy * hit.t;
        const m = hits();
        A.x = x0; A.y = y0;
        if (m) return { hit: true, t: hit.t, nx: m.nx, ny: m.ny };
      } else {
        return { hit: false, t: 1 };
      }
    }
    const disp = Math.hypot(dx, dy);
    const ext = Math.max(0.008, Math.min(minExtent(A), minExtent(O)) * 0.12);
    const n = Math.max(16, Math.min(160, Math.ceil(disp / ext)));
    let lo = 0, hi = 1, found = false;
    for (let i = 1; i <= n; i++) {
      const tt = i / n;
      A.x = x0 + dx * tt; A.y = y0 + dy * tt;
      if (hits()) { found = true; hi = tt; lo = (i - 1) / n; break; }
    }
    if (!found) { A.x = x0; A.y = y0; return { hit: false, t: 1 }; }
    for (let k = 0; k < 18; k++) {
      const mid = (lo + hi) * 0.5;
      A.x = x0 + dx * mid; A.y = y0 + dy * mid;
      if (hits()) hi = mid; else lo = mid;
    }
    A.x = x0 + dx * hi; A.y = y0 + dy * hi;
    const m = hits();
    A.x = x0; A.y = y0;
    return { hit: true, t: hi, nx: m ? m.nx : 0, ny: m ? m.ny : 1 };
  }

  function sweepBody(B, dx, dy, optsR) {
    if (F("PB_SWEEP_MISS")) return { hit: false, t: 1 };
    const ignore = (optsR && optsR.ignore) || B;
    const mask = optsR && optsR.mask != null ? optsR.mask : B.mask;
    const skipTrig = !!(optsR && (optsR.skipTriggers || optsR.triggers === false));
    const L = Math.hypot(dx, dy);
    if (!optsR || optsR.rehash !== false) insertHash();
    if (L < 1e-16) {
      const h = raycastWorld(B.x, B.y, 0, 0, { max: 0, mask, ignore, hashed: true, skipTriggers: skipTrig });
      return h.hit ? { hit: true, t: 0, nx: h.nx, ny: h.ny, body: h.body, x: B.x, y: B.y } : { hit: false, t: 1 };
    }
    const bb = aabbOf(B);
    const pad = 0.35;
    const minx = Math.min(bb[0], bb[0] + dx) - pad;
    const miny = Math.min(bb[1], bb[1] + dy) - pad;
    const maxx = Math.max(bb[2], bb[2] + dx) + pad;
    const maxy = Math.max(bb[3], bb[3] + dy) + pad;
    queryAabb(minx, miny, maxx, maxy, _q);
    let best = { hit: false, t: 1 };
    const triggersHit = [];
    for (const i of _q) {
      const O = bodies[i];
      if (O === B || !O.alive) continue;
      if (ignore && (ignore === O || ignore === O.id || (Array.isArray(ignore) && (ignore.includes(O) || ignore.includes(O.id))))) continue;
      if (!canCollide(B, O) && !F("PB_LAYER_MASK")) continue;
      if (!F("PB_LAYER_MASK") && (O.layer & mask) === 0) continue;
      if (skipTrig && O.trigger) continue;
      const h = firstImpact(B, O, dx, dy);
      if (h.hit) {
        if (O.trigger) { triggersHit.push({ O, t: h.t, nx: h.nx, ny: h.ny }); continue; }
        if (h.t < best.t) best = { hit: true, t: h.t, nx: h.nx, ny: h.ny, body: O, x: B.x + dx * h.t, y: B.y + dy * h.t };
      }
    }
    if (optsR) optsR._triggers = triggersHit;
    return best;
  }

  world.sweep = (B, dx, dy, optsR) => sweepBody(B, dx, dy, optsR || {});

  function addTileContacts(b, contacts) {
    if (!grid || b.inv === 0 && !b.trigger) return;
    const cellSize = grid.cell || 1;
    const ox = grid.originX || 0, oy = grid.originY || 0;
    const toWorld = grid.cellToWorld
      ? (cx, cy) => {
        const p = grid.cellToWorld(cx, cy);
        if (TOP || (grid.plane === "xz")) return { x: p.x, y: p.z != null ? p.z : p.y, cx, cy };
        return { x: p.x, y: p.y != null ? p.y : p.z, cx, cy };
      }
      : (cx, cy) => ({ x: ox + (cx + 0.5) * cellSize, y: oy + (cy + 0.5) * cellSize, cx, cy });
    const blocked = grid.isBlocked || ((cx, cy) => false);
    const ab = aabbOf(b);
    const cx0 = Math.floor((ab[0] - ox) / cellSize) - 1;
    const cy0 = Math.floor((ab[1] - oy) / cellSize) - 1;
    const cx1 = Math.floor((ab[2] - ox) / cellSize) + 1;
    const cy1 = Math.floor((ab[3] - oy) / cellSize) + 1;
    const hw = cellSize * 0.5, hh = cellSize * 0.5;
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        if (!blocked(cx, cy)) continue;
        const w = toWorld(cx, cy);
        // skip internal faces later via neighbor test in manifold
        const tile = { x: w.x, y: w.y, hw, hh, shape: "aabb", angle: 0, r: 0, inv: 0, type: "static", rest: 0.2, grip: 0.8, trigger: false, asleep: true, alive: true, id: -1, name: "tile", layer: 1, mask: 0xffffffff, vx: 0, vy: 0, omega: 0, isTile: true, cx, cy };
        let skip = false;
        // internal face filter happens after manifold
        const m = manifoldBody(b, tile, math, fault);
        if (!m) continue;
        const nx = m.nx, ny = m.ny;
        if (Math.abs(nx) > Math.abs(ny)) {
          const nb = blocked(cx + (nx > 0 ? -1 : 1), cy); // neighbor on the face we're hitting from b toward tile? normal A->B is b->tile
          // normal from b to tile. Face of tile that was hit is the one opposite to n? n points toward tile center roughly.
          const ncx = cx + (nx > 0 ? -1 : 1);
          if (blocked(ncx, cy)) skip = true;
        } else {
          const ncy = cy + (ny > 0 ? -1 : 1);
          if (blocked(cx, ncy)) skip = true;
        }
        if (skip) continue;
        contacts.push(b, tile, m);
      }
    }
  }

  const prevContacts = new Set();
  let currKeys = new Set();
  const tickKeys = new Set();
  const sweptTriggerKeys = new Set();
  const contactEvents = [];
  let lastPartners = new Map(); // body -> Set of partner bodies (for wake on lost support)
  const partnerMaps = [lastPartners, new Map()];
  let partnerTurn = 0;
  const partnerSetPool = [];
  const touchDyn = [];

  function keyOf(A, B) {
    const ai = A.id, bi = B.id >= 0 ? B.id : ("t:" + B.cx + "," + B.cy);
    return ai < bi || typeof bi === "string" ? ai + ":" + bi : bi + ":" + ai;
  }

  const _qWake = [];
  const NEAR_TOUCH = 0.012;

  // B-R6-1: settled crates rest at exactly zero overlap, so manifold/contacts
  // miss them. Near-touching partners still count for wake / support.
  function nearTouch(A, B, pad) {
    if (!A || !B || A === B) return false;
    const p = pad == null ? NEAR_TOUCH : pad;
    if (A.shape === "plane" || B.shape === "plane") {
      const box = A.shape === "plane" ? B : A, pl = A.shape === "plane" ? A : B;
      const r = box.hh || box.r || 0;
      return (r - (box.y - pl.y)) >= -p;
    }
    if (A.shape === "circle" && B.shape === "circle") {
      return Math.hypot(B.x - A.x, B.y - A.y) <= (A.r || 0) + (B.r || 0) + p;
    }
    if (A.shape === "aabb" && B.shape === "aabb" && !A.angle && !B.angle) {
      const ox = (A.hw || 0) + (B.hw || 0) - Math.abs(B.x - A.x);
      const oy = (A.hh || 0) + (B.hh || 0) - Math.abs(B.y - A.y);
      return ox >= -p && oy >= -p;
    }
    const a = aabbOf(A), b = aabbOf(B);
    return a[0] <= b[2] + p && a[2] >= b[0] - p && a[1] <= b[3] + p && a[3] >= b[1] - p;
  }

  function gatherTouchingIsland(seed, out) {
    // S1: BFS through overlapping (and recorded) dynamic neighbors so a
    // support yanked out from under a sleeping island wakes the lot.
    const pad = 0.06;
    const seen = new Set();
    const q = [seed];
    seen.add(seed);
    while (q.length) {
      const s = q.pop();
      const ab = aabbOf(s);
      queryAabb(ab[0] - pad, ab[1] - pad, ab[2] + pad, ab[3] + pad, _qWake);
      for (const i of _qWake) {
        const n = bodies[i];
        if (!n || n === seed || seen.has(n)) continue;
        if (n.type !== "dynamic" || !n.alive) continue;
        seen.add(n);
        out.add(n);
        q.push(n);
      }
      const partners = lastPartners.get(s);
      if (!partners) continue;
      for (const n of partners) {
        if (!n || n === seed || seen.has(n) || !n.alive || n.type !== "dynamic") continue;
        seen.add(n);
        out.add(n);
        q.push(n);
      }
    }
    return out;
  }

  function wakeBody(b) {
    if (!b || !b.alive || b.type !== "dynamic") return;
    // N18: only reset sleepers; touching awake neighbours must not clear each other's still
    if (!b.asleep) return;
    b.asleep = false;
    b.still = 0;
    b._sx = b.x; b._sy = b.y;
  }

  function wakeIsland(seed) {
    // N19: wake the overlapping island at the current pose and, if the body
    // was teleported, at the last solver pose (px, py).
    if (!seed) return;
    insertHash();
    const neigh = new Set();
    gatherTouchingIsland(seed, neigh);
    if (seed.px != null && Math.hypot(seed.x - seed.px, seed.y - (seed.py || 0)) > 0.05) {
      const ox = seed.x, oy = seed.y;
      seed.x = seed.px; seed.y = seed.py;
      insertHash();
      gatherTouchingIsland(seed, neigh);
      seed.x = ox; seed.y = oy;
    }
    wakeBody(seed);
    for (const n of neigh) wakeBody(n);
  }

  function partnersOf(b) {
    let s = lastPartners.get(b);
    if (!s) { s = new Set(); lastPartners.set(b, s); }
    return s;
  }

  function wakeFromContacts(contacts) {
    touchDyn.length = 0;
    for (let c = 0; c < contacts.length; c += 3) {
      const A = contacts[c], B = contacts[c + 1];
      if (A.type === "dynamic" && B.type === "dynamic" && A.alive && B.alive) touchDyn.push(A, B);
    }
    let anySleep = false;
    for (let i = 0, n = bodies.length; i < n; i++) {
      const b = bodies[i];
      if (b.alive && b.type === "dynamic" && b.asleep) { anySleep = true; break; }
    }
    // N14: jittery neighbors that are themselves settling must not yank a sleeper awake
    const moving = (x) => (x.type === "kinematic" && (x.vx || x.vy || x.omega))
      || (x.type === "dynamic" && !x.asleep && (x.still || 0) <= 0);
    // always wake a sleeper that is touching a moving partner
    for (let c = 0; c < contacts.length; c += 3) {
      const A = contacts[c], B = contacts[c + 1];
      if (moving(A)) wakeBody(B);
      if (moving(B)) wakeBody(A);
    }
    if (!anySleep) {
      for (const s of lastPartners.values()) { s.clear(); partnerSetPool.push(s); }
      lastPartners.clear();
      return;
    }
    // reuse maps / sets (SplazeMath: wake alloc was ~9% of tick time)
    const now = partnerMaps[partnerTurn ^ 1];
    for (const s of now.values()) { s.clear(); partnerSetPool.push(s); }
    now.clear();
    const takeSet = () => partnerSetPool.pop() || new Set();
    const add = (a, b) => {
      let s = now.get(a);
      if (!s) { s = takeSet(); now.set(a, s); }
      s.add(b);
    };
    for (let c = 0; c < contacts.length; c += 3) {
      const A = contacts[c], B = contacts[c + 1];
      if (A.type === "dynamic" && A.asleep) add(A, B);
      if (B.type === "dynamic" && B.asleep) add(B, A);
    }
    // B-R6-1: settled crates rest at zero overlap, so they never appear in
    // contacts. Still record near-touching partners as support links.
    for (let i = 0, n = bodies.length; i < n; i++) {
      const b = bodies[i];
      if (!b.alive || b.type !== "dynamic" || !b.asleep) continue;
      if (!(b.shape === "aabb" && !b.angle) && b.shape !== "plane") continue;
      const ab = aabbOf(b);
      const p = NEAR_TOUCH;
      queryAabb(ab[0] - p, ab[1] - p, ab[2] + p, ab[3] + p, _qWake);
      for (const j of _qWake) {
        const o = bodies[j];
        if (!o || o === b || !o.alive) continue;
        // Only unrotated crate / floor pairs need a proximity link
        // (B-R6-1). Mixed circle piles were kept awake by loose AABB
        // near-touch links (S-R6 heap movers).
        const crate = (b.shape === "aabb" && !b.angle && o.shape === "aabb" && !o.angle)
          || b.shape === "plane" || o.shape === "plane";
        if (!crate) continue;
        // New links are vertical supports only. Side-by-side links cascade
        // in a jammed pit (S-R7-1). Stacked: ox > oy.
        if (b.shape !== "plane" && o.shape !== "plane") {
          const ox = (b.hw || 0) + (o.hw || 0) - Math.abs(o.x - b.x);
          const oy = (b.hh || 0) + (o.hh || 0) - Math.abs(o.y - b.y);
          if (ox <= oy) continue;
        }
        if (nearTouch(b, o, p)) add(b, o);
      }
    }
    // collectPairs skips sleeper-vs-sleeper, so keep those links from last tick
    for (const [b, prev] of lastPartners) {
      if (!b.alive || !b.asleep) continue;
      for (const p of prev) {
        if (!p || !p.alive) continue;
        // Keep a known support while it is still near-touching (needed so a
        // bottom crate sliding out stays linked until it leaves the band).
        if ((p.type === "dynamic" && p.asleep) || nearTouch(b, p, NEAR_TOUCH)) add(b, p);
      }
    }
    // lost support: a static/kinematic support vanished, a partner was removed,
    // or a previous dynamic partner is truly moving away. Contact flicker
    // between sleepers (or empty-cur for one substep while island-mates
    // are still asleep) must not wake the stack.
    for (const [b, prev] of lastPartners) {
      if (!b.alive || b.type !== "dynamic" || !b.asleep) continue;
      const cur = now.get(b);
      for (const p of prev) {
        if (!p.alive) { wakeBody(b); break; }
        if (cur && cur.has(p)) continue;
        if (p.type === "static" || p.type === "kinematic") { wakeBody(b); break; }
        // B-R6-1: a support that has left the near-touch band must wake the
        // sleeper even if it already carries a little still (one substep at
        // speed can leave still = h, which used to skip this check).
        if (p.type === "dynamic" && !p.asleep) {
          const crate = b.shape === "aabb" && !b.angle && p.shape === "aabb" && !p.angle;
          if (crate ? !nearTouch(b, p, NEAR_TOUCH) : (p.still || 0) <= 0) { wakeBody(b); break; }
        }
      }
    }
    partnerTurn ^= 1;
    lastPartners = now;
  }

  function solve(pairs) {
    const contacts = [];
    for (let k = 0; k < pairs.length; k += 2) {
      const A = bodies[pairs[k]], B = bodies[pairs[k + 1]];
      const m = manifoldBody(A, B, math, fault, mathUsed);
      if (!m) continue;
      contacts.push(A, B, m);
    }
    world.mathCalls = mathUsed.n;
    // tiles
    if (grid && !F("PB_TILE_GHOST")) {
      for (const b of bodies) {
        if (!b.alive || (b.inv === 0 && b.type === "static" && !b.isChar)) continue;
        addTileContacts(b, contacts);
      }
    }
    for (let c = 0; c < contacts.length; c += 3) {
      tickKeys.add(keyOf(contacts[c], contacts[c + 1]));
    }
    currKeys = tickKeys;
    wakeFromContacts(contacts);

    const doResolve = (A, B) => {
      if (F("PB_TRIGGER_RESOLVE")) return true;
      if (A.trigger || B.trigger) return false;
      return true;
    };

    const nIt = iterN;
    for (let it = 0; it < nIt; it++) {
      for (let c = 0; c < contacts.length; c += 3) {
        const A = contacts[c], B = contacts[c + 1], m = contacts[c + 2];
        if (!doResolve(A, B)) continue;
        let invA = A.inv, invB = B.inv;
        if (!F("PB_STATIC_PUSH") && A.type === "static") invA = 0;
        if (!F("PB_KINEMATIC_PUSHED") && A.type === "kinematic") invA = 0;
        if (!F("PB_STATIC_PUSH") && B.type === "static") invB = 0;
        if (!F("PB_KINEMATIC_PUSHED") && B.type === "kinematic") invB = 0;
        const sum = invA + invB;
        if (sum <= 0) continue;
        const rvx = B.vx - A.vx, rvy = B.vy - A.vy;
        const vn = rvx * m.nx + rvy * m.ny;
        let e = 0.5 * (A.rest + B.rest);
        if (F("PB_RESTITUTION_ZERO")) e = 0;
        if (vn >= -1) e = 0; // rest: no bounce on slow approach
        const jn = (-(1 + e) * vn) / sum;
        const j = vn < 0 ? jn : 0;
        A.vx -= j * m.nx * invA;
        A.vy -= j * m.ny * invA;
        B.vx += j * m.nx * invB;
        B.vy += j * m.ny * invB;
        // friction
        const rvx2 = B.vx - A.vx, rvy2 = B.vy - A.vy;
        const vdot = rvx2 * m.nx + rvy2 * m.ny;
        const vtx = rvx2 - vdot * m.nx, vty = rvy2 - vdot * m.ny;
        const vt = Math.hypot(vtx, vty);
        if (vt > 1e-8) {
          let mu = Math.sqrt(Math.max(0, A.grip) * Math.max(0, B.grip));
          // S2: wall friction on the character must not eat a jump.
          // Only true walls (|ny| < 0.5), not 45–50° slides.
          if ((A.isChar || B.isChar) && Math.abs(m.ny) < 0.5) mu = 0;
          let jt = -vt / sum;
          const maxF = mu * Math.abs(j);
          if (jt < -maxF) jt = -maxF; else if (jt > maxF) jt = maxF;
          const tx = vtx / vt, ty = vty / vt;
          A.vx -= jt * tx * invA; A.vy -= jt * ty * invA;
          B.vx += jt * tx * invB; B.vy += jt * ty * invB;
        }
        if (!F("PB_NO_SEPARATE") && baum > 0) {
          // B-R5-2: use the current overlap each iteration, not the stale
          // contact pen from the start of the solve (iter=10 used to pass through).
          const live = manifoldBody(A, B, math, fault, mathUsed);
          if (live) {
            m.pen = live.pen; m.nx = live.nx; m.ny = live.ny;
            if (live.px != null) m.px = live.px;
            if (live.py != null) m.py = live.py;
          }
          const pen = live ? live.pen : 0;
          const nx = live ? live.nx : m.nx, ny = live ? live.ny : m.ny;
          // Dyn-dyn uses no slop so a 10-high column does not accumulate
          // 10*SLOP of sink (B-R5-2; bar is 0.02 at the top). Stronger
          // position gain with a fresh pen still separates a 0.5 overlap
          // in 4 iterations (the stale-pen trick is gone).
          const slopUse = (A.type === "dynamic" && B.type === "dynamic") ? 0 : slop; // main-iter dyn slop
          const pBaum = Math.max(baum, 0.8);
          const corr = Math.max(pen - slopUse, 0) * pBaum / sum;
          A.x -= nx * corr * invA; A.y -= ny * corr * invA;
          B.x += nx * corr * invB; B.y += ny * corr * invB;
        }
        // only a real impact (or a truly-moving partner) wakes; residual stack jitter is ~0.4
        if (invA && A.asleep && Math.abs(vn) > 0.3 && ((B.still || 0) <= 0 || Math.abs(vn) > 1.0)) { A.asleep = false; A.still = 0; }
        if (invB && B.asleep && Math.abs(vn) > 0.3 && ((A.still || 0) <= 0 || Math.abs(vn) > 1.0)) { B.asleep = false; B.still = 0; }
        // impact event once
        if (it === 0 && vn < -1.2 && A.cool <= 0 && B.cool <= 0) {
          A.cool = B.cool = 0.12;
          emit({ k: "hit", what: A.name, v: -vn, p: [m.px || A.x, m.py || A.y], b: A, o: B, mat: A.mat, mat2: B.mat, n: [m.nx, m.ny] });
        }
      }
    }
    // B-R5-2: extra cheap position-only iterations on crate-crate and
    // crate-floor contacts so a tall column's support reaches the top.
    // Skipping other pairs keeps the 2000-body C-PERF bar intact.
    if (!F("PB_NO_SEPARATE") && baum > 0) {
      // S-R7-1: 48 iters + early-out + closing-vn damp. 24 was enough for
      // the 0.02 sink bar; the hard 10-wide and 30-wide bins need the extra
      // packing. C-PERF has no dynamic aabbs, so this loop does not run there.
      const nPos = 48;
      for (let it = 0; it < nPos; it++) {
        let moved = false;
        for (let c = 0; c < contacts.length; c += 3) {
          const A = contacts[c], B = contacts[c + 1], m = contacts[c + 2];
          if (!doResolve(A, B)) continue;
          const aAabb = A.shape === "aabb" && !A.angle;
          const bAabb = B.shape === "aabb" && !B.angle;
          const aPl = A.shape === "plane", bPl = B.shape === "plane";
          const crateStack = aAabb && bAabb && A.type === "dynamic" && B.type === "dynamic";
          const crateFloor = (aAabb && bPl) || (bAabb && aPl);
          if (!crateStack && !crateFloor) continue;
          let invA = A.inv, invB = B.inv;
          if (!F("PB_STATIC_PUSH") && A.type === "static") invA = 0;
          if (!F("PB_KINEMATIC_PUSHED") && A.type === "kinematic") invA = 0;
          if (!F("PB_STATIC_PUSH") && B.type === "static") invB = 0;
          if (!F("PB_KINEMATIC_PUSHED") && B.type === "kinematic") invB = 0;
          const sum = invA + invB;
          if (sum <= 0) continue;
          let nx, ny, pen;
          if (crateFloor) {
            const box = aPl ? B : A, pl = aPl ? A : B;
            pen = box.hh - (box.y - pl.y);
            if (pen <= 0) continue;
            nx = 0; ny = aPl ? 1 : -1;
          } else {
            const dx = B.x - A.x, dy = B.y - A.y;
            const ox = A.hw + B.hw - Math.abs(dx);
            const oy = A.hh + B.hh - Math.abs(dy);
            if (ox <= 0 || oy <= 0) continue;
            if (ox < oy) { pen = ox; nx = dx < 0 ? -1 : 1; ny = 0; }
            else { pen = oy; nx = 0; ny = dy < 0 ? -1 : 1; }
          }
          m.pen = pen; m.nx = nx; m.ny = ny;
          const slopUse = (A.type === "dynamic" && B.type === "dynamic") ? 0 : slop;
          const corr = Math.max(pen - slopUse, 0) * Math.max(baum, 0.8) / sum;
          if (corr <= 0) continue;
          A.x -= nx * corr * invA; A.y -= ny * corr * invA;
          B.x += nx * corr * invB; B.y += ny * corr * invB;
          // S-R6-1: position passes must also cancel leftover closing speed
          // (gravity is integrated before the solve; otherwise bins shimmer).
          const rvn = (B.vx - A.vx) * nx + (B.vy - A.vy) * ny;
          if (rvn < 0) {
            A.vx += nx * rvn * invA / sum; A.vy += ny * rvn * invA / sum;
            B.vx -= nx * rvn * invB / sum; B.vy -= ny * rvn * invB / sum;
          }
          moved = true;
        }
        if (!moved) break;
      }
      // S-R6-4: if a static contact carried a dynamic body past the static
      // centre this substep, project it back onto the incoming side.
      for (let c = 0; c < contacts.length; c += 3) {
        const A = contacts[c], B = contacts[c + 1];
        if (A.trigger || B.trigger) continue;
        const fix = (dyn, st) => {
          if (!dyn || !st || dyn.type !== "dynamic" || st.type === "dynamic") return;
          if (dyn._tx == null) return;
          const ox = dyn._tx - st.x, oy = dyn._ty - st.y;
          const o2 = ox * ox + oy * oy;
          if (o2 <= 1e-8) return;
          const side = (dyn.x - st.x) * ox + (dyn.y - st.y) * oy;
          const eps = 1e-9 * o2;
          if (side >= eps) return;
          const k = (eps - side) / o2;
          dyn.x += ox * k;
          dyn.y += oy * k;
        };
        fix(A, B); fix(B, A);
      }
    }
    // store grounded info on chars from contacts
    for (const C of chars) {
      if (!C.alive) continue;
      C._gnx = 0; C._gny = 0; C._gpen = 0; C._side = null; C._step = null;
    }
    for (let c = 0; c < contacts.length; c += 3) {
      const A = contacts[c], B = contacts[c + 1], m = contacts[c + 2];
      const apply = (C, nx, ny, other) => {
        if (!C.isChar) return;
        // (nx,ny) is the support normal pointing into C (from the other body)
        // N15: a tall-ledge corner (ny ~0.15, large nx) is a wall, not a floor or slide
        if (ny > C._gny && ny >= 0.5) { C._gny = ny; C._gnx = nx; C._gpen = m.pen; }
        if (Math.abs(nx) > 0.4 && ny < 0.85) C._side = { nx, ny, other, pen: m.pen };
        if (other && other.type === "static" && (other.hh || other.isTile) && !other.angle && ny < 0.5) {
          // R1: never treat a walkable / rotated support as a step (y+hh is not the real top of a ramp)
          const top = other.y + (other.hh || 0);
          const rad = C.r + (C.len || 0) * 0.5;
          const feetNow = C.y - rad;
          const feetRef = Math.min(feetNow, (C._gY != null ? C._gY : C.y) - rad);
          const rise = top - feetRef;
          if (rise > 0.02 && rise <= (C.stepH || 0) + 1e-6) C._step = { other, top, rise };
        }
      };
      // m.n is A -> B, so support into A is -n, into B is +n
      apply(A, -m.nx, -m.ny, B);
      apply(B, m.nx, m.ny, A);
    }
    world.info.contacts = contacts.length / 3;
    // v1 does not brake touching bodies by absolute speed (B1). Stacks rest via slop, Baumgarte and sleep.
    return contacts;
  }

  function integrate(h) {
    for (const b of bodies) {
      if (!b.alive) continue;
      b.px = b.x; b.py = b.y;
      if (b.type === "static") continue;
      if (b.type === "dynamic" && b.asleep && !F("PB_REST_JITTER")) continue;
      if (b.type === "dynamic") {
        b.vy += g[1] * h;
        b.vx += (g[0] || 0) * h;
        if (b.isChar) {
          const C = b;
          const ctl = C.stun > 0 ? 0.1 : C.grounded ? 1 : 0.35;
          const slowK = (C.slowT > 0) ? C.slowMul : 1;
          const wade = C.wade || 0;
          const sp = C.speed * (1 - 0.55 * wade) * slowK;
          let wx = C.want[0] * sp, wy = TOP ? C.want[1] * sp : 0;
          if (C.slide && !F("PB_CHAR_STEEP") && !TOP) {
            const n = [C._gnx || 0, C._gny || 1];
            const want3 = [wx, 0];
            const dn = want3[0] * n[0];
            if (dn < 0) wx -= dn * n[0];
          }
          if (C.want[0] || C.want[1] || C.grounded || TOP) {
            b.vx += (wx - b.vx) * C.accel * ctl * h;
            if (TOP) b.vy += (wy - b.vy) * C.accel * ctl * h;
          }
        }
        const k = 1 - b.drag * h;
        b.vx *= k; b.vy *= k; b.omega *= k;
        let sp = Math.hypot(b.vx, b.vy);
        if (sp > VMAX) { b.vx *= VMAX / sp; b.vy *= VMAX / sp; sp = VMAX; }
        if (waterY != null && P.water) {
          const sub2 = clamp((waterY - (b.y - (b.r || b.hh || 0))) / (2 * (b.r || b.hh || 1)), 0, 1);
          if (sub2 > 0) {
            b.vy += -g[1] * P.water.lift * sub2 * h;
            b.vx *= 1 - P.water.drag * sub2 * h;
            b.vy *= 1 - P.water.drag * 3 * sub2 * h;
            if (b.isChar) b.wade = sub2;
          } else if (b.isChar) b.wade = 0;
        }
      }
      if (F("PB_DET_DRIFT") && b.type === "dynamic") {
        b.vx += (Math.random() - 0.5) * 1e-3;
        b.vy += (Math.random() - 0.5) * 1e-3;
      }
      b.x += b.vx * h;
      b.y += b.vy * h;
      b.angle += b.omega * h;
    }
  }

  function clipTunnels(h) {
    if (F("PB_TUNNEL")) return;
    let need = false;
    for (const b of bodies) {
      if (!b.alive || b.type !== "dynamic") continue;
      const dx = b.x - b.px, dy = b.y - b.py;
      const disp2 = dx * dx + dy * dy;
      if (disp2 < 1e-18) continue;
      const ext = minExtent(b);
      if (!b.bullet && disp2 <= (0.5 * ext) * (0.5 * ext)) continue;
      need = true; break;
    }
    if (!need) return;
    insertHash();
    for (const b of bodies) {
      if (!b.alive || b.type !== "dynamic") continue;
      const dx = b.x - b.px, dy = b.y - b.py;
      const disp2 = dx * dx + dy * dy;
      if (disp2 < 1e-18) continue;
      const ext = minExtent(b);
      if (!b.bullet && disp2 <= (0.5 * ext) * (0.5 * ext)) continue;
      const savedX = b.x, savedY = b.y;
      b.x = b.px; b.y = b.py;
      const sopts = { ignore: b, rehash: false };
      const sw = sweepBody(b, dx, dy, sopts);
      if (sopts._triggers) {
        for (const tr of sopts._triggers) {
          const k = keyOf(b, tr.O);
          // only CCD-through (not still overlapping at tick end) should go
          // through the swept begin+end path; do not also put it in tickKeys.
          sweptTriggerKeys.add(k);
        }
      }
      if (sw.hit && sw.t < 1 && !(sw.body && sw.body.trigger)) {
        let nx = sw.nx || 0, ny = sw.ny || 0;
        const nL = Math.hypot(nx, ny) || 1;
        nx /= nL; ny /= nL;
        // manifold normals are A→other; CCD needs the outward support (against the motion)
          if (nx * dx + ny * dy > 0) { nx = -nx; ny = -ny; }
        const approach = -(dx * nx + dy * ny);
        const tt = Math.max(0, Math.min(1, sw.t));
        // S4: keep the full tangent move; only clip leftover inward normal.
        // A bullet sliding on the floor must not get its x travel parked.
        let cx, cy;
        if (approach > 1e-8 && tt > 1e-8) {
          const leftover = approach * (1 - Math.max(0, tt - 1e-3));
          cx = savedX + nx * leftover;
          cy = savedY + ny * leftover;
        } else {
          // already on the face or sliding along it: don't park (R2/S4)
          cx = savedX; cy = savedY;
        }
        const vn = b.vx * nx + b.vy * ny;
        if (vn < 0) {
            let e = sw.body ? 0.5 * (b.rest + (sw.body.rest || 0)) : (b.rest || 0);
          if (F("PB_RESTITUTION_ZERO")) e = 0;
          if (vn >= -1) e = 0;
          b.vx -= nx * vn * (1 + e);
          b.vy -= ny * vn * (1 + e);
        }
        // T3: re-sweep the leftover, ignoring the first face, so a floor
        // slide (often t≈0 on the floor, normal may point inward) still
        // sees a thin wall ahead. Do not lift at t≈0 — a wrong-way normal
        // would move into the floor. t≈0 on the second hit keeps the
        // tangent (S4 / bullets).
        const hx = tt > 1e-8 ? (b.px + dx * Math.max(0, tt - 1e-3) + nx * 1e-3) : b.px;
        const hy = tt > 1e-8 ? (b.py + dy * Math.max(0, tt - 1e-3) + ny * 1e-3) : b.py;
        const remX = cx - hx, remY = cy - hy;
        if (remX * remX + remY * remY > 1e-16) {
          b.x = hx; b.y = hy;
          const sopts2 = { ignore: sw.body ? [b, sw.body] : b, rehash: false };
          const sw2 = sweepBody(b, remX, remY, sopts2);
          if (sopts2._triggers) {
            for (const tr of sopts2._triggers) sweptTriggerKeys.add(keyOf(b, tr.O));
          }
          if (sw2.hit && sw2.t < 1 && !(sw2.body && sw2.body.trigger)) {
            let n2x = sw2.nx || 0, n2y = sw2.ny || 0;
            const n2L = Math.hypot(n2x, n2y) || 1;
            n2x /= n2L; n2y /= n2L;
            if (n2x * remX + n2y * remY > 0) { n2x = -n2x; n2y = -n2y; }
            const ap2 = -(remX * n2x + remY * n2y);
            const t2 = Math.max(0, Math.min(1, sw2.t));
            if (ap2 > 1e-8 && t2 > 1e-8) {
              const left2 = ap2 * (1 - Math.max(0, t2 - 1e-3));
              b.x = hx + remX + n2x * left2;
              b.y = hy + remY + n2y * left2;
            } else {
              b.x = cx; b.y = cy;
            }
            const vn2 = b.vx * n2x + b.vy * n2y;
            if (vn2 < 0) {
              let e2 = sw2.body ? 0.5 * (b.rest + (sw2.body.rest || 0)) : (b.rest || 0);
              if (F("PB_RESTITUTION_ZERO")) e2 = 0;
              if (vn2 >= -1) e2 = 0;
              b.vx -= n2x * vn2 * (1 + e2);
              b.vy -= n2y * vn2 * (1 + e2);
            }
          } else {
            b.x = cx; b.y = cy;
          }
        } else {
          b.x = cx; b.y = cy;
        }
      } else {
        b.x = savedX; b.y = savedY;
      }
    }
  }

  function sleepCheck(h) {
    if (F("PB_REST_JITTER")) {
      for (const b of bodies) if (b.type === "dynamic") { b.asleep = false; b.still = 0; }
      return;
    }
    for (const b of bodies) {
      if (b.type !== "dynamic" || !b.alive || b.isChar) continue;
      const sp = Math.hypot(b.vx, b.vy) + Math.abs(b.omega || 0);
      // S3: a manual wake (asleep=false) or world.wake must not re-sleep
      // from leftover still on the same tick.
      if (!b.asleep && b.still > sleepT) { b.still = 0; b._sx = b.x; b._sy = b.y; }
      // N14: residual jitter with no real travel still counts as settled (not B1's speed brake)
      if (b._sx == null || b.still <= 0) { b._sx = b.x; b._sy = b.y; }
      const drift = Math.hypot(b.x - b._sx, b.y - b._sy);
      // settled: truly slow, or jittery with a travel *rate* well below real motion.
      // 0.08–0.12 u/s drifts exceed allowed = max(0.012, 0.03*still) before sleepT;
      // stack residual (~0.001 u/s net) stays under it. Ice at 0.7 and 45° slides reset.
      const allowed = Math.max(0.012, 0.03 * Math.max(b.still, h));
      if (sp < sleepV || drift <= allowed) {
        b.still += h;
      } else {
        b.still = 0;
        b.asleep = false;
        b._sx = b.x; b._sy = b.y;
      }
      if (b.still > sleepT) { b.asleep = true; b.vx = 0; b.vy = 0; b.omega = 0; }
    }
    // N14: put a whole contacting island to sleep together so one zeroed
    // body does not immediately shock its neighbors awake.
    if (touchDyn.length) {
      const idx = new Map();
      const dyns = [];
      for (let i = 0, n = bodies.length; i < n; i++) {
        const b = bodies[i];
        if (b.type === "dynamic" && b.alive && !b.isChar) { idx.set(b, dyns.length); dyns.push(b); }
      }
      const par = dyns.map((_, i) => i);
      const find = (i) => (par[i] === i ? i : (par[i] = find(par[i])));
      for (let i = 0; i < touchDyn.length; i += 2) {
        const ia = idx.get(touchDyn[i]), ib = idx.get(touchDyn[i + 1]);
        if (ia != null && ib != null) {
          const ra = find(ia), rb = find(ib);
          if (ra !== rb) par[rb] = ra;
        }
      }
      const groups = new Map();
      for (let i = 0; i < dyns.length; i++) {
        const r = find(i);
        let g = groups.get(r);
        if (!g) { g = []; groups.set(r, g); }
        g.push(dyns[i]);
      }
      for (const g of groups.values()) {
        if (g.length < 2) continue;
        let ready = 0;
        for (const b of g) if (b.asleep || b.still > sleepT * 0.8) ready++;
        if (ready === g.length) {
          for (const b of g) { b.asleep = true; b.vx = 0; b.vy = 0; b.omega = 0; }
        }
      }
    }
  }

  function charPost(h) {
    for (const C of chars) {
      if (!C.alive) continue;
      C.slowT = Math.max(0, (C.slowT || 0) - STEP);
      C.stun = Math.max(0, (C.stun || 0) - h);
      const slopeCos = Math.cos((C.slopeDeg || 38) * Math.PI / 180);
      const minNy = F("PB_CHAR_STEEP") ? 0.15 : slopeCos * 0.99;
      const onG = (C._gny || 0) >= minNy && (C._gpen || 0) >= -0.02;
      const wallish = Math.abs(C._gnx || 0) > 0.5;
      const steep = !F("PB_CHAR_STEEP") && (C._gny || 0) > 0.05 && (C._gny || 0) < minNy && !wallish;
      C.slide = !TOP && steep;
      const vy = C.vy;
      if (onG && !C.grounded && C.air > 0.12) {
        const v = Math.max(C.fall, -vy);
        emit({ k: "land", what: C.name, v, p: C.feet(), b: C, mat: C.mat });
      }
      // S2: keep the lock in the air until the apex so a mid-air vy drop
      // cannot re-arm the too-tall clamp. T2: on walkable ground (including a
      // rising lift where vy stays > 0) count the lock down so a second jump works.
      if ((C._jumpLock || 0) > 0) {
        if (onG && !C.slide) C._jumpLock -= 1;
        else if (C.vy <= 0) C._jumpLock = 0;
      }
      const jumping = (C._jumpLock || 0) > 0;
      const wantGround = ((TOP) || onG) && !C.slide && !jumping;
      if (wantGround) {
        C._gHold = 10;
        // don't let a wall-corner lift raise the step-up reference
        if (!C._side) C._gY = C.y;
        C.grounded = true;
      } else if ((C._gHold || 0) > 0 && C.vy <= 1 && !C.slide && !TOP && C.y <= (C._gY != null ? C._gY : C.y) + 0.15) {
        // pushing a too-tall wall: keep the hold so grounded does not flicker (N15)
        if (!(C._side && C._side.other)) C._gHold -= 1;
        C.grounded = true;
      } else {
        C._gHold = 0;
        C.grounded = false;
      }
      C.air = C.grounded ? 0 : C.air + h;
      C.fall = C.grounded ? 0 : Math.max(C.fall, -vy);
      if (C.want[0]) C.face = C.want[0] > 0 ? 1 : -1;
      // step-up
      if (!TOP && C.stepH > 0 && !F("PB_CHAR_STEP") && (C._step || C._side)) {
        const other = (C._step && C._step.other) || (C._side && C._side.other);
        if (other && (other.shape === "aabb" || other.shape === "obb" || other.isTile) && !other.angle) {
          const top = other.y + (other.hh || other.r || 0);
          const rad = C.r + (C.len || 0) * 0.5;
          const feetNow = C.y - rad;
          const feetRef = Math.min(feetNow, (C._gY != null ? C._gY : C.y) - rad);
          const rise = top - feetRef;
          if (rise > 0.02 && rise <= C.stepH + 1e-6) {
            const destY = top + C.r + (C.len || 0) * 0.5 + slop;
            const savedY = C.y, savedX = C.x;
            C.y = destY;
            // if still heavily overlapping the blocker horizontally only, keep lift
            const m = manifoldBody(C, other, math, null);
            if (m && m.pen > 0.05 && Math.abs(m.ny) < 0.4) {
              C.y = savedY; // couldn't clear
            } else {
              C.vy = Math.max(C.vy, 0);
              C.grounded = true;
              C._gY = destY;
              C._gHold = 10;
            }
          } else if (C.vy > 0 && !jumping && C.y <= (C._gY != null ? C._gY : C.y) + 0.12) {
            // too tall: stop a corner crawl close to the floor, never a jump (S2 / N15)
            C.vy = 0;
            if (C._gY != null && C.y > C._gY + 0.05) C.y = C._gY + 0.05;
          }
        }
      }
      // PB_CHAR_STEP disables the block above; still don't climb an unrotated face
      if (!TOP && F("PB_CHAR_STEP") && C._side && C._side.other && !C._side.other.angle) {
        const near = C.y <= (C._gY != null ? C._gY : C.y) + 0.12;
        if (C.vy > 0 && !jumping && near) C.vy = 0;
        if (!jumping && near && C._gY != null && C.y > C._gY + 0.05) C.y = C._gY + 0.05;
      }
    }
  }

  function driveChar() {
    for (const C of chars) {
      if (!C.alive) continue;
      const slowK = (C.slowT > 0) ? C.slowMul : 1;
      const wade = C.wade || 0;
      const sp = C.speed * (1 - 0.55 * wade) * slowK;
      if (TOP) {
        if (C.stun > 0) continue;
        const wx = (C.want[0] || 0) * sp, wy = (C.want[1] || 0) * sp;
        C.vx = wx; C.vy = wy;
        continue;
      }
      if (!C.grounded || C.slide || C.stun > 0) continue;
      // hold-grounded against a wall/corner must not project along the wall normal (N15/0.26)
      const minNy = F("PB_CHAR_STEEP") ? 0.15 : Math.cos((C.slopeDeg || 38) * Math.PI / 180) * 0.99;
      const useSlope = (C._gny || 0) >= minNy;
      const nx = useSlope ? (C._gnx || 0) : 0;
      const ny = useSlope ? (C._gny || 1) : 1;
      const nlen = Math.hypot(nx, ny) || 1;
      const nxn = nx / nlen, nyn = ny / nlen;
      const tx = nyn, ty = -nxn; // +x along the ground
      const target = (C.want[0] || 0) * sp;
      const vn = C.vx * nxn + C.vy * nyn;
      C.vx = tx * target + nxn * vn;
      C.vy = ty * target + nyn * vn;
    }
  }

  function pullPushScene(phase) {
    if (!scene) return;
    if (phase === "pull" && typeof scene.all === "function") {
      // kinematic / new bodies: if entity pose changed, pull
      for (const b of bodies) {
        if (b.entity) b.entity = resolveEntity(b.entity);
        const e = b.entity;
        if (!e) continue;
        const src = e.body && typeof e.body === "object" ? e.body : e;
        if (b.type === "kinematic" || b.type === "static") {
          if (src.x != null) b.x = src.x;
          if (src.y != null) b.y = src.y;
          if (src.angle != null) b.angle = src.angle;
          if (src.vx != null) b.vx = src.vx;
          if (src.vy != null) b.vy = src.vy;
        }
      }
    }
    if (phase === "push") {
      for (const b of bodies) {
        if (b.entity) b.entity = resolveEntity(b.entity);
        const e = b.entity;
        if (!e) continue;
        if (e.body && typeof e.body === "object") {
          e.body.x = b.x; e.body.y = b.y; e.body.angle = b.angle; e.body.vx = b.vx; e.body.vy = b.vy;
        } else {
          e.x = b.x; e.y = b.y; e.angle = b.angle;
        }
      }
    }
  }

  function resolveEntity(e) {
    if (!e || !scene || typeof scene.get !== "function") return e;
    const id = e.id != null ? e.id : e;
    const eid = e.eid;
    const fresh = (eid != null && scene.get(eid)) || scene.get(id);
    return fresh || e;
  }

  function rebindAll() {
    if (!scene || typeof scene.get !== "function") return;
    for (const b of bodies) {
      const id = b.entityId != null ? b.entityId : (b.entity && b.entity.id);
      const eid = b.entityEid != null ? b.entityEid : (b.entity && b.entity.eid);
      const fresh = (eid != null ? scene.get(eid) : null) || (id != null ? scene.get(id) : null);
      if (fresh) {
        b.entity = fresh;
        b.entityId = fresh.id;
        b.entityEid = fresh.eid;
      }
    }
  }

  world.bind = (entity, body) => {
    if (body) {
      body.entity = entity;
      if (entity) {
        body.entityId = entity.id;
        body.entityEid = entity.eid;
      }
    }
    return body;
  };

  const BODY_SNAP_KEYS = ["id","name","kind","shape","type","x","y","angle","vx","vy","omega","px","py","r","hw","hh","len","mass","inv","I","invI","rest","grip","drag","mat","layer","mask","trigger","bullet","asleep","still","alive","isChar","cool","entityId","entityEid","want0","want1","grounded","air","stun","slide","wade","fall","face","speed","accel","jumpSp","slopeDeg","stepH","slowMul","slowT","_gnx","_gny","_gpen","_gHold","_gY","_sx","_sy","_jumpLock","_deadWoke","oneWay"];

  function bodySnap(b) {
    const o = {};
    for (const k of BODY_SNAP_KEYS) {
      if (k === "want0") o.want0 = b.want ? b.want[0] : 0;
      else if (k === "want1") o.want1 = b.want ? b.want[1] : 0;
      else o[k] = b[k];
    }
    return o;
  }

  function partnerId(p) {
    if (!p) return null;
    if (typeof p.id === "number" && p.id >= 0) return p.id;
    if (p.isTile && p.cx != null) return "t:" + p.cx + "," + p.cy;
    return null;
  }

  function attachCharApi(b) {
    if (!b.isChar) return b;
    b.want = b.want || [0, 0];
    b.move = (dx, dy = 0) => { b.want = [dx, dy]; return b; };
    b.slow = (mul, secs) => { b.slowMul = +mul; b.slowT = +secs; return b; };
    b.jump = () => {
      if (!b.grounded) return false;
      b.vy = b.jumpSp;
      b.grounded = false; b.air = 0; b._gHold = 0;
      b._jumpLock = 8;
      emit({ k: "jump", what: b.name, v: b.jumpSp, p: [b.x, b.y], b });
      return true;
    };
    b.feet = () => [b.x, b.y - (b.r + (b.len || 0) * 0.5)];
    return b;
  }

  function applySnapFields(b, s) {
    for (const k of BODY_SNAP_KEYS) {
      if (k === "want0" || k === "want1") continue;
      // JSON.stringify drops undefined, so a rewind into the same world
      // must delete keys that were not in the snapshot (T1: leftover
      // _jumpLock / _deadWoke after a later jump or death).
      if (s[k] !== undefined) b[k] = s[k];
      else if (k !== "id") delete b[k];
    }
    if (b.isChar || s.isChar) {
      b.isChar = true;
      b.want = [s.want0 || 0, s.want1 || 0];
      if (s._gnx != null) b._gnx = s._gnx;
      if (s._gny != null) b._gny = s._gny;
      if (s._gpen != null) b._gpen = s._gpen;
      if (s._gHold != null) b._gHold = s._gHold;
      attachCharApi(b);
    }
    return b;
  }

  world.snapshot = () => {
    const contacts = [...prevContacts].sort();
    const partners = [];
    for (const [b, set] of lastPartners) {
      if (!b || !b.alive) continue;
      const ids = [];
      for (const p of set) {
        const id = partnerId(p);
        if (id != null) ids.push(id);
      }
      ids.sort((a, c) => ("" + a).localeCompare("" + c));
      partners.push([b.id, ids]);
    }
    partners.sort((a, c) => (a[0] - c[0]));
    const out = {
      v: 1,
      T: world.T,
      acc: world.acc,
      frozen: world.frozen,
      steps: world.info.steps,
      events: world.info.events,
      prevContacts: contacts,
      partners,
      bodies: bodies.map(bodySnap)
    };
    if (actors.length) out.actors = actors.map(actorSnap);
    return JSON.parse(JSON.stringify(out));
  };

  world.restore = (snap) => {
    if (!snap || !snap.bodies) return world;
    prevContacts.clear();
    tickKeys.clear();
    sweptTriggerKeys.clear();
    contactEvents.length = 0;
    currKeys = new Set();
    for (const k of (snap.prevContacts || [])) prevContacts.add(k);
    world.T = snap.T || 0;
    world.acc = snap.acc || 0;
    world.frozen = snap.frozen || 0;
    world.info.steps = snap.steps || 0;
    world.info.events = snap.events || 0;

    const byId = new Map();
    for (const b of bodies) byId.set(b.id, b);
    const keep = new Set();
    for (const s of snap.bodies) {
      let b = byId.get(s.id);
      if (b) {
        applySnapFields(b, s);
      } else {
        b = makeBody(Object.assign({}, s, { id: s.id }));
        applySnapFields(b, s);
      }
      keep.add(s.id);
    }
    for (let i = bodies.length - 1; i >= 0; i--) {
      const b = bodies[i];
      if (!keep.has(b.id)) {
        b.alive = false;
        bodies.splice(i, 1);
      }
    }
    chars.length = 0;
    for (const b of bodies) if (b.isChar && b.alive) chars.push(b);
    if (snap.actors) restoreActors(snap.actors);

    for (const m of partnerMaps) {
      for (const s of m.values()) { s.clear(); partnerSetPool.push(s); }
      m.clear();
    }
    partnerTurn = 0;
    lastPartners = partnerMaps[0];
    const after = new Map();
    for (const b of bodies) after.set(b.id, b);
    for (const row of (snap.partners || [])) {
      const b = after.get(row[0]);
      if (!b) continue;
      const set = partnerSetPool.pop() || new Set();
      set.clear();
      for (const pid of (row[1] || [])) {
        if (typeof pid === "number") {
          const p = after.get(pid);
          if (p) set.add(p);
        }
      }
      if (set.size) lastPartners.set(b, set);
      else partnerSetPool.push(set);
    }

    rebindAll();
    return world;
  };

  if (scene && typeof scene.snapshot === "function" && !scene._physSnapWrapped) {
    scene._physSnapWrapped = true;
    const origS = scene.snapshot.bind(scene);
    const origR = scene.restore.bind(scene);
    scene.snapshot = () => {
      const s = origS();
      if (s && typeof s === "object") s.physics = world.snapshot();
      return s;
    };
    scene.restore = (snap) => {
      origR(snap);
      if (snap && snap.physics) world.restore(snap.physics);
      else rebindAll();
      return snap;
    };
  }

  function substep() {
    const h = STEP / steps;
    pullPushScene("pull");
    integrate(h);
    clipTunnels(h);
    insertHash();
    const pairs = collectPairs();
    world.info.pairs = pairs.length / 2;
    solve(pairs);
    sleepCheck(h);
    charPost(h);
    driveChar();
    for (const b of bodies) if (b.cool > 0) b.cool -= h;
    pullPushScene("push");
  }

  world.tick = () => {
    const t0 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    world.T += STEP;
    world.info.steps++;
    if (world.frozen > 0) { world.frozen = Math.max(0, world.frozen - STEP); return world; }
    // S1: alive=false without remove() must still wake the island on the next tick
    let needDeadWake = false;
    for (const b of bodies) {
      if (!b.alive && !b._deadWoke) { needDeadWake = true; break; }
    }
    if (needDeadWake) {
      insertHash();
      for (const b of bodies) {
        if (b.alive || b._deadWoke) continue;
        b._deadWoke = true;
        const neigh = new Set();
        gatherTouchingIsland(b, neigh);
        for (const n of neigh) wakeBody(n);
      }
    }
    // N19: a sleeper whose pose was set outside the solver (x/y written by
    // the game) must wake its island at the last solver pose. px/py is
    // synced to the post-solve pose at the end of each tick, so solver
    // nudges do not look like teleports (B-R5 false-wake).
    world.info.poseWakes = 0;
    for (const b of bodies) {
      if (!b.alive || b.type !== "dynamic" || !b.asleep) continue;
      if (b.px == null || Math.hypot(b.x - b.px, b.y - b.py) <= 0.05) continue;
      world.info.poseWakes++;
      world.info.poseWakeTotal = (world.info.poseWakeTotal || 0) + 1;
      wakeIsland(b);
    }
    contactEvents.length = 0;
    tickKeys.clear();
    sweptTriggerKeys.clear();
    for (const b of bodies) { b._tx = b.x; b._ty = b.y; }
    for (let s = 0; s < steps; s++) substep();
    if (actors.length) for (const A of actors) stepActor(A);
    // begin/end once, from this tick's final set vs last tick (B5)
    contactEvents.length = 0;
    for (const k of tickKeys) {
      if (!prevContacts.has(k)) contactEvents.push({ phase: "begin", key: k });
    }
    for (const k of prevContacts) {
      if (!tickKeys.has(k)) contactEvents.push({ phase: "end", key: k });
    }
    // a trigger crossed only during CCD (no overlap at either end) still gets begin+end
    for (const k of sweptTriggerKeys) {
      if (!tickKeys.has(k) && !prevContacts.has(k)) {
        contactEvents.push({ phase: "begin", key: k });
        contactEvents.push({ phase: "end", key: k });
      }
    }
    prevContacts.clear();
    for (const k of tickKeys) prevContacts.add(k);
    currKeys = tickKeys;
    // Record the post-solve pose so the next tick's N19 check only sees
    // game writes, not Baumgarte nudges on sleepers.
    for (const b of bodies) { b.px = b.x; b.py = b.y; }
    world.info.ms = +(((typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now()) - t0).toFixed(3);
    return world;
  };

  world.step = (dt) => {
    const t0 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    world.acc = (world.acc || 0) + Math.min(dt, 8 * STEP);
    while (world.acc >= STEP - 1e-9) { world.acc -= STEP; world.tick(); }
    world.info.ms = +(((typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now()) - t0).toFixed(3);
    return world;
  };

  world.run = (t) => { while (world.T + STEP / 2 < t) world.tick(); return world; };

  world.hash = () => {
    let a = 2166136261, b = 5381;
    const f = (v) => { const q = Math.round(v * 1e4) | 0; a = Math.imul(a ^ q, 16777619); b = (Math.imul(b, 33) + q) | 0; };
    for (const p of bodies) {
      if (!p.alive) continue;
      f(p.x); f(p.y); f(p.angle || 0); f(p.vx); f(p.vy); f(p.omega || 0);
    }
    for (const A of actors) { f(A.x); f(A.y); f(A.vx); f(A.vy); }
    f(world.info.events);
    return (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0");
  };

  world.contacts = () => contactEvents.slice();
  world.events = () => world.log.slice();
  world.bodyAt = (x, y, r = 0.5) => bodies.find((B) => B.alive && Math.hypot(B.x - x, B.y - y) < r + (B.r || Math.max(B.hw || 0, B.hh || 0))) || null;
  world.get = (q) => bodies.find((B) => B.alive && (B.id === q || B.name === q)) || null;

  world.reset = () => {
    bodies.length = 0;
    chars.length = 0;
    actors.length = 0;
    world.T = 0; world.acc = 0; world.frozen = 0; world.log = []; world.info.events = 0; world.info.steps = 0;
    currKeys = new Set(); prevContacts.clear();
    // floor + walls as static
    if (P.floor) {
      makeBody({
        name: "floor", shape: "plane", kind: "floor", type: "static",
        x: 0, y: P.floor.y, hw: 0, hh: 0, mat: P.floor.mat || "", mass: 0
      });
    }
    const wallPlane = TOP;
    for (const wl of P.walls) {
      const px = wl.p[0], py = wallPlane ? wl.p[2] : wl.p[1];
      const sx = wl.s[0], sy = wallPlane ? wl.s[2] : wl.s[1];
      makeBody({
        name: "wall", shape: "aabb", kind: "box", type: wl.type || "static",
        x: px, y: py, hw: sx / 2, hh: sy / 2, mat: wl.mat || "",
        layer: wl.layer, mask: wl.mask, trigger: wl.trigger, mass: 0, oneWay: wl.oneway
      });
    }
    if (grid && typeof grid.walls === "function") {
      const walls = grid.walls();
      for (const u of walls) {
        const x = u.x, y = TOP || grid.plane === "xz" ? u.z : (u.y != null ? u.y : u.z);
        const hw = (u.sx || grid.cell || 1) / 2;
        const hh = (TOP || grid.plane === "xz" ? (u.sz || grid.cell || 1) : (u.sy || grid.cell || 1)) / 2;
        makeBody({ name: "grid-wall", shape: "aabb", kind: "box", type: "static", x, y, hw, hh, mass: 0, mat: "stone" });
      }
    }
    for (const o of P.put) {
      for (let i = 0; i < o.n; i++) world.add(o.name, o.p[0] + o.d[0] * i, (TOP ? o.p[2] : o.p[1]) + (TOP ? o.d[2] : o.d[1]) * i);
    }
    return world;
  };


  // ---------- v2: Platformer Feel actors (opt-in). Nothing here runs unless world.platformer() is called. ----------
  const PEPS = 1e-9, GEPS = 1e-6;
  function solidBox(b) {
    if (b.shape === "plane") return [-1e9, -1e9, 1e9, b.y];
    if (b.shape === "aabb" && !b.angle) return [b.x - b.hw, b.y - b.hh, b.x + b.hw, b.y + b.hh];
    return aabbOf(b); // v2 gap: non-box solids count as their bounding box for actors
  }
  function actorSolids(A) {
    const out = [];
    for (const b of bodies) {
      if (!b.alive || b.trigger || b.type === "dynamic") continue;
      if (!((A.mask & (b.layer >>> 0)) && ((b.mask >>> 0) & A.layer))) continue;
      out.push({ b, box: solidBox(b) });
    }
    return out;
  }
  const aBox = (A) => [A.x - A.hw, A.y - A.hh, A.x + A.hw, A.y + A.hh];
  const ovX = (a, s) => a[0] < s[2] - PEPS && a[2] > s[0] + PEPS;
  const ovY = (a, s) => a[1] < s[3] - PEPS && a[3] > s[1] + PEPS;
  const overlaps = (a, s) => ovX(a, s) && ovY(a, s);
  function blockedAt(A, S, x, y, skipOneWay) {
    const a = [x - A.hw, y - A.hh, x + A.hw, y + A.hh];
    for (const s of S) { if (s.b.oneWay && skipOneWay) continue; if (overlaps(a, s.box)) return true; }
    return false;
  }
  function moveX(A, S, dx, skip) {
    if (!dx) return false;
    const a = aBox(A); let lim = dx;
    for (const s of S) {
      if (s.b === skip || s.b.oneWay || !ovY(a, s.box)) continue;
      if (dx > 0 && s.box[0] >= a[2] - PEPS) lim = Math.min(lim, s.box[0] - a[2]);
      if (dx < 0 && s.box[2] <= a[0] + PEPS) lim = Math.max(lim, s.box[2] - a[0]);
    }
    A.x += lim;
    return lim !== dx;
  }
  function upLimit(A, S, x, y, dy, skip) {
    const a = [x - A.hw, y - A.hh, x + A.hw, y + A.hh]; let lim = dy, hit = null;
    for (const s of S) {
      if (s.b === skip || s.b.oneWay || !ovX(a, s.box)) continue;
      if (s.box[1] >= a[3] - PEPS && s.box[1] - a[3] < lim) { lim = s.box[1] - a[3]; hit = s; }
    }
    return { lim, hit };
  }
  function oneWayOk(A, s) { return !(A.dropId != null && s.b.id === A.dropId); }
  function moveY(A, S, dy, skip, I) {
    if (!dy) return false;
    if (dy > 0) {
      let r = upLimit(A, S, A.x, A.y, dy, skip);
      if (r.hit && A.cfg.cornerCorrect > 0 && A.vy > 0 && !F("PF_NO_CORNER")) {
        const a = aBox(A), cands = [];
        const need = [];
        for (const s of S) { // every ceiling piece in the way must be cleared by one nudge
          if (s.b === skip || s.b.oneWay || !ovX(a, s.box)) continue;
          if (s.box[1] >= a[3] - PEPS && s.box[1] - a[3] < dy) need.push(s.box);
        }
        let right = -Infinity, left = Infinity;
        for (const n of need) { right = Math.max(right, n[2] - a[0]); left = Math.min(left, n[0] - a[2]); }
        cands.push(right + 1e-6, left - 1e-6);
        const pref = I.x > 0 ? 1 : I.x < 0 ? -1 : 0;
        cands.sort((p, q) => (Math.abs(p) - Math.abs(q)) || ((q > 0 ? 1 : -1) * pref - (p > 0 ? 1 : -1) * pref));
        for (const o of cands) {
          if (!(Math.abs(o) <= A.cfg.cornerCorrect + 1e-9)) continue;
          if (blockedAt(A, S, A.x + o, A.y, true)) continue;
          // the sideways nudge itself must be clear (sweep), then the full rise must be clear
          const sx = A.x; const okX = !moveX(A, S, o, skip); const nx = A.x; A.x = sx;
          if (!okX) continue;
          const r2 = upLimit(A, S, nx, A.y, dy, skip);
          if (r2.hit) continue;
          A.x = nx; A.nudges++;
          emit({ k: "cornernudge", what: A.name, v: o, p: [A.x, A.y] });
          r = r2; break;
        }
      }
      A.y += r.lim;
      if (r.hit) { A.vy = 0; A.jumping = false; emit({ k: "bonk", what: A.name, p: [A.x, A.y] }); return true; }
      return false;
    }
    const a = aBox(A); let lim = dy, hit = null;
    for (const s of S) {
      if (s.b === skip || !ovX(a, s.box)) continue;
      if (s.b.oneWay && !oneWayOk(A, s)) continue;
      if (s.box[3] <= a[1] + PEPS && s.box[3] - a[1] > lim) { lim = s.box[3] - a[1]; hit = s; }
    }
    A.y += lim;
    if (hit) { A.vy = Math.max(A.vy, 0); return true; }
    return false;
  }
  function probeGround(A, S) {
    const a = aBox(A); let best = null, bestOv = -1;
    for (const s of S) {
      if (!ovX(a, s.box) || Math.abs(s.box[3] - a[1]) > GEPS) continue;
      if (s.b.oneWay && !oneWayOk(A, s)) continue;
      const ov = Math.min(a[2], s.box[2]) - Math.max(a[0], s.box[0]);
      if (ov > bestOv + 1e-12 || (Math.abs(ov - bestOv) <= 1e-12 && best && s.b.id < best.id)) { bestOv = ov; best = s.b; }
    }
    return best;
  }
  function probeWall(A, S, reach) {
    const a = aBox(A); let d = 0, best = Infinity;
    for (const s of S) {
      if (s.b.oneWay || !ovY(a, s.box)) continue;
      const gr = s.box[0] - a[2], gl = a[0] - s.box[2];
      if (gr >= -GEPS && gr <= reach && gr < best) { best = gr; d = 1; }
      if (gl >= -GEPS && gl <= reach && gl < best) { best = gl; d = -1; }
    }
    return { d, gap: best };
  }
  function framesOf(sec) { return Math.max(0, Math.round((+sec || 0) / STEP)); }
  function actorCfg(o) {
    const base = PLATFORMER_PRESETS[o.preset || "crisp"] || PLATFORMER_PRESETS.crisp;
    const c = Object.assign({}, base);
    for (const k of Object.keys(base)) if (o[k] != null) c[k] = o[k];
    c.coyoteF = framesOf(c.coyote); c.bufferF = framesOf(c.jumpBuffer); c.wallCoyoteF = framesOf(c.wallCoyote);
    c.dropF = framesOf(c.dropThrough); c.lockF = framesOf(c.wallJumpLock);
    return c;
  }
  const ACTOR_KEYS = ["id","name","x","y","vx","vy","hw","hh","layer","mask","grounded","groundId","gx","gy","pvx","pvy","coyote","buffer","prevJump","jumping","wall","wallC","wallCDir","lock","lockDir","dropId","dropT","sliding","nudges","jumps","wallJumps","landT"];
  function makeActor(o) {
    const A = {
      id: o.id != null ? o.id : actors.length, name: o.name || ("actor#" + actors.length),
      x: +o.x || 0, y: +o.y || 0, vx: +o.vx || 0, vy: +o.vy || 0,
      hw: (o.w != null ? +o.w : 0.5) / 2, hh: (o.h != null ? +o.h : 0.9) / 2,
      layer: (o.layer != null ? o.layer : 1) >>> 0, mask: (o.mask != null ? o.mask : 0xffffffff) >>> 0,
      opts: JSON.parse(JSON.stringify(o)), cfg: actorCfg(o),
      grounded: false, groundId: null, gx: 0, gy: 0, pvx: 0, pvy: 0, coyote: 0, buffer: 0, prevJump: false,
      jumping: false, wall: 0, wallC: 0, wallCDir: 0, lock: 0, lockDir: 0, dropId: null, dropT: 0, sliding: false,
      nudges: 0, jumps: 0, wallJumps: 0, landT: -1, inp: { x: 0, y: 0, jump: false, drop: false }
    };
    A.control = (i) => { A.inp = { x: clamp(+(i && i.x) || 0, -1, 1), y: clamp(+(i && i.y) || 0, -1, 1), jump: !!(i && i.jump), drop: !!(i && i.drop) }; return A; };
    A.set = (patch) => { Object.assign(A.cfg, actorCfg(Object.assign({}, A.opts, patch))); Object.assign(A.opts, patch); return A; };
    A.state = () => { const s = {}; for (const k of ACTOR_KEYS) s[k] = A[k]; return JSON.parse(JSON.stringify(s)); };
    return A;
  }
  world.platformer = (o = {}) => { const A = makeActor(o); actors.push(A); return A; };
  function groundJump(A, I) {
    A.vy = A.cfg.jumpSpeed + (F("PF_DOUBLE_INHERIT") ? A.cfg.inheritY * Math.max(0, A.pvy) : 0);
    if (A.grounded) { A.vx += A.cfg.inheritX * A.pvx; A.vy += A.cfg.inheritY * Math.max(0, A.pvy); }
    else if (F("PF_DOUBLE_INHERIT")) A.vx += A.cfg.inheritX * A.pvx;
    A.grounded = false; A.groundId = null; A.jumping = true; A.buffer = 0; A.coyote = 0; A.wallC = 0; A.jumps++;
    A._leftByJump = true;
    emit({ k: "jump", what: A.name, v: A.vy, p: [A.x, A.y] });
  }
  function tryJump(A, I, S) {
    if (A.buffer <= 0) return false;
    if (A.grounded || (A.coyote > 0 && !F("PF_NO_COYOTE"))) { groundJump(A, I); return true; }
    if (!A.cfg.wallJump) return false;
    const w = A.wall !== 0 ? A.wall : (A.wallC > 0 ? A.wallCDir : 0);
    if (w) {
      A.vx = -w * A.cfg.wallJumpX; A.vy = A.cfg.wallJumpY; A.lock = A.cfg.lockF; A.lockDir = w;
      A.jumping = true; A.buffer = 0; A.wallC = 0; A.wallJumps++; A.sliding = false;
      emit({ k: "walljump", what: A.name, v: A.vy, p: [A.x, A.y], n: [-w, 0] });
      return true;
    }
    return false;
  }
  function stepActor(A) {
    const h = STEP, c = A.cfg, I = A.inp;
    const S = actorSolids(A);
    const pressed = I.jump && !A.prevJump; A.prevJump = I.jump;
    A._leftByJump = false;
    // 1. ride: carry by the support's real pose change since we last stood on it (velocity or game-written)
    let G = A.groundId != null ? bodies.find((b) => b.alive && b.id === A.groundId) : null;
    const wasGrounded = A.grounded;
    A.pvx = 0; A.pvy = 0;
    if (G && A.grounded) {
      const dx = F("PF_CARRY_TX") ? (G.x - G._tx) : (G.x - A.gx), dy = F("PF_CARRY_TX") ? (G.y - G._ty) : (G.y - A.gy);
      if (dy) moveY(A, S, dy, G, I);
      if (dx) moveX(A, S, dx, G);
      if (!F("PF_NO_RIDE_SNAP") && G) { const top = solidBox(G)[3]; if (Math.abs((A.y - A.hh) - top) < 0.05) A.y = top + A.hh; }
      A.pvx = dx / h; A.pvy = dy / h;
    } else if (!A.grounded) { A.pvx = A._lpvx || 0; A.pvy = A._lpvy || 0; }
    // 2. pushers: a kinematic solid that moved into us pushes us out along its shortest axis
    for (const s of S) {
      if (s.b.type !== "kinematic" || s.b === G) continue;
      const a = aBox(A); if (!overlaps(a, s.box)) continue;
      if (s.b.oneWay) {
        const prevTop = s.box[3] - (s.b.y - (s.b._ty != null ? s.b._ty : s.b.y));
        if (A.vy <= 0 && a[1] >= prevTop - 1e-6 && oneWayOk(A, s)) { A.y = s.box[3] + A.hh; A.vy = Math.max(A.vy, 0); }
        continue;
      }
      const pl = a[2] - s.box[0], pr = s.box[2] - a[0], pd = a[3] - s.box[1], pu = s.box[3] - a[1];
      const m = Math.min(pl, pr, pd, pu);
      if (m === pu) A.y += pu; else if (m === pd) A.y -= pd; else if (m === pl) A.x -= pl; else A.x += pr;
      if (blockedAt(A, S, A.x, A.y, true)) emit({ k: "squish", what: A.name, p: [A.x, A.y] });
    }
    // 3. timers + drop-through
    if (pressed) A.buffer = c.bufferF + 1;
    if (A.grounded && G && G.oneWay && (I.drop || (c.dropOnDownJump && I.y < 0 && pressed))) {
      A.dropId = G.id; A.dropT = c.dropF; A.grounded = false; A.groundId = null;
      if (!F("PF_DROP_KEEPS_BUFFER")) A.buffer = 0;
      A._dropped = true;
      emit({ k: "drop", what: A.name, p: [A.x, A.y] });
    }
    // 4. jumps (ground, coyote, wall, wall coyote)
    if (!A._dropped || F("PF_DROP_KEEPS_BUFFER")) tryJump(A, I, S);
    // 5. horizontal
    let ix = I.x;
    if (A.lock > 0 && ix * A.lockDir > 0) ix = 0;
    const apex = !A.grounded && I.jump && Math.abs(A.vy) <= c.apexThreshold && !F("PF_NO_APEX");
    const target = ix * c.runSpeed;
    let acc = A.grounded ? (ix && A.vx * target >= 0 && Math.abs(target) >= Math.abs(A.vx) ? c.groundAccel : c.groundDecel)
      : (ix ? c.airAccel : c.airDecel);
    if (apex && !A.grounded) acc *= c.apexAirMul;
    const dv = target - A.vx, step = acc * h;
    const keep = !A.grounded && ix && A.vx * target > 0 && Math.abs(A.vx) > Math.abs(target) && !F("PF_AIR_EATS_MOMENTUM"); // inherited momentum is kept in the air
    if (!keep) A.vx = Math.abs(dv) <= step ? target : A.vx + Math.sign(dv) * step;
    // 6. vertical: jump cut, apex hang, gravity, wall slide
    if (A.jumping && A.vy > 0 && !I.jump && !F("PF_NO_CUT")) { A.vy *= c.jumpCut; A.jumping = false; }
    if (A.vy <= 0) A.jumping = false;
    let gmul = apex ? c.apexGravMul : 1;
    if (F("PF_APEX_IGNORES_HOLD") && !A.grounded && Math.abs(A.vy) <= c.apexThreshold) gmul = c.apexGravMul;
    const slide = c.wallSlide && !A.grounded && A.vy <= 0 && A.wall !== 0 && I.x * A.wall > 0 && !F("PF_NO_SLIDE");
    if (!A.grounded) A.vy -= c.gravity * gmul * h;
    const maxFall = slide ? c.wallSlideMax : c.fallMax;
    if (A.vy < -maxFall) A.vy = -maxFall;
    if (slide && !A.sliding) emit({ k: "wallslide", what: A.name, p: [A.x, A.y] });
    A.sliding = slide;
    // 7. move (x then y), never into a solid
    if (moveX(A, S, A.vx * h, null)) A.vx = 0;
    const landed = moveY(A, S, A.vy * h, null, I) && A.vy >= 0 && !A.grounded;
    // 8. probes
    const g2 = (A.vy <= 0) ? probeGround(A, S) : null;
    const wasG = A.grounded || wasGrounded;
    A.grounded = !!g2; A.groundId = g2 ? g2.id : null;
    if (g2) { A.gx = g2.x; A.gy = g2.y; A.vy = 0; A.jumping = false; }
    if (A.dropId != null) {
      if (A.dropT > 0) A.dropT--;
      const db = bodies.find((b) => b.id === A.dropId);
      if (A.dropT <= 0 && (!db || !overlaps(aBox(A), solidBox(db)))) A.dropId = null;
    }
    const w = probeWall(A, S, c.wallReach);
    const touching = !A.grounded && w.d !== 0;
    // leaving ground: momentum handed over once, coyote window opens (not after a jump or a drop)
    if (wasG && !A.grounded) {
      if (!A._leftByJump) {
        A.vx += c.inheritX * A.pvx; A.vy += c.inheritY * Math.max(0, A.pvy);
        A.coyote = (A._dropped && !F("PF_DROP_COYOTE")) ? 0 : c.coyoteF;
      } else A.coyote = 0;
      A._lpvx = 0; A._lpvy = 0;
    } else if (A.grounded) A.coyote = 0;
    else if (A.coyote > 0) A.coyote--;
    if (A.grounded && (landed || !wasG)) {
      A.landT = world.info.steps;
      emit({ k: "land", what: A.name, p: [A.x, A.y - A.hh] });
      if (A.buffer > 0) tryJump(A, I, S); // jump buffer fires on touchdown
    }
    if (touching) { A.wall = w.d; A.wallC = c.wallCoyoteF; A.wallCDir = w.d; }
    else { if (A.wall !== 0) A.wallC = c.wallCoyoteF; else if (A.wallC > 0) A.wallC--; A.wall = 0; }
    if (F("PF_SHARED_COYOTE") && A.wallC > 0 && !A.grounded) A.coyote = Math.max(A.coyote, A.wallC);
    if (A.grounded) { A.wallC = 0; A.wall = 0; }
    if (A.buffer > 0) A.buffer--;
    if (A.lock > 0) A.lock--;
    A._dropped = false;
  }
  function actorSnap(A) { const s = A.state(); s.opts = A.opts; s.inp = A.inp; return s; }
  function restoreActors(list) {
    actors.length = 0;
    for (const s of list) { const A = makeActor(s.opts || {}); for (const k of ACTOR_KEYS) if (s[k] !== undefined) A[k] = s[k]; A.inp = Object.assign({}, s.inp || A.inp); actors.push(A); }
  }
  world.actors = actors;

  world.reset();
  return world;
}

export function create(spec, opt) { return createPhysics(spec, opt); }

export default { parse, createPhysics, create, VERSION, NAME, STEP, VMAX, CELL, SLOP, BAUMGARTE, PLATFORMER_PRESETS };
