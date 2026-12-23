import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createAnalysis} from '../tools/analysis.mjs';
import {sha,runtime} from '../tools/sync.mjs';
import {example} from '../src/pipeline.mjs';

test('analysis accepts only local snapshots, then rechecks the exact roster before exporting',async t=>{
  assert.throws(()=>createAnalysis({origin:'https://example.org'}),/Loopback/);
  let handler;
  const server=createServer(async(req,res)=>{
    if(!await handler(req,res)){res.writeHead(404);res.end();}
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>server.close());
  const origin='http://127.0.0.1:'+server.address().port;
  handler=createAnalysis({origin});
  async function post(stage,body,status=200,from=origin){
    const res=await fetch(origin+'/api/analysis/'+stage,{method:'POST',
      headers:{origin:from,'Content-Type':'application/json'},body:JSON.stringify(body)});
    const data=await res.json();
    assert.equal(res.status,status,data.error);
    return data;
  }
  const packet=(text,kind='source')=>({text,sha256:sha(text),kind});
  await post('intake',{kind:'sample'},403,'https://example.org');
  await post('intake',{kind:'sample',input:'other'},400);
  await post('white',{},400);
  for(const estimates of [{},{'way/1':0},{'way/1':1001},{'way/1':'6'},{arbitrary:6}]){
    await post('intake',{...packet('<osm/>','osm'),estimates},400);
  }
  await post('intake',{kind:'sample',estimates:{'way/1':6}},400);
  const text=await readFile(example,'utf8');
  const city=JSON.parse(text);city.layout.game={policy:'city'};
  await post('intake',packet(JSON.stringify(city)),400);
  await post('intake',packet(JSON.stringify({...JSON.parse(text),assets:[{file:'secret.glb'}]})),400);
  await post('intake',packet('<!DOCTYPE osm><osm/>','osm'),400);
  await post('intake',{...packet(text),sha256:sha('bad')},400);
  async function approve(r){
    assert.ok(r.entities.length);
    assert.match(r.fingerprint,/^[0-9a-f]{64}$/);
    assert.ok(!r.model);
    const body={ticket:r.ticket,inputId:r.inputId,approved:r.fingerprint};
    await post('white',{...body,approved:sha('stale')},400);
    await post('white',{...body,inputId:sha('other')},400);
    const {model,recipe}=await post('white',body);
    const glb=Buffer.from(model,'base64');
    assert.equal(glb.toString('ascii',0,4),'glTF');
    assert.equal(sha(glb),recipe.modelSHA);
    assert.deepEqual(recipe.buildingMeshes.slice().sort(),r.entities.map(e=>e.id).sort());
    assert.equal(recipe.steps[0].result.evidence.intake,body.approved);
    assert.equal(recipe.steps[1].result.evidence.model,recipe.modelSHA);
    assert.deepEqual(recipe.entities,r.entities);
    assert.ok(!('ticket' in recipe));
    await post('white',body,400);
  }
  const sample=await post('intake',{kind:'sample'});
  const source=await post('intake',packet(text));
  assert.equal(sample.inputId,source.inputId);
  assert.equal(sample.fingerprint,source.fingerprint);
  assert.notEqual(sample.ticket,source.ticket);
  await approve(source);
  if(process.env.MAP_IMPORT_PYTHON){
    const osm=await readFile(join(runtime,'map-data-import/examples/block.osm'),'utf8');
    const r=await post('intake',packet(osm,'osm'));
    assert.equal(r.fileHash,sha(osm));
    assert.equal(r.importer.floorHeight,3);
    await approve(r);
    const unknown=packet(osm.replace('<tag k="height" v="8"/>',''),'osm');
    const first=await post('intake',unknown);
    assert.deepEqual(first.heightGaps,['way/101']);
    await post('white',{ticket:first.ticket,inputId:first.inputId,approved:first.fingerprint},400);
    await post('intake',{...unknown,estimates:{'way/102':6}},400);
    const estimated=await post('intake',{...unknown,estimates:{'way/101':6}});
    assert.equal(first.fileHash,estimated.fileHash);
    assert.notEqual(first.fingerprint,estimated.fingerprint);
    assert.equal(estimated.entities.find(e=>e.id==='way/101').heightSource,'design.placeholder');
    assert.equal(estimated.entities.find(e=>e.id==='way/102').height,9);
    await approve(estimated);
    t.diagnostic('OSM height proposals preserve known levels, require review and generate meshes');
  }else t.diagnostic('OSM import requires MAP_IMPORT_PYTHON and was not run.');
});
