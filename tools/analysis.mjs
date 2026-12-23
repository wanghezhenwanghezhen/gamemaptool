import {randomUUID} from 'node:crypto';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {example,openMap,sourceFromMap} from '../src/pipeline.mjs';
import {sha} from './sync.mjs';

const maxFile=2*1024*1024,ttl=15*60*1000;
const routes=['/api/analysis/intake','/api/analysis/white'];
class Rejected extends Error {}
function check(ok,message){if(!ok)throw new Rejected(message);}
const exact=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&
  Object.keys(obj).length===keys.length&&keys.every(key=>Object.hasOwn(obj,key));
const decode=b=>new TextDecoder('utf8',{fatal:true}).decode(b);
async function readBody(req){
  const parts=[];
  let size=0;
  for await(const chunk of req){
    size+=chunk.length;
    check(size<=3*maxFile+1024,'请求过大');
    parts.push(chunk);
  }
  return JSON.parse(decode(Buffer.concat(parts)));
}

function checkSource(source){
  const doc=JSON.parse(source);
  check(doc?.schema==='map-edit-assist.source/1'&&doc.stage==='candidate'&&
    ['osm','plan-image'].includes(doc.source?.format)&&
    !Object.hasOwn(doc.layout??{},'game')&&doc.source.context?.phase!=='research',
    '仅接受一般地图的候选快照。城市配对和研究任务需使用对应流程。');
  check(Array.isArray(doc.parcels)&&doc.parcels.length>0&&doc.parcels.length<=64,'请选择含 1 至 64 个地块的局部地图');
  const pending=[[doc,0]];
  while(pending.length){
    const [v,depth]=pending.pop();
    check(depth<=40,'快照嵌套过深');
    for(const [k,value] of Object.entries(v)){
      check(!/^(?:__proto__|prototype|constructor|file|path|assetPath|catalog|production|bindings|paired|cityDesign|assets|assetFile|modelFile|glb)$/i.test(k),
        '一般地图不接收外部文件、资产或城市配对');
      if(value&&typeof value==='object')pending.push([value,depth+1]);
      if(typeof value==='string')check(!/^(?:file:|data:|[a-z]:[\\/]|\\\\)/i.test(value),'不支持本机路径或内嵌文件');
    }
  }
  return doc;
}

async function snapshot(body,folder,retired,denyName){
  const estimates=body?.estimates;
  if(estimates!==undefined)check(body.kind==='osm'&&estimates&&typeof estimates==='object'&&!Array.isArray(estimates)&&
    Object.keys(estimates).length>0&&Object.keys(estimates).length<=64&&Object.entries(estimates).every(([id,value])=>
    /^(way|relation)\/-?\d{1,20}$/.test(id)&&Number.isFinite(value)&&value>=.1&&value<=1000),'请填写每栋缺高建筑的试算值（0.1 至 1000 米）');
  check(exact(body,['kind'])&&body.kind==='sample'||
    exact(body,estimates===undefined?['kind','text','sha256']:['kind','text','sha256','estimates'])&&['source','osm'].includes(body.kind)&&typeof body.text==='string',
    '请选择公开样例、source.json 或 OSM XML 单文件');
  const kind=body.kind;
  const input=kind==='sample'?await readFile(example):Buffer.from(body.text,'utf8');
  const fileHash=sha(input);
  check(kind==='sample'||body.sha256===fileHash,'文件指纹不一致');
  check(input.length>0&&input.length<=maxFile,'文件大小须在 2 MiB 以内');
  const text=decode(input),lower=text.toLowerCase();
  check(!retired.some(x=>fileHash===x||lower.includes(x)),'该输入已停用');
  let source=Buffer.from(text),importer=null;
  if(kind==='osm'){
    check(/^\s*(?:<\?xml[^>]*>\s*)?<osm(?:\s|>)/i.test(text)&&!/<!(?:DOCTYPE|ENTITY)|\0/i.test(text),
      '仅支持 UTF-8 OSM XML，不允许实体声明');
    const raw=join(folder,'input.osm'),out=join(folder,'snapshot.json');
    await writeFile(raw,input,{flag:'wx'});
    importer={format:'osm',mapId:'osm-'+fileHash.slice(0,16),floorHeight:3,...(estimates?{draftHeights:estimates}:{})};
    try{await sourceFromMap({...importer,input:raw,out});}
    catch{throw new Rejected('OSM 导入失败。请核对建筑轮廓、节点完整性和本机 MAP_IMPORT_PYTHON 环境。');}
    source=await readFile(out);
  }
  check(source.length<=16*1024*1024,'导入结果过大，请缩小范围');
  const doc=checkSource(source);
  check(!(denyName&&new RegExp(denyName,'i').test(doc.mapId+' '+doc.title))&&
    !retired.includes(doc.source.sha256)&&!retired.includes(sha(source)),'该地图已停用');
  const buildings=doc.parcels.filter(p=>p.planningAction==='building'&&!p.host);
  const heightGaps=kind==='osm'?buildings.filter(p=>p.height==null&&p.heightSource==='unknown').map(p=>p.id):[];
  if(estimates)check(!heightGaps.length,'还有建筑未指定试算高度，请核对完整名单。');
  const heights=kind==='osm'?Object.fromEntries(buildings.map(p=>[p.id,{height:p.height,heightSource:p.heightSource}])):{};
  const required=buildings.map(p=>p.id);
  return {source,kind,fileHash,importer,heightGaps,heights,required,attribution:doc.source.attribution??'',mapId:doc.mapId};
}

