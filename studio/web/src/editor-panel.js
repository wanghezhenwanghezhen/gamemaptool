import {profiles,archControls} from './architecture-profiles.js';
import {channels,artIds,styleOptions,styleControls,styleDefaults,visibleControl} from './style-channels.js?v=87d4edf73209';
import {lightingStage} from './stage-tools.js';
import {lightingControls} from './lighting-weather.js';
import {createPalettePanel} from './palette-panel.js';
import {bands,bandAt,defaultMaterial,defaultEnvironment,effectiveEnvironment,sliderPosition,sliderValue,snap} from './editor-settings.js';

import {skyPresets} from './style-sky.js';
const $=id=>document.getElementById(id);
const categories={shop:'商铺',residential:'住宅',landmark:'地标',ground:'铺地与道路',prop:'街道设施',building:'建筑'};
const groupId={light:'lightParams',shadow:'shadowParams',weather:'weatherParams',atmosphere:'weatherParams',post:'postParams'};
const swatches={none:['#c2c3ba','#8b948d','#7b9492'],lowpoly:['#f9d588','#b38772','#4c576a']};
const modeNames={base:'基础环境',weather:'天气覆盖',time:'时段覆盖'};
export function createEditorPanel(host){
  let scope='all',selected='',mode='base',savedFolds=null,palette=null;
  const query=new URL(location.href).searchParams,onlyTool=['geometry','shader','post'].includes(query.get('tool'))?query.get('tool'):null;
  let phase=onlyTool||query.get('panel');
  if(!['geometry','shader','post'].includes(phase))phase='shader';
  const nav=$('phaseNav');
  function showPhase(id,write=false){
    phase=id;
    for(const b of nav.children)b.setAttribute('aria-pressed',String(b.dataset.phase===phase));
    if(write){const url=new URL(location.href);url.searchParams.set('panel',phase);history.replaceState(null,'',url);}
    refreshFolds();
  }
  nav.onclick=e=>{
    const next=e.target.dataset.phase;if(!next)return;
    if(onlyTool&&next!==onlyTool){host.switchStage(next);}
    else showPhase(next,true);
  };
  const sections=[...document.querySelectorAll('#sideScroll > details')];
  const doc=()=>host.doc(),scene=()=>host.scene(),all=()=>scene()?(host.arch()?.entities??[]):[];
  const targets=()=>scope==='all'?all():all().filter(e=>(scope==='single'?e.id:e.category)===selected);
  const rec=e=>scene()?.entities[e.id];
  const displayStyle=e=>e&&(host.previewId(e)??rec(e)?.style);
  const current=()=>rec(targets()[0]??{})??defaultMaterial(doc(),scene()?.style??'none');
  const env=()=>scene().env;
  const currentModeKey=()=>mode==='time'?'time:'+bandAt(effectiveEnvironment(env(),'base').hour):'weather:'+env().weather;
  const notice=msg=>{$('notice').textContent=msg;};
  function refreshFolds(){
    const term=$('search').value.trim().toLowerCase();
    if(term&&!savedFolds)savedFolds=sections.map(s=>s.open);
    let n=0;
    sections.forEach((section,i)=>{
      const title=section.querySelector('summary').textContent;
      const groupMatch=term&&(title+' '+(section.dataset.group||'')).toLowerCase().includes(term);
      const sub=[...section.querySelectorAll('.param,#profiles button,#styles button')];
      const matches=groupMatch&&(title.toLowerCase().includes(term)||!sub.some(el=>el.textContent.toLowerCase().includes(term)));
      let inner=0;
      for(const el of sub){
        const found=(!term||matches||el.textContent.toLowerCase().includes(term)||el.dataset.key?.toLowerCase().includes(term));
        el.hidden=!found||el.dataset.filtered==='yes';if(!el.hidden)inner++;
      }
      section.hidden=!section.dataset.panel.split(' ').includes(phase)||Boolean(term)&&!groupMatch&&!inner&&!section.textContent.toLowerCase().includes(term);
      if(!section.hidden)n++;
      if(term)section.open=!section.hidden;else if(savedFolds)section.open=savedFolds[i];
    });
    if(!term)savedFolds=null;$('noMatches').hidden=n>0;
  }
  if(onlyTool){$('saveDefault').hidden=true;$('writePreset').textContent='导出本阶段 JSON';}
  showPhase(phase);
  $('search').oninput=refreshFolds;
  document.addEventListener('keydown',event=>{
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();$('search').focus();$('search').select();}
    if(event.key==='Escape'&&document.activeElement===$('search')){$('search').value='';refreshFolds();$('search').blur();}
  });
  function range(parent,d,value,center,onInput,disabled=false){
    const row=document.createElement('div'),head=document.createElement('div'),label=document.createElement('label');
    const num=document.createElement('input'),unit=document.createElement('span'),slider=document.createElement('input');
    row.className='param';row.dataset.key=d.key;head.className='top';slider.type='range';slider.id='lab-'+d.key;
    slider.min=0;slider.max=100;slider.step=.1;num.type='number';num.min=d.min;num.max=d.max;num.step=d.step;
    label.textContent=d.label;label.htmlFor=slider.id;num.setAttribute('aria-label',d.label+'数值');
    unit.className='unit';unit.textContent=d.unit;slider.title='中位数 '+center+'；范围 '+d.min+' 至 '+d.max;
    function display(v){slider.value=sliderPosition(v,d,center);slider.setAttribute('aria-valuetext',v+' '+d.unit);num.value=+v.toFixed(4);}
    function change(v){if(!Number.isFinite(v))return;display(v);onInput(v);}
    slider.oninput=()=>change(sliderValue(+slider.value,d,center));
    num.onchange=()=>num.value===''?display(value):change(snap(num.valueAsNumber,d));display(value);
    num.disabled=slider.disabled=disabled;if(disabled)row.title='当前范围内没有对应的可调材质或输入';
    head.append(label,num,unit);row.append(head,slider);parent.append(row);
  }
  function buildControls(){
    if(!scene())return;
    for(const id of [...Object.values(groupId),'parameters','archParams','formParams','localParams'])$(id).replaceChildren();
    const item=current(),id=displayStyle(targets()[0])??item.style,middle=defaultMaterial(doc(),id);
    const selectedEntities=targets(),supported=new Set(selectedEntities.flatMap(e=>e.controls(id)));
    for(const d of archControls){
      if(onlyTool&&onlyTool!==(d.group==='form'?'geometry':'shader'))continue;
      if(!supported.has(d.key)||d.key==='light'&&scope!=='all')continue;
      const applicable=selectedEntities.filter(e=>e.controls(displayStyle(e)).includes(d.key)).map(e=>rec(e).values[d.key]).filter(Number.isFinite).sort((a,b)=>a-b);
      const v=d.key==='light'&&scope==='all'?(scene().recipeLight??middle.values.light):applicable[Math.floor(applicable.length/2)]??item.values[d.key]??middle.values[d.key];
      range($(d.group==='form'?'formParams':d.group==='localLighting'?'localParams':'archParams'),d,v,middle.values[d.key],val=>{
        if(d.key==='light'&&scope==='all')scene().recipeLight=val;
        const changed=targets().filter(e=>e.controls(displayStyle(e)).includes(d.key));
        for(const e of changed)rec(e).values[d.key]=val;
        host.change(changed,true);
      });
    }
    const baseline=defaultEnvironment(doc(),scene().style);
    const editable=effectiveEnvironment(env(),mode),centers=effectiveEnvironment({...baseline,weather:env().weather,base:{...baseline.base,hour:effectiveEnvironment(env(),'base').hour}},mode);
    centers.hour=effectiveEnvironment(baseline,'base').hour;
    const lightState=host.atmosphere();
    $('anchorName').textContent='点、面、条形灯 · '+(scene().lightAnchor?.name??'场景中心')+'。邻近物件会接收到这些灯光。烘焙贴图 '+lightState.lightMaps+' 个。';
    $('anchorLights').disabled=scope==='all';$('centerLights').disabled=!scene().lightAnchor;
    for(const d of lightingControls){
      if(onlyTool&&onlyTool!==lightingStage(d))continue;
      const group=groupId[d.group]??'lightParams';
      if(d.key==='hour'&&mode!=='base')continue;
      range($(group),d,editable[d.key],centers[d.key]??d.default,val=>{
        if(mode==='base')env().base[d.key]=val;
        else (env().modes[currentModeKey()]??={})[d.key]=val;
        $('timeBand').value=bandAt(effectiveEnvironment(env(),'base').hour);
        host.change([],false);$('clearMode').hidden=mode==='base';
      },(d.key==='lightMapGain'&&lightState.lightMaps===0)||($('illumination').value==='studio'&&['light','shadow','weather'].includes(d.group)));
    }
    const look=env().look,lookCenter=doc().defaults[scene().style]?.lookCenters?.[look.style]??styleDefaults;
    for(const d of styleControls.slice(1).filter(d=>(!onlyTool||onlyTool==='post')&&visibleControl(d,look.style))){
      range($('parameters'),d,look[d.key],lookCenter[d.key]??d.default,val=>{look[d.key]=val;host.change([],false);});
    }
    $('modeHelp').textContent='灯光、天气和镜头作用于整幅场景。当前写入'+modeNames[mode]+'；合成顺序为基础 → 天气 → 时段。';
    $('clearMode').hidden=mode==='base'||!env().modes[currentModeKey()];
    $('liveStyle').textContent=profiles[scene().style].name+' · '+styleOptions[look.style];
  }
  function options(){
    const opts=scope==='single'?all().map(e=>[e.id,e.name]):[...new Set(all().map(e=>e.category))].map(k=>[k,categories[k]??k]);
    if(!opts.some(([v])=>v===selected))selected=opts[0]?.[0]??'';
    $('target').hidden=scope==='all';$('target').replaceChildren(...opts.map(([v,n])=>new Option(n,v)));$('target').value=selected;
    for(const b of $('scope').children)b.setAttribute('aria-pressed',b.dataset.scope===scope);
    $('scopeSummary').textContent=(scope==='all'?'整场':scope==='category'?'同类物件':'当前选中')+' · '+targets().length+' 个对象';
  }
  function refresh(){
    if(!scene())return;options();
    const selection=targets(),style=displayStyle(selection[0])??current().style,mixed=selection.some(e=>displayStyle(e)!==style);
    for(const b of $('profiles').children)b.setAttribute('aria-pressed',!mixed&&b.dataset.profile===style);
    $('profileHint').textContent=mixed?'选区含多种配方。点击配方可统一套用。':style==='verse'?'建筑名悬在屋顶上方，随视角移动。':style==='letter'?'在街角书店查看 M 形屋顶与入口。':(profiles[style].sourceOfValues??profiles[style].edition??'显示模型的原始材质。');
    $('skyPreset').value=scene().skyPreset??'auto';
    const skyId=scene().skyPreset??scene().style;
    const skyName=skyPresets[skyId]??({letter:skyPresets.accent,lowpoly:skyPresets.soft})[skyId]??'基础天色';
    $('skyHint').textContent=$('illumination').value==='studio'?'当前使用材质摄影棚。切换到环境灯组可查看天空。':'当前天空 · '+skyName+'。时刻与天气在后处理中调节。';
    const previewing=selection.some(e=>host.previewId(e)!==undefined);
    $('restoreMaterials').hidden=!previewing;
    if(previewing&&!mixed)$('profileHint').textContent=profiles[style].name+' · 当前选区材质预览';
    const look=env().look;
    for(const b of $('styles').children){
      b.setAttribute('aria-pressed',b.dataset.style===look.style);
      b.dataset.filtered=$('collection').value==='directions'&&b.dataset.style!=='none'&&!artIds.includes(b.dataset.style)?'yes':'no';
    }
    $('styleHint').textContent=channels.find(c=>c.id===look.style)?.hint??'保留场景着色。';
    $('weather').value=env().weather;$('timeBand').value=bandAt(effectiveEnvironment(env(),'base').hour);$('mode').value=mode;
    buildControls();palette?.refresh();refreshFolds();
  }
  for(const b of $('scope').children)b.onclick=()=>{scope=b.dataset.scope;selected='';refresh();};
  $('target').onchange=()=>{selected=$('target').value;refresh();};
  function setStyle(id){
    if(!scene())return;
    if(onlyTool==='geometry'){
      const selection=targets(),preset=defaultMaterial(doc(),id);
      if(id!=='none')for(const e of selection){
        const supported=e.controls(id);
        for(const d of archControls)if(d.group==='form'&&supported.includes(d.key))rec(e).values[d.key]=preset.values[d.key];
      }
      host.previewMaterials(selection,id);refresh();return;
    }
    for(const e of targets())scene().entities[e.id]=defaultMaterial(doc(),id);
    if(scope==='all'){scene().style=id;scene().recipeLight=defaultMaterial(doc(),id).values.light;scene().env=defaultEnvironment(doc(),id);}
    host.change(targets(),true);refresh();
  }
  for(const [id,name] of Object.entries(skyPresets))$('skyPreset').add(new Option(name,id));
  $('skyPreset').onchange=()=>{
    if(!scene())return;
    if($('skyPreset').value==='auto')delete scene().skyPreset;else scene().skyPreset=$('skyPreset').value;
    host.change([],false);refresh();
  };
  $('restoreMaterials').onclick=()=>{host.previewMaterials(targets(),null);refresh();};
  for(const [id,p] of Object.entries(profiles)){
    const b=document.createElement('button'),chips=document.createElement('span');b.dataset.profile=id;chips.className='chips';
    const c=p.componentColors??{};for(const color of swatches[id]??[c.facade,c.roof,c.glass]){
      const dot=document.createElement('i');dot.style.backgroundColor=color??'#aab8aa';chips.append(dot);
    }
    b.append(chips,document.createTextNode(p.name));b.onclick=()=>setStyle(id);$('profiles').append(b);
  }
  for(const [id,name] of Object.entries(styleOptions)){
    const b=document.createElement('button'),i=document.createElement('img');
    i.src='assets/style-thumbs/'+id+'.webp';i.alt='';i.loading='lazy';b.dataset.style=id;b.append(i,document.createTextNode(name));
    b.onclick=()=>{env().look={...styleDefaults,...doc().defaults[scene().style]?.lookCenters?.[id],style:id};host.change([],false);refresh();};$('styles').append(b);
  }
  $('collection').onchange=refresh;
  $('diagnostic').onchange=()=>{host.diagnose($('diagnostic').value);};
  $('mode').onchange=()=>{mode=$('mode').value;refresh();};
  $('weather').onchange=()=>{env().weather=$('weather').value;host.change([],false);refresh();};
  $('timeBand').onchange=()=>{const hour=bands[$('timeBand').value];env().base.hour=hour;host.change([],false);refresh();};
  $('clearMode').onclick=()=>{delete env().modes[currentModeKey()];host.change([],false);refresh();};
  $('anchorLights').onclick=()=>{
    if(scope==='all'||!targets().length)return;
    scene().lightAnchor={ids:targets().map(e=>e.id),name:scope==='single'?targets()[0].name:(categories[selected]??selected)};
    host.anchor();refresh();
  };
  $('centerLights').onclick=()=>{scene().lightAnchor=null;host.anchor();refresh();};
  $('saveDefault').onclick=()=>{
    if(!scene())return;const item=current(),id=item.style;
    if(targets().some(e=>rec(e).style!==id)){notice('请先选定一种配方，或在单个物件上保存。');return;}
    const old=doc().defaults[id]??{},environment=scope==='all'?structuredClone(env()):old.env??defaultEnvironment(doc(),id);
    const lookCenters={...old.lookCenters};
    if(scope==='all')lookCenters[env().look.style]=structuredClone(env().look);
    const saved=defaultMaterial(doc(),id), palette={...saved.palette};
    for(const e of targets())for(const role of e.roles)delete palette[role];
    for(const e of targets())Object.assign(palette,rec(e).palette);
    for(const d of archControls){
      const values=targets().filter(e=>e.controls(id).includes(d.key)).map(e=>rec(e).values[d.key]).filter(Number.isFinite).sort((a,b)=>a-b);
      if(values.length)saved.values[d.key]=values[Math.floor(values.length/2)];
    }
    if(scope==='all')saved.values.light=scene().recipeLight??saved.values.light;
    doc().defaults[id]={...saved,palette,env:environment,lookCenters};
    if(host.save(id))notice('已保存「'+profiles[id].name+'」'+(scope==='all'?'的建筑、环境与画风':'的物件参数')+'默认中位数。');
    refresh();
  };
  $('restoreDefault').onclick=()=>{
    if(!scene())return;
    if(onlyTool==='post'){
      scene().env=defaultEnvironment(doc(),scene().style);
      host.change([],false);refresh();
    }else setStyle(current().style);
  };
  function paletteRead(role){
    const materials=[],roles=new Map(),bindings=new Set();let entry=null,toneCapable=true;
    for(const e of targets()){
      const reading=host.arch().read(e);
      for(const s of reading.slots){
        roles.set(s.role,s.label??s.role);
        if(role===s.role){
          for(const v of s.entries??[s])materials.push({name:e.name+' / '+(v.material??s.label??s.role),hex:v.materialHex??v.hex,linear:v.materialLinear,tones:s.tones,toneLinear:v.shaderToneLinear,sourceLinear:v.sourceLinear});
          const ref=rec(e)?.palette?.[role];entry??=ref;toneCapable&&=s.toneCapable;
          bindings.add(ref?[ref.source,ref.id,ref.step,ref.hex].join('/'):'');
        }
      }
    }
    return {roles:[...roles].map(([id,label])=>({id,label})),materials,entry,toneCapable:materials.length>0&&toneCapable,message:bindings.size>1?'选区内的色板覆盖不同。':''};
  }
  function bind(role,entry){
    const list=targets().filter(e=>e.roles.includes(role));
    for(const e of list){if(entry)rec(e).palette[role]=entry;else delete rec(e).palette[role];}
    host.change(list,true);
  }
  palette=createPalettePanel($('palette'),{read:paletteRead,apply:bind,clear:role=>bind(role,null)});
  return {refresh,notice,reset(){scope='all';selected='';$('diagnostic').value='color';refresh();},pick(e){if(e){scope='single';selected=e.id;refresh();}},
    read:()=>({scope,selected,mode,ids:targets().map(e=>e.id)})};
}
