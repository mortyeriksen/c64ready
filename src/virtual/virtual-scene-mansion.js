// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import * as THREE from 'three';
import { addCrtLight, animateCrtLight } from './virtual-crt-light.js';
import { fetchSceneAsset, wantsLargeModels } from './virtual-scene-common.js';
import { coolCrater, plume } from './virtual-mansion-crater.js';
import { weatherAt, weatherSky } from './virtual-mansion-weather.js';
import { bats } from './virtual-mansion-night.js';
import { pavingStones } from './virtual-mansion-path.js';
import { mansion, windowSpill } from './virtual-mansion-house.js';
import { elevation, hillside } from './virtual-mansion-hill.js';

const base = (import.meta.env?.BASE_URL || '/') + 'models/';
function files(large) {
  const suffix = large ? '.webp' : '_small.webp';
  return ['mansion_night' + suffix, 'mansion_meadow' + suffix, 'ik_stone' + suffix, 'ik_contact.webp'].map(
    (name) => base + name,
  );
}

function night(env, sky, weather) {
  const dome = new THREE.SphereGeometry(370, 96, 52);
  const { position, uv } = dome.attributes;
  for (let i = 0; i < uv.count; i++) {
    // Longitude zero points down the path. Clamp the sparse polar cap.
    const angle = (0.5 - uv.getX(i)) * Math.PI * 2;
    const pitch = (uv.getY(i) - 0.5) * Math.PI;
    const r = 370 * Math.cos(pitch);
    position.setXYZ(i, r * Math.sin(angle), 370 * Math.sin(pitch), -r * Math.cos(angle));
    uv.setXY(i, 1 - uv.getX(i), (1.22 - pitch) / (Math.PI * 0.5));
  }
  const material = new THREE.MeshBasicMaterial({ map: sky, side: THREE.BackSide, fog: false });
  const skyMesh = new THREE.Mesh(dome, material);
  weatherSky(skyMesh, weather);
  skyMesh.frustumCulled = false;
  env.add(skyMesh);
}

// One moving streak and a burst of embers, in hill coordinates. The glow
// shares the impact time and stays on the ground as the embers disperse.
function meteor(env, detailed) {
  const pos = [],
    colors = [];
  for (let i = 0; i < 64; i++) {
    const angle = i * 2.4,
      r = 0.13 * (i % 11);
    pos.push(r * Math.cos(angle), 1.1 + 2.1 * Math.sin(i * 4.9) ** 2, r * Math.sin(angle));
    colors.push(4, 1.64 - 0.11 * (i % 12), 0.11);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const sparks = new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      size: 0.134,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const flight = new THREE.Group();
  const tail = new THREE.ConeGeometry(0.15, 5, 9);
  tail.translate(0, 2.5, 0);
  const streak = new THREE.Mesh(tail, new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.21, 0.025) }));
  streak.rotation.z = -0.983;
  flight.add(
    streak,
    new THREE.Mesh(
      new THREE.SphereGeometry(0.19, 10, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3, 0.67) }),
    ),
  );
  const hit = new THREE.Vector3(13, elevation(13, -24) + 0.12, -24);
  const flash = new THREE.PointLight(0xff5c16, 0, 7 * env.scale.x);
  flash.position.copy(hit);
  flash.position.y += 0.7;
  env.add(sparks, flight, flash);
  const scar = { value: new THREE.Vector4(0, 0, 0, 0) };
  const smoke = plume(env, hit, scar, detailed);
  return { sparks, flight, flash, hit, scar, smoke };
}

function fall(event, t, S) {
  const { sparks, flight, flash, hit } = event;
  const dt = (t % 71) - 5;
  coolCrater(event, dt);
  flight.visible = dt >= -3 && dt < 0;
  sparks.visible = dt >= 0 && dt < 1.42;
  if (flight.visible) flight.position.set(hit.x - 10.5 * dt, hit.y - 7 * dt, hit.z);
  if (sparks.visible) {
    const scale = Math.sqrt(dt);
    sparks.position.set(hit.x, hit.y - 2 * dt * dt, hit.z);
    sparks.scale.set(scale, dt, scale);
    sparks.material.opacity = 1 - dt / 1.42;
  }
  flash.intensity = sparks.visible ? 42 * S * S * Math.exp(-4 * dt) : 0;
}

