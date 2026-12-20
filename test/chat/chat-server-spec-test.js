// The chat server (server/chat.mjs) with real WebSocket clients on a real
// listener and a clock the test drives. Each check is one rule of the design:
// chatting needs an account and the account's name is the name in the chat
// (accounts are stubbed here: the token "acct:Ann" is the account Ann; the
// real lookup is server/accounts.mjs); there is one channel, which every
// session joins on hello and which never closes; the server sets every
// author; a message can mention games with achievements, while unlocks and new bests stay out of it;
// members vote a member out for an hour, counted by address; limits hold;
// bans act on the client address behind the trusted proxy; the log keeps
// every message with its IP address for the retention period; and the admin
// console needs its passkey, its cookie and its own origin.

import http from 'node:http';
import net from 'node:net';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createChatLog } from '../../server/log.mjs';
import { createNotifier } from '../../server/notify.mjs';
import { createTurn } from '../../server/turn.mjs';
import { createChatServer, DEFAULTS } from '../../server/chat.mjs';
import { clientAddress, addressKey } from '../../server/address.mjs';
import { PROTOCOL, cleanText, cleanName, cleanMentions, mentions } from '../../server/protocol.mjs';
import { openDatabase } from '../../server/db.mjs';
import { createAdminPasskeys } from '../../server/admin-passkeys.mjs';
import { newSetupKey, setupKeyHash } from '../../server/admin.mjs';
import { authenticator } from './_authenticator.js';

let testNo = 0, failing = 0, current = [];
function expect(cond, msg) { if (!cond) current.push(msg); }
function ok(label) {
  testNo++;
  if (!current.length) console.log(`ok  - test ${testNo}: ${label}`);
  else {
    failing++;
    console.log(`FAIL test ${testNo}: ${label}`);
    for (const m of current) console.log(`     - ${m}`);
    current = [];
  }
}

