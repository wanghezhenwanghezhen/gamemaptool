import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFile,writeFile,mkdir,mkdtemp} from 'node:fs/promises';
import {verify,root,runtime,revision,sha,lock} from '../tools/sync.mjs';
import {execute} from './router.mjs';
export {openCity} from './city.mjs';
const load=rel=>import(pathToFileURL(join(runtime,rel)));
export const example=join(runtime,'map-white-model/examples/source.json');
export async function sourceFromMap({format,input,calibration,mapId,floorHeight,draftHeight,draftHeights,out}){
  await verify();
  const {sourceImport}=await load('map-data-import/src/source-import.js');
  return sourceImport({format,input,calibration,mapId,floorHeight,draftHeight,draftHeights,out});
}
// Source and output paths belong to a trusted host. Never take a path from a prompt.
export async function openMap({source=example,output=join(root,'runs'),...extra}={}){
  if(Object.keys(extra).length)throw Error('Only source and output are accepted. Use the matching paired pipeline for pre-existing handoffs.');
  const bytes=await readFile(source),inputId=sha(bytes);
  const snapshot=JSON.parse(bytes);
  if(snapshot.layout?.game?.policy==='city'||snapshot.layout?.game?.cityDesign!==undefined||snapshot.schema!=='map-edit-assist.source/1')
    throw Error('Unsupported source. City planning requires its matching paired pipeline. Keep the original intake and review records.');
  await verify();
  const {sourceIntake}=await load('map-data-import/src/production-cards.js');
  const {sourceAnalysis}=await load('map-white-model/src/source-analysis.js');
  const rules=await readFile(join(runtime,'map-production-workflow/references/order.md'),'utf8');
  await mkdir(output,{recursive:true});
  const folder=await mkdtemp(join(output,'map-'));
  const input=join(folder,'source.json'),intake=join(folder,'intake.json'),dest=join(folder,'white');
  await writeFile(input,bytes,{flag:'wx'});
  const evidence={inputId,revision,workflow:sha(JSON.stringify(lock.modules.workflow.files)),order:sha(rules)};
  let status='new',receipt,working=false;
  const run={
    async intake(){
      if(status!=='new')throw Error('Create a new job for a new snapshot');
      const {entities,revision:sourceRevision}=sourceIntake({input,out:intake});
      const data=await readFile(intake);
      receipt=sha(data);status='roster';
      return {entities,sourceRevision,evidence:{...evidence,intake:receipt}};
    },
    async white(){
      if(status!=='approved'||sha(await readFile(intake))!==receipt)throw Error('Missing or stale roster approval');
      const {objects,revision:sourceRevision,reports}=sourceAnalysis({input,intake,out:dest});
      const model=sha(await readFile(join(dest,'scene.glb')));
      status='ready';
      return {objects,sourceRevision,reports,evidence:{...evidence,intake:receipt,model}};
    }
  };
  return {inputId,folder,rules,
    approveRoster(hash){
      if(status!=='roster'||receipt!==hash)throw Error('Roster changed');
      status='approved';
    },
    async dispatch(request){
      if(working)throw Error('Busy');
      working=true;
      try{
        if(sha(await readFile(input))!==inputId)throw Error('Source changed');
        const reply=await execute(request,{inputId,run});
        await writeFile(join(folder,reply.job.stage+'-receipt.json'),JSON.stringify(reply,null,2),{flag:'wx'});
        return reply;
      }finally{working=false;}
    },
    async glb(){
      if(status!=='ready')throw Error('White model not ready');
      const data=await readFile(join(dest,'scene.glb'));
      const record=JSON.parse(await readFile(join(folder,'white-receipt.json'),'utf8'));
      if(sha(data)!==record.result.evidence.model)throw Error('Model changed');
      return data;
    }
  };
}
