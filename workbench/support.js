function resetPlacement(){past=[];future=[];state={...state,x:0,z:0,yaw:0}}
function removeMap(){if(groundMap){scene.remove(groundMap);groundMap.traverse(o=>{o.geometry?.dispose();for(const m of [o.material].flat())m?.dispose()});groundMap=null}}
function parseMap(text){
 const lines=[];let total=0;
 const point=(x,y)=>{must(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x)<=180&&Math.abs(y)<85,'仅支持有效的经纬度坐标');return [x,y]};
 function add(points){must(Array.isArray(points)&&points.length>=2&&points.length+total<60000,'线段不完整或要素过多');total+=points.length;lines.push(points.map(p=>point(p[0],p[1])))}
 if(text.trim().startsWith('<')){
 must(!/<!DOCTYPE|<!ENTITY/i.test(text),'不支持实体定义');
 const xml=new DOMParser().parseFromString(text,'application/xml');must(xml.documentElement.tagName==='osm'&&!xml.querySelector('parsererror'),'需要 OSM XML 文件');
 const nodes=new Map([...xml.querySelectorAll('osm > node')].map(p=>[p.getAttribute('id'),point(parseFloat(p.getAttribute('lon')),parseFloat(p.getAttribute('lat')))]));
 for(const w of xml.querySelectorAll('osm > way')){const list=[...w.querySelectorAll('nd')].map(n=>nodes.get(n.getAttribute('ref')));must(list.every(Boolean),'有 way 引用缺失节点');add(list)}
 }else{
 const js=JSON.parse(text);
 must(!js.crs||String(js.crs?.properties?.name).match(/4326|CRS84/i),'需提供 WGS84 经纬度');
 for(const f of js.type==='FeatureCollection'?js.features:[js]){
 const g=f.type==='Feature'?f.geometry:f;if(!g)continue;
 if(g.type==='LineString')add(g.coordinates);
 else if(g.type==='Polygon'||g.type==='MultiLineString')g.coordinates.forEach(add);
 else if(g.type==='MultiPolygon')g.coordinates.forEach(poly=>poly.forEach(add));
 else throw Error('只接受线或多边形数据')
 }}
 must(lines.length,'没有可试放的线或面');
 const pts=lines.flat(),xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);
 const x0=(Math.max(...xs)+Math.min(...xs))/2,y0=(Math.max(...ys)+Math.min(...ys))/2;
 const xScale=111319.49*Math.cos(y0*Math.PI/180);
 const span=Math.max((Math.max(...xs)-Math.min(...xs))*xScale,(Math.max(...ys)-Math.min(...ys))*111320);
 must(span>.05&&span<50000,'局部范围应在 5 厘米至 50 公里之间');
 const positions=[];
 for(const l of lines)for(let j=1;j<l.length;j++)for(const [x,y] of [l[j-1],l[j]])positions.push((x-x0)*xScale,-.009,(y0-y)*111320);
 return {positions,span,count:lines.length}
}
async function readMap(o,expected){
 if(o.kind==='white')return restoreWhite(o,expected);
 const hash=await hex(new TextEncoder().encode(o.raw));
 if(expected)must(hash===expected,'地图指纹变化');
 must(!M.retired.some(s=>hash===s||o.raw.toLowerCase().includes(s))&&!(M.denyName&&new RegExp(M.denyName,'i').test(o.name)),'旧规划已停用');
 const {positions,span,count}=parseMap(o.raw);
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));const m=new T.LineSegments(geo,new T.LineBasicMaterial({color:0x226195}));
 removeMap();groundMap=m;scene.add(m);siteData=o;metaMap={span,count,hash,name:o.name};$('mapLabel').textContent=o.name.slice(0,16)
}
$('import').onclick=()=>$('inMap').click();
$('inMap').onchange=async e=>{
 const f=e.target.files[0];if(!f)return;e.target.value='';
 try{must(f.size<=1500000,'请选择 1.5 MB 内的小范围地图');await readMap({name:f.name,raw:await f.text()});resetPlacement();go(2);notify('载入 '+metaMap.count+' 个线面轮廓，尚未保存')}catch(e){error(e)}
};
$('prompt').onclick=()=>{
 const samples={shading:'把当前主墙试色为 #B793D0',post:'用当前面板参数运行整图后期',geometry:'校核当前建筑几何',intake:'读取当前规划名单',white:'生成同版白模分析'};
 modal('Prompt 调用',`<div class="box">一条请求只放一个工序链接。工作台可执行主墙色号、获准的几何比例和后期参数。地图工序可读取上下文。未调用在线模型。</div>
 <p><select id="skill" aria-label="工序">${Object.keys(samples).map((k,i)=>`<option value="${k}">${['主墙着色','后处理','几何编辑','地图导入','白模分析'][i]}</option>`).join('')}</select></p>
 <textarea id="request" aria-label="Prompt"></textarea>
 <div class="row">${btn('copyPrompt','复制请求','border')}${btn('runPrompt','运行请求','primary')}</div><div id="reply" role="status"></div>`);
 const fill=()=>{$('request').value=skillURL($('skill').value)+' '+samples[$('skill').value];$('reply').textContent=''};
 $('skill').onchange=fill;fill();
 $('copyPrompt').onclick=async()=>{try{await navigator.clipboard.writeText($('request').value);$('reply').textContent='请求已复制'}catch{$('request').select();$('reply').textContent='已选中，按 Ctrl+C 复制'}};
 $('runPrompt').onclick=async()=>{
 const rep=$('reply');try{
 const prompt=$('request').value,stage=resolveSkill({prompt});
 const docs=await context({prompt},{inputId:session.inputId},(p,n)=>M.docs[p+'/'+n]);
 must(stage===$('skill').value,'工序选择与链接不一致');
 if(stage==='shading'){
 must(selected.editable,'所选面集受保护，请先选择主墙');
 const found=prompt.match(/#[\da-f]{6}(?![\da-f])/ig)||[];must(found.length===1,'请仅提供一个六位色号');
 const allowed=skillURL(stage)+' '+samples[stage].replace('#B793D0',found[0]);
 must(prompt.trim()===allowed,'当前只执行固定模板，请仅替换六位色号');
 await change({color:found[0].toUpperCase()},true,{stage,prompt})
 }else if(stage==='post'){
 must(prompt.trim()===skillURL(stage)+' '+samples[stage],'后期使用固定模板与当前面板参数');await change({},true,{stage,prompt})
 }else if(stage==='geometry'&&book.geometry&&selected.editable){
 must(prompt.trim()===skillURL(stage)+' '+samples[stage],'几何使用当前面板比例');
 await change({},true,{stage,prompt})
 }else{rep.textContent='已读取 '+docs.references.length+' 份上下文。'+(stage==='geometry'?'当前原型几何只读。':'需要已登记的配对输入与宿主程序。')+'未执行。';return}
 sub=stage==='post'?1:0;go(3);
 rep.innerHTML=`<strong>已执行 · ${stage} · 候选</strong>${hint('已读取 '+docs.references.length+' 份上下文。结果已进入四区共享草稿。')}<pre>${esc(JSON.stringify(receipts.find(x=>x.via==='Prompt'),null,2))}</pre>`
 }catch(e){rep.textContent='未执行 · '+e.message}
 }
};
$('issues').onclick=()=>{
 let old=null;
 try{old=localStorage.getItem(LEGACY_KEY)}catch{}
 const extra=old?'<p>检测到旧版候选。请在原版本中查看，旧审批不会自动沿用。</p><button id="legacyDownload">导出 0.3 候选 JSON</button>':'';
 modal('运行依赖',row('工具版本',router.release)+row('工作台指纹',M.sha.slice(0,16))+row('依赖清单',M.revision.slice(0,16))+row('后期模块',M.postHash.slice(0,16))+row('面集登记',M.bookHash.slice(0,16))+extra);
 if(old)$('legacyDownload').onclick=()=>download('GameMapTool-0.3-candidate.json',new Blob([old],{type:'application/json'}));
};
$('about').onclick=()=>modal('GameMapTool','<h3>建筑与地图制作系统</h3><p>前期分析、建筑制作、地图编辑和效果优化共用项目。工序由工作台或已登记的链接调用。</p><a target="_blank" rel="noreferrer" href="https://github.com/wanghezhenwanghezhen/gamemaptool">查看源码</a>');
$('progress').onclick=()=>modal('项目详情',row('项目',book.name)+row('资产',book.assetId)+row('地图',metaMap?.name||'未绑定')+row('面集',book.slots.length)+row('状态',dirty()?'有未保存的修改':'已同步')+hint('通过左下方版本与回执导出当前候选。'));
window.addEventListener('storage',e=>{if(e.key===KEY)notify('另一窗口更新了候选，请刷新核对。当前草稿未被替换。',true)});
