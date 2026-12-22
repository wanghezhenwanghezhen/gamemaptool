// Horizontal geometry in Three.js world metres. Each support polygon has one measured elevation.
const finite = Number.isFinite;
const signed = (a,b,p) => (b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
function validateRing(ring) {
  if (!Array.isArray(ring) || ring.length<3 || ring.length>1024 ||
      !ring.every(p=>Array.isArray(p)&&p.length===2&&p.every(finite))) throw Error('地表多边形须有 3 至 1024 个世界 XZ 点');
  if (Math.abs(ring.reduce((v,p,i)=>v+signed([0,0],p,ring[(i+1)%ring.length]),0))<1e-9) throw Error('地表多边形面积为零');
}
function pointRelation(point,ring) {
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[j],b=ring[i],cross=signed(a,b,point);
    if(Math.abs(cross)<1e-8 && point[0]>=Math.min(a[0],b[0])-1e-8 && point[0]<=Math.max(a[0],b[0])+1e-8 &&
       point[1]>=Math.min(a[1],b[1])-1e-8 && point[1]<=Math.max(a[1],b[1])+1e-8)return 0;
    if((a[1]>point[1])!==(b[1]>point[1]) && point[0]<(b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  return inside?1:-1;
}
function overlap(a,b){
  if(a.some(p=>pointRelation(p,b)>0)||b.some(p=>pointRelation(p,a)>0))return true;
  for(let i=0;i<a.length;i++){const p=a[i],q=a[(i+1)%a.length];
    for(let j=0;j<b.length;j++){const r=b[j],s=b[(j+1)%b.length];
      if(signed(p,q,r)*signed(p,q,s)<-1e-12 && signed(r,s,p)*signed(r,s,q)<-1e-12)return true;}}
  // Aligned rectangles can overlap with every corner exactly on the other's boundary.
  for(const [one,other] of [[a,b],[b,a]])for(let i=0;i<one.length;i++){
    const p=one[i],q=one[(i+1)%one.length],mid=[(p[0]+q[0])/2,(p[1]+q[1])/2];
    if(pointRelation(mid,other)>0)return true;
    const dx=q[0]-p[0],dz=q[1]-p[1],len=Math.hypot(dx,dz);if(!len)continue;
    for(const offset of [-1e-7,1e-7]){const u=[mid[0]+dz*offset/len,mid[1]-dx*offset/len];
      if(pointRelation(u,one)>0&&pointRelation(u,other)>0)return true;}
  }
  return false;
}
function requireId(value){if(typeof value!=='string'||!value.trim()||value.length>240)throw Error('缺少稳定身份或版本');}
const acceptedRoles=new Set(['support','path','grass','water','shore']);
export async function evaluateLandscapeContact(input) {
  if(input?.schema!=='qianyu.landscape-contact/1'||input.units!=='m'||!['gray','assembled'].includes(input.phase))throw Error('景观复核需要灰模或装配阶段的米制世界坐标');
  requireId(input.worldId);requireId(input.geometryRevision);
  if(!Array.isArray(input.instances)||!Array.isArray(input.surfaces)||input.instances.length>3000||input.surfaces.length>10000)throw Error('景观对象数量无效');
  const tolerance=input.toleranceM??.08;
  if(!finite(tolerance)||tolerance<0||tolerance>1)throw Error('接地容差须在 0–1 米内');
  const findings=[],ids=new Set(),zones=new Map();
  let vertices=0;
  for(const s of input.surfaces){requireId(s.id);requireId(s.parcelId);validateRing(s.polygon);vertices+=s.polygon.length;
    if(ids.has(s.id)||!acceptedRoles.has(s.role)||!finite(s.topY))throw Error('地表 ID、角色或标高无效');
    ids.add(s.id);if(!zones.has(s.parcelId))zones.set(s.parcelId,[]);zones.get(s.parcelId).push(s);}
  if(vertices>70000)throw Error('请按地块分批提交地表');
  ids.clear();let hasMissing=false,totalOps=0;
  const missing=(code,id,extra={})=>{hasMissing=true;findings.push({code,instanceId:id,...extra});};
  for(const i of input.instances){requireId(i.id);requireId(i.parcelId);if(ids.has(i.id)||!finite(i.baseY))throw Error('建筑实例身份或标高无效');ids.add(i.id);validateRing(i.footprint);
    const nearby=zones.get(i.parcelId)||[],supports=nearby.filter(s=>s.role==='support'||s.role==='path'||s.role==='shore');
    totalOps+=i.footprint.length*nearby.reduce((n,s)=>n+s.polygon.length,0);if(totalOps>10000000)throw Error('请缩小邻域或分批提交多边形');
    const points=i.footprint.flatMap((p,k)=>{const q=i.footprint[(k+1)%i.footprint.length];return [p,[(p[0]+q[0])/2,(p[1]+q[1])/2]];});
    const missingSupport=points.filter(p=>!supports.some(s=>pointRelation(p,s.polygon)>=0));
    if(missingSupport.length)missing('support-coverage-missing',i.id,{sample:missingSupport[0],count:missingSupport.length});
    const wrongHeight=points.find(p=>{const hits=supports.filter(s=>pointRelation(p,s.polygon)>=0);return hits.length&&hits.every(s=>Math.abs(s.topY-i.baseY)>tolerance);});
    if(wrongHeight)findings.push({code:'base-elevation-mismatch',instanceId:i.id,sample:wrongHeight});
    for(const s of nearby){if(['water','grass'].includes(s.role)&&s.topY>=i.baseY-tolerance&&overlap(i.footprint,s.polygon))
      findings.push({code:s.role+'-inside-footprint',instanceId:i.id,surfaceId:s.id});}
    const doors=i.entrances??[];
    if(!Array.isArray(doors)||doors.length>256)throw Error('入口观测格式无效');
    if(!doors.length)missing('entrance-not-measured',i.id);
    for(const d of doors){requireId(d.id);if(!Array.isArray(d.point)||d.point.length!==3||!d.point.every(finite))throw Error('入口须提供世界 XYZ');
      const p=[d.point[0],d.point[2]],paths=nearby.filter(s=>s.role==='path'&&pointRelation(p,s.polygon)>=0);
      if(!paths.length)missing('entrance-path-missing',i.id,{entranceId:d.id});
      else if(paths.every(s=>Math.abs(s.topY-d.point[1])>tolerance))findings.push({code:'threshold-step',instanceId:i.id,entranceId:d.id,surfaceId:paths[0].id});}
  }
  if(!input.instances.length||!input.surfaces.length)missing('empty-observation',null);
  const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(input)));
  return {schema:'qianyu.landscape-contact-review/1',worldId:input.worldId,geometryRevision:input.geometryRevision,phase:input.phase,
    inputSha256:Array.from(new Uint8Array(buf),b=>b.toString(16).padStart(2,'0')).join(''),status:findings.some(x=>['grass-inside-footprint','water-inside-footprint','base-elevation-mismatch','threshold-step'].includes(x.code))?'needs-review':hasMissing?'insufficient':'pass',
    findings,counts:{instances:input.instances.length,surfaces:input.surfaces.length},scope:'submitted footprints, entrance points and piecewise horizontal surfaces in the same parcel; review map seams with neighbour surfaces assigned to the same review parcel'};
}
