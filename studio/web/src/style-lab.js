import {project} from './project.js';
import {solarStage} from './solar-stage.js';
import {comparePass} from './solar-film.js?v=816a94801750';
import {semanticParts as registeredParts} from './semantic-parts.js';
import {createParkWater,parkWaterStyle} from './park-water.js';
import {shopCase,shopMap,shopBuildingMap,wallControls,loadShop,wallStyle} from './shop-wall.js';
import {createLookStudio} from './look-studio.js';
import {createMapCamera} from './map-camera.js';
import {createPost} from './post.js';
import {styleOptions,migrateStyle,validateStyle} from './style-channels.js?v=87d4edf73209';
import {disposeSampleTree} from './dispose.js';
import {createArchitecture,profiles} from './architecture.js';
import {handoffFile,takeFile} from './stage-handoff.js';
import {examples,testMaps,chosenMap,rememberMap,mapOptions,loadTestMap,visibleLayerHit,applyWorldDaylight} from './test-maps.js';
import {createAtmosphere,materialLightMapPlugin} from './lighting-weather.js';
import {createEditorPanel} from './editor-panel.js';
import {studioDocument,restoreDocument,writeDocument,defaultMaterial,defaultEnvironment,effectiveEnvironment,envBase} from './editor-settings.js';
import {distanceRenderer} from './immersive-distance.js';
import {stageTools,mergeStage} from './stage-tools.js';
import {reportArtFrame} from './art-frame.js';

const T=window.THREE,$=id=>document.getElementById(id),query=new URLSearchParams(location.search);
const embeddedPack=window.parent!==window&&query.has('embedded');
document.body.classList.toggle('embeddedPack',embeddedPack);
const onlyTool=Object.hasOwn(stageTools,query.get('tool'))?query.get('tool'):null;
import {prepareSemanticExtras} from './semantic-prep.js';
import {semanticPanel} from './semantic-panel.js';
let partEditor=null,solar=null,dryRun=null;
const solarUI=$('sunControls'),sunOn=$('sunOn'),sunMode=$('sunMode'),sunIntent=$('sunIntent');
sunOn.checked=query.get('solar')==='1';sunIntent.checked=query.get('intentPreview')==='1';
sunMode.value=['raw','tone','film'].includes(query.get('film'))?query.get('film'):'editor';
function clearSolar(){solar?.clear();dryRun?.restore();dryRun=null;}
function releaseSolar(){clearSolar();solar?.dispose();solar=null;}
function configureSolar(){
  const enabled=Boolean(solar&&sunOn.checked&&!original&&$('diagnostic').value==='color'&&activeRig==='environment');
  if(!enabled){if(solar?.read().active){clearSolar();atmosphere.refresh()}return false}
  // A temporary grey-model preview. Authored slot edits are always the last word.
  if(sunIntent.checked&&!dryRun){
    const recorded=new Set((record.semanticMaterials||[]).map(e=>e.key));
    dryRun=registeredParts(T,model);
    const entries=dryRun.rows().filter(r=>r.usable&&r.knownIntent&&!recorded.has(r.key))
      .map(r=>({key:r.key,binding:dryRun.signature('shader',r.key),value:{intent:true}}));
    dryRun.apply([],entries);
  }
  if(solar.sync(true))atmosphere.refresh();
  return true;
}
function switchSolar(event){
  if(!solar)return;
  const dest=new URL(location.href);
  for(const [id,v] of [['solar',sunOn.checked?'1':''],['intentPreview',sunIntent.checked?'1':''],['film',sunMode.value==='editor'?'':sunMode.value]]){
    if(v)dest.searchParams.set(id,v);else dest.searchParams.delete(id);
  }
  history.replaceState(null,'',dest);
  if(original)showOriginal(false);
  post.resetHistory();
  if(event?.target===sunMode){invalidate();return;}
  paint(arch.entities);applyLighting();
}
sunOn.onchange=sunMode.onchange=sunIntent.onchange=switchSolar;
const geometryMaterials=new WeakMap();
let demo=null;
const seasons=['春','夏','秋','冬'];
function previewEnv(hour=null){
  return hour===null?record.env:{...record.env,base:{...record.env.base,hour}};
}
function demoValues(now){
  const elapsed=Math.max(0,now-demo.start)/1000;
  const hour=(demo.hour+24*elapsed/180)%24,seasonPhase=(elapsed%360)/360;
  return {hour,seasonPhase};
}
function stopDemo(){
  demo=null;$('demoClock').setAttribute('aria-pressed','false');$('demoTime').hidden=true;$('demoClock').textContent='效果展示';
}
$('demoClock').onclick=()=>{
  if(!record)return;
  if(demo){stopDemo();applyLighting();return;}
  if(original)showOriginal(false);
  demo={start:performance.now(),hour:effectiveEnvironment(previewEnv()).hour,last:-Infinity};
  $('demoClock').setAttribute('aria-pressed','true');$('demoClock').textContent='停止展示';$('demoTime').hidden=false;invalidate();
};
let stageBaseline=null,currentFile=null,initialPose=null;
mapOptions($('sample'));
if(onlyTool){document.title=stageTools[onlyTool].title+'工具';document.querySelector('.brand h1').textContent=document.title;}
const artCode=query.get('art'),artPreview=['soft','reign','marvel','accent','pokemon','verse','letter','lowpoly'].includes(artCode);
const artStages=new Set((query.get('stages')??'geometry,shader,post').split(','));
const distanceArt=distanceRenderer(T),sourceMaterials=new WeakMap(),layerMaterials=new WeakMap();
const renderer=new T.WebGLRenderer({canvas:$('view'),antialias:true,preserveDrawingBuffer:query.has('artRun'),powerPreference:'high-performance'});
renderer.domElement.addEventListener('webglcontextrestored',()=>{post.resetHistory?.();invalidate();});
renderer.outputColorSpace=T.SRGBColorSpace;
const post=createPost(T,renderer),scene=new T.Scene();
scene.background=new T.Color('#d5dfe0');
const originalLights=new T.Group(),key=new T.DirectionalLight('#fff3e2',2.45);key.position.set(-4,7,5);
originalLights.add(key,new T.HemisphereLight('#fffcf6','#a6aba6',1.65));scene.add(originalLights);
const studio=createLookStudio(T,renderer,scene);
const atmosphere=createAtmosphere(T,renderer,scene);
const editKey='env-art.scene-edit.v1.'+artCode;
function loadDocument(){
  if(!artPreview||query.get('map')===shopMap)return restoreDocument();
  if(!query.has('artRun'))try{return studioDocument(JSON.parse(localStorage.getItem(editKey)||'{}'));}catch{}
  return studioDocument();
}
let doc=loadDocument(),record=null,model=null,arch=null,serial=0,pending=0,frames=0,original=false,sceneKey='';
let capturing=false,parkWater=null,waterTimer=0;
let sceneDraws={calls:0,triangles:0};
let materialClose=false,sceneRequest=null;
let panel,activeRig='',saveTimer=0,boundsSphere=new T.Sphere(),brushWorldUnit=1;
let paintSubject=null,currentEnv={},styleSettings={},queryLook=migrateStyle(query.get('look'));
const eye=new T.Vector3(),rig=createMapCamera(T,invalidate);
$('illumination').value=query.get('studio')==='1'?'studio':'source';
function save(defaultId){clearTimeout(saveTimer);if(query.has('artRun'))return true;try{if(onlyTool&&record){
    const separateArt=artPreview&&!shopCase(model);
    const latest=separateArt?loadDocument():restoreDocument();
    if(typeof defaultId==='string'&&doc.defaults[defaultId]){
      const current=doc.defaults[defaultId],prior=latest.defaults[defaultId]??{...defaultMaterial(latest,defaultId),env:defaultEnvironment(latest,defaultId)};
      const wrap=d=>({style:defaultId,entities:{center:d},env:d.env,recipeLight:d.values.light,lightAnchor:null});
      const merged=mergeStage(onlyTool,wrap(prior),wrap(current));
      latest.defaults[defaultId]={...merged.entities.center,env:merged.env,lookCenters:onlyTool==='post'?current.lookCenters:prior.lookCenters};
    }
    latest.scenes[sceneKey]=mergeStage(onlyTool,latest.scenes[sceneKey]||record,record);latest.lastSample=doc.lastSample;
    if(separateArt)localStorage.setItem(editKey,JSON.stringify(latest));else writeDocument(latest);
  }else if(artPreview)localStorage.setItem(editKey,JSON.stringify(doc));else writeDocument(doc);return true;}catch{panel?.notice('浏览器存储不可用；可导出 JSON 保存本次调节。');return false;}}
