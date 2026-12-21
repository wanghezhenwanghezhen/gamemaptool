import * as T from 'three';

// Candidate-only projection. Split corners to prevent vertical/horizontal
// charts sharing UVs. No changes to source positions, transforms or bindings.
export function metricUV(mesh,space,metres,origin=[0,0,0]){
  const g=mesh.geometry;
  if(!mesh.isMesh||mesh.isInstancedMesh||mesh.isSkinnedMesh||!g.attributes.normal||
     !Number.isFinite(metres)||metres<=0||g.morphAttributes.position)throw Error('Static metre-space surface required');
  space.updateWorldMatrix(true,false);mesh.updateWorldMatrix(true,false);
  const transform=space.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
  const tmp=g.index?g.toNonIndexed():g.clone();
  tmp.deleteAttribute('tangent');
  const pos=tmp.attributes.position,uv=new Float32Array(pos.count*2);
  const v=[new T.Vector3(),new T.Vector3(),new T.Vector3()],n=new T.Vector3(),zero=new T.Vector3(...origin);
  for(let i=0;i<pos.count;i+=3){
    for(let j=0;j<3;j++)v[j].fromBufferAttribute(pos,i+j).applyMatrix4(transform).sub(zero);
    T.Triangle.getNormal(...v,n);
    const x=Math.abs(n.x),y=Math.abs(n.y),z=Math.abs(n.z);
    for(let j=0;j<3;j++){
      const p=v[j];
      let u,t;
      if(y>=x&&y>=z){u=p.x;t=-p.z*Math.sign(n.y)}
      else if(x>=z){u=-p.z*Math.sign(n.x);t=p.y}
      else {u=p.x*Math.sign(n.z);t=p.y}
      uv[2*(i+j)]=u/metres;uv[2*(i+j)+1]=t/metres;
    }
  }
  tmp.setAttribute('uv',new T.BufferAttribute(uv,2));
  return tmp;
}

// Revisable per-part recipe. An ID, not a mesh index or a detector result,
// is the only key that can address a section.
export function validateBinding(rows,{revision,sha256,sourceHash,parents}){
  if(!revision||!/^[a-f0-9]{64}$/.test(sourceHash)||sha256!==sourceHash)throw Error('Model pin mismatch');
  const allowed=new Map(parents.map(p=>[p.memberId,p]));
  const keys=new Set(),members=new Set();
  for(const row of rows){
    const p=allowed.get(row.memberId);
    if(!row.memberId||[p,row].some(r=>r?.revision!==undefined&&r.revision!==revision))throw Error('Stale binding');
    if(!p||['assetId','instanceId','parcelId','entityId'].some(k=>!p[k]||p[k]!==row[k]))throw Error('Wrong parent');
    if(![row.partId,row.surfaceId,row.role,row.materialIntent].every(x=>typeof x==='string'&&x.trim().length))
      throw Error('Incomplete semantic record');
    const k=JSON.stringify([row.instanceId,row.assetId,row.partId,row.surfaceId]);
    if(keys.has(k))throw Error('Duplicate semantic record');
    if(p.protected&&!row.protected)throw Error('Lost protection');
    keys.add(k);members.add(row.memberId);
  }
  if(allowed.size!==parents.length||members.size!==parents.length||!members.size)throw Error('Missing parent');
  return {revision,sourceHash,members:members.size,parts:keys.size};
}

// Facts are an external, revisable supplement, never implicit write permission.
export function checkResearch(study,{sourceHash,revision,entityId,parents,fields}){
  if(!/^[a-f0-9]{64}$/.test(sourceHash)||!entityId||!revision||
     study.entityId!==entityId||study.revision!==revision||study.inputSha256!==sourceHash)throw Error('Study not paired');
  const ids=new Set(parents.filter(p=>p.entityId===entityId).map(p=>p.memberId));
  const sources=new Set(study.sources?.map(s=>s.id));
  if(!ids.size||!fields.length||!Array.isArray(study.gaps)||!sources.size||sources.size!==study.sources.length)throw Error('Missing study');
  const missing=[];
  for(const field of fields){
    const matches=study.gaps.filter(g=>g.field===field),g=matches[0];
    if(matches.length!==1||!Array.isArray(g.memberIds)||!g.memberIds.length||g.memberIds.some(id=>!ids.has(id))||
       !Array.isArray(g.facts)||!Array.isArray(g.missing)||g.facts.some(f=>!Array.isArray(f.sourceIds)||!f.sourceIds.length||
        f.sourceIds.some(id=>!id||!sources.has(id))||f.value==null))throw Error('Unbound research field '+field);
    if(!g.facts.length||g.missing.length)missing.push(field);
  }
  return {revision,entityId,fields:[...fields],missing,status:'candidate'};
}
