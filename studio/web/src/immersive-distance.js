import {distanceBands,gaussianDistanceShader} from './map-art-kernel.js';
// Distances use the map's world grid. Both passes measure Euclidean eye-to-surface distance.

const recipes = {
  soft: [1, 0.48, '#a2a368'], verse: [1, 0.95, '#ed3491'], reign: [1, 0.72, '#997655'],
  marvel: [2, 7, '#889db9'], accent: [2, 5, '#dedbd2'], pokemon: [2, 5, '#aacede']
};
const surfaceCode = `
uniform float artFamily, artStrength;
uniform vec3 artTint;
uniform vec4 artRange;
varying vec3 artWorld;
float artHash(vec2 p){return fract(sin(dot(p,vec2(23.17,79.41)))*4375.5453);}
float artStroke(vec2 p,vec2 a,vec2 b){
  vec2 ab=b-a;float t=clamp(dot(p-a,ab)/dot(ab,ab),0.,1.);
  return 1.-smoothstep(.017,.030,length(p-a-t*ab));
}
vec3 artWall(vec3 base,vec3 world,vec3 normalW){
  float vertical=1.-smoothstep(.23,.65,abs(normalW.y));
  if(vertical<.01)return base;
  vec2 uv=vec2(abs(normalW.x)>abs(normalW.z)?world.z:world.x,world.y);
  vec2 tile=floor(uv/vec2(.86,.70)), p=fract(uv/vec2(.86,.70))-.5;
  float seed=artHash(tile);
  // Water runs downward. The printed mark and folded corner share surface coordinates.
  float streak=.5+.5*sin(uv.x*47.+sin(uv.y*8.)*.6+sin(uv.x*19.));
  vec3 col=base*(1.-.19*vertical*streak*smoothstep(.55,.95,streak)*(.6+.4*sin(uv.y*9.)));
  if(seed>.59 && world.y>.12){
    p+=vec2(.08*sin(seed*72.),.08*cos(seed*41.));
    float a=.22*sin(seed*42.);p=mat2(cos(a),-sin(a),sin(a),cos(a))*p;
    if(seed>.83){
      float paper=(1.-smoothstep(.15,.16,abs(p.x)))*(1.-smoothstep(.16,.17,abs(p.y)));
      float tip=smoothstep(.197,.211,p.x+p.y);
      vec3 ink=mix(vec3(.83,.72,.47),artTint,step(.05,p.y)*.72);
      ink=mix(ink,vec3(.11,.10,.12),artStroke(p,vec2(-.10,-.06),vec2(.08,.02)));
      ink*=1.-.40*exp(-abs(p.x+p.y-.197)*91.);
      ink=mix(ink,vec3(.91,.87,.73),tip);
      col=mix(col,ink,paper*.87);
    }else{
      float line=max(artStroke(p,vec2(-.24,-.12),vec2(-.08,.14)),artStroke(p,vec2(-.08,.14),vec2(.045,-.07)));
      line=max(line,artStroke(p,vec2(.045,-.07),vec2(.22,.13)));
      if(artStrength>.85)line=max(line,artStroke(p,vec2(-.19,-.20),vec2(.24,-.12)));
      if(artStrength<.6){
        float leaf=length((p-vec2(.02,.03))*vec2(.8,1.25));
        line=mix(line,1.-smoothstep(.012,.025,abs(leaf-.12)),.70);
      }
      col=mix(col,artTint,.89*line);
    }
  }
  return mix(base,col,vertical);
}`;
const applySurface = `
if(artFamily>.5){
  float eyeDist=length(artWorld-cameraPosition);
  float closeWeight=1.-smoothstep(artRange.x,artRange.y,eyeDist);
  float farWeight=smoothstep(artRange.z,artRange.w,eyeDist);
  if(artFamily<1.5){
    // The scene material already contains texture, vertex color and lighting.
    // Fade only the added ink as its marks approach pixel size.
    float footprint=max(length(dFdx(artWorld)),length(dFdy(artWorld)));
    float printWeight=(1.-smoothstep(.035,.16,footprint))*
      mix(.4*(1.-farWeight),1.,closeWeight);
    vec3 face=normalize(cross(dFdx(artWorld),dFdy(artWorld)));
    outgoingLight=mix(outgoingLight,artWall(outgoingLight,artWorld,face),printWeight*artStrength);
  }else{
    float lum=max(.0001,dot(outgoingLight,vec3(.2126,.7152,.0722)));
    float perceptual=sqrt(clamp(lum,0.,1.)),steps=artStrength;
    float bands=(floor(perceptual*steps)+smoothstep(.44,.56,fract(perceptual*steps)))/steps;
    outgoingLight=mix(outgoingLight,outgoingLight*clamp(bands*bands/lum,.45,1.75),closeWeight*.72);
    outgoingLight=mix(outgoingLight,artTint,farWeight*.52);
  }
}
`;
export function distanceRenderer(T){
  const ranges = new T.Vector4(...distanceBands);
  const family={value:0},strength={value:0},tint={value:new T.Color()},installed=new WeakSet();
  let count=0;
  function install(root){
    root.traverse(o=>{
      if(!o.isMesh)return;
      for(const m of [].concat(o.material)){
        if(!m?.isMeshStandardMaterial||installed.has(m))continue;
        const prev=m.onBeforeCompile, oldKey=m.customProgramCacheKey();
        m.onBeforeCompile=function(shader,renderer){
          prev.call(this,shader,renderer);
          Object.assign(shader.uniforms,{artFamily:family,artStrength:strength,artTint:tint,artRange:{value:ranges}});
          shader.vertexShader='varying vec3 artWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',`
            #include <project_vertex>
            artWorld=(vec4(mvPosition.xyz,0.)*viewMatrix).xyz+cameraPosition;
          `);
          shader.fragmentShader=surfaceCode+'\n'+shader.fragmentShader.replace('#include <opaque_fragment>',applySurface+'\n#include <opaque_fragment>');
        };
        m.customProgramCacheKey=()=>oldKey+':immersive-art-2';m.needsUpdate=true;installed.add(m);count++;
      }
    });
  }
  const target=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType});
  target.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType);
  const uniforms={src:{value:target.texture},depth:{value:target.depthTexture},pixel:{value:new T.Vector2()},inverseProjection:{value:new T.Matrix4()},bands:{value:ranges}};
  const quadScene=new T.Scene(),quadCam=new T.Camera();
  quadScene.add(new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({depthTest:false,depthWrite:false,uniforms,
    vertexShader:'varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`varying vec2 coord;uniform sampler2D src,depth;uniform mat4 inverseProjection;uniform vec2 pixel;uniform vec4 bands;
    ${gaussianDistanceShader}
    void main(){
      vec3 center=distanceGaussian(src,depth,inverseProjection,coord,pixel,bands,texture2D(src,coord).rgb);
      gl_FragColor=vec4(center,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` })));
  return {
    install,
    update(style,active,stages){
      const r=recipes[style];family.value=active&&stages.has('shader')&&r?r[0]:0;
      if(r){strength.value=r[1];tint.value.set(r[2]);}
      return active&&r?.[0]===2&&stages.has('post');
    },
    render(renderer,camera,draw){
      const prev=renderer.getRenderTarget();const c=renderer.domElement;target.setSize(c.width,c.height);
      uniforms.pixel.value.set(1/c.width,1/c.height);uniforms.inverseProjection.value.copy(camera.projectionMatrixInverse);
      renderer.setRenderTarget(target);try{draw();}finally{renderer.setRenderTarget(prev);}
      renderer.render(quadScene,quadCam);
    },
    read:()=>({family:family.value,materialCount:count,ranges:ranges.toArray()})
  };
}
