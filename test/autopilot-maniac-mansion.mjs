// Optional live cartridge test, outside the fast suite. No snapshots or RAM writes.
import { strict as assert } from 'node:assert';
import { assetPath, missingNote, readAsset } from './external-assets.js';
import { MachineFacade } from '../src/machine-facade.js';
import { C64Machine } from '../src/machine.js';
import { KEY_MAP } from '../src/cia.js';
import { loadRcheevos } from '../src/achievements/rcheevos.js';
import { matchCartridge } from '../src/autopilot/index.js';
import { SPACE } from '../src/autopilot/joystick.js';

for (const name of ['kernal', 'basic', 'chargen', 'maniac-mansion-crt']) {
  if (!assetPath(name)) {
    console.log('# SKIP ' + missingNote(name));
    process.exit(0);
  }
}
const cart = readAsset('maniac-mansion-crt');
const game = matchCartridge(cart, await loadRcheevos());
assert.equal(game?.title, 'Maniac Mansion', 'the cartridge selects Maniac Mansion');
const step = game.createPilot();
const machine = new C64Machine();
machine.loadROMs({ kernal: readAsset('kernal'), basic: readAsset('basic'), charRom: readAsset('chargen') });
machine.loadCartridge(cart);
const c64 = new MachineFacade(machine);
const r = c64.ram();
const scripts = r.subarray(0x714b, 0x715b);
const vars = r.subarray(0xff67);
const rooms = new Set();
let won = false;
for (let i = 0; i < 250000; i++) {
  const action = step(c64.readRamByte);
  if (action === null) break;
  c64.setKey(...KEY_MAP.Space, !!(action & SPACE));
  c64.setJoystick(2, action & 255);
  machine.runFrame();
  if (r[0x4a1f] !== 0x30 || r[0x4a20] !== 2 || r[0x3bff] !== 0xbd) continue;
  if (!rooms.has(vars[4])) {
    rooms.add(vars[4]);
    console.log('Room', vars[4], 'kid', vars[0]);
  }
  if (scripts.includes(58)) {
    won = true;
    break;
  }
}
assert.ok(rooms.has(45), 'start at character selection');
assert.ok(rooms.has(15), 'reach the wires in the attic');
assert.ok(rooms.has(51), 'enter the meteor room');
assert.equal(vars[18], 3, 'the Meteor Police collect the meteor');
assert.ok(won, 'the adventure runs the victory script');
console.log('ok  - Maniac Mansion rescue with the Meteor Police');
