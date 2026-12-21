// Convert the renderer's native bottom-up RG16 ID + BA16 depth readback to
// RGB24 wire layers for offline inspection. No object may be inferred from RGB.
import {inflateSync,deflateSync,crc32} from 'node:zlib';
import {createHash} from 'node:crypto';
const sha=data=>createHash('sha256').update(data).digest('hex');
function word(n){const b=Buffer.alloc(4);b.writeUInt32BE(n);return b}
function block(id,data){
  const payload=Buffer.concat([Buffer.from(id,'ascii'),data]);
  return Buffer.concat([word(data.length),payload,word(crc32(payload))]);
}
function png(w,h,scan){
  const head=Buffer.concat([word(w),word(h),Buffer.from([8,2,0,0,0])]);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),block('IHDR',head),
    block('IDAT',deflateSync(scan)),block('IEND',Buffer.alloc(0))]);
}
export function visualFrame(info,rgb,wire,registry){
  const {W,H,table,wireSha256,rgbSha256}=info;
  if(![W,H].every(x=>Number.isSafeInteger(x)&&x>=1&&x<=8192)||W*H>16777216||
    !Array.isArray(table)||table.length>65536||table[0]!=='background'||table.length!==new Set(table).size||
    sha(wire)!==wireSha256||sha(rgb)!==rgbSha256)throw Error('Invalid frame or metadata');
  if(rgb.length<24||rgb.readUInt32BE(16)!==W||rgb.readUInt32BE(20)!==H||
     rgb.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw Error('Expected matched PNG');
  const raw=inflateSync(wire,{maxOutputLength:W*H*4});
  if(raw.length!==W*H*4)throw Error('Truncated frame');
  const ids=new Set(),keys=new Set();
  for(const [name,p] of registry){
    const a=[p.instanceId,p.assetId,p.partId,p.surfaceId];
    const k=JSON.stringify(a);
    if(!name||name==='background'||!Number.isSafeInteger(p.id)||p.id<1||p.id>16777215||
       [...a,p.role].some(x=>typeof x!=='string'||!x.trim())||ids.has(p.id)||keys.has(k))throw Error('Invalid part registry');
    ids.add(p.id);keys.add(k)
  }
  const stride=3*W+1,parts=Buffer.alloc(stride*H),depth=Buffer.alloc(stride*H,255);
  let scoped=0;
  const labels=table.map(k=>registry.get(k)?.id??0);
  for(let y=0;y<H;y++){
    depth[y*stride]=0;
    for(let x=0;x<W;x++){
      const n=((H-1-y)*W+x)*4,i=raw.readUInt16BE(n),out=y*stride+1+x*3;
      if(i>=labels.length)throw Error('Unknown picking ID');
      if(labels[i]){parts.writeUIntBE(labels[i],out,3);scoped++}
      if(i)depth.writeUIntBE(Math.round(16777215*raw.readUInt16BE(n+2)/65535),out,3);
    }
  }
  return {ids:png(W,H,parts),depth:png(W,H,depth),scoped,
    depthEncoding:'uint24 big endian window-space depth (source precision 16 bits)'};
}
