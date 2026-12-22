import {readFile,writeFile,rename,lstat,readdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {studioResources} from './studio.mjs';
import {release,stages} from '../src/router.mjs';

export const root=fileURLToPath(new URL('../',import.meta.url));
export const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const read=name=>readFile(join(root,name));
const bytes=obj=>Buffer.from(JSON.stringify(obj,null,2)+'\n');
async function replace(name,data) {
  const path=join(root,name),tmp=path+'.'+randomUUID();
  await writeFile(tmp,data,{flag:'wx'});
  await rename(tmp,path);
}
async function list(dir,relative='') {
  const files={};
  const path=join(root,dir,relative);
  assert((await lstat(path)).isDirectory(),'Unlinked module directory required');
  for(const name of (await readdir(path)).sort()) {
    const info=await lstat(join(path,name));
    if(info.isDirectory()&&['__pycache__','node_modules'].includes(name))continue;
    const key=relative+name;
    assert(/^(?:[a-z0-9_-][a-z0-9._-]*|\.gitignore|\.gitattributes)$/i.test(name)
      && !/\.(?:key|pem|log|pyc|zip|blend)$/i.test(name),'Unexpected module path '+key);
    if(info.isDirectory())Object.assign(files,await list(dir,key+'/'));
    else {
      assert(info.isFile(),'Unexpected link '+key);
      files[key]=sha(await read(dir+'/'+key));
    }
  }
  return files;
}
export async function snapshot() {
  assert((await lstat(join(root,'packages'))).isDirectory());
  const modules={};
  for(const [k,name] of Object.entries({intake:'map-data-import',white:'map-white-model',workflow:'map-production-workflow'})) {
    const path='packages/'+name;
    modules[k]={path,files:await list(path)};
  }
  const tools=JSON.parse(await read(modules.workflow.path+'/tools.json')).tools;
  assert.equal(tools.length,2);
  for(const [i,k] of ['intake','white'].entries()){
    const pkg=JSON.parse(await read(modules[k].path+'/package.json'));
    const file=i===0?'work-order.mjs':'work-order-model.mjs';
    const digest=modules[k].files['bin/'+file];
    assert(digest);
    assert.deepEqual(tools[i],{package:modules[k].path.slice(9),version:pkg.version,file,sha256:digest},'Check workflow/tools.json');
  }
  assert((await lstat(join(root,'studio'))).isDirectory());
  const files={};
  for(const [route,data] of await studioResources(root)) {
    assert((await lstat(join(root,route))).isFile());
    files[route.slice('/studio/'.length)]=sha(data);
  }
  modules.studio={path:'studio',files};
  return {schema:'gamemaptool.modules/1',modules};
}
export async function coreLock(moduleBytes) {
  const files={'modules.lock.json':sha(moduleBytes)};
  const required=['package-lock.json','studio/lock.json','tools/studio.mjs','tools/sync.mjs','tools/modules.mjs',
    'src/dispatch.mjs','src/router.mjs','src/context.mjs','src/pipeline.mjs','src/scene.mjs','src/city.mjs','src/placement.mjs','src/city-tools.mjs',
    ...stages.flatMap(k=>['manifest.json','example.json','SKILL.md','prompt.md'].map(n=>'skills/'+k+'/'+n))];
  for(const path of required)files[path]=sha(await read(path));
  return {repository:'wanghezhenwanghezhen/gamemaptool',release,files};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  if(process.argv[2]!=='--write')throw Error('Use npm run lock after reviewing module changes');
  const data=bytes(await snapshot()),core=bytes(await coreLock(data));
  await replace('modules.lock.json',data);
  await replace('packages/prompt-lite/core.lock.json',core);
  console.log('Locked local modules and Prompt Lite',sha(data));
}
