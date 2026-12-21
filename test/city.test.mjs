import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import * as T from 'three';
import {openCity} from '../src/pipeline.mjs';
import {indexParts,partAddress} from '../src/scene.mjs';
import {sha} from '../tools/sync.mjs';

const row={instanceId:'m/a',assetId:'asset',parcelId:'a',memberId:'roof',partId:'roof',surfaceId:'shell',role:'building'};
test('shell needs explicit permission, protected and conflicted geometry is never writable',()=>{
  const scene=new T.Group(),mesh=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial());
  scene.add(mesh);
  const extras={...row};
  const gltf={scene,parser:{associations:new Map([[mesh,{meshes:0}]]),json:{meshes:[{primitives:[{extras}]}]}}};
  const key=partAddress(row);
  const blocked=(grant=true)=>indexParts(gltf,{massKeys:new Set(grant?[key]:[]),previewMass:true}).parts.values().next().value.protected;
  assert.equal(blocked(false),true);assert.equal(blocked(),false);
  extras.protected=true;assert.equal(blocked(),true);
  delete extras.protected;scene.userData.parcelId='other';assert.equal(blocked(),true);
  delete scene.userData.parcelId;extras.materialIntent='glass';assert.equal(blocked(),true);
  mesh.geometry.dispose();mesh.material.dispose();
});
test('pinned city workflow preserves paired intake and review state',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'city-test-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const revision='r',mapId='m',files={},brief={title:'sample'};
  const game={policy:'city',cityDesign:{brief},blocks:[],events:[],legs:[],story:[]};
  const write=async(name,data)=>{
    const bytes=JSON.stringify({revision,mapId,...data});
    await writeFile(join(directory,name),bytes);
    return sha(bytes);
  };
  const book={revision,mapId,schema:'white-identity/2',scope:'massing',parts:[row]};
  const source=files['source.json']=await write('source.json',{schema:'map-edit-assist.source/1',layout:{game},parcels:[{id:'a',members:[{id:'roof'}]}]});
  const intake=files['intake.json']=await write('intake.json',{schema:'map-edit-assist.intake/1',inputSha256:source,configSha256:null,entities:[{id:'a'}],whiteIdentity:book});
  files['locations.json']=await write('locations.json',{blocks:[],triggers:[],legs:[],story:[]});
  files['roster.json']=await write('roster.json',{selected:[{sourceId:'a'}]});
  files['planning.json']=await write('planning.json',{brief});
  const pin=await write('city-pair.json',{schema:'city-pair/1',files});
  let calls=0;
  async function whiteRunner({out},corrupt=false){
    calls++;await mkdir(out);
    const body=JSON.stringify({asset:{version:'2.0'},extras:{revision,mapId},nodes:[{mesh:0,extras:{parcelId:'a'}}],
      meshes:[{primitives:[{extras:{...row,partId:corrupt?'wrong':'roof'}}]}]});
    const bytes=Buffer.alloc(20+Math.ceil(body.length/4)*4,32);
    bytes.write('glTF');bytes.writeUInt32LE(2,4);bytes.writeUInt32LE(bytes.length,8);
    bytes.writeUInt32LE(bytes.length-20,12);bytes.write('JSON',16);bytes.write(body,20);
    const outputs={'scene.glb':bytes,'city-checks.json':JSON.stringify({schema:'map-white-model.city/1',revision,brief}),
      'white-identity.json':JSON.stringify({...book,pairSha256:pin,sceneSha256:sha(bytes)})};
    const hashes={};
    for(const [k,v] of Object.entries(outputs)){await writeFile(join(out,k),v);hashes[k]=sha(v);}
    await writeFile(join(out,'manifest.json'),JSON.stringify({revision,mapId,status:'draft',schema:'map-edit-assist.source-analysis/1',objects:1,files:hashes,inputSha256:source,intakeSha256:intake}));
  }
  const args={directory,output:directory,pairSha256:pin,whiteRunner};
  await assert.rejects(openCity({...args,pairSha256:'wrong'}),/untrusted/);
  const c=await openCity(args);
  const send=(stage,m=c)=>m.dispatch({stage,inputId:pin});
  await send('intake');
  await assert.rejects(send('white'),/approval/);
  assert.throws(()=>c.approveRoster('other'));
  c.approveRoster(pin);
  assert.equal((await send('white')).result.evidence.review,'pending');
  assert.equal((await c.glb()).toString('ascii',0,4),'glTF');
  await writeFile(join(c.folder,'white','scene.glb'),'other');
  await assert.rejects(c.glb(),/model changed/);
  const p=await openCity({...args,previewOnly:true});
  await send('intake',p);
  assert.throws(()=>p.approveRoster(pin));
  await writeFile(join(p.folder,'locations.json'),'{}');
  await assert.rejects(send('white',p),/changed/);
  assert.equal(calls,1);
  const bad=await openCity({...args,previewOnly:true,whiteRunner:opts=>whiteRunner(opts,true)});
  await send('intake',bad);
  await assert.rejects(send('white',bad),/unexpected GLB part/);
});
