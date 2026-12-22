import {solarFilm} from './solar-film.js?v=816a94801750';
import {distanceBands,gaussianDistanceShader} from './map-art-kernel.js';
import {createSubjectDepth} from './subject-depth.js';
import {fragments,channels as builtins,styleDefaults} from './style-channels.js?v=87d4edf73209';

const vertexShader = `
varying vec2 screenUV;

void main() {
    screenUV = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const shader = channel => `
varying vec2 screenUV;
vec2 st;
uniform sampler2D scopeParts, nativeReference;
uniform bool hasNativeReference, showScope;
uniform bool restrictToWall;
uniform int mapDrawing;
uniform float mapPixel;
uniform sampler2D colorMap, depthMap;
uniform vec2 pixel, clip, focus;
uniform mat4 clip_to_world;
uniform vec3 key_direction, eye_position, view_axis;
uniform float brush_unit;
vec3 linear_frame;
uniform float ortho, stops, saturation, temperature, blur, lineWidth, ratio, channelParam, strength;
uniform float sceneContrast, aperture, focalDepth, shutter, shaftStrength, airScatter;
uniform mat4 previousClip;
uniform bool distanceBlur, preserveSky;
uniform vec2 sunUV;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
// These names remain available to previously registered host snippets.
#define luma LUMA

vec3 world_point;
vec3 world_normal;
vec2 stroke_axis;
float has_surface;
#ifdef SUBJECT_PAINT
uniform sampler2D subject_depth;
uniform mat4 world_to_paint;
uniform float has_subject_pass, isolated_stage;
bool wholeMap() { return has_subject_pass<0.5 && isolated_stage>0.5; }
float subject_at(vec2 uv) {
    float scene_z = texture2D(depthMap,uv).r;
    if (has_subject_pass < 0.5) return 1.0 - step(0.9999999,scene_z);
    float subject_z = texture2D(subject_depth,uv).r;
    return (1.0 - step(0.9999999,subject_z)) * step(subject_z,scene_z + 0.00000018);
}
#endif

float eye(vec2 uv) {
    float z = texture2D(depthMap, uv).r;
    if (ortho > 0.5) return mix(clip.x, clip.y, z);
    return clip.x * clip.y / (clip.y - z * (clip.y - clip.x));
}

vec3 display_rgb(vec3 value) {
    value = max(value, 0.0);
    return mix(12.92 * value, 1.055 * pow(value, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), value));
}

vec3 linear_rgb(vec3 value) {
    value = max(value, 0.0);
    return mix(value / 12.92, pow((value + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), value));
}

vec3 grade_linear(vec3 value) {
    value *= exp2(stops) * vec3(exp2(temperature * 0.3), 1.0, exp2(-temperature * 0.3));
    value = max(mix(vec3(dot(value, LUMA)), value, saturation), 0.0);
    if(sceneContrast!=1.0) value = .18*pow(value/.18,vec3(sceneContrast));
    return value;
}

vec3 apply_tone(vec3 value) {
#ifdef TONE_MAPPING
    if(solarCurve<.5)value = toneMapping(value);
#endif
    return value;
}

vec3 grade(vec3 value) { return apply_tone(grade_linear(value)); }

${solarFilm}
vec3 display_sample(vec2 uv) {
    return display_rgb(grade(texture2D(colorMap, uv).rgb));
}

#ifdef SUBJECT_PAINT
// Take atmosphere and cast shadows from a low-frequency background sample. Exclude the foreground.
vec3 matte_sample(vec2 uv) {
    vec3 sum=display_sample(uv);float count=1.0;
    for(int i=0;i<8;i++){
        float angle=float(i)*2.399963;
        vec2 v=uv+vec2(cos(angle),sin(angle))*(3.0+float(i)*1.9)*ratio*pixel;
        float w=1.0-subject_at(v);
        sum+=display_sample(v)*w;count+=w;
    }
    return sum/count;
}
#endif

