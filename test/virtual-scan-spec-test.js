// The rules behind an AR room scan (src/virtual/virtual-scan-rules.js):
//
//   1. The lens: fx, fy, cx, cy recovered from a WebXR projection put every
//      point where the projection itself puts it (pixel rows from the top).
//   2. transforms.json: Nerfstudio's layout, each camera-to-world matrix as
//      rows, the image paths, and what the scan knew besides.
//   3. Key frames: the first is kept, then only after the camera moved or
//      turned enough, and never sooner than the gap.
//   4. Blur: a sharp image scores above a blurred copy of itself, and a frame
//      far blurrier than the kept ones is dropped.
//   5. The ZIP: CRC-32 meets its check value, and the archive passes the app's
//      own strict ZIP reader with every file intact.
//   6. The session asks for the camera, as an optional feature.
//   7. The point rays: each crosses the view where the projection says, and
//      its pixel is that spot in the image.
//   8. init.ply: a binary point cloud a trainer reads, with the scan's points.
//   9. "Too fast": half or more of the recent frames dropped as blurred.
//  10. Depth points: a depth sample lies at its depth in front of the camera,
//      where the projection puts it on the view, and the grid covers the view.
import assert from 'node:assert/strict';
import {
  intrinsicsFromProjection, scanSize, isKeyframe, KEYFRAME, laplacianVariance, sharpEnough,
  transformsJson, framePath, crc32, zipStore, gridRays, rayPixel, POINT_GRID, pointsPly, tooFast, voxelKey,
  DEPTH_GRID, DEPTH_RANGE_M, depthSample, depthPoint,
} from '../src/virtual/virtual-scan-rules.js';
import { arSessionInit } from '../src/virtual/virtual-ar-rules.js';
import { inspectZip } from '../src/media/archive.js';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

// ── 1. The lens ──────────────────────────────────────────────────────────────
{
  // An off-centre OpenGL frustum (as a phone's camera view can be), column-major.
  const n = 0.1, f = 100, l = -0.06, r = 0.05, b = -0.09, t = 0.1;
  const P = new Float64Array(16);
  P[0] = 2 * n / (r - l); P[5] = 2 * n / (t - b);
  P[8] = (r + l) / (r - l); P[9] = (t + b) / (t - b); P[10] = -(f + n) / (f - n); P[11] = -1;
  P[14] = -2 * f * n / (f - n);
  const w = 1080, h = 1920;
  const lens = intrinsicsFromProjection(P, w, h);
  for (const [x, y, z] of [[0, 0, -1], [0.3, -0.2, -1.5], [-0.4, 0.5, -2], [0.1, 0.9, -3]]) {
    // Where the projection puts it: clip, divide, viewport, rows from the top.
    const cx = P[0] * x + P[8] * z, cy = P[5] * y + P[9] * z, cw = -z;
    const u = (cx / cw + 1) / 2 * w, v = (1 - cy / cw) / 2 * h;
    // Where the pinhole lens puts it, in the OpenCV convention (y down, z ahead).
    const xc = x, yc = -y, zc = -z;
    assert.ok(near(lens.cx + lens.fl_x * xc / zc, u, 1e-6) && near(lens.cy + lens.fl_y * yc / zc, v, 1e-6),
      `the lens puts (${x}, ${y}, ${z}) where the projection does (${u}, ${v})`);
  }
  assert.equal(lens.w, w); assert.equal(lens.h, h);
  assert.deepEqual(scanSize(1080, 1920), { w: 900, h: 1600 }, 'a large image is stored with its longer side at 1600');
  assert.deepEqual(scanSize(640, 480), { w: 640, h: 480 }, 'a small one as it is');
  console.log('ok  - test 1: the lens from a projection puts points where the projection does');
}