async function runMap(folder,job,approved){
  const source=join(folder,'source.json');
  await writeFile(source,job.source,{flag:'wx'});
  const map=await openMap({source,output:folder});
  const inputId=map.inputId;
  const intake=await map.dispatch({stage:'intake',inputId});
  const roster=await readFile(join(map.folder,'intake.json'));
  const fingerprint=sha(roster),payload=JSON.parse(roster);
  check(fingerprint===intake.result.evidence.intake&&inputId===payload.inputSha256&&
    payload.entities.length===intake.result.entities&&payload.entities.length>0,'名单与地图不匹配');
  const entities=payload.entities.map(e=>({id:e.id,name:e.name,category:e.route?.category??'待分类',...job.heights[e.id]}));
  const summary={kind:job.kind,mapId:job.mapId,fileHash:job.fileHash,importer:job.importer,
    attribution:job.attribution,inputId,fingerprint,entities,heightGaps:job.heightGaps,revision:intake.result.sourceRevision};
  if(!approved)return summary;
  check(approved===fingerprint&&inputId===job.inputId,'名单变化，请重新核对');
  check(!job.heightGaps.length,'有缺高建筑。请补充数据或先核对试算名单。');
  map.approveRoster(approved);
  const white=await map.dispatch({stage:'white',inputId});
  const glb=await map.glb();
  check(glb.length<=32*1024*1024&&sha(glb)===white.result.evidence.model,'白模过大或指纹不一致');
  const b=Buffer.from(glb);
  const doc=JSON.parse(decode(b.subarray(20,20+b.readUInt32LE(12))));
  const present=new Set();
  for(const node of doc.nodes||[]){
    for(const part of doc.meshes?.[node.mesh]?.primitives||[]){
      const {parcelId,role}=part.extras||{};
      if(parcelId&&!['ground','site','road','water'].includes(role)&&doc.accessors[part.attributes.POSITION]?.count>=3)present.add(parcelId);
    }
  }
  const missing=job.required.filter(id=>!present.has(id));
  check(!missing.length,'白模缺少建筑网格，请核对轮廓或高度 · '+missing.slice(0,4).join('、'));
  const recipe={schema:'gamemaptool.analysis/1',buildingMeshes:[...present],status:'candidate',...summary,
    approved,steps:[intake,white],modelSHA:sha(glb)};
  return {recipe,model:glb.toString('base64')};
}

// Client input never selects paths, commands, tools, URLs or assets.
export function createAnalysis({origin,retired=[],denyName='',temp=tmpdir()}){
  const local=new URL(origin);
  if(local.origin!==origin||local.hostname!=='127.0.0.1'||local.protocol!=='http:')throw Error('Loopback origin required');
  const jobs=new Map();
  let busy=false;
  function forget(ticket){
    const job=jobs.get(ticket);
    if(job)clearTimeout(job.timer);
    jobs.delete(ticket);
  }
  async function processRequest(body,white){
    const folder=await mkdtemp(join(temp,'gmt-analysis-'));
    try{
      if(white){
        check(exact(body,['ticket','inputId','approved']),'请先核对名单');
        const job=jobs.get(body.ticket);
        check(job&&job.expires>Date.now()&&body.inputId===job.inputId&&body.approved===job.fingerprint,
          '名单已过期或指纹不符，请重新导入');
        forget(body.ticket);
        return await runMap(folder,job,body.approved);
      }
      const job=await snapshot(body,folder,retired,denyName);
      const result=await runMap(folder,job);
      const ticket=randomUUID();
      if(jobs.size>=4)forget(jobs.keys().next().value);
      const timer=setTimeout(()=>forget(ticket),ttl);timer.unref();
      const expires=Date.now()+ttl;
      jobs.set(ticket,{...job,inputId:result.inputId,fingerprint:result.fingerprint,timer,expires});
      return {...result,ticket,expires};
    }finally{
      await rm(folder,{recursive:true,force:true,maxRetries:2});
    }
  }
  return async function handleAnalysis(req,res){
    if(!routes.includes(req.url))return false;
    const send=(status,data)=>{
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',
        'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'});
      res.end(JSON.stringify(data));return true;
    };
    if(req.method!=='POST'||req.headers.host!==local.host||req.headers.origin!==origin||
       !['127.0.0.1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)||req.headers['content-type']!=='application/json')
      return send(403,{error:'仅允许本机同源请求'});
    if(busy)return send(409,{error:'正在处理其他地图，请稍后再试'});
    busy=true;
    try{
      const body=await readBody(req);
      return send(200,await processRequest(body,req.url===routes[1]));
    }catch(e){
      return send(400,{error:e instanceof Rejected?e.message:'无法处理地图，请检查输入格式、坐标、高度及运行依赖。'});
    }finally{busy=false;}
  };
}
