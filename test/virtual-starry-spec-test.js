import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { scene } from '../src/virtual/virtual-scene-starry.js';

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
  assert.equal(Buffer.from(await blob.arrayBuffer()).toString('ascii', 8, 12), 'WEBP', 'each scenery texture is a WebP');
  return { close() { closed++; } };
};
const box = new THREE.Box3(new THREE.Vector3(-5.5, 0, -6.2), new THREE.Vector3(5.2, 3.8, 4.3));
const sphere = box.getBoundingSphere(new THREE.Sphere());
const model = new THREE.Group();
function part(x, parentName, name, lens = false) {
  const parent = new THREE.Group(), geometry = new THREE.BoxGeometry(.8, 1, 1);
  parent.name = parentName;
  parent.position.x = x;
  const shell = new THREE.MeshStandardMaterial({ name });
  if (parentName.startsWith('joystick')) {
    const { position, normal } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      if (normal.getY(i) === 1) position.setY(i, -.15);
    }
  }
  if (lens) {
    // Split the top into one exposed triangle and one LED lens.
    const top = geometry.groups.find(g => geometry.attributes.normal.getY(geometry.index.getX(g.start)) === 1);
    geometry.clearGroups();
    geometry.addGroup(top.start, 3, 0);
    geometry.addGroup(top.start + 3, 3, 1);
  }
  parent.add(new THREE.Mesh(geometry, lens ? [shell, new THREE.MeshBasicMaterial()] : shell));
  model.add(parent);
}
part(0, 'commodore_64_0', 'computer_main_body');
part(3, 'video_monitor_1702_6', 'monitor_white', true);
part(6, '1541_3', 'peripherals', true);
part(9, 'commodore_64_0', 'computer_keyboard');
part(12, 'video_monitor_1702_6', 'monitor_screen');
part(15, 'joystick_c1311_2', 'peripherals');
part(18, 'monitor_cap_5', 'monitor_white');
part(21, 'power_adapter_1', 'peripherals');
part(24, 'cable_and_conector_4', 'cable');

async function build(size, lowPower, detached = false) {
  prefs.set('c64emu.vibesModel', size);
  requests.length = 0;
  await scene.preload();
  const group = new THREE.Group(), parent = new THREE.Group();
  parent.add(group);
  const camera = new THREE.PerspectiveCamera(45, lowPower ? .5 : 1.6);
  camera.position.set(lowPower ? -8 : 12, 4, lowPower ? 10 : -6);
  camera.lookAt(sphere.center);
  const ready = scene.build(group, { sphere, box, screen: null, lowPower, camera, model });
  if (detached) parent.remove(group);
  await ready;
  group.updateMatrixWorld();
  return group;
}

