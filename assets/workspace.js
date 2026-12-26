'use strict';
const $ = id => document.getElementById(id);
const el = (tag, value, cls) => {
  const n = document.createElement(tag);
  if (value !== undefined) n.textContent = value;
  if (cls) n.className = cls;
  return n;
};
const core = FigNestCore;
let db = {
    libraries: [],
    images: [],
    groups: [],
    folders: [],
    exports: [],
    imports: [],
    attachments: [],
    trash: {},
    preferences: {},
  },
  view = { mode: 'home', library: '', folder: '', search: '', kind: '', group: '', filters: {}, page: 1 },
  selected = new Set(),
  anchor = '',
  inspected = '',
  collapsed = new Set(),
  filtersOpen = false,
  inspectorFlyout = false,
  mobileNavOpen = false,
  toastTimer;
let folderEdit = null,
  organizeIds = [],
  renameTarget = null,
  tagIds = [],
  noteTarget = null,
  deleteTargets = [],
  purgeTarget = null,
  uploadFiles = [],
  busyImport = false,
  busyNote = false,
  previewRows = [];
let imageEditors = [],
  activeImageEditor = null,
  pendingViewerAction = null;
let focusedCardID = '',
  selectionReturn = null,
  organizeBusy = false;
let comparisonContext = null,
  previewScope = [],
  comparisonReturn = [],
  comparisonReturnLayout = 'auto',
  viewerButtons = new Map(),
  savingAll = false;
function guardViewer(action) {
  if (imageEditors.some(e => e.dirty())) {
    pendingViewerAction = action;
    $('markup-leave-error').hidden = true;
    $('markup-leave-error').textContent = '';
    if (!$('markup-leave').open) $('markup-leave').showModal();
    return;
  }
  action();
}
function disposeImageEditors() {
  imageEditors.forEach(e => e.dispose());
  imageEditors = [];
  activeImageEditor = null;
}
window.figNestImageEdits = {
  dirty: () => imageEditors.some(e => e.dirty()),
  discard: disposeImageEditors,
  save: async () => {
    for (const e of imageEditors) await e.save();
    return !imageEditors.some(e => e.dirty());
  },
};
const { tr } = FigNestText;
const i18n = FigNestI18n;
const { pair, fieldLabel } = i18n;
const kinds = {
  get image() {
    return tr('图片');
  },
  get document() {
    return tr('文档');
  },
  get video() {
    return tr('视频');
  },
  get audio() {
    return tr('音频');
  },
  get file() {
    return tr('其他文件');
  },
};
const localizeTemplate = FigNestText.bindTemplate(document);
const initialLanguage = document.documentElement.dataset.language;
i18n.setLanguage(i18n.valid(initialLanguage) ? initialLanguage : 'system');
localizeTemplate();
const icon = window.figNestIcon;
for (const control of document.querySelectorAll('[data-icon]')) control.prepend(icon(control.dataset.icon));
function tool(name, title, fn, cls = '', showLabel = false) {
  const b = button('', fn, 'tool ' + cls);
  b.append(icon(name));
  if (showLabel) b.append(el('span', title));
  b.title = title;
  b.setAttribute('aria-label', title);
  return b;
}
function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}
function setAttr(node, key, value) {
  if (node.getAttribute(key) !== String(value)) node.setAttribute(key, String(value));
}
let index = core.createBrowseIndex(db),
  loadVersion = 0,
  preferencesQueue = Promise.resolve();
// A locale change is a presentation update. Never rewrite the library values used by
// filters or recreate the image editors (including pending text and undo histories).
let languageVersion = 0,
  languagePending = 0,
  applyingSnapshot = false,
  nativeLanguage,
  automaticGroups = new Set();
let confirmedLanguage = i18n.preference;
const colon = () => pair('：', ': ');
function quantity(n, unit, one, many = one + 's') {
  return String(n) + ' ' + pair(unit, n === 1 ? one : many);
}
const assetCount = n => quantity(n, '份素材', 'asset');
const libraryCount = n => quantity(n, '个图库', 'library', 'libraries');
const itemCount = n => quantity(n, '项', 'item');
const comparisonTitle = n => pair('{n} 图对比', 'Compare {n} images', { n });
const isAutomaticGroup = core.isAutomaticGroup;
function groupName(row) {
  return isAutomaticGroup(row) ? pair('未分组', 'Ungrouped') : row.group;
}
function groupLabel(name, lid = view.library) {
  const auto = lid ? automaticGroups.has(lid) : automaticGroups.size > 0;
  return name === '未分组' && auto ? pair('未分组', 'Ungrouped') : name;
}
function sourceLabel(row) {
  return row.root_id === 'browser' && row.root_label === '页面导入' ? pair('页面导入', 'Browser import') : row.root_label;
}
function syncLanguageInputs() {
  for (const id of ['setting-language', 'language', 'viewer-language']) $(id).value = i18n.preference;
  for (const id of ['language-code', 'viewer-language-code']) setText($(id), pair('中', 'EN'));
  const handler = window.webkit?.messageHandlers?.figNestLanguage;
  if (db.version && handler && nativeLanguage !== i18n.language) {
    handler.postMessage(i18n.language);
    nativeLanguage = i18n.language;
  }
}
function applyLoadedLanguage(atStart, refresh = false) {
  if (!languagePending && atStart === languageVersion) {
    const value = db.preferences.language;
    confirmedLanguage = i18n.valid(value) ? value : 'system';
    applyingSnapshot = !refresh;
    try {
      i18n.setLanguage(confirmedLanguage);
    } finally {
      applyingSnapshot = false;
    }
  } else db.preferences.language = confirmedLanguage;
  syncLanguageInputs();
}
function chooseLanguage(value) {
  if (!i18n.valid(value) || value === i18n.preference) return Promise.resolve();
  const generation = ++languageVersion;
  languagePending++;
  i18n.setLanguage(value);
  const task = preference({ language: value });
  return task
    .then(
      () => {
        confirmedLanguage = db.preferences.language;
      },
      error => {
        if (generation === languageVersion) {
          i18n.setLanguage(confirmedLanguage);
          db.preferences.language = confirmedLanguage;
          syncLanguageInputs();
        }
        throw error;
      }
    )
    .finally(() => {
      languagePending--;
    });
}
// Other clients share the store, but never require a background polling timer.
let focusRequest = 0;
async function refreshLanguageOnFocus() {
  if (!db.version || languagePending || document.hidden) return;
  const atStart = languageVersion,
    request = ++focusRequest;
  try {
    const { language } = await api('language');
    if (request !== focusRequest || atStart !== languageVersion || languagePending || !i18n.valid(language)) return;
    confirmedLanguage = db.preferences.language = language;
    i18n.setLanguage(language);
  } catch {
    /* A disconnected service is reported by the next explicit library action. */
  }
}
let languageUpdateFrame = null;
function scheduleLanguageCheck() {
  if (!document.hidden && languageUpdateFrame === null)
    languageUpdateFrame = requestAnimationFrame(() => {
      languageUpdateFrame = null;
      refreshLanguageOnFocus();
    });
}
window.addEventListener('focus', scheduleLanguageCheck);
document.addEventListener('visibilitychange', scheduleLanguageCheck);
for (const id of ['language', 'viewer-language'])
  $(id).onchange = e => {
    chooseLanguage(e.target.value).catch(error => toast(i18n.error(error), true));
  };
function translateViewer() {
  $('viewer-layout').title = tr('自动按图片比例选择布局，也可以手动指定列数。');
  $('viewer-link-label').title = tr('按图片相对位置和放大倍数联动；像素测距仍按各自图片计算。');
  if (!$('viewer').open || !previewRows.length) return;
  const many = previewRows.length > 1;
  const title = many ? comparisonTitle(previewRows.length) : previewRows[0].title;
  setText($('viewer-title'), title);
  $('viewer-title').title = title;
  const original = $('viewer-size').dataset.original === 'true';
  setText(
    $('viewer-size'),
    many ? (original ? tr('全部适应窗口') : tr('全部原始尺寸')) : original ? tr('适应窗口') : tr('原始尺寸')
  );
  setText($('viewer-fullscreen'), $('viewer').classList.contains('fill-window') ? tr('恢复窗口') : tr('铺满窗口'));
  for (const option of $('viewer-layout').options) {
    setText(
      option,
      option.value === 'auto' ? tr('自动布局') : option.value === '2' && previewRows.length > 2 ? tr('两列') : tr('一行')
    );
  }
  for (const [i, panel] of [...$('viewer-grid').children].entries()) {
    const row = previewRows[i];
    if (many) {
      setText(panel.querySelector('.panel-current'), tr('当前操作'));
      setText(panel.querySelector('.panel-heading button'), tr('单独查看'));
    }
    const path = panel.querySelector('.viewer-source span');
    setText(path, groupName(row) + ' · ' + row.relative_path);
    path.title = path.textContent;
    setText(panel.querySelector('.viewer-source a'), tr('原文件'));
    if (!core.isImage(row)) {
      setText(panel.querySelector('p'), tr('此格式可下载或在 Finder 打开。'));
      setText(panel.querySelector('.generic-file small'), kinds[row.asset_kind] || tr('文件'));
    }
  }
  buildViewerTools();
  updateViewerState();
  const failure = $('markup-leave-error');
  if (!failure.hidden && failure.lastError)
    setText(failure, failure.lastError.localizedMessage?.() ?? i18n.error(failure.lastError));
}
function translateOpenForms() {
  const first = (id, text) => {
    const option = $(id).options[0];
    if (option && option.value === '') setText(option, text);
  };
  first('setting-folder', tr('不指定'));
  if ($('folder-dialog').open) {
    setText(
      $('folder-title'),
      folderEdit.kind === 'smart'
        ? folderEdit.id
          ? tr('编辑智能文件夹')
          : tr('新建智能文件夹')
        : folderEdit.id
          ? tr('编辑文件夹')
          : tr('新建文件夹')
    );
    first('folder-parent', tr('顶层'));
    first('smart-library', tr('全部图库'));
    showInheritedQuery(folderEdit.query);
  }
  if ($('tags-dialog').open)
    setText(
      $('tags-title'),
      tagIds.length > 1 ? pair('编辑 {n} 份素材的标签', 'Edit tags for {n} assets', { n: tagIds.length }) : tr('编辑标签')
    );
  if ($('note-dialog').open) {
    if (noteTarget.group) setText($('note-title'), groupLabel(noteTarget.group.name, noteTarget.group.library_id));
    renderAttachments();
    if (busyNote) setNoteBusy(true);
    renderAttachmentProgress();
  }
  if ($('organize-dialog').open) {
    renderOrganize();
    refreshOrganizeStatus();
  }
  if ($('delete-dialog').open) refreshDelete(deleteTargets);
  if ($('purge-dialog').open) refreshPurge();
  if ($('import-dialog').open) {
    first('import-target', tr('新建图库'));
    first('import-folder', tr('不指定'));
    if ($('import-name').dataset.defaultName) $('import-name').value = tr('新图库');
    showFileSummary(uploadFiles);
    refreshImportProgress();
  }
  if ($('export-dialog').open) {
    first('export-library', tr('全部图库'));
    first('export-folder', tr('全部文件夹'));
    exportCount(true);
    renderExportResult();
  }
  if ($('settings-dialog').open) window.figNestRefreshSettingsText?.();
}
window.addEventListener('fignest:language', event => {
  syncLanguageInputs();
  if (event.detail.previous === i18n.language) return;
  localizeTemplate();
  if (!$('context-menu').hidden) closeMenu();
  $('toast').hidden = true;
  $('inspector')._snapshot = null;
  if (db.version && !applyingSnapshot) {
    const main = $('main'),
      scroll = main.scrollTop;
    const fromCard = document.activeElement?.closest('.asset-card')?.dataset.id;
    render();
    main.scrollTop = scroll;
    if (fromCard) focusAsset(fromCard);
  }
  translateViewer();
  translateOpenForms();
});
syncLanguageInputs();

const image = id => index.byID.get(id),
  lib = id => index.byLibrary.get(id),
  folder = id => index.byFolder.get(id);
const dates = s => (s ? new Date(s).toLocaleString(i18n.language) : '');
const bytes = n => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : n >= 1024 ? (n / 1024).toFixed(0) + ' KB' : n + ' B');
const tags = s => [
  ...new Set(
    s
      .split(/[,，\n]/)
      .map(s => s.trim())
      .filter(Boolean)
  ),
];
function toast(message, error = false) {
  const n = $('toast'),
    dialog = document.activeElement?.closest('dialog[open]') || [...document.querySelectorAll('dialog[open]')].at(-1);
  (dialog || document.body).append(n);
  n.textContent = message;
  n.className = 'toast' + (error ? ' error' : '');
  n.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (n.hidden = true), error ? 13000 : 4500);
}
async function api(path, body) {
  const response = await fetch('/api/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Viewer-Token': viewerToken },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(error => {
    throw i18n.localizedError(error);
  });
  const r = await response.json().catch(() => {
    throw i18n.localizedError('invalid server response');
  });
  if (!response.ok) throw i18n.localizedError(r.error || tr('请求失败'));
  return r;
}
function button(title, fn, cls) {
  const b = el('button', title, cls);
  b.onclick = async e => {
    try {
      await fn(e);
    } catch (error) {
      toast(error.localizedMessage?.() ?? i18n.error(error), true);
    }
  };
  return b;
}
function link(title, url, download) {
  const a = el('a', title);
  a.href = url;
  if (download) a.download = download;
  else {
    a.target = '_blank';
    a.rel = 'noopener';
  }
  return a;
}
function options(select, items, value = '') {
  const list = document.createDocumentFragment();
  for (const [id, label] of items) {
    const op = el('option', label);
    op.value = id;
    list.append(op);
  }
  select.replaceChildren(list);
  select.value = value;
}
function manualOptions(exclude = '') {
  const forbidden = exclude ? core.descendants(db.folders, exclude) : new Set();
  return db.folders
    .filter(f => f.kind === 'manual' && !forbidden.has(f.id))
    .sort((a, b) => a.path.localeCompare(b.path))
    .map(f => [f.id, f.path]);
}
function validScope(v) {
  return (!v.folder || folder(v.folder)) && (!v.library || lib(v.library)) && (!v.onlySelected || selected.size);
}
async function load() {
  const request = ++loadVersion,
    languageAtStart = languageVersion;
  const next = await api('state');
  if (request !== loadVersion) return;
  db = next;
  applyLoadedLanguage(languageAtStart);
  index = core.createBrowseIndex(db);
  automaticGroups = new Set(db.images.filter(isAutomaticGroup).map(r => r.library_id));
  for (const row of db.images) if (row.group === '未分组' && !isAutomaticGroup(row)) automaticGroups.delete(row.library_id);
  lastResults = matchingIDs = null;
  selected = new Set([...selected].filter(id => image(id)));
  if (!image(inspected)) inspected = '';
  if (!image(anchor)) anchor = '';
  if (!validScope(view)) {
    const restore = view.onlySelected && selectionReturn && validScope(selectionReturn.view);
    view = restore ? selectionReturn.view : newView('home');
    selectionReturn = null;
    inspectorFlyout = false;
    $('global-search').value = view.search;
  }
  render();
}
async function mutate(path, body) {
  const result = await api(path, body);
  await load();
  return result;
}
function preference(patch) {
  // Serialize toolbar toggles and settings edits so a slow earlier reply cannot
  // replace the newest choice. Style-only changes never rebuild the grid.
  const task = preferencesQueue.then(async () => {
    db.preferences = await api('preferences', patch);
    if (!('language' in patch) && !languagePending) applyLoadedLanguage(languageVersion, true);
    const prefs = db.preferences;
    if ('annotation_expanded' in patch) imageEditors.forEach(e => e.setDefaultExpanded(prefs.annotation_expanded));
    applyAppearance();
    if ('inspector' in patch) syncPanels();
    if ('layout' in patch || 'sort' in patch || 'thumbnail' in patch) {
      syncDisplayControls();
      if ('sort' in patch) {
        view.page = 1;
        renderGrid();
        $('main').scrollTop = 0;
      }
    }
  });
  preferencesQueue = task.catch(() => {
    applyAppearance();
    syncDisplayControls();
  });
  return task;
}
function applyAppearance() {
  document.body.classList.toggle('dark', db.preferences.theme === 'dark');
  document.documentElement.style.setProperty('--thumb', (db.preferences.thumbnail || 260) + 'px');
}
function newView(mode, library = '', folderId = '') {
  return { mode, library, folder: folderId, search: '', kind: '', group: '', tag: '', filters: {}, page: 1 };
}
const previousViews = [],
  nextViews = [];
