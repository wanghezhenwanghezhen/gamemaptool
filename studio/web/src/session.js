import {baseline,accept,definitions,changes} from './state.js';
import {createPost} from './post.js';

// The host supplies a profile and owns its scene and renderer.
// The adapter owns scene bindings and receives a complete, validated value set for each edit.
export async function openEnvironment({profile,renderer,camera,adapter}){
  if (!profile || !Array.isArray(profile.colors) || !Array.isArray(profile.settings) || typeof adapter !== 'function')
    throw Error('需要环境配置和场景适配器');
  const defs=definitions(profile), base=baseline(profile,defs);
  const view=await adapter({profile,renderer,camera});
  let state=structuredClone(base),post=null,closed=false;
  function apply(candidate=base,seconds=0){
    if(closed)throw Error('会话已关闭');
    const next=accept(candidate,base,defs);view.apply(next,seconds);state=next;
    return changes(state,base);
  }
  apply(base);
  return {profile,defs,base:structuredClone(base),view,apply,
    render(seconds=0){if(closed)throw Error('会话已关闭');camera.updateMatrixWorld();view.tick?.(seconds,state,false);
      post??=createPost(window.THREE,renderer);post.render(view.scene,camera,state.values,view.blurRange??[10,100],{subject:view.subject});},
    snapshot:()=>({source:profile.id,document:structuredClone(state),changes:changes(state,base),effective:view.read?.(),post:post?.read()}),
    dispose(){if(closed)return;closed=true;post?.dispose();view.dispose?.();}};
}

// For an existing caller-owned scene. Map only the colour slots the host explicitly exposes.
// For GLB baseColorFactor the original linear value is kept on reset. Four-tone uniforms accept linear colours.
export function bindScene({scene,subject,colors,applyEnvironment,readEnvironment,tick,blurRange}){
  return ({profile})=>{
    const bound=profile.colors.filter(item=>colors[item.key]?.isColor);
    return {scene,subject,blurRange,apply(document,seconds){
      for(const item of bound){
        const target=colors[item.key],hex=document.colors[item.key];
        if(item.linearFactor&&hex===item.hex)target.fromArray(item.linearFactor);else target.set(hex);
      }
      applyEnvironment?.(document.values,seconds);
    },tick,read:()=>({bound:bound.map(x=>x.key),environment:readEnvironment?.()})};
  };
}
