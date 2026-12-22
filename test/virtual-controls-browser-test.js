// Needs Playwright's Chromium with WebGL, and the ROMs; without them it reports
// a SKIP.
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { readAsset, missingNote } from './external-assets.js';

let browser;
try { const { launchShotBrowser } = await import('../tools/shot-browser.mjs'); browser = await launchShotBrowser(); } catch {}
if (!browser) { console.log('# SKIP Playwright Chromium is unavailable'); process.exit(0); }
const roms = {};
for (const [asset, key] of [['kernal', 'kernal'], ['basic', 'basic'], ['chargen', 'charRom']]) {
  const bytes = readAsset(asset);
  if (!bytes) { console.log(`# SKIP ${missingNote(asset)}`); await browser.close(); process.exit(0); }
  roms[`c64emu.rom.${key}`] = bytes.toString('base64');
}
const root = fileURLToPath(new URL('../', import.meta.url));
const port = await new Promise(resolve => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
process.env.VITE_BUILD_DOCS = '0';
const { createServer } = await import('vite');
const vite = await createServer({ root, logLevel: 'silent', server: { host: '127.0.0.1', port, strictPort: true } });
await vite.listen();

import assert from 'node:assert/strict';

try {
  const context = await browser.newContext({ viewport: { width: 1024, height: 720 }, reducedMotion: 'reduce' });
  await context.addInitScript(values => {
    for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
    for (const k of ['splashSeen', 'themePickerShown', 'achievementsPromoShown']) localStorage.setItem('c64emu.' + k, '1');
    localStorage.setItem('c64emu.pauseDemo', 'off');
    localStorage.setItem('c64emu.modelViewerScene', 'Starry Plain');
    localStorage.setItem('c64emu.modelViewerAutoRotate', '0');
  }, roms);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:' + port + '/', { waitUntil: 'networkidle' });
  await page.evaluate(async () => {
    const { libList, libLoad, libSave } = await import('/src/media/library.js');
    const [starter] = await libList();
    const { data } = await libLoad(starter.id);
    await libSave('crt', 'A renamed cartridge.crt', data);
  });
  await page.locator('#btn-library').evaluate(el => el.click());
  const recognized = 'img.lib-game-icon[src$="/gameicons/last-light.svg"]';
  await page.waitForSelector('#library-list .lib-row:first-child ' + recognized);
  assert.equal(await page.locator('#library-list ' + recognized).count(), 2, 'both names for the release have the same icon');
  await page.click('#btn-library-close');
  await page.click('#btn-vibes');
  await page.waitForFunction(() => window.modelViewer?.isOpen());
  if (!await page.evaluate(() => modelViewer.supported)) {
    console.log('# SKIP WebGL unavailable');
  } else {
    const ready = () => page.waitForFunction(() => modelViewer._modelLoaded && !modelViewer._busy && !modelViewer._holdRender, null, { timeout: 60000 });
    const press = key => page.keyboard.press(key);
    const change = async i => { await page.evaluate(i => modelViewer.showScene(i), i); await ready(); };
    await ready();
    await press('Tab');
    assert.ok(await page.evaluate(() => document.activeElement === modelViewer.stage), 'Tab enters camera controls');
    const preset = async () => {
      await page.click('.model-viewer-fullscreen');
      await page.waitForFunction(() => !modelViewer._camTween);
      return page.evaluate(() => {
        const m = modelViewer;
        const offset = m.camera.position.clone().sub(m.controls.target);
        const home = m._modelSphere.radius * .56 / Math.sin(m.camera.fov * Math.PI / 360);
        return { distance: offset.length() * .404 / m._computerWidth, side: offset.divideScalar(home).toArray() };
      });
    };
    const close = await preset();
    assert.ok(close.distance > 0 && close.distance < .4, 'the landscape close-up fills the monitor');
    assert.ok(Math.abs((await preset()).distance - .4) < 1e-5, 'the second view sits 40 cm from the glass');
    const side = (await preset()).side;
    assert.ok([.261, .311, .914].every((v, i) => Math.abs(side[i] - v) < 1e-5), 'the third view matches the guide camera');
    assert.ok(Math.abs((await preset()).distance - close.distance) < 1e-5, 'the next press returns to the original fit');
    await page.locator('.model-viewer-stage').focus();
    console.log('ok  - zoom cycles through close-up, 40 cm and guide overview');
    const angle = () => page.evaluate(() => modelViewer.controls.getAzimuthalAngle());
    const start = await angle();
    await press('ArrowRight');
    assert.notEqual(await angle(), start, 'right arrow orbits the camera');
    const distance = () => page.evaluate(() => modelViewer.controls.getDistance());
    const before = await distance();
    await press('=');
    assert.ok(await distance() < before, 'keyboard zoom moves closer');
    await page.evaluate(async () => {
      const { libList, MAX_ENTRIES } = await import('/src/media/library.js');
      await libList();
      const db = await new Promise(resolve => {
        const request = indexedDB.open('c64emu');
        request.onsuccess = () => resolve(request.result);
      });
      const tx = db.transaction('lib-meta', 'readwrite');
      for (let i = 1; i < MAX_ENTRIES - 1; i++) {
        tx.objectStore('lib-meta').put({ id: 'demo' + i, type: 'd64', name: 'Demo ' + i + '.d64', size: 174848, savedAt: i });
      }
      await new Promise(resolve => { tx.oncomplete = resolve; });
      db.close();
    });
    await press('l');
    await page.waitForSelector('.rack-list [role=option]');
    await page.waitForSelector('.rack-list [aria-selected=true] ' + recognized);
    const list = page.locator('.rack-list');
    const action = page.locator('.rack-load');
    const active = list.locator('[aria-selected=true]');
    assert.equal(await active.getAttribute('aria-setsize'), '500', 'the whole Library is accessible');
    assert.ok(await list.locator('[role=option]').count() < 50, 'only the viewport and overscan use DOM nodes');
    await list.focus();
    await press('End');
    assert.equal(await active.getAttribute('aria-posinset'), '500', 'End reaches the last file');
    await press('Home');
    assert.equal(await active.getAttribute('aria-posinset'), '1', 'Home reaches the first file');
    await list.evaluate(el => el.scrollTop = 59 * 245);
    await list.locator('[aria-posinset="246"]').click();
    assert.equal(await page.textContent('.rack-name'), 'Demo 245.d64', 'click selects the right file after scrolling');
    await page.fill('.rack-filter', 'unknown file');
    assert.ok(await page.isDisabled('.rack-load'), 'a filter with no matches cannot load');
    await page.fill('.rack-filter', 'last light');
    assert.equal(await page.textContent('.rack-name'), 'lastlight-1.3.crt', 'the release title finds the starter cartridge');
    await press('Enter');
    await page.waitForSelector('#vibes-rack', { state: 'hidden' });
    await page.waitForFunction(() => window.modelViewer._screenLive);
    assert.ok(await page.evaluate(() => modelViewer.isOpen() && !!modelViewer._sceneGroup.userData.starry), 'loading leaves the scene open');
    assert.ok(await page.evaluate(() => [document.body, document.querySelector('#screen')].includes(document.activeElement)), 'the C64 gets the keyboard after loading');
    await page.click('.model-viewer-library');
    await page.waitForSelector('.rack-list [aria-selected=true]');
    assert.equal(await page.textContent('.rack-name'), 'lastlight-1.3.crt', 'reopening selects the mounted cartridge outside the first page');
    assert.ok(await active.evaluate(el => {
      const rect = el.getBoundingClientRect(), box = el.parentElement.getBoundingClientRect();
      return rect.top >= box.top && rect.bottom <= box.bottom;
    }), 'the loaded file is in view');
    assert.match(await action.textContent(), /Eject/, 'mounted media offer Eject');
    await page.fill('.rack-filter', 'demo');
    assert.match(await action.textContent(), /Load/, 'another file offers Load');
    await page.fill('.rack-filter', '');
    await action.click();
    assert.match(await action.textContent(), /Load/, 'ejecting restores Load');
    assert.equal(await page.evaluate(async () => (await import('/src/media.js'))._cachedCartData), null, 'Eject removes the actual cartridge');
    await action.click();
    await page.waitForSelector('#vibes-rack', { state: 'hidden' });
    await page.waitForSelector('.model-viewer-hud', { state: 'visible' });
    console.log('ok  - camera, 500-file rack, scroll, keyboard, game load, reopen and eject');
    const frost = page.locator('.model-viewer-frost');
    const fighters = page.locator('.model-viewer-fighters');
    assert.equal(await frost.getAttribute('aria-pressed'), 'true', 'hardware frost starts on');
    await frost.click();
    assert.equal(await page.evaluate(() => modelViewer._sceneGroup.userData.starry.frost.visible), false, 'snowflake hides the frost');
    await change(4);
    assert.ok(await frost.isHidden(), 'snowflake only appears in Starry Plain');
    assert.equal(await fighters.getAttribute('aria-pressed'), 'true', 'fighters start on');
    const buttons = await page.evaluate(() => ['toast', 'hud', 'fighters'].map(name => {
      const b = document.querySelector('.model-viewer-' + name);
      const r = b.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, width: r.width, height: r.height,
        hit: b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) };
    }));
    assert.ok(buttons.every(b => b.hit && b.width === 44 && b.height === 44), 'each round control has a clear hit target');
    assert.ok(buttons[0].bottom < buttons[1].top && buttons[1].bottom < buttons[2].top, 'Fighters follows Toast and Trophies');
    await fighters.focus();
    await press('Enter');
    assert.equal(await page.evaluate(() => modelViewer._sceneGroup.userData.kumite.pair.visible), false, 'keyboard hides fighters');
    await press('g');
    assert.ok(await page.evaluate(() => document.activeElement === document.body), 'G gives the game its keys');
    await change(2);
    assert.equal(await frost.getAttribute('aria-pressed'), 'false', 'returning to Starry Plain restores the frost switch');
    await change(4);
    assert.equal(await fighters.getAttribute('aria-pressed'), 'false', 'returning to IK+ restores the fighter switch');
    await fighters.click();
    assert.ok(await page.evaluate(() => modelViewer._sceneGroup.userData.kumite.shadow.visible), 'turning Fighters on restores their shadow');
    console.log('ok  - round scene switches, hit targets, keyboard and remembered choices');
    assert.deepEqual(errors, []);
  }
} finally {
  await browser.close();
  await vite.close();
}
