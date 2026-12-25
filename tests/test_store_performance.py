"""Snapshot semantics and work bounds. No timing thresholds or user data."""
import base64
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import library


def upload(name, variant='A'):
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"><text>{variant}</text></svg>'
    return {'path': name, 'data': base64.b64encode(svg.encode()).decode()}


class SnapshotTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.store = library.Store(directory.name)

    def add(self, *names):
        return self.store.import_uploads('Demo', [upload(name) for name in names],
                                         options={'auto_export': False})['library_id']

    def test_plain_and_special_filenames_keep_their_classification(self):
        for name, kind in [('测量.v3.PNG', 'image'), ('image.svg.html', 'document'), ('final.MOV', 'video'),
                           ('clip.mp3', 'audio'), ('unknown', 'file'), ('trailing.', 'file'), ('.svg', 'file'),
                           ('.hidden.jpeg', 'image'), ('x.svg/', 'image'), (Path('folder/t.csv'), 'document')]:
            with self.subTest(name=name):
                self.assertEqual(library.asset_kind(name), kind)

    def test_each_ancestor_counts_each_visible_asset_once_across_manual_and_smart_membership(self):
        first = self.add('a.svg', 'b.svg', 'c.svg')
        second = self.add('d.svg')
        ids = {r['title']: r['id'] for r in self.store.state()['images']}
        parent = self.store.folder('Parent')
        left = self.store.folder('Left', parent_id=parent)
        right = self.store.folder('Right', parent_id=parent)
        child = self.store.folder('Child', parent_id=left)
        smart = self.store.folder('Favorites', parent_id=left, kind='smart', query={'favorite': True})
        scoped = self.store.folder('All in first', parent_id=right, kind='smart', query={'library_id': first})
        self.store.batch([ids['a'], ids['b'], ids['d']], {'favorite': True})
        for folder in (child, right, parent):
            self.store.membership(folder, ids['a'], True)
        self.store.batch([ids['c']], {'hidden': True})
        self.store.import_uploads('Demo', [upload('a.svg'), upload('b.svg')], first, replace=True)
        state = self.store.state()
        limits = {l['id']: (l['count'], l['hidden_count'], l['missing_count']) for l in state['libraries']}
        self.assertEqual(limits, {first: (3, 1, 1), second: (1, 0, 0)})
        self.assertEqual({f['id']: f['count'] for f in state['folders']},
                         {parent: 3, left: 3, right: 2, child: 1, smart: 3, scoped: 2})
        rows = {r['title']: r for r in state['images']}
        self.assertEqual(rows['a']['smart_folders'], [scoped, smart])
        self.assertEqual(rows['c']['smart_folders'], [scoped])
        self.assertEqual(rows['a']['duplicate_count'], 4)
        self.assertEqual(self.store.export(folder_id=parent)['count'], 3)
        self.assertEqual(self.store.export(folder_id=parent, include_hidden=True)['count'], 4)
        self.store.delete('folder', left)
        self.store.delete('library', second)
        state = self.store.state()
        self.assertEqual({f['id']: f['count'] for f in state['folders']}, {parent: 2, right: 2, scoped: 2})
        self.assertTrue(all(r['duplicate_count'] == 3 for r in state['images']))
        self.assertTrue(all(smart not in r['smart_folders'] and child not in r['folders'] for r in state['images']))

    def test_smart_queries_keep_literal_terms_exact_fields_and_live_changes(self):
        lid = self.add('G/one.svg', 'G/two.svg')
        target = self.store.state()['images'][0]
        self.store.annotate(target['id'], {'note': 'Straße 示例 A.B'})
        self.store.batch([target['id']], {'add_tags': ['Review', '截图']})
        query = {'library_id': lid, 'kind': 'image', 'favorite': False, 'group': 'G',
                 'search': 'STRASSE   a.b\n截图', 'tags': ['Review', '截图']}
        fid = self.store.folder('Match', kind='smart', query=query)
        match = self.store.state()['images'][0]
        self.assertEqual(match['smart_folders'], [fid])
        self.assertTrue(self.store.query_matches(match, query))
        self.assertFalse(self.store.query_matches(match, {**query, 'tags': ['review']}))
        self.assertFalse(self.store.query_matches(match, {**query, 'search': 'a.*'}))
        self.assertTrue(self.store.query_matches({**match, 'fields': {'metric': 'Speed'}},
                        {**query, 'search': 'speed', 'fields': {'metric': 'Speed', 'empty': ''}}))
        self.assertFalse(self.store.query_matches({**match, 'fields': {'metric': 'Speed'}},
                         {**query, 'fields': {'metric': 'speed'}}))
        self.store.annotate(target['id'], {'favorite': True})
        self.assertEqual(self.store.state()['images'][0]['smart_folders'], [])

    def test_deep_paths_are_iterative_and_unreachable_folders_remain_inactive(self):
        self.add('sample.svg')
        ident = self.store.state()['images'][0]['id']
        depth = 1100
        with self.store.db() as c:
            c.executemany('INSERT INTO folders(id,name,parent_id) VALUES (?,?,?)',
                          [(str(i), f'{depth-i:04d}', str(i-1) if i else None) for i in range(depth)] +
                          [('x', 'Cycle A', 'y'), ('y', 'Cycle B', 'x'), ('z', 'Orphan', 'gone')])
            c.executemany('INSERT INTO membership VALUES (?,?)', [(f, ident) for f in (str(depth-1), 'x', 'z')])
        state = self.store.state()
        self.assertEqual(len(state['folders']), depth)
        self.assertTrue(all(f['count'] == 1 for f in state['folders']))
        self.assertEqual(state['folders'][0]['path'].split(' / '), [f'{i:04d}' for i in range(depth, 0, -1)])
        self.assertEqual(state['images'][0]['folders'], [str(depth-1)])
        self.assertEqual(len(self.store.folder_descendants(state['folders'], '0')), depth)

    def test_same_named_smart_folders_keep_catalog_order_even_under_different_parents(self):
        self.add('sample.svg')
        with self.store.db() as c:
            c.executemany('INSERT INTO folders(id,name,parent_id,kind) VALUES (?,?,?,?)', [
                ('z', 'First', None, 'manual'), ('a', 'Second', None, 'manual'),
                ('left', 'Shared', 'z', 'smart'), ('right', 'Shared', 'a', 'smart')])
        state = self.store.state()
        self.assertEqual([f['id'] for f in state['folders'] if f['name'] == 'Shared'], ['left', 'right'])
        self.assertEqual(state['images'][0]['smart_folders'], ['left', 'right'])

    def test_text_work_is_bounded_by_assets_and_no_ancestor_requires_an_image_rescan(self):
        self.add('one.svg', 'two.svg', 'three.svg')
        parent = self.store.folder('Results')
        self.store.folder('Plain', kind='smart', query={'favorite': False})
        with mock.patch.object(library, '_search_text', wraps=library._search_text) as search:
            self.store.state()
            search.assert_not_called()
            for i in range(12):
                self.store.folder(str(i), parent_id=parent, kind='smart', query={'search': 'svg'})
            with mock.patch.object(self.store, 'folder_descendants', wraps=self.store.folder_descendants) as descendants:
                state = self.store.state()
                descendants.assert_not_called()
            self.assertLessEqual(search.call_count, len(state['images']))
            self.assertTrue(all(f['count'] == 3 for f in state['folders']))

    def test_derived_counts_release_the_reader_and_still_describe_its_snapshot(self):
        self.add('sample.svg')
        self.store.folder('Favorites', kind='smart', query={'favorite': True})
        summarize = library._summarize_images

        def edit_during_summary(*args):
            writer = sqlite3.connect(self.store.database, timeout=0)
            try:
                with writer:
                    writer.execute('UPDATE images SET favorite=1')
            finally:
                writer.close()
            return summarize(*args)

        with mock.patch.object(library, '_summarize_images', side_effect=edit_during_summary):
            snapshot = self.store.state()
        self.assertFalse(snapshot['images'][0]['favorite'])
        self.assertEqual(snapshot['folders'][0]['count'], 0)
        self.assertEqual(self.store.state()['folders'][0]['count'], 1)

    def test_export_reads_only_current_blob_marks_without_opening_a_database_per_image(self):
        lid = self.add(*(f'{i:04d}.svg' for i in range(510)))
        first, *_, last = self.store.state()['images']
        doc = {'version': 1, 'width': 20, 'height': 10, 'shapes': []}
        for row in (first, last):
            self.store.save_markup(row['id'], row['blob'], 0, doc)
        self.store.import_uploads('Demo', [upload(first['filename'], 'B')], lid)
        with mock.patch.object(self.store, 'db', wraps=self.store.db) as database:
            receipt = self.store.export(library_id=lid)
            self.assertLessEqual(database.call_count, 3)
        text = Path(receipt['path']).read_text()
        payload = json.loads(text.split('<script type="application/json" id="catalog">')[1].split('</script>')[0])
        self.assertEqual([r['id'] for r in payload['images'] if r['markup']], [last['id']])
        self.assertEqual(payload['images'][-1]['markup'], doc)

    def test_export_checks_membership_is_still_live_before_reading_saved_marks(self):
        lid = self.add('sample.svg')
        snapshot = self.store.state()
        self.store.delete('library', lid)
        with mock.patch.object(self.store, 'state', return_value=snapshot):
            with self.assertRaises(ValueError):
                self.store.export(library_id=lid)
        self.assertEqual(self.store.state()['exports'], [])
        self.assertEqual(list((self.store.root / 'exports').iterdir()), [])


if __name__ == '__main__':
    unittest.main()
