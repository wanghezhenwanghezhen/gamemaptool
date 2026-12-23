import * as T from 'three';
import * as router from 'router';
import {dispatchPrompt} from 'dispatch';
let originalBytes;
import {GLTFLoader} from 'loader';
import {OrbitControls} from 'orbit';
import {createPost} from 'post';
import {openScene,indexParts} from 'scene';
import {validateBinding} from 'surfaces';
import {skillURL,resolveSkill,styles,plan} from 'router';
import {context} from 'context';
const $=id=>document.getElementById(id), $$=q=>[...document.querySelectorAll(q)];
const M=JSON.parse($('meta').textContent),book=M.book,wall=book.wall,BASE=book.modelSHA,LEGACY_KEY='gamemaptool.3.'+BASE,KEY=['gamemaptool','4',BASE,M.bookHash,M.sha].join('.');
const paths={
 facade:'M4 20V4h16v16H4ZM4 9h16M4 15h16M9 4v5m6 0v6m-6 0v5',
 hall:'M2 9 12 3l10 6H2Zm3 0v10m7-10v10m7-10v10M2 20h20',
 plant:'M12 21V11m0 5C4 16 4 8 4 8s8-1 8 8Zm0-4c0-9 8-9 8-9s0 9-8 9Z',
 furniture:'M5 12V6h14v6M3 12h18v4H3zM6 16v4m12-4v4',
 roof:'M2 13 12 4l10 9H2Zm3 0v6h14v-6',
 openings:'M5 20V3h14v17M2 20h20m-7-9v2M9 3v17',
 glazing:'M3 3h18v18H3zM3 12h18M12 3v18M6 9l3-3m6 12 3-3',
 paving:'m2 7 10-5 10 5-10 5L2 7Zm0 5 10 5 10-5M2 17l10 5 10-5',
 folder:'M2 19V5h7l2 3h11v11z',cube:'M12 2 3 7v10l9 5 9-5V7L12 2Zm0 20V12M3 7l9 5 9-5',map:'M3 5l6-3 6 3 6-3v17l-6 3-6-3-6 3zM9 2v17M15 5v17',chart:'M3 3v18h18M8 16V9m5 7V5m5 11v-4',sliders:'M3 7h4m4 0h10M7 5h4v4H7zm-4 12h10m4 0h4m-8-2h4v4h-4z',plus:'M4 12h16M12 4v16',minus:'M4 12h16',save:'M4 3h13l4 4v14H3V3zM7 3v6h9V3M7 21v-8h10v8',terminal:'M4 6l6 6-6 6m8 0h8',undo:'M3 5v6h6M3 11a9 9 0 1 1 3 8',redo:'M21 5v6h-6m6 0a9 9 0 1 0-3 8',clock:'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M12 7v5l3 2',compare:'M9 4H3v16h6m6-16h6v16h-6M12 2v20',grid:'M3 3h18v18H3zM9 3v18m6-18v18M3 9h18M3 15h18',camera:'M3 7h4l2-3h6l2 3h4v13H3zM12 10a3.5 3.5 0 1 0 .1 0z',layers:'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',list:'M3 6l2 2 3-4m3 2h10M3 13l2 2 3-4m3 2h10M3 20h18',home:'M3 11l9-8 9 8m-16-1v11h14V10',reset:'M3 3v6h6M3 9a9 9 0 1 1 1 9',close:'M5 5l14 14M5 19 19 5',lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3',wall:'M3 4h18v16H3zM3 10h18M3 15h18M8 4v6m7 0v5M8 15v5'};
function icon(k){return `<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`}
$$('[data-ic]').forEach(e=>{e.insertAdjacentHTML('afterbegin',icon(e.dataset.ic));if(e.title)e.setAttribute('aria-label',e.title)});
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const fmt=x=>Number(x).toLocaleString('en-US'),row=(k,v)=>`<div class="row"><span>${esc(k)}</span><b>${esc(v)}</b></div>`;
let timeout;
function notify(msg,bad=false){clearTimeout(timeout);$('toast').textContent=msg;$('toast').className=bad?'err':'';$('toast').hidden=false;timeout=setTimeout(()=>$('toast').hidden=true,bad?6000:3000)}
const error=e=>notify(e.message||String(e),true);
const must=(ok,msg)=>{if(!ok)throw Error(msg)};
function modal(title,body){$('dlgTitle').textContent=title;$('body').innerHTML=body;$('dlg').showModal();$('dlg').scrollTop=0}
$('close').onclick=()=>$('dlg').close();
function download(name,data){let a=document.createElement('a');a.download=name;a.href=URL.createObjectURL(data);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)}
const hex=async b=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');
const clone=structuredClone;
const names=['前期分析','建筑制作','地图编辑','效果优化'],modes=['analysis','building','map','effects'],zones={wall:'主墙',roof:'屋顶',openings:'门窗与台阶',glazing:'玻璃',paving:'铺地',facade:'墙体细部',hall:'木构回廊',plant:'景观植物',furniture:'景观设施',protected:'未识别部件'};
// Display grouping does not grant material or geometry writes.
function regionOf(slot){
 if(!slot)return 'protected';
 if(slot.region!=='protected'&&Object.hasOwn(zones,slot.region))return slot.region;
 const n=String(slot.node||'');
 for(const [suffix,key] of [['建筑墙体','facade'],['木构回廊','hall'],['景观植物','plant'],['景观设施','furniture']]){
  if(n.endsWith(suffix))return key;
 }
 return 'protected';
}
const init={color:wall.originalHex,roughness:+wall.roughness.toFixed(2),metalness:wall.metalness,width:1,height:1,depth:1,exposure:0,saturation:1,contrast:1,style:'none',styleMix:1,dof:0,focusDistance:.5,scattering:0,packFx:'',x:0,z:0,yaw:0};
const geoKeys=['width','height','depth'];
const postKeys=['style','styleMix','exposure','contrast','saturation','dof','focusDistance','scattering'];
const matKeys=['color','roughness','metalness'];
let state={...init},past=[],future=[],version=0,saved=JSON.stringify(init),savedMap='',region='wall',sub=0,zone=3,view=0,compare=false,selected=wall,receipts=[],lastDoc=null,groundMap=null,metaMap=null,siteData=null,focusOnly=false,ready=false;
function pick(keys,obj=state){return Object.fromEntries(keys.map(k=>[k,obj[k]]))}
function safeRead(){const t=localStorage.getItem(KEY);if(t)return JSON.parse(t);
 for(const prior of [M.previousSHA,M.legacySHA,M.olderSHA].filter(Boolean)){
 const legacy=localStorage.getItem(['gamemaptool','4',BASE,M.bookHash,prior].join('.'));
 if(!legacy)continue;
 const r=JSON.parse(legacy);
 must(r.commit===prior,'旧记录与样例不匹配');
 const migrate=v=>({packFx:'',focusDistance:.5,scattering:0,...v});
 r.state=migrate(r.state);
 if(r.plans)for(const item of r.plans.rows)item.state=migrate(item.state);
 return {...r,commit:M.sha};
 }
 return null}
