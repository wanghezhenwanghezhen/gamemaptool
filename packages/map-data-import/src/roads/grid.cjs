'use strict';
const Grid=(()=>{
const defaults={scale:10,minArea:.25,network:'full',snap:false,floor:3,fallback:6,mode:'all'};
function check(v,msg='地图字段或坐标不正确'){if(!v)throw Error(msg)}
const inRange=(x,min,max)=>Number.isFinite(x)&&x>=min&&x<=max;
const rect=(x,y,w,h)=>[[[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]]];
const round=x=>Math.round(x*1e6)/1e6;
function validate(s){
 check(inRange(s.width,.001,180000)&&inRange(s.depth,.001,180000)&&Array.isArray(s.volumes)&&Array.isArray(s.roads)&&typeof s.title==='string');
 const point=p=>Array.isArray(p)&&inRange(p[0],0,s.width+.001)&&inRange(p[1],0,s.depth+.001);
 for(const b of s.volumes){
  check(typeof b.id==='string'&&typeof b.name==='string'&&b.polygons?.length);
  for(const k of ['height','levels','base','minLevel','placeholder'])check(b[k]==null||inRange(b[k],0,10000));
  for(const poly of b.polygons){check(poly.length);for(const ring of poly)check(ring.length>=3&&ring.every(point))}
 }
 for(const r of s.roads){
  if(r.review)check((r.review.rank==null||Number.isInteger(r.review.rank)&&inRange(r.review.rank,0,5))&&(r.review.widthM==null||inRange(r.review.widthM,.1,150)),'无效的道路校订');
  check(Array.isArray(r.line)&&r.line.length&&r.line.every(point));
  check((r.name==null||typeof r.name==='string')&&(r.type==null||typeof r.type==='string'),'道路名称和类别须为文本');
  if(r.box)check(!!s.original&&r.box.length===4&&r.box.every(v=>inRange(v,0,180001)));
 }
 return s
}
function fromJSON(j){
 const m=j?.map;
 check(m?.format==='map-studio-v7'&&Array.isArray(j.places)&&Array.isArray(m.blocks),'请选择 map-studio-v7 地图 JSON 或 OSM PBF');
 check(inRange(m.width,.001,360000)&&inRange(m.height,.001,360000));
 const places=new Map(j.places.map(p=>[p.id,p])),roads=[],volumes=[],tiles=new Set(),boxes=[];let variable=false;
 for(const [index,b] of m.blocks.entries()){
  check(inRange(b.x,0,m.width)&&inRange(b.y,0,m.height)&&inRange(b.w,.000001,m.width-b.x+.001)&&inRange(b.h,.000001,m.height-b.y+.001));
  if(b.kind==='road'){
   check([b.x,b.y,b.w,b.h].every(v=>Number.isInteger(v*2)),'道路坐标及尺寸需为半格的整数倍');
   if(!m.osmGrid){boxes.push({line:[[b.x,b.y]],box:[b.x,b.y,b.w,b.h]});if(b.w!==5||b.h!==5||b.x%5||b.y%5)variable=true}
   if(!m.osmGrid)tiles.add(b.x+','+b.y)
  }else if(b.kind==='place'){
   if(m.osmGrid)continue;
   const p=places.get(b.placeId);
   const h=Number(String(p?.description).match(/占位高度为\s*([\d.]+)\s*格/)?.[1]);
   volumes.push({id:String(b.id??index),name:String(b.name||p?.name||''),kind:'place',landmark:p?.tags?.includes('地标建筑')?'地图地标标签':undefined,index,placeholder:h||null,polygons:rect(b.x,b.y,b.w,b.h)})
  }else check(false,'仅支持 place 和 road 区块')
 }
 if(m.osmGrid){
  const {version,settings,source}=m.osmGrid;
  check(version===1&&settings&&source,'扩展版本不支持');
  const restored={...settings};
  if(!m.osmGrid.filterVersion)restored.legacy=true;
  if(!restored.network)restored.network=['main','express','primary'].includes(restored.mode)?'main':'full';
  if(!settings.network&&settings.scale<10)restored.oldGrid=true;
  if(source.original){check(!source.original.map?.osmGrid);return {s:fromJSON(source.original).s,opt:restored}}
  return {s:validate(source),opt:restored}
 }
 if(!variable)for(const t of tiles){
  const [x,y]=t.split(',').map(Number),a=[x+2.5,y+2.5];
  roads.push({line:[a]});
  for(const [u,v] of [[x+5,y],[x,y+5]])if(tiles.has(u+','+v))roads.push({line:[a,[u+2.5,v+2.5]]})
 }
 return {s:validate({original:j,title:String(m.name||'本地地图'),format:'v7 JSON',crs:'本地网格',width:m.width,depth:m.height,volumes,roads:variable?boxes:roads,variable,stats:{}}),opt:{...defaults,network:variable?'full':'main',snap:variable,scale:1,minArea:0,legacy:true}}
}
function length(v){
 if(typeof v!=='string')return null;
 let m=v.trim().match(/^(\d+(?:\.\d+)?)\s*(m|米|metres?|meters?|ft|feet|')?$/i);
 if(m)return Number(m[1])*(/^(ft|feet|')$/i.test(m[2])?.3048:1);
 m=v.match(/^(\d+)'\s*(\d+(?:\.\d+)?)"$/);return m?(+m[1]+m[2]/12)*.3048:null
}
const colors=['#98a9a1','#829995','#608e90','#44869a','#216d78','#c4793e'];
const gradeNames=['步行与骑行','其他车行道路','支路','次干路','主干路','快速路'];
const profileVersion='osm-road-profile/1.4.2';
function reason(t) {
 if(!t.highway)return 'missing-highway';
 if(['proposed','construction','abandoned'].includes(t.highway))return 'inactive-highway';
 if(t.area==='yes')return 'highway-area';
 return null
}
function road(id,t,line){
 const present=v=>v!=null&&!['no','0','false',''].includes(v);
 const bridge=present(t.bridge),tunnel=present(t.tunnel),layer=Number(t.layer);
 const level=bridge&&tunnel?'unknown':bridge?'bridge':tunnel?'tunnel':Number.isFinite(layer)&&layer!==0?'layer':'surface';
 return {id,level,layer:Number.isFinite(layer)?layer:bridge?1:tunnel?-1:0,type:t.highway,name:t['name:zh']||t.name||'',tagWidth:length(t['width:carriageway'])||length(t.width)||undefined,
   lanes:Number(t.lanes)||undefined,expressway:t.expressway==='yes'||undefined,line}
}
const modes={all:'完整路网',car:'全部车行道路',tertiary:'支路及以上',main:'次干路及以上',primary:'主干路及以上',express:'仅快速路'};
const order=Object.keys(modes);
// OSM hierarchy is a proxy for urban road function. Follow expressway ramps by shared endpoints.
const expressName=r=>/快速路|高速公路|^[东西南北]二环(路)?$/.test(r.name||'');
const rankCache=new WeakMap();
function ranksFor(roads){
 if(rankCache.has(roads))return rankCache.get(roads);
 if(roads.length&&roads.every(r=>r.profile)){
  bindProfiles(roads,roads.map(r=>r.profile));
  return rankCache.get(roads)
 }
 const junctions=new Set(),ramps=[];
 const key=p=>p.join(',');
 const rank=roads.map(r=>{
  const type=String(r.type||'').replace(/_link$/,'');
  if(type==='motorway'||r.expressway===true||type==='trunk'&&(expressName(r))){
   for(const p of r.line)junctions.add(key(p));
   return 5
  }
  if(type==='trunk'||type==='primary')return 4;
  if(type==='secondary')return 3;
  if(type==='tertiary')return 2;
  if(['steps','pedestrian','path','footway','cycleway','corridor','bridleway'].includes(type))return 0;
  return 1
 });
 roads.forEach((r,i)=>{if(r.type==='trunk_link')ramps.push([i,key(r.line[0]),key(r.line.at(-1))])});
 const links=new Map();
 for(const item of ramps)for(const k of item.slice(1)){if(!links.has(k))links.set(k,[]);links.get(k).push(item)}
 for(const k of junctions)for(const [i,a,b] of links.get(k)||[]){rank[i]=5;junctions.add(a);junctions.add(b)}
 rankCache.set(roads,rank);return rank
}
// A current snapshot already contains the ramp propagation result. Preserve it across view offsets.
function bindProfiles(roads,profiles){
 check(roads.length===profiles.length,'道路分级与源线数量不符');
 const ranks=profiles.map((p,i)=>{
  check(p?.included===true&&Number.isInteger(p.rank)&&inRange(p.rank,0,5)&&gradeNames[p.rank]===p.grade,'道路等级记录不完整');
  const r=roads[i],tagged=inRange(r.tagWidth,.1,150);
  check(inRange(p.widthM,.1,150)&&p.widthBasis&&p.gradeBasis&&
    (tagged?p.widthBasis==='宽度标注'&&p.widthM===r.tagWidth:p.widthBasis!=='宽度标注')&&
    (p.level==null||p.level===r.level)&&(p.layer==null||p.layer===r.layer),'道路属性已变更，请重新导入');
  r.profile=p;
  return p.rank
 });
 rankCache.set(roads,ranks)
}
// Traverse every grid boundary crossed by a segment. Ties choose the X neighbour first.
function raster(roads,opt,n,m,tileRanks){
 const size=opt.scale*5,tiles=new Set();
 let steps=0;
 let rank;
 const add=(x,y)=>{const k=Math.min(n-1,x)+n*Math.min(m-1,y);tiles.add(k);
  if(tileRanks)tileRanks[k]=Math.max(tileRanks[k],rank);
  check(tiles.size<=650000&&++steps<8000000,'道路块过多，请增大米/格或缩小导入范围')};
 for(const r of roads){
  rank=r.rank;
  let [a,b]=r.line[0].map(v=>v/size),x=Math.floor(a),y=Math.floor(b);
  add(x,y);
  for(let i=1;i<r.line.length;i++){
   const u=r.line[i][0]/size,v=r.line[i][1]/size,X=Math.floor(u),Y=Math.floor(v);
   const dx=u-a,dy=v-b,sx=Math.sign(dx),sy=Math.sign(dy);
   let tx=dx?((sx>0?x+1:x)-a)/dx:Infinity,ty=dy?((sy>0?y+1:y)-b)/dy:Infinity;
   while(x!==X||y!==Y){
    if(y===Y||(x!==X&&tx<=ty)){x+=sx;tx+=1/Math.abs(dx)}
    else {y+=sy;ty+=1/Math.abs(dy)}
    add(x,y)
   }
   a=u;b=v
  }
 }
 return tiles
}
function clippedArea(r,x,y,d){
 for(const [axis,limit,dir] of [[0,x,1],[1,y,1],[0,x+d,-1],[1,y+d,-1]]){
  if(!r.length)return 0;
  let a=r.at(-1),out=[];
  for(const b of r){
   const i=dir*(a[axis]-limit)>=0,j=dir*(b[axis]-limit)>=0;
   if(i!==j){const t=(limit-a[axis])/(b[axis]-a[axis]);out.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])])}
   if(j)out.push(b);
   a=b
  }
  r=out
 }
 let sum=0;
 for(let i=0,j=r.length-1;i<r.length;j=i++)sum+=(r[i][0]-x)*(r[j][1]-y)-(r[j][0]-x)*(r[i][1]-y);
 return Math.abs(sum)*.5
}
function intersectsTile(b,tiles,n,d){
 for(let y=Math.floor(b.y/d);y<Math.ceil((b.y+b.h)/d);y++)
 for(let x=Math.floor(b.x/d);x<Math.ceil((b.x+b.w)/d);x++){
  if(!tiles.has(x+y*n))continue;
  for(const poly of b.polygons){
   let a=clippedArea(poly[0],x*d,y*d,d);
   if(a>0)for(let i=1;i<poly.length;i++)a-=clippedArea(poly[i],x*d,y*d,d);
   if(a>1e-8)return true
  }
 }
 return false
}
// Projected net area in square metres. Ignore ring winding, subtract courtyards.
function footprintArea(polygons){
 let total=0;
 for(const poly of polygons){
  let area=0;
  for(const [idx,ring] of poly.entries()){
   const [u,v]=ring[0];let twice=0;
   for(let i=1;i+1<ring.length;i++){
    const a=ring[i],b=ring[i+1];
    twice+=(a[0]-u)*(b[1]-v)-(b[0]-u)*(a[1]-v)
   }
   area+=(idx?-1:1)*Math.abs(twice)/2
  }
  total+=Math.max(0,area)
 }
 return total
}
// Widths are estimates when a measured width is not tagged.
function gradeBasis(r,rank){
 if(r.review?.rank!=null)return 'review';
 if(rank!==5||String(r.type||'').replace(/_link$/,'')==='motorway')return 'highway';
 if(r.expressway)return 'expressway=yes';
 if(r.type==='trunk_link'&&!expressName(r))return 'connected-trunk-link';
 return 'trunk-name'
}
function describe(roads){
 const ranks=ranksFor(roads);
 return roads.map((r,i)=>{
  const rank=ranks[i],p=roadProfile(r,rank,1);
  return {rank,grade:gradeNames[rank],gradeBasis:gradeBasis(r,rank),widthM:p.metres,widthBasis:p.basis,level:r.level,layer:r.layer,color:colors[rank]}
 })
}
function roadProfile(r,rank,scale){
 if(r.profile){
  const p=r.profile,metres=r.review?.widthM??p.widthM;
  return {...r,metres,basis:r.review?.widthM!=null?'人工核定':p.widthBasis,rank,grade:gradeNames[rank],
    gradeBasis:r.review?.rank!=null?'review':p.gradeBasis,cells:metres/scale,rounded:Math.max(.5,Math.round(2*metres/scale)/2)}
 }
 const type=String(r.type||''),lanes=Number(r.lanes);
 let basis='等级估宽',metres=type.endsWith('_link')?5:([2,5,8,12,16,15][rank]);
 if(type==='service')metres=4;
 if(type==='pedestrian')metres=4;
 if(type==='cycleway')metres=2.5;
 if(type==='steps'||type==='path')metres=1.5;
 if(inRange(lanes,1,20)){metres=lanes*3.25;basis='车道推算'}
 if(inRange(r.tagWidth,.1,150)){metres=r.tagWidth;basis='宽度标注'}
 if(r.review?.widthM!=null){metres=r.review.widthM;basis='人工核定'}
 return {...r,metres,basis,rank,grade:gradeNames[rank],gradeBasis:gradeBasis(r,rank),cells:metres/scale,rounded:Math.max(.5,Math.round(2*metres/scale)/2)}
}
function dist2(p,a,b){
 const x=b[0]-a[0],y=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y||1)));
 return (p[0]-a[0]-t*x)**2+(p[1]-a[1]-t*y)**2
}
function within(p,ring){
 let v=false;
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const a=ring[i],b=ring[j];
  if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])v=!v
 }
 return v
}
const cross=(a,b,p)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
function touches(poly,a,b,r2){
 if(within(a,poly[0])&&!poly.slice(1).some(h=>within(a,h)))return true;
 for(const ring of poly){
  let u=ring.at(-1);
  for(const v of ring){
   if(dist2(v,a,b)<r2||dist2(a,u,v)<r2||dist2(b,u,v)<r2||
     (cross(a,b,u)*cross(a,b,v)<0&&cross(u,v,a)*cross(u,v,b)<0))return true;
   u=v
  }
 }
 return false
}
// Exact round-capped centreline corridors for the proportional preview and audit.
function corridors(roads){
 const bins=new Map(),step=64;
 let inserts=0;
 for(const r of roads)for(let i=1;i<r.line.length;i++){
  const a=r.line[i-1],b=r.line[i],d=r.metres/2;
  const seg={a,b,r2:d*d-1e-9,id:r.id,l:Math.min(a[0],b[0])-d,t:Math.min(a[1],b[1])-d,r:Math.max(a[0],b[0])+d,bottom:Math.max(a[1],b[1])+d};
  for(let y=Math.floor(seg.t/step);y<=Math.floor(seg.bottom/step);y++)
  for(let x=Math.floor(seg.l/step);x<=Math.floor(seg.r/step);x++){
   check(++inserts<4000000,'道路跨度过大，请裁剪范围');
   const key=y*10000+x;if(!bins.has(key))bins.set(key,[]);bins.get(key).push(seg)
  }
 }
 return obj=>{
  const right=obj.x+obj.w,bottom=obj.y+obj.h;
  for(let y=Math.floor(obj.y/step);y<=Math.floor(bottom/step);y++)
  for(let x=Math.floor(obj.x/step);x<=Math.floor(right/step);x++){
   for(const seg of bins.get(y*10000+x)||[]){
    if(seg.l>=right||seg.t>=bottom||seg.r<=obj.x||seg.bottom<=obj.y)continue;
    if(obj.polygons.some(p=>touches(p,seg.a,seg.b,seg.r2)))return seg.id||true
   }
  }
  return false
 }
}
function halfGrid(roads,n,m,scale,tileRanks){
 const tiles=new Set(),step=scale*.5;
 let visits=0,rank;
 const add=(x,y)=>{
  if(x>=0&&x<n&&y>=0&&y<m){
   const k=y*n+x;tiles.add(k);
   if(tileRanks)tileRanks[k]=Math.max(tileRanks[k],rank)
  }
  check(tiles.size<4500000,'路面网格过多，请增大米/格')};
 for(const r of roads){
  rank=r.rank;
  if(r.box){
   const [x,y,w,h]=r.box;
   const left=Math.floor(x/step),top=Math.floor(y/step);
   const endX=Math.max(left+1,Math.round((x+w)/step)),endY=Math.max(top+1,Math.round((y+h)/step));
   for(let j=top;j<endY;j++)for(let i=left;i<endX;i++){
    check(++visits<=40000000,'路块过多，请裁剪或调高米/格');
    add(i,j)
   }
   continue
  }
  const radius=r.rounded;
  for(let i=1;i<r.line.length;i++){
   const a=r.line[i-1].map(v=>v/step),b=r.line[i].map(v=>v/step);
   const span=Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]));
   const parts=Math.max(1,Math.ceil(span/16));
   for(let j=0;j<parts;j++){
    const start=a.map((v,k)=>v+(b[k]-v)*j/parts),end=a.map((v,k)=>v+(b[k]-v)*(j+1)/parts);
    const lo=start.map((v,k)=>Math.floor(Math.min(v,end[k])-radius)),hi=start.map((v,k)=>Math.ceil(Math.max(v,end[k])+radius));
    for(let y=lo[1];y<hi[1];y++)for(let x=lo[0];x<hi[0];x++){
     check(++visits<=40000000,'路网过大，请裁剪或调高米/格');
     if(dist2([x+.5-1e-8,y+.5-1e-8],a,b)<=radius*radius)add(x,y)
    }
   }
   if(radius===.5){
    const count=Math.max(1,Math.ceil(span*2));
    for(let j=0;j<=count;j++)add(Math.min(n-1,Math.floor(a[0]+(b[0]-a[0])*j/count)),Math.min(m-1,Math.floor(a[1]+(b[1]-a[1])*j/count)))
   }
  }
 }
 return tiles
}
function rectangles(tiles,n,m){
 const runs=[],last=new Map();
 for(let y=0;y<m;y++)for(let x=0;x<n;){
  if(!tiles.has(y*n+x)){x++;continue}
  const start=x;while(x<n&&tiles.has(y*n+x))x++;
  const k=start+':'+x,prev=last.get(k);
  if(prev&&prev[1]+prev[3]===y/2)prev[3]+=.5;
  else{const row=[start/2,y/2,(x-start)/2,.5];runs.push(row);last.set(k,row)}
 }
 return runs
}
function landmarkOf(v){return v.landmark||''}
function build(s,opt){
 // Old projects contain no size filter.
 opt={minArea:0,network:'full',snap:false,...opt};
 check(['full','main'].includes(opt.network),'未知路网版本');
 check(inRange(opt.minArea,0,100)&&Math.abs(Math.round(opt.minArea*100)-opt.minArea*100)<1e-8,'最小占地需为 0 至 100 平方格');
 const {scale,floor,fallback,mode}=opt;
 check(Number.isInteger(scale*2)&&Number.isInteger(fallback)&&Number.isInteger(floor*10)&&inRange(scale,.5,200)&&inRange(floor,2,6)&&inRange(fallback,1,60)&&order.includes(mode),'比例尺或高度参数不正确');
 check(!s.roadScope||(order.includes(s.roadScope)&&order.indexOf(mode)>=order.indexOf(s.roadScope)),'当前文件已剔除低等级道路，请打开完整路网或原 PBF');
 check(!s.roadScope||order.includes(s.roadScope),'无效道路范围');
 check(s.original||opt.network!=='main'||order.indexOf(mode)>=3,'主路模式至少选择次干路');
 const fixed=opt.network==='main'||opt.oldGrid;
 const exact=!fixed&&!opt.snap&&!s.variable;
 const step=fixed?5:.5,d=scale*step,width=Math.ceil(s.width/(scale*5))*5,height=Math.ceil(s.depth/(scale*5))*5,n=width/step,m=height/step;
 check(n*m<=32000000&&Math.max(n,m)<=8192,'网格过大，请增大米/格或裁剪源数据');
 const ranks=ranksFor(s.roads),limit=order.indexOf(mode),activeRoads=[];
 const counts={height:0,levels:0,placeholder:0,overlap:0,part:0,filtered:0,landmarks:0,unnamed:0,degenerate:0,reviewed:0,tag:0,lanes:0,estimated:0,rounded:0};
 for(let i=0;i<s.roads.length;i++)if((s.roads[i].review?.rank??ranks[i])>=limit){
  const r=roadProfile(s.roads[i],s.roads[i].review?.rank??ranks[i],scale);activeRoads.push(r);
  counts[r.basis==='人工核定'?'reviewed':r.basis==='宽度标注'?'tag':r.basis==='车道推算'?'lanes':'estimated']++;
  if(Math.abs(r.cells-r.rounded)>1e-7)counts.rounded++
 }
 // Keep tile coverage independent of colour. Intersections show the highest visible class.
 const tileRanks=exact||s.original?null:new Uint8Array(n*m);
 const tiles=fixed?raster(activeRoads,opt,n,m,tileRanks):halfGrid(activeRoads,n,m,scale,tileRanks);
 const intersect=exact?corridors(activeRoads):null,buildings=[],invalidIds=[];
 const groups=new Map();
 for(const v of s.volumes)if(v.group&&landmarkOf(v))groups.set(v.group,landmarkOf(v));
 for(const v of s.volumes){
  if(v.outline)continue;
  const base=v.base??(v.minLevel||0)*floor;
  let top=v.height||v.levels*floor,src=v.height?'height':'levels';
  if(!(top>base)){top=base+(v.placeholder||fallback);src='placeholder'}
  let x=Infinity,y=Infinity,X=-Infinity,Y=-Infinity;
  for(const p of v.polygons)for(const r of p)for(const [u,w] of r){x=Math.min(x,u);X=Math.max(X,u);y=Math.min(y,w);Y=Math.max(Y,w)}

  const area=footprintArea(v.polygons);
  if(!area){counts.degenerate++;invalidIds.push(v.id);continue}
  if(area+1e-8<opt.minArea*scale*scale){counts.filtered++;continue}
  const b={...v,x,y,w:X-x,h:Y-y,base,top,src,area};
  b.landmark=landmarkOf(v)||groups.get(v.group)||'';
  if(b.landmark)counts.landmarks++;if(!b.name)counts.unnamed++;
  b.overRoad=exact?intersect(b):intersectsTile(b,tiles,n,d);
  b.overlap=!!b.overRoad;
  counts[src]++;if(b.overlap)counts.overlap++;if(v.kind==='part')counts.part++;
  buildings.push(b)
 }
 return {s,opt:{...opt},activeRoads,tiles,tileRanks,n,m,buildings,counts,width,height,step,exact,fixed,invalidIds}
}
const uuid=()=>crypto.randomUUID();
function exportMap(g,pure=false){
 const {s,opt,buildings,tiles,n,width,height}=g,scale=opt.scale;
 if(s.original&&scale===1&&opt.minArea===0){
  if(pure||!g.workspace&&opt.fallback===defaults.fallback)return s.original;
  return {...s.original,map:{...s.original.map,osmGrid:{version:1,filterVersion:2,workspace:g.workspace,settings:opt,source:{original:s.original}}}}
 }
 const ids=s.original?new Set(buildings.map(b=>s.original.map.blocks[b.index].placeId)):null;
 const places=s.original?s.original.places.filter(p=>ids.has(p.id)).map(p=>({...p})):[],blocks=[],models=[];
 const byId=new Map(places.map(p=>[p.id,p]));
 const map={...s.original?.map,format:'map-studio-v7',version:1,id:uuid(),name:s.original?s.title:s.title+' · '+(g.fixed?'仅主路':'完整路网')+' · '+modes[opt.mode],width,height,blocks,water:[],revision:0};
 check(!s.original?.map.blocks.some(b=>b.white||b.display),'含已有模型数据的 v7 需恢复原比例且关闭过滤后保存，以免丢失模型');
 check(!s.original?.map.water?.length,'含水域的原图需恢复原比例且关闭过滤后保存');
 const block=(kind,name,x,y,w,h,placeId=null)=>({id:uuid(),kind,name,x,y,w,h,placeId,inputRevision:uuid(),white:null,display:null});
 for(const b of buildings){
  const prior=s.original?.map.blocks[b.index],name=b.name||('建筑 '+b.id),pid=prior?.placeId??uuid();
  if(prior){
   const p=byId.get(pid);
   if(p){
    const note='旧版占位高度为 '+round(b.top/scale)+' 格。',old=String(p.description||'');
    p.description=/占位高度为\s*[\d.]+\s*格/.test(old)?old.replace(/占位高度为\s*[\d.]+\s*格/,'占位高度为 '+round(b.top/scale)+' 格'):old+'\n'+note
   }
  }
  if(!prior)places.push({id:pid,name,description:'OSM '+b.id+' · '+b.src+' · 顶高 '+round(b.top)+' m · 旧版占位高度为 '+round(b.top/scale)+' 格。',tags:[b.kind==='part'?'建筑分部':'建筑',...(b.landmark?['地标建筑']:[])]});
  const x=b.x/scale,y=b.y/scale;
  const box=pure?[Math.floor(x),Math.floor(y),Math.ceil((b.x+b.w)/scale)-Math.floor(x),Math.ceil((b.y+b.h)/scale)-Math.floor(y)]:[x,y,b.w/scale,b.h/scale].map(round);
  const record={...prior,...block('place',name,...box,pid)};
  blocks.push(record);
  if(!pure)models.push({blockId:record.id,sourceId:b.id,heightSource:b.src,landmark:b.landmark||undefined,overRoad:b.overlap,areaCells:round(b.area/(scale*scale)),base:round(b.base/scale),top:round(b.top/scale),polygons:b.polygons.map(poly=>poly.map(ring=>ring.map(([a,c])=>[round(a/scale),round(c/scale)])))})
 }
 if(!g.fixed){for(const box of rectangles(tiles,g.n,g.m))blocks.push(block('road','灰色马路路面',...box))}
 else for(const k of tiles)blocks.push(block('road','灰色马路路面',k%n*5,Math.floor(k/n)*5,5,5));
 if(!pure)map.osmGrid={version:1,filterVersion:2,workspace:g.workspace,settings:opt,models,source:s.original?{original:s.original}:s,credit:s.original?'':'© OpenStreetMap contributors • ODbL 1.0 • https://www.openstreetmap.org/copyright'};
 return {map,places}
}
return {build,validate,defaults,fromJSON,exportMap,rect,modes,order,describe,bindProfiles,colors,gradeNames,profileVersion,road,reason,length}
})();
if(typeof module!=='undefined')module.exports=Grid;
