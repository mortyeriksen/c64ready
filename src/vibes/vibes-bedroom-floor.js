// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const floor = -5.74;
const listing = [6, 912, 106, 104];

// The lower margin of the skateboard print holds tractor-feed paper,
// floppy labels and a joystick nameplate. Leave the right corner white.
export function floorPrint(c, rect, text, random) {
  rect('#f9efdc', 3, 909, 112, 111);
  for (let y = 916; y < 1015; y += 8) {
    for (const x of [9, 108]) rect('#5a5549', x, y, 2.4, 2.4);
    rect('#a7cabb66', 15, y - 3, 90, 4);
    for (let x = 17; x < 40 + random() * 66; x += 3) {
      rect('#494750aa', x, y, 2, 1.3 + random() * 2);
    }
  }
  for (const [i, title] of ['GAMES', 'D E M O', 'TURBO'].entries()) {
    const y = 913 + 34 * i;
    rect('#ffefd8', 122, y, 76, 30);
    rect(i === 0 ? '#cc4225' : '#165493', 122, y, 76, 7);
    text(title, 160, y + 23, 14, '#302842');
  }
}

// Limit the masks to each footprint since the model batches by material.
export function floorProp(p, tint) {
  if (p.x > 9 && p.x < 13 && p.z > 5 && p.z < 8.3 && tint === 0xf1eee7) return true;
  if (p.x > 9 && p.x < 11.2 && p.z > 2.3 && p.z < 4.9) {
    return tint === 0xe0b48a || tint === 0xd0402a || tint === 0x2a6ad0 || tint === 0x32a040;
  }
  if (p.x > 3 && p.x < 5.7 && p.z > 2.5 && p.z < 4.7) return tint === 0xf0ece0 || tint === 0xd0402a;
  if (p.x > 5 && p.x < 9.2 && p.z > 9.3 && p.z < 12) return tint === 0x16161c || tint === 0xd6262a;
  return p.x < -2.3 && p.x > -5.4 && p.z > 5.4 && p.z < 8 && (tint === 0x223b6a || tint === 0x6a1c2a || tint === 0xcfcfcf);
}

// A sheet folded around itself, with an open seam and corners poking out.
// Each triangle gets its own normal. The same folds are visible on the back.
function scrap(large, seed, flat) {
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const cols = large ? 14 : 9, rows = large ? 10 : 7;
  const sheet = new THREE.PlaneGeometry(1, 1, cols, rows);
  const { position, uv } = sheet.attributes;
  let min = Infinity;
  for (let i = 0; i < position.count; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    const corner = Math.pow(Math.abs(u * 2 - 1) * Math.abs(v * 2 - 1), 4);
    const a = 5.96 * u + .39 * noise() + .7 * v, b = 2.93 * (v - .5) + .26 * noise();
    const r = .33 + .18 * noise() + corner * .28;
    const fold = .07 * Math.sin(29 * u + 4 * v);
    const x = flat ? (u - .5) * 1.44 : r * Math.cos(b) * Math.sin(a);
    const y = flat ? .07 * noise() + .14 * Math.abs(u - .52) + corner * .27 : r * Math.sin(b) + fold;
    const z = flat ? .5 - v : r * Math.cos(b) * Math.cos(a) + corner * .31;
    position.setXYZ(i, x, y, z);
    min = Math.min(min, y);
  }
  sheet.translate(0, -min, 0);
  const geo = sheet.toNonIndexed();
  sheet.dispose();
  const vertexCount = geo.attributes.position.count;
  const indices = [], colours = [];
  for (let i = 0; i < vertexCount; i += 3) {
    indices.push(i, i + 1, i + 2, i + 2, i + 1, i);
    const f = .45 + noise() * .55;
    for (let j = 0; j < 3; j++) colours.push(f, f * .97, f * .88);
  }
  geo.computeVertexNormals();
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geo.setIndex(indices);
  return geo;
}

function wastepaper({ root, part }, large) {
  const scraps = [[11.85, floor, 5.86], [9.52, floor, 7.77], [12.48, floor, 7.35],
    [10.17, -3.91, 6.34], [10.84, -3.94, 6.31], [10.5, -3.78, 6.92], [10.21, -3.52, 6.47],
    [9.75, floor + .006, 8.65]];
  for (const [i, [x,y,z]] of scraps.entries()) {
    const sheet = scrap(large, i + 81, i === scraps.length - 1);
    const paper = part(root, sheet, x, y, z, 0xffffff, i % 2 ? listing : null);
    paper.rotation.y = .52 + i * 2.12;
  }
}

