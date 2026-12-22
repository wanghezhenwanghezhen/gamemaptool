// Print and cel fragments for the active library. All return display-referred RGB.
export const fragments={
cel: `
vec3 paint(vec3 color, vec2 edges, vec2 px) {
    if (has_surface < 0.5) {
        return mix(vec3(0.88, 0.95, 0.94), vec3(0.58, 0.79, 0.83), st.y);
    }
    float value = max(max(color.r, color.g), color.b);
    vec3 hue = color / max(value, 0.02);
    float lit = clamp(0.18 + 0.68 * face_light() + 0.22 * value, 0.0, 1.0);
    float steps = max(channelParam - 1.0, 1.0);
    float band = floor(lit * steps + 0.5) / steps;
    vec3 chroma = mix(vec3(1.0), hue, 1.18);
    vec3 shadow = vec3(0.10, 0.105, 0.20) + chroma * (0.20 + value * 0.18);
    vec3 sun = chroma * (0.46 + 0.54 * sqrt(value)) + vec3(0.11, 0.065, 0.005);
    vec3 fill = mix(shadow, sun, band);
    float line = max(edges.x, smoothstep(0.2, 0.8, edges.y) * 0.88);
    return mix(fill, vec3(0.085, 0.073, 0.13), line);
}`,
pop: `
vec3 paint(vec3 color, vec2 edges, vec2 px) {
    vec3 black_ink = vec3(0.086, 0.075, 0.16);
    float lit = 0.56 * face_light() + 0.44 * dot(color, LUMA);
    vec3 yellow = vec3(1.0, 0.839, 0.18);
    vec3 blue = vec3(0.12, 0.71, 0.84);
    vec3 vermilion = vec3(0.98, 0.255, 0.32);
    float warm = color.r - color.b;
    vec3 base = warm > 0.09 ? vermilion : (lit > 0.53 ? yellow : blue);
    if (has_surface < 0.5) base = vec3(1.0, 0.918, 0.67);
    vec2 rotated = mat2(0.966, 0.259, -0.259, 0.966) * px;
    vec2 cell = fract(rotated / channelParam) - 0.5;
    float radius = has_surface < 0.5 ? 0.10 : mix(0.39, 0.11, lit);
    float dots = 1.0 - smoothstep(radius - 0.055, radius + 0.035, length(cell));
    vec3 dot_ink = has_surface < 0.5 ? vec3(0.99, 0.59, 0.28) : mix(black_ink, vermilion, 0.25);
    return mix(mix(base, dot_ink, dots), black_ink, max(edges.x, edges.y * 0.90));
}`,
watercolor: `
float pigment_field(vec3 p) {
    float z=floor(p.z),f=fract(p.z);
    f=f*f*(3.0-2.0*f);
    vec2 slice=vec2(19.7,41.3);
    return mix(noise_2d(p.xy+z*slice),noise_2d(p.xy+(z+1.0)*slice),f);
}
vec3 paint(vec3 color, vec2 edges, vec2 px) {
    vec3 sheet = vec3(0.984,0.971,0.941);
    float tooth = noise_2d(px*vec2(0.52,0.81))-0.5;
    if(subject_at(st)<0.5){
        vec3 back=matte_sample(st);
        float tone=dot(back,LUMA);
        float shade=1.0-smoothstep(0.615,0.754,tone);
        if(isolated_stage>0.5){
            return sheet - shade*vec3(0.14,0.118,0.07) + tooth*0.0028;
        }
        return mix(sheet, mix(vec3(tone),back,0.55),0.17+0.12*shade) + tooth*0.0028;
    }
    vec3 pos=(world_to_paint*vec4(world_point,1.0)).xyz/max(brush_unit,0.00001);
    // Low-frequency pools follow the asset. Only the concentrated pigment picks up fine paper grain.
    vec3 flow=pos*vec3(.24,.19,.28);
    float warp=pigment_field(flow*.63+4.8);
    float puddle=0.66*pigment_field(flow+vec3(warp,-warp,1.4*warp))+0.34*pigment_field(flow*2.1-1.8*warp);
    float stain=pigment_field(pos*.56+vec3(2.0*puddle,-warp,1.0));
    float grain=noise_2d(px*.37);
    if(wholeMap()){
        // Elongate the grain along X on the ground and along Y on vertical walls.
        vec3 w=pow(abs(world_normal),vec3(4.0));w/=max(dot(w,vec3(1.0)),0.001);
        vec2 scale=vec2(1.5,7.0);
        grain=dot(w,vec3(noise_2d(pos.yz*scale),noise_2d(pos.xz*scale),noise_2d(pos.yx*scale)));
        puddle=mix(puddle,grain,0.24);
    }
    vec3 sum=color;float weight_sum=1.0;
    for(int i=0;i<6;i++){
        float angle=float(i)*1.047198+puddle*2.0;
        vec2 v=st+vec2(cos(angle),sin(angle))*channelParam*ratio*pixel;
        vec3 tap=display_sample(v);
        float w=subject_at(v)*(1.0-smoothstep(0.08,0.46,length(tap-color)));
        sum+=tap*w;weight_sum+=w;
    }
    vec3 wash=mix(color,sum/weight_sum,0.78);
    float value=dot(wash,LUMA);
    vec3 rich=clamp(vec3(value)+(wash-value)*1.34,0.0,1.0);
    float warm=smoothstep(0.025,0.24,wash.r-wash.b);
    vec3 pigment=mix(mix(vec3(0.17,0.42,0.49),vec3(0.64,0.29,0.18),warm),rich,0.62);
    vec3 ink=-log(max(pigment,0.04));
    float shade=1.0-smoothstep(0.13,0.86,value);
    // Two overlapping washes with soft interiors and a narrow drying front.
    float wet=puddle+0.16*(stain-0.5)+0.025*(grain-0.5);
    float pool=smoothstep(0.22,0.72,wet);
    float drying=(1.0-smoothstep(0.008,0.038,abs(wet-0.46)))*smoothstep(0.38,0.70,stain);
    float deposit=0.12+0.26*shade+0.23*pool*shade+drying*0.095*shade;
    deposit+=(grain-0.5)*0.10*(pool+0.2)*shade;
    deposit+=max(edges.x*0.23,edges.y*0.16)*(0.48+0.52*stain);
    float reserve=smoothstep(0.49,0.84,value+(stain-0.5)*0.16);
    deposit*=1.0-reserve*0.80;
    vec3 cool_glaze=mix(vec3(0.0),vec3(0.23,0.18,0.018),shade*pool*(1.0-warm));
    return sheet*exp(-(ink+cool_glaze)*max(deposit,0.025));
}`
};