function queueSave(){clearTimeout(saveTimer);saveTimer=setTimeout(save,250);}
function resize(){
  if(capturing)return;
  const width=Math.max(1,$('view').clientWidth),height=Math.max(1,$('view').clientHeight);
  const ratio=materialClose?Math.min(Math.max(devicePixelRatio,2),2.5,Math.sqrt(5200000/(width*height))):Math.min(devicePixelRatio,1.65,Math.sqrt(1900000/(width*height)));
  renderer.setPixelRatio(ratio);
  renderer.setSize(width,height,false);rig.resize(width,height);post.resetHistory?.();
  if(shopCase(model))$('shopResolution').textContent=(materialClose?'近看':'全景')+' · 渲染 '+renderer.domElement.width+' × '+renderer.domElement.height;
}
function invalidate(){if(!capturing&&!pending)pending=requestAnimationFrame(drawFrame);}
function waterChoice(){return parkWaterStyle(record?.parkWaterMode??model?.userData.ringWorld?.parkWaterDefault);}
function drawFrame(time,shotCamera=null){
  if(capturing&&!shotCamera)return;
  pending=0;if(!model||!record)return;
  if(demo&&!shotCamera&&time-demo.last>=100){
    demo.last=time;applyLighting(time);
    const minutes=Math.floor(currentEnv.hour*60);
    $('demoTime').textContent=seasons[Math.floor(currentEnv.seasonPhase*4)]+' · '+String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
  }
  const camera=shotCamera??rig.camera;
  if(activeRig==='environment')atmosphere.tick(time/1000);
  const z=-eye.copy(boundsSphere.center).applyMatrix4(camera.matrixWorldInverse).z;
  const span=[Math.max(camera.near,z-boundsSphere.radius),Math.max(camera.near+.001,z+boundsSphere.radius)];
  const distanceBlur=distanceArt.update(record.style,!original&&camera.isPerspectiveCamera&&$('diagnostic').value==='color',artStages);
  let effects=original||(artPreview&&!artStages.has('post'))?{}:{...styleSettings,distanceBlur};
  if(solar?.read().active&&!original&&$('diagnostic').value==='color'){
    effects=comparePass({...effects,solarStage:true},sunMode.value);
  }
  const review=shopCase(model);
  if(review){
    const view=$('shopView').value||'lit',scopeMask=review.maskTexture(renderer,scene,camera);
    const values=!original&&onlyTool==='post'&&view==='lit'?effects:{};
    const nativeReference=view==='lit'?
      review.nativeReference(renderer,scene,camera):null;
    const showScope=view==='coverage';
    review.withView(scene,showScope?'lit':view,()=>post.render(scene,camera,values,span,{subject:review.wall.mesh,scopeMask,nativeReference,showScope,time:time/1000}));
  }else{
    const styleSky=activeRig==='environment'&&atmosphere.renderSky(camera,rig.mode,!original&&$('diagnostic').value==='color');
    const draw=()=>post.render(scene,camera,effects,span,{subject:paintSubject,isolatedStage:true,styleSky,mapView:rig.mode,time:time/1000});
    if(parkWater?.count){
      const choice=waterChoice();
      const diagnostic=shotCamera?'lit':$('parkWaterDiagnostic').value;
      parkWater.render(camera,{choice,mapView:rig.mode,styleOf:node=>{const e=arch.pick(node);return geometryMaterials.get(e)??record.entities[e?.id]?.style??record.style;},
        sourcePreview:node=>geometryMaterials.get(arch.pick(node))==='none',
        enabled:!original&&$('diagnostic').value==='color'&&(!artPreview||artStages.has('shader')),
        seconds:shotCamera||$('parkWaterPlay').checked?time/1000:1.5,diagnostic},draw);
      if(!shotCamera){
        $('parkWaterMode').value=choice;
        $('parkWaterStatus').textContent=parkWater.count+' 个独立液面 · 当前机位 '+parkWater.read().filter(r=>r.passes>0).length+' 个液面运行水材'+(parkWater.supported?'':' · 当前设备使用原材质')+(parkWater.missing.length?' · 缺少液面 '+parkWater.missing.join('、'):'');
      }
    }else draw();
  }
  sceneDraws={calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};
  if(!shotCamera)$('nameVisibility').hidden=!arch.hasLabels;
  if(!shotCamera)arch.renderLabels(renderer,camera,$('showNames').checked&&!original&&$('diagnostic').value==='color'&&(!review||$('shopView').value==='lit')&&(!artPreview||artStages.has('shader')));
  frames++;
  const r=post.read();
  if(solar?.read().active&&!original)$('liveStyle').dataset.solar='V1.2 · '+(sunIntent.checked?'登记材料预览':'太阳光')+' · '+sunMode.selectedOptions[0].textContent;
  else delete $('liveStyle').dataset.solar;
  $('renderInfo').textContent='Three.js r'+T.REVISION+' · '+(r.active?(r.inputs??[]).join(' + ')+' · 后期':'直接渲染');
  clearTimeout(waterTimer);
  if(!document.hidden&&!capturing){
    if((activeRig==='environment'&&atmosphere.active)||r.cameraMotion)invalidate();
    else if(demo||parkWater?.active&&$('parkWaterPlay').checked)waterTimer=setTimeout(invalidate,demo?100:40);
  }
}
$('showNames').onchange=invalidate;
$('captureStart').onclick=async()=>{
  const prompt=$('capturePrompt').value.trim(),status=$('captureStatus'),dialog=$('captureDialog');
  if(!prompt){status.textContent='请填写场景描述。';$('capturePrompt').focus();return;}
  if(capturing||!model||!onlyTool||model.userData.boardSize)return;
  if(rig.read().projectionMix!==null||$('diagnostic').value!=='color'||shopCase(model)&&$('shopView').value!=='lit'){
    status.textContent='请在机位稳定后切到受光画面进行采集。';return;
  }
  const controller=new AbortController();
  $('captureCancel').onclick=()=>controller.abort();dialog.oncancel=e=>{e.preventDefault();controller.abort();};
  try{
    dialog.showModal();$('captureProgress').textContent='正在准备同机位采集…';capturing=true;
    cancelAnimationFrame(pending);pending=0;post.resetHistory();
    const {captureClip}=await import('./real-render-capture.js');
    const map=model.userData.testMapId??sceneKey;
    const pan=$('captureMove').value==='pan'?Math.min(boundsSphere.radius*.12,rig.camera.position.distanceTo(new T.Vector3().fromArray(rig.read().look))*.14):0;
    const blob=await captureClip({T,renderer,scene,root:model,sourceOf:m=>sourceMaterials.get(m)??m.material,view:rig.camera,
      draw:(t,c)=>drawFrame(t*1000,c),prompt,pan,stage:onlyTool,map,sha256:model.userData.ringWorld?.sha256??shopCase(model)?.hash??(sceneKey.startsWith('glb-')?sceneKey.slice(4):null),
      look:{original,style:record.style,values:styleSettings},signal:controller.signal,progress:(i,n)=>{$('captureProgress').textContent='正在采集 '+i+' / '+n+' 帧';}});
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=map+'-'+onlyTool+'-39f.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
    status.textContent='已导出 39 对帧与同机位矩阵。';
  }catch(e){status.textContent=e.name==='AbortError'?'已取消采集。':e.message;}
  finally{capturing=false;if(dialog.open)dialog.close();post.resetHistory();resize();invalidate();}
};
function applyLighting(now=performance.now()){
  if(!record)return;
  const simulated=demo?demoValues(now):null;
  currentEnv=effectiveEnvironment(previewEnv(simulated?.hour??null));
  if(simulated)Object.assign(currentEnv,simulated);
  if(shopCase(model)){
    if(activeRig==='studio')studio.setEnabled(false);
    originalLights.visible=false;activeRig='environment';atmosphere.setEnabled(true);
    atmosphere.apply(demo?currentEnv:{...envBase,weather:'clear'});styleSettings={...record.env.look,...currentEnv,brushWorldUnit};
    invalidate();return;
  }
  const multiplier=record.recipeLight??defaultMaterial(doc,record.style).values.light??1;
  styleSettings={...record.env.look,...currentEnv,brushWorldUnit};
  const lightRig=!demo&&$('illumination').value==='studio'?'studio':original?'original':'environment';
  if(activeRig!==lightRig){
    if(activeRig==='studio')studio.setEnabled(false);
    atmosphere.setEnabled(lightRig==='environment');
    originalLights.visible=lightRig==='original';
    if(lightRig==='studio')studio.setEnabled(true);
    activeRig=lightRig;
  }
  const useSolar=configureSolar();
  if(lightRig==='environment')atmosphere.apply({...currentEnv,solarStage:useSolar,
    skyStyle:artPreview&&!artStages.has('shader')?'none':(record.skyPreset??record.style),
    keyIntensity:currentEnv.keyIntensity*multiplier/(model?.userData.boardSize?(profiles[record.style]?.values.light||1):1)});
  if(useSolar)solar.light();
  if(solar){
    const details=solar.read();
    sunMode.disabled=sunIntent.disabled=!sunOn.checked;
    $('sunReport').textContent=useSolar?'V1.2 · '+details.normal+' 个细节槽 · '+details.reflecting+' 个反射槽'+(details.ground?' · 接影地坪':' · 原场地'):(sunOn.checked?'切至 B、场景光照和受光视图可看效果':'沿用原工具光照及画风');
  }
  if(model?.userData.boardSize){
    model.traverse(m=>{
      const source=m.userData.originalLayer,working=layerMaterials.get(m);
      if(source&&working)m.material=original||geometryMaterials.get(arch.pick(m))==='none'?source:working;
    });
  }
  invalidate();
}
function placeLights(){
  if(!record?.lightAnchor){atmosphere.setLightAnchor(null);return;}
  const box=new T.Box3(),ids=new Set(record.lightAnchor.ids);
  for(const e of arch.entities)if(ids.has(e.id))for(const mesh of e.members)box.expandByObject(mesh);
  if(box.isEmpty()){record.lightAnchor=null;atmosphere.setLightAnchor(null);return;}
  const s=box.getBoundingSphere(new T.Sphere());atmosphere.setLightAnchor(s.center,Math.max(.001,s.radius));
}
function paint(entities){
  clearSolar();partEditor?.beforePaint();
  paintArchitecture(entities);
  try {partEditor?.apply(original);}
  catch(error){panel?.notice('部件配方需要重新绑定 · '+error.message);throw error;}
}
function paintArchitecture(entities){
  if(!arch||!record)return;
  const review=shopCase(model);
  if(review){
    const saved=record.entities[review.wall.id].palette.MAT_wall;
    const automatic=review.resolved;
    const matchesAuto=automatic&&saved?.id===automatic.id&&saved?.hex===automatic.hex&&saved?.sha256===automatic.sha256&&saved?.source===automatic.source&&saved?.step===automatic.step;
    const applied=matchesAuto?automatic:review.allowed(saved)?review.config:null;
    for(const e of entities){
      const preview=geometryMaterials.get(e);
      const palette=!original&&preview!=='none'&&applied&&e.id===review.wall.id?{MAT_wall:applied}:{};
      const styleId=!original&&e.id===review.wall.id?wallStyle(preview??record.entities[e.id].style):'none';
      const params={rise:1,shoulder:0,lean:0,landmark:0};
      if(applied)Object.assign(params,{buildingSaturation:100,buildingHue:0,buildingLightness:0});
      arch.apply(e,styleId,params,palette);
    }
    const rgb='#'+review.wall.mesh.material.color.getHexString().toUpperCase();
    const styleId=wallStyle(record.entities[review.wall.id].style);$('shopStyle').value=styleId;
    $('shopTrialStatus').textContent=original?'原始主墙 '+rgb:'当前主墙 '+rgb+' · '+(styleId==='none'?'原材质':profiles[styleId].name)+(applied?' · HKIA '+applied.id+' '+applied.step:'');
    atmosphere.refresh();invalidate();return;
  }
  for(const e of entities){
    const saved=record.entities[e.id],preview=geometryMaterials.get(e);
    let item=saved;
    if(preview!==undefined&&(preview==='none'||preview!==saved.style)){
      const {rise,lean,landmark,shoulder}=saved.values;
      const material=preview==='none'?{values:{},palette:{}}:defaultMaterial(doc,preview);
      item={style:preview,values:{...material.values,rise,lean,landmark,shoulder},palette:material.palette};
    }
    const shape=artPreview&&!artStages.has('geometry')?{...item.values,rise:1,lean:0,landmark:0,shoulder:0}:item.values;
    if(original)arch.apply(e,'none',{},{});
    else if(preview===undefined&&model.userData.boardSize&&artPreview&&!artStages.has('shader')){
      const {rise,lean,landmark,shoulder}=shape;arch.apply(e,'none',{rise,lean,landmark,shoulder},{});
    }else arch.apply(e,item.style,shape,item.palette,saved.style);
    if(model.userData.boardSize)for(const m of e.members)layerMaterials.set(m,m.material);
  }
  if(artPreview){
    if(!artStages.has('shader'))model.traverse(mesh=>{if(!mesh.userData.originalLayer&&sourceMaterials.has(mesh)&&!geometryMaterials.has(arch.pick(mesh)))mesh.material=sourceMaterials.get(mesh);});
  }
  if(original&&model.userData.boardSize)model.traverse(m=>{if(m.userData.originalLayer)m.material=m.userData.originalLayer;});
  distanceArt.install(model);
  if($('diagnostic').value!=='color'&&!original)arch.setDiagnostic($('diagnostic').value);
  if(model.userData.ringWorld)applyWorldDaylight(model,!original&&$('worldDaylight').checked);
  if(record.lightAnchor)placeLights();
  if(activeRig==='environment')atmosphere.refresh();
  renderer.shadowMap.needsUpdate=true;
}
function setCompare(on){
  original=on;$('original').setAttribute('aria-pressed',String(on));$('styled').setAttribute('aria-pressed',String(!on));post.resetHistory?.();
}
function change(entities,materials){
  if(demo)stopDemo();
  if(onlyTool&&stageBaseline){record=doc.scenes[sceneKey]=mergeStage(onlyTool,stageBaseline,record);stageBaseline=structuredClone(record);}
  const wasOriginal=original;
  if(original)setCompare(false);
  if(wasOriginal||materials)paint(wasOriginal?arch.entities:entities);
  applyLighting();queueSave();
}
function showOriginal(on){
  if(on)stopDemo();
  if(!record)return;
  if(on!==original){if(on)arch?.setDiagnostic('color');setCompare(on);paint(arch?.entities??[]);applyLighting();panel?.refresh();}
}
$('original').onclick=()=>showOriginal(true);$('styled').onclick=()=>showOriginal(false);
$('illumination').onchange=()=>{stopDemo();applyLighting();panel.refresh();};
async function switchStage(next){
  if(!record||!save())return;
  const url=new URL(location.href);url.searchParams.delete('reviewView');url.searchParams.set('tool',next);url.searchParams.delete('artRun');
  try{
    if(model?.userData.testMapId){
      url.searchParams.set('map',model.userData.testMapId);
      for(const field of ['model','name','handoffFile','sample'])url.searchParams.delete(field);
    }else if(currentFile&&!url.searchParams.has('model')){await handoffFile(currentFile);url.searchParams.set('handoffFile','1');url.searchParams.delete('map');}
    const pose={...rig.read(),mode:rig.mode,key:sceneKey,materialClose};
    sessionStorage.setItem('env-art.next-view',JSON.stringify(pose));url.searchParams.set('resumeView','1');location.assign(url);
  }catch(err){panel.notice('阶段交接失败 · '+err.message);}
}
function previewMaterials(entities,id){
  for(const e of entities){
    if(id===null)geometryMaterials.delete(e);else geometryMaterials.set(e,id);
  }
  post.resetHistory();change(entities,true);
}
panel=createEditorPanel({previewId:e=>geometryMaterials.get(e),previewMaterials,switchStage,doc:()=>doc,scene:()=>record,arch:()=>arch,atmosphere:()=>atmosphere.read(),anchor:()=>{placeLights();applyLighting();queueSave();},save,change,diagnose:id=>{if(original)showOriginal(false);clearSolar();arch?.setDiagnostic(id);atmosphere.refresh();applyLighting();invalidate();}});
$('shopPNG').onclick=()=>{
  if(!shopCase(model))return;
  cancelAnimationFrame(pending);pending=0;drawFrame(performance.now());
  renderer.domElement.toBlob(blob=>{
    if(!blob){panel.notice('画面导出失败');return;}
    const url=URL.createObjectURL(blob),link=document.createElement('a');
    link.href=url;link.download='故宫文物修理中心-'+$('shopView').value+'.png';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  },'image/png');
};
function setMaterialClose(enabled){
  const review=shopCase(model);if(!review)return;
  materialClose=enabled;resize();
  if(enabled){
    const {pivot,distance}=review.focusPart(),eye=pivot.clone().add(new T.Vector3(.54,.36,1).normalize().multiplyScalar(distance));
    rig.restorePose({mode:'roam',position:eye.toArray(),look:pivot.toArray()});
    $('projection').value='roam';setProjection(false);
  }else{
    $('projection').value='iso';setProjection(false);rig.home();frameScene();
  }
  post.resetHistory();invalidate();
}
function rememberView(id){
  const url=new URL(location.href);if(id)url.searchParams.set('view',id);else url.searchParams.delete('view');
  history.replaceState(null,'',url);
}
function parkView(id){
  const views=model?.userData.ringWorld?.parkViews??[];
  const parcel=id.replace(/-detail$/,''),view=id==='park'?views[0]:views.find(v=>v.parcelId===parcel);
  const detail=id.endsWith('-detail')&&view?.detailEye;
  if(!view){panel?.notice('当前整图版本未提供这个公园的水岸机位。');return;}
  rig.restorePose({mode:'roam',position:detail?view.detailEye:view.eye,look:detail?view.detailLookAt:view.lookAt});
  $('projection').value='roam';setProjection(false);rememberView(view.parcelId+(detail?'-detail':''));invalidate();
}
$('parkView').onchange=e=>{if(e.target.value){parkView(e.target.value);e.target.value='';}};
$('parkShaderLink').onclick=()=>switchStage('shader');
$('parkWaterMode').onchange=e=>{
  if(!parkWater?.count||onlyTool!=='shader')return;
  record.parkWaterMode=parkWaterStyle(e.target.value);change([],false);
};
$('parkWaterDiagnostic').onchange=invalidate;$('parkWaterPlay').onchange=invalidate;
function financeView(){
  if(!model?.userData.ringWorld)return;
  // The GLB already places ring-p07 in world space. These eye and look positions are in metres.
  const focus=model.userData.ringWorld.focus;
  const valid=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
  const position=valid(focus?.eye)?focus.eye:[37,1.6,26],look=valid(focus?.lookAt)?focus.lookAt:[25,1.6,35];
  rig.restorePose({mode:'roam',position,look});
  $('projection').value='roam';setProjection(false);invalidate();
}
$('worldDaylight').onchange=()=>{
  if(!model?.userData.ringWorld)return;
  if(original)showOriginal(false);
  applyWorldDaylight(model,$('worldDaylight').checked);
  try{sessionStorage.setItem('env-art.daylight.'+model.userData.ringWorld.sha256,String($('worldDaylight').checked));}catch{}
  invalidate();
};
$('financeView').onclick=()=>{financeView();rememberView('finance');};
$('worldOverview').onclick=()=>{rememberView(null);$('projection').value='iso';setProjection(false);rig.home();frameScene();invalidate();};
function frameScene(){
  if(model?.userData.ringWorld&&rig.mode==='iso'){
    const [a,b]=model.userData.ringWorld.bounds,camera=rig.camera;
    const viewBox=new T.Box3(new T.Vector3(...a),new T.Vector3(...b)).applyMatrix4(camera.matrixWorldInverse);
    const size=viewBox.getSize(new T.Vector3()),aspect=camera.right/camera.top;
    rig.zoom(Math.max(size.y,size.x/aspect)/(1.84*camera.top));
  }else if(model?.userData.testMapId==='ring2')rig.zoom(.56);else if(shopCase(model))rig.zoom(.82);
}
function setProjection(animate=true,anchor=null){rig.setMode($('projection').value,animate===true,anchor,limitSightline);
  $('anchorView').disabled=!model||Boolean(model.userData.boardSize);
  $('anchorView').textContent=rig.mode==='roam'?'中心返回轴测':'中心切入 3D';post.resetHistory?.();
  if(model?.userData.hasParcelPlan)model.traverse(m=>{
    if(m.userData.parcelPlan)m.visible=rig.mode==='plan';
    else if(m.isMesh)m.visible=rig.mode!=='plan';
  });
  $('isoLeft').hidden=$('isoRight').hidden=rig.mode!=='iso';
  $('gesture').textContent=rig.mode==='iso'?'拖动平移 · Shift 拖动或右键拖动旋转 · 滚轮缩放':rig.mode==='roam'?'点选物件 · 拖动环视 · 方向键移动':'点选物件 · 拖动平移 · 滚轮缩放';$('navigation').hidden=rig.mode!=='roam';}
