// The authoring member key survives node reordering. Template hints describe
// designed masses only, never proof of doors, windows, measured height or finish.
const gate=['plinth','hall','lower-roof','upper-hall','upper-roof'];
const portico=['plinth','hall','crown',...Array(6).fill('column')];
const hints=new Map(Object.entries({
  门楼台基:gate,重檐台基:gate,圆形层台:['plinth','tier','tier','crown'],椭圆穹顶:['dome'],
  院落:['main','wing','wing','entry'],退台商厦:['base','terrace','crown'],
  台阶柱廊:portico,站房双翼:[...portico,'wing','wing'],公共组团:['main','wing','wing'],沿街店面:['shop','frontage']
}));

export function whiteIdentity(mapId, p, m) {
  const parcelId=p.parcelId??p.id;
  const entityId=m.entityId??m.buildingId??m.group??p.id;
  const role=m.kind==='bridge'?'bridge':m.kind==='body'?'massing':m.role??'unclassified';
  const design=p.gameDecision?.model;
  const suffix=String(m.id).slice(String(p.id).length+1);
  const hint=String(m.id)===p.id+'/'+suffix && /^(0|[1-9][0-9]*)$/.test(suffix)
    ? hints.get(design)?.[Number(suffix)] : undefined;
  return {
    assetId:String(m.assetId??entityId),
    instanceId:m.instanceId??[mapId,parcelId,entityId].map(encodeURIComponent).join('/'),
    entityId,parcelId,memberId:m.id,partId:String(m.partId??m.id),
    surfaceId:m.surfaceId??'shell',role,materialIntent:m.materialIntent??'neutral',
    protected:!!(p.protected||m.protected||['road','ground','site','water','unclassified'].includes(role)),
    ...(design&&role==='building'?{design,designPart:hint??'mass'}:{}),
    ...(m.connects?{connects:m.connects}:{})
  };
}

export function cityIdentity(project){
  if(project.layout?.game?.policy!=='city')return null;
  const seen=new Set();
  const parts=project.parcels.flatMap(p=>p.members.map(m=>{
    const row=whiteIdentity(project.mapId,p,m);
    const keys=[row.instanceId,row.assetId,row.partId,row.surfaceId];
    const key=JSON.stringify(keys);
    if(![...keys,m.id,row.entityId,row.parcelId].every(v=>typeof v==='string'&&v.trim())||seen.has(key))
      throw Error('Invalid or duplicate city identity for '+p.id);
    seen.add(key);
    return row;
  }));
  return {schema:'white-identity/2',scope:'massing',mapId:project.mapId,revision:project.revision,parts};
}
