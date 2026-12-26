/* Run with Node only. The exact model embedded in each self-contained snapshot is exercised. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, '../assets/viewer.html'), 'utf8');
const model = html.match(/<script id="offline-model">([\s\S]*?)<\/script>/);
assert.ok(model, 'the offline catalog must be testable independently of browser layout');
const createCatalog = vm.runInNewContext(model[1] + '\ncreateOfflineCatalog');
const image = {
  id:'a', title:'Blue curve', group:'第一组', relative_path:'directory/figure.svg',
  filename:'figure.svg', root_label:'Results', tags:['trial'], format:'SVG',
  caption:'A note', fields:{metric:'Load 12', constructor:'正例'}
};
const other = {...image, id:'b', title:'Green curve', group:'第二组', asset_kind:'image',
  fields:{metric:'Load 2', constructor:'反例'}};
const file = {...image, id:'c', title:'Download', asset_kind:'document', format:'HTML',
  fields:JSON.parse('{"__proto__":"literal","flag":false,"zero":0}')};
const catalog = createCatalog({images:[image,other,file], filters:[
  {key:'metric',label:'指标'}, {key:'constructor',label:'名称'}, {key:'__proto__',label:'自定义'},
  {key:'flag',label:'标志'}, {key:'zero',label:'编号'}, {key:'noValue',label:'无值'}
]});
function results(group='', search='', entries=[]) {
  return Array.from(catalog.results({group,search,filters:new Map(entries)}), r=>r.id);
}
assert.deepEqual(results(),['a','b','c'],'field names must never act as inherited filters');
assert.deepEqual(results('第一组','trial  NoTe blue'), ['a']);
assert.deepEqual(results('第二组','note blue'),[]);
assert.deepEqual(results('','note blue'),['a'],'widening scope preserves the query');
assert.deepEqual(results('','RESULTS directory 第二组'),['b']);
assert.deepEqual(results('','RESULTS directory curve'),['a','b']);
assert.deepEqual(results('','load', [[catalog.formatKey,'SVG'],['constructor','反例']]),['b']);
assert.deepEqual(results('','', [['__proto__','literal']]),['c']);
assert.deepEqual(results('','', [['flag','false'],['zero','0']]),['c']);
assert.deepEqual(results('','', [['metric',null]]),['c']);
assert.deepEqual(results('','', [['metric','未标注']]),[]);
const sparse = createCatalog({images:[
  {...image,fields:{metric:'未标注'}},
  {...other,fields:{metric:''}},
  {...file,fields:{__format:'原始字段'}}
], filters:[{key:'metric',label:'指标'},{key:'__format',label:'标记'}]});
const filterBy = (key,value) => Array.from(sparse.results({group:'',search:'',filters:new Map([[key,value]])}), r=>r.id);
assert.deepEqual(filterBy('metric',null),['b','c']);
assert.deepEqual(filterBy('metric','未标注'),['a']);
assert.deepEqual(filterBy('__format','原始字段'),['c']);
assert.deepEqual(filterBy(sparse.formatKey,'SVG'),['a','b']);
assert.deepEqual(Array.from(sparse.filterOptions().find(f=>f.key==='metric').values),['未标注',null]);
assert.ok(!catalog.filterOptions().some(f=>f.key==='noValue'));
const metrics = Array.from(catalog.filterOptions().find(f=>f.key==='metric').values);
assert.ok(metrics.indexOf('Load 2') < metrics.indexOf('Load 12'),'natural order');
assert.equal(catalog.canCompare,true);
assert.equal(catalog.isImage(image),true,'standalone gallery has no asset_kind');
assert.equal(catalog.isImage(file),false);
assert.equal(catalog.isImage({...file,asset_kind:undefined}),false,'untyped general files are never images');
assert.equal(catalog.title({...image,title:' '}),image.filename);
assert.deepEqual(Array.from(catalog.labelsFor([image,{...other,title:image.title}])),
  ['第一组 · Blue curve','第二组 · Blue curve'],'same-name comparisons identify each source');
assert.deepEqual(Array.from(catalog.labelsFor([image,other])),[image.title,other.title]);
assert.equal(createCatalog({images:[image,file],filters:[]}).canCompare,false,
  'one image plus files is not an image pair');
assert.equal(createCatalog({images:[],filters:[]}).canCompare,false);
const picks = new Set();
for (const [row,checked,expected] of [
  [file,true,[]],[image,true,['a']],[other,true,['a','b']],
  [{...other,id:'x'},true,['a','b']],[image,false,['b']],[image,true,['b','a']]
]) {
  catalog.select(picks,row,checked);
  assert.deepEqual([...picks],expected);
}
const third = {...image,id:'third'};
const trio = createCatalog({images:[image,other,third],filters:[]});
trio.select(picks,third,true);
assert.deepEqual([...picks],['b','a'],'a third image cannot replace an existing choice');
let reads = 0;
const indexed = createCatalog({images:[{...image,get caption(){ reads++;return 'quiet'; }}],filters:[]});
for (const search of ['', '  ']) indexed.results({group:'',search,filters:new Map()});
assert.equal(reads,0,'opening a snapshot should not concatenate every note');
for (const search of ['quiet trial','blue','directory','QUIET TRIAL']) {
  assert.equal(indexed.results({group:'',search,filters:new Map()}).length,1);
}
assert.equal(reads,1,'immutable text should not be rebuilt for each word or input event');
console.log('PASS offline snapshot scope, filters, immutable search index and image-only comparison');

// Generated labels can change languages without translating names, notes,
// user-defined field labels, or identifiers used by selection and filters.
let lang='zh-CN';
const authored='个人备注：已收藏 </script> {title}';
const localizedRow={
  ...image, id:'source', group:'项目 / 未分组', root_label:'页面导入',note:authored,
  caption:'测试说明\n个人备注：'+authored,tags:['★ 收藏组','Folder','★ 收藏组','来源缺失，保留副本'],
  fields:{'个人收藏':'已收藏','个人收藏 (FigNest)':'已收藏','隐藏状态':'可见','图库':'备忘','rate':'未标注'},
  missing:true,
  i18n:{caption:'测试说明',group_note:'组备注',ungrouped:true,group_name:'未分组',group_prefix:'项目 / ',
    browser_root:true,tag_count:2,group_favorite:true,note_attachments:['查看.csv'],group_attachments:['x.txt']}
};
const localizedData={
  title:'全部图库 · 离线快照',description:'只读说明',images:[localizedRow],
  i18n:{kind:'library',title:null,fields:{favorite:'个人收藏 (FigNest)',hidden:'隐藏状态',library:'图库'}},
  filters:[{key:'个人收藏',label:'用户自定义收藏'},{key:'个人收藏 (FigNest)',label:'个人收藏 (FigNest)'},
    {key:'隐藏状态',label:'隐藏状态'},{key:'图库',label:'图库'},{key:'rate',label:'速度'}]
};
const bilingual=createCatalog(localizedData,()=>lang);
const view=bilingual.display;
assert.equal(view.title(),localizedData.title);
assert.equal(view.group(localizedRow.group),localizedRow.group);
const sameView={group:localizedRow.group,search:'ungrouped favorite 组备注',filters:new Map([['个人收藏 (FigNest)','已收藏']])};
assert.equal(bilingual.results(sameView).length,1,'search also covers translated system values');
lang='en';
assert.equal(bilingual.results(sameView).length,1,'language changes preserve the matching set');
assert.match(view.title(),/^All libraries .*Offline snapshot$/);
assert.equal(view.group(localizedRow.group),'项目 / Ungrouped');
assert.equal(view.root(localizedRow),'Browser import');
assert.equal(view.field('个人收藏'),'用户自定义收藏');
assert.equal(view.option('个人收藏','已收藏'),'已收藏');
assert.equal(view.field('个人收藏 (FigNest)'),'Favorite');
assert.equal(view.option('个人收藏 (FigNest)','已收藏'),'Favorite');
assert.equal(view.option('隐藏状态','可见'),'Visible');
assert.equal(view.option('图库','已收藏'),'已收藏');
assert.equal(view.option('rate','未标注'),'未标注');
assert.equal(view.option('rate',null),'Missing value');
const clash=createCatalog({...localizedData,filters:[
  ...localizedData.filters,{key:'owner',label:'Favorite'},{key:'extension',label:'Format'}
]},()=>lang);
assert.equal(clash.display.field('个人收藏 (FigNest)'),'Favorite (FigNest)');
assert.equal(clash.display.field('owner'),'Favorite');
assert.equal(clash.display.field(clash.formatKey),'Format (FigNest)');
assert.equal(view.field('constructor'),'constructor');
assert.equal(view.field('rate'),'速度');
assert.deepEqual(Array.from(view.tags(localizedRow)).slice(0,2),['★ 收藏组','Folder']);
assert.equal(view.tags(localizedRow).length,4);
assert.ok(view.caption(localizedRow).includes(authored));
assert.ok(view.caption(localizedRow).includes('查看.csv'));
assert.ok(view.caption(localizedRow).includes('x.txt'));
assert.match(view.caption(localizedRow),/Group note/);
assert.equal(localizedRow.group,'项目 / 未分组');
const custom=createCatalog({title:'图片分类看图器',description:'保留我',images:[image],filters:[],i18n:{kind:'gallery'}},()=>lang);
assert.equal(custom.display.title(),'图片分类看图器');
assert.equal(custom.display.description(),'保留我');
assert.equal(custom.display.group('未分组'),'未分组');
const generated=createCatalog({title:'图片分类看图器',images:[],filters:[],
  i18n:{kind:'gallery',default_title:true,default_description:true}},()=>lang);
assert.match(generated.display.title(),/gallery/i);
assert.ok(generated.display.description().length);
console.log('PASS bilingual metadata, stable queries, user-defined labels and original values');
