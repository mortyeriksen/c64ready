// The header's buttons in a real browser (index.html, src/styles/styles-header.css):
//
//   1. On a phone the header leaves ABOUT out (the About page is in the docs)
//      and keeps the theme, BLOG, DOCS and ACHIEVEMENTS buttons.
//   2. On a phone those buttons stand the same height on one line, and the
//      row fits the narrowest phone.
//   3. On a desktop ABOUT is in the header.
//
// Needs Playwright's Chromium; without it the file reports a SKIP. No ROMs needed.
import net from 'node:net';
import { fileURLToPath } from 'node:url';

let browser;
try { const { chromium } = await import('playwright'); browser = await chromium.launch(); } catch {}
if (!browser) { console.log('# SKIP Playwright Chromium is unavailable'); process.exit(0); }
const root = fileURLToPath(new URL('../', import.meta.url));
const port = await new Promise(resolve => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
process.env.VITE_BUILD_DOCS = '0';
const { createServer } = await import('vite');
const vite = await createServer({ root, logLevel: 'silent', server: { host: '127.0.0.1', port, strictPort: true } });
await vite.listen();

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

const headerAt = async (width, mobile) => {
  const context = await browser.newContext({ viewport: { width, height: 800 }, isMobile: mobile, hasTouch: mobile });
  await context.addInitScript(() => {
    localStorage.setItem('c64emu.splashSeen', '1');
    localStorage.setItem('c64emu.themePickerShown', '1');
    localStorage.setItem('c64emu.achievementsPromoShown', '1');
  });
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${port}/?SPLASH=0`);
  await page.waitForSelector('header .header-links');
  const state = await page.evaluate(() => {
    const shown = [...document.querySelectorAll('header .header-links > *')]
      .filter((e) => e.getBoundingClientRect().width > 0)
      .map((e) => { const r = e.getBoundingClientRect(); return { id: e.id, top: r.top, bottom: r.bottom, height: r.height }; });
    return { shown, overflow: document.documentElement.scrollWidth > innerWidth };
  });
  await context.close();
  return state;
};

try {
  // 1-2. Phones, from the narrowest the layout keeps to a large one.
  for (const width of [320, 390, 430]) {
    const { shown, overflow } = await headerAt(width, true);
    const ids = shown.map((b) => b.id);
    expect(!ids.includes('btn-credits'), `${width}px: no ABOUT button (${ids})`);
    for (const id of ['btn-appearance', 'blog-link', 'docs-link', 'btn-online']) expect(ids.includes(id), `${width}px: ${id} shows (${ids})`);
    const bottoms = shown.map((b) => Math.round(b.bottom * 2) / 2), heights = shown.map((b) => Math.round(b.height * 2) / 2);
    expect(new Set(bottoms).size === 1 && new Set(heights).size === 1, `${width}px: the buttons share one height and one bottom (${JSON.stringify(shown)})`);
    expect(!overflow, `${width}px: the header fits without scrolling sideways`);
  }
  ok('on a phone ABOUT steps out and the buttons stand level');

  // 3. A desktop.
  const desk = await headerAt(1280, false);
  expect(desk.shown.some((b) => b.id === 'btn-credits'), `ABOUT shows on a desktop (${desk.shown.map((b) => b.id)})`);
  ok('on a desktop ABOUT is in the header');
} finally {
  await browser.close();
  await vite.close();
}
console.log(failing ? `\nFAILED - header: ${failing} of ${testNo} checks` : `\nok - header: ${testNo} checks`);
process.exit(failing ? 1 : 0);
