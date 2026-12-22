// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen
// ── virtual-breadbin.js — fullscreen 3D "Virtual Breadbin" model viewer ─────────────────
// The Virtual Breadbin button in Controls opens a fullscreen Three.js scene
// with the live C64 in Bedroom 1984 or the last scene selected.
// Drag to rotate, scroll / two-finger pinch to zoom, Esc or the
// ✕ (top-right) to close.
//
// Self-contained like pausedemo.js: main.js opens and closes it, and draws it
// from the page's tick (renderFrame). The WebGL context is built on the first
// open and kept. The model and the scene load on each open and are freed on
// each close, and the view draws only while open, so it costs nothing closed.
//
// Scenes provide their own lighting and backdrops around the same C64 model.

import * as THREE from 'three';
import { pushEscapeLayer, popEscapeLayer } from '../ui/escape-stack.js';
import { levelDrive } from './virtual-model.js';
import { viewerControls } from './virtual-controls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { VolumePass } from './virtual-volume-pass.js';
import { GUIDE_VIEW, screenApproach, bezierAt } from './virtual-camera-path.js';
import { attachKeycapPresses } from './keycap-press.js';   // [removable prototype]
import { hostTouchControls, restoreTouchControls } from '../ui/touch-joystick.js';
import { bgTexture, wantsLargeModels, disposeRenderTargets } from './virtual-scene-common.js';
import { FocusPass, GradeShader, LeanComposer } from './virtual-grade.js';
import { viewPixelRatio, qualitySteps, QualityGuard } from './virtual-quality.js';
import { isSoftwareGl } from '../webgl-presenter.js';
import { switchOn } from '../switches.js';
import { sampleScreenLight } from './virtual-screen-light.js';
import { ShadowCache, ShadowThrottle } from './virtual-shadow-cache.js';
import { scene as sceneSynthwave } from './virtual-scene-synthwave.js';
import { scene as sceneStarry } from './virtual-scene-starry.js';
import { scene as sceneIkplus } from './virtual-scene-ikplus.js';
import { scene as sceneWizball } from './virtual-scene-wizball.js';
import { scene as sceneMansion } from './virtual-scene-mansion.js';
import { scene as sceneBedroom } from './virtual-scene-bedroom.js';
import { scene as sceneSpotlightReal } from './virtual-scene-spotlight-real.js';
import { sceneIndexFromStored } from './virtual-scene-pref.js';
import { roomScene, scanRoomInfo, ROOM_SCENE_NAME } from './virtual-scene-room.js';
import { splatPlyLayout, isSplatPly, cropSplatPly, zipStoredFile } from './virtual-room-rules.js';
import { realScaleFactor, xrQualitySteps, arSessionInit } from './virtual-ar-rules.js';

