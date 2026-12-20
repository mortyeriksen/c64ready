// Run after npm run build. This boots a real cartridge outside the fast suite.
import { strict as assert } from 'node:assert';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { assetPath, missingNote, readAsset } from './external-assets.js';
import { createGuideContext } from '../tools/guide-context.mjs';

for (const name of ['kernal', 'basic', 'chargen']) {
  if (!assetPath(name)) {
    console.log('# SKIP ' + missingNote(name));
    process.exit(0);
  }
}
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const server = await preview({ logLevel: 'silent', preview: { host: '127.0.0.1', port: 0 } });
try {
  const ctx = await createGuideContext(browser, { serviceWorkers: 'block' });
  await ctx.addInitScript(() => {
    localStorage.setItem('c64emu.installDismissed', '1');
    localStorage.setItem('c64emu.splashSeen', '1');
    localStorage.setItem('c64emu.achievements', 'off');
    localStorage.setItem('c64emu.chat.server', 'ws://' + location.host + '/chat');
  });
  const page = await ctx.newPage(), errors = [], calls = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', req => { if (req.url().includes('/api/games/')) calls.push(req.url()); });
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/');
  await page.waitForSelector('#btn-power:not([disabled])');
  const toggle = page.locator('#btn-autopilot');
  const achievements = page.locator('#btn-achievements-toggle');
  const game = page.locator('#achievements-game');
  const auto = page.locator('#btn-model-viewer-autopilot');
  const input = page.locator('#crt-input');
  const pressed = async button => await button.getAttribute('aria-pressed') === 'true';
  const load = buffer => input.setInputFiles({ name: 'renamed.crt', mimeType: 'application/octet-stream', buffer });
  assert.ok(await page.locator('#autopilot-card').isHidden(), 'Autopilot starts hidden');
  await page.click('.panel-restore-btn');
  await page.locator('.panel-restore-list').getByRole('button', { name: 'Autopilot', exact: true }).click();
  await page.keyboard.press('Escape');
  assert.ok(await toggle.isDisabled(), 'Autopilot needs a supported cartridge');
  const games = page.locator('#pilot-games');
  const grid = page.locator('#pilot-grid');
  assert.equal(await grid.locator('i').count(), 9, 'the stick has nine positions');
  assert.ok(await grid.locator('i:nth-child(5).pressed').isVisible(), 'the idle stick is centred');
  const title = page.locator('#autopilot-card h2');
  assert.equal(await title.textContent(), 'Autopilot Experimental', 'the panel heading identifies the experimental feature');
  const chevron = page.locator('#autopilot-card .expand-btn');
  assert.ok(await games.isHidden() && await toggle.isVisible(), 'only the games list starts collapsed');
  await page.click('#btn-pilot-games');
  assert.ok((await games.boundingBox()).y > (await toggle.boundingBox()).y, 'supported games appear below the controls');
  await page.click('#autopilot-card h2');
  assert.equal(await chevron.getAttribute('aria-expanded'), 'false', 'the header collapses the whole card');
  assert.ok(await games.isHidden() && await toggle.isHidden(), 'both controls and games collapse');
  await chevron.press('Enter');
  assert.ok(await games.isVisible(), 'reopening the card preserves the games disclosure');
  await chevron.click();
  await page.reload();
  await page.waitForSelector('#btn-power:not([disabled])');
  assert.ok(await title.isVisible(), 'restoring Autopilot persists across reloads');
  assert.ok(await toggle.isHidden(), 'the panel remembers its collapsed state across reloads');
  await chevron.click();
  await page.click('#btn-pilot-games');
  const playLight = games.getByRole('button', { name: 'Play Last Light' });
  await playLight.waitFor();
  assert.doesNotMatch(await games.innerText(), /OneLoad64|1\.3|MultiLoad64/, 'media details stay out of the game rows');
  const tip = page.locator('.tip');
  for (const [title, edition] of [['Bomb Jack', /OneLoad64 v5/], ['Commando Arcade', /Nostalgia EasyFlash/],
    ["Ghosts 'n Goblins Arcade", /Ghosts'n Goblins Arcade/],
    ['Last Light', /1\.3/], ['The Last Ninja', /MultiLoad64 EasyFlash/],
    ['Maniac Mansion', /Zak McKracken/], ['Zak McKracken', /Maniac Mansion/]]) {
    await page.fill('#pilot-search', title);
    const help = games.getByRole('button', { name: 'Media for ' + title });
    await help.click();
    await tip.waitFor();
    assert.match(await tip.innerText(), edition, 'the help button identifies the cartridge for ' + title);
    await page.keyboard.press('Escape');
    assert.ok(await tip.isHidden(), 'Escape closes the media tooltip');
  }
  await page.fill('#pilot-search', 'bomb');
  assert.equal(await games.locator('li').count(), 1, 'the search narrows the supported games');
  await page.fill('#pilot-search', '');
  await page.click('#pilot-filter');
  assert.equal(await games.locator('li').count(), 1, 'In Library hides missing cartridges');
  assert.ok(await page.locator('#pilot-pages').isHidden(), 'small lists need no page controls');
  await page.click('#pilot-filter');
  assert.ok(await page.locator('#pilot-pages').isVisible(), 'show page controls for the complete list');
  assert.equal(await games.locator('li').filter({ hasText: 'Bomb Jack' }).locator('.ach-play-none').count(), 1,
    'a missing cartridge has the same dashed play icon as the achievements list');
  await playLight.click();
  await page.waitForSelector('#btn-autopilot[aria-pressed="true"]');
  assert.equal(await playLight.count(), 0, 'the loaded game cannot be restarted from its row');
  assert.equal(await page.textContent('#pilot-title'), 'Last Light', 'Play powers on with the bundled game and starts its pilot');
  await page.locator('#btn-pilot-games').press('Enter');
  assert.ok(await games.isHidden() && await toggle.isVisible() && await pressed(toggle), 'closing the list keeps the running controls visible');
  await page.waitForFunction(() => {
    const fire = document.querySelector('#pilot-fire.pressed');
    const cell = document.querySelector('#pilot-grid .pressed');
    return fire && cell && getComputedStyle(fire, '::before').backgroundColor === getComputedStyle(cell).backgroundColor;
  }, null, { timeout: 45000 });
  await page.waitForFunction(() => {
    const r = window.c64.ram();
    return r[0xc000] === 2 && r[0xc019] > 85 && window.machine.joyPort2 !== 255;
  }, null, { timeout: 90000 });
  assert.match(await page.getAttribute('#pilot-input', 'aria-label'), /right/, 'the indicator shows the stick running right');
  assert.ok(await grid.locator('i:nth-child(6).pressed').isVisible(), 'running right lights the middle right cell');
  await page.click('#btn-online');
  await page.click('#online-tab-game');
  assert.match(await game.innerText(), /playing Last Light/, 'GAME names the active pilot');
  await page.click('#btn-online-close');
  await toggle.click();
  assert.equal(await page.getAttribute('#pilot-input', 'aria-label'), 'Autopilot joystick centred', 'takeover clears the stick and Fire');
  assert.equal(await grid.locator('.pressed').count(), 1, 'only one grid position stays lit after takeover');
  assert.ok(await grid.locator('i:nth-child(5).pressed').isVisible(), 'manual control centres the grid');
  assert.ok(await achievements.isDisabled(), 'a manual takeover keeps the climb assisted');
  await page.click('#btn-crt-eject');
  assert.ok(await achievements.isEnabled(), 'removing the assisted cartridge restores the saved preference');
  console.log('ok  - Last Light starts and runs with live stick and Fire feedback');
  if (!assetPath('commando-arcade-crt')) {
    console.log('ok  - Commando Arcade # SKIP ' + missingNote('commando-arcade-crt'));
  } else {
    await load(readAsset('commando-arcade-crt'));
    await page.waitForFunction(() => document.querySelector('#pilot-title').textContent === 'Commando Arcade');
    await toggle.click();
    assert.ok(await achievements.isDisabled(), 'Commando Arcade uses assisted play');
    await page.waitForFunction(() => {
      const r = window.c64.ram();
      return r[0xffff] === 0x3e && r[0xfffe] === 0xc7 && r[0x410] > 0 &&
        r[0x403] > 0 && r[0x403] < 160 && (r[0x48e] === 1 || r[0x48f] === 1);
    }, null, { timeout: 100000 });
    await toggle.click();
    assert.equal(await page.evaluate(() => window.machine.joyPort2), 255, 'stop releases movement and Fire');
    await page.click('#btn-crt-eject');
    console.log('ok  - Commando Arcade starts, advances, shoots and hands back the joystick');
  }
  if (!assetPath('last-ninja-crt')) {
    console.log('ok  - The Last Ninja # SKIP ' + missingNote('last-ninja-crt'));
  } else {
    await load(readAsset('last-ninja-crt'));
    await page.waitForFunction(() => document.querySelector('#pilot-title').textContent === 'The Last Ninja');
    assert.match(await page.innerText('#pilot-note'), /disables trophies/, 'the panel warns about assisted play');
    await toggle.click();
    assert.ok(await achievements.isDisabled(), 'The Last Ninja is assisted from the first input');
    await page.waitForFunction(() => {
      const r = window.c64.ram();
      return r[0x805] === 65 && r[0x3f7] === 1 && r[0x70] === 1;
    }, null, { timeout: 155000 });
    await toggle.click();
    assert.equal(await page.evaluate(() => window.machine.joyPort2), 255, 'taking over releases port 2');
    assert.ok(await achievements.isDisabled(), 'the sword run remains assisted after takeover');
    await page.click('#btn-crt-eject');
    console.log('ok  - The Last Ninja fights through to the sword and equips it with Space');
  }
  if (!assetPath('bomb-jack-crt')) {
    console.log('ok  - Bomb Jack # SKIP ' + missingNote('bomb-jack-crt'));
  } else {
    const cart = readAsset('bomb-jack-crt');
    const other = Buffer.from(cart);
    other[other.length - 1] ^= 1;
    await load(other);
    await page.waitForSelector('#btn-pause:enabled');
    assert.ok(await toggle.isDisabled(), 'a different cartridge of the same size must not enable the pilot');
    await page.click('#btn-pilot-games');
    await playLight.waitFor();
    assert.equal(await games.getByRole('button', { name: 'Play Bomb Jack' }).count(), 0, 'a different file of the right size is not playable');
    await page.click('#btn-pilot-games');
    await load(cart);
    await toggle.click();
    assert.ok(await pressed(toggle), 'a renamed matching cartridge can play offline');
    assert.ok(await achievements.isDisabled(), 'the achievement system cannot be enabled during assisted play');
    await page.keyboard.down('ArrowLeft');
    const port = () => page.evaluate(() => window.machine.joyPort2);
    assert.equal(await port(), 255, 'player input cannot overwrite the pilot during boot');
    await toggle.click();
    assert.equal(await port(), 251, 'the configured controller takes over even with Left already held');
    await page.keyboard.up('ArrowLeft');
    assert.equal(await port(), 255, 'releasing the key centres the joystick');
    await toggle.click();
    await page.click('#btn-online');
    await page.click('#online-tab-game');
    assert.match(await game.innerText(), /on autopilot/i, 'GAME explains who is playing');
    assert.ok(await page.locator('#online-tab-chat').isEnabled(), 'Chat remains available');
    await page.click('#btn-online-close');
    await page.evaluate(() => { window.originalMachine = window.machine; });
    await page.waitForFunction(() => {
      const r = window.c64.ram();
      return r[0x315] === 0x16 && r[0x150e] === 1 && r[0x1230] > 0;
    }, null, { timeout: 130000 });
    await page.click('#btn-pause');
    const snapshot = () => page.evaluate(() => {
      const r = window.c64.ram();
      return [r[0x3372], r[0x3373], r[0x122f], r[0x1230], r[0x1231], r[0x14f7]];
    });
    const paused = await snapshot();
    await toggle.click();
    assert.deepEqual(await snapshot(), paused, 'taking over keeps the exact position and score');
    assert.ok(await achievements.isDisabled(), 'taking back the stick keeps the assisted game ineligible');
    await page.click('#btn-online');
    await page.click('#online-tab-game');
    assert.match(await game.innerText(), /back in control/i, 'GAME distinguishes a manual takeover from an active pilot');
    await page.click('#btn-online-close');
    assert.equal(await page.evaluate(() => window.machine.joyPort2), 255, 'taking over releases the pilot joystick');
    await toggle.click();
    assert.deepEqual(await snapshot(), paused, 'reconnecting mid-game does not start a new game');
    await page.click('#btn-pause');
    await page.click('#btn-vibes');
    await page.waitForSelector('#model-viewer-overlay:not([hidden]) .model-viewer-stage canvas', { timeout: 90000 });
    await page.waitForFunction(x => window.c64.ram()[0x3372] !== x, paused[0], { timeout: 45000 });
    assert.equal(await auto.count(), 0, 'Autopilot controls belong only to the main panel');
    await page.click('#btn-model-viewer-close');
    await page.waitForSelector('#model-viewer-overlay', { state: 'hidden' });
    assert.ok(await pressed(toggle), 'leaving Virtual Breadbin keeps the pilot attached');
    assert.ok(await page.evaluate(() => window.machine === window.originalMachine), 'both views share one uninterrupted machine');
    await page.click('#btn-reset');
    assert.ok(!await pressed(toggle), 'reset releases control');
    assert.ok(await achievements.isEnabled(), 'reset unlocks the saved preference');
    assert.equal(await achievements.textContent(), 'ACHIEVEMENTS: OFF', 'reset respects a saved off preference');
    await toggle.click();
    await page.click('#btn-crt-eject');
    assert.ok(await toggle.isDisabled(), 'eject disconnects the controller');
    assert.ok(!await pressed(toggle), 'eject releases the port');
    assert.deepEqual(calls, [], 'Autopilot needs no game API requests');
    await achievements.evaluate(button => button.click());
    await page.click('#btn-pilot-games');
    await games.getByRole('button', { name: 'Play Bomb Jack' }).click();
    await page.waitForSelector('#btn-autopilot[aria-pressed="true"]');
    assert.equal(await page.textContent('#pilot-title'), 'Bomb Jack', 'Play finds a renamed cartridge in the library by hash');
    assert.equal(await page.evaluate(() => localStorage.getItem('c64emu.achievements')), 'on', 'Autopilot preserves the on preference');
    assert.ok(await achievements.isDisabled(), 'Autopilot suspends an enabled achievement engine');
    await page.click('#btn-reset');
    assert.equal(await achievements.textContent(), 'ACHIEVEMENTS: ON', 'reset restores a saved on preference');
    console.log('ok  - Bomb Jack plays live on port 2 in both views and hands back the same game');
  }
  if (!assetPath('maniac-mansion-crt')) {
    console.log('ok  - Adventure compilation # SKIP ' + missingNote('maniac-mansion-crt'));
  } else {
    if (await games.isVisible()) await page.click('#btn-pilot-games');
    await load(readAsset('maniac-mansion-crt'));
    await page.waitForFunction(() => document.querySelector('#pilot-title').textContent === 'Maniac Mansion');
    await page.click('#btn-pilot-games');
    for (const title of ['Zak McKracken', 'Maniac Mansion']) {
      await page.fill('#pilot-search', title);
      await games.getByRole('button', { name: 'Play ' + title }).click();
      await page.waitForSelector('#btn-autopilot[aria-pressed="true"]');
      assert.equal(await page.textContent('#pilot-title'), title, 'the selected row chooses the game');
      assert.match(await page.innerText('#pilot-note'), title === 'Maniac Mansion' ? /Sandy/ : /Annie/,
        'the active route describes its goal');
      assert.ok(await achievements.isDisabled(), 'the compilation uses assisted play');
      await toggle.click();
    }
    await page.click('#btn-crt-eject');
    console.log('ok  - both adventures launch from one library file');
  }
  assert.deepEqual(errors, [], 'the pilot runs without browser errors');
} finally {
  await browser.close();
  await server.close();
}
