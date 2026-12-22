// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import * as THREE from 'three';
import { addBedroomProps } from './virtual-bedroom-props.js';

// All positions below are in the bedroom file's local space, before the viewer
// scales the room to the machine. The two exports share the same desk and props.

// Retain the original artwork and lightmap coordinates while bending the
// paper. Each printed face has four corners, including the stacked issues
// batched together in the magazine pile.
function curlPaper(mesh, poster) {
  const src = mesh.geometry;
  const { position, normal, uv, uv1 } = src.attributes;
  const points = [], tex = [], light = [], indices = [];
  const grid = poster ? [0, .045, .11, .24, .5, .76, .89, .955, 1] : [0, .06, .12, .88, .94, 1];
  const n = grid.length;
  for (let start = 0; start < position.count; start += 4) {
    const corners = [];
    for (let i = start; i < start + 4; i++) {
      corners[Math.round(uv.getX(i)) + 2 * Math.round(uv.getY(i))] = i;
    }
    if (corners.filter(i => i !== undefined).length !== 4) return;
    const [a, b, c] = corners;
    const origin = new THREE.Vector3().fromBufferAttribute(position, a);
    const across = new THREE.Vector3().fromBufferAttribute(position, b).sub(origin);
    const up = new THREE.Vector3().fromBufferAttribute(position, c).sub(origin);
    const face = new THREE.Vector3().fromBufferAttribute(normal, a);
    const reverse = across.clone().cross(up).dot(face) < 0;
    for (const v of grid) for (const u of grid) {
      const index = points.length / 3;
      const corner = Math.max(0, 1 - (1 - u + (poster ? v : 1 - v)) / .15);
      const lift = poster
        ? .22 * corner ** 2 + .11 * (1 - u) ** 9 * (1 - v) ** 6 + .035 * Math.sin(6 * u) * (1 - v)
        : .19 * corner;
      const p = origin.clone().addScaledVector(across, u).addScaledVector(up, v)
        .addScaledVector(face, lift / mesh.scale.x);
      points.push(p.x, p.y, p.z);
      tex.push(u, v);
      for (let k = 0; uv1 && k < 2; k++) {
        const base = uv1.getComponent(a, k);
        light.push(base + (uv1.getComponent(b, k) - base) * u + (uv1.getComponent(c, k) - base) * v);
      }
      if (u === 0 || v === 0) continue;
      const left = index - 1, below = index - n, diagonal = below - 1;
      if (reverse) indices.push(diagonal, left, below, below, left, index);
      else indices.push(diagonal, below, left, below, index, left);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2));
  if (uv1) geo.setAttribute('uv1', new THREE.Float32BufferAttribute(light, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  mesh.geometry = geo;
  src.dispose();
}

// Atlas coordinates are given in the large sheet's pixels. The smaller
// sheet has identical proportions. The plane's v increases upwards.
function wallPrint(mesh, atlas, x, y, width, height) {
  const { uv } = mesh.geometry.attributes;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (x + width * uv.getX(i)) / 1280, (y + height * (1 - uv.getY(i))) / 2560);
  }
  const m = mesh.material;
  m.map?.dispose();
  m.map = atlas;
  m.color.setHex(0xffffff);
  m.roughness = .68;
}

function moviePrint(mesh, atlas, tile) {
  curlPaper(mesh, true);
  if (!atlas) return;
  wallPrint(mesh, atlas, tile % 2 * 640 + 6, Math.floor(tile / 2) * 896 + 9, 628, 878);
  mesh.userData.moviePrint = true;
}

function boardPrint(mesh, atlas) {
  const { x, y } = mesh.position;
  if (y > 7) {
    const column = x < .6 ? 0 : x < 2.6 ? 1 : 2;
    wallPrint(mesh, atlas, 13 + column * 426, 1807, 402, 478);
    mesh.material.roughness = .38;
  } else {
    wallPrint(mesh, atlas, x < 3.5 ? 13 : 653, 2315, 614, 209);
    mesh.material.roughness = .93;
  }
  mesh.userData.boardPrint = true;
}

