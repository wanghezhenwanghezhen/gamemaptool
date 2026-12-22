import {readFile,writeFile,rename,lstat,readdir} from 'node:fs/promises';
import {join,resolve,extname} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {studioResources} from './studio.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const base=join(root,'studio','web'), lock=join(root,'studio/site.lock.json');
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript',
  '.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg',
  '.glb':'model/gltf-binary','.md':'text/plain; charset=utf-8','.txt':'text/plain; charset=utf-8'};
async function collect(){
  const result=new Map();
  async function walk(sub=''){
    const dir=join(base,sub);
    assert((await lstat(dir)).isDirectory(),'Invalid directory');
    for(const name of (await readdir(dir)).sort()){
      if(name==='.gitattributes')continue;
      const path=join(dir,name),id=sub+name,info=await lstat(path);
      assert(/^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(name)&&!name.startsWith('local-')&&!name.endsWith('.local.json'),'Invalid web file '+id);
      if(info.isDirectory())await walk(id+'/');
      else{
        assert(info.isFile()&&(Object.hasOwn(mime,extname(name))||name==='LICENSE'),'Unsupported web file '+id);
        const key='/studio/'+id;
        result.set(key,await readFile(path));
      }
    }
  }
  await walk();
  for(const [route,b] of await studioResources(root)){
    const key=route.replace('/studio/','/studio/src/');
    assert(!result.has(key),'Duplicate studio module '+key);
    result.set(key,b);
  }
  return result;
}
function manifest(files){
  return Object.fromEntries([...files].map(([name,b])=>[name,createHash('sha256').update(b).digest('hex')]));
}
export async function siteResources(){
  const files=await collect();
  assert.deepEqual(manifest(files),JSON.parse(await readFile(lock)),'Studio resource mismatch');
  return files;
}
export async function studioSite(){
  const files=await siteResources();
  return function serve(req,res){
    const [path]=req.url.split('?');
    if(!path.startsWith('/studio/'))return false;
    const key=path==='/studio/'?'/studio/hub.html':path;
    const body=files.get(key);
    if(!body||!['GET','HEAD'].includes(req.method)){res.writeHead(404);res.end();return true;}
    res.writeHead(200,{'Content-Type':mime[extname(key)]||'text/plain','Content-Length':body.length,
      'Cross-Origin-Resource-Policy':'same-origin','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff',
      'Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' blob: data:; worker-src 'self' blob:; object-src 'none'; frame-ancestors 'self'; base-uri 'none'"});
    res.end(req.method==='HEAD'?undefined:body);
    return true;
  };
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  if(process.argv[2]==='--write'){
    const tmp=lock+'.'+randomUUID();
    await writeFile(tmp,JSON.stringify(manifest(await collect()),null,2)+'\n',{flag:'wx'});
    await rename(tmp,lock);
  }
  console.log('Verified studio routes:',(await siteResources()).size);
}
