export const shader = {
  title:'着色',
  controls:[
    {key:'saturation',label:'材质饱和度',min:0,max:1.5,step:.01,value:1},
    {key:'brightness',label:'固有色明度',min:.6,max:1.4,step:.01,value:1},
    {key:'roughness',label:'粗糙度偏移',min:-.4,max:.4,step:.01,value:0}
  ],
  apply(slots,bindings){
    for(const slot of slots){
      const v=bindings[slot.id]||{};
      slot.material.color.copy(slot.color);
      const s=v.saturation??1;
      if(s!==1){
        const c=slot.material.color,l=.2126*c.r+.7152*c.g+.0722*c.b;
        c.setRGB(l+(c.r-l)*s,l+(c.g-l)*s,l+(c.b-l)*s);
      }
      slot.material.color.multiplyScalar(v.brightness??1);
      if(slot.roughness!=null)slot.material.roughness=Math.max(0,Math.min(1,slot.roughness+(v.roughness??0)));
    }
  }
};