// Is this a device that should skip the expensive pass? Coarse pointer catches
// phones and tablets; the core/memory floors catch the low-end laptops that
// report a fine pointer and still render in software.
function _lowPowerDevice() {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return false;
  if (window.matchMedia?.('(pointer: coarse)').matches) return true;
  return (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4;
}

// The 3D model ships in two resolutions: a heavy 4K-texture build (~100 MB) for
// large screens and a lighter build (~19 MB) for phones, chosen each time the
// model loads. Vite serves public/ at the site
// root, and every 3D asset lives in public/models/; BASE_URL keeps the path
// correct under a non-root deploy base (guarded so a non-Vite context never throws).
const MODEL_BASE = ((typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL) || '/') + 'models/';
// Options ▸ Display ▸ 3D MODEL picks the size (virtual-scene-common.js), and
// Bedroom 1984 follows the same choice.
function resolveModelUrl() {
  return MODEL_BASE + (wantsLargeModels() ? 'commodore_64_4k.glb' : 'commodore_64.glb');
}

// Persisted camera view (position + orbit target) so the scene reopens where
// the user left it.
const CAM_KEY = 'c64emu.modelViewerCamera';
// Persisted scene (lighting/backdrop mood), by name; see SCENES below and
// virtual-scene-pref.js, which also reads the positions earlier versions stored.
const SCENE_KEY = 'c64emu.modelViewerScene';
// Persisted fog switch (smoke in the beam, on unless turned off).
const FOG_KEY = 'c64emu.modelViewerFog';
const FRIDAY_NIGHT = { name: 'Friday Night', percent: 70 };
const RENTAL_COPY = { name: 'Rental Copy', percent: 40 };
function nextTape(tape) {
  if (!tape) return FRIDAY_NIGHT;
  return tape === FRIDAY_NIGHT ? RENTAL_COPY : null;
}
// Persisted idle-spin (auto-rotate) on/off, so the viewer reopens rotating or
// standstill exactly as the user last left it.
const ROTATE_KEY = 'c64emu.modelViewerAutoRotate';
// How often a scene's shader programs are checked while they compile.
const PROGRAM_POLL_MS = 10;
// Persisted Studio mode (Cmd/Ctrl+Shift+X), so the viewer reopens as bare or as
// furnished as it was left — someone shooting a sequence of scenes should not
// have to strip the chrome again on every open.
const STUDIO_KEY = 'c64emu.modelViewerStudio';

// ── Scenes ───────────────────────────────────────────────────────────────────
// Each scene keeps the SAME model + camera; only the lighting, surroundings and
// backdrop differ. build(group, ctx) adds this scene's lights/props to `group`
// (removed wholesale on switch); optional animate(group, t) runs each frame;
// `css` is the overlay backdrop class; `envInt` scales the RoomEnvironment IBL;
// optional `fog` = {color, near, far} (near/far ×sphere.radius). ctx = {sphere,
// box, screen, model, renderer, …}. Your Room joins the list once a scanned room
// is dropped on the viewer (_onRoomDrop), for as long as the page is open.
const SCENES = [sceneBedroom, sceneSynthwave, sceneStarry, sceneSpotlightReal, sceneIkplus, sceneMansion, sceneWizball];

// Each switch owns its preference. A new scene replaces the effect target.
function sceneSwitch(viewer, name, apply) {
  const button = viewer.overlay.querySelector('.model-viewer-' + name.toLowerCase());
  const key = 'c64emu.modelViewer' + name;
  let on = true;
  try { on = localStorage.getItem(key) !== '0'; } catch {}
  function sync(state) {
    const available = apply(state, on);
    if (!button) return;
    button.hidden = !available;
    button.setAttribute('aria-pressed', String(on));
    button.title = (on ? 'Hide ' : 'Show ') + name.toLowerCase();
  }
  button?.addEventListener('click', () => {
    on = !on;
    try { localStorage.setItem(key, on ? '1' : '0'); } catch {}
    sync(viewer._sceneGroup?.userData || {});
  });
  return sync;
}

export class ModelViewer {
  constructor(overlayEl, library) {
    this.overlay = overlayEl;
    this.stage = overlayEl.querySelector('.model-viewer-stage') || overlayEl;
    this.loadingEl = overlayEl.querySelector('.model-viewer-loading');

    this.running = false;
    this.supported = false;   // set true once GL init succeeds
    this._glReady = false;
    this._modelLoaded = false;
    this._loading = false;

    // Live-screen wiring: a provider (set by main.js) returns the emulator's
    // current framebuffer, which we upload onto the monitor's CRT material.
    this.screenProvider = null;
    this._screenTex = null;
    this._screenDataRef = null;
    this._screenSerial = -1;   // the provider's serial of the frame last uploaded
    this._screenLight = { r: 0, g: 0, b: 0, luminance: 0, active: false };
    this._screenLightSampleAt = -Infinity;
    this._keycap = null;   // [removable prototype] RETURN keycap press animation
    this._leds = [];       // [{mat, source:'power'|'drive', on}] — LED emissive groups baked onto the model meshes
    // Fired on a double-click inside the 3D scene (main.js uses it to power the
    // C64 on when it's off, so the modelled TV lights up).
    this.onDoubleClick = null;
    // State providers (set by main.js), polled each frame to light the modelled
    // LEDs: powerProvider → true while the machine runs (C64 + drive power LEDs);
    // driveActiveProvider → true while the 1541 read/activity LED is lit.
    this.powerProvider = null;
    this.driveActiveProvider = null;
    // The touch joystick normally lives beside the 2D monitor. While this
    // overlay owns browser fullscreen it must be a descendant of the overlay or
    // the fullscreen API will neither display it nor route pointer events to it.
    this.touchControls = null;
    this._touchControlsHome = null;

    // Busy hooks (set by main.js): onBusyStart pauses + mutes the emulator, like
    // the PAUSE button; onBusyEnd resumes it. We hold the machine paused only
    // across the heavy open (GL init + model load + scene build + shader compile)
    // and close (exit-fullscreen + resize) transitions, so those main-thread
    // stalls can't starve the SID worklet's ring and make the audio jerk.
    this.onBusyStart = null;
    this.onBusyEnd = null;
    this._busy = false;
    this._busyExitTimer = null;   // close-side resume timer (see _scheduleBusyExit)
    this._framesSinceOpen = 0;
    this._lastResizeFrame = 0;
    this._sceneReadyFrames = 0;   // frames the current scene has rendered since it was built (counted only after the model loads); gates the busy resume

    this._model = null;           // loaded GLB scene (disposed on close, reloaded on open)

    // Scene (lighting/backdrop mood) state.
    this._sceneGroup = null;      // THREE.Group holding the active scene's lights/props
    this._sceneAnimate = null;    // optional per-frame animator for the active scene
    this._sceneBasic = false;     // scenes flagged basic bypass the composer (plain render)
    this._shadowCache = this._shadowThrottle = null;
    this._modelSphere = null;     // model bounds, for scene grids/floors/spotlight
    this._modelBox = null;
    // Post-processing (bloom + grade + SMAA). Null → fall back to plain render.
    this._composer = null;
    this._bloomPass = null;
    this._gradePass = null;
    // Contact shadows and depth of field, built only off low-power devices and
    // enabled only for scenes that ask (`ao`, `dof`). Null when not built.
    this._aoPass = null;
    this._dofPass = null;
    this._volPass = null;      // smoke in a scene's spotlight beam (`volume`)
    this._sceneVolume = false;
    this._depthHidden = new Array(8).fill(null);   // scratch for _hideFromDepth: filled by index, never resized
    this._sceneIndex = (() => {
      try { return sceneIndexFromStored(localStorage.getItem(SCENE_KEY), SCENES.map((d) => d.name)); }
      catch { return 0; }
    })();
    this._fogWanted = (() => {
      try { return localStorage.getItem(FOG_KEY) !== '0'; } catch { return true; }
    })();
    // Studio mode (Cmd/Ctrl+Shift+X): remembered like the scene above.
    this._studioWanted = (() => {
      try { return localStorage.getItem(STUDIO_KEY) === '1'; } catch { return false; }
    })();
    this._sceneBtn = overlayEl.querySelector('.model-viewer-scene');
    if (this._sceneBtn) this._sceneBtn.addEventListener('click', () => this.nextScene());
    // A scanned room: its trained splats (.ply) and the scan it came from
    // (.zip, or its transforms.json), dropped or picked with the room button
    // (a drop cannot reach the viewer in fullscreen), together or one after
    // the other. Only while room scanning is switched on (roomScan).
    this._roomDrop = { ply: null, scan: null };
    const rooms = switchOn('roomScan');
    const roomBtn = overlayEl.querySelector('.model-viewer-room');
    const roomInput = overlayEl.querySelector('#model-viewer-room-input');
    if (roomBtn) roomBtn.hidden = !rooms;
    // A browser leaves fullscreen to show its file picker: while the picker is
    // up that is not a close, and fullscreen is asked for again once it is
    // done (a browser may refuse that, and the viewer then stays open in the
    // page).
    this._roomPicking = false;
    if (rooms && roomBtn && roomInput) {
      const picked = () => {
        if (!this._roomPicking) return;
        this._roomPicking = false;
        if (this.isOpen() && !document.fullscreenElement && this.overlay.requestFullscreen) this.overlay.requestFullscreen().catch(() => {});
      };
      roomBtn.addEventListener('click', () => { this._roomPicking = !!document.fullscreenElement; roomInput.click(); });
      roomInput.addEventListener('cancel', picked);
      roomInput.addEventListener('change', () => {
        const files = [...roomInput.files];
        roomInput.value = '';   // the same file again still fires change
        picked();
        this._onRoomDrop(files);
      });
    }
    overlayEl.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
    overlayEl.addEventListener('drop', (e) => { e.preventDefault(); if (rooms) this._onRoomDrop([...e.dataTransfer.files]); });

    this._camTween = null;
    this._nextView = 0;
    this._homeDistance = 0;
    this._fullscreenBtn = overlayEl.querySelector('.model-viewer-fullscreen');
    if (this._fullscreenBtn) this._fullscreenBtn.addEventListener('click', () => this.zoomToScreen());

    // Fog switch (under the framer): smoke in the beam on or off, shown only
    // for a scene with smoke on a device that runs the smoke pass.
    this._fogBtn = overlayEl.querySelector('.model-viewer-fog');
    if (this._fogBtn) this._fogBtn.addEventListener('click', () => this.setFog(!this._fogWanted));
    this._effects = [
      sceneSwitch(this, 'Fighters', (state, on) => {
        state.kumite?.show(on);
        return !!state.kumite;
      }),
      sceneSwitch(this, 'Frost', (state, on) => {
        const frost = state.starry?.frost;
        if (frost) frost.visible = on;
        return !!frost;
      }),
    ];
    this._viewerControls = viewerControls(this, library);

    this._vhsBtn = overlayEl.querySelector('.model-viewer-vhs');
    this._tape = null;
    this._vhsBtn?.addEventListener('click', () => {
      this._tape = nextTape(this._tape);
      this._syncVhs();
    });

    // Optional VR (WebXR): the button reveals itself only if the browser reports
    // an immersive-VR device (a real headset or the WebXR emulator extension).
    this._vrBtn = overlayEl.querySelector('.model-viewer-vr');
    this._xrSession = null;
    this._xrPending = false;   // true while a requestSession() is in flight (blocks double-entry)
    this._rig = null;
    this._initVrButton();

    // Optional AR (WebXR immersive-ar): the same machine on the user's real
    // desk at real size. The button reveals itself only where the browser
    // offers an AR session (Quest, Android). The AR code (virtual-ar.js) loads on
    // the press, alongside the session request. _arStarting carries the loaded
    // module from the request to sessionstart; _ar is the running ArMode.
    this._arBtn = overlayEl.querySelector('.model-viewer-ar');
    this._arOverlay = document.getElementById('ar-overlay');
    this._ar = null;
    this._arStarting = null;
    this._computerWidth = 0;   // the C64 case's width in model units, for real scale (see _loadModel)
    // AR quality steps (virtual-ar-rules.js): a phone starts lighter. The level
    // reached is kept while the page lives, like the desktop guard's.
    this._arPhone = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
    this._arSteps = xrQualitySteps(this._arPhone);
    this._arLevel = 0;
    this._initArButton();
    // Hooks (set by main.js): xrJoystick(active, up, down, left, right, fire)
    // feeds a headset's controllers to joystick port 2; softKeyboard is the
    // page's hidden text input that raises a phone's keyboard, and
    // onSoftKeyboard raises it.
    this.xrJoystick = null;
    this.softKeyboard = null;
    this.onSoftKeyboard = null;

    this._loop = this._loop.bind(this);
    this._onResize = this._onResize.bind(this);
    this._frameDriver = null;   // { start, stop } from main.js, see setFrameDriver
    this._lastFrameAt = 0;      // the previous frame's time, 0 before the first

    // How much the view draws (virtual-quality.js): where this kind of device
    // starts, and the steps down the guard takes when frames come too slowly.
    // The level reached is kept while the page lives, across opens and scenes.
    this._guard = new QualityGuard(qualitySteps(_lowPowerDevice()));
    this._guardOn = false;      // set once the renderer is up, see _ensureRenderer

    // Exiting native fullscreen (Esc / F11 / browser UI) closes the viewer, so
    // the CSS overlay never lingers once fullscreen is gone.
    document.addEventListener('fullscreenchange', () => {
      // We intentionally leave fullscreen when entering VR or AR (see _toggleVr);
      // don't let that count as a close. Nor any change while a session is
      // being requested or presents: _onXrEnd's own request for fullscreen
      // can settle after the next session was asked for.
      if (this._suppressFsClose) { this._suppressFsClose = false; return; }
      if (this._roomPicking) return;
      if (this._xrPending || (this.renderer && this.renderer.xr.isPresenting)) return;
      if (this.isOpen() && !document.fullscreenElement) this.close();
    });
  }

  // main.js calls this with a function returning { data, width, height, serial }
  // for the live emulator framebuffer (or null when the machine isn't up yet).
  // Called every rendered frame while the viewer is open. `serial` changes when
  // the buffer holds a new picture; without one every call counts as new.
  setScreenProvider(fn) { this.screenProvider = fn; }

  // main.js draws the view from the page's own tick, after the emulator's
  // frame: `start` makes sure that tick runs while the view is open, `stop`
  // lets it go. Without a driver three's animation loop draws the view.
  // `tick(now)` runs the machine's due frames: while a headset session
  // presents, the page's own animation frames may slow or stop, so the XR frame
  // callback drives the machine through it (see drivesMachine).
  setFrameDriver(start, stop, tick = null) { this._frameDriver = { start, stop, tick }; }

  // True while the XR session's frames drive the machine: the page's tick
  // then leaves it alone, so it never runs from two loops at once.
  drivesMachine() {
    return this.running && !!(this._frameDriver && this._frameDriver.tick) && !!(this.renderer && this.renderer.xr.isPresenting);
  }

  // main.js supplies the AR hooks, see the constructor.
  setXrJoystick(fn) { this.xrJoystick = fn; }
  setSoftKeyboard(element, raise) { this.softKeyboard = element || null; this.onSoftKeyboard = raise || null; }

  // One frame of the view, from the page's tick. Headset frames come from the
  // XR session instead, see _startLoop.
  renderFrame(time) {
    if (!this.running || this.renderer.xr.isPresenting) return;
    this._loop(time);
  }

  // True while the overlay hides the page behind it. In VR the overlay steps
  // aside and the page shows again. In AR nobody sees the page (a phone shows
  // the camera and the DOM overlay, a headset its own view), so it stays
  // covered and the machine's picture is not drawn there.
  coversPage() {
    return this.isOpen() && (!(this.renderer && this.renderer.xr.isPresenting) || !!this._ar);
  }

  // Start and stop drawing. With a frame driver the page's tick calls
  // renderFrame, and three is given only the XR callback, which a headset
  // session calls per frame. Without one three's loop does both.
  _startLoop() {
    if (this.running) return;
    this.running = true;
    this._lastFrameAt = 0;
    if (this._frameDriver) {
      this.renderer.xr.setAnimationLoop(this._loop);
      this._frameDriver.start();
    } else {
      this.renderer.setAnimationLoop(this._loop);
    }
  }
  _stopLoop() {
    const was = this.running;
    this.running = false;
    if (this.renderer) this.renderer.setAnimationLoop(null);   // clears the XR callback too
    if (was && this._frameDriver) this._frameDriver.stop();
  }

  // main.js supplies the double-click action (power-on-if-off).
  setOnDoubleClick(fn) { this.onDoubleClick = fn; }

  // main.js supplies a function returning true while the machine is powered on;
  // polled each frame to light the modelled red power LED.
  setPowerProvider(fn) { this.powerProvider = fn; }

  // main.js supplies a function returning true while the 1541 read/activity LED
  // is lit (the device-8 drive indicator); polled each frame for the drive's red LED.
  setDriveActiveProvider(fn) { this.driveActiveProvider = fn; }

  // main.js supplies the existing touch-control element, whose input listeners
  // and state remain intact when it is temporarily hosted by this overlay.
  setTouchControls(element) { this.touchControls = element; }

  // main.js supplies pause/resume actions run around the open/close transitions.
  setBusyHooks(onStart, onEnd) { this.onBusyStart = onStart; this.onBusyEnd = onEnd; }
  // Fired when the overlay goes up / comes down, so the page behind it can drop
  // work nobody can see. Distinct from the busy hooks, which only span the two
  // transitions.
  setVisibilityHooks(onShow, onHide) { this.onShow = onShow; this.onHide = onHide; }

  // ── VR (WebXR) ─────────────────────────────────────────────────────────────
  // Minimal, experimental immersive-VR: renders the scene in stereo with head
  // tracking. The button appears only when the browser reports a headset (a real
  // one, or the WebXR emulator extension) — so it stays invisible on desktop-
  // without-VR and on every phone/tablet. Post-processing (bloom/grade) is
  // skipped in VR (EffectComposer isn't XR-compatible), so the neon look is
  // flatter in the headset than on the 2D view.
  _initVrButton() {
    if (!this._vrBtn) return;
    if (typeof navigator === 'undefined' || !navigator.xr || !navigator.xr.isSessionSupported) return;
    navigator.xr.isSessionSupported('immersive-vr').then((ok) => {
      if (!ok) return;
      this._vrBtn.disabled = !this._modelLoaded;   // enabled once the model is framed (see _loadModel)
      this._vrBtn.hidden = false;
      this._vrBtn.addEventListener('click', () => this._toggleVr());
    }).catch(() => { /* feature-detect failed → button stays hidden */ });
  }

  _toggleVr() {
    if (!this.renderer || !navigator.xr) return;
    if (this.renderer.xr.isPresenting) { if (this._xrSession) this._xrSession.end(); return; }
    if (this._xrPending) return;   // a session request is already in flight — ignore a rapid re-click
    // Don't enter VR before the model is loaded + framed: the rig is seeded from
    // the current camera, so entering at the placeholder view would put VR at a
    // different viewport than the 3D scene (breaking the 1:1 invariant). The
    // button is kept disabled until then, but guard here too.
    if (!this._modelLoaded) return;
    // Leave DOM element-fullscreen for VR: in fullscreen the browser doesn't route
    // pointer events to elements OUTSIDE the fullscreen element, so the emulator's
    // injected page controls are visible but non-interactive. Exiting restores
    // them — and it's harmless on a real headset (the device shows the XR render
    // regardless of page fullscreen). Suppress the fullscreenchange auto-close.
    if (document.fullscreenElement && document.exitFullscreen) {
      this._suppressFsClose = true;
      document.exitFullscreen().catch(() => { this._suppressFsClose = false; });
    }
    // Latch a pending flag + disable the button so a rapid double-click can't fire
    // a second requestSession() before this one resolves.
    this._xrPending = true;
    if (this._vrBtn) this._vrBtn.disabled = true;
    navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] })
      .then((session) => {
        // The viewer may have been closed while the headset handshake was in
        // flight (teardown nulled this.camera/scene). Don't present onto a torn-
        // down viewer — end the session so it doesn't dangle.
        if (!this.isOpen() || !this.camera) { try { session.end(); } catch { /* ignore */ } return; }
        this._xrSession = session;
        this.renderer.xr.setReferenceSpaceType('local');
        this.renderer.xr.setFramebufferScaleFactor(1);
        return this.renderer.xr.setSession(session);
      })
      .catch((err) => {
        console.warn('ModelViewer: could not start VR session.', err);
        // requestSession() can resolve (so _xrSession is assigned) while
        // setSession() then rejects — the session never presents. Don't leave a
        // dangling reference: end it and clear so a retry (or close()) starts clean.
        if (this._xrSession) { try { this._xrSession.end(); } catch { /* ignore */ } this._xrSession = null; }
      })
      .finally(() => {
        this._xrPending = false;
        // On success we're now presenting and the overlay (with the button) is
        // hidden — _onXrEnd re-enables the button on exit. On failure the overlay
        // is still up, so re-enable it here for another attempt.
        if (this._vrBtn && this.renderer && !this.renderer.xr.isPresenting) this._vrBtn.disabled = false;
      });
  }

  _onXrStart() {
    // Defensive: a session can only fire sessionstart after setSession(), which
    // the requestSession guard skips for a closed viewer — but if a session ever
    // starts after teardown, bail before dereferencing the nulled camera/scene.
    if (!this.camera || !this.scene) return;
    // Pause + mute across entry: the first per-eye render compiles new shaders (a
    // main-thread stall). _loop resumes the machine a couple of frames later.
    this._enterBusy();
    if (this.controls) this.controls.enabled = false;
    if (this._arStarting) { this._onArStart(); return; }
    if (this._vrBtn) this._vrBtn.textContent = '🥽 EXIT VR';
    // Hide our overlay while presenting so it can't cover the WebXR emulator's
    // injected page controls (move/rotate the headset) or its relocated canvas.
    // The render loop keeps running — the WebGL canvas isn't in our overlay.
    this.overlay.style.visibility = 'hidden';
    // Snapshot the full desktop camera state; three overwrites this.camera every
    // VR frame with the headset pose + fov, so we restore these exactly on exit
    // (synchronously, before any save/close can persist the corrupted pose).
    this._preVr = {
      pos: this.camera.position.clone(),
      quat: this.camera.quaternion.clone(),
      fov: this.camera.fov,
      target: this.controls ? this.controls.target.clone() : new THREE.Vector3(),
    };
    // Place the rig at the desktop camera's world pose so VR continues from the
    // normal 3D view (1:1); the headset pose adds on top (navigate via the headset
    // / controllers). _preVr was captured with the rig at identity, so its pos/quat
    // are the desktop WORLD pose.
    if (this._rig) {
      this._rig.position.copy(this._preVr.pos);
      this._rig.quaternion.copy(this._preVr.quat);
      this._rig.scale.set(1, 1, 1);
      this._rig.updateMatrixWorld(true);
    }
    // Neutralise the camera child's own transform while presenting so the rig is
    // the SOLE carrier of the pose. three builds the eye cameras from
    // parent(rig).matrixWorld × head-pose and overwrites this.camera each XR frame
    // (WebXRManager.updateCamera / updateUserCamera), so the steady state is fine
    // either way — but zeroing here keeps any non-XR render during the transition
    // at a single offset instead of doubling it. _restorePreVrCamera() puts the
    // desktop pose back on exit.
    this.camera.position.set(0, 0, 0);
    this.camera.quaternion.identity();
    this.camera.updateMatrixWorld(true);
    // VR skips the bloom/tone-mapping composer (it isn't XR-compatible), so add a
    // plain fill light so the model reads well — the scenes are lit assuming
    // bloom, and would otherwise be very dark in the headset.
    if (!this._xrFill) this._xrFill = new THREE.HemisphereLight(0xffffff, 0x606080, 3.0);
    this.scene.add(this._xrFill);
  }

  // Return the rig to identity and put this.camera back to the exact pre-VR
  // desktop pose (position, orientation, fov, target). three leaves this.camera at
  // the headset pose while presenting, so calling this synchronously means the 3D
  // view is correct the instant VR ends and no save/close can persist the headset
  // pose as the normal camera. Shared by _onXrEnd and close().
  _restorePreVrCamera() {
    if (this._rig) { this._rig.position.set(0, 0, 0); this._rig.quaternion.identity(); this._rig.updateMatrixWorld(true); }
    if (this._preVr && this.camera) {
      this.camera.position.copy(this._preVr.pos);
      this.camera.quaternion.copy(this._preVr.quat);
      this.camera.fov = this._preVr.fov;
      this.camera.updateProjectionMatrix();
      if (this.controls) this.controls.target.copy(this._preVr.target);
    }
  }

  _onXrEnd() {
    if (this._vrBtn) { this._vrBtn.textContent = '🥽 ENTER VR'; this._vrBtn.disabled = false; }
    if (this._arBtn) { this._arBtn.textContent = '🥽 ENTER AR'; this._arBtn.disabled = false; }
    this._endAr();
    this._xrSession = null;
    this.overlay.style.visibility = '';   // reveal the 2D overlay again
    // Back to the fullscreen 3D view — but only if the viewer is still open. When
    // VR is exited by CLOSING the viewer, close() has already restored the camera
    // and torn things down; don't re-grab fullscreen on the now-hidden overlay.
    if (this.isOpen() && this.overlay.requestFullscreen && !document.fullscreenElement) {
      this.overlay.requestFullscreen().catch(() => {});
    }
    if (this._xrFill && this.scene) this.scene.remove(this._xrFill);   // remove the VR fill light
    // three restarts its own page loop when a session ends. With a frame driver
    // the page's tick draws the view, so stop that loop and keep the XR callback.
    if (this._frameDriver && this.renderer) {
      this.renderer.setAnimationLoop(null);
      if (this.running) this.renderer.xr.setAnimationLoop(this._loop);
    }
    this._restorePreVrCamera();   // synchronous — 3D view is correct the instant VR ends
    if (this.controls) { this.controls.enabled = true; this.controls.update(); }
    // Defer only the framebuffer resize — setSize warns while still presenting.
    const restore = () => {
      if (!this.renderer) return;
      if (this.renderer.xr && this.renderer.xr.isPresenting) { requestAnimationFrame(restore); return; }
      this._onResize();
    };
    requestAnimationFrame(restore);
  }


  // ── AR (WebXR immersive-ar) ────────────────────────────────────────────────
  // The 3D C64, 1541 and 1702 on the user's real desk at real size, playable.
  // Everything past the session request lives in virtual-ar.js; this side owns
  // the button, the request and the hand-over to and from the desktop view,
  // which follows VR's: leave fullscreen, pause across the first compile, put
  // the desktop camera back synchronously on exit.
  _initArButton() {
    if (!this._arBtn) return;
    if (typeof navigator === 'undefined' || !navigator.xr || !navigator.xr.isSessionSupported) return;
    navigator.xr.isSessionSupported('immersive-ar').then((ok) => {
      if (!ok) return;
      this._arBtn.disabled = !this._modelLoaded;   // enabled once the model is framed (see _loadModel)
      this._arBtn.hidden = false;
      this._arBtn.addEventListener('click', () => this._toggleAr());
    }).catch(() => { /* feature-detect failed → button stays hidden */ });
  }

  _toggleAr() {
    if (!this.renderer || !navigator.xr) return;
    if (this.renderer.xr.isPresenting) { if (this._xrSession) this._xrSession.end(); return; }
    if (this._xrPending || !this._modelLoaded) return;
    if (document.fullscreenElement && document.exitFullscreen) {
      this._suppressFsClose = true;
      document.exitFullscreen().catch(() => { this._suppressFsClose = false; });
    }
    this._xrPending = true;
    if (this._arBtn) this._arBtn.disabled = true;
    // The session is requested inside the click, with the feature list known
    // up front; the module that builds the AR scene loads alongside it.
    const init = arSessionInit(this._arOverlay);
    Promise.all([navigator.xr.requestSession('immersive-ar', init), import('./virtual-ar.js')])
      .then(([session, mod]) => {
        if (!this.isOpen() || !this.camera) { try { session.end(); } catch { /* ignore */ } return; }
        this._xrSession = session;
        this._arStarting = mod;
        this.renderer.xr.setReferenceSpaceType('local');
        // A WebXR layer keeps its size for the session: the quality level
        // reached in an earlier session sets this one's.
        this.renderer.xr.setFramebufferScaleFactor(this._arSteps[this._arLevel].scale);
        return this.renderer.xr.setSession(session);
      })
      .catch((err) => {
        console.warn('ModelViewer: could not start AR session.', err);
        this._endAr();
        if (this._xrSession) { try { this._xrSession.end(); } catch { /* ignore */ } this._xrSession = null; }
      })
      .finally(() => {
        this._xrPending = false;
        this._arStarting = null;
        if (this._arBtn && this.renderer && !this.renderer.xr.isPresenting) this._arBtn.disabled = false;
      });
  }

  _onArStart() {
    const mod = this._arStarting;
    this._arStarting = null;
    if (this._arBtn) this._arBtn.textContent = '🥽 EXIT AR';
    this.overlay.style.visibility = 'hidden';
    this._camTween = null;
    this._preVr = {
      pos: this.camera.position.clone(),
      quat: this.camera.quaternion.clone(),
      fov: this.camera.fov,
      target: this.controls ? this.controls.target.clone() : new THREE.Vector3(),
    };
    // The real room is the frame of reference: the rig and the camera child
    // stay at identity and three sets the eyes from the device pose.
    if (this._rig) { this._rig.position.set(0, 0, 0); this._rig.quaternion.identity(); this._rig.updateMatrixWorld(true); }
    this.camera.position.set(0, 0, 0);
    this.camera.quaternion.identity();
    this.camera.updateMatrixWorld(true);
    this._ar = new mod.ArMode(this, this._xrSession, { steps: this._arSteps, level: this._arLevel, overlay: this._arOverlay });
    this._ar.start();
    this._sceneReadyFrames = 0;   // the AR scene's first compile happens while paused
  }

  // Put the viewer's scene back from AR (idempotent). Safe while the scene
  // still exists; close() calls it before tearing the scene down.
  _endAr() {
    if (!this._ar) return;
    this._arLevel = this._ar.level;
    this._ar.end();
    this._ar = null;
  }

  // Freeze + mute the emulator for the duration of a heavy transition (idempotent).
  _enterBusy() {
    // Cancel any pending close-resume + reset the settle counters first, so a
    // reopen landing inside the close window doesn't resume mid-load and still
    // arms _loop's "resize settled" resume.
    if (this._busyExitTimer) { clearTimeout(this._busyExitTimer); this._busyExitTimer = null; }
    this._framesSinceOpen = 0;
    this._lastResizeFrame = 0;   // updated by _onResize; resume waits until resizes stop
    if (this._busy) return;
    this._busy = true;
    try { this.onBusyStart && this.onBusyStart(); } catch { /* ignore */ }
  }
  // Resume the emulator once the transition has settled (idempotent).
  _exitBusy() {
    if (this._busyExitTimer) { clearTimeout(this._busyExitTimer); this._busyExitTimer = null; }
    if (!this._busy) return;
    this._busy = false;
    try { this.onBusyEnd && this.onBusyEnd(); } catch { /* ignore */ }
  }
  // After close(), the render loop is cancelled, so time the resume off a timer.
  // It must outlast the exit-fullscreen + page reflow AND be long enough that
  // audioCtx.suspend() actually engages before we resume — a 3-frame (~50ms)
  // window let suspend/resume cancel out, so no audible pause happened on close.
  _scheduleBusyExit() {
    if (this._busyExitTimer) clearTimeout(this._busyExitTimer);
    this._busyExitTimer = setTimeout(() => { this._busyExitTimer = null; this._exitBusy(); }, 400);
  }

  // One WebGLRenderer + canvas for the app lifetime, reused across every
  // open/close. Only the per-open scene contents (model, textures, render
  // targets) are allocated and freed each cycle; the GL context persists, so
  // teardown must free those explicitly (see _teardownGL / _disposeObject).
  _ensureRenderer() {
    if (this.renderer) return;
    let renderer = null;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(this._pixelRatio());
      // The guard judges frame times, which mean something only on a GPU: a
      // software rasteriser is slow at every step, and steps down for nothing.
      this._guardOn = switchOn('vibesQualityGuard') && !isSoftwareGl(renderer.getContext());
      renderer.setClearColor(0x000000, 0);            // transparent → CSS gradient shows through
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.shadowMap.enabled = true;              // scenes cast soft shadows for realism
      renderer.shadowMap.type = THREE.PCFShadowMap;   // PCFSoftShadowMap is deprecated in r184
      // Reading each new program's info log makes the page wait for the GPU
      // process to finish linking it, on a scene switch's first frames. The
      // shaders are fixed, so there are no compile errors to report.
      renderer.debug.checkShaderErrors = false;
      renderer.domElement.className = 'model-viewer-canvas';
      this.stage.appendChild(renderer.domElement);

      // Image-based-lighting cubemap, baked once and reused every open (it never
      // changes). Tagged _shared so disposal skips it; it lives with the context.
      const pmrem = new THREE.PMREMGenerator(renderer);
      this._envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this._envMap._shared = true;
      pmrem.dispose();

      // WebXR: enabling this lets three call the loop per headset frame while
      // presenting (see _startLoop). Session start/end toggle the desktop
      // controls and reposition the viewer.
      renderer.xr.enabled = true;
      renderer.xr.addEventListener('sessionstart', () => this._onXrStart());
      renderer.xr.addEventListener('sessionend', () => this._onXrEnd());

      // Canvas-level input, wired once. Reads this.controls (the current open's
      // controls), so it keeps working across open/close without re-adding.
      // A plain tap/click (no drag) toggles the idle spin; a double-click or
      // double-tap fires onDoubleClick (the host powers the C64 on when off).
      let downX = 0, downY = 0, dragged = false;
      const el = renderer.domElement;
      // Reverse + (re)start the idle spin, or stop it if already spinning.
      const toggleSpin = this.toggleSpin = () => {
        const controls = this.controls;
        if (!controls) return;
        if (controls.autoRotate) {
          controls.autoRotate = false;                          // spinning → stop
        } else {
          controls.autoRotateSpeed = -controls.autoRotateSpeed; // reverse, then…
          controls.autoRotate = true;                           // …start the other way
        }
        this._saveAutoRotate(controls.autoRotate);              // remember spin/standstill
      };
      el.addEventListener('pointerdown', (e) => { downX = e.clientX; downY = e.clientY; dragged = false; });
      el.addEventListener('pointermove', (e) => { if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) dragged = true; });
      // Touch double-tap detection: mobile browsers don't reliably synthesize
      // dblclick, so pair up quick same-spot taps here. The single-tap spin
      // toggle is DEFERRED on touch so a double-tap doesn't also flip the spin.
      // OrbitControls sets touch-action:none on the canvas, so the browser's own
      // double-tap-zoom never competes with this.
      let lastTapAt = 0, lastTapX = 0, lastTapY = 0, tapTimer = null;
      const DBLTAP_MS = 300, DBLTAP_DIST = 32;
      el.addEventListener('pointerup', (e) => {
        if (dragged || !this.controls) return;
        if (e.pointerType !== 'touch') { toggleSpin(); return; }  // mouse/pen: power-on via dblclick below
        if (tapTimer !== null &&
            (e.timeStamp - lastTapAt) < DBLTAP_MS &&
            Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) < DBLTAP_DIST) {
          clearTimeout(tapTimer); tapTimer = null; lastTapAt = 0;
          if (this.onDoubleClick) this.onDoubleClick();          // double-tap → power on when off
          return;
        }
        lastTapAt = e.timeStamp; lastTapX = e.clientX; lastTapY = e.clientY;
        if (tapTimer !== null) clearTimeout(tapTimer);
        tapTimer = setTimeout(() => { tapTimer = null; lastTapAt = 0; toggleSpin(); }, DBLTAP_MS);
      });
      // Desktop double-click anywhere in the scene → power on when off. Harmless
      // if a touch browser also synthesizes it — onDoubleClick is a no-op once on.
      el.addEventListener('dblclick', () => { if (this.onDoubleClick) this.onDoubleClick(); });

      // Context-loss recovery: the OS can drop the GL context under memory
      // pressure. Stop the loop while it is lost; on restore, rebuild the current
      // open's scene (its GPU resources died with the context).
      el.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();   // signal we will restore (else no restored event)
        this._stopLoop();
      });
      el.addEventListener('webglcontextrestored', () => {
        if (!this.isOpen()) return;   // a closed viewer rebuilds on its next open
        try {
          this._teardownGL();
          this._initGL();
          this._loadModel();
          this._onResize();
          this._startLoop();
        } catch (err) {
          console.warn('ModelViewer: WebGL context restore failed.', err);
        }
      });

      this.renderer = renderer;   // assign LAST: a throw above leaves it null so open() can retry
    } catch (err) {
      // Roll back a partial init so the next open() retries from a clean slate.
      if (renderer) {
        try { renderer.dispose(); } catch { /* ignore */ }
        const c = renderer.domElement;
        if (c && c.parentNode) c.parentNode.removeChild(c);
      }
      this._envMap = null;
      this.renderer = null;
      throw err;
    }
  }

  // Deep-dispose a material: free its texture-valued props (map, normalMap, …)
  // then the material itself. Module-cached shared textures (tagged _shared) are
  // left alone — they persist for the app lifetime.
  _disposeMaterial(m) {
    if (!m) return;
    for (const k in m) {
      const v = m[k];
      if (v && v.isTexture && !v._shared) v.dispose();
    }
    if (typeof m.dispose === 'function') m.dispose();
  }

  // Dispose one scene object's GPU resources that geometry+material disposal
  // alone misses. Render-target owners and instanced buffers must be freed
  // explicitly while the GL context persists. A render target only its owner's
  // shader knows (THREE.Water's mirror) is reached through that shader.
  _disposeObject(o) {
    if (typeof o.userData.disposeScene === 'function') o.userData.disposeScene();   // what a scene built outside three's objects (Your Room's splats)
    if (o.isReflector && typeof o.dispose === 'function') o.dispose();               // reflection render target
    disposeRenderTargets(o);                                                         // Water's mirror
    if (o.isInstancedMesh && typeof o.dispose === 'function') o.dispose();           // instanceMatrix buffer + VAO
    if (o.isLight && o.shadow && typeof o.shadow.dispose === 'function') o.shadow.dispose();   // shadow-map render target
    if (o.geometry) o.geometry.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => this._disposeMaterial(m));
  }

  // ── Lazy WebGL setup (once) ──────────────────────────────────────────────
  _initGL() {
    if (this._glReady) return;

    this._ensureRenderer();          // one-time WebGL context/canvas — reused across open/close
    const renderer = this.renderer;

    const scene = new THREE.Scene();
    this.scene = scene;

    // Image-based lighting: the shared PMREM cubemap (_envMap). Its intensity is
    // set per scene (scene.environmentIntensity in _applyScene); per-scene lights
    // are added by _applyScene, not here.
    scene.environment = this._envMap;

    const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 2000);
    camera.position.set(0, 0, 5);
    this.camera = camera;

    // Camera rig: parenting the camera in a group lets VR place the whole viewer
    // by moving the rig (three multiplies the XR camera by parent.matrixWorld).
    // The rig stays at identity on desktop, so OrbitControls and framing are
    // unaffected (camera local space == world space).
    this._rig = new THREE.Group();
    this._rig.add(camera);
    scene.add(this._rig);

    // OrbitControls: left-drag rotate, wheel / two-finger pinch zoom, right-drag
    // pan. Damping gives it inertia; autoRotate adds a slow idle spin that yields
    // to the user the moment they drag.
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enableZoom = true;
    controls.enablePan = true;
    controls.autoRotate = this._readSavedAutoRotate();   // reopen in the last spin/standstill state
    controls.autoRotateSpeed = 0.35;
    // Dolly straight along the camera→target axis (target is the monitor, set in
    // _frameModel), so zooming in moves the camera toward the monitor rather than
    // toward the cursor.
    controls.zoomToCursor = false;
    this.controls = controls;

    // Persist the view whenever the user finishes an interaction (drag / zoom /
    // pan). 'end' does NOT fire from autoRotate, so this never spams localStorage.
    controls.addEventListener('start', () => { this._camTween = null; });
    controls.addEventListener('end', () => this._saveCamera());
    // (canvas-level pointer/dblclick input is wired once in _ensureRenderer and
    // reads this.controls, which is rebuilt here on each open.)

    // Focus and Spotlight smoke share the main pass's depth.
    // Only GTAO draws geometry again, for half-resolution normals and depth.
    // SMAA comes before the grain: grain changes every frame, and under it
    // SMAA's edge detection would too, flickering high-contrast edges on a still
    // camera. A low-power device gets LeanComposer instead: the scene into one
    // multisampled buffer, then tone mapping, sRGB and the grade in one pass.
    // Wrapped so a failure degrades to plain renderer.render (see _loop).
    // Per-scene bloom params set in _applyScene.
    try {
      const w = window.innerWidth, h = window.innerHeight;
      if (_lowPowerDevice()) {
        const lean = new LeanComposer(renderer, scene, camera);
        lean.setPixelRatio(renderer.getPixelRatio());
        lean.setSize(w, h);
        this._composer = lean;
        this._gradePass = lean.grade;
      } else {
        const target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType });
        target.depthTexture = new THREE.DepthTexture(w, h);
        const composer = new EffectComposer(renderer, target);
        composer.setPixelRatio(renderer.getPixelRatio());
        composer.setSize(w, h);
        composer.addPass(new RenderPass(scene, camera));
        const dof = new FocusPass(camera);
        dof.enabled = false;
        composer.addPass(dof);
        const vol = new VolumePass();
        vol.camera = camera; vol.focusPass = dof; vol.enabled = false;
        composer.addPass(vol);
        this._volPass = vol;
        const ao = new GTAOPass(scene, camera, w, h);
        // Occlusion is soft, so it runs at half resolution; its blend samples
        // it up onto the full frame.
        const aoSize = ao.setSize.bind(ao);
        ao.setSize = (width, height) => aoSize(Math.ceil(width / 2), Math.ceil(height / 2));
        ao.enabled = false;
        composer.addPass(ao);
        this._hideFromDepth(ao);
        this._aoPass = ao; this._dofPass = dof;
        const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.9, 0.6, 0.6);
        // A blur pyramid over the whole frame, resized with the canvas: the
        // first pass a view that cannot keep up goes without (virtual-quality.js).
        // EffectComposer skips a pass with `enabled === false`.
        bloom.enabled = this._plan().bloom;
        // UnrealBloomPass blends in place. After warm-up we can skip the
        // entire pyramid when a scene's bright sources are out of view.
        const renderBloom = bloom.render.bind(bloom);
        let bloomWarm = false;
        bloom.render = (renderer, write, read) => {
          const visible = this._sceneGroup?.userData.bloomVisible;
          if (bloomWarm && visible && !visible(this.camera)) return;
          renderBloom(renderer, write, read);
          bloomWarm = true;
        };
        composer.addPass(bloom);
        composer.addPass(new OutputPass());
        const smaa = new SMAAPass();
        // The edge search reads two binary flags. All four blend weights are
        // in [0, 1]. Only change the scratch buffers, before their first use.
        if (smaa._edgesRT && smaa._weightsRT) {
          smaa._edgesRT.texture.format = THREE.RGFormat;
          smaa._edgesRT.texture.type = THREE.UnsignedByteType;
          smaa._weightsRT.texture.type = THREE.UnsignedByteType;
        }
        composer.addPass(smaa);
        const grade = new ShaderPass(GradeShader);
        composer.addPass(grade);
        this._composer = composer;
        this._bloomPass = bloom;
        this._gradePass = grade;
      }
    } catch (err) {
      console.warn('ModelViewer: post-processing unavailable — plain render.', err);
      this._composer = null;
    }

    this._glReady = true;
    this.supported = true;
    this._onResize();
  }

  // A scene's see-through effects (a light shaft, dust) list themselves in its
  // group's userData.noDepth. Hide them during GTAO's normal and depth pass.
  _hideFromDepth(pass) {
    const render = pass.render.bind(pass);
    const hidden = this._depthHidden;
    // Only the three arguments go through: GTAO reads nothing else, and
    // a forwarded deltaTime would be boxed on every call.
    // The scratch list is filled by index and counted, not pushed and cleared:
    // setting an array's length to 0 drops its storage, and the next push would
    // allocate it again every frame.
    pass.render = (renderer, writeBuffer, readBuffer) => {
      const list = this._sceneGroup?.userData.noDepth;
      let n = 0;
      if (list) for (let i = 0; i < list.length && n < hidden.length; i++) if (list[i].visible) { list[i].visible = false; hidden[n++] = list[i]; }
      render(renderer, writeBuffer, readBuffer);
      for (let i = 0; i < n; i++) { hidden[i].visible = true; hidden[i] = null; }
    };
  }

  // ── Load the GLB (once) ──────────────────────────────────────────────────
  _loadModel() {
    if (this._modelLoaded || this._loading) return;
    this._loading = true;
    if (this._vrBtn) this._vrBtn.disabled = true;   // no VR entry until the model is framed
    if (this._arBtn) this._arBtn.disabled = true;
    this._setLoading('LOADING MODEL…');

    // Only the scene that started the load may receive its model or change
    // the loading UI and pause state. A reopen owns a different scene.
    const owner = this.scene;
    const modelUrl = resolveModelUrl();   // honour the Options ▸ Display model override
    // A scene whose room is a file (Bedroom 1984) loads it alongside the
    // model, and the scene appears once both are in: the computer never sits
    // alone in a dark room waiting for its surroundings.
    const sceneReady = SCENES[this._sceneIndex].preload?.() ?? Promise.resolve();
    new GLTFLoader().load(
      modelUrl,
      (gltf) => sceneReady.then(() => {
        if (this.scene !== owner) {
          gltf.scene.traverse((o) => this._disposeObject(o));
          return;
        }
        levelDrive(gltf.scene);
        owner.add(gltf.scene);
        this._model = gltf.scene;           // kept so close() can dispose it
        // Let the model cast + receive shadows (scene lights use shadow maps).
        gltf.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        this._wireScreen(gltf.scene);
        this._frameModel(gltf.scene);
        this._computerWidth = this._measureComputerWidth(gltf.scene);
        // [removable prototype] find the keyboard mesh and animate the RETURN cap.
        let kb = null;
        gltf.scene.traverse((o) => {
          if (!o.isMesh) return;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          if (mats.some((m) => m && m.name === 'computer_keyboard')) kb = o;
        });
        this._keycap = attachKeycapPresses(kb);
        this._wireLeds(gltf.scene);            // light the C64 + 1541 power/activity LEDs from emulator state
        this._applyScene(this._sceneIndex);   // build the lighting/backdrop mood
        this._modelLoaded = true;
        this._loading = false;
        if (this._vrBtn) this._vrBtn.disabled = false;   // model framed → VR is now 1:1 with the 3D view
        if (this._arBtn) this._arBtn.disabled = false;
        // A scene label like a switch's, so a switch made before this scene is
        // ready clears it once its own scene is.
        this._sceneLabelShown = true;
        this._setLoading('LOADING SCENE…');
        this._readyScene().then((current) => { if (current) this._disarmSceneLabel(); });
      }),
      (ev) => {
        if (this.scene !== owner) return;
        if (ev && ev.lengthComputable && ev.total) {
          const pct = Math.round((ev.loaded / ev.total) * 100);
          this._setLoading(`LOADING MODEL… ${pct}%`);
        } else if (ev && ev.loaded) {
          this._setLoading(`LOADING MODEL… ${(ev.loaded / 1048576).toFixed(1)} MB`);
        }
      },
      (err) => {
        if (this.scene !== owner) return;
        console.error('ModelViewer: failed to load', modelUrl, err);
        this._loading = false;
        this._setLoading('COULD NOT LOAD MODEL');
        this._exitBusy();   // don't leave the machine paused if the model never loads
      },
    );
  }

  // Aim the camera + orbit target at the model's bounding sphere and pull back
  // to a distance that frames it with a small margin, regardless of the GLB's
  // own scale or off-origin placement.
  _frameModel(model) {
    const box = new THREE.Box3().setFromObject(model);
    if (box.isEmpty()) return;
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    this._modelBox = box;         // kept for scene grids / floors / spotlight aim
    this._modelSphere = sphere;
    const r = sphere.radius || 1;
    const fov = (this.camera.fov * Math.PI) / 180;
    const dist = (r / Math.sin(fov / 2)) * 0.56;   // <1 crops into the bounding sphere so the C64 fills the frame (its flat silhouette leaves margin inside the sphere)

    this.camera.near = Math.max(dist / 1000, 0.001);
    this._homeDistance = dist;
    this._setNextView(0);
    this.camera.far = dist * 100;
    this.camera.updateProjectionMatrix();
    this.controls.minDistance = r * 0.2;
    this.controls.maxDistance = dist * 4;
    this._orbitDefaults = { minDistance: this.controls.minDistance, maxDistance: this.controls.maxDistance, near: this.camera.near };

    const saved = this._readSavedCamera();
    if (saved) {
      // Restore the user's last view. Widen the dolly limits if needed so the
      // saved distance isn't clamped away.
      this.camera.position.set(saved.p[0], saved.p[1], saved.p[2]);
      this.controls.target.set(saved.t[0], saved.t[1], saved.t[2]);
      const d = this.camera.position.distanceTo(this.controls.target);
      this.controls.maxDistance = Math.max(this.controls.maxDistance, d * 1.05);
      this.controls.minDistance = Math.min(this.controls.minDistance, d * 0.95);
    } else {
      // Default view: orbit + dolly centred on the MONITOR (the live screen is
      // the star), framed far enough that the whole setup is visible around it.
      const dir = new THREE.Vector3(0.7, 0.4, 1).normalize();
      const target = this._screenMesh
        ? new THREE.Box3().setFromObject(this._screenMesh).getCenter(new THREE.Vector3())
        : sphere.center.clone();
      this.controls.target.copy(target);
      this.camera.position.copy(target).addScaledVector(dir, dist);
    }
    this.controls.update();
  }

  // The computer case's width in model units: the longer side of the box
  // around the meshes that carry its body and keyboard materials. AR scales
  // the model so this measures as a real C64's (virtual-ar-rules.js).
  _measureComputerWidth(root) {
    const box = new THREE.Box3(), tmp = new THREE.Box3();
    root.updateWorldMatrix(true, true);
    root.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (mats.some((m) => m && (m.name === 'computer_main_body' || m.name === 'computer_keyboard'))) box.union(tmp.setFromObject(o));
    });
    if (box.isEmpty()) return 0;
    return Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
  }

  // Light the modelled power LEDs from the emulator's state. The GLB has no
  // separate LED objects — each lens is baked into a shared mesh — so we recolour
  // just the lens's own triangles: pick the triangles whose base-texture texel is
  // the LED colour (red / green), gated to a small region so we don't grab that
  // colour elsewhere on the mesh, reindex so they form a contiguous group, and
  // give that group its own emissive material. _loop ramps each material's
  // emissiveIntensity 0→on with its signal; at 0 the lens looks essentially
  // untouched. Regions are bounding-box fractions (measured offline against
  // the models):
  //   • C64 case:  red power LED (top, by the badge)      → power state
  //   • 1541 drive: green power LED (front, bottom-left)  → power state
  //   • 1541 drive: red read/activity LED (front, slot)   → drive read indicator
  _wireLeds(root) {
    let details = null, kb = null, body = null, drive = null;
    root.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (mats.some((m) => m && m.name === 'computer_details')) details = o;
      if (mats.some((m) => m && m.name === 'computer_keyboard')) kb = o;
      if (mats.some((m) => m && m.name === 'computer_main_body')) body = o;
      for (let p = o; p; p = p.parent) if (p.name && /1541/i.test(p.name)) { drive = o; break; }   // 1541 drive mesh
    });
    this._leds = [];

    // C64 power LED (red) — on the case top by the commodore badge.
    if (details && kb && body) {
      const caseBox = new THREE.Box3().setFromObject(kb).union(new THREE.Box3().setFromObject(body));
      const sx = caseBox.max.x - caseBox.min.x, sz = caseBox.max.z - caseBox.min.z;
      this._recolorLeds(details, [{
        gx: caseBox.min.x + sx * 0.888, gz: caseBox.min.z + sz * 0.168, gr: sx * 0.0125,
        mode: 'red', paint: 0xff1e00, source: 'power', on: 2.5,
      }]);
    }

    // 1541 drive — green power LED (bottom-left) + red read/activity LED (on the slot).
    if (drive) {
      const b = new THREE.Box3().setFromObject(drive);
      const dW = b.max.x - b.min.x, dD = b.max.z - b.min.z, gr = dW * 0.03;
      this._recolorLeds(drive, [
        { gx: b.min.x + dW * 0.096, gz: b.min.z + dD * 0.983, gr, mode: 'green', paint: 'texture', source: 'power', on: 1.2 },
        { gx: b.min.x + dW * 0.260, gz: b.min.z + dD * 0.997, gr, mode: 'red', paint: 'texture', source: 'drive', on: 1.7 },
      ]);
    }

    this._wireMonitorPowerLed(root);   // 1702 monitor: green POWER lamp (inner lens window)
  }

  // The 1702 monitor's front POWER lamp (commodore wordmark → rainbow stripes →
  // this lens → "POWER") is a moulded lens on the monitor_white body: a raised
  // rounded-rect frame, a recessed moat, then a flat inner window face at the
  // centre. The light is that inner window — we isolate its triangles (the large
  // near-front-facing face bounded by the moat) with a world-space box + a normal
  // test (so we get the flat window, not the moat's angled walls) and give them
  // their own green emissive material as a second geometry group. _loop ramps its
  // emissiveIntensity from the power signal like the other LEDs, so the window
  // glows green when the machine is on and is the plain grey lens when off. The
  // bounds are in the GLB's own world space (the loader applies no extra
  // transform) and the geometry is identical in both GLB builds, so they fit the
  // phone + 4K models alike.
  _wireMonitorPowerLed(root) {
    // monitor_white clads both the body and the small cap; the body carries the
    // branding — pick the mesh with the most triangles.
    let body = null, bestTris = -1;
    root.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (!mats.some((m) => m && m.name === 'monitor_white')) return;
      const tris = o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count;
      if (tris > bestTris) { bestTris = tris; body = o; }
    });
    const geo = body && body.geometry;
    if (!geo || !geo.index) return;

    // World-space box around the flat inner light-window face (measured from the
    // GLB); NZMIN keeps only near-front-facing triangles so the moat walls that
    // border the window are left dark.
    const BX0 = 0.397, BX1 = 0.453, BY0 = 0.657, BY1 = 0.672, BZ0 = -0.048, BZ1 = -0.036, NZMIN = 0.85;
    body.updateWorldMatrix(true, true);
    const wm = body.matrixWorld, pos = geo.attributes.position, idx = geo.index;
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
    const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nrm = new THREE.Vector3();
    const inside = [], rest = [];
    for (let t = 0; t < idx.count; t += 3) {
      const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2);
      A.fromBufferAttribute(pos, a).applyMatrix4(wm);
      B.fromBufferAttribute(pos, b).applyMatrix4(wm);
      C.fromBufferAttribute(pos, c).applyMatrix4(wm);
      const mx = (A.x + B.x + C.x) / 3, my = (A.y + B.y + C.y) / 3, mz = (A.z + B.z + C.z) / 3;
      let hit = mx >= BX0 && mx <= BX1 && my >= BY0 && my <= BY1 && mz >= BZ0 && mz <= BZ1;
      if (hit) { e1.subVectors(B, A); e2.subVectors(C, A); nrm.crossVectors(e1, e2).normalize(); hit = Math.abs(nrm.z) >= NZMIN; }
      (hit ? inside : rest).push(a, b, c);
    }
    if (!inside.length) { console.warn('ModelViewer: monitor power-lens window not found — skipped.'); return; }

    // Reindex so the window triangles form a contiguous second group with their
    // own emissive material; the rest keep the body's original material.
    const base = Array.isArray(body.material) ? body.material[0] : body.material;
    const merged = new Uint32Array(rest.length + inside.length);
    merged.set(rest, 0); merged.set(inside, rest.length);
    geo.setIndex(new THREE.BufferAttribute(merged, 1));
    geo.clearGroups();
    geo.addGroup(0, rest.length, 0);              // untouched body, original material
    geo.addGroup(rest.length, inside.length, 1);  // lens window, green emissive
    const m = base.clone();
    m.emissive = new THREE.Color(0x2fe63a);
    m.emissiveIntensity = 0;             // _loop lights it with the power signal
    m.roughness = 0.5; m.metalness = 0;  // matte → the emissive glows evenly
    m.roughnessMap = m.metalnessMap = null;
    m.name = 'monitor_power_led';
    body.material = [base, m];
    this._leds.push({ mat: m, source: 'power', on: 2.2 });
  }

  // Recolour one or more LED lenses on `mesh`. Each target: { gx, gz, gr (gate
  // centre X/Z + radius), mode 'red'|'green', paint (a hex colour, or 'texture' to
  // use the lens's own most-saturated texel), source 'power'|'drive', on (lit
  // emissiveIntensity) }. Reindexes the mesh so each lens's triangles form a
  // contiguous group with its own emissive material, recorded in this._leds.
  _recolorLeds(mesh, targets) {
    const geo = mesh.geometry, base = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material, map = base && base.map;
    if (!geo.index || !geo.attributes.uv || !map || !map.image) { console.warn('ModelViewer: LED mesh missing index/uv/map — skipped.'); return; }

    // Only triangles near a lens need colour samples. Cache those small
    // tiles for this mesh so even a 4K map needs no full-size pixel copy.
    const img = map.image, tw = img.width, th = img.height;
    const tile = 64, pixels = new Map();
    const cv = document.createElement('canvas');
    cv.width = cv.height = tile;
    const cctx = cv.getContext('2d', { willReadFrequently: true });
    cctx.globalCompositeOperation = 'copy';

    mesh.updateWorldMatrix(true, true);
    const wm = mesh.matrixWorld, pos = geo.attributes.position, uv = geo.attributes.uv, idx = geo.index, v = new THREE.Vector3();
    const at = (i) => v.fromBufferAttribute(pos, i).applyMatrix4(wm);   // reused — read .x/.z immediately
    const texel = (a, b, c) => {
      const u = (uv.getX(a) + uv.getX(b) + uv.getX(c)) / 3, w = (uv.getY(a) + uv.getY(b) + uv.getY(c)) / 3;
      const wy = map.flipY ? 1 - w : w;
      const spx = Math.min(tw - 1, Math.max(0, ((u % 1 + 1) % 1 * tw) | 0));
      const spy = Math.min(th - 1, Math.max(0, ((wy % 1 + 1) % 1 * th) | 0));
      const x = spx - spx % tile, y = spy - spy % tile, key = y * tw + x;
      let px = pixels.get(key);
      if (!px) {
        try {
          cctx.drawImage(img, x, y, tile, tile, 0, 0, tile, tile);
          px = cctx.getImageData(0, 0, tile, tile).data;
        } catch (e) {
          console.warn('ModelViewer: LED base map not readable, skipping lens.', e);
          return -1;
        }
        pixels.set(key, px);
      }
      const k = ((spy - y) * tile + spx - x) * 4;
      return (px[k] << 16) | (px[k + 1] << 8) | px[k + 2];
    };
    const isHue = (mode, r, g, bl) => mode === 'green' ? (g > 80 && g > r * 1.3 && g > bl * 1.3) : (r > 90 && r > g * 1.5 && r > bl * 1.5);
    const sat = (mode, r, g, bl) => mode === 'green' ? g - Math.max(r, bl) : r - Math.max(g, bl);

    const rest = [], buckets = targets.map(() => []), best = targets.map(() => ({ s: -1, col: [200, 200, 200] }));
    for (let t = 0; t < idx.count; t += 3) {
      const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2);
      const ax = at(a).x, az = v.z, bx = at(b).x, bz = v.z, cx3 = at(c).x, cz3 = v.z;
      const mx = (ax + bx + cx3) / 3, mz = (az + bz + cz3) / 3;
      let placed = false;
      for (let g = 0; g < targets.length; g++) {
        const tg = targets[g];
        if (Math.hypot(mx - tg.gx, mz - tg.gz) < tg.gr) {
          const rgb = texel(a, b, c);
          if (rgb < 0) return;
          const r = rgb >> 16, gr2 = (rgb >> 8) & 255, bl = rgb & 255;
          if (isHue(tg.mode, r, gr2, bl)) {
            buckets[g].push(a, b, c);
            const s = sat(tg.mode, r, gr2, bl);
            if (s > best[g].s) {
              const pick = best[g];
              pick.s = s;
              pick.col[0] = r; pick.col[1] = gr2; pick.col[2] = bl;
            }
            placed = true; break;
          }
        }
      }
      if (!placed) rest.push(a, b, c);
    }

    const parts = [rest, ...buckets], merged = new Uint32Array(parts.reduce((s, p) => s + p.length, 0));
    let off = 0; const offs = [];
    for (const p of parts) { merged.set(p, off); offs.push([off, p.length]); off += p.length; }
    geo.setIndex(new THREE.BufferAttribute(merged, 1));
    geo.clearGroups();
    geo.addGroup(offs[0][0], offs[0][1], 0);   // untouched mesh, original material

    const mats = [base];
    for (let g = 0; g < targets.length; g++) {
      const [o, len] = offs[g + 1];
      if (!len) { console.warn('ModelViewer: an LED lens was not found — skipped.'); continue; }
      const tg = targets[g], m = base.clone();   // keeps the lens's own base map/UVs
      if (tg.paint === 'texture') {
        const c = best[g].col, peak = Math.max(c[0], c[1], c[2]) || 1;   // normalise the sampled colour so it stays vivid
        m.emissive = new THREE.Color(c[0] / peak, c[1] / peak, c[2] / peak).convertSRGBToLinear();
      } else {
        m.emissive = new THREE.Color(tg.paint);
      }
      m.emissiveIntensity = 0;                   // _loop lights it with its signal
      m.roughness = 0.5;                         // matte → the emissive glows evenly (no glossy specular gap)
      m.metalness = 0;
      m.roughnessMap = m.metalnessMap = null;
      m.name = 'power_led';
      geo.addGroup(o, len, mats.length);
      mats.push(m);
      this._leds.push({ mat: m, source: tg.source, on: tg.on });
    }
    mesh.material = mats;
  }

  // Read the persisted camera view, or null if absent/malformed.
  _readSavedCamera() {
    try {
      const raw = localStorage.getItem(CAM_KEY);
      if (!raw) return null;
      const o = JSON.parse(raw);
      if (o && Array.isArray(o.p) && o.p.length === 3 && Array.isArray(o.t) && o.t.length === 3 &&
          o.p.every(Number.isFinite) && o.t.every(Number.isFinite)) return o;
    } catch { /* ignore malformed / storage-disabled */ }
    return null;
  }

  // Persist the current camera position + orbit target. Guarded on the model
  // being loaded so we never save the pre-framing placeholder view.
  _saveCamera() {
    if (!this._modelLoaded || !this.camera || !this.controls) return;
    try {
      const p = this.camera.position, t = this.controls.target;
      localStorage.setItem(CAM_KEY, JSON.stringify({ p: [p.x, p.y, p.z], t: [t.x, t.y, t.z] }));
    } catch { /* storage disabled — non-fatal */ }
  }

  // Idle-spin state persistence. Default on (spinning) when nothing is stored, so
  // a first-time viewer still greets with the slow auto-rotate.
  _readSavedAutoRotate() {
    try { return localStorage.getItem(ROTATE_KEY) !== '0'; }
    catch { return true; }
  }
  _saveAutoRotate(on) {
    try { localStorage.setItem(ROTATE_KEY, on ? '1' : '0'); } catch { /* storage off */ }
  }

  // Files dropped on the viewer or picked with its room button: a room's
  // trained splats (a Brush .ply) and the scan it was trained from (its .zip,
  // or the transforms.json in it), which says where the machine stood. Once
  // both are in, the room is cropped to the space around the machine and
  // shown as the Your Room scene.
  async _onRoomDrop(files) {
    let said = false;
    const say = (text) => { said = true; this._setLoading(text); clearTimeout(this._roomSayTimer); this._roomSayTimer = setTimeout(() => this._setLoading(null), 4000); };
    for (const file of files) {
      const name = file.name.toLowerCase();
      try {
        if (name.endsWith('.ply')) {
          const bytes = new Uint8Array(await file.arrayBuffer());
          if (!isSplatPly(splatPlyLayout(bytes))) { say('NOT A TRAINED ROOM (.PLY)'); continue; }
          this._roomDrop.ply = bytes;
        } else if (name.endsWith('.zip') || name.endsWith('.json')) {
          const bytes = new Uint8Array(await file.arrayBuffer());
          const json = name.endsWith('.zip') ? zipStoredFile(bytes, 'transforms.json') : bytes;
          const scan = json && scanRoomInfo(new TextDecoder().decode(json));
          if (!scan) { say('NO MACHINE PLACED IN THIS SCAN'); continue; }
          this._roomDrop.scan = scan;
        }
      } catch (err) {
        console.warn('ModelViewer: a dropped file could not be read.', err);
      }
    }
    const { ply, scan } = this._roomDrop;
    if (!ply || !scan) {
      if (!said && (ply || scan)) say(ply ? 'NOW ADD THE SCAN (.ZIP)' : 'NOW ADD THE TRAINED ROOM (.PLY)');
      return;
    }
    if (!this._modelLoaded || this._ar) return;   // kept for when the model is in
    this._roomDrop = { ply: null, scan: null };
    let crop;
    try { crop = cropSplatPly(ply, scan.stood.position); }
    catch (err) { console.warn('ModelViewer: the room could not be read.', err); say('NOT A TRAINED ROOM (.PLY)'); return; }
    const def = roomScene({ ...scan, ply: crop.bytes });
    const i = SCENES.findIndex((d) => d.name === ROOM_SCENE_NAME);
    if (i >= 0) SCENES[i] = def; else SCENES.push(def);
    clearTimeout(this._roomSayTimer);
    this._armSceneLabel();
    this._pendingScene = null;
    await this.showScene(SCENES.indexOf(def));
  }

  // Advance to the next scene (wraps). Wired to the bottom-right scene button.
  nextScene() {
    // A scene with a room file to load keeps the current one on screen until
    // the room is in, then swaps whole. Clicks while it loads step further on.
    const i = (this._pendingScene ?? this._sceneIndex) + 1;
    this._pendingScene = i;
    this._armSceneLabel();
    const ready = SCENES[i % SCENES.length].preload?.() ?? Promise.resolve();
    ready.then(() => {
      if (this._pendingScene !== i) return;   // clicked on, or closed meanwhile
      this._pendingScene = null;
      if (this.scene) this._swapScene(i);
    });
  }
  // Switch straight to scene `i` once its files are in (the 🎬 button's path,
  // without the label): for the screenshot tools. Resolves when it is applied.
  showScene(i) {
    const ready = SCENES[((i % SCENES.length) + SCENES.length) % SCENES.length].preload?.() ?? Promise.resolve();
    return ready.then(() => { if (this.scene) this._swapScene(i); });
  }
  _swapScene(i) {
    // Pause + mute across the swap: tearing down the old scene and building the
    // new one stalls the main thread. _loop resumes once the new scene is fully
    // ready (see its busy-exit logic).
    this._enterBusy();
    this._applyScene(i);
    this._readyScene().then((current) => { if (current) this._disarmSceneLabel(); });
  }

  // "LOADING SCENE…" shows only for a real wait (preload and compile): a scene
  // that is ready at once is in before anyone could read it.
  _armSceneLabel() {
    clearTimeout(this._sceneLabelTimer);
    this._sceneLabelTimer = setTimeout(() => { this._sceneLabelShown = true; this._setLoading('LOADING SCENE…'); }, 300);
  }
  _disarmSceneLabel() {
    clearTimeout(this._sceneLabelTimer);
    this._sceneLabelTimer = null;
    if (this._sceneLabelShown) this._setLoading(null);
    this._sceneLabelShown = false;
  }

  // Fog switch: smoke on or off in the current scene, remembered for the next.
  setFog(on) {
    this._fogWanted = !!on;
    try { localStorage.setItem(FOG_KEY, on ? '1' : '0'); } catch { /* storage off */ }
    this._syncSmoke();
  }
  // Whether the current scene's smoke runs: the scene has some, the device and
  // the quality level allow it, and the fog switch is on. Otherwise the scene's
  // stand-in shows, and the switch itself only where smoke can run.
  _syncSmoke() {
    const smoke = this._smokeAllowed(SCENES[this._sceneIndex]);
    this._sceneVolume = smoke && this._fogWanted;
    if (!this._sceneVolume) this._volPass?.detach();
    for (const o of this._sceneGroup?.userData.fogStandIn || []) o.visible = !this._sceneVolume;
    this._updateFogButton(smoke);
  }
  _smokeAllowed(def) { return !!(this._volPass && def?.volume && this._plan().extras); }

  // ── Quality ───────────────────────────────────────────────────────────────
  // The current step: a cap on the pixel ratio, and whether the bloom and the
  // extras (smoke, contact shadows) run.
  _plan() { return this._guard.steps[this._guard.level]; }
  _pixelRatio() {
    return viewPixelRatio(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1, this._plan().ratio);
  }
  // One drawn frame took `ms`. A view that keeps coming in too slowly takes
  // the next step down.
  _noteFrame(ms) {
    if (this._guard.frame(ms)) this._applyPlan();
  }
  _applyPlan() {
    const plan = this._plan();
    if (this._bloomPass) this._bloomPass.enabled = plan.bloom;
    if (!plan.extras) {
      if (this._aoPass) this._aoPass.enabled = false;
      this._dofPass?.configure(null, 0);
      this._syncSmoke();
    }
    this._applySceneQuality();
    if (this.renderer.getPixelRatio() !== this._pixelRatio()) this._onResize();
  }
  _applySceneQuality() {
    // A device's initial scene already accounts for its power class. Only
    // sustained slow frames warrant taking more away, including on re-entry.
    if (this._guard.level && this._sceneGroup) SCENES[this._sceneIndex].applyQuality?.(this._sceneGroup, this._plan());
  }
  _syncVhs() {
    const u = this._gradePass?.uniforms;
    const available = !!u?.uVhs && SCENES[this._sceneIndex] === sceneBedroom;
    const tape = available ? this._tape : null;
    if (u?.uVhs) {
      u.uVhs.value = tape ? tape.percent / 100 : 0;
      u.uRental.value = tape === RENTAL_COPY;
    }
    const button = this._vhsBtn;
    if (!button) return;
    button.hidden = !available;
    if (!available) return;
    button.dataset.tape = tape === RENTAL_COPY ? 'rental' : tape ? 'friday' : 'off';
    const state = tape ? `${tape.name} at ${tape.percent}%` : 'off';
    const next = nextTape(tape);
    button.title = `VHS ${state}. ${next ? 'Switch to ' + next.name : 'Turn off VHS'}`;
    button.setAttribute('aria-label', button.title);
  }

  _updateFogButton(smoke) {
    const b = this._fogBtn;
    if (!b) return;
    b.hidden = !smoke;
    b.setAttribute('aria-pressed', String(this._fogWanted));
    b.title = this._fogWanted ? 'Fog on: click to turn it off' : 'Fog off: click to turn it on';
  }

  // Compile the just-built scene's shaders before it is drawn. compileAsync
  // hands them to the browser's compiler threads (KHR_parallel_shader_compile),
  // so the page keeps running while they build; meanwhile _loop draws nothing
  // and the canvas keeps its last frame. The compile targets what the scene is
  // drawn into (the composer's buffer, or the screen for basic scenes), since
  // a program differs between the two. Resolves true unless a newer scene, or
  // a close, took over meanwhile.
  //
  // The wait for the programs is done here rather than by compileAsync: a
  // scene switched away mid-compile disposes its materials, and three's own
  // wait then reads a program that no longer exists and throws from a timer,
  // never settling. Here a disposed material counts as done, and a superseded
  // compile stops waiting.
  _readyScene() {
    const token = (this._compileToken = (this._compileToken || 0) + 1);
    this._holdRender = true;
    return Promise.resolve(this._sceneBuilt).catch(() => {}).then(() => {
      if (token !== this._compileToken || !this.scene) return null;
      const r = this.renderer, prev = r.getRenderTarget();
      let materials;
      r.setRenderTarget(this._composer && !this._sceneBasic ? this._composer.readBuffer : null);
      try { materials = r.compile(this.scene, this.camera); }
      catch { return null; }
      finally { r.setRenderTarget(prev); }
      return new Promise((resolve) => {
        const check = () => {
          if (token !== this._compileToken || !this.renderer) { resolve(); return; }
          for (const m of materials) {
            const program = r.properties.get(m).currentProgram;
            if (!program || program.isReady()) materials.delete(m);
          }
          if (materials.size === 0) resolve();
          else setTimeout(check, PROGRAM_POLL_MS);
        };
        if (r.extensions.get('KHR_parallel_shader_compile')) check();
        else setTimeout(check, PROGRAM_POLL_MS);
      });
    }).then(() => {
      if (token !== this._compileToken) return false;
      this._holdRender = false;
      return true;
    });
  }

  _setNextView(index) {
    this._nextView = index;
    const btn = this._fullscreenBtn;
    if (!btn) return;
    btn.title = ['Zoom to screen', 'View the screen from 40 cm', 'Show the computer from the side'][index];
    btn.setAttribute('aria-label', btn.title);
  }

  // Cycle the monitor fit, real viewing distance and guide overview.
  // Each destination is absolute so panning or repeated presses cannot
  // accumulate drift. The same glide keeps the camera outside the cabinet.
  zoomToScreen() {
    if (!this._modelLoaded || !this.camera || !this.controls) return;

    // Prefer the monitor glass; fall back to the whole-model bounds if the
    // screen mesh wasn't found (live screen disabled — see _wireScreen).
    let center, width, height, normal;
    const mesh = this._screenMesh;
    if (mesh) {
      mesh.updateWorldMatrix(true, false);
      const geo = mesh.geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const bb = geo.boundingBox;
      const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scale = new THREE.Vector3();
      mesh.matrixWorld.decompose(pos, quat, scale);
      // The glass is a frontal rectangle in local XY (planar UVs map X→u, Y→v),
      // so its own width/height are the local extents scaled to world, and its
      // outward face is local +Z. Using the mesh's own dims (not the world AABB)
      // keeps the fit correct even if the model is rotated off-axis.
      width  = (bb.max.x - bb.min.x) * scale.x;
      height = (bb.max.y - bb.min.y) * scale.y;
      center = bb.getCenter(new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);
      normal = new THREE.Vector3(0, 0, 1).applyQuaternion(quat).normalize();
    } else if (this._modelSphere) {
      center = this._modelSphere.center.clone();
      width = height = this._modelSphere.radius * 2;
      normal = new THREE.Vector3(0.7, 0.4, 1).normalize();
    } else {
      return;
    }

    // Face the glass from its front, wherever the camera is. The GLB's normal
    // sign isn't guaranteed, so the setup's bounds decide which side is out,
    // as for the CRT light in _applyScene.
    const setup = this._modelSphere;
    if (setup ? normal.dot(center.clone().sub(setup.center)) < 0 : normal.dot(this.camera.position.clone().sub(center)) < 0) normal.negate();
    // The monitor's cabinet, as a sphere the glide must stay outside: the
    // glass's largest ancestor still well smaller than the whole setup, with
    // 60% room so the swing keeps the cabinet well in view as it passes.
    let body = null;
    if (mesh && setup) {
      let node = mesh;
      const box = new THREE.Box3();
      while (node.parent && node.parent !== this._model && box.setFromObject(node.parent).getSize(new THREE.Vector3()).length() < setup.radius * 1.2) node = node.parent;
      body = box.setFromObject(node).getBoundingSphere(new THREE.Sphere());
      body.radius *= 1.6;
    }

    // Fit distance: the larger of the width- and height-limited pullbacks for
    // the current aspect, with a hair of margin so the glass sits inside the
    // frame rather than clipped hard at the edge.
    const vFov = (this.camera.fov * Math.PI) / 180;
    const aspect = this.camera.aspect || 1;
    const distH = (height / 2) / Math.tan(vFov / 2);
    const distW = (width / 2) / (Math.tan(vFov / 2) * aspect);
    const preset = this._nextView;
    const offset = preset === 2
      ? new THREE.Vector3().fromArray(GUIDE_VIEW).multiplyScalar(this._homeDistance)
      : normal.clone().multiplyScalar(preset === 1
        ? 0.40 / realScaleFactor(this._computerWidth)
        : Math.max(distH, distW) * 1.04);
    const dist = offset.length();
    this._setNextView((preset + 1) % 3);

    // Widen the dolly limits so the close framing isn't clamped, and pull the
    // near plane in for the tight shot.
    this.controls.minDistance = Math.min(this.controls.minDistance, dist * 0.5);
    this.controls.maxDistance = Math.max(this.controls.maxDistance, dist * 4);
    this.camera.near = Math.max(dist / 1000, 0.001);
    this.camera.updateProjectionMatrix();

    // Hold the chosen view after the glide.
    if (this.controls.autoRotate) { this.controls.autoRotate = false; this._saveAutoRotate(false); }
    // From further out than two setups' widths, the glide closes in to that
    // distance before it swings around.
    const setupWidth = this._modelBox ? Math.max(this._modelBox.max.x - this._modelBox.min.x, this._modelBox.max.z - this._modelBox.min.z) : Infinity;
    const path = screenApproach(this.camera.position, center.clone().add(offset), center, offset.normalize(), body, 2 * setupWidth);
    // A half turn around takes about twice as long as a straight glide; closing
    // in adds time for its share of the path, at most 60% more.
    const swing = 2480 + 2800 * (path.angle / Math.PI);
    const closeIn = path.segments.length > 1 ? path.ends[0] : 0;
    this._camTween = {
      path,
      fromTarget: this.controls.target.clone(),
      toTarget: center.clone(),
      t0: performance.now(),
      dur: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1
        : swing * Math.min(1.6, 1 / (1 - closeIn)),
    };
  }

  // Advance the in-flight fullscreen-framer glide (see zoomToScreen). Drives the
  // camera manually while it runs — _loop skips controls.update() so OrbitControls
  // doesn't fight it — then hands back to the controls once done (position + target
  // match, so its next update() resyncs without a jump).
  _updateCamTween() {
    const a = this._camTween;
    const k = Math.min((performance.now() - a.t0) / a.dur, 1);
    const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;   // easeInOutCubic
    bezierAt(a.path, e, this.camera.position);
    const t0 = a.fromTarget, t1 = a.toTarget, tg = this.controls.target;   // inline lerp: no boxed alpha per frame
    tg.x = t0.x + (t1.x - t0.x) * e; tg.y = t0.y + (t1.y - t0.y) * e; tg.z = t0.z + (t1.z - t0.z) * e;
    this.camera.lookAt(this.controls.target);
    if (k >= 1) {
      this._camTween = null;
      this.controls.update();   // resync the orbit state from the final pose
      this._saveCamera();       // persist the fullscreen framing as the current view
    }
  }

  _constrainCamera() {
    this._sceneGroup?.userData.cameraLimits?.constrain(this.camera.position, this.controls);
  }

  // A scene's own view (Your Room's, from where its scan stood): the camera
  // opens there and orbits only as far as it allows. Null puts back the
  // viewer's limits and leaves the camera where it is.
  _applySceneView(view) {
    const c = this.controls;
    if (!c) return;
    const d = this._orbitDefaults;
    c.minPolarAngle = 0; c.maxPolarAngle = Math.PI;
    c.minAzimuthAngle = -Infinity; c.maxAzimuthAngle = Infinity;
    if (d && this._sceneView) {
      c.minDistance = d.minDistance; c.maxDistance = d.maxDistance;
      this.camera.near = d.near;
      this.camera.updateProjectionMatrix();
    }
    this._sceneView = !!view;
    if (!view) return;
    this._camTween = null;
    c.target.fromArray(view.target);
    this.camera.position.fromArray(view.start);
    c.minPolarAngle = view.polar.min; c.maxPolarAngle = view.polar.max;
    if (view.azimuth) { c.minAzimuthAngle = view.azimuth.min; c.maxAzimuthAngle = view.azimuth.max; }
    c.minDistance = view.distance.min; c.maxDistance = view.distance.max;
    this.camera.near = Math.max(view.distance.min / 200, 0.001);
    this.camera.updateProjectionMatrix();
    c.update();
  }

  // Swap in scene `i` (mod SCENES.length): tear down the previous scene group,
  // build the new one's lights/props, set its env intensity + backdrop class,
  // and persist the choice. Safe to call before/after model load.
  _applyScene(i) {
    if (!this.scene) return;
    const n = ((i % SCENES.length) + SCENES.length) % SCENES.length;
    this._sceneIndex = n;
    try { localStorage.setItem(SCENE_KEY, SCENES[n].name); } catch { /* storage off */ }

    // Dispose the previous scene's group — geometry, materials/textures, and the
    // render-target / instanced owners _disposeObject handles (reflector, shadow
    // maps, instanced dust). Lights without shadows need no disposal.
    if (this._sceneGroup) {
      this.scene.remove(this._sceneGroup);
      this._sceneGroup.traverse((o) => this._disposeObject(o));
      this._sceneGroup = null;
    }

    const def = SCENES[n];
    // IBL: a scene may supply its own envMap(renderer) (e.g. IK+'s sunset sky);
    // default is the shared neutral RoomEnvironment PMREM.
    this.scene.environment = (def.envMap && this.renderer && def.envMap(this.renderer)) || this._envMap;
    this.scene.environmentIntensity = def.envInt;
    // Tone mapping: `tone: 'none'` renders raw,
    // `tone: 'agx'` or `'neutral'` (Khronos PBR Neutral, which keeps saturated
    // colours like the live picture) for the scenes baked in Cycles; otherwise
    // ACES. The composer's OutputPass uses the same.
    const TONES = { none: THREE.NoToneMapping, agx: THREE.AgXToneMapping, neutral: THREE.NeutralToneMapping };
    this.renderer.toneMapping = TONES[def.tone] ?? THREE.ACESFilmicToneMapping;
    // Per-scene exposure (a dusk scene dials it down for mood); default 1.05.
    this.renderer.toneMappingExposure = def.exposure || 1.05;
    // Opaque in-scene background (gradient sky) — lets the bloom composite cleanly
    // and gives reflections something to catch. A scene may instead build its own
    // sky (e.g. Synthwave's dome) and leave bg unset. Falls back to the CSS backdrop.
    this.scene.background = def.bg ? bgTexture(def.bgKey || def.css, def.bg) : null;
    // Per-scene bloom tuning.
    if (this._bloomPass && def.bloom) {
      this._bloomPass.strength = def.bloom.strength;
      this._bloomPass.radius = def.bloom.radius;
      this._bloomPass.threshold = def.bloom.threshold;
    }
    // Halation: film scatters longest in its red layer, so a bleed is white at the
    // core and warm at the edges. The five mips run widest-last, hence the ramp.
    if (this._bloomPass && Array.isArray(this._bloomPass.bloomTintColors)) {
      const t = def.halation || [[1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1]];
      this._bloomPass.bloomTintColors.forEach((v, i) => {
        const c = t[i] || t[t.length - 1];
        v.set(c[0], c[1], c[2]);
      });
    }
    // Null rather than false: _setScreenLive early-returns on an unchanged flag, so
    // a scene switch while powered off would otherwise keep the previous glass.
    this._sceneScreenOff = !!def.screenOff;
    if (!this._screenLive) this._screenLive = null;
    if (this._gradePass) {
      const u = this._gradePass.uniforms, gr = def.grade || {};
      u.uPhoto.value = 0;
      u.uAberration.value = gr.aberration ?? 0.0008;
      u.uVignette.value = gr.vignette ?? 0.24;
      u.uGrain.value = gr.grain ?? 0.025;
      u.uSplit.value = gr.split || 0;
      u.uSplitShadow.value.fromArray(gr.shadow || [1, 1, 1]);
      u.uSplitHigh.value.fromArray(gr.highlight || [1, 1, 1]);
    }
    this._syncVhs();
    const sphere = this._modelSphere || new THREE.Sphere(new THREE.Vector3(0, 0, 0), 3);
    const box = this._modelBox || new THREE.Box3(new THREE.Vector3(-3, -3, -3), new THREE.Vector3(3, 3, 3));
    // Optional atmospheric fog (e.g. golden-hour haze), scaled to the model.
    this.scene.fog = def.fog
      ? new THREE.Fog(def.fog.color, def.fog.near * sphere.radius, def.fog.far * sphere.radius)
      : null;
    // World-space CRT dimensions and outward direction, so a scene can treat
    // the live glass as an area emitter rather than an omnidirectional point.
    let screen = null;
    if (this._screenMesh) {
      const mesh = this._screenMesh;
      mesh.updateWorldMatrix(true, false);
      const geo = mesh.geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const bb = geo.boundingBox;
      const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scale = new THREE.Vector3();
      mesh.matrixWorld.decompose(pos, quat, scale);
      const center = bb.getCenter(new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);
      const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(quat).normalize();
      // The setup's bounds identify the outside even if a model revision flips
      // the glass winding/local normal.
      if (normal.dot(center.clone().sub(sphere.center)) < 0) normal.negate();
      screen = {
        center, normal,
        width: (bb.max.x - bb.min.x) * Math.abs(scale.x),
        height: (bb.max.y - bb.min.y) * Math.abs(scale.y),
      };
    }
    // Contact shadows and depth of field, sized to the model. `ao.radius` and
    // `dof.aperture` are per model radius; `dof.maxblur` is a fraction of the frame.
    const depthEffects = this._plan().extras && (!def.largeDepthOnly || wantsLargeModels());
    if (this._aoPass) {
      this._aoPass.enabled = !!def.ao && depthEffects;
      if (this._aoPass.enabled) {
        this._aoPass.updateGtaoMaterial({ radius: def.ao.radius * sphere.radius, distanceExponent: def.ao.distanceExponent ?? 1, thickness: (def.ao.thickness ?? 1) * sphere.radius, scale: 1, samples: def.ao.samples ?? 16 });
        this._aoPass.blendIntensity = def.ao.intensity ?? 1;
      }
    }
    this._dofPass?.configure(depthEffects ? def.dof : null, sphere.radius);
    // Smoke in the beam: the scene puts its SpotLight in g.userData.volumeLight
    // once it has one, and _loop runs the pass from then on, unless the fog
    // switch is off. The scene's stand-in (g.userData.fogStandIn) shows instead.
    const smoke = this._smokeAllowed(def);
    this._sceneVolume = smoke && this._fogWanted;
    this._volPass?.detach();
    this._guard.reset();   // scenes differ in cost: this one is watched afresh
    if (smoke) this._volPass.configure(def.volume, sphere.radius, box.min.y);
    this._updateFogButton(smoke);
    const g = new THREE.Group();
    // A scene that loads its contents (Bedroom 1984) returns a
    // promise that settles once they are in; _readyScene waits for it.
    // `volume` tells it whether the smoke pass can run, `smoke` whether it runs
    // now (the fog switch), and `lowPower` whether to keep costly extras off.
    this._sceneBuilt = def.build(g, {
      sphere, box, screen, volume: smoke, smoke: this._sceneVolume,
      lowPower: _lowPowerDevice(), model: this._model, renderer: this.renderer,
      liveGlass: this._liveMaterial, offGlass: this._offMaterial,
      camera: this.camera, photo: this._gradePass?.uniforms.uPhoto,
    });
    this.scene.add(g);
    this._sceneGroup = g;
    for (const sync of this._effects) sync(g.userData);
    this._applySceneQuality();
    this._applySceneView(def.view ? def.view() : null);
    this._constrainCamera();
    this._sceneAnimate = def.animate || null;
    this._sceneBasic = !!def.basic;   // basic scenes render without the post pipeline
    this._shadowCache = (def.staticShadows || g.userData.staticShadows) ? new ShadowCache(this.scene) : null;
    this._shadowThrottle = !this._shadowCache && def.shadowHz ? new ShadowThrottle(def.shadowHz) : null;
    this.renderer.shadowMap.autoUpdate = !this._shadowCache && !this._shadowThrottle;
    this.renderer.shadowMap.needsUpdate = true;

    for (const s of SCENES) this.overlay.classList.remove(s.css);
    this.overlay.classList.add(def.css);
    if (this._sceneBtn) this._sceneBtn.title = `Scene: ${def.name} — click to change`;

    // Freshly built: make _loop's busy-exit wait for a couple of rendered frames
    // (first shader compile + composite) before resuming the machine.
    this._sceneReadyFrames = 0;
  }

  // Find the 1702 monitor's CRT surface (material "monitor_screen") and swap it
  // for an unlit material whose map is a DataTexture we refill from the live
  // emulator framebuffer each frame — so the running C64 shows ON the modelled
  // TV. Unlit (MeshBasicMaterial) + toneMapped:false so the screen reads as a
  // self-emitting CRT at the true VIC palette, untouched by the scene's neon
  // lights or ACES tone mapping. Nearest filtering keeps the chunky C64 pixels.
  _wireScreen(root) {
    let screenMesh = null;
    root.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (mats.some((m) => m && m.name === 'monitor_screen')) screenMesh = o;
    });
    if (!screenMesh) {
      console.warn('ModelViewer: "monitor_screen" material not found — live screen disabled.');
      return;
    }

    // The mesh ships a rotated, partial-atlas UV set for the glass, which fought
    // orientation/aspect. Recompute clean planar UVs straight from the glass
    // geometry: local X → u (left→right), Y → v (bottom→top). The glass is an
    // almost-flat frontal rectangle, so this projects the framebuffer onto it
    // undistorted, upright, covering the whole glass at its native ~4:3 aspect —
    // no texture rotation / repeat / offset needed.
    const geo = screenMesh.geometry;
    const pos = geo.attributes.position;
    let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      if (x < xmin) xmin = x; if (x > xmax) xmax = x;
      if (y < ymin) ymin = y; if (y > ymax) ymax = y;
    }
    const wx = (xmax - xmin) || 1, hy = (ymax - ymin) || 1;
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uv[i * 2]     = (pos.getX(i) - xmin) / wx;
      uv[i * 2 + 1] = (pos.getY(i) - ymin) / hy;
    }
    // Keep the mesh's ORIGINAL UVs — the stock glass material samples an atlas
    // through them, so we must restore them (alongside the material) whenever we
    // revert to the untouched monitor. Only the live feed uses the planar UVs.
    this._screenGeo = geo;
    this._origUV = geo.attributes.uv;
    this._planarUV = new THREE.BufferAttribute(uv, 2);

    const W = 384, H = 272;   // vic2 CANVAS_W × CANVAS_H
    const tex = new THREE.DataTexture(new Uint8Array(W * H * 4), W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.colorSpace = THREE.SRGBColorSpace;   // framebuffer bytes are sRGB
    tex.magFilter = THREE.NearestFilter;     // chunky C64 pixels up close
    // Nearest minification point-samples: a 1px font stem hits a device pixel or
    // misses, and which way it falls moves with the camera, so text crawls.
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    if (this.renderer && this.renderer.capabilities) {
      tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    }
    tex.flipY = true;                        // framebuffer row 0 (picture top) → texture v=1 (glass top)
    tex.needsUpdate = true;

    const liveMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
    // CRT effect for the powered-on screen: horizontal scanlines + a soft corner
    // vignette, injected into the final fragment colour. Done via onBeforeCompile
    // (not a raw ShaderMaterial) so three still handles the framebuffer's sRGB
    // decode/encode — we only modulate the output. Applied to the LIVE material
    // only, so it shows exactly when powered on; the stock glass stays untouched.
    liveMat.userData.neon = { value: false };
    liveMat.userData.sunset = { value: 0 };
    liveMat.onBeforeCompile = (shader) => {
      shader.uniforms.uNeon = liveMat.userData.neon;
      shader.uniforms.uSunset = liveMat.userData.sunset;
      shader.vertexShader = 'varying float vGlassAngle;\n' + shader.vertexShader
        .replace('#include <project_vertex>', `
          #include <project_vertex>
          vGlassAngle = normalize(mvPosition.xyz).x;`);
      shader.uniforms.uScanCount = { value: 272.0 };  // one line per C64 raster
      shader.uniforms.uScanDepth = { value: 0.28 };   // scanline darkness
      shader.uniforms.uVignette  = { value: 0.30 };   // corner falloff
      shader.uniforms.uGain      = { value: 1.12 };    // compensate the average dimming
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', `
          uniform bool uNeon;
          uniform float uSunset;
          varying float vGlassAngle;
          uniform float uScanCount;
          uniform float uScanDepth;
          uniform float uVignette;
          uniform float uGain;
          void main() {`)
        .replace('#include <colorspace_fragment>', `
          #include <colorspace_fragment>
          {
            float scan = 0.5 + 0.5 * cos( vMapUv.y * uScanCount * 6.2831853 );
            // Under ~2 device pixels a period the cosine aliases into moire that
            // swims with the camera, so fade out near Nyquist (fwidth = UV per pixel).
            float fade = 1.0 - smoothstep( 0.25, 0.5, fwidth( vMapUv.y ) * uScanCount );
            float lines = 1.0 - uScanDepth * scan * fade;
            vec2 vc = vMapUv - 0.5;
            float vig = clamp( 1.0 - uVignette * dot( vc, vc ) * 4.0, 0.0, 1.0 );
            // uGain undoes the scanlines' dimming, so it retreats with them.
            // Capped at 1.0: scenes set their bloom threshold there, so the
            // picture's whites stay crisp instead of glowing mid-screen.
            gl_FragColor.rgb = min( gl_FragColor.rgb * lines * vig * mix( 1.0, uGain, fade ), vec3( 1.0 ) );
            if (uSunset > 0.) {
              float side = smoothstep(.32,.51,abs(vc.x + vGlassAngle*.12));
              float streak = 1.-smoothstep(.0,.24,abs(vc.y-.11-vGlassAngle*.31));
              gl_FragColor.rgb += vec3(.085,.046,.018)*side*streak*uSunset;
            }
            if (uNeon) {
              float rim = abs(vc.x) + vc.y * vc.y * .16;
              vec3 tint = vc.x < 0. ? vec3(1.,.05,.29) : vec3(.02,.76,1.);
              gl_FragColor.rgb = mix(gl_FragColor.rgb, tint, .085 * smoothstep(.456,.52,rim));
            }
          }
        `);
    };

    // Keep the original screen material so we can restore the untouched monitor
    // when the machine is powered off (the live feed is swapped in only while the
    // C64 is running — see _updateScreen).
    this._screenMesh = screenMesh;
    if (Array.isArray(screenMesh.material)) {
      this._screenMatIndex = screenMesh.material.findIndex((m) => m && m.name === 'monitor_screen');
      this._origMaterial = screenMesh.material.slice();
    } else {
      this._screenMatIndex = -1;
      this._origMaterial = screenMesh.material;
    }
    this._liveMaterial = liveMat;
    // The model's stock glass is a pale grey that reads as a lit screen in a dark
    // room. A scene can ask for a dead tube instead (`screenOff`): near-black, but
    // still glossy, so it stays glass rather than becoming a hole.
    this._offMaterial = new THREE.MeshStandardMaterial({
      name: 'monitor_screen_off', color: 0x05060a, roughness: 0.22, metalness: 0,
    });
    this._screenTex = tex;
    this._screenDataRef = null;
    this._screenLive = false;   // starts on the original (untouched) glass
  }

  // Swap the glass between the live-feed material and the model's original one.
  // The UVs swap in lockstep: the live feed uses the planar UVs, the stock glass
  // its original atlas UVs — restoring both leaves the powered-off monitor exactly
  // as the model shipped it.
  _setScreenLive(live) {
    if (!this._screenMesh || this._screenLive === live) return;
    this._screenLive = live;
    if (this._screenGeo && this._origUV && this._planarUV) {
      this._screenGeo.setAttribute('uv', live ? this._planarUV : this._origUV);
    }
    const off = this._sceneScreenOff && this._offMaterial;
    if (this._screenMatIndex >= 0) {
      const arr = this._screenMesh.material.slice();
      arr[this._screenMatIndex] = live ? this._liveMaterial
        : (off || this._origMaterial[this._screenMatIndex]);
      this._screenMesh.material = arr;
    } else {
      this._screenMesh.material = live ? this._liveMaterial : (off || this._origMaterial);
    }
  }

  // Push the current emulator frame into the CRT texture. The framebuffer array
  // is replaced whenever the machine is re-created (power / reset), so re-point
  // the texture at the new buffer only when the reference actually changes.
  // The same buffer re-uploads only when the provider's serial says it holds a
  // new picture: the view draws at display rate, the machine at 50 Hz, and a
  // paused machine not at all. When the machine is powered off the provider
  // returns null, and we restore the original glass.
  _updateScreen(time = 0) {
    // Only touch the CRT texture while the viewer is actually on screen. The
    // render loop already only runs while open, so this is belt-and-suspenders:
    // no framebuffer upload happens when hidden.
    if (!this.running) return;
    const tex = this._screenTex;
    if (!tex || !this.screenProvider) return;
    const src = this.screenProvider();
    if (!src || !src.data) {
      this._screenLight.active = false;
      this._setScreenLive(false);
      return;
    }   // powered off → untouched monitor
    this._setScreenLive(true);
    const repointed = src.data !== this._screenDataRef;
    if (repointed) {
      this._screenDataRef = src.data;
      const data = src.data instanceof Uint8Array
        ? src.data
        : new Uint8Array(src.data.buffer, src.data.byteOffset, src.data.byteLength);
      tex.image = { data, width: src.width, height: src.height };
    }
    if (repointed || src.serial === undefined || src.serial !== this._screenSerial) {
      this._screenSerial = src.serial;
      tex.needsUpdate = true;
    }
    // Lighting reacts at 10 Hz; sampling a fixed 16×12 grid in linear light is
    // enough to follow scene colour without scanning 104k pixels per RAF.
    if (time - this._screenLightSampleAt >= 100) {
      sampleScreenLight(src.data, src.width, src.height, this._screenLight);
      this._screenLightSampleAt = time;
    }
  }

  _setLoading(text) {
    if (!this.loadingEl) return;
    if (text == null) { this.loadingEl.style.display = 'none'; return; }
    this.loadingEl.textContent = text;
    this.loadingEl.style.display = 'block';
  }

  _onResize() {
    if (!this.renderer || !this.camera) return;   // camera is null while closed (renderer now persists)
    // three owns the framebuffer size while presenting in VR; calling setSize
    // then warns "Can't change size while VR device is presenting".
    if (this.renderer.xr && this.renderer.xr.isPresenting) return;
    if (this._busy) this._lastResizeFrame = this._framesSinceOpen;   // keep paused until resizes settle
    const w = window.innerWidth;
    const h = window.innerHeight;
    this._guard.resize(w, h, window.devicePixelRatio || 1);
    // The pixel ratio follows the window too: a larger one may no longer fit
    // the pixel budget at the display's ratio (virtual-quality.js).
    const ratio = this._pixelRatio();
    if (ratio !== this.renderer.getPixelRatio()) {
      this.renderer.setPixelRatio(ratio);
      if (this._composer) this._composer.setPixelRatio(ratio);
    }
    // updateStyle=false: the CSS keeps the canvas at 100%×100% of the overlay;
    // the drawing buffer tracks the viewport (× the pixel ratio) for crispness.
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this._composer) this._composer.setSize(w, h);
  }

  _loop(time, frame) {
    if (!this.running) return;
    // In a headset session the XR frame drives the machine too, before the
    // view, so the screen shows the frame just made (see drivesMachine).
    if (this._frameDriver && this._frameDriver.tick && this.renderer.xr.isPresenting) this._frameDriver.tick(performance.now());
    // Time since the previous frame. The camera moves by it, so its speed is
    // the same on a 60 Hz and a 120 Hz display. A first frame counts as a
    // sixtieth of a second, and a long gap as a tenth at most.
    const last = this._lastFrameAt;
    this._lastFrameAt = time;
    const elapsed = last > 0 ? time - last : -1;
    const dt = elapsed < 0 ? 1 / 60 : Math.min(elapsed, 100) / 1000;
    this._updateScreen(time);        // live emulator frame → CRT texture + sampled spill colour
    const powered = !!(this.powerProvider && this.powerProvider());
    const driveOn = !!(this.driveActiveProvider && this.driveActiveProvider());
    if (this._leds.length) {   // ramp each LED's emissive from its signal (power / drive-activity)
      for (let i = 0; i < this._leds.length; i++) { const l = this._leds[i]; l.mat.emissiveIntensity = ((l.source === 'drive' ? driveOn : powered) ? l.on : 0); }   // indexed: no per-frame iterator alloc
    }
    if (this._keycap) this._keycap.update();   // [removable prototype] RETURN keycap
    const t = performance.now() * 0.001;
    if (this._ar) {
      // The AR scene owns placement, its shadow map and its glow; the hidden
      // Virtual Breadbin scene neither animates nor asks for shadow updates.
      this._ar.frame(time, frame, powered);
    } else {
      if (this._sceneAnimate) this._sceneAnimate(this._sceneGroup, t, powered, this._screenLight, driveOn);
      if (this._shadowCache && this._shadowCache.update()) this.renderer.shadowMap.needsUpdate = true;
      else if (this._shadowThrottle && this._shadowThrottle.update(t)) this.renderer.shadowMap.needsUpdate = true;
    }
    const presenting = this.renderer.xr.isPresenting;
    // Desktop view: a fullscreen-framer glide (if running) drives the camera and
    // suppresses OrbitControls' own update for its duration; otherwise controls
    // apply damping + autoRotate. Head tracking owns the VR view.
    if (!presenting) {
      if (this._camTween) this._updateCamTween();
      else this.controls.update(dt);
      this._constrainCamera();
    }
    if (!presenting && !this._holdRender) this._sceneGroup?.userData.reflection?.prerender(this.renderer, this.scene, this.camera);
    if (this._holdRender && !presenting) {
      // The next scene's shaders are compiling (_readyScene): draw nothing, so
      // the canvas keeps its last frame and no draw waits on a compile.
    } else if (presenting) {
      // WebXR renders per-eye to the XR framebuffer; EffectComposer isn't
      // XR-compatible, so VR always uses a plain render (no bloom/grade).
      this.renderer.render(this.scene, this.camera);
    } else if (this._composer && !this._sceneBasic) {
      if (this._gradePass) this._gradePass.uniforms.uTime.value = t;
      if (this._sceneVolume) {
        const light = this._sceneGroup?.userData.volumeLight || null;
        this._volPass.light = light; this._volPass.enabled = !!light;
        this._volPass.screen = this._sceneGroup?.userData.crtGlow || null;   // the screen lights the smoke too
      }
      // Focus follows the orbit target: whatever the view turns around is sharp.
      this._dofPass?.track(this.controls.target);
      this._composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);   // basic scenes: plain, no bloom/grade
    }

    // Resume the machine only once the scene is fully ready: the model is loaded,
    // the just-built scene has rendered ≥2 frames (so its first shader compile +
    // composite happens while paused), and the transition's resizes have settled
    // (fullscreen enter reallocates GL buffers — a stall we stay paused through).
    // Scene-ready frames are counted ONLY after the model loads, so a slow first-
    // time download keeps the machine paused instead of resuming mid-load. The
    // cap is a post-load safety net; closing the viewer always resumes anyway.
    if (this._busy) {
      this._framesSinceOpen++;
      if (this._modelLoaded && !this._holdRender) this._sceneReadyFrames++;
      const resizeSettled = (this._framesSinceOpen - this._lastResizeFrame) >= 2;
      const ready = this._modelLoaded && this._sceneReadyFrames >= 2 && resizeSettled;
      if (ready || this._sceneReadyFrames >= 180) this._exitBusy();
    } else if (this._guardOn && elapsed >= 0 && this._modelLoaded && !this._holdRender && !presenting) {
      // A drawn frame of a settled scene: what the quality guard judges.
      this._noteFrame(elapsed);
    }
  }

  // ── Studio mode ───────────────────────────────────────────────────────────
  // Strips the viewer to the scene and the C64 READY. logo — no hint, no credit,
  // no buttons, no mouse pointer — for screenshots and video. Everything hidden is CSS-only
  // (.studio on the overlay), so the render loop, the camera and the live screen
  // texture all carry on untouched.
  //
  // The shortcut is the only way in and out: Escape keeps its usual job of
  // closing the viewer, in Studio mode or out of it, and takes no layer of its own.
  // Remembered across opens, like the scene and the idle spin: `_studioWanted` is
  // the preference, the .studio class is only how an OPEN viewer shows it. close()
  // strips the class without touching the preference, so the next open comes back
  // the way it was left.
  isStudio() { return !!this.overlay?.classList.contains('studio'); }

  setStudio(on) {
    this._studioWanted = !!on;
    try { localStorage.setItem(STUDIO_KEY, on ? '1' : '0'); } catch { /* storage off */ }
    this._applyStudio(on);
  }

  toggleStudio() { this.setStudio(!this.isStudio()); }

  _applyStudio(on) {
    if (!this.overlay || this.isStudio() === !!on) return;
    // A control that is about to be display:none must not keep focus — the same
    // a11y rule close() follows when it hides the overlay.
    if (on) this._viewerControls.closeRack();
    if (on && this.overlay.contains(document.activeElement)) document.activeElement.blur();
    this.overlay.classList.toggle('studio', !!on);
  }

  // ── Public API ───────────────────────────────────────────────────────────
  open() {
    // Escape closes the overlay, via the shared stack rather than a listener of
    // its own: while this is up it IS the topmost layer, which a bubble-phase
    // handler could never express.
    this._escapeLayer ??= { close: () => this.close(), isOpen: () => this.isOpen() };
    pushEscapeLayer(this._escapeLayer);
    // Where focus was, to give it back on close (the BREADBIN button, from the keyboard).
    this._opener = document.activeElement;
    this._applyStudio(this._studioWanted);   // Studio mode, if that's how it was left
    if (this.onShow) this.onShow();
    // Pause + mute the machine up front: GL init, model load, scene build and the
    // first-frame shader compile all block the main thread; a running machine would
    // underrun the SID ring during that stall. _loop resumes once it's on screen.
    this._enterBusy();
    try {
      this._initGL();
    } catch (err) {
      console.warn('ModelViewer: WebGL unavailable — 3D view disabled.', err);
      this.supported = false;
    }
    this._touchControlsHome =
      hostTouchControls(this.touchControls, this.overlay) || this._touchControlsHome;
    this.overlay.hidden = false;
    this.overlay.setAttribute('aria-hidden', 'false');
    this._viewerControls.start();
    // Go true fullscreen (fills the whole screen, past the browser chrome), like
    // the emulator's own fullscreen mode. Called inside the double-click gesture
    // so the request is allowed; falls back to the CSS full-viewport overlay if
    // the browser refuses. The fullscreenchange handler closes the viewer on exit.
    if (this.overlay.requestFullscreen) this.overlay.requestFullscreen().catch(() => {});
    if (!this.supported) { this._setLoading('3D VIEW UNAVAILABLE'); this._exitBusy(); return; }

    this._loadModel();
    this._onResize();
    window.addEventListener('resize', this._onResize);
    this._startLoop();
  }

  close() {
    // The .studio class belongs to an OPEN viewer: drop it whichever way the close
    // arrived — ✕, Escape, or the browser leaving fullscreen. The preference
    // behind it survives, and open() reapplies it.
    this._applyStudio(false);
    if (this._escapeLayer) popEscapeLayer(this._escapeLayer);
    if (this.overlay.hidden) return;   // idempotent — ✕, Esc, and fullscreenchange can all call this
    this._viewerControls.stop();
    this._pendingScene = null;          // a scene still loading is not switched to after a reopen
    this._roomPicking = false;
    this._compileToken = (this._compileToken || 0) + 1;   // drop a compile still in flight
    this._holdRender = false;
    clearTimeout(this._sceneLabelTimer); this._sceneLabelShown = false;
    this._camTween = null;             // drop any in-flight fullscreen-framer glide
    if (this._xrSession) {
      // AR's scene changes are undone now, while the scene still exists.
      this._endAr();
      try { this._xrSession.end(); } catch { /* ignore */ }
      this._xrSession = null;
      // sessionend → _onXrEnd fires on a LATER tick, so restore the desktop camera
      // NOW: otherwise the _saveCamera() below persists the headset pose three left
      // in this.camera as the saved 3D view.
      this._restorePreVrCamera();
    }
    // Pause + mute across the teardown too (exit-fullscreen + the page reflow
    // stall the main thread the same way the open transition does).
    this._enterBusy();
    this._saveCamera();   // persist the final view (catches auto-rotate drift too)
    // Move focus out before hiding: a focused descendant under aria-hidden is an
    // a11y error ("Blocked aria-hidden … descendant retained focus").
    if (this.overlay.contains(document.activeElement)) document.activeElement.blur();
    this.overlay.hidden = true;
    this.overlay.setAttribute('aria-hidden', 'true');
    // Give focus back to where it was, now and again once fullscreen has gone
    // (leaving fullscreen drops focus to the page).
    const opener = this._opener;
    this._opener = null;
    const giveBack = () => {
      if (opener?.isConnected && opener !== document.body && !this.overlay.contains(opener)
        && (document.activeElement === document.body || !document.activeElement)) opener.focus({ preventScroll: true });
    };
    giveBack();
    if (document.fullscreenElement) document.addEventListener('fullscreenchange', giveBack, { once: true });
    restoreTouchControls(this.touchControls, this._touchControlsHome);
    this._touchControlsHome = null;
    // Leave native fullscreen if we're still the fullscreen element (i.e. closed
    // via the ✕ rather than by the browser exiting fullscreen itself).
    if (document.fullscreenElement === this.overlay && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
    window.removeEventListener('resize', this._onResize);
    this._stopLoop();
    // Free everything from memory (the 4K model alone is ~95 MB / a lot of VRAM);
    // open() rebuilds from scratch. Done while paused (busy), so the disposal
    // stall can't jerk the audio.
    this._teardownGL();
    this._scheduleBusyExit();   // resume once the reflow settles (loop is stopped now)
    if (this.onHide) this.onHide();
  }

  // Dispose the per-open scene, model and post-pipeline, and reset state so the
  // next open() rebuilds them. The WebGLRenderer + its GL context are kept and
  // reused, so everything the open allocated is freed explicitly here: geometry,
  // materials and their textures, per-pass render targets, reflector/shadow-map
  // render targets, and instanced buffers. Shared resources (the _envMap and the
  // module-cached scene textures, tagged _shared) are left intact.
  _teardownGL() {
    if (!this.renderer) return;
    // The screen mesh swaps its uv attribute between the stock (_origUV) and the
    // live-feed (_planarUV) buffers; geometry.dispose() only frees the attribute
    // present when it fires, so re-attach both (as uv + uv1) first — dispose then
    // frees both GPU buffers (keyed by attribute object, not by slot name).
    if (this._screenGeo && this._origUV && this._planarUV) {
      this._screenGeo.setAttribute('uv', this._origUV);
      this._screenGeo.setAttribute('uv1', this._planarUV);
    }
    if (this.scene) {
      this.scene.traverse((o) => this._disposeObject(o));
      // scene.environment is the shared _envMap (baked once) and scene.background
      // is a shared cached gradient — just detach, never dispose them here.
      this.scene.environment = null;
      this.scene.background = null;
    }
    // EffectComposer.dispose() frees only its two ping-pong targets — NOT the
    // passes it owns — so free each pass's render targets/materials first (bloom
    // mip-chain, SMAA targets + lookup textures, grade/output pass materials).
    if (this._composer) {
      if (Array.isArray(this._composer.passes)) {
        this._composer.passes.forEach((p) => { if (p && typeof p.dispose === 'function') p.dispose(); });
      }
      if (typeof this._composer.dispose === 'function') this._composer.dispose();
    }
    if (this.controls && typeof this.controls.dispose === 'function') this.controls.dispose();
    // Both screen materials + the live texture. The traverse above only disposes
    // whichever material is CURRENTLY on the screen mesh; the detached one would
    // otherwise leak its textures. EITHER can be the detached one: the scene is
    // opened both while the C64 runs (live feed shown, stock glass detached) AND
    // while powered off (stock glass shown, live feed detached — e.g. viewing the
    // model, then double-clicking to power on). So dispose both unconditionally.
    for (const mm of [this._liveMaterial, this._origMaterial, this._offMaterial]) {
      if (Array.isArray(mm)) mm.forEach((m) => this._disposeMaterial(m));
      else this._disposeMaterial(mm);
    }
    if (this._screenTex && typeof this._screenTex.dispose === 'function') this._screenTex.dispose();
    // Keep this.renderer + its canvas alive for the next open. Stop the loop and
    // release cached programs/render-lists that referenced the torn-down scene.
    this.renderer.setAnimationLoop(null);
    if (this.renderer.renderLists && typeof this.renderer.renderLists.dispose === 'function') this.renderer.renderLists.dispose();

    // Drop every per-open reference so the model's geometry/texture data can be GC'd.
    this.scene = this.camera = this.controls = null;
    this._composer = this._bloomPass = this._gradePass = this._aoPass = this._dofPass = this._volPass = null;
    this._model = this._sceneGroup = this._sceneAnimate = null;
    this._shadowCache = this._shadowThrottle = null;
    this._modelSphere = this._modelBox = null;
    this._offMaterial = null;
    this._screenTex = this._screenDataRef = this._screenMesh = this._screenGeo = null;
    this._liveMaterial = this._origMaterial = this._origUV = this._planarUV = null;
    this._screenLive = false;
    this._screenLight.active = false;
    this._screenLightSampleAt = -Infinity;
    this._keycap = null;
    this._leds = [];   // materials freed by the scene traverse above; re-wired on reopen
    this._rig = this._preVr = this._xrFill = null;   // VR-only refs; rebuilt on next entry
    this._ar = this._arStarting = null;
    this._xrPending = false;                          // clear any in-flight-request latch
    this._glReady = false; this._modelLoaded = false; this._loading = false;
  }

  isOpen() { return this.overlay && !this.overlay.hidden; }
}
