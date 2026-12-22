// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen
// src/virtual/virtual-scan.js – a room scan from an AR session's camera.
//
// While it runs, each XR frame that has moved on enough from the last kept one
// (virtual-scan-rules.js) has its camera image copied out: three draws the
// runtime's camera texture into a render target of its own (upside down, so
// its rows read back from the top), reads it back without stalling the frame,
// checks it for blur and encodes it as a JPEG. Each kept frame
// carries the view's pose and lens, so the saved dataset needs no
// structure-from-motion step. Only one copy is ever in flight, so its buffers
// (the pixels, the grey copy, the image and canvas the JPEG comes from, the
// rays' hits) are made once per image size and reused.
//
// A fan of hit-test rays across the view (gridRays()) finds points on the
// real surfaces as the scan goes, and where the runtime hands depth to the
// page, a grid of depth samples (depthPoint()) finds many more. Each kept
// frame adds the points it found, coloured from its own image at the pixel
// each was seen at, one per centimetre cell: the starting point cloud
// (init.ply) a splat trainer grows its splats from.

import * as THREE from 'three';
import {
  isKeyframe, intrinsicsFromProjection, scanSize, laplacianVariance, sharpEnough,
  transformsJson, framePath, zipStore, gridRays, rayPixel, voxelKey, pointsPly, tooFast,
  DEPTH_GRID, DEPTH_RANGE_M, depthSample, depthPoint,
} from './virtual-scan-rules.js';

const JPEG_OPTIONS = { type: 'image/jpeg', quality: 0.92 };
const SHARP_STEP = 4;   // the blur check looks at every 4th pixel each way
const RECENT = 6;       // how many keep-or-drop results judge "too fast"
// The most points one kept frame can add: one per ray, one per depth sample.
const MAX_RAYS = 256;
const MAX_HITS = MAX_RAYS + DEPTH_GRID.COLS * DEPTH_GRID.ROWS;

export class RoomScan {
  // `hitSource(space, offsetRay)` asks the session for a hit-test source.
  constructor(renderer, session = null, hitSource = null) {
    this.renderer = renderer;
    this.session = session;
    this._hitSource = hitSource;
    this.points = [];          // { x, y, z, r, g, b }
    this._voxels = new Set();
    this._rays = null;         // the grid's rays, once a view is known
    this._raySources = [];     // a hit-test source per ray, null until granted
    this._gen = 0;             // which fan a granted source belongs to
    this._recent = [];         // the last RECENT keep (true) or drop (false) results
    this.active = false;
    this.frames = [];          // { path, matrix, blob }
    this.lens = null;
    this.rejected = 0;
    this._scores = [];
    this._last = null;         // the last kept camera-to-world matrix
    this._lastAt = 0;
    this._busy = false;
    this._disposed = false;
    this._target = null;
    this._buf = null;          // the copy's buffers, for one image size (_buffers)
    // This copy's points: where each is (x, y, z) and its pixel's offset in
    // the image, _hitCount of them.
    this._hitAt = new Float64Array(MAX_HITS * 3);
    this._hitPx = new Uint32Array(MAX_HITS);
    this._hitCount = 0;
    this._v = new Float64Array(3);
    this._tex = new THREE.ExternalTexture(null);
    this._tex.colorSpace = THREE.NoColorSpace;
    // The quad's texture rows run the other way, so the target's first row
    // (the first read back) is the image's top.
    const quad = new THREE.PlaneGeometry(2, 2), uv = quad.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    this._quad = new THREE.Mesh(quad, new THREE.MeshBasicMaterial({ map: this._tex, toneMapped: false, depthTest: false, depthWrite: false }));
    this._quad.frustumCulled = false;
    this._scene = new THREE.Scene();
    this._scene.add(this._quad);
    this._cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.onChange = null;      // called when the count of kept frames changes
  }

  get count() { return this.frames.length; }
  get tooFast() { return tooFast(this._recent); }

  start() { this.active = true; this._last = null; }

  // The runtime casts every hit-test ray each frame for as long as its
  // source lives: the fan goes with ■ STOP and comes back with the next scan.
  stop() {
    this.active = false;
    this._cancelRays();
  }

  _cancelRays() {
    this._gen++;
    for (const src of this._raySources) if (src) { try { src.cancel(); } catch { /* gone */ } }
    this._raySources = [];
    this._rays = null;
    this._hitCount = 0;
  }

