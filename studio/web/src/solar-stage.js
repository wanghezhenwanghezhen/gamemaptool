// r160. Preview-only channels; ownership of source geometry, albedo and authored maps stays with the caller.
const profiles = {
  plaster:[.23,.045],masonry:[.26,.06],stone:[.26,.084],brick:[.24,.08],concrete:[.28,.06],
  metal:[.15,.019],'painted-metal':[.15,.024],wood:[.34,.075],timber:[.34,.075],
  'roof-tile':[.21,.061],paving:[.52,.125]
};
const glass = k=>k==='glass'||k==='clear-glass';
const clamp=x=>Math.min(1,Math.max(0,x));
function maps(T,id){
  const n=128,N=n*n,h=new Float32Array(N),rgba=()=>new Uint8Array(N*4);
  const normal=rgba(),orm=rgba(),albedo=rgba(),ground=id==='paving';
  const wood=id==='wood'||id==='timber',metal=id.includes('metal');
  const at=(x,y)=>((y+n)%n)*n+(x+n)%n;
  let seed=3479;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=at(x,y),u=x/n*Math.PI*2,v=y/n*Math.PI*2;
    const seam=ground&&(Math.min((x+1)%64,(y+1)%32)<1);
    const grain=wood?Math.sin(13*u+1.4*Math.sin(2*v)+.4*Math.sin(7*v))+.4*Math.sin(31*u+2*Math.cos(v)):
      metal?.4*Math.sin(v*43):.2*Math.sin(15*u+Math.sin(6*v))*Math.cos(19*v);
    h[i]=seam?-1.9:grain+.7*(rand()-.5);
    const tint=seam?183:Math.floor(231+11*Math.sin(Math.floor(x/64)*23+Math.floor(y/32)*56)+13*(rand()-.5));
    albedo.set([tint,tint,tint,255],4*i);
    orm.set([seam?186:255,Math.floor(220+21*grain+26*(rand()-.5)),255,255],4*i);
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const p=profiles[id][1],dx=p*(h[at(x-1,y)]-h[at(x+1,y)]),dy=p*(h[at(x,y-1)]-h[at(x,y+1)]),k=127/Math.hypot(dx,dy,1);
    normal.set([Math.round(128+dx*k),Math.round(128+dy*k),Math.round(128+k),255],4*at(x,y));
  }
  function texture(data,name){
    const t=new T.DataTexture(data,n,n,T.RGBAFormat);t.name='solar/'+id+'/'+name;
    t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipMapLinearFilter;
    t.generateMipmaps=true;t.anisotropy=4;t.colorSpace=name==='base'?T.SRGBColorSpace:T.NoColorSpace;
    t.needsUpdate=true;return t;
  }
  return {normal:texture(normal,'normal'),orm:texture(orm,'orm'),base:ground?texture(albedo,'base'):null};
}

// Only missing UVs on static, single-slot surfaces. Never overwrite a supplied UV set.
function project(T,o,period){
  const m=o.geometry,g=m.index?m.toNonIndexed():m.clone(),p=g.attributes.position;
  const points=[new T.Vector3(),new T.Vector3(),new T.Vector3()],uv=new Float32Array(p.count*2);
  const e=new T.Vector3(),n=new T.Vector3();
  for(let i=0;i<p.count;i+=3){
    points.forEach((v,k)=>v.fromBufferAttribute(p,i+k).applyMatrix4(o.matrixWorld));
    n.subVectors(points[1],points[0]).cross(e.subVectors(points[2],points[0]));
    const top=Math.abs(n.y)>Math.max(Math.abs(n.x),Math.abs(n.z)),side=Math.abs(n.x)>Math.abs(n.z);
    points.forEach((v,k)=>{uv[(i+k)*2]=(top||!side?v.x:v.z)/period;uv[(i+k)*2+1]=(top?-v.z:v.y)/period});
  }
  g.setAttribute('uv',new T.BufferAttribute(uv,2));return g;
}

