// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import { pushEscapeLayer, popEscapeLayer } from '../ui/escape-stack.js';
import { mountedLibraryFiles } from '../media/now-loaded.js';
import { filterLibrary, libraryRows, librarySize, libList } from '../media/library.js';
import { libraryIcons } from '../achievements/library-icons.js';

function spine(file) {
  const row = document.createElement('div');
  row.setAttribute('role', 'option');
  row.setAttribute('aria-selected', 'false');
  row.title = file.name;
  const title = file.releaseTitle || file.name.replace(/\.[^.]+$/, '') || file.name;
  const name = document.createElement('span'), type = document.createElement('small');
  name.textContent = title;
  type.textContent = file.type.toUpperCase();
  row.append(name, type);
  return row;
}

function mediaRack(overlay, library) {
  const icons = libraryIcons(library?.hash);
  const dialog = overlay.querySelector('#vibes-rack');
  const trigger = overlay.querySelector('.model-viewer-library');
  const find = part => dialog.querySelector('.rack-' + part);
  const list = find('list'), status = find('status'), load = find('load'), filter = find('filter');
  let files = [], rows = [], selection = -1, version = 0, busy = false;
  const count = find('count'), name = find('name'), size = find('size');
  // The rack shows at most ten spines. Keep a screen of overscan above
  // and below, moving in multiples of the six alternating label colours.
  const stride = 59, capacity = 30, cache = new Map();
  list.style.setProperty('--rack-stride', stride + 'px');
  let first = 0, mounts = [], mounted = null;
  const layer = { isOpen: () => dialog.open, close: () => close() };
  function close(play = false) {
    if (!dialog.open) return;
    version++;
    popEscapeLayer(layer);
    dialog.close();
    trigger.setAttribute('aria-expanded', 'false');
    files = rows = [];
    mounts = [];
    mounted = null;
    icons.clear();
    cache.clear();
    list.replaceChildren();
    list.removeAttribute('aria-activedescendant');
    window.removeEventListener('c64-media', refreshMounts);
    window.removeEventListener('resize', revealSelection);
    if (play) document.activeElement?.blur();
    else trigger.focus({ preventScroll: true });
  }
  function markSelection() {
    const option = list.children[selection - first];
    if (!option) return list.removeAttribute('aria-activedescendant');
    option.setAttribute('aria-selected', 'true');
    list.setAttribute('aria-activedescendant', option.id);
  }
  function paint(index, force = false) {
    const start = Math.max(0, Math.floor((index - 9) / 6) * 6);
    if (!force && start === first) return;
    first = start;
    const end = Math.min(first + capacity, rows.length);
    // Bound retained detached nodes even after scrolling through every file.
    if (cache.size > capacity * 2) cache.clear();
    icons.clear();
    const fragment = document.createDocumentFragment();
    for (let i = first; i < end; i++) {
      const file = rows[i];
      let row = cache.get(file);
      if (!row) {
        row = spine(file);
        cache.set(file, row);
      }
      icons.watch(row, file);
      row.id = 'rack-file-' + i;
      row.setAttribute('aria-setsize', rows.length);
      row.setAttribute('aria-posinset', i + 1);
      row.setAttribute('aria-selected', 'false');
      fragment.append(row);
    }
    list.style.setProperty('--rack-before', first * stride + 'px');
    list.style.setProperty('--rack-after', (rows.length - end) * stride + 'px');
    list.replaceChildren(fragment);
    markSelection();
  }
  list.addEventListener('scroll', () => {
    if (rows.length > capacity) paint(Math.floor(list.scrollTop / stride));
  }, { passive: true });
  function action() {
    const file = rows[selection];
    mounted = file && mounts.find(item => item.id === file.id);
    load.textContent = mounted ? '⏏ Eject' : '▶ Load';
    load.disabled = !file || busy;
    size.textContent = file ? file.type.toUpperCase() + ' · ' + librarySize(file.size)
      + (mounted ? ' · Loaded (' + mounted.label + ')' : '') : '';
  }
  function refreshMounts() {
    mounts = mountedLibraryFiles();
    action();
  }
  function revealSelection() {
    if (selection >= 0) list.scrollTop = selection * stride;
  }
  function select(index, reset = false) {
    list.children[selection - first]?.setAttribute('aria-selected', 'false');
    selection = Math.min(rows.length - 1, Math.max(0, index));
    if (reset || selection < first || selection >= first + list.children.length) paint(selection, true);
    else markSelection();
    const file = rows[selection];
    name.textContent = file?.name || '';
    action();
    status.textContent = file ? '' : files.length ? 'No matching files.' : 'Load a file in Media Load to add it here.';
    if (reset) {
      if (selection > 0) revealSelection();
    } else list.children[selection - first]?.scrollIntoView({ block: 'nearest' });
  }
  function render() {
    const query = filter.value.trim();
    const next = query ? filterLibrary(files, query) : files;
    list.scrollTop = 0;
    if (next.length && rows.length === next.length && next.every((file, i) => file === rows[i]) &&
        selection === 0 && !first && query) return;
    rows = next;
    count.textContent = rows.length + (rows.length === 1 ? ' file' : ' files');
    let index = -1;
    if (!query) for (const mount of mounts) {
      index = rows.findIndex(file => file.id === mount.id);
      if (index >= 0) break;
    }
    select(index, true);
  }
  async function open() {
    if (dialog.open || busy) return;
    const request = ++version;
    filter.value = '';
    count.textContent = name.textContent = size.textContent = '';
    load.textContent = '▶ Load';
    status.textContent = 'Reading Library…';
    load.disabled = true;
    dialog.showModal();
    trigger.setAttribute('aria-expanded', 'true');
    pushEscapeLayer(layer);
    (window.matchMedia('(pointer: coarse)').matches ? list : filter).focus({ preventScroll: true });
    const entries = await libList();
    if (request !== version) return;
    files = libraryRows(entries, '');
    mounts = mountedLibraryFiles();
    window.addEventListener('c64-media', refreshMounts);
    window.addEventListener('resize', revealSelection);
    render();
  }
  async function start() {
    const file = rows[selection];
    if (busy || !file) return;
    if (mounted) {
      const ejected = library.eject(file.id);
      refreshMounts();
      status.textContent = ejected ? 'Ejected.' : 'Media already removed.';
      list.focus({ preventScroll: true });
      return;
    }
    if (!library.ready()) {
      status.textContent = 'Close Virtual Breadbin and finish ROM setup first.';
      return;
    }
    busy = filter.disabled = load.disabled = true;
    status.textContent = 'Loading…';
    // A disk or a second SID can require confirmation. Keep the shared
    // prompt inside the active modal and native fullscreen element.
    const confirm = document.getElementById('confirm-modal');
    const home = confirm.parentNode, next = confirm.nextSibling;
    dialog.append(confirm);
    const request = version;
    let loaded = false;
    try { loaded = await library.load(file.id); }
    catch { /* report a storage failure in the rack */ }
    finally {
      home.insertBefore(confirm, next);
      busy = filter.disabled = false;
    }
    if (request !== version) return;
    if (loaded) close(true);
    else {
      load.disabled = false;
      status.textContent = 'File could not be loaded.';
      list.focus();
    }
  }
  trigger.addEventListener('click', open);
  find('close').addEventListener('click', () => close(true));
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
  dialog.addEventListener('click', e => { if (e.target === dialog && !busy) close(true); });
  filter.addEventListener('input', render);
  load.addEventListener('click', start);
  list.addEventListener('click', e => {
    const row = e.target.closest('[role=option]');
    if (row && !busy) select(Number(row.getAttribute('aria-posinset')) - 1);
  });
  dialog.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.isComposing || (e.target !== filter && e.target !== list)) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!e.repeat) start();
      return;
    }
    const delta = { ArrowUp: -1, ArrowDown: 1, PageUp: -6, PageDown: 6 };
    if (e.target === list) { delta.Home = -rows.length; delta.End = rows.length; }
    if (!Object.hasOwn(delta, e.key)) return;
    e.preventDefault();
    if (!busy) select(selection + delta[e.key]);
  });
  return { dialog, open, close };
}

