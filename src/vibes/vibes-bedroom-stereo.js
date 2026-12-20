// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// Sharp GF-777. The Henry Ford, 2019.124.1. Work in millimetres from the
// top left of the fascia. Its long edge fits vertically beside the oak.
const WIDTH = 756, HEIGHT = 330;
const tile = [290, 235, HEIGHT, WIDTH];

export function stereoPrint(c, rect, text, random) {
  c.save();
  c.translate(tile[0] + HEIGHT, tile[1]);
  c.rotate(Math.PI / 2);
  const dark = '#12151a', silver = '#e5e5df';
  function circle(x, y, r, colour) {
    c.beginPath();
    c.arc(x, y, r, 0, 2 * Math.PI);
    c.fillStyle = colour;
    c.fill();
  }
  function brushed(x, y, w, h) {
    const metal = c.createLinearGradient(x, y, x + w, y + h * .3);
    for (const [offset, value] of [[0,'#958f86'], [.23,'#fef7e8'], [.51,'#aaa7a2'], [.8,'#ebeae6'], [1,'#858384']]) {
      metal.addColorStop(offset, value);
    }
    rect(metal, x, y, w, h);
    for (let i = 0; i < h * 3; i++) rect('#261b101f', x + random() * w * .8, y + random() * h, random() * w * .2, .6);
  }
  rect(dark, -2, -2, WIDTH + 4, HEIGHT + 4);
  brushed(0, 0, WIDTH, HEIGHT);
  for (const x of [22, 171]) {
    rect(dark, x, 10, 147, 88);
    rect('#494b50', x + 5, 14, 137, 51);
    rect('#252427', x + 26, 19, 95, 45);
    for (const dx of [54, 94]) {
      circle(x + dx, 42, 19, '#131313');
      circle(x + dx, 42, 14, '#a8a598');
      for (let i = 0; i < 5; i++) circle(x + dx + 9 * Math.sin(i * 1.257), 42 + 9 * Math.cos(i * 1.257), 3.6, '#3c3633');
      circle(x + dx, 42, 4, dark);
    }
    rect('#e4edff27', x + 6, 16, 135, 11);
    brushed(x + 2, 67, 142, 28);
    text(x === 22 ? 'TAPE  1' : 'TAPE  2', x + 73, 79, 10, dark);
    text(x === 22 ? 'PLAYBACK' : 'RECORD / PLAY', x + 73, 89, 7, dark);
    rect(dark, x + 4, 110, 140, 18);
  }
  // Four-band dial under smoked acrylic, with a vermilion tuning needle.
  rect(dark, 320, 10, 409, 88);
  rect('#303637', 327, 16, 394, 43);
  for (let i = 0; i <= 100; i++) rect('#fbf2d3', 364 + i * 3.42, 39, 1, i % 5 ? 4 : 8);
  text('FM', 344, 33, 10, silver);
  text('MW', 344, 54, 9, silver);
  for (let i = 0; i <= 10; i++) {
    text(88 + i * 2, 364 + i * 34, 33, 11, '#fff2d7');
    text(550 + 105 * i, 364 + i * 34, 55, 7, '#ecd29d');
  }
  rect('#ff4a21', 563, 14, 3, 45);
  rect('#f1fcff25', 327, 17, 394, 10);
  for (const x of [330, 385]) {
    rect('#ffd18b', x, 64, 50, 24);
    for (let i = 0; i < 13; i++) rect(i > 9 ? '#d12d19' : dark, x + 4 + 3.5 * i, 67, 1, 5);
    rect(dark, x + 25, 73, 1.5, 15);
  }
  text('SHARP', 679, 117, 21, dark);
  text('GF-777   STEREO', 679, 128, 9, dark);
  text('THE SEARCHER  W', 462, 108, 8, dark);
  // Stamped steel baffle behind the four drivers.
  rect('#303039', 4, 136, 748, 182);
  for (let j = 0; j < 60; j++) for (let i = 0; i < 247; i++) rect('#101015', 7 + i * 3 + j % 2, 139 + j * 3, 1.7, 1.6);
  for (const x of [182, 574]) {
    circle(x, 161, 18, dark);
    circle(x, 161, 13, '#4c4b4a');
    circle(x, 161, 9, dark);
    text('DOUBLE', x, 297, 10, silver);
    text('CASSETTE', x, 309, 9, silver);
  }
  c.restore();
}

