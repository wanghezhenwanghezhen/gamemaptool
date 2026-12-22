import {project} from './src/project.js';
import {readRecipe,defaults,tools} from './global-style/contract.mjs';
import {channels,validateStyle} from './src/style-channels.js';
import {archControls} from './src/architecture-profiles.js';

const $=id=>document.getElementById(id);
const stages=['geometry','shader','post'],titles=['几何','着色','后处理'];
const icons=['M12 2 2 7v10l10 5 10-5V7zM2 7l10 5 10-5M12 12v10M7 4.5l10 5','M12 2a10 10 0 1 0 0 20c2 0 2-2 1-3.5s.5-3.5 2-3.5h3a4 4 0 0 0 4-4c0-5-5-9-10-9zM7 10h.2M11 7h.2M16 8h.2M6 14h.2','M3 6h4m4 0h10M3 12h10m4 0h4M3 18h5m4 0h9M7 4h4v4H7zM13 10h4v4h-4zM8 16h4v4H8z'];
const guidance={
 global:['调整 GLB 整体尺度，以底面为高度基准。','调节所选材质槽。共用该槽的表面会一起改变。','调节时刻、天气和曝光。景深需要三维模型。'],
 building:['仅对支持形体参数的对象调节高度和收放。普通网格可用项以分件为准。','按选中对象调整可用的受光和材质参数。锁定面沿用原限制。','比较建筑所在视图的整体画风和镜头效果，作用于整帧。']
};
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
let scope='global',target,frame,pick,save,originButton;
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
const scopeName=s=>s==='global'?'全局':'建筑';
const stageName=s=>titles[stages.indexOf(s)];
function validatePack(data,kind,step){
 check(stages.includes(step)&&['global','building'].includes(kind)&&isObject(data));
 check(new Blob([JSON.stringify(data)]).size<=2097152,'参数包超过 2 MiB。');
 walk(data);
 if(kind==='global'){
  check(data.schema==='map-style/1'&&typeof data.source==='string'&&token.test(data.source),'请选择带源文件指纹的 map-style/1。');
  for(const stage of stages)check(isObject(data[stage]),'缺少全局参数。');
  if(step==='shader')check(Object.keys(data.shader).length,'该参数包没有已调节的材质槽。');
  for(const stage of stages){
   const configs=stage==='shader'?Object.values(data.shader):[data[stage]];
   for(const cfg of configs)check(isObject(cfg)&&Object.keys(cfg).every(k=>tools[stage].controls.some(c=>c.key===k)),'存在无法识别的全局参数。');
  }
  readRecipe(data,data.source,Object.keys(data.shader));
  return data;
 }
 if(step==='post'&&data.format==='env-art.post'){
  check(data.version===1&&isObject(data.values));validateStyle(data.values);return data;
 }
 check(data.schema==='env-art.stage/1'&&data.stage===step,'请选择该建筑工序导出的 env-art.stage/1 文件。');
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
function render(){
 for(const mode of ['building','global'])$(mode).setAttribute('aria-pressed',String(scope===mode));
 const source=hasSite?'初始场景为二环局部。':'调试前先选择本地文件。';
 $('scopeHelp').textContent=source+(scope==='global'?' 全局参数绑定源文件。图片仅支持后处理。':' 建筑参数需匹配模型与工序。请在编辑器内选择对象。')+' 调试只更新本机草稿。';
 const term=$('find').value.trim().toLowerCase(),filter=$('filter').value;
 $('columns').replaceChildren();let count=0;
 stages.forEach((stage,i)=>{
  const box=row('article'),heading=row('h2');
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');path.setAttribute('d',icons[i]);svg.append(path);
  heading.append(svg,titles[i]);const list=row('div','items');
  const items=[...memory.filter(o=>isObject(o)&&o.scope===scope&&o.stage===stage&&isObject(o.data)&&typeof o.name==='string').map(o=>({...o,custom:true,info:'我的参数包 · '+(o.data.sceneKey||o.data.source||'画风')})),
   ...presets[scope][i].map(([name,info,parameters])=>({name,info,parameters,scope,stage,custom:false}))];
  for(const it of items){
   if(filter!=='all'&&(filter==='custom')!==it.custom)continue;
   if(term&&![it.name,it.info,titles[i],JSON.stringify(it.custom?it.data:it.parameters)].join(' ').toLowerCase().includes(term))continue;
   count++;
   const entry=row('div','item'),btn=action('',()=>openTool(stage,it,btn),'pack');
   btn.title=it.name+' · '+it.info;btn.append(row('strong','',it.name),row('small','',it.info));
   entry.append(btn);
   if(it.custom){
    const dl=action('导出',()=>download(validatePack(it.data,scope,stage),it.name),'open');
    const del=action('移除',()=>{
     if(!confirm('仅从本机参数包列表移除「'+it.name+'」？'))return;
     const next=storage().filter(o=>o.id!==it.id);localStorage.setItem(key,JSON.stringify(next));memory=next;render();note('已从列表移除，未改变调试草稿。');
    },'open');
    dl.setAttribute('aria-label','导出 '+it.name);del.setAttribute('aria-label','移除 '+it.name);entry.append(dl,del);
   }else entry.append(action('调试',()=>openTool(stage,it,btn),'open'));
   list.append(entry);
  }
  const n=list.children.length;
  heading.append(row('small','total',n>3?n+' 个 · 可滚动':n+' 个'));
  if(!n)list.append(row('div','empty','未找到匹配的参数包。'));
  const buttons=row('div','buttons');
  const fresh=action('调试新包',()=>openTool(stage,null,fresh),'blue');
  const up=action('上传参数包',()=>{target={scope,stage};$('uploadFile').click();});
  buttons.append(fresh,up);box.append(heading,row('p','',guidance[scope][i]),list,buttons);$('columns').append(box);
 });
 $('count').textContent='共 '+count+' 个';
}
for(const mode of ['building','global'])$(mode).onclick=()=>{scope=mode;note('');render();};
$('find').oninput=render;$('filter').onchange=render;
function add(data,kind,stage,name){
 validatePack(data,kind,stage);
 const next=[{id:crypto.randomUUID(),stage,scope:kind,name,data},...storage()];
 try{localStorage.setItem(key,JSON.stringify(next));}catch{throw Error('本机存储空间不足，请直接导出 JSON。');}
 memory=next;scope=kind;$('find').value='';$('filter').value='all';render();
}
$('uploadFile').onchange=safe(async e=>{
 const f=e.target.files[0],{scope:kind,stage}=target;e.target.value='';if(!f)return;
 check(/\.json$/i.test(f.name)&&f.size<=2097152,'请选择不超过 2 MiB 的 JSON。');
 let data;try{data=JSON.parse((await f.text()).replace(/^\uFEFF/,''));}catch{throw Error('无法解析 JSON。');}
 add(data,kind,stage,f.name.slice(0,-5).slice(0,48)||'本机参数包');
 note('已加入'+scopeName(kind)+stageName(stage)+'，试用时还要核对来源和可编辑范围。');
});
function download(data,name){
 const a=document.createElement('a');a.download=name.replace(/[\\/:*?"<>|]/g,'_')+'.json';
 a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
function openTool(stage,entry,trigger){
 pick=entry;originButton=trigger;
 $('library').hidden=true;$('bench').hidden=false;$('head').hidden=true;
 $('title').textContent=scopeName(scope)+' · '+stageName(stage)+' / '+(entry?.name||'新参数包');
 $('apply').hidden=!entry;
 const busy=!!entry&&!!hasSite;
 $('apply').disabled=busy;
 $('keep').disabled=$('export').disabled=busy;
 note(entry?'打开同源文件后点“试用”，会更新当前编辑器草稿。':'调整后可存为新包，不会提交工单。');
 if(busy)note('正在核对并载入二环模型…');
 const child=row('iframe');frame=child;
 child.title=scopeName(scope)+stageName(stage)+'编辑器';
 child.src=scope==='global'?'global-style/'+stage+'.html':'index.html?tool='+stage+(hasSite?'&map=ring2-building':'&open=1');
 child.onload=safe(async()=>{
  if(frame!==child||!child.contentDocument)return;
  const d=child.contentDocument;
  if(busy){
   const start=performance.now();
   const ready=()=>{
    if(frame!==child||child.contentDocument!==d)return;
    let ok=false;
    try{
     ok=scope==='global'?!!child.contentWindow.mapStylePack?.read()?.recipe:
      !!child.contentWindow.styleLab?.stage()&&!!d.querySelector('#load[hidden]');
    }catch{}
    if(!ok&&performance.now()-start<26000){setTimeout(ready,100);return}
    $('apply').disabled=$('keep').disabled=$('export').disabled=false;
    note(ok?'模型已载入。试用只更新编辑器草稿。':'请检查来源，或手动选择 GLB。',!ok);
   };ready();
  }
  if(d.location.pathname.endsWith('/hub.html')){closeTool();return;}
  for(const a of d.querySelectorAll('a[href*="hub.html"]'))a.hidden=true;
  if(scope==='global'&&hasSite&&d.getElementById('file')){
   let touched=false;
   d.addEventListener('change',()=>{touched=true;},{once:true,capture:true});
   const resp=await fetch('./local-test-maps/ring2/map.glb');
   check(resp.ok,'未能载入二环场景，请选择本地 GLB。');
   const blob=await resp.blob();
   const key=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),v=>v.toString(16).padStart(2,'0')).join('');
   check(key===project.ringSHA,'场地版本有变化，请重新核对来源。');
   if(touched||frame!==child||child.contentDocument!==d)return;
   const transfer=new child.contentWindow.DataTransfer();
   transfer.items.add(new child.contentWindow.File([blob],'二环局部.glb',{type:'model/gltf-binary'}));
   const field=d.getElementById('file');field.files=transfer.files;
   field.dispatchEvent(new child.contentWindow.Event('change'));
  }
 });
 $('mount').replaceChildren(child);$('back').focus();
}
function closeTool(){
 if(!frame)return;
 frame.remove();frame=null;pick=null;
 $('bench').hidden=true;$('library').hidden=false;$('head').hidden=window.parent!==window;
 note('');(originButton?.isConnected?originButton:$(scope)).focus();
}
$('back').onclick=closeTool;
function state(){
 const win=frame?.contentWindow;
 check(win,'请先打开编辑器。');
 if(scope==='global'){
  check(win.mapStylePack,'请等待全局编辑器载入。');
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
$('apply').onclick=safe(async()=>{
 $('apply').disabled=true;
 try{
  const item=pick,s=state();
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
  if(pick===item)note('已试用「'+item.name+'」。可继续调节，或另存为新包。');
 }finally{$('apply').disabled=false;}
});
function result(){
 const s=state();
 if(scope==='global'&&s.stage!=='post')check(s.model,'图片仅能保存后处理参数。');
 return {data:validatePack(s.data,scope,s.stage),scope,stage:s.stage};
}
$('keep').onclick=safe(()=>{
 save=result();$('name').value=(pick?.name||scopeName(scope)+stageName(save.stage))+' 副本';
 $('saveDialog').showModal();$('name').select();
});
$('cancel').onclick=()=>$('saveDialog').close();
$('saveForm').onsubmit=safe(e=>{
 e.preventDefault();const name=$('name').value.trim();
 if(!name){$('name').focus();return;}
 $('saveDialog').close();add(save.data,save.scope,save.stage,name);
 note('已保存「'+name+'」，返回参数包即可找到。');
});
$('export').onclick=safe(()=>{
 const current=result();download(current.data,scopeName(scope)+'-'+stageName(current.stage));
 note('已生成当前编辑器的 JSON。');
});
render();
