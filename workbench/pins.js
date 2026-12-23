// Local annotations are review input only. Never grant permissions or change the production scene.
;(()=>{
 const points=[],ray=new T.Raycaster(),vec=new T.Vector3();
 const labels={save:'保存当前方案',saveHere:'保存当前方案',planMenu:'查看或切换已存方案',addPlan:'基于当前方案新增',openDesk:'',import:'选择地图文件',grid:'切换米制网格',home:'复位当前机位',compare:'同机位对照原始外观',undo:'撤销本机调整',redo:'重做本机调整',capture:'导出当前画面',progress:'查看项目与工单',history:'查看版本、下载回执',reset:'还原当前工作区调整',isolate:'只看当前构件或恢复整栋',prompt:'选择已登记的工序',style:'切换后期画风',studioTools:'打开专业工具窗口'};
 const clean=(value,max=100)=>String(value??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
 const control='button, a[href], [role="button"], input:not([type="hidden"]), select, [role="tab"], textarea';
 const ctrlName=el=>clean(el.getAttribute('aria-label')||el.title||el.labels?.[0]?.innerText||el.innerText||el.id||el.tagName);
 const inputEl=t=>t?.closest('input,select,textarea,[contenteditable]:not([contenteditable="false"]),[role="textbox"]');
 const bar=document.createElement('button');
 bar.id='pinList';bar.type='button';bar.title='右键在控件或画布标注，按数字编辑';
 bar.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.8"/></svg><span>标注</span><b id="pinCount" hidden></b>';
 $('capture').before(bar);
 const dlg=document.createElement('dialog'),quick=document.createElement('div');
 dlg.id='pinDialog';dlg.setAttribute('aria-labelledby','pinTitle');
 dlg.innerHTML=`<div class="sideTitle">
  <div id="pinMove" tabindex="0" role="group" title="拖动标题移动，或按方向键微调"><span aria-hidden="true">⠿</span><b id="pinTitle">标注</b></div>
  <button id="pinMin" type="button" title="收起" class="icon">−</button>
  <button id="pinMax" type="button" title="放大" class="icon">□</button>
  <button id="pinClose" type="button" class="icon" aria-label="关闭标注">${icon('close')}</button></div>
 <div class="pinContent">
  <p class="pinHelp">右键添加或取消标注，点编号写备注。拖动标题栏移开窗口。刷新前请复制。</p>
  <div id="pinTabs" role="group" aria-label="选择标注"></div><div id="pinForm" hidden>
  <div class="box"><strong id="pinLabel"></strong><div id="pinRole"></div><div id="pinAccess"></div><small id="pinContext"></small></div>
  <label for="pinNote" id="pinCaption">备注</label><textarea id="pinNote" placeholder="希望怎么修改？" maxlength="600"></textarea>
  <div class="pinRow"><button id="pinRemove">取消这处标注</button><button id="pinSave" class="border">保存备注</button></div>
  <hr><label for="pinInstruction">整体要求</label>
  <textarea id="pinInstruction" placeholder="例如，让 1、2 的颜色一致，保留 3 的轮廓" maxlength="900"></textarea>
  <p id="pinScope" aria-live="polite"></p>
  <div class="pinRow"><button id="pinCopy" class="border">复制完整请求</button><button id="pinLocal" type="button" class="border" hidden>规则预检</button><button id="pinAnalyze" type="button" class="primary">分析标注</button></div>
  <small id="pinProvider"></small><div id="pinAnswer" role="status" aria-live="polite"></div><textarea id="pinFallback" readonly hidden aria-label="待复制的标注请求"></textarea></div></div>
  <button id="pinResize" title="拖动或按方向键缩放" aria-label="调整标注窗口大小"></button>`;
 quick.id='pinQuick';quick.hidden=true;quick.setAttribute('role','group');quick.setAttribute('aria-labelledby','pinQuickTitle');
 quick.innerHTML=`<div><label id="pinQuickTitle" for="pinQuickNote"></label><button id="pinQuickClose" class="icon" aria-label="收起备注">${icon('close')}</button></div>
  <textarea id="pinQuickNote" maxlength="600" rows="2" placeholder="写备注，可稍后补充"></textarea>
  <div><button id="pinQuickMore">全部标注</button><button id="pinQuickDone" class="primary" title="回车完成，Shift + 回车换行">完成</button></div>`;
 document.body.append(dlg,quick);
 let active=null,editing=null,drawPending=false,numeric='',timer,analysisTicket=0;
 let controller;
 const modelEnabled=window.gmtPinsUseModel===true;
 $('pinAnalyze').textContent=modelEnabled?'本机模型分析':'规则预检';
 $('pinLocal').hidden=!modelEnabled;
 const help=$('pinAnswer'),note=$('pinNote'),quickNote=$('pinQuickNote'),instruction=$('pinInstruction');
 function invalidate(){
  controller?.abort();controller=null;analysisTicket++;$('pinAnalyze').disabled=false;help.textContent='';$('pinFallback').hidden=true;
 }
 // The review panel is non-modal. When the editor is itself modal, host both
 // layers inside it to keep the rest of that editor interactive.
 const layer=()=>document.activeElement?.closest('dialog:modal')||[...document.querySelectorAll('dialog:modal')].at(-1)||document.body;
 const clamp=(v,min,max)=>Math.max(min,Math.min(v,max));
 let rect,compact=false,expanded=false;
 function layout(){
  const w=Math.max(1,innerWidth-16),h=Math.max(1,innerHeight-16);
  if(!rect)rect={x:w-444,y:Math.max(8,(innerHeight-640)/2),w:440,h:640};
  rect.w=clamp(rect.w,Math.min(308,w),w);rect.h=clamp(rect.h,Math.min(246,h),h);
  const ww=compact?Math.min(w,270):expanded?Math.min(w,780):rect.w;
  const hh=compact?46:expanded?h:rect.h;
  rect.x=clamp(rect.x,8,innerWidth-ww-8);rect.y=clamp(rect.y,8,innerHeight-hh-8);
  Object.assign(dlg.style,{left:rect.x+'px',top:rect.y+'px',width:ww+'px',height:hh+'px'});
  dlg.classList.toggle('isCompact',compact);
  $('pinMin').setAttribute('aria-label',compact?'展开':'收起');$('pinMax').setAttribute('aria-label',expanded?'还原':'放大');
  $('pinMin').title=compact?'展开':'收起';$('pinMin').textContent=compact?'+':'−';
  $('pinMax').title=expanded?'还原':'放大';$('pinMax').textContent=expanded?'❐':'□';
  schedule();
 }
 function drag(el,resize){
  let start=null;
  const move=(base,dx,dy)=>{
   if(resize){expanded=false;rect={...base,w:base.w+dx,h:base.h+dy}}
   else rect={...base,x:base.x+dx,y:base.y+dy};
   layout();
  };
  el.onpointerdown=e=>{
   if(e.button!==0||start)return;
   start={id:e.pointerId,x:e.clientX,y:e.clientY,rect:{...rect,w:dlg.offsetWidth,h:dlg.offsetHeight}};
   if(!resize)start.rect={...rect};
   el.setPointerCapture(e.pointerId);e.preventDefault();
  };
  el.onpointermove=e=>{if(e.pointerId===start?.id)move(start.rect,e.clientX-start.x,e.clientY-start.y)};
  el.onlostpointercapture=el.onpointercancel=()=>{start=null};
  el.onkeydown=e=>{
   if(!e.key.startsWith('Arrow'))return;
   e.preventDefault();const step=e.shiftKey?20:6;
   move(rect,e.key==='ArrowRight'?step:e.key==='ArrowLeft'?-step:0,e.key==='ArrowDown'?step:e.key==='ArrowUp'?-step:0);
  };
 }
 drag($('pinMove'),false);drag($('pinResize'),true);
 $('pinMin').onclick=()=>{compact=!compact;expanded=false;layout()};
 $('pinMax').onclick=()=>{expanded=!expanded;compact=false;layout()};
 function positionQuick(p){
  const r=p.button.getBoundingClientRect(),w=quick.offsetWidth,h=quick.offsetHeight;
  const x=r.x+r.width/2,y=r.y+r.height/2;
  const choices=[[x+22,y-22],[x-w-22,y-22],[x-w/2,y+22],[x-w/2,y-h-22],
   [x+22,y-h+22],[x-w-22,y-h+22]];
  function overlap(box,a,b){return Math.max(0,Math.min(a+w,box.right)-Math.max(a,box.left))*Math.max(0,Math.min(b+h,box.bottom)-Math.max(b,box.top))}
  const panel=dlg.open?dlg.getBoundingClientRect():null;
  const spots=points.filter(q=>q!==p&&!q.button.hidden).map(q=>q.button.getBoundingClientRect());
  const [best]=choices.map(([a,b])=>{
   const left=clamp(a,8,innerWidth-w-8),top=clamp(b,8,innerHeight-h-8);
   const score=overlap(r,left,top)*1e4+spots.reduce((s,box)=>s+overlap(box,left,top)*8,0)+
    (panel?overlap(panel,left,top):0)+Math.abs(left-a)+Math.abs(top-b);
   return {left,top,score};
  }).sort((a,b)=>a.score-b.score);
  Object.assign(quick.style,{left:best.left+'px',top:best.top+'px'});
 }
 function hideQuick(){editing=null;quick.hidden=true}
 function editQuick(p){
  clearTimeout(timer);numeric='';
  if(!p||!points.includes(p))return;
  const owner=p.dialog||document.body;if(quick.parentNode!==owner)owner.append(quick);
  editing=p;quick.hidden=false;
  $('pinQuickTitle').textContent=(points.indexOf(p)+1)+'　'+p.label;
  quickNote.value=p.note;quickNote.focus({preventScroll:true});
  quickNote.setSelectionRange(p.note.length,p.note.length);
  schedule();
 }
 function outside(e){
  if(editing&&!quick.contains(e.target)&&!e.target.closest('.gmt-pin'))hideQuick();
 }
 document.addEventListener('pointerdown',outside,true);
 document.addEventListener('close',e=>{
  if(e.target===dlg)return;
  if(e.target.contains(quick)){hideQuick();document.body.append(quick)}
  if(e.target.contains(dlg)){dlg.close();document.body.append(dlg)}
  schedule();
 },true);
 $('pinQuickDone').onclick=$('pinQuickClose').onclick=hideQuick;
 $('pinQuickMore').onclick=()=>{refs=[];open(editing)};
 quickNote.oninput=()=>{if(editing)updateNote(editing,quickNote.value)};
 quickNote.onkeydown=e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();hideQuick()}
 };
 function escape(e){
  if(e.key!=='Escape'||e.isComposing)return;
  if(editing){e.preventDefault();e.stopPropagation();hideQuick()}
  else if(dlg.open&&dlg.getClientRects().length&&dlg.parentNode===layer()){e.preventDefault();e.stopPropagation();dlg.close()}
 }
 document.addEventListener('keydown',escape,true);
 window.addEventListener('resize',()=>{if(dlg.open)layout()});
 const surface=mesh=>compare&&book.geometry&&mesh.userData.slot?.editable&&originalGeometry?originalGeometry:mesh.geometry;
 function inScene(obj){
  for(let parent=obj;parent;parent=parent.parent){
   if(!parent.visible)return false;
   if(parent===scene)return true;
  }
  return false;
 }
 function cast(x,y){
  const box=canvas.getBoundingClientRect();
  if(!box.width||!box.height||!root)return;
  const norm=new T.Vector2(2*(x-box.left)/box.width-1,1-2*(y-box.top)/box.height);
  ray.params.Line.threshold=Math.max(.001,4*(camera.right-camera.left)/camera.zoom/box.width);
  ray.setFromCamera(norm,camera);
  const targets=groundMap?.visible?[root,groundMap]:[root];
  // During original-view comparison use a temporary mesh, not a mutation of the model.
  const mesh=compare&&book.geometry&&originalGeometry?parts.get(wall.key)?.mesh:null;
  let hits=ray.intersectObjects(targets,true).filter(h=>h.object!==mesh&&inScene(h.object));
  if(mesh&&inScene(mesh)){
   const proxy=new T.Mesh(originalGeometry,frozenRaw||mesh.material);
   proxy.matrixWorld.copy(mesh.matrixWorld);
   for(const h of ray.intersectObject(proxy,false))hits.push({...h,object:mesh});
   hits.sort((a,b)=>a.distance-b.distance);
  }
  return hits[0];
 }
 const vertices=(mesh,ids)=>ids.map(i=>new T.Vector3().fromBufferAttribute(surface(mesh).attributes.position,i));
 function canvasPoint(x,y){
  const hit=cast(x,y);
  if(!hit){
   const b=canvas.getBoundingClientRect();
   return {kind:'viewport',label:'预览空白区域',role:'仅记录画面位置，未命中可见的模型或地图要素',access:'无构件编辑权限',u:(x-b.left)/b.width,v:(y-b.top)/b.height};
  }
  const obj=hit.object;
  const slot=book.slots.find(entry=>entry===obj.userData.slot&&parts.get(entry.key)?.mesh===obj);
  const local=obj.worldToLocal(hit.point.clone());
  const at={object:obj,local};
  if(hit.face){
   const ids=[hit.face.a,hit.face.b,hit.face.c];
   const bc=T.Triangle.getBarycoord(local,...vertices(obj,ids),new T.Vector3());
   if(bc&&bc.x>=-.001)Object.assign(at,{ids,bc});
  }
  if(slot){
   const edit=slot.key===wall.key&&slot.editable&&!slot.protected;
   return {...at,kind:'part',label:clean(book.name)+' · '+(zones[regionOf(slot)]||'构件'),
    role:clean([slot.node,slot.materialName,slot.role].filter(Boolean).join(' · '),185),
    access:edit?'允许主墙试色 · '+(book.geometry&&!slot.geometryLocked?'允许受限几何调整':'几何只读'):'保护面 · 只读，可提出修改意见',
    key:clean(slot.surfaceId||slot.key,140)};
  }
  const mapName=clean(metaMap?.name)||'当前地图';
  const line=obj.isLine;let who=obj;
  while(who&&!who.name&&!who.userData?.entityId&&who!==groundMap)who=who.parent;
  const identity=clean(who?.userData?.entityId||who?.name||obj.material?.name||'未命名要素');
  return {...at,kind:'map',label:mapName+' · '+(line?'轮廓线段 '+(Math.floor(hit.index/2)+1):identity),key:metaMap?.hash,
   role:(line?'地图平面轮廓':'地图网格')+' · 场景 X '+hit.point.x.toFixed(2)+' m，Z '+hit.point.z.toFixed(2)+' m', access:'仅定位地图要素，不改底图或试放位置'};
 }
 function signature(el){
  if(el.id)return '#'+el.id;
  for(const k of ['zone','view','part','color','tab','value'])if(el.dataset[k]!=null)return k+'='+el.dataset[k];
  return '';
 }
 function controlPoint(el,x,y){
  const b=el.getBoundingClientRect(),label=ctrlName(el);
  const action=(el.id==='openDesk'&&zone===2?'查看景观铺地规则与素材库':labels[el.id])||(el.dataset.zone?'切换工作区':el.dataset.part?'选择构件分组':el.dataset.tab?'切换参数页':el.dataset.view?'切换预览显示':el.dataset.value?'调整参数 '+el.dataset.value:el.dataset.color?'试用色卡 '+el.dataset.color:el.matches('select')?'选择选项':el.matches('input,textarea')?'输入参数':el.matches('a')?'打开链接':'界面操作');
  const dialog=el.closest('dialog');
  return {kind:'control',label,role:action,access:el.matches(':disabled,[aria-disabled=true]')?'当前控件已禁用':'仅标注，不触发控件',
   el,dialog,signature:signature(el),u:Math.min(.90,Math.max(.10,(x-b.left)/b.width)),v:Math.min(.85,Math.max(.15,(y-b.top)/b.height))};
 }
 function anchor(p){
  if(p.frame)return inTool(p);
  if(p.el){
   if(!p.el.isConnected&&p.signature){
    const match=$$(control).filter(el=>signature(el)===p.signature&&ctrlName(el)===p.label&&el.closest('dialog')===p.dialog);
    if(match.length===1)p.el=match[0];
   }
   if(!p.el.isConnected||!p.el.getClientRects().length||ctrlName(p.el)!==p.label)return;
   const r=p.el.getBoundingClientRect();
   const x=r.left+p.u*r.width,y=r.top+p.v*r.height;
   if(!p.el.contains(document.elementFromPoint(x,y)))return;
   // Keep the original click target usable when a button is already marked.
   return [r.width<54?r.right-4:x,r.top+4];
  }
  const r=canvas.getBoundingClientRect();
  let x,y;
  if(p.object){
   if(!inScene(p.object))return;
   if(p.ids){
    const [v1,v2,v3]=vertices(p.object,p.ids);
    vec.copy(v1).multiplyScalar(p.bc.x).addScaledVector(v2,p.bc.y).addScaledVector(v3,p.bc.z);
   }else vec.copy(p.local);
   vec.applyMatrix4(p.object.matrixWorld);
   const projected=vec.clone().project(camera);
   if(Math.abs(projected.x)>1||Math.abs(projected.y)>1||Math.abs(projected.z)>1)return;
   x=r.left+(1+projected.x)*r.width/2;y=r.top+(1-projected.y)*r.height/2;
   const hit=cast(x,y);
   if(!hit||hit.object!==p.object||(!p.object.isLine&&hit.point.distanceTo(vec)>.006))return;
  }else{
   if(p.zone!==names[zone])return;
   x=r.left+p.u*r.width;y=r.top+p.v*r.height;
  }
  if(document.elementFromPoint(x,y)!==canvas)return;
  return [x,y];
 }
 function schedule(){
  if(!points.length||drawPending)return;
  drawPending=true;requestAnimationFrame(()=>{
   drawPending=false;
   // Do not allow the previous bubbles to hide their own anchors when hit-testing.
   for(const p of points)p.button.style.pointerEvents='none';
   if(editing)quick.style.pointerEvents='none';
   const boxes=points.map(p=>p.dialog&&!p.dialog.open?null:anchor(p));
   points.forEach((p,i)=>{
    const b=p.button,pos=boxes[i];b.style.pointerEvents='';
    if(!pos){b.hidden=true;return}
    b.hidden=false;b.style.left=Math.min(innerWidth-14,Math.max(14,pos[0]))+'px';b.style.top=Math.min(innerHeight-14,Math.max(14,pos[1]))+'px';
   });
   if(editing){
    quick.style.pointerEvents='';
    if(editing.button.hidden)hideQuick();else positionQuick(editing);
   }
  });
 }
 function refresh(){
  $('pinCount').textContent=points.length;$('pinCount').hidden=!points.length;
  bar.setAttribute('aria-label','标注 '+points.length+' 处');
  points.forEach((p,i)=>{
   p.button.dataset.pin=i+1;p.button.textContent=i+1;
   p.button.title=(i+1)+' · '+p.label+'　'+(p.note.trim()||'点此填写备注');
   p.button.setAttribute('aria-label',p.button.title);
  });
  if($('pinOpen'))$('pinOpen').textContent='标注 '+points.length+' 处';
  if($('pinReferences'))$('pinReferences').value='';
  schedule();
 }
 function remove(p){
  clearTimeout(timer);numeric='';
  const index=points.indexOf(p);if(index<0)return;
  hideQuick();points.splice(index,1);p.button.remove();invalidate();
  refs=[];needsReview=needsReview||numbers(instruction.value).some(n=>n>=index+1);
  if(active===p)active=null;
  refresh();
  if(dlg.open)open(active||points[index]||points.at(-1),false);
 }
 function add(p){
  clearTimeout(timer);numeric='';
  const b=document.createElement('button');
  Object.assign(p,{button:b,zone:p.frame?'专业工具':names[zone],note:''});b.className='gmt-pin';b.type='button';b.hidden=true;
  (p.dialog||document.body).append(b);points.push(p);
  b.onclick=()=>{refs=[];invalidate();if(dlg.open)open(p,false);editQuick(p)};
  refs=[];invalidate();refresh();
  if(dlg.open)open(p,false);
  editQuick(p);
 }
 let needsReview=false,refs=[];
 function open(p=points[0],focus=true){
  clearTimeout(timer);numeric='';hideQuick();active=p||null;
  const owner=layer();
  if(!dlg.open||dlg.parentNode!==owner){
   if(dlg.open)dlg.close();
   owner.append(dlg);dlg.show();
  }
  if(focus)compact=false;
  layout();
  $('pinForm').hidden=!p;
  $('pinTitle').textContent=p?'标注 '+(points.indexOf(p)+1)+' / '+points.length:'标注与反馈';
  $('pinTabs').replaceChildren(...points.map((item,i)=>{
   const b=document.createElement('button');
   b.type='button';b.textContent=(i+1)+' '+item.label;
   b.setAttribute('aria-pressed',item===p);b.title=item.label;b.onclick=()=>{if(refs.length&&!refs.includes(item)){refs=[];invalidate()} open(item)};return b;
  }));
  if(!p)return;
  $('pinLabel').textContent=p.zone+'　/　'+p.label;
  $('pinRole').textContent=p.role;$('pinAccess').textContent=p.access;
  $('pinContext').textContent=p.frame?'专业工具内的画面标注，仅用于定位。':p.kind==='control'?'已读取控件名称与用途':p.kind==='viewport'?'画面相对坐标 '+[p.u,p.v].map(x=>Math.round(x*100)+'%').join('，'):p.kind==='map'?'已记录地图位置。换图后请重新定位。':'已记录表面位置，转动到背面时标记会隐藏。';
  $('pinCaption').textContent='标注 '+(points.indexOf(p)+1)+' 的备注';
  $('pinNote').value=p.note;
  describeScope();
  $('pinProvider').textContent=modelEnabled?'Qwen3 4B 仅读取本机标注、目标信息和备注，最多 8 处。不会上传画面或执行修改。':'此工作台未配置推理服务。规则预检仅按文字分类，可复制请求。';
  describePoint();if(focus)note.focus();
 }
 function describePoint(){
  if(!active)return;
  const hint=window.gmtPointTopic?.(active);
  $('pinRole').textContent=active.role+(hint?' · 规则提示　'+hint:'');
 }
 const review=document.createElement('button');
 review.id='pinReview';review.type='button';review.hidden=true;
 review.textContent='确认已核对新的标注编号';review.className='border wide';
 review.onclick=()=>{needsReview=false;review.hidden=true;help.textContent='';};
 $('pinInstruction').after(review);
 bar.onclick=()=>{refs=[];invalidate();open(active||points[0])};
 $('pinClose').onclick=()=>dlg.close();
 dlg.addEventListener('close',()=>{if(!dlg.open){if(dlg.parentNode!==document.body)document.body.append(dlg);refs=[];invalidate()}schedule()});
 $('pinRemove').onclick=()=>{if(active)remove(active)};
 note.oninput=()=>{if(active)updateNote(active,note.value)};
 instruction.oninput=()=>{invalidate();describeScope()};
 $('pinSave').onclick=()=>{if(active)updateNote(active,note.value);dlg.close()};
 // Extract only references in the user's overall instruction, never in a per-pin
 // note. Ignore dimensions, decimal values, ratios, durations and hex colors.
 function numbers(input){
  const digits='零一二三四五六七八九';
  const text=input.replace(/[０-９]/g,v=>String.fromCharCode(v.charCodeAt(0)-65248))
   .replace(/[①-⑳]/g,v=>'@'+(v.charCodeAt(0)-9311)+' ')
   .replace(/#[0-9a-f]{3,8}\b/gi,' ').replace(/https?:\/\/[^\s]+/gi,' ');
  const result=[];
  for(const m of text.matchAll(/\d+|[一二两三四五六七八九十]{1,3}/gu)){
   const raw=m[0],before=text.slice(0,m.index).trimEnd(),after=text.slice(m.index+raw.length).trimStart();
   const prefix=/(?:标注(?:点)?|编号|第|@|#|图钉|点位)\s*$/.test(before);
   const suffix=/^(?:号|处|个点|个标注|点位|标注)/.test(after);
   const explicit=prefix||suffix;

   if(!prefix&&/^号色/.test(after))continue;
   if(!suffix&&/^(?:毫米|厘米|千米|米|公分|平方|英尺|英寸|像素|分米|层|个|组|件|栋|块|秒|分|时|小时|天|次|遍|倍|级|档|号色|度|步|行|列|条|楼|页|点钟|[a-z_%％°×])/i.test(after))continue;
   if(/\d[:：.．×*\/\-–~]\s*$/.test(before))continue;
   if(/^(?:[.:：．×*\/\-–~]\s*\d)/.test(after))continue;
   if(!explicit&&(/[a-z_\-+×*＝=]/i.test(before.slice(-1))||/(?:到|为|宽|高|长|亮度|强度|曝光|尺寸|比例|角度|缩放|调成|增加|减小|减少|放大|缩小|提高|降低|第几|调整至|调整为|调整到)$/.test(before)))continue;
   let number=Number(raw);
   if(!Number.isInteger(number)){
    if(!explicit&&!(/^[、,，和与及]\s*[一二三四五六七八九十]/.test(after)||
      /[一二三四五六七八九十][、,，和与及]$/.test(before)&&!/^[致起样个次]/.test(after)))continue;
    const [a,b]=raw.replace('两','二').split('十');
    number=b===undefined?digits.indexOf(a):(a?digits.indexOf(a):1)*10+(b?digits.indexOf(b):0);
   }
   if(!explicit&&number>99)continue;
   if((number>0||number===0&&explicit)&&!result.includes(number))result.push(number);
  }
  return result;
 }
 function selection(){
  const ids=numbers(instruction.value);
  const invalid=ids.filter(n=>!points[n-1]);
  const subset=ids.length?ids.map(n=>points[n-1]).filter(Boolean):refs.length?refs:points;
  return {invalid,subset};
 }
 function describeScope(){
  const {invalid,subset}=selection();
  $('pinScope').textContent=invalid.length?'没有标注 '+invalid.join('、')+'，请核对编号。':
   '自动附带 '+subset.map(p=>points.indexOf(p)+1+' '+p.label).join('、')+' 的位置、识别信息及备注。';
  $('pinReview').hidden=!needsReview;
 }
 function updateNote(p,value){
  p.note=value;invalidate();
  if(active===p){
   if(note.value!==value)note.value=value;
   describePoint();
  }
  if(editing===p&&quickNote.value!==value)quickNote.value=value;
  p.button.title=(points.indexOf(p)+1)+' · '+p.label+'　'+(p.note.trim()||'点此填写备注');
  p.button.setAttribute('aria-label',p.button.title);
 }
 function request(){
  if(!points.length)return;
  const {subset,invalid}=selection();
  if(invalid.length){help.textContent='请改正无效编号 '+invalid.join('、')+' 后再发送。';instruction.focus();return}
  if(needsReview){help.textContent='编号已变更，请核对整体要求中引用的数字。';return}
  const raw=instruction.value.trim();
  const missing=subset.find(p=>!p.note.trim());
  if(missing&&(!raw||!/[a-z\u3400-\u9fff]/i.test(raw.replace(/标注|编号|和|与|第|号|点|[一二两三四五六七八九十]/gu,'')))){
   open(missing);help.textContent='请补充标注 '+(points.indexOf(missing)+1)+' 的备注或整体要求。';return;
  }
  const rows=subset.map(p=>({number:points.indexOf(p)+1,kind:p.kind,label:p.label,zone:p.zone,role:p.role,access:p.access,
   note:p.note.trim(),position:p.kind==='viewport'?'画面相对坐标 '+[p.u,p.v].map(x=>Math.round(x*100)+'%').join('，'):p.key||p.signature||''}));
  const message=['请逐点核对控件功能或建筑部件，结合人工说明给出修改建议。仅分析，不改动原件。',
   raw?'整体要求　'+raw:'',
   ...rows.map(p=>[p.number+'. '+p.zone+' / '+p.label,p.role,p.access,p.position,'人工备注　'+(p.note||'未单独备注，参照整体要求')].filter(Boolean).join('\n'))
   ].filter(Boolean).join('\n\n');
  return {points:rows,instruction:raw,message};
 }
 async function analyze(local=false){
  const body=request();if(!body)return;
  if(typeof window.gameMapToolAnalyzePins!=='function'){
   help.textContent='未接入 AI。请复制标注请求后交给可用的 AI。';return;
  }
  controller?.abort();
  controller=new AbortController();
  const ticket=++analysisTicket;
  $('pinAnalyze').disabled=true;help.textContent=(local||!modelEnabled?'规则预检':'正在用本机 Qwen3 分析（首次需加载模型）')+' · '+body.points.length+' 处标注…';
  try{
   const result=await (local?window.gmtRuleCheckPins:window.gameMapToolAnalyzePins)(body,controller.signal);
   if(ticket!==analysisTicket)return;
   if(typeof result?.analysis!=='string'||!result.analysis.trim())throw Error('未取得有效分析，请重试。');
   help.textContent=clean(result.provider||'分析',72)+' · '+result.analysis.slice(0,12000);
   help.scrollTop=0;help.scrollIntoView({block:'nearest'});
  }catch(e){
   if(ticket===analysisTicket)help.textContent='分析未完成。'+clean(e?.message||'请检查服务状态。',130);
  }finally{if(ticket===analysisTicket){controller=null;$('pinAnalyze').disabled=false}}
 }
 $('pinAnalyze').onclick=()=>analyze(false);
 $('pinLocal').onclick=()=>analyze(true);
 $('pinCopy').onclick=async()=>{
  const body=request();if(!body)return;
  const text=body.message;
  try{await navigator.clipboard.writeText(text);help.textContent='已复制 '+body.points.length+' 处标注。'}
  catch{const fallback=$('pinFallback');fallback.hidden=false;fallback.value=text;fallback.select();help.textContent='已选中，请按 Ctrl+C 复制。'}
 };
 // Existing single-stage Prompt execution stays strict and separate from AI feedback.
 const priorPrompt=$('prompt').onclick;
 $('prompt').onclick=function(e){
  priorPrompt.call(this,e);
  const input=$('request');if(!input||$('pinReferences'))return;
  const panel=document.createElement('div');panel.className='pinPrompt';
  panel.innerHTML='<label for="pinReferences">引用标注</label><input id="pinReferences" inputmode="numeric" placeholder="例如 1 或 1、3" maxlength="130"><button class="border" id="pinOpen" type="button"></button><small id="pinRefInfo" role="status">输入编号并回车编辑。标注单独分析，上方按钮只运行登记工序。</small>';
  $('body').append(panel);refresh();
  function jump(){
   const raw=$('pinReferences').value.trim();
   const ids=raw?[...new Set(raw.split(/[、,，\s]+/).map(Number))]:[];
   if(ids.some(n=>!Number.isSafeInteger(n)||n<1||n>points.length)){
    $('pinRefInfo').textContent='编号无效，请检查现有标注。';return;
   }
   refs=ids.map(i=>points[i-1]);invalidate();open(refs[0]||points[0]);
  }
  $('pinReferences').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();jump()}};
  $('pinOpen').onclick=jump;
  input.addEventListener('keydown',e=>{
   if(e.key==='Enter'&&!e.isComposing&&/^\s*\d+(?:[、,，\s]+\d+)*\s*$/.test(input.value)){
    e.preventDefault();$('pinReferences').value=input.value.trim();jump();
   }
  });
 };
 // RMB is reserved for marking. The old canvas handler also accepted right clicks as placement.
 const setup=()=>{
  const prior=canvas.onpointerup;
  if(prior)canvas.onpointerup=function(e){if(e.button===0)return prior.call(this,e)};
 };
 if(ready)setup();else document.addEventListener('workbench-ready',setup,{once:true});
 let press;
 document.addEventListener('pointerdown',e=>{press=e.button===2?{x:e.clientX,y:e.clientY,time:performance.now()}:null},true);
 document.addEventListener('contextmenu',e=>{
  if(!ready||e.shiftKey)return;
  const t=e.target;
  const marker=t.closest('.gmt-pin');
  if(marker){
   e.preventDefault();e.stopPropagation();
   const p=points.find(pt=>pt.button===marker);
   if(p)remove(p);return;
  }
  if(t.closest('#pinList,.pinPrompt,#pinQuick,#pinDialog'))return;
  const el=t.closest(control);
  if(t!==canvas&&(!el||el.matches('input[type=password]')))return;
  e.preventDefault();e.stopPropagation();
  if(press&&performance.now()-press.time<3000&&Math.hypot(press.x-e.clientX,press.y-e.clientY)>5)return;
  if(el){
   const old=points.find(p=>p.el===el);
   if(old){remove(old);return}
  }
  if(points.length>=99){notify('当前最多可标注 99 处。请先复制反馈或取消部分标注。');return}
  add(t===canvas?canvasPoint(e.clientX,e.clientY):controlPoint(el,e.clientX,e.clientY));
 },true);
 function digit(e){
  if(!points.length||e.repeat||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.isComposing||inputEl(e.target)||!/^\d$/.test(e.key))return;
  e.preventDefault();
  numeric+=e.key;clearTimeout(timer);
  const show=()=>{
   const p=points[Number(numeric)-1];numeric='';
   if(p){if(refs.length){refs=[];invalidate()}open(p)}
  };
  if(Number(numeric)>0&&Number(numeric)*10<=points.length)timer=setTimeout(show,430);
  else show();
 }
 window.addEventListener('keydown',digit,true);
 // Observe the tool window and its editors only. No global shortcuts on external pages.
 const partNames=Object.assign(Object.create(null),{ashlar:'石台基','door-jambs':'门框','east-infill':'东侧填充墙',frieze:'彩枋',gable:'山墙',inset:'嵌板','paint-edges':'彩绘边饰','paint-lines':'彩绘线饰','plaque-azure':'匾额底色','plaque-frame':'匾框','plaque-gilt':'匾额金饰','plaque-glyphs':'匾额文字','portal-panel':'门板',posts:'柱',rafters:'椽',ridge:'屋脊',rolls:'屋顶瓦垄',sill:'门槛',tiles:'屋瓦','under-roof':'屋面底部',verge:'屋面边缘','vermilion-jamb-panels':'朱漆门框','west-infill':'西侧填充墙'});
 const observed=new WeakSet();
 function inTool(p){
  const el=p.el,d=el.ownerDocument;
  if(!el.isConnected||!el.getClientRects().length||!d.defaultView)return;
  const r=el.getBoundingClientRect();
  let x=r.left+r.width*p.u,y=r.top+r.height*p.v;
  if(!el.contains(d.elementFromPoint(x,y)))return;
  if(p.kind==='control'&&ctrlName(el)!==p.label)return;
  if(p.hit&&d.defaultView.gmtProbe?.(x,y)?.key!==p.hit)return;
  let doc=d;
  while(doc!==document){
   const f=doc.defaultView?.frameElement;if(!f?.isConnected||f.contentDocument!==doc)return;
   const b=f.getBoundingClientRect();
   x+=b.left+f.clientLeft;y+=b.top+f.clientTop;
   doc=f.ownerDocument;if(doc.elementFromPoint(x,y)!==f)return;
  }
  return [x,y];
 }
 function connect(frame){
  const d=frame.contentDocument;
  if(!d||observed.has(d)||!d.defaultView||d.location.origin!==location.origin)return;
  observed.add(d);
  let start;
  d.addEventListener('pointerdown',e=>{start=e.button===2?[e.clientX,e.clientY]:null},true);
  d.addEventListener('contextmenu',e=>{
   if(e.shiftKey||!ready||!$('studioDialog')?.open)return;
   const el=e.target.closest(control+', canvas');
   if(!el||el.matches('input[type=password]'))return;
   e.preventDefault();e.stopPropagation();
   if(start&&Math.hypot(e.clientX-start[0],e.clientY-start[1])>5)return;
   const isCanvas=el.tagName==='CANVAS';
   const old=!isCanvas&&points.find(p=>p.el===el);
   if(old){remove(old);return}
   if(points.length>=99)return;
   const x=e.clientX,y=e.clientY;
   const item=controlPoint(el,x,y);
   item.dialog=$('studioDialog');item.frame=true;item.signature='';
   if(isCanvas){
    const hit=d.defaultView.gmtProbe?.(x,y),r=el.getBoundingClientRect();
    Object.assign(item,{kind:hit?'part':'viewport',label:clean((hit&&partNames[hit.role?.split(' · ')[0]])||hit?.label||'专业工具预览'),hit:hit?.key,
     role:clean(hit?.role||'画面位置 · 未命中模型表面'),access:'仅定位，沿用当前编辑器的权限',
     u:(x-r.left)/r.width,v:(y-r.top)/r.height});
   }
   add(item);
  },true);
  d.addEventListener('keydown',digit,true);
  d.addEventListener('keydown',escape,true);
  d.addEventListener('pointerdown',outside,true);
  for(const event of ['scroll','pointerup','wheel','change','click','input'])d.addEventListener(event,schedule,true);
  new MutationObserver(schedule).observe(d.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','class']});
  d.addEventListener('load',e=>{if(e.target.tagName==='IFRAME')connect(e.target)},true);
  for(const f of d.querySelectorAll('iframe'))connect(f);
 }
 document.addEventListener('load',e=>{
  if(e.target.tagName==='IFRAME'&&e.target.closest('#studioDialog'))connect(e.target);
 },true);

 orbit.addEventListener('change',schedule);
 window.addEventListener('resize',schedule);
 document.addEventListener('scroll',schedule,true);
 new ResizeObserver(schedule).observe(canvas);
 new MutationObserver(records=>{
  if(points.length&&records.some(r=>!r.target.closest?.('.gmt-pin,#pinDialog,#pinQuick')&&(r.type!=='attributes'||r.target!==canvas)))schedule();
 }).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','open','class']});
})();
