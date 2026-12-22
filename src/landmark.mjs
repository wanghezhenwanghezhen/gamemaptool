// Semantic gray-model editing. Caller owns the glTF and all supplied materials.
import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {partAddress} from './scene.mjs';
import {execute} from './router.mjs';
const requireThat=(x,m)=>{if(!x)throw Error('Landmark: '+m)};
const count=g=>(g.index??g.attributes.position).count/3;
const box=g=>{g.computeBoundingBox();return g.boundingBox.clone()};
const same=(a,b)=>a.min.distanceTo(b.min)<.0001&&a.max.distanceTo(b.max)<.0001;

// Split disconnected, closed cuboids by positional adjacency. Curved, shared,
// open, oblique and already beveled regions stay untouched. Gray inputs only.
export function bevelBlocks(geometry,{radius,segments=1,minSize=.06,limit=160}){
  requireThat(Number.isFinite(radius)&&radius>0&&Number.isInteger(segments)&&segments>0&&segments<=4&&
    Number.isInteger(limit)&&limit>0&&Number.isFinite(minSize)&&minSize>0,'invalid bevel settings');
  const g=geometry, pos=g.attributes.position;
  if(!pos||g.groups.length>1||count(g)>limit*12||count(g)%12!==0||
     Object.keys(g.morphAttributes).length||Object.keys(g.attributes).some(n=>!['normal','position'].includes(n)))return null;
  const verts=[],labels=new Map(),faces=[];
  const vi=i=>{
    const p=new T.Vector3().fromBufferAttribute(pos,g.index?g.index.getX(i):i);
    const key=p.toArray().map(x=>Math.round(x*1e5)).join(',');
    if(!labels.has(key)){labels.set(key,verts.length);verts.push(p)}
    return labels.get(key);
  };
  for(let i=0;i<count(g)*3;i+=3)faces.push([vi(i),vi(i+1),vi(i+2)]);
  const par=verts.map((_,i)=>i);
  function root(i){while(par[i]!==i)i=par[i];return i}
  for(const [a,b,c] of faces){par[root(a)]=root(b);par[root(c)]=root(b)}
  const groups=new Map();
  for(const f of faces){const i=root(f[0]);if(!groups.has(i))groups.set(i,[]);groups.get(i).push(f)}
  const specs=[];
  for(const triangles of groups.values()){
    const points=[...new Set(triangles.flat())].map(i=>verts[i]);
    if(points.length!==8||triangles.length!==12)return null;
    const b=new T.Box3().setFromPoints(points),size=b.getSize(new T.Vector3()),center=b.getCenter(new T.Vector3());
    if(Math.min(...size.toArray())<minSize)return null;
    for(const p of points)for(const k of ['x','y','z'])if(Math.min(Math.abs(p[k]-b.min[k]),Math.abs(p[k]-b.max[k]))>1e-5)return null;
    const edges=new Map(),planes=new Set();
    for(const t of triangles){
      const tri=new T.Triangle(...t.map(i=>verts[i]));
      const n=tri.getNormal(new T.Vector3());
      if(Math.max(...n.toArray().map(Math.abs))<.999999||tri.getMidpoint(new T.Vector3()).sub(center).dot(n)<=0)return null;
      planes.add(n.toArray().map(Math.round).join(','));
      for(let i=0;i<3;i++){
        const key=[t[i],t[(i+1)%3]].sort((a,b)=>a-b).join(',');
        edges.set(key,(edges.get(key)||0)+1);
      }
    }
    if(planes.size!==6||[...edges.values()].some(n=>n!==2))return null;
    specs.push({size,center,r:Math.min(radius,Math.min(...size.toArray())*.18)});
  }
  if(!specs.length)return null;
  const pieces=specs.map(({size,center,r})=>new RoundedBoxGeometry(...size.toArray(),segments,r).translate(...center.toArray()));
  const next=mergeGeometries(pieces);
  for(const p of pieces)p.dispose();
  next.deleteAttribute('uv');
  if(!same(box(g),box(next))){next.dispose();return null}
  return {geometry:next,blocks:specs.length,radii:specs.map(s=>s.r)};
}

