import fs from 'node:fs';
import path from 'node:path';
import {digest} from './road-view.js';
import {makeGraph,distanceMap,policies,roles} from './game-graph.js';
import {sourceIntake} from './production-cards.js';
const need=(ok,msg)=>{if(!ok)throw Error(msg)};
const parse=b=>JSON.parse(b.toString('utf8').replace(/^\uFEFF/,''));
const write=(dir,file,data)=>fs.writeFileSync(path.join(dir,file),JSON.stringify(data),{flag:'wx'});
const center=n=>[n.x*5+2.5,n.y*5+2.5];
const adjacent=[[1,0],[-1,0],[0,-1],[0,1]];
const sq=(x,y)=>x*x+y*y;
function roleOf(p,pin){
  const t=p.rawTags??{},name=p.name===p.id?'':p.name;
  if(pin)return 0;
  if(['wall','roof','garage','garages','shed','construction','no'].includes(t.building)||p.role==='site'||!p.rect)return -1;
  if(name&&(t.heritage||t.historic&&t.historic!=='no'||['castle','palace','gatehouse','temple','train_station'].includes(t.building)||['museum','attraction','gallery'].includes(t.tourism)))return 0;
  if(t.shop&&t.shop!=='no'||['retail','commercial','supermarket','kiosk'].includes(t.building)||['cafe','restaurant','fast_food','marketplace','bar'].includes(t.amenity))return 1;
  if(['apartments','residential','dormitory','terrace','house','detached','bungalow'].includes(t.building))return 2;
  if(['hospital','university','school','transportation','office','civic','public','train_station','hotel'].includes(t.building)||['library','theatre','hospital','clinic','school','university','community_centre'].includes(t.amenity))return 3;
  return -1;
}
function slots(n,busy,large){
  for(const size of large?[3,2,1]:[2,1])for(const [a,b] of adjacent){
    const x=n.x+(a>0?1:a<0?-size:-Math.floor(size/2)),y=n.y+(b>0?1:b<0?-size:-Math.floor(size/2));
    if(x<0||y<0||x+size>54||y+size>58)continue;
    const keys=[];
    for(let u=0;u<size;u++)for(let v=0;v<size;v++)keys.push((x+u)+','+(y+v));
    if(keys.every(k=>!busy.has(k)))return {keys,rect:[x*5,y*5,size*5,size*5],front:[a,b]}
  }
}
function choose(src,doc,brief,kind){
  const pol=policies[kind],pins=brief.anchors??[],byId=new Map(src.parcels.map(p=>[p.id,p]));
  need(Array.isArray(pins)&&pins.length<=pol.quota[0]&&pins.every(id=>byId.has(id))&&new Set(pins).size===pins.length,'Unknown or excessive anchor IDs');
  const pts=src.source.network.flatMap(r=>r.xy);
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const [x,y] of pts){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
  need(x1>x0&&y1>y0,'Need two-dimensional source extent');
  const bounds=[x0,y0,x1-x0,y1-y0],reference=new Map(doc.lines.map(l=>[l.id,l]));
  need(brief.axisCount==null||Number.isInteger(brief.axisCount)&&brief.axisCount>=0&&brief.axisCount<=pins.length,'Invalid ordered anchors');
  const {list,X,Y,cycles}=makeGraph(kind,doc.lines,src.source.network,bounds);
  const busy=new Set(list.map(n=>n.id)),pool=[],excluded=[],seen=new Set();
  for(const p of src.parcels){
    const pin=pins.indexOf(p.id),role=roleOf(p,pin>=0);
    if(role<0){excluded.push([p.id,'类型证据不足或不独立设点']);continue}
    const [x,y,w,h]=p.rect;
    pool.push({p,pin,role,x:((x+w/2-x0)/bounds[2])*53,y:((y+h/2-y0)/bounds[3])*57,
      quality:(p.name!==p.id?2:0)+(p.heightSource==='osm.height'?1:0)+Math.min(1,Math.log1p(w*h)/10)});
  }
  const counts=[0,0,0,0],parcels=[],chosen=new Set(),districts={};
  for(const n of list)districts[n.district]??=[0,0,0,0];
  function place(role,anchor){
    const nearby=parcels.length?distanceMap(list,parcels.map(p=>p.station)):null;
    const candidates=anchor?[anchor]:pool.filter(c=>c.role===role&&!chosen.has(c.p.id)&&!(c.p.name!==c.p.id&&seen.has(c.p.name)));
    if(!candidates.length)return false;
    let best;
    for(const n of list){
      if(n.building)continue;
      const slot=slots(n,busy,role===0);
      if(!slot)continue;
      const central=n.access+n.choice,spacing=nearby?.get(n.id)??10;
      const negative=spacing<pol.spacing?(pol.spacing-spacing)*3:0;
      const distQuota=districts[n.district][role],tradeNode=Math.abs(n.y-Y)<=1||n.next.length>=3;
      let priority=Math.min(8,spacing)*.75-negative;
      if(kind==='choice')priority+=role===1?central*25:role===2?-central*4:central*2;
      if(kind==='district')priority-=distQuota*8;
      if(kind==='trade'){
        const nearShops=list.filter(t=>t.role==='商店'&&sq(t.x-n.x,t.y-n.y)<=36).length;
        priority+=role===1?(tradeNode?7:0)+central*4:Math.min(2,nearShops)*7;
      }
      if(kind==='axis')priority+=role===0?12/(1+Math.abs(n.x-X)):role===1?7/(1+Math.abs(n.y-Y)):0;
      if(kind==='quest')priority+=(role===0?1-central:role===1?central:0)*4+(n.next.length>2?4:0);
      if(anchor)priority=0;
      for(const c of candidates){
        const dist=Math.sqrt(sq(c.x-n.x,c.y-n.y));
        const targetY=6+(anchor?.pin??0)*44/Math.max(1,(brief.axisCount??pins.length)-1);
        const axis=kind==='axis'&&anchor&&c.pin<(brief.axisCount??pins.length);
        const score=priority+c.quality*1.4-(axis?Math.abs(n.y-targetY)*6+Math.abs(n.x-X)*30:dist*(anchor?3:.55));
        if(!best||score>best.score)best={n,c,slot,score,dist}
      }
    }
    if(!best)return false;
    const {n,c,slot,score,dist}=best,{p}=c;
    slot.keys.forEach(k=>busy.add(k));counts[role]++;districts[n.district][role]++;
    chosen.add(p.id);seen.add(p.name);n.building=p.id;n.role=roles[role];
    const [x,y,w,h]=slot.rect;
    const typical=[6,3,5,4][role];
    const top=+(p.heightSource==='osm.height'||p.heightSource==='inferred.levels'?Math.max(typical*.7,Math.min(typical*1.65,p.height/3)):typical).toFixed(2);
    function body(part,offset,vertical,height,base=0){
      const [u,v,l,d]=offset;
      const box=vertical?[x+u*w,y+v*h,w*l,h*d]:[x+v*w,y+u*h,w*d,h*l];
      return {id:p.id+'/'+part,group:p.id,name,role:'building',rect:box,height,base}
    }
    const name=p.name===p.id?roles[role]+'原型 '+p.id:p.name;
    const orient=slot.front[1]!==0;
    const bodies=role===0?[body('hall',[.065,.19,.87,.62],orient,top*.55),body('crown',[.18,.24,.64,.52],orient,top*.45,top*.55)]:
      role===2?[body('west',[.07,.1,.37,.8],orient,top),body('east',[.56,.1,.37,.8],orient,top*.8)]:
      [body('main',[.08,.10,.84,role===1?.64:.80],orient,top)];
    const type=['地标建筑','商店建筑','居民区',null][role];
    const classification=type?{category:type,basis:{category:'设计候选 · '+(anchor?'城市锚点':p.sourceRef)}}:{};
    const tags=p.rawTags??{};
    const evidence=['building','historic','tourism','amenity','shop','heritage'].filter(k=>tags[k]).map(k=>k+'='+tags[k]);
    const choice={sourceId:p.id,sourceRectM:p.rect,observedUse:p.use,observedHeightM:p.heightSource==='osm.height'?p.height:null,
      estimatedHeightM:p.heightSource==='inferred.levels'?p.height:null,sourceHeightM:p.height,evidence,
      plotRectU:slot.rect,gameHeightU:top,
      heightSource:p.heightSource,station:n.id,reason:anchor?'保留指定城市锚点':pol.goal,role:n.role,
      score:+score.toFixed(3),offsetTiles:+dist.toFixed(2),centrality:n.choice,access:n.access,front:slot.front};
    parcels.push({id:p.id,name,sourceRef:p.sourceRef,rawTags:p.rawTags,osmVersion:p.osmVersion,classification,
      designTags:p.designTags??[],rect:slot.rect,station:n.id,entranceNodes:[n.id],entrance:center(n),
      use:n.role,height:top,heightSource:'design.placeholder',gameDecision:choice,
      members:bodies});
    return true;
  }
  for(const id of pins)need(place(0,pool.find(c=>c.p.id===id)),'Anchor cannot be placed');
  for(let i=0;i<Math.max(...pol.quota);i++)for(const role of [1,3,2,0])if(counts[role]<pol.quota[role])place(role);
  need(parcels.length>0,'No eligible buildings. Supply reviewed anchors.');
  for(const c of pool)if(!chosen.has(c.p.id))excluded.push([c.p.id,seen.has(c.p.name)?'同名合并候选':'超出角色预算或评分靠后']);
  const stations=new Map(list.map(n=>[n.id,n]));
  const start=list.filter(n=>n.building).sort((a,b)=>b.y-a.y||Math.abs(a.x-X)-Math.abs(b.x-X))[0];
  const events=[];
  for(const n of list){
    if(n.role)n.event=({名片:'集章',商店:'开店',居住:'交付',服务:'补货'})[n.role];
    else if(n.next.length>=3)n.event='选路';
    if(n.event)events.push(n.id)
  }
  while(true){
    const d=distanceMap(list,events);
    const gap=list.find(n=>d.get(n.id)>(kind==='quest'?2:3));
    if(!gap)break;
    gap.event=kind==='quest'?'寻宝':'休整';events.push(gap.id);
  }
  const shops=list.filter(n=>n.role==='商店').map(n=>n.id),toShops=distanceMap(list,shops);
  const distHome=list.filter(n=>n.role==='居住').map(n=>toShops.get(n.id));
  const avg=a=>a.length&&a.every(Number.isFinite)?+(a.reduce((x,y)=>x+y,0)/a.length).toFixed(2):null;
  const stats={counts,cycles,tiles:list.length,junctions:list.filter(n=>n.next.length>=3).length,
    events:events.length,homeToShop:avg(distHome),districts,shopChoice:avg(shops.map(id=>stations.get(id).choice)),
    maxEventDistance:Math.max(...distanceMap(list,events).values()),exclusions:excluded.length};
  const title=src.title+' · '+pol.title;
  // Give a straight run one reference style. Junctions retain their own nearest match.
  const visited=new Set();
  for(const n of list){
    if(visited.has(n)||n.next.length!==2)continue;
    const [u,v]=n.next.map(id=>stations.get(id)),vertical=u.x===v.x;
    if(!vertical&&u.y!==v.y)continue;
    const seg=[n];visited.add(n);
    for(const p of seg)for(const id of p.next){
      const q=stations.get(id);
      if(visited.has(q)||q.next.length!==2)continue;
      if(q.next.every(s=>vertical?stations.get(s).x===n.x:stations.get(s).y===n.y)){
        seg.push(q);visited.add(q)
      }
    }
    const ranked=seg.slice().sort((a,b)=>reference.get(a.sourceRoad).rank-reference.get(b.sourceRoad).rank);
    const representative=ranked[Math.floor(ranked.length/2)];
    for(const q of seg)q.styleSource=representative.sourceRoad;
  }
  const roads=list.map(n=>{
    const l=reference.get(n.styleSource??n.sourceRoad);
    return {id:'tile/'+n.id,rect:[n.x*5,n.y*5,5,5],color:l.color,road:{...l,id:'tile/'+n.id,sourceRoad:l.id,nearestRoad:n.sourceRoad,
      sourceWidthM:l.widthM,sourceWidthBasis:l.widthBasis,widthM:15,widthBasis:'游戏 5×5 格',referenceDistanceM:n.referenceDistanceM}}
  });
  const network=list.flatMap(n=>n.next.filter(id=>n.id<id).map(id=>({id:n.id+'_'+id,nodes:[n.id,id],xy:[center(n),center(stations.get(id))],tags:{highway:'pedestrian'}})));
  const game={policy:kind,title:pol.title,goal:pol.goal,quota:pol.quota,grid:[270,290],metersPerCell:3,stepCells:5,
    start:start.id,stats,stations:list,axisX:X,centralY:Y,bounds,anchors:pins,axisCount:brief.axisCount??pins.length};
  const project={schema:src.schema,stage:'candidate',profileVersion:'game-grid/1',mapId:src.mapId+'-'+kind,title,mapMeta:{...src.mapMeta,game:pol.title},
    units:{horizontal:'U',vertical:'U'},parcels,sites:[],roads,source:{format:'game-grid',network,points:{},issues:[],
    roadSettings:{...doc.settings,mode:'game',metersPerCell:3,origin:[0,0],visible:doc.settings.visible!==false,network:'game',sourceSettings:doc.settings},
    attribution:src.source.attribution,sha256:src.source.sha256,parentRevision:src.revision,parentSha256:doc.inputSha256},
    layout:{method:'game-grid/1',game,placements:parcels.map(p=>({id:p.id,rect:p.rect})),unplaced:[]}};
  project.revision=digest(JSON.stringify(project));
  return {project,excluded};
}
export function gameMap({input,roadView,brief,policy='all',out}){
  need(input&&roadView&&out&&!fs.existsSync(out),'Supply input, roadView and a fresh directory');
  const {src,doc}=readGameRoads(input,roadView);
  const cfg=brief?parse(fs.readFileSync(brief)):{};
  need(!brief||cfg.revision===src.revision,'Stale city brief');
  const kinds=policy==='all'?Object.keys(policies):[policy];
  need(kinds.every(k=>Object.hasOwn(policies,k)),'Unknown game policy');
  const parent=path.dirname(path.resolve(out));
  fs.mkdirSync(parent,{recursive:true});
  const tmp=fs.mkdtempSync(path.join(parent,'.design-')),summary=[];
  try{
    for(const k of kinds){
      const {project,excluded}=choose(src,doc,cfg,k),dir=path.join(tmp,k);
      fs.mkdirSync(dir);
      write(dir,'source.json',project);
      write(dir,'roster.json',{revision:project.revision,selected:project.parcels.map(p=>({name:p.name,...p.gameDecision})),excluded});
      sourceIntake({input:path.join(dir,'source.json'),out:path.join(dir,'intake.json')});
      summary.push({policy:k,revision:project.revision,stats:project.layout.game.stats})
    }
    write(tmp,'designs.json',summary);
    fs.renameSync(tmp,out);
  }finally{if(fs.existsSync(tmp))fs.rmSync(tmp,{recursive:true,force:true})}
  return {out,summary};
}

