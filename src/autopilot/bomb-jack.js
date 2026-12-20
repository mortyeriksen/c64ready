// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import { UP, LEFT, RIGHT, FIRE } from './joystick.js';

// The character map marks platforms with $ff. Walk to a gap before
// jumping so Jack doesn't keep hitting the underside of the same ledge.
function openSide(read, x, y, targetY) {
  if (x <= 36 || x >= 234) return 0;
  const column = (x - 12) >> 3;
  for (let row = (y - 51) >> 3; row >= 1 && row * 8 + 50 > targetY; row--) {
    const start = 0x5000 + row * 40;
    if (read(start + column) !== 255) continue;
    let a = column, b = column;
    while (a > 1 && read(start + a) === 255) a--;
    while (b < 29 && read(start + b) === 255) b++;
    return a < 2 || (b <= 28 && column - a > b - column) ? RIGHT : LEFT;
  }
  return 0;
}

// Compare the planned stick movement with short evasive moves. Count
// frames to contact first, then prefer the widest clearance on a tie.
function clearance(read, previous, x, y, velocity, action, ground, horizon) {
  const vx = action & LEFT ? -2 : action & RIGHT ? 2 : 0;
  const vy = action & FIRE ? (ground ? -6 : 0) : ground ? 0 : velocity;
  let safe = horizon + 1;
  for (let i = 0; i < 7; i++) {
    const kind = read(0x3880 + i);
    if (!kind || (kind >= 7 && kind !== 11)) continue;
    const ex = read(0x3887 + i * 2), ey = read(0x3888 + i * 2);
    if (ey < 48 || Math.abs(ex - x) > 68 || Math.abs(ey - y) > 108) continue;
    // Discard large jumps when a sprite slot is reused.
    const mx = ex - previous[i * 2], my = ey - previous[i * 2 + 1];
    const sx = Math.abs(mx) <= 6 ? mx / 2 : 0;
    const sy = Math.abs(my) <= 9 ? my / 2 : 0;
    for (let t = 1; t <= horizon; t++) {
      const px = Math.max(34, Math.min(236, x + vx * t));
      const py = Math.max(61, Math.min(221, y + vy * t));
      const dx = Math.abs(px - ex - sx * t), dy = Math.abs(py - Math.min(222, ey + sy * t));
      if (dx < 20 && dy < 17) {
        safe = Math.min(safe, t + Math.max(dx / 20, dy / 17));
        break;
      }
    }
  }
  return safe;
}

const dodges = [LEFT, RIGHT, 0, UP | FIRE, LEFT | UP | FIRE, RIGHT | UP | FIRE];

function avoid(read, previous, x, y, velocity, action, ground, canTap) {
  if (read(0x11ed)) return action;
  // At the top ledge the next tap can change clearance within two
  // frames. On the ground, look further ahead for falling robots.
  const horizon = y <= 77 ? 2 : ground && !(action & FIRE) ? 16 : 8;
  let best = clearance(read, previous, x, y, velocity, action, ground, horizon);
  if (best >= horizon + 1) return action;
  let choice = action;
  for (let i = 0; i < dodges.length; i++) {
    let dodge = dodges[i];
    if (dodge & FIRE) {
      if (!canTap) continue;
      if (!ground) dodge &= ~UP;
    }
    const score = clearance(read, previous, x, y, velocity, dodge, ground, horizon);
    if (score > best) { best = score; choice = dodge; }
    if (best >= horizon + 1) break;
  }
  return choice;
}

const FROZEN = 7, POWER = 8, BONUS = 10;

// P and B bounce. While powered, visit each remaining transformed
// enemy, favouring nearby groups and finishing the current approach.
function pickup(read, x, y, current) {
  let chosen = -1, best = Infinity;
  for (let i = 0; i < 7; i++) {
    const kind = read(0x3880 + i), cy = read(0x3888 + 2 * i);
    if (cy < 48 || cy > 230) continue;
    if (kind === POWER) return i;
    if (kind !== BONUS && !(kind === FROZEN && read(0x11ed))) continue;
    const dx = read(0x3887 + 2 * i) - x;
    const cost = Math.abs(dx) + Math.abs(cy - y) * 0.9 - (i === current ? 32 : 0) + (kind === BONUS ? 480 : 0);
    if (cost < best) { best = cost; chosen = i; }
  }
  return chosen;
}

