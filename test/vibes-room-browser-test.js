// The Your Room scene in the real app (src/vibes/vibes-scene-room.js through
// retrovibes.js), from files dropped on the Virtual Breadbin viewer:
//
//   1. The room button opens a file picker, and a scan picked on its own, or
//      a PLY dropped that is not a trained room (the scan's own init.ply),
//      changes no scene and says what is still wanted.
//   2. With a trained room and its scan both in, Your Room shows: the splats
//      cropped around the machine, and the desk point the machine stood on in
//      AR lands on the model's standing point.
//   3. The view opens where one of the scan's cameras stood, and orbits only
//      over the arc it walked.
//   4. Switching away disposes the room, gives the orbit back, and leaves no
//      page errors.
//   5. Scenes switched faster than their shaders compile leave no page
//      errors, and the last one asked for is drawn.
//   6. In fullscreen, the browser leaving fullscreen for the file picker does
//      not close the viewer, and the room and scan picked together load.
//
// Needs Playwright's Chromium with WebGL and the ROMs; without them it
// reports a SKIP.
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { readAsset, missingNote } from './external-assets.js';
import { zipStore, transformsJson, pointsPly } from '../src/vibes/vibes-scan-rules.js';
import { ROOM_CROP, roomPlacement, toModelSpace } from '../src/vibes/vibes-room-rules.js';

let browser;
try { const { chromium } = await import('playwright'); browser = await chromium.launch(); } catch {}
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

// A small trained room: a few splats on a desk around where the machine
// stood, and some far out that the crop drops.
const MACHINE = { position: [0.3, -0.48, -0.3], yaw: -0.45, scale: 0.084 };
const PROPS = ['x', 'y', 'z', 'f_dc_0', 'f_dc_1', 'f_dc_2', 'opacity', 'scale_0', 'scale_1', 'scale_2', 'rot_0', 'rot_1', 'rot_2', 'rot_3'];
function roomPly() {
  const near = [], far = [];
  for (let i = 0; i < 40; i++) near.push([0.3 + Math.cos(i) * 0.5, -0.48, -0.3 + Math.sin(i) * 0.5]);
  for (let i = 0; i < 10; i++) far.push([40 + i, 3, -20]);
  const all = [...near, ...far];
  const head = Buffer.from('ply\nformat binary_little_endian 1.0\n' + `element vertex ${all.length}\n` + PROPS.map((p) => `property float ${p}\n`).join('') + 'end_header\n');
  const body = Buffer.alloc(all.length * PROPS.length * 4);
  all.forEach(([x, y, z], i) => {
    const v = { x, y, z, f_dc_0: 1, f_dc_1: 0.5, f_dc_2: 0, opacity: 3, scale_0: -4, scale_1: -4, scale_2: -6, rot_0: 1, rot_1: 0, rot_2: 0, rot_3: 0 };
    PROPS.forEach((p, j) => body.writeFloatLE(v[p], (i * PROPS.length + j) * 4));
  });
  return { bytes: Buffer.concat([head, body]), near: near.length };
}
// The scan's cameras: an arc in front of the machine, a metre out and above.
const CAMERAS = [-50, -20, 0, 25, 50].map((deg) => {
  const a = deg * Math.PI / 180;
  return [MACHINE.position[0] + Math.sin(a), MACHINE.position[1] + 0.6, MACHINE.position[2] + Math.cos(a)];
});
function scanZip() {
  const frames = CAMERAS.map((p, i) => ({ path: `images/frame_${i}.jpg`, matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, p[0], p[1], p[2], 1] }));
  const json = transformsJson({ fl_x: 1, fl_y: 1, cx: 0, cy: 0, w: 1, h: 1 }, frames, { reference_space: 'local', machine: MACHINE });
  return Buffer.concat(zipStore([{ name: 'transforms.json', bytes: new TextEncoder().encode(JSON.stringify(json)) }]));
}
const room = roomPly();
const files = {
  ply: room.bytes.toString('base64'),
  zip: scanZip().toString('base64'),
  init: Buffer.from(pointsPly([{ x: 0, y: 0, z: 0, r: 1, g: 2, b: 3 }])).toString('base64'),
};

