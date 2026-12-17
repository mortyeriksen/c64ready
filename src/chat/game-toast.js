// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen
// Paint the active C64 notification before WebRTC encodes the picture.
// Keep type readable at 384×272 and leave the player's buttons off the video.
import { KIND_ICONS, SWEEP_POINTS } from '../achievements/toast.js';

const H = 24, MAX = 264, LEFT = 26;
const FONT = '8px "Share Tech Mono", monospace';
const TITLE = 'bold 9px "Share Tech Mono", monospace';
const unit = v => Math.min(1, Math.max(0, v));
const ease = v => 1 - (1 - unit(v)) ** 3;

function round(g, x, y, w, h, r) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}
function fit(g, text, width) {
  if (g.measureText(text).width <= width) return text;
  let lo = 0, hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >>> 1;
    if (g.measureText(text.slice(0, mid) + '…').width <= width) lo = mid;
    else hi = mid - 1;
  }
  return text.slice(0, lo) + '…';
}
function surface() {
  const canvas = document.createElement('canvas');
  canvas.width = MAX;
  canvas.height = H;
  return canvas.getContext('2d');
}

export function gameToast() {
  const face = surface(), words = surface();
  let shownAt, gold, palette, art, sweep, back, width, badgeWidth, titleWidth, letter;
  let numberWidth, detail, stamped, changedAt, baseline;

  function prepare(t, now) {
    shownAt = t.shownAt;
    gold = t.gold;
    palette = t.palette();
    changedAt = gold && !t.still ? now : t.shownAt;
    art = null;
    if (gold && t.art && new URL(t.art, location.href).origin === location.origin) {
      art = new Image();
      art.crossOrigin = 'anonymous';
      art.src = t.art;
    }
    sweep = face.createLinearGradient(0, 0, 62, 16);
    sweep.addColorStop(0, 'transparent');
    sweep.addColorStop(0.5, gold ? palette.highlight : palette.ink);
    sweep.addColorStop(1, 'transparent');
    back = face.createLinearGradient(0, 0, 52, 52);
    back.addColorStop(0, palette.bronze);
    back.addColorStop(0.5, palette.highlight);
    back.addColorStop(1, palette.gold);
  }

  // Lay out only when a label, rank or counter changes. Reserve room for
  // the last digit from the start so the chip stays still as it counts.
  function paint(t) {
    const p = palette, g = face, w = words;
    detail = t.detail;
    const badge = t.badge;
    stamped = !!t.stamp;
    w.font = TITLE;
    const heading = t.value ? t.title + ': ' : t.title;
    letter = w.measureText('0').width;
    badgeWidth = badge ? Math.ceil(w.measureText(stamped ? badge : '+' + t.points).width) + 7 : 0;
    const padding = LEFT + 6 + (badgeWidth ? badgeWidth + 6 : 0);
    const available = MAX - padding;
    numberWidth = Math.min(available / 2, Math.ceil(t.digits * letter));
    const label = fit(w, heading, available - numberWidth);
    titleWidth = Math.ceil(w.measureText(label).width);
    w.font = FONT;
    const line = fit(w, detail, available);
    width = Math.min(MAX, padding + Math.ceil(Math.max(titleWidth + numberWidth, w.measureText(line).width)));

    g.clearRect(0, 0, MAX, H);
    round(g, 0.5, 0.5, width - 1, H - 1, 3);
    g.fillStyle = p.panel;
    g.fill();
    const light = g.createLinearGradient(0, 0, 0, H * 0.7);
    light.addColorStop(0, p.ink);
    light.addColorStop(1, 'transparent');
    g.fillStyle = light;
    g.globalAlpha = 0.16;
    g.fill();
    g.globalAlpha = 1;
    g.strokeStyle = p.edge;
    g.stroke();
    if (p.grid) {
      g.fillStyle = p.grid;
      for (let x = 19; x < width; x += 19) g.fillRect(x, 1, 1, H - 2);
      g.fillRect(1, 19, width - 2, 1);
    }

    // Same inset tile and two-tone pixel mask as the player's card.
    round(g, 2.5, 2.5, 19, 19, 2);
    g.fillStyle = g.strokeStyle = p.ink;
    g.globalAlpha = 0.18;
    g.fill();
    g.globalAlpha = 0.45;
    g.stroke();
    const rows = KIND_ICONS[t.crown || (gold && t.kind === 'score') ? 'crown' : t.kind];
    for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) {
      const pixel = rows[y][x];
      if (pixel === '.') continue;
      g.globalAlpha = pixel === '+' ? 0.5 : 1;
      const a = Math.round(x * 1.6), b = Math.round(y * 1.6);
      g.fillRect(4 + a, 4 + b, Math.round((x + 1) * 1.6) - a, Math.round((y + 1) * 1.6) - b);
    }
    g.globalAlpha = 1;
    w.clearRect(0, 0, MAX, H);
    baseline = line ? 10 : 15;
    w.font = TITLE;
    w.fillStyle = p.title;
    w.fillText(label, LEFT, baseline);
    if (line) {
      w.font = FONT;
      w.fillStyle = p.text;
      const rank = t.rank && line === detail ? t.rank : '';
      const body = rank ? line.slice(0, -rank.length) : line;
      w.fillText(body, LEFT, 19);
      if (rank) {
        w.fillStyle = p.ink;
        w.fillText(rank, LEFT + w.measureText(body).width, 19);
      }
    }
  }

  function draw(ctx, t, place, now) {
    const changed = shownAt !== t.shownAt || gold !== t.gold;
    if (changed) prepare(t, now);
    if (changed || detail !== t.detail || stamped !== !!t.stamp) paint(t);
    const badge = t.badge;
    const age = t.still ? Infinity : now - t.shownAt;
    const elapsed = t.still ? Infinity : now - changedAt;
    const enter = ease(age / 260), exit = t.leaving ? unit((now - t.leaving) / 260) ** 2 : 0;
    const x = 5 + Math.round((ctx.canvas.width - width - 10) * place.x);
    const y = (place.y ? ctx.canvas.height - H - 5 : 5) + (place.y ? 1 : -1) * Math.round((1 - enter + exit) * 30);
    const hit = t.hit ? Math.max(0, now - t.hit) : Infinity;
    const spin = t.spin && now - t.spin < 560 ? Math.cos((now - t.spin) * Math.PI / 280) : 1;
    const turn = !t.turn ? 1 : gold ? ease(elapsed / 360) : 1 - unit((now - t.turn) / 170) ** 2;
    const pop = hit < 520 ? 1 + 0.16 * Math.sin(Math.PI * ease(hit / 520)) : 1;
    const p = palette;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (t.shower?.isConnected) ctx.drawImage(t.shower, 0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.translate(x + width / 2, y + H / 2);
    if (hit < 790) {
      ctx.strokeStyle = p.ink;
      for (let i = 0; i < (gold ? 2 : 1); i++) {
        const progress = ease((hit - i * 140) / 650);
        const a = width * (1 + 0.45 * progress), b = H * (1 + 1.2 * progress);
        ctx.globalAlpha = 1 - progress;
        round(ctx, -a / 2, -b / 2, a, b, 3);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = enter * (1 - exit);
    ctx.scale(Math.max(0.001, Math.abs(spin) * turn * pop), pop);
    ctx.translate(-width / 2, -H / 2);
    const glow = t.kind === 'notice' && age > 600 && age < 2800;
    ctx.shadowColor = glow ? p.ink : p.edge;
    ctx.shadowBlur = glow ? 5 + 9 * Math.sin((age - 600) * Math.PI / 1100) ** 2 : 4;
    ctx.drawImage(face.canvas, 0, 0);
    ctx.shadowBlur = 0;
    if (spin < 0) {
      ctx.fillStyle = back;
      round(ctx, 0, 0, width, H, 3);
      ctx.fill();
      ctx.restore();
      return;
    }
    if (art?.naturalWidth) {
      ctx.fillStyle = p.panel;
      ctx.fillRect(3, 3, 18, 18);
      ctx.drawImage(art, 3, 3, 18, 18);
    }
    const alpha = ctx.globalAlpha;
    // Flip the cached title one letter at a time, then use a single blit.
    if (elapsed < 460 + titleWidth / letter * 32) {
      for (let i = 0; i * letter < titleWidth; i++) {
        const f = ease((elapsed - 200 - i * 32) / 260);
        if (!f) break;
        const start = LEFT + Math.round(i * letter), size = LEFT + Math.round((i + 1) * letter) - start;
        ctx.globalAlpha = alpha * f;
        ctx.drawImage(words.canvas, start, baseline - 9, size, 11, start, baseline - 9, size, 11 * f);
      }
      ctx.globalAlpha = alpha * ease((age - 350) / 300);
      if (detail) ctx.drawImage(words.canvas, 0, 12, width, 11, 0, 12, width, 11);
      ctx.globalAlpha = alpha;
    } else ctx.drawImage(words.canvas, 0, 0);
    if (numberWidth) {
      ctx.font = TITLE;
      ctx.textAlign = 'right';
      ctx.fillStyle = p.ink;
      ctx.fillText(t.value, LEFT + titleWidth + numberWidth, baseline, numberWidth);
    }
    const bx = width - 6 - badgeWidth / 2;
    if (badge && (!gold || stamped)) {
      const since = t.still ? Infinity : Math.max(0, now - (stamped ? t.stamp : t.pop));
      const zoom = stamped ? 1 + 1.6 * (1 - ease(since / 280)) :
        t.pop && since < 320 ? 1 + 0.35 * Math.sin(Math.PI * ease(since / 320)) : 1;
      ctx.save();
      ctx.translate(bx, H / 2);
      ctx.scale(zoom, zoom);
      if (stamped) ctx.rotate(-Math.PI / 18);
      round(ctx, -badgeWidth / 2, -5, badgeWidth, 10, stamped ? 2 : 5);
      ctx.fillStyle = ctx.strokeStyle = p.ink;
      if (stamped) ctx.stroke();
      else ctx.fill();
      ctx.fillStyle = stamped ? p.ink : p.button;
      ctx.font = TITLE;
      ctx.textAlign = 'center';
      ctx.fillText(badge, 0, 3, badgeWidth - 4);
      ctx.restore();
    }
    const shine = gold ? (t.hit ? hit % 2200 / 2200 : 1) : (now - (t.stamp || t.pop)) / 700;
    if ((gold || t.stamp || (t.pop && t.points >= SWEEP_POINTS)) && shine >= 0 && shine < 1) {
      ctx.save();
      round(ctx, 0, 0, width, H, 3);
      ctx.clip();
      ctx.globalAlpha = alpha * 0.32;
      ctx.translate((width + 70) * shine - 70, 0);
      ctx.fillStyle = sweep;
      ctx.fillRect(0, 0, 70, H);
      ctx.restore();
    }
    if (hit < 380) {
      ctx.globalAlpha = alpha * (1 - ease(hit / 380));
      ctx.fillStyle = p.highlight;
      ctx.fillRect(0, 0, width, H);
    }
    ctx.globalAlpha = alpha * 0.75;
    ctx.fillStyle = p.ink;
    ctx.fillRect(1, H - 2, Math.round((width - 2) * t.remaining(now)), 1);
    if (t.spark?.canvas.isConnected) {
      const size = Math.round(t.spark.size * ctx.canvas.width);
      ctx.drawImage(t.spark.canvas, Math.round(bx - size / 2), Math.round((H - size) / 2), size, size);
    }
    ctx.restore();
  }
  return draw;
}
