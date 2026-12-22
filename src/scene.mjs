import {address,execute} from './router.mjs';
// Resolve semantic IDs from the loaded GLB. Mesh indices are local lookup keys only.
export function partAddress({parcelId,instanceId,assetId,partId,surfaceId}){
  if(typeof surfaceId!=='string'||!surfaceId.trim()||surfaceId.length>220)throw Error('Missing surface ID');
  return [address(parcelId,instanceId),address(assetId,partId),encodeURIComponent(surfaceId)].join('/');
}
export function indexParts(gltf,{previewMass=false,massKeys=new Set()}={}){
  const parts=new Map(),excluded=[];
  const {json,associations}=gltf.parser;
  gltf.scene.traverse(o=>{
    if(!o.isMesh)return;
    let parcel,instance,asset,locked=false;
    for(let n=o;n;n=n.parent){
      const meta=n.userData;
      locked ||= [[parcel,meta.parcelId],[instance,meta.instanceId],[asset,meta.assetId]]
        .some(([a,b])=>a!=null&&b!=null&&a!==b);
      parcel??=n.userData.parcelId;instance??=n.userData.instanceId;asset??=n.userData.assetId;
      locked ||= Boolean(n.userData.protected);
    }
    const assoc=associations.get(o);
    const ex=json.meshes[assoc?.meshes]?.primitives[assoc?.primitives??0]?.extras??{};
    parcel??=ex.parcelId;
    const part=ex.partId??o.userData.partId;
    const member=part??ex.memberId;
    if(!parcel||!member){excluded.push(o.name);return;}
    const surface=ex.surfaceId??o.userData.surfaceId;
    const complete=[parcel,ex.instanceId??instance,ex.assetId??asset,part,surface]
      .every(v=>typeof v==='string'&&v.trim()&&v.length<=220);
    const conflict=[[ex.instanceId,instance],[ex.assetId,asset],[ex.partId,o.userData.partId],
      [ex.surfaceId,o.userData.surfaceId],[ex.role,o.userData.role],[ex.parcelId,parcel]]
      .some(([a,b])=>a!=null&&b!=null&&a!==b);
    const key=complete?partAddress({parcelId:parcel,instanceId:ex.instanceId??instance,assetId:ex.assetId??asset,partId:part,surfaceId:surface}):address(parcel,member);
    if(parts.has(key))throw Error('Ambiguous part ID '+key);
    const role=ex.role??o.userData.role;
    // Never downgrade incomplete modern IDs to demo addresses.
    const legacy=previewMass&&role==='building'&&ex.memberId&&!part&&!surface&&!instance&&!asset&&!ex.instanceId&&!ex.assetId;
    const shell=surface==='shell'&&(role!=='building'||!massKeys.has(key));
    const glass=[ex.materialIntent,o.userData.materialIntent].some(x=>typeof x==='string'&&/glass|glazing|玻璃/i.test(x));
    parts.set(key,{mesh:o,role,geometryLocked:!!(ex.geometryLocked||o.userData.geometryLocked),protected:!!(o.isSkinnedMesh||o.isInstancedMesh||o.morphTargetInfluences||
      ex.protected||locked||conflict||(!legacy&&!complete)||shell||glass||o.material?.alphaTest>0||o.material?.userData?.protected||Array.isArray(o.material)||!o.material?.isMeshStandardMaterial||
      o.material.transparent||o.material.transmission>0||!['building','wall','facade','main-wall'].includes(role))});
  });
  return {parts,excluded};
}
export function openScene({parts,inputId,allowed,protectedIds=[],post,render,version}){
  const active=new Map();
  let settings={},counter=0,closed=false;
  const id=()=>inputId+'@'+counter;
  const protectedList=[...protectedIds,...[...parts].filter(([,x])=>x.protected).map(([k])=>k)];
  const replacements=new Map();
  function change(job){
    const part=parts.get(job.target);
    if(!part||part.protected)throw Error('Missing or protected part');
    const geometry=job.stage==='geometry';
    if(geometry&&part.geometryLocked)throw Error('Geometry locked');
    const key=geometry?'geometry':'material';
    const token=key+':'+job.target,mesh=part.mesh;
    const prev=active.get(token);
    if(prev&&mesh[key]!==prev.copy)throw Error('External edit conflict');
    const original=prev?.original??mesh[key],copy=original.clone();
    const v=job.params;
    let effect;
    try{
      if(geometry){
        copy.computeBoundingBox();
        const {min,max}=copy.boundingBox;
        const x=(min.x+max.x)/2,y=min.y,z=(min.z+max.z)/2;
        if(![x,y,z].every(Number.isFinite))throw Error('Invalid position');
        copy.translate(-x,-y,-z);copy.scale(v.width,v.height,v.depth);copy.translate(x,y,z);
        copy.computeBoundingBox();copy.computeBoundingSphere();
        effect={min:copy.boundingBox.min.toArray(),max:copy.boundingBox.max.toArray()};
      }else{
        if(v.color)copy.color.set(v.color);
        for(const k of ['roughness','metalness'])if(v[k]!==undefined)copy[k]=v[k];
        effect={color:'#'+copy.color.getHexString(),roughness:copy.roughness,metalness:copy.metalness};
      }
      mesh[key]=copy;
      render(settings);
    }catch(e){mesh[key]=prev?.copy??original;copy.dispose();throw e;}
    prev?.copy.dispose();active.set(token,{mesh,key,copy,original});
    replacements.set(token,job);
    return {evidence:{version,target:job.target,effect}};
  }
  function process(job){
    try{render(job.params);}catch(error){render(settings);throw error;}
    settings=job.params;replacements.set('post',job);
    return {evidence:{version,pass:post.read(),settings}};
  }
  function reset(draw=true){
    for(const {mesh,key,copy,original} of active.values()){
      if(mesh[key]===copy)mesh[key]=original;
      copy.dispose();
    }
    active.clear();replacements.clear();settings={};counter++;
    if(draw)render(settings);
  }
  let busy=false;
  return {
    get inputId(){return id();},
    async dispatch(request){
      if(closed||busy)throw Error('Session unavailable');
      busy=true;
      try{
        const r=await execute(request,{inputId:id(),allowed,protected:protectedList,run:{geometry:change,shading:change,post:process}});
        counter++;return r;
      }finally{busy=false;}
    },
    snapshot:()=>({inputId,version,ops:[...replacements.values()]}),
    redraw(){if(!closed)render(settings);},
    reset(){if(closed||busy)throw Error('Session unavailable');reset();},
    dispose(){if(!closed){reset(false);closed=true;}}
  };
}
