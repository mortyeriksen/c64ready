// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

export const TURN_TTL_SECONDS = 30 * 60;

const endpoints = new Set([
  'turn:turn.cloudflare.com:3478?transport=udp',
  'turn:turn.cloudflare.com:443?transport=udp',
  'turns:turn.cloudflare.com:443?transport=tcp',
  'turns:turn.cloudflare.com:5349?transport=tcp',
]);

// Only short-lived credentials leave the server. Keep provider responses,
// request headers and errors out of both chat and application logs.
export function createTurn({ keyId, token, fetchImpl = fetch, log = () => {} }) {
  if (!keyId?.trim() || !token?.trim()) return null;
  const base = 'https://rtc.live.cloudflare.com/v1/turn/keys/' + encodeURIComponent(keyId.trim()) + '/credentials/';
  async function post(path, body) {
    const res = await fetchImpl(base + path, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(3500),
      headers: { Authorization: 'Bearer ' + token.trim(), 'Content-Type': 'application/json' },
      body,
    });
    if (!res.ok) throw new Error();
    return res;
  }
  return {
    async issue() {
      try {
        const res = await post('generate-ice-servers', JSON.stringify({ ttl: TURN_TTL_SECONDS }));
        const { iceServers } = await res.json();
        for (const { urls, username, credential } of iceServers) {
          if (typeof username !== 'string' || !username || typeof credential !== 'string' || !credential) continue;
          const allowed = Array.isArray(urls) && urls.filter(url => endpoints.has(url));
          if (allowed?.length) return { urls: allowed, username, credential };
        }
      } catch { /* Direct ICE remains available. */ }
      log('TURN credentials unavailable');
      return null;
    },
    async revoke(username) {
      const path = encodeURIComponent(username) + '/revoke';
      try { await post(path); }
      catch {
        try { await post(path); }
        catch { log('TURN revocation failed twice, credentials will expire'); }
      }
    },
  };
}
