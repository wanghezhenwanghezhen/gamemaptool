
// Local annotations are review input only. Never grant permissions or change the production scene.
;(()=>{
 const points=[],ray=new T.Raycaster(),vec=new T.Vector3();
 const labels={save:'保存当前候选版本',saveHere:'保存当前候选版本',import:'选择地图文件',grid:'切换米制网格',home:'复位当前机位',compare:'同机位对照原始外观',undo:'撤销本机调整',redo:'重做本机调整',capture:'导出当前画面',progress:'查看项目与工单',history:'查看版本、下载回执',reset:'还原当前工作区调整',isolate:'只看当前构件或恢复整栋',prompt:'选择已登记的工序',style:'切换后期画风',studioTools:'打开专业工具窗口'};
 const clean=(value,max=100)=>String(value??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
 const control='button, a[href], [role="button"], input:not([type="hidden"]), select, [role="tab"], textarea';
 const ctrlName=el=>clean(el.getAttribute('aria-label')||el.title||el.labels?.[0]?.innerText||el.innerText||el.id||el.tagName);
 const inputEl=t=>t?.closest('input,select,textarea,[contenteditable]:not([contenteditable="false"]),[role="textbox"]');
 const bar=document.createElement('button');
 bar.id='pinList';bar.type='button';bar.title='右键在控件或画布标注，按数字编辑';
 bar.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.8"/></svg><span>标注</span><b id="pinCount" hidden></b>';
 $('capture').before(bar);
 const dlg=document.createElement('dialog');
 dlg.id='pinDialog';dlg.setAttribute('aria-labelledby','pinTitle');
 dlg.innerHTML='<div class="sideTitle"><b id="pinTitle">标注</b><button id="pinClose" class="icon" aria-label="关闭标注">'+icon('close')+'</button></div>'+
 '<div class="pinContent"><p class="pinHelp">右键标注控件或预览，右键编号取消。按数字或点编号编辑。本页临时保留，刷新前请复制。</p>'+
 '<div id="pinTabs" role="group" aria-label="选择标注"></div><div id="pinForm" hidden>'+
 '<div class="box"><strong id="pinLabel"></strong><div id="pinRole"></div><div id="pinAccess"></div><small id="pinContext"></small></div>'+
 '<label for="pinNote" id="pinCaption">补充说明（必填）</label><textarea id="pinNote" placeholder="希望调整什么？需要保持哪些细节？" maxlength="600" required></textarea>'+
 '<div class="pinRow"><button id="pinRemove">取消这处标注</button><button id="pinSave" class="primary">保存说明</button></div>'+
 '<hr><label for="pinInstruction">整体要求（可选）</label><textarea id="pinInstruction" placeholder="例如，让 1、2 的材质保持一致" maxlength="900"></textarea>'+
 '<p id="pinScope"></p><div class="pinRow"><button id="pinCopy" class="border">复制标注请求</button><button id="pinAnalyze" class="primary">AI 分析</button></div>'+
 '<small id="pinProvider"></small><div id="pinAnswer" role="status" aria-live="polite"></div><textarea id="pinFallback" readonly hidden aria-label="待复制的标注请求"></textarea></div></div>';
 document.body.append(dlg);
 let active=null,drawPending=false,numeric='',timer,analysisTicket=0;
 const help=$('pinAnswer');
 function invalidate(){
  analysisTicket++;$('pinAnalyze').disabled=false;help.textContent='';$('pinFallback').hidden=true;
 }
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
   return {...at,kind:'part',label:clean(book.name)+' · '+(zones[slot.region]||'构件'),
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
  const action=labels[el.id]||(el.dataset.zone?'切换工作区':el.dataset.part?'选择构件分组':el.dataset.tab?'切换参数页':el.dataset.view?'切换预览显示':el.dataset.value?'调整参数 '+el.dataset.value:el.dataset.color?'试用色卡 '+el.dataset.color:el.matches('select')?'选择选项':el.matches('input,textarea')?'输入参数':el.matches('a')?'打开链接':'界面操作');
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
   if(dlg.open)return;
   // Do not allow the previous bubbles to hide their own anchors when hit-testing.
   for(const p of points)p.button.style.pointerEvents='none';
   const boxes=points.map(p=>p.dialog&&!p.dialog.open?null:anchor(p));
   points.forEach((p,i)=>{
    const b=p.button,pos=boxes[i];b.style.pointerEvents='';
    if(!pos){b.hidden=true;return}
    b.hidden=false;b.style.left=Math.min(innerWidth-14,Math.max(14,pos[0]))+'px';b.style.top=Math.min(innerHeight-14,Math.max(14,pos[1]))+'px';
   });
  });
 }
 function refresh(){
  $('pinCount').textContent=points.length;$('pinCount').hidden=!points.length;
  bar.setAttribute('aria-label','标注 '+points.length+' 处');
  points.forEach((p,i)=>{
   p.button.dataset.pin=i+1;p.button.textContent=i+1;
   p.button.title=(i+1)+' · '+p.label+'，点击编辑，右键取消';
   p.button.setAttribute('aria-label',p.button.title);
  });
  if($('pinOpen'))$('pinOpen').textContent='标注 '+points.length+' 处';
  if($('pinReferences'))$('pinReferences').value='';
  schedule();
 }
 function remove(p){
  clearTimeout(timer);numeric='';
  const index=points.indexOf(p);if(index<0)return;
  points.splice(index,1);p.button.remove();invalidate();
  refs=[];needsReview=Boolean($('pinInstruction').value.trim());
  if(active===p)active=null;
  refresh();
  if(dlg.open)open(points[index]||points.at(-1));
 }
 function add(p){
  clearTimeout(timer);numeric='';
  const b=document.createElement('button');
  Object.assign(p,{button:b,zone:names[zone],note:''});b.className='gmt-pin';b.type='button';b.hidden=true;
  (p.dialog||document.body).append(b);points.push(p);
  b.onclick=()=>{refs=[];open(p)};refs=[];invalidate();refresh();
  if(!p.dialog)notify('标注 '+points.length+' · '+p.label+'　按数字补充说明');
 }
 let needsReview=false,refs=[];
 function open(p=points[0]){
  clearTimeout(timer);numeric='';
  active=p||null;
  if(!dlg.open){
   const owner=document.querySelector('dialog[open]')||document.body;
   if(dlg.parentNode!==owner)owner.append(dlg);
   dlg.showModal();
  }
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
  $('pinContext').textContent=p.kind==='control'?'已读取控件名称与用途':p.kind==='viewport'?'画面相对坐标 '+[p.u,p.v].map(x=>Math.round(x*100)+'%').join('，'):p.kind==='map'?'已记录地图位置。换图后请重新定位。':'已记录表面位置，转动到背面时标记会隐藏。';
  $('pinCaption').textContent='标注 '+(points.indexOf(p)+1)+' 的说明（必填）';
  $('pinNote').value=p.note;
  $('pinScope').textContent=refs.length?'本次只分析标注 '+refs.map(q=>points.indexOf(q)+1).join('、'):'本次分析全部 '+points.length+' 处标注';
  $('pinReview').hidden=!needsReview;
  $('pinProvider').textContent=typeof window.gameMapToolAnalyzePins==='function'?'本机根据控件信息、命中部件和说明判断调整类型，不上传、不执行修改。':'当前已定位控件和表面。此环境未接入 AI，可复制请求。';
  describePoint();$('pinNote').focus();
 }
 function describePoint(){
  if(!active)return;
  const hint=window.gmtPointTopic?.(active);
  $('pinRole').textContent=active.role+(hint?' · 本机识别为'+hint:'');
 }
 const review=document.createElement('button');
 review.id='pinReview';review.type='button';review.hidden=true;
 review.textContent='确认已核对新的标注编号';review.className='border wide';
 review.onclick=()=>{needsReview=false;review.hidden=true;help.textContent='';};
 $('pinInstruction').after(review);
 bar.onclick=()=>{refs=[];open(active||points[0])};
 $('pinClose').onclick=()=>dlg.close();
 dlg.addEventListener('close',()=>{if(!dlg.open&&dlg.parentNode!==document.body)document.body.append(dlg);if(refs.length){refs=[];invalidate()}schedule()});
 $('pinRemove').onclick=()=>{if(active)remove(active)};
 $('pinNote').oninput=()=>{if(active){active.note=$('pinNote').value;invalidate();describePoint()}};
 $('pinInstruction').oninput=invalidate;
 $('pinSave').onclick=()=>{
  if(!$('pinNote').value.trim()){help.textContent='请先写明希望修改的内容。';$('pinNote').focus();return}
  active.note=$('pinNote').value;dlg.close();
 };
 function request(){
  if(!points.length)return;
  const subset=refs.length?points.filter(p=>refs.includes(p)):points;
  const missing=subset.find(p=>!p.note.trim());
  if(missing){open(missing);help.textContent='请补充标注 '+(points.indexOf(missing)+1)+' 的说明。';return}
  if(needsReview){help.textContent='编号已变更，请核对整体要求中引用的数字。';return}
  return {points:subset.map(({kind,label,zone,role,access,note},i)=>({
   number:points.indexOf(subset[i])+1,kind,label,zone,role,access,note:note.trim()
  })),instruction:$('pinInstruction').value.trim()};
 }
 $('pinAnalyze').onclick=async()=>{
  const body=request();if(!body)return;
  if(typeof window.gameMapToolAnalyzePins!=='function'){
   help.textContent='未接入 AI。请复制标注请求后交给可用的 AI。';return;
  }
  const ticket=++analysisTicket;
  $('pinAnalyze').disabled=true;help.textContent='正在分析 '+body.points.length+' 处标注…';
  try{
   const result=await window.gameMapToolAnalyzePins(body);
   if(ticket!==analysisTicket)return;
   if(typeof result?.analysis!=='string'||!result.analysis.trim())throw Error('未取得有效分析，请重试。');
   help.textContent=clean(result.provider||'AI',72)+' · '+result.analysis.slice(0,12000);
  }catch(e){
   if(ticket===analysisTicket)help.textContent='分析未完成。'+clean(e?.message||'请检查服务状态。',130);
  }finally{if(ticket===analysisTicket)$('pinAnalyze').disabled=false}
 };
 $('pinCopy').onclick=async()=>{
  const body=request();if(!body)return;
  const text=['请逐点核对控件功能或建筑部件，结合人工说明给出修改建议。仅分析，不改动原件。',
   ...body.points.map(p=>[p.number+'. '+p.zone+' / '+p.label,p.role,p.access,'人工说明　'+p.note].join('\n')),
   body.instruction?'整体要求　'+body.instruction:''].filter(Boolean).join('\n\n');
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
  $('pinReferences').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();jump()}};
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
  if(dlg.open||t.closest('#pinList,.pinPrompt'))return;
  const el=t.closest(control);
  if(t!==canvas&&(!el||el.matches('input[type=password]')))return;
  e.preventDefault();e.stopPropagation();
  if(press&&performance.now()-press.time<3000&&Math.hypot(press.x-e.clientX,press.y-e.clientY)>5)return;
  if(points.length>=99){notify('当前最多可标注 99 处。请先复制反馈或取消部分标注。');return}
  if(el){
   const old=points.find(p=>p.el===el);
   if(old){remove(old);return}
  }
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
   if(e.shiftKey||!ready||dlg.open||!$('studioDialog').open)return;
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
    Object.assign(item,{kind:hit?'part':'viewport',label:clean((hit&&partNames[hit.role.split(' · ')[0]])||hit?.label||'专业工具预览'),hit:hit?.key,
     role:clean(hit?.role||'画面位置 · 未命中模型表面'),access:'仅定位，沿用当前编辑器的权限',
     u:(x-r.left)/r.width,v:(y-r.top)/r.height});
   }
   add(item);item.zone='专业工具';
  },true);
  d.addEventListener('keydown',digit,true);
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
  if(points.length&&records.some(r=>!r.target.closest?.('.gmt-pin,#pinDialog')&&(r.type!=='attributes'||r.target!==canvas)))schedule();
 }).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','open','class']});
})();
