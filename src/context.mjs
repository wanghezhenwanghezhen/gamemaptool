import {stages,resolveSkill,parameters,skillURL,plan,release} from './router.mjs';
const registry=Object.freeze({
  intake:['intake','order','research'],white:['white','classification','massing'],
  geometry:['studio','massing','sheets'],shading:['studio','sheets','review'],post:['studio','review','order']
});
// readText is implemented by the platform on its verified deployment.
// It receives a repository-relative path, never a URL from the user.
export async function context(req,host,readText){
  const stage=resolveSkill(req,host);
  const [provider,...refs]=registry[stage];
  const files=['SKILL.md','prompt.md','example.json'].map(p=>'skills/'+stage+'/'+p);
  const upstream=refs.map(n=>'references/'+n+'.md');
  const manifest=JSON.parse(await readText('hub','skills/'+stage+'/manifest.json'));
  if(manifest.schema!=='gamemaptool/1'||manifest.stage!==stage||manifest.provider!==provider||
    'v'+manifest.version!==release||manifest.authority!=='host'||manifest.receipt!=='candidate'||
    JSON.stringify(manifest.workflow)!==JSON.stringify(upstream))throw Error('Incompatible skill manifest');
  const texts=await Promise.all([...files.map(n=>readText('hub',n)),...upstream.map(n=>readText('workflow',n))]);
  if(texts.some(t=>typeof t!=='string'||!t.trim()))throw Error('Incomplete context');
  return {stage,provider,manifest,link:skillURL(stage),references:[...files,...upstream],texts,
    parameters:parameters(stage),inputId:host.inputId};
}
// propose is optional and has no execution capability. Its answer never grants access.
export async function proposeRequest(req,host,readText,propose){
  const docs=await context(req,host,readText);
  if(typeof propose!=='function')return {status:'read',docs};
  const draft=await propose({docs:structuredClone(docs),brief:req.prompt??'',targets:[...(host.allowed?.[docs.stage]??[])].filter(x=>!host.protected?.includes(x))});
  if(!draft||Object.keys(draft).some(k=>!['target','params'].includes(k)))throw Error('Invalid proposal');
  const candidate={...draft,stage:docs.stage,inputId:docs.inputId};
  return {status:'planned',job:plan(candidate,host),request:candidate};
}
export function catalog(){return stages.map(stage=>({stage,url:skillURL(stage),provider:registry[stage][0]}));}
