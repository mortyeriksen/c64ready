// Spec tests for the Bedroom 1984 room model (public/models/bedroom.glb)
// and its scene: the file carries what the scene reads, and nothing the viewer
// must not pay for.

import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODEL = 'bedroom';
const file = path.join(root, `public/models/${MODEL}.glb`);
// The room is in the repository (unlike the C64 models); skip if it is missing anyway.
if (!fs.existsSync(file)) {
  console.log(`# SKIP public/models/${MODEL}.glb is not present`);
  process.exit(0);
}
const glb = fs.readFileSync(file);

// GLB container: 12-byte header, then a JSON chunk (glTF 2.0 binary spec).
assert.equal(glb.readUInt32LE(0), 0x46546c67, 'the room model is a binary glTF ("glTF" magic)');
assert.equal(glb.readUInt32LE(4), 2, 'the room model is glTF 2.0');
assert.equal(glb.readUInt32LE(8), glb.length, 'the GLB header length matches the file');
assert.equal(glb.readUInt32LE(16), 0x4e4f534a, 'the first GLB chunk is JSON');
const jsonLength = glb.readUInt32LE(12);
const json = JSON.parse(glb.subarray(20, 20 + jsonLength).toString('utf8'));
const bin = glb.subarray(28 + jsonLength, 28 + jsonLength + glb.readUInt32LE(20 + jsonLength));

// The scene goes by tags (node extras), never by node names.
const extras = (key) => json.nodes.filter((n) => n.extras && n.extras[key] !== undefined);
const markers = new Map(extras('marker').map((n) => [n.extras.marker, n]));
for (const marker of ['room-origin', 'lamp', 'lamp-target', 'moon', 'moon-target', 'tv', 'clock', 'lava', 'beam-start', 'beam-end']) {
  assert.ok(markers.has(marker), `the room model has the "${marker}" marker the scene places by`);
}
assert.equal(extras('marker').length, markers.size, 'each marker appears once');
assert.equal(extras('tvScreen').filter((n) => n.mesh !== undefined).length, 1, 'one mesh is tagged as the TV picture');
assert.ok(extras('castShadow').length > 0 && extras('castShadow').every((n) => n.extras.castShadow === false), 'shadow opt-outs are tagged castShadow: false');
assert.ok(extras('receiveShadow').length > 0 && extras('receiveShadow').every((n) => n.extras.receiveShadow === false), 'shadow opt-outs are tagged receiveShadow: false');
const sceneSrc = fs.readFileSync(path.join(root, 'src/virtual/virtual-scene-bedroom.js'), 'utf8');
assert.doesNotMatch(sceneSrc, /getObjectByName|\.name\.startsWith|\.test\(o\.name\)/, 'the scene finds nothing in the room by name');

const used = json.extensionsUsed || [];
assert.ok(!used.includes('KHR_lights_punctual'), 'the room model carries no lights (the scene adds its own)');
assert.ok(!json.cameras, 'the room model carries no cameras');
assert.ok(!used.includes('KHR_materials_transmission'), 'the room model has no transmission (an extra render pass every frame)');
assert.ok(!used.includes('KHR_draco_mesh_compression'), 'the room model needs no Draco decoder (the viewer loads none)');
if (used.includes('EXT_meshopt_compression')) assert.match(sceneSrc, /setMeshoptDecoder\(MeshoptDecoder\)/, 'the scene gives its loader the meshopt decoder the room model needs');
assert.ok(glb.length < 12 * 1024 * 1024, 'the room model stays under 12 MB');

