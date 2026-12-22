// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen
// src/virtual/virtual-scan-rules.js – the pure rules behind an AR room scan.
//
// A scan keeps camera frames from an AR session with the pose and lens the
// device tracked for each, and saves them as a Nerfstudio dataset (images and
// a transforms.json) that a Gaussian-splat trainer reads as it is: the device's
// tracking stands in for the structure-from-motion step such a dataset
// usually needs. Kept apart from virtual-scan.js (which needs WebGL and a WebXR
// session) so the rules can be tested in Node.

// When a frame is worth keeping: the camera has moved or turned enough since
// the last kept frame, and not too soon after it.
export const KEYFRAME = { MOVE_M: 0.03, TURN_DEG: 5, GAP_MS: 150 };

// The rays that find surface points for a scan's starting point cloud: a
// grid of COLS x ROWS across the view (for a portrait view, ROWS the long
// way), inset from the edges. A splat trainer started from points on the real
// surfaces converges where one started from random points stays a haze.
export const POINT_GRID = { COLS: 5, ROWS: 9, INSET: 0.85 };

// The grid's rays in the view's own space (from its origin, -Z ahead), each
// with where it crosses the view in normalised device coordinates. `p` is the
// view's column-major projection: the ray through (xn, yn) runs along
// ((xn + p[8]) / p[0], (yn + p[9]) / p[5], -1).
export function gridRays(p, portrait = true, grid = POINT_GRID) {
  const cols = portrait ? grid.COLS : grid.ROWS, rows = portrait ? grid.ROWS : grid.COLS, rays = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const xn = (cols > 1 ? (i / (cols - 1)) * 2 - 1 : 0) * grid.INSET;
      const yn = (rows > 1 ? (j / (rows - 1)) * 2 - 1 : 0) * grid.INSET;
      const x = (xn + p[8]) / p[0], y = (yn + p[9]) / p[5], l = Math.hypot(x, y, 1);
      rays.push({ xn, yn, dir: { x: x / l, y: y / l, z: -1 / l } });
    }
  }
  return rays;
}

// Where the depth sensor is sampled in each kept frame: a grid over the view,
// in normalised view coordinates (0 to 1 from the top left). Depth nearer than
// NEAR or farther than FAR is left out: a phone's depth is noisy past a few
// metres, and right in front of the lens it is a hand.
export const DEPTH_GRID = { COLS: 40, ROWS: 40 };
export const DEPTH_RANGE_M = { NEAR: 0.15, FAR: 3.5 };
export function depthSample(i, count) {
  return (i + 0.5) / count;
}

// The point in the view's own space at depth `d` (metres in front of the
// camera, along -Z) seen at normalised view coordinates (u, v), written into
// `out` (x, y, z). `p` is the view's column-major projection, as for gridRays.
export function depthPoint(p, u, v, d, out) {
  const xn = u * 2 - 1, yn = 1 - v * 2;
  out[0] = d * (xn + p[8]) / p[0];
  out[1] = d * (yn + p[9]) / p[5];
  out[2] = -d;
  return out;
}

// A grid point's pixel in a `w` x `h` image, rows from the top.
export function rayPixel(ray, w, h) {
  return {
    u: Math.min(w - 1, Math.max(0, Math.round((ray.xn + 1) / 2 * (w - 1)))),
    v: Math.min(h - 1, Math.max(0, Math.round((1 - ray.yn) / 2 * (h - 1)))),
  };
}

// One point per cell of this size, in metres: the first to land in it. A
// cell's key is a number (no string per point): 17 bits per axis, cells
// counted from VOXEL_SPAN cells below zero, so keys are unique within
// VOXEL_SPAN cells (655 m at 1 cm) of the session's origin each way.
export const POINT_VOXEL_M = 0.01;
const VOXEL_SPAN = 65536, VOXEL_AXIS = VOXEL_SPAN * 2;
export function voxelKey(x, y, z, size = POINT_VOXEL_M) {
  const i = Math.floor(x / size) + VOXEL_SPAN, j = Math.floor(y / size) + VOXEL_SPAN, k = Math.floor(z / size) + VOXEL_SPAN;
  return (i * VOXEL_AXIS + j) * VOXEL_AXIS + k;
}

// A binary point cloud PLY: x, y, z as floats and red, green, blue as bytes,
// the layout a COLMAP points3D.ply and a splat trainer's init.ply use.
export function pointsPly(points) {
  const header = new TextEncoder().encode(
    'ply\nformat binary_little_endian 1.0\ncomment c64ready room scan: surface points from AR hit tests\n' +
    `element vertex ${points.length}\nproperty float x\nproperty float y\nproperty float z\n` +
    'property uchar red\nproperty uchar green\nproperty uchar blue\nend_header\n');
  const out = new Uint8Array(header.length + points.length * 15), view = new DataView(out.buffer);
  out.set(header);
  let o = header.length;
  for (const p of points) {
    view.setFloat32(o, p.x, true); view.setFloat32(o + 4, p.y, true); view.setFloat32(o + 8, p.z, true);
    out[o + 12] = p.r; out[o + 13] = p.g; out[o + 14] = p.b;
    o += 15;
  }
  return out;
}

