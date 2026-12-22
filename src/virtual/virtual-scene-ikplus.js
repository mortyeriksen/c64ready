// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import * as THREE from 'three';
import { animateDusk, fallenLeaves, incense, fireflies, fishingBoat, pagoda, sparring } from './virtual-ik-dusk.js';
import { finishes, lightCase, lightPaving, materialFiles, stoneRelief } from './virtual-ik-materials.js';
import { garden, headlands, mapleLight } from './virtual-ik-garden.js';
import { torii } from './virtual-ik-torii.js';
import { shadeShore } from './virtual-ik-shore.js';
import { Water } from 'three/examples/jsm/objects/Water.js';
import { addCrtLight, animateCrtLight } from './virtual-crt-light.js';
import { fetchSceneAsset, wantsLargeModels, markShared, mergeStatic } from './virtual-scene-common.js';
import { cacheWaterReflection } from './virtual-reflection-cache.js';

const BASE = (import.meta.env?.BASE_URL || '/') + 'models/';
const CONTACT = BASE + 'ik_contact.webp';
const FIGHTERS = BASE + 'ik_sparring.webp';
const stoneFile = large => BASE + (large ? 'ik_stone.webp' : 'ik_stone_small.webp');
const bayFile = large => BASE + (large ? 'ik_bay.webp' : 'ik_bay_small.webp');

