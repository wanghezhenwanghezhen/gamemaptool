// Convert a host-reviewed, complete sidecar to glTF primitive extras on a copy.
// No filesystem writes, geometry, material or project authority are granted here.
import {partAddress} from './scene.mjs';

const scope=['assetId','parcelId','instanceId','entityId','memberId','revision'];
const identity=[...scope,'partId','surfaceId','role','materialIntent'];
const validId=v=>typeof v==='string'&&v.length<=220&&v.trim().length>0&&!/[\u0000-\u001f]/u.test(v);
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const index=v=>Number.isSafeInteger(v)&&v>=0;
const check=(ok,message)=>{if(!ok)throw Error(message);};
async function digest(bytes){
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
}

function decode(bytes){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u32=i=>view.getUint32(i,true);
  check(bytes.length>=32&&u32(0)===0x46546c67&&u32(4)===2&&u32(8)===bytes.length,'Invalid GLB header');
  const offset=20+u32(12);
  check(u32(16)===0x4e4f534a&&offset%4===0&&offset+8<=bytes.length,'Invalid JSON chunk');
  const binSize=u32(offset);
  check(u32(offset+4)===0x004e4942&&binSize%4===0&&offset+8+binSize===bytes.length,'Invalid BIN chunk');
  const g=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(20,offset)));
  const buffer=g.buffers?.[0];
  check(g.asset?.version==='2.0'&&g.buffers?.length===1&&buffer&&buffer.uri===undefined&&
    index(buffer.byteLength)&&buffer.byteLength>0&&binSize-buffer.byteLength>=0&&binSize-buffer.byteLength<4&&
    (g.images??[]).every(i=>i.uri===undefined&&index(i.bufferView)&&g.bufferViews?.[i.bufferView]),'Embedded GLB required');
  check(!g.animations?.length&&!g.skins?.length&&!g.extensionsRequired?.length&&!g.extensionsUsed?.length&&
    g.scenes?.length===1&&(g.scene??0)===0&&Array.isArray(g.nodes)&&Array.isArray(g.meshes)&&g.meshes.length,
    'Expected one static, extension-free GLB scene');
  return {g,bin:bytes.subarray(offset)};
}

function encode(g,bin){
  const json=new TextEncoder().encode(JSON.stringify(g));
  const length=4*Math.ceil(json.length/4);
  check(20+length+bin.length<=0xffffffff,'GLB too large');
  const result=new Uint8Array(20+length+bin.length);
  const view=new DataView(result.buffer);
  [0x46546c67,2,result.length,length,0x4e4f534a].forEach((v,i)=>view.setUint32(i*4,v,true));
  result.fill(32,20,20+length);
  result.set(json,20);
  result.set(bin,20+length);
  return result;
}

function owners(g){
  const seen=new Set(),byMesh=new Map();
  const stack=g.scenes[0].nodes.map(i=>[i,[]]);
  while(stack.length){
    const [i,ancestors]=stack.pop(),n=g.nodes[i];
    check(index(i)&&n&&!seen.has(i)&&ancestors.length<256,'Missing, cyclic or shared node');
    seen.add(i);
    check(n.skin===undefined&&!n.weights&&!n.extensions,'Unsupported node');
    const chain=[n,...ancestors];
    if(n.mesh!==undefined){
      check(index(n.mesh)&&g.meshes[n.mesh]&&!byMesh.has(n.mesh),'Missing or shared mesh');
      byMesh.set(n.mesh,{i,chain});
    }
    for(const child of n.children??[])stack.push([child,chain]);
  }
  check(seen.size===g.nodes.length&&byMesh.size===g.meshes.length,'Unreachable node or mesh');
  return byMesh;
}