// Baked bounce light: a second UV set on the room's surfaces, and the scale the
// 8-bit lightmap was divided by, stored on the origin marker.
const prims = json.meshes.flatMap((m) => m.primitives);
assert.ok(prims.some((p) => p.attributes.TEXCOORD_1 !== undefined), 'the room model carries lightmap UVs (TEXCOORD_1)');
const scale = markers.get('room-origin').extras.lightmapScale;
assert.ok(Number.isFinite(scale) && scale > 0, 'the origin marker records a positive lightmap scale');
for (const f of [`${MODEL}84_light.webp`, `${MODEL}_small.glb`, `${MODEL}84_light_small.webp`]) {
  assert.ok(fs.existsSync(path.join(root, 'public/models', f)), `public/models/${f} ships beside the room model`);
  assert.ok(sceneSrc.includes(`'${f}'`), `the scene loads public/models/${f}`);
}
assert.ok(sceneSrc.includes(`'${MODEL}.glb'`), `the scene loads public/models/${MODEL}.glb`);
const small = fs.statSync(path.join(root, `public/models/${MODEL}_small.glb`)).size;
assert.ok(small < glb.length, 'the phone room model is smaller than the desktop one');

// Options ▸ Display ▸ 3D MODEL picks the room's files, as it does the C64 model's.
assert.match(sceneSrc, /wantsLargeModels\(\)/, 'the room follows the 3D MODEL setting');
assert.doesNotMatch(sceneSrc, /maxTouchPoints/, 'the room does not pick its files by a touch test of its own');

// Geometry checks work on the decoded triangles in file space, so they hold however
// the export merges meshes.
const THREE = await import('three');
const { MeshoptDecoder } = await import('three/examples/jsm/libs/meshopt_decoder.module.js');
await MeshoptDecoder.ready;
const UNITS_PER_M = 8.0456;   // the file's scale (FILE_UNITS_PER_M in the scene)
assert.match(sceneSrc, /FILE_UNITS_PER_M = 8\.0456\b/, 'the scene reads the file at 8.0456 units per metre');
const parent = {};
json.nodes.forEach((n, i) => (n.children || []).forEach((c) => { parent[c] = i; }));
const local = (n) => (n.matrix ? new THREE.Matrix4().fromArray(n.matrix) : new THREE.Matrix4().compose(
  new THREE.Vector3(...(n.translation || [0, 0, 0])), new THREE.Quaternion(...(n.rotation || [0, 0, 0, 1])), new THREE.Vector3(...(n.scale || [1, 1, 1]))));
