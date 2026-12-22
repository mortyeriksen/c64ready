// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import * as THREE from 'three';
import { craterSurface, meadowGrid, scorchBlades } from './virtual-mansion-crater.js';
import { mailbox, gravestones, nightLights } from './virtual-mansion-night.js';
import { mergeStatic } from './virtual-scene-common.js';

const { smoothstep } = THREE.MathUtils;
const tau = Math.PI * 2;
export const houseBase = -0.49;
const pathX = (z) =>
  -18.6 + 14.3 * smoothstep(z, -28, -5) - 1.23 * Math.sin((z + 27.8) * 0.32) - 2.25 * smoothstep(z, -22, -12);

// A flat clearing for the equipment and a second flat site for the house.
// The path, roots, grass, fence and impact all sample the same terrain.
export function elevation(x, z) {
  const distance = Math.hypot(x, z);
  const ridge = Math.hypot(x + 17, z + 32);
  const bump = Math.exp(-(((x - 16) / 21) ** 2 + ((z + 26) / 12) ** 2));
  const rolls = 1.27 * Math.sin(x * 0.12 + z * 0.18) + 0.85 * Math.cos(z * 0.31 - x * 0.09);
  const y = -5.65 + 5.78 * bump + rolls * (1 - 0.88 * bump) - 5.2 * smoothstep(distance, 39, 62);
  const ground = THREE.MathUtils.lerp(houseBase, y, smoothstep(ridge, 5.6, 21));
  // The approach crosses a low saddle, with a shallow dip between hills.
  const road =
    (1 - smoothstep(Math.abs(x - pathX(z)), 0.95, 6.4)) * smoothstep(z, -27, -22) * (1 - smoothstep(z, -8, -3));
  const saddle = Math.max(ground, -0.54 - 0.92 * Math.sin((z + 26) * 0.165));
  return THREE.MathUtils.lerp(-0.17, THREE.MathUtils.lerp(ground, saddle, road), smoothstep(distance, 8.9, 20));
}

