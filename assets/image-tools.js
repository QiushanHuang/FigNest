/* Original-pixel image markup. Also embedded in self-contained read-only galleries. */
(function(root){
  'use strict';
  const G=root.FigNestImageGeometry,NS='http://www.w3.org/2000/svg';
  const node=(tag,text,cls)=>{
    const n=document.createElement(tag);
    if(text!==undefined)n.textContent=text;
    if(cls)n.className=cls;
    return n;
  };
  const svg=(tag,attrs={},text)=>{
    const n=document.createElementNS(NS,tag);
    for(const [key,value] of Object.entries(attrs))n.setAttribute(key,String(value));
    if(text!==undefined)n.textContent=text;
    return n;
  };
  const setText=(n,value)=>{if(n.textContent!==value)n.textContent=value;};
  const format=n=>Number(n.toFixed(1)).toString();
  const tools=[
    ['pan','平移','V','拖动图片'],
    ['zoom','框选放大','Z','拖出观察区域'],
    ['ruler','像素测距','R','拖出两点'],
    ['select','选择','','拖动标注，Delete 删除','M5 3l15 9-7 1-3 7z'],
    ['arrow','箭头','A','在图片内拖动','M4 20 20 4M8 4h12v12'],
    ['line','直线','L','在图片内拖动','M4 20 20 4'],
    ['rect','矩形','M','在图片内拖动','M3 5h18v14H3z'],
    ['ellipse','椭圆','O','在图片内拖动','M2.5 12a9.5 7 0 1 0 19 0 9.5 7 0 1 0-19 0'],
    ['pen','画笔','B','在图片内拖动','m10 15 9-12 2 2-8 11m0 0c0 4-4 5-10 5 3-2 2-5 4-7 2-2 5-1 6 2Z'],
    ['text','文字','T','输入后点击图片放置','M4 8V4h16v4M12 4v16m-4 0h8'],
    ['hguide','水平参考线','H','点击图片','M2 12h3m3 0h3m3 0h3m3 0h2M9 4l3 3 3-3m-6 16 3-3 3 3'],
    ['vguide','垂直参考线','G','点击图片','M12 2v3m0 3v3m0 3v3m0 3v2M4 9l3 3-3 3m16-6-3 3 3 3']
  ];
  const hints=Object.fromEntries(tools.map(([name,label,,hint])=>[name,label+' · '+hint]));
  function icon(path){
    const n=svg('svg',{viewBox:'0 0 24 24',width:17,height:17,fill:'none',stroke:'currentColor',
      'stroke-width':1.75,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'});
    n.append(svg('path',{d:path}));
    return n;
  }

  // Build paths once. SVG keeps strokes at their screen width while we
  // compensate only for labels, arrowheads and measurement endpoints.
  function shapeNode(s,w,h,scale=1){
    const group=svg('g',{'data-shape':s.id,stroke:s.color,fill:'none','stroke-linecap':'round','stroke-linejoin':'round'});
    const a=s.points[0],b=s.points[1]||a;
    const line=(p,q)=>svg('line',{x1:p.x,y1:p.y,x2:q.x,y2:q.y});
    const label=(x,y,text)=>svg('text',{x,y,fill:s.color,stroke:'white','stroke-width':3,
      'paint-order':'stroke','font-size':12,'font-family':'system-ui, sans-serif'},text);
    const decorations=[];
    function fixed(n,origin){
      group.append(n);
      decorations.push(unit=>n.setAttribute('transform','translate('+origin.x+' '+origin.y+') scale('+unit+')'));
    }
    if(s.type==='rect')group.append(svg('rect',{...G.box(a,b),fill:'transparent'}));
    else if(s.type==='ellipse'){
      const box=G.box(a,b);
      group.append(svg('ellipse',{cx:box.x+box.width/2,cy:box.y+box.height/2,rx:box.width/2,ry:box.height/2,fill:'transparent'}));
    }else if(s.type==='pen'){
      group.append(svg('polyline',{points:s.points.map(p=>p.x+','+p.y).join(' ')}));
    }else if(s.type==='text'){
      group.append(svg('text',{x:a.x,y:a.y,'font-size':s.fontSize,'font-family':'system-ui, sans-serif',fill:s.color,stroke:'none'},s.text));
    }else if(s.type==='hguide'||s.type==='vguide'){
      const horizontal=s.type==='hguide';
      const guide=horizontal?line({x:0,y:a.y},{x:w,y:a.y}):line({x:a.x,y:0},{x:a.x,y:h});
      group.append(guide);
      guide.setAttribute('stroke-dasharray','6 4');
      if(horizontal)fixed(label(4,-5,'y = '+format(a.y)+' px'),{x:0,y:a.y});
      else fixed(label(4,15,'x = '+format(a.x)+' px'),{x:a.x,y:0});
    }else{
      group.append(line(a,b));
      if(s.type==='arrow'){
        const angle=Math.atan2(b.y-a.y,b.x-a.x);
        const wing=delta=>-12*Math.cos(angle+delta)+','+-12*Math.sin(angle+delta);
        fixed(svg('polyline',{points:wing(-.5)+' 0,0 '+wing(.5),'stroke-width':s.width}),b);
      }
      if(s.type==='ruler'){
        for(const p of [a,b])fixed(svg('circle',{cx:0,cy:0,r:3,fill:s.color,'stroke-width':s.width}),p);
        const m=G.measure(a,b);
        fixed(label(5,-8,format(m.distance)+' px · Δx '+format(m.dx)+' · Δy '+format(m.dy)),{x:(a.x+b.x)/2,y:(a.y+b.y)/2});
      }
    }
    if(s.type!=='text'){
      group.setAttribute('stroke-width',s.width);
      group.firstElementChild.setAttribute('vector-effect','non-scaling-stroke');
    }
    function resize(nextScale){
      const unit=1/nextScale;
      for(const update of decorations)update(unit);
    }
    resize(scale);
    return {group,resize:decorations.length?resize:null};
  }

  function drawingLayer(overlay){
    const marks=svg('g'),draftLayer=svg('g',{'pointer-events':'none'});
    const canvas=svg('g');
    canvas.append(marks,draftLayer);
    overlay.append(canvas);
    // Immutable history references distinguish edited strokes from unchanged ones.
    const nodes=new Map();
    let rendered=null,scale=0,highlighted=null,handles=null,moving=null,vertices=null;
    function paint(shapes,selected,width,height,nextScale,show,gesture,draft){
      marks.style.display=show?'':'none';
      if(!show&&!draft){
        if(draftLayer.firstChild)draftLayer.replaceChildren();
        vertices=null;
        return;
      }
      // Use the image's exact scale, independent of CSS layout rounding.
      if(scale!==nextScale)canvas.setAttribute('transform','scale('+nextScale+')');
      if(rendered!==shapes){
        const keep=new Set(shapes);
        for(const [shape,entry] of nodes){
          if(!keep.has(shape)){entry.group.remove();nodes.delete(shape);}
        }
        for(let i=0;i<shapes.length;i++){
          const shape=shapes[i];
          if(nodes.has(shape))continue;
          const entry=shapeNode(shape,width,height,nextScale);
          nodes.set(shape,entry);
          marks.insertBefore(entry.group,marks.children[i]||null);
        }
        rendered=shapes;
      }
      if(scale!==nextScale&&scale)for(const entry of nodes.values())entry.resize?.(nextScale);
      const target=selected?shapes.find(s=>s.id===selected):null;
      if(highlighted!==target||scale!==nextScale){
        handles?.remove();
        highlighted=target;
        if(target){
          handles=svg('g',{'pointer-events':'none'});
          for(const p of [target.points[0],target.points.at(-1)])handles.append(svg('rect',{
            x:p.x-4/nextScale,y:p.y-4/nextScale,width:8/nextScale,height:8/nextScale,
            fill:'white',stroke:'#2676d8','stroke-width':1/nextScale
          }));
          nodes.get(target).group.append(handles);
        }
      }
      scale=nextScale;
      // Drag the existing SVG node. Commit transformed points only on release.
      if(gesture?.kind==='move'){
        const {original,delta}=gesture;
        moving=nodes.get(original).group;
        moving.setAttribute('transform','translate('+delta.x+' '+delta.y+')');
      }else if(moving){
        moving.removeAttribute('transform');
        moving=null;
      }
      if(!draft){
        if(draftLayer.firstChild)draftLayer.replaceChildren();
        vertices=null;
      }else if(draft.type==='zoom'){
        draftLayer.replaceChildren(svg('rect',{...G.box(...draft.points),fill:'#2680eb22',
          stroke:'#2676d8','stroke-width':1.5/scale,'stroke-dasharray':5/scale+' '+3/scale}));
      }else if(draft.type==='pen'){
        if(!vertices){
          const entry=shapeNode({...draft,points:[]},width,height,scale);
          draftLayer.replaceChildren(entry.group);
          vertices=entry.group.firstChild.points;
        }
        while(vertices.numberOfItems<draft.points.length){
          const p=draft.points[vertices.numberOfItems],v=overlay.createSVGPoint();
          v.x=p.x;v.y=p.y;vertices.appendItem(v);
        }
      }else draftLayer.replaceChildren(shapeNode(draft,width,height,scale).group);
    }
    return paint;
  }

  function rulerLayer(axes){
    function axis(horizontal){
      const group=svg('g'),ticks=[];
      axes.append(group);
      return (values,extent)=>{
        for(let i=0;i<values.length;i++){
          const {value,screen}=values[i];
          if(!ticks[i]){
            const n=svg('g');
            n.append(svg('line',horizontal?{x1:0,y1:16,x2:0,y2:22}:{x1:22,y1:0,x2:28,y2:0}),
              svg('text',horizontal?{x:3,y:12}:{x:3,y:-3}));
            ticks.push(n);
            group.append(n);
          }
          const tick=ticks[i],label=tick.lastChild,text=format(value);
          tick.style.display='';
          tick.setAttribute('transform',horizontal?'translate('+screen+' 0)':'translate(0 '+screen+')');
          // Never clip the last digit (e.g. 1000 becoming 100). Reserve room
          // for tabular digits without measuring text after each DOM write.
          const span=7*text.length+5;
          const rotate=!horizontal&&text.length>4;
          const end=horizontal?screen+span>extent:rotate&&screen<22+span;
          const anchor=end?'end':'start';
          if(label.getAttribute('text-anchor')!==anchor||label.hasAttribute('transform')!==rotate){
            label.setAttribute('text-anchor',anchor);
            label.setAttribute('x',end?-3:3);
            label.setAttribute('y',horizontal?12:rotate?15:-3);
            if(rotate)label.setAttribute('transform','rotate(-90)');
            else label.removeAttribute('transform');
          }
          setText(label,text);
        }
        for(let i=values.length;i<ticks.length;i++)ticks[i].style.display='none';
      };
    }
    axes.append(svg('rect',{x:0,y:0,width:'100%',height:22}),svg('rect',{x:0,y:0,width:28,height:'100%'}));
    const horizontal=axis(true),vertical=axis(false);
    axes.append(svg('text',{x:3,y:13},'px'));
    return (width,height,vw,vh,view,visible)=>{
      axes.style.display=visible?'':'none';
      if(!visible)return;
      horizontal(G.ticks(width,vw,view.scale,view.x).filter(t=>t.screen>29),vw);
      vertical(G.ticks(height,vh,view.scale,view.y).filter(t=>t.screen>24),vh);
    };
  }

  function mount(host,row,options={}){
    const image=host.querySelector('img');
    if(!image)return null;
    const readonly=Boolean(options.readonly),externalNotify=options.notify||(()=>{});
    let width=0,height=0,vw=0,vh=0,view={x:0,y:0,scale:1},mode='fit',linkedView=null;
    let history=new G.History([]),revision=0,blob=row.blob,tool='pan',selected='';
    let ready=false,disposed=false,active=false,gesture=null,draft=null,show=true,showAxes=true,space=false,saving=null;
    let expanded=options.expanded===true,defaultExpanded=expanded,pendingText=false,errorMessage='',infoMessage='',saveError='';
    let frame=null,sendView=false,previousState=null,previousView=null,previousShapes=null,previousAxes=null,cursor=null,paintDraft=false;
    host.classList.add('image-editor');
    host.replaceChildren();
    function toolbarNode(cls,name){
      const bar=node('div',undefined,cls);
      bar.setAttribute('role','toolbar');
      bar.setAttribute('aria-label',name);
      return bar;
    }
    const controls=toolbarNode('image-view-controls','观察工具'),toolbar=toolbarNode('image-toolbox','标注工具栏');
    toolbar.id='image-markup-'+crypto.randomUUID();
    const palette=node('div',undefined,'image-tool-palette'),style=node('div',undefined,'image-tool-style'),actions=node('div',undefined,'image-tool-actions');
    toolbar.append(palette,style,actions);
    const viewport=node('div',undefined,'image-viewport');
    viewport.tabIndex=0;
    const stage=node('div',undefined,'image-stage'),overlay=svg('svg',{'aria-label':'图片标注'}),
      axes=svg('svg',{'class':'image-axes','aria-hidden':'true',width:'100%',height:'100%'});
    const paintDrawing=drawingLayer(overlay),paintRulers=rulerLayer(axes);
    image.loading='eager';
    image.draggable=false;
    stage.append(image,overlay);
    viewport.append(stage,axes);
    const status=node('div',undefined,'image-status'),dimensions=node('span',undefined,'image-dimensions'),
      modeHint=node('span',undefined,'image-mode-hint'),coordinates=node('span',undefined,'image-coordinates'),
      saveState=node('span',undefined,'image-save-state'),errorLine=node('p',undefined,'image-inline-error');
    saveState.setAttribute('role','status');
    saveState.setAttribute('aria-live','polite');
    coordinates.setAttribute('aria-live','off');
    errorLine.setAttribute('role','alert');
    errorLine.hidden=true;
    status.append(dimensions,modeHint,coordinates,saveState);
    host.append(controls,toolbar,viewport,errorLine,status);
    const buttons=new Map();
    function activate(){if(!active&&!disposed)options.activate?.(controller);}
    host.addEventListener('focusin',activate);
    function notify(message,error=false){
      if(disposed)return;
      if(error)errorMessage=saveError||message;
      else infoMessage=message;
      renderStatus();
      externalNotify(message,error);
    }
    function clearFeedback(){
      infoMessage='';
      if(ready)errorMessage=saveError;
    }
    function action(label,fn,target=actions,cls){
      const b=node('button',label,cls);
      b.type='button';
      b.onclick=async()=>{
        activate();
        try{await fn();}catch(error){notify(error.message,true);}
      };
      target.append(b);
      return b;
    }
    const color=node('input');
    color.type='color';color.value='#e84c3d';color.setAttribute('aria-label','标注颜色');
    const thickness=node('select');
    thickness.setAttribute('aria-label','线宽');
    for(const n of [1,2,3,5,8]){const op=node('option',n+' px');op.value=n;thickness.append(op);}
    thickness.value=2;
    const textInput=node('input');
    textInput.type='text';textInput.placeholder='输入文字，再点击图片';
    textInput.maxLength=500;textInput.setAttribute('aria-label','标注文字');textInput.hidden=true;
    if(!readonly)style.append(color,thickness,textInput);
    textInput.oninput=()=>{pendingText=Boolean(textInput.value.trim());clearFeedback();render();};
    for(const [name,label,key,hint,path] of tools){
      if(readonly&&!['pan','zoom'].includes(name))continue;
      const b=action(label,()=>chooseTool(name),path?palette:controls);
      if(path)b.replaceChildren(icon(path));
      b.setAttribute('aria-label',label);
      b.title=label+(key?' ('+key+')':'')+' · '+hint;
      if(key)b.setAttribute('aria-keyshortcuts',key);
      b.dataset.tool=name;
      buttons.set(name,b);
    }
    action('−',()=>zoom(view.scale/1.25),controls).setAttribute('aria-label','缩小');
    const zoomLabel=node('output','100%');
    zoomLabel.setAttribute('aria-label','缩放比例');
    controls.append(zoomLabel);
    action('＋',()=>zoom(view.scale*1.25),controls).setAttribute('aria-label','放大');
    action('适应窗口',()=>fit(),controls);
    action('100%',()=>original(),controls);
    const axesButton=action('像素标尺',()=>{showAxes=!showAxes;render();},controls);
    const hideButton=action('显示标注',()=>{show=!show;render();},controls);
    let undo,redo,remove,saveButton,clearButton,expandButton,defaultCheck;
    if(!readonly){
      expandButton=action('标注工具',()=>setExpanded(!expanded),controls);
      expandButton.setAttribute('aria-controls',toolbar.id);
      expandButton.setAttribute('aria-label','标注工具');
      clearButton=action('清除标注',()=>{
        cancelGesture();
        const count=history.current.length;
        selected='';clearFeedback();
        history.clear();
        render();
        notify('已清除 '+count+' 个标注，可撤销。');
      },controls);
      undo=action('↶',()=>stepHistory(false),controls);undo.setAttribute('aria-label','撤销');
      redo=action('↷',()=>stepHistory(true),controls);redo.setAttribute('aria-label','重做');
      const defaultLabel=node('label',undefined,'image-default-toggle');
      defaultCheck=node('input');defaultCheck.type='checkbox';defaultCheck.checked=defaultExpanded;
      defaultLabel.append(defaultCheck,node('span','默认展开标注'));
      actions.append(defaultLabel);
      defaultCheck.onchange=async()=>{
        const value=defaultCheck.checked;
        defaultCheck.disabled=true;
        try{await options.saveExpandedDefault(value);defaultExpanded=value;setExpanded(value);}
        catch(error){defaultCheck.checked=defaultExpanded;notify(error.message,true);}
        finally{defaultCheck.disabled=false;}
      };
      remove=action('删除所选',removeSelected);
      saveButton=action('保存标注',save,controls,'primary');
      function exportAction(format,fn){
        const b=action(format,fn);
        b.title='导出标注 '+format;
        b.setAttribute('aria-label',b.title);
        b.prepend(icon('M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5'));
        return b;
      }
      exportAction('PNG',exportPNG);
      exportAction('JSON',()=>download(new Blob([JSON.stringify(documentValue(),null,2)],{type:'application/json'}),'标注.json'));
    }
    function setExpanded(value){
      expanded=Boolean(value)&&!readonly;
      toolbar.hidden=!expanded;
      if(!expanded&&!G.observationTools.includes(tool))chooseTool('pan');
      else render();
    }
    function chooseTool(next){
      if(!buttons.has(next)||!ready&&!['pan','zoom'].includes(next))return;
      cancelGesture();
      clearFeedback();
      tool=next;
      if(!G.observationTools.includes(tool)){expanded=true;toolbar.hidden=false;}
      selected='';
      viewport.dataset.tool=tool;
      viewport.setAttribute('aria-label','图片画布 · '+hints[tool]+'，滚轮缩放');
      textInput.hidden=tool!=='text';
      render();
      if(tool==='text'){
        textInput.focus({preventScroll:true});
        textInput.select();
        textInput.scrollIntoView({block:'nearest',inline:'nearest'});
      }
    }
    function documentValue(){return {version:1,width,height,shapes:history.current};}
    function editingGesture(){
      return gesture?.kind==='draw'&&tool!=='zoom'||gesture?.kind==='move'&&Boolean(gesture.delta.x||gesture.delta.y);
    }
    function pendingChanges(){return !readonly&&Boolean(pendingText||saving||history.dirty);}
    function dirty(){return pendingChanges()||!readonly&&Boolean(editingGesture());}
    function commit(next){
      if(!G.canCommit(next)){
        notify('每张图片最多 1000 个标注、共 50000 个点。请先精简画笔或其他标注。',true);
        return false;
      }
      clearFeedback();
      history.push(next);
      return true;
    }
    function stepHistory(forward){
      cancelGesture();
      if(forward)history.redo();else history.undo();
      selected='';clearFeedback();
      render();
    }
    function removeSelected(){
      if(!selected)return;
      cancelGesture();
      commit(history.current.filter(s=>s.id!==selected));
      selected='';
      render();
    }
    function viewSnapshot(){return G.viewSnapshot(view,width,height,vw,vh);}
    function setViewSnapshot(state){
      if(disposed||!state)return;
      linkedView=state;
      mode='linked';
      const next=G.fromViewSnapshot(state,width,height,vw,vh);
      if(next){view=next;render();}
    }
    function fit(emit=true){
      if(!width)return;
      mode='fit';
      view=G.fitBox({x:0,y:0,width,height},vw,vh,28)||view;
      render(emit);
    }
    function original(emit=true){
      mode='manual';
      view=G.zoomAt(view,{x:vw/2,y:vh/2},1);
      render(emit);
    }
    function zoom(scale,point={x:vw/2,y:vh/2},defer=false){
      const next=G.zoomAt(view,point,scale);
      if(next.scale===view.scale)return;
      mode='manual';
      view=next;
      if(defer)queuePaint(true);else render(true);
    }
    function resize(){
      if(disposed||!width)return;
      const w=viewport.clientWidth,h=viewport.clientHeight;
      if(!w||!h||w===vw&&h===vh)return;
      if(mode==='manual'&&vw&&vh)view={...view,x:view.x+(w-vw)/2,y:view.y+(h-vh)/2};
      vw=w;vh=h;
      previousAxes=null;
      if(mode==='fit')fit();
      else if(mode==='linked')setViewSnapshot(linkedView);
      else render(true);
    }

    function getState(){
      return {tool,expanded,ready,scale:view.scale,canUndo:history.canUndo,canRedo:history.canRedo,
        hasAnnotations:history.current.length>0,pendingText,dirty:dirty(),saving:Boolean(saving),show,showAxes};
    }
    function renderStatus(){
      const state=G.editStatus({ready,readonly,revision,dirty:pendingChanges(),pendingText,saving:Boolean(saving),error:Boolean(errorMessage)});
      const label=({loading:'正在载入',empty:'暂无标注',saved:'已保存',dirty:'未保存',pending:'文字待放置',
        saving:'正在保存',error:!ready?'载入未完成':saveError?'保存未完成':'操作未完成',snapshot:'只读快照'})[state];
      if(saveState.dataset.state!==state)saveState.dataset.state=state;
      setText(saveState,label);
      const size=width?width+' × '+height+' px · '+history.current.length+' 标注':'';
      if(dimensions.textContent!==size){dimensions.textContent=size;dimensions.title=size;}
      setText(modeHint,infoMessage||hints[tool]);
      errorLine.hidden=!errorMessage;
      setText(errorLine,errorMessage);
      if(previousState){previousState.errorMessage=errorMessage;previousState.infoMessage=infoMessage;}
    }
    function renderControls(){
      const state=getState();
      // Closing must guard in-flight strokes, but showing a new toolbar button
      // mid-stroke could resize the canvas between pointerdown and pointerup.
      state.dirty=pendingChanges();
      const changed=!previousState||Object.keys(state).some(key=>key!=='scale'&&state[key]!==previousState[key]);
      const scaleChanged=previousState?.scale!==state.scale;
      const refresh=changed||previousState.selected!==selected||previousState.count!==history.current.length||
        previousState.errorMessage!==errorMessage||previousState.infoMessage!==infoMessage;
      if(!refresh){
        if(scaleChanged){
          previousState.scale=state.scale;
          options.stateChanged?.();
        }
        return;
      }
      previousState={...state,selected,count:history.current.length,errorMessage,infoMessage};
      for(const [name,b] of buttons){
        b.setAttribute('aria-pressed',String(name===tool));
        b.disabled=!ready&&!['pan','zoom'].includes(name);
      }
      axesButton.setAttribute('aria-pressed',String(showAxes));
      hideButton.setAttribute('aria-pressed',String(show));
      if(!readonly){
        expandButton.setAttribute('aria-expanded',String(expanded));
        setText(expandButton,expanded?'收起标注工具':'展开标注工具');
        undo.disabled=!ready||!state.canUndo;
        redo.disabled=!ready||!state.canRedo;
        remove.disabled=!ready||!selected;
        clearButton.disabled=!ready||!state.hasAnnotations;
        saveButton.disabled=!ready||!state.dirty||state.saving;
        setText(saveButton,state.saving?'正在保存…':'保存标注');
        saveButton.hidden=!state.dirty&&!state.saving;
      }
      renderStatus();
      if(changed||scaleChanged)options.stateChanged?.();
    }
    function renderCoordinates(){
      let text='';
      if(draft?.type==='ruler'){
        const m=G.measure(...draft.points);
        text=format(m.distance)+' px · Δx '+format(m.dx)+' · Δy '+format(m.dy);
      }else if(cursor){
        const raw=G.toImage(cursor,view);
        text=G.pointInImage(raw,width,height)?'x '+format(raw.x)+' · y '+format(raw.y)+' px':'图片外';
      }
      setText(coordinates,text);
    }
    // Keep all samples and accumulate wheel deltas synchronously, but paint and
    // propagate the resulting view at most once per frame during a gesture.
    function queuePaint(emit=false){
      if(disposed)return;
      sendView||=emit;
      if(frame===null)frame=requestAnimationFrame(paint);
    }
    function render(emit=false){
      if(disposed)return;
      if(frame!==null)cancelAnimationFrame(frame);
      sendView||=emit;
      paint();
    }
    function paint(){
      frame=null;
      if(disposed)return;
      if(sendView){
        sendView=false;
        const state=viewSnapshot();
        if(state)options.viewChanged?.(controller,state);
      }
      if(width){
        if(previousView!==view){
          stage.style.transform='translate('+view.x+'px,'+view.y+'px)';
          if(previousView?.scale!==view.scale){
            stage.style.width=width*view.scale+'px';
            stage.style.height=height*view.scale+'px';
            image.style.transform='scale('+view.scale+')';
          }
          setText(zoomLabel,format(view.scale*100)+'%');
        }
        if(previousView!==view||previousAxes!==showAxes)paintRulers(width,height,vw,vh,view,showAxes);
        if(paintDraft||previousView?.scale!==view.scale||previousState?.show!==show||
          previousState?.selected!==selected||previousShapes!==history.current){
          paintDrawing(history.current,selected,width,height,view.scale,show,gesture,draft);
          previousShapes=history.current;
          paintDraft=false;
        }
        previousView=view;
        previousAxes=showAxes;
        renderCoordinates();
      }
      renderControls();
    }

    function local(event,rect=viewport.getBoundingClientRect()){
      return {x:event.clientX-rect.left,y:event.clientY-rect.top};
    }
    function newShape(type,points){return {id:crypto.randomUUID(),type,color:color.value,width:Number(thickness.value),points};}
    viewport.addEventListener('pointerdown',event=>{
      if(disposed||gesture||!width||!event.isPrimary||(!ready&&!['pan','zoom'].includes(tool)))return;
      if(event.button!==0&&event.button!==1)return;
      activate();
      const screen=local(event),raw=G.toImage(screen,view),pan=tool==='pan'||space||event.button===1;
      if(!pan&&!['zoom','select'].includes(tool)&&!G.pointInImage(raw,width,height)){
        notify('请在图片范围内绘制标注。');
        return;
      }
      viewport.focus({preventScroll:true});
      event.preventDefault();
      const start=G.clampPoint(raw,width,height),id=event.pointerId;
      cursor=screen;
      clearFeedback();
      if(!pan&&!['zoom','select'].includes(tool))show=true;
      if(pan)gesture={kind:'pan',id,screen,view};
      else if(tool==='select'){
        selected=show?event.target.closest('[data-shape]')?.getAttribute('data-shape')||'':'';
        const original=history.current.find(s=>s.id===selected);
        if(original)gesture={kind:'move',id,start,original,bounds:G.shapeBounds(original),delta:{x:0,y:0}};
      }else if(tool==='text'){
        const text=textInput.value.trim();
        if(!text){notify('先在工具栏输入标注文字。');textInput.focus();return;}
        const mark={...newShape('text',[start]),text,fontSize:G.clamp(20/view.scale,1,10000)};
        if(commit([...history.current,mark]))pendingText=false;
      }else{
        gesture={kind:'draw',id,start};
        draft=newShape(tool,['pen','hguide','vguide'].includes(tool)?[start]:[start,start]);
        paintDraft=true;
      }
      if(gesture)viewport.setPointerCapture(id);
      render();
    });
    function extendStroke(sample,rect,last=false){
      const points=draft.points,tail=points.at(-1);
      const p=G.clampPoint(G.toImage(local(sample,rect),view),width,height);
      if(Math.hypot(tail.x-p.x,tail.y-p.y)*view.scale<=(last?0:2))return;
      if(points.length<5000)points.push(p);
      else gesture.truncated=true;
    }
    function updateGesture(event,last=false){
      const rect=viewport.getBoundingClientRect();
      cursor=local(event,rect);
      if(!gesture)return;
      if(gesture.kind==='pan'){
        const deltaX=cursor.x-gesture.screen.x,deltaY=cursor.y-gesture.screen.y;
        if(deltaX||deltaY||gesture.view!==view){
          mode='manual';
          view={...gesture.view,x:gesture.view.x+deltaX,y:gesture.view.y+deltaY};
        }
        return;
      }
      const p=G.clampPoint(G.toImage(cursor,view),width,height);
      if(gesture.kind==='move'){
        const dx=gesture.original.type==='hguide'?0:p.x-gesture.start.x;
        const dy=gesture.original.type==='vguide'?0:p.y-gesture.start.y;
        gesture.delta=G.clampTranslation(gesture.bounds,dx,dy,width,height);
      }else if(tool==='pen'){
        for(const sample of event.getCoalescedEvents?.()||[])extendStroke(sample,rect);
        extendStroke(event,rect,last);
      }else if(tool==='hguide'||tool==='vguide')draft.points=[p];
      else draft.points[1]=p;
      paintDraft=true;
    }
    viewport.addEventListener('pointermove',event=>{
      if(disposed||!width||!event.isPrimary||gesture&&gesture.id!==event.pointerId)return;
      updateGesture(event);
      queuePaint(gesture?.kind==='pan');
    });
    viewport.addEventListener('pointerleave',()=>{
      if(!gesture){cursor=null;queuePaint();}
    });
    function finishGesture(){
      const current=gesture;
      gesture=null;
      draft=null;
      paintDraft=true;
      if(current&&viewport.hasPointerCapture(current.id))viewport.releasePointerCapture(current.id);
    }
    viewport.addEventListener('pointerup',event=>{
      if(!gesture||gesture.id!==event.pointerId)return;
      // Some devices send no final move before release.
      updateGesture(event,true);
      const current=gesture,completed=draft;
      finishGesture();
      let emit=current.kind==='pan';
      if(current.kind==='move'&&(current.delta.x||current.delta.y)){
        const moved=G.moveShape(current.original,current.delta.x,current.delta.y,width,height);
        commit(history.current.map(s=>s===current.original?moved:s));
      }else if(current.kind==='draw'&&completed){
        const points=completed.points;
        if(tool==='zoom'){
          const b=G.box(...points);
          if(b.width*view.scale>=5&&b.height*view.scale>=5){
            view=G.fitBox(b,vw,vh,28)||view;
            mode='manual';
            emit=true;
          }
        }else if(['hguide','vguide'].includes(tool)||G.measure(points[0],points.at(-1)).distance*view.scale>2||tool==='pen'&&points.length>2){
          const added=commit([...history.current,completed]);
          if(added&&current.truncated)notify('画笔已达每笔 5000 个点的上限，请另起一笔。');
        }
      }
      render(emit);
    });
    function cancelGesture(){
      if(gesture)finishGesture();
    }
    function interrupted(event){
      if(gesture&&gesture.id===event.pointerId){cancelGesture();cursor=null;render();}
    }
    viewport.addEventListener('pointercancel',interrupted);
    viewport.addEventListener('lostpointercapture',interrupted);
    viewport.addEventListener('wheel',event=>{
      if(disposed||!width||!event.deltaY)return;
      event.preventDefault();
      if(gesture)return;
      if(!active&&document.activeElement?.matches('.image-viewport'))viewport.focus({preventScroll:true});
      activate();
      cursor=local(event);
      const unit=event.deltaMode===1?16:event.deltaMode===2?vh:1;
      zoom(view.scale*Math.exp(-G.clamp(event.deltaY*unit,-150,150)*.003),cursor,true);
    },{passive:false});

    async function save(){
      if(readonly||disposed)return;
      if(pendingText){
        activate();
        chooseTool('text');
        throw Error('文字尚未放置。请点击图片放置文字，或按 Escape 取消。');
      }
      if(editingGesture())throw Error('请先完成当前标注，或按 Escape 取消。');
      if(saving)return saving;
      if(!ready||!history.dirty)return;
      saveError='';clearFeedback();
      const doc=documentValue();
      saving=Promise.resolve().then(()=>options.save({id:row.id,blob,revision,document:doc})).then(result=>{
        revision=result.revision;
        history.markSaved(doc.shapes);
        notify(history.dirty||pendingText?'已保存先前版本，当前仍有未保存标注。':'标注已保存');
      }).catch(error=>{
        saveError=errorMessage=error.message;
        throw error;
      }).finally(()=>{
        saving=null;
        render();
      });
      render();
      return saving;
    }
    function download(content,suffix){
      const url=URL.createObjectURL(content),a=node('a');
      a.href=url;
      a.download=(row.title||'图片').replace(/[\\/:]/g,'_')+'-'+suffix;
      document.body.append(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),60000);
    }
    async function exportPNG(){
      if(!width)return;
      if(width*height>64000000)throw Error('图片超过 6400 万像素，请导出标注 JSON 保存编辑。');
      const canvas=document.createElement('canvas');
      canvas.width=width;canvas.height=height;
      const ctx=canvas.getContext('2d');
      if(!ctx)throw Error('无法创建导出画布');
      ctx.drawImage(image,0,0,width,height);
      const drawing=svg('svg',{xmlns:NS,width,height,viewBox:'0 0 '+width+' '+height});
      for(const s of history.current)drawing.append(shapeNode(s,width,height).group);
      // The viewer permits data images. Keep its restrictive image policy intact.
      const layer=new Image();
      layer.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(drawing));
      await layer.decode();
      ctx.drawImage(layer,0,0);
      const result=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
      if(!result)throw Error('PNG 导出失败');
      download(result,'标注.png');
    }

    const observer=new ResizeObserver(resize);
    const controller={
      dirty,save,fit,original,element:host,toolbox:toolbar,getState,viewSnapshot,setViewSnapshot,
      setActive(value){
        active=Boolean(value);
        host.classList.toggle('is-active',active);
        const indicator=host.closest('.viewer-panel')?.querySelector('.panel-current');
        if(indicator)indicator.hidden=!active;
      },
      command(name){
        if(disposed)return;
        if(G.observationTools.includes(name))return chooseTool(name);
        if(name==='in')return zoom(view.scale*1.25);
        if(name==='out')return zoom(view.scale/1.25);
        if(name==='fit')return fit();
        if(name==='original')return original();
        if(name==='axes')return axesButton.click();
        if(name==='show')return hideButton.click();
        if(readonly)return;
        if(name==='expand')return setExpanded(!expanded);
        if(name==='clear')return clearButton.click();
        if(name==='undo')return undo.click();
        if(name==='redo')return redo.click();
        if(name==='save')return save();
      },
      setDefaultExpanded(value){
        defaultExpanded=Boolean(value);
        if(defaultCheck)defaultCheck.checked=defaultExpanded;
      },
      dispose(){
        if(disposed)return;
        disposed=true;
        observer.disconnect();
        if(frame!==null)cancelAnimationFrame(frame);
        cancelGesture();
        host.removeEventListener('focusin',activate);
        controls.remove();toolbar.remove(); // Comparison toolbars may live outside the image panel.
        if(viewport.parentElement===host)host.replaceChildren();
      },
      releaseKeys(){space=false;delete viewport.dataset.panHeld;},
      key(event){
        if(disposed||event.isComposing)return false;
        if(event.type==='keyup'){if(event.code==='Space')controller.releaseKeys();return false;}
        if(!readonly&&G.isSaveShortcut(event)){
          event.preventDefault();
          save().catch(error=>notify(error.message,true));
          return true;
        }
        if(event.key==='Escape'&&gesture){
          event.preventDefault();
          cancelGesture();render();
          return true;
        }
        if(event.key==='Escape'&&pendingText){
          event.preventDefault();
          pendingText=false;textInput.value='';clearFeedback();
          render();
          return true;
        }
        if(event.target.closest('input,textarea,select,[contenteditable="true"]'))return false;
        if(event.code==='Space'&&!event.metaKey&&!event.ctrlKey&&!event.altKey&&!event.target.closest('button,a')){
          space=true;viewport.dataset.panHeld='true';event.preventDefault();
          return true;
        }
        if(!readonly&&(event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='z'){
          event.preventDefault();stepHistory(event.shiftKey);return true;
        }
        if(!readonly&&(event.key==='Delete'||event.key==='Backspace')&&selected){
          event.preventDefault();removeSelected();return true;
        }
        const shortcut=G.toolShortcut(event);
        if(shortcut&&buttons.has(shortcut)){
          event.preventDefault();
          if(!gesture)chooseTool(shortcut);
          return true;
        }
        return false;
      }
    };
    chooseTool('pan');
    setExpanded(expanded);
    observer.observe(viewport);
    function prepareImage(){
      width=image.naturalWidth;height=image.naturalHeight;
      if(!width||!height||width>100000||height>100000)throw Error('不支持此图片尺寸');
      image.style.transformOrigin='0 0';
      image.style.width=width+'px';
      image.style.height=height+'px';
      overlay.setAttribute('width','100%');
      overlay.setAttribute('height','100%');
    }
    const decoded=image.complete
      ?(image.naturalWidth?Promise.resolve():Promise.reject(Error('图片无法解码')))
      :new Promise((resolve,reject)=>{
        image.addEventListener('load',resolve,{once:true});
        image.addEventListener('error',()=>reject(Error('图片无法解码')),{once:true});
      });
    const loaded=readonly?Promise.resolve({document:row.markup||null,revision:0,blob}):options.load();
    Promise.all([decoded,loaded]).then(([,result])=>{
      if(disposed)return;
      prepareImage();
      if(blob&&result.blob!==blob)throw Error('图片内容已更新，请刷新图库。');
      blob=result.blob;
      revision=result.revision;
      if(result.document){
        if(result.document.width!==width||result.document.height!==height)throw Error('原图尺寸与标注不同，已暂停编辑。');
        history=new G.History(result.document.shapes);
      }
      ready=true;
      resize();
      render();
    }).catch(error=>{
      if(disposed)return;
      ready=false;
      if(width&&width<=100000&&height&&height<=100000)resize();
      notify(error.message+' 请关闭后重试。',true);
    });
    return controller;
  }
  root.FigNestImageTools={mount};
})(globalThis);
