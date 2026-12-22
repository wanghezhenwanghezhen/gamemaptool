import {geometry} from './geometry.mjs';
import {shader} from './shader.mjs';
import {post} from './post.mjs';
export const tools={geometry,shader,post};
export const defaults=stage=>Object.fromEntries(tools[stage].controls.map(c=>[c.key,c.value]));
export function newRecipe(source){return {schema:'map-style/1',source,geometry:defaults('geometry'),shader:{},post:defaults('post')};}
function controls(stage,input){
  const result=defaults(stage);
  for(const c of tools[stage].controls){
    if(!Object.hasOwn(input||{},c.key))continue;
    const v=input[c.key];
    if(c.options?!Object.hasOwn(c.options,v):!Number.isFinite(v)||v<c.min||v>c.max)throw Error('参数无效 · '+c.label);
    result[c.key]=v;
  }
  return result;
}
export function readRecipe(input,source,slotIds){
  if(input?.schema!=='map-style/1'||input.source!==source)throw Error('配方与当前导出版本不匹配');
  const out=newRecipe(source);
  out.geometry=controls('geometry',input.geometry);out.post=controls('post',input.post);
  for(const [id,settings] of Object.entries(input.shader||{})){
    if(!slotIds.includes(id))throw Error('找不到同源材质槽 · '+id);
    out.shader[id]=controls('shader',settings);
  }
  return out;
}
