import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {need} from './model.js';
import {inspectCity,auditTopology} from './city-checks.js';
const sha=b=>createHash('sha256').update(b).digest('hex');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''));
function prepare(s){
  const g=s.layout.game;
  const ids=new Map(g.stations.map(n=>[n.id,n]));
  const roles=['名片','商店','居住','服务'];
  const group=k=>s.parcels.filter(p=>p.use===k);
  const reach=starts=>{
    const q=starts.slice(),d=new Map(q.map(k=>[k,0]));
    for(const k of q)for(const v of ids.get(k).next)if(!d.has(v)){d.set(v,d.get(k)+1);q.push(v)}
    return d;
  };
  const shops=reach(group('商店').map(p=>p.station)),gaps=reach(s.parcels.map(p=>p.station));
  need(gaps.size===ids.size&&reach([g.stations[0].id]).size===ids.size,'Unreachable stations');
  const mean=k=>shops.size&&group(k).length?+(group(k).reduce((sum,p)=>sum+shops.get(p.station),0)/group(k).length).toFixed(2):null;
  const legs=g.story.slice(1).map(({node},i)=>{
    const dist=reach([node]),q=[g.story[i].node];
    while(q.at(-1)!==node){
      const v=ids.get(q.at(-1)).next.find(n=>dist.get(n)===dist.get(q.at(-1))-1);
      need(v,'Broken leg');q.push(v);
    }
    return q;
  });
  const ref=new Map(s.roads.map(r=>[r.id.slice(5),r.road]));
  const pins=s.parcels.filter(p=>['剧情锚点','定址优先','商圈锚点'].includes(p.gameDecision.priority)).length;
  return {title:s.title,revision:s.revision,grid:g.grid,meters:g.metersPerCell,step:g.stepCells,
    nodes:g.stations.map(n=>({id:n.id,kind:n.kind,name:n.roadName,ref:ref.get(n.id).sourceRoad,
      sampled:ref.get(n.id).relation,width:ref.get(n.id).sourceWidthM,shop:shops.get(n.id)??null,gap:gaps.get(n.id)})),
    ground:s.sites.map(p=>[p.rect,p.kind]),plots:s.parcels.map(p=>({id:p.id,name:p.name,rect:p.rect,gate:p.station,
      kind:p.use,model:p.gameDecision.model,why:p.gameDecision.reason,priority:p.gameDecision.priority,shop:shops.get(p.station)??null})),
    story:g.story,events:g.events,legs,decision:g.cityDesign,
    stats:{cuts:auditTopology(g.stations).cuts.length,pins,steps:legs.reduce((s,l)=>s+l.length-1,0),objects:s.parcels.length,roads:ids.size,
      loops:g.stations.reduce((s,v)=>s+v.next.length,0)/2-ids.size+1,
      junctions:g.stations.filter(n=>n.next.length>2).length,homeShop:mean('居住'),landmarkShop:mean('名片'),
      maxGap:Math.max(...gaps.values()),events:g.events.length},
    counts:roles.map(k=>group(k).length)};
}
export function cityCompare({baseline,input,out,beforeView,afterView}){
  need(out&&input&&baseline&&!fs.existsSync(out),'Supply --baseline --input and --out NEW_FOLDER');
  const docs=[baseline,input].map(read),[a,b]=docs;
  for(const s of docs){
    const {revision,...body}=s;
    need(s.source.format==='game-grid'&&sha(JSON.stringify(body))===revision,'Revision mismatch');
    inspectCity(s);
  }
  const story=s=>s.layout.game.story.map(v=>v.id);
  need(a.source.sha256===b.source.sha256,'Different OSM inputs');
  const maps=docs.map(prepare);
  need(maps[0].meters===maps[1].meters&&maps[0].step===maps[1].step&&
    JSON.stringify(maps[0].grid)===JSON.stringify(maps[1].grid),'Different gameplay scales');
  const data={maps,source:a.source.sha256,city:b.mapMeta.city,sameStory:JSON.stringify(story(a))===JSON.stringify(story(b))};
  const dir=path.dirname(path.resolve(out));
  fs.mkdirSync(dir,{recursive:true});
  const tmp=fs.mkdtempSync(path.join(dir,'.review-'));
  try{
    for(const [i,folder] of [beforeView,afterView].entries()){
      if(!folder)continue;
      const meta=read(path.join(folder,'manifest.json'));
      need(meta.revision===maps[i].revision&&meta.inputSha256===sha(fs.readFileSync([baseline,input][i])),'Stale model');
      const raw=fs.readFileSync(path.join(folder,'preview.html'));
      need(sha(raw)===meta.files['preview.html'],'Preview changed');
      maps[i].view='view-'+i+'.html';fs.writeFileSync(path.join(tmp,maps[i].view),raw);
    }
    const template=fs.readFileSync(new URL('./city-compare.html',import.meta.url),'utf8');
    fs.writeFileSync(path.join(tmp,'index.html'),template.replace('/*PAYLOAD*/',()=>JSON.stringify(data).replaceAll('<','\\u003c')));
    fs.writeFileSync(path.join(tmp,'comparison.json'),JSON.stringify(data));
    fs.renameSync(tmp,out);
    return maps.map(m=>m.stats);
  }finally{if(fs.existsSync(tmp))fs.rmSync(tmp,{recursive:true,force:true})}
}