export function createLandmark(source,{modelHash,revision,parcelId,registrations,triangleBudget=500000}){
  requireThat(source?.isObject3D&&/^[a-f0-9]{64}$/.test(modelHash)&&revision&&parcelId,'source pin missing');
  requireThat(Number.isSafeInteger(triangleBudget)&&triangleBudget>0,'invalid triangle budget');
  const catalog=new Map(registrations.map(r=>[partAddress(r),r]));
  requireThat(catalog.size>0&&catalog.size===registrations.length,'ambiguous registrations');
  const group=source.clone(true),items=new Map(),owned=new Set(),added=new Map();
  let total=0,closed=false;
  group.traverse(o=>{
    if(!o.isMesh)return;
    const a=o.userData,key=partAddress(a),r=catalog.get(key);
    requireThat(r&&r.parcelId===parcelId&&!items.has(key)&&
      ['entityId','memberId','materialIntent','role'].every(k=>typeof r[k]==='string'&&!!r[k]&&r[k]===a[k]),'unknown or duplicate surface');
    requireThat(!o.isSkinnedMesh&&!o.isInstancedMesh&&!o.morphTargetInfluences&&o.material?.isMaterial,'unsupported mesh');
    let locked=false;
    for(let p=o;p;p=p.parent)locked||=!!p.userData.protected;
    const material=o.material;
    const fixed=locked||r.protected||material.userData.protected||material.transparent||material.alphaTest>0||material.transmission>0;
    items.set(key,{node:o,source:o.geometry,material,r,fixed:!!fixed});
    total+=count(o.geometry);
  });
  requireThat(items.size===catalog.size,'missing registered part');
  requireThat(Number.isSafeInteger(total)&&total>0&&total<=triangleBudget,'invalid input or triangle budget');
  const base=total;
  const active=()=>requireThat(!closed,'disposed');
  function select(key,op){
    active();const item=items.get(key);
    requireThat(item&&!item.fixed&&item.r.permissions?.includes(op),'permission denied');
    if(op==='geometry')requireThat(!item.r.geometryLocked&&!item.node.userData.geometryLocked,'shape locked');
    return item;
  }
  function replace(key,make){
    const item=select(key,'geometry'),old=item.node.geometry;
    const result=make(item.source);
    if(!result)return null;
    const {geometry:g,...effect}=result;
    requireThat(g?.isBufferGeometry&&g!==item.source&&!owned.has(g)&&g.attributes.position&&
      Number.isInteger(count(g))&&count(g)>0,'expected a fresh geometry');
    const next=total-count(old)+count(g);
    if(next>triangleBudget||!same(box(g),box(item.source))){g.dispose();throw Error('Geometry bounds or budget')}
    if(owned.delete(old))old.dispose();
    owned.add(g);item.node.geometry=g;total=next;
    return {key,...effect,before:count(item.source),after:count(g)};
  }
  function attach(parentKey,node){
    const a=select(parentKey,'detail');
    requireThat(node?.isMesh&&!node.parent&&!node.children.length&&!node.isSkinnedMesh&&!node.isInstancedMesh&&
      node.material?.isMaterial&&node.geometry!==a.source&&count(node.geometry)>0,'invalid detail');
    const d=node.userData,k=partAddress(d);
    for(const f of ['parcelId','assetId','instanceId','memberId','entityId'])requireThat(d[f]===a.r[f],'detail owner');
    requireThat(d.role&&d.materialIntent,'missing detail role');
    requireThat(!items.has(k)&&!added.has(k)&&d.parentPartId===a.r.partId&&total+count(node.geometry)<=triangleBudget,'detail conflict or budget');
    group.add(node);added.set(k,node);total+=count(node.geometry);return k;
  }
  function reset(){
    active();
    for(const {node,source,material} of items.values()){node.geometry=source;node.material=material}
    for(const g of owned)g.dispose();
    for(const o of added.values())group.remove(o);
    added.clear();owned.clear();total=base;
  }
  return {group,keys:()=>[...items.keys()],node:key=>items.get(key)?.node,
    bevel:(key,settings)=>replace(key,g=>bevelBlocks(g,settings)),attach,
    shade(key,material){
      const a=select(key,'shading');
      requireThat(material?.isMeshStandardMaterial&&!material.transparent&&!material.alphaTest&&!material.transmission,'invalid material');
      a.node.material=material;
    },
    snapshot:()=>({modelHash,revision,parcelId,base,total,edits:[...items].filter(([,v])=>v.source!==v.node.geometry).map(([k])=>k),
      shaded:[...items].filter(([,v])=>v.material!==v.node.material).map(([k])=>k),details:[...added.keys()]}),
    reset,dispose(){if(!closed){reset();closed=true}}
  };
}

// Only a trusted host can install a recipe. Prompt text selects a stage, never a function.
export function landmarkRunner({editor,rows,recipeId,revision,modelHash,shape,finish}){
  const pin=editor.snapshot();
  requireThat(pin.modelHash===modelHash&&pin.revision===revision&&/^[a-f0-9]{64}$/.test(recipeId),'stale recipe');
  const allowed={geometry:[],shading:[]};
  for(const row of rows){
    const k=partAddress(row);
    requireThat(editor.node(k),'unknown recipe target');
    if(row.protected)continue;
    if(!row.geometryLocked&&row.permissions?.includes('geometry'))allowed.geometry.push(k);
    if(row.permissions?.includes('shading'))allowed.shading.push(k);
  }
  const inputId=JSON.stringify([revision,modelHash,recipeId]);
  const run={};
  if(shape)run.geometry=job=>{
    requireThat(Object.values(job.params).every(v=>v===1),'scaling not in bevel recipe');
    const settings=shape(job.target);
    requireThat(settings,'unregistered bevel');
    const effect=editor.bevel(job.target,settings);
    return {evidence:{recipeId,effect,changed:!!effect}};
  };
  if(finish)run.shading=job=>{
    const material=finish(job.target);
    requireThat(material&&job.params.color==='#'+material.color.getHexString().toUpperCase()&&
      job.params.metalness===material.metalness&&job.params.roughness===material.roughness,'material outside recipe');
    editor.shade(job.target,material);
    return {evidence:{recipeId,material:material.name,texture:material.map?.name??null}};
  };
  return {inputId,dispatch:req=>execute(req,{inputId,allowed,run})};
}

