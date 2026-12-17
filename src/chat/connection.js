// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen
// src/chat/connection.js — the chat's link to its server: one WebSocket, the
// session token kept per tab (so a reload lands back in the room within the
// server's grace period), requests answered by id, and reconnection with
// backoff. Nothing connects until connect() is called.

import { PROTOCOL } from '../../server/protocol.mjs';

/** The production chat server: the Railway service's own address (README, Chat server). */
export const CHAT_SERVER = 'wss://c64ready-chat-production.up.railway.app/chat';
const TOKEN_KEY = 'c64emu.chat.token';

/**
 * Where to connect: localStorage's `c64emu.chat.server` when set (the tests
 * name their own dev server's /chat), else the dev server's own /chat in
 * development, else the production server.
 */
export function chatServerUrl() {
  try {
    const override = localStorage.getItem('c64emu.chat.server');
    if (override) return override;
  } catch { /* storage blocked */ }
  if (import.meta.env?.DEV && typeof location !== 'undefined') {
    return `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/chat`;
  }
  return CHAT_SERVER;
}

function sessionStore() {
  try { return window.sessionStorage; } catch { return null; }
}

/** Only the Vite app's own chat accepts temporary players. An explicit
 * server selection always uses the normal account flow. */
export function chatIdentity(account) {
  if (!import.meta.env?.DEV || !globalThis.crypto?.randomUUID) return account;
  try { if (localStorage.getItem('c64emu.chat.server')) return account; }
  catch { return account; }
  const key = 'c64emu.chat.devPlayer';
  // A newly opened tab can inherit its opener's session storage.
  const reload = performance.getEntriesByType('navigation')[0]?.type === 'reload';
  const storage = sessionStore();
  let token = null;
  try { if (reload) token = storage?.getItem(key); } catch { /* storage blocked */ }
  token ||= 'dev-player:' + crypto.randomUUID();
  try { storage?.setItem(key, token); } catch { /* in memory for this visit */ }
  const guest = { id: -1 };
  return {
    get user() { return account.token ? account.user : guest; },
    get token() { return account.token || token; },
  };
}

/**
 * @param {object} o
 * @param {string} o.url
 * @param {(event: object) => void} o.onEvent      every pushed server event, and welcome
 * @param {(status: string) => void} o.onStatus    'connecting' | 'online' | 'offline' | 'replaced' | 'banned' | 'old' | 'signin'
 * @param {() => string|null} o.accountToken     the signed-in account's session (src/account/account.js); chatting needs one
 * @param {boolean} [o.watchOnly]    ask for one activity signal without joining or changing a chat session
 */
export function createChatConnection({ url, onEvent, onStatus, accountToken = () => null, watchOnly = false }) {
  const store = watchOnly ? null : sessionStore();
  let ws = null;
  let status = 'offline';
  let wanted = false;
  let retry = 0;
  let retryTimer = null;
  let nextId = 1;
  const pending = new Map();   // id → { resolve, reject, timer }

  const setStatus = (s) => { if (s !== status) { status = s; onStatus?.(s); } };
  const token = () => { try { return store?.getItem(TOKEN_KEY) || undefined; } catch { return undefined; } };
  const saveToken = (t) => { try { if (t) store?.setItem(TOKEN_KEY, t); else store?.removeItem(TOKEN_KEY); } catch { /* storage blocked */ } };

  function failPending(code) {
    for (const [, p] of pending) { clearTimeout(p.timer); p.reject(Object.assign(new Error(code), { code })); }
    pending.clear();
  }

  function open() {
    clearTimeout(retryTimer);
    if (!wanted || ws) return;
    setStatus('connecting');
    let sock;
    try { sock = new WebSocket(url); } catch { schedule(); return; }
    ws = sock;
    sock.addEventListener('open', () => {
      if (ws !== sock) return;
      sock.send(JSON.stringify({ t: watchOnly ? 'watch' : 'hello', v: PROTOCOL, token: token(), account: accountToken() || undefined }));
    });
    sock.addEventListener('message', (e) => {
      if (ws !== sock) return;
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (watchOnly) {
        if (msg.t === 'watching') retry = 0;
        if (msg.t === 'activity') { wanted = false; onEvent?.(msg); }
        return;
      }
      if ((msg.t === 'ok' || msg.t === 'err') && pending.has(msg.id)) {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        clearTimeout(p.timer);
        if (msg.t === 'ok') p.resolve(msg);
        else p.reject(Object.assign(new Error(msg.code), { code: msg.code }));
        return;
      }
      if (msg.t === 'welcome') { saveToken(msg.token); retry = 0; setStatus('online'); }
      onEvent?.(msg);
    });
    sock.addEventListener('close', (e) => {
      if (ws !== sock) return;
      ws = null;
      failPending('OFFLINE');
      // A server without watch support rejects the handshake.
      if (watchOnly && e.code === 1008) { wanted = false; setStatus('offline'); return; }
      // Another tab (a duplicated one shares this tab's storage) took the session over.
      if (e.code === 4001) { saveToken(null); wanted = false; setStatus('replaced'); return; }
      if (e.code === 4003) { saveToken(null); wanted = false; setStatus('banned'); return; }
      if (e.code === 4000) { wanted = false; setStatus('old'); return; }
      // The account's session is gone (signed out elsewhere, expired): sign in again.
      if (e.code === 4004) { saveToken(null); wanted = false; setStatus('signin'); return; }
      schedule();
    });
  }

  function schedule() {
    ws = null;
    if (!wanted) { setStatus('offline'); return; }
    setStatus('offline');
    const delay = Math.min(30_000, 1000 * 2 ** retry++) * (0.75 + Math.random() * 0.5);
    retryTimer = setTimeout(open, globalThis.navigator?.onLine === false ? Math.max(delay, 5000) : delay);
  }

  const onOnline = () => { if (wanted && !ws) { retry = 0; open(); } };
  globalThis.addEventListener?.('online', onOnline);

  return {
    get status() { return status; },
    connect() { wanted = true; open(); },
    /** Drop the session for good: the next connect starts a new one. */
    forget() { saveToken(null); },
    hasSession: () => !!token(),
    close() {
      wanted = false;
      clearTimeout(retryTimer);
      const sock = ws;
      ws = null;
      failPending('OFFLINE');
      sock?.close(1000);
      setStatus('offline');
    },
    request(t, fields = {}, timeoutMs = 10_000) {
      if (!ws || status !== 'online') return Promise.reject(Object.assign(new Error('OFFLINE'), { code: 'OFFLINE' }));
      const id = nextId++;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { pending.delete(id); reject(Object.assign(new Error('TIMEOUT'), { code: 'TIMEOUT' })); }, timeoutMs);
        pending.set(id, { resolve, reject, timer });
        ws.send(JSON.stringify({ t, id, ...fields }));
      });
    },
  };
}
