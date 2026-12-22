// Source module in map-data-import. map-white-model ships an identical checked copy.
import {createHash} from 'node:crypto';
const sha=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const positive=n=>Number.isFinite(n)&&n>0;
const profiles={
 '地标建筑':['landmarks','轮廓、脊线、入口','显著体块与薄檐分开处理','frontWidth','featureWidth','edgeClearance'],
 '商店建筑':['shops','门洞、窗框和玻璃槽','扣除主入口与保护区后的连续次开间','usableFront','bayWidth','minBay','maxBay'],
 '居民区':['residential','基底、首层入口和重复单元','按开间和外挑净空限制阳台','bayWidth','depthFraction','clearance'],
 '装饰建筑':['decoration','用途、支座、根节点和通行边','从指定起点排列模块','availableRun','moduleWidth','gap'],
 '公共景观':['maps','入口、树位、湿岸和通路','从指定端起铺，末端余砖不足时只调整末两块','availableRun','tileWidth','grout','minEndFraction']
};
const fields={
 'far-high':'white:容积率上限和用地面积','far-low':'white:容积率下限和用地面积','stepped-massing':'detail:逐段退台','cantilevered':'detail:悬挑净空','enclosure':'white:围合开口','interlocking':'white:体块穿插','twisting':'detail:逐层扭转','streamlined':'detail:转角曲率','earth-sheltered':'landscape:覆土标高','elevated':'detail:架空层净空','sunken-space':'landscape:下沉空间接地','bridge-linked':'assembly:连桥端点与标高',
 'radial-focus':'landscape:中心与辐射方向','fishbone':'landscape:主轴与支路间隔','point-layout':'landscape:点位间距','hardscape':'landscape:起铺边与砖缝','softscape':'landscape:绿地边界和间距','island-chain':'landscape:连续绿岛','terraced-land':'landscape:台地高差','geometric':'detail:轮廓分段','depressed-grade':'landscape:下凹标高','winding':'landscape:转弯半径','skywalk':'assembly:连通性和净高','pocket-park':'landscape:入口与服务半径','waterfront':'landscape:岸顶与水位','transit-community':'parcel:出行节点','mixed-use':'parcel:功能与楼层','vertical-greening':'style:绿化承托与槽','transition-space':'assembly:过渡空间净距','site-structure':'detail:构筑物组合与支座','microtopography':'landscape:微地形高程'
};
export function designControls(entity,route,units={},input={},revision=null,loadSource=null){
 if(!input||typeof input!=="object")input={};
 const profile=Object.hasOwn(profiles,route.category)?profiles[route.category]:null;
 const tags=(entity.designTags??[]).map(t=>{
  const ref=t.ref||'',key=ref.split('/').at(-1), known=ref.startsWith('design-supplement@1.0.0/')&&Object.hasOwn(fields,key);
  const [stage,check]=known?fields[key].split(':'):['research','核对术语来源与适用范围'];
  return {ref,stage,check,status:known?'review-instruction':'source-required',applied:false};
 });
 const [family,protect,operation,...required]=profile??[];
 const plan={schema:'building-method/2',entityId:entity.id,revision,family:family??null,protect,operation,tags,required,
  unit:'m',ratioFields:['depthFraction','minEndFraction'],source:input.source??null,
  referenceWidths:(entity.members??[]).filter(m=>positive(m.rect?.[2])).map(m=>({memberId:m.id,width:m.rect[2],unit:units.horizontal,axis:'local-X',confirmedFront:false})),
  applied:false,approvedDefault:null};
 function finish(status,reason,data=null){
  const r={...plan,status,reason,candidate:data};
  return {...r,sha256:sha(r)};
 }
 if(!profile||route.issues?.length)return finish('source-required','分类未定或来源有冲突');
 if(units.horizontal!=='m'||input.unit!=='m'||!input.source||!/^[0-9a-f]{64}$/.test(input.source.sha256??'')||
    !input.source.ref?.trim?.()||!['fact','design'].includes(input.source.kind)||input.entityId!==entity.id||
    revision==null||input.revision!==revision)return finish('source-required','需带版本的米制输入与明确的事实或设计来源');
 if(typeof input.target!=='string'||!input.target.trim()||input.protected!==false||!input.allowedTargets?.includes?.(input.target)||!Array.isArray(input.allowedTargets))
   return finish('protected','缺授权目标或命中保护项');
 // The sidecar is read with the same confined, byte-checked reader as the category catalog.
 try {
  const b=loadSource(input.source.file);
  if(createHash('sha256').update(b).digest('hex')!==input.source.sha256)throw Error();
  const ref=JSON.parse(b.toString('utf8').replace(/^\uFEFF/,''));
  if(ref.schema!=='method-values/1'||ref.kind!==input.source.kind||ref.ref!==input.source.ref||
    ref.entityId!==entity.id||ref.revision!==revision||ref.unit!=='m'||ref.family!==family||
    ref.target!==input.target||!ref.values||typeof ref.values!=='object')throw Error();
  const allowed=[...required,'origin','direction','pathClear','supported','use','silhouetteVerified'];
  const got={};
  for(const k of allowed){
   if(Object.hasOwn(input,k)&&ref.values[k]!==input[k])throw Error();
   if(Object.hasOwn(ref.values,k))got[k]=ref.values[k];
  }
  input={...input,...got};plan.sourceVerified=true;
 } catch { return finish('source-required','来源字节、版本、适用类别、对象或取值未能核对'); }
 if(!required.every(k=>positive(input[k])||(['grout','gap'].includes(k)&&input[k]===0)))return finish('source-required','缺少可用的设计值或测量值');
 plan.input=Object.fromEntries([...required,'origin','direction','supported','use','pathClear','silhouetteVerified'].filter(k=>Object.hasOwn(input,k)).map(k=>[k,input[k]]));plan.target=input.target;
 const x=input.availableRun;
 let params;
 switch(family){
  case 'landmarks':
   if(input.silhouetteVerified!==true)return finish('source-required','须锁定正侧轮廓与保护部位');
   params={width:Math.min(input.frontWidth,input.featureWidth,input.edgeClearance/2),profile:'auto'};break;
  case 'shops':{
   const lo=Math.max(1,Math.ceil(input.usableFront/input.maxBay-1e-9)),hi=Math.floor(input.usableFront/input.minBay+1e-9);
   if(hi<lo||lo>10000||input.minBay>input.maxBay)return finish('inapplicable','净宽无法容纳合法次开间');
   const count=Math.max(lo,Math.min(hi,10000,Math.round(input.usableFront/input.bayWidth)));
   params={count,width:input.usableFront/count};break;
  }
  case 'residential':
   if(input.depthFraction>1)return finish('inapplicable','外挑比超出本方法范围');
   params={extension:Math.min(input.bayWidth*input.depthFraction,input.clearance)};break;
  default:{
   if(typeof input.origin!=='string'||!input.origin.trim()||!['forward','reverse'].includes(input.direction))return finish('source-required','指定起排边与方向');
   if(family==='decoration'&&(!input.use||input.supported!==true))return finish('source-required','核对功能和承托');
   if(family==='maps'&&input.pathClear!==true)return finish('source-required','复核通行边');
   const width=family==='maps'?input.tileWidth:input.moduleWidth, gap=family==='maps'?input.grout:input.gap;
   const n=Math.floor((x+gap+1e-9)/(width+gap));
   if(n<1||n>10000)return finish('inapplicable','无整件或超出单段预算');
   const remainder=x-n*width-(n-1)*gap;
   params={origin:input.origin,direction:input.direction,count:n,pitch:width+gap,width,remainder};
   if(family==='maps'){
    if(input.minEndFraction>1)return finish('inapplicable','余砖比例无效');
    params.end=[];
    if(remainder>1e-8){
     const end=remainder-gap;
     if(end>=input.minEndFraction*width)params.end=[end];
     else {params.count--;params.end=[(end+width)/2,(end+width)/2];}
     if(params.end.some(y=>y<=0||y<input.minEndFraction*width))return finish('inapplicable','末端不能满足最小整砖比例');
    }
    params.remainder=0;
   }
  }
 }
 if(Object.values(params).some(v=>typeof v==='number'&&!Number.isFinite(v)))return finish('inapplicable','输入超出计算范围');
 return finish('candidate','待结合真实面集与保护区复核，未回写白模',params);
}
