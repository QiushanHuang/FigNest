"""Build a local macOS application with a bundled Python backend and WebKit window."""
import argparse
from datetime import datetime, timezone
import json
from importlib.metadata import distribution
import os
from pathlib import Path
import plistlib
import re
import shutil
import subprocess
import sys
import tempfile

SKILL = Path(__file__).resolve().parents[1]
UI_ASSETS = (
    'library.html', 'workspace.css', 'workspace.js', 'workspace-core.js', 'workspace-icons.js',
    'i18n.js', 'workspace-text.js', 'messages.json', 'native-navigation.js', 'settings.js',
    'viewer.html', 'logo.svg', 'icon.png', 'app-info.json', 'image-tools-core.js',
    'image-tools.js', 'image-tools.css',
)


def app_info():
    return json.loads((SKILL / 'assets/app-info.json').read_text())


def run(command):
    subprocess.run(command, check=True)


def minimum_system_version(app, floor='13.0'):
    """Include the deployment requirements of Python and every bundled dylib."""
    versions = [floor]
    magic = {b'\xcf\xfa\xed\xfe', b'\xfe\xed\xfa\xcf', b'\xce\xfa\xed\xfe',
             b'\xfe\xed\xfa\xce', b'\xca\xfe\xba\xbe', b'\xbe\xba\xfe\xca',
             b'\xca\xfe\xba\xbf', b'\xbf\xba\xfe\xca'}
    for binary in Path(app).rglob('*'):
        if not binary.is_file() or binary.is_symlink():
            continue
        with binary.open('rb') as file:
            if file.read(4) not in magic:
                continue
        info = subprocess.check_output(['xcrun', 'vtool', '-show-build', str(binary)], text=True)
        for block in re.split(r'Load command \d+', info):
            field = 'minos' if 'LC_BUILD_VERSION' in block else 'version' if 'LC_VERSION_MIN_MACOSX' in block else None
            if field:
                value = re.search(r'^\s*' + field + r'\s+(\d+(?:\.\d+)+)\s*$', block, re.M)
                if value:
                    versions.append(value.group(1))
    return max(versions, key=lambda value: tuple(int(part) for part in value.split('.')))


def sync_ui(output):
    output = Path(output).expanduser().resolve()
    info = output / 'Contents/Info.plist'
    if not info.is_file() or plistlib.loads(info.read_bytes()).get('CFBundleIdentifier') != 'local.joshua.tuxia':
        raise RuntimeError('UI sync requires the installed 图匣 application')
    if plistlib.loads(info.read_bytes()).get('CFBundleShortVersionString') != app_info()['version']:
        raise RuntimeError('Version changes require a full backend build before UI-only updates')
    backend = output / 'Contents/Resources/backend'
    target = next((folder for folder in (backend / 'assets', backend / '_internal/assets')
                   if (folder / 'library.html').is_file()), None)
    if target is None:
        raise RuntimeError('installed HTML asset is missing')
    missing = [name for name in UI_ASSETS if not (SKILL / 'assets' / name).is_file()]
    if missing:
        raise RuntimeError('Incomplete UI source package: ' + ', '.join(missing))
    history = output / 'Contents/Resources/previous-ui'
    history.mkdir(exist_ok=True)
    previous = history / datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%f')
    previous.mkdir()
    for name in UI_ASSETS:
        if (target / name).exists():
            shutil.copy2(target / name, previous / name)
        shutil.copy2(SKILL / 'assets' / name, target / name)
    run(['/usr/bin/codesign', '--force', '--deep', '--sign', '-', str(output)])
    run(['/usr/bin/codesign', '--verify', '--deep', '--strict', str(output)])
    print(json.dumps({'application': str(output), 'previous_ui': str(previous), 'current_ui': str(target)}, ensure_ascii=False))


def preview_info(info):
    # Opening a local preview must not capture links meant for the regular app.
    info = {**info, 'CFBundleIdentifier':'local.joshua.tuxia.preview',
            'CFBundleDisplayName':'图匣预览', 'CFBundleName':'FigNest Preview', 'FigNestPreview':True}
    info.pop('CFBundleURLTypes', None)
    info.pop('FigNestExactNavigationVersion', None)
    return info


