// Compatible with real-world-render prepare/verify and capture_check (24 Hz, 17*N+5).
const W=1344,H=768,FPS=24,COUNT=39;
const encoder=new TextEncoder();
const crcTable=Uint32Array.from({length:256},(_,n)=>{
  for(let j=0;j<8;j++)n=(n>>>1)^((n&1)?0xedb88320:0);return n>>>0;
});
function header(size){const bytes=new Uint8Array(size);return {bytes,v:new DataView(bytes.buffer)};}
export async function zip(files){
  const chunks=[],directory=[];let offset=0,centralBytes=0;
  for(const [path,blob] of files){
    const name=encoder.encode(path),data=new Uint8Array(await blob.arrayBuffer());let crc=-1;
    for(const byte of data)crc=(crc>>>8)^crcTable[(crc^byte)&255];crc=(crc^-1)>>>0;
    const a=header(30),b=header(46);
    a.v.setUint32(0,0x04034b50,true);b.v.setUint32(0,0x02014b50,true);b.v.setUint16(4,20,true);
    for(const [v,d] of [[a.v,0],[b.v,2]]){
      v.setUint16(4+d,20,true);v.setUint16(6+d,0x800,true);v.setUint16(12+d,33,true);
      v.setUint32(14+d,crc,true);v.setUint32(18+d,data.length,true);v.setUint32(22+d,data.length,true);v.setUint16(26+d,name.length,true);
    }
    b.v.setUint32(42,offset,true);chunks.push(a.bytes,name,blob);directory.push(b.bytes,name);
    offset+=30+name.length+data.length;centralBytes+=46+name.length;
  }
  const end=header(22);end.v.setUint32(0,0x06054b50,true);end.v.setUint16(8,files.length,true);end.v.setUint16(10,files.length,true);
  end.v.setUint32(12,centralBytes,true);end.v.setUint32(16,offset,true);return new Blob([...chunks,...directory,end.bytes],{type:'application/zip'});
}
function blobPNG(canvas){return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('浏览器写入 PNG 失败')),'image/png'));}
function surfaceProxy(T,source){
  const color=source.color?.clone()??new T.Color(.5,.5,.5);
  const rgb=color.getRGB({},T.SRGBColorSpace);
  color.setRGB(...['r','g','b'].map(k=>Math.round(rgb[k]*4)/4),T.SRGBColorSpace);
  const mat=new T.MeshLambertMaterial({color,side:source.side,flatShading:true,toneMapped:false,fog:false,
    alphaTest:source.alphaTest??0,depthWrite:true});
  if(source.visible===false||source.transparent&&(!source.depthWrite||source.opacity<.5))mat.visible=false;
  if(mat.alphaTest>0){
    mat.map=source.map??null;mat.alphaMap=source.alphaMap??null;
    mat.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
      '#ifdef USE_MAP\n diffuseColor.a *= texture2D(map,vMapUv).a;\n#endif');};
  }
  return mat;
}
function structuralPass(T,renderer,scene,root,sourceOf){
  const bank=new Map(),rows=[];root.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const source=sourceOf(mesh);const map=m=>{if(!bank.has(m))bank.set(m,surfaceProxy(T,m));return bank.get(m);};
    rows.push({mesh,material:Array.isArray(source)?source.map(map):map(source)});
  });
  const fill=new T.HemisphereLight(0xffffff,0xadadad,2),key=new T.DirectionalLight(0xffffff,1.6);
  key.position.set(-.5,1,.7);const background=new T.Color(0xa3b1ba);
  return {render(camera){
    const outside=scene.children.filter(x=>x!==root).map(x=>[x,x.visible]),bg=scene.background,fog=scene.fog,env=scene.environment;
    const previous=rows.map(r=>r.mesh.material);
    const shadows=renderer.shadowMap.enabled;
    try{
      for(const [o] of outside)o.visible=false;scene.add(fill,key);scene.background=background;scene.fog=scene.environment=null;
      for(const r of rows)r.mesh.material=r.material;renderer.shadowMap.enabled=false;renderer.render(scene,camera);
    }finally{
      rows.forEach((r,i)=>r.mesh.material=previous[i]);renderer.shadowMap.enabled=shadows;scene.remove(fill,key);scene.background=bg;scene.fog=fog;scene.environment=env;
      for(const [o,v] of outside)o.visible=v;
    }
  },dispose(){for(const m of bank.values())m.dispose();}};
}
export async function captureClip({T,renderer,scene,root,sourceOf,view,draw,prompt,pan,stage,map,sha256,look,progress,signal}){
  const camera=view.clone(),proxy=structuralPass(T,renderer,scene,root,sourceOf),frames=[],files=[];
  // Capture on a canonical numeric grid so the same saved pose survives a stage handoff bit-for-bit.
  // Apply it to the camera used by both draws, before reading the recorded matrices.
  const snap=n=>Math.round(n*1e8)/1e8;
  for(const key of ['near','far','top','bottom','left','right','fov','zoom'])if(Number.isFinite(camera[key]))camera[key]=snap(camera[key]);
  camera.quaternion.set(...camera.quaternion.toArray().map(snap)).normalize();
  const half= camera.isOrthographicCamera?(camera.top-camera.bottom)/2:null;
  if(half!==null){const cx=(camera.right+camera.left)/2;camera.left=cx-half*W/H;camera.right=cx+half*W/H;}
  else camera.aspect=W/H;
  camera.updateProjectionMatrix();
  const start=camera.position.clone().fromArray(camera.position.toArray().map(snap)),right=new T.Vector3(1,0,0).applyQuaternion(camera.quaternion);
  const mini=document.createElement('canvas');mini.width=448;mini.height=256;
  const ctx=mini.getContext('2d',{alpha:false});ctx.imageSmoothingEnabled=false;
  const size=renderer.getSize(new T.Vector2()),ratio=renderer.getPixelRatio();
  try{
    renderer.setPixelRatio(1);renderer.setSize(W,H,false);
    for(let i=0;i<COUNT;i++){
      signal.throwIfAborted();
      camera.position.copy(start).addScaledVector(right,snap(pan)*i/(COUNT-1));camera.updateMatrixWorld();
      draw(i/FPS,camera);const rgb=blobPNG(renderer.domElement);
      proxy.render(camera);ctx.drawImage(renderer.domElement,0,0,448,256);
      const n=String(i).padStart(3,'0'),[a,b]=await Promise.all([rgb,blobPNG(mini)]);
      files.push(['rgb/'+n+'.png',a],['proxy/'+n+'.png',b]);
      frames.push({index:i,pts:[i,FPS],world:camera.matrixWorld.toArray(),projection:camera.projectionMatrix.toArray()});
      progress(i+1,COUNT);await new Promise(r=>setTimeout(r,0));
    }
    const metadata={trajectory:pan?'pan-right':'fixed',panDistance:snap(pan),schema:'env-art.real-render/1',stage,map,sha256,look,fps:FPS,pixels:{rgb:[W,H],proxy:[448,256]},labelLayer:false,frames};
    files.push(['cameras.json',new Blob([JSON.stringify(metadata)])],['scene.txt',new Blob([prompt+'\n'])]);
    signal.throwIfAborted();
    const archive=await zip(files);signal.throwIfAborted();return archive;
  }finally{proxy.dispose();renderer.setPixelRatio(ratio);renderer.setSize(size.x,size.y,false);}
}
