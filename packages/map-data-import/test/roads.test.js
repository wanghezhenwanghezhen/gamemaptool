import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import Grid from '../src/roads/grid.cjs';
import RoadInput from '../src/roads/source.cjs';
import {roadPreview} from '../src/road-preview.js';

const run=(file,args,opt={})=>execFileSync(process.execPath,
  [fileURLToPath(new URL('../bin/'+file,import.meta.url)),...args],
  {encoding:'utf8',stdio:['pipe','pipe','pipe'],...opt});
const way=(id,type,x,y,tags={})=>({id:'way/'+id,tags:{highway:type,...tags},nodes:[String(x),String(y)],xy:[[x,10],[y,10]]});
const network=[
  way(1,'trunk_link',40,60),way(2,'trunk_link',20,40),way(3,'trunk',0,20,{name:'东二环'}),
  way(4,'trunk_link',80,100),way(5,'primary',5,20,{'width:carriageway':'8 m',width:'12',lanes:'4'}),
  way(6,'secondary',60,80,{lanes:'2'}),way(7,'tertiary',0,30,{width:'10 ft'}),
  way(8,'footway',20,35),way(9,'service',10,120),way(10,'motorway',120,135),
  way(11,'primary',140,150,{expressway:'yes'}),way(12,'pedestrian',50,100,{area:'yes'}),
  way(13,'construction',10,12),way(14,'proposed',10,15),way(15,'abandoned',10,12)
];
const source=()=>({schema:'map-edit-assist.source/1',revision:'example',units:{horizontal:'m',vertical:'m'},
  title:'</script><script>alert(1)</script>$&',source:{format:'osm',network:structuredClone(network),transform:{origin:[1000,2000]}},
  parcels:[{id:'b',name:'院落',height:12,heightSource:'osm.height',
    geometry:{type:'Polygon',coordinates:[[[0,0],[10,0],[10,15],[0,15],[0,0]]]}}]});
function temp(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'road-test-'));
  t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
  return name=>path.join(dir,name);
}

test('OSM ranks, connected ramp chains, width units, precedence and excluded features',()=>{
  const {rows,summary}=RoadInput.classify(network);
  assert.deepEqual(rows.slice(0,11).map(r=>r.rank),[5,5,5,4,4,3,2,0,1,5,5]);
  assert.deepEqual(rows.slice(0,3).map(r=>r.gradeBasis),['connected-trunk-link','connected-trunk-link','trunk-name']);
  assert.equal(rows[10].gradeBasis,'expressway=yes');
  assert.deepEqual(rows.slice(4,9).map(r=>r.widthM),[8,6.5,3.048,2,4]);
  assert.deepEqual(summary.byWidth,{'宽度标注':2,'车道推算':1,'等级估宽':8});
  assert.deepEqual(summary.excluded,{'highway-area':1,'inactive-highway':3});
  assert.equal(summary.included,11);
  assert.equal(rows[11].included,false);
  assert.equal(summary.total,15);
  assert.equal(RoadInput.classify([]).summary.included,0);
});

test('view filters retain full graph, preserve overlaps and separate metric, half-cell and main roads',()=>{
  const input=source(),{s,opt}=RoadInput.fromSource(input);
  const g=Grid.build(s,opt);
  assert.equal(g.exact,true);
  assert.equal(g.buildings[0].overlap,true);
  assert.equal(g.buildings[0].x,0);
  assert.deepEqual(s.origin,[1000,2000]);
  const half=Grid.build(s,{...opt,snap:true});
  assert.equal(half.step,0.5);
  assert.deepEqual(g.tiles,half.tiles);
  const main=Grid.build(s,{...opt,network:'main',mode:'main'});
  assert.equal(main.activeRoads.length,8);
  assert.equal(main.tileRanks[0],5);
  const pure=Grid.exportMap(main,true);
  assert.ok(pure.map.blocks.some(b=>b.kind==='road'));
  assert.ok(pure.map.blocks.filter(b=>b.kind==='road').every(b=>b.w===5&&b.h===5&&b.x%5===0&&b.y%5===0));
  const plain=Grid.fromJSON(pure);
  assert.deepEqual(Grid.exportMap(Grid.build(plain.s,plain.opt),true),pure);
  const saved=Grid.exportMap(main);
  const back=Grid.fromJSON(saved);
  assert.equal(Grid.build(back.s,{...back.opt,network:'full',mode:'all'}).activeRoads.length,11);
  assert.throws(()=>Grid.build({...back.s,roadScope:'main'},opt),/剔除/);
  assert.throws(()=>Grid.build(s,{...opt,network:'main',mode:'car'}),/次干路/);
  assert.deepEqual(input,source());
});

