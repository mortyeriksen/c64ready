// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import * as THREE from 'three';

// Soft streaks at the gate joints, airborne dust and distant pairs of lights
// share a single batch. The clock drives all drift in the vertex shader.
export function highwayLights({ uMotion, uOrigin }, detailed) {
  const points = [], offsets = [], indices = [];
  function light(x, y, z, w, h, type) {
    const i = points.length / 3;
    for (let j = 0; j < 4; j++) {
      points.push(x, y, z);
      offsets.push(j === 1 || j === 2 ? w : -w, j < 2 ? -h : h, type);
    }
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  for (const side of [-1, 1]) {
    for (const z of [-5, -18, -36]) {
      light(side * 11.5, 5.4, z + .24, 3.2, .135, 0);
      light(side * 10.8, .8, z + .24, 2.35, .095, 0);
    }
    for (let i = 0; i < 3; i++) {
      for (const d of [-.38, .38]) light(side * (i * 4 + 2) + d, .76, -91 - i * 4, .33, .18, 2);
    }
  }
  for (let i = 0; i < (detailed ? 192 : 42); i++) {
    const size = .022 + .025 * (i % 7) / 7;
    light(13 * Math.sin(i * 93), .3 + 5.8 * (i * 47 % 101) / 101, -6.5 - i % 23, size, size, 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setAttribute('offset', new THREE.Float32BufferAttribute(offsets, 3));
  geo.setIndex(indices);
  const material = new THREE.ShaderMaterial({
    uniforms: { uMotion, uOrigin },
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    vertexShader: `
      uniform vec2 uMotion;
      uniform vec4 uOrigin;
      attribute vec3 offset;
      varying vec2 vCorner;
      varying vec3 vTint;
      void main() {
        vec3 p=position;
        float t=uMotion.y;
        vCorner=sign(offset.xy);
        vTint=p.x>0.?vec3(.14,.61,1.):vec3(1.,.18,.44);
        if(offset.z==1.) {
          p.x+=.57*sin(t*.43+p.y*7.);
          p.y+=.26*sin(t*.65+p.x*2.);
          vTint=mix(vTint,vec3(1.),.37)*(.32+.17*sin(t+p.z));
        } else if(offset.z==2.) {
          p.x+=sign(p.x)*sin(t*.35+p.z)*1.46;
          vTint=p.x>0.?vec3(1.,.13,.04):vec3(1.3,1.1,.76);
        } else vTint*=.72+.18*sin(t+p.z);
        vec2 eye=cameraPosition.xz-uOrigin.xz;
        vec2 offsetXZ=(modelMatrix*vec4(p,1.)).xz-uOrigin.xz;
        float depth=dot(offsetXZ,eye)*uOrigin.w/max(.01,length(eye));
        vTint*=1.-smoothstep(.8,4.9,depth);
        p.xy+=offset.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec2 vCorner;
      varying vec3 vTint;
      void main(){
        float f=max(0.,1.-length(vCorner));
        gl_FragColor=vec4(vTint*f*f,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const lights = new THREE.Mesh(geo, material);
  lights.name = 'Highway lights';
  lights.renderOrder = 3;
  lights.frustumCulled = false;
  return lights;
}
