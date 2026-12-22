import {createHash} from 'node:crypto';
import {need} from './model.js';
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
const coord=k=>k.split(',').map(Number);
const distance=(a,b)=>Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1]);
const mean=a=>a.length?Number((a.reduce((x,y)=>x+y,0)/a.length).toFixed(2)):null;
const unique=a=>new Set(a).size===a.length;

export function auditTopology(stations){
  const nodes=new Map(stations.map(n=>[n.id,n.next]));
  const cuts=[];
  for(const [id,next] of nodes){
    if(next.length<2)continue;
    const seen=new Set([next[0]]);
    for(const k of seen){
      for(const v of nodes.get(k))if(v!==id)seen.add(v);
      if(next.every(v=>seen.has(v)))break;
    }
    if(next.some(v=>!seen.has(v)))cuts.push(id);
  }
  return {cuts,deadEnds:stations.filter(s=>s.next.length<2).map(s=>s.id)};
}

export function inspectCity(input){
  const {revision,...body}=input;
  const game=input.layout?.game;
  if(game?.policy!=='city'&&!game?.cityDesign)return null;
  need(game.policy==='city','Missing city policy');
  need(sha(body)===revision,'City design revision differs from source');
  const {grid,stepCells,metersPerCell,stations,events,story,legs,cityDesign}=game;
  const {brief}=cityDesign;
  need(brief.inputSha256===input.source.parentSha256&&brief.revision===input.source.parentRevision&&
    stepCells===5&&same(brief.grid,grid)&&brief.metersPerCell===metersPerCell,'Stale or inconsistent city design');
  const nodes=new Map(stations.map(n=>[n.id,n]));
  need(nodes.has(game.start)&&nodes.size<=6400,'Invalid starting point or city size');
  const water=new Set(cityDesign.protectedWater),bridges=new Set(cityDesign.permittedBridgeTiles);
  const tiles=new Map(input.roads.map(r=>[r.id.slice(5),r]));
  const graph=new Set();
  for(const r of input.source.network){
    const [a,b]=r.nodes,positions=[a,b].map(k=>coord(k).map(v=>(v+.5)*stepCells));
    need(same(positions,r.xy)&&nodes.get(a)?.next.includes(b),'Routing geometry differs from graph');
    graph.add([a,b].sort().join('|'));
  }
  need(tiles.size===input.roads.length&&nodes.size===stations.length&&nodes.size===tiles.size,'Road/station counts');
  need(graph.size===input.source.network.length,'Duplicate routing edges');
  const occupied=new Set();
  for(const p of [...input.parcels,...input.sites,...input.roads]){
    const [x,y,w,h]=p.rect;
    need(p.rect.every(i=>Number.isInteger(i)&&i%stepCells===0)&&x>=0&&y>=0&&w>0&&h>0&&x+w<=grid[0]&&y+h<=grid[1],'Invalid plot or tile');
    for(let i=x;i<x+w;i+=stepCells)for(let j=y;j<y+h;j+=stepCells){
      const id=[i/stepCells,j/stepCells].join(',');
      need(!occupied.has(id)&&(!water.has(id)||p.kind==='水面'||(p.road&&bridges.has(id))),'Tile collision or prohibited water crossing');
      occupied.add(id);
    }
  }
  for(const n of stations){
    const r=tiles.get(n.id);
    need(r&&n.id===[n.x,n.y].join(',')&&same(r.rect,[n.x*5,n.y*5,5,5])&&
      r.road.widthM===stepCells*metersPerCell&&r.road.sourceRoad===n.sourceRoad&&
      (!water.has(n.id)||brief.crossings.includes(n.sourceRoad)),'Road tile or bridge binding changed');
    need(unique(n.next)&&n.next.every(k=>nodes.get(k)?.next.includes(n.id)&&distance(coord(k),coord(n.id))===1&&
      graph.has([k,n.id].sort().join('|'))),'Road edges are not reciprocal or traversable');
  }
  function reach(from){
    const q=[...from],d=new Map(q.map(v=>[v,0]));
    for(const v of q)for(const w of nodes.get(v).next)if(!d.has(w)){q.push(w);d.set(w,d.get(v)+1)}
    return d;
  }
  const plots=new Map(input.parcels.map(p=>[p.id,p]));
  const gates=new Set(input.parcels.map(p=>p.station));
  need(gates.size===plots.size&&plots.size===input.parcels.length,'Repeated entrance or parcel');
  for(const p of input.parcels){
    const n=nodes.get(p.station),[x,y,w,h]=p.rect.map(v=>v/5);
    need(n?.building===p.id&&n.role===p.use&&same(p.entranceNodes,[p.station])&&same(p.entrance,[5*n.x+2.5,5*n.y+2.5])&&
      Math.max(x-n.x,n.x-x-w+1,0)+Math.max(y-n.y,n.y-y-h+1,0)===1,'Disconnected frontage '+p.id);
  }
  need(reach([game.start]).size===nodes.size,'Disconnected city road graph');
  need(same(story.map(s=>s.id),brief.story)&&story.every(p=>plots.get(p.id)?.station===p.node)&&
    legs.length===Math.max(0,story.length-1),'Story binding changed');
  for(const [i,l] of legs.entries()){
    need(l[0]===story[i].node&&l.at(-1)===story[i+1].node&&l.every((v,j)=>!j||nodes.get(l[j-1]).next.includes(v))&&
      reach([l[0]]).get(l.at(-1))===l.length-1,'Invalid story route');
  }
  const prev=story.map(p=>p.node);
  need(unique(events.map(e=>e.target)),'Repeated event target');
  for(const e of events){
    const p=plots.get(e.target),d=reach([e.station]);
    need(p?.use===e.role&&['名片','商店'].includes(e.role)&&p.station===e.gate&&!gates.has(e.station)&&
      nodes.get(e.station).next.length===2&&prev.every(n=>d.get(n)>=3)&&[1,2].includes(e.distance)&&
      d.get(e.gate)===e.distance,'Invalid event binding or clearance');
    prev.push(e.station);
  }
  const shop=reach(input.parcels.filter(p=>p.use==='商店').map(p=>p.station)),gap=reach(gates);
  const toShop=role=>shop.size?mean(input.parcels.filter(p=>p.use===role).map(p=>shop.get(p.station))):null;
  const topology=auditTopology(stations);
  const gaps=[...cityDesign.warnings];
  if(topology.cuts.length)gaps.push('单点断开风险 '+topology.cuts.length+' 处');
  return {topology,schema:'map-white-model.city/1',revision,brief,checks:['revision','ground','frontage','roads','water','story','events'],
    stats:{objects:plots.size,roads:nodes.size,loops:graph.size-nodes.size+1,storySteps:legs.map(l=>l.length-1),
      homeShop:toShop('居住'),landmarkShop:toShop('名片'),maxGap:Math.max(...gap.values()),events:events.length},
    gaps,events,story,legs,reach:stations.map(n=>[n.id,gap.get(n.id),shop.get(n.id)??null])};
}
