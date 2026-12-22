import {readFile,writeFile,lstat,mkdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('../../',import.meta.url));
const lock=JSON.parse(await readFile(new URL('../tools.json',import.meta.url)));
const args=process.argv.slice(2);
if(args.length && !(args.length===2 && args[0]==='--from' && args[1]))
  throw Error('Usage: node prepare.mjs [--from directory]');
const dir=resolve('.map-tools');
const info=path=>lstat(path).catch(err=>{if(err.code!=='ENOENT')throw err;});
const current=await info(dir);
if(current&&!current.isDirectory()) throw Error('Expected unlinked .map-tools directory');
const expected=[['map-data-import','work-order.mjs'],['map-white-model','work-order-model.mjs']];
assert.equal(lock.schema,'gamemaptool.work-order/1');
assert.deepEqual(lock.tools.map(t=>[t.package,t.file]),expected);
const pending=[];
for(const tool of lock.tools){
  const src=join(args[1]||join(root,tool.package,'bin'),tool.file);
  assert((await lstat(src)).isFile(),'Expected regular input');
  const bytes=await readFile(src);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),tool.sha256,'Input mismatch '+tool.file);
  const dest=join(dir,tool.file),found=await info(dest);
  if(!found)pending.push({dest,bytes});
  else if(!found.isFile()||!(await readFile(dest)).equals(bytes))throw Error('Existing script differs: '+tool.file);
}
if(!current)await mkdir(dir);
for(const {dest,bytes} of pending)await writeFile(dest,bytes,{flag:'wx'});
console.log('Verified',lock.tools.length,'local scripts. Created',pending.length);
