// Optional live cartridge test, outside the fast suite. No snapshots or RAM writes.
import { strict as assert } from 'node:assert';
import { assetPath, missingNote, readAsset } from './external-assets.js';
import { MachineFacade } from '../src/machine-facade.js';
import { C64Machine } from '../src/machine.js';
import { KEY_MAP } from '../src/cia.js';
import { loadRcheevos } from '../src/achievements/rcheevos.js';
import { cartridges, matchCartridge } from '../src/autopilot/index.js';
import { SPACE, RETURN } from '../src/autopilot/joystick.js';

for (const name of ['kernal', 'basic', 'chargen', 'maniac-mansion-crt']) {
  if (!assetPath(name)) {
    console.log('# SKIP ' + missingNote(name));
    process.exit(0);
  }
}
const cart = readAsset('maniac-mansion-crt');
const compilation = matchCartridge(cart, await loadRcheevos());
const game = cartridges.find(entry => entry.title === 'Zak McKracken');
assert.equal(compilation?.hash, game.hash, 'the compilation supports the Zak menu entry');
const step = game.createPilot();
const machine = new C64Machine();
machine.loadROMs({ kernal: readAsset('kernal'), basic: readAsset('basic'), charRom: readAsset('chargen') });
machine.loadCartridge(cart);
const c64 = new MachineFacade(machine);
const r = c64.ram();
const rooms = new Set();
let handedBack = false;
for (let i = 0; i < 140000; i++) {
  const action = step(c64.readRamByte);
  if (action === null) {
    handedBack = true;
    break;
  }
  c64.setKey(...KEY_MAP.Space, !!(action & SPACE));
  c64.setKey(...KEY_MAP.Enter, !!(action & RETURN));
  c64.setJoystick(2, action & 255);
  machine.runFrame();
  if (r[0x4a1f] === 0x25 && r[0x4a20] === 0xbd) rooms.add(r[0x6902]);
}
assert.ok(rooms.has(11), 'board the Seattle flight');
assert.ok(rooms.has(14), 'open the crystal chamber');
assert.ok(handedBack, 'yield the joystick after meeting Annie');
assert.equal(r[0x6902], 6, 'enter the Society office');
const verbs = Buffer.from(r.subarray(0xced0, 0xcf70)).toString('ascii');
assert.match(verbs, /Switch/, 'the other characters are playable');
console.log('ok  - Zak McKracken returns with the blue crystal and unlocks character switching');
