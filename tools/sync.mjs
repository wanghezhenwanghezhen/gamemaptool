import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {root,sha,snapshot,coreLock} from './modules.mjs';

export {root,sha};
const bytes=await readFile(join(root,'modules.lock.json'));
export const lock=JSON.parse(bytes);
export const revision=sha(bytes);
export const runtime=join(root,'packages');
export async function verify() {
  const actual=await snapshot();
  assert.deepEqual(actual,lock,'Bundled module mismatch');
  const lite=JSON.parse(await readFile(join(runtime,'prompt-lite/core.lock.json')));
  assert.deepEqual(await coreLock(bytes),lite,'Prompt Lite core mismatch');
  return Object.values(actual.modules).reduce((n,entry)=>n+Object.keys(entry.files).length,0);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  if(process.argv.length!==2)throw Error('Local verification only. No source directory required.');
  console.log('Verified',await verify(),'local module files at',revision);
}