${gaussianDistanceShader}
uniform mat4 artInverseProjection;
uniform vec4 artBands;
vec3 filtered_scene(vec2 uv, vec3 center_color) {
    if(distanceBlur)center_color=distanceGaussian(colorMap,depthMap,artInverseProjection,uv,pixel,artBands,center_color);
    if (blur <= 0.0 && aperture <= 0.0) return center_color;
    float z = eye(uv);
    float plane=mix(focus.x,focus.y,focalDepth);
    // Relative circle of confusion with a focal plane on either side of the subject.
    float coc=clamp(abs(z-plane)/max(z,clip.x)*plane/max(.001,focus.y-focus.x),0.,1.);
    float radius = max(blur * smoothstep(focus.x, focus.y, z),aperture*coc);
    if (radius <= 0.02) return center_color;
    vec3 sum = center_color;
    float weights = 1.0;
    for (int i = 0; i < 12; i++) {
        float f = float(i);
        float angle = f * 2.399963;
        float r = sqrt((f + 0.5) / 12.0);
        vec2 sample_uv = clamp(uv + vec2(cos(angle), sin(angle)) * r * radius * pixel, vec2(0.0), vec2(1.0));
        float w = smoothstep(-max(z * 0.12, 0.1), 0.0, eye(sample_uv) - z);
        sum += texture2D(colorMap, sample_uv).rgb * w;
        weights += w;
    }
    return sum / weights;
}

vec3 motion_sample(vec2 uv,vec3 base){
    if(shutter<=0.) return base;
    float depth=texture2D(depthMap,uv).x;
    vec4 prev=previousClip*clip_to_world*vec4(uv*2.-1.,depth*2.-1.,1.);
    if(prev.w<=.000001)return base;
    vec2 delta=(prev.xy/prev.w*.5+.5-uv)*shutter;
    float pixels=length(delta/pixel)/ratio;
    if(pixels<.35)return base;
    delta*=min(1.,24./pixels);
    vec3 sum=base;float total=1.,z=eye(uv);
    for(int i=1;i<8;i++){
      float t=float(i)/7.;
      vec2 at=clamp(uv+delta*(t-.38),pixel*.5,1.-pixel*.5);
      float dz=abs(eye(at)-z);
      float w=(1.-.48*t)*(1.-.78*smoothstep(.01,.19,dz/max(z,.001)));
      sum+=texture2D(colorMap,at).rgb*w;total+=w;
    }
    return sum/total;
}

vec3 airlight(vec2 uv,vec3 base){
    if(airScatter<=0. && shaftStrength<=0.)return base;
    float distanceGain=clamp(eye(uv)/max(focus.y,.001),0.,2.);
    if(airScatter>0.){
      // Single scattering approximation in scene-linear light. Wavelength-dependent
      // extinction gives distant surfaces a different chromatic response from grey fog.
      vec3 transmittance=exp(-vec3(.24,.48,.96)*distanceGain*airScatter);
      float angle=.65+.35*exp(-1.4*length(uv-sunUV));
      base=base*transmittance+vec3(.60,.77,.98)*(1.-transmittance)*angle;
    }
    if(shaftStrength<=0.)return base;
    vec2 toward=sunUV-uv;
    float visibility=0.,decay=1.;
    for(int i=0;i<12;i++){
      vec2 p=uv+toward*(float(i)+.5)/12.;
      // The sky aperture and silhouettes occlude directional scattering.
      bool outside=any(lessThan(p,vec2(0.)))||any(greaterThan(p,vec2(1.)));
      float sky=outside?1.:step(.9999995,texture2D(depthMap,p).x);
      vec2 cloud=p*vec2(7.,10.);
      float cover=.5+.5*sin(cloud.x+.8*sin(cloud.y))*cos(cloud.y-.5*cloud.x);
      visibility+=sky*smoothstep(.27,.79,cover)*decay;
      decay*=.92;
    }
    return base+shaftStrength*visibility*.032*min(1.,distanceGain)*vec3(1.,.84,.60);
}

