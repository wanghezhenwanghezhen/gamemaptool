import {need} from './model.js';
// Render only. No OSM grade, width, eligibility or grid derivation lives here.
export function bindRoadDisplay(scene,doc,sha){
  const network=scene.source.network??[],source=new Map(network.map(w=>[w.id,w]));
  if(!doc){
    if(scene.source.format==='game-grid'||scene.source.format==='plan-image'){
      scene.roadSettings=scene.source.roadSettings??{mode:'plan',visible:true};
      scene.roadInfo=(scene.roads??[]).filter(r=>r.road).map(r=>({id:r.id,...r.road}));
      return;
    }
    if(!scene.source.roadClassification)return;
    scene.roadSettings={mode:'metric',grade:'all',network:'full',visible:true};
    scene.roadInfo=network.filter(w=>w.road?.included).map(w=>({id:w.id,...w.road}));
  }else{
    need(doc.schema==='map-data-import.roads/1'&&doc.revision===scene.revision&&doc.inputSha256===sha,'Stale road view or input digest');
    need(['metric','main5','half','plan'].includes(doc.settings?.mode)&&Array.isArray(doc.lines)&&Array.isArray(doc.rects),'Invalid road display');
    need((doc.settings.mode==='plan'&&scene.source.format==='plan-image')||
      (doc.settings.mode!=='plan'&&scene.source.format==='osm'),'Road view/source mismatch');
    scene.roadSettings=doc.settings;
    scene.roadInfo=doc.settings.mode==='plan'?doc.rects:doc.lines;
  }
  const ids=new Set();
  for(const line of scene.roadInfo){
    need(!ids.has(line.id)&&(!line.color||/^#[0-9a-f]{6}$/i.test(line.color)),'Duplicate or invalid road style');
    ids.add(line.id);
    if(scene.roadSettings.mode!=='plan'){
      need(source.has(line.id)&&Number.isInteger(line.rank)&&line.rank>=0&&line.rank<=5&&Number.isFinite(line.widthM)&&line.widthM>=.1&&line.widthM<=150,'Invalid source road');
      const old=source.get(line.id).road;
      const review=line.review;
      if(review)need(review.id===line.id&&[review.actor,review.reason,review.evidence].every(v=>typeof v==='string'&&v.trim()),'Invalid road review');
      if(old)need(old.included&&line.rank===(review?.rank??old.rank)&&line.widthM===(review?.widthM??old.widthM)
        &&(old.layer==null||line.layer===old.layer)&&(old.level==null||line.level===old.level),'Road profile changed');
    }
  }
  if(scene.roadSettings.mode==='metric'){
    need(!doc?.rects?.length,'Unexpected raster in metric view');
    scene.roadPaths=scene.roadInfo.map(l=>({...l,xy:source.get(l.id).xy}))
      .sort((a,b)=>(a.layer??0)-(b.layer??0)||a.rank-b.rank);
  }else{
    const plan=scene.roadSettings.mode==='plan';
    const rects=doc.rects.map((r,i)=>{
      need(Array.isArray(r.rect)&&r.rect.length===4&&r.rect.every(Number.isFinite)&&Math.min(...r.rect.slice(2))>0&&/^#[0-9a-f]{6}$/i.test(r.color),'Invalid road block');
      return {...r,id:plan?r.id:'render/'+i}
    });
    if(plan)need(rects.length===scene.roads.length&&rects.every((r,i)=>r.id===scene.roads[i].id&&r.rect.every((v,k)=>v===scene.roads[i].rect[k])),'Road legend geometry mismatch');
    scene.displayRects=rects;
  }
}
export function roadMeshGroups(scene){
  if(scene.roadSettings?.visible===false)return [];
  const groups=new Map();
  function push(color,ring){
    const c=color??'#91a69c';
    if(!groups.has(c))groups.set(c,[]);
    groups.get(c).push(ring)
  }
  for(const road of scene.roadPaths??[]){
    for(let i=1;i<road.xy.length;i++){
      const [x,y]=road.xy[i-1],[u,v]=road.xy[i],d=Math.hypot(u-x,v-y);
      if(!d)continue;
      const a=(v-y)*road.widthM/(2*d),b=(x-u)*road.widthM/(2*d);
      push(road.color,[[x+a,y+b,0],[u+a,v+b,0],[u-a,v-b,0],[x-a,y-b,0]]);
    }
  }
  for(const road of scene.displayRects??scene.roads??[]){
    const [x,y,w,h]=road.rect;
    push(road.color,[[x,y,0],[x+w,y,0],[x+w,y+h,0],[x,y+h,0]]);
  }
  return [...groups].map(([color,faces],i)=>({id:'surface/'+i,name:'Roads '+color,roadFaces:faces,color}))
}
