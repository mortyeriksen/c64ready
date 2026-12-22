import assert from 'node:assert/strict';
import sharp from 'sharp';
import fs from 'node:fs';
import * as THREE from 'three';
import { torii } from '../src/virtual/virtual-ik-torii.js';
import { lightCase } from '../src/virtual/virtual-ik-materials.js';
import { scene } from '../src/virtual/virtual-scene-ikplus.js';

// The sprites use one texture without reading pixels back from the GPU.
const asset = sharp(fs.readFileSync(new URL('../public/models/ik_sparring.webp', import.meta.url)));
const atlasSize = await asset.metadata();
const pixels = await asset.raw().toBuffer();
assert.equal(atlasSize.width, 14 * 160);
assert.equal(atlasSize.height, 10 * 80);
assert.ok(atlasSize.hasAlpha, 'the court shows through the transparent parts of the sheet');
const noop = () => {};
const context = {
  drawImage: noop, getImageData: () => ({ data: pixels }),
  beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop, fill: noop,
  fillRect: noop, ellipse: noop, putImageData: noop,
  createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
};
globalThis.document = { createElement: () => ({ getContext: () => context }) };
let pref = 'small', closed = 0;
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => pref } });
const requested = [];
globalThis.fetch = async path => {
  requested.push(path);
  return new Response(fs.readFileSync(new URL('../public' + path, import.meta.url)));
};
globalThis.createImageBitmap = async () => ({ width: atlasSize.width, height: atlasSize.height, close() { closed++; } });

const box = new THREE.Box3(new THREE.Vector3(-5.5, 0, -6.2), new THREE.Vector3(5.2, 3.8, 4.3));
const sphere = box.getBoundingSphere(new THREE.Sphere());
const camera = new THREE.PerspectiveCamera(45, 1.6);
camera.position.set(6, 6, 8);
camera.lookAt(sphere.center);
const view = camera.matrixWorld.clone();
const screen = { width: 3, height: 2, center: sphere.center, normal: new THREE.Vector3(0, 0, 1) };
async function build(size, lowPower, detach = false, eye = camera) {
  pref = size;
  const parent = new THREE.Group(), g = new THREE.Group();
  parent.add(g);
  await scene.preload();
  const liveGlass = { userData: { sunset: { value: 0 } } };
  const ready = scene.build(g, { liveGlass, sphere, box, lowPower, camera: eye, screen });
  if (detach) parent.remove(g);
  await ready;
  return g;
}

// The reference gate is centred at 322 with the pillar axes 127 pixels apart.
for (const detailed of [false, true]) {
  const mat = new THREE.MeshStandardMaterial(), post = new THREE.MeshStandardMaterial();
  const gate = torii(new THREE.Group(), mat, post, mat, mat, detailed);
  const pillars = gate.children.filter(o => o.material === post && o.geometry.parameters.height > 100);
  assert.deepEqual(pillars.map(o => o.position.x), [-63.5, 63.5], 'the pillars frame the central reflection');
  assert.ok(pillars.every(o => o.geometry.type === 'CylinderGeometry'), 'the gate has round pillars');
}
{
  const material = new THREE.MeshStandardMaterial();
  material.name = 'computer_main_body';
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material);
  const before = material.onBeforeCompile, key = material.customProgramCacheKey;
  const release = lightCase(mesh, box, {value:new THREE.Vector4()});
  assert.notEqual(material.onBeforeCompile, before, 'the computer receives reflected light from the bay');
  release();
  assert.equal(material.onBeforeCompile, before, 'switching scenes removes the reflected light');
  assert.equal(material.customProgramCacheKey, key, 'switching scenes restores the case shader cache key');
}

camera.updateMatrixWorld();
view.copy(camera.matrixWorld);
const small = await build('small', true);
assert.deepEqual(requested.sort(), [
    '/models/ik_bay_small.webp', '/models/ik_contact.webp', '/models/ik_sparring.webp', '/models/ik_stone_small.webp', '/models/ik_surfaces.webp',
  ], 'Small loads the 2K bay, paving, shadows and fighters');
