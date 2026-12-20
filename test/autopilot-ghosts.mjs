// Optional live cartridge test, outside the fast suite. No snapshots or RAM writes.
import { strict as assert } from 'node:assert';
import { assetPath, missingNote, readAsset } from './external-assets.js';
import { MachineFacade } from '../src/machine-facade.js';
import { C64Machine } from '../src/machine.js';
import { loadRcheevos } from '../src/achievements/rcheevos.js';
import { matchCartridge } from '../src/autopilot/index.js';

for (const name of ['kernal', 'basic', 'chargen', 'ghosts-n-goblins-arcade-crt']) {
  if (!assetPath(name)) {
    console.log('# SKIP ' + missingNote(name));
    process.exit(0);
  }
}
const cart = readAsset('ghosts-n-goblins-arcade-crt');
const game = matchCartridge(cart, await loadRcheevos());
assert.equal(game?.title, "Ghosts 'n Goblins Arcade", "select the Arcade release");
const step = game.createPilot();
const machine = new C64Machine();
machine.loadROMs({ kernal: readAsset('kernal'), basic: readAsset('basic'), charRom: readAsset('chargen') });
machine.loadCartridge(cart);
const c64 = new MachineFacade(machine);
const r = c64.ram();
let playing = false, ice = false, climbed = false;
for (let i = 0; i < 12000; i++) {
  const action = step(c64.readRamByte);
  if (action === null) break;
  c64.setJoystick(2, action);
  machine.runFrame();
  if (!playing && r[0x7f2] === 5 && r[0x7f3] === 2 && r[0x5ba5] === 0xcd) playing = true;
  if (playing && r[0x078d] === 1) {
    if (!ice) {
      assert.equal(r[0x7f2], 5, 'clear the graveyard without losing a life');
      assert.ok(r[0x7f0] || r[0x7f1], 'score points on the way');
      ice = true;
    }
    if (r[0xaf] === 14 && !r[0x7e6]) {
      const x = r[0x3234] * 8 + r[0x701] + r[95] + (r[127] ? 256 : 0) - 16;
      const y = r[0x3235] * 8 + r[0x702] + r[111] - 32;
      if (i % 150 === 0) console.log('Ice', i, x, y);
      if (x > 300 && y < 170 && y > 130) climbed = true;
      if (climbed && x > 500) break;
    }
  }
  if (playing && i % 400 === 0) console.log('Scroll', r[0x703], 'lives', r[0x7f2]);
}
assert.ok(playing, 'start an untrained game');
assert.ok(ice, 'get the key and enter the ice level');
assert.ok(climbed, 'climb the first ice shelves');
console.log("ok  - Ghosts 'n Goblins Arcade clears the graveyard and climbs the ice shelves");
