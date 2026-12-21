import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inflateSync,deflateSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {visualFrame} from '../tools/visual-frame.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
const reg=new Map([['portal',{partId:'p',assetId:'a',surfaceId:'s',instanceId:'i',role:'arch',id:66052}]]);
const raw=Buffer.from([0,1,255,255,0,0,0,0,0,2,0,0,0,1,0,0]);
const wire=deflateSync(raw);
const header=Buffer.from('89504e470d0a1a0a0000000d494844520000000200000002','hex');
const meta={W:2,H:2,table:['background','portal','outside'],wireSha256:hash(wire),rgbSha256:hash(header)};
const decode=png=>inflateSync(png.subarray(41,41+png.readUInt32BE(33)));
test('ID elevation, row inversion, non-target exclusion and mapped depth',()=>{
 const result=visualFrame(meta,header,wire,reg);
 assert.deepEqual([...decode(result.ids)],[0,0,0,0,1,2,4,0,1,2,4,0,0,0]);
 assert.deepEqual([...decode(result.depth)],[0,0,0,0,0,0,0,0,255,255,255,255,255,255]);
 assert.equal(result.scoped,2);
});
test('fail on unknown ID, mismatched bitmap size or wire, and repeated aliases',()=>{
 for(const patch of [{table:['background','portal']},{W:3},{wireSha256:'x'},{table:['background','portal','portal']}]){
  assert.throws(()=>visualFrame({...meta,...patch},header,wire,reg))
 }
 const copy=new Map(reg);copy.set('alias',copy.get('portal'));
 assert.throws(()=>visualFrame(meta,header,wire,copy));
});
