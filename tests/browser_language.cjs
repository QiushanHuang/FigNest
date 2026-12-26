/* Optional integration test. This creates and removes only its own temporary store. */
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { spawn, execFileSync } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const root = path.resolve(__dirname, '..'),
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fignest-lang-'));
const py = process.env.PYTHON || 'python3',
  cli = ['scripts/library.py', '--data', tmp];
const saved = () => JSON.parse(execFileSync(py, [...cli, 'state'], { cwd: root })).preferences.language;

async function run(browser, url) {
  const p = await browser.newPage({ locale: 'en-US', viewport: { width: 1250, height: 850 } });
  const $ = s => p.locator(s),
    by = (selector, name) => $(selector).getByRole('button', { name, exact: true });
  p.setDefaultTimeout(7000);
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  const select = async (value, id = 'language') => {
    await $('#' + id).selectOption(value);
    await p.waitForFunction(
      value => document.getElementById('language').value === value && languagePending === 0 && settingsPending === 0,
      value
    );
    assert.equal(await $('html').getAttribute('lang'), value === 'zh-CN' ? 'zh-CN' : 'en');
    assert.equal(saved(), value);
  };
  await p.goto(url);
  await $('.welcome').waitFor();
  assert.equal(await $('html').getAttribute('lang'), 'en');
  assert.equal(await $('#language').inputValue(), 'system');
  assert.equal(await $('#import-open').innerText(), 'Import');
  await select('zh-CN');
  await $('#settings-toolbar').click();
  assert.equal(await $('#settings-title').innerText(), '设置');
  await select('en', 'setting-language');
  assert.equal(await $('#settings-title').innerText(), 'Settings');
  await $('#tab-import').click();
  assert.match(await $('#setting-import-empty').innerText(), /Import a library/);
  await $('#settings-done').click();
  await p.reload();
  await $('.welcome').waitFor();
  assert.equal(await $('#language').inputValue(), 'en');
  // Use literal translations as user names. Switching languages may not touch them.
  await $('#import-open').click();
  await $('#file-picker').setInputFiles(
    ['收藏', 'Favorites', '未分组'].map((label, i) => ({
      name: label + '.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="810" height="420"><text x="10" y="50">' + i + '</text></svg>'
      ),
    }))
  );
  assert.equal(await $('#import-name').inputValue(), 'New library');
  await $('#import-name').fill('图库');
  await $('#import-options summary').click();
  await $('#import-tags').fill('收藏, English');
  await $('#import-export').uncheck();
  await $('#import-run').click();
  await $('.asset-thumb').first().waitFor();
  assert.equal(await $('.heading h2').innerText(), '图库');
  assert.equal(await $('.result-count').innerText(), '3 assets');
  assert.equal(await $('.asset-meta').first().locator('span').first().innerText(), 'Ungrouped');
  await $('#global-search').fill('ungrouped');
  assert.equal(await $('.result-count').innerText(), '3 assets');
  await $('#global-search').fill('Favorites');
  assert.equal(await $('.result-count').innerText(), '1 asset');
  await $('.asset-thumb').first().click();
  const id = await $('.asset-card').getAttribute('data-id');
  await select('zh-CN');
  assert.equal(await $('#global-search').inputValue(), 'Favorites');
  assert.equal(await $('.result-count').innerText(), '1 份素材');
  assert.equal(await $('.asset-card.selected').getAttribute('data-id'), id);
  assert.equal(await $('.asset-title').first().innerText(), 'Favorites');
  await $('.note-text').click();
  const data = '收藏 + 保存 + Favorites + {name} <em>中文</em>';
  await $('#note-text').fill(data);
  await p.keyboard.press('Control+,');
  await select('en', 'setting-language');
  await $('#settings-done').click();
  assert.equal(await $('#note-title').innerText(), 'Favorites');
  assert.equal(await $('#note-text').inputValue(), data);
  assert.equal(await $('#note-save').innerText(), 'Save');
  await p.keyboard.press('Escape');
  await $('#note-leave[open]').waitFor();
  assert.equal(await $('#note-leave-title').innerText(), 'Save changes to this note?');
  await $('#note-save-leave').click();
  await $('#note-dialog').waitFor({ state: 'hidden' });
  await p.waitForFunction(value => document.querySelector('.note-text')?.textContent === value, data);
  await $('#global-search').fill('');
  await $('.asset-card').nth(2).waitFor();
  const other = $('.asset-card:not(.selected) .asset-select').first();
  await other.check();
  await by('#selection-bar', 'Compare').click();
  await p.waitForFunction(() => imageEditors.length === 2 && imageEditors.every(e => e.getState().ready));
  await $('#viewer-link').check();
  await by('#viewer-observe', 'Zoom in').click();
  await by('#viewer-observe', 'Annotation tools').click();
  await by('#viewer-annotation', 'Text').click();
  await $('#viewer-annotation input[type=text]').fill(data);
  const stage = await $('.image-viewport').first().elementHandle();
  await select('zh-CN', 'viewer-language');
  assert.equal(await stage.evaluate(n => n.isConnected), true);
  assert.equal(await $('#viewer-annotation input[type=text]').inputValue(), data);
  assert.equal(await $('#viewer-link').isChecked(), true);
  assert.equal(await $('#viewer-title').innerText(), '2 图对比');
  const button = $('#viewer-observe [data-command=expand]');
  assert.equal(await button.getAttribute('aria-controls'), await $('#viewer-annotation .image-toolbox').getAttribute('id'));
  await select('en', 'viewer-language');
  assert.equal(await $('#viewer-title').innerText(), 'Compare 2 images');
  await $('#viewer [data-close]').click();
  await $('#markup-leave[open]').waitFor();
  assert.equal(await $('#markup-leave-title').innerText(), 'Unsaved annotations');
  await $('#markup-discard').click();
  await $('#viewer').waitFor({ state: 'hidden' });
  // Real server error, then a language switch with a form still open.
  await $('.nav-heading button[aria-label*="smart folder"]').click();
  await $('#context-menu').getByRole('menuitem', { name: 'New folder', exact: true }).click();
  await $('#folder-save').click();
  await $('#folder-dialog #toast').waitFor();
  assert.equal(await $('#toast').innerText(), 'Enter a folder name.');
  await $('#folder-name').fill('New folder');
  await p.keyboard.press('Control+,');
  await select('zh-CN', 'setting-language');
  await $('#settings-done').click();
  assert.equal(await $('#folder-title').innerText(), '新建文件夹');
  assert.equal(await $('#folder-name').inputValue(), 'New folder');
  await $('#folder-save').click();
  await $('#folder-dialog').waitFor({ state: 'hidden' });
  await select('en');
  assert.equal(await $('.heading h2').innerText(), 'New folder');
  await $('#navigation [data-key=grid]').click();
  await $('.asset-thumb').first().click();
  await p.keyboard.press('Control+Backspace');
  await $('#delete-dialog[open]').waitFor();
  assert.match(await $('#delete-summary').innerText(), /to Recovery/);
  await $('#delete-confirm').click();
  await $('#delete-dialog').waitFor({ state: 'hidden' });
  await $('#navigation [data-key=trash]').click();
  await $('#main .folder-row .danger').click();
  await $('#purge-input').fill('Delete permanently');
  assert.equal(await $('#purge-confirm').isEnabled(), true);
  await p.keyboard.press('Control+,');
  await select('zh-CN', 'setting-language');
  await $('#settings-done').click();
  assert.equal(await $('#purge-input').inputValue(), '');
  assert.equal(await $('#purge-confirm').isDisabled(), true);
  assert.equal(await $('#purge-title').innerText(), '永久删除');
  await $('#purge-dialog [data-close]').click();
  await $('#main .folder-row button').first().click();
  await $('#main .empty').waitFor();
  // Simulate one failed write. Both selectors should roll back to the committed value.
  await p.route('**/api/preferences', route => route.fulfill({ status: 400, json: { error: 'invalid interface language' } }), {
    times: 1,
  });
  await $('#language').selectOption('en');
  await p.waitForFunction(() => languagePending === 0 && document.documentElement.lang === 'zh-CN');
  assert.equal(saved(), 'zh-CN');
  assert.equal(await $('#language').inputValue(), 'zh-CN');
  assert.equal(await $('#setting-language').inputValue(), 'zh-CN');
  assert.match(await $('#toast').innerText(), /界面语言/);
  await p.evaluate(() => Promise.all([chooseLanguage('en'), chooseLanguage('zh-CN'), chooseLanguage('system')]));
  assert.equal(saved(), 'system');
  const alt = await browser.newPage({ locale: 'zh-CN' });
  await alt.goto(url);
  await alt.locator('.library-card').waitFor();
  assert.equal(await alt.locator('html').getAttribute('lang'), 'zh-CN');
  await alt.locator('#language').selectOption('zh-CN');
  await alt.waitForFunction(() => languagePending === 0);
  await p.bringToFront();
  await p.evaluate(() => window.dispatchEvent(new Event('focus')));
  await p.waitForFunction(() => document.documentElement.lang === 'zh-CN');
  await alt.close();
  await select('en');
  await p.reload();
  await $('.library-card').waitFor();
  assert.equal(await $('#language').inputValue(), 'en');
  assert.deepEqual(errors, []);
  console.log(
    'PASS bilingual workspace, user labels, note/annotation drafts, recovery phrases, failed saves, rapid changes and second client'
  );
}

(async () => {
  const s = spawn(py, [...cli, 'serve'], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] });
  let browser;
  try {
    const { url } = JSON.parse(
      (
        await Promise.race([
          once(s.stdout, 'data'),
          once(s, 'exit').then(() => {
            throw Error('Could not start test service');
          }),
        ])
      )[0].toString()
    );
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    await run(browser, url);
  } finally {
    if (browser) await browser.close();
    if (s.exitCode === null) {
      s.kill();
      await once(s, 'exit');
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
