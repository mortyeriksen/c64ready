// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Touch devices (phones AND tablets) never get the heavy 4K model: a large
// tablet like an iPad reports a longest dimension >= 1024 but has neither the
// GPU nor the memory headroom the desktop 4K asset assumes.
const IS_TOUCH_DEVICE = (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0)
    || (typeof window !== 'undefined' && 'ontouchstart' in window);
// Whether the AUTOMATIC choice wants the heavy 4K model. A desktop-sized screen is
// a decent proxy for "has the GPU/memory for it": phones (even hi-DPI) report a
// longest CSS dimension well under 1024, and tablets are excluded via the touch
// check above. This is a model selector, not a screen query.
function autoWantsLargeModel() {
  return (typeof window !== 'undefined' && window.screen)
    ? Math.max(window.screen.width, window.screen.height) >= 1024 && !IS_TOUCH_DEVICE
    : true;
}
// User override for the 3D models (Options ▸ Display ▸ 3D MODEL SIZE): 'small'
// (default — the light files, safe on every device), 'auto' (pick by device: the
// large files on desktop, light on phones/tablets), or 'large' (force the large
// files). It selects the C64 and all built-in scenes together. Read
// FRESH at load time so changing it and reopening the viewer picks up the new
// choice. Written by main.js.
const VIBES_MODEL_KEY = 'c64emu.vibesModel';
export function wantsLargeModels() {
  let pref = 'small';
  try { pref = localStorage.getItem(VIBES_MODEL_KEY) || 'small'; } catch { /* storage off */ }
  return pref === 'large' ? true : (pref === 'auto' ? autoWantsLargeModel() : false);
}

// Fetch during play. Decode only during the viewer's pause, with fresh
// geometries and textures for each visit so the viewer can dispose them.
const fetched = new Map();
export function fetchSceneAsset(url) {
  if (!fetched.has(url)) {
    const p = fetch(url).then(r => {
      if (!r.ok) throw new Error(url + ' HTTP ' + r.status);
      return url.endsWith('.glb') ? r.arrayBuffer() : r.blob();
    });
    p.catch(() => fetched.delete(url));
    fetched.set(url, p);
  }
  return fetched.get(url);
}

// Cached vertical-gradient equirect sky texture per scene (opaque background so
// the bloom composite is clean and reflections have something to catch).
const _bgCache = new Map();
export function bgTexture(key, stops) {
  if (_bgCache.has(key)) return _bgCache.get(key);
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = 16; c.height = 256;
  const cx = c.getContext('2d');
  const grad = cx.createLinearGradient(0, 0, 0, 256);
  for (const [pos, col] of stops) grad.addColorStop(pos, col);
  cx.fillStyle = grad; cx.fillRect(0, 0, 16, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex._shared = true;   // module-cached across opens — never dispose in _teardownGL
  _bgCache.set(key, tex);
  return tex;
}

// Generic procedural CanvasTexture (repeat-tiled, sRGB). draw(ctx, size).
export function canvasTexture(size, draw, repeatX = 1, repeatY = 1) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Tag every THREE.Texture in `val` (a texture, or an object whose values are
// textures) with _shared, so the material/teardown disposal never frees a
// module-level cached texture — these persist for the app lifetime. Returns val.
export function markShared(val) {
  if (val && val.isTexture) { val._shared = true; return val; }
  if (val && typeof val === 'object') for (const k in val) { const t = val[k]; if (t && t.isTexture) t._shared = true; }
  return val;
}

// Folds the opaque meshes that hold still relative to `root` into one mesh per
// material and shadow setup: fewer draw calls, each of which costs three a
// round of per-object uniform uploads. `moving` lists what the scene animates;
// those and everything under them stay as they are, as do transparent meshes,
// instances, render-ordered meshes and meshes with their own render hook.
// Frees the render targets an object's shader reads. three keeps a link from
// a target's texture back to the target, which is the only way to one that its
// owner keeps to itself: Water's mirror. Disposing the
// texture alone frees nothing. A texture tagged _shared outlives the scene.
export function disposeRenderTargets(object) {
  const materials = Array.isArray(object.material) ? object.material : object.material ? [object.material] : [];
  for (const material of materials) {
    const uniforms = material.uniforms;
    if (!uniforms) continue;
    for (const name in uniforms) {
      const texture = uniforms[name]?.value;
      if (texture && texture.isTexture && texture.renderTarget && !texture._shared) texture.renderTarget.dispose();
    }
  }
}

export function mergeStatic(root, moving = []) {
  root.updateWorldMatrix(true, true);
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const skip = new Set(moving), buckets = new Map();
  const collect = (o) => {
    if (skip.has(o)) return;
    if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.visible && !Array.isArray(o.material)
        && !o.material.transparent && o.renderOrder === 0 && o.onBeforeRender === THREE.Object3D.prototype.onBeforeRender) {
      const m = new THREE.Matrix4().multiplyMatrices(toRoot, o.matrixWorld);
      if (m.determinant() > 0) {
        const geo = o.geometry;
        const key = `${o.material.uuid}|${o.castShadow}|${o.receiveShadow}|${geo.index ? 'i' : 'n'}|${Object.keys(geo.attributes).sort()}`;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push({ o, m });
      }
    }
    for (let i = 0; i < o.children.length; i++) collect(o.children[i]);
  };
  for (let i = 0; i < root.children.length; i++) collect(root.children[i]);
  let merged = 0;
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    const geo = mergeGeometries(list.map(({ o, m }) => o.geometry.clone().applyMatrix4(m)));
    if (!geo) continue;
    const first = list[0].o, mesh = new THREE.Mesh(geo, first.material);
    mesh.castShadow = first.castShadow; mesh.receiveShadow = first.receiveShadow;
    for (const { o } of list) o.removeFromParent();
    root.add(mesh);
    merged += list.length;
  }
  return merged;
}


// The model-space box of everything that stands on the desk: every mesh but
// the cables and their plugs (they trail behind the setup). The whole box
// when nothing is left.
export function standingFootprint(model, box) {
  const foot = new THREE.Box3(), tmp = new THREE.Box3();
  model.updateWorldMatrix(true, true);
  model.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.some((m) => m && (m.name === 'cable' || m.name === 'connector'))) return;
    foot.union(tmp.setFromObject(o));
  });
  return foot.isEmpty() ? box.clone() : foot;
}

// The model-space point that stands on the desk where the machine is placed:
// the middle of the footprint, at the model's base (`box` the whole model's).
export function standingOffset(foot, box) {
  return new THREE.Vector3((foot.min.x + foot.max.x) / 2, box.min.y, (foot.min.z + foot.max.z) / 2);
}