// The headlands and the setting sun share a single panorama, including
// the sky seen in the mirror. No additive billboards cross the waterline.
function bay(env, group, large, dusk) {
  const tex = new THREE.Texture();
  tex.flipY = false;
  tex.wrapS = THREE.RepeatWrapping;
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: true, fog: false,
    uniforms: { dusk, uBay: { value: tex }, uReady: { value: false } },
    vertexShader: `
      varying vec3 vP;
      void main(){
        vP=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 vP;
      uniform sampler2D uBay;
      uniform bool uReady;
      uniform vec4 dusk;
      void main(){
        vec3 d=normalize(vP);
        float x=atan(d.x,-d.z);
        vec2 uv=vec2(.5+(x+.6*sin(x))*.159155,(d.y+.14)/.86);
        // Drift only the clouds. The headland mask stays anchored.
        uv.x += .012*sin(dusk.z*.008)*smoothstep(.22,.48,d.y);
        // Use local azimuth derivatives where the two ends of the sky meet.
        vec2 dx=dFdx(uv), dy=dFdy(uv);
        dx.x-=round(dx.x); dy.x-=round(dy.x);
        vec4 sky=uReady?textureGrad(uBay,uv,dx,dy):vec4(.83,.4,.32,1.);
        float day=dusk.x, blue=dusk.y;
        float dist=length(vec2(x,d.y-.025-.049*day+.129*blue));
        float halo=exp(-max(0.,dist-.055)*9.);
        float disc=(1.-smoothstep(.047,.049,dist))*smoothstep(.14,.74,sky.a);
        vec3 c=pow(sky.rgb,vec3(2.18))*1.4;
        c*=vec3(1.+.07*day, .92+.29*day, .87+.12*day);
        // Valley mist is behind the silhouettes along the near shoreline.
        float low = d.y-.034-.014*sin(13.*x+.012*dusk.z)-.009*sin(29.*x-.019*dusk.z);
        float haze = (1.-sky.a)*(1.-smoothstep(.008,.076,abs(low)));
        c=mix(c,vec3(.39,.144,.182),haze*.26);
        c+=vec3(.44,.107,.024)*halo;
        c=mix(c,vec3(2.4,1.74,.73)+day*vec3(.27,.33,.16),disc);
        float luma=dot(c,vec3(.27,.60,.13));
        vec3 twilight=vec3(.009,.023,.074)+vec3(.065,.15,.34)*sqrt(luma);
        twilight*=.5+.5*sky.a;
        c=mix(c,twilight+vec3(.018,.038,.067)*haze,blue);
        if (blue>.06 && d.y>.04) {
          vec2 m=vec2(x+.271,d.y-.192-.109*blue);
          float moon=1.-smoothstep(.029,.030,length(m));
          moon*=smoothstep(.026,.027,length(m-vec2(.012,.006)));
          vec2 grid=vec2(x*50.93,d.y*55.);
          vec2 id=floor(grid);
          float seed=fract(sin(dot(id,vec2(57.47,91.13)))*4583.146);
          float star=(1.-smoothstep(.0,.092,length(fract(grid)-.5)))*smoothstep(.871,1.,seed);
          float clearSky=sky.a*smoothstep(.05,.21,d.y)*(1.-smoothstep(.24,.73,luma));
          c+=vec3(.62,.76,1.)*star*clearSky*blue;
          c+=vec3(1.12,.98,.85)*sky.a*blue*(moon+.09*exp(-21.*length(m)));
        }
        gl_FragColor=vec4(c,1.);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(83, 72, 36), material);
  sky.position.z = 8;
  sky.renderOrder = -2;
  env.add(sky);
  sky.userData.disposeScene = () => { tex.dispose(); tex.image?.close(); };
  return fetchSceneAsset(bayFile(large)).then(blob => createImageBitmap(blob, {
    colorSpaceConversion: 'none', premultiplyAlpha: 'none',
  })).then(image => {
    if (!group.parent) { image.close(); return; }
    tex.image = image;
    tex.needsUpdate = true;
    material.uniforms.uReady.value = true;
  }).catch(e => console.warn('IK+ Sunset: bay unavailable.', e));
}

// A single alpha-cut silhouette supplies fine branches on both shores.
// Three crossed cards per tree keep the crown full from the side.
function pineTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(127, 4); ctx.lineTo(137, 512); ctx.lineTo(120, 512); ctx.closePath();
  let seed = 1541;
  const rand = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296;
  for (let i = 0; i < 145; i++) {
    const side = i % 2 ? -1 : 1;
    const y = 9 + i * 2.85, w = (4 + y * .27) * (.37 + rand() * .63);
    for (let j = 0; j < 20; j++) {
      const f = j / 20;
      const a = 128 + side * w * f, b = y + w * (.6 * f - .33 * f * f);
      const r = 4 + (.6 + rand()) * (1 - f) * w * .24;
      ctx.moveTo(a - 3, b + 3); ctx.lineTo(a + 3, b + 3);
      ctx.lineTo(a + side * r * rand(), b - r); ctx.closePath();
    }
  }
  ctx.fill();
  return new THREE.CanvasTexture(c);
}

let _ikTex = null;
function ikPlusTextures() {
  if (_ikTex) return _ikTex;
  if (typeof document === 'undefined') { _ikTex = {}; return _ikTex; }
  _ikTex = markShared({ pine: pineTexture() });
  return _ikTex;
}

// IBL for the scene: a small equirect of the sunset — sky gradient above the
// horizon, dark violet sea below, warm hotspot toward the sun (-z) — baked to a
// PMREM once and shared for the app lifetime.
let _envMap = null;
function ikEnvMap(renderer) {
  if (_envMap) return _envMap;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const cx = c.getContext('2d');
  // Brighter than the visible sky dome: this is the light field, not the
  // backdrop — a true near-black zenith starves every up-facing surface.
  const sky = cx.createLinearGradient(0, 0, 0, 64);
  [[0, '#322a55'], [0.38, '#594064'], [0.68, '#9d4b58'], [0.9, '#dc7b58'], [1, '#efb982']]
    .forEach(([o, col]) => sky.addColorStop(o, col));
  cx.fillStyle = sky; cx.fillRect(0, 0, 256, 64);
  const sea = cx.createLinearGradient(0, 64, 0, 128);
  sea.addColorStop(0, '#393856'); sea.addColorStop(0.4, '#202840'); sea.addColorStop(1, '#0b1020');
  cx.fillStyle = sea; cx.fillRect(0, 64, 256, 64);
  // Sun hotspot: -z maps to u 0.25 in three's equirect convention.
  const hot = cx.createRadialGradient(64, 64, 2, 64, 64, 30);
  hot.addColorStop(0, 'rgba(255,220,140,0.95)'); hot.addColorStop(0.4, 'rgba(255,150,70,0.55)');
  hot.addColorStop(1, 'rgba(255,120,50,0)');
  cx.fillStyle = hot; cx.fillRect(0, 0, 256, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  _envMap = pmrem.fromEquirectangular(tex).texture;
  _envMap._shared = true;
  pmrem.dispose(); tex.dispose();
  return _envMap;
}

// Tiling water normal map for THREE.Water (procedural, so no external asset):
// a heightfield of integer-frequency sine gratings (→ seamless wrap) turned into
// a tangent-space normal map. Cached.
let _waterNorm = null;
function waterNormalTexture() {
  if (_waterNorm !== null) return _waterNorm;
  if (typeof document === 'undefined') { _waterNorm = null; return null; }
  const size = 256, c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d'), img = ctx.createImageData(size, size), d = img.data;
  const waves = [[3, 1, 0.55, 0.0], [1, 4, 0.5, 1.3], [5, 3, 0.32, 2.1], [6, 7, 0.22, 0.7], [2, 8, 0.2, 3.4], [9, 5, 0.13, 1.9],
                 [13, 11, 0.08, 4.2], [17, 9, 0.06, 0.9], [3, 22, .075, .5], [8, 31, .033, .23], [2, 51, .019, .6]];   // fine chop on top of the swell
  const T = Math.PI * 2, strength = 0.0084;
  // Integer frequencies repeat after one tile. Each wave needs just
  // one row of cosines, reused for every pixel in the normal map.
  const phase = new Float64Array(size * waves.length);
  for (let w = 0; w < waves.length; w++) {
    const [, , amp, ph] = waves[w];
    for (let i = 0; i < size; i++) phase[w * size + i] = Math.cos(T * i / size + ph) * amp * T;
  }
  for (let pixel = 0; pixel < size * size; pixel++) {
    const x = pixel % size, y = Math.floor(pixel / size);
    let dhx = 0, dhy = 0;
    for (let w = 0; w < waves.length; w++) {
      const fx = waves[w][0], fy = waves[w][1];
      const slope = phase[w * size + (fx * x + fy * y) % size];
      dhx += slope * fx;
      dhy += slope * fy;
    }
    let nx = -dhx * strength, ny = -dhy * strength, nz = 1;
    const inv = 1 / Math.hypot(nx, ny, nz), i = pixel * 4;
    d[i] = (nx * inv * 0.5 + 0.5) * 255; d[i + 1] = (ny * inv * 0.5 + 0.5) * 255; d[i + 2] = (nz * inv * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  _waterNorm = markShared(t); return _waterNorm;
}

// The water's mirror: how large it is drawn and how often. The mirror draws
// the whole scene a second time, so a low-power device gets a quarter of the
// pixels at half the rate. The sea is a wide, rippling surface seen at a low
// angle, which hides both.
export function waterMirror({ fine, lowPower }) {
  if (lowPower) return { size: 256, hz: 15 };
  return { size: fine ? 1024 : 512, hz: 30 };
}

export const scene = {
    preload() {
      const large = wantsLargeModels();
      return Promise.allSettled([bayFile(large), stoneFile(large), CONTACT, FIGHTERS, ...materialFiles(large)].map(fetchSceneAsset));
    },
    name: 'IK+ Sunset', css: 'scene-ikplus', envInt: 1.36, envMap: ikEnvMap, exposure: .87,
    bloom: { strength: 0.3, radius: 0.45, threshold: 1.0 },
    halation: [[1, 1, 1], [1, 0.94, 0.86], [1, 0.86, 0.7], [1, 0.75, 0.55], [1, 0.66, 0.46]],
    grade: { aberration: 0.0002, vignette: 0.18, grain: 0.008, split: 0.46, shadow: [0.8, 0.92, 1.16], highlight: [1.08, 0.98, 0.84] },
    fog: { color: 0x873e55, near: 15, far: 112 },
    shadowHz: 10,   // only the maple's slow sway moves a caster
    applyQuality(g, plan) {
      // Reduce only the offscreen mirror. The ripples still move every frame.
      const { ikWater, reflection } = g.userData;
      const target = ikWater.material.uniforms.mirrorSampler.value.renderTarget;
      const size = plan.extras ? 512 : 256;
      if (target.width > size) {
        target.setSize(size, size);
        reflection.lastTime = -Infinity;   // the resized texture is empty
      }
      if (!plan.bloom) reflection.hz = 15;
      if (g.userData.mapleLight) g.userData.mapleLight.visible = plan.extras;
    },
    bg: [[0, '#12081f'], [1, '#2a0e3f']],
    build(g, { sphere, box, lowPower, screen, liveGlass, model }) {
      const R = sphere.radius, S = R * .118;
      const large = wantsLargeModels(), detailed = large && !lowPower;
      const tex = ikPlusTextures();
      // The keyboard faces the monitor and the water beyond it along -Z.
      const stage = new THREE.Group();
      stage.position.set(sphere.center.x, box.min.y - 4.15 * S, sphere.center.z);
      g.add(stage);
      const env = new THREE.Group();
      env.scale.setScalar(S);
      env.position.z = -8 * S;
      stage.add(env);
      const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
      const dusk = { value: new THREE.Vector4(1, 0, 0, 1) };
      const ready = bay(env, g, large, dusk);
      const { coat, loaded, map } = finishes(g,dusk);
      const sunset = liveGlass?.userData.sunset;
      const release = lightCase(model, box, dusk);
      stage.userData.disposeScene = () => {
        if (sunset) sunset.value = 0;
        release();
      };
      headlands(env,dusk);
      addCrtLight(g, screen, 4.2);

      // Shared per look, so mergeStatic can fold like-coloured props together.
      const mats = new Map();
      const std = (color, rough, metal) => {
        const key = `s${color}|${rough}|${metal}`;
        if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: rough == null ? 0.85 : rough, metalness: metal || 0 }));
        return mats.get(key);
      };
      const glow = (color, amt) => {
        const key = `g${color}|${amt}`;
        if (!mats.has(key)) {
          const m = new THREE.MeshStandardMaterial({ color, roughness: 0.95 });
          m.emissive = new THREE.Color(color).multiplyScalar(amt == null ? 0.4 : amt);
          mats.set(key, m);
        }
        return mats.get(key);
      };

      // The tiling normals use world units. The directional light sits a
      // little higher than the reflected sun to illuminate the terrace.
      const sunDir = new THREE.Vector3(0, .265, -1).normalize();
      const SEA = 185 * S;                        // sea plane extent (world units)
      // Fine pointer ≈ desktop → sharper reflections + shadow map.
      const fine = typeof window !== 'undefined' && !window.matchMedia?.('(pointer: coarse)').matches;
      const mirror = waterMirror({ fine, lowPower });
      const hiRT = mirror.size;
      // Dark indigo, not daylight blue — at dusk the water is the sky's mirror,
      // with a warm dusk specular.
      const water = new Water(new THREE.PlaneGeometry(SEA, SEA), {
        textureWidth: hiRT, textureHeight: hiRT,
        waterNormals: waterNormalTexture(),
        sunDirection: new THREE.Vector3(0, .14, -1).normalize(),
        sunColor: 0xffb06a, waterColor: 0x0b1730, distortionScale: 4.3, fog: false,
      });
      water.material.uniforms.time = new WaveTime();
      water.rotation.x = -Math.PI / 2;
      g.userData.reflection = cacheWaterReflection(water, [], mirror.hz);
      water.position.set(0, 0, 0);
      water.material.uniforms.size.value = 14.5 / S;
      stage.add(water);

      // ── Courtyard — a tapered stone terrace, intimate around the C64 and
      //    narrowing toward the torii instead of reading as a 300-unit plaza.
      //    A subdivided unit plane is reshaped so it keeps settled-stone relief,
      //    broad non-repeating colour variation and a real shoreline edge. ──
      const groundY = (x, z) => 4.15 - 3.9 * THREE.MathUtils.smoothstep(-z, -1, 14);
      const beachGeo = new THREE.PlaneGeometry(1, 1, detailed ? 116 : 64, detailed ? 72 : 40);
      const bp = beachGeo.attributes.position, buv = beachGeo.attributes.uv;
      // Project the fixed terrace onto the hardware's contact map.
      const contactUV = new THREE.BufferAttribute(new Float32Array(bp.count * 2), 2);
      const bcol = new Float32Array(bp.count * 3);
      for (let i = 0; i < bp.count; i++) {
        const u = buv.getX(i), v = buv.getY(i);
        // Vary the coursing without moving the hardware contact UVs.
        buv.setX(i, u + .006*Math.sin(13*u+3*v) + .004*Math.sin(31*u));
        const z = 32 - v * 46, halfW = 44 - v * 20, x = (u - 0.5) * halfW * 2;
        bp.setXYZ(i, x, -z, groundY(x, z) - 0.25);
        const mx = x * S;
        const mz = (z - 8) * S;
        contactUV.setXY(i, .5 + mx / 14, .5 + (mz - .97) / 14);
        const broad = 0.9 + Math.sin(x * 0.09 + z * 0.06) * 0.045 + Math.cos(z * 0.13) * 0.025;
        bcol[i * 3] = broad * 0.9; bcol[i * 3 + 1] = broad * 0.96; bcol[i * 3 + 2] = Math.min(1, broad * 1.04);
      }
      beachGeo.setAttribute('color', new THREE.BufferAttribute(bcol, 3));
      beachGeo.setAttribute('uv1', contactUV);
      beachGeo.computeVertexNormals();
      const beach = new THREE.Mesh(beachGeo, new THREE.MeshStandardMaterial({
        color: 0xcfd0d9, vertexColors: true, roughness: .79,
      }));
      beach.rotation.x = -Math.PI / 2; beach.position.y = 0.25; beach.receiveShadow = true; env.add(beach);

      const paving = fetchSceneAsset(stoneFile(large)).then(blob => createImageBitmap(blob)).then(image => {
        if (!g.parent) { image.close(); return; }
        const map = new THREE.Texture(image);
        map.wrapS = map.wrapT = THREE.RepeatWrapping;
        map.colorSpace = THREE.SRGBColorSpace;
        map.repeat.set(11, 6);
        map.anisotropy = detailed ? 4 : 1;
        map.needsUpdate = true;
        beach.material.map = map;
        beach.material.needsUpdate = true;
      }).catch(e => console.warn('IK+ Sunset: stone unavailable.', e));
      beach.userData.disposeScene = () => {
        beach.material.aoMap?.image.close();
        beach.material.normalMap?.image.close();
        beach.material.map?.image.close();
      };
      // One vertex attribute stores the falloff around all the lanterns.
      // The same flame modulation drives both the paper and the stone below.
      const pools = new THREE.BufferAttribute(new Float32Array(bp.count), 1);
      beachGeo.setAttribute('pool', pools);
      lightPaving(beach.material, dusk);
      const relief = detailed ? stoneRelief(g, beach.material) : null;
      const contact = fetchSceneAsset(CONTACT).then(blob => createImageBitmap(blob)).then(image => {
        if (!g.parent) { image.close(); return; }
        const ao = new THREE.Texture(image);
        ao.flipY = false;
        ao.channel = 1;
        ao.needsUpdate = true;
        beach.material.aoMap = ao;
        beach.material.aoMapIntensity = 1.13;
        beach.material.needsUpdate = true;
      }).catch(e => console.warn('IK+ Sunset: contact shadows unavailable.', e));

      // Lacquer and exposed metal pick up the low sun at grazing angles.
      const lacquer = new THREE.MeshPhysicalMaterial({
        color: 0x471f17, roughness: .49, clearcoat: .59, clearcoatRoughness: .33,
        emissive: 0x211004, emissiveIntensity: .045,
      });
      const postFinish = coat(lacquer.clone(), 'post');
      coat(lacquer, 'lacquer');
      const darkWood = coat(std(0x432415, .83), 'wood');
      const stone = coat(glow(0x45434a, .08), 'granite');
      const stoneMatA = coat(glow(0x77757b, .1), 'granite');
      const stoneMatB = coat(glow(0x615e64, .09), 'granite');
      const lanternCore = coat(glow(0xffa73d, 1.72), 'candle');
      const cyl = (rt, rb, h, m) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 20), m); c.castShadow = true; c.receiveShadow = true; return c; };
      const bx = (w, h, d, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.castShadow = true; b.receiveShadow = true; return b; };
      const collarMat = coat(std(0xa2703c, .53, .61), 'brass');
      torii(env, lacquer, postFinish, collarMat, darkWood, detailed);
      const fight = sparring(env, g, FIGHTERS, bx, darkWood, stone, collarMat, lanternCore, detailed);

      // ── Terrace edge — a small stone cliff face dropping from the pavement
      //    down into the water (no parapet: the courtyard simply ends and the
      //    bay begins). Flush with the beach edge at z -14; the top tucks into
      //    the pavement's settling bumps, the foot runs below the waterline.
      //    Backlit, so a little emissive keeps it readable rock instead of a
      //    black void. ──
      const cliff = bx(48, 1.0, 0.5, glow(0x414858, 0.12));
      cliff.position.set(0, -0.18, -14.25); env.add(cliff);

      // Retaining stones wrap the raised terrace on the three open sides.
      // Each section runs below the water surface even at the lowest step.
      const wall = coat(std(0x504a52, .94), 'granite');
      for (const side of [-1, 1]) {
        for (let j = 0; j < 23; j++) {
          const z = j * 2 - 13, x = side * (24 + (z + 14) * 20 / 46);
          const top = groundY(x, z);
          const block = bx(.86, top + .84, 2.23, wall);
          block.rotation.y = side * Math.atan(20 / 46);
          block.position.set(x, (top - .54) / 2, z);
          env.add(block);
        }
      }
      const back = bx(88, 5, 1, wall);
      back.position.set(0, 1.9, 32);
      env.add(back);
      const coping = bx(88, .25, 1.28, stone);
      coping.position.set(0, 4.46, 32);
      env.add(coping);

      // ── Stone path — a single, nearly flush line of worn slabs. On the
      //    terrace it reads by value rather than height; only the water crossing
      //    has a visible supporting deck. ──
      const slabMats = [stoneMatA, stoneMatB, stone];
      for (let k = 0; k < 17; k++) {
        const sz = .25 - k * 1.27, sx2 = (Math.random() - 0.5) * 0.34;
        const slab = bx(2.25 + (Math.random() - 0.5) * 0.32, sz > -13.8 ? 0.035 : 0.08,
          1.02 + (Math.random() - 0.5) * 0.16, slabMats[(Math.random() * 3) | 0]);
        slab.castShadow = false;
        slab.position.set(sx2, sz > -13.8 ? groundY(sx2, sz) + 0.012 : 0.245, sz);
        slab.rotation.y = (Math.random() - 0.5) * 0.055;
        slab.rotation.x = -Math.atan(groundY(sx2, sz + .5) - groundY(sx2, sz - .5));
        env.add(slab);
      }
      const deck = bx(3.8, 0.8, 7.0, glow(0x3c4353, 0.11));   // walls the water crossing
      deck.position.set(0, -0.3, -17.6); env.add(deck);

      // ── Autumn maple (right foreground) — gnarled trunk leaning over the
      //    shore, boughs reaching left toward the gate, wide flat clusters of
      //    turning leaves in the original's green/gold/rust palette ──
      const tree = new THREE.Group();
      const trunkMat = coat(std(0x402318, .92), 'wood');
      // Connected skeleton: every branch is a bone drawn between two explicit
      // joints, so each starts exactly where its parent ends — no floating
      // limbs. bone(from, to, rBase, rTip); joints named below.
      const bone = (a, b, rBase, rTip) => {
        const av = new THREE.Vector3(...a), bv = new THREE.Vector3(...b);
        const d = bv.clone().sub(av), len = d.length();
        const seg = new THREE.Mesh(new THREE.CylinderGeometry(rTip, rBase, len, 8), trunkMat);
        seg.castShadow = true; seg.receiveShadow = true;
        seg.position.copy(av).addScaledVector(d, 0.5);
        seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
        tree.add(seg);
      };
      const knuckle = (p, r) => {
        const k = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), trunkMat);
        k.castShadow = true; k.position.set(...p); tree.add(k);
      };
      const jBase = [0.1, 0.05, 0], jMid = [-0.7, 3.3, 0], jFork = [-1.75, 5.35, 0.05];
      const jBoughT = [-4.05, 6.25, 0.15], jFarT = [-5.35, 6.6, 0], jRMid = [-0.5, 6.5, -0.15], jRT = [0.35, 7.05, -0.5];
      bone(jBase, [0.9, 0.05, 0.3], 0.22, 0.08);     // root flares
      bone(jBase, [-0.8, 0.05, 0.4], 0.2, 0.08);
      bone(jBase, [-0.1, 0.05, -0.75], 0.18, 0.07);
      bone([0.1, -0.3, 0], jMid, 0.52, 0.3);         // lower trunk (starts below grade)
      bone(jMid, jFork, 0.3, 0.19);                  // upper trunk, leaning left
      bone(jFork, jBoughT, 0.17, 0.09);              // main bough over the water
      bone(jBoughT, jFarT, 0.08, 0.04);              // far tip  → cluster (-5.4, 6.6)
      bone(jBoughT, [-3.45, 7.35, -0.35], 0.07, 0.035); // up-twig → cluster (-3.4, 7.4)
      bone(jBoughT, [-4.0, 6.0, -0.6], 0.05, 0.03);  // low stub → cluster (-4.0, 6.0)
      bone(jFarT, [-4.85, 7.05, 0.3], 0.04, 0.02);   // tip twig → cluster (-4.8, 7.0)
      bone(jFork, [-2.15, 6.6, 0.55], 0.09, 0.045);  // mid twig → cluster (-2.2, 6.6)
      bone(jFork, [0.0, 6.05, 0.75], 0.07, 0.04);    // low-right → cluster (0.0, 6.1)
      bone(jMid, [-2.55, 5.7, -0.15], 0.1, 0.05);    // long low branch → cluster (-2.6, 5.7)
      bone(jFork, jRMid, 0.13, 0.08);                // counter-bough right
      bone(jRMid, [-0.95, 7.55, 0.1], 0.06, 0.03);   // crown-left → cluster (-1.0, 7.6)
      bone(jRMid, jRT, 0.07, 0.04);                  // counter-bough tip → cluster (0.3, 7.0)
      bone(jRT, [1.55, 6.95, 0.35], 0.05, 0.03);     // right twig → cluster (1.5, 6.9)
      bone(jRT, [1.05, 7.85, -0.25], 0.05, 0.025);   // crown-right → cluster (1.0, 7.9)
      bone(jRT, [2.3, 7.4, -0.1], 0.045, 0.025);     // outermost → cluster (2.3, 7.4)
      knuckle(jMid, 0.31); knuckle(jFork, 0.2); knuckle(jBoughT, 0.1);
      knuckle(jRMid, 0.14); knuckle(jRT, 0.08);
      // Folded leaves share one instanced canopy and its long shadow.
      const clusters = [
        [-4.8, 7.0, 0.3], [-3.4, 7.4, -0.5], [-2.2, 6.6, 0.7], [-1.0, 7.6, 0.1],
        [0.3, 7.0, -0.6], [1.5, 6.9, 0.4], [-2.6, 5.7, -0.2], [0.0, 6.1, 0.8],
        [-4.0, 6.0, -0.6], [2.3, 7.4, -0.1], [-5.4, 6.6, 0.0], [1.0, 7.9, -0.3],
      ];
      const perCluster = detailed ? 215 : 72;
      const leafShape = new THREE.BufferGeometry();
      const blade = [0, -.14, .15], indices = [];
      const lobes = detailed ? 7 : 5;
      for (let i = 0; i <= lobes * 2; i++) {
        const angle = (i / (2 * lobes) - .5) * 4.84;
        const radius = i % 2 ? .86 - .074 * angle * angle : .24;
        blade.push(radius * Math.sin(angle), radius * Math.cos(angle), -.09 * Math.abs(angle));
        if (i) indices.push(0, i, i + 1);
      }
      leafShape.setAttribute('position', new THREE.Float32BufferAttribute(blade, 3));
      leafShape.setIndex(indices);
      leafShape.computeVertexNormals();
      const canopy = new THREE.InstancedMesh(leafShape, new THREE.MeshLambertMaterial({
        side: THREE.DoubleSide, emissive: 0x210700,
      }), clusters.length * perCluster);
      // Thin leaves transmit light toward the viewer when backlit.
      canopy.material.onBeforeCompile = shader => {
        shader.uniforms.dusk = dusk;
        shader.fragmentShader = 'uniform vec4 dusk;\n' + shader.fragmentShader
          .replace('#include <opaque_fragment>', `
            outgoingLight+=diffuseColor.rgb*(.56+.84*abs(normal.z))*(1.-.94*dusk.y);
            #include <opaque_fragment>`);
      };
      if (detailed) {
        // Interpolate distance to the midrib across each folded lobe.
        const vein = new Float32Array(blade.length/3);
        for (let i = 1; i < vein.length; i++) vein[i] = i%2;
        leafShape.setAttribute('vein', new THREE.BufferAttribute(vein,1));
        const shade = canopy.material.onBeforeCompile;
        canopy.material.onBeforeCompile = shader => {
          shade(shader);
          shader.vertexShader = 'attribute float vein; varying float vVein;\n' + shader.vertexShader
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvVein=vein;');
          shader.fragmentShader = 'varying float vVein;\n' + shader.fragmentShader
            .replace('#include <opaque_fragment>', `
              float vein = (1.-smoothstep(.0,.058,vVein))*(1.-smoothstep(.03,.22,fwidth(vVein)));
              outgoingLight+=vec3(.18,.066,.014)*vein*(1.-dusk.y);
              #include <opaque_fragment>`);
        };
      }
      const leafColor = new THREE.Color();
      const stem = new THREE.Object3D();
      clusters.forEach(([x, y, z], ci) => {
        for (let i = 0; i < (detailed ? 6 : 3); i++) {
          const a = i * 2.4;
          bone([x, y - .28, z], [x + .91 * Math.cos(a), y + .18, z + .91 * Math.sin(a)], .038, .009);
        }
        for (let i = 0; i < perCluster; i++) {
          const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random());
          const h = Math.random() - .54;
          stem.position.set(x + Math.cos(a) * r * 1.28, y + h * .92 - r * r * .38, z + Math.sin(a) * r);
          stem.rotation.set(Math.random() * 2, a, h * 4);
          stem.scale.setScalar((detailed ? .25 : .42) * (.66 + .6 * Math.random()));
          stem.updateMatrix();
          const index = ci * perCluster + i;
          canopy.setMatrixAt(index, stem.matrix);
          leafColor.setHSL(.002 + .038 * Math.random(), .98, .21 + h * .22 + Math.random() * .12);
          canopy.setColorAt(index, leafColor);
        }
      });
      canopy.castShadow = true;
      tree.add(canopy);
      const leafGeo = leafShape.clone().scale(.14, .14, .14);
      fallenLeaves(env, leafGeo, groundY, dusk, detailed);
      tree.position.set(20, groundY(20, -10), -10); tree.scale.setScalar(1.26); env.add(tree);

      // ── Fishing village on its own rock islet in the bay, clear of the near
      //    arm's footprint (inside it, the slope buries the houses and the
      //    survivor reads as a floating box). Backlit by the sunset, so the
      //    walls/rock carry enough emissive to read as whitewash + ground. ──
      const bank = new THREE.IcosahedronGeometry(1, 2);
      const vertices = bank.attributes.position;
      for (let i = 0; i < vertices.count; i++) {
        const x = vertices.getX(i), y = vertices.getY(i), z = vertices.getZ(i);
        const radius = 9 + Math.sin(x * 23 + z * 6) * .53 + Math.cos(z * 37) * .76;
        vertices.setXYZ(i, radius * x, Math.min(.86, y * 1.65), z * radius * .55);
      }
      bank.computeVertexNormals();
      const spit = new THREE.Mesh(bank, glow(0x222234, 0.04));
      spit.position.set(-17, 0.15, -38); env.add(spit);
      // Emissive keeps the backlit walls off black, but stays under the bloom
      // threshold — at 0.75 the whitewash blew out into a lantern.
      const paper = coat(glow(0xffbd66, 1.17), 'paper');
      const wallMat = glow(0xb8b4ae, 0.17), roofMat = std(0x171621, 0.9);
      [[-14.5, -37, 0.92, 0.25], [-18, -40.5, 1.1, -0.15], [-21, -37.8, 0.76, 0.4]].forEach(([hx, hz, hs, ry]) => {
        const house = new THREE.Group();
        const wb = bx(2.2, 1.3, 1.6, wallMat); wb.position.y = 0.65; house.add(wb);
        for (const side of [-1, 1]) {
          const roof = bx(2.85, .15, 1.27, roofMat);
          roof.position.set(0, 1.56, side * .53);
          roof.rotation.x = side * .49;
          house.add(roof);
          const frame = bx(.12, 1.36, 1.72, darkWood);
          frame.position.set(side, .66, 0);
          house.add(frame);
        }
        const paperWall = bx(1.54, .61, .06, paper);
        paperWall.position.set(0, .72, .82);
        house.add(paperWall);
        for (let i = -3; i <= 3; i++) {
          const bar = bx(.055, .83, .09, darkWood);
          bar.position.set(i * .26, .72, .87);
          house.add(bar);
        }
        const rail = bx(2.04, .055, .09, darkWood);
        rail.position.set(0, .72, .88);
        house.add(rail);
        for (let i = -6; i <= 6; i++) for (const side of [-1, 1]) {
          const tile = bx(.089, .087, 1.32, roofMat);
          tile.position.set(i * .22, 1.65, side * .53);
          tile.rotation.x = side * .49;
          house.add(tile);
        }
        const veranda = bx(2.56,.112,.74,darkWood);
        veranda.position.set(0,.098,1.12);
        house.add(veranda);
        for (const side of [-1,1]) {
          const shutter = bx(.22,.83,.1,darkWood);
          shutter.position.set(side*.875,.72,.95);
          shutter.rotation.y = side*.39;
          house.add(shutter);
          const leg = bx(.13,1,.13,darkWood);
          leg.position.set(side*1.07,-.44,1.38);
          house.add(leg);
        }
        if (detailed) for (let k=-4; k<=4; k++) {
          const picket = bx(.052,.43,.045,darkWood);
          picket.position.set(k*.28,.31,1.45);
          house.add(picket);
        }
        const rim = bx(2.43,.061,.08,darkWood);
        rim.position.set(0,.53,1.45);
        house.add(rim);
        house.scale.setScalar(hs); house.position.set(hx, 1.0, hz); house.rotation.y = ry; env.add(house);
      });

      for (const side of [-1,1]) {
        const skiff = new THREE.Group();
        const hull = new THREE.Mesh(new THREE.SphereGeometry(1,14,6,0,Math.PI*2,Math.PI/2,Math.PI/2),darkWood);
        hull.position.y = .34;
        hull.scale.set(1.66,.53,.52);
        skiff.add(hull);
        for (const x of [-.68,.68]) {
          const seat = bx(.18,.063,.92,roofMat);
          seat.position.set(x,.33,0);
          skiff.add(seat);
        }
        skiff.rotation.y=side*.42;
        skiff.position.set(-17.5+side*3.41,0,-32.2);
        env.add(skiff);
      }
      // The island and rear grove share one static batch.
      const islandCount = detailed ? 38 : 23, groveCount = detailed ? 138 : 62, hillCount = detailed ? 66 : 33;
      const pines = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ map: tex.pine, alphaTest: .36, side: THREE.DoubleSide }),
        (islandCount + groveCount + hillCount) * 3);
      const pineTint = new THREE.Color();
      for (let i = 0; i < islandCount + groveCount + hillCount; i++) {
        const island = i < islandCount, hill = i >= islandCount + groveCount;
        const u = (i - islandCount - groveCount) / hillCount;
        const x = hill ? 16.5 + 29 * u : island ? -23.5 + 13 * Math.random() : ((i - islandCount) / groveCount - .5) * 96;
        const z = hill ? -55 + Math.random() * 3 : island ? -40 - Math.random() : 64 + Math.random() * 4;
        const h = hill ? 5.64 + 2.44 * Math.random() : island ? 1.6 + 2.8 * Math.random() : (8 + Math.random() * 9) * (1 + .25 * Math.sin(x * .37));
        stem.position.set(x, (island ? .41 : hill ? .1 : .58) + h * .5, z);
        stem.scale.set(h * (.46 + Math.random() * .34), h, 1);
        pineTint.setHex(island ? 0x20111a : 0x29182e).multiplyScalar(.23 + .63 * Math.random());
        for (let j = 0; j < 3; j++) {
          stem.rotation.set(0, i + j * Math.PI / 3, 0);
          stem.updateMatrix();
          pines.setMatrixAt(3 * i + j, stem.matrix);
          pines.setColorAt(3 * i + j, pineTint);
        }
      }
      env.add(pines);
      const ridge = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 10), std(0x261d33));
      ridge.position.set(0, -1.25, 66);
      ridge.scale.set(53, 4.5, 8);
      env.add(ridge);

      // ── Boat shed at the platform's left edge (the white box of the original
      //    backdrop's near shore) ──
      const shed = new THREE.Group();
      const sb = bx(1.9, 1.1, 1.4, wallMat); sb.position.y = 0.55; shed.add(sb);
      const sr = bx(2.3, 0.4, 1.8, roofMat); sr.position.y = 1.25; shed.add(sr);
      const sd = bx(0.6, 0.75, 0.06, std(0x14100c, 0.9)); sd.position.set(0.3, 0.4, 0.71); shed.add(sd);
      shed.position.set(-18, groundY(-18, -5) - 0.12, -5); shed.rotation.y = 0.5; env.add(shed);

      garden(env, bx, cyl, darkWood, stone, groundY, dusk, detailed);

      // ── Courtyard props: leafy planters, a low stone bench on the left and a millstone
      //    basin on the right. Flanks only — the C64 (around scene (0, 8)) and
      //    the view corridor to the gate stay clear. ──
      const insetMat = std(0x14141a, 0.95);
      const lantern = (x, z, size) => {
        const tower = new THREE.Group();
        const tier = (top, base, height, y, mat) => {
          const part = cyl(top, base, height, mat);
          part.position.y = y;
          tower.add(part);
        };
        tier(.48, .63, .32, .04, stoneMatB);
        tier(.22, .34, .2, .29, stoneMatA);
        tier(.155, .19, .86, .8, stoneMatB);
        tier(.49, .23, .14, 1.26, stoneMatA);
        tier(.5, .51, .1, 1.38, stoneMatB);
        const lamp = bx(.57, .61, .57, lanternCore);
        lamp.position.y = 1.71;
        tower.add(lamp);
        for (const dx of [-.30, .30]) for (const dz of [-.30, .30]) {
          const post = bx(.088, .65, .088, darkWood);
          post.position.set(dx, 1.72, dz);
          tower.add(post);
        }
        if (detailed) for (const y of [1.56, 1.89]) {
          const frame = bx(.605,.023,.605,darkWood);
          frame.position.y = y;
          tower.add(frame);
        }
        if (detailed) {
          tier(.24,.22,.068,.52,stoneMatB);
          tier(.24,.24,.071,1.08,stoneMatB);
          tier(.39,.49,.112,1.17,stoneMatA);
          for (const side of [-1,1]) {
            const ornament = cyl(.089,.119,.062,stoneMatB);
            ornament.rotation.x = Math.PI/2;
            ornament.position.set(0,.8,.179*side);
            tower.add(ornament);
          }
        }
        tier(.49, .72, .15, 2.11, stoneMatB);
        tier(.13, .50, .31, 2.33, stoneMatA);
        tier(.06, .15, .19, 2.54, stoneMatB);
        tower.scale.setScalar(size);
        tower.position.set(x, groundY(x, z), z);
        env.add(tower);
        for (let i = 0; i < bp.count; i++) {
          const dx = bp.getX(i) - x, dz = -bp.getY(i) - z;
          const pool = Math.exp(-(dx * dx + dz * dz) / (3 * size));
          pools.array[i] += pool;
        }
      };
      for (const side of [-1, 1]) {
        lantern(side * 7.3, -.55, .86);
        lantern(side * 12, -9, .74);
        lantern(side * 14, 16, 1.12);
        for (let i = 0; i < 4; i++) lantern(side * (3.4 + 7 * i), 25.5, .82);
      }
      const plants = new THREE.InstancedMesh(leafShape, new THREE.MeshLambertMaterial({
        color: 0x568335, side: THREE.DoubleSide,
      }), 4 * 48);
      const twig = new THREE.Object3D();
      let tips = 0;
      env.add(plants);
      const planter = (x, z, s, ry) => {
        const p = new THREE.Group();
        const skirt = bx(1.7, 0.18, 1.7, stoneMatB); skirt.position.y = 0.09; p.add(skirt);
        const body = bx(1.45, 1.0, 1.45, stoneMatA); body.position.y = 0.68; p.add(body);
        const inset = bx(1.1, 0.14, 1.1, insetMat); inset.position.y = 1.1; p.add(inset);
        for (let v = 0; v < 48; v++) {
          const a = v*2.4, r = .74*Math.sqrt(v/48);
          twig.position.set(x+Math.cos(a)*r*s, groundY(x,z)+s*(1.64-r*r), z+Math.sin(a)*r*s);
          twig.rotation.set(-.6+Math.random()*.8,a,1.3);
          twig.scale.set(.23*s,.36*s,.18*s);
          twig.updateMatrix();
          plants.setMatrixAt(tips++,twig.matrix);
        }
        p.scale.setScalar(s); p.rotation.y = ry;
        p.position.set(x, groundY(x, z) - 0.08, z); env.add(p);
      };
      planter(-16, 7, 0.95, 0.3);
      planter(-17, -5, 0.82, -0.2);
      planter(17, 6, 0.88, -0.4);
      planter(18, -7, 0.86, 0.5);
      // Low stone bench, front-left like the original's.
      const bench = new THREE.Group();
      const bTop = bx(2.5, 0.18, 0.95, stoneMatB); bTop.position.y = 0.64; bench.add(bTop);
      [-0.9, 0.9].forEach((lx) => { const leg = bx(0.5, 0.55, 0.72, stoneMatB); leg.position.set(lx, 0.28, 0); bench.add(leg); });
      bench.rotation.y = 0.25; bench.position.set(-10.5, groundY(-10.5, 15) - 0.06, 15); env.add(bench);
      // Round millstone basin on the right.
      const basin = new THREE.Group();
      const bOut = cyl(0.8, 0.9, 0.5, stoneMatA); bOut.position.y = 0.25; basin.add(bOut);
      const bIn = cyl(0.62, 0.62, 0.1, insetMat); bIn.position.y = 0.52; basin.add(bIn);
      basin.position.set(10.5, groundY(10.5, 14) - 0.06, 14); env.add(basin);

      incense(env, bx, cyl, groundY, stoneMatA, darkWood, collarMat, lanternCore, dusk);
      // ── Gulls — flat black silhouettes gliding across the bay, slow flap;
      //    wings hinge at the body (root at z 0, tip at -z, so rotation.x
      //    flaps) and taper to a swept tip so a glide never reads as a bar ──
      const birdMat = new THREE.MeshBasicMaterial({ color: 0x120810, side: THREE.DoubleSide });
      const wingGeo = new THREE.BufferGeometry();
      wingGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
        0.24, 0, 0, -0.24, 0, 0, -0.1, 0, -1.15, 0.06, 0, -1.15,
      ]), 3));
      wingGeo.setIndex([0, 1, 2, 0, 2, 3]);
      wingGeo.computeVertexNormals();
      const bodyGeo = new THREE.SphereGeometry(0.09, 6, 4);
      const birds = [];
      for (let b = 0; b < 5; b++) {
        const bird = new THREE.Group();
        const wl = new THREE.Mesh(wingGeo, birdMat);
        const wr = new THREE.Mesh(wingGeo, birdMat); wr.rotation.y = Math.PI;
        const body = new THREE.Mesh(bodyGeo, birdMat); body.scale.set(2.6, 1, 1);
        bird.add(wl, wr, body); env.add(bird);
        birds.push({ bird, wl, wr, x0: Math.random() * 130, y: 5 + Math.random() * 5,
                     z: -24 - Math.random() * 46, sp: 2 + Math.random() * 1.8,
                     ph: Math.random() * Math.PI * 2, fl: 2.8 + Math.random() * 2 });
      }

      // ── The leaping fish (an IK+ signature), arcing out of the bay near the
      //    sun's glint every few seconds — with a splash ring where it breaks
      //    the surface and another where it re-enters ──
      const fish = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.8, 6),
        new THREE.MeshBasicMaterial({ color: 0x0c1226 }));
      fish.visible = false; env.add(fish);
      const ringGeo = new THREE.RingGeometry(.91,1,40);
      const ringPos = ringGeo.attributes.position;
      for (let i=0; i<ringPos.count; i++) {
        const x = ringPos.getX(i), y = ringPos.getY(i);
        const wave = 1+.047*Math.sin(7*Math.atan2(y,x));
        ringPos.setXY(i,x*wave,y*wave);
      }
      const splashes = [];
      for (const [sx3, t0] of [[5.35, 5.654], [2.45, 6.696]]) {   // arc's water-crossing points
        const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
          color: 0xd8907a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
          depthWrite: false, fog: false }));
        m.rotation.x = -Math.PI / 2; m.position.set(sx3, 0.02, -30); env.add(m);
        splashes.push({ mesh: m, t0 });
      }
      g.userData.ikSplashes = splashes;

      // ── Lights (world space) — low grazing warm sun; the cooler sunset IBL
      //    and hemisphere preserve neutral stone and machine shadows. ──
      const sun = new THREE.DirectionalLight(0xffb47e, 1.18);
      sun.position.copy(sphere.center).addScaledVector(sunDir, R * 40);
      sun.target.position.copy(sphere.center);
      sun.castShadow = true;
      // Frustum covers the courtyard — gate, tree, planters, bench — not just
      // the model, so everything on the terrace throws its long dusk shadow.
      // 2048 on desktop buys back the texel density the wider frame costs.
      const resolution = detailed && fine ? 2048 : 1024;
      sun.shadow.mapSize.set(resolution, resolution);
      sun.shadow.bias = -.00045;
      sun.shadow.normalBias = .009*S;
      sun.shadow.radius = detailed ? 2.2 : 1.4;
      const sc = sun.shadow.camera; sc.near = R * 15; sc.far = R * 70;
      sc.left = -R * 3; sc.right = R * 3; sc.top = R * 2; sc.bottom = -R * 2;
      g.add(sun, sun.target);
      const rim = new THREE.DirectionalLight(0xffb770, .67);
      rim.position.copy(sphere.center).addScaledVector(new THREE.Vector3(.45,.19,-1),R*4);
      rim.target.position.copy(sphere.center);
      g.add(rim, rim.target);
      const ambient = new THREE.HemisphereLight(0xa495c6, 0x664f50, 1.58);
      g.add(ambient);
      if (detailed) g.userData.mapleLight = mapleLight(env, sun, dusk);
      pagoda(env, bx, darkWood, roofMat, paper);
      const boat = fishingBoat(env, darkWood, roofMat, paper, bx, detailed);
      shadeShore(water, S, map, dusk, boat, detailed);
      const flies = fireflies(env, dusk, detailed, groundY);
      g.userData.bay = {
        dusk, sunset, reduced, start: performance.now() * .001, sun, rim, ambient, boat, flies,
        maple: canopy.material, paper, lamp: lanternCore, water: water.material.uniforms,
      };

      // The tree sways as one, so its limbs and leaf masses merge within it;
      // the rest of the scenery merges within env.
      mergeStatic(tree);
      mergeStatic(env, [tree, fish, boat, ...birds.map((b) => b.bird)]);

      g.userData.ikWater = water;
      g.userData.ikTree = tree;
      g.userData.ikBirds = birds;
      g.userData.ikFish = fish;
      return Promise.all([ready, contact, fight, paving, relief, loaded]);
    },
    animate(g, t, powered, sample) {
      animateCrtLight(g, t, powered, sample);
      const u = g.userData;
      if (u.reflection) u.reflection.time = t;
      clock[0] = u.bay.reduced ? 0 : Math.max(0, t - u.bay.start);
      animateDusk(u, clock);
      if (u.ikWater) waterTime(u.ikWater.material.uniforms.time);
      if (u.ikTree) swayTree(u.ikTree);
      if (u.ikBirds) flyBirds(u.ikBirds);
      if (u.ikFish) jumpFish(u.ikFish);
      if (u.ikSplashes) splash(u.ikSplashes);
    },
};

