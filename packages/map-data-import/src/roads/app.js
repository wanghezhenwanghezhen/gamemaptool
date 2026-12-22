'use strict';
(()=>{
const $=id=>document.getElementById(id),text=(id,str)=>$(id).textContent=str;
const fmt=n=>Number(n).toLocaleString('en-US',{maximumFractionDigits:2}),wait=()=>new Promise(r=>setTimeout(r,35));
const sourceLabels={height:'OSM 标注',levels:'楼层推算',placeholder:'占位高度'};
let network='full',grades={full:'all',main:'main'},review=null,failures=[],initialView,legacyScale=false,autoFilter=false,g,initial,locked=false,timer,defer;
const view=viewport($('view'),i=>{details(i);if(i>=0)$('right').scrollTop=$('right').scrollHeight});
const v=view.state;
function toast(s){clearTimeout(timer);text('toast',s);$('toast').hidden=false;timer=setTimeout(()=>$('toast').hidden=true,5000)}
function rows(id,entries){
 const el=$(id);el.replaceChildren();
 for(const [key,value] of entries){
  const line=document.createElement('div'),b=document.createElement('b');line.className='row';b.textContent=value;
  line.append(key,b);el.append(line)
 }
}
function para(id,msg){const p=document.createElement('p');p.textContent=msg;$(id).append(p)}
function info(title,entries,notes){
 document.querySelector('dialog').classList.remove('audit');text('dialogTitle',title);rows('body',entries);notes.forEach(n=>para('body',n));document.querySelector('dialog').showModal()
}
function details(i){
 const b=g?.buildings[i];
 if(!b){
  $('details').replaceChildren();
  para('details',g?.s.original?'按地块矩形预览。原文件没有 OSM 几何时，无法恢复真实轮廓。':'点击白模查看尺寸，或输入名称定位。');
  if(g&&!g.s.original&&!$('search').value)list(g.buildings.map((b,i)=>b.name&&b.landmark?i:-1).filter(i=>i>=0).slice(0,4));
  return
 }
 if(!$('search').value)$('results').replaceChildren();
 const k=g.opt.scale;
 rows('details',[['来源',b.kind==='place'?'v7 地块':b.id],['地标依据',b.landmark||'非地标'],['高度依据',b.placeholder&&b.kind==='place'?'旧版占位':sourceLabels[b.src]],['底 / 顶高',fmt(b.base)+' / '+fmt(b.top)+' m'],['东西 × 南北',fmt(b.w)+' × '+fmt(b.h)+' m'],['净占地',fmt(b.area/(k*k))+' 平方格'],['平面格数',fmt(b.w/k)+' × '+fmt(b.h/k)],['体高',fmt((b.top-b.base)/k)+' 格'],['投影压路',b.overlap?'是 · 保留原位':'否'],...(typeof b.overRoad==='string'?[['相交道路示例',b.overRoad]]:[])]);
 const h=document.createElement('h3');h.textContent=b.name||'未命名建筑';$('details').prepend(h);
 const btn=document.createElement('button');btn.className='wide';btn.textContent='居中查看';btn.onclick=()=>view.focus(i);$('details').append(btn)
}
function locate(i){
 $('search').value='';$('search').blur();$('results').replaceChildren();v.models=$('models').checked=true;
 view.focus(i);details(i);$('right').scrollTop=$('right').scrollHeight
}
function list(indices){
 $('results').replaceChildren();
 for(const i of indices){
  const b=g.buildings[i],btn=document.createElement('button');btn.textContent=(b.name||'未命名')+(b.kind==='place'?'':' · '+b.id);btn.onclick=()=>locate(i);$('results').append(btn)
 }
}
$('search').oninput=()=>{
 if(!g)return;
 const query=$('search').value.trim().toLowerCase(),ids=[];
 if(query)for(let i=0;i<g.buildings.length&&ids.length<8;i++){
  const b=g.buildings[i];if((b.name+' '+b.id).toLowerCase().includes(query))ids.push(i)
 }
 list(ids);if(query&&!ids.length)para('results','没有找到匹配的建筑')
};
$('search').onkeydown=e=>{if(e.key==='Enter')$('results').querySelector('button')?.click()};
function roadVersion(next){
 if(!g||locked||g.s.original||network===next)return;
 grades[network]=g.opt.mode;
 network=next;
 $('mode').value=grades[next];recalc()
}
$('entire').onclick=()=>roadVersion('full');
$('major').onclick=()=>roadVersion('main');
$('snap').onchange=recalc;
function areaCaption(){
 const a=+$('minArea').value,k=legacyScale?g.opt.scale:+$('scale').value;
 text('areaV',a?a+' 平方格':'关闭');
 text('cutoff',g?.buildings.length===0&&a?'当前无体块，请降低门槛。':a?'过滤净占地小于 '+fmt(a*k*k)+' m² 的建筑体块。':'保留所有体块。向右拖动过滤小建筑。')
}
$('noFilter').onclick=()=>{autoFilter=false;$('minArea').value=0;recalc()};
function changeScale(){
 legacyScale=false
 if(autoFilter){$('minArea').value=Grid.defaults.minArea;autoFilter=false}
}
function options(){
 legacyScale=g.opt.scale<10||!Number.isInteger(g.opt.scale);
 $('minArea').max=Math.max(4,g.opt.minArea);
 text('areaMax',$('minArea').max+' 平方格');
 text('scaleNote',legacyScale?'原图 '+g.opt.scale+' 米/格。调整后使用 10–200 米/格。':'调节时固定镜头。点「全图」重新适配。');
 for(const id of ['scale','floor','fallback','mode','minArea'])$(id).value=g.opt[id];
 $('meters').placeholder=legacyScale?'原图':'10';
 $('meters').value=legacyScale?'':g.opt.scale;
 areaCaption();$('empty').hidden=!!g.buildings.length||!g.counts.filtered;
 text('remain','保留 '+fmt(g.buildings.length)+'　过滤 '+fmt(g.counts.filtered));
 text('floorV',g.opt.floor+' m');text('fallbackV',g.opt.fallback+' m');
 $('mode').disabled=$('floor').disabled=!!g.s.original;
 network=g.opt.network;grades[network]=g.opt.mode;
 const scope=g.s.roadScope||'all',main=network==='main';
 for(const item of $('mode').options)item.disabled=Grid.order.indexOf(item.value)<Math.max(Grid.order.indexOf(scope),main?3:0);
 $('entire').disabled=$('major').disabled=!!g.s.original;
 for(const [id,active] of [['entire',!main],['major',main]]){
  $(id).classList.toggle('active',active&&!g.s.original);$(id).setAttribute('aria-pressed',String(active&&!g.s.original))
 }
 $('snapRow').hidden=main||!!g.s.original||!!g.opt.oldGrid;
 $('snap').checked=g.opt.snap;
 text('roadNote',g.s.original?'普通 v7 没有道路分级，按原图路块显示。':fmt(g.activeRoads.length)+' 条道路线'+(scope==='all'?' · 分级独立保存':' · 文件只含部分等级'));
 text('rule',g.s.original?'按原图 1 格 = 1 米读取。优先沿用描述中的占位高度。':'优先采用 OSM 高度，其次按楼层推算。压路建筑保留原位。')
}
function roadLegend(){
 const visible=!g.s.original,counts=Array(6).fill(0);
 $('gradeLegend').hidden=!visible;
 if(!visible)return;
 for(const r of g.activeRoads)counts[r.rank]++;
 $('colorBox').hidden=false;
 $('colorRoad').checked=!!v.colorRoad;
 const list=$('gradeRows');list.replaceChildren();
 for(let i=5;i>=0;i--){
  const row=document.createElement('div');row.className='grade';
  if(v.colorRoad){const bar=document.createElement('span');bar.style.background=Grid.colors[i];row.append(bar)}
  const num=document.createElement('b');num.textContent=fmt(counts[i]);
  row.append(Grid.gradeNames[i],num);list.append(row)
 }
 text('gradeNote',g.exact?'按 OSM 类型、路名及相连匝道推定。':'路块交叠处显示最高等级。数量按入选中心线统计。');
 text('roadOrigin','人工核定 '+fmt(g.counts.reviewed)+' · 路宽标注 '+fmt(g.counts.tag)+' · 车道推算 '+fmt(g.counts.lanes)+' · 等级估宽 '+fmt(g.counts.estimated))
}
$('colorRoad').onchange=()=>{v.colorRoad=$('colorRoad').checked;roadLegend();view.schedule()};
function refresh(){
 const {s,opt,counts,width,height,tiles,buildings}=g,k=opt.scale;
 options();
 $('sendRoads').hidden=!s.inputSha256||!s.offsetM;
 text('title',s.title);$('title').title=s.title;text('status',s.format);
 text('roadSize',g.fixed?'5 × 5 格':g.exact?'米制等比':'0.5 格');
 text('tileInfo',g.fixed?'每块对应 '+fmt(k*5)+' × '+fmt(k*5)+' 米。':g.exact?'建筑与道路同比例。纯 JSON 路面按半格取整。':'路宽就近取到半格，最窄 0.5 格。');
 roadLegend();
 const title=s.original?'原图路块':network==='main'?'仅主路':'完整路网';
 const roadStats=g.exact?[['道路线',fmt(g.activeRoads.length)],['标注 / 估算路宽',fmt(counts.tag+counts.reviewed)+' / '+fmt(counts.lanes+counts.estimated)]]:[[g.fixed?'道路块':'半格路面单元',fmt(tiles.size)],['路面占比',fmt(tiles.size/g.n/g.m*100)+'%']];
 rows('summary',[['路网版本',title],['地图尺寸',fmt(width)+' × '+fmt(height)+' 格'],['原始范围',fmt(s.width/1000)+' × '+fmt(s.depth/1000)+' km'],...roadStats]);
 text('total','建筑体块 · '+fmt(buildings.length)+' 个');
 rows('stats',[['OSM 标注高度',fmt(counts.height)],['按楼层推算',fmt(counts.levels)],['占位高度',fmt(counts.placeholder)],['地标 / 非地标',fmt(counts.landmarks)+' / '+fmt(buildings.length-counts.landmarks)],['投影压路',fmt(counts.overlap)]]);
 $('over').disabled=!counts.overlap;
 text('foot',width+' × '+height+' 格　·　1 格 = '+k+' 米');
 text('credit',s.original?'本地 v7 JSON':'© OpenStreetMap contributors · ODbL');
 details(v.selected);landmarkList()
}
function apply(next,fresh=false,workspace=null){
 if(review)endReview();
 const selected=fresh?null:g?.buildings[v.selected];
 view.update(next);g=next;
 v.selected=selected?g.buildings.findIndex(b=>b.id===selected.id):-1;
 if(selected&&v.selected<0)toast('选中的体块低于占地门槛，已过滤');
 if(!fresh&&$('search').value)$('search').oninput();

 if(fresh){
  const min=Grid.order.indexOf(g.s.roadScope||'all');
  grades={full:Grid.order[min],main:Grid.order[Math.max(min,3)]};
  for(const key of ['full','main'])if(Grid.order.indexOf(workspace?.grades?.[key])>=Math.max(min,key==='main'?3:0))grades[key]=workspace.grades[key];
  network=g.opt.network;initialView=workspace;initial={...next.opt};autoFilter=!!next.opt.legacy;v.selected=-1;v.angle=45;v.pitch=35.264;v.mark=false;
  v.colorRoad=v.names=v.roads=v.models=v.grid=true;
  v.land=false;syncLayers();
  $('search').value='';$('results').replaceChildren();$('pitch').value=35;
  $('left').scrollTop=$('right').scrollTop=0;setMode(false);if(workspace?.camera?.state)restoreView(workspace.camera)
 }
 refresh()
}
function recalc(){
 clearTimeout(defer);defer=0;
 if(!g||locked)return;
 const opt={network,snap:$('snap').checked,oldGrid:!!g.opt.oldGrid&&legacyScale,minArea:+$('minArea').value,scale:legacyScale?g.opt.scale:+$('scale').value,legacy:autoFilter,floor:+$('floor').value,fallback:+$('fallback').value,mode:$('mode').value};
 if(Object.keys(opt).every(k=>['legacy','oldGrid'].includes(k)?!!g.opt[k]===opt[k]:g.opt[k]===opt[k]))return;
 const refit=g.opt.scale<10&&opt.scale>=10;
 try{apply(Grid.build(g.s,opt));if(refit)view.reset();text('status','已调整')}
 catch(e){failures.push('调整失败 · '+e.message);options();toast(e.message)}
}
for(const id of ['scale','floor','fallback','mode','minArea']){
 $(id).oninput=()=>{
  if(id==='scale')changeScale();
  if(id==='minArea')autoFilter=false;
  areaCaption();if(!legacyScale)$('meters').value=$('scale').value;text('floorV',$('floor').value+' m');text('fallbackV',$('fallback').value+' m');
  if(!defer)defer=setTimeout(recalc,65)
 };
 $(id).onchange=()=>{if(id==='scale')changeScale();recalc()}
}
$('meters').onchange=()=>{if(!$('meters').value||!$('meters').checkValidity()){options();toast('请输入 10 至 200 之间的整数');return}changeScale();$('scale').value=$('meters').value;recalc()};
$('reset').onclick=()=>{if(g&&!locked)apply(Grid.build(g.s,initial),true,initialView)};
$('scale').onpointerup=()=>{if(legacyScale){changeScale();recalc()}};
function setMode(flat){
 v.flat=flat;
 for(const id of ['flat','iso']){
  const active=(id==='flat')===flat;
  $(id).classList.toggle('on',active);$(id).setAttribute('aria-pressed',String(active))
 }
 $('pitch').disabled=$('ccw').disabled=$('cw').disabled=flat;
 $('view').querySelector('.tip').textContent=flat?'上北下南 · 左键平移 · 滚轮缩放':'左键平移 · 右键旋转 · 滚轮缩放';
 view.syncAngles();
 text('footerTitle',flat?'网格平面':'白模检查');view.reset()
}
$('flat').onclick=()=>setMode(true);
$('iso').onclick=()=>setMode(false);
$('fit').onclick=view.reset;$('plus').onclick=()=>view.zoom(1.4);$('minus').onclick=()=>view.zoom(1/1.4);
$('pitch').oninput=()=>view.orbit(v.angle,+$('pitch').value);
for(const [id,delta] of [['ccw',-90],['cw',90]])$(id).onclick=()=>view.orbit(v.angle+delta,v.pitch);
const layers=['names','roads','grid','models','mark','land'];
function uniqueBuildings(isLand){
 return new Set(g.buildings.filter(b=>!!b.landmark===isLand).map(b=>b.group?'g'+b.group:b.id)).size
}
function landmarkList(){
 $('landPanel').hidden=!v.land;
 const list=$('landList');list.replaceChildren();
 if(!v.land)return;
 const rows=new Map();
 g.buildings.forEach((b,i)=>{
  if(!b.landmark)return;
  const key=b.group?'g'+b.group:b.id,old=rows.get(key);
  const prev=g.buildings[old];
  if(!prev||(!prev.name&&b.name)||!!b.name===!!prev.name&&b.area>prev.area)rows.set(key,i)
 });
 if(!rows.size)para('landList','当前没有地标体块');
 for(const i of rows.values()){
  const b=g.buildings[i],btn=document.createElement('button');btn.textContent=b.name||b.id;btn.title=(b.name||b.id)+' · '+b.landmark;
  btn.onclick=()=>{if(review)endReview();locate(i)};list.append(btn)
 }
}
function syncLayers(){
 for(const id of layers)$(id).checked=v[id];
 landmarkList()
}
function restoreView(snap){
 setMode(!!snap.state.flat);view.restore(snap);syncLayers();roadLegend();details(v.selected)
}
function goOver(step){
 if(!review)return;
 const r=review;r.pos=(r.pos+step+r.matches.length)%r.matches.length;
 text('reviewCount',fmt(r.pos+1)+' / '+fmt(r.matches.length));
 v.mark=$('mark').checked=true;v.roads=$('roads').checked=true;
 locate(r.matches[r.pos])
}
function startReview(index){
 if(!g?.counts.overlap)return;
 const matches=g.buildings.map((b,i)=>b.overlap?i:-1).filter(i=>i>=0);
 review={saved:view.snapshot(),matches,pos:Math.max(0,matches.indexOf(index)),search:$('search').value,scroll:$('right').scrollTop};
 $('review').hidden=false;$('over').classList.add('on');text('over','退出压路检查并复原');goOver(0)
}
function endReview(){
 if(!review)return;
 const r=review;review=null;$('review').hidden=true;$('over').classList.remove('on');text('over','查看压路建筑');
 $('search').value=r.search;restoreView(r.saved);if(r.search)$('search').oninput();$('right').scrollTop=r.scroll
}
for(const id of layers)$(id).onchange=()=>{
 const checked=$(id).checked;
 if(review&&id==='mark'){endReview();return}
 v[id]=checked;
 if(id==='land'){if(checked)v.models=$('models').checked=true;landmarkList()}
 view.schedule()
};
$('over').onclick=()=>review?endReview():startReview();
$('restore').onclick=endReview;$('nextOver').onclick=()=>goOver(1);$('backOver').onclick=()=>goOver(-1);
function fullscreen(active){
  const anchor=active?$('full'):$('file');
  if($('steps').parentNode!==anchor.parentNode)anchor.before($('steps'));
 document.body.classList.toggle('focus',active);
 text('full',active?'退出全屏':'全屏查看')
}
$('full').onclick=async()=>{
 if(document.body.classList.contains('focus')){
  fullscreen(false);
  if(document.fullscreenElement)await document.exitFullscreen().catch(()=>{});
 }else{
  fullscreen(true);
  try{await document.documentElement.requestFullscreen()}catch{toast('浏览器未允许系统全屏，已切换为整窗查看')}
 }
};
document.addEventListener('fullscreenchange',()=>fullscreen(!!document.fullscreenElement));
$('studio').onclick=()=>{fullscreen(false);view.reset()};

document.addEventListener('keydown',e=>{
 if(document.querySelector('dialog').open)return;
 if(e.key==='Escape'){
  if(review)endReview();else if(document.body.classList.contains('focus'))$('full').click();
  else {v.selected=-1;details(-1);view.schedule()}
 }
 if(e.target!==$('overlay'))return;
 if(['+','='].includes(e.key))view.zoom(1.4);
 if(e.key==='-')view.zoom(1/1.4);
 if(e.key.startsWith('Arrow')){
  e.preventDefault();v.x+=({ArrowRight:-35,ArrowLeft:35}[e.key]||0);v.y+=({ArrowUp:35,ArrowDown:-35}[e.key]||0);view.schedule()
 }
});
function audit(){
 if(!g)return;
 const {s,counts:c,buildings:bs,activeRoads:roads}=g,t=s.stats||{},raw=!!s.original;
 const body=$('body'),dialog=document.querySelector('dialog');dialog.classList.add('audit');
 text('dialogTitle','数据核查');body.replaceChildren();
 function el(tag,label,parent=body){const e=document.createElement(tag);if(label!==undefined)e.textContent=label;parent.append(e);return e}
 function metrics(title,items){
  el('h3',title);const panel=el('div');panel.className='auditGrid';
  for(const [key,val] of items){const r=el('div',key,panel);r.className='row';el('b',typeof val==='number'?fmt(val):val,r)}
 }
 const categories=[];
 function group(title,items,canVisit=false){
  categories.push({title,items,canVisit});return [title,items.length]
 }
 const indices=bs.map((_,i)=>i),filter=(title,test)=>group(title,indices.filter(i=>test(bs[i])),true);
 const stat=x=>Number.isFinite(x)?fmt(x):'未记录';
 const source=raw?[]:[['节点数',stat(t.nodes)],['线 / 关系',stat(t.ways)+' / '+stat(t.relations)],['分部替代外框',stat(t.outlines)],['源道路线',s.roads.length]];
 metrics('当前地图',[['数据来源',s.format],['坐标系',s.crs],['范围（米）',fmt(s.width)+' × '+fmt(s.depth)],['渲染',view.engine],...source,
 ['当前体块',bs.length],['按面积过滤',c.filtered],['地标体块',c.landmarks],['非地标体块',bs.length-c.landmarks],
 ['地标建筑（合并分部）',uniqueBuildings(true)],['非地标建筑（合并分部）',uniqueBuildings(false)],
 ['建筑分部',c.part],['有高度标注',c.height],['道路分级',raw?'原图':Grid.modes[g.opt.mode]],['当前道路线',raw?'无中心线':roads.length]]);
 const checks=[filter('压路建筑体块',b=>b.overlap),filter('缺少高度标注',b=>b.src!=='height'),filter('其中按楼层估算',b=>b.src==='levels'),filter('其中使用占位',b=>b.src==='placeholder'),filter('缺少建筑名称',b=>!b.name),filter('地标缺名称',b=>b.landmark&&!b.name),group('零面积轮廓',g.invalidIds)];
 if(!raw){
  if(t.crossings)for(const [id,label] of Object.entries({'different-levels':'不同层投影相交','surface-unlinked':'地面交叉无共用节点',uncertain:'层位待核'}))checks.push(group(label,t.crossings.crossings.filter(x=>x.kind===id).map(x=>x.a+' × '+x.b)));
  if(t.excluded)checks.push(['未纳入的道路面',t.excluded['highway-area']||0],['规划、在建或废弃',t.excluded['inactive-highway']||0]);
  if(t.missing!=null)checks.push(['缺引用',t.missing],['未闭合轮廓',t.open],['异常环',t.invalid]);
  checks.push(group('源几何问题',(Array.isArray(t.issues)?t.issues:[]).map(a=>Array.isArray(a)?a.join(' · '):String(a))));
  const basis={review:'人工核定','trunk-name':'干线路名','connected-trunk-link':'连接快速路的匝道',highway:'道路类型','expressway=yes':'快速路标记'};
  const desc=r=>(r.name||'未命名道路')+' · '+r.id+' · '+r.grade+'（'+r.type+' / '+basis[r.gradeBasis]+'） · '+r.basis+' '+fmt(r.metres)+' m'+(r.level==='bridge'?' · 桥梁':r.level==='tunnel'?' · 隧道':'')+(r.review?' · '+r.review.actor+' · '+r.review.reason+' · '+r.review.evidence:'');
  for(let i=5;i>=0;i--)group(Grid.gradeNames[i],roads.filter(r=>r.rank===i).map(desc));
  for(const [kind,label] of Object.entries({bridge:'桥梁',tunnel:'隧道',layer:'非零层位',unknown:'层位冲突'}))checks.push(group(label,roads.filter(r=>r.level===kind).map(desc)));
  checks.push(group('人工核定',roads.filter(r=>r.review).map(desc)));
  checks.push(group('缺少宽度标注',roads.filter(r=>!['宽度标注','人工核定'].includes(r.basis)).map(desc)),['车道数推算',c.lanes],['按等级估宽',c.estimated],['有宽度标注',c.tag]);
  if(!g.fixed)checks.push(['半格换算有差异',c.rounded])
 }
 if(failures.length)checks.push(group('操作失败记录',[...failures].reverse()));
 metrics('问题与缺失数据',checks);
 para('body','同一体块可能出现在多项中。压路按当前路面投影检查，含架空部分。缺少名称或标注不代表几何错误。');
 if(!raw)para('body','地标按输入文件已有标记显示。路宽优先使用标注，否则按车道数或等级估算。');
 const nonempty=categories.filter(c=>c.items.length);
 if(nonempty.length){
  el('h3','逐条检查');const select=el('select');select.id='auditSelect';select.setAttribute('aria-label','问题类别');
  for(const [i,cat] of nonempty.entries())select.add(new Option(cat.title+' · '+fmt(cat.items.length),i));
  const nav=el('div');nav.className='row';const prev=el('button','上一页',nav),num=el('span','',nav),next=el('button','下一页',nav);
  num.id='auditCount';const list=el('div');list.id='auditItems';let page=0;
  function show(){
   const {items,canVisit}=nonempty[+select.value],n=items.length;
   num.textContent=(page*40+1)+'–'+Math.min(n,page*40+40)+' / '+fmt(n);
   prev.disabled=page===0;next.disabled=(page+1)*40>=n;list.replaceChildren();
   for(const item of items.slice(page*40,page*40+40)){
    const b=canVisit?bs[item]:null;
    const btn=el('button',b?(b.name||'未命名建筑')+' · '+b.id+'　定位':item,list);btn.disabled=!b;
    if(b)btn.onclick=()=>{dialog.close();if(review)endReview();if(nonempty[+select.value].title==='压路建筑体块')startReview(item);else locate(item)}
   }
   list.scrollTop=0
  }
  select.onchange=()=>{page=0;show()};next.onclick=()=>{page++;show()};prev.onclick=()=>{page--;show()};show()
 }
 dialog.showModal();dialog.scrollTop=0
}
$('report').onclick=audit;

$('help').onclick=()=>info('使用说明',[],[
 '导入地图数据源 source.json、本地 .osm.pbf 或 map-studio-v7 JSON，也可以拖到页面上。切换文件会替换当前预览，请先保存修改。',
 '城市道路分为快速路、主干路、次干路、支路。按 OSM 类型、路名与连接关系估算，并非官方定级。仅主路默认保留次干路及以上。完整路网另含小区路、服务路与步道。保存设定保留导入时的全部源线。旧版已裁剪的主路文件只能在原范围内筛选。',
 '完整路网按米制宽度与建筑同比缩放。缺标注时按车道数或等级估宽。半格预览及纯 JSON 导出按 0.5 格取整。仅主路固定 5×5 格。',
 '比例尺 10–200 米/格。调整比例尺时镜头固定，点「全图」重新适配。平面始终上北下南。白模检查中右键左右拖动旋转，上下拖动调整俯角。点选建筑后可绕它查看。',
 '默认最小占地 0.25 平方格。按独立体块的净投影面积计算，扣除院落。阈值乘以每格米数的平方，即最小平方米数。调到 0 恢复全部。扩展 JSON 保留源轮廓和过滤参数，纯 v7 只保留通过过滤的地块。',
 '保存设定会下载带 map.osmGrid 的 v7，含原始米制轮廓、高度与中心线，回读时以扩展为准。导出 JSON 下载纯 v7，建筑用整数外接矩形，完整路网按半格铺设，无法还原院落、分部关系或中心线。交给白模分析时使用原 source.json 和同修订的 intake.json。',
 '普通 v7 按 1 格 = 1 米导入，按相邻路块中心估算连线。原比例原设置保存可无损往返。请用扩展版本继续调整。',
 '地图数据 © OpenStreetMap contributors，ODbL 1.0。www.openstreetmap.org/copyright'
]);
function lock(value,msg){
 locked=value;$('busy').hidden=!value;text('busy',msg||'');
 for(const id of ['left','right','save','pure','demo','importStep'])$(id).inert=value
}
async function loadFile(file){
 if(locked)return;
 recalc();lock(true,'正在读取地图…');
 try{
  await wait();
  if(file&&file.size>256*1024*1024)throw Error('文件超过 256 MB，请先裁剪范围');
  let data,workspace=null;
  if(!file||/\.json$/i.test(file.name)){
   const input=file?JSON.parse((await file.text()).replace(/^\uFEFF/,'')):embedded;
   if(input.schema==='map-edit-assist.source/1'){
    data=RoadInput.fromSource(input);
    if(file&&crypto.subtle)data.s.inputSha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('')
   }
   else if(!file&&input.schema==='map-data-import/road-view/1')data=input;
   else {data=Grid.fromJSON(input);workspace=input.map.osmGrid?.workspace}
  }else{
   if(file&&!/\.pbf$/i.test(file.name))throw Error('请导入 .osm.pbf 或 .json 文件');
   const bytes=await file.arrayBuffer();
   const raw=await OSMReader.read(bytes,n=>text('busy','正在解析 OSM · '+n+'%'));
   text('busy','正在生成轮廓和道路…');await wait();
   const title=file.name.replace(/(\.osm)?\.pbf$/i,'');
   data={s:Grid.validate(OSMReader.convert(raw,title)),opt:Grid.defaults}
  }
  apply(Grid.build(data.s,data.opt),true,workspace);failures=[];$('toast').hidden=true
 }catch(e){failures.push('读取失败 · '+e.message.slice(0,160));toast(failures.at(-1))}
 finally{lock(false)}
}
$('demo').onclick=()=>loadFile();
$('importStep').onclick=()=>$('file').click();
$('file').onchange=()=>{const file=$('file').files[0];$('file').value='';if(file)loadFile(file)};
document.ondragover=e=>e.preventDefault();document.ondrop=e=>{e.preventDefault();const f=e.dataTransfer.files[0];if(f)loadFile(f)};
async function save(pure){
 if(locked||!g)return;
 recalc();lock(true,'正在打包 '+fmt(g.tiles.size)+' 个路块…');
 try{
  await wait();
  const workspace={camera:review?review.saved:view.snapshot(),grades:{...grades}};
  const data=Grid.exportMap(pure?g:{...g,workspace},pure),a=document.createElement('a');
  const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
  a.href=url;a.download=g.s.title.replace(/[\\/:*?"<>|]/g,'_')+(g.s.original?'':'-'+(g.fixed?'仅主路':'完整路网')+(g.opt.mode==='all'?'':'-'+Grid.modes[g.opt.mode]))+'-'+g.opt.scale+'m-'+g.opt.minArea+'格占地-'+(pure?'v7':'设定')+'.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),60000);toast(pure?'已导出当前路面和地块矩形':'已保存源数据、设定和视角，可用「导入数据」恢复')
 }catch(e){failures.push('导出失败 · '+e.message);toast(failures.at(-1))}
 finally{lock(false)}
}
$('sendRoads').onclick=()=>{
 if(locked||!g)return;
 try{
  recalc();
  const doc=RoadDelivery.pack(g,{color:v.colorRoad,visible:v.roads}),a=document.createElement('a');
  a.download='roads.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(doc)],{type:'application/json'}));
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);toast('将 roads.json 与同一版 source.json 一起交给白模分析')
 }catch(e){toast(e.message)}
};
$('save').onclick=()=>save(false);$('pure').onclick=()=>save(true);
loadFile()
})();