let clock = 1_700_000_000_000;
const notified = [];
const SETUP_KEY = newSetupKey();
const adminPasskeys = createAdminPasskeys({ db: openDatabase(':memory:') });
const signedOut = new Set();   // account tokens signed out since they said hello
const otherLogin = new Map();  // extra login token → account name
const accountIds = new Map();
const accountId = (name) => { if (!accountIds.has(name)) accountIds.set(name, accountIds.size + 1); return accountIds.get(name); };
const logDir = fs.mkdtempSync(path.join(os.tmpdir(), 'c64chat-log-'));
const chatLog = createChatLog({ dir: logDir, now: () => clock });
const readLog = (dir = logDir) => fs.readdirSync(dir).sort().flatMap((f) => fs.readFileSync(path.join(dir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
const relayRequests = [], warnings = [];
const udp = 'turn:turn.cloudflare.com:3478?transport=udp';
const tls = 'turns:turn.cloudflare.com:443?transport=tcp';
let respond, issued = 0;
const turn = createTurn({
  keyId: 'test-key', token: 'server-secret', log: message => warnings.push(message),
  async fetchImpl(url, options) {
    relayRequests.push({ url, options });
    if (url.endsWith('/revoke')) return new Response(null, { status: 204 });
    if (respond) await respond();
    const username = 'viewer-' + ++issued;
    return Response.json({ iceServers: [
      { urls: ['stun:stun.cloudflare.com:3478'] },
      { urls: [udp, tls, 'turn:unknown.example:3478'], username, credential: 'pw-' + username, extra: 'server-secret' },
    ] }, { status: 201 });
  },
});
const chat = createChatServer({
  turn,
  chatLog,
  origins: ['https://c64ready.com'],
  trustProxy: 1,
  admin: { passkeys: adminPasskeys, setupKeySha256: setupKeyHash(SETUP_KEY), keyUsed: adminPasskeys.keyUsed, useKey: adminPasskeys.useKey },
  notify: (t) => notified.push(t),
  blockedWords: ['frak'],
  authenticate(token) {
    if (!/^acct:\w+$/.test(token) || signedOut.has(token)) return null;
    const name = otherLogin.get(token) ?? token.slice(5);
    return { id: accountId(name), name };
  },
  // The games with achievements a message may mention.
  findGame: (id) => ({ uridium: { id: 'uridium', title: 'Uridium' }, 'bomb-jack': { id: 'bomb-jack', title: 'Bomb Jack' } })[id] ?? null,
  now: () => clock,
  manualClock: true,
});
const server = http.createServer((req, res) => { if (!chat.handleRequest(req, res)) res.writeHead(404).end(); });
server.on('upgrade', (req, sock, head) => { if (!chat.handleUpgrade(req, sock, head)) sock.destroy(); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;
const advance = (ms) => { clock += ms; chat.tick(); };

let ipNo = 1;
const freshIp = () => `203.0.113.${ipNo++}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function client({ path = '/chat', ip = freshIp(), headers = {} } = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}${path}`, { headers: { 'x-forwarded-for': `198.51.100.9, ${ip}`, ...headers } });
  const c = { ws, ip, events: [], waiters: [], nextId: 1, closeCode: null };
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    const w = c.waiters.findIndex((x) => x.pred(m));
    if (w >= 0) { const [x] = c.waiters.splice(w, 1); x.resolve(m); } else c.events.push(m);
  });
  c.closed = new Promise((r) => ws.addEventListener('close', (e) => { c.closeCode = e.code; r(e.code); }));
  c.opened = new Promise((resolve, reject) => { ws.addEventListener('open', resolve); ws.addEventListener('error', reject); });
  c.send = (m) => ws.send(JSON.stringify(m));
  c.next = (pred, ms = 1000) => {
    const i = c.events.findIndex(pred);
    if (i >= 0) return Promise.resolve(c.events.splice(i, 1)[0]);
    return new Promise((resolve, reject) => {
      const x = { pred, resolve };
      c.waiters.push(x);
      setTimeout(() => { const at = c.waiters.indexOf(x); if (at >= 0) { c.waiters.splice(at, 1); reject(new Error('timed out waiting for an event')); } }, ms);
    });
  };
  c.req = (t, fields = {}) => { const id = c.nextId++; c.send({ t, id, ...fields }); return c.next((m) => (m.t === 'ok' || m.t === 'err') && m.id === id); };
  c.drop = () => { c.events.length = 0; };
  return c;
}
async function watch(account, opts = {}) {
  const x = client(opts);
  await x.opened;
  x.send({ t: 'watch', v: PROTOCOL, account });
  await x.next(m => m.t === 'watching');
  return x;
}
// A client signed in as the account `as` (a fresh one by default); a chat
// token resumes that session, under the account it belongs to.
let guestNo = 1;
const tokenAccount = new Map();
async function guest(opts = {}) {
  const c = client(opts);
  await c.opened;
  const as = opts.as ?? tokenAccount.get(opts.token) ?? `Guest${guestNo++}`;
  c.send({ t: 'hello', v: PROTOCOL, token: opts.token, account: `acct:${as}` });
  const w = await c.next((m) => m.t === 'welcome');
  c.token = w.token; c.id = w.id; c.welcome = w; c.as = as;
  tokenAccount.set(w.token, as);
  return c;
}
// Each block starts with an empty channel: whoever an earlier block left
// behind is gone once the grace period has passed. Players get names of their
// own, since a vote keeps an account out for an hour.
async function settle() { await sleep(40); advance(DEFAULTS.graceMs); }
let crowd = 0;
async function channelWith(n) {
  await settle();
  const tag = `C${++crowd}p`;
  const all = [];
  for (let i = 0; i < n; i++) all.push(await guest({ as: `${tag}${i}` }));
  for (const c of all) c.drop();
  const [first, ...others] = all;
  return { first, others, all };
}
function upgradeStatus(path, headers) {
  return new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path, headers: {
      Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': crypto.randomBytes(16).toString('base64'), ...headers,
    } });
    req.on('upgrade', (res, sock) => { sock.destroy(); resolve(101); });
    req.on('response', (res) => { res.resume(); resolve(res.statusCode); });
    req.on('error', () => resolve(0));
    req.end();
  });
}
function get(path, headers = {}) {
  return new Promise((resolve) => {
    http.get({ host: '127.0.0.1', port: PORT, path, headers: { 'x-forwarded-for': '192.0.2.50', ...headers } }, (res) => {
      let body = '';
      res.on('data', (d) => { body += d; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
  });
}
// A WebSocket by hand, to send frames no well-behaved client would.
function maskedFrame(opcode, text, { fin = true, rsv = 0 } = {}) {
  const payload = Buffer.from(text, 'utf8');
  const mask = crypto.randomBytes(4);
  const head = payload.length < 126 ? Buffer.from([(fin ? 0x80 : 0) | rsv | opcode, 0x80 | payload.length])
    : Buffer.from([(fin ? 0x80 : 0) | rsv | opcode, 0x80 | 126, payload.length >> 8, payload.length & 255]);
  const body = Buffer.from(payload);
  for (let i = 0; i < body.length; i++) body[i] ^= mask[i & 3];
  return Buffer.concat([head, mask, body]);
}
function rawSocket(ip = freshIp()) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(PORT, '127.0.0.1');
    const r = { sock, texts: [], closeCode: null, ended: false, buf: Buffer.alloc(0) };
    r.done = new Promise((res) => sock.on('close', () => { r.ended = true; res(); }));
    sock.on('error', () => {});
    let upgraded = false;
    sock.on('data', (d) => {
      r.buf = Buffer.concat([r.buf, d]);
      if (!upgraded) {
        const at = r.buf.indexOf('\r\n\r\n');
        if (at < 0) return;
        if (!/^HTTP\/1\.1 101/.test(r.buf.toString('latin1', 0, at))) { reject(new Error('no upgrade')); return; }
        upgraded = true; r.buf = r.buf.subarray(at + 4); resolve(r);
      }
      while (r.buf.length >= 2) {
        let len = r.buf[1] & 0x7f, off = 2;
        if (len === 126) { len = r.buf.readUInt16BE(2); off = 4; }
        if (r.buf.length < off + len) break;
        const op = r.buf[0] & 0x0f, body = r.buf.subarray(off, off + len);
        if (op === 1) r.texts.push(JSON.parse(body.toString('utf8')));
        if (op === 8) r.closeCode = body.length >= 2 ? body.readUInt16BE(0) : 1005;
        r.buf = r.buf.subarray(off + len);
      }
    });
    sock.write(`GET /chat HTTP/1.1\r\nHost: 127.0.0.1\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n`
      + `Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${crypto.randomBytes(16).toString('base64')}\r\nX-Forwarded-For: ${ip}\r\n\r\n`);
  });
}


// ── Shared rules ─────────────────────────────────────────────────────────────
{
  expect(cleanText('a\u202eb\u0007c') === 'ab c', 'direction overrides are removed and control characters become spaces');
  expect(cleanText('x'.repeat(281)) === null, 'a message longer than 280 characters is refused');
  expect(cleanText('   ') === null, 'an empty message is refused');
  expect(cleanName('Ni\u200bne  Fan', 16) === 'Nine Fan', 'names lose invisible characters and repeated spaces');
  expect(JSON.stringify(cleanMentions(['uridium', 'uridium', 'Bad Id', 7, 'a', 'b', 'c'])) === '["uridium","a","b"]', 'mentions are game ids, each once, at most three');
  expect(mentions('try @BOMB jack now', 'Bomb Jack') && !mentions('try Bomb Jack', 'Bomb Jack'), 'a mention is @ and the title, in any case');
  ok('text, names and mentions are cleaned the same way on both sides');
}
{
  const req = (xff, own = '10.9.9.9') => ({ socket: { remoteAddress: own }, headers: xff ? { 'x-forwarded-for': xff } : {} });
  expect(clientAddress(req('1.1.1.1, 2.2.2.2'), 1) === '2.2.2.2', 'behind one proxy the rightmost forwarded address is the client');
  expect(clientAddress(req('1.1.1.1, 2.2.2.2'), 0) === '10.9.9.9', 'without a trusted proxy the socket address is the client');
  expect(clientAddress(req('not-an-ip'), 1) === '10.9.9.9', 'a forwarded value that is not an address is ignored');
  expect(addressKey('2001:db8:1:2:3:4:5:6') === addressKey('2001:db8:1:2::9'), 'an IPv6 /64 counts as one address');
  expect(addressKey('::ffff:192.0.2.1') === '192.0.2.1', 'an IPv4-mapped address counts as its IPv4 address');
  ok('the client address comes from the trusted proxy hop, and a /64 is one address');
}

// ── Sessions ─────────────────────────────────────────────────────────────────
{
  const c = await guest();
  expect(typeof c.token === 'string' && c.token.length >= 20, 'welcome carries a session token');
  expect(/^[0-9a-f]{8}$/.test(c.id), 'welcome carries a public member id');
  expect(c.welcome.room?.code === 'CHAT', 'a new session is in the channel');
  c.ws.close();
  for (const account of [undefined, 'acct:', 'nobody']) {
    const x = client();
    await x.opened;
    x.send({ t: 'hello', v: PROTOCOL, account });
    expect((await x.next((m) => m.t === 'err')).code === 'SIGN_IN', `a hello without a known account is told to sign in (${account})`);
    expect(await x.closed === 4004, 'and closed');
  }
  ok('hello needs an account, and gives a session for it');
}
{
  await settle();
  const denied = client();
  await denied.opened;
  denied.send({ t: 'watch', v: PROTOCOL });
  expect(await denied.closed === 4004, 'activity signals require a signed-in account');
  const speaker = await guest({ as: 'Listener' });
  const before = chat.stats().sessions;
  const listener = await watch('acct:Listener');
  expect(chat.stats().sessions === before, 'watching does not create a chat session');
  expect((await speaker.req('say', { text: 'My own message' })).t === 'ok', 'watching leaves the existing chat connected');
  const revoked = await watch('acct:Departed');
  signedOut.add('acct:Departed');
  const friend = await guest({ as: 'Friend' });
  expect(friend.welcome.room.members.length === 2, 'only joined players appear online');
  await friend.req('say', { text: 'Hello there' });
  expect(await listener.closed === 1000, 'the first message from another account completes the watch');
  expect(JSON.stringify(listener.events) === '[{"t":"activity"}]', 'the signal contains no message, history, presence or sender information');
  expect(await revoked.closed === 4004 && !revoked.events.length, 'signing out revokes the activity signal');
  speaker.ws.close();
  friend.ws.close();
  ok('the pre-join dot signals only new messages and leaves presence alone');
}
{
  otherLogin.set('acct:Tablet', 'Silent');
  const first = await watch('acct:Silent');
  const sameLogin = await watch('acct:Silent');
  const tablet = await watch('acct:Tablet');
  signedOut.add('acct:Silent');
  chat.dropLogin('acct:Silent');
  expect(await first.closed === 4004 && await sameLogin.closed === 4004, 'logout closes all watches on that login without a message or tick');
  expect(tablet.closeCode === null, 'another login on the same account stays connected');
  chat.dropAccount(accountId('Silent'));
  expect(await tablet.closed === 4004, 'an account-wide sign-out closes the other login too');
  const expired = await watch('acct:Expired');
  signedOut.add('acct:Expired');
  advance(DEFAULTS.pingMs);
  expect(await expired.closed === 4004, 'the keep-alive check ends an expired watch even in a quiet channel');
  ok('passive Chat connections follow login and account revocation');
}
{
  const { all: [host, viewer, other] } = await channelWith(3);
  const invite = () => host.req('share-invite', { member: viewer.id, game: 'uridium', audio: true });
  const { call } = await invite();
  const invitation = await viewer.next(m => m.t === 'share-invite');
  expect(invitation.member === host.id && invitation.game === 'Uridium' && invitation.audio, 'the server names the inviting member and known game');
  const signal = { call, sdp: 'v=0\r\n' + 'a=example\r\n'.repeat(550) };
  expect((await host.req('share-signal', { call, sdp: 'v=0\r\n' })).code === 'BAD_REQUEST', 'no peer signalling before acceptance');
  expect((await other.req('share-accept', { call })).code === 'NOT_FOUND', 'a third player cannot accept an invitation');
  expect((await host.req('share-accept', { call })).code === 'BAD_REQUEST', 'a host cannot consent for the viewer');
  expect((await other.req('share-invite', { member: viewer.id })).code === 'BUSY', 'a player has only one invitation');
  expect((await viewer.req('share-accept', { call })).t === 'ok', 'only the invited viewer can accept');
  await host.next(m => m.t === 'share-accepted');
  expect((await host.req('share-signal', signal)).t === 'ok', 'an accepted pair can exchange a browser-sized description');
  expect((await viewer.next(m => m.t === 'share-signal')).type === 'offer', 'the host sends the offer');
  expect((await viewer.req('share-signal', signal)).t === 'ok', 'the viewer can answer');
  expect((await host.next(m => m.t === 'share-signal')).type === 'answer', 'the answer reaches the host');
  expect((await viewer.req('share-invite', { member: other.id })).code === 'BUSY', 'a viewer cannot host a second stream');
  await host.req('say', { text: 'Still here' });
  await other.next(m => m.t === 'msg');
  expect(!other.events.some(m => m.t.startsWith('share-')), 'the shared chat carries no invitations or private descriptions');
  signedOut.add('acct:' + viewer.as);
  advance(1000);
  await host.next(m => m.t === 'share-end' && m.call === call);
  expect(await viewer.closed === 4004, 'a revoked viewer loses an established stream without sending another request');
  signedOut.delete('acct:' + viewer.as);
  const returned = await guest({ as: viewer.as });
  const reinvite = () => host.req('share-invite', { member: returned.id });
  const again = await reinvite();
  expect((await returned.req('share-accept', { call })).code === 'NOT_FOUND', 'a stale invitation cannot start another session');
  advance(46_000);
  expect((await host.next(m => m.t === 'share-end' && m.call === again.call)).reason === 'expired', 'unanswered invitations expire');
  const last = await reinvite();
  returned.ws.close();
  await host.next(m => m.t === 'share-end' && m.call === last.call);
  host.ws.close(); other.ws.close();
  ok('private game sharing requires consent, stays out of Chat and ends on disconnect');
}
{
  expect(!createTurn({ keyId: 'test-key' }), 'a missing secret leaves direct sharing available');
  const { all: [host, viewer, other] } = await channelWith(3);
  const invite = async () => (await host.req('share-invite', { member: viewer.id, relay: true })).call;
  const accept = call => viewer.req('share-accept', { call, relay: true });
  const call = await invite();
  await other.req('share-accept', { call, relay: true });
  expect(!relayRequests.length, 'only mutual relay support and consent from the invited viewer request credentials');
  const a = await accept(call);
  const b = await host.next(m => m.t === 'share-accepted');
  expect(a.turn.username !== b.turn.username && a.turn.credential !== b.turn.credential, 'each browser gets separate TURN credentials');
  expect(a.turn.urls.join() === [udp, tls].join(), 'only approved UDP and TLS relays are offered');
  expect(relayRequests.length === 2 && relayRequests.every(({ url, options }) =>
    url === 'https://rtc.live.cloudflare.com/v1/turn/keys/test-key/credentials/generate-ice-servers' &&
    options.headers.Authorization === 'Bearer server-secret' && options.method === 'POST' &&
    options.redirect === 'error' && options.signal && JSON.parse(options.body).ttl === 1800), 'TURN credentials expire after 30 minutes');
  expect(!JSON.stringify([a, b, warnings]).includes('server-secret'), 'the long-lived key stays on the server');
  expect(!JSON.stringify([other.events, readLog()]).includes('pw-viewer-'), 'private relay credentials stay out of Chat and logs');
  await host.req('share-end', { call, reason: 'allocation' });
  expect((await viewer.next(m => m.t === 'share-end')).reason === 'allocation', 'the other peer receives the connection failure category');
  expect([a, b].every(m => relayRequests.some(r => r.url.endsWith('/' + m.turn.username + '/revoke'))), 'ending the call revokes both credentials');

  const delayed = await invite();
  const gate = Promise.withResolvers();
  respond = () => gate.promise;
  const pending = accept(delayed);
  expect((await accept(delayed)).code === 'BAD_REQUEST', 'duplicate acceptance cannot provision more relays');
  await host.req('share-end', { call: delayed });
  gate.resolve();
  expect((await pending).code === 'NOT_FOUND', 'cancellation during provisioning prevents credential delivery');
  expect(!host.events.some(m => m.t === 'share-accepted'), 'the host cannot start a cancelled call');
  expect(relayRequests.filter(r => r.url.endsWith('/revoke')).length === 4, 'late credentials are revoked on cancellation');

  respond = () => { throw new Error('server-secret'); };
  const direct = await invite();
  expect((await accept(direct)).turn === null, 'an unavailable provider allows direct ICE');
  expect((await host.next(m => m.t === 'share-accepted')).turn === null, 'both peers know the relay is unavailable');
  expect(warnings.length > 0 && !warnings.join().includes('server-secret'), 'relay failures are logged without provider details');
  await host.req('share-end', { call: direct });
  respond = null;
  host.ws.close(); viewer.ws.close(); other.ws.close();
  ok('TURN credentials require consent and expire with their own call');
}
{
  const { all: [host, viewer] } = await channelWith(2);
  const invite = async relayOnly => (await host.req('share-invite', { member: viewer.id, relay: true, relayOnly })).call;
  const accept = (call, relayOnly) => viewer.req('share-accept', { call, relay: true, relayOnly });
  const privateCall = await invite(true);
  expect((await viewer.next(m => m.t === 'share-invite')).relayOnly, 'the invitation discloses mandatory relay use');
  expect((await accept(privateCall)).code === 'RELAY_REQUIRED', 'a legacy viewer cannot downgrade a private invitation');
  expect((await accept(await invite(), true)).code === 'RELAY_REQUIRED', 'a legacy host cannot downgrade a private acceptance');
  respond = () => { throw new Error('offline'); };
  expect((await accept(await invite(false), true)).code === 'RELAY_REQUIRED', 'a relay outage denies private sharing');
  respond = null;
  expect(!host.events.some(e => e.t === 'share-accepted'), 'no private failure permits direct signalling');
  const call = await invite(false);
  const a = await accept(call, true);
  const b = await host.next(e => e.t === 'share-accepted');
  expect(a.relayOnly && b.relayOnly, 'a viewer can require relay-only ICE for both players');
  const signal = async generation => {
    const msg = { call, sdp: 'v=0\r\n', generation };
    for (const peer of [host, viewer]) expect((await peer.req('share-signal', msg)).t === 'ok', 'each generation permits an offer and answer');
  };
  const ready = (peer, generation) => peer.req('share-ready', { call, generation, direct: false });
  await signal(0);
  await ready(host, 0);
  const before = issued;
  advance(25 * 60_000);
  await sleep(10);
  expect(issued === before, 'both players must confirm connection before renewal');
  await ready(viewer, 0);
  advance(1);
  advance(1);
  const refreshed = await Promise.all([host, viewer].map(c => c.next(m => m.t === 'share-renew')));
  expect(issued === before + 2 && refreshed.every(m => m.generation === 1 && m.relayOnly), 'one private renewal per lease preserves relay-only mode');
  expect(refreshed[0].turn.username !== refreshed[1].turn.username, 'renewal credentials are separate');
  expect((await host.req('share-signal', { call, sdp: 'v=0\r\n' })).code === 'BAD_REQUEST', 'stale offers cannot replace a renewed connection');
  await signal(1);
  const revoked = m => relayRequests.some(r => r.url.endsWith('/' + m.turn.username + '/revoke'));
  await ready(host, 1);
  expect((await ready(viewer, 0)).code === 'BAD_REQUEST', 'stale confirmations cannot retire current credentials');
  expect(![a, b].some(revoked), 'the old connection is available until both peers confirm the handover');
  await ready(viewer, 1);
  expect([a, b].every(revoked), 'the handover revokes the previous lease');
  const gate = Promise.withResolvers();
  respond = () => gate.promise;
  advance(25 * 60_000);
  const count = relayRequests.filter(r => r.url.endsWith('/revoke')).length;
  await host.req('share-end', { call });
  gate.resolve();
  await sleep(20);
  respond = null;
  expect(relayRequests.filter(r => r.url.endsWith('/revoke')).length === count + 4, 'ending during renewal revokes active and late credentials');
  expect(!host.events.some(e => e.t === 'share-renew'), 'late credentials are never delivered');
  host.ws.close(); viewer.ws.close();
  ok('relay-only requires mutual support and live calls renew without a downgrade');
}
{
  const { all: [host, viewer] } = await channelWith(2);
  const invite = async () => (await host.req('share-invite', { member: viewer.id, relay: true, relayOnly: false })).call;
  const accept = call => viewer.req('share-accept', { call, relay: true, relayOnly: false });
  const call = await invite();
  const a = await accept(call);
  const b = await host.next(m => m.t === 'share-accepted');
  for (const peer of [host, viewer]) await peer.req('share-signal', { call, sdp: 'v=0\r\n' });
  const ready = peer => peer.req('share-ready', { call, generation: 0, direct: true });
  const revoked = m => relayRequests.some(r => r.url.endsWith('/' + m.turn.username + '/revoke'));
  await ready(host);
  expect(!revoked(a), 'one player cannot revoke the other player’s fallback');
  await ready(viewer);
  expect([a, b].every(revoked), 'direct connections promptly relinquish both TURN credentials');
  await host.req('share-end', { call });
  for (let i = 1; i < 8; i++) {
    advance(10_000);
    const id = await invite();
    expect(!!(await accept(id)).turn, 'two sets of four viewers fit the relay allowance');
    await host.req('share-end', { call: id });
  }
  const before = issued;
  host.ws.close();
  await sleep(25);
  const again = await guest({ as: host.as });
  const other = await guest();
  const next = await other.req('share-invite', { member: again.id, relay: true, relayOnly: false });
  expect((await again.req('share-accept', { call: next.call, relay: true, relayOnly: false })).turn === null,
    'account limits follow a reconnect and a change from host to viewer');
  expect(issued === before, 'rate limits apply before contacting the provider');
  again.ws.close(); viewer.ws.close(); other.ws.close();
  ok('direct calls revoke unused credentials and TURN issuance is bounded per account');
}
{
  const logs = [];
  let attempts = 0;
  const provider = createTurn({
    keyId: 'test-key', token: 'secret', log: message => logs.push(message),
    async fetchImpl() { attempts++; throw new Error('sensitive provider details'); },
  });
  await provider.revoke('private-username');
  expect(attempts === 2, 'an unsuccessful revocation is retried once');
  expect(logs.length === 1 && logs[0].includes('revocation failed'), 'persistent revocation failures reach the server log');
  expect(!/private-username|sensitive|secret/.test(logs.join()), 'revocation logs omit credentials and provider details');
  ok('revocation failures are retried and reported privately');
}
{
  const { first: host, others: viewers } = await channelWith(6);
  const invite = v => host.req('share-invite', { member: v.id });
  const calls = [];
  for (const v of viewers.slice(0, 4)) calls.push((await invite(v)).call);
  expect(calls.every(Boolean) && new Set(calls).size === 4, 'four simultaneous invitations have separate calls');
  expect((await invite(viewers[4])).code === 'FULL', 'a pending invitation reserves a place');
  expect((await viewers[0].req('share-accept', { call: calls[1] })).code === 'NOT_FOUND', 'viewers cannot accept for each other');
  for (let i = 0; i < 4; i++) await viewers[i].req('share-accept', { call: calls[i] });
  const sdp = 'v=0\r\n' + 'a=example\r\n'.repeat(550);
  for (let i = 3; i >= 0; i--) {
    const call = calls[i];
    expect((await host.req('share-signal', { call, sdp })).t === 'ok', 'concurrent offers retain their payload allowance');
    expect((await viewers[i].next(m => m.t === 'share-signal')).call === call, 'each offer reaches only its viewer');
    expect((await viewers[i].req('share-signal', { call, sdp })).t === 'ok', 'each viewer can answer independently');
  }
  expect((await invite(viewers[4])).code === 'FULL', 'four live viewers fill the stream');
  await host.req('share-end', { call: calls[1] });
  await viewers[1].next(m => m.t === 'share-end');
  const replacement = await invite(viewers[4]);
  expect(!!replacement.call, 'removing one viewer frees a slot immediately');
  advance(46_000);
  await host.next(m => m.t === 'share-end' && m.call === replacement.call);
  expect(!viewers[0].events.some(m => m.t === 'share-end'), 'another invitation timing out leaves active viewers connected');
  host.ws.close();
  for (const i of [0, 2, 3]) await viewers[i].next(m => m.t === 'share-end' && m.call === calls[i]);
  for (const v of viewers) v.ws.close();
  ok('four viewers share a host with independent signalling and lifetimes');
}
{
  const { all: [host, viewer, other] } = await channelWith(3);
  const invite = sender => sender.req('share-invite', { member: viewer.id });
  for (let i = 0; i < 5; i++) {
    const { call } = await invite(host);
    expect(!!call, 'the host may send an initial burst of five invitations');
    await viewer.req('share-end', { call });
  }
  otherLogin.set('acct:AnotherDevice', host.as);
  const replacement = await guest({ as: 'AnotherDevice' });
  expect((await invite(replacement)).code === 'RATE_LIMITED', 'a replacement Chat session on another login keeps the same account limit');
  const independent = await invite(other);
  expect(!!independent.call, 'an unrelated account has its own invitation limit');
  await viewer.req('share-end', { call: independent.call });
  advance(15_000);
  const fresh = await invite(replacement);
  expect(!!fresh.call, 'one invitation becomes available after 15 seconds');
  await viewer.req('share-end', { call: fresh.call });
  expect((await invite(replacement)).code === 'RATE_LIMITED', 'only one invitation was replenished');
  for (const x of [replacement, viewer, other]) x.ws.close();
  ok('invitation limits follow the account and refill over time');
}
{
  const { first, others: [stale] } = await channelWith(2);
  signedOut.add('acct:' + stale.as);
  expect((await first.req('share-invite', { member: stale.id })).code === 'NOT_FOUND', 'the server checks the recipient session before sending an invitation');
  expect(await stale.closed === 4004 && !stale.events.some(m => m.t === 'share-invite'), 'a signed-out viewer never receives an invitation');
  first.ws.close();
  ok('both sides of game sharing need an active account session');
}
{
  const c = await guest({ as: 'Leaver' });
  const other = await guest({ as: 'Stayer' });
  expect((await c.req('say', { text: 'still here' })).t === 'ok', 'a signed-in member speaks');
  signedOut.add('acct:Leaver');
  expect((await c.req('vote', { member: other.id })).code === 'SIGN_IN', 'once the account signs out, any request is refused, a vote too');
  expect(await c.closed === 4004, 'and the socket is closed');
  other.ws.close();
  ok('a socket whose account signed out can do nothing more');
}
{
  const c = client();
  await c.opened;
  c.send({ t: 'lobby', id: 1 });
  expect(await c.closed === 1008, 'a request before hello closes the socket');
  const d = client();
  await d.opened;
  advance(DEFAULTS.helloTimeoutMs);
  expect(await d.closed === 4002, 'a socket that never says hello is closed after the timeout');
  ok('a socket must say hello first, and in time');
}
{
  const a = await guest();
  const b = await guest({ token: a.token });
  expect(b.id === a.id, 'the same token resumes the same session');
  expect((await a.next((m) => m.t === 'replaced')).t === 'replaced', 'the older socket is told it was replaced');
  expect(await a.closed === 4001, 'and closed');
  b.ws.close();
  ok('one socket per session: a new one fences the old');
}

// ── The channel ──────────────────────────────────────────────────────────────
{
  await settle();
  const a = await guest({ as: 'Ann' });
  expect(a.welcome.room?.code === 'CHAT', 'saying hello puts a session in the channel');
  expect(a.welcome.room.owner === null, 'the channel has no host');
  const b = await guest({ as: 'Ben' });
  const seen = await a.next((m) => m.t === 'room' && m.room.members.some((x) => x.id === b.id));
  const ben = seen.room.members.find((x) => x.id === b.id);
  expect(ben?.nick === 'Ben' && ben.uid === accountId('Ben'), 'members see a newcomer by account name');
  expect(!a.events.some((m) => m.t === 'notice'), 'arriving is not announced in the messages');
  b.ws.close();
  await b.closed;
  expect(!!await a.next((m) => m.t === 'room' && m.room.members.some((x) => x.id === b.id && !x.here)), 'a dropped member shows as away during the grace period');
  const back = await guest({ token: b.token });
  expect(back.id === b.id && back.welcome.room?.code === 'CHAT', 'reconnecting within the grace period resumes the place');
  await back.req('leave');
  expect(!!await a.next((m) => m.t === 'room' && !m.room.members.some((x) => x.id === b.id)), 'leaving takes the member out at once');
  expect((await back.req('join')).t === 'ok', 'and joining puts them back');
  const twin = await guest({ as: 'Ann' });
  expect(twin.welcome.room?.code === 'CHAT', 'the same account on another device takes its place in the chat');
  expect((await a.next((m) => m.t === 'replaced')).t === 'replaced' && await a.closed === 4001, 'and the older session is told it moved, and closed');
  const annNow = (await back.next((m) => m.t === 'room' && m.room.members.some((x) => x.id === twin.id))).room.members.filter((x) => x.uid === accountId('Ann'));
  expect(annNow.length === 1, 'so the account is in the chat once');
  back.ws.close();
  await back.closed;
  const again = await guest({ as: 'Ben' });
  expect(again.welcome.room?.code === 'CHAT', 'a new session takes over from one that dropped, without waiting out its grace period');
  for (const c of [twin, again]) c.ws.close();
  ok('hello puts every account in the one channel, named by the account, on its newest device');

  // An account has one session in all, in the channel or out of it: leaving and connecting again
  // cannot keep a second socket open.
  await settle();
  const out = await guest({ as: 'Ola' });
  await out.req('leave');
  const anew = await guest({ as: 'Ola' });
  expect(anew.welcome.room?.code === 'CHAT', 'a new session of an account that left is in the channel');
  expect(await Promise.race([out.closed, sleep(1000).then(() => 'still open')]) === 4001, 'and the one that left is told it moved, and closed');
  out.ws.close();
  anew.ws.close();
  ok('an account has one session, in the channel or out of it');

  // One address holds a bounded number of sockets: past it, a new one is refused until one closes.
  await settle();
  const home = freshIp();
  const many = [];
  for (let i = 0; i < DEFAULTS.maxPerAddress; i++) {
    // Admission lets ten in at once and two a second after: the clock moves on between.
    if (i % 10 === 9) advance(5000);
    many.push(await guest({ ip: home }));
  }
  advance(5000);
  expect(await upgradeStatus('/chat', { 'x-forwarded-for': home }) === 429, `past ${DEFAULTS.maxPerAddress} sockets, an address is refused`);
  expect(await upgradeStatus('/chat', { 'x-forwarded-for': freshIp() }) === 101, 'while another address is not');
  many[0].ws.close();
  await many[0].closed;
  await sleep(40);
  expect(await upgradeStatus('/chat', { 'x-forwarded-for': home }) === 101, 'once one of its sockets closes, the address may open another');
  for (const c of many.slice(1)) c.ws.close();
  ok('one address holds a bounded number of sockets');
}
{
  const { first, all } = await channelWith(2);
  await first.req('say', { text: 'still here later' });
  for (const c of all) c.ws.close();
  await settle();
  const late = await guest();
  expect(late.welcome.room?.code === 'CHAT' && late.welcome.room.members.length === 1, 'the channel stays open when everyone has gone');
  expect(late.welcome.room.history.some((m) => m.text === 'still here later'), 'with its recent messages');
  late.ws.close();
  ok('the channel never closes, and keeps its recent messages');
}

// ── Messages ─────────────────────────────────────────────────────────────────
{
  const { first: host, others: [b] } = await channelWith(2);
  const sent = await host.req('say', { text: 'hello\u202e there frak', from: { id: 'x', nick: 'SYSOP' } });
  expect(sent.t === 'ok', 'a member may speak');
  const got = await b.next((m) => m.t === 'msg');
  expect(got.m.from.id === host.id && got.m.from.nick === host.as && got.m.from.uid === accountId(host.as), 'the author is the sender as the server knows them, not what the message claims');
  expect(got.m.text === 'hello there ****', 'direction controls are removed and blocked words starred out');
  expect((await b.req('say', { text: 'y'.repeat(281) })).code === 'TEXT_INVALID', 'an oversized message is refused');
  let limited = false;
  for (let i = 0; i < 6; i++) if ((await b.req('say', { text: `m${i}` })).code === 'RATE_LIMITED') limited = true;
  expect(limited, 'a burst of more than five messages is limited');
  host.ws.close(); b.ws.close();
  ok('the server sets the author, cleans the text and limits the rate');
}
{
  const { first: host, others: [b] } = await channelWith(2);
  const code = 'CHAT';
  // Plain, with a variation selector, with a skin tone, a flag, and a family joined by zero-width joiners.
  const text = 'gg 👍 🕹️ 👍🏽 🇳🇴 👨‍👩‍👧';
  b.drop();
  await host.req('say', { text });
  expect((await b.next((m) => m.t === 'msg')).m.text === text, 'emojis of every kind arrive exactly as sent');
  expect((await host.req('say', { text: '🎉'.repeat(280) })).t === 'ok', 'the limit counts an emoji as one character');
  await chatLog.flush();
  expect(readLog().some((l) => l.ev === 'msg' && l.room === code && l.text === text), 'and are logged exactly');
  host.ws.close(); b.ws.close();
  ok('messages carry emojis untouched');
}
{
  const { first: host, others: [b] } = await channelWith(2);
  await host.req('say', { text: 'try @Uridium, then @bomb jack', games: ['uridium', 'bomb-jack'] });
  const got = await b.next((m) => m.t === 'msg');
  expect(JSON.stringify(got.m.games) === JSON.stringify([{ id: 'uridium', title: 'Uridium' }, { id: 'bomb-jack', title: 'Bomb Jack' }]), 'a message carries the games it mentions, by id and title');
  await host.req('say', { text: 'try @Uridium', games: ['uridium', 'bomb-jack', 'no-such-game'] });
  expect(JSON.stringify((await b.next((m) => m.t === 'msg')).m.games) === '[{"id":"uridium","title":"Uridium"}]', 'only a known game whose @title is in the text counts');
  await host.req('say', { text: 'no games here', games: ['uridium'] });
  expect(!(await b.next((m) => m.t === 'msg')).m.games, 'a message that mentions nothing carries no games');
  expect(chat.announce === undefined, 'the chat posts no unlocks or new bests: those are in the activity feed');
  host.ws.close(); b.ws.close();
  ok('a message can mention games; unlocks and new bests stay out of the chat');
}

// ── The log ──────────────────────────────────────────────────────────────────
{
  const { first: host, others: [b, c] } = await channelWith(3);
  const code = 'CHAT';
  await host.req('say', { text: 'meet me frak' });
  await host.req('vote', { member: b.id });
  await c.req('vote', { member: b.id });
  await b.next((m) => m.t === 'kicked');
  await chatLog.flush();
  const lines = readLog();
  const msg = lines.find((l) => l.ev === 'msg' && l.room === code && l.id === host.id);
  expect(msg?.ip === host.ip, `a message is logged with the IP address behind the proxy (saw ${msg?.ip})`);
  expect(msg?.text === 'meet me frak', 'with the words as written, before blocked words are starred out');
  expect(msg?.nick === host.as && msg?.id === host.id && typeof msg?.at === 'string', 'and its author and time');
  expect(lines.some((l) => l.ev === 'join' && l.room === code && l.ip === b.ip), 'joining is logged');
  expect(lines.some((l) => l.ev === 'kick' && l.room === code && l.id === b.id && l.ip === b.ip), 'a kick is logged with who was removed');
  host.ws.close(); b.ws.close(); c.ws.close();
  ok('the log keeps every message, join and removal with the IP address');
}
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c64chat-keep-'));
  const DAY = 24 * 3600_000;
  let t = Date.UTC(2026, 0, 1, 12);
  const keep = createChatLog({ dir, days: 90, now: () => t });
  keep.write({ ev: 'first' }); await keep.flush();
  t += 30 * DAY; keep.write({ ev: 'second' }); await keep.flush();
  expect(fs.readdirSync(dir).length === 2, 'one file per day');
  t += 61 * DAY; keep.write({ ev: 'third' }); await keep.flush();
  const names = fs.readdirSync(dir).sort();
  expect(names.length === 2 && names[0] === 'chat-2026-01-31.jsonl', `a file older than 90 days is deleted, a younger one kept (saw ${names.join(', ')})`);
  await keep.close();
  fs.rmSync(dir, { recursive: true, force: true });
  ok('log files are kept for the retention period and no longer');
}

