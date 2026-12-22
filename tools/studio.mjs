import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const modules=['post','solar-film','map-art-kernel','subject-depth','style-channels','style-paint','art-directions'].map(x=>x+'.js');

// Only the listed final-pass modules can be exposed by this host.
export async function studioResources(root=fileURLToPath(new URL('../',import.meta.url))){
  const dir=join(root,'studio');
  const {files}=JSON.parse(await readFile(join(dir,'lock.json'),'utf8'));
  if(Object.keys(files).length!==modules.length)throw Error('Unexpected studio lock');
  const resources=new Map();
  for(const name of modules){
    const bytes=await readFile(join(dir,name));
    const hash=createHash('sha256').update(bytes).digest('hex');
    if(hash!==files[name])throw Error('Studio hash mismatch '+name);
    for(const [,path] of bytes.toString('utf8').matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)){
      const [,target,version]=/^\.\/([a-z-]+\.js)(?:\?v=([a-f0-9]{12}))?$/.exec(path)??[];
      if(!modules.includes(target)||(version&&!files[target]?.startsWith(version)))
        throw Error('Studio dependency mismatch '+path);
    }
    resources.set('/studio/'+name,bytes);
  }
  return resources;
}

// Resolve only the exact digest of a known module. Keep all other URLs unchanged.
export function studioPath(url,resources){
  const match=/^(\/studio\/[a-z-]+\.js)\?v=([a-f0-9]{12})$/.exec(url);
  if(!match)return url;
  const bytes=resources.get(match[1]);
  return bytes&&createHash('sha256').update(bytes).digest('hex').startsWith(match[2])?match[1]:url;
}