const world = (i) => { let m = local(json.nodes[i]); for (let q = parent[i]; q !== undefined; q = parent[q]) m = local(json.nodes[q]).multiply(m); return m; };
const views = new Map();
const viewBytes = (v) => {
  if (!views.has(v)) {
    const bv = json.bufferViews[v], mo = bv.extensions?.EXT_meshopt_compression;
    let bytes;
    if (mo) {
      bytes = new Uint8Array(mo.count * mo.byteStride);
      MeshoptDecoder.decodeGltfBuffer(bytes, mo.count, mo.byteStride, new Uint8Array(bin.buffer, bin.byteOffset + (mo.byteOffset || 0), mo.byteLength), mo.mode, mo.filter || 'NONE');
    } else {
      bytes = new Uint8Array(bin.buffer, bin.byteOffset + (bv.byteOffset || 0), bv.byteLength);
    }
    views.set(v, bytes);
  }
  return views.get(v);
};
const COMPONENT = { 5120: [Int8Array, 127], 5121: [Uint8Array, 255], 5122: [Int16Array, 32767], 5123: [Uint16Array, 65535], 5125: [Uint32Array, 1], 5126: [Float32Array, 1] };
const readAccessor = (i) => {
  const a = json.accessors[i], [Type, max] = COMPONENT[a.componentType];
  const size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
  const bytes = viewBytes(a.bufferView), bv = json.bufferViews[a.bufferView];
  const stride = (bv.extensions?.EXT_meshopt_compression?.byteStride || bv.byteStride || size * Type.BYTES_PER_ELEMENT) / Type.BYTES_PER_ELEMENT;
  const arr = new Type(bytes.buffer, bytes.byteOffset + (a.byteOffset || 0), (a.count - 1) * stride + size);
  return (k, c) => { const v = arr[k * stride + c]; return a.normalized ? Math.max(v / max, -1) : v; };
};
// The transforms a node draws its mesh with: one, or one per GPU instance.
const placements = (i) => {
  const base = world(i), inst = json.nodes[i].extensions?.EXT_mesh_gpu_instancing?.attributes;
  if (!inst) return [base];
  const read = (k) => (inst[k] === undefined ? null : readAccessor(inst[k]));
  const t = read('TRANSLATION'), r = read('ROTATION'), s = read('SCALE');
  const n = json.accessors[inst.TRANSLATION ?? inst.ROTATION ?? inst.SCALE].count;
  return Array.from({ length: n }, (_, k) => base.clone().multiply(new THREE.Matrix4().compose(
    t ? new THREE.Vector3(t(k, 0), t(k, 1), t(k, 2)) : new THREE.Vector3(),
    r ? new THREE.Quaternion(r(k, 0), r(k, 1), r(k, 2), r(k, 3)).normalize() : new THREE.Quaternion(),
    s ? new THREE.Vector3(s(k, 0), s(k, 1), s(k, 2)) : new THREE.Vector3(1, 1, 1))));
};
// Every triangle of a node, in file space.
const triangles = (i) => {
  const out = [];
  for (const m of placements(i)) for (const p of json.meshes[json.nodes[i].mesh].primitives) {
    const pos = readAccessor(p.attributes.POSITION), count = json.accessors[p.attributes.POSITION].count;
    const v = Array.from({ length: count }, (_, k) => new THREE.Vector3(pos(k, 0), pos(k, 1), pos(k, 2)).applyMatrix4(m));
    if (p.indices === undefined) { for (let k = 0; k + 2 < count; k += 3) out.push([v[k], v[k + 1], v[k + 2]]); continue; }
    const idx = readAccessor(p.indices), n = json.accessors[p.indices].count;
    for (let k = 0; k + 2 < n; k += 3) out.push([v[idx(k, 0)], v[idx(k + 1, 0)], v[idx(k + 2, 0)]]);
  }
  return out;
};
const meshNodes = json.nodes.map((n, i) => i).filter((i) => json.nodes[i].mesh !== undefined);
const allTriangles = meshNodes.flatMap((i) => triangles(i));
const origin = new THREE.Vector3(...(markers.get('room-origin').translation || [0, 0, 0]));
assert.ok(markers.get('room-origin').children === undefined && parent[json.nodes.indexOf(markers.get('room-origin'))] === undefined,
  'the room origin is a root node, so its translation is its place in the file');

// The viewer stands the computer on the desk: it puts the room origin (the carpet
// centre) 0.72 m below the computer and 6 cm behind its centre. So the desk top
// must be a level surface 0.72 m above the origin across the computer's footprint
// (about 40 by 20 cm around that centre), and nothing may rise through it there.
{
  const height = (x, z) => {
    let best = null;
    for (const [a, b, c] of allTriangles) {
      const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
      if (n.length() === 0) continue;
      n.normalize();
      if (Math.abs(n.y) < 0.9) continue;   // level surfaces only
      const d = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
      const u = ((b.x - x) * (c.z - z) - (c.x - x) * (b.z - z)) / d, w = ((c.x - x) * (a.z - z) - (a.x - x) * (c.z - z)) / d;
      if (u < 0 || w < 0 || u + w > 1) continue;
      const y = u * a.y + w * b.y + (1 - u - w) * c.y;
      const above = (y - origin.y) / UNITS_PER_M;
      if (above > 0.3 && above < 1.2 && n.y > 0 && (best === null || y > best)) best = y;
    }
    return best === null ? null : (best - origin.y) / UNITS_PER_M;
  };
  const cz = origin.z + 0.06 * UNITS_PER_M;
  for (const [dx, dz] of [[0, 0], [-0.2, -0.1], [0.2, -0.1], [-0.2, 0.1], [0.2, 0.1]]) {
    const h = height(origin.x + dx * UNITS_PER_M, cz + dz * UNITS_PER_M);
    assert.ok(h !== null && Math.abs(h - 0.72) <= 0.01,
      `the desk top is 0.72 m above the room origin under the computer (at ${dx * 100} cm, ${dz * 100} cm from its centre: ${h === null ? 'no surface' : `${h.toFixed(3)} m`})`);
  }
}

