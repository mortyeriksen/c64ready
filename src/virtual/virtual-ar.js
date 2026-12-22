// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen
// src/virtual/virtual-ar.js – Virtual Breadbin AR mode: the C64, 1541 and 1702 on a real
// desk at real size, through a WebXR `immersive-ar` session.
//
// virtual-breadbin.js imports this module on the 🥽 ENTER AR press, together with the
// session request, so nothing here is loaded on a device without AR or before
// the button is used. One ArMode lives for one session: start() turns the open
// viewer's scene into the AR scene, frame() runs inside each XR frame before
// the view is drawn, and end() puts the viewer back exactly as it was.
//
// The AR scene is the model and nothing else: the Virtual Breadbin scene group is hidden
// (not torn down, so leaving AR needs no rebuild), the sky and fog are off and
// the canvas clears to transparent over the camera image. The model hangs from
// `root` (placed, turned and scaled to real size) through `pivot`, which puts
// the setup's base centre at root's origin. The desktop framing never sees
// either: the model goes back to the scene root on exit.

import * as THREE from 'three';
import { ShadowCache } from './virtual-shadow-cache.js';
import { RoomScan } from './virtual-scan.js';
import { switchOn } from '../switches.js';
import { DEPTH_RANGE_M, depthPoint } from './virtual-scan-rules.js';
import { standingFootprint, standingOffset } from './virtual-scene-common.js';
import { hostTouchControls, restoreTouchControls, resolveTouchStickInto } from '../ui/touch-joystick.js';
import {
  realScaleFactor, choosePlane, polygonArea, deskSpot, XrFrameGuard, yawToFace, twistAngle, fadeShadowShader,
  HIT_TEST_ENTITY_TYPES, DRAG_SLOP_PX, dragTurn,
  DEPTH_PROBE_UV, levelSurface, rayToHeight, NO_SURFACE_HINT_FRAMES, sunFromEstimate,
  readStoredAnchor, writeStoredAnchor, clearStoredAnchor,
} from './virtual-ar-rules.js';

const UP = new THREE.Vector3(0, 1, 0);
// The shadow plane and the blobs sit this far above the surface, in metres, so
// they never fight a detected mesh for depth.
const LIFT_M = 0.0008;
const RETICLE_LINE_M = 0.006;
const SCAN_HINT = 'Walk slowly around the desk, keep it in view';
const PLACE_HINT_PHONE = 'Point at a table, then tap to place';
const PLACE_HINT_HEADSET = 'Point at a table, then pull the trigger or pinch';
const NO_SURFACE_HINT = 'Plain, light surfaces are hard to find: move the phone slowly, or put a book or a magazine there';
// The ring at a guessed spot (the height of the last surface found) is
// fainter than at a found one.
const RETICLE_OPACITY = 0.9, RETICLE_GUESSED_OPACITY = 0.45;
// How much desk is left in front of the machine when a headset stands it
// at the desk's near edge, in metres.
const DESK_EDGE_M = 0.08;
// The room's own reflections: how strongly they light the model, and how
// many frames apart to ask for the first cube map until there is one.
const REFLECTION_INTENSITY = 1;
const REFLECTION_RETRY_FRAMES = 30;          // the footprint outline's width
const PLANE_SCAN_FRAMES = 15;
const MESH_SCAN_FRAMES = 10;
// A tracked anchor moves the machine only past these, so tracking noise does
// not rebuild the shadow map every frame.
const ANCHOR_MOVE_M = 0.001;
const LIGHT_TURN_COS = Math.cos(THREE.MathUtils.degToRad(5));
// The shadow catcher reaches this far past the setup's footprint, in metres,
// and fades out over its outer part, so a shadow never ends in a hard line or
// carries on past the edge of a small desk.
const SHADOW_MARGIN_M = 0.15;
// A real shadow is the room's ambient light held back, not black: a warm dark.
const SHADOW_TINT = 0x1c1814;
// Contact darkening under each unit: stronger alone (once the quality guard
// has dropped the shadow map) than under a cast shadow, which darkens the
// same spot.
const BLOB_ALONE = 0.55, BLOB_UNDER_SHADOW = 0.4;
// With the room's light estimate: the main light never drops below
// ESTIMATE_KEY_MIN, nor the fill below ESTIMATE_FILL, so in a dim or evenly lit
// room the setup keeps its shape and casts a shadow that reads.
const ESTIMATE_KEY_MIN = 1, ESTIMATE_KEY_MAX = 3, ESTIMATE_FILL = 0.5;

