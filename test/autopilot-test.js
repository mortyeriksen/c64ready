import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { cartridges, matchCartridge } from '../src/autopilot/index.js';
import { SPACE, F3, DOWN, LEFT, RIGHT, FIRE, UP } from '../src/autopilot/joystick.js';
import { gamesPage, pilotIndicator } from '../src/ui/autopilot.js';
import { assetPath, missingNote, readAsset } from './external-assets.js';
import { loadRcheevos } from '../src/achievements/rcheevos.js';

// Port 2 reads active-low. Grid cells run from top left to bottom right.
for (const [cell, byte] of [0xfa, 0xfe, 0xf6, 0xfb, 0xff, 0xf7, 0xf9, 0xfd, 0xf5].entries()) {
  assert.equal(pilotIndicator(byte).cell, cell, 'direction selects grid position ' + cell);
  assert.equal(pilotIndicator(byte & ~16).cell, cell, 'Fire preserves grid position ' + cell);
  assert.match(pilotIndicator(byte & ~16).label, /Fire pressed/, 'Fire is announced at position ' + cell);
}
const catalog = Array.from({ length: 50 }, (_, i) => ({ title: 'Title ' + i, hash: String(i) }));
assert.equal(gamesPage(catalog, '', null, 0).pages, 10, 'fifty games fit in ten pages');
assert.deepEqual(gamesPage(catalog, '', null, 9).entries, catalog.slice(45), 'the last five games appear on the last page');
assert.deepEqual(gamesPage(catalog, 'TITLE 4', new Set(['1', '42']), 9).entries, [catalog[42]],
  'search and library filtering combine and clamp the page to the available games');
assert.equal(gamesPage(catalog, 'unknown', null, 0).total, 0, 'empty searches show no matches');

function board() {
  const ram = new Uint8Array(65536);
  ram[0x314] = 0x2d;
  ram[0x315] = 0x16;
  ram[0x150e] = 1;
  ram[0x3372] = 134;
  ram[0x3373] = 141;
  ram[0x3376] = 1;
  return ram;
}
function bomb(ram, slot, col, row) {
  const cell = 0x400 + row * 40 + col;
  ram[0x5400 + slot * 2] = cell & 255;
  ram[0x5401 + slot * 2] = cell >> 8;
  ram[cell] = 1;
  return cell;
}

const bombJack = cartridges.find(game => game.title === 'Bomb Jack');
function createPilot(game = bombJack) {
  const step = game.createPilot();
  return bytes => step(address => bytes[address]);
}
const pilot = createPilot();
const ram = board();
assert.equal(pilot(new Uint8Array(65536)), 255, 'the controller stays neutral during cartridge boot');
const title = new Uint8Array(65536);
title[0x314] = 0x8c;
title[0x315] = 9;
const start = Array.from({ length: 100 }, () => pilot(title));
assert.ok(start.includes(239), 'the pilot presses Fire on the title screen');
assert.ok(start.indexOf(255, start.indexOf(239)) > 0, 'the start tap is released');
const left = bomb(ram, 0, 7, 12);
const right = bomb(ram, 1, 22, 12);
ram[right] = 0;
assert.equal(pilot(ram), 251, 'a bomb to the left pulls the stick left');
ram[left] = 0;
ram[right] = 1;
const untouched = ram.slice();
assert.ok(Array.from({ length: 10 }, () => pilot(ram)).includes(247), 'the same controller turns right after the left bomb disappears');
assert.deepEqual(ram, untouched, 'the pilot only reads the running game');
ram[0x1be6] = 1;
assert.equal(pilot(ram), 255, 'a lost life immediately releases the stick');
ram[0x1be6] = 0;
ram[0x1e94] = 1;
assert.equal(pilot(ram), 255, 'round transitions release the stick');
const jump = board();
bomb(jump, 0, 14, 5);
const tap = createPilot();
assert.equal(tap(jump) & 17, 0, 'an overhead bomb calls for Up and Fire from the ground');
assert.ok(Array.from({ length: 12 }, () => tap(jump)).some(b => b & 16), 'jump releases Fire for the next takeoff');
const hazard = board();
bomb(hazard, 0, 22, 12);
hazard[0x3376] = 0;
hazard[0x3880] = 1;
hazard[0x3887] = 150;
hazard[0x3888] = 141;
assert.equal(createPilot()(hazard), 251, 'an enemy between Jack and the bomb makes him steer away');
hazard[0x11ed] = 100;
assert.equal(createPilot()(hazard), 247, 'while powered up Jack keeps moving towards the bomb');
const chain = board();
chain[0x150e] = 4;
const near = bomb(chain, 3, 12, 12);
const far = bomb(chain, 9, 26, 12);
chain[far] = 2;
const follow = createPilot();
assert.equal(follow(chain), 247, 'taking over mid-chain favours the distant lit bomb over the nearest bomb');
chain[far] = 0;
chain[near] = 2;
assert.ok(Array.from({ length: 10 }, () => follow(chain)).includes(251),
  'the next lit bomb can reverse the current approach');