function checkSnapshot(r){
 must(r?.base===BASE&&r.registrySHA===M.bookHash&&r.commit===M.sha&&r.postSHA===M.postHash&&r?.schema==='gamemaptool.candidate/3'&&Number.isSafeInteger(r.version),'候选基准不一致');
 must((r.site==null&&r.mapHash==='')||(r.site&&/^[0-9a-f]{64}$/.test(r.mapHash)),'候选缺少匹配的地图指纹');
 const s=r.state;planFx(s.packFx);
 must(Object.keys(init).every(k=>typeof s[k]===typeof init[k]&&(!['number'].includes(typeof s[k])||Number.isFinite(s[k]))),'候选参数不完整');
 must(Math.max(Math.abs(s.x),Math.abs(s.z))<=50000&&Math.abs(s.yaw)<=180,'位移超出预览范围');
 for(const [stage,keys] of [['shading',matKeys],['post',postKeys]])plan({stage,inputId:BASE,params:pick(keys,s),...(stage==='shading'?{target:wall.key}:{})},{inputId:BASE,allowed:{shading:[wall.key]}});
 if(book.geometry)plan({stage:'geometry',inputId:BASE,target:wall.key,params:pick(geoKeys,s)},{inputId:BASE,allowed:{geometry:[wall.key]}});
 else must(geoKeys.every(k=>s[k]===1),'几何已锁定');
 if(r.site)must(typeof r.site.raw==='string'&&r.site.raw.length<1600000&&typeof r.site.name==='string','地图记录无效')
}
function dirty(){return planDirty()}
function status(){
 planBadge();
 $('status').textContent=(version?'本机记录 v'+version:'工作台')+(dirty()?' · 未保存':' · '+(version?'已保存':'原始版本'));
 $('led').style.background=dirty()?'#b07521':'#17826b';
 $('undo').disabled=!past.length;$('redo').disabled=!future.length;$('compare').setAttribute('aria-pressed',compare);
 $('badge').hidden=!compare;$('badge').textContent='原始外观 · 保持当前机位与位置';
 $('stats').textContent=book.slots.length+' 面集　/　'+fmt(book.totalTriangles)+' 三角面　/　'+(metaMap?.count?metaMap.count+' 个地图要素':'未绑定地图');
}
const scene=new T.Scene();scene.background=new T.Color(0xeaf0f5);
const camera=new T.OrthographicCamera(-10,10,8,-8,.1,150000);
const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
const canvas=renderer.domElement;$('view').append(canvas);
const orbit=new OrbitControls(camera,canvas);orbit.enableDamping=false;orbit.minZoom=.05;orbit.maxZoom=24;
const light=new T.DirectionalLight(0xfff1d8,2.1);light.castShadow=true;light.shadow.mapSize.set(1536,1536);
Object.assign(light.shadow.camera,{left:-16,right:16,bottom:-16,top:16,near:.5,far:85});light.shadow.camera.updateProjectionMatrix();light.shadow.normalBias=.012;
const hemi=new T.HemisphereLight(0xf5faff,0xf6ecde,1.65);scene.add(hemi,light,light.target);
const floor=new T.Mesh(new T.PlaneGeometry(350,350),new T.ShadowMaterial({opacity:.14,color:0x213c56}));floor.receiveShadow=true;floor.rotation.x=-Math.PI/2;floor.position.y=-.018;
const grid=new T.GridHelper(180,180,0xa8becf,0xc4d4df);grid.material.transparent=true;grid.material.opacity=.45;grid.position.y=-.025;
scene.add(grid,floor);
const gray=new T.MeshStandardMaterial({color:0xf6f7f8,roughness:.85,side:T.DoubleSide});
const line=new T.MeshBasicMaterial({color:0x2e6187,wireframe:true});
const post=createPost(T,renderer);
let root,session,parts,span=21.6,renderJob=Promise.resolve(),originalGeometry,frozenRaw;
function draw(values={}){
 if(!root)return;
 const main=zone===2||(zone===3&&!!metaMap);
 root.position.set(main?state.x:0,0,main?state.z:0);root.rotation.y=main?T.MathUtils.degToRad(state.yaw):0;
 if(groundMap)groundMap.visible=main;
 window.gmtFlow?.syncVisibility();
 light.position.copy(root.position).add(new T.Vector3(-16,27,18));light.target.position.copy(root.position);floor.position.x=root.position.x;floor.position.z=root.position.z;
 const restore=[];
 for(const r of book.slots){
 const m=parts.get(r.key).mesh;m.visible=!focusOnly||regionOf(r)===region;
 if(compare&&book.geometry&&r.editable&&originalGeometry){restore.push([m,m.material,m.geometry]);m.geometry=originalGeometry}
 if(view!==0||compare&&r.editable){restore.push([m,m.material]);m.material=view===1?gray:view===2?line:frozenRaw}
 }
 camera.updateMatrixWorld();
 try{post.render(scene,camera,planLighting(compare||view!==0?{}:values,!compare&&view===0),[0,65],{subject:root,time:0})}
 finally{for(const [m,mat,g] of restore.reverse()){m.material=mat;if(g)m.geometry=g}}
 const px=$('view').clientWidth*camera.zoom/(camera.right-camera.left),u=[.1,.5,1,2,5,10,20,50,100,500,1000,5000].filter(n=>n*px<100).pop()||.1;
 $('ruler').style.width=Math.min(130,u*px)+'px';$('measure').textContent=u+' m'
}
function resize(){
 const w=$('view').clientWidth,h=$('view').clientHeight;if(!w||!h)return;
 renderer.setSize(w,h,false);const a=w/h,half=span/2*Math.max(.73,1/a);
 Object.assign(camera,{top:half,bottom:-half,left:-a*half,right:a*half});camera.updateProjectionMatrix();session?.redraw()
}
function frame(type=0,all=false){
 span=all&&metaMap?Math.max(metaMap.span*1.16,25):(book.span||21.6)*(type===1?1.16:1);
 const target=(zone===2||zone===3&&metaMap)&&!all?new T.Vector3(state.x,0,state.z):new T.Vector3(0,type===1?0:2.05,0);
 const delta=[new T.Vector3(20,16,24),new T.Vector3(0,Math.max(52,span),.001),new T.Vector3(0,2,38)][type];
 camera.position.copy(target).add(delta.multiplyScalar(type===1?1:Math.max(1,span/24)));camera.zoom=1;orbit.target.copy(target);orbit.update();resize()
}
orbit.addEventListener('change',()=>session?.redraw());new ResizeObserver(resize).observe($('view'));
function cameraKeys(){
 $('home').onclick=()=>frame(zone===2&&!pairState?.before?1:0);
 $('grid').setAttribute('aria-pressed',grid.visible);
 $('grid').onclick=()=>{grid.visible=!grid.visible;$('grid').setAttribute('aria-pressed',grid.visible);session.redraw()};
 for(const [k,v] of [['zoomIn',1.25],['zoomOut',.8]])$(k).onclick=()=>{camera.zoom=T.MathUtils.clamp(camera.zoom*v,.05,24);camera.updateProjectionMatrix();session.redraw()};
 $('capture').onclick=()=>{session.redraw();canvas.toBlob(b=>b&&download('gamemaptool-'+modes[zone]+'.png',b))};
 $('compare').onclick=()=>{compare=!compare;view=0;focusOnly=false;syncView();status();session.redraw()};
 let start;
 canvas.onpointerdown=e=>start=[e.clientX,e.clientY];
 canvas.onpointerup=e=>{
 if(!start||Math.hypot(e.clientX-start[0],e.clientY-start[1])>4)return;
 const ray=new T.Raycaster(),r=canvas.getBoundingClientRect();ray.setFromCamera(new T.Vector2(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height),camera);
 if(zone===2){if(!$('flowYaw'))return;const point=ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),0),new T.Vector3());if(point&&Math.max(Math.abs(point.x),Math.abs(point.z))<50000)change({x:+point.x.toFixed(2),z:+point.z.toFixed(2)});return}
 const hit=ray.intersectObject(root,true).find(j=>j.object.visible);
 if(hit?.object.userData.slot){select(hit.object.userData.slot);if(zone===3){sub=0;detail()}}
 }
}
function syncView(){
 $('views').innerHTML=['材质','白模','线框'].map((v,i)=>`<button data-view="${i}" aria-pressed="${i===view}">${v}</button>`).join('');
 $$('[data-view]').forEach(e=>e.onclick=()=>{view=+e.dataset.view;compare=false;syncView();status();session.redraw()})
}
async function boot(){
 const b=Uint8Array.from(atob($('model').textContent.trim()),c=>c.charCodeAt(0));$('model').remove();
 const digest=await hex(b);must(digest===BASE&&digest===book.baselineSHA,'源模型指纹变化，禁止编辑');
 originalBytes=b;
 const gltf=await new GLTFLoader().parseAsync(b.buffer,'');root=gltf.scene;
 const parents=[...new Map(book.slots.map(s=>[s.memberId,{assetId:s.assetId,memberId:s.memberId,instanceId:s.instanceId,parcelId:s.parcelId,entityId:s.entityId,revision:s.revision}])).values()];
 validateBinding(book.slots,{revision:BASE,sourceHash:digest,sha256:BASE,parents});
 const a=gltf.parser.associations;
 root.traverse(o=>{
 if(!o.isMesh)return;
 const p=a.get(o),r=book.slots.find(s=>s.mesh===p?.meshes&&s.primitive===p?.primitives);
 let n;for(let q=o;q;q=q.parent){n=a.get(q)?.nodes;if(n!==undefined)break}
 must(r&&n===r.nodeIndex&&gltf.parser.json.nodes[n].name===r.node&&r.material===a.get(o.material)?.materials&&r.materialName===o.material.name&&(o.geometry.index?.count??o.geometry.attributes.position.count)/3===r.triangles,'面集与原始登记不一致');
 for(const k of ['assetId','instanceId','partId','surfaceId','memberId','materialIntent','role','protected','geometryLocked','parcelId'])o.userData[k]=r[k];
 o.userData.slot=r;o.renderOrder=r.mesh*100+r.primitive;o.castShadow=!o.material.transparent;o.receiveShadow=true
 });
 parts=indexParts(gltf).parts;
 must(parts.size===book.slots.length&&book.slots.every(r=>parts.get(r.key)?.protected===r.protected)&&book.slots.filter(s=>!s.protected).length===1,'保护范围校验失败');
 scene.add(root);originalGeometry=parts.get(wall.key).mesh.geometry;frozenRaw=parts.get(wall.key).mesh.material;
 session=openScene({parts,inputId:BASE,version:M.sha,allowed:{shading:[wall.key],geometry:book.geometry?[wall.key]:[]},post,render:draw});
 $('house').lastChild.textContent=book.name;
 if(new URLSearchParams(location.search).get('tool')==='post')sub=1;
 frame();cameraKeys();
 try{const r=safeRead();if(r){checkSnapshot(r);if(r.site)await readMap(r.site,r.mapHash);version=r.version;state=pick(Object.keys(init),r.state);saved=JSON.stringify(state);savedMap=r.mapHash||'';lastDoc=r}}
 catch(e){notify('未自动恢复 · '+e.message,true)}
 try{initPlans(lastDoc)}catch(e){
  version=0;lastDoc=null;planBook=[];currentId=newPlanId();currentName='未恢复的方案';
  state={...init};removeMap();siteData=null;metaMap=null;initPlans(null);
  notify('本机方案损坏，已阻止覆盖 · '+e.message,true);
 }
 ready=true;$('loading').hidden=true;go(Math.max(0,modes.indexOf(location.hash.slice(1)))||(!location.hash?3:0));
 if(dirty()||version)await apply();
 document.dispatchEvent(new Event('workbench-ready'))
}
