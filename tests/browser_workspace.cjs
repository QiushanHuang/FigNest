/* Optional integration check. Playwright drives a temporary CLI store, never a personal library. */
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const { once } = require('node:events');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..'),
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fignest-workspace-'));
const data = path.join(tmp, 'store'),
  python = process.env.PYTHON || 'python3';
const source = path.join(tmp, 'fixtures');
fs.mkdirSync(source);
const entries = Array.from({ length: 63 }, (_, i) => 'Plot ' + (i + 1) + '.svg');
const svg = n => '<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="720"><text x="8" y="60">' + n + '</text></svg>';
const config = { title: '实验 A', roots: [{ id: 'demo', label: 'Demo', path: source }], overrides: {} };
for (const [i, file] of entries.entries()) {
  fs.writeFileSync(path.join(source, file), svg(i));
  config.overrides['demo:' + file] = {
    group: 'Series ' + (i % 3),
    tags: i % 2 ? ['Blue'] : ['Red'],
    fields: i % 3 ? { rate: '未标注' } : {},
  };
}
const confPath = path.join(tmp, 'config.json');
fs.writeFileSync(confPath, JSON.stringify(config));
const args = ['scripts/library.py', '--data', data];
const command = (...params) => JSON.parse(execFileSync(python, [...args, ...params], { cwd: root }));
command('import', '--config', confPath);

