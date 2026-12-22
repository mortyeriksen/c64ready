// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen
// Virtual Breadbin focus, colour grading and low-power rendering.
//
// The grade: chromatic aberration toward the edges, a vignette, an optional
// split tone and film grain. It runs on the finished picture, so after tone
// mapping and the colour space conversion.
//
// On a computer it is a pass of its own, behind three's OutputPass and SMAA
// (GradeShader). On a low-power device those are one pass, OutputGradePass,
// and LeanComposer is the whole pipeline: the scene drawn once into one
// multisampled buffer, then that pass onto the canvas. A phone's GPU pays for
// every fullscreen pass with a store and a load of the whole frame, so it gets
// two where the full pipeline has six.

import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { BokehShader } from 'three/examples/jsm/shaders/BokehShader.js';

// Immediately after RenderPass both textures describe the same camera frame.
// The composer swaps targets, so neither texture can be kept across frames.
export class FocusPass extends ShaderPass {
  constructor(camera) {
    super(BokehShader, 'tColor');
    this.camera = camera;
    this.closeRange = 0;
    this.aperture = 0;
    this.material.defines.DEPTH_PACKING = 0;
  }

  configure(lens, radius) {
    this.closeRange = (lens?.closeRange ?? 0) * radius;
    this.enabled = !!lens && !this.closeRange;
    if (!lens) return;
    this.aperture = lens.aperture / radius;
    this.uniforms.aperture.value = this.aperture;
    this.uniforms.maxblur.value = lens.maxblur;
  }

  track(target) {
    if (!this.enabled && !this.closeRange) return;
    const distance = this.camera.position.distanceTo(target);
    if (this.closeRange) {
      this.enabled = distance < this.closeRange;
      if (!this.enabled) return;
      this.uniforms.aperture.value = this.aperture * Math.min(1, 3 * (1 - distance / this.closeRange));
    }
    this.uniforms.focus.value = distance;
  }

  render(renderer, writeBuffer, readBuffer) {
    const u = this.uniforms;
    u.tDepth.value = readBuffer.depthTexture;
    u.aspect.value = this.camera.aspect;
    u.nearClip.value = this.camera.near;
    u.farClip.value = this.camera.far;
    super.render(renderer, writeBuffer, readBuffer);
  }
}

const GRADE_UNIFORMS = () => ({
  uTime: { value: 0 },
  uVhs: { value: 0 },
  uPhoto: { value: 0 },
  uRental: { value: false },
  uAberration: { value: 0.0008 },
  uVignette: { value: 0.24 },
  uGrain: { value: 0.025 },
  // Split tone, off by default; a scene opts in through `grade`.
  uSplit: { value: 0.0 },
  uSplitShadow: { value: new THREE.Vector3(1, 1, 1) },
  uSplitHigh: { value: new THREE.Vector3(1, 1, 1) },
});