function pursue(read, x, y, ground, dx, dy, rising) {
  const side = dx < -4 ? LEFT : dx > 4 ? RIGHT : 0;
  if (read(0x150e) === 3 && read(0x11ed) && x <= 105 && y + dy < 90) {
    if (y <= 72) return side | FIRE;
    if (x > 42) return LEFT;
    return ground ? UP | FIRE : UP;
  }
  if (read(0x150e) === 3 && y >= 183 && y + dy < y - 12) {
    const column = x > 134 ? 170 : 100;
    if (Math.abs(x - column) > 2) return x > column ? LEFT : RIGHT;
    return ground ? UP | FIRE : UP;
  }
  if (read(0x150e) === 2 && y + dy < 90 && y >= 89) {
    if (y > 130 && x < 116) return RIGHT;
    if (x < 94) return RIGHT;
    if (x > 144) return LEFT;
    return ground ? UP | FIRE : UP;
  }
  if (dy < -14 && read(0x150e) === 1 && y > 146 && y + dy < 146) {
    const column = x < 75 ? 34 : x > 180 ? 236 : 96;
    if (Math.abs(x - column) > 2) return x > column ? LEFT : RIGHT;
    return ground ? UP | FIRE : UP;
  }
  if (dy < -10 && (ground || rising || y >= 200)) {
    const runway = openSide(read, x, y, y + dy);
    if (runway) return runway;
    if (x <= 36 || x >= 234) return ground ? UP | FIRE : UP;
  }
  if (ground) {
    if (dy < -10) {
      return UP | FIRE | side;
    }
    if (dy > 12 && Math.abs(dx) < 14) return x < 135 ? LEFT : RIGHT;
    return side;
  }
  if (rising && dy < -9) return UP | side;
  if (!rising && dy < -18) return side;
  return side | (dy < 7 && Math.abs(dx) > 6 ? FIRE : 0);
}

