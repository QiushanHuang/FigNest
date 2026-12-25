const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = path.join(__dirname, '../assets/workspace-core.js');
assert.ok(fs.existsSync(source), 'workspace behavior module is missing');
const core = require(source);
assert.equal(typeof core.comparisonRows, 'function', 'context comparison selection is missing');
const pics = [
  { id: 'a', asset_kind: 'image' },
  { id: 'b', asset_kind: 'image' },
  { id: 'c', asset_kind: 'image' },
  { id: 'd', asset_kind: 'image' },
  { id: 'e', asset_kind: 'image' },
];
assert.deepEqual(
  core.comparisonRows([pics[0]], pics[1]).map(r => r.id),
  ['a', 'b'],
  'right click can compare an extra picture with current selection'
);
assert.deepEqual(
  core.comparisonRows(pics.slice(0, 4), pics[2]).map(r => r.id),
  ['a', 'b', 'c', 'd'],
  'right clicking selected picture must not duplicate it'
);
assert.deepEqual(core.comparisonRows(pics.slice(0, 4), pics[4]), [], 'comparison cap applies to context menu');
assert.deepEqual(
  core.comparisonRows([{ id: 'doc', asset_kind: 'document' }, pics[0]], pics[1]),
  [],
  'mixed files cannot be compared'
);
assert.deepEqual(core.comparisonRows([], pics[0]), [], 'single image needs another selection');
assert.equal(typeof core.isSettingsShortcut, 'function', 'settings shortcut handler missing');
assert.equal(core.isSettingsShortcut({ key: ',', metaKey: true }), true);
assert.equal(core.isSettingsShortcut({ key: ',', ctrlKey: true }), true);
assert.equal(core.isSettingsShortcut({ key: ',', metaKey: true, shiftKey: true }), false);
assert.equal(core.isSettingsShortcut({ key: ',', metaKey: false }), false);
assert.equal(typeof core.sameImportOptions, 'function', 'settings form comparison missing');
assert.equal(core.sameImportOptions({}, { folder_id: null, tags: [], hierarchy: false, auto_export: true }), true);
assert.equal(core.sameImportOptions({ tags: [] }, { tags: ['pending'] }), false);
assert.equal(core.sameImportOptions({ auto_export: false }, {}), false);
const tree = [
  { id: 'a', parent_id: null },
  { id: 'b', parent_id: 'a' },
  { id: 'c', parent_id: 'b' },
];
assert.deepEqual([...core.descendants(tree, 'a')], ['a', 'b', 'c']);
assert.deepEqual(
  [...core.rangeSelection(new Set(['outside']), ['a', 'b', 'c', 'd'], 'a', 'd', true)],
  ['outside', 'a', 'b', 'c', 'd']
);
assert.deepEqual([...core.rangeSelection(new Set(), ['a', 'b', 'c'], 'c', 'a', true)], ['a', 'b', 'c']);
const r = {
  title: 'Stress curve',
  filename: 'plot.svg',
  asset_kind: 'image',
  tags: ['LC'],
  fields: { rate: 'slow' },
  favorite: 1,
};
assert.equal(core.matches(r, { search: 'stress curve', tags: ['LC'], favorite: true, fields: { rate: 'slow' } }), true);
assert.equal(core.matches(r, { tags: ['missing'] }), false);
assert.equal(core.matches(r, { kind: 'document' }), false);
assert.equal(core.isImage({ filename: 'data.csv' }), false);
assert.equal(core.isImage({ filename: 'plot.SVG' }), true);
console.log('workspace core: hierarchy, unlimited/range selection, smart predicates, generic assets PASS');