// Flat things hung on a wall need real depth between them and it: the depth
// buffer cannot tell a few millimetres apart at room distances (worst after the
// fullscreen framer pulls the near plane in), and the two flicker through each
// other. The world map keeps about 9 mm (0.07 file units at 8.0456 per metre)
// from any surface behind it at least as large as the map.
{
  const mapNode = json.nodes.findIndex((n) => n.name === 'World Map');
  assert.ok(mapNode >= 0 && json.nodes[mapNode].mesh !== undefined, 'the room model has the world map');
  const mapTris = triangles(mapNode);
  const map = new THREE.Box3(); for (const t of mapTris) for (const v of t) map.expandByPoint(v);
  const size = map.getSize(new THREE.Vector3());
  const axis = ['x', 'y', 'z'].reduce((m, k) => (size[k] < size[m] ? k : m), 'x');   // the map's thin axis
  const others = ['x', 'y', 'z'].filter((k) => k !== axis);
  const mapArea = size[others[0]] * size[others[1]];
  let gap = Infinity;
  for (const t of allTriangles) {
    const box = new THREE.Box3().setFromPoints(t), bs = box.getSize(new THREE.Vector3());
    if (bs[axis] > 1e-3) continue;                                                     // parallel to the map
    if (bs[others[0]] * bs[others[1]] / 2 < mapArea / 2) continue;                     // a large surface (a wall), not a pin or a label
    if (!others.every((k) => box.min[k] < map.max[k] && box.max[k] > map.min[k])) continue;   // behind the map's face
    const plane = box.min[axis];
    if (plane >= map.min[axis] - 1e-4 && plane <= map.max[axis] + 1e-4) continue;    // the map's own faces
    gap = Math.min(gap, Math.min(Math.abs(plane - map.min[axis]), Math.abs(plane - map.max[axis])));
  }
  assert.ok(Number.isFinite(gap), 'a wall stands behind the world map');
  assert.ok(gap >= 0.07, `the world map hangs at least 0.07 units (about 9 mm) off its wall, not ${gap.toFixed(3)}`);
}

