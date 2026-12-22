// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen
// src/virtual/virtual-scene-room.js – Your Room: a scanned room around the model.
//
// The room is a Gaussian-splat PLY trained from an AR room scan, cropped to
// the space around where the machine stood (virtual-room-rules.js), and the
// machine stands in it where it was placed in AR. Spark (@sparkjsdev/spark)
// draws the splats; it is loaded only when this scene is built, as it is a
// large module nobody else needs.
//
// The splats carry the room's own light, so the model is lit to match: the
// main light comes from where the AR session measured it (or from above and
// behind the viewer, as AR placed it), its colour and the fill from above and
// below from the room's own colours, and it casts a soft shadow on the desk.
// The view opens where the scan stood and keeps to the arc, heights and
// distances it was walked at: a splat seen from where no photo was taken
// smears.

import * as THREE from 'three';
import { standingFootprint, standingOffset, bgTexture } from './virtual-scene-common.js';
import { fadeShadowShader } from './virtual-ar-rules.js';
import {
  roomPlacement, scanMachine, scanCameras, scanLight, toModelSpace, orbitFromCameras, roomTone,
} from './virtual-room-rules.js';

export const ROOM_SCENE_NAME = 'Your Room';

// The shadow on the desk: how dark, and how far past the setup it reaches
// (in model widths) before it fades out.
const SHADOW_OPACITY = 0.42;
const SHADOW_REACH = 0.35;
// The main light's strength range, whatever the estimate said: a phone's
// estimate runs from a dim room to direct sun.
const KEY_MIN = 0.9, KEY_MAX = 2.4;

let _spark = null;
function loadSpark() {
  if (!_spark) _spark = import('@sparkjsdev/spark').catch((err) => { _spark = null; throw err; });
  return _spark;
}

const DEFAULT_SKY = [0.95, 0.92, 0.86], DEFAULT_DESK = [0.42, 0.37, 0.32];
const srgb = (c) => new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);
const hex = (c) => '#' + c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('');

// What a scan tells about its room, from its transforms.json (text or
// parsed): where the machine stood, where its cameras stood, and the light.
// Null without a placed machine.
export function scanRoomInfo(transforms) {
  const stood = scanMachine(transforms);
  return stood ? { stood, cameras: scanCameras(transforms), light: scanLight(transforms) } : null;
}

// The scene for a room: `room.ply` the cropped splat PLY's bytes (in the AR
// session's space), and from the scan (scanRoomInfo) `room.stood` (where the machine stood), and,
// where it has them, `room.cameras` and `room.light`.
export function roomScene(room) {
  const tone = room && room.ply ? roomTone(room.ply, room.stood.position) : null;
  const wall = tone && tone.all ? tone.all : [0.12, 0.12, 0.13];
  // The backdrop where the scan saw nothing (above and behind the room): the
  // room's own colour, darker, so the void reads as dim room, not as black.
  const top = hex(wall.map((v) => v * 0.32)), bottom = hex(wall.map((v) => v * 0.18));
  let place = null, target = null;
  return {
    name: ROOM_SCENE_NAME, css: 'scene-room', envInt: 0.45, basic: true, tone: 'neutral', exposure: 1,
    bg: [[0, top], [1, bottom]],
    bgKey: `scene-room:${top}:${bottom}`,
    preload: () => loadSpark().then(() => undefined),
    build(g, { box, model, renderer }) {
      const size = box.getSize(new THREE.Vector3()), width = Math.max(size.x, size.z);
      const offset = model ? standingOffset(standingFootprint(model, box), box) : box.getCenter(new THREE.Vector3()).setY(box.min.y);
      place = room ? roomPlacement(room.stood, offset.toArray()) : null;
      target = box.getCenter(new THREE.Vector3());

      // Fill: the room's colour above the desk from above, the desk's from below.
      const hemi = new THREE.HemisphereLight(srgb(tone && tone.above || DEFAULT_SKY), srgb(tone && tone.desk || DEFAULT_DESK), 1.15);
      g.add(hemi);

      // The main light, from where the scan measured it, turned into model
      // space with the room; else from above, and behind the opening view.
      const dir = new THREE.Vector3(0.35, 1, 0.55);
      if (room && room.light && place) {
        const d = room.light.direction, c = Math.cos(place.yaw), s = Math.sin(place.yaw);
        dir.set(c * d[0] + s * d[2], d[1], -s * d[0] + c * d[2]);
        if (dir.y < 0.25) dir.y = 0.25;   // a light below the desk casts no shadow on it
      }
      dir.normalize();
      const key = new THREE.DirectionalLight(room && room.light ? new THREE.Color().fromArray(room.light.colour) : 0xfff2e0,
        Math.min(KEY_MAX, Math.max(KEY_MIN, room && room.light ? room.light.intensity : 1.5)));
      const reach = size.length();
      key.position.copy(target).addScaledVector(dir, reach * 2);
      key.target.position.copy(target);
      key.castShadow = true;
      key.shadow.mapSize.set(2048, 2048);
      const cam = key.shadow.camera, half = reach * 0.75;
      cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half; cam.near = reach * 0.5; cam.far = reach * 4;
      key.shadow.radius = 5;
      key.shadow.bias = -0.0004;
      key.shadow.normalBias = width * 0.002;
      g.add(key, key.target);

      // The shadow on the desk, fading out before its edge: the real desk is
      // in the splats, this only darkens it. It writes no depth: the splats
      // under it (the desk's own, the floor, the chairs) must still show.
      const hx = size.x / 2 + width * SHADOW_REACH, hz = size.z / 2 + width * SHADOW_REACH;
      const mat = new THREE.ShadowMaterial({ color: 0x1a120c, opacity: SHADOW_OPACITY, depthWrite: false });
      mat.onBeforeCompile = (shader) => {
        if (!fadeShadowShader(shader, hx, hz)) console.warn('Your Room: shadow fade hooks not found, the shadow keeps a hard edge.');
      };
      const catcher = new THREE.Mesh(new THREE.PlaneGeometry(hx * 2, hz * 2).rotateX(-Math.PI / 2), mat);
      catcher.position.set((box.min.x + box.max.x) / 2, box.min.y + width * 0.0008, (box.min.z + box.max.z) / 2);
      catcher.receiveShadow = true;
      catcher.renderOrder = 10;   // after the splats, or they cover it
      g.add(catcher);

      // Built after the scene is torn down: nothing goes in.
      let gone = false, mesh = null, spark = null;
      g.userData.disposeScene = () => {
        gone = true;
        if (mesh) mesh.dispose();
        if (spark) spark.dispose();
      };
      if (!room || !model || !renderer) return Promise.resolve();
      return loadSpark().then(({ SparkRenderer, SplatMesh }) => {
        if (gone) return null;
        spark = new SparkRenderer({ renderer });
        g.add(spark);
        mesh = new SplatMesh({ fileBytes: room.ply, fileName: 'room.ply' });
        mesh.position.fromArray(place.position);
        mesh.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), place.yaw);
        mesh.scale.setScalar(place.scale);
        g.add(mesh);
        return mesh.initialized;
      }).catch((err) => console.warn('Your Room: the scanned room could not be shown.', err));
    },
    // Where the camera opens and how far it may orbit (after build): from the
    // scan's cameras, in model space. Null leaves the viewer's own.
    view() {
      if (!room || !place || !room.cameras || !room.cameras.length) return null;
      const cams = room.cameras.map((c) => toModelSpace(place, c));
      const orbit = orbitFromCameras(cams, target.toArray());
      return orbit && { target: target.toArray(), ...orbit };
    },
  };
}
