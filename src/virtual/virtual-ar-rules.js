// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen
// src/virtual/virtual-ar-rules.js – the pure rules behind Virtual Breadbin AR mode.
//
// Kept apart from virtual-ar.js (which needs three.js and a WebXR session) so the
// rules can be tested in Node: the real-size scale, which detected plane is the
// desk, the quality steps an AR view takes, when it is too slow, the stored
// anchor, and the two-finger twist.

import { GUARD, frameRateVerdict } from './frame-rate-guard.js';
import { switchOn } from '../switches.js';

// What an AR session asks for. Only hit-test is required (placement needs
// it); every other feature is used when the device grants it. Depth is asked
// for CPU-optimised first, the form a room scan reads its points from (an
// Android phone gives it), else GPU-optimised, the form three.js draws
// occlusion from by itself (a headset gives only that). A DOM
// overlay is asked for when there is a root element to show. The camera
// image (`camera-access`) is for a room scan, asked for only while room
// scanning is switched on (the roomScan switch).
export function arSessionInit(overlayRoot, { scan = switchOn('roomScan') } = {}) {
  const init = {
    requiredFeatures: ['hit-test'],
    optionalFeatures: ['anchors', 'light-estimation', 'depth-sensing', 'plane-detection', 'mesh-detection', ...(scan ? ['camera-access'] : [])],
    depthSensing: { usagePreference: ['cpu-optimized', 'gpu-optimized'], dataFormatPreference: ['luminance-alpha', 'float32', 'unsigned-short'] },
  };
  if (overlayRoot) { init.optionalFeatures.push('dom-overlay'); init.domOverlay = { root: overlayRoot }; }
  return init;
}

// What a hit test is asked to hit, in order of preference. Planes alone let
// a ray pass through a table the device has not yet found as a plane and land
// on the floor beyond it, so the ring shows where it is aimed on screen but
// lies far behind the table. Feature points and meshes catch the table's own
// surface, and a hit test gives the nearest hit first. A runtime refuses a
// list with a type it does not know, so each list falls back to the next;
// null is the runtime's default (planes).
export const HIT_TEST_ENTITY_TYPES = [['plane', 'point', 'mesh'], ['plane', 'point'], ['plane', 'mesh'], null];

// A plain, light surface gives a phone too few features to find, so its hit
// test lands nowhere. Two stand-ins follow, in order. First the depth image:
// where it shows a level surface at the screen's centre, the ring goes there.
// The samples are the centre and two points DEPTH_PROBE below it to either
// side, in normalised view coordinates, and the surface counts as level when
// their normal leans less than LEVEL_TILT_RAD from straight up. Then the
// height of the last surface found: the centre ray meets it within
// SURFACE_REACH_M, which is where the rest of a desk whose patterned part
// was found lies.
export const DEPTH_PROBE = 0.05;
export const DEPTH_PROBE_UV = [[0.5, 0.5], [0.5 - DEPTH_PROBE, 0.5 + DEPTH_PROBE], [0.5 + DEPTH_PROBE, 0.5 + DEPTH_PROBE]];
export const LEVEL_TILT_RAD = 20 * Math.PI / 180;
export const SURFACE_REACH_M = 3;
// A phone that has found no surface for this many frames says why.
export const NO_SURFACE_HINT_FRAMES = 180;

// Whether the points a, b and c ([x, y, z]) lie on a level surface.
export function levelSurface(a, b, c, tilt = LEVEL_TILT_RAD) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz);
  return len > 1e-9 && Math.abs(ny) / len >= Math.cos(tilt);
}

// How far a ray starting at height `oy` and rising `dy` per metre along it
// (a unit direction's y) goes before it meets the level plane at height `y`,
// or -1 when it points level or up, or meets the plane beyond `reach`.
export function rayToHeight(oy, dy, y, reach = SURFACE_REACH_M) {
  if (!(dy < -1e-6)) return -1;
  const t = (y - oy) / dy;
  return t > 0 && t <= reach ? t : -1;
}