const glide = board();
glide[0x3376] = 0;
glide[0x3373] = 92;
glide[bomb(glide, 8, 19, 5)] = 2;
const steer = createPilot();
assert.equal(steer(glide) & 8, 0, 'the pilot glides towards the lit bomb on the opening board');
glide[0x3886] = 11;
glide[0x3893] = 164;
glide[0x3894] = 92;
assert.equal(steer(glide) & 4, 0, 'a bird in the last sprite slot interrupts a held glide before contact');
glide[0x3886] = 8;
assert.equal(createPilot()(glide) & 8, 0, 'a power coin in the same lane is safe');

const pickup = board();
pickup[0x150e] = 5;
pickup[bomb(pickup, 0, 24, 12)] = 2;
const hunt = createPilot();
const sprite = (i, kind, x) => {
  pickup[0x3880 + i] = kind;
  pickup[0x3887 + i * 2] = x;
  pickup[0x3888 + i * 2] = pickup[0x3373];
};
assert.equal(hunt(pickup), 247, 'start towards the lit bomb');
sprite(6, 8, 66);
assert.equal(hunt(pickup), 251, 'P interrupts a held movement towards the lit bomb');
sprite(6, 10, 68);
sprite(0, 7, 88);
sprite(1, 7, 158);
pickup[0x11ed] = 95;
assert.equal(hunt(pickup), 247, 'take the closest transformed enemy before B');
sprite(1, 12, 158);
assert.equal(hunt(pickup), 251, 'move on to the remaining transformed enemy');
sprite(0, 15, 88);
assert.equal(hunt(pickup), 251, 'B takes priority over the lit bomb');
sprite(6, 0, 68);
assert.equal(hunt(pickup), 247, 'resume the live bomb chain when the coins are gone');
pickup[0x11ed] = 0;
sprite(0, 7, 88);
assert.equal(createPilot()(pickup), 247, 'stop pursuing transformed enemies when power expires');

const crossing = board();
crossing[0x150e] = 4;
crossing[bomb(crossing, 2, 26, 12)] = 2;
crossing[0x3880] = 1;
crossing[0x3887] = 164;
crossing[0x3888] = 100;
const watch = createPilot();
assert.equal(watch(crossing), 247, 'a robot clear of the path allows a run');
crossing[0x3888] += 3;
watch(crossing);
crossing[0x3888] += 3;
assert.equal(watch(crossing) & 8, 8, 'a falling robot interrupts the run before it reaches Jack’s height');

const patrol = board();
patrol[0x150e] = 2;
patrol[0x3372] = 34;
patrol[0x3373] = 61;
patrol[0x3376] = 0;
patrol[bomb(patrol, 3, 1, 3)] = 2;
patrol[0x3880] = 1;
patrol[0x3887] = 44;
patrol[0x3888] = 78;
assert.equal(createPilot()(patrol), 239, 'Jack hovers above a guarded bomb instead of dropping onto the patrol');
patrol[0x3887] = 66;
assert.equal(createPilot()(patrol), 255, 'Jack drops when the patrol leaves room to land');
const clear = board();
assert.equal(createPilot()(clear), 255, 'an empty board leaves the joystick neutral');
const blocked = board();
bomb(blocked, 0, 14, 5);
blocked.fill(255, 0x5000 + 40 * 9 + 15, 0x5000 + 40 * 9 + 20);
assert.equal(createPilot()(blocked), 251, 'Jack approaches the closer edge of an overhead platform before jumping');
const wall = board();
wall[0x3372] = 34;
wall[0x3373] = 221;
bomb(wall, 10, 1, 8);
assert.equal(createPilot()(wall), 238, 'the left column is collected with a vertical jump from the floor');
const ledge = board();
ledge[0x150e] = 2;
ledge[0x3372] = 178;
ledge[0x3373] = 125;
bomb(ledge, 6, 21, 3);
assert.equal(createPilot()(ledge), 230, 'the temple upper ledge needs an upward jump to the right from its inner gap');
const stranded = board();
stranded[0x3372] = 236;
stranded[0x3373] = 221;
bomb(stranded, 15, 21, 10);
stranded[0x150e] = 2;
const recover = createPilot();
assert.ok(Array.from({ length: 200 }, () => recover(stranded)).some(b => !(b & 4)),
  'a stalled sweep gives way to a fresh approach from the opposite direction');
