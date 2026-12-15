// Virtual Breadbin AR mode in the real app (src/vibes/retrovibes.js, vibes-ar.js),
// driven by a mock WebXR device that offers `immersive-ar`:
//
//   1. Without an AR device the 🥽 ENTER AR button never shows.
//   2. With one it shows, and is usable once the model is in.
//   3. In an AR session the machine keeps running from the XR frames even when
//      the page's own animation frames stop, as they may in a headset.
//   4. A phone: the controls move into the DOM overlay; a tap places the
//      machine where the reticle stood when the press began, facing the
//      viewer, at real size, and anchors it. An anchor the device reports
//      elsewhere does not move it, and anchor drift does. RE-PLACE goes back
//      to the reticle without leaving AR.
//   5. Leaving AR by the system (session end) and by ✕ EXIT both put the
//      desktop view back: camera, scene, tone mapping, the model's parent, the
//      touch controls and the button.
//   6. Ten AR sessions leave no geometry or texture behind.
//   7. A headset: the 3D panel stands beside the machine, the trigger places,
//      and the thumbstick and trigger drive joystick port 2.
//   8. Closing the viewer while in AR leaves nothing behind.
//   9. With light estimation, the room's own reflection cube map becomes the
//      scene's environment, follows each change, and is the runtime's to
//      keep when AR ends.
//  10. A phone whose hit test finds nothing (a plain, light surface) puts the
//      ring where the depth image shows a level surface at the screen's
//      centre, else, fainter, at the height of the last surface it found, and
//      says why when there is none.
//
// Needs Playwright's Chromium with WebGL, and the ROMs; without them it reports
// a SKIP.
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { readAsset, missingNote } from './external-assets.js';
import { mockXr } from './_xr-mock.js';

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

async function openView(contextOptions, xrMode) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', ...contextOptions });
  await context.addInitScript((roms) => {
    for (const [key, value] of Object.entries(roms)) localStorage.setItem(key, value);
    localStorage.setItem('c64emu.splashSeen', '1');
    localStorage.setItem('c64emu.themePickerShown', '1'); localStorage.setItem('c64emu.achievementsPromoShown', '1');
    localStorage.setItem('c64emu.pauseDemo', 'off');
    // No idle spin: the desktop camera holds still between snapshots.
    localStorage.setItem('c64emu.modelViewerAutoRotate', '0');
  }, roms);
  if (xrMode) await context.addInitScript(mockXr, xrMode);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => { errors.push(e.message); if (process.env.AR_DEBUG) console.log('PAGEERROR', e.message, e.stack); });
  if (process.env.AR_DEBUG) page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('CONSOLE', m.text()); });
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
  if (await page.locator('#setup-modal').isVisible()) await page.click('#btn-setup-later');
  if (await page.evaluate(() => document.querySelector('#btn-reset').disabled)) await page.click('#btn-power');
  await page.waitForFunction(() => !document.querySelector('#btn-reset').disabled);
  await page.click('#btn-vibes');
  await page.waitForFunction(() => window.modelViewer?.isOpen(), null, { timeout: 15000 });
  return { context, page, errors };
}

const enterAr = async (page) => {
  await page.evaluate(() => document.querySelector('#btn-model-viewer-ar').click());
  await page.waitForFunction(() => window.modelViewer._ar && window.modelViewer.renderer.xr.isPresenting, null, { timeout: 15000, polling: 50 })
    .catch(async (e) => {
      const st = await page.evaluate(() => { const mv = window.modelViewer, b = document.querySelector('#btn-model-viewer-ar');
        return { pending: mv._xrPending, presenting: mv.renderer.xr.isPresenting, ar: !!mv._ar, disabled: b.disabled, text: b.textContent, open: mv.isOpen(), cam: !!mv.camera, session: !!mv._xrSession }; });
      throw new Error(`could not enter AR: ${JSON.stringify(st)} (${e.message})`);
    });
  await page.waitForFunction(() => !window.modelViewer._busy, null, { timeout: 30000, polling: 50 });
};
const leaveAr = async (page) => {
  await page.evaluate(() => window.xrMock.session.end());
  await page.waitForFunction(() => !window.modelViewer._ar && !window.modelViewer.renderer.xr.isPresenting, null, { timeout: 30000, polling: 50 })
    .catch(async (e) => {
      const st = await page.evaluate(() => ({ ar: !!window.modelViewer._ar, presenting: window.modelViewer.renderer.xr.isPresenting, ended: window.xrMock.session.ended }));
      throw new Error(`could not leave AR: ${JSON.stringify(st)} (${e.message})`);
    });
};
const place = async (page, input = { targetRayMode: 'screen', targetRaySpace: {}, handedness: 'none' }) => {
  await page.evaluate((input) => { window.xrMock.session.fire('selectstart', input); window.xrMock.session.fire('select', input); }, input);
  await page.waitForFunction(() => window.modelViewer._ar?.placed, null, { timeout: 5000, polling: 50 });
};

