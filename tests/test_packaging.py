"""Mac packaging, native menus, runtime notices and language resources."""
import importlib.util
from pathlib import Path
import plistlib
import tempfile
import unittest
from unittest.mock import patch

path = Path(__file__).resolve().parents[1] / 'native/build_app.py'
spec = importlib.util.spec_from_file_location('packager', path)
packager = importlib.util.module_from_spec(spec)
spec.loader.exec_module(packager)

class PackagingTests(unittest.TestCase):
    def test_preview_is_isolated_and_does_not_register_asset_links(self):
        regular = {'CFBundleIdentifier':'local.joshua.tuxia','CFBundleURLTypes':[{'CFBundleURLSchemes':['fignest']}],
                   'FigNestExactNavigationVersion':1}
        preview = packager.preview_info(regular)
        self.assertTrue(preview['FigNestPreview'])
        self.assertNotEqual(preview['CFBundleIdentifier'],regular['CFBundleIdentifier'])
        self.assertNotIn('CFBundleURLTypes',preview)
        self.assertNotIn('FigNestExactNavigationVersion',preview)
        self.assertIn('CFBundleURLTypes',regular)

    def test_embedded_localizations_keep_app_and_preview_names_distinct(self):
        for preview in (False, True):
            with self.subTest(preview=preview), tempfile.TemporaryDirectory() as d:
                info = {'CFBundleIdentifier': 'local.joshua.tuxia', 'CFBundleExecutable': '图匣'}
                if preview:
                    info = packager.preview_info(info)
                packager.bundle_localizations(Path(d), info, preview)
                self.assertEqual(info['CFBundleDisplayName'], '图匣预览' if preview else '图匣')
                self.assertEqual(info['CFBundleExecutable'], '图匣')
                self.assertEqual(info['CFBundleIdentifier'], 'local.joshua.tuxia.preview' if preview else 'local.joshua.tuxia')
                self.assertEqual(info['CFBundleLocalizations'], ['en', 'zh-Hans'])
                self.assertEqual(info['CFBundleDevelopmentRegion'], 'en')
                for locale, title in [('en','FigNest Preview' if preview else 'FigNest'),
                                      ('zh-Hans','图匣预览' if preview else 'FigNest · 图匣')]:
                    item = Path(d) / (locale+'.lproj') / 'InfoPlist.strings'
                    self.assertEqual(plistlib.loads(item.read_bytes())['CFBundleDisplayName'], title)

    def test_regular_and_preview_both_include_dynamic_runtime_notices(self):
        import sys
        import sqlite3
        import ssl
        for preview in (False, True):
            with self.subTest(preview=preview), tempfile.TemporaryDirectory() as d:
                resources = Path(d)
                license_file = resources / 'LICENSE.txt'
                bootloader = resources / 'COPYING.txt'
                license_file.write_text('The running Python license.')
                bootloader.write_text('Bundled bootloader terms.')
                with patch.object(packager, 'runtime_licenses', return_value=(license_file, bootloader, '9.9.0')):
                    packager.write_runtime(resources, packager.app_info(), preview)
                inventory = resources / ('PREVIEW_RUNTIME.txt' if preview else 'LOCAL_RUNTIME.txt')
                summary = inventory.read_text()
                self.assertIn(packager.app_info()['version'], summary)
                self.assertIn(sys.version.split()[0], summary)
                self.assertIn(sqlite3.sqlite_version, summary)
                self.assertIn(ssl.OPENSSL_VERSION, summary)
                self.assertIn('PyInstaller 9.9.0', summary)
                self.assertIn('~/Pictures/FigNest Preview' if preview else '~/Pictures/ImageCollectionViewer', summary)
                self.assertNotIn(str(Path.home()) + '/', summary)
                self.assertEqual((resources / 'PYTHON-LICENSE.txt').read_bytes(), license_file.read_bytes())
                self.assertEqual((resources / 'assets/licenses/PyInstaller-9.9.0-COPYING.txt').read_bytes(), bootloader.read_bytes())

    def test_mac_viewer_integration_typechecks(self):
        import sys
        if sys.platform != 'darwin': self.skipTest('WebKit and AppKit require macOS')
        import subprocess
        subprocess.run(['/usr/bin/swiftc','-typecheck','-framework','AppKit','-framework','WebKit',
                        *[str(path.parent/name) for name in ('AppMenu.swift','ImageToolPolicy.swift','MacViewer.swift')]], check=True)

    def test_image_download_origin_policy(self):
        import sys
        if sys.platform != 'darwin': self.skipTest('native policy compilation is macOS-only')
        source=path.parent/'ImageToolPolicy.swift'
        self.assertTrue(source.exists(),'native image export download policy is missing')
        import subprocess
        with tempfile.TemporaryDirectory() as d:
            binary=Path(d)/'policy-tests'
            subprocess.run(['/usr/bin/swiftc',str(source),str(path.parent/'ImageToolPolicyTests.swift'),'-o',str(binary)],check=True)
            subprocess.run([str(binary)],check=True)

    def test_system_requirement_covers_every_bundled_runtime_binary(self):
        with tempfile.TemporaryDirectory() as d:
            app = Path(d)
            for name in ('native', 'python', 'ssl'):
                (app / name).write_bytes(b'\xcf\xfa\xed\xfe' + b'fixture')
            (app / 'readme.txt').write_text('ordinary resource')
            versions = {'native': '13.0', 'python': '27.0', 'ssl': '26.0'}
            def build_info(command, **kwargs):
                return 'Load command 0\n      cmd LC_BUILD_VERSION\n platform MACOS\n    minos ' + versions[Path(command[-1]).name] + '\n      sdk 27.0\n'
            with patch.object(packager.subprocess, 'check_output', side_effect=build_info):
                self.assertEqual(packager.minimum_system_version(app), '27.0')
            for name in versions: versions[name] = '11.0'
            with patch.object(packager.subprocess, 'check_output', side_effect=build_info):
                self.assertEqual(packager.minimum_system_version(app), '13.0')

    def test_release_metadata_is_shared_by_packager_and_backend(self):
        self.assertTrue(hasattr(packager,'app_info'), 'shared About/release metadata missing')
        import sys
        sys.path.insert(0,str(path.parents[1] / 'scripts'))
        import library
        info=packager.app_info()
        self.assertEqual(info['version'],library.VERSION)
        self.assertEqual(info['copyright'],'© 2026 Qiushan Huang')
        self.assertEqual(info['repository'],'https://github.com/QiushanHuang/FigNest')

    def test_native_settings_menu_contract(self):
        import sys
        if sys.platform != 'darwin': self.skipTest('AppKit is macOS-only')
        source=path.parent/'AppMenu.swift'
        self.assertTrue(source.exists(),'native Settings/About menu missing')
        import subprocess
        with tempfile.TemporaryDirectory() as d:
            binary=Path(d)/'menu-tests'
            subprocess.run(['/usr/bin/swiftc','-framework','AppKit',str(source),str(path.parent/'MenuTests.swift'),'-o',str(binary)],check=True)
            subprocess.run([str(binary)],check=True)

    def test_sync_rejects_a_missing_translation_before_changing_the_ui(self):
        with tempfile.TemporaryDirectory() as d:
            app = Path(d) / 'FigNest.app'
            target = app / 'Contents/Resources/backend/assets'
            target.mkdir(parents=True)
            (app / 'Contents/Info.plist').write_bytes(plistlib.dumps({
                'CFBundleIdentifier': 'local.joshua.tuxia', 'CFBundleShortVersionString': packager.app_info()['version']
            }))
            original = target / 'library.html'
            original.write_text('previous HTML')
            with patch.object(packager, 'UI_ASSETS', ('library.html', 'missing-i18n.js')):
                with patch.object(packager, 'run') as sign:
                    with self.assertRaisesRegex(RuntimeError, 'missing-i18n'):
                        packager.sync_ui(app)
                    sign.assert_not_called()
            self.assertEqual(original.read_text(), 'previous HTML')
            self.assertFalse((app / 'Contents/Resources/previous-ui').exists())

    def test_sync_updates_all_workspace_assets_and_preserves_previous(self):
        with tempfile.TemporaryDirectory() as d:
            app = Path(d) / 'FigNest.app'
            target = app / 'Contents/Resources/backend/assets'
            target.mkdir(parents=True)
            (app / 'Contents/Info.plist').write_bytes(plistlib.dumps({'CFBundleIdentifier':'local.joshua.tuxia','CFBundleShortVersionString':packager.app_info()['version']}))
            for name in ('library.html','workspace.js','workspace.css','workspace-core.js','viewer.html','logo.svg'):
                (target / name).write_text('previous '+name)
            with patch.object(packager, 'run'):
                packager.sync_ui(app)
            self.assertEqual((target / 'workspace.js').read_bytes(), (packager.SKILL / 'assets/workspace.js').read_bytes())
            for name in ('native-navigation.js','workspace-icons.js','i18n.js','workspace-text.js','messages.json'):
                self.assertEqual((target/name).read_bytes(), (packager.SKILL/'assets'/name).read_bytes())
            previous = list((app / 'Contents/Resources/previous-ui').rglob('workspace.js'))
            self.assertEqual(len(previous),1)
            self.assertEqual(previous[0].read_text(),'previous workspace.js')

    def test_sync_supports_pyinstaller_internal_assets_layout(self):
        with tempfile.TemporaryDirectory() as d:
            app=Path(d)/'FigNest.app'
            target=app/'Contents/Resources/backend/_internal/assets'
            target.mkdir(parents=True)
            (app/'Contents/Info.plist').write_bytes(plistlib.dumps({'CFBundleIdentifier':'local.joshua.tuxia','CFBundleShortVersionString':packager.app_info()['version']}))
            (target/'library.html').write_text('previous internal UI')
            with patch.object(packager,'run'):
                packager.sync_ui(app)
            self.assertEqual((target/'image-tools.js').read_bytes(),(packager.SKILL/'assets/image-tools.js').read_bytes())
            saved=list((app/'Contents/Resources/previous-ui').rglob('library.html'))
            self.assertEqual(saved[0].read_text(),'previous internal UI')

if __name__ == '__main__': unittest.main()