let sidebarClosed = false;
function locationState() {
  return { view: { ...view, filters: { ...view.filters } }, scroll: $('main').scrollTop, focus: focusedCardID, filtersOpen };
}
function pushLocation() {
  if (view.onlySelected && selectionReturn) previousViews.push(selectionReturn);
  else previousViews.push(locationState());
  if (previousViews.length > 40) previousViews.shift();
  nextViews.length = 0;
}
function restoreLocation(state) {
  view = validScope(state.view) ? state.view : newView('all');
  focusedCardID = state.focus || '';
  filtersOpen = !!state.filtersOpen;
  selectionReturn = null;
  inspected = '';
  inspectorFlyout = mobileNavOpen = false;
  $('global-search').value = view.search;
  render();
  $('main').scrollTop = state.scroll;
}
function travel(back) {
  const from = back ? previousViews : nextViews,
    to = back ? nextViews : previousViews;
  if (view.onlySelected && back) {
    toggleSelectedView();
    return;
  }
  if (!from.length) return;
  to.push(locationState());
  restoreLocation(from.pop());
}
function go(mode, library = '', folderId = '', group = '') {
  const focusNav = mobileNavOpen && $('navigation').contains(document.activeElement);
  if (
    mode !== view.mode ||
    library !== view.library ||
    folderId !== view.folder ||
    group !== view.group ||
    view.onlySelected ||
    view.page > 1 ||
    core.activeFilters(view).length
  )
    pushLocation();
  mobileNavOpen = inspectorFlyout = filtersOpen = false;
  selectionReturn = null;
  view = { ...newView(mode, library, folderId), group };
  inspected = '';
  focusedCardID = '';
  $('global-search').value = '';
  render();
  $('main').scrollTop = 0;
  if (focusNav) $('mobile-nav-toggle').focus();
}
function headline(title, sub = '') {
  const h = el('div', undefined, 'heading'),
    left = el('div'),
    heading = el('h2', title);
  heading.title = title;
  left.append(heading);
  if (sub) left.append(el('div', sub, 'subheading'));
  h.append(left);
  return h;
}
function empty(title, action) {
  const e = el('div', undefined, 'empty');
  e.append(el('strong', title));
  if (action) {
    const a = el('div', undefined, 'actions');
    a.append(action);
    e.append(a);
  }
  return e;
}
function browseScope() {
  return view.onlySelected
    ? tr('已选素材')
    : view.folder
      ? tr('文件夹') + ' · ' + (folder(view.folder)?.path || '')
      : view.library
        ? tr('图库') + ' · ' + (lib(view.library)?.name || '')
        : { favorites: tr('收藏'), hidden: tr('已隐藏'), unfiled: tr('未分类'), duplicates: tr('重复内容') }[view.mode] ||
          tr('全部素材');
}
function updateSearchScope() {
  const input = $('global-search');
  const scope = browseScope();
  const target = view.folder ? folder(view.folder)?.name : view.library ? lib(view.library)?.name : '';
  input.placeholder =
    i18n.language === 'en' ? (target ? 'Search ' + target : 'Search assets, tags and notes') : '搜索' + scope + '、标签和备注';
  input.title = pair('在{scope}中搜索', 'Search within {scope}', { scope: target || scope });
}
function clearBrowseFilters() {
  view = { ...view, search: '', kind: '', group: '', tag: '', filters: {}, page: 1 };
  $('global-search').value = '';
  render();
  $('main').scrollTop = 0;
}
function searchAllAssets() {
  pushLocation();
  view = core.widenSearch(view);
  selectionReturn = null;
  render();
  $('main').scrollTop = 0;
}
function renderBrowseSummary(rows) {
  const summary = $('browse-summary');
  if (!summary) return;
  summary.replaceChildren();
  setText($('result-count'), assetCount(rows.length));
  const tokens = core.activeFilters(view);
  for (const token of tokens) {
    const label =
      token.kind === 'search'
        ? tr('关键词') + colon() + token.value
        : token.kind === 'kind'
          ? kinds[token.value]
          : token.kind === 'group'
            ? tr('组别') + colon() + groupLabel(token.value)
            : token.kind === 'tag'
              ? tr('标签') + colon() + token.value
              : fieldLabel(token.key) + colon() + (token.value ?? tr('缺少此项'));
    const b = button(
      label,
      () => {
        view = core.removeFilter(view, token);
        $('global-search').value = view.search;
        render();
        $('main').scrollTop = 0;
        ($('browse-summary').firstElementChild || $('global-search')).focus();
      },
      'active-filter'
    );
    b.append(icon('close'));
    b.title = pair('移除{label}', 'Remove {label}', { label });
    b.setAttribute('aria-label', pair('移除筛选 {label}', 'Remove filter {label}', { label }));
    summary.append(b);
  }
  if (tokens.length > 1) summary.append(button(tr('清除全部筛选'), clearBrowseFilters, 'clear-filter'));
  if (tokens.length && core.canSaveBrowse(view))
    summary.append(tool('save', tr('保存筛选'), saveCurrentSearch, 'save-filter', true));
  const savePanel = $('save-filter-panel');
  if (savePanel) savePanel.hidden = !core.canSaveBrowse(view) || !!tokens.length;
  const filterCount = tokens.filter(t => ['kind', 'field', 'tag'].includes(t.kind)).length;
  $('filter-toggle').classList.toggle('applied', filterCount > 0);
  setText($('filter-toggle').querySelector('span'), tr('筛选') + (filterCount ? ' · ' + filterCount : ''));
  $('filter-toggle').setAttribute('aria-label', tr('筛选'));
}
function picture(r, original = false) {
  if (!core.isImage(r)) {
    const n = el('div', undefined, 'generic-file');
    n.append(icon('file'), el('strong', r.format || 'FILE'), el('small', kinds[r.asset_kind] || tr('文件')));
    return n;
  }
  const im = el('img');
  im.alt = r.title;
  im.draggable = false;
  im.loading = original ? 'eager' : 'lazy';
  im.decoding = 'async';
  const source = r.url + '?v=' + encodeURIComponent(r.blob || r.updated);
  im.onerror = () => {
    if (!original && im.getAttribute('src') !== source) {
      im.src = source;
      return;
    }
    im.alt = pair('无法预览：{file}', 'Preview unavailable: {file}', { file: r.filename });
  };
  im.src = !original && /^(PNG|JPE?G|WEBP|GIF|BMP)$/i.test(r.format) ? source + '&thumb=1' : source;
  return im;
}