// The frame, blinds and cork share a vertex-colour batch. Give just the
// cork a repeating, mipmapped grain. The other faces sample a white texel.
function corkGrain(mesh) {
  const { color, uv } = mesh.geometry.attributes;
  const swatch = new THREE.Color();
  const coords = new Float32Array(uv.count * 2).fill(.5 / 128);
  let found = false;
  for (let i = 0; i < uv.count; i++) {
    if (swatch.fromBufferAttribute(color, i).getHex() !== 0xb98a49) continue;
    coords[i * 2] = uv.getX(i) * 6;
    coords[i * 2 + 1] = uv.getY(i) * 4;
    found = true;
  }
  if (!found) return;
  const data = new Uint8Array(128 * 128 * 4);
  let seed = 1984;
  for (let i = 0; i < data.length; i += 4) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const grain = i === 0 ? 255 : 255 - Math.round(190 * (seed / 4294967296) ** 3);
    data[i] = data[i + 1] = data[i + 2] = grain;
    data[i + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, 128, 128);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = texture.needsUpdate = true;
  mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(coords, 2));
  mesh.material.map = texture;
}

function overBed(room, atlas) {
  const poster = new THREE.Mesh(new THREE.PlaneGeometry(6.48, 9.24), new THREE.MeshStandardMaterial());
  // This new sheet has no baked UVs. Give it the diffuse bounce of the
  // neighbouring wall, modulated by the actual ink on the page.
  poster.material.emissiveMap = atlas;
  poster.material.emissive.setHex(0x393038);
  poster.rotation.y = Math.PI / 2;
  poster.position.set(-20.036, 6.45, -13.3);
  poster.castShadow = poster.receiveShadow = true;
  moviePrint(poster, atlas, 3);
  room.add(poster);
  return poster;
}

// Würzburg, 28 November 1981. Photo of the tour poster from EIL, KRAPOKR827593.
// https://eil.com/shop/moreinfo.asp?catalogid=827593
function onDoor(room, map) {
  const height = 6.5;
  const paper = new THREE.PlaneGeometry(height * map.image.width / map.image.height, height);
  const poster = new THREE.Mesh(paper, new THREE.MeshStandardMaterial({
    map, emissiveMap: map, emissive: 0x67514a, roughness: .8,
  }));
  // Face the room and keep the lifted bottom corners clear of the open door.
  poster.position.set(21.73, 5.90, 13.42);
  poster.rotation.y = THREE.MathUtils.degToRad(-130);
  poster.translateZ(.055);
  curlPaper(poster, true);
  const { uv } = poster.geometry.attributes;
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  poster.receiveShadow = poster.castShadow = true;
  room.add(poster);
  return poster;
}

// Refine the pillow in the mattress batch without changing the UV islands.
// A shallow hollow compresses the filling and pulls creases in from the welt.
function pillow(mesh, large) {
  const src = mesh.geometry;
  const { position, uv, uv1, color } = src.attributes;
  const points = [], tex = [], light = [], colours = [], indices = [];
  const s = mesh.scale.x;
  const offsets = mesh.position;
  const cotton = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    points.push(position.getX(i), position.getY(i), position.getZ(i));
    cotton.fromBufferAttribute(color, i);
    colours.push(cotton.r, cotton.g, cotton.b);
    tex.push(uv.getX(i), uv.getY(i));
    light.push(uv1.getX(i), uv1.getY(i));
  }
  const edges = new Map();
  function midpoint(a, b) {
    const key = Math.min(a, b) * position.count + Math.max(a, b);
    if (edges.has(key)) return edges.get(key);
    const index = points.length / 3;
    for (const array of [points, colours, tex, light]) {
      const n = array === tex || array === light ? 2 : 3;
      for (let k = 0; k < n; k++) array.push((array[a * n + k] + array[b * n + k]) * .5);
    }
    edges.set(key, index);
    return index;
  }
  const faces = src.index.array;
  for (let i = 0; i < faces.length; i += 3) {
    const a = faces[i], b = faces[i + 1], c = faces[i + 2];
    const x = position.getX(a) * s;
    if (large && Math.abs(x) < 2.15) {
      const ab = midpoint(a, b), bc = midpoint(b, c), ca = midpoint(c, a);
      indices.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
    } else indices.push(a, b, c);
  }
  for (let i = 0; i < points.length; i += 3) {
    const x = points[i] * s + offsets.x + 14.81;
    const y = points[i + 1] * s + offsets.y;
    const z = points[i + 2] * s + offsets.z + 17.3;
    if (Math.abs(x) > 2.1 || Math.abs(z) > 1.45) continue;
    const top = THREE.MathUtils.smoothstep(y, -1.56, -.96);
    const hollow = Math.exp(-1.43 * (x + .28) ** 2 - 2.9 * (z - .04) ** 2);
    const crease = Math.sin(12 * x + 2 * z + Math.sin(5 * z)) * z * z;
    const edge = Math.exp(-(((y + 1.35) / .08) ** 2));
    points[i] += (.05 * z + .012 * edge * x) / s;
    points[i + 2] += (.017 * edge * z + .025 * Math.sin(5 * x)) / s;
    points[i + 1] += (top * (-.37 * hollow + .052 * crease + .054 * Math.sin(4 * x + z))
      - .065 * (y + 1.92) + .021 * Math.sin(4 * x + 2 * z) * edge) / s;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2));
  geo.setAttribute('uv1', new THREE.Float32BufferAttribute(light, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  mesh.geometry = geo;
  src.dispose();
  mesh.material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 cotton;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      cotton = position * 7.844 + vec3(0., -.64, 5.47);`);
    shader.fragmentShader = 'varying vec3 cotton;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float seam = abs(cotton.y + .037 - .021 * sin(4. * cotton.x + 2. * cotton.z));
      float stitch = cos(81. * cotton.x + 76. * cotton.z);
      diffuseColor.rgb *= 1. - (.37 + .13 * stitch) * (1. - smoothstep(.01,.046,seam));
      float contact = max(abs(cotton.x) / 2., abs(cotton.z) / 1.29);
      diffuseColor.rgb *= 1. - .66 * (1. - smoothstep(.76,1.11,contact)) * (1. - smoothstep(-.6,-.26,cotton.y));`);
  };
}