// Whether frames are coming out blurred: `recent` is the last few keep
// (true) or drop (false) results, newest last.
export function tooFast(recent) {
  if (recent.length < 4) return false;
  let drops = 0;
  for (const kept of recent) if (!kept) drops++;
  return drops * 2 >= recent.length;
}

// The longest side a kept image is stored at, in pixels.
export const SCAN_MAX_SIDE = 1600;

// The pinhole lens of a WebXR view, in the pixels of a `w` x `h` image of it.
// `p` is the view's column-major OpenGL projection. A point at (X, Y) on the
// view's z = -1 plane lands at x_ndc = p[0]X - p[8], y_ndc = p[5]Y - p[9], and
// pixel rows run down from the top, so:
//   u = (x_ndc + 1) w / 2  →  fx = p[0] w / 2,  cx = (1 - p[8]) w / 2
//   v = (1 - y_ndc) h / 2  →  fy = p[5] h / 2,  cy = (1 + p[9]) h / 2
export function intrinsicsFromProjection(p, w, h) {
  return { fl_x: p[0] * w / 2, fl_y: p[5] * h / 2, cx: (1 - p[8]) * w / 2, cy: (1 + p[9]) * h / 2, w, h };
}

// The size to store a `w` x `h` camera image at: as it is, or scaled so its
// longer side is `max`.
export function scanSize(w, h, max = SCAN_MAX_SIDE) {
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.round(w * k), h: Math.round(h * k) };
}

// Whether the camera at `cur` (a column-major 4x4 camera-to-world matrix) is
// far enough from the last kept `prev`, at `ms` since it, to keep.
export function isKeyframe(prev, cur, ms, rules = KEYFRAME) {
  if (!prev) return true;
  if (ms < rules.GAP_MS) return false;
  const dx = cur[12] - prev[12], dy = cur[13] - prev[13], dz = cur[14] - prev[14];
  if (dx * dx + dy * dy + dz * dz >= rules.MOVE_M * rules.MOVE_M) return true;
  // The angle between the two viewing directions (each -Z column).
  const dot = cur[8] * prev[8] + cur[9] * prev[9] + cur[10] * prev[10];
  return Math.acos(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI >= rules.TURN_DEG;
}

// How sharp a greyscale image is: the variance of its Laplacian. A blurred
// frame (the camera moving during the exposure) scores low.
export function laplacianVariance(grey, w, h) {
  let sum = 0, sum2 = 0, n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const l = grey[i - 1] + grey[i + 1] + grey[i - w] + grey[i + w] - 4 * grey[i];
      sum += l; sum2 += l * l; n++;
    }
  }
  if (!n) return 0;
  const mean = sum / n;
  return sum2 / n - mean * mean;
}

// Whether a frame scoring `score` is sharp enough beside the frames kept so
// far (`kept` their scores): from the fifth on, at least half their median.
export function sharpEnough(score, kept) {
  if (kept.length < 5) return true;
  const s = kept.slice().sort((a, b) => a - b);
  return score >= s[s.length >> 1] * 0.5;
}

// The Nerfstudio transforms.json of a scan: one lens for all its frames
// (`lens` from intrinsicsFromProjection), and each frame's image path with its
// camera-to-world matrix as rows. WebXR poses are OpenGL cameras (looking down
// -Z, +Y up), the convention Nerfstudio's transforms use. `extra` is kept as
// it is, for what the scan knew besides (where the machine stood).
export function transformsJson(lens, frames, extra = null, plyPath = null) {
  const out = { camera_model: 'OPENCV', ...lens, k1: 0, k2: 0, p1: 0, p2: 0, frames: [] };
  if (plyPath) out.ply_file_path = plyPath;
  for (const f of frames) {
    const m = f.matrix, rows = [];
    for (let r = 0; r < 4; r++) rows.push([m[r], m[4 + r], m[8 + r], m[12 + r]]);
    out.frames.push({ file_path: f.path, transform_matrix: rows });
  }
  if (extra) out.c64ready = extra;
  return out;
}

// The path of the `i`th kept image (from 0).
export function framePath(i) {
  return `images/frame_${String(i + 1).padStart(5, '0')}.jpg`;
}

// CRC-32 (IEEE), table driven: a scan's images run to tens of megabytes.
let CRC_TABLE = null;
export function crc32(bytes) {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// A ZIP of `files` ({ name, bytes }), stored without compression: JPEGs do
// not shrink, and a store-only archive is what every unzipper reads. Returns
// the archive's parts, to join into a Blob without one more copy.
export function zipStore(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.bytes), size = f.bytes.length;
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);              // version needed: 2.0
    local.setUint16(8, 0, true);               // stored
    local.setUint16(12, 0x21, true);           // 1980-01-01 00:00
    local.setUint32(14, crc, true);
    local.setUint32(18, size, true);
    local.setUint32(22, size, true);
    local.setUint16(26, name.length, true);
    parts.push(new Uint8Array(local.buffer), name, f.bytes);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(14, 0x21, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, size, true);
    c.setUint32(24, size, true);
    c.setUint16(28, name.length, true);
    c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), name);
    offset += 30 + name.length + size;
  }
  const centralSize = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  return [...parts, ...central, new Uint8Array(end.buffer)];
}
