// The rules behind Virtual Breadbin AR mode (src/virtual/virtual-ar-rules.js):
//
//   1. Real size: the scaled computer case measures as a real C64's 404 mm.
//   2. The desk: only a horizontal plane counts; a plane the device labels as a
//      table or desk wins, then one at desk height below the eyes, then the
//      larger one. A headset stands the machine at its edge nearest the
//      viewer, stepped in, not at the middle of the plane.
//   3. A plane polygon's area is its shoelace area.
//   4. AR quality steps only take away: resolution first, then the shadow map,
//      then the CRT glow. A phone starts at 0.8 with the shadow map.
//   5. The AR guard judges frames against the display's own rate: a 72 Hz
//      headset or a 30 Hz camera at pace is not slow, a sustained drop is.
//   6. A stored anchor keeps a device handle, and the machine's turn and offset
//      relative to it, never a pose; a malformed entry reads as none.
//   7. A two-finger twist counter-clockwise on screen is a positive turn.
//   8. Placement turns the setup's front to face the viewer.
//   9. The session requires hit-test only; a DOM overlay is asked for only
//      with a root to show.
//  10. The shadow catcher fades out towards its edge: the patch finds its
//      hooks in three's own ShadowMaterial shader.
//  11. A hit test asks for surfaces a plane misses: points first, falling back
//      to the runtime's default.
//  12. Without a hit: three depth samples count as a surface only when it is
//      level, and the centre ray meets a found height only below the eyes and
//      within reach.
//  13. The light estimate's bearing is kept, its height never below the
//      minimum, and a light at or below the horizon is not taken.
import assert from 'node:assert/strict';
import {
  REAL_C64_WIDTH_M, realScaleFactor, choosePlane, polygonArea, deskSpot, xrQualitySteps, XrFrameGuard,
  AR_ANCHOR_KEY, readStoredAnchor, writeStoredAnchor, clearStoredAnchor, twistAngle, yawToFace, arSessionInit, fadeShadowShader,
  HIT_TEST_ENTITY_TYPES, DEPTH_PROBE_UV, LEVEL_TILT_RAD, levelSurface, rayToHeight, SURFACE_REACH_M,
  MIN_SUN_ELEVATION_RAD, sunFromEstimate,
} from '../src/virtual/virtual-ar-rules.js';
import { ShaderLib } from 'three';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

// ── 1. Real size ─────────────────────────────────────────────────────────────
{
  assert.equal(REAL_C64_WIDTH_M, 0.404, 'a C64 case is 404 mm wide');
  for (const w of [0.38, 1, 2.7, 40.4]) {
    assert.ok(near(w * realScaleFactor(w), 0.404), `a case ${w} units wide scales to 0.404 m`);
  }
  for (const bad of [0, -1, NaN, Infinity, undefined]) {
    assert.equal(realScaleFactor(bad), 1, `a width of ${bad} cannot be a case: no scale`);
  }
  console.log('ok  - test 1: the scaled case measures 404 mm');
}