function visibleHit(hit){
  for(let node=hit.object;node;node=node.parent)if(!node.visible)return false;
  return visibleLayerHit(hit);
}
function limitSightline(anchor,offset){
  // Place the eye on the target side of any intervening facade.
  const distance=offset.length(),back=new T.Raycaster(anchor.clone().add(offset),offset.clone().normalize().negate(),0,distance-.025);
  const nearestToAnchor=back.intersectObject(model,true).filter(visibleHit).at(-1);
  return nearestToAnchor?Math.max(.1,distance-nearestToAnchor.distance-.12):distance;
}
function switchAtCenter(){
  if(!model||model.userData.boardSize)return;
  ray.setFromCamera(new T.Vector2(0,0),rig.camera);
  const hit=ray.intersectObject(model,true).find(visibleHit);
  const anchor=hit?.point??new T.Vector3().fromArray(rig.read().look);
  setProjection(true,anchor);rememberView(null);
}
$('anchorView').onclick=()=>{$('projection').value=rig.mode==='roam'?'iso':'roam';switchAtCenter();};
$('projection').onchange=()=>['iso','roam'].includes($('projection').value)&&!model?.userData.boardSize?switchAtCenter():setProjection(true);$('home').onclick=()=>{if(shopCase(model)&&materialClose){setMaterialClose(false);return;}rig.home();frameScene();post.resetHistory?.();};
$('isoLeft').onclick=()=>rig.rotate(-Math.PI/12);
$('isoRight').onclick=()=>rig.rotate(Math.PI/12);
const directions={left:[-1,0],right:[1,0],up:[0,1],down:[0,-1]};
for(const b of $('navigation').children)b.onclick=()=>rig.step(...directions[b.dataset.move]);
const canvas=$('view'),ray=new T.Raycaster();
window.gmtProbe=(x,y)=>{
  if(!model)return;
  const box=canvas.getBoundingClientRect(),r=new T.Raycaster();
  r.setFromCamera(new T.Vector2(2*(x-box.left)/box.width-1,1-2*(y-box.top)/box.height),rig.camera);
  for(const h of r.intersectObject(model,true)){
   const mesh=h.object;
   if(!mesh.isMesh||!mesh.visible||!visibleLayerHit(h))continue;
   const mat=Array.isArray(mesh.material)?mesh.material[h.face?.materialIndex??0]:mesh.material;
   return {key:mesh.uuid,label:arch.pick(mesh)?.name||mesh.name||mat?.name||'网格',role:[mesh.name,mat?.name,'面 '+h.faceIndex].filter(Boolean).join(' · ')};
  }
 };
