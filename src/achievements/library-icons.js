// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import { ICON_GAMES, gameIconUrl } from './game-icons.js';
import { entryHash, isHashedType } from './library-match.js';
import { libLoad } from '../media/library.js';

const byName = new Map(), byHash = new Map();
const key = name => name.toLowerCase().replace(/\.[a-z0-9]{3}$/i, '')
  .replace(/\+/, 'plus').replace(/\([^)]*\)|\[[^\]]*\]/g, '')
  .replace(/\bthe\b/g, '').replace(/[^a-z0-9]/g, '');
for (const [id, title, hashes] of ICON_GAMES) {
  byName.set(key(id), id);
  byName.set(key(title), id);
  for (const hash of hashes) byHash.set(hash, id);
}

// A name is enough for an immediate preview. An identified release takes
// precedence even when the file has been renamed to another game's title.
export function libraryIconUrl(file, hash) {
  if (!isHashedType(file.type)) return null;
  return gameIconUrl(byHash.get(hash) || (file.releaseTitle && byName.get(key(file.releaseTitle)))
    || byName.get(key(file.name)) || (file.id === 'lastlight-1.3.crt' ? 'last-light' : null));
}

function paint(row, url) {
  if (!url) return;
  const previous = row.querySelector('.lib-game-icon');
  if (previous?.getAttribute('src') === url) return;
  const icon = document.createElement('img');
  icon.className = 'lib-game-icon';
  icon.alt = '';
  icon.src = url;
  icon.loading = 'lazy';
  if (previous) previous.replaceWith(icon);
  else row.prepend(icon);
}

// Watch only visible rows. Read one payload at a time, sharing the session
// hash cache with Achievements. Browsing never prunes or modifies a file.
const read = id => libLoad(id, { prune: false });
export function libraryIcons(hashOf) {
  const files = new WeakMap();
  const observer = hashOf && typeof IntersectionObserver !== 'undefined'
    ? new IntersectionObserver(async entries => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting || !target.isConnected) continue;
        const file = files.get(target);
        if (!file) continue;
        observer.unobserve(target);
        const hash = await entryHash(file, hashOf, read).catch(() => null);
        if (hash && files.get(target) === file) paint(target, libraryIconUrl(file, hash));
      }
    }) : null;
  return {
    watch(row, file) {
      if (!isHashedType(file.type)) return;
      if (!files.has(row)) {
        paint(row, libraryIconUrl(file));
        files.set(row, file);
      }
      observer?.observe(row);
    },
    clear() { observer?.disconnect(); },
  };
}
