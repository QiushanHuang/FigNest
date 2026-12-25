/* Optional browser regression check. Requires existing Playwright and Chrome.
   Run with node tests/browser_image_tools.cjs. No real files or API requests. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const assets = path.resolve(__dirname, '../assets');
const surface = `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<link rel="stylesheet" href="/image-tools.css">
<style>
  *{box-sizing:border-box}body{margin:0;font:14px system-ui}
  main{display:flex;gap:10px}section{display:flex;flex-direction:column;height:450px;width:600px}
  button,input,select{font:inherit;border:1px solid #dedee0;background:#fff}
</style>
<body><main class="workspace-viewer shared-tools"></main>
<script src="/image-tools-core.js"></script><script src="/image-tools.js"></script></body></html>`;

async function exercise(page){
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin!=='http://127.0.0.1:45886')return route.abort();
    const name=url.pathname.slice(1);
    if(!name)return route.fulfill({contentType:'text/html',body:surface});
    if(['image-tools.css','image-tools-core.js','image-tools.js'].includes(name)){
      return route.fulfill({path:path.join(assets,name)});
    }
    return route.abort();
  });
  await page.goto('http://127.0.0.1:45886/');
  await page.evaluate(()=>{
    window.settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    window.editors=[];
    window.writes=[];
    window.notifications=[];
    window.activate=editor=>{
      window.active=editor;
      for(const e of editors)e.setActive(e===active);
    };
    window.makeEditor=(opts={})=>{
      const panel=document.createElement('section');
      panel.className='viewer-panel';
      const host=document.createElement('div');
      host.className='viewer-image';
      const img=new Image();
      img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="600"><rect width="1000" height="600" fill="#eeeeee"/></svg>');
      host.append(img);
      panel.append(host);
      document.querySelector('main').append(panel);
      const editor=FigNestImageTools.mount(host,{title:'Demo',id:String(editors.length),blob:'demo',markup:opts.markup},{
        activate,
        viewChanged(sender,snapshot){
          if(window.linked&&sender===window.active)for(const other of editors)if(other!==sender)other.setViewSnapshot(snapshot);
        },
        stateChanged(){window.changes=(window.changes||0)+1;},
        notify(message){notifications.push(message);},
        load:async()=>({blob:'demo',revision:0}),
        save:async record=>{
          writes.push(record);
          if(window.block)await new Promise(resolve=>window.unblock=resolve);
          if(window.conflict)throw Error('版本冲突，请保留当前编辑。');
          return {revision:record.revision+1};
        },
        ...opts
      });
      editors.push(editor);
      return editor;
    };
    window.first=makeEditor();
    activate(first);
    for(const type of ['keydown','keyup'])document.addEventListener(type,event=>active.key(event));
  });
  await page.waitForFunction(()=>first.getState().ready);
  const stage=page.locator('.image-stage').first(), viewport=page.locator('.image-viewport').first();
  const marks=stage.locator('[data-shape]');
  const key=k=>page.keyboard.press(k);
  const settle=()=>page.evaluate(()=>settle());
  const press=async k=>{await key(k);await settle();};
  const state=()=>page.evaluate(()=>first.getState());
  const command=async name=>{await page.evaluate(n=>first.command(n),name);await settle();};
  const position=async(x,y)=>{
    const rect=await stage.boundingBox();
    return [Math.round(rect.x+rect.width*x),Math.round(rect.y+rect.height*y)];
  };
  const drag=async(a,b)=>{
    const from=await position(...a),to=await position(...b);
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to,{steps:6});
    await page.mouse.up();
    await settle();
  };

  assert.equal((await state()).dirty,false);
  const tick=await page.evaluate(()=>{
    const view=first.viewSnapshot(),scale=first.getState().scale;
    // Bring the 1000 px tick close enough to the right edge to clip its last zero.
    first.setViewSnapshot({...view,u:view.u-20/(1000*scale)});
    const axes=first.element.querySelector('.image-axes');
    const label=[...axes.querySelectorAll('text')].find(n=>n.textContent==='1000');
    const inside=label&&label.getBoundingClientRect().right<=axes.getBoundingClientRect().right;
    first.fit();
    return inside;
  });
  assert.equal(tick,true,'a partially clipped tick must not display a different number');
  await press('m');
  assert.equal((await state()).expanded,true);
  await drag([.2,.22],[.4,.43]);
  assert.equal(await marks.count(),1);
  assert.equal((await state()).dirty,true);
  await command('save');
  assert.equal((await state()).dirty,false);
  const shape=await page.evaluate(()=>writes[0].document.shapes[0]);
  assert.equal(shape.type,'rect');
  assert.ok(Math.abs(shape.points[0].x-200)<2&&Math.abs(shape.points[1].y-258)<2);
  // The SVG and decoded image must use the same original-pixel transform,
  // including fractional zoom levels.
  for(const action of ['in','original','out','fit']){
    await command(action);
    const error=await stage.evaluate((n,points)=>{
      const img=n.querySelector('img').getBoundingClientRect();
      const r=n.querySelector('[data-shape] rect').getBoundingClientRect();
      const s=first.getState().scale;
      return Math.max(Math.abs(r.left-img.left-points[0].x*s),
        Math.abs(r.top-img.top-points[0].y*s),
        Math.abs(r.right-img.left-points[1].x*s),
        Math.abs(r.bottom-img.top-points[1].y*s));
    },shape.points);
    assert.ok(error<.01,'overlay must align after '+action+' (error '+error+' CSS px)');
  }
  await page.getByRole('button',{name:'选择',exact:true}).click();
  const firstRect=marks.locator('rect').first();
  const initial=await firstRect.boundingBox();
  await page.mouse.move(...await position(.3,.3));
  await page.mouse.down();
  await page.mouse.move(...await position(.5,.5),{steps:3});
  await settle();
  assert.ok((await firstRect.boundingBox()).x>initial.x+60,'moving a selection must show a preview');
  await press('Escape');
  await page.mouse.up();
  assert.deepEqual(await firstRect.boundingBox(),initial,'cancel restores the original points');
  assert.equal((await state()).dirty,false);
  await drag([.3,.3],[.5,.5]);
  assert.equal((await state()).dirty,true);
  await press('Control+z');
  assert.equal((await state()).dirty,false);
  assert.deepEqual(await firstRect.boundingBox(),initial);
  await press('Control+Shift+z');
  await command('clear');
  assert.equal(await marks.count(),0);
  await command('undo');
  assert.equal(await marks.count(),1);

  await press('t');
  const text=page.getByRole('textbox',{name:'标注文字'});
  assert.equal(await text.evaluate(n=>n===document.activeElement),true);
  await text.fill('检查 未放置文字');
  await press('Control+s');
  assert.equal((await state()).pendingText,true);
  assert.equal(await page.evaluate(()=>writes.length),1);
  await press('Escape');
  assert.equal((await state()).pendingText,false);
  await text.fill('β = 0.5');
  await page.mouse.click(...await position(.5,.5));
  await settle();
  assert.equal((await state()).pendingText,false);
  assert.equal(await marks.count(),2);
  assert.equal(await page.locator('.image-inline-error').isVisible(),false);

  await page.evaluate(()=>{window.block=true;window.pending=first.save();});
  await page.waitForFunction(()=>window.unblock);
  await press('a');
  await drag([.4,.4],[.6,.6]);
  assert.equal((await state()).saving,true);
  await page.evaluate(async()=>{window.block=false;unblock();await pending;});
  assert.equal((await state()).dirty,true,'a save response cannot consume subsequent edits');
  assert.equal(await page.evaluate(()=>writes.at(-1).document.shapes.length),2);
  assert.equal(await marks.count(),3);
  await page.evaluate(()=>{window.conflict=true;});
  await assert.rejects(command('save'),/版本冲突/);
  assert.equal((await state()).dirty,true);
  assert.equal(await page.locator('.image-save-state').getAttribute('data-state'),'error');
  await press('v');
  await drag([.4,.4],[.42,.42]);
  assert.equal(await marks.count(),3);
  assert.match(await page.locator('.image-inline-error').textContent(),/版本冲突/);
  await page.evaluate(()=>{window.conflict=false;});
  await command('save');
  assert.equal((await state()).dirty,false);
  assert.equal(await page.evaluate(()=>writes.at(-1).revision),2);

  await command('fit');
  await press('b');
  const start=await position(.25,.25),end=await position(.75,.75);
  await page.mouse.move(...start);
  await page.mouse.down();
  await page.evaluate(([x,y])=>{
    const v=document.querySelector('.image-viewport');
    const event=new PointerEvent('pointermove',{pointerId:1,isPrimary:true,buttons:1,clientX:x+40,clientY:y});
    Object.defineProperty(event,'getCoalescedEvents',{value:()=>[
      {clientX:x+10,clientY:y+10},{clientX:x+20,clientY:y+20},{clientX:x+30,clientY:y+10}
    ]});
    v.dispatchEvent(event);
    v.dispatchEvent(new PointerEvent('pointerup',{pointerId:3,isPrimary:false,clientX:x,clientY:y}));
  },start);
  await settle();
  assert.equal(await page.evaluate(()=>first.dirty()),true);
  await page.mouse.move(...end);
  await page.mouse.up();
  await command('save');
  const lastStroke=await page.evaluate(()=>writes.at(-1).document.shapes.at(-1));
  assert.equal(lastStroke.type,'pen');
  assert.ok(lastStroke.points.length>=6,'coalesced pen samples must survive batched painting');
  assert.ok(Math.abs(lastStroke.points.at(-1).x-750)<2);

  await press('r');
  await page.mouse.move(...await position(.35,.35));
  await page.mouse.down();
  await page.mouse.move(...await position(.65,.65));
  await page.evaluate(()=>document.querySelector('.image-viewport').dispatchEvent(
    new PointerEvent('pointercancel',{pointerId:1,isPrimary:true})));
  await page.mouse.up();
  assert.equal((await state()).dirty,false);
  assert.equal(await marks.count(),4);
  await drag([.35,.35],[.65,.65]);
  assert.match(await marks.last().textContent(),/Δx/);
  for(const k of ['h','g','o','l']){
    await press(k);
    await drag([.20,.30],[.40,.60]);
  }
  await command('save');
  const doc=await page.evaluate(()=>writes.at(-1).document);
  assert.deepEqual(doc.shapes.map(s=>s.type),['rect','text','arrow','pen','ruler','hguide','vguide','ellipse','line']);
  assert.equal(await marks.count(),9);
  await command('show');
  assert.equal(await marks.first().isVisible(),false);
  await command('in');
  await command('show');
  await command('fit');
  const png=page.waitForEvent('download');
  await page.getByRole('button',{name:'导出标注 PNG'}).click();
  const pngData=fs.readFileSync(await (await png).path());
  assert.equal(pngData.readUInt32BE(16),1000);
  assert.equal(pngData.readUInt32BE(20),600);
  const json=page.waitForEvent('download');
  await page.getByRole('button',{name:'导出标注 JSON'}).click();
  assert.deepEqual(JSON.parse(fs.readFileSync(await (await json).path(),'utf8')),doc);

  await command('pan');
  await command('expand');
  await command('fit');
  await page.evaluate(()=>{
    window.linked=true;
    window.second=makeEditor({readonly:true,markup:writes.at(-1).document});
    second.setViewSnapshot(first.viewSnapshot());
  });
  await page.waitForFunction(()=>second.getState().ready);
  await settle();
  await viewport.focus();
  const other=page.locator('.image-viewport').last();
  const {x,y}=await other.boundingBox();
  await page.mouse.move(x+240,y+150);
  await page.mouse.wheel(0,-80);
  await page.waitForFunction(()=>active===second);
  await settle();
  assert.equal(await page.evaluate(()=>document.activeElement===second.element.querySelector('.image-viewport')),true);
  assert.equal(await page.evaluate(()=>second.dirty()),false);
  assert.equal(await page.locator('.image-save-state').last().getAttribute('data-state'),'snapshot');
  const linked=await page.evaluate(()=>editors.map(e=>e.viewSnapshot()));
  for(const field of ['u','v','zoom'])assert.ok(Math.abs(linked[0][field]-linked[1][field])<1e-6,field);
  await press('r');
  assert.equal(await page.evaluate(()=>second.getState().tool),'pan');
  const idle=await page.evaluate(async()=>{
    const node=document.querySelector('[data-shape]');
    const original=JSON.stringify;
    let calls=0;
    JSON.stringify=(value,...args)=>{
      if(Array.isArray(value)&&value[0]?.points)calls++;
      return original(value,...args);
    };
    const v=second.element.querySelector('.image-viewport');
    for(let i=0;i<48;i++)v.dispatchEvent(new WheelEvent('wheel',{clientX:840,clientY:130,deltaY:2,cancelable:true}));
    await settle();
    const atRest=changes;
    await settle();
    JSON.stringify=original;
    return {retained:node.isConnected,calls,extraUpdates:changes-atRest};
  });
  assert.deepEqual(idle,{retained:true,calls:0,extraUpdates:0});
  await page.evaluate(()=>{
    window.linked=false;
    second.dispose();
    second.element.parentElement.remove();
    activate(first);
    first.command('expand');
  });
  await page.evaluate(()=>{for(let i=0;i<32;i++)first.command('in');});
  await press('t');
  await text.fill('32x');
  // A previous zoom around the pointer moved the image center offscreen.
  const visible=await viewport.boundingBox();
  await page.mouse.click(visible.x+visible.width/2,visible.y+visible.height/2);
  await command('save');
  assert.equal(await page.evaluate(()=>writes.at(-1).document.shapes.at(-1).fontSize),1,
    'high zoom must not produce a sub-minimum font size rejected by the store');
  await command('fit');
  for(const width of [280,320,360,390,491,600,940]){
    const limits=await page.evaluate(async w=>{
      const host=first.element;
      host.parentElement.style.width=w+'px';
      await settle();
      const status=host.querySelector('.image-status');
      const toolbar=host.querySelector('.image-toolbox');
      return [status.scrollWidth-status.clientWidth,toolbar.scrollWidth-toolbar.clientWidth];
    },width);
    assert.deepEqual(limits,[0,0],'toolbar and save badge fit '+width+'px');
  }
  await page.evaluate(()=>{
    first.dispose();
    window.stale=makeEditor({load:async()=>({blob:'different',revision:2})});
  });
  await page.waitForFunction(()=>stale.element.querySelector('.image-save-state').dataset.state==='error');
  assert.equal(await page.evaluate(()=>stale.getState().ready),false);
  assert.equal(await page.evaluate(()=>first.element.childElementCount),0);
  assert.deepEqual(errors,[]);
  console.log('Image editor browser interactions, save races, retained nodes, linked views, readonly and exports PASS');
}
(async()=>{
  const browser=await chromium.launch({headless:true,channel:'chrome',args:['--disable-background-networking']});
  try{
    const page=await browser.newPage({viewport:{width:1320,height:740}});
    page.setDefaultTimeout(5000);
    await exercise(page);
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
