/* Optional end-to-end check, using an existing Playwright + Chrome and temporary synthetic files.
   Run with node tests/browser_offline_viewer.cjs. Both exporters are exercised offline. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {execFileSync} = require('node:child_process');
const {chromium} = require('playwright');
const root = path.resolve(__dirname,'..');
const htmlFile = '<script>throw Error("general file was executed")</script>';

function makeExports(tmp) {
  const python = (...args) => execFileSync(process.env.PYTHON || 'python3',args,{cwd:root,encoding:'utf8'}).trim();
  const source = path.join(tmp,'source');
  for (const group of ['A','B','C']) fs.mkdirSync(path.join(source,group),{recursive:true});
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="600"><rect width="960" height="600" fill="white"/></svg>';
  for (let i=0;i<13;i++) fs.writeFileSync(path.join(source,'A',String(i).padStart(2,'0')+'.svg'),svg);
  fs.writeFileSync(path.join(source,'B','00.svg'),svg);
  fs.writeFileSync(path.join(source,'C','notes.html'),htmlFile);
  const config = path.join(tmp,'config.json');
  fs.writeFileSync(config,JSON.stringify({
    title:'示例 </script><script>throw Error("title was executed")</script>',
    roots:[{id:'test',path:source}],filters:[{key:'rate',label:'速度'}],
    rules:[{glob:'A/*',set:{fields:{rate:'未标注'},tags:['第一组']}}]
  }));
  const gallery = JSON.parse(python('scripts/gallery.py','build','--config',config,'--output',path.join(tmp,'gallery')));
  const store = python('-c',[
    "from pathlib import Path",
    "import sys",
    "sys.path.insert(0,'scripts')",
    "from library import Store",
    "db=Store(Path(sys.argv[1])/'store')",
    "lid=db.import_directory(config=sys.argv[2],all_files=True,options={'auto_export':False})['library_id']",
    "row=db.state()['images'][0]",
    "db.annotate(row['id'],{'favorite':True,'note':'保留 {title} 和 </script> 原文'})",
    "db.set_group(lid,'A',{'favorite':True,'note':'A note about the group'})",
    "db.add_attachment('image',row['id'],'说明.txt',b'sample')",
    "mark={'type':'rect','id':'sample','color':'#2367a5','width':2,'points':[{'x':20,'y':20},{'x':80,'y':80}]}",
    "db.save_markup(row['id'],row['blob'],0,{'version':1,'width':960,'height':600,'shapes':[mark]})",
    "print(db.export(library_id=lid)['path'])"
  ].join('\n'),tmp,config);
  const plain=path.join(tmp,'plain');
  fs.mkdirSync(plain);
  fs.writeFileSync(path.join(plain,'test.svg'),svg);
  const defaults=JSON.parse(python('scripts/gallery.py','build','--input',plain,'--language','en','--output',path.join(tmp,'defaults')));
  const auto=python('-c',[
    "import base64,sys",
    "from pathlib import Path",
    "sys.path.insert(0,'scripts')",
    "from library import Store",
    "root=Path(sys.argv[1]);db=Store(root/'auto')",
    "db.set_preferences({'language':'en'})",
    "data=base64.b64encode((root/'plain/test.svg').read_bytes()).decode()",
    "db.import_uploads('Sample',[{'path':'a.svg','data':data},{'path':'b.svg','data':data}],options={'auto_export':False})",
    "print(db.export()['path'])"
  ].join('\n'),tmp);
  return {store,gallery:gallery.index,defaults:defaults.index,auto};
}

async function check(page,paths) {
  const errors=[], requests=[];
  page.setDefaultTimeout(6000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{ if (!/^(file:|data:)/.test(r.url())) requests.push(r.url()); });
  const $ = s => page.locator(s);
  const settle = () => page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const key = k => page.keyboard.press(k);
  const language=async(value,expected=value)=>{
    await $('#language').selectOption(value);
    assert.equal(await $('html').getAttribute('lang'),expected);
    assert.equal(await $('#language').inputValue(),value);
  };
  const switchGroup = group => $('#groups button').filter({hasText:group}).first().click();
  await page.goto(pathToFileURL(paths.store).href);
  assert.match(await $('#title').textContent(),/<script>/);
  assert.equal(await $('#grid .card').count(),12);
  const first = await $('.card').first().elementHandle();
  const originalTitle=await $('#title').innerText();
  assert.equal(await $('#language').inputValue(),'system');
  await $('.card summary').first().click();
  await $('.card .details-body').first().waitFor();
  await language('en');
  assert.equal(await $('#count').innerText(),'15 assets');
  assert.equal(await $('#title').innerText(),originalTitle.replace('离线快照','Offline snapshot'));
  assert.match(await $('#description').innerText(),/snapshot/);
  assert.match(await $('#footer').innerText(),/Offline snapshot/);
  assert.equal(await $('#group-title').innerText(),'All assets');
  assert.equal(await $('#search').getAttribute('aria-label'),'Search assets');
  assert.match(await $('.card .details-body').first().innerText(),/Note: 保留 \{title\} 和 <\/script> 原文/);
  assert.match(await $('.card .details-body').first().innerText(),/Note attachments .*说明.txt/);
  assert.match(await $('.card .details-body').first().innerText(),/Favorite · Favorite/);
  assert.match(await $('.card .details-body').first().innerText(),/Group note: A note about the group/);
  assert.match(await $('.card .details-body').first().innerText(),/Favorite group/);
  assert.ok(await first.evaluate(n=>n===document.querySelector('.card')&&n.querySelector('details').open));
  await $('.card summary').first().click();
  await $('#help-button').click();
  assert.match(await $('#help-title').innerText(),/Viewing a snapshot/);
  await $('#help-language').click();
  assert.equal(await $('#help-title').innerText(),'浏览离线快照');
  await $('#close-help').click();
  await language('system','zh-CN');
  await $('#search').fill('第一组');
  assert.equal(await $('#count').innerText(),'13 / 15 份素材');
  assert.ok(await first.evaluate(n=>n===document.querySelector('.card')),'unchanged thumbnail was recreated');
  await $('#search').evaluate(input=>{
    input.value='找不到';
    input.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true}));
  });
  assert.equal(await $('#count').innerText(),'13 / 15 份素材');
  await $('#search').evaluate(input=>input.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true})));
  assert.ok(await $('.empty').isVisible());
  await language('en');
  assert.ok(await $('.empty').isVisible());
  assert.equal(await $('.empty h3').innerText(),'No matching assets');
  assert.equal(await $('#search').inputValue(),'找不到');
  await $('#reset').click();
  await language('zh-CN');
  await $('#filter-toggle').click();
  const field = $('#filters select[data-key="rate"]');
  await field.selectOption({label:'缺少此项'});
  assert.equal(await $('#count').innerText(),'2 / 15 份素材');
  await language('en');
  assert.equal(await field.evaluate(n=>n.selectedOptions[0].text),'Missing value');
  assert.equal(await $('#count').innerText(),'2 / 15 assets');
  assert.match(await $('.chip').first().innerText(),/Missing value/);
  await field.selectOption({label:'未标注'});
  await language('zh-CN');
  assert.equal(await $('#count').innerText(),'13 / 15 份素材');
  await $('#filter-toggle').click();
  await $('#active-filters .chip').click();
  await $('.thumb').last().click();
  await key('ArrowRight');
  assert.equal(await $('#viewer-count').innerText(),'13 / 15');
  await $('#viewer-language').click();
  assert.equal(await $('#viewer-title').innerText(),'Image preview');
  assert.equal(await $('#viewer-count').innerText(),'13 / 15');
  await key('Escape'); await settle();
  assert.equal(await $('#page-number').inputValue(),'2');
  assert.ok(await $('.thumb').first().evaluate(n=>document.activeElement===n));
  await language('zh-CN');
  assert.equal(await $('#page-number').inputValue(),'2');
  await switchGroup('A');
  await $('#grid input[type=checkbox]').first().check();
  await switchGroup('B');
  await $('#grid input[type=checkbox]').first().check();
  assert.deepEqual(await $('#picks .chip span').allTextContents(),['A · 00','B · 00']);
  await language('en');
  assert.equal(await $('#pick-count').innerText(),'2/2 selected');
  assert.equal(await $('#group-title').innerText(),'B');
  assert.deepEqual(await $('#picks .chip span').allTextContents(),['A · 00','B · 00']);
  await language('zh-CN');
  await $('#compare').click();
  await page.waitForFunction(()=>document.querySelectorAll('#viewer [data-state=snapshot]').length===2);
  assert.equal(await $('#viewer .image-toolbox button').count(),0);
  assert.equal(await $('#viewer [data-shape]').count(),1);
  await $('#viewer-link').check();
  await $('#viewer .image-viewport').last().click();
  await $('#viewer-observe').getByRole('button',{name:'放大',exact:true}).click();
  await settle();
  const zoom = await $('#viewer output').allTextContents();
  assert.equal(zoom[0],zoom[1]);
  assert.ok(await $('.viewer-panel').last().locator('.panel-current').isVisible());
  const viewport=await $('#viewer .image-viewport').last().elementHandle();
  await $('#viewer-language').click();
  await settle();
  assert.equal(await $('#viewer-title').innerText(),'Compare');
  assert.ok(await $('#viewer-link').isChecked());
  assert.ok(await $('.viewer-panel').last().locator('.panel-current').isVisible());
  assert.equal(await $('.viewer-panel').last().locator('.panel-current').innerText(),'Active');
  assert.ok(await viewport.evaluate(n=>n===document.querySelectorAll('#viewer .image-viewport')[1]));
  assert.deepEqual(await $('#viewer output').allTextContents(),zoom,'switching language keeps zoom');
  assert.equal(await $('#viewer .image-save-state').first().innerText(),'Read-only');
  assert.equal(await $('#viewer [data-shape]').count(),1);
  assert.equal(await $('#viewer-observe [role=toolbar]:visible').getAttribute('aria-label'),'Viewing tools · B · 00');
  for (const [width,height] of [[1366,768],[390,844],[320,568],[568,320]]) {
    await page.setViewportSize({width,height}); await settle();
    const panes = await $('.image-viewport').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().toJSON()));
    assert.equal(panes.length,2);
    assert.ok(panes.every(p=>p.width>160 && p.height>80 && p.bottom<=height+1),'both canvases fit '+width+' × '+height);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await $('#viewer-language').click();
  await settle();
  assert.equal(await $('#viewer-title').innerText(),'并排比较');
  assert.equal(await $('#viewer .image-save-state').first().innerText(),'只读快照');
  assert.ok(await $('#viewer-link').isChecked());
  await $('#close-viewer').click(); await settle();
  assert.equal(await $('#viewer-observe>*').count(),0);
  await $('#clear-selection').click();
  await $('#group-picker').selectOption('C');
  assert.equal(await $('#grid input[type=checkbox]').count(),0);
  await $('.thumb').first().click();
  assert.equal(await $('#viewer img,#viewer iframe,#viewer object').count(),0);
  await $('#viewer-language').click();
  assert.equal(await $('#viewer-title').innerText(),'File details');
  assert.equal(await $('#viewer img,#viewer iframe,#viewer object').count(),0);
  const download = page.waitForEvent('download');
  await $('#viewer a[download]').click();
  assert.equal(fs.readFileSync(await (await download).path(),'utf8'),htmlFile);
  await page.goto(pathToFileURL(paths.gallery).href);
  await $('#grid input[type=checkbox]').nth(0).check();
  await $('#grid input[type=checkbox]').nth(1).check();
  await $('#compare').click();
  assert.ok(await $('#link-label').isHidden());
  await $('#original').click();
  assert.equal(await $('#viewer .viewer-image.original img').count(),2);
  await $('#viewer-language').click();
  assert.equal(await $('#original').innerText(),'Fit both');
  assert.equal(await $('#viewer .viewer-image.original img').count(),2);
  assert.ok(await $('#link-label').isHidden());
  await $('#close-viewer').click();
  await $('#filter-toggle').click();
  assert.equal(await $('#filters select[data-key="rate"]').getAttribute('aria-label'),'速度');
  await page.goto(pathToFileURL(paths.defaults).href);
  assert.equal(await $('#language').inputValue(),'en');
  assert.equal(await $('#title').innerText(),'Image gallery');
  assert.equal(await $('#count').innerText(),'1 asset');
  assert.equal(await $('#group-title').innerText(),'Ungrouped');
  await language('zh-CN');
  assert.equal(await $('#title').innerText(),'图片分类看图器');
  await page.goto(pathToFileURL(paths.auto).href);
  assert.equal(await $('#language').inputValue(),'en');
  assert.equal(await $('#title').innerText(),'All libraries · Offline snapshot');
  assert.match(await $('.card .meta').first().innerText(),/Sample \/ Ungrouped/);
  await $('.card summary').first().click();
  await $('.card .details-body').first().waitFor();
  assert.match(await $('.card .details-body').first().innerText(),/Browser import/);
  const leak=await page.evaluate(()=>{
    const nodes=[...document.querySelectorAll('body *:not(script,style,[lang="zh-CN"],option)')];
    return nodes.flatMap(n=>[...Array.from(n.childNodes).filter(t=>t.nodeType===3).map(t=>t.nodeValue),
      ...['aria-label','title','placeholder'].map(a=>n.getAttribute(a))]).filter(v=>v&&/[\p{Script=Han}]/u.test(v));
  });
  assert.deepEqual(leak,[],'generated labels should be English even on hidden controls');
  await language('system','zh-CN');
  assert.equal(await $('#title').innerText(),'全部图库 · 离线快照');
  assert.deepEqual(requests,[]);
  assert.deepEqual(errors,[]);
  console.log('PASS bilingual offline exports, locale fallback, filters, focus, linked views, read-only marks and byte-exact downloads');
}

(async()=>{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'fignest-offline-'));
  let browser;
  try {
    const paths = makeExports(tmp);
    browser = await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true});
    const page = await browser.newPage({viewport:{width:1366,height:768},locale:'zh-CN',offline:true,hasTouch:true});
    await check(page,paths);
  } finally {
    if (browser) await browser.close();
    fs.rmSync(tmp,{recursive:true,force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
