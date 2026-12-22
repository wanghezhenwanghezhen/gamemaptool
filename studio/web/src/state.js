import {migrateStyle,styleControls} from './style-channels.js';
// Each source has its own baseline, schema, persistence key and editable copy.
export const groups=['铺地','建筑','材质','氛围','气候与时间','后处理'];
const common={ground:'铺地',roughOffset:'材质',metalOffset:'材质',materialScatter:'材质',refraction:'材质',exposure:'材质',saturation:'材质',temperature:'材质',scatter:'氛围',distanceFog:'氛围',skyHue:'氛围',skySaturation:'氛围',skyLightness:'氛围',cloudDensity:'氛围',cloudStyle:'氛围',shafts:'氛围',shaftEnabled:'氛围',blur:'氛围',time:'气候与时间',intensity:'气候与时间',shadow:'气候与时间',shadowTint:'气候与时间',minute:'气候与时间',weather:'气候与时间',wind:'气候与时间'};
export const groupOf=k=>common[k]??(styleControls.some(d=>d.key===k)?'后处理':'材质');
const extra=(key,label,min,max,step,value,unit)=>({key,label,min,max,step,default:value,unit,origin:'试调新增'});
export function definitions(p){
  const defs={};
  for(const item of p.settings){
    const k=item.id==='shaft-gain'?'shafts':item.key;
    if(!(k in common))continue;
    defs[k]={...item,key:k,origin:item.origin??'游戏参数'};
  }
  for(const d of [extra('exposure','曝光',-2,2,.05,0,'EV'),extra('saturation','画面饱和度',0,2,.05,1,'倍'),extra('temperature','冷暖偏移',-1,1,.05,0,'系数'),extra('blur','远景模糊',0,12,.5,0,'CSS px'),extra('wind','风速倍率',0,4,.1,1,'倍')])defs[d.key]=d;
  if(p.id==='beijing'){
    for(const d of [extra('roughOffset','粗糙度偏移',-1,1,.05,0,'增量'),extra('metalOffset','金属度偏移',-1,1,.05,0,'增量')])defs[d.key]=d;
    defs.shaftEnabled={key:'shaftEnabled',label:'启用云隙光',type:'boolean',default:true,origin:'游戏参数'};
  }
  const options=(key,label,defaultValue,values)=>({key,label,default:defaultValue,type:'enum',options:values,origin:'游戏参数'});
  defs.weather=options('weather','天气',p.id==='beijing'?'auto':'sunny',p.id==='beijing'?{auto:'自动',sunny:'晴',cloudy:'多云',rain:'雨',snow:'雪',fog:'雾'}:{sunny:'晴',rain:'雨',snow:'雪',fog:'雾'});
  defs.cloudStyle=options('cloudStyle','云形','cirrus',{none:'无云',cirrus:'薄云',cumulus:'积云'});
  for(const d of styleControls)defs[d.key]=d;
  return defs;
}
export const storageKey=p=>'env-art.v1.'+p.id+'.'+p.version;
export function baseline(p,defs){return {schema:1,source:p.id,version:p.version,values:Object.fromEntries(Object.entries(defs).map(([k,d])=>[k,d.default])),colors:Object.fromEntries(p.colors.map(c=>[c.key,c.hex]))};}
export function accept(data,base,defs){
  if(data?.schema!==base.schema||data.source!==base.source||data.version!==base.version)throw Error('副本来源或版本不匹配');
  const result=structuredClone(base);
  for(const [k,d] of Object.entries(defs)){
    const v=k==='style'?migrateStyle(data.values?.[k]):data.values?.[k];if(v===undefined)continue;
    const ok=d.type==='enum'?Object.hasOwn(d.options,v):d.type==='boolean'?typeof v==='boolean':Number.isFinite(v)&&v>=d.min&&v<=d.max&&Math.abs((v-d.min)/d.step-Math.round((v-d.min)/d.step))<.00001;
    if(!ok)throw Error(d.label+' 的数值超出范围或步长');
    result.values[k]=v;
  }
  for(const k of Object.keys(base.colors)){
    const v=data.colors?.[k];if(v===undefined)continue;
    if(typeof v!=='string'||!/^#[\da-f]{6}$/i.test(v))throw Error('颜色格式无效');
    result.colors[k]=v.toUpperCase();
  }
  return result;
}
export function changes(copy,base){
  return ['colors','values'].flatMap(section=>Object.entries(copy[section]).filter(([k,v])=>v!==base[section][k]).map(([k,v])=>({section,key:k,before:base[section][k],after:v})));
}