// One controller per handover. All state is private to the stick.
// Positions are in sprite pixels. The pilot never writes to game memory.
export function createPilot({ chasePickups = true } = {}) {
  let retry = 0, wait = 0, unchanged = 0;
  let aim = 0, lift = 0, fire = 0, cooldown = 0, think = 0, direction = 0, idle = 0, target = -1;
  let lastX = 0, lastY = 0, stuck = 0, escape = 0, drop = 0, progress = 0, remaining = 0;
  const previous = new Uint8Array(28);
  let previousY = 0, pressed = false, coin = -1, edge = 0, shelf = 0;
  function pilot(read) {
    // The title IRQ accepts Fire. Leave the stick neutral during loading,
    // death animations and board changes.
    if (read(0x315) !== 0x16 || read(0x314) !== 0x2d || read(0x1be6) || read(0x1e94)) {
      if (read(0x315) === 0x16 && read(0x1be6) && !wait && remaining < 21) {
        retry = (retry + 1) % 5;
        wait = 6 + retry * 4;
      }
      lift = drop = progress = fire = cooldown = direction = think = escape = stuck = 0;
      if (previousY) previous.fill(0);
      previousY = 0;
      pressed = false;
      coin = target = -1;
      unchanged = 0;
      if (read(0x315) === 9 && read(0x314) === 0x8c) {
        wait = 0;
        idle = (idle + 1) % 65;
        if (idle >= 25 && idle < 31) return 0xff ^ FIRE;
      }
      return 0xff;
    }
    idle = 0;
    // Let Jack drop from the spawn point before trying a different
    // approach on the next life.
    if (wait) {
      if (read(0x3372) !== 134 || read(0x3373) !== 119) wait--;
      return 0xff;
    }
    if (cooldown) cooldown--;
    if (lift) lift--;
    // Check platform edges every two PAL frames and re-evaluate free
    // movement every five. The stick and Fire have independent holds.
    unchanged++;
    const goal = chasePickups ? pickup(read, read(0x3372), read(0x3373), coin) : -1;
    if (goal !== coin) {
      coin = goal;
      edge = 0;
      think = lift = fire = escape = drop = progress = unchanged = stuck = 0;
    }
    if (!think) {
      think = 5;
      const x = read(0x3372), y = read(0x3373), ground = read(0x3376) === 1;
      if (x === lastX && y === lastY) stuck++; else stuck = 0;
      const rising = y < lastY;
      lastX = x;
      lastY = y;
      // The first pickup starts the chain. The game marks its next
      // surviving link with a 2 in the bomb map, even after a detour.
      let count = 0, lit = -1;
      let best = Infinity, next = -1, dx = 0, dy = 0;
      for (let i = 0; i < 24; i++) {
        const addr = read(0x5400 + i * 2) | read(0x5401 + i * 2) << 8;
        if (addr < 0x400 || addr >= 0x400 + 40 * 25 || !read(addr)) continue;
        count++;
        const bx = 20 + ((addr - 0x400) % 40) * 8;
        const by = 47 + Math.floor((addr - 0x400) / 40) * 8;
        const d = bx - x, h = by - y;
        let cost = Math.abs(d) + Math.abs(h) * 0.8;
        if (i === target) cost -= 24;
        if (Math.abs(h) < 10) cost -= 24;
        if (read(addr) === 2) { lit = i; cost = -Infinity; }
        if (cost < best) { best = cost; next = i; dx = d; dy = h; }
      }

      if (remaining === count) progress++; else progress = unchanged = 0;
      remaining = count;
      target = next;
      if (target < 0 && coin < 0) {
        direction = lift = fire = 0;
        return 0xff;
      }

      // Use the geometry of the opening boards while the approach
      // makes progress. Give a detour around the bird extra time.
      let action = -1;
      const round = read(0x150e);
      const detour = round === 1 && (lit === 10 || lit === 5);
      if (coin >= 0) {
        dx = read(0x3887 + coin * 2) - x;
        dy = read(0x3888 + coin * 2) - y;
      }
      if (round === 4) {
        // Land on the inner bomb of the lower left shelf to start the chain.
        if (coin < 0 && count === 24 && !ground && y < 173) action = x > 84 ? LEFT : x < 80 ? RIGHT : 0;
        else action = galleries(read, x, y, dx, dy, ground, rising, coin < 0 ? lit : -1);
      } else if (coin >= 0) {
        if (round === 3 && read(0x11ed) && x <= 78 && y < 205 && y + dy > 217) action = x > 34 ? LEFT : 0;
        else if (round === 1 && lit === 16 && x === 236 && y < 152) action = 0;
        else if (round === 1 && lit === 17 && x === 236) action = 0;
        else if (round === 1 && lit === 10 && x === 236 && y > 143) action = ground ? UP | FIRE : UP;
        else if (round === 1 && y >= 165 && x < 146 && x + dx > 174 && y + dy >= 190) {
          // Get underneath the right shelf before the bonus bounces back.
          action = y < 212 && x >= 116 ? 0 : RIGHT;
        } else {
          if (edge && (y > shelf + 6 || dy < 8)) edge = 0;
          if (!edge && ground && dy > 12) {
            shelf = y;
            edge = dx < 0 ? LEFT : RIGHT;
          }
          if (edge && x <= 36) edge = ground ? RIGHT : 0;
          if (edge && x >= 234) edge = ground ? LEFT : 0;
          action = edge || pursue(read, x, y, ground, dx, dy, rising);
        }
      } else if (unchanged < (round === 3 && lit === 4 ? 340 : detour ? 265 : 160)) {
        if (lit >= 0 || count === 24) {
          if (round === 1) action = pyramid(lit, x, y, ground, read);
          if (round === 2) action = temple(lit, x, y, ground, rising, read);
          if (round === 3) action = castle(lit, x, y, ground, read, previous, chasePickups);
        } else if (round === 2 && ground && y === 125 && x <= 181 && dx > 0 && dy < -40) {
          action = UP | FIRE | RIGHT;
        }
      }
      if (action >= 0) {
        direction = action & (LEFT | RIGHT | UP);
        lift = 0;
        // Repeated short taps arrest a fall and let Jack glide.
        if (!cooldown && (action & FIRE)) { fire = 2; cooldown = 4; }
        think = 2;
      } else {
        // The pyramid has three clear lanes to the top row.
        let runway = 0;
        if (read(0x150e) === 1 && dy < -60 && y + dy <= 56 && y > 110) {
          const edge = x + dx >= 177 ? 236 : x < 70 ? 34 : 115;
          if (edge === 115 ? Math.abs(x - edge) > 5 : x !== edge) {
            runway = edge < x ? LEFT : RIGHT;
            dx = edge - x;
            dy = 0;
          } else dx = 0;
        }
        if (ground && dy < -12 && Math.abs(dx) < 52) runway = openSide(read, x, y, y + dy);
        if (progress > 24 || stuck >= 5) { escape = 8; progress = stuck = 0; drop = 0; }
        let side = dx < -4 ? LEFT : dx > 4 ? RIGHT : 0;
        if (escape) { escape--; side = x > 135 ? LEFT : RIGHT; }
        if (!ground) drop = 0;
        if (!escape && ground && dy > 10 && !drop) drop = Math.abs(dx) > 15 ? side : x > 135 ? LEFT : RIGHT;
        if (drop) side = drop;
        if (runway && !escape) side = runway;
        // Under the temple, take the outside lanes back up.
        if (read(0x150e) === 2 && y > 190 && !read(0x337a)) {
          if (x > 34 && x < 236) {
            runway = side = x < 135 ? LEFT : RIGHT;
            escape = 0;
          } else {
            dx = 0;
            dy = -145;
            runway = 0;
          }
        }
        direction = side;
        if (!cooldown && ground && (Math.abs(dx) < 52 || escape) && (!runway || escape) && (dy < -12 || escape)) {
          fire = 6;
          cooldown = 21;
          aim = y + dy;
          lift = 35;
          if (Math.abs(dx) < 45 || dy < -55) direction = 0;
        } else if (!cooldown && rising && dy > -8 && dy < 15 && !fire) {
          fire = 5;
          cooldown = 18;
        }
        if (lift && rising && (Math.abs(dx) < 7 || aim + 25 < y || lift > 30)) direction = 0;
        if (x >= 214 && y <= 100 && y + dy < 60 && dx < -10) direction = LEFT;
        if (x < 80 && y < 97 && rising && y + dy < 60) direction = RIGHT;
        if (aim === 55 && lift && x > 110 && x < 138 && rising && y > 68) direction = 0;
        if (y <= 65 && y + dy === 55 && !fire && cooldown < 12) { fire = 4; cooldown = 19; }
      }
    }
    think--;
    const held = direction | (lift ? UP : 0) | (fire ? FIRE : 0);
    if (fire) fire--;
    const y = read(0x3373);
    const move = avoid(read, previous, read(0x3372), y, previousY ? y - previousY : 0, held, read(0x3376) === 1, !pressed);
    for (let i = 0; i < 14; i++) {
      previous[i] = previous[14 + i];
      previous[14 + i] = read(0x3887 + i);
    }
    previousY = y;
    pressed = !!(move & FIRE);
    if (move !== held) think = lift = fire = 0;
    return 0xff ^ move;
  }
  return pilot;
}