function quiltSeam(shader) {
  shader.vertexShader = 'varying vec2 quilt;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    quilt = uv;`);
  shader.fragmentShader = 'varying vec2 quilt;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
    #include <color_fragment>
    vec2 hem = min(quilt + vec2(0.,1.5), vec2(2.2,1.) - quilt);
    float dist = min(hem.x, hem.y);
    float thread = smoothstep(.002, .005, abs(dist - .027));
    diffuseColor.rgb *= .74 + .26 * smoothstep(.0,.012,dist);
    diffuseColor.rgb += (.085 + .065 * sin((quilt.x + quilt.y) * 442.)) * (1. - thread);`);
}

function wrinkle(geo) {
  const { position: packed, uv } = geo.attributes;
  // A loose edge can extend beyond the signed-normalized export bounds.
  const position = new THREE.BufferAttribute(new Float32Array(3 * packed.count), 3);
  for (let i = 0; i < packed.count; i++) position.setXYZ(i, packed.getX(i), packed.getY(i), packed.getZ(i));
  geo.setAttribute('position', position);
  for (let i = 0; i < position.count; i++) {
    const x = uv.getX(i), z = uv.getY(i);
    // Keep the cassette player and headphones resting on the bed.
    const weight = THREE.MathUtils.smoothstep(z, -.95, -.32);
    const fold = Math.sin(17 * x + 3 * Math.sin(z * 3) + 2 * z) * Math.sin(6 * z - x);
    const loose = THREE.MathUtils.smoothstep(z, .36, .98);
    const tension = Math.exp(-(((x - 1.67 + .19 * z) / .19) ** 2));
    position.setY(i, position.getY(i) + weight * (.031 * fold + .011 * Math.sin(24 * z + x * 4)
      + .023 * tension * Math.sin(9 * z + 3 * x) - .018 * loose));
    position.setZ(i, position.getZ(i) + loose * (.033 * Math.sin(4 * x) + .012 * Math.sin(17 * x)));
  }
  // Accumulate face normals in float precision. The cloth's signed-byte
  // normals round the short cross products of adjacent folds down to zero.
  geo.deleteAttribute('normal');
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
}

// The burgundy sleeve is under the black disk. Lift the exposed lip and
// keep its thickness and label end intact.
function bendSleeve(mesh) {
  const { position, color } = mesh.geometry.attributes;
  const colour = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    if (colour.fromBufferAttribute(color, i).getHex() !== 0x6a1c2a) continue;
    const x = mesh.position.x + mesh.scale.x * position.getX(i);
    const z = mesh.position.z + mesh.scale.z * position.getZ(i);
    if (x < 6.4 && x > 5.8 && z > 1.9 && z < 3.1) {
      position.setY(i, position.getY(i) + (z < 2.5 ? .074 : .021) / mesh.scale.y);
    }
  }
}

// The score slip uses the lower strip of the desk print atlas.
function scoreSlip(room, print) {
  const geometry = new THREE.PlaneGeometry(1.74, .78, 10, 3);
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < uv.count; i++) {
    const x = uv.getX(i), y = uv.getY(i);
    position.setZ(i, .055 * x ** 8 * y ** 3 + .025 * (1 - x) ** 7 + .008 * Math.sin(x * 8));
    uv.setXY(i, (10 + 540 * x) / 1024, (880 + 134 * (1 - y)) / 1024);
  }
  geometry.computeVertexNormals();
  const sheet = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    map: print, roughness: .93, side: THREE.DoubleSide,
  }));
  sheet.rotation.set(-Math.PI / 2, 0, -.148);
  sheet.position.set(4.32, .079, 3.15);
  sheet.receiveShadow = sheet.castShadow = true;
  room.add(sheet);

  // The newsagent's date and price cover the masthead's date on the
  // uppermost issue. The narrow print strip runs down the atlas's right edge.
  const sticker = new THREE.PlaneGeometry(.81, .142);
  const coords = sticker.attributes.uv;
  for (let i = 0; i < coords.count; i++) {
    coords.setXY(i, (927 + 72 * coords.getY(i)) / 1024, (22 + 388 * coords.getX(i)) / 1024);
  }
  const price = new THREE.Mesh(sticker, sheet.material);
  price.rotation.x = -Math.PI / 2;
  price.position.set(-12.79, -5.489, -2.135);
  price.receiveShadow = true;
  room.add(price);
}

// Build one indexed batch for the socket block, its lead and the skyline.
// The buildings are beyond the window and must not block the moon's light.
function scenery(room) {
  const positions = [], colours = [], indices = [];
  const colour = new THREE.Color();
  function vertex(x, y, z, hex) {
    positions.push(x, y, z);
    colour.setHex(hex);
    colours.push(colour.r, colour.g, colour.b);
  }
  function box(x, y, z, w, h, d, hex) {
    const i = positions.length / 3;
    for (const dz of [-1, 1]) for (const dy of [-1, 1]) for (const dx of [-1, 1]) {
      vertex(x + dx * w / 2, y + dy * h / 2, z + dz * d / 2, hex);
    }
    for (const k of [0,2,1,1,2,3,4,5,6,6,5,7,0,1,4,4,1,5,2,6,3,3,6,7,0,4,2,2,4,6,1,3,5,3,7,5]) indices.push(i + k);
  }
  for (const y of [4.59, 9.91]) box(2.25, y, -22.31, 8.29, .14, .19, 0xb87a46);
  for (const x of [-1.82, 6.32]) box(x, 7.25, -22.31, .14, 5.18, .19, 0xa46838);
  const pin = new THREE.SphereGeometry(.052, 10, 6);
  for (const [x, y, hex] of [[-.39, 8.65, 0xe94127], [1.69, 8.89, 0xf6bf3b], [3.66, 8.48, 0x1c759e],
    [2.16, 6.12, 0xd33417], [4.7, 6.35, 0xf5e7c9]]) {
    const start = positions.length / 3, p = pin.attributes.position;
    for (let i = 0; i < p.count; i++) vertex(x + p.getX(i), y + p.getY(i), -22.226 + p.getZ(i), hex);
    for (const i of pin.index.array) indices.push(start + i);
  }
  pin.dispose();
  // The two existing plugs point towards +X. Recess the sockets in the
  // side of the ivory extension block so both sets of pins disappear.
  box(4.68, .271, -4.71, .68, .41, 2.28, 0xd9ca9f);
  box(4.68, .23, -4.71, .691, .027, 2.291, 0x746349);
  for (const [x, z] of [[4.05, -5.51], [4.21, -4.53]]) {
    box((4.36 + x) / 2, .219, z, 4.36 - x, .31, .51, 0xb9aa8b);
    box(x, .198, z, .025, .259, .425, 0x453d32);
  }
  box(4.68, .49, -3.86, .29, .05, .32, 0x402d25);
  box(4.68, .53, -3.86, .22, .045, .25, 0x9c2417);
  box(4.68, .558, -3.8, .025, .018, .064, 0xffca8a);
  for (const z of [-5.68, -4.91, -4.16]) box(4.68, .48, z, .056, .018, .056, 0x827768);
  // The switch is on the latch side of the landing door. The short oak
  // threshold sits above the carpet, with staggered joints at the jambs.
  box(19.874, 3.58, 8.12, .16, .81, .76, 0x765433);
  box(19.788, 3.58, 8.12, .084, .77, .719, 0xe4c987);
  box(19.72, 3.58, 8.12, .071, .53, .43, 0x554428);
  box(19.68, 3.58, 8.12, .062, .493, .387, 0xffe7b3);
  box(19.643, 3.466, 8.12, .044, .24, .38, 0xecd59a);
  for (const z of [7.83, 8.41]) box(19.74, 3.58, z, .02, .04, .04, 0x5e452d);
  for (let i = 0; i < 3; i++) {
    const x = 19.79 + .24 * i;
    box(x, -5.75 + .009 * i, 12.72, .235, .098, 6.42, [0x88512c, 0x9f663d, 0x75492e][i]);
    for (const z of [9.71, 15.72]) box(x, -5.693 + .009 * i, z, .028, .012, .03, 0x503321);
  }
  // Draw all leads into the same batch. A lead rests one radius above
  // the desk or carpet and bends under its weight past the back edge.
  function cable(path, radius, steps, hex) {
    const line = new THREE.CatmullRomCurve3(path.map(p => new THREE.Vector3(...p)));
    const tube = new THREE.TubeGeometry(line, steps, radius, 6, false);
    const start = positions.length / 3, attr = tube.attributes.position;
    for (let i = 0; i < attr.count; i++) vertex(attr.getX(i), attr.getY(i), attr.getZ(i), hex);
    for (const i of tube.index.array) indices.push(start + i);
    tube.dispose();
  }
  cable([
    [-7.59,.19,-4.12], [-7.73,.102,-4.61], [-7.84,.099,-5.3], [-7.75,.095,-5.85],
    [-7.71,.03,-5.97], [-7.67,-.33,-6.15], [-7.23,-1.66,-6.41], [-5.1,-3.43,-6.51],
    [-1.6,-4.2,-6.49], [1.73,-3.6,-6.55], [4.3,-1.73,-6.34], [4.64,-.32,-6.17],
    [4.64,.02,-5.99], [4.64,.16,-5.85], [4.64,.22,-5.76],
  ], .033, 66, 0x413329);
  box(4.64, .229, -5.828, .258, .242, .212, 0x5d4d3f);
  // Wire stays meet at the lamp holder under the upper binding.
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3;
    cable([[-6.79, 4.42, -.13], [-6.79 + .27 * Math.cos(a), 4.61, -.13 + .27 * Math.sin(a)]],
      .012, 2, 0x775032);
  }
  cable([
    [5, .25, -4.97], [5.48, .14, -4.97], [5.86, .11, -5.53],
    [5.72, .06, -6.13], [5.52, -1.4, -6.41], [5.58, -5.09, -6.57],
    [5.86, -5.65, -6.72], [6.18, -5.72, -6.83], [7.12, -5.72, -7],
    [11.8, -5.72, -5.7], [17.1, -5.72, -6.1], [18.8, -5.72, -5.57],
    [19.14, -5.64, -5.41], [19.49, -4.65, -5.42],
  ], .043, 94, 0x877968);
  box(19.86, -4.65, -5.42, .18, .72, .72, 0xd9ca9f);
  box(19.61, -4.65, -5.42, .36, .35, .35, 0x978c75);
  for (const [x, y, z] of [[-45, 9, -76], [-32, 7, -72], [-18, 10, -75], [-4, 6, -70]]) {
    box(x, y / 2 - 4.5, z, 12, y + 9, 7, 0x151d33);
    const i = positions.length / 3;
    vertex(x - 7, y, z + 3.6, 0x0a1328);
    vertex(x + 7, y, z + 3.6, 0x0a1328);
    vertex(x, y + 4.5, z + 3.6, 0x0a1328);
    indices.push(i, i + 1, i + 2);
    box(x + 3, y + 3, z, 1.1, 3.5, 1.5, 0x141a2c);
    for (const dx of [-3, 3]) {
      box(x + dx, y - 2.4, z + 3.55, 2.3, 2.6, .08, 0x101831);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const batch = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: .74, flatShading: true,
  }));
  batch.receiveShadow = true;
  room.add(batch);
}

// A clock texture replaces the original fixed display. Reuse the date and
// canvas and only upload new digits when the local minute changes.
const DIGITS = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111];
const SEGMENTS = [[5,0,31,5], [36,5,5,27], [36,36,5,27], [5,63,31,5], [0,36,5,27], [0,5,5,27], [5,31,31,5]];
function clockFace(mesh) {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 96;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = mesh.material;
  material.emissiveMap?.dispose();
  material.emissiveMap = texture;
  material.emissiveIntensity = 2.7;
  const clock = { ctx, texture, date: new Date(), minute: -1, next: 0 };
  updateClock(clock);
  return clock;
}

export function updateClock(clock) {
  const { ctx, date } = clock;
  const minutes = date.getHours() * 60 + date.getMinutes();
  if (clock.minute === minutes) return;
  clock.minute = minutes;
  ctx.fillStyle = '#090101';
  ctx.fillRect(0, 0, 256, 96);
  ctx.fillStyle = '#ff3210';
  ctx.fillRect(125, 32, 6, 6);
  ctx.fillRect(125, 58, 6, 6);
  let digits = date.getHours() * 100 + date.getMinutes();
  for (let i = 3; i >= 0; i--) {
    const mask = DIGITS[digits % 10];
    for (let s = 0; s < 7; s++) {
      const seg = SEGMENTS[s];
      ctx.fillStyle = (mask & (1 << s)) ? '#ff3210' : '#270605';
      ctx.fillRect(18 + 52 * i + (i > 1 ? 23 : 0) + seg[0], 14 + seg[1], seg[2], seg[3]);
    }
    digits = Math.floor(digits / 10);
  }
  clock.texture.needsUpdate = true;
}

// Deform the cloth and wax on the GPU. Neither changes the silhouette of
// a cached shadow enough to justify re-rendering the room's shadow maps.
function sway(shader, time, wax) {
  shader.uniforms.roomTime = time;
  const motion = wax ? `
    float bubble = smoothstep(0.35, 0.68, position.y);
    transformed.y += bubble * (0.37 * sin(roomTime * 0.31) - 0.16);
    transformed.x += bubble * 0.042 * sin(roomTime * 0.42);
    transformed.y += (1.0 - bubble) * 0.09 * sin(roomTime * 0.37 + position.y * 4.0);
  ` : `
    float hem = 1.0 - smoothstep(-0.62, 0.56, position.y);
    transformed.z += hem * 0.012 * sin(1.18 * roomTime + position.x * 7.0 + position.y * 2.0);
    transformed.x += hem * 0.004 * sin(0.83 * roomTime + position.y * 4.0);
  `;
  shader.vertexShader = 'uniform float roomTime;\n' + shader.vertexShader
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + motion);
}

function dust(room, time) {
  const geometry = new THREE.BufferGeometry();
  const points = [];
  for (let i = 0; i < 144; i++) {
    const u = (i * .618034) % 1, r = Math.sqrt((i * .414214) % 1), angle = i * 2.4;
    const x = r * Math.cos(angle), z = r * Math.sin(angle);
    if (i < 96) points.push(-10.6 + u * .66 + x * 2.3, 6.3 - u * 5.58, -22.4 + u * 6.24 + z * 2.3);
    else points.push(-6.8 + x * 1.65, .25 + u * 2.9, -.13 + z * 1.65);
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const motes = new THREE.Points(geometry, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { roomTime: time },
    vertexShader: `
      uniform float roomTime;
      varying vec3 glow;
      void main() {
        float phase = position.x * 6.7 + position.z * 1.5;
        vec3 p = position + vec3(.15 * sin(roomTime * .45 + phase), .18 * cos(roomTime * .32 + phase), 0.);
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(25. / -mv.z, 1., 3.);
        glow = (p.z < -8. ? vec3(.57,.76,1.) : vec3(1.,.61,.26)) * (.08 + .065 * sin(phase + roomTime));
      }`,
    fragmentShader: `
      varying vec3 glow;
      void main() { gl_FragColor = vec4(glow, 1. - smoothstep(.05, .5, length(gl_PointCoord - .5))); }`,
  }));
  room.add(motes);
  return motes;
}

// A passing car briefly lights the plaster through the blinds. The sweep
// only touches ceiling pixels, with no extra lights or render targets.
function headlights(shader, time) {
  shader.uniforms.roomTime = time;
  shader.vertexShader = 'varying vec2 ceiling;\n' + shader.vertexShader
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nceiling = position.xy;');
  shader.fragmentShader = 'varying vec2 ceiling; uniform float roomTime;\n' + shader.fragmentShader
    .replace('#include <opaque_fragment>', `
      float pass = mod(roomTime + 21., 49.);
      if (pass < 4.) {
        float x = ceiling.x - pass * .68 + 1.48 + .35 * ceiling.y;
        float slit = .76 + .24 * sin(55. * ceiling.y + 3. * x);
        float beams = exp(-25. * x*x) + exp(-25. * (x-.31)*(x-.31));
        outgoingLight += vec3(.065,.047,.024) * beams * slit * (1. - smoothstep(-.42,.6,ceiling.y));
      }
      #include <opaque_fragment>`);
}

