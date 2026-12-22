// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// Elevation measured in the 640 × 480 reference. The waterline is at
// y=260 and the post axes sit 63.5 pixels either side of x=322.
const UNIT = .078;
export const POST_X = 63.5 * UNIT;

export function torii(env, lacquer, post, bronze, wood, detailed) {
  const gate = new THREE.Group();
  gate.name = 'Torii';
  gate.position.z = -19;
  gate.scale.setScalar(UNIT);
  const around = detailed ? 40 : 20;
  const bevel = detailed ? 3 : 1;
  const edge = new THREE.MeshStandardMaterial({ color: 0xc09850, roughness: .4, metalness: .63 });
  const enamel = new THREE.MeshStandardMaterial({ color: 0x17171b, roughness: .31 });

  function put(geometry, material, x, y, z = 0) {
    const mesh = new THREE.Mesh(geometry,material);
    mesh.position.set(x,260-y,z);
    mesh.castShadow = mesh.receiveShadow = true;
    gate.add(mesh);
    return mesh;
  }
  function joint(x,y,z,w,h,d,r,m) {
    return put(new RoundedBoxGeometry(w,h,d,bevel,r),m,x,y,z);
  }
  function band(x,y,r,h,m) {
    return put(new THREE.CylinderGeometry(r,r,h,around),m,x,y);
  }
  function ring(x,y,z,r,thickness,m) {
    return put(new THREE.TorusGeometry(r,thickness,detailed ? 8 : 5,around),m,x,y,z);
  }
  // Curved upper and lower rails meet in a rounded, scarfed end. Sweep
  // the grain along the span, including the bevels on the underside.
  function beam(half, y, rise, height, depth, material, radius) {
    const outline = new THREE.Shape();
    outline.moveTo(-half,rise);
    outline.bezierCurveTo(-half*.32,-rise*.31,half*.32,-rise*.31,half,rise);
    outline.quadraticCurveTo(half+.45,rise-height*.33,half-2,rise-height);
    outline.bezierCurveTo(half*.36,-height-rise*.31,-half*.36,-height-rise*.31,-half+2,rise-height);
    outline.quadraticCurveTo(-half-.45,rise-height*.33,-half,rise);
    const geometry = new THREE.ExtrudeGeometry(outline, {
      depth, curveSegments: detailed ? 24 : 10, bevelSize: radius,
      bevelThickness: radius, bevelSegments: bevel,
    });
    const { position, uv } = geometry.attributes;
    for (let i=0; i<position.count; i++) {
      const u = position.getX(i)/half;
      const v = (rise*u*u-position.getY(i))/height;
      uv.setXY(i, .5+.5*u, THREE.MathUtils.clamp(v,0,1));
    }
    put(geometry,material,0,y,-depth/2);
  }
  beam(103,128,7.1,7.5,14,lacquer,1.06);
  beam(103.7,127,7.2,1.34,16,enamel,.44);
  beam(99,135.5,6.6,.91,14,bronze,.22);
  beam(96.5,158.1,1.13,5.75,8.2,lacquer,.66);
  beam(39.6,108,3.45,6.34,7.8,lacquer,.68);
  beam(40,107.6,3.65,.94,8.8,bronze,.24);

  for (const side of [-1,1]) {
    const x = side*63.5;
    put(new THREE.CylinderGeometry(7.7,8.55,135,around),post,x,199);
    put(new THREE.CylinderGeometry(3.04,3.39,16,around),post,side*27,120);
    band(side*27,116,3.48,1.33,bronze);
    // Patinated sleeves close over the joint and protect the waterline.
    for (const [y,r,h] of [[138,8.04,4.2],[161,8.29,10.1],[254,8.84,15.2]]) {
      band(x,y,r,h,bronze);
      for (const sign of [-1,1]) ring(x,y+sign*h*.45,0,r,.38,edge).rotation.x = Math.PI/2;
      const n = detailed ? 12 : 6;
      for (let j=0; j<n; j++) {
        const a = 2*Math.PI*j/n;
        put(new THREE.SphereGeometry(.64,8,5),edge,x+r*Math.cos(a),y,r*Math.sin(a));
      }
    }
    for (const dx of [-16,16]) {
      joint(x+dx,161,0,3.14,13,11,.82,wood).rotation.z = dx*.004;
      joint(x+dx,155.4,0,3.5,1.55,11.5,.5,bronze);
    }
    if (detailed) {
      for (const face of [-1,1]) {
        joint(x,161,face*8,8.1,8.1,1.4,1.1,enamel).rotation.z = Math.PI/4;
        ring(x,161,face*8.8,2.39,.43,edge);
      }
    }
  }
  // The stacked crests are double-sided. A hollow tie leaves sky visible
  // between the rosettes, even when viewed from the far shore.
  band(0,132,2.86,58,wood);
  for (const face of [-1,1]) {
    for (const [y,r,z] of [[111,6.1,5.5],[132.5,9.4,9.4],[161,6.4,6.5]]) {
      const disc = band(0,y,r,2.6,enamel);
      disc.rotation.x = Math.PI/2;
      disc.position.z = face*z;
      ring(0,y,face*(z+1.18),r*.9,.66,bronze);
      ring(0,y,face*(z+1.35),r*.52,.37,edge);
      const boss = put(new THREE.SphereGeometry(r*.39,16,9),bronze,0,y,face*(z+1.3));
      boss.scale.z = .47;
      if (detailed) for (let i=0;i<12;i++) {
        const a = i*Math.PI/6;
        const petal = put(new THREE.SphereGeometry(.076*r,7,5),edge,
          r*.713*Math.sin(a),y-r*.713*Math.cos(a),face*(z+1.27));
        petal.scale.y = 1.63;
        petal.rotation.z = -a;
      }
    }
    for (const x of [-4.8,4.8]) {
      const tie = ring(x,149,face*4.7,6.05,1.18,bronze);
      tie.scale.y=.87;
      tie.rotation.z = x*.09;
    }
    ring(0,149,face*5.5,3.2,.66,edge);
  }
  env.add(gate);
  return gate;
}
