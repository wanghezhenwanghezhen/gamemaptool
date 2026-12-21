import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {join,extname} from 'node:path';
import {root,runtime,lock,revision,verify,sha} from './sync.mjs';
import {openMap,example} from '../src/pipeline.mjs';
import {resolveSkill} from '../src/router.mjs';
const host='127.0.0.1',port=Number(process.env.PORT||18986);
const origin='http://'+host+':'+port;
await verify();
const sample=await readFile(example),inputId=sha(sample);
const resources=new Map();
const add=async (url,file)=>resources.set(url,await readFile(file));
for(const f of ['index.html','app.mjs','style.css'])await add('/'+f,join(root,'demo',f));
for(const f of ['router.mjs','scene.mjs','landmark.mjs','surfaces.mjs'])await add('/src/'+f,join(root,'src',f));
for(const f of Object.keys(lock.studio.files))await add('/studio/'+f.split('/').pop(),join(runtime,'studio',f));
for(const f of ['build/three.module.js','examples/jsm/loaders/GLTFLoader.js','examples/jsm/controls/OrbitControls.js','examples/jsm/utils/BufferGeometryUtils.js','examples/jsm/geometries/RoundedBoxGeometry.js'])
  await add('/three/'+f,join(root,'node_modules/three',f));
resources.set('/meta',Buffer.from(JSON.stringify({inputId,revision,names:JSON.parse(sample).parcels.map(p=>p.name)})));
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.html':'text/html','':'application/json'};
let busy=false,model;
const server=http.createServer(async(req,res)=>{
  const send=(code,data,type='application/json')=>{
    res.writeHead(code,{'content-type':type,'cache-control':'no-store','X-Content-Type-Options':'nosniff',
      'Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'self'; connect-src 'self' blob:; script-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'"});
    res.end(Buffer.isBuffer(data)?data:JSON.stringify(data));
  };
  if(req.headers.host!==host+':'+port)return send(403,{error:'Host'});
  const url=req.url==='/'?'/index.html':req.url;
  if(req.method==='GET'){
    if(model&&url==='/sample.glb')return send(200,model,'model/gltf-binary');
    return resources.has(url)?send(200,resources.get(url),mime[extname(url)]):send(404,{error:'Unknown asset'});
  }
  if(req.method!=='POST'||url!=='/sample'||req.headers.origin!==origin||req.headers['content-type']!=='application/json')return send(403,{error:'Local sample only'});
  if(busy)return send(409,{error:'Busy'});
  busy=true;
  try{
    let text='';req.setEncoding('utf8');
    for await(const part of req){text+=part;if(text.length>9000)throw Error('Request too long');}
    const reqData=JSON.parse(text);
    const stage=resolveSkill(reqData);
    if(!['intake','white'].includes(stage)||reqData.inputId!==inputId)throw Error('Wrong sample');
    const map=await openMap();
    if(stage==='white'){
      await map.dispatch({stage:'intake',inputId});
      map.approveRoster(reqData.approved);
    }
    const reply=await map.dispatch(reqData);
    if(stage==='white')model=await map.glb();
    send(200,reply);
  }catch(e){send(400,{error:e.message.slice(0,160)});}
  finally{busy=false;}
});
server.listen(port,host,()=>console.log(origin));