// ── 2. transforms.json ───────────────────────────────────────────────────────
{
  // A camera at (1, 2, 3) turned 90° about Y: column-major, as WebXR gives it.
  const m = [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 2, 3, 1];
  const json = transformsJson({ fl_x: 500, fl_y: 501, cx: 320, cy: 240, w: 640, h: 480 }, [{ path: framePath(0), matrix: m }], { machine: { yaw: 1 } });
  assert.equal(json.camera_model, 'OPENCV', 'a pinhole lens');
  assert.equal(json.fl_x, 500); assert.equal(json.cy, 240); assert.equal(json.k1, 0);
  assert.equal(json.frames[0].file_path, 'images/frame_00001.jpg', 'images are numbered from 1 in images/');
  assert.deepEqual(json.frames[0].transform_matrix, [[0, 0, 1, 1], [0, 1, 0, 2], [-1, 0, 0, 3], [0, 0, 0, 1]], 'the matrix as rows, translation in the last column');
  assert.deepEqual(json.c64ready, { machine: { yaw: 1 } }, 'what the scan knew besides rides along');
  console.log('ok  - test 2: transforms.json in Nerfstudio\'s layout');
}

// ── 3. Key frames ────────────────────────────────────────────────────────────
{
  const at = (x, yawDeg = 0) => {
    const a = yawDeg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, x, 0, 0, 1];
  };
  assert.ok(isKeyframe(null, at(0), 0), 'the first frame is kept');
  assert.ok(!isKeyframe(at(0), at(1), KEYFRAME.GAP_MS - 1), 'never sooner than the gap');
  assert.ok(!isKeyframe(at(0), at(0.02, 2), 1000), 'a small move and turn is not a new view');
  assert.ok(isKeyframe(at(0), at(KEYFRAME.MOVE_M + 0.001), 1000), 'a move past the threshold is');
  assert.ok(isKeyframe(at(0), at(0, KEYFRAME.TURN_DEG + 0.5), 1000), 'so is a turn past it');
  console.log('ok  - test 3: key frames by move, turn and gap');
}

// ── 4. Blur ──────────────────────────────────────────────────────────────────
{
  const w = 64, h = 64, sharp = new Float32Array(w * h), blurred = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) sharp[y * w + x] = ((x >> 2) + (y >> 2)) & 1 ? 255 : 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0, k = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const xx = Math.min(w - 1, Math.max(0, x + dx)), yy = Math.min(h - 1, Math.max(0, y + dy));
        s += sharp[yy * w + xx]; k++;
      }
      blurred[y * w + x] = s / k;
    }
  }
  const a = laplacianVariance(sharp, w, h), b = laplacianVariance(blurred, w, h);
  assert.ok(a > b * 4, `a sharp image scores well above its blurred copy (${a} vs ${b})`);
  assert.equal(laplacianVariance(new Float32Array(w * h).fill(90), w, h), 0, 'a flat image scores nothing');
  assert.ok(sharpEnough(1, [100, 100]), 'the first frames are all kept');
  assert.ok(!sharpEnough(40, [100, 100, 100, 100, 100]) && sharpEnough(60, [100, 100, 100, 100, 100]), 'later, under half the median is dropped');
  console.log('ok  - test 4: blurred frames score low and are dropped');
}

// ── 5. The ZIP ───────────────────────────────────────────────────────────────
{
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926, 'CRC-32 meets its check value');
  const bytes = new Uint8Array(70000).map((_, i) => (i * 7919) & 0xff);
  const files = [
    { name: 'images/frame_00001.jpg', bytes: bytes.subarray(0, 1000) },
    { name: 'game.prg', bytes },
    { name: 'transforms.json', bytes: new TextEncoder().encode('{"frames":[]}') },
  ];
  const parts = zipStore(files);
  const zip = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0; for (const p of parts) { zip.set(p, o); o += p.length; }
  const entries = inspectZip(zip);   // throws on anything malformed
  assert.equal(entries.length, 1, 'the app\'s reader lists the one media file');
  const out = await entries[0].extract();
  assert.ok(out.length === bytes.length && out.every((v, i) => v === bytes[i]), 'and it comes out intact, CRC checked');
  console.log('ok  - test 5: the ZIP passes a strict reader intact');
}

