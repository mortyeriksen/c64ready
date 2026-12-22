// The rules behind the Your Room scene (src/virtual/virtual-room-rules.js):
//
//   1. The room's placement undoes the AR placement: a model point placed in
//      the room by AR, then moved by the room's placement, is back where it
//      started, so the machine stands in the scanned room where it stood.
//   2. The crop keeps the splats around the machine (across the floor, above
//      and below) that are not too faint to see, byte for byte, and counts
//      them in the header.
//   3. Only a binary little-endian PLY with splat properties counts as a
//      trained room: an ASCII one, a list property or a plain point cloud
//      (the scan's own init.ply) does not.
//   4. Where the machine stood is read from the scan's ZIP (stored, as the
//      scan writes it) or its transforms.json, and nothing else passes for it.
//   5. The scan's cameras and its light: each camera where its matrix's last
//      column puts it, and the light only when the room was measured.
//   6. The orbit keeps to the arc, heights and distances the scan was walked
//      at, wraps across the back, leaves a scan walked all round free, and
//      opens at a camera in the middle of the arc.
//   7. The room's colours: the splats' base colours, weighted by opacity,
//      above the desk and on it.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  roomPlacement, cropSplatPly, splatPlyLayout, isSplatPly, scanMachine, zipStoredFile, ROOM_CROP,
  toModelSpace, scanCameras, scanLight, orbitFromCameras, ORBIT_MARGIN, roomTone, TONE,
} from '../src/virtual/virtual-room-rules.js';
import { zipStore, transformsJson, pointsPly } from '../src/virtual/virtual-scan-rules.js';

// ── 1. The placement round trip ──────────────────────────────────────────────
{
  const offset = [0.4, -1.2, 0.3];
  for (const machine of [
    { position: [0.29, -0.48, -0.3], yaw: -0.45, scale: 0.084 },
    { position: [-1.5, 0.2, 2.25], yaw: 2.9, scale: 0.12 },
    { position: [0, 0, 0], yaw: 0, scale: 1 },
  ]) {
    // AR: T(position) · R_y(yaw) · S(scale) · T(-offset), as virtual-ar.js nests root and pivot.
    const root = new THREE.Object3D(), pivot = new THREE.Object3D();
    root.position.fromArray(machine.position);
    root.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), machine.yaw);
    root.scale.setScalar(machine.scale);
    pivot.position.fromArray(offset).negate();
    root.add(pivot);
    root.updateMatrixWorld(true);
    const p = roomPlacement(machine, offset);
    const room = new THREE.Object3D();
    room.position.fromArray(p.position);
    room.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.yaw);
    room.scale.setScalar(p.scale);
    room.updateMatrixWorld(true);
    for (const v of [[0, 0, 0], [0.4, -1.2, 0.3], [3, 2, -1], [-2.5, 0.7, 4]]) {
      const back = new THREE.Vector3(...v).applyMatrix4(pivot.matrixWorld).applyMatrix4(room.matrixWorld);
      assert.ok(back.distanceTo(new THREE.Vector3(...v)) < 1e-9, `model point ${v} comes back (${back.toArray()})`);
    }
    // The desk point under the machine lands on the model's standing point.
    const desk = new THREE.Vector3(...machine.position).applyMatrix4(room.matrixWorld);
    assert.ok(desk.distanceTo(new THREE.Vector3(...offset)) < 1e-9, 'where the machine stood is where the model stands');
    // toModelSpace moves a point as the room does.
    for (const v of [[1, 2, 3], [-0.4, 0, 2.5]]) {
      const a = new THREE.Vector3(...v).applyMatrix4(room.matrixWorld), b = toModelSpace(p, v);
      assert.ok(a.distanceTo(new THREE.Vector3(...b)) < 1e-9, `toModelSpace moves ${v} with the room`);
    }
  }
  console.log('ok  - test 1: the room\'s placement undoes the AR placement');
}

// A splat PLY as a trainer writes it: x, y, z, normals, f_dc, opacity (a
// logit), scales and a rotation, all floats.
const SPLAT_PROPS = ['x', 'y', 'z', 'nx', 'ny', 'nz', 'f_dc_0', 'f_dc_1', 'f_dc_2', 'opacity', 'scale_0', 'scale_1', 'scale_2', 'rot_0', 'rot_1', 'rot_2', 'rot_3'];
function splatPly(splats, header = null) {
  const head = new TextEncoder().encode(header ?? ('ply\nformat binary_little_endian 1.0\ncomment test\n' +
    `element vertex ${splats.length}\n` + SPLAT_PROPS.map((p) => `property float ${p}\n`).join('') + 'end_header\n'));
  const out = new Uint8Array(head.length + splats.length * SPLAT_PROPS.length * 4);
  out.set(head);
  const v = new DataView(out.buffer);
  splats.forEach((s, i) => SPLAT_PROPS.forEach((p, j) => {
    const val = p === 'opacity' ? Math.log(s.opacity / (1 - s.opacity)) : (s[p] ?? i + j / 100);
    v.setFloat32(head.length + (i * SPLAT_PROPS.length + j) * 4, val, true);
  }));
  return out;
}