const tower = board();
tower[0x150e] = 3;
tower[0x3372] = 106;
tower[0x3373] = 69;
tower[bomb(tower, 4, 7, 3)] = 2;
assert.equal(createPilot()(tower), 255 ^ LEFT, 'the castle upper ledge is clear');
tower[0x3880] = 1;
tower[0x3887] = 74;
tower[0x3888] = 70;
assert.equal(createPilot()(tower), 255 ^ RIGHT, 'take the centre gap when a patrol guards the upper ledge');
tower[0x3372] = 40;
tower[0x3373] = 221;
assert.equal(createPilot()(tower), 255, 'wait in the outside lane for the patrol to move away');
tower[0x3880] = 0;
assert.equal(createPilot()(tower), 255 ^ (UP | FIRE), 'jump when the upper ledge clears');
const gallery = board();
gallery[0x150e] = 4;
gallery[0x3372] = 92;
gallery[0x3373] = 173;
gallery[bomb(gallery, 15, 21, 10)] = 2;
assert.equal(createPilot()(gallery), 255 ^ (RIGHT | FIRE), 'jump from the shelf towards the far lit row');

const shelves = board();
shelves[0x150e] = 4;
shelves[0x3372] = 164;
shelves[0x3373] = 221;
const innerBomb = bomb(shelves, 18, 21, 16);
const lowerRow = 0x5000 + 18 * 40;
shelves.fill(255, lowerRow + 20, lowerRow + 26);
const underShelf = createPilot();
assert.equal(underShelf(shelves), 255 ^ LEFT, 'leave space for Jack’s right side at the inner shelf edge');
assert.ok(Array.from({ length: 200 }, () => underShelf(shelves)).every(b => b & FIRE),
  'a stalled approach under a shelf never triggers a blind jump');
shelves[0x3372] = 160;
assert.equal(createPilot()(shelves), 255 ^ (UP | FIRE), 'jump vertically from the clear lane beside the shelf');
shelves[0x3376] = 0;
shelves[0x3373] = 190;
assert.equal(createPilot()(shelves) & RIGHT, RIGHT, 'stay in the gap while passing the lip of the shelf');
shelves[0x3373] = 173;
assert.equal(createPilot()(shelves) & RIGHT, 0, 'turn back towards the bomb once clear of the lip');

shelves[0x3376] = 1;
shelves[0x3373] = 221;
shelves[innerBomb] = 2;
shelves[0x3372] = 228;
assert.equal(createPilot()(shelves), 255 ^ LEFT, 'approach the lit inner bomb through the centre from the outer wall');
shelves[0x3372] = 208;
shelves[0x3880] = 8;
shelves[0x3887] = 208;
shelves[0x3888] = 125;
assert.equal(createPilot()(shelves), 255 ^ RIGHT, 'take the outside gap to a power coin above the shelf');
shelves.fill(0, lowerRow + 20, lowerRow + 26);
assert.equal(createPilot()(shelves), 255 ^ (UP | FIRE), 'the live platform map determines whether a direct jump is clear');
console.log('ok  - Bomb Jack reacts to live state through active-low joystick inputs');
const rc = await loadRcheevos();
if (assetPath('bomb-jack-crt')) {
  const file = readAsset('bomb-jack-crt');
  assert.equal(file.byteLength, bombJack.size, 'the supported cartridge passes the size filter');
  assert.equal(matchCartridge(file, rc), bombJack, 'the OneLoad64 cartridge matches offline');
  console.log('ok  - Autopilot cartridge identification');
} else console.log('ok  - Autopilot cartridge identification # SKIP ' + missingNote('bomb-jack-crt'));