// Analytic sky, low horizon and directional glare. No photographed city, screen reflection or baked lighting.
function skyProbe(T,gen,key,fill,old){
  const w=256,h=128,data=new Uint16Array(w*h*4),axis=key.position.clone().sub(key.target.position).normalize();
  const k=key.color.clone().multiplyScalar(key.intensity),f=fill.color.clone().multiplyScalar(fill.intensity);
  const half=T.DataUtils.toHalfFloat;
  for(let j=0;j<h;j++){
    const a=Math.PI*((j+.5)/h-.5),y=Math.sin(a),r=Math.cos(a);
    for(let i=0;i<w;i++){
      const b=2*Math.PI*((i+.5)/w-.5),x=r*Math.cos(b),z=r*Math.sin(b);
      const hemi=clamp(.5+y*3),sun=Math.max(0,x*axis.x+y*axis.y+z*axis.z);
      const warmth=(.10+.08*Math.cos(b*5))*(1-hemi);
      const sky=(.55+.55*Math.exp(-5*Math.abs(y))+.14*Math.sin(10*b+6*y)*Math.sin(13*y))*hemi;
      const glow=1.45*Math.pow(sun,22)+7*Math.pow(sun,360);
      const shade=1-.63*clamp((.036+.07*Math.sin(Math.floor(9*b)*19)-y)*40);
      const index=(j*w+i)*4;
      data[index]=half(f.r*(sky*.61+warmth)*shade+k.r*glow);
      data[index+1]=half(f.g*(sky*.83+warmth*.9)*shade+k.g*glow);
      data[index+2]=half(f.b*(sky+warmth*.8)*shade+k.b*glow);
      data[index+3]=half(1);
    }
  }
  const e=new T.DataTexture(data,w,h,T.RGBAFormat,T.HalfFloatType);
  e.mapping=T.EquirectangularReflectionMapping;e.colorSpace=T.LinearSRGBColorSpace;e.needsUpdate=true;
  // Retain the generator with its render target so r160 retains the mip geometry.
  try{
    const target=gen.fromEquirectangular(e,old??null);target.texture.name='solar/sky-PMREM';
    return target;
  }finally{e.dispose();gen.dispose()}
}