// ── 2. The desk ──────────────────────────────────────────────────────────────
{
  const eye = 1.2;
  const floor = { orientation: 'horizontal', label: 'floor', y: -0.4, area: 12 };
  const wall = { orientation: 'vertical', label: 'wall', y: 0.5, area: 8 };
  const table = { orientation: 'horizontal', label: 'table', y: 0.5, area: 0.8 };
  const unlabelled = { orientation: 'horizontal', label: '', y: 0.45, area: 1.2 };
  const shelf = { orientation: 'horizontal', y: 1.0, area: 0.3 };
  assert.equal(choosePlane([wall], eye), null, 'a wall is never the desk');
  assert.equal(choosePlane([], eye), null, 'no planes, no desk');
  assert.equal(choosePlane([floor, wall, table, unlabelled], eye), table, 'a labelled table wins over larger unlabelled planes');
  assert.equal(choosePlane([floor, unlabelled, shelf], eye), unlabelled, 'unlabelled: the one at desk height below the eyes wins over the floor and a shelf at eye level');
  assert.equal(choosePlane([{ ...unlabelled, area: 0.5 }, { ...unlabelled, area: 2 }], eye).area, 2, 'among equals the larger plane wins');
  assert.equal(choosePlane([{ ...table, label: 'DESK' }], eye).label, 'DESK', 'labels match in any case');
  // Where on it: the edge nearest the viewer, stepped in, not the middle.
  const long = [{ x: -1.5, z: -0.5 }, { x: 1.5, z: -0.5 }, { x: 1.5, z: 0.5 }, { x: -1.5, z: 0.5 }];   // a 3 m table
  const mid = { x: 0, z: 0 }, same = (a, b) => near(a.x, b.x) && near(a.z, b.z);
  const spot = deskSpot(long, mid, { x: 1, z: 1.2 }, 0.3);
  const q = { x: 1, z: 0.5 }, d = Math.hypot(q.x, q.z);
  assert.ok(same(spot, { x: q.x - q.x / d * 0.3, z: q.z - q.z / d * 0.3 }), `the nearest edge point, stepped in towards the middle (${JSON.stringify(spot)})`);
  assert.ok(Math.hypot(spot.x - 1, spot.z - 1.2) < 1, 'so a viewer at one end of a long table gets that end, not the middle');
  const over = deskSpot(long, mid, { x: -1.2, z: 0.4 }, 0.3);
  assert.ok(over.x < -0.9 && Math.abs(over.z) < 0.5, `a viewer leaning over the table gets the spot by them (${JSON.stringify(over)})`);
  assert.ok(same(deskSpot(long, mid, { x: 0, z: 0.6 }, 0.8), mid), 'a desk too shallow to step in that far gets its middle');
  assert.ok(same(deskSpot([], { x: 2, z: 3 }, { x: 0, z: 0 }, 0.3), { x: 2, z: 3 }), 'no outline: the plane\'s middle');
  console.log('ok  - test 2: the desk is a horizontal plane, labelled, at desk height, large, and the machine stands at its near edge');
}

// ── 3. Polygon area ──────────────────────────────────────────────────────────
{
  const sq = [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 1 }, { x: 0, z: 1 }];
  assert.ok(near(polygonArea(sq), 1), 'a unit square has area 1');
  assert.ok(near(polygonArea([...sq].reverse()), 1), 'whichever way it winds');
  assert.ok(near(polygonArea([{ x: -1, z: -1.5 }, { x: 1, z: -1.5 }, { x: 1, z: 1.5 }, { x: -1, z: 1.5 }]), 6), 'a 2 x 3 rectangle has area 6');
  console.log('ok  - test 3: a plane polygon\'s area');
}

// ── 4. Quality steps ─────────────────────────────────────────────────────────
{
  const headset = xrQualitySteps(false), phone = xrQualitySteps(true);
  assert.deepEqual(headset[0], { scale: 1, shadows: true, glow: true }, 'a headset starts with everything');
  assert.ok(phone[0].scale <= 0.8 && phone[0].shadows && phone[0].glow, 'a phone starts at 0.8 at most, with the shadow map and the glow');
  for (const [name, steps] of [['headset', headset], ['phone', phone]]) {
    for (let i = 1; i < steps.length; i++) {
      const a = steps[i - 1], b = steps[i];
      assert.ok(b.scale <= a.scale && (!b.shadows || a.shadows) && (!b.glow || a.glow), `${name} step ${i} only takes away`);
      assert.notDeepEqual(a, b, `${name} step ${i} changes something`);
    }
    assert.deepEqual(steps[steps.length - 1], { scale: 0.6, shadows: false, glow: false }, `a ${name}'s last step is the least`);
  }
  const lost = (key) => headset.findIndex((s) => !s[key]);
  assert.ok(headset.findIndex((s) => s.scale < 1) < lost('shadows') && lost('shadows') < lost('glow'),
    'resolution goes first, then the shadow map, then the glow');
  console.log('ok  - test 4: AR steps start lighter on a phone and only take away');
}

