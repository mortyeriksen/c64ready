// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import * as THREE from 'three';
import { addFloorProps, floorPrint, floorProp } from './virtual-bedroom-floor.js';
import { stereo, stereoPrint } from './virtual-bedroom-stereo.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// One sheet for the printed deck, the handheld, the stereo and the oak.
function surfaces(large) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = large ? 1024 : 512;
  const c = canvas.getContext('2d');
  if (!large) c.scale(.5, .5);
  function rect(colour, x, y, w, h) {
    c.fillStyle = colour;
    c.fillRect(x, y, w, h);
  }
  function text(label, x, y, size, ink) {
    c.fillStyle = ink;
    c.font = '900 ' + size + 'px Arial, sans-serif';
    c.textAlign = 'center';
    c.fillText(label, x, y);
  }
  let seed = 1984;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  rect('#fff', 0, 0, 1024, 1024);
  rect('#d83987', 0, 0, 256, 900);
  c.save();
  c.beginPath();
  c.rect(0, 0, 256, 900);
  c.clip();
  for (const y of [105, 555]) {
    c.save();
    c.translate(0, y);
    c.rotate(-.46);
    for (const [i, colour] of ['#211533', '#36ddd9', '#f8ce58', '#24223c'].entries()) {
      rect(colour, -100, 50 + i * 38, 490, 32);
    }
    for (let x = -5; x < 440; x += 22) {
      for (let j = 0; j < 3; j++) rect('#211833', x + j % 2 * 11, 202 + j * 11, 11, 11);
    }
    c.restore();
  }
  // Overlapping vinyl decals with scuffed edges.
  for (const [y, tilt, label, ink, paper] of [[281,-.22,'64','#17233f','#fff6cc'],
    [392,.19,'RAD!','#1f1439','#ffe147'], [460,-.31,'SIDE B','#fff','#171323'], [598,.29,'1984','#12293e','#75f6d5']]) {
    c.save();
    c.translate(123, y);
    c.rotate(tilt);
    const w = label === '64' ? 111 : 184;
    rect('#fffaed', -w / 2 - 5, -36, w + 10, 72);
    rect(paper, -w / 2, -31, w, 62);
    text(label, 0, 19, 52, ink);
    c.restore();
  }
  for (let i = 0; i < 1200; i++) {
    const y = random() * 900;
    rect(i % 3 ? '#ffe2b269' : '#340d2177', random() * 256, y, 1 + random() * 4, random() * (y < 93 || y > 780 ? 62 : 16));
  }
  c.restore();

  // DK-52 closed lid. Four brushed bands share a continuous screen print.
  c.save();
  c.translate(268, 6);
  const metal = c.createLinearGradient(0, 0, 0, 208);
  for (let i = 0; i < 4; i++) {
    for (const [stop, shade] of [[0,'#f4efe1'], [.048,'#aaa393'], [.29,'#837e74'],
      [.58,'#a09b92'], [.92,'#e7dfce'], [.998,'#fffdf6']]) {
      metal.addColorStop((i + stop) / 4, shade);
    }
  }
  c.fillStyle = metal;
  c.fillRect(-3, -3, 366, 214);
  for (let i = 0; i < 1100; i++) {
    rect(i % 2 ? '#fff7e829' : '#211d181b', random() * 390 - 90, random() * 208, random() * 156, .66);
  }
  const ink = '#0e0c10';
  function badge(x, y, w, h, radius, solid) {
    c.beginPath();
    c.roundRect(x, y, w, h, radius);
    c.fillStyle = c.strokeStyle = ink;
    if (solid) c.fill();
    else c.stroke();
  }
  c.lineWidth = .62;
  badge(16, 16, 45, 41, 3, false);
  c.fillStyle = ink;
  c.font = 'italic bold 13px Arial, sans-serif';
  c.fillText('GAME', 38, 29);
  c.fillText('&', 38, 41);
  c.fillText('WATCH', 38, 54);
  text('Nintendo', 38, 67, 9, ink);
  badge(90, 93, 180, 22, 11, true);
  c.font = '900 21px Arial, sans-serif';
  c.fillStyle = '#efe9d9';
  c.lineWidth = .7;
  c.strokeStyle = c.fillStyle;
  c.fillText('DONKEY KONG', 180, 111, 157);
  c.strokeText('DONKEY KONG', 180, 111, 157);
  rect(ink, 0, 185, 242, 2);
  rect(ink, 346, 185, 14, 2);
  c.lineWidth = 1.1;
  badge(245, 178, 98, 16, 8, false);
  c.fillStyle = ink;
  c.font = 'italic 13px Arial, sans-serif';
  c.fillText('MULTI SCREEN', 294, 191, 89);
  for (let i = 0; i < 210; i++) {
    const x = 4 + random() * 352, y = random() * 205;
    c.strokeStyle = i % 3 ? '#fffde792' : '#3b322953';
    c.lineWidth = .19 + random() * .61;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + random() * 11 - 5, y + random() ** 3 * 17);
    c.stroke();
  }
  c.restore();
  // Grain on the stiles runs vertically, with denser rays around knots.
  rect('#99552f', 640, 0, 384, 1024);
  for (let i = 0; i < 1650; i++) {
    const x = 640 + random() * 384, y = random() * 1100 - 360;
    c.beginPath();
    c.moveTo(x, y);
    const bend = 7 * Math.sin(.08 * x + y * .006);
    c.bezierCurveTo(x + bend, y + 200, x - bend, y + 347, x, y + 529);
    c.strokeStyle = i % 4 ? '#3814092a' : '#ffc47940';
    c.lineWidth = .45 + random() * 2;
    c.stroke();
  }
  stereoPrint(c, rect, text, random);
  floorPrint(c, rect, text, random);
  const map = new THREE.CanvasTexture(canvas);
  map.flipY = false;
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

