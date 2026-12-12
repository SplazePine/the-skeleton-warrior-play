// Hand-Painted Gothic skin for UI System v3 (createUI3). Paints ONLY at the coordinates ui.layout() returns; never calls ui.draw().
// Weathered wrought iron + tarnished brass frames, rivets, obsidian-glass / parchment backing, tier-gilded badges, tabular ivory digits.
export const TIER_LOOK = {
  Scrap: { a: "#6f6a66", b: "#3a3532", ink: "#e8e0d4", glow: "rgba(160,150,140,0.5)" },
  Honed: { a: "#d6dde6", b: "#7d8794", ink: "#141820", glow: "rgba(200,220,255,0.6)" },
  Mastered: { a: "#f1cf74", b: "#8a6420", ink: "#22160a", glow: "rgba(255,210,110,0.7)" },
  Legendary: { a: "#fff0b0", b: "#e0781c", ink: "#2a1004", glow: "rgba(255,170,60,0.95)" }
};
export function makeGothic(ctx) {
  const rivet = (x, y) => { const g = ctx.createRadialGradient(x - 1, y - 1, 0, x, y, 3.2); g.addColorStop(0, "#e9d29a"); g.addColorStop(0.5, "#8a6a34"); g.addColorStop(1, "#2a1e10"); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 3.2, 0, 7); ctx.fill(); };
  function frame(x, y, w, h, o = {}) { const a = o.alpha === undefined ? 1 : o.alpha; ctx.save(); ctx.globalAlpha = a;
    const bg = ctx.createLinearGradient(0, y, 0, y + h); if (o.parchment) { bg.addColorStop(0, "#2a2018"); bg.addColorStop(0.5, "#1c1510"); bg.addColorStop(1, "#120d0a"); } else { bg.addColorStop(0, "rgba(22,18,30,0.92)"); bg.addColorStop(1, "rgba(8,6,12,0.94)"); }
    ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(x, y, w, h, o.r || 4); ctx.fill();
    if (o.parchment) { ctx.globalAlpha = a * 0.08; ctx.fillStyle = "#e8d2a0"; for (let i = 0; i < 18; i++) ctx.fillRect(x + ((i * 97) % w), y + ((i * 53) % h), 40, 1); ctx.globalAlpha = a; }
    const sheen = ctx.createLinearGradient(x, y, x, y + h * 0.5); sheen.addColorStop(0, "rgba(180,190,255,0.10)"); sheen.addColorStop(1, "rgba(180,190,255,0)"); ctx.fillStyle = sheen; ctx.fillRect(x + 2, y + 2, w - 4, h * 0.5);
    ctx.strokeStyle = "#07060a"; ctx.lineWidth = 4; ctx.beginPath(); ctx.roundRect(x, y, w, h, o.r || 4); ctx.stroke();
    const br = ctx.createLinearGradient(x, y, x + w, y + h); br.addColorStop(0, o.gold ? "#e8c070" : "#8c7448"); br.addColorStop(0.5, o.gold ? "#a07428" : "#4a3c26"); br.addColorStop(1, o.gold ? "#f0d488" : "#7a6440"); ctx.strokeStyle = br; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(x + 1, y + 1, w - 2, h - 2, o.r || 4); ctx.stroke();
    if (o.rivets !== false) { rivet(x + 5, y + 5); rivet(x + w - 5, y + 5); rivet(x + 5, y + h - 5); rivet(x + w - 5, y + h - 5); }
    if (o.filigree) { ctx.strokeStyle = "rgba(200,160,90,0.55)"; ctx.lineWidth = 1.5; for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) { ctx.beginPath(); ctx.moveTo(cx + sx * 10, cy + sy * 30); ctx.quadraticCurveTo(cx + sx * 10, cy + sy * 10, cx + sx * 30, cy + sy * 10); ctx.moveTo(cx + sx * 16, cy + sy * 22); ctx.arc(cx + sx * 20, cy + sy * 20, 4, 0, 7); ctx.stroke(); } }
    ctx.restore(); }
  function text(s, x, y, o = {}) { ctx.save(); ctx.globalAlpha = o.alpha === undefined ? 1 : o.alpha; ctx.font = o.font || "bold 15px Georgia"; ctx.textAlign = o.align || "left"; ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "rgba(0,0,0,0.85)"; ctx.fillText(s, x + 1.5, y + 2); ctx.fillStyle = o.color || "#f2ead8"; ctx.fillText(s, x, y); ctx.restore(); }
  function glyphs(item, o = {}) { ctx.save(); ctx.globalAlpha = item.alpha === undefined ? 1 : item.alpha; ctx.font = o.font || "bold 20px Georgia"; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    for (const g of item.glyphs) { const cx = g.x + g.w / 2; ctx.fillStyle = "rgba(0,0,0,0.9)"; ctx.fillText(g.ch, cx + 1.5, item.y + 2); ctx.fillStyle = o.color || "#f6edd6"; ctx.fillText(g.ch, cx, item.y); } ctx.restore(); }
  function liquid(x, y, w, h, frac, c0, c1, t, alpha, beat) { ctx.save(); ctx.globalAlpha = alpha; const fw = Math.max(0, Math.min(1, frac)) * w;
    const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, c0); g.addColorStop(1, c1); ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(x, y, fw, h, 3); ctx.fill();
    if (fw > 6) { ctx.fillStyle = "rgba(255,255,255,0.22)"; ctx.fillRect(x + 2, y + 2, fw - 4, 2); const sx = x + ((t * 1.4) % (fw + 40)) - 20; const s = ctx.createLinearGradient(sx - 20, 0, sx + 20, 0); s.addColorStop(0, "rgba(255,255,255,0)"); s.addColorStop(0.5, "rgba(255,255,255,0.18)"); s.addColorStop(1, "rgba(255,255,255,0)"); ctx.fillStyle = s; ctx.fillRect(Math.max(x, sx - 20), y, Math.min(40, fw), h);
      ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.beginPath(); ctx.ellipse(x + fw - 2, y + h / 2 + Math.sin(t * 0.15) * 1.5, 2, h / 2 - 1, 0, 0, 7); ctx.fill(); }
    if (beat) { ctx.globalAlpha = alpha * beat; ctx.strokeStyle = "rgba(255,60,50,0.95)"; ctx.lineWidth = 2 + 3 * beat; ctx.shadowColor = "#ff3020"; ctx.shadowBlur = 14 * beat; ctx.beginPath(); ctx.roundRect(x - 3, y - 3, w + 6, h + 6, 4); ctx.stroke(); }
    ctx.restore(); }
  function badge(x, y, tier, alpha, scale = 1) { const L = TIER_LOOK[tier] || TIER_LOOK.Scrap; ctx.save(); ctx.font = "bold " + Math.round(11 * scale) + "px Georgia"; const w = Math.max(62 * scale, ctx.measureText(tier.toUpperCase()).width + 22 * scale), h = 18 * scale; ctx.globalAlpha = alpha;
    if (tier === "Legendary" || tier === "Mastered") { ctx.shadowColor = L.glow; ctx.shadowBlur = tier === "Legendary" ? 14 : 8; }
    const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, L.a); g.addColorStop(1, L.b); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w - 6 * scale, y + h / 2); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x + 6 * scale, y + h / 2); ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0; ctx.strokeStyle = "rgba(10,6,4,0.8)"; ctx.lineWidth = 1.2; ctx.stroke(); ctx.fillStyle = L.ink; ctx.font = "bold " + Math.round(11 * scale) + "px Georgia"; ctx.textAlign = "center"; ctx.fillText(tier.toUpperCase(), x + w / 2, y + h - 5 * scale); ctx.restore(); }
  function button(x, y, w, h, label, o = {}) { const hot = o.hover || o.pressed; ctx.save(); ctx.globalAlpha = o.alpha === undefined ? 1 : o.alpha; if (o.pressed) ctx.translate(0, 2);
    const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, hot ? "#4a3a22" : "#2a2230"); g.addColorStop(1, hot ? "#22180c" : "#120e16"); ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(x, y, w, h, o.round ? h / 2 : 6); ctx.fill();
    ctx.strokeStyle = hot ? "#f2cf7a" : "#8c7448"; ctx.lineWidth = hot ? 2.5 : 1.8; if (hot) { ctx.shadowColor = "rgba(255,200,100,0.7)"; ctx.shadowBlur = 12; } ctx.stroke(); ctx.shadowBlur = 0;
    if (!o.round) { rivet(x + 6, y + h / 2); rivet(x + w - 6, y + h / 2); }
    ctx.fillStyle = "rgba(0,0,0,0.8)"; ctx.font = o.font || "bold 15px Georgia"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(label, x + w / 2 + 1, y + h / 2 + 2); ctx.fillStyle = o.disabled ? "#7c705c" : hot ? "#ffe9b0" : "#e9dcb4"; ctx.fillText(label, x + w / 2, y + h / 2); ctx.restore(); }
  return { frame, text, glyphs, liquid, badge, button, rivet };
}