// ── 5. The AR guard ──────────────────────────────────────────────────────────
{
  const feed = (g, ms, n) => { let moved = 0; for (let i = 0; i < n; i++) if (g.frame(ms)) moved++; return moved; };
  const steps = xrQualitySteps(false).length;
  const q72 = new XrFrameGuard(steps); q72.frameRate = 72;
  assert.equal(feed(q72, 1000 / 72, 200), 0, 'a 72 Hz headset at pace is not slow');
  assert.ok(q72.settled, 'and is left alone once it has kept up');
  const unknown = new XrFrameGuard(steps);
  assert.equal(feed(unknown, 1000 / 90, 200), 0, 'nor a 90 Hz one that reports no rate');
  const camera = new XrFrameGuard(steps); camera.frameRate = 30;
  assert.equal(feed(camera, 1000 / 30, 200), 0, 'a phone camera at 30 Hz, at pace, is not slow');
  const slow = new XrFrameGuard(steps); slow.frameRate = 72;
  assert.ok(feed(slow, 1000 / 36, 80) >= 1, 'a 72 Hz headset drawing at half rate steps down');
  const hitch = new XrFrameGuard(steps); hitch.frameRate = 72;
  let moved = 0;
  for (let i = 0; i < 200; i++) if (hitch.frame(i % 20 === 7 ? 120 : 1000 / 72)) moved++;
  assert.equal(moved, 0, 'an occasional hitch is not a slow view');
  const kept = new XrFrameGuard(steps, steps + 3);
  assert.equal(kept.level, steps - 1, 'a stored level past the last step starts at the last step');
  console.log('ok  - test 5: the AR guard judges frames against the display\'s rate');
}

// ── 6. The stored anchor ─────────────────────────────────────────────────────
{
  const store = new Map();
  const storage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  assert.equal(readStoredAnchor(storage), null, 'nothing stored reads as none');
  writeStoredAnchor(storage, 'a1b2', 1.25, [0.1, 0, -0.2]);
  assert.deepEqual(readStoredAnchor(storage), { uuid: 'a1b2', yaw: 1.25, offset: [0.1, 0, -0.2] }, 'a handle, a turn and an offset come back as written');
  assert.deepEqual(Object.keys(JSON.parse(store.get(AR_ANCHOR_KEY))).sort(), ['offset', 'uuid', 'yaw'], 'and nothing else is stored, no pose');
  store.set(AR_ANCHOR_KEY, '{"uuid":"old","yaw":0.5}');
  assert.deepEqual(readStoredAnchor(storage).offset, [0, 0, 0], 'an entry without an offset reads as none');
  store.set(AR_ANCHOR_KEY, '{"uuid":"x","yaw":0,"offset":[1,"a",2]}');
  assert.deepEqual(readStoredAnchor(storage).offset, [0, 0, 0], 'and so does a malformed offset');
  for (const bad of ['{', '{"uuid":""}', '{"uuid":"x","yaw":"left"}', '[1,2]']) {
    store.set(AR_ANCHOR_KEY, bad);
    assert.equal(readStoredAnchor(storage), null, `a malformed entry (${bad}) reads as none`);
  }
  writeStoredAnchor(storage, 'c3', 0);
  clearStoredAnchor(storage);
  assert.equal(readStoredAnchor(storage), null, 'cleared reads as none');
  const broken = { getItem() { throw new Error('off'); }, setItem() { throw new Error('off'); }, removeItem() { throw new Error('off'); } };
  assert.equal(readStoredAnchor(broken), null, 'storage turned off reads as none');
  writeStoredAnchor(broken, 'x', 0); clearStoredAnchor(broken);
  console.log('ok  - test 6: the stored anchor is a handle, a turn and an offset');
}

// ── 7. The twist ─────────────────────────────────────────────────────────────
{
  // Screen y runs down: from pointing right to pointing up is counter-clockwise.
  const right = { ax: 100, ay: 100, bx: 200, by: 100 }, up = { ax: 100, ay: 100, bx: 100, by: 0 };
  assert.ok(near(twistAngle(right, up), Math.PI / 2), 'a quarter turn counter-clockwise on screen is +pi/2');
  assert.ok(near(twistAngle(up, right), -Math.PI / 2), 'and back is -pi/2');
  const left = { ax: 100, ay: 100, bx: 0, by: 101 }, leftAbove = { ax: 100, ay: 100, bx: 0, by: 99 };
  assert.ok(Math.abs(twistAngle(left, leftAbove)) < 0.05, 'a small move across the left-pointing seam is a small turn, not a full one');
  console.log('ok  - test 7: a counter-clockwise twist is a positive turn');
}