// Bake local transforms and colours into one indexed draw at room load.
function batch(large) {
  const root = new THREE.Group();
  const cube = new THREE.BoxGeometry();
  const ball = new THREE.SphereGeometry(1, large ? 10 : 6, large ? 6 : 4);
  const cylinder = new THREE.CylinderGeometry(1, 1, 1, large ? 16 : 12);
  function group(parent, x, y, z) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  }
  function part(parent, geo, x, y, z, hex, tile) {
    const obj = group(parent, x, y, z);
    obj.userData = { geo, hex, tile };
    return obj;
  }
  function box(parent, x, y, z, w, h, d, hex, tile) {
    const obj = part(parent, cube, x, y, z, hex, tile);
    obj.scale.set(w, h, d);
    return obj;
  }
  function oval(parent, x, y, z, w, h, d, hex) {
    const obj = part(parent, ball, x, y, z, hex);
    obj.scale.set(w, h, d);
    return obj;
  }
  function disc(parent, x, y, z, radius, length, hex) {
    const obj = part(parent, cylinder, x, y, z, hex);
    obj.scale.set(radius, length, radius);
    return obj;
  }
  function finish() {
    root.updateMatrixWorld(true);
    const vertices = [], normals = [], tex = [], colours = [], indices = [];
    const v = new THREE.Vector3(), m = new THREE.Matrix3(), colour = new THREE.Color();
    const used = new Set();
    root.traverse(o => {
      const { geo, hex, tile } = o.userData;
      if (!geo) return;
      used.add(geo);
      const { position, normal, uv, color } = geo.attributes;
      const base = vertices.length / 3;
      m.getNormalMatrix(o.matrixWorld);
      colour.setHex(hex);
      for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld);
        vertices.push(v.x, v.y, v.z);
        v.fromBufferAttribute(normal, i).applyNormalMatrix(m);
        normals.push(v.x, v.y, v.z);
        if (color) colour.fromBufferAttribute(color, i);
        colours.push(colour.r, colour.g, colour.b);
        if (tile) tex.push((tile[0] + tile[2] * uv.getX(i)) / 1024, (tile[1] + tile[3] * (1 - uv.getY(i))) / 1024);
        else tex.push(.231, .945);
      }
      if (geo.index) for (const i of geo.index.array) indices.push(base + i);
      else for (let i = 0; i < position.count; i++) indices.push(base + i);
    });
    for (const shape of used) shape.dispose();
    const geometry = new THREE.BufferGeometry();
    for (const [name, values] of [['position',vertices], ['normal',normals], ['uv',tex], ['color',colours]]) {
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, name === 'uv' ? 2 : 3));
    }
    geometry.setIndex(indices);
    const material = new THREE.MeshStandardMaterial({ map: surfaces(large), vertexColors: true, roughness: .65 });
    // These additions have no UV island in the room's original bounce map.
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        if (vMapUv.x > .26 && vMapUv.x < .62 && vMapUv.y < .22) roughnessFactor = .37;
      `).replace('#include <opaque_fragment>', `
        outgoingLight += diffuseColor.rgb * vec3(.115,.094,.081);
        #include <opaque_fragment>`);
    };
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
  return { root, group, part, box, oval, disc, finish };
}