// ── 2. The crop ──────────────────────────────────────────────────────────────
{
  const c = [1, -0.5, -2], R = ROOM_CROP.RADIUS_M;
  const splats = [
    { name: 'at the machine', x: 1, y: -0.5, z: -2, opacity: 0.9, keep: true },
    { name: 'inside the radius, diagonally', x: 1 + R * 0.7, y: -0.5, z: -2 + R * 0.7, opacity: 0.5, keep: true },
    { name: 'past the radius, diagonally', x: 1 + R * 0.72, y: -0.5, z: -2 + R * 0.72, opacity: 0.9, keep: false },
    { name: 'on the floor below', x: 1.2, y: -0.5 - ROOM_CROP.BELOW_M * 0.9, z: -2, opacity: 0.9, keep: true },
    { name: 'under the floor', x: 1.2, y: -0.5 - ROOM_CROP.BELOW_M * 1.1, z: -2, opacity: 0.9, keep: false },
    { name: 'high above', x: 1, y: -0.5 + ROOM_CROP.ABOVE_M * 1.1, z: -2, opacity: 0.9, keep: false },
    { name: 'too faint to see', x: 1, y: -0.4, z: -2, opacity: ROOM_CROP.MIN_OPACITY / 2, keep: false },
    { name: 'faint but seen', x: 1, y: -0.4, z: -2, opacity: ROOM_CROP.MIN_OPACITY * 2, keep: true },
    { name: 'far out along a ray', x: 60, y: 3, z: -40, opacity: 0.9, keep: false },
  ];
  const ply = splatPly(splats);
  const L = splatPlyLayout(ply);
  const { bytes, kept, total } = cropSplatPly(ply, c);
  const want = splats.filter((s) => s.keep);
  assert.equal(total, splats.length, 'every splat is looked at');
  assert.equal(kept, want.length, `kept: ${want.map((s) => s.name).join(', ')}`);
  const K = splatPlyLayout(bytes);
  assert.equal(K.count, kept, 'the header counts the kept splats');
  assert.equal(K.stride, L.stride, 'with the same properties');
  assert.equal(bytes.length, K.headerLength + kept * K.stride, 'and nothing after them');
  let k = 0;
  splats.forEach((s, i) => {
    if (!s.keep) return;
    const a = ply.subarray(L.headerLength + i * L.stride, L.headerLength + (i + 1) * L.stride);
    const b = bytes.subarray(K.headerLength + k * K.stride, K.headerLength + (k + 1) * K.stride);
    assert.deepEqual(b, a, `${s.name}: kept byte for byte, in order`);
    k++;
  });
  console.log('ok  - test 2: the crop keeps the splats around the machine, unchanged');
}

// ── 3. What counts as a trained room ─────────────────────────────────────────
{
  assert.ok(isSplatPly(splatPlyLayout(splatPly([{ x: 0, y: 0, z: 0, opacity: 0.5 }]))), 'a trainer\'s splat PLY counts');
  assert.ok(!isSplatPly(splatPlyLayout(pointsPly([{ x: 0, y: 0, z: 0, r: 1, g: 2, b: 3 }]))), 'a plain point cloud does not');
  const ascii = new TextEncoder().encode('ply\nformat ascii 1.0\nelement vertex 1\nproperty float x\nproperty float y\nproperty float z\nproperty float opacity\nproperty float scale_0\nproperty float rot_0\nend_header\n0 0 0 1 1 1\n');
  assert.equal(splatPlyLayout(ascii), null, 'an ASCII PLY does not');
  const list = 'ply\nformat binary_little_endian 1.0\nelement vertex 0\nproperty float x\nproperty float y\nproperty float z\nproperty list uchar int idx\nend_header\n';
  assert.equal(splatPlyLayout(new TextEncoder().encode(list)), null, 'a list property does not');
  const short = splatPly([{ x: 0, y: 0, z: 0, opacity: 0.5 }, { x: 1, y: 0, z: 0, opacity: 0.5 }]);
  assert.equal(splatPlyLayout(short.subarray(0, short.length - 4)), null, 'a cut-off file does not');
  assert.throws(() => cropSplatPly(pointsPly([{ x: 0, y: 0, z: 0, r: 0, g: 0, b: 0 }]), [0, 0, 0]), 'the crop refuses one that does not');
  console.log('ok  - test 3: only a binary splat PLY is a trained room');
}

