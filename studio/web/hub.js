import {project} from './src/project.js';
import {readRecipe,defaults,tools} from './global-style/contract.mjs';
import {channels,validateStyle} from './src/style-channels.js';
import {archControls} from './src/architecture-profiles.js';

const $=id=>document.getElementById(id);
const stages=['geometry','shader','post'],titles=['几何','着色','后处理'];
const icons=['M12 2 2 7v10l10 5 10-5V7zM2 7l10 5 10-5M12 12v10M7 4.5l10 5','M12 2a10 10 0 1 0 0 20c2 0 2-2 1-3.5s.5-3.5 2-3.5h3a4 4 0 0 0 4-4c0-5-5-9-10-9zM7 10h.2M11 7h.2M16 8h.2M6 14h.2','M3 6h4m4 0h10M3 12h10m4 0h4M3 18h5m4 0h9M7 4h4v4H7zM13 10h4v4h-4zM8 16h4v4H8z'];
const presets={
 global:[
  [['保持原尺寸','水平 ×1.00　高度 ×1.00',{width:1,height:1}],['抬高轮廓','水平 ×1.00　高度 ×1.10',{width:1,height:1.1}],['收紧平面','水平 ×0.95　高度 ×1.00',{width:.95,height:1}]],
  [['保留原色','明度 1.00　饱和度 1.00',defaults('shader')],['低饱和哑光','饱和度 0.80　粗糙度 +0.15',{saturation:.8,roughness:.15,brightness:1}],['提亮材质','明度 1.10　饱和度 0.95',{brightness:1.1,saturation:.95,roughness:0}]],
  [['正午晴天','12:00　曝光 0.00 EV',{hour:12,weather:'clear',exposure:0,contrast:1}],['傍晚暖光','18:00　曝光 +0.25 EV',{hour:18,weather:'clear',exposure:.25,contrast:1.05}],['清晨薄雾','07:00　雾强度 0.30',{hour:7,weather:'fog',intensity:.3,exposure:.1}]]
 ],
 building:[
  [['原始比例','高度 ×1.00　收放 0',{rise:1,shoulder:0}],['提高楼体','高度 ×1.08',{rise:1.08}],['上部内收','楼栋收放 −0.15',{shoulder:-.15}]],
  [['中性受光','明暗对比 1.00　亮部冷暖 0',{objectContrast:1,localLightWarmth:0}],['暖色受光','受光冷暖 +12%',{localLightWarmth:12}],['柔化明暗','明暗对比 0.85',{objectContrast:.85}]],
  channels.map(v=>[v.label,v.hint,{style:v.id}])
 ]
};
const hasSite=project.maps?.includes('ring2');
const key='gamemaptool.user-packs.v1';
let scope='building',target,frame,pick,save;
$('head').hidden=window.parent!==window;
const isObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
function check(ok,msg='参数包格式不完整。'){if(!ok)throw Error(msg);}
function note(text,error=false){
 const out=$($('bench').hidden?'feedback':'status');
 out.textContent=text;out.dataset.error=String(error);
}
const alertError=e=>note(e.message||'无法读取参数。',true);
const safe=fn=>async(...args)=>{try{await fn(...args);}catch(e){alertError(e);}};
function walk(obj,depth=0){
 check(depth<32,'参数嵌套过深。');
 if(typeof obj==='number')check(Number.isFinite(obj));
 if(obj&&typeof obj==='object')for(const [k,v] of Object.entries(obj)){
  check(!['__proto__','constructor','prototype'].includes(k),'含不可用的字段。');walk(v,depth+1);
 }
}
const token=/^(?:[a-f0-9]{64}\/)?[a-f0-9]{64}$/;

