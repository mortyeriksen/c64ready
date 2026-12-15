import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateMedia } from '../src/media/open.js';

const name = 'lastlight-1.3.crt';
const file = new URL('../public/' + name, import.meta.url);
const release = readFileSync(file);
validateMedia(release, 'crt');

let browser;
try {
  const { chromium } = await import('playwright');
  browser = await chromium.launch({ headless: true });
} catch {
  console.log('# SKIP Playwright Chromium unavailable');
  process.exit(0);
}

try {
  const page = await browser.newPage();
  const origin = 'http://localhost';
  let requests = 0;
  await page.route('**/*', route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<title>Library</title>' });
    if (pathname === '/' + name) {
      requests++;
      return route.fulfill({ body: release });
    }
    if (!pathname.startsWith('/src/') || !pathname.endsWith('.js')) return route.abort();
    return route.fulfill({ path: new URL('..' + pathname, import.meta.url).pathname, contentType: 'text/javascript' });
  });
  async function visit() {
    await page.goto(origin);
    await page.evaluate(async () => { window.lib = await import('/src/media/library.js'); });
  }
  const list = () => page.evaluate(() => lib.libList());
  await visit();
  const [first, concurrent] = await page.evaluate(() => Promise.all([lib.libList(), lib.libList()]));
  assert.deepEqual(first.map(e => e.name), [name], 'a new library has one release cartridge');
  assert.deepEqual(concurrent, first, 'simultaneous lists see the same entry');
  await visit();
  assert.deepEqual(await list(), first, 'reload preserves the original entry');
  const archive = await page.evaluate(() => lib.libExport());
  assert.deepEqual(Buffer.from(archive.entries[0].data, 'base64'), release, 'offline bytes match the distributed CRT');
  await page.evaluate(id => lib.libDelete(id), first[0].id);
  await visit();
  assert.deepEqual(await list(), [], 'deleted starter stays deleted');
  assert.equal(requests, 1, 'stored and deleted cartridges need no further download');

  await page.evaluate(async name => {
    localStorage.clear();
    await lib.libSave('crt', name, Uint8Array.of(1, 2, 3));
  }, name);
  await visit();
  const existing = await list();
  assert.equal(existing.length, 1, 'an existing release name is not duplicated');
  assert.deepEqual(await page.evaluate(async id => [...(await lib.libLoad(id)).data], existing[0].id),
    [1, 2, 3], 'existing user bytes win');
  await page.evaluate(() => lib.libClear());
  await visit();
  assert.deepEqual(await list(), [], 'CLEAR ALL stays empty');
  console.log('ok - Last Light library default, offline export, existing files, removal and clear');
} finally { await browser.close(); }