try {
  // ── 1. No AR device ──────────────────────────────────────────────────────
  {
    const { context, page, errors } = await openView({}, null);
    await page.waitForTimeout(500);
    const hidden = await page.evaluate(() => document.querySelector('#btn-model-viewer-ar').hidden);
    expect(hidden, 'the AR button stays hidden without an AR device');
    expect(errors.length === 0, `no page errors (${errors.join(' | ')})`);
    await context.close();
    ok('without an AR device the button never shows');
  }

  // ── 2-6, 8. A phone ──────────────────────────────────────────────────────
  {
    const { context, page, errors } = await openView({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, 'phone');
    const supported = await page.evaluate(() => window.modelViewer.supported);
    if (!supported) {
      console.log('# SKIP this browser gives the 3D view no WebGL');
      await context.close();
    } else {
      await page.waitForFunction(() => window.modelViewer._modelLoaded && !window.modelViewer._busy, null, { timeout: 60000 });
      const btn = await page.evaluate(() => { const b = document.querySelector('#btn-model-viewer-ar'); return { hidden: b.hidden, disabled: b.disabled, text: b.textContent }; });
      expect(!btn.hidden && !btn.disabled && btn.text.includes('ENTER AR'), `the AR button shows and is usable (${JSON.stringify(btn)})`);
      const roomHidden = await page.evaluate(() => getComputedStyle(document.querySelector('#btn-model-viewer-room')).display === 'none');
      expect(roomHidden, 'with room scanning switched off (the default) the room button is hidden');
      const zoomIcon = await page.evaluate(() => { const r = document.querySelector('#btn-model-viewer-fullscreen svg').getBoundingClientRect(); return r.width > 0 && r.height > 0; });
      expect(zoomIcon, 'the zoom-to-screen button shows its icon');
      ok('with an AR device the button shows once the model is in');

      const before = await page.evaluate(() => {
        const mv = window.modelViewer, r = mv.renderer, info = r.info.memory;
        return {
          cam: mv.camera.position.toArray(), tone: r.toneMapping, env: mv.scene.environmentIntensity,
          bg: !!mv.scene.background, geometries: info.geometries, textures: info.textures,
          touchParent: document.querySelector('.touch-controls')?.parentElement?.id || document.querySelector('.touch-controls')?.parentElement?.className,
          creditParent: document.querySelector('.model-viewer-credit')?.parentElement?.id,
        };
      });

      // 3. The machine runs from the XR frames with page animation frames held.
      await enterAr(page);
      const run = await page.evaluate(async () => {
        const m = window.machine; let n = 0;
        const runFrame = m.runFrame; m.runFrame = function () { n++; return runFrame.call(this); };
        window.xrMock.frozen = true;
        await new Promise((r) => setTimeout(r, 300));   // let the last unheld page frame pass
        n = 0;
        await new Promise((r) => setTimeout(r, 1000));
        const frozenFrames = n;
        window.xrMock.thaw();
        m.runFrame = runFrame;
        return { frozenFrames, drives: window.modelViewer.drivesMachine(), covers: window.modelViewer.coversPage() };
      });
      expect(run.drives, 'the viewer says the XR frames drive the machine');
      expect(run.covers, 'and the page behind, unseen in AR, is not drawn');
      expect(run.frozenFrames >= 30 && run.frozenFrames <= 60, `about 50 machine frames in a second with page frames held (${run.frozenFrames})`);
      ok('in AR the machine keeps running from the XR frames');

      // 4. The phone overlay and placement.
      const overlay = await page.evaluate(() => {
        const o = document.querySelector('#ar-overlay'), mv = window.modelViewer;
        return {
          shown: !o.hidden, touchInOverlay: document.querySelector('.touch-controls')?.parentElement === o,
          kbdInOverlay: document.querySelector('#mobile-kbd')?.parentElement === o,
          creditInOverlay: (() => { const c = document.querySelector('.model-viewer-credit'), r = c?.getBoundingClientRect(); return c?.parentElement === o && r.width > 0 && r.left < innerWidth / 2 && r.bottom > innerHeight / 2; })(),
          replaceShown: !o.querySelector('[data-ar="replace"]').hidden, viewerHidden: mv.overlay.style.visibility === 'hidden',
          visibleBeforePlacing: mv._ar.root.visible, panel: !!mv._ar.panel,
          tone: mv.renderer.toneMapping, bg: mv.scene.background, groupInScene: mv._sceneGroup?.parent === mv.scene,
        };
      });
      expect(overlay.shown && overlay.touchInOverlay && overlay.kbdInOverlay, `the overlay shows and hosts the touch controls and keyboard input (${JSON.stringify(overlay)})`);
      expect(overlay.creditInOverlay, `the model credit shows bottom left, as in the 3D view (${JSON.stringify(overlay)})`);
      expect(overlay.viewerHidden && !overlay.replaceShown && !overlay.visibleBeforePlacing, `the desktop overlay steps aside and nothing stands before a tap (${JSON.stringify(overlay)})`);
      expect(!overlay.panel, 'a phone gets no 3D panel');
      const phoneGround = await page.evaluate(() => { const ar = window.modelViewer._ar; return { cast: ar.sun.castShadow, blobs: ar.blobs.visible, opacity: ar._blobMat.opacity }; });
      expect(phoneGround.cast && phoneGround.blobs && phoneGround.opacity === 0.4, `a phone gets the cast shadow with the contact patches under it (${JSON.stringify(phoneGround)})`);
      expect(overlay.bg === null && overlay.groupInScene === false, 'the AR scene has no sky and no Virtual Breadbin scene');
      await page.waitForFunction(() => window.modelViewer._ar.reticle.visible, null, { timeout: 5000 });
      await page.waitForTimeout(100);
      const ring = await page.evaluate(() => { const e = window.modelViewer._ar.reticle.matrixWorld.elements; return [e[12], e[13], e[14]]; });
      expect(Math.abs(ring[0]) < 1e-6 && Math.abs(ring[1] + 0.5) < 1e-6 && Math.abs(ring[2] + 1) < 1e-6, `the reticle sits on the hit (${ring})`);
      // The world box of the reticle's footprint outline, before the press.
      const outline = await page.evaluate(() => {
        const ar = window.modelViewer._ar, g = ar.reticle.children[1].geometry;
        g.computeBoundingBox();
        const b = g.boundingBox.clone().applyMatrix4(ar.reticle.matrixWorld);
        // Seen from above: a one-sided face must face up, as the ring does.
        const n = g.getAttribute('normal'), m = ar.reticle.children[1].material;
        let up = true;
        for (let i = 0; i < n.count; i++) up &&= n.getY(i) > 0.99;
        return { min: b.min.toArray(), max: b.max.toArray(), seen: up || m.side !== 0 };
      });
      // The press begins with the reticle on the hit; by the release the ray
      // has moved 30 cm further in, and the device puts the anchor 40 cm off.
      await page.evaluate(async () => {
        const input = { targetRayMode: 'screen', targetRaySpace: {}, handedness: 'none' };
        window.xrMock.anchorAt = { x: 0.4, y: -0.5, z: -1.4 };
        window.xrMock.session.fire('selectstart', input);
        window.xrMock.hit = { x: 0, y: -0.5, z: -1.3 };
        await new Promise((r) => setTimeout(r, 60));
        window.xrMock.session.fire('select', input);
      });
      await page.waitForFunction(() => window.modelViewer._ar?.placed && window.modelViewer._ar._anchorOffset, null, { timeout: 5000 });
      await page.waitForTimeout(100);
      const placed = await page.evaluate(() => {
        const ar = window.modelViewer._ar, p = ar.root.position;
        const fx = ar._front.x * Math.cos(ar.yaw) + ar._front.y * Math.sin(ar.yaw);
        const fz = -ar._front.x * Math.sin(ar.yaw) + ar._front.y * Math.cos(ar.yaw);
        return { p: [p.x, p.y, p.z], visible: ar.root.visible, width: window.modelViewer._computerWidth * ar.root.scale.x, front: [fx, fz], reticle: ar.reticle.visible,
          replaceShown: !document.querySelector('[data-ar="replace"]').hidden };
      });
      expect(placed.visible && !placed.reticle && placed.replaceShown, `placed: the machine shows, the reticle goes, RE-PLACE shows (${JSON.stringify(placed)})`);
      expect(Math.abs(placed.p[0]) < 1e-6 && Math.abs(placed.p[1] + 0.5) < 1e-6 && Math.abs(placed.p[2] + 1) < 1e-6, `where the reticle stood at the press, whatever the release and the anchor (${placed.p})`);
      // What stands on the desk (every mesh but the cables) centres on the
      // point, and covers what the reticle outlined.
      const stands = await page.evaluate(() => {
        const mv = window.modelViewer, Box3 = mv._modelBox.constructor, b = new Box3(), t = new Box3();
        mv.scene.updateMatrixWorld(true);
        mv._model.traverse((o) => {
          if (!o.isMesh) return;
          const names = (Array.isArray(o.material) ? o.material : [o.material]).map((m) => m.name);
          if (!names.includes('cable') && !names.includes('connector')) b.union(t.setFromObject(o));
        });
        return { min: b.min.toArray(), max: b.max.toArray() };
      });
      const mid = (b, i) => (b.min[i] + b.max[i]) / 2;
      expect(outline.seen, 'the footprint outline faces up, so it is seen from above');
      expect(Math.abs(mid(stands, 0)) < 0.002 && Math.abs(mid(stands, 2) + 1) < 0.002, `the machine stands centred on the point (${JSON.stringify(stands)})`);
      expect([0, 2].every((i) => Math.abs(outline.min[i] - stands.min[i]) < 0.002 && Math.abs(outline.max[i] - stands.max[i]) < 0.002),
        `the reticle outlined where it stands (${JSON.stringify(outline)} vs ${JSON.stringify(stands)})`);
      const drifted = await page.evaluate(async () => {
        window.xrMock.drift = { x: 0.02, y: 0, z: 0 };
        await new Promise((r) => setTimeout(r, 100));
        const p = window.modelViewer._ar.root.position.toArray();
        window.xrMock.drift = { x: 0, y: 0, z: 0 }; window.xrMock.hit = { x: 0, y: -0.5, z: -1 }; window.xrMock.anchorAt = null;
        await new Promise((r) => setTimeout(r, 100));
        return p;
      });
      expect(Math.abs(drifted[0] - 0.02) < 1e-6 && Math.abs(drifted[2] + 1) < 1e-6, `the machine follows the anchor's drift (${drifted})`);
      const hitTypes = await page.evaluate(() => window.xrMock.hitTypes);
      expect(JSON.stringify(hitTypes?.[0]) === '["plane","point"]', `the hit test asks for points as well as planes, past a type the device refuses (${JSON.stringify(hitTypes)})`);
      // A tap on the machine selects it, one finger turns it about where it
      // stands, and a tap lets it go.
      const sel = await page.evaluate(async () => {
        const mv = window.modelViewer, ar = mv._ar, el = document.querySelector('#ar-overlay'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
        // A screen tap's ray from the eye towards (tx, ty, tz).
        const ray = (tx, ty, tz) => {
          const l = Math.hypot(tx, ty, tz), m = new Float32Array(16);
          m[0] = 1; m[5] = 1; m[8] = -tx / l; m[9] = -ty / l; m[10] = -tz / l; m[15] = 1;
          return { targetRayMode: 'screen', targetRaySpace: { matrix: m }, handedness: 'none' };
        };
        const tap = (input) => { window.xrMock.session.fire('selectstart', input); window.xrMock.session.fire('select', input); };
        const touch = (type, x) => {
          const t = new Touch({ identifier: 1, target: el, clientX: x, clientY: 400 });
          el.dispatchEvent(new TouchEvent(type, { touches: type === 'touchend' ? [] : [t], changedTouches: [t], bubbles: true }));
        };
        const onIt = ray(0, -0.44, -0.75), offIt = ray(0.8, -0.5, -1);
        await wait(450);   // past any quiet time from earlier touches
        tap(offIt);
        const missed = ar.selected;
        tap(onIt);
        const selected = ar.selected, outline = ar.reticle.visible, hint = el.querySelector('.model-viewer-ar-hint').textContent;
        const hr = el.querySelector('.model-viewer-ar-hint').getBoundingClientRect(), hintLow = hr.top > innerHeight / 2;
        const at = ar.reticle.matrix.elements, p = ar.root.position, outlineAt = [at[12] - p.x, at[14] - p.z];
        const y0 = ar.yaw, w = el.clientWidth;
        touch('touchstart', 100); touch('touchmove', 104);
        const slop = ar.yaw - y0;
        touch('touchmove', 100 + w / 4);
        const quarter = ar.yaw - y0;
        touch('touchend', 100 + w / 4);
        tap(onIt);   // the select the lifted finger raises
        const kept = ar.selected;
        await wait(450);
        tap(offIt);
        return { missed, selected, outline, hint, hintLow, outlineAt, slop, quarter, kept, released: !ar.selected && !ar.reticle.visible, p: [p.x, p.z] };
      });
      expect(!sel.missed && sel.selected && sel.outline, `a tap beside the machine does nothing, a tap on it selects it and shows its outline (${JSON.stringify(sel)})`);
      expect(sel.hintLow, `the placed machine's turn hint stands in the lower half of the screen, out of its way (${sel.hint})`);
      expect(Math.abs(sel.outlineAt[0]) < 1e-6 && Math.abs(sel.outlineAt[1]) < 1e-6, `the outline stands around the machine (${sel.outlineAt})`);
      expect(sel.slop === 0 && Math.abs(sel.quarter - Math.PI / 2) < 1e-6, `a finger's jitter does not turn it, a quarter screen's drag turns it a quarter turn (${sel.slop}, ${sel.quarter})`);
      expect(sel.kept && sel.released, `the drag's own select keeps it selected, the next tap lets it go (${JSON.stringify(sel)})`);
      expect(Math.abs(sel.p[1] + 1) < 1e-6, 'turning keeps it where it stands');
      const power = await page.evaluate(() => {
        const mv = window.modelViewer;
        return { shown: !document.querySelector('[data-ar="power"]').hidden, on: !!(mv.powerProvider && mv.powerProvider()) };
      });
      expect(power.shown === !power.on, `⏻ POWER shows while the machine is off, and only then (${JSON.stringify(power)})`);
      expect(Math.abs(placed.width - 0.404) < 0.001, `the case is 404 mm wide (${placed.width})`);
      expect(Math.abs(placed.front[0]) < 1e-6 && Math.abs(placed.front[1] - 1) < 1e-6, `facing the viewer at the origin (${placed.front})`);
      await page.evaluate(() => document.querySelector('[data-ar="replace"]').click());
      const replaced = await page.evaluate(() => { const ar = window.modelViewer._ar; return { placed: ar.placed, visible: ar.root.visible, anchor: !!ar.anchor, presenting: window.modelViewer.renderer.xr.isPresenting }; });
      expect(!replaced.placed && !replaced.visible && !replaced.anchor && replaced.presenting, `RE-PLACE goes back to the reticle, still in AR (${JSON.stringify(replaced)})`);
      await place(page);
      ok('a tap places the machine at real size, facing the viewer, anchored');

      // 5. Out by the system, and by ✕ EXIT.
      const restored = () => page.evaluate(() => {
        const mv = window.modelViewer, r = mv.renderer, tc = document.querySelector('.touch-controls');
        return {
          cam: mv.camera.position.toArray(), tone: r.toneMapping, env: mv.scene.environmentIntensity, bg: !!mv.scene.background,
          modelAtRoot: mv._model.parent === mv.scene, groupVisible: !mv._sceneGroup || mv._sceneGroup.parent === mv.scene,
          overlayHidden: document.querySelector('#ar-overlay').hidden, viewerShown: mv.overlay.style.visibility === '',
          touchParent: tc?.parentElement?.id || tc?.parentElement?.className,
          creditParent: document.querySelector('.model-viewer-credit')?.parentElement?.id, text: document.querySelector('#btn-model-viewer-ar').textContent,
        };
      });
      const same = (a, b) => JSON.stringify(a.cam) === JSON.stringify(b.cam) && a.tone === b.tone && a.env === b.env && a.bg === b.bg && a.touchParent === b.touchParent && a.creditParent === b.creditParent;
      await leaveAr(page);
      const afterEnd = await restored();
      expect(same(afterEnd, before) && afterEnd.modelAtRoot && afterEnd.groupVisible && afterEnd.overlayHidden && afterEnd.viewerShown && afterEnd.text.includes('ENTER AR'),
        `session end restores the desktop view (${JSON.stringify(afterEnd)} vs ${JSON.stringify(before)})`);
      await enterAr(page);
      await place(page);
      await page.evaluate(() => document.querySelector('#ar-overlay [data-ar="exit"]').click());
      await page.waitForFunction(() => !window.modelViewer._ar && !window.modelViewer.renderer.xr.isPresenting, null, { timeout: 10000 });
      const afterExit = await restored();
      expect(same(afterExit, before) && afterExit.modelAtRoot && afterExit.overlayHidden, `✕ EXIT restores it too (${JSON.stringify(afterExit)})`);
      ok('leaving AR puts the desktop view back');

      // 6. Ten sessions leave nothing behind. A geometry's upload is counted
      // the first time it is drawn, and the scene's own movers (Synthwave's
      // signs and palms) come into view at times of their own, so the count
      // alone may rise once. What must hold: every geometry uploaded during
      // the sessions that is still alive after them belongs to the scene the
      // view went back to. Three listens for a geometry's dispose event from
      // its first upload, so that listener marks it uploaded.
      await enterAr(page); await place(page); await leaveAr(page);
      const base = await page.evaluate(() => {
        let mesh = null;
        window.modelViewer.scene.traverse((o) => { if (!mesh && o.geometry) mesh = o; });
        let proto = Object.getPrototypeOf(mesh.geometry);
        while (!Object.prototype.hasOwnProperty.call(proto, 'computeBoundingBox')) proto = Object.getPrototypeOf(proto);
        const live = window.__uploaded = new Set();
        const add = proto.addEventListener, remove = proto.removeEventListener;
        proto.addEventListener = function (type, fn) { if (type === 'dispose') live.add(this); return add.call(this, type, fn); };
        proto.removeEventListener = function (type, fn) { if (type === 'dispose') live.delete(this); return remove.call(this, type, fn); };
        return { ...window.modelViewer.renderer.info.memory };
      });
      for (let i = 0; i < 10; i++) { await enterAr(page); await place(page); await leaveAr(page); }
      const left = await page.evaluate(() => {
        const inScene = new Set();
        window.modelViewer.scene.traverse((o) => { if (o.geometry) inScene.add(o.geometry); });
        return { stray: [...window.__uploaded].filter((g) => !inScene.has(g)).map((g) => g.type), textures: window.modelViewer.renderer.info.memory.textures };
      });
      expect(left.stray.length === 0, `no geometry outlives the sessions outside the scene (${left.stray.join(', ')})`);
      expect(left.textures <= base.textures, `no texture left behind (${left.textures} vs ${base.textures})`);
      ok('ten AR sessions leave nothing behind');

      // 9. The room's reflections.
      await page.evaluate(() => { window.xrMock.light = true; window.xrMock.cube = [200, 120, 60]; });
      const envBefore = await page.evaluate(() => window.modelViewer.scene.environment?.uuid ?? null);
      await enterAr(page);
      await place(page);
      await page.waitForFunction(() => window.modelViewer._ar?._reflection?.live, null, { timeout: 5000 });
      await page.waitForTimeout(200);
      const refl = await page.evaluate(() => {
        const mv = window.modelViewer, ar = mv._ar, tex = ar._reflection.texture, gl = mv.renderer.getContext();
        return {
          asked: window.xrMock.probeOpts?.reflectionFormat, isEnv: mv.scene.environment === tex, intensity: mv.scene.environmentIntensity,
          bound: mv.renderer.properties.get(tex).__webglTexture === window.xrMock.cubes.at(-1), version: tex.pmremVersion, glError: gl.getError(),
        };
      });
      expect(refl.asked === 'srgba8', `the light probe asks for reflections in the runtime's preferred format (${refl.asked})`);
      expect(refl.isEnv && refl.intensity === 1 && refl.bound, `the room's cube map is the scene's environment (${JSON.stringify(refl)})`);
      expect(refl.glError === 0, `drawing with it raises no GL error (${refl.glError})`);
      const changed = await page.evaluate(async (v0) => {
        window.xrMock.cube = [40, 80, 220];
        window.xrMock.probe.dispatchEvent(new Event('reflectionchange'));
        await new Promise((r) => setTimeout(r, 150));
        const mv = window.modelViewer, tex = mv._ar._reflection.texture;
        return { bound: mv.renderer.properties.get(tex).__webglTexture === window.xrMock.cubes.at(-1), newer: tex.pmremVersion > v0, glError: mv.renderer.getContext().getError() };
      }, refl.version);
      expect(changed.bound && changed.newer && changed.glError === 0, `a reflectionchange takes the new cube map and refilters it (${JSON.stringify(changed)})`);
      await leaveAr(page);
      const kept = await page.evaluate(() => {
        const mv = window.modelViewer, gl = mv.renderer.getContext();
        return { env: mv.scene.environment?.uuid ?? null, runtimeOwns: window.xrMock.cubes.every((t) => gl.isTexture(t)) };
      });
      expect(kept.env === envBefore, `leaving AR puts the studio environment back (${kept.env} vs ${envBefore})`);
      expect(kept.runtimeOwns, 'the runtime\'s cube maps are never deleted by the page');
      await page.evaluate(() => { window.xrMock.light = false; window.xrMock.cube = null; });
      ok('the room\'s own reflections light the model, and stay the runtime\'s');

      // 10. A surface the hit test cannot find, with the phone tilted down.
      const ringNow = () => page.evaluate(() => {
        const ar = window.modelViewer._ar, m = ar.reticle.matrix.elements;
        return { visible: ar.reticle.visible, at: [m[12], m[13], m[14]], opacity: ar._reticleMat.opacity,
          hint: document.querySelector('.model-viewer-ar-hint')?.textContent || '' };
      });
      const pitch = -0.6, ahead = -0.5 / Math.tan(0.6);
      const near = (at, z) => Math.abs(at[0]) < 1e-4 && Math.abs(at[1] + 0.5) < 1e-4 && Math.abs(at[2] - z) < 1e-4;
      await page.evaluate((a) => { window.xrMock.depth = true; window.xrMock.hit = null; window.xrMock.pitch = a; }, pitch);
      await enterAr(page);
      await page.waitForFunction(() => window.modelViewer._ar?.reticle.visible, null, { timeout: 5000, polling: 50 });
      const byDepth = await ringNow();
      expect(near(byDepth.at, ahead) && byDepth.opacity > 0.8, `with no hit, the depth image puts the ring on the level surface at the centre (${JSON.stringify(byDepth)})`);
      await place(page);
      const onDepth = await page.evaluate(() => window.modelViewer._ar.root.position.toArray());
      expect(near(onDepth, ahead), `a tap places the machine there (${onDepth})`);
      await leaveAr(page);
      // Without depth: nothing, then the hint, then the height of a surface
      // once found carries on where the hit test finds nothing.
      await page.evaluate(() => { window.xrMock.depth = false; });
      await enterAr(page);
      await page.waitForFunction(() => document.querySelector('.model-viewer-ar-hint')?.textContent.includes('light surfaces'), null, { timeout: 8000, polling: 100 });
      const lost = await ringNow();
      expect(!lost.visible, `no surface found, no ring (${JSON.stringify(lost)})`);
      await page.evaluate(() => { window.xrMock.hit = { x: 0, y: -0.5, z: -1 }; });
      await page.waitForFunction(() => window.modelViewer._ar.reticle.visible, null, { timeout: 5000, polling: 50 });
      await page.waitForTimeout(100);
      const found = await ringNow();
      expect(found.hint.includes('tap to place'), `once a surface is found the hint goes back (${found.hint})`);
      await page.evaluate(() => { window.xrMock.hit = null; });
      await page.waitForTimeout(150);
      const guessed = await ringNow();
      expect(guessed.visible && near(guessed.at, ahead) && guessed.opacity < 0.5, `with no hit, the ring stays at the found surface's height, fainter (${JSON.stringify(guessed)})`);
      await place(page);
      const onGuess = await page.evaluate(() => window.modelViewer._ar.root.position.toArray());
      expect(near(onGuess, ahead), `a tap places the machine there (${onGuess})`);
      await leaveAr(page);
      await page.evaluate(() => { window.xrMock.hit = { x: 0, y: -0.5, z: -1 }; window.xrMock.pitch = 0; });
      ok('a phone finds a plain surface by depth, or by the height of one found');

      // 8. Close the viewer from inside AR.
      await enterAr(page);
      await place(page);
      await page.evaluate(() => window.modelViewer.close());
      await page.waitForTimeout(300);
      const closed = await page.evaluate(() => ({
        open: window.modelViewer.isOpen(), ar: !!window.modelViewer._ar, overlayHidden: document.querySelector('#ar-overlay').hidden,
        touchHome: !document.querySelector('.touch-controls')?.closest('#ar-overlay, #model-viewer-overlay'),
        kbdHome: !document.querySelector('#mobile-kbd')?.closest('#ar-overlay, #model-viewer-overlay'),
        ended: window.xrMock.session.ended,
      }));
      expect(!closed.open && !closed.ar && closed.overlayHidden && closed.touchHome && closed.kbdHome && closed.ended, `closing from AR ends it and puts the controls home (${JSON.stringify(closed)})`);
      expect(errors.length === 0, `no page errors (${errors.join(' | ')})`);
      ok('closing the viewer in AR leaves nothing behind');
      await context.close();
    }
  }

  // ── 7. A headset ─────────────────────────────────────────────────────────
  {
    const { context, page, errors } = await openView({}, 'headset');
    if (await page.evaluate(() => window.modelViewer.supported)) {
      await page.waitForFunction(() => window.modelViewer._modelLoaded && !window.modelViewer._busy, null, { timeout: 60000 });
      await enterAr(page);
      await page.evaluate(() => {
        window.port2 = [];
        const set = window.c64.setJoystick.bind(window.c64);
        window.c64.setJoystick = (p, v) => { if (p === 2) window.port2.push(v); return set(p, v); };
        window.rightHand = { targetRayMode: 'tracked-pointer', targetRaySpace: {}, gripSpace: {}, handedness: 'right', gamepad: { axes: [0, 0, 0, 0], buttons: [] } };
        window.xrMock.session.addInput(window.rightHand);
      });
      await page.waitForFunction(() => window.modelViewer._ar._inputHits.get(window.rightHand), null, { timeout: 5000 });
      const hs = await page.evaluate(() => ({ overlayHidden: document.querySelector('#ar-overlay').hidden, panel: !!window.modelViewer._ar.panel }));
      expect(hs.overlayHidden && hs.panel, `a headset gets the 3D panel and no DOM overlay (${JSON.stringify(hs)})`);
      await page.evaluate(() => window.xrMock.session.fire('select', window.rightHand));   // trigger
      await page.waitForFunction(() => window.modelViewer._ar.placed, null, { timeout: 5000 });
      // The contact patches stay under the cast shadow, and the faded shadow
      // catcher's program links (shader errors are not checked in the app).
      await page.waitForTimeout(300);
      const ground = await page.evaluate(() => {
        const ar = window.modelViewer._ar, r = window.modelViewer.renderer, gl = r.getContext();
        const prog = r.info.programs.find((p) => p.type === 'ShadowMaterial');
        return { cast: ar.sun.castShadow, plane: ar.shadowPlane.visible, blobs: ar.blobs.visible, blobOpacity: ar._blobMat.opacity,
          linked: !!prog && gl.getProgramParameter(prog.program, gl.LINK_STATUS), faded: !!prog && /vFade/.test(gl.getShaderSource(gl.getAttachedShaders(prog.program)[1]) || '') };
      });
      expect(ground.cast && ground.plane && ground.blobs && ground.blobOpacity === 0.4, `a cast shadow with the contact patches under it, lighter (${JSON.stringify(ground)})`);
      expect(ground.linked && ground.faded, `the faded shadow catcher's program links (${JSON.stringify(ground)})`);
      const joy = await page.evaluate(async () => {
        const settle = () => new Promise((r) => setTimeout(r, 200));
        window.rightHand.gamepad.axes = [0, 0, -1, 0];   // thumbstick left
        await settle();
        const left = window.port2[window.port2.length - 1];
        window.rightHand.gamepad.axes = [0, 0, 0, 0];
        window.xrMock.session.fire('selectstart', window.rightHand);   // trigger held
        await settle();
        const fire = window.port2[window.port2.length - 1];
        window.xrMock.session.fire('selectend', window.rightHand);
        await settle();
        const idle = window.port2[window.port2.length - 1];
        return { left, fire, idle };
      });
      expect((joy.left & 0x04) === 0 && (joy.left & 0x10) !== 0, `the thumbstick pushed left reads as joystick left on port 2 ($${joy.left?.toString(16)})`);
      expect((joy.fire & 0x10) === 0, `the trigger held reads as fire ($${joy.fire?.toString(16)})`);
      expect((joy.idle & 0x1f) === 0x1f, `let go, port 2 is idle ($${joy.idle?.toString(16)})`);
      await leaveAr(page);
      const after = await page.evaluate(async () => { await new Promise((r) => setTimeout(r, 200)); return window.port2[window.port2.length - 1]; });
      expect((after & 0x1f) === 0x1f, 'after AR the headset no longer holds port 2');
      expect(errors.length === 0, `no page errors (${errors.join(' | ')})`);
      ok('a headset places with the trigger, shadows the desk, and plays on port 2');
    }
    await context.close();
  }
} finally {
  await browser.close();
  await vite.close();
}

console.log(failing === 0 ? `\nok - Virtual Breadbin AR: ${testNo} checks` : `\nFAILED - Virtual Breadbin AR: ${failing} of ${testNo} checks`);
process.exit(failing === 0 ? 0 : 1);
