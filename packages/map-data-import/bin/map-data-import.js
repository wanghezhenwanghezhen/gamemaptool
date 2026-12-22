#!/usr/bin/env node
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {cityCommand} from '../src/city-plan.js';
import {gameMap} from '../src/game-map.js';
import {roadView} from '../src/road-view.js';
import {roadPreview} from '../src/road-preview.js';
import {parse} from '../src/args.js';
import {example} from '../src/example.js';
import {sourceIntake,stageResearch} from '../src/production-cards.js';
import {researchIntake} from '../src/gemini-intake.js';
const [command,...args]=process.argv.slice(2);
const python=process.env.MAP_IMPORT_PYTHON||(process.platform==='win32'?'python':'python3');
const script=name=>fileURLToPath(new URL('../scripts/'+name,import.meta.url));
try{
  if(!command||command==='--help'){
    console.log('map-data-import example --out DIR | install-gis | osm [--road-preview roads.html] | road-preview --input source.json --out roads.html [--road-network full|main --road-grade all|car|tertiary|main|primary|express --meters-per-cell 10 --road-snap true|false] | road-view --input source.json --out roads.json [--review FILE] | city-survey --input source.json --road-view roads.json --out DIR (use osm --landscape) | city-plan --input source.json --road-view roads.json --brief FILE --out DIR | game-map --input source.json --road-view roads.json --out DIR [--policy all|choice|district|trade|axis|quest] [--brief FILE] | plan-image | shop-catalog | intake | research | evidence');
  }else if(['city-survey','city-plan'].includes(command)){
    console.log(JSON.stringify(cityCommand(command,parse(args),python),null,2));
  }else if(['road-view','game-map'].includes(command)){
    console.log(JSON.stringify(command==='road-view'?roadView(parse(args)):gameMap(parse(args)),null,2));
  }else if(command==='road-preview'){
    console.log(JSON.stringify(roadPreview(parse(args)),null,2));
  }else if(['example','intake','research','evidence'].includes(command)){
    const opt=parse(args);
    if(command==='evidence'&&!(opt.claims&&opt.sourceHost&&opt.out))throw Error('Supply --claims, --source-host and --out to verify cited sources');
    const value=command==='example'?example(opt.out):command==='intake'?sourceIntake(opt):command==='evidence'?await researchIntake(opt):await stageResearch(opt);
    console.log(JSON.stringify(value,null,2));
  }else{
    let argv;
    if(command==='install-gis'&&!args.length)argv=['-m','pip','install','-r',script('requirements.txt')];
    else if(command==='shop-catalog')argv=[script('import_shop_catalog.py'),...args];
    else if(['osm','plan-image'].includes(command))argv=[script('map_data_import.py'),command,...args];
    else throw Error('Unknown command or arguments: '+command);
    const run=spawnSync(python,['-X','utf8',...argv],{stdio:'inherit',windowsHide:true,env:{...process.env,MAP_IMPORT_NODE:process.execPath}});
    if(run.error)throw run.error;
    process.exitCode=run.status??1;
  }
}catch(error){console.error(error.message);process.exitCode=1;}