export function viewerControls(viewer, library) {
  const { overlay, stage } = viewer;
  const rack = mediaRack(overlay, library);
  // Keyboard focus enters the viewer explicitly. Otherwise the game owns
  // letters, joystick bindings, Space and the cursor keys.
  function tab(e) {
    if (e.key !== 'Tab' || e.ctrlKey || e.metaKey || e.altKey || viewer._xrSession || viewer.isStudio()) return;
    const scope = rack.dialog.open ? rack.dialog : overlay;
    const stops = [...scope.querySelectorAll('button, a[href], input, [tabindex]')]
      .filter(el => el.tabIndex >= 0 && !el.disabled && el.getClientRects().length && getComputedStyle(el).visibility === 'visible');
    if (!stops.length) return;
    e.preventDefault();
    e.stopPropagation();
    const i = stops.indexOf(document.activeElement);
    const next = i < 0 ? (e.shiftKey ? stops.length - 1 : 0) : (i + (e.shiftKey ? -1 : 1) + stops.length) % stops.length;
    stops[next].focus({ preventScroll: true });
  }
  function camera(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || viewer.isStudio() || viewer._xrSession || e.defaultPrevented) return;
    if (e.key.toLowerCase() === 'g') { e.preventDefault(); document.activeElement.blur(); return; }
    if (e.key.toLowerCase() === 'l') { e.preventDefault(); rack.open(); return; }
    if (e.target !== stage) return;
    const c = viewer.controls;
    if (!c?.enabled) return;
    e.preventDefault();
    if (e.key === 'Enter') { if (!e.repeat) viewer.onDoubleClick?.(); return; }
    if (e.key === ' ') { if (!e.repeat) viewer.toggleSpin(); return; }
    const x = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
    const y = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
    const zoom = e.key === '+' || e.key === '=';
    if (!x && !y && !zoom && e.key !== '-') return;
    viewer._camTween = null;
    if (c.autoRotate) viewer.toggleSpin();
    if (!x && !y) zoom ? c.dollyIn(.92) : c.dollyOut(.92);
    else if (e.shiftKey) c.pan(-x * 24, -y * 24);
    else {
      if (x) c.rotateLeft(-x * .065);
      if (y) c.rotateUp(-y * .065);
    }
  }
  overlay.addEventListener('keydown', camera);
  stage.addEventListener('mousedown', e => { e.preventDefault(); document.activeElement?.blur(); });
  return {
    start() {
      document.addEventListener('keydown', tab, true);
      if (document.activeElement === viewer._opener) viewer._opener?.blur();
    },
    stop() {
      document.removeEventListener('keydown', tab, true);
      rack.close(true);
    },
    closeRack: () => rack.close(true),
  };
}
