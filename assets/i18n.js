/* Shared by the live workspace, image tools and single-file exports.
   Text is interpolated once. Values (including filenames and notes) are never translated. */
(function (root, build) {
  const api = build(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FigNestI18n = api;
})(globalThis, function (root) {
  'use strict';
  const supported = ['system', 'zh-CN', 'en'];
  const valid = value => supported.includes(value);
  function resolve(value, locale = root.navigator?.language) {
    if (value === 'en' || value === 'zh-CN') return value;
    return /^zh(?:[-_]|$)/i.test(locale || '') ? 'zh-CN' : 'en';
  }
  let preference = 'system',
    language = resolve(preference);
  function setLanguage(value) {
    if (!valid(value)) throw new RangeError('Invalid language');
    const previous = language,
      oldChoice = preference;
    preference = value;
    language = resolve(value);
    if (root.document) root.document.documentElement.lang = language;
    if (previous !== language || oldChoice !== preference) {
      root.dispatchEvent?.(new root.CustomEvent('fignest:language', { detail: { language, preference, previous } }));
    }
    return language;
  }
  root.addEventListener?.('languagechange', () => {
    if (preference === 'system') setLanguage('system');
  });
  function pair(zh, en, params) {
    const text = language === 'en' ? en : zh;
    if (params == null) return text;
    return text.replace(/\{(\w+)\}/g, (match, key) => (Object.hasOwn(params, key) ? String(params[key]) : match));
  }
  const fields = {
    edition: ['图包版本', 'Edition'],
    composition: ['组成／谱系', 'Composition / lineage'],
    metric: ['指标', 'Metric'],
    force_scope: ['力范围', 'Force range'],
    time_scope: ['采样窗口', 'Sampling window'],
    actual_e_label: ['实际 E 数量', 'Actual E count'],
  };
  function fieldLabel(key) {
    return Object.hasOwn(fields, key) ? pair(...fields[key]) : key;
  }
  let messages = {};
  function setMessages(values) {
    messages = values;
  }
  const embedded = root.document?.getElementById('error-messages');
  if (embedded?.textContent.trim().startsWith('{')) setMessages(JSON.parse(embedded.textContent));
  function error(message) {
    const original = String(message?.originalMessage ?? message?.message ?? message ?? '');
    if (Object.hasOwn(messages, original)) return pair(...messages[original]);
    const pathError = /^(invalid uploaded image|missing directory|unknown config keys): (.*)$/s.exec(original);
    if (pathError && Object.hasOwn(messages, pathError[1]))
      return pair(...messages[pathError[1]]) + pair('：', ': ') + pathError[2];
    const limit = /^(.+): expected text, at most (\d+) characters$/.exec(original);
    if (limit) return pair('请输入不超过 {limit} 个字符的文本。', 'Enter up to {limit} characters.', { limit: limit[2] });
    const missing =
      /^(unknown (?:libraries|images|folders|attachments) id|(?:libraries|images|folders|attachments) is in the library trash)$/.test(
        original
      );
    if (missing)
      return pair('该项目不存在或已移入回收区。请刷新图库。', 'This item is unavailable or in Recovery. Refresh the library.');
    if (/(?:NetworkError|Failed to fetch|Load failed|fetch failed)/i.test(original))
      return pair('无法连接本机图库服务。请重新打开图匣。', 'Cannot reach the local library service. Reopen FigNest.');
    if (/database is locked/i.test(original))
      return pair('图库正忙，请稍后再试。', 'The library is busy. Try again in a moment.');
    if (/(?:permission denied|operation not permitted)/i.test(original))
      return pair('无法访问目标文件，请检查文件权限。', 'Cannot access the file. Check its permissions.');
    if (/(?:disk is full|no space left)/i.test(original))
      return pair('磁盘空间不足，请腾出空间后重试。', 'Not enough disk space. Free some space and try again.');
    if (/(?:no such file or directory)/i.test(original))
      return pair('找不到该文件。请检查文件位置。', 'File not found. Check its location.');
    if (/(?:returned non-zero exit status|timed out after)/i.test(original))
      return pair(
        '系统未能完成操作，请检查文件或文件夹。',
        'The system could not complete this action. Check the file or folder.'
      );
    return original || pair('请求失败', 'Request failed');
  }
  function localizedError(message) {
    const originalMessage = String(message?.originalMessage ?? message?.message ?? message ?? '');
    const e = new Error(error(originalMessage));
    e.originalMessage = originalMessage;
    e.localizedMessage = () => error(originalMessage);
    return e;
  }
  return Object.freeze({
    valid,
    resolve,
    setLanguage,
    pair,
    fieldLabel,
    error,
    localizedError,
    setMessages,
    get language() {
      return language;
    },
    get preference() {
      return preference;
    },
  });
});
