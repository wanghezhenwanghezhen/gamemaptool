// IDs are persisted in v1 user presets. The channel registry drives both editors.
import {fragments as printEffects} from './style-paint.js?v=a9ba78fd3dc2';
import {artEffects} from './art-directions.js?v=536d963a4f92';
const fragments=Object.freeze({...printEffects,...artEffects});
export const artIds=Object.freeze(Object.keys(artEffects));
export {fragments};
export const channels = [
  ['party','圆润派对 3D','toySoftness','糖果色漫反射、宽亮边和软高光。圆角感作用于光照，模型外轮廓沿用 GLB。'],
  ['painted','欧美手绘动画','brushSize','主体以青绿反光和琥珀暖光分面，笔块沿模型转折；青灰背景保留大明暗与落影。'],
  ['anime','日式动画色面','celThreshold','保留固有色，用主光阈值划分二阶明暗，轮廓与内部线分别着色。'],
  ['artisan','精细手工像素','spritePitch','六组手配色带、单格亮边和暗部色簇，在逻辑像素中心采样。'],
  ['cinema','电影化材质','filmExposure','使用着色后的 HDR 亮度、胶片肩部和亮部辉光；摄影棚提供粗糙度相关的环境反射与落地阴影。'],
  ['cel','赛璐璐描边','celBands','朝向决定大块明暗，阴影偏冷，屋脊与檐口收黑线。'],
  ['pop','波普网点','dotPitch','有限的印刷色块、黑色套线以及规则的半调圆点。'],
  ['watercolor','透明水彩','washSize','主体用透明叠色、湿边与局部沉色，背景用暖纸白承接淡投影。'],
].map(([id,label,parameter,hint])=>Object.freeze({id,label,parameter,hint}));
export const styleOptions = Object.freeze({none:'原始着色',...Object.fromEntries(channels.map(ch=>[ch.id,ch.label]))});
const control=(key,label,min,max,step,value,unit,channel)=>({key,label,min,max,step,default:value,unit,channel,origin:'试调新增'});
export const styleControls=[
  {key:'style',label:'全屏画风',type:'enum',options:styleOptions,default:'none',origin:'试调新增'},
  control('styleMix','风格强度',0,1,.05,1,'倍','*'),
  control('lineWidth','轮廓宽度',.5,4,.25,1.25,'CSS px','*'),
  control('toySoftness','软边宽度',1,10,.5,5,'CSS px','party'),
  control('brushSize','笔触尺度',.4,3,.1,1,'倍','painted'),
  control('celThreshold','阴影阈值',.15,.85,.05,.5,'系数','anime'),
  control('spritePitch','逻辑像素',1,6,1,2,'CSS px','artisan'),
  control('filmExposure','胶片曝光',-2,2,.1,-.1,'EV','cinema'),
  control('celBands','明暗色阶',2,12,1,4,'阶','cel'),
  control('dotPitch','网点间距',3,20,.5,7,'CSS px','pop'),
  control('washSize','晕染半径',1,16,.5,6,'CSS px','watercolor'),
];
export const styleDefaults=Object.freeze(Object.fromEntries(styleControls.map(d=>[d.key,d.default])));
export function visibleControl(def,style){
  if(def.key==='lineWidth' && ['party','artisan','cinema'].includes(style))return false;
  return !def.channel || (style!=='none' && (def.channel==='*' || def.channel===style));
}
const retired=new Set(['ink','blueprint','woodcut','pixel','relief']);
export const migrateStyle=id=>retired.has(id)?'none':id;
export function validateStyle(input={}){
  const result={};
  for(const d of styleControls){
    const raw=input[d.key]===undefined?d.default:input[d.key];
    const v=d.key==='style'?migrateStyle(raw):raw;
    const ok=d.type==='enum'?typeof v==='string'&&Object.hasOwn(d.options,v):
      Number.isFinite(v)&&v>=d.min&&v<=d.max&&Math.abs((v-d.min)/d.step-Math.round((v-d.min)/d.step))<1e-5;
    if(!ok)throw new RangeError(d.label+' 无效');
    result[d.key]=v;
  }
  return result;
}
