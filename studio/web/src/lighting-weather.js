import {solarPath} from './solar-path.js';
import {RectAreaLightUniformsLib} from './environment-area-lut.js';
import {createShadowBindings} from './environment-shadows.js';
import {createPrecipitation} from './environment-precipitation.js';

import {createStyleSky} from './style-sky.js';

const control=(group,key,label,min,max,step,initial,unit)=>({group,key,label,min,max,step,default:initial,unit});
export const lightingControls=[
  control('light','keyIntensity','主光强度',0,8,.05,2.45,'倍'),
  control('light','keyKelvin','主光色温',2200,12000,100,5600,'K'),
  control('light','fillIntensity','半球补光',0,5,.05,1.65,'倍'),
  control('light','fillKelvin','补光色温',2200,12000,100,6500,'K'),
  control('light','pointIntensity','点光源',0,8,.1,0,'相对强度'),
  control('light','areaIntensity','矩形面光源',0,12,.1,0,'相对亮度'),
  control('light','lineIntensity','条形面光源',0,28,.2,0,'相对亮度'),
  control('light','dynamicLight','绕行动光源',0,8,.1,0,'相对强度'),
  control('light','lightMapGain','烘焙光照贴图',0,4,.05,1,'倍'),
  control('shadow','shadowStrength','投影强度',0,1,.05,.75,'比例'),
  control('shadow','shadowKelvin','阴影色温',2200,12000,100,6500,'K'),
  control('shadow','shadowSoftness','阴影羽化',0,12,.25,2,'阴影纹素'),
  control('shadow','shadowContrast','阴影内部对比度',.3,2,.05,1,'倍'),
  control('weather','hour','当地时刻',0,24,.25,14,'时'),
  control('weather','wind','风力',0,3,.05,0,'相对风速'),
  control('weather','precipitation','降水量',0,1,.05,.7,'比例'),
  control('atmosphere','scattering','空气散射',0,1,.01,0,'相对密度'),
  control('atmosphere','fogDensity','额外雾密度',0,1,.01,0,'相对密度'),
  control('atmosphere','cloudShafts','云隙光',0,1,.05,0,'强度'),
  control('atmosphere','blur','远景模糊',0,16,.5,0,'CSS px'),
  control('post','exposure','曝光补偿',-3,3,.05,0,'EV'),
  control('post','temperature','整体冷暖',-1,1,.05,0,'偏移'),
  control('post','saturation','饱和度',0,2,.05,1,'倍'),
  control('post','contrast','整体对比度',.3,2,.05,1,'倍'),
  control('post','dof','景深模糊半径',0,16,.5,0,'CSS px'),
  control('post','focusDistance','对焦深度',0,1,.01,.5,'近 → 远'),
  control('post','motionBlur','相机运动模糊',0,1,.05,0,'快门比例')
];
export const weatherOptions=Object.freeze({clear:'晴天',rain:'雨',snow:'雪',fog:'雾'});
const defaults=Object.fromEntries(lightingControls.map(d=>[d.key,d.default]));

// Hubs Blender exporter's material MOZ_lightmap is a TextureInfo plus intensity.
// assignTexture keeps the selected UV channel and KHR_texture_transform of the source GLB.
export function materialLightMapPlugin(parser){
  return {name:'MOZ_lightmap',loadMaterial(index){
    const info=parser.json.materials[index]?.extensions?.MOZ_lightmap;
    if(!info)return null;
    if(!Number.isInteger(info.index)||info.index<0||!parser.json.textures?.[info.index])
      throw Error('GLB 的 MOZ_lightmap 贴图索引无效');
    if(info.intensity!=null&&(!Number.isFinite(info.intensity)||info.intensity<0))throw Error('GLB 光照贴图强度无效');
    const params={};
    return Promise.all([parser.loadMaterial(index),parser.assignTexture(params,'lightMap',info)]).then(([material,texture])=>{
      if(!texture)throw Error('GLB 的 MOZ_lightmap 贴图无法解码');
      // Hubs uses linear irradiance, independently of any base-color usage of the same image.
      // assignTexture already clones for a different UV channel or KHR_texture_transform.
      if((info.texCoord??0)===0&&!info.extensions?.KHR_texture_transform)texture=texture.clone();
      texture.colorSpace='srgb-linear';material.lightMap=texture;material.lightMapIntensity=info.intensity??1;
      return material;
    });
  }};
}

