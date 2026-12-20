// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import { UP, DOWN, LEFT, RIGHT, FIRE } from './joystick.js';

const JUMP = RIGHT | UP, WAIT = 0;
const LEVEL = 0x078d, LIVES = 0x07f2, MINUTES = 0x07f3, OPTIONS = 0x5ba5;
const SCROLL = 0x0703;

// Minimum frames, stick and optional map column. The scroll counter
// restarts at the river. Stay on the raft until it reaches the bank.
const graveyard = [
  // Graveyard
  [70, RIGHT, 8], [52, JUMP], [80, RIGHT], [62, JUMP], [80, RIGHT], [62, JUMP],
  [95, RIGHT, 47], [52, JUMP], [65, RIGHT], [50, JUMP], [45, RIGHT], [70, JUMP],
  [90, RIGHT], [65, JUMP], [95, RIGHT, 86],
  // Gravestones
  [63, JUMP], [85, RIGHT], [38, JUMP], [158, RIGHT], [52, JUMP], [52, RIGHT],
  [50, JUMP], [48, RIGHT], [50, JUMP], [43, RIGHT],
  // Red Arremer
  [26, RIGHT, 160], [41, WAIT], [58, JUMP], [55, RIGHT], [63, JUMP],
  [88, RIGHT], [52, JUMP], [46, RIGHT], [80, DOWN], [88, RIGHT, 0],
  // Moving platform
  [61, JUMP], [154, WAIT, 3], [60, JUMP], [34, RIGHT], [82, WAIT, 14],
  [58, JUMP], [13, RIGHT], [55, JUMP], [18, RIGHT], [62, JUMP],
  // Forest
  [289, RIGHT, 76], [58, JUMP], [230, RIGHT],
  // Last gap
  [40, RIGHT, 117], [65, JUMP], [357, RIGHT],
  // Gate and key
  [265, RIGHT, 188], [40, WAIT], [175, RIGHT], [145, LEFT], [65, WAIT], [170, RIGHT],
];

// The multiplexer's last two slots belong to the weapon and Arthur.
// Each column holds one sprite. The high X byte is $00 or $ff.
function spriteX(read, slot) {
  return read(0x50 + slot) + (read(0x70 + slot) ? 256 : 0);
}

function createCombat() {
  const previousX = new Int16Array(14);
  const previousY = new Int16Array(14);
  const previousType = new Uint8Array(14);
  let cadence = 0, duck = 0;
  return function fight(read, stick, canDodge) {
    const x = spriteX(read, 15), y = read(0x6f);
    const facing = stick & LEFT ? -1 : stick & RIGHT ? 1 : read(0x76c) ? -1 : 1;
    let target = false, leap = false;
    for (let i = 0; i < 14; i++) {
      const kind = read(0xa0 + i);
      const frame = read(0x90 + i);
      if (!frame || !kind || frame === 0xfe) {
        previousType[i] = 0;
        continue;
      }
      const dx = spriteX(read, i) - x, dy = read(0x60 + i) - y;
      if (kind === 9 || kind === 17) {
        const vx = dx - previousX[i], vy = dy - previousY[i];
        if (canDodge && previousType[i] === kind && dx * vx < 0 && Math.abs(vx) <= 6) {
          const eta = -dx / vx, height = dy + vy * eta;
          if (eta >= 4 && eta <= (dx * facing < 0 ? 20 : 15) && height > -16 && height < 15) {
            if (height < -11) duck = Math.ceil(eta) + 4;
            else leap = true;
          }
        }
        previousX[i] = dx;
        previousY[i] = dy;
        previousType[i] = kind;
      } else if (kind !== 2 && kind !== 8 && kind !== 11 && kind !== 12 &&
                 kind !== 15 && kind !== 22 && kind !== 23 && kind !== 28 && kind !== 31) {
        if (dx * facing >= -8 && Math.abs(dy) <= 50) target = true;
      }
    }
    if (canDodge && !read(0x766) && !read(0x76a) && !read(0x7e9)) {
      if (leap) stick |= UP;
      else if (duck) stick = DOWN;
    }
    if (duck) duck--;
    const shot = target && (cadence & 7) < 3 ? FIRE : 0;
    cadence++;
    return 255 ^ (stick | shot);
  };
}

