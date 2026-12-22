import {tools,defaults,newRecipe,readRecipe} from './contract.mjs';
import {openExport} from './export-input.mjs';
import {post} from './post.mjs';
import {modelView} from './model-view.mjs';
const $=id=>document.getElementById(id);
let phase=document.body.dataset.tool,model=null,image=null,recipe=null,slot='',original=false,serial=0;
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
const notify=msg=>{$('status').textContent=msg;};
const toolsRoot=new URL('.',location.href);
document.body.innerHTML='<header><strong><a href="../hub.html">参数包</a> / 预览</strong><nav aria-label="独立工具"></nav><a href="../index.html">场景编辑 ↗</a></header><main><section class="view" aria-label="导出地图预览"><p id="empty">打开地图导出的总览图、GLB 或交付目录。</p><canvas id="map" hidden></canvas></section><aside><h1></h1><div class="actions"><button id="open">打开图像或 GLB</button><button id="directory">读交付目录</button></div><input type="file" id="file" accept=".glb,.png,.jpg,.jpeg,.webp" hidden><input type="file" id="folder" webkitdirectory multiple hidden><p id="source"></p><section hidden id="choices"><label>交付视图<select id="asset"></select></label></section><label id="pickSlot" hidden>材质槽<select id="slot"></select></label><div id="controls"></div><p id="status" role="status"></p><hr><div class="actions"><button id="compare" disabled aria-pressed="false">原始对照</button><button id="camera" hidden>切到街景</button><button id="png" disabled>导出预览</button><button id="save" disabled>导出配方</button><button id="load" disabled>读入配方</button></div><input type="file" id="preset" accept=".json" hidden></aside></main>';

document.body.classList.toggle('pack',parent!==window&&new URLSearchParams(location.search).has('embedded'));
if(document.body.classList.contains('pack')){
 $('open').textContent='打开图像';
 $('file').accept='.png,.jpg,.jpeg,.webp';
}
document.querySelector('.view').insertAdjacentHTML('afterbegin',`
 <div id="viewModes" hidden>
  <select id="projection" aria-label="地图视角">
   <option value="iso">2.5D 等距轴测</option><option value="plan">俯视平面图</option>
   <option value="stardew">星露谷 2D</option><option value="roam">3D 沉浸街景</option>
  </select>
  <button id="anchorView">中心切入 3D</button>
  <button id="demoClock" aria-pressed="false" title="3 分钟循环一天，演示时间不写入参数包">效果展示</button>
 </div>
 <div id="viewTools" hidden><button id="isoLeft">左转</button><button id="isoRight">右转</button><button id="home">复位机位</button></div>
 <div id="viewPair" hidden><button id="original">A 原始</button><button id="styled">B 风格</button></div>`);