const large = await build('large', false);
assert.deepEqual(requested.slice(5).sort(), ['/models/ik_bay.webp', '/models/ik_relief.webp', '/models/ik_stone.webp'], 'Large adds relief and shares the prop textures, contact map and sparring atlas');
const rear = new THREE.PerspectiveCamera(45, .5);
rear.position.set(-8, 4, -11);
rear.lookAt(sphere.center);
const mobile = await build('large', true, false, rear);
for (const g of [small, large, mobile]) {
  g.updateMatrixWorld();
  const stage = g.userData.ikWater.parent;
  assert.ok(new THREE.Vector3(0, 0, -1).transformDirection(stage.matrixWorld).equals(new THREE.Vector3(0, 0, -1)),
    'the keyboard faces straight towards the water');
  assert.ok(g.userData.kumite.pair.matrixWorld.equals(small.userData.kumite.pair.matrixWorld),
    'orbit and viewport changes leave the sparring platform on the same spot');
}

// The first row is at the top of the bitmap. The negative UV height
// lets a non-flipped ImageBitmap draw upright, including on the last row.
{
  const { bay, kumite } = small.userData;
  const { atlas, pair } = kumite;
  assert.equal(pair.material.map, atlas, 'the fighters use the sheet directly');
  const { back, card } = kumite;
  assert.equal(back.material.map, atlas, 'the reverse uses the same print');
  assert.equal(back.material.side, THREE.BackSide, 'the reverse faces away from the front');
  assert.equal(-back.position.z, 2 * pair.geometry.parameters.width / 160, 'the card is two pixels thick');
  assert.equal(card.rim.scale.z, -back.position.z, 'cut edges meet both faces');
  assert.equal(atlas.magFilter, THREE.NearestFilter, 'zoom preserves hard pixel edges');
  assert.ok(pair.material.alphaTest > 0, 'transparent texels leave the bay visible');
  assert.equal(atlas.flipY, false);
  assert.deepEqual(atlas.repeat.toArray(), [1 / 14, -1 / 10]);
  const { shadow } = kumite;
  const { position, uv } = shadow.geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    if (uv.getY(i) !== 0) continue;
    const foot = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(shadow.matrix);
    assert.ok(Math.abs(foot.z) < 1e-6, 'the shadow starts at the feet on the platform');
  }
  const version = atlas.version;
  const visited = new Set();
  let dust = false, impact = false;
  for (let tick = 0; tick < 384; tick++) {
    const oldCell = kumite.frame, oldVersion = card.rim.geometry.attributes.edge.version;
    scene.animate(small, bay.start + (tick + .5) / 16, false, null);
    const frame = kumite.frame;
    if (frame === oldCell) assert.equal(card.rim.geometry.attributes.edge.version, oldVersion, 'a held stance reuses the uploaded edge');
    visited.add(frame);
    if (kumite.impact.visible) {
      if (kumite.impact.position.y < .1) dust = true;
      else impact = true;
    }
    if (tick >= 192 && tick%64 === 0) assert.equal(frame, 0, 'shuffled exchanges start in guard');
    const start = (frame % 14) * 160 + Math.floor(frame / 14) * atlasSize.width * 80;
    const solid = (x, y) => x >= 0 && y >= 0 && x < 160 && y < 80 && pixels[(start + y * atlasSize.width + x) * 4 + 3] >= 128;
    const ground = pixels.subarray((start + 78 * atlasSize.width) * 4, (start + 78 * atlasSize.width + 160) * 4);
    assert.ok(ground.some((v, i) => i % 4 !== 3 && v > 0), 'a fighter touches the deck without an upright black reflection');
    const outline = new Set();
    for (let y = 0; y <= 80; y++) for (let x = 0; x <= 160; x++) {
      if (solid(x, y) !== solid(x - 1, y)) outline.add(x + ',' + y + ',v');
      if (solid(x, y) !== solid(x, y - 1)) outline.add(x + ',' + y + ',h');
    }
    assert.ok(outline.size > 0, 'the animation never selects an empty cell');
    const { edge } = card.rim.geometry.attributes;
    for (let i = 0; i < card.rim.geometry.instanceCount; i++) {
      const a = edge.getX(i), b = edge.getY(i), c = edge.getZ(i), d = edge.getW(i);
      assert.ok(outline.delete(Math.min(a, c) + ',' + Math.min(b, d) + (a === c ? ',v' : ',h')), 'only silhouette boundaries have thickness');
    }
    assert.equal(outline.size, 0, 'all cut edges are closed, including gaps between limbs');
    assert.equal(atlas.offset.x, (frame % 14) / 14, 'each pose uses its column');
    assert.equal(atlas.offset.y, (Math.floor(frame / 14) + 1) / 10, 'each pose uses its row');
  }
  assert.ok(impact && dust, 'the bout includes strike and landing effects');
  const previous = kumite.order;
  scene.animate(small, bay.start + 24.01, false, null);
  assert.notEqual(kumite.order, previous, 'consecutive shuffled rounds vary the order of their exchanges');
  assert.equal(visited.size, 140, 'the opening and shuffled exchanges play all 140 compositions');
  assert.equal(atlas.version, version, 'animating the sheet needs no texture uploads');
}
const foliage = g => g.userData.ikTree.getObjectByProperty('isInstancedMesh', true).count;
assert.ok(foliage(large) > foliage(small), 'Large fills out the maple canopy');
assert.equal(foliage(mobile), foliage(small), 'forcing Large on mobile retains the light canopy');
assert.equal(mobile.userData.reflection.hz, 15, 'forcing Large on mobile retains the lighter mirror');
for (const g of [small, large, mobile]) {
  const { ikWater, crtGlow, mapleLight } = g.userData;
  assert.equal(!!mapleLight, g === large, 'volumetric sunlight is reserved for detailed scenes');
  if (mapleLight) {
    scene.applyQuality(g,{extras:false,bloom:false});
    assert.equal(mapleLight.visible,false,'the quality guard can turn off the maple volume');
  }
  const frame = { active: true, luminance: .5, r: .2, g: .4, b: .8 };
  const { bay, kumite } = g.userData;
  const leaves = [];
  g.traverse(o => { if (o.geometry?.attributes.fall) leaves.push(o); });
  assert.equal(leaves.length, 1, 'drifting, falling and grounded leaves share one batch');
  const batch = leaves[0], fall = batch.geometry.attributes.fall;
  const version = batch.instanceMatrix.version;
  const types = new Set();
  for (let i = 0; i < batch.count; i++) types.add(Math.sign(fall.getX(i)));
  assert.deepEqual(types, new Set([-1, 0, 1]), 'the batch contains all three leaf motions');
  const show = seconds => scene.animate(g, bay.start + seconds, true, frame);
  show(0);
  assert.equal(ikWater.material.uniforms.uBoat.value, bay.boat.position, 'the wake follows the boat without a second position update');
  assert.equal(ikWater.material.uniforms.uDusk, bay.dusk, 'the koi and shore use the reduced-motion clock');
  assert.equal(ikWater.material.uniforms.uBed.value, bay.lamp.map, 'the pebble bed and lamp paper share a texture');
  assert.equal(!!ikWater.material.defines.DETAILED_SHORE, g === large, 'the detailed bed is limited to Large on capable hardware');
  assert.ok(bay.sunset.value > 0, 'the live glass catches warm light by day');
  const warm = bay.sun.intensity, lantern = bay.lamp.emissiveIntensity;
  const position = bay.boat.position.clone();
  assert.ok(kumite.pair.visible, 'the fighters become visible after their atlas is ready');
  assert.equal(kumite.pair.geometry.type, 'PlaneGeometry', 'both fighters use one flat plane');
  assert.equal(kumite.shadow.material.map, kumite.atlas, 'both poses and their shadows share a single atlas');
  show(1.1);
  assert.ok(kumite.impact.visible, 'a guarded kick shows a short contact effect');
  kumite.show(false);
  assert.ok(!kumite.impact.visible, 'Fighters off removes contact effects immediately');
  const stopped = kumite.frame;
  assert.equal(kumite.pair.visible, false, 'Fighters off hides both opponents');
  assert.equal(kumite.shadow.visible, false, 'Fighters off hides the contact shadow');
  show(2.5);
  assert.equal(kumite.frame, stopped, 'hidden fighters skip pose uploads');
  kumite.show(true);
  assert.ok(kumite.shadow.visible && kumite.pair.visible, 'Fighters on restores both meshes');
  show(3.45);
  assert.notEqual(kumite.frame, 0, 'the sparring partners leave their starting pose');
  assert.ok(!position.equals(bay.boat.position), 'the boat drifts with the waves');
  show(12.01);
  assert.equal(kumite.frame, 0, 'the twelve-second fight returns to guard');
  show(150);
  assert.ok(bay.sun.intensity < warm, 'the sun is weaker at sunset');
  show(300);
  assert.equal(bay.sunset.value, 0, 'sunset glare fades at blue hour');
  assert.ok(bay.flies.visible, 'fireflies appear at blue hour');
  assert.ok(bay.lamp.emissiveIntensity > lantern, 'the lanterns brighten after sunset');
  show(600);
  assert.equal(batch.instanceMatrix.version, version, 'leaf movement needs no new instance upload');
  assert.equal(bay.sun.intensity, warm, 'the full ten-minute loop returns to golden hour');
  assert.equal(bay.flies.visible, false, 'the fireflies disappear by daylight');
  assert.ok(crtGlow.intensity > 0, 'the live screen illuminates the keyboard');
  assert.ok(ikWater.material.uniforms.time.value > 0, 'the waves move independently of mirror refreshes');
  let terrace;
  g.traverse(o => {
    if (o.material?.aoMap) terrace = o;
    o.userData.disposeScene?.();
  });
  assert.equal(bay.sunset.value, 0, 'switching scenes clears the CRT reflection');
  assert.equal(!!terrace.material.normalMap, g === large, 'only the detailed terrace decodes surface relief');
  if (g === large) assert.ok(terrace.material.normalMap.repeat.equals(terrace.material.map.repeat), 'paving relief follows the slab UVs');
  assert.ok(terrace.geometry.attributes.uv1, 'the hardware shadow has coordinates independent of the paving');
  assert.equal(terrace.material.aoMap.channel, 1, 'the contact map uses the hardware UVs');
}
camera.updateMatrixWorld();
assert.ok(camera.matrixWorld.equals(view), 'building a bay leaves the shared camera in place');
assert.equal(closed, 5 + 6 + 5, 'each visit releases shared materials and the detailed visit releases relief');
await build('small', true, true);
assert.equal(closed, 16 + 5, 'switching during decode releases all late bitmaps');

await build('large', false, true);
assert.equal(closed, 21 + 6, 'switching during detailed decode also releases the packed normal map');

globalThis.matchMedia = query => ({ matches: query.includes('prefers-reduced-motion') });
const still = await build('small', true);
const { bay, kumite } = still.userData;
scene.animate(still, bay.start + 300.5, false, null);
assert.equal(kumite.frame, 0, 'reduced motion keeps the sparring partners in their guard pose');
assert.equal(bay.dusk.value.x, 1, 'reduced motion holds golden hour');
assert.equal(bay.flies.visible, false, 'reduced motion omits fireflies');
still.traverse(o => o.userData.disposeScene?.());
console.log('ok  - IK+ Sunset framing, mobile quality, CRT spill and cleanup');