// Revolve a section through the retaining ring, rolled surround, paper
// cone and dust cap. The profile also carries the occlusion under each lip.
function driver(large, outer) {
  const profile = [
    [86, 0, 0x15171b], [86, 17, 0x3e4248], [83, 21, 0xb5bbb9],
    [80, 22, outer ? 0xfffcf1 : 0x9099a4], [77, 19, 0x494948], [76, 11, 0x111114],
    [73, 13, 0x232328], [69, 17, 0x5c5a58], [64, 16, 0x383537], [61, 12, 0x1d1c20],
    [58, 10, 0x47464a], [30, 1, 0x262732], [27, 2, 0x111218],
    [26, 4, outer ? 0x333439 : 0x7e8083], [22, 14, outer ? 0x555358 : 0xc3c2bc],
    [14, 19, outer ? 0x23252b : 0xfff9e8], [0, 21, outer ? 0x14141b : 0x969796],
  ];
  const shape = new THREE.LatheGeometry(profile.map(([r,z]) => new THREE.Vector2(r,z)), large ? 40 : 20);
  const tint = new THREE.Color(), colours = [];
  for (let i = 0; i < shape.attributes.position.count; i++) {
    const [r, , hex] = profile[i % profile.length];
    const angle = Math.floor(i / profile.length) * 2 * Math.PI / shape.parameters.segments;
    const glint = Math.max(0, Math.cos(angle + .43)) ** 8;
    const light = r > 76 || r < 27 ? .56 + .44 * glint : .8 + .2 * Math.cos(angle);
    tint.setHex(hex).multiplyScalar(light);
    colours.push(tint.r, tint.g, tint.b);
  }
  shape.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  return shape.rotateX(Math.PI / 2);
}