// ── 8. Facing the viewer ─────────────────────────────────────────────────────
{
  // three's Y rotation by t takes a direction (x, z) to (x cos t + z sin t, -x sin t + z cos t).
  const turn = (x, z, t) => [x * Math.cos(t) + z * Math.sin(t), -x * Math.sin(t) + z * Math.cos(t)];
  for (const [nx, nz] of [[0, 1], [1, 0], [0, -1], [0.6, -0.8]]) {
    for (const [vx, vz] of [[0, 2], [3, 0], [-1, -1], [0.5, 4]]) {
      const [fx, fz] = [0.2, -0.3];
      const [tx, tz] = turn(nx, nz, yawToFace(nx, nz, fx, fz, vx, vz));
      const dx = vx - fx, dz = vz - fz, len = Math.hypot(dx, dz);
      assert.ok(near(tx, dx / len, 1e-9) && near(tz, dz / len, 1e-9), `front (${nx}, ${nz}) turned to face a viewer at (${vx}, ${vz})`);
    }
  }
  console.log('ok  - test 8: placement turns the front to the viewer');
}

// ── 9. The session request ───────────────────────────────────────────────────
{
  const root = {};
  const withRoot = arSessionInit(root), bare = arSessionInit(null);
  assert.deepEqual(withRoot.requiredFeatures, ['hit-test'], 'only hit-test is required');
  for (const f of ['anchors', 'light-estimation', 'depth-sensing', 'plane-detection', 'mesh-detection']) {
    assert.ok(bare.optionalFeatures.includes(f), `${f} is optional`);
  }
  assert.ok(withRoot.optionalFeatures.includes('dom-overlay') && withRoot.domOverlay.root === root, 'a DOM overlay is asked for with its root');
  assert.ok(!bare.optionalFeatures.includes('dom-overlay') && !bare.domOverlay, 'and not without one');
  assert.deepEqual(bare.depthSensing.usagePreference, ['cpu-optimized', 'gpu-optimized'], 'depth comes CPU-optimised for a scan where it can, else GPU-optimised, the form three.js occludes with');
  console.log('ok  - test 9: the session requires hit-test only');
}

// ── 10. The shadow fades out ─────────────────────────────────────────────────
{
  const shader = { uniforms: {}, vertexShader: ShaderLib.shadow.vertexShader, fragmentShader: ShaderLib.shadow.fragmentShader };
  assert.ok(fadeShadowShader(shader, 2, 4), 'every hook is found in three\'s ShadowMaterial shader');
  assert.deepEqual(shader.uniforms.uFadeScale.value, { x: 0.5, y: 0.25 }, 'the fade spans the half extents');
  assert.ok(/vFade = position\.xz \* uFadeScale;/.test(shader.vertexShader), 'the vertex shader passes the footprint position');
  assert.ok(/smoothstep\( 0\.55, 1\.0, length\( vFade \) \)/.test(shader.fragmentShader), 'the shadow fades from 55% out to the edge');
  const broken = { uniforms: {}, vertexShader: 'void main() {}', fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }' };
  assert.equal(fadeShadowShader(broken, 1, 1), false, 'a shader without the hooks is reported, not silently left hard-edged');
  console.log('ok  - test 10: the shadow catcher fades out towards its edge');
}

