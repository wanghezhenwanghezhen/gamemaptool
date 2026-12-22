import test from 'node:test';
import assert from 'node:assert/strict';
import {placementCheck} from '../src/placement.mjs';
const h='7'.repeat(64),id='test',outlineXY=[[0,0],[4,0],[4,3],[0,3]];
const fp={mode:'source-footprint',memberIds:['a'],metersPerCell:1,offsetU:[0,0],
 geometryM:{type:'Polygon',coordinates:[outlineXY]}};
const p={id,gameDecision:{sourceId:id,footprint:fp},members:[{id:'a',role:'building',group:id,outlineXY}]};
const candidate={sourceId:id,sceneHash:h,units:'m',scale:1,up:'Y',yawDegrees:0,hullAreaM2:12,heightM:8,
 heightSource:'estimate',minClearanceM:0,groundRetained:true,neighborOverlap:0,replaced:['a']};
test('templates, missing members, excess area, wrong units and fake injection never qualify',()=>{
 for(const change of [{sourceId:'wrong'},{replaced:[]},{replaced:['a','a']},{units:'U'},{scale:3},
  {groundRetained:false},{neighborOverlap:1},{hullAreaM2:72},{heightSource:'osm.height'},{injection:h}]){
   assert.equal(placementCheck(p,{...candidate,...change}).state,'blocked',JSON.stringify(change));
 }
 const group=structuredClone(p);group.gameDecision.footprint.mode='game-design';
 assert.equal(placementCheck(group,candidate).state,'blocked');
});
test('ground mesh alone cannot discharge paving, access, landscape and measurement',()=>{
 const review=placementCheck(p,candidate);
 assert.equal(review.state,'trial-only');
 assert.deepEqual(review.pending,['height','candidate-binding','orientation','sharedPaving','landscape','entranceAccess','beforeAfter']);
 const evidence={sourceId:id,sceneHash:h,height:h,orientation:h,sharedPaving:h,landscape:h,entranceAccess:h,beforeAfter:h};
 const measured={...candidate,heightSource:'survey'};
 assert.equal(placementCheck(p,measured,evidence).state,'ready-for-review');
 assert.equal(placementCheck(p,measured,{...evidence,sceneHash:'2'.repeat(64)}).state,'trial-only');
});