async function check(page, url) {
  const errors = [],
    requests = [];
  page.setDefaultTimeout(5500);
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => requests.push(new URL(r.url()).pathname));
  const $ = s => page.locator(s),
    button = (s, name) => $(s).getByRole('button', { name, exact: true });
  const key = key => page.keyboard.press(key),
    title = () => $('.heading h2').innerText(),
    count = () => $('.result-count').innerText();
  const nav = label => $('.navbutton').filter({ hasText: label }).first().click();
  const waitClose = id => $(id).waitFor({ state: 'hidden' });
  const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const widthOK = async () => {
    const overflow = await page.evaluate(() =>
      [...document.querySelectorAll('html,body,#main,#content,.appbar,.selection-dock,dialog[open],.viewer-bar')]
        .filter(n => n.clientWidth && n.scrollWidth > n.clientWidth + 2)
        .map(n => [n.id || n.className, n.scrollWidth, n.clientWidth])
    );
    assert.deepEqual(overflow, []);
  };
  await page.goto(url);
  await nav('实验 A');
  assert.equal(await count(), '63 份素材');
  const target = await $('.asset-thumb').nth(3).elementHandle();
  const pos = await target.boundingBox();
  await target.click();
  await settle();
  assert(await target.evaluate(n => n.isConnected));
  assert.deepEqual(await target.boundingBox(), pos);
  await target.dblclick();
  await $('#viewer[open]').waitFor();
  await key('Escape');
  await waitClose('#viewer');
  await $('.asset-select').nth(4).check();
  assert.match(await $('#selection-bar').innerText(), /已选 2 项/);
  await $('.asset-card').nth(4).focus();
  await key('Control+Enter');
  await $('#viewer-grid.paired').waitFor();
  assert.equal(await $('.image-editor').count(), 2);
  await button('#viewer-observe', '标注工具').click();
  await $('#viewer-annotation .image-toolbox:visible').waitFor();
  assert.equal(await $('#viewer-grid .image-toolbox').count(), 0);
  const heights = await $('.image-viewport').evaluateAll(nodes => nodes.map(n => n.clientHeight));
  assert.equal(heights[0], heights[1]);
  await $('.image-viewport').nth(1).click();
  assert.equal(await $('#viewer-annotation .image-toolbox:visible').count(), 1);
  await $('#viewer-link').check();
  await button('#viewer-observe', '放大').click();
  await page.waitForFunction(() => imageEditors.every(editor => editor.viewSnapshot()?.zoom > 1.2));
  await button('.panel-heading', '单独查看').nth(1).click();
  await $('#viewer-back').click();
  assert.equal(await $('.image-editor').count(), 2);
  assert(await $('#viewer-link').isChecked(), 'returning to a comparison must retain the link');
  await page.waitForFunction(() => imageEditors.every(editor => editor.viewSnapshot()?.zoom > 1.2));
  assert(await $('.viewer-panel').nth(1).locator('.panel-current').isVisible());
  // The shared toolbox must write only to the active image, including after a round trip.
  await button('#viewer-observe', '标注工具').click();
  await button('#viewer-annotation', '矩形').click();
  await settle();
  const box = await $('.image-viewport').nth(1).boundingBox();
  await page.mouse.move(box.x + box.width * 0.36, box.y + box.height * 0.4);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.61, box.y + box.height * 0.55, { steps: 4 });
  await page.mouse.up();
  await $('#viewer [data-close]').click();
  await $('#markup-leave[open]').waitFor();
  await $('#markup-stay').click();
  await button('#viewer-observe', '保存标注').click();
  await page.waitForFunction(() => !window.figNestImageEdits.dirty());
  const [left, right] = await page.evaluate(() => Promise.all(previewRows.map(r => api('markup?id=' + r.id))));
  assert.equal(left.revision, 0);
  assert.equal(right.revision, 1);
  assert.equal(right.document.shapes[0].type, 'rect');
  const exact = await page.evaluate(() =>
    new URLSearchParams({
      id: previewRows[1].id,
      blob: previewRows[1].blob,
      revision: 1,
    }).toString()
  );
  await $('#viewer [data-close]').click();
  await waitClose('#viewer');
  await key('Escape');
  await $('.asset-card').first().focus();
  await key('End');
  assert.equal(await $('.asset-card:focus .asset-title').innerText(), 'Plot 63');
  await key('Shift+Home');
  assert.match(await $('#selection-bar').innerText(), /已选 63 项/);
  await key('Escape');
  await $('#filter-toggle').click();
  await $('#filter-panel').getByLabel('rate').selectOption({ label: '缺少此项' });
  assert.equal(await count(), '21 份素材');
  assert.equal(await $('.save-filter:visible').count(), 0);
  await $('#filter-panel').getByLabel('rate').selectOption({ label: '未标注' });
  assert.equal(await count(), '42 份素材');
  await $('#filter-panel').getByLabel('标签').selectOption('Blue');
  await $('.save-filter').click();
  assert.equal(await $('#smart-tags').inputValue(), 'Blue');
  await $('#folder-name').fill('Blue series');
  await $('#folder-save').click();
  await waitClose('#folder-dialog');
  assert.equal(await count(), '21 份素材');
  await $('#nav-back').click();
  assert.equal(await title(), '实验 A');
  assert.equal(await count(), '21 份素材');
  await $('#nav-forward').click();
  assert.equal(await title(), 'Blue series');
  await $('#global-search').fill('absent');
  await button('#main', '在全部素材中搜索').click();
  assert.equal(await $('#global-search').inputValue(), 'absent');
  await button('#main', '清除筛选').click();
  assert.equal(await count(), '63 份素材');
  await $('.asset-select').first().check();
  await $('#global-search').fill('Plot 23');
  assert.match(await $('#selection-bar').innerText(), /不在当前筛选/);
  await button('#selection-bar', '查看已选').click();
  assert.equal(await count(), '1 份素材');
  await button('#selection-bar', '返回浏览').click();
  assert.equal(await $('#global-search').inputValue(), 'Plot 23');
  await $('#global-search').fill('');
  await button('#selection-bar', '取消选择').click();
  await $('.asset-thumb').first().click();
  await $('.note-text').click();
  await $('#note-text').fill('Keep this draft');
  await key('Escape');
  await $('#note-leave[open]').waitFor();
  await $('#note-stay').click();
  assert.equal(await $('#note-text').inputValue(), 'Keep this draft');
  await page.route('**/api/attachment/begin', async route => {
    const body = route.request().postDataJSON();
    if (body.filename === 'second.txt') return route.fulfill({ status: 400, json: { error: 'test error' } });
    return route.continue();
  });
  await $('#attachment-picker').setInputFiles(
    ['first.txt', 'second.txt'].map(name => ({ name, mimeType: 'text/plain', buffer: Buffer.from('sample') }))
  );
  await $('#attachment-list a').waitFor();
  assert.match(await $('#attachment-progress').innerText(), /已保存 1/);
  assert.equal(await $('#note-text').inputValue(), 'Keep this draft');
  await $('#note-save').click();
  await waitClose('#note-dialog');
  assert.equal(await $('.note-text').innerText(), 'Keep this draft');
  await key('Escape');
  await $('#settings-toolbar').click();
  await settle();
  assert.equal(requests.filter(x => x === '/api/storage').length, 0, 'opening Display must not stat every blob');
  await $('#tab-storage').click();
  await $('#storage-summary dd').first().waitFor();
  assert.equal(requests.filter(x => x === '/api/storage').length, 1);
  await $('#tab-display').click();
  await $('#setting-theme').selectOption('dark');
  await $('#settings-done').click();
  await waitClose('#settings-dialog');
  await $('body.dark').waitFor();
  await button('#main', '列表').click();
  await $('.list-view').waitFor();
  await $('.asset-select').first().check();
  await $('.asset-select').nth(1).check();
  for (const w of [1440, 1220, 1024, 1001, 1000, 820, 720, 700, 390, 375, 320]) {
    await page.setViewportSize({ width: w, height: 740 });
    await settle();
    await widthOK();
  }
  await $('#details-toggle').click();
  await $('.inspector:visible').waitFor();
  await key('Escape');
  assert.equal(await $('.inspector:visible').count(), 0);
  await $('#mobile-nav-toggle').click();
  await nav('实验 A');
  await waitClose('#sidebar');
  await button('#selection-bar', '取消选择').click();
  await $('#import-open').click();
  await widthOK();
  const payload = Array.from({ length: 67 }, (_, i) => ({
    name: 'New ' + i + '.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(svg(i)),
  }));
  await $('#file-picker').setInputFiles(payload);
  await $('#import-export').uncheck();
  await $('#import-run').click();
  await waitClose('#import-dialog');
  assert.equal(requests.filter(x => x === '/api/import/add').length, 2, '67 small files should take two requests');
  assert.equal(await count(), '130 份素材');
  await $('#export-open').click();
  await $('#export-run').click();
  await $('#export-result a').first().waitFor();
  assert.match(await $('#export-result').innerText(), /130/);
  await $('#export-dialog [data-close]').click();
  await page.reload();
  await $('body.dark').waitFor();
  assert.equal(command('state').images.length, 130);
  // A stale external reference may not silently open a different revision.
  assert.equal(await page.evaluate(q => window.figNestOpenAsset(q), exact.replace('revision=1', 'revision=0')), false);
  assert.equal(await $('#viewer[open]').count(), 0);
  assert.equal(await page.evaluate(q => window.figNestOpenAsset(q), exact), true);
  await $('#viewer-grid [data-shape]').first().waitFor();
  assert.equal(await $('#viewer-title').innerText(), 'Plot 5');
  await $('#viewer [data-close]').click();
  assert.deepEqual(errors, []);
  console.log(
    'PASS real temporary library, layout stability, comparison, keyboard, filters, history, narrow drawers, settings, import and export'
  );
}

(async () => {
  const server = spawn(python, [...args, 'serve'], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] });
  let browser;
  try {
    const { url } = JSON.parse(
      (
        await Promise.race([
          once(server.stdout, 'data'),
          once(server, 'exit').then(() => {
            throw Error('Test service failed to start');
          }),
        ])
      )[0].toString()
    );
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1320, height: 820 }, locale: 'zh-CN' });
    await check(page, url);
  } finally {
    if (browser) await browser.close();
    if (server.exitCode === null) {
      server.kill();
      await once(server, 'exit');
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
