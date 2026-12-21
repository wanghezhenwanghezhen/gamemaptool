import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {previewPlan} from '../src/layout.mjs';
import {indexParts} from '../src/scene.mjs';
test('paving starts with whole units, cuts only at the finishing edge in either direction',()=>{
  for(const direction of ['forward','reverse']){
    for(const [limit,count,end] of [[5.09,10,[]],[5.35,10,[.25]],[5.21,9,[.305,.305]],[.62,0,[.305,.305]]]){
      const spec={id:'path',family:'maps',limit,candidate:{width:.5,pitch:.51,count,end,direction}};
      const p=previewPlan(T,spec);
      const widths=p.boxes.map(row=>row[1]);
      assert.deepEqual(widths,[...Array(count).fill(.5),...end]);
      const spans=p.boxes.map(([x,w])=>[x,x+w]).sort((a,b)=>a[0]-b[0]);
      assert.ok(Math.abs(spans[0][0])<1e-6&&Math.abs(spans.at(-1)[1]-limit)<1e-6);
      spans.slice(1).forEach(([x],i)=>assert.ok(Math.abs(x-spans[i][1]-.01)<1e-6));
      p.dispose();
      assert.throws(()=>previewPlan(T,{...spec,limit:limit+.005}),/close/);
    }
  }
});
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
