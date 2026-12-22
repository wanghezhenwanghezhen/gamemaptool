const styleLabels=['原始','圆润派对','欧美手绘','日式动画','手工像素','电影化','赛璐璐','波普网点','水彩'];
function apply(prompt=null){
 const params=clone(state);
 const runner=async()=>{
 const ops=[];
 for(const [stage,keys] of [...(book.geometry?[['geometry',geoKeys]]:[]),['shading',matKeys],['post',postKeys]]){
 const req={stage,inputId:session.inputId,params:pick(keys,params)};
 if(stage!=='post')req.target=wall.key;
 if(prompt?.stage===stage)req.prompt=prompt.prompt;
 const r=req.prompt?await dispatchPrompt({router,session,inputId:req.inputId,target:req.target},{prompt:req.prompt,params:req.params}):await session.dispatch(req);ops.push({stage:r.job.stage,target:r.job.target,params:r.job.params,status:r.status,evidence:r.result.evidence,via:req.prompt?'Prompt':'view'})
 }
 receipts=ops;return ops
 };
 renderJob=renderJob.catch(()=>{}).then(runner);
 return renderJob
}
function change(p,redraw=true,extra=null){
 if(!ready)return;
 const updated={...state,...p};
 if(JSON.stringify(state)===JSON.stringify(updated)&&!extra)return Promise.resolve();
 past.push(state);past=past.slice(-60);future=[];state=updated;view=0;focusOnly=false;compare=false;syncView();
 if(redraw)detail();status();const pending=apply(extra);pending.catch(error);return pending
}
function back(from,to){
 if(!from.length)return;
 to.push(state);state=from.pop();compare=false;focusOnly=false;view=0;syncView();status();detail();apply().catch(error)
}
$('undo').onclick=()=>back(past,future);$('redo').onclick=()=>back(future,past);
$('reset').onclick=()=>{if(zone===1&&book.geometry)change(pick(geoKeys,init));else if(zone===2)change({x:metaMap?.stagingX||0,z:0,yaw:0});else if(zone===3)change(pick([...postKeys,...matKeys],init));else{view=0;focusOnly=false;compare=false;syncView();frame();detail();status()}};
function makeRecord(){return {schema:'gamemaptool.candidate/3',base:BASE,version:version+1,state:clone(state),mapHash:metaMap?.hash||'',site:siteData,scope:'本机候选',at:new Date().toISOString(),commit:M.sha,registrySHA:M.bookHash,postSHA:M.postHash,ops:clone(receipts)}}
async function save(){
 if(!ready)return;
 $('save').disabled=true;
 try{
 const write=async()=>{
 await renderJob;
 const old=safeRead();must((old?.version??0)===version,'已存在更新候选，拒绝覆盖。请刷新后再改。');
 const r=makeRecord();checkSnapshot(r);
 localStorage.setItem(KEY,JSON.stringify(r));lastDoc=r;version=r.version;saved=JSON.stringify(state);savedMap=r.mapHash;status();notify('已保存本机候选 v'+version+'，未写入生产')
 };
 if(navigator.locks)await navigator.locks.request(KEY,write);else await write()
 }catch(e){error(e)}finally{$('save').disabled=false}
}
$('save').onclick=save;
async function exportGLB(){
 await renderJob;
 const s=clone(state),b=originalBytes;
 const job=plan({stage:'shading',target:wall.key,inputId:BASE,params:pick(matKeys,s)},{inputId:BASE,allowed:{shading:[wall.key]}});
 const offset=20+new DataView(b.buffer).getUint32(12,true),bin=b.subarray(offset);
 const doc=JSON.parse(new TextDecoder().decode(b.subarray(20,offset)));
 const used=doc.meshes.flatMap(m=>m.primitives).filter(p=>p.material===wall.material);
 must(used.length===1&&doc.meshes[wall.mesh].primitives[wall.primitive]===used[0],'存在共享材质，停止导出');
 const pbr=doc.materials[wall.material].pbrMetallicRoughness;
 if(s.color.toUpperCase()!==init.color)pbr.baseColorFactor=[...new T.Color(job.params.color).toArray(),pbr.baseColorFactor?.[3]??1];
 for(const k of ['roughness','metalness'])if(s[k]!==init[k])pbr[k==='roughness'?'roughnessFactor':'metallicFactor']=job.params[k];
 const json=new TextEncoder().encode(JSON.stringify(doc)),size=Math.ceil(json.length/4)*4;
 const out=new Uint8Array(20+size+bin.length);out.set(b.subarray(0,20));const dv=new DataView(out.buffer);
 dv.setUint32(8,out.length,true);dv.setUint32(12,size,true);out.fill(32,20,20+size);out.set(json,20);out.set(bin,20+size);
 const digest=await hex(out);must(await hex(bin)===await hex(out.subarray(20+size)),'几何或贴图内容发生变化');
 const el=$('exported');if(!el)return;
 el.dataset.digest=digest;el.textContent='GLB SHA-256　'+digest;
 download('facade-'+digest.slice(0,10)+'.glb',new Blob([out],{type:'model/gltf-binary'}))
}
$('history').onclick=async()=>{
 await renderJob.catch(()=>{});const r=lastDoc;
 modal('版本与回执',`<div class="box">${r?'最近保存 v'+r.version+'　'+esc(new Date(r.at).toLocaleString()):'尚未保存候选'}<small>保存仅影响本浏览器和当前地址。跨区共用一份草稿，刷新读取最近保存版本。</small></div>
 ${row('源模型',BASE.slice(0,18)+'…')}${row('候选状态',dirty()?'有未保存调整':'与当前基线一致')}${row('可撤销',past.length+' 步')}${row('运行内核',M.sha.slice(0,12))}
 <p><button class="border" id="exportDoc">导出参数与回执</button> <button class="primary" id="exportGLB">导出主墙试色 GLB</button></p><p class="hint">GLB 只保存当前主墙的颜色与材质，几何调整、后期与位置保留在参数回执。原件未修改。</p><small id="exported"></small>
 <details open><summary>本次编辑回执</summary><pre>${esc(JSON.stringify(receipts,null,2))}</pre></details>`);
 $('exportGLB').onclick=()=>exportGLB().catch(error);
 $('exportDoc').onclick=()=>{const obj=makeRecord();obj.candidateSHA=$('exported').dataset.digest||null;obj.version=version;obj.draft=dirty();delete obj.site;download('gamemaptool.json',new Blob([JSON.stringify(obj,null,2)],{type:'application/json'}))}
};
function select(r){
 if(!ready)return;
 selected=r;region=r.region;showParts();detail();session.redraw()
}
function showParts(){
 $('parts').innerHTML=Object.entries(zones).filter(([k])=>book.counts[k]).map(([k,label])=>`<button class="item part" data-part="${k}" aria-pressed="${k===region}">${icon(k==='wall'?'wall':'lock')}${label}<span class="count">${book.counts[k]}</span></button>`).join('');
 $$('[data-part]').forEach(e=>e.onclick=()=>select(book.slots.find(r=>r.region===e.dataset.part)));
 $('picked').textContent=zones[region];$('pickDesc').textContent=selected.materialName+'　·　'+(selected.editable?'可试色':'受保护')
}
function go(n){
 zone=n;compare=false;focusOnly=false;view=0;
 try{history.replaceState(null,'','#'+modes[n])}catch{}
 $('nav').innerHTML=names.map((name,i)=>`<button data-zone="${i}" ${i===n?'aria-current="page"':''}>${icon(['chart','cube','map','sliders'][i])}${name}</button>`).join('');
 $$('[data-zone]').forEach(e=>e.onclick=()=>go(+e.dataset.zone));
 $('rightTitle').textContent=names[n];$('crumb').textContent=n===2?(metaMap?.name||'独立试放 · 未绑定新图'):book.name;
 $('guide').textContent=n===2?'单击试放　·　滚轮缩放':'拖动旋转　·　滚轮缩放　·　点选部件';
 $('next').textContent=['查看建筑 →','试放到地图 →','优化效果 →','查看回执 →'][n];$('next').onclick=()=>n===3?$('history').click():go(n+1);
 $('tree').classList.remove('open');$('right').classList.remove('open');$('right').scrollTop=0;
 if(n===2&&metaMap)$('mapLabel').textContent=metaMap.name.slice(0,15);
 showParts();syncView();detail();status();frame(n===2?1:0,n===2&&!!metaMap)
}
$('house').onclick=()=>go(1);$('mapLabel').onclick=()=>go(metaMap?2:0);
$('sourceInfo').onclick=()=>go(0);
for(const [btn,id,other] of [['treeBtn','tree','right'],['toolsBtn','right','tree']])$(btn).onclick=()=>{$(other).classList.remove('open');$(id).classList.toggle('open')};
$('middle').addEventListener('pointerdown',()=>{$('tree').classList.remove('open');$('right').classList.remove('open')});
function slider(label,k,min,max,step=.01,unit=''){
 return `<label class="bar">${label}<output>${state[k].toFixed(step===1?0:2)}${unit}</output><input aria-label="${label}" type="range" data-value="${k}" min="${min}" max="${max}" step="${step}" value="${state[k]}"></label>`
}
const btn=(id,title,cl='border wide')=>`<button id="${id}" class="${cl}">${title}</button>`;
const hint=s=>`<p class="hint">${s}</p>`;
function detail(){
 const target=$('detail'),wallInfo=`<div class="box"><strong>${zones[region]}　·　${selected.editable?'允许试色':'受保护'}</strong>${esc(selected.materialName)}<small>${esc(selected.node)}</small></div>`;
 if(zone===0){
 target.innerHTML=`<h3>地图来源</h3>${metaMap?row('文件',metaMap.name)+row('要素数',metaMap.count)+row('范围',metaMap.span.toFixed(1)+' m')+row('指纹',metaMap.hash.slice(0,12)):hint('等待新地图。可以先分析单体，或读取本机的 OSM XML、GeoJSON 文件。')}
 ${btn('loadFile',metaMap?'更换地图':'导入地图','primary wide')}${metaMap?btn('dropMap','移出草稿'):''}
 ${hint('上方导入可预检轮廓。下方核对建筑名单后，可生成一般地图白模。城市配对使用专用程序。')}
 <section><h3>已核对的单体</h3>${row('类型',book.kind)}${row('构件',new Set(book.slots.map(r=>r.partId)).size)}${row('面集',book.slots.length+' 项，保护 '+(book.slots.length-1)+' 项')}${row('主墙三角面',fmt(wall.triangles))}${row('源模型',BASE.slice(0,12))}${btn('white','查看白模外观')}</section>${hint('白模外观只切换本件显示材质，不生成城市规划数据。')}`;
 attachAnalysis(target);
 $('white').onclick=()=>document.querySelector('[data-view="1"]').click();$('loadFile').onclick=()=>$('inMap').click();
 if(metaMap)$('dropMap').onclick=()=>{removeMap();siteData=null;metaMap=null;$('mapLabel').textContent='等待新地图';resetPlacement();go(0)}
 }
 if(zone===1){
 const items=book.slots.filter(s=>s.region===region);
 target.innerHTML=wallInfo+`<section><h3>部件检查</h3><select id="piece" aria-label="面集">${items.map(s=>`<option value="${esc(s.id)}" ${s.id===selected.id?'selected':''}>${esc(s.node+' · '+s.materialName)}</option>`).join('')}</select>
 ${row('面集编号',selected.id)}${row('三角面',fmt(selected.triangles))}${row('原色',selected.originalHex)}${row('几何权限',book.geometry&&selected.editable?'允许调整比例':'锁定')}${btn('isolate',focusOnly?'显示整栋':'仅看这组部件')}
 </section><section><h3>观察机位</h3><div class="switch">${btn('iso','轴测','')}${btn('front','正面','')}${btn('top','俯视','')}</div></section><section>${btn('colorWall','主墙试色','primary wide')}${book.geometry?'':hint('当前构件几何已锁定。')}</section>`;
 $('piece').onchange=e=>select(items.find(r=>String(r.id)===e.target.value));$('isolate').onclick=()=>{focusOnly=!focusOnly;detail();session.redraw()};
 $('iso').onclick=()=>frame();$('front').onclick=()=>frame(2);$('top').onclick=()=>frame(1);
 $('colorWall').onclick=()=>{selected=wall;region='wall';sub=0;go(3)}
 }
 if(zone===2){
 target.innerHTML=`<h3>本机试放</h3><div class="box">${esc(metaMap?.name||'未绑定地图')}<small>${metaMap?'局部米制平面 · 北向上':'1 m 网格 · 不代表正式地块'}</small></div>
 ${hint('单击画布放置单体，或输入位置。只更新当前实例，保留建筑源模型。')}
 ${['x','z'].map((k,i)=>`<label class="row">${i?'南向 Z':'东向 X'} (m)<input style="width:112px" aria-label="${k}" type="number" min="-50000" max="50000" step=".1" id="loc${k}" value="${state[k]}"></label>`).join('')}
 ${slider('旋转角度','yaw',-180,180,1,'°')}
 ${btn('center','定位到建筑')}${btn('plan','查看全图')}${btn('turn','旋转 90°')}<section>${btn('chooseMap','选择新地图')}
 ${hint('本轮没有恢复旧地块。通路、整砖、接地与景观二审须在正式地图上重新核验。')}</section>`;
 for(const k of ['x','z'])$('loc'+k).onchange=e=>{const v=e.target.valueAsNumber;if(Number.isFinite(v)&&Math.abs(v)<=50000)change({[k]:v});else detail()};
 $('center').onclick=()=>frame(1);$('plan').onclick=()=>frame(1,true);$('turn').onclick=()=>change({yaw:state.yaw>90?state.yaw-270:state.yaw+90});$('chooseMap').onclick=()=>$('inMap').click()
 }
 if(zone===3){
 const colors=[{name:'原始主墙',hex:init.color},...book.swatches];
 let html=`<div class="switch">${['材质着色','光影与后期'].map((v,i)=>`<button data-tab="${i}" aria-pressed="${i===sub}">${v}</button>`).join('')}</div>`;
 if(!sub){
 html+=`<section>${wallInfo}</section>`;
 if(!selected.editable)html+=hint('当前面集已保护。仅主墙可创建试色候选。')+btn('returnWall','回到可编辑主墙');
 else html+=`<section><div class="row"><b>主墙色板</b><label class="tone"><input aria-label="自定义色" type="color" id="custom" value="${state.color}">${state.color}</label></div>
 <div class="swatches">${colors.map(s=>`<button style="background:${s.hex}" data-color="${s.hex}" title="${esc(s.name+' '+s.hex)}" aria-label="${esc(s.name)}" aria-pressed="${s.hex===state.color}"></button>`).join('')}</div>
 ${hint(colors.map(c=>esc(c.hex)).join('　'))}</section>
 <section><h3>表面材质</h3>${slider('粗糙度','roughness',0,1)}${slider('金属度','metalness',0,1)}${btn('original','还原主墙')}</section>`
 }else html+=`<section><h3>画风包</h3><select id="style" aria-label="画风包">${styles.map((s,i)=>`<option value="${s}" ${s===state.style?'selected':''}>${styleLabels[i]}</option>`).join('')}</select>
 ${slider('画风强度','styleMix',0,1)}</section><section><h3>后处理</h3>${slider('曝光 EV','exposure',-2,2)}${slider('对比度','contrast',.5,2)}${slider('饱和度','saturation',0,2)}${slider('景深','dof',0,6)}
 ${btn('clearPost','还原后期')}</section>`;
 target.innerHTML=html+`<section>${btn('saveHere','保存本机候选','primary wide')}${hint('调整在四区间同步，原件不变。仅写入当前浏览器，不提交正式工单。')}</section>`;
 $$('[data-tab]').forEach(b=>b.onclick=()=>{sub=+b.dataset.tab;detail()});
 $$('[data-color]').forEach(b=>b.onclick=()=>change({color:b.dataset.color}));
 if($('returnWall'))$('returnWall').onclick=()=>select(wall);
 if($('custom'))$('custom').onchange=e=>change({color:e.target.value.toUpperCase()});
 if($('style'))$('style').onchange=e=>change({style:e.target.value});
 if($('clearPost'))$('clearPost').onclick=()=>change(pick(postKeys,init));
 if($('original'))$('original').onclick=()=>change(pick(matKeys,init));
 $('saveHere').onclick=save
 }
 if(book.geometry&&[1,2].includes(zone)&&selected.editable)target.insertAdjacentHTML('beforeend','<section><h3>主墙比例 · 几何候选</h3>'+geoKeys.map((k,i)=>slider(['宽','高','深'][i],k,.7,1.3)).join('')+'</section>');
 $$('[data-value]').forEach(e=>{e.oninput=()=>{const k=e.dataset.value,v=e.valueAsNumber;e.previousElementSibling.textContent=v.toFixed(k==='yaw'?0:2)+(k==='yaw'?'°':'');change({[k]:v},false)}})
}
