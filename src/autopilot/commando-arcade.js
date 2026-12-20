// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import { UP, DOWN, LEFT, RIGHT, FIRE } from './joystick.js';

const moves = [UP, UP | LEFT, UP | RIGHT, LEFT, RIGHT, DOWN | LEFT, DOWN | RIGHT, DOWN, 0];
const WIDTH = 40, BLOCKED = 65535;
const PINNED_FRAMES = 100; // Two seconds of PAL input.

// Weigh a clear shot against leaving the route. Keep the tighter aim
// of area 3 in area 4, but leave more room to dodge incoming fire.
const shotPriority = [130, 110, 150, 125, 130, 110, 110, 110];
const missPenalty = [5, 6, 7, 7, 5, 6, 6, 6];

function spriteX(read, slot) {
  return read(0x90 + slot) + ((read(0xc0 + slot) & 1) << 8);
}

function soldier(kind) {
  return kind === 5 || kind === 10 || kind === 21 || kind === 23 ||
    kind === 24 || kind === 25 || kind === 27 || kind === 32;
}

// Project the target onto the shot's path in relative motion. Diagonal
// rounds travel six pixels across for four up or down. Allow a little
// room for turning, but favour a clean hit within one round's lifetime.
function intercept(vx, vy, dx, dy, sx, sy, priority, penalty) {
  if ((!vx && !vy) || Math.abs(dx) >= 132 || dy <= -108 || dy >= 42) return 0;
  const bx = Math.sign(vx) * (vy ? 6 : 8) - sx;
  const by = vy * (vx ? 4 : 6) - sy;
  const speed2 = bx * bx + by * by;
  if (!speed2) return 0;
  const time = (dx * bx + dy * by) / speed2;
  if (time <= 0 || time >= 17) return 0;
  const miss = Math.max(Math.abs(dx - bx * time), Math.abs(dy - by * time));
  if (miss >= 23) return 0;
  return priority - miss * penalty - time * 2 - (dy > 10 ? 30 : 0);
}

// Each area supplies its own character map and terrain flags. Flood from
// the gate so the soldier can go round walls, across bridges and back
// onto a route after a dodge or a respawn.
function chart(read, cost, queue) {
  const tiles = read(0x405) << 8, flags = read(13) | read(14) << 8;
  const length = (read(0x403) + 25) * WIDTH;
  cost.fill(BLOCKED);
  let head = 0, tail = 1;
  queue[0] = (read(0x4f3) < 3 ? 0 : 8 * WIDTH) + 20;
  cost[queue[0]] = 0;
  while (head < tail) {
    const cell = queue[head++];
    for (let i = 0; i < 4; i++) {
      const next = cell + (i === 0 ? WIDTH : i === 1 ? -WIDTH : i === 2 ? 1 : -1);
      if (next < 0 || next >= length || cost[next] !== BLOCKED) continue;
      if (next % WIDTH < 1 || next % WIDTH > 38 || (read(flags + read(tiles + next)) & 5)) continue;
      cost[next] = cost[cell] + 1;
      queue[tail++] = next;
    }
  }
}

// Use short, committed crossings where a side step leads into a pit.
// At the bridge rails the safe approach starts below the bank.
function crossing(level, rows, x, y) {
  if (level === 2 && rows === 180 && x < 185) return UP | RIGHT;
  if (level === 7 && rows >= 163) {
    // Line up with the gap between successive gates.
    if (rows > 176) return x < 216 ? RIGHT : UP;
    if (rows === 176 && y > 164) return UP;
    return x > 153 ? LEFT : x < 147 ? RIGHT : UP;
  }
  if (level !== 5) return 0;
  if (rows === 62 && x < 260) return y < 185 && x < 251 ? DOWN : RIGHT;
  if (rows >= 47 && rows <= 49 && x > 100) return LEFT;
  if (rows >= 26 && rows <= 29) return x <= 72 ? UP : y < 185 ? DOWN : LEFT;
  if (rows >= 18 && rows < 26 && x < 74) return UP;
  if (rows >= 10 && rows <= 17 && x < 248) return y < 184 && rows <= 12 ? DOWN : RIGHT;
  return 0;
}