// ── 4. Where the machine stood ───────────────────────────────────────────────
{
  const machine = { position: [0.29, -0.48, -0.3], yaw: -0.45, scale: 0.084 };
  const json = transformsJson({ fl_x: 1, fl_y: 1, cx: 0, cy: 0, w: 1, h: 1 }, [], { reference_space: 'local', machine });
  const enc = new TextEncoder();
  const parts = zipStore([
    { name: 'images/frame_00001.jpg', bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]) },
    { name: 'init.ply', bytes: pointsPly([]) },
    { name: 'transforms.json', bytes: enc.encode(JSON.stringify(json)) },
  ]);
  const zip = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((at, p) => { zip.set(p, at); return at + p.length; }, 0);
  const file = zipStoredFile(zip, 'transforms.json');
  assert.ok(file, 'transforms.json is found in the scan\'s ZIP');
  assert.deepEqual(scanMachine(new TextDecoder().decode(file)), machine, 'and gives where the machine stood');
  assert.deepEqual(scanMachine(json), machine, 'as does the parsed transforms.json');
  assert.equal(zipStoredFile(zip, 'missing.json'), null, 'a name not in the ZIP is not found');
  assert.equal(scanMachine(transformsJson({ fl_x: 1, fl_y: 1, cx: 0, cy: 0, w: 1, h: 1 }, [])), null, 'a scan with no machine placed gives none');
  for (const bad of [{ ...machine, scale: 0 }, { ...machine, yaw: 'x' }, { ...machine, position: [0, 0] }, { ...machine, position: [0, NaN, 0] }]) {
    assert.equal(scanMachine({ c64ready: { machine: bad } }), null, `nor a broken one (${JSON.stringify(bad)})`);
  }
  assert.equal(scanMachine('{not json'), null, 'nor text that is not JSON');
  console.log('ok  - test 4: where the machine stood comes from the scan');
}

// ── 5. The scan's cameras and light ──────────────────────────────────────────
{
  const frames = [[0.5, 1.2, -2], [-1, 0.9, 0.25]].map((p, i) => ({ path: `f${i}`, matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, p[0], p[1], p[2], 1] }));
  const lens = { fl_x: 1, fl_y: 1, cx: 0, cy: 0, w: 1, h: 1 };
  const light = { direction: [0, 2, 0], color: [1, 0.9, 0.8], intensity: 1.7, estimated: true };
  const json = transformsJson(lens, frames, { machine: { position: [0, 0, 0], yaw: 0, scale: 1 }, light });
  assert.deepEqual(scanCameras(JSON.stringify(json)), [[0.5, 1.2, -2], [-1, 0.9, 0.25]], 'each camera stands where its matrix puts it');
  assert.deepEqual(scanCameras('{'), [], 'text that is not JSON has none');
  const l = scanLight(json);
  assert.deepEqual(l.direction, [0, 1, 0], 'the light\'s direction, as a unit vector');
  assert.deepEqual(l.colour, [1, 0.9, 0.8], 'its colour');
  assert.equal(l.intensity, 1.7, 'its strength');
  assert.equal(scanLight(transformsJson(lens, [], { light: { ...light, estimated: false } })), null, 'a light the room was not measured for is none');
  assert.equal(scanLight(transformsJson(lens, [], { light: { ...light, direction: [0, 0, 0] } })), null, 'nor one with no direction');
  assert.equal(scanLight(transformsJson(lens, [])), null, 'and a scan that kept none has none');
  console.log('ok  - test 5: the scan\'s cameras and light');
}