export function dressBedroom(room, markers, { print, cinema, kraftwerk, denim }, large, unitsPerMetre) {
  const time = { value: 0 };
  const motion = large && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const state = { time, clock: null, dust: null };
  const clock = markers.get('clock')?.position, lava = markers.get('lava')?.position;
  room.traverse(mesh => {
    if (!mesh.isMesh) return;
    const { geometry, material: m, position: p } = mesh;
    const { position, uv1, color } = geometry.attributes;
    if (position.count === 4 && !uv1 && clock && p.distanceTo(clock) < 1 && m.emissiveMap) {
      state.clock = clockFace(mesh);
    } else if (m.sheen && m.normalMap) {
      if (!color && p.x < -10 && p.y < 0) {
        wrinkle(geometry);
        m.onBeforeCompile = quiltSeam;
      } else if (motion && color) m.onBeforeCompile = shader => sway(shader, time, false);
    } else if (m.sheen && color && uv1 && p.x < -14 && p.z < -11 && p.y < -1) {
      pillow(mesh, large);
    } else if (motion && lava && p.distanceTo(lava) < .1 && m.emissiveIntensity > 1) {
      m.onBeforeCompile = shader => sway(shader, time, true);
    } else if (motion && position.count === 4 && p.y > 15.9 && uv1) {
      m.onBeforeCompile = shader => headlights(shader, time);
    } else if (cinema && uv1 && m.map && position.count === 4 && Math.abs(p.z + 22.26) < .04 &&
        p.x > -1 && p.x < 5 && p.y > 5 && p.y < 9) {
      boardPrint(mesh, cinema);
    } else if (uv1 && m.map && !color && position.count === 4 && p.y > 1.8 &&
        mesh.scale.x > 4 && mesh.scale.x < 5 && geometry.attributes.normal.getZ(0) > .99) {
      moviePrint(mesh, cinema, p.z < -20 ? 1 : p.x < 0 ? 0 : 2);
    } else if (uv1 && m.map && !color && position.count <= 8 && p.y < -5.4 && p.x < -11 && p.z < 0) {
      curlPaper(mesh, false);
    } else if (color && uv1 && !m.map) {
      if (p.z < -22 && geometry.attributes.uv) corkGrain(mesh);
      else if (p.x > 0 && p.y < 0) bendSleeve(mesh);
    }
  });
  if (cinema) state.bedPoster = overBed(room, cinema);
  if (kraftwerk) state.doorPoster = onDoor(room, kraftwerk);
  if (print) scoreSlip(room, print);
  state.props = addBedroomProps(room, large, denim, unitsPerMetre);
  scenery(room);
  if (motion) state.dust = dust(room, time);
  return state;
}

