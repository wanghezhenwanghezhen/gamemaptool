import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {roadView} from '../src/road-view.js';
import {cityCommand} from '../src/city-plan.js';

test('city survey → reviewed brief → candidate, no private fixture', {skip:!process.env.MAP_IMPORT_PYTHON}, t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'city-sample-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const file=name=>path.join(root,name),input=file('snapshot.json');
  const write=(key,data)=>fs.writeFileSync(file(key),JSON.stringify(data));
  const read=key=>JSON.parse(fs.readFileSync(file(key),'utf8'));
  const parcels=Array.from({length:36},(_,i)=>({
    id:'way/'+(50+i),name:'object '+i,sourceRef:'fixture',height:5,heightSource:'osm.height',
    rect:[20+i%6*40,20+Math.floor(i/6)*40,9,8],rawTags:{building:['apartments','retail','school','palace'][i%4]}
  }));
  for(const p of parcels){
    const [x,y,w,h]=p.rect;
    p.geometry={type:'Polygon',coordinates:[[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]]]};
    p.classification={};p.members=[];
  }
  const xy=[[0,0],[240,0],[240,240],[0,240],[0,0]];
  write('snapshot.json',{revision:'test-1',schema:'map-edit-assist.source/1',stage:'candidate',
    title:'Custom',mapMeta:{city:'test'},mapId:'test',units:{horizontal:'m',vertical:'m'},
    source:{format:'osm',sha256:'fixture',attribution:'synthetic',points:{},issues:[],transform:{landscape:[]},
      network:[{id:'way/1',xy,nodes:['1','2','3','4','1'],tags:{highway:'primary'}}]},parcels});
  const roads=file('roads.json');
  roadView({input,out:roads});
  const run=(command,dir,extra={})=>cityCommand(command,{input,roadView:roads,out:file(dir),...extra},process.env.MAP_IMPORT_PYTHON);
  run('city-survey','survey');
  const b=read('survey/brief.json'),brief=file('edited.json');
  b.grid=[120,140];b.structure='east-west';b.story=['way/53','way/61'];b.eventsPerKind=0;
  write('edited.json',b);
  const result=run('city-plan','one',{brief});
  assert.equal(read('one/intake.json').revision,result.revision);
  assert.deepEqual(read('one/locations.json').story.map(p=>p.id),b.story);
  assert.equal(result.revision,run('city-plan','two',{brief}).revision);
  assert.throws(()=>run('city-plan','one',{brief}),/NEW_FOLDER/);
  for(const bad of [{story:['way/999']},{revision:'old'},{crossings:['way/1']},{grid:[51,51]},{seed:-1}]){
    write('edited.json',{...b,...bad});
    assert.throws(()=>run('city-plan','bad',{brief}));
    assert.ok(!fs.existsSync(file('bad')));
  }
});
