// Optional inspection lighting for a GLB on a ground plane. Use the host's real lighting in a map.
export function createLookStudio(T,renderer,scene){
  const group=new T.Group(),key=new T.DirectionalLight('#ffdfb6',3.65),rim=new T.DirectionalLight('#a8d6ff',1.20);
  const fill=new T.HemisphereLight('#d9e7f1','#857970',0.55);
  const floorMaterial=new T.MeshStandardMaterial({color:'#aeb4b5',roughness:.93,metalness:0});
  const floor=new T.Mesh(new T.PlaneGeometry(2,2),floorMaterial);
  floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;
  key.castShadow=true;key.shadow.mapSize.set(1024,1024);
  group.add(floor,key,key.target,rim,rim.target,fill);
  let enabled=false,model=null,environment=null,groundMap=null,previous=null,closed=false;
  const flags=new Map(),center=new T.Vector3(),size=new T.Vector3();

  // An authored linear HDR sky with a warm rectangular softbox and a narrow cool strip.
  // PMREM filters it at different roughness levels for Standard / Physical materials.
  function makeEnvironment(){
    const width=256,height=128,data=new Uint16Array(width*height*4);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const latitude=((y+.5)/height-.5)*Math.PI,angle=((x+.5)/width-.5)*Math.PI*2;
      const dy=Math.sin(latitude),dx=Math.cos(latitude)*Math.cos(angle),dz=Math.cos(latitude)*Math.sin(angle);
      const sky=Math.max(0,dy)*.51+.09;
      const box=dz>0?Math.exp(-Math.pow((dx+.48)/.40,4)-Math.pow((dy-.53)/.29,4))*4.6:0;
      const strip=dx>0?Math.exp(-Math.pow((dz+.25)/.10,4)-Math.pow((dy-.32)/.47,4))*3.9:0;
      const i=(y*width+x)*4;
      [sky*.85+box+strip*.50,sky+box*.86+strip*.77,sky*1.20+box*.68+strip,1].forEach((n,j)=>{data[i+j]=T.DataUtils.toHalfFloat(n);});
    }
    const map=new T.DataTexture(data,width,height,T.RGBAFormat,T.HalfFloatType);
    map.mapping=T.EquirectangularReflectionMapping;map.colorSpace=T.LinearSRGBColorSpace;map.needsUpdate=true;
    const pmrem=new T.PMREMGenerator(renderer);
    try{return pmrem.fromEquirectangular(map);}finally{pmrem.dispose();map.dispose();}
  }
  function makeGround(){
    const side=128,data=new Uint8Array(side*side*4);
    let seed=5313;
    for(let y=0;y<side;y++)for(let x=0;x<side;x++){
      seed=(Math.imul(1664525,seed)+1013904223)>>>0;
      const fine=seed/4294967296,angle=2*Math.PI/side;
      const cloud=Math.sin(angle*(x+2*y))*2.5+Math.cos(angle*(3*x-y))*2;
      const grain=Math.round(222+cloud+13*(fine-.5)-(fine<.024?21:0));
      data.set([grain,grain,grain,255],(y*side+x)*4);
    }
    const map=new T.DataTexture(data,side,side);
    map.wrapS=map.wrapT=T.RepeatWrapping;map.repeat.set(20,20);
    map.colorSpace=T.SRGBColorSpace;map.generateMipmaps=true;
    map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;map.needsUpdate=true;
    return map;
  }
  function restoreFlags(){for(const [obj,[cast,receive]] of flags){obj.castShadow=cast;obj.receiveShadow=receive;}flags.clear();}
  function useFlags(){
    model?.traverse(o=>{
      if(!o.isMesh)return;
      flags.set(o,[o.castShadow,o.receiveShadow]);
      if([o.material].flat().some(m=>m&&(!m.transparent||m.alphaTest>0)))o.castShadow=true;
      o.receiveShadow=true;
    });
  }
  function fit(root,bounds){
    restoreFlags();model=root;
    bounds.getCenter(center);bounds.getSize(size);
    const r=Math.max(size.length()*.5,.001);
    floorMaterial.bumpScale=r*.00035;floor.scale.setScalar(r*8);floor.position.set(center.x,bounds.min.y-.002*r,center.z);
    key.position.set(-1.6,2.4,1.35).multiplyScalar(r).add(center);key.target.position.copy(center);
    rim.position.set(1.6,1.05,-1.35).multiplyScalar(r).add(center);rim.target.position.copy(center);
    Object.assign(key.shadow.camera,{left:-1.30*r,right:1.30*r,top:1.30*r,bottom:-1.30*r,near:.02*r,far:7*r});
    key.shadow.camera.updateProjectionMatrix();key.shadow.normalBias=.0015*r;key.shadow.bias=-.00012;
    if(enabled){useFlags();renderer.shadowMap.needsUpdate=true;}
  }
  function setEnabled(on){
    if(closed||enabled===on)return;
    if(on){
      environment??=makeEnvironment();
      if(!groundMap){groundMap=makeGround();floorMaterial.map=floorMaterial.bumpMap=groundMap;floorMaterial.needsUpdate=true;}
      previous={env:scene.environment,shadows:renderer.shadowMap.enabled,auto:renderer.shadowMap.autoUpdate,update:renderer.shadowMap.needsUpdate};
      scene.environment=environment.texture;scene.add(group);useFlags();
      renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
    }else{
      restoreFlags();scene.remove(group);scene.environment=previous.env;
      renderer.shadowMap.enabled=previous.shadows;renderer.shadowMap.autoUpdate=previous.auto;renderer.shadowMap.needsUpdate=previous.update;
    }
    enabled=on;
  }
  return {fit,setEnabled,read:()=>({enabled,prefilteredEnvironment:enabled&&!!environment,shadowSize:enabled?key.shadow.mapSize.x:0}),
    dispose(){if(closed)return;setEnabled(false);closed=true;key.shadow.dispose();environment?.dispose();floor.geometry.dispose();floorMaterial.dispose();groundMap?.dispose();model=null;}
  };
}
