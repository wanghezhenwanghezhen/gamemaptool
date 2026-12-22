import {createHash} from 'node:crypto';
// Run from an isolated working directory. Arguments are assigned by the operator.
import assert from 'node:assert/strict';
import {join,resolve} from 'node:path';
import {mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {dispatchPrompt} from '../../src/dispatch.mjs';
const root=resolve(process.argv[2] || '.');
const output=await mkdtemp(resolve('prompt-check-'));
const moduleAt=k=>import(pathToFileURL(join(root,k)));
const manifest=JSON.parse(await readFile(new URL('./core.lock.json',import.meta.url),'utf8'));
const hash=b=>createHash('sha256').update(b).digest('hex');
for(const [name,digest] of Object.entries(manifest.files))
  assert.equal(hash(await readFile(join(root,name))),digest,'Install matching core '+name);
assert.equal(hash(await readFile(new URL('../../src/dispatch.mjs',import.meta.url))),manifest.files['src/dispatch.mjs']);
const sync=await moduleAt('tools/sync.mjs');
const router=await moduleAt('src/router.mjs');
assert.equal(router.release,manifest.release);
const {context,proposeRequest}=await moduleAt('src/context.mjs');
const {openMap}=await moduleAt('src/pipeline.mjs');
const ex=JSON.parse(await readFile(new URL('./examples.json',import.meta.url),'utf8'));
const report={started:new Date(),node:process.version,release:router.release,moduleLock:sync.revision,
  moduleFiles:await sync.verify(),hashes:{},contexts:[],rejected:[]};
for(const p of ['src/router.mjs','src/context.mjs','src/scene.mjs','src/pipeline.mjs','src/city.mjs','package-lock.json']) {
  report.hashes[p]=sync.sha(await readFile(join(root,p)));
}
const session=await openMap({output});
const mapHost={router,session,inputId:session.inputId};
const read=(scope,p)=>readFile(join(scope==='hub'?root:join(sync.runtime,'map-production-workflow'),p),'utf8');
for(const stage of router.stages) {
  const docs=await context(ex[stage],mapHost,read);
  assert.equal(docs.texts.length,5);assert.equal(docs.stage,stage);
  report.contexts.push({stage,link:docs.link,refs:docs.references,skillSha256:sync.sha(docs.texts[0])});
}
async function reject(name,fn,expected) {
  await assert.rejects(async()=>fn(),expected);
  report.rejected.push(name);
}
const url=router.skillURL('intake');
await reject('root-only',()=>dispatchPrompt(mapHost,{prompt:url.replace('skills/intake/','')}),/Unregistered/);
await reject('multiple-URLs',()=>dispatchPrompt(mapHost,{prompt:url+' '+router.skillURL('white')}),/exactly one/);
await reject('unknown-origin',()=>dispatchPrompt(mapHost,{prompt:url.replace('github.com','example.invalid')}),/Unregistered/);
await reject('unpinned-main',()=>dispatchPrompt(mapHost,{prompt:router.skillURL('intake','main')}),/pinned/);
await reject('injected-host',()=>dispatchPrompt(mapHost,{...ex.intake,approved:true}),/Expected prompt/);
await reject('unexpected-parameter',()=>dispatchPrompt(mapHost,{prompt:url,params:{path:'not-a-file'}}),/Unknown parameter/);
await reject('old-version',()=>dispatchPrompt({...mapHost,inputId:'stale'},ex.intake),/revision changed/);
await reject('unbound-target',()=>dispatchPrompt(mapHost,ex.shading),/Select a registered part/);
await reject('absent-session',()=>dispatchPrompt({router},ex.intake),/Host session/);
await reject('no-runner',()=>router.execute({inputId:session.inputId,...ex.intake},mapHost),/No registered runner/);
await reject('bad-receipt',()=>dispatchPrompt({...mapHost,session:{inputId:session.inputId,dispatch:async()=>({status:'candidate'})}},ex.intake),/Unverified/);
await reject('proposed-approval',()=>proposeRequest(ex.shading,mapHost,read,async()=>({approved:true})),/Invalid proposal/);
await reject('missing-approval',()=>dispatchPrompt(mapHost,ex.white),/roster approval/);
const intake=await dispatchPrompt(mapHost,ex.intake);
await reject('wrong-approval',()=>session.approveRoster('missing'),/Roster changed/);
// The built-in public example is the only input this test can approve.
session.approveRoster(intake.result.evidence.intake);
const white=await dispatchPrompt(mapHost,ex.white),glb=await session.glb();
assert.equal(white.result.evidence.model,sync.sha(glb));
assert.equal(Object.keys(white.result.reports).length,4);
report.map={scope:'packaged example only',inputId:session.inputId,roster:intake.result.evidence.intake,
  model:sync.sha(glb),objects:white.result.objects,reports:Object.keys(white.result.reports)};
report.browser='skipped';
if(process.argv[3]){
 const {verifyBrowser}=await import('./verify-browser.mjs');
 report.browser=await verifyBrowser({sync,ex,root,output,glb,playwright:resolve(process.argv[3])});
}
report.finished=new Date();
await writeFile(join(output,'report.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify({output,checkedContexts:report.contexts.length,map:report.map,rejected:report.rejected.length,browser:report.browser},null,2));
