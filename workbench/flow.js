import {mergeGeometries as mergePavingGeometries} from 'utils';
// Per-map review of a placement proposal. Never grants production approval.
;(()=>{
 const steps=[
  ['site','场地分析','分区与动线',[]],
  ['paving','铺地设计','面、边、层',['site']],
  ['layout','素材排布','点、线、群组',['site']],
  ['components','构件库','模数与拼接',['paving']],
  ['assets','素材库','植物与街具',['layout']],
  ['assembly','装配互检','实件与净空',['components','assets']],
  ['lighting','材质与灯光','分槽与着色',['assembly']],
  ['composite','地图合成','投影与后处理',['lighting']],
  ['visual','视觉验收','人视与通行',['composite']]
 ].map(([id,name,desc,needs],index)=>({id,name,desc,needs,index}));
 const byId=id=>steps.find(s=>s.id===id);
 const variants={
  site:['南侧','东侧','北侧','西侧'],
  paving:['长砖横铺','方砖齐铺','大板铺装'],
  layout:['双侧成对','两侧错位','靠边成组'],
  components:['通缝','半砖错缝','深边收口'],
  assets:['矮灌与座凳','行道树与矮灯','矮灯与座凳'],
  assembly:['中央保留 1.8 m','中央保留 2.4 m','中央保留 3.0 m'],
  lighting:['砂岩色 · 暖光','青灰色 · 冷光','陶土色 · 中性光'],
  composite:['轴测合成','俯视核图','全图对照'],
  visual:['通道中线','左侧视线','右侧视线']
 };
 // The host opts in with a pinned, local manifest. Relative paths never come
 // from user files or model metadata. A failed pin must not silently switch kits.
 const edition=M.landscape?.sha||'';
 let kit=null,kitProblem='',kitBusy=!!edition;
 const members=new Map();
 const pavingPlan=()=>kit.paving[variant('paving')].options[variant('components')];
 const propPlan=()=>kit.layouts[variant('layout')].options[variant('assets')];
 const digestRE=/^[0-9a-f]{64}$/;
 async function verified(file,hash,size){
  if(!digestRE.test(hash))throw Error('景观清单指纹无效');
  const res=await fetch('./landscape/'+file,{redirect:'error',mode:'same-origin',cache:'no-cache'});
  if(!res.ok)throw Error('缺少景观资源 '+file);
  const bytes=await res.arrayBuffer();
  if(bytes.byteLength>33554432||(size&&bytes.byteLength!==size)||await hex(bytes)!==hash)throw Error('景观资源版本不匹配 '+file);
  return bytes;
 }
 async function loadKit(){
  const index=JSON.parse(new TextDecoder().decode(await verified('manifest.json',edition)));
  if(index.schema!=='gmt.local-landscape/1'||index.height!==.016||index.paving.length!==3||index.layouts.length!==3)throw Error('景观清单格式不支持');
  const entries=Object.entries(index.models);
  if(!entries.length||entries.length>40)throw Error('景观清单资源数量不符');
  const queue=[...entries];
  async function readNext(){
   while(queue.length){
    const [id,source]=queue.shift();
    if(!/^[A-Z][0-9]{2,4}$/.test(id)||!['paving','asset'].includes(source.kind)||source.kind==='asset'&&!['placement','candidate'].includes(source.use))throw Error('景观构件未准入');
    const bytes=await verified(id+'.glb',source.sha,source.bytes);
    const header=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,new DataView(bytes).getUint32(12,true))));
    if([...(header.buffers||[]),...(header.images||[])].some(v=>v.uri))throw Error('仅载入自包含景观模型');
    const model=(await new GLTFLoader().parseAsync(bytes,'')).scene;
    model.updateMatrixWorld(true);
    const box=new T.Box3().setFromObject(model,true),pivot=box.getCenter(new T.Vector3());
    if(box.isEmpty())throw Error('景观构件为空 '+id);
    if(source.kind==='paving')pivot.y=box.max.y;
    else{
     pivot.fromArray(source.pivot);
     if(Math.abs(box.min.y-pivot.y)>.002)throw Error('景观构件底点异常 '+id);
    }
    members.set(id,{model,pivot});
   }
  }
  await Promise.all([readNext(),readNext(),readNext()]);
  for(const group of index.paving){
   if(group.options.length!==3)throw Error('铺地组合不完整');
   for(const option of group.options){
    if(!option.tiles.length||option.tiles.length>2048||option.tiles.some(t=>!members.has(t[0])))throw Error('铺地净件缺失');
   }
  }
  for(const group of index.layouts){
   if(group.options.length!==3)throw Error('排布组合不完整');
   for(const option of group.options){
    if(!option.items.length||option.items.some(t=>!members.has(t.code)))throw Error('景观实件缺失');
   }
  }
  kit=index;
  variants.paving=kit.paving.map(v=>v.name);
  variants.layout=kit.layouts.map(v=>v.name);
  variants.assets=kit.layouts[0].options.map(v=>v.name);
  variants.lighting=['原材质 · 暖光','原材质 · 冷光','原材质 · 中性光'];
  return true;
 }
 function bodyLayer(g,q,show){
  const finish=kit.height;
  g.userData={...g.userData,kit:edition};
  if(show('paving')){
   const item=kit.paving[variant('paving')].options[show('components')?variant('components'):0];
   const batches=new Map();
   for(const [id,x,z,turn] of item.tiles){
    const {model,pivot}=members.get(id);
    const pose=new T.Matrix4().makeRotationY(turn*Math.PI/2).setPosition(x,finish,z)
     .multiply(new T.Matrix4().makeTranslation(-pivot.x,-pivot.y,-pivot.z));
    model.traverse(o=>{
     if(!o.isMesh)return;
     if(!batches.has(o))batches.set(o,{id,parts:[]});
     batches.get(o).parts.push(o.geometry.clone().applyMatrix4(pose.clone().multiply(o.matrixWorld)));
    });
   }
   for(const [o,{id,parts}] of batches){
    const geo=mergePavingGeometries(parts,false);
    for(const part of parts)part.dispose();
    if(!geo)throw Error('铺装网格无法合并');
    const m=new T.Mesh(geo,o.material.clone());
    m.name='flow-paving-'+id+'-'+o.name;
    m.userData={protected:true,role:'paving',proposal:true,assetCode:id,sourceSHA:kit.models[id].sha,recipeSHA:item.proof,units:parts.length,kit:edition};
    m.receiveShadow=true;g.add(m);
   }
   // The thin underlay backs the intentional joints. The real factory units
   // retain their own UV, maps, surface heights, and side materials.
   const base=new T.Mesh(new T.PlaneGeometry(9.6,4.8),new T.MeshStandardMaterial({color:0x66615c,roughness:.9}));
   base.name='flow-joints';base.rotation.x=-Math.PI/2;base.position.y=finish-.007;
   base.userData={protected:true,role:'joint-bed',proposal:true,kit:edition};base.receiveShadow=true;g.add(base);
  }
  if(show('assets')){
   for(const [i,placed] of propPlan().items.entries()){
    const id=placed.code,{model,pivot}=members.get(id);
    const pose=new T.Matrix4().makeRotationY(placed.yaw).setPosition(...placed.at)
     .multiply(new T.Matrix4().makeTranslation(-pivot.x,-pivot.y,-pivot.z));
    model.traverse(o=>{
     if(!o.isMesh)return;
     const m=new T.Mesh(o.geometry.clone(),o.material.clone());
     m.applyMatrix4(pose.clone().multiply(o.matrixWorld));
     m.name='flow-props-'+id+'-'+i+'-'+o.name;
     m.userData={protected:true,role:'landscape',proposal:true,assetCode:id,sourceSHA:kit.models[id].sha,point:i+1,recipeSHA:propPlan().proof,kit:edition};
     m.castShadow=true;m.receiveShadow=true;g.add(m);
    });
   }
  }
  if(show('lighting')){
   const shade=variant('lighting');
   const light=new T.PointLight([0xffdc9a,0xdaeaff,0xfff3db][shade],[7,10,9][shade],5);
   light.position.set(2.9,1.8,0);light.name='flow-light';g.add(light);
  }
  // Layout guides stay out of model exports.
  if(!exportOnly&&active&&!popup.hidden&&zone===2&&enabled(byId(active))){
   const guide=(pts,color)=>{
    const geo=new T.BufferGeometry().setFromPoints(pts.map(([x,z])=>new T.Vector3(x,finish+.023,z)));
    const m=new T.LineLoop(geo,new T.LineBasicMaterial({color}));m.name='review-guide';g.add(m);
   };
   if(active==='site')guide(kit.bounds,0x1b679b);
   if(active==='layout')for(const [x,z] of q.points)guide([[x-.64,z-.64],[x+.64,z-.64],[x+.64,z+.64],[x-.64,z+.64]],0x166797);
   if(active==='assembly'){
    const w=q.width/2;
    guide([[-w,-2.4],[w,-2.4],[w,2.4],[-w,2.4]],0x137954);
   }
  }
 }
 let exportOnly=false;
 const schema='gamemaptool.flow/1', stamp=()=>new Date().toISOString();
 const sitePrefix=()=>[BASE,metaMap?.hash||'',state.x,state.z,state.yaw,''].join('|');
 const siteKey=()=>sitePrefix()+geoKeys.map(k=>state[k]).join('|');
 const materialKey=()=>matKeys.map(k=>state[k]).join('|');
 const effectKey=()=>postKeys.slice(0,6).map(k=>state[k]).join('|')+(state.packFx||state.focusDistance!==.5||state.scattering?'|'+[state.focusDistance,state.scattering,state.packFx].join('|'):'');
 const blank=()=>({schema,...(edition?{kit:edition}:{}),site:siteKey(),material:materialKey(),effects:effectKey(),steps:{},feedback:''});
 let record=blank(),active='',notice='',layer=null,paintKey='',lastMap=null,bounds=null;
 const entry=id=>record.steps[id]||{};
 const done=id=>!!entry(id).confirmedAt, variant=id=>entry(id).variant||0;
 const label=id=>kit&&id==='components'?pavingPlan().name:variants[id][variant(id)];
 const waiting=s=>s.needs.filter(k=>!done(k));
 const enabled=s=>!!metaMap&&!!groundMap&&!waiting(s).length;
 const changed=()=>document.dispatchEvent(new Event('gmt-flow-change'));
 const checkmark='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m4 10 4 4 8-8" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5"/></svg>';
 const popup=document.createElement('div');
 popup.id='flowDetail';popup.hidden=true;popup.setAttribute('role','region');popup.setAttribute('aria-labelledby','flowTitle');
 document.body.append(popup);
 function forget(id){
  const affected=new Set([id]);
  for(const s of steps){
   if(s.needs.some(k=>affected.has(k)))affected.add(s.id);
   if(affected.has(s.id))delete record.steps[s.id];
  }
  paintKey='';
 }
 function reconcile(){
  const site=siteKey(),material=materialKey(),effects=effectKey();
  const any=Object.keys(record.steps).length;
  let reason='';
  if(record.site!==site){forget('site');reason='地图或建筑位置已变更，请重新确认场地。'}
  else if(record.material!==material){forget('lighting');reason='表面调整后，请从材质与灯光重新确认。'}
  else if(record.effects!==effects){forget('composite');reason='后期调整后，请重新确认地图合成。'}
  if(reason&&any)notice=reason;
  record.site=site;record.material=material;record.effects=effects;
  return !!reason;
 }
 function sanitize(raw){
  const result=blank();
  if(raw?.schema===schema&&(raw.kit||'')!==edition){
   result.feedback=typeof raw.feedback==='string'?raw.feedback.slice(0,480):'';
   if(Object.keys(raw.steps||{}).length)notice='景观资源版本已更新，请按实件重新确认。原验收反馈已保留。';
   return result;
  }
  if(raw?.schema===schema&&typeof raw.steps==='object'&&raw.steps){
   for(const k of ['site','material','effects'])result[k]=typeof raw[k]==='string'?raw[k]:'';
   result.feedback=typeof raw.feedback==='string'?raw.feedback.slice(0,480):'';
   for(const s of steps){
    const value=raw.steps[s.id];
    if(!value||s.needs.some(k=>!result.steps[k]?.confirmedAt)||!Number.isInteger(value.variant)||!variants[s.id][value.variant])continue;
    const step={variant:value.variant};
    if(typeof value.confirmedAt==='string'&&/^\d{4}-\d\d-\d\dT/.test(value.confirmedAt)&&Number.isFinite(Date.parse(value.confirmedAt))){
     step.confirmedAt=value.confirmedAt;
     if(s.id==='site'){
      step.adjacent=value.adjacent===true;
      if(Array.isArray(value.anchor)&&value.anchor.length===2&&value.anchor.every(n=>Number.isFinite(n)&&Math.abs(n)<100000))step.anchor=[...value.anchor];
     }
    }
    result.steps[s.id]=step;
   }
  }
  return result;
 }
 function restore(raw){
  active='';notice='';popup.hidden=true;paintKey='';
  record=sanitize(raw);
  reconcile();
  refresh();
 }
 function invalidate(reason){
  const feedback=record.feedback;
  record=blank();record.feedback=feedback;notice=String(reason||'场地条件已改变，请重新确认流程。');
  paintKey='';active='';popup.hidden=true;refresh();
 }
 // Use world bounding boxes for a fast, conservative preview only. Never infer
 // walkable polygons, material provenance, or a clear route from a map envelope.
 function limits(){
  if(lastMap!==groundMap){
   lastMap=groundMap;bounds=null;
   if(groundMap){
    groundMap.updateWorldMatrix(true,true);
    const box=new T.Box3().setFromObject(groundMap),obstacles=[];
    groundMap.traverse(o=>{
     if(!o.isMesh||!o.geometry)return;
     const role=String(o.userData.role||'').toLowerCase();
     if(['ground','site','road','paving','floor','terrain'].includes(role))return;
     const g=o.geometry;if(!g.boundingBox)g.computeBoundingBox();
     const b=g.boundingBox.clone().applyMatrix4(o.matrixWorld);
     if(!b.isEmpty()&&(b.max.y-b.min.y>.12||role==='water'))obstacles.push(b);
    });
    if(!box.isEmpty())bounds={box,obstacles};
   }
  }
  return bounds;
 }
 const intersects=(r,b)=>r.max.x>b.min.x+.001&&r.min.x<b.max.x-.001&&r.max.z>b.min.z+.001&&r.min.z<b.max.z-.001;
 const fits=(r,b)=>r.max.x<=b.max.x+.001&&r.min.x>=b.min.x-.001&&r.max.z<=b.max.z+.001&&r.min.z>=b.min.z-.001;
 function survey(){
  const map=limits();if(!map||!root)return null;
  // The camera may currently show an unplaced building. Apply the map pose to
  // each local mesh's own bounds, without changing the live scene graph.
  root.updateWorldMatrix(true,true);
  const inverse=root.matrixWorld.clone().invert();
  const pose=new T.Matrix4().makeRotationY(T.MathUtils.degToRad(state.yaw)).setPosition(state.x,0,state.z).multiply(inverse);
  const house=new T.Box3();
  root.traverse(m=>{
   if(!m.isMesh||!m.geometry)return;
   if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();
   house.union(m.geometry.boundingBox.clone().applyMatrix4(pose.clone().multiply(m.matrixWorld)));
  });
  if(house.isEmpty())return null;
  const direction=variant('site'),angle=direction*Math.PI/2;
  const cx=(house.max.x+house.min.x)/2,cz=(house.max.z+house.min.z)/2;
  const w=house.max.x-house.min.x,d=house.max.z-house.min.z;
  const run=(direction%2?w:d)/2+2.45;
  const x=cx+Math.sin(angle)*run,z=cz+Math.cos(angle)*run;
  const a=direction%2?2.4:4.8,b=direction%2?4.8:2.4;
  const path={min:{x:x-a,z:z-b},max:{x:x+a,z:z+b}};
  const hit=map.obstacles.filter(box=>intersects(house,box)).length;
  const clash=map.obstacles.filter(box=>intersects(path,box)).length;
  const adjacent=!fits(house,map.box)||!fits(path,map.box);
  const [tileW,tileD]=[[.8,.4],[.6,.6],[1.2,.6]][variant('paving')];
  const cols=Math.round(9.6/tileW),rows=Math.round(4.8/tileD);
  const width=[1.8,2.4,3][variant('assembly')];
  const points=kit?propPlan().items.map(o=>[o.at[0],o.at[2]]):[
    [[-3.4,-1.15],[3.4,-1.15],[-3.4,1.15],[3.4,1.15]],
    [[-2.8,-1.35],[3.5,-.7],[-3.5,.7],[2.8,1.35]],
    [[-3.8,-1.25],[-2.5,.1],[2.5,.1],[3.8,1.25]]
  ][variant('layout')];
  const clearance=kit?Math.min(...propPlan().items.map(o=>Math.min(Math.abs(o.bounds[0]),Math.abs(o.bounds[2]))-width/2))
   :Math.min(...points.map(([u])=>Math.abs(u)-.68-width/2));
  return {w,d,x,z,angle,hit,clash,adjacent,tileW,tileD,cols,rows,points,width,clearance};
 }
 function blocker(q){
  if(!q)return '请先在前期分析中载入地图或白模。';
  if(kitBusy)return '正在校验景观实件，请稍候。';
  if(kitProblem)return kitProblem;
  if(q.hit)return '建筑与地图中 '+q.hit+' 个网格的包围盒相交。请调整位置再检查。';
  if(q.clash)return '当前铺地区与 '+q.clash+' 个网格的包围盒相交。可重选方向或调整建筑。';
  if(q.clearance<0)return '候选点位占用通行带，请调整位置。';
  return '';
 }

 function release(){
  if(!layer)return;
  layer.removeFromParent();
  layer.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
  layer=null;paintKey='';
 }
 function visualize(q,preview){
  release();
  const show=id=>done(id)||id===preview;
  if(!q||!show('site'))return;
  const g=new T.Group();g.name='gmt-flow-layer';g.userData={scope:'local-design',protected:true,review:'candidate'};
  g.position.set(q.x,0,q.z);g.rotation.y=q.angle;
  layer=g;scene.add(g);
  if(edition){if(kit)bodyLayer(g,q,show);return}
  // Merge small prisms by layer. Their measurements are indicative design
  // dimensions only. The imported map and its protected meshes stay intact.
  const source=new T.BoxGeometry(),cube=source.toNonIndexed(),p=cube.attributes.position;
  source.dispose();
  let pos=[],colors=[];
  function block(x,y,z,w,h,d,tone){
   const c=new T.Color(tone);
   for(let i=0;i<p.count;i++){
    pos.push(x+p.getX(i)*w,y+p.getY(i)*h,z+p.getZ(i)*d);
    colors.push(c.r,c.g,c.b);
   }
  }
  function batch(name,roughness=.87){
   if(!pos.length)return;
   const geo=new T.BufferGeometry();
   geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
   geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.computeVertexNormals();
   const m=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness}));
   m.name='flow-'+name;m.userData={protected:true,role:name,proposal:true};
   m.receiveShadow=true;g.add(m);pos=[];colors=[];
  }
  const shade=show('lighting')?variant('lighting'):0;
  const palette=[[0xd4c7b3,0xddd2bf,0x876e56],[0xb2c1c6,0xbdcdd0,0x60757d],[0xd2a78a,0xe0b99a,0x885b46]][shade];
  if(show('paving')){
   const joint=show('components')?variant('components'):0;
   const gap=[.016,.021,.026][joint];
   block(0,.003,0,9.6,.006,4.8,palette[2]);
   for(let j=0;j<q.rows;j++){
    const stagger=joint===1&&j%2===1;
    for(let i=0;i<q.cols+Number(stagger);i++){
     const start=Math.max(0,i-Number(stagger)*.5),end=Math.min(q.cols,i+1-Number(stagger)*.5);
     const trim=joint===2&&(!i||i===q.cols-1||!j||j===q.rows-1);
     block(-4.8+(start+end)*q.tileW*.5,.019,-2.4+(j+.5)*q.tileD,(end-start)*q.tileW-gap,.026,q.tileD-gap,trim?palette[2]:palette[(i+j)%2]);
    }
   }
   batch('paving',[.87,.68,.95][shade]);
  }else{
   block(0,.005,0,9.6,.01,4.8,0xbad4e3);batch('study');
  }
  if(show('layout')){
   const style=variant('assets');
   for(const [i,[x,z]] of q.points.entries()){
    if(!show('assets'))block(x,.075,z,.48,.09,.48,0x276e99);
    else if(style===2?i%2===1:style===0&&i>=2){
     block(x,.48,z,1.3,.1,.46,0xa96943);
     for(const s of [-1,1])block(x+s*.49,.23,z,.12,.42,.36,0x4c514c);
    }else if(style===2||(style===1&&i>=2)){
     block(x,.45,z,.16,.84,.16,0x404b52);block(x,.97,z,.34,.26,.34,0xffdfa0);
    }else{
     const tree=style===1;
     block(x,.18,z,.9,.30,.9,0x8d8e78);
     if(tree)block(x,.96,z,.16,1.5,.16,0x785e49);
     block(x,tree?1.91:.55,z,1.14,tree?1.05:.54,1.12,0x578569);
     block(x,tree?2.47:.84,z,.77,tree?0.5:.22,.79,0x89aa70);
    }
   }
   batch(show('assets')?'props':'points');
  }
  if(show('assembly')){
   for(const s of [-1,1])block(s*(q.width*.5+.045),.034,0,.09,.004,4.8,palette[2]);
   batch('edge');
  }
  if(show('lighting')){
   const glow=new T.PointLight([0xffdc9a,0xdaeaff,0xfff3db][shade],[7,10,9][shade],5);
   glow.position.set(2.9,1.8,0);glow.name='flow-light';g.add(glow);
  }
  cube.dispose();
 }
 function syncVisibility(confirmedOnly=false,mounted){
  // Export may run from the building tab while its edits still await map
  // approval. Use the saved map placement and never persist this override.
  const old=record;
  exportOnly=confirmedOnly;
  try{
   if(confirmedOnly&&edition&&!kit&&(mounted||record)?.steps?.site?.confirmedAt)throw Error(kitProblem||'请等待景观资源校验完成');
   if(confirmedOnly&&mounted!==undefined)record=sanitize(mounted);
   syncLayer(confirmedOnly);
  }finally{record=old;exportOnly=false}
 }
 function syncLayer(confirmedOnly){
  if(!groundMap||!metaMap||!root){
   release();lastMap=null;bounds=null;
   return;
  }
  if(!confirmedOnly&&zone!==2&&zone!==3){if(layer)layer.visible=false;return}
  const preview=!confirmedOnly&&zone===2&&active&&!popup.hidden&&enabled(byId(active))?active:'';
  // Do not display or export the preceding proposal after an input changes.
  const matches=confirmedOnly?record.site.startsWith(sitePrefix()):record.site===siteKey();
  if(!matches||!done('site')&&preview!=='site'){release();return}
  const anchor=entry('site').anchor;
  const key=String(!!kit)+'|'+preview+'|'+record.site+'|'+anchor+'|'+steps.map(s=>done(s.id)?variant(s.id):preview===s.id?'p'+variant(s.id):'-').join('');
  if(key!==paintKey||groundMap!==lastMap){
   const q=survey();
   if(q&&anchor)[q.x,q.z]=anchor;
   visualize(q,preview);paintKey=key;
  }
  if(layer)layer.visible=confirmedOnly||(!compare&&view===0&&!focusOnly);
 }
 function focus(q,id){
  if(!q)return;
  if(id==='composite'){
   const v=variant(id);frame(v?1:0,v===2);return;
  }
  if(id==='visual'){
   const side=[0,-.67,.67][variant(id)];
   const d=new T.Vector3(side,1.6,2.26),a=new T.Vector3(side,1.6,-2.40);
   const rotate=v=>v.applyAxisAngle(new T.Vector3(0,1,0),q.angle).add(new T.Vector3(q.x,0,q.z));
   orbit.target.copy(rotate(a));camera.position.copy(rotate(d));camera.zoom=1;
   span=6;orbit.update();resize();return;
  }
  if(steps.some(s=>s.id===id&&s.index<7)&&id!=='site'){
   frame(id==='lighting'?0:1);
   const aim=new T.Vector3(q.x,0,q.z);
   // Keep the entire paving patch to the left of the floating details.
   const rect=$('view').getBoundingClientRect(),overlap=Math.max(0,rect.right-popup.getBoundingClientRect().left);
   const free=rect.width-overlap;
   span=13;
   if(free>=244&&overlap>0&&rect.height>0){
    const aspect=rect.width/rect.height;
    span=Math.max(13,12*rect.width/free/Math.max(.73*aspect,1));
    const shift=.5*span*Math.max(.73*aspect,1)*overlap/rect.width;
    aim.addScaledVector(new T.Vector3(1,0,0).applyQuaternion(camera.quaternion),shift);
   }
   camera.position.add(aim.clone().sub(orbit.target));orbit.target.copy(aim);orbit.update();resize();
  }
 }

 function close(){
  const last=active;
  popup.hidden=true;active='';
  refresh();
  if(last&&zone===2)$('gmtFlow')?.querySelector('[data-flow-step="'+last+'"]')?.focus({preventScroll:true});
 }
 const makeButton=(id,text,classes='border')=>'<button id="'+id+'" class="'+classes+'" type="button">'+text+'</button>';
 function positionControls(){
  return '<div class="flowXY">'+['x','z'].map((k,i)=>
   '<label>'+(i?'南向 Z':'东向 X')+' · m<input aria-label="'+k+'" type="number" min="-50000" max="50000" step=".01" id="loc'+k+'" value="'+state[k]+'"></label>').join('')+
   '<label>旋转 · °<input id="flowYaw" aria-label="旋转角度" type="number" min="-180" max="180" step="1" value="'+state.yaw+'"></label></div>'+
   '<div class="flowActions">'+makeButton('center','定位建筑')+makeButton('plan','查看全图')+makeButton('turn','旋转 90°')+'</div>';
 }
 function wirePosition(){
  $('center').onclick=()=>frame(1);$('plan').onclick=()=>frame(1,true);
  $('turn').onclick=()=>change({yaw:state.yaw>90?state.yaw-270:state.yaw+90});
  for(const k of ['x','z','yaw']){
   const field=$(k==='yaw'?'flowYaw':'loc'+k);
   field.onchange=()=>{
    const value=field.valueAsNumber;
    if(!Number.isFinite(value)||Math.abs(value)>Number(field.max)){field.value=state[k];notify('数值超出允许范围',true);return}
    change({[k]:value});
   };
  }
 }
 function details(id,q){
  if(edition&&!kit&&id!=='site')return '';
  if(kit){
   const pave=pavingPlan(),props=propPlan();
   if(id==='paving'||id==='components'){
    const parts=[...new Set(pave.tiles.map(t=>t[0]))];
    return row('实铺范围','9.6 × 4.8 m')+row('铺装',label('paving'))+
     row('拼接',pave.name)+row('模数',pave.module.join(' × ')+' mm')+row('纵横缝',pave.joints.join(' / ')+' mm')+
     row('铺装净面积',pave.net.toFixed(2)+' m²')+row('完成面','基准面上 16 mm')+
     parts.map(code=>row(code+' · '+kit.models[code].name,pave.tiles.filter(t=>t[0]===code).length+' 件')).join('')+
     row('排砖校验',pave.proof.slice(0,12))+'<p>替换构件时保留原图。铺地模块已核对越界、重叠与窄切块。</p>';
   }
   if(id==='assets')return row('布点规则',label('layout'))+
    props.items.map(({code},i)=>row('点 '+(i+1)+' · '+code,kit.models[code].name)).join('')+
    row('装配记录',props.receipt.slice(0,12))+'<p>使用景观元素库的原始模型。重 roll 可更换实件组合，入库与正式验收另行处理。</p>';
   if(id==='assembly')return row('拼接',pave.name)+row('实件组合',props.name)+
    row('中央通行带',q.width.toFixed(1)+' m')+row('距通行带最小余量',q.clearance.toFixed(2)+' m')+
    row('与地图障碍包围盒相交',q.clash+' 处')+row('装配复核',props.proof.slice(0,12))+
    '<p>当前组合已通过 Blender 重开、接地与净空复核。请结合实际地图核对门口、高差和道路连通。</p>';
   if(id==='lighting')return row('铺地',label('paving'))+row('实件组合',props.name)+
    row('场地附加光',['暖色','冷色','中性'][variant(id)])+
    '<p>保留构件的原始材质与贴图。附加光用于预览，不写入导出的模型。</p>';
  }
  switch(id){
   case 'site':return (q?row('地图',metaMap.name)+row('要素',metaMap.count+' 项')+
    row('建筑投影包围盒',q.w.toFixed(2)+' × '+q.d.toFixed(2)+' m'):'')+
    '<p>单击画布调整建筑位置，或输入坐标。重 roll 可换候选通行方向。</p>'+positionControls();
   case 'paving':return row('试铺范围','9.6 × 4.8 m')+row('模数',q.tileW+' × '+q.tileD+' m')+
    row('模数网格',q.cols+' 列 × '+q.rows+' 行')+row('试铺顶面','基准面上 32 mm')+'<p>保留建筑与原地表，接缝和收边在构件库确认。</p>';
   case 'layout':return row('点位',q.points.length+' 个')+row('布点区域',label('site')+'通道两侧')+
    '<p>以通行带中心为原点，横向与纵向偏移单位为米。</p>'+
    q.points.map(([x,z],i)=>row('点 '+(i+1),x.toFixed(2)+' / '+z.toFixed(2))).join('');
   case 'components':return row('铺地',label('paving'))+row('缝宽',[16,21,26][variant(id)]+' mm')+
    row('含切砖件数',q.cols*q.rows+(variant(id)===1?Math.floor(q.rows/2):0)+' 件')+
    '<p>构件依据当前砖宽和行数生成，调整铺地后需复核拼接。</p>';
   case 'assets':return row('点位规则',label('layout'))+row('植物与街具',q.points.length+' 处')+
    '<p>以本机几何示意核对点位和体量。具体品种和型号请在素材库选定。</p>';
   case 'assembly':return row('铺地分支',label('paving')+' · '+label('components'))+
    row('排布分支',label('layout')+' · '+label('assets'))+row('净宽',q.width.toFixed(1)+' m')+
    row('点位距通行带余量',q.clearance.toFixed(2)+' m')+
    row('候选区与障碍包围盒相交',q.clash+' 处')+
    '<p>按点位半宽 0.68 m 预检。须另核实际门口、地面高差和通向道路的路径。</p>';
   case 'lighting':return row('场地附加光',['暖色','冷色','中性'][variant(id)])+
    row('当前主墙',state.color)+row('建筑面集',book.slots.length+' 项')+
    '<p>只对候选层设置铺装材质和试验灯。原材质槽与全场灯光不改写。</p>';
   case 'composite':return row('当前画风',styleLabels[styles.indexOf(state.style)]||state.style)+
    row('曝光 EV',state.exposure.toFixed(2))+row('饱和度',state.saturation.toFixed(2))+
    '<p>以现有后期参数合成建筑与场地。点击画布上方相机按钮可保留当前画面。</p>';
   case 'visual':return row('观察高度','1.60 m')+row('通行带宽度',q.width.toFixed(1)+' m')+
    '<p>使用正交相机核对人视高度与遮挡。验收意见保存在当前地图方案中，供下轮设计查阅。</p>'+
    '<label for="flowFeedback">验收反馈（选填）</label><textarea id="flowFeedback" rows="3" maxlength="480" placeholder="记录通行、接地或遮挡问题">'+esc(record.feedback)+'</textarea>';
  }
 }
 function showStep(){
  const s=byId(active);if(!s){popup.hidden=true;return}
  const {id,index,name}=s, q=survey(),needs=waiting(s),reason=blocker(q);
  const completed=done(id),ok=enabled(s)&&!reason;
  const ack=id==='site'&&q?.adjacent&&!completed;
  popup.hidden=false;
  popup.innerHTML='<div class="flowHead"><b id="flowTitle">'+(index+1)+'　'+name+'</b>'+
   '<button class="icon" id="flowClose" type="button" aria-label="关闭流程明细">'+icon('close')+'</button></div>'+
   '<div class="flowBody">'+(completed?'<small>本方案已确认　'+esc(new Date(entry(id).confirmedAt).toLocaleString())+'</small>':'')+
   (needs.length?'<p>先确认'+needs.map(k=>'「'+byId(k).name+'」').join('和')+'。</p>':
    '<div class="box">'+esc(label(id))+'<small>'+esc(s.desc)+' · 本机候选</small></div>'+
    (compare||view!==0||focusOnly?'<p class="flowWarn">当前视图已隐藏场地，请切回材质视图并退出对照或聚焦。</p>':'')+
    (q||id==='site'?details(id,q):'')+
    (q?.adjacent?'<p class="flowWarn">建筑或候选区超出地图包围盒。当前仅可核对相邻待放区的本机草案。</p>':'')+
    (reason?'<p class="flowWarn" role="status">'+esc(reason)+'</p>':'')+
    (!metaMap?makeButton('flowImport','前往前期分析'):'')+
    (ok&&ack?'<label class="flowAck"><input type="checkbox" id="flowSiteAck">仅确认待放区设计</label>':'')+
    (completed?'<p>重 roll 会撤回本步及相关后续步骤的确认。</p>':''))+'</div>'+
   '<div class="flowActions flowFooter">'+makeButton('flowReroll','重 roll')+makeButton('flowConfirm',completed?'已确认':'确认','primary')+'</div>';
  $('flowClose').onclick=close;
  if($('flowImport'))$('flowImport').onclick=()=>{close();go(0)};
  if(id==='site')wirePosition();
  if($('flowFeedback'))$('flowFeedback').oninput=e=>{record.feedback=e.target.value.slice(0,480);changed()};
  const confirm=$('flowConfirm'),reroll=$('flowReroll'),ackBox=$('flowSiteAck');
  confirm.disabled=!ok||completed||!!ackBox;
  if(ackBox)ackBox.onchange=()=>{confirm.disabled=!ackBox.checked};
  reroll.disabled=!enabled(s)||(!ok&&id!=='site');
  reroll.onclick=()=>{
   if(active!==id||!enabled(s))return;
   const v=(variant(id)+1)%variants[id].length;forget(id);
   record.steps[id]={variant:v};notice='';refresh();focus(survey(),id);changed();
   $('flowReroll')?.focus({preventScroll:true});
  };
  confirm.onclick=()=>{
   if(active!==id||completed||reconcile()){refresh();return}
   const current=survey();
   if(!enabled(s)||blocker(current)||id==='site'&&current.adjacent&&!ackBox?.checked){refresh();return}
   record.steps[id]={variant:variant(id),confirmedAt:stamp(),...(id==='site'?{adjacent:current.adjacent,anchor:[current.x,current.z]}:{})};
   notice='';close();changed();
   if(id==='visual')notify('本机设计已确认。请保存当前方案，正式验收由工单处理。');
  };
 }

 function refresh(){
  const panel=$('gmtFlow');
  if(!panel||zone!==2){popup.hidden=true;active='';syncVisibility();return}
  const completed=steps.filter(s=>done(s.id)).length;
  panel.innerHTML='<div class="flowProgress"><b>流程设计</b><span>'+completed+' / '+steps.length+' 已确认</span></div>'+
   '<div class="flowMeter" aria-hidden="true"><div style="width:'+100*completed/steps.length+'%"></div></div>'+
   '<small class="flowSource" role="status">'+esc(kitBusy?'正在校验景观实件…':kitProblem||(kit?'实件库已载入 · '+Object.keys(kit.models).length+' 个模型':'未配置实件库 · 仅几何示意'))+'</small>'+
   (!metaMap?'<p>先载入地图或白模，再确认场地。</p>':'')+
   (notice?'<p role="status">'+esc(notice)+'</p>':'')+
   '<div class="flowSteps">'+steps.map(s=>{
    const id=s.id,on=done(id),todo=waiting(s),stepState=on?'done':todo.length?'wait':'ready';
    const branch=['paving','components'].includes(id)?'铺地':(['layout','assets'].includes(id)?'排布':'');
    const desc=on?label(id):s.desc;
    return '<button type="button" class="flowStep" data-flow-step="'+id+'" data-status="'+stepState+
     '" aria-controls="flowDetail" aria-expanded="'+(id===active)+'" aria-label="'+s.name+'，'+(on?'已确认':todo.length?'待前置步骤':'查看明细')+'">'+
     '<span class="flowNo">'+(on?checkmark:s.index+1)+'</span><span class="flowLabel">'+
     '<b>'+s.name+'</b><small>'+esc(desc)+'</small></span>'+(branch?'<span class="flowChip">'+branch+'</span>':'')+
     '<span aria-hidden="true">›</span></button>';
   }).join('')+'</div><small>铺地与排布可并行，装配时互检。勾选仅记录本机方案。</small>';
  for(const b of panel.querySelectorAll('[data-flow-step]'))b.onclick=()=>{
   const id=b.dataset.flowStep;
   if(id===active){close();return}
   reconcile();active=id;refresh();
   if(enabled(byId(id))&&id!=='site'&&!blocker(survey()))focus(survey(),id);
   $('flowClose').focus({preventScroll:true});
  };
  showStep();syncVisibility();session?.redraw();
 }
 function render(target){
  reconcile();target.innerHTML='<div id="gmtFlow"></div>';
  refresh();
 }
 function read(){
  reconcile();
  return structuredClone(record);
 }
 function dismiss(){
  if(!active)return;
  if(zone!==2||!$('gmtFlow')){
   active='';popup.hidden=true;
  }else if(matchMedia('(max-width:850px)').matches&&!$('right').classList.contains('open')){
   close();
  }
 }
 new MutationObserver(dismiss).observe($('detail'),{childList:true});
 new MutationObserver(dismiss).observe($('right'),{attributes:true,attributeFilter:['class']});
 window.addEventListener('resize',dismiss);
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&active&&!document.querySelector('dialog[open]')&&!e.isComposing){e.preventDefault();close()}
 });
 function recheckFrom(id){
  if(!['site','lighting','composite'].includes(id))throw Error('复查步骤无效');
  forget(id);active='';popup.hidden=true;reconcile();
  notice='方案已调整，请从「'+byId(id).name+'」开始重新确认。';
  refresh();changed();
 }
 const kitReady=edition?loadKit().catch(e=>{
  kitProblem='景观实件不可用 · '+String(e?.message||'请重新载入').slice(0,100);
  return false;
 }).finally(()=>{
  kitBusy=false;paintKey='';
  if(ready)refresh();
 }):Promise.resolve(true);
 window.gmtFlow=Object.freeze({render,read,restore,invalidate,syncVisibility,recheckFrom,ready:kitReady});
})();
