// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen
// One-way game media. Each connection has one offer and one answer.
// Capture the VIC picture independently of the screen's CRT shader and size.
import { gameToast } from './game-toast.js';

export function captureGame(source, audio) {
  let tap = null, raf = 0;
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext('2d', { alpha: false });
  const capture = canvas.captureStream(50);
  function close() {
    cancelAnimationFrame(raf);
    for (const track of capture.getTracks()) track.stop();
    if (tap) source.sidNode.disconnect(tap);
  }
  try {
    let last = -1, redrawAt = 0, drawToast = null, hadToast = false;
    function draw(time) {
      // A paused machine may already be still when the viewer connects.
      const toast = source.toast;
      if (last !== source.serial || time >= redrawAt || toast || hadToast) {
        last = source.serial;
        redrawAt = time + 1000;
        source.draw(ctx);
        if (toast) {
          drawToast ??= gameToast();
          drawToast(ctx, toast, source.toastPlace, time);
        }
        hadToast = !!toast;
      }
      raf = requestAnimationFrame(draw);
    }
    draw(performance.now());
    if (audio) {
      tap = source.audioCtx.createMediaStreamDestination();
      source.sidNode.connect(tap);
      capture.addTrack(tap.stream.getAudioTracks()[0]);
    }
    return { stream: capture, close };
  } catch (e) {
    close();
    throw e;
  }
}

function selectedRoute(stats) {
  let pair;
  for (const entry of stats.values()) {
    if (entry.type === 'transport' && entry.selectedCandidatePairId) {
      pair = stats.get(entry.selectedCandidatePairId);
      break;
    }
    if (entry.type === 'candidate-pair' && entry.state === 'succeeded' && (entry.selected || entry.nominated)) pair = entry;
  }
  if (!pair) return '';
  const local = stats.get(pair.localCandidateId)?.candidateType;
  const remote = stats.get(pair.remoteCandidateId)?.candidateType;
  if (local === 'relay' || remote === 'relay') return 'RELAY';
  return local && remote ? 'DIRECT' : '';
}

export function gamePeer({ capture, audio, turn, relayOnly, signal, onTrack, onLive, onRoute, onFailure }) {
  if (relayOnly && !turn) throw new Error('Relay unavailable');
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const iceServers = local || relayOnly ? [] : [{ urls: 'stun:stun.cloudflare.com:3478' }];
  if (turn) iceServers.push(turn);
  const pc = new RTCPeerConnection({ iceServers, bundlePolicy: 'max-bundle', iceTransportPolicy: relayOnly ? 'relay' : 'all' });
  if (relayOnly && pc.getConfiguration().iceTransportPolicy !== 'relay') {
    pc.close();
    throw new Error('Relay-only policy unavailable');
  }
  let closed = false;
  let finishGathering = null;
  let routeTimer, route = '', checking = false, hasRelay = false;
  function connectionFailed() {
    if (closed) return;
    if (relayOnly && !route) return onFailure('privacy');
    if (!pc.remoteDescription) return onFailure('signal');
    if (route) return onFailure('lost');
    if (!turn) return onFailure(turn === null ? 'unavailable' : 'direct');
    onFailure(hasRelay ? 'network' : 'allocation');
  }
  let deadline = setTimeout(connectionFailed, 30_000);

  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(deadline);
    clearTimeout(routeTimer);
    finishGathering?.();
    pc.close();
  }

  // Sample only the selected pair, never display or log candidate addresses.
  async function checkRoute() {
    if (closed || checking || !onRoute) return;
    checking = true;
    clearTimeout(routeTimer);
    try {
      const next = selectedRoute(await pc.getStats());
      if (!closed && next && next !== route) {
        route = next;
        onRoute(next);
      }
    } catch { /* Some browsers omit transport statistics. */ }
    checking = false;
    if (!closed) routeTimer = setTimeout(checkRoute, route ? 10_000 : 2000);
  }
  function connected() {
    if (closed) return;
    clearTimeout(deadline);
    onLive();
    checkRoute();
  }
  function stateChanged() {
    if (closed) return;
    const state = pc.connectionState || pc.iceConnectionState;
    if (state === 'connected' || state === 'completed') connected();
    else if (state === 'failed' || pc.iceConnectionState === 'failed') connectionFailed();
    else if (state === 'disconnected') {
      clearTimeout(deadline);
      deadline = setTimeout(connectionFailed, 8000);
    }
  }
  pc.onconnectionstatechange = stateChanged;
  pc.oniceconnectionstatechange = stateChanged;
  pc.ontrack = ({ track }) => {
    if (closed || capture || (track.kind === 'audio' && !audio)) { track.stop(); return; }
    onTrack(track);
  };

  async function describe(description) {
    if (closed) return;
    await pc.setLocalDescription(description);
    if (closed) return;
    // Include candidates in the description. A slow STUN lookup must not
    // prevent a pair on the same network from using its local candidates.
    if (pc.iceGatheringState !== 'complete') await new Promise(resolve => {
      const timer = setTimeout(finish, 6000);
      function finish() {
        clearTimeout(timer);
        pc.onicegatheringstatechange = null;
        finishGathering = null;
        resolve();
      }
      finishGathering = finish;
      pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') finish(); };
    });
    if (closed) return;
    const sdp = pc.localDescription.sdp;
    hasRelay = / typ relay\b/.test(sdp);
    if (relayOnly && !hasRelay) return onFailure('privacy');
    await signal(sdp);
  }

  return {
    // A playing remote picture also proves connectivity if the browser
    // didn't deliver a connection state event.
    mediaStarted: connected,
    async offer() {
      for (const track of capture.getTracks()) {
        pc.addTransceiver(track, { direction: 'sendonly', streams: [capture] });
      }
      await describe(await pc.createOffer());
    },
    async receive({ type, sdp }) {
      if (type !== (capture ? 'answer' : 'offer')) throw new Error('Unexpected peer description');
      await pc.setRemoteDescription({ type, sdp });
      if (!closed && !capture) await describe(await pc.createAnswer());
    },
    close,
  };
}
