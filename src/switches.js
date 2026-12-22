// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen
// src/switches.js — experimental / hardware-tuning switches, grouped in one
// place so the defaults are easy to read and change.
//
// Each switch has a plain-boolean DEFAULT that applies everywhere, including the
// Vite browser build (which has no `process`). In node — tests and one-off
// scripts — you can override any switch per run via its env
// var(s): `'1'` forces it on, `'0'` forces it off, anything else keeps the
// default. Resolution happens at call time (see `switchOn`), so a script may set
// `process.env.X` before constructing the machine and still have it take effect.
//
// This module has no imports.

const SWITCHES = {
  themePicker: {
    default: false,
    env: ['THEME_PICKER'],
  },
  // Open the Achievements splash after ROM setup without marking it seen.
  // Reload with ?ACHIEVEMENTS_PROMO=1.
  achievementsPromo: {
    default: false,
    env: ['ACHIEVEMENTS_PROMO'],
  },
  equipmentHint: {
    default: false,
    env: ['EQUIPMENT_HINT'],
  },

  // Tint collision participants over the display: graphics green, sprites blue,
  // overlapping participants red. Reload with ?VIC_COLLISION_OVERLAY=1.
  vicCollisionOverlay: {
    default: false,
    env: ['VIC_COLLISION_OVERLAY'],
  },

  // Record new blank tapes as TAP v2 (half-waves) instead of v1 (full waves).
  // v1 is what every tool and preserved tape uses, and the duty cycle inside a
  // pulse is invisible to the C64's read path, so it loses nothing functionally.
  // v2 keeps every edge — twice the entries, half the quantization error, and
  // asymmetric duty cycles survive — which is what you want when the recording
  // is an archival master rather than something to load back. Recording onto an
  // existing tape always follows that tape's own version, whatever this says.
  // Toggle with TAPE_RECORD_HALFWAVE ('1' = record v2).
  tapeRecordHalfwave: {
    default: false,
    env: ['TAPE_RECORD_HALFWAVE'],
  },

  // Present the framebuffer through a WebGL texture instead of
  // ctx.putImageData (src/webgl-presenter.js). With CRT off it keeps the same
  // 384×272 backing store, NEAREST 1:1, opaque context — byte-exact output
  // with CSS doing the scaling; under a CRT preset it also hosts the shader
  // (crtShader below). Saves the per-frame putImageData convert+upload on the
  // main thread (matters most on mobile GPUs). Falls back to the 2D path
  // automatically when WebGL is unavailable. Browser A/B: append
  // ?WEBGL_PRESENTER=0 to the URL to force the legacy 2D path.
  webglPresenter: {
    default: true,
    env: ['WEBGL_PRESENTER'],
  },

  // Draw the CRT presets (scanlines, phosphor mask, beam softness, tone) in the
  // WebGL presenter's fragment shader, at device resolution and locked to the
  // 272 raster lines (src/webgl-presenter.js, src/crt-params.js). OFF keeps
  // the presenter at 1:1 and renders the presets with the CSS overlay fallback,
  // which is also what a browser without WebGL gets. Browser A/B:
  // ?CRT_SHADER=0.
  crtShader: {
    default: true,
    env: ['CRT_SHADER'],
  },

  // Run the CRT shader even on a software WebGL rasteriser (SwiftShader,
  // llvmpipe), where main.js otherwise keeps the CSS presets because a
  // per-pixel shader at device resolution crawls there. For tooling that
  // drives the shader path in a headless browser: ?CRT_SHADER_SOFTWARE=1.
  crtShaderSoftware: {
    default: false,
    env: ['CRT_SHADER_SOFTWARE'],
  },

  // Let the Virtual Breadbin view step its quality down when its frames keep coming
  // too slowly: pixel ratio first, then the bloom, then smoke and contact
  // shadows (src/virtual/virtual-quality.js). A software WebGL rasteriser never
  // steps, whatever this says: no step would make it keep up, and the tools
  // that drive the view in a headless browser need the whole picture.
  // Browser A/B: ?VIBES_QUALITY_GUARD=0.
  vibesQualityGuard: {
    default: true,
    env: ['VIBES_QUALITY_GUARD'],
  },

  // Room scanning: ● SCAN in AR (which asks for the camera) and Your Room in
  // Virtual Breadbin (the room button and dropped .ply/.zip files). Off while it is
  // unfinished. Browser: ?ROOM_SCAN=1.
  roomScan: {
    default: false,
    env: ['ROOM_SCAN'],
  },

  // Start with the user port empty and load no device code at all, for when an
  // installed device breaks the app on load: ?USERPORT_SAFE=1.
  userportSafeMode: {
    default: false,
    env: ['USERPORT_SAFE'],
  },
  iecSafeMode: {
    default: false,
    env: ['IEC_SAFE'],
  },

  // Let the dev server's user port relay reach this computer and its local
  // network, for a BBS running at home. Off, it refuses those addresses, as
  // c64rdy serve does without --allow-local: RELAY_ALLOW_LOCAL=1.
  relayAllowLocal: {
    default: false,
    env: ['RELAY_ALLOW_LOCAL'],
  },

  // The dev server compiles docs/*.md into public/docs/ when it starts and on
  // every edit. Tests that start their own dev server turn it off, so they never
  // rewrite tracked files under other tests: VITE_BUILD_DOCS=0.
  viteBuildsDocs: {
    default: true,
    env: ['VITE_BUILD_DOCS'],
  },

  // The blog leaves out posts marked `draft: true`. Turn them on to preview a
  // post before it goes out: BLOG_DRAFTS=1 npm run dev.
  blogDrafts: {
    default: false,
    env: ['BLOG_DRAFTS'],
  },

  // The dev server keeps accounts and unlocks in server/.data/c64ready.db.
  // Tests that start their own dev server keep them in memory instead, so they
  // never touch the developer's accounts: VITE_ACCOUNTS_IN_MEMORY=1.
  viteAccountsInMemory: {
    default: false,
    env: ['VITE_ACCOUNTS_IN_MEMORY'],
  },
};

// Resolve a switch by name: env override ('1'/'0') if present, else — in the
// browser, which has no `process` — a URL query param with the same name
// (?WEBGL_PRESENTER=0), else the default. The query hook gives every switch
// a runtime A/B toggle in the browser without a rebuild.
export function switchOn(name) {
  const s = SWITCHES[name];
  if (!s) throw new Error(`unknown switch: ${name}`);
  if (typeof process !== 'undefined' && process?.env) {
    for (const e of s.env) {
      const v = process.env[e];
      if (v === '1') return true;
      if (v === '0') return false;
    }
  }
  if (typeof location !== 'undefined' && typeof URLSearchParams !== 'undefined' && location.search) {
    try {
      const q = new URLSearchParams(location.search);
      for (const e of s.env) {
        const v = q.get(e);
        if (v === '1') return true;
        if (v === '0') return false;
      }
    } catch { /* malformed query — fall through to the default */ }
  }
  return s.default;
}

export { SWITCHES };