// The scene's motion, a small function per part: each is optimized on its own, so the three.js
// setters it calls are inlined and no number is boxed on the way to them. The time reaches them
// through a typed array, as a number argument would be boxed too.
const clock = new Float64Array(1);
// Keep the wave time numeric. Generic shader uniforms also hold vectors and textures.
class WaveTime { value = 0; }
function waterTime(uniform) { uniform.value = clock[0] * 0.36; }
function swayTree(tree) { tree.rotation.z = Math.sin(clock[0] * 0.42) * 0.012; }
function flyBirds(birds) {
  const t = clock[0];
  for (let i = 0; i < birds.length; i++) {   // indexed: no per-frame iterator alloc
    const o = birds[i];
    o.bird.position.set(((o.x0 + t * o.sp) % 130) - 65, o.y + Math.sin(t * 0.7 + o.ph) * 0.6, o.z);
    o.bird.rotation.z = Math.sin(t * 0.5 + o.ph) * 0.18;          // gentle banking
    const flap = Math.sin(t * o.fl + o.ph) * 0.38 + 0.18;         // slow, restrained wingbeats
    o.wl.rotation.x = flap; o.wr.rotation.x = -flap;
  }
}
function jumpFish(fish) {
  const p = ((clock[0] % 7.5) - 5.6) / 1.15;              // brief arc once per cycle
  fish.visible = p >= 0 && p <= 1;
  if (!fish.visible) return;
  fish.position.set(5.5 - p * 3.2, Math.sin(p * Math.PI) * 2.4 - 0.35, -30);
  fish.rotation.z = Math.atan2(Math.cos(p * Math.PI) * Math.PI * 2.4, -3.2) - Math.PI / 2;
}
function splash(splashes) {
  const t = clock[0];
  for (let i = 0; i < splashes.length; i++) {
    const o = splashes[i];
    const q = ((t % 7.5) - o.t0) / 0.9;                  // 0.9s ring life after the crossing
    const on = q >= 0 && q <= 1;
    o.mesh.visible = on;
    if (on) { o.mesh.scale.setScalar(0.25 + q * 1.5); o.mesh.material.opacity = 0.5 * (1 - q); }
  }
}
