// Optional cartridge run from power-on. Only the joystick drives the game.
import { strict as assert } from 'node:assert';
import { assetPath, missingNote, readAsset } from './external-assets.js';
import { MachineFacade } from '../src/machine-facade.js';
import { C64Machine } from '../src/machine.js';
import { loadRcheevos } from '../src/achievements/rcheevos.js';
import { matchCartridge } from '../src/autopilot/index.js';

for (const name of ['kernal', 'basic', 'chargen', 'bomb-jack-crt']) {
  if (!assetPath(name)) {
    console.log('# SKIP ' + missingNote(name));
    process.exit(0);
  }
}

const cart = readAsset('bomb-jack-crt');
const game = matchCartridge(cart, await loadRcheevos());
assert.equal(game?.title, 'Bomb Jack', 'the cartridge selects Bomb Jack');
function powerOn() {
  const machine = new C64Machine();
  machine.loadROMs({ kernal: readAsset('kernal'), basic: readAsset('basic'), charRom: readAsset('chargen') });
  machine.loadCartridge(cart);
  return machine;
}
// Check the normal coin hunt and the uninterrupted lit-bomb routes
// independently. Chasing a coin can cross an unlit bomb.
const live = powerOn();
const hunt = game.createPilot();
const session = new MachineFacade(live);
const r = session.ram();
const powers = new Set(), bonuses = new Set(), sweeps = new Set();
let transformed = 0, clearedGalleries = false;
for (let i = 0; i < 16000; i++) {
  const powered = r[0x11ed];
  session.setJoystick(2, hunt(session.readRamByte));
  live.runFrame();
  if (r[0x315] !== 0x16 || r[0x314] !== 0x2d) continue;
  const board = r[0x150e];
  if (board === 5) {
    clearedGalleries = true;
    break;
  }
  if (board < 1 || board > 4) continue;
  assert.equal(r[0x1be6], 0, 'survive the coin hunt on board ' + board);
  if (r[0x536b] >= 3) bonuses.add(board);
  if (r[0x11ed] && !powered) {
    powers.add(board);
    transformed = 0;
    for (let n = 0; n < 7; n++) if (r[0x3880 + n] === 7) transformed++;
  }
  if (r[0x11ed] && transformed && r[0x23e6] === transformed) sweeps.add(board);
}
for (const board of [1, 2, 3, 4]) {
  assert.ok(bonuses.has(board), 'collect both B bonuses on board ' + board);
  assert.ok(powers.has(board), 'collect P on board ' + board);
  assert.ok(sweeps.has(board), 'collect every transformed enemy before power expires on board ' + board);
}
assert.ok(clearedGalleries, 'resume the bomb chain after the detours and reach board five');
console.log('ok  - Bomb Jack collects P, all transformed enemies and both B bonuses on boards 1 to 4 without dying');

const machine = powerOn();
const pilot = game.createPilot({ chasePickups: false });
const c64 = new MachineFacade(machine);
const ram = c64.ram();
const lit = [0, 0, 0];
let round = 0;
for (let i = 0; i < 14000; i++) {
  c64.setJoystick(2, pilot(c64.readRamByte));
  machine.runFrame();
  if (ram[0x315] !== 0x16 || ram[0x314] !== 0x2d) continue;
  round = ram[0x150e];
  if (round === 5) break;
  if (round >= 1 && round <= 3) {
    assert.equal(ram[0x1be6], 0, 'avoid losing a life on board ' + round);
    lit[round - 1] = Math.max(lit[round - 1], ram[0x3c5f]);
  }
}
assert.equal(round, 5, 'clear the fourth board in the same game');
assert.equal(lit[0], 23, 'follow every lit bomb after the first pickup on the pyramid');
assert.equal(lit[1], 23, 'follow every lit bomb after the first pickup at the temple');
assert.ok(lit[2] >= 20, 'earn the bonus for at least 20 lit bombs at the castle');
console.log('ok  - Bomb Jack reaches board five, lit bombs on the first three boards', lit);
