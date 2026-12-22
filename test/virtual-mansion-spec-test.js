import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { scene } from '../src/virtual/virtual-scene-mansion.js';
import { elevation } from '../src/virtual/virtual-mansion-hill.js';

let size,
  reduced,
  closed = 0;
const downloads = [];
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => size } });
globalThis.matchMedia = () => ({ matches: reduced });
globalThis.fetch = async (url) => {
  downloads.push(url);
  return new Response(fs.readFileSync(new URL('../public' + url, import.meta.url)));
};
globalThis.createImageBitmap = async (blob) => {
  assert.ok(blob.size > 0, 'scene texture exists');
  return {
    close() {
      closed++;
    },
  };
};

const box = new THREE.Box3(new THREE.Vector3(-5, -1, -6), new THREE.Vector3(6, 4, 4));
const sphere = box.getBoundingSphere(new THREE.Sphere());
const camera = new THREE.PerspectiveCamera();
camera.position.set(5, 6, 9);
const original = camera.position.clone();
async function build(quality, still, detach = false) {
  size = quality;
  reduced = still;
  const parent = new THREE.Scene(),
    group = new THREE.Group();
  parent.add(group);
  await scene.preload();
  const ready = scene.build(group, { sphere, box, camera, lowPower: quality === 'small' });
  if (detach) group.removeFromParent();
  await ready;
  return group;
}
function inspect(group) {
  assert.deepEqual(camera.position, original, 'entering the scene preserves the shared viewpoint');
  assert.equal(group.userData.mansion.env.position.y, box.min.y, 'the platform meets the machine at its base');
  const house = group.getObjectByName('Edison mansion');
  assert.equal(house.position.y, elevation(house.position.x, house.position.z), 'the mansion sits on the hill');
  let count = 0;
  group.traverse((node) => {
    if (!node.isMesh && !node.isPoints) return;
    const position = node.geometry.attributes.position;
    assert.ok(position.array.every(Number.isFinite), 'all scene vertices have finite coordinates');
    count += position.count;
  });
  return count;
}
// Extra grid lines at the strike must leave every triangle facing up.
function checkMeadow(group) {
  const mesh = group.getObjectByName('Mansion meadow');
  const { position } = mesh.geometry.attributes;
  const cols = mesh.geometry.parameters.widthSegments + 1;
  let ordered = true;
  for (let i = 0; i < position.count; i++) {
    if (i % cols && position.getX(i) <= position.getX(i - 1)) ordered = false;
    if (i >= cols && position.getZ(i) <= position.getZ(i - cols)) ordered = false;
  }
  assert.ok(ordered, 'the extra crater vertices never fold the terrain');
}
const small = await build('small', false);
assert.ok(
  downloads.every((url) => url.endsWith('_small.webp') || url.endsWith('/ik_contact.webp')),
  'Small fetches only mobile textures and shared contact shadows',
);
checkMeadow(small);
const smallVertices = inspect(small);
assert.ok(small.getObjectByName('Edison mailbox'), 'the smaller scene keeps the mailbox beside the path');
const { start, impact, time, glow, flock, attic } = small.userData.mansion;
const panes = small.getObjectByName('Edison mansion').children.filter((o) => o.geometry?.attributes.room);
assert.equal(panes.length, 1, 'window lights share one batch');
const rooms = panes[0].geometry.attributes.room;
const litAt = (t) => {
  const lit = [];
  for (let i = 0; i < rooms.count; i++) {
    if (rooms.getX(i) <= t && rooms.getX(i) + rooms.getY(i) > t) lit.push(i);
  }
  return lit;
};
assert.equal(litAt(0).length, 0, 'the rooms start dark');
assert.ok(litAt(9).length, 'a room lights up after the meteor lands');
assert.notDeepEqual(litAt(16), litAt(9), 'the light moves to a different room');
assert.equal(litAt(70).length, 0, 'the rooms go dark before the next pass');
scene.animate(small, start + 4, false, null);
assert.equal(flock.visible, false, 'the bats wait in the tree before the impact');
assert.ok(!impact.smoke.visible && impact.scar.value.y === 0, 'the meadow is unmarked before the impact');
assert.ok(impact.flight.visible, 'the meteor crosses the sky before impact');
assert.ok(!impact.sparks.visible, 'no sparks precede the impact');
scene.animate(small, start + 5.3, false, null);
assert.ok(flock.visible, 'the meteor startles the bats');
assert.ok(impact.sparks.visible && !impact.flight.visible, 'impact replaces the meteor with sparks');
assert.ok(impact.flash.intensity > 0, 'the impact lights the hillside');
scene.animate(small, start + 9, false, null);
assert.ok(!impact.sparks.visible && !impact.flash.intensity, 'the glow and sparks clear after impact');
const scar = impact.scar.value;
assert.ok(impact.smoke.visible && scar.x > 0, 'the crater smokes after the sparks disperse');
const warm = scar.z;
assert.ok(warm > 0, 'embers remain visible after the flash');
assert.ok(time.value > 0, 'the meadow moves while the C64 is off');
assert.ok(glow.value.w > 0, 'a lit room casts light onto the sloping porch roof');
const first = glow.value.clone();
scene.animate(small, start + 16, false, null);
assert.notEqual(glow.value.x, first.x, 'light spill follows the move to the east wall');
assert.ok(scar.z > 0 && scar.z < warm, 'the embers cool gradually');
scene.animate(small, start + 54, false, null);
assert.equal(scar.z, 0, 'the glow dies before grass returns fully');
assert.equal(impact.smoke.visible, false, 'smoke clears before the next meteor');
assert.ok(scar.y > 0 && scar.y < 1, 'the scorch mark fades as the meadow regrows');
scene.animate(small, start + 70, false, null);
assert.equal(scar.lengthSq(), 0, 'the terrain returns to its undamaged state within a minute');
assert.equal(glow.value.w, 0, 'the roof darkens when the room goes dark');
assert.equal(flock.visible, false, 'the bats leave the scene');
assert.equal(attic.value.x, 0, 'the timed room sequence leaves the attic dark');
scene.animate(small, start + 80, true, null, true);
scene.animate(small, start + 81, true, null, false);
assert.equal(attic.value.x, 1, 'a short drive pulse lights the attic');
assert.ok(impact.smoke.visible && scar.z > 0, 'the next impact reuses the smoke and ground effects');
scene.animate(small, start + 82, true, null, true);
assert.equal(attic.value.x, 1, 'brief gaps in activity do not restart the fade');
scene.animate(small, start + 84.5, true, null, false);
assert.ok(attic.value.y > 2, 'the shadow crosses once the drive is quiet');
scene.animate(small, start + 88, true, null, false);
assert.equal(attic.value.x, 0, 'the attic goes dark once reading has stopped');
const { hinge, flag, moon, weather } = small.userData.mansion;
const hour = (t) => scene.animate(small, start + 142 + t, false, null);
hour(0);
const steady = moon.intensity;
assert.ok(hinge.rotation.y === 0, 'the front door starts shut');
assert.ok(small.getObjectByName('Fireflies and eyes'), 'the lights along the path share one draw');
hour(15.5);
assert.notEqual(flag.rotation.z, 0, 'wind catches the mailbox flag');
hour(24);
assert.ok(moon.intensity < steady, 'cloud cover dims the light on the equipment');
hour(34.32);
assert.ok(moon.intensity > steady, 'lightning lights the C64');
assert.ok(weather.value.y > 0, 'the lightning and the brighter moonlight appear together');
hour(35.5);
assert.equal(weather.value.y, 0, 'the flash ends without a strobe');
hour(47);
assert.ok(hinge.rotation.y < -1, 'the front door opens away from the house');
assert.ok(weather.value.z > 0, 'the open door casts light on the stairs');
hour(53);
assert.ok(hinge.rotation.y === 0 && weather.value.z === 0, 'the closing door cuts off the warm light');
assert.equal(moon.intensity, steady, 'normal moonlight returns');
const markers = [];
small.traverse((o) => {
  if (o.geometry?.attributes.stoneLocal) markers.push(o);
});
assert.equal(markers.length, 1, 'the two headstones share one batch');
const stone = markers[0].geometry.attributes.position;
assert.ok(stone.getX(0) < 0, 'the markers stand on the mansion side of the path');
small.userData.disposeScene();
assert.equal(closed, 4, 'leaving the scene releases the decoded textures');
const large = await build('large', true);
assert.ok(inspect(large) > smallVertices, 'Large adds geometric detail');
checkMeadow(large);
const state = large.userData.mansion;
for (const second of [4, 5.3, 15.5, 24, 34.32, 47, 76.3]) {
  scene.animate(large, state.start + second, true, null, true);
  assert.equal(state.impact.scar.value.lengthSq(), 0, 'reduced motion leaves the meadow untouched');
  assert.equal(state.impact.smoke.visible, false, 'reduced motion hides smoke');
  assert.ok(
    state.hinge.rotation.y === 0 && state.flag.rotation.z === 0,
    'reduced motion keeps the door and flag still',
  );
  assert.equal(state.weather.value.y, 0, 'reduced motion suppresses lightning');
  assert.equal(state.moon.intensity, steady, 'reduced motion holds moonlight steady');
  assert.equal(state.flock.visible, false, 'reduced motion leaves the bats in the tree');
  assert.equal(state.attic.value.x, 0, 'reduced motion keeps the attic dark');
  assert.ok(!state.impact.flight.visible && !state.impact.sparks.visible, 'reduced motion skips the meteor');
  assert.equal(state.glow.value.w, 0, 'reduced motion keeps window lighting constant');
  assert.equal(state.time.value, 0, 'reduced motion keeps grass still');
}
large.userData.disposeScene();
await build('small', false, true);
assert.equal(closed, 12, 'switching away during decode releases every late bitmap');
console.log('ok  - Maniac Mansion terrain, model sizes, meteor, reduced motion and cleanup');
