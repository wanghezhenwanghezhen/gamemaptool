import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {sha,verify} from '../tools/sync.mjs';
import {openCity} from './city.mjs';

// These are trusted host calls. Do not bind paths, the interpreter or the
// approval digest to prompt parameters or to an untrusted upload.
export async function makeRoadView(options){
  await verify();
  const {roadView}=await import('../packages/map-data-import/src/road-view.js');
  return roadView(options);
}

async function design(action,{python,...options}){
  const executable=python??process.env.MAP_IMPORT_PYTHON??(process.platform==='win32'?'python':'python3');
  if(typeof executable!=='string'||!executable.trim())throw Error('Missing GIS interpreter');
  await verify();
  const {cityCommand}=await import('../packages/map-data-import/src/city-plan.js');
  return cityCommand(action,options,executable);
}

export function surveyCity(options){
  return design('city-survey',options);
}

export async function planCity(options){
  const result=await design('city-plan',options);
  const bytes=await readFile(join(result.out,'city-pair.json'));
  const pair=JSON.parse(bytes);
  if(pair.schema!=='city-pair/1'||pair.revision!==result.revision)throw Error('Unexpected city revision');
  for(const name of ['source','intake','roster','locations','planning']){
    const key=name+'.json';
    if(sha(await readFile(join(result.out,key)))!==pair.files[key])throw Error('City output changed: '+key);
  }
  // Record this value in the host at generation time. It is not an approval.
  return {...result,pairSha256:sha(bytes)};
}

export async function openLocalCity({directory,output,pairSha256,previewOnly=false,...extra}){
  if(Object.keys(extra).length)throw Error('Unexpected host options');
  if(typeof pairSha256!=='string'||!/^[0-9a-f]{64}$/.test(pairSha256))
    throw Error('A trusted city-pair SHA-256 is required');
  await verify();
  // Use the original pair and approval checks, including output verification.
  return openCity({directory,output,pairSha256,previewOnly,whiteRunner:async options=>{
    await verify();
    const {sourceAnalysis}=await import('../packages/map-white-model/src/source-analysis.js');
    return sourceAnalysis(options);
  }});
}
