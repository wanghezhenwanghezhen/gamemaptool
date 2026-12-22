// Shared by the r160 editor and r180 map. Positions are reconstructed before measuring distance.
export const distanceBands=[1.2,3.7,7.5,15.0];
export const gaussianDistanceShader=`
float surfaceDistance(sampler2D depths,mat4 invProj,vec2 uv){
  vec4 p=invProj*vec4(uv*2.-1.,texture2D(depths,uv).r*2.-1.,1.);
  return length(p.xyz/p.w);
}
vec3 distanceGaussian(sampler2D image,sampler2D depths,mat4 invProj,vec2 uv,vec2 pixel,vec4 bands,vec3 center){
  float d=surfaceDistance(depths,invProj,uv);
  float radius=.62*(1.-smoothstep(bands.x,bands.y,d))+2.5*smoothstep(bands.z,bands.w,d);
  if(radius<.02)return center;
  vec3 sum=vec3(0.);float weight=0.;
  for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){
    vec2 q=vec2(float(x),float(y)),p=uv+q*pixel*radius;
    float w=exp(-.46*dot(q,q)-abs(surfaceDistance(depths,invProj,p)-d)/max(.1,d*.12));
    sum+=texture2D(image,p).rgb*w;weight+=w;
  }
  return sum/max(.001,weight);
}
`;
