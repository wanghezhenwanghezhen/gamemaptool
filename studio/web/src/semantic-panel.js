import {semanticParts,shapeDefaults,checkedShape,checkedSurface} from './semantic-parts.js';
import {reviewContact} from './semantic-contact.js';
import {captureSemanticView,captureSemanticPart} from './semantic-capture.js';

const groups={geometry:'semanticGeometry',shader:'semanticMaterials'};
function element(tag,text) {
  const node=document.createElement(tag);
  if(text!==undefined)node.textContent=text;
  return node;
}
function download(name,content){
  const url=URL.createObjectURL(new Blob([JSON.stringify(content,null,2)],{type:'application/json'}));
  const a=element('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function semanticPanel(T,root,host) {
  const model=semanticParts(T,root),rows=model.rows();
  const complete=rows.filter(r=>r.key),stage=host.stage;
  const panel=element('details');panel.id='semanticPanel';panel.dataset.stage=stage??'';
  const summary=element('summary','部件身份与局部编辑');panel.append(summary);
  const body=element('div');body.style.cssText='display:grid;gap:.55rem;padding:.6rem;color:inherit';
  const info=element('small'),sel=element('select'),message=element('div');
  sel.id='semanticSurface';sel.setAttribute('aria-label','已登记的实例和表面');
  message.setAttribute('role','status');message.id='semanticStatus';
  info.textContent=complete.length+' 个已登记表面 · '+(rows.length-complete.length)+' 个粗分类图元';
  const choiceNames=r=>[r.name,r.role,r.intent,r.instanceId,r.surfaceId].filter(Boolean).join(' / ');
  for(const row of complete){
    const option=new Option(choiceNames(row),row.key);option.disabled=!row.usable;sel.add(option);
  }
  if(!complete.length)sel.add(new Option(rows.length?'仅含粗语义 · 查看下面的回读':'此模型沿用原生材质绑定',''));
  const detail=element('small');detail.id='semanticDetails';
  if(rows.length&&!complete.length)detail.textContent=rows.slice(0,12).map(r=>(r.memberId||r.name)+' · '+r.role).join('，');
  body.append(info,sel,detail);panel.append(body);
  const anchor=document.getElementById('phaseNav')?.closest('aside');
  if(anchor)anchor.querySelector('.ins-head')?.after(panel);
  const geometry=element('div'),shader=element('div'),action=element('div');
  for(const n of [geometry,shader,action])n.style.cssText='display:flex;flex-wrap:wrap;align-items:center;gap:.4rem';
  const sliders={},swatch=element('input');swatch.type='color';swatch.id='semanticColor';
  const facets=element('input');facets.type='checkbox';
  function labeled(target,text,input){const label=element('label',text+' ');label.append(input);target.append(label);}
  for(const [key,title,min,max] of [['width','宽度',.5,1.5],['height','高度',.5,1.5],['depth','进深',.5,1.5],['taper','上部收分',-.4,.4]]) {
    const input=element('input');input.type='number';input.value=shapeDefaults[key];input.min=min;input.max=max;input.step=.05;
    input.style.width='5em';input.id='semantic-'+key;labeled(geometry,title,input);sliders[key]=input;
  }
  labeled(geometry,'分面法线',facets);labeled(shader,'表面基色',swatch);
  function button(target,id,label,callback) {
    const b=element('button',label);b.type='button';b.id=id;
    b.onclick=async()=>{try{await callback();}catch(e){message.textContent=e.message;}};target.append(b);return b;
  }
  function selectRow(){return rows.find(r=>r.key===sel.value);}
  function current(kind){return host.record()?.[groups[kind]]??[];}
  function set(kind,entries) {
    if(kind!==stage)throw Error('请在对应工具内修改此阶段');
    const normalized=model.validate(kind,entries);
    const previous=current(kind);
    host.record()[groups[kind]]=normalized;
    try{host.changed();}
    catch(error){host.record()[groups[kind]]=previous;host.changed();throw error;}
    refresh();return normalized;
  }
  function edit(kind,value){
    const row=selectRow();if(!row?.usable)throw Error('请选择具有唯一登记身份的表面');
    const key=kind==='geometry'?row.part:row.key;
    const before=current(kind).filter(e=>e.key!==key);
    if(value)before.push({key,binding:model.signature(kind,key),value});
    set(kind,before);message.textContent=value?'已应用并保存到当前阶段':'已恢复当前构件的基准';
  }
  function shapeValue(){const obj={facets:facets.checked};
    for(const [k,input] of Object.entries(sliders))obj[k]=input.valueAsNumber;return checkedShape(obj);}
  button(geometry,'semanticGeometryApply','应用到当前构件',()=>edit('geometry',shapeValue()));
  button(geometry,'semanticGeometryUndo','还原构件',()=>edit('geometry',null));
  button(shader,'semanticApplyIntent','使用登记基础材质',()=>edit('shader',{intent:true}));
  button(shader,'semanticApplyColor','只改所选表面颜色',()=>edit('shader',{intent:!!current('shader').find(e=>e.key===sel.value)?.value.intent,color:swatch.value}));
  button(shader,'semanticIntentAll','全模套用已登记材料',()=>{
    const edits=new Map(current('shader').map(e=>[e.key,e]));
    let count=0;
    for(const row of complete){
      if(!row.usable||!row.knownIntent)continue;
      edits.set(row.key,{key:row.key,binding:model.signature('shader',row.key),value:{...edits.get(row.key)?.value,intent:true}});count++;
    }
    set('shader',[...edits.values()]);message.textContent='已套用 '+count+' 个有明确材料意图的独立表面。';
  });
  button(shader,'semanticShaderUndo','恢复表面',()=>edit('shader',null));
  const file=element('input');file.type='file';file.accept='.json,application/json';file.id='semanticRecipeFile';file.hidden=true;
  function snapshot(){return {schema:'env-art.parts/1',model:host.key(),geometry:structuredClone(current('geometry')),shader:structuredClone(current('shader'))};}
  function replay(data){
    if(data?.schema!=='env-art.parts/1'||!groups[stage]||!Array.isArray(data[stage]))throw Error('请选择含本阶段数据的部件配方');
    const oldModel=data.model!==host.key();set(stage,data[stage]);
    message.textContent=(oldModel?'已按稳定身份跨版本重绑':'已恢复当前模型配方')+' · '+data[stage].length+' 项';
  }
  file.onchange=async()=>{try{const [f]=file.files;if(f)replay(JSON.parse(await f.text()));}catch(e){message.textContent=e.message;}finally{file.value='';}};
  button(action,'semanticExport','导出部件配方',()=>download('部件编辑配方.json',snapshot()));
  if(groups[stage])button(action,'semanticImport','重绑本阶段配方',()=>file.click());
  const contactBox=element('div'),contactDetails=element('small');let selectedHit=null,lastContact=null;
  contactBox.style.cssText='display:flex;flex-wrap:wrap;align-items:center;gap:.4rem';
  const targets=(host.entities?.()??[]).filter(e=>['building','shop','residential','landmark'].includes(e.category)&&e.members.length);
  const entityChoice=element('select');entityChoice.id='semanticContactEntity';entityChoice.setAttribute('aria-label','选择装配复核的建筑');
  if(root.userData.ringWorld){
    entityChoice.add(new Option('在地图点选建筑，或从此处选择',''));
    for(const e of targets)entityChoice.add(new Option(e.name+' · '+e.id,e.id));
    entityChoice.onchange=()=>{selectedHit=null;lastContact=null;contactDetails.textContent='';};contactBox.append(entityChoice);
  }
  async function contact(){
    const chosen=targets.find(e=>e.id===entityChoice.value);
    const hit=selectedHit||chosen?.members[0]||model.entries.find(e=>e.key===sel.value)?.mesh;
    if(!hit)throw Error('先在地图点选建筑或选择一个已登记的构件');
    const result=await reviewContact(T,root,hit,host);
    lastContact=result;contactDetails.textContent=result.report.status+' · '+result.report.findings.map(f=>f.code).slice(0,6).join('，')+
      ' · '+result.coverage.note;message.textContent='已计算当前场景几何与邻带';return result;
  }
  if(stage==='geometry'||stage==='post'){
    button(contactBox,'semanticContact','复查所选建筑接地',contact);
    button(contactBox,'semanticContactExport','导出接地复核',()=>{if(!lastContact)throw Error('先复查当前建筑');download('装配接地复核.json',lastContact);});
    contactBox.append(contactDetails);
  }
  const captureStage=element('select');captureStage.id='semanticVisionStage';captureStage.setAttribute('aria-label','视觉审查阶段');
  const options=stage==='geometry'?['geometry','landscape','assembly']:stage==='shader'?['shading','landscape']:['post','assembly','landscape'];
  const titles={geometry:'几何灰模',shading:'着色彩模',landscape:'景观调优',assembly:'地图装配',post:'整图后处理'};
  for(const name of options)captureStage.add(new Option(titles[name],name));action.append(captureStage);
  button(action,'semanticCapture','导出同机位审查帧',async()=>{
    const {blob,manifest}=await captureSemanticView(T,root,model,host,captureStage.value);
    const url=URL.createObjectURL(blob),a=element('a');a.href=url;a.download='visual-'+manifest.stage+'.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    message.textContent='已导出 RGB、表面 ID、深度、效果图和相机矩阵。';
  });
  const focusCapture=button(action,'semanticFocusViews','导出构件多机位近景',async()=>{
    const {blob,manifest}=await captureSemanticPart(T,root,model,host,captureStage.value,sel.value);
    const url=URL.createObjectURL(blob),a=element('a');a.href=url;a.download='visual-'+captureStage.value+'-part.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    message.textContent='已导出 '+manifest.frames.length+' 个近景，满足 30 像素可见面积的有 '+manifest.focus.observableViews+' 个。低可见时自动换方位补拍。';
  });
  body.append(...(stage==='geometry'?[geometry]:stage==='shader'?[shader]:[]),action,file,contactBox,message);
  function refresh(){
    const row=selectRow();focusCapture.disabled=!row?.key;
    if(row){
      detail.textContent='构件 '+(row.memberId??row.partId)+' · '+(row.intent||'材料意图待标注')+(row.protected?' · 受保护':'');
      const v=current('geometry').find(g=>g.key===row.part)?.value??shapeDefaults;
      for(const [k,input] of Object.entries(sliders))input.value=v[k];facets.checked=!!v.facets;
      if(row.usable&&row.colourEditable)swatch.value=current('shader').find(g=>g.key===row.key)?.value.color??('#'+model.surface(row.key).source.color?.getHexString());
    }
    for(const e of [...geometry.querySelectorAll('button,input'),...shader.querySelectorAll('button,input')])e.disabled=!row?.usable;
    swatch.disabled=!row?.usable||!row.colourEditable;shader.querySelector('#semanticApplyColor').disabled=swatch.disabled;
    shader.querySelector('#semanticIntentAll').disabled=!complete.some(r=>r.usable&&r.knownIntent);
    const intent=shader.querySelector('#semanticApplyIntent');if(intent)intent.disabled=!row?.usable||!row.knownIntent;
  }
  sel.onchange=()=>{selectedHit=null;lastContact=null;contactDetails.textContent='';refresh();};
  if(complete.length){const first=complete.find(r=>r.usable);sel.value=first?.key??'';panel.open=true;}
  refresh();
  return {beforePaint:model.restore,validateRecord(r){model.validate("geometry",r.semanticGeometry??[]);model.validate("shader",r.semanticMaterials??[]);},capturePart:(key,kind)=>captureSemanticPart(T,root,model,host,kind,key),capture:kind=>captureSemanticView(T,root,model,host,kind),async contact(){return await contact();},snapshot,replay,read:model.read,
    pick(hit){selectedHit=hit.object;const chosen=host.entity(hit.object);if(chosen&&targets.includes(chosen))entityChoice.value=chosen.id;lastContact=null;contactDetails.textContent='';const k=model.pick(hit);if(k){sel.value=k;refresh();}},
    apply(original){model.apply(current('geometry'),current('shader'),original);},
    dispose(){model.restore();panel.remove();}
  };
}

