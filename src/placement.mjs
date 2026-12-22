// Compare an already measured replacement with the pinned source. No approval or write.
const digest=h=>typeof h==='string'&&/^[0-9a-f]{64}$/.test(h);
const sameSet=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length>0&&a.length===b.length&&
 new Set(a).size===a.length&&new Set(b).size===b.length&&a.every(v=>typeof v==='string'&&v&&b.includes(v));
const point=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
function area(ring){
 if(!Array.isArray(ring)||ring.length<3||!ring.every(point))throw Error('invalid outline');
 const [x,y]=ring[0];
 return Math.abs(ring.reduce((a,[u,v],i)=>{
  const [s,t]=ring[(i+1)%ring.length];
  return a+(u-x)*(t-y)-(v-y)*(s-x);
 },0))/2;
}
export function placementCheck(parcel,proposal={},evidence={}){
 const fp=parcel?.gameDecision?.footprint, id=parcel?.id;
 const stop=[],pending=[];
 if(!id||parcel.gameDecision?.sourceId!==id||proposal.sourceId!==id||fp?.mode!=='source-footprint')
  return {state:'blocked',stop:['source-identity-or-planning-template'],pending};
 const m=parcel.members||[];
 if(!sameSet(fp.memberIds,m.map(r=>r.id))||!sameSet(fp.memberIds,proposal.replaced)||
    !m.every(r=>r.role==='building'&&r.group===id))stop.push('member-set');
 if(!(Number.isFinite(fp.metersPerCell)&&fp.metersPerCell>0&&point(fp.offsetU))||
   proposal.units!=='m'||proposal.scale!==1||proposal.up!=='Y'||!Number.isFinite(proposal.yawDegrees))
  stop.push('metric-transform');
 let sourceArea,ratio;
 try{
  const g=fp.geometryM,polygon=g.type==='Polygon'?g.coordinates:
   g.type==='MultiPolygon'&&g.coordinates.length===1?g.coordinates[0]:null;
  const [outer,...holes]=polygon;
  sourceArea=area(outer)-holes.reduce((n,r)=>n+area(r),0);
  const total=m.reduce((n,r)=>n+area(r.outlineXY)*fp.metersPerCell**2,0);
  if(!Number.isFinite(sourceArea)||sourceArea<=0||!Number.isFinite(total)||Math.abs(total-sourceArea)>Math.max(.001,sourceArea*.00001))
   stop.push('source-area');
  const hull=proposal.hullAreaM2;
  ratio=hull/sourceArea;
  if(!Number.isFinite(hull)||!Number.isFinite(ratio)||ratio<=0||ratio>1.2||ratio<.8||
    !Number.isFinite(proposal.minClearanceM)||proposal.minClearanceM<-.001)
   stop.push('footprint-fit');
 }catch{stop.push('invalid-polygon')}
 if(!digest(proposal.sceneHash)||!Number.isFinite(proposal.heightM)||proposal.heightM<=0)
  stop.push('candidate');
 if(proposal.groundRetained!==true||proposal.neighborOverlap!==0)stop.push('site');
 if(proposal.injection&&(!digest(evidence.injection)||evidence.injection!==proposal.injection))stop.push('unverified-injection');
 if(!['survey','osm.height','documented'].includes(proposal.heightSource)||!digest(evidence.height))pending.push('height');
 if(proposal.heightSource==='osm.height'&&(parcel.gameDecision.heightSource!=='osm.height'||
    proposal.heightM!==fp.sourceHeightM))stop.push('height-source');
 // These are independent receipts supplied by the host. They never imply final approval.
 if(evidence.sourceId!==id||evidence.sceneHash!==proposal.sceneHash)pending.push('candidate-binding');
 for(const k of ['orientation','sharedPaving','landscape','entranceAccess','beforeAfter'])
  if(!digest(evidence[k]))pending.push(k);
 return {state:stop.length?'blocked':pending.length?'trial-only':'ready-for-review',
  stop,pending,sourceAreaM2:sourceArea,hullRatio:ratio,sourceId:id};
}
