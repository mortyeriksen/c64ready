// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen
// Capture one large-model view per built-in scene, the Library and the Bedroom 1984 tour.
// Usage: node tools/virtual-guide-shots.mjs [baseURL] [outDir] [slug...]
// Use scenes for all overviews, library for the open rack, tour for the close-ups, or scene slugs.
import { launchShotBrowser, reportRenderer, slowWarning } from './shot-browser.mjs';
import { createGuideContext } from './guide-context.mjs';
import { saveGuideShot, shotLabel } from './guide-image.mjs';
import fs from 'node:fs';
import { GUIDE_VIEW } from '../src/virtual/virtual-camera-path.js';
import { readAsset, missingNote } from '../test/external-assets.js';

const base = process.argv[2] || 'http://localhost:5173';
const out = process.argv[3] || process.env.GUIDE_OUT || 'public/guide';
const scenes = ['bedroom-1984', 'synthwave', 'starry-plain', 'foggy-spotlight', 'ikplus', 'maniac-mansion', 'wizball-pipeworks'];
const want = process.argv.slice(4);
for (const slug of want) {
  if (!scenes.includes(slug) && !['tour', 'scenes', 'library'].includes(slug)) throw new Error('Unknown scene: ' + slug);
}

// Camera and target relative to the home target, in units of home distance.
// A fixed three-quarter view keeps the monitor and keyboard aligned across scenes.
const overviewView = [...GUIDE_VIEW, 0, 0, 0];
// Hold the meteor in flight and the green ball above the cauldrons regardless
// of how long the GPU took to compile each scene.
const moments = { 'maniac-mansion': 4.35, 'wizball-pipeworks': 9.35 };

async function openLibrary(page) {
  // Save real media to the disposable browser profile without booting it.
  for (const [key, name] of [
    ['guide-library-lunatico', 'Lunatico.d64'],
    ['commando', 'Commando.prg'],
    ['bomb-jack-crt', 'Bomb Jack.crt'],
    ['commando-arcade-d64', 'Commando Arcade.d64'],
    ['arkanoid-crt', 'Arkanoid.crt'],
    ['ghostbusters-crt', 'Ghostbusters.crt'],
  ]) {
    const bytes = readAsset(key);
    if (!bytes) { console.log('# SKIP ' + missingNote(key)); continue; }
    await page.evaluate(async ([name, data]) => {
      const { libSave } = await import('/src/media/library.js');
      const bytes = Uint8Array.from(atob(data), ch => ch.charCodeAt(0));
      if (!await libSave(name.split('.').pop(), name, bytes)) throw new Error('Could not save ' + name);
    }, [name, bytes.toString('base64')]);
  }
  await page.click('.model-viewer-library');
  await page.waitForSelector('.rack-list [aria-selected="true"]');
  const game = page.getByRole('option', { name: /Commando Arcade/i });
  if (await game.count()) await game.click();
  await page.mouse.move(0, 0);
  await page.waitForSelector('.rack-list .lib-game-icon');
  await page.evaluate(() => Promise.all(Array.from(document.querySelectorAll('.rack-list img'), img => img.decode())));
}
const tour = {
  desk: [.24, .96, .49, 0, -.18, 0],
  scores: [.42, .27, .53, .4, -.18, .291],
  watch: [-.406, -.063, .311, -.413, -.183, .225],
  lamp: [-.39, .21, .29, -.60, .11, -.06],
  tv: [.75, .026, -1.04, .912, -.232, -1.54],
  poster: [.91, .50, -.835, .91, .50, -2.02],
  board: [.155, .42, -1.39, .155, .42, -1.96],
  bed: [-.19, .32, -.53, -1.34, -.38, -1.08],
  clock: [-1.12, -.06, .34, -1.48, -.3, -.04],
  mag: [-1.22, -.21, -.05, -1.16, -.685, -.16],
  flight: [-.55, .38, .27, -1.78, .39, .19],
  blaster: [-.67, .123, .56, -1.46, -.039, .723],
  oak: [.41, .26, -.12, -.54, .08, 1.61],
  denim: [.41, .17, .47, .56, .11, 1.82],
  ships: [.38, -.313, .55, .402, -.656, .35],
  waste: [.31, -.23, .97, .928, -.59, .556],
  skate: [.84, -.29, .59, 1.65, -.42, .29],
  terminator: [.64, .35, -.27, 1.78, .48, -.77],
  kraftwerk: [1.11, .285, .73, 1.89, .315, 1.22],
  room: [.24, .46, 1.72, -.12, .18, -.70],
};

