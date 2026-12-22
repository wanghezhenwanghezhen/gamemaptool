// Three r160's 17 PCF taps normally compare every neighbouring texel against one depth.
// For a broad horizontal receiver, evaluate its plane at each sampled texel's centre.
export function terrainShadowChunk(chunk,allPlanes=false){
  const start=chunk.indexOf('float getShadow( '),first=chunk.indexOf('#if defined( SHADOWMAP_TYPE_PCF )',start);
  const end=chunk.indexOf('#elif',first);
  if(start<0||first<0||end<0)throw Error('地面阴影需要 Three r160 的 PCF 通道');
  const plane=`
    vec2 envDepthGradient(vec3 coord){
      vec3 dx=dFdx(coord),dy=dFdy(coord);
      float det=dx.x*dy.y-dx.y*dy.x;
      vec3 n=cross(dFdx(vViewPosition),dFdy(vViewPosition));
      float up=dot(n,viewMatrix[1].xyz);
      // Use geometric slope. Source normal maps, vertical facades and nearly singular
      // projections keep the original comparison.
      if(abs(det)<1.e-12${allPlanes?"":"||up*up<.75*dot(n,n)"})return vec2(0.);
      return vec2(dx.z*dy.y-dy.z*dx.y,dx.x*dy.z-dy.x*dx.z)/det;
    }
    float envPlaneCompare(sampler2D map,vec2 uv,vec3 receiver,vec2 size,vec2 slope){
      vec2 centre=(floor(uv*size)+.5)/size;
      float delta=clamp(dot(centre-receiver.xy,slope),${allPlanes?"-.008,.008":"-.002,.002"});
      return texture2DCompare(map,uv,receiver.z+delta);
    }
  `;
  const before=chunk.slice(start,first).replace('shadowCoord.z += shadowBias;',
    'shadowCoord.z += shadowBias;\n#if defined( SHADOWMAP_TYPE_PCF )\n vec2 envSlope=envDepthGradient(shadowCoord.xyz);\n#endif');
  let taps=0;
  const pcf=chunk.slice(first,end).replace(/texture2DCompare\( shadowMap, (shadowCoord\.xy(?: \+ vec2\( [^)]* \))?), shadowCoord\.z \)/g,(_,uv)=>{
    taps++;return 'envPlaneCompare(shadowMap,'+uv+',shadowCoord.xyz,shadowMapSize,envSlope)';
  });
  if(taps!==17||!before.includes('vec2 envSlope='))throw Error('地面阴影采样核与 r160 不一致');
  return chunk.slice(0,start)+plane+before+pcf+chunk.slice(end);
}
