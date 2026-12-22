const styles={soft:'柔和低多边形',verse:'蜘蛛侠宇宙',reign:'拾荒者统治',marvel:'漫威蜘蛛侠',accent:'重点色城市',pokemon:'宝可梦城市'};
export const skyPresets=Object.freeze(styles);

// Cloud geometry and solar silhouettes from the palace style preview.
// Zenith, horizon, cloud in light and shade, sun, and the style's atmospheric scatter.
const skies={
  soft:['#79c5cb','#f3e7bf','#fff1cc','#bccfc1','#ffe5a3','#c7e1da'],
  verse:['#5864ac','#f5ae95','#ffcf92','#a964a5','#ffdf71','#bbb0ce'],
  reign:['#ACCFE3', '#F0EEE2', '#F0EEE2', '#B7BEC6', '#E4D882', '#F0EEE2'],
  marvel:['#334877','#be9aa6','#ccc0c8','#697991','#ffd5a8','#889db9'],
  accent:['#c2d5de','#f6eee2','#fff9ee','#c7d0d0','#ffa76d','#dedbd2'],
  pokemon:['#48D9FF', '#FFF0F0', '#FFF0F0', '#95E6EA', '#FFD36A', '#FFF0F0']
};

const flat=new Set(['soft','verse','reign']);
function outline(T,points,depth){
  const shape=new T.Shape();
  points.forEach(([x,y],i)=>i?shape.lineTo(x,y):shape.moveTo(x,y));shape.closePath();
  return new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false});
}
function cloudShape(T,id){
  if(id==='verse')return outline(T,[[-1,-.25],[-.6,.08],[-.8,.09],[-.29,.35],[.22,.35],[.48,.58],[1,.57],[.62,.24],[.93,.2],[.25,-.20]],.39);
  if(id==='marvel')return new T.IcosahedronGeometry(1,1);
  if(id==='reign')return new T.DodecahedronGeometry(1);
  if(id==='accent')return new T.CylinderGeometry(.82,1,1,8);
  return id==='soft'?new T.IcosahedronGeometry(1,1):new T.SphereGeometry(1,12,8);
}
function cloudMaterial(T,id,colors,shared=null,opacity=1){
  const uniforms={lightC:{value:new T.Color(colors[2])},darkC:{value:new T.Color(colors[3])},
    haze:{value:new T.Color(colors[5])},range:{value:new T.Vector4()},power:{value:new T.Vector3()},flatSky:{value:Number(flat.has(id))}};
  const bindings=shared?{...shared,cloudAlpha:{value:opacity}}:{...uniforms,cloudAlpha:{value:opacity}};
  return new T.ShaderMaterial({uniforms:bindings,transparent:opacity<1,depthWrite:opacity===1,vertexShader:`
    varying vec3 world,localP,n;
    void main(){
      localP=position;
      vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);
      // Wrap individual formations far beyond the city instead of moving the entire sky when crossing a tile.
      vec2 origin=instanceMatrix[3].xz;
      w.xz+=112.*floor((cameraPosition.xz-origin)/112.+.5);
      mat3 basis=mat3(instanceMatrix);
      vec3 scaleSq=vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]));
      world=w.xyz;n=normalize(mat3(modelMatrix)*basis*(normal/scaleSq));
      gl_Position=projectionMatrix*viewMatrix*w;
    }`,fragmentShader:`
    uniform float cloudAlpha;uniform vec3 lightC,darkC,haze,power;uniform vec4 range;uniform float flatSky;
    varying vec3 world,localP,n;
    void main(){
      float d=distance(world,cameraPosition);
      float nearW=1.-smoothstep(range.x,range.y,d),farW=smoothstep(range.z,range.w,d);
      float light=.55+.45*dot(normalize(n),normalize(vec3(-.48,.9,.3)));
      float midW=(1.-nearW)*(1.-farW);
      light=clamp(.5+(light-.5)*(1.+midW*(power.y-1.)*.55),0.,1.);
      if(cloudAlpha<.99){
        float lip=smoothstep(-.18,.48,localP.y+.075*sin(7.*localP.x));
        light=mix(light,.26+.69*lip,.73);
      }
      vec3 color=mix(darkC,lightC,light);
      if(flatSky>.5){
        float stroke=smoothstep(.86,.99,sin((localP.y+.16*localP.x)*27.));
        color*=1.-.095*nearW*power.x*stroke;
        color=mix(color,mix(darkC,lightC,.78),min(1.,farW*power.z)*(cloudAlpha<.99?.47:1.));
      }else{
        color=mix(color,mix(darkC,lightC,floor(light*5.+.5)/5.),min(1.,nearW*power.x));
        color=mix(color,haze, min(.84,farW*power.z*.52));
      }
      gl_FragColor=vec4(color,cloudAlpha);
      #include <colorspace_fragment>
    }`});
}
function build(T,id){
  const c=skies[id],scene=new T.Scene(),dome=new T.Mesh(new T.SphereGeometry(140,32,16),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,uniforms:{topC:{value:new T.Color(c[0])},bottomC:{value:new T.Color(c[1])}},
    vertexShader:'varying float h;void main(){h=normalize(position).y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying float h;uniform vec3 topC,bottomC;void main(){gl_FragColor=vec4(mix(bottomC,topC,smoothstep(-.04,.68,h)),1.);
    #include <colorspace_fragment>
    }`}));
  dome.renderOrder=-10;scene.add(dome);
  const sun=new T.Group(),sunMat=new T.MeshBasicMaterial({color:c[4]});
  const sides={soft:12,verse:8,reign:16,marvel:40,accent:8,pokemon:20}[id];
  sun.add(new T.Mesh(new T.CircleGeometry(3.0,sides),sunMat));
  if(id==='verse'||id==='pokemon'||id==='accent'){
    const ring=new T.Mesh(new T.RingGeometry(3.43,3.57,sides),sunMat);sun.add(ring);
  }else if(id==='marvel'||id==='soft'){
    const halo=new T.Mesh(new T.RingGeometry(3.08,3.57,40),new T.MeshBasicMaterial({color:c[4],transparent:true,opacity:.22,depthWrite:false}));
    sun.add(halo);
  }
  if(id==='verse'){
    const stripe=new T.MeshBasicMaterial({color:c[1]});
    for(const [y,w] of [[-.85,5.7],[-1.45,4.92],[-2.06,3.9]]){
      const band=new T.Mesh(new T.PlaneGeometry(w,.16),stripe);band.position.set(0,y,.03);sun.add(band);
    }
  }
  let moon=null;
  if(id==='verse'){
    const shape=new T.Shape();
    shape.moveTo(.94,2.8);shape.bezierCurveTo(-2.3,3.25,-3.6,.22,-2.22,-1.88);
    shape.bezierCurveTo(-.9,-3.85,1.8,-3.02,2.66,-1.46);
    shape.bezierCurveTo(-.66,-2.35,-1.7,1.3,.94,2.8);
    moon=new T.Mesh(new T.ShapeGeometry(shape,10),new T.MeshBasicMaterial({color:'#b5d8ff',side:T.DoubleSide,transparent:true,depthWrite:false}));
    scene.add(moon);
  }else{
    moon=new T.Mesh(new T.CircleGeometry(2.15,sides),new T.MeshBasicMaterial({color:'#b5d8ff'}));
    scene.add(moon);
  }
  scene.add(sun);
  const geometry=cloudShape(T,id),material=cloudMaterial(T,id,c),parts=[],matrix=new T.Object3D();
  let seed=777;const rand=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296;
  const profiles={soft:[1,.73,.78],verse:[1.45,.48,.78],reign:[1,.52,.77],marvel:[1.6,.34,.63],accent:[1,.48,.74],pokemon:[.85,.90,.85]};
  const [width,height,depth]=profiles[id];
  for(let i=0;i<40;i++){
    const a=i*2.39996,r=12+rand()*46,cx=r*Math.sin(a),cz=r*Math.cos(a),cy=5+rand()*9;
    const size=.75+rand()*1.35,count=id==='verse'?2:3+Math.floor(rand()*3);
    for(let j=0;j<count;j++){
      const t=j-(count-1)/2,lobe=(1-.15*Math.abs(t))*size;
      matrix.position.set(cx+t*size*1.42,cy+lobe*.45+rand()*.24,cz+rand()*.6);
      matrix.scale.set((1.32+rand()*.5)*lobe*width,lobe*height,(.98+rand()*.35)*lobe*depth);
      matrix.rotation.set(0,id==='verse'?(a+.3):rand()*.65,id==='reign'?rand()*.25-.12:0);matrix.updateMatrix();parts.push(matrix.matrix.clone());
    }
  }
  const clouds=new T.InstancedMesh(geometry,material,parts.length);clouds.frustumCulled=false;parts.forEach((m,i)=>clouds.setMatrixAt(i,m));scene.add(clouds);
  const layers=[];
  if(id==='verse'){
    scene.remove(clouds);clouds.dispose();geometry.dispose();
    // Draw translucent cloud decks back to front. Leave open corridors between banks.
    const tiers=[
      {name:'高空卷云',alt:20,depth:1.65,alpha:.29,count:52,spread:4.9,height:.43,
       shape:[[-1,-.1],[-.46,.03],[-.16,.27],[.44,.31],[1,.58],[.64,.18],[.88,.2],[.42,-.02],[-.22,-.09]]},
      {name:'中层云带',alt:10,depth:2.8,alpha:.58,count:48,spread:2.8,height:1.05,
       shape:[[-1,-.18],[-.82,.06],[-.65,.10],[-.43,.38],[-.12,.46],[.12,.37],[.39,.48],[.61,.27],[.87,.22],[1,-.06],[.36,-.22],[-.21,-.14]]},
      {name:'低层积云',alt:5.8,depth:3.5,alpha:.86,count:28,spread:2.15,height:1.65,
       shape:[[-1,-.2],[-.87,.06],[-.69,.14],[-.54,.44],[-.34,.49],[-.17,.81],[.06,.88],[.26,.72],[.38,.43],[.57,.47],[.71,.23],[.87,.19],[1,-.14],[.49,-.24],[-.13,-.16]]}
    ];
    for(const [idx,t] of tiers.entries()){
      const g=outline(T,t.shape,.55),m=cloudMaterial(T,id,c,material.uniforms,t.alpha),bank=[];
      for(let i=0;i<t.count;i++){
        const x=(rand()-.5)*112,z=(rand()-.5)*112,rotation=(rand()-.5)*1.35;
        const scale=.69+rand()*.85,y=t.alt+(rand()-.5)*t.alt*.52,n=2+Math.floor(rand()*3);
        for(let j=0;j<n;j++){
          const offset=(j-(n-1)/2)*t.spread*.95;
          matrix.position.set(x+offset*Math.cos(rotation),y+rand()*.46,z+offset*Math.sin(rotation));
          matrix.scale.set(t.spread*scale*(.82+rand()*.53),t.height*scale*(.65+rand()*.7),t.depth*scale);
          matrix.rotation.set(0,-rotation,(rand()-.5)*.16);matrix.updateMatrix();bank.push(matrix.matrix.clone());
        }
      }
      const mesh=new T.InstancedMesh(g,m,bank.length);bank.forEach((v,j)=>mesh.setMatrixAt(j,v));
      mesh.renderOrder=2+idx;mesh.frustumCulled=false;scene.add(mesh);layers.push({name:t.name,parts:bank.length,opacity:t.alpha});
    }
  }
  if(id!=='verse'){
    // A sparse upper deck leaves the characteristic low cloud silhouettes readable.
    const p={
      soft:[3.5,.53,1.5,.31,22],pokemon:[2.2,.72,1.7,.39,23],
      reign:[4.1,.51,1.9,.44,19],marvel:[5.6,.29,1.35,.29,24],accent:[3.6,.33,1.35,.22,16]
    }[id];
    const m=cloudMaterial(T,id,c,material.uniforms,p[3]),upper=new T.InstancedMesh(geometry,m,p[4]*3);
    for(let i=0;i<p[4];i++){
      const x=(rand()-.5)*112,z=(rand()-.5)*112,y=14+rand()*8,angle=rand()*.57;
      for(let j=0;j<3;j++){
        const k=.62+rand()*.66;
        matrix.position.set(x+j*p[0]*.81,y+rand()*.38,z+angle*j);
        matrix.scale.set(p[0]*k,p[1]*k,p[2]*k);matrix.rotation.set(0,angle,0);matrix.updateMatrix();
        upper.setMatrixAt(i*3+j,matrix.matrix);
      }
    }
    upper.frustumCulled=false;upper.renderOrder=2;scene.add(upper);
    layers.push({name:'主体云层',parts:clouds.count,opacity:1},{name:'高空薄云',parts:upper.count,opacity:p[3]});
  }
  material.uniforms.range.value.set(8,22,42,75);
  material.uniforms.power.value.set(1,1,.8);
  return {scene,dome,sun,moon,material,layers};
}
const midnight=['#152448','#343664','#637aa6','#373562','#c98d88','#b5d8ff','#827d9a','#30315f','#45466e','#50547a','#59577d'];
const dawn=['#726bb0','#e8a2af','#ffcda6','#97749f','#ffae72','#f1c2af','#d7a99e','#5b548a','#a791af','#c4a4a4','#ad9bb0'];
const day=['#24afd9','#6fe0f6','#b5f2ec','#61bdd8','#fff09b','#d9f0ff','#ddda81','#36439f','#71bec0','#a8ceac','#dbd991'];
const dusk=['#716caf','#f5ae95','#ffcd99','#ae719b','#ffab62','#f1b997','#edb28e','#624887','#b191ad','#d0a5a2','#d7b598'];
const twilight=['#393c79','#9a7095','#c89caa','#695382','#f98777','#f1c8ac','#b790a1','#403969','#786586','#907389','#967e94'];
const keys=[[0,midnight],[4,midnight],[6,dawn],[10,day],[14,day],[18,dusk],[19.5,twilight],[22,midnight],[24,midnight]];

export function createStyleSky(T,renderer){
  const camera=new T.PerspectiveCamera(62,1,.1,165),dir=new T.Vector3(),sunDir=new T.Vector3();
  const size=new T.Vector2(),cache=new Map(),colors=Array.from({length:6},()=>new T.Color());
  const moonColor=new T.Color('#c7d9fa'),ink=new T.Color(),white=new T.Color(1,1,1);
  let active=null,id='',texture=null,layout='',revision=0,lastKey='';
  function configure(requested,v,altitude,day,twilight){
    id=({letter:'accent',lowpoly:'soft'})[requested]??requested;
    active=null;
    if(!Object.hasOwn(styles,id))return null;
    if(!cache.has(id))cache.set(id,build(T,id));
    active=cache.get(id);
    const base=skies[id],hour=v.hour%24;
    if(id==='verse'){
      const j=keys.findIndex(([h])=>h>hour),[a,start]=keys[j-1],[b,end]=keys[j];
      const mix=T.MathUtils.smoothstep(hour,a,b);
      for(let i=0;i<5;i++)colors[i].set(start[i]).lerp(ink.set(end[i]),mix);
      colors[5].copy(colors[1]);
      moonColor.set(start[5]).lerp(ink.set(end[5]),mix);
    }else{
      const dark=['#172842','#314057','#66778e','#354557','#c08673','#39465e'];
      const sunset=['#857e9b','#e5ad93','#efc6a8','#95879a','#ffb477','#c29b98'];
      colors.forEach((c,i)=>c.set(base[i]).lerp(ink.set(dark[i]),(1-day)*.94).lerp(ink.set(sunset[i]),twilight*.81));
      moonColor.set('#c7d9fa');
    }
    const veil=({rain:.42,snow:.32,fog:.62})[v.weather]??0;
    const overcast=ink.set('#aab4bb').multiplyScalar(.22+.78*day);
    for(const c of colors)c.lerp(overcast,veil);
    const phase=(v.hour-6)*Math.PI/12;
    sunDir.set(Math.cos(phase),.72*altitude,-.69*Math.sin(phase)).normalize();
    const {dome,material,sun,moon}=active;
    dome.material.uniforms.topC.value.copy(colors[0]);dome.material.uniforms.bottomC.value.copy(colors[1]);
    material.uniforms.lightC.value.copy(colors[2]);material.uniforms.darkC.value.copy(colors[3]);material.uniforms.haze.value.copy(colors[5]);
    sun.visible=sunDir.y>=-.025;moon.visible=sunDir.y<-.025;
    sun.position.copy(sunDir).multiplyScalar(80);moon.position.copy(sun.position).negate();
    sun.lookAt(camera.position);moon.lookAt(camera.position);
    moon.material.color.copy(moonColor);
    sun.children.forEach((part,i)=>part.material.color.copy(i<2?colors[4]:colors[1]));
    revision++;
    return {sunDirection:sunDir,daylight:sun.visible,key:sun.visible?colors[4]:moonColor,fill:colors[1],ground:colors[3],white};
  }
  function draw(view,mode){
    if(!active)return null;
    if(mode==='plan'||mode==='stardew'){layout='plan';return colors[1];}
    layout='sky';
    renderer.getDrawingBufferSize(size);
    view.getWorldDirection(dir);
    // The diorama has a visible backdrop even when its orthographic camera points down.
    // Street views retain the real camera pitch so looking up reveals the celestial bodies.
    const pitch=view.isOrthographicCamera ? .055 :Math.asin(T.MathUtils.clamp(dir.y,-1,1));
    const yaw=Math.atan2(dir.x,dir.z),aspect=size.x/Math.max(1,size.y);
    const fov=view.isPerspectiveCamera?view.getEffectiveFOV():81;
    const key=[id,revision,yaw,pitch,size.x,size.y,fov].join('/');
    if(!texture)texture=new T.WebGLRenderTarget(1,1,{depthBuffer:true,type:renderer.capabilities.isWebGL2?T.HalfFloatType:T.UnsignedByteType});
    if(key!==lastKey){
      const width=Math.max(1,Math.min(1200,size.x));
      texture.setSize(width,Math.max(1,Math.round(width/aspect)));
      camera.aspect=aspect;camera.fov=fov;camera.updateProjectionMatrix();
      camera.lookAt(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch));
      const previous=renderer.getRenderTarget(),shadowUpdate=renderer.shadowMap.needsUpdate;
      try{renderer.setRenderTarget(texture);renderer.render(active.scene,camera);}
      finally{renderer.setRenderTarget(previous);renderer.shadowMap.needsUpdate=shadowUpdate;}
      lastKey=key;
    }
    return texture.texture;
  }
  function dispose(){
    texture?.dispose();
    for(const entry of cache.values()){
      const geometries=new Set(),materials=new Set([entry.material]);
      entry.scene.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.material)materials.add(o.material);if(o.isInstancedMesh)o.dispose();});
      geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());
    }
    cache.clear();
  }
  return {configure,draw,dispose,read:()=>active?{id,layers:active.layers,sun:active.sun.visible,moon:active.moon.visible,layout,zenith:colors[0].getHexString(),horizon:colors[1].getHexString()}:null};
}