#ifdef USE_EDGES
void read_surface() {
    float depth = texture2D(depthMap, st).r;
    has_surface = 1.0 - step(0.9999999, depth);
    vec4 homogeneous = clip_to_world * vec4(st * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    world_point = homogeneous.xyz / homogeneous.w;
    vec3 across = dFdx(world_point);
    vec3 along = dFdy(world_point);
    vec3 normal = cross(across, along);
    world_normal = normal * inversesqrt(max(dot(normal, normal), 1.0e-18));
    vec2 gradient = abs(world_normal.y) > 0.94 ? vec2(across.x, along.x) : vec2(across.y, along.y);
    vec2 axis = vec2(-gradient.y, gradient.x);
    float direction_angle = dot(axis,axis) > 1.0e-12 ? atan(axis.y,axis.x) : 0.26;
    float snapped_angle = floor(mod(direction_angle, 3.14159265) / 0.261799 + 0.5) * 0.261799;
    stroke_axis = vec2(cos(snapped_angle), sin(snapped_angle));
}

float face_light() {
    return clamp(dot(world_normal, vec3(-0.52, 0.71, 0.48)) * 0.72 + 0.40, 0.0, 1.0);
}

vec2 brush_direction() { return stroke_axis; }

float light_at(vec2 uv) { return dot(display_rgb(texture2D(colorMap, uv).rgb), LUMA); }

vec2 edge_mask(vec2 uv, float width) {
    vec2 h = vec2(pixel.x * width, 0.0);
    vec2 v = vec2(0.0, pixel.y * width);
    float z = eye(uv);
    float left = eye(uv - h), right = eye(uv + h);
    float below = eye(uv - v), above = eye(uv + v);
    float bend = ortho > 0.5 ? max(abs(left + right - 2.0*z), abs(below + above - 2.0*z)) / max(z,0.001)
        : max(abs(z/left + z/right - 2.0), abs(z/below + z/above - 2.0));
    float contrast = max(abs(light_at(uv - h) - light_at(uv + h)), abs(light_at(uv - v) - light_at(uv + v)));
    return vec2(smoothstep(0.0013,0.019,bend), smoothstep(0.060,0.28,contrast));
}
#endif

#ifdef USE_STYLE
float hash_2d(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}

float noise_2d(vec2 p) {
    vec2 cell = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash_2d(cell), hash_2d(cell + vec2(1.0,0.0)), f.x),
               mix(hash_2d(cell + vec2(0.0,1.0)), hash_2d(cell + 1.0), f.x), f.y);
}

float line_at(float cycles, float width) {
    float d = abs(fract(cycles + 0.5) - 0.5);
    return 1.0 - smoothstep(width * 0.5, width * 0.5 + max(0.015, fwidth(cycles)), d);
}
${channel?.fragment ?? ''}
#endif

