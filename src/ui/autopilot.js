// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import { cartridges, matchCartridge } from '../autopilot/index.js';
import { UP, DOWN, LEFT, RIGHT, FIRE } from '../autopilot/joystick.js';
import { playSlot } from '../achievements/browse.js';
import { loadRcheevos } from '../achievements/rcheevos.js';
import { libList, libLoad } from '../media/library.js';
import { loadedFiles } from '../media/now-loaded.js';

// Cache every display state so a held input requires no DOM work.
const indicators = Array.from({ length: 32 }, (_, bits) => {
  const x = bits & LEFT ? -1 : bits & RIGHT ? 1 : 0;
  const y = bits & UP ? -1 : bits & DOWN ? 1 : 0;
  const direction = [y < 0 ? 'up' : y > 0 ? 'down' : '', x < 0 ? 'left' : x > 0 ? 'right' : ''].filter(Boolean).join(' ');
  return {
    cell: 4 + 3 * y + x,
    label: 'Autopilot joystick ' + (direction || 'centred') + (bits & FIRE ? ', Fire pressed' : ''),
  };
});

export function pilotIndicator(byte) {
  return indicators[~byte & 31];
}

const pageSize = 5;
export function gamesPage(entries, search, available, requestedPage) {
  const query = search.trim().toLowerCase();
  const matches = entries.filter(entry => (!available || available.has(entry.hash)) &&
    entry.title.toLowerCase().includes(query));
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  const page = Math.min(pages - 1, Math.max(0, requestedPage));
  return { entries: matches.slice(page * pageSize, (page + 1) * pageSize), total: matches.length, page, pages };
}