// The slot is the live target, or -1 before the first pickup.
// Return -1 to let general steering approach from an unusual position.
function pyramid(lit, x, y, ground, read) {
  if (lit === -1 || lit === 6) {
    if (x > 124) return LEFT;
    if (ground) return FIRE;
    return y <= 95 ? RIGHT | FIRE : 0;
  }
  if (lit >= 0 && lit <= 2) {
    if (lit === 1 && y <= 80 && x > 82) return LEFT | FIRE;
    if (lit === 1 && y > 80 && y <= 141 && x >= 108 && x <= 144) {
      if (x > 116) return LEFT;
      return ground ? UP | FIRE : UP;
    }
    if (lit === 0 && !read(0x23e6) && y >= 173 && x <= 112 && read(0x3891) < 65 && read(0x3892) > 64) return RIGHT;
    if (y > 100 && x > 36) return LEFT;
    if (y > 69) return ground ? UP | FIRE : UP;
    return y > 62 ? RIGHT : RIGHT | (ground ? 0 : FIRE);
  }
  if (lit === 23) return x > 218 ? LEFT : x < 210 ? RIGHT : 0;
  if (lit >= 18 && lit <= 22) return LEFT;
  if (lit === 5) {
    // Vault a transforming robot before it becomes dangerous again.
    if (ground && y === 221 && x >= 74 && x < 90) {
      for (let i = 0; i < 7; i++) {
        const ahead = read(0x3887 + 2 * i) - x;
        if (read(0x3880 + i) === 12 && read(0x3888 + 2 * i) >= 220 && ahead > 0 && ahead <= 28) return RIGHT | FIRE;
      }
    }
    if (ground && y === 221 && x >= 118 && x < 126) return RIGHT | FIRE;
    if (x < 236) return RIGHT;
    return ground ? UP | FIRE : UP;
  }
  if (lit === 4 || lit === 3) return LEFT | (ground ? 0 : FIRE);
  if (lit >= 7 && lit <= 9) return RIGHT | FIRE;
  if (lit >= 14 && lit <= 17 && x >= 232 && ground && y > 210) return UP | FIRE;
  if (lit >= 14 && lit <= 17) return x < 236 ? RIGHT | (lit === 14 && x <= 202 ? FIRE : 0) : 0;
  if (lit >= 10 && lit <= 13) {
    if (x === 236 && y > 121) return ground ? FIRE | UP : UP;
    if (x === 34 && ground && y === 221) return UP | FIRE;
    // Draw the bird away from the wall before dropping into its lane.
    if (lit === 10 && x > 100 && x <= 116) {
      for (let i = 0; i < 7; i++) {
        if (read(0x3880 + i) === 11 && read(0x3887 + 2 * i) < 92 && read(0x3888 + 2 * i) >= 98) return FIRE;
      }
    }
    if (x > 34) return LEFT | FIRE;
    return 0;
  }
  return -1;
}

