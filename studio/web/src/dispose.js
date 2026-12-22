// r160's shared shadow depth material can retain an earlier opaque mesh's map uniform.
// Owned depth variants keep a closed GLB bitmap out of subsequent scenes on the same renderer.
export function ownDepthMaterials(root,T){
  const variants=new Map();
  root.traverse(obj=>{
    if(!obj.isMesh||!obj.castShadow)return;
    const source=obj.material;
    if(!variants.has(source))variants.set(source,new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking}));
    obj.customDepthMaterial=variants.get(source);
  });
}
// Release only the subtree owned by a sample adapter. Textures attached to host scenes are outside this scope.
export function disposeSampleTree(root){
  const geometries=new Set(),materials=new Set(),textures=new Set();
  root.traverse(obj=>{
    if(obj.geometry)geometries.add(obj.geometry);
    if(obj.customDepthMaterial)materials.add(obj.customDepthMaterial);
    for(const mat of [obj.material].flat().filter(Boolean)){
      materials.add(mat);
      for(const v of Object.values(mat))if(v?.isTexture)textures.add(v);
    }
    obj.shadow?.dispose();
    if(obj.isInstancedMesh)obj.dispose();
  });
  for(const g of geometries)g.dispose();
  for(const m of materials)m.dispose();
  for(const t of textures){t.dispose();t.image?.close?.();}
  root.clear();
}
