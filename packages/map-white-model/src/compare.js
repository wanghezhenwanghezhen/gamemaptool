import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {sourceAnalysis} from './source-analysis.js';
import {need} from './model.js';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const file=name=>fs.readFileSync(new URL(name,import.meta.url),'utf8');
export function compare({input,out}){
  need(input&&out&&!fs.existsSync(out),'Supply the game-map directory and a new output directory');
  const index=read(path.join(input,'designs.json')),plans=[];
  need(Array.isArray(index)&&index.length&&index.length<=5,'Expected 1–5 policies');
  const base=path.dirname(path.resolve(out));fs.mkdirSync(base,{recursive:true});
  const tmp=fs.mkdtempSync(path.join(base,'.review-'));
  try{
    for(const {policy,revision} of index){
      need(['choice','district','trade','axis','quest'].includes(policy),'Unknown design');
      const folder=path.join(input,policy),source=path.join(folder,'source.json'),s=read(source),game=s.layout.game;
      const expected=s.revision;delete s.revision;
      need(expected===revision&&createHash('sha256').update(JSON.stringify(s)).digest('hex')===revision&&game.policy===policy,'Stale game design');
      need(!plans.length||plans[0].parent===s.source.parentSha256,'Different parent maps');
      const dest=path.join(tmp,policy);
      sourceAnalysis({input:source,intake:path.join(folder,'intake.json'),out:dest,expectedRevision:revision});
      const roster=read(path.join(folder,'roster.json'));
      need(roster.revision===revision&&roster.selected.length===s.parcels.length&&
        roster.selected.every((entry,i)=>entry.sourceId===s.parcels[i].id),'Stale roster');
      fs.copyFileSync(path.join(folder,'roster.json'),path.join(dest,'roster.json'));
      const links=read(path.join(dest,'streetConnectivity.json'));
      plans.push({...game,revision,parent:s.source.parentSha256,city:s.mapMeta.city,attribution:s.source.attribution,
        gates:links.gates.length,gaps:links.gaps.length,
        parcels:s.parcels.map(p=>({id:p.id,name:p.name,rect:p.rect,...p.gameDecision})),roads:s.roads.map(r=>({rect:r.rect,info:r.road}))})
    }
    const doc=file('review.html').replace('/*CLIENT*/',()=>file('play.js')).replace('REVIEW_DATA',()=>JSON.stringify(plans).replaceAll('<','\\u003c'));
    fs.writeFileSync(path.join(tmp,'index.html'),doc);
    fs.renameSync(tmp,out);
    return {out,plans:plans.map(p=>({policy:p.policy,gates:p.gates,gaps:p.gaps,revision:p.revision}))};
  }finally{if(fs.existsSync(tmp))fs.rmSync(tmp,{recursive:true,force:true})}
}