function temple(lit, x, y, ground, rising, read) {
  // Cross the right ledge and jump through its inner gap.
  if (lit === -1 || (lit >= 15 && lit <= 17)) return RIGHT;
  if (lit >= 6 && lit <= 8) {
    if (y > 96 && x > 181 && !rising) return LEFT;
    if (ground && y === 125 && x <= 181) return UP | FIRE | RIGHT;
    return rising || y < 96 ? UP | RIGHT : RIGHT;
  }
  if (lit >= 9 && lit <= 11 && y >= 106 && read(0x536b) >= 2) {
    const center = 108 + (lit - 9) * 24;
    if (Math.abs(x - center) > 6) return x < center ? RIGHT : LEFT;
    return ground ? UP | FIRE : UP;
  }
  if (lit >= 9 && lit <= 11 && y < 110) return LEFT | (y >= 91 && !ground ? FIRE : 0);
  // Drop between the lower bombs, then jump up to the top row.
  if (lit === 2) {
    if (rising) return x < 150 ? RIGHT | UP : UP;
    if (x < 118) return RIGHT;
    if (x > 120) return LEFT;
    return ground ? UP | FIRE : 0;
  }
  // Hover until there is room to land and jump over the patrol.
  if (lit === 3 && x <= 34) {
    for (let i = 0; i < 7; i++) {
      if (read(0x3880 + i) === 1 && read(0x3887 + 2 * i) < 59 && read(0x3888 + 2 * i) <= 80) return FIRE;
    }
    return 0;
  }
  if (lit === 1 || lit === 0 || lit === 3) return LEFT | (y <= 62 && !ground ? FIRE : 0);
  if (lit === 4 || lit === 5) {
    if (x >= 82) return 0;
    if (x >= 42 && y > 70) return ground ? FIRE | RIGHT | UP : 0;
    return RIGHT | (y <= 61 ? FIRE : 0);
  }
  if (lit === 12) {
    if (y < 96) return x < 94 ? RIGHT : 0;
    if (x > 56) return LEFT | (y >= 105 && y < 116 ? FIRE : 0);
    return 0;
  }
  if (lit === 13 || lit === 14) return RIGHT;
  if (lit === 18) return y < 140 ? LEFT : RIGHT | (y >= 169 && !ground ? FIRE : 0);
  if (lit === 19 && y < 166 && x >= 100) {
    if (x > 134 || y >= 140) return LEFT;
    return x < 124 ? RIGHT : 0;
  }
  if (lit >= 19 && y < 96) {
    if (x < 42 && !ground && read(0x3887) < 62) return FIRE;
    if (ground) return UP | FIRE | RIGHT;
    return RIGHT | (y <= 62 ? FIRE : UP);
  }
  if (lit === 19 && x > 90) return LEFT;
  if (lit >= 19) return RIGHT | (ground ? 0 : FIRE);
  return -1;
}