// ── Injection ────────────────────────────────────────────────────────────────
{
  const c = await guest();
  for (const t of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'valueOf']) {
    expect((await c.req(t)).code === 'BAD_REQUEST', `a request named "${t}" is refused, not looked up on Object`);
  }
  for (const t of ['create', 'kick', 'mute', 'lobby']) expect((await c.req(t)).code === 'BAD_REQUEST', `the rooms' requests are gone ("${t}")`);
  c.ws.send('{"t":"say","id":"pp","text":"proto @Uridium","__proto__":{"polluted":1},'
    + '"games":["uridium",{"id":"uridium","html":"<script>"},"../../etc","__proto__"]}');
  const said = await c.next((m) => m.t === 'msg' && m.m.text === 'proto @Uridium');
  expect(({}).polluted === undefined && Object.prototype.polluted === undefined, 'a "__proto__" key in a request pollutes nothing');
  expect(JSON.stringify(said.m.games) === '[{"id":"uridium","title":"Uridium"}]', 'a mention is only ever a known game id: objects, paths and other keys are dropped');
  await c.req('say', { text: 'red \u001b[31mALERT\u001b[0m bell\u0007 nul\u0000' });
  await chatLog.flush();
  const raw = fs.readdirSync(logDir).map((f) => fs.readFileSync(path.join(logDir, f), 'utf8')).join('');
  expect(!/[\u0000-\u0008\u000b-\u001f\u007f]/.test(raw), 'no control character, terminal escapes included, reaches the log');
  expect(readLog().some((l) => l.ev === 'msg' && l.text === 'red  [31mALERT [0m bell  nul'), 'control characters are logged as spaces');
  c.ws.close();
  ok('requests cannot pollute prototypes, smuggle fields or write control characters to the log');
}
{
  const sent = [];
  const fake = async (url, opts) => { sent.push(opts); return {}; };
  createNotifier('https://discord.com/api/webhooks/1/abc', { fetch: fake })('a report from room "@everyone [x](http://evil) **hi**"');
  const body = JSON.parse(sent[0].body);
  expect(Array.isArray(body.allowed_mentions?.parse) && body.allowed_mentions.parse.length === 0, 'Discord is told to resolve no mentions');
  expect(!/(?<!\\)[@\[\]()*]/.test(body.content), `Discord markdown and mentions in a room name are escaped (saw ${body.content})`);
  createNotifier('https://ntfy.sh/topic', { fetch: fake })('line\u001b[2Jwith\nbreak');
  expect(sent[1].body === 'line [2Jwith break' && /text\/plain/.test(sent[1].headers['Content-Type']), 'ntfy gets one plain line without control characters');
  ok('report notifications cannot ping a channel or carry markup');
}

