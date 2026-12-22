// An AR room scan in the real app (src/virtual/virtual-scan.js through
// virtual-ar.js), on the mock WebXR phone with a camera (test/_xr-mock.js):
//
//   1. A device that does not grant the camera shows no ● SCAN.
//   2. With it, ● SCAN keeps a frame each time the camera moves on, and
//      ⬇ SAVE downloads a ZIP and leaves AR.
//   3. The ZIP is a Nerfstudio dataset: as many JPEGs as frames in
//      transforms.json, the lens from the view's projection, each frame's
//      pose where the camera stood, and the main light the session had.
//   4. The images are the right way up: the camera picture's top is the
//      image's top.
//   5. init.ply holds points on the desk the rays hit, coloured from the
//      image where each ray crosses it, and transforms.json names it.
//   6. With depth the page can read (a phone's CPU depth), each kept frame
//      adds the depth grid's points too: many more, all on the desk, coloured
//      from where each was seen.
//
// Needs Playwright's Chromium with WebGL, sharp and the ROMs; without them it
// reports a SKIP.
import net from 'node:net';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readAsset, missingNote } from './external-assets.js';
import { mockXr } from './_xr-mock.js';
import { intrinsicsFromProjection } from '../src/virtual/virtual-scan-rules.js';

let browser, sharp;
try { const { chromium } = await import('playwright'); browser = await chromium.launch(); } catch {}
if (!browser) { console.log('# SKIP Playwright Chromium is unavailable'); process.exit(0); }
try { sharp = (await import('sharp')).default; } catch {}
if (!sharp) { console.log('# SKIP sharp is unavailable'); await browser.close(); process.exit(0); }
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

const CAMERA = { width: 360, height: 640 };