try {
  const context = await browser.newContext({ viewport: { width: 1024, height: 700 }, reducedMotion: 'reduce' });
  await context.addInitScript((roms) => {
    for (const [key, value] of Object.entries(roms)) localStorage.setItem(key, value);
    for (const k of ['splashSeen', 'themePickerShown', 'achievementsPromoShown']) localStorage.setItem('c64emu.' + k, '1');
    localStorage.setItem('c64emu.pauseDemo', 'off');
    localStorage.setItem('c64emu.modelViewerAutoRotate', '0');
    localStorage.setItem('c64emu.modelViewerScene', 'Starry Plain');
  }, roms);
  await context.addInitScript((files) => {
    window.__drop = (names) => window.modelViewer._onRoomDrop(names.map(([key, name]) =>
      new File([Uint8Array.from(atob(files[key]), (c) => c.charCodeAt(0))], name)));
  }, files);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${port}/?ROOM_SCAN=1`, { waitUntil: 'networkidle' });
  if (await page.locator('#setup-modal').isVisible()) await page.click('#btn-setup-later');
  await page.click('#btn-vibes');
  await page.waitForFunction(() => window.modelViewer?._modelLoaded && !window.modelViewer._busy, null, { timeout: 90000, polling: 100 });
  const scene = () => page.evaluate(() => ({ index: window.modelViewer._sceneIndex, label: window.modelViewer.loadingEl.style.display === 'none' ? '' : window.modelViewer.loadingEl.textContent }));
  const before = await scene();

  // ── 1. One file, or the wrong one ─────────────────────────────────────────
  {
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 5000 }),
      page.click('#btn-model-viewer-room'),
    ]);
    expect(chooser.isMultiple(), 'the picker takes the .ply and the .zip together');
    await chooser.setFiles({ name: 'scan.zip', mimeType: 'application/zip', buffer: Buffer.from(files.zip, 'base64') });
    await page.waitForFunction(() => window.modelViewer.loadingEl.style.display !== 'none', null, { timeout: 5000, polling: 50 });
    const a = await scene();
    expect(a.index === before.index && /ADD THE TRAINED ROOM/.test(a.label), `the scan alone asks for the room (${JSON.stringify(a)})`);
    await page.evaluate(() => window.__drop([['init', 'init.ply']]));
    const b = await scene();
    expect(b.index === before.index && /NOT A TRAINED ROOM/.test(b.label), `the scan's init.ply is not a trained room (${JSON.stringify(b)})`);
    ok('the room button picks files, and a scan alone or a PLY that is no trained room says what is wanted');
  }

  // ── 2. The room shows, the machine where it stood ─────────────────────────
  {
    await page.evaluate(() => window.__drop([['ply', 'export.ply']]));
    await page.waitForFunction(() => !window.modelViewer._busy && !window.modelViewer._holdRender, null, { timeout: 60000, polling: 50 });
    const st = await page.evaluate(async (machine) => {
      const mv = window.modelViewer;
      const { standingFootprint, standingOffset } = await import('/src/vibes/vibes-scene-common.js');
      const mesh = mv._sceneGroup.children.find((o) => o.constructor.name === 'SplatMesh');
      if (!mesh) return { title: localStorage.getItem('c64emu.modelViewerScene') };
      await mesh.initialized;
      mesh.updateMatrixWorld(true);
      const desk = new mesh.position.constructor(...machine.position).applyMatrix4(mesh.matrixWorld);
      const stand = standingOffset(standingFootprint(mv._model, mv._modelBox), mv._modelBox);
      const src = mesh.packedSplats || mesh.extSplats || mesh.splats;
      return { title: localStorage.getItem('c64emu.modelViewerScene'), miss: desk.distanceTo(stand), count: src && src.numSplats, scale: mesh.scale.x };
    }, MACHINE);
    expect(st.title === 'Your Room', `the scene is Your Room (${st.title})`);
    expect(st.miss < 1e-6, `the machine's desk point is the model's standing point (off by ${st.miss})`);
    expect(st.count === room.near, `the crop keeps the ${room.near} splats within ${ROOM_CROP.RADIUS_M} m (${st.count})`);
    expect(Math.abs(st.scale - 1 / MACHINE.scale) < 1e-9, `the room is scaled to the model (${st.scale})`);
    ok('the trained room shows, with the machine where it stood in AR');
  }

  // ── 3. The view ───────────────────────────────────────────────────────────
  {
    const v = await page.evaluate(async () => {
      const mv = window.modelViewer, c = mv.controls;
      const { standingFootprint, standingOffset } = await import('/src/vibes/vibes-scene-common.js');
      const stand = standingOffset(standingFootprint(mv._model, mv._modelBox), mv._modelBox);
      return { cam: mv.camera.position.toArray(), stand: stand.toArray(), az: [c.minAzimuthAngle, c.maxAzimuthAngle], polar: [c.minPolarAngle, c.maxPolarAngle], theta: c.getAzimuthalAngle() };
    });
    const place = roomPlacement(MACHINE, v.stand);
    const cams = CAMERAS.map((p) => toModelSpace(place, p));
    const miss = Math.min(...cams.map((c) => Math.hypot(c[0] - v.cam[0], c[1] - v.cam[1], c[2] - v.cam[2])));
    expect(miss < 1e-6, `the view opens where a scan camera stood (off by ${miss})`);
    expect(Number.isFinite(v.az[0]) && Number.isFinite(v.az[1]) && v.az[1] - v.az[0] < Math.PI, `the orbit keeps to the arc walked (${v.az})`);
    expect(v.polar[0] > 0 && v.polar[1] < Math.PI / 2 + 0.2, `and to the heights walked (${v.polar})`);
    ok('the view opens at a scan camera and keeps to where the scan was walked');
  }

  // ── 4. Switching away ─────────────────────────────────────────────────────
  {
    const disposed = await page.evaluate(() => {
      const mv = window.modelViewer, g = mv._sceneGroup;
      const mesh = g.children.find((o) => o.constructor.name === 'SplatMesh');
      let n = 0;
      const d = mesh.dispose.bind(mesh);
      mesh.dispose = () => { n++; d(); };
      return mv.showScene(0).then(() => ({ n, gone: !mv.scene.children.includes(g), free: mv.controls.minAzimuthAngle === -Infinity && mv.controls.minPolarAngle === 0 && mv.controls.maxPolarAngle === Math.PI }));
    });
    expect(disposed.n === 1 && disposed.gone, `the room's splats are disposed with the scene (${JSON.stringify(disposed)})`);
    expect(disposed.free, 'the orbit is free again');
    expect(errors.length === 0, `no page errors (${errors.join(' | ')})`);
    ok('switching away disposes the room, frees the orbit, and nothing went wrong on the page');
  }

  // ── 5. Switching faster than scenes compile ───────────────────────────────
  {
    const shown = await page.evaluate(async () => {
      const mv = window.modelViewer, n = 5;   // the five built-in scenes
      const last = [];
      for (let k = 0; k < 3; k++) for (let i = 1; i < n; i++) { last.push(mv.showScene(i)); await new Promise((r) => setTimeout(r, 15)); }
      await Promise.all(last);
      await new Promise((r) => setTimeout(r, 1500));
      return { held: mv._holdRender, index: mv._sceneIndex };
    });
    expect(errors.length === 0, `no page errors (${errors.join(' | ')})`);
    expect(shown.held === false, `the last scene is drawn (${JSON.stringify(shown)})`);
    ok('scenes switched faster than they compile leave no errors, and the last one is drawn');
  }

  // ── 6. The picker in fullscreen ───────────────────────────────────────────
  {
    await page.evaluate(() => window.modelViewer.showScene(0));
    const fs = await page.evaluate(() => window.modelViewer.overlay.requestFullscreen().then(() => !!document.fullscreenElement, () => false));
    if (!fs) ok('the picker in fullscreen # SKIP this browser grants no fullscreen');
    else {
      const [chooser] = await Promise.all([
        page.waitForEvent('filechooser', { timeout: 5000 }),
        page.click('#btn-model-viewer-room'),
      ]);
      await page.evaluate(() => document.exitFullscreen());   // as a browser does to show its picker
      await page.waitForTimeout(200);
      const open = await page.evaluate(() => window.modelViewer.isOpen());
      expect(open, 'the viewer stays open while the picker is up');
      await chooser.setFiles([
        { name: 'export.ply', mimeType: 'application/octet-stream', buffer: Buffer.from(files.ply, 'base64') },
        { name: 'scan.zip', mimeType: 'application/zip', buffer: Buffer.from(files.zip, 'base64') },
      ]);
      await page.waitForFunction(() => localStorage.getItem('c64emu.modelViewerScene') === 'Your Room' && !window.modelViewer._busy && !window.modelViewer._holdRender, null, { timeout: 60000, polling: 50 }).catch(() => {});
      const st = await page.evaluate(() => ({ open: window.modelViewer.isOpen(), title: localStorage.getItem('c64emu.modelViewerScene') }));
      expect(st.open && st.title === 'Your Room', `the room and scan picked together load (${JSON.stringify(st)})`);
      ok('leaving fullscreen for the picker keeps the viewer open, and the picked room loads');
    }
  }
  await context.close();
} finally {
  await browser.close();
  await vite.close();
}

console.log(failing === 0 ? `\nok - Virtual Breadbin room: ${testNo} checks` : `\nFAILED - Virtual Breadbin room: ${failing} of ${testNo} checks`);
process.exit(failing === 0 ? 0 : 1);
