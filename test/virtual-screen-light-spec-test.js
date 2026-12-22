// Spec tests for Virtual Breadbin framebuffer light sampling and the live picture's
// brightness ceiling.

import assert from 'node:assert/strict';
import { sampleScreenLight } from '../src/virtual/virtual-screen-light.js';
import { addCrtLight, animateCrtLight } from '../src/virtual/virtual-crt-light.js';
import * as THREE from 'three';
import fs from 'node:fs';
import { ModelViewer } from '../src/virtual/virtual-breadbin.js';

const result = { r: 0, g: 0, b: 0, luminance: 0, active: false };
const solid = (r, g, b) => new Uint8ClampedArray([r, g, b, 255, r, g, b, 255, r, g, b, 255, r, g, b, 255]);

sampleScreenLight(solid(255, 0, 0), 2, 2, result);
assert.equal(result.active, true, 'a valid live framebuffer contributes CRT light');
assert.equal(result.r, 1, 'screen-light sampling preserves full linear red energy');
assert.equal(result.g, 0, 'screen-light sampling does not invent green energy');
assert.ok(Math.abs(result.luminance - 0.2126) < 1e-9, 'screen-light luminance follows linear Rec. 709 weights');

sampleScreenLight(solid(128, 128, 128), 2, 2, result);
assert.ok(result.r > 0.21 && result.r < 0.22, 'screen-light sampling decodes sRGB before averaging');
assert.ok(Math.abs(result.r - result.g) < 1e-12 && Math.abs(result.g - result.b) < 1e-12, 'neutral screen content produces neutral spill');

sampleScreenLight(solid(10, 11, 0), 2, 2, result);
assert.ok(Math.abs(result.r - 10 / 255 / 12.92) < 1e-12, 'sRGB byte 10 uses the linear segment');
assert.ok(Math.abs(result.g - ((11 / 255 + 0.055) / 1.055) ** 2.4) < 1e-12, 'sRGB byte 11 uses the power curve');

sampleScreenLight(null, 2, 2, result);
assert.equal(result.active, false, 'a missing framebuffer disables CRT spill');

{
  const screen = { center: new THREE.Vector3(1, 2, 3), normal: new THREE.Vector3(0, 0, 1), width: 4, height: 3 };
  const makeLight = () => {
    const group = new THREE.Group();
    addCrtLight(group, screen, 2);
    return group;
  };
  const red = sampleScreenLight(solid(255, 0, 0), 2, 2, {});
  const blue = sampleScreenLight(solid(0, 0, 255), 2, 2, {});
  const black = sampleScreenLight(solid(0, 0, 0), 2, 2, {});
  const group = makeLight(), light = group.userData.crtGlow;
  const outward = new THREE.Vector3(0, 0, -1).applyQuaternion(light.quaternion);
  assert.ok(outward.dot(screen.normal) > 0.999, 'CRT illumination leaves the front of the glass');
  assert.equal(light.intensity, 0, 'a newly built CRT waits for live picture energy');
  animateCrtLight(group, 0, true, red);
  assert.equal(light.intensity, 0, 'the first sample establishes the clock without a jump');
  for (let i = 1; i <= 120; i++) animateCrtLight(group, i / 60, true, red);
  assert.ok(light.color.r > light.color.b * 5, 'a red picture casts predominantly red spill');
  assert.ok(light.intensity > 0, 'a powered CRT with a bright picture illuminates its surroundings');
  for (let i = 121; i <= 240; i++) animateCrtLight(group, i / 60, true, blue);
  assert.ok(light.color.b > light.color.r * 5, 'spill follows a change in picture colour');
  for (let i = 241; i <= 360; i++) animateCrtLight(group, i / 60, true, black);
  assert.ok(light.intensity < 1e-5, 'black picture energy decays to darkness without a constant light floor');
  for (let i = 361; i <= 480; i++) animateCrtLight(group, i / 60, true, blue);
  for (let i = 481; i <= 600; i++) animateCrtLight(group, i / 60, false, blue);
  assert.ok(light.intensity < 1e-5, 'power off extinguishes spill even if a bright sample remains cached');
  const slow = makeLight(), fast = makeLight();
  for (let i = 0; i <= 15; i++) animateCrtLight(slow, i / 30, true, red);
  for (let i = 0; i <= 60; i++) animateCrtLight(fast, i / 120, true, red);
  assert.ok(Math.abs(slow.userData.crtGlow.intensity - fast.userData.crtGlow.intensity) < 1e-12,
    'CRT response depends on elapsed time, not display refresh rate');
  animateCrtLight(slow, 0.6, true, null);
  assert.ok(slow.userData.crtGlow.intensity < fast.userData.crtGlow.intensity, 'a missing live sample fades the emitter');
  const empty = new THREE.Group();
  addCrtLight(empty, null, 2);
  animateCrtLight(empty, 0, true, red);
  assert.equal(empty.children.length, 0, 'models without glass do not acquire a misplaced CRT light');
}

