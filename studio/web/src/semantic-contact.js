import {evaluateLandscapeContact} from './landscape-contact.mjs';

const categories = new Map(Object.entries({
  ground:'support', registeredSiteSurface:'support', perforatedGround:'support', substrate:'support',
  path:'path',paving:'path',road:'path',footway:'path','park-path':'path','park-path-stone':'path',
  'south-walk-inside':'path','south-walk-center':'path','south-walk-outside':'path','door-carpet':'path',
  'turf-surface':'grass',grass:'grass',water:'water','park-water-surface':'water',
  'park-shore-dry':'shore','park-shore-wet':'shore',shore:'shore'
}));
function readTag(mesh,key){
  const own=mesh.geometry?.userData?.[key]??mesh.userData?.[key];if(own!==undefined)return own;
  for(let p=mesh.parent;p;p=p.parent)if(p.userData?.[key]!==undefined)return p.userData[key];
  return null;
}
function boxOf(T,mesh){
  if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
  return mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
}
function faces(T,mesh,accept){
  const geometry=mesh.geometry,position=geometry.attributes.position;
  if(!position||mesh.isInstancedMesh||mesh.isSkinnedMesh)return;
  const idx=geometry.index,length=idx?.count??position.count,verts=[new T.Vector3(),new T.Vector3(),new T.Vector3()];
  for(let i=0;i+2<length;i+=3){
    for(let j=0;j<3;j++)verts[j].fromBufferAttribute(position,idx?idx.getX(i+j):i+j).applyMatrix4(mesh.matrixWorld);
    const [a,b,c]=verts;
    const twiceArea=(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
    if(Math.abs(twiceArea)<1e-7||Math.max(a.y,b.y,c.y)-Math.min(a.y,b.y,c.y)>.015)continue;
    accept(verts,i/3,twiceArea);
  }
}
const xz=v=>v.map(p=>[p.x,p.z]);
async function hashString(v){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),n=>n.toString(16).padStart(2,'0')).join('');}
export async function reviewContact(T,root,clicked,host){
  root.updateWorldMatrix(true,true);
  const parcel=String(readTag(clicked,'parcelId')??'selection');
  const entity=host.entity(clicked),instance=String(readTag(clicked,'instanceId')??entity?.id??clicked.name??'selection');
  const realUnit=root.userData.ringWorld || root.userData.semanticUnits==='m' || readTag(clicked,'units')==='m';
  const limits=host.record()?.semanticGeometry??[];
  const version=root.userData.ringWorld?.sha256??host.key(),geometryRevision=await hashString(JSON.stringify([version,limits]));
  const input={schema:'qianyu.landscape-contact/1',phase:host.stage==='geometry'?'gray':'assembled',units:'m',worldId:String(root.userData.testMapId||host.key()),
    geometryRevision,instances:[],surfaces:[]};
  const evidence={kind:'actual-horizontal-triangles',parcelId:parcel,instanceId:instance,unitsKnown:!!realUnit,truncated:false,note:''};
  if(realUnit){
    const meshes=entity?.members??[clicked],build=[];
    for(const mesh of meshes)if(mesh.isMesh&&!categories.has(readTag(mesh,'role'))&&!mesh.isInstancedMesh&&!mesh.isSkinnedMesh)build.push(mesh);
    const boxes=build.map(m=>boxOf(T,m));const bounds=new T.Box3().makeEmpty();for(const b of boxes)bounds.union(b);
    const doors=[];
    function keepDoor(o){
      const point=o.userData?.thresholdPoint;
      if(Array.isArray(point)&&point.length===3&&point.every(Number.isFinite)){
        const pos=new T.Vector3().fromArray(point).applyMatrix4(o.matrixWorld);
        doors.push({id:'entrance-'+doors.length,point:pos.toArray()});
      }
    }
    let doorRoot=entity?.root??clicked;doorRoot.traverse(keepDoor);
    for(let i=0;i<build.length;i++){
      if(boxes[i].min.y>bounds.min.y+.045)continue;
      faces(T,build[i],(vs,tri)=>{
        if(vs.some(p=>Math.abs(p.y-bounds.min.y)>.045))return;
        if(input.instances.length>=2800){evidence.truncated=true;return;}
        input.instances.push({id:'foot-'+i+'-'+tri,parcelId:parcel,footprint:xz(vs),baseY:vs.reduce((sum,v)=>sum+v.y,0)/3,
          entrances:doors.slice(0,32)});
      });
    }
    const near=bounds.clone().expandByScalar(1.25);
    if(!near.isEmpty())root.traverse(mesh=>{
      if(!mesh.isMesh||mesh.isInstancedMesh||mesh.isSkinnedMesh)return;
      const category=categories.get(readTag(mesh,'role'));if(!category)return;
      const box=boxOf(T,mesh);if(box.max.x<near.min.x||box.min.x>near.max.x||box.max.z<near.min.z||box.min.z>near.max.z)return;
      faces(T,mesh,(v,tri,orientation)=>{
        // Three world Y-up: positively oriented top faces have negative projected XZ area.
        if(orientation>=0 || v.every(p=>p.x<near.min.x)||v.every(p=>p.x>near.max.x)||v.every(p=>p.z<near.min.z)||v.every(p=>p.z>near.max.z))return;
        if(input.surfaces.length>=1500){evidence.truncated=true;return;}
        input.surfaces.push({id:'surface-'+input.surfaces.length+'-'+tri,parcelId:parcel,sourceParcel:readTag(mesh,'parcelId')??null,
          sourceRole:readTag(mesh,'role'),role:category,polygon:xz(v),topY:v.reduce((s,p)=>s+p.y,0)/3});
      });
    });
  }
  // Keep the standalone 5313 contract replayable within the provider's operation limit.
  const budget=Math.floor(9900000/(9*Math.max(1,input.surfaces.length)));
  if(input.instances.length>budget){input.instances.length=budget;evidence.truncated=true;}
  const report=await evaluateLandscapeContact(input);
  if(evidence.truncated&&report.status==='pass')report.status='insufficient';
  evidence.note=!realUnit?'缺少米制来源':evidence.truncated?'区域密度超出单次取样；需缩小选区':'仅覆盖实测水平接地面、支承面和已登记门槛锚点';
  return {input,report,coverage:evidence};
}

