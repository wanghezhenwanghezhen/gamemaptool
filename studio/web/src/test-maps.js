import {project} from './project.js';
import {loadShop,shopMap,shopBuildingMap} from './shop-wall.js';
const registered = {
  'ring2-building':{name:project.subjectLabel||'当前建筑',format:'glb'},
  ring2:{name:project.siteLabel||'当前地块',format:'glb'},
  'gray-shop': {name:'故宫商店 · 分件灰模', format:'glb'},
  [shopBuildingMap]: {name:'北京商店 · 整栋着色', format:'glb'},
  [shopMap]: {name:'北京商店 · 主墙专项试色', format:'parts'},
  palace: {name:'故宫核心街区', format:'glb'},
  old5313: {name:'5313 旧地图', format:'layers'},

};
export const testMaps=Object.freeze(Object.fromEntries(Object.entries(registered).filter(([id])=>project.maps.includes(id))));
export const examples=Object.freeze({postbox:'搪瓷邮筒'});
const storageKey='env-art.processing-map.v1';
export function chosenMap(stage,query=new URLSearchParams(location.search)){
  let stored;
  try{stored=sessionStorage.getItem(storageKey);}catch{}
  const retired=id=>id==='beijing155'||id==='beijing155-layers'||id==='new5313';
  if(retired(stored)){stored=null;try{sessionStorage.removeItem(storageKey);}catch{}}
  const requested=query.get('map');
  return [requested,query.get('sample'),query.has('resumeView')?stored:null,project.defaultMap].find(v=>Object.hasOwn(testMaps,v)||Object.hasOwn(examples,v))||'asset';
}
export function rememberMap(id){
  if(!Object.hasOwn(testMaps,id)&&!Object.hasOwn(examples,id))return;
  try{sessionStorage.setItem(storageKey,id);}catch{}
}
export function mapOptions(select){
  const current=new URLSearchParams(location.search).get('map');
  for(const [id,m] of Object.entries(testMaps)){
    if(!id.startsWith('ring2')&&id!==current)continue;
    select.add(new Option((id==='ring2'?'全地图 · ':id==='ring2-building'?'建筑 · ':'')+m.name,id));
  }
}
function register(group,id,name,category,editable){
  group.name=name;
  Object.assign(group.userData,{entityId:id,entityName:name,category,geometryState:editable?'baseline':'fixed',architectureRig:editable,mapEditable:editable});
}
function surfaceRole(raw){
  const s=String(raw||'');
  if(/road|asphalt/.test(s))return 'road';
  if(/roof|tile|cap/.test(s))return 'roof';
  if(s==='window')return 'window';
  if(/glass/.test(s))return 'glass';
  if(/door|trim/.test(s))return 'entryTrim';
  if(/^(stone|plinth|paving|path|ground)$/.test(s))return 'paving';
  return ({wall:'facade',column:'porch',band:'fascia',fascia:'fascia',ridge:'ridge',seam:'ridge'})[s]??null;
}
function meshSlice(T,mesh,start,end){
  const src=mesh.geometry,geom=new T.BufferGeometry(),indices=[],box=new T.Box3(),point=new T.Vector3();
  for(const [key,attr] of Object.entries(src.attributes))geom.setAttribute(key,attr);
  const pos=src.getAttribute('position');
  for(let i=start;i<end;i++){
    const ix=src.index?src.index.getX(i):i;
    indices.push(ix);box.expandByPoint(point.fromBufferAttribute(pos,ix));
  }
  geom.setIndex(indices);geom.boundingBox=box;geom.boundingSphere=box.getBoundingSphere(new T.Sphere());
  return new T.Mesh(geom,mesh.material);
}
function groupMap(T,source,meta){
  const root=new T.Group(),groups=new Map();
  source.updateMatrixWorld(true);
  function add(mesh,owner,transform,role){
    const id=owner||'site',data=meta.entities[id],road=role==='road',fixed=id==='site'||road;
    if(!groups.has(id)){
      const group=new T.Group();register(group,id,data?.name??(road?'道路 '+id.slice(0,8):id==='site'?'地表与公共构件':id),fixed?'ground':data?.category??'building',!fixed);
      groups.set(id,group);root.add(group);
    }
    mesh.name=mesh.name||role;mesh.userData.architectureRole=surfaceRole(role);mesh.userData.entityId=undefined;
    mesh.matrix.copy(transform);mesh.matrix.decompose(mesh.position,mesh.quaternion,mesh.scale);
    groups.get(id).add(mesh);
  }
  const inputs=[];source.traverse(m=>{if(m.isMesh)inputs.push(m);});
  for(const m of inputs){
    let o=m,owner,ranges,role;
    while(o){owner??=o.userData.parcelId;ranges??=o.userData.parcelRanges;role??=o.userData.role;o=o.parent;}
    const matrix=m.matrixWorld.clone(),geo=m.geometry,limit=geo.index?.count??geo.attributes.position.count;
    role??=m.material.name||m.name;
    if(ranges?.length>1){
      for(let i=0;i<ranges.length;i++){
        const start=ranges[i].start,end=ranges[i+1]?.start??limit;
        if(end>start&&end<=limit)add(meshSlice(T,m,start,end),ranges[i].id,matrix,role);
      }
    }else add(m,owner??ranges?.[0]?.id,matrix,role);
  }
  for(const group of groups.values()){
    if(!group.userData.mapEditable)continue;
    const bounds=new T.Box3().setFromObject(group),base=bounds.getCenter(new T.Vector3());base.y=bounds.min.y;
    group.position.copy(base);for(const m of group.children)m.position.sub(base);
  }
  return root;
}
function addParcelPlan(T,root,entities,plan,boardSize){
  const [x0,y0,width,height]=plan.extent;
  const scale=Math.min(boardSize[0]/width,boardSize[1]/height);
  const rect=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
  function shape(points){
    return new T.Shape(points.map(([x,y])=>new T.Vector2((x-x0-width/2)*scale,(y0+height/2-y)*scale)));
  }
  function add(group,shapes,color,z,name,role){
    if(!shapes.length)return;
    const mesh=new T.Mesh(new T.ShapeGeometry(shapes),new T.MeshBasicMaterial({color}));
    mesh.name=name;mesh.userData.parcelPlan=true;mesh.userData.protected=true;
    mesh.position.set(0,0,z).sub(group.position);mesh.visible=false;group.add(mesh);
  }
  const site=entities.get('site');
  add(site,[shape(rect(x0,y0,width,height))],0xf7f4e7,.04,'规划范围','paving');
  add(site,plan.roads.map(([x,y])=>shape(rect(x,y,1,1))),0x999e98,.05,'道路占地','road');
  for(const lot of plan.lots){
    const group=entities.get(lot.id)||site;
    const color=/景观|园林|landscape/i.test(lot.category)?0xb1c7a5:/地标|landmark/i.test(lot.category)?0xcba68f:0xc4bfad;
    const footprint=shape(lot.points);
    add(group,[footprint],color,.06,group===site?lot.id:group.name,'facade');
    const outline=new T.LineLoop(new T.BufferGeometry().setFromPoints(footprint.getPoints()),new T.LineDashedMaterial({color:0x677166,dashSize:scale*.28,gapSize:scale*.14}));
    outline.computeLineDistances();outline.position.set(0,0,.065).sub(group.position);
    outline.visible=false;outline.userData.parcelPlan=true;group.add(outline);
  }
  root.userData.hasParcelPlan=true;
}
async function loadLayers(T,base,meta,id){
  const root=new T.Group(),[width,height]=meta.size,units=20/width,loader=new T.TextureLoader();
  const entities=new Map();
  const entries=[{id:'site',name:'铺地、道路与固定图层',category:'ground',rect:[0,0,width,height],file:meta.ground},...meta.entities];
  let next=0;
  async function worker(){
    while(next<entries.length){
      const i=next++,row=entries[i],[x,y,w,h]=row.rect,tex=await loader.loadAsync(base+row.file);
      tex.colorSpace=T.SRGBColorSpace;tex.minFilter=T.LinearFilter;tex.generateMipmaps=false;
      const mat=new T.MeshStandardMaterial({map:tex,roughness:1,metalness:0,alphaTest:i ? .5 : 0});
      const mesh=new T.Mesh(new T.PlaneGeometry(w*units,h*units),mat);
      if(!entities.has(row.id)){
        const group=new T.Group();register(group,row.id,row.name,row.category,i>0);root.add(group);entities.set(row.id,group);
      }
      const group=entities.get(row.id);mesh.position.set((x+w/2-width/2)*units,(height/2-y-h/2)*units,i*.0005);
      mesh.userData.compositeLayer=true;mesh.name=row.name;
      mesh.userData.originalLayer=new T.MeshBasicMaterial({map:tex,alphaTest:i ? .5 : 0,toneMapped:false,fog:false});
      group.add(mesh);
    }
  }
  const loaded=await Promise.allSettled(Array.from({length:6},worker));
  const failure=loaded.find(x=>x.status==='rejected');
  if(failure){root.traverse(m=>{if(m.isMesh){m.material.map.dispose();m.material.dispose();m.userData.originalLayer.dispose();m.geometry.dispose();}});throw failure.reason;}
  for(const group of entities.values()){
    if(!group.userData.mapEditable)continue;
    const bounds=new T.Box3().setFromObject(group),base=bounds.getCenter(new T.Vector3());base.y=bounds.min.y;
    for(const mesh of group.children)mesh.position.sub(base);group.position.copy(base);
  }
  root.userData.boardSize=[width*units,height*units];
  // Older local deliveries can still be viewed in their baked projection.
  const plan=await fetch('local-map-review/'+id+'-plan.json').then(r=>r.ok?r.json():null).catch(()=>null);
  if(plan)addParcelPlan(T,root,entities,plan,root.userData.boardSize);
  return root;
}
// Optional source-specific daylight adjustment for reviewed non-luminous architectural surfaces.
const reviewedEmission=new WeakMap();
export function applyWorldDaylight(root,enabled){
  for(const row of reviewedEmission.get(root)??[]){
    const m=row.mesh.material;
    if(m?.isMeshStandardMaterial)m.emissiveIntensity=enabled?0:row.sourceIntensity;
  }
}
function bindWorldDaylight(root,meta,data){
  if(data?.sha256!==meta.sha256)return 0;
  const selected=[],excluded=new Set();
  function scan(node,parcel){
    const id=node.userData.parcelId??parcel,m=node.material;
    if(node.isMesh){
      if(m?.isMeshStandardMaterial&&data.parcels[id]?.includes(m.name)&&m.emissive?.getHex()===0xffffff&&m.emissiveIntensity===1&&!m.emissiveMap)
        selected.push({mesh:node,original:m,sourceIntensity:m.emissiveIntensity});
      else for(const mat of Array.isArray(m)?m:[m])excluded.add(mat);
    }
    for(const child of node.children)scan(child,id);
  }
  scan(root,null);
  const rows=selected.filter(row=>!excluded.has(row.original));reviewedEmission.set(root,rows);
  return new Set(rows.map(r=>r.original)).size;
}
export async function loadTestMap(T,id,plugins,options={}){
  if(id==='ring2'||id==='ring2-building'){
    const single=id==='ring2-building';
    const response=await fetch(single?'local-test-maps/ring2/building.glb':'local-test-maps/ring2/map.glb',{cache:'no-store',signal:options.signal});
    if(!response.ok)throw Error('尚未载入二环场地');
    const bytes=await response.arrayBuffer();
    const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
    if(sha!==(single?project.buildingSHA:project.ringSHA))throw Error('场地版本已变化，请核对后重开');
    const root=await window.decodeAssetBytes(bytes,plugins);
    root.userData.semanticModelHash=sha;root.userData.semanticUnits='m';
    root.traverse(o=>{
      if(o.userData.entityId===project.subject)o.userData.entityName=project.subjectLabel||'当前建筑';
      if(!single&&o.isMesh&&o.userData.entityId!==project.subject){o.userData.mapEditable=false;o.userData.protected=true;}
    });
    return root;
  }
  if(id==='gray-shop'){
    const base='local-shop-review/semantic-gray';
    const [manifest,model]=await Promise.all([fetch(base+'.json',{cache:'no-store',signal:options.signal}),fetch(base+'.glb',{cache:'no-store',signal:options.signal})]);
    if(!manifest.ok||!model.ok)throw Error('请在本机部署已登记的商店灰模，或导入自己的语义 GLB');
    const pin=await manifest.json(),bytes=await model.arrayBuffer();
    const sha=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');
    if(pin.schema!=='architectural-surfaces/1'||sha!==pin.sha256)throw Error('灰模版本指纹与本机清单不一致');
    const root=await window.decodeAssetBytes(bytes,plugins);root.userData.semanticModelHash=sha;root.userData.semanticUnits='m';return root;
  }
  if(id===shopMap||id===shopBuildingMap)return loadShop(T,plugins,null,id===shopBuildingMap);
  const layered=testMaps[id].format==='layers';
  const base='local-test-maps/'+id+'/',response=await fetch(base+'map.json');
  if(!response.ok)throw Error('本机尚未配置这张地图');
  const meta=await response.json();
  if(layered)return loadLayers(T,base,meta,id);
  const model=await fetch(base+'map.glb');if(!model.ok)throw Error('本机模型读取失败');
  return groupMap(T,await window.decodeAssetBytes(await model.arrayBuffer(),plugins),meta);
}
const layerMasks=new WeakMap();
export function visibleLayerHit(hit){
  if(!hit.object.userData.originalLayer||!hit.uv)return true;
  const image=hit.object.userData.originalLayer.map.image;
  let mask=layerMasks.get(image);
  if(!mask){
    const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
    const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);mask=ctx.getImageData(0,0,image.width,image.height).data;
    layerMasks.set(image,mask);
  }
  const x=Math.min(image.width-1,Math.max(0,Math.floor(hit.uv.x*image.width)));
  const y=Math.min(image.height-1,Math.max(0,Math.floor((1-hit.uv.y)*image.height)));
  return mask[(y*image.width+x)*4+3]>=128;
}
