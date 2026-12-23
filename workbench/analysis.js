// One in-memory draft per workbench tab. Rebuilding the inspector must not
// transfer a prior checkbox decision to a different map.
const analysisDraft={busy:'',review:null,output:null,message:''};

function attachAnalysis(target){
 const panel=document.createElement('section');
 panel.id='mapAnalysis';
 target.insertBefore(panel,target.querySelector('section'));
 if(location.protocol!=='http:'||location.hostname!=='127.0.0.1'){
   panel.innerHTML='<h3>地图白模</h3>'+hint('请在本机工作台服务中打开此页，核对名单并生成白模。');
   return;
 }
 renderAnalysis();
}

async function requestAnalysis(stage,body){
 const res=await fetch('/api/analysis/'+stage,{method:'POST',mode:'same-origin',redirect:'error',
   headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 if(!res.headers.get('content-type')?.includes('application/json'))throw Error('当前宿主未启用地图白模服务');
 const result=await res.json();
 if(!res.ok)throw Error(result.error||'地图处理失败');
 return result;
}

// A proposal never changes the source XML. A fresh intake binds the dimensions to a new fingerprint.
function heightInputs(r){
 const gaps=r.heightGaps||[];
 if(!gaps.length)return '';
 const names=new Map(r.entities.map(e=>[e.id,e.name]));
 return '<h3>待核高度 · '+gaps.length+' 栋</h3>'+hint('原始数据缺高度和楼层。下列 6 米是两层试算值，可逐栋修改。只写入候选白模，保留来源缺口。')+
 '<div class="box" style="max-height:210px;overflow:auto">'+gaps.map((id,i)=>
  '<label style="display:flex;gap:6px;align-items:center;margin:6px 0"><span style="flex:1;overflow-wrap:anywhere">'+esc(names.get(id)||id)+'</span>'+
  '<input data-height-index="'+i+'" style="width:75px" type="number" required min="0.1" max="1000" step="any" value="6">米</label>').join('')+'</div>'+
 btn('estimateHeight','按试算高度重建名单','primary wide')+hint('已有可靠数据时，可直接更换修正后的 OSM。未确认试算前不生成缺栋白模。');
}
function heightLabel(e){
 const src={'design.placeholder':'推定 · 待核','osm.height':'OSM 高度','inferred.levels':'楼层估算','unknown':'缺高度'}[e.heightSource];
 return !src?'':'<br>'+esc(src)+(Number.isFinite(e.height)?' '+esc(String(e.height))+' 米':'');
}

async function runAnalysis(file,approval,estimates){
 const state=analysisDraft;
 if(state.busy||approval&&approval!==state.review)return;
 state.busy=approval?'正在生成白模…':'正在读取地图和名单…';
 state.message='';state.output=null;
 if(!approval)state.review=null;
 renderAnalysis();
 try{
   if(approval){
     const {ticket,inputId,fingerprint}=approval;
     const {recipe,model}=await requestAnalysis('white',{ticket,inputId,approved:fingerprint});
     const bytes=Uint8Array.from(atob(model),c=>c.charCodeAt(0));
     if(recipe.inputId!==inputId||recipe.approved!==fingerprint||recipe.modelSHA!==await hex(bytes))
       throw Error('返回的白模与已确认名单不符，请重新导入');
     state.output={recipe,bytes};notify('白模已生成，可以下载审核');
   }else{
     let payload={kind:'sample'};
     if(file){
       if(!file.size||file.size>2097152)throw Error('请选择不超过 2 MiB 的地图单文件');
       const bytes=await file.arrayBuffer();
       const text=new TextDecoder('utf8',{fatal:true,ignoreBOM:true}).decode(bytes);
       const sha256=await hex(bytes);
       if(M.retired?.includes(sha256)||M.denyName&&new RegExp(M.denyName,'i').test(file.name))
         throw Error('该地图已停用');
       payload={kind:/\.json$/i.test(file.name)?'source':'osm',text,sha256};
     }
     if(estimates)payload.estimates=estimates;
     const r=await requestAnalysis('intake',payload);
     state.file=r.heightGaps?.length?file:null;
     if(payload.sha256&&payload.sha256!==r.fileHash)throw Error('返回的输入指纹不符');
     state.review=r;notify('请核对建筑名单');
   }
 }catch(e){
   state.review=null;state.message=e.message||'请重新导入地图';error(e);
 }finally{
   state.busy='';renderAnalysis();
   const focus=$('analysisLoad')||$('estimateHeight')||$('analysisCheck')||$('analysisFile');
   focus?.focus();
 }
}

function renderAnalysis(){
 const el=$('mapAnalysis');if(!el)return;
 const {review:r,output,busy,message}=analysisDraft;
 const heading='<h3>地图白模</h3>';
 if(busy){
   el.innerHTML=heading+'<p role="status" class="hint">'+esc(busy)+'</p>';
   return;
 }
 let html=heading+btn('analysisFile',r?'更换白模源文件':'选择白模源文件','primary wide')+
   '<input hidden type="file" id="analysisInput" accept=".json,.osm,.xml">'+btn('analysisSample','使用默认样例')+
   hint('选择 source.json 或 OSM XML，最多 2 MiB、64 个地块。只在本机处理。OSM 按每层 3 米估算层高。');
 if(message)html+='<p role="alert" class="hint">'+esc(message)+'</p>';
 if(r){
   html+=row('输入',({sample:'默认样例',osm:'OSM XML',source:'source.json'})[r.kind])+
     row('地图',r.mapId)+row('建筑名单',r.entities.length+' 项')+
     '<div class="box" style="max-height:185px;overflow:auto;overflow-wrap:anywhere" tabindex="0" aria-label="建筑名单">'+
     r.entities.map(e=>'<div><strong>'+esc(e.name)+'</strong>'+esc(e.id)+' · '+esc(e.category)+heightLabel(e)+'</div>').join('<hr>')+'</div>'+
     '<details style="overflow-wrap:anywhere"><summary>名单指纹 · '+esc(r.fingerprint.slice(0,12))+'</summary>'+
     row('名单 SHA-256',r.fingerprint)+row('输入 SHA-256',r.fileHash)+'</details>';
   if(r.attribution)html+=hint(esc(r.attribution));
   if(output){
     html+=row('白模',output.recipe.steps[1].result.objects+' 个对象')+
       btn('analysisLoad','载入地图编辑','primary wide')+
       btn('analysisModel','下载白模 GLB')+btn('analysisRecipe','下载配方 JSON')+
       hint('白模仅供审核。地图分析与当前单体的编辑记录独立。');
   }else if(r.heightGaps?.length){
     html+=heightInputs(r);
   }else{
     html+=hint('名单保留 15 分钟。若信息有误，请更换源文件。')+
       '<label><input type="checkbox" id="analysisCheck"> 我已核对本次建筑名单</label>'+
       btn('analysisApprove','确认并生成白模','primary wide');
   }
 }
 el.innerHTML=html;
 $('analysisFile').onclick=()=>$('analysisInput').click();
 $('analysisInput').onchange=e=>{const file=e.target.files[0];if(file)runAnalysis(file)};
 $('analysisSample').onclick=()=>runAnalysis(null);
 if(r?.heightGaps?.length&&!output){
   $('estimateHeight').onclick=()=>{
    const values={};
    for(const field of el.querySelectorAll('[data-height-index]')){
     if(!field.reportValidity())return;
     values[r.heightGaps[Number(field.dataset.heightIndex)]]=field.valueAsNumber;
    }
    runAnalysis(analysisDraft.file,null,values);
   };
   return;
 }
 if(r&&!output){
   const check=$('analysisCheck'),approve=$('analysisApprove');
   approve.disabled=true;
   check.onchange=()=>{approve.disabled=!check.checked};
   approve.onclick=()=>{if(check.checked)runAnalysis(null,r)};
 }
 if(output){
   const base='map-'+r.inputId.slice(0,12);
   $('analysisLoad').onclick=async e=>{
     const button=e.currentTarget;
     button.disabled=true;
     try{await loadWhite(output.bytes.slice(),structuredClone(output.recipe));}
     catch(err){error(err)}
     finally{button.disabled=false}
   };
   $('analysisModel').onclick=()=>download(base+'.glb',new Blob([output.bytes],{type:'model/gltf-binary'}));
   $('analysisRecipe').onclick=()=>download(base+'.json',new Blob([JSON.stringify(output.recipe,null,2)],{type:'application/json'}));
 }
}