function verifySlot(g,row,mesh,p,{i,chain},parent,granted){
  const {nodeIndex,node,material,materialName,triangles}=row;
  const m=g.materials?.[material];
  check(nodeIndex===i&&(node===undefined||chain[0].name===node)&&
    index(material)&&p.material===material&&m&&(materialName===undefined||m.name===materialName),'Slot mismatch');
  const position=p.attributes?.POSITION;
  const count=g.accessors?.[p.indices??position]?.count;
  check(!mesh.weights&&!mesh.extensions&&!p.targets&&!p.extensions&&!m.extensions&&(p.mode??4)===4&&
    index(position)&&g.accessors?.[position]?.type==='VEC3'&&
    (p.indices===undefined||(index(p.indices)&&g.accessors[p.indices]?.type==='SCALAR'))&&
    index(count)&&index(triangles)&&triangles>0&&count===3*triangles,'Unsupported or mismatched primitive');
  const extras=[p,mesh,...chain,g.scenes[0],m,g,g.asset].map(o=>o.extras??{});
  check(extras.every(record),'Invalid existing extras');
  for(const [k,meta] of extras.entries()){
    const keys=k<3?identity:scope;
    for(const field of keys)if(Object.hasOwn(meta,field))check(meta[field]===row[field],'Existing identity conflict');
  }
  check(typeof row.protected==='boolean'&&typeof row.editable==='boolean'&&row.editable!==row.protected,
    'Explicit protection required');
  const locked=parent.protected||parent.editable===false||parent.readOnly||parent.locked||parent.materialLocked||
    extras.some(x=>x.protected||x.editable===false||x.locked||x.readOnly||x.materialLocked)||
    row.locked||row.readOnly||row.materialLocked||row.surfaceId==='shell'||
    !['facade','wall','main-wall'].includes(row.role)||
    (row.region!==undefined&&!['wall','main-wall','facade'].includes(row.region))||
    (m.alphaMode??'OPAQUE')!=='OPAQUE'||(m.pbrMetallicRoughness?.baseColorFactor?.[3]??1)!==1||
    [row.materialIntent,row.surfaceId,m.name,...extras.map(x=>x.materialIntent)]
      .some(v=>/glass|glazing|玻璃/i.test(v));
  check(row.editable===granted&&(!granted||!locked),'Protected or unauthorized slot');
  const fields=Object.fromEntries(identity.map(k=>[k,row[k]]));
  p.extras={...p.extras,...fields,protected:row.protected,editable:row.editable,geometryLocked:true};
}

/**
 * Pin the source bytes and revision separately. rows, parents and allowed come
 * from the trusted host. Never accept a model's extras as its own allow-list.
 * Each address is partAddress(row). An empty allow-list requires locked rows.
 */
export async function writeNativeIdentity(input,options){
  check(input instanceof Uint8Array||input instanceof ArrayBuffer,'Expected GLB bytes');
  const source=Uint8Array.from(input instanceof ArrayBuffer?new Uint8Array(input):input);
  const {sha256,revision,rows,parents,allowed=[]}=structuredClone(options);
  check(validId(revision)&&Array.isArray(rows)&&Array.isArray(parents)&&Array.isArray(allowed),'Invalid registry');
  const sourceHash=await digest(source);
  check(sourceHash===sha256,'Model pin mismatch');
  const {g,bin}=decode(source);
  const owner=owners(g);
  const members=new Map(),used=new Set(),keys=new Set(),slots=new Set(),grants=new Set(allowed);
  check(grants.size===allowed.length,'Duplicate grant');
  for(const parent of parents){
    check(scope.every(k=>validId(parent[k]))&&parent.revision===revision&&!members.has(parent.memberId),'Invalid parent');
    members.set(parent.memberId,parent);
  }
  for(const row of rows){
    const parent=members.get(row.memberId);
    check(identity.every(k=>validId(row[k]))&&parent&&scope.every(k=>parent[k]===row[k])&&
      ['partId','nodeIndex'].every(k=>parent[k]===undefined||parent[k]===row[k]),'Wrong parent or revision');
    used.add(row.memberId);
    const key=partAddress(row),slot=row.mesh+'/'+row.primitive;
    check((row.key===undefined||key===row.key)&&!keys.has(key)&&!slots.has(slot),'Duplicate or mismatched identity');
    keys.add(key);slots.add(slot);
    const mesh=g.meshes[row.mesh],p=mesh?.primitives?.[row.primitive];
    check(index(row.mesh)&&index(row.primitive)&&p,'Missing slot');
    verifySlot(g,row,mesh,p,owner.get(row.mesh),parent,grants.delete(key));
  }
  check(used.size===members.size&&grants.size===0&&rows.length>0&&
    rows.length===g.meshes.reduce((n,m)=>n+m.primitives.length,0),'Incomplete registry or unknown grant');
  const bytes=encode(g,bin);
  return {bytes,sourceHash,sha256:await digest(bytes),count:rows.length};
}
