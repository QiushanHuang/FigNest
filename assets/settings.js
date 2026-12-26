'use strict';
let settingsQueue = Promise.resolve(),
  settingsPending = 0,
  settingsFailure = false,
  settingsLibraryID = '';
const queuedImportPresets = new Map();
const settingsLoaded = new Set();
let settingsSession = 0,
  settingsError = null;
window.figNestRefreshSettingsText = () => {
  if (settingsLoaded.has('storage')) {
    const terms = $('storage-summary').querySelectorAll('dt');
    const labels = [tr('素材'), tr('图库'), tr('托管文件'), tr('数据库')];
    terms.forEach((node, i) => (node.textContent = terms.length === 1 ? tr('正在计算…') : labels[i]));
  }
  const status = $('settings-status');
  if (settingsPending) status.textContent = tr('正在保存…');
  else if (settingsError) status.textContent = pair('未保存：', 'Not saved: ') + i18n.error(settingsError);
  else if (status.textContent) status.textContent = tr('已保存');
};
$('setting-language').onchange = e => {
  const value = e.target.value;
  saveSetting(() => chooseLanguage(value));
};
async function loadSettingsDetails(name) {
  if (!['storage', 'about'].includes(name) || settingsLoaded.has(name)) return;
  const session = settingsSession;
  settingsLoaded.add(name);
  const pane = $('pane-' + name);
  pane.setAttribute('aria-busy', 'true');
  try {
    if (name === 'storage') {
      const summary = $('storage-summary');
      summary.replaceChildren(el('dt', tr('正在计算…')));
      const s = await api('storage');
      if (session !== settingsSession) return;
      $('storage-path').value = s.path;
      summary.replaceChildren();
      for (const [label, value] of [
        [tr('素材'), s.assets],
        [tr('图库'), s.libraries],
        [tr('托管文件'), bytes(s.managed_bytes)],
        [tr('数据库'), bytes(s.database_bytes)],
      ])
        summary.append(el('dt', label), el('dd', String(value)));
    } else {
      const info = await api('app');
      if (session !== settingsSession) return;
      $('about-version').textContent = info.version + ' (' + info.build + ')';
      $('about-copyright').textContent = info.copyright;
    }
  } catch (error) {
    if (session !== settingsSession) return;
    settingsLoaded.delete(name);
    if (name === 'storage') $('storage-summary').replaceChildren();
    settingsError = error;
    $('settings-status').textContent = i18n.error(error);
  } finally {
    if (session === settingsSession) pane.setAttribute('aria-busy', 'false');
  }
}
function settingsTab(name) {
  loadSettingsDetails(name);
  for (const tab of ['display', 'import', 'storage', 'about']) {
    const active = tab === name;
    $('tab-' + tab).setAttribute('aria-selected', String(active));
    $('tab-' + tab).tabIndex = active ? 0 : -1;
    $('pane-' + tab).hidden = !active;
  }
}
function saveSetting(action) {
  settingsPending++;
  settingsFailure = false;
  settingsError = null;
  $('settings-status').textContent = tr('正在保存…');
  const task = settingsQueue.then(action);
  settingsQueue = task
    .catch(error => {
      settingsFailure = true;
      settingsError = error;
      $('settings-status').textContent = pair('未保存：', 'Not saved: ') + error.message;
      toast(error.message, true);
    })
    .finally(() => {
      settingsPending--;
      if (!settingsPending && !settingsFailure) $('settings-status').textContent = tr('已保存');
    });
  return settingsQueue;
}
function fillSettingsLibrary() {
  settingsLibraryID = $('setting-library').value;
  const l = lib(settingsLibraryID),
    o = l?.import_options || {};
  $('setting-library-options').hidden = !l;
  $('setting-import-empty').hidden = !!l;
  options($('setting-folder'), [['', tr('不指定')], ...manualOptions()], o.folder_id || '');
  $('setting-tags').value = (o.tags || []).join(', ');
  $('setting-hierarchy').checked = !!o.hierarchy;
  $('setting-auto-export').checked = o.auto_export !== false;
}
function saveImportSetting() {
  const lid = settingsLibraryID;
  if (!lid) return;
  const preset = {
    folder_id: $('setting-folder').value || null,
    tags: tags($('setting-tags').value),
    hierarchy: $('setting-hierarchy').checked,
    auto_export: $('setting-auto-export').checked,
  };
  const prior = queuedImportPresets.get(lid)?.preset || lib(lid)?.import_options;
  if (core.sameImportOptions(prior, preset)) return settingsQueue;
  const request = { preset };
  queuedImportPresets.set(lid, request);
  return saveSetting(async () => {
    try {
      const result = await api('import-options', { library_id: lid, options: preset });
      const l = lib(lid);
      if (l) l.import_options = result;
    } finally {
      if (queuedImportPresets.get(lid) === request) queuedImportPresets.delete(lid);
    }
  });
}
async function openSettings() {
  if (!db.version) await load();
  const dialog = $('settings-dialog');
  if (dialog.open) {
    dialog.querySelector('[aria-selected=true]')?.focus();
    return;
  }
  settingsSession++;
  settingsLoaded.clear();
  $('storage-path').value = '';
  const prefs = db.preferences;
  $('setting-language').value = i18n.preference;
  $('setting-theme').value = prefs.theme || 'light';
  $('setting-layout').value = prefs.layout || 'grid';
  $('setting-sort').value = prefs.sort || 'name';
  $('setting-thumbnail').value = prefs.thumbnail || 260;
  $('setting-thumbnail-label').textContent = (prefs.thumbnail || 260) + ' px';
  $('setting-inspector').checked = prefs.inspector !== false;
  $('setting-annotation_expanded').checked = prefs.annotation_expanded === true;
  options(
    $('setting-library'),
    db.libraries.map(l => [l.id, l.name]),
    view.library || db.libraries[0]?.id || ''
  );
  fillSettingsLibrary();
  $('settings-status').textContent = '';
  settingsFailure = false;
  settingsError = null;
  settingsTab('display');
  dialog.showModal();
}
for (const tab of ['display', 'import', 'storage', 'about']) {
  bind('tab-' + tab, () => settingsTab(tab));
  $('tab-' + tab).onkeydown = e => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    const tabs = ['display', 'import', 'storage', 'about'],
      index = tabs.indexOf(tab),
      next = tabs[(index + (e.key === 'ArrowRight' ? 1 : -1) + 4) % 4];
    settingsTab(next);
    $('tab-' + next).focus();
  };
}
for (const key of ['theme', 'layout', 'sort', 'thumbnail', 'inspector', 'annotation_expanded'])
  $('setting-' + key).onchange = e => {
    const value = ['inspector', 'annotation_expanded'].includes(key)
      ? e.target.checked
      : key === 'thumbnail'
        ? Number(e.target.value)
        : e.target.value;
    saveSetting(() => preference({ [key]: value }));
  };
