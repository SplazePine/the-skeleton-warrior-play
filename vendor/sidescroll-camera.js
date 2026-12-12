/**
 * Side-Scroll Camera & Parallax Stage v1 (sidescroll-camera-v1, 0.1.0-proposed). Splazetown generic drop-in brick.
 * Pure logic: follow camera with directional lookahead + deadzone, stage bounds clamping, camera zones/anchors with
 * priority, override and smooth blends, smooth zoom, deterministic trauma screen shake, and N-layer depth parallax
 * transforms that any renderer (Canvas 2D setTransform, Sprite System v2 camera seam, WebGL) can draw.
 * Fixed 1/60 s ticks. Zero imports. No DOM, no wall clock, no unseeded randomness: only + - * / and Math.imul, so a run is
 * the same bytes in any IEEE-754 JS engine. World units are the host's (px suggested), x right, y DOWN (canvas sense).
 */
export const VERSION = "0.1.0-proposed";
export const NAME = "sidescroll-camera";
export const STEP = 1 / 60;

export const DEFAULTS = Object.freeze({
  viewW: 640, viewH: 360, x: 0, y: 0, zoom: 1, minZoom: 0.25, maxZoom: 4,
  follow: { x: 0.12, y: 0.1 },                 // fraction of the gap closed per tick (0..1]
  deadzone: { w: 48, h: 64 },                  // screen px; inside it small target moves never move the camera
  look: { x: 96, y: 0, down: 56, rate: 2.5, idle: 0.35, fullSpeed: 240, fallSpeed: 300 },
  zoomRate: 0.08,                              // fraction of the zoom gap closed per tick
  blend: 30,                                   // ticks for zone in/out blends
  shake: { maxX: 18, maxY: 12, maxAngle: 0, decay: 1.6, seed: 1, inBounds: true },
  yDamp: 0.5                                   // vertical parallax damping for layers with no explicit fy
});

const fin = (v) => typeof v === "number" && Number.isFinite(v);
const te = (m) => { throw new TypeError("sidescroll-camera: " + m); };
const num = (v, d) => (v === undefined ? d : (fin(v) ? v : te("expected a finite number, got " + String(v))));
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const approach = (v, goal, maxStep) => (v < goal ? (goal - v <= maxStep ? goal : v + maxStep) : (v - goal <= maxStep ? goal : v - maxStep));
// close a fraction k of the gap; within 1e-6 it lands exactly, so a settled camera is truly still (no float creep)
const settle = (v, goal, k) => { const d = goal - v; return (d <= 1e-6 && d >= -1e-6) ? goal : v + d * k; };
const ease = (t) => t * t * (3 - 2 * t);
function rect(r, what) {
  if (r == null) return null;
  const x = num(r.x, NaN), y = num(r.y, NaN), w = num(r.w, NaN), h = num(r.h, NaN);
  if (!(w > 0) || !(h > 0) || !fin(x) || !fin(y)) te(what + " needs finite x, y and w > 0, h > 0");
  return { x, y, w, h };
}
const inside = (r, px, py) => px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;

/** Default vertical scroll factor for a layer with horizontal factor fx: deep layers (fx < 1) move less vertically
 *  than horizontally (fy = fx * (1 - d * (1 - fx)) <= fx), the playable plane stays exactly 1, foreground silhouettes
 *  (fx > 1) are pulled toward 1 (fy = 1 + (fx - 1) * (1 - d)). Continuous at fx = 1. */
export function dampY(fx, d) {
  if (fx < 1) return fx * (1 - d * (1 - fx));
  if (fx > 1) return 1 + (fx - 1) * (1 - d);
  return 1;
}

function makeLayer(def, yDamp) {
  if (!def || typeof def.id !== "string" || !def.id) te("layer needs a string id");
  const fx = num(def.fx, NaN); if (!(fx >= 0)) te("layer " + def.id + " needs fx >= 0");
  const fy = def.fy === undefined ? dampY(fx, yDamp) : num(def.fy, 0);
  if (fy < 0) te("layer " + def.id + " needs fy >= 0");
  const fz = def.fz === undefined ? fx : num(def.fz, 0);
  return { id: def.id, fx, fy, fz, ox: num(def.ox, 0), oy: num(def.oy, 0), depth: num(def.depth, fx) };
}