// The grade itself, over `vec3 tap(vec2 uv)`: the finished picture's colour at
// a point. Each shader below supplies its own tap and shares this body.
export const GRADE_BODY = `
    uniform float uTime, uAberration, uVignette, uGrain, uSplit;
    uniform vec3 uSplitShadow, uSplitHigh;
    uniform float uVhs, uPhoto;
    uniform bool uRental;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    vec3 tint(vec3 col, float vignette){
      col *= vignette;
      // Per-pixel, so unlike the aberration above this cannot alias anything.
      if (uSplit > 0.0) {
        float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(col, col * mix(uSplitShadow, uSplitHigh, smoothstep(0.05, 0.7, l)), uSplit);
      }
      return col;
    }
    float tapeHash(vec2 p){
      vec3 v = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
      v += dot(v, v.yzx + 33.33);
      return fract((v.x + v.y) * v.z);
    }
    float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }

    // PAL tape timing errors move a whole scanline. The noise changes at
    // 25 Hz, independently of the camera and the live screen texture.
    vec3 tape(vec2 uv, float vignette){
      float frame = floor(uTime * 25.0);
      float line = floor(uv.y * 288.0);
      float row = tapeHash(vec2(line, frame));
      float jitter = row - 0.5;
      float grain = tapeHash(vec2(floor(uv.x * 620.0) + frame, line + frame)) - 0.5;
      float k = uRental ? 1.55 : 1.0;
      float band = uRental ? 1.0 - smoothstep(0.0, 0.042, abs(uv.y - fract(uTime * 0.105 + 0.18))) : 0.0;
      float bottom = 1.0 - smoothstep(0.002, 0.014 + 0.002 * sin(uTime * 3.0), uv.y);
      float slip = 0.33 * sin(uv.y * 17.0 + uTime * 1.6) + 0.12 * sin(uv.y * 50.0 - uTime * 2.0) + jitter * 0.4;
      slip += bottom * (jitter * 4.0 - 1.2) + band * (2.0 + 8.0 * jitter);
      vec2 p = uv + vec2(slip * k * uVhs / 720.0, 0.0);

      // The colour signal spreads farther than the brightness signal.
      vec2 d = vec2((0.65 + 0.42 * k) * (0.8 + 0.2 * uVhs) / 720.0, 0.0);
      vec3 centre = tint(tap(p), vignette);
      vec3 left = tint(tap(p - d), vignette);
      vec3 right = tint(tap(p + d), vignette);
      vec3 farL = tint(tap(p - 3.5 * d), vignette);
      vec3 farR = tint(tap(p + 2.65 * d), vignette);
      vec3 echo = tint(tap(p - 6.5 * d), vignette);
      float detail = 0.50 * luma(centre) + 0.25 * (luma(left) + luma(right));
      float edge = detail - 0.5 * (luma(farL) + luma(farR));
      float light = detail + 0.085 * k * edge + 0.06 * k * (luma(echo) - detail);
      vec3 colour = 0.24 * centre + 0.21 * left + 0.12 * right + 0.24 * farL + 0.12 * farR + 0.07 * echo;
      vec3 chroma = (colour - luma(colour)) * (1.0 - 0.07 * k - (uRental ? 0.17 : 0.0) - 0.4 * band);
      float field = tapeHash(vec2(floor(p.x * 174.0) + frame, line)) - 0.5;
      float noise = 0.038 * grain + 0.031 * field + 0.014 * jitter;
      light = 0.02 * k + light * (1.0 - 0.052 * k) + noise * k + bottom * k * (0.05 + grain * 0.18);
      vec3 rgb = chroma + vec3(0.026, -0.01, 0.04) * field * k;
      if (uRental) {
        float tear = step(0.986, row) * (1.0 - smoothstep(0.0, 0.04, abs(uv.x - tapeHash(vec2(frame, line)))));
        light += 0.16 * band * (grain + 0.18) + 0.38 * tear;
        rgb += vec3(0.018, 0.013, 0.026);
      } else {
        rgb += vec3(0.062, 0.018, -0.029) * smoothstep(0.28, 0.93, light) + vec3(0.01, 0.002, 0.016)
             + vec3(0.10, 0.055, 0.018) * max(0.0, luma(farL) - light);
      }
      return light + rgb;
    }
    vec3 finishPicture(vec2 uv){
      vec2 d = uv - 0.5;
      float r2 = dot(d, d);
      float vignette = 1.0 - uVignette * smoothstep(0.25, 0.9, r2);
      vec3 col;
      if (uVhs > 0.0) {
        // Tape supplies its own colour bleed, so the dry mix needs just one tap.
        col = mix(tint(tap(uv), vignette), tape(uv, vignette), uVhs);
      } else {
        vec2 off = d * uAberration * (0.4 + r2 * 3.0);
        col = tint(vec3(tap(uv + off).r, tap(uv).g, tap(uv - off).b), vignette);
      }
      if (uPhoto > 0.) {
        // Peripheral lens softness and a gentle shoulder on the brightest
        // colours. The central monitor remains sharp.
        vec2 radius = d * .0024;
        vec3 soft = .5 * (tap(uv - radius) + tap(uv + radius));
        col = mix(col, soft * vignette, .21 * smoothstep(.04,.45,r2));
        col *= uPhoto;
        vec3 peak = max(col - .76, 0.);
        col -= .84 * peak * peak;
      }
      float g = hash(uv * vec2(1920.0, 1080.0) + fract(uTime) * 100.0) - 0.5;
      return col + g * uGrain;
    }`;

