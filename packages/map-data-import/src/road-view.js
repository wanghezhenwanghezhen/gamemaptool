import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import Grid from './roads/grid.cjs';
import RoadInput from './roads/source.cjs';
import Delivery from './roads/delivery.cjs';
export const digest=buf=>createHash('sha256').update(buf).digest('hex');
const need=(v,msg)=>{if(!v)throw Error(msg)};
const json=b=>JSON.parse(b.toString('utf8').replace(/^\uFEFF/,''));
export function snapshot(bytes,review){
  const project=json(bytes),data=RoadInput.fromSource(project),s=data.s;
  s.inputSha256=digest(bytes);
  if(review){
    const doc=json(fs.readFileSync(review)),byId=new Map(s.roads.map(r=>[r.id,r]));
    need(doc.revision===s.revision&&Array.isArray(doc.changes),'Stale road review');
    for(const row of doc.changes){
      const {id,actor,reason,evidence,widthM,rank}=row,r=byId.get(id);
      need(r&&!r.review&&[actor,reason,evidence].every(v=>typeof v==='string'&&v.trim()),'Invalid road review '+id);
      need((widthM!=null||rank!=null)&&(widthM==null||Number.isFinite(widthM)&&widthM>=.1&&widthM<=150)
        &&(rank==null||Number.isInteger(rank)&&rank>=0&&rank<=5),'Invalid width or rank '+id);
      r.review={id,actor,reason,evidence,widthM,rank};
    }
  }
  return data;
}
function plan(project,bytes){
  const rects=project.roads.map(r=>({rect:r.rect,id:r.id,rank:r.road?.rank??null,grade:r.road?.grade??'未分级',
    widthU:r.road?.widthU??null,evidence:r.road?.evidence,color:r.road?.color||'#91a69c'}));
  return {schema:'map-data-import.roads/1',revision:project.revision,inputSha256:digest(bytes),settings:{
    network:'plan',mode:'plan',grade:'all',visible:true,color:true},rects,lines:[],cellCount:rects.length};
}
export function roadView(opt){
  const {input,out,review,roadNetwork='full',roadGrade=roadNetwork==='main'?'main':'all',metersPerCell=10,roadSnap=false}=opt;
  need(input&&out,'Supply --input and --out');
  for(const k of Object.keys(opt))need(['input','out','review','roadNetwork','roadGrade','metersPerCell','roadSnap'].includes(k),'Unknown option '+k);
  const buf=fs.readFileSync(input),project=json(buf);
  let data;
  if(project.source.format==='plan-image'){
    need(!review&&Object.keys(opt).length===2,'Use the calibrated road legend for plan images');
    data=plan(project,buf);
  }else{
    const {s,opt:settings}=snapshot(buf,review);
    const scale=Number(metersPerCell),snap=String(roadSnap)==='true';
    need(['true','false'].includes(String(roadSnap))&&!(snap&&roadNetwork==='main'),'Invalid road snap');
    need(Number.isInteger(scale)&&scale>=10&&scale<=200,'Source scale must be 10–200 m per cell');
    const g=Grid.build(s,{...settings,scale,snap,mode:roadGrade,network:roadNetwork});
    data=Delivery.pack(g);
  }
  fs.mkdirSync(path.dirname(out),{recursive:true});
  fs.writeFileSync(out,JSON.stringify(data),{flag:'wx'});
  return {out,revision:data.revision,settings:data.settings,lines:data.lines.length,rectangles:data.rects.length};
}
