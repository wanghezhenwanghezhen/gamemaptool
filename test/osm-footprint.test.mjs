import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {sourceIntake} from '../packages/map-data-import/src/production-cards.js';
import {productionCards} from '../packages/map-white-model/src/production-cards.js';
import {mass} from '../packages/map-white-model/src/model.js';

for (const mode of ['source-footprint', 'game-design', 'reserved', 'legacy']) {
  test('city intake and white cards preserve evidence boundaries · '+mode, t => {
    const root=mkdtempSync(join(tmpdir(),'footprint-'));
    t.after(()=>rmSync(root,{recursive:true,force:true}));
    const input=join(root,'source.json'), out=join(root,'intake.json');
    const ring=[[0,0],[8,0],[4,8],[0,0]];
    const exact=mode==='source-footprint';
    const footprint={mode,geometryM:{type:'Polygon',coordinates:[ring]},memberIds:['site/m1'],
      metersPerCell:2,offsetU:[1,1]};
    const gameDecision={role:'名片',observedUse:exact?'library':null};
    if(mode!=='legacy')gameDecision.footprint=footprint;
    const parcel={id:'site',name:'Synthetic',sourceRef:'fixture',rect:[0,0,6,6],use:'名片',
      rawTags:{building:'yes'},classification:{category:'地标建筑'},gameDecision,
      height:3,heightSource:'design.placeholder',designTags:[],
      members:[{id:'site/m1',group:'site',role:mode==='reserved'?'site':'building',
        rings:[0,3].map(z=>ring.slice(0,-1).map(([x,y])=>[x/2+1,y/2+1,z]))}]};
    const project={mapId:'demo',schema:'map-edit-assist.source/1',revision:'r',stage:'candidate',
      profileVersion:'game-grid/1',source:{format:'game-grid'},layout:{game:{policy:'city',metersPerCell:2}},
      parcels:[parcel],units:{horizontal:'U',vertical:'U'}};
    writeFileSync(input,JSON.stringify(project));
    sourceIntake({input,out});
    const intake=JSON.parse(readFileSync(out,'utf8'));
    const files=new Map(), scene={...project,roads:[],parcels:[mass(parcel,project.units)]};
    const report=productionCards({project,scene,inventory:project.parcels,opt:{input},
      inputHash:intake.inputSha256,write:(file,bytes)=>files.set(file,bytes)});
    for(const entity of [intake.entities[0], report.entities[0]]){
      assert.deepEqual(entity.facts.filter(f=>f.field==='use').map(f=>f.value), exact?['library']:[]);
      assert.equal(entity.cards[0].gaps.includes('use'),!exact);
      assert.equal(entity.route.method,'gemini-stage-gaps');
      assert.deepEqual(entity.route.research,{state:'route-only',invocationVerified:false});
      const review=entity.placementReview??entity.boundary.placementReview;
      assert.equal(review.singleReplacement,exact?'pending-review':'blocked');
      assert.ok(review.required.includes('ground-and-paving'));
      assert.ok(review.required.includes('landscape-and-access'));
    }
    const entity=report.entities[0];
    const plan=JSON.parse(files.get(entity.cards[0].outputs[0].file));
    assert.equal(plan.field,'game-plot');
    assert.match(plan.interpretation,/illustrative.*2 metres/);
    if(exact)assert.deepEqual(plan.footprint,footprint);
    const bytes=files.get(entity.cards[1].outputs.find(o=>o.kind==='model').file);
    const doc=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
    const members=doc.meshes.flatMap(m=>m.primitives).map(p=>p.extras);
    assert.deepEqual(members.filter(m=>m.role==='building').map(m=>m.memberId),
      mode==='reserved'?[]:['site/m1']);
    assert.ok(members.some(m=>['site','ground'].includes(m.role)&&m.protected));
  });
}
