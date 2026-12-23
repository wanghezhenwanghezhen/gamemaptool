// A preview is bound to the currently open plan. No source file or grant is changed.
import {validateStyle as checkedLook} from 'style-channels';
import {createAtmosphere as createPackSky,lightingControls as atmosphereControls} from 'lighting-weather';
import {shader as shadeRecipe} from 'pack-shader';
const packLimit=(n,a,b,k)=>{must(Number.isFinite(n)&&n>=a&&n<=b,k+' 超出工作台范围 '+a+' – '+b);return n};
const noExtra=(o,keys)=>{const other=Object.keys(o).filter(k=>!keys.includes(k));must(!other.length,'该参数需在专业工具中保留 · '+other.join('、').slice(0,100))};
function planFx(raw){
 if(!raw)return null;
 must(typeof raw==='string'&&raw.length<=16000,'方案效果记录无效');
 const v=JSON.parse(raw);noExtra(v,['name','sky','look']);
 must(typeof v.name==='string'&&v.name.length<=64,'参数包名无效');
 const sky=v.sky;
 if(sky){
  must(['clear','rain','fog','snow'].includes(sky.weather),'未知天气');
  for(const [k,n] of Object.entries(sky)){
   if(k==='weather')continue;
   const rule=atmosphereControls.find(c=>c.key===k);
   must(rule,'未识别环境参数 '+k);packLimit(n,rule.min,rule.max,rule.label)
  }
 }
 if(v.look){const known=checkedLook(v.look);noExtra(v.look,Object.keys(known));v.look=known}
 return v;
}
let atmosphere,skyKey='',skyFrame=0;
function planLighting(values,enabled){
 const fx=enabled&&planFx(state.packFx);
 if(!fx?.sky){
  if(atmosphere&&skyKey){atmosphere.setEnabled(false);skyKey='';light.visible=hemi.visible=true}
 }else{
  const key=[state.packFx,zone,metaMap?.hash,state.x,state.z].join('|');
  if(!atmosphere)atmosphere=createPackSky(T,renderer,scene);
  if(key!==skyKey){
   light.visible=hemi.visible=false;atmosphere.setEnabled(true);
   const center=root.position.clone();center.y+=2;
   atmosphere.fit(center,Math.max(book.span||18,groundMap?.visible?Math.min(metaMap.span,250):0));
   atmosphere.apply(fx.sky);skyKey=key;
  }
  if(atmosphere.active){
   atmosphere.tick(performance.now()/1000);
   if(!skyFrame&&!document.hidden)skyFrame=requestAnimationFrame(()=>{skyFrame=0;if(skyKey&&atmosphere.active)session?.redraw()});
  }
 }
 return fx?.look?{...fx.look,...values}:values;
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&skyKey)session?.redraw()});
function postValues(data,name){
 const changes=data.changes,prior=planFx(state.packFx),fx={name,sky:prior?.sky,look:prior?.look},p={};
 if(data.schema==='map-style/1'){
  const {hour,weather,intensity,exposure,contrast,dof,focusDistance}=data.post;
  packLimit(intensity,0,1,'天气强度');packLimit(hour,0,24,'时间');
  fx.sky={hour,weather:intensity?weather:'clear',precipitation:intensity,wind:intensity*.6,fogDensity:weather==='fog'?intensity*.55:0};
  Object.assign(p,{exposure,contrast,dof:packLimit(dof,0,6,'景深'),focusDistance});
 }else{
  must(changes?.look,'未读取画风设置');
  const look=checkedLook(changes.look);
  fx.look=look;p.style=look.style;p.styleMix=look.styleMix;
  const b=changes.base||{},modes=changes.modes||{};
  const hr=b.hour??prior?.sky?.hour??12;
  const period=hr<5||hr>=20?'night':hr<8?'dawn':hr<17?'day':'dusk';
  const env={...b,...modes['time:'+period],...modes['weather:'+changes.weather]};
  for(const k of ['exposure','contrast','saturation','dof','focusDistance','scattering']){
   if(env[k]!=null){p[k]=env[k];delete env[k]}
  }
  if(Object.keys(env).length||changes.weather!=='clear'||data.useSky)fx.sky={...env,weather:changes.weather};
 }
 p.packFx=JSON.stringify(fx);planFx(p.packFx);return p;
}
function controlledSurface(data,ticket,patch){
 must(ticket.id==='active','请在加工场景选择当前制作的建筑，地图白模与外部文件不授予部件写权限。');
 if(data.stage==='geometry'){
  must(book.geometry&&wall.editable,'此建筑几何受保护。可试用，不能写入方案。');
  if(data.geometry){
   noExtra(data.geometry,['width','height']);
   return {width:data.geometry.width,depth:data.geometry.width,height:data.geometry.height};
  }
  noExtra(patch,['rise','shoulder']);
  must((patch.shoulder??0)===0,'当前主墙仅开放比例调整，无法写入收放形变。');
  return {height:patch.rise??1};
 }
 must(wall.editable&&!wall.protected,'该方案没有可调色主墙');
 const mat={color:new T.Color(pairState.building.color),roughness:pairState.building.roughness};
 if(data.shader){
  const ids=Object.keys(data.shader);must(ids.length===1&&ticket.wallSlot===ids[0],'请选择当前主墙的单个材质槽，其他面不允许写回。');
  const v=data.shader[ids[0]];
  noExtra(v,['saturation','brightness','roughness']);
  packLimit(v.brightness??1,.6,1.4,'明度');packLimit(v.saturation??1,0,1.5,'饱和度');packLimit(v.roughness??0,-.4,.4,'粗糙度');
  shadeRecipe.apply([{id:ids[0],material:mat,color:mat.color.clone(),roughness:mat.roughness}],data.shader);
 }else{
  noExtra(patch,['localLightWarmth','objectContrast']);
  const c=packLimit(patch.objectContrast??1,0,2,'明暗对比'),w=packLimit(patch.localLightWarmth??0,-100,100,'冷暖')/100;
  for(const [k,gain] of [['r',1+w*.35],['g',1+w*.04],['b',1-w*.35]])mat.color[k]=T.MathUtils.clamp(((mat.color[k]-.18)*c+.18)*gain,0,1)
 }
 return {color:'#'+mat.color.getHexString().toUpperCase(),roughness:+mat.roughness.toFixed(3)};
}
const packContext=()=>JSON.stringify([BASE,currentId,version,zone,planSignature()]);
let activeTicket=null,ticketIndex=0;
window.gmtOpenTicket=async(id,file)=>{
 must(ready&&file&&window.gmtSceneOptions().some(o=>o.id===id),'当前方案未就绪');
 const seq=++ticketIndex;
 const ticket={key:crypto.randomUUID(),id,context:packContext(),wallSlot:null,hash:await hex(await file.arrayBuffer())};
 if(seq!==ticketIndex)return null;
 activeTicket=ticket;
 return {key:ticket.key,id,name:currentName,wall:wall.materialName,geometry:!!book.geometry};
};
window.gmtUsePack=async({token,stage,recipe,name,delta,slot,material,useSky})=>{
 const ticket=activeTicket;
 must(ready&&!loadingPlan&&!saving&&ticket?.key===token&&ticket.context===packContext(),'当前方案已变化，请重新打开专业工具');
 must($('studioDialog').open&&!pairState?.before,'请先完成待审核地图的保留或还原');
 must(['geometry','shader','post'].includes(stage),'不支持的工序');
 const data=structuredClone(recipe);
 must((data.schema==='map-style/1'&&data.source===ticket.hash)||(data.schema==='env-art.stage/1'&&data.stage===stage&&data.sceneKey==='glb-'+ticket.hash),'预览已切换或来源不匹配，请重新选择加工场景。');
 data.stage=stage;data.useSky=!!useSky;
 const title=String(name||'调试参数').slice(0,60);
 if(stage==='shader'&&slot&&material===wall.materialName)ticket.wallSlot=slot;
 rememberSide();
 const patch=stage==='post'?postValues(data,title):controlledSurface(data,ticket,delta||{});
 const next=stage==='post'?3:1;
 if(!samePlan(pick(Object.keys(patch)),patch)||zone!==next||compare||view!==0){
  checkSnapshot({...makeRecord(),state:{...state,...patch}});
  const prev=zone;
  if(zone!==next)go(next);
  const copy={state,past:past.slice(),future:future.slice(),pair:clone(pairState)};
  try{
   if(compare||view!==0){view=0;compare=false;syncView();session.redraw()}
   await change(patch);
   if(next===3)sub=1;else {selected=wall;region='wall'}
   detail();status();
  }catch(e){
   state=copy.state;past=copy.past;future=copy.future;pairState=copy.pair;
   await apply();go(prev);throw e;
  }
 }
 activeTicket=null;$('studioDialog').close();
 if(next===3)sub=1;else {selected=wall;region='wall'}
 detail();status();notify('已应用「'+title+'」到 '+currentName+(next===3?' · 整个方案':' · 主墙')+'。可撤销，保存后留存。');
};
