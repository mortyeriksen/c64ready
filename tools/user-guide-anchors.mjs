// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen
// tools/user-guide-anchors.mjs — where each heading of the old single-page User
// Guide went when it was split into topic pages: old id on user-guide.html →
// new page and id. The hub's redirect script (tools/build-docs.mjs) sends old
// links on with it; test/docs-links-spec-test.js checks every target exists.
export const LOOKS_GUIDE_ANCHORS = {
  'looks-and-virtual-breadbin': 'guide-themes.html#themes',
  'looks': 'guide-themes.html#themes',
  'themes': 'guide-themes.html#themes',
  'recording': 'guide-recording.html#recording',
  'retro-vibes': 'guide-virtual-breadbin.html#virtual-breadbin',
  'virtual-breadbin': 'guide-virtual-breadbin.html#virtual-breadbin',
  'scenes': 'guide-virtual-breadbin.html#scenes',
  'bedroom-1984': 'guide-virtual-breadbin.html#bedroom-1984',
  'retro-vibes-in-ar': 'guide-virtual-breadbin.html#virtual-breadbin-in-ar',
  'virtual-breadbin-in-ar': 'guide-virtual-breadbin.html#virtual-breadbin-in-ar',
};

export const USER_GUIDE_ANCHORS = {
  'header': 'guide-interface.html#header',
  'display': 'guide-interface.html#display',
  'rearranging-the-interface': 'guide-interface.html#rearranging-the-interface',
  'rearranging': 'guide-interface.html#rearranging',
  'hiding': 'guide-interface.html#hiding',
  'adding-one-back': 'guide-interface.html#adding-one-back',
  'status': 'guide-interface.html#status',
  'controls': 'guide-interface.html#controls',
  ...LOOKS_GUIDE_ANCHORS,
  'media-load': 'guide-media.html#media-load',
  'save-states-dialog': 'guide-media.html#save-states-dialog',
  'library-dialog': 'guide-media.html#library-dialog',
  'control-ports': 'guide-input.html#control-ports',
  'touch-joystick': 'guide-input.html#touch-joystick',
  'key-joystick': 'guide-input.html#key-joystick',
  'assembly64': 'guide-media.html#assembly64',
  'quick-search': 'guide-media.html#quick-search',
  'explore-and-refine': 'guide-media.html#explore-and-refine',
  'charts': 'guide-media.html#charts',
  'favorites-and-saved-searches': 'guide-media.html#favorites-and-saved-searches',
  'loading-and-saving': 'guide-media.html#loading-and-saving',
  'offline-use': 'guide-media.html#offline-use',
  'playing-a-sid-tune': 'guide-media.html#playing-a-sid-tune',
  'disk-drive-8': 'guide-media.html#disk-drive-8',
  'loading-a-prg': 'guide-media.html#loading-a-prg',
  'disk-drive-9': 'guide-media.html#disk-drive-9',
  'cartridge': 'guide-media.html#cartridge',
  'ram-expansion': 'guide-media.html#ram-expansion',
  'datasette': 'guide-media.html#datasette',
  'the-buttons': 'guide-media.html#the-buttons',
  'the-bar': 'guide-media.html#the-bar',
  'saving-to-tape': 'guide-media.html#saving-to-tape',
  'winding': 'guide-media.html#winding',
  'restoring-real-cassettes': 'guide-media.html#restoring-real-cassettes',
  'hearing-and-seeing-the-signal': 'guide-media.html#hearing-and-seeing-the-signal',
  'what-is-on-the-tape': 'guide-media.html#what-is-on-the-tape',
  'options': 'guide-options.html#options',
  'display-2': 'guide-options.html#display',
  'theme': 'guide-options.html#theme',
  'video': 'guide-options.html#video',
  'sound': 'guide-options.html#sound',
  'media': 'guide-options.html#media',
  'other': 'guide-options.html#other',
  'rom-files': 'guide-options.html#rom-files',
  'setup-c64-ready': 'guide-options.html#setup-c64-ready',
  'key-map': 'guide-interface.html#key-map',
  'directory-zoom': 'guide-interface.html#directory-zoom',
};

// The chat's headings, past and present, and where their content is now: the
// chat is a section of the Achievements guide, and its rooms gave way to one
// channel, so starting and being in a room is Talking.
export const CHAT_GUIDE_ANCHORS = Object.fromEntries(Object.entries({
  'chat': 'chat', 'joining': 'joining', 'starting-a-room': 'talking', 'joining-a-room': 'joining', 'in-a-room': 'talking',
  'talking': 'talking', 'moderation': 'moderation', 'on-a-desktop-and-on-a-phone': 'the-achievements-window', 'what-is-shared': 'what-is-shared',
}).map(([old, id]) => [old, `guide-achievements.html#${id}`]));