// ── Frames ───────────────────────────────────────────────────────────────────
{
  const ok1 = await rawSocket();
  const hello = JSON.stringify({ t: 'hello', v: PROTOCOL, account: 'acct:Fragments' });
  ok1.sock.write(Buffer.concat([maskedFrame(1, hello.slice(0, 5), { fin: false }), maskedFrame(0, hello.slice(5, 12), { fin: false }), maskedFrame(0, hello.slice(12))]));
  await sleep(150);
  expect(ok1.texts.some((m) => m.t === 'welcome'), 'a message in three fragments still arrives whole');
  ok1.sock.destroy();

  const flood = await rawSocket();
  const pieces = [maskedFrame(1, '{', { fin: false })];
  for (let i = 0; i < 20000; i++) pieces.push(maskedFrame(0, '', { fin: false }));
  flood.sock.write(Buffer.concat(pieces));
  await Promise.race([flood.done, sleep(1500)]);
  expect(flood.ended && flood.closeCode === 1009, `a message split into thousands of empty fragments is refused and the socket closed (code ${flood.closeCode})`);

  const rsv = await rawSocket();
  rsv.sock.write(maskedFrame(1, hello, { rsv: 0x40 }));
  await Promise.race([rsv.done, sleep(1000)]);
  expect(rsv.ended && rsv.closeCode === 1002, 'a frame with reserved bits set closes the socket');

  const ctl = await rawSocket();
  ctl.sock.write(maskedFrame(9, 'x', { fin: false }));
  await Promise.race([ctl.done, sleep(1000)]);
  expect(ctl.ended && ctl.closeCode === 1002, 'a fragmented control frame closes the socket');
  ok('fragments are bounded in number and size, and malformed frames are refused');
}