export function readGameRoads(input,roadView){
  const bytes=fs.readFileSync(input),src=parse(bytes),doc=parse(fs.readFileSync(roadView));
  need(src.source.format==='osm'&&doc.schema==='map-data-import.roads/1'&&doc.inputSha256===digest(bytes)&&doc.revision===src.revision,'Need matching OSM and road view');
  const raw=new Map(src.source.network.map(w=>[w.id,w])),seen=new Set();
  need(['metric','main5','half'].includes(doc.settings?.mode)&&Array.isArray(doc.lines),'Invalid road settings');
  for(const line of doc.lines){
    const ref=raw.get(line.id),r=ref?.road,review=line.review;
    need(ref&&!seen.has(line.id)&&Number.isInteger(line.rank)&&line.rank>=0&&line.rank<=5&&
      Number.isFinite(line.widthM)&&line.widthM>=.1&&line.widthM<=150&&/^#[0-9a-f]{6}$/i.test(line.color),'Invalid game road');
    if(review)need([review.actor,review.reason,review.evidence].every(v=>typeof v==='string'&&v.trim())&&review.id===line.id,'Invalid road review');
    if(r)need(r.included&&line.widthM===(review?.widthM??r.widthM)&&line.rank===(review?.rank??r.rank)
      &&(r.level==null||line.level===r.level)&&(r.layer==null||line.layer===r.layer),'Road profile changed');
    seen.add(line.id);
  }
  return {src,doc};
}
