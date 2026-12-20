// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen
import { LIMITS } from '../../server/protocol.mjs';
import { captureGame, gamePeer } from './game-peer.js';
import { gameReplay } from './game-replay.js';
import { createCloseButton } from '../ui/close-button.js';
import { pushEscapeLayer, popEscapeLayer } from '../ui/escape-stack.js';
import { loadedItems } from '../media/now-loaded.js';

const privacy = 'Cloudflare helps connect you. The other player may see your public IP even if RELAY appears. Only connect with someone you trust.';
const privateNote = 'Cloudflare will relay the encrypted stream. If the relay is unavailable, sharing stops.';
const failures = {
  privacy: 'Relay-only sharing is unavailable. No direct connection was attempted. Check both players have the latest version and try again later.',
  signal: 'Could not exchange connection details. Try inviting again.',
  direct: 'Direct connection failed. No relay is configured for this call.',
  unavailable: 'Direct connection failed and the relay service was unavailable. Try again later.',
  allocation: 'Could not connect directly or reach the relay. Try another network.',
  network: 'Both direct and relay connections failed. Try another network.',
  picture: 'Connected, but no video arrived. Try sharing again.',
  lost: 'The video connection dropped. Try sharing again.',
};

export function createGameSharing({ h, container, st, conn, source, loadedGame, onInvite, onView }) {
  const button = (text, onclick, name = text) => h('button', {
    type: 'button', class: 'btn chat-small', title: name, 'aria-label': name, onclick,
  }, text);
  const card = h('section', { class: 'game-share', hidden: true, 'aria-label': 'Game sharing' });
  // The viewer stays mounted above the active tab while browsing achievements.
  container.before(card);
  const share = button('SHARE GAME', setup, 'Share game');
  share.classList.add('chat-share');
  // An invited viewer has a single call. A host has one per selected member.
  const guests = new Map();
  let call = null, dialog = null, capture = null, audio = false, relayOnly = false;
  let updateDialog = null;
  const active = c => c.host ? guests.get(c.member.id) === c : call === c;

  function show(...nodes) {
    card.replaceChildren(...nodes);
    card.hidden = !nodes.length;
  }
  const row = (...items) => h('div', { class: 'share-row' }, items);
  const note = text => h('div', { class: 'share-note', role: 'status' }, text);
  function privacyChoice(input) {
    const info = note('');
    const update = () => { info.textContent = input.checked ? privateNote : privacy; };
    input.addEventListener('change', update);
    update();
    return [h('label', { class: 'share-privacy' }, input, 'Relay only · hide my IP from the other player'), info];
  }
  function notice(text) {
    show(row(note(text), button('×', () => show(), 'Dismiss')));
  }
  function refresh() {
    const me = st.channel?.members.find(m => m.id === st.me);
    share.hidden = !!call || guests.size > 0 || !me || st.status !== 'online' || me.muted;
    if ((!me && (call || guests.size || dialog?.open)) || (call && st.hidden.has(call.member.id)) ||
        (me?.muted && (guests.size || dialog?.open))) return end();
    for (const guest of guests.values()) if (st.hidden.has(guest.member.id)) remove(guest);
    updateDialog?.();
  }
  function release(id, reason) {
    if (id && conn.status === 'online') conn.request('share-end', { call: id, reason }).catch(() => {});
  }
  function end(text = '', notify = true) {
    dialog?.close();
    for (const guest of guests.values()) {
      guest.peer?.close();
      guest.previous?.close();
      if (notify) release(guest.id);
    }
    guests.clear();
    capture?.close();
    capture = null;
    const old = call;
    call = null;
    old?.exitFull?.();
    show();
    if (old) {
      old.peer?.close();
      old.previous?.close();
      old.stopReplay?.();
      for (const t of old.stream?.getTracks() ?? []) t.stop();
      if (notify) release(old.id);
      onInvite(false);
      onView(false);
    }
    refresh();
    if (text) notice(text);
  }
  function renderHost(message = '') {
    refresh();
    if (!guests.size) return message ? notice(message) : show();
    let live = 0, connecting = 0;
    for (const c of guests.values()) {
      if (c.live) live++;
      else if (c.peer) connecting++;
    }
    const pending = guests.size - live - connecting;
    const counts = [live && live + ' watching', connecting && connecting + ' connecting',
      pending && pending + ' invited', audio ? 'SID on' : 'Silent'].filter(Boolean);
    show(row(note(counts.join(' · ')), button('MANAGE', setup, 'Manage viewers'),
      button('STOP ALL', () => end(), 'Stop sharing')), message ? note(message) : '');
  }
  function remove(c, message = '', notify = true) {
    if (!active(c)) return;
    guests.delete(c.member.id);
    c.peer?.close();
    c.previous?.close();
    if (notify) release(c.id);
    if (capture && ![...guests.values()].some(g => g.peer)) {
      capture.close();
      capture = null;
    }
    renderHost(message);
  }
  function setup() {
    if (call || dialog) return;
    const screen = source();
    if (!screen) return end('Power on your C64 before sharing a game.');
    if (!window.RTCPeerConnection || !HTMLCanvasElement.prototype.captureStream) return notice('This browser cannot share a game.');
    const available = () => (st.channel?.members ?? []).filter(m =>
      m.here && m.id !== st.me && !st.hidden.has(m.id) && !guests.has(m.id));
    if (!guests.size && !available().length) return notice('Another player must join Chat before you can invite them.');
    const preview = h('canvas', { width: screen.width, height: screen.height, 'aria-label': 'Your C64 picture' });
    screen.draw(preview.getContext('2d'));
    const sound = h('input', { type: 'checkbox', checked: guests.size ? audio : !!screen.sidNode });
    const protect = h('input', { type: 'checkbox', checked: !!guests.size && relayOnly });
    const choices = h('div', { class: 'share-choices' });
    const people = h('div', { class: 'share-people' });
    const count = note('');
    const selected = new Set();
    const send = button('SEND INVITE', () => {
      const members = available().filter(m => selected.has(m.id));
      if (!members.length || members.length + guests.size > LIMITS.viewers || !source()) return;
      if (!guests.size) {
        audio = sound.checked;
        relayOnly = protect.checked;
      }
      box.close();
      for (const member of members) invite(member);
    }, 'Send invite');
    function sync() {
      const used = guests.size + selected.size;
      count.textContent = used + ' of ' + LIMITS.viewers + ' places taken';
      for (const input of choices.querySelectorAll('input')) input.disabled = !input.checked && used >= LIMITS.viewers;
      send.disabled = selected.size === 0;
      send.textContent = selected.size > 1 ? 'SEND INVITES' : 'SEND INVITE';
      send.setAttribute('aria-label', selected.size > 1 ? 'Send invites' : 'Send invite');
      sound.disabled = !!guests.size || !screen.sidNode;
      protect.disabled = !!guests.size;
    }
    const box = h('dialog', { class: 'share-dialog', 'aria-label': 'Share game' },
      h('h2', {}, guests.size ? 'MANAGE VIEWERS' : 'SHARE GAME'), preview, people, count, choices,
      h('label', { class: 'share-audio' }, sound, 'Include SID sound, even if muted locally'),
      note('Viewers see your C64 picture, trophies and scores. Each viewer uses more upload bandwidth. You keep control.'),
      ...privacyChoice(protect),
      row(button(guests.size ? 'DONE' : 'CANCEL', () => box.close()), send));
    const layer = { isOpen: () => box.open, close: () => box.close() };
    box.onclose = () => { popEscapeLayer(layer); box.remove(); if (dialog === box) { dialog = null; updateDialog = null; } };
    dialog = box;
    const initial = available();
    if (!guests.size && initial.length === 1) selected.add(initial[0].id);
    updateDialog = () => {
      const members = available();
      for (const id of selected) if (!members.some(m => m.id === id)) selected.delete(id);
      const focused = box.querySelector(':focus')?.dataset.member;
      people.replaceChildren(...[...guests.values()].map(c => {
        const action = c.peer ? 'Remove' : 'Cancel';
        const stop = button(action.toUpperCase(), () => remove(c), action + ' ' + c.member.nick);
        stop.dataset.member = c.member.id;
        const state = c.live ? 'Watching' : c.peer ? 'Connecting' : 'Invited';
        return row(h('span', {}, c.member.nick, ' · ', state, c.route ? ' · ' + c.route : ''), stop);
      }));
      choices.replaceChildren(...members.map(m => {
        const input = h('input', { type: 'checkbox', 'data-member': m.id, checked: selected.has(m.id),
          onchange: () => { if (input.checked) selected.add(m.id); else selected.delete(m.id); sync(); } });
        return h('label', {}, input, m.nick);
      }));
      sync();
      if (focused) Array.from(box.querySelectorAll('[data-member]')).find(el => el.dataset.member === focused)?.focus();
    };
    updateDialog();
    container.append(box);
    box.showModal();
    pushEscapeLayer(layer);
  }

  async function invite(member) {
    const c = { host: true, member, audio, relayOnly };
    guests.set(member.id, c);
    renderHost();
    try {
      // The bundled cartridge can be named without sending a local filename.
      const game = loadedGame() ?? (loadedItems().some(item => item.slot === 'cart' && item.title === 'LAST LIGHT 1.3') ? 'last-light' : null);
      const reply = await conn.request('share-invite', { member: member.id, audio, game, relay: true, relayOnly });
      if (!active(c)) return release(reply.call);
      c.id = reply.call;
    } catch (error) {
      const reason = { BUSY: 'Already sharing or watching.', RATE_LIMITED: 'Wait before inviting again.', FULL: 'All places are taken.' };
      remove(c, member.nick + ' · ' + (reason[error.code] || 'Could not send invitation.'));
    }
  }
  function incoming(e) {
    const member = st.channel?.members.find(m => m.id === e.member);
    if (!member || call || guests.size || dialog || st.hidden.has(e.member) || !window.RTCPeerConnection) return release(e.call);
    const c = call = { host: false, member, audio: e.audio, id: e.call, title: e.game || 'C64 screen' };
    refresh();
    onInvite(true);
    const protect = h('input', { type: 'checkbox', checked: e.relayOnly, disabled: e.relayOnly });
    show(note(member.nick + ' invited you to watch ' + c.title + (c.audio ? ' with SID sound.' : '.')),
      ...privacyChoice(protect), row(button('DECLINE', () => end(), 'Decline invitation'), button('▶ WATCH LIVE', async () => {
        if (call !== c || c.accepted) return;
        c.accepted = true;
        c.relayOnly = protect.checked;
        onInvite(false);
        connecting(c);
        try {
          const reply = await conn.request('share-accept', { call: c.id, relay: true, relayOnly: c.relayOnly });
          if (call === c) startPeer(c, reply);
        } catch { if (call === c) failed(c, c.relayOnly ? 'privacy' : 'signal'); }
      }, 'Watch live')));
  }
  function connecting(c) {
    show(row(note('Connecting to ' + c.member.nick + '…'), button('CANCEL', () => end(), 'Cancel connection')));
  }
  // Keep the video and the paused frame mounted through fullscreen changes.
  // The same layout fills the viewport if native fullscreen is unavailable.
  function fullscreen(c) {
    const enter = button('⛶', open, 'Enter fullscreen');
    enter.classList.add('share-enter');
    const exit = createCloseButton({ className: 'fs-close-btn', title: 'Exit fullscreen (Esc)',
      label: 'Exit fullscreen', onClose: close });
    const layer = { isOpen: () => exit.isConnected, close };
    let timer;
    function reveal() {
      card.classList.remove('share-idle');
      clearTimeout(timer);
      timer = setTimeout(() => card.classList.add('share-idle'), 2500);
    }
    function changed() {
      if (document.fullscreenElement !== card) close();
    }
    function open() {
      if (layer.isOpen()) return;
      c.exitFull = close;
      card.append(exit);
      card.classList.add('share-fullscreen');
      pushEscapeLayer(layer);
      card.addEventListener('pointermove', reveal);
      card.addEventListener('pointerdown', reveal);
      document.addEventListener('fullscreenchange', changed);
      card.requestFullscreen?.().then(() => {
        // The host can stop sharing while the browser enters fullscreen.
        if (!layer.isOpen() && document.fullscreenElement === card) return document.exitFullscreen();
      }).catch(() => {});
      exit.focus({ preventScroll: true });
      reveal();
    }
    function close() {
      if (!layer.isOpen()) return;
      c.exitFull = null;
      clearTimeout(timer);
      card.removeEventListener('pointermove', reveal);
      card.removeEventListener('pointerdown', reveal);
      document.removeEventListener('fullscreenchange', changed);
      popEscapeLayer(layer);
      if (document.fullscreenElement === card) document.exitFullscreen().catch(() => {});
      card.classList.remove('share-fullscreen', 'share-idle');
      exit.remove();
      if (call === c) enter.focus({ preventScroll: true });
    }
    return enter;
  }
  function viewer(c) {
    const status = h('span', { class: 'share-status', role: 'status' }, 'WAITING');
    c.routeEl = h('span', { class: 'share-route' }, c.route || '');
    const video = h('video', { muted: true, playsinline: true, 'aria-label': c.title + ' by ' + c.member.nick });
    video.muted = true;
    const start = button('▶ PLAY', () => playVideo(), 'Play stream');
    start.classList.add('share-start');
    start.hidden = true;
    const still = h('img', { hidden: true, alt: 'Paused game frame' });
    const slider = h('input', { type: 'range', min: 0, max: 0, value: 0, 'aria-label': 'Received frames' });
    const previous = button('│◀', null, 'Previous frame'), next = button('▶│', null, 'Next frame');
    const play = button('Ⅱ', null, 'Pause stream'), live = button('LIVE', null, 'Go live');
    const sound = button('♫×', null, 'Unmute stream');
    sound.hidden = !c.audio;
    const counter = h('span', { class: 'share-counter' });
    const enter = fullscreen(c);
    const wide = button('◫', () => {
      c.wide = !c.wide;
      wide.setAttribute('aria-pressed', String(c.wide));
      onView(true, c.wide);
    }, 'Side by side');
    wide.classList.add('share-wide');
    wide.setAttribute('aria-pressed', 'false');
    show(row(h('span', { class: 'share-title' }, h('strong', {}, c.title), ' · ' + c.member.nick), c.routeEl, status, wide),
      h('div', { class: 'share-picture' }, video, still, start),
      h('div', { class: 'share-controls' }, row(counter, slider),
        row(play, previous, next, live, sound, enter, button('LEAVE', () => end(), 'Leave stream'))));
    onView(true);
    // Mount the muted inline player as soon as a video track is offered.
    // The first decoded picture, not a signalling event, starts replay.
    const noPicture = () => {
      if (call === c) failed(c, c.live ? 'picture' : 'network');
    };
    let timeout;
    function playing() {
      if (call !== c || !video.videoWidth) return;
      clearTimeout(timeout);
      start.hidden = true;
      video.onplaying = video.onloadeddata = null;
      c.peer.mediaStarted();
      c.stopReplay = gameReplay({ video, still, slider, previous, next, play, live, sound, counter, status });
    }
    function playVideo() {
      start.hidden = true;
      if (!video.onplaying) {
        video.play().catch(() => { if (call === c) start.hidden = false; });
        return;
      }
      counter.textContent = 'Waiting for picture…';
      clearTimeout(timeout);
      timeout = setTimeout(noPicture, 30_000);
      video.play().catch(() => {
        if (call !== c || !video.onplaying) return;
        clearTimeout(timeout);
        counter.textContent = 'Tap Play to watch';
        start.hidden = false;
      });
    }
    for (const control of [slider, previous, next, play, live, sound]) control.disabled = true;
    c.stopReplay = () => {
      clearTimeout(timeout);
      video.onplaying = video.onloadeddata = null;
      video.pause();
      video.srcObject = null;
    };
    video.onplaying = playing;
    video.onloadeddata = () => { if (!video.paused) playing(); };
    c.replaceStream = stream => {
      video.srcObject = c.stream = stream;
      playVideo();
    };
    video.srcObject = c.stream;
    playVideo();
  }
  function startPeer(c, { turn, relayOnly: required, generation = 0 }) {
    // A privacy request must be confirmed by the server on every connection.
    if (c.relayOnly && required !== true) return failed(c, 'privacy');
    c.relayOnly = required === true;
    if (c.relayOnly && !turn) return failed(c, 'privacy');
    const screen = c.host ? source() : null;
    if (c.host && !screen) return end('The C64 is off.');
    if (c.host) capture ??= captureGame(screen, c.audio);
    const stream = c.host ? null : new MediaStream();
    if (!c.host && !c.stream) c.stream = stream;
    // Use a fresh TURN allocation. Keep the current picture, replay and
    // fullscreen controls mounted while the new connection negotiates.
    c.previous = c.peer;
    c.generation = generation;
    let ready = false, direct = false, signalled = false;
    function report() {
      if (turn && ready && signalled) conn.request('share-ready', { call: c.id, generation, direct }).catch(() => {});
    }
    const peer = c.peer = gamePeer({
      capture: capture?.stream, audio: c.audio, turn, relayOnly: c.relayOnly,
      onFailure: reason => { if (c.peer === peer) failed(c, reason); },
      onRoute: route => {
        if (!active(c) || c.peer !== peer) return;
        if (!direct && route === 'DIRECT') {
          direct = true;
          if (ready) report();
        }
        c.route = route;
        if (c.host) updateDialog?.();
        else if (c.routeEl) c.routeEl.textContent = route;
      },
      async signal(sdp) {
        await conn.request('share-signal', { call: c.id, sdp, generation });
        signalled = true;
        if (active(c) && c.peer === peer) report();
      },
      onTrack: track => {
        stream.addTrack(track);
        if (track.kind === 'video' && !c.stopReplay) viewer(c);
      },
      onLive: () => {
        if (!active(c) || c.peer !== peer || ready) return;
        ready = true;
        if (c.previous) {
          if (!c.host) c.replaceStream(stream);
          c.previous.close();
          c.previous = null;
        }
        report();
        c.live = true;
        if (c.host) renderHost();
      },
    });
    if (c.host) {
      renderHost();
      peer.offer().catch(() => { if (c.peer === peer) failed(c); });
    }
  }
  function failed(c, reason = 'signal') {
    if (!active(c)) return;
    release(c.id, reason);
    if (c.host) remove(c, c.member.nick + ' · ' + failures[reason], false);
    else end(failures[reason], false);
  }
  async function event(e) {
    if (e.t === 'share-invite') return incoming(e);
    const c = call ?? [...guests.values()].find(g => g.id === e.call);
    if (!c || !c.id || c.id !== e.call) return;
    try {
      if (e.t === 'share-end') {
        const reason = failures[e.reason] || ({ expired: 'Invitation or connection timed out.', declined: 'Invitation declined.' })[e.reason] || 'Sharing ended.';
        if (c.host) remove(c, c.member.nick + ' · ' + reason, false);
        else end(reason, false);
      } else if (e.t === 'share-accepted' && c.host && !c.peer) {
        startPeer(c, e);
      } else if (e.t === 'share-renew' && c.live && e.generation === c.generation + 1) {
        startPeer(c, e);
      } else if (e.t === 'share-signal' && c.peer && (e.generation ?? 0) === c.generation) {
        await c.peer.receive(e);
      }
    } catch { if (active(c)) failed(c, c.relayOnly ? 'privacy' : 'signal'); }
  }
  window.addEventListener('pagehide', () => end());
  return { share, event, refresh, end, powerOff() { if (guests.size || dialog) end(); } };
}
