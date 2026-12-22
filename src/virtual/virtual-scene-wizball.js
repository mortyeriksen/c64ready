// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import * as THREE from 'three';
import { addCrtLight, animateCrtLight } from './virtual-crt-light.js';
import { fetchSceneAsset, wantsLargeModels } from './virtual-scene-common.js';
import { mesh, pipeWorld, spread, sunlight } from './virtual-wizball-world.js';
import { flow, pigments } from './virtual-wizball-colour.js';

const base = (import.meta.env?.BASE_URL || '/') + 'models/';
function files(large) {
  return [
    base + (large ? 'wizball_sky.webp' : 'wizball_sky_small.webp'),
    base + 'ik_contact.webp',
    base + 'wizball_rock.webp',
  ];
}

// The camera can orbit freely. Keep the sun aligned with the brass world.
function skyDome(env, map) {
  const geo = new THREE.SphereGeometry(300, 96, 48);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.repeat.set(-1, -1);
  map.offset.set(1.25, 1);
  const sky = new THREE.MeshBasicMaterial({ map, side: THREE.BackSide, fog: false });
  sky.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace(
      '#include <project_vertex>',
      `
      vec4 mvPosition = vec4(mat3(modelViewMatrix) * position, 1.);
      gl_Position = projectionMatrix * mvPosition;
    `,
    );
  };
  mesh(env, geo, sky, 0, 0, 0).frustumCulled = false;
  return sky;
}

