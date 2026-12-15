import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { shouldShowSplash, SPLASH_SEEN_KEY } from '../src/ui/splash-policy.js';

function expect(cond, msg) {
  if (!cond) throw new Error(msg);
}

// Dark launch: with the ship switch off, nothing shows without a forced query.
expect(
  shouldShowSplash({ query: null, defaultOn: false, seen: false, standalone: false }) === false,
  'dark launch: default-off shows nothing without ?SPLASH=1',
);
expect(
  shouldShowSplash() === false,
  'no inputs at all defaults to hidden (dark launch is the safe state)',
);

// ?SPLASH=1 forces the splash on regardless of every other signal (dev/test/re-entry).
expect(
  shouldShowSplash({ query: '1', defaultOn: false, seen: true, standalone: true }) === true,
  '?SPLASH=1 overrides default-off, a set seen-flag, and standalone mode',
);

// ?SPLASH=0 forces it off even when it would otherwise show.
expect(
  shouldShowSplash({ query: '0', defaultOn: true, seen: false, standalone: false }) === false,
  '?SPLASH=0 overrides an otherwise-eligible first visit',
);

// Live (defaultOn): a plain first visit shows the splash exactly once.
expect(
  shouldShowSplash({ query: null, defaultOn: true, seen: false, standalone: false }) === true,
  'live first visit in a browser tab shows the splash',
);
expect(
  shouldShowSplash({ query: null, defaultOn: true, seen: true, standalone: false }) === false,
  'a visitor who dismissed the splash never sees it again',
);
expect(
  shouldShowSplash({ query: null, defaultOn: true, seen: false, standalone: true }) === false,
  'installed-PWA launches skip the splash (already converted)',
);

// The seen-flag key is the contract between splash.js and the inline mirror
// in index.html — a rename must be deliberate in all three places.
expect(
  SPLASH_SEEN_KEY === 'c64emu.splashSeen',
  'SPLASH_SEEN_KEY matches the key the index.html inline script reads',
);

console.log('ok  - splash first-visit visibility policy');

// The host caches /screens/ for a month. Each splash image keeps its filename
// and uses the first eight hex digits of its SHA-256 digest as its URL version.
const screens = new URL('../public/screens/', import.meta.url);
const sources = ['../index.html', '../src/ui/achievements-promo.js']
  .map(path => readFileSync(new URL(path, import.meta.url), 'utf8')).join('\n');
for (const file of readdirSync(screens).filter(name => /^splash-.*\.(jpg|png|webp)$/.test(name))) {
  const hash = createHash('sha256').update(readFileSync(new URL(file, screens))).digest('hex').slice(0, 8);
  const url = '/screens/' + file + '?v=' + hash;
  expect(sources.includes(url), 'splash artwork needs the current versioned URL ' + url);
}
console.log('ok  - splash picture URLs match the shipped artwork');
