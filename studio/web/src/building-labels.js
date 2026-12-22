import {createNameArt} from './architecture-shader.js';

// Project each building's bounds into screen space. Keep names out of the surface, depth and ID passes.
export function createBuildingLabels(T){
  const scene=new T.Scene(),camera=new T.OrthographicCamera(0,1,1,0,.1,10);
  camera.position.z=1;
  const marks=new Map(),corner=new T.Vector3(),center=new T.Vector3();
  let visible=[];
  function set(entity,owner,box,enabled,opacity,scale){
    const existing=marks.get(entity);
    if(!enabled){
      if(existing){scene.remove(existing.sprite);existing.sprite.material.map.dispose();existing.sprite.material.dispose();marks.delete(entity);}
      return;
    }
    let mark=existing;
    if(!mark){
      const material=new T.SpriteMaterial({map:createNameArt(T,entity.name,entity.id),transparent:true,toneMapped:false,depthTest:false,depthWrite:false});
      const sprite=new T.Sprite(material);sprite.center.set(.5,0);sprite.frustumCulled=false;
      mark={sprite,owner,box,entity};marks.set(entity,mark);scene.add(sprite);
    }
    mark.sprite.material.opacity=opacity;mark.scale=scale;
  }
  function render(renderer,view,enabled){
    visible=[];if(!enabled||!marks.size)return;
    const width=renderer.domElement.clientWidth,height=renderer.domElement.clientHeight;
    camera.right=width;camera.top=height;camera.updateProjectionMatrix();
    const candidates=[];
    for(const mark of marks.values()){
      const {owner,box,sprite}=mark;sprite.visible=false;owner.updateWorldMatrix(true,false);
      box.getCenter(center).applyMatrix4(owner.matrixWorld).project(view);
      if(center.z<=-1||center.z>=1||Math.abs(center.x)>1.12)continue;
      let top=-Infinity;
      for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]){
        corner.set(x,y,z).applyMatrix4(owner.matrixWorld).project(view);if(corner.z>-1&&corner.z<1)top=Math.max(top,corner.y);
      }
      const w=Math.min(width*.6,Math.min(190,Math.max(104,width*.17))*mark.scale),h=w/4;
      const x=(center.x+1)*width/2,bottom=(top+1)*height/2+6;
      if(!Number.isFinite(bottom)||bottom<0||bottom+h>height||x-w/2<0||x+w/2>width)continue;
      candidates.push({mark,x,bottom,w,h,z:center.z});
    }
    candidates.sort((a,b)=>a.z-b.z||a.mark.entity.id.localeCompare(b.mark.entity.id));
    for(const {mark,x,bottom,w,h} of candidates){
      const rect=[x-w/2,bottom,x+w/2,bottom+h];
      if(visible.some(v=>rect[0]<v.rect[2]+3&&rect[2]>v.rect[0]-3&&rect[1]<v.rect[3]+2&&rect[3]>v.rect[1]-2))continue;
      mark.sprite.position.set(x,bottom,0);mark.sprite.scale.set(w,h,1);mark.sprite.visible=true;
      visible.push({id:mark.entity.id,name:mark.entity.name,rect,roofTop:bottom-6});
    }
    if(!visible.length)return;
    const clear=renderer.autoClear;try{renderer.autoClear=false;renderer.render(scene,camera);}finally{renderer.autoClear=clear;}
  }
  return {set,render,get count(){return marks.size;},read:()=>structuredClone(visible),dispose(){for(const entity of marks.keys())set(entity,null,null,false);visible=[];}};
}
