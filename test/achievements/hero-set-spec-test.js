// Spec tests for the H.E.R.O. achievement set (server/sets/hero.json, Activision 1984 on the OneLoad64
// cartridge) under rcheevos, on synthesized RAM laid out as the game keeps it:
//   $00B1 $FF in the demo and at game over, 0 while playing. $0051 samples the joystick.
//   $0098 starts at six and counts spare lives in steps of two. $00A5 bit 7 marks a million points.
//   $0058 the level, counted from 0. $0053-$0055 the score in BCD, high byte first.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRcheevos, EVENT } from '../../src/achievements/rcheevos.js';
import { checkSet } from '../../server/games.mjs';
import { assetPath, missingNote } from '../external-assets.js';

let testNo = 0, failing = 0, current = [];
function expect(cond, msg) { if (!cond) current.push(msg); }
function ok(label) {
  testNo++;
  if (!current.length) console.log(`ok  - test ${testNo}: ${label}`);
  else {
    failing++;
    console.log(`FAIL test ${testNo}: ${label}`);
    for (const m of current) console.log(`     - ${m}`);
    current = [];
  }
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const set = checkSet(JSON.parse(fs.readFileSync(path.join(root, 'server/sets/hero.json'), 'utf8')), 'hero.json');
const rc = await loadRcheevos();
const ram = new Uint8Array(0x10000);
const HASH = '036909ac2dbedc273a2b2cb0474e3dda';

const unlocked = new Set(), boards = [];
const events = (type) => boards.filter((e) => e.type === type);
function activate() {
  rc.clear(); unlocked.clear(); boards.length = 0; ram.fill(0);
  for (const l of set.leaderboards) expect(rc.activateLeaderboard(l.id, l.definition) === 0, 'Hiscores parses');
  return set.achievements.map((a) => rc.activateAchievement(a.id, a.memaddr));
}
function frame() {
  for (const e of rc.doFrame(ram)) {
    if (e.type === EVENT.ACHIEVEMENT_TRIGGERED) unlocked.add(e.id);
    else if (e.type >= EVENT.LBOARD_STARTED && e.type <= EVENT.LBOARD_TRIGGERED) boards.push({ ...e });
  }
}
const frames = (n) => { for (let i = 0; i < n; i++) frame(); };
const names = () => set.achievements.filter((a) => unlocked.has(a.id)).map((a) => a.title).sort();
function expectNames(label, want) {
  const got = names().join(', '), exp = [...want].sort().join(', ');
  expect(got === exp, `${label}: got ${got || 'none'}, want ${exp || 'none'}`);
}
const score = (n) => { const s = String(n).padStart(6, '0'); for (let i = 0; i < 3; i++) ram[0x53 + i] = parseInt(s.slice(2 * i, 2 * i + 2), 16); frames(2); };
const level = (n) => { ram[0x58] = n - 1; frames(2); };
function demo() { ram[0xb1] = 0xff; ram[0x51] = 0; frames(2); }
function start() { ram[0xb1] = 0; ram[0x51] = 0xff; ram[0x98] = 6; ram[0xa5] = 0; score(0); }
/** A new game on level 1. */
function begin() { activate(); demo(); start(); }

// 1. Every condition parses, and the set names the cartridge.
{
  const codes = activate();
  codes.forEach((c, i) => expect(c === 0, `condition ${i} parses (code ${c})`));
  expect(set.hashes.some((h) => h.hash === HASH), 'the set names the cartridge');
  ok(`all ${set.achievements.length} achievements parse`);
}

// 2. The listed hash is the cartridge's rcheevos hash.
{
  let file = null;
  try { file = assetPath('hero-crt'); } catch { /* not registered */ }
  if (!file) {
    let note = 'hero-crt is not registered in test/external-assets.json';
    try { note = missingNote('hero-crt'); } catch { /* keep the note */ }
    console.log(`ok  - test ${++testNo}: the cartridge hashes to the listed hash # SKIP ${note}`);
  } else {
    expect(rc.hash(fs.readFileSync(file)) === HASH, `${path.basename(file)} hashes to ${HASH}`);
    ok('the cartridge hashes to the listed hash');
  }
}

// 3. The demo rescues miners and scores; none of it counts.
{
  activate(); frames(2); score(10000);
  demo(); score(0);
  for (let n = 2; n <= 5; n++) { level(n); score(n * 30000); }
  expectNames('the demo', []);
  expect(boards.length === 0, 'boot and the demo leave Hiscores idle');
  ok('the demo counts for nothing');
}

// 4. Rescues, level by level, and the score.
{
  begin();
  for (let n = 2; n <= 20; n++) { level(n); score(n * 6000); }
  expectNames('the whole game', ['A Hundred Thousand', 'Fifty Thousand', 'First Rescue', 'Level 10', 'Level 15', 'Level 20', 'Level 5', 'Ten Thousand']);
  ok('rescues and score');
}

// 5. A game begun on a later level does not count the levels it skipped.
{
  begin();
  level(9); level(10);
  expectNames('from level 9', ['Level 10']);
  ok('only levels reached from the one before count');
}

{
  begin();
  expect(events(EVENT.LBOARD_STARTED).length === 1, 'starting play starts one score');
  score(75);
  expect(events(EVENT.LBOARD_UPDATED).at(-1)?.value === 75, 'the first points are live');
  ram[0x98] = 0; score(123456);
  expect(events(EVENT.LBOARD_TRIGGERED).length === 0, 'the last life is playable');
  demo(); level(2);
  const posts = events(EVENT.LBOARD_TRIGGERED);
  expect(posts.length === 1 && posts[0].value === 123456, 'game over posts all six BCD digits once');
  ok('a full game with points on the last life');
}

{
  begin(); demo();
  expect(events(EVENT.LBOARD_CANCELED).length === 1, 'a scoreless game ends without posting');
  start(); score(999975);
  expect(events(EVENT.LBOARD_STARTED).length === 2, 'the next game starts a fresh attempt');
  ram[0xa5] = 0xff; score(50); demo();
  const posts = events(EVENT.LBOARD_TRIGGERED);
  expect(posts.length === 1 && posts[0].value === 1000000, 'the million-point display caps the score when its digits wrap');
  ok('zero points, replay and the score limit');
}

{
  activate(); start(); score(10000);
  expect(events(EVENT.LBOARD_STARTED).length === 1, 'recognizing a fresh game does not require seeing the demo');
  expect(events(EVENT.LBOARD_UPDATED).at(-1)?.value === 10000, 'the running score includes all five digits');
  activate(); ram[0x98] = 6; score(12000); score(50000);
  expect(boards.length === 0, 'an existing score cannot start a new attempt');
  ok('recognition at the start of play');
}

if (failing) { console.log(`\n${failing} of ${testNo} failing`); process.exit(1); }
console.log(`\nok - H.E.R.O. set: ${testNo} spec checks`);