const crt = readFileSync(new URL('../public/lastlight-1.3.crt', import.meta.url));
const light = matchCartridge(crt, rc);
assert.equal(light?.title, 'Last Light', 'the built-in cartridge selects its own pilot');
crt[crt.length - 1] ^= 1;
assert.equal(matchCartridge(crt, rc), null, 'size alone cannot select a pilot');
const climb = createPilot(light);
const route = new Uint8Array(65536);
assert.equal(climb(route), 255, 'loading is neutral');
route[0xc000] = 2;
route[0xc020] = 1;
route[0xc019] = 100;
route[0xc0d0] = 0;
route[0xc0d1] = 1;
route[0xc100 + 63] = 103;
route[0xc200 + 63] = 2;
route[0xc240 + 63] = 16;
assert.equal(climb(route), 246, 'a short gap at the ring wrap calls for Right and Up');
route[0xc020] = 0;
assert.equal(createPilot(light)(route), 247, 'a new controller does not inherit a held jump');
assert.equal(climb(route), 246, 'a hop holds Up through its second frame');
assert.equal(climb(route), 247, 'a hop releases Up while still moving forward');
route[0xc020] = 1;
route[0xc200 + 63] = 3;
route[0xc06b] = 1;
assert.equal(climb(route), 247, 'the pilot crosses a closed hatch with time to spare');
route[0xc318] = 42;
assert.equal(climb(route), 246, 'the pilot jumps a hatch that will open during crossing');
route[0xc200 + 63] = 4;
route[0xc280 + 63] = 32;
route[0xc502] = 20;
assert.equal(createPilot(light)(route), 255, 'a raised lift leaves an open shaft');
route[0xc502] = 0;
assert.equal(createPilot(light)(route), 247, 'a level lift is safe to board');
route[0xc200 + 63] = 5;
route[0xc501] = 23;
assert.equal(createPilot(light)(route), 255, 'the pilot waits when a car will leave before boarding');
route[0xc501] = 0;
assert.equal(createPilot(light)(route), 247, 'the pilot boards a newly docked car');
route[0xc034] = 1;
route[0xc03b] = 120;
const fight = createPilot(light);
assert.equal(fight(route), 231, 'an armed player strikes a nearby guard');
assert.equal(fight(route), 247, 'the sword button releases between swings');
route[0xc000] = 3;
assert.equal(fight(route), 255, 'the pilot leaves a paused climb alone');
console.log('ok  - Last Light cartridge, route decisions and combat');

const mansion = cartridges.find(game => game.title === 'Maniac Mansion');
if (assetPath('maniac-mansion-crt')) {
  assert.equal(matchCartridge(readAsset('maniac-mansion-crt'), rc), mansion,
    'the Maniac Mansion and Zak McKracken cartridge selects the mansion pilot');
} else console.log('ok  - Maniac Mansion cartridge identification # SKIP ' + missingNote('maniac-mansion-crt'));
{
  const move = createPilot(mansion);
  const scene = new Uint8Array(65536);
  const ticks = n => Array.from({ length: n }, () => move(scene));
  assert.ok(ticks(1200).every(input => input === 255), 'unknown boot screens receive no input');
  scene[0x4a1f] = 0x30;
  scene[0x4a20] = 2;
  scene[0x3bff] = 0xbd;
  scene[0xff67 + 4] = 45;
  scene[0xcb7f] = 13;
  scene[0xcb81] = 28;
  const before = scene.slice();
  assert.ok(ticks(150).includes(255 ^ (RIGHT | DOWN)), 'start moving towards Syd within three seconds');
  assert.deepEqual(scene, before, 'the pointer moves only through joystick inputs');
  scene[0xcb7f] = 40;
  scene[0xcb81] = 120;
  const select = ticks(20);
  assert.ok(select.includes(255 ^ FIRE), 'tap Fire over Syd');
  assert.equal(select.at(-1), 255, 'release before selecting Bernard');
  scene[0xff67 + 20] = 1;
  const resume = createPilot(mansion);
  assert.ok(Array.from({ length: 1300 }, () => resume(scene)).includes(null),
    'a new controller hands back an adventure already in progress');
}
console.log('ok  - Maniac Mansion selection and handover');

{
  const zak = cartridges.find(game => game.title === 'Zak McKracken');
  assert.deepEqual(gamesPage(cartridges, '', new Set([mansion.hash]), 0).entries,
    [mansion, zak], 'one compilation provides both adventure rows in the library');
  const scene = new Uint8Array(65536);
  scene[0x11a1] = 0xfe;
  scene[0x11a2] = 0x11;
  scene[0x1267] = 0x10;
  scene[0x314] = 0x31;
  const move = createPilot(zak);
  const ticks = n => Array.from({ length: n }, () => move(scene));
  const menu = ticks(1300);
  assert.ok(menu.includes(255 ^ FIRE), 'Zak selects the first compilation entry');
  assert.ok(!menu.includes(255 ^ DOWN), 'Zak leaves the Mansion entry alone');
  scene[0x11a1] = 0;
  scene[0x4a1f] = 0x25;
  scene[0x4a20] = 0xbd;
  scene[0x6902] = 8;
  assert.ok(ticks(13000).includes(null), 'do not click bedroom objects on a game already at the airport');
}
console.log('ok  - Zak McKracken menu and room guard');

