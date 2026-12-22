export const geometry = {
  title:'几何',
  controls:[
    {key:'width',label:'水平尺度',min:.75,max:1.25,step:.01,value:1},
    {key:'height',label:'高度尺度',min:.75,max:1.25,step:.01,value:1}
  ],
  apply(root, bounds, values){
    // The wrapper is in the source scene's metre frame; keep its original ground contact.
    const center=bounds.getCenter(new THREE.Vector3());
    root.scale.set(values.width,values.height,values.width);
    root.position.set(center.x*(1-values.width),bounds.min.y*(1-values.height),center.z*(1-values.width));
    root.updateMatrixWorld(true);
  }
};
