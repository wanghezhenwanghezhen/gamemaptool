// Local coordinates: origin at the start of a measured run, +X along it, +Y up.
// The host owns the placement transform. No existing mesh is modified.
export function previewPlan(T,{id,family,candidate:c,limit,blocked=[],height=.1,depth=.1}){
  const positive=x=>Number.isFinite(x)&&x>0;
  if(!id||![height,depth,limit].every(positive))throw Error('Require a measured extent');
  const boxes=[];
  if(c.count!==undefined&&(!Number.isInteger(c.count)||c.count<1||c.count>2048))throw Error('Invalid count');
  if(family==='landmarks')boxes.push([0,c.width,depth,'detail-envelope']);
  else if(family==='residential')boxes.push([0,limit,c.extension,'balcony']);
  else if(['shops','decoration','maps'].includes(family)){
    if(!c.count||!positive(c.width))throw Error('No valid modules');
    const gap=family==='shops'?0:c.pitch-c.width;
    if(!Number.isFinite(gap)||gap<0)throw Error('Invalid pitch');
    const widths=Array(c.count).fill(c.width);
    if(family==='maps'&&c.end?.length){
      if(c.end.length!==2)throw Error('Invalid cut pair');
      widths.unshift(c.end[0]);widths.push(c.end[1]);
    }
    let start=0;
    for(const w of widths){
      const x=c.direction==='reverse'?limit-start-w:start;
      boxes.push([x,w,depth,family==='shops'?'bay-envelope':family==='maps'?'paver':'support']);
      start+=w+gap;
    }
  }else throw Error('Unknown family');
  const eps=1e-6;
  if(blocked.some(([a,b])=>!Number.isFinite(a)||!Number.isFinite(b)||a>=b))throw Error('Invalid exclusion');
  for(const [x,w,d] of boxes){
    if(!positive(w)||!positive(d)||x< -eps||x+w>limit+eps||blocked.some(([a,b])=>x<b&&x+w>a))
      throw Error('Outside measured run or intersects a protected interval');
  }
  const group=new T.Group();
  const material=new T.MeshStandardMaterial({color:'#c0c8bf',roughness:.85});
  for(const [i,[x,w,d,role]] of boxes.entries()){
    const child=new T.Mesh(new T.BoxGeometry(w,height,d),material);
    child.position.set(x+w/2,height/2,d/2);
    child.userData={partId:id+'/'+i,role,candidate:true};group.add(child);
  }
  return {group,boxes,dispose(){group.removeFromParent();group.children.forEach(m=>m.geometry.dispose());material.dispose();}};
}
