/* Small local line drawings shared by the workspace controls. */
(function (root) {
  const paths = {
    globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2C6 7 6 17 12 22c6-5 6-15 0-20z',
    sidebar: 'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1M9 4v16',
    detail: 'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1M15 4v16',
    back: 'M15 5l-7 7 7 7',
    forward: 'M9 5l7 7-7 7',
    down: 'M5 9l7 7 7-7',
    search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
    refresh: 'M20 10a8 8 0 1 0-1 7M20 4v6h-6',
    settings:
      'M10 3h4l.6 2.6 2 .9 2.3-1.3 2 3.4-1.9 1.9v3l1.9 1.9-2 3.4-2.3-1.3-2 .9L14 21h-4l-.6-2.6-2-.9-2.3 1.3-2-3.4L5 13.5v-3L3.1 8.6l2-3.4 2.3 1.3 2-.9L10 3zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    export: 'M12 15V3m-5 5 5-5 5 5M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7',
    plus: 'M12 5v14M5 12h14',
    close: 'M6 6l12 12M18 6 6 18',
    home: 'M3 8h18v12H3zM5 5h14M8 2h8M3 17l5-5 6 6 3-3 4 4M16 11v.5',
    grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    list: 'M3 5h2m4 0h12M3 12h2m4 0h12M3 19h2m4 0h12',
    star: 'M12 2.8l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5-5.8-3-5.8 3 1.1-6.5-4.7-4.6 6.5-.9z',
    unfiled: 'M6 4h12l3 10v6H3v-6zM3 14h5l2 3h4l2-3h5',
    library: 'M3 4h4v16H3zM10 4v16m3-15 4-1 4 15-4 1z',
    folder: 'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
    smart:
      'M10 19H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h6l2 3h8a1 1 0 0 1 1 1v3M19 16a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0m-1 2.5 3.5 3.5',
    groups: 'M3 7l9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4',
    duplicates: 'M9 9h12v12H9zM5 15H3V3h12v2',
    hidden:
      'M3 3l18 18M10 5.2c5.5-1 9.6 3 12 6.8-.6 1.2-1.5 2.4-2.6 3.5M6 6.5A16 16 0 0 0 2 12c2 4 6 7 10 7 1.9 0 3.4-.4 5-1.4M9.5 9.5a3.5 3.5 0 0 0 5 5',
    history: 'M4 10a8.5 8.5 0 1 1 1 7M4 5v5h5M12 7v5l3 2',
    trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
    filter: 'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    more: 'M5 12a.8.8 0 1 1-1.6 0 .8.8 0 1 1 1.6 0M12.8 12a.8.8 0 1 1-1.6 0 .8.8 0 1 1 1.6 0M20.6 12a.8.8 0 1 1-1.6 0 .8.8 0 1 1 1.6 0',
    preview: 'M2 12Q12-3 22 12 12 27 2 12zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    compare: 'M2 5h8v14H2zM14 5h8v14h-8z',
    tag: 'M3 3h9l9 9-9 9-9-9zM8 8h.1',
    file: 'M5 2h9l5 5v15H5zM14 2v6h5M9 13h6M9 17h4',
    note: 'M4 3h16v12l-6 6H4zM14 21v-6h6M8 8h8M8 12h5',
    save: 'M5 3h14v18l-7-5-7 5zM9 9h6M12 6v6',
    pan: 'M7 12V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v8c0 3-2 5-5 5h-3c-2 0-3-1-4-2L3 13c-1-1.5 1-3 2-2l2 2',
    zoom: 'M16 10a6 6 0 1 1-12 0 6 6 0 1 1 12 0M14.5 14.5 21 21M7.5 10h5M10 7.5v5',
    ruler: 'M3 15 15 3l6 6L9 21zM6 12l2 2m1-5 3 3m0-6 2 2',
    fit: 'M3 9V4h5M16 4h5v5M3 15v5h5m8 0h5v-5M7 8h10v8H7z',
    axes: 'M3 3h18v5H8v13H3zM12 3v2m5-2v2M3 12h2m-2 5h2',
    pen: 'M4 16 16 4a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3L8 20l-5 1zM14 6l4 4M4 16l4 4',
    undo: 'M4 10h10a6 6 0 0 1 0 12H8M10 4l-6 6 6 6',
    redo: 'M20 10H10a6 6 0 0 0 0 12h6M14 4l6 6-6 6',
    check: 'M4 12l5 5L20 6',
    keyboard: 'M2 5h20v14H2zM5 9h.25M9.5 9h.25M14 9h.25M18.5 9h.25M5 12h.25M9.5 12h.25M14 12h.25M18.5 12h.25M8 15h8',
    sort: 'M6 4v16m-4-4 4 4 4-4M11 5h10M12 10h7M14 15h3',
  };
  root.figNestIcon = name => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', paths[name]);
    svg.append(path);
    return svg;
  };
})(window);
