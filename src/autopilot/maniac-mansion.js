// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import { UP, DOWN, LEFT, RIGHT, FIRE, SPACE } from './joystick.js';

const awaitScore = Symbol(), awaitPolice = Symbol();
const open = [112, 194];
const take = [166, 202];
const pull = [44, 202];
const use = [242, 210];
const give = [44, 210];
const kid = [246, 194];
const turnOn = [310, 194];
const turnOff = [310, 202];
const readVerb = [110, 210];
const push = [48, 194];
const walk = [174, 194];
const close = [110, 202];
const first = [72, 218];
const second = [225, 218];
const third = [72, 226];
const fourth = [225, 226];

const route = [
  // Approach the front door
  [44, [36, 162, 375], [38, 158, 305], [38, 158, 220], [38, 158, 230], [38, 158, 255]],
  // Pull the mat and pick up the key
  [1, [...pull, 47], [168, 138, 115], [168, 138, 105], take, [202, 136], [202, 136, 145]],
  // Unlock and enter
  [1, use, first, [154, 102], [154, 102, 115], [164, 100, 167]],
  // Lure Edna away from the fridge
  [10, open, [206, 104], [206, 104, 150], [206, 104, 238], [342, 152, 185], [342, 152, 60],
    [38, 152, 163], [38, 152, 174], [78, 112, 225]],
  // Cross the kitchen
  [10, open, [208, 106], [208, 106, 95], [208, 106, 200], [342, 152, 206], [342, 152, 195],
    [342, 152, 192]],
  // Dining room
  [7, open, [312, 104], [312, 104, 99], [312, 104, 170], [342, 155, 231], [342, 155, 194],
    [342, 159, 2911]],
  // Pantry
  [37, [342, 159, 205], [342, 159, 230], open, [310, 103], [310, 103, 113], [310, 103, 183]],
  // Take the fruit drinks and head back
  [36, take, [216, 123], [216, 123, 200], [56, 102, 305], [38, 154, 212], [38, 154, 211],
    [38, 154, 211], [38, 154, 212], [38, 154, 227], [38, 154, 235]],
  // Return through the kitchen
  [37, [62, 106, 195], [38, 156, 230], [38, 156, 215], [38, 156, 208], [80, 106, 240]],
  // Climb the stairs
  [10, [342, 94, 497], [238, 52, 296], [38, 148, 250]],
  // Art studio
  [11, open, [70, 105], [70, 105, 215], [70, 105, 188]],
  // Wax fruit
  [14, take, [68, 147], [68, 147, 123], [100, 109, 229], [339, 148, 224]],
  // Open the landing door
  [11, open, [244, 91], [244, 91, 125], [244, 91, 258], open, [188, 103], [188, 103, 120],
    [188, 103, 244]],
  // Up to Green Tentacle
  [13, [342, 159, 215], [342, 159, 217], [284, 56, 585]],
  // Feed Green Tentacle
  [12, [42, 152, 300], give, third, [174, 114], [174, 114, 385], give, second, [174, 114],
    [174, 114, 530], walk, [38, 152, 260], [110, 54, 481]],
  // Along the upstairs hall
  [38, [338, 151, 210], [338, 151, 220], [340, 156, 210], [340, 156, 205], open, [212, 111],
    [212, 111, 111], [212, 111, 215]],
  // Use the exercise machine twice
  [25, use, [274, 114], [274, 114, 450], use, [274, 114], [274, 114, 405], [...kid, 55]],
  // Syd at the front door
  [25, [154, 185, 211], [36, 162, 450], [38, 158, 317], [38, 158, 220], [38, 158, 230],
    [38, 158, 270]],
  // Ring the bell to distract Ed
  [1, close, [156, 98], [156, 98, 96], push, [148, 80], [148, 80, 1020], kid,
    [54, 185, 210]],
  // Leave the gym
  [25, [62, 110, 337], [62, 110, 246]],
  // Ed's bedroom
  [38, open, [98, 101], [98, 101, 192], [214, 101, 1277]],
  // Take the hamster and card key
  [26, take, [178, 120], [178, 120, 96], take, [178, 120], [178, 120, 106], [226, 101, 224]],
  // Return downstairs
  [38, [38, 156, 212], [38, 156, 459], [342, 150, 220], [342, 150, 219], [342, 150, 216],
    [342, 150, 225], [314, 160, 393], [172, 142, 338]],
  // Back past the statue
  [13, [38, 153, 239], [38, 153, 226], [38, 153, 289], [116, 116, 311]],
  // Down the central staircase
  [11, [188, 166, 560], [232, 171, 380], [226, 174, 400]],
  // Open the front door for Syd
  [10, [38, 152, 267], [38, 156, 264], [38, 156, 262], open, [76, 101], [76, 101, 139], kid,
    [150, 185, 339]],
  // Syd holds the gargoyle
  [1, [248, 102, 263], [342, 153, 258], push, [220, 116], [220, 116, 176]],
  // Dave enters the secret door
  [10, kid, [54, 185, 121], [340, 152, 243], [334, 111, 297]],
  // Light the basement and find the fuse box
  [8, turnOn, [240, 106], [240, 106, 180], [38, 152, 233], [38, 152, 214], [38, 152, 211],
    [38, 152, 231]],
  // Silver key and the family argument
  [8, take, [132, 105], [132, 105, 125], [342, 154, 270], [342, 154, 221], [342, 154, 238],
    [342, 154, 210], [278, 52, 1994]],
  // Go around the furnace
  [8, [342, 154, 234], [342, 154, 219], [342, 154, 208], [278, 54, 468], [292, 61, 1021],
    [342, 154, 215], [342, 154, 216], [342, 154, 220], [342, 154, 200],
    [284, 56, 1426], [342, 154, 215], [342, 154, 216], [342, 154, 220],
    [342, 154, 200], [284, 56, 593], [336, 164, 234], [336, 164, 234],
    [336, 164, 234], [336, 164, 234], [273, 54, 489]],
  // Go outside
  [10, [38, 154, 203], [38, 154, 220], [38, 154, 222], [78, 110, 270], [38, 156, 229]],
  // Pull the bushes and open the grating
  [1, pull, [183, 151], [183, 151, 154], open, [183, 151], [183, 151, 150], pull,
    [242, 146], [242, 146, 178], open, [240, 154], [240, 154, 150], [342, 148, 223]],
  // Cross the house again
  [1, [222, 100, 209], [208, 105, 289], [342, 152, 206], [342, 152, 197], [342, 152, 203],
    [312, 104, 205]],
  // Go to the pool
  [37, [342, 157, 216], [342, 157, 210], [342, 157, 201], [342, 157, 218], [342, 157, 245],
    [316, 107, 218]],
  // Use the silver key
  [36, use, fourth, [152, 106], [152, 106, 139], [152, 106, 233]],
  // Dave waits by the ladder
  [6, [330, 124, 294], kid, [156, 185, 211]],
  // Send Bernard down the grating
  [4, kid, [270, 185, 214], [36, 162, 470], [38, 158, 311], [38, 158, 223], [38, 158, 220],
    [38, 158, 265], [38, 158, 369]],
  // Drain the pool from the pipe tunnel
  [29, [342, 158, 226], [342, 158, 243], [342, 158, 233], [342, 158, 247], [342, 156, 220],
    [342, 156, 220], [342, 156, 218], [342, 156, 210], open, [186, 119],
    [186, 119, 300], kid, [54, 185, 232]],
  // Climb down the ladder
  [6, [198, 150, 3398]],
  // Collect the glowing key and the radio before the pool refills
  [2, take, [70, 168], [70, 168, 2280], take, [115, 155], [115, 155, 192], [190, 65, 548]],
  // Close the valve
  [6, kid, [272, 186, 226], close, [212, 119], [212, 119, 218]],
  // Back through the pipe
  [29, [38, 153, 225], [38, 153, 225], [38, 153, 225], [38, 153, 225], [38, 153, 225],
    [38, 153, 225], [62, 131, 286], [338, 155, 249]],
  // Bernard goes to the living room
  [1, [190, 102, 211], [340, 152, 235], [340, 152, 233], [340, 152, 214], open, [312, 110],
    [312, 110, 113], [312, 110, 197]],
  // Open the old radio and take the tube
  [3, open, [118, 119], [118, 119, 223], take, [118, 119], [118, 119, 117], open,
    [126, 117], [126, 117, 172], take, [124, 113], [124, 113, 220], [38, 107, 275],
    [38, 154, 235], [38, 154, 189]],
  // Back up to the third floor
  [10, [342, 94, 470], [238, 52, 331], [190, 106, 290], [342, 159, 218], [342, 159, 218],
    [284, 56, 620]],
  // Climb past Green Tentacle
  [12, [42, 152, 235], [42, 152, 242], [110, 54, 660]],
  // Fit the tube and read the wanted poster
  [38, open, [172, 109], [172, 109, 148], [172, 109, 272]],
  // Read the Meteor Police number
  [21, use, first, [214, 123], [214, 123, 185], [210, 129], [210, 129, 178], readVerb, [168, 95],
    [168, 95, 888], kid, [54, 185, 247]],
  // Leave the pool
  [6, [38, 118, 222], [72, 107, 344]],
  // Cross the dining room
  [36, [58, 105, 264], [38, 154, 212], [38, 154, 211], [38, 154, 211], [38, 154, 212],
    [38, 154, 227], [38, 154, 235], [62, 106, 195], [38, 156, 230], [38, 156, 215],
    [38, 156, 208], [80, 106, 240]],
  // Head upstairs for a way into the dungeon
  [10, [342, 94, 470], [238, 52, 331], [190, 106, 290], [342, 159, 218], [342, 159, 218],
    [284, 56, 620], [42, 152, 235], [42, 152, 242], [110, 54, 660]],
  // Give the pool radio to Bernard before facing Edna
  [38, [170, 104, 368], [194, 226, 34], [194, 226, 34], give, fourth, [164, 119],
    [164, 119, 216], [315, 105, 319], open, [294, 104], [294, 104, 297],
    [290, 108, 1390]],
  // Use the glowing key on both padlocks
  [4, [38, 150, 215], [38, 150, 247], [38, 150, 200], [194, 226, 37], use, fourth,
    [204, 105], [204, 105, 155], use, fourth, [204, 137], [204, 137, 139], open,
    [174, 99], [174, 99, 136]],
  // Switch back to Bernard
  [4, kid, [264, 185, 310], [38, 145, 239]],
  // Get the yellow key from Green Tentacle
  [21, [52, 79, 310], [342, 153, 223], [342, 153, 210], [342, 153, 235], [342, 153, 477],
    take, [284, 114], [284, 114, 161], [281, 114], [281, 114, 172]],
  // Climb down
  [20, [38, 153, 256], [38, 153, 258], [38, 153, 244], [38, 153, 215], [102, 165, 349],
    [338, 155, 214], [320, 111, 251], [338, 154, 229], [338, 154, 222],
    [338, 154, 214]],
  // Prepare to lift the garage door
  [21, [320, 108, 223], [338, 154, 231], [338, 154, 220], [338, 154, 225], [212, 108, 314],
    use, [274, 114], [274, 114, 620], use, [274, 114], [274, 114, 612]],
  // Leave the gym and go downstairs
  [25, [62, 110, 594], [38, 156, 270], [38, 156, 270], [38, 156, 461], [79, 114, 477],
    [342, 150, 243], [342, 150, 224], [342, 150, 223], [342, 150, 238],
    [174, 142, 427]],
  // Back to the studio
  [13, [38, 153, 239], [38, 153, 226], [38, 153, 289], [116, 116, 311], [38, 148, 308],
    [70, 105, 325]],
  // Find the paint remover
  [13, [174, 114, 409], [38, 148, 294], [70, 105, 308]],
  // Return to the kitchen
  [14, take, [126, 164], [126, 164, 151], [101, 109, 227], [339, 148, 245], [222, 174, 418],
    [38, 156, 243], [38, 156, 246], [202, 108, 238], [342, 152, 279]],
  // Collect the flashlight
  [7, take, [78, 115], [78, 115, 234], [342, 155, 217], [342, 155, 231], [342, 155, 232]],
  // Cross the dining room
  [7, walk, [312, 105, 245], [340, 154, 237], [340, 154, 231], [340, 154, 214],
    [342, 157, 218], [342, 157, 245], [316, 107, 245], [322, 107, 277],
    [152, 106, 273]],
  // Cross the pool patio and open the garage
  [6, open, [136, 86], [136, 86, 192], [136, 86, 255], open, [249, 106], [249, 106, 405]],
  // Unlock the trunk and take the tools
  [16, use, second, [235, 112], [235, 112, 199], take, [230, 114], [230, 114, 138],
    [38, 151, 242], [52, 112, 260], [72, 107, 344]],
  // Go back through the kitchen
  [36, [58, 105, 264], [38, 154, 212], [38, 154, 211], [38, 154, 211], [38, 154, 212],
    [38, 154, 227], [38, 154, 235], [62, 106, 195], [38, 156, 230], [38, 156, 215],
    [38, 156, 208], [80, 106, 240]],
  // Return to the upstairs hall
  [10, [342, 94, 470], [238, 52, 331], [190, 106, 290], [342, 159, 218], [342, 159, 218],
    [284, 56, 620], [42, 152, 235], [42, 152, 242], [110, 54, 660]],
  // Go to the far bedroom
  [38, [338, 151, 210], [338, 151, 220], [340, 156, 210], [340, 156, 205]],
  // Open the bedroom and find the stain
  [38, open, [313, 107], [313, 107, 156], [313, 107, 249], [342, 153, 238], [342, 153, 231]],
  // Strip the paint and enter the attic
  [27, use, third, [306, 96], [306, 96, 200], open, [306, 96], [306, 96, 159],
    [306, 96, 269]],
  // Install the radio batteries in the flashlight
  [15, turnOn, [144, 52], [144, 52, 217], open, first, [...first, 120], [194, 226, 51], use,
    first, third, [...third, 188], kid, [156, 185, 375]],
  // Syd waits by the door as Dave presses the loose brick
  [4, [282, 165, 168], kid, [54, 185, 332], push, [302, 99], [306, 99, 84], kid,
    [151, 185, 36], [211, 128, 328]],
  // Open the fuse box
  [8, open, [93, 106], [93, 106, 224]],
  // Syd cuts power while Bernard waits out the alarm
  [8, turnOff, [111, 105], [111, 105, 109], kid, [264, 185, 3520]],
  // Repair the wires above the ladder and restore power
  [15, turnOn, third, [...third, 60], [300, 210], [118, 118], fourth, [...fourth, 260], kid,
    [151, 185, 152], turnOn, [111, 105], [111, 105, 256]],
  // Take Bernard back to the radio
  [8, kid, [264, 185, 327], [190, 169, 337], [38, 152, 239], [65, 107, 288], [38, 155, 229],
    [38, 155, 236], [170, 108, 298]],
  // Bring Dave to the keypad
  [21, kid, [54, 185, 374], [38, 155, 241], [38, 155, 241]],
  // Wait for Fred's game, then open the inner door
  [4, awaitScore, open, [169, 91], [169, 91, 185]],
  // Use the current Meteor Mess high score
  [43, [-1, 40, 50], [-1, 41, 50], [-1, 42, 50], [-1, 43, 350]],
  // Switch on the radio and contact the Meteor Police
  [4, kid, [268, 185, 324], turnOn, [242, 122], [242, 122, 119], use, [242, 122],
    [242, 122, 179]],
  // Dial the number on the wanted poster
  [43, [-1, 58, 49], [-1, 59, 49], [-1, 60, 49], [-1, 61, 2650]],
  // Dave waits in the dungeon
  [21, kid, [54, 185, 357]],
  // Wait for the police to remove the meteor
  [4, awaitPolice],
  // Have Syd distract the guard in the basement
  [4, kid, [151, 185, 2015], kid, [54, 185, 312]],
  // Retrieve the badge beside the skeleton
  [4, take, [312, 168], [72, 185, 285], [194, 226, 42], [194, 226, 42], [65, 112, 436]],
  // Show the badge to Purple Tentacle
  [31, [206, 169, 35], walk, give, fourth, [243, 125], [80, 185, 2335]],
  // Open the door to Fred's laboratory
  [31, [342, 157, 246], [342, 157, 233], open, [318, 112], [318, 112, 123], [318, 112, 315]],
  // Unlock the meteor chamber with the card key
  [30, [342, 166, 237], [342, 166, 241], [342, 166, 226], [342, 166, 241], use, first,
    [340, 113], [340, 113, 174], [312, 105, 272]],
  // Shut down the machine
  [51, turnOff, [171, 124], [171, 124, 3250]],
];

