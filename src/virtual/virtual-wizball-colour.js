// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import * as THREE from 'three';
import { mergeStatic } from './virtual-scene-common.js';
import { mesh } from './virtual-wizball-world.js';

function glass(color) {
  const mat = new THREE.MeshPhongMaterial({
    color,
    shininess: 72,
    specular: 0xffffff,
    emissive: color,
    emissiveIntensity: 0.052,
  });
  mat.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      outgoingLight *= .43;
      float rim = 1.-max(0.,dot(normal,normalize(vViewPosition)));
      float caustic = smoothstep(.28,.92,-normal.y);
      outgoingLight += diffuseColor.rgb * (.95*caustic+1.3*rim*rim)
        + vec3(.55,.83,.91)*pow(rim,4.);
      #include <opaque_fragment>
    `,
    );
  };
  return mat;
}

export function pigments(env, pipes, detailed) {
  const { left, right, z, brass } = pipes;
  const sphere = new THREE.SphereGeometry(1, detailed ? 32 : 20, detailed ? 24 : 14);
  const paints = [glass(0xe10909), glass(0x00c438), glass(0x2379ff)];
  const pearls = [];
  for (let i = 0; i < 8; i++) pearls.push(mesh(env, sphere, paints[1], left, 0, z));
  const drops = [];
  for (let i = 0; i < 8; i++) drops.push(mesh(env, sphere, paints[0], right, 0, z));
  const splash = mesh(env, new THREE.TorusGeometry(1, 0.035, 6, 32), paints[0], right, 1.92, z);
  splash.rotation.x = Math.PI / 2;
  const pots = new THREE.Group();
  env.add(pots);
  pots.name = 'Pigment cauldrons';
  const profile = [
    [0.13, 0],
    [0.37, 0.07],
    [0.47, 0.31],
    [0.45, 0.53],
    [0.32, 0.76],
    [0.48, 0.95],
    [0.39, 0.95],
    [0.27, 0.76],
    [0.38, 0.53],
    [0.4, 0.31],
    [0.31, 0.13],
    [0, 0.06],
  ].map((p) => new THREE.Vector2(...p));
  const bowl = new THREE.LatheGeometry(profile, 24, 0.94, Math.PI * 1.4);
  const liquid = [];
  const origins = [];
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 1.84;
    mesh(pots, bowl, brass, x, 3.01, -19).scale.setScalar(1.31);
    mesh(pots, new THREE.TorusGeometry(0.57, 0.061, 8, 32), brass, x, 4.25, -19).rotation.x = Math.PI / 2;
    mesh(pots, new THREE.TorusGeometry(0.31, 0.066, 8, 32), brass, x, 3.065, -19).rotation.x = Math.PI / 2;
    liquid.push(mesh(env, sphere, paints[i], x, 3.46, -19));
    origins.push(env.localToWorld(new THREE.Vector3(x, 3.6, -19)));
  }
  mergeStatic(pots);
  const orb = mesh(env, sphere, glass(0x0aff66), 0, 0, 0);
  orb.scale.setScalar(0.49);
  orb.material.emissiveIntensity = 0.27;
  const companion = mesh(env, sphere, paints[1], 0, 0, 0);
  companion.scale.setScalar(0.202);
  const path = new THREE.BufferGeometry();
  const count = detailed ? 72 : 36;
  const positions = new THREE.BufferAttribute(new Float32Array(3 * count), 3).setUsage(THREE.DynamicDrawUsage);
  const colors = [];
  for (let i = 0; i < count; i++) {
    const v = (1 - i / count) ** 2;
    colors.push(0.36 * v, 2.1 * v, 0.71 * v);
  }
  path.setAttribute('position', positions);
  path.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const trail = new THREE.Points(
    path,
    new THREE.PointsMaterial({
      size: 0.065,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      vertexColors: true,
    }),
  );
  trail.frustumCulled = false;
  env.add(trail);
  return { pearls, paints, drops, splash, liquid, origins, orb, companion, trail, point: new THREE.Vector3() };
}

const step = THREE.MathUtils.smoothstep;
const mix = THREE.MathUtils.lerp;

// Sample the whole trajectory from the same clock, including the trailing bead
// and sparks. No frame history is needed after a pause or a slow frame.
function flight({ left, right, z }, p, t) {
  if (t < 3) {
    p.set(left, 0.65 + 1.68 * Math.max(0, t), z);
  } else if (t < 5) {
    const f = (t - 3) / 2;
    p.set(mix(left, -4.64, f * f), 5.69 + f * (3.3 - 2.35 * f), mix(z, -19, step(f, 0, 1)));
  } else if (t < 9) {
    const f = ((t - 5) * 0.5) % 1;
    p.set(-4.64 + 2.32 * (t - 5), 6.64 + 2.12 * f * (1 - f), -19);
  } else if (t < 12) {
    const f = (t - 9) / 3;
    // Curve in front of the suspended shelf, then fall into the open pipe.
    p.set(mix(4.64, right, f * (2 - f)), 6.64 - 0.77 * f - 1.61 * f * f, mix(-19, z, step(f, 0.3, 1)));
  } else {
    const f = Math.min(1, t - 12);
    p.set(right, 4.26 - 1.89 * f - 1.38 * f * f, z);
  }
}

function fly(w, t) {
  const { orb, companion, trail, point } = w;
  flight(w, orb.position, t);
  flight(w, companion.position, t - 0.38);
  orb.visible = t < 13;
  companion.visible = t < 13.38;
  trail.visible = !w.reduced && t < 13.6 && t > 0.55;
  if (!trail.visible) return;
  const positions = trail.geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const f = i / positions.count;
    flight(w, point, t - 0.88 * f);
    const spread = f * 0.26;
    positions.setXYZ(
      i,
      point.x + spread * Math.sin(i * 9.4 + t * 5),
      point.y + spread * Math.cos(i * 2.4 + t * 4),
      point.z,
    );
  }
  positions.needsUpdate = true;
}

const interval = 3,
  travel = 2.5,
  period = 18;
function transfer(w, t) {
  const { right, z, drops, paints, liquid, splash, stages } = w;
  const cycle = t % period;
  const target = Math.min(2, Math.floor(cycle / interval));
  const age = cycle - target * interval;
  const paint = paints[target];
  for (let i = 0; i < drops.length; i++) {
    const bead = drops[i],
      a = age - 0.046 * i;
    bead.visible = a >= 0 && a < travel;
    if (!bead.visible) continue;
    bead.material = paint;
    const r = (i === 0 ? 0.24 : 0.132 - i * 0.013) * step(a, 0, 0.16);
    if (a < 1) {
      bead.position.set(right, 5.65 - 3.82 * a * a, z);
      bead.scale.set(r, r * (1 + 0.56 * a), r);
    } else {
      const u = (a - 1) / (travel - 1);
      const f = 1 - (1 - u) ** 2;
      bead.position.set(mix(right, liquid[target].position.x, f), 1.83 + u * (10 - 8.52 * u), mix(z, -19, f));
      bead.scale.setScalar(r);
    }
  }
  const ripple = cycle > 12 ? cycle - 12.82 : age - 1;
  splash.visible = !w.reduced && ripple >= 0 && ripple < 0.49;
  splash.material = cycle > 12 ? paints[1] : paint;
  if (splash.visible) {
    splash.scale.setScalar(0.08 + 1.56 * ripple);
    splash.position.y = 1.92 + 0.14 * Math.sin((Math.PI * ripple) / 0.49);
  }
  for (let i = 0; i < 3; i++) {
    const elapsed = t - travel - i * interval;
    const progress = w.reduced ? 1 : THREE.MathUtils.clamp(elapsed / 2.8, 0, 1);
    stages.setComponent(i, progress);
    const arrival = cycle - travel - i * interval;
    const flash = w.reduced ? 0 : step(arrival, 0, 0.15) * (1 - step(arrival, 0.15, 0.75));
    const height = 0.102 + 0.37 * (w.reduced ? 1 : step(elapsed, 0, 0.55)) + 0.085 * flash;
    liquid[i].scale.set(0.46, height, 0.46);
    liquid[i].position.y = 3.16 + height;
    paints[i].emissiveIntensity = 0.13 + flash * 1.8;
  }
}

// The front takes the same time to reach the keyboard on both model sizes.
// A local light sweeps along the case without changing the live CRT material.
function wavefront(w, t) {
  const { wave, origins, paints, spill } = w;
  const clock = (t % period) - travel;
  const index = THREE.MathUtils.clamp(Math.floor(clock / interval), 0, 2);
  const age = clock - interval * index;
  const source = origins[index];
  const r = age * 14;
  wave.front.value.set(source.x, source.y, source.z, w.reduced ? -10 : r);
  const intensity = !w.reduced && age >= 0 ? step(age, 0, 0.21) * (1 - step(age, 1.84, 2.88)) : 0;
  wave.tint.value.copy(paints[index].color).multiplyScalar(intensity * (t > period ? 0.42 : 1));
  spill.color.copy(wave.tint.value);
  spill.position.set((index - 1) * 1.84, 3.6, THREE.MathUtils.clamp(r - 19, -6, 7));
  spill.intensity = w.reduced ? 0 : 14 * wave.unitSize.value ** 2 * step(r, 11, 16) * (1 - step(r, 22, 27));
}

export function flow(state, t) {
  const { rings, pearls, orb } = state;
  fly(state, t % period);
  transfer(state, t);
  wavefront(state, t);
  for (let i = 0; i < pearls.length; i++) {
    const p = (t * 0.29 + i / pearls.length) % 1;
    const bead = pearls[i];
    bead.position.y = 1.29 + 5.6 * p;
    const clearance = step(bead.position.distanceToSquared(orb.position), 0.25, 0.86);
    bead.scale.setScalar(0.23 * (1 - p * 0.8) * step(1 - p, 0, 0.1) * clearance);
  }
  for (let i = 0; i < rings.length; i++) {
    const home = 2.57 + i * 1.235;
    const phase = (t * 0.29 - (home - 1.29) / 5.6) * Math.PI * 16;
    rings[i].position.y = home + 0.045 * Math.sin(phase) + (i === 0 ? 0.51 * state.lift : 0);
  }
}