// A new index is tied to one /state response. No stale text after editing or reloading.
const assets = [
  { ...r, id: 'a', title: '曲线 10', group: 'A', library_id: 'first', folders: ['child'], bytes: 9 },
  {
    ...r,
    id: 'b',
    title: '曲线 2',
    group: 'A',
    library_id: 'first',
    fields: {},
    folders: [],
    smart_folders: ['child'],
    bytes: 30,
  },
  {
    ...r,
    id: 'c',
    title: '曲线 1',
    group: 'B',
    library_id: 'second',
    fields: { rate: '未标注' },
    folders: [],
    bytes: 5,
    hidden: true,
  },
  {
    ...r,
    id: 'd',
    title: 'Curve',
    group: 'B',
    library_id: 'second',
    fields: { rate: '未标注' },
    folders: [],
    bytes: 50,
    note: 'NOTES',
    favorite: 0,
  },
];
const makeIndex = images =>
  core.createBrowseIndex({
    images,
    folders: [{ id: 'root' }, { id: 'child', parent_id: 'root' }],
    libraries: [{ id: 'first' }, { id: 'second' }],
  });
const idx = makeIndex(assets),
  view = { mode: 'all', filters: {} },
  chosen = new Set();
const browse = (v = {}, sort = 'name', sel = chosen) => idx.results({ ...view, ...v }, sort, sel);
const ids = rows => rows.map(r => r.id);
assert.deepEqual(ids(browse({ library: 'first' })), ['b', 'a']);
assert.deepEqual(ids(browse({ folder: 'root' }, 'size')), ['b', 'a']);
assert.deepEqual(ids(browse({ mode: 'hidden' })), ['c']);
assert.deepEqual(ids(browse({ mode: 'unfiled' }, 'size')), ['d', 'b']);
assert.deepEqual(ids(browse({ mode: 'favorites', search: '曲线 lc slow' })), ['a']);
assert.deepEqual(ids(browse({ search: 'notes LC' })), ['d']);
assert.deepEqual(ids(browse({ tag: 'LC', group: 'B' })), ['d']);
assert.deepEqual(ids(browse({ tag: 'unknown' })), []);
assert.equal(browse({ search: 'curve' }), browse({ search: 'curve' }), 'reuse a stable result for selection and preview');
chosen.add('b');
assert.deepEqual(ids(browse({ onlySelected: true })), ['b']);
chosen.add('c');
assert.deepEqual(ids(browse({ onlySelected: true }, 'size')), ['b', 'c']);
assert.deepEqual(ids(browse({ filters: { rate: null } })), ['b'], 'missing is distinct from a literal value');
assert.deepEqual(ids(browse({ filters: { rate: '未标注' } })), ['d']);
assert.deepEqual(ids(browse({ filters: { constructor: null } }, 'size')), ['d', 'b', 'a']);
assert.equal(core.canSaveBrowse({ ...view, filters: { rate: null } }), false);
assert.equal(core.canSaveBrowse({ ...view, filters: { rate: '未标注' } }), true);
assert.deepEqual(
  core.activeFilters({ ...view, tag: 'LC', filters: { rate: null } }).map(t => t.value),
  ['LC', null]
);
assert.equal(core.widenSearch({ ...view, tag: 'LC' }).tag, 'LC');
assert.equal(makeIndex(assets.map(r => ({ ...r, note: '' }))).results({ ...view, search: 'notes' }, 'name', chosen).length, 0);
assert.deepEqual(
  idx.covers.get('second').map(r => r.id),
  ['d']
);
assert.equal(idx.byID.get('b'), assets[1]);
assert.deepEqual(core.facets(assets).fields.get('rate'), ['slow', '未标注', null]);
assert.equal(core.facets(assets).tags.get('LC'), 4);
assert.deepEqual(
  core
    .uploadBatches([{ file: { size: 1 } }, { file: { size: 2 } }, { file: { size: 8 } }, { file: { size: 1 } }], 4, 3)
    .map(b => b.length),
  [2, 1, 1]
);
assert.deepEqual(
  core.uploadBatches(Array.from({ length: 65 }, () => ({ file: { size: 0 } }))).map(b => b.length),
  [64, 1]
);
console.log('Indexed browsing, exact tags, missing metadata, bounded upload batches PASS');
const chain = Array.from({ length: 3000 }, (_, n) => ({ id: String(n), parent_id: String(n - 1) })).reverse();
assert.equal(core.descendants(chain, '0').size, 3000);
assert.deepEqual(
  [
    ...core.descendants(
      [
        { id: 'a', parent_id: 'b' },
        { id: 'b', parent_id: 'a' },
      ],
      'a'
    ),
  ],
  ['a', 'b']
);
