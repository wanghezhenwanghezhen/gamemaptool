'use strict';
// Shared by the local browser and the CLI. Geometry is translated only in the view.
const RoadInput=(function(grid){
 function ensure(ok,msg){if(!ok)throw Error(msg)}
 function collect(network){
  const selected=[],indices=[],excluded={},rows=[];
  for(const [i,item] of network.entries()){
   const {id,tags,xy}=item;
   ensure(typeof id==='string'&&tags&&Array.isArray(xy)&&xy.length>=2&&xy.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)),'无效道路几何 '+id);
   const why=grid.reason(tags);
   if(why){excluded[why]=(excluded[why]||0)+1;rows[i]={included:false,reason:why};continue}
   ensure(typeof tags.highway==='string','highway 须为文本');
   selected.push(grid.road(id,tags,xy));indices.push(i)
  }
  return {selected,indices,excluded,rows}
 }
 function classify(network){
  const {selected,indices,excluded,rows}=collect(network);
  const byGrade=Array(6).fill(0),byWidth={};
  const profiles=grid.describe(selected);
  profiles.forEach((p,j)=>{
   rows[indices[j]]={included:true,...p};
   byGrade[p.rank]++;byWidth[p.widthBasis]=(byWidth[p.widthBasis]||0)+1
  });
  const summary={profile:grid.profileVersion,total:rows.length,included:selected.length,excluded,
   byGrade:Object.fromEntries(grid.gradeNames.map((key,i)=>[key,byGrade[i]])),byWidth,
   assignment:'inferred',unit:'m'};
  return {rows,summary}
 }
 function fromSource(input){
  ensure(input?.schema==='map-edit-assist.source/1'&&input.source?.format==='osm'&&input.units?.horizontal==='m'&&input.units?.vertical==='m',
   '道路分级需要公制 OSM 来源。规划图及工单路块不含 highway 标签，不能推定道路等级。');
  const {source,parcels}=input;
  ensure(!source.roadClassification||source.roadClassification.profile===grid.profileVersion,'道路分级版本不匹配，请用配套版本打开');
  ensure(Array.isArray(source.network)&&Array.isArray(parcels),'缺少网络或地块清单');
  const {selected:roads,excluded,indices}=collect(source.network);
  if(source.roadClassification){
   ensure(source.roadClassification.included===roads.length&&source.roadClassification.total===source.network.length,'路网数量不匹配，请重新导入');
   grid.bindProfiles(roads,indices.map(i=>source.network[i].road))
  }
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  const add=p=>{ensure(Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]),'无效坐标');
   left=Math.min(left,p[0]);top=Math.min(top,p[1]);right=Math.max(right,p[0]);bottom=Math.max(bottom,p[1])};
  for(const r of roads)r.line.forEach(add);
  const volumes=[];
  for(const p of parcels){
   const t=p.rawTags||{},geom=p.geometry;
   ensure(geom&&['Polygon','MultiPolygon'].includes(geom.type),'地块缺少面几何 '+p.id);
   const polygons=(geom.type==='Polygon'?[geom.coordinates]:geom.coordinates).map(poly=>poly.map(ring=>{
    let a=ring;
    if(a.length>3&&a[0][0]===a.at(-1)[0]&&a[0][1]===a.at(-1)[1])a=a.slice(0,-1);
    a.forEach(add);return a
   }));
   // Keep source estimates distinct from measured heights and from display-only placeholders.
   const known=p.heightSource==='osm.height';
   const levels=Number(t['building:levels']);
   const v={id:p.id,name:p.name===p.id?'':p.name||'',kind:t['building:part']&&t['building:part']!=='no'?'part':'building',
    polygons,height:known?p.height:null,levels:levels>0&&Number.isFinite(levels)?levels:null,
    base:grid.length(t.min_height),minLevel:grid.length(t['building:min_level']),
    landmark:p.classification?.category==='地标建筑'?'已确认地标':t.landmark&&t.landmark!=='no'?'地标标签':undefined};
   if(!known&&p.height>0&&!v.levels)v.placeholder=p.height;
   volumes.push(v)
  }
  ensure(Number.isFinite(left),'没有可显示的建筑或道路线');
  const mm=v=>Math.round(v*1000)/1000;
  const local=([x,y])=>[mm(x-left),mm(y-top)];
  for(const r of roads)r.line=r.line.map(local);
  for(const b of volumes)b.polygons=b.polygons.map(poly=>poly.map(ring=>ring.map(local)));
  const origin=source.transform?.origin;
  const s=grid.validate({title:String(input.title||input.mapId),format:source.scope==='road-preview-only'?'OSM · 仅道路':'地图数据导入 · OSM',crs:source.transform?.crs||'公制',
   origin:Array.isArray(origin)?[origin[0]+left,origin[1]-top]:null,offsetM:[left,top],revision:input.revision,
   width:Math.max(.001,mm(right-left)),depth:Math.max(.001,mm(bottom-top)),volumes,roads,
   stats:{crossings:source.roadCrossings,relations:source.relationsRead,issues:(source.issues||[]).map(i=>[i.reason,i.id]),excluded}});
  const opt={...grid.defaults};
  const floor=input.options?.floorHeight;
  if(floor>=2&&floor<=6&&Number.isInteger(floor*10))opt.floor=floor;
  const fallback=input.options?.draftHeight;
  if(Number.isInteger(fallback)&&fallback>=1&&fallback<=60)opt.fallback=fallback;
  return {s,opt}
 }
 return {classify,fromSource}
})(typeof module!=='undefined'?require('./grid.cjs'):Grid);
if(typeof module!=='undefined')module.exports=RoadInput;