function makeZone(def, i) {
  if (!def || typeof def.id !== "string" || !def.id) te("zone needs a string id");
  const z = { id: def.id, order: i, priority: num(def.priority, 0), trigger: rect(def.trigger, "zone " + def.id + " trigger"),
    bounds: rect(def.bounds, "zone " + def.id + " bounds"), zoom: def.zoom === undefined ? null : num(def.zoom, 1),
    lock: def.lock == null ? null : { x: num(def.lock.x, 0), y: num(def.lock.y, 0) },
    offset: { x: num(def.offset && def.offset.x, 0), y: num(def.offset && def.offset.y, 0) },
    look: def.look === undefined ? (def.lock ? 0 : 1) : num(def.look, 1), blend: def.blend === undefined ? null : num(def.blend, 0) };
  if (!z.trigger && !def.manual) te("zone " + def.id + " needs a trigger rect (or manual: true)");
  z.manual = !!def.manual;
  if (z.blend !== null && (z.blend < 0 || Math.floor(z.blend) !== z.blend)) te("zone blend must be a whole tick count >= 0");
  return z;
}

// mulberry32: tiny seeded PRNG, integer ops only (Replay-safe; its state is in snapshots)
function rnd(st) {
  st.s = (st.s + 0x6D2B79F5) | 0;
  let t = st.s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function createCamera(options) {
  const o = options || {};
  const D = DEFAULTS;
  const cfg = {
    viewW: num(o.viewW, D.viewW), viewH: num(o.viewH, D.viewH),
    minZoom: num(o.minZoom, D.minZoom), maxZoom: num(o.maxZoom, D.maxZoom), baseZoom: num(o.zoom, D.zoom),
    follow: { x: num(o.follow && o.follow.x, D.follow.x), y: num(o.follow && o.follow.y, D.follow.y) },
    deadzone: { w: num(o.deadzone && o.deadzone.w, D.deadzone.w), h: num(o.deadzone && o.deadzone.h, D.deadzone.h) },
    look: Object.assign({}, D.look), zoomRate: num(o.zoomRate, D.zoomRate), blend: num(o.blend, D.blend),
    shake: Object.assign({}, D.shake), yDamp: num(o.yDamp, D.yDamp),
    bounds: rect(o.bounds, "bounds")
  };
  if (o.look) for (const k of Object.keys(D.look)) if (o.look[k] !== undefined) cfg.look[k] = num(o.look[k], 0);
  if (o.shake) for (const k of Object.keys(D.shake)) if (o.shake[k] !== undefined) cfg.shake[k] = k === "inBounds" ? !!o.shake[k] : num(o.shake[k], 0);
  if (!(cfg.viewW > 0 && cfg.viewH > 0)) te("viewW and viewH must be > 0");
  if (!(cfg.minZoom > 0 && cfg.maxZoom >= cfg.minZoom)) te("need 0 < minZoom <= maxZoom");
  if (!(cfg.follow.x > 0 && cfg.follow.x <= 1 && cfg.follow.y > 0 && cfg.follow.y <= 1)) te("follow must be in (0, 1]");
  if (!(cfg.zoomRate > 0 && cfg.zoomRate <= 1)) te("zoomRate must be in (0, 1]");
  if (cfg.deadzone.w < 0 || cfg.deadzone.h < 0) te("deadzone must be >= 0");
  if (cfg.yDamp < 0 || cfg.yDamp > 1) te("yDamp must be in [0, 1]");
  const layers = (o.layers || []).map((l) => makeLayer(l, cfg.yDamp));
  { const seen = new Set(); for (const l of layers) { if (seen.has(l.id)) te("duplicate layer id " + l.id); seen.add(l.id); } }
  const zones = [];

  const s = {
    tick: 0, tx: num(o.x, D.x), ty: num(o.y, D.y), facing: 1, vx: 0, vy: 0,
    lookX: 0, lookY: 0, freeX: num(o.x, D.x), freeY: num(o.y, D.y), zoom: 0,
    scriptZoom: null, forced: null, zone: null, blendFrom: null, blendT: 0, blendN: 0,
    x: num(o.x, D.x), y: num(o.y, D.y), trauma: 0, rng: { s: num(cfg.shake.seed, 1) | 0 }, shX: 0, shY: 0, shA: 0
  };
  s.zoom = clampZoom(cfg.baseZoom, cfg.bounds);
  { const c0 = clampPt({ x: s.x, y: s.y }, cfg.bounds, s.zoom); s.x = c0.x; s.y = c0.y; s.freeX = c0.x; s.freeY = c0.y; }
  let events = [];

  function fitZoom(b) { return b ? Math.max(cfg.viewW / b.w, cfg.viewH / b.h) : 0; }
  function clampZoom(z, b) {
    let r = z < cfg.minZoom ? cfg.minZoom : z > cfg.maxZoom ? cfg.maxZoom : z;
    const f = fitZoom(b); if (r < f) r = f;     // never show past the active bounds
    return r;
  }
  // clamp a camera centre so the view rect (halfW, halfH) stays in b; a room smaller than the view is centred
  function clampAxis(c, half, lo, size) {
    if (2 * half >= size) return lo + size / 2;
    if (c - half < lo) return lo + half;
    if (c + half > lo + size) return lo + size - half;
    return c;
  }
  function clampPt(p, b, zoom) {
    if (!b) return p;
    const hw = cfg.viewW / 2 / zoom, hh = cfg.viewH / 2 / zoom;
    return { x: clampAxis(p.x, hw, b.x, b.w), y: clampAxis(p.y, hh, b.y, b.h) };
  }
  function pickZone() {
    if (s.forced !== null) { const f = zones.find((z) => z.id === s.forced); return f || null; }
    let best = null;
    for (const z of zones) {
      if (z.manual || !inside(z.trigger, s.tx, s.ty)) continue;
      if (!best || z.priority > best.priority) best = z;   // ties: the zone added first wins
    }
    return best;
  }

  function step() {
    events = [];
    s.tick += 1;
    const zone = pickZone();
    const zid = zone ? zone.id : null;
    if (zid !== s.zone) {
      const leaving = s.zone !== null ? zones.find((z) => z.id === s.zone) : null;
      const n = zone ? (zone.blend !== null ? zone.blend : cfg.blend) : (leaving && leaving.blend !== null ? leaving.blend : cfg.blend);
      events.push({ type: "zone", from: s.zone, to: zid, tick: s.tick });
      s.zone = zid; s.blendFrom = { x: s.x, y: s.y }; s.blendT = 0; s.blendN = n;
    }
    const L = cfg.look;
    const lookScale = zone ? zone.look : 1;
    // 1) directional lookahead: ahead of facing, scaled by run speed, rate-limited so a facing flip glides
    const sp = s.vx < 0 ? -s.vx : s.vx;
    const speedFrac = L.idle + (1 - L.idle) * clamp01(L.fullSpeed > 0 ? sp / L.fullSpeed : 1);
    const wantX = s.facing * L.x * speedFrac * lookScale;
    const wantY = (L.y + (s.vy > L.fallSpeed ? L.down : 0)) * lookScale;
    s.lookX = approach(s.lookX, wantX, L.rate);
    s.lookY = approach(s.lookY, wantY, L.rate);
    // 2) zoom: script override > zone > base, clamped to [min, max] and to what fits the regime bounds
    const regimeBounds = zone && zone.bounds ? zone.bounds : cfg.bounds;
    const zGoal = clampZoom(s.scriptZoom !== null ? s.scriptZoom : (zone && zone.zoom !== null ? zone.zoom : cfg.baseZoom), regimeBounds);
    const dzg = zGoal - s.zoom;
    s.zoom = (dzg < 1e-9 && dzg > -1e-9) ? zGoal : s.zoom + dzg * cfg.zoomRate;
    // 3) free follow: deadzone (screen px -> world via zoom) then smoothing; clamped so it never winds up past bounds
    const fx = s.tx + s.lookX, fy = s.ty + s.lookY;
    const dzx = cfg.deadzone.w / 2 / s.zoom, dzy = cfg.deadzone.h / 2 / s.zoom;
    const gx = fx > s.freeX + dzx ? fx - dzx : (fx < s.freeX - dzx ? fx + dzx : s.freeX);
    const gy = fy > s.freeY + dzy ? fy - dzy : (fy < s.freeY - dzy ? fy + dzy : s.freeY);
    s.freeX = settle(s.freeX, gx, cfg.follow.x);
    s.freeY = settle(s.freeY, gy, cfg.follow.y);
    const fc = clampPt({ x: s.freeX, y: s.freeY }, cfg.bounds, s.zoom);
    s.freeX = fc.x; s.freeY = fc.y;
    // 4) regime goal: lock anchor (+ scaled lookahead) or free follow, plus zone offset, clamped to regime bounds
    let goal = zone && zone.lock ? { x: zone.lock.x + s.lookX, y: zone.lock.y + s.lookY } : { x: s.freeX, y: s.freeY };
    if (zone) goal = { x: goal.x + zone.offset.x, y: goal.y + zone.offset.y };
    goal = clampPt(goal, regimeBounds, s.zoom);
    // 5) smooth blend in/out of zones, then the stage clamp (a no-op for blends of in-bounds points)
    let out = goal;
    if (s.blendFrom) {
      s.blendT += 1;
      if (s.blendT >= s.blendN) s.blendFrom = null;
      else { const e = ease(s.blendT / s.blendN); out = { x: s.blendFrom.x + (goal.x - s.blendFrom.x) * e, y: s.blendFrom.y + (goal.y - s.blendFrom.y) * e }; }
    }
    out = clampPt(out, cfg.bounds, s.zoom);
    s.x = out.x; s.y = out.y;
    // 6) trauma shake (render only): trauma decays linearly, offset = max * trauma^2 * noise in [-1, 1)
    const SH = cfg.shake;
    s.trauma = s.trauma - SH.decay * STEP; if (s.trauma < 0) s.trauma = 0;
    const amp = s.trauma * s.trauma;
    const n1 = rnd(s.rng) * 2 - 1, n2 = rnd(s.rng) * 2 - 1, n3 = rnd(s.rng) * 2 - 1;
    s.shX = SH.maxX * amp * n1; s.shY = SH.maxY * amp * n2; s.shA = SH.maxAngle * amp * n3;
    if (amp === 0) { s.shX = 0; s.shY = 0; s.shA = 0; }
    return api;
  }

  function renderCentre() {
    let cx = s.x + s.shX / s.zoom, cy = s.y + s.shY / s.zoom;
    if (cfg.shake.inBounds) { const c = clampPt({ x: cx, y: cy }, cfg.bounds, s.zoom); cx = c.x; cy = c.y; }
    return { x: cx, y: cy };
  }
  function viewOf(cx, cy) {
    const hw = cfg.viewW / 2 / s.zoom, hh = cfg.viewH / 2 / s.zoom;
    return { x: cx, y: cy, zoom: s.zoom, left: cx - hw, top: cy - hh, right: cx + hw, bottom: cy + hh, w: 2 * hw, h: 2 * hh };
  }
  /** Canvas-style matrix [a, b, c, d, e, f] for one layer: screen = M * (world point on that layer). */
  function layerMatrix(l, cx, cy, angle, snap) {
    const z = 1 + (s.zoom - 1) * l.fz;                       // a deep layer zooms less than the playable plane
    const k = z > 0 ? z : 0;
    const px = (cx - l.ox) * l.fx + l.ox, py = (cy - l.oy) * l.fy + l.oy;   // the layer point at screen centre
    let e = cfg.viewW / 2 - px * k, f = cfg.viewH / 2 - py * k;
    if (angle === 0) {
      if (snap) { e = Math.round(e); f = Math.round(f); }
      return [k, 0, 0, k, e, f];
    }
    // rotate about the screen centre by angle (radians; cos/sin from a fixed polynomial, no Math.sin)
    const a2 = angle * angle, c = 1 - a2 / 2 + (a2 * a2) / 24, sn = angle - (angle * a2) / 6 + (angle * a2 * a2) / 120;
    const W2 = cfg.viewW / 2, H2 = cfg.viewH / 2;
    const ex = e - W2, fy2 = f - H2;
    return [k * c, k * sn, -k * sn, k * c, c * ex - sn * fy2 + W2, sn * ex + c * fy2 + H2];
  }

  const api = {
    VERSION, NAME, STEP,
    get tick() { return s.tick; },
    get events() { return events.slice(); },
    get config() { return JSON.parse(JSON.stringify(cfg)); },
    /** Feed the followed target for this tick (world units; vx/vy in units per second; facing -1 or 1). */
    target(x, y, t) {
      if (!fin(x) || !fin(y)) te("target x, y must be finite numbers");
      s.tx = x; s.ty = y; const q = t || {};
      if (q.facing !== undefined) { if (q.facing !== 1 && q.facing !== -1) te("facing must be 1 or -1"); s.facing = q.facing; }
      s.vx = num(q.vx, 0); s.vy = num(q.vy, 0);
      return api;
    },
    step,
    /** Run whole fixed ticks for a variable frame dt (accumulator in integer microseconds; at most 8 ticks per call). */
    update(dt) {
      if (!fin(dt) || dt < 0) return 0;
      s.acc = (s.acc || 0) + Math.round(dt * 1e6);
      let n = 0; while (s.acc >= 16667 && n < 8) { s.acc -= 16667; step(); n++; }
      if (n === 8) s.acc = 0;
      return n;
    },
    addZone(def) { const z = makeZone(def, zones.length); if (zones.some((q) => q.id === z.id)) te("duplicate zone id " + z.id); zones.push(z); return api; },
    removeZone(id) { const i = zones.findIndex((z) => z.id === id); if (i >= 0) zones.splice(i, 1); if (s.forced === id) s.forced = null; return api; },
    get zones() { return zones.map((z) => z.id); },
    get zone() { return s.zone; },
    /** Scripted override: this zone wins over every trigger until force(null). */
    force(id) { if (id !== null && !zones.some((z) => z.id === id)) te("unknown zone " + id); s.forced = id; return api; },
    /** Scripted zoom (e.g. tight on a knockdown); null hands zoom back to zones/base. */
    zoomTo(z) { if (z !== null && !(fin(z) && z > 0)) te("zoomTo needs a number > 0 or null"); s.scriptZoom = z; return api; },
    /** Add screen-shake trauma (0..1 total). Render-only: view() and gameplay never see it. */
    shake(amount) { if (!fin(amount) || amount < 0) te("shake amount must be >= 0"); s.trauma = s.trauma + amount > 1 ? 1 : s.trauma + amount; return api; },
    get trauma() { return s.trauma; },
    get blending() { return s.blendFrom !== null; },
    get look() { return { x: s.lookX, y: s.lookY }; },
    /** Logical view (no shake): use for gameplay, culling and triggers. */
    view() { return viewOf(s.x, s.y); },
    /** Render view: logical view + shake offset (+ angle), clamped to stage bounds when shake.inBounds. */
    render() { const c = renderCentre(); const v = viewOf(c.x, c.y); v.shakeX = s.shX; v.shakeY = s.shY; v.angle = s.shA; return v; },
    /** Per-layer draw transforms, back to front by depth: { id, fx, fy, scale, matrix, offsetX, offsetY }. */
    layers(opts) {
      const snap = !!(opts && opts.snap); const c = renderCentre();
      const out = layers.map((l) => {
        const m = layerMatrix(l, c.x, c.y, s.shA, snap);
        return { id: l.id, fx: l.fx, fy: l.fy, fz: l.fz, depth: l.depth, scale: m[0] === m[3] && m[1] === 0 ? m[0] : null, matrix: m };
      });
      return out.sort((a, b) => a.depth - b.depth || (a.id < b.id ? -1 : 1));
    },
    /** Screen point of a world point drawn on layer id (default: the 1x playable plane). */
    toScreen(wx, wy, id) {
      const l = id === undefined ? { fx: 1, fy: 1, fz: 1, ox: 0, oy: 0 } : layers.find((q) => q.id === id) || te("unknown layer " + id);
      const c = renderCentre(); const m = layerMatrix(l, c.x, c.y, s.shA, false);
      return { x: m[0] * wx + m[2] * wy + m[4], y: m[1] * wx + m[3] * wy + m[5] };
    },
    /** World point on the playable plane under a screen point (inverse of toScreen, for pointer picking). */
    toWorld(sx, sy) {
      const c = renderCentre(); const m = layerMatrix({ fx: 1, fy: 1, fz: 1, ox: 0, oy: 0 }, c.x, c.y, s.shA, false);
      const det = m[0] * m[3] - m[1] * m[2]; const dx = sx - m[4], dy = sy - m[5];
      return { x: (m[3] * dx - m[2] * dy) / det, y: (m[0] * dy - m[1] * dx) / det };
    },
    /** Everything mutable, as plain JSON. restore() of it into a camera made with the same options continues byte-identically. */
    snapshot() { return JSON.parse(JSON.stringify({ v: VERSION, s, zones })); },
    restore(snap) {
      if (!snap || snap.v !== VERSION || !snap.s) te("restore needs a snapshot from this version");
      const c = JSON.parse(JSON.stringify(snap));
      for (const k of Object.keys(s)) delete s[k];
      Object.assign(s, c.s);
      zones.length = 0; for (const z of c.zones) zones.push(z);
      events = [];
      return api;
    },
    /** FNV-1a 32-bit hex of the snapshot JSON: a cheap per-tick determinism fingerprint. */
    hash() {
      const str = JSON.stringify({ s, zones });
      let h = 0x811c9dc5;
      for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
      return (h >>> 0).toString(16).padStart(8, "0");
    }
  };
  return api;
}

export default { createCamera, dampY, DEFAULTS, VERSION, NAME, STEP };