export function animateBedroom(state, t, extras) {
  const { clock, dust, time } = state;
  if (clock && t >= clock.next) {
    clock.date.setTime(Date.now());
    updateClock(clock);
    clock.next = t + 1;
  }
  if (dust) {
    dust.visible = extras;
    if (extras) time.value = t;
  }
}

// Estimate the light in the lens from the apparent size of the emitters.
// The gain follows the camera slowly without a framebuffer readback.
export function meterBedroom(state, t, lamp, crt, extras) {
  const { camera, projected, gain } = state;
  const dt = Math.min(.1, Math.max(0, t - state.time));
  state.time = t;
  if (!extras) {
    gain.value = 0;
    return;
  }
  const shade = meterSource(camera, projected, lamp);
  const monitor = crt ? meterSource(camera, projected, crt) * crt.intensity / 8 : 0;
  const target = 1.062 - Math.min(.122, .122 * shade + .1 * monitor);
  gain.value += (target - gain.value) * (1 - Math.exp(-dt * 2.5));
}

function meterSource(camera, projected, light) {
  projected.copy(light.position).project(camera);
  if (projected.z > 1 || projected.z < -1) return 0;
  const centre = Math.max(0, 1 - projected.x ** 2 - projected.y ** 2);
  const range = light.width ? light.width * 2.4 : light.distance * .15;
  return centre * Math.min(1, range * range / Math.max(.001, camera.position.distanceToSquared(light.position)));
}

