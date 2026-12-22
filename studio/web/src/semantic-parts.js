// Registered GLB extras are read at render time. An older white mass may be inspected
// without granting it a cross-revision material binding.
const identityFields = ['instanceId', 'assetId', 'partId', 'surfaceId'];
const inheritedFields = [...identityFields, 'entityId', 'memberId', 'parcelId', 'role', 'materialIntent', 'connects', 'protected'];
const materialIntents = {
  'glass': ['#bad8df', 0.12, 0, 0.36],
  'clear-glass': ['#bedce4', 0.08, 0, 0.32],
  'metal': ['#a1a6a7', 0.36, 0.88, 1],
  'painted-metal': ['#748a86', 0.43, 0.48, 1],
  'wood': ['#a58165', 0.77, 0, 1],
  'timber': ['#a58165', 0.77, 0, 1],
  'stone': ['#b5b0a3', 0.86, 0, 1],
  'brick': ['#b0806b', 0.9, 0, 1],
  'masonry': ['#baac99', 0.86, 0, 1],
  'plaster': ['#d5cdc1', 0.84, 0, 1],
  'concrete': ['#b4b2a9', 0.86, 0, 1],
  'roof-tile': ['#9e7664', 0.74, 0, 1]
};
const token = value => typeof value === 'string' && value.length > 0 && value.length <= 256;
const has = (o, k) => Object.hasOwn(o, k);
const normalized = v => typeof v === 'string' ? v.trim().toLowerCase() : '';
function fields(data) {
  const result = {};
  for (const field of inheritedFields) if (data?.[field] !== undefined && data[field] !== null) result[field] = data[field];
  return result;
}
function materialAt(mesh, index) {return Array.isArray(mesh.material) ? mesh.material[index] : mesh.material;}
function setMaterial(mesh, index, material) {
  if (Array.isArray(mesh.material)) {const values = mesh.material.slice(); values[index] = material; mesh.material = values;}
  else mesh.material = material;
}
export const shapeDefaults = Object.freeze({width:1, height:1, depth:1, taper:0, facets:false});
export function checkedShape(value) {
  const v = {...shapeDefaults, ...value};
  if (!value || Object.keys(value).some(k => !has(shapeDefaults, k)) || typeof v.facets !== 'boolean') throw Error('几何参数格式无效');
  for (const key of ['width','height','depth','taper']) {
    const min = key === 'taper' ? -0.4 : 0.5, max = key === 'taper' ? 0.4 : 1.5;
    if (!Number.isFinite(v[key]) || v[key] < min || v[key] > max) throw Error('几何倍率超出范围 · '+key);
  }
  return v;
}
export function checkedSurface(value) {
  if (!value || Object.keys(value).some(k => !['intent','color'].includes(k)) || typeof value.intent !== 'boolean')
    throw Error('表面配方格式无效');
  if (value.color !== undefined && !/^#[a-f\d]{6}$/i.test(value.color)) throw Error('颜色必须是六位 HEX');
  return {...value};
}
function protectedMesh(mesh) {
  return mesh.isInstancedMesh || mesh.isSkinnedMesh || !!Object.keys(mesh.geometry.morphAttributes || {}).length;
}
function createShape(T, entries, shape) {
  const bounds = new T.Box3().makeEmpty(), point = new T.Vector3();
  const meshes = [...new Set(entries.map(e => e.mesh))];
  // Use the registered part's parent frame (with Y up) when all primitives
  // are siblings. Mixed-node primitives share the scene frame.
  const parent = meshes.every(m => m.parent === meshes[0].parent) ? meshes[0].parent : null;
  const inverseFrame = parent ? parent.matrixWorld.clone().invert() : new T.Matrix4();
  const matrices = meshes.map(mesh => new T.Matrix4().multiplyMatrices(inverseFrame, mesh.matrixWorld));
  for (const [i, mesh] of meshes.entries()) {
    const pos = mesh.geometry.getAttribute('position');
    for(let j=0; j<pos.count; j++) bounds.expandByPoint(point.fromBufferAttribute(pos,j).applyMatrix4(matrices[i]));
  }
  const center = bounds.getCenter(new T.Vector3()), span = Math.max(1e-8,bounds.max.y-bounds.min.y);
  return meshes.map((mesh,i) => {
    const base = mesh.geometry;
    const out = shape.facets && base.index ? base.toNonIndexed() : base.clone();
    const pos = out.getAttribute('position'), inverse = matrices[i].clone().invert();
    for(let j=0; j<pos.count; j++) {
      point.fromBufferAttribute(pos,j).applyMatrix4(matrices[i]);
      const h = point.y-bounds.min.y, taper = 1-shape.taper*h/span;
      point.set(center.x+(point.x-center.x)*shape.width*taper,bounds.min.y+h*shape.height,center.z+(point.z-center.z)*shape.depth*taper);
      point.applyMatrix4(inverse); pos.setXYZ(j,point.x,point.y,point.z);
    }
    pos.needsUpdate = true; out.computeVertexNormals(); out.deleteAttribute('tangent'); out.computeBoundingBox(); out.computeBoundingSphere();
    return {mesh,base,out};
  });
}
export function semanticParts(T,root) {
  const surfaceMap = new Map(), partMap = new Map(), meshMap = new WeakMap(), all = [];
  let colors = [], shapes = [];
  function visit(node, parent) {
    const local = fields(node.userData);
    const inherited = {...parent,...local};
    if(node.isMesh && node.geometry?.attributes?.position) {
      const slots = Array.isArray(node.material) ? node.material : [node.material];
      for (let i=0; i<slots.length; i++) {
        const material = slots[i];if(!material?.isMaterial)continue;
        const geo = node.geometry.userData || {}, binding = node.userData.materialRoles?.[i];
        const meta = {...parent,...fields(material.userData),...local,...fields(geo),...fields(binding)};
        // Placement belongs to the instance; primitive provenance belongs to the shared geometry.
        for(const k of ['instanceId','parcelId','entityId']) if(inherited[k]) meta[k]=inherited[k];
        if(!(meta.partId || geo.memberId || (meta.memberId && meta.role)))continue;
        const complete=identityFields.every(k=>token(meta[k]));
        const stable=complete ? JSON.stringify(identityFields.map(k=>meta[k])) : null;
        const part=complete ? JSON.stringify(identityFields.slice(0,3).map(k=>meta[k])) : null;
        const role=String(meta.role || geo.group || 'unknown'), intent=normalized(meta.materialIntent);
        const row={mesh:node,index:i,meta,role,intent,key:stable,part,source:material,
          protected:Boolean(meta.protected||node.userData?.compositeLayer||material.userData?.protected),coarse:!complete};
        all.push(row);if(!meshMap.has(node))meshMap.set(node,[]);meshMap.get(node)[i]=row;
        if(complete) {
          if(!surfaceMap.has(stable))surfaceMap.set(stable,[]);surfaceMap.get(stable).push(row);
          if(!partMap.has(part))partMap.set(part,[]);partMap.get(part).push(row);
        }
      }
    }
    for(const child of node.children)visit(child,inherited);
  }
  visit(root,{});
  function surface(key) {
    const rows=surfaceMap.get(key);if(!rows || rows.length!==1)throw Error('该表面身份缺失或重复，需重新绑定');
    const row=rows[0];if(row.protected)throw Error('所选表面受保护');return row;
  }
  function part(key) {
    const rows=partMap.get(key);if(!rows?.length)throw Error('构件已拆分或缺失，需复核');
    for(const row of rows) {
      if(row.protected || protectedMesh(row.mesh) || surfaceMap.get(row.key).length!==1 ||
        (Array.isArray(row.mesh.material) && row.mesh.material.length!==rows.filter(r=>r.mesh===row.mesh).length))
        throw Error('构件含保护面、共享实例、蒙皮、形态键或跨构件网格，需回灰模处理');
    }
    return rows;
  }
  function restoreColors() {
    for(const c of colors){if(materialAt(c.mesh,c.index)===c.out)setMaterial(c.mesh,c.index,c.base);c.out.dispose();}
    colors=[];
  }
  function restoreShapes(){
    for(const s of shapes){if(s.mesh.geometry===s.out)s.mesh.geometry=s.base;s.out.dispose();}shapes=[];
  }
  function restore(){restoreColors();restoreShapes();}
  function signature(kind,key) {
    const rows=kind==='geometry'?part(key):[surface(key)];
    return rows.map(r=>JSON.stringify([r.key,r.role,r.intent])).sort();
  }
  function validate(kind, entries) {
    if(!Array.isArray(entries) || entries.length>10000)throw Error('部件编辑清单格式无效');
    const ids=new Set();
    return entries.map(entry=>{
      if(!entry || typeof entry.key!=='string' || ids.has(entry.key))throw Error('编辑目标重复或缺少身份');
      ids.add(entry.key);
      if(JSON.stringify(signature(kind,entry.key))!==JSON.stringify(entry.binding))throw Error('构件表面、角色或材质意图已变，请重新选择');
      const value=kind==='geometry'?checkedShape(entry.value):checkedSurface(entry.value);
      if(kind==='shader'&&value.intent&&!has(materialIntents,surface(entry.key).intent))throw Error('材料库缺少所选意图，请选明确材质');
      return {key:entry.key,binding:entry.binding.slice(),value};
    });
  }
  function apply(geometry=[],shader=[],original=false) {
    if(original)return;
    const gs=validate('geometry',geometry),ss=validate('shader',shader);
    if(!gs.length&&!ss.length)return;
    root.updateWorldMatrix(true,true);
    try {
      for (const entry of gs) for(const s of createShape(T,part(entry.key),entry.value)){s.mesh.geometry=s.out;shapes.push(s);}
      for (const entry of ss) {
        const r=surface(entry.key),base=materialAt(r.mesh,r.index),v=entry.value;
        if(!base?.color || base.isShaderMaterial || base.isRawShaderMaterial)throw Error('自定义材质需专用适配');
        const out=base.clone();out.onBeforeCompile=base.onBeforeCompile;out.customProgramCacheKey=base.customProgramCacheKey;
        if(v.intent){
          if(!base.isMeshStandardMaterial){out.dispose();throw Error('此表面使用非 PBR 材质；请在建模端指定标准或物理材质');}
          const [rgb,rough,metal,opacity]=materialIntents[r.intent];out.color.set(rgb);
          out.roughness=rough;out.metalness=metal;out.opacity=opacity;out.transparent=opacity<1;out.depthWrite=opacity===1;
        }
        if(v.color)out.color.set(v.color);out.needsUpdate=true;
        setMaterial(r.mesh,r.index,out);colors.push({mesh:r.mesh,index:r.index,base,out});
      }
    }catch(error){restore();throw error;}
  }
  function rows(){return all.map(r=>({key:r.key,part:r.part,instanceId:r.meta.instanceId,assetId:r.meta.assetId,entityId:r.meta.entityId,
    memberId:r.meta.memberId,partId:r.meta.partId,surfaceId:r.meta.surfaceId,parcelId:r.meta.parcelId,connects:r.meta.connects,
    name:r.mesh.name,role:r.role,intent:r.intent,knownIntent:has(materialIntents,r.intent)&&!!r.source.isMeshStandardMaterial,colourEditable:!!r.source.color&&!r.source.isShaderMaterial&&!r.source.isRawShaderMaterial,protected:r.protected,coarse:r.coarse,
    usable:!!r.key&&!r.protected&&surfaceMap.get(r.key)?.length===1}));}
  function read(){
    return rows().map((r,i)=>{const row=all[i],m=materialAt(row.mesh,row.index);return {...r,color:m.color?'#'+m.color.getHexString():null,
      roughness:m.roughness,metalness:m.metalness,opacity:m.opacity,transparent:m.transparent,vertices:row.mesh.geometry.attributes.position.count,
      box:row.mesh.geometry.boundingBox?.getSize(new T.Vector3()).toArray()??null};});
  }
  return {rows, read, apply, restore, signature,validate,pick(hit){return meshMap.get(hit.object)?.[hit.face?.materialIndex??0]?.key;},
    entries:all, surface,part};
}