const stageName=s=>titles[stages.indexOf(s)];
function validatePack(data,kind,step){
 check(stages.includes(step)&&['global','building'].includes(kind)&&isObject(data));
 check(new Blob([JSON.stringify(data)]).size<=2097152,'参数包超过 2 MiB。');
 walk(data);
 if(data.schema==='gmt.parameters/1'){
  const values=data.values;
  check(isObject(values)&&Object.keys(values).length>0&&data.stage===step&&['scene','component'].includes(data.engine)&&engine(data)===kind,'通用包工序或参数不匹配。');
  if(kind==='building'&&step==='post'){
   if(data.environment){
    check(data.environment===true&&Object.keys(values).every(k=>['weather','base','modes','look'].includes(k)));
    validatePack({schema:'env-art.stage/1',stage:step,sceneKey:'preview',changes:values},kind,step);
   }else validateStyle(values);
   return data;
  }
  for(const [k,v] of Object.entries(values)){
   const c=kind==='global'?tools[step].controls.find(d=>d.key===k):archControls.find(d=>d.key===k&&(d.group==='form')===(step==='geometry'));
   check(c&&(c.options?Object.hasOwn(c.options,v):Number.isFinite(v)&&v>=c.min&&v<=c.max),'参数超出范围或工序不符。');
  }
  return data;
 }
 if(kind==='global'){
  check(data.schema==='map-style/1'&&typeof data.source==='string'&&token.test(data.source),'请选择带源文件指纹的 map-style/1。');
  for(const stage of stages)check(isObject(data[stage]),'缺少必要参数。');
  if(step==='shader')check(Object.keys(data.shader).length,'该参数包没有已调节的材质槽。');
  for(const stage of stages){
   const configs=stage==='shader'?Object.values(data.shader):[data[stage]];
   for(const cfg of configs)check(isObject(cfg)&&Object.keys(cfg).every(k=>tools[stage].controls.some(c=>c.key===k)),'存在无法识别的参数。');
  }
  readRecipe(data,data.source,Object.keys(data.shader));
  return data;
 }
 if(step==='post'&&data.format==='env-art.post'){
  check(data.version===1&&isObject(data.values));validateStyle(data.values);return data;
 }
 check(data.schema==='env-art.stage/1'&&data.stage===step,'请选择该工序导出的 env-art.stage/1 文件。');
 check(typeof data.sceneKey==='string'&&data.sceneKey.length>0&&data.sceneKey.length<500,'缺少模型来源。');
 const p=data.changes;
 check(isObject(p));
 if(step==='post'){
  check(isObject(p.look)&&isObject(p.base)&&isObject(p.modes)&&['clear','fog','rain','snow'].includes(p.weather));
  validateStyle(p.look);
 }else{
  check(isObject(p.entities));
  if(step==='shader')check(isObject(p.lighting?.base)&&isObject(p.lighting.modes)&&typeof p.style==='string');
  for(const e of Object.values(p.entities)){
   check(isObject(e));const values=step==='shader'?e.values:e;
   check(isObject(values));
   if(step==='shader')check(isObject(e.palette)&&typeof e.style==='string');
   for(const [k,value] of Object.entries(values)){
    const def=archControls.find(d=>d.key===k&&(d.group==='form')===(step==='geometry'));
    check(def&&Number.isFinite(value)&&value>=def.min&&value<=def.max,'建筑参数超出范围或工序不符。');
   }
  }
 }
 return data;
}
function storage(){
 const arr=JSON.parse(localStorage.getItem(key)||'[]');
 check(Array.isArray(arr),'本机参数目录无法读取，请先备份。');return arr;
}
function row(tag,cls,text){
 const el=document.createElement(tag);if(cls)el.className=cls;if(text)el.textContent=text;return el;
}
function action(text,fn,cls=''){
 const b=row('button',cls,text);b.onclick=safe(fn);return b;
}
let memory=[];
try{memory=storage();}catch(e){alertError(e);}
window.addEventListener('storage',e=>{if(e.key===key)try{memory=storage();render();}catch(err){alertError(err);}});
const aliasKey='gamemaptool.pack-aliases.v1';
const alias=()=>{try{return JSON.parse(localStorage.getItem(aliasKey)||'{}')||{}}catch{return {}}};
const guide=['调节高度、平面比例或选中构件的形体。','改变材质槽的明度、饱和度与受光。','调整时刻、天气、画风和镜头效果。'];
function render(){
 const term=$('find').value.trim().toLowerCase(),filter=$('filter').value,aliases=alias();
 $('columns').replaceChildren();let count=0;
 stages.forEach((stage,i)=>{
  const box=row('article'),heading=row('h2');
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');path.setAttribute('d',icons[i]);svg.append(path);
  heading.append(svg,titles[i]);const list=row('div','items');
  const items=memory.filter(o=>isObject(o)&&o.stage===stage&&isObject(o.data)&&typeof o.name==='string')
   .map(o=>({...o,custom:true,info:'我的参数包 · '+(o.data.sceneKey||o.data.source?'需原文件':'通用')}));
  for(const kind of ['global','building']){
   for(const [title,info,parameters] of presets[kind][i]){
    const id=kind+'/'+stage+'/'+title;
    const name=typeof aliases[id]==='string'?aliases[id]:title;
    items.push({id,name,info,parameters,scope:kind,stage,custom:false});
   }
  }
  for(const it of items){
   if(filter!=='all'&&(filter==='custom')!==it.custom)continue;
   if(term&&![it.name,it.info,titles[i],JSON.stringify(it.custom?it.data:it.parameters)].join(' ').toLowerCase().includes(term))continue;
   count++;
   const entry=row('div','item'),btn=action('',()=>openTool(stage,it),'pack');
   btn.title=it.name+' · '+it.info;btn.append(row('strong','',it.name),row('small','',it.info));
   const options=action('···',()=>manage(it),'open manage');
   options.title='复制、改名或导出';options.setAttribute('aria-label','管理 '+it.name);
   entry.append(btn,action('调试',()=>openTool(stage,it),'open'),options);
   list.append(entry);
  }
  const n=list.children.length;
  heading.append(row('small','total',n+' 个'));
  if(!n)list.append(row('div','empty','未找到匹配的参数包。'));
  const buttons=row('div','buttons');
  const fresh=action('调试新包',()=>openTool(stage,null),'blue');
  const up=action('上传参数包',()=>{target=stage;$('uploadFile').click();});
  buttons.append(fresh,up);box.append(heading,row('p','',guide[i]),list,buttons);$('columns').append(box);
 });
 $('count').textContent='共 '+count+' 个';
}
$('find').oninput=render;$('filter').onchange=render;
function commit(next){
 try{localStorage.setItem(key,JSON.stringify(next));}catch{throw Error('本机存储空间不足，请直接导出 JSON。');}
 memory=next;$('find').value='';$('filter').value='all';render();
}
function add(data,kind,stage,name){
 validatePack(data,kind,stage);
 commit([{id:crypto.randomUUID(),stage,scope:kind,name,data},...storage()]);
}
$('uploadFile').onchange=safe(async e=>{
 const f=e.target.files[0],stage=target;e.target.value='';if(!f)return;
 check(/\.json$/i.test(f.name)&&f.size<=2097152,'请选择不超过 2 MiB 的 JSON。');
 let data;try{data=JSON.parse((await f.text()).replace(/^\uFEFF/,''));}catch{throw Error('无法解析 JSON。');}
 add(data,engine(data),stage,f.name.slice(0,-5).slice(0,48)||'本机参数包');
 note('已加入'+stageName(stage)+'，试用时会核对来源和可编辑范围。');
});
function download(data,name){
 const a=document.createElement('a');a.download=name.replace(/[\\/:*?"<>|]/g,'_')+'.json';
 a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
const portable=(scope,stage,values)=>({schema:'gmt.parameters/1',engine:scope==='global'?'scene':'component',stage,values});
function engine(data){return data?.schema==='map-style/1'||data?.schema==='gmt.parameters/1'&&data.engine==='scene'?'global':'building'}
function packet(it){return validatePack(it.custom?it.data:portable(it.scope,it.stage,it.parameters),it.scope,it.stage)}
function namePrompt(defaultName,action){
 save=action;$('name').value=defaultName.slice(0,48);$('name').setCustomValidity('');
 $('saveDialog').showModal();$('name').select();
}
function manage(it){
 $('manageTitle').textContent=it.name;$('manageHint').textContent=it.info;
 $('manage').showModal();
 const close=()=>$('manage').close();
 $('remove').hidden=!it.custom;
 $('dismiss').onclick=close;
 $('remove').onclick=safe(()=>{
  close();if(!confirm('仅从本机参数包列表移除「'+it.name+'」？'))return;
  commit(storage().filter(x=>x?.id!==it.id));note('已移除，当前预览不变。');
 });
 $('rename').onclick=safe(()=>{
  close();namePrompt(it.name,name=>{
   if(it.custom)commit(storage().map(x=>x?.id===it.id?{...x,name}:x));
   else{localStorage.setItem(aliasKey,JSON.stringify({...alias(),[it.id]:name}));render()}
   if(pick?.id===it.id){pick.name=name;updateTitle()}
   note('已改名为「'+name+'」。');
  });
 });
 $('duplicate').onclick=safe(()=>{
  close();const data=packet(it);
  namePrompt(it.name.slice(0,45)+' 副本',name=>{add(data,it.scope,it.stage,name);note('已复制「'+name+'」。')});
 });
 $('download').onclick=safe(()=>{close();download(packet(it),it.name)});
}
$('cancel').onclick=()=>$('saveDialog').close();
$('name').oninput=()=>$('name').setCustomValidity('');
$('saveForm').onsubmit=safe(e=>{
 e.preventDefault();const name=$('name').value.trim();
 if(!name){$('name').setCustomValidity('请输入名称。');$('name').reportValidity();return;}
 $('saveDialog').close();save(name);
});
let currentStage='post',currentSource='',version=0,userFile=null,sourceReady=false;
const chooser=$('processingScene');
const params=new URL(location.href).searchParams;
const host=(()=>{try{if(parent!==window&&parent.location.origin===location.origin)return parent}catch{}return null})();
function sceneList(){
 const list=host?.gmtSceneOptions?.();
 const flow=Array.isArray(list)?list.filter(v=>v&&v.id!=null&&v.label):[];
 const available=flow.map(({id,label})=>({key:String(id),label,id,host:true}));
 if(!flow.length&&hasSite){
  available.push({key:'ring2',label:'全地图 · '+(project.siteLabel||'当前地块')},
   {key:'ring2-building',label:'建筑 · '+(project.subjectLabel||'当前建筑')});
 }
 if(userFile)available.push({key:'@upload',label:'本机 · '+userFile.name});
 if(!available.length)available.push({key:'@empty',label:'请选择 GLB'});
 return available;
}
let sources=[];
function refresh(){
 const next=sceneList();
 const changed=JSON.stringify(next)!==JSON.stringify(sources);sources=next;
 if(changed){
  const prior=chooser.value||params.get('map')||sources[0].key;
  chooser.replaceChildren(...sources.map(v=>new Option(v.label,v.key)));
  chooser.value=sources.some(s=>s.key===prior)?prior:sources[0].key;
 }
 return changed;
}
function selectTab(visible){
 $('packages').setAttribute('aria-pressed',String(!visible));$('preview').setAttribute('aria-pressed',String(visible));
 document.body.dataset.preview=String(visible);
 $('local').hidden=visible;$('library').hidden=visible;$('bench').hidden=!visible;$('editorBar').hidden=!visible;
}
function updateTitle(){
 $('title').textContent=stageName(currentStage)+' / '+(pick?.name||'新参数包');
 $('apply').hidden=!pick;
}
function setReady(ready){
 sourceReady=ready;
 $('usePlan').hidden=!ticket||currentSource==='@upload';
 $('usePlan').disabled=!ready;
 if(ticket){
  $('usePlan').title=ticket.name+' · '+(currentStage==='post'?'应用到方案画面':ticket.id!=='active'?'请先在加工场景选择当前制作的建筑':'仅当前可编辑主墙')+'，可撤销';
  $('usePlan').textContent=currentStage==='post'?'应用到当前方案':'应用到方案主墙';
 }
 $('apply').disabled=$('keep').disabled=$('export').disabled=!ready;
}
async function modelFile(src){
 if(src.host){
  const file=await host.gmtSceneFile(src.id);
  check(file&&typeof file.arrayBuffer==='function'&&file.size>0&&file.size<=96*1024*1024,'当前对象没有可调试的模型。');
  return file;
 }
 if(src.key==='@upload')return userFile;
 if(src.key==='@empty')return null;
 const single=src.key==='ring2-building';
 const response=await fetch('./local-test-maps/ring2/'+(single?'building':'map')+'.glb',{cache:'no-store'});
 check(response.ok,'场景载入失败，请检查项目文件。');
 const bytes=await response.arrayBuffer();
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 check(digest===(single?project.buildingSHA:project.ringSHA),'场景版本已变，请核对文件。');
 return new File([bytes],src.label+'.glb',{type:'model/gltf-binary'});
}
async function launch(){
 const src=sources.find(o=>o.key===chooser.value);
 check(src,'请选择要测试的对象。');
 const seq=++version,stage=currentStage,isSimple=scope==='global';
 frame=null;currentSource=src.key;ticket=null;tried=null;initial=null;
 $('mount').replaceChildren();
 setReady(false);note('正在载入预览…');
 let file;
 try{
  file=await modelFile(src);
  if(seq!==version)return;
  if(src.host&&file&&host.gmtOpenTicket){
   const t=await host.gmtOpenTicket(src.id,file);if(seq!==version)return;ticket=t;
  }
 }catch(e){if(seq===version)note(e.message,true);return}
 if(seq!==version)return;
 if(file&&!isSimple&&!/\.glb$/i.test(file.name)){
  note('本项需要 GLB，请选择地图、建筑或本机 GLB。',true);return;
 }
 if(!file){
  const panel=row('div','emptySource');
  panel.append(row('strong','','还没有可预览的地图或建筑'),row('p','','在工作台选择地图或建筑，或在此载入本机文件。'),action('选择 GLB',()=>$('sourceFile').click(),'blue'));
  if(!isSimple){$('mount').append(panel);note('');return}
 }
 const child=row('iframe');frame=child;
 child.title=stageName(stage)+'编辑器';
 const url=isSimple?'global-style/'+stage+'.html?embedded=1':'index.html?tool='+stage+'&embedded=1&open=1';
 child.onload=safe(async()=>{
  const d=child.contentDocument,w=child.contentWindow;
  if(frame!==child||!d)return;
  const current=()=>frame===child&&d===child.contentDocument;
  if(d.location.pathname.endsWith('/hub.html')){selectTab(false);return}
  for(const a of d.querySelectorAll('a[href*="hub.html"]'))a.hidden=true;
  const started=performance.now();
  const ready=()=>{
   if(!current())return;
   let data;
   try{data=isSimple?w.mapStylePack?.read():d.querySelector('#load[hidden]')&&w.styleLab?.stage();}catch{}
   if(!data){
    const issue=d.querySelector('#loadIssue:not([hidden]) #loadReason');
    if(issue?.textContent){note(issue.textContent,true);return}
    if(performance.now()-started<28000)setTimeout(ready,100);
    else if(file)note('未能载入，检查模型和浏览器中的文件权限。',true);
    return;
   }
   if(stages.includes(data.stage)&&data.stage!==currentStage){currentStage=data.stage;pick=null;updateTitle()}
   if(isSimple&&data.stage==='shader')wallChoice(w);
   initial=structuredClone(data);setReady(true);
   note(pick?'已载入。点“试用”查看变化。':'调节后可以存为新包。');
  };
  const field=d.getElementById(isSimple?'file':'modelFile');
  if(file&&field&&!isSimple){
   while(current()&&!w.styleLab&&performance.now()-started<18000)await new Promise(resolve=>setTimeout(resolve,50));
   if(!current())return;
   if(!w.styleLab){note('预览模块未启动，请检查浏览器的 WebGL 支持。',true);return}
  }
  if(file&&field&&!d.location.search.includes('handoffFile')){
   const transfer=new w.DataTransfer();
   transfer.items.add(new w.File([file],file.name||'当前对象.glb',{type:file.type||'model/gltf-binary'}));
   field.files=transfer.files;
   field.dispatchEvent(new w.Event('change'));
  }
  if(!file)note('请选择 GLB 或交付文件。');
  if(isSimple){
   let initialLoad=Boolean(file);
   d.addEventListener('gmt-source',event=>{
    if(!current())return;
    if(initialLoad&&event.detail?.name===file.name){initialLoad=false;return}
    initialLoad=false;
    if(event.detail){
     ticket=null;userFile=event.detail;refresh();currentSource=chooser.value='@upload';
    }
    setReady(true);note('已读入所选文件。');
   });
  }
  if(file){setReady(false);ready();}
 });
 child.src=url;$('mount').replaceChildren(child);
}
async function openTool(stage,entry){
 const kind=entry?.scope||(stage==='post'?'building':'global');
 const changed=refresh();
 const reuse=!changed&&frame&&sourceReady&&scope===kind&&currentStage===stage&&chooser.value===currentSource;
 scope=kind;pick=entry;tried=null;currentStage=stage;
 selectTab(true);updateTitle();
 if(!reuse)await launch();else note(entry?'点“试用”查看变化。':'调节后可以存为新包。');
}
$('packages').onclick=()=>{selectTab(false);note('')};
$('preview').onclick=safe(async()=>{
 const changed=refresh();selectTab(true);
 if(changed&&frame)await launch();else if(!frame)await openTool(currentStage,pick);
});
chooser.onchange=safe(launch);
$('importModel').onclick=()=>$('sourceFile').click();
$('sourceFile').onchange=safe(async e=>{
 const f=e.target.files[0];e.target.value='';
 if(!f)return;
 check(/\.glb$/i.test(f.name)&&f.size<=96*1024*1024,'请选择不超过 96 MiB 的 GLB。');
 userFile=f;refresh();chooser.value='@upload';await launch();
});
window.gmtRefreshScenes=safe(async()=>{
 const changed=refresh();
 if(changed||sources.some(o=>o.host&&o.key===chooser.value)){
  if(!$('bench').hidden)await launch();else {version++;frame=null;$('mount').replaceChildren()}
 }
});
function state(){
 const win=frame?.contentWindow;
 check(win,'请先打开编辑器。');
 if(scope==='global'){
  check(win.mapStylePack,'请等待编辑器载入。');
  const current=win.mapStylePack.read();
  return {...current,win,data:current.recipe};
 }
 const data=win.styleLab?.stage();
 check(data&&stages.includes(data.stage)&&data.sceneKey,'请先载入 GLB 并进入对应工序。');
 return {data,stage:data.stage,win};
}
async function tryStage(item,st){
 const {win,data:base,stage}=st,d=win.document;
 check(!d.querySelector('#load:not([hidden])'),'请先等待模型完成载入。');
 if(!item.custom&&stage!=='post'){
  check(!win.styleLab.parts(),'该模型仅允许使用原面板中的受控参数。');
  const inputs=Object.keys(item.parameters).map(k=>d.querySelector('.param[data-key="'+k+'"] input[type="number"]'));
  check(inputs.every(n=>n&&!n.disabled),'当前对象没有开放此参数，请使用编辑器列出的可调项。');
  const read=win.styleLab.read();
  check(read.selection?.ids?.length,'请先选择可调对象。');
  if(read.selection.ids.length>1)check(read.selection.scope==='single','请选择单栋建筑，避免修改整组对象。');
  for(const [i,v] of Object.values(item.parameters).entries()){
   inputs[i].value=v;inputs[i].dispatchEvent(new win.Event('change'));
  }
  return;
 }
 const pack=item.custom?validatePack(item.data,scope,stage):{format:'env-art.post',version:1,values:validateStyle(item.parameters)};
 if(pack.sceneKey){
  check(pack.sceneKey===base.sceneKey,'来源不匹配，请载入创建该包时的模型。');
  const entities=pack.changes.entities||{};
  check(Object.keys(entities).every(k=>Object.hasOwn(base.changes.entities||{},k)),'参数包包含当前模型缺少的对象。');
 }
 const file=new win.File([JSON.stringify(pack)],'当前参数包.json',{type:'application/json'});
 const target=d.getElementById('presetFile'),transfer=new win.DataTransfer();
 transfer.items.add(file);target.files=transfer.files;
 const notice=d.getElementById('notice');notice.textContent='';
 await target.onchange({target});
 check(notice.textContent.includes('已读入'),notice.textContent||'编辑器未能确认导入。');
}
async function applyPicked(){
 $('apply').disabled=true;
 try{
  const s=state(),raw=pick?.custom?packet(pick):null;
  const item=raw?.schema==='gmt.parameters/1'&&raw.environment===true&&s.stage==='post'&&scope==='building'
   ?{...pick,data:{schema:'env-art.stage/1',stage:'post',sceneKey:s.data.sceneKey,changes:raw.values}}
   :raw?.schema==='gmt.parameters/1'?{...pick,custom:false,parameters:raw.values}:pick;
  check(item&&s.stage===item.stage,'当前工序已切换，请返回参数包选择对应工序。');
  if(scope==='global'){
   let patch=item.custom?validatePack(item.data,scope,s.stage):structuredClone(s.data);
   check(patch.source===s.data.source,'来源不匹配，请载入创建该包时的文件。');
   if(!item.custom){
    if(s.stage==='shader'){
     check(s.slot,'请先选择可调的材质槽。');patch.shader={[s.slot]:item.parameters};
    }else patch[s.stage]={...patch[s.stage],...item.parameters};
   }
   s.win.mapStylePack.apply(s.stage,patch);
  }else await tryStage(item,s);
  check(frame?.contentWindow===s.win,'加工场景已更换');tried=pick;note('已试用「'+item.name+'」。可继续调节，或另存为新包。');
 }finally{$('apply').disabled=!sourceReady;}
}
$('apply').onclick=safe(applyPicked);
// This action updates the open draft only, never an authorization or source asset.
let ticket=null,tried=null,initial=null;
function wallChoice(win){
 const el=win.document.querySelector('#slot');
 const match=el&&ticket&&currentSource==='active'&&[...el.options].filter(o=>o.text.endsWith(' · '+ticket.wall));
 if(match?.length===1&&el.value!==match[0].value){
  el.value=match[0].value;el.dispatchEvent(new win.Event('change',{bubbles:true}));
 }
}
function componentDelta(current){
 if(current.stage==='post'||scope==='global')return {};
 const now=current.data.changes,delta={};
 check(!now.semanticGeometry?.length&&!now.semanticMaterials?.length,'语义编辑必须先核对原始部件和工单权限。');
 const before=initial?.changes?.entities||{};
 for(const [id,v] of Object.entries(now.entities||{})){
  const a=before[id]||{};
  if(current.stage==='shader')check(v.style===a.style&&JSON.stringify(v.palette)===JSON.stringify(a.palette),'带调色板的整栋方案请另存为专用包。');
  for(const [k,n] of Object.entries(v.values||v))if((a.values||a)[k]!==n){
   check(delta[k]===undefined||delta[k]===n,'多个对象具有不同调整，不能合写到主墙。');delta[k]=n;
  }
 }
 if(tried===pick&&pick){
  const standard=packet(pick);
  if(standard.schema==='gmt.parameters/1')return {...standard.values,...delta};
 }
 check(Object.keys(delta).length,'尚无可写入的部件变更。');return delta;
}
$('usePlan').onclick=safe(async()=>{
 const el=$('usePlan');el.disabled=true;
 try{
  check(ticket&&sourceReady&&currentSource!=='@upload','当前预览没有关联项目，请从工作台选择加工场景。');
  if(currentStage!=='post'){
   check(currentSource==='active','请先在加工场景选择当前制作的建筑。白模与地图不开放部件写入。');
   if(currentStage==='geometry')check(ticket.geometry,'此建筑几何受保护。可试用，不能写入方案。');
  }
  if(pick&&tried!==pick)await applyPicked();
  const s=state(),sel=s.win.document.querySelector('#slot'),material=sel?.selectedOptions[0]?.text.split(' · ').at(-1);
  check(currentSource===chooser.value&&s.stage===currentStage,'预览已变化，请重新载入');
  await host.gmtUsePack({token:ticket.key,stage:s.stage,recipe:s.data,slot:s.slot,material,
   delta:componentDelta(s),name:pick?.name||'调试参数',useSky:pick?.custom&&packet(pick).environment===true});
  note('已应用到当前方案，保存后留存');
 }finally{el.disabled=!sourceReady}
});

function result(){
 const s=state();
 if(scope==='global'){
  if(s.stage!=='post')check(s.model,'图片仅能保存后处理参数。');
  const slots=Object.keys(s.data.shader);
  if(s.stage!=='shader'||slots.length===1&&slots[0]===s.slot){
   const values=s.stage==='shader'?s.data.shader[s.slot]:s.data[s.stage];
   return {data:validatePack(portable(scope,s.stage,values),scope,s.stage),scope,stage:s.stage};
  }
 }
 if(scope==='building'&&s.stage==='post'){
  const data={...portable(scope,'post',s.data.changes),environment:true};
  return {data:validatePack(data,scope,'post'),scope,stage:'post'};
 }
 return {data:validatePack(s.data,scope,s.stage),scope,stage:s.stage};
}
$('keep').onclick=safe(()=>{
 const current=result();
 namePrompt((pick?.name||stageName(current.stage)).slice(0,45)+' 副本',name=>{
  add(current.data,current.scope,current.stage,name);
  note('已保存「'+name+'」'+(current.data.sceneKey||current.data.source?'。含对象绑定，需原文件。':'。'));
 });
});
$('export').onclick=safe(()=>{
 const s=state();download(validatePack(s.data,scope,s.stage),pick?.name||stageName(s.stage));
 note('已导出原工序的完整配方。');
});
window.addEventListener('storage',e=>{if(e.key===aliasKey)render()});
render();refresh();
if(params.get('tab')==='preview')safe(openTool)(stages.includes(params.get('tool'))?params.get('tool'):'post',null);
