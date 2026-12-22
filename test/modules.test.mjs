import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {verify,root,runtime,lock,sha} from '../tools/sync.mjs';

test('the local module lock and the two packaged job scripts agree',async t=>{
  const count=await verify();
  assert(count>100);
  assert.equal(lock.schema,'gamemaptool.modules/1');
  assert.equal(runtime,join(root,'packages'));
  const cwd=await mkdtemp(join(tmpdir(),'gmt-order-'));
  t.after(()=>rm(cwd,{recursive:true,force:true}));
  const wf=join(runtime,'map-production-workflow');
  const run=(...args)=>spawnSync(process.execPath,[join(wf,'scripts/prepare.mjs'),...args],{cwd,encoding:'utf8'});
  const {tools}=JSON.parse(await readFile(join(wf,'tools.json')));
  const dest=join(cwd,'.map-tools');
  const other=join(cwd,'other');
  await mkdir(other);
  for(const tool of tools){
    const bytes=await readFile(join(runtime,tool.package,'bin',tool.file));
    await writeFile(join(other,tool.file),tool===tools[0]?bytes:'bad');
  }
  const bad=run('--from',other);
  assert.equal(bad.status,1);
  assert.match(bad.stderr,/Input mismatch/);
  await assert.rejects(readFile(join(dest,tools[0].file)),{code:'ENOENT'});
  assert.equal(run().status,0);
  for(const tool of tools)assert.equal(sha(await readFile(join(dest,tool.file))),tool.sha256);
  assert.match(run().stdout,/Created 0/);
  const existing=join(dest,tools[1].file);
  await writeFile(existing,'user');
  assert.match(run().stderr,/Existing script differs/);
  assert.equal(await readFile(existing,'utf8'),'user');
});