// Slow parallax between the far stars and the floating islands. The same
// vertex buffer holds all the motes and the fixed reduced-motion pose.
function stardust(env, detailed) {
  const positions = [],
    colors = [];
  const time = { value: 0 };
  for (let i = 0; i < (detailed ? 1600 : 650); i++) {
    const angle = i * 2.39996,
      r = 12 + 24 * Math.sin(i * 34.31) ** 2;
    positions.push(r * Math.cos(angle), (i % 17) - 6 + Math.sin(31 * i), r * Math.sin(angle));
    colors.push(i % 4 === 0 ? 2.1 : 0.23, 0.8 + 0.3 * Math.sin(i), i % 4 === 0 ? 0.18 : 1.33);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const material = new THREE.PointsMaterial({
    size: 0.092,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  material.onBeforeCompile = (s) => {
    s.uniforms.drift = time;
    s.vertexShader =
      'uniform float drift;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      float phase=position.x*7.+position.y;
      transformed.y+=.37*sin(phase+drift*.39);
      transformed.x+=.64*cos(phase+drift*.21);
      vColor*=.06+pow(.5+.5*sin(phase+drift),6.)*.89;
    `,
      );
  };
  env.add(new THREE.Points(geometry, material));
  return time;
}

function dais(g, sphere, box, contact, brass, wave) {
  // The contact atlas is centred on the model bounds in X and the front
  // of the monitor in Z. Its origin moves with the dial, not the islands.
  const surface = new THREE.CircleGeometry(sphere.radius * 0.885, 160).rotateX(-Math.PI / 2);
  const pos = surface.attributes.position;
  const uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, 0.5 + pos.getX(i) / 14, 0.5 + pos.getZ(i) / 14);
  }
  surface.setAttribute('uv1', uv);
  contact.channel = 1;
  const deck = new THREE.MeshStandardMaterial({ aoMap: contact, roughness: 0.79, metalness: 0.16 });
  deck.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      vec2 p = vAoMapUv-.5;
      float d = length(p);
      float grain = fract(sin(dot(floor(p*2000.),vec2(13.15,71.37)))*1248.);
      diffuseColor.rgb *= .82+.25*grain+.04*sin(900.*d);
    `,
    );
    spread(s, wave);
    // AO alone affects indirect light. Keep the contact footprint under the
    // sunlight, screen spill and passing wave too.
    s.fragmentShader = s.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      float penumbra=texture2D(aoMap,vAoMapUv,2.).r;
      outgoingLight*=mix(.14,1.,ambientOcclusion*penumbra);
      #include <opaque_fragment>
    `,
    );
  };
  const floor = mesh(g, surface, deck, sphere.center.x, box.min.y + 0.000608, sphere.center.z + 0.97);
  floor.receiveShadow = true;
  floor.name = 'Wizball dial';
  const rim = new THREE.LatheGeometry(
    [
      [0.83, -0.048],
      [0.88, -0.028],
      [0.89, -0.018],
      [0.89, -0.006],
      [0.885, 0],
      [0.87, 0],
      [0.867, -0.004],
    ].map((p) => new THREE.Vector2(...p)),
    160,
  );
  const trim = mesh(g, rim, brass, floor.position.x, box.min.y, floor.position.z);
  trim.scale.setScalar(sphere.radius);
  const dial = new THREE.RingGeometry(0.796, 0.875, 192).rotateX(-Math.PI / 2);
  const marks = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
  marks.onBeforeCompile = (s) => {
    s.vertexShader =
      'varying vec2 dial;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ndial=position.xz;');
    s.fragmentShader =
      'varying vec2 dial;\n' +
      s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      float r=length(dial);
      float a=atan(dial.y,dial.x)*30.55775;
      float tick=step(.848,r)*step(.81,fract(a))+step(.818,r)*step(.97,fract(a/8.));
      diffuseColor.a=clamp(tick+step(abs(r-.805),.002)+step(abs(r-.861),.002),0.,1.);
      #include <opaque_fragment>
    `,
      );
    spread(s, wave);
  };
  mesh(g, dial, marks, floor.position.x, box.min.y + 0.003, floor.position.z).scale.setScalar(sphere.radius);
  return { deck, marks };
}

function lights(g, env, scale, detailed) {
  const sun = new THREE.DirectionalLight(0xffffff, 1.93);
  sun.position.set(-18, 7.05, -17);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(detailed ? 1536 : 768);
  sun.shadow.normalBias = 0.009 * scale;
  sun.shadow.bias = -0.0003;
  const d = 8.3 * scale;
  Object.assign(sun.shadow.camera, { left: -d, right: d, top: d, bottom: -d, near: scale, far: 45 * scale });
  const rim = new THREE.DirectionalLight(0xffffff, 1.34);
  rim.position.set(5, 5.6, -7);
  const fill = new THREE.HemisphereLight(0xffffff, 0x474052, 0.79);
  const green = new THREE.PointLight(0x39ff65, 4 * scale * scale, 10 * scale);
  green.position.set(-6.6, 2.2, -4.7);
  const red = new THREE.PointLight(0xff531a, 6 * scale * scale, 10 * scale);
  red.position.set(6.8, 2.2, -4.8);
  env.add(sun, sun.target, rim, rim.target, green, red);
  g.add(fill);
  const spill = new THREE.PointLight(0xffffff, 0, 11 * scale);
  env.add(spill);
  return { sun, rim, fill, spill };
}

function colour(state) {
  const { stages, sky, deck, marks, sun, rim, fill } = state;
  const a = THREE.MathUtils.smoothstep(stages.x, 0.33, 0.62);
  const b = THREE.MathUtils.smoothstep(stages.y, 0.33, 0.62);
  const c = THREE.MathUtils.smoothstep(stages.z, 0.33, 0.62);
  sky.color.setRGB(0.54 + 0.55 * c, 0.48 + 0.55 * b, 0.44 + 0.55 * b);
  deck.color.setRGB(0.09 - 0.074 * a, 0.09 - 0.018 * b, 0.09 - 0.018 * b);
  marks.color.setRGB(0.48 + 0.57 * c, 0.48 + 0.15 * c, 0.48 - 0.32 * a);
  sun.color.setRGB(1, 0.94 - 0.44 * b, 0.86 - 0.74 * a);
  rim.color.setRGB(0.75 - 0.71 * b, 0.77, 0.8 + 0.2 * c);
  fill.color.setRGB(0.88 - 0.29 * b, 0.88, 0.88 + 0.12 * c);
}

export const scene = {
  name: 'Wizball Pipeworks',
  css: 'scene-wizball',
  envInt: 0.128,
  exposure: 0.95,
  grade: { vignette: 0.31, grain: 0.008, split: 0.24, shadow: [0.73, 0.96, 1.16], highlight: [1.08, 0.98, 0.86] },
  bloom: { strength: 0.19, radius: 0.45, threshold: 1.12 },
  fog: { color: 0x074355, near: 2.58, far: 6.2 },
  staticShadows: true,
  preload() {
    return Promise.allSettled(files(wantsLargeModels()).map(fetchSceneAsset));
  },
  build(g, { sphere, box, screen, lowPower }) {
    const large = wantsLargeModels(),
      detailed = large && !lowPower;
    const env = new THREE.Group(),
      scale = sphere.radius / 7.75;
    env.scale.setScalar(scale);
    env.rotation.y = 0.47;
    env.position.set(sphere.center.x, box.min.y, sphere.center.z + 0.62);
    g.add(env);
    const maps = [new THREE.Texture(), new THREE.Texture(), new THREE.Texture()];
    const stages = new THREE.Vector3();
    const wave = {
      passes: { value: stages },
      front: { value: new THREE.Vector4() },
      tint: { value: new THREE.Color() },
      unitSize: { value: scale },
    };
    const pipes = pipeWorld(env, wave, detailed, maps[2]);
    const state = (g.userData.wizball = {
      ...pipes,
      ...pigments(env, pipes, detailed),
      ...dais(g, sphere, box, maps[1], pipes.brass, wave),
      ...lights(g, env, scale, detailed),
      sky: skyDome(env, maps[0]),
      wave,
      stages,
      drift: stardust(env, detailed),
      reduced: !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
      start: NaN,
      lastRead: -Infinity,
      firstRead: -Infinity,
      lift: 0,
    });
    sunlight(env, state.sun, pipes.towers, state.drift, maps[2], detailed);
    addCrtLight(g, screen, 12);
    flow(state, state.reduced ? 7.4 : 0);
    colour(state);
    g.userData.disposeScene = () => {
      for (const m of maps) m.image?.close();
    };
    return Promise.all(
      files(large).map(async (url, i) => {
        try {
          const bitmap = await createImageBitmap(await fetchSceneAsset(url));
          if (!g.parent) {
            bitmap.close();
            return;
          }
          maps[i].image = bitmap;
          maps[i].needsUpdate = true;
        } catch (e) {
          console.warn('Wizball Pipeworks: texture unavailable', url, e);
        }
      }),
    );
  },
  animate(g, t, powered, sample, driveOn) {
    const w = g.userData.wizball;
    if (!w.reduced) {
      if (Number.isNaN(w.start)) w.start = t;
      const age = t - w.start;

      if (powered && driveOn) {
        if (t - w.lastRead > 1.2) w.firstRead = t;
        w.lastRead = t;
      }
      const idle = t - w.lastRead;
      const drop = THREE.MathUtils.smoothstep(idle, 0.48, 0.92);
      const rebound = idle > 0.92 && idle < 1.2 ? 0.13 * Math.sin(((idle - 0.92) * Math.PI) / 0.28) : 0;
      w.lift = THREE.MathUtils.smoothstep(t - w.firstRead, 0, 0.32) * (1 - drop) + rebound;
      w.drift.value = age;
      flow(w, age);
      colour(w);
    }
    animateCrtLight(g, t, powered, sample);
  },
};
