import {sourceControls,sourceProfiles,identityRamps} from './architecture-data.js';

export const archControls = [
  ...sourceControls,
  {key:'objectContrast',label:'物件明暗对比',group:'surface',min:0,max:2,step:.01,unit:'倍',default:1},
  {key:'localLightIntensity',label:'物件受光强度',group:'localLighting',min:0,max:2,step:.01,unit:'倍',default:1},
  {key:'localLightWarmth',label:'物件受光冷暖',group:'localLighting',min:-100,max:100,step:1,unit:'%',default:0},
  {key:'localShadowStrength',label:'物件阴面深度',group:'localLighting',min:0,max:2,step:.01,unit:'倍',default:1},
  {key:'localShadowWarmth',label:'物件阴面冷暖',group:'localLighting',min:-100,max:100,step:1,unit:'%',default:0},
  {key:'localShadowContrast',label:'物件阴面内部对比',group:'localLighting',min:.25,max:2,step:.01,unit:'倍',default:1},
  {key:'graffitiScale',label:'浮空建筑名大小',group:'graffiti',min:.3,max:1.5,step:.01,unit:'倍',default:1},
  {key:'graffitiOpacity',label:'浮空建筑名不透明度',group:'graffiti',min:0,max:1,step:.01,unit:'',default:1},
  {key:'toneVariant',label:'四阶 A 原锚 / B 派生',group:'lowpoly',min:0,max:1,step:1,unit:'',default:1}
];
const defaults=Object.fromEntries(archControls.map(c=>[c.key,c.default]));
const letter={facade:'#F7E6C8',housing:'#F7E6C8',shop:'#F7E6C8',hall:'#F7E6C8',tower:'#F7E6C8',roof:'#B75432',
  shopRoof:'#B75432',wingRoof:'#B75432',fascia:'#793C31',porch:'#AD754B',entryTrim:'#AD754B',window:'#578A88',
  glass:'#578A88',canopy:'#B75432',cap:'#793C31',ridge:'#793C31',steps:'#DCCCB1',paving:'#DCCCB1',road:'#7B8580'};
export const profiles=Object.fromEntries(Object.entries({
  none:{name:'原始材质'},
  ...sourceProfiles,
  letter:{name:'大字屋顶',edition:'M 街角书店',sourceHash:'9b4c08eeb63bcabf95c433842fb2bf6eaa5a0c6c6b35ab56f99da7acae42b7dd',componentColors:letter},
  lowpoly:{name:'Lowpoly 角色四阶',edition:'六地标四阶 A/B',sourceHash:'ca24b8466d5ca8bdbef43d77f64b0b71476453c5f81edccca77efb689d19e594'}
}).map(([key,p])=>[key,{...p,values:{...defaults,...p.values}}]));
export {identityRamps};

export function validateArchValues(style,values={}){
  const base=profiles[style]?.values??defaults;
  return Object.fromEntries(archControls.map(c=>{
    const n=values?.[c.key],v=Number.isFinite(n)?Math.min(c.max,Math.max(c.min,n)):base[c.key];
    return [c.key,c.step===1?Math.round(v):v];
  }));
}
export const toneKeys=['bright','gray_1','gray_2','dark'];
const neutral=new Set(['white','silver','stone','slate','gray','charcoal']);
const bytes=h=>h.slice(1).match(/../g).map(v=>parseInt(v,16));
const encode=c=>'#'+c.map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('').toUpperCase();
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
export function candidateTones(source,identity){
  const c=toneKeys.map(k=>bytes(source[k]));
  const b=neutral.has(identity)?c.map((a,i)=>a.map(v=>v+[10,13,-10,-23][i])):
    [mix(c[0],[255,238,204],.22),mix(c[1],c[0],.62),mix(c[2],[55,61,83],.27),mix(c[3],[29,33,56],.49)];
  return Object.fromEntries(toneKeys.map((k,i)=>[k,encode(b[i])]));
}
