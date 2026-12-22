// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { addCrtLight, animateCrtLight } from './virtual-crt-light.js';
import { paintHighway, highwayFrame, moveTelevision } from './virtual-bedroom-tv.js';
import { fitWindow, bedroomGlass } from './virtual-bedroom-window.js';
import { dressBedroom, animateBedroom, fitBedroomFinishes, meterBedroom } from './virtual-bedroom-details.js';
import { wantsLargeModels } from './virtual-scene-common.js';

// The scanner blob, rendered once into its own little canvas.
function makeTvScanner(doc, w, h) {
  const c = doc.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  g.addColorStop(0, 'rgba(255,70,45,0.92)'); g.addColorStop(0.4, 'rgba(200,18,8,0.34)');
  g.addColorStop(1, 'rgba(180,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  x.fillStyle = '#d98070'; x.fillRect(w / 2 - 2, h / 2 - 2, 4, 4);      // hot core
  return c;
}

// Bedroom 1984: public/models/bedroom.glb, made in
// Blender from the earlier procedural room, with curtains, a draped duvet, period
// props, scanned materials, a lit landing through the open door and a half moon
// outside the window. The computer is not in the file; the viewer places the
// C64 model as in every scene, and the room is fitted around it the way the
// earlier procedural room was (carpet 0.72 m below the model, R * 1.04 world units
// per metre).
//
// The scene reads tags (glTF node extras, which GLTFLoader puts in userData),
// never node names. Marker nodes place the lights, so they follow the room
// instead of repeating its layout here: extras.marker is "room-origin" (the
// carpet centre), "lamp" and "moon" (each with a "-target"), "tv", "clock",
// "lava", and "beam-start" / "beam-end" for the moonbeam. extras.tvScreen marks
// the TV picture, and extras.castShadow / receiveShadow = false opt a node out
// of shadows.
//
// The upper seven eighths of the lightmap hold baked room lighting.
// The last strip lights the fabric in its weave coordinates.
const BASE = ((typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL) || '/') + 'models/';
// Options ▸ Display ▸ 3D MODEL picks the files, as it does the C64 model's:
// SMALL (and AUTO on a phone or tablet) loads the lighter room, with 512 px
// textures, lighter cloth and a 1024 px lightmap.
function roomFiles() {
  const large = wantsLargeModels();
  return {
    large,
    room: BASE + (large ? 'bedroom.glb' : 'bedroom_small.glb'),
    lightmap: BASE + (large ? 'bedroom84_light.webp' : 'bedroom84_light_small.webp'),
    contact: BASE + (large ? 'bedroom84_desk.webp' : 'bedroom84_desk_small.webp'),
    print: BASE + (large ? 'bedroom84_print.webp' : 'bedroom84_print_small.webp'),
    kraftwerk: BASE + (large ? 'bedroom84_kraftwerk.webp' : 'bedroom84_kraftwerk_small.webp'),
    denim: BASE + (large ? 'bedroom84_denim.webp' : 'bedroom84_denim_small.webp'),
    cinema: BASE + (large ? 'bedroom84_cinema.webp' : 'bedroom84_cinema_small.webp'),
  };
}
const FILE_UNITS_PER_M = 8.0456;     // the room's scale in the file (the default model's R * 1.04)

// The fetches are shared (per file, so a changed setting loads the other pair)
// and the parse is per build: the viewer disposes a scene's geometry,
// materials and textures when it switches away.
const fetched = new Map();
function fetchOnce(url, kind) {
  if (!fetched.has(url)) {
    const p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
      return kind === 'blob' ? r.blob() : r.arrayBuffer();
    });
    p.catch(() => fetched.delete(url));
    fetched.set(url, p);
  }
  return fetched.get(url);
}
function fetchBakedMap(url, channel) {
  return fetchOnce(url, 'blob').then((blob) => createImageBitmap(blob, { imageOrientation: 'none', premultiplyAlpha: 'none' })).then((bitmap) => {
    const tex = new THREE.Texture(bitmap);
    if (channel !== 2) tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false;                 // glTF UV convention
    tex.channel = channel;
    tex.needsUpdate = true;
    return tex;
  });
}
// The room and its lightmap, parsed: a fresh copy per build, since the viewer
// disposes a scene's meshes when it switches away.
// The meshes decode on the main thread, in tens of milliseconds. Not in
// MeshoptDecoder's workers: Safari will not start them from their blob URL on
// this cross-origin-isolated page, and the decode would never finish.
function loadRoom(files) {
  return Promise.all([
    fetchOnce(files.room, 'buffer').then((bytes) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes, BASE)),   // quantised, meshopt-compressed meshes
    fetchBakedMap(files.lightmap, 1).catch((err) => { console.warn('Bedroom 1984: no lightmap.', err); return null; }),
    fetchBakedMap(files.contact, 2).catch(() => null),
    fetchBakedMap(files.print, 0).catch(() => null),
    fetchBakedMap(files.cinema, 0).catch(() => null),
    fetchBakedMap(files.kraftwerk, 0).catch(() => null),
    fetchBakedMap(files.denim, 0).catch(() => null),
  ]);
}
// preload() fetches the next build's files ahead of it and decodes nothing:
// the decode holds the main thread, and build() runs inside the pause the
// viewer puts around a swap.
function fetchRoom(files) {
  return Promise.all([fetchOnce(files.room, 'buffer'), fetchOnce(files.lightmap, 'blob').catch(() => null),
    fetchOnce(files.contact, 'blob').catch(() => null),
    fetchOnce(files.print, 'blob').catch(() => null),
    fetchOnce(files.cinema, 'blob').catch(() => null),
    fetchOnce(files.kraftwerk, 'blob').catch(() => null),
    fetchOnce(files.denim, 'blob').catch(() => null)]);
}

