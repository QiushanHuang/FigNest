/* Image-space geometry shared by the browser and regression tests. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FigNestImageGeometry=api;})(globalThis,function(){
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const toImage=(p,v)=>({x:(p.x-v.x)/v.scale,y:(p.y-v.y)/v.scale});
  const clampPoint=(p,w,h)=>({x:clamp(p.x,0,w),y:clamp(p.y,0,h)});
  const pointInImage=(p,w,h)=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&w>0&&h>0&&p.x>=0&&p.y>=0&&p.x<=w&&p.y<=h;
  function zoomAt(v,p,scale){scale=clamp(scale,.001,32);const q=toImage(p,v);return {x:p.x-q.x*scale,y:p.y-q.y*scale,scale};}
  const box=(a,b)=>({x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(a.x-b.x),height:Math.abs(a.y-b.y)});
  function fitBox(b,w,h,padding=24){if(b.width<=0||b.height<=0||w<=padding*2||h<=padding*2)return null;const scale=clamp(Math.min((w-padding*2)/b.width,(h-padding*2)/b.height),.001,32);return {x:(w-b.width*scale)/2-b.x*scale,y:(h-b.height*scale)/2-b.y*scale,scale};}
  function viewSnapshot(view,width,height,vw,vh){
    const fit=fitBox({x:0,y:0,width,height},vw,vh,28);if(!fit||!width||!height)return null;
    return {u:(vw/2-view.x)/(width*view.scale),v:(vh/2-view.y)/(height*view.scale),zoom:view.scale/fit.scale};
  }
  function fromViewSnapshot(state,width,height,vw,vh){
    const fit=fitBox({x:0,y:0,width,height},vw,vh,28);if(!fit||!state||![state.u,state.v,state.zoom].every(Number.isFinite)||state.zoom<=0)return null;
    const scale=clamp(fit.scale*state.zoom,.001,32);return {x:vw/2-state.u*width*scale,y:vh/2-state.v*height*scale,scale};
  }
  function measure(a,b){const dx=b.x-a.x,dy=b.y-a.y;return {dx,dy,distance:Math.hypot(dx,dy)};}
  function ticks(dimension,viewport,scale,origin){const target=80/scale,power=10**Math.floor(Math.log10(target));const step=[1,2,5,10].find(n=>n*power>=target)*power;const first=Math.max(0,Math.ceil((-origin/scale)/step)*step),last=Math.min(dimension,(viewport-origin)/scale),result=[];for(let value=first;value<=last&&result.length<100;value+=step)result.push({value,screen:origin+value*scale});return result;}
  function shapeBounds(shape){
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    for(const p of shape.points){
      left=Math.min(left,p.x);top=Math.min(top,p.y);
      right=Math.max(right,p.x);bottom=Math.max(bottom,p.y);
    }
    return {left,top,right,bottom};
  }
  function clampTranslation(bounds,dx,dy,w,h){
    return {x:clamp(dx,-bounds.left,w-bounds.right),y:clamp(dy,-bounds.top,h-bounds.bottom)};
  }
  function moveShape(shape,dx,dy,w,h){
    const delta=clampTranslation(shapeBounds(shape),dx,dy,w,h);
    return {...shape,points:shape.points.map(p=>clampPoint({x:p.x+delta.x,y:p.y+delta.y},w,h))};
  }
  // The server also validates identifiers, shapes and geometry on save.
  function canCommit(shapes){
    let points=0;
    return shapes.length<=1000&&shapes.every(s=>s.points.length<=5000&&(points+=s.points.length)<=50000);
  }
  const observationTools=['pan','zoom','ruler'];
  function toolShortcut(event){
    if(event.metaKey||event.ctrlKey||event.altKey||event.editing||event.isComposing||event.repeat)return null;
    return ({v:'pan',z:'zoom',r:'ruler',a:'arrow',l:'line',m:'rect',o:'ellipse',b:'pen',t:'text',h:'hguide',g:'vguide'})[(event.key||'').toLowerCase()]||null;
  }
  const isSaveShortcut=event=>Boolean((event.metaKey||event.ctrlKey)&&!event.altKey&&(event.key||'').toLowerCase()==='s');
  function editStatus(state){
    if(state.error)return 'error';if(state.ready===false)return 'loading';if(state.readonly)return 'snapshot';
    if(state.saving)return 'saving';if(state.pendingText)return 'pending';if(state.dirty)return 'dirty';
    return state.revision>0?'saved':'empty';
  }
  // All nested mutable data in a markup item lives in its points. Share only
  // entries frozen here. A move replaces a single shape, never an old snapshot.
  const immutableShapes=new WeakSet();
  function freezeShape(shape){
    if(immutableShapes.has(shape))return shape;
    const copy={...shape};
    if(shape.points)copy.points=Object.freeze(shape.points.map(p=>Object.freeze({...p})));
    immutableShapes.add(copy);
    return Object.freeze(copy);
  }
  const snapshot=shapes=>Object.freeze(shapes.map(freezeShape));
  function sameShapes(a,b){
    return a===b||a.length===b.length&&a.every((s,i)=>{
      const t=b[i];
      return s===t||s.id===t.id&&s.type===t.type&&s.color===t.color&&s.width===t.width&&
        s.text===t.text&&s.fontSize===t.fontSize&&s.points?.length===t.points?.length&&
        (!s.points||s.points.every((p,j)=>p.x===t.points[j].x&&p.y===t.points[j].y));
    });
  }
  class History{
    constructor(initial){this.entries=[snapshot(initial)];this.index=0;this.markSaved();}
    get current(){return this.entries[this.index];}
    get canUndo(){return this.index>0;}
    get canRedo(){return this.index<this.entries.length-1;}
    markSaved(value=this.current){this.saved=value;this.refresh();}
    refresh(){this.dirty=!sameShapes(this.current,this.saved);return this.current;}
    push(value){
      if(sameShapes(value,this.current))return this.current;
      this.entries.splice(this.index+1);
      this.entries.push(snapshot(value));
      if(this.entries.length>100)this.entries.shift();
      this.index=this.entries.length-1;
      return this.refresh();
    }
    undo(){if(this.canUndo)this.index--;return this.refresh();}
    redo(){if(this.canRedo)this.index++;return this.refresh();}
    clear(){return this.push([]);}
  }
  return {clamp,toImage,clampPoint,pointInImage,zoomAt,box,fitBox,viewSnapshot,fromViewSnapshot,measure,ticks,shapeBounds,clampTranslation,moveShape,canCommit,History,observationTools,toolShortcut,isSaveShortcut,editStatus};
});