$('setting-thumbnail').oninput = e => ($('setting-thumbnail-label').textContent = e.target.value + ' px');
$('setting-library').onchange = async () => {
  const target = $('setting-library').value;
  $('setting-library').value = settingsLibraryID;
  const controls = ['setting-library', 'setting-folder', 'setting-tags', 'setting-hierarchy', 'setting-auto-export'];
  controls.forEach(id => ($(id).disabled = true));
  $('pane-import').setAttribute('aria-busy', 'true');
  try {
    await saveImportSetting();
    await settingsQueue;
    if (!settingsFailure) {
      $('setting-library').value = target;
      fillSettingsLibrary();
    }
  } finally {
    controls.forEach(id => ($(id).disabled = false));
    $('pane-import').setAttribute('aria-busy', 'false');
  }
};
for (const id of ['setting-folder', 'setting-tags', 'setting-hierarchy', 'setting-auto-export'])
  $(id).onchange = saveImportSetting;
bind('storage-reveal', () => api('storage/reveal', {}));
async function closeSettings() {
  await saveImportSetting();
  document.activeElement?.blur();
  await settingsQueue;
  $('settings-dialog').close();
  if (settingsFailure) toast(tr('部分更改未保存，可重新打开设置重试'), true);
}
bind('settings-done', closeSettings);
$('settings-dialog').addEventListener('cancel', e => {
  e.preventDefault();
  closeSettings();
});
window.addEventListener('fignest:settings', () => openSettings().catch(e => toast(e.message, true)));
document.addEventListener(
  'keydown',
  e => {
    if (core.isSettingsShortcut(e)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      openSettings().catch(error => toast(error.message, true));
    }
  },
  true
);