// The pointer is stored in half-width pixels and scanlines. Every click
// steers the actual cursor and leaves Fire up between selections.
const kids = [[110, 158, 15], [230, 158, 15], [318, 104, 100]];
const VAR = 0xff67;
export function createPilot() {
  let room = -1, index = 0, wait = 0, fire = 0, settle = 0, age = 0;
  return function mansion(read) {
    if (wait) { wait--; return 255; }
    if (room === -1) {
      if (age > 6000) return null;
      if (age++ < 800) return 255;
      if (read(0x314) === 0x83 && read(0x315) === 0x42 && read(0x4283) === 0xee) {
        if (age <= 806) return 255 | SPACE;
        return age % 50 < 6 ? 255 | SPACE : 255;
      }
      if (age <= 1106) return 255;
      if (read(0x11a1) === 0xfe && read(0x11a2) === 0x11 && read(0x1267) === 0x10 && read(0x314) === 0x31) {
        const tick = (age-1107)%80;
        if (tick < 8 && read(0xfa) !== 1) return 255 ^ DOWN;
        if (tick >= 38 && tick < 48 && read(0xfa) === 1) return 255 ^ FIRE;
        return 255;
      }
      if (read(0x4a1f) !== 0x30 || read(0x4a20) !== 2 || read(0x3bff) !== 0xbd) return 255;
      if (read(VAR+20) === 1) return null;
      if (read(VAR+4) !== 45 || !read(0xcb7f) || !read(0xcb81)) return 255;
      age = 0;
      wait = 110;
      room = 0;
      return 255;
    }
    if (!room && index === kids.length) {
      if (++age > 12000) return null;
      if (read(VAR+4) !== 44 || read(VAR+20) !== 1 || read(VAR+8) || read(0x714d) === 126) return 255;
      age = 0;
      room = 1;
      index = 1;
      wait = 10;
      return 255;
    }
    const stage = room ? route[room-1] : kids;
    if (!stage) return null;
    const target = stage[index];
    if (target === awaitScore || target === awaitPolice) {
      const ready = target === awaitScore ? read(VAR+40) <= 9 : read(VAR+18) === 3;
      if (ready && read(VAR+4) === stage[0]) {
        if (++index === stage.length) { room++; index = 1; }
        age = 0;
        wait = target === awaitPolice ? 720 : 120;
        return 255;
      }
      if (++age > 36000) return null;
      // Moving the pointer prevents an inactivity pause during cutscenes.
      return age % 600 === 0 ? 255 ^ RIGHT : age % 600 === 300 ? 255 ^ LEFT : 255;
    }
    if (index === 1 && room && read(VAR+4) !== stage[0]) {
      if (++age > 3000) return null;
      return 255;
    }
    if (room === 2 && index === 3 && !fire) fire = 10;
    if (settle) { settle--; return 255; }
    if (fire) {
      if (!--fire) {
        wait = target[2] ?? 10;
        if (++index === stage.length && room) { room++; index = 1; }
        age = 0;
      }
      return 255 ^ FIRE;
    }
    if (++age > 600) return null;
    let x = target[0], y = target[1];
    if (x === -1) {
      const digit = read(VAR + y);
      if (digit > 9) return null;
      x = digit === 0 ? 192 : 168 + ((digit - 1) % 3) * 24;
      y = digit === 0 ? 147 : 99 + Math.floor((digit - 1) / 3) * 16;
    }
    const dx = x - (read(0xcb7f)*2+30);
    const dy = y - (read(0xcb81)+38);
    const stick = (dx > 2 ? RIGHT : dx < -2 ? LEFT : 0) | (dy > 1 ? DOWN : dy < -1 ? UP : 0);
    if (stick && age <= 160) return 255 ^ stick;
    fire = room <= 1 ? 5 : room === 2 && index < 3 ? 14 : 9;
    settle = room <= 1 ? 1 : room === 2 && index < 3 ? 9 : 2;
    return 255;
  };
}
