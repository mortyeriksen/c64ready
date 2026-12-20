// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import * as THREE from 'three';

// File units, relative to the centre of the pole. The two exports share
// the window opening. Keep the cloth on its original transform for sway.
const CENTRE = -10.6, POLE_Z = -21.05, POLE_Y = 12.08;
const PLEATS = 6;
const hook = (side, u) => side * (8.56 - (4.11 + .16 * side) * u
  + .108 * Math.sin(11 * u + side) + .068 * Math.sin(18 * u));

function drapes(mesh, large) {
  const columns = PLEATS * (large ? 14 : 8);
  const rows = large ? 25 : 13;
  const vertices = [], colours = [], weave = [], indices = [];
  const flax = new THREE.Color(0xd89c61);
  const scale = mesh.scale.x;
  // Each ring supports a column of fabric. The header sags between rings,
  // the pleats relax down the drop and the doubled hem flares slightly.
  for (const side of [-1, 1]) {
    const height = side < 0 ? 11.62 : 11.75;
    const levels = [0, .022, .031];
    for (let j = 1; j < rows; j++) levels.push(.031 + .912 * j / rows);
    levels.push(.943, .953, .963, .978, .986, 1);
    for (const t of levels) {
      const head = Math.exp(-t * 13);
      const hem = t ** 5;
      const border = t === .953 || t === .978 ? .57 : t === .963 ? 1.12 : 1;
      for (let i = 0; i <= columns; i++) {
        const u = i / columns;
        const phase = u * PLEATS * Math.PI * 2;
        const wander = Math.sin(9 * u + side + 1.8 * t) + .55 * Math.sin(21 * u - 2.3 * t);
        const fold = phase + (1 - head) * (.53 * wander + .22 * Math.sin(phase + t * 3));
        const ridge = Math.sin(fold) + .21 * Math.sin(2 * fold) + .11 * Math.sin(3 * fold);
        const x = hook(side, u) + side * (.031 * head * Math.sin(phase)
          + t * (.1 * wander + .29 - .91 * u) + .08 * hem * (1 - 2 * u));
        const y = POLE_Y - .34 - height * t - .084 * head * (1 - Math.cos(phase))
          + .052 * t * wander + hem * (.049 * ridge + .084 * u ** 4);
        // The cloth clears the projecting sill, even at maximum sway.
        const z = POLE_Z + (.382 - .19 * head + .042 * t) * ridge
          + .098 * t * wander + .36 * t * t;
        const n = vertices.length / 3;
        vertices.push(x / scale, (y - mesh.position.y) / scale, (z - mesh.position.z) / scale);
        weave.push(2.2 * (side < 0 ? u : 1 - u), 4 * t);
        const shade = border * (.67 + .38 * ridge) * (1 - .32 * head);
        const rim = u ** 12 * (1 - head);
        colours.push(flax.r * shade, flax.g * shade + .07 * rim, flax.b * shade + .17 * rim);
        if (!i || !t) continue;
        const a = n - columns - 2, b = a + 1, c = n - 1;
        if (side < 0) indices.push(a, c, b, b, c, n);
        else indices.push(a, b, c, b, n, c);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(weave, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  mesh.geometry.dispose();
  mesh.geometry = geo;
}

// Replace the upholstered pelmet with one opaque batch. The blade profile
// has a rolled lip and a slightly bowed span between the two ladder tapes.
function fittings(large) {
  const positions = [], colours = [], indices = [];
  const colour = new THREE.Color();
  function point(x, y, z, hex) {
    positions.push(CENTRE + x, y, z);
    colour.setHex(hex);
    colours.push(colour.r, colour.g, colour.b);
  }
  function add(shape, x, y, z, hex, w = 1, h = 1, d = 1) {
    const p = shape.attributes.position;
    const start = positions.length / 3;
    for (let i = 0; i < p.count; i++) point(x + w * p.getX(i), y + h * p.getY(i), z + d * p.getZ(i), hex);
    for (const i of shape.index.array) indices.push(start + i);
  }
  const cube = new THREE.BoxGeometry();
  function box(x, y, z, w, h, d, hex) {
    add(cube, x, y, z, hex, w, h, d);
  }
  const oak = 0x965532, brass = 0xe5b46b;
  const pole = new THREE.CylinderGeometry(.135, .135, 18.48, 12).rotateZ(Math.PI / 2);
  const finial = new THREE.SphereGeometry(.278, 10, 7);
  const ring = new THREE.TorusGeometry(.227, .047, large ? 6 : 4, large ? 14 : 8).rotateY(Math.PI / 2);
  add(pole, 0, POLE_Y, POLE_Z, oak);
  for (const side of [-1, 1]) {
    add(finial, side * 9.28, POLE_Y, POLE_Z, oak);
    box(side * 8.88, POLE_Y - .1, -21.85, .14, .23, 1.74, oak);
    for (let i = 0; i <= PLEATS; i++) {
      const x = hook(side, i / PLEATS);
      add(ring, x, POLE_Y - .05, POLE_Z, brass);
      box(x, POLE_Y - .32, POLE_Z, .094, .23, .066, brass);
    }
  }

  const trim = 0xe2d6b9;
  box(0, 1.65, -22.12, 11.62, .26, .96, trim);
  box(0, 1.46, -22.14, 11.28, .15, .83, 0xa49477);
  box(0, 1.27, -22.31, 11.1, .24, .48, trim);
  box(0, 6.28, -22.51, .26, 8.9, .21, 0x9d9079);
  box(0, 6.28, -22.39, .15, 8.9, .07, trim);
  box(0, 10.54, -22.07, 10.41, .42, .62, trim);
  box(0, 10.72, -22.06, 10.48, .081, .7, 0xa99e88);
  box(0, 2.08, -22.06, 10.28, .21, .51, trim);

  const profile = [[-.27, .126, 0xb5b09f], [.11, .012, 0xb5afa3],
    [.247, -.09, 0xaba699], [.26, -.122, 0xd2cbbf]];
  for (let j = 0; j < 16; j++) {
    const height = 10.04 - j * .506;
    for (const x of [-5.12, -3.08, 0, 3.08, 5.12]) {
      const sag = x === 0 ? -.045 - .016 * Math.sin(j * 2) : 0;
      for (const [dz, dy, hex] of profile) {
        const i = positions.length / 3;
        point(x, height + dy + sag, -22.05 + dz, hex);
        if (x === -5.12 || dz === profile[0][0]) continue;
        const a = i - profile.length;
        indices.push(a - 1, a, i - 1, i - 1, a, i);
      }
    }
  }
  for (const x of [-3.08, 3.08]) {
    box(x, 6.22, -21.768, .091, 8.25, .029, 0xc3b599);
    box(x, 6.22, -22.34, .051, 8.25, .022, 0x887e69);
  }
  const pull = new THREE.CylinderGeometry(.047, .093, .29, 8);
  for (const [x, y] of [[3.36, 3.63], [3.45, 3.28]]) {
    box(x, (10.38 + y) / 2, -21.74, .026, 10.38 - y, .026, trim);
    add(pull, x, y, -21.74, oak);
  }
  for (const shape of [cube, pole, finial, ring, pull]) shape.dispose();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function fitWindow(room, large) {
  let curtain, pelmet, blinds;
  const swatch = new THREE.Color();
  room.traverse(mesh => {
    if (!mesh.isMesh) return;
    const { material, position, geometry } = mesh;
    const { color, uv1 } = geometry.attributes;
    if (position.z < -100 && material.emissiveMap && geometry.attributes.position.count === 4) {
      // Cool airglow behind the dark roofline. Keep the original star field.
      material.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
          #include <emissivemap_fragment>
          float horizon = smoothstep(.27, .65, vEmissiveMapUv.y);
          totalEmissiveRadiance *= .35;
          totalEmissiveRadiance += mix(vec3(.002,.004,.013), vec3(.012,.026,.058), horizon);`);
      };
    } else if (material.sheen && material.normalMap && color && position.z < -21) {
      if (uv1) pelmet = mesh;
      else curtain = mesh;
    } else if (position.z < -22 && color && geometry.index && !material.map) {
      for (let i = 0; i < color.count; i++) {
        if (swatch.fromBufferAttribute(color, i).getHex() === 0xaaa397) { blinds = geometry; break; }
      }
    }
  });
  if (!curtain || !pelmet || !blinds) return;
  // The original blind blades share a mesh with the corkboard.
  blinds.setIndex(Array.from(blinds.index.array).filter(i =>
    swatch.fromBufferAttribute(blinds.attributes.color, i).getHex() !== 0xaaa397));
  drapes(curtain, large);
  pelmet.geometry.dispose();
  pelmet.geometry = fittings(large);
  pelmet.position.set(0, 0, 0);
  pelmet.scale.setScalar(1);
  pelmet.material = new THREE.MeshStandardMaterial({
    vertexColors: true, side: THREE.DoubleSide, flatShading: true, roughness: .87,
  });
}

// Trace the reflected view ray to the desk plane and the warm ceiling
// light. Only the glass pixels pay for this, with no second scene render.
export function bedroomGlass(room, large) {
  const glow = new THREE.Color(0);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { crt: { value: glow } },
    defines: large ? { ROOM_REFLECTIONS: 1 } : {},
    vertexShader: `
      varying vec2 pane;
      varying vec3 incident;
      void main(){
        pane = uv;
        vec4 world = modelMatrix * vec4(position,1.);
        incident = world.xyz - cameraPosition;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      uniform vec3 crt;
      varying vec2 pane;
      varying vec3 incident;
      float noise2(vec2 xy) {
        vec3 p = fract(xy.xyx * vec3(.121,.097,.135));
        p += dot(p,p.yzx+17.8);
        return fract((p.x+p.y)*p.z);
      }
      void main(){
        vec2 uv = pane;
        vec2 edge = min(uv,1.-uv);
        float mist = 1. - smoothstep(0.,.105,min(edge.x,edge.y));
        float fog = mist * (.75 + .25 * noise2(floor(uv * 210.)));
        float streak = .5 + .5 * sin(uv.x * 95. + 2.*sin(uv.y*5.));
        float print = length((uv - vec2(.71,.29)) * vec2(1.,1.5));
        float mark = (1. - smoothstep(.012,.09,print)) * (.5 + .5 * sin(430.*print));
        float opacity = .046 + .105*fog + .009*streak + .036*mark;
        vec3 tint = vec3(.065,.118,.193);
        #ifdef ROOM_REFLECTIONS
          vec2 hit = vec2(-15.84,1.86) + uv * vec2(10.43,8.86)
                   + 22.5 * incident.xy / max(.01,-incident.z);
          vec2 lamp = hit - vec2(-6.79,3.95);
          float shade = 1. - smoothstep(.39,1.05,length(lamp * vec2(1.,.92)));
          float dome = 1. - smoothstep(.44,1.54,length(hit - vec2(-.2,15.43)));
          vec2 screen = max(abs(hit - vec2(0.,3.)) - vec2(1.68,1.36), 0.);
          tint += vec3(1.,.53,.18) * (shade * 1.7 + .22 * exp(-.24*dot(lamp,lamp)) + dome);
          tint += crt * (1. - smoothstep(0.,.74,length(screen)));
        #endif
        gl_FragColor = vec4(tint,opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(10.43,8.86), material);
  pane.position.set(-10.625,6.29,-22.624);
  room.add(pane);
  return pane;
}
