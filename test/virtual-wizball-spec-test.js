import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { scene } from '../src/virtual/virtual-scene-wizball.js';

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
  assert.ok(blob.size, 'scene texture exists');
  return {
    close() {
      closed++;
    },
  };
};

const box = new THREE.Box3(new THREE.Vector3(-5.54, 0.010798, -6.2), new THREE.Vector3(5.21, 3.79, 4.26));
const sphere = box.getBoundingSphere(new THREE.Sphere());
const screen = { width: 3, height: 2, center: new THREE.Vector3(0, 2, 0), normal: new THREE.Vector3(0, 0, 1) };
async function build(quality, still, detach = false) {
  size = quality;
  reduced = still;
  const g = new THREE.Group();
  new THREE.Scene().add(g);
  await scene.preload();
  const ready = scene.build(g, { sphere, box, screen, lowPower: size === 'small' });
  if (detach) g.removeFromParent();
  await ready;
  g.updateMatrixWorld();
  return g;
}
function inspect(g) {
  const dial = g.getObjectByName('Wizball dial');
  assert.ok(Math.abs(dial.position.y - 0.0114066) < 0.00001, 'the dial meets the keyboard feet');
  assert.equal(g.getObjectByName('Wizball'), undefined, 'the scene has no floating title');
  const mist = g.getObjectByName('Sunlit mist');
  assert.equal(
    mist.material.uniforms.source.value,
    g.userData.wizball.sun.position,
    'the scattering and shadow light share a source',
  );
  assert.ok(mist.material.depthTest && !mist.material.depthWrite, 'opaque objects can occlude the mist');
  let count = 0;
  g.traverse((o) => {
    if (!o.geometry) return;
    const p = o.geometry.attributes.position;
    assert.ok(p.array.every(Number.isFinite), 'all vertices have finite coordinates');
    count += p.count;
  });
  return count;
}
const small = await build('small', false);
assert.deepEqual(
  downloads.slice().sort(),
  ['/models/ik_contact.webp', '/models/wizball_rock.webp', '/models/wizball_sky_small.webp'],
  'small models use the lighter sky',
);
const vertices = inspect(small);
const w = small.userData.wizball;
const { orb, stages, liquid, origins, wave, rings, spill } = w;
assert.deepEqual(stages.toArray(), [0, 0, 0], 'colour waits for pigment');
const crossed = new Set(),
  overflown = new Set(),
  hits = new Set(),
  waves = new Set();
let down = false;
const previous = new THREE.Vector3();
for (let i = 0; i <= 360; i++) {
  scene.animate(small, i / 20, false, null, false);
  const p = orb.position;
  for (const ring of rings) {
    if (p.distanceTo(ring.position) < 0.1) crossed.add(ring);
  }
  if (p.x === w.right && p.z === w.z && p.y < 2 && orb.visible) down = true;
  for (let j = 0; j < 3; j++) {
    const pot = liquid[j].position;
    if (orb.visible && Math.hypot(p.x - pot.x, p.z - pot.z) < 0.1 && p.y - orb.scale.y > pot.y + liquid[j].scale.y)
      overflown.add(j);
    const value = stages.getComponent(j);
    assert.ok(value >= previous.getComponent(j), 'a coloured region stays coloured');
    if (j > 0 && value > 0) assert.equal(stages.getComponent(j - 1), 1, 'the cauldrons fill in RGB order');
    const drop = w.drops[0];
    if (drop.visible && drop.position.distanceTo(liquid[j].position) < 0.55) hits.add(j);
    if (spill.intensity > 0 && spill.color.toArray()[j] > 0.5) {
      const front = wave.front.value;
      assert.ok(
        new THREE.Vector3(front.x, front.y, front.z).distanceTo(origins[j]) < 1e-6,
        'each wave starts at its cauldron',
      );
      assert.ok(front.w > 0, 'light reaches the machine after leaving the cauldron');
      waves.add(j);
    }
  }
  previous.copy(stages);
}
assert.equal(crossed.size, 3, 'the orb flies through all three ring centres');
assert.equal(overflown.size, 3, 'the orb flies over all three cauldrons');
assert.ok(down, 'the orb drops into the receiving pipe');
assert.equal(hits.size, 3, 'pigment reaches each vessel');
assert.equal(waves.size, 3, 'each pigment lights the machine');
assert.deepEqual(stages.toArray(), [1, 1, 1], 'the second flight starts in a coloured world');
scene.animate(small, 19, false, null, true);
assert.equal(w.lift, 0, 'an unpowered drive cannot lift the ring');
scene.animate(small, 20, true, null, true);
scene.animate(small, 20.4, true, null, true);
assert.ok(w.lift > 0, 'a drive read raises the bottom ring');
scene.animate(small, 20.5, true, null, false);
assert.ok(w.lift > 0, 'brief gaps in disk activity keep the ring raised');
scene.animate(small, 22, true, null, false);
assert.equal(w.lift, 0, 'the ring settles after the read');

const large = await build('large', true);
assert.ok(downloads.includes('/models/wizball_sky.webp'), 'large uses the full sky');
assert.ok(inspect(large) > vertices, 'the detailed world has finer geometry');
const still = large.userData.wizball;
const pose = still.orb.position.clone();
scene.animate(large, 0, true, null, true);
scene.animate(large, 10, true, { active: true, r: 0.1, g: 0.25, b: 1, luminance: 0.4 }, true);
assert.deepEqual(still.stages.toArray(), [1, 1, 1], 'reduced motion shows the full palette');
assert.equal(still.drift.value, 0, 'reduced motion holds the sunlit mist still');
assert.deepEqual(still.orb.position, pose, 'reduced motion holds the flight');
assert.ok(!still.lift && !still.trail.visible && !still.spill.intensity, 'motion and flashing stop');
assert.ok(large.userData.crtGlow.intensity > 0, 'the live monitor still lights the keyboard');
small.userData.disposeScene();
large.userData.disposeScene();
assert.equal(closed, 6, 'both scenes release their decoded maps');
await build('small', false, true);
assert.equal(closed, 9, 'late images close after scene removal');
console.log('ok  - Wizball Pipeworks, surface contact, flight, pigment waves, disk activity and reduced motion');
