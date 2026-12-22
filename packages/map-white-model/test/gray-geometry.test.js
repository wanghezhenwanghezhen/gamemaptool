import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {grayMaster} from '../src/gray-master.js';

test('geometry catalog retains all three legacy recipes and publishes v2 controls',()=>{
 const cli=fileURLToPath(new URL('../bin/map-white-model.js',import.meta.url));
 const doc=JSON.parse(execFileSync(process.execPath,[cli,'geometry-profiles'],{encoding:'utf8'}));
 assert.equal(doc.schema,'architectural-geometry-presets/2');
 assert.deepEqual(doc.versions,[1,2]);
 assert.equal(doc.defaultVersion,2);
 assert.equal(doc.strength.default,2);
 assert.deepEqual(Object.keys(doc.profiles).sort(),['architectural-edge','lowpoly-cut','soft-miniature']);
 for(const spec of Object.values(doc.profiles)){
  for(const [key,[lo,hi]] of Object.entries(doc.parameterRanges)){
   assert.ok(spec[key]>=lo&&spec[key]<=hi,key);
  }
 }
 assert.match(execFileSync(process.execPath,[cli,'--help'],{encoding:'utf8'}),/--geometry-style/);
});

test('mistyped recipe arguments do not silently produce an unstyled model',()=>{
 assert.throws(()=>grayMaster({geometryStyles:'test'}),/Unknown gray option/);
});