// The main light from a light estimate, whose direction points towards the
// light. Its bearing is taken as it is, its height is kept at least
// MIN_SUN_ELEVATION_RAD above the horizon: a low light (a window, a lamp to
// the side) casts a shadow metres long, out past the shadow catcher, which
// fades it to nothing. The minimum is close to the default light's 59°,
// which the catcher is sized for.
export const MIN_SUN_ELEVATION_RAD = 55 * Math.PI / 180;

// The unit direction to the light for an estimated (x, y, z), into `out`
// ([x, y, z]), or false for a light at or below the horizon.
export function sunFromEstimate(x, y, z, out, min = MIN_SUN_ELEVATION_RAD) {
  if (!(y > 1e-6)) return false;
  const h = Math.hypot(x, z);
  if (Math.atan2(y, h) >= min || h < 1e-9) {
    const len = Math.hypot(x, y, z);
    out[0] = x / len; out[1] = y / len; out[2] = z / len;
  } else {
    const c = Math.cos(min) / h;
    out[0] = x * c; out[1] = Math.sin(min); out[2] = z * c;
  }
  return true;
}

// A one-finger drag across the whole screen turns a selected machine one full
// turn; a finger that moves less than DRAG_SLOP_PX is still a tap.
export const DRAG_TURN_PER_SCREEN = 2 * Math.PI;
export const DRAG_SLOP_PX = 8;

// The turn, in radians, for a one-finger drag of `dx` pixels on a screen
// `width` pixels wide: rightwards turns the front rightwards, which is
// counter-clockwise seen from above (three's positive turn about Y).
export function dragTurn(dx, width) {
  return width > 0 ? dx / width * DRAG_TURN_PER_SCREEN : 0;
}

// The width of a real C64 "breadbin" case, in metres.
export const REAL_C64_WIDTH_M = 0.404;

// The scale that makes a model whose computer case is `modelWidth` units wide
// stand at real size, one unit then being one metre. A width that cannot be a
// case leaves the model as it is.
export function realScaleFactor(modelWidth, realWidth = REAL_C64_WIDTH_M) {
  return Number.isFinite(modelWidth) && modelWidth > 0 ? realWidth / modelWidth : 1;
}

// Below the eyes, the height a desk or a table is at for someone sitting or
// standing at it, in metres.
const DESK_BELOW_EYE = { min: 0.2, max: 1.1 };
const DESK_LABELS = new Set(['table', 'desk']);

// Which detected plane to stand the machine on, or null. `planes` are
// { orientation, label, y, area } in the session's reference space, `eyeY` the
// viewer's height in the same space. Only horizontal planes count. A plane the
// device labels as a table or desk wins over one it does not; among equals a
// plane at desk height below the eyes wins; then the larger one.
export function choosePlane(planes, eyeY) {
  let best = null, bestScore = -Infinity;
  for (const p of planes) {
    if (!p || p.orientation !== 'horizontal' || !Number.isFinite(p.y)) continue;
    const below = eyeY - p.y;
    const labelled = DESK_LABELS.has(String(p.label || '').toLowerCase());
    const deskHeight = below >= DESK_BELOW_EYE.min && below <= DESK_BELOW_EYE.max;
    const score = (labelled ? 2 : 0) + (deskHeight ? 1 : 0) + Math.min(p.area || 0, 50) / 100;
    if (score > bestScore) { bestScore = score; best = p; }
  }
  return best;
}