function radialTexture(inner, outer) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, `rgba(255,255,255,${inner})`);
  grad.addColorStop(0.55, `rgba(255,255,255,${outer})`);
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class ArMode {
  // `v` is the open ModelViewer. `opts`: { phone, steps, level } from the
  // viewer's AR quality state; `overlay` the #ar-overlay element.
  constructor(v, session, opts) {
    this.v = v;
    this.session = session;
    this.steps = opts.steps;
    this.guard = new XrFrameGuard(this.steps.length, opts.level || 0);
    this.guard.frameRate = session.frameRate || 0;
    this.overlay = opts.overlay || null;
    // Granted features, looked up once: frame() asks every frame.
    const features = session.enabledFeatures;
    const has = (f) => !features || features.includes(f);
    this._has = has;
    this._hasPlanes = has('plane-detection');
    this._hasMeshes = has('mesh-detection');
    // A room scan needs the room scanning switch and the camera image, which
    // not every device grants.
    this._canScan = switchOn('roomScan') && !!features && features.includes('camera-access');
    this._scan = null;
    // A headset points with controllers or hands in the room; a phone taps its
    // screen. Chrome and the Quest Browser both report which.
    this.worldSpace = session.interactionMode
      ? session.interactionMode === 'world-space'
      : !session.domOverlayState;
    this.domOverlay = !!session.domOverlayState;
    this.ended = false;
    this.placed = false;
    this.yaw = 0;
    this.anchor = null;
    this._abort = new AbortController();
    this._ref = null;
    this._viewerHit = null;
    this._inputHits = new Map();       // XRInputSource → XRHitTestSource (headset rays)
    this._selecting = new Set();       // inputs holding select: fire on a headset
    this._activeInput = null;          // the ray whose hit drives the reticle
    this._placeRequest = false;        // a select asked to place; done in the next frame
    this._aim = null;                  // where the reticle stood when the select began
    // The anchor only tracks: the machine keeps its placed spot as an offset in
    // the anchor's own frame, and its turn relative to the anchor's heading, so
    // an anchor the device puts elsewhere (a plane's origin) never moves it.
    this._anchorOffset = null;         // THREE.Vector3 in anchor space, once tracked
    this._anchorHeading = 0;           // the anchor's heading in the last tracked frame
    this._storedAnchor = null;         // { yaw, offset } of a restored anchor
    this._squeeze = null;              // { input, yaw0, angle0 } while grab-and-turning
    this._twist = null;                // the last two-finger position on a phone
    this.selected = false;             // a phone's tapped machine, which one finger turns
    this._drag = null;                 // { x, yaw, width, moved } of a one-finger turn
    this._powerShown = null;           // whether ⏻ POWER shows on the phone overlay
    this._twistQuietUntil = 0;
    this._deskPose = null;             // { x, y, z } of the chosen desk plane
    this._surfaceY = null;             // the height of the last surface a phone found
    this._surfaceFrame = 0;            // the frame that last showed the ring
    this._noSurfaceHint = false;       // whether the hint says why there is no ring
    this._probePts = [new Float64Array(3), new Float64Array(3), new Float64Array(3)];
    this._frameNo = 0;
    this._lastTime = 0;
    this._probe = null;
    this._reflection = null;           // { binding, texture, changed, wait } once the room's reflections are wired
    this._occluders = new Map();       // XRMesh → { xrMesh, mesh, changed }
    this._occluderList = [];           // the same entries, for the per-frame pose loop
    this._panelPowered = null;
    this._stick = { up: false, down: false, left: false, right: false, visualX: 0, visualY: 0 };
    this._v3 = new THREE.Vector3();
    this._v3b = new THREE.Vector3();
    this._q = new THREE.Quaternion();
    this._ray = new THREE.Raycaster();
    this._hits = [];
    this._glowColor = new THREE.Color(1, 1, 1);
    this._glowTarget = new THREE.Color(1, 1, 1);
    this._sunDir = new THREE.Vector3(0.3, 1, 0.5).normalize();
    this._sunEst = [0, 1, 0];
  }

  // ── Start: the AR scene ────────────────────────────────────────────────────
  start() {
    const v = this.v, scene = v.scene, r = v.renderer, model = v._model, box = v._modelBox;
    this._ref = r.xr.getReferenceSpace();
    this._saved = {
      background: scene.background, fog: scene.fog, environment: scene.environment,
      envInt: scene.environmentIntensity, tone: r.toneMapping, exposure: r.toneMappingExposure,
      near: v.camera.near, far: v.camera.far, autoUpdate: r.shadowMap.autoUpdate,
    };
    scene.background = null;
    scene.fog = null;
    scene.environment = v._envMap;
    // Quest grants no light estimation: a dimmer room environment, set by eye
    // against passthrough, keeps the plastic from glowing.
    scene.environmentIntensity = this._has('light-estimation') && !this.worldSpace ? 0.8 : 0.6;
    // Neutral keeps the beige case close to the camera image; ACES drifts warm.
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1;
    // The Virtual Breadbin scene leaves the scene graph for the session: hidden, three
    // would still walk its matrices every frame.
    if (v._sceneGroup) scene.remove(v._sceneGroup);
    v.camera.near = 0.02; v.camera.far = 50; v.camera.updateProjectionMatrix();

    // Measure in model space first, while the model still hangs from the
    // scene root: which way the setup faces (the CRT's outward normal,
    // flattened), each unit's footprint, and the screen. Root's origin is the
    // middle of the machine's footprint on the desk, the cables left out:
    // they trail behind the setup, and the placed point is the middle of
    // what stands there.
    const foot = standingFootprint(model, box);
    this._foot = foot;
    const c = box.getCenter(new THREE.Vector3());
    this._offset = standingOffset(foot, box);   // model space → root space: subtract
    this._front = new THREE.Vector2(0, 1);
    this._screen = null;
    if (v._screenMesh) {
      const mesh = v._screenMesh;
      mesh.updateWorldMatrix(true, false);
      const n = new THREE.Vector3(0, 0, 1).applyQuaternion(mesh.getWorldQuaternion(new THREE.Quaternion()));
      const sc = new THREE.Box3().setFromObject(mesh).getCenter(new THREE.Vector3());
      if (n.dot(sc.clone().sub(c)) < 0) n.negate();
      if (Math.hypot(n.x, n.z) > 1e-3) this._front.set(n.x, n.z).normalize();
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const sz = mesh.geometry.boundingBox.getSize(new THREE.Vector3()).multiply(mesh.getWorldScale(new THREE.Vector3()));
      this._screen = { center: sc.sub(this._offset), width: Math.abs(sz.x) || 0.3, height: Math.abs(sz.y) || 0.25 };
    }
    const units = this._unitBoxes(model);

    // Real size: the computer case measures as a real C64's 404 mm.
    this.scale = realScaleFactor(v._computerWidth);
    this.root = new THREE.Group();
    this.root.visible = false;
    this.root.scale.setScalar(this.scale);
    this.pivot = new THREE.Group();
    this.pivot.position.copy(this._offset).negate();
    this.root.add(this.pivot);
    this.pivot.add(model);
    scene.add(this.root);

    this._buildLights();
    this._buildGround(box, units);
    this._buildGlow();
    this._buildReticle();
    if (this.worldSpace || !this.domOverlay) this._buildPanel(box);
    this._shadowCache = new ShadowCache(scene);
    r.shadowMap.autoUpdate = false;
    r.shadowMap.needsUpdate = true;
    this._applyStep();

    this._wireSession();
    this._wireOverlay();
    this._requestHitSources();
    this._requestLightProbe();
    this._restoreAnchor();
    this._hint(this.worldSpace ? PLACE_HINT_HEADSET : PLACE_HINT_PHONE);
  }

  _buildLights() {
    const scene = this.v.scene;
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x6a6258, 1.1);
    scene.add(this.hemi);
    // One soft shadow light, aimed at root. Its box fits the setup at real size.
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.shadow.mapSize.set(1024, 1024);
    const cam = sun.shadow.camera;
    cam.left = -0.6; cam.right = 0.6; cam.top = 0.6; cam.bottom = -0.6; cam.near = 0.05; cam.far = 4;
    sun.shadow.radius = 6;   // a soft edge: one lamp's sharp shadow reads as pasted on
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.01;
    sun.target = this.root;
    scene.add(sun);
    this.sun = sun;
    this.probeLight = null;
  }

  // The half extents of `box` about root's origin (model units), the larger
  // side on each axis: the footprint centre is not the box's.
  _halfExtents(box) {
    const o = this._offset;
    return {
      hx: Math.max(box.max.x - o.x, o.x - box.min.x),
      hz: Math.max(box.max.z - o.z, o.z - box.min.z),
    };
  }

  // The shadow catcher and the contact blobs, in root's (scaled) space,
  // centred on root's origin and wide enough for the whole setup.
  _buildGround(box, units) {
    const s = this.scale;
    const ext = this._halfExtents(box);
    const hx = ext.hx + SHADOW_MARGIN_M / s;
    const hz = ext.hz + SHADOW_MARGIN_M / s;
    const mat = new THREE.ShadowMaterial({ color: SHADOW_TINT, opacity: 0.36 });
    // Fade the shadow out towards the catcher's edge, so where it ends is
    // never seen.
    mat.onBeforeCompile = (shader) => {
      if (!fadeShadowShader(shader, hx, hz)) console.warn('ModelViewer AR: shadow fade hooks not found, the shadow keeps a hard edge.');
    };
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(hx * 2, hz * 2).rotateX(-Math.PI / 2), mat);
    plane.position.y = LIFT_M / s;
    plane.receiveShadow = true;
    this.root.add(plane);
    this.shadowPlane = plane;

    // A soft dark patch under each unit, where it meets the desk: the contact
    // darkening a cast shadow from one light does not give, and the only
    // shadow once the quality guard has dropped the shadow map. Dense at the core, so it reads
    // as contact rather than as a second shadow.
    this._blobTex = radialTexture(0.95, 0.5);
    const blobMat = new THREE.MeshBasicMaterial({ map: this._blobTex, color: SHADOW_TINT, transparent: true, opacity: BLOB_ALONE, depthWrite: false });
    this._blobMat = blobMat;
    this.blobs = new THREE.Group();
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this._blobGeo = geo;
    for (const b of (units.length ? units : [box])) {
      const m = new THREE.Mesh(geo, blobMat);
      m.position.set((b.min.x + b.max.x) / 2 - this._offset.x, LIFT_M * 0.5 / s, (b.min.z + b.max.z) / 2 - this._offset.z);
      m.scale.set((b.max.x - b.min.x) * 1.12, 1, (b.max.z - b.min.z) * 1.12);
      m.renderOrder = 1;
      this.blobs.add(m);
    }
    this.root.add(this.blobs);
  }

  // The model-space boxes of the C64, the 1541 and the 1702 (the model still
  // hangs from the scene root, so world space is model space).
  _unitBoxes(model) {
    const computer = new THREE.Box3(), drive = new THREE.Box3(), monitor = new THREE.Box3(), tmp = new THREE.Box3();
    model.updateWorldMatrix(true, true);
    model.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      tmp.setFromObject(o);
      let isDrive = false;
      for (let p = o; p; p = p.parent) if (p.name && /1541/i.test(p.name)) { isDrive = true; break; }
      if (isDrive) drive.union(tmp);
      else if (mats.some((m) => m && m.name && m.name.startsWith('computer_'))) computer.union(tmp);
      else if (mats.some((m) => m && m.name && m.name.startsWith('monitor_'))) monitor.union(tmp);
    });
    return [computer, drive, monitor].filter((b) => !b.isEmpty());
  }

  // The CRT's light on the desk in front of the monitor: real surfaces cannot
  // receive a three.js light, so it is an additive pool on the surface.
  _buildGlow() {
    const scr = this._screen, s = this.scale;
    if (!scr) return;
    const w = scr.width, h = scr.height, sc = scr.center;
    this._glowTex = radialTexture(1, 0.35);
    const pool = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 2.4, h * 2.2).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: this._glowTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    );
    pool.position.set(sc.x + this._front.x * h * 1.1, LIFT_M * 1.5 / s, sc.z + this._front.y * h * 1.1);
    pool.rotation.y = Math.atan2(this._front.x, this._front.y);
    pool.renderOrder = 2;
    this.root.add(pool);
    this.glow = pool;
  }

  // The ring at the aimed point and, around it, the outline of where the
  // machine will stand, turned the way it will face. In metres, the reticle's
  // matrix being the aimed point turned to face the viewer.
  _buildReticle() {
    const mat = new THREE.MeshBasicMaterial({ color: 0x7df9ff, transparent: true, opacity: RETICLE_OPACITY, depthWrite: false, toneMapped: false });
    this._reticleMat = mat;
    const reticle = new THREE.Group();
    reticle.matrixAutoUpdate = false;
    reticle.visible = false;
    reticle.add(new THREE.Mesh(new THREE.RingGeometry(0.07, 0.085, 48).rotateX(-Math.PI / 2), mat));
    const s = this.scale, f = this._foot, o = this._offset, w = RETICLE_LINE_M;
    const x0 = (f.min.x - o.x) * s, x1 = (f.max.x - o.x) * s, z0 = (f.min.z - o.z) * s, z1 = (f.max.z - o.z) * s;
    // Shape space is XY, and lying it down face up (as the ring) takes its +Y
    // to -Z: the shape is drawn at y = -z.
    const pt = (x, z) => new THREE.Vector2(x, -z);
    const outer = new THREE.Shape([pt(x0, z0), pt(x1, z0), pt(x1, z1), pt(x0, z1)]);
    outer.holes.push(new THREE.Path([pt(x0 + w, z0 + w), pt(x0 + w, z1 - w), pt(x1 - w, z1 - w), pt(x1 - w, z0 + w)]));
    reticle.add(new THREE.Mesh(new THREE.ShapeGeometry(outer).rotateX(-Math.PI / 2), mat));
    this.v.scene.add(reticle);
    this.reticle = reticle;
  }

  // Put the reticle at (x, y, z), turned the way a machine placed there faces,
  // fainter when the spot is `guessed`.
  _setReticle(x, y, z, frame, guessed = false) {
    this._reticleMat.opacity = guessed ? RETICLE_GUESSED_OPACITY : RETICLE_OPACITY;
    const viewer = frame.getViewerPose(this._ref);
    const vp = viewer ? viewer.transform.position : null;
    const yaw = vp ? yawToFace(this._front.x, this._front.y, x, z, vp.x, vp.z) : 0;
    this.reticle.matrix.makeRotationY(yaw).setPosition(x, y, z);
    this.reticle.matrixWorldNeedsUpdate = true;
    this.reticle.visible = true;
  }

  // EXIT, RE-PLACE and POWER beside the machine, for a headset, where a DOM
  // overlay is not something to count on.
  _buildPanel(box) {
    const s = this.scale;
    const canvas = document.createElement('canvas'); canvas.width = 768; canvas.height = 160;
    this._panelCanvas = canvas;
    this._panelTex = new THREE.CanvasTexture(canvas);
    this._panelTex.colorSpace = THREE.SRGBColorSpace;
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(0.27 / s, 0.056 / s),
      new THREE.MeshBasicMaterial({ map: this._panelTex, transparent: true, toneMapped: false }),
    );
    const f = this._front, rx = f.y, rz = -f.x;   // right of someone facing the front
    const { hx, hz } = this._halfExtents(box);
    const halfR = Math.abs(rx) * hx + Math.abs(rz) * hz;
    const halfF = Math.abs(f.x) * hx + Math.abs(f.y) * hz;
    const out = halfR + 0.17 / s;
    panel.position.set(rx * out + f.x * halfF * 0.6, 0.04 / s, rz * out + f.y * halfF * 0.6);
    panel.rotation.set(-0.6, Math.atan2(f.x, f.y), 0, 'YXZ');
    this.root.add(panel);
    this.panel = panel;
    this._drawPanel(false);
  }

  _drawPanel(powered) {
    if (!this._panelCanvas || this._panelPowered === powered) return;
    this._panelPowered = powered;
    const g = this._panelCanvas.getContext('2d'), W = 768, H = 160, labels = ['✕ EXIT', '↺ RE-PLACE', powered ? 'POWER: ON' : '⏻ POWER'];
    g.clearRect(0, 0, W, H);
    g.font = '600 46px "Share Tech Mono", monospace';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < 3; i++) {
      const x = i * W / 3 + 10, w = W / 3 - 20, dim = i === 2 && powered;
      g.fillStyle = 'rgba(10, 6, 24, 0.78)';
      g.strokeStyle = dim ? 'rgba(125, 249, 255, 0.25)' : 'rgba(5, 217, 232, 0.9)';
      g.lineWidth = 4;
      g.beginPath(); g.roundRect(x, 16, w, H - 32, 40); g.fill(); g.stroke();
      g.fillStyle = dim ? 'rgba(125, 249, 255, 0.4)' : '#7df9ff';
      g.fillText(labels[i], x + w / 2, H / 2 + 2);
    }
    this._panelTex.needsUpdate = true;
  }

  // ── Session wiring ─────────────────────────────────────────────────────────
  _wireSession() {
    const s = this.session, signal = this._abort.signal;
    s.addEventListener('select', (e) => this._onSelect(e), { signal });
    s.addEventListener('selectstart', (e) => this._onSelectStart(e), { signal });
    s.addEventListener('selectend', (e) => this._selecting.delete(e.inputSource), { signal });
    s.addEventListener('squeezestart', (e) => this._onSqueezeStart(e), { signal });
    s.addEventListener('squeezeend', () => { if (this._squeeze) { this._squeeze = null; this._persistYaw(); } }, { signal });
    s.addEventListener('inputsourceschange', (e) => this._onInputsChange(e), { signal });
  }

  _wireOverlay() {
    const el = this.overlay, v = this.v, signal = this._abort.signal;
    if (!el || !this.domOverlay) return;
    el.hidden = false;
    this._touchHome = hostTouchControls(v.touchControls, el);
    if (v.softKeyboard) this._kbdHome = hostTouchControls(v.softKeyboard, el);
    this._credit = v.overlay && v.overlay.querySelector('.model-viewer-credit');
    this._creditHome = hostTouchControls(this._credit, el);
    // A tap on a control is not also a tap on the room.
    el.addEventListener('beforexrselect', (e) => {
      if (e.target instanceof Element && e.target.closest('button, input, a, .touch-controls, .model-viewer-credit')) e.preventDefault();
    }, { signal });
    for (const b of el.querySelectorAll('[data-ar]')) {
      b.addEventListener('click', () => this._action(b.dataset.ar), { signal });
    }
    const kb = el.querySelector('[data-ar="keyboard"]');
    if (kb) kb.hidden = !v.softKeyboard;
    // Two fingers turn the machine.
    const pos = (t) => ({ ax: t[0].clientX, ay: t[0].clientY, bx: t[1].clientX, by: t[1].clientY });
    // One finger turns a selected machine. A touch on a control is the
    // control's.
    const onControl = (e) => e.target instanceof Element && !!e.target.closest('button, input, a, .touch-controls, .model-viewer-credit');
    el.addEventListener('touchstart', (e) => {
      if (e.touches.length === 2 && this.placed) { this._twist = pos(e.touches); this._drag = null; return; }
      if (e.touches.length === 1 && this.selected && !onControl(e)) {
        this._drag = { x: e.touches[0].clientX, yaw: this.yaw, width: el.clientWidth || innerWidth, moved: false };
      }
    }, { signal, passive: true });
    el.addEventListener('touchmove', (e) => {
      if (this._twist && e.touches.length === 2) {
        const now = pos(e.touches);
        this.yaw += twistAngle(this._twist, now);
        this._twist = now;
        this._applyPose();
        return;
      }
      const d = this._drag;
      if (!d || e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - d.x;
      if (!d.moved && Math.abs(dx) < DRAG_SLOP_PX) return;
      d.moved = true;
      this.yaw = d.yaw + dragTurn(dx, d.width);
      this._applyPose();
    }, { signal, passive: true });
    const lift = (e) => {
      if (this._twist && e.touches.length < 2) {
        this._twist = null;
        this._twistQuietUntil = performance.now() + 400;   // the lifting fingers are not taps
        this._persistYaw();
      }
      if (this._drag && e.touches.length === 0) {
        if (this._drag.moved) { this._twistQuietUntil = performance.now() + 400; this._persistYaw(); }
        this._drag = null;
      }
    };
    el.addEventListener('touchend', lift, { signal, passive: true });
    el.addEventListener('touchcancel', lift, { signal, passive: true });
    this._syncOverlay();
  }

  _action(name) {
    const v = this.v;
    if (name === 'exit') { try { this.session.end(); } catch { /* already ending */ } }
    else if (name === 'replace') this.replace();
    else if (name === 'scan') this._toggleScan();
    else if (name === 'save-scan') this._saveScan();
    else if (name === 'power') { if (!(v.powerProvider && v.powerProvider()) && v.onDoubleClick) v.onDoubleClick(); }
    else if (name === 'keyboard') {
      const kb = v.softKeyboard;
      if (!kb) return;
      if (document.activeElement === kb) kb.blur();
      else if (v.onSoftKeyboard) v.onSoftKeyboard(); else kb.focus();
    }
  }

  _syncOverlay() {
    const el = this.overlay;
    if (!el || !this.domOverlay) return;
    const set = (k, show) => { const b = el.querySelector(`[data-ar="${k}"]`); if (b) b.hidden = !show; };
    set('replace', this.placed);
    set('power', !!this._powerShown);
    set('scan', this._canScan);
    const n = this._scan ? this._scan.count : 0;
    set('save-scan', n > 0 && !(this._scan && this._scan.active));
    const scanBtn = el.querySelector('[data-ar="scan"]');
    if (scanBtn) scanBtn.textContent = this._scan && this._scan.active ? `■ STOP · ${n}` : '● SCAN';
    const saveBtn = el.querySelector('[data-ar="save-scan"]');
    if (saveBtn) saveBtn.textContent = `⬇ SAVE · ${n}`;
  }

  // ● SCAN starts keeping camera frames, ■ STOP stops. A new scan after a
  // saved or stopped one carries on adding to it.
  _toggleScan() {
    if (!this._canScan) return;
    if (!this._scan) {
      this._scan = new RoomScan(this.v.renderer, this.session, (space, ray) => this._hitSource(space, ray));
      this._scan.onChange = () => {
        this._syncOverlay();
        if (this._scan.active) this._hint(this._scan.tooFast ? 'Slower: the frames are blurred' : SCAN_HINT);
      };
    }
    if (this._scan.active) { this._scan.stop(); this._hint(null); }
    else { this._scan.start(); this._hint(SCAN_HINT); }
    this._syncOverlay();
  }

  // ⬇ SAVE: the scan as a ZIP download, then out of AR (a download over an
  // immersive session is not something every browser shows).
  async _saveScan() {
    const scan = this._scan;
    if (!scan || !scan.count) return;
    scan.stop();
    const extra = { reference_space: 'local', frames_rejected_as_blurred: scan.rejected, start_points: scan.points.length };
    if (this.placed) {
      const p = this.root.position;
      extra.machine = { position: [p.x, p.y, p.z], yaw: this.yaw, scale: this.scale };
    }
    // The main light as the session last had it: estimated from the room
    // where the runtime gives a light estimate, else the default from above
    // and behind the viewer.
    const c = this.sun.color;
    extra.light = { direction: this._sunDir.toArray(), color: [c.r, c.g, c.b], intensity: this.sun.intensity, estimated: !!this._probe };
    const blob = await scan.toZip(extra);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `c64ready-room-scan-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.zip`;
    try { this.session.end(); } catch { /* already ending */ }
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  // A phone's selection: the outline and ring stand around the machine, and
  // one finger turns it. Off when the machine is placed again.
  _select(on) {
    this.selected = on;
    this._drag = null;
    if (on) this._showSelection();
    else this.reticle.visible = false;
    this._hint(on ? 'Drag to turn it, tap to finish' : null, true);
  }

  _showSelection() {
    const p = this.root.position;
    this._reticleMat.opacity = RETICLE_OPACITY;
    this.reticle.matrix.makeRotationY(this.yaw).setPosition(p.x, p.y, p.z);
    this.reticle.matrixWorldNeedsUpdate = true;
    this.reticle.visible = true;
  }

  // A hint about the placed machine (low) stands at the bottom, clear of it.
  _hint(text, low = false) {
    const h = this.overlay && this.overlay.querySelector('.model-viewer-ar-hint');
    if (!h) return;
    h.textContent = text || '';
    h.hidden = !text;
    h.classList.toggle('low', low);
  }

  _requestHitSources() {
    const s = this.session;
    if (!this.worldSpace) {
      s.requestReferenceSpace('viewer')
        .then((space) => this._hitSource(space))
        .then((src) => { if (this.ended) src.cancel(); else this._viewerHit = src; })
        .catch((err) => console.warn('ModelViewer AR: no viewer hit-test source.', err));
    }
    for (const input of s.inputSources) this._addInput(input);
  }

  // A hit-test source along `space` (turned by `offsetRay` when given),
  // asking for the most surfaces the runtime takes (HIT_TEST_ENTITY_TYPES).
  _hitSource(space, offsetRay = null, i = 0) {
    const types = HIT_TEST_ENTITY_TYPES[i];
    const opts = types ? { space, entityTypes: types } : { space };
    if (offsetRay) opts.offsetRay = offsetRay;
    return this.session.requestHitTestSource(opts).catch((err) => {
      if (i + 1 >= HIT_TEST_ENTITY_TYPES.length || this.ended) throw err;
      return this._hitSource(space, offsetRay, i + 1);
    });
  }

  _onInputsChange(e) {
    for (const input of e.removed) {
      const src = this._inputHits.get(input);
      if (src) { try { src.cancel(); } catch { /* gone */ } this._inputHits.delete(input); }
      this._selecting.delete(input);
      if (this._activeInput === input) this._activeInput = null;
      if (this._squeeze && this._squeeze.input === input) this._squeeze = null;
    }
    for (const input of e.added) this._addInput(input);
  }

  _addInput(input) {
    if (!this.worldSpace || input.targetRayMode !== 'tracked-pointer' || this._inputHits.has(input)) return;
    this._inputHits.set(input, null);
    this._hitSource(input.targetRaySpace)
      .then((src) => {
        if (this.ended || !this._inputHits.has(input)) { src.cancel(); return; }
        this._inputHits.set(input, src);
        if (!this._activeInput || input.handedness === 'right') this._activeInput = input;
      })
      .catch(() => this._inputHits.delete(input));
  }

  // The light estimate, and with it, where the runtime gives one, a cube map
  // of the room itself, in the format it prefers.
  _requestLightProbe() {
    const s = this.session;
    if (!this._has('light-estimation') || !s.requestLightProbe) return;
    const format = s.preferredReflectionFormat;
    s.requestLightProbe(format ? { reflectionFormat: format } : undefined)
      .then((probe) => {
        if (this.ended) return;
        this._probe = probe;
        this.probeLight = new THREE.LightProbe();
        this.v.scene.add(this.probeLight);
        this._wireReflections(probe, format);
      })
      .catch(() => { /* not granted after all */ });
  }

  // The room's reflections. The runtime owns the cube map's GL texture: it is
  // handed to a three cube texture that three never allocated, and three's
  // environment cache turns it into the scene's prefiltered environment (a
  // new one at each change). Until the first one arrives the studio
  // environment stands in.
  _wireReflections(probe, format) {
    const r = this.v.renderer;
    const binding = typeof XRWebGLBinding !== 'undefined' && r.xr.getBinding ? r.xr.getBinding() : null;
    if (!binding || !binding.getReflectionCubeMap) return;
    const gl = r.getContext();
    if (format === 'srgba8') gl.getExtension('EXT_sRGB');
    else if (format === 'rgba16f') gl.getExtension('OES_texture_half_float');
    const target = new THREE.WebGLCubeRenderTarget(16);
    this._reflection = { binding, target, texture: target.texture, changed: true, wait: 0, live: false };
    probe.addEventListener('reflectionchange', () => { if (this._reflection) this._reflection.changed = true; }, { signal: this._abort.signal });
  }

  // Take the runtime's latest cube map, inside an XR frame. Until the first
  // one exists, ask again every REFLECTION_RETRY_FRAMES frames.
  _frameReflection() {
    const rf = this._reflection;
    if (!rf.changed || --rf.wait > 0) return;
    let cube = null;
    try { cube = rf.binding.getReflectionCubeMap(this._probe); } catch { cube = null; }
    if (!cube) { rf.wait = REFLECTION_RETRY_FRAMES; return; }
    rf.changed = false;
    this.v.renderer.properties.get(rf.texture).__webglTexture = cube;
    rf.texture.needsPMREMUpdate = true;
    if (!rf.live) {
      rf.live = true;
      this.v.scene.environment = rf.texture;
      this.v.scene.environmentIntensity = REFLECTION_INTENSITY;
    }
  }

  // ── Input ──────────────────────────────────────────────────────────────────
  _onSelectStart(e) {
    if (this._inputHits.has(e.inputSource)) this._activeInput = e.inputSource;
    // select fires on release, and a trigger pull or a pinch moves the ray:
    // the machine goes where the reticle was when the press began.
    if (!this.placed) {
      const m = this.reticle.matrix.elements;
      this._aim = this.reticle.visible ? { x: m[12], y: m[13], z: m[14] } : null;
      return;
    }
    if (!this.worldSpace) return;
    if (this._rayHitsPanel(e.frame, e.inputSource) < 0) this._selecting.add(e.inputSource);
  }

  _onSelect(e) {
    if (performance.now() < this._twistQuietUntil || this._twist) return;
    if (!this.placed) { this._placeRequest = e.inputSource; return; }
    if (this._drag && this._drag.moved) return;
    const button = this._rayHitsPanel(e.frame, e.inputSource);
    if (button >= 0) { this._action(['exit', 'replace', 'power'][button]); return; }
    const v = this.v;
    // On a phone a tap on the machine selects it for turning, and any tap
    // while it is selected lets it go. ⏻ POWER switches it on.
    if (!this.worldSpace) {
      if (this.selected) { this._select(false); return; }
      if (this._setRay(e.frame, e.inputSource)) {
        this._hits.length = 0;
        this._ray.intersectObject(v._model, true, this._hits);
        if (this._hits.length) this._select(true);
      }
      return;
    }
    // A trigger or pinch on the machine while it is off powers it on.
    if (v.powerProvider && v.powerProvider()) return;
    if (this._setRay(e.frame, e.inputSource)) {
      this._hits.length = 0;
      this._ray.intersectObject(v._model, true, this._hits);
      if (this._hits.length && v.onDoubleClick) v.onDoubleClick();
    }
  }

  _setRay(frame, input) {
    const pose = frame && this._ref && frame.getPose(input.targetRaySpace, this._ref);
    if (!pose) return false;
    const m = pose.transform.matrix;
    this._ray.ray.origin.set(m[12], m[13], m[14]);
    this._ray.ray.direction.set(-m[8], -m[9], -m[10]).normalize();
    return true;
  }

  // Which panel button (0..2) a ray points at, or -1.
  _rayHitsPanel(frame, input) {
    if (!this.panel || !this.panel.visible || !this._setRay(frame, input)) return -1;
    this._hits.length = 0;
    this._ray.intersectObject(this.panel, false, this._hits);
    const uv = this._hits.length && this._hits[0].uv;
    return uv ? Math.min(2, Math.floor(uv.x * 3)) : -1;
  }

  _onSqueezeStart(e) {
    if (!this.placed || !e.frame) return;
    const pose = e.frame.getPose(e.inputSource.gripSpace || e.inputSource.targetRaySpace, this._ref);
    if (!pose) return;
    this._squeeze = { input: e.inputSource, yaw0: this.yaw, angle0: this._poseYaw(pose) };
  }

  // The heading of a pose about the vertical, by where its -Z points.
  _poseYaw(pose) {
    const o = pose.transform.orientation;
    this._q.set(o.x, o.y, o.z, o.w);
    const f = this._v3b.set(0, 0, -1).applyQuaternion(this._q);
    return Math.atan2(f.x, f.z);
  }

  // ── Per frame ──────────────────────────────────────────────────────────────
  frame(time, frame, powered) {
    if (this.ended || !frame || !this._ref) return;
    this._frameNo++;
    const elapsed = this._lastTime > 0 ? time - this._lastTime : 0;
    this._lastTime = time;

    if (this._anchorRestore && !this.placed && frame.trackedAnchors && frame.trackedAnchors.has(this._anchorRestore)) {
      const pose = frame.getPose(this._anchorRestore.anchorSpace, this._ref);
      if (pose) {
        const st = this._storedAnchor;
        this.anchor = this._anchorRestore;
        this._anchorRestore = null;
        this._anchorOffset = new THREE.Vector3().fromArray(st.offset);
        this._anchorHeading = this._poseYaw(pose);
        const at = this._fromAnchor(pose, this._v3);
        this._placeAt(at.x, at.y, at.z, this._anchorHeading + st.yaw, frame);
      }
    }

    if (!this.placed) this._framePlacing(frame);
    else this._framePlaced(frame);

    if (this._hasMeshes && frame.detectedMeshes && !this.v.renderer.xr.hasDepthSensing()) {
      if (this._frameNo % MESH_SCAN_FRAMES === 0) this._scanMeshes(frame);
      this._poseOccluders(frame);
    }
    if (this._probe) this._frameLight(frame);
    if (this._reflection) this._frameReflection();
    if (this._scan) this._scan.frame(frame, this._ref, time);
    this._frameGlow(powered);
    this._drawPanel(powered);
    const power = this.placed && !powered;
    if (power !== this._powerShown) { this._powerShown = power; this._syncOverlay(); }
    if (this.selected) this._showSelection();

    if (this._shadowCache && this.sun.castShadow && this._shadowCache.update()) this.v.renderer.shadowMap.needsUpdate = true;
    if (this.placed && !this.v._busy && elapsed > 0 && this.guard.frame(elapsed)) this._applyStep(true);
  }

  _framePlacing(frame) {
    let hit = null;
    if (!this.worldSpace) {
      if (this._viewerHit) { const rs = frame.getHitTestResults(this._viewerHit); if (rs.length) hit = rs[0]; }
    } else {
      const src = this._activeInput && this._inputHits.get(this._activeInput);
      if (src) { const rs = frame.getHitTestResults(src); if (rs.length) hit = rs[0]; }
    }
    // A headset's ring falls back to the desk found. A phone places at its ring only.
    if (this.worldSpace && this._hasPlanes && frame.detectedPlanes && this._frameNo % PLANE_SCAN_FRAMES === 1) this._scanPlanes(frame);

    let pose = hit && hit.getPose(this._ref);
    const at = this._probePts[0];
    if (pose) {
      const p = pose.transform.position;
      this._setReticle(p.x, p.y, p.z, frame);
      this._surfaceY = p.y;
    } else if (!this.worldSpace && this._depthSurface(frame, at)) {
      this._setReticle(at[0], at[1], at[2], frame);
      this._surfaceY = at[1];
    } else if (!this.worldSpace && this._centreOnSurface(frame, at)) {
      this._setReticle(at[0], at[1], at[2], frame, true);
    } else if (this._deskPose && this.worldSpace) {
      // No ray on a surface: the desk the room setup knows stands in.
      const d = this._deskPose;
      this._setReticle(d.x, d.y, d.z, frame);
    } else {
      this.reticle.visible = false;
    }
    if (!this.worldSpace) this._surfaceHint();

    const req = this._placeRequest;
    if (!req) return;
    this._placeRequest = false;
    const aim = this._aim;
    this._aim = null;
    // Where the reticle stood at the press, which is where the user aimed:
    // a hit, or the desk the reticle showed.
    if (aim) { this._placeAt(aim.x, aim.y, aim.z, null, frame, null); return; }
    // No reticle at the press: where the ray that released lands now.
    if (this.worldSpace && req !== this._activeInput) {
      const src = this._inputHits.get(req);
      const rs = src ? frame.getHitTestResults(src) : [];
      hit = rs.length ? rs[0] : null;
      pose = hit && hit.getPose(this._ref);
    }
    if (!pose) return;
    const p = pose.transform.position;
    this._placeAt(p.x, p.y, p.z, null, frame, hit);
  }

  // The stand-ins for a phone's hit test that lands nowhere (see
  // DEPTH_PROBE_UV): where the depth image shows a level surface at the
  // screen's centre, into `out`, else false.
  _depthSurface(frame, out) {
    if (this.session.depthUsage !== 'cpu-optimized' || !frame.getDepthInformation) return false;
    const viewer = frame.getViewerPose(this._ref);
    const view = viewer && viewer.views[0];
    if (!view) return false;
    let depth = null;
    try { depth = frame.getDepthInformation(view); } catch { depth = null; }
    if (!depth) return false;
    const pts = this._probePts, p = view.projectionMatrix, m = view.transform.matrix;
    for (let i = 0; i < pts.length; i++) {
      const u = DEPTH_PROBE_UV[i][0], v = DEPTH_PROBE_UV[i][1];
      let d = 0;
      try { d = depth.getDepthInMeters(u, v); } catch { d = 0; }
      if (!(d >= DEPTH_RANGE_M.NEAR && d <= DEPTH_RANGE_M.FAR)) return false;
      const q = depthPoint(p, u, v, d, pts[i]), x = q[0], y = q[1], z = q[2];
      q[0] = m[0] * x + m[4] * y + m[8] * z + m[12];
      q[1] = m[1] * x + m[5] * y + m[9] * z + m[13];
      q[2] = m[2] * x + m[6] * y + m[10] * z + m[14];
    }
    if (!levelSurface(pts[0], pts[1], pts[2])) return false;
    if (out !== pts[0]) out.set(pts[0]);
    return true;
  }

  // Where the screen's centre ray meets the height of the last surface
  // found, into `out`, else false.
  _centreOnSurface(frame, out) {
    if (this._surfaceY === null) return false;
    const viewer = frame.getViewerPose(this._ref);
    if (!viewer) return false;
    const m = viewer.transform.matrix;
    // The viewer looks along its own -Z.
    const dx = -m[8], dy = -m[9], dz = -m[10], len = Math.hypot(dx, dy, dz) || 1;
    const t = rayToHeight(m[13], dy / len, this._surfaceY);
    if (t < 0) return false;
    out[0] = m[12] + dx / len * t;
    out[1] = this._surfaceY;
    out[2] = m[14] + dz / len * t;
    return true;
  }

  // A phone that has shown no ring for a while says why, and goes back to
  // the placing hint once it shows one.
  _surfaceHint() {
    if (this.reticle.visible) this._surfaceFrame = this._frameNo;
    const lost = this._frameNo - this._surfaceFrame > NO_SURFACE_HINT_FRAMES;
    if (lost === this._noSurfaceHint || (this._scan && this._scan.active)) return;
    this._noSurfaceHint = lost;
    this._hint(lost ? NO_SURFACE_HINT : PLACE_HINT_PHONE);
  }

  // Stand the machine at (x, y, z), facing the viewer unless `yaw` is given.
  _placeAt(x, y, z, yaw, frame, hit) {
    const viewer = frame.getViewerPose(this._ref);
    if (yaw == null) {
      const vp = viewer ? viewer.transform.position : { x, z: z + 1 };
      yaw = yawToFace(this._front.x, this._front.y, x, z, vp.x, vp.z);
    }
    this.yaw = yaw;
    this.root.position.set(x, y, z);
    this._applyPose();
    this.root.visible = true;
    this.reticle.visible = false;
    this.placed = true;
    this._noSurfaceHint = false;
    this._hint(this.worldSpace ? null : 'Tap the machine to turn it', true);
    this._syncOverlay();
    // The light comes from above and behind the viewer.
    if (viewer && !this._probe) {
      const vp = viewer.transform.position;
      this._sunDir.set(vp.x - x, 0, vp.z - z);
      if (this._sunDir.lengthSq() < 1e-6) this._sunDir.set(0, 0, 1);
      this._sunDir.normalize().multiplyScalar(0.6).add(UP).normalize();
    }
    this._aimSun();
    if (!this.anchor) this._createAnchor(x, y, z, frame, hit);
  }

  _applyPose() {
    this.root.quaternion.setFromAxisAngle(UP, this.yaw);
    this.root.updateMatrixWorld(true);
  }

  _aimSun() {
    this.sun.position.copy(this.root.position).addScaledVector(this._sunDir, 1.5);
    this.sun.updateMatrixWorld();
  }

  // An anchor at the placed spot itself, else one from the hit; either way
  // the machine keeps its own spot (see _anchorOffset).
  _createAnchor(x, y, z, frame, hit) {
    if (!this._has('anchors')) return;
    let made = null;
    try {
      if (frame.createAnchor && typeof XRRigidTransform !== 'undefined') made = frame.createAnchor(new XRRigidTransform({ x, y, z }), this._ref);
      else if (hit && hit.createAnchor) made = hit.createAnchor();
    } catch { made = null; }
    if (!made) return;
    made.then((anchor) => {
      if (this.ended || !this.placed || this.anchor) { try { anchor.delete(); } catch { /* gone */ } return; }
      this.anchor = anchor;
      this._anchorOffset = null;   // measured on its first tracked frame
    }).catch(() => { /* placed without an anchor: it still stands, just untracked */ });
  }

  // The placed spot from an anchor pose and the kept offset, into `out`.
  _fromAnchor(pose, out) {
    const o = pose.transform.orientation, p = pose.transform.position;
    this._q.set(o.x, o.y, o.z, o.w);
    return out.copy(this._anchorOffset).applyQuaternion(this._q).add(this._v3b.set(p.x, p.y, p.z));
  }

  // Quest keeps an anchor across sessions; its handle goes to storage, with the
  // machine's offset and turn relative to the anchor. A session's reference
  // space is set afresh each time, so nothing absolute is worth keeping.
  _persistAnchor() {
    const a = this.anchor;
    if (!a || !a.requestPersistentHandle) return;
    const old = readStoredAnchor(localStorage);
    a.requestPersistentHandle().then((uuid) => {
      if (old && old.uuid !== uuid && this.session.deletePersistentAnchor) this.session.deletePersistentAnchor(old.uuid).catch(() => {});
      this._anchorUuid = uuid;
      this._persistYaw();
    }).catch(() => { /* not persistable here */ });
  }

  _persistYaw() {
    if (this._anchorUuid && this._anchorOffset) {
      writeStoredAnchor(localStorage, this._anchorUuid, this.yaw - this._anchorHeading, this._anchorOffset.toArray());
    }
  }

  _restoreAnchor() {
    const stored = readStoredAnchor(localStorage);
    if (!stored || !this.session.restorePersistentAnchor || !this._has('anchors')) return;
    this.session.restorePersistentAnchor(stored.uuid).then((anchor) => {
      if (this.ended || this.placed) return;
      this._anchorRestore = anchor;
      this._storedAnchor = stored;
      this._anchorUuid = stored.uuid;
    }).catch(() => clearStoredAnchor(localStorage));
  }

  _framePlaced(frame) {
    if (this.anchor && frame.trackedAnchors && frame.trackedAnchors.has(this.anchor)) {
      const pose = frame.getPose(this.anchor.anchorSpace, this._ref);
      if (pose) {
        this._anchorHeading = this._poseYaw(pose);
        if (!this._anchorOffset) {
          // First tracked frame: the placed spot in the anchor's own frame.
          const o = pose.transform.orientation, p = pose.transform.position;
          this._q.set(o.x, o.y, o.z, o.w).invert();
          this._anchorOffset = this.root.position.clone().sub(this._v3b.set(p.x, p.y, p.z)).applyQuaternion(this._q);
          this._persistAnchor();
        } else if (this._fromAnchor(pose, this._v3).distanceTo(this.root.position) > ANCHOR_MOVE_M) {
          this.root.position.copy(this._v3);
          this.root.updateMatrixWorld(true);
          this._aimSun();
        }
      }
    }
    if (this._squeeze) {
      const s = this._squeeze;
      const pose = frame.getPose(s.input.gripSpace || s.input.targetRaySpace, this._ref);
      if (pose) {
        this.yaw = s.yaw0 + (this._poseYaw(pose) - s.angle0);
        this._applyPose();
      }
    }
    if (this.worldSpace) this._frameJoystick();
  }

  // A headset's thumbstick and trigger (or a pinch) are joystick port 2.
  _frameJoystick() {
    const sink = this.v.xrJoystick;
    if (!sink) return;
    let bx = 0, by = 0, best = 0;
    const inputs = this.session.inputSources;
    for (let i = 0; i < inputs.length; i++) {   // indexed: no iterator per frame
      const gp = inputs[i].gamepad;
      if (!gp || gp.axes.length < 4) continue;
      const x = gp.axes[2], y = gp.axes[3], m = x * x + y * y;
      if (m > best) { best = m; bx = x; by = y; }
    }
    const d = resolveTouchStickInto(bx, by, 1, this._stick, 0.3);
    sink(true, d.up, d.down, d.left, d.right, this._selecting.size > 0);
  }

  _scanPlanes(frame) {
    const viewer = frame.getViewerPose(this._ref);
    if (!viewer) return;
    const list = [];
    for (const plane of frame.detectedPlanes) {
      const pose = frame.getPose(plane.planeSpace, this._ref);
      if (!pose) continue;
      const p = pose.transform.position;
      list.push({ orientation: plane.orientation, label: plane.semanticLabel, y: p.y, area: polygonArea(plane.polygon), x: p.x, z: p.z, plane, matrix: pose.transform.matrix });
    }
    const best = choosePlane(list, viewer.transform.position.y);
    const had = !!this._deskPose;
    // The desk's outline in the reference space (its polygon is in the
    // plane's own space, y = 0 there), and the spot nearest the viewer.
    let spot = best;
    if (best) {
      const m = best.matrix, outline = [];
      for (const q of best.plane.polygon) outline.push({ x: m[0] * q.x + m[8] * q.z + m[12], z: m[2] * q.x + m[10] * q.z + m[14] });
      const v = viewer.transform.position;
      spot = deskSpot(outline, best, v, this._deskInset());
    }
    this._deskPose = best ? { x: spot.x, y: best.y, z: spot.z } : null;
    if (!had && this._deskPose) this._hint('Pull the trigger or pinch to place it on your desk');
  }

  // How far in from a desk's edge the machine's middle stands, in metres:
  // half its depth front to back (it faces the viewer), and a little more.
  _deskInset() {
    const f = this._foot, s = this.scale;
    const depth = Math.abs(this._front.y) >= Math.abs(this._front.x) ? f.max.z - f.min.z : f.max.x - f.min.x;
    return depth / 2 * s + DESK_EDGE_M;
  }

  // Detected room meshes hide what is behind them: depth written, colour not.
  _scanMeshes(frame) {
    const seen = frame.detectedMeshes;
    for (const [xrMesh, o] of this._occluders) {
      if (!seen.has(xrMesh)) { this.v.scene.remove(o.mesh); o.mesh.geometry.dispose(); this._occluders.delete(xrMesh); }
    }
    let listed = this._occluderList.length !== this._occluders.size;
    for (const xrMesh of seen) {
      const known = this._occluders.get(xrMesh);
      if (known && known.changed === xrMesh.lastChangedTime) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(xrMesh.vertices), 3));
      geo.setIndex(new THREE.BufferAttribute(new Uint32Array(xrMesh.indices), 1));
      if (known) { known.mesh.geometry.dispose(); known.mesh.geometry = geo; known.changed = xrMesh.lastChangedTime; continue; }
      this._occluderMat ??= new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 });
      const mesh = new THREE.Mesh(geo, this._occluderMat);
      mesh.matrixAutoUpdate = false;
      mesh.renderOrder = -1;
      this.v.scene.add(mesh);
      this._occluders.set(xrMesh, { xrMesh, mesh, changed: xrMesh.lastChangedTime });
      listed = true;
    }
    if (listed) this._occluderList = [...this._occluders.values()];
  }

  _poseOccluders(frame) {
    const list = this._occluderList;
    for (let i = 0; i < list.length; i++) {   // indexed: no iterator per frame
      const o = list[i], pose = frame.getPose(o.xrMesh.meshSpace, this._ref);
      if (pose) { o.mesh.matrix.fromArray(pose.transform.matrix); o.mesh.matrixWorldNeedsUpdate = true; }
      o.mesh.visible = !!pose;
    }
  }

  // Android's light estimate: the main light's direction and colour, and the
  // room's ambient light as spherical harmonics.
  _frameLight(frame) {
    const est = frame.getLightEstimate && frame.getLightEstimate(this._probe);
    if (!est) return;
    const d = est.primaryLightDirection, i = est.primaryLightIntensity;
    const peak = Math.max(i.x, i.y, i.z);
    if (peak > 0) {
      this.sun.color.setRGB(i.x / peak, i.y / peak, i.z / peak);
      this.sun.intensity = Math.min(ESTIMATE_KEY_MAX, Math.max(ESTIMATE_KEY_MIN, peak));
    }
    const dir = this._sunEst;
    if (sunFromEstimate(d.x, d.y, d.z, dir) && this._v3b.fromArray(dir).dot(this._sunDir) < LIGHT_TURN_COS) {
      this._sunDir.copy(this._v3b);
      this._aimSun();
    }
    if (this.probeLight && est.sphericalHarmonicsCoefficients) {
      this.probeLight.sh.fromArray(est.sphericalHarmonicsCoefficients);
      this.hemi.intensity = ESTIMATE_FILL;
    }
  }

  _frameGlow(powered) {
    const pool = this.glow;
    if (!pool || !pool.visible) return;
    const s = this.v._screenLight, active = powered && s.active;
    const peak = active ? Math.max(s.r, s.g, s.b) : 0;
    if (peak > 1e-6) this._glowTarget.setRGB(0.1 + 0.9 * s.r / peak, 0.1 + 0.9 * s.g / peak, 0.1 + 0.9 * s.b / peak);
    const want = active ? Math.sqrt(s.luminance) * 0.55 : 0;
    this._glowColor.lerp(this._glowTarget, 0.12);
    pool.material.color.copy(this._glowColor);
    pool.material.opacity += (want - pool.material.opacity) * 0.12;
  }

  // ── Quality ────────────────────────────────────────────────────────────────
  // The step's shadow map and glow apply now; its resolution at the next
  // ENTER AR, since a WebXR layer keeps its size for the session.
  _applyStep(stepped) {
    const step = this.steps[this.guard.level];
    const shadows = !!step.shadows;
    if (this.sun.castShadow !== shadows) {
      // Shadow maps on or off recompiles every lit material: hold the machine
      // across it so the SID ring does not run dry.
      if (stepped) { this.v._enterBusy(); this.v._sceneReadyFrames = 0; }
      this.sun.castShadow = shadows;
      this.shadowPlane.visible = shadows;
      this.v.renderer.shadowMap.needsUpdate = true;
    }
    // The contact patches stay under a cast shadow too, lighter there.
    this._blobMat.opacity = shadows ? BLOB_UNDER_SHADOW : BLOB_ALONE;
    if (this.glow) this.glow.visible = !!step.glow;
  }

  // ↺ RE-PLACE: back to the reticle without leaving AR.
  replace() {
    if (this.selected) this._select(false);
    this.placed = false;
    this._surfaceFrame = this._frameNo;
    this._noSurfaceHint = false;
    this.root.visible = false;
    this._squeeze = null;
    this._selecting.clear();
    if (this.v.xrJoystick) this.v.xrJoystick(false, false, false, false, false, false);
    if (this.anchor) { try { this.anchor.delete(); } catch { /* gone */ } this.anchor = null; }
    this._anchorRestore = null;
    this._anchorOffset = null;
    this._aim = null;
    if (this._anchorUuid && this.session.deletePersistentAnchor) this.session.deletePersistentAnchor(this._anchorUuid).catch(() => {});
    this._anchorUuid = null;
    clearStoredAnchor(localStorage);
    this._syncOverlay();
    this._hint(this.worldSpace ? PLACE_HINT_HEADSET : PLACE_HINT_PHONE);
  }

  // ── End: the viewer as it was ──────────────────────────────────────────────
  // Idempotent: the viewer calls it from sessionend, and from close() when the
  // viewer closes before the session has finished ending.
  end() {
    if (this.ended) return;
    this.ended = true;
    this._abort.abort();
    const v = this.v, scene = v.scene, r = v.renderer;
    if (this._viewerHit) { try { this._viewerHit.cancel(); } catch { /* gone */ } }
    for (const src of this._inputHits.values()) if (src) { try { src.cancel(); } catch { /* gone */ } }
    this._inputHits.clear();
    if (v.xrJoystick) v.xrJoystick(false, false, false, false, false, false);

    if (this.overlay) {
      if (v.softKeyboard && document.activeElement === v.softKeyboard) v.softKeyboard.blur();
      restoreTouchControls(v.touchControls, this._touchHome);
      if (v.softKeyboard) restoreTouchControls(v.softKeyboard, this._kbdHome);
      restoreTouchControls(this._credit, this._creditHome);
      this.overlay.hidden = true;
    }

    if (!scene) return;   // the viewer has already been torn down
    // The model back at the scene root, then everything AR made is freed.
    scene.add(v._model);
    scene.remove(this.root, this.reticle, this.sun, this.hemi);
    if (this.probeLight) scene.remove(this.probeLight);
    // The runtime's GL texture is not three's to delete: three never allocated
    // the texture, so disposing it only drops the prefiltered copy.
    if (this._reflection) { this._reflection.texture.dispose(); this._reflection = null; }
    if (this._scan) { this._scan.dispose(); this._scan = null; }
    this.sun.shadow.dispose();
    const free = (o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material && o.material !== this._blobMat) o.material.dispose();
    };
    this.root.traverse(free);
    this.reticle.traverse(free);
    this._blobGeo.dispose(); this._blobMat.dispose(); this._blobTex.dispose();
    if (this._glowTex) this._glowTex.dispose();
    if (this._panelTex) this._panelTex.dispose();
    for (const o of this._occluders.values()) { scene.remove(o.mesh); o.mesh.geometry.dispose(); }
    this._occluders.clear();
    this._occluderList = [];
    if (this._occluderMat) this._occluderMat.dispose();

    const s = this._saved;
    scene.background = s.background;
    scene.fog = s.fog;
    scene.environment = s.environment;
    scene.environmentIntensity = s.envInt;
    r.toneMapping = s.tone;
    r.toneMappingExposure = s.exposure;
    if (v._sceneGroup) scene.add(v._sceneGroup);
    v.camera.near = s.near; v.camera.far = s.far; v.camera.updateProjectionMatrix();
    r.shadowMap.autoUpdate = s.autoUpdate;
    r.shadowMap.needsUpdate = true;
    // A scene with cached shadows sees its casters afresh.
    if (v._shadowCache) v._shadowCache.rebuild();
  }

  get level() { return this.guard.level; }
}
