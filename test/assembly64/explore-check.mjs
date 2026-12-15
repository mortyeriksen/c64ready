import assert from 'node:assert/strict';

const item = {
  id: 'test', category: 1, name: 'Blue Horizon', group: 'Orbit', handle: 'Aria',
  compo: 0, place: 2, event: 'Demo Party', siteRating: 9.568, rating: 9,
  released: '2026-07-04', updated: '2026-12-11 00:00:00', year: 2026,
};
export async function exploreFixture(url) {
  const path = new URL(url).pathname;
  if (path.endsWith('/categories')) return Response.json([{ id: 1, name: 'demos', groupingName: 'Demos', type: 'csdb' }]);
  if (path.endsWith('/presets')) return Response.json([
    { type: 'category', values: [{ aqlKey: 'demos', name: 'Demos' }] },
    { type: 'repo', values: [{ aqlKey: 'csdb', name: 'CSDb' }] },
    { type: 'type', values: ['d64', 'prg'] }, { type: 'date', values: ['1980', '2026'] },
    { type: 'latest', values: [{ aqlKey: '1week', name: 'Week' }] }, { type: 'rating', values: ['>=8'] },
    { type: 'sort', values: ['name', 'year', 'rating'] }, { type: 'order', values: ['asc', 'desc'] },
  ]);
  if (path.endsWith('/compotypes')) return Response.json([{ id: 0, name: 'C64 DEMO' }]);
  if (path.includes('/releases/')) return Response.json(['Blue Horizon', 'Blue Moon']);
  if (path.includes('/groups/')) return Response.json(['Orbit']);
  if (path.includes('/handles/')) return Response.json(['Aria']);
  if (path.includes('/meta/')) return Response.json(item);
  if (path.includes('/entries/')) return Response.json({ contentEntry: [] });
  if (path.includes('/aql/')) return Response.json([item]);
  return new Response('', { status: 404 });
}

export async function checkExplore(page, requests) {
  await page.getByRole('button', { name: 'EXPLORE', exact: true }).click();
  const catalog = page.locator('.mb-browser');
  const field = name => catalog.getByLabel(name, { exact: true });
  const query = () => requests.filter(r => r.query).at(-1).query;
  await catalog.getByText('Demo Party · C64 DEMO · #2').waitFor();
  assert.match(query(), /\(date:>=1980\) & \(order:desc\)/, 'Demos open in full date order');
  assert.equal(await catalog.locator('.mb-rating').innerText(), '★ 9.57');
  await catalog.getByText('VIEW', { exact: true }).click();
  await page.locator('.mb-details').getByText('C64 DEMO', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  const title = field('Search title');
  await title.fill('Blu');
  await catalog.getByRole('listbox').waitFor();
  await title.press('Escape');
  assert.equal(await catalog.isVisible(), true, 'Escape dismisses the list before the dialog');
  await title.fill('Blue');
  await catalog.getByRole('listbox').waitFor();
  await title.press('ArrowDown');
  await title.press('Enter');
  assert.equal(await title.inputValue(), 'Blue Horizon');
  assert.equal(await field('Sort by').inputValue(), 'relevance', 'Searching includes undated material');
  await field('Group / producer').fill('Orb');
  await catalog.getByRole('option', { name: 'Orbit' }).click();
  await field('Handle / artist').fill('Ari');
  await catalog.getByRole('option', { name: 'Aria' }).click();
  await field('File format').selectOption('d64');
  await field('Release year').selectOption('2026');
  await field('Minimum rating').selectOption('>=8');
  await field('Recently updated').selectOption('1week');
  await catalog.getByText(/Updated 2026-12-11/).waitFor();
  for (const clause of ['name:"Blue Horizon"', 'group:"Orbit"', 'handle:"Aria"', 'type:d64', 'date:2026', 'rating:>=8', 'latest:1week']) {
    assert(query().includes('(' + clause + ')'), clause + ' reaches AQL');
  }
  assert.equal(await catalog.locator('.mb-advanced').innerText(), 'ADVANCED', 'Visible filters do not inflate the advanced count');
  await page.setViewportSize({ width: 375, height: 780 });
  assert(await field('File format').isHidden(), 'Mobile initially leaves room for results');
  await catalog.getByRole('button', { name: 'Refine search' }).click();
  assert(await field('File format').isVisible(), 'Mobile can expand the full filter set');
  assert(await catalog.locator('.mb-sidebar').evaluate(e => e.scrollWidth <= e.clientWidth), 'Filters fit mobile width');
  console.log('ok - Explore date sorting, metadata, suggestions, keyboard, filters and phone layout');
}
