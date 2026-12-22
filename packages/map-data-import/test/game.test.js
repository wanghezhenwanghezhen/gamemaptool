import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import {roadView} from '../src/road-view.js';
import {gameMap} from '../src/game-map.js';
import {makeGraph,policies} from '../src/game-graph.js';

function fixture(t){
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'game-design-'));
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  const file=name=>path.join(tmp,name);
  const network=[{id:'way/1',xy:[[0,0],[500,400]],tags:{highway:'primary',width:'8'},nodes:['a','b']},
    {id:'way/2',xy:[[0,200],[500,200]],tags:{highway:'trunk',bridge:'yes'},nodes:['c','d']}];
  const parcels=Array.from({length:20},(_,i)=>({id:'b'+i,name:'Unit '+i,rect:[i*10,15,5,5],height:6,heightSource:'osm.height',
    rawTags:{building:['apartments','school','retail','palace'][i%4]},sourceRef:'fixture',members:[],classification:{},
    geometry:{type:'Polygon',coordinates:[[[i*10,15],[i*10+5,15],[i*10,20],[i*10,15]]]}}));
  const src={mapId:'test',stage:'candidate',revision:'r',profileVersion:'source-preview/1',schema:'map-edit-assist.source/1',
    units:{horizontal:'m',vertical:'m'},title:'Test',source:{format:'osm',network,points:{},issues:[]},parcels};
  fs.writeFileSync(file('source'),JSON.stringify(src));
  return {file,src}
}
test('road review preserves observations, binds to revision and records derived views',t=>{
  const {file,src}=fixture(t);
  const input=file('source'),review=file('review'),out=file('roads');
  const changes=[{id:'way/1',widthM:13,rank:3,evidence:'survey 1',actor:'tester',reason:'measured'}];
  fs.writeFileSync(review,JSON.stringify({revision:'old',changes}));
  assert.throws(()=>roadView({input,review,out}),/Stale/);
  fs.writeFileSync(review,JSON.stringify({revision:'r',changes}));
  roadView({input,out,review});
  const r=JSON.parse(fs.readFileSync(out));
  assert.equal(r.lines[0].widthM,13);assert.equal(r.lines[0].grade,'次干路');
  assert.equal(r.lines[1].level,'bridge');assert.deepEqual(JSON.parse(fs.readFileSync(input)),src);
  roadView({input,out:file('grid'),roadNetwork:'main'});
  assert.ok(JSON.parse(fs.readFileSync(file('grid'))).rects.every(b=>b.rect[2]===50&&b.rect[3]===50));
});
test('all game policies connect distinct cycles, produce selected cards and reject changed parents',t=>{
  const {file}=fixture(t),input=file('source'),road=file('roads'),dest=file('result');
  roadView({input,out:road});
  const report=gameMap({input,roadView:road,out:dest});
  assert.equal(report.summary.length,Object.keys(policies).length);
  const footprints=new Set();
  for(const {policy} of report.summary){
    const read=f=>JSON.parse(fs.readFileSync(path.join(dest,policy,f+'.json')));
    const s=read('source'),g=s.layout.game;
    assert.equal(s.revision,read('intake').revision);
    assert.ok(s.parcels.every(p=>p.gameDecision.observedHeightM===6&&p.gameDecision.estimatedHeightM===null));
    for(const p of s.parcels)assert.deepEqual(p.gameDecision.plotRectU,p.rect);
    assert.equal(s.parcels.length+read('roster').excluded.length,20);
    assert.equal(new Set(s.parcels.map(p=>p.id)).size,s.parcels.length);
    const occupied=new Set();
    for(const {rect:[x,y,w,h]} of [...s.roads,...s.parcels]){
      assert.ok(x>=0&&y>=0&&x+w<=270&&y+h<=290);
      for(let i=x;i<x+w;i+=5)for(let j=y;j<y+h;j+=5){
        const k=i+','+j;assert.ok(!occupied.has(k));occupied.add(k)
      }
    }
    assert.ok(g.stations.every(n=>n.next.length>=2&&n.next.every(id=>g.stations.find(a=>a.id===id)?.next.includes(n.id))));
    assert.ok(g.stats.maxEventDistance<=3);
    footprints.add(g.stations.map(n=>n.id).sort().join(';'));
  }
  assert.equal(footprints.size,5);
  fs.appendFileSync(input,' ');
  assert.throws(()=>gameMap({input,roadView:road,out:file('other')}),/matching/);
  assert.throws(()=>makeGraph('choice',[],[],[0,0,100,100]),/surface/);
});