function pick(e){
  if(!model)return;const r=canvas.getBoundingClientRect();
  ray.setFromCamera(new T.Vector2(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height),rig.camera);
  for(const h of ray.intersectObject(model,true)){if(!h.object.visible||!visibleLayerHit(h))continue;const entity=arch.pick(h.object)??arch.pick(h);if(entity){
    if(shopCase(model)){const part=$('shopPart');part.value=entity.id;part.onchange();}
    panel.pick(entity);partEditor?.pick(h);$('hit').textContent=entity.name+' · '+(h.object.name||'网格');return;}}
  $('hit').textContent='未点中物件';
}
let drag=null;canvas.oncontextmenu=e=>{if(rig.mode==='iso')e.preventDefault();};
canvas.onpointerdown=e=>{if(drag)return;drag={orbit:rig.mode==='iso'&&(e.shiftKey||e.button===2),id:e.pointerId,x:e.clientX,y:e.clientY,total:0};canvas.setPointerCapture(e.pointerId);canvas.focus();};
canvas.onpointermove=e=>{if(!drag||e.pointerId!==drag.id)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;drag.total+=Math.abs(dx)+Math.abs(dy);
  if(drag.total>=4){if(drag.orbit)rig.rotate(-dx*.008);else rig.drag(dx,dy);}};