// Where on a desk plane to stand the machine: the point of its outline
// nearest the viewer, moved `inset` towards the plane's centre (no further than
// the centre), so the machine stands at the near edge, fully on the desk,
// rather than at the middle of a long table or of a plane that grew across
// the room. `outline` is the plane's polygon as {x, z} in the reference space,
// `centre` and `viewer` {x, z} there too.
export function deskSpot(outline, centre, viewer, inset) {
  if (!outline || outline.length < 3) return { x: centre.x, z: centre.z };
  let qx = centre.x, qz = centre.z, best = Infinity;
  for (let i = 0, n = outline.length; i < n; i++) {
    const a = outline[i], b = outline[(i + 1) % n];
    const ex = b.x - a.x, ez = b.z - a.z, len2 = ex * ex + ez * ez;
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((viewer.x - a.x) * ex + (viewer.z - a.z) * ez) / len2)) : 0;
    const px = a.x + ex * t, pz = a.z + ez * t, d = (px - viewer.x) ** 2 + (pz - viewer.z) ** 2;
    if (d < best) { best = d; qx = px; qz = pz; }
  }
  const dx = centre.x - qx, dz = centre.z - qz, len = Math.hypot(dx, dz);
  if (len <= inset || len < 1e-9) return { x: centre.x, z: centre.z };
  return { x: qx + dx / len * inset, z: qz + dz / len * inset };
}

// The area of a plane's polygon (DOMPointReadOnly-like {x, z} points, the
// plane's own space), by the shoelace formula.
export function polygonArea(points) {
  let a = 0;
  for (let i = 0, n = points.length; i < n; i++) {
    const p = points[i], q = points[(i + 1) % n];
    a += p.x * q.z - q.x * p.z;
  }
  return Math.abs(a) / 2;
}

// What an AR view draws, from everything to the least: `scale` is the WebXR
// framebuffer scale, `shadows` the cached shadow map (blobs when off), `glow`
// the CRT's light pool on the desk. Resolution goes first, then the shadow
// map, then the glow. A phone starts at 0.8 at most, a headset at full size,
// both with the shadow map and the glow.
const XR_STEPS = [
  { scale: 1, shadows: true, glow: true },
  { scale: 0.8, shadows: true, glow: true },
  { scale: 0.6, shadows: true, glow: true },
  { scale: 0.6, shadows: false, glow: true },
  { scale: 0.6, shadows: false, glow: false },
];
export function xrQualitySteps(phone) {
  const steps = [];
  for (const s of XR_STEPS) {
    const step = phone ? { ...s, scale: Math.min(s.scale, 0.8) } : { ...s };
    const last = steps[steps.length - 1];
    if (!last || last.scale !== step.scale || last.shadows !== step.shadows || last.glow !== step.glow) steps.push(step);
  }
  return steps;
}

// Watches an AR view's frame intervals against the display's own rate, so a
// 72 Hz headset or a 30 Hz phone camera that keeps its pace is never mistaken
// for a slow view. Slow is a median interval half again as long as the
// display's. `frameRate` is the session's rate when the device reports one;
// otherwise the fastest steady interval seen stands in for it.
// It runs once per display frame, so between its two checkpoints it only
// records the interval: no object, no copy, no sort.
export class XrFrameGuard {
  constructor(steps, level = 0) {
    this.steps = steps;
    this.level = Math.min(level, steps - 1);
    this.settled = this.level >= steps - 1;
    this.frames = [];
    this.frameRate = 0;
    this._guard = { ...GUARD };
  }

  // One frame interval of `ms`. True when the level moved.
  frame(ms) {
    if (this.settled || !(ms > 0) || ms > 250) return false;
    this.frames.push(ms);
    const n = this.frames.length - GUARD.WARMUP;
    if (n !== GUARD.EARLY && n < GUARD.SAMPLES) return false;   // not a checkpoint
    const nominal = this.frameRate > 0 ? 1000 / this.frameRate : this._fastest();
    this._guard.MS = nominal * 1.5;
    this._guard.MS_EARLY = nominal * 3;
    const verdict = frameRateVerdict(this.frames, this._guard);
    if (verdict === 'wait') return false;
    this.frames.length = 0;
    if (verdict === 'ok') { this.settled = true; return false; }
    this.level++;
    if (this.level >= this.steps - 1) this.settled = true;
    return true;
  }

  // The tenth-fastest interval past warm-up: a display's pace, not one lucky frame.
  _fastest() {
    const sorted = this.frames.slice(GUARD.WARMUP).sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length / 10))] || 1000 / 60;
  }
}