// Closed DK-52 dimensions and finish reference, Museums Victoria 2095501.
// The hinge runs along the rear edge. The clasp catches the lower shell.
function handheld({ root, group, part, box, disc }, unitsPerMetre) {
  const game = group(root, -4.68, .062, 2.37);
  game.rotation.set(-Math.PI / 2, -.18, 0, 'YXZ');
  game.scale.setScalar(unitsPerMetre / 1000);
  part(game, new RoundedBoxGeometry(114.6, 71, 7, 1, 1.5), 0, 0, 3.5, 0xe86528);
  box(game, 0, 0, 7.3, 110, 67, 1.1, 0x7f2910);
  box(game, 0, 0, 10, 112, 68.5, 4.5, 0xc34516);
  box(game, 0, -.3, 14.45, 115, 70.4, 4.6, 0xf66121);
  const rim = new THREE.BoxGeometry(115, 70.4, 5.85);
  const p = rim.attributes.position;
  for (let i = 0; i < p.count; i++) {
    if (p.getZ(i) > 0) p.setXY(i, p.getX(i) * .937, p.getY(i) * .923);
  }
  rim.computeVertexNormals();
  part(game, rim, 0, -.3, 19.675, 0xff6f29);
  box(game, 0, 0, 22.61, 105.1, 61.8, .12, 0x812d12);
  const plate = new THREE.PlaneGeometry(104.4, 61, 1, 32);
  const foil = plate.attributes.position;
  for (let i = 0; i < foil.count; i++) {
    const v = plate.attributes.uv.getY(i);
    foil.setZ(i, .14 * Math.sin(v * 8 * Math.PI));
  }
  plate.computeVertexNormals();
  part(game, plate, 0, 0, 22.86, 0xffffff, [268, 6, 360, 208]);
  part(game, new RoundedBoxGeometry(11.4, 3.5, 11.5, 1, .55), 0, -34.25, 10.86, 0xeb591c);
  box(game, 0, -35.9, 6, 10.8, .2, 1.36, 0xb44014);
  for (const x of [-49,49]) disc(game, x, 33.5, 10, 3.5, 14, 0xe65417).rotation.z = Math.PI / 2;
}

function skateboard({ root, group, part, box, disc }, large) {
  const board = group(root, 18.69, -2.56, 3.46);
  board.rotation.set(-.272, -Math.PI / 2, 0, 'YXZ');
  const segments = large ? 36 : 24;
  // Curved maple plies, black grip on the back, screen print on the face.
  for (const [depth, hex] of [[-.091,0x17191a], [.081,0xffffff]]) {
    const surface = new THREE.PlaneGeometry(1, 1, 8, segments);
    const p = surface.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) * 2, t = p.getY(i) * 2;
      const width = (.89 - .064 * t - .079 * Math.cos(5 * t)) * Math.sqrt(1 - .994 * t ** 10);
      const dz = .36 * Math.max(0, (Math.abs(t) - .71) / .29) ** 2 + .073 * u * u;
      p.setXYZ(i, u * width, t * 3.19, depth - dz);
    }
    if (depth < 0) {
      const index = surface.index.array;
      for (let i = 0; i < index.length; i += 3) [index[i], index[i+1]] = [index[i+1], index[i]];
    } else {
      const edge = [];
      for (let i = 8; i >= 0; i--) edge.push(i);
      for (let j = 1; j <= segments; j++) edge.push(j * 9);
      for (let i = 1; i <= 8; i++) edge.push(segments * 9 + i);
      for (let j = segments - 1; j >= 0; j--) edge.push(j * 9 + 8);
      const rim = new THREE.PlaneGeometry(1, 1, edge.length - 1, 1);
      for (let i = 0; i < edge.length; i++) {
        const k = edge[i];
        rim.attributes.position.setXYZ(i, p.getX(k), p.getY(k), p.getZ(k));
        rim.attributes.position.setXYZ(i + edge.length, p.getX(k), p.getY(k), p.getZ(k) - .172);
      }
      const winding = rim.index.array;
      for (let i = 0; i < winding.length; i += 3) [winding[i], winding[i+1]] = [winding[i+1], winding[i]];
      rim.computeVertexNormals();
      part(board, rim, 0, 0, 0, 0xdca15a);
    }
    surface.computeVertexNormals();
    part(board, surface, 0, 0, 0, hex, depth > 0 ? [2, 3, 252, 893] : null);
  }
  for (const y of [-1.95, 1.95]) {
    box(board, 0, y, .11, .51, .65, .102, 0x212122);
    box(board, 0, y, .186, .42, .59, .085, 0xb7aea2);
    box(board, 0, y, .263, .23, .23, .115, 0xb34822);
    disc(board, 0, y, .354, .108, 1.33, 0x979391).rotation.z = Math.PI / 2;
    for (const side of [-1,1]) {
      for (const [x, r, w, hex] of [[.684,.241,.298,0xd9bc82],[.689,.209,.312,0xf3dca7],
        [.85,.118,.035,0xb43523],[.877,.065,.049,0xa4a6a1]]) {
        disc(board, side * x, y, .354, r, w, hex).rotation.z = Math.PI / 2;
      }
      for (const offset of [-.215,.215]) disc(board, side * .134, y + offset, .237, .033, .036, 0x34302d).rotation.x = Math.PI / 2;
    }
  }
}