{
  const set = JSON.parse(readFileSync(new URL('../server/sets/ghosts-n-goblins-arcade.json', import.meta.url)));
  const game = cartridges.find(entry => entry.title === set.title);
  assert.equal(game.hash, set.hashes[0].hash, 'Ghosts uses the Arcade achievement cartridge');
  const name = 'ghosts-n-goblins-arcade-crt';
  if (assetPath(name)) assert.equal(matchCartridge(readAsset(name), rc), game, 'recognise the Arcade CRT');
  else console.log('ok  - Ghosts cartridge identification # SKIP ' + missingNote(name));
  const scene = new Uint8Array(65536);
  const start = createPilot(game);
  const taps = Array.from({ length: 100 }, () => start(scene));
  assert.ok(taps.slice(0, 50).includes(255 ^ FIRE), 'tap Fire within one PAL second of enabling the pilot');
  assert.ok(taps.includes(255), 'release Fire so the next screen can detect a new press');
  assert.ok(taps.slice(50).includes(255 ^ FIRE), 'keep tapping through the loading screens');
  scene[0x5ba5] = 0xcd;
  scene[0x7f2] = 5;
  scene[0x7f3] = 2;
  const move = createPilot(game);
  scene[0x5f] = 100;
  scene[0x6f] = 100;
  let first = 255;
  for (let n = 0; n < 900 && first === 255; n++) first = move(scene);
  assert.equal(first, 255 ^ RIGHT, 'leave the opening scene');
  assert.equal(move(scene), 255 ^ RIGHT, 'Arthur holds fire on a clear path');
  scene[0xa0] = 4;
  scene[0x90] = 0x61;
  scene[0x50] = 152;
  scene[0x60] = 100;
  const before = scene.slice();
  const actions = Array.from({ length: 8 }, () => move(scene));
  assert.ok(actions.includes(255 ^ (RIGHT | FIRE)), 'Arthur fires toward a zombie');
  assert.ok(actions.includes(255 ^ RIGHT), 'Arthur releases Fire between shots');
  assert.deepEqual(scene, before, 'the Arcade pilot never alters game RAM');
  scene[0xa0] = 9;
  scene[0x50] = 122;
  move(scene);
  scene[0x50] = 124;
  assert.equal(move(scene), 255 ^ RIGHT, 'leave an outgoing shot alone');
  scene[0x50] = 122;
  assert.equal(move(scene), 255 ^ (RIGHT | UP), 'jump over a low incoming shot');
  scene[0xa0] = 17;
  scene[0x60] = 87;
  move(scene);
  scene[0x50] = 120;
  assert.equal(move(scene), 255 ^ DOWN, 'duck under a high incoming shot');
  scene[0x7eb] = 1;
  assert.equal(move(scene), null, 'hand back control on a lost life');
  scene[0x7eb] = 0;
  scene[0x78d] = 1;
  assert.equal(createPilot(game)(scene), null, 'do not play graveyard inputs in the ice level');
  const run = createPilot(game);
  scene[0x78d] = 0;
  run(scene);
  scene[0xaf] = 14;
  scene[0x76f] = 64;
  scene[0x90] = 0;
  for (let stage = 1; stage <= 5; stage++) {
    scene[0x78d] = stage;
    scene[0x7e6] = 1;
    assert.equal(run(scene), 255, 'release controls between stages');
    scene[0x7e6] = 0;
    scene[0x5f] = 16 + [0, 156, 48, 92, 80, 80][stage];
    scene[0x3235] = stage >= 4 ? 130 : 20;
    let action = 255;
    for (let n = 0; n < 900 && action === 255; n++) action = run(scene);
    assert.equal(action, 255 ^ (stage === 1 ? UP | RIGHT : RIGHT), 'enter stage ' + (stage + 1));
  }
  scene[0x78d] = 6;
  assert.equal(run(scene), null, 'release the stick after the tower');
}
console.log('ok  - Ghosts Arcade input and handover');

const ninjaSet = JSON.parse(readFileSync(new URL('../server/sets/last-ninja.json', import.meta.url)));
const ninja = cartridges.find(game => game.title === ninjaSet.title);
assert.equal(ninja.hash, ninjaSet.hashes[0].hash, 'The Last Ninja targets the same release as Achievements');
if (assetPath('last-ninja-crt')) {
  assert.equal(matchCartridge(readAsset('last-ninja-crt'), rc), ninja, 'the MultiLoad64 EasyFlash cartridge selects its pilot');
} else console.log('ok  - The Last Ninja cartridge identification # SKIP ' + missingNote('last-ninja-crt'));

