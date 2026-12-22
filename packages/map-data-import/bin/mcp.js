#!/usr/bin/env node
import {gameMap} from '../src/game-map.js';
import {roadView} from '../src/road-view.js';
import {roadPreview} from '../src/road-preview.js';
import readline from 'node:readline';
import {sourceImport} from '../src/source-import.js';
import {sourceIntake,stageResearch} from '../src/production-cards.js';
import {researchIntake} from '../src/gemini-intake.js';
const operations={game_map:gameMap,road_view:roadView,source_import:sourceImport,road_preview:roadPreview,source_intake:sourceIntake,stage_research:stageResearch,research_intake:researchIntake};
const str={type:'string'};
const definitions={
  game_map:[{input:str,out:str,brief:str,roadView:str,policy:{enum:['all','choice','district','trade','axis','quest']}},['input','out','roadView'],'Produce independent game candidates and bound intakes.'],
  road_view:[{input:str,out:str,review:str,roadNetwork:{enum:['full','main']},roadGrade:{enum:['all','car','tertiary','main','primary','express']},metersPerCell:{type:'integer',minimum:10,maximum:200},roadSnap:{type:'boolean'}},['input','out'],'Export a version-bound road display for analysis.'],
  road_preview:[{input:str,out:str,review:str,roadNetwork:{enum:['full','main']},roadGrade:{enum:['all','car','tertiary','main','primary','express']},metersPerCell:{type:'integer',minimum:10,maximum:200},roadSnap:{type:'boolean'}},['input','out'],'Render a local OSM source snapshot as an interactive HTML road inspector. Does not edit the routing graph.'],
  source_import:[{format:{enum:['osm','plan-image']},input:str,out:str,roadPreview:str,roadClearance:{type:'number'},mapId:str,city:str,sourceUrl:str,crs:str,infillProposals:str,infillRetained:str,rules:str,calibration:str,floorHeight:{type:'number'},draftHeight:{type:'number'}},['format','input','out','mapId'],'Import OSM XML/PBF or a calibrated grid plan image. Writes a versioned handoff. OSM accepts an optional new roadPreview HTML path.'],
  source_intake:[{input:str,out:str,claims:str,production:str,evidence:str,review:str},['input','out'],'Bind observed facts, production libraries and stage-specific gaps before modeling.'],
  stage_research:[{input:str,report:str,stage:{enum:['parcel','white','detail','style']},parcel:str,member:str,session:str},['input','report','stage','parcel','session'],'Search for the unresolved landmark fields for this production stage. Reuse the same session to resume.'],
  research_intake:[{input:str,parcel:str,member:str,session:str,question:str,thinking:{enum:['medium','high','xhigh']},claims:str,sourceHost:str,out:str},['input','parcel','member','session'],'Research one version-bound building member. Supply a public question for a live grounded Gemini turn, or a reviewed claims file, sourceHost and output path to verify citations and emit a scoped evidence provider. Credentials come from the local process.'],
};
const list=Object.entries(definitions).map(([name,[properties,required,description]])=>({name,description,inputSchema:{type:'object',properties,required,additionalProperties:false}}));
async function answer(req){
  if(req.jsonrpc!=='2.0')throw Object.assign(Error('Invalid JSON-RPC request'),{code:-32600});
  if(req.method==='initialize'){const requested=req.params?.protocolVersion;return {protocolVersion:['2025-11-25','2025-06-18','2025-03-26','2024-11-05'].includes(requested)?requested:'2025-11-25',capabilities:{tools:{}},serverInfo:{name:'map-data-import',version:'1.3.0'}};}
  if(req.method==='ping')return {};
  if(req.method==='tools/list')return {tools:list};
  if(req.method==='tools/call'){const {name,arguments:args={}}=req.params??{};if(!Object.hasOwn(operations,name))throw Object.assign(Error('Unknown tool'),{code:-32602});
    try{const result=await operations[name](args,{agentOnly:true});
      return {content:[{type:'text',text:JSON.stringify(result)}]};}catch(e){return {isError:true,content:[{type:'text',text:e.message}]};}}
  throw Object.assign(Error('Method not found'),{code:-32601});
}
for await (const line of readline.createInterface({input:process.stdin,crlfDelay:Infinity})){
  if(!line.trim())continue;let req;
  try{req=JSON.parse(line);if(req.id==null)continue;const result=await answer(req);console.log(JSON.stringify({jsonrpc:'2.0',id:req.id,result}));}
  catch(e){console.log(JSON.stringify({jsonrpc:'2.0',id:req?.id??null,error:{code:e.code??-32700,message:e.message}}));}
}
