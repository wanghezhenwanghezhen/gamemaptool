import * as T from 'three';
import {OrbitControls} from '/three/examples/jsm/controls/OrbitControls.js';
import {GLTFLoader} from '/three/examples/jsm/loaders/GLTFLoader.js';
import {createPost} from '/studio/post.js';
import {skillURL,resolveSkill,styles,parameters,stages,address} from '/src/router.mjs';
import {openScene,indexParts,partAddress} from '/src/scene.mjs';
const el=id=>document.getElementById(id);
const meta=await (await fetch('/meta')).json();
const host=el('viewport'), scene=new T.Scene();
const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFSoftShadowMap;
host.append(renderer.domElement);
const camera=new T.OrthographicCamera(-7,7,7,-7,.01,400);
const orbit=new OrbitControls(camera,renderer.domElement);
const light=new T.DirectionalLight(0xfff1d8,2.15);
scene.background=new T.Color('#dcebec');
scene.add(new T.HemisphereLight(0xe4f5ff,0xffe5ce,1.65),light,light.target);
light.castShadow=true;light.shadow.mapSize.set(1536,1536);light.shadow.normalBias=.017;
const ground=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshStandardMaterial({color:'#ced8ca'}));
ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);
const post=createPost(T,renderer);
let current,session,stage='shading',approval,span=9,serial=0,running=false;
const msg=(s,error=false)=>{el('msg').textContent=s;el('msg').className=error?'bad':'';};
function render(values){
  camera.updateMatrixWorld();
  post.render(scene,camera,values,[.05,span*5],{subject:current,time:0});
}
function resize(){
  const w=host.clientWidth,h=host.clientHeight,aspect=w/h,half=span*.68*Math.max(1,1/aspect);
  renderer.setSize(w,h,false);
  Object.assign(camera,{left:-aspect*half,right:aspect*half,top:half,bottom:-half});
  camera.updateProjectionMatrix();session?.redraw();
}
new ResizeObserver(resize).observe(host);orbit.addEventListener('change',()=>session?.redraw());
function release(group){
  const resources=new Set();
  group.traverse(m=>{
    if(!m.isMesh)return;
    resources.add(m.geometry);
    for(const material of [m.material].flat()){
      resources.add(material);
      for(const x of Object.values(material))if(x?.isTexture)resources.add(x);
    }
  });
  for(const x of resources)x.dispose();
}
function mount(group,parts,id,label){
  if(!parts.size)throw Error('GLB 缺少 parcelId 与部件标识，已保留上一场景');
  const bounds=new T.Box3().setFromObject(group);
  const size=bounds.getSize(new T.Vector3()),s=Math.max(...size.toArray()),c=bounds.getCenter(new T.Vector3());
  if(!Number.isFinite(s)||s<.01)throw Error('模型尺度无效');
  session?.dispose();session=null;
  if(current){scene.remove(current);release(current);}
  current=group;scene.add(group);
  group.traverse(o=>{if(o.isMesh){o.castShadow=!o.material.transparent;o.receiveShadow=true;}});
  span=s;ground.position.set(c.x,bounds.min.y-.01,c.z);ground.scale.setScalar(s*15);
  camera.position.copy(c).addScaledVector(new T.Vector3(.92,.68,1.65),s);
  camera.far=s*15;camera.zoom=1;orbit.target.copy(c);orbit.update();
  light.position.copy(c).addScaledVector(new T.Vector3(-1,1.4,.8),s);
  light.target.position.copy(c);
  Object.assign(light.shadow.camera,{left:-s,right:s,top:s,bottom:-s,near:s*.01,far:s*5});
  light.shadow.camera.updateProjectionMatrix();
  const writable=[...parts.keys()].filter(k=>!parts.get(k).protected);
  el('part').replaceChildren(...writable.map(k=>new Option(decodeURIComponent(k),k)));
  session=openScene({parts,inputId:id,post,render,version:meta.revision,allowed:{geometry:writable,shading:writable}});
  el('modelName').textContent=label;el('caption').textContent=writable.length+' 个开放部件 · 拖动旋转 · 滚轮缩放';
  resize();msg('已载入 '+label+'。仅修改当前选中部件。');
}
function fixture(){
  const group=new T.Group(),parts=new Map();
  function box(name,dim,pos,color,glass=false){
    const obj=new T.Mesh(new T.BoxGeometry(...dim),new T.MeshStandardMaterial({color,roughness:glass?.16:.67,transparent:glass,opacity:glass?.65:1}));
    obj.position.set(...pos);obj.name=name;group.add(obj);
    parts.set(address('shop',name),{mesh:obj,protected:name!=='wall'});
  }
  box('wall',[6,3.7,4],[0,2.15,0],'#eccb95');
  box('plinth',[6.35,.30,4.35],[0,.15,0],'#92a29b');
  box('cornice',[6.42,.24,4.42],[0,3.94,0],'#fff2d6');
  box('roof',[6.56,.38,4.52],[0,4.22,0],'#426f6a');
  box('roofCap',[6.23,.15,4.25],[0,4.48,0],'#335851');
  box('door',[1.12,2.44,.12],[0,1.52,2.06],'#345751');
  box('step',[1.85,.19,.6],[0,.1,2.49],'#dee2cf');
  for(const x of [-1.86,1.86]){
    box('frame'+x,[1.62,1.84,.12],[x,1.76,2.08],'#46645a');
    box('glass'+x,[1.43,1.62,.04],[x,1.76,2.16],'#c4ebf6',true);
    box('mullion'+x,[.055,1.7,.06],[x,1.76,2.21],'#faf2db');
    box('sill'+x,[1.88,.14,.3],[x,.8,2.13],'#f1efce');
  }
  for(let i=0;i<15;i++){
    const x=(i-7)*.4,tone=i%2?'#fff2cf':'#c16043';
    box('shade'+i,[.4,.11,.94],[x,3.11,2.42],tone);
    box('hem'+i,[.4,.21,.1],[x,3,2.86],tone);
  }
  for(const z of [-1.2,0,1.2])box('side'+z,[.1,1.55,.88],[3.05,1.85,z],'#55766c');
  mount(group,parts,'sample-shop-v1','门廊样件');
}
// The bundled sample is reviewed as one exact source, roster and model.
// Uploads never receive this grant, even if their file is byte-identical.
const samplePins=Object.freeze({
  input:'112854820f5b43930405cb098dfe3707276502240903d5bfc85bc45c34d851a2',
  roster:'6c86251bb82b5fe3961fa5123c4b7bebb38a8997710bbed42039f8e164d7a1e8',
  model:'3f1b0b10abe58be24de3208908adbcaf9b858557f15576d8de7dcca1076e966c'
});
function sampleMassKeys(receipt,hash){
  if(!receipt)return new Set();
  const evidence=receipt.result?.evidence;
  if(!el('yes').checked||approval!==samplePins.roster||meta.inputId!==samplePins.input||
     receipt.job?.stage!=='white'||receipt.job.inputId!==meta.inputId||
     evidence?.inputId!==meta.inputId||evidence.revision!==meta.revision||
     evidence.intake!==approval||evidence.model!==hash||hash!==samplePins.model)
    throw Error('样例版本或名单确认不匹配，已保留原场景');
  return new Set(['way/101','way/102'].map(id=>partAddress({
    parcelId:id,instanceId:['demo',id,id].map(encodeURIComponent).join('/'),
    assetId:id,partId:id+'/m1',surfaceId:'shell'
  })));
}
async function load(bytes,label,receipt=null){
  const view=new DataView(bytes);
  if(bytes.byteLength>48*1024*1024||view.getUint32(0,true)!==0x46546c67)throw Error('限 48 MB 内嵌式 GLB');
  const json=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,view.getUint32(12,true))));
  if([...(json.buffers??[]),...(json.images??[])].some(x=>x.uri))throw Error('请打包外部资源');
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
  const massKeys=sampleMassKeys(receipt,hash);
  const manager=new T.LoadingManager();
  manager.setURLModifier(url=>{if(!url.startsWith('blob:'))throw Error('外部资源未授权');return url;});
  const gltf=await new GLTFLoader(manager).parseAsync(bytes,'');
  try{mount(gltf.scene,indexParts(gltf,{massKeys}).parts,hash,label);}catch(e){release(gltf.scene);throw e;}
}
const labels=['地图导入','白模分析','几何编辑','着色','后处理'];
const names={width:'宽度倍率',height:'高度倍率',depth:'进深倍率',roughness:'粗糙度',metalness:'金属度',exposure:'曝光 EV',contrast:'对比度',saturation:'饱和度',styleMix:'画风强度',dof:'景深',focusDistance:'焦点',scattering:'散射'};
function choose(next){
  stage=next;
  for(const b of el('steps').children)b.setAttribute('aria-pressed',String(stage===b.id));
  el('prompt').value=skillURL(stage);
  el('roster').hidden=!['intake','white'].includes(stage);el('edit').hidden=!el('roster').hidden;
  el('part').parentElement.hidden=stage==='post';
  const panel=el('controls');panel.replaceChildren();
  const add=(name,field)=>{const l=document.createElement('label');l.append(name,field);panel.append(l);};
  if(stage==='post'){
    const select=document.createElement('select');select.id='style';
    const looks=['原始','膨胀派对','杂色手绘','噪点色面+手绘勾边','像素+色面+色边','电影化写实','赛璐璐+色面','波普网点','透明水彩'];
    styles.forEach((k,i)=>select.add(new Option(looks[i],k)));add('画风包',select);
  }
  if(stage==='shading'){
    const color=document.createElement('input');color.type='color';color.value='#b793d0';color.id='color';add('固有色',color);
  }
  for(const [key,[min,max,value]] of Object.entries(parameters(stage))){
    const field=document.createElement('input'),label=document.createElement('span');
    Object.assign(field,{type:'range',min,max,step:.01,id:key,value:value??(key==='roughness'?.67:0)});
    field.oninput=()=>label.textContent=names[key]+'　'+Number(field.value).toFixed(2);
    field.oninput();add(label,field);
  }
}
stages.forEach((s,i)=>{const b=document.createElement('button');b.textContent=labels[i];b.id=s;b.onclick=()=>choose(s);el('steps').append(b);});
el('names').textContent='公开样例 · '+meta.names.join('、');
el('yes').disabled=true;
el('prompt').oninput=()=>{
  const prompt=el('prompt').value;
  try{
    const s=resolveSkill({prompt});
    if(s!==stage){choose(s);el('prompt').value=prompt;}
    const colors=prompt.match(/#[0-9a-f]{6}\b/gi)||[];
    if(stage==='shading'&&colors.length===1)el('color').value=colors[0];
    msg('已识别工序。请核对目标与参数后运行。');
  }catch{msg('等待一个已登记的技能链接');}
};
async function run(link){
  if(running)return;running=true;
  try{
    const req=link?{prompt:el('prompt').value}:{stage};
    if(resolveSkill(req)!==stage)throw Error('请先选择与链接一致的工序再检查参数');
    const params=Object.fromEntries([...el('controls').querySelectorAll('input,select')].map(x=>[x.id,x.type==='range'?Number(x.value):x.value]));
    let result;
    if(['intake','white'].includes(stage)){
      if(stage==='white'&&(!approval||!el('yes').checked))throw Error('请先运行导入并确认建筑名单');
      msg('生成公开样例…');
      const response=await fetch('/sample',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...req,inputId:meta.inputId,approved:approval})});
      result=await response.json();if(!response.ok)throw Error(result.error);
      if(result.job.stage==='intake'){
        approval=result.result.evidence.intake;el('yes').disabled=false;el('yes').checked=false;
      }else{
        const model=await fetch('/sample.glb',{cache:'no-store'});
        if(!model.ok)throw Error('本机样例白模暂不可用');
        await load(await model.arrayBuffer(),'街区白模',result);
      }
    }else{
      result=await session.dispatch({...req,inputId:session.inputId,params,...(stage==='post'?{}:{target:el('part').value})});
    }
    el('receipt').textContent=JSON.stringify(result,null,2);
    msg((link?'链接':'按钮')+' · '+labels[stages.indexOf(result.job.stage)]+'已执行，候选待审');
  }catch(e){msg(e.message,true);}finally{running=false;}
}
el('apply').onclick=()=>run(false);el('link').onclick=()=>run(true);
el('undo').onclick=()=>{session.reset();msg('已恢复模型与后处理原值');};
el('shop').onclick=()=>{serial++;fixture();choose('shading');};
el('file').onchange=async e=>{
  const f=e.target.files[0];if(!f||running)return;const n=++serial;
  try{if(f.size>48*1024*1024)throw Error('文件过大');const bytes=await f.arrayBuffer();if(n===serial)await load(bytes,f.name);}
  catch(e){msg(e.message,true);}finally{e.target.value='';}
};
el('save').onclick=()=>{
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(session.snapshot(),null,2)],{type:'application/json'}));
  a.download='map-recipe.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
choose(stage);fixture();
