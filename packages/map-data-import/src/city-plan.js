import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {digest} from './road-view.js';
import {readGameRoads} from './game-map.js';
import {sourceIntake} from './production-cards.js';

export function cityCommand(action,opt,python){
  const {input,roadView,brief,out}=opt, build=action==='city-plan';
  if(!input||!roadView||!out||!!brief!==build||fs.existsSync(out)||
    Object.keys(opt).some(k=>!['input','roadView','out','brief'].includes(k)))
    throw Error('Supply --input --road-view --out NEW_FOLDER and --brief only for city-plan');
  const {src,doc}=readGameRoads(input,roadView);
  const dest=path.resolve(out),dir=path.dirname(dest);
  fs.mkdirSync(dir,{recursive:true});
  const tmp=fs.mkdtempSync(path.join(dir,'.city-'));
  const file=name=>path.join(tmp,name+'.json');
  const read=name=>JSON.parse(fs.readFileSync(file(name),'utf8'));
  const write=(name,obj)=>fs.writeFileSync(file(name),JSON.stringify(obj));
  try{
    const script=fileURLToPath(new URL('../scripts/city_design.py',import.meta.url));
    const result=spawnSync(python,['-B','-X','utf8',script,action,input,roadView,brief||'-',tmp],{windowsHide:true,encoding:'utf8'});
    if(result.error)throw result.error;
    if(result.status!==0)throw Error(result.stderr.trim().split('\n').at(-1)||'Planner failed');
    const stats=JSON.parse(result.stdout);
    if(!build)return finish({revision:src.revision,counts:stats});
    const source=read('source'),roster=read('roster'),game=source.layout.game;
    if(source.source.parentSha256!==doc.inputSha256||source.source.parentRevision!==src.revision||
        game.cityDesign.brief.roadsSha256!==digest(fs.readFileSync(roadView)))throw Error('Inputs changed during planning');
    source.revision=digest(JSON.stringify(source));
    const {revision}=source;
    write('source',source);
    write('roster',{revision,...roster});
    write('locations',{revision,story:game.story,legs:game.legs,triggers:game.events,blocks:game.blocks});
    write('planning',{revision,...game.cityDesign,stats});
    sourceIntake({input:file('source'),out:file('intake')});
    const files=Object.fromEntries(['source','intake','roster','planning','locations'].map(name=>
      [name+'.json',digest(fs.readFileSync(file(name)))]));
    write('city-pair',{schema:'city-pair/1',mapId:source.mapId,revision,files});
    return finish({revision,stats,warnings:game.cityDesign.warnings});
  }finally{
    if(fs.existsSync(tmp))fs.rmSync(tmp,{recursive:true,force:true});
  }
  function finish(summary){
    if(fs.existsSync(dest))throw Error('Output already exists');
    fs.renameSync(tmp,dest);
    return {out,...summary};
  }
}
