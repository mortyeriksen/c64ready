// Optional live cartridge test, outside the fast suite. No snapshots or RAM writes.
import { strict as assert } from 'node:assert';
import { assetPath, missingNote, readAsset } from './external-assets.js';
import { MachineFacade } from '../src/machine-facade.js';
import { C64Machine } from '../src/machine.js';
import { KEY_MAP } from '../src/cia.js';
import { loadRcheevos } from '../src/achievements/rcheevos.js';
import { matchCartridge } from '../src/autopilot/index.js';
import { SPACE, F3 } from '../src/autopilot/joystick.js';

for (const name of ['kernal', 'basic', 'chargen', 'last-ninja-crt']) {
  if (!assetPath(name)) {
    console.log('# SKIP ' + missingNote(name));
    process.exit(0);
  }
}
const cart = readAsset('last-ninja-crt');
const game = matchCartridge(cart, await loadRcheevos());
assert.equal(game?.title, 'The Last Ninja', 'the cartridge selects The Last Ninja');
const step = game.createPilot();
const machine = new C64Machine();
machine.loadROMs({ kernal: readAsset('kernal'), basic: readAsset('basic'), charRom: readAsset('chargen') });
machine.loadCartridge(cart);
const c64 = new MachineFacade(machine);
const r = c64.ram();
let room = 0, slept = false, armed = false, climbed = false, walked = false, protectedByMagic = false, gardens = false;
let returned = false, statue = false, dungeons = false;
let riverLives = 0, crossed = false, crossedBack = false;
let apple = false, stars = false, hit = false, staff = false;
for (let i = 0; i < 62000; i++) {
  const action = step(c64.readRamByte);
  if (action === null) assert.fail('unexpected handover in ' + String.fromCharCode(r[0x805]) + r[0xa2] + ' at ' + r[0x54] + ',' + r[0x55]);
  c64.setKey(...KEY_MAP.Space, !!(action & SPACE));
  c64.setKey(...KEY_MAP.F3, !!(action & F3));
  c64.setJoystick(2, action & 255);
  machine.runFrame();
  const level = r[0x805];
  if (level === 67) {
    const screen = r[0xa2];
    if (screen === 6 && !riverLives) riverLives = r[0x9b];
    if (riverLives && !crossed && screen === 8) crossed = true;
    if (crossed && screen === 5 && r[0x3f3]) crossedBack = true;
    if (riverLives && (screen === 6 || screen === 7)) {
      assert.equal(r[0x9b], riverLives, 'cross the Palace Gardens stones without losing a life');
    }
    if (r[0x70] === 2) staff = true;
    if (r[0xa2] === 1) gardens = true;
    if (r[0xa2] === 2 && r[0x3f3]) returned = true;
    if (r[0xa2] === 24 && !r[0x70] && r[0x279] === 7) statue = true;
  }
  if (level === 68 && r[0xa2] === 6) {
    dungeons = true;
    break;
  }
  if (level < 65 || level > 68) continue;
  if (room !== r[0xa2]) {
    room = r[0xa2];
    console.log(String.fromCharCode(level) + room, 'lives', r[0x9b], 'health', r[199]);
  }
  if (level === 65) {
    if (room === 21 && r[0x3f4]) apple = true;
    if (room === 22 && (r[0x3fa] & 127) === 5) stars = true;
    if (room === 19 && r[0x70] === 4 && (r[0x3fa] & 127) === 4 && r[0x2b9] >= 32) hit = true;
    if (room === 18 && r[0x70] === 3) armed = true;
    if (room === 20 && r[0x77] === 5) slept = true;
  } else if (level === 66) {
    if (room === 4 && r[0x279] === 5 && !r[0x70]) climbed = true;
    if (room === 10) walked = true;
    if (room === 24 && r[0xb1]) protectedByMagic = true;
  }
}
assert.ok(r[0x3f7], 'collect the sword');
assert.ok(r[0x3ee], 'collect the pouch');
assert.ok(r[0x3f0], 'collect the key');
assert.ok(r[0x3f9], 'collect the nunchaku');
assert.ok(armed, 'switch to nunchaku before the guards beyond the swamp');
assert.ok(apple, 'collect the apple on the side path');
assert.ok(stars, 'pick up the five throwing stars');
assert.ok(hit, 'defeat the guard with a throwing star');
assert.ok(staff, 'equip the bamboo cane in the gardens');
assert.ok(slept, 'put the dragon to sleep');
assert.ok(climbed, 'put the weapon away and select the claw for the cliff');
assert.ok(walked, 'cross the gap and descend the wall to the Wilderness fork');
assert.ok(r[0x3f2], 'collect the gloves before leaving the Wilderness');
assert.ok(r[0x3f8], 'collect the bamboo cane before the two stone dragons');
assert.ok(protectedByMagic, 'reach the dragons before the magic runs out');
assert.ok(gardens, 'enter the Palace Gardens');
assert.ok(crossed, 'reach the far bank of the Palace Gardens river');
assert.ok(crossedBack, 'return over the stones with the amulet');
assert.ok(returned, 'bring the amulet back across the river to the first fork');
assert.ok(r[0x3ed], 'take the flower with the gloves');
assert.ok(statue, 'approach the statue unarmed with the amulet selected');
assert.ok(dungeons, 'reach the dungeon crossroads');
assert.ok(r[0x3ec], 'collect the rope before leaving the alcove');
console.log('ok  - The Last Ninja from power-on to the dungeon crossroads');
