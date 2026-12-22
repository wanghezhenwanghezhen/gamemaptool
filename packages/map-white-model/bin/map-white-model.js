#!/usr/bin/env node
import {cityCompare} from '../src/city-compare.js';
import {compare} from '../src/compare.js';
import {parse} from '../src/args.js';
import {grayMaster} from '../src/gray-master.js';
import {readFileSync} from 'node:fs';
import {example} from '../src/example.js';
import {sourceAnalysis} from '../src/source-analysis.js';
const args=process.argv.slice(2);
try{
  if(!args.length||args.includes('--help'))console.log('map-white-model city-compare --baseline OLD_SOURCE --input NEW_SOURCE --out DIR [--before-view OLD_DIR --after-view NEW_DIR] | map-white-model compare --input DESIGNS --out REVIEW | map-white-model geometry-profiles | map-white-model gray --source WHITE.glb|SOURCE.blend --sheet production.json [--entity ID] [--geometry-style RECIPE.json] --out NEW_DIR | map-white-model example --out DIR | --input SOURCE.json [--road-view roads.json] --out NEW_DIR [--intake INTAKE.json | --claims VERIFIED.json] [--production CONFIG] [--previous REPORT] [--decisions FILE] [--expected-revision REV]');
  else if(args[0]==='city-compare')console.log(JSON.stringify(cityCompare(parse(args.slice(1)))));
  else if(args[0]==='compare')console.log(JSON.stringify(compare(parse(args.slice(1)))));
  else if(args[0]==='geometry-profiles'){
    if(args.length!==1)throw Error('geometry-profiles takes no arguments');
    const catalog=JSON.parse(readFileSync(new URL('../scripts/geometry-presets.json',import.meta.url),'utf8'));
    console.log(JSON.stringify({status:'technical-candidates',approval:'art-review-pending',...catalog},null,2));
  }
  else console.log(JSON.stringify(args[0]==='gray'?grayMaster(parse(args.slice(1))):args[0]==='example'?example(parse(args.slice(1)).out):sourceAnalysis(parse(args)),null,2));
}catch(error){console.error(error.message);process.exitCode=1;}
