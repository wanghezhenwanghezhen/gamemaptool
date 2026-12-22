// Independent, world-meter Three.js water. No textures or external service required.
const vertex = `
varying vec3 waterWorld;
void main(){
  vec4 world = modelMatrix * vec4(position, 1.0);
  waterWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const fragment = `
uniform sampler2D capturedColor, capturedDepth, footprint;
uniform mat4 inverseProjection, worldFromView, clipFromWorld;
uniform vec3 waterUp, axisU, axisV, sigma, scatter, sky;
uniform vec2 canvasSize, destOrigin, captureSize;
uniform float meters, seconds, facet, ortho, refractOn, absorbOn, waveA, waveB, reflectOn;
uniform float mapOverview;
uniform float causticOn, causticTime, ringOn, ringAmp, ringLength, ringSpeed, ringRadius;
uniform vec2 ringCenter;
uniform int diagnose;
varying vec3 waterWorld;

vec3 worldAt(vec2 uv,float depth){
  vec4 q=inverseProjection*vec4(uv*2.0-1.0, depth*2.0-1.0,1.0);
  return (worldFromView*vec4(q.xyz/q.w,1.0)).xyz;
}
vec2 toUV(vec3 w){vec4 q=clipFromWorld*vec4(w,1.0);return q.xy/q.w*.5+.5;}
bool covered(vec2 uv){
  vec2 lo=1.5/captureSize;
  if(any(lessThan(uv,lo)) || any(greaterThan(uv,1.0-lo)))return false;
  return texture2D(footprint,uv).r>.95;
}
float heightM(vec2 p, vec2 dir, float k,float amp,float omega,float phase){
  return amp*sin(k*dot(p,dir)-omega*seconds+phase);
}
vec2 random2(vec2 id){
  return fract(sin(vec2(dot(id,vec2(127.1,311.7)),dot(id,vec2(269.5,183.3))))*43758.5453);
}
float caustic(vec2 bedMeters){
  float spacing=mix(.62,.80,facet);vec2 p=bedMeters/spacing;
  vec2 cell=floor(p),local=fract(p);float f1=99.,f2=99.;
  for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
    vec2 offset=vec2(float(i),float(j)),seed=random2(cell+offset);
    vec2 center=.5+.32*sin(6.2831*seed+causticTime*.72*vec2(1.,.84));
    vec2 delta=offset+center-local;float d=dot(delta,delta);
    if(d<f1){f2=f1;f1=d;}else{f2=min(f2,d);}
  }
  float diff=sqrt(f2)-sqrt(f1),w=max(.018,fwidth(diff));
  return (1.-smoothstep(.011,.011+w*2.4,diff))*(1.-smoothstep(.13,.42,length(fwidth(p))));
}
vec2 slope(vec2 p,vec2 dir,float wavelength,float amplitude,float speed,float phase,float cell){
  float k=6.28318530718/wavelength, omega=speed*k;
  vec2 smoothSlope=dir*amplitude*k*cos(k*dot(p,dir)-omega*seconds+phase);
  // Piecewise-planar normals on a stationary triangular lattice. The vertices
  // oscillate in time; neighboring facets share the same height along their edge.
  vec2 grid=p/cell, root=floor(grid)*cell, f=fract(grid);
  float a=heightM(root,dir,k,amplitude,omega,phase);
  float b=heightM(root+vec2(cell,0.),dir,k,amplitude,omega,phase);
  float c=heightM(root+vec2(0.,cell),dir,k,amplitude,omega,phase);
  float d=heightM(root+vec2(cell),dir,k,amplitude,omega,phase);
  vec2 tri=f.x+f.y<=1.?vec2(b-a,c-a):vec2(d-c,d-b);
  vec2 px=fwidth(p); float coverage=length(px);
  float facetAA=1.-smoothstep(cell*.45,cell,coverage);
  float waveAA=1.-smoothstep(wavelength*.24,wavelength*.75,coverage);
  return mix(smoothSlope,tri/cell,facet*facetAA)*waveAA;
}
void main(){
  vec2 uv=(gl_FragCoord.xy-destOrigin)/canvasSize;
  vec2 p=vec2(dot(waterWorld,axisU),dot(waterWorld,axisV))*meters;
  vec2 broad=slope(p,normalize(vec2(1.,.46)),1.48,.033,.39,.27,.27);
  vec2 detail=slope(p,normalize(vec2(-.43,1.)),.53,.010,.21,1.38,.115);
  vec2 grad=broad*waveA+detail*waveB;
  // A map pixel covers several surface facets. Integrate their slopes instead of showing parallel highlight crests.
  grad*=mix(1.,.18,mapOverview);
  vec2 ringDelta=p-ringCenter;float r=max(length(ringDelta),.0001);
  float fade=1.-smoothstep(0.,ringRadius,r);
  float kr=6.2831853/ringLength,phase=kr*(r-ringSpeed*seconds);
  float fadePrime=-6.*clamp(r/ringRadius,0.,1.)*(1.-clamp(r/ringRadius,0.,1.))/ringRadius;
  grad+=ringOn*ringAmp*(fade*kr*cos(phase)+fadePrime*sin(phase))*ringDelta/r
       *smoothstep(0.,.065,r)*(1.-smoothstep(ringLength*.24,ringLength*.75,length(fwidth(p))));
  vec3 N=normalize(waterUp-axisU*grad.x-axisV*grad.y);
  vec3 I=ortho>.5?normalize(-worldFromView[2].xyz):normalize(waterWorld-cameraPosition);
  vec3 R=refract(I,N,1./1.333);
  float x=texture2D(capturedDepth,uv).r;
  bool hit=x<.999999;
  vec3 base=hit?worldAt(uv,x):waterWorld;
  vec3 bed=base;
  vec2 sampleUv=uv;
  float used=0.;
  if(hit && refractOn>.5 && dot(base-waterWorld,waterUp)<-0.0001/meters){
    // Intersect the refracted ray with the visible scene depth, updating the
    // estimated bed elevation at each projected sample. Abort on land/sky.
    float vertical=max(.12,-dot(R,waterUp));
    float travel=max(0.,-dot(base-waterWorld,waterUp))/vertical;
    bool valid=true;
    for(int step=0;step<5;step++){
      vec2 trial=toUV(waterWorld+R*travel);
      if(!covered(trial)){valid=false;break;}
      float z=texture2D(capturedDepth,trial).r;
      if(z>=.999999){valid=false;break;}
      vec3 candidate=worldAt(trial,z);
      float below=dot(waterWorld-candidate,waterUp);
      if(below<.0001/meters){valid=false;break;}
      bed=candidate;sampleUv=trial;
      travel=below/vertical;
    }
    // Reject depth discontinuities, e.g. where a pier hides the refracted hit.
    if(!valid || length(toUV(waterWorld+R*travel)-sampleUv)*max(captureSize.x,captureSize.y)>1.5){
      bed=base;sampleUv=uv;
    }else{used=1.;}
  }
  float pathM=hit?min(18.,length(bed-waterWorld)*meters):0.;
  vec3 trans=exp(-sigma*pathM*absorbOn);
  vec3 under=texture2D(capturedColor,sampleUv).rgb;
  float depthM=dot(waterWorld-bed,waterUp)*meters;
  vec2 bedMeters=vec2(dot(bed,axisU),dot(bed,axisV))*meters;
  float pattern=caustic(bedMeters);
  vec2 texel=2./captureSize;
  bool shoreGuard=covered(sampleUv-vec2(texel.x,0.))&&covered(sampleUv+vec2(texel.x,0.))
       &&covered(sampleUv-vec2(0.,texel.y))&&covered(sampleUv+vec2(0.,texel.y));
  float causticWeight=causticOn*float(hit&&shoreGuard)*smoothstep(.05,.24,depthM)*exp(-.70*max(depthM,0.))
        *pattern*mix(.39,.17,facet);
  under*=1.+causticWeight*vec3(.93,1.,.87);
  vec3 color=under*trans+scatter*(1.-trans);
  float nv=clamp(dot(N,-I),0.,1.);
  float fresnel=.0204+.9796*pow(1.-nv,5.);
  vec3 L=normalize(waterUp*.74+axisU*.36+axisV*.56);
  float glint=pow(max(0.,dot(N,normalize(L-I))),mix(78.,36.,facet));
  color=mix(color,sky,reflectOn*fresnel)+reflectOn*glint*vec3(.50,.55,.54);
  if(mapOverview>.5){
    float opticalDepth=max(pathM,.24);
    vec3 mapTrans=exp(-sigma*opticalDepth*absorbOn);
    color=mix(under*mapTrans+scatter*(1.-mapTrans),sky,reflectOn*(fresnel+.015));
  }
  if(diagnose==1){gl_FragColor=vec4(1.);return;}
  if(diagnose==2)color=texture2D(capturedColor,sampleUv).rgb;
  if(diagnose==3){gl_FragColor=vec4(vec3(clamp(pathM/2.5,0.,1.)),1.);return;}
  if(diagnose==4){gl_FragColor=vec4(N*.5+.5,1.);return;}
  if(diagnose==5){gl_FragColor=vec4(clamp((sampleUv-uv)*12.+.5,0.,1.),used,1.);return;}
  if(diagnose==6){gl_FragColor=vec4(trans,1.);return;}
  if(diagnose==7){gl_FragColor=vec4(vec3(causticWeight*2.5),1.);return;}
  gl_FragColor=vec4(color,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export const styles = Object.freeze({
  realistic:{sigma:[.83,.38,.22],scatter:[.037,.19,.19],sky:[.52,.70,.80],facet:0},
  lowpoly:{sigma:[1.18,.55,.36],scatter:[.065,.31,.31],sky:[.59,.79,.81],facet:1}
});
export const defaultLayers=Object.freeze({refraction:true,absorption:true,broadWave:true,detailWave:true,reflection:true,caustics:true,ripple:false});
const debugModes=['lit','mask','bedColor','thickness','normal','offset','absorbance','caustics'];

export function createWaterProvider(T,{renderer,scene,surface,up=[0,1,0],axisU=[1,0,0],metersPerUnit=1,captureScale=1,excludeFromCapture=[]}){
  if(!surface?.isMesh || surface.isInstancedMesh || surface.isSkinnedMesh)throw Error('Water surface must be a static Mesh');
  if(renderer.capabilities.logarithmicDepthBuffer || renderer.capabilities.reversedDepthBuffer)throw Error('Water requires conventional WebGL depth');
  if(!(metersPerUnit>0 && captureScale>0 && captureScale<=1))throw Error('Invalid water meter scale or capture scale');
  const vector=v=>v?.isVector3?v.clone():new T.Vector3(...v);
  const normal=vector(up).normalize(),axis=vector(axisU).normalize();
  if(normal.lengthSq()<.999 || axis.lengthSq()<.999 || Math.abs(normal.dot(axis))>1e-5)throw Error('Water world axes must be orthonormal');
  const original=surface.material, size=new T.Vector2();
  const captureType=renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType;
  const captured=new T.WebGLRenderTarget(1,1,{type:captureType,colorSpace:T.LinearSRGBColorSpace,depthBuffer:true});
  captured.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType);
  captured.depthTexture.minFilter=captured.depthTexture.magFilter=T.NearestFilter;
  const maskTarget=new T.WebGLRenderTarget(1,1,{minFilter:T.NearestFilter,magFilter:T.NearestFilter,depthBuffer:false});
  const maskScene=new T.Scene(), maskMaterial=new T.MeshBasicMaterial({color:0xffffff,toneMapped:false,side:T.DoubleSide});
  maskScene.background=new T.Color(0);
  const proxy=new T.Mesh(surface.geometry,maskMaterial);proxy.matrixAutoUpdate=false;maskScene.add(proxy);
  const u=Object.fromEntries(Object.entries({capturedColor:captured.texture,capturedDepth:captured.depthTexture,footprint:maskTarget.texture,
    inverseProjection:new T.Matrix4(),worldFromView:new T.Matrix4(),clipFromWorld:new T.Matrix4(),
    waterUp:normal,axisU:axis,axisV:new T.Vector3().crossVectors(normal,axis),
    sigma:new T.Vector3(),scatter:new T.Vector3(),sky:new T.Vector3(),canvasSize:new T.Vector2(),destOrigin:new T.Vector2(),
    captureSize:new T.Vector2(),meters:metersPerUnit,seconds:0,facet:0,mapOverview:0,ortho:0,refractOn:1,absorbOn:1,waveA:1,waveB:1,reflectOn:1,diagnose:0,
    causticOn:1,causticTime:0,ringOn:0,ringCenter:new T.Vector2(),ringAmp:.009,ringLength:.40,ringSpeed:.27,ringRadius:1.6
  }).map(([key,value])=>[key,{value}]));
  const shader=new T.ShaderMaterial({uniforms:u,vertexShader:vertex,fragmentShader:fragment,side:T.DoubleSide,depthTest:true,depthWrite:true});
  let dead=false,last;
  function prepare(camera,{timeSeconds=0,waveTimeSeconds=timeSeconds,causticTimeSeconds=timeSeconds,mode='lowpoly',layers={},ripple={},mapOverview=false,diagnostic='lit'}={}){
    if(dead)throw Error('Disposed water provider');
    if(mode==='original'){surface.material=original;return last={mode,passes:0};}
    if(!(mode in styles)||!debugModes.includes(diagnostic)||![timeSeconds,waveTimeSeconds,causticTimeSeconds].every(Number.isFinite))throw Error('Invalid water frame settings');
    if(!camera.isPerspectiveCamera && !camera.isOrthographicCamera)throw Error('Unsupported water camera');
    const profile=styles[mode], switches={...defaultLayers,...layers};
    surface.material=shader;
    // The caller renders a full single viewport to a canvas or full-sized target.
    const previous=renderer.getRenderTarget(), oldAuto=renderer.autoClear;
    const oldCube=renderer.getActiveCubeFace(),oldMip=renderer.getActiveMipmapLevel();
    if(previous)size.set(previous.width,previous.height);else renderer.getDrawingBufferSize(size);
    const w=Math.max(1,Math.round(size.x*captureScale)),h=Math.max(1,Math.round(size.y*captureScale));
    captured.setSize(w,h);maskTarget.setSize(w,h);u.canvasSize.value.copy(size);u.captureSize.value.set(w,h);
    surface.updateWorldMatrix(true,false);proxy.matrix.copy(surface.matrixWorld);proxy.matrixWorldNeedsUpdate=true;
    camera.updateWorldMatrix(true,false);u.worldFromView.value.copy(camera.matrixWorld);
    u.inverseProjection.value.copy(camera.projectionMatrixInverse);
    u.clipFromWorld.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    const hidden=[...new Set([surface,...excludeFromCapture])].map(o=>[o,o.visible]);
    try{
      renderer.autoClear=true;
      for(const [o] of hidden)o.visible=false;
      renderer.setRenderTarget(captured);renderer.render(scene,camera);
      renderer.setRenderTarget(maskTarget);renderer.render(maskScene,camera);
    }finally{
      for(const [o,v] of hidden)o.visible=v;
      renderer.setRenderTarget(previous,oldCube,oldMip);renderer.autoClear=oldAuto;
    }
    for(const key of ['sigma','scatter','sky'])u[key].value.fromArray(profile[key]);
    const ring={centerM:[0,0],amplitudeM:.009,wavelengthM:.4,speedMps:.27,radiusM:1.6,...ripple};
    if(!(ring.radiusM>0&&ring.wavelengthM>0&&ring.amplitudeM>=0&&Number.isFinite(ring.speedMps)&&ring.centerM.length===2&&ring.centerM.every(Number.isFinite)))throw Error('Invalid water ripple settings');
    u.ringCenter.value.fromArray(ring.centerM);u.ringAmp.value=ring.amplitudeM;u.ringLength.value=ring.wavelengthM;u.ringSpeed.value=ring.speedMps;u.ringRadius.value=ring.radiusM;
    u.seconds.value=waveTimeSeconds;u.causticTime.value=causticTimeSeconds;u.facet.value=profile.facet;u.ortho.value=Number(camera.isOrthographicCamera===true);
    for(const [uniform,key] of [['refractOn','refraction'],['absorbOn','absorption'],['waveA','broadWave'],['waveB','detailWave'],['reflectOn','reflection'],['causticOn','caustics'],['ringOn','ripple']])u[uniform].value=Number(!!switches[key]);
    u.mapOverview.value=Number(mapOverview);
    u.diagnose.value=debugModes.indexOf(diagnostic);
    return last={mode,diagnostic,timeSeconds,waveTimeSeconds,causticTimeSeconds,layers:switches,ripple:ring,passes:2,capture:[w,h],colorType:captureType===T.HalfFloatType?'RGBA16F':'RGBA8-linear',depthType:'DEPTH_COMPONENT24',metersPerUnit};
  }
  return {prepare,readback:()=>last,dispose(){
    surface.material=original;captured.dispose();maskTarget.dispose();shader.dispose();maskMaterial.dispose();dead=true;
  }};
}
