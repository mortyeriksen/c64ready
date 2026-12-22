// A Virtual Breadbin scene's preload() (src/virtual/virtual-scene-*.js) fetches the
// scene's files and decodes nothing. The viewer waits for it before it swaps
// scenes, with the machine still running, so that the files are in when the
// swap pauses it. Decoding a GLB holds the main thread, which starves the
// sound: it belongs inside that pause, in build().
//
//   1. preload() fetches the scene's model file and parses no GLB.
//   2. build() then parses it, from the bytes already fetched.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const root = fileURLToPath(new URL('../', import.meta.url));
// The page's files, served from public/. three's loaders ask through a
// Request, which outside a page needs a whole URL: a made-up origin stands in.
const ORIGIN = 'http://vibes.test';
const PageRequest = globalThis.Request;
globalThis.Request = class extends PageRequest { constructor(url, init) { super(new URL(url, ORIGIN), init); } };
globalThis.ProgressEvent ??= class extends Event { constructor(type, init) { super(type); Object.assign(this, init); } };
const fetches = [];
globalThis.fetch = async (url) => {
  const name = new URL(String(url?.url ?? url), ORIGIN).pathname;
  fetches.push(name);
  const file = path.join(root, 'public', name);
  return fs.existsSync(file) ? new Response(fs.readFileSync(file)) : new Response('', { status: 404 });
};
let parses = 0;
const parse = GLTFLoader.prototype.parse;
GLTFLoader.prototype.parse = function (...args) { parses++; return parse.apply(this, args); };
const quiet = console.warn;
console.warn = () => {};   // a scene says so when a file it can do without is missing

const scenes = [
  ['Synthwave', '../src/virtual/virtual-scene-synthwave.js', 'synthwave_small.glb'],
  ['IK+ Sunset', '../src/virtual/virtual-scene-ikplus.js', 'ik_bay_small.webp'],
  ['Starry Plain', '../src/virtual/virtual-scene-starry.js', 'starry_small.glb'],
  ['Bedroom 1984', '../src/virtual/virtual-scene-bedroom.js', 'bedroom_small.glb'],
  ['Maniac Mansion', '../src/virtual/virtual-scene-mansion.js', 'mansion_night_small.webp'],
  ['Wizball Pipeworks', '../src/virtual/virtual-scene-wizball.js', 'wizball_sky_small.webp'],
  ['Foggy Spotlight', '../src/virtual/virtual-scene-spotlight-real.js', 'spotlight_real_small.glb'],
];
let testNo = 0;
for (const [name, file, asset] of scenes) {
  const { scene } = await import(file);
  assert.equal(scene.name, name);
  fetches.length = 0; parses = 0;
  await scene.preload();
  assert.ok(fetches.some((u) => u.endsWith(asset)), `${name}: preload fetches ${asset} (${fetches.join(', ')})`);
  assert.equal(parses, 0, `${name}: preload parses no GLB`);
  if (name === 'Starry Plain') {
    assert.deepEqual(fetches.slice().sort(), ['/models/starry_ground_small.webp', '/models/starry_sky_small.webp', '/models/starry_small.glb'],
      'Small preloads only the light terrain, sky and contact texture');
  }
  if (name === 'IK+ Sunset') {
    assert.deepEqual(fetches.slice().sort(), [
    '/models/ik_bay_small.webp', '/models/ik_contact.webp', '/models/ik_sparring.webp', '/models/ik_stone_small.webp', '/models/ik_surfaces.webp',
  ],
      'Small preloads the light bay and paving plus the shared surface texture, shadows and fighters');
  }
  if (name === 'Synthwave') {
    assert.deepEqual(fetches.slice().sort(), ['/models/synthwave_road_small.webp', '/models/synthwave_sky_small.webp', '/models/synthwave_small.glb'],
      'Small preloads only the mobile road, gates and skyline');
  }
  if (name === 'Foggy Spotlight') {
    assert.deepEqual(fetches.slice().sort(), ['/models/spotlight_real_env_small.hdr', '/models/spotlight_real_small.glb'],
      'Small preloads only the mobile fixture, floor and reflection map');
  }
  if (name === 'Bedroom 1984') {
    const textures = ['light', 'desk', 'print', 'cinema', 'kraftwerk', 'denim'];
    assert.deepEqual(fetches.slice().sort(), ['/models/bedroom_small.glb',
      ...textures.map(t => '/models/bedroom84_' + t + '_small.webp')].sort(),
    'the small bedroom preloads just its own model and textures');
  }
  const fetched = fetches.length;
  await scene.preload();
  assert.equal(fetches.length, fetched, `${name}: a second preload fetches nothing again`);
  console.log(`ok  - test ${++testNo}: ${name} preloads its files without decoding them`);
}

// build() decodes what preload() fetched. Synthwave builds without a page.
{
  const { scene } = await import('../src/virtual/virtual-scene-synthwave.js');
  const g = new THREE.Group(), parent = new THREE.Group(); parent.add(g);
  fetches.length = 0; parses = 0;
  await scene.build(g, { sphere: new THREE.Sphere(new THREE.Vector3(0, 2, -1), 7.7), box: new THREE.Box3(new THREE.Vector3(-5.5, 0, -6.2), new THREE.Vector3(5.2, 3.8, 4.3)), screen: null, lowPower: true });
  assert.equal(parses, 1, 'build parses the GLB');
  assert.deepEqual(fetches, [], 'building the highway reuses all preloaded files');
  console.log(`ok  - test ${++testNo}: build decodes the preloaded file`);
}

console.warn = quiet;
// The loader can deliver a callback after the viewer has closed and a new
// scene is waiting on the very same GLB. Hold each callback independently.
{
  const { ModelViewer } = await import('../src/virtual/virtual-breadbin.js');
  const load = GLTFLoader.prototype.load;
  const requests = [];
  GLTFLoader.prototype.load = (url, success, progress, error) => requests.push({ success, progress, error });
  try {
    const viewer = Object.assign(Object.create(ModelViewer.prototype), {
      scene: new THREE.Scene(), _sceneIndex: 2, _busy: true,
      _setLoading(text) { this.label = text; },
      _exitBusy() { this._busy = false; },
    });
    viewer._loadModel();
    viewer.scene = new THREE.Scene();
    viewer._loading = false;
    viewer._loadModel();
    requests[1].progress({ lengthComputable: true, loaded: 3, total: 4 });
    const label = viewer.label;
    requests[0].progress({ lengthComputable: true, loaded: 1, total: 4 });
    assert.equal(viewer.label, label, 'progress belongs to the current open');
    requests[0].error(new Error('late load failure'));
    assert.equal(viewer._busy, true, 'a stale failure cannot resume the machine');
    assert.equal(viewer._loading, true, 'a stale failure cannot clear the new load');
    const late = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    let disposed = false;
    late.geometry.addEventListener('dispose', () => { disposed = true; });
    await requests[0].success({ scene: late });
    assert.equal(viewer.scene.children.length, 0, 'a stale model cannot attach to the reopened scene');
    assert.ok(disposed, 'the discarded model releases its geometry');
    assert.equal(viewer._loading, true, 'discarding a stale result leaves the new load pending');
    console.log(`ok  - test ${++testNo}: only the current open owns the model load`);
  } finally {
    GLTFLoader.prototype.load = load;
  }
}
console.log(`\nok - Virtual Breadbin scene preload: ${testNo} checks`);
