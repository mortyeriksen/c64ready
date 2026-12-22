// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen
// src/virtual/virtual-room-rules.js – the pure rules behind the Your Room scene.
//
// A room scan (virtual-scan.js) trained into Gaussian splats (by Brush, or any
// trainer that keeps the dataset's world frame) lies in the AR session's own
// space: metres, +Y up, the machine standing where it was placed. The scene
// shows those splats around the 3D model, so the room is moved into model
// space: the inverse of the AR placement. Kept apart from three and Spark so
// the rules can be tested in Node.

// What of a trained room is kept: splats within RADIUS_M of the machine across
// the floor, and from BELOW_M under to ABOVE_M over it. A trainer leaves
// splats far out along every camera ray that saw nothing, and they only cost.
// Splats too faint to see go too.
export const ROOM_CROP = { RADIUS_M: 2.5, BELOW_M: 1.5, ABOVE_M: 1.5, MIN_OPACITY: 0.01 };

const TYPE_SIZE = { char: 1, uchar: 1, int8: 1, uint8: 1, short: 2, ushort: 2, int16: 2, uint16: 2, int: 4, uint: 4, int32: 4, uint32: 4, float: 4, float32: 4, double: 8, float64: 8 };

// The layout of a binary little-endian splat PLY: its header length, vertex
// count and size, and each property's byte offset. Null when it is not one.
export function splatPlyLayout(bytes) {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 64 * 1024)));
  const end = head.indexOf('end_header\n');
  if (!head.startsWith('ply\n') || end < 0 || !/\nformat binary_little_endian 1\.0\n/.test(head)) return null;
  let count = -1, stride = 0, inVertex = false;
  const props = {};
  for (const line of head.slice(0, end).split('\n')) {
    const w = line.trim().split(/\s+/);
    if (w[0] === 'element') {
      if (inVertex) break;   // properties of a later element do not count
      inVertex = w[1] === 'vertex';
      if (inVertex) count = Number(w[2]);
      else if (count < 0 && Number(w[2]) > 0) return null;   // an element before the vertices
    } else if (w[0] === 'property' && inVertex) {
      if (w[1] === 'list' || !TYPE_SIZE[w[1]]) return null;
      props[w[2]] = { at: stride, type: w[1] };
      stride += TYPE_SIZE[w[1]];
    }
  }
  const headerLength = end + 'end_header\n'.length;
  if (!(count >= 0) || !stride || headerLength + count * stride > bytes.length) return null;
  for (const p of ['x', 'y', 'z']) if (!props[p] || props[p].type !== 'float') return null;
  return { headerLength, count, stride, props, header: head.slice(0, headerLength) };
}

// Whether a PLY holds Gaussian splats rather than plain points: a trainer's
// export has an opacity, scales and a rotation for each.
export function isSplatPly(layout) {
  return !!layout && ['opacity', 'scale_0', 'rot_0'].every((p) => layout.props[p]);
}

// The splat PLY cut to ROOM_CROP around `centre` ([x, y, z], metres): the same
// header with the kept count, and the kept splats' records unchanged.
export function cropSplatPly(bytes, centre, crop = ROOM_CROP) {
  const L = splatPlyLayout(bytes);
  if (!isSplatPly(L)) throw new Error('Not a Gaussian-splat PLY.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const px = L.props.x.at, py = L.props.y.at, pz = L.props.z.at;
  const op = L.props.opacity.type === 'float' ? L.props.opacity.at : -1;
  // The opacity a trainer stores is the logit of the one shown.
  const minLogit = Math.log(crop.MIN_OPACITY / (1 - crop.MIN_OPACITY));
  const r2 = crop.RADIUS_M * crop.RADIUS_M;
  const keep = new Uint32Array(L.count);
  let kept = 0;
  for (let i = 0; i < L.count; i++) {
    const o = L.headerLength + i * L.stride;
    const dx = view.getFloat32(o + px, true) - centre[0];
    const dy = view.getFloat32(o + py, true) - centre[1];
    const dz = view.getFloat32(o + pz, true) - centre[2];
    if (!(dx * dx + dz * dz <= r2) || !(dy >= -crop.BELOW_M && dy <= crop.ABOVE_M)) continue;
    if (op >= 0 && !(view.getFloat32(o + op, true) >= minLogit)) continue;
    keep[kept++] = i;
  }
  const header = new TextEncoder().encode(L.header.replace(/element vertex \d+/, `element vertex ${kept}`));
  const out = new Uint8Array(header.length + kept * L.stride);
  out.set(header);
  for (let k = 0; k < kept; k++) {
    const o = L.headerLength + keep[k] * L.stride;
    out.set(bytes.subarray(o, o + L.stride), header.length + k * L.stride);
  }
  return { bytes: out, kept, total: L.count };
}

// Where the machine stood in a scan, from its transforms.json (text or
// parsed): { position: [x, y, z], yaw, scale }, or null if it holds none.
export function scanMachine(transforms) {
  let json = transforms;
  if (typeof json === 'string') { try { json = JSON.parse(json); } catch { return null; } }
  const m = json && json.c64ready && json.c64ready.machine;
  if (!m || !Array.isArray(m.position) || m.position.length !== 3) return null;
  const ok = (v) => typeof v === 'number' && Number.isFinite(v);
  if (!m.position.every(ok) || !ok(m.yaw) || !ok(m.scale) || m.scale <= 0) return null;
  return { position: m.position.slice(), yaw: m.yaw, scale: m.scale };
}

// A stored (uncompressed) file's bytes from a ZIP, by name, through its
// central directory: a scan's ZIP is written stored (zipStore). Null when it
// is not there, or not stored.
export function zipStoredFile(bytes, name) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  const stop = Math.max(0, bytes.length - 65557);
  while (end >= stop && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < stop) return null;
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const dec = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (at + 46 > end || view.getUint32(at, true) !== 0x02014b50) return null;
    const method = view.getUint16(at + 10, true), size = view.getUint32(at + 20, true);
    const nameLen = view.getUint16(at + 28, true), extra = view.getUint16(at + 30, true), comment = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    if (dec.decode(bytes.subarray(at + 46, at + 46 + nameLen)) === name) {
      if (method !== 0 || local + 30 > bytes.length || view.getUint32(local, true) !== 0x04034b50) return null;
      const dataAt = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      return dataAt + size <= bytes.length ? bytes.subarray(dataAt, dataAt + size) : null;
    }
    at += 46 + nameLen + extra + comment;
  }
  return null;
}

