// Electric Highway uses a stationary rig around the C64, with the motion
// confined to the light, sky and road shaders and opposing rim lights.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { scene } from '../src/virtual/virtual-scene-synthwave.js';
import { ModelViewer } from '../src/virtual/virtual-breadbin.js';

const folder = new URL('../public/models/', import.meta.url);
const prefs = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: key => prefs.get(key) ?? null,
  setItem: (key, value) => prefs.set(key, String(value)),
} });
const requests = [];
globalThis.fetch = async url => {
  const name = url.split('/').pop();
  requests.push(name);
  return new Response(fs.readFileSync(new URL(name, folder)));
};
let closed = 0;
globalThis.createImageBitmap = async blob => {
  assert.equal(Buffer.from(await blob.arrayBuffer()).toString('ascii', 8, 12), 'WEBP', 'the skyline is a WebP');
  return { close() { closed++; } };
};
const box = new THREE.Box3(new THREE.Vector3(-5.5, 0, -6.2), new THREE.Vector3(5.2, 3.8, 4.3));
const sphere = box.getBoundingSphere(new THREE.Sphere());
async function build(size, lowPower, detached = false) {
  prefs.set('c64emu.vibesModel', size);
  requests.length = 0;
  await scene.preload();
  const group = new THREE.Group(), parent = new THREE.Group();
  parent.add(group);
  const ready = scene.build(group, { sphere, box, screen: null, lowPower });
  if (detached) parent.remove(group);
  await ready;
  group.updateMatrixWorld();
  return group;
}

assert.equal(scene.name, 'Synthwave', 'saved Synthwave selections resolve to Electric Highway');
assert.ok(scene.bloom.threshold >= 1, 'the live screen stays below the glow threshold');
assert.equal(scene.tone, 'neutral', 'the stage uses neutral tone mapping');
globalThis.window = { screen: { width: 390, height: 844 } };
const small = await build('auto', true);
assert.deepEqual(requests.sort(), ['synthwave_road_small.webp', 'synthwave_sky_small.webp', 'synthwave_small.glb'], 'Auto on a small display fetches only the light assets');
const large = await build('large', false);
assert.deepEqual(requests.sort(), ['synthwave.glb', 'synthwave_road.webp', 'synthwave_sky.webp'], 'Large fetches the full road, gates and skyline together');
const triangles = g => g.getObjectByName('Highway').geometry.index.count / 3;
assert.ok(triangles(small) < triangles(large), 'the small highway has simpler geometry');
const bytes = name => fs.statSync(new URL(name, folder)).size;
assert.ok(bytes('synthwave_road_small.webp') + bytes('synthwave_small.glb') + bytes('synthwave_sky_small.webp') < 128 * 1024, 'the mobile stage fits in 128 KiB');

