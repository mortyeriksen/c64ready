// Optional cartridge run from power-on. Only the joystick drives the game.
import { strict as assert } from 'node:assert';
import { assetPath, missingNote, readAsset } from './external-assets.js';
import { MachineFacade } from '../src/machine-facade.js';
import { C64Machine } from '../src/machine.js';
import { loadRcheevos } from '../src/achievements/rcheevos.js';
import { matchCartridge } from '../src/autopilot/index.js';

for (const name of ['kernal', 'basic', 'chargen', 'commando-arcade-crt']) {
  if (!assetPath(name)) {
    console.log('# SKIP ' + missingNote(name));
    process.exit(0);
  }
}

const cart = readAsset('commando-arcade-crt');
const game = matchCartridge(cart, await loadRcheevos());
assert.equal(game?.title, 'Commando Arcade', 'the cartridge selects Commando Arcade');
// Play the opening campaign continuously. Exercise the later maps through
// the cartridge's own level selector, with the normal five lives per start.
if (process.argv[2]) {
  const area = Number(process.argv[2]);
  const end = Number(process.argv[3] ?? area);
  assert.ok(Number.isInteger(area) && area >= 1 && area <= 8);
  assert.ok(Number.isInteger(end) && end >= area && end <= 8);
  play(area, end);
} else {
  play(1, 4);
  for (let area = 5; area <= 8; area++) play(area, area);
}

function play(area, end) {
  const machine = new C64Machine();
  machine.loadROMs({ kernal: readAsset('kernal'), basic: readAsset('basic'), charRom: readAsset('chargen') });
  machine.loadCartridge(cart);
  const c64 = new MachineFacade(machine);
  const r = c64.ram();
  function tap(bits) {
    for (let i = 0; i < 16; i++) {
      c64.setJoystick(2, i < 6 ? 255 ^ bits : 255);
      machine.runFrame();
    }
  }
  if (area > 1) {
    // Select STARTING LEVEL NUMBER in the cartridge menu, leaving all other settings alone.
    for (let i = 0; i < 710; i++) {
      c64.setJoystick(2, i < 680 && i % 86 < 8 ? 239 : 255);
      machine.runFrame();
    }
    for (let i = 0; i < 3; i++) tap(1);
    for (let i = 1; i < area; i++) tap(16);
    for (let i = 0; i < 3; i++) tap(2);
  }
  const pilot = game.createPilot();
  const sprites = new Uint8Array(11);
  let defeated = 0;
  let spent = false, fired = false, lives = 0, started = false, gate = false;
  let current = area;
  let previousX = -1, previousY = -1, previousMove = 0, pushing = 0;
  for (let i = 0; i < 10500 * (end - area + 1); i++) {
    const action = pilot(c64.readRamByte);
    if (action === null) break;
    c64.setJoystick(2, action);
    const grenades = r[0x4ff];
    const approaching = started && !gate && r[0x403] > 0;
    if (approaching) {
      const x = r[0x90] + (r[0xc0] & 1) * 256;
      const y = r[0x403] * 8 + r[0x80] - (r[0x402] & 7);
      const move = ~action & 15;
      if (fired && move && x === previousX && y === previousY && move === previousMove) {
        pushing++;
        assert.ok(pushing < 100, 'change direction within two PAL seconds at ' + x + ',' + y);
      } else pushing = 0;
      previousX = x;
      previousY = y;
      previousMove = move;
      for (let s = 5; s < 16; s++) sprites[s - 5] = r[0x48d + s];
    }
    machine.runFrame();
    if (r[0xffff] !== 0x3e || r[0xfffe] !== 0xc7) continue;
    if (!started && r[0x4f3] === current - 1 && r[0x403] > 0 && (current > area || r[0x410] === 5)) started = true;
    if (!started) continue;
    if (approaching) {
      // The defeat animation (6) persists across frames. Count its onset
      // only, excluding scrolling off screen and the gate reinforcements.
      for (let s = 5; s < 16; s++) {
        if (sprites[s - 5] !== 6 && r[0x48d + s] === 6) defeated++;
      }
    }
    if (lives !== r[0x410]) {
      lives = r[0x410];
      console.log('Area', r[0x4f3] + 1, 'rows', r[0x403], 'lives', lives);
      if (!lives) break;
    }
    if (r[0x4ff] < grenades) spent = true;
    if (r[0x48e] === 1 || r[0x48f] === 1) fired = true;
    if (!gate && !r[0x403] && r[0x80] >= 109 && r[0x80] <= 190) {
      gate = true;
      console.log('Area', current, 'enemies defeated before the gate', defeated);
      assert.ok(defeated >= 10, 'engage at least ten soldiers on the approach to gate ' + current);
    }
    if (gate && (r[0x3ef1] || r[0x4f3] !== current - 1)) {
      assert.ok(fired, 'tap Fire to shoot in area ' + current);
      assert.ok(spent, 'throw a grenade in area ' + current);
      console.log('ok  - Commando Arcade clears area', current);
      if (++current > end) return;
      defeated = 0;
      started = gate = fired = spent = false;
    }
  }
  assert.fail('did not clear area ' + current + (gate ? ' at the gate' : ' on the approach'));
}
