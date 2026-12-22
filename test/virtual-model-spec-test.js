import assert from 'node:assert/strict';
import * as THREE from 'three';
import { levelDrive } from '../src/virtual/virtual-model.js';

const root = new THREE.Group();
const drive = new THREE.Group();
drive.name = '1541_3';
drive.position.set(-4, 0.55, -1);
drive.add(new THREE.Mesh(new THREE.BoxGeometry(2, 1, 4)));
const computer = new THREE.Mesh(
  new THREE.BoxGeometry(4, 1, 2),
  new THREE.MeshBasicMaterial({ name: 'computer_main_body' }),
);
computer.position.y = 0.5;
function points(name, positions) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const obj = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ name }));
  root.add(obj);
  return geometry.attributes.position;
}
const plugs = points('connector', [-4, 0.8, -3.1, 0, 0.8, -3.1]);
const cable = points('cable', [-4, 0.8, -3.3, -4, 0.5, -3.5, -4, -0.001, -3.9]);
const loop = cable.getY(2);
root.add(drive, computer);
levelDrive(root);
assert.equal(
  new THREE.Box3().setFromObject(drive).min.y,
  new THREE.Box3().setFromObject(computer).min.y,
  'the 1541 feet share the case plane even when a cable runs lower',
);
assert.equal(plugs.getY(0), 0.75, 'the rear plug follows the drive');
assert.equal(cable.getY(0), plugs.getY(0), 'the lead meets the plug');
assert.ok(cable.getY(1) > 0.45 && cable.getY(1) < 0.5, 'the hanging cable bends gradually');
assert.equal(cable.getY(2), loop, 'the resting loop stays put');
assert.equal(plugs.getY(1), Math.fround(0.8), 'unrelated plugs stay put');
levelDrive(root);
assert.equal(drive.position.y, 0.5, 'a level drive stays put');
console.log('ok  - Virtual Breadbin levels the drive and its lead on load');