// ── 11. What a hit test hits ─────────────────────────────────────────────────
{
  // WebXR Hit Test: entityTypes defaults to ['plane'], and results come
  // nearest first, so a nearer point on a table not yet found as a plane wins.
  assert.ok(HIT_TEST_ENTITY_TYPES[0].includes('plane') && HIT_TEST_ENTITY_TYPES[0].includes('point'), 'the first ask takes planes and feature points');
  assert.equal(HIT_TEST_ENTITY_TYPES[HIT_TEST_ENTITY_TYPES.length - 1], null, 'the last ask is the runtime\'s default, which every runtime takes');
  assert.ok(HIT_TEST_ENTITY_TYPES.slice(0, -1).every((t) => t.includes('plane')), 'every ask keeps planes');
  console.log('ok  - test 11: a hit test asks for points as well as planes');
}

// ── 12. Without a hit ────────────────────────────────────────────────────────
{
  assert.deepEqual(DEPTH_PROBE_UV[0], [0.5, 0.5], 'the first sample, where the ring goes, is the screen\'s centre');
  assert.ok(DEPTH_PROBE_UV.slice(1).every(([u, v]) => v > 0.5) && DEPTH_PROBE_UV[1][0] < 0.5 && DEPTH_PROBE_UV[2][0] > 0.5,
    'the other two lie below it, one to each side, so the three span a triangle');
  const desk = [[0, -0.5, -1], [-0.1, -0.5, -0.9], [0.1, -0.5, -0.9]];
  assert.ok(levelSurface(...desk), 'a desk is level');
  const tilt = (deg) => { const t = Math.tan(deg * Math.PI / 180) * 0.1; return [[0, -0.5, -1], [-0.1, -0.5 - t, -0.9], [0.1, -0.5 - t, -0.9]]; };
  const limit = LEVEL_TILT_RAD * 180 / Math.PI;
  assert.ok(levelSurface(...tilt(limit - 1)), 'a slope just under the limit still counts');
  assert.equal(levelSurface(...tilt(limit + 1)), false, 'a slope past the limit does not');
  assert.equal(levelSurface([0, 0, -1], [0, 0.1, -1], [0.1, 0, -1]), false, 'a wall is not level');
  assert.equal(levelSurface([0, 0, -1], [0, 0, -1], [0.1, 0, -1]), false, 'three points on a line give no surface');
  const s = Math.sin(0.6);
  assert.ok(near(rayToHeight(0, -s, -0.5), 0.5 / s), 'a ray tilted down meets a surface below at its slant distance');
  assert.equal(rayToHeight(0, 0, -0.5), -1, 'a level ray never meets it');
  assert.equal(rayToHeight(0, 0.3, 0.5), -1, 'a ray pointing up never stands the machine above the eyes');
  assert.equal(rayToHeight(0, -0.1, -0.5), -1, `a surface beyond ${SURFACE_REACH_M} m along the ray is out of reach`);
  console.log('ok  - test 12: without a hit, only a level surface within reach takes the ring');
}

// ── 13. The estimated light ──────────────────────────────────────────────────
{
  const out = [0, 0, 0], elev = (v) => Math.atan2(v[1], Math.hypot(v[0], v[2]));
  assert.ok(sunFromEstimate(0.3, 1, 0.2, out), 'a light overhead is taken');
  const len = Math.hypot(0.3, 1, 0.2);
  assert.ok(near(out[0], 0.3 / len) && near(out[1], 1 / len) && near(out[2], 0.2 / len), 'a high light is taken as it is, as a unit vector');
  assert.ok(sunFromEstimate(0.8, 0.1, -0.6, out), 'a low light is taken');
  assert.ok(near(elev(out), MIN_SUN_ELEVATION_RAD) && near(Math.hypot(...out), 1), 'a low light rises to the minimum height');
  assert.ok(near(Math.atan2(out[0], out[2]), Math.atan2(0.8, -0.6)), 'its bearing is kept');
  assert.equal(sunFromEstimate(0.5, 0, 0.5, out), false, 'a light on the horizon is not taken');
  assert.equal(sunFromEstimate(0.5, -0.4, 0.5, out), false, 'nor one below it');
  assert.ok(sunFromEstimate(0, 2, 0, out) && near(out[1], 1), 'straight overhead is straight up');
  console.log('ok  - test 13: the estimated light keeps its bearing, never lower than the minimum');
}

console.log('\nok - Virtual Breadbin AR rules: 13 checks');
