// Only the two painterly styles request this pass. The original materials keep their
// alpha test, skinning and vertex displacement; the beauty depth rejects occluded samples.
export function createSubjectDepth(T,renderer){
  let target=null;
  const members=new Set(),changed=[];
  function release(){target?.dispose();target=null;}
  function capture(scene,camera,subject,size){
    if(!target){
      target=new T.WebGLRenderTarget(size.x,size.y,{minFilter:T.NearestFilter,magFilter:T.NearestFilter});
      target.depthTexture=new T.DepthTexture(size.x,size.y,T.UnsignedIntType);
    }else if(target.width!==size.x||target.height!==size.y)target.setSize(size.x,size.y);
    const previous=renderer.getRenderTarget(),background=scene.background,autoClear=renderer.autoClear;
    const shadows=renderer.shadowMap,autoShadow=shadows.autoUpdate,updateShadow=shadows.needsUpdate;
    try{
      for(const root of Array.isArray(subject)?subject:[subject])root.traverseVisible(object=>members.add(object));
      scene.traverseVisible(object=>{
        if(!(object.isMesh||object.isLine||object.isPoints||object.isSprite)||members.has(object))return;
        changed.push([object,object.layers.mask]);object.layers.mask=0;
      });
      scene.background=null;shadows.autoUpdate=false;shadows.needsUpdate=false;renderer.autoClear=false;
      renderer.setRenderTarget(target);renderer.clear(false,true,false);renderer.render(scene,camera);
      return target.depthTexture;
    }finally{
      for(const [object,mask] of changed)object.layers.mask=mask;
      members.clear();changed.length=0;scene.background=background;
      renderer.autoClear=autoClear;shadows.autoUpdate=autoShadow;shadows.needsUpdate=updateShadow;renderer.setRenderTarget(previous);
    }
  }
  return {capture,release};
}
