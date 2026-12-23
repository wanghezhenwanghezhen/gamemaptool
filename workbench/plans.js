// A plan pairs one building revision and one map placement. A link is explicit.
const transferKeys=[...geoKeys,...matKeys],samePlan=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const newPlanId=()=>crypto.randomUUID();
const buildingParams=()=>pick(transferKeys);
let planBook=[],currentId=newPlanId(),currentName='方案 1',activeSide='building',pairState=null,storedSignature='',saving=false,loadingPlan=false;
const emptyPair=()=>({building:buildingParams(),mounted:buildingParams(),linked:buildingParams(),hash:metaMap?.hash||'',pending:false,before:null,flow:null});
function rememberSide(){
 if(!pairState)return;
 pairState[activeSide]=buildingParams();
 if(activeSide==='mounted')pairState.flow=window.gmtFlow?.read()??pairState.flow;
}
let showingPrior=false;
function resetReviewView(){
 if(!showingPrior)return;
 showingPrior=false;apply().catch(error);renderReview();
}
function planEnter(n){
 resetReviewView();
 if(!ready)return;
 if(!pairState)pairState=emptyPair();
 const hash=metaMap?.hash||'', side=hash&&[2,3].includes(n)?'mounted':'building';
 if(pairState.hash!==hash){
  if(activeSide==='building')pairState.building=buildingParams();
  const keep=pairState.building;
  pairState={...emptyPair(),building:keep,mounted:clone(keep),linked:clone(keep)};
  window.gmtFlow?.restore(null);
  past=[];future=[];
 }else rememberSide();
 const desired=pairState[side];
 if(side!==activeSide||!samePlan(desired,buildingParams())){
  if(metaMap){past=[];future=[]}
  const redraw=!samePlan(desired,buildingParams());
  state={...state,...desired};if(redraw)apply().catch(error);
 }
 activeSide=side;
 if(side==='mounted')window.gmtFlow?.restore(pairState.flow);
}
function planSignature(){
 if(!pairState)return '';
 rememberSide();
 return JSON.stringify([pairState,pick([...postKeys,'packFx','x','z','yaw']),metaMap?.hash||'']);
}
function planDirty(){
 return pairState?planSignature()!==storedSignature:JSON.stringify(state)!==saved||savedMap!==(metaMap?.hash||'');
}
function planBadge(){
 if(!$('planMenu'))return;
 $('planName').textContent=currentName;
 const label=dirty()?'未保存':pairState?.before?'待审核':pairState?.pending?'待同步':version?'已保存':'草稿';
 $('planState').textContent=label;
 $('planMenu').title=currentName+' · '+label+' · 查看或切换方案';
 $('planAlert').hidden=pairState?.before?[2,3].includes(zone):!pairState?.pending;
 $('planAlert').textContent=pairState?.before?'审核地图变化':'查看同步请求';
}
const validatePlanName=name=>{
 must(typeof name==='string'&&name.trim().length>0&&name.trim().length<=36&&!/[\u0000-\u001f]/.test(name),'方案名请填写 1 至 36 个字符');
 return name.trim();
};
function validatePair(p,r){
 must(p&&p.hash===r.mapHash&&typeof p.pending==='boolean','方案地图版本不一致');
 for(const set of [p.building,p.mounted,p.linked,...(p.before?[p.before.mounted,p.before.linked]:[])]){
  must(set&&Object.keys(set).length===transferKeys.length&&transferKeys.every(k=>Object.hasOwn(set,k)),'方案的建筑参数不完整');
  checkSnapshot({...r,state:{...r.state,...set}});
 }
}
function initPlans(r){
 if(r?.plans){
  const {active,rows}=r.plans;
  must(Array.isArray(rows)&&rows.length>0&&new Set(rows.map(p=>p.id)).size===rows.length,'方案索引异常');
  for(const p of rows){
   must(p&&p.pair&&typeof p.pair.hash==='string'&&typeof p.id==='string'&&validatePlanName(p.name)===p.name&&Number.isSafeInteger(p.rev)&&p.rev>=1,'方案记录无效');
  }
  const entry=rows.find(p=>p.id===active);must(entry,'未找到当前方案');
  validatePair(entry.pair,r);planBook=clone(rows);currentName=entry.name;currentId=active;
  pairState=clone(entry.pair);state={...state,...pairState.building};
 }else pairState=emptyPair();
 activeSide='building';
 storedSignature=planSignature();
}
function siteKey(hash){return 'site:'+BASE+':'+hash}
function describePlan(item){
 return item.pair.before?'待审核':item.pair.pending?'待同步':item.pair.hash?'已保存 · 已绑定地图':'已保存 · 仅建筑';
}
async function persistPlan({name=currentName,id=currentId,quiet=false}={}){
 if(!ready||saving||loadingPlan)return false;
 resetReviewView();saving=true;$('save').disabled=true;
 try{
  const write=async()=>{
   await renderJob;
   const pinned=metaMap?.hash||'';
   name=validatePlanName(name);
   must(!planBook.some(p=>p.id!==id&&p.name===name),'已有同名方案，请使用其他名称');
   rememberSide();
   if(siteData)await modelStore(siteKey(metaMap.hash),clone(siteData));
   await renderJob;
   must((metaMap?.hash||'')===pinned,'保存期间切换了地图，请重新保存。');
   const latest=safeRead();
   must((latest?.version??0)===version,'已存在更新方案，拒绝覆盖。请刷新后再改。');
   if(latest)checkSnapshot(latest);
   rememberSide();
   const r=makeRecord(),next=clone(pairState);
   next.pending=!!next.hash&&!samePlan(next.linked,next.building);
   validatePair(next,r);checkSnapshot(r);
   const prior=planBook.find(x=>x.id===id);
   const entry={id,name,rev:(prior?.rev||0)+1,at:r.at,siteName:siteData?.name||'',pair:next,state:clone(r.state)};
   const rows=planBook.map(x=>x.id===id?entry:x);
   if(!prior)rows.push(entry);
   r.plans={active:id,rows};
   localStorage.setItem(KEY,JSON.stringify(r));
   currentId=id;currentName=name;planBook=rows;pairState=clone(next);
   version=r.version;lastDoc=r;saved=JSON.stringify(state);savedMap=r.mapHash;
   storedSignature=planSignature();status();
   if(!quiet)notify('已保存「'+name+'」第 '+entry.rev+' 版');
   if(M.planStore)queueArchive(entry,r.site);
   return true;
  };
  return navigator.locks?await navigator.locks.request(KEY,write):await write();
 }catch(e){
  const message=e.name==='QuotaExceededError'?'本机存储空间不足，未覆盖已保存方案。':e.message;
  notify(message,true);if($('planError'))$('planError').textContent=message;return false;
 }finally{saving=false;$('save').disabled=false}
}
async function save(){
 const ok=await persistPlan();
 if(ok&&pairState.pending&&!pairState.before)showLink();
 return ok;
}
$('save').onclick=save;
function showLink(){
 if(pairState.before)return showReview();
 if(!pairState.pending)return;
 const fields={width:'宽度',depth:'进深',height:'高度',color:'主墙颜色',roughness:'粗糙度',metalness:'金属度'};
 const changed=transferKeys.filter(k=>pairState.building[k]!==pairState.linked[k]);
 modal('更新关联地图方案',`<strong>「${esc(currentName)}」的建筑修改已保存</strong><p>地图 · ${esc(metaMap.name)}</p>${changed.map(k=>row(fields[k],pairState.mounted[k]+' → '+pairState.building[k])).join('')}<p>确认后仅更新对应地图中的当前建筑，保留其他参数和原位置。受影响的流程需要重新核对。你可以对照后再决定保留或还原。</p><div class="planRow"><button id="skipSync" class="border">暂不同步</button><button id="syncPlan" class="primary">同步到地图方案</button></div><p id="planError" role="alert"></p>`);
 $('skipSync').onclick=()=>$('dlg').close();
 $('syncPlan').onclick=async()=>{
  if(saving)return;
  if(dirty()){notify('有新修改，请先保存当前方案',true);$('dlg').close();return}
  $('dlg').close();go(2);rememberSide();
  const prior=clone(pairState);
  pairState.before={mounted:clone(pairState.mounted),linked:clone(pairState.linked),flow:clone(pairState.flow)};
  for(const k of changed)pairState.mounted[k]=pairState.building[k];
  pairState.linked=clone(pairState.building);pairState.pending=false;
  state={...state,...pairState.mounted};past=[];future=[];
  window.gmtFlow?.restore(pairState.flow);
  try{await apply()}catch(e){await revertPair(prior);error(e);return}
  if(!await persistPlan({quiet:true})){await revertPair(prior);renderReview();return}
  go(2);frame(0);notify('地图已更新，查看变化后请审核');
 };
}
async function revertPair(p){
 pairState=p;state={...state,...p[activeSide]};window.gmtFlow?.restore(p.flow);await apply();detail();status();
}
function renderReview(){
 $('mapReview')?.remove();
 $('compare').hidden=!!pairState?.before&&[2,3].includes(zone);
 if(!pairState?.before||![2,3].includes(zone))return;
 const bar=document.createElement('div');bar.id='mapReview';
 bar.innerHTML='<b>地图效果待审核</b><button class="border" id="reviewCompare">看修改前</button><button class="border" id="reviewReject">还原</button><button class="primary" id="reviewKeep">确认保留</button>';
 $('stage').append(bar);
 showingPrior=false;
 $('reviewCompare').onclick=async e=>{
  showingPrior=!showingPrior;
  const p=showingPrior?pairState.before.mounted:pairState.mounted;
  const el=e.target;el.disabled=true;$('reviewKeep').disabled=true;
  compare=false;view=0;focusOnly=false;syncView();
  try{await apply(null,{...state,...p})}catch(err){resetReviewView();error(err);return}
  if(!el.isConnected)return;el.disabled=false;e.target.textContent=showingPrior?'看修改后':'看修改前';
  $('reviewKeep').disabled=showingPrior;
 };
 $('reviewKeep').onclick=()=>resolveReview(true);
 $('reviewReject').onclick=()=>resolveReview(false);
}
function showReview(){resetReviewView();if(![2,3].includes(zone))go(2);frame(0);renderReview();notify('请在画面上方对照并审核地图效果')}
async function resolveReview(keep){
 if(saving||!pairState.before)return;
 rememberSide();
 const prior=clone(pairState),old=pairState.before;
 if(!keep){
  pairState.mounted=old.mounted;pairState.linked=old.linked;pairState.flow=old.flow;
  state={...state,...old.mounted};window.gmtFlow?.restore(old.flow);
 }
 pairState.before=null;
 state={...state,...pairState.mounted};past=[];future=[];await apply();
 if(!await persistPlan({quiet:true})){await revertPair(prior);renderReview();return}
 renderReview();detail();notify(keep?'已保留本机地图修改':'地图已还原，已保存的建筑版本仍保留');
}
$('planAlert').onclick=()=>pairState?.before?showReview():showLink();