test('read a versioned profile and reject stale width or missing annotations',()=>{
  const input=source(),{rows,summary}=RoadInput.classify(input.source.network);
  input.source.roadClassification=summary;
  input.source.network.forEach((way,i)=>{way.road=rows[i]});
  const {s,opt}=RoadInput.fromSource(input);
  assert.equal(Grid.build(s,opt).activeRoads[0].gradeBasis,'connected-trunk-link');
  input.source.network[0].tags.width='9';
  assert.throws(()=>RoadInput.fromSource(input),/变更/);
  delete input.source.network[0].road;
  assert.throws(()=>RoadInput.fromSource(input),/不完整/);
});

test('empty, invalid and version-mismatched inputs do not invent road classes',()=>{
  const j=source();
  j.source.network=[];
  const {s,opt}=RoadInput.fromSource(j);
  assert.equal(Grid.build(s,opt).tiles.size,0);
  j.source.roadClassification={profile:'future'};
  assert.throws(()=>RoadInput.fromSource(j),/版本/);
  delete j.source.roadClassification;
  j.source.network=[{...network[0],xy:[[NaN,2],[1,2]]}];
  assert.throws(()=>RoadInput.fromSource(j),/几何/);
  j.source.format='plan-image';
  assert.throws(()=>RoadInput.fromSource(j),/OSM/);
  const courtyard={title:'hole',width:50,depth:50,roads:[Grid.road('way/1',{highway:'footway'},[[20,25],[30,25]])],
    volumes:[{id:'c',name:'',polygons:[[Grid.rect(0,0,50,50)[0][0],Grid.rect(10,10,30,30)[0][0]]]}]};
  assert.equal(Grid.build(courtyard,opt).buildings[0].overlap,false);
});

test('standalone and MCP previews escape labels, guard output and preserve old source bytes',t=>{
  const p=temp(t),input=p('source.json'),out=p('roads.html');
  const bytes=JSON.stringify(source());fs.writeFileSync(input,bytes);
  const result=roadPreview({input,out,roadNetwork:'main'});
  assert.equal(result.display,'5x5');
  assert.ok(!fs.readFileSync(out,'utf8').includes(source().title));
  assert.throws(()=>roadPreview({input,out}),/EEXIST/);
  assert.throws(()=>roadPreview({input,out,roadNetwork:'main',roadSnap:true}),/half/);
  assert.throws(()=>roadPreview({input,out,metersPerCell:1}),/10/);
  const req={jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'road_preview',
    arguments:{input,out:p('mcp.html'),roadGrade:'express',roadSnap:true}}};
  const mcp=JSON.parse(run('mcp.js',[],{input:JSON.stringify(req)+'\n'}));
  const report=JSON.parse(mcp.result.content[0].text);
  assert.equal(report.lines,5);
  assert.equal(report.display,'half-cell');
  assert.equal(fs.readFileSync(input,'utf8'),bytes);
});

test('actual OSM XML can contain only roads with an explicit preview, and rejects plan-image',t=>{
  const p=temp(t),input=p('道路.osm'),out=p('result.json'),html=p('inspect.html');
  fs.writeFileSync(input,'<osm version="0.6"><node id="1" lat="35" lon="118"/><node id="2" lat="35.001" lon="118.001"/><way id="42"><nd ref="1"/><nd ref="2"/><tag k="highway" v="primary"/><tag k="lanes" v="3"/></way></osm>');
  const args=['--input',input,'--map-id','test','--out',out,'--road-preview',html];
  assert.throws(()=>run('map-data-import.js',['plan-image',...args]),/OSM/);
  assert.ok(!fs.existsSync(out));
  const result=JSON.parse(run('map-data-import.js',['osm',...args]));
  assert.equal(result.scope,'road-preview-only');
  assert.equal(result.roadPreview.lines,1);
  const {source}=JSON.parse(fs.readFileSync(out));
  assert.equal(source.network[0].road.widthM,9.75);
  assert.deepEqual(source.network[0].nodes,['1','2']);
  assert.ok(fs.existsSync(html));
  assert.throws(()=>run('map-data-import.js',['osm',...args]),/new .html/);
  assert.equal(JSON.parse(run('map-data-import.js',['road-preview','--input',out,'--out',p('next.html'),'--road-grade','primary'])).lines,1);
});