function nav() {
  const n = $('navigation'),
    scroll = n.scrollTop;
  const focused = n.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  const list = document.createDocumentFragment();
  function item(title, symbol, count, active, action, parent = list, key = symbol) {
    const b = button('', action, 'navbutton' + (active ? ' active' : ''));
    b.title = title;
    b.dataset.key = key;
    if (active) b.setAttribute('aria-current', 'page');
    b.append(icon(symbol), el('span', title, 'nav-label'));
    if (count !== null) b.append(el('small', String(count)));
    parent.append(b);
    return b;
  }
  function section(title, fn, label) {
    const heading = el('div', title, 'nav-heading');
    if (fn) heading.append(tool('plus', label, fn));
    list.append(heading);
  }
  const counts = index.counts;
  item(tr('图库概览'), 'home', db.libraries.length, view.mode === 'home', () => go('home'));
  item(tr('全部素材'), 'grid', counts.all, view.mode === 'all' && !view.onlySelected, () => go('all'));
  item(tr('收藏'), 'star', counts.favorites, view.mode === 'favorites', () => go('favorites'));
  item(tr('未分类'), 'unfiled', counts.unfiled, view.mode === 'unfiled', () => go('unfiled'));
  section(pair('图库', 'Libraries'), () => openImport(), tr('导入新图库'));
  for (const l of db.libraries) {
    const b = item(
      l.name,
      'library',
      l.count - (l.hidden_count || 0),
      view.mode === 'library' && view.library === l.id,
      () => go('library', l.id),
      list,
      l.id
    );
    b.oncontextmenu = e => libraryMenu(l, e);
  }
  section(
    pair('文件夹', 'Folders'),
    e =>
      menu(
        [
          [tr('新建文件夹'), () => openFolder()],
          [tr('新建智能文件夹'), () => openFolder(null, '', 'smart')],
        ],
        e
      ),
    tr('新建文件夹或智能文件夹')
  );
  const children = new Map();
  for (const f of db.folders) {
    const key = f.parent_id || '';
    if (!children.has(key)) children.set(key, []);
    children.get(key).push(f);
  }
  for (const items of children.values()) items.sort((a, b) => b.name.localeCompare(a.name));
  const stack = (children.get('') || []).map(f => [f, 0]);
  while (stack.length) {
    const [f, depth] = stack.pop(),
      row = el('div', undefined, 'tree-row');
    row.style.paddingInlineStart = Math.min(depth, 6) * 12 + 'px';
    if (children.has(f.id)) {
      const closed = collapsed.has(f.id);
      const toggle = tool(
        closed ? 'forward' : 'down',
        pair(closed ? '展开 {name}' : '折叠 {name}', closed ? 'Expand {name}' : 'Collapse {name}', { name: f.name }),
        () => {
          if (closed) collapsed.delete(f.id);
          else collapsed.add(f.id);
          nav();
        },
        'tree-toggle'
      );
      toggle.dataset.key = 'toggle-' + f.id;
      toggle.dataset.folderId = f.id;
      toggle.setAttribute('aria-expanded', String(!closed));
      row.append(toggle);
      if (!closed) for (const child of children.get(f.id)) stack.push([child, depth + 1]);
    }
    const b = item(
      f.name,
      f.kind === 'smart' ? 'smart' : 'folder',
      f.count,
      view.folder === f.id,
      () => go('folder', '', f.id),
      row,
      f.id
    );
    b.title = f.path;
    b.oncontextmenu = e => folderMenu(f, e);
    b.draggable = true;
    b.ondragstart = e => {
      e.dataTransfer.setData('application/x-fignest-folder', f.id);
      e.dataTransfer.effectAllowed = 'move';
    };
    folderDrop(b, f);
    list.append(row);
  }
  if (!db.folders.length) list.append(button(tr('新建文件夹'), () => openFolder(), 'sidebar-empty'));
  section(tr('管理'));
  item(tr('收藏组别'), 'groups', db.groups.filter(g => g.favorite).length, view.mode === 'groups', () => go('groups'));
  item(tr('重复内容'), 'duplicates', counts.duplicates, view.mode === 'duplicates', () => go('duplicates'));
  item(tr('已隐藏'), 'hidden', counts.hidden, view.mode === 'hidden', () => go('hidden'));
  item(tr('导入与导出'), 'history', null, view.mode === 'history', () => go('history'));
  item(
    tr('回收区'),
    'trash',
    Object.values(db.trash).reduce((s, a) => s + a.length, 0),
    view.mode === 'trash',
    () => go('trash')
  );
  n.replaceChildren(list);
  n.scrollTop = scroll;
  if (focused) n.querySelector('[data-key="' + CSS.escape(focused) + '"]')?.focus({ preventScroll: true });
}
function inspectorVisible() {
  return !!$('image-grid') && (innerWidth <= 1000 ? inspectorFlyout : db.preferences.inspector !== false);
}
function toggleInspector() {
  if (innerWidth <= 1000) {
    mobileNavOpen = false;
    inspectorFlyout = !inspectorFlyout;
    syncPanels();
    if (inspectorFlyout) $('inspector').querySelector('button')?.focus();
  } else if (inspectorVisible()) {
    return preference({ inspector: false });
  } else {
    if (db.preferences.inspector === false) return preference({ inspector: true });
    syncPanels();
  }
}
function closeInspector() {
  if (innerWidth <= 1000) {
    dismissDrawer();
  } else {
    $('details-toggle')?.focus({ preventScroll: true });
    return preference({ inspector: false });
  }
}
function syncPanels() {
  const show = inspectorVisible(),
    ws = $('workspace'),
    narrow = innerWidth <= 700;
  const drawer = (inspectorFlyout && show) || (narrow && mobileNavOpen);
  ws.classList.toggle('no-inspector', !show);
  ws.classList.toggle('inspector-flyout', inspectorFlyout && show);
  ws.classList.toggle('no-sidebar', !narrow && sidebarClosed);
  $('sidebar').hidden = narrow ? !mobileNavOpen : sidebarClosed;
  $('sidebar').classList.toggle('expanded', narrow && mobileNavOpen);
  setAttr($('mobile-nav-toggle'), 'aria-expanded', !$('sidebar').hidden);
  $('drawer-shade').hidden = !drawer;
  $('drawer-shade').title = mobileNavOpen ? tr('关闭导航') : tr('关闭详情');
  for (const n of [$('main'), $('selection-bar'), document.querySelector('.appbar')]) n.inert = drawer;
  $('inspector').hidden = !show;
  $('sidebar').inert = !!(show && inspectorFlyout);
  if ($('details-toggle')) setAttr($('details-toggle'), 'aria-pressed', show);
  if (show) renderInspector();
  else {
    $('inspector').replaceChildren();
    $('inspector')._snapshot = null;
  }
}
function dismissDrawer() {
  if (inspectorFlyout) {
    inspectorFlyout = false;
    syncPanels();
    $('details-toggle')?.focus({ preventScroll: true });
  } else if (mobileNavOpen) {
    mobileNavOpen = false;
    syncPanels();
    $('mobile-nav-toggle').focus();
  }
}
function render() {
  applyAppearance();
  nav();
  updateSearchScope();
  $('nav-back').disabled = !previousViews.length && !view.onlySelected;
  $('nav-forward').disabled = !nextViews.length || !!view.onlySelected;
  const c = $('content');
  c.replaceChildren();
  c.setAttribute('aria-busy', 'false');
  if (view.mode === 'home') renderHome(c);
  else if (view.mode === 'history') renderHistory(c);
  else if (view.mode === 'trash') renderTrash(c);
  else if (view.mode === 'groups') renderGroups(c);
  else renderImages(c);
  syncPanels();
  if (!$('image-grid')) renderSelectionBar([]);
}
function renderHome(c) {
  if (!db.libraries.length) {
    const start = empty(
      tr('导入第一批素材'),
      tool('plus', tr('导入素材'), () => openImport(), 'primary', true)
    );
    start.classList.add('welcome');
    start.prepend(icon('home'));
    start.querySelector('strong').after(el('p', tr('将文件或文件夹拖到这里，原文件保留在原处。')));
    c.append(start);
    return;
  }
  const h = headline(
    tr('图库概览'),
    libraryCount(db.libraries.length) + ' · ' + quantity(index.counts.all, '份可见素材', 'visible asset')
  );
  h.append(button(tr('浏览全部'), () => go('all'), 'browse-all'));
  c.append(h);
  const grid = el('div', undefined, 'library-grid');
  for (const l of db.libraries) {
    const card = el('section', undefined, 'library-card'),
      cover = button('', () => go('library', l.id), 'library-cover');
    cover.setAttribute('aria-label', pair('打开 {name}', 'Open {name}', { name: l.name }));
    const covers = index.covers.get(l.id) || [];
    for (const r of covers) cover.append(picture(r));
    if (!covers.length) cover.append(icon('library'));
    cover.dataset.count = covers.length;
    const body = el('div', undefined, 'library-body'),
      heading = el('h3');
    const title = button(l.name, () => go('library', l.id), 'library-title');
    title.title = l.name;
    heading.append(
      title,
      tool('more', pair('{name} 的更多操作', 'More actions for {name}', { name: l.name }), e => libraryMenu(l, e))
    );
    const details = el('div', undefined, 'library-details');
    details.append(
      el(
        'span',
        assetCount(l.count - (l.hidden_count || 0)) +
          (l.hidden_count ? pair(' · 隐藏 {n}', ' · {n} hidden', { n: l.hidden_count }) : '')
      )
    );
    if (l.latest_export && l.export_stale) details.append(el('span', tr('快照待更新'), 'tag'));
    else details.append(el('time', new Date(l.updated).toLocaleDateString(i18n.language)));
    body.append(heading, details);
    card.append(cover, body);
    card.oncontextmenu = e => libraryMenu(l, e);
    grid.append(card);
  }
  c.append(grid);
  const recent = index.results(newView('all'), 'updated', selected).slice(0, 6);
  if (recent.length) {
    c.append(el('h3', tr('最近更新'), 'recent-title'));
    const list = el('div', undefined, 'recent-list');
    for (const r of recent) {
      const row = button('', () => openViewer([r], [], 'auto', recent), 'recent-row');
      const thumb = el('span', undefined, 'recent-thumb'),
        body = el('span', undefined, 'recent-body');
      thumb.append(picture(r));
      body.append(el('strong', r.title), el('small', lib(r.library_id)?.name));
      row.title = r.title;
      row.append(thumb, body);
      row.oncontextmenu = e => imageMenu(r, e);
      list.append(row);
    }
    c.append(list);
  }
}
function baseRows() {
  return index.scope(view, selected, db.preferences.sort);
}
function filterRows() {
  return index.results(view, db.preferences.sort, selected);
}
function renderImages(c) {
  if (view.folder) {
    const chain = [];
    let at = folder(view.folder);
    while (at) {
      chain.unshift(at);
      at = folder(at.parent_id);
    }
    if (chain.length > 1) {
      const crumbs = el('div', undefined, 'breadcrumbs');
      crumbs.append(button(tr('全部素材'), () => go('all')));
      for (const f of chain.slice(-4, -1))
        crumbs.append(
          icon('forward'),
          button(f.name, () => go('folder', '', f.id))
        );
      c.append(crumbs);
    }
  }
  const title = view.onlySelected
    ? tr('已选素材')
    : view.library
      ? lib(view.library)?.name
      : view.folder
        ? folder(view.folder)?.name
        : {
            all: tr('全部素材'),
            favorites: tr('收藏'),
            unfiled: tr('未分类'),
            duplicates: tr('重复内容'),
            hidden: tr('已隐藏'),
          }[view.mode] || tr('素材');
  const h = headline(title),
    count = el('span', '', 'result-count');
  h.classList.add('browse-heading');
  count.id = 'result-count';
  count.setAttribute('role', 'status');
  h.firstElementChild.append(count);
  if (view.folder) h.firstElementChild.append(tool('more', tr('文件夹操作'), e => folderMenu(folder(view.folder), e)));
  if (view.library) h.firstElementChild.append(tool('more', tr('图库操作'), e => libraryMenu(lib(view.library), e)));
  const controls = el('div', undefined, 'browse-controls'),
    seg = el('div', undefined, 'segmented');
  seg.setAttribute('role', 'group');
  seg.setAttribute('aria-label', tr('浏览布局'));
  for (const [value, label] of [
    ['grid', tr('网格')],
    ['list', tr('列表')],
  ]) {
    const b = tool(value, label, () => preference({ layout: value }));
    b.dataset.layout = value;
    seg.append(b);
  }
  const range = el('input');
  Object.assign(range, { type: 'range', min: 180, max: 420, step: 20, className: 'size-range' });
  range.setAttribute('aria-label', tr('缩略图大小'));
  range.title = tr('缩略图大小');
  range.oninput = () => document.documentElement.style.setProperty('--thumb', range.value + 'px');
  range.onchange = () => preference({ thumbnail: Number(range.value) }).catch(error => toast(error.message, true));
  const sort = el('select');
  sort.setAttribute('aria-label', tr('排序'));
  sort.id = 'browse-sort';
  options(
    sort,
    [
      ['name', tr('名称 ↑')],
      ['updated', tr('最近更新')],
      ['size', tr('文件大小')],
      ['kind', tr('文件类型')],
    ],
    db.preferences.sort
  );
  sort.onchange = () => preference({ sort: sort.value }).catch(error => toast(error.message, true));
  const filterButton = tool(
    'filter',
    tr('筛选'),
    () => {
      filtersOpen = !filtersOpen;
      setAttr(filterButton, 'aria-expanded', filtersOpen);
      if (filtersOpen) renderFilterPanel();
      else $('filter-panel').replaceChildren();
      $('filter-panel').hidden = !filtersOpen;
    },
    '',
    true
  );
  filterButton.id = 'filter-toggle';
  filterButton.setAttribute('aria-expanded', String(filtersOpen));
  filterButton.setAttribute('aria-controls', 'filter-panel');
  const detail = tool('detail', tr('详情'), toggleInspector);
  detail.id = 'details-toggle';
  detail.setAttribute('aria-controls', 'inspector');
  controls.append(seg, range, sort, filterButton, detail);
  h.append(controls);
  c.append(h);
  const summary = el('div', undefined, 'browse-summary'),
    panel = el('div', undefined, 'filter-panel');
  summary.id = 'browse-summary';
  panel.id = 'filter-panel';
  panel.hidden = !filtersOpen;
  c.append(panel, summary);
  if (filtersOpen) renderFilterPanel();
  renderGroupsFilter(c);
  const grid = el('div', undefined, 'grid');
  grid.id = 'image-grid';
  const status = el('div', undefined, 'status-bar');
  status.id = 'status-bar';
  c.append(grid, status);
  syncDisplayControls();
  renderGrid();
}
function syncDisplayControls() {
  const grid = $('image-grid');
  if (!grid) return;
  const layout = db.preferences.layout || 'grid';
  grid.classList.toggle('list-view', layout === 'list');
  for (const b of document.querySelectorAll('[data-layout]')) setAttr(b, 'aria-pressed', b.dataset.layout === layout);
  const range = document.querySelector('.size-range');
  range.value = db.preferences.thumbnail || 260;
  range.hidden = layout === 'list';
  $('browse-sort').value = db.preferences.sort || 'name';
}
function renderFilterPanel() {
  const panel = $('filter-panel'),
    facets = core.facets(baseRows());
  panel.replaceChildren();
  function add(label, entries, value, change) {
    const l = el('label', label),
      s = el('select');
    s.setAttribute('aria-label', label);
    s.title = label;
    options(s, [['', tr('全部')], ...entries], value || '');
    s.onchange = () => {
      change(s.value);
      view.page = 1;
      renderGrid();
    };
    l.append(s);
    panel.append(l);
  }
  if (facets.kinds.size > 1 || view.kind)
    add(
      tr('素材类型'),
      [...facets.kinds].map(([id, n]) => [id, kinds[id] + ' (' + n + ')']),
      view.kind,
      value => (view.kind = value)
    );
  if (facets.tags.size || view.tag)
    add(
      tr('标签'),
      [...facets.tags].sort(([a], [b]) => a.localeCompare(b)).map(([id, n]) => [id, id + ' (' + n + ')']),
      view.tag,
      value => (view.tag = value)
    );
  for (const [key, values] of facets.fields) {
    const has = Object.hasOwn(view.filters, key);
    if (values.length < 2 && !has) continue;
    // Option indices keep a missing field distinct from all user-provided strings.
    const label = fieldLabel(key);
    const current = has ? values.indexOf(view.filters[key]) : -1;
    add(
      label,
      values.map((v, i) => [String(i), v ?? tr('缺少此项')]),
      current < 0 ? '' : String(current),
      value => {
        if (!value) delete view.filters[key];
        else view.filters = { ...view.filters, [key]: values[Number(value)] };
      }
    );
  }
  if (!panel.children.length) panel.append(el('span', tr('当前范围没有可细分的类型、标签或参数。'), 'muted'));
  const save = tool('save', tr('保存为智能文件夹'), saveCurrentSearch, '', true);
  save.id = 'save-filter-panel';
  save.hidden = !core.canSaveBrowse(view) || core.activeFilters(view).length > 0;
  panel.append(save);
}
function renderGroupsFilter(c) {
  const names = new Set();
  for (const r of baseRows()) if (r.group) names.add(r.group);
  if (!names.size || (names.size === 1 && !view.library && !view.group)) return;
  const groups = el('div', undefined, 'groups');
  groups.setAttribute('role', 'group');
  groups.setAttribute('aria-label', tr('素材组别'));
  function select(name) {
    view.group = name;
    view.page = 1;
    for (const b of groups.querySelectorAll('[data-group]')) setAttr(b, 'aria-pressed', b.dataset.group === name);
    renderGrid();
    const actions = groups.querySelector('.group-actions');
    if (actions) actions.hidden = !view.group && names.size !== 1;
  }
  if (names.size > 8) {
    const picker = el('select');
    picker.setAttribute('aria-label', tr('组别'));
    options(picker, [['', tr('全部组别')], ...Array.from(names, g => [g, groupLabel(g)])], view.group);
    picker.onchange = () => select(picker.value);
    groups.append(picker);
  } else {
    for (const name of ['', ...names]) {
      if (names.size === 1 && !name && !view.group) continue;
      const b = button(groupLabel(name) || tr('全部组别'), () => select(name), 'group-chip');
      b.dataset.group = name;
      b.setAttribute('aria-pressed', String(view.group === name));
      b.title = groupLabel(name) || tr('全部组别');
      if (name && view.library) b.oncontextmenu = e => groupMenu(currentGroup(name), e);
      groups.append(b);
    }
  }
  function currentGroup(name) {
    return db.groups.find(g => g.library_id === view.library && g.name === name);
  }
  if (view.library) {
    const actions = tool('more', tr('组别操作'), e => groupMenu(currentGroup(view.group || [...names][0]), e), 'group-actions');
    actions.hidden = !view.group && names.size !== 1;
    groups.append(actions);
  }
  c.append(groups);
}
function toggleSelectedView() {
  if (view.onlySelected) {
    restoreLocation(selectionReturn || { view: newView('all'), scroll: 0 });
  } else if (selected.size) {
    selectionReturn = locationState();
    view = { ...newView('all'), onlySelected: true };
    filtersOpen = false;
    inspectorFlyout = mobileNavOpen = false;
    $('global-search').value = '';
    render();
    $('main').scrollTop = 0;
  }
}
function clearSelection() {
  selected.clear();
  inspected = anchor = '';
  if (view.onlySelected) toggleSelectedView();
  else refreshSelection();
  focusAsset(focusedCardID, 'card');
}
function selectResult() {
  const rows = filterRows();
  selected = new Set(rows.map(r => r.id));
  inspected = anchor = rows[0]?.id || '';
  refreshSelection();
}
let lastResults, matchingIDs;
function renderSelectionBar(rows) {
  const bar = $('selection-bar');
  const oldFocus = bar.contains(document.activeElement) ? document.activeElement.getAttribute('aria-label') : null;
  bar.replaceChildren();
  bar.hidden = !selected.size;
  if (!selected.size) {
    lastResults = matchingIDs = null;
    return;
  }
  if (lastResults !== rows) {
    matchingIDs = new Set(rows.map(r => r.id));
    lastResults = rows;
  }
  const summary = core.selectionSummary(selected, matchingIDs),
    description = el('div', undefined, 'selection-summary');
  description.setAttribute('role', 'status');
  description.append(el('strong', pair('已选 {n} 项', '{n} selected', { n: summary.total })));
  if ($('image-grid') && summary.outside)
    description.append(el('small', pair('{n} 项不在当前筛选中', '{n} outside these results', { n: summary.outside })));
  if (selected.size > 5000) description.append(el('small', tr('批量操作每次最多 5,000 项')));
  const eligible = selected.size >= 2 && selected.size <= 4 && [...selected].every(id => core.isImage(image(id)));
  const compare = eligible
    ? tool('compare', tr('并排比较'), compareSelected, 'primary', true)
    : tool('preview', selected.size === 1 ? tr('预览') : tr('逐项预览'), () => previewSelection(), 'primary', true);
  compare.title = eligible ? tr('比较所选图片 · ⌘ Enter') : tr('预览已选素材 · 方向键切换');
  const review = tool(
    view.onlySelected ? 'back' : 'list',
    view.onlySelected ? tr('返回浏览') : tr('查看已选'),
    toggleSelectedView,
    'review-selected',
    true
  );
  const organize = tool('folder', pair('文件夹', 'Folders'), () => openOrganize([...selected]), 'batch-folder', true);
  const editTags = tool('tag', tr('标签'), () => openTags([...selected]), 'batch-tag', true);
  const more = tool('more', tr('更多'), batchMenu),
    cancel = tool('close', tr('取消选择'), clearSelection);
  organize.disabled = editTags.disabled = more.disabled = selected.size > 5000;
  bar.append(description, compare, review, organize, editTags, more, cancel);
  if (oldFocus) bar.querySelector('[aria-label="' + CSS.escape(oldFocus) + '"]')?.focus({ preventScroll: true });
}
function focusAsset(id, target = 'card', scroll = false) {
  const card = document.querySelector('.asset-card[data-id="' + CSS.escape(id) + '"]');
  if (!card) return;
  if (scroll) card.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const focus =
    target === 'checkbox'
      ? card.querySelector('.asset-select')
      : target === 'thumb'
        ? card.querySelector('.asset-thumb')
        : card;
  focus?.focus({ preventScroll: true });
}
const pageSize = 30;
function movePage(page, focusFirst = true) {
  view.page = page;
  renderGrid();
  $('main').scrollTop = 0;
  if (focusFirst) focusAsset(focusedCardID);
}
function handleAssetKey(row, event) {
  if (!event.target.matches('.asset-card,.asset-thumb,.asset-select') || event.isComposing) return;
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageDown', 'PageUp'].includes(event.key)) {
    event.preventDefault();
    event.stopPropagation();
    const rows = filterRows(),
      cols = db.preferences.layout === 'list' ? 1 : getComputedStyle($('image-grid')).gridTemplateColumns.split(' ').length;
    const ids = rows.map(r => r.id),
      at = ids.indexOf(row.id);
    const id = event.key.startsWith('Page')
      ? ids[Math.min(ids.length - 1, Math.max(0, at + (event.key === 'PageDown' ? pageSize : -pageSize)))]
      : core.gridNeighbor(ids, row.id, event.key, cols);
    const next = image(id);
    if (!next) return;
    const page = 1 + Math.floor(ids.indexOf(id) / pageSize);
    if (page !== view.page) {
      view.page = page;
      renderGrid();
    }
    if (event.metaKey || event.ctrlKey) {
      focusedCardID = id;
      syncCards();
    } else choose(next, event);
    focusAsset(id, 'card', true);
  } else if (['Enter', ' '].includes(event.key) && !event.target.matches('input')) {
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) compareSelected();
    else if (event.key === ' ' && selected.size > 1 && selected.has(row.id)) previewSelection(row);
    else openViewer([row]);
  }
}
function selectionAction(action) {
  return mutate('batch', { ids: [...selected], action });
}
function syncCards() {
  const grid = $('image-grid');
  if (!grid) return;
  for (const c of grid.querySelectorAll('.asset-card')) {
    const id = c.dataset.id,
      checked = selected.has(id),
      tab = id === focusedCardID ? 0 : -1;
    c.classList.toggle('selected', checked);
    setAttr(c, 'aria-selected', checked);
    const check = c.querySelector('.asset-select');
    if (check.checked !== checked) check.checked = checked;
    setAttr(c.querySelector('.asset-thumb'), 'aria-pressed', checked);
    if (c.tabIndex !== tab || !c.dataset.tabReady) {
      c.tabIndex = tab;
      c.dataset.tabReady = 'true';
      for (const control of c.querySelectorAll('button,input,a')) control.tabIndex = tab;
    }
  }
}
function refreshSelection() {
  if (view.onlySelected) {
    if (!selected.size) {
      toggleSelectedView();
      return;
    }
    renderGrid();
  } else {
    syncCards();
    renderSelectionBar($('image-grid') ? filterRows() : []);
  }
  syncPanels();
}
function renderGrid() {
  const grid = $('image-grid');
  if (!grid) return;
  const rows = filterRows(),
    pages = Math.max(1, Math.ceil(rows.length / pageSize));
  view.page = Math.min(view.page, pages);
  renderBrowseSummary(rows);
  const pageRows = rows.slice((view.page - 1) * pageSize, view.page * pageSize);
  if (!pageRows.some(r => r.id === focusedCardID))
    focusedCardID = pageRows.find(r => r.id === anchor)?.id || pageRows[0]?.id || '';
  // Reuse nodes that survive a filter or sort. This also keeps loaded images
  // and focus intact when typing a query that does not change page membership.
  const cards = new Map([...grid.querySelectorAll('.asset-card')].map(n => [n.dataset.id, n]));
  const needed = new Set(pageRows.map(r => r.id));
  for (const n of [...grid.children]) if (!needed.has(n.dataset.id)) n.remove();
  let cursor = grid.firstElementChild;
  for (const r of pageRows) {
    const node = cards.get(r.id) || card(r);
    if (node !== cursor) grid.insertBefore(node, cursor);
    else cursor = cursor.nextElementSibling;
  }
  syncCards();
  if (!rows.length) {
    const filtered = core.activeFilters(view).length > 0;
    const entry = empty(filtered ? tr('没有符合当前条件的素材') : tr('此范围暂无素材')),
      actions = el('div', undefined, 'actions');
    if (filtered) actions.append(button(tr('清除筛选'), clearBrowseFilters, 'primary'));
    if (view.onlySelected) actions.append(button(tr('返回浏览'), toggleSelectedView));
    else if (view.library || view.folder || view.mode !== 'all')
      actions.append(button(view.search.trim() ? tr('在全部素材中搜索') : tr('查看全部素材'), searchAllAssets));
    if (!filtered && ['all', 'library', 'folder'].includes(view.mode))
      actions.append(
        button(tr('导入素材'), () => openImport(view.library, folder(view.folder)?.kind === 'manual' ? view.folder : ''))
      );
    entry.append(actions);
    grid.append(entry);
  }
  renderSelectionBar(rows);
  const status = $('status-bar');
  status.replaceChildren();
  status.hidden = !rows.length;
  const selectAll = button(tr('全选结果'), selectResult);
  selectAll.title = pair('选择筛选范围内的全部 {n} 项 · ⌘ A', 'Select all {n} results · ⌘ A', { n: rows.length });
  status.append(selectAll);
  if (pages > 1) {
    const pager = el('div', undefined, 'pagination');
    const prev = tool('back', tr('上一页'), () => movePage(view.page - 1)),
      next = tool('forward', tr('下一页'), () => movePage(view.page + 1));
    prev.disabled = view.page === 1;
    next.disabled = view.page === pages;
    pager.append(prev, el('span', view.page + ' / ' + pages), next);
    status.append(pager);
  }
}
function choose(r, e, checkbox = false) {
  if (e.shiftKey && anchor)
    selected = core.rangeSelection(
      selected,
      filterRows().map(r => r.id),
      anchor,
      r.id,
      true
    );
  else if (checkbox || e.metaKey || e.ctrlKey) {
    selected.has(r.id) ? selected.delete(r.id) : selected.add(r.id);
    anchor = r.id;
  } else {
    selected = new Set([r.id]);
    anchor = r.id;
  }
  inspected = selected.has(r.id) ? r.id : selected.values().next().value || '';
  focusedCardID = r.id;
  const target = checkbox ? 'checkbox' : e.target?.closest('.asset-thumb') ? 'thumb' : 'card';
  refreshSelection();
  focusAsset(focusedCardID, target);
}
function card(r) {
  const c = el('article', undefined, 'asset-card');
  c.dataset.id = r.id;
  c.setAttribute('aria-label', r.title);
  const thumb = button('', e => choose(r, e), 'asset-thumb');
  thumb.setAttribute('aria-label', pair('选择 ', 'Select ') + r.title);
  thumb.title = tr('单击选择，双击预览');
  thumb.append(picture(r));
  thumb.ondblclick = () => openViewer([r]);
  c.append(thumb);
  const check = el('input');
  check.type = 'checkbox';
  check.className = 'asset-select';
  check.setAttribute('aria-label', pair('多选 ', 'Select multiple: ') + r.title);
  check.onclick = e => {
    e.stopPropagation();
    choose(r, e, true);
  };
  const star = tool(
    'star',
    pair(r.favorite ? '取消收藏 {title}' : '收藏 {title}', r.favorite ? 'Remove {title} from favorites' : 'Favorite {title}', {
      title: r.title,
    }),
    async e => {
      e.stopPropagation();
      star.disabled = true;
      try {
        await mutate('image', { id: r.id, patch: { favorite: !r.favorite } });
      } finally {
        star.disabled = false;
      }
    },
    'asset-star' + (r.favorite ? ' on' : '')
  );
  star.setAttribute('aria-pressed', String(!!r.favorite));
  const quick = tool(
    'preview',
    pair('预览 ', 'Preview ') + r.title,
    e => {
      e.stopPropagation();
      openViewer([r]);
    },
    'asset-preview'
  );
  c.append(check, star, quick);
  const body = el('div', undefined, 'asset-info'),
    title = button(r.title, () => openViewer([r]), 'asset-title');
  title.title = pair('打开预览：', 'Open preview: ') + r.title;
  body.append(title);
  const meta = el('div', undefined, 'asset-meta'),
    group = el('span', groupName(r));
  group.title = groupName(r);
  meta.append(group, el('span', (r.format || 'FILE') + ' · ' + bytes(r.bytes)));
  body.append(meta);
  const t = el('div', undefined, 'asset-tags');
  function badge(name, cls = '') {
    const b = el('span', name, 'tag ' + cls);
    b.title = name;
    t.append(b);
  }
  if (r.missing) badge(tr('来源缺失'), 'attention');
  if (r.duplicate_count > 1) badge(pair('{n} 处相同内容', '{n} identical files', { n: r.duplicate_count }));
  if (r.folders.length) badge(folder(r.folders[0])?.name || '', 'blue');
  for (const tag of r.tags.slice(0, 2)) badge(tag);
  if (t.children.length) body.append(t);
  body.onclick = e => {
    if (!e.target.closest('button')) choose(r, e);
  };
  c.append(body);
  c.oncontextmenu = e => imageMenu(r, e);
  c.onkeydown = e => handleAssetKey(r, e);
  c.draggable = true;
  c.ondragstart = e => {
    const ids = selected.has(r.id) ? [...selected] : [r.id];
    e.dataTransfer.setData('application/x-fignest-assets', JSON.stringify(ids));
    e.dataTransfer.effectAllowed = 'copy';
  };
  return c;
}
function renderInspector() {
  const p = $('inspector'),
    r = image(inspected) || image(selected.values().next().value);
  const key = selected.size > 1 ? 'multiple' : r?.id || 'scope';
  if (key === p.dataset.subject && p.firstElementChild && key !== 'multiple' && p._snapshot === db && key !== 'scope') return;
  p.dataset.subject = key;
  p._snapshot = db;
  p.replaceChildren();
  const head = el('div', undefined, 'inspector-head');
  head.append(
    el('h3', selected.size > 1 ? tr('已选素材') : r ? tr('素材详情') : tr('当前范围')),
    tool('close', tr('关闭详情'), closeInspector)
  );
  p.append(head);
  function section(title) {
    const s = el('section', undefined, 'inspector-section');
    s.append(el('h4', title));
    p.append(s);
    return s;
  }
  function fields(list) {
    const dl = el('dl');
    for (const [key, value] of list) dl.append(el('dt', key), el('dd', String(value ?? '—')));
    return dl;
  }
  if (!r) {
    const rows = baseRows(),
      types = new Map(),
      counts = new Map();
    for (const item of rows) {
      types.set(item.asset_kind, (types.get(item.asset_kind) || 0) + 1);
      for (const tag of item.tags) counts.set(tag, (counts.get(tag) || 0) + 1);
    }
    const shortcuts = (group, entries, label, filter) => {
      for (const [value, n] of entries) {
        const b = button(
          '',
          () => {
            view[filter] = view[filter] === value ? '' : value;
            view.page = 1;
            inspectorFlyout = false;
            render();
            $('main').scrollTop = 0;
          },
          'scope-filter'
        );
        b.append(el('span', label(value)), el('small', n));
        setAttr(b, 'aria-pressed', view[filter] === value);
        group.append(b);
      }
    };
    if (types.size) shortcuts(section(tr('素材类型')), types, k => kinds[k] || k, 'kind');
    if (counts.size) shortcuts(section(tr('常用标签')), [...counts].sort((a, b) => b[1] - a[1]).slice(0, 10), k => k, 'tag');
    if (!rows.length) p.append(el('p', tr('暂无素材'), 'muted'));
    return;
  }
  if (selected.size > 1) {
    const rows = Array.from(selected, image),
      libraries = new Set(rows.map(row => row.library_id));
    const pictures = rows.reduce((n, row) => n + Number(core.isImage(row)), 0);
    const summary = el('div', undefined, 'selection-overview');
    summary.append(
      el('strong', itemCount(rows.length)),
      el('span', libraryCount(libraries.size) + ' · ' + bytes(rows.reduce((n, row) => n + row.bytes, 0)), 'muted')
    );
    p.append(summary);
    const items = section(tr('选择顺序'));
    for (const item of rows.slice(0, 6)) {
      const row = el('div', undefined, 'picked-row'),
        open = button('', () => openViewer([item], [], 'auto', rows), 'picked-open');
      open.title = item.title;
      open.setAttribute('aria-label', pair('预览 ', 'Preview ') + item.title);
      const label = el('span', undefined, 'picked-label');
      label.append(el('strong', item.title), el('small', lib(item.library_id)?.name));
      if (rows.length <= 4) {
        const thumb = el('span', undefined, 'recent-thumb');
        thumb.append(picture(item));
        open.append(thumb);
      }
      open.append(label);
      const remove = tool('close', pair('取消选择 ', 'Deselect ') + item.title, e => {
        const sibling = row.nextElementSibling || row.previousElementSibling;
        const position = [...items.children].indexOf(sibling);
        choose(item, e, true);
        (
          p.querySelector('.inspector-section')?.children[position]?.querySelector('button.tool') || p.querySelector('button')
        )?.focus({ preventScroll: true });
      });
      row.append(open, remove);
      items.append(row);
    }
    if (rows.length > 6 && !view.onlySelected)
      items.append(button(pair('查看其余 {n} 项', 'View {n} more', { n: rows.length - 6 }), toggleSelectedView, 'picked-all'));
    if (pictures !== rows.length || rows.length > 4) items.append(el('p', tr('并排比较支持 2–4 张图片。'), 'muted'));
    return;
  }
  const preview = button('', () => openViewer([r]), 'inspector-preview');
  preview.setAttribute('aria-label', pair('预览 ', 'Preview ') + r.title);
  preview.append(picture(r));
  p.append(preview, el('h3', r.title));
  const source = button(r.relative_path, () => revealImage(r), 'source-link');
  source.title = pair('在 Finder 中显示 ', 'Show in Finder: ') + r.relative_path;
  p.append(source);
  if (r.missing) p.append(el('p', tr('源文件缺失 · 已保留副本'), 'attention'));
  const actions = el('div', undefined, 'actions');
  actions.append(
    button(tr('预览'), () => openViewer([r])),
    button(tr('重命名'), () => openRename('image', r.id)),
    button(tr('更多'), e => imageMenu(r, e))
  );
  p.append(actions);
  const ns = section(tr('备注与附件')),
    attachments = db.attachments.filter(a => a.kind === 'image' && a.target_id === r.id);
  const edit = button(r.note || tr('添加备注'), () => openNote({ image: r }), 'note-text' + (r.note ? '' : ' muted'));
  edit.setAttribute('aria-label', tr('编辑备注与附件'));
  edit.title = r.note || tr('编辑备注与附件');
  ns.append(edit);
  if (attachments.length) ns.append(button(quantity(attachments.length, '个附件', 'attachment'), () => openNote({ image: r })));
  const taxonomy = section(tr('标签与文件夹')),
    chips = el('div', undefined, 'asset-tags');
  for (const tag of r.tags) chips.append(el('span', tag, 'tag'));
  for (const id of r.folders) chips.append(button(folder(id)?.path || '', () => go('folder', '', id), 'tag blue'));
  taxonomy.append(chips);
  const ta = el('div', undefined, 'actions');
  ta.append(
    button(tr('标签'), () => openTags([r.id])),
    button(tr('文件夹'), () => openOrganize([r.id]))
  );
  taxonomy.append(ta);
  const details = section(tr('文件信息'));
  details.append(
    fields([
      [tr('图库'), lib(r.library_id)?.name],
      [tr('类型'), kinds[r.asset_kind] + ' · ' + r.format],
      [tr('大小'), bytes(r.bytes)],
      [tr('内容版本'), r.version_count],
      ...Object.entries(r.fields || {}).map(([k, v]) => [fieldLabel(k), v]),
      [tr('来源'), sourceLabel(r)],
    ])
  );
  details.append(link(tr('保存原文件'), r.url, r.download_name));
}
let menuOwner = null;
function menu(items, e) {
  e?.preventDefault();
  const m = $('context-menu'),
    owner = e?.currentTarget;
  menuOwner = owner || document.activeElement;
  (owner?.closest('dialog[open]') || document.body).append(m);
  m.replaceChildren();
  for (const [name, action, style, disabled] of items) {
    if (!name) {
      m.append(el('div', undefined, 'context-separator'));
      continue;
    }
    const b = button(
      name,
      async () => {
        closeMenu(true);
        await action();
      },
      'context-item' + (style === 'danger' ? ' danger' : '')
    );
    b.setAttribute('role', 'menuitem');
    b.disabled = Boolean(disabled);
    m.append(b);
  }
  m.hidden = false;
  const target = owner?.getBoundingClientRect(),
    x = e?.clientX || target?.left || 8,
    y = e?.clientY || target?.bottom || 8;
  m.style.left = Math.max(8, Math.min(x, innerWidth - m.offsetWidth - 8)) + 'px';
  m.style.top = Math.max(8, Math.min(y, innerHeight - m.offsetHeight - 8)) + 'px';
  m.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
}
function closeMenu(restore = false) {
  $('context-menu').hidden = true;
  if (restore === true && menuOwner?.isConnected) menuOwner.focus({ preventScroll: true });
  menuOwner = null;
}
function imageMenu(r, e) {
  const multiple = selected.has(r.id) && selected.size > 1;
  if (multiple) return batchMenu(e);
  const comparisons = selected.size > 4 ? [] : core.comparisonRows([...selected].map(image), r);
  menu(
    [
      [tr('预览'), () => openViewer([r])],
      [tr('并排比较'), () => openComparison(comparisons), null, !comparisons.length],
      ...(core.isImage(r) && !selected.has(r.id)
        ? [
            [
              tr('加入比较选择'),
              () => {
                selected.add(r.id);
                inspected = r.id;
                refreshSelection();
                toast(tr('已加入选择，可右键另一张图片并排比较'));
              },
            ],
          ]
        : []),
      [tr('在 Finder 中显示'), () => revealImage(r)],
      [tr('重命名'), () => openRename('image', r.id)],
      [null],
      [tr('加入文件夹'), () => openOrganize([r.id])],
      [tr('编辑标签'), () => openTags([r.id])],
      [tr('备注与附件'), () => openNote({ image: r })],
      [
        r.favorite ? tr('取消收藏') : pair('收藏', 'Add to favorites'),
        () => mutate('image', { id: r.id, patch: { favorite: !r.favorite } }),
      ],
      [r.hidden ? tr('恢复显示') : tr('隐藏'), () => mutate('image', { id: r.id, patch: { hidden: !r.hidden } })],
      [null],
      [tr('移入回收区'), () => openDelete([{ kind: 'image', id: r.id, name: r.title }]), 'danger'],
    ],
    e
  );
}
function openComparison(rows) {
  if (!rows.length) return;
  selected = new Set(rows.map(r => r.id));
  inspected = rows[0].id;
  refreshSelection();
  openViewer(rows);
}
function batchMenu(e) {
  if (selected.size > 5000) return toast(tr('批量操作每次最多 5,000 项，请缩小选择范围。'), true);
  const comparisons = selected.size > 4 ? [] : core.comparisonRows([...selected].map(image));
  menu(
    [
      [tr('并排比较'), () => openComparison(comparisons), null, !comparisons.length],
      [null],
      [tr('加入文件夹'), () => openOrganize([...selected])],
      [tr('编辑标签'), () => openTags([...selected])],
      [pair('收藏', 'Add to favorites'), () => selectionAction({ favorite: true })],
      [tr('取消收藏'), () => selectionAction({ favorite: false })],
      [view.mode === 'hidden' ? tr('恢复显示') : tr('隐藏'), () => selectionAction({ hidden: view.mode !== 'hidden' })],
      ...(view.folder && folder(view.folder)?.kind === 'manual'
        ? [[tr('从当前文件夹移出'), () => selectionAction({ folder_id: view.folder, present: false })]]
        : []),
      [null],
      [tr('移入回收区'), () => openDelete([...selected].map(id => ({ kind: 'image', id, name: image(id).title }))), 'danger'],
    ],
    e
  );
}
function libraryMenu(l, e) {
  const items = [
    [tr('打开图库'), () => go('library', l.id)],
    [tr('导入与规则'), () => openImport(l.id)],
    [tr('重命名'), () => openRename('library', l.id)],
    [tr('导出 HTML'), () => openExport(l.id)],
  ];
  if (l.can_refresh)
    items.push([tr('同步原目录'), async () => toast(importMessage(await mutate('refresh', { library_id: l.id })))]);
  items.push([null], [tr('移入回收区'), () => openDelete([{ kind: 'library', id: l.id, name: l.name }]), 'danger']);
  menu(items, e);
}
function folderMenu(f, e) {
  const items = [
    [tr('打开文件夹'), () => go('folder', '', f.id)],
    [tr('编辑 / 移动'), () => openFolder(f)],
    [tr('导出文件夹'), () => openExport('', f.id)],
  ];
  if (f.kind === 'manual')
    items.splice(
      1,
      0,
      [tr('新建子文件夹'), () => openFolder(null, f.id)],
      [tr('导入到此处'), () => openImport(view.library || (db.libraries.length === 1 ? db.libraries[0].id : ''), f.id)]
    );
  items.push([null], [tr('移入回收区'), () => openDelete([{ kind: 'folder', id: f.id, name: f.name }]), 'danger']);
  menu(items, e);
}
function groupMenu(g, e) {
  if (!g) return;
  menu(
    [
      [
        g.favorite ? tr('取消组别收藏') : pair('收藏组别', 'Favorite group'),
        () => mutate('group', { library_id: g.library_id, name: g.name, patch: { favorite: !g.favorite } }),
      ],
      [tr('组别备注与附件'), () => openNote({ group: g })],
    ],
    e
  );
}
async function revealImage(r) {
  const result = await api('reveal', { id: r.id });
  toast(result.source === 'original source' ? tr('已定位原文件') : tr('已定位图库副本'));
}
function openRename(kind, id) {
  renameTarget = { kind, id };
  $('rename-name').value = kind === 'image' ? image(id).title : lib(id).name;
  $('rename-dialog').showModal();
  $('rename-name').focus();
  $('rename-name').select();
}
function openFolder(existing = null, parent = '', kind = 'manual', query = {}) {
  folderEdit = { id: existing?.id, kind: existing?.kind || kind, query: existing?.query || query };
  $('folder-title').textContent =
    folderEdit.kind === 'smart'
      ? existing
        ? tr('编辑智能文件夹')
        : tr('新建智能文件夹')
      : existing
        ? tr('编辑文件夹')
        : tr('新建文件夹');
  $('folder-name').value = existing?.name || '';
  options($('folder-parent'), [['', tr('顶层')], ...manualOptions(existing?.id)], existing?.parent_id || parent);
  $('smart-fields').hidden = folderEdit.kind !== 'smart';
  const q = folderEdit.query;
  $('smart-search').value = q.search || '';
  options($('smart-library'), [['', tr('全部图库')], ...db.libraries.map(l => [l.id, l.name])], q.library_id || '');
  $('smart-kind').value = q.kind || '';
  $('smart-tags').value = (q.tags || []).join(', ');
  $('smart-favorite').checked = !!q.favorite;
  showInheritedQuery(q);
  $('folder-dialog').showModal();
}
function showInheritedQuery(q) {
  $('smart-inherited').textContent = [
    q.group ? tr('组别') + colon() + groupLabel(q.group, q.library_id) : '',
    ...Object.entries(q.fields || {}).map(([k, v]) => fieldLabel(k) + '=' + v),
  ]
    .filter(Boolean)
    .join(' · ');
}
function saveCurrentSearch() {
  if (!core.canSaveBrowse(view)) return;
  const q = {
    search: view.search,
    library_id: view.library,
    kind: view.kind,
    group: view.group,
    tags: view.tag ? [view.tag] : [],
    fields: Object.fromEntries(Object.entries(view.filters).filter(([, v]) => v)),
  };
  if (view.mode === 'favorites') q.favorite = true;
  openFolder(null, '', 'smart', q);
}
let organizeStatus;
function setOrganizeStatus(text) {
  organizeStatus = text;
  refreshOrganizeStatus();
}
function refreshOrganizeStatus() {
  if (organizeStatus) $('organize-status').textContent = organizeStatus();
}
function openOrganize(ids) {
  organizeIds = ids;
  $('organize-search').value = '';
  setOrganizeStatus(() => tr('更改立即保存，原始文件不受影响。'));
  renderOrganize();
  $('organize-dialog').showModal();
}
function renderOrganize() {
  const n = $('organize-list'),
    query = $('organize-search').value.trim().toLocaleLowerCase();
  n.replaceChildren();
  $('organize-summary').textContent = assetCount(organizeIds.length);
  const counts = new Map();
  for (const id of organizeIds) for (const fid of image(id)?.folders || []) counts.set(fid, (counts.get(fid) || 0) + 1);
  for (const [id, path] of manualOptions().filter(([, path]) => path.toLocaleLowerCase().includes(query))) {
    const row = el('div', undefined, 'folder-row'),
      label = el('label'),
      check = el('input');
    check.type = 'checkbox';
    const count = counts.get(id) || 0;
    Object.assign(check, core.folderMembershipState(count, organizeIds.length));
    check.disabled = organizeBusy;
    check.onchange = async () => {
      if (organizeBusy) return;
      organizeBusy = true;
      $('organize-new').disabled = true;
      $('organize-search').disabled = true;
      const done = $('organize-dialog').querySelector('[data-close]');
      done.disabled = true;
      const present = check.checked;
      setOrganizeStatus(() => tr('正在保存…'));
      n.querySelectorAll('input').forEach(el => (el.disabled = true));
      try {
        await mutate('batch', { ids: organizeIds, action: { folder_id: id, present } });
        setOrganizeStatus(
          () =>
            (present ? pair('已加入 ', 'Added to ') : pair('已移出 ', 'Removed from ')) +
            path +
            ' · ' +
            assetCount(organizeIds.length)
        );
      } catch (error) {
        setOrganizeStatus(() => pair('未保存：', 'Not saved: ') + i18n.error(error));
        toast(error.localizedMessage?.() ?? i18n.error(error), true);
      } finally {
        organizeBusy = false;
        $('organize-new').disabled = false;
        $('organize-search').disabled = false;
        done.disabled = false;
        renderOrganize();
      }
    };
    label.append(check, document.createTextNode(' ' + path));
    row.append(
      label,
      el(
        'small',
        pair('{n} / {total} 已加入', '{n} of {total} added', { n: count, total: organizeIds.length }),
        'membership-count'
      )
    );
    n.append(row);
  }
  if (!n.children.length) n.append(el('p', query ? tr('没有匹配的文件夹，可清除搜索或新建。') : tr('暂无文件夹'), 'muted'));
}
$('organize-search').oninput = renderOrganize;
$('organize-dialog').addEventListener('cancel', e => {
  if (organizeBusy) e.preventDefault();
});