export function createPilot() {
  const cost = new Uint16Array(280 * WIDTH), queue = new Uint16Array(cost.length);
  let area = -1, menu = 0, tap = 0, grenade = 0, reload = 0, last = UP, stalled = 0, previous = -1;
  let position = -1, lives = 0, pushing = 0, blocked = 0, detour = 0, alternate = false;
  return function commando(read) {
    const level = read(0x4f3), rows = read(0x403);
    if (read(0xffff) !== 0x3e || read(0xfffe) !== 0xc7 || !read(0x410) || level > 7) {
      area = -1;
      menu = (menu + 1) % 86;
      return menu < 8 ? 255 ^ FIRE : 255;
    }
    menu = 0;
    if (read(0x3ef1)) {
      pushing = detour = 0;
      return 255;
    }
    const x = spriteX(read, 0), y = read(0x80);
    if (area !== level) {
      chart(read, cost, queue);
      area = level;
      tap = grenade = reload = stalled = 0;
      pushing = detour = 0;
      alternate = false;
      previous = -1;
      last = UP;
    }
    if (reload) reload--;
    if (rows === previous) stalled++;
    else stalled = 0;
    previous = rows;
    const world = rows * 8 + y - 30 - (read(0x402) & 7);
    // A scrolling map can leave the soldier at a fixed screen coordinate.
    // Count only consecutive pushes against the same spot in the world.
    const here = world * 512 + x;
    if (lives !== read(0x410)) {
      lives = read(0x410);
      pushing = detour = 0;
      alternate = false;
    }
    // The opening drop keeps the player fixed at the spawn point
    // before the game accepts movement or fires a round.
    const deploying = rows >= 175 && x === 151 && y === 180 && !read(0x48e) && !read(0x48f);
    if (deploying || y === 255) pushing = detour = 0;
    if (here !== position) pushing = 0;
    if (pushing >= PINNED_FRAMES) {
      blocked = last;
      alternate = !alternate;
      detour = 30;
      pushing = 0;
    }
    position = here;
    const origin = (world >> 3) * WIDTH + ((x - 16) >> 3);
    let best = -Infinity, move = detour ? 0 : UP;
    const gate = rows === 0;
    const fortified = level >= 2 || (level === 1 && gate);
    const priority = gate ? 135 : shotPriority[level];
    const penalty = missPenalty[level];
    // Return to the playfield when pinned against a screen edge.
    const route = stalled > 60 && !gate && x < 26 ? UP | RIGHT
      : stalled > 60 && !gate && x > 322 ? UP | LEFT : crossing(level, rows, x, y);
    let lane = x, rank = Infinity;
    for (let col = 1; col < 38; col++) {
      const cell = Math.max(0, (world >> 3) - 3) * WIDTH + col;
      const px = col * 8 + 20;
      const value = cost[cell] * 5 + Math.abs(px - x);
      if (value < rank) { lane = px; rank = value; }
    }
    for (let i = 0; i < moves.length; i++) {
      const action = moves[i];
      if (detour && (!action || action === blocked)) continue;
      const vx = action & LEFT ? -2 : action & RIGHT ? 2 : 0;
      const vy = action & UP ? -1 : action & DOWN ? 1 : 0;
      let score = last === action ? 5 : 0;
      if (gate) {
        score += (y > 157 ? -vy : y < 145 ? vy : 0) * (fortified ? 95 : 16);
        if (Math.abs(x - 176) > 28) score += Math.sign(176 - x) * vx * 4;
      } else if (Math.abs(lane - x) > 7) score += Math.sign(lane - x) * vx * (stalled > 30 ? 25 : 12);
      const foot = rows * WIDTH + ((y - 30 + 3 * vy) >> 3) * WIDTH + ((x + vx * 2 - 16) >> 3);
      const tile = read((read(0x405) << 8) + foot);
      const terrain = read((read(13) | read(14) << 8) + tile);
      if (level >= 2 && (terrain & 4 || (stalled > 40 && !gate && (terrain & 1)))) continue;
      if (!detour && route === action && route) { move = action; break; }
      for (let t = 2; t <= 14; t += 2) {
        const px = x + vx * t, py = world + vy * t;
        const cell = (py >> 3) * WIDTH + ((px - 16) >> 3);
        if (px < 25 || px > 324 || cost[cell] === BLOCKED || y + vy * t > 190) {
          score -= 150 / t;
          break;
        }
        if (!gate) score += (cost[origin] === BLOCKED ? 0 : cost[origin] - cost[cell]) - vy * 2;
      }
      let aim = 0;
      for (let s = 5; s < 16; s++) {
        const kind = read(0x48d + s);
        if (!kind || kind === 22 || kind === 12 || read(0x80 + s) === 255) continue;
        const dx = spriteX(read, s) - x, dy = read(0x80 + s) - y;
        const sx = (read(0x46d + s) << 24) >> 24, sy = (read(0x47d + s) << 24) >> 24;
        const bullet = kind === 8 || kind === 9 || (level >= 4 && kind === 33) || (kind === 11 && !fortified);
        if (fortified && (kind === 11 || (level === 5 && kind === 28))) continue;
        if (level >= 4 && gate && dy < 0 && kind === 27 && Math.abs(dx) < 17 && action === UP) score += 70;
        // Pick one clear shot. A crowd must not outweigh an incoming
        // bullet. Resume the route if a target holds us up behind cover.
        if (gate ? level === 4 && kind === 27 : soldier(kind)) {
          if (gate || stalled < 40) {
            aim = Math.max(aim, intercept(vx, vy, dx, dy, sx, sy, priority, penalty));
          }
        } else if ((gate || kind !== 6) && !bullet && action && Math.abs(dx) < 120 && Math.abs(dy) < 98) {
          const ax = Math.sign(vx);
          if (dx * ax + dy * vy > 0 && Math.abs(dx * vy - dy * ax) < 15) {
            score += Math.max(0, (gate ? 72 : 45) - (Math.abs(dx) + Math.abs(dy)) * 0.37);
          }
        }
        if (Math.abs(dx) > 80 || Math.abs(dy) > 70) continue;
        const radius = bullet ? 18 : fortified ? 26 : 21;
        const weight = bullet ? ((level === 1 || level === 5) && gate ? 1 : 5) : 10;
        for (let t = 2; t <= 18; t += 2) {
          const gap = Math.max(Math.abs(dx + (sx - vx) * t), Math.abs(dy + (sy - vy) * t));
          if (gap < radius) score -= ((fortified ? 27 : 24) - gap) * (20 - t) / weight;
        }
      }
      score += aim;
      if (detour) {
        // Turn away from the obstacle. Alternate sides if pushing
        // straight up or down. Incoming rounds can still force a dodge.
        let turn = UP;
        if (blocked & (UP | DOWN)) {
          turn = blocked & RIGHT ? LEFT : blocked & LEFT ? RIGHT : alternate ? LEFT : RIGHT;
        }
        if (action === turn) score += 180;
        if (action & blocked) score -= 70;
      } else if (level >= 2 && !gate && stalled > 120 && Math.abs(lane - x) > 7) {
        // Commit to a passable lane when pinned behind a pillbox.
        score += Math.sign(lane - x) * vx * 1500 - Math.abs(vy) * 500;
      }
      if ((level === 1 || level === 4 || level === 5) && gate) {
        // Fire up the centre from below the first line of trenches.
        if (y > 172) score -= vy * 180;
        if (action === UP) score += level === 1 ? 30 : 85;
        if (x > 208 || x < 150) score += Math.sign(179 - x) * vx * (level === 1 ? 40 : 72);
      }
      if (score > best) { best = score; move = action; }
    }
    if (detour) detour--;
    pushing = move ? (move === last ? pushing + 1 : 1) : 0;
    last = move;
    if (!reload && read(0x4ff) && move === UP && (rows < 6 || rows % 36 === 12)) {
      grenade = 32;
      reload = 220;
    }
    // Space out single shots on the two later pillbox approaches.
    const cadence = level === 5 ? 4 : level === 4 || level === 6 ? 7 : 5;
    tap = (tap + 1) % cadence;
    if (grenade) {
      grenade--;
      tap = 3;
      return 255 ^ (move | FIRE);
    }
    return 255 ^ (move | (tap < 2 ? FIRE : 0));
  };
}
