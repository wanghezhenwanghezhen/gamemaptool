import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm,copyFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {sha} from '../tools/sync.mjs';
import {makeRoadView,surveyCity,planCity,openLocalCity} from '../src/city-tools.mjs';

test('city host requires a trusted digest and owns the white runner',async()=>{
  await assert.rejects(openLocalCity({}),/trusted/);
  await assert.rejects(openLocalCity({pairSha256:'0'.repeat(64),whiteRunner(){}}),/Unexpected/);
  await assert.rejects(openLocalCity({pairSha256:'0'.repeat(64),approved:true}),/Unexpected/);
});

// Synthetic grid from the map-data-import city regression. No external dataset.
function fixture(){
  const parcels=Array.from({length:36},(_,i)=>({
    id:'way/'+(50+i),name:'object '+i,sourceRef:'fixture',height:5,heightSource:'osm.height',
    rect:[20+i%6*40,20+Math.floor(i/6)*40,9,8],rawTags:{building:['apartments','retail','school','palace'][i%4]}
  }));
  for(const p of parcels){
    const [x,y,w,h]=p.rect;
    p.geometry={type:'Polygon',coordinates:[[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]]]};
    p.classification={};p.members=[{id:p.id+'/m1',group:p.id,role:'building',outlineXY:p.geometry.coordinates[0].slice(0,4)}];
  }
  const xy=[[0,0],[240,0],[240,240],[0,240],[0,0]];
  return {revision:'test-1',schema:'map-edit-assist.source/1',stage:'candidate',
    title:'Custom',mapMeta:{city:'test'},mapId:'test',units:{horizontal:'m',vertical:'m'},
    source:{format:'osm',sha256:'fixture',attribution:'synthetic',points:{},issues:[],transform:{landscape:[]},
      network:[{id:'way/1',xy,nodes:['1','2','3','4','1'],tags:{highway:'primary'}}]},parcels};
}

test('synthetic survey, reviewed 12-parcel city, mismatched pair and GLB readback',
  {skip:!process.env.MAP_IMPORT_PYTHON&&'Set MAP_IMPORT_PYTHON to a GIS Python interpreter'},async t=>{
  const root=await mkdtemp(join(tmpdir(),'gamemaptool-city-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const path=name=>join(root,name);
  const input=path('snapshot.json'),roadView=path('roads.json'),brief=path('brief.json');
  const directory=path('layout'),output=path('candidates');
  const save=(dest,value)=>writeFile(dest,JSON.stringify(value),{flag:'wx'});
  await save(input,fixture());
  await makeRoadView({input,out:roadView});
  await surveyCity({input,roadView,out:path('survey')});
  const design=JSON.parse(await readFile(path('survey/brief.json')));
  Object.assign(design,{grid:[120,140],structure:'east-west',story:['way/53','way/61'],eventsPerKind:0});
  await save(brief,design);
  const plan=await planCity({input,roadView,brief,out:directory});
  assert.equal(plan.pairSha256,sha(await readFile(path('layout/city-pair.json'))));
  const options={directory,output,pairSha256:plan.pairSha256};
  await assert.rejects(openLocalCity({...options,pairSha256:'0'.repeat(64)}),/untrusted pair/);
  const city=await openLocalCity(options);
  const send=stage=>city.dispatch({stage,inputId:city.inputId});
  await assert.rejects(city.glb(),/not ready/);
  const review=await send('intake');
  assert.equal(review.result.entities.length,12);
  assert.equal(review.result.evidence.revision,plan.revision);
  await assert.rejects(send('white'),/approval required/);
  assert.throws(()=>city.approveRoster('wrong'),/matching roster/);
  city.approveRoster(plan.pairSha256); // Test fixture only.
  const white=await send('white');
  assert.equal(white.result.objects,12);
  // One source polygon per entity. Generic game blocks must not replace the 12 outlines.
  assert.equal(white.result.parts,12);
  const saved=JSON.parse(await readFile(path('layout/source.json')));
  assert.ok(saved.parcels.every(p=>p.gameDecision.footprint.mode==='source-footprint' &&
    p.members.length===1 && p.members[0].role==='building'));
  assert.equal(white.result.evidence.review,'pending');
  const glb=await city.glb();
  assert.equal(sha(glb),white.result.evidence.model);
  assert.equal(glb.toString('ascii',0,4),'glTF');
  const subject=saved.parcels[0];
  const proposal={sourceId:subject.id,whiteSHA:sha(glb),sceneHash:'2'.repeat(64),
    heightM:5,heightSource:'osm.height',units:'m',up:'Y',scale:1,yawDegrees:0,hullAreaM2:72,
    minClearanceM:0,groundRetained:true,neighborOverlap:0,replaced:subject.members.map(m=>m.id)};
  assert.equal((await city.reviewReplacement(proposal)).state,'trial-only');
  assert.equal((await city.reviewReplacement({...proposal,replaced:['fictional']})).state,'blocked');
  await assert.rejects(city.reviewReplacement({...proposal,whiteSHA:'wrong'}),/white model changed/);
  const second=path('other.json');
  await save(second,{...design,story:[...design.story].reverse()});
  const other=await planCity({input,roadView,brief:second,out:path('other')});
  assert.notEqual(other.revision,plan.revision);
  await copyFile(path('other/intake.json'),path('layout/intake.json'));
  await assert.rejects(openLocalCity(options),/intake.json changed/);
  assert.equal(sha(await city.glb()),white.result.evidence.model); // The session owns an isolated snapshot.
  await writeFile(join(city.folder,'white','scene.glb'),Buffer.alloc(0));
  await assert.rejects(city.glb(),/model changed/);
  t.diagnostic(JSON.stringify({revision:plan.revision,pair:plan.pairSha256,model:sha(glb)}));
});
