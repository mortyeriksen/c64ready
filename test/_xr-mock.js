// A mock WebXR device for the Virtual Breadbin AR browser tests, installed into a
// page with `context.addInitScript(mockXr, mode)`: it runs in the page, so it
// may use nothing from this module's scope.
//
// A WebXR device offering immersive-ar, enough for three.js's WebXRManager
// and for virtual-ar.js: a viewer at the origin, a hit at (0, -0.5, -1) (a desk
// in front, below the eyes), anchors that track, input sources on demand.
// `mode` is 'phone' (screen-space, DOM overlay) or 'headset' (world-space).
export function mockXr(mode) {
  // `xrMock.hit` moves the hit (null: the hit test finds nothing); anchors
  // report at `xrMock.anchorAt` (the device's choice, e.g. a plane's origin)
  // plus `xrMock.drift`. `xrMock.pitch` tilts the viewer about X, in radians
  // (negative looks down).
  const HIT = { x: 0, y: -0.5, z: -1 };
  const poseAt = (p) => {
    const matrix = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, p.x, p.y, p.z, 1]);
    const inverse = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -p.x, -p.y, -p.z, 1]);
    return { transform: { position: { ...p, w: 1 }, orientation: { x: 0, y: 0, z: 0, w: 1 }, matrix, inverse: { matrix: inverse } } };
  };
  const proj = (() => {
    const f = 1 / Math.tan(Math.PI / 6), a = innerWidth / innerHeight, n = 0.02, fa = 50;
    return new Float32Array([f / a, 0, 0, 0, 0, f, 0, 0, 0, 0, (fa + n) / (n - fa), -1, 0, 0, (2 * fa * n) / (n - fa), 0]);
  })();
  window.__xrProj = proj;   // the view projection, for a test to check against
  // A binding for the room's reflection cube map only: without
  // createProjectionLayer, three keeps the XRWebGLLayer path.
  window.XRWebGLBinding = class {
    constructor(session, gl) { this.gl = gl; }
    getReflectionCubeMap() { return window.xrMock.cube ? window.xrMock.makeCube(this.gl, window.xrMock.cube) : null; }
    getCameraImage(camera) { return window.xrMock.cameraImage(this.gl, camera); }
  };
  window.XRWebGLLayer = class {
    constructor(session, gl) { this.framebuffer = null; this.framebufferWidth = gl.drawingBufferWidth; this.framebufferHeight = gl.drawingBufferHeight; this.ignoreDepthValues = true; }
    getViewport() { return { x: 0, y: 0, width: this.framebufferWidth, height: this.framebufferHeight }; }
    static getNativeFramebufferScaleFactor() { return 1; }
  };
  window.XRRigidTransform = class { constructor(position) { this.position = position; } };
  window.XRRay = class { constructor(origin, direction) { this.origin = origin; this.direction = direction; } };
  for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) if (C) C.prototype.makeXRCompatible = () => Promise.resolve();

  // Page animation frames can be held, as a headset may do while presenting.
  const realRaf = window.requestAnimationFrame.bind(window), realCancel = window.cancelAnimationFrame.bind(window);
  let held = new Map(), heldId = 1e9;
  window.xrMock = { frozen: false, session: null, frames: 0, scale: null, hit: { ...HIT }, anchorAt: null, drift: { x: 0, y: 0, z: 0 }, light: false, cube: null, cubes: [],
    camera: null, viewer: { x: 0, y: 0, z: 0 }, pitch: 0, camTex: null };
  // The camera image: the top half of the picture red, the bottom half blue.
  // GL rows run from the bottom, so the blue rows go in first. One texture,
  // reused each frame, as a runtime may.
  window.xrMock.cameraImage = (gl, camera) => {
    if (window.xrMock.camTex) return window.xrMock.camTex;
    const { width: w, height: h } = camera, px = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, top = y >= h / 2;
      px[i] = top ? 230 : 20; px[i + 1] = 20; px[i + 2] = top ? 20 : 230; px[i + 3] = 255;
    }
    // Uploaded as given: three leaves its own unpack flips set, so they are
    // turned off here and put back after.
    const prev = gl.getParameter(gl.TEXTURE_BINDING_2D), tex = gl.createTexture();
    const flip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL), premul = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.bindTexture(gl.TEXTURE_2D, prev);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premul);
    window.xrMock.camTex = tex;
    return tex;
  };
  // A 16 px sRGB cube of one colour, as a runtime's reflection map. The page's
  // cube binding is put back, so three's texture-state cache stays true.
  window.xrMock.makeCube = (gl, rgb) => {
    const prev = gl.getParameter(gl.TEXTURE_BINDING_CUBE_MAP), tex = gl.createTexture(), px = new Uint8Array(16 * 16 * 4);
    for (let i = 0; i < px.length; i += 4) { px[i] = rgb[0]; px[i + 1] = rgb[1]; px[i + 2] = rgb[2]; px[i + 3] = 255; }
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
    for (let f = 0; f < 6; f++) gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, 0, gl.SRGB8_ALPHA8, 16, 16, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, prev);
    window.xrMock.cubes.push(tex);
    return tex;
  };
  window.requestAnimationFrame = (cb) => { if (!window.xrMock.frozen) return realRaf(cb); const id = heldId++; held.set(id, cb); return id; };
  window.cancelAnimationFrame = (id) => { if (held.delete(id)) return; realCancel(id); };
  window.xrMock.thaw = () => { window.xrMock.frozen = false; const cbs = [...held.values()]; held = new Map(); for (const cb of cbs) realRaf(cb); };

  const makeSession = (init) => {
    const s = new EventTarget();
    const anchors = new Set();
    let cbs = new Map(), nextId = 1, timer = null, lastFrame = null;
    const features = ['hit-test', 'anchors', 'local'];
    if (mode === 'phone' && init.domOverlay) features.push('dom-overlay');
    if (window.xrMock.light) features.push('light-estimation');
    if (window.xrMock.camera && init.optionalFeatures?.includes('camera-access')) features.push('camera-access');
    // Depth the page reads (`xrMock.depth`), as an Android phone gives it.
    const cpuDepth = !!window.xrMock.depth && init.optionalFeatures?.includes('depth-sensing') && init.depthSensing?.usagePreference?.[0] === 'cpu-optimized';
    if (cpuDepth) features.push('depth-sensing');
    Object.assign(s, {
      enabledFeatures: features,
      depthUsage: cpuDepth ? 'cpu-optimized' : undefined,
      interactionMode: mode === 'phone' ? 'screen-space' : 'world-space',
      domOverlayState: mode === 'phone' && init.domOverlay ? { type: 'screen' } : null,
      environmentBlendMode: 'alpha-blend',
      preferredReflectionFormat: 'srgba8',
      requestLightProbe(opts) {
        if (!features.includes('light-estimation')) return Promise.reject(new DOMException('light', 'NotSupportedError'));
        window.xrMock.probeOpts = opts || null;
        window.xrMock.probe = new EventTarget();
        return Promise.resolve(window.xrMock.probe);
      },
      frameRate: 60,
      inputSources: [],
      renderState: { baseLayer: null, depthNear: 0.1, depthFar: 1000 },
      ended: false,
      updateRenderState(o) { Object.assign(this.renderState, o); },
      requestReferenceSpace(type) { return Promise.resolve({ type }); },
      // A runtime that knows planes and points but not meshes, as a phone.
      requestHitTestSource(opts) {
        if (opts.entityTypes?.includes('mesh')) return Promise.reject(new DOMException('mesh', 'NotSupportedError'));
        (window.xrMock.hitTypes ||= []).push(opts.entityTypes || null);
        return Promise.resolve({ space: opts.space, offsetRay: opts.offsetRay || null, cancel() { this.cancelled = true; } });
      },
      requestAnimationFrame(cb) { const id = nextId++; cbs.set(id, cb); return id; },
      cancelAnimationFrame(id) { cbs.delete(id); },
      end() {
        if (this.ended) return Promise.resolve();
        this.ended = true; clearInterval(timer);
        setTimeout(() => this.dispatchEvent(new Event('end')), 0);
        return Promise.resolve();
      },
      // Test helpers.
      lastFrame: () => lastFrame,
      addInput(input) { this.inputSources = [...this.inputSources, input]; const e = new Event('inputsourceschange'); e.added = [input]; e.removed = []; this.dispatchEvent(e); },
      fire(type, inputSource) { const e = new Event(type); e.inputSource = inputSource; e.frame = lastFrame; this.dispatchEvent(e); },
    });
    const makeAnchor = (p) => {
      const at = window.xrMock.anchorAt || p;
      const a = { anchorSpace: { anchor: true, at }, delete() { anchors.delete(a); } };
      anchors.add(a);
      return Promise.resolve(a);
    };
    const frame = () => ({
      createAnchor: (transform) => makeAnchor({ ...transform.position }),
      session: s,
      trackedAnchors: anchors,
      getLightEstimate: () => ({
        primaryLightDirection: { x: 0.3, y: 1, z: 0.2, w: 0 }, primaryLightIntensity: { x: 1, y: 0.95, z: 0.9, w: 1 },
        sphericalHarmonicsCoefficients: new Float32Array(27).fill(0.2),
      }),
      // The depth along the view's -Z axis to the desk plane y = -0.5 at
      // normalised view coordinates (u, v), 0 where the view sees no desk.
      getDepthInformation() {
        if (!cpuDepth) throw new DOMException('depth', 'NotSupportedError');
        const o = window.xrMock.viewer;
        return {
          width: 160, height: 90, rawValueToMeters: 0.001,
          getDepthInMeters(u, v) {
            // The view ray (.., dy, -1) per metre of depth, turned by the pitch.
            const a = window.xrMock.pitch, dy = ((1 - v * 2) + proj[9]) / proj[5];
            const wy = dy * Math.cos(a) + Math.sin(a);
            return wy < -1e-6 ? (-0.5 - o.y) / wy : 0;
          },
        };
      },
      getViewerPose() {
        const at = { ...window.xrMock.viewer }, cam = features.includes('camera-access') ? window.xrMock.camera : null;
        const pose = poseAt(at), a = window.xrMock.pitch;
        if (a) {
          const c = Math.cos(a), sn = Math.sin(a), t = pose.transform;
          t.matrix.set([1, 0, 0, 0, 0, c, sn, 0, 0, -sn, c, 0, at.x, at.y, at.z, 1]);
          t.orientation = { x: Math.sin(a / 2), y: 0, z: 0, w: Math.cos(a / 2) };
          t.inverse.matrix.set([1, 0, 0, 0, 0, c, -sn, 0, 0, sn, c, 0,
            -at.x, -(c * at.y + sn * at.z), -(-sn * at.y + c * at.z), 1]);
        }
        return { ...pose, views: [{ eye: 'none', projectionMatrix: proj, transform: pose.transform, camera: cam }] };
      },
      getPose(space) {
        if (space && space.matrix) return { transform: { matrix: space.matrix } };
        if (space && space.anchor) {
          const a = space.at, d = window.xrMock.drift;
          return poseAt({ x: a.x + d.x, y: a.y + d.y, z: a.z + d.z });
        }
        return poseAt({ x: 0, y: 0, z: 0 });   // a ray from the eye along -Z
      },
      getHitTestResults(src) {
        if (!src) return [];
        // A ray fixed to the viewer (who never turns here) meets the desk
        // plane y = -0.5, or nothing.
        if (src.offsetRay) {
          const o = window.xrMock.viewer, d = src.offsetRay.direction;
          if (d.y >= -1e-6) return [];
          const t = (-0.5 - o.y) / d.y, h = { x: o.x + d.x * t, y: -0.5, z: o.z + d.z * t };
          return [{ getPose: () => poseAt(h), createAnchor: () => makeAnchor(h) }];
        }
        if (!window.xrMock.hit) return [];
        const h = { ...window.xrMock.hit };
        return [{ getPose: () => poseAt(h), createAnchor: () => makeAnchor(h) }];
      },
    });
    timer = setInterval(() => {
      const due = cbs; cbs = new Map();
      lastFrame = frame();
      window.xrMock.frames++;
      for (const cb of due.values()) cb(performance.now(), lastFrame);
    }, 16);
    window.xrMock.session = s;
    return s;
  };
  Object.defineProperty(navigator, 'xr', {
    configurable: true,
    value: {
      isSessionSupported: (m) => Promise.resolve(m === 'immersive-ar'),
      requestSession: (m, init) => (m === 'immersive-ar' ? Promise.resolve(makeSession(init)) : Promise.reject(new Error('not supported'))),
      addEventListener() {}, removeEventListener() {},
    },
  });
}