// The room's place in model space. In AR the model stands as
//   P_ar = T(position) · R_y(yaw) · S(scale) · T(-offset) · P_model
// where `offset` is the model-space point that stands on the desk (the middle
// of the footprint, at the model's base). The room goes the other way:
//   P_model = T(offset) · S(1/scale) · R_y(-yaw) · T(-position) · P_ar
// returned as a position, a turn about +Y and a uniform scale, for an Object3D.
export function roomPlacement(stood, offset) {
  const [px, py, pz] = stood.position, a = -stood.yaw, k = 1 / stood.scale;
  const c = Math.cos(a), s = Math.sin(a);
  // R_y(a) · p, then scaled.
  const rx = c * px + s * pz, rz = -s * px + c * pz;
  return {
    position: [offset[0] - rx * k, offset[1] - py * k, offset[2] - rz * k],
    yaw: a,
    scale: k,
  };
}

// A point in the AR session's space, in model space (`place` from
// roomPlacement): rotated, scaled and moved like the room.
export function toModelSpace(place, p) {
  const c = Math.cos(place.yaw), s = Math.sin(place.yaw), k = place.scale;
  return [
    place.position[0] + (c * p[0] + s * p[2]) * k,
    place.position[1] + p[1] * k,
    place.position[2] + (-s * p[0] + c * p[2]) * k,
  ];
}

// Where each of a scan's cameras stood (its transforms.json, text or parsed),
// in the AR session's space: the last column of each camera-to-world matrix.
export function scanCameras(transforms) {
  let json = transforms;
  if (typeof json === 'string') { try { json = JSON.parse(json); } catch { return []; } }
  const out = [];
  for (const f of (json && Array.isArray(json.frames) ? json.frames : [])) {
    const m = f && f.transform_matrix;
    if (!Array.isArray(m) || m.length < 3) continue;
    const p = [m[0][3], m[1][3], m[2][3]];
    if (p.every((v) => typeof v === 'number' && Number.isFinite(v))) out.push(p);
  }
  return out;
}

// The main light the AR session saw while scanning (its transforms.json):
// { direction: [x, y, z] towards the light, colour: [r, g, b] linear, from 0
// to 1, intensity }, or null when the scan kept none or the runtime gave no
// estimate.
export function scanLight(transforms) {
  let json = transforms;
  if (typeof json === 'string') { try { json = JSON.parse(json); } catch { return null; } }
  const l = json && json.c64ready && json.c64ready.light;
  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  if (!l || !l.estimated || !Array.isArray(l.direction) || l.direction.length !== 3 || !l.direction.every(num)) return null;
  const len = Math.hypot(...l.direction);
  if (!(len > 1e-6)) return null;
  const colour = Array.isArray(l.color) && l.color.length === 3 && l.color.every(num) ? l.color.map((v) => Math.min(1, Math.max(0, v))) : [1, 1, 1];
  return { direction: l.direction.map((v) => v / len), colour, intensity: num(l.intensity) && l.intensity > 0 ? l.intensity : 1 };
}

