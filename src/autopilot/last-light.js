// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import { UP, DOWN, RIGHT, FIRE } from './joystick.js';

// Last Light 1.3 Magic Desk cartridge. The route is a ring of 64
// segments, with separate low and high byte arrays for world positions.
const GAP = 2, HATCH = 3, LIFT = 4, CAR = 5;
const word = (read, a) => read(a) | read(a + 1) << 8;
const start = (read, i) => read(0xc100 + i) | read(0xc140 + i) << 8;
const height = (read, i) => read(0xc180 + i) | read(0xc1c0 + i) << 8;

export function createPilot() {
  let hold = 0, cooldown = 0, spawn = -1, swings = 0, idle = 0;
  return function lastLight(read) {
    const state = read(0xc000);
    if (state !== 2) {
      hold = cooldown = 0;
      spawn = -1;
      // Only send start taps in the cartridge title/story IRQs or on
      // game over. Leave pause and the loader alone.
      const irq = word(read, 0xfffe);
      if (state !== 4 && irq !== 0x3399 && irq !== 0x27ab) {
        idle = 0;
        return 255;
      }
      idle = (idle + 1) % 65;
      return idle >= 40 && idle < 45 ? 255 ^ FIRE : 255;
    }

    idle = 0;
    const count = read(0xc0d1);
    if (!count || count > 64) return 255;
    const x = word(read, 0xc019), y = word(read, 0xc01c);
    const grounded = !!read(0xc020), riding = read(0xc0e4) === LIFT;
    const speed = read(0xc06b) + read(0xc06c) / 256;
    const head = read(0xc0d0);
    let run = true;

    // Scan in travel order. A hop holds Up for two frames. Longer
    // jumps keep Up pressed while the player clears the opening.
    for (let left = count; left > 0; left--) {
      const i = (head - left) & 63;
      const kind = read(0xc200 + i);
      if (kind < GAP || kind > CAR) continue;
      const d = start(read, i) - x;
      const par = read(0xc280 + i), len = read(0xc240 + i);
      if (kind === GAP || kind === HATCH) {
        if (!grounded || hold || d < 0 || d > 3) continue;
        if (kind === GAP) {
          const rise = (par << 24) >> 24;
          hold = len <= 16 && rise <= 12 ? 2 : 17;
        } else if (par >= 2) {
          if (read(0xcf30 + par) >= 32) hold = 17;
        } else {
          const phase = (read(0xc318) + 48 * par) % 96;
          if (phase + (len + d) / Math.max(0.5, speed) + 4 >= 48) hold = 2;
        }
        continue;
      }

      const travel = par & 127, offset = Math.min(read(0xc502 + (par >> 7)), travel);
      const rise = height(read, i) - y;
      if (kind === LIFT) {
        // Stay on the platform until the upper landing is in reach.
        if (grounded && riding && d <= 0 && -d < len && left > 1 && height(read, (i + 1) & 63) - y >= 32) run = false;
        if (grounded && !riding && d > 0 && d <= (speed > 0.6 ? 16 : 6) && rise + offset > 6) run = false;
        continue;
      }

      // The 16-pixel car waits for 24 frames at the near end. Brake
      // before the shaft and steer towards the centre during a jump.
      const aboard = -d - offset;
      if (!grounded) {
        if (aboard >= -4 && aboard < 16 && rise <= 0 && aboard >= 8) run = false;
        continue;
      }
      const phase = (read(0xc501) + read(0xc500) + (par & 128 ? 96 : 0)) % 192;
      if (rise > 6) {
        if (d > 0 && d <= 3 + speed + speed * speed / 0.375) run = false;
        if (!hold && d >= -2 && d <= 10 && phase <= 2) hold = rise <= 16 ? 2 : 9;
      } else if (d > 0 && d <= 16 && (d <= 8 || speed >= 0.5)) {
        if (offset || phase + Math.ceil(d / Math.max(1, speed)) + 1 > 24) run = false;
      }
      if (aboard >= 0 && aboard < 16 && offset !== travel) run = false;
    }

    // Save the second swing for a returning guard. Duck under thrown
    // rings only when that will not interrupt a jump.
    if (spawn !== read(0xcf0c)) {
      spawn = read(0xcf0c);
      swings = 2;
    }
    if (cooldown) cooldown--;
    const distance = word(read, 0xc03b) - x;
    const attack = read(0xc034) && read(0xc3c1) < 2 && !cooldown && swings && distance >= 0 && distance <= 36;
    if (attack) { swings--; cooldown = 24; }
    const rx = word(read, 0xcf0f) - x, ry = word(read, 0xcf11) - y;
    const duck = read(0xcf0b) === 1 && read(0xcf0e) && grounded && rx >= -8 && rx <= 20 && ry >= 4 && ry <= 36;
    let stick = run ? RIGHT : 0;
    if (attack) stick |= FIRE;
    if (hold) { stick |= UP; hold--; }
    else if (duck || (attack && read(0xcf0b) === 3 && read(0xc064) === 5)) stick |= DOWN;
    return 255 ^ stick;
  };
}