// ── Moderation by members ────────────────────────────────────────────────────
{
  const { first: a, others: [b, c] } = await channelWith(3);
  await b.req('vote', { member: c.id });
  const r = await a.next((m) => m.t === 'room' && m.room.members.find((x) => x.id === c.id)?.votes === 1);
  expect(r.room.members.some((x) => x.id === c.id), 'one vote of the two others present is not a majority');
  const accountWatch = await watch('acct:' + c.as);
  const addressWatch = await watch('acct:SameAddress', { ip: c.ip });
  await a.req('vote', { member: c.id });
  expect(await accountWatch.closed === 4003, 'a vote immediately stops watches by that account');
  expect(await addressWatch.closed === 4003, 'a vote immediately stops watches from that address');
  const excluded = client();
  await excluded.opened;
  excluded.send({ t: 'watch', v: PROTOCOL, account: 'acct:' + c.as });
  expect(await excluded.closed === 4003 && !excluded.events.length, 'a banned account cannot start a watch');
  const kicked = await c.next((m) => m.t === 'kicked');
  expect(kicked.by === 'vote' && kicked.until === clock + DEFAULTS.voteBanMs, 'a majority of the others present removes a member, for an hour');
  expect((await c.req('join')).code === 'BANNED', 'the removed session cannot come back meanwhile');
  const d = await guest({ ip: c.ip });
  expect(d.welcome.room === null && d.welcome.banned === kicked.until, 'nor a new session from the same address, which is told until when');
  const e = await guest({ as: c.as });
  expect(e.welcome.room === null && !!e.welcome.banned, 'nor the same account from another address');
  advance(DEFAULTS.voteBanMs);
  expect((await e.req('join')).t === 'ok', 'after the hour they may come back');
  for (const x of [a, b, c, d, e]) x.ws.close();
  ok('a majority vote removes a member for an hour, by session, account and address');
}
{
  const { first: target } = await channelWith(1);
  const ip = freshIp();
  const x1 = await guest({ ip }), x2 = await guest({ ip }), x3 = await guest({ ip });
  const first = await x1.req('vote', { member: target.id });
  expect(first.counted === true && first.votes === 1 && first.need === 2 && !first.removed, `a vote answers whether it counted and how many are needed (got ${JSON.stringify(first)})`);
  for (const g of [x2, x3]) await g.req('vote', { member: target.id });
  const twin = await guest({ ip: target.ip });
  const own = await twin.req('vote', { member: target.id });
  expect(own.counted === false && own.votes === 1, `a vote from the member's own address does not count (got ${JSON.stringify(own)})`);
  const view = await x1.req('join');
  expect(view.room.members.some((m) => m.id === target.id), 'several sessions from one address cannot vote a member out');
  expect(view.room.members.find((m) => m.id === target.id)?.votes === 1, 'they count as one vote');
  const other = await guest();
  await other.req('vote', { member: target.id });
  expect((await target.next((m) => m.t === 'kicked')).by === 'vote', 'a second address agreeing makes the majority');
  for (const g of [target, x1, x2, x3, twin, other]) g.ws.close();
  ok('votes count addresses, not sessions, and one newcomer alone removes nobody');
}