globalThis.window = { screen: { width: 390, height: 844 } };
const small = await build('auto', true);
const large = await build('large', false);
assert.ok(small.userData.starry.milkyWay.matrixWorld.equals(large.userData.starry.milkyWay.matrixWorld),
  'the planet and ridges keep their bearing across camera angles and aspect ratios');
{
  const group = small;
  const d = group.userData.starry, m = d.meteor, geometry = m.obj.geometry, material = m.mat;
  let disposals = 0;
  geometry.addEventListener('dispose', () => disposals++); material.addEventListener('dispose', () => disposals++);
  const children = m.obj.parent.children.length;
  for (let n = 0; n < 20; n++) {
    d.spawn();
    assert.equal(m.obj.visible, true, 'pooled meteors become visible on spawn');
    assert.equal(m.life, 0, 'respawn resets meteor age');
    for (let i = 0; i < geometry.attributes.position.count; i++) {
      const radius = Math.hypot(...geometry.attributes.position.array.subarray(i * 3, i * 3 + 3));
      assert.ok(radius <= geometry.boundingSphere.radius, 'the pooled tail stays inside its culling sphere');
    }
    d.nextMeteor = 100;
    for (let i = 0; i < 120; i++) scene.animate(group, n * 2 + i / 60);
    assert.equal(m.obj.visible, false, 'expired meteors return to the hidden pool');
  }
  assert.equal(m.obj.geometry, geometry, 'meteor spawns reuse their vertex buffer');
  assert.equal(m.obj.material, material, 'meteor spawns reuse their material');
  assert.equal(disposals, 0, 'meteor lifetimes do not churn GPU resources');
  assert.equal(m.obj.parent.children.length, children, 'meteor lifetimes do not churn scene membership');
}
for (const [group, suffix, limit, count] of [[small, '_small', 250000, 8000], [large, '', 1500000, 35000]]) {
  const state = group.userData.starry, u = state.uniforms;
  assert.ok(Math.abs(u.uGrid.value.angle() - 7 * Math.PI / 4) < 1e-6, 'the grid turns 45 degrees clockwise from above');
  const facing = new THREE.Vector3(0, 0, -1).transformDirection(state.milkyWay.matrixWorld);
  assert.ok(facing.x > 0 && facing.z < -.98, 'the planet sits just right of centre facing the monitor');
  const names = ['starry' + suffix + '.glb', 'starry_sky' + suffix + '.webp', 'starry_ground' + suffix + '.webp'];
  const bytes = names.reduce((sum, file) => sum + fs.statSync(new URL(file, folder)).size, 0);
  assert.ok(bytes < limit, 'the scenery fits its selected download budget');
  assert.ok(group.getObjectByName('Basalt')?.isMesh, 'both ridges load as one mesh');
  const field = group.getObjectsByProperty('isPoints', true).filter(o => o !== state.meteor.obj);
  assert.equal(field.length, 1, 'the stars share a single draw');
  assert.equal(field[0].geometry.attributes.position.count, count, 'the star count follows model size');
  assert.ok(u.uHasSky.value && u.uHasGround.value, 'both textures decode');
  const frost = group.getObjectByName('Case frost');
  assert.equal(frost.material.uniforms.uGround, u.uGround, 'frost reuses the terrain map');
  assert.equal(!!frost.material.defines.DETAILED, group === large, 'only desktop Large adds fine crystals');
  const { index, attributes: { position } } = frost.geometry;
  const shells = Array.from(index.array, i => Math.round(position.getX(i)));
  assert.deepEqual([...new Set(shells)].sort((a, b) => a - b), [0, 3, 6, 15, 21],
    'frost covers the C64, monitor, drive, joystick base and power supply');
  assert.ok(index.array.every((i, k) => shells[k] === 15
    ? Math.abs(position.getY(i) + .15) < 1e-6 : position.getY(i) === .5), 'only exposed decks carry frost');
  assert.equal(index.count, 24, 'the two LED lens triangles stay clear');
  const sky = u.uSky.value, tint = u.uTint.value;
  assert.ok(!sky.renderTarget, 'the panorama needs no offscreen render target');
  const station = group.getObjectByName('Orbital station');
  assert.equal(station.material.uniforms.uTime, u.uTime, 'the station uses the star field clock');
  const at = t => scene.animate(group, state.start + t, false, null);
  at(0);
  const deep = tint.clone(), inlay = state.inlay.intensity;
  assert.ok(deep.x < deep.y && deep.y < deep.z, 'the opening sky favours ice blue');
  at(42);
  assert.notEqual(state.inlay.intensity, inlay, 'the grid light follows the scanner');
  at(160);
  assert.ok(tint.x > deep.x && tint.z > deep.z, 'the first shift adds violet');
  at(320);
  assert.ok(tint.y > deep.y && tint.x < deep.x, 'the second shift adds turquoise');
  at(480);
  assert.ok(tint.distanceTo(deep) < 1e-6, 'the full eight-minute cycle returns to deep space');
  assert.equal(u.uSky.value, sky, 'the sky texture survives every phase');
  assert.equal(u.uTint.value, tint, 'the cycle reuses its tint');
  let freed = 0;
  sky.addEventListener('dispose', () => freed++);
  state.milkyWay.userData.disposeScene();
  assert.equal(freed, 1, 'leaving frees the sky texture');
}
assert.equal(closed, 4, 'leaving releases sky and ground bitmaps for both sizes');
const detached = await build('small', true, true);
assert.equal(detached.getObjectByName('Basalt'), undefined, 'a late model cannot attach after a switch');
assert.equal(closed, 6, 'a late decode releases its bitmaps');
assert.deepEqual(requests, [], 'reopening uses cached files');

globalThis.matchMedia = q => ({ matches: q.includes('prefers-reduced-motion') });
const phone = await build('large', true);
const { uniforms, start, meteor } = phone.userData.starry;
for (let i = 0; i < 600; i++) scene.animate(phone, start + i * .05, true, null);
assert.ok(!phone.getObjectByName('Basalt').material.defines.DETAILED, 'forced Large on phones skips the second mist layer');
assert.ok(!phone.getObjectByName('Case frost').material.defines.DETAILED, 'forced Large on phones uses the lighter frost shader');
assert.equal(model.getObjectByName('Case frost'), undefined, 'the shared hardware carries no frost into other scenes');
assert.equal(uniforms.uTime.value.x, 0, 'reduced motion holds the sky and scanner');
assert.equal(uniforms.uSatellite.value.lengthSq(), 0, 'reduced motion hides the satellite');
assert.equal(phone.getObjectByName('Orbital station'), undefined, 'reduced motion omits the orbiting station');
assert.equal(meteor.obj.visible, false, 'reduced motion hides shooting stars');
phone.userData.starry.milkyWay.userData.disposeScene();
console.log('ok  - Starry Plain sizes, sky cycle, pooled meteors and texture lifetime');
