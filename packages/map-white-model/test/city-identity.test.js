import test from 'node:test';
import assert from 'node:assert/strict';
import {cityIdentity,whiteIdentity} from '../src/city-identity.js';

test('author keys survive sorting, protection survives splitting, duplicate keys block',()=>{
  const p={id:'a',gameDecision:{model:'门楼台基'},members:[{id:'a/4',role:'building',protected:true},{id:'a/1',role:'building'}]};
  const d={mapId:'m',layout:{game:{policy:'city'}},parcels:[p]};
  const first=cityIdentity(d).parts[0];
  assert.equal(first.designPart,'upper-roof');
  assert.equal(first.protected,true);
  p.members.reverse();
  assert.deepEqual(cityIdentity(d).parts[1],first);
  p.members.push(p.members[1]);
  assert.throws(()=>cityIdentity(d),/duplicate/);
  assert.equal(whiteIdentity('m',{id:'b',parcelId:'lot'},{id:'base'}).entityId,'b');
});
import {glb} from '../src/glb.js';
test('split building retains parcel at both levels',()=>{
  const buf=glb({mapId:'m',units:{},parcels:[{id:'b',parcelId:'lot',rect:[0,0,5,3]}],roads:[]});
  const doc=JSON.parse(buf.subarray(20,20+buf.readUInt32LE(12)));
  const row=doc.meshes[0].primitives[0].extras;
  assert.equal(doc.nodes[0].extras.parcelId,'lot');
  assert.equal(row.parcelId,'lot');
  assert.equal(row.entityId,'b');
  assert.equal(row.protected,true);
});