const ar = new Uint8Array(65536);
const play = createPilot(ninja);
const sample = (n = 40) => Array.from({ length: n }, () => play(ar));
assert.ok(sample().every(v => v === 255), 'no input during EasyFlash boot');
ar[0xffff] = 0x0d;
ar[0xfffe] = 0xf2;
assert.ok(sample(100).includes(239), 'the title accepts Fire');
ar[0xffff] = 0x55;
ar[0xfffe] = 0x4d;
ar[0x805] = 65;
ar[0x9b] = 3;
ar[0xa2] = 1;
ar[0x54] = 96;
ar[0x55] = 106;
assert.equal(sample().at(-1), 245, 'head southeast for the sword');
ar[0x3f7] = 1;
const equip = sample(70);
assert.ok(equip.includes(511), 'Space selects the sword with port 2 centred');
assert.equal(equip.at(-1), 255, 'the Space tap ends even if selection is delayed');
ar[0x70] = 1;
ar[0x54] = 80;
assert.equal(play(ar), 246, 'return northeast once armed');
ar[0xa2] = 2;
ar[0x56] = 94;
ar[0x57] = 106;
ar[0x69] = 1;
const blows = sample(50).slice(15);
assert.ok(blows.includes(235) && blows.includes(255), 'sword attacks alternate with releasing Fire');
ar[0x2b9] = 32;
assert.ok(sample().every(v => v & 16), 'stop attacking a defeated guard');
ar[0xa2] = 15;
ar[0x3fb] = 3;
ar[0x54] = 168;
ar[0x55] = 81;
assert.equal(sample().at(-1), 230, 'jump from the branch across the swamp');
ar[0xa2] = 20;
assert.ok(sample(90).includes(511), 'cycle to smoke bombs at the dragon');
ar[0x70] = 5;
ar[0x54] = 49;
ar[0x55] = 103;
assert.ok(sample(100).includes(231), 'throw a smoke bomb from the boulder');
ar[0x77] = 5;
assert.equal(play(ar), 246, 'pass the sleeping dragon without another throw');
ar[0xa2] = 25;
sample();
ar[0xa2] = 0;
assert.equal(play(ar), 255, 'centre the stick during the level transition');
ar[0xffff] = 0xcd;
ar[0xfffe] = 0x6b;
assert.ok(sample(100).includes(239), 'Fire advances the level card');
ar[0xffff] = 0x55;
ar[0xfffe] = 0x4d;
ar[0x805] = 66;
ar[0xa2] = 1;
ar[0x3f9] = 1;
assert.ok(sample(70).includes(255 | SPACE), 'prefer nunchaku after collecting them');
ar[0x70] = ar[0xd6] = 3;
ar[0xa2] = 2;
ar[0xcb] = 0x81;
ar[0x2b9] = 0;
ar[0x57] = ar[0x55];
ar[0x69] = 1;
for (const [distance, strike] of [[14, DOWN], [23, LEFT], [31, RIGHT]]) {
  ar[0x56] = ar[0x54] + distance;
  const attacks = sample(32).slice(-15);
  assert.ok(attacks.includes(255 ^ (strike | FIRE)), 'choose a strike in range at distance ' + distance);
  assert.ok(attacks.includes(255), 'release Fire between strikes at distance ' + distance);
}
ar[0xcb] = 0;
ar[0xa2] = 4;
ar[0x3f1] = 1;
assert.ok(sample(64).includes(255 | SPACE), 'put weapons away to climb');
ar[0x70] = ar[0xd6] = 0;
assert.ok(sample(64).includes(255 | F3), 'choose the claw with F3');
ar[0x279] = 5;
assert.equal(play(ar), 255 ^ (UP | RIGHT), 'approach the cliff with the claw');
ar[0x70] = ar[0xd6] = 3;
ar[0xa2] = 17;
ar[0x54] = 60;
assert.equal(sample().at(-1), 255 ^ (DOWN | RIGHT), 'pass the timed powder before getting gloves');
ar[0x3f2] = 1;
assert.equal(play(ar), 255 ^ (UP | RIGHT), 'return for the powder with gloves');
ar[0xb1] = 35;
assert.equal(play(ar), 255 ^ (UP | LEFT), 'head back to the river while protected');
{
  const river = ar.slice();
  const cross = createPilot(ninja);
  river[0x805] = 67;
  river[0xa2] = 6;
  river[0x3f3] = 0;
  river[0x54] = 132;
  river[0x55] = 97;
  river[0x51] = 128;
  for (let i = 0; i < 20; i++) cross(river);
  assert.equal(cross(river) ^ 255, UP | LEFT, 'align with the first stone using the fractional height');
  river[0x51] = 64;
  assert.equal(cross(river) ^ 255, UP | RIGHT, 'stay on the aligned diagonal to the stones');
  river[0xa2] = 7;
  river[0x54] = 20;
  river[0x55] = 139;
  assert.equal(cross(river) ^ 255, UP | RIGHT, 'finish the approach before turning');
  river[0x51] = 0;
  assert.equal(cross(river) ^ 255, DOWN | RIGHT, 'turn on the bank before stepping into the water');
  river[0x54] = 96;
  river[0x51] = 128;
  river[0x6d] = 12;
  assert.ok(Array.from({ length: 24 }, () => cross(river)).every(v => v === 255),
    'wait for the landing even when the jump animation lasts longer than usual');
  river[0x6d] = 0;
  assert.equal(cross(river) ^ 255, UP | RIGHT | FIRE, 'jump from a good landing without walking off the stone');
}
ar[0x805] = 68;
ar[0xa2] = 11;
ar[0xcb] = 0x85;
ar[0x54] = 84;
ar[0x56] = 105;
ar[0x57] = ar[0x55];
assert.equal(sample(80).at(-1), 255 ^ (UP | LEFT), 'back out of the approaching skeleton’s reach');
ar[0x54] = 80;
ar[0x6f] = 0x24;
assert.equal(play(ar), 255 ^ (DOWN | LEFT), 'go below the fallen skeleton even with no damage on its meter');
ar[0x54] = 68;
assert.equal(play(ar), 255 ^ (DOWN | RIGHT), 'pass below the bones before taking the exit');
ar[0x54] = 117;
assert.equal(play(ar), 255 ^ (DOWN | LEFT), 'take the south-west fork toward the apple');
ar[0xcb] = 0;
ar[0x54] = 60;
for (const [level, screen, item, name] of [
  [67, 15, 6, 'gloves for the flower'], [67, 24, 7, 'amulet at the statue'],
  [68, 23, 0, 'rope for the ladder'], [69, 7, 4, 'key for the palace'],
  [70, 10, 1, 'flower for the vase'], [70, 11, 3, 'bottle for the dog'],
]) {
  ar[0x805] = level;
  ar[0xa2] = screen;
  ar[0x70] = ar[0xd6] = screen === 24 || screen === 11 ? 0 : 3;
  ar[0x3ec + item] = 1;
  ar[0x279] = 10;
  const keys = sample(200);
  assert.ok(keys.includes(255 | F3), 'tap F3 to select the ' + name);
  ar[0x279] = item;
  assert.equal(play(ar) & F3, 0, 'release F3 after selecting the ' + name);
}
ar[0x77] = 7;
ar[0x56] = 208;
assert.ok(sample(90).includes(255 ^ (RIGHT | FIRE)), 'throw the sleeping bottle at the approaching dog');
ar[0x77] = 8;
assert.ok(sample().every(v => v & FIRE), 'stop throwing when the dog sleeps');
ar[0xa2] = 14;
ar[0xcb] = 0x88;
ar[0x54] = 149;
ar[0x56] = 130;
ar[0x6d] = 3;
ar[0x70] = ar[0xd6] = 3;
assert.equal(sample(120).at(-1), 255 ^ (DOWN | RIGHT), 'step back from Kunitoki to make room for the nunchaku');
ar[0x56] = 118;
assert.ok(sample().includes(255 ^ (RIGHT | FIRE)), 'strike Kunitoki at long range');
ar[0xa2] = 15;
ar[0x3f5] = 1;
assert.equal(play(ar), null, 'hand back control after collecting the scrolls');
ar[0x805] = 65;
ar[0xa2] = 12;
const stalled = createPilot(ninja);
let released = false;
for (let i = 0; i < 2500; i++) {
  if (stalled(ar) === null) { released = true; break; }
}
assert.ok(released, 'a blocked route gives control back to the player');
console.log('ok  - The Last Ninja cartridge, fork, combat, weapon selection and swamp');

