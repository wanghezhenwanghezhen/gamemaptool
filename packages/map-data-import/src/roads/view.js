'use strict';
function viewport(host,pick){
 const ground=host.querySelector('#ground'),solid=host.querySelector('#solid'),overlay=host.querySelector('#overlay');
 const ctx=ground.getContext('2d'),ink=overlay.getContext('2d'),atlas=document.createElement('canvas');
 const gl=solid.getContext('webgl2',{antialias:true,alpha:true,preserveDrawingBuffer:true});
 let fitA=45,fitP=35.264,gridWidth,gridHeight,W,H,dpr,g,fit,px,ox,oy,co,si,tilt,rise,drag,raf=0,labels=[],named=[],order=[],mesh;
 const state={colorRoad:true,zoom:1,x:0,y:0,angle:45,pitch:35.264,flat:false,names:true,roads:true,grid:true,models:true,mark:false,land:false,selected:-1};
 function project(x,y,z=0){return [ox+px*(x*co-y*si),oy+px*((x*si+y*co)*tilt-z*rise)]}
 function shader(type,code){
  const sh=gl.createShader(type);gl.shaderSource(sh,code);gl.compileShader(sh);
  if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));return sh
 }
 function pipeline(){
  const prog=gl.createProgram();
  gl.attachShader(prog,shader(gl.VERTEX_SHADER,'#version 300 es\n'+
   'layout(location=0) in vec4 point; layout(location=1) in float idx;'+
   'uniform vec4 cam,screen; uniform float zrange,selected; uniform bool flatView,highlight,landmarks; uniform highp sampler2D flags; out vec3 color;'+
   'void main(){float a=dot(point.xy,vec2(cam.x,-cam.y));float b=dot(point.xy,cam.yx);'+
   'gl_Position=vec4(screen.xy+vec2(a,b*cam.z-point.z*cam.w)*screen.zw,-(b*cam.w+point.z*cam.z)/zrange,1.);'+
   'float f=point.w;vec3 roof=flatView?vec3(.99,.985,.82):vec3(1.);'+
   'int i=int(idx);int mask=int(texelFetch(flags,ivec2(i%1024,i/1024),0).r*255.+.5);if(landmarks&&mask>=2)roof=vec3(.58,.31,.87);else if(highlight&&(mask&1)==1)roof=vec3(1.,.67,.34);'+
   'if(selected==idx)roof=vec3(.29,.855,.71);'+
   'color=roof*(f>1.5?vec3(1.):mix(vec3(.72,.75,.78),vec3(.89,.87,.82),f));}'));
  gl.attachShader(prog,shader(gl.FRAGMENT_SHADER,'#version 300 es\nprecision highp float; in vec3 color; out vec4 pixel;void main(){pixel=vec4(color,1.);}'));
  gl.linkProgram(prog);if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
  const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);
  for(let i=0;i<2;i++){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,i?1:4,gl.FLOAT,false,20,i*16)}
  const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);
  for(const f of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,f,gl.NEAREST);
  const loc=n=>gl.getUniformLocation(prog,n);
  let count=0,maxZ=0;
  function upload(){
   let size=0;
   for(const b of g.buildings)for(const p of b.polygons)for(const r of p)size+=r.length+2;
   const array=new Float32Array(size*45);let k=0;
   maxZ=0;
   g.buildings.forEach((b,id)=>{
    const vert=(p,z,f)=>{array[k++]=p[0];array[k++]=p[1];array[k++]=z;array[k++]=f;array[k++]=id};
    const {base,top}=b;maxZ=Math.max(maxZ,top);
    for(const poly of b.polygons){
     const {vertices,holes}=flatten(poly),points=poly.flat(),indices=earcut(vertices,holes);
     for(const i of indices)vert(points[i],top,2);
     for(const ring of poly){
      const dir=Math.sign(ring.reduce((a,p,i)=>a+p[0]*ring[(i+1)%ring.length][1]-p[1]*ring[(i+1)%ring.length][0],0))*(ring===poly[0]?1:-1);
      let p=ring.at(-1);
      for(const q of ring){
       const f=.5+.5*dir*(q[0]-p[0])/Math.max(.00001,Math.hypot(q[0]-p[0],q[1]-p[1]));
       vert(p,base,f);vert(p,top,f);vert(q,top,f);vert(q,top,f);vert(q,base,f);vert(p,base,f);p=q
      }
     }
    }
   });
   if(k>array.length)throw Error('几何缓冲区不足');
   gl.bufferData(gl.ARRAY_BUFFER,array.subarray(0,k),gl.STATIC_DRAW);count=k/5
  }
  function update(){
   const rows=Math.max(1,Math.ceil(g.buildings.length/1024)),data=new Uint8Array(1024*rows);
   g.buildings.forEach((b,i)=>data[i]=(b.overlap?1:0)+(b.landmark?2:0));
   gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,1024,rows,0,gl.RED,gl.UNSIGNED_BYTE,data)
  }
  function draw(){
   gl.viewport(0,0,solid.width,solid.height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   if(!state.models)return;
   gl.uniform4f(loc('cam'),co,si,tilt,rise);gl.uniform4f(loc('screen'),2*ox/W-1,1-2*oy/H,2*px/W,-2*px/H);
   gl.uniform1f(loc('zrange'),g.s.width+g.s.depth+maxZ+1);
   gl.uniform1f(loc('selected'),state.selected);gl.uniform1i(loc('flatView'),+state.flat);gl.uniform1i(loc('highlight'),+state.mark);gl.uniform1i(loc('landmarks'),+state.land);
   gl.drawArrays(gl.TRIANGLES,0,count)
  }
  return {draw,upload,update}
 }
 if(gl)mesh=pipeline();
 let paths=new Map(),featured=[];
 function update(next){
  const same=g&&next.s===g.s;
  if(same){
   // Scale around the point under the viewport centre, including after a pan.
   state.x*=g.opt.scale/next.opt.scale;state.y*=g.opt.scale/next.opt.scale
  }else{gridWidth=next.width;gridHeight=next.height}
  const changed=!same||next.buildings.length!==g.buildings.length||next.buildings.some((b,i)=>b.id!==g.buildings[i].id)||next.opt.floor!==g.opt.floor||next.opt.fallback!==g.opt.fallback;
  g=next;
  if(changed){
   mesh?.upload();
   order=g.buildings.map((b,i)=>i);
   named=order.filter(i=>g.buildings[i].name).sort((a,b)=>{const score=i=>{const v=g.buildings[i];return v.landmark?1e9+v.w*v.h:v.w*v.h/(v.name.length>8?16:1)*(v.kind==='part'?.3:1)};return score(b)-score(a)})
  }
  featured=named.filter(i=>g.buildings[i].landmark);
  mesh?.update();
  paths=new Map();
  if(g.exact){
   for(const r of g.activeRoads){
    const key=r.rank+':'+r.metres;
    if(!paths.has(key))paths.set(key,{width:r.metres,rank:r.rank,path:new Path2D()});
    const p=paths.get(key).path;p.moveTo(...r.line[0]);for(let j=1;j<r.line.length;j++)p.lineTo(...r.line[j])
   }
   schedule();return
  }
  paintGrid();schedule()
 }
 let coloured=false;
 function paintGrid(){
  coloured=state.colorRoad;
  atlas.width=g.n;atlas.height=g.m;
  const c=atlas.getContext('2d'),img=c.createImageData(g.n,g.m),data=img.data;
  const palette=Grid.colors.map(hex=>hex.slice(1).match(/../g).map(v=>parseInt(v,16)));
  const gray=[158,174,166];
  for(const i of g.tiles){
   const rgb=coloured&&g.tileRanks?palette[g.tileRanks[i]]:gray,j=4*i;
   data[j]=rgb[0];data[j+1]=rgb[1];data[j+2]=rgb[2];data[j+3]=255
  }
  c.putImageData(img,0,0)
 }
 function path(c,pts){
  for(let i=0;i<pts.length;i++)c[i?'lineTo':'moveTo'](...pts[i]);c.closePath()
 }
 function footprint(c,b,z){c.beginPath();for(const poly of b.polygons)for(const ring of poly)path(c,ring.map(p=>project(...p,z)))}
 function fallback(){
  const dep=i=>{const b=g.buildings[i];return (b.x+b.w/2)*si+(b.y+b.h/2)*co};
  order.sort((a,b)=>dep(a)-dep(b));
  for(const i of order){
   const b=g.buildings[i],[u,v]=project(b.x,b.y,b.top),radius=px*(b.w+b.h+b.top);
   if(u+radius<0||u-radius>W||v+radius<0||v-radius>H)continue;
   if(!state.flat)for(const poly of b.polygons)for(const ring of poly){
    let p=ring.at(-1);
    for(const q of ring){
     ctx.beginPath();path(ctx,[project(...p,b.base),project(...q,b.base),project(...q,b.top),project(...p,b.top)]);
     ctx.fillStyle=Math.abs(q[0]-p[0])>Math.abs(q[1]-p[1])?'#dedbd4':'#bdc2c7';ctx.fill();p=q
    }
   }
   footprint(ctx,b,b.top);ctx.fillStyle=i===state.selected?'#54d6b4':state.land&&b.landmark?'#9450de':state.mark&&b.overlap?'#ffa755':state.flat?'#fffbd8':'white';ctx.fill('evenodd')
  }
 }
 function draw(){
  raf=0;if(!g||!W||!H)return;
  const a=(state.flat?0:state.angle)*Math.PI/180,p=(state.flat?90:state.pitch)*Math.PI/180;
  co=Math.cos(a);si=Math.sin(a);tilt=Math.sin(p);rise=Math.cos(p);
  const w=g.width*g.opt.scale,h=g.height*g.opt.scale;
  // Fit the grid only on explicit fit/reset. Raster padding is not part of the camera centre.
  const fc=Math.abs(Math.cos(fitA*Math.PI/180)),fs=Math.abs(Math.sin(fitA*Math.PI/180));
  const perCell=Math.min(W*.935/(fc*gridWidth+fs*gridHeight),H*.81/((fs*gridWidth+fc*gridHeight)*Math.sin(fitP*Math.PI/180)));
  fit=perCell/g.opt.scale;
  px=fit*state.zoom;ox=W/2+state.x-px*(g.s.width*co-g.s.depth*si)/2;oy=H/2+state.y-px*tilt*(g.s.width*si+g.s.depth*co)/2;
  for(const c of [ctx,ink]){c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,W,H)}
  ctx.save();ctx.transform(px*co,px*si*tilt,-px*si,px*co*tilt,ox,oy);
  ctx.fillStyle='#dce5d9';ctx.fillRect(0,0,w,h);
  if(state.roads&&g.exact){
   ctx.save();ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();ctx.lineJoin=ctx.lineCap='round';ctx.strokeStyle='#91a69c';
   for(const item of [...paths.values()].sort((a,b)=>a.rank-b.rank)){
    ctx.strokeStyle=state.colorRoad?Grid.colors[item.rank]:'#91a69c';
    ctx.lineWidth=item.width;ctx.stroke(item.path)
   }
   ctx.restore()
  }else if(state.roads){if(coloured!==state.colorRoad)paintGrid();ctx.imageSmoothingEnabled=px*g.opt.scale*g.step<1.6;ctx.imageSmoothingQuality="high";ctx.drawImage(atlas,0,0,w,h)}
  ctx.strokeStyle='#86a499';ctx.lineWidth=1.3/px;ctx.strokeRect(0,0,w,h);
  if(state.grid&&px*g.opt.scale*5>=6){
   const d=g.opt.scale*(px*g.opt.scale>=7?1:5);
   ctx.beginPath();for(let x=d;x<w;x+=d){ctx.moveTo(x,0);ctx.lineTo(x,h)}
   for(let y=d;y<h;y+=d){ctx.moveTo(0,y);ctx.lineTo(w,y)}
   ctx.lineWidth=.7/px;ctx.strokeStyle='#55766840';ctx.stroke()
  }
  ctx.restore();
  if(mesh)mesh.draw();else if(state.models)fallback();
  labels=[];ink.font='12px "Microsoft YaHei", sans-serif';ink.textAlign='center';ink.textBaseline='middle';
  if(state.models){
   if(state.selected>=0){
    const b=g.buildings[state.selected];footprint(ink,b,b.top);ink.strokeStyle='#007359';ink.lineWidth=1.8;ink.stroke()
   }
   const base=state.land?[...featured,...named.filter(i=>!g.buildings[i].landmark)]:named;
   const pool=state.selected>=0?[state.selected,...base]:base;
   for(const i of pool){
    const active=i===state.selected,featuredLabel=state.land&&g.buildings[i].landmark;if(!active&&!featuredLabel&&(!state.names||Math.max(w,h)*px<210))continue;
    const b=g.buildings[i],[x,y]=project(b.x+b.w/2,b.y+b.h/2,b.top);
    if(x<10||x>W-10||y<71||y>H-58)continue;
    let text=b.name||b.id;if(text.length>12)text=text.slice(0,11)+'…';
    if(!active&&labels.some(l=>l.name===b.name&&(state.land||state.zoom<3||b.group&&l.group===b.group)))continue;
    const half=ink.measureText(text).width/2+6;
    if(x-half<5||x+half>W-5||labels.some(l=>Math.abs(x-l.x)<half+l.half+Math.max(8,43/state.zoom)&&Math.abs(y-l.y)<24+24/state.zoom))continue;
    ink.beginPath();ink.roundRect(x-half,y-11,half*2,22,4);ink.fillStyle=active?'#08745e':featuredLabel?'#6a3ba7':'#ffffffed';ink.fill();
    ink.lineWidth=1;ink.strokeStyle='#b9d1c5';ink.stroke();ink.fillStyle=active||featuredLabel?'white':'#24483d';ink.fillText(text,x,y+.5);labels.push({x,y,half,i,name:b.name,group:b.group});
    if(!featuredLabel&&labels.length>=Math.max(4,W*H/20000* Math.min(3,state.zoom)))break
   }
  }
  const dist=80/px,pow=10**Math.floor(Math.log10(dist)),bar=pow*(dist/pow>=5?5:dist/pow>=2?2:1);
  host.querySelector('#bar').style.width=px*bar+'px';
  host.querySelector('#bar').textContent=Number(bar.toPrecision(4))+' m';
  host.querySelector('#zoom').textContent=Math.round(state.zoom*100)+'%';
  const axes=host.querySelector('#axes');
  axes.querySelectorAll('text')[0].textContent='东';axes.querySelectorAll('text')[1].textContent='北';
  for(const [i,dx,dy] of [[0,co,si*tilt],[1,si,-co*tilt]]){
   const line=axes.querySelectorAll('line')[i],txt=axes.querySelectorAll('text')[i];
   line.setAttribute('x2',38+dx*24);line.setAttribute('y2',23+dy*19);txt.setAttribute('x',38+dx*32);txt.setAttribute('y',26+dy*28)
  }
 }
 function schedule(){if(!raf)raf=requestAnimationFrame(draw)}
 function rememberFit(){if(!g)return;gridWidth=g.width;gridHeight=g.height;fitA=state.flat?0:state.angle;fitP=state.flat?90:state.pitch}
 function reset(){rememberFit();Object.assign(state,{zoom:1,x:0,y:0});schedule()}
 function focus(i){
  state.selected=i;
  if(i>=0){
   rememberFit();state.zoom=1;state.x=state.y=0;draw();
   const b=g.buildings[i],[x,y]=project(b.x+b.w/2,b.y+b.h/2,b.top/2);
   state.zoom=Math.min(100,Math.max(1,Math.min(W,H)*.36/((b.w+b.h+b.top)*fit)));
   state.x=(W/2-x)*state.zoom;state.y=(H/2-y)*state.zoom
  }
  schedule()
 }
 function zoom(f,x=W/2,y=H/2){
  const z=Math.max(.45,Math.min(320,state.zoom*f));f=z/state.zoom;
  state.x=(state.x+W/2-x)*f+x-W/2;state.y=(state.y+H/2-y)*f+y-H/2;state.zoom=z;schedule()
 }
 function hit(x,y){
  const label=labels.find(l=>Math.abs(l.x-x)<l.half&&Math.abs(l.y-y)<12);if(label)return label.i;
  if(!state.models)return -1;
  let best=-1,depth=-Infinity;
  for(let i=0;i<g.buildings.length;i++){
   const b=g.buildings[i],[u,v]=project(b.x,b.y,b.top),r=px*(b.w+b.h+b.top);
   if(Math.abs(x-u)>r||Math.abs(y-v)>r)continue;
   const a=(x-ox)/px,t=((y-oy)/px+b.top*rise)/tilt;
   const p=[a*co+t*si,-a*si+t*co];
   let z=-Infinity;
   for(const poly of b.polygons){
    if(OSMReader.pointIn(p,poly[0])&&!poly.slice(1).some(r=>OSMReader.pointIn(p,r))){z=b.top;break}
    if(rise<1e-6)continue;
    for(const ring of poly){
     let q=ring.at(-1),A=project(...q,b.top);
     for(const k of ring){
      const B=project(...k,b.top);
      if((A[0]>x)!==(B[0]>x)){
       const Y=A[1]+(B[1]-A[1])*(x-A[0])/(B[0]-A[0]);
       const h=b.top-(y-Y)/(rise*px);
       if(h>=b.base&&h<=b.top)z=Math.max(z,h)
      }
      A=B
     }
    }
   }
   if(z>depth){best=i;depth=z}
  }
  return best
 }
 function syncAngles(){
  document.getElementById('angle').textContent=state.flat?'正北':Math.round(state.angle)%360+'°';
  document.getElementById('pitchV').textContent=state.flat?'90°':Math.round(state.pitch)+'°';
  document.getElementById('pitch').value=state.flat?90:Math.round(state.pitch)
 }
 // Preserve the projected pivot. With no selection, rotate around the ground at viewport centre.
 function orbit(angle,pitch){
  if(state.flat||!g||!px)return;
  const old=state.angle*Math.PI/180,oldP=state.pitch*Math.PI/180,c=Math.cos(old),s=Math.sin(old);
  const u=-state.x/px,t=-state.y/(px*Math.sin(oldP));
  let x=u*c+t*s,y=-u*s+t*c,z=0,ax=0,ay=0;
  const b=state.models&&g.buildings[state.selected];
  if(b){
   const bx=b.x+b.w/2-g.s.width/2,by=b.y+b.h/2-g.s.depth/2,bz=(b.base+b.top)/2;
   const sx=state.x+px*(bx*c-by*s),sy=state.y+px*((bx*s+by*c)*Math.sin(oldP)-bz*Math.cos(oldP));
   if(Math.abs(sx)<W/2&&Math.abs(sy)<H/2){x=bx;y=by;z=bz;ax=sx;ay=sy}
  }
  state.angle=((angle%360)+360)%360;state.pitch=Math.max(15,Math.min(80,pitch));
  const a=state.angle*Math.PI/180,p=state.pitch*Math.PI/180;
  state.x=ax-px*(x*Math.cos(a)-y*Math.sin(a));
  state.y=ay-px*((x*Math.sin(a)+y*Math.cos(a))*Math.sin(p)-z*Math.cos(p));
  syncAngles();schedule()
 }
 function release(){drag=null;overlay.classList.remove('orbit')}
 overlay.oncontextmenu=e=>e.preventDefault();
 overlay.onpointerdown=e=>{
  if(!g||drag||![0,2].includes(e.button)||(state.flat&&e.button===2))return;
  const right=e.button===2;
  if(right){e.preventDefault();overlay.classList.add('orbit')}
  drag={x:e.clientX,y:e.clientY,panX:state.x,panY:state.y,id:e.pointerId,right,a:state.angle,p:state.pitch};
  overlay.setPointerCapture(e.pointerId)
 };
 overlay.onpointermove=e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(drag.right){orbit(drag.a+dx*.4,drag.p-dy*.3);return}
  state.x=drag.panX+dx;state.y=drag.panY+dy;schedule()
 };
 overlay.onpointerup=e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const click=!drag.right&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<4;release();
  if(click){state.selected=hit(e.offsetX,e.offsetY);pick(state.selected);schedule()}
 };
 overlay.onlostpointercapture=overlay.onpointercancel=release;
 overlay.onwheel=e=>{e.preventDefault();zoom(Math.exp(-Math.sign(e.deltaY)*.18),e.offsetX,e.offsetY)};
 new ResizeObserver(()=>{
  W=host.clientWidth;H=host.clientHeight;dpr=Math.min(devicePixelRatio,2);
  for(const canvas of [ground,solid,overlay]){canvas.width=W*dpr;canvas.height=H*dpr}schedule()
 }).observe(host);
 function snapshot(){return {state:{...state},gridWidth,gridHeight,fitA,fitP,screenW:W,screenH:H,id:g?.buildings[state.selected]?.id}}
 function restore(snap){
  if(!snap?.state)return;
  const a=snap.state;
  for(const k of ['models','roads','names','land','mark','grid','flat','colorRoad'])if(typeof a[k]==='boolean')state[k]=a[k];
  for(const [key,min,max] of [['x',-1e7,1e7],['y',-1e7,1e7],['zoom',.45,320],['pitch',15,80],['angle',0,360]])
   if(Number.isFinite(a[key])&&a[key]>=min&&a[key]<=max)state[key]=a[key];
  state.selected=snap.id?g.buildings.findIndex(b=>b.id===snap.id):-1;
  if([snap.gridWidth,snap.gridHeight].every(n=>Number.isFinite(n)&&n>=1&&n<=400000)&&Number.isFinite(snap.fitA)&&Number.isFinite(snap.fitP)&&snap.fitP>=15&&snap.fitP<=90){
   gridWidth=snap.gridWidth;gridHeight=snap.gridHeight;fitA=snap.fitA;fitP=snap.fitP
  }
  syncAngles();schedule()
 }
 return {snapshot,restore,state,update,reset,focus,orbit,syncAngles,zoom,schedule,draw,engine:gl?'WebGL 2':'Canvas 2D'}
}