canvas.onpointerup=e=>{if(drag?.id===e.pointerId){if(!drag.orbit&&drag.total<4)pick(e);drag=null;}};
canvas.onpointercancel=()=>drag=null;
canvas.addEventListener('wheel',e=>{e.preventDefault();rig.zoom(Math.exp(T.MathUtils.clamp(e.deltaY,-160,160)*.0015));},{passive:false});
canvas.onkeydown=e=>{const dir=directions[e.key.replace('Arrow','').toLowerCase()];
  if(dir){e.preventDefault();rig.step(...dir);}else if(e.key==='+'||e.key==='=')rig.zoom(.92);else if(e.key==='-')rig.zoom(1.09);
  else if(e.key.toLowerCase()==='a')showOriginal(true);else if(e.key.toLowerCase()==='b')showOriginal(false);
};
function inspectGLB(bytes){
  const v=new DataView(bytes);
  if(v.byteLength<20||v.getUint32(0,true)!==0x46546c67||v.getUint32(4,true)!==2||v.getUint32(8,true)!==v.byteLength||v.getUint32(16,true)!==0x4e4f534a)throw Error('请选择完整的 GLB 2.0 文件');
  const json=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,v.getUint32(12,true))));
  if([...(json.buffers??[]),...(json.images??[])].some(x=>x.uri&&!x.uri.startsWith('data:')))throw Error('请将外部纹理和缓冲嵌入 GLB');
  return json;
}
function release(root){
  shopCase(root)?.dispose();
  root.traverse(m=>m.userData.originalLayer?.dispose());
  const skeletons=new Set();root.traverse(o=>{if(o.skeleton)skeletons.add(o.skeleton);});
  for(const s of skeletons)s.dispose();disposeSampleTree(root);
}
function bindRecord(){
  stopDemo();
  for(const e of arch.entities)geometryMaterials.delete(e);
  const review=shopCase(model);
  const initial=review?'none':artPreview?artCode:model?.userData.testMapId==='ring2'?'soft':'none';
  if(review&&artPreview){const saved=restoreDocument().scenes[sceneKey];if(saved)doc.scenes[sceneKey]=saved;}
  record=doc.scenes[sceneKey]??={style:initial,entities:{},env:defaultEnvironment(doc,initial)};
  for(const e of arch.entities){
    if(!Object.hasOwn(record.entities,e.id))record.entities[e.id]=defaultMaterial(doc,record.style);
    else{const m=record.entities[e.id];m.values={...defaultMaterial(doc,m.style).values,...m.values};}
  }
  if(review?.resolved&&record.entities[review.wall.id].palette.MAT_wall===undefined)
    record.entities[review.wall.id].palette.MAT_wall=review.resolved;
  if(Object.hasOwn(styleOptions,queryLook)){record.env.look.style=queryLook;queryLook=null;}
  if(onlyTool)stageBaseline=structuredClone(record);
}
async function loadModel(id,file=null,linked=false){
  if(model&&record)save();
  sceneRequest?.abort();sceneRequest=new AbortController();
  const request=++serial,options={signal:sceneRequest.signal,onProgress:message=>{if(request===serial)$('load').textContent=message;}};
  $('load').textContent='正在载入场景…';$('load').hidden=false;let next=null,swapped=false;
  window.dispatchEvent(new Event('scene-loading'));
  try{
    let name,key;
    if(Object.hasOwn(testMaps,id)){next=await loadTestMap(T,id,[materialLightMapPlugin],options);name=testMaps[id].name;next.userData.testMapId=id;
      key=next.userData.semanticModelHash?'glb-'+next.userData.semanticModelHash:id;}
    else{
      if(file?.size>96*1024*1024)throw Error('仅支持 96 MB 内嵌 GLB');
      const bytes=file?await file.arrayBuffer():await fetch('assets/postbox.glb').then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.arrayBuffer();});
      if(bytes.byteLength>96*1024*1024)throw Error('仅支持 96 MB 内嵌 GLB');
      const sourceHeader=inspectGLB(bytes);
      key=file?'glb-'+Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join(''):'postbox';

      if(request!==serial)return;
      const admitted=file&&project.reviewedModels.includes(key);
      next=admitted?await loadShop(T,[materialLightMapPlugin],bytes):await window.decodeAssetBytes(bytes,[materialLightMapPlugin]);name=file?.name??'搪瓷邮筒';
      if(sourceHeader)next.userData.semanticUnits=sourceHeader.extras?.units?.horizontal==='U'?'U':'m';
    }
    if(request!==serial)return;
    const bounds=new T.Box3().setFromObject(next,!Object.hasOwn(testMaps,id)),sphere=bounds.getBoundingSphere(new T.Sphere());
    let count=0;next.traverse(o=>{if(o.isMesh&&!o.userData.parcelPlan)count++;});
    if(!count||!Number.isFinite(sphere.radius)||sphere.radius<=0)throw Error('模型没有可显示的几何范围');
    releaseSolar();studio.setEnabled(false);atmosphere.setEnabled(false);activeRig='';originalLights.visible=false;
    partEditor?.dispose();partEditor=null;
    if(model){parkWater?.dispose();parkWater=null;arch.dispose();scene.remove(model);release(model);}
    record=null;arch=null;swapped=true;model=next;next=null;scene.add(model);
    parkWater=model.userData.ringWorld?createParkWater(T,renderer,scene,model):null;
    if(model.userData.boardSize)model.traverse(m=>{if(m.userData.originalLayer)m.userData.bakedDayGain=atmosphere.bakedDayGain;});
    prepareSemanticExtras(model);
    model.traverse(m=>{if(m.isMesh)sourceMaterials.set(m,m.material);});arch=createArchitecture(T,model,shopCase(model)?.annotationBounds);sceneKey=key;
    $('realCapture').hidden=!onlyTool||Boolean(model.userData.boardSize);
    $('capturePrompt').value=name;
    $('captureStatus').textContent='';
    // A map's beauty depth covers the entire built scene, including streets and paving.
    // Dedicated object reviews keep their own foreground mask.
    paintSubject=model.userData.testMapId?null:model;
    rig.setBoard(model.userData.boardSize,Boolean(model.userData.ringWorld));const flat=Boolean(model.userData.boardSize);
    $('projection').querySelector('[value="roam"]').disabled=flat;$('projection').options[0].textContent=flat?'2.5D 分层地图':model.userData.ringWorld?'实体整图 · 等距轴测':'2.5D 等距轴测';
    if(flat&&$('projection').value==='roam')$('projection').value='iso';setProjection(false);
    bindRecord();setCompare(false);
    partEditor=semanticPanel(T,model,{stage:onlyTool,key:()=>sceneKey,record:()=>record,changed:()=>change(arch.entities,true),
      entity:mesh=>arch.pick(mesh),entities:()=>arch.entities,renderer,scene,camera:()=>rig.camera,draw:(camera=rig.camera,time=performance.now())=>drawFrame(time,camera)});
    const review=shopCase(model);materialClose=false;
    // Do not cover production terrain, baked image boards or the restricted wall-inspection mask.
    const supported=onlyTool&&!review&&!model.userData.boardSize&&!model.userData.ringWorld;
    if(supported)$('sideScroll').prepend(solarUI);
    solarUI.hidden=!supported;
    if(supported)solar=solarStage(T,renderer,scene,model,{ground:id==='gray-shop'||id==='local'||id==='postbox'});
    resize();
    document.body.dataset.shopStage=onlyTool||'shader';
    wallControls(review,onlyTool||'shader',(action,entry)=>{
      if(action==='view'){invalidate();return;}
      if(shopCase(model)!==review)return;
      if(action==='close'||action==='overview'){setMaterialClose(action==='close');return;}
      if(action==='style'){record.entities[review.wall.id].style=wallStyle(entry);change(arch.entities,true);return;}
      const palette=record.entities[review.wall.id].palette;
      if(entry)palette.MAT_wall=entry;else delete palette.MAT_wall;
      change(arch.entities,true);
    });
    const shopDestination=id===shopBuildingMap?shopMap:shopBuildingMap;
    const shopURL=new URL(location.href);
    for(const key of ['resumeView','reviewView','model','sample','handoffFile','view','artRun','inspect'])shopURL.searchParams.delete(key);
    shopURL.searchParams.set('map',shopDestination);shopURL.searchParams.set('tool','shader');
    $('shopLink').href=shopURL.href;
    $('shopLink').textContent=id===shopBuildingMap?'主墙专项试色':id===shopMap?'整栋着色':'打开商店模型';
    $('shopLink').hidden=![shopMap,shopBuildingMap].includes(id);
    $('financeView').hidden=$('worldOverview').hidden=!model.userData.ringWorld;
    const parkViews=model.userData.ringWorld?.parkViews??[];
    $('parkViewLabel').hidden=!parkViews.length;
    $('parkView').replaceChildren(new Option('选择机位',''),...parkViews.flatMap(v=>[new Option(v.name,v.parcelId),...(v.detailEye?[new Option(v.name+' · 水面近景',v.parcelId+'-detail')]:[])]));
    $('parkWaterControls').hidden=(!parkWater?.count&&!parkViews.length)||onlyTool!=='shader';
    $('parkWaterStatus').textContent=parkViews.length&&!parkWater?.count?'这版地图已有机位，尚缺带角色标记的独立液面。':'';
    $('parkShaderLink').hidden=onlyTool==='shader'||!parkWater?.count;
    $('parkWaterMode').disabled=onlyTool!=='shader'||!parkWater?.count||!parkWater.supported;$('parkWaterDiagnostic').value='lit';$('parkWaterPlay').checked=false;
    $('worldLightLabel').hidden=onlyTool!=='shader'||!model.userData.ringWorld?.daylightMaterials;
    $('worldDaylight').checked=true;
    if(model.userData.ringWorld)try{$('worldDaylight').checked=sessionStorage.getItem('env-art.daylight.'+model.userData.ringWorld.sha256)!=='false';}catch{}$('diagnostic').value='color';boundsSphere.copy(sphere);
    studio.fit(model,bounds);atmosphere.fit(sphere.center,sphere.radius,Boolean(model.userData.ringWorld));placeLights();brushWorldUnit=Math.max(.00001,sphere.radius*.025);
    const local=$('sample').querySelector('[value="local"]');local?.remove();if(file)$('sample').add(new Option(name,'local'));
    if(['postbox'].includes(id)&&![...$('sample').options].some(o=>o.value===id))$('sample').add(new Option(name,id));
    currentFile=file;
    if(Object.hasOwn(examples,id)){
      const u=new URL(location.href);
      for(const field of ['map','model','name','handoffFile','resumeView'])u.searchParams.delete(field);
      u.searchParams.set('sample',id);history.replaceState(null,'',u);
      document.getElementById('galleryLink').href='map-art.html?sample='+id;
    }
    if(Object.hasOwn(testMaps,id)){
      const url=new URL(location.href);url.searchParams.set('map',id);for(const k of ['model','name','handoffFile','sample','resumeView'])url.searchParams.delete(k);history.replaceState(null,'',url);
      document.getElementById('galleryLink').href='map-art.html?map='+id;
    }
    if(file){
      const u=new URL(location.href);for(const k of ['map','sample','resumeView'])u.searchParams.delete(k);
      try{await handoffFile(file);u.searchParams.set('handoffFile','1');}catch{u.searchParams.delete('handoffFile');}
      if(!linked){u.searchParams.delete('model');u.searchParams.delete('name');}
      history.replaceState(null,'',u);
    }
    $('sample').value=id;doc.lastSample=id==='local'?'':id;$('modelName').textContent=name;$('meshCount').textContent=model.userData.ringWorld?'155 × 55 米 · '+count+' 个实体网格':flat?(count-1)+' 个可见物件图层 · 平面缩放与调色':count+' 个网格';$('hit').textContent='';
    panel.notice('');paint(arch.entities);applyLighting();rig.frame(sphere.center,sphere.radius);frameScene();
    if(initialPose?.key===sceneKey){materialClose=Boolean(review&&initialPose.materialClose);resize();rig.restorePose(initialPose);$('projection').value=rig.mode;setProjection(false);}else if(review&&query.get('inspect')==='1')setMaterialClose(true);
    else if(model.userData.ringWorld){
      const view=new URL(location.href).searchParams.get('view');
      if(['street','finance'].includes(view))financeView();
      else if(view==='park'||view?.startsWith('ring-p'))parkView(view);
    }
    initialPose=null;
    cancelAnimationFrame(pending);pending=0;drawFrame(performance.now());
    panel.reset();queueSave();
    if(artPreview){
      if(!Object.hasOwn(testMaps,id)&&((query.has('artRun')&&artCode!=='letter')||query.get('view')==='street')){$('projection').value='roam';setProjection(false);}
      reportArtFrame(canvas,artCode,()=>drawFrame(performance.now()));
    }
  }catch(error){if(request===serial){
    const message='载入失败 · '+(error.message||error.target?.currentSrc||'地图资源读取失败');
    if(Object.hasOwn(testMaps,id))$('retryLoad').onclick=()=>{
      const dest=new URL(location.href);dest.searchParams.set('map',id);
      for(const field of ['model','name','handoffFile','resumeView'])dest.searchParams.delete(field);
      location.assign(dest);
    };
    panel.notice(message);console.error(error);
    if(swapped){
      cancelAnimationFrame(pending);pending=0;parkWater?.dispose();parkWater=null;arch?.dispose();arch=null;record=null;
      scene.remove(model);release(model);model=null;sceneKey='';paintSubject=null;
    }
    if(model)$('sample').value=model.userData.testMapId??(sceneKey.startsWith('glb-')?'local':sceneKey);
    else{$('modelName').textContent='地图未载入';$('renderInfo').textContent='';$('meshCount').textContent='';}
    window.dispatchEvent(new CustomEvent('scene-load-failed',{detail:message}));
  }}
  finally{if(next)release(next);if(request===serial)$('load').hidden=true;}
}
$('openModel').onclick=()=>$('modelFile').click();$('modelFile').onchange=e=>{const f=e.target.files[0];if(f)loadModel('local',f);e.target.value='';};
$('sample').onchange=e=>{if(e.target.value!=='local'){const id=e.target.value;loadModel(id).then(()=>{if(model?.userData.testMapId===id||sceneKey===id)rememberMap(id);});}};
$('writePreset').onclick=()=>{
  if(!record)return;const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(onlyTool?window.styleLab.stage():{format:'env-art.studio',version:2,sceneKey,document:doc},null,2)],{type:'application/json'}));
  a.href=url;a.download='street-studio-'+record.style+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
