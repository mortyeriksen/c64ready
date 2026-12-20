// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import * as THREE from 'three';

// A low tracking shot. Paint the desert, car and phosphor mask once at
// load time. Only road markings and the bank of red lamps move.
export function paintHighway(ctx) {
  ctx.save();
  ctx.scale(ctx.canvas.width / 256, ctx.canvas.height / 192);
  function gradient(y, end, ...stops) {
    const g = ctx.createLinearGradient(0, y, 0, end);
    for (let i = 0; i < stops.length; i++) g.addColorStop(i / (stops.length - 1), stops[i]);
    return g;
  }
  function shape(fill, ...p) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
    ctx.closePath();
    ctx.fill();
  }
  function glow(x, y, r, tint) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, tint);
    g.addColorStop(1, 'transparent');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  ctx.fillStyle = gradient(0, 96, '#293075', '#875392', '#f27470', '#ffb04f', '#ffe7a3');
  ctx.fillRect(0, 0, 256, 96);
  glow(77, 61, 72, '#ffc65c');
  ctx.fillStyle = '#ffefb4';
  ctx.beginPath();
  ctx.arc(77, 61, 22, 0, Math.PI * 2);
  ctx.fill();
  shape('#e07b76', 0, 43, 34, 39, 92, 43, 35, 42);
  shape('#ffb58a', 132, 50, 204, 44, 256, 45, 256, 48);
  shape('#925077', 0, 62, 27, 50, 51, 65, 75, 76, 124, 68, 167, 74, 196, 44,
    215, 46, 256, 58, 256, 98, 0, 98);
  shape('#462e53', 0, 46, 30, 66, 39, 66, 50, 81, 105, 89, 169, 83,
    210, 66, 217, 49, 241, 48, 256, 31, 256, 100, 0, 100);
  ctx.fillStyle = gradient(92, 192, '#b86363', '#472a42', '#171526');
  ctx.fillRect(0, 92, 256, 100);
  for (let i = 0; i < 6; i++) {
    const h = 73 / (1 + .67 * i), x = 126 + 102 / (1 + .67 * i);
    ctx.fillStyle = '#271d3b';
    ctx.fillRect(x, 99 - h, h * .042, h);
    ctx.fillRect(x - h * .13, 105 - h, h * .3, 1.9);
    if (i < 5) {
      ctx.strokeStyle = '#392140';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, 106 - h);
      ctx.quadraticCurveTo(x - .38 * h, 131 - h, 126 + 102 / (1.67 + .67 * i), 106 - 73 / (1.67 + .67 * i));
      ctx.stroke();
    }
  }
  shape(gradient(90, 192, '#d39b95', '#6c5876', '#3f425e'), 100, 90, 156, 90, 330, 192, -74, 192);
  for (const sign of [-1, 1]) {
    ctx.save();
    ctx.translate(128, 0);
    ctx.scale(sign, 1);
    shape('#f8d7a6', 26, 90, 28, 90, 168, 174, 155, 174);
    ctx.restore();
  }
  ctx.fillStyle = '#191324';
  ctx.beginPath();
  ctx.ellipse(128, 161, 100, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  // The halves share the same swept bonnet, recessed lights and splitter.
  for (const sign of [-1, 1]) {
    ctx.save();
    ctx.translate(128, 0);
    ctx.scale(sign, 1);
    ctx.fillStyle = '#090811';
    ctx.fillRect(66, 129, 21, 34);
    shape('#100b18', -1, 72, 42, 74, 63, 97, 76, 100, 92, 117, 89, 150, 80, 155, -1, 159);
    shape(gradient(75, 99, '#1d1937', '#574361', '#aa6574'), -1, 75, 38, 77, 56, 97, -1, 96);
    shape('#191329', 12, 96, 16, 86, 28, 85, 34, 96);
    shape('#130d21', 57, 98, 63, 90, 74, 90, 74, 95);
    shape(gradient(97, 122, '#473353', '#191628', '#080611'), -1, 98, 64, 98, 91, 118, -1, 124);
    shape('#df8273', 62, 98, 76, 101, 90, 116, 83, 113);
    shape('#925a74', 31, 99, 34, 99, 40, 118);
    shape('#090711', 43, 102, 64, 102, 77, 113, 51, 113);
    shape('#272238', -1, 137, 88, 129, 88, 135, -1, 145);
    shape('#070612', -1, 147, 63, 142, 56, 151, -1, 155);
    shape('#ff8746', 78, 121, 89, 120, 89, 127, 78, 128);
    shape('#ffe5ac', 48, 124, 76, 121, 76, 128, 48, 130);
    shape('#ffc385', 56, 140, 74, 138, 74, 142, 56, 144);
    glow(61, 126, 23, '#fff1b7');
    ctx.restore();
  }
  ctx.fillStyle = '#610c1a';
  for (let i = 0; i < 10; i++) ctx.fillRect(93 + 7 * i, 123, 6, 6);
  ctx.fillStyle = '#140c2e36';
  for (let y = 0; y < 192; y += 3) ctx.fillRect(0, y, 256, 1);
  const mask = ctx.createRadialGradient(128, 96, 61, 128, 96, 154);
  mask.addColorStop(0, 'transparent');
  mask.addColorStop(1, '#09071ae6');
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, 256, 192);
  ctx.restore();
}