// How far the camera may orbit `target` ([x, y, z], model space) to stay
// where the scan's `cameras` (model space) saw the room from. Angles are
// OrbitControls': the azimuth about +Y from +Z towards +X, the polar angle
// down from +Y. A splat seen from where no photo was taken smears, so the
// orbit keeps to the arc the scan walked, MARGIN wider; a scan that walked
// nearly all the way round leaves the azimuth free (null). `start` is the
// camera to open at: the one nearest the middle of that arc, at a middle
// distance.
export const ORBIT_MARGIN = { ANGLE: 10 * Math.PI / 180, NEAR: 0.8, FAR: 1.25, FREE_GAP: 60 * Math.PI / 180 };
export function orbitFromCameras(cameras, target, margin = ORBIT_MARGIN) {
  const views = [];
  for (const c of cameras) {
    const dx = c[0] - target[0], dy = c[1] - target[1], dz = c[2] - target[2];
    const d = Math.hypot(dx, dy, dz);
    if (d > 1e-9) views.push({ c, d, az: Math.atan2(dx, dz), polar: Math.acos(Math.max(-1, Math.min(1, dy / d))) });
  }
  if (!views.length) return null;
  // The largest gap between neighbouring azimuths is where the scan never went.
  const az = views.map((v) => v.az).sort((a, b) => a - b);
  let gap = az[0] + 2 * Math.PI - az[az.length - 1], after = az[0];
  for (let i = 1; i < az.length; i++) if (az[i] - az[i - 1] > gap) { gap = az[i] - az[i - 1]; after = az[i]; }
  let azimuth = null, mid;
  if (gap >= margin.FREE_GAP) {
    // The arc runs from `after` round to the azimuth before the gap.
    const span = 2 * Math.PI - gap;
    let min = after - margin.ANGLE, max = after + span + margin.ANGLE;
    // OrbitControls wants min in [-π, π] and max - min under 2π.
    while (min < -Math.PI) { min += 2 * Math.PI; max += 2 * Math.PI; }
    while (min > Math.PI) { min -= 2 * Math.PI; max -= 2 * Math.PI; }
    azimuth = { min, max };
    mid = after + span / 2;
  }
  const polars = views.map((v) => v.polar), dists = views.map((v) => v.d).sort((a, b) => a - b);
  const polar = { min: Math.max(0, Math.min(...polars) - margin.ANGLE), max: Math.min(Math.PI, Math.max(...polars) + margin.ANGLE) };
  const distance = { min: dists[0] * margin.NEAR, max: dists[dists.length - 1] * margin.FAR };
  const midDist = dists[dists.length >> 1];
  // The opening view: near the arc's middle (any when it is free) and the
  // middle distance.
  const angleOff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  let start = views[0], best = Infinity;
  for (const v of views) {
    const cost = (mid == null ? 0 : angleOff(v.az, mid)) + Math.abs(Math.log(v.d / midDist));
    if (cost < best) { best = cost; start = v; }
  }
  return { azimuth, polar, distance, start: start.c.slice() };
}

// The room's colours around the machine, from its splats' base colours (the
// zeroth spherical-harmonic band), weighted by opacity, in sRGB from 0 to 1:
// `above` what lies higher than ABOVE_M over the desk (walls, ceiling, the
// light), `desk` the surface the machine stands on (within DESK_M of its
// height and RADIUS_M across), `all` every splat kept. Null where a band is
// empty.
export const TONE = { ABOVE_M: 0.4, DESK_M: 0.05, RADIUS_M: 0.8 };
const SH0 = 0.28209479177387814;
export function roomTone(bytes, centre, tone = TONE) {
  const L = splatPlyLayout(bytes);
  if (!isSplatPly(L) || !['f_dc_0', 'f_dc_1', 'f_dc_2'].every((p) => L.props[p] && L.props[p].type === 'float')) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const P = L.props, sums = { above: [0, 0, 0, 0], desk: [0, 0, 0, 0], all: [0, 0, 0, 0] };
  const add = (s, r, g, b, w) => { s[0] += r * w; s[1] += g * w; s[2] += b * w; s[3] += w; };
  const ch = (v) => Math.min(1, Math.max(0, 0.5 + SH0 * v));
  for (let i = 0; i < L.count; i++) {
    const o = L.headerLength + i * L.stride;
    const w = 1 / (1 + Math.exp(-view.getFloat32(o + P.opacity.at, true)));
    if (!(w > 0)) continue;
    const r = ch(view.getFloat32(o + P.f_dc_0.at, true)), g = ch(view.getFloat32(o + P.f_dc_1.at, true)), b = ch(view.getFloat32(o + P.f_dc_2.at, true));
    const dx = view.getFloat32(o + P.x.at, true) - centre[0], dy = view.getFloat32(o + P.y.at, true) - centre[1], dz = view.getFloat32(o + P.z.at, true) - centre[2];
    add(sums.all, r, g, b, w);
    if (dy > tone.ABOVE_M) add(sums.above, r, g, b, w);
    else if (Math.abs(dy) <= tone.DESK_M && dx * dx + dz * dz <= tone.RADIUS_M * tone.RADIUS_M) add(sums.desk, r, g, b, w);
  }
  const mean = (s) => (s[3] > 0 ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]] : null);
  return { above: mean(sums.above), desk: mean(sums.desk), all: mean(sums.all) };
}