// ── 6. The camera, optional ──────────────────────────────────────────────────
{
  const init = arSessionInit(null, { scan: true });
  assert.ok(init.optionalFeatures.includes('camera-access') && !init.requiredFeatures.includes('camera-access'), 'the camera is asked for, never required');
  assert.ok(!arSessionInit(null, { scan: false }).optionalFeatures.includes('camera-access'), 'with room scanning switched off the camera is not asked for');
  if (process.env.ROOM_SCAN === undefined) assert.ok(!arSessionInit(null).optionalFeatures.includes('camera-access'), 'room scanning is off by default');
  console.log('ok  - test 6: the camera is an optional feature');
}

// ── 7. The point rays ────────────────────────────────────────────────────────
{
  const n = 0.1, f = 100, l = -0.06, r = 0.05, b = -0.09, t = 0.1;
  const P = new Float64Array(16);
  P[0] = 2 * n / (r - l); P[5] = 2 * n / (t - b);
  P[8] = (r + l) / (r - l); P[9] = (t + b) / (t - b); P[10] = -(f + n) / (f - n); P[11] = -1; P[14] = -2 * f * n / (f - n);
  const rays = gridRays(P, true);
  assert.equal(rays.length, POINT_GRID.COLS * POINT_GRID.ROWS, 'one ray per grid cell');
  for (const ray of rays) {
    const { x, y, z } = ray.dir;
    assert.ok(near(Math.hypot(x, y, z), 1) && z < 0, 'each ray is a unit direction ahead of the view');
    const cw = -z, xn = (P[0] * x + P[8] * z) / cw, yn = (P[5] * y + P[9] * z) / cw;
    assert.ok(near(xn, ray.xn) && near(yn, ray.yn), `the ray through (${ray.xn}, ${ray.yn}) crosses the view there`);
    assert.ok(Math.abs(ray.xn) <= POINT_GRID.INSET + 1e-9 && Math.abs(ray.yn) <= POINT_GRID.INSET + 1e-9, 'inset from the edges');
  }
  const ys = new Set(rays.map((q) => q.yn.toFixed(6))), xs = new Set(rays.map((q) => q.xn.toFixed(6)));
  assert.ok(ys.size === POINT_GRID.ROWS && xs.size === POINT_GRID.COLS, 'portrait: the rows run the long way');
  const land = gridRays(P, false);
  assert.equal(new Set(land.map((q) => q.xn.toFixed(6))).size, POINT_GRID.ROWS, 'landscape: the columns do');
  assert.deepEqual(rayPixel({ xn: -1, yn: 1 }, 100, 200), { u: 0, v: 0 }, 'the top left of the view is the image\'s first pixel');
  assert.deepEqual(rayPixel({ xn: 1, yn: -1 }, 100, 200), { u: 99, v: 199 }, 'the bottom right its last');
  assert.notEqual(voxelKey(0.004, 0, 0), voxelKey(0.014, 0, 0), 'points a centimetre apart are kept apart');
  assert.equal(voxelKey(0.001, -0.002, 0.003), voxelKey(0.009, -0.008, 0.001), 'points in one cell share it');
  assert.notEqual(voxelKey(-0.005, 0, 0), voxelKey(0.005, 0, 0), 'cells either side of zero are apart');
  assert.notEqual(voxelKey(0, 0.01, 0), voxelKey(0, 0, 0.01), 'and so are cells on different axes');
  assert.equal(voxelKey(0.001, 0, 0), voxelKey(0.009, 0, 0), 'points in the same centimetre are one');
  console.log('ok  - test 7: the point rays cross the view where the projection says');
}