function disposeTree(root) {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    for (const m of (Array.isArray(o.material) ? o.material : o.material ? [o.material] : [])) {
      for (const v of Object.values(m)) if (v && v.isTexture) v.dispose();
      m.dispose();
    }
  });
}

// The moonbeam: an open cone from the window into the air above the bed,
// additive, fading at its silhouette and over its lower half, so it reads as lit
// haze and never shows a hard line where furniture cuts through it.
function moonBeam(start, end, r0, r1) {
  const dir = start.clone().sub(end), len = dir.length();
  const geo = new THREE.CylinderGeometry(r0, r1, len, 24, 1, true);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(0x8cc8ec) }, uOpacity: { value: 0.08 } },
    vertexShader: `
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uOpacity;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        float facing = abs(dot(normalize(vN), normalize(vV)));
        float ends = smoothstep(0.0, 0.55, vUv.y) * smoothstep(1.0, 0.6, vUv.y);   // y = 1 at the window: no glow behind the blinds
        float edge = smoothstep(0.1, 1.0, facing);
        gl_FragColor = vec4(uColor, edge * edge * ends * uOpacity);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(geo, mat);
  beam.position.copy(start).add(end).multiplyScalar(0.5);
  beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  beam.renderOrder = 2;
  return beam;
}

// Both shells measure 5 × 2.7 × 5.4 metres. Leave 10 cm for the near plane.
// The wardrobe projects from the wall behind the chair, including its crown.
export function bedroomCameraLimits(anchor, scale) {
  const at = (x, y, z) => new THREE.Vector3(x, y, z).multiplyScalar(scale).add(anchor);
  const bounds = new THREE.Box3(at(-2.4, .1, -2.6), at(2.4, 2.6, 2.6));
  const wardrobe = new THREE.Box3(at(-1.53, 0, 1.96), at(-.02, 2.34, 2.7));
  const ray = new THREE.Ray();
  const { min, max } = bounds;
  function constrain(eye, { target, minDistance: m }) {
    if (bounds.containsPoint(eye) && !wardrobe.containsPoint(eye)) return;
    // A pan can move even the orbit centre outside. Translate both ends
    // together so there is still room for the closest permitted zoom.
    eye.sub(target);
    target.set(THREE.MathUtils.clamp(target.x, min.x + m, max.x - m),
               THREE.MathUtils.clamp(target.y, min.y + m, max.y - m),
               THREE.MathUtils.clamp(target.z, min.z + m, max.z - m));
    if (wardrobe.containsPoint(target)) target.z = wardrobe.min.z - m;
    eye.add(target);
    // Shorten the sightline, preserving the viewing direction and focus.
    ray.origin.copy(target);
    ray.lookAt(eye);
    if (!bounds.containsPoint(eye)) {
      ray.intersectBox(bounds, eye);
      eye.clamp(min, max);
    }
    if (wardrobe.containsPoint(eye)) {
      ray.intersectBox(wardrobe, eye);
      eye.addScaledVector(ray.direction, -.01 * scale);
    }
  }
  return { bounds, constrain };
}

export const scene = {
  // The earlier procedural room's practical lights, quoted per square metre (IL)
  // with decay 2: amber desk lamp, moonlight through the blinds, the flickering
  // TV, a red clock and the lava lamp. The warm landing light through the door
  // is in the baked lightmap.
  // Shadows are static and cached. The viewer awaits preload() before build(),
  // so the room's files are fetched by then; the room attaches once it is
  // parsed, after build() returns and before the scene is drawn, inside a
  // shadow-casting holder, so revealing it marks the cached maps dirty once.
  lampPower: 0.47, crt: 8.2,
  name: 'Bedroom 1984', css: 'scene-bedroom', envInt: 0.062, exposure: 1.28,
  staticShadows: true,
  applyQuality(g, plan) {
    // Keep the emissive clock and lava lamp, the baked bounce, desk and CRT
    // lighting. Hide the two short-range fills together, even during room load.
    g.userData.accentLights.visible = plan.extras;
  },
  // The live CRT picture tops out at 1.0, so a threshold of 1.0 keeps it crisp
  // while the lamp, lava lamp and clock, brighter than that, still glow.
  bloom: { strength: 0.5, radius: 0.85, threshold: 1.0 },
  grade: { aberration: 0.0003, vignette: 0.28, grain: 0.009, split: 0.72, shadow: [0.8, 0.94, 1.24], highlight: [1.08, 1, 0.94] },
  largeDepthOnly: true,
  ao: { radius: 0.105, thickness: 0.155, intensity: 0.83, samples: 8 },
  dof: { aperture: 0.00092, maxblur: 0.0027 },
  screenOff: true,
  halation: [[1, 1, 1], [1, 0.95, 0.90], [1, 0.86, 0.75], [1, 0.77, 0.60], [1, 0.70, 0.50]],
  bg: [[0, '#08060d'], [1, '#08060d']],
  // Resolves once the room's files are fetched, or failed (build() then warns).
  preload() {
    return fetchRoom(roomFiles()).then(() => {}, () => {});
  },
  build(g, { sphere, box, screen, model, liveGlass, offGlass, camera, photo }) {
    addCrtLight(g, screen, this.crt);
    const R = sphere.radius, S = R * 1.04, IL = S * S;
    // The room sits 6 cm back from the model's centre, so the monitor's cables
    // reach the desk's back edge without hanging over it.
    const anchor = new THREE.Vector3(sphere.center.x, box.min.y - 0.72 * S, sphere.center.z - 0.06 * S);

    g.userData.cameraLimits = bedroomCameraLimits(anchor, S);
    const holder = new THREE.Group();
    holder.castShadow = true;
    holder.visible = false;
    g.add(holder);

    // The lamp stands at the desk's left edge.
    const lamp = new THREE.SpotLight(0xffb172, this.lampPower * IL, R * 9, 1.13, 0.48, 2);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.bias = -0.001; lamp.shadow.radius = 2.6;
    lamp.shadow.normalBias = 0.0022 * S;
    lamp.shadow.camera.near = 0.25 * S; lamp.shadow.camera.far = R * 9;
    const moon = new THREE.SpotLight(0x75a9fc, 0, R * 40, 0.3, 0.8, 2);
    moon.castShadow = true;
    moon.shadow.mapSize.set(1024, 1024); moon.shadow.bias = -0.003; moon.shadow.radius = 3;
    moon.shadow.camera.near = R * 0.5; moon.shadow.camera.far = R * 40;
    // The landing light through the doorway is baked into the lightmap, direct
    // light and all: it never changes, and every light here costs every pixel.
    const fill = new THREE.SpotLight(0xffd5a0, 1.5 * IL, S * 4, 1.12, 0.8, 2);
    fill.castShadow = true;
    fill.shadow.mapSize.set(512, 512);
    fill.shadow.radius = 1.5;
    fill.shadow.bias = -0.0013;
    fill.shadow.normalBias = 0.0055 * S;
    fill.shadow.camera.near = 0.55 * S;
    fill.shadow.camera.far = fill.distance;
    g.add(fill.target);
    g.userData.ceilingLight = fill;
    const tv = new THREE.PointLight(0x84afff, 0, R * 8, 2);
    const clock = new THREE.PointLight(0xff3020, 0.075 * IL, R * 2.5, 2);
    const lava = new THREE.PointLight(0xff7a45, 0.04 * IL, R * 2.5, 2);
    const lights = [lamp, fill, moon, tv, clock, lava];
    for (const l of lights) l.visible = false;
    const accents = new THREE.Group();
    accents.add(clock, lava);
    g.userData.accentLights = accents;
    g.add(lamp, lamp.target, fill, moon, moon.target, tv, accents);

    const files = roomFiles();
    const width = files.large ? 256 : 128;
    const height = width * .75;
    const crtCanvas = document.createElement('canvas');
    const crtBack = document.createElement('canvas');
    crtCanvas.width = crtBack.width = width;
    crtCanvas.height = crtBack.height = height;
    paintHighway(crtBack.getContext('2d'));
    const crtCtx = crtCanvas.getContext('2d');
    crtCtx.scale(width / 256, height / 192);
    const crtTex = new THREE.CanvasTexture(crtCanvas);
    crtTex.colorSpace = THREE.SRGBColorSpace;
    const tvMat = new THREE.MeshBasicMaterial({ map: crtTex, color: 0x000000 });

    Object.assign(g.userData, {
      realLamp: lamp, realLampBase: lamp.intensity, realTv: tv, realTvBase: 0.2 * IL, realTvMat: tvMat,
      realLava: lava, realLavaBase: lava.intensity, realCrtCtx: crtCtx, realCrtBack: crtBack,
      realCrtScan: makeTvScanner(document, 42, 24), realCrtTex: crtTex, realTvNext: 0,
    });

    // Returned, so the viewer compiles the scene once the room is in.
    fitBedroomFinishes(g, model, files.large ? [liveGlass, offGlass] : null);
    return loadRoom(files).then(([gltf, lightmap, contact, print, cinema, kraftwerk, denim]) => {
      const room = gltf.scene;
      if (!g.parent) { disposeTree(room); contact?.dispose(); print?.dispose(); cinema?.dispose(); kraftwerk?.dispose(); denim?.dispose(); lightmap?.dispose(); tvMat.dispose(); crtTex.dispose(); return; }   // switched away while loading
      const k = S / FILE_UNITS_PER_M;
      const markers = new Map();
      let screenNode = null;
      room.traverse((o) => {
        if (o.userData.marker) markers.set(o.userData.marker, o);
        if (o.userData.tvScreen) screenNode = o;
      });
      const origin = markers.get('room-origin');
      moveTelevision(room, markers.get('tv'));
      fitWindow(room, files.large);
      room.scale.setScalar(k);
      room.position.copy(anchor).addScaledVector(origin ? origin.position : new THREE.Vector3(), -k);
      holder.add(room);
      room.updateMatrixWorld(true);
      const at = (marker, out) => { const o = markers.get(marker); if (o) o.getWorldPosition(out); return !!o; };
      at('lamp', lamp.position); at('lamp-target', lamp.target.position);
      // Aim the desk lamp across the computer, with the near plane clear
      // of the shade for better depth precision around the keyboard feet.
      fill.position.copy(anchor);
      fill.position.y += 2.63 * S;
      fill.target.position.copy(anchor);
      lamp.position.y += 0.295 * S;
      lamp.position.z += 0.22 * S;
      lamp.target.position.x += 0.47 * S;
      lamp.target.position.z += 0.18 * S;
      at('tv', tv.position); at('clock', clock.position); at('lava', lava.position);
      tv.position.y += 0.435 * S;
      tv.position.z += 0.15 * S;
      if (at('moon', moon.position) && at('moon-target', moon.target.position)) {
        // Per square metre at the distance it shines from, as the earlier procedural
        // bedroom's moon is from its 3.6 m.
        const d = moon.position.distanceTo(moon.target.position) / S;
        moon.intensity = 32 * IL * (d / 3.6) * (d / 3.6);
      }
      const b0 = new THREE.Vector3(), b1 = new THREE.Vector3();
      if (at('beam-start', b0) && at('beam-end', b1)) {
        // Keep the near rim of the haze clear of the sill and slats.
        b0.lerp(b1, .31);
        const beam = moonBeam(b0, b1, 0.32 * S, 0.5 * S);
        g.add(beam);
        g.userData.noDepth = [beam];
      }

      // Lightmapped meshes get the baked bounce. A material shared with a mesh
      // that has no lightmap UVs is cloned first, so the other mesh never
      // samples a missing uv1.
      const intensity = 2.85;
      if (lightmap) lightmap.repeat.y = 7 / 8;
      const unlit = new Set();
      const finished = new Set();
      room.traverse((o) => {
        if (!o.isMesh || o.geometry.attributes.uv1) return;
        if (lightmap && o.material.sheen && o.material.normalMap) clothLightUV(o.geometry);
        else unlit.add(o.material);
      });
      // A shadow tag holds for the node and the meshes under it (a node with
      // several materials loads as a group of meshes).
      const optedOut = (o, key) => { for (let p = o; p && p !== room; p = p.parent) if (p.userData[key] === false) return true; return false; };
      room.traverse((o) => {
        if (!o.isMesh) return;
        const m = o.material;
        // The ceiling dome is the only frosted glass above the desk.
        if (m?.transparent && Math.abs(m.opacity - 0.85) < 0.001 && o.position.y > 0) {
          o.getWorldPosition(fill.position);
          fill.target.position.copy(fill.position);
          fill.target.position.y = anchor.y;
          m.emissive.setHex(0xffd8a4);
          m.emissiveIntensity = 1.35;
          m.depthWrite = false;
          g.userData.noDepth?.push(o);
        }
        if (origin && m?.normalMap && o.geometry.attributes.position.count === 8) {
          fitCarpet(o, origin.position.y);
        }
        if (m && !finished.has(m)) {
          this.finishMaterial(m, o, contact, files.large);
          finished.add(m);
        }
        o.receiveShadow = !optedOut(o, 'receiveShadow');
        // The garden, the sky beyond the blinds and see-through materials let
        // the moon in; the lamp's own shade and bulb would shadow it at the source.
        o.castShadow = !(m && (m.transparent || m.alphaMap)) && !optedOut(o, 'castShadow');
        // three.js draws a double-sided transparent material in two passes by
        // flipping its side, which re-checks its program and re-uploads its uniforms
        // on every pass of every frame; one pass is enough for thin cases and panes.
        if (m && m.transparent && m.side === THREE.DoubleSide) m.forceSinglePass = true;
        if (lightmap && o.geometry.attributes.uv1 && m && 'lightMap' in m) {
          const lm = unlit.has(m) ? m.clone() : m;
          lm.lightMap = lightmap; lm.lightMapIntensity = intensity;
          o.material = lm;
        }
        if (print && !m.map && m.vertexColors) deskPrint(o, print);
      });
      const details = dressBedroom(room, markers, { print, cinema, kraftwerk, denim }, files.large, FILE_UNITS_PER_M);
      details.pane = bedroomGlass(room, files.large);
      g.userData.noDepth?.push(details.pane);
      if (files.large && photo && camera) {
        photo.value = 1;
        details.meter = { camera, gain: photo, projected: new THREE.Vector3(), time: 0 };
      }
      posterNails(room, details.bedPoster, details.doorPoster);
      g.userData.bedroom = details;
      if (details.dust) g.userData.noDepth?.push(details.dust);
      if (screenNode) screenNode.traverse((o) => { if (o.isMesh) { o.material.dispose(); o.material = tvMat; } });
      room.traverse(prepareRoomMesh);
      for (const l of lights) l.visible = true;
      holder.visible = true;
    }).catch((err) => console.warn('Bedroom 1984: room model not loaded.', err));
  },
  finishMaterial(m, mesh, contact, large) {
    if (m.sheen) {
      // Broad, low highlights keep the weave visible across the folds.
      m.sheen = 0.42;
      m.sheenRoughness = 0.85;
      if (m.normalMap) m.normalScale.multiplyScalar(1.2);
    } else if (mesh.geometry?.attributes.position.count === 24 && mesh.scale.x > 21 && m.map) {
      // Wallpapers and wainscoting meet along the horizontal trim.
      if (m.normalMap) {
        m.normalScale.multiplyScalar(.73);
        m.roughness = .89;
      } else {
        m.roughness = .88;
        if (large) {
          m.bumpMap = m.map;
          m.bumpScale = .0012;
        }
      }
    } else if (m.clearcoat > 0) {
      // Soften the sharp reflections on printed covers and moulded plastic.
      m.clearcoatRoughness = Math.max(0.28, m.clearcoatRoughness);
    } else if (m.roughnessMap && m.isMeshPhysicalMaterial && !m.normalMap) {
      // A matte finish keeps the lamp and screen reflections broad and faint.
      m.roughnessMap = null;
      m.roughness = 0.72;
      m.specularIntensity = 0.45;
      if (large && m.map) {
        m.bumpMap = m.map;
        m.bumpScale = 0.01;
      }
      if (contact) deskShadows(mesh.geometry, m, contact);
    }
    // The desk shade is the room's translucent, diffuse emitter.
    if (mesh.userData.castShadow === false && m.emissive?.r > 0 && m.emissiveIntensity === 1 && !m.metalness) {
      m.emissiveMap = shadeGlow();
      m.emissiveIntensity = 5.9;
      m.roughness = 0.85;
    }
  },
  animate(g, t, powered, screenLight) {
    animateCrtLight(g, t, powered, screenLight);
    const u = g.userData;
    if (u.bedroom) {
      animateBedroom(u.bedroom, t, u.accentLights.visible);
      if (u.bedroom.meter) {
        meterBedroom(u.bedroom.meter, t, u.realLamp, u.crtGlow, u.accentLights.visible);
        if (u.crtGlow) u.bedroom.pane.material.uniforms.crt.value.copy(u.crtGlow.color)
          .multiplyScalar(u.crtGlow.intensity * .17);
      }
    }
    const lampF = 0.99 + Math.sin(t * 1.37) * 0.008 + Math.sin(t * 3.11) * 0.003;
    if (u.realLamp) u.realLamp.intensity = u.realLampBase * lampF;
    if (u.realLava) u.realLava.intensity = u.realLavaBase * (0.9 + Math.sin(t * 0.7) * 0.06 + Math.sin(t * 1.9) * 0.03);
    // The TV lives only while the C64 is on, as in the earlier procedural room.
    if (powered) {
      const f = 0.91 + Math.sin(t * 7.3) * 0.035 + Math.sin(t * 17.1) * 0.018;
      if (u.realTv) u.realTv.intensity = u.realTvBase * f;
      if (u.realTvMat) u.realTvMat.color.setScalar(0.68 + 0.16 * f);
      if (u.realCrtCtx && t >= u.realTvNext) {
        u.realTvNext = t + 0.06;
        u.realCrtCtx.drawImage(u.realCrtBack, 0, 0, 256, 192);
        highwayFrame(u.realCrtCtx, u.realCrtScan, t);
        u.realCrtTex.needsUpdate = true;
      }
    } else {
      if (u.realTv) u.realTv.intensity = 0;
      if (u.realTvMat) u.realTvMat.color.setScalar(0);
    }
  },
};

// Keep opaque surfaces using similar shaders together. Switching programs
// uploads the whole light rig. Transparent surfaces keep their depth order.
function prepareRoomMesh(mesh) {
  if (!mesh.isMesh) return;
  mesh.updateMatrix();
  mesh.matrixAutoUpdate = false;
  const m = mesh.material;
  if (!m.isMeshStandardMaterial || m.transparent || mesh.renderOrder) return;
  mesh.renderOrder = 1 + m.side * 64 + (m.isMeshPhysicalMaterial ? 32 : 0)
    + (m.lightMap ? 16 : 0) + (m.vertexColors ? 8 : 0) + (m.map ? 4 : 0)
    + (m.normalMap ? 2 : 0) + (m.emissiveMap ? 1 : 0);
}

// The six tape strips share a vertex colour in a batch with other props.
// Keep their centres as fixing points, replacing only the tape triangles.
function posterNails(room, ...sheets) {
  const strips = [];
  const colour = new THREE.Color(), point = new THREE.Vector3();
  room.traverse((o) => {
    if (!o.isMesh || o.material.map || !o.geometry.index) return;
    const { position, color, uv1 } = o.geometry.attributes;
    if (!color || uv1) return;
    const tape = new Set();
    for (let i = 0; i < color.count; i++) {
      if (colour.fromBufferAttribute(color, i).getHex() !== 0xe8e6d0) continue;
      tape.add(i);
      point.fromBufferAttribute(position, i).applyMatrix4(o.matrix);
      let strip = strips.find(box => box.distanceToPoint(point) < 0.1 * FILE_UNITS_PER_M);
      if (!strip) strips.push(strip = new THREE.Box3());
      strip.expandByPoint(point);
    }
    if (tape.size) o.geometry.setIndex(Array.from(o.geometry.index.array).filter(i => !tape.has(i)));
  });
  const mounts = sheets.filter(Boolean);
  const count = strips.length + mounts.length * 2;
  if (!count) return;
  const head = new THREE.CylinderGeometry(0.052, 0.064, 0.072, 12).rotateX(Math.PI / 2);
  const steel = new THREE.MeshStandardMaterial({ color: 0x9e9990, metalness: 0.55, roughness: 0.42 });
  const nails = new THREE.InstancedMesh(head, steel, count);
  const transform = new THREE.Matrix4(), size = new THREE.Vector3();
  strips.forEach((strip, i) => {
    strip.getCenter(point);
    strip.getSize(size);
    // Each head faces into the room along the strip's thinnest axis.
    transform.makeRotationY(size.x < size.z ? -Math.sign(point.x) * Math.PI / 2 : 0);
    nails.setMatrixAt(i, transform.setPosition(point));
  });
  let index = strips.length;
  for (const sheet of mounts) {
    sheet.updateMatrix();
    sheet.geometry.computeBoundingBox();
    const { max } = sheet.geometry.boundingBox;
    for (const side of [-1, 1]) {
      transform.makeTranslation(side * (max.x - .30), max.y - .28, .025);
      nails.setMatrixAt(index++, transform.premultiply(sheet.matrix));
    }
  }
  nails.receiveShadow = true;
  room.add(nails);
}

// The export batches flat colours together. The top faces retain the paper,
// book, disk label and enamel swatches and their original 0..1 print UVs.
const PRINT_RECTS = {
  0xece7d8: [8, 8, 544, 696],
  0xe8c23b: [576, 8, 320, 464],
  0xcfcfcf: [8, 736, 256, 128],
  0xd2c9b4: [576, 512, 416, 416],
};
function deskPrint(mesh, texture) {
  const { position, normal, color, uv } = mesh.geometry.attributes;
  if (!uv || !color || !normal) return;
  const swatch = new THREE.Color();
  let coords;
  for (let i = 0; i < position.count; i++) {
    if (normal.getY(i) < 0.99) continue;
    const y = mesh.position.y + mesh.scale.y * position.getY(i);
    if (y < 0.06 || y > 0.4) continue;
    const key = swatch.fromBufferAttribute(color, i).getHex();
    const rect = PRINT_RECTS[key];
    if (!rect) continue;
    // Unprinted faces sample the white lower margin.
    coords ??= new Float32Array(2 * position.count).fill(0.98);
    const diskOffset = key === 0xcfcfcf && y > 0.25 ? 272 : 0;
    coords[2 * i] = (rect[0] + diskOffset + 2 + (rect[2] - 4) * uv.getX(i)) / 1024;
    const v = key === 0xd2c9b4 ? uv.getY(i) : 1 - uv.getY(i);
    coords[2 * i + 1] = (rect[1] + 2 + (rect[3] - 4) * v) / 1024;
  }
  if (!coords) return;
  mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(coords, 2));
  mesh.material = mesh.material.clone();
  mesh.material.map = texture;
  mesh.userData.deskPrint = true;
}

// Both carpet panels share a mesh. Meet at the threshold, then allow 5 mm
// for the pile above the landing subfloor, even on the coarser vertex grid.
function fitCarpet(mesh, floorY) {
  const { geometry, position, scale } = mesh;
  const p = geometry.attributes.position;
  const x = [];
  for (let i = 0; i < p.count; i++) {
    if (Math.abs(position.y + scale.y * p.getY(i) - floorY) > 0.02) return;
    x.push(p.getX(i));
  }
  x.sort((a, b) => a - b);
  const gap = (x[4] - x[3]) * scale.x;
  if (gap <= 0 || gap > 0.01 * FILE_UNITS_PER_M) return;
  const y = (floorY + 0.005 * FILE_UNITS_PER_M - position.y) / scale.y;
  for (let i = 0; i < p.count; i++) {
    if (p.getX(i) === x[4]) p.setX(i, x[3]);
    p.setY(i, y);
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

// The 1984 bake reserves the bottom eighth for the two curtains and duvet.
// Both model sizes retain their original weave UVs (2.2 repeats across, 4 or
// 2.5 down). The curtains share a mesh centred between the two panels.
function clothLightUV(geometry) {
  const { position, uv, color } = geometry.attributes;
  const coords = new Float32Array(2 * uv.count);
  for (let i = 0; i < uv.count; i++) {
    const panel = color ? (position.getX(i) < 0 ? 0 : 1) : 2;
    const v = color ? uv.getY(i) / 4 : (uv.getY(i) + 1.5) / 2.5;
    // Five percent padding per edge. The texture transform scales Y by 7/8.
    coords[2 * i] = (panel + 0.05 + 0.9 * uv.getX(i) / 2.2) / 4;
    coords[2 * i + 1] = 1 + (0.05 + 0.9 * v) / 7;
  }
  geometry.setAttribute('uv1', new THREE.BufferAttribute(coords, 2));
}

// Planar coordinates for the contact shadows baked with the computer in place.
// Use the desktop's bounds so either level of mesh quantisation covers the map.
function deskShadows(geometry, material, texture) {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const p = geometry.attributes.position;
  const uv = new Float32Array(2 * p.count);
  for (let i = 0; i < p.count; i++) {
    uv[2 * i] = (p.getX(i) - min.x) / (max.x - min.x);
    uv[2 * i + 1] = (p.getZ(i) - min.z) / (max.z - min.z);
  }
  geometry.setAttribute('uv2', new THREE.BufferAttribute(uv, 2));
  material.aoMap = texture;
  material.aoMapIntensity = 0.82;
  // The contact texture's alpha channel holds the signed wear mask.
  // Lighter marks expose bare timber, darker ones stain the varnish.
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float wear = texture2D(aoMap, vAoMapUv).a - .53;
      diffuseColor.rgb *= 1.0 + min(wear, 0.0) * 1.6;
      diffuseColor.rgb += max(0.0, wear) * vec3(.44, .26, .12);
      float lip = min(1. - vAoMapUv.y, min(vAoMapUv.x, 1. - vAoMapUv.x));
      diffuseColor.rgb += vec3(.043,.023,.008) * (1. - smoothstep(0.,.009,lip));
    `).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor + .74 * wear, .54, .95);
    `);
  };
}

// Warm light through the fabric, dimmed at the binding and between the ribs.
function shadeGlow() {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const glow = ctx.createLinearGradient(0, 0, 0, 128);
  for (const [height, colour] of [[0, '#522f1a'], [0.025, '#c98650'], [0.27, '#ffe3ac'],
    [0.56, '#fff6d0'], [0.83, '#dfa16c'], [0.97, '#ae7148'], [1, '#42261a']]) {
    glow.addColorStop(height, colour);
  }
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 256, 128);
  // Transmitted light through flax threads and the narrow ribs behind them.
  const cloth = ctx.getImageData(0, 0, 256, 128);
  let seed = 84;
  for (let x = 0; x < 256; x++) {
    const rib = Math.abs(Math.sin(Math.PI * 9 * x / 256));
    const support = 1 - .49 * Math.exp(-((rib / .15) ** 2));
    const yarn = .88 + .072 * Math.sin(2.63 * x) + .047 * Math.sin(.91 * x);
    for (let y = 0; y < 128; y++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const thread = .86 + .19 * (seed / 4294967296) + .044 * Math.sin(y * 2.51);
      const transmission = support * yarn * thread * (y < 5 || y > 122 ? .59 : 1);
      const i = 4 * (x + y * 256);
      for (let k = 0; k < 3; k++) cloth.data[i + k] *= transmission;
    }
  }
  ctx.putImageData(cloth, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