function openTags(ids) {
  $('tags-title').textContent =
    ids.length > 1 ? pair('编辑 {n} 份素材的标签', 'Edit tags for {n} assets', { n: ids.length }) : tr('编辑标签');
  tagIds = ids;
  $('batch-tags').value = '';
  $('tags-dialog').showModal();
}
async function changeTags(add) {
  const list = tags($('batch-tags').value);
  if (!list.length) throw Error(tr('请输入标签'));
  await mutate('batch', { ids: tagIds, action: { [add ? 'add_tags' : 'remove_tags']: list } });
  $('tags-dialog').close();
  toast(tr('标签已更新'));
}
function folderDrop(b, f) {
  b.ondragover = e => {
    if (f.kind === 'manual') {
      e.preventDefault();
      b.classList.add('drop-target');
    }
  };
  b.ondragleave = () => b.classList.remove('drop-target');
  b.ondrop = async e => {
    if (f.kind !== 'manual') return;
    e.preventDefault();
    e.stopPropagation();
    $('drop-overlay').hidden = true;
    b.classList.remove('drop-target');
    try {
      const moved = e.dataTransfer.getData('application/x-fignest-folder'),
        assets = e.dataTransfer.getData('application/x-fignest-assets');
      if (moved) {
        const source = folder(moved);
        await mutate('folder', { id: moved, name: source.name, parent_id: f.id });
      } else if (assets) {
        await mutate('batch', { ids: JSON.parse(assets), action: { folder_id: f.id, present: true } });
        toast(pair('已加入 ', 'Added to ') + f.path);
      } else {
        const files = await droppedFiles(e.dataTransfer);
        openImport(view.library || (db.libraries.length === 1 ? db.libraries[0].id : ''), f.id);
        selectFiles(files);
      }
    } catch (error) {
      toast(error.localizedMessage?.() ?? i18n.error(error), true);
    }
  };
}

