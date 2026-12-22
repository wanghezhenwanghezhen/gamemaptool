import {profiles} from './architecture-profiles.js';
import {loadPalette,findPaletteEntry} from './palette-feed.js';

const cases=new WeakMap();
export const shopCase=root=>cases.get(root);
export const shopMap='repair-p08';
export const shopBuildingMap='repair-p08-building';
const wallId='p08/0/1';
export const wallStyles=Object.freeze(['none','soft','reign','marvel','accent','pokemon','verse','letter']);
export const wallStyle=id=>wallStyles.includes(id)?id:'none';
const regionNames={wall:'主墙',roof:'屋顶',openings:'门窗楼梯',glazing:'透明玻璃',paving:'铺地',protected:'保护构件'};
const metadata=async()=>{const r=await fetch('local-shop-review/bindings.json');if(!r.ok)throw Error('本机尚未配置商店样板');return r.json();};
const digest=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
function lab(rgb){
  const [r,g,b]=rgb,l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
  return [.2104542553*l+.793617785*m-.0040720468*s,1.9779984951*l-2.428592205*m+.4505937099*s,.0259040371*l+.7827717662*m-.808675766*s];
}
// Matching is limited to an admitted opaque, untextured face set and its semantic swatches.
// Low-chroma warm stone can still be colored. Only neutral RGB (within one code value) qualifies.
function isUncolored(material){
  if(!material?.color||material.map||material.vertexColors||material.transparent)return false;
  const rgb=material.color.getHexString().match(/../g).map(k=>parseInt(k,16));
  return Math.max(...rgb)-Math.min(...rgb)<=1;
}
export function nearestUncolored(T,material,candidates,binding){
  if(binding||!isUncolored(material)||!candidates.length)return binding??null;
  const src=lab(material.color.toArray()),dist=c=>Math.hypot(...lab(new T.Color(c.hex).toArray()).map((v,i)=>v-src[i]));
  return candidates.reduce((a,b)=>dist(b)<dist(a)?b:a);
}
export async function wallSwatches(meta){
  const palette=await loadPalette('hkia'),ranked=meta.wall.rankedCandidates;
  if(palette.sha256!==meta.palette.sha256||palette.version!==meta.palette.version)
    throw Error('HKIA 色板与样板的固定版本不同');
  const ids=ranked.map(row=>row.id).sort().join(',');
  if(ids!=='130,132,198')throw Error('主墙同类色卡范围不完整');
  return ranked.map(row=>{
    const entry=findPaletteEntry(palette,row.id,'M');
    if(row.step!=='M'||entry?.hex.toUpperCase()!==row.hex.toUpperCase())throw Error('主墙色卡与交接记录不同');
    return entry;
  });
}
export async function loadShop(T,plugins,provided=null,wholeBuilding=false){
  const meta=await metadata(),url='local-shop-review/baseline.glb';
  const res=provided?null:await fetch(url);if(res&&!res.ok)throw Error('商店 GLB 读取失败');
  const bytes=provided??await res.arrayBuffer(),hash=await digest(bytes);
  if(hash!==meta.baselineSHA&&hash!==meta.wallOnlySHA)throw Error('商店模型版本与分区绑定不一致');
  const parts=[],indexed=new Map(meta.slots.map(s=>[s.mesh+'/'+s.primitive,s]));
  const binder=parser=>({name:'ScopedShopParts',afterRoot(gltf){
    gltf.scene.traverse(mesh=>{
      if(!mesh.isMesh)return;
      const refs=parser.associations.get(mesh),idx=refs?.meshes,prim=refs?.primitives;
      const slot=indexed.get(idx+'/'+prim);
      const actualMat=parser.associations.get(mesh.material)?.materials;
      let parent=mesh,node;
      while(parent){const n=parser.associations.get(parent)?.nodes;if(n!==undefined){node=parser.json.nodes[n];break;}parent=parent.parent;}
      if(!slot||!node||node.mesh!==idx||slot.material!==actualMat)throw Error('商店面集与 glTF 原有绑定不同');
      const editable=slot.region==='wall',id='p08/'+idx+'/'+prim;
      const tri=(mesh.geometry.index?.count??mesh.geometry.attributes.position.count)/3;
      const mat=mesh.material,originalHex='#'+mat.color.getHexString().toUpperCase();
      if(editable&&(id!==wallId||node.name!==meta.wall.node||mat.name!==meta.wall.semanticMaterial||tri!==3104||
          originalHex!==(hash===meta.baselineSHA?'#ECD7AC':'#B793D0')))throw Error('主墙范围校验失败');
      // Keep coplanar primitives in source order across GLTFLoader's asynchronous material creation.
      mesh.renderOrder=idx*100+prim;
      const name=node.name+' / '+mat.name;
      Object.assign(mesh.userData,{entityId:id,entityName:editable?'故宫文物修理中心':name,category:/铺地|paving/i.test(name)?'ground':'building',
        materialRoles:[{role:editable?'facade':null,key:mat.name}],protected:!editable});
      parts.push({id,mesh,name,sourceMaterial:mat,node:node.name,material:mat.name,originalHex,tri,region:slot.region,primitive:prim,meshIndex:idx});
    });
  }});
  const root=await window.decodeAssetBytes(bytes,[...plugins,binder]),wall=parts.find(p=>p.id===wallId);
  if(!wall||parts.length!==indexed.size||new Set(parts.map(p=>p.id)).size!==parts.length)throw Error('商店可见面集不完整');
  if(wholeBuilding){
    // The two entries share verified source bytes but save independent recipes.
    Object.assign(root.userData,{entityId:'p08-building',entityName:'故宫文物修理中心',category:'shop'});
    const roles={wall:'shop',roof:'shopRoof',glazing:'glass',paving:'paving'};
    for(const part of parts){
      const data=part.mesh.userData;
      delete data.entityId;
      const role=roles[part.region]??(part.region==='openings'?
        (/stair|step|台阶|楼梯/i.test(part.name)?'steps':/door|门框/i.test(part.material)?'entryTrim':'window'):null);
      data.materialRoles=[{role,key:part.material}];
      data.protected=part.region==='protected';
    }
    return root;
  }
  const masks=new Map(),coverage=new Map(),unlit=new Map();
  function flatMaterial(cache,key,options){
    if(!cache.has(key))cache.set(key,new T.MeshBasicMaterial({toneMapped:false,fog:false,...options}));
    return cache.get(key);
  }
  const normal=new T.MeshNormalMaterial(),silhouette=new T.MeshBasicMaterial({color:0xffffff,toneMapped:false});
  const size=new T.Vector2();let target=null,selected=wallId;
  const chosen=meta.wall.rankedCandidates.find(c=>c.id==='130'&&c.step==='M'&&c.hex==='#B793D0');
  if(!chosen)throw Error('受控墙面候选缺失');
  const config={source:'hkia',id:'130',step:'M',hex:chosen.hex,version:meta.palette.version,sha256:meta.palette.sha256};
  const bound=hash===meta.wallOnlySHA?config:null;
  const resolved=bound??(isUncolored(wall.mesh.material)?nearestUncolored(T,wall.mesh.material,await wallSwatches(meta),null):null);
  function withView(scene,view,draw){
    if(view==='lit')return draw();
    const prior=parts.map(p=>p.mesh.material),bg=scene.background,fog=scene.fog;
    try{
      scene.background=new T.Color(view==='coverage'?0:view==='parts'?0x151b20:0x262b30);scene.fog=null;
      for(const p of parts){
        const mat=p.mesh.material;
        if(view==='unlit'){
          if(!unlit.has(mat))unlit.set(mat,new T.MeshBasicMaterial({map:mat.map,vertexColors:mat.vertexColors,toneMapped:false}));
          const m=unlit.get(mat);m.color.copy(mat.color);p.mesh.material=m;
        }else if(view==='parts'||view==='selection'){
          const region=view==='selection'?(p.id===selected?'wall':'protected'):p.region;
          p.mesh.material=flatMaterial(masks,region+'/'+mat.side,{color:meta.maskColors[region],side:mat.side});
        }else if(view==='coverage'){
          // Preserve the actual depth test and fractional wall visibility through the glass.
          p.mesh.material=flatMaterial(coverage,p.id,{color:p.id===wallId?0xffffff:0,side:mat.side,
            transparent:mat.transparent,opacity:mat.opacity,depthWrite:mat.depthWrite,alphaTest:mat.alphaTest});
        }else p.mesh.material=view==='normals'?normal:silhouette;
      }
      return draw();
    }finally{parts.forEach((p,i)=>p.mesh.material=prior[i]);scene.background=bg;scene.fog=fog;}
  }
  function maskTexture(renderer,scene,camera){
    renderer.getDrawingBufferSize(size);
    if(!target)target=new T.WebGLRenderTarget(size.x,size.y,{minFilter:T.NearestFilter,magFilter:T.NearestFilter});
    else if(target.width!==size.x||target.height!==size.y)target.setSize(size.x,size.y);
    const old=renderer.getRenderTarget(),shadow=renderer.shadowMap,auto=shadow.autoUpdate,needs=shadow.needsUpdate;
    try{shadow.autoUpdate=false;shadow.needsUpdate=false;renderer.setRenderTarget(target);withView(scene,'coverage',()=>renderer.render(scene,camera));return target.texture;}
    finally{renderer.setRenderTarget(old);shadow.autoUpdate=auto;shadow.needsUpdate=needs;}
  }
  let referenceTarget=null;
  const referenceView=new T.Matrix4(),referenceProjection=new T.Matrix4();
  function nativeReference(renderer,scene,camera){
    renderer.getDrawingBufferSize(size);camera.updateWorldMatrix(true,false);
    const resized=!referenceTarget||referenceTarget.width!==size.x||referenceTarget.height!==size.y;
    if(!resized&&referenceView.equals(camera.matrixWorldInverse)&&referenceProjection.equals(camera.projectionMatrix))
      return referenceTarget.texture;
    if(!referenceTarget){
      const type=renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType;
      referenceTarget=new T.WebGLRenderTarget(size.x,size.y,{type,minFilter:T.LinearFilter,magFilter:T.LinearFilter});
    }else if(resized)referenceTarget.setSize(size.x,size.y);
    const previous=renderer.getRenderTarget(),working=wall.mesh.material;
    try{
      wall.mesh.material=wall.sourceMaterial;renderer.setRenderTarget(referenceTarget);renderer.render(scene,camera);
      referenceView.copy(camera.matrixWorldInverse);referenceProjection.copy(camera.projectionMatrix);
      return referenceTarget.texture;
    }finally{wall.mesh.material=working;renderer.setRenderTarget(previous);}
  }
  async function trial(){
    const cards=await wallSwatches(meta);
    return cards.find(card=>card.id===chosen.id);
  }
  function focusPart(){
    const part=parts.find(p=>p.id===selected),box=new T.Box3().setFromObject(part.mesh,true);
    const pivot=box.getCenter(new T.Vector3()),ext=box.getSize(new T.Vector3());
    if(part===wall){pivot.z+=ext.z*.34;pivot.y-=ext.y*.04;}
    return {pivot,distance:Math.max(1,Math.max(ext.x,ext.y,ext.z)*.86)};
  }
  // All building parts are in the same asset coordinate system, including both vaulted roofs.
  root.updateWorldMatrix(true,true);
  const annotationBox=new T.Box3().makeEmpty(),invRoot=root.matrixWorld.clone().invert();
  for(const part of parts.filter(p=>p.region==='roof')){
    const mesh=part.mesh;mesh.geometry.computeBoundingBox();
    annotationBox.union(mesh.geometry.boundingBox.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(invRoot,mesh.matrixWorld)));
  }
  const annotationBounds=e=>e.id===wallId&&!annotationBox.isEmpty()?{owner:root,box:annotationBox}:null;
  const state={annotationBounds,parts,wall,config,resolved,focusPart,nativeReference,wallBaselineSHA:meta.baselineSHA,selectPart(id){if(parts.some(p=>p.id===id))selected=id;},hash,withView,maskTexture,trial,
    allowed:entry=>entry?.source==='hkia'&&entry.sha256===config.sha256&&entry.id==='130'&&entry.step==='M'&&entry.hex?.toUpperCase()===config.hex,
    info:()=>parts.map(p=>({id:p.id,node:p.node,mesh:p.meshIndex,primitive:p.primitive,material:p.material,triangles:p.tri,region:p.region,source:p.originalHex,hex:'#'+p.mesh.material.color.getHexString().toUpperCase()})),
    dispose(){target?.dispose();referenceTarget?.dispose();normal.dispose();silhouette.dispose();for(const m of [...masks.values(),...coverage.values(),...unlit.values()])m.dispose();}
  };cases.set(root,state);return root;
}
export function wallControls(info,stage,onChange){
  const get=id=>document.getElementById(id),pane=get('shopControls');
  document.body.classList.toggle('shop-review',Boolean(info));pane.hidden=!info;if(!info)return;
  get('shopText').textContent='15 × 10 米 · 33 个材质面集。仅 SM_21_01_建筑墙体 的 MAT_wall 主墙开放试色。';
  const select=get('shopPart');select.replaceChildren(...info.parts.map(p=>new Option(regionNames[p.region]+' · '+p.name,p.id)));
  select.value=wallId;
  const style=get('shopStyle'),trial=get('shopTrial'),reset=get('shopReset');
  style.replaceChildren(...wallStyles.map(id=>new Option(id==='none'?'保留原材质':profiles[id].name,id)));
  style.onchange=()=>onChange('style',style.value);
  get('shopClose').onclick=()=>onChange('close');
  get('shopOverview').onclick=()=>onChange('overview');
  const view=get('shopView'),initial=new URLSearchParams(location.search).get('reviewView');
  view.value=[...view.options].some(o=>o.value===initial)?initial:'lit';
  let loading=false,sequence=0;
  select.onchange=()=>{
    const p=info.parts.find(x=>x.id===select.value),mat=p.sourceMaterial;
    const editable=p.id===wallId;
    info.selectPart(p.id);style.disabled=reset.disabled=!editable;trial.disabled=!editable||loading;
    get('shopPartInfo').textContent=p.tri+' 三角 · '+p.originalHex+' · '+(editable?'主墙可试色':'保护区，只读');
    const tex=mat.map?.image;
    get('shopNative').textContent=mat.name+' · 原生 PBR · 粗糙度 '+mat.roughness.toFixed(2)+' · 金属度 '+mat.metalness.toFixed(2)+' · '+(tex?'底色贴图 '+tex.width+' × '+tex.height:'底色来自材质色值');
    onChange('view');
  };
  select.onchange();get('shopView').onchange=()=>onChange('view');
  get('shopActions').hidden=stage!=='shader';
  trial.onclick=async()=>{
    const ticket=++sequence;loading=true;trial.disabled=true;
    try{
      const entry=await info.trial();
      if(ticket===sequence&&select.value===wallId)onChange('trial',entry);
    }catch(e){if(ticket===sequence&&document.getElementById('shopTrial').onclick===handler)get('shopTrialStatus').textContent=e.message;}
    finally{if(ticket===sequence&&trial.onclick===handler){loading=false;trial.disabled=select.value!==wallId;}}
  };
  const handler=trial.onclick;
  reset.onclick=()=>{sequence++;loading=false;trial.disabled=select.value!==wallId;onChange('trial',null);};
}

