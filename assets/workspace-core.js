/* Pure workspace behavior, shared by the UI and Node regression suite. */
(function (root, factory) {
  const core = factory();
  if (typeof module === 'object' && module.exports) module.exports = core;
  else root.FigNestCore = core;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  function descendants(folders, id) {
    const children = new Map();
    for (const f of folders) {
      if (!children.has(f.parent_id)) children.set(f.parent_id, []);
      children.get(f.parent_id).push(f.id);
    }
    // Set iteration includes newly discovered nodes. Each edge is visited once.
    const found = new Set([id]);
    for (const parent of found) for (const child of children.get(parent) || []) found.add(child);
    return found;
  }
  function rangeSelection(previous, order, anchor, target, additive) {
    const result = additive ? new Set(previous) : new Set();
    const a = order.indexOf(anchor),
      b = order.indexOf(target);
    if (a < 0 || b < 0) {
      result.add(target);
      return result;
    }
    for (const id of order.slice(Math.min(a, b), Math.max(a, b) + 1)) result.add(id);
    return result;
  }
  const isImage = row => (row.asset_kind ? row.asset_kind === 'image' : /\.(svg|png|jpe?g|webp|gif|bmp)$/i.test(row.filename));
  function activeFilters(view) {
    const result = [];
    for (const key of ['search', 'kind', 'group', 'tag'])
      if (String(view[key] || '').trim()) result.push({ kind: key, key, value: String(view[key]).trim() });
    for (const [key, value] of Object.entries(view.filters || {}))
      if (value || value === null) result.push({ kind: 'field', key, value });
    return result;
  }
  function removeFilter(view, token) {
    const result = { ...view, filters: { ...view.filters }, page: 1 };
    if (token.kind === 'field') delete result.filters[token.key];
    else result[token.key] = '';
    return result;
  }
  const widenSearch = view => ({
    ...view,
    mode: 'all',
    library: '',
    folder: '',
    group: '',
    filters: {},
    onlySelected: false,
    page: 1,
  });
  // Smart-folder queries cannot encode manual-folder membership or these derived views.
  const canSaveBrowse = view =>
    !view.onlySelected &&
    !view.folder &&
    !Object.values(view.filters || {}).includes(null) &&
    ['all', 'library', 'favorites'].includes(view.mode);
  function selectionSummary(ids, matching) {
    const picked = ids instanceof Set ? ids : new Set(ids),
      visibleIDs = matching instanceof Set ? matching : new Set(matching);
    let visible = 0;
    for (const id of picked) if (visibleIDs.has(id)) visible++;
    return { total: picked.size, visible, outside: picked.size - visible };
  }
  function gridNeighbor(ids, current, key, columns = 1) {
    const index = Math.max(0, ids.indexOf(current));
    if (key === 'Home') return ids[0];
    if (key === 'End') return ids[ids.length - 1];
    const next = index + ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[key] || 0);
    return ids[next] || ids[index];
  }
  const folderMembershipState = (count, total) => ({
    checked: total > 0 && count === total,
    indeterminate: count > 0 && count < total,
  });
  function comparisonColumns(count, width, height, ratios = []) {
    if (count <= 1 || width < 700) return 1;
    let best = 2,
      bestScore = -1;
    for (const cols of [...new Set([2, count])]) {
      const rows = Math.ceil(count / cols),
        cellWidth = (width - 12 * (cols - 1)) / cols;
      if (cellWidth < 190) continue;
      const availableWidth = Math.max(1, cellWidth - 56),
        availableHeight = Math.max(1, (height - 12 * (rows - 1)) / rows - 146);
      const score = Math.min(
        ...Array.from({ length: count }, (_, index) => {
          const ratio = ratios[index] || 5 / 3,
            h = Math.min(availableHeight, availableWidth / ratio);
          return h * h * ratio;
        })
      );
      if (score > bestScore) {
        best = cols;
        bestScore = score;
      }
    }
    return best;
  }
  function comparisonRows(rows, clicked) {
    const unique = [...new Map([...rows, ...(clicked ? [clicked] : [])].filter(Boolean).map(row => [row.id, row])).values()];
    return unique.length >= 2 && unique.length <= 4 && unique.every(isImage) ? unique : [];
  }
  const byName = new Intl.Collator(undefined, { numeric: true }).compare;
  const compare = {
    updated: (a, b) => b.updated.localeCompare(a.updated),
    size: (a, b) => b.bytes - a.bytes,
    kind: (a, b) => a.asset_kind.localeCompare(b.asset_kind) || a.title.localeCompare(b.title),
    name: (a, b) => byName(a.title, b.title),
  };

  const searchable = row =>
    [
      row.title,
      row.filename,
      row.relative_path,
      row.note,
      row.caption,
      row.group,
      ...(row.tags || []),
      ...Object.values(row.fields || {}),
    ]
      .join(' ')
      .toLocaleLowerCase();
  function predicate(query, text = searchable) {
    const words = (query.search || '').toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const fields = Object.entries(query.fields || {}).filter(([, v]) => v !== ''),
      tags = query.tags || [];
    return row => {
      if (
        (query.library_id && row.library_id !== query.library_id) ||
        (query.group && row.group !== query.group) ||
        (query.kind && row.asset_kind !== query.kind) ||
        (query.favorite !== undefined && Boolean(row.favorite) !== query.favorite)
      )
        return false;
      for (const tag of tags) if (!row.tags?.includes(tag)) return false;
      for (const [k, v] of fields) {
        const value = Object.hasOwn(row.fields || {}, k) ? row.fields[k] : undefined;
        if (v === null ? value !== undefined && value !== '' : value !== v) return false;
      }
      if (!words.length) return true;
      const haystack = text(row);
      return words.every(w => haystack.includes(w));
    };
  }
  function matches(row, query) {
    return predicate(query)(row);
  }

  // This index lives for exactly one state response. Keep one ordering and one
  // query, and only build search strings if the user actually enters text.
  function createBrowseIndex({ images, folders, libraries }) {
    const index = rows => new Map(rows.map(r => [r.id, r]));
    const byID = index(images),
      byFolder = index(folders),
      byLibrary = index(libraries);
    const covers = new Map(),
      counts = { all: 0, hidden: 0, unfiled: 0, duplicates: 0, favorites: 0 };
    for (const r of images) {
      if (r.hidden) {
        counts.hidden++;
        continue;
      }
      counts.all++;
      if (!r.folders.length) counts.unfiled++;
      if (r.favorite) counts.favorites++;
      if (r.duplicate_count > 1) counts.duplicates++;
      if (!covers.has(r.library_id)) covers.set(r.library_id, []);
      const cover = covers.get(r.library_id);
      if (cover.length < 4) cover.push(r);
    }
    const strings = new WeakMap();
    const text = row => {
      if (!strings.has(row)) strings.set(row, searchable(row));
      return strings.get(row);
    };
    let sortKey, ordered, scopeKey, scopeRows, queryKey, result;
    const scope = (v, selected, sort = 'name') => {
      const key = JSON.stringify([sort, v.mode, v.library, v.folder]);
      if (!v.onlySelected && key === scopeKey) return scopeRows;
      if (sort !== sortKey) {
        sortKey = sort;
        ordered = images.slice().sort(compare[sort] || compare.name);
      }
      scopeKey = v.onlySelected ? null : key;
      queryKey = null;
      const branch = v.folder ? descendants(folders, v.folder) : null;
      const inside = id => branch.has(id);
      scopeRows = ordered.filter(r =>
        v.onlySelected
          ? selected.has(r.id)
          : (v.mode === 'hidden' ? r.hidden : !r.hidden) &&
            (!v.library || r.library_id === v.library) &&
            (!branch || r.folders.some(inside) || r.smart_folders?.some(inside)) &&
            (v.mode !== 'favorites' || r.favorite) &&
            (v.mode !== 'unfiled' || !r.folders.length) &&
            (v.mode !== 'duplicates' || r.duplicate_count > 1)
      );
      return scopeRows;
    };
    function results(v, sort, selected) {
      const rows = scope(v, selected, sort);
      const key = JSON.stringify([v.search, v.kind, v.tag, v.group, v.filters]);
      if (queryKey !== key) {
        queryKey = key;
        result = activeFilters(v).length
          ? rows.filter(
              predicate({ search: v.search, kind: v.kind, group: v.group, fields: v.filters, tags: v.tag ? [v.tag] : [] }, text)
            )
          : rows;
      }
      return result;
    }
    return { byID, byFolder, byLibrary, counts, covers, scope, results };
  }

  // null is a local filter for missing data. A literal "未标注" remains searchable.
  function facets(rows) {
    const values = new Map(),
      occurrences = new Map(),
      tags = new Map(),
      kinds = new Map();
    const count = (map, name) => map.set(name, (map.get(name) || 0) + 1);
    for (const row of rows) {
      count(kinds, row.asset_kind);
      for (const tag of row.tags || []) count(tags, tag);
      for (const [k, v] of Object.entries(row.fields || {})) {
        if (!values.has(k)) values.set(k, new Set());
        if (v !== '') {
          values.get(k).add(v);
          count(occurrences, k);
        }
      }
    }
    const fields = new Map();
    for (const key of [...values.keys()].sort(byName)) {
      const list = [...values.get(key)].sort(byName);
      if ((occurrences.get(key) || 0) < rows.length) list.push(null);
      fields.set(key, list);
    }
    return { fields, tags, kinds };
  }

  // Small files share a request. A large file goes alone to stay under the
  // existing API body limit after base64 encoding and JSON framing.
  function uploadBatches(files, limit = 2 * 1024 ** 2, maxCount = 64) {
    const batches = [];
    let group = [],
      size = 0;
    for (const item of files) {
      if (group.length && (size + item.file.size > limit || group.length >= maxCount)) {
        batches.push(group);
        group = [];
        size = 0;
      }
      group.push(item);
      size += item.file.size;
    }
    if (group.length) batches.push(group);
    return batches;
  }
  const isSettingsShortcut = event =>
    Boolean((event.metaKey || event.ctrlKey) && event.key === ',' && !event.altKey && !event.shiftKey);
  const sameImportOptions = (a = {}, b = {}) =>
    (a.folder_id || null) === (b.folder_id || null) &&
    JSON.stringify(a.tags || []) === JSON.stringify(b.tags || []) &&
    Boolean(a.hierarchy) === Boolean(b.hierarchy) &&
    (a.auto_export !== false) === (b.auto_export !== false);
  return {
    facets,
    createBrowseIndex,
    uploadBatches,
    descendants,
    rangeSelection,
    isImage,
    activeFilters,
    removeFilter,
    widenSearch,
    canSaveBrowse,
    selectionSummary,
    gridNeighbor,
    folderMembershipState,
    comparisonColumns,
    comparisonRows,
    matches,
    isSettingsShortcut,
    sameImportOptions,
  };
});