export function stereo({ root, group, part, box, disc }, large, unitsPerMetre) {
  const deck = group(root, -16.7, -.35, 7.9);
  deck.rotation.y = 1.25;
  deck.scale.setScalar(unitsPerMetre / 1000);
  const black = 0x212329, silver = 0xd4d2cb;
  // The rear shell, parting line and aluminium bezel have different radii.
  part(deck, new RoundedBoxGeometry(WIDTH - 6, HEIGHT - 4, 108, 1, 12), 0, 170, -37, 0x36383c);
  box(deck, 0, 170, 16, 748, 320, 12, 0x111216);
  part(deck, new RoundedBoxGeometry(WIDTH, HEIGHT, 54, 1, 6), 0, 170, 49, 0x959598);
  function print(x, y, w, h, z) {
    const face = new THREE.PlaneGeometry(w, h);
    const { uv } = face.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), 1 - uv.getX(i));
    part(deck, face, x + w / 2 - 378, 335 - y - h / 2, z, 0xffffff,
      [tile[0] + HEIGHT - y - h, tile[1] + x, h, w]);
  }
  print(0, 0, WIDTH, HEIGHT, 77);
  function trim(x, y, w, h, depth, colour) {
    box(deck, x - 378, 335 - y, 77 + depth / 2, w, h, depth + 2, colour);
  }
  for (const y of [3, 133, 321]) trim(378, y, 752, 6, 23, silver);
  for (const x of [5, 378, 751]) trim(x, 226, 9, 182, 22, black);
  for (const x of [22, 171]) {
    trim(x + 73, 54, 146, 88, 11, black);
    print(x + 3, 13, 140, 52, 90);
    for (const dx of [5, 141]) trim(x + dx, 40, 6, 56, 17, 0x434347);
    trim(x + 73, 13, 142, 5, 18, silver);
    trim(x + 73, 81, 142, 31, 18, 0x69676a);
    print(x + 3, 66, 140, 28, 97);
    trim(x + 73, 95, 142, 3, 22, 0xfbfbf1);
    trim(x + 73, 106, 140, 5, 8, 0x4c4847);
    for (let i = 0; i < 6; i++) {
      trim(x + 16 + 23 * i, 119, 20, 14, 17, i === 0 && x === 171 ? 0xe04027 : silver);
      trim(x + 16 + 23 * i, 124, 19, 3, 19, 0x515258);
    }
  }
  // Recessed dial, individual piano switches and concentric knob skirts.
  for (const y of [12, 60, 98]) trim(524, y, 409, 4, 12, 0x626066);
  for (const x of [322, 728]) trim(x, 54, 4, 86, 12, black);
  trim(564, 36, 2, 40, 6, 0xff6024);
  for (let i = 0; i < 7; i++) {
    trim(461 + 24 * i, 78, 13, 26, 6, 0x3c3c3e);
    trim(461 + 24 * i, i % 3 ? 74 : 83, 11, 10, 17, 0xe7e7e6);
  }
  for (const x of [351, 387, 423, 459, 495, 531, 580, 688]) {
    const tuning = x === 688, r = tuning ? 21 : 9, y = tuning ? 78 : 118;
    for (const [radius, z, depth, colour] of [[r + 3, 80, 7, black], [r, 91, 18, 0x77777b], [r - 1, 101, 3, silver]]) {
      disc(deck, x - 378, 335 - y, z, radius, depth, colour).rotation.x = Math.PI / 2;
    }
    trim(x, y - r * .52, 2, r * .51, 26, black);
  }
  for (const outer of [false, true]) {
    const woofer = driver(large, outer);
    for (const sign of [-1, 1]) {
      const offset = sign * (outer ? 279 : 93);
      part(deck, woofer, offset, 103, 78, 0xffffff);
      if (outer) {
        for (const dy of [-10, 10]) box(deck, offset, 103 + dy, 103, 164, 4, 6, 0x888688);
        box(deck, offset, 103, 102, 160, 12, 5, black);
      }
    }
  }
  for (const sign of [-1, 1]) {
    for (const y of [141, 309]) {
      for (const x of [15, 367]) disc(deck, sign * x, 335 - y, 82, 4, 11, silver).rotation.x = Math.PI / 2;
    }
    box(deck, sign * 130, 354, 0, 9, 46, 25, silver);
    box(deck, sign * 134, 332, 0, 42, 13, 39, black);
    box(deck, sign * 130, 3, 0, 65, 6, 114, black);
    const mast = group(deck, sign * 253, 335, -60);
    mast.rotation.z = -sign * .43;
    disc(mast, 0, 3, 0, 9, 15, black);
    disc(mast, 0, 65, 0, 4, 134, silver);
    disc(mast, 0, 184, 0, 2.4, 110, 0xf9f8ec);
    disc(mast, 0, 240, 0, 4.5, 8, black);
    box(deck, sign * 375, 183, -36, 3, 193, 84, 0x121218);
    const slots = large ? 18 : 10;
    for (let i = 0; i < slots; i++) box(deck, sign * 376, 271 - i * 176 / slots, -36, 5, 5, 84, 0x55565d);
    for (const y of [43, 302]) disc(deck, sign * 375, y, -55, 6, 4, black).rotation.z = Math.PI / 2;
  }
  box(deck, 0, 371, 0, 267, 20, 29, black);
  box(deck, 0, 380, 0, 266, 3, 30, silver);
  for (const x of [-220, 220]) {
    box(deck, x, 334, 43, 184, 4, 42, black);
    for (let i = 0; i < 6; i++) box(deck, x - 74 + i * 29, 339, 43, 24, 12, 31, 0xa9a8a7);
  }
}
