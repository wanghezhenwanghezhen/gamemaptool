import {archControls} from './architecture-profiles.js';
import {lightingControls} from './lighting-weather.js';
const form=new Set(archControls.filter(c=>c.group==='form').map(c=>c.key));
export const lightingStage=d=>['post','weather','atmosphere'].includes(d.group)?'post':'shader';
const environment=new Set(lightingControls.filter(c=>lightingStage(c)==='post').map(c=>c.key));
const subset=(obj={},owns)=>Object.fromEntries(Object.entries(obj).filter(([key])=>owns(key)));
function selectEnv(env={},owns){
  return {base:subset(env.base,owns),modes:Object.fromEntries(Object.entries(env.modes||{}).map(([k,v])=>[k,subset(v,owns)]))};
}
function mergeEnv(target,patch,owns){
  target.base={...subset(target.base,k=>!owns(k)),...subset(patch.base,owns)};
  for(const mode of new Set([...Object.keys(target.modes),...Object.keys(patch.modes)])){
    if(!/^(weather:(clear|rain|fog|snow)|time:(dawn|day|dusk|night))$/.test(mode))continue;
    const next={...subset(target.modes[mode],k=>!owns(k)),...subset(patch.modes[mode],owns)};
    if(Object.keys(next).length)target.modes[mode]=next;else delete target.modes[mode];
  }
}
export const stageTools={
  geometry:{
    title:'几何',
    extract(r){return {semanticGeometry:structuredClone(r.semanticGeometry??[]),entities:Object.fromEntries(Object.entries(r.entities).map(([id,e])=>[id,subset(e.values,k=>form.has(k))]))};},
    apply(r,p){if(p.semanticGeometry!==undefined)r.semanticGeometry=structuredClone(p.semanticGeometry);for(const [id,values] of Object.entries(p.entities))if(Object.hasOwn(r.entities,id))Object.assign(r.entities[id].values,subset(values,k=>form.has(k)));}
  },
  shader:{
    title:'着色',
    extract(r){const entities=Object.fromEntries(Object.entries(r.entities).map(([id,e])=>[id,{style:e.style,palette:e.palette,values:subset(e.values,k=>!form.has(k))}]));
      return {semanticMaterials:structuredClone(r.semanticMaterials??[]),...(r.parkWaterMode?{parkWaterMode:r.parkWaterMode}:{}),entities,style:r.style,skyPreset:r.skyPreset??'auto',recipeLight:r.recipeLight,lightAnchor:r.lightAnchor??null,lighting:selectEnv(r.env,k=>!environment.has(k))};},
    apply(r,p){if(p.semanticMaterials!==undefined)r.semanticMaterials=structuredClone(p.semanticMaterials);if(p.parkWaterMode)r.parkWaterMode=p.parkWaterMode;if(p.skyPreset==='auto')delete r.skyPreset;
      else if(p.skyPreset!==undefined)r.skyPreset=p.skyPreset;
      r.style=p.style;r.recipeLight=p.recipeLight;r.lightAnchor=structuredClone(p.lightAnchor);
      for(const [id,v] of Object.entries(p.entities)){if(!Object.hasOwn(r.entities,id))continue;const e=r.entities[id];e.style=v.style;e.palette=structuredClone(v.palette);Object.assign(e.values,subset(v.values,k=>!form.has(k)));}
      mergeEnv(r.env,p.lighting,k=>!environment.has(k));}
  },
  post:{
    title:'后处理',
    extract(r){return {weather:r.env.weather,look:r.env.look,...selectEnv(r.env,k=>environment.has(k))};},
    apply(r,p){r.env.weather=p.weather;r.env.look=structuredClone(p.look);mergeEnv(r.env,p,k=>environment.has(k));}
  }
};
export function mergeStage(stage,baseline,edited){
  const result=structuredClone(baseline),tool=stageTools[stage];
  tool.apply(result,tool.extract(edited));return result;
}

