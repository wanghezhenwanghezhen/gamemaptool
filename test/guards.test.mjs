import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {previewPlan} from '../src/layout.mjs';
import {indexParts} from '../src/scene.mjs';
test('partial GLB identities stay read-only, inherited protection survives',()=>{
  const scene=new T.Group(),mesh=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial());
  scene.userData.parcelId='ground';scene.add(mesh);
  const extras={role:'wall',memberId:'w'};
  const model={scene,parser:{associations:new Map([[mesh,{meshes:0}]]),json:{meshes:[{primitives:[{extras}]}]}}};
  const first=()=>[...indexParts(model).parts.values()][0];
  assert.equal(first().protected,true);
  Object.assign(extras,{partId:'wall',instanceId:'i',assetId:'asset',surfaceId:'s'});
  assert.equal(first().protected,false);
  mesh.userData.role='glass';assert.equal(first().protected,true);delete mesh.userData.role;
  mesh.userData.partId='wall';delete extras.partId;
  assert.deepEqual([...indexParts(model).parts.keys()],['ground/i/asset/wall/s']);
  scene.userData.protected=true;assert.equal(first().protected,true);
});
test('five envelope candidates are isolated and reject occupied runs',()=>{
  for(const [family,limit,candidate] of [
    ['landmarks',5,{width:.3}],['shops',6,{count:3,width:2}],['residential',3,{extension:.7}],
    ['decoration',5,{width:.7,count:5,pitch:1}],['maps',2.2,{count:4,width:.5,pitch:.55}]
  ]){
    const spec={id:'test',family,limit,candidate};
    const p=previewPlan(T,spec),root=new T.Group();root.add(p.group);
    assert.ok(new T.Box3().setFromObject(root).max.x<=limit+1e-6);
    p.dispose();assert.equal(root.children.length,0);
    assert.throws(()=>previewPlan(T,{...spec,blocked:[[0,limit]]}));
  }
});