// The grade as a pass of its own: its input is already the finished picture.
export const GradeShader = {
  uniforms: { tDiffuse: { value: null }, ...GRADE_UNIFORMS() },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    varying vec2 vUv;
    uniform sampler2D tDiffuse;
    vec3 tap(vec2 uv){ return texture2D(tDiffuse, uv).rgb; }
    ${GRADE_BODY}
    void main(){ gl_FragColor = vec4(finishPicture(vUv), 1.0); }`,
};

// Tone mapping, the colour space conversion and the grade in one fullscreen
// pass. The first two are three's OutputPass, switch for switch (its shader
// is raw, with the renderer's settings as defines), done per tap since the
// aberration reads the picture at three points.
export class OutputGradePass extends Pass {
  constructor() {
    super();
    this.uniforms = { tDiffuse: { value: null }, toneMappingExposure: { value: 1 }, ...GRADE_UNIFORMS() };
    this.material = new THREE.RawShaderMaterial({
      name: 'OutputGradeShader',
      uniforms: this.uniforms,
      vertexShader: `
        precision highp float;
        uniform mat4 modelViewMatrix;
        uniform mat4 projectionMatrix;
        attribute vec3 position;
        attribute vec2 uv;
        varying vec2 vUv;
        void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        precision highp float;
        uniform sampler2D tDiffuse;
        #include <tonemapping_pars_fragment>
        #include <colorspace_pars_fragment>
        varying vec2 vUv;
        vec3 tap(vec2 uv){
          vec4 c = texture2D(tDiffuse, uv);
          #ifdef LINEAR_TONE_MAPPING
            c.rgb = LinearToneMapping(c.rgb);
          #elif defined( REINHARD_TONE_MAPPING )
            c.rgb = ReinhardToneMapping(c.rgb);
          #elif defined( CINEON_TONE_MAPPING )
            c.rgb = CineonToneMapping(c.rgb);
          #elif defined( ACES_FILMIC_TONE_MAPPING )
            c.rgb = ACESFilmicToneMapping(c.rgb);
          #elif defined( AGX_TONE_MAPPING )
            c.rgb = AgXToneMapping(c.rgb);
          #elif defined( NEUTRAL_TONE_MAPPING )
            c.rgb = NeutralToneMapping(c.rgb);
          #elif defined( CUSTOM_TONE_MAPPING )
            c.rgb = CustomToneMapping(c.rgb);
          #endif
          #ifdef SRGB_TRANSFER
            c = sRGBTransferOETF(c);
          #endif
          return c.rgb;
        }
        ${GRADE_BODY}
        void main(){ gl_FragColor = vec4(finishPicture(vUv), 1.0); }`,
    });
    this._fsQuad = new FullScreenQuad(this.material);
    this._outputColorSpace = null;
    this._toneMapping = null;
  }

  // Draws `readBuffer`, finished, onto the canvas.
  render(renderer, readBuffer) {
    this.uniforms.tDiffuse.value = readBuffer.texture;
    this.uniforms.toneMappingExposure.value = renderer.toneMappingExposure;
    if (this._outputColorSpace !== renderer.outputColorSpace || this._toneMapping !== renderer.toneMapping) {
      this._outputColorSpace = renderer.outputColorSpace;
      this._toneMapping = renderer.toneMapping;
      const defines = {};
      if (THREE.ColorManagement.getTransfer(this._outputColorSpace) === THREE.SRGBTransfer) defines.SRGB_TRANSFER = '';
      const tone = TONE_DEFINES.get(this._toneMapping);
      if (tone) defines[tone] = '';
      this.material.defines = defines;
      this.material.needsUpdate = true;
    }
    renderer.setRenderTarget(null);
    this._fsQuad.render(renderer);
  }

  dispose() {
    this.material.dispose();
    this._fsQuad.dispose();
  }
}
const TONE_DEFINES = new Map([
  [THREE.LinearToneMapping, 'LINEAR_TONE_MAPPING'],
  [THREE.ReinhardToneMapping, 'REINHARD_TONE_MAPPING'],
  [THREE.CineonToneMapping, 'CINEON_TONE_MAPPING'],
  [THREE.ACESFilmicToneMapping, 'ACES_FILMIC_TONE_MAPPING'],
  [THREE.AgXToneMapping, 'AGX_TONE_MAPPING'],
  [THREE.NeutralToneMapping, 'NEUTRAL_TONE_MAPPING'],
  [THREE.CustomToneMapping, 'CUSTOM_TONE_MAPPING'],
]);

// The low-power pipeline, with the part of EffectComposer's shape the viewer
// uses: render, setSize, setPixelRatio, readBuffer, passes, dispose. The scene
// is drawn into one multisampled half-float buffer (light above 1.0 survives
// until it is tone mapped, and the edges are smoothed as the buffer resolves),
// then `grade` draws it onto the canvas.
export class LeanComposer {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.readBuffer = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.grade = new OutputGradePass();
    this.passes = [this.grade];
    this._pixelRatio = 1;
    this._width = 1;
    this._height = 1;
  }

  setPixelRatio(ratio) {
    this._pixelRatio = ratio;
    this.setSize(this._width, this._height);
  }

  setSize(width, height) {
    this._width = width;
    this._height = height;
    this.readBuffer.setSize(Math.round(width * this._pixelRatio), Math.round(height * this._pixelRatio));
  }

  render() {
    const renderer = this.renderer, was = renderer.getRenderTarget();
    renderer.setRenderTarget(this.readBuffer);
    renderer.render(this.scene, this.camera);
    this.grade.render(renderer, this.readBuffer);
    renderer.setRenderTarget(was);
  }

  dispose() {
    this.readBuffer.dispose();
  }
}
