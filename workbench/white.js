// Store the reviewed GLB by its content digest. A local draft cannot create a grant.
async function modelStore(key,bytes){
 const db=await new Promise((ok,fail)=>{
  const r=indexedDB.open('gamemaptool-map-1',1);
  r.onupgradeneeded=()=>r.result.createObjectStore('models');
  r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error)
 });
 try{return await new Promise((ok,fail)=>{
  const tx=db.transaction('models',bytes?'readwrite':'readonly'),s=tx.objectStore('models');
  const r=bytes?s.put(bytes,key):s.get(key);
  tx.oncomplete=()=>ok(r.result);tx.onabort=()=>fail(tx.error)
 })}finally{db.close()}
}
async function loadWhite(bytes,recipe){
 const hash=await hex(bytes);
 must(hash===recipe.modelSHA&&recipe.approved===recipe.fingerprint&&recipe.steps[1].result.evidence.model===hash,'白模交接版本不同');
 const info={modelSHA:hash,source:recipe.fileHash,revision:recipe.inputId,roster:recipe.approved,count:recipe.entities.length,...(recipe.heightGaps?{buildings:recipe.buildingMeshes,trial:recipe.importer?.draftHeights||null}:{}),rosterNames:recipe.entities.map(e=>[e.id,e.name])};
 await modelStore(hash,bytes);
 await readMap({name:String(recipe.mapId).slice(0,100)+' · 白模',kind:'white',raw:JSON.stringify(info)},hash);
 resetPlacement();
 // Keep the new building outside the white-model bounds until a placement is chosen.
 state={...state,x:metaMap.stagingX};go(2);notify('白模已载入。场景内白模受保护，打开场地分析可放置单体。')
}
async function restoreWhite(o,expected){
 const info=JSON.parse(o.raw),hash=info.modelSHA;
 must(/^[\da-f]{64}$/.test(hash)&&hash===expected&&Number.isSafeInteger(info.count)&&info.count>0,'白模记录无效');
 const b=await modelStore(hash);
 must(b instanceof Uint8Array&&b.length<=33554432&&await hex(b)===hash,'本地白模丢失或变化，请重新核验名单');
 const doc=JSON.parse(new TextDecoder().decode(b.subarray(20,20+new DataView(b.buffer,b.byteOffset).getUint32(12,true))));
 must(![...(doc.images||[]),...(doc.buffers||[])].some(v=>v.uri),'白模仅接受内嵌资源');
 const gltf=await new GLTFLoader().parseAsync(b.slice().buffer,'');
 const obj=gltf.scene,namesById=new Map(info.rosterNames||[]);
 obj.traverse(m=>{
  if(!m.isMesh)return;
  const a=gltf.parser.associations.get(m);
  const p=doc.meshes[a?.meshes]?.primitives[a?.primitives??0]?.extras??{};
  const id=p.parcelId??m.userData.parcelId;
  if(id&&!['ground','site','road','water'].includes(p.role??m.userData.role)){
   m.userData.gmtBuilding=id;m.userData.gmtName=namesById.get(id)||id;
  }
 });
 const seen=new Set();
 obj.traverse(m=>{if(m.isMesh&&m.userData.gmtBuilding)seen.add(m.userData.gmtBuilding)});
 if(info.buildings)must(info.buildings.every(id=>seen.has(id)),'已载入白模与建筑网格名单不一致');
 if(!seen.size&&info.count>0)notify('地图只含场地。旧白模如缺失建筑，请重新导入并核对高度。',true);
 const box=new T.Box3().setFromObject(obj),c=box.getCenter(new T.Vector3()),size=box.getSize(new T.Vector3()),span=Math.max(size.x,size.z);
 must(Number.isFinite(span)&&span>0&&span<50000,'白模范围无效');
 obj.position.set(-c.x,-box.min.y,-c.z);
 obj.traverse(m=>{if(m.isMesh){m.castShadow=true;m.receiveShadow=true}});
 removeMap();groundMap=obj;scene.add(obj);siteData=o;const assetSize=new T.Box3().setFromObject(root).getSize(new T.Vector3());
 const radius=Math.max(book.span||22,Math.hypot(assetSize.x,assetSize.z));
 const stagingX=Math.ceil(size.x/2+radius/2+2);
 metaMap={name:o.name,hash,count:info.count,span:Math.max(span,stagingX*2+radius),stagingX};
 $('mapLabel').textContent=o.name.slice(0,16)
}