function refreshDelete(targets) {
  $('delete-summary').textContent =
    targets.length === 1
      ? targets[0].kind === 'folder'
        ? pair(
            '“{name}”及子文件夹将移入回收区。素材仍保留在图库，相关导入目标将取消。',
            'Move “{name}” and its subfolders to Recovery? Assets stay in the library. Import rules pointing to these folders will be cleared.',
            { name: targets[0].name }
          )
        : pair('“{name}”将移入回收区。', 'Move “{name}” to Recovery?', { name: targets[0].name })
      : pair('将移入 {n} 份素材。', 'Move {n} assets to Recovery?', { n: targets.length });
}
function openDelete(targets) {
  deleteTargets = targets;
  refreshDelete(targets);
  $('delete-dialog').showModal();
}
let removalPreview;
function refreshPurge() {
  if (!purgeTarget) return;
  const { kind } = purgeTarget,
    { counts: p, name } = removalPreview;
  const phrase = kind === 'trash' ? tr('清空回收区') : tr('永久删除');
  purgeTarget.confirm = phrase;
  purgeTarget.language = i18n.language;
  $('purge-title').textContent = phrase;
  $('purge-confirm').textContent = phrase;
  const scope = kind === 'trash' ? tr('回收区') : name;
  $('purge-detail').textContent =
    scope +
    colon() +
    [
      libraryCount(p.libraries),
      assetCount(p.images),
      quantity(p.folders, '个文件夹', 'folder'),
      quantity(p.attachments, '个附件', 'attachment'),
    ].join(pair('、', ', ')) +
    pair('。', '.');
  $('purge-prompt').textContent = pair('请输入“{phrase}”确认', 'Type “{phrase}” to confirm', { phrase });
  // Never carry a confirmation across a change of language or target.
  $('purge-input').value = '';
  $('purge-confirm').disabled = true;
}
async function openPurge(kind, id, name, trashOnly = false) {
  const counts = await api('purge/preview', { kind, id, trash_only: trashOnly });
  if (!counts.libraries && !counts.images && !counts.folders && !counts.attachments) return toast(tr('回收区已空'));
  removalPreview = { counts, name };
  purgeTarget = { kind, id, trash_only: trashOnly, fingerprint: counts.fingerprint };
  refreshPurge();
  $('purge-dialog').showModal();
}
function renderTrash(c) {
  const all = Object.values(db.trash).reduce((sum, rows) => sum + rows.length, 0);
  const h = headline(tr('回收区'), all ? itemCount(all) : '');
  c.append(h);
  if (!all) {
    c.append(empty(tr('回收区为空')));
    return;
  }
  h.append(button(tr('清空回收区'), () => openPurge('trash', null, tr('回收区'), true), 'danger'));
  for (const [kind, title, key] of [
    ['library', pair('图库', 'Libraries'), 'libraries'],
    ['folder', pair('文件夹', 'Folders'), 'folders'],
    ['image', tr('素材'), 'images'],
    ['attachment', tr('附件'), 'attachments'],
  ]) {
    const rows = db.trash[key] || [];
    if (!rows.length) continue;
    const p = el('div', undefined, 'panel');
    p.append(el('h3', title + ' · ' + rows.length));
    let shown = 0;
    const more = button(tr('显示更多'), appendRows, 'show-more');
    function appendRows() {
      more.remove();
      for (const r of rows.slice(shown, shown + 50)) {
        const row = el('div', undefined, 'folder-row'),
          name = r.name || r.title || r.filename;
        const item = el('span', name, 'record-name');
        item.append(el('small', dates(r.deleted_at)));
        const restore = button(tr('恢复'), async () => {
          restore.disabled = true;
          try {
            await mutate('restore', { kind, id: r.id });
            toast(pair('已恢复 ', 'Restored ') + name);
          } finally {
            restore.disabled = false;
          }
        });
        const purge = button(tr('永久删除'), () => openPurge(kind, r.id, name, true), 'danger');
        restore.title = pair('恢复 ', 'Restore ') + name;
        purge.title = pair('永久删除 ', 'Delete permanently: ') + name;
        row.append(item, restore, purge);
        p.append(row);
      }
      shown += 50;
      if (shown < rows.length) p.append(more);
    }
    appendRows();
    c.append(p);
  }
}
function renderHistory(c) {
  c.append(headline(tr('导入与导出')));
  for (const [title, rows, isImport] of [
    [tr('离线快照'), db.exports, false],
    [tr('导入记录'), db.imports, true],
  ]) {
    const p = el('section', undefined, 'panel');
    p.append(el('h3', title));
    if (!rows.length) {
      const line = el('div', undefined, 'history-row');
      line.append(el('span', isImport ? tr('还没有导入记录') : tr('还没有离线快照'), 'muted'));
      if (isImport || db.images.length)
        line.append(button(isImport ? tr('导入素材') : tr('导出 HTML'), () => (isImport ? openImport() : openExport())));
      p.append(line);
    }
    for (const r of rows.slice(0, 100)) {
      const line = el('div', undefined, 'history-row');
      const scope = [
        r.library_id ? lib(r.library_id)?.name || tr('原图库已移除') : tr('全部图库'),
        r.folder_id ? folder(r.folder_id)?.path || tr('原文件夹已移除') : '',
      ]
        .filter(Boolean)
        .join(' / ');
      const name = el('span', scope, 'record-name');
      name.append(el('small', dates(r.created)));
      line.append(name);
      if (isImport) {
        const s = r.summary;
        const changes = [
          [tr('新增'), s.added],
          [tr('更新'), s.changed],
          [tr('未变化'), s.unchanged],
          [tr('缺失'), s.missing],
          [tr('跳过'), s.skipped.length],
        ];
        line.append(
          el(
            'span',
            changes
              .filter(([, count]) => count)
              .map(([label, count]) => label + ' ' + count)
              .join(' · ') || tr('无变更'),
            'muted'
          )
        );
      } else {
        const group = el('div', undefined, 'actions');
        group.append(link(tr('打开'), r.url), link(tr('下载'), r.url, 'FigNest-' + r.id.slice(0, 8) + '.html'));
        line.append(
          el('span', assetCount(r.count) + (r.include_hidden ? pair(' · 含隐藏项', ' · Including hidden items') : ''), 'muted'),
          group
        );
      }
      p.append(line);
    }
    c.append(p);
  }
}
function renderGroups(c) {
  c.append(headline(tr('收藏组别')));
  const grid = el('div', undefined, 'library-grid');
  for (const g of db.groups.filter(g => g.favorite)) {
    const card = el('section', undefined, 'library-card'),
      body = el('div', undefined, 'library-body');
    body.append(el('h3', groupLabel(g.name, g.library_id)), el('div', lib(g.library_id)?.name, 'muted'));
    const a = el('div', undefined, 'actions');
    a.append(
      button(tr('打开'), () => {
        go('library', g.library_id, '', g.name);
      }),
      button(tr('备注'), () => openNote({ group: g })),
      button(tr('取消收藏'), () => mutate('group', { library_id: g.library_id, name: g.name, patch: { favorite: false } }))
    );
    body.append(a);
    card.append(body);
    grid.append(card);
  }
  c.append(grid);
  if (!grid.children.length) c.append(empty(tr('暂无收藏组别')));
}