// The map is authored in horizontal game units. The replacement is in metres.
export function placeOnMap(map,landmark,{parcelId,rect,metersPerUnit,revision,modelRevision,replaceMembers}){
  requireThat(parcelId&&revision&&revision===modelRevision&&Number.isFinite(metersPerUnit)&&metersPerUnit>0,'stale layout or scale');
  const [x,z,w,h]=rect;
  requireThat([x,z,w,h].every(Number.isFinite)&&w>0&&h>0,'bad plot');
  const candidates=[];
  map.traverse(n=>{if(n.userData.parcelId===parcelId&&n.parent?.userData.parcelId!==parcelId)candidates.push(n)});
  requireThat(candidates.length===1&&candidates[0].visible,'missing or ambiguous plot');
  requireThat(!candidates[0].userData.protected,'protected plot');
  landmark.traverse(o=>{if(o.isMesh)requireThat(o.userData.parcelId===parcelId,'wrong replacement owner')});
  const original=candidates[0],size=new T.Box3().setFromObject(landmark,true);
  requireThat(!size.isEmpty()&&Math.abs(size.min.y)<.025&&size.min.x>=-w*metersPerUnit/2&&size.max.x<=w*metersPerUnit/2&&
    size.min.z>=-h*metersPerUnit/2&&size.max.z<=h*metersPerUnit/2,'footprint or contact');
  const parent=new T.Group(),model=new T.Group();
  requireThat(!map.parent&&!landmark.parent&&map!==landmark,'attach unattached roots only');
  // A plot may also own protected pavement. Mixed plots require an explicit
  // set of host-verified building leaf IDs. Never hide their common parent.
  const hidden=[];
  if(replaceMembers!==undefined){
    requireThat(Array.isArray(replaceMembers)&&replaceMembers.length&&
      replaceMembers.every(id=>typeof id==='string'&&id.trim()),'missing member selection');
    const wanted=new Set(replaceMembers),seen=new Set();
    requireThat(wanted.size===replaceMembers.length,'duplicate selection');
    original.traverse(n=>{
      const d=n.userData;
      if(!n.isMesh||!wanted.has(d.memberId))return;
      requireThat(d.role==='building'&&d.parcelId===parcelId&&!n.children.length&&!seen.has(d.memberId)&&
        ![n.material].flat().some(m=>m?.userData?.protected),'invalid building leaf');
      for(let a=n;a&&a!==map;a=a.parent)
        requireThat(a.visible&&!a.userData.protected&&(!a.userData.parcelId||a.userData.parcelId===parcelId),'protected or hidden member');
      hidden.push(n);seen.add(d.memberId);
    });
    requireThat(seen.size===wanted.size,'unresolved building member');
  }else{
    original.traverse(o=>requireThat(!o.userData.protected&&!['ground','boundary','paving','road'].includes(o.userData.role)&&
      ![o.material].flat().some(m=>m?.userData?.protected),'mixed plot requires replaceMembers'));
    hidden.push(original);
  }
  for(const o of hidden)o.visible=false;
  model.scale.setScalar(1/metersPerUnit);
  model.position.set(x+w/2,0,z+h/2);
  model.add(landmark);parent.add(map,model);
  parent.updateMatrixWorld(true);
  let attached=true;
  return {parent,original,model,box:size,
    undo(){if(!attached)return;attached=false;for(const o of hidden)o.visible=true;model.remove(landmark);parent.remove(map,model)}};
}

// Axis-aligned support rectangles use [xmin,zmin,xmax,zmax]. Expand for
// clearance before clipping, and do not silently move a protected object.
export function resolveApproach(beds,route,{clearance=.3,minSpan=1}={}){
  const valid=r=>r?.length===4&&r.every(Number.isFinite)&&r[2]>r[0]&&r[3]>r[1];
  requireThat(valid(route)&&Number.isFinite(clearance)&&clearance>=0&&minSpan>0,'approach');
  const [x,z,X,Z]=route;
  const a=x-clearance,b=z-clearance,c=X+clearance,d=Z+clearance;
  const result=[],conflicts=[];
  for(const bed of beds){
    const r=bed.bounds;requireThat(valid(r)&&bed.id,'invalid support');
    const [l,t,u,v]=r;
    if(l>=c||u<=a||t>=d||v<=b){result.push(bed);continue}
    requireThat(!bed.protected,'protected planting intersects route');
    conflicts.push(bed.id);
    const candidates=[[l,t,u,Math.min(v,b)],[l,Math.max(t,d),u,v],
      [l,Math.max(t,b),Math.min(u,a),Math.min(v,d)],[Math.max(l,c),Math.max(t,b),u,Math.min(v,d)]];
    candidates.forEach((p,i)=>{if(p[2]-p[0]>=minSpan&&p[3]-p[1]>=minSpan)
      result.push({...bed,id:bed.id+'-'+i,bounds:p})});
  }
  return {result,conflicts};
}