export function initAutopilot({ powered, assisted, connect, openMedia }) {
  const button = document.getElementById('btn-autopilot');
  const library = document.getElementById('pilot-library');
  const games = document.getElementById('pilot-games');
  const title = document.getElementById('pilot-title');
  const note = document.getElementById('pilot-note');
  const input = document.getElementById('pilot-input');
  const cells = document.querySelectorAll('#pilot-grid i');
  const fire = document.getElementById('pilot-fire');
  const count = document.getElementById('pilot-count');
  const search = document.getElementById('pilot-search');
  const filter = document.getElementById('pilot-filter');
  const list = games.querySelector('ul');
  const empty = document.getElementById('pilot-empty');
  const pager = document.getElementById('pilot-pages');
  const [previous, pageLabel, next] = pager.children;
  let page = 0, inLibrary = false;
  let mounted = null, game = null, active = false, matcher, lastByte = -1;
  let plays = null, loading = false, scan = 0;
  count.textContent = cartridges.length;

  function renderPlays() {
    if (!library.open) return;
    const result = gamesPage(cartridges, search.value, inLibrary ? plays : null, page);
    page = result.page;
    count.textContent = result.total === cartridges.length ? result.total : result.total + ' / ' + cartridges.length;
    filter.disabled = !plays || loading;
    pager.hidden = result.pages <= 1;
    previous.disabled = page === 0;
    next.disabled = page === result.pages - 1;
    pageLabel.textContent = `Page ${page + 1} / ${result.pages}`;
    empty.hidden = result.total !== 0;
    empty.textContent = search.value.trim() ? 'No games match your search.' : 'No supported games in your library.';
    list.replaceChildren();
    for (const entry of result.entries) {
      const item = document.createElement('li');
      const name = document.createElement('span');
      name.textContent = name.title = entry.title;
      const info = document.createElement('button');
      info.type = 'button';
      info.className = 'pilot-info';
      info.textContent = '?';
      info.dataset.tipButton = '';
      info.dataset.tip = entry.edition;
      info.setAttribute('aria-label', 'Media for ' + entry.title);
      info.setAttribute('aria-description', entry.edition);
      // A compilation shares one library file across several game rows.
      const slot = playSlot(entry, entry === game && !entry.freshStart, plays);
      if (slot.tagName === 'BUTTON') {
        slot.disabled = loading;
        slot.title = `Play ${entry.title} on Autopilot`;
        slot.setAttribute('aria-describedby', 'pilot-play-note');
      }
      item.append(name);
      if (entry === game) {
        const label = document.createElement('span');
        label.textContent = 'LOADED';
        item.append(label);
      }
      item.append(info, slot);
      list.append(item);
    }
  }

  search.addEventListener('input', () => { page = 0; renderPlays(); });
  filter.addEventListener('click', () => {
    inLibrary = !inLibrary;
    filter.setAttribute('aria-pressed', String(inLibrary));
    page = 0;
    renderPlays();
  });
  previous.addEventListener('click', () => { page--; renderPlays(); });
  next.addEventListener('click', () => { page++; renderPlays(); });

  async function play(entry, id, rc) {
    if (loading) return;
    loading = true;
    renderPlays();
    try {
      // A saved file can be replaced while the list is open.
      const file = await libLoad(id);
      if (file?.type !== 'crt' || matchCartridge(file.data, rc)?.hash !== entry.hash) {
        plays?.delete(entry.hash);
        note.textContent = 'Cartridge changed. Reopen the list to refresh.';
        return;
      }
      await openMedia({ name: file.name, bytes: file.data, mediaType: 'crt', saveToLibrary: false });
      if (game?.hash !== entry.hash || !powered()) return;
      game = entry;
      setActive(true);
      button.focus();
    } catch (error) {
      note.textContent = error.message;
    } finally {
      loading = false;
      renderPlays();
    }
  }

  // Only read cartridges of a supported size, including renamed files.
  async function findPlays() {
    const token = ++scan;
    plays = null;
    renderPlays();
    const found = new Map();
    try {
      const rc = await (matcher ??= loadRcheevos());
      for (const meta of await libList()) {
        if (token !== scan || !library.open) return;
        if (meta.type !== 'crt' || !cartridges.some(c => c.size === meta.size && !found.has(c.hash))) continue;
        const file = await libLoad(meta.id);
        const entry = file && matchCartridge(file.data, rc);
        if (entry && !found.has(entry.hash)) found.set(entry.hash, selected => play(selected, meta.id, rc));
      }
    } catch {
      if (token !== scan) return;
      matcher = null;
      note.textContent = 'Could not check the library. Reopen the list to retry.';
    }
    if (token !== scan) return;
    plays = found;
    renderPlays();
  }

  library.addEventListener('toggle', () => {
    if (library.open) findPlays();
  });

  function display(byte) {
    if (lastByte === byte) return;
    const indicator = pilotIndicator(byte);
    const previousCell = lastByte < 0 ? -1 : pilotIndicator(lastByte).cell;
    if (previousCell !== indicator.cell) {
      if (previousCell >= 0) cells[previousCell].classList.remove('pressed');
      cells[indicator.cell].classList.add('pressed');
    }
    if ((lastByte ^ byte) & FIRE) fire.classList.toggle('pressed', !(byte & FIRE));
    lastByte = byte;
    input.setAttribute('aria-label', indicator.label);
  }

  function refresh() {
    button.disabled = !game || !powered();
    button.textContent = active ? '■ STOP' : '▷ START';
    button.setAttribute('aria-label', active ? 'Stop Autopilot' : 'Start Autopilot');
    button.setAttribute('aria-pressed', String(active));
    title.textContent = game?.title ?? (mounted ? 'Unsupported' : 'No game');
    note.textContent = !game ? 'Load a supported cartridge.'
      : !powered() ? 'Power on to use Autopilot.'
      : active ? (game.route ?? 'Playing live') + '. Trophies and scores are off.'
      : assisted() ? 'You’re playing. Reset to enable trophies and scores.'
      : game.freshStart ? 'Choose ▷ in Supported games for a fresh start. Play disables trophies and scores.'
      : 'Starting disables trophies and scores until reset.';
    button.title = active ? 'Take back joystick port 2' : note.textContent;
    if (!active) display(255);
    renderPlays();
  }

  function setActive(on) {
    if (active !== on) {
      active = on;
      if (on) {
        const step = game.createPilot();
        connect(readByte => {
          const action = step(readByte);
          if (action === null) {
            setActive(false);
            note.textContent = 'Route ended. You’re playing. Reset for trophies and scores.';
            return null;
          }
          display(action & 255);
          return action;
        });
      } else connect(null);
    }
    refresh();
  }

  async function identify() {
    const files = loadedFiles();
    const bytes = files.some(f => f.slot === 'program') ? null : files.find(f => f.slot === 'cart')?.bytes ?? null;
    if (bytes === mounted) return;
    mounted = bytes;
    game = null;
    setActive(false);
    if (!bytes || !cartridges.some(entry => entry.size === bytes.byteLength)) return;
    try {
      const rc = await (matcher ??= loadRcheevos());
      if (bytes !== mounted) return;
      game = matchCartridge(bytes, rc);
      refresh();
    } catch {
      matcher = null;
    }
  }

  function toggle() {
    if (!button.disabled) setActive(!active);
  }
  button.addEventListener('click', toggle);
  globalThis.addEventListener('c64-media', identify);
  refresh();
  identify();
  return { get title() { return game?.title; }, syncPower: () => setActive(false) };
}