async function openPhone(camera, depth = false) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', acceptDownloads: true });
  await context.addInitScript((roms) => {
    for (const [key, value] of Object.entries(roms)) localStorage.setItem(key, value);
    for (const k of ['splashSeen', 'themePickerShown', 'achievementsPromoShown']) localStorage.setItem('c64emu.' + k, '1');
    localStorage.setItem('c64emu.pauseDemo', 'off');
    localStorage.setItem('c64emu.modelViewerAutoRotate', '0');
  }, roms);
  await context.addInitScript(mockXr, 'phone');
  await context.addInitScript(([camera, depth]) => { window.xrMock.camera = camera; window.xrMock.depth = depth; }, [camera, depth]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${port}/?ROOM_SCAN=1`, { waitUntil: 'networkidle' });
  if (await page.locator('#setup-modal').isVisible()) await page.click('#btn-setup-later');
  await page.click('#btn-vibes');
  await page.waitForFunction(() => window.modelViewer?._modelLoaded && !window.modelViewer._busy, null, { timeout: 90000, polling: 100 });
  await page.evaluate(() => document.querySelector('#btn-model-viewer-ar').click());
  await page.waitForFunction(() => window.modelViewer._ar && window.modelViewer.renderer.xr.isPresenting && !window.modelViewer._busy, null, { timeout: 30000, polling: 50 });
  return { context, page, errors };
}

// The entries of a stored (uncompressed) ZIP, by its central directory.
function readZip(buf) {
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  const count = buf.readUInt16LE(end + 10);
  let at = buf.readUInt32LE(end + 16);
  const out = new Map();
  for (let i = 0; i < count; i++) {
    const size = buf.readUInt32LE(at + 24), nameLen = buf.readUInt16LE(at + 28), local = buf.readUInt32LE(at + 42);
    const name = buf.toString('utf8', at + 46, at + 46 + nameLen);
    const dataAt = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    out.set(name, buf.subarray(dataAt, dataAt + size));
    at += 46 + nameLen + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
  }
  return out;
}

let rayPoints = 0;
try {
  // ── 1. No camera, no scan ──────────────────────────────────────────────────
  {
    const { context, page, errors } = await openPhone(null);
    const st = await page.evaluate(() => ({
      asked: window.xrMock.session.enabledFeatures.includes('camera-access'),
      scanShown: !document.querySelector('[data-ar="scan"]').hidden,
    }));
    expect(!st.asked && !st.scanShown, `without the camera there is no ● SCAN (${JSON.stringify(st)})`);
    expect(errors.length === 0, `no page errors (${errors.join(' | ')})`);
    ok('a device that does not grant the camera shows no ● SCAN');
    await context.close();
  }

  // ── 2–4. A scan ────────────────────────────────────────────────────────────
  {
    const { context, page, errors } = await openPhone(CAMERA);
    const shown = await page.evaluate(() => !document.querySelector('[data-ar="scan"]').hidden);
    expect(shown, '● SCAN shows when the camera is granted');
    // Walk 10 cm at a time along X, one step every 400 ms.
    const STEPS = 6;
    await page.evaluate(() => document.querySelector('[data-ar="scan"]').click());
    for (let i = 0; i < STEPS; i++) {
      await page.evaluate((x) => { window.xrMock.viewer = { x, y: 0, z: 0 }; }, i * 0.1);
      await page.waitForTimeout(400);
    }
    await page.evaluate(() => document.querySelector('[data-ar="scan"]').click());   // ■ STOP
    await page.waitForTimeout(300);
    const st = await page.evaluate(() => ({
      count: window.modelViewer._ar._scan.count,
      stop: document.querySelector('[data-ar="scan"]').textContent,
      save: !document.querySelector('[data-ar="save-scan"]').hidden,
    }));
    expect(st.count === STEPS, `one frame per step (${st.count} of ${STEPS})`);
    expect(st.stop === '● SCAN' && st.save, `stopped, ⬇ SAVE shows (${JSON.stringify(st)})`);
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 15000 }),
      page.evaluate(() => document.querySelector('[data-ar="save-scan"]').click()),
    ]);
    const path = await download.path();
    const zip = readZip(fs.readFileSync(path));
    await page.waitForFunction(() => !window.modelViewer._ar && !window.modelViewer.renderer.xr.isPresenting, null, { timeout: 30000, polling: 50 });
    expect(/^c64ready-room-scan-.*\.zip$/.test(download.suggestedFilename()), `a ZIP download (${download.suggestedFilename()})`);
    ok('● SCAN keeps a frame per move, ⬇ SAVE downloads it and leaves AR');

    const json = JSON.parse(zip.get('transforms.json')?.toString('utf8') || '{}');
    const images = [...zip.keys()].filter((n) => n.startsWith('images/'));
    const light = json.c64ready?.light;
    expect(light && Math.abs(Math.hypot(...light.direction) - 1) < 1e-6 && light.color.length === 3 && light.intensity > 0 && typeof light.estimated === 'boolean',
      `the main light is kept with the scan (${JSON.stringify(light)})`);
    expect(json.frames?.length === STEPS && images.length === STEPS && json.frames.every((f) => zip.has(f.file_path)), `every frame has its image (${json.frames?.length} frames, ${images.length} images)`);
    // The mock view's projection: a 60° vertical field of view at the page's aspect.
    const P = await page.evaluate(() => Array.from(window.__xrProj));
    const lens = intrinsicsFromProjection(P, CAMERA.width, CAMERA.height);
    expect(json.w === CAMERA.width && json.h === CAMERA.height && Math.abs(json.fl_x - lens.fl_x) < 1e-3 && Math.abs(json.fl_y - lens.fl_y) < 1e-3 && json.cx === CAMERA.width / 2,
      `the lens comes from the view's projection (${JSON.stringify({ w: json.w, h: json.h, fl_x: json.fl_x, fl_y: json.fl_y, cx: json.cx })})`);
    const xs = (json.frames || []).map((f) => f.transform_matrix[0][3]);
    expect(xs.every((x, i) => Math.abs(x - i * 0.1) < 1e-6) && json.frames.every((f) => f.transform_matrix[3][3] === 1),
      `each pose is where the camera stood (${xs.map((x) => x.toFixed(2))})`);
    ok('the ZIP is a Nerfstudio dataset with the view\'s lens and poses');

    const { data, info } = await sharp(zip.get(images[0])).raw().toBuffer({ resolveWithObject: true });
    const at = (x, y) => { const i = (y * info.width + x) * info.channels; return [data[i], data[i + 1], data[i + 2]]; };
    const top = at(info.width >> 1, 10), bottom = at(info.width >> 1, info.height - 10);
    expect(info.width === CAMERA.width && info.height === CAMERA.height, `stored at the camera's size (${info.width}x${info.height})`);
    expect(top[0] > 150 && top[2] < 80 && bottom[2] > 150 && bottom[0] < 80, `the picture's top is the image's top (top ${top}, bottom ${bottom})`);
    expect(errors.length === 0, `no page errors (${errors.join(' | ')})`);
    ok('the images are the right way up');

    // The mock desk is the plane y = -0.5, and the rays that reach it cross
    // the lower half of the view, which the mock camera shows blue.
    const ply = zip.get('init.ply');
    expect(!!ply && json.ply_file_path === 'init.ply', `the ZIP has init.ply and transforms.json names it (${json.ply_file_path})`);
    if (ply) {
      const head = ply.toString('latin1', 0, 400), end = head.indexOf('end_header\n') + 11;
      const count = Number(/element vertex (\d+)/.exec(head)[1]), pts = [];
      for (let i = 0; i < count; i++) {
        const o = end + i * 15;
        pts.push({ y: ply.readFloatLE(o + 4), r: ply[o + 12], b: ply[o + 14] });
      }
      expect(count > 20 && ply.length === end + count * 15, `points from the rays (${count})`);
      expect(pts.every((p) => Math.abs(p.y + 0.5) < 1e-4), 'every point lies on the desk');
      expect(pts.every((p) => p.b > 150 && p.r < 80), `coloured from where each ray crosses the image (${JSON.stringify(pts.slice(0, 3))})`);
      expect(json.c64ready?.start_points === count, `transforms.json counts them (${json.c64ready?.start_points})`);
    }
    ok('init.ply holds the desk points the rays found, coloured from the images');
    rayPoints = ply ? Number(/element vertex (\d+)/.exec(ply.toString('latin1', 0, 400))[1]) : 0;
    await context.close();
  }

  // ── 6. Depth ───────────────────────────────────────────────────────────────
  {
    const { context, page, errors } = await openPhone(CAMERA, true);
    const usage = await page.evaluate(() => window.xrMock.session.depthUsage);
    expect(usage === 'cpu-optimized', `the session reads depth on the CPU (${usage})`);
    const STEPS = 6;
    await page.evaluate(() => document.querySelector('[data-ar="scan"]').click());
    for (let i = 0; i < STEPS; i++) {
      await page.evaluate((x) => { window.xrMock.viewer = { x, y: 0, z: 0 }; }, i * 0.1);
      await page.waitForTimeout(400);
    }
    await page.evaluate(() => document.querySelector('[data-ar="scan"]').click());
    await page.waitForTimeout(300);
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 15000 }),
      page.evaluate(() => document.querySelector('[data-ar="save-scan"]').click()),
    ]);
    const zip = readZip(fs.readFileSync(await download.path()));
    const ply = zip.get('init.ply');
    const head = ply ? ply.toString('latin1', 0, 400) : '', end = head.indexOf('end_header\n') + 11;
    const count = ply ? Number(/element vertex (\d+)/.exec(head)[1]) : 0, pts = [];
    for (let i = 0; i < count; i++) {
      const o = end + i * 15;
      pts.push({ y: ply.readFloatLE(o + 4), r: ply[o + 12], b: ply[o + 14] });
    }
    expect(count > rayPoints * 5, `the depth grid adds many more points (${count}, the rays alone ${rayPoints})`);
    expect(pts.every((p) => Math.abs(p.y + 0.5) < 1e-3), `every point lies on the desk (${JSON.stringify(pts.find((p) => Math.abs(p.y + 0.5) >= 1e-3))})`);
    expect(pts.every((p) => p.b > 150 && p.r < 80), `each coloured from where it was seen (${JSON.stringify(pts.find((p) => !(p.b > 150 && p.r < 80)))})`);
    expect(errors.length === 0, `no page errors (${errors.join(' | ')})`);
    ok('with depth the page can read, each kept frame adds the depth grid\'s points');
    await context.close();
  }
} finally {
  await browser.close();
  await vite.close();
}

console.log(failing === 0 ? `\nok - Virtual Breadbin scan: ${testNo} checks` : `\nFAILED - Virtual Breadbin scan: ${failing} of ${testNo} checks`);
process.exit(failing === 0 ? 0 : 1);