for (const group of [small, large]) {
  const meshes = [];
  group.traverse(o => { if (o.isMesh) meshes.push(o); });
  assert.equal(meshes.length, 4, 'both sizes share one panorama, gate, glow and lights batch');
  assert.ok(!group.userData.reflection, 'matte asphalt needs no offscreen mirror pass');
  assert.ok(!group.getObjectByName('Skyline'), 'no separate city stands in front of the mountain panorama');
  const gates = group.getObjectByName('Highway'), glow = group.getObjectByName('Glow');
  const bounds = new THREE.Box3().setFromObject(gates, true);
  assert.ok(Math.abs(bounds.min.y - box.min.y) < .002, 'the gates sit on the floor at the computer base');
  assert.ok(bounds.max.y > box.max.y, 'the arches rise above the monitor');
  assert.ok(bounds.max.z > box.max.z && bounds.min.z < box.min.z, 'the guardrails run past the computer');
  const pos = gates.geometry.attributes.position;
  const world = new THREE.Vector3();
  const sides = [[], []];
  for (let i = 0; i < pos.count; i++) {
    world.fromBufferAttribute(pos, i).applyMatrix4(gates.matrixWorld);
    const x = world.x - sphere.center.x;
    assert.ok(Math.abs(x) > 3.5 || world.y > box.max.y, 'the playing view is clear of highway geometry');
    if (world.y > 1.25 && world.y < 2.4 && Math.abs(x) < 10.5) sides[Number(x > 0)].push(Math.abs(x));
  }
  assert.ok(sides[0].length, 'luminous chevrons mark the highway');
  assert.deepEqual(sides[0].sort(), sides[1].sort(), 'the chevrons are mirrored across the road');

  const state = group.userData.highway, pose = gates.matrixWorld.clone();
  scene.animate(group, 1, false, null);
  const start = state.motion.x, light = state.left.intensity;
  const weather = state.uniforms.uWeather.value;
  assert.equal(!!group.userData.staticShadows, group === large, 'only the shadow light requires tracking casters');
  for (let i = 1; i <= 60; i++) scene.animate(group, 1 + i / 60, true, null);
  assert.ok(Math.abs(state.motion.x - start - 0.4) < 1e-6, 'one second advances the road by 0.4 stage units');
  assert.notEqual(state.left.intensity, light, 'light drifts across the hardware');
  assert.equal(glow.material.uniforms.uMotion.value, state.motion, 'the glow shares the road clock');
  group.updateMatrixWorld();
  assert.ok(gates.matrixWorld.equals(pose), 'the gates and frame stay put during the drift');
  const sky = meshes.find(o => o.material.uniforms.uHasSky);
  assert.equal(!!sky.material.defines.LEAN, group === small, 'low power uses one mist layer');
  assert.ok(sky.material.uniforms.uHasSky.value, 'the skyline reaches the road shader');
  assert.ok(sky.material.uniforms.uHasRoad.value, 'the road gets a contact map');
  let pulses = 0, trails = 0, wasLit = false, wasVisible = false;
  for (let i = 0; i < 1200; i++) {
    scene.animate(group, i / 10, true, null);
    const lit = Math.abs(weather.x) > .001, visible = weather.z > .001;
    if (lit && !wasLit) pulses++;
    if (visible && !wasVisible) trails++;
    wasLit = lit;
    wasVisible = visible;
  }
  assert.ok(pulses > 0 && pulses <= 3, 'distant light is occasional over two minutes');
  assert.ok(trails > 0 && trails <= 2, 'shooting stars remain rare over two minutes');
  assert.equal(state.uniforms.uWeather.value, weather, 'the weather uniform is reused');
  assert.ok(state.left.isPointLight && state.right.isPointLight, 'neon spill falls off with distance from each rail');
  const atmosphere = sky.material.uniforms.uAtmosphere.value;
  const at = seconds => scene.animate(group, state.start + seconds, true, null);
  at(0);
  assert.equal(atmosphere.x, 0, 'the highway opens at sunset regardless of page uptime');
  const heading = atmosphere.y;
  at(90);
  assert.ok(Math.abs(atmosphere.x - .5) < 1e-6, 'the sky reaches half tint after 90 seconds');
  assert.notEqual(atmosphere.y, heading, 'the navigation lights cross the sky');
  at(180);
  assert.equal(atmosphere.x, 1, 'the sky reaches midnight after three minutes');
  assert.ok(state.key.color.equals(state.midnight), 'the hardware lighting follows the sky to midnight');
  assert.ok(state.sun.intensity < state.sunPower, 'the sun dims at midnight');
  at(270);
  assert.ok(Math.abs(atmosphere.x - .5) < 1e-6, 'the return follows the same gradual fade');
  at(360);
  assert.equal(atmosphere.x, 0, 'the sky returns to sunset after six minutes');
  assert.ok(state.key.color.equals(state.sunset), 'the sunset hardware tint returns without drift');
  assert.equal(state.sun.intensity, state.sunPower, 'the sun returns to full intensity');
  assert.equal(sky.material.uniforms.uAtmosphere.value, atmosphere, 'the cycle reuses one atmosphere vector');
  sky.userData.disposeScene();
}
assert.equal(closed, 4, 'leaving releases both decoded skylines and road textures');
const detached = await build('small', true, true);
assert.equal(closed, 6, 'late textures close their bitmaps after a scene change');
assert.equal(detached.getObjectByName('Highway'), undefined, 'a late rig cannot attach to the old group');
assert.deepEqual(requests, [], 'switching back reuses the corresponding files');