  // One XR frame: keep its camera image when it is a key frame.
  frame(frame, ref, time) {
    if (!this.active || this._busy || !frame) return;
    const binding = this.renderer.xr.getBinding && this.renderer.xr.getBinding();
    const pose = binding && frame.getViewerPose(ref);
    const view = pose && pose.views[0];
    if (!view || !view.camera || !binding.getCameraImage) return;
    const m = view.transform.matrix;
    if (!isKeyframe(this._last, m, time - this._lastAt)) return;
    const glTex = binding.getCameraImage(view.camera);
    if (!glTex) return;
    const size = scanSize(view.camera.width, view.camera.height);
    if (!this.lens) this.lens = intrinsicsFromProjection(view.projectionMatrix, size.w, size.h);
    if (!this._rays) this._requestRays(view);
    const b = this._buffers(size.w, size.h);
    this._hitCount = 0;
    this._rayHits(frame, ref, b);
    this._depthHits(frame, view, b);
    this._copy(glTex, b, Float32Array.from(m), time);
  }

  // The grid's hit-test sources, once: rays fixed to the viewer.
  _requestRays(view) {
    const rays = gridRays(view.projectionMatrix, view.camera.height >= view.camera.width).slice(0, MAX_RAYS), gen = this._gen;
    this._rays = rays;
    this._raySources = rays.map(() => null);
    if (this._buf) this._buf.rayPixel = null;
    if (!this.session || !this._hitSource || typeof XRRay === 'undefined') return;
    this.session.requestReferenceSpace('viewer').then((space) => {
      rays.forEach((ray, k) => {
        this._hitSource(space, new XRRay({ x: 0, y: 0, z: 0, w: 1 }, { ...ray.dir, w: 0 }))
          .then((src) => { if (this._disposed || gen !== this._gen) src.cancel(); else this._raySources[k] = src; })
          .catch(() => { /* this ray finds no points */ });
      });
    }).catch(() => { /* no viewer space: no points */ });
  }

  // Where each ray meets a surface this frame, added to the frame's points.
  _rayHits(frame, ref, b) {
    const sources = this._raySources;
    if (!sources.length) return;
    const rayPx = this._rayPixels(b), at = this._hitAt, px = this._hitPx;
    let n = this._hitCount;
    for (let k = 0; k < sources.length; k++) {
      const src = sources[k];
      if (!src) continue;
      const rs = frame.getHitTestResults(src);
      const pose = rs.length && rs[0].getPose(ref);
      if (!pose) continue;
      const p = pose.transform.position;
      at[n * 3] = p.x; at[n * 3 + 1] = p.y; at[n * 3 + 2] = p.z;
      px[n] = rayPx[k];
      n++;
    }
    this._hitCount = n;
  }

