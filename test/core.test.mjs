import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import * as T from 'three';
import {plan,execute,stages,skillURL,resolveSkill,address} from '../src/router.mjs';
import {proposeRequest,context} from '../src/context.mjs';
import {assessGroup,evidenceLevel} from '../src/quality.mjs';
import {openScene} from '../src/scene.mjs';
import {openMap} from '../src/pipeline.mjs';
import {runtime,root} from '../tools/sync.mjs';
const inputId='input';
const host={inputId,allowed:{shading:['wall','glass'],geometry:['wall']},protected:['glass']};
const read=(k,p)=>readFile(join(k==='hub'?root:join(runtime,'map-production-workflow'),p),'utf8');
const base={stage:'shading',params:{color:'#123456'},target:'wall',inputId};
test('five contexts and fixed aliases',async()=>{
  for(const stage of stages){
    const docs=await context({prompt:skillURL(stage)},host,read);
    const req=JSON.parse(docs.texts[2]);
    assert.equal(req.stage,stage);
    assert.equal(docs.manifest.stage,stage);
    assert.equal(docs.texts.length,5);
    assert.equal(resolveSkill({prompt:'Use '+skillURL(stage,'main')}),stage);
  }
});
test('reject stale manifest before consulting a model',async()=>{
  await assert.rejects(context({stage:'post'},host,async()=>JSON.stringify({version:'0.0.1'})),/manifest/);
});
test('reject unknown links, conflicting stage and unverifiable commit',()=>{
  for(const prompt of ['https://example.com/',skillURL('post'),skillURL('shading','dev'),skillURL('shading')+' '+skillURL('post')])
    assert.throws(()=>plan({...base,prompt},host));
});
test('bad settings, stale inputs, protected slots',()=>{
  for(const extra of [{target:'glass'},{target:'unknown'},{inputId:'old'},{params:{color:'red'}},{params:{metalness:2}},{params:{exposure:2}}])
    assert.throws(()=>plan({...base,...extra},host));
});
test('a model only proposes',async()=>{
  const req={prompt:skillURL('shading')+' make wall red'};
  const draft=await proposeRequest(req,host,read,async()=>({target:'wall',params:{color:'#ff0000'}}));
  assert.equal(draft.job.params.color,'#FF0000');
  assert.equal((await proposeRequest(req,host,read)).status,'read');
  await assert.rejects(proposeRequest(req,host,read,async()=>({...base,run:'shell'})));
  await assert.rejects(proposeRequest(req,host,read,async()=>({target:'glass',params:base.params})));
  await assert.rejects(execute(base,host));
});
test('separate shared material and geometry, preserve IDs, restore, reject conflict',async()=>{
  const a=new T.Mesh(new T.BoxGeometry(4,2,3),new T.MeshStandardMaterial()),b=a.clone();
  const parts=new Map([['wall',{mesh:a}],['glass',{mesh:b,protected:true}]]);
  const scene=openScene({...host,parts,render:()=>{},version:'test'});
  const req={...base,inputId:scene.inputId};
  await scene.dispatch(req);
  await assert.rejects(scene.dispatch(req));
  assert.notEqual(a.material,b.material);assert.equal(b.material.color.getHexString(),'ffffff');
  await scene.dispatch({stage:'geometry',target:'wall',params:{height:1.2},inputId:scene.inputId});
  assert.notEqual(a.geometry,b.geometry);assert.equal(a.geometry.boundingBox.min.y,-1);
  scene.reset();assert.equal(a.geometry,b.geometry);assert.equal(a.material,b.material);
  assert.notEqual(address('a/b','c'),address('a','b/c'));
  scene.dispose();scene.dispose();
});
test('a failed render leaves the original material intact',async()=>{
  const a=new T.Mesh(),m=a.material;
  const scene=openScene({...host,parts:new Map([['wall',{mesh:a}]]),render:()=>{throw Error('render failed');}});
  await assert.rejects(scene.dispatch({...base,inputId:scene.inputId}));
  assert.equal(a.material,m);assert.equal(scene.snapshot().ops.length,0);
});
test('review evidence cannot upgrade without holdout or authorize a write',()=>{
  const view={camera:'a',assetHash:'asset',frameHash:'x',visibleIds:[1],matchesRole:true,descriptionAgrees:true,depthVerified:true};
  const r=assessGroup([1,2],[view,{...view,camera:'b',frameHash:'y'}]);
  assert.deepEqual(r.reviewable,[1]);assert.deepEqual(r.needMoreViews,[2]);assert.equal(r.authorized,false);
  assert.deepEqual(assessGroup([1],[view,view]).reviewable,[]);
  assert.deepEqual(assessGroup([1],[view,{...view,camera:'c',frameHash:'z',depthVerified:'false'}]).reviewable,[]);
  assert.equal(evidenceLevel({source:'a',scope:'b',exclusions:'c'}).level,'G0');
});
test('pinned intake, approval, white model, GLB readback, stale roster rejection',async()=>{
  const output=await mkdtemp(join(tmpdir(),'gamemaptool-'));
  try{
    const source=join(output,'paired.json');
    await writeFile(source,JSON.stringify({schema:'map-edit-assist.source/1',layout:{game:{cityDesign:{}}}}));
    await assert.rejects(openMap({source,output}),/paired pipeline/);
    await assert.rejects(openMap({intake:source,output}),/paired pipeline/);
    const m=await openMap({output}),req={inputId:m.inputId};
    await assert.rejects(m.dispatch({...req,stage:'white'}));
    const row=await m.dispatch({...req,stage:'intake'});
    assert.throws(()=>m.approveRoster('wrong'));
    m.approveRoster(row.result.evidence.intake);
    const b=await m.dispatch({...req,prompt:skillURL('white')});
    assert.equal(Object.keys(b.result.reports).length,4);assert.equal((await m.glb()).toString('ascii',0,4),'glTF');
  }finally{await rm(output,{recursive:true,force:true});}
});