export const scene = {
  name: 'Maniac Mansion',
  css: 'scene-mansion',
  envInt: 0.061,
  exposure: 1.04,
  bloom: { strength: 0.23, radius: 0.46, threshold: 1.0 },
  grade: { vignette: 0.23, grain: 0.009, split: 0.24, shadow: [0.79, 0.83, 1.14], highlight: [1.07, 1.03, 0.94] },
  bg: [
    [0, '#070627'],
    [1, '#6551aa'],
  ],
  fog: { color: 0x403685, near: 4.6, far: 11 },
  staticShadows: true,
  preload() {
    return Promise.allSettled(files(wantsLargeModels()).map(fetchSceneAsset));
  },
  build(g, { sphere, box, screen, lowPower }) {
    const large = wantsLargeModels(),
      detailed = large && !lowPower;
    const S = sphere.radius * 0.118;
    const env = new THREE.Group();
    env.scale.setScalar(S);
    env.position.set(sphere.center.x, box.min.y, sphere.center.z);
    env.rotation.y = 0.48;
    g.add(env);
    const time = { value: 0 };
    const urls = files(large);
    const maps = urls.map((file, i) => {
      const map = new THREE.Texture();
      if (i !== 3) map.colorSpace = THREE.SRGBColorSpace;
      if (i === 1 || i === 2) map.wrapT = map.wrapS = THREE.RepeatWrapping;
      map.flipY = false;
      return map;
    });
    const [sky, meadow, paving, contact] = maps;
    const weather = { value: new THREE.Vector4(-0.41, 0, 0, 0) };
    night(env, sky, weather);
    const impact = meteor(env, detailed);
    const flag = hillside(env, detailed, meadow, time, impact, weather);
    const glow = { value: new THREE.Vector4(0, 0, 0, 0) };
    const attic = { value: new THREE.Vector2() };
    const hinge = mansion(env, detailed, time, glow, attic, weather);
    const flock = bats(env, time);
    g.add(pavingStones(env, S, paving, contact, detailed));
    // Low cool light from the moon. Keep the neutral studio reflection weak
    // so that the CRT and the violet sky dominate the keyboard and case.
    const moon = new THREE.DirectionalLight(0x83b5ff, 2.13);
    moon.position.copy(sphere.center).addScaledVector(new THREE.Vector3(-0.037, 0.62, -1), S * 55);
    moon.target.position.copy(sphere.center);
    moon.castShadow = true;
    const resolution = detailed ? 1536 : 768;
    moon.shadow.mapSize.set(resolution, resolution);
    moon.shadow.bias = -0.0003;
    moon.shadow.normalBias = S * 0.009;
    Object.assign(moon.shadow.camera, {
      near: 1 * S,
      far: 100 * S,
      left: -11 * S,
      right: 11 * S,
      top: 11 * S,
      bottom: -11 * S,
    });
    const fill = new THREE.DirectionalLight(0x93a2fc, 0.77);
    fill.position.set(-0.68, 0.27, 0.78);
    g.add(moon, moon.target, fill, new THREE.HemisphereLight(0x7596ff, 0x584979, 0.94));
    addCrtLight(g, screen, 13);
    const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;
    g.userData.mansion = {
      env,
      weather,
      moon,
      fill,
      hinge,
      flag,
      time,
      impact,
      glow,
      attic,
      flock,
      driveStart: -Infinity,
      lastRead: -Infinity,
      S,
      reduced,
      start: performance.now() * 0.001,
    };
    fall(impact, 0, S);
    g.userData.disposeScene = () => {
      for (const map of maps) map.image?.close();
    };
    return Promise.all(
      urls.map(async (url, i) => {
        try {
          const image = await createImageBitmap(await fetchSceneAsset(url));
          if (!g.parent) {
            image.close();
            return;
          }
          maps[i].image = image;
          maps[i].needsUpdate = true;
        } catch (error) {
          console.warn('Maniac Mansion: texture unavailable', url, error);
        }
      }),
    );
  },
  animate(g, t, powered, sample, driveOn) {
    const state = g.userData.mansion;
    if (!state.reduced) {
      state.time.value = t - state.start;
      weatherAt(state, state.time.value);
      windowSpill(state.glow.value, state.time.value);
      fall(state.impact, state.time.value, state.S);
      const phase = state.time.value % 71;
      state.flock.visible = phase > 5 && phase < 12;
      // Hold through brief LED gaps. Only a quiet drive lets the shadow
      // pass the window and the light fade, even on a long disk load.
      if (powered && driveOn) {
        if (t - state.lastRead >= 4.8) state.driveStart = t;
        state.lastRead = t;
      }
      const idle = t - state.lastRead;
      const level =
        THREE.MathUtils.smoothstep(t - state.driveStart, 0, 0.26) * (1 - THREE.MathUtils.smoothstep(idle, 4.2, 4.8));
      state.attic.value.set(level, Math.min(idle, 5));
    }
    animateCrtLight(g, t, powered, sample);
  },
};