async function checkpointCurrent(){
 if(saving||loadingPlan||analysisDraft.busy)return false;
 if(!version||dirty())return persistPlan({quiet:true});
 if(safeRead()?.version!==version){notify('其他窗口已更新，拒绝覆盖。请刷新后再改。',true);return false}
 return true;
}
async function switchPlan(id){
 if(id===currentId){$('dlg').close();return}
 if(!await checkpointCurrent())return;
 const item=planBook.find(p=>p.id===id);if(!item)return;
 const oldPlan=clone(lastDoc);
 loadingPlan=true;
 async function activate(entry,site){
  if(site)await readMap(site,entry.pair.hash);
  else{removeMap();siteData=null;metaMap=null;$('mapLabel').textContent='等待新地图'}
  Object.assign(analysisDraft,{busy:'',review:null,output:null,message:''});
  state=clone(entry.state);past=[];future=[];selected=wall;region='wall';sub=0;
  pairState=clone(entry.pair);currentId=entry.id;currentName=entry.name;
  activeSide=metaMap&&[2,3].includes(zone)?'mounted':'building';
  state={...state,...pairState[activeSide]};
  if(activeSide==='mounted')window.gmtFlow?.restore(pairState.flow);
  await apply();go(zone);
 }
 try{
  const site=item.pair.hash?await modelStore(siteKey(item.pair.hash)):null;
  const record={...oldPlan,site,mapHash:item.pair.hash,state:item.state};
  checkSnapshot(record);validatePair(item.pair,record);
  await activate(item,site);
  const write=()=>{
   must(safeRead()?.version===version,'其他窗口已更新，拒绝覆盖');
   const r=makeRecord();r.plans={active:id,rows:planBook};checkSnapshot(r);
   localStorage.setItem(KEY,JSON.stringify(r));lastDoc=r;version=r.version;saved=JSON.stringify(state);savedMap=r.mapHash;
   storedSignature=planSignature();status();
  };
  if(navigator.locks)await navigator.locks.request(KEY,write);else write();
  $('dlg').close();notify('已切换至「'+currentName+'」');
 }catch(e){
  await activate(oldPlan.plans.rows.find(p=>p.id===oldPlan.plans.active),oldPlan.site);
  status();if($('planError'))$('planError').textContent=e.message;else error(e)
 }finally{loadingPlan=false}
}
function namePlan(copy){
 const suggestions=planBook.map(p=>p.name).concat(currentName);
 let i=1;while(suggestions.includes('方案 '+i))i++;
 modal(copy?'新增方案':'重命名当前方案',`<form id="planForm"><label for="planInput">方案名称</label><input id="planInput" maxlength="36" required autocomplete="off" value="${esc(copy?'方案 '+i:currentName)}"><p>${copy?'先保存当前方案，再复制建筑、地图和流程进度。此后的修改彼此独立。':'名称同时用于建筑和关联地图。'}</p><div class="planRow"><button type="button" id="cancelName" class="border">取消</button><button id="createPlan" class="primary">${copy?'保存并新增':'保存名称'}</button></div><p role="alert" id="planError"></p></form>`);
 $('cancelName').onclick=()=>$('dlg').close();
 $('planForm').onsubmit=async e=>{
  e.preventDefault();if(saving||loadingPlan)return;
  try{
   const name=validatePlanName($('planInput').value);
   must(!copy||currentName!==name,'请输入新的方案名');
   must(!planBook.some(p=>p.name===name&&(copy||p.id!==currentId)),'已有同名方案');
   if(copy&&!await checkpointCurrent())return;
   const id=copy?newPlanId():currentId;
   if(await persistPlan({id,name})){
    if(copy){past=[];future=[];status()}
    $('dlg').close();if(pairState.pending&&!pairState.before)showLink();
   }
  }catch(e){if($('planError'))$('planError').textContent=e.message}
 };
 $('planInput').select();
}
$('addPlan').onclick=()=>namePlan(true);
$('planMenu').onclick=()=>{
 const rows=planBook.length?planBook:[{id:currentId,name:currentName,pair:pairState,rev:0}];
 modal('项目方案',`<p class="hint">切换前自动保存当前方案。每个方案分别保存建筑、地图和流程进度。</p><div id="planRows"></div><p role="alert" id="planError"></p><div class="planRow"><button class="border" id="renamePlan">重命名</button><button id="copyPlan" class="primary">新增方案</button></div>`);
 for(const item of rows){
  const el=document.createElement('button'),active=item.id===currentId;
  el.dataset.plan=item.id;el.setAttribute('aria-pressed',String(active));
  el.innerHTML='<strong>'+esc(item.name)+'</strong><span>'+esc(active&&dirty()?'未保存':item.rev?describePlan(item):'草稿')+'</span><small>'+esc(item.siteName||'未绑定地图')+'　·　第 '+item.rev+' 版'+(item.at?'　'+esc(new Date(item.at).toLocaleString()):'')+'</small>';
  el.onclick=()=>switchPlan(item.id).catch(error);$('planRows').append(el);
 }
 showArchiveTools();
 $('renamePlan').onclick=()=>namePlan(false);$('copyPlan').onclick=()=>namePlan(true)
};
document.addEventListener('gmt-flow-change',()=>{if(ready)status()});
