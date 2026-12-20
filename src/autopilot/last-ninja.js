// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import { UP, DOWN, LEFT, RIGHT, FIRE, SPACE, F3 } from './joystick.js';

const NE = UP | RIGHT, SE = DOWN | RIGHT, SW = DOWN | LEFT, NW = UP | LEFT;

const WASTELANDS = 65, WILDERNESS = 66, GARDENS = 67, DUNGEONS = 68, PALACE = 69, SANCTUM = 70;
const ROPE = 0, FLOWER = 1, BOTTLE = 3, KEY = 4, CLAW = 5, GLOVES = 6, AMULET = 7, APPLE = 8;
const BAG = 0x3ec, HELD = 0x279, WEAPON = 0x70;
const UNARMED = 0, SWORD = 1, STAFF = 2, NUNCHAKU = 3, STAR = 4, SMOKE = 5;

// Each pair is a diagonal and the x coordinate at which to turn.
const ropeAlcove = [SE, 71, NE, 158, SE, 197, NE, 232, NW, 208, NE, 239, NW, 214, NE, 233, NW];
const gardenOut = [NE, 75, NW, 41, NE, 69, NW, 54, NE, 82, NW, 58, NE, 85, NW, 49, NE, 90, NW, 76, NE, 149, SE];
const gardenReturn = [NW, 146, SW, 55, SE, 85, SW, 58, SE, 82, SW, 52, SE, 69, SW, 54, SE, 76, SW];
const gardenFork = [NW, 84, NE, 190, NW];
const gardenApple = [NW, 56, NE, 168, NW, 132];
const statuePath = [SE, 46, NE, 179, NW, 77];
const dungeonApple = [NW, 95, NE, 119, NW, 77, NE, 81];