// Pixel coordinates in the scrolling map, relative to Arthur's feet.
// Each crossing is approached from the specified side. Release Up between
// ledges, since a held stick does not trigger a second jump on landing.
const jump = (x, dir = RIGHT) => ({ x, dir, jump: true });
const walk = (x, dir = RIGHT, pause = 1) => ({ x, dir, pause });
const rise = (x, dir = RIGHT) => ({ x, dir, jump: true, vertical: true });
const hold = (dir, frames) => ({ dir, frames });
const climb = (column, row) => ({ x: column * 8 + 4, y: row * 8 });
const ice = [
  jump(156), jump(338), jump(361), walk(371, RIGHT, 12), jump(314, LEFT),
  jump(162, LEFT), walk(139, LEFT), jump(144), jump(286), jump(376),
  jump(501), jump(600), jump(695), jump(734),
  // A standing jump clears the high shelves. Double back for the top ledge.
  rise(814), rise(801, LEFT), jump(723, LEFT), jump(702), rise(767),
  jump(790), jump(877), jump(975), jump(1032), jump(1698),
  // The horizontal scroll resets at the palace. Let the first ogre approach.
  { crossing: true }, walk(78, RIGHT, 175), climb(14, 30), walk(116, RIGHT, 110),
  climb(27, 21), climb(40, 12), jump(476), jump(890), jump(1056), jump(1200), jump(1360),
];
const caves = [
  jump(209), climb(43, 35), jump(519), jump(704),
  jump(882), jump(969), jump(1021), jump(1060), jump(1092), jump(1136), jump(1172),
];
// Walking on the lifts adds Arthur's speed to theirs. Centre the stick to
// ride, then release Up before jumping to the next lift.
const lifts = [
  walk(144, RIGHT, 100),
  hold(JUMP, 8), hold(RIGHT, 29), hold(UP | LEFT, 8), hold(LEFT, 24),
  hold(WAIT, 155), hold(UP, 8), hold(WAIT, 65), hold(RIGHT, 11),
  hold(JUMP, 8), walk(490, RIGHT, 56), hold(JUMP, 7), hold(RIGHT, 38),
  hold(WAIT, 132), hold(RIGHT, 12), hold(JUMP, 10), walk(832, RIGHT, 109),
  hold(JUMP, 8), hold(RIGHT, 20), hold(WAIT, 35), hold(LEFT | UP, 8),
  hold(LEFT, 19), hold(JUMP, 8), hold(RIGHT, 18), hold(WAIT, 28),
  hold(RIGHT, 18), hold(UP, 8), hold(WAIT, 25), walk(1124, RIGHT, 31),
  hold(JUMP, 8), hold(RIGHT, 30), hold(WAIT, 143), hold(JUMP, 8),
  hold(RIGHT, 39), hold(WAIT, 15), hold(JUMP, 8), hold(RIGHT, 47),
  hold(JUMP, 8), { crossing: true }, jump(1206),
];
const castle = [
  climb(88, 132), climb(82, 122), jump(582, LEFT), climb(28, 112), climb(40, 102), climb(67, 92),
  climb(91, 82), climb(85, 72), climb(94, 52), jump(609, LEFT), climb(37, 42),
  climb(28, 32), climb(88, 22), jump(656, LEFT), jump(608, LEFT), jump(535, LEFT),
  jump(492, LEFT), climb(43, 12),
];
const tower = [
  jump(218), climb(37, 122), climb(25, 112), climb(49, 102), climb(22, 92),
  climb(61, 82), climb(58, 72), jump(413, LEFT), jump(317, LEFT),
  jump(221, LEFT), climb(19, 62), climb(52, 52), climb(22, 42),
  climb(46, 32), climb(34, 22), climb(22, 14),
];
const courses = [null, ice, caves, lifts, castle, tower];