function wardrobe({ root, group, box, oval, disc }) {
  // Face the desk. Keep the centre of the room clear for the orbit camera.
  const oak = group(root, -6.15, 0, 18.22);
  oak.rotation.y = Math.PI;
  const grain = [648, 8, 368, 1000];
  const brass = 0xeeb465;
  function timber(x, y, z, w, h, d, tint = 0xffffff) {
    return box(oak, x, y, z, w, h, d, tint, grain);
  }
  timber(0, 2.57, 0, 10.16, 14.93, 4.36, 0x98674d);
  for (const side of [-1,1]) {
    for (const z of [-1.85, 1.84]) {
      oval(oak, side * 4.58, -5.36, z, .445, .43, .445, 0x774127);
      disc(oak, side * 4.58, -5.64, z, .36, .229, 0x522b1d);
    }
    timber(side * 4.81, 2.54, 2.25, .49, 14.48, .41);
    for (let j = -1; j <= 1; j++) box(oak, side * 4.81 + .121 * j, 2.63, 2.46, .048, 13.7, .04, 0x512715);
    const x = 2.25 * side;
    timber(x, 2.54, 2.23, 4.43, 14.43, .28);
    for (const [y, height] of [[-2.21, 3.8], [4.55, 8.73]]) {
      timber(x, y, 2.394, 3.71, height, .086, 0x724733);
      timber(x, y, 2.461, 3.34, height - .35, .116, 0xe2bd91);
      for (const sign of [-1, 1]) {
        timber(x + sign * 1.86, y, 2.445, .112, height + .096, .14);
        timber(x, y + sign * height / 2, 2.445, 3.71, .107, .14);
      }
    }
    oval(oak, side * .375, 2.17, 2.42, .19, .52, .073, 0x865427);
    oval(oak, side * .375, 2.37, 2.55, .137, .137, .15, brass);
    box(oak, side * .375, 2.02, 2.513, .055, .155, .021, 0x2e1916);
    for (const y of [-3.59, 2.34, 8.44]) disc(oak, side * 4.52, y, 2.44, .078, .56, brass);
    // A pair of inset, leaf-carved lancets in each door.
    for (const sign of [-1, 1]) {
      const stem = x + sign * .83;
      timber(stem, 4.34, 2.528, .069, 5.25, .078);
      for (let j = 0; j < 5; j++) {
        for (const hand of [-1,1]) {
          oval(oak, stem + hand * .26, 3.09 + j * .91, 2.541, .135, .466, .089, 0x9f633a).rotation.z = -hand * .65;
        }
      }
      oval(oak, stem, 7.27, 2.528, .147, .537, .097, 0xab7045);
    }
  }
  for (const [y, w, h, d, tint] of [[-4.91,10.53,.54,4.89,0xe9d3bc], [-4.56,10.26,.152,4.89,0xffdfa5],
    [9.83,10.34,.23,5.02,0xe5c299], [10.25,10.53,.62,5.11,0xc7a687], [10.68,10.8,.26,5.32,0xffdfa9],
    [10.923,11.12,.22,5.54,0xdac0ae]]) timber(0, y, 0, w, h, d, tint);
  for (let i = -11; i <= 11; i++) {
    const x = i * .44;
    const h = .13 + 1.07 * Math.cos(x * .306) ** 4;
    timber(x, 11 + h * .45, 2.42, .446, h, .28, 0xb98b68);
    oval(oak, x, 11 + h, 2.42, .29, .161, .19, 0x844522);
    oval(oak, x, 10.26, 2.566, .127, .127, .065, 0xac693e);
  }
  oval(oak, 0, 11.73, 2.61, .477, .527, .088, brass);
  oval(oak, 0, 11.73, 2.66, .342, .385, .061, 0x6d3522);
}