// Convert approximate Planckian chromaticity from display sRGB into Three's working space.
// Neutral D65 is unity; changing shadow temperature at neutral preserves baseline shading.
function kelvin(T,value,color){
  const calculate=k=>{
    const a=k/100;
    return [a<=66?255:329.698727*Math.pow(a-60,-.13320476),
      a<=66?99.4708026*Math.log(a)-161.119568:288.12217*Math.pow(a-60,-.07551485),
      a>=66?255:a<=19?0:138.51773*Math.log(a-10)-305.04479].map(x=>Math.max(0,Math.min(255,x))/255);
  };
  const rgb=calculate(value),white=calculate(6500);
  return color.setRGB(rgb[0]/white[0],rgb[1]/white[1],rgb[2]/white[2],T.SRGBColorSpace);
}
const lutUsers=new WeakMap(),lutKeys=['LTC_FLOAT_1','LTC_FLOAT_2','LTC_HALF_1','LTC_HALF_2'];
function acquireLuts(T){
  const lib=T.UniformsLib;
  let entry=lutUsers.get(lib);
  if(!entry){
    const external=lutKeys.every(k=>lib[k]?.isTexture);
    const before=lutKeys.map(k=>lib[k]);
    if(!external)RectAreaLightUniformsLib.init(T);
    entry={users:0,external,before,owned:lutKeys.map(k=>lib[k])};lutUsers.set(lib,entry);
  }
  entry.users++;
  return ()=>{
    if(--entry.users)return;
    if(!entry.external)lutKeys.forEach((k,i)=>{
      if(lib[k]===entry.owned[i])lib[k]=entry.before[i];
      entry.owned[i].dispose();
    });
    lutUsers.delete(lib);
  };
}

