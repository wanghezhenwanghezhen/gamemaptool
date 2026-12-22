'use strict';
// One export path for the offline inspector and the command-line adapter.
const RoadDelivery=(function(grid){
 function pack(g,{color=true,visible=true}={}){
  const {s,opt}=g;
  if(!s.inputSha256||!s.revision||!s.offsetM)throw Error('请先导入地图数据快照，才能绑定到白模。');
  const [dx,dy]=s.offsetM,step=g.step*opt.scale,rects=[],lines=[];
  const style=rank=>color?grid.colors[rank]:'#91a69c';
  for(const r of g.activeRoads){
   const p=r.review;
   lines.push({id:r.id,rank:r.rank,grade:r.grade,gradeBasis:p?.rank!=null?'review':r.gradeBasis,widthM:r.metres,
    widthBasis:p?.widthM!=null?'人工核定':r.basis,color:style(r.rank),review:p,level:r.level||'surface',layer:r.layer??0})
  }
  if(!g.exact){
   // Horizontally coalesce equal colours while preserving the source lattice.
   for(let y=0;y<g.m;y++)for(let x=0;x<g.n;){
    const i=y*g.n+x;
    if(!g.tiles.has(i)){x++;continue}
    const rank=g.tileRanks[i],start=x++;
    if(!g.fixed)while(x<g.n&&g.tiles.has(y*g.n+x)&&g.tileRanks[y*g.n+x]===rank)x++;
    rects.push({rank,color:style(rank),rect:[dx+start*step,dy+y*step,(x-start)*step,step]})
   }
  }
  return {schema:'map-data-import.roads/1',revision:s.revision,inputSha256:s.inputSha256,
   settings:{network:opt.network,grade:opt.mode,metersPerCell:opt.scale,
    mode:g.fixed?'main5':g.exact?'metric':'half',color,visible,origin:[dx,dy]},
   lines,rects,cellCount:g.tiles.size}
 }
 return {pack}
})(typeof module!=='undefined'?require('./grid.cjs'):Grid);
if(typeof module!=='undefined')module.exports=RoadDelivery;