// Mist pools in the low ground, using the existing surfaces for depth.
// All the affected meshes are batched in hillside coordinates.
function valleyMist(shader, time) {
  shader.uniforms.uMist = time;
  shader.vertexShader =
    'uniform float uMist; varying float vMist;\n' +
    shader.vertexShader.replace(
      '#include <project_vertex>',
      `
    #include <project_vertex>
    float ripple = .39*sin(.41*position.x+.17*position.z+.22*uMist)
                 + .26*cos(.76*position.z-.21*position.x-.14*uMist);
    vMist = smoothstep(.97,4.9,-position.y+ripple)*smoothstep(13.,23.,length(position.xz));
  `,
    );
  shader.fragmentShader =
    'varying float vMist;\n' +
    shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
    outgoingLight=mix(outgoingLight,vec3(.105,.099,.29),.40*vMist);
    #include <opaque_fragment>
  `,
    );
}

export function hillside(env, detailed, meadow, time, impact, weather) {
  let seed = 1987;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
  const landscape = new THREE.Group();
  env.add(landscape);
  const grid = detailed ? 210 : 104;
  const ground = meadowGrid(grid, detailed, impact.hit);
  const { position, uv } = ground.attributes;
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      z = position.getZ(i),
      y = elevation(x, z);
    const track = z > -27 && z < -5 ? smoothstep(Math.abs(pathX(z) - x), 0.44, 1.64) : 1;
    const patch = Math.sin(x * 0.54 + z * 0.8) * 0.13 + Math.cos(z * 1.43 - x * 0.2) * 0.08;
    const pool = 0.59 + 0.24 * Math.sin(x * 0.83 + z * 1.12) + 0.17 * Math.sin(x * 0.25 - z * 0.49);
    const moonlight = 0.45 + 0.55 * smoothstep(Math.hypot(x, z), 9, 14);
    const value =
      (0.16 + 0.61 * smoothstep(y, -3, 0.2) + patch * 0.53) * (0.42 + 0.58 * pool) * (0.33 + 0.67 * track) * moonlight;
    const rim = smoothstep(y, -1.2, 0.13);
    colors.set([value * (0.61 + rim * 1.72), value * 1.36, value * 0.74], i * 3);
    position.setY(i, y);
    uv.setXY(i, x * 0.134 + Math.sin(z * 0.54) * 0.08, z * 0.134 + Math.sin(x * 0.23) * 0.065);
  }
  ground.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  ground.computeVertexNormals();
  const grass = new THREE.MeshStandardMaterial({ vertexColors: true, map: meadow, roughness: 1 });
  // Warm moonlight on the hill crests and cool shade in the hollows.
  grass.onBeforeCompile = (shader) => {
    valleyMist(shader, time);
    craterSurface(shader, impact);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `
      float blade = diffuseColor.g/max(vColor.g,.01);
      float crest = smoothstep(.42,1.2,vColor.g);
      totalEmissiveRadiance += blade * vColor.g * mix(vec3(.024,.15,.089),vec3(.57,1.11,.18),crest);
    `,
    );
  };
  const hill = new THREE.Mesh(ground, grass);
  hill.name = 'Mansion meadow';
  hill.receiveShadow = true;
  landscape.add(hill);

  const bark = new THREE.MeshStandardMaterial({ color: 0x392637, roughness: 0.93 });
  const planks = new THREE.MeshStandardMaterial({ color: 0x493342, roughness: 0.84 });
  const flag = new THREE.MeshStandardMaterial({ color: 0x826e71, roughness: 0.96 });
  const rock = new THREE.MeshStandardMaterial({ color: 0x342c41, roughness: 1 });
  for (const mat of [rock, planks, flag]) mat.onBeforeCompile = (shader) => valleyMist(shader, time);
  bark.onBeforeCompile = (shader) => {
    valleyMist(shader, time);
    shader.uniforms.uWeather = weather;
    shader.vertexShader =
      'uniform vec4 uWeather;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      float bend=smoothstep(.4,8.,position.y);
      transformed.x += bend*uWeather.w*(.32+.145*sin(uMist*3.5+position.x*.43+position.z*.39));
    `,
      );
  };
  const unit = new THREE.BoxGeometry(),
    stone = new THREE.DodecahedronGeometry(1);
  const pole = new THREE.CylinderGeometry(0.72, 1, 1, detailed ? 8 : 5);
  function place(geo, mat, x, y, z, w, h, d) {
    const o = new THREE.Mesh(geo, mat);
    o.position.set(x, y, z);
    o.scale.set(w, h, d);
    landscape.add(o);
    return o;
  }
  const up = new THREE.Vector3(0, 1, 0);
  function limb(a, b, r) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const o = place(pole, bark, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, r, dir.length() + r * 0.41, r);
    o.quaternion.setFromUnitVectors(up, dir.normalize());
  }
  function tree(x, z, height, depth, lean) {
    function fork(a, angle, length, r, level) {
      const bend = (random() - 0.5) * 0.92;
      const b = a
        .clone()
        .add(
          new THREE.Vector3(
            Math.sin(angle + bend) * length * 0.48,
            Math.cos(angle + bend) * length * 0.48,
            (random() - 0.5) * length * 0.55,
          ),
        );
      const c = b
        .clone()
        .add(
          new THREE.Vector3(
            Math.sin(angle - bend) * length * 0.52,
            Math.cos(angle - bend) * length * 0.52,
            (random() - 0.5) * length * 0.55,
          ),
        );
      limb(a, b, r);
      limb(b, c, r * 0.77);
      if (level > 0) {
        fork(c, angle * 0.69 + 0.23 + random() * 0.72, length * (0.55 + random() * 0.3), r * 0.59, level - 1);
        fork(c, angle * 0.53 - 0.22 - random() * 0.62, length * (0.58 + random() * 0.24), r * 0.53, level - 1);
        if (level > 2) fork(b, angle + (random() > 0.5 ? -1 : 1) * 1.03, length * 0.68, r * 0.44, level - 2);
      }
    }
    const base = new THREE.Vector3(x, elevation(x, z) - 0.13, z);
    fork(base, lean, height * 0.34, height * 0.067, depth);
    for (let i = 0; i < 7; i++) {
      const a = (i * tau) / 7;
      limb(
        base.clone().add(new THREE.Vector3(0, 0.73, 0)),
        base.clone().add(new THREE.Vector3(1.24 * Math.cos(a), -0.06, 1.24 * Math.sin(a))),
        height * 0.03,
      );
    }
  }
  for (const [x, z, h, lean] of [
    [-23.4, -28, 7, -0.21],
    [-10.3, -31.3, 8.9, 0.18],
    [32, -19, 11, -0.26],
    [-29, -6, 12, 0.26],
    [14, 19, 10, -0.3],
    [-12, 27, 15, -0.12],
    [39, 8, 9, 0.32],
  ]) {
    tree(x, z, h, (detailed ? 5 : 4) - (z > 0 ? 1 : 0), lean);
  }

  function fence(x, z, count, heading) {
    let prev;
    for (let i = 0; i < count; i++) {
      const a = heading + 0.46 * Math.sin(i * 0.31);
      x += 0.81 * Math.cos(a);
      z += 0.81 * Math.sin(a);
      const y = elevation(x, z),
        h = 1.25 + random() * 0.53;
      const post = place(unit, planks, x, y + h * 0.4, z, 0.23, h, 0.17);
      post.rotation.set(random() * 0.21, -a, (random() - 0.5) * 0.49);
      if (prev)
        for (const offset of [0.43, 0.95]) {
          const dir = new THREE.Vector3(x - prev.x, y - prev.y, z - prev.z);
          const rail = place(
            unit,
            bark,
            (x + prev.x) / 2,
            (y + prev.y) / 2 + offset,
            (z + prev.z) / 2,
            0.107,
            0.14,
            dir.length() + 0.15,
          );
          rail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.normalize());
        }
      prev = new THREE.Vector3(x, y, z);
    }
  }
  fence(-15.7, -22.2, 15, -0.16);
  fence(-30, -27, 11, 0.19);
  fence(25, -17, 17, 0.3);
  fence(-27, 9, 19, 0.82);
  fence(2, 22, 24, -0.33);
  for (let i = 0; i < 38; i++) {
    const z = -27.8 + i * 0.598,
      x = pathX(z);
    if (Math.hypot(x, z) < 8.46) continue;
    const step = place(stone, flag, x + random() * 0.18, elevation(x, z) - 0.037, z, 0.6 + random() * 0.27, 0.24, 0.4);
    const normal = new THREE.Vector3(
      elevation(x - 0.5, z) - elevation(x + 0.5, z),
      1,
      elevation(x, z - 0.5) - elevation(x, z + 0.5),
    );
    step.quaternion.setFromUnitVectors(up, normal.normalize());
    step.rotateY(-0.17 + random() * 0.83);
  }
  for (let i = 0; i < 94; i++) {
    const a = random() * tau,
      dist = 9.6 + random() * 26;
    const x0 = Math.cos(a) * dist,
      z0 = Math.sin(a) * dist;
    for (let j = 0; j < (detailed ? 6 : 3); j++) {
      const x = x0 + random() * 2,
        z = z0 + random();
      if (Math.hypot(x, z) < 9 || Math.abs(pathX(z) - x) < 1.5 || Math.hypot(x + 17, z + 32) < 7) continue;
      const r = 0.11 + random() ** 3 * 0.57;
      place(stone, rock, x, elevation(x, z), z, r * 1.4, r * 0.88, r).rotation.y = random() * 3;
    }
  }
  gravestones(landscape, elevation, detailed);
  nightLights(env, elevation, time, detailed);
  mergeStatic(landscape);
  const verge = pathX(-8.2) - 3.23;
  const flagArm = mailbox(env, verge, elevation(verge, -8.2), -8.2, detailed);

  // A single buffer of tapered tufts. Root height is fixed, wind changes
  // only the tips, with no matrix or per-blade work on the CPU during play.
  const count = detailed ? 24000 : 6800;
  const blades = new Float32Array(count * 27),
    shades = new Float32Array(count * 27);
  let cursor = 0;
  for (let i = 0; i < count; i++) {
    const a = tau * random(),
      r = 8.44 + random() ** 1.45 * 32;
    const x = r * Math.cos(a),
      z = r * Math.sin(a);
    if (z < -6 && z > -27 && Math.abs(pathX(z) - x) < 0.8) continue;
    const y = elevation(x, z) - 0.115,
      h = 0.2 + random() * 0.39;
    const shade = 0.24 + 0.43 * smoothstep(y, -2, 0.14) + 0.16 * Math.sin(x * 1.4 + z * 2.2);
    const light = (0.16 + random() ** 2 * 0.58) * shade;
    for (let j = 0; j < 3; j++) {
      const dx = x + random() * 0.34,
        dz = z + random() * 0.46,
        w = 0.019 + random() * 0.044;
      blades[cursor] = dx - w;
      blades[cursor + 1] = y;
      blades[cursor + 2] = dz;
      blades[cursor + 3] = dx + w;
      blades[cursor + 4] = y;
      blades[cursor + 5] = dz + 0.06;
      blades[cursor + 6] = dx + 0.04 + random() * 0.42;
      blades[cursor + 7] = y + h * (0.73 + random() * 0.6);
      blades[cursor + 8] = dz + 0.07;
      const base = 0.042 * shade;
      shades[cursor] = shades[cursor + 3] = 0.003;
      shades[cursor + 1] = shades[cursor + 4] = base;
      shades[cursor + 2] = shades[cursor + 5] = 0.012;
      shades[cursor + 6] = light * 0.24;
      shades[cursor + 7] = light * 0.66;
      shades[cursor + 8] = light * 0.084;
      cursor += 9;
    }
  }
  const tufts = new THREE.BufferGeometry();
  tufts.setAttribute('position', new THREE.BufferAttribute(blades.subarray(0, cursor), 3));
  tufts.setAttribute('color', new THREE.BufferAttribute(shades.subarray(0, cursor), 3));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    valleyMist(shader, time);
    scorchBlades(shader, impact);
    shader.uniforms.uWind = time;
    shader.uniforms.uWeather = weather;
    shader.vertexShader =
      'uniform vec4 uWeather; uniform float uWind;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      vec3 transformed = position;
      transformed.x += color.g*(.75*sin(uWind*1.6+position.x*.86+position.z*.39)+uWeather.w*(.74+.43*sin(position.x*.6-uWind*4.)));
    `,
      );
  };
  env.add(new THREE.Mesh(tufts, mat));
  return flagArm;
}
