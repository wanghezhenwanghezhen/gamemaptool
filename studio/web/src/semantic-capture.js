import {zip} from './real-render-capture.js';

const text = blob=>new TextEncoder().encode(JSON.stringify(blob,null,2));
async function fingerprint(blob){
  const digest=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
  return [...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('');
}
function png(canvas){return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('PNG 写入失败')),'image/png'));}
function pixels(T,renderer,scene,camera,target,observe){
  renderer.setRenderTarget(target);renderer.clear();renderer.render(scene,camera);
  const w=target.width,h=target.height,buf=new Uint8Array(4*w*h);
  renderer.readRenderTargetPixels(target,0,0,w,h,buf);if(observe)observe(buf);
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d'),image=ctx.createImageData(w,h);
  for(let y=0;y<h;y++)image.data.set(buf.subarray((h-1-y)*4*w,(h-y)*4*w),4*y*w);
  ctx.putImageData(image,0,0);return png(canvas);
}
function proxy(T,source,id,depth){
  const m=new T.MeshBasicMaterial({side:source.side, alphaTest:source.alphaTest||0,map:source.map??null,
    alphaMap:source.alphaMap??null,opacity:source.opacity??1,depthTest:true,depthWrite:true,toneMapped:false,fog:false});
  m.visible=source.visible!==false && source.opacity!==0;
  const code=new T.Vector3((id>>16&255)/255,(id>>8&255)/255,(id&255)/255);
  const end=depth?'float v=floor(gl_FragCoord.z*16777215.0+0.5);gl_FragColor=vec4(floor(v/65536.0),mod(floor(v/256.0),256.0),mod(v,256.0),255.0)/255.0;':
    'gl_FragColor=vec4(uSemanticID,1.0);';
  m.onBeforeCompile=shader=>{shader.uniforms.uSemanticID={value:code};shader.fragmentShader='uniform vec3 uSemanticID;\n'+shader.fragmentShader.replace('#include <dithering_fragment>',end);};
  m.customProgramCacheKey=()=>depth?'semantic-depth-1':'semantic-id-1';return m;
}
export async function captureSemanticView(T,root,model,host,requestedStage,shot={}){
  const {renderer,scene}=host,camera=shot.camera??host.camera(),renderStage=host.stage;
  const stage=requestedStage??({geometry:'geometry',shader:'shading',post:'post'}[renderStage]??'assembly');
  if(!['geometry','shading','landscape','assembly','post'].includes(stage))throw Error('未知审查阶段');
  host.draw(camera,shot.time);const screen=png(renderer.domElement),size=renderer.getDrawingBufferSize(new T.Vector2());
  const target=new T.WebGLRenderTarget(size.x,size.y,{samples:0,format:T.RGBAFormat,type:T.UnsignedByteType,depthBuffer:true});
  const aux=target.clone();aux.texture.colorSpace=T.NoColorSpace;
  const oldTarget=renderer.getRenderTarget(), oldColor=renderer.getClearColor(new T.Color()),oldAlpha=renderer.getClearAlpha(),
    oldBackground=scene.background,autoClear=renderer.autoClear;
  const shadows=renderer.shadowMap.autoUpdate,original=[],hidden=[],temp=new Set(),entries=model.entries,
    visibleRoot=new Set(),idByMesh=new WeakMap(),parts=[],seen=new Set();
  const counts=new Map();for(const row of entries)if(row.key)counts.set(row.key,(counts.get(row.key)??0)+1);
  for(const row of entries){
    if(!row.key||seen.has(row.key))continue;
    if(counts.get(row.key)!==1)continue;
    const id=parts.length+1;if(id>=0xffffff)throw Error('身份编码超出 RGB24 范围');
    const list=idByMesh.get(row.mesh)??[];list[row.index]=id;idByMesh.set(row.mesh,list);
    const u=row.meta;parts.push({id,instanceId:u.instanceId,assetId:u.assetId,partId:u.partId,surfaceId:u.surfaceId,
      role:row.role,materialIntent:row.intent,protected:row.protected,source:'glb-extras'});seen.add(row.key);
  }
  const focusId=shot.key?parts.find(p=>JSON.stringify([p.instanceId,p.assetId,p.partId,p.surfaceId])===shot.key)?.id:0;
  let native,ids,depth,visiblePixels=0;
  function countTarget(buf){for(let i=0;i<buf.length;i+=4)if((buf[i]*65536+buf[i+1]*256+buf[i+2])===focusId)visiblePixels++;}

  try {
    root.traverse(o=>visibleRoot.add(o));
    // The RGB/ID/depth triplet uses the same projection before screen warping.
    // Preserve the original stage output separately for full-image review.
    target.texture.colorSpace=T.SRGBColorSpace;renderer.autoClear=true;
    native=pixels(T,renderer,scene,camera,target);renderer.shadowMap.autoUpdate=false;scene.background=null;
    scene.traverse(o=>{
      if(!visibleRoot.has(o)&&(o.isMesh||o.isSprite||o.isLine||o.isPoints)){hidden.push([o,o.visible]);o.visible=false;}
      if(visibleRoot.has(o)&&o.isMesh)original.push([o,o.material]);
    });
    function install(mode){
      const bank=new WeakMap();for(const [mesh,source] of original){
        const list=Array.isArray(source)?source:[source];const sized=list.map((s,i)=>{
          if(!bank.has(s))bank.set(s,new Map());const m=bank.get(s),id=mode==='depth'?0:(idByMesh.get(mesh)?.[i]??0);
          if(!m.has(id)){const value=proxy(T,s,id,mode==='depth');m.set(id,value);temp.add(value);}return m.get(id);
        });mesh.material=Array.isArray(source)?sized:sized[0];
      }
    }
    renderer.setClearColor(0x000000,1);install('ids');ids=pixels(T,renderer,scene,camera,aux,focusId?countTarget:null);
    renderer.setClearColor(0xffffff,1);install('depth');depth=pixels(T,renderer,scene,camera,aux);
  }finally{
    for(const [mesh,mat] of original)mesh.material=mat;for(const [o,v] of hidden)o.visible=v;
    scene.background=oldBackground;renderer.autoClear=autoClear;renderer.shadowMap.autoUpdate=shadows;
    renderer.setClearColor(oldColor,oldAlpha);renderer.setRenderTarget(oldTarget);target.dispose();aux.dispose();for(const material of temp)material.dispose();host.draw();
  }
  const [rgb,mask,z,beauty]=await Promise.all([native,ids,depth,screen]),[a,b,c,d]=await Promise.all([rgb,mask,z,beauty].map(fingerprint));
  const manifest={schema:'visual-stage-input/1',stage,mapId:root.userData.testMapId??host.key(),revision:root.userData.ringWorld?.sha256??host.key(),
    scope:parts.length?'surface':'scene',parts,allowedKeys:parts.filter(p=>!p.protected).map(p=>JSON.stringify([p.instanceId,p.assetId,p.partId,p.surfaceId])),
    frames:[{viewId:'current',rgb:'rgb.png',ids:'ids.png',depth:'depth.png',beauty:'beauty.png',sha256:{rgb:a,ids:b,depth:c,beauty:d},
      width:size.x,height:size.y,...(focusId?{focusId,visiblePixels}:{}),camera:{type:camera.type,near:camera.near,far:camera.far,world:camera.matrixWorld.toArray(),projection:camera.projectionMatrix.toArray()},
      idEncoding:'uint24 big endian RGB, zero background or unregistered; first visible depth-writing proxy including glass',
      depthEncoding:'uint24 big endian window-space depth [0,1], clear=16777215; perspective or orthographic camera matrices above',
      alignment:'rgb/ids/depth camera projection; beauty includes screen-space look/optics and may warp pixels'}]};
  const files=[['rgb.png',rgb],['ids.png',mask],['depth.png',z],['beauty.png',beauty]];
  return {manifest,files,blob:shot.pack===false?null:await zip([['manifest.json',new Blob([text(manifest)])],...files])};
}