function updateViewerLayout() {
  if (previewRows.length < 2) return;
  const grid = $('viewer-grid'),
    width = grid.clientWidth,
    height = grid.clientHeight;
  if (!width || !height) return;
  const ratios = [...grid.querySelectorAll('.viewer-panel')].map(panel => {
    const img = panel.querySelector('img');
    return img?.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 5 / 3;
  });
  const cols =
    width < 700
      ? 1
      : $('viewer-layout').value === 'auto'
        ? core.comparisonColumns(previewRows.length, width, height, ratios)
        : Number($('viewer-layout').value);
  $('viewer-layout').hidden = width < 700;
  if (grid.dataset.cols === String(cols)) return;
  grid.dataset.cols = String(cols);
  grid.style.gridTemplateColumns = 'repeat(' + cols + ',minmax(0,1fr))';
  grid.style.gridTemplateRows = cols === 1 ? 'none' : 'repeat(' + Math.ceil(previewRows.length / cols) + ',minmax(0,1fr))';
  grid.style.gridAutoRows = cols === 1 ? 'minmax(320px,1fr)' : 'auto';
}
$('viewer-layout').onchange = () => {
  $('viewer-grid').dataset.cols = '';
  updateViewerLayout();
};
$('viewer-layout').title = tr('自动按图片比例选择布局，也可以手动指定列数。');
function activateImageEditor(editor) {
  if (editor === activeImageEditor) return;
  const expanded = activeImageEditor?.getState().expanded;
  activeImageEditor = editor;
  imageEditors.forEach(item => item.setActive(item === editor));
  if (imageEditors.length > 1 && expanded !== undefined && editor.getState().expanded !== expanded) editor.command('expand');
  updateViewerState();
}
function syncComparisonView(editor, state) {
  if (!$('viewer-link').checked || editor !== activeImageEditor) return;
  for (const other of imageEditors) if (other !== editor) other.setViewSnapshot(state);
}
function updateViewerState() {
  const dirty = imageEditors.filter(editor => editor.dirty()).length;
  setText($('viewer-dirty'), dirty ? pair('{n} 张未保存', '{n} unsaved', { n: dirty }) : '');
  $('viewer-save-all').hidden = previewRows.length < 2 || !dirty;
  $('viewer-save-all').disabled = savingAll;
  const state = activeImageEditor?.getState();
  if (!state) return;
  const bar = $('viewer-annotation');
  if (imageEditors.length > 1 && bar.firstElementChild !== activeImageEditor.toolbox) {
    bar.replaceChildren(activeImageEditor.toolbox);
  }
  setAttr(viewerButtons.get('expand'), 'aria-controls', activeImageEditor.toolbox.id);
  $('viewer-current').hidden = previewRows.length < 2;
  setText(
    $('viewer-current'),
    pair('当前图：', 'Active: ') + (activeImageEditor.element.closest('.viewer-panel')?.dataset.title || '')
  );
  setText($('viewer-zoom'), Number((state.scale * 100).toFixed(1)) + '%');
  for (const [name, b] of viewerButtons) {
    b.disabled =
      !state.ready ||
      (name === 'undo' && !state.canUndo) ||
      (name === 'redo' && !state.canRedo) ||
      (name === 'clear' && !state.hasAnnotations) ||
      (name === 'save' && (!state.dirty || state.saving));
    if (['pan', 'zoom', 'ruler'].includes(name)) setAttr(b, 'aria-pressed', state.tool === name);
    if (name === 'axes' || name === 'show') setAttr(b, 'aria-pressed', name === 'axes' ? state.showAxes : state.show);
    if (name === 'expand') setAttr(b, 'aria-expanded', state.expanded);
    if (name === 'save') b.hidden = !state.dirty && !state.saving;
    if (['clear', 'undo', 'redo'].includes(name)) b.hidden = !state.hasAnnotations && !state.canUndo && !state.canRedo;
  }
  for (const editor of imageEditors) {
    const label = editor.element.closest('.viewer-panel')?.querySelector('.panel-zoom');
    if (label) setText(label, Number((editor.getState().scale * 100).toFixed(1)) + '%');
  }
}
function buildViewerTools() {
  const bar = $('viewer-observe');
  bar.replaceChildren();
  viewerButtons = new Map();
  const current = el('span', undefined, 'viewer-current');
  current.id = 'viewer-current';
  bar.append(current);
  const groups = [
    [
      tr('观察模式'),
      [
        ['pan', tr('平移'), tr('V · 拖动图片；空格可临时平移')],
        ['zoom', tr('框选放大'), tr('Z · 拖出矩形区域查看细节')],
        ['ruler', tr('像素测距'), tr('R · 在图片内拖出两点测量像素距离')],
      ],
    ],
    [
      tr('缩放'),
      [
        ['out', '−', tr('缩小')],
        ['in', '＋', tr('放大')],
        ['fit', tr('适应窗口'), tr('完整查看图片')],
        ['original', '100%', tr('按原图像素尺寸查看')],
      ],
    ],
    [
      tr('叠加显示'),
      [
        ['axes', tr('像素标尺'), tr('显示或收起像素刻度')],
        ['show', tr('显示标注'), tr('显示或隐藏标注')],
      ],
    ],
    [
      tr('标注操作'),
      [
        ['expand', tr('标注工具'), tr('展开或收起标注工具')],
        ['clear', tr('清除标注'), tr('清除当前图片全部标注，可撤销')],
        ['undo', tr('撤销'), '⌘ / Ctrl Z'],
        ['redo', tr('重做'), 'Shift + ⌘ / Ctrl Z'],
        ['save', tr('保存标注'), '⌘ / Ctrl S'],
      ],
    ],
  ];
  const icons = {
    pan: 'pan',
    zoom: 'zoom',
    ruler: 'ruler',
    fit: 'fit',
    axes: 'axes',
    show: 'preview',
    expand: 'pen',
    undo: 'undo',
    redo: 'redo',
    clear: 'trash',
    save: 'check',
  };
  current.setAttribute('role', 'status');
  for (const [label, definitions] of groups) {
    const group = el('div', undefined, 'viewer-tool-group');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label);
    for (const [name, text, title] of definitions) {
      const act = () => activeImageEditor?.command(name);
      const b = icons[name] ? tool(icons[name], text, act, name === 'save' ? 'primary' : '', true) : button(text, act);
      b.title = title;
      b.dataset.command = name;
      if (name === 'in') b.setAttribute('aria-label', tr('放大'));
      if (name === 'out') b.setAttribute('aria-label', tr('缩小'));
      viewerButtons.set(name, b);
      group.append(b);
      if (name === 'out') {
        const zoom = el('output', '100%', 'viewer-zoom');
        zoom.id = 'viewer-zoom';
        group.append(zoom);
      }
    }
    bar.append(group);
  }
  bar.append(tool('keyboard', tr('快捷键'), () => $('image-shortcuts').showModal(), 'viewer-help'));
}

const viewerObserver = new ResizeObserver(updateViewerLayout);
$('viewer-grid').addEventListener('load', updateViewerLayout, true);
function previewSelection(current) {
  const rows = Array.from(selected, image);
  if (rows.length) openViewer([current || image(inspected) || rows[0]], [], 'auto', rows);
}
function inspectFromComparison(row) {
  const context = {
    active: row.id,
    linked: $('viewer-link').checked,
    views: new Map(imageEditors.map((editor, i) => [previewRows[i].id, editor.viewSnapshot()])),
  };
  openViewer([row], previewRows, $('viewer-layout').value, null, context);
}
function openViewer(rows, returnGroup = [], layout = 'auto', scopeOverride = null, context = null) {
  guardViewer(() => {
    comparisonContext = context;
    previewScope = scopeOverride || (returnGroup.length ? returnGroup : filterRows());
    disposeImageEditors();
    comparisonReturn = returnGroup;
    comparisonReturnLayout = layout;
    previewRows = rows;
    const grid = $('viewer-grid');
    grid.replaceChildren();
    grid.dataset.cols = '';
    grid.style.gridTemplateColumns = '';
    grid.style.gridTemplateRows = '';
    grid.style.gridAutoRows = '';
    grid.className = rows.length > 1 ? 'paired' : '';
    grid.style.setProperty('--viewer-rows', Math.ceil(rows.length / 2));
    $('viewer').classList.add('shared-tools');
    $('viewer-title').textContent = rows.length > 1 ? comparisonTitle(rows.length) : rows[0].title;
    $('viewer-title').title = $('viewer-title').textContent;
    $('viewer-size').dataset.original = 'false';
    $('viewer-size').textContent = rows.length > 1 ? tr('全部原始尺寸') : tr('原始尺寸');
    $('viewer-link').checked = rows.length > 1 && !!context?.linked;
    $('viewer-back').hidden = !comparisonReturn.length;
    const scope = previewScope,
      index = scope.findIndex(item => item.id === rows[0].id);
    $('viewer-counter').textContent = rows.length === 1 && index >= 0 ? index + 1 + ' / ' + scope.length : '';
    options(
      $('viewer-layout'),
      [['auto', tr('自动布局')], ...(rows.length > 2 ? [['2', tr('两列')]] : []), [String(rows.length), tr('一行')]],
      layout
    );
    $('viewer-layout').hidden = rows.length < 2;
    $('viewer-prev').hidden = $('viewer-next').hidden = rows.length !== 1;
    $('viewer-prev').disabled = index <= 0;
    $('viewer-next').disabled = index < 0 || index >= scope.length - 1;
    $('viewer-annotation').replaceChildren();
    buildViewerTools();
    for (const r of rows) {
      const panel = el('section', undefined, 'viewer-panel');
      panel.dataset.title = r.title;
      if (rows.length > 1) {
        const heading = el('div', undefined, 'panel-heading'),
          title = el('h3', r.title);
        title.title = r.title;
        const current = el('small', tr('当前操作'), 'panel-current');
        current.hidden = true;
        heading.append(
          title,
          current,
          el('span', undefined, 'panel-zoom'),
          button(tr('单独查看'), () => inspectFromComparison(r))
        );
        panel.append(heading);
      }
      const wrap = el('div', undefined, 'viewer-image');
      wrap.append(picture(r, true));
      panel.append(wrap);
      const details = el('div', undefined, 'viewer-source'),
        path = el('span', groupName(r) + ' · ' + r.relative_path);
      path.title = path.textContent;
      details.append(path, link(tr('原文件'), r.url, r.download_name));
      panel.append(details);
      if (core.isImage(r)) {
        const editor = FigNestImageTools.mount(wrap, r, {
          load: () => api('markup?id=' + encodeURIComponent(r.id)),
          save: body => api('markup', body),
          expanded: db.preferences.annotation_expanded === true,
          saveExpandedDefault: async value => {
            await preference({ annotation_expanded: value });
          },
          notify: toast,
          activate: activateImageEditor,
          viewChanged: syncComparisonView,
          stateChanged: updateViewerState,
        });
        if (editor) {
          if (rows.length > 1) editor.toolbox.remove();
          imageEditors.push(editor);
          if (!activeImageEditor || r.id === context?.active) activeImageEditor = editor;
          if (context?.views.has(r.id)) editor.setViewSnapshot(context.views.get(r.id));
        }
      } else panel.append(el('p', tr('此格式可下载或在 Finder 打开。')));
      grid.append(panel);
    }
    $('viewer-observe').hidden = !imageEditors.length;
    $('viewer-size').hidden = imageEditors.length < 2;
    $('viewer-link-label').hidden = imageEditors.length < 2;
    imageEditors.forEach(editor => editor.setActive(editor === activeImageEditor));
    updateViewerState();
    if (!$('viewer').open) $('viewer').showModal();
    viewerObserver.observe(grid);
    updateViewerLayout();
  });
}

