// Two independent objects carry the two R04 base-color slots. Units and lighting are fixed.
function createStudio(canvas) {
  const T=window.THREE;
  const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});
  renderer.setPixelRatio(1);
  renderer.setSize(392,224,false);
  renderer.outputColorSpace=T.SRGBColorSpace;
  const camera=new T.OrthographicCamera(-3.4,3.4,1.94,-1.94,.01,100);
  camera.position.set(4,4,8); camera.lookAt(0,0,0);
  const scene=new T.Scene();
  scene.background=new T.Color('#dddddd');
  scene.add(new T.HemisphereLight(0xffffff,0xbbbbbb,1.3));
  const key=new T.DirectionalLight(0xffffff,2.0);
  key.position.set(-3,7,2);scene.add(key);
  // Neutral checker backdrop gives transmissive materials a visible background.
  const behindCanvas=document.createElement('canvas');
  behindCanvas.width=64;behindCanvas.height=64;
  const ctx=behindCanvas.getContext('2d');
  ctx.fillStyle='#cccccc';ctx.fillRect(0,0,64,64);
  ctx.fillStyle='#dcdcdc';ctx.fillRect(0,0,32,32);ctx.fillRect(32,32,32,32);
  const backing=new T.CanvasTexture(behindCanvas);backing.colorSpace=T.SRGBColorSpace;
  backing.wrapS=backing.wrapT=T.RepeatWrapping;backing.repeat.set(16,16);
  const wall=new T.Mesh(new T.PlaneGeometry(30,30),new T.MeshBasicMaterial({map:backing}));
  wall.position.z=-3;scene.add(wall);
  const ball=new T.Mesh(new T.SphereGeometry(1.08,30,16));
  ball.position.x=-1.05;scene.add(ball);
  const block=new T.Mesh(new T.BoxGeometry(1.55,1.35,1.05));
  block.position.x=1.25;scene.add(block);
  return function draw(row,mode,pass='lit') {
    const slots=mode?row.palettes[mode-1].semantic_slots:
      {baseColor:'#B8B8B8',secondaryColor:'#8C8C8C',sheenColor:'#B8B8B8',emissiveColor:'#555555'};
    [ball,block].forEach((obj,i)=>{
      const color=i?slots.secondaryColor:slots.baseColor;
      const m=pass==='unlit'?new T.MeshBasicMaterial():new T[row.material_class]({...row.parameters});
      m.color.set(color);
      if(m.sheenColor&&slots.sheenColor)m.sheenColor.set(slots.sheenColor);
      if(m.emissive&&slots.emissiveColor&&(mode||row.parameters.emissiveIntensity))m.emissive.set(slots.emissiveColor);
      obj.material.dispose();obj.material=m;
    });
    renderer.render(scene,camera);
    const error=renderer.getContext().getError();
    if(error)throw Error('WebGL '+error);
    return {id:row.id,mode,pass,version:T.REVISION,drawCalls:renderer.info.render.calls,
      colors:[ball,block].map(o=>o.material.color.getHexString()),
      sheen:ball.material.sheenColor?.getHexString(),emissive:ball.material.emissive?.getHexString(),
      material:ball.material.type};
  };
}