// ── Lifetime ─────────────────────────────────────────────────────────────────
{
  const { first: host, others: [b] } = await channelWith(2);
  await host.req('say', { text: 'before the reload' });
  b.ws.close();
  await b.closed;
  advance(DEFAULTS.graceMs - 1000);
  const back = await guest({ token: b.token });
  expect(back.welcome.room?.members.some((m) => m.id === b.id), 'reconnecting within the grace period keeps the place');
  expect(back.welcome.room.history.some((m) => m.text === 'before the reload'), 'with the recent messages');
  back.ws.close();
  await back.closed;
  advance(DEFAULTS.graceMs);
  const seen = await host.next((m) => m.t === 'room' && !m.room.members.some((x) => x.id === b.id));
  expect(!!seen, 'gone for the grace period, a member leaves the channel');
  host.ws.close();
  ok('a reload keeps the place, and a long absence ends it');
}

// ── Address limits and bans ──────────────────────────────────────────────────
{
  expect(await upgradeStatus('/chat', { Origin: 'https://evil.example', 'x-forwarded-for': freshIp() }) === 403, 'a page from another site is refused');
  expect(await upgradeStatus('/chat', { Origin: 'https://c64ready.com', 'x-forwarded-for': freshIp() }) === 101, 'the listed site is accepted');
  expect(await upgradeStatus('/chat', { Origin: 'http://localhost:5174', 'x-forwarded-for': freshIp() }) === 403, 'a page on this computer is refused, unless the server allows it');
  const local = createChatServer({ origins: ['https://c64ready.com'], allowLoopback: true, trustProxy: 1, manualClock: true });
  const localServer = http.createServer((req, res) => res.writeHead(404).end());
  localServer.on('upgrade', (req, sock, head) => { if (!local.handleUpgrade(req, sock, head)) sock.destroy(); });
  await new Promise((r) => localServer.listen(0, '127.0.0.1', r));
  const localStatus = (origin) => new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port: localServer.address().port, path: '/chat', headers: {
      Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': crypto.randomBytes(16).toString('base64'), Origin: origin, 'x-forwarded-for': freshIp(),
    } });
    req.on('upgrade', (res, sock) => { sock.destroy(); resolve(101); });
    req.on('response', (res) => { res.resume(); resolve(res.statusCode); });
    req.end();
  });
  expect(await localStatus('http://localhost:5174') === 101, 'with allowLoopback (the dev server), a page on this computer is accepted');
  expect(await localStatus('http://[::1]:5173') === 101, 'so is one on the IPv6 loopback address');
  local.close(); localServer.close();
  for (const o of ['https://127.attacker.example', 'http://localhost.attacker.example', 'https://evil.localhost']) {
    expect(await upgradeStatus('/chat', { Origin: o, 'x-forwarded-for': freshIp() }) === 403, `a domain that only looks local is refused (${o})`);
  }
  const ip = freshIp();
  let refused = false;
  for (let i = 0; i < 12; i++) if (await upgradeStatus('/chat', { 'x-forwarded-for': ip }) === 429) refused = true;
  expect(refused, 'more than ten connections at once from one address are refused');
  ok('origins and per-address admission are checked before the handshake');
}