// Modify only the bedroom's shader variants. The machine and its textures
// belong to the viewer and stay in place across scene changes.
export function fitBedroomFinishes(group, model, glass) {
  const restore = [];
  const inRoom = { get value() { return !!group.parent; } }; // AR detaches the room
  function finish(material, compile) {
    const original = material.onBeforeCompile;
    const key = material.customProgramCacheKey;
    const variant = key.call(material) + ':bedroom84';
    material.customProgramCacheKey = () => variant;
    material.onBeforeCompile = (shader, renderer) => {
      original.call(material, shader, renderer);
      shader.uniforms.inBedroom = inRoom;
      compile(shader);
    };
    material.needsUpdate = true;
    restore.push(() => {
      // Drop the program's room uniforms as well as the compile hook.
      // Three retains the model textures when a material is disposed.
      material.dispose();
      material.onBeforeCompile = original;
      material.customProgramCacheKey = key;
      material.needsUpdate = true;
    });
  }
  const plastics = new Set();
  model?.traverse(mesh => {
    if (!mesh.isMesh) return;
    const m = mesh.material;
    if (m.name === 'computer_main_body' || m.name === 'monitor_white') plastics.add(m);
  });
  for (const m of plastics) finish(m, agedCase);
  if (glass) for (const m of glass) if (m) finish(m, roomGlints);
  group.userData.disposeScene = () => { for (const reset of restore) reset(); };
}

