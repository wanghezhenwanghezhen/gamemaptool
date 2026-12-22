import {createWaterProvider} from './water/water.mjs';

export const parkParcels=['ring-p02','ring-p13','ring-p14'];
const styles=['auto','original','lowpoly','realistic'];
export const parkWaterStyle=value=>styles.includes(value)?value:'auto';
const coordinate=value=>Array.isArray(value)&&value.length===3&&value.every(Number.isFinite);

export function parkViewpoints(views=[]){
  if(!Array.isArray(views))throw Error('公园视点清单格式无效');
  const seen=new Set();
  return views.filter(v=>parkParcels.includes(v?.parcelId)).map(v=>{
    if(seen.has(v.parcelId)||!coordinate(v.eye)||!coordinate(v.lookAt)||v.eye.every((n,i)=>n===v.lookAt[i]))
      throw Error('公园水岸机位无效 · '+v.parcelId);
    seen.add(v.parcelId);
    const detail=coordinate(v.detailEye)&&coordinate(v.detailLookAt)&&v.detailEye.some((n,i)=>n!==v.detailLookAt[i]);
    return {parcelId:v.parcelId,name:v.name||v.parcelId,eye:v.eye,lookAt:v.lookAt,...(detail?{detailEye:v.detailEye,detailLookAt:v.detailLookAt}:{})};
  });
}

export function createParkWater(T,renderer,scene,root){
  const rows=[],clip=new T.Matrix4(),frustum=new T.Frustum(),center=new T.Vector3();
  const supported=renderer.capabilities.isWebGL2&&!renderer.capabilities.logarithmicDepthBuffer&&!renderer.capabilities.reversedDepthBuffer;
  let last=[];
  function collect(node,parcel,role){
    parcel=node.userData.parcelId??parcel;role=node.userData.role??role;
    if(node.isMesh&&parkParcels.includes(parcel)&&role==='park-water-surface'){
      if(node.isInstancedMesh||node.isSkinnedMesh)throw Error('公园液面必须是独立静态网格 · '+parcel);
      const view=root.userData.ringWorld?.parkViews?.find(v=>v.parcelId===parcel);
      node.userData.entityId??='park-water/'+parcel;
      node.userData.entityName??=(view?.name??parcel)+' · 水面';
      node.userData.category='ground';node.userData.protected=true;
      rows.push({node,parcel,source:node.material,provider:null,bedOnly:null});
    }
    for(const child of node.children)collect(child,parcel,role);
  }
  collect(root,null,null);
  const surfaces=rows.map(r=>r.node);
  const missing=(root.userData.ringWorld?.parkViews??[]).filter(v=>!rows.some(r=>r.parcel===v.parcelId)).map(v=>v.parcelId);
  function render(camera,{choice,styleOf,sourcePreview,mapView,enabled,seconds,diagnostic},draw){
    if(!rows.length){draw();return;}
    camera.updateWorldMatrix(true,false);frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const working=rows.map(r=>r.node.material),shadows=renderer.shadowMap;
    const auto=shadows.autoUpdate,update=shadows.needsUpdate;
    last=[];
    try{
      try{
        // Captures omit the three liquids. Keep the host shadow map for dry scenery intact.
        shadows.autoUpdate=false;shadows.needsUpdate=false;
        for(const row of rows){
          const {node,parcel,source}=row;node.updateWorldMatrix(true,false);
          const mode=!enabled||sourcePreview?.(node)?'original':choice==='auto'?(styleOf(node)==='lowpoly'?'lowpoly':'original'):choice;
          const visible=frustum.intersectsObject(node)&&node.visible;
          if(!node.geometry.boundingSphere)node.geometry.computeBoundingSphere();
          const height=center.copy(node.geometry.boundingSphere.center).applyMatrix4(node.matrixWorld).y;
          const above=camera.position.y>height;
          let frame={mode:'original',passes:0};
          if(enabled&&diagnostic==='sourceBed'){
            // Keep source depth, blending, draw order and shadow casting. Suppress only its color writes.
            if(!row.bedOnly){
              const blank=m=>{const clone=m.clone();clone.colorWrite=false;return clone;};
              row.bedOnly=Array.isArray(source)?source.map(blank):blank(source);
            }
            node.material=row.bedOnly;frame={mode:'sourceBed',passes:0};
          }else if(mode!=='original'&&supported&&visible&&above){
            if(!row.provider){
              node.material=source;
              row.provider=createWaterProvider(T,{renderer,scene,surface:node,up:[0,1,0],axisU:[1,0,0],metersPerUnit:1,captureScale:.65,excludeFromCapture:surfaces});
            }
            frame=row.provider.prepare(camera,{mode,timeSeconds:seconds,diagnostic,mapOverview:mapView==='plan'||mapView==='stardew'});
          }
          last.push({parcelId:parcel,mesh:node.name,mapView,sourceMaterial:[source].flat().map(m=>m.name),requested:mode,visible,above,...frame});
        }
      }finally{shadows.autoUpdate=auto;shadows.needsUpdate=update;}
      draw();
    }finally{rows.forEach((r,i)=>{r.node.material=working[i];});}
  }
  return {count:rows.length,supported,missing,render,read:()=>structuredClone(last),get active(){return last.some(r=>r.passes>0);},
    dispose(){for(const row of rows){row.provider?.dispose();for(const mat of [row.bedOnly].flat())mat?.dispose();}rows.length=0;last=[];}};
}
