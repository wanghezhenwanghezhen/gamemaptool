import test from 'node:test';
import assert from 'node:assert/strict';
import {bindRoadDisplay,roadMeshGroups} from '../src/road-input.js';
import {drawing} from '../src/draw.js';
test('display consumes approved widths and fixed cells without changing walking geometry',()=>{
 const network=[{id:'a',nodes:['1','2'],tags:{highway:'service'},xy:[[0,0],[60,0]]}];
 const src={source:{format:'osm',network},mapId:'test',title:'test',revision:'rev',parcels:[],roads:[],units:{horizontal:'m',vertical:'m'}};
 const doc={schema:'map-data-import.roads/1',inputSha256:'hash',revision:'rev',settings:{mode:'metric',visible:true},lines:[{id:'a',rank:5,widthM:13,color:'#112233'}],rects:[]};
 const old=JSON.stringify(network);
 assert.throws(()=>bindRoadDisplay({...src},doc,'old'),/Stale/);
 const a={...src};bindRoadDisplay(a,doc,'hash');
 assert.equal(roadMeshGroups(a)[0].roadFaces[0][0][1],-6.5);
 assert.match(drawing(a,{mode:'plan'}),/#112233/);
 const b={...src};bindRoadDisplay(b,{...doc,settings:{mode:'main5'},rects:[{rect:[0,0,50,50],color:'#aabbcc'}]},'hash');
 assert.equal(roadMeshGroups(b)[0].roadFaces[0][2][0],50);
 assert.equal(JSON.stringify(network),old);
 assert.doesNotMatch(drawing(b,{mode:'plan'}),/data-id="a"/);
 assert.throws(()=>bindRoadDisplay({...src},{...doc,lines:[{...doc.lines[0],widthM:-1}]},'hash'),/Invalid/);
});