// MultiLoad64 EasyFlash. The screen number is local to each level.
export function createPilot() {
  let lives = 0, title = 0, room = 0, delay = 0, stage = 0;
  let hit = 0, equip = 0, previous = -1, stuck = 0, evade = 0, sidestep = 0;
  let roomFrames = 0, board = 0, damage = 0, dry = 0;
  function swing(range, staff) {
    const attack = range < (staff ? 16 : 17) ? DOWN : staff && range > 40 ? UP : range < 28 ? LEFT : RIGHT;
    hit = (hit + 1) % 12;
    return hit < 6 ? 255 ^ (attack | FIRE) : 255;
  }

  function select(key) {
    equip = (equip + 1) % 32;
    return equip >= 12 && equip < 22 ? 255 | key : 255;
  }

  return function ninja(read) {
    const irq = read(0xfffe) | read(0xffff) << 8;
    const level = read(0x805), playing = irq === 0x554d && level >= WASTELANDS && level <= SANCTUM;
    if (!playing || !read(0x9b)) {
      room = 0;
      title = irq === 0x0df2 || irq === 0xcd6b || playing ? (title + 1) % 90 : 0;
      return title >= 60 && title < 68 ? 255 ^ FIRE : 255;
    }

    const screen = read(0xa2);
    if (!screen) return 255;
    if (level === SANCTUM && read(BAG + 9)) return null;
    const x = read(0x54), y = read(0x55);
    if (level !== board || screen !== room || lives !== read(0x9b)) {
      board = level;
      damage = dry = 0;
      lives = read(0x9b);
      room = screen;
      hit = equip = stuck = stage = evade = roomFrames = 0;
      // Preserve momentum across water. Elsewhere, let approaching
      // opponents move clear of forks and narrow entrances.
      const crossing = (level === WASTELANDS && room === 16) ||
        (level === WILDERNESS && room === 19) || (level === GARDENS && room === 7);
      delay = crossing ? 0 : 14;
      if (level === WILDERNESS && room === 20) delay = 75;
      if (level === WILDERNESS && room === 21) delay = 60;
      if (level === GARDENS && room === 21) delay = 74;
      if (level === GARDENS && room === 23) delay = 44;
      if (level === DUNGEONS && room === 11) delay = 50;
      if (level === DUNGEONS && room === 23) delay = 119;
      if (level === PALACE && room === 3) delay = 54;
      if (level === SANCTUM && room === 11) delay = 22;
      if (level === SANCTUM && room === 14) delay = 82;
    }
    if (delay) { delay--; return 255; }
    // An unusual manual starting position can leave a pickup out of reach.
    // Give the player the stick back after 45 PAL seconds in one room.
    if (++roomFrames > 2250) return null;
    const sword = read(0x3f7), returning = read(0x3f9); // Turn back at the nunchaku.
    const position = x | y << 8;
    stuck = position === previous ? stuck + 1 : 0;
    previous = position;
    const dragon = level === WASTELANDS && screen === 20 && read(0x77) !== SMOKE && read(0x3fb);
    const climbing = level === WILDERNESS && (screen === 4 || screen === 9);
    const statue = level === GARDENS && screen === 24;
    const stars = read(0x3fa);
    const throwing = level === WASTELANDS && screen === 19 && (stars & 127) === 5 && read(0x2b9) < 32;
    let weapon = read(0x3f8) && level >= GARDENS ? STAFF : returning ? NUNCHAKU : sword ? SWORD : UNARMED;
    if (throwing || (level === WASTELANDS && (screen === 21 || screen === 22 || screen === 18) && (stars & 127) === 5)) weapon = STAR;
    else if (dragon) weapon = SMOKE;
    else if (level === WASTELANDS && screen === 20) weapon = read(WEAPON);
    else if (climbing || statue || (level === SANCTUM && screen === 11) ||
      (level === DUNGEONS && screen === 23 && read(0x2b9) >= 32)) weapon = UNARMED;
    if (read(WEAPON) !== weapon) {
      if (level !== WASTELANDS && read(0xd6) === weapon) return 255;
      if (level === WASTELANDS) {
        equip = (equip + 1) % 58;
        return equip >= 38 && equip < 49 ? 255 | SPACE : 255;
      }
      return select(SPACE);
    }
    let item = -1;
    if (climbing) item = CLAW;
    if (level === GARDENS && screen === 15 && !read(BAG + FLOWER)) item = GLOVES;
    if (statue) item = AMULET;
    if (level === DUNGEONS && screen === 23) item = ROPE;
    if (level === PALACE && screen === 7) item = KEY;
    if (level === SANCTUM && screen === 10) item = FLOWER;
    if (level === SANCTUM && screen === 11) item = BOTTLE;
    if (item >= 0 && read(BAG + item) && read(HELD) !== item) return select(F3);

    // Project the two diagonal paths onto independent axes. Each step
    // along a path moves four horizontal pixels for one vertical pixel.
    const a = 4 * y - x, b = 4 * y + x;
    const dx = read(0x56) - x, dy = read(0x57) - y;
    // Face the guard before striking. Release Fire between kicks or
    // sword strokes. Other rooms reuse the enemy slot for scenery.
    const guard = level === WASTELANDS ? screen === 14 || (screen >= 2 && screen <= 4) || screen === 18 || screen === 19
      : read(0xcb) >= 128 && !(level === SANCTUM && screen === 11);
    // A fallen skeleton keeps its damage counter at zero.
    const skeleton = level === DUNGEONS && read(0xcb) === 0x85;
    const bones = skeleton && (read(0x6f) & 0xfc) === 0x24;
    const fallen = read(0x2b9) >= 32 || bones;
    const staff = weapon === STAFF;
    const reach = staff || weapon === NUNCHAKU;
    if (throwing) {
      if (x < 48) return 255 ^ NE;
      return stuck % 72 >= 15 && stuck % 72 < 31 ? 255 ^ (RIGHT | FIRE) : 255;
    }
    const distance = Math.abs(dx);
    // Hold the entrance against Kunitoki. Let him approach, then
    // back up just enough to keep him inside the weapon’s reach.
    if (level === SANCTUM && screen === 14 && read(0xcb) === 0x88 && !fallen && reach && x >= 140 && dx < 0) {
      if (distance < 22 && x < 188 && read(0x6d) < 12) return 255 ^ SE;
      if (distance > (staff ? 42 : 36) || Math.abs(dy) > 9) return 255;
      return swing(distance, staff);
    }
    if (guard && !fallen && read(0x56) && distance <= (staff ? 40 : reach ? 33 : 18) && Math.abs(dy) <= (reach ? 9 : 6)) {
      if (read(0x2b9) !== damage) {
        damage = read(0x2b9);
        dry = 0;
      }
      // Skeletons can finish the ninja in two blows. Back out
      // before they get inside the weapon’s reach.
      if (skeleton && distance < 23) {
        return 255 ^ (dx > 0 ? NW : SE);
      }
      if (reach && ++dry > 110) {
        if (dry >= 128) dry = 0;
        return 255 ^ (dx > 0 ? (dy > 0 ? NW : SW) : (dy > 0 ? NE : SE));
      }
      // A backwards step preserves facing. Turn at right angles first.
      if (reach) {
        const right = dx > 0, down = dy > 0, facing = read(0x69);
        const low = facing === 3 || facing === 5;
        if (right !== (facing < 4)) return 255 ^ ((right ? RIGHT : LEFT) | (low ? DOWN : UP));
        if (down !== low && Math.abs(dy) > 4) return 255 ^ ((right ? RIGHT : LEFT) | (down ? DOWN : UP));
        const range = distance - (low ? 3 : 0);
        // Kick inside the swing, use the wide stroke at medium range
        // and the longer forward strike before the guard closes.
        return swing(range, staff);
      }
      const face = dx > 0 ? (dy > 2 ? 3 : 1) : (dy > 2 ? 5 : 7);
      if (read(0x69) !== face && stuck < 80) {
        return 255 ^ ((dx > 0 ? RIGHT : LEFT) | (dy > 2 ? DOWN : UP));
      }
      hit = (hit + 1) % (sword ? 12 : 24);
      return hit < (sword ? 6 : 16) ? 255 ^ ((sword ? LEFT : DOWN) | FIRE) : 255;
    }

    if (level !== WASTELANDS) {
      const move = route(read, x, y, a, b, bones);
      if (move === null) return null;
      if (evade) {
        evade--;
        return 255 ^ (evade > (level === WILDERNESS && room === 5 ? 5 : 19) ? (move ^ 15) : sidestep);
      }
      if (stuck >= 18 && x > 26 && x < 221 && fallen && (move === NE || move === SE || move === SW || move === NW)) {
        evade = level === WILDERNESS && room === 5 ? 24 : 35;
        sidestep = level === WILDERNESS && room === 5 ? SW : move === NE || move === SW ? (y > read(0x57) ? SE : NW) : (y > read(0x57) ? SW : NE);
      }
      return 255 ^ move;
    }
    let move = 0;
    switch (screen) {
      case 1:
        move = !sword ? SE : b > 514 ? NW : NE;
        break;
      case 14:
        if (!sword) {
          if (b >= 560 || a > 330) stage = 1;
          if (!stage && x > 100 && stuck >= 12 && !evade) evade = 15;
          move = stage || evade ? SW : SE;
          if (evade) evade--;
        } else {
          if (a <= 205) stage = 1;
          move = stage || (b > 555 && x > 94) ? NW : NE;
        }
        break;
      // Zigzag between the rocks. Each turn crosses a diagonal threshold.
      case 13:
        if (!sword) {
          if (a >= 278 || (x < 108 && stuck > 10)) stage = Math.max(1, stage);
          if (b >= 575 || a > 355) stage = Math.max(2, stage);
          if (a >= 510 || (x < 70 && stage === 2 && stuck > 10)) stage = 3;
          move = stage & 1 ? SE : SW;
        } else {
          if (b <= 640 || (x < 75 && stuck > 10)) stage = Math.max(1, stage);
          if (a <= 225) stage = Math.max(2, stage);
          if (b <= 450) stage = 3;
          move = stage & 1 ? NE : NW;
        }
        break;
      // Approach the sword from the right. Reverse the route after pickup.
      case 12:
        if (!sword) {
          if (b >= 525 || a > 300) stage = Math.max(1, stage);
          if (a >= 358) stage = 2;
          if (stage === 0) move = SE;
          else if (stage === 1) move = SW;
          else move = b > 497 ? NW : NW | FIRE;
        } else {
          if (b >= 525 && stage !== 4) stage = 3;
          if (a <= 201) stage = 4;
          move = stage === 4 ? NW : stage === 3 ? NE : SE;
        }
        break;
      case 2: case 3: case 18: case 19:
        if (screen === 18 && !stars && x >= 100) {
          move = SE;
          break;
        }
        if (screen === 18 && stars && b > 422 && !stage) {
          move = NW;
          break;
        }
        if (screen === 18 && stars) stage = 1;
        if (screen === 3 && returning) {
          if (a >= 282) stage = 1;
          if (a <= 220 && (stage || b < 500)) stage = 2;
          move = stage === 2 || b > 485 && stage === 1 ? NW : stage ? NE : SW;
          break;
        }
        if (stuck >= 14 && !evade && x > 22) {
          evade = 35;
          // Back up before sidestepping a fallen guard.
          const upper = screen === 18 ? b > 396 : screen === 2 || b > 550;
          sidestep = upper ? NW : SE;
        }
        move = !evade ? NE : evade > 19 ? SW : sidestep;
        if (evade) evade--;
        break;
      case 4:
        if (returning) {
          if (b >= 606 || a > 280) stage = 1;
          move = stage ? SW : SE;
        } else {
          if (a <= 217) stage = 1;
          if (!stage && stuck >= 14 && !evade && x > 70) evade = 18;
          move = stage || evade ? NW : NE;
          if (evade) evade--;
        }
        break;
      // Stop before using diagonal Fire to search. While running,
      // that same input triggers a jump.
      case 5: // Pouch
        if (returning) move = SW;
        else if (read(0x3ee)) move = NE;
        else {
          if (x >= 88) stage = Math.max(stage, 1);
          if (b <= 449) stage = 2;
          move = stage === 1 ? NW : x < 200 ? NE : stuck > 12 ? NW | FIRE : 0;
        }
        break;
      case 6:
        move = returning ? SW : NE;
        break;
      case 7: // Key
        if (returning) move = SW;
        else if (read(0x3f0)) move = NE;
        else {
          if (x >= 72) stage = Math.max(stage, 1);
          if (b <= 497) stage = 2;
          if (x >= 145) stage = 3;
          if (stage === 1) move = NW;
          else if (stage < 3) move = NE;
          else if (read(0x69) !== 7) move = NW;
          else move = stuck > 12 ? NE | FIRE : 0;
        }
        break;
      case 8: // Nunchaku
        move = returning ? SW : x < 181 ? NE : stuck > 12 ? NW | FIRE : 0;
        break;
      case 15: // Smoke bombs and the first two branches
        if (!read(0x3fb)) {
          if (b <= 560) stage = 1;
          move = !stage ? NW : x > 60 ? SW : stuck > 12 ? NW | FIRE : 0;
        } else {
          if (x >= 110 && x < 140 && b < 600) stage = Math.max(stage, 2);
          if (b <= 493) stage = 3;
          if (b > 600 || stage === 2) move = NW;
          else move = (x >= 167 && x < 193) || x >= 214 ? NE | FIRE : NE;
        }
        break;
      case 16:
        if (x >= 218) move = SE;
        else move = x < 45 || (x >= 56 && x < 125) ? NE | FIRE : NE;
        break;
      case 17:
        move = NE;
        break;
      case 21: // Apple tree at the bend in the path
        if (stars) move = a < 305 ? SW : NW;
        else if (read(BAG + APPLE)) move = NE;
        else {
          if (x >= 147) stage = 1;
          move = !stage ? SE : x > 121 ? SW : stuck > 12 ? NW | FIRE : 0;
        }
        break;
      case 22: // Shuriken
        if (stars) move = SW;
        else {
          if (x >= 70) stage = Math.max(stage, 1);
          if (b <= 493) stage = 2;
          move = stage === 1 ? NW : x < 117 ? NE : stuck > 12 ? NW | FIRE : 0;
        }
        break;
      case 20:
        if (!dragon) move = NE;
        else {
          if (x >= 60) stage = Math.max(stage, 1);
          if (b <= 464) stage = 2;
          // Line up with the boulder and allow the bomb time to land.
          if (stage === 1) move = NW;
          else if (stage < 2 || x < 49) move = NE;
          else if (stuck % 86 >= 15 && stuck % 86 < 31) move = RIGHT | FIRE;
        }
        break;
      case 25:
        move = x < 96 ? SE : NE;
        break;
      default:
        return null;
    }
    return 255 ^ move;
  };

  function follow(path, x) {
    const dir = path[stage];
    // A flower bed can stop a diagonal step just short of the turn.
    const tolerance = stuck >= 10 && (path === gardenReturn || path === gardenOut) ? 2 : 0;
    if (stage + 1 < path.length && ((dir & RIGHT) ? x >= path[stage + 1] - tolerance : x <= path[stage + 1] + tolerance)) stage += 2;
    // A path ending in a coordinate stops for an item search.
    return path[stage] ?? 0;
  }

  function route(read, x, y, a, b, bones) {
    const search = stuck > 12 ? NW | FIRE : 0;
    switch (board) {
      case WILDERNESS: {
        const gloves = read(BAG + GLOVES);
        switch (room) {
          case 1:
            if (read(BAG + CLAW)) return SE;
            if (x >= 126) stage = 1;
            return !stage ? NE : x < 161 ? SE : search;
          case 2: return b < 683 ? SE : NE;
          case 3: case 4: return NE;
          case 5: return a > 312 && x > 170 ? NE : SE;
          case 7: return SE;
          case 6:
            if (x >= 57 && a > 220 && x < 96) return NE;
            return x >= 105 && x < 132 ? SE | FIRE : SE;
          case 8:
            if (read(BAG + APPLE)) {
              if (x <= 78 || y >= 110) stage = 1;
              return stage ? SE : SW;
            }
            if (read(0x27a) !== APPLE) return SE;
            return x < 69 ? SE : x < 127 ? NE : search;
          case 9:
            // Turn twice, then back over the intact part of the wall.
            if (x > 205 || y >= 145) return NE;
            if (x >= 121) stage = Math.max(1, stage);
            if (x >= 142) stage = Math.max(2, stage);
            if (read(0x69) === 7) stage = 3;
            return stage === 1 ? NE : stage === 2 ? NW : SE;
          case 10: return gloves ? x > 213 ? SW : NW : NE;
          case 11: {
            // Two running jumps, a short stride, then the next pair.
            const dir = gloves ? SW : NE;
            if (!gloves) {
              const jumping = (x >= 42 && x < 106) || (x >= 116 && x < 177) || x >= 187;
              return jumping ? NE | FIRE : NE;
            }
            if (x > 192) return SW;
            const stride = stage++ % 72;
            return stride < 64 ? dir | FIRE : dir;
          }
          case 12: return gloves ? x > 130 ? NW : SW : a > 177 ? NE : SE;
          case 17:
            if (gloves && !read(0xb1)) return x < 194 ? NE : y < 112 ? SE : search;
            if (x >= 184) stage = 1;
            return gloves ? NW : stage ? SW : SE;
          case 16: return gloves ? NE : SW;
          case 15: return gloves ? NE : x > 126 ? SW : search;
          case 18:
            if (b <= 418) stage = 1;
            if (!stage) return NW;
            if (x < 133 || (x >= 196 && x < 205)) return NE;
            if (x >= 205 && x < 214) return UP;
            return NE | FIRE;
          case 19:
            if (x < 14) return NE;
            if (x < 25) return SE;
            if (x < 27) return NE;
            if (x < 91) return NE | FIRE;
            return x < 144 ? NE : SE;
          case 20: return b < 545 ? SE : NE;
          case 21: return x < 126 ? NE : SE;
          case 22: return b < 510 ? SE : NE;
          case 23:
            if (!read(BAG + 12)) return x >= 207 ? search : NE;
            if (x <= 88) stage = 1;
            return stage ? SE : SW;
          case 24: return x < 60 || b >= 604 ? NE : SE;
        }
        break;
      }
      case GARDENS: {
        const necklace = read(BAG + AMULET);
        // A stone can be missed by a quarter pixel. Keep the fractional
        // part of the vertical coordinate on both diagonal approaches.
        const fraction = read(0x51) >> 6;
        switch (room) {
          case 1: return NE;
          case 2:
            if (necklace) return follow(gardenFork, x);
            return x < 69 ? NE : SE;
          case 3: return necklace ? x > 37 ? SW : NW : x < 35 ? SE : NE;
          case 4: {
            // Zigzag round the flower beds. Reverse at the amulet.
            return follow(necklace ? gardenReturn : gardenOut, x);
          }
          case 5: return necklace ? SW : x < 35 ? SE : NE;
          case 6:
            if (necklace) {
              // Two short run-ups keep the landing clear of the fence.
              if (stage === 0 && x <= 195) stage = 1;
              if (stage === 1 && x >= 207) stage = 2;
              if (stage === 2 && x <= 172) stage = 3;
              if (stage === 3 && x >= 182) stage = 4;
              if (stage === 0) return x > 228 ? SW : SW | FIRE;
              if (stage === 1) return NE;
              if (stage === 2) return x > 205 ? SW : SW | FIRE;
              if (stage === 3) return SE;
              return x > 180 || x < 145 ? SW : SW | FIRE;
            }
            if (x >= 117) stage = 1;
            if (stage && b + fraction > 521 && x < 139) return NW;
            if (x < 138 || (x >= 202 && x < 211)) return NE;
            if (x >= 211 && x < 219) return UP;
            return NE | FIRE;
          case 7:
            if (necklace) {
              if (x > 137) return SW;
              if (x > 62) return SW | FIRE;
              if (stage++ < 16) return 0;
              return stage < 20 ? LEFT : SW | FIRE;
            }
            if (x < 23 && a + fraction > 536) return NE;
            if (x < 23) return SE;
            // Release Fire before touchdown so the next leap turns
            // north-east instead of repeating the south-east jump.
            if (x < 50) return SE | FIRE;
            if (x < 61 && b + fraction < 652) return SE;
            if (x < 61) return NE;
            if (x < 88) return NE | FIRE;
            if (x < 136) {
              // Wait for the standing pose on the second stone. Only
              // edge right if the landing left too little jumping range.
              if (!stage && !read(0x6d)) stage = x >= 96 && b + fraction >= 654 ? 2 : 1;
              if (!stage) return 0;
              if (stage === 1 && x < 98) return RIGHT;
              if (stage === 1 && read(0x6d)) return 0;
              stage = 2;
              return NE | FIRE;
            }
            return NE;
          case 8:
            if (necklace) return x > 164 ? NW : SW;
            return x < 161 ? NE : SE;
          case 9:
            if (necklace) {
              if (stage > 2) stage = 0;
              if (x >= 176) stage = 1;
              if (x <= 28) stage = 2;
              return stage === 2 ? NW : stage ? SW : SE;
            }
            if (stage >= statuePath.length) return stuck > 12 ? NE | FIRE : 0;
            return follow(statuePath, x);
          case 11:
            if (read(BAG + APPLE) || read(0x27a) !== APPLE) return NE;
            return stage >= gardenApple.length ? search : follow(gardenApple, x);
          case 12: return x < 164 ? NE : SE;
          case 13: return x < 36 ? SE : NE;
          case 14: return x < 36 || (x >= 153 && x < 189) ? SE : NE;
          case 20: case 24: return NE;
          case 23: return x < 60 ? SE : NE;
          case 21: return x < 130 || x >= 164 ? NE : SE;
          case 15:
            if (read(BAG + FLOWER)) return NE;
            if (x >= 68) stage = Math.max(stage, 1);
            if (stage === 1 && x <= 48) stage = 2;
            if (stage === 1) return NW;
            return stage === 2 && x >= 62 ? search : NE;
          case 16: return x < 68 || x > 172 ? SE : NE;
          case 17: return x < 40 ? SE : NE;
          case 18:
            if (x >= 194) stage = 1;
            return stage ? NW : NE;
          case 19:
            if (x <= 68) stage = 1;
            return stage ? NE : NW;
          case 22:
            // Approach the narrowest crossing just above the path centre.
            if (x >= 190) return SE;
            if (x < 96) return NE;
            if (stage < 7) { stage++; return UP; }
            return x >= 109 && x < 145 ? NE | FIRE : NE;
        }
        break;
      }
      case DUNGEONS:
        switch (room) {
          case 1: case 2: return NE;
          case 3: return SE;
          case 4: return x < 124 ? SE : NE;
          case 5:
            if (read(BAG + ROPE)) {
              if (stage > 2) stage = 0;
              if (!stage && x >= 241) stage = 1;
              if (x <= 212) stage = 2;
              return stage === 1 ? SW : SE;
            }
            // The tip of the wall ends at (226,128). Step below
            // it before turning into the alcove from a high entry.
            if (stage === 6 && x >= 218 && x <= 226 && b < 745) return SE;
            // Clear the upper face before heading back along the wall.
            if (stage === 8 && x < 240 && a > 285) return NE;
            if (stage === ropeAlcove.length - 1 && x <= 229) return stuck > 12 ? NE | FIRE : 0;
            return follow(ropeAlcove, x);
          case 6: return x < 133 ? NE : SE;
          case 12:
            if (read(0x2b9) >= 32 && read(0x56) <= 40 && !stage && x <= 20) {
              if (x > 6) return SW;
              stage = 1;
            }
            if (x >= 118) stage = 2;
            return stage === 2 ? SW : SE;
          case 11: case 18:
            // Step below the bones before taking the south-west fork.
            if (bones) {
              if (!stage && x <= 68) stage = 1;
              if (stage === 1 && x >= 117) stage = 2;
              return stage === 1 ? SE : SW;
            }
            return SE;
          case 16: case 17: case 19:
            if (x >= 124) stage = 1;
            return stage ? SW : SE;
          case 10:
            if (x <= 114) stage = 1;
            return stage ? NE : NW;
          case 13:
            if (read(BAG + APPLE)) return x < 131 ? SE : NE;
            if (stage >= dungeonApple.length) return search;
            return follow(dungeonApple, x);
          case 9: return x > 72 ? NW : SW;
          case 21:
            if (x <= 158) stage = 1;
            return stage ? SE : SW;
          case 14:
            if (x <= 124) stage = 1;
            return stage ? SE : SW;
          case 15:
            if (x <= 193) stage = Math.max(stage, 1);
            if (x <= 106) stage = 2;
            return stage === 2 ? SE : stage ? SW : NW;
          case 23: return x < 142 ? SE : NE;
        }
        break;
      case PALACE:
        switch (room) {
          case 1: case 2: return NE;
          case 3: return SE;
          case 4: return x < 158 ? SE : NE;
          case 7:
            if (!read(BAG + APPLE)) return x < 148 ? SE : x < 212 ? DOWN : search;
            if (x <= 86) stage = 1;
            return stage ? NE : NW;
          case 8:
            if (x <= 127) stage = 1;
            return stage ? SE : SW;
          case 10: return SE;
          case 13:
            // Stay close to the statue. The urn protects the staircase.
            if (read(0x7d) === 5) {
              if (x <= 126) stage = 1;
              return stage ? SE : SW;
            }
            if (y < 101) return SE;
            if (x < 117) return RIGHT;
            return x < 129 ? SE : NE;
          case 14:
            if (read(0x7d) === 5) return SW;
            if (x < 156) return NE;
            if (b < 607) return SE;
            return x < 186 ? NE : search;
          case 15: return b < 585 ? SE : NE;
        }
        break;
      case SANCTUM:
        switch (room) {
          case 1: return NW;
          case 8:
            if (read(BAG + BOTTLE)) return x > 137 ? SW : NW;
            if (x <= 125) stage = 1;
            return stage ? NE : NW;
          case 9:
            if (read(BAG + BOTTLE)) return SW;
            if (x >= 108 && b > 522) return NW;
            return x < 144 ? NE : search;
          case 6:
            if (x <= 125) stage = 1;
            return stage ? NE : NW;
          case 7: return x >= 130 && b < 579 ? SE : NE;
          case 10:
            // Brush the northern vase with the flower selected, then
            // step away from the wall to enter the secret passage.
            if (!read(BAG + FLOWER)) return b < 565 ? SE : NE;
            if (x >= 134) stage = Math.max(stage, 1);
            if (stage === 1 && b <= 498) stage = 2;
            if (stage === 2 && x >= 148) stage = 3;
            if (stage === 3 && x <= 129) stage = 4;
            return stage === 1 || stage === 3 || x >= 161 ? NW : NE;
          case 11:
            if (read(0x77) !== 8) {
              if (x < 57) return NE;
              if (read(0x56) < x + 40) return SW;
              return stuck % 84 >= 3 && stuck % 84 < 21 ? RIGHT | FIRE : 0;
            }
            if (x >= 119) stage = Math.max(stage, 1);
            if (stage === 1 && b <= 504) stage = 2;
            if (x >= 193) stage = 3;
            if (stage === 1) return NW;
            return stage === 3 && b < 572 ? SE : NE;
          case 12:
            if (read(0x7d) !== 2) return x < 20 ? DOWN : search;
            return x < 130 ? SE : NE;
          case 13:
            if (read(0x2b9) >= 32 && x > 190) {
              if (!stage && x < 236) return SE;
              stage = 1;
              if (a < 362) return SW;
            }
            return NW;
          case 14: return NW;
          case 15:
            if (x < 78) return NE;
            if (x < 110) return NE | FIRE;
            if (x < 141) return NE;
            if (x < 144) return SE;
            return x < 145 ? NE : search;
        }
        break;
    }
    return null;
  }
}
