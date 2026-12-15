// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

const textFilters = [
  { key: 'name', label: 'Search title', type: 'text' },
  // A release is named for the disk; the program on it is named for itself, and
  // that is the name people remember. The catalog indexes both, so both are
  // offered. One release comes back once per file that matches, which the
  // controller already folds together by id.
  { key: 'file', label: 'File name', type: 'text' },
  { key: 'group', label: 'Group / producer', type: 'text' },
  { key: 'handle', label: 'Handle / artist', type: 'text' },
  { key: 'event', label: 'Party / event', type: 'text' },
];
const labels = { category: 'Type / category', type: 'File format', repo: 'Source', subcat: 'Subcategory', rating: 'Minimum rating', year: 'Release year', date: 'Release year', latest: 'Recently updated', updated: 'Updated', sort: 'Sort field', order: 'Sort direction' };
export function normalizePresets(value) {
  if (!Array.isArray(value)) throw new Error('Assembly64 returned invalid search presets.');
  const seen = new Set();
  return value.filter(p => p && Object.hasOwn(labels, p.type) && !seen.has(p.type) && seen.add(p.type)).map(p => {
    if (!Array.isArray(p.values)) throw new Error('Assembly64 returned invalid preset values.');
    const options = p.values.map(v => {
      const key = typeof v === 'string' ? v : v?.aqlKey;
      if (typeof key !== 'string' || key.length > 120) throw new Error('Assembly64 returned invalid preset values.');
      return { value: key, label: typeof v?.name === 'string' ? v.name.slice(0, 120) : key };
    }).filter(v => /^[\p{L}\p{N} _./+>=-]+$/u.test(v.value));
    if (p.type === 'date' || p.type === 'year') options.sort((a, b) => b.value.localeCompare(a.value));
    if (p.type === 'type') for (const option of options) option.label = option.label.toUpperCase();
    if (p.type === 'rating') for (const option of options) option.label = option.value.replace(/^>=/, '') + '+';
    return { key: p.type, label: labels[p.type], type: 'select', options };
  });
}
export function normalizeCategories(value, presets = []) {
  if (!Array.isArray(value)) throw new Error('Assembly64 returned invalid categories.');
  return value.map(c => {
    if (!c || !Number.isSafeInteger(c.id) || typeof c.name !== 'string') throw new Error('Assembly64 returned an invalid category.');
    const source = presets.find(p => p.key === 'repo')?.options.find(o => o.value === c.type)?.label;
    return { id: c.id, name: (c.groupingName || c.description || c.name).slice(0, 200), source: source || (typeof c.source === 'string' ? c.source.slice(0, 100) : typeof c.type === 'string' ? c.type.slice(0, 100) : null) };
  });
}
export const filterDefinitions = presets => [...textFilters.map(f => ({ ...f })), ...presets];
export const hasReleaseRange = fields => fields.some(f => f.key === 'date' && f.options.some(o => /^\d{4}$/.test(o.value))) &&
  !fields.find(f => f.key === 'sort')?.options.some(o => o.value === 'date');
export function sortOptions(definitions, selectedId = null) {
  const advertised = definitions.find(f => f.key === 'sort')?.options || [];
  const has = value => advertised.some(o => o.value === value);
  const options = [{ value: 'relevance', label: 'Relevance' }];
  if (hasReleaseRange(definitions)) options.push({ value: 'released', label: 'Newest (dated)' });
  const newestField = has('date') ? 'date' : 'year';
  if (has(newestField)) options.push({ value: 'newest', label: newestField === 'date' ? 'Newest' : 'Release year' });
  if (has('rating')) options.push({ value: 'rating', label: 'Rating' });
  if (has('name')) options.push({ value: 'name', label: 'Title' });
  return [...options, ...advertised.filter(o => !options.some(s => s.value === o.value) && (o.value !== newestField || o.value === selectedId))];
}
export const quickFilters = fields => ['group', 'category', 'repo'].map(key => fields.find(field => field.key === key)).filter(Boolean);
export const exploreFilters = fields => ['group', 'handle', 'category', 'repo', 'type', fields.some(f => f.key === 'date') ? 'date' : 'year', 'rating', 'latest']
  .map(key => fields.find(field => field.key === key)).filter(Boolean);
export const advancedFilters = fields => fields.filter(field => !['sort', 'order'].includes(field.key));
export const sortDirections = fields => (fields.find(field => field.key === 'order')?.options || []).filter(option => ['asc', 'desc'].includes(option.value));
