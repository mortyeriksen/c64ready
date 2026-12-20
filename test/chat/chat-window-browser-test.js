// The chat (src/chat/), the CHAT tab of the Achievements window (src/online/), in a
// real browser: the app on its own Vite dev server, which hosts the chat
// server at /chat and the accounts at /api, driven by headless Chromium.
// After sign-in a dot signals a new message without joining. Chatting needs an account
// (signing up through the ACCOUNT tab, with Chromium's virtual authenticator
// as the passkey device). Everyone is in one channel; '@' lists the games with
// achievements, and a mention opens that game under GAMES; on a desktop the window drags, resizes
// and remembers its place; a phone gets it full screen; messages travel both
// ways as plain text; the ACHIEVEMENTS button counts unread messages, whether the
// window is closed or on another tab; a member can be hidden; and signing out
// leaves the chat.
//
// Needs Playwright's Chromium (npx playwright install chromium). Without it the
// file reports a SKIP. Only the live picture and sound checks need local ROMs.

import net from 'node:net';
import http from 'node:http';
import { createChatServer } from '../../server/chat.mjs';
import { fileURLToPath } from 'node:url';
import { readAsset } from '../external-assets.js';
import { PROTOCOL } from '../../server/protocol.mjs';

let chromium;
try { ({ chromium } = await import('playwright')); } catch { /* reported below */ }
let browser = null;
if (chromium) { try { browser = await chromium.launch(); } catch { browser = null; } }
if (!browser) {
  console.log('# SKIP Playwright Chromium is not installed (npx playwright install chromium)');
  process.exit(0);
}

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

const root = fileURLToPath(new URL('../../', import.meta.url));
const freePort = await new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
process.env.VITE_BUILD_DOCS = '0';
process.env.VITE_ACCOUNTS_IN_MEMORY = '1';
const { createServer } = await import('vite');
const vite = await createServer({ root, configFile: `${root}vite.config.js`, logLevel: 'silent', server: { port: freePort, strictPort: true, host: '127.0.0.1' } });
await vite.listen();
// localhost, not 127.0.0.1: a passkey's relying party is a host name.
const BASE = `http://localhost:${freePort}`;

async function newPage(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1460, height: 1000 }, ...opts });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  page.chatSockets = [];
  const watching = Promise.withResolvers();
  page.watching = watching.promise;
  page.on('websocket', (ws) => {
    if (!ws.url().endsWith('/chat')) return;
    page.chatSockets.push(ws.url());
    ws.on('framereceived', ({ payload }) => {
      if (JSON.parse(payload).t === 'watching') watching.resolve();
    });
  });
  // An explicit server selects the account flow even on a local Vite page.
  await page.addInitScript((port) => {
    try {
      localStorage.setItem('c64emu.splashSeen', '1'); localStorage.setItem('c64emu.themePickerShown', '1'); localStorage.setItem('c64emu.achievementsPromoShown', '1');
      localStorage.setItem('c64emu.chat.server', `ws://localhost:${port}/chat`);
      // This test drags and resizes the window: floating, not the desktop's docked default.
      if (!localStorage.getItem('c64emu.online.dock')) localStorage.setItem('c64emu.online.dock', JSON.stringify({ on: false, w: 400 }));
    } catch { /* storage blocked */ }
  }, freePort);
  return page;
}
async function openApp(page, url = BASE) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('btn-online'), null, { timeout: 30_000 });
  await page.evaluate(() => document.querySelector('.splash-overlay, #splash')?.remove());
}
const win = (page) => page.locator('#online-window');
// Signed out, the CHAT tab asks to sign in; its button leads to ACCOUNT, where
// a new account is made, and the chat opens on the lobby.
async function signUpInChat(page, name, beforeJoining) {
  await page.locator('.chat-view-signin').waitFor({ state: 'visible' });
  await page.click('.chat-view-signin button');
  await page.locator('#achievements-account').waitFor({ state: 'visible' });
  await page.fill('#achievements-new-name', name);
  await page.click('#achievements-account button[type=submit]');
  await page.locator('#achievements-account .achievements-signed-in').waitFor({ timeout: 10_000 });
  // A new account shows its recovery code once, until it is saved.
  await page.locator('#achievements-account button', { hasText: 'I HAVE SAVED IT' }).click();
  if (beforeJoining) await beforeJoining();
  await page.click('#online-tab-chat');
  await page.locator('.chat-view-channel').waitFor({ state: 'visible' });
  await page.waitForFunction(() => /online/.test(document.querySelector('.chat-status')?.textContent || ''), null, { timeout: 10_000 });
}
async function openChat(page) {
  await page.click('#btn-online');
  await win(page).waitFor({ state: 'visible', timeout: 15_000 });
  await page.click('#online-tab-chat');
}

