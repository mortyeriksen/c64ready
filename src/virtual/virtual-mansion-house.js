// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import * as THREE from 'three';
import { houseBase } from './virtual-mansion-hill.js';
import { mergeStatic } from './virtual-scene-common.js';

// Window timings share one draw. A light comes on after the impact and
// moves from the front rooms to the east wing, with pauses between floors.
function windowGlass(time, attic) {
  const material = new THREE.MeshStandardMaterial({ color: 0x1b2032, roughness: 0.24, emissive: 0x062124 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uClock = time;
    shader.uniforms.uAttic = attic;
    shader.vertexShader =
      `
      uniform float uClock;
      uniform vec2 uAttic;
      attribute vec3 room;
      varying vec4 vPane;
    ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      float t = mod(uClock, 71.) - room.x;
      float on = smoothstep(0., .34, t) * (1. - smoothstep(room.y - .5, room.y, t));
      vPane = room.x < 0. ? vec4(uv, uAttic) : vec4(uv, on, t-room.z);
    `,
      );
    shader.fragmentShader =
      'varying vec4 vPane;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
      vec2 p = vPane.xy;
      float curtain = smoothstep(.02,.19,min(p.x,1.-p.x)) * (.89+.11*cos(p.x*23.));
      float x = p.x - (vPane.w - 1.4) * .68 + .3;
      float head = length(vec2(x,(p.y-.64)*1.55));
      float shoulders = length(vec2(x,max(0.,p.y-.26)*1.2));
      float shadow = smoothstep(.09,.19,head) * smoothstep(.23,.38,shoulders);
      float glow = vPane.z * (.38+.62*curtain) * (.18+.82*shadow) * (.68+.32*p.y);
      totalEmissiveRadiance += glow * vec3(2.95,1.05,.18);
    `,
      );
  };
  return material;
}

// Front and right elevations, from ground floor to attic. Each pair gives
// the start and duration in seconds. Adjacent panes can share a room.
const sittingRoom = [42, 9];
const hallway = [6.6, 5.7];
const library = [13.1, 7.8];
const bedrooms = [27, 6.5];
const eastWing = [54, 8];
const rooms = [
  [
    [null, null, null, sittingRoom, sittingRoom],
    [[34, 6], null, hallway, hallway],
    [null, null, null, bedrooms, bedrooms],
  ],
  [
    [eastWing, eastWing],
    [library, library, null, [22, 3.6]],
    [bedrooms, null, [63, 4.6]],
  ],
];

// One pool of light reaches the sill and sloping roof below the active room.
// Coordinates are in the same house space as the merged wall and roof geometry.
const pools = [
  [hallway, 0.93, 3.95, 3.78],
  [library, 4.91, 3.95, 1.65],
  [rooms[1][1][3], 4.91, 3.95, -2.48],
  [bedrooms, 3.59, 6.3, 3.64],
  [rooms[0][1][0], -3.72, 3.95, 3.78],
  [sittingRoom, 2.79, 1.5, 3.78],
  [eastWing, 4.91, 1.5, 1.65],
  [rooms[1][2][2], 4.91, 6.3, -0.83],
];

export function windowSpill(glow, seconds) {
  const t = seconds % 71;
  glow.w = 0;
  for (let i = 0; i < pools.length; i++) {
    const pool = pools[i],
      room = pool[0],
      age = t - room[0];
    if (age < 0 || age >= room[1]) continue;
    const strength =
      THREE.MathUtils.smoothstep(age, 0, 0.34) * (1 - THREE.MathUtils.smoothstep(age, room[1] - 0.5, room[1]));
    glow.set(pool[1], pool[2], pool[3], strength);
    return;
  }
}

function finish(material, roof, glow, detailed, weather) {
  material.flatShading = true;
  material.customProgramCacheKey = () => 'mansion-' + roof + '-' + detailed;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindow = glow;
    shader.uniforms.uFront = weather;
    shader.vertexShader =
      'varying vec3 vHouse;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vHouse = position;
    `,
      );
    const surface = roof
      ? `
      vec2 tile = vec2((vHouse.x+vHouse.z)*2.7, vHouse.y*5.9);
      float row = floor(tile.y);
      tile.x += .5 * mod(row,2.);
      float n = patchNoise(floor(tile));
      float edge = fract(tile.y) - .09*n;
      float detail = 1.-smoothstep(.18,.95,fwidth(tile.x)+fwidth(tile.y));
      float joint = smoothstep(.0,.085,fract(tile.x)) * smoothstep(-.05,.12,edge);
      diffuseColor.rgb *= mix(1.,(.68+.68*n)*(.43+.72*joint),detail);
    `
      : `
      vec2 wood=vec2(vHouse.x+vHouse.z,vHouse.y)*vec2(12.,46.);
      float grit = patchNoise(floor(wood));
      float flake = smoothstep(.78,.99,grit)*smoothstep(.4,.8,patchNoise(floor(wood*.23)));
      diffuseColor.rgb *= .88+.24*grit;
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.29,.16,.09),flake*(1.-smoothstep(.6,2.,fwidth(wood.x))));
    `;
    shader.fragmentShader =
      `
      uniform vec4 uWindow;
      uniform vec4 uFront;
      varying vec3 vHouse;
      float patchNoise(vec2 p) {
        vec3 q=fract(vec3(p.xyx)*vec3(.1031,.11369,.13787));
        q+=dot(q,q.yzx+19.19);
        return fract((q.x+q.y)*q.z);
      }
    ` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
      #include <color_fragment>
      ${detailed ? surface : ''}
    `,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `
      vec3 delta = (vHouse - uWindow.xyz)*vec3(.75,1.54,.86);
      float pool = max(0.,1.-dot(delta,delta)*.32);
      totalEmissiveRadiance += vec3(.70,.23,.038)*pool*pool*uWindow.w;
      // Light widens down the steps as the door swings away.
      float reach = max(0.,vHouse.z-3.73);
      float beam = 1.-smoothstep(.45,.88,abs(vHouse.x+1.05)/(1.+reach*.19));
      float spread = smoothstep(3.5,3.97,vHouse.z)*(1.-smoothstep(1.22,1.8,vHouse.y));
      totalEmissiveRadiance += vec3(1.9,.65,.12)*uFront.z*beam*spread*exp(-reach*.51);

    `,
        );
  };
}

// The tower projects through the verandah roof. Each floor has its own
// overhanging skirt, with the two lit floors clear of the main roof.
export function mansion(env, detailed, time, glow, attic, weather) {
  const house = new THREE.Group();
  house.name = 'Edison mansion';
  house.position.set(-17, houseBase, -32);
  house.scale.setScalar(0.63);
  house.rotation.y = -0.24;
  env.add(house);
  const surface = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.76 });
  const timber = surface(0x56475c),
    ash = surface(0x827386),
    shade = surface(0x1b1427);
  const slate = surface(0x36315c),
    lead = surface(0x58526f),
    stone = surface(0x322943);
  const dark = surface(0x180f20),
    brass = surface(0xba8346);
  finish(timber, false, glow, detailed, weather);
  finish(ash, false, glow, detailed, weather);
  finish(lead, false, glow, detailed, weather);
  finish(slate, true, glow, detailed, weather);
  finish(stone, false, glow, detailed, weather);
  const glass = windowGlass(time, attic);
  const panes = new Map();
  function pane(room, delay) {
    const id = room ? room[0] + delay : 0;
    if (!panes.has(id)) {
      const geometry = unit.clone();
      const count = geometry.attributes.position.count;
      const timing = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
      for (let i = 0; i < count; i++) timing.setXYZ(i, room?.[0] ?? 72, room?.[1] ?? 1, delay);
      geometry.setAttribute('room', timing);
      panes.set(id, geometry);
    }
    return panes.get(id);
  }
  const lit = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.84, 0.07) });
  const candle = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.36, 0.7) });
  const unit = new THREE.BoxGeometry();
  const column = new THREE.CylinderGeometry(0.84, 1, 1, detailed ? 10 : 6);
  function put(parent, geo, mat, x, y, z, w = 1, h = 1, d = 1) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    parent.add(mesh);
    return mesh;
  }
  function group(x, y, z, angle = 0) {
    const node = new THREE.Group();
    node.position.set(x, y, z);
    node.rotation.y = angle;
    house.add(node);
    return node;
  }
  function box(node, mat, x, y, z, w, h, d) {
    return put(node, unit, mat, x, y, z, w, h, d);
  }
  // A square hip or an octagonal spire, with a flared drip edge.
  function roof(node, n, y, height, w, d, end) {
    const ring = (bottom, top, base, h, mat) => {
      const geo = new THREE.CylinderGeometry(top, bottom, h, n, 1, false, Math.PI / n);
      const radius = 0.5 / Math.cos(Math.PI / n);
      put(node, geo, mat, 0, base + h / 2, 0, w * radius, 1, d * radius);
    };
    ring(1, 1, y - 0.13, 0.13, shade);
    ring(1.015, 1.015, y, 0.06, ash);
    const mid = 0.68 + 0.32 * end;
    ring(1, mid, y + 0.06, height * 0.19, lead);
    ring(mid, end, y + 0.06 + height * 0.19, height * 0.81, slate);
    if (detailed) {
      for (let i = 1; i < height * 4; i++) {
        const fraction = i / (height * 4),
          r = mid + (end - mid) * fraction;
        ring(r + 0.012, r, y + 0.06 + height * (0.19 + 0.81 * fraction), 0.037, lead);
      }
    }
  }
  function sash(node, x, y, z, w, h, light = false, room = null, delay = 0) {
    box(node, shade, x, y, z, w + 0.21, h + 0.21, 0.15);
    put(node, light ? unit : pane(room, delay), light ? lit : glass, x, y, z + 0.095, w, h, 0.06);
    box(node, shade, x, y, z + 0.138, 0.054, h, 0.04);
    for (const dy of [-0.53, 0.53]) box(node, ash, x, y + h * dy, z + 0.09, w + 0.34, 0.086, 0.23);
    if (detailed || light || room) {
      for (const dy of [-0.19, 0.19]) box(node, shade, x, y + h * dy, z + 0.143, w, 0.055, 0.04);
      for (const dx of [-0.55, 0.55]) box(node, timber, x + w * dx, y, z + 0.121, 0.063, h, 0.06);
      box(node, lead, x, y + h * 0.56 + 0.06, z + 0.08, w + 0.16, 0.119, 0.16);
    }
  }
  // Stone cellar, clapboard walls and wraparound porch.
  box(house, stone, 0, -0.22, 0, 10, 2.25, 7.55);
  box(house, timber, 0, 4.44, 0, 9.55, 7.16, 7.1);
  box(house, shade, 0, 2.05, 0, 9.62, 2.37, 7.19);
  box(house, stone, 0, 0.36, 0, 12.37, 0.95, 9.98);
  box(house, ash, 0, 0.86, 0, 12.65, 0.16, 10.16);
  for (let i = 0; i < 6; i++) {
    const h = 0.94 - i * 0.154;
    box(house, stone, -1.06, h * 0.5 - 0.27, 5.21 + i * 0.36, 2.15, h + 0.54, 0.39);
    box(house, ash, -1.06, h, 5.21 + i * 0.36, 2.23, 0.07, 0.42);
  }
  for (let i = 0; i < 4; i++) {
    const side = i % 2,
      sign = i < 2 ? 1 : -1;
    const wall = group(side ? sign * 4.78 : 0, 0, side ? 0 : sign * 3.55, (i * Math.PI) / 2);
    const span = side ? 7.1 : 9.55;
    if (detailed)
      for (let j = 0; j < 25; j++) {
        box(wall, lead, 0, 3.52 + j * 0.177, 0, span, 0.028, 0.067);
      }
    for (const edge of [-1, 1]) {
      box(wall, ash, edge * (span * 0.5 - 0.08), 5.7, 0.06, 0.18, 4.49, 0.18);
    }
    const bays = side ? 4 : 5;
    for (let j = 0; j < bays; j++) {
      const x = (j - (bays - 1) * 0.5) * (side ? 1.65 : 1.86);
      for (let k = 0; k < 3; k++) {
        if (!i && (k ? j === 1 : j === 1 || j === 2)) continue;
        sash(
          wall,
          x,
          2.08 + k * 2.38,
          0.065,
          0.88,
          k === 0 ? 1.68 : 1.44,
          false,
          rooms[i]?.[k]?.[j],
          j && rooms[i]?.[k]?.[j] === rooms[i]?.[k]?.[j - 1] ? 2 : 0,
        );
      }
    }
    const columns = side ? 5 : 6;
    const spacing = side ? 2.34 : 2;
    for (let j = 0; j < columns + 1; j++) {
      const x = (j - columns * 0.5) * spacing;
      put(wall, column, ash, x, 2.07, 1.15, 0.096, 2.28, 0.096);
      box(wall, lead, x, 1.15, 1.15, 0.25, 0.58, 0.25);
      box(wall, ash, x, 3.04, 1.15, 0.34, 0.19, 0.34);
      if (j === columns || (i === 0 && j === 2)) continue;
      box(wall, ash, x + spacing * 0.5, 1.61, 1.15, spacing, 0.095, 0.11);
      if (detailed) {
        for (let b = 1; b < 8; b++) box(wall, timber, x + (spacing * b) / 8, 1.25, 1.15, 0.06, 0.67, 0.06);
        for (const dx of [-1, 1])
          box(wall, ash, x + spacing * 0.5 + dx * (spacing * 0.5 - 0.26), 2.96, 1.15, 0.083, 0.73, 0.11).rotation.z =
            dx * 0.89;
      }
    }
  }
  // The amber interior sits directly behind a solid, left-hinged door.
  const hinge = group(-1.78, 1.98, 3.77);
  hinge.name = 'Front door';
  box(house, lit, -1, 1.98, 3.63, 1.48, 2.02, 0.08);
  box(hinge, dark, 0.78, 0, 0, 1.56, 2.09, 0.11);
  for (const x of [0.425, 1.135]) for (const y of [-0.48, 0.48]) box(hinge, dark, x, y, 0.067, 0.59, 0.84, 0.052);
  put(hinge, new THREE.SphereGeometry(0.069, 8, 6), brass, 1.39, 0, 0.125);
  mergeStatic(hinge);
  for (const x of [-1.9, -0.1]) {
    box(house, ash, x, 2, 3.78, 0.14, 2.19, 0.23);
    box(house, brass, x, 2.32, 3.99, 0.23, 0.62, 0.16);
    box(house, candle, x, 2.33, 4.12, 0.16, 0.38, 0.13);
  }
  roof(house, 4, 3.25, 0.48, 13.23, 10.67, 0.64);
  roof(house, 4, 5.65, 0.28, 10.64, 8.32, 0.8);
  roof(house, 4, 8.02, 1.92, 10.91, 8.62, 0.46);
  const turret = group(-1.94, 0, 3.16);
  for (let i = 0; i < 4; i++) {
    const base = 3.43 + i * 2.12,
      r = i === 3 ? 1.04 : 1.21;
    put(turret, new THREE.CylinderGeometry(r, r, 2.23, 8, 1, false, Math.PI / 8), timber, 0, base + 1.03, 0);
    for (let k = 0; k < 8; k++) {
      const panel = new THREE.Group();
      panel.rotation.y = (k * Math.PI) / 4;
      turret.add(panel);
      sash(panel, 0, base + 1.05, 0.918 * r, r * 0.54, i === 3 ? 0.94 : 1.37, i >= 2);
    }
    if (i < 3) roof(turret, 8, base + 2, 0.33, 2.91, 2.91, 0.72);
  }
  roof(turret, 8, 11.72, 2.23, 3, 3, 0.025);
  put(turret, column, brass, 0, 14.26, 0, 0.048, 1.55, 0.048);
  box(turret, brass, 0, 14.57, 0, 0.65, 0.068, 0.06);
  // Dormer gables and chimney pots break the silhouette on all sides.
  for (const [x, z, a] of [
    [-3.71, 3.14, 0],
    [2.44, 3.14, 0],
    [4.06, -1.5, 1.57],
    [4.06, 1.25, 1.57],
    [-4, 0, -1.57],
    [0, -3.2, Math.PI],
  ]) {
    const dormer = group(x, 0, z, a);
    box(dormer, timber, 0, 8.54, -0.43, 1.38, 1.21, 1.68);
    // The front dormer beside the tower responds to 1541 activity.
    const driveWindow = a === 0 && x > 0;
    sash(dormer, 0, 8.64, 0.39, driveWindow ? 0.88 : 0.68, 0.83, false, driveWindow ? [-1, 0] : null);
    for (const s of [-1, 1]) box(dormer, lead, s * 0.47, 9.39, -0.29, 1.43, 0.15, 2.1).rotation.z = -s * 0.75;
    put(dormer, new THREE.CylinderGeometry(0.78, 0.78, 1.49, 3), shade, 0, 9.15, -0.37).rotation.x = Math.PI / 2;
  }
  for (const x of [-3.57, 1.29, 3.76]) {
    const z = x > 2 ? -2.4 : -0.2;
    box(house, stone, x, 9.31, z, 0.61, 2.72, 0.67);
    box(house, ash, x, 10.64, z, 0.81, 0.17, 0.82);
    for (const dx of [-0.16, 0.16]) put(house, column, brass, x + dx, 10.91, z, 0.129, 0.45, 0.129);
  }
  box(house, shade, 0, 10, 0, 5.04, 0.25, 3.97);
  for (const s of [-1, 1]) {
    box(house, lead, 0, 10.53, s * 1.93, 5.04, 0.069, 0.07);
    box(house, lead, s * 2.44, 10.53, 0, 0.069, 0.069, 3.87);
    for (let i = -7; i <= 7; i++) {
      put(house, column, lead, i * 0.35, 10.37, s * 1.93, 0.034, i % 7 === 0 ? 1.3 : 0.68, 0.034);
      if (detailed) put(house, column, lead, s * 2.44, 10.37, i * 0.27, 0.032, 0.68, 0.032);
    }
  }
  // Conservatory on the far side of the house.
  const wing = group(5.97, 0, -2.4);
  box(wing, stone, 0, 0.08, 0, 4.1, 1.45, 4.91);
  box(wing, timber, 0, 2.02, 0, 3.98, 2.44, 4.65);
  for (const x of [-1.23, 0, 1.23]) sash(wing, x, 1.99, 2.31, 0.83, 1.54);
  const end = group(7.97, 0, -2.4, Math.PI / 2);
  for (const z of [-1.46, 0, 1.46]) sash(end, z, 1.99, 0, 1, 1.54);
  roof(wing, 4, 3.24, 1.59, 5.03, 5.67, 0.16);
  // A low amber pool under the porch, confined to the entrance.
  if (detailed) {
    const scale = house.scale.x * env.scale.x;
    const lamp = new THREE.PointLight(0xffa95b, 3.5 * scale * scale, 3.5 * scale);
    lamp.position.set(-1, 2.53, 4.72);
    house.add(lamp);
  }
  mergeStatic(house, [hinge]);
  const groups = [];
  house.traverse((node) => {
    if (node.isGroup && node !== house) groups.push(node);
  });
  for (const node of groups.reverse()) if (!node.children.length) node.removeFromParent();
  return hinge;
}