export function solarStage(T,renderer,scene,root,{ground=true}={}){
  const library=new Map(),owned=[],slots=[],geom=[],casts=[];
  let floor=null,gen=null,pmrem=null,fingerprint='',dirty=true,active=false,probeBuilds=0,stats={};
  const material=id=>{if(!library.has(id))library.set(id,maps(T,id));return library.get(id)};
  let skyEnabled=true,channels=true;
  function clear(){
    for(const {o,g,old} of geom){if(o.geometry===g)o.geometry=old;g.dispose()}
    for(const [m,key,value,original] of owned)if(m[key]===value){m[key]=original;m.needsUpdate=true}
    for(const [o,old] of casts)o.castShadow=old;
    floor?.removeFromParent();geom.length=slots.length=owned.length=casts.length=0;
    dirty=true;active=false;stats={};
  }
  function assign(m,k,v){owned.push([m,k,v,m[k]]);m[k]=v;m.needsUpdate=true}
  function bind(){
    root.updateWorldMatrix(true,true);
    const box=new T.Box3().setFromObject(root),size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
    const radius=Math.max(.001,size.length()/2);
    let existingFloor=false;
    const counts=new Map();
    root.traverse(o=>{if(o.isMesh){
      for(const m of [o.material].flat())counts.set(m,(counts.get(m)??0)+1);
      if(['ground','paving','perforatedGround'].includes(o.userData.role)||['ground','paving'].includes(o.material?.userData?.role))existingFloor=true;
    }});
    stats={projected:0,normal:0,roughness:0,glass:0,reflecting:0,skipped:0,roles:{},existingFloor};
    root.traverse(o=>{
      if(!o.isMesh||o.isSkinnedMesh||o.isInstancedMesh||o.morphTargetInfluences||Array.isArray(o.material))return;
      const m=o.material,d={...m.userData,...o.userData,...o.geometry.userData,...o.userData.materialRoles?.[0]},id=d.materialIntent;
      if(!m.isMeshStandardMaterial||counts.get(m)!==1||d.protected||m.userData.protected||o.userData.protected||o.geometry.userData.protected||
         !d.partId||!d.surfaceId||!d.instanceId||!d.assetId||(!Object.hasOwn(profiles,id)&&!glass(id))){stats.skipped++;return}
      stats.roles[id]=(stats.roles[id]||0)+1;
      if(glass(id)){
        if(!m.transparent||m.opacity>=1)return;
        casts.push([o,o.castShadow]);o.castShadow=false;stats.glass++;
      }else if(channels&&!m.normalMap&&!m.roughnessMap&&!m.bumpMap&&!m.map){
        const layer=material(id);
        if(!o.geometry.attributes.uv){
          const g=project(T,o,profiles[id][0]);geom.push({o,g,old:o.geometry});o.geometry=g;stats.projected++;
        }
        assign(m,'normalMap',layer.normal);assign(m,'roughnessMap',layer.orm);
        stats.normal++;stats.roughness++;
      }
      if(!m.envMap&&(glass(id)||m.metalness>.1))slots.push({m,id});
    });
    if(ground&&!existingFloor){
      if(!floor){
        const layer=material('paving'),m=new T.MeshStandardMaterial({color:'#b7b9b7',roughness:.94,map:layer.base,normalMap:layer.normal,roughnessMap:layer.orm,aoMap:layer.orm});
        m.name='接影地坪 · 细石板';floor=new T.Mesh(new T.PlaneGeometry(1,1),m);floor.rotation.x=-Math.PI/2;
        floor.receiveShadow=true;floor.name='太阳光 · 接影地坪';floor.userData.receiverOnly=true;
      }
      floor.scale.setScalar(radius*12);
      floor.position.set(center.x,box.min.y-Math.max(.000001,radius*.00012),center.z);
      for(const t of Object.values(material('paving')))t.repeat.setScalar(floor.scale.x/profiles.paving[0]);
      scene.add(floor);
    }
    dirty=false;active=true;
  }
  function sync(on,{reflection=true,detail=true}={}){
    if(!on){if(!active)return false;clear();return true}
    if(dirty||reflection!==skyEnabled||channels!==detail){
      if(active)clear();skyEnabled=reflection;channels=detail;bind();
    }else return false;
    return true;
  }
  function light(){
    if(!active||!slots.length||!skyEnabled)return;
    const key=scene.getObjectByName('环境主光'),fill=key?.parent.children.find(o=>o.isHemisphereLight);
    if(!key||!fill||!renderer.capabilities.isWebGL2||!renderer.extensions.has('EXT_color_buffer_float'))return;
    const sig=[...key.position.toArray(),...key.color.toArray(),key.intensity,...fill.color.toArray(),fill.intensity].map(v=>v.toFixed(3)).join('/');
    if(sig!==fingerprint||!pmrem){
      const before=pmrem;gen??=new T.PMREMGenerator(renderer);pmrem=skyProbe(T,gen,key,fill,before);probeBuilds++;fingerprint=sig;
      if(before&&before!==pmrem)before.dispose();
    }
    for(const {m,id} of slots)if(m.envMap!==pmrem.texture){
      if(!m.envMap){assign(m,'envMapIntensity',glass(id)?1.45:1);stats.reflecting++}
      assign(m,'envMap',pmrem.texture);
    }
  }
  return {sync,light,clear,
    invalidate(){dirty=true},
    read:()=>({active,...stats,ground:active&&floor?.parent===scene?{y:floor.position.y,span:floor.scale.x,receive:floor.receiveShadow,cast:floor.castShadow}:null,
      sky:active&&skyEnabled&&pmrem&&slots.length?{type:'PMREM',source:'analytic',version:probeBuilds,key:fingerprint}:null}),
    dispose(){clear();floor?.geometry.dispose();floor?.material.dispose();pmrem?.dispose();gen?.dispose();for(const entry of library.values())for(const t of Object.values(entry))t?.dispose();library.clear()}
  };
}
