// Portable plans are data. Restore into a new row, never replace a current plan or an approved job.
let archiveTail=Promise.resolve(),archiveNote='';
function archiveStatus(text){
 archiveNote=text;
 if($('archiveMsg'))$('archiveMsg').textContent=text;
}
async function planRequest(action,data){
 const res=await fetch('/api/game-map-tool/plans/'+action,{method:'POST',credentials:'same-origin',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
 const result=await res.json();
 must(res.ok,result.error||'本机备份服务不可用');
 return result;
}
async function bundlePlan(entry,site){
 let model='';
 if(site?.kind==='white'){
  const b=await modelStore(entry.pair.hash);
  must(b instanceof Uint8Array&&await hex(b)===entry.pair.hash,'白模校验失败，请重新加载');
  for(let i=0;i<b.length;i+=24576)model+=btoa(String.fromCharCode(...b.subarray(i,i+24576)));
 }
 return {schema:'gmt.plan/1',base:BASE,registry:M.bookHash,post:M.postHash,entry,site:site||null,model};
}
function queueArchive(entry,site){
 archiveStatus('浏览器已保存，正在备份到本机…');
 archiveTail=archiveTail.then(async()=>{
  const data=await bundlePlan(entry,site);
  const result=await planRequest('save',data);
  must(result.id===await hex(new TextEncoder().encode(JSON.stringify(data))),'备份摘要不符');
  archiveStatus('已备份「'+entry.name+'」第 '+entry.rev+' 版到本机。');
 }).catch(e=>{
  archiveStatus('仅浏览器保存成功，本机备份失败。'+e.message);
  notify(archiveNote,true);
 });
}
let restoringPlan=false;
async function restorePlan(d){
 must(!restoringPlan&&!saving&&!loadingPlan,'当前有其他操作，请稍候');
 restoringPlan=true;
 try{
  must(d?.schema==='gmt.plan/1'&&d.base===BASE&&d.registry===M.bookHash&&d.post===M.postHash,'工作台、建筑或后期版本不匹配');
  const {entry:e,site,model}=d,h=e?.pair?.hash;
  const record={...makeRecord(),site,mapHash:h,state:e?.state};
  checkSnapshot(record);validatePair(e.pair,record);
  must(Number.isSafeInteger(e.rev)&&e.rev>0&&Object.keys(e.state).length===Object.keys(init).length,'方案版本或参数无效');
  const name=validatePlanName(e.name).slice(0,26);
  let n=1,label;
  do{label=name+' · 副本 '+n++}while(planBook.some(p=>p.name===label)||currentName===label);
  if(site){
   must(!M.retired.includes(h)&&!(M.denyName&&new RegExp(M.denyName,'i').test(site.name)),'旧规划已停用');
   const prior=await modelStore(siteKey(h));
   must(!prior||prior.raw===site.raw&&prior.kind===site.kind,'同一地图已有不同记录，请核对来源');
   if(site.kind==='white'){
    must(typeof model==='string'&&model.length<=44739244&&JSON.parse(site.raw).modelSHA===h,'白模信息无效');
    const text=atob(model),bytes=new Uint8Array(text.length);
    for(let i=0;i<text.length;i++)bytes[i]=text.charCodeAt(i);
    must(bytes.length<=33554432&&await hex(bytes)===h&&text.startsWith('glTF'),'白模摘要不符');
    if(!await modelStore(h))await modelStore(h,bytes);
   }else{
    must(!model&&await hex(new TextEncoder().encode(site.raw))===h,'地图摘要不符');
    parseMap(site.raw);
   }
   if(!prior)await modelStore(siteKey(h),site);
  }else must(!model,'未绑定地图的方案不能附带模型');
  if(!await checkpointCurrent())return;
  const id=newPlanId(),row={id,name:label,rev:1,at:new Date().toISOString(),siteName:site?.name||'',pair:e.pair,state:e.state};
  planBook.push(row);
  try{await switchPlan(id)}
  finally{if(currentId!==id)planBook=planBook.filter(p=>p.id!==id)}
 }finally{restoringPlan=false}
}
function showArchiveTools(){
 const div=document.createElement('div');
 div.innerHTML=`<hr><div class="planRow"><button class="border" id="exportPlan">导出方案</button><button class="border" id="importPlan">导入为副本</button><input type="file" accept=".json" hidden id="planFile">${M.planStore?'<button class="border" id="archiveList">本机备份</button>':''}</div><p class="hint" id="archiveMsg"></p><div id="archiveRows"></div>`;
 $('body').append(div);
 $('archiveMsg').textContent=archiveNote||(M.planStore?'保存后备份至本机。恢复会另建副本。':'导出包含地图数据，请妥善保管。');
 const fail=e=>{if($('planError'))$('planError').textContent=e.message;else error(e)};
 $('exportPlan').onclick=async()=>{
  try{
   if(!await checkpointCurrent())return;
   const data=await bundlePlan(planBook.find(p=>p.id===currentId),lastDoc.site);
   const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
   a.download='GameMapTool-'+data.entry.id+'-r'+data.entry.rev+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }catch(e){fail(e)}
 };
 $('importPlan').onclick=()=>$('planFile').click();
 $('planFile').onchange=async event=>{
  const f=event.target.files?.[0];if(!f)return;event.target.value='';
  try{must(f.size<=52428800,'仅支持 50 MB 内的方案');await restorePlan(JSON.parse(await f.text()))}catch(e){fail(e)}
 };
 if(M.planStore)$('archiveList').onclick=async()=>{
  const list=$('archiveRows');list.replaceChildren();
  try{
   await archiveTail;
   const {rows,incomplete}=await planRequest('list',{base:BASE});
   list.textContent=(rows.length?'选择版本恢复为副本':'暂无本机备份')+(incomplete?' · '+incomplete+' 个索引不完整':'');
   for(const row of rows){
    const b=document.createElement('button');b.className='border';b.style.cssText='display:block;width:100%;margin-top:6px';
    b.textContent=row.name+' · 第 '+row.rev+' 版　'+new Date(row.at).toLocaleString();
    b.onclick=async()=>{
     try{b.disabled=true;await restorePlan(await planRequest('read',{base:BASE,id:row.id}))}catch(e){fail(e)}finally{b.disabled=false}
    };
    list.append(b);
   }
  }catch(e){fail(e)}
 };
}
