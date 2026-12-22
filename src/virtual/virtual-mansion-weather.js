// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import * as THREE from 'three';

const { smoothstep } = THREE.MathUtils;

// Red stores wind-swept cloud density. Green holds one branching stroke.
// Both are sampled on the sky dome so the camera can orbit freely.
function skyDetail() {
  const width = 256,
    height = 128;
  let seed = 1987;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
  const data = new Uint8Array(width * height * 2);
  const field = Float32Array.from({ length: width * height }, random);
  function noise(x, y) {
    const i = Math.floor(x),
      j = Math.floor(y);
    const a = smoothstep(x - i, 0, 1),
      b = smoothstep(y - j, 0, 1);
    const r = (j & 127) * 256,
      s = ((j + 1) & 127) * 256;
    const m = i & 255,
      n = (i + 1) & 255;
    return (1 - b) * ((1 - a) * field[r + m] + a * field[r + n]) + b * ((1 - a) * field[s + m] + a * field[s + n]);
  }
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const x = i / 46,
        y = j / 14 + 1.3 * noise(x, j / 65);
      const cloud =
        0.51 * noise(x, y) + 0.28 * noise(2 * x, 2 * y) + 0.14 * noise(4 * x, 4 * y) + 0.07 * noise(12 * x, 8 * y);
      data[(j * width + i) * 2] = Math.round(255 * smoothstep(cloud, 0.32, 0.79));
    }
  function bolt(x, y, length, slope, strength) {
    const branch = Math.floor(0.55 * length);
    for (let j = 0; j < length; j++) {
      if (j % 6 === 0) slope = slope * 0.42 + (random() - 0.5) * 2.6;
      x += slope + (random() - 0.5) * 1.6;
      if (j === branch && length > 26) bolt(x, y + j, Math.floor(length * 0.42), -slope * 2.7, strength * 0.48);
      if (x < 5 || x >= width - 5 || y + j >= height) break;
      for (let dx = -4; dx <= 4; dx++) {
        const offset = 2 * ((y + j) * width + Math.floor(x) + dx) + 1;
        const distance = Math.abs(Math.floor(x) + dx - x);
        const value =
          strength *
          (1 - (j / length) * 0.55) *
          (0.86 * Math.exp(-distance * distance) + 0.14 * Math.exp(-distance * 0.49));
        data[offset] = Math.max(data[offset], Math.round(255 * value));
      }
    }
  }
  bolt(126, 0, 124, 0.5, 1);
  const tex = new THREE.DataTexture(data, width, height, THREE.RGFormat);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export function weatherSky(mesh, weather) {
  const detail = skyDetail();
  mesh.userData.disposeScene = () => detail.dispose();
  mesh.material.onBeforeCompile = (shader) => {
    shader.uniforms.uFront = weather;
    shader.uniforms.uDetail = { value: detail };
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `
      vec4 mvPosition = vec4(mat3(modelViewMatrix)*transformed,1.);
      gl_Position = projectionMatrix*mvPosition;
      gl_Position.z = gl_Position.w;
    `,
    );
    shader.fragmentShader =
      'uniform vec4 uFront; uniform sampler2D uDetail;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
      #include <map_fragment>
      vec2 sky = vec2((vMapUv.x-.5)*6.2831853,1.22-vMapUv.y*1.5707963);
      vec2 uvCloud = (sky-vec2(uFront.x,-.034))*vec2(1.22,4.9)+.5;
      float edge = max(abs(uvCloud.x-.5),abs(uvCloud.y-.5));
      float fade = smoothstep(-.41,-.17,uFront.x)*(1.-smoothstep(1.26,1.633,uFront.x));
      float cover = fade*texture2D(uDetail,uvCloud).r*(1.-smoothstep(.16,.49,edge));
      vec3 moonHaze = vec3(.17,.19,.43)*exp(-length(sky-vec2(.286,-.038))*6.);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.035,.033,.103)+moonHaze,cover*.87);
      if(uFront.y>0.){
        vec2 delta = sky-vec2(-.59,-.03);
        vec2 storm = delta*vec2(1.64,-3.)+.5;
        vec2 stormTex = texture2D(uDetail,storm).rg;
        float rim = max(abs(storm.x-.5),abs(storm.y-.5));
        float clouds = mix(stormTex.r,.26,smoothstep(.32,.5,rim));
        float glow = exp(-dot(delta,delta)*14.)*(.26+.46*clouds);
        float bolt = stormTex.g*(1.-smoothstep(.35,.5,rim));
        diffuseColor.rgb += vec3(.51,.65,1.)*uFront.y*(glow+bolt*3.9);
      }
    `,
      );
  };
}

// Cloud centre, distant lightning, door opening and gust amplitude.
// Offset events leave long stretches with just the grass and night insects.
export function weatherAt(state, elapsed) {
  const t = elapsed % 71;
  const cloud = 0.286 + (t - 24) * 0.029;
  const shade = 1 - smoothstep(Math.abs(t - 24), 1, 12);
  const storm = elapsed % 142;
  const flash = smoothstep(storm, 34.1, 34.29) * (1 - smoothstep(storm, 34.29, 35.22));
  const door = smoothstep(t, 43, 45.5) * (1 - smoothstep(t, 48.7, 51.4));
  const gust = 1 - smoothstep(Math.abs(((elapsed + 19) % 23) - 11.5), 0.2, 3.9);
  state.weather.value.set(cloud, flash, door, gust);
  state.moon.intensity = 2.13 * (1 - 0.39 * shade) + flash * 3.4;
  state.fill.intensity = 0.77 * (1 - 0.2 * shade);
  state.hinge.rotation.y = -door * 1.37;
  state.flag.rotation.z = gust * (0.046 * Math.sin(elapsed * 13) + 0.035 * Math.sin(elapsed * 6.4));
}