$('readPreset').onclick=()=>$('presetFile').click();
$('presetFile').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  try{
    const p=JSON.parse(await f.text());
    if(onlyTool&&p.schema!=='env-art.stage/1'&&!(onlyTool==='post'&&p.format==='env-art.post'))throw Error('请选择当前阶段导出的配方');
    if(p.schema==='env-art.stage/1'){
      const review=shopCase(model),fileKey=review&&'glb-'+review.hash;
      const sameModel=p.sceneKey===sceneKey||Boolean(review&&(p.sceneKey===fileKey||p.sceneKey===shopMap&&review.hash===review.wallBaselineSHA));
      if(!Object.hasOwn(stageTools,p.stage)||onlyTool&&p.stage!==onlyTool||!sameModel)throw Error('请打开相同模型与对应阶段');
      const candidate=structuredClone(record);
      if(review&&p.stage==='shader'){
        const current=p.changes?.entities?.[review.wall.id]?.palette,legacy=p.changes?.entities?.model?.palette;
        if(!current&&!legacy)throw Error('配方缺少受控主墙绑定');
        const entry=current?current.MAT_wall:legacy['material:MAT_wall'];
        if(entry&&!review.allowed(entry))throw Error('主墙色板版本或槽位不匹配');
        candidate.entities[review.wall.id].style=wallStyle(current?p.changes.entities[review.wall.id].style:'none');
        candidate.entities[review.wall.id].palette=entry?{MAT_wall:await review.trial()}:{};
      }else stageTools[p.stage].apply(candidate,p.changes);
      const checked=studioDocument({scenes:{[sceneKey]:candidate}}).scenes[sceneKey];
      if(!checked)throw Error('参数无效');
      partEditor?.validateRecord(checked);
      record=doc.scenes[sceneKey]=mergeStage(p.stage,record,checked);bindRecord();
    }else if(p.format==='env-art.post'&&p.version===1&&p.values&&typeof p.values==='object'&&!Array.isArray(p.values))record.env.look=validateStyle(p.values);
    else if(p.format==='env-art.studio'&&p.version===2&&p.document&&p.document.scenes?.[p.sceneKey]){
      const next=studioDocument(p.document);doc.defaults={...doc.defaults,...next.defaults};doc.scenes={...doc.scenes,...next.scenes};
      if(Object.hasOwn(testMaps,p.sceneKey)||p.sceneKey==='postbox'){await loadModel(p.sceneKey);}
      else bindRecord();
      if(p.sceneKey!==sceneKey)panel.notice('已导入；打开同一 GLB 后将按文件指纹绑定。');
    }else throw Error('请选择风格台工程或 v1 后处理预设');
    change(arch.entities,true);panel.refresh();if(!p.sceneKey||p.sceneKey===sceneKey)panel.notice('已读入 '+f.name);
  }catch(err){panel.notice(err.message);}finally{e.target.value='';}
};
new ResizeObserver(resize).observe($('viewport'));document.addEventListener('visibilitychange',()=>{if(!document.hidden){post.resetHistory?.();invalidate();}});
resize();
async function loadInitial(){
  if(query.has('resumeView')){
    try{initialPose=JSON.parse(sessionStorage.getItem('env-art.next-view'));sessionStorage.removeItem('env-art.next-view');}catch{}
  }
  const modelURL=query.get('model');
  if(query.has('handoffFile')){await loadModel('local',await takeFile());return;}
  if((artPreview||onlyTool)&&modelURL){
    const url=new URL(modelURL);
    if(url.protocol!=='blob:'||url.origin!==location.origin)throw Error('请选择本机 GLB');
    const response=await fetch(url);if(!response.ok)throw Error('请重新选择本机 GLB');
    await loadModel('local',new File([await response.blob()],query.get('name')||'本机模型.glb'),true);
  }else {
    const id=chosenMap(onlyTool,query);
    if(id==='asset'||query.has('open')&&!query.has('map')&&!query.has('sample')){
      $('load').hidden=true;
      if(embeddedPack)return;
      const panel=document.createElement('dialog');
      panel.style.cssText='padding:26px;max-width:min(400px,80vw);border:1px solid #cdd8e0;border-radius:12px;color:#172d43';
      panel.innerHTML='<strong>选择要调试的建筑</strong><p>请使用内嵌贴图的 GLB 文件。可调整的部件由模型绑定决定。</p><button type="button">从本机选择 GLB</button> <a href="hub.html">返回专业工具</a>';
      document.body.append(panel);panel.querySelector('button').onclick=()=>$('modelFile').click();
      panel.oncancel=e=>e.preventDefault();
      window.addEventListener('scene-loading',()=>{panel.close();panel.remove()},{once:true});panel.showModal();
      return;
    }
    await loadModel(id);
  }
}
loadInitial().catch(e=>{panel.notice(e.message);window.dispatchEvent(new CustomEvent('scene-load-failed',{detail:e.message}));});
window.styleLab={solar:()=>solar?.read()??null,get semantic(){return partEditor;},parkWater:()=>({supported:parkWater?.supported??false,missing:parkWater?.missing??[],choice:waterChoice(),explicit:record?.parkWaterMode??null,mapDefault:model?.userData.ringWorld?.parkWaterDefault??null,surfaces:parkWater?.read()??[]}),labels:()=>arch?.readLabels()??[],world:()=>model?.userData.ringWorld?{...model.userData.ringWorld,stage:onlyTool,mapId:model.userData.testMapId,
  frameCount:frames,camera:rig.read(),drawCalls:sceneDraws.calls,trianglesDrawn:sceneDraws.triangles}:null,parts:()=>shopCase(model)?.info()??null,stage:()=>onlyTool&&record?{schema:'env-art.stage/1',stage:onlyTool,sceneKey,changes:structuredClone(stageTools[onlyTool].extract(record))}:null,read:()=>({frames,model:$('modelName').textContent,camera:rig.camera.type,...rig.read(),selection:panel.read(),lighting:studio.read(),atmosphere:atmosphere.read(),
  world:model?.userData.ringWorld??null,mapId:model?.userData.testMapId??null,original,preset:{format:'env-art.post',version:1,values:{...record?.env.look}},sceneKey,sceneStyle:record?.style,environment:currentEnv,entities:arch?.entities.map(e=>({id:e.id,name:e.name,category:e.category,...arch.read(e)})),post:post.read(),memory:{...renderer.info.memory}})};
window.addEventListener('pagehide',event=>{if(event.persisted)return;clearTimeout(waterTimer);save();releaseSolar();partEditor?.dispose();partEditor=null;++serial;sceneRequest?.abort();cancelAnimationFrame(pending);studio.dispose();atmosphere.dispose();post.dispose();parkWater?.dispose();arch?.dispose();if(model){scene.remove(model);release(model);model=null;}renderer.dispose();});