const desktop = await newPage();
const phone = await newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const roms = {};
for (const [slot, name] of Object.entries({ kernal: 'kernal', basic: 'basic', charRom: 'chargen' })) {
  const bytes = readAsset(name);
  if (bytes) roms['c64emu.rom.' + slot] = bytes.toString('base64');
}
for (const page of [desktop, phone]) await page.addInitScript(cache => {
  for (const [key, value] of Object.entries(cache)) localStorage.setItem(key, value);
}, roms);
try {
  // ── Nothing until asked ────────────────────────────────────────────────────
  await openApp(desktop);
  await desktop.waitForTimeout(500);
  expect(desktop.chatSockets.length === 0, 'the app does not contact the chat server before the chat is opened');
  expect(await desktop.locator('.chat-bar').count() === 0, 'the chat is not built before it is opened');
  ok('the chat stays out of the app until someone opens it');

  // ── Signing in, and a message that mentions a game ─────────────────────────
  await desktop.click('#btn-online');
  await win(desktop).waitFor({ state: 'visible' });
  await desktop.waitForTimeout(300);
  expect(desktop.chatSockets.length === 0, 'opening the window on another tab does not contact the chat server');
  await desktop.click('#online-tab-chat');
  await desktop.locator('.chat-view-signin').waitFor({ state: 'visible' });
  expect(await desktop.locator('.chat-view-signin').isVisible(), 'signed out, the chat asks to sign in');
  expect(await desktop.locator('.chat-share').isHidden(), 'signed-out visitors have no share control');
  await desktop.waitForTimeout(300);
  expect(desktop.chatSockets.length === 0, 'and does not connect');
  await signUpInChat(desktop, 'Hostess');
  expect(desktop.chatSockets.length === 2, 'a watch connection gives way to one chat connection');
  expect(await desktop.locator('.chat-status').innerText() === '1 online', 'and shows who is online');
  const input = desktop.locator('.chat-compose .chat-input');
  await input.click();
  await input.pressSequentially('Anyone playing @comm');
  const list = desktop.locator('.chat-mentions');
  await list.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  const offered = await list.locator('.chat-mention-pick').allInnerTexts();
  expect(offered.some((t) => /^Commando\b/.test(t)) && offered.some((t) => /Commando Arcade/.test(t)), `typing @ and a title's start lists the matching games (got ${JSON.stringify(offered)})`);
  await desktop.keyboard.press('Enter');
  expect(await input.inputValue() === 'Anyone playing @Commando ' && await list.isHidden(), 'Enter puts the game in the message, and the list closes');
  await input.pressSequentially('today?');
  await desktop.keyboard.press('Enter');
  const mine = desktop.locator('.chat-msg', { hasText: 'Anyone playing' });
  await mine.waitFor({ timeout: 5000 });
  const mention = mine.locator('.chat-mention');
  expect(await mention.count() === 1 && await mention.innerText() === 'Commando', 'the message shows the game as a link');
  expect(await desktop.locator('.chat-attach').count() === 0, 'there is no SHARE button any more');
  await input.pressSequentially('@zzzz');
  expect(await list.isHidden(), 'a name no game has lists nothing');
  await input.fill('');
  ok('signed in, everyone is in one channel, and @ mentions a game');

  // ── Desktop window: drag, resize, remember ─────────────────────────────────
  const before = await win(desktop).boundingBox();
  const headBox = await desktop.locator('#online-window .float-head').boundingBox();
  await desktop.mouse.move(headBox.x + 40, headBox.y + headBox.height / 2);
  await desktop.mouse.down();
  await desktop.mouse.move(headBox.x - 160, headBox.y + headBox.height / 2 + 60, { steps: 5 });
  await desktop.mouse.up();
  const moved = await win(desktop).boundingBox();
  expect(Math.abs(moved.x - (before.x - 200)) <= 2 && Math.abs(moved.y - (before.y + 60)) <= 2, 'dragging the title bar moves the window');
  const se = await desktop.locator('#online-window > .float-resize-se').boundingBox();
  await desktop.mouse.move(se.x + 5, se.y + 5);
  await desktop.mouse.down();
  await desktop.mouse.move(se.x + 85, se.y + 45, { steps: 5 });
  await desktop.mouse.up();
  const sized = await win(desktop).boundingBox();
  expect(Math.abs(sized.width - (moved.width + 80)) <= 2 && Math.abs(sized.height - (moved.height + 40)) <= 2, 'dragging the corner resizes the window');
  const saved = await desktop.evaluate(() => JSON.parse(localStorage.getItem('c64emu.online.rect')));
  expect(saved && Math.abs(saved.w - sized.width) <= 2 && Math.abs(saved.x - sized.x) <= 2, 'the place and size are remembered');
  expect(!(await win(desktop).evaluate((el) => el.classList.contains('is-full'))), 'a desktop window is not full screen');
  ok('on a desktop the window floats, drags, resizes and remembers');

  // ── A phone joins the same channel ─────────────────────────────────────────
  await openApp(phone);
  await openChat(phone);
  const box = await win(phone).boundingBox();
  expect(await win(phone).evaluate((el) => el.classList.contains('is-full')), 'on a phone the window is full screen');
  expect(box.x <= 0.5 && box.width >= 389 && box.height >= 600, `it covers the screen (${Math.round(box.width)}×${Math.round(box.height)})`);
  await signUpInChat(phone, 'Pocket', async () => {
    const tab = phone.locator('#online-tab-chat');
    const mark = tab.locator('.online-tab-badge');
    expect(await mark.isHidden(), 'earlier messages do not light the dot on sign-in');
    await Promise.race([phone.watching, new Promise((_, reject) =>
      setTimeout(() => reject(new Error('the server did not acknowledge the chat watch')), 5000))]);
    await desktop.fill('.chat-compose .chat-input', 'Ready to play?');
    await desktop.press('.chat-compose .chat-input', 'Enter');
    await mark.waitFor({ timeout: 5000 });
    expect(await mark.innerText() === '', 'the pre-join indicator has no invented count');
    expect(await tab.getAttribute('aria-label') === 'Chat, new messages', 'the dot has an accessible name');
    expect(await tab.evaluate(el => {
      const a = el.querySelector('.online-tab-label').getBoundingClientRect();
      const b = el.querySelector('.online-tab-badge').getBoundingClientRect();
      return b.left > a.right && Math.abs(a.y + a.height / 2 - b.y - b.height / 2) <= .5;
    }), 'the dot is aligned with the CHAT capitals');
    expect(await desktop.locator('.chat-status').innerText() === '1 online', 'the dot does not add an online member');
  });
  expect(await phone.locator('.online-tab-badge').isHidden(), 'opening CHAT clears the dot');
  const theirs = phone.locator('.chat-msg', { hasText: 'Anyone playing' });
  await theirs.waitFor({ timeout: 5000 });
  expect(await theirs.evaluate((el) => el.scrollWidth <= el.clientWidth), 'the message and its mention fit on a phone');
  await theirs.locator('.chat-mention').click();
  const page = phone.locator('#online-window .ach-game-title:visible', { hasText: 'Commando' });
  await page.first().waitFor({ timeout: 10_000 }).catch(() => {});
  expect(await phone.locator('#online-tab-games').getAttribute('aria-selected') === 'true' && await page.count() === 1, 'a mention opens the game\'s page under GAMES');
  await phone.locator('.achievements-back').click();
  await phone.locator('#online-tab-chat').click();
  await desktop.waitForFunction(() => document.querySelector('.chat-status')?.textContent === '2 online', null, { timeout: 5000 }).catch(() => {});
  expect(await desktop.locator('.chat-status').innerText() === '2 online', 'the desktop sees the phone come online');
  ok('on a phone the chat fills the screen, in the same channel');

  // ── Messages both ways ─────────────────────────────────────────────────────
  await desktop.fill('.chat-compose .chat-input', 'Anyone past level 2?');
  await desktop.press('.chat-compose .chat-input', 'Enter');
  await phone.locator('.chat-msg', { hasText: 'Anyone past level 2?' }).waitFor({ timeout: 5000 });
  await phone.fill('.chat-compose .chat-input', '<b>not bold</b>');
  await phone.click('.chat-compose button[type=submit]');
  const got = desktop.locator('.chat-msg', { hasText: '<b>not bold</b>' });
  await got.waitFor({ timeout: 5000 });
  expect(await got.locator('b').count() === 0, 'a message is shown as text, never as markup');
  expect(/Pocket/.test(await got.locator('.chat-nick').innerText()), 'with its author');
  await desktop.click('.chat-emoji-btn');
  expect(await desktop.locator('.chat-emoji').isVisible(), 'the emoji button opens the picker');
  await desktop.keyboard.press('Escape');
  expect(await desktop.locator('.chat-emoji').isHidden() && await win(desktop).isVisible(), 'Esc closes the picker, not the chat');
  await desktop.fill('.chat-compose .chat-input', 'nice ');
  await desktop.click('.chat-emoji-btn');
  await desktop.click('.chat-emoji-pick[aria-label="joystick"]');
  expect(await desktop.locator('.chat-emoji').isHidden(), 'picking an emoji closes the picker');
  expect(await desktop.locator('.chat-compose .chat-input').inputValue() === 'nice 🕹️', 'the emoji goes in at the cursor');
  await desktop.press('.chat-compose .chat-input', 'Enter');
  await phone.locator('.chat-msg', { hasText: 'nice 🕹️' }).waitFor({ timeout: 5000 });
  // The author is named as in the activity: their tile, and a link to their profile.
  const chip = got.locator('.ach-player-chip');
  expect(await chip.locator('.ach-tile').count() === 1 && /Pocket/.test(await chip.locator('.ach-player').innerText()), 'the author shows with their tile, as in the activity');
  await chip.locator('.ach-player').click();
  await desktop.locator('#achievements-detail h3', { hasText: 'Pocket' }).waitFor({ timeout: 10_000 }).catch(() => {});
  expect(await desktop.locator('#achievements-detail h3', { hasText: 'Pocket' }).isVisible().catch(() => false), 'and clicking the name opens their profile');
  await desktop.locator('.achievements-back').click();
  ok('messages travel both ways and stay plain text');

  // ── Unread count while closed ──────────────────────────────────────────────
  await desktop.click('#btn-online-close');
  expect(!(await win(desktop).isVisible()), 'closing hides the window');
  await phone.fill('.chat-compose .chat-input', 'hi all');
  await phone.press('.chat-compose .chat-input', 'Enter');
  const badge = (n) => desktop.waitForFunction((want) => { const b = document.querySelector('#btn-online .chat-badge'); return b && !b.hidden && b.textContent === want; }, n, { timeout: 5000 }).catch(() => {});
  await badge('1');
  expect(await desktop.locator('#btn-online .chat-badge').innerText().catch(() => '') === '1', 'the ACHIEVEMENTS button counts a message that arrived while closed');
  expect(/1 unread chat message$/.test(await desktop.locator('#btn-online').getAttribute('aria-label')), 'and says so to a screen reader');
  await desktop.click('#btn-online');
  expect(await desktop.locator('.chat-view-channel').isVisible(), 'reopening goes straight back to the chat');
  expect(await desktop.locator('#btn-online .chat-badge').isHidden(), 'and clears the count');
  expect(await desktop.locator('.chat-msg', { hasText: 'hi all' }).count() === 1, 'with the message that arrived');
  ok('closing keeps you in the chat and the button counts unread messages');

  // ── Unread count while on another tab ──────────────────────────────────────
  await desktop.click('#online-tab-games');
  await phone.fill('.chat-compose .chat-input', 'still there?');
  await phone.press('.chat-compose .chat-input', 'Enter');
  await badge('1');
  expect(await desktop.locator('#btn-online .chat-badge').innerText().catch(() => '') === '1', 'a message counts as unread while another tab shows');
  expect(await desktop.locator('#online-tab-chat .online-tab-badge').innerText() === '1', 'CHAT shows the unread count inline');
  expect(await desktop.locator('#online-tab-chat').getAttribute('aria-label') === 'Chat, 1 unread message', 'the count has a singular accessible name');
  await desktop.click('#online-tab-chat');
  expect(await desktop.locator('#btn-online .chat-badge').isHidden() && await desktop.locator('.chat-msg', { hasText: 'still there?' }).isVisible(), 'the CHAT tab shows it and clears the count');
  ok('another tab counts unread messages too');

  // ── Hiding a member ────────────────────────────────────────────────────────
  await desktop.click('.chat-room-bar button:has-text("PEOPLE")');
  const pocket = desktop.locator('.chat-person', { hasText: 'Pocket' });
  expect(await pocket.locator('button', { hasText: 'vote to remove' }).count() === 1 && await pocket.locator('button', { hasText: 'report' }).count() === 1, 'a member can be voted out or reported, and no one is host');
  const placed = await pocket.evaluate((row) => {
    const [n, a] = [row.querySelector('.chat-nick'), row.querySelector('.chat-person-actions')].map((x) => x.getBoundingClientRect());
    return { same: Math.abs(n.top - a.top) < 6, right: Math.abs(row.getBoundingClientRect().right - a.right) < 2 };
  });
  expect(placed.same && placed.right, `a member's links sit after the name, at the right (${JSON.stringify(placed)})`);
  const voteBtn = pocket.locator('button', { hasText: 'vote to remove' });
  await voteBtn.click();
  expect(await desktop.locator('#confirm-modal').isVisible() && await desktop.locator('#confirm-modal-title').innerText() === 'Vote to remove', 'voting asks first');
  await desktop.click('#btn-confirm-cancel');
  expect(await desktop.locator('.chat-notice', { hasText: 'remove Pocket' }).count() === 0, 'and cancelling casts no vote');
  await voteBtn.click();
  await desktop.click('#btn-confirm-ok');
  await desktop.locator('.chat-notice', { hasText: 'remove Pocket' }).waitFor({ timeout: 5000 }).catch(() => {});
  expect(/You voted to remove Pocket: \d+ of the \d+ votes needed|does not count: you are on the same network/.test(await desktop.locator('.chat-notice', { hasText: 'remove Pocket' }).innerText().catch(() => '')), 'a vote says whether it counted');
  await pocket.locator('button', { hasText: 'hide' }).click();
  expect(await desktop.locator('.chat-notice', { hasText: 'A message from Pocket is hidden.' }).count() > 0, 'hiding a member hides their messages here');
  await desktop.locator('.chat-person', { hasText: 'Pocket' }).locator('button', { hasText: 'show' }).click();
  expect(await desktop.locator('.chat-msg', { hasText: 'still there?' }).count() === 1, 'and showing them brings the messages back');
  ok('a member can be hidden, voted out or reported');

  const privateIce = await desktop.evaluate(async () => {
    const { gamePeer } = await import('/src/chat/game-peer.js');
    const capture = document.createElement('canvas').captureStream();
    const result = { sent: false };
    const pc = gamePeer({
      capture, relayOnly: true,
      turn: { urls: ['turn:127.0.0.1:1?transport=udp'], username: 'test', credential: 'test' },
      signal() { result.sent = true; },
      onFailure(reason) { result.reason = reason; },
    });
    try { await pc.offer(); }
    finally { pc.close(); capture.getTracks().forEach(t => t.stop()); }
    return result;
  });
  expect(!privateIce.sent && privateIce.reason === 'privacy', 'without relay candidates a private browser sends no description');
  ok('relay-only ICE cannot fall back to a local connection');

  if (Object.keys(roms).length === 3) {
    await desktop.locator('.chat-room-bar .btn').first().click();
    await desktop.locator('#btn-power').evaluate(el => el.click());
    await desktop.waitForSelector('body.powered-on', { timeout: 8000 });
    const invite = async () => {
      await desktop.click('.chat-share', { timeout: 4000 });
      await desktop.getByRole('button', { name: 'Send invite' }).click({ timeout: 4000 });
      await phone.getByRole('button', { name: 'Watch live' }).waitFor({ timeout: 4000 });
    };
    await invite();
    expect(!await phone.locator('.share-picture video').count(), 'the viewer sees no stream before accepting');
    expect((await phone.locator('.game-share').innerText()).includes('even if RELAY'), 'the viewer sees the IP warning before acceptance');
    await phone.getByRole('button', { name: 'Decline invitation' }).click();
    await desktop.click('.chat-share');
    expect((await desktop.locator('.share-dialog').innerText()).includes('even if RELAY'), 'the host sees the IP warning before inviting');
    await desktop.locator('.share-privacy input').check();
    await desktop.getByRole('button', { name: 'Send invite' }).click();
    const protect = phone.locator('.game-share .share-privacy input');
    await protect.waitFor();
    expect(await protect.isChecked() && await protect.isDisabled(), 'a viewer cannot disable the host’s relay requirement');
    await phone.getByRole('button', { name: 'Watch live' }).click();
    for (const p of [desktop, phone]) await p.locator('.game-share', { hasText: 'Relay-only sharing is unavailable' }).waitFor({ timeout: 5000 });
    await invite();
    await protect.check();
    await phone.getByRole('button', { name: 'Watch live' }).click();
    for (const p of [desktop, phone]) await p.locator('.game-share', { hasText: 'Relay-only sharing is unavailable' }).waitFor({ timeout: 5000 });
    ok('either player can require a relay and a missing provider prevents sharing');
    await invite();
    // Simulate a phone that receives tracks without notifying the app of
    // the state change and requires a gesture for inline playback.
    await phone.evaluate(() => {
      const Peer = window.RTCPeerConnection;
      window.RTCPeerConnection = class extends Peer {
        constructor(...args) {
          super(...args);
          window.RTCPeerConnection = Peer;
          this.addEventListener('connectionstatechange', e => e.stopImmediatePropagation());
          this.addEventListener('iceconnectionstatechange', e => e.stopImmediatePropagation());
        }
      };
      const play = HTMLVideoElement.prototype.play;
      HTMLVideoElement.prototype.play = function () {
        if (!this.closest('.share-picture')) return play.call(this);
        HTMLVideoElement.prototype.play = play;
        return Promise.reject(new DOMException('Tap to play', 'NotAllowedError'));
      };
    });
    await phone.getByRole('button', { name: 'Watch live' }).click();
    const tap = phone.getByRole('button', { name: 'Play stream' });
    await tap.waitFor({ timeout: 10_000 });
    expect(await phone.locator('.share-status').innerText() !== 'LIVE', 'the viewer waits for video when autoplay is blocked');
    await tap.tap();
    await phone.locator('.share-status', { hasText: 'LIVE' }).waitFor({ timeout: 10_000 });
    await phone.locator('.share-route', { hasText: 'DIRECT' }).waitFor({ timeout: 5000 });
    expect(await tap.isHidden(), 'a tap starts the video without a peer connection event');
    await phone.waitForFunction(() => document.querySelector('.share-picture video')?.videoWidth > 0, null, { timeout: 20_000 });
    const media = await phone.locator('.share-picture video').evaluate(v => ({
      picture: [v.videoWidth, v.videoHeight], muted: v.muted, tracks: v.srcObject.getAudioTracks().length,
    }));
    expect(media.picture.join('x') === '384x272', 'the viewer receives the native C64 picture with borders');
    expect(media.muted && media.tracks === 1, 'SID arrives on a separate muted track');
    await phone.getByRole('button', { name: 'Unmute stream' }).click();
    const desktopSize = desktop.viewportSize();
    await desktop.setViewportSize({ width: 320, height: 844 });
    await desktop.waitForSelector('#online-window.is-full');
    const hostBar = desktop.locator('.game-share .share-row').filter({ hasText: 'SID on' });
    await hostBar.waitFor();
    expect(await hostBar.evaluate(row => {
      const note = row.querySelector('.share-note').getBoundingClientRect();
      const buttons = [...row.querySelectorAll('.btn')].map(b => b.getBoundingClientRect());
      return row.scrollWidth <= row.clientWidth && buttons.length === 2 &&
        buttons.every(b => b.top >= note.bottom && b.top === buttons[0].top);
    }), 'the narrow host keeps SID status above both sharing buttons');
    await desktop.setViewportSize(desktopSize);
    await phone.setViewportSize({ width: 970, height: 844 });
    await phone.waitForSelector('#online-window.is-docked');
    for (const width of [680, 320, 390]) {
      await phone.setViewportSize({ width, height: 844 });
      await phone.waitForSelector('#online-window.is-full');
      const layout = await phone.evaluate(() => {
        const win = document.querySelector('#online-window'), r = win.getBoundingClientRect();
        const v = win.querySelector('video');
        return {
          fits: Math.abs(r.left) < 1 && Math.abs(r.top) < 1 && Math.abs(r.width - innerWidth) < 1 && Math.abs(r.height - innerHeight) < 1,
          controls: [...win.querySelectorAll('.share-controls .btn:not([hidden])')].every(b => {
            const p = b.getBoundingClientRect();
            return p.left >= 0 && p.right <= innerWidth && p.bottom <= innerHeight;
          }),
          sound: !v.muted && v.srcObject.getAudioTracks()[0].readyState === 'live',
        };
      });
      expect(layout.fits, 'watching uses the GAME tab full viewport layout at ' + width);
      expect(layout.controls, 'the sound and replay buttons fit at ' + width);
      expect(layout.sound, 'resizing preserves the audible stream at ' + width);
    }
    await desktop.locator('.online-dev-test', { hasText: 'TEST TOAST' }).click();
    await desktop.waitForSelector('.ach-toast-unlock');
    // The host is showing BASIC. A gold trophy in the top border must be
    // present in received pixels, including the viewer's recorded replay.
    const trophyVisible = selector => {
      const canvas = document.createElement('canvas');
      canvas.width = 384; canvas.height = 36;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(document.querySelector(selector), 0, 0);
      const data = ctx.getImageData(0, 0, 384, 36).data;
      let gold = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] > 180 && data[i + 1] > 140 && data[i] - data[i + 2] > 60) gold++;
      }
      return gold > 100;
    };
    await phone.waitForFunction(trophyVisible, '.share-picture video', { timeout: 5000 });
    expect(await phone.locator('.ach-toast').count() === 0, 'watching a trophy creates no local achievement');
    await desktop.locator('.online-dev-test', { hasText: 'TEST TOAST' }).click();
    await phone.waitForTimeout(450);
    await phone.getByRole('button', { name: 'Previous frame' }).click({ timeout: 6000 });
    await phone.waitForFunction(() => document.querySelector('.share-picture img')?.naturalWidth > 0, null, { timeout: 4000 });
    expect(await phone.locator('.share-status').innerText() === 'PAUSED', 'frame stepping freezes the viewer');
    expect(await phone.evaluate(trophyVisible, '.share-picture img'), 'the recorded frame preserves the host trophy');
    const enterFull = async page => {
      await page.locator('.game-share').getByRole('button', { name: 'Enter fullscreen' }).click({ timeout: 5000 });
      await page.locator('.share-fullscreen .fs-close-btn svg').waitFor({ timeout: 5000 });
      const fits = await page.evaluate(() => {
        const r = document.querySelector('.share-picture').getBoundingClientRect();
        return Math.abs(r.width - Math.min(innerWidth, innerHeight * 384 / 272)) < 1 &&
          Math.abs(r.height - Math.min(innerHeight, innerWidth * 272 / 384)) < 1 &&
          Math.abs(r.left + r.right - innerWidth) < 2 && Math.abs(r.top + r.bottom - innerHeight) < 2;
      });
      expect(fits, 'the shared display fits the viewport with the same proportions as the main C64');
    };
    // Touch browsers without native element fullscreen use the same layout.
    await phone.locator('.game-share').evaluate(el => { el.requestFullscreen = undefined; });
    await enterFull(phone);
    expect(await phone.locator('.share-picture img').isVisible(), 'fullscreen keeps the paused replay frame');
    await phone.locator('.share-fullscreen .fs-close-btn').click();
    expect(await phone.locator('.share-status').innerText() === 'PAUSED', 'the close button returns to the paused viewer');
    await phone.getByRole('button', { name: 'Go live' }).click();
    await phone.click('#online-tab-activity');
    expect(await phone.locator('.share-picture').isVisible(), 'watching continues on Activity');
    await phone.click('#online-tab-chat');
    await desktop.getByRole('button', { name: 'Stop sharing' }).click();
    await phone.locator('.share-picture').waitFor({ state: 'detached', timeout: 5000 });
    expect(await phone.locator('.chat-status').innerText() === '2 online', 'stopping the stream keeps both players in the chat');
    ok('accepted game sharing streams picture and sound privately while Chat stays open');

    await phone.locator('#btn-power').evaluate(el => el.click());
    await phone.waitForSelector('body.powered-on', { timeout: 8000 });
    await phone.click('.chat-share');
    await phone.locator('.share-audio input').uncheck();
    await phone.getByRole('button', { name: 'Send invite' }).click();
    await desktop.getByRole('button', { name: 'Watch live' }).click({ timeout: 5000 });
    await desktop.waitForFunction(() => document.querySelector('.share-picture video')?.videoWidth > 0, null, { timeout: 20_000 });
    expect(await desktop.locator('.share-picture video').evaluate(v => !v.srcObject.getAudioTracks().length), 'sharing without SID has no audio track');
    await desktop.getByRole('button', { name: 'Side by side' }).click();
    expect(await desktop.evaluate(() => document.querySelector('#screen').getBoundingClientRect().right <=
      document.querySelector('.share-picture').getBoundingClientRect().left), 'side by side leaves the local C64 visible');
    await enterFull(desktop);
    await desktop.waitForFunction(() => document.fullscreenElement === document.querySelector('.game-share'), null, { timeout: 5000 });
    await desktop.evaluate(() => document.exitFullscreen());
    await desktop.locator('.share-fullscreen').waitFor({ state: 'detached', timeout: 5000 });
    expect(await desktop.locator('#online-window').evaluate(el => el.classList.contains('is-side-by-side')), 'browser exit restores side by side');
    await enterFull(desktop);
    await desktop.keyboard.press('Escape');
    await desktop.waitForFunction(() => !document.fullscreenElement && !document.querySelector('.share-fullscreen'), null, { timeout: 5000 });
    expect(await desktop.locator('.share-picture video').isVisible(), 'Escape leaves fullscreen without leaving the stream');
    await enterFull(desktop);
    await phone.locator('#btn-power').evaluate(el => el.click());
    await desktop.locator('.share-picture').waitFor({ state: 'detached', timeout: 5000 });
    expect(await desktop.locator('#online-window').evaluate(el => !el.classList.contains('is-docked')), 'power off ends sharing and restores the floating window');
    await desktop.waitForFunction(() => !document.fullscreenElement && !document.querySelector('.share-fullscreen'), null, { timeout: 5000 });
    expect(await desktop.locator('#online-window').isVisible(), 'host power off returns to Chat after the browser exits fullscreen');
    ok('silent game sharing and side by side restore the original layout on power off');
  } else console.log('ok  - game sharing # SKIP local C64 ROMs unavailable');

  // ── Signing out leaves the chat ────────────────────────────────────────────
  // A second connection with the same login is independent of the tab's
  // cleanup. Only the server can close it when the account signs out.
  await desktop.evaluate(v => {
    const socket = new WebSocket(localStorage.getItem('c64emu.chat.server'));
    socket.onopen = () => socket.send(JSON.stringify({ t: 'watch', v, account: localStorage.getItem('c64emu.account.token') }));
    socket.onmessage = e => { window.watchEvent = JSON.parse(e.data).t; };
    socket.onclose = e => { window.watchClosed = e.code; };
  }, PROTOCOL);
  await desktop.waitForFunction(() => window.watchEvent === 'watching', null, { timeout: 5000 });
  await desktop.click('#online-tab-account');
  await desktop.locator('#achievements-account button', { hasText: 'SIGN OUT' }).click();
  await desktop.locator('#achievements-account button', { hasText: 'SIGN IN WITH PASSKEY' }).waitFor();
  await desktop.waitForFunction(() => window.watchClosed === 4004, null, { timeout: 5000 });
  expect(await desktop.evaluate(() => window.watchEvent === 'watching'), 'logout ends the passive connection without another message');
  await desktop.click('#online-tab-chat');
  expect(await desktop.locator('.chat-view-signin').isVisible(), 'signed out, the chat asks to sign in again');
  await phone.waitForFunction(() => document.querySelector('.chat-status')?.textContent === '1 online', null, { timeout: 5000 }).catch(() => {});
  expect(await phone.locator('.chat-status').innerText() === '1 online', 'the account leaves the chat at once rather than lingering as away');
  ok('signing out leaves the chat');

  // The default Vite endpoint lets two tabs in a single browser test sharing
  // without an authenticator. Keep the actual account and admin APIs separate.
  await phone.context().close();
  const guests = await browser.newContext();
  await guests.addInitScript(cache => {
    for (const [key, value] of Object.entries(cache)) localStorage.setItem(key, value);
    for (const key of ['splashSeen', 'themePickerShown', 'achievementsPromoShown']) localStorage.setItem('c64emu.' + key, '1');
  }, roms);
  const host = await guests.newPage(), viewer = await guests.newPage();
  async function enterDevChat(page) {
    await page.click('#btn-online');
    await page.locator('.chat-view-channel').waitFor({ timeout: 5000 });
    await page.waitForFunction(() => document.querySelector('.chat-title')?.textContent.includes('Player '), null, { timeout: 5000 });
    return page.locator('.chat-title').innerText();
  }
  await openApp(host);
  await openApp(viewer);
  const hostName = await enterDevChat(host);
  const viewerName = await enterDevChat(viewer);
  expect(hostName !== viewerName, 'each dev tab has its own player');
  await viewer.reload();
  expect(await enterDevChat(viewer) === viewerName, 'a reload keeps the dev player');
  await host.waitForFunction(() => document.querySelector('.chat-status').textContent === '2 online', null, { timeout: 5000 });
  expect(!await host.evaluate(() => localStorage.getItem('c64emu.account.token')), 'dev chat creates no saved player account');
  for (const path of ['/api/me', '/admin/api/overview']) {
    const status = await host.evaluate(async path => (await fetch(path, {
      headers: { Authorization: 'Bearer ' + sessionStorage.getItem('c64emu.chat.devPlayer') },
    })).status, path);
    expect(status === 401, 'a dev chat identity cannot access ' + path);
  }
  ok('the default dev chat skips sign-in for local players only');
  if (Object.keys(roms).length === 3) {
    await host.locator('#btn-power').evaluate(el => el.click());
    await host.waitForSelector('body.powered-on', { timeout: 8000 });
    const viewers = [viewer];
    for (let i = 0; i < 3; i++) {
      const extra = await guests.newPage();
      await openApp(extra);
      await enterDevChat(extra);
      viewers.push(extra);
    }
    await host.waitForFunction(() => document.querySelector('.chat-status').textContent === '5 online');
    await host.evaluate(() => {
      const capture = HTMLCanvasElement.prototype.captureStream;
      window.captures = [];
      HTMLCanvasElement.prototype.captureStream = function (...args) {
        const stream = capture.apply(this, args);
        window.captures.push(stream);
        return stream;
      };
    });
    await host.click('.chat-share');
    for (const choice of await host.locator('.share-choices input').all()) await choice.check();
    await host.getByRole('button', { name: 'Send invites' }).click({ timeout: 5000 });
    await Promise.all(viewers.map(v => v.getByRole('button', { name: 'Watch live' }).click({ timeout: 5000 })));
    const ready = v => v.waitForFunction(() => document.querySelector('.share-picture video')?.videoWidth > 0, null, { timeout: 20_000 });
    await Promise.all(viewers.map(ready));
    await host.locator('.game-share', { hasText: '4 watching' }).waitFor();
    expect(await host.evaluate(() => window.captures.length === 1), 'four viewers share one host capture');
    await viewer.getByRole('button', { name: 'Leave stream' }).click();
    await host.locator('.game-share', { hasText: '3 watching' }).waitFor();
    await host.getByRole('button', { name: 'Manage viewers' }).click();
    await host.locator('.share-choices input').check();
    await host.getByRole('button', { name: 'Send invite' }).click();
    await viewer.getByRole('button', { name: 'Watch live' }).click();
    await ready(viewer);
    await host.locator('.game-share', { hasText: '4 watching' }).waitFor();
    await host.getByRole('button', { name: 'Manage viewers' }).click();
    await host.waitForFunction(() => document.querySelector('.share-people')?.textContent.match(/DIRECT/g)?.length === 4, null, { timeout: 5000 });
    await host.locator('.share-people button').first().click();
    await host.getByRole('button', { name: 'DONE' }).click();
    expect(await host.locator('.game-share').innerText().then(s => s.includes('3 watching')), 'the host can remove one viewer independently');
    expect(await host.evaluate(() => window.captures.length === 1 && window.captures[0].active), 'changing viewers keeps the original capture live');
    await host.getByRole('button', { name: 'Stop sharing' }).click();
    await Promise.all(viewers.map(v => v.locator('.share-picture').waitFor({ state: 'detached', timeout: 5000 })));
    expect(await host.evaluate(() => !window.captures[0].active), 'stop all releases the shared capture');
    ok('four dev viewers can accept, leave, rejoin and stop independently');

    // Exercise handover with real loopback WebRTC and a simulated provider.
    // No route stats means the server must keep the fallback alive.
    let now = Date.now(), issued = 0;
    const revoked = new Set(), users = new Map();
    const chat = createChatServer({
      manualClock: true, now: () => now, allowLoopback: true,
      authenticate(token) {
        if (!token?.startsWith('dev-player:')) return null;
        if (!users.has(token)) users.set(token, { id: -1 - users.size, name: 'Player ' + (users.size + 1) });
        return users.get(token);
      },
      turn: {
        async issue() { return { username: String(++issued), credential: 'test', urls: ['turn:127.0.0.1:1'] }; },
        async revoke(name) { revoked.add(name); },
      },
    });
    const endpoint = http.createServer();
    endpoint.on('upgrade', (req, sock, head) => chat.handleUpgrade(req, sock, head));
    await new Promise(resolve => endpoint.listen(0, '127.0.0.1', resolve));
    try {
      for (const page of [host, viewer]) {
        await page.addInitScript(port => {
          window.WebSocket = class extends WebSocket {
            constructor(url, protocols) {
              super(String(url).endsWith('/chat') ? 'ws://127.0.0.1:' + port + '/chat' : url, protocols);
            }
          };
          window.RTCPeerConnection = class extends RTCPeerConnection {
            constructor(config) { super({ ...config, iceServers: [] }); }
            async getStats() { return new Map(); }
          };
        }, endpoint.address().port);
        await openApp(page);
        await enterDevChat(page);
      }
      await host.locator('#btn-power').evaluate(el => el.click());
      await host.waitForSelector('body.powered-on');
      await host.click('.chat-share');
      await host.getByRole('button', { name: 'Send invite' }).click();
      await viewer.getByRole('button', { name: 'Watch live' }).click();
      await ready(viewer);
      const video = viewer.locator('.share-picture video');
      const initial = await video.evaluate(v => v.srcObject.id);
      await host.locator('.game-share', { hasText: '1 watching' }).waitFor();
      now += 25 * 60_000;
      const timer = setInterval(() => chat.tick(), 100);
      try {
        await viewer.waitForFunction(id => {
          const v = document.querySelector('.share-picture video');
          return v?.srcObject && v.srcObject.id !== id && v.videoWidth && !v.paused;
        }, initial, { timeout: 12_000 });
      } finally { clearInterval(timer); }
      expect(issued === 4 && revoked.has('1') && revoked.has('2'), 'both peers renew and retire their previous credentials');
      expect(await video.evaluate(v => v.srcObject.getAudioTracks()[0]?.readyState === 'live'), 'renewal keeps SID sound');
      await viewer.getByRole('button', { name: 'Leave stream' }).click();
      await host.locator('.chat-share').waitFor({ state: 'visible' });
      expect(revoked.size === 4, 'leaving revokes both replacement credentials');
      ok('a live game renews its connection without another invitation');
    } finally {
      chat.close();
      endpoint.close();
    }
  } else console.log('ok  - dev game sharing # SKIP local C64 ROMs unavailable');
  await guests.close();

} catch (e) {
  current.push(`threw: ${e.message}`);
  ok('the chat run');
} finally {
  await browser.close();
  await vite.close();
}

if (failing) { console.log(`\n${failing} of ${testNo} failed`); process.exit(1); }
console.log(`\nall ${testNo} passed`);
