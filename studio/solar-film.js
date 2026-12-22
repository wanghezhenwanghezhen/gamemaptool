// One scene-linear transfer, with a bounded toe and shoulder. No second display-space exposure.
export const solarFilm=`
uniform float solarCurve,solarMix;
vec3 solarGrade(vec3 rgb,vec2 uv){
    float y=max(dot(rgb,LUMA),0.0);
    if(y<1.e-7)return vec3(0.);
    float level=y;
    if(solarMix>0.){
        // Meter neighbours in HDR. Never copy a neighbouring surface's hue.
        float avg=0.,sum=0.,halo=0.;
        float centre=max(dot(texture2D(colorMap,uv).rgb,LUMA),1.e-5);
        for(int i=0;i<12;i++){
            float t=float(i)+.5;
            vec2 d=vec2(cos(2.4*t),sin(2.4*t))*(.9+t*1.4)*pixel*ratio;
            float l=max(dot(texture2D(colorMap,uv+d).rgb,LUMA),1.e-5);
            float delta=log2(l/centre);
            float w=exp(-.46*abs(delta));
            avg+=w*clamp(delta,-1.5,1.5);sum+=w;
            halo+=smoothstep(.87,2.65,l);
        }
        float local=clamp(-avg/max(sum,.001),-.65,.65);
        float slope=log2(max(level,.005)/.26);
        float contrast=.19*clamp(slope,-1.85,1.6)*smoothstep(.006,.085,level);
        float falloff=dot(uv-.5,uv-.5);
        level*=exp2(solarMix*(.54*local+contrast-.68*falloff));
        level+=solarMix*.0019*halo;
    }
    if(solarCurve>.5){
        // A low-end toe avoids dead blacks. Blend to an asymptotic shoulder above 0.45.
        level+=.013*(1.-exp(-level*65.))*exp(-level*7.);
        float high=max(level-.45,0.);
        level=min(level,.45)+.55*(1.-exp(-high/.55));
    }
    vec3 chroma=rgb/y-1.;
    float peak=max(0.,max(chroma.r,max(chroma.g,chroma.b)));
    float sat=level;
    // Roll chroma smoothly into the display gamut. Do not pin an entire sunlit wall to R=255 at dusk.
    float room=max(.000001,1.-level);
    if(solarCurve>.5 && peak*level>.76*room){
        float roll=(peak*level-.76*room)/(.2*room);
        sat=room*(.76+.2*(1.-exp(-roll)))/max(peak,.000001);
    }
    return vec3(level)+chroma*sat;
}
`;
export function comparePass(values,mode){
  if(mode==='raw')return {};
  if(mode==='tone'||mode==='film')return {solarStage:true,filmPass:mode,style:mode==='film'?'cinema':'none',
    styleMix:1,filmExposure:0,exposure:values.exposure??0};
  return values;
}