const viewMode=next=>{
 mode=next;
 $('projection').value=mode;
 $('anchorView').textContent=mode==='roam'?'返回轴测':'中心切入 3D';
 model?.mode(mode);
};
$('projection').onchange=e=>viewMode(e.target.value);
$('anchorView').onclick=()=>viewMode(mode==='roam'?'iso':'roam');
$('isoLeft').onclick=()=>model?.rotate(-Math.PI/12);
$('isoRight').onclick=()=>model?.rotate(Math.PI/12);
$('home').onclick=()=>{viewMode('iso');model?.home()};
$('demoClock').onclick=()=>{
 const active=$('demoClock').getAttribute('aria-pressed')!=='true';
 $('demoClock').setAttribute('aria-pressed',String(active));
 model?.demo(active);
};
$('original').onclick=()=>{original=true;apply()};
$('styled').onclick=()=>{original=false;apply()};
document.addEventListener('gmt-source',()=>{
 $('projection').value='iso';
 $('anchorView').textContent='中心切入 3D';
 $('demoClock').setAttribute('aria-pressed','false');
 $('viewModes').hidden=$('viewTools').hidden=!model;
 $('viewPair').hidden=false;$('compare').hidden=true;
});
let files=[],activeFile=null,activeModelUrl='',mode='iso',linkedToHost=false;
const originalEditor=document.querySelector('header > a');
function editorLink(){
 const link=new URL('../index.html',toolsRoot);link.searchParams.set('tool',phase);
 if(activeModelUrl){link.searchParams.set('model',activeModelUrl);link.searchParams.set('name',activeFile.name);}
 originalEditor.href=link;originalEditor.target='_blank';originalEditor.rel='noopener';originalEditor.textContent='专业调节面板 ↗';
}
function navigate(key,push=true){
  phase=key;document.title=tools[key].title+'工具 · 预览';document.querySelector('h1').textContent=tools[key].title+'工具';
  for(const link of document.querySelectorAll('nav a'))link.setAttribute('aria-current',link.dataset.key===key?'page':'false');
  if(push)history.pushState({},'',new URL(key+'.html'+location.search,toolsRoot));
  editorLink();renderControls();
}
for(const [key,def] of Object.entries(tools)){
  const a=document.createElement('a');a.href=key+'.html'+location.search;a.dataset.key=key;a.textContent=def.title;
  a.onclick=e=>{if(e.ctrlKey||e.metaKey||e.shiftKey)return;e.preventDefault();
    if(linkedToHost)parent.postMessage({type:'global-style-navigate',stage:key},location.origin);
    else navigate(key);
  };document.querySelector('nav').append(a);
}
window.onpopstate=()=>navigate(location.pathname.split('/').pop().split('.')[0],false);
function renderControls(){
  const area=$('controls');area.replaceChildren();$('pickSlot').hidden=phase!=='shader'||!model?.slots.length;
  if(!recipe)return;
  if(phase!=='post'&&!model){area.textContent='当前是已合成的总览图。可在后处理调节，或打开对应 GLB 编辑几何和材质。';return;}
  if(phase==='shader'&&!slot){area.textContent='模型没有可调的颜色槽。';return;}
  for(const c of tools[phase].controls){
    if(c.three&&!model)continue;
    const values=phase==='shader'?(recipe.shader[slot]??defaults('shader')):recipe[phase];
    const label=document.createElement('label');label.className='row';label.append(c.label);
    const out=document.createElement('output'),input=document.createElement(c.options?'select':'input');input.dataset.key=c.key;
    if(c.options){for(const [key,name] of Object.entries(c.options))input.add(new Option(name,key));}
    else {input.type='range';input.min=c.min;input.max=c.max;input.step=c.step;}
    const show=v=>{out.textContent=c.options?'':c.format?c.format(v):Number(v.toFixed(2)).toString();};
    input.value=values[c.key];show(values[c.key]);input.oninput=()=>{
      const v=c.options?input.value:Number(input.value);
      if(phase==='shader')recipe.shader[slot]={...values,...recipe.shader[slot],[c.key]:v};else recipe[phase][c.key]=v;
      show(v);original=false;apply();persist();
    };
    label.append(out,input);area.append(label);
  }
}
function persist(){try{localStorage.setItem('map-style/1/'+recipe.source,JSON.stringify(recipe));}catch{notify('浏览器存储不可用，可导出配方保存。');}}
function apply(){
  const active=original?newRecipe(recipe.source):recipe;
  if(model)model.apply(active);else post.image($('map'),image,active.post);
  $('compare').setAttribute('aria-pressed',String(original));
  $('original').setAttribute('aria-pressed',String(original));
  $('styled').setAttribute('aria-pressed',String(!original));
}
async function display(file,info=null){
  const run=++serial,bytes=await file.arrayBuffer(),hash=await digest(bytes);
  if(run!==serial)return;
  const key=info?info.sourceManifestSha256+'/'+hash:hash;
  const three=/\.glb$/i.test(file.name),canvas=document.createElement('canvas');canvas.id='map';
  let next=null,bitmap=null;
  try{if(three)next=await modelView(canvas,file);else bitmap=await createImageBitmap(file);}
  catch(e){notify('载入失败 · '+e.message);return;}
  if(run!==serial){next?.close();bitmap?.close();return;}
  model?.close();image?.close();$('map').replaceWith(canvas);model=next;image=bitmap;activeFile=file;mode='iso';if(activeModelUrl)URL.revokeObjectURL(activeModelUrl);
  activeModelUrl=three?URL.createObjectURL(file):'';editorLink();
  $('empty').hidden=true;$('camera').hidden=!model;$('camera').textContent='切到街景';$('slot').replaceChildren();
  for(const s of model?.slots||[])$('slot').add(new Option(s.label,s.id));
  slot=$('slot').value;recipe=newRecipe(key);let warning='';
  try{const saved=localStorage.getItem('map-style/1/'+key);if(saved)recipe=readRecipe(JSON.parse(saved),key,(model?.slots||[]).map(s=>s.id));}catch(e){warning=e.message;}
  original=false;for(const k of ['compare','png','save','load'])$(k).disabled=false;
  $('source').textContent=[info?.mapId,file.name,three?'GLB · '+model.slots.length+' 个材质槽':image.width+' × '+image.height,hash.slice(0,12)].filter(Boolean).join(' · ');
  renderControls();apply();notify(warning);document.dispatchEvent(new CustomEvent('gmt-source',{detail:file}));
}
async function selectFiles(entries,preferred){
  const manifest=preferred||entries.find(f=>f.name==='delivery.json')||entries.find(f=>f.name==='manifest.json');
  let choices;
  if(manifest&&manifest.name.endsWith('.json')){
    const doc=JSON.parse((await manifest.text()).replace(/^\uFEFF/,''));
    const variants=doc.schema==='qianyu.map-delivery/1'?['b']:Object.keys(doc.maps||{});
    if(!variants.length)throw Error('当前目录没有可识别的地图交付清单');
    choices=[];for(const variant of variants){const info=await openExport(manifest,entries,variant);choices.push({file:info.overview,info});}
    for(const f of entries.filter(f=>/\.glb$/i.test(f.name)))choices.push({file:f,info:null});
  }else{choices=(preferred?[preferred]:entries).filter(f=>/\.(glb|png|jpe?g|webp)$/i.test(f.name)).map(file=>({file,info:null}));}
  if(!choices.length)throw Error('请选择导出总览或 GLB');
  files=choices;$('asset').replaceChildren();choices.forEach((v,i)=>$('asset').add(new Option(v.file.name,String(i))));
  $('choices').hidden=choices.length<2;await display(choices[0].file,choices[0].info);
}
function guarded(fn){return async e=>{try{await fn(e);}catch(err){notify(err.message);}};}
$('open').onclick=()=>$('file').click();$('directory').onclick=()=>$('folder').click();
for(const id of ['file','folder'])$(id).onchange=guarded(async e=>{const entries=[...e.target.files];e.target.value='';if(entries.length)await selectFiles(entries);});
$('asset').onchange=guarded(()=>{const item=files[+$('asset').value];return display(item.file,item.info);});
$('slot').onchange=()=>{slot=$('slot').value;renderControls();};
$('camera').onclick=()=>{mode=mode==='iso'?'roam':'iso';model.mode(mode);$('camera').textContent=mode==='iso'?'切到街景':'切到轴测';};
$('compare').onclick=()=>{original=!original;apply();};
function download(blob,suffix){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=activeFile.name.replace(/\.[^.]+$/,'')+'-'+suffix;a.click();setTimeout(()=>URL.revokeObjectURL(u),2000);}
$('png').onclick=()=>$('map').toBlob(b=>{if(b)download(b,'预览.png');},'image/png');
$('save').onclick=()=>download(new Blob([JSON.stringify(recipe,null,2)],{type:'application/json'}),'风格.json');
$('load').onclick=()=>$('preset').click();$('preset').onchange=guarded(async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;recipe=readRecipe(JSON.parse(await f.text()),recipe.source,(model?.slots||[]).map(s=>s.id));original=false;apply();persist();renderControls();});
navigate(phase,false);
if(window.parent!==window){
  const parentOrigin=location.origin;
  window.addEventListener('message',guarded(async e=>{
    if(e.origin!==parentOrigin||e.source!==parent)return;
    if(e.data?.type==='global-style-source'&&e.data.file instanceof File)await selectFiles([e.data.file],e.data.file);
    if(e.data?.type==='global-style-stage'&&Object.hasOwn(tools,e.data.stage)){
      linkedToHost=true;
      navigate(e.data.stage,false);history.replaceState({},'',new URL(phase+'.html'+location.search,toolsRoot));
    }
  }));parent.postMessage({type:'global-style-ready'},parentOrigin);
}
window.addEventListener('pagehide',()=>{model?.close();image?.close();});