function pegRail({ root, group, box, oval }) {
  const rail = group(root, 6.38, 7.29, 20.38);
  rail.rotation.y = Math.PI;
  box(rail, 0, 0, 0, 9.44, .54, .32, 0xce945f, [648,8,368,1000]);
  for (const x of [-3.96,-2.03,0,2.03,3.96]) {
    box(rail, x, -.024, .381, .11, .116, .51, 0xb38a58);
    oval(rail, x, .025, .62, .117, .154, .126, 0xf7cd87);
  }
}

// A curved grid gives the lapels, sleeves and trouser legs depth. The
// transparent silhouette trims the cuffs, belt loop and hook at both LODs.
function garments(room, map, large) {
  const columns = large ? 48 : 24, rows = large ? 40 : 18;
  const geo = new THREE.PlaneGeometry(1, 1, columns, rows);
  const { position, uv } = geo.attributes;
  for (let i = 0; i < position.count; i++) {
    const u = uv.getX(i), t = 1 - uv.getY(i);
    const jeans = u < .386;
    const x = (u - (jeans ? .189 : .682)) * 8.23;
    const legs = .18 * Math.cos(6.12 * (Math.abs(x) - .68));
    const sleeves = .21 * Math.cos(4.12 * x) - .18 * x * x / 7;
    const depth = THREE.MathUtils.smoothstep(t, .07, .29) * (.25 + (jeans ? legs : sleeves)
      + .055 * Math.sin(11 * x + 4 * t) - .19 * t);
    position.setXYZ(i, (u - .435) * 8.23, (.036 - t) * 8.23, depth);
    uv.setY(i, t);
  }
  geo.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({
    map, side: THREE.DoubleSide, alphaTest: .48, roughness: .94, emissiveMap: map, emissive: 0x68616a,
  });
  const clothes = new THREE.Mesh(geo, material);
  clothes.position.set(6.38, 7.36, 19.77);
  clothes.rotation.y = Math.PI;
  clothes.castShadow = clothes.receiveShadow = true;
  room.add(clothes);
}

// The props share batches with other furniture. The stereo sits on
// the blue crate, with its aerial extending past the top of the handle.
export function addBedroomProps(room, large, denim, unitsPerMetre) {
  const tint = new THREE.Color();
  const p = new THREE.Vector3();
  room.traverse(mesh => {
    if (!mesh.isMesh || !mesh.geometry.index) return;
    const { color, position } = mesh.geometry.attributes;
    const remove = new Set();
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrix);
      if (p.x < -14.8 && p.x > -18.5 && p.z > 5.4 && p.z < 10.4 && p.y > -.33 && p.y < 4.5) {
        remove.add(i);
      } else if (color && p.y < -2.7 && floorProp(p, tint.fromBufferAttribute(color, i).getHex())) {
        remove.add(i);
      } else if (color && p.x > 17.5 && Math.abs(p.z - 3.46) < 1) {
        const hex = tint.fromBufferAttribute(color, i).getHex();
        if (hex === 0x2a2a32 || hex === 0xe8e2d0 || hex === 0xe0409f) remove.add(i);
      }
    }
    if (remove.size === position.count) mesh.visible = false;
    else if (remove.size) mesh.geometry.setIndex(Array.from(mesh.geometry.index.array).filter(i => !remove.has(i)));
  });
  const props = batch(large);
  handheld(props, unitsPerMetre);
  skateboard(props, large);
  stereo(props, large, unitsPerMetre);
  addFloorProps(props, large);
  wardrobe(props);
  pegRail(props);
  if (denim) garments(room, denim, large);
  const objects = props.finish();
  room.add(objects);
  return objects;
}
