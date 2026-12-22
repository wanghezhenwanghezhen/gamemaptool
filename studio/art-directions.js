// Art-directed looks for the shared Three.js r160 final pass.
const lighting = `
float direct_face() {
    return clamp(dot(world_normal, key_direction) * 0.5 + 0.5, 0.0, 1.0);
}
vec3 view_from_surface() {
    return ortho > 0.5 ? view_axis : normalize(eye_position - world_point);
}
`;

export const artEffects = {
party: lighting + `
float rolled_lip(float width_px) {
    vec2 delta = pixel * ratio * width_px;
    float center = eye(st);
    vec2 threshold = vec2(0.0035, 0.035) * max(center, 0.01);
    float left = eye(st - vec2(delta.x, 0.0));
    float top = eye(st + vec2(0.0, delta.y));
    return smoothstep(threshold.x, threshold.y, max(left - center, top - center));
}
vec3 paint(vec3 color, vec2 edges, vec2 px) {
    if (has_surface < 0.5) return mix(vec3(0.96,0.88,0.78), vec3(0.65,0.86,0.91), st.y);
    float light = direct_face();
    vec3 view = view_from_surface();
    float facing = max(dot(world_normal, view), 0.0);
    float rolled = rolled_lip(channelParam);
    float value = dot(color, LUMA);
    float warm = smoothstep(0.035,0.24,color.r-color.b);
    vec3 pastel = mix(vec3(0.38,0.76,0.73),vec3(1.00,0.48,0.35),warm);
    vec3 body = mix(color, pastel, 0.44) * (0.79 + 0.23 * light);
    body += vec3(0.055,0.045,0.060) * smoothstep(0.16,0.73,value);
    vec3 half_vector = normalize(key_direction + view);
    float gloss = pow(max(dot(world_normal,half_vector),0.0),mix(25.0,5.0,channelParam/10.0));
    body += vec3(0.20,0.16,0.11) * gloss;
    body += (0.08 * pow(1.0-facing,2.0) + 0.18 * rolled) * vec3(1.0,0.90,0.76);
    return body;
}`,
painted: lighting + `
float cut_paint(vec2 p,float seed) {
    // Broken polygonal marks vary in length, angle and spacing. Midtones carry most of them.
    vec2 grid=vec2(p.x*0.39+p.y*0.18,p.y*1.07-p.x*0.19);
    grid.x+=floor(grid.y)*0.368;
    vec2 cell=floor(grid),q=fract(grid)-0.5;
    float key=hash_2d(cell+seed);
    q-=vec2((key-0.5)*0.28,(hash_2d(cell+seed+2.4)-0.5)*0.22);
    q.y+=q.x*(key-0.5)*0.95;
    float tip=max(abs(q.x)*(1.05+key),abs(q.y)*2.75+q.x*0.58);
    return (1.0-smoothstep(0.29,0.49,tip))*(key-0.45);
}
vec3 paint(vec3 color, vec2 edges, vec2 px) {
    if(subject_at(st)<0.5){
        vec3 back=matte_sample(st);float y=dot(back,LUMA);
        float shadow=1.0-smoothstep(0.615,0.758,y);
        float pool=exp(-dot((st-vec2(0.40,0.50))*vec2(1.38,1.15),(st-vec2(0.40,0.50))*vec2(1.38,1.15))*3.4);
        float shaft=smoothstep(-0.12,0.17,st.x-0.40*st.y)* (1.0-smoothstep(0.17,0.65,st.x-0.4*st.y));
        vec3 dusk=mix(vec3(0.069,0.074,0.137),vec3(0.227,0.363,0.382),pool*0.78+shaft*0.13);
        dusk=mix(dusk,vec3(0.110,0.107,0.176),shadow*0.79);
        if(isolated_stage<0.5){
            vec3 matte=mix(vec3(y),back,0.48);
            dusk=mix(dusk,matte*vec3(0.58,0.70,0.79),0.48);
        }
        return dusk;
    }
    vec3 p=(world_to_paint*vec4(world_point,1.0)).xyz / max(brush_unit*channelParam,0.00001);
    vec3 n=normalize(mat3(world_to_paint)*world_normal+vec3(0.000001));
    vec3 w=pow(abs(n),vec3(3.0));w/=max(dot(w,vec3(1.0)),0.001);
    vec2 wallX=wholeMap()?p.yz:p.zy,wallZ=wholeMap()?p.yx:p.xy;
    float mark=dot(w,vec3(cut_paint(wallX,3.7),cut_paint(p.xz,17.2),cut_paint(wallZ,33.0)));
    float underlayer=noise_2d(vec2(p.x*.15+p.z*.11,p.y*.19-p.z*.09))-.5;
    float y=dot(color,LUMA);
    float key=dot(world_normal,key_direction);
    float shape=key*0.43 + y*0.46 + 0.25 + underlayer*0.11;
    float half_light=smoothstep(0.21,0.34,shape);
    float lit=smoothstep(0.47,0.58,shape+mark*0.075);
    float face=smoothstep(0.73,0.88,shape);
    float warm=smoothstep(0.025,0.27,color.r-color.b);
    vec3 local=mix(vec3(y),color,1.09);
    vec3 deep=vec3(0.060,0.036,0.115)+local*vec3(0.23,0.27,0.34);
    vec3 bounce=mix(vec3(0.055,0.29,0.32),vec3(0.37,0.132,0.21),warm)+local*0.27;
    vec3 key_color=local*vec3(0.83,0.74,0.63)+vec3(0.185,0.12,0.085);
    vec3 fill=mix(mix(deep,bounce,half_light),key_color,lit);
    // Break the big shadow boundary with a few long angular planes, then place smaller accents along it.
    float slab=dot(w,vec3(cut_paint(wallX*0.30+2.0,71.0),cut_paint(p.xz*0.32-1.3,63.0),cut_paint(wallZ*0.29,44.0)));
    float changeover=1.0-smoothstep(0.06,0.31,abs(shape-0.46));
    float lit_cut=smoothstep(0.035,0.30,slab+underlayer*0.31)*changeover;
    vec3 plane_light=mix(vec3(0.20,0.49,0.46),key_color+vec3(0.10,0.07,0.04),lit*0.66);
    fill=mix(fill,plane_light,lit_cut*0.64);
    float cut_shadow=smoothstep(0.035,0.22,-slab-underlayer*0.19)*changeover;
    fill=mix(fill,deep+vec3(0.065,0.015,0.076),cut_shadow*0.36);
    float detail=1.0-smoothstep(0.48,1.55,max(length(dFdx(p)),length(dFdy(p))));
    fill+=detail*(mark*0.19+underlayer*0.082)*(0.30+0.70*half_light)*(1.0-face*0.53)*mix(vec3(0.46,0.90,1.00),vec3(1.0,0.75,0.46),lit);
    float toward=clamp(dot(world_normal,view_from_surface()),0.0,1.0);
    float bounce_rim=pow(1.0-toward,2.9)*(1.0-lit)*smoothstep(-0.75,0.25,dot(world_normal,-key_direction));
    fill=mix(fill,vec3(0.08,0.63,0.65),bounce_rim*0.48);
    float bevel=max(edges.x*0.64,pow(1.0-toward,3.0));
    float glint=smoothstep(0.69,0.95,dot(world_normal,normalize(key_direction+view_from_surface()))) * smoothstep(0.35,0.82,y);
    float gilding=smoothstep(0.11,0.30,color.r-color.b)*smoothstep(0.38,0.76,y);
    fill=mix(fill,vec3(1.00,0.72,0.39),clamp(bevel*smoothstep(0.27,0.76,shape)*0.67+glint*0.52+gilding*0.32,0.0,0.87));
    fill+=vec3(0.015,0.075,0.09)*bevel*(1.0-lit);
    return mix(fill,deep*0.72,edges.y*0.24*(1.0-glint));
}`,
anime: lighting + `
vec3 paint(vec3 color, vec2 edges, vec2 px) {
    if (has_surface < 0.5) return mix(vec3(0.99,0.97,0.90),vec3(0.82,0.92,0.98),st.y);
    float value = dot(color,LUMA);
    float source_value = max(color.r,max(color.g,color.b));
    vec3 hue = color / max(source_value,0.015);
    vec3 flat_color = mix(vec3(1.0),hue,0.94) * (0.45+0.49*smoothstep(0.1,0.85,source_value));
    float n_dot_l = dot(world_normal,key_direction);
    float threshold_input = n_dot_l * 0.40 + value * 0.24 + 0.31;
    float level = smoothstep(channelParam-0.009,channelParam+0.009,threshold_input);
    vec3 shade = flat_color*vec3(0.66,0.65,0.83) + vec3(0.068,0.048,0.11);
    vec3 light = mix(flat_color,vec3(1.0,0.94,0.81),0.15);
    float glint = smoothstep(0.936,0.949,dot(world_normal,normalize(key_direction+view_from_surface()))) * step(0.46,source_value);
    vec3 fill = mix(shade,light,level) + glint*vec3(0.09,0.07,0.05);
    vec3 colored_ink = vec3(0.15,0.11,0.19) + hue*0.095;
    return mix(fill,colored_ink,max(edges.x*0.95,edges.y*0.54));
}`,
artisan: `
// Authored six-step ramps from shadow ink through reflected light to accents.
const vec3 SPRITE_INKS[36] = vec3[36](
 vec3(.12,.10,.20),vec3(.27,.14,.26),vec3(.46,.20,.30),vec3(.69,.30,.35),vec3(.90,.47,.40),vec3(1.0,.68,.52),
 vec3(.15,.13,.20),vec3(.32,.22,.25),vec3(.50,.32,.27),vec3(.72,.47,.31),vec3(.91,.67,.40),vec3(1.,.86,.59),
 vec3(.11,.17,.24),vec3(.18,.28,.31),vec3(.26,.39,.36),vec3(.41,.54,.42),vec3(.63,.72,.51),vec3(.85,.86,.64),
 vec3(.12,.16,.24),vec3(.20,.25,.34),vec3(.30,.37,.45),vec3(.43,.52,.56),vec3(.60,.68,.69),vec3(.78,.84,.79),
 vec3(.19,.16,.24),vec3(.31,.26,.32),vec3(.45,.39,.42),vec3(.60,.54,.52),vec3(.77,.71,.63),vec3(.96,.90,.77),
 vec3(.13,.14,.23),vec3(.25,.23,.32),vec3(.38,.34,.43),vec3(.52,.47,.53),vec3(.70,.63,.65),vec3(.87,.80,.78));
vec3 paint(vec3 color, vec2 edges, vec2 px) {
    vec2 cell = floor(px/channelParam), stride = pixel*ratio*channelParam;
    vec2 uv = (cell+0.5)*stride;
    float z = eye(uv);
    vec3 left = display_sample(uv-vec2(stride.x,0.0));
    vec3 top = display_sample(uv+vec2(0.0,stride.y));
    vec3 right = display_sample(uv+vec2(stride.x,0.0));
    vec3 below = display_sample(uv-vec2(0.0,stride.y));
    float contrast = max(length(left-right),length(top-below));
    color = mix(color,(2.0*color+left+right+top+below)/6.0,1.0-smoothstep(0.025,0.13,contrast));
    float value = dot(color,LUMA);
    float chroma = max(color.r,max(color.g,color.b))-min(color.r,min(color.g,color.b));
    float warm = color.r-color.b, cool = color.b-color.r;
    int group = warm > 0.12 ? (color.r-color.g > 0.13 ? 0 : 1) :
        (color.g-color.r > 0.025 && color.g-color.b > 0.012 ? 2 : (cool>0.02 ? 3 : (warm>0.005 ? 4 : 5)));
    if (chroma<0.115) group=cool>0.055?3:4;
    float shade = clamp(value*1.12+0.015,0.0,1.0)*5.0;
    float dither = (mod(cell.x + 2.0*mod(cell.y,2.0),4.0)-1.5)*0.055*smoothstep(0.025,0.14,contrast);
    float step_level = floor(shade + 0.5 + dither);
    float behind = max(eye(uv-vec2(stride.x,0.0)),eye(uv+vec2(0.0,stride.y))) - z;
    float contact = max(z-eye(uv+vec2(stride.x,0.0)),z-eye(uv-vec2(0.0,stride.y)));
    if (behind > 0.024*z || value-dot(0.5*(top+left),LUMA)>0.16) step_level += 1.0;
    if (contact > 0.024*z) step_level -= 1.0;
    // Sparse two-to-four-cell accents are confined to intermediate shades.
    vec2 tile_index = floor(cell / vec2(7.0,5.0));
    vec2 pen = mod(cell,vec2(7.0,5.0));
    float scatter = hash_2d(tile_index);
    if (chroma>0.15 && contrast>0.045 && fract(shade)>0.45 && scatter>0.86 && pen.y==2.0 && pen.x>=2.0 && pen.x<=4.0)step_level+=1.0;
    if (contact>.07*z && value<0.65)step_level=min(step_level,1.0);
    return SPRITE_INKS[group*6 + int(clamp(step_level,0.0,5.0))];
}`,
cinema: `
vec3 film_shoulder(vec3 linear_color) {
    vec3 x = max(linear_color,0.0);
    return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0);
}
vec3 paint(vec3 color, vec2 edges, vec2 px) {
    vec3 glow = vec3(0.0);
    for (int i=0; i<8; i++) {
        float a = float(i)*2.399963;
        vec2 offset = vec2(cos(a),sin(a)) * (2.5 + float(i)*1.35) * pixel * ratio;
        vec3 tap = grade_linear(texture2D(colorMap,st+offset).rgb);
        glow += tap * smoothstep(0.82,2.3,dot(tap,LUMA));
    }
    vec3 hdr = (linear_frame + glow*0.0125) * exp2(channelParam);
    float value = dot(hdr,LUMA);
    hdr *= mix(vec3(0.86,0.94,1.06),vec3(1.07,1.00,0.90),smoothstep(0.11,0.86,value));
    vec2 lens = st*2.0-1.0;
    hdr = mix(vec3(dot(hdr,LUMA)),hdr,0.90);
    hdr *= 1.0-0.18*smoothstep(0.28,1.6,dot(lens,lens));
    return display_rgb(film_shoulder(hdr));
}`
};