// ── Admin console ────────────────────────────────────────────────────────────
let cookie = '';
const adminAuth = authenticator('p256');
let adminCredId = null;
{
  const none = await get('/admin');
  expect(none.status === 302 && none.headers.location === '/admin/login', 'signed out, the console sends you to its passkey sign-in');
  // The console's passkey, set up with the setup key from the console's own page.
  const own = `http://127.0.0.1:${PORT}`;
  const post = (url, body) => fetch(own + url, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: own }, body: JSON.stringify(body) });
  const o = await (await post('/admin/auth/options', { mode: 'setup', key: SETUP_KEY })).json();
  const made = adminAuth.create(o.publicKey, { origin: own });
  adminCredId = made.id;
  const v = await post('/admin/auth/verify', { challengeId: o.challengeId, credential: made.cred });
  const set = v.headers.get('set-cookie') || '';
  expect(v.status === 200 && /HttpOnly/.test(set) && /SameSite=Strict/.test(set) && /Path=\/admin/.test(set), 'the console cookie is HttpOnly, SameSite=Strict and scoped to /admin');
  cookie = set.split(';')[0];
  const good = await get('/admin', { cookie });
  expect(good.status === 200 && good.body.includes('admin'), 'signed in, the console opens');
  expect(/default-src 'none'/.test(good.headers['content-security-policy'] || ''), 'the console is served with a strict content security policy');
  const logs = await get('/admin/logs', { cookie });
  const name = /chat-\d{4}-\d{2}-\d{2}\.jsonl/.exec(logs.body)?.[0];
  expect(logs.status === 200 && name, 'the console lists the log files');
  expect((await get(`/admin/logs/${name}`)).status === 302, 'a log file needs a signed-in console');
  await chatLog.flush();
  const file = await get(`/admin/logs/${name}`, { cookie });
  expect(file.status === 200 && file.body === fs.readFileSync(path.join(logDir, name), 'utf8') && /attachment/.test(file.headers['content-disposition'] || ''), 'and downloads it whole, as an attachment');
  expect((await get('/admin/logs/..%2F..%2Fetc%2Fpasswd', { cookie })).status === 404, 'nothing but the log files can be downloaded');
  ok('the console needs its passkey, sets a narrow cookie and hands out the logs');
}
{
  const host = `127.0.0.1:${PORT}`;
  const shared = freshIp();
  const target = await guest({ ip: shared });
  const neighbour = await guest({ ip: shared });
  const admin = client({ path: '/admin/live', headers: { origin: `http://${host}`, cookie } });
  await admin.opened;
  const snap = await admin.next((m) => m.t === 'snapshot');
  const addr = snap.rooms.find((r) => r.code === 'CHAT').members.find((m) => m.id === target.id).addr;
  admin.send({ t: 'mute', room: 'CHAT', member: target.id, on: true, id: 1 });
  await target.next((m) => m.t === 'room' && m.room.members.find((x) => x.id === target.id)?.muted);
  expect((await target.req('say', { text: 'hello?' })).code === 'MUTED', 'the admin mutes the member');
  expect((await neighbour.req('say', { text: 'still talking' })).t === 'ok', 'but not another account at the same address');
  const targetWatch = await watch('acct:' + target.as);
  const neighbourWatch = await watch('acct:' + neighbour.as, { ip: shared });
  admin.send({ t: 'kick', room: 'CHAT', member: target.id, id: 2 });
  await target.next((m) => m.t === 'kicked');
  expect(await targetWatch.closed === 4003, 'an admin removal stops watches by that account immediately');
  expect((await target.req('join')).code === 'BANNED', 'a member the admin removes stays out');
  const third = await guest({ ip: shared });
  expect(third.welcome.room?.code === 'CHAT', 'while another account from the same address still gets in');
  for (const c of [target, neighbour, third]) c.ws.close();
  await Promise.all([target.closed, neighbour.closed, third.closed]);
  advance(DEFAULTS.graceMs + DEFAULTS.unusedSessionMs);
  expect(neighbourWatch.closeCode === null, 'an account-only removal leaves other watches at the address alone');
  admin.send({ t: 'ban', addr, hours: 1, reason: 'from a report', id: 3 });
  expect(await neighbourWatch.closed === 4003, 'an address ban immediately ends a watch outside the channel');
  expect((await admin.next((m) => (m.t === 'ok' || m.t === 'err') && m.id === 3)).t === 'ok', 'a ban from a report works after its member has gone');
  expect(await upgradeStatus('/chat', { 'x-forwarded-for': shared }) === 403, 'and keeps the address out');
  advance(3600_000);
  admin.ws.close();
  ok('the admin mutes and removes an account, not its address; a ban still finds an address that has gone');
}
{
  const host = `127.0.0.1:${PORT}`;
  expect(await upgradeStatus('/admin/live', { Origin: `http://${host}` }) === 401, 'the live socket needs the console cookie');
  expect(await upgradeStatus('/admin/live', { Origin: 'https://evil.example', Cookie: cookie }) === 403, 'and a page from the console itself');
  const { first: owner, others: [b] } = await channelWith(2);
  const code = 'CHAT';
  await owner.req('say', { text: 'secret plans' });
  const admin = client({ path: '/admin/live', headers: { origin: `http://${host}`, cookie } });
  await admin.opened;
  const snap = await admin.next((m) => m.t === 'snapshot');
  const room = snap.rooms.find((r) => r.code === code);
  expect(room, 'the admin sees the channel');
  expect(room?.history.some((m) => m.text === 'secret plans'), 'with their recent messages');
  expect(room?.members.every((m) => /^[0-9a-f]{12}$/.test(m.addr)), 'and an address hash per member, never the address');
  await b.req('say', { text: 'live line' });
  const live = await admin.next((m) => m.t === 'msg' && m.m.text === 'live line');
  admin.send({ t: 'delete', room: code, n: live.m.n, id: 1 });
  expect((await owner.next((m) => m.t === 'del')).n === live.m.n, 'a message the admin deletes disappears for everyone');
  admin.send({ t: 'mute', room: code, member: owner.id, on: true, id: 5 });
  await owner.next((m) => m.t === 'room' && m.room.members.find((x) => x.id === owner.id)?.muted);
  expect((await owner.req('say', { text: 'muted?' })).code === 'MUTED', 'a member the admin mutes cannot speak');
  await owner.req('leave');
  await owner.req('join');
  expect((await owner.req('say', { text: 'back again' })).code === 'MUTED', 'leaving and coming back keeps the mute');
  admin.send({ t: 'mute', room: code, member: owner.id, on: false, id: 6 });
  await owner.next((m) => m.t === 'room' && !m.room.members.find((x) => x.id === owner.id)?.muted);
  expect((await owner.req('say', { text: 'thanks' })).t === 'ok', 'unmuting lifts it');
  admin.send({ t: 'say', room: code, text: 'Be nice.', id: 2 });
  const said = await owner.next((m) => m.t === 'msg' && m.m.sysop);
  expect(said.m.from.nick === 'SYSOP', 'the admin speaks as SYSOP');
  await owner.req('report', { member: b.id });
  const rep = await admin.next((m) => m.t === 'report');
  expect(rep.report.target?.id === b.id && rep.report.messages.length > 0, 'a report reaches the admin with the recent messages');
  expect(notified.length === 1 && !notified[0].includes('live line'), 'the notification says a report came in, without its messages');
  const bAddr = room.members.find((m) => m.id === b.id).addr;
  admin.send({ t: 'ban', addr: bAddr, hours: 24, id: 7 });
  expect((await admin.next((m) => m.t === 'err' && m.id === 7)).code === 'REASON', 'a ban needs a reason');
  admin.send({ t: 'ban', addr: bAddr, hours: 24, reason: 'spam', id: 3 });
  expect((await b.next((m) => m.t === 'banned')).t === 'banned', 'a banned member is told');
  expect(await b.closed === 4003, 'and disconnected');
  expect(await upgradeStatus('/chat', { 'x-forwarded-for': b.ip }) === 403, 'their address cannot connect while the ban lasts');
  advance(24 * 3600_000);
  expect(await upgradeStatus('/chat', { 'x-forwarded-for': b.ip }) === 101, 'a ban expires');
  owner.ws.close(); admin.ws.close();
  ok('the admin follows the channel live, deletes, mutes, speaks, reads reports and bans');
}

