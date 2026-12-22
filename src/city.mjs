import {placementCheck} from './placement.mjs';
import {join} from 'node:path';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {isDeepStrictEqual as same} from 'node:util';
import {sha} from '../tools/sync.mjs';
import {execute} from './router.mjs';

const names=['source','intake','roster','planning','locations'];
const check=(ok,reason)=>{if(!ok)throw Error('City handoff: '+reason);};
const ids=arr=>arr.map(x=>x.id).sort();
const address=x=>JSON.stringify([x.instanceId,x.assetId,x.partId,x.surfaceId]);
function verifyModel(bytes,book){
  check(bytes.length>=20&&bytes.toString('ascii',0,4)==='glTF'&&bytes.readUInt32LE(4)===2&&
    bytes.readUInt32LE(8)===bytes.length&&bytes.toString('ascii',16,20)==='JSON','invalid GLB');
  const end=20+bytes.readUInt32LE(12);
  check(end<=bytes.length,'GLB size');
  const doc=JSON.parse(bytes.subarray(20,end));
  check(doc.extras?.revision===book.revision&&doc.extras.mapId===book.mapId,'GLB revision');
  const rows=new Map(book.parts.map(x=>[address(x),x])),seen=new Set();
  for(const node of doc.nodes){
    if(node.mesh==null)continue;
    for(const prim of doc.meshes[node.mesh].primitives){
      const row=prim.extras;
      check(row?.parcelId&&row.parcelId===node.extras?.parcelId,'GLB parcel');
      const key=address(row);
      check(!seen.has(key)&&JSON.parse(key).every(v=>typeof v==='string'&&v.trim()),'GLB identity');
      seen.add(key);
      const expected=rows.get(key);
      if(!expected){
        check(row.protected===true&&['road','ground','site','water'].includes(row.role),'unexpected GLB part');
        continue;
      }
      check(Object.keys(expected).every(k=>same(row[k],expected[k])),'GLB member mismatch');
      rows.delete(key);
    }
  }
  check(!rows.size,'incomplete GLB');
}
async function readPair(directory,pin){
  const raw=await readFile(join(directory,'city-pair.json'));
  check(sha(raw)===pin,'untrusted pair');
  const pair=JSON.parse(raw),data={},files={'city-pair.json':raw};
  check(pair.schema==='city-pair/1'&&pair.mapId&&pair.revision,'header');
  for(const name of names){
    const filename=name+'.json',bytes=await readFile(join(directory,filename));
    check(sha(bytes)===pair.files[filename],filename+' changed');
    files[filename]=bytes;
    data[name]=JSON.parse(bytes);
    check(data[name].revision===pair.revision,filename+' revision');
  }
  const {source,intake,planning,locations,roster}=data,game=source.layout?.game;
  check(source.schema==='map-edit-assist.source/1'&&game?.policy==='city'&&source.mapId===pair.mapId,'source');
  check(intake.schema==='map-edit-assist.intake/1'&&intake.mapId===pair.mapId&&
    intake.inputSha256===pair.files['source.json']&&intake.configSha256===null,'intake');
  const parcels=ids(source.parcels),book=intake.whiteIdentity;
  check(parcels.length&&new Set(parcels).size===parcels.length&&same(parcels,ids(intake.entities))&&
    same(parcels,roster.selected.map(x=>x.sourceId).sort()),'roster');
  check(game.cityDesign?.brief&&same(planning.brief,game.cityDesign.brief)&&same(locations.blocks,game.blocks)&&
    same(locations.triggers,game.events)&&same(locations.story,game.story)&&same(locations.legs,game.legs),'planning');
  check(book?.schema==='white-identity/2'&&book.scope==='massing'&&book.revision===pair.revision&&book.mapId===pair.mapId,'identity');
  const required=new Set(source.parcels.flatMap(p=>p.members.map(m=>JSON.stringify([p.id,m.id]))));
  const found=new Set();
  for(const row of book.parts){
    const key=[row.instanceId,row.assetId,row.partId,row.surfaceId];
    check(key.every(v=>typeof v==='string'&&v.trim()&&v.length<=220)&&!found.has(JSON.stringify(key))&&
      required.delete(JSON.stringify([row.parcelId,row.memberId])),'ambiguous or unexpected part');
    found.add(JSON.stringify(key));
  }
  check(!required.size&&found.size,'missing parts');
  return {pair,data,files};
}