def bundle_localizations(resources, info, preview):
    """The OS chooses the display name. The window uses the library language."""
    display_names = {
        'en': 'FigNest Preview' if preview else 'FigNest',
        'zh-Hans': '图匣预览' if preview else 'FigNest · 图匣',
    }
    # Let Finder compare the nonlocalized name to the original on-disk
    # bundle name before consulting the per-language display names.
    if not preview:
        info['CFBundleDisplayName'] = '图匣'
    info['CFBundleDevelopmentRegion'] = 'en'
    info['CFBundleLocalizations'] = list(display_names)
    for language, display in display_names.items():
        folder = resources / (language + '.lproj')
        folder.mkdir(exist_ok=True)
        strings = {'CFBundleDisplayName': display}
        (folder / 'InfoPlist.strings').write_bytes(plistlib.dumps(strings, fmt=plistlib.FMT_BINARY))


def runtime_licenses():
    pyinstaller = distribution('pyinstaller')
    python = sys.version.split()[0]
    candidates = [Path(os.__file__).parent / 'LICENSE.txt', Path(sys.base_prefix) / 'LICENSE',
                  SKILL / 'assets/licenses' / f'Python-{python}-LICENSE.txt']
    psf = next((p for p in candidates if p.is_file()), None)
    copies = [Path(pyinstaller.locate_file(f)) for f in pyinstaller.files or () if f.name == 'COPYING.txt']
    copies.append(SKILL / 'assets/licenses' / f'PyInstaller-{pyinstaller.version}-COPYING.txt')
    copying = next((p for p in copies if p.is_file()), None)
    if not psf or not copying:
        raise RuntimeError(f'Could not find the matching licenses for Python {python} and PyInstaller {pyinstaller.version}')
    return psf, copying, pyinstaller.version


def write_runtime(resources, release, preview):
    """Include the build interpreter's licenses and inventory in both variants."""
    import decimal
    import pyexpat
    import sqlite3
    import ssl
    psf, copying, bootloader = runtime_licenses()
    shutil.copy2(psf, resources / 'PYTHON-LICENSE.txt')
    licenses = resources / 'assets/licenses'
    licenses.mkdir(exist_ok=True, parents=True)
    loader_notice = f'PyInstaller-{bootloader}-COPYING.txt'
    shutil.copy2(copying, licenses / loader_notice)
    variant = 'preview' if preview else 'macOS'
    default = '~/Pictures/FigNest Preview' if preview else '~/Pictures/ImageCollectionViewer'
    libraries = sorted({p.name for p in (resources / 'backend').rglob('*.dylib') if p.is_file()})
    lines = [
        f"FigNest {variant} {release['version']} ({release['build']})",
        'Runtime versions on the build host / 构建时运行环境',
        f'Python {sys.version.split()[0]} (PYTHON-LICENSE.txt)',
        f'PyInstaller {bootloader} (assets/licenses/{loader_notice})',
        ssl.OPENSSL_VERSION,
        f'SQLite {sqlite3.sqlite_version}',
        f'Expat {pyexpat.EXPAT_VERSION}',
        f'mpdecimal {decimal.__libmpdec_version__}',
        f'Default library / 默认图库    {default}',
        'Bundled dynamic libraries / 随包动态库',
        *libraries,
        'THIRD_PARTY_NOTICES.md',
    ]
    runtime = resources / ('PREVIEW_RUNTIME.txt' if preview else 'LOCAL_RUNTIME.txt')
    runtime.write_text('\n'.join(lines) + '\n', encoding='utf-8')