// The same-origin pack window can read the currently open source and change only the selected stage.
if (window.parent!==window && location.pathname.endsWith('/'+phase+'.html')) {
  const fromLibrary=()=>{try{return parent.location.origin===location.origin&&(parent.location.pathname.endsWith('/hub.html')||parent.location.pathname.endsWith('/studio/'));}catch{return false;}};
  if(fromLibrary())window.mapStylePack=Object.freeze({
    read(){
      if(!fromLibrary()||!recipe)throw Error('请先打开要调试的文件。');
      return {stage:phase,recipe:structuredClone(recipe),model:Boolean(model),slot,slots:(model?.slots||[]).map(s=>s.id)};
    },
    apply(stage,patch){
      if(!fromLibrary()||!recipe||stage!==phase)throw Error('请打开相应工序并载入文件。');
      if(phase!=='post'&&!model)throw Error('图片仅支持后处理，请打开 GLB。');
      const checked=readRecipe(patch,recipe.source,(model?.slots||[]).map(s=>s.id));
      if(phase==='shader'&&!Object.keys(checked.shader).length)throw Error('尚未指定可调材质槽。');
      const next=structuredClone(recipe);
      next[phase]=phase==='shader'?{...next.shader,...checked.shader}:checked[phase];
      recipe=next;original=false;apply();renderControls();persist();
      return structuredClone(recipe[phase]);
    }
  });
}
window.gmtProbe=(x,y)=>model?.probe(x,y);