{
  // An open live socket lasts only as long as the sign-in that opened it.
  const host = `127.0.0.1:${PORT}`;
  const own = `http://${host}`;
  const post = (url, body, extra = {}) => fetch(own + url, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: own, ...extra }, body: JSON.stringify(body) });
  const signIn = async () => {
    const o = await (await post('/admin/auth/options', { mode: 'login' })).json();
    const v = await post('/admin/auth/verify', { challengeId: o.challengeId, credential: adminAuth.get(adminCredId, o.publicKey, { origin: own }) });
    return (v.headers.get('set-cookie') || '').split(';')[0];
  };
  const first = await signIn();
  const live = client({ path: '/admin/live', headers: { origin: own, cookie: first } });
  await live.opened;
  await post('/admin/auth/logout', {}, { Cookie: first });
  expect(await live.closed === 4001, 'signing out closes the console\'s open live socket at once');
  const second = await signIn();
  const later = client({ path: '/admin/live', headers: { origin: own, cookie: second } });
  await later.opened;
  advance(13 * 3600_000);
  expect(await later.closed === 4001, 'and so does the sign-in running out, after 12 hours');
  ok('a console socket lasts only as long as its sign-in');
}

chat.close();
server.close();
await chatLog.close();
fs.rmSync(logDir, { recursive: true, force: true });
await sleep(50);
if (failing) { console.log(`\n${failing} of ${testNo} failed`); process.exit(1); }
console.log(`\nall ${testNo} passed`);
