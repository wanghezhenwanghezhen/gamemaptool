// Seeds stay on the GPU. The same simulation time and weather parameters reproduce a frame.
export function createPrecipitation(T,group){
  const cache=new Map();
  const uniforms={clock:{value:0},wind:{value:0},density:{value:1},dpr:{value:1}};
  const specs={rain:{count:1100,line:true,color:'#b8d9ed'},snow:{count:850,color:'#f8fbff'},dust:{count:180,color:'#d7cba9'}};
  let mode='clear',strength=1;
  function make(kind){
    const spec=specs[kind],steps=spec.line?2:1,coords=[],ends=[];
    let seed=5313;
    const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    for(let i=0;i<spec.count;i++){
      const x=random(),y=random(),z=random();
      for(let j=0;j<steps;j++){coords.push(x,y,z);ends.push(j);}
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(coords,3));
    geometry.setAttribute('end',new T.Float32BufferAttribute(ends,1));
    const material=new T.ShaderMaterial({
      transparent:true,depthWrite:false,uniforms:{...uniforms,tint:{value:new T.Color(spec.color)}},
      defines:{[kind.toUpperCase()]:1},vertexShader:`
        uniform float clock,wind,dpr;attribute float end;varying float alpha;
        void main(){
          float t=mod(clock,16384.);
          vec3 p=position;float speed=.045;float fall=.10;alpha=.82;
          #ifdef RAIN
            speed=.34;fall=.9;alpha=.60;
          #endif
          #ifdef DUST
            speed=.021;fall=.01;alpha=.43;
          #endif
          p.x=fract(p.x+t*wind*.055);
          p.y=fract(p.y-t*speed*(.8+.4*position.x));
          p.z=fract(p.z+t*wind*.017);
          #ifdef SNOW
            p.x+=.016*sin(t*1.1+position.z*37.);
          #endif
          p=(p-.5)*vec3(3.4,2.4,3.4);
          #ifdef RAIN
            p+=vec3(-wind*.014,fall*.078,0.)*end;
          #endif
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
          gl_PointSize=(1.2+1.9*position.y)*dpr;
        }`,fragmentShader:`
        uniform vec3 tint;varying float alpha;
        void main(){
          float a=alpha;
          #ifndef RAIN
            a*=1.-smoothstep(.17,.49,length(gl_PointCoord-.5));
          #endif
          gl_FragColor=vec4(tint,a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`});
    const mesh=spec.line?new T.LineSegments(geometry,material):new T.Points(geometry,material);
    mesh.frustumCulled=false;mesh.visible=false;mesh.renderOrder=5;group.add(mesh);cache.set(kind,mesh);
    return mesh;
  }
  function set(weather,wind,amount,ratio){
    mode=weather==='rain'||weather==='snow'?weather:wind>0?'dust':'clear';
    strength=amount;uniforms.wind.value=wind;uniforms.dpr.value=ratio;
    for(const m of cache.values())m.visible=false;
    if(mode==='clear')return;
    const spec=specs[mode],m=cache.get(mode)??make(mode);
    const particles=Math.floor(spec.count*(mode==='dust'?Math.min(1,wind*.4):strength));
    m.geometry.setDrawRange(0,particles*(spec.line?2:1));m.visible=particles>0;
  }
  return {set,tick(t){uniforms.clock.value=t;},active:()=>cache.get(mode)?.visible??false,
    read:()=>({kind:mode,count:(cache.get(mode)?.geometry.drawRange.count??0)/(mode==='rain'?2:1)}),
    dispose(){for(const m of cache.values()){m.removeFromParent();m.geometry.dispose();m.material.dispose();}cache.clear();}};
}