export function createAtmosphere(T,renderer,scene){
  const styledSky=createStyleSky(T,renderer);
  const group=new T.Group(),weatherGroup=new T.Group(),center=new T.Vector3();
  const key=new T.DirectionalLight(),fill=new T.HemisphereLight();
  const point=new T.PointLight('#ffbd8d'),dynamic=new T.PointLight('#9bdcff');
  const area=new T.RectAreaLight('#ffdfab'),line=new T.RectAreaLight('#b5dbff');
  group.name='环境布光';key.name='环境主光';group.add(key,key.target,fill,point,area,line,dynamic,weatherGroup);
  key.shadow.mapSize.set(1024,1024);key.shadow.autoUpdate=false;
  const bindings=createShadowBindings(T,scene,key,group),weatherFX=createPrecipitation(T,weatherGroup);
  const fog=new T.FogExp2(),sky=new T.Color(),shadowTint=new T.Color();
  const groundColor=new T.Color('#a6aba6'),noon=new T.Color('#cedfe9'),night=new T.Color('#1b2841'),horizon=new T.Color('#e2aa89');
  let radius=1,values={...defaults,weather:'clear'},enabled=false,closed=false,seconds=0,releaseLuts=null,host=null;
  let anchor=null,localRadius=1,terrainMode=false,activePath=null;
  function position(light,x,y,z){light.position.set(x,y,z).multiplyScalar(radius).add(center);}
  function positionLocalLights(){
    const origin=anchor??center,r=anchor?localRadius:radius;
    area.position.set(-1.05,.7,1.3).multiplyScalar(r).add(origin);
    area.width=1.5*r;area.height=.85*r;area.lookAt(origin);
    line.position.set(1.05,.25,1.05).multiplyScalar(r).add(origin);
    line.width=1.65*r;line.height=.095*r;line.lookAt(origin);
    point.position.set(.7,.4,.85).multiplyScalar(r).add(origin);point.distance=3.5*r;
    point.intensity=values.pointIntensity*r*r;
  }
  function fit(origin,r,metricTerrain=false){
    terrainMode=Boolean(metricTerrain&&renderer.capabilities.isWebGL2);bindings.setTerrain(terrainMode);
    if(closed)throw Error('环境模块已释放');
    center.copy(origin);radius=Math.max(.001,r);
    weatherGroup.scale.setScalar(radius);weatherGroup.position.copy(center);key.target.position.copy(center);
    positionLocalLights();dynamic.distance=3.0*radius;
    Object.assign(key.shadow.camera,{left:-1.58*radius,right:1.58*radius,top:1.58*radius,bottom:-1.58*radius,near:.02*radius,far:7.5*radius});
    key.shadow.camera.updateProjectionMatrix();key.shadow.normalBias=.0012*radius;key.shadow.bias=-.00015;
    if(enabled){bindings.refresh();update();}
  }
  function update(){
    if(!enabled)return;
    const v=values,phase=(v.hour-6)*Math.PI/12;
    // Solar declination through the demo year, at Beijing's latitude (spring equinox at phase zero).
    const declination=.4091*Math.sin(2*Math.PI*(v.seasonPhase??0)),latitude=.696;
    const altitude=Math.sin(phase)*Math.cos(declination)+Math.tan(latitude)*Math.sin(declination);
    const lightHeight=Math.max(.16,Math.abs(altitude)*1.9),day=T.MathUtils.smoothstep(altitude,-.15,.32);
    const twilight=Math.max(0,1-Math.abs(altitude)*3);
    const wx=v.weather==='rain'?.62:v.weather==='snow'?.83:v.weather==='fog'?.73:1;
    position(key,-1.85*Math.cos(phase),lightHeight,1.22*Math.sin(phase+.3));key.target.position.copy(center);
    kelvin(T,T.MathUtils.clamp(v.keyKelvin-1900*twilight+1200*(1-day),1800,15000),key.color);
    key.intensity=v.keyIntensity*(.11+.89*day)*wx;key.castShadow=v.shadowStrength>0;
    key.shadow.radius=Math.max(.02,v.shadowSoftness);key.shadow.needsUpdate=true;
    kelvin(T,v.fillKelvin,fill.color);fill.groundColor.copy(groundColor);
    fill.intensity=v.fillIntensity*(.29+.71*day)*(wx+.16*(1-wx));
    activePath=v.solarStage?solarPath(v.hour,v.seasonPhase):null;
    bindings.setTerrain(activePath&&renderer.capabilities.isWebGL2?2:terrainMode);
    const resolution=activePath?Math.min(2048,renderer.capabilities.maxTextureSize):1024;
    if(key.shadow.mapSize.x!==resolution){
      key.shadow.map?.dispose();key.shadow.map=null;key.shadow.mapSize.set(resolution,resolution);
    }
    if(activePath){
      const elevation=activePath.active[1],sun=activePath.daylight;
      const daylight=T.MathUtils.smoothstep(activePath.sun[1],-.125,.225);
      const lowSun=1-T.MathUtils.smoothstep(Math.abs(activePath.sun[1]),.025,.38);
      key.position.fromArray(activePath.active).multiplyScalar(radius*2).add(center);
      const direct=T.MathUtils.smoothstep(elevation,.002,.18);
      key.intensity=v.keyIntensity*(sun?2.2356*(.56+.44*Math.sqrt(Math.max(0,elevation))):.145)*direct*wx;
      kelvin(T,T.MathUtils.clamp(v.keyKelvin+(sun?-2600*lowSun:4300),1800,15000),key.color);
      if(!sun)key.color.multiply(shadowTint.set('#97b7f3'));
      fill.intensity=v.fillIntensity*(.235+.765*daylight)*.606*(1.+.17*(1.-wx));
      fill.color.lerp(shadowTint.set('#9fbde1'),(1.-daylight)*.66+.12*daylight);
      fill.color.lerp(shadowTint.set('#c3dafa'),.26*daylight);
      fill.groundColor.copy(groundColor).lerp(shadowTint.set('#635e58'),.22*daylight);
    }
    const design=styledSky.configure(v.skyStyle,v,altitude,day,twilight);
    if(design){
      const sign=design.daylight?1:-1;
      if(activePath)design.sunDirection.fromArray(activePath.sun);
      key.position.copy(design.sunDirection).multiplyScalar(activePath?(activePath.daylight?1:-1):sign);
      key.position.y=Math.max(activePath?.00001:.09,key.position.y);
      key.position.multiplyScalar(radius*2).add(center);
      key.color.multiply(design.white.clone().lerp(design.key,.55));
      fill.color.multiply(design.white.clone().lerp(design.fill,.42));
      fill.groundColor.lerp(design.ground,.24);
    }
    bindings.bakedTint.copy(fill.color).multiplyScalar(fill.intensity);
    bindings.bakedTint.r+=key.color.r*key.intensity*.55;
    bindings.bakedTint.g+=key.color.g*key.intensity*.55;
    bindings.bakedTint.b+=key.color.b*key.intensity*.55;
    bindings.bakedTint.multiplyScalar(1/(defaults.fillIntensity+.55*defaults.keyIntensity));
    point.visible=v.pointIntensity>0;const localScale=anchor?localRadius:radius;point.intensity=v.pointIntensity*localScale*localScale;
    area.visible=v.areaIntensity>0;area.intensity=v.areaIntensity;
    line.visible=v.lineIntensity>0;line.intensity=v.lineIntensity;
    if((area.visible||line.visible)&&!releaseLuts)releaseLuts=acquireLuts(T);
    dynamic.visible=v.dynamicLight>0;dynamic.intensity=v.dynamicLight*radius*radius;
    sky.copy(night).lerp(noon,day).lerp(horizon,.55*twilight);
    const weatherFog=({rain:.085,snow:.12,fog:.27})[v.weather]??0;
    if(design)sky.copy(design.fill);
    fog.color.copy(sky);
    fog.density=(v.fogDensity*.65+weatherFog)/radius;
    scene.fog=fog.density>0?fog:host.fog;
    if(host.background?.isColor)scene.background=sky;
    bindings.gain(v.lightMapGain);
    bindings.update(v.shadowStrength,kelvin(T,v.shadowKelvin,shadowTint),v.shadowContrast);
    weatherFX.set(v.weather,v.wind,v.precipitation,renderer.getPixelRatio());
    tick(seconds);renderer.shadowMap.needsUpdate=true;
  }
  function tick(t){
    if(!enabled)return;
    seconds=Number.isFinite(t)?t:0;
    if(dynamic.visible)position(dynamic,Math.cos(seconds*.75)*1.05,.27+.25*Math.sin(seconds*.5),Math.sin(seconds*.75)*1.05);
    if(weatherFX.active())weatherFX.tick(seconds);
  }
  function setEnabled(on){
    if(closed||enabled===on)return;
    const shadows=renderer.shadowMap;
    enabled=on;
    if(on){
      host={fog:scene.fog,background:scene.background,enabled:shadows.enabled,type:shadows.type,needsUpdate:shadows.needsUpdate};
      scene.add(group);shadows.type=T.PCFShadowMap;shadows.enabled=true;bindings.refresh();update();
    }else{
      bindings.release();group.removeFromParent();scene.fog=host.fog;scene.background=host.background;
      shadows.enabled=host.enabled;shadows.type=host.type;shadows.needsUpdate=host.needsUpdate;host=null;
    }
  }
  fit(center,1);setEnabled(true);
  // Linear Lambert gain on a +Z billboard under the unmodified daytime rig.
  // Dividing by this reference preserves the illumination already present in the RGB image.
  const dayDirection=key.position.clone().sub(key.target.position).normalize();
  const bakedDayGain=fill.color.clone().lerp(fill.groundColor,.5).multiplyScalar(fill.intensity);
  bakedDayGain.add(key.color.clone().multiplyScalar(key.intensity*Math.max(0,dayDirection.z))).multiplyScalar(1/Math.PI);
  return {
    bakedDayGain,
    setLightAnchor(origin,r){
      if(closed)throw Error('环境模块已释放');
      if(origin){
        if(![origin.x,origin.y,origin.z,r].every(Number.isFinite)||r<=0)throw Error('灯组锚点需要有效中心和正半径');
        anchor??=new T.Vector3();anchor.copy(origin);localRadius=r;
      }else anchor=null;
      positionLocalLights();
    },
    renderSky(camera,mode,show){
      if(!enabled)return false;
      const backdrop=show?styledSky.draw(camera,mode):null;
      if(backdrop||host.background?.isColor)scene.background=backdrop??sky;
      return Boolean(backdrop?.isTexture);
    },
    fit,tick,setEnabled,refresh(){if(enabled){bindings.refresh();key.shadow.needsUpdate=true;renderer.shadowMap.needsUpdate=true;}},
    apply(input={}){
      if(closed)throw Error('环境模块已释放');
      const v={...defaults,solarStage:input.solarStage===true,skyStyle:input.skyStyle??'none',weather:input.weather??'clear',seasonPhase:input.seasonPhase??0};
      if(!Object.hasOwn(weatherOptions,v.weather))throw Error('未知天气 '+v.weather);
      for(const d of lightingControls){
        const n=input[d.key]??d.default;
        if(!Number.isFinite(n))throw Error(d.label+' 需要有限数值');
        v[d.key]=T.MathUtils.clamp(n,d.min,d.max);
      }
      values=v;update();
    },
    get active(){return enabled&&(dynamic.visible||weatherFX.active());},
    read:()=>({enabled,path:activePath,styleSky:enabled?styledSky.read():null,keyColor:key.color.getHexString(),fillColor:fill.color.getHexString(),active:enabled&&(dynamic.visible||weatherFX.active()),weather:values.weather,simulationTime:seconds,
      keyIntensity:key.intensity,keyPosition:key.position.toArray(),fillIntensity:fill.intensity,
      pointIntensity:point.intensity,areaIntensity:area.intensity,lineIntensity:line.intensity,dynamicPosition:dynamic.position.toArray(),
      lightAnchor:anchor?{center:anchor.toArray(),radius:localRadius}:null,localLightPositions:[point,area,line].map(light=>light.position.toArray()),
      fogDensity:enabled?scene.fog?.density??0:0,particles:enabled?weatherFX.read():{kind:'clear',count:0},...bindings.read(),
      shadowSize:enabled&&key.castShadow?key.shadow.mapSize.x:0,values:{...values}}),
    dispose(){if(closed)return;setEnabled(false);closed=true;styledSky.dispose();key.shadow.dispose();weatherFX.dispose();releaseLuts?.();group.clear();}
  };
}
