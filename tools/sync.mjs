import { readFile,writeFile,mkdir,rename,stat,rm } from 'node:fs/promises';
import { createHash,randomUUID } from 'node:crypto';
import { fileURLToPath,pathToFileURL } from 'node:url';
import { resolve,dirname,join } from 'node:path';
import assert from 'node:assert/strict';
export const root=fileURLToPath(new URL('../',import.meta.url));
export const sha=x=>createHash('sha256').update(x).digest('hex');
const bytes=await readFile(join(root,'upstreams.lock.json'));
export const lock=JSON.parse(bytes);
export const revision=sha(bytes);
export const runtime=join(root,'.runtime',revision);
const files=Object.entries(lock).flatMap(([key,entry])=>{
  assert(/^wanghezhenwanghezhen\/[\w-]+$/.test(entry.repo)&&/^[a-f0-9]{40}$/.test(entry.commit));
  return Object.entries(entry.files).map(([path,digest])=>{
    assert(/^[a-zA-Z0-9_./-]+$/.test(path)&&!path.includes('..')&&!path.startsWith('/'));
    return {url:'https://raw.githubusercontent.com/'+entry.repo+'/'+entry.commit+'/'+path,name:key+'/'+path,digest};
  });
});
export async function verify(at=runtime){
  for(const {name,digest} of files) assert.equal(sha(await readFile(join(at,name))),digest,'Invalid pinned file '+name);
  return files.length;
}
async function sync(source){
  if(await stat(runtime).catch(()=>null)) return verify();
  const tmp=join(root,'.runtime-'+randomUUID());
  const queue=[...files];
  async function worker(){
    while(queue.length){
      const {name,digest,url}=queue.shift();
      let data;
      if(source) data=await readFile(join(source,name));
      else {
        for(let n=0;n<3;n++){
          try{
            const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(25000)});
            if(!r.ok) throw Error(url+' HTTP '+r.status);
            data=Buffer.from(await r.arrayBuffer());break;
          }catch(e){if(n===2)throw e;}
        }
      }
      assert.equal(sha(data),digest,'Digest mismatch '+name);
      const dest=join(tmp,name);
      await mkdir(dirname(dest),{recursive:true});await writeFile(dest,data,{flag:'wx'});
    }
  }
  try{
    const status=await Promise.allSettled(Array.from({length:5},worker));
    const fail=status.find(x=>x.status==='rejected');if(fail)throw fail.reason;
    await verify(tmp);
    await mkdir(dirname(runtime),{recursive:true});await rename(tmp,runtime);
    return verify();
  }finally{await rm(tmp,{recursive:true,force:true});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  console.log('Verified',await sync(process.argv[2]),'files at',revision);
}