// ── 6. The orbit ─────────────────────────────────────────────────────────────
{
  const deg = Math.PI / 180, at = (azDeg, polarDeg, d) => {
    const a = azDeg * deg, p = polarDeg * deg;
    return [Math.sin(p) * Math.sin(a) * d, Math.cos(p) * d, Math.sin(p) * Math.cos(a) * d];
  };
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  // A scan walked over the front quarter, from 50° to 80° down from straight up.
  const front = [at(-40, 50, 1), at(-10, 65, 1.5), at(0, 70, 1.2), at(20, 80, 2), at(45, 60, 1)];
  const o = orbitFromCameras(front, [0, 0, 0]);
  assert.ok(o.azimuth && near(o.azimuth.min, -40 * deg - ORBIT_MARGIN.ANGLE) && near(o.azimuth.max, 45 * deg + ORBIT_MARGIN.ANGLE), `the azimuth keeps to the arc walked (${JSON.stringify(o.azimuth)})`);
  assert.ok(near(o.polar.min, 50 * deg - ORBIT_MARGIN.ANGLE) && near(o.polar.max, 80 * deg + ORBIT_MARGIN.ANGLE), 'the height keeps to the heights walked');
  assert.ok(near(o.distance.min, 1 * ORBIT_MARGIN.NEAR) && near(o.distance.max, 2 * ORBIT_MARGIN.FAR), 'the distance to the distances walked');
  assert.deepEqual(o.start, at(0, 70, 1.2), 'it opens at the camera in the middle of the arc, at a middle distance');
  // The same arc across the back (azimuth ±180°) wraps rather than flipping.
  const back = [at(150, 60, 1), at(180, 60, 1), at(-150, 60, 1)];
  const b = orbitFromCameras(back, [0, 0, 0]);
  assert.ok(near(b.azimuth.min, 150 * deg - ORBIT_MARGIN.ANGLE) && near(b.azimuth.max, 210 * deg + ORBIT_MARGIN.ANGLE), `an arc across the back wraps (${JSON.stringify(b.azimuth)})`);
  assert.ok(b.azimuth.min >= -Math.PI && b.azimuth.min <= Math.PI && b.azimuth.max - b.azimuth.min < 2 * Math.PI, 'within OrbitControls\' range');
  // Walked all the way round: no gap as wide as FREE_GAP, so the azimuth is free.
  const round = Array.from({ length: 12 }, (_, i) => at(i * 30, 60, 1));
  assert.equal(orbitFromCameras(round, [0, 0, 0]).azimuth, null, 'a scan walked all round leaves the azimuth free');
  // Around a target that is not the origin.
  const t = [5, 1, -3], shifted = orbitFromCameras(front.map((c) => [c[0] + 5, c[1] + 1, c[2] - 3]), t);
  assert.ok(near(shifted.azimuth.min, o.azimuth.min) && near(shifted.polar.max, o.polar.max) && near(shifted.distance.max, o.distance.max), 'angles and distances are about the target');
  assert.equal(orbitFromCameras([], [0, 0, 0]), null, 'no cameras, no orbit');
  console.log('ok  - test 6: the orbit keeps to where the scan was walked');
}

// ── 7. The room's colours ────────────────────────────────────────────────────
{
  const SH0 = 0.28209479177387814, dc = (v) => (v - 0.5) / SH0;
  const c = [0, -0.5, 0];
  const splats = [
    // Above the desk: a red wall, and a fainter blue one.
    { x: 0, y: -0.5 + TONE.ABOVE_M + 0.2, z: -1, opacity: 0.8, rgb: [1, 0, 0] },
    { x: 0, y: -0.5 + TONE.ABOVE_M + 0.5, z: 1, opacity: 0.2, rgb: [0, 0, 1] },
    // On the desk: grey wood.
    { x: 0.3, y: -0.5, z: 0.1, opacity: 0.9, rgb: [0.5, 0.4, 0.3] },
    // At desk height but past its radius, and between the bands: only `all`.
    { x: TONE.RADIUS_M + 0.2, y: -0.5, z: 0, opacity: 0.9, rgb: [0, 1, 0] },
    { x: 0, y: -0.5 + TONE.DESK_M * 3, z: 0, opacity: 0.9, rgb: [0, 1, 0] },
  ].map((s) => ({ ...s, f_dc_0: dc(s.rgb[0]), f_dc_1: dc(s.rgb[1]), f_dc_2: dc(s.rgb[2]) }));
  const t = roomTone(splatPly(splats), c);
  const close = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-5);
  assert.ok(close(t.above, [0.8, 0, 0.2]), `above the desk, weighted by opacity (${t.above})`);
  assert.ok(close(t.desk, [0.5, 0.4, 0.3]), `on the desk (${t.desk})`);
  const w = 0.8 + 0.2 + 0.9 * 3;
  assert.ok(close(t.all, [(0.8 + 0.45) / w, (0.36 + 1.8) / w, (0.2 + 0.27) / w]), `and all of them (${t.all})`);
  assert.equal(roomTone(splatPly([{ x: 9, y: 9, z: 9, opacity: 0.5, f_dc_0: 0, f_dc_1: 0, f_dc_2: 0 }]), c).desk, null, 'an empty band is none');
  console.log('ok  - test 7: the room\'s colours come from its splats');
}

console.log('\nok - Virtual Breadbin room rules: 7 checks');