const commando = cartridges.find(game => game.title === 'Commando Arcade');
if (assetPath('commando-arcade-crt')) {
  assert.equal(matchCartridge(readAsset('commando-arcade-crt'), rc), commando,
    'the Nostalgia EasyFlash cartridge selects Commando Arcade');
} else console.log('ok  - Commando Arcade identification # SKIP ' + missingNote('commando-arcade-crt'));
const soldier = new Uint8Array(65536);
const advance = createPilot(commando);
soldier[0xfffe] = 0xc7;
soldier[0xffff] = 0x3e;
soldier[0x410] = 5;
soldier[0x405] = 0xa0;
soldier[0x0e] = 0x9b;
soldier[0x80] = 163;
soldier[0x90] = 175;
for (let area = 0; area < 8; area++) {
  soldier[0x4f3] = area;
  soldier[0x403] = 130;
  soldier[0x3ef1] = 0;
  const clean = soldier.slice();
  const taps = Array.from({ length: 20 }, () => advance(soldier));
  assert.ok(taps.every(byte => !(byte & UP)), 'advance on open ground in area ' + (area + 1));
  assert.ok(taps.filter((v, i) => !(v & FIRE) && (taps[i - 1] & FIRE)).length >= 2, 'tap Fire repeatedly');
  assert.deepEqual(soldier, clean, 'the controller only reads area ' + (area + 1));
  soldier[0x403] = 0;
  soldier[0x4ff] = 5;
  soldier[0x80] = 169;
  assert.ok(Array.from({ length: 24 }, () => advance(soldier)).every(v => !(v & FIRE)),
    'hold Fire for a grenade on reaching the gate');
  soldier[0x3ef1] = 1;
  assert.equal(advance(soldier), 255, 'release the joystick after the gate');
}
soldier[0x3ef1] = 0;
soldier[0x403] = 62;
soldier[0x4f3] = 5;
assert.equal(advance(soldier) & DOWN, 0, 'back away from the bridge rail before crossing');
{
  const wall = soldier.slice();
  wall[0x4f3] = 0;
  wall[0x403] = 130;
  const escape = createPilot(commando);
  const direction = () => (escape(wall) ^ 255) & 15;
  const pushing = () => Array.from({ length: 100 }, direction);
  assert.ok(pushing().every(d => d === UP), 'allow two PAL seconds of pushing while Fire cycles');
  const side = direction();
  assert.ok(side === LEFT || side === RIGHT, 'step sideways after two seconds without movement');
  assert.equal(direction(), side, 'commit to the escape instead of immediately returning to the wall');
  wall[0x410]--;
  assert.equal(direction(), UP, 'discard a detour on respawn');
  wall[0x90]++;
  for (let i = 0; i < 160; i++) {
    wall[0x402] = i % 8;
    if (i % 8 === 0) wall[0x403]--;
    assert.equal(direction(), UP, 'scrolling counts as progress with a stationary screen sprite');
  }
  wall[0x4f3] = 5;
  wall[0x403] = 62;
  assert.ok(pushing().every(d => d === DOWN), 'give a bridge approach its own timeout');
  assert.ok(!(direction() & DOWN), 'escape even when the bridge route demands the blocked direction');
  wall[0x3ef1] = 1;
  assert.equal(direction(), 0, 'gate clearance cancels an escape');
  wall[0x3ef1] = 0;
  wall[0x4f3] = 7;
  wall[0x403] = 180;
  wall[0x90] = 151;
  wall[0x80] = 180;
  assert.ok(Array.from({ length: 140 }, direction).every(d => d === RIGHT),
    'the opening drop does not count as pushing against a wall');
}