// A forced Large model on a touch device still uses the lightweight effects.
globalThis.matchMedia = query => ({ matches: query.includes('prefers-reduced-motion') });
const phoneLarge = await build('large', true);
delete globalThis.matchMedia;
assert.equal(triangles(phoneLarge), triangles(large), 'Large on mobile keeps the selected geometry');
assert.ok(!phoneLarge.userData.staticShadows, 'Large on mobile skips shadow tracking');
assert.ok(!phoneLarge.getObjectByName('Highway').material.defines.STEEL, 'mobile skips fine steel shading');
const phoneSky = phoneLarge.children.find(o => o.userData.disposeScene);
assert.ok(phoneSky.material.defines.LEAN, 'Large on mobile uses the lightweight mist');
const phoneState = phoneLarge.userData.highway;
for (let t = 0; t <= 360; t++) {
  scene.animate(phoneLarge, phoneState.start + t, true, null);
  assert.equal(phoneSky.material.uniforms.uWeather.value.lengthSq(), 0, 'reduced motion omits lightning, the trail and heat shimmer');
  assert.equal(phoneSky.material.uniforms.uAtmosphere.value.lengthSq(), 0, 'reduced motion keeps the sunset and hides the aircraft');
  assert.ok(phoneState.key.color.equals(phoneState.sunset), 'reduced motion keeps the warm key light');
}
phoneSky.userData.disposeScene();

const viewer = Object.assign(Object.create(ModelViewer.prototype), {
  _sceneIndex: 0, _modelLoaded: true, camera: new THREE.PerspectiveCamera(), controls: { target: new THREE.Vector3() },
});
viewer.camera.position.z = 17;
viewer._saveCamera();
viewer._saveAutoRotate(true);
viewer._sceneIndex = 1;
assert.equal(viewer._readSavedAutoRotate(), true, 'the highway respects the shared spin setting');
assert.equal(viewer._readSavedCamera().p[2], 17, 'the saved view carries across to the highway');
viewer._saveAutoRotate(false);
viewer._sceneIndex = 0;
assert.equal(viewer._readSavedAutoRotate(), false, 'stopping the spin applies across scenes');

for (const [aspect, x, y, z] of [[390/844, -9, 6, 12], [852/393, 13, 2, 1], [16/9, 4, 9, -14]]) {
  const camera = new THREE.PerspectiveCamera(45, aspect, .01, 1000);
  camera.position.set(x, y, z);
  camera.lookAt(1, 2, 0);
  const before = camera.position.clone(), aim = camera.quaternion.clone();
  const group = new THREE.Group();
  new THREE.Group().add(group);
  const liveGlass = { userData: { neon: { value: false } } };
  await scene.build(group, { sphere, box, camera, liveGlass, lowPower: true });
  assert.ok(before.equals(camera.position), 'the scenery keeps the shared camera position');
  assert.ok(aim.equals(camera.quaternion), 'the scenery keeps the shared viewing angle');
  group.updateMatrixWorld();
  const gate = group.getObjectByName('Highway');
  const rig = group.userData.highway.left.parent;
  const forward = new THREE.Vector3(0, 0, -1).transformDirection(rig.matrixWorld);
  assert.ok(forward.equals(new THREE.Vector3(0, 0, -1)), 'the bridge follows the keyboard-to-monitor axis');
  const expected = small.getObjectByName('Highway').matrixWorld;
  assert.ok(gate.matrixWorld.equals(expected), 'entering from any view leaves the gates fixed to the machine');
  camera.position.x = 8;
  scene.animate(group, 4, true, null);
  group.updateMatrixWorld();
  assert.ok(gate.matrixWorld.equals(expected), 'the road stays put as the player orbits');
  assert.ok(liveGlass.userData.neon.value, 'the highway lights reach the glass');
  group.children.find(o => o.userData.disposeScene).userData.disposeScene();
  assert.equal(liveGlass.userData.neon.value, false, 'leaving clears the reflection on the CRT');
}
console.log('ok  - Synthwave rigs, texture lifetime, steady drift and shared framing');
