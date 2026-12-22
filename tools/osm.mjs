import {sourceFromMap,openMap} from '../src/pipeline.mjs';
import {mkdir} from 'node:fs/promises';
import {runtime} from '../tools/sync.mjs';
await mkdir('runs',{recursive:true});
const out='runs/raw-'+Date.now()+'.json';
await sourceFromMap({format:'osm',input:runtime+'/map-data-import/examples/block.osm',mapId:'demo',floorHeight:3,out});
const m=await openMap({source:out});
const a=await m.dispatch({stage:'intake',inputId:m.inputId});
m.approveRoster(a.result.evidence.intake); // Only this fixed public example.
console.log(JSON.stringify((await m.dispatch({stage:'white',inputId:m.inputId})).result));