// Sun-facing plastic discolours more than the sheltered lower edges.
function agedCase(shader) {
  shader.vertexShader = 'varying float exposureAge;\n' + shader.vertexShader
    .replace('#include <begin_vertex>', `
      #include <begin_vertex>
      exposureAge = .45 + .28 * normal.y + .17 * sin(3. * position.x + position.y)
                    + .1 * cos(5. * position.z);
    `);
  shader.fragmentShader = 'uniform bool inBedroom; varying float exposureAge;\n' + shader.fragmentShader
    .replace('#include <color_fragment>', `
      #include <color_fragment>
      if (inBedroom) diffuseColor.rgb *= vec3(1.0, 1.0 - .057 * exposureAge, 1.0 - .16 * exposureAge);
    `);
}

// Approximate the soft lampshade and slats reflected by the curved tube
// from its view ray. No mirror camera or environment capture is needed.
function roomGlints(shader) {
  shader.vertexShader = 'varying vec3 glassRay;\n' + shader.vertexShader
    .replace('#include <project_vertex>', `
      #include <project_vertex>
      glassRay = inverseTransformDirection(reflect(normalize(mvPosition.xyz), normalize(normalMatrix * normal)), viewMatrix);
    `);
  shader.fragmentShader = 'uniform bool inBedroom; varying vec3 glassRay;\n' + shader.fragmentShader
    .replace('#include <opaque_fragment>', `
      if (inBedroom) {
        vec3 ray = normalize(glassRay);
        vec2 delta = (ray.xy - vec2(-.72, .29)) * vec2(1., .83);
        float shade = 1. - smoothstep(.06, .21, length(delta));
        float slats = .53 + .47 * cos(78. * ray.y);
        float windowLight = (1. - smoothstep(.12, .32, abs(ray.x - .54)))
                          * (1. - smoothstep(.11,.28, abs(ray.y - .29))) * slats;
        float dome = 1. - smoothstep(.044,.13,length(ray.xy - vec2(-.04,.88)));
        float landing = (1. - smoothstep(.09,.26,abs(ray.x-.78)))
                      * (1. - smoothstep(.13,.3,abs(ray.y-.07)));
        vec3 room = vec3(.058,.029,.012) * shade + vec3(.009,.014,.023) * windowLight
                  + vec3(.031,.021,.013) * dome + vec3(.018,.009,.005) * landing;
        float fresnel = .56 + 1.2 * pow(1. - max(0.,ray.z), 2.);
        outgoingLight += room * fresnel * smoothstep(.04,.42,ray.z);
      }
      #include <opaque_fragment>`);
}
