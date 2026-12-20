// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import { createPilot as bombJack } from './bomb-jack.js';
import { createPilot as commando } from './commando-arcade.js';
import { createPilot as ghosts } from './ghosts-n-goblins-arcade.js';
import { createPilot as lastLight } from './last-light.js';
import { createPilot as lastNinja } from './last-ninja.js';
import { createPilot as mansion } from './maniac-mansion.js';
import { createPilot as zak } from './zak-mckracken.js';

const adventures = {
  edition: 'OneLoad64 v5 Extras, Maniac Mansion & Zak McKracken [EasyFlash].crt',
  size: 902944, hash: '314bb3f8db2d69015131fe0fe8f4f243', freshStart: true,
};

// Each supported release pairs a local cartridge fingerprint with a
// factory. Each controller gets a byte reader and returns joystick and key bits.
export const cartridges = [
  { title: 'Bomb Jack', edition: 'OneLoad64 v5 cartridge (.crt)', size: 90352,
    hash: '9f27d4a5ea48e17610fba4ae4e5ca795', createPilot: bombJack },
  { title: 'Commando Arcade', edition: 'Nostalgia EasyFlash cartridge (CommandoArcade_N0S_EF.crt)', size: 164224,
    hash: '1227141266752c0c04608fac355c7a4e', createPilot: commando },
  { title: "Ghosts 'n Goblins Arcade", edition: "OneLoad64 v5 Extras, Ghosts'n Goblins Arcade [EasyFlash].crt", size: 229888,
    hash: '20f3b8dfce814ebba9c06fa7288a24a6', freshStart: true, route: 'Six stages (experimental)', createPilot: ghosts },
  { title: 'Last Light', edition: 'Version 1.3 cartridge (.crt), included in the library', size: 65728,
    hash: 'e89242627aac2178b00708e8f1c8a928', createPilot: lastLight },
  { ...adventures, title: 'Maniac Mansion', route: 'Rescue Sandy', createPilot: mansion },
  { title: 'The Last Ninja', edition: 'MultiLoad64 EasyFlash cartridge (.crt) by $olo1870', size: 295552,
    hash: '504708239b910d8dd5c75e29e3dc346f', createPilot: lastNinja },
  { ...adventures, title: 'Zak McKracken', route: 'Blue crystal and meeting Annie', createPilot: zak },
];

export function matchCartridge(bytes, matcher) {
  const hash = matcher.hash(bytes);
  return cartridges.find(game => game.size === bytes.byteLength && game.hash === hash) ?? null;
}
