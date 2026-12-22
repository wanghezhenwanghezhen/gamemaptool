import {test} from 'node:test';
import assert from 'node:assert/strict';
import {siteResources,studioSite} from '../tools/studio-site.mjs';
import {studioResources} from '../tools/studio.mjs';
test('editor, map and gallery are mounted from the pinned tree and share the same post modules',async()=>{
 const files=await siteResources();
 for(const [k,b] of await studioResources())assert.deepEqual(files.get(k.replace('/studio/','/studio/src/')),b);
 for(const k of ['index.html','hub.html','map-art.html','water.html','r04-gallery/index.html','r04-gallery/P03.glb','src/stage-tools.js','global-style/post.html'])
   assert(files.has('/studio/'+k),k);
 for(const [k,b] of files){
   if(k.endsWith('.html'))for(const [,href] of b.toString().matchAll(/(?:href|src)="([^"]+)"/g)){
     if(/^(?:#|https?:|data:)/.test(href))continue;
     const link=new URL(href,'http://unit.test'+k);
     assert(['/studio/','/index.html'].includes(link.pathname)||files.has(link.pathname),k+' -> '+href);
   }
   if(!k.endsWith('.js')&&!k.endsWith('.mjs')||b.length>400000)continue;
   for(const [,target] of b.toString().matchAll(/(?:from\s*|import\s*\(\s*|import\s*)['"](\.{1,2}\/[^'"]+)['"]/g)){
     const path=new URL(target,'http://unit.test'+k);
     assert(files.has(path.pathname),k+' -> '+target);
   }
 }
 const serve=await studioSite();
 function call(url,method='GET'){
   let status,bytes;
   const handled=serve({url,method},{writeHead(n){status=n;},end(body){bytes=body;}});
   return {status,bytes,handled};
 }
 for(const path of ['../package.json','%2e%2e/NOTICE','local-shop-review/baseline.glb','src/not-here.js','.gitattributes','api/palettes/hkia.json'])
   assert.equal(call('/studio/'+path).status,404);
 assert.equal(call('/studio/index.html','POST').status,404);
 assert.equal(call('/studio/index.html','HEAD').bytes,undefined);
 assert.equal(call('/studio/index.html?tool=shader').status,200);
 assert.equal(call('/studio/').status,200);
 assert.equal(call('/studio2/').handled,false);
});