export function highwayFrame(ctx, glow, time) {
  // The camera is moving away from the vanishing point. Paint the two
  // dashed lines only where they clear the front tyres.
  ctx.fillStyle = '#f3bf74';
  for (let i = 0; i < 3; i++) {
    const d = (i + 1 - time * 3 % 1) / 3;
    const x = 91 + 60 * d * d;
    const y = 126 + 86 * d * d;
    const w = 3 + 11 * d;
    ctx.fillRect(128 + x, y, w, 2 + d * 4);
    ctx.fillRect(128 - x - w, y, w, 2 + d * 4);
  }
  for (let i = 3; i >= 0; i--) {
    const led = Math.round(4.5 + 4.5 * Math.sin(3.7 * time - .23 * i));
    ctx.globalAlpha = 1 / (1 + i * .85);
    ctx.fillStyle = i ? '#ff0c0a' : '#ff6650';
    ctx.fillRect(93 + led * 7, 123, 6, 6);
    if (!i) ctx.drawImage(glow, 96 + led * 7 - glow.width / 2, 126 - glow.height / 2);
  }
}

// The back of the cabinet sits just clear of the skirting. Its screen
// already faces the chair. Move the aerial, player, light and furniture
// as one, including the parts packed with unrelated props in the export.
export function moveTelevision(room, marker) {
  const slide = -9.96;
  const point = new THREE.Vector3();
  room.traverse(mesh => {
    if (!mesh.isMesh) return;
    const { geometry, position } = mesh;
    if (mesh.userData.tvScreen || (position.x > 9 && position.x < 14 && position.z < -7 &&
        position.z > -11 && position.y > 2.5 && position.y < 4)) {
      position.z += slide;
      return;
    }
    const { position: packed, color } = geometry.attributes;
    if (!color || !geometry.attributes.uv1 || mesh.scale.x < 20) return;
    const shift = new THREE.Vector3(0, 0, slide).applyQuaternion(mesh.quaternion.clone().invert()).divide(mesh.scale);
    let moved;
    mesh.updateMatrix();
    for (let i = 0; i < packed.count; i++) {
      point.fromBufferAttribute(packed, i).applyMatrix4(mesh.matrix);
      if (point.x < 7.4 || point.x > 19.6 || point.z < -12.4 || point.z > -6.48 || point.y > 2) continue;
      // The longer extent can exceed the normalized short range.
      if (!moved) {
        moved = new THREE.BufferAttribute(new Float32Array(3 * packed.count), 3);
        for (let j = 0; j < packed.count; j++) moved.setXYZ(j, packed.getX(j), packed.getY(j), packed.getZ(j));
      }
      moved.setXYZ(i, packed.getX(i) + shift.x, packed.getY(i) + shift.y, packed.getZ(i) + shift.z);
    }
    if (moved) {
      geometry.setAttribute('position', moved);
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
    }
  });
  if (marker) marker.position.z += slide;
}
