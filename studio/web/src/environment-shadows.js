import {terrainShadowChunk} from './terrain-shadow.js';
// Three r160 directional shadow sampling. Preserve the host's material hook and program variant.
export function createShadowBindings(T,scene,key,ownedGroup) {
  const direction=new T.Vector3();
  const uniforms={
    envBakedTint:{value:new T.Color(1,1,1)},envSunDirection:{value:direction},envShadowStrength:{value:1},
    envShadowTint:{value:new T.Color(1,1,1)},envShadowContrast:{value:1}
  };
  const materials=new Map(), meshes=new Map();
  let lightMapGain=1,terrain=false,terrainChunk;
  const originalLookup=/directLight\.color \*= \( directLight\.visible && receiveShadow \) \? (getShadow\( directionalShadowMap\[ i \][^;]*?\)) : 1\.0;/;
  const receiver=T.ShaderChunk.lights_fragment_begin.replace(originalLookup,(_,lookup)=>`
    {
    float envVisibility = (directLight.visible && receiveShadow) ? ${lookup} : 1.0;
    if(dot(directLight.direction,mat3(viewMatrix)*envSunDirection)>0.99999){
      envOcclusion=(1.0-envVisibility)*envShadowStrength;
      directLight.color*=1.0-envOcclusion;
    }else{
      directLight.color*=envVisibility;
    }
    }`);
  if(receiver===T.ShaderChunk.lights_fragment_begin)throw Error('阴影材质接口需要 Three r160。');
  const grade=`
    if(envOcclusion>0.0001){
      float lum=max(dot(max(outgoingLight,0.0),vec3(.2126,.7152,.0722)),.00001);
      float gain=pow(clamp(lum/.18,.015,32.),envShadowContrast-1.);
      outgoingLight*=mix(vec3(1.),envShadowTint*gain,envOcclusion);
    }
    #include <opaque_fragment>`;
  function track(material){
    if(!material||materials.has(material))return;
    const oldHook=material.onBeforeCompile,oldCache=material.customProgramCacheKey;
    const record={oldHook,oldCache,originalLightMap:material.lightMapIntensity};
    const baked=material.isMeshBasicMaterial&&material.userData.bakedArchitecture;
    if(baked||material.isMeshStandardMaterial||material.isMeshLambertMaterial||material.isMeshPhongMaterial||material.isMeshToonMaterial){
      record.hook=function(shader,renderer){
        oldHook.call(this,shader,renderer);
        if(baked){
          shader.uniforms.envBakedTint=uniforms.envBakedTint;
          shader.fragmentShader='uniform vec3 envBakedTint;\n'+shader.fragmentShader.replace('#include <opaque_fragment>','outgoingLight*=envBakedTint;\n#include <opaque_fragment>');
          return;
        }
        if(!shader.fragmentShader.includes('#include <lights_fragment_begin>'))return;
        if(terrain&&material.isMeshStandardMaterial){
          terrainChunk??=terrainShadowChunk(T.ShaderChunk.shadowmap_pars_fragment,terrain===2);
          shader.fragmentShader=shader.fragmentShader.replace('#include <shadowmap_pars_fragment>',terrainChunk);
        }
        Object.assign(shader.uniforms,uniforms);
        shader.fragmentShader='uniform vec3 envSunDirection, envShadowTint;\nuniform float envShadowStrength, envShadowContrast;\n'+shader.fragmentShader
          .replace('#include <lights_fragment_begin>','float envOcclusion=0.0;\n'+receiver)
          .replace('#include <opaque_fragment>',grade);
      };
      // Three's default cache key calls this.onBeforeCompile.toString(). Preserve that original variant.
      const builtin=oldCache===T.Material.prototype.customProgramCacheKey;
      record.cache=function(){return (builtin?oldHook.toString():oldCache.call(this))+'|env-shadow-r160-v3-'+Number(!!baked)+'-'+Number(material.isMeshStandardMaterial?terrain:0);};
      record.hook.environmentOriginal=oldHook;
      record.hook.environmentLightMapIntensity=record.originalLightMap;
      record.cache.environmentOriginal=oldCache;
      material.onBeforeCompile=record.hook;material.customProgramCacheKey=record.cache;material.needsUpdate=true;
    }
    if(record.hook||material.lightMap)materials.set(material,record);
  }
  function untrack(m,rec){
    if(rec.hook&&m.onBeforeCompile===rec.hook){m.onBeforeCompile=rec.oldHook;m.needsUpdate=true;}
    if(rec.cache&&m.customProgramCacheKey===rec.cache)m.customProgramCacheKey=rec.oldCache;
    if(m.lightMap&&rec.originalLightMap!==undefined)m.lightMapIntensity=rec.originalLightMap;
  }
  function refresh(){
    const liveMaterials=new Set(),liveMeshes=new Set();
    function visit(object){
      if(object===ownedGroup)return;
      if(object.isMesh){
        const list=Array.isArray(object.material)?object.material:[object.material];
        liveMeshes.add(object);
        if(!meshes.has(object)&&!object.userData.originalLayer&&!object.userData.parcelPlan){
          meshes.set(object,[object.castShadow,object.receiveShadow]);
          if(!object.userData.receiverOnly&&list.some(m=>m&&(!m.transparent||m.alphaTest>0)))object.castShadow=true;
          object.receiveShadow=true;
        }
        for(const m of list){liveMaterials.add(m);track(m);}
      }
      for(const child of object.children)visit(child);
    }
    visit(scene);
    for(const [m,rec] of materials)if(!liveMaterials.has(m)){untrack(m,rec);materials.delete(m);}
    for(const [obj,flags] of meshes)if(!liveMeshes.has(obj)){
      [obj.castShadow,obj.receiveShadow]=flags;meshes.delete(obj);
    }
    gain(lightMapGain);
  }
  function gain(value){
    lightMapGain=value;
    for(const [m,rec] of materials)if(m.lightMap)m.lightMapIntensity=rec.originalLightMap*value;
  }
  return {
    refresh,gain,bakedTint:uniforms.envBakedTint.value,
    setTerrain(enabled){
      if(terrain===enabled)return;
      terrain=enabled;terrainChunk=null;for(const [material,r] of materials)if(r.hook&&material.isMeshStandardMaterial)material.needsUpdate=true;
    },
    update(strength,tint,contrast){
      direction.subVectors(key.position,key.target.position).normalize();uniforms.envShadowStrength.value=strength;
      uniforms.envShadowTint.value.copy(tint);uniforms.envShadowContrast.value=contrast;
    },
    read:()=>({unlitSurfaces:[...materials.keys()].filter(m=>m.userData.bakedArchitecture).length,unlitTint:uniforms.envBakedTint.value.toArray(),receivers:meshes.size,lightMaps:[...materials.keys()].filter(m=>m.lightMap).length}),
    release(){
      for(const [m,rec] of materials)untrack(m,rec);
      for(const [obj,flags] of meshes)[obj.castShadow,obj.receiveShadow]=flags;
      materials.clear();meshes.clear();
    }
  };
}