function compareSelected() {
  const rows = [...selected].map(image);
  if (rows.length < 2 || rows.length > 4 || rows.some(r => !core.isImage(r))) return toast(tr('请选择 2–4 张图片'));
  openViewer(rows);
}
function neighbor(direction) {
  if (previewRows.length !== 1) return;
  const rows = previewScope,
    index = rows.findIndex(r => r.id === previewRows[0].id);
  if (rows[index + direction])
    openViewer([rows[index + direction]], comparisonReturn, comparisonReturnLayout, rows, comparisonContext);
}
let busyExport = false;
function openExport(lid = '', fid = '') {
  options($('export-library'), [['', tr('全部图库')], ...db.libraries.map(l => [l.id, l.name])], lid);
  options($('export-folder'), [['', tr('全部文件夹')], ...db.folders.map(f => [f.id, f.path])], fid);
  $('export-hidden').checked = false;
  exportCount();
  $('export-dialog').showModal();
}
function exportCount(keep = false) {
  const lid = $('export-library').value,
    fid = $('export-folder').value;
  const scope = fid ? core.descendants(db.folders, fid) : null,
    inside = id => scope.has(id);
  let count = 0,
    total = 0,
    hidden = 0;
  for (const r of db.images) {
    if (lid && r.library_id !== lid) continue;
    if (scope && !r.folders.some(inside) && !r.smart_folders.some(inside)) continue;
    if (r.hidden) {
      hidden++;
      if (!$('export-hidden').checked) continue;
    }
    count++;
    total += r.bytes;
  }
  $('export-hidden').parentElement.hidden = !hidden;
  if (!hidden) $('export-hidden').checked = false;
  if (keep !== true) {
    exportResult = null;
    $('export-result').replaceChildren();
  }
  $('export-run').disabled = busyExport || !count;
  $('export-count').textContent = count
    ? assetCount(count) + pair(' · 原文件合计 ', ' · Original files: ') + bytes(total)
    : tr('此范围内没有可导出的素材');
}
let exportResult = null;
function renderExportResult() {
  const result = $('export-result');
  if (exportResult?.success) {
    const r = exportResult.success;
    result.replaceChildren(
      el('p', pair('{n} 份素材已导出', 'Exported {assets}', { n: r.count, assets: assetCount(r.count) })),
      link(tr('打开离线页'), r.url),
      document.createTextNode(' · '),
      link(tr('下载 HTML'), r.url, 'FigNest-' + r.id.slice(0, 8) + '.html')
    );
  } else if (exportResult?.error) result.textContent = pair('导出未完成，', 'Export failed: ') + i18n.error(exportResult.error);
  else result.textContent = busyExport ? tr('正在生成快照…') : '';
}
async function runExport() {
  if (busyExport) return;
  const controls = $('export-dialog').querySelectorAll('button,select,input');
  busyExport = true;
  controls.forEach(control => (control.disabled = true));
  const result = $('export-result');
  exportResult = null;
  renderExportResult();
  try {
    const r = await api('export', {
      library_id: $('export-library').value || null,
      folder_id: $('export-folder').value || null,
      include_hidden: $('export-hidden').checked,
    });
    exportResult = { success: r };
    renderExportResult();
    try {
      await load();
    } catch {
      toast(tr('快照已生成，请刷新导出记录。'), true);
    }
  } catch (error) {
    exportResult = { error };
    renderExportResult();
  } finally {
    busyExport = false;
    controls.forEach(control => (control.disabled = false));
  }
}
$('export-dialog').addEventListener('cancel', e => {
  if (busyExport) e.preventDefault();
});
function importOptionsFromUI() {
  return {
    folder_id: $('import-folder').value || null,
    tags: tags($('import-tags').value),
    hierarchy: $('import-hierarchy').checked,
    auto_export: $('import-export').checked,
  };
}
function fillImportPreset(lid, fid) {
  $('replace-upload').checked = false;
  $('replace-upload').parentElement.hidden = !lid;
  const l = lib(lid),
    o = l?.import_options || {};
  $('import-name-row').hidden = !!lid;
  $('import-name').value = l?.name || '';
  $('import-name').removeAttribute('data-default-name');
  options($('import-folder'), [['', tr('不指定')], ...manualOptions()], fid || o.folder_id || '');
  $('import-tags').value = (o.tags || []).join(', ');
  $('import-hierarchy').checked = !!o.hierarchy;
  $('import-export').checked = o.auto_export !== false;
  $('import-options').open = Boolean(fid || o.folder_id || o.tags?.length || o.hierarchy);
  $('import-run').textContent = lid && !uploadFiles.length ? tr('保存规则') : tr('导入');
}
function openImport(lid = '', fid = '') {
  options($('import-target'), [['', tr('新建图库')], ...db.libraries.map(l => [l.id, l.name])], lid);
  uploadFiles = [];
  fillImportPreset(lid, fid);
  $('file-summary').textContent = '';
  $('file-summary').hidden = true;
  importProgress = null;
  $('import-progress').textContent = '';
  $('file-picker').value = '';
  $('directory-picker').value = '';
  $('replace-upload').checked = false;
  if (!$('import-dialog').open) $('import-dialog').showModal();
}
function showFileSummary(files) {
  $('file-summary').hidden = !files.length;
  $('file-summary').textContent = files.length
    ? quantity(files.length, '个文件', 'file') + ' · ' + bytes(files.reduce((s, x) => s + x.file.size, 0))
    : '';
  $('import-run').textContent = $('import-target').value && !files.length ? tr('保存规则') : tr('导入');
}
function selectFiles(files) {
  if (busyImport) return;
  importProgress = null;
  $('import-progress').textContent = '';
  uploadFiles = files;
  showFileSummary(files);
  if (!$('import-name').value && files.length) {
    $('import-name').value = tr('新图库');
    $('import-name').dataset.defaultName = 'true';
  }
}
const readFile = file =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result.split(',')[1]);
    r.onerror = () => reject(Error(pair('无法读取 ', 'Could not read ') + file.name));
    r.readAsDataURL(file);
  });
const uploadPath = file => (file.webkitRelativePath ? file.webkitRelativePath.split('/').slice(1).join('/') : file.name);
function importMessage(r) {
  return (
    tr('新增') +
    ' ' +
    r.added +
    ' · ' +
    tr('更新') +
    ' ' +
    r.changed +
    ' · ' +
    tr('跳过') +
    ' ' +
    r.skipped.length +
    (r.export_error
      ? pair('。导出未完成，', '. Export failed: ') + i18n.error(r.export_error)
      : r.export
        ? pair(' · 离线 HTML 已生成', ' · HTML snapshot created')
        : '')
  );
}
function setImportBusy(busy) {
  busyImport = busy;
  $('import-dialog').setAttribute('aria-busy', String(busy));
  for (const control of $('import-dialog').querySelectorAll('button,select,input')) control.disabled = busy;
  $('import-meter').hidden = !busy || !uploadFiles.length;
}
let importProgress;
function refreshImportProgress() {
  if (importProgress) $('import-progress').textContent = importProgress();
}
function setImportProgress(text) {
  importProgress = text;
  refreshImportProgress();
}
async function doImport() {
  if (busyImport) return;
  let session,
    committed = false;
  const lid = $('import-target').value,
    files = uploadFiles,
    progress = $('import-progress'),
    meter = $('import-meter');
  try {
    if (!files.length && !lid) throw Error(tr('请先选择文件或文件夹'));
    if (files.length > 5000) throw Error(tr('每次最多导入 5,000 个文件，请分批导入'));
    if (files.some(x => x.file.size > 20 * 1048576)) throw Error(tr('单文件超过 20 MiB，请使用命令行导入'));
    if (files.reduce((s, x) => s + x.file.size, 0) > 256 * 1048576) throw Error(tr('单次最多 256 MiB，请分批导入'));
    if (!lid && !$('import-name').value.trim()) throw Error(tr('请输入图库名称'));
    const options = importOptionsFromUI();
    setImportBusy(true);
    meter.max = files.length || 1;
    meter.value = 0;
    if (!files.length) {
      await api('import-options', { library_id: lid, options });
      committed = true;
      await load();
      $('import-dialog').close();
      toast(tr('导入规则已保存'));
      return;
    }
    setImportProgress(() => tr('准备导入…'));
    session = (
      await api('import/begin', {
        name: $('import-name').value,
        library_id: lid || null,
        replace: !!lid && $('replace-upload').checked,
        options,
      })
    ).id;
    let sent = 0;
    for (const batch of core.uploadBatches(files)) {
      const span = sent + 1 + (batch.length > 1 ? '–' + (sent + batch.length) : '') + ' / ' + files.length;
      setImportProgress(() => pair('正在导入 ', 'Importing ') + span);
      const payload = await Promise.all(batch.map(async item => ({ path: item.path, data: await readFile(item.file) })));
      await api('import/add', { id: session, files: payload });
      sent += batch.length;
      meter.value = sent;
    }
    setImportProgress(() => (options.auto_export ? tr('正在保存并生成离线 HTML…') : tr('正在保存素材…')));
    const r = await api('import/commit', { id: session });
    session = null;
    committed = true;
    setImportProgress(() => tr('已保存，正在刷新图库…'));
    // One state request and one render, even when importing thousands of files.
    if (view.mode !== 'library' || view.library !== r.library_id) pushLocation();
    view = newView('library', r.library_id);
    selectionReturn = null;
    filtersOpen = inspectorFlyout = mobileNavOpen = false;
    inspected = '';
    $('global-search').value = '';
    await load();
    $('main').scrollTop = 0;
    $('import-dialog').close();
    toast(importMessage(r), !!r.export_error);
  } catch (error) {
    if (committed) {
      $('import-dialog').close();
      toast(
        pair('已写入图库，显示未刷新，请点击刷新。', 'Saved. Refresh the library to see the change. ') + error.message,
        true
      );
    } else {
      setImportProgress(() => pair('导入未完成，', 'Import failed: ') + i18n.error(error));
      if (session) await api('import/cancel', { id: session }).catch(() => {});
    }
  } finally {
    setImportBusy(false);
  }
}
$('import-dialog').addEventListener('close', () => {
  if ($('import-dialog').open) return;
  uploadFiles = [];
  $('file-picker').value = $('directory-picker').value = '';
});
function entryFile(entry) {
  return new Promise((resolve, reject) => entry.file(resolve, reject));
}
function readEntries(reader) {
  return new Promise((resolve, reject) => reader.readEntries(resolve, reject));
}
async function walkDropped(entry, prefix = '', skipRoot = false) {
  if (entry.isFile) return [{ file: await entryFile(entry), path: prefix + entry.name }];
  if (!entry.isDirectory) return [];
  const reader = entry.createReader(),
    result = [],
    childPrefix = skipRoot ? prefix : prefix + entry.name + '/';
  for (;;) {
    const batch = await readEntries(reader);
    if (!batch.length) break;
    for (const child of batch) result.push(...(await walkDropped(child, childPrefix)));
    if (result.length > 5000) throw Error(tr('单次最多导入 5000 个文件'));
  }
  return result;
}
let dragDepth = 0;
async function droppedFiles(dt) {
  const entries = [...(dt.items || [])].map(i => i.webkitGetAsEntry?.()).filter(Boolean),
    files = [];
  if (entries.length) {
    for (const e of entries) files.push(...(await walkDropped(e, '', entries.length === 1 && e.isDirectory)));
  } else {
    for (const file of dt.files) files.push({ file, path: file.name });
  }
  return files;
}