// The galleries have two pairs of shelves and a floating row of bombs
// between them. Jack needs one free character on either side of his centre.
function blocked(read, row, col) {
  const at = 0x5000 + row * 40 + col;
  return read(at - 1) === 255 || read(at) === 255 || read(at + 1) === 255;
}

function galleries(read, x, y, dx, dy, ground, rising, lit) {
  const side = dx < -4 ? LEFT : dx > 4 ? RIGHT : 0;
  const col = (x - 12) >> 3;
  // Drop outside the right shelf and sweep the floor to bring out P
  // before approaching the guarded upper left row.
  if (lit === 2 && !read(0x11ed)) {
    if (x >= 180 && y < 214) return x < 234 ? RIGHT : 0;
    if (y >= 214 && x > 36) return LEFT;
  }
  // Approach the inner bombs from the centre, away from the bird at
  // the outside wall. Glide above it on longer crossings.
  if (lit >= 0 && y + dy === 175) {
    if (ground && y === 221) {
      if (x < 108 && x + dx >= 84) return RIGHT;
      if (x > 162 && x + dx <= 188) return LEFT;
    }
    if (Math.abs(dx) > 50 && y >= 148) dy = 152 - y;
  }
  const target = y + dy;
  // Glide to the central gap, then drop for a full jump to the top row.
  if (Math.abs(dx) > 80 && target < 96 && y > 95 && (x < 116 || x > 152)) {
    return side | (!ground && y <= 142 ? FIRE : 0);
  }
  if (ground && y === 173 && Math.abs(dx) > 100 && target >= 115 && target < 140) return side;
  // Check both ends of a jump. Stay in the gap until Jack can steer
  // over the lip, or far enough below it to pass underneath.
  for (let row = 1; row < 25; row++) {
    const top = 29 + row * 8;
    const climb = target <= top + 8 && y > top + 8;
    const descend = target > top + 12 && y >= top - 8 && y < top + 28;
    if (!climb && !descend) continue;
    if (blocked(read, row, col)) {
      for (let d = 1; d <= 26; d++) {
        const left = col - d >= 2 && !blocked(read, row, col - d);
        const right = col + d <= 28 && !blocked(read, row, col + d);
        if (left || right) return left && (!right || dx < 0) ? LEFT : RIGHT;
      }
    }
    if (side && blocked(read, row, col + (side === LEFT ? -1 : 1))) {
      if (descend) return 0;
      if (ground) return UP | FIRE;
      return rising ? UP : 0;
    }
  }
  if (ground) {
    if (dy < -12) return side | FIRE | (dy < -55 ? UP : 0);
    if (dy > 12) return side || (x < 135 ? RIGHT : LEFT);
    return side;
  }
  if (rising && dy < -4) return side | UP;
  if (dy < -12 || dy > 8) return side;
  return side | (Math.abs(dx) > 6 ? FIRE : 0);
}