export async function captureSemanticPart(T,root,model,host,stage,key){
  const selected=model.entries.filter(row=>row.key===key);
  if(selected.length!==1)throw Error('请选择具有唯一身份的已登记表面');
  const part=selected[0].part, rows=model.entries.filter(row=>row.part===part);
  const allowed=new Set(rows.filter(r=>!r.protected).map(r=>r.key));
  root.updateWorldMatrix(true,true);
  const box=new T.Box3().makeEmpty(),p=new T.Vector3();
  // Include only the triangles assigned to this part, even on a multi-slot Mesh.
  for(const row of rows){
    const g=row.mesh.geometry, pos=g.attributes.position;
    const groups=Array.isArray(row.mesh.material)?g.groups.filter(gr=>gr.materialIndex===row.index):[{start:0,count:g.index?.count??pos.count}];
    for(const group of groups)for(let j=group.start,end=Math.min(group.start+group.count,g.index?.count??pos.count);j<end;j++)
      box.expandByPoint(p.fromBufferAttribute(pos,g.index?g.index.getX(j):j).applyMatrix4(row.mesh.matrixWorld));
  }
  if(box.isEmpty())throw Error('选中构件没有可用的真实三角面');
  const center=box.getCenter(new T.Vector3()),radius=Math.max(.001,box.getSize(new T.Vector3()).length()*.5);
  const size=host.renderer.getDrawingBufferSize(new T.Vector2()),aspect=size.x/size.y;
  const half=radius*1.18/Math.min(1,aspect);
  const directions=[['front',[.12,.18,1]],['rear-side',[-1,.37,-.8]],['overhead',[.02,1,.08]],
    ['right-oblique',[1,.28,.35]],['left-oblique',[-1,.27,.39]],['rear-right',[1,.23,-.42]],['front-left',[-.56,.12,1]],['back',[.22,.17,-1]]];
  const files=[],frames=[],frozenTime=performance.now();let manifest;
  for(const [viewId,direction] of directions){
    const supplemental=frames.length>=3;
    if(supplemental&&frames.filter(f=>f.visiblePixels>=30).length>=2)break;
    const camera=new T.OrthographicCamera(-half*aspect,half*aspect,half,-half,Math.max(.00001,radius*.01),radius*9);
    camera.position.copy(center).addScaledVector(p.fromArray(direction).normalize(),radius*3);
    camera.lookAt(center);camera.updateMatrixWorld(true);
    const result=await captureSemanticView(T,root,model,host,stage,{camera,time:frozenTime,pack:false,key});
    const f=result.manifest.frames[0];if(supplemental&&f.visiblePixels<30)continue;f.viewId=viewId;
    for(const channel of ['rgb','ids','depth','beauty'])f[channel]=viewId+'/'+f[channel];
    for(const [name,blob] of result.files)files.push([viewId+'/'+name,blob]);
    manifest=result.manifest;frames.push(f);
  }
  manifest.frames=frames;manifest.scope='surface';manifest.allowedKeys=manifest.allowedKeys.filter(k=>allowed.has(k));
  manifest.focus={partKey:part,surfaceKey:key,center:center.toArray(),bounds:[box.min.toArray(),box.max.toArray()],
    views:'world +Z, oblique -X/-Z, world +Y; if fewer than 2 views show at least 30 surface pixels, sample additional azimuths with the original occluders',observableViews:frames.filter(f=>f.visiblePixels>=30).length,timeSeconds:frozenTime/1000};
  return {manifest,blob:await zip([['manifest.json',new Blob([text(manifest)])],...files])};
}