{
  // The live picture never passes 1.0, so a bloom threshold of 1.0 keeps it out
  // of the glow: the scanline gain is capped after it is applied.
  const viewer = fs.readFileSync(new URL('../src/virtual/virtual-breadbin.js', import.meta.url), 'utf8');
  const out = viewer.match(/gl_FragColor\.rgb\s*=\s*min\(\s*gl_FragColor\.rgb\s*\*\s*lines\s*\*\s*vig\s*\*\s*mix\(\s*1\.0,\s*uGain,\s*fade\s*\),\s*vec3\(\s*1\.0\s*\)\s*\)/);
  assert.ok(out, 'the CRT scanline gain is capped at 1.0, so the live picture stays under the bloom threshold');
  for (const file of fs.readdirSync(new URL('../src/virtual/', import.meta.url)).filter((f) => /^virtual-scene-.*\.js$/.test(f))) {
    const src = fs.readFileSync(new URL(`../src/virtual/${file}`, import.meta.url), 'utf8');
    for (const m of src.matchAll(/bloom:\s*\{[^}]*threshold:\s*([\d.]+)/g)) {
      assert.ok(Number(m[1]) >= 1.0, `${file}: a bloom threshold of ${m[1]} would make the live picture's whites glow (it tops out at 1.0)`);
    }
  }
}

{
  // Two candidate triangles sample the same lens across a UV wrap.
  // The third shares its colour but is outside the case's LED region.
  const geo = new THREE.BufferGeometry(), positions = [], uvs = [];
  for (const [x, u] of [[0, -.125], [0, .875], [3, .875]]) {
    positions.push(x, 0, 0, x + .1, 0, 0, x, .1, 0);
    for (let i = 0; i < 3; i++) uvs.push(u, .25);
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex([0,1,2,3,4,5,6,7,8]);
  const map = new THREE.Texture({ width: 4096, height: 4096 });
  map.flipY = true;
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map }));
  const viewer = Object.assign(Object.create(ModelViewer.prototype), { _leds: [] });
  const reads = [];
  const ctx = {
    drawImage(image, x, y) { this.x = x; this.y = y; },
    getImageData(x, y, w, h) {
      reads.push(w * h);
      const data = new Uint8ClampedArray(w * h * 4);
      const offset = (3072 - this.y - y) * w + 3584 - this.x - x;
      data[offset * 4] = 255;
      return { data };
    },
  };
  const previous = globalThis.document;
  try {
    globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
    viewer._recolorLeds(mesh, [{ gx: 0, gz: 0, gr: .2, mode: 'red', paint: 'texture', source: 'power', on: 2 }]);
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
  assert.equal(reads.length, 1, 'nearby triangles reuse one readback');
  assert.ok(reads[0] < 4096 * 4096, 'a lens sample avoids copying the full 4K image');
  assert.equal(geo.groups[1].count, 6, 'only gated triangles get a light material');
  assert.equal(viewer._leds[0].mat.emissive.getHex(), 0xff0000, 'the cropped sample preserves UV wrapping and flipY');
}
console.log('Virtual Breadbin screen-light spec: PASS');
