import fs from 'node:fs';
import path from 'node:path';
import {isDeepStrictEqual as same} from 'node:util';
import {cityIdentity} from './city-identity.js';

export function checkPair(opt,input,intake,hash){
  const expected=cityIdentity(input);
  const entities=intake.entities?.map(e=>e.id);
  if(!expected||intake.mapId!==input.mapId||!same(entities?.sort(),input.parcels.map(p=>p.id).sort()))
    throw Error('City entity list differs from source');
  const near=path.dirname(opt.input);
  const file=path.join(near,'city-pair.json');
  let pairSha256=null;
  if(fs.existsSync(file)){
    const bytes=fs.readFileSync(file), pair=JSON.parse(bytes);
    if(pair.schema!=='city-pair/1'||pair.mapId!==input.mapId||pair.revision!==input.revision||!intake.whiteIdentity)
      throw Error('City pair header mismatch');
    for(const key of ['source','intake','planning','locations','roster']){
      const data=fs.readFileSync(key==='source'?opt.input:key==='intake'?opt.intake:path.join(near,key+'.json'));
      if(pair.files[key+'.json']!==hash(data)||JSON.parse(data).revision!==input.revision)
        throw Error('City file mismatch: '+key);
    }
    pairSha256=hash(bytes);
  }
  if(intake.whiteIdentity!==undefined&&!same(expected,intake.whiteIdentity))
    throw Error('City member address mismatch');
  return {...expected,origin:pairSha256?'pinned-pair':intake.whiteIdentity?'intake':'legacy-derived',pairSha256};
}

export function checkCityModels(book,scene,production,root,hash){
  function inspect(bytes,expected){
    const doc=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
    const found=new Map(expected.map(x=>[JSON.stringify([x.parcelId,x.memberId]),x]));
    for(const node of doc.nodes){
      for(const prim of doc.meshes?.[node.mesh]?.primitives??[]){
        const ex=prim.extras;
        if(!ex||ex.parcelId!==node.extras?.parcelId)throw Error('Missing or crossed city parcel');
        const key=JSON.stringify([ex.parcelId,ex.memberId]);
        if(!found.has(key)&&ex.protected&&ex.role!=='building')continue;
        const row=found.get(key);
        if(!row||Object.keys(row).some(k=>!same(row[k],ex[k])))throw Error('Unexpected city primitive '+key);
        found.delete(key);
      }
    }
    if(found.size)throw Error('Incomplete city model');
  }
  inspect(scene,book.parts);
  const byId=new Map();
  for(const row of book.parts){
    if(!byId.has(row.parcelId))byId.set(row.parcelId,[]);
    byId.get(row.parcelId).push(row);
  }
  for(const entity of production.entities){
    const output=entity.cards.find(c=>c.stage==='white')?.outputs.find(o=>o.kind==='model');
    const expected=byId.get(entity.id)??[];
    if(!expected.length&&!output)continue;
    if(!output)throw Error('Missing city model '+entity.id);
    const bytes=fs.readFileSync(path.join(root,output.file));
    if(hash(bytes)!==output.sha256)throw Error('City model changed');
    inspect(bytes,expected);
    byId.delete(entity.id);
  }
  if(byId.size)throw Error('City production incomplete');
  return {...book,sceneSha256:hash(scene)};
}
