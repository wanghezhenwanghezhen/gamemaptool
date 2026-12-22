import test from 'node:test';
import assert from 'node:assert/strict';
import {studioResources,studioPath} from '../tools/studio.mjs';

test('studio pins the complete final pass, including cache-busted imports',async()=>{
  const resources=await studioResources();
  const seen=new Set();
  function visit(path){
    if(seen.has(path))return;
    seen.add(path);
    const source=resources.get(path);
    assert.ok(source,path);
    for(const [,name] of source.toString().matchAll(/\bfrom\s+['"]\.\/([^'"]+)['"]/g)){
      visit(studioPath('/studio/'+name,resources));
    }
  }
  visit('/studio/post.js');
  assert.equal(seen.size,7);
  assert.equal(resources.size,seen.size);
  for(const url of ['/studio/post.js?v=000000000000','/studio/../post.js','/studio/post.js?file=x','/studio/session.js'])
    assert.equal(resources.has(studioPath(url,resources)),false);
  assert.equal(typeof (await import('../studio/post.js')).createPost,'function');
});