def build(output, replace=False, preview=False):
    stage = Path(tempfile.mkdtemp(prefix='image-viewer-app-build-')).resolve()
    dist = stage / 'dist'
    work = stage / 'work'
    app = stage / '图匣.app'
    app_macos = app / 'Contents/MacOS'
    app_resources = app / 'Contents/Resources'
    app_macos.mkdir(parents=True)
    app_resources.mkdir(parents=True)
    python = Path(sys.executable)
    if not python.is_file():
        raise RuntimeError('Run this builder with Python 3.10+ and PyInstaller installed')
    run([str(python), '-m', 'PyInstaller', '--noconfirm', '--onedir', '--name', 'library-backend',
         '--distpath', str(dist), '--workpath', str(work), '--specpath', str(stage),
         '--add-data', str(SKILL / 'assets') + ':assets', str(SKILL / 'scripts/library.py')])
    shutil.copytree(dist / 'library-backend', app_resources / 'backend', symlinks=True)
    for link in (app_resources / 'backend').rglob('*'):
        if link.is_symlink() and not link.resolve().is_relative_to(app_resources / 'backend'):
            raise RuntimeError('Standalone backend contains an external symlink: ' + str(link))
    run(['/usr/bin/swiftc', '-target', 'arm64-apple-macosx13.0', '-framework', 'AppKit', '-framework', 'WebKit',
         str(SKILL / 'native/AppMenu.swift'), str(SKILL / 'native/ImageToolPolicy.swift'), str(SKILL / 'native/MacViewer.swift'), '-o', str(app_macos / '图匣')])
    iconset = stage / 'AppIcon.iconset'
    iconset.mkdir()
    for side in (16, 32, 128, 256, 512):
        run(['/usr/bin/sips', '-z', str(side), str(side), str(SKILL / 'assets/icon.png'),
             '--out', str(iconset / f'icon_{side}x{side}.png')])
        run(['/usr/bin/sips', '-z', str(side * 2), str(side * 2), str(SKILL / 'assets/icon.png'),
             '--out', str(iconset / f'icon_{side}x{side}@2x.png')])
    run(['/usr/bin/iconutil', '-c', 'icns', str(iconset), '-o', str(app_resources / 'AppIcon.icns')])
    release = app_info()
    notices = SKILL / 'THIRD_PARTY_NOTICES.md'
    if notices.is_file():
        shutil.copy2(notices, app_resources / notices.name)
        shutil.copytree(SKILL / 'assets/licenses', app_resources / 'assets/licenses')
    info = {'CFBundleName': release['name'],
            'CFBundleExecutable': '图匣', 'CFBundleIdentifier': 'local.joshua.tuxia',
            'CFBundleIconFile': 'AppIcon', 'CFBundlePackageType': 'APPL', 'CFBundleShortVersionString': release['version'],
            'CFBundleVersion': release['build'], 'NSHumanReadableCopyright': release['copyright'],
            'FigNestRepositoryURL': release['repository'], 'LSMinimumSystemVersion': minimum_system_version(app),
            'NSHighResolutionCapable': True,
            'CFBundleURLTypes': [{'CFBundleURLName': 'FigNest exact asset', 'CFBundleURLSchemes': ['fignest']}],
            'FigNestExactNavigationVersion': 1}
    if preview:
        info = preview_info(info)
    bundle_localizations(app_resources, info, preview)
    write_runtime(app_resources, release, preview)
    with (app / 'Contents/Info.plist').open('wb') as file:
        plistlib.dump(info, file)
    run(['/usr/bin/codesign', '--force', '--deep', '--sign', '-', str(app)])
    run(['/usr/bin/codesign', '--verify', '--deep', '--strict', str(app)])
    output = Path(output).expanduser().resolve()
    previous = None
    if output.exists():
        if not replace:
            raise RuntimeError('Application destination exists; use --replace to preserve it as a versioned backup')
        old_info = output / 'Contents/Info.plist'
        if not old_info.is_file() or plistlib.loads(old_info.read_bytes()).get('CFBundleIdentifier') != info['CFBundleIdentifier']:
            raise RuntimeError('Application destination belongs to a different app; choose another path')
        previous = output.with_name(output.stem + '-backup-' + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S') + '.app')
        if previous.exists():
            raise RuntimeError('Backup destination already exists; retry later')
        output.rename(previous)
    output.parent.mkdir(parents=True, exist_ok=True)
    shutil.copytree(app, output, symlinks=True)
    print(json.dumps({'application': str(output), 'previous_application': str(previous) if previous else None, 'build_stage': str(stage),
                      'backend': str(output / 'Contents/Resources/backend/library-backend'),
                      'signed': 'ad hoc local signature', 'notarized': False}, ensure_ascii=False))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', required=True)
    parser.add_argument('--replace', action='store_true')
    variants = parser.add_mutually_exclusive_group()
    variants.add_argument('--sync-ui', action='store_true')
    variants.add_argument('--preview', action='store_true', help='Isolated preview app and library without URL registration')
    args = parser.parse_args()
    if args.sync_ui:
        sync_ui(args.output)
    else:
        build(args.output, args.replace, args.preview)
