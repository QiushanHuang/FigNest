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
