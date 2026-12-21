import {openMap} from '../src/pipeline.mjs';
import {skillURL} from '../src/router.mjs';
const map=await openMap();
const a=await map.dispatch({inputId:map.inputId,stage:'intake'});
// Explicit approval is confined to this public training fixture.
map.approveRoster(a.result.evidence.intake);
const b=await map.dispatch({inputId:map.inputId,prompt:skillURL('white')+' Analyze the approved sample'});
console.log(map.folder,JSON.stringify(b,null,2));
