import * as T from 'three';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bevelBlocks,createLandmark,placeOnMap,resolveApproach,landmarkRunner} from '../src/landmark.mjs';
import {metricUV,validateBinding,checkResearch} from '../src/surfaces.mjs';
import {skillURL} from '../src/router.mjs';
import {partAddress} from '../src/scene.mjs';

const r={instanceId:'i',assetId:'a',parcelId:'lot',entityId:'e',memberId:'m',partId:'p',surfaceId:'s',role:'frame',materialIntent:'stone',permissions:['geometry','shading']};
const s={modelHash:'e'.repeat(64),revision:'sample',parcelId:'lot',registrations:[r]};
const key=partAddress(r);
function demo(){
 const root=new T.Group(),o=new T.Mesh(new T.BoxGeometry(2,3,1).deleteAttribute('uv'),new T.MeshStandardMaterial());
 o.geometry.clearGroups();o.userData={...r};o.position.y=1.5;root.add(o);return root;
}
test('gray optimization isolates edits, preserves bounds and restores exactly',()=>{
 const root=demo(),original=root.children[0],candidate=createLandmark(root,s);
 const effect=candidate.bevel(key,{radius:.03});
 assert.ok(effect.after>effect.before);
 assert.notEqual(candidate.node(key).geometry,original.geometry);
 const g=metricUV(original,root,2);
 assert.equal(g.attributes.uv.count,36);assert.equal(original.geometry.attributes.uv,undefined);
 candidate.shade(key,new T.MeshStandardMaterial({color:0x111111}));
 assert.notEqual(candidate.node(key).material,original.material);
 candidate.reset();assert.equal(candidate.node(key).geometry,original.geometry);
 assert.equal(candidate.node(key).material,original.material);
 candidate.dispose();assert.throws(()=>candidate.bevel(key,{radius:.02}));
});
test('reject stale sources, duplicate identity, privilege loss, invalid budgets and non-boxes',()=>{
 const pin={revision:'v',sourceHash:s.modelHash,sha256:s.modelHash,parents:[r]};
 assert.equal(validateBinding([r],pin).members,1);
 assert.throws(()=>validateBinding([r],{...pin,sha256:'dead'}));
 assert.throws(()=>validateBinding([r,r],pin));
 assert.throws(()=>validateBinding([r],{...pin,parents:[{...r,protected:true}]}));
 const src=demo();
 const c=createLandmark(src,{...s,triangleBudget:13});
 assert.throws(()=>c.bevel(key,{radius:.03}),/budget/);c.dispose();
 src.userData.protected=true;
 assert.throws(()=>createLandmark(src,s).bevel(key,{radius:.02}),/permission/);
 assert.equal(bevelBlocks(new T.SphereGeometry(),{radius:.02}),null);
 assert.equal(bevelBlocks(new T.PlaneGeometry().deleteAttribute('uv'),{radius:.02}),null);
});
test('single replacement, reverse and protected west entrance review',()=>{
 const site=new T.Group(),old=demo(),tower=demo();old.userData.parcelId='lot';site.add(old);
 const spec={parcelId:'lot',rect:[0,0,2,2],metersPerUnit:2,revision:'r',modelRevision:'r'};
 assert.throws(()=>placeOnMap(site,tower,{...spec,revision:'q'}));
 assert.throws(()=>placeOnMap(site,tower,{...spec,metersPerUnit:.2}));
 const foreign=demo();foreign.children[0].userData.parcelId='elsewhere';
 assert.throws(()=>placeOnMap(site,foreign,spec));
 assert.equal(old.visible,true);
 const {undo}=placeOnMap(site,tower,spec);assert.equal(old.visible,false);undo();
 assert.equal(old.visible,true);assert.equal(tower.parent,null);
 const route=[-22,-2,-16,2],bed={bounds:[-21,-12,-18,12],id:'west'};
 const {result}=resolveApproach([bed],route);
 assert.equal(result.length,2);assert.equal(resolveApproach(result,route).conflicts.length,0);
 assert.throws(()=>resolveApproach([{...bed,protected:true}],route));
});
test('reference carries unresolved fields, and cannot attach to the wrong object or revision',()=>{
 const pin={entityId:'e',sourceHash:s.modelHash,revision:'r',parents:[r],fields:['height']};
 const g={field:'height',memberIds:['m'],facts:[{value:20,sourceIds:['book']}],missing:['steps']};
 const study={revision:'r',entityId:'e',inputSha256:s.modelHash,gaps:[g],sources:[{id:'book'}]};
 assert.deepEqual(checkResearch(study,pin).missing,['height']);
 for(const patch of [{entityId:'other'},{revision:'old'},{inputSha256:'x'},{gaps:[]},{gaps:[g,g]},{sources:[{id:'missing'}]},
  {gaps:[{...g,memberIds:['wrong']}]},{gaps:[{...g,facts:[{value:20}]}]}]){
  assert.throws(()=>checkResearch({...study,...patch},pin));
 }
});
test('stage and URL select only host recipes with explicit grants',async()=>{
 const editor=createLandmark(demo(),s),mat=new T.MeshStandardMaterial({color:0x434343,roughness:.72});
 const settings={editor,rows:[r],recipeId:'a'.repeat(64),...s,shape:()=>({radius:.02}),finish:()=>mat};
 const run=landmarkRunner(settings),req={inputId:run.inputId,target:key,stage:'geometry'};
 assert((await run.dispatch(req)).result.evidence.changed);
 const second={inputId:req.inputId,target:key,prompt:skillURL('shading'),params:{color:'#434343',metalness:0,roughness:.72}};
 assert.equal((await run.dispatch(second)).status,'candidate');assert.equal(editor.node(key).material,mat);
 for(const bad of [{...req,inputId:'expired'},{...req,target:'wrong'},{...req,params:{width:1.2}},
  {...second,params:{...second.params,roughness:.8}},{...req,stage:'post',target:undefined}])await assert.rejects(run.dispatch(bad));
 assert.throws(()=>landmarkRunner({...settings,revision:'old'}));
 assert.throws(()=>createLandmark(demo(),{...s,triangleBudget:NaN}));
 assert.throws(()=>createLandmark(demo(),{...s,triangleBudget:10}));
 assert.throws(()=>createLandmark(demo(),{...s,registrations:[{...r,memberId:'foreign'}]}));
});
test('new detail carries parent ownership and is detached by reset',()=>{
 const editor=createLandmark(demo(),{...s,registrations:[{...r,permissions:['detail']}]});
 const node=demo().children[0];node.removeFromParent();
 node.userData={...r,parentPartId:'p',partId:'new',surfaceId:'new/s',entityId:'foreign'};
 assert.throws(()=>editor.attach(key,node));
 node.userData.entityId='e';editor.attach(key,node);assert.equal(node.parent,editor.group);
 assert.throws(()=>editor.attach(key,node.clone()));
 editor.reset();assert.equal(node.parent,null);
});

test('mixed plots keep protected ground and restore only selected buildings',()=>{
 const map=new T.Group(),plot=demo(),tower=demo(),ground=plot.children[0].clone();
 const shell=plot.children[0];shell.userData.role='building';
 ground.userData={parcelId:'lot',memberId:'base',role:'ground',protected:true};
 plot.userData.parcelId='lot';plot.add(ground);map.add(plot);
 const spec={parcelId:'lot',rect:[0,0,2,2],metersPerUnit:2,revision:'r',modelRevision:'r'};
 for(const replaceMembers of [undefined,[],['base'],['m','bad'],['m','m']]){
   assert.throws(()=>placeOnMap(map,tower,{...spec,replaceMembers}));
   assert.ok(ground.visible&&shell.visible&&plot.visible&&!map.parent);
 }
 const receipt=placeOnMap(map,tower,{...spec,replaceMembers:['m']});
 assert.ok(plot.visible&&ground.visible&&!shell.visible);
 receipt.undo();assert.ok(ground.visible&&plot.visible&&shell.visible&&!tower.parent);
});