function noteIdentity() {
  return noteTarget.image
    ? { kind: 'image', id: noteTarget.image.id }
    : { kind: 'group', id: noteTarget.group.library_id + '::' + noteTarget.group.name };
}
function openNote(target) {
  noteTarget = target;
  $('note-title').textContent = target.image ? target.image.title : groupLabel(target.group.name, target.group.library_id);
  $('note-text').value = (target.image || target.group).note || '';
  attachmentStatus = null;
  $('attachment-progress').textContent = '';
  $('attachment-picker').value = '';
  renderAttachments();
  $('note-dialog').showModal();
}
function renderAttachments() {
  const target = noteIdentity(),
    n = $('attachment-list');
  n.replaceChildren();
  for (const a of db.attachments.filter(a => a.kind === target.kind && a.target_id === target.id)) {
    const row = el('div', undefined, 'attachment-row');
    row.append(
      link(a.filename, a.url, a.filename),
      button('Finder', () => api('attachment/reveal', { id: a.id })),
      button(tr('移除'), () => openDelete([{ kind: 'attachment', id: a.id, name: a.filename }]))
    );
    row.oncontextmenu = e =>
      menu(
        [
          [tr('下载'), () => link(a.filename, a.url, a.filename).click()],
          [tr('在 Finder 中显示'), () => api('attachment/reveal', { id: a.id })],
          [tr('永久删除…'), () => openPurge('attachment', a.id, a.filename), 'danger'],
        ],
        e
      );
    n.append(row);
  }
}
function noteDirty() {
  if (!$('note-dialog').open || !noteTarget) return false;
  return $('note-text').value !== ((noteTarget.image || noteTarget.group).note || '');
}
function setNoteBusy(busy) {
  busyNote = busy;
  $('note-dialog').setAttribute('aria-busy', String(busy));
  $('attachment-picker').disabled = $('note-save').disabled = busy;
  $('note-dialog').querySelector('[data-close]').disabled = busy;
  for (const control of $('attachment-list').querySelectorAll('button')) control.disabled = busy;
}
function requestCloseNote() {
  if (busyNote) return;
  if (!noteDirty()) $('note-dialog').close();
  else if (!$('note-leave').open) $('note-leave').showModal();
}
async function saveNote() {
  if (busyNote) return false;
  const note = $('note-text').value,
    target = noteTarget;
  setNoteBusy(true);
  $('note-text').readOnly = true;
  try {
    if (target.image) await api('image', { id: target.image.id, patch: { note } });
    else await api('group', { library_id: target.group.library_id, name: target.group.name, patch: { note } });
    if ($('note-leave').open) $('note-leave').close();
    $('note-dialog').close();
    try {
      await load();
      toast(tr('备注已保存'));
    } catch {
      toast(tr('备注已保存，请刷新图库。'), true);
    }
    return true;
  } finally {
    $('note-text').readOnly = false;
    setNoteBusy(false);
  }
}
let attachmentStatus = null;
function renderAttachmentProgress() {
  if (!attachmentStatus) return;
  const { finished, total, failed, refresh } = attachmentStatus;
  const parts = [
    pair('已保存 {n} / {total} 个附件', total === 1 ? 'Saved {n} / {total} attachment' : 'Saved {n} / {total} attachments', {
      n: finished,
      total,
    }),
  ];
  if (failed) parts.push(failed.name + pair(' 上传未完成，', ' could not be uploaded: ') + i18n.error(failed.error));
  if (refresh) parts.push(tr('请刷新图库查看已保存的附件'));
  $('attachment-progress').textContent = parts.join(pair('。', '. '));
}
async function attachFiles(files) {
  if (busyNote || !files.length) return;
  setNoteBusy(true);
  const target = noteIdentity(),
    progress = $('attachment-progress');
  attachmentStatus = null;
  let finished = 0,
    failed = null,
    refresh = false;
  try {
    for (const file of files) {
      let session;
      try {
        session = (
          await api('attachment/begin', { kind: target.kind, target_id: target.id, filename: file.name, size: file.size })
        ).id;
        let sequence = 0;
        for (let offset = 0; offset < file.size; offset += 4 * 1024 ** 2) {
          progress.textContent =
            finished + 1 + ' / ' + files.length + ' · ' + file.name + ' · ' + Math.round((offset / file.size) * 100) + '%';
          await api('attachment/chunk', {
            id: session,
            sequence: sequence++,
            data: await readFile(file.slice(offset, offset + 4 * 1024 ** 2)),
          });
        }
        await api('attachment/finish', { id: session });
        finished++;
      } catch (error) {
        if (session) await api('attachment/cancel', { id: session }).catch(() => {});
        failed = { name: file.name, error };
        break;
      }
    }
    if (finished) {
      try {
        await load();
        renderAttachments();
      } catch {
        refresh = true;
      }
    }
    attachmentStatus = { finished, total: files.length, failed, refresh };
    renderAttachmentProgress();
  } finally {
    $('attachment-picker').value = '';
    setNoteBusy(false);
  }
}
$('note-dialog').addEventListener('cancel', e => {
  e.preventDefault();
  requestCloseNote();
});
$('note-leave').addEventListener('cancel', e => {
  if (busyNote) e.preventDefault();
});
bind('note-stay', () => {
  if (!busyNote) {
    $('note-leave').close();
    $('note-text').focus();
  }
});
bind('note-discard', () => {
  if (!busyNote) {
    $('note-leave').close();
    $('note-dialog').close();
  }
});
bind('note-save-leave', saveNote);
bind('note-save', saveNote);
window.figNestPendingWork = () => {
  if (busyNote || busyImport || busyExport || organizeBusy || savingAll || languagePending) return 'busy';
  if (noteDirty()) return 'note';
  return window.figNestImageEdits.dirty() ? 'markup' : '';
};
function bind(id, fn) {
  $(id).onclick = async e => {
    try {
      await fn(e);
    } catch (error) {
      toast(error.localizedMessage?.() ?? i18n.error(error), true);
    }
  };
}
bind('folder-save', async () => {
  const smart = folderEdit.kind === 'smart',
    query = smart
      ? {
          ...folderEdit.query,
          search: $('smart-search').value,
          library_id: $('smart-library').value,
          kind: $('smart-kind').value,
          tags:
            $('smart-tags').value === (folderEdit.query.tags || []).join(', ')
              ? folderEdit.query.tags || []
              : tags($('smart-tags').value),
        }
      : {};
  if ($('smart-favorite').checked) query.favorite = true;
  else delete query.favorite;
  const r = await mutate('folder', {
    id: folderEdit.id,
    name: $('folder-name').value,
    parent_id: $('folder-parent').value || null,
    kind: folderEdit.kind,
    query,
  });
  $('folder-dialog').close();
  if ($('organize-dialog').open) renderOrganize();
  else go('folder', '', r.id);
});
bind('organize-new', () => openFolder(null, view.folder && folder(view.folder)?.kind === 'manual' ? view.folder : ''));
bind('rename-save', async () => {
  await mutate('rename', { ...renameTarget, name: $('rename-name').value });
  $('rename-dialog').close();
});
bind('tags-add', () => changeTags(true));
bind('tags-remove', () => changeTags(false));
bind('delete-confirm', async () => {
  await mutate('delete/batch', { targets: deleteTargets.map(({ kind, id }) => ({ kind, id })) });
  if ($('note-dialog').open) renderAttachments();
  $('delete-dialog').close();
  toast(tr('已移入回收区'));
});
$('purge-input').oninput = () => {
  $('purge-confirm').disabled = $('purge-input').value !== purgeTarget?.confirm;
};
bind('purge-confirm', async () => {
  if ($('purge-input').value !== purgeTarget?.confirm) return;
  $('purge-confirm').disabled = true;
  try {
    const r = await api('purge', purgeTarget);
    $('purge-dialog').close();
    await load();
    if ($('note-dialog').open) renderAttachments();
    toast(r.cleanup_errors.length ? tr('记录已移除；部分副本清理失败') : tr('已永久移除图库内记录'));
  } finally {
    $('purge-confirm').disabled = false;
  }
});
bind('viewer-size', () => {
  const control = $('viewer-size'),
    original = control.dataset.original !== 'true';
  imageEditors.forEach(e => (original ? e.original(false) : e.fit(false)));
  document.querySelectorAll('.viewer-image:not(.image-editor)').forEach(w => w.classList.toggle('original', original));
  control.dataset.original = String(original);
  control.textContent =
    previewRows.length > 1 ? (original ? tr('全部适应窗口') : tr('全部原始尺寸')) : original ? tr('适应窗口') : tr('原始尺寸');
});
bind('viewer-back', () => openViewer(comparisonReturn, [], comparisonReturnLayout, null, comparisonContext));
bind('viewer-save-all', async () => {
  savingAll = true;
  updateViewerState();
  try {
    if (await window.figNestImageEdits.save()) toast(tr('已保存所有图片标注'));
    else toast(tr('仍有未保存的修改'), true);
  } finally {
    savingAll = false;
    updateViewerState();
  }
});
bind('viewer-fullscreen', () => {
  const full = $('viewer').classList.toggle('fill-window');
  $('viewer-fullscreen').textContent = full ? tr('恢复窗口') : tr('铺满窗口');
});
$('viewer-link').onchange = () => {
  if ($('viewer-link').checked && activeImageEditor) syncComparisonView(activeImageEditor, activeImageEditor.viewSnapshot());
};
$('viewer-link-label').title = tr('按图片相对位置和放大倍数联动；像素测距仍按各自图片计算。');
bind('viewer-prev', () => neighbor(-1));
bind('viewer-next', () => neighbor(1));
for (const id of ['export-library', 'export-folder', 'export-hidden']) $(id).onchange = exportCount;
bind('export-run', runExport);
bind('import-run', doImport);
bind('import-open', () => openImport(view.library, view.folder && folder(view.folder)?.kind === 'manual' ? view.folder : ''));
$('import-target').onchange = () => fillImportPreset($('import-target').value);
$('import-name').oninput = () => $('import-name').removeAttribute('data-default-name');
for (const id of ['file-picker', 'directory-picker'])
  $(id).onchange = e => {
    const files = [...e.target.files];
    selectFiles(files.map(file => ({ file, path: uploadPath(file) })));
    if (!$('import-target').value && files[0]?.webkitRelativePath) {
      $('import-name').value = files[0].webkitRelativePath.split('/')[0];
      $('import-name').removeAttribute('data-default-name');
    }
  };
$('attachment-picker').onchange = e => attachFiles([...e.target.files]);
for (const type of ['dragenter', 'dragover'])
  $('attachment-zone').addEventListener(type, e => {
    if (e.dataTransfer?.types?.includes('Files')) {
      e.preventDefault();
      e.stopPropagation();
      $('attachment-zone').classList.add('over');
    }
  });
$('attachment-zone').ondragleave = () => $('attachment-zone').classList.remove('over');
$('attachment-zone').ondrop = e => {
  e.preventDefault();
  e.stopPropagation();
  $('attachment-zone').classList.remove('over');
  attachFiles([...e.dataTransfer.files]);
};
document.addEventListener('dragenter', e => {
  if (document.querySelector('dialog[open]')) return;
  if (e.dataTransfer?.types?.includes('Files')) {
    e.preventDefault();
    dragDepth++;
    $('drop-overlay').hidden = false;
  }
});
document.addEventListener('dragover', e => {
  if (e.dataTransfer?.types?.includes('Files')) e.preventDefault();
});
document.addEventListener('dragleave', e => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) $('drop-overlay').hidden = true;
});
document.addEventListener('drop', async e => {
  if (!e.dataTransfer?.types?.includes('Files')) return;
  e.preventDefault();
  dragDepth = 0;
  $('drop-overlay').hidden = true;
  if (busyImport || (document.querySelector('dialog[open]') && !$('import-dialog').open)) return;
  try {
    const files = await droppedFiles(e.dataTransfer);
    if (busyImport) return;
    if (!files.length) throw Error(tr('未收到文件'));
    if (!$('import-dialog').open) openImport(view.library, folder(view.folder)?.kind === 'manual' ? view.folder : '');
    selectFiles(files);
  } catch (error) {
    toast(error.localizedMessage?.() ?? i18n.error(error), true);
  }
});
bind('export-open', () => openExport(view.library, view.folder));
bind('reload', () => load());
bind('mobile-nav-toggle', () => {
  if (innerWidth <= 700) {
    mobileNavOpen = !mobileNavOpen;
    inspectorFlyout = false;
  } else sidebarClosed = !sidebarClosed;
  syncPanels();
  if (mobileNavOpen) ($('navigation').querySelector('[aria-current]') || $('navigation').querySelector('button'))?.focus();
});
bind('nav-back', () => travel(true));
bind('nav-forward', () => travel(false));
bind('drawer-shade', dismissDrawer);
bind('settings-toolbar', () => openSettings());
bind('backup', async () => toast(pair('数据库备份：', 'Database backup: ') + (await api('backup', {})).path));
bind('shortcuts', () => $('shortcuts-dialog').showModal());
function applySearch() {
  const search = $('global-search').value;
  if (view.search === search) return;
  if (['home', 'history', 'trash', 'groups'].includes(view.mode)) {
    pushLocation();
    view = { ...newView('all'), search };
    render();
  } else {
    view.search = search;
    view.page = 1;
    renderGrid();
  }
  $('main').scrollTop = 0;
}
$('global-search').oninput = e => {
  if (!e.isComposing) applySearch();
};
$('global-search').addEventListener('compositionend', applySearch);
$('global-search').onkeydown = e => {
  if (e.key === 'Enter' && !e.isComposing) {
    applySearch();
    focusAsset(focusedCardID, 'card', true);
  }
};
document.querySelectorAll('[data-close]').forEach(b => {
  b.onclick = () => {
    if (b.dataset.close === 'note-dialog') return requestCloseNote();
    if (b.dataset.close === 'import-dialog' && busyImport) return;
    if (b.dataset.close === 'viewer') guardViewer(() => $('viewer').close());
    else $(b.dataset.close).close();
  };
});
bind('markup-stay', () => {
  pendingViewerAction = null;
  $('markup-leave').close();
});
bind('markup-discard', () => {
  const action = pendingViewerAction;
  pendingViewerAction = null;
  $('markup-leave').close();
  disposeImageEditors();
  action?.();
});
bind('markup-save-leave', async () => {
  const b = $('markup-save-leave');
  b.disabled = true;
  try {
    await window.figNestImageEdits.save();
    if (window.figNestImageEdits.dirty()) return;
    const action = pendingViewerAction;
    pendingViewerAction = null;
    $('markup-leave').close();
    action?.();
  } catch (error) {
    $('markup-leave-error').lastError = error;
    $('markup-leave-error').textContent = error.localizedMessage?.() ?? i18n.error(error);
    $('markup-leave-error').hidden = false;
  } finally {
    b.disabled = false;
  }
});
$('viewer').addEventListener('cancel', e => {
  e.preventDefault();
  guardViewer(() => $('viewer').close());
});
$('viewer').addEventListener('close', () => {
  if ($('viewer').open) return;
  viewerObserver.disconnect();
  disposeImageEditors();
  previewRows = [];
  previewScope = [];
  comparisonReturn = [];
  comparisonContext = null;
  $('viewer-grid').replaceChildren();
  $('viewer-annotation').replaceChildren();
  $('viewer-observe').replaceChildren();
  viewerButtons.clear();
});
window.addEventListener('beforeunload', e => {
  if (window.figNestPendingWork()) {
    e.preventDefault();
    e.returnValue = '';
  }
});
document.addEventListener(
  'keydown',
  e => {
    if (!$('viewer').open || document.querySelector('dialog[open]:not(#viewer)')) return;
    const editor = imageEditors.find(item => item.element.contains(e.target)) || activeImageEditor;
    if (editor && editor !== activeImageEditor) activateImageEditor(editor);
    if (editor?.key(e)) e.stopImmediatePropagation();
  },
  true
);
document.addEventListener(
  'keyup',
  e => {
    if ($('viewer').open) imageEditors.forEach(editor => editor.key(e));
  },
  true
);
window.addEventListener('blur', () => imageEditors.forEach(editor => editor.releaseKeys()));
$('import-dialog').addEventListener('cancel', e => {
  if (busyImport) e.preventDefault();
});
document.addEventListener(
  'click',
  e => {
    if (!$('context-menu').hidden && !$('context-menu').contains(e.target)) closeMenu();
  },
  true
);
document.addEventListener('keydown', e => {
  if (e.isComposing || e.defaultPrevented) return;
  const editing = e.target.closest('input,textarea,select,[contenteditable="true"]');
  const modal = document.querySelector('dialog[open]:not(#viewer)') || ($('viewer').open ? $('viewer') : null);
  const mod = e.metaKey || e.ctrlKey;
  if (!$('context-menu').hidden) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeMenu(true);
    }
    if (e.key === 'Tab') closeMenu();
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
      e.preventDefault();
      const items = [...$('context-menu').querySelectorAll('button:not(:disabled)')],
        at = items.indexOf(document.activeElement);
      const i =
        e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? items.length - 1
            : (at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[i]?.focus();
    }
    return;
  }
  if (mod && ['k', 'f'].includes(e.key.toLowerCase()) && !modal) {
    e.preventDefault();
    dismissDrawer();
    $('global-search').focus();
    $('global-search').select();
    return;
  }
  if (editing) return;
  if (modal) {
    if (modal.id === 'viewer' && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      neighbor(e.key === 'ArrowLeft' ? -1 : 1);
    }
    return;
  }
  if (e.key === 'Escape' && (mobileNavOpen || inspectorFlyout)) {
    e.preventDefault();
    dismissDrawer();
    return;
  }
  if (mod && ['[', ']'].includes(e.key)) {
    e.preventDefault();
    travel(e.key === '[');
    return;
  }
  if (mod && e.key.toLowerCase() === 'a' && $('image-grid')) {
    e.preventDefault();
    selectResult();
  } else if (e.key === ' ' && selected.size && !e.target.closest('button,a,summary')) {
    e.preventDefault();
    previewSelection();
  } else if (e.key === 'Enter' && mod) {
    e.preventDefault();
    compareSelected();
  } else if (e.key === 'Backspace' && mod && selected.size) {
    e.preventDefault();
    if (selected.size > 5000) return toast(tr('每次最多移动 5,000 项，请先缩小选择范围。'), true);
    openDelete([...selected].map(id => ({ kind: 'image', id, name: image(id).title })));
  } else if (e.key === 'Escape' && selected.size) clearSelection();
});
let layoutTier = innerWidth <= 700 ? 'mobile' : innerWidth <= 1000 ? 'compact' : 'wide';
window.addEventListener('resize', () => {
  const next = innerWidth <= 700 ? 'mobile' : innerWidth <= 1000 ? 'compact' : 'wide';
  if (next === layoutTier) return;
  layoutTier = next;
  inspectorFlyout = false;
  mobileNavOpen = false;
  syncPanels();
  closeMenu();
});
window.addEventListener(
  'scroll',
  e => {
    if (e.target !== $('context-menu') && !$('context-menu').hidden) closeMenu();
  },
  true
);
window.figNestOpenAsset = async query => {
  try {
    await load();
    const target = FigNestNavigation.parse(query);
    const row = image(target.id);
    if (!row || !core.isImage(row)) throw Error(tr('选定资产不存在或不是可标注图片'));
    FigNestNavigation.verify(target, await api('markup?id=' + encodeURIComponent(target.id)));
    guardViewer(() => {
      selected = new Set([row.id]);
      go(row.hidden ? 'hidden' : 'library', row.hidden ? '' : row.library_id);
      const position = filterRows().findIndex(item => item.id === row.id);
      if (position >= 0) {
        focusedCardID = row.id;
        movePage(1 + Math.floor(position / pageSize), false);
        focusAsset(row.id, 'card', true);
      }
      openViewer([row]);
    });
    return true;
  } catch (error) {
    if (!db.version) throw error;
    toast(error.localizedMessage?.() ?? i18n.error(error), true);
    return false;
  }
};
window.addEventListener('hashchange', () => {
  if (location.hash.startsWith('#asset?'))
    window.figNestOpenAsset(location.hash.slice(7)).catch(e => toast(i18n.error(e), true));
});
const startup = location.hash.startsWith('#asset?') ? window.figNestOpenAsset(location.hash.slice(7)) : load();
startup.catch(e => {
  $('content').setAttribute('aria-busy', 'false');
  $('content').replaceChildren(empty(tr('无法载入图库'), button(tr('重试'), load)));
  toast(pair('加载失败：', 'Could not load the library: ') + e.message, true);
});