  // The depth sensor's points this frame, where the runtime hands depth to
  // the page (CPU-optimised depth, as an Android phone gives): a grid over
  // the view, each sample put in the room with the view's pose.
  _depthHits(frame, view, b) {
    if (!this.session || this.session.depthUsage !== 'cpu-optimized' || !frame.getDepthInformation) return;
    let depth = null;
    try { depth = frame.getDepthInformation(view); } catch { depth = null; }
    if (!depth) return;
    const p = view.projectionMatrix, m = view.transform.matrix, v3 = this._v, at = this._hitAt, px = this._hitPx;
    const { COLS, ROWS } = DEPTH_GRID, { NEAR, FAR } = DEPTH_RANGE_M, w = b.w, h = b.h;
    let n = this._hitCount;
    for (let j = 0; j < ROWS; j++) {
      const v = depthSample(j, ROWS), row = Math.round(v * (h - 1)) * w;
      for (let i = 0; i < COLS; i++) {
        const u = depthSample(i, COLS);
        let d = 0;
        try { d = depth.getDepthInMeters(u, v); } catch { d = 0; }
        if (!(d >= NEAR && d <= FAR)) continue;
        depthPoint(p, u, v, d, v3);
        const x = v3[0], y = v3[1], z = v3[2];
        at[n * 3] = m[0] * x + m[4] * y + m[8] * z + m[12];
        at[n * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
        at[n * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
        px[n] = (row + Math.round(u * (w - 1))) * 4;
        n++;
      }
    }
    this._hitCount = n;
  }

  // The copy's buffers for a `w` x `h` image, made when the size changes:
  // the read-back pixels, an ImageData over the same memory, a canvas to
  // encode from, the blur check's grey copy, and each ray's pixel.
  _buffers(w, h) {
    const b = this._buf;
    if (b && b.w === w && b.h === h) return b;
    const px = new Uint8Array(w * h * 4);
    const canvas = new OffscreenCanvas(w, h);
    this._buf = {
      w, h, px,
      image: new ImageData(new Uint8ClampedArray(px.buffer), w, h),
      canvas, ctx: canvas.getContext('2d'),
      grey: new Float32Array(Math.floor(w / SHARP_STEP) * Math.floor(h / SHARP_STEP)),
      rayPixel: null,
    };
    return this._buf;
  }

  // Each grid ray's pixel offset in the image, rows from the top.
  _rayPixels(b) {
    if (b.rayPixel) return b.rayPixel;
    const rays = this._rays, out = new Uint32Array(rays.length);
    for (let k = 0; k < rays.length; k++) {
      const { u, v } = rayPixel(rays[k], b.w, b.h);
      out[k] = (v * b.w + u) * 4;
    }
    b.rayPixel = out;
    return out;
  }

  // Draw the camera texture into the render target now, while it is valid
  // (only during this XR frame), and read it back when the GPU is done.
  _copy(glTex, b, matrix, time) {
    const r = this.renderer;
    if (!this._target || this._target.width !== b.w || this._target.height !== b.h) {
      if (this._target) this._target.dispose();
      this._target = new THREE.WebGLRenderTarget(b.w, b.h, { depthBuffer: false });
    }
    this._tex.sourceTexture = glTex;
    const prevTarget = r.getRenderTarget(), xrOn = r.xr.enabled;
    r.xr.enabled = false;   // a plain draw: three would otherwise use the XR camera
    r.setRenderTarget(this._target);
    r.render(this._scene, this._cam);
    r.setRenderTarget(prevTarget);
    r.xr.enabled = xrOn;
    this._tex.sourceTexture = null;
    this._busy = true;
    r.readRenderTargetPixelsAsync(this._target, 0, 0, b.w, b.h, b.px)
      .then(() => this._keep(b, matrix, time))
      .catch((err) => console.warn('RoomScan: a camera frame could not be read.', err))
      .finally(() => { this._busy = false; });
  }

  async _keep(b, matrix, time) {
    const { w, h, px, grey } = b;
    // Blur check on a sparse grey copy.
    const gw = Math.floor(w / SHARP_STEP), gh = Math.floor(h / SHARP_STEP);
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const i = ((y * SHARP_STEP) * w + x * SHARP_STEP) * 4;
        grey[y * gw + x] = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      }
    }
    const score = laplacianVariance(grey, gw, gh);
    const sharp = sharpEnough(score, this._scores);
    this._recent.push(sharp);
    if (this._recent.length > RECENT) this._recent.shift();
    if (!sharp) { this.rejected++; if (this.onChange) this.onChange(this.frames.length); return; }
    // The points this frame's rays and depth found, coloured from the image
    // where each was seen.
    const at = this._hitAt, hitPx = this._hitPx;
    for (let n = 0; n < this._hitCount; n++) {
      const x = at[n * 3], y = at[n * 3 + 1], z = at[n * 3 + 2], key = voxelKey(x, y, z);
      if (this._voxels.has(key)) continue;
      this._voxels.add(key);
      const i = hitPx[n];
      this.points.push({ x, y, z, r: px[i], g: px[i + 1], b: px[i + 2] });
    }
    b.ctx.putImageData(b.image, 0, 0);
    const blob = await b.canvas.convertToBlob(JPEG_OPTIONS);
    this._scores.push(score);
    this._last = matrix;
    this._lastAt = time;
    this.frames.push({ path: framePath(this.frames.length), matrix, blob });
    if (this.onChange) this.onChange(this.frames.length);
  }

  // The dataset as a ZIP Blob: images/ and transforms.json. `extra` goes into
  // transforms.json as it is.
  async toZip(extra = null) {
    const files = [];
    for (const f of this.frames) files.push({ name: f.path, bytes: new Uint8Array(await f.blob.arrayBuffer()) });
    const ply = this.points.length ? 'init.ply' : null;
    if (ply) files.push({ name: ply, bytes: pointsPly(this.points) });
    const json = transformsJson(this.lens, this.frames, extra, ply);
    files.push({ name: 'transforms.json', bytes: new TextEncoder().encode(JSON.stringify(json, null, 1)) });
    return new Blob(zipStore(files), { type: 'application/zip' });
  }

  clear() {
    this.frames.length = 0;
    this.points.length = 0;
    this._voxels.clear();
    this._recent.length = 0;
    this._scores.length = 0;
    this._last = null;
    this.lens = null;
    this.rejected = 0;
    if (this.onChange) this.onChange(0);
  }

  dispose() {
    this.active = false;
    this._disposed = true;
    this._cancelRays();
    if (this._target) this._target.dispose();
    this._buf = null;
    this._quad.geometry.dispose();
    this._quad.material.dispose();
    this._tex.dispose();
    this.frames.length = 0;
  }
}
