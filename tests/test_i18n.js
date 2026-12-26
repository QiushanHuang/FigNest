/* Translation coverage is checked against shipped labels, never against library values. */
const assert = require('node:assert/strict');
const path = require('node:path'),
  fs = require('node:fs');
const assets = path.resolve(__dirname, '../assets');
const read = name => fs.readFileSync(path.join(assets, name), 'utf8');
const i18n = require('../assets/i18n.js');
global.FigNestI18n = i18n;
require('../assets/workspace-text.js');
const { tr, has } = global.FigNestText;
const core = require('../assets/workspace-core.js');
i18n.setMessages(JSON.parse(read('messages.json')));
for (const locale of ['zh-Hans', 'zh_TW', 'zh-Hant-HK', 'zh']) assert.equal(i18n.resolve('system', locale), 'zh-CN');
for (const locale of ['en', 'en-GB', 'fr-FR', 'ja-JP', '']) assert.equal(i18n.resolve('system', locale), 'en');
assert.throws(() => i18n.setLanguage('en-US'));
i18n.setLanguage('zh-CN');
const conflict = i18n.localizedError('标注已有新版本；请导出当前标注，再重新打开图片，避免覆盖。');
assert.match(conflict.message, /新版本/);
assert.equal(tr('移入回收区'), '移入回收区');
assert.equal(i18n.fieldLabel('metric'), '指标');
const userInput = '未分组 & $& {name} 中文 “删除” <img>';
assert.equal(i18n.pair('选择 {value}', 'Select {value}', { value: userInput }), '选择 ' + userInput);
i18n.setLanguage('en');
assert.match(conflict.localizedMessage(), /newer annotation version/);
assert.equal(i18n.fieldLabel('metric'), 'Metric');
for (const key of ['constructor', '__proto__', '收藏', 'custom']) assert.equal(i18n.fieldLabel(key), key);
assert.equal(i18n.error('invalid uploaded image: 中文.png'), 'Invalid image: 中文.png');
assert.equal(i18n.pair('选择 {value}', 'Select {value}', { value: userInput }), 'Select ' + userInput);
assert.equal(tr('移入回收区'), 'Move to Recovery');
assert.equal(core.matches({ group: '未分组', auto_group: true }, { search: 'ungrouped' }), true);
assert.equal(core.matches({ group: '未分组', auto_group: false }, { search: 'ungrouped' }), false);
const labels = new Set();
const markup = read('library.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '');
for (const m of markup.matchAll(/(?:placeholder|aria-label|title|alt)="([^"]+)"|>([^<]+)</g)) {
  const key = (m[1] || m[2]).trim();
  if (/[\u4e00-\u9fff]/.test(key) && key !== '简体中文') labels.add(key);
}
for (const file of ['workspace.js', 'settings.js']) {
  for (const [, key] of read(file).matchAll(/\btr\(\s*['"]([^'"]+)['"]\s*\)/g)) labels.add(key);
}
assert(labels.size > 275, 'incomplete string scan');
for (const label of labels) {
  assert.ok(has(label), 'Untranslated interface key: ' + label);
  assert(!/[\u4e00-\u9fff]/.test(tr(label)), 'Chinese UI copy visible in English: ' + label);
}
for (const [code, labels] of Object.entries(JSON.parse(read('messages.json')))) {
  assert.equal(labels.length, 2, code);
  assert(!/[\u4e00-\u9fff]/.test(i18n.error(code)), 'English error: ' + code);
  assert(/[\u4e00-\u9fff]/.test(labels[0]), 'Chinese error: ' + code);
}
console.log(
  'PASS ' + labels.size + ' workspace labels, language fallbacks, interpolation, translated errors and group aliases'
);