fs.mkdirSync(out, { recursive: true });
const browser = await launchShotBrowser();
try {
  const ctx = await createGuideContext(browser, {
    colorScheme: 'dark', serviceWorkers: 'block', viewport: { width: 1296, height: 810 }, deviceScaleFactor: 1.5,
  });
  await ctx.addInitScript(() => {
    localStorage.setItem('c64emu.splashSeen', '1');
    localStorage.setItem('c64emu.installDismissed', '1');
    localStorage.setItem('c64emu.vibesModel', 'large');
    localStorage.setItem('c64emu.modelViewerAutoRotate', '0');
  });
  const page = await ctx.newPage();
  const loaded = new Set();
  page.on('response', r => {
    if (r.ok() && r.url().endsWith('.glb')) loaded.add(r.url().split('/').pop());
  });
  page.on('pageerror', e => { throw e; });
  await page.goto(base, { waitUntil: 'load' });
  await reportRenderer(page);
  await page.click('#btn-power');
  await page.waitForTimeout(7000);
  await page.click('#btn-vibes');
  await page.waitForFunction(() => {
    const mv = window.modelViewer;
    return mv?._modelLoaded && !mv._busy && !mv._holdRender;
  }, null, { timeout: 90000 });
  if (!loaded.has('commodore_64_4k.glb')) throw new Error('The large C64 did not load');
  const home = await page.evaluate(() => {
    const mv = window.modelViewer;
    mv.controls.autoRotate = false;
    return { p: mv.camera.position.toArray(), t: mv.controls.target.toArray() };
  });

  async function capture(name, view) {
    await page.evaluate(({ p, t, view }) => {
      const { camera, controls } = window.modelViewer;
      camera.position.fromArray(p);
      controls.target.fromArray(t);
      const distance = camera.position.distanceTo(controls.target);
      const offset = camera.position.clone();
      camera.position.copy(controls.target).addScaledVector(offset.fromArray(view), distance);
      controls.target.addScaledVector(offset.fromArray(view, 3), distance);
      controls.update();
    }, { ...home, view });
    await page.waitForTimeout(500);
    console.log(shotLabel(name, saveGuideShot(await page.screenshot({ timeout: 90000 }), out, name)));
  }

  for (const [index, slug] of scenes.entries()) {
    const bedroom = slug === 'bedroom-1984';
    const overview = !want.length || want.includes(slug) || want.includes('scenes');
    const details = bedroom && (!want.length || want.includes('tour') || want.includes(slug));
    const library = slug === 'wizball-pipeworks' && (!want.length || want.includes('library'));
    if (!overview && !details && !library) continue;
    const done = slowWarning('Opening ' + slug, 20);
    await page.evaluate(async i => {
      const mv = window.modelViewer;
      if (mv._sceneIndex !== i) await mv.showScene(i);
      await mv._sceneBuilt;
    }, index);
    await page.waitForFunction(i => {
      const mv = window.modelViewer;
      return mv._sceneIndex === i && !mv._busy && !mv._holdRender;
    }, index, { timeout: 90000 });
    await page.waitForTimeout(1200);
    done();
    if (bedroom && (!loaded.has('bedroom.glb') || !await page.evaluate(() => window.modelViewer._sceneGroup.userData.bedroom?.props != null))) {
      throw new Error('The large bedroom did not load');
    }
    if (slug in moments) await page.evaluate(elapsed => {
      const mv = window.modelViewer;
      const animate = mv._sceneAnimate;
      const state = mv._sceneGroup.userData;
      const start = (state.mansion || state.wizball).start;
      mv._sceneAnimate = (group, time, ...args) => animate(group, start + elapsed, ...args);
    }, moments[slug]);
    if (overview) await capture('retro-vibes-scene-' + slug, overviewView);
    if (library) {
      await openLibrary(page);
      await capture('virtual-breadbin-library', overviewView);
    }
    if (details) {
      const hideControls = await page.addStyleTag({
        content: '#model-viewer-overlay > :not(.model-viewer-stage) { visibility: hidden !important; }',
      });
      for (const [name, view] of Object.entries(tour)) await capture('bedroom-1984-' + name, view);
      await hideControls.evaluate(style => style.remove());
    }
  }
} finally {
  await browser.close();
}