// Host owns both the trusted digest and the compatible local runner. They never
// come from a prompt. The default path requires explicit roster approval.
export async function openCity({directory,output,pairSha256,whiteRunner,previewOnly=false}){
  check(typeof whiteRunner==='function'&&typeof previewOnly==='boolean','runner or mode');
  const {pair,files,data}=await readPair(directory,pairSha256);
  await mkdir(output,{recursive:true});
  const folder=await mkdtemp(join(output,'city-'));
  for(const [name,buf] of Object.entries(files))await writeFile(join(folder,name),buf,{flag:'wx'});
  const inputId=pairSha256,dest=join(folder,'white');
  const evidence={pairSha256,revision:pair.revision,source:pair.files['source.json'],intake:pair.files['intake.json'],previewOnly};
  let status='new',working=false,model;
  const run={
    intake(){
      check(status==='new','already started');
      status='roster';
      return {entities:structuredClone(data.intake.entities),evidence:{...evidence}};
    },
    async white(){
      check(status==='approved'||(previewOnly&&status==='roster'),'roster approval required');
      await whiteRunner({input:join(folder,'source.json'),intake:join(folder,'intake.json'),out:dest});
      await readPair(folder,pairSha256);
      const read=name=>readFile(join(dest,name));
      const manifest=JSON.parse(await read('manifest.json'));
      check(manifest.schema==='map-edit-assist.source-analysis/1'&&manifest.mapId===pair.mapId&&
        manifest.revision===pair.revision&&manifest.inputSha256===evidence.source&&manifest.intakeSha256===evidence.intake&&
        manifest.objects===data.source.parcels.length&&manifest.status==='draft','analysis mismatch');
      const checked=async name=>{
        const bytes=await read(name);
        check(sha(bytes)===manifest.files[name],name+' checksum');
        return bytes;
      };
      const book=JSON.parse(await checked('white-identity.json'));
      const checks=JSON.parse(await checked('city-checks.json'));
      const bytes=await checked('scene.glb');
      model=sha(bytes);
      check(book.pairSha256===inputId&&book.sceneSha256===model&&book.revision===pair.revision&&
        book.mapId===pair.mapId&&book.schema==='white-identity/2'&&book.scope==='massing'&&
        same(book.parts,data.intake.whiteIdentity.parts)&&checks.schema==='map-white-model.city/1'&&
        checks.revision===pair.revision&&same(checks.brief,data.planning.brief),'white result mismatch');
      verifyModel(bytes,book);
      status='ready';
      return {objects:manifest.objects,parts:book.parts.length,reports:manifest.reports,checks,
        evidence:{...evidence,model,review:'pending',roster:previewOnly?'preview-only':'approved'}};
    }
  };
  return {folder,inputId,
    async reviewReplacement(proposal,receipts={}){
      check(status==='ready'&&!working,'not ready');
      await readPair(folder,pairSha256);
      check(proposal?.whiteSHA===model&&sha(await readFile(join(dest,'scene.glb')))===model,'white model changed');
      const parcel=data.source.parcels.find(p=>p.id===proposal.sourceId);
      const review=placementCheck(parcel,proposal,receipts);
      return {...review,pairSha256,whiteSHA:model,sceneHash:proposal.sceneHash,previewOnly};
    },
    approveRoster(pin){
      check(!working&&!previewOnly&&status==='roster'&&pin===inputId,'no matching roster');
      status='approved';
    },
    async dispatch(request){
      check(!working,'busy');working=true;
      try{
        await readPair(folder,pairSha256);
        const reply=await execute(request,{inputId,run});
        await writeFile(join(folder,reply.job.stage+'-receipt.json'),JSON.stringify(reply,null,2),{flag:'wx'});
        return reply;
      }finally{working=false;}
    },
    async glb(){
      check(!working&&status==='ready','not ready');
      await readPair(folder,pairSha256);
      const bytes=await readFile(join(dest,'scene.glb'));
      check(sha(bytes)===model,'model changed');
      return bytes;
    }
  };
}
