import {createAtmosphere,materialLightMapPlugin} from '../src/lighting-weather.js';
import {createPost} from '../src/post.js';
import {createMapCamera} from '../src/map-camera.js';
import {disposeSampleTree} from '../src/dispose.js';
import {geometry} from './geometry.mjs';
import {shader} from './shader.mjs';
import {post} from './post.mjs';

export async function modelView(canvas,file){
  const T=window.THREE;
  const bytes=await file.arrayBuffer(),view=new DataView(bytes);
  if(view.byteLength<20||view.getUint32(0,true)!==0x46546c67||view.getUint32(4,true)!==2||view.getUint32(8,true)!==bytes.byteLength||view.getUint32(16,true)!==0x4e4f534a)throw Error('需要完整的 GLB 2.0 文件');
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,view.getUint32(12,true))));
  if([...(doc.images||[]),...(doc.buffers||[])].some(x=>x.uri&&!x.uri.startsWith('data:')))throw Error('请选择内嵌贴图与缓冲的 GLB');
  const model=await window.decodeAssetBytes(bytes,[materialLightMapPlugin]);
  const bounds=new T.Box3().setFromObject(model,true),sphere=bounds.getBoundingSphere(new T.Sphere());
  if(!Number.isFinite(sphere.radius)||sphere.radius<=0){disposeSampleTree(model);throw Error('模型没有有效包围盒');}
  const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});
  renderer.outputColorSpace=T.SRGBColorSpace;renderer.setPixelRatio(Math.min(1.5,devicePixelRatio));
  const scene=new T.Scene(),root=new T.Group();scene.background=new T.Color('#dce5e6');scene.add(root);root.add(model);
  let frame=0,recipe,closed=false,demoStart=null;
  const camera=createMapCamera(T,redraw);
  camera.frame(sphere.center,sphere.radius);
  const environment=createAtmosphere(T,renderer,scene);environment.fit(sphere.center,sphere.radius);
  const processor=createPost(T,renderer);
  const slots=[];
  const materials=new Set();
  function visit(node,path){
    if(node.isMesh){
      const list=Array.isArray(node.material)?node.material:[node.material];
      const cloned=list.map((mat,index)=>{
        if(!mat?.color)return mat;
        materials.add(mat);
        const copy=mat.clone();
        slots.push({id:path+'/'+index,label:(node.name||path)+' · '+(mat.name||('材质 '+index)),material:copy,color:copy.color.clone(),roughness:copy.roughness,
          attributes:Object.keys(node.geometry.attributes)});
        return copy;
      });
      node.material=Array.isArray(node.material)?cloned:cloned[0];
    }
    node.children.forEach((child,i)=>visit(child,path+'.'+i));
  }
  visit(model,'0');
  function redraw(){if(!frame&&!closed)frame=requestAnimationFrame(draw);}
  function draw(t){
    frame=0;if(closed||!recipe)return;
    if(demoStart!==null)environment.apply(post.lighting({...recipe.post,hour:(recipe.post.hour+(t-demoStart)/7500)%24}));
    if(environment.active)environment.tick(t/1000);
    const distance=camera.camera.position.distanceTo(sphere.center),r=sphere.radius;
    processor.render(scene,camera.camera,recipe.post,[Math.max(.001,distance-r),distance+r]);
    if((environment.active||demoStart!==null)&&!document.hidden)redraw();
  }
  function resize(){const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight);renderer.setSize(w,h,false);camera.resize(w,h);redraw();}
  const observer=new ResizeObserver(resize);observer.observe(canvas);resize();
  let drag=null;canvas.onpointerdown=e=>{drag=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId);};
  canvas.onpointermove=e=>{if(drag){camera.drag(e.clientX-drag[0],e.clientY-drag[1]);drag=[e.clientX,e.clientY];}};
  canvas.onpointerup=canvas.onpointercancel=()=>{drag=null;};
  canvas.onwheel=e=>{e.preventDefault();camera.zoom(Math.exp(Math.sign(e.deltaY)*.12));};
  const visibility=()=>{if(!document.hidden)redraw();};document.addEventListener('visibilitychange',visibility);
  const probe=(x,y)=>{
  if(!root)return;
  const box=canvas.getBoundingClientRect(),r=new T.Raycaster();
  r.setFromCamera(new T.Vector2(2*(x-box.left)/box.width-1,1-2*(y-box.top)/box.height),camera.camera);
  for(const h of r.intersectObject(root,true)){
   const mesh=h.object;
   if(!mesh.isMesh||!mesh.visible)continue;
   const mat=Array.isArray(mesh.material)?mesh.material[h.face?.materialIndex??0]:mesh.material;
   return {key:mesh.uuid,label:mesh.name||mat?.name||'网格',role:[mesh.name,mat?.name,'面 '+h.faceIndex].filter(Boolean).join(' · ')};
  }
 };
  return {slots,probe,
    home:()=>camera.home(),rotate:v=>camera.rotate(v),
    mode:v=>camera.setMode(v,false,v==='roam'?new T.Vector3(...camera.read().look):null),
    demo(on){demoStart=on?performance.now():null;if(!on&&recipe)environment.apply(post.lighting(recipe.post));redraw();},
    apply(next){recipe=next;geometry.apply(root,bounds,next.geometry);shader.apply(slots,next.shader);environment.apply(post.lighting(next.post));redraw();},
    read:()=>({camera:camera.read?.(),environment:environment.read(),scale:root.scale.toArray(),slots:slots.length,
      materialSlots:slots.map(s=>({id:s.id,label:s.label,attributes:s.attributes})),unit:'metre',up:'+Y',
      glbToHostMatrix:root.matrixWorld.toArray(),outputColorSpace:renderer.outputColorSpace,
      toneMapping:renderer.toneMapping,exposure:renderer.toneMappingExposure}),
    close(){closed=true;cancelAnimationFrame(frame);observer.disconnect();document.removeEventListener('visibilitychange',visibility);
      processor.dispose();environment.dispose();disposeSampleTree(model);for(const mat of materials)mat.dispose();renderer.dispose();renderer.forceContextLoss();
      canvas.onwheel=canvas.onpointerdown=canvas.onpointerup=canvas.onpointermove=canvas.onpointercancel=null;}
  };
}
