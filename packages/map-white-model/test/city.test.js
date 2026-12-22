import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {inspectCity} from '../src/city-checks.js';

function sample(){
  const ids=['0,0','1,0'];
  const stations=ids.map((id,x)=>({id,x,y:0,sourceRoad:'r',next:[ids[1-x]],building:'b'+x,role:x?'商店':'名片'}));
  const brief={grid:[90,90],metersPerCell:3,story:['b0','b1'],revision:'a',inputSha256:'b'};
  const story=ids.map((node,i)=>({id:'b'+i,node}));
  const o={source:{parentRevision:'a',parentSha256:'b',network:[{nodes:ids,xy:[[2.5,2.5],[7.5,2.5]]}]},
    layout:{game:{policy:'city',start:ids[0],grid:brief.grid,metersPerCell:3,stepCells:5,stations,
      events:[],story,legs:[[...ids]],cityDesign:{brief,protectedWater:[],permittedBridgeTiles:[],warnings:[]}}},
    sites:[],roads:ids.map((s,j)=>({id:'tile/'+s,rect:[j*5,0,5,5],road:{widthM:15,sourceRoad:'r'}})),
    parcels:ids.map((s,j)=>({id:'b'+j,rect:[j*5,5,5,5],station:s,entrance:[j*5+2.5,2.5],entranceNodes:[s],use:j?'商店':'名片'}))};
  return o;
}
function signed(o){return {...o,revision:createHash('sha256').update(JSON.stringify(o)).digest('hex')}}
test('city checks graph, site, events and same-revision gates',()=>{
  const obj=inspectCity(signed(sample()));
  assert.equal(obj.stats.landmarkShop,1);
  assert.deepEqual(obj.stats.storySteps,[1]);
  assert.throws(()=>inspectCity(sample()),/revision/);
  for(const edit of [s=>s.parcels[0].rect[1]=0,s=>s.source.network[0].xy[1][1]=9,
    s=>s.layout.game.cityDesign.protectedWater=['0,1'],s=>s.layout.game.legs[0].pop(),
    s=>s.layout.game.events.push({role:'商店',target:'b1',gate:'1,0',station:'0,0',distance:1})]){
    const s=sample();edit(s);assert.throws(()=>inspectCity(signed(s)));
  }
  assert.equal(inspectCity({}),null);
});
