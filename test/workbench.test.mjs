import test from 'node:test';
import assert from 'node:assert/strict';
import {buildWorkbench} from '../tools/workbench.mjs';
import {nativeProfile,pavilion} from '../tools/profile.mjs';
import {openScene} from '../src/scene.mjs';
import {skillURL,resolveSkill,release} from '../src/router.mjs';
import {sha} from '../tools/sync.mjs';
test('host verifies one facade and refuses a different source or grant',async()=>{
 const p=pavilion(),{model,book}=p;
 assert.equal(book.slots.filter(x=>!x.protected).length,1);
 assert.equal(sha(model),book.modelSHA);
 assert.throws(()=>nativeProfile(model,{assetId:book.assetId,target:book.slots[0].key}));
 const html=await buildWorkbench({profile:p});
 assert.ok(html.includes('GameMapTool')&&html.includes('attachAnalysis')&&html.includes('restoreWhite'));
 assert.doesNotMatch(html,/__META__|__MODEL__|__MODULES__|http:\/\/127\.0\.0\.1:18986/);
 await assert.rejects(buildWorkbench({profile:{model:model.subarray(4),book}}),/different model/);
 assert.equal(release,'v0.6.0');
 assert.equal(resolveSkill({prompt:skillURL('post','v0.2.0')}),'post');
});
test('a geometry lock overrides the host allow-list even for a paintable wall',async()=>{
 const session=openScene({parts:new Map([['a',{geometryLocked:true,protected:false}]]),inputId:'m',allowed:{geometry:['a']}});
 await assert.rejects(session.dispatch({stage:'geometry',target:'a',inputId:session.inputId,params:{width:1.15}}),/Geometry locked/);
 assert.equal(session.snapshot().ops.length,0);
});
