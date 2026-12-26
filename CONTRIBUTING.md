# Develop FigNest

The runtime backend uses Python 3.10+ and the standard library. The live interface is plain HTML/CSS/JavaScript; the Mac wrapper uses AppKit and WKWebView.

| Path | Responsibility |
| --- | --- |
| `scripts/library.py` | SQLite store, loopback API, CLI, import/export |
| `scripts/thumbnails.py` | Optional Image I/O previews and per-service in-memory cache |
| `assets/workspace-icons.js` | Local line icons for navigation and controls |
| `assets/i18n.js`, `workspace-text.js`, `messages.json` | Shared locale, workspace copy and translated diagnostics |
| `scripts/command_language.py` | Bilingual command-line help and diagnostics |
| `assets/workspace-core.js` | Pure selection/filtering behavior |
| `assets/workspace.js`, `settings.js` | Browser interaction and settings |
| `assets/library.html`, `workspace.css` | Application shell and styling |
| `assets/image-tools*.js`, `image-tools.css`, `scripts/markup.py` | Original-pixel geometry, image editor, document validation and revision checks |
| `assets/viewer.html` | Standalone offline viewer with read-only saved marks |
| `native/` | Mac menu, window, About panel and app builder |
| `tests/` | Synthetic regression suites; use temporary stores |

## Validate

```sh
python3 -m unittest discover -s tests -p 'test_*.py'
node tests/test_workspace.js
node tests/test_i18n.js
node tests/test_image_tools.js
node tests/test_ux.js
node tests/test_settings.js
node tests/test_drop.js
node tests/test_native_navigation.js
node tests/test_offline_viewer.js
```

The optional browser suites use an existing Playwright module and local Chrome. They run with synthetic fixtures. The workspace test starts a temporary loopback service.

```sh
node tests/browser_workspace.cjs
node tests/browser_language.cjs
node tests/browser_image_tools.cjs
node tests/browser_offline_viewer.cjs
```

Use `python3 native/build_app.py --preview --output dist/FigNest-Preview.app` for an isolated build. It uses a distinct bundle identifier, omits URL registration, and defaults to `~/Pictures/FigNest Preview`. An explicit `FIGNEST_DATA_DIR` overrides that default. Point it only at a test directory during validation. Build a complete application for backend changes.

Native menu checks run on macOS. Before a release, verify the actual packaged App, settings with text-field focus, persistence after reopening, Finder reveal, mixed-file import, comparison, and offline export. Keep tests separate from a personal library.

Version/build/ownership data live in `assets/app-info.json`. Build with a Python environment containing PyInstaller and Xcode Command Line Tools. The builder derives the minimum macOS version from every bundled Mach-O binary, so the native deployment target alone does not promise runtime compatibility. Keep third-party notices current with the actual packaged runtime. The builder uses system `sips`, `iconutil` and `codesign`; no third-party image converter is required.

Keep source files read-only during organization. Preserve database migrations, backup paths and exact import identities. General files must never be injected into the page as active HTML. Network access is loopback-only; retain the Host, Origin and token checks.

## Localization

The supported preference values are `system`, `en` and `zh-CN`. Resolve them through the shared locale. Use `tr` for workspace labels and `pair` with named placeholders for complete sentences. Bind only the original template. Never search and replace content in the rendered library, move focus out of text drafts, rewrite a query to its translated label or send new user content as a system string. Add browser coverage for both languages and a user value with the same text as a translated label.

## Documentation

Keep English and Chinese in one README with `#english` and `#中文` anchors and a logo in both sections. Write about user scenarios, actions and outcomes. Use synthetic data for public screenshots; never commit library databases, user images, private paths, credentials or local verification receipts.
