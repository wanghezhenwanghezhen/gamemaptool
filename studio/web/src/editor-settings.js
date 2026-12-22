import {parkWaterStyle} from './park-water.js';
import {profiles,archControls,validateArchValues} from './architecture-profiles.js';
import {styleDefaults,validateStyle} from './style-channels.js';
import {lightingControls} from './lighting-weather.js';

export const storeKey='three-env-art.editor.v2';
export const envBase=Object.fromEntries(lightingControls.map(d=>[d.key,d.default]));
export const bands={dawn:6,day:13,dusk:18,night:23};
export const bandAt=h=>h<5||h>=21?'night':h<9?'dawn':h<17?'day':'dusk';
export const bounded=(v,d)=>Math.min(d.max,Math.max(d.min,v));
export function snap(v,d){
  const result=d.min+Math.round((bounded(v,d)-d.min)/d.step)*d.step;
  return +bounded(result,d).toFixed(5);
}
export function sliderPosition(v,d,c){
  if(v===c)return 50;
  return v<c?50*(v-d.min)/(c-d.min):50+50*(v-c)/(d.max-c);
}
export function sliderValue(p,d,c){
  if(p===50)return c;
  return snap(p<50?d.min+(c-d.min)*p/50:c+(d.max-c)*(p-50)/50,d);
}
const record=o=>o&&typeof o==='object'&&!Array.isArray(o);
const safeKey=k=>typeof k==='string'&&k.length<500&&!['__proto__','constructor','prototype'].includes(k);
function numeric(input,defs){
  return Object.fromEntries(defs.filter(d=>Number.isFinite(input?.[d.key])).map(d=>[d.key,bounded(input[d.key],d)]));
}
function colors(obj){
  if(!record(obj))return {};
  return Object.fromEntries(Object.entries(obj).filter(([k,v])=>safeKey(k)&&record(v)&&/^#[0-9a-f]{6}$/i.test(v.hex)));
}
function look(input){
  try{return validateStyle(input);}catch{return {...styleDefaults};}
}
function validStyle(v){return typeof v==='string'&&Object.hasOwn(profiles,v)?v:'none';}
function material(entry={}){
  const style=validStyle(entry?.style);
  return {style,values:numeric(entry?.values,archControls),palette:colors(entry?.palette)};
}
function environment(entry={}){
  const modes={};
  for(const [key,v] of Object.entries(entry?.modes??{})){
    if(/^(weather:(clear|rain|fog|snow)|time:(dawn|day|dusk|night))$/.test(key))modes[key]=numeric(v,lightingControls);
  }
  return {base:numeric(entry?.base,lightingControls),modes,weather:['rain','snow','fog'].includes(entry?.weather)?entry.weather:'clear',look:look(entry?.look)};
}
export function studioDocument(obj={}){
  if(!record(obj))throw Error('工程数据格式无效');
  const defaults={},scenes={};
  for(const [k,v] of Object.entries(obj.defaults??{})){
    if(!Object.hasOwn(profiles,k))continue;
    defaults[k]={...material({...v,style:k}),env:environment(v?.env),lookCenters:{}};
    for(const [channel,settings] of Object.entries(v?.lookCenters??{})){
      const l=look(settings);if(channel===l.style)defaults[k].lookCenters[channel]=l;
    }
  }
  for(const [k,v] of Object.entries(obj.scenes??{})){
    if(!safeKey(k)||!record(v))continue;
    const entities={};
    for(const [id,entry] of Object.entries(v.entities??{}))if(safeKey(id))entities[id]=material(entry);
    const anchor=v.lightAnchor;
    const lightAnchor=record(anchor)&&Array.isArray(anchor.ids)&&typeof anchor.name==='string'?{ids:anchor.ids.filter(safeKey),name:anchor.name}:null;
    scenes[k]={semanticGeometry:Array.isArray(v.semanticGeometry)?v.semanticGeometry:[],semanticMaterials:Array.isArray(v.semanticMaterials)?v.semanticMaterials:[],...(['soft','verse','reign','marvel','accent','pokemon','none'].includes(v.skyPreset)?{skyPreset:v.skyPreset}:{}),...(v.parkWaterMode?{parkWaterMode:parkWaterStyle(v.parkWaterMode)}:{}),style:validStyle(v.style),entities,env:environment(v.env),lightAnchor,recipeLight:numeric({light:v.recipeLight},archControls).light};
  }
  return {defaults,scenes,lastSample:obj.lastSample==='postbox'?'postbox':'district'};
}
export function restoreDocument(){try{return studioDocument(JSON.parse(localStorage.getItem(storeKey)||'{}'));}catch{return studioDocument();}}
export function defaultMaterial(doc,style){
  const s=doc.defaults[style];
  return {style,values:validateArchValues(style,s?.values),palette:structuredClone(s?.palette??{})};
}
export function defaultEnvironment(doc,style){return environment(doc.defaults[style]?.env);}
export function effectiveEnvironment(env,mode='live'){
  const base={...envBase,...env.base},weather=env.modes['weather:'+env.weather]??{};
  const band=bandAt(base.hour);
  const time=env.modes['time:'+band]??{};
  if(mode==='base')return {...base,weather:env.weather};
  if(mode==='weather')return {...base,...weather,weather:env.weather};
  return {...base,...weather,...time,weather:env.weather};
}
export function writeDocument(doc){localStorage.setItem(storeKey,JSON.stringify(doc));}