// A persistent anchor's handle, kept so the machine is back on the desk at the
// next ENTER AR, with the machine's turn and offset relative to the anchor
// (`yaw` from the anchor's heading, `offset` in its own frame, metres). Each
// session sets its reference space afresh, so no pose in it is stored.
export const AR_ANCHOR_KEY = 'c64emu.arAnchor';
export function readStoredAnchor(storage) {
  try {
    const o = JSON.parse(storage.getItem(AR_ANCHOR_KEY) || 'null');
    if (!o || typeof o.uuid !== 'string' || !o.uuid || !Number.isFinite(o.yaw)) return null;
    const offset = Array.isArray(o.offset) && o.offset.length === 3 && o.offset.every(Number.isFinite) ? o.offset : [0, 0, 0];
    return { uuid: o.uuid, yaw: o.yaw, offset };
  } catch { /* storage off, or not ours */ }
  return null;
}
export function writeStoredAnchor(storage, uuid, yaw, offset = [0, 0, 0]) {
  try { storage.setItem(AR_ANCHOR_KEY, JSON.stringify({ uuid, yaw, offset })); } catch { /* storage off */ }
}
export function clearStoredAnchor(storage) {
  try { storage.removeItem(AR_ANCHOR_KEY); } catch { /* storage off */ }
}

// The turn, in radians, between two two-finger positions: the angle the line
// through the fingers swept from `before` to `after`, each { ax, ay, bx, by }
// in screen pixels (y down). Counter-clockwise on screen is positive, so a
// twist turns the machine the way the fingers turn when seen from above.
export function twistAngle(before, after) {
  const a0 = Math.atan2(-(before.by - before.ay), before.bx - before.ax);
  const a1 = Math.atan2(-(after.by - after.ay), after.bx - after.ax);
  let d = a1 - a0;
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

// The turn about the vertical that faces something at (fx, fz) towards a
// viewer at (vx, vz), for a model whose front points along (nx, nz) at no
// turn. three's Y rotation by θ takes +Z to (sin θ, cos θ).
export function yawToFace(nx, nz, fx, fz, vx, vz) {
  const want = Math.atan2(vx - fx, vz - fz);
  const have = Math.atan2(nx, nz);
  return want - have;
}

// Patch three's ShadowMaterial shader (in onBeforeCompile) so the shadow fades
// out over an ellipse: full inside 55% of the half extents `hx` x `hz` (the
// plane's own units, the plane lying in XZ), gone at its edge. True when every
// hook was found: a three.js upgrade that renames one must not silently leave
// a hard-edged catcher.
const SHADOW_HOOKS = {
  vertexMain: 'void main() {',
  begin: '#include <begin_vertex>',
  fragmentMain: 'void main() {',
  color: 'gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );',
};
export function fadeShadowShader(shader, hx, hz) {
  const v = shader.vertexShader, f = shader.fragmentShader;
  if (!v.includes(SHADOW_HOOKS.vertexMain) || !v.includes(SHADOW_HOOKS.begin) ||
      !f.includes(SHADOW_HOOKS.fragmentMain) || !f.includes(SHADOW_HOOKS.color)) return false;
  shader.uniforms.uFadeScale = { value: { x: 1 / hx, y: 1 / hz } };
  shader.vertexShader = v
    .replace(SHADOW_HOOKS.vertexMain, 'uniform vec2 uFadeScale;\nvarying vec2 vFade;\nvoid main() {')
    .replace(SHADOW_HOOKS.begin, '#include <begin_vertex>\nvFade = position.xz * uFadeScale;');
  shader.fragmentShader = f
    .replace(SHADOW_HOOKS.fragmentMain, 'varying vec2 vFade;\nvoid main() {')
    .replace(SHADOW_HOOKS.color,
      'gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) * ( 1.0 - smoothstep( 0.55, 1.0, length( vFade ) ) ) );');
  return true;
}