const viewer = fs.readFileSync(path.join(root, 'src/virtual/virtual-breadbin.js'), 'utf8');
assert.match(viewer, /import \{ scene as sceneBedroom \} from '\.\/virtual-scene-bedroom\.js'/, 'the viewer takes its Bedroom 1984 from virtual-scene-bedroom.js');
assert.match(viewer, /const SCENES = \[sceneBedroom, /, 'Bedroom 1984 is the default scene');
assert.match(sceneSrc, /name: 'Bedroom 1984'/, 'the scene is named Bedroom 1984');
// The grade's grain changes every frame. Ahead of SMAA it would shift SMAA's edge
// detection frame to frame, so the paper edges of the posters flicker on a still camera.
const order = ['new OutputPass()', 'new SMAAPass()', 'new ShaderPass(GradeShader)'].map((p) => viewer.indexOf(p));
assert.ok(order.every((i, k) => i > 0 && (k === 0 || i > order[k - 1])), 'SMAA runs before the grain-adding grade pass, after OutputPass');

console.log('ok  - Bedroom 1984: tagged markers and shadow opt-outs, no name lookups, desk at 0.72 m under the computer, lightmap UVs and scale, small version, no lights/cameras/transmission, follows 3D MODEL, single bedroom, grain after SMAA');

const { scene, bedroomCameraLimits } = await import('../src/virtual/virtual-scene-bedroom.js');
const { default: sharp } = await import('sharp');
for (const suffix of ['', '_small']) {
  const light = fs.readFileSync(path.join(root, 'public/models', `bedroom84_light${suffix}.webp`));
  const { width, height } = await sharp(light).metadata();
  const edge = suffix ? 1024 : 2048;
  assert.deepEqual([width, height], [edge, edge], 'cloth lighting fits the existing room texture budget');
  const print = await sharp(path.join(root, 'public/models', `bedroom84_print${suffix}.webp`)).metadata();
  assert.deepEqual([print.width, print.height], [edge / 2, edge / 2], 'the desk print atlas follows the model size');
  const desk = { isMeshPhysicalMaterial: true, map: {}, roughnessMap: {} };
  scene.finishMaterial(desk, { userData: {} }, null, !suffix);
  assert.equal(desk.bumpMap, suffix ? undefined : desk.map, 'only the large desk samples wood grain for relief');
}
const print = { map: {}, color: {}, roughness: 0.38 };
const artwork = { ...print };
scene.finishMaterial(print, { userData: {} });
assert.deepEqual(print, artwork, 'the original poster keeps its paper finish, colour and texture');
const fabric = { sheen: 1, sheenRoughness: 0.5 };
scene.finishMaterial(fabric, { userData: {} });
assert.ok(fabric.sheen < 1 && fabric.sheenRoughness > 0.5, 'fabric has a softer highlight');
console.log('ok  - Bedroom 1984 preserves the furnishings and changes surface finishes');

const { ModelViewer } = await import('../src/virtual/virtual-breadbin.js');
{
  const anchor = new THREE.Vector3(-.16, -5.78, -.97);
  const cameraLimits = bedroomCameraLimits(anchor, UNITS_PER_M);
  const cameraBounds = cameraLimits.bounds;
  const position = new THREE.Vector3(), target = new THREE.Vector3(0, 2, 0);
  const roomView = Object.assign(Object.create(ModelViewer.prototype), {
    camera: { position }, controls: { target, minDistance: 1.5 },
    _sceneGroup: { userData: { cameraLimits } },
  });
  const close = position.set(6, 5, 9).clone();
  roomView._constrainCamera();
  assert.ok(position.equals(close), 'an interior camera is unchanged');
  for (const delta of [[50,0,0], [-50,0,0], [0,50,0], [0,-50,0], [0,0,50], [0,0,-50], [37,19,-26]]) {
    const ray = new THREE.Vector3(...delta);
    position.copy(target).add(ray);
    roomView._constrainCamera();
    assert.ok(cameraBounds.containsPoint(position), 'a distant orbit stops inside all six faces of the bedroom');
    assert.ok(position.clone().sub(target).normalize().distanceTo(ray.normalize()) < 1e-10, 'a wall limits distance without changing direction');
    assert.ok(target.equals(new THREE.Vector3(0, 2, 0)), 'the orbit target stays on the monitor');
    assert.ok(!cameraBounds.containsPoint(position.clone().addScaledVector(ray, .01)), 'a diagonal orbit uses the available room');
  }
  position.set(-12, 4, 38);
  roomView._constrainCamera();
  assert.ok(position.z < 15.4, 'the camera stops before the wardrobe doors');
  assert.ok(position.z > 14, 'the near side of the wardrobe remains accessible');
  target.set(60, 70, 80);
  position.set(60, 70, 100);
  roomView._constrainCamera();
  assert.ok(cameraBounds.containsPoint(position), 'a pan past the wall keeps the camera inside');
  assert.ok(target.distanceTo(position) >= 1.5, 'the camera does not collapse into the panned orbit centre');
  roomView._sceneGroup = new THREE.Group();
  position.set(0, 0, 39);
  roomView._constrainCamera();
  assert.equal(position.z, 39, 'the room limits do not follow the player outdoors');
}
const filter = { value: 0 };
const button = { dataset: {}, setAttribute() {} };
const mv = Object.assign(Object.create(ModelViewer.prototype), {
  _gradePass: { uniforms: { uVhs: filter, uRental: { value: false } } },
  _tape: { name: 'Friday Night', percent: 70 }, _vhsBtn: button,
});
for (const i of [0, 1, 2, 3, 4, 5, 0]) {
  mv._sceneIndex = i;
  mv._syncVhs();
  assert.equal(button.hidden, i !== 0, 'only Bedroom 1984 offers the VHS button');
  assert.equal(filter.value, i === 0 ? 0.7 : 0, 'only Bedroom 1984 receives the selected tape mix');
}
mv._gradePass = null;
mv._syncVhs();
assert.ok(button.hidden, 'plain rendering hides the unavailable filter');
console.log('ok  - VHS is local to Bedroom 1984');

const { fitBedroomFinishes, updateClock, animateBedroom } = await import('../src/virtual/virtual-bedroom-details.js');
{
  const clock = { date: new Date(1984, 11, 31, 23, 59), ctx: { fillRect() {} }, texture: new THREE.Texture(), minute: -1 };
  updateClock(clock);
  assert.equal(clock.minute, 1439, 'the clock reads the viewer’s local hour and minute');
  const version = clock.texture.version;
  updateClock(clock);
  assert.equal(clock.texture.version, version, 'a steady minute reuses the current clock texture');
  clock.date.setMinutes(60);
  updateClock(clock);
  assert.equal(clock.minute, 0, 'midnight rolls over to 00:00');
  assert.ok(clock.texture.version > version, 'the new minute reaches the display');
  const motion = { time: { value: 0 }, dust: {} };
  animateBedroom(motion, 12, true);
  animateBedroom(motion, 14, false);
  assert.equal(motion.dust.visible, false, 'the quality guard hides dust');
  assert.equal(motion.time.value, 12, 'the quality guard holds room motion still');
}
{
  const model = new THREE.Group(), room = new THREE.Group(), owner = new THREE.Scene();
  const plastic = new THREE.MeshStandardMaterial({ name: 'computer_main_body' });
  const glass = new THREE.MeshBasicMaterial();
  const body = new THREE.Mesh(new THREE.BoxGeometry(), plastic);
  model.add(body);
  owner.add(model, room);
  const original = plastic.onBeforeCompile, originalGlass = glass.onBeforeCompile;
  fitBedroomFinishes(room, model, [glass]);
  const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' };
  glass.onBeforeCompile(shader);
  assert.equal(shader.uniforms.inBedroom.value, true, 'glass reflections are active in the room');
  owner.remove(room);
  assert.equal(shader.uniforms.inBedroom.value, false, 'AR detaches the room and suppresses the reflections');
  room.userData.disposeScene();
  assert.equal(plastic.onBeforeCompile, original, 'leaving the room restores the original case finish');
  assert.equal(glass.onBeforeCompile, originalGlass, 'leaving the room restores the original monitor finish');
  assert.equal(body.material, plastic, 'the computer retains its original material');
}
console.log('ok  - local clock, reduced room motion and reversible machine finishes');

{
  const { meterBedroom } = await import('../src/virtual/virtual-bedroom-details.js');
  const camera = new THREE.PerspectiveCamera(45, 1, .1, 100);
  camera.updateMatrixWorld();
  const lamp = new THREE.SpotLight(0xffffff, 1, 40);
  lamp.position.set(0, 0, -4);
  const monitor = new THREE.RectAreaLight(0xffffff, 4, 2, 2);
  monitor.position.set(0, 0, -5);
  const state = { gain: { value: 1 }, time: 0, camera, projected: new THREE.Vector3() };
  meterBedroom(state, .1, lamp, monitor, true);
  assert.ok(state.gain.value > .94 && state.gain.value < 1, 'exposure eases down when the lens faces the emitters');
  camera.rotation.y = Math.PI;
  camera.updateMatrixWorld();
  meterBedroom(state, .2, lamp, monitor, true);
  assert.ok(state.gain.value > 1, 'the meter ignores emitters behind the camera');
  meterBedroom(state, .3, lamp, monitor, false);
  assert.equal(state.gain.value, 0, 'reduced quality bypasses the lens treatment');
}

{
  const { highwayFrame } = await import('../src/virtual/virtual-bedroom-tv.js');
  const positions = [], marks = [];
  const ctx = {
    drawImage(source, x) { positions.push(x); },
    fillRect(x, y) { if (x < 40) marks.push(y); },
  };
  const glow = { width: 42, height: 24 };
  highwayFrame(ctx, glow, 0);
  highwayFrame(ctx, glow, .2);
  assert.notEqual(positions[0], positions[1], 'the red light moves across the grille');
  assert.ok(new Set(marks).size > 3, 'road markings advance with the tracking shot');
  assert.equal(ctx.globalAlpha, 1, 'a scanner trail does not dim the next frame');
}
console.log('ok  - Bedroom 1984 camera metering and animated highway');