// ── 8. init.ply ──────────────────────────────────────────────────────────────
{
  const pts = [{ x: 1.5, y: -0.5, z: -2.25, r: 10, g: 20, b: 30 }, { x: -1, y: 0, z: 3, r: 255, g: 0, b: 128 }];
  const ply = pointsPly(pts), text = new TextDecoder('latin1').decode(ply);
  const end = text.indexOf('end_header\n') + 'end_header\n'.length;
  assert.ok(text.startsWith('ply\nformat binary_little_endian 1.0\n'), 'a binary little-endian PLY');
  assert.ok(/element vertex 2\n/.test(text) && /property float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\n/.test(text), 'with x, y, z and colour per vertex');
  assert.equal(ply.length, end + 2 * 15, 'fifteen bytes a point');
  const v = new DataView(ply.buffer, end);
  assert.ok(v.getFloat32(0, true) === 1.5 && v.getFloat32(4, true) === -0.5 && v.getFloat32(8, true) === -2.25 && v.getUint8(12) === 10 && v.getUint8(14) === 30, 'the first point reads back');
  assert.ok(v.getFloat32(15, true) === -1 && v.getUint8(15 + 13) === 0 && v.getUint8(15 + 14) === 128, 'and the second');
  const json = transformsJson({ fl_x: 1, fl_y: 1, cx: 0, cy: 0, w: 1, h: 1 }, [], null, 'init.ply');
  assert.equal(json.ply_file_path, 'init.ply', 'transforms.json points the trainer at it');
  assert.ok(!('ply_file_path' in transformsJson({ fl_x: 1, fl_y: 1, cx: 0, cy: 0, w: 1, h: 1 }, [])), 'and says nothing without one');
  console.log('ok  - test 8: init.ply is a point cloud a trainer reads');
}

// ── 9. Too fast ──────────────────────────────────────────────────────────────
{
  assert.ok(!tooFast([false, false]), 'too few results to judge');
  assert.ok(tooFast([true, false, true, false, true, false]), 'half dropped is too fast');
  assert.ok(!tooFast([true, true, false, true, true, true]), 'one in six is not');
  console.log('ok  - test 9: too fast is half the recent frames blurred');
}

// ── 10. Depth points ─────────────────────────────────────────────────────────
{
  const n = 0.1, f = 100, l = -0.06, r = 0.05, b = -0.09, t = 0.1;
  const P = new Float64Array(16);
  P[0] = 2 * n / (r - l); P[5] = 2 * n / (t - b);
  P[8] = (r + l) / (r - l); P[9] = (t + b) / (t - b); P[10] = -(f + n) / (f - n); P[11] = -1; P[14] = -2 * f * n / (f - n);
  const out = new Float64Array(3);
  for (const [u, v, d] of [[0.5, 0.5, 1], [0.1, 0.9, 2.5], [0.8, 0.2, 0.4]]) {
    const [x, y, z] = depthPoint(P, u, v, d, out);
    assert.ok(Math.abs(z + d) < 1e-12, `the point at (${u}, ${v}) is ${d} m in front of the camera`);
    // Projected back: clip = P * (x, y, z, 1), divided by w = -z.
    const cx = P[0] * x + P[8] * z, cy = P[5] * y + P[9] * z, w = -z;
    assert.ok(Math.abs(cx / w - (u * 2 - 1)) < 1e-12 && Math.abs(cy / w - (1 - v * 2)) < 1e-12, `and the projection puts it back at (${u}, ${v})`);
  }
  const first = depthSample(0, DEPTH_GRID.COLS), last = depthSample(DEPTH_GRID.COLS - 1, DEPTH_GRID.COLS);
  assert.ok(first > 0 && last < 1 && Math.abs(first - (1 - last)) < 1e-12, 'the grid spans the view evenly, edge to edge');
  assert.ok(DEPTH_RANGE_M.NEAR > 0 && DEPTH_RANGE_M.FAR > DEPTH_RANGE_M.NEAR, 'the depth range is a range');
  console.log('ok  - test 10: depth samples lie where the projection and their depth put them');
}

console.log('\nok - Virtual Breadbin scan rules: 10 checks');
