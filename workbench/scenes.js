import {GLTFExporter} from 'exporter';
// Only data already loaded into this project's workbench may be handed to the tools.
function mapBuildings(){
 const list=new Map();
 if(siteData?.kind==='white'&&groundMap)groundMap.traverse(o=>{
  const id=o.userData.gmtBuilding;
  if(!id||!o.isMesh)return;
  if(!list.has(id))list.set(id,{label:o.userData.gmtName||id,meshes:[]});
  list.get(id).meshes.push(o);
 });
 return list;
}
window.gmtSceneOptions=()=>{
 if(!ready)return [];
 const list=[];
 if(metaMap){
  list.push({id:'map',label:'全地图 · '+currentName+' / '+metaMap.name});
  for(const [id,item] of mapBuildings())list.push({id:'white:'+id,label:'建筑 · '+item.label+' / '+id});
 }else if(M.preview){
  list.push({id:'ring2',label:'全地图 · '+M.preview.siteLabel},{id:'ring2-building',label:'建筑 · '+M.preview.subjectLabel});
 }
 list.push({id:'active',label:'建筑 · '+book.name+' / '+currentName});
 return list;
};
window.gmtSceneFile=async id=>{
 const selectedScene=window.gmtSceneOptions().find(o=>o.id===id);
 must(selectedScene,'当前方案已变化，请重新选择加工场景');
 const file=(bytes)=>new File([bytes],selectedScene.label.replace(/[\\/:*?"<>|]/g,'-')+'.glb',{type:'model/gltf-binary'});
 if(id==='ring2'||id==='ring2-building'){
  const single=id==='ring2-building';
  const response=await fetch('./studio/local-test-maps/ring2/'+(single?'building':'map')+'.glb',{cache:'no-cache'});
  must(response.ok,'二环场景未就绪');const bytes=await response.arrayBuffer();
  must(await hex(bytes)===(single?M.preview.buildingSHA:M.preview.ringSHA),'场景版本变化，请重新核验');return file(bytes);
 }
 await renderJob;if(M.landscape&&id==='map')must(await window.gmtFlow.ready,'场地构件尚未就绪');rememberSide();
 const all=id==='map',solo=id==='active';
 const params=all?pairState.mounted:pairState.building;
 if(solo&&transferKeys.every(k=>params[k]===init[k]))return file(originalBytes);
 const output=new T.Group(),owned=[];
 function append(mesh,transform,asset=false){
  const copy=mesh.isLine?new T.LineSegments(mesh.geometry,mesh.material):new T.Mesh(mesh.geometry,mesh.material);
  copy.name=mesh.name;copy.applyMatrix4(transform);
  const slot=mesh.userData.slot;
  copy.userData={...mesh.userData};delete copy.userData.slot;
  if(asset&&slot){
   copy.userData.entityId=book.assetId;
   if(slot.key===wall.key){
    const mat=frozenRaw.clone();owned.push(mat);
    if(params.color!==init.color)mat.color.set(params.color);
    mat.roughness=params.roughness;mat.metalness=params.metalness;copy.material=mat;
    if(book.geometry){
     const g=originalGeometry.clone();owned.push(g);g.computeBoundingBox();
     const {min,max}=g.boundingBox,x=(min.x+max.x)/2,z=(min.z+max.z)/2;
     g.translate(-x,-min.y,-z);g.scale(params.width,params.height,params.depth);g.translate(x,min.y,z);copy.geometry=g;
    }
   }
  }
  output.add(copy);
 }
 function addMap(group){
  group?.updateMatrixWorld(true);
  group?.traverseVisible(o=>{if(o.isMesh||o.isLine)append(o,o.matrixWorld)});
 }
 try{
  if(all){
   groundMap.updateMatrixWorld(true);
   groundMap.traverse(o=>{if(o.isMesh||o.isLine)append(o,o.matrixWorld)});
   window.gmtFlow.syncVisibility(true,pairState.flow);
   addMap(scene.getObjectByName('gmt-flow-layer'));
  }
  if(solo||all){
   root.updateMatrixWorld(true);
   const relative=root.matrixWorld.clone().invert();
   const pose=new T.Matrix4();
   if(all)pose.makeRotationY(T.MathUtils.degToRad(state.yaw)).setPosition(state.x,0,state.z);
   root.traverse(o=>{if(o.isMesh)append(o,pose.clone().multiply(relative).multiply(o.matrixWorld),true)});
  }else{
   const group=mapBuildings().get(id.slice(6));
   must(group?.meshes.length,'未找到对应建筑');
   groundMap.updateMatrixWorld(true);
   for(const o of group.meshes)append(o,o.matrixWorld);
   const box=new T.Box3().setFromObject(output),c=box.getCenter(new T.Vector3());
   output.position.set(-c.x,-box.min.y,-c.z);
  }
  const b=await new GLTFExporter().parseAsync(output,{binary:true,onlyVisible:false,trs:false});
  must(b.byteLength<=96*1024*1024,'当前场景过大，请缩小范围再试');
  return file(b);
 }finally{for(const o of owned)o.dispose();window.gmtFlow.syncVisibility()}
};
