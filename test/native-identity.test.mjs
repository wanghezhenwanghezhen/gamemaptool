import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {writeNativeIdentity} from '../src/native-identity.mjs';
import {partAddress} from '../src/scene.mjs';

const sha=b=>createHash('sha256').update(b).digest('hex');
const offset=b=>20+b.readUInt32LE(12);
const json=b=>JSON.parse(b.subarray(20,offset(b)));
function fixture(change=()=>{}){
  const g={
    asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],
    nodes:[{children:[1],extras:{parcelId:'lot'}},{mesh:0,name:'section'}],
    meshes:[{primitives:[0,1].map(i=>({attributes:{POSITION:0},material:i,extras:{custom:true}}))}],
    buffers:[{byteLength:36}],bufferViews:[{buffer:0,byteLength:36}],
    accessors:[{componentType:5126,bufferView:0,count:3,type:'VEC3',min:[0,0,0],max:[1,1,0]}],
    materials:[{name:'plaster'},{name:'glass',alphaMode:'BLEND'}]
  };
  change(g);
  const data=Buffer.from(JSON.stringify(g));
  const size=4*Math.ceil(data.length/4),bytes=Buffer.alloc(20+size+8+36);
  bytes.write('glTF');bytes.writeUInt32LE(2,4);bytes.writeUInt32LE(bytes.length,8);
  bytes.writeUInt32LE(size,12);bytes.write('JSON',16);
  bytes.fill(32,20,20+size);data.copy(bytes,20);
  bytes.writeUInt32LE(36,20+size);bytes.write('BIN',24+size);
  bytes.writeFloatLE(1,28+size+12);bytes.writeFloatLE(1,28+size+28);
  const parent={revision:'r2',entityId:'shop',memberId:'front',parcelId:'lot',instanceId:'i1',
    assetId:'house',nodeIndex:1,partId:'front/01'};
  const rows=['plaster','glass'].map((name,i)=>({...parent,mesh:0,node:'section',triangles:1,material:i,
    primitive:i,surfaceId:name,materialName:name,materialIntent:name,role:i?'glass':'facade',editable:!i,protected:!!i}));
  const options={sha256:sha(bytes),rows,parents:[parent],revision:'r2',allowed:[partAddress(rows[0])]};
  return {bytes,options};
}

test('metadata only, even when caller mutates the inputs while hashing',async()=>{
  const {bytes,options}=fixture();
  const original=Buffer.from(bytes),before=json(original);
  const action=writeNativeIdentity(bytes,options);
  options.rows[0].partId='changed';bytes.fill(0);
  const result=await action;
  const copy=Buffer.from(result.bytes),after=json(copy);
  assert.equal(result.count,2);
  assert.equal(result.sourceHash,sha(original));assert.equal(result.sha256,sha(copy));
  assert.deepEqual(copy.subarray(offset(copy)),original.subarray(offset(original)));
  const [wall,glass]=after.meshes[0].primitives;
  assert.equal(partAddress(wall.extras),options.allowed[0]);
  assert.equal(wall.extras.geometryLocked,true);
  assert.equal(wall.extras.protected,false);
  assert.equal(glass.extras.protected,true);
  for(const p of [wall,glass]){assert.equal(p.extras.custom,true);p.extras={custom:true};}
  assert.deepEqual(after,before);
});

test('missing, stale, duplicated and conflicting rows fail closed',async()=>{
  for(const alter of [
    p=>p.sha256='0'.repeat(64),p=>p.revision='r3',p=>p.parents[0].memberId='other',p=>p.parents[0].protected=true,
    p=>p.parents[0].materialLocked=true,p=>p.rows[0].instanceId='other',p=>p.rows[0].nodeIndex=0,p=>p.rows[0].node='other',p=>p.rows[0].triangles=2,
    p=>p.rows[0].material=1,p=>p.rows[0].materialName='different',p=>p.rows[0].key='forged',
    p=>p.rows[0].primitive=1,p=>p.rows[0].surfaceId='glass',p=>p.rows[1].surfaceId='plaster',
    p=>p.rows.pop(),p=>p.rows.push(p.rows[0]),p=>p.allowed.push('unbound'),p=>p.allowed=[],
    p=>{Object.assign(p.rows[1],{editable:true,protected:false,role:'facade'});p.allowed.push(partAddress(p.rows[1]));}
  ]){
    const {bytes,options}=fixture();alter(options);
    await assert.rejects(writeNativeIdentity(bytes,options),String(alter));
  }
});

test('reject incompatible GLBs and preserve source protection',async()=>{
  for(const alter of [
    g=>g.buffers[0].uri='external.bin',g=>g.skins=[{}],g=>g.animations=[{}],g=>g.nodes[0].mesh=0,
    g=>g.asset.extras={protected:true},g=>g.nodes[1].children=[0],g=>g.nodes[0].extras.protected=true,g=>g.nodes[0].extras.parcelId='other',
    g=>g.meshes[0].primitives[0].targets=[{}],g=>g.meshes[0].primitives[0].extras.protected=true,
    g=>g.meshes[0].primitives[0].extras.partId='other',g=>g.materials[0].alphaMode='MASK',
    g=>g.materials[0].extras={protected:true},g=>g.materials[0].extensions={KHR_materials_transmission:{}}
  ]){
    const {bytes,options}=fixture(alter);
    await assert.rejects(writeNativeIdentity(bytes,options),String(alter));
  }
  const {bytes,options}=fixture();
  const truncated=bytes.subarray(0,bytes.length-4);
  await assert.rejects(writeNativeIdentity(truncated,{...options,sha256:sha(truncated)}),/GLB header/);
});

test('an explicitly read-only registration works without a grant',async()=>{
  const {bytes,options}=fixture();
  delete options.allowed;
  Object.assign(options.rows[0],{editable:false,protected:true});
  const output=await writeNativeIdentity(bytes,options);
  assert.ok(json(Buffer.from(output.bytes)).meshes[0].primitives.every(p=>p.extras.protected));
  assert.equal(sha(bytes),options.sha256);
});