// On open ground the shortest route is straight up. A shot to the side
// should be worth leaving that line, but only while a target is there.
const flank = soldier.slice();
flank[0x4f3] = 0;
flank[0x403] = 130;
flank[0x80] = 163;
flank[0x90] = 175;
flank[0x492] = 5;
flank[0x85] = 163;
flank[0x95] = 245;
const engage = createPilot(commando);
const burst = Array.from({ length: 10 }, () => engage(flank) ^ 255);
assert.ok(burst.includes(RIGHT | FIRE), 'turn and shoot at a soldier crossing the right flank');
assert.ok(burst.includes(RIGHT), 'release Fire between shots while aiming sideways');
const pinned = createPilot(commando);
for (let i = 0; i < 50; i++) pinned(flank);
assert.ok((pinned(flank) ^ 255) & UP, 'resume advancing if the target stays out of reach');
const ambush = flank.slice();
ambush[0x493] = 8;
ambush[0x86] = 163;
ambush[0x96] = 217;
ambush[0x473] = 254;
assert.ok(createPilot(commando)(ambush) & RIGHT, 'avoid running into an incoming bullet to line up a shot');
flank[0x492] = 6;
assert.ok((engage(flank) ^ 255) & UP, 'advance when the soldier falls');
flank[0x492] = 8;
assert.ok((engage(flank) ^ 255) & UP, 'do not turn to shoot an enemy bullet');
flank[0x492] = 24;
flank[0x85] = 103;
flank[0x95] = 85;
assert.equal((engage(flank) ^ 255) & 15, UP | LEFT, 'line up a diagonal shot at six pixels across for four up');
flank[0x85] = 143;
flank[0x95] = 9;
flank[0xc5] = 1;
flank[0x482] = 2;
assert.equal((engage(flank) ^ 255) & 15, RIGHT, 'lead a moving soldier beyond the 256-pixel boundary');
flank[0x85] = 220;
assert.ok((engage(flank) ^ 255) & UP, 'leave distant soldiers behind instead of retreating');
console.log('ok  - Commando Arcade navigation and firing in all eight areas');
