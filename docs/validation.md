<a id="release-46"></a>

# FigNest 4.6.0 (16) · Language and release checks

[English release notes](releases/v4.6.0.md#english) · [中文更新说明](releases/v4.6.0.md#中文) · [Test commands](../CONTRIBUTING.md#validate)

The local checks used temporary stores and synthetic figures. The source, standalone HTML and Mac package have different entry points.

| Area | Verification |
| --- | --- |
| Language preference | New databases follow the system. Reopening a 4.5-style database without a language key retains Chinese without rewriting it. Manual overrides survive reopening. Rapid changes, a failed write and another client updating the preference are covered. |
| Workspace | Ran 225 state and size combinations in English, including 320 px width, landscape, four-image comparison and the settings panes. Checked interface labels, tooltips and visible overflow. Repeated the established Chinese workflow. |
| Editor | Verified retained text drafts, unsaved marks, undo, linked views, save conflicts and byte-identical PNG/JSON outputs across a switch. The active image receives the change. |
| Offline | Generated actual library and standalone galleries. Tested switching with filters, selection, help and linked views. Tested names equal to translated labels, long text, empty results, downloads and no external requests. Widths down to 320 px were checked in Chrome and WKWebView. |
| Recovery | Verified target-specific Chinese and English phrases, rejection of stale fingerprints and a reset when the display language changes. No operations targeted personal content. |
| Native | Compiled and exercised the Mac menus, keyboard equivalents, About and save/leave prompts. Only the bound main frame may update the native interface language. Finder names and system-owned controls remain under macOS control. |

The automated local run covered 93 Python tests, eight Node suites and four optional browser suites. CI runs Python and Node tests and checks the syntax of the optional browser scripts. These checks do not constitute full assistive-technology certification. Performance figures below describe 4.5 development workloads, not a separate speedup from localization.

---

<a id="preview-45"></a>

# Source preview checks · 4.5.0 (15)

Tested on Apple Silicon with synthetic data on December 26, 2026. See the [4.5 notes](releases/v4.5.0.md) for the results and [Contributing](../CONTRIBUTING.md) for the commands.

- **Automated checks.** The local run passed 83 Python tests and seven Node suites. Three optional Chrome suites exercised the live workspace, the editor and both offline export paths. CI runs the Python and Node suites and syntax-checks the optional browser scripts.
- **Interaction checks.** Fifty layout and state checks covered 15 viewport sizes, including 320 × 568, 568 × 320 and 1220 × 800. The browser test verified that an annotation made on the second image after returning from solo view left the first image at revision 0 and advanced the second to revision 1. A stale reference was rejected. An interrupted two-file attachment upload kept the first attachment and the note draft.
- **Mac preview.** The local preview bundle passed deep, strict ad-hoc signature verification. Fifteen packaged assets matched the source. The bundled backend returned the original test file byte for byte. The native window opened Settings with the search field focused. Two images went from 52% to 65% together and retained 65% after viewing one image alone and returning.
- **Scope.** All stores were isolated. The checks do not cover migration of a personal library, a full screen-reader audit, notarization, or other Macs. No new binary distribution is implied by the source checks.

## Measurement method

The baseline included asset navigation changes already present in the working copy before the workspace redesign. The sample sizes below describe the workloads, not limits or guaranteed speedups.

| Measurement | Setup |
| --- | --- |
| Selection and search | Chrome 158, 1320 × 820, 4,000 synthetic items. Five alternating pairs, 12 clicks and 11 search inputs per run. Selection measures the click handler through return. Search includes a synchronous layout read. |
| Four linked panes | Chrome 158, 1380 × 850. Each pane had 96 marks. The median of three runs measures cumulative main-thread task time for 32 inputs over eight animation-frame intervals. It does not measure the latency of a single gesture. |
| Offline search | 5,000 items, 200 groups, four alternating pairs. Each run used 48 inputs with the first 12 excluded from warm timings. The same queries returned the same counts. |
| Library state | Python 3.12.8 and SQLite 3.45.3. Warm up once and alternate order for seven pairs. The mixed library used 12 libraries, 4,800 items, 204 manual folders and 36 smart folders. Read CPU time excludes JSON encoding. All five state fixtures matched before the build metadata change. |
| Idle and active service | Sample the macOS per-process counters for two separate standalone services. Observe 30 seconds idle. In seven alternating pairs, each process then served five state requests over a 4,000-item dataset per round. Median attributed energy fell from 0.870 J to 0.638 J. These figures exclude the browser, display and other processes. |
| Large raster previews | Four interleaved prototype trials with 12 high-texture 2560 × 1600 PNGs. Each cold run started a fresh service. A new browser context reused the warm service cache. Timing includes image decode and two animation frames. Memory figures sum changes in the physical footprints of the service, Chrome renderers and GPU process, including a screenshot. Shared pages and other caching affect the estimate. |

**Trade-offs.** The 12-click workload used 36 layout passes instead of 25, while cumulative main-thread work fell from 1,749 ms to 42 ms. In the PNG trial, initial thumbnail generation took more time and energy than loading the original files. Reusing the cache was faster. Restarting the service or evicting the entry incurs the generation cost again. Browser measurements and process counters cannot predict native frame rate or battery life.

---

# Release acceptance — 4.4.0

Verified on macOS 27.0.1 / Apple Silicon on 2026-10-28.

- The live browser was checked with isolated synthetic libraries for initial import, search recovery, selection and folder membership, two-image comparison, annotation leave protection, light/dark appearance and narrow-window navigation. The offline snapshot was checked with one and multiple items.
- The packaged native candidate was opened against a separate synthetic store. Browsing, selection, comparison, the native Settings menu and the accessible name of linked views were checked. The final bundle's signature, version, minimum macOS version and ten bundled UI assets were verified.
- After installation, the existing database matched the pre-update backup across all tables; SQLite integrity and foreign-key checks passed. The previous app and a complete data-directory copy were retained for recovery.
- Locally, 69 Python tests and five Node suites passed. This focused check is not a full screen-reader certification or performance benchmark. The package is Apple Silicon / macOS 27+, ad-hoc signed and not Apple-notarized.

---

# Release acceptance — 4.3.0

Verified on macOS 27 / Apple Silicon on 2026-10-06 with isolated synthetic libraries, then the installed app was checked against an existing local store.

| Question | Evidence |
| --- | --- |
| Can people recover from a narrow or empty search? | Current scope, removable filters, clear-all and wider search retaining the query checked in the live browser. |
| Are selection actions reachable while scrolling? | Bottom dock, hidden-selection counts, view selected/return, retained keyboard focus and folder search/membership feedback checked. Same-viewport before/after screenshots inspected. |
| Can 2–4 images be compared without losing the group? | Adaptive/manual layout, nonzero pane dimensions, relative zoom/pan linking, active image and view alone/return checked. |
| Do observation tools remain available? | Shared toolbar with collapsed annotation panel; shortcuts/help; 390×844 layout checked and temporary viewport override reset. |
| Can marks be cleared and text drafts retained? | Clear/undo, drawing bounds, automatic panel expansion, default preference, unplaced-text close guard and Escape cancellation checked. |
| Is saving reliable and visible? | Focused-text ⌘S in the packaged Mac app, save-all, independent coordinates/save state, actual HTTP 409 conflict with retained edits, and inline leave-dialog error checked. |
| Do exports contain saved marks? | Native save dialog produced a valid marked PNG; offline HTML showed saved marks with snapshot state and no save controls. |
| Does the installed update retain data? | Consistent pre-update SQLite backup, all existing table records compared before/after, integrity and foreign-key checks passed; original image opened in the installed 4.3.0 app. |
| Is package compatibility stated accurately? | Bundled Mach-O requirements inspected; maximum is macOS 27.0. Info.plist and public docs corrected, app root re-signed, deep/strict verification passed. |

**69 Python tests** and **5 Node suites** passed locally, including native menu/download policy, deployment metadata, geometry, history, concurrency and UX rules. JavaScript syntax checks passed. CI runs the source suites on Linux and macOS; see the actual [workflow results](https://github.com/QiushanHuang/FigNest/actions/workflows/ci.yml).

The public binary is Apple Silicon / macOS 27+, ad-hoc signed and not Apple-notarized. Pixel measurements are not physical calibration; PNG export caps at 64 million pixels. Offline HTML remains read-only. Synthetic screenshots contain no personal library content. This is focused release acceptance, not a full accessibility certification or performance benchmark.

---

# Release acceptance — 4.1.0

Verified on macOS 27 / Apple Silicon on 2026-09-26. Acceptance follows user-visible outcomes, not just a test total.

| Question | Evidence |
| --- | --- |
| Can settings be found and reached consistently? | Visible toolbar and sidebar buttons, native FigNest menu, and Command-comma open the same four-tab settings UI. |
| Does the shortcut work while typing or reloading? | Actual packaged Mac app tested with search-field focus, repeated opening, and immediate Command-R then Command-comma. |
| Does reopening keep saved choices? | Isolated browser datastore checked after reload/reopening; SQLite stores display and import choices. |
| Can fast changes overwrite the final choice? | Deferred-request regression tests cover reverting an in-flight value and switching library ownership while a save is pending. |
| Is About information accurate? | Actual native About panel shows 4.1.0 (10), the new icon, Qiushan / @QiushanHuang and the configured copyright. |
| Does updating preserve an existing library? | Pre/post-update record comparison found no changes in image records, annotations, library records or existing export count; SQLite integrity and foreign-key checks passed. |
| Are public images safe to share? | Workspace/settings screenshots use generated demonstration figures. About screenshot contains public branding only. |

Local automated checks: **60 Python tests**, including compiled AppKit menu assertions and scoped service-stop checks; Node workspace-core, drop traversal and deferred settings suites; JavaScript syntax checks; native build and ad-hoc signature verification. Stop tests verify preserved data and rejection of a receipt pointing at another live store's PID. CI separately runs on Linux and macOS; see the actual [workflow results](https://github.com/QiushanHuang/FigNest/actions/workflows/ci.yml).

The release is not Apple-notarized. No Intel package, full document renderer, background filesystem watcher, cloud sync or semantic-image similarity system is claimed. Generic files are stored and downloadable; supported image formats preview directly. Offline HTML is a snapshot rather than a live editor.