function disks({ root, group, part, box, disc }) {
  for (const [i, x, z, angle, tint] of [[0, -4.59, 6.25, -.44, 0x274b98], [1, -2.98, 7.24, .29, 0x932934]]) {
    const disk = group(root, x, floor + .012, z);
    disk.rotation.y = angle;
    box(disk, 0, .012, 0, 1.07, .025, 1.07, 0x191924);
    disc(disk, 0, .029, 0, .157, .01, 0x8b8174);
    disc(disk, 0, .038, 0, .118, .01, 0x18171a);
    box(disk, .19, .035, -.27, .047, .01, .047, 0x998574);
    box(disk, 0, .045, .383, 1.11, .03, .64, tint);
    box(disk, 0, .058, .085, 1.11, .018, .033, 0xcebc80);
    part(disk, new THREE.PlaneGeometry(.61, .244), -.15, .072, .366, 0xffffff, [123, 914 + i * 34, 74, 28]).rotation.x = -Math.PI / 2;
  }
}

function joysticks({ root, group, part, box, disc, oval }, large) {
  const base = new RoundedBoxGeometry(1.04, .21, .96, 1, .068);
  for (const [x, z, angle] of [[5.87, 10.18, .54], [8.25, 10.91, -.41]]) {
    const stick = group(root, x, floor, z);
    stick.rotation.y = angle;
    part(stick, base, 0, .114, 0, 0x393840);
    box(stick, 0, .226, .015, .94, .04, .834, 0x16161c);
    for (let i = 0; i < 4; i++) disc(stick, 0, .255 + .046 * i, -.035, .287 - i * .044, .055, i % 2 ? 0x31313a : 0x484954);
    disc(stick, 0, .565, -.035, .061, .34, 0xadadad);
    oval(stick, 0, .791, -.035, .183, .206, .183, 0xef2824);
    for (const side of [-1, 1]) {
      disc(stick, side * .349, .259, .282, .11, .05, 0xbeb4a4);
      disc(stick, side * .349, .296, .282, .09, .061, 0xe12923);
    }
    part(stick, new THREE.PlaneGeometry(.345, .122), 0, .253, .335, 0xffffff, [123, 982, 74, 28]).rotation.x = -Math.PI / 2;
    const points = [[0,.13,-.45],[0,.05,-.82],[-.51,.03,-1.25],[-.72,.04,-.94],
      [-.32,.025,-.74],[.7,.032,-1.05],[.96,.038,-.43],[.69,.03,-.14]];
    const wire = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    part(stick, new THREE.TubeGeometry(wire, large ? 36 : 21, .024, 5), 0, 0, 0, 0x17161a);
    box(stick, .65, .078, -.109, .155, .153, .288, 0x343135).rotation.y = -.82;
  }
}

function toys({ root, group, box, oval, disc, part }) {
  for (const [x, z, angle, colour] of [[9.49,3.47,.25,0xe03d21],[10.70,2.65,-.44,0x3568df],[10.13,4.5,-1.1,0x2aa547]]) {
    const pilot = group(root, x, floor, z);
    pilot.rotation.y = angle;
    box(pilot, 0, .58, 0, .34, .4, .25, colour);
    box(pilot, 0, .58, -.165, .31, .34, .16, 0xb1aaa0);
    box(pilot, 0, .635, .143, .24, .12, .03, 0xf7eee0);
    for (const side of [-1,1]) {
      box(pilot, side * .09, .21, 0, .156, .42, .204, colour);
      box(pilot, side * .09, .077, .042, .163, .145, .31, 0x27242b);
      box(pilot, side * .239, .556, 0, .121, .375, .168, colour).rotation.z = side * .24;
      oval(pilot, side * .28, .36, 0, .092, .094, .092, 0xe7e4d0);
    }
    oval(pilot, 0, .969, 0, .257, .25, .24, 0xffefe0);
    oval(pilot, 0, .973, .132, .217, .16, .153, 0x252937);
    oval(pilot, -.053, 1.05, .245, .061, .022, .012, 0xf1ae52);
  }
  const hull = new THREE.CylinderGeometry(.045, .157, 1.07, 10).rotateX(Math.PI / 2);
  for (const [x,z,angle] of [[3.84,3.19,-1.07],[4.85,4.03,2.12]]) {
    const ship = group(root, x, floor, z);
    ship.rotation.y = angle;
    part(ship, hull, 0, .17, 0, 0xedebe1);
    oval(ship, 0, .243, .06, .091, .104, .218, 0x29456d);
    box(ship, 0, .341, -.402, .044, .26, .19, 0xe33023).rotation.x = -.4;
    for (const sign of [-1,1]) {
      box(ship, sign * .228, .124, -.186, .58, .057, .267, 0xe8e7dc).rotation.y = sign * .49;
      disc(ship, sign * .454, .131, -.353, .068, .393, 0xdc3329).rotation.x = Math.PI / 2;
      disc(ship, sign * .454, .132, -.551, .054, .05, 0x22222a).rotation.x = Math.PI / 2;
    }
  }
}

export function addFloorProps(props, large) {
  wastepaper(props, large);
  disks(props);
  joysticks(props, large);
  toys(props);
}