function castle(lit, x, y, ground, read, previous, chasePickups) {
  // Glide between the columns and drop through the right-hand stack.
  if (lit === -1 || lit === 8) {
    if (x === 134 && y < 145) return 0;
    if (ground && y === 149 && x < 127) return LEFT | FIRE;
    return LEFT;
  }
  if (lit === 11) return RIGHT | FIRE;
  if (lit === 12 || lit === 13) return x > 166 ? LEFT : x < 160 ? RIGHT : 0;
  if (lit === 17 && x >= 194) return 0;
  if (lit === 18 && read(0x536b) > 1 && x >= 205 && y < 168 && !read(0x337a)) return LEFT;
  if (chasePickups && lit === 18 && ground && y === 181 && x < 187 && read(0x3891) > x + 20) return UP | FIRE;
  if (chasePickups && lit === 18 && y < 150 && read(0x536b) === 1) return x > 154 ? LEFT : 0;
  if (lit >= 17 && lit <= 19) return RIGHT | (y >= 179 && !ground ? FIRE : 0);
  if (lit === 14 && y >= 98) {
    if (y === 221 && ground) {
      if (x > 104) return LEFT;
      if (x < 100) return RIGHT;
      for (let i = 0; i < 7; i++) {
        if (read(0x3880 + i) === 11 && Math.abs(x - read(0x3887 + 2 * i)) < 24) return 0;
      }
      return UP | FIRE;
    }
    if (read(0x337a) && y > 128) return UP;
    if (x <= 60 && x >= 48) {
      for (let i = 0; i < 7; i++) {
        if (read(0x3880 + i) === 11 && read(0x3887 + 2 * i) < 48 && read(0x3888 + 2 * i) >= y - 4) return FIRE;
      }
    }
    return x > 34 ? LEFT | FIRE : 0;
  }
  if (lit === 15 || lit === 16) return x < 44 ? RIGHT : -1;
  if (lit === 20) {
    if (y < 172) return x < 40 ? RIGHT : x > 42 ? LEFT : 0;
    return RIGHT;
  }
  if (lit === 22 && x >= 96 && x < 110 && ground) {
    for (let i = 0; i < 7; i++) {
      const ahead = read(0x3887 + 2 * i) - x;
      if (read(0x3880 + i) === 12 && ahead > 0 && ahead <= 18 && read(0x3888 + 2 * i) >= 220) {
        return UP | RIGHT | FIRE;
      }
    }
  }
  if (lit >= 21) return RIGHT;
  if (lit === 6) {
    if (read(0x536b) > 1) {
      if (x >= 232 && y > 69 && read(0x337a)) return UP;
      if (x >= 154 && x <= 170 && y <= 80) return 0;
      if (x > 170 && y <= 80) return LEFT | FIRE;
    }
    if (x >= 234 && y > 125) return ground ? UP | FIRE : UP;
    if (y >= 110 && x > 138) return LEFT | FIRE;
    if (ground) return UP | FIRE;
    if (y <= 76) return RIGHT;
    return UP;
  }
  if (lit === 7) return RIGHT;
  if (lit === 3 && y > 75 && x >= 232) {
    if (ground) return UP | FIRE;
    return read(0x337a) ? UP : y > 138 ? LEFT : 0;
  }
  if (lit === 3 && y >= 212 && x >= 164) return RIGHT;
  if (lit === 2 || lit === 3) return RIGHT | (ground || y <= 62 ? FIRE : 0);
  if (lit === 5 && read(0x536b) > 1 && y >= 90 && x >= 118) {
    if (ground) return x >= 180 ? LEFT | UP | FIRE : UP | FIRE;
    return x > 135 ? UP | LEFT : UP;
  }
  if (lit === 5 && y < 90 && x > 108) return LEFT | (x > 118 && !ground ? FIRE : 0);
  if (lit === 4) {
    if (read(0x536b) > 1 && y < 118 && x > 42) return LEFT | (y >= 100 ? FIRE : 0);
    // When the top patrol blocks the next bomb, drop through the
    // centre and glide beneath it. Jump back up from the outside lane
    // as the patrol walks away from the bomb.
    if (x >= 118 && y < 149) return x < 126 ? RIGHT : 0;
    if (ground && y === 149) return LEFT | FIRE;
    if (x >= 100 && y > 105 && read(0x337a)) return LEFT;
    if (x > 40 && y >= 96) return LEFT | FIRE;
    if (x <= 40 && y > 86 && !read(0x337a)) {
      if (!ground) return 0;
      for (let i = 0; i < 7; i++) {
        const ex = read(0x3887 + 2 * i);
        if (read(0x3880 + i) === 1 && read(0x3888 + 2 * i) === 70 &&
          (ex < 85 || ex <= previous[2 * i])) return 0;
      }
      return UP | FIRE;
    }
    if (read(0x337a) && y > 92) return UP;
    if (x < 72) return RIGHT | (y <= 75 && read(0x337a) ? FIRE : UP);
    for (let i = 0; i < 7; i++) {
      const ex = read(0x3887 + 2 * i);
      if (read(0x3880 + i) && read(0x3888 + 2 * i) === 70 && ex < x && ex >= 60) return RIGHT;
    }
    return LEFT;
  }
  if ((lit === 0 || lit === 1) && y < 85) return LEFT | (ground || y <= 62 ? FIRE : 0);
  return -1;
}
