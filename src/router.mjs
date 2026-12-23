export const stages=Object.freeze(['intake','white','geometry','shading','post']);
export const styles=Object.freeze(['none','party','painted','anime','artisan','cinema','cel','pop','watercolor']);
const base='https://github.com/wanghezhenwanghezhen/gamemaptool/blob/';
export const release='v0.8.1';
export function skillURL(stage,ref=release){
  if(!stages.includes(stage))throw Error('Unknown skill');
  return base+ref+'/skills/'+stage+'/SKILL.md';
}
export function address(parcelId,memberId){
  if(![parcelId,memberId].every(v=>typeof v==='string'&&v.length&&v.length<=220))throw Error('Missing persistent part identity');
  return [parcelId,memberId].map(encodeURIComponent).join('/');
}
const spec={
  intake:{},white:{},
  geometry:{width:[0.7,1.3,1],height:[0.7,1.3,1],depth:[0.7,1.3,1]},
  shading:{roughness:[0,1],metalness:[0,1]},
  post:{exposure:[-2,2,0],contrast:[0.5,2,1],saturation:[0,2,1],styleMix:[0,1,1],dof:[0,6,0],focusDistance:[0,1,.5],scattering:[0,1,0]}
};
export const parameters=stage=>structuredClone(spec[stage]);
export function resolveSkill(req,host={}){
  if(!req||typeof req!=='object')throw Error('Missing request');
  let stage=req.stage;
  if(req.prompt!==undefined){
    if(typeof req.prompt!=='string'||req.prompt.length>6000)throw Error('Invalid prompt');
    const links=req.prompt.match(/https?:\/\/[^\s<>"，。、；）]+/g)||[];
    if(links.length!==1)throw Error('Expected exactly one registered link');
    const refs=[release,'v0.8.0','v0.7.0','v0.6.0','v0.5.0','v0.4.0','v0.3.0','v0.2.0','main','v0.1.1'];
    if(/^[a-f0-9]{40}$/.test(host.approvedCommit??''))refs.push(host.approvedCommit);
    const found=stages.find(s=>refs.some(v=>skillURL(s,v)===links[0]));
    if(!found||stage&&found!==stage)throw Error('Unregistered or conflicting link');
    stage=found;
  }
  if(!stages.includes(stage))throw Error('Unknown stage');
  return stage;
}
// The host supplies the approved snapshot. A prompt cannot create permissions.
export function plan(req,host){
  const stage=resolveSkill(req,host);
  const params=req.params??{};
  if(!params||typeof params!=='object'||Array.isArray(params))throw Error('Expected parameter object');
  const allowed=Object.keys(spec[stage]);
  if(stage==='post')allowed.push('style');
  if(stage==='shading')allowed.push('color');
  if(Object.keys(params).some(k=>!allowed.includes(k)))throw Error('Unknown parameter for '+stage);
  const values={};
  for(const [k,[min,max,fallback]] of Object.entries(spec[stage])){
    const v=Object.hasOwn(params,k)?params[k]:fallback;
    if(v===undefined)continue;
    if(!Number.isFinite(v)||v<min||v>max)throw Error('Out of range '+k);
    values[k]=v;
  }
  if(stage==='shading'){
    if(Object.hasOwn(params,'color')){
      if(!/^#[0-9a-f]{6}$/i.test(params.color)||typeof params.color!=='string')throw Error('Expected #RRGGBB');
      values.color=params.color.toUpperCase();
    }
    if(!Object.keys(values).length)throw Error('Missing material values');
  }
  if(stage==='post'){
    values.style=params.style??'none';
    if(!styles.includes(values.style))throw Error('Unsupported style');
  }
  if(!host?.inputId||host.inputId!==req.inputId)throw Error('Input revision changed');
  const local=stage==='geometry'||stage==='shading';
  if(local){
    if(!req.target||!host.allowed?.[stage]?.includes(req.target)||host.protected?.includes(req.target))throw Error('Part is not writable');
  }else if(req.target!==undefined)throw Error('Unexpected object scope');
  return Object.freeze({stage,release,inputId:host.inputId,target:local?req.target:null,params:Object.freeze(values)});
}
export async function execute(request,host){
  const job=plan(request,host),fn=host.run?.[job.stage];
  if(typeof fn!=='function')throw Error('No registered runner for '+job.stage);
  const result=await fn(job);
  if(!result?.evidence)throw Error('Missing execution receipt');
  return {status:'candidate',job,result};
}
