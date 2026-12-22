export const post = {
  title:'后处理',
  controls:[
    {key:'hour',label:'当地时间',min:0,max:24,step:.25,value:12,format:v=>String(Math.floor(v)%24).padStart(2,'0')+':'+String(Math.round(v%1*60)).padStart(2,'0')},
    {key:'weather',label:'天气',options:{clear:'晴',rain:'雨',fog:'雾',snow:'雪'},value:'clear'},
    {key:'intensity',label:'天气强度',min:0,max:1,step:.01,value:0.6},
    {key:'exposure',label:'曝光（EV）',min:-1.5,max:1.5,step:.05,value:0},
    {key:'contrast',label:'对比度',min:.6,max:1.5,step:.01,value:1},
    {key:'dof',label:'景深半径',min:0,max:8,step:.25,value:0,three:true},
    {key:'focusDistance',label:'焦点距离',min:0,max:1,step:.01,value:.5,three:true}
  ],
  lighting(v){
    const strength=v.intensity;
    return {hour:v.hour,weather:strength>0?v.weather:'clear',precipitation:strength,wind:strength*.6,
      fogDensity:v.weather==='fog'?strength*.55:0};
  },
  image(canvas, source, v){
    if(canvas.width!==source.width||canvas.height!==source.height){canvas.width=source.width;canvas.height=source.height;}
    const ctx=canvas.getContext('2d');
    const altitude=Math.sin((v.hour-6)*Math.PI/12);
    const night=Math.max(0,Math.min(1,(.45-altitude)/.95));
    const dusk=Math.max(0,1-Math.abs(altitude)*3);
    const w=canvas.width,h=canvas.height;
    ctx.save();ctx.clearRect(0,0,w,h);
    ctx.filter='brightness('+((2**v.exposure)*(1-night*.47))+') contrast('+v.contrast+')';
    ctx.drawImage(source,0,0);ctx.filter='none';
    const overlay=(color,a)=>{ctx.globalAlpha=a;ctx.fillStyle=color;ctx.fillRect(0,0,w,h);};
    overlay('#253967',night*.33);overlay('#ffad73',dusk*.23);
    if(v.weather!=='clear'&&v.intensity>0){
      overlay(v.weather==='rain'?'#43576d':'#dbe2e7',v.intensity*(v.weather==='fog'?.53:.21));
      if(v.weather!=='fog'){
        ctx.globalAlpha=.5*v.intensity;ctx.fillStyle=ctx.strokeStyle='#f3f7ff';
        let seed=10521;const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
        ctx.beginPath();const size=Math.max(1,w/1100);ctx.lineWidth=size;
        for(let i=0;i<Math.min(2400,w*h/2500)*v.intensity;i++){
          const x=w*random(),y=h*random();
          if(v.weather==='snow'){ctx.moveTo(x+size,y);ctx.arc(x,y,size,0,2*Math.PI);}
          else {ctx.moveTo(x,y);ctx.lineTo(x-size*2,y+size*5);}
        }
        if(v.weather==='snow')ctx.fill();else ctx.stroke();
      }
    }
    ctx.restore();
  }
};
