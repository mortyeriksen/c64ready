// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import { UP, DOWN, LEFT, RIGHT, FIRE, SPACE, RETURN } from './joystick.js';

const push = [44, 194];
const open = [100, 194];
const turnOn = [310, 194];
const pull = [48, 202];
const take = [160, 202];
const give = [48, 211];
const use = [223, 211];
const first = [70, 220];
const second = [227, 220];
const third = [70, 228];
const fourth = [227, 228];
const down = [194, 228];
const buy = [160, 202];
const up = [194, 217];
const skipScene = [-1, 0];

const route = [
  // Retrieve the CashCard with the wallpaper
  [1, pull, [318, 124], [90, 184, 329], use, second, [282, 147], [165, 184, 244]],
  // Take the kazoo and collect Sushi and the phone bill
  [1, open, [284, 137], [123, 184, 154], take, [279, 139], [98, 184, 152], take, [66, 98],
    [92, 184, 308], open, [73, 117], [100, 184, 164], take, [86, 115], [97, 184, 181]],
  // Leave the apartment bedroom
  [1, [...down, 38], open, [338, 121], [84, 184, 344], [338, 121, 401], [342, 159, 291],
    [340, 159, 3401]],
  // Find the remote under the cushion
  [2, take, [199, 144], [99, 184, 193], take, [154, 140], [100, 184, 217], take, [156, 145],
    [87, 184, 161], [39, 161, 279]],
  // Plug in the TV
  [2, take, [253, 145], [104, 184, 184], [40, 162, 279], use, [246, 144], [246, 129],
    [93, 184, 201], [...down, 38], [...down, 38]],
  // Watch the news and walk to the kitchen
  [2, use, third, [93, 184, 8287], [342, 166, 243], [342, 166, 238], [342, 166, 238],
    [342, 166, 260]],
  // Pack a crayon, knife, egg and mailbox key
  [2, open, [154, 138], [94, 184, 276], take, [164, 136], [105, 184, 145], take, [129, 112],
    [91, 184, 160], open, [263, 113], [109, 184, 220], take, [260, 96],
    [90, 184, 135], take, [349, 116], [90, 184, 160], [...down, 40], [...down, 40]],
  // Walk out and ring the bakery bell three times
  [2, open, [338, 114], [96, 184, 160], [338, 114, 1179], [39, 161, 250], [39, 161, 270],
    push, [204, 137], [98, 184, 994], push, [204, 137], [98, 184, 805], push,
    [204, 137], [98, 184, 755]],
  // Collect the bread and visit the phone company
  [3, take, [217, 162], [92, 184, 184], [342, 165, 285], [342, 165, 289], open, [201, 113],
    [110, 184, 181], [201, 113, 317]],
  // Fill in the application
  [4, take, [84, 112], [95, 184, 167], [...down, 30], [194, 217, 34], [194, 217, 35], use,
    second, [...down, 36], [...down, 37], third, [106, 184, 212]],
  // Draw the map from the dream
  [4, [194, 217, 34], [194, 217, 34], use, second, [194, 217, 34], [194, 217, 34],
    [194, 217, 34], [194, 217, 34], [194, 217, 34], second, [104, 184, 267]],
  // Mail the application with the small key
  [4, [46, 123, 429], [...down, 31], [...down, 31], [...down, 31], [...down, 31],
    [...down, 31], use, first, [92, 114], [101, 184, 240], use, third, [92, 114],
    [86, 184, 228], [221, 119], [85, 184, 253], use, first, [221, 117],
    [89, 184, 241], use, third, [220, 115], [92, 184, 171]],
  // Go to 14th Street
  [3, [342, 166, 282], [342, 165, 249], [342, 165, 260], [140, 98, 512]],
  // Enter Lou's Loans
  [5, open, [302, 101], [94, 184, 345], [302, 101, 415], [96, 108, 423]],
  // Buy the guitar, tool kit, golf club, disguise and wet suit
  [7, buy, [290, 96], [91, 184, 1378], buy, [270, 103], [86, 184, 1198], buy, [330, 137],
    [86, 184, 1348], buy, [321, 90], [86, 184, 1373], buy, [339, 69], [86, 184, 1398],
    buy, [89, 108], [86, 184, 1248]],
  // Open the tool kit and head for Bobby Pinz
  [7, [...down, 36], [...down, 36], open, second, [86, 184, 162], [342, 156, 245],
    [342, 156, 245], [342, 156, 212], [342, 157, 228], [342, 157, 234],
    [342, 157, 235], [342, 157, 240], [...down, 34]],
  // Cut down the bobby pin sign and return to the bus
  [5, use, fourth, [308, 71], [95, 184, 264], [39, 165, 248], [39, 165, 246],
    [39, 165, 244], [39, 165, 240], [39, 165, 255], [...down, 39], [...down, 39],
    [...down, 39]],
  // Wake the driver with the kazoo and use the CashCard
  [3, [...up, 32], [...up, 32], [...up, 32], [...up, 32], [...up, 32], [...up, 32],
    [...up, 32], [...up, 32], [...up, 32], [...up, 32], use, fourth, [88, 184, 395],
    [235, 120, 463], [242, 124, 459], use, third, [236, 127], [91, 184, 637]],
  // Get the book and board the Seattle flight
  [8, give, third, [138, 124], [97, 184, 830], [61, 130, 4168]],
  // Head for the restroom
  [11, [43, 163, 272], [42, 164, 269], open, [49, 118], [84, 184, 220], [49, 118, 332]],
  // Distract the flight attendant
  [11, use, [59, 137], [69, 128], [96, 184, 171], turnOn, [68, 119], [94, 184, 179], push,
    [84, 120], [80, 184, 148], [152, 117, 294], [342, 161, 225], [342, 161, 232],
    [342, 161, 240], [342, 161, 209]],
  // Use the egg in the microwave
  [11, [303, 118, 106], open, [308, 127], [308, 127, 42], [...down, 20], [...down, 20],
    [...down, 20], [...down, 20], use, first, [308, 127], [308, 127, 56], turnOn,
    [308, 127], [308, 127, 1710]],
  // Take the cushion and lighter and check the overhead bins
  [11, take, [158, 144], [158, 144, 214], take, [153, 162], [153, 162, 180], open, [160, 90],
    [160, 90, 141], open, [79, 90], [79, 90, 175]],
  // Collect the oxygen tank in the last bin
  [11, open, [98, 90], [98, 90, 223], open, [51, 89], [51, 89, 192], open, [105, 89],
    [105, 89, 230], open, [93, 90], [93, 90, 245], take, [97, 93], [97, 93, 204],
    [...up, 32], [...up, 32], [...up, 32], [...up, 32]],
  // Land in Seattle
  [11, [...skipScene, 470], [...skipScene, 755]],
  // Leave the airport
  [8, [318, 137, 575]],
  // Take the branch and feed the two-headed squirrel
  [12, take, [108, 89], [108, 89, 182], [342, 158, 2230], [...down, 26], [...down, 26],
    [...down, 26], [...down, 26], [...down, 26], [...down, 26], [...down, 26],
    [...down, 26], [...down, 26], [...down, 28], give, fourth, [287, 154],
    [287, 154, 321]],
  // Dig out the cave entrance
  [12, [...up, 24], [...up, 24], [...up, 24], [...up, 24], [...up, 24], [...up, 24],
    [...up, 24], use, second, [281, 138], [281, 138, 486], [280, 131, 375]],
  // Knock the nest down with the bobby pin sign
  [13, [...down, 26], [...down, 26], [...down, 26], [...down, 26], [...down, 26],
    [...down, 26], [...down, 26], [...down, 26], [...down, 26], turnOn, second,
    [...second, 90], [...up, 26], use, second, [165, 62], [165, 62, 324],
    [83, 184, 410], [...down, 33], [...down, 33]],
  // Light the fire with the branch and nest
  [13, use, third, [195, 163], [86, 184, 243], use, second, [192, 164], [97, 184, 436], use,
    second, [193, 164], [94, 184, 380]],
  // Reveal the hidden passage
  [13, [...up, 24], [...up, 24], [...up, 24], [...up, 24], [...up, 24], [...up, 24],
    [...up, 24], [...up, 24], use, first, [336, 127], [98, 184, 365], use, first,
    [340, 100], [98, 184, 490], [310, 110, 478], [...up, 36]],
  // Open the case with the remote and take the blue crystal
  [14, use, second, [...second, 355], take, [191, 93], [191, 93, 1077]],
  // Return to the cave
  [14, [53, 121, 530]],
  // Walk back to the mountain
  [13, [40, 156, 229], [42, 151, 256], [45, 135, 426]],
  // Return to Sea-Tac
  [12, [39, 155, 276], [39, 154, 421]],
  // Use the reservations terminal
  [8, [...up, 28], [...up, 28], use, second, [169, 137], [86, 184, 427]],
  // Book San Francisco
  [45, [96, 96, 53], [106, 169, 277]],
  // Fly back and take the bus
  [8, [59, 118, 1123], [321, 130, 704]],
  // Walk over to 14th Avenue
  [3, [41, 158, 225], [272, 99, 526]],
  // Take the blue crystal to Annie
  [5, [342, 155, 229], [342, 155, 238], [342, 155, 234], open, [135, 114], [95, 184, 243],
    [...down, 26], [...down, 26], [...down, 26], [...down, 26], [...down, 26],
    [...down, 26], [...down, 26], [...down, 26], [...down, 26], [...down, 26],
    [...down, 26], [...down, 26], use, second, [134, 114], [93, 184, 7125]],
];
// The EasyFlash compilation starts on Zak. SCUMM stores X in half pixels.
const ROOM = 0x6902, CURSOR_X = 0xf1a3, CURSOR_Y = 0xf1a5;
export function createPilot() {
  let room = -1, index = 0, wait = 0, fire = 0, settle = 0, age = 0;
  return function zak(read) {
    if (wait) { wait--; return 255; }
    if (room < 0) {
      const tick = age++;
      if (tick > 18000) return null;
      if (tick < 800) return 255;
      if (read(0x314) === 0x83 && read(0x315) === 0x42 && read(0x4283) === 0xee) {
        return tick < 806 || tick % 50 < 6 ? 255 | SPACE : 255;
      }
      if (read(0x11a1) === 0xfe && read(0x11a2) === 0x11 && read(0x1267) === 0x10 && read(0x314) === 0x31) {
        if (tick < 1144) return 255;
        const phase = (tick - 1144) % 80;
        if (read(0xfa) === 1) return phase < 8 ? 255 ^ UP : 255;
        return phase < 10 ? 255 ^ FIRE : 255;
      }
      if (tick < 13079 || read(0x4a1f) !== 0x25 || read(0x4a20) !== 0xbd) return 255;
      if (read(ROOM) !== 1) return null;
      age = 0;
      room = 0;
      index = 1;
    }
    const stage = route[room];
    if (!stage) return null;
    if (index === 1 && read(ROOM) !== stage[0]) return ++age > 2000 ? null : 255;
    if (settle) { settle--; return 255; }
    const target = stage[index];
    const skip = target[0] === -1;
    if (skip && !fire) fire = 8;
    if (fire) {
      if (!--fire) {
        wait = target[2] ?? 10;
        if (++index === stage.length) { room++; index = 1; }
        age = 0;
      }
      return skip ? 255 | RETURN : 255 ^ FIRE;
    }
    const dx = target[0] - (read(CURSOR_X) * 2 + 30);
    const dy = target[1] - (read(CURSOR_Y) + 38);
    const stick = (dx > 2 ? RIGHT : dx < -2 ? LEFT : 0) | (dy > 1 ? DOWN : dy < -1 ? UP : 0);
    if (stick && age++ < 160) return 255 ^ stick;
    fire = 9;
    settle = 2;
    return 255;
  };
}
