'use strict';
// OSM PBF primitives. Work only on local bytes. Each blob is inflated within a fixed limit.
const OSMReader=(()=>{
const utf=new TextDecoder();
function check(ok,msg='PBF 的字段不完整或编码不受支持'){if(!ok)throw Error(msg)}
class PB{
 constructor(bytes){this.b=bytes;this.i=0}
 uint(){
  let n=0,m=1;
  for(let i=0;i<10;i++){check(this.i<this.b.length);const v=this.b[this.i++];n+=(v&127)*m;if(v<128)return n;m*=128}
  throw Error('PBF 整数过长')
 }
 zig(){let n=this.uint();check(Number.isSafeInteger(n));return n%2?-(n+1)/2:n/2}
 bytes(){const n=this.uint(),i=this.i;this.i+=n;check(this.i<=this.b.length);return this.b.subarray(i,this.i)}
 fields(fn){
  while(this.i<this.b.length){const k=this.uint(),wire=k%8,f=Math.floor(k/8);
   if(wire===0){const p=this.i;const v=this.uint();fn(f,v,p,this.i)}
   else if(wire===2)fn(f,this.bytes());
   else if(wire===1||wire===5){this.i+=wire===1?8:4;check(this.i<=this.b.length)}
   else throw Error('不支持的 PBF 字段类型')
  }
 }
}
const unpack=(b,signed=false)=>{const a=[],p=new PB(b);while(p.i<b.length)a.push(signed?p.zig():p.uint());return a};
function index(bytes){const o=Object.create(null);new PB(bytes).fields((k,v)=>{o[k]=v});return o}
function signedOffset(bytes,start,end){
 let x=0n;for(let j=end-1;j>=start;j--)x=(x<<7n)+BigInt(bytes[j]&127);
 return Number(BigInt.asIntN(64,x))
}
function tagsOf(fields,strings){
 const keys=fields[2]?unpack(fields[2]):[],values=fields[3]?unpack(fields[3]):[];
 const tags=Object.create(null);check(keys.length===values.length);
 for(let i=0;i<keys.length;i++)tags[strings[keys[i]]]=strings[values[i]];
 return tags
}
async function inflate(blob){
 const fields=index(blob);if(fields[1])return fields[1];
 check(fields[3]&&fields[2]&&fields[2]<=33554432,'仅支持原始或 zlib 压缩的 OSM PBF 数据块');
 check(typeof DecompressionStream!=='undefined','请用新版 Chrome 或 Edge 打开以读取 PBF');
 const stream=new Blob([fields[3]]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
 const out=new Uint8Array(fields[2]);let cur=0;
 while(true){const {done,value}=await stream.read();if(done)break;check(cur+value.length<=out.length);out.set(value,cur);cur+=value.length}
 check(cur===out.length);return out
}
async function read(buffer,progress=()=>{}){
 const data=new Uint8Array(buffer),view=new DataView(buffer);
 const nodes=new Map(),ways=new Map(),relations=[];
 let pos=0,header=false,relCount=0;
 while(pos<data.length){
  check(pos+4<=data.length);const len=view.getUint32(pos);pos+=4;
  check(len>0&&len<65536&&pos+len<=data.length,'文件不是有效的 OSM PBF');
  const desc=index(data.subarray(pos,pos+len));pos+=len;
  const size=desc[3],name=utf.decode(desc[1]);check(size>0&&size<=33554432&&pos+size<=data.length);
  const bytes=await inflate(data.subarray(pos,pos+size));pos+=size;
  if(name==='OSMHeader'){header=true;continue}
  if(name!=='OSMData')continue;
  const strings=[],groups=[];let gran=100,lat0=0,lon0=0;
  new PB(bytes).fields((f,v,p,q)=>{
   if(f===1)new PB(v).fields((t,string)=>{if(t===1)strings.push(utf.decode(string))});
   if(f===2)groups.push(v);if(f===17)gran=v;
   if(f===19)lat0=signedOffset(bytes,p,q);if(f===20)lon0=signedOffset(bytes,p,q)
  });
  function node(id,lon,lat){check(nodes.size<1800000,'节点超过 180 万，请先裁剪城区');nodes.set(id,[(lon0+lon*gran)*1e-9,(lat0+lat*gran)*1e-9])}
  const unzig=n=>n%2?-(n+1)/2:n/2;
  for(const group of groups)new PB(group).fields((type,body)=>{
   if(type>4)return;
   const x=index(body);
   if(type===1)node(unzig(x[1]),unzig(x[9]),unzig(x[8]));
   if(type===2){
    const ids=new PB(x[1]),lat=new PB(x[8]),lon=new PB(x[9]);let id=0,y=0,z=0;
    while(ids.i<ids.b.length)node(id+=ids.zig(),z+=lon.zig(),y+=lat.zig());
   }
   if(type===3){check(ways.size<400000,'道路与轮廓超过 40 万，请先裁剪');let ref=0;
    const refs=unpack(x[8]||[],true).map(d=>ref+=d);
    ways.set(x[1],{id:x[1],tags:tagsOf(x,strings),refs})
   }
   if(type===4){relCount++;const tags=tagsOf(x,strings);
    if(!['multipolygon','building'].includes(tags.type))return;
    const roles=unpack(x[8]||[]),types=unpack(x[10]||[]);let id=0;
    const members=unpack(x[9]||[],true).map((d,i)=>({id:id+=d,role:strings[roles[i]],type:types[i]}));
    relations.push({id:x[1],tags,members})
   }
  });
  progress(Math.round(pos/data.length*72))
 }
 check(header&&ways.size,'PBF 中没有可用的 OSM 线或轮廓');return {nodes,ways,relations,relCount}
}
// WGS84 transverse Mercator, a single UTM zone across the complete job.
function utm(lon,lat,zone,south){
 const rad=Math.PI/180,phi=lat*rad,s=Math.sin(phi),c=Math.cos(phi),t=Math.tan(phi),T=t*t;
 const a=6378137,e=0.0066943799901413165,e4=e*e,e6=e4*e,ep=e/(1-e),C=ep*c*c;
 const A=c*(lon-(zone*6-183))*rad,N=a/Math.sqrt(1-e*s*s);
 const M=a*((1-e/4-3*e4/64-5*e6/256)*phi-(3*e/8+3*e4/32+45*e6/1024)*Math.sin(2*phi)+(15*e4/256+45*e6/1024)*Math.sin(4*phi)-35*e6/3072*Math.sin(6*phi));
 return [500000+.9996*N*(A+(1-T+C)*A**3/6+(5-18*T+T*T+72*C-58*ep)*A**5/120),
  (south?1e7:0)+.9996*(M+N*t*(A*A/2+(5-T+9*C+4*C*C)*A**4/24+(61-58*T+T*T+600*C-330*ep)*A**6/720))]
}
const length=Grid.length;
const building=t=>Boolean((t.building&&t.building!=='no')||(t['building:part']&&t['building:part']!=='no'));
function pointIn(p,r){let inside=false;for(let i=0,j=r.length-1;i<r.length;j=i++){
 const a=r[i],b=r[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside
}return inside}
function join(paths){
 const closed=[],pool=paths.filter(p=>p?.length>1).map(p=>p.slice());let dropped=0;
 while(pool.length){
  let p=pool.pop();
  while(p[0]!==p.at(-1)){
   const i=pool.findIndex(r=>r[0]===p.at(-1)||r.at(-1)===p.at(-1));if(i===-1)break;
   const q=pool.splice(i,1)[0];if(q[0]!==p.at(-1))q.reverse();p=p.concat(q.slice(1))
  }
  if(p.length>=4&&p[0]===p.at(-1))closed.push(p);else dropped++
 }
 return {closed,dropped}
}
function convert(osm,title){
 const {nodes,ways,relations,relCount}=osm;
 let lon=0,lat=0,n=0;for(const [a,b] of nodes.values()){lon+=a;lat+=b;n++}
 check(n&&Math.abs(lat/n)<84,'缺少有效坐标，或超出支持的投影纬度');
 const zone=Math.min(60,Math.max(1,Math.floor((lon/n+180)/6)+1)),south=lat<0;
 const volumes=[],roads=[],stats={nodes:n,ways:ways.size,relations:relCount,missing:0,open:0,invalid:0,outlines:0,buildingGroups:0,rawBuildingWays:0,issues:[]};
 const derived=new Map(),outerIds=new Set(),groups=new Map();
 function xy(id){if(derived.has(id))return derived.get(id);const loc=nodes.get(id);if(!loc)return null;const p=utm(loc[0],loc[1],zone,south);derived.set(id,p);return p}
 function points(refs){const ps=[];for(const id of refs){const p=xy(id);if(!p){stats.missing++;return null}if(p!==ps.at(-1))ps.push(p)}return ps}
 const refId=m=>(m.type===2?'r':'w')+m.id;
 for(const rel of relations)if(rel.tags.type==='building'){
  const parts=rel.members.filter(m=>m.role==='part'&&(m.type===1?building(ways.get(m.id)?.tags||{}):m.type===2));
  if(parts.length){
   stats.buildingGroups++;
   for(const m of rel.members)if(m.role==='part'||m.role==='outline')groups.set(refId(m),{parent:rel.id,role:m.role,landmark:landmark(rel.tags),label:rel.tags.name||rel.tags['name:zh']||''})
  }
 }
 function landmark(t){
  if(t.landmark&&t.landmark!=='no')return '地标标签';
  return ''
 }
 function volume(id,t,polygons){
  const g=groups.get(id),part=t['building:part']&&t['building:part']!=='no'||g?.role==='part';
  if(!polygons.length)return;
  const tagHeight=length(t.height),levels=/^\d+(?:\.\d+)?$/.test(t['building:levels'])?+t['building:levels']:null;
  const base=length(t.min_height),minLevel=length(t['building:min_level']);
  volumes.push({id,landmark:landmark(t)||g?.landmark||undefined,name:t['name:zh']||t.name||g?.label||'',kind:part?'part':'building',type:t['building:part']||t.building,
   polygons,height:tagHeight>0?tagHeight:null,levels:levels>0?levels:null,base,minLevel,group:g?.parent,outline:g?.role==='outline'||undefined})
 }
 for(const rel of relations){
  if(rel.tags.type!=='multipolygon'||!building(rel.tags))continue;
  const outer=rel.members.filter(m=>m.type===1&&['outer',''].includes(m.role)),inner=rel.members.filter(m=>m.type===1&&m.role==='inner');
  const rings=members=>{
   const src=members.map(m=>ways.get(m.id)?.refs);stats.missing+=src.filter(v=>!v).length;src.forEach((v,i)=>{if(!v)stats.issues.push(['关系缺引用','r'+rel.id+' / w'+members[i].id])});
   const parts=join(src);stats.open+=parts.dropped;if(parts.dropped)stats.issues.push(['未闭合环','r'+rel.id+' × '+parts.dropped]);
   return parts.closed.map(ids=>points(ids.slice(0,-1))).filter(r=>{
    if(r&&r.length>=3)return true;
    if(r)stats.invalid++;
    stats.issues.push([r?'关系环顶点不足':'关系环缺节点','r'+rel.id]);return false
   })
  };
  const polys=rings(outer).map(r=>[r]);
  for(const hole of rings(inner)){const poly=polys.find(p=>pointIn(hole[0],p[0]));if(poly)poly.push(hole);else {stats.invalid++;stats.issues.push(['内环无匹配外框','r'+rel.id+' · '+(rel.tags.name||'')])}}
  if(polys.length){for(const m of outer)outerIds.add(m.id);volume('r'+rel.id,rel.tags,polys)}
 }
 for(const w of ways.values()){
  const t=w.tags;
  const exclusion=Grid.reason(t);
  if(exclusion&&t.highway){
   stats.excluded??={};
   stats.excluded[exclusion]=(stats.excluded[exclusion]||0)+1
  }
  if(!exclusion&&w.refs.length>1){
   const line=points(w.refs);if(!line)stats.issues.push(['道路缺引用','w'+w.id]);if(line&&line.length>1)roads.push(Grid.road('way/'+w.id,t,line))
  }
  if(!building(t))continue;
  stats.rawBuildingWays++;
  if(outerIds.has(w.id))continue;
  if(w.refs.length<4||w.refs[0]!==w.refs.at(-1)){stats.open++;stats.issues.push(['轮廓未闭合','w'+w.id]);continue}
  const r=points(w.refs.slice(0,-1));if(!r||r.length<3){stats.invalid++;stats.issues.push(['轮廓无效','w'+w.id]);continue}
  volume('w'+w.id,t,[[r]])
 }
 const partGroup=new Set(volumes.filter(b=>b.group&&b.kind==='part').map(b=>b.group));
 for(const b of volumes)if(b.outline&&!partGroup.has(b.group))delete b.outline;
 const parents=new Map(volumes.filter(v=>v.outline&&v.group).map(v=>[v.group,v]));
 for(const b of volumes)if(b.group&&parents.has(b.group)){
  const parent=parents.get(b.group);b.landmark||=parent.landmark;b.name||=parent.name
 }
 stats.outlines=volumes.filter(b=>b.outline).length;
 let west=Infinity,north=-Infinity,east=-Infinity,s=Infinity;
 const used=new Set();
 function include(arr){for(const p of arr){used.add(p);west=Math.min(west,p[0]);east=Math.max(east,p[0]);north=Math.max(north,p[1]);s=Math.min(s,p[1])}}
 for(const b of volumes)for(const poly of b.polygons)for(const ring of poly)include(ring);
 for(const r of roads)include(r.line);
 check(used.size>1&&east-west<180000&&north-s<180000,'未找到可用建筑或道路，或范围过大。请裁剪到城区后导入。');
 const mm=x=>Math.round(x*1000)/1000;
 for(const p of used){p[0]=mm(p[0]-west);p[1]=mm(north-p[1])}
 return {title,format:'OSM PBF',crs:'EPSG:'+(south?32700+zone:32600+zone),origin:[west,north],width:mm(east-west)||1,depth:mm(north-s)||1,stats,volumes,roads}
}
return {read,convert,utm,pointIn};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=OSMReader;