void main() {
    st = screenUV;
    vec2 cell = pixel * mapPixel;
    if(mapDrawing==2) st=(floor(st/cell)+0.5)*cell;
    vec4 scene_color = texture2D(colorMap, st);
    linear_frame = grade_linear(airlight(st,motion_sample(st,filtered_scene(st, scene_color.rgb))));
    vec3 output_rgb = apply_tone(solarCurve>0.||solarMix>0.?solarGrade(linear_frame,st):linear_frame);
#ifdef USE_STYLE
    vec2 css_px = gl_FragCoord.xy / ratio;
    vec3 display_color = display_rgb(output_rgb);
    vec3 paint_input = display_color;
    vec2 edge_strength = vec2(0.0);
#ifdef USE_EDGES
    read_surface();
    edge_strength = edge_mask(st, lineWidth);
#endif
#ifdef PIXEL_GRID
    vec2 cell_uv = (floor(css_px / channelParam) + 0.5) * channelParam * ratio * pixel;
    paint_input = display_rgb(grade(airlight(cell_uv,motion_sample(cell_uv,filtered_scene(cell_uv, texture2D(colorMap, cell_uv).rgb)))));
#endif
    vec3 painted = paint(clamp(paint_input, 0.0, 1.0), edge_strength, css_px);
#ifdef SUBJECT_PAINT
    if(wholeMap() && has_surface>0.5){
        // Retain the scene's lit pigment, especially on paving in low light.
        float darkness=1.0-smoothstep(0.06,0.70,dot(paint_input,LUMA));
        painted=mix(painted,paint_input,0.18+0.45*darkness);
    }
#endif
    if(preserveSky && texture2D(depthMap,st).r>=0.99999)painted=display_color;
    output_rgb = linear_rgb(mix(display_color, clamp(painted, 0.0, 1.0), strength));
#endif
    if(mapDrawing!=0 && texture2D(depthMap,st).r<0.99999){
        vec2 h=vec2(cell.x,0.0), v=vec2(0.0,cell.y);
        float center=eye(st);
        float bend=max(abs(2.0*center-eye(st-h)-eye(st+h)),abs(2.0*center-eye(st-v)-eye(st+v)));
        vec3 pigment=display_rgb(output_rgb);
        float lumaValue=dot(pigment,LUMA);
        if(mapDrawing==1){
            // Keep the shaded scene palette; depth edges supply the cartographic line work.
            pigment*=1.0-0.32*smoothstep(0.035,0.24,bend);
        }else{
            pigment=clamp(pigment+floor(lumaValue*22.0+0.5)/22.0-lumaValue,0.0,1.0);
            pigment*=1.0-0.24*smoothstep(0.12,0.52,bend);
        }
        output_rgb=linear_rgb(pigment);
    }
    if(restrictToWall){
        float wallVisibility=texture2D(scopeParts,screenUV).r;
        if(hasNativeReference && wallVisibility==0.0)
            output_rgb=apply_tone(texture2D(nativeReference,screenUV).rgb);
        else output_rgb=mix(apply_tone(texture2D(colorMap,screenUV).rgb),output_rgb,wallVisibility);
        if(showScope)output_rgb=vec3(wallVisibility);
    }
    gl_FragColor = vec4(output_rgb, scene_color.a);
    #include <colorspace_fragment>
}`;

// Terminal pass for full-canvas WebGLRenderer, standard (non-logarithmic) projection.
// Scene, camera, renderer and input document are caller-owned.
export function createPost(T,renderer,{channels=[]}={}){
  const catalog=new Map();
  for(const {id,label,parameter} of builtins){
    catalog.set(id,{id,label,depth:id!=='cinema',fragment:fragments[id],parameter,defaultValue:styleDefaults[parameter]});
  }
  for(const spec of channels){
    if(!spec||typeof spec.id!=='string'||!/^[a-z][a-z0-9_-]*$/.test(spec.id)||spec.id==='none'||catalog.has(spec.id))throw new Error('风格 ID 无效或重复');
    if(typeof spec.fragment!=='string'||typeof spec.depth!=='boolean'||(spec.parameter&&!Number.isFinite(spec.defaultValue)))throw new Error('风格需要 GLSL、深度声明和有效的参数默认值');
    catalog.set(spec.id,{...spec});
  }
  const fullScene=new T.Scene(),fullCamera=new T.Camera(),size=new T.Vector2();
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const uniforms={solarCurve:{value:0},solarMix:{value:0},scopeParts:{value:null},nativeReference:{value:null},hasNativeReference:{value:false},showScope:{value:false},restrictToWall:{value:false}};
  uniforms.mapDrawing={value:0};uniforms.mapPixel={value:1};
  uniforms.preserveSky={value:false};
  uniforms.distanceBlur={value:false};uniforms.artBands={value:new T.Vector4(...distanceBands)};uniforms.artInverseProjection={value:new T.Matrix4()};
  for(const key of ['colorMap','depthMap','ortho','stops','saturation','temperature','blur','lineWidth','ratio','channelParam','strength',
    'sceneContrast','aperture','focalDepth','shutter','shaftStrength','airScatter'])uniforms[key]={value:null};
  for(const key of ['pixel','clip','focus','sunUV'])uniforms[key]={value:new T.Vector2()};
  uniforms.previousClip={value:new T.Matrix4()};
  const currentClip=new T.Matrix4(),previousClip=new T.Matrix4(),lightInView=new T.Vector3();
  let lastCamera=null,lastScene=null,lastW=0,lastH=0,lastTime=0,cameraMotion=false;
  uniforms.clip_to_world={value:new T.Matrix4()};uniforms.world_to_paint={value:new T.Matrix4()};
  const anchorPosition=new T.Vector3();
  for(const key of ['key_direction','eye_position','view_axis'])uniforms[key]={value:new T.Vector3()};
  uniforms.brush_unit={value:1};
  const lightTarget=new T.Vector3();
  for(const k of ['subject_depth','has_subject_pass','isolated_stage'])uniforms[k]={value:null};
  const subjectDepth=createSubjectDepth(T,renderer);
  const materials=new Map();
  let target=null,mesh=null,draws=0,closed=false,style='none',usesSubject=false;
  function select(id){
    const ch=catalog.get(id);
    if(!materials.has(id))materials.set(id,new T.ShaderMaterial({name:'Final style / '+id,uniforms,
      defines:ch?{USE_STYLE:1,...(ch.depth?{USE_EDGES:1}:{}),...(id==='artisan'?{PIXEL_GRID:1}:{}),...(['painted','watercolor'].includes(id)?{SUBJECT_PAINT:1}:{})}:{},vertexShader,fragmentShader:shader(ch),
      depthTest:false,depthWrite:false,blending:T.NoBlending,toneMapped:true}));
    if(!mesh){mesh=new T.Mesh(geometry,materials.get(id));mesh.frustumCulled=false;fullScene.add(mesh);}
    else mesh.material=materials.get(id);
  }
  function release(){
    if(!target)return;
    target.dispose();target=null;
    uniforms.colorMap.value=uniforms.depthMap.value=null;
  }
  function allocate(depth,msaa){
    const samples=msaa&&renderer.capabilities.isWebGL2?Math.min(4,renderer.capabilities.maxSamples??0):0;
    if(target&&target.samples!==samples)release();
    if(target&&!!target.depthTexture!==depth)release();
    if(!target){
      const type=renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType;
      target=new T.WebGLRenderTarget(size.x,size.y,{type,samples,minFilter:T.LinearFilter,magFilter:T.LinearFilter});
      if(depth)target.depthTexture=new T.DepthTexture(size.x,size.y,T.UnsignedIntType);
    }else if(target.width!==size.x||target.height!==size.y)target.setSize(size.x,size.y);
  }
  return {
    resetHistory(){lastCamera=null;lastScene=null;cameraMotion=false;},
    render(scene,camera,values={},span=[10,100],{subject,scopeMask=null,nativeReference=null,showScope=false,isolatedStage=false,styleSky=false,mapView='iso',time=performance.now()/1000}={}){
      if(closed)throw new Error('后处理通道已释放');
      if(renderer.getRenderTarget())throw new Error('此末端通道需要画布作为输出目标');
      const {exposure=0,saturation=1,temperature=0,blur=0,contrast=1,dof=0,focusDistance=.5,motionBlur=0,cloudShafts=0,scattering=0}=values;
      renderer.getDrawingBufferSize(size);camera.updateWorldMatrix(true,false);
      currentClip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      cameraMotion=motionBlur>0 && lastCamera===camera && lastScene===scene && size.x===lastW && size.y===lastH
        && time>=lastTime && time-lastTime<.33 && !currentClip.equals(previousClip);
      uniforms.previousClip.value.copy(previousClip);previousClip.copy(currentClip);
      lastCamera=camera;lastScene=scene;lastW=size.x;lastH=size.y;lastTime=time;
      const requested=values.style??'none',mix=values.styleMix??styleDefaults.styleMix;
      if(requested!=='none'&&!catalog.has(requested))throw new Error('未知画风 '+requested);
      style=mix>0?requested:'none';
      const solarFilmMode=style==='cinema'&&values.solarStage===true;
      const useSolar=solarFilmMode||values.filmPass==='tone';
      uniforms.solarCurve.value=useSolar&&!(values.toneCurve>0)?1:0;
      uniforms.solarMix.value=solarFilmMode?mix:0;
      usesSubject=!!subject && (style==='painted'||style==='watercolor');
      if(!usesSubject){subjectDepth.release();uniforms.subject_depth.value=null;}
      uniforms.preserveSky.value=Boolean(styleSky&&style!=='none');
      uniforms.distanceBlur.value=Boolean(values.distanceBlur);
      const drawing=mapView==='plan'?1:mapView==='stardew'?2:0;
      uniforms.mapDrawing.value=drawing;
      uniforms.mapPixel.value=drawing===2?Math.max(1,Math.round(renderer.getPixelRatio()*(renderer.domElement.clientWidth<550?1:2))):1;
      uniforms.showScope.value=showScope;uniforms.nativeReference.value=nativeReference;uniforms.hasNativeReference.value=Boolean(nativeReference);
      uniforms.scopeParts.value=scopeMask;uniforms.restrictToWall.value=Boolean(scopeMask);
      if(!scopeMask&&!drawing&&!values.distanceBlur&&!useSolar&&style==='none'&&!blur&&!dof&&!cameraMotion&&!cloudShafts&&!scattering&&!exposure&&saturation===1&&contrast===1&&!temperature){
        release();renderer.render(scene,camera);return;
      }
      const channel=catalog.get(style),depth=uniforms.preserveSky.value||!!drawing||!!values.distanceBlur||!!channel?.depth||blur>0||dof>0||cameraMotion||cloudShafts>0||scattering>0;
      if(depth&&(renderer.capabilities.logarithmicDepthBuffer||(!renderer.capabilities.isWebGL2&&!renderer.extensions.has('WEBGL_depth_texture'))))throw new Error('此效果需要可采样的常规深度缓冲');
      select(useSolar?'none':style);allocate(depth,useSolar);
      const ratio=renderer.getPixelRatio();
      const u=uniforms;
      u.clip_to_world.value.multiplyMatrices(camera.matrixWorld,camera.projectionMatrixInverse);
      if(values.distanceBlur)u.artInverseProjection.value.copy(camera.projectionMatrixInverse);
      if (cloudShafts>0||scattering>0||['party','anime','painted','watercolor'].includes(style)) {
        // The most intense visible directional source is the art key. Use a fixed studio direction only if absent.
        let key=null;
        scene.traverseVisible(object=>{
          if(object.isDirectionalLight && object.intensity>0 && object.layers.test(camera.layers) && (!key||object.intensity>key.intensity))key=object;
        });
        const direction=u.key_direction.value;
        if(key){key.getWorldPosition(direction);key.target.getWorldPosition(lightTarget);direction.sub(lightTarget);}
        if(!key || direction.lengthSq()<1e-8)direction.set(-.52,.71,.48);
        direction.normalize();
        lightInView.copy(direction).transformDirection(camera.matrixWorldInverse);
        const projected=Math.hypot(lightInView.x,lightInView.y);
        if(projected>.0001)u.sunUV.value.set(.5+lightInView.x/projected*.95,.5+lightInView.y/projected*.95);
        else u.sunUV.value.set(.5,.5);
        u.eye_position.value.setFromMatrixPosition(camera.matrixWorld);
        u.view_axis.value.setFromMatrixColumn(camera.matrixWorld,2).normalize();
        u.brush_unit.value=values.brushWorldUnit??Math.max(.00001,(span[1]-span[0])*.014);
      }
      u.colorMap.value=target.texture;u.depthMap.value=target.depthTexture;
      u.pixel.value.set(1/size.x,1/size.y);u.clip.value.set(camera.near,camera.far);u.focus.value.set(...span);
      u.ortho.value=camera.isOrthographicCamera?1:0;u.ratio.value=ratio;
      u.stops.value=exposure+(solarFilmMode?(values.filmExposure??styleDefaults.filmExposure)*Math.min(1,mix):0);u.saturation.value=saturation;u.temperature.value=temperature;u.blur.value=blur*ratio;
      u.sceneContrast.value=contrast;u.aperture.value=dof*ratio;u.focalDepth.value=focusDistance;
      u.shutter.value=cameraMotion?motionBlur:0;u.shaftStrength.value=cloudShafts;u.airScatter.value=scattering;
      u.lineWidth.value=(values.lineWidth??styleDefaults.lineWidth)*ratio;u.strength.value=mix;
      u.channelParam.value=channel?.parameter?(values[channel.parameter]??channel.defaultValue):0;
      renderer.setRenderTarget(target);
      try{renderer.render(scene,camera);}finally{renderer.setRenderTarget(null);}
      u.has_subject_pass.value=usesSubject?1:0;u.isolated_stage.value=isolatedStage?1:0;
      const anchor=usesSubject?(Array.isArray(subject)?subject[0]:subject):null;
      if(anchor){
        u.world_to_paint.value.extractRotation(anchor.matrixWorld).setPosition(anchorPosition.setFromMatrixPosition(anchor.matrixWorld)).invert();
      }else u.world_to_paint.value.identity();
      if(usesSubject)u.subject_depth.value=subjectDepth.capture(scene,camera,subject,size);
      renderer.render(fullScene,fullCamera);draws++;
    },
    list:()=>Array.from(catalog.values(),ch=>({id:ch.id,label:ch.label??ch.id,inputs:ch.depth?['color','depth']:['color'],parameter:ch.parameter??null})),
    read:()=>({active:!!target,style,solarCurve:uniforms.solarCurve.value===1,cinemaStrength:uniforms.solarMix.value,
      effectiveEV:target?uniforms.stops.value:0,msaa:target?.samples??0,frameFormat:!target?'direct':target.texture.type===T.HalfFloatType?'rgba16f':'rgba8',cameraMotion,inputs:target?(usesSubject?['color','depth','subjectDepth']:target.depthTexture?['color','depth']:['color']):[],passes:draws,
      fullscreenDrawsPerFrame:target?1:0,size:target?[target.width,target.height]:null}),
    dispose(){if(closed)return;closed=true;release();subjectDepth.release();geometry.dispose();for(const m of materials.values())m.dispose();materials.clear();}
  };
}
