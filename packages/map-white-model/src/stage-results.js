import path from 'node:path';
import {createHash} from 'node:crypto';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const key = row => JSON.stringify([row.instanceId,row.assetId,row.partId,row.surfaceId]);
function check(value,message){if(!value)throw Error(message);}
function pinned(read,file,expected){
  check(typeof file==='string' && /^[a-f0-9]{64}$/.test(expected),'Invalid result pin');
  const bytes=read(file);
  check(sha(bytes)===expected,'Changed stage result '+file);
  return bytes;
}

// A candidate receipt adds reviewable output. Acceptance stays with the mode's review decision.
export function readStageResults(binding,entity,whitePin,read) {
  const refs=binding.stageResults;
  if(!refs)return null;
  check(refs.detail?.file && whitePin,'Gray candidate needs its source white card');
  const neutral=pinned(read,refs.detail.file,refs.detail.sha256);
  const master=JSON.parse(neutral);
  check([whitePin,binding.sourceSha256].filter(Boolean).includes(master.inputs?.source),'Gray candidate source mismatch');
  const dir=path.dirname(refs.detail.file);
  const model=pinned(read,path.join(dir,'gray.glb'),master.files?.['gray.glb']);
  const table=pinned(read,path.join(dir,'surfaces.json'),master.files?.['surfaces.json']);
  pinned(read,path.join(dir,'gray.blend'),master.files?.['gray.blend']);
  const registry=JSON.parse(table);
  const byKey=new Map();
  for(const r of registry.surfaces??[]){
    const id=key(r);
    check(r.entityId===entity.id && [r.instanceId,r.assetId,r.partId,r.surfaceId].every(k=>typeof k==='string'&&k.length) && !byKey.has(id),'Foreign or ambiguous candidate surface');
    byKey.set(id,r);
  }
  check(registry.schema==='architectural-surfaces/1' && byKey.size>0 && byKey.size===master.surfaces,'Gray surface count mismatch');
  check(model.length>=20 && model.toString('ascii',0,4)==='glTF'&&model.readUInt32LE(8)===model.length,'Damaged gray GLB');
  const gltf=JSON.parse(model.subarray(20,20+model.readUInt32LE(12)));
  const found=new Set();
  for(const mesh of gltf.meshes)for(const prim of mesh.primitives){
    const r=prim.extras??{},id=key(r),mapped=byKey.get(id);
    check(mapped && !found.has(id) && r.role===mapped.role && r.materialIntent===mapped.materialIntent && !!r.protected===!!mapped.protected,'Gray primitive differs from its registered surface');
    found.add(id);
  }
  check(found.size===byKey.size,'Missing registered geometry');
  const detail=[['model','.gray.glb',model],['annotation','.surfaces.json',table],['reference','.gray-receipt.json',neutral]];
  if(!refs.style)return {detail};
  const snapshot=pinned(read,refs.style.file,refs.style.sha256);
  const patch=JSON.parse(snapshot);
  check(patch.schema==='three-shading/1' && patch.modelId===master.files['gray.glb'] && patch.slots && typeof patch.slots==='object' && !Array.isArray(patch.slots),'Shading snapshot does not identify the gray GLB');
  const edited=new Set();
  for(const id of Object.keys(patch.slots)){
    const saved=patch.bindings?.[id],r=byKey.get(saved?.stableId);
    check(r && !edited.has(saved.stableId) && !r.protected && saved.role===r.role && (saved.materialIntent??null)===(r.materialIntent??null),'Shading target changed or is protected');
    edited.add(saved.stableId);
  }
  return {detail,style:[['annotation','.shading.json',snapshot]]};
}
