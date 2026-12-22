// Comic lettering for a camera-facing roof annotation, kept out of material shading.
export function createNameArt(T,name,id){
  const canvas=document.createElement('canvas');canvas.width=720;canvas.height=180;
  const ctx=canvas.getContext('2d');ctx.translate(360,84);ctx.transform(1,-.038,-.09,1,0,0);
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';ctx.font='900 92px "Microsoft YaHei", sans-serif';
  ctx.strokeStyle='#243049';ctx.lineWidth=18;ctx.strokeText(name,1,7,660);
  ctx.fillStyle='#f25370';ctx.fillText(name,5,8,660);ctx.strokeStyle='#293455';ctx.lineWidth=7;ctx.strokeText(name,0,0,660);
  ctx.fillStyle='#fff0ba';ctx.fillText(name,0,0,660);
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;texture.name='name/'+id;return texture;
}
export function installArchitectureShader(T,material,slot,sceneLitTones=false){
  const uniforms={
    aRelative:{value:new T.Matrix4()},
    aInk:{value:0},aTone:{value:0},aDiagnostic:{value:0},aContrast:{value:1},aSun:{value:1},
    aLit:{value:new T.Vector2(1,0)},aShade:{value:new T.Vector3(1,0,1)},
    aTone0:{value:new T.Color()},aTone1:{value:new T.Color()},aTone2:{value:new T.Color()},aTone3:{value:new T.Color()}
  };
  const baked=slot.mesh.userData.bakedDayGain;
  if(baked)Object.assign(uniforms,{aDayGain:{value:baked},aLayerTint:{value:0},aLayerLightness:{value:0}});
  const local=slot.role==='tower';
  const hooks=material.onBeforeCompile;
  material.onBeforeCompile=function(shader,renderer){
    hooks.call(this,shader,renderer);
    Object.assign(shader.uniforms,uniforms);
    if(local){
      shader.vertexShader='uniform mat4 aRelative; varying vec3 aBuildingPos;\n'+shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
        vec4 aLocal=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          aLocal=instanceMatrix*aLocal;
        #endif
        aBuildingPos=(aRelative*aLocal).xyz;`);
    }
    if(baked){
      shader.fragmentShader='uniform vec3 aDayGain; uniform float aLayerTint,aLayerLightness;\n'+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
        vec3 bakedSource=sampledDiffuseColor.rgb;
        const vec3 lumaWeights=vec3(.2126,.7152,.0722);
        float bakedY=dot(bakedSource,lumaWeights);
        vec3 bakedColor=bakedSource;
        if(aLayerTint>.5){
          // The atlas contains finished colors. Transfer palette chroma in linear space.
          vec3 hue=diffuse/max(dot(diffuse,lumaWeights),.0001);
          vec3 tinted=mix(bakedSource,bakedY*hue,.50);
          vec3 delta=tinted-vec3(bakedY);
          float headroom=(1.-bakedY)/max(.0001,max(max(delta.r,delta.g),delta.b));
          bakedColor=vec3(bakedY)+delta*min(1.,headroom);
          if(aLayerTint>1.5)bakedColor=clamp(diffuse*bakedY/.32,0.,1.);
          if(aLayerLightness!=0.)bakedColor=mix(bakedColor,vec3(step(0.,aLayerLightness)),abs(aLayerLightness));
        }
        diffuseColor.rgb=bakedColor;`);
    }
    shader.fragmentShader=(local?'varying vec3 aBuildingPos;\n':'')+`
      uniform float aTone,aDiagnostic,aContrast,aSun;
      uniform vec2 aLit;uniform vec3 aShade;
      uniform vec3 aTone0,aTone1,aTone2,aTone3;
      `+
      (slot.role==='tower'?'uniform float aInk;\n':'')+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <shadowmap_pars_fragment>','#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>');
    // Measure diffuse illumination on a neutral receiver. The authored ramp supplies
    // the albedo later, including any vertex colors or textures, exactly once.
    if(sceneLitTones){
      shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_begin>',`
        if(aTone>.5)material.diffuseColor=vec3(1.);
        #include <lights_fragment_begin>`);
    }
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 aN=normalize(inverseTransformDirection(normal,viewMatrix));
      // Source uses Z up. In the r160 Y-up scene the frozen light becomes (-X,+Y,+Z).
      vec3 aLight=normalize(vec3(-.4055798,.819152,.4055798));
      ${sceneLitTones?`
      #if NUM_DIR_LIGHTS > 0
        aLight=normalize(inverseTransformDirection(directionalLights[0].direction,viewMatrix));
      #endif`:''}
      float aDot=dot(aN,aLight);
      float aRegion=.17+.14*max(aN.y,0.)+.055*(1.+aN.y)+.07*max(aDot+.5,0.)+.58*max(aDot,0.)*getShadowMask()*aSun;
      float aBand=aRegion>=.78?0.:aRegion>=.48?1.:aRegion>=.285?2.:3.;
      vec3 aChosen=aBand<.5?aTone0:aBand<1.5?aTone1:aBand<2.5?aTone2:aTone3;
      ${baked?`
      // Only the change in illumination is applied to a prelit layer. Discard billboard specular.
      vec3 bakedLit=reflectedLight.directDiffuse+reflectedLight.indirectDiffuse;
      outgoingLight=bakedLit/aDayGain;
      if(aTone>.5){
        float value=sqrt(bakedY);
        vec3 tone=aTone<3.5?(value>.72?aTone0:value>.38?aTone1:aTone3):
          (value>.75?aTone0:value>.53?aTone1:value>.32?aTone2:aTone3);
        float toneY=max(dot(tone,lumaWeights),.0001);
        vec3 response=bakedLit/max(bakedColor,vec3(.0001))/aDayGain;
        outgoingLight=mix(bakedSource,bakedY*tone/toneY,.65)*response;
      }`:`if(aTone>.5){
        if(aTone<3.5){aChosen=aRegion>=.78?aTone0:aRegion>=.285?aTone1:aTone3;}
        outgoingLight=aChosen;
        ${sceneLitTones?`
        // Keep the palette's bright chip as the ceiling for matte surfaces in direct sun.
        vec3 incidentDiffuse=reflectedLight.directDiffuse+reflectedLight.indirectDiffuse;
        float peak=max(incidentDiffuse.r,max(incidentDiffuse.g,incidentDiffuse.b));
        outgoingLight*=incidentDiffuse/max(1.,peak);`:''}
        #ifdef USE_MAP
          outgoingLight*=sampledDiffuseColor.rgb;
        #endif
        #ifdef USE_COLOR
          outgoingLight*=vColor.rgb;
        #endif
        #ifdef USE_COLOR_ALPHA
          outgoingLight*=vColor.rgb;
        #endif
      }`}
      if(aLit.x!=1.||aLit.y!=0.||aShade.x!=1.||aShade.y!=0.||aShade.z!=1.){
        float aLitWeight=0.;
        #if NUM_DIR_LIGHTS > 0
          aLitWeight=smoothstep(-.15,.70,dot(normal,directionalLights[0].direction))*getShadowMask();
        #endif
        // Temperature modifies the red / blue balance in linear space. Pivoted luminance
        // contrast retains the hue ratios inside the screened shadow region.
        vec3 aLitTint=exp2(aLit.y*vec3(.49,.025,-.65));
        vec3 aShadeTint=exp2(aShade.y*vec3(.49,.025,-.65));
        float aY=dot(max(outgoingLight,vec3(0.)),vec3(.2126,.7152,.0722));
        float aShadeGain=exp2(1.-aShade.x)*pow(clamp(aY/.18,.015,32.),aShade.z-1.);
        outgoingLight*=mix(aShadeTint*aShadeGain,aLitTint*aLit.x,aLitWeight);
      }
      outgoingLight=max(vec3(0.),(outgoingLight-.18)*aContrast+.18);
      `+(slot.role==='tower'?`
      float aPhase=dot(aBuildingPos,vec3(.83,1.25,.55))*8.;
      float aAA=max(fwidth(aPhase),.001);
      float aStripe=(1.-smoothstep(.07,.07+aAA,abs(fract(aPhase)-.5)))*(1.-smoothstep(.26,.65,aAA));
      outgoingLight*=1.-aInk*aStripe*smoothstep(-.5,.5,aN.x-aN.z)*(1.-abs(aN.y))*.85;
      `:'')+`
      if(aDiagnostic==1.)outgoingLight=aTone>.5?aTone0:diffuseColor.rgb;
      if(aDiagnostic==2.)outgoingLight=.5+.5*aN;
      if(aDiagnostic==3.)outgoingLight=aBand<.5?vec3(.90,.77,.45):aBand<1.5?vec3(.45,.67,.51):aBand<2.5?vec3(.25,.40,.58):vec3(.12,.13,.22);
      if(aDiagnostic==4.)outgoingLight=vec3(1.);
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey=()=>'architecture-v7-'+Number(sceneLitTones)+'-'+Number(Boolean(baked))+'-'+Number(slot.role==='tower')+'-'+slot.programVariant;
  return uniforms;
}
