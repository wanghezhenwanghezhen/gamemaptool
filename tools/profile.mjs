import {Color,BoxGeometry} from 'three';
import {partAddress} from '../src/scene.mjs';
import {sha} from './sync.mjs';

// The host selects a trusted, fully identified static model and one explicit facade.
// This helper never loads linked buffers, network images or paths from the file.
export function nativeProfile(model,{name,assetId,target,geometry=false,span,kind,swatches}){
  const bytes=Buffer.from(model);
  if(bytes.toString('ascii',0,4)!=='glTF'||bytes.readUInt32LE(4)!==2||bytes.readUInt32LE(8)!==bytes.length)throw Error('Invalid GLB');
  const doc=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
  if([...(doc.buffers||[]),...(doc.images||[])].some(r=>r.uri))throw Error('Embedded resources required');
  const slots=[],counts={},keys=new Set();
  for(const [nodeIndex,n] of doc.nodes.entries()){
    if(n.mesh==null)continue;
    for(const [primitive,p] of doc.meshes[n.mesh].primitives.entries()){
      const r=p.extras||{},key=partAddress(r),m=doc.materials[p.material],v=m.pbrMetallicRoughness;
      const editable=key===target;
      if(!n.name||!m.name||!r.entityId||!r.memberId||!r.materialIntent||r.assetId!==assetId||keys.has(key)||
          (p.mode??4)!==4||r.protected!==!editable||editable&&(!['wall','main-wall','facade'].includes(r.role)||
            m.alphaMode&&m.alphaMode!=='OPAQUE'||/glass|glazing|玻璃/i.test(r.materialIntent)||geometry&&r.geometryLocked!==false))
        throw Error('Invalid host binding '+key);
      keys.add(key);
      const region=editable?'wall':['roof','glazing','openings','paving'].includes(r.role)?r.role:'protected';
      counts[region]=(counts[region]||0)+1;
      slots.push({...r,key,mesh:n.mesh,primitive,node:n.name,nodeIndex,id:String(slots.length+1),material:p.material,materialName:m.name,
        originalHex:'#'+new Color().fromArray(v.baseColorFactor||[1,1,1]).getHexString().toUpperCase(),
        roughness:v.roughnessFactor??1,metalness:v.metallicFactor??1,region,editable,
        triangles:doc.accessors[p.indices??p.attributes.POSITION].count/3});
    }
  }
  const wall=slots.find(r=>r.editable);
  if(!wall||slots.filter(r=>r.material===wall.material).length!==1)throw Error('Expected an exclusive facade');
  const book={name,kind,assetId,wall,modelSHA:sha(bytes),baselineSHA:sha(bytes),geometry,counts,slots,span,
    totalTriangles:slots.reduce((a,r)=>a+r.triangles,0),swatches:swatches||[
      {name:'紫藤',hex:'#B793D0'},{name:'陶土',hex:'#BC5864'},{name:'远山',hex:'#6392A8'}]};
  return {book,model:bytes};
}

// A distributable pavilion for the public checkout. No external model is required.
export function pavilion(){
  const doc={asset:{version:'2.0',generator:'GameMapTool'},scene:0,scenes:[{nodes:[]}],nodes:[],meshes:[],materials:[],accessors:[],bufferViews:[]};
  let length=0,target;
  const chunks=[],assetId='pavilion-01';
  function attr(a){
    a=new Float32Array(a);
    const i=chunks.length,b=Buffer.from(a.buffer);
    doc.bufferViews.push({buffer:0,byteOffset:length,byteLength:b.length});length+=b.length;chunks.push(b);
    const axes=[0,1,2].map(k=>a.filter((_,j)=>j%3===k));
    doc.accessors.push({bufferView:i,componentType:5126,count:a.length/3,type:'VEC3',min:axes.map(v=>Math.min(...v)),max:axes.map(v=>Math.max(...v))});
    return i;
  }
  function box(role,color,x,y,z,w,h,d,angle=0){
    const i=doc.nodes.length,partId=role+'-'+i,name=partId,editable=role==='facade';
    const extras={parcelId:'square',instanceId:'reading-room',entityId:'library',memberId:'pavilion',
      partId,assetId,surfaceId:'finish',role,materialIntent:role,protected:!editable,geometryLocked:!editable};
    if(editable)target=partAddress(extras);
    const g=new BoxGeometry(w,h,d).toNonIndexed().rotateZ(angle).translate(x,y,z);
    doc.materials.push({name:'finish-'+partId,pbrMetallicRoughness:{baseColorFactor:[...new Color(color).toArray(),1],roughnessFactor:.8,metallicFactor:0}});
    doc.nodes.push({name,mesh:i});doc.scenes[0].nodes.push(i);
    doc.meshes.push({primitives:[{extras,material:i,attributes:{POSITION:attr(g.attributes.position.array),NORMAL:attr(g.attributes.normal.array)}}]});
  }
  const beam=0x855336,metal=0x245562,sky=0x82b2b9;
  box('paving',0xb7ada2,0,.13,0,14,.26,9);
  box('facade',0xf0cb8a,0,2.5,0,12,4.5,7);
  for(const s of [-1,1]){
    box('roof',metal,s*3.49,5.54,0,7.28,.32,9.2,-s*.285);
    for(let k=-4;k<=4;k++)box('roof',0x467b80,s*3.49,5.74,k,7.28,.09,.065,-s*.285);
    for(let i=0;i<3;i++){
      const x=s*(1.67+i*1.59);
      box('openings',beam,x,2.48,3.55,1.28,2.32,.16);
      box('glazing',sky,x,2.53,3.65,1.10,2.05,.07);
      box('openings',beam,x,2.49,3.715,.06,2.15,.07);
      box('openings',beam,x,3,3.715,1.22,.07,.07);
      box('openings',beam,s*6.05,2.33,2.1-i*2.1,.14,2.7,1.5);
      box('glazing',sky,s*6.14,2.38,2.1-i*2.1,.05,2.46,1.28);
    }
    box('openings',beam,s*5.8,2.45,3.85,.27,4.54,.27);
    for(let i=0;i<13;i++)box('protected',0xcb8852,s*(i+.5)*.46,4.72+(1-i/13)*.905,0,.46,(1-i/13)*1.81,6.98);
  }
  box('roof',0x193f52,0,6.67,0,.31,.28,9.42);
  box('openings',beam,0,4.23,3.8,12.7,.32,.64);
  box('openings',0x31515a,0,1.86,3.56,1.88,3.2,.2);
  box('openings',0xe8ae64,0,1.65,3.7,.08,2.76,.1);
  box('paving',0xd7d1c3,0,.07,4.82,3.5,.14,.76);
  doc.buffers=[{byteLength:length}];
  const data=Buffer.from(JSON.stringify(doc)),size=Math.ceil(data.length/4)*4,head=Buffer.alloc(20+size+8,32);
  head.write('glTF');head.writeUInt32LE(2,4);head.writeUInt32LE(head.length+length,8);
  head.writeUInt32LE(size,12);head.write('JSON',16);data.copy(head,20);
  head.writeUInt32LE(length,20+size);head.write('BIN\0',24+size);
  return nativeProfile(Buffer.concat([head,...chunks]),{assetId,target,name:'林间阅览室',kind:'公共建筑 · 教学项目',span:21,geometry:true});
}
