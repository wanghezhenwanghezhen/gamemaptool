// Adapt source-level identity for the existing entity/slot editor before discovery.
export function prepareSemanticExtras(root){
  const id=v=>typeof v==='string' && v.length>0 && v.length<=256;
  const bindings=new Map();
  function visit(node,parent){
    const own=node.userData||{},level={...parent};
    for(const k of ['assetId','instanceId','partId','surfaceId','entityId','parcelId','memberId','role','materialIntent'])
      if(id(own[k]))level[k]=own[k];
    if(own.protected===true)level.protected=true;
    if(node.isMesh){
      const geo=node.geometry?.userData||{}, slots=Array.isArray(node.material)?node.material:[node.material];
      for(let i=0;i<slots.length;i++){
        const prior=own.materialRoles?.[i], supplied=typeof prior==='object'&&prior?prior:{};
        const data={...level,...geo,...supplied};
        const identity=[level.instanceId??data.instanceId,data.assetId,data.partId,data.surfaceId];
        if(identity.every(id)){
          const key=JSON.stringify(identity);
          // Group repeated assets by their actual placement, even when entity IDs repeat.
          own.semanticEntityGroup=identity[0];
          own.entityName??=level.entityId??identity[0];
          own.materialRoles??={};own.materialRoles[i]={...supplied,key,role:data.role,protected:Boolean(level.protected||geo.protected||supplied.protected)};
          const previous=bindings.get(key);if(previous){previous.protected=true;own.materialRoles[i].protected=true;}
          else bindings.set(key,own.materialRoles[i]);
          own.semanticStable=true;
        }else if(geo.memberId && geo.group && own.entityId===undefined && !level.entityId){
          own.entityId=String(geo.group);
          own.entityName??=String(geo.group);
          own.memberId??=String(geo.memberId);
          // White massing roles do not imply finished wall materials.
        }
      }
    }
    for(const child of node.children)visit(child,level);
  }
  visit(root,{});
}