export function createCourse(level) {
  const route = courses[level];
  let next = 0, age = 0, holding = 0, direction = RIGHT, blocked = 0, lastX = -1;
  const fight = createCombat();
  return read => {
    const x = read(0x3234) * 8 + read(0x701) + spriteX(read, 15) - 16;
    const y = read(0x3235) * 8 + read(0x702) + read(0x6f) - 32;
    const air = read(0x766), ladder = read(0x76a);
    if (++age > 1200) return null;
    if (holding) {
      holding--;
      return fight(read, direction, false);
    }
    const goal = route[next];
    if (!goal) {
      // The key can drop behind Arthur when the gatekeeper falls.
      for (let i = 0; i < 14; i++) {
        if (read(0xa0 + i) === 23 && read(0x90 + i) === 0xc6) {
          const dx = spriteX(read, i) - spriteX(read, 15);
          return fight(read, Math.abs(dx) < 4 ? WAIT : dx < 0 ? LEFT : RIGHT, false);
        }
      }
      return fight(read, RIGHT, true);
    }
    if (goal.frames) {
      direction = goal.dir;
      holding = goal.frames - 1;
      next++;
      age = 0;
      return fight(read, direction, false);
    }
    if (goal.crossing) {
      if (x < 140) { next++; age = 0; }
      return fight(read, RIGHT, false);
    }
    if (goal.y !== undefined) {
      if (y <= goal.y + 2 && !ladder && !air) {
        next++;
        age = 0;
        return fight(read, WAIT, false);
      }
      if (ladder || (x === goal.x && !air)) return 255 ^ UP;
      direction = goal.x < x ? LEFT : RIGHT;
    } else {
      direction = goal.dir;
      if ((direction === LEFT ? x <= goal.x : x >= goal.x) && (!goal.jump || !air)) {
        next++;
        age = 0;
        if (goal.jump) {
          direction = goal.vertical ? UP : direction | UP;
          holding = 6;
          return fight(read, direction, false);
        }
        direction = WAIT;
        holding = (goal.pause || 1) - 1;
        return fight(read, WAIT, false);
      }
    }
    blocked = x === lastX && !air ? blocked + 1 : 0;
    lastX = x;
    if (direction && blocked >= 16) {
      blocked = 0;
      return fight(read, direction | UP, false);
    }
    return fight(read, direction, Math.abs(x - goal.x) > 54 && level !== 1 && level !== 3);
  };
}

export function createPilot() {
  const fight = createCombat();
  let boot = 0, intro = -1, part = 0, elapsed = 0;
  let stage = 0, transition = 0, course = null, ready = 0;
  return function arthur(read) {
    if (intro < 0) {
      if (boot >= 9000) return null;
      if (read(OPTIONS) === 0xcd && read(LIVES) > 0 && read(LIVES) <= 5 && read(MINUTES) > 0 && read(MINUTES) <= 2) {
        if (read(LEVEL) || read(LIVES) !== 5 || read(MINUTES) !== 2 || read(0x07f0) || read(0x07f1)) return null;
        intro = 385;
      } else {
        // Tap Fire through the loading picture, default options and title.
        // The pilot can join at any of these screens.
        return boot++ % 50 < 6 ? 255 ^ FIRE : 255;
      }
    }
    if (read(LIVES) !== 5 || read(OPTIONS) !== 0xcd || read(0x07eb)) return null;
    if (read(LEVEL) !== stage) {
      if (read(LEVEL) !== stage + 1 || !courses[read(LEVEL)]) return null;
      stage = read(LEVEL);
      course = null;
      transition = ready = 0;
    }
    if (stage) {
      // The game advances the stage before replacing the outgoing sprites.
      if (!course) {
        if (++transition > 1600) return null;
        // Start the ice crossing on the safe phase of the flying demons.
        const mapDelay = stage === 1 ? 238 : 100;
        if (!read(0xaf) && transition > mapDelay && (transition - mapDelay - 1) % 50 < 6) return 255 ^ FIRE;
        if (transition < 100 || read(0x7e6) || read(0xaf) !== 14 || read(0x6f) >= 175 ||
            read(0x7ea) || !read(0x76f)) return 255;
        if (++ready < 16 || (stage === 1 && transition <= mapDelay + 250)) return 255;
        course = createCourse(stage);
      }
      return course(read);
    }
    if (intro > 0) { intro--; return 255; }
    const move = graveyard[part];
    if (!move) return ++elapsed < 300 ? 255 : null;
    const dodge = move[1] === RIGHT && ((move[2] !== 188 && move[0] - elapsed > 45) || graveyard[part + 1]?.[1] === DOWN);
    if (++elapsed >= move[0]) {
      if (move.length === 2 || Math.abs(read(SCROLL) - move[2]) <= 1) {
        part++;
        elapsed = 0;
      } else if (elapsed > move[0] + 40) return null;
    }
    return fight(read, move[1], dodge);
  };
}
