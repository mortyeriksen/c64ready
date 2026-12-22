// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import * as THREE from 'three';

// All stones and their broken edges share a buffer. Project contact shadows
// in machine space so a crooked stone can't move the shadow of a cable.
export function pavingStones(env, scale, paving, contact, detailed) {
  const points = [],
    colours = [],
    tiles = [],
    footprint = [],
    indices = [];
  let seed = 510;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
  const shape = [
    [-1, -0.79],
    [-0.84, -1],
    [0.87, -1],
    [1, -0.76],
    [1, 0.77],
    [0.86, 1],
    [-0.81, 1],
    [-1, 0.8],
  ];
  const weeds = [],
    greens = [];
  function sprout(x, z, h) {
    for (let i = 0; i < 6; i++) {
      const x0 = x + random() * 0.17,
        w = 0.009 + random() * 0.016;
      weeds.push(
        x0 - w,
        -0.052,
        z,
        x0 + w,
        -0.052,
        z + 0.026,
        x0 + random() * 0.28 - 0.11,
        h * random(),
        z + random() * 0.12,
      );
      greens.push(0.004, 0.014, 0.01, 0.004, 0.014, 0.01, 0.065, 0.19 + random() * 0.15, 0.055);
    }
  }
  for (let row = -12; row <= 12; row++) {
    const z = row * 0.79;
    for (let col = -9; col <= 9; col++) {
      const x = (col + (row & 1) * 0.5) * 1.19;
      const d = Math.hypot(x, z);
      const path = Math.abs(x + 6.27 - z * 0.15 - 0.47 * Math.sin(z * 0.74));
      const edge = THREE.MathUtils.smoothstep(d, 7.45, 9.45);
      if (d > 8.27 + 0.6 * Math.cos(z * 1.03) + 0.44 * Math.sin(x * 1.57) + random() * 0.94 && d > 7.9) continue;
      const top = -edge * random() * 0.22;
      const radius = 1 - 0.14 * edge * random();
      const shade = (0.72 + 0.34 * random()) * (path < 0.88 ? 1.59 : 1) * (1 - edge * 0.37);
      const moss = (0.17 + 0.5 * random()) * edge;
      const tile = (Math.floor(random() * 4) + 0.5) * 0.2;
      const band = (Math.floor(random() * 4) * 2 + 0.5) * 0.125;
      const base = points.length / 3;
      const dx = edge * 0.135 * (random() - 0.5),
        dz = edge * 0.11 * (random() - 0.5);
      for (const [a, b] of shape) {
        const u = a * (0.584 - random() * 0.022) * radius,
          v = b * (0.387 - random() * 0.017) * radius;
        for (let ring = 0; ring < 3; ring++) {
          const factor = ring === 0 ? 0.945 : 1;
          const px = x + u * factor + dx,
            pz = z + v * factor + dz;
          const y = ring === 0 ? top : ring === 1 ? top - 0.036 - random() * 0.023 : -0.36;
          points.push(px, y, pz);
          tiles.push(tile + u * 0.155, band + v * 0.15);
          footprint.push(0.5 + (px * scale) / 14, 0.5 + (pz * scale - 0.97) / 14);
          const level = shade * (ring === 0 ? 1 : ring === 1 ? 0.69 : 0.25);
          colours.push(level * (1 - moss * 0.56), level * (1 + moss * 0.31), level * (1 - moss * 0.73));
        }
      }
      for (let i = 0; i < shape.length; i++) {
        const a = base + i * 3,
          b = base + ((i + 1) % shape.length) * 3;
        if (i > 0 && i < 7) indices.push(base, b, a);
        for (let j = 0; j < 2; j++) indices.push(a + j, b + j, b + j + 1, a + j, b + j + 1, a + j + 1);
      }
      if ((d > 6.9 && random() < 0.74) || (d > 4.7 && path < 1.3 && random() < 0.46)) {
        sprout(x - 0.25, z + 0.393, 0.08 + 0.25 * edge);
        if (detailed) sprout(x + 0.19, z + 0.393, 0.13 + 0.23 * edge);
      }
    }
  }
  const ground = new THREE.BufferGeometry();
  ground.setIndex(indices);
  ground.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  ground.setAttribute('uv', new THREE.Float32BufferAttribute(tiles, 2));
  ground.setAttribute('uv1', new THREE.Float32BufferAttribute(footprint, 2));
  ground.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  ground.computeVertexNormals();
  contact.channel = 1;
  paving.anisotropy = detailed ? 4 : 1;
  const terrace = new THREE.Mesh(
    ground,
    new THREE.MeshStandardMaterial({
      map: paving,
      aoMap: contact,
      aoMapIntensity: 1.18,
      vertexColors: true,
      color: 0x8c7f9a,
      roughness: 0.84,
    }),
  );
  terrace.receiveShadow = true;
  const herb = new THREE.BufferGeometry();
  herb.setAttribute('position', new THREE.Float32BufferAttribute(weeds, 3));
  herb.setAttribute('color', new THREE.Float32BufferAttribute(greens, 3));
  terrace.add(new THREE.Mesh(herb, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  terrace.position.copy(env.position);
  terrace.scale.setScalar(scale);
  return terrace;
}
